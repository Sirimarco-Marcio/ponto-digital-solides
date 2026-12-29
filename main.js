const { spawn } = require("node:child_process");
const { app, BrowserWindow, Menu, ipcMain, safeStorage, screen, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { lerPagina } = require("./src/ler-pagina");
const { calcularDia, proximoPonto } = require("./src/calculo");
const { scriptPreencher } = require("./src/preencher");
const { baterPonto: registrarNaSolides } = require("./src/bater");
const { resumoDoDia, saldos } = require("./src/resumo");
const { faseDoDia, avisoCruzado } = require("./src/fases");
const { PADRAO, erroNaConfig, soCampos, completar } = require("./src/config");
const { prepararTela, semTela } = require("./src/tela");
const { iniciaSozinho, mudarInicio } = require("./src/inicio");
const { juntarDias, gerarTxt } = require("./src/historico");

const SITE = "https://app.tangerino.com.br";
const URL_LOGIN = `${SITE}/Tangerino/pages/LoginPage`;
const URL_HORAS = `${SITE}/Tangerino/pages/apropriacao-horas?funcionalidade=5`;
const URL_PONTO = `${SITE}/Tangerino/?wicket:bookmarkablePage=:com.frw.tangerino.web.pages.web.cadastro.EditBaterPontoPage&funcionalidade=4`;
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const TAMANHO = { width: 190, height: 70 };
const GRANDE = { width: 380, height: 140 }; // quando dá a hora
const TIRA = { width: 22, height: 64 }; // recolhido na lateral

const LINUX = process.platform === "linux";
app.commandLine.appendSwitch("lang", "pt-BR"); // horas em 24h
if (LINUX) app.disableHardwareAcceleration(); // desnecessária aqui, e derruba o processo de vídeo em alguns drivers

// Dados fora da pasta do programa: cada usuário do Windows tem os seus, e reinstalar não apaga.
app.setPath("userData", process.env.RELOGIO_DADOS || path.join(app.getPath("appData"), "relogio-ponto"));
const TXT = path.join(app.getPath("userData"), "pontos.txt");
if (prepararTela(app)) return; // reabre com X11 ou Wayland
if (!app.requestSingleInstanceLock()) app.exit(0);

const arq = (nome) => path.join(app.getPath("userData"), nome);
const lerJson = (nome, padrao) => {
  try {
    return JSON.parse(fs.readFileSync(arq(nome), "utf8"));
  } catch {
    return padrao;
  }
};
const gravarJson = (nome, v) => fs.writeFileSync(arq(nome), JSON.stringify(v, null, 1));

// Segredos: criptografados pelo sistema (DPAPI no Windows, chaveiro no Linux), só abrem neste usuário.
const lerSegredo = (nome) => {
  try {
    return JSON.parse(safeStorage.decryptString(fs.readFileSync(arq(nome))));
  } catch {
    return null;
  }
};
const gravarSegredo = (nome, v) => {
  const semChaveiro = process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text";
  if (semChaveiro || !safeStorage.isEncryptionAvailable()) throw new Error("O sistema não tem onde guardar a senha com segurança (chaveiro indisponível).");
  fs.writeFileSync(arq(nome), safeStorage.encryptString(JSON.stringify(v)));
};

// Mede quanto a sessão dura (não guarda nada pessoal).
const anotarSessao = (msg) => fs.appendFileSync(arq("sessao.log"), `${new Date().toISOString()} ${msg}\n`);

let ses, timer, janelaLogin, janelaConta, janelaConfig;
let config = PADRAO;
let estado = { dias: [], lidoEm: null, precisaLogin: false, erro: null, lendo: false, batendo: false };

const contaDeHoje = (agora) => calcularDia(estado.dias.find((d) => d.data === hoje()), agora, config);

const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ---------- leitura ----------
async function salvarSessao() {
  // O filtro { domain } do Electron não devolve os cookies presos ao host (JSESSIONID), por isso filtro aqui.
  const cookies = (await ses.cookies.get({})).filter((c) => /(^|\.)tangerino\.com\.br$/.test(c.domain));
  gravarSegredo("sessao.bin", cookies);
}

async function restaurarSessao() {
  for (const c of lerSegredo("sessao.bin") || []) {
    const { name, value, path: p, secure, httpOnly, expirationDate, sameSite, hostOnly, domain } = c;
    const url = `https://${domain.replace(/^\./, "")}${p}`;
    await ses.cookies
      .set({ url, name, value, path: p, secure, httpOnly, expirationDate, sameSite, ...(hostOnly ? {} : { domain }) })
      .catch(() => {});
  }
}

async function atualizar() {
  if (estado.lendo) return false;
  estado.lendo = true;
  enviar();
  try {
    const r = await ses.fetch(URL_HORAS, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(45000) });
    if (!r.ok) throw new Error(`Sólides respondeu ${r.status}`);
    const html = await r.text();
    const dias = lerPagina(html);
    if (!dias) {
      if (!/codigoEmpregador|LoginPage|loginForm/.test(html + r.url)) throw new Error("página da Sólides mudou");
      if (!estado.precisaLogin) anotarSessao("sessao expirada ou sem login");
      estado.precisaLogin = true;
      estado.erro = null;
      return false;
    }
    if (estado.precisaLogin || !estado.lidoEm) anotarSessao("leitura ok");
    Object.assign(estado, { dias: juntarDias(estado.dias, dias), lidoEm: Date.now(), precisaLogin: false, erro: null });
    gravarJson("dados.json", { dias: estado.dias, lidoEm: estado.lidoEm });
    fs.writeFileSync(TXT, gerarTxt(estado.dias));
    await salvarSessao();
    return true;
  } catch (e) {
    estado.erro = e.message;
    anotarSessao(`erro: ${e.message}`);
    return false;
  } finally {
    estado.lendo = false;
    enviar();
  }
}

// ---------- timer ----------
let horaDeTeste = null;
const minutosAgora = (d = new Date()) => horaDeTeste ?? d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

function enviar() {
  if (!timer || timer.isDestroyed()) return;
  const d = new Date();
  const agora = minutosAgora(d);
  const conta = contaDeHoje(agora);
  timer.webContents.send("estado", {
    ...conta,
    fase: faseDoDia(conta, agora, grande, config),
    grande,
    proximo: proximoPonto(conta, agora),
    agora,
    lidoEm: estado.lidoEm,
    lidoHoje: !!estado.lidoEm && new Date(estado.lidoEm).toDateString() === d.toDateString(),
    precisaLogin: estado.precisaLogin,
    erro: estado.erro,
    lendo: estado.lendo,
    batendo: estado.batendo,
    recolhido,
    lado,
  });
}

function posicaoInicial() {
  const p = lerJson("posicao.json", null);
  const visivel = p && screen.getAllDisplays().some(({ bounds: a }) =>
    p.x >= a.x - 20 && p.y >= a.y - 20 && p.x + TAMANHO.width <= a.x + a.width + 20 && p.y + TAMANHO.height <= a.y + a.height + 20);
  if (visivel) return p;
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + a.width - TAMANHO.width - 16, y: a.y + a.height - TAMANHO.height - 16 };
}

// ---------- modo escondido na lateral ----------
let lateral = false;
let recolhido = false;
let lado = "direita";
let ultimoUso = Date.now();
let posicao = null; // canto do cartão aberto

// ---------- avisos: vibra faltando 5, 3 e 1 min; fica grande quando dá a hora ----------
let grande = false;
let vibracao = null;
let faseAnterior = { chave: null, falta: null };

function vibrar() {
  clearInterval(vibracao);
  const { x, y } = timer.getBounds();
  const tamanho = grande ? GRANDE : TAMANHO; // fixo: com escala do Windows, mover sem isso alarga a janela
  let n = 0;
  vibracao = setInterval(() => {
    if (++n > 50 || pegada) return pararVibracao();
    timer.setBounds({ x: x + (n % 2 ? 5 : -5), y: y + (n % 4 < 2 ? 2 : -2), ...tamanho });
  }, 45);
}
function pararVibracao() {
  if (!vibracao) return;
  clearInterval(vibracao);
  vibracao = null;
  if (!pegada) posicionar();
}

function diminuir() {
  if (!grande) return false;
  grande = false;
  ultimoUso = Date.now();
  posicionar();
  return true;
}

function vigiarAvisos() {
  const agora = minutosAgora();
  const f = faseDoDia(contaDeHoje(agora), agora, false, config);
  const falta = f?.alvo == null ? null : f.alvo - agora;
  const chave = f ? `${hoje()} ${f.chave}` : null;
  const mesma = chave === faseAnterior.chave;
  const aviso = mesma && falta != null ? avisoCruzado(faseAnterior.falta, falta, config.avisos) : null;
  faseAnterior = { chave, falta };
  if (!mesma) diminuir(); // bateu o ponto: o aviso já cumpriu o papel
  if (aviso == null) return;
  pararVibracao();
  recolhido = false; // escondido na lateral, ele aparece para avisar
  ultimoUso = Date.now();
  if (aviso === 0) grande = true;
  posicionar();
  vibrar();
}

function tique() {
  vigiarAvisos();
  vigiarUso();
  enviar();
}

// Coloca a janela no lugar certo para o modo atual.
function posicionar() {
  if (lateral) {
    const a = screen.getDisplayMatching({ ...posicao, ...TAMANHO }).workArea;
    lado = posicao.x + TAMANHO.width / 2 < a.x + a.width / 2 ? "esquerda" : "direita";
    const naBorda = (largura) => (lado === "esquerda" ? a.x : a.x + a.width - largura);
    posicao = { x: naBorda(TAMANHO.width), y: Math.min(Math.max(posicao.y, a.y), a.y + a.height - TAMANHO.height) };
    if (recolhido) {
      const y = posicao.y + Math.round((TAMANHO.height - TIRA.height) / 2);
      enviar();
      return timer.setBounds({ x: naBorda(TIRA.width), y, ...TIRA });
    }
  }
  if (grande) {
    // Cresce a partir do lugar dele, sem sair da tela.
    const a = screen.getDisplayMatching({ ...posicao, ...TAMANHO }).workArea;
    const dentro = (v, min, max) => Math.round(Math.min(Math.max(v, min), max));
    timer.setBounds({
      x: dentro(posicao.x + (TAMANHO.width - GRANDE.width) / 2, a.x, a.x + a.width - GRANDE.width),
      y: dentro(posicao.y + (TAMANHO.height - GRANDE.height) / 2, a.y, a.y + a.height - GRANDE.height),
      ...GRANDE,
    });
  } else timer.setBounds({ ...posicao, ...TAMANHO });
  enviar();
}

const gravarConfig = () => gravarJson("config.json", { lateral, ...config });

function mudarLateral(ligar) {
  lateral = recolhido = ligar;
  gravarConfig();
  posicionar();
}

function vigiarUso() {
  if (!lateral || recolhido) return;
  const c = screen.getCursorScreenPoint();
  const b = timer.getBounds();
  // No Linux a posição do mouse fora do app não é confiável: vale o último movimento (ver "mouse").
  const emCima = !LINUX && c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height;
  if (emCima || pegada || estado.batendo || estado.lendo) ultimoUso = Date.now();
  else if (Date.now() - ultimoUso >= config.recolher * 1000) {
    grande = false; // ninguém clicou no aviso: recolhe assim mesmo
    pararVibracao();
    recolhido = true;
    posicionar();
  }
}
ipcMain.on("mouse", () => (ultimoUso = Date.now()));
ipcMain.on("mostrar", () => {
  if (!recolhido) return;
  recolhido = false;
  ultimoUso = Date.now();
  posicionar();
});

const prefs = { preload: path.join(__dirname, "preload.js") };

function abrirTimer() {
  posicao = posicaoInicial();
  const salvo = lerJson("config.json", {});
  lateral = !!salvo.lateral;
  config = completar(salvo);
  timer = new BrowserWindow({
    ...TAMANHO, ...posicao,
    frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, title: "Relógio de ponto", webPreferences: prefs,
  });
  timer.setAlwaysOnTop(true, "screen-saver");
  timer.loadFile("ui/timer.html");
  timer.webContents.on("did-finish-load", posicionar);
  timer.on("closed", () => app.quit());
}

// ---------- login ----------
function abrirConta() {
  if (janelaConta) return janelaConta.focus();
  janelaConta = new BrowserWindow({ width: 360, height: 330, resizable: false, autoHideMenuBar: true, title: "Entrar na Sólides", webPreferences: prefs });
  janelaConta.loadFile("ui/conta.html");
  janelaConta.on("closed", () => (janelaConta = null));
}

function abrirConfig() {
  if (janelaConfig) return janelaConfig.focus();
  janelaConfig = new BrowserWindow({ width: 400, height: LINUX ? 580 : 500, useContentSize: true, resizable: false, autoHideMenuBar: true, title: "Configurações do relógio", webPreferences: prefs });
  janelaConfig.loadFile("ui/config.html");
  janelaConfig.on("closed", () => (janelaConfig = null));
}
ipcMain.handle("ler-config", () => ({ ...config, iniciarSozinho: iniciaSozinho(), linux: LINUX }));
ipcMain.handle("salvar-config", (_, nova) => {
  const erro = erroNaConfig(nova);
  if (erro) return erro;
  if (!mudarInicio(!!nova.iniciarSozinho)) return "Não consegui mudar o início junto com o computador.";
  const mudouTela = LINUX && nova.tela !== config.tela;
  config = soCampos(nova);
  gravarConfig();
  if (mudouTela) {
    app.relaunch({ args: semTela(process.argv.slice(1)) });
    app.quit();
    return null;
  }
  faseAnterior = { chave: null, falta: null }; // o alvo mudou: não é um aviso cruzado
  enviar();
  setImmediate(() => janelaConfig?.close());
  return null;
});

// Janela com página da Sólides, na sessão do app. aoCarregar recebe em que tela ela está.
function abrirSite(url, tamanho, aoCarregar) {
  const j = new BrowserWindow({ ...tamanho, autoHideMenuBar: true, title: "Sólides", webPreferences: { session: ses } });
  const wc = j.webContents;
  wc.setWindowOpenHandler(({ url: u }) => {
    if (/^https:\/\//.test(u)) shell.openExternal(u);
    return { action: "deny" };
  });
  wc.on("did-finish-load", async () => {
    if (!wc.getURL().startsWith(`${SITE}/`)) return;
    const tela = await wc.executeJavaScript(scriptPreencher(lerSegredo("conta.bin"))).catch(() => "login");
    if (!j.isDestroyed()) aoCarregar(tela, j);
  });
  j.loadURL(url).catch(() => {}); // a Sólides redireciona no meio do carregamento
  return j;
}

function entrar() {
  if (!lerSegredo("conta.bin")) return abrirConta();
  if (janelaLogin) return janelaLogin.focus();
  // O clique em "Acessar" é da pessoa: a página tem reCAPTCHA.
  janelaLogin = abrirSite(URL_LOGIN, { width: 480, height: 720 }, async (tela, j) => {
    if (tela === "login") return;
    anotarSessao("login feito");
    if (!(await atualizar()) || j.isDestroyed()) return;
    const continuar = Date.now() - pontoPedidoEm < 3 * 60000;
    j.close();
    if (continuar) baterPonto(); // o login foi pedido por um clique no emoji
    else verPontos({ reler: false });
  });
  janelaLogin.on("closed", () => {
    janelaLogin = null;
    pontoPedidoEm = 0;
  });
}

// ---------- bater ponto ----------
const TRAVA = 5 * 60000; // evita dois pontos seguidos por engano
let esperandoPonto = null;
let ultimoEnvio = 0;
let pontoPedidoEm = 0;

const pontosDeHoje = () => estado.dias.find((d) => d.data === hoje())?.pontos || [];
const batidas = () => pontosDeHoje().flatMap((p) => [p.entrada, p.saida]).filter((x) => x != null);

// Um clique no emoji = um ponto registrado. Com todos os do dia batidos, não bate mais nenhum.
const diaCompleto = () => contaDeHoje(minutosAgora()).completo;

async function baterPonto() {
  if (estado.batendo || diaCompleto()) return;
  if (!lerSegredo("conta.bin")) return abrirConta();
  estado.batendo = true;
  enviar();
  try {
    // Lê antes: confirma a sessão e vê se já não há ponto recente (batido pelo celular, por exemplo).
    if (!(await atualizar())) {
      if (estado.precisaLogin) {
        pontoPedidoEm = Date.now();
        return entrar();
      }
      return verPontos({ reler: false, titulo: "Ponto não registrado", aviso: "Não consegui falar com a Sólides. Nada foi enviado." });
    }
    const antes = batidas();
    const recente = antes.length && minutosAgora() - Math.max(...antes) < TRAVA / 60000;
    if (recente || Date.now() - ultimoEnvio < TRAVA)
      return verPontos({ reler: false, titulo: "Ponto não registrado", aviso: "Você acabou de bater. Espere 5 min para bater outro." });
    if (diaCompleto()) return verPontos({ reler: false, aviso: "Os pontos de hoje já foram batidos." });

    const r = await registrarNaSolides({
      ses, site: SITE, url: URL_PONTO, conta: lerSegredo("conta.bin"),
      aoClicar: () => (ultimoEnvio = Date.now()),
    });
    if (r.tipo === "login") {
      estado.precisaLogin = true;
      pontoPedidoEm = Date.now();
      return entrar();
    }
    if (r.tipo === "precisa-janela") {
      r.janela.on("closed", () => !timer.isDestroyed() && verPontos());
      return;
    }
    if (r.tipo === "recusado") {
      ultimoEnvio = 0;
      return verPontos({ reler: false, titulo: "Ponto não registrado", aviso: r.msg });
    }
    const leu = await atualizar();
    const entrou = leu && batidas().length > antes.length;
    if (entrou || r.tipo === "ok")
      return verPontos({ reler: false, titulo: "Ponto registrado", aviso: entrou ? "" : "A Sólides confirmou, mas o ponto ainda não aparece na lista." });
    return verPontos({ reler: false, titulo: "Não sei se registrou", aviso: `${r.msg} Confira na Sólides antes de bater de novo.` });
  } finally {
    estado.batendo = false;
    enviar();
  }
}

// Reserva, caso a empresa só autorize o navegador de sempre.
function baterPontoNoChrome() {
  if (fs.existsSync(CHROME)) spawn(CHROME, [`--app=${URL_PONTO}`, "--window-size=1100,760"], { detached: true, stdio: "ignore" }).unref();
  else shell.openExternal(URL_PONTO);
  esperarPontoNovo();
}

// O Chrome tem outra sessão, então dá para reler até o ponto novo aparecer (no máximo 5 min).
function esperarPontoNovo() {
  const assinatura = () => JSON.stringify(pontosDeHoje());
  let antes = null;
  let tentativas = 0;
  const reler = async () => {
    const ok = await atualizar();
    if (ok && antes === null) antes = assinatura();
    const mudou = ok && assinatura() !== antes;
    if (mudou) verPontos({ reler: false });
    if (mudou || estado.precisaLogin || ++tentativas >= 15) clearInterval(esperandoPonto);
  };
  clearInterval(esperandoPonto);
  esperandoPonto = setInterval(reler, 20000);
  reler();
}

// ---------- notificação com os pontos de hoje ----------
let janelaPontos = null;
async function verPontos({ reler = true, titulo, aviso } = {}) {
  janelaPontos?.close();
  const j = (janelaPontos = new BrowserWindow({
    width: 244, height: 60, show: false, frame: false, transparent: true, hasShadow: false, resizable: false,
    focusable: false, alwaysOnTop: true, skipTaskbar: true, title: "Pontos de hoje", webPreferences: prefs,
  }));
  j.setAlwaysOnTop(true, "screen-saver");
  j.on("closed", () => janelaPontos === j && (janelaPontos = null));
  await j.loadFile("ui/pontos.html").catch(() => {});
  const mandar = (p) => !j.isDestroyed() && j.webContents.send("pontos", p);

  let ok = true;
  if (reler) {
    mandar({ titulo: "Verificando os pontos…", linhas: [] });
    ok = await atualizar();
    if (estado.precisaLogin) {
      if (!j.isDestroyed()) j.close();
      return entrar(); // depois do login a notificação abre sozinha
    }
  }
  const doDia = resumoDoDia(estado.dias.find((d) => d.data === hoje()), minutosAgora(), config);
  const lido = estado.lidoEm ? new Date(estado.lidoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "nunca";
  mandar({
    titulo: titulo || (doDia.length ? "Pontos de hoje" : "Nenhum ponto hoje"),
    linhas: doDia,
    ...saldos(estado.dias, hoje(), minutosAgora(), config),
    aviso: aviso ?? (ok ? "" : `Não consegui verificar agora. Última leitura: ${lido}`),
  });
  setTimeout(() => !j.isDestroyed() && j.close(), 10000);
}
ipcMain.on("fechar-pontos", () => janelaPontos?.close());
ipcMain.on("tamanho-pontos", (_, altura) => {
  if (!janelaPontos) return;
  const t = timer.getBounds();
  const a = screen.getDisplayMatching(t).workArea;
  const width = 244, height = Math.min(Math.max(40, Number(altura) || 60), a.height);
  const x = Math.min(Math.max(a.x + 8, t.x + t.width - width), a.x + a.width - width - 8);
  const y = t.y - height - 6 >= a.y ? t.y - height - 6 : Math.min(t.y + t.height + 6, a.y + a.height - height);
  janelaPontos.setBounds({ x: Math.round(x), y: Math.round(Math.min(y, a.y + a.height - height)), width, height: Math.round(height) });
  janelaPontos.showInactive();
});

// ---------- mensagens da tela ----------
let pegada = null;
ipcMain.on("arrastar", (_, fase) => {
  const c = screen.getCursorScreenPoint();
  if (grande || fase === "solta") return void (pegada = null); // grande não arrasta: o clique diminui
  if (fase === "inicio") {
    pararVibracao();
    const [x, y] = timer.getPosition();
    pegada = { dx: c.x - x, dy: c.y - y };
  } else if (pegada) {
    timer.setBounds({ x: c.x - pegada.dx, y: c.y - pegada.dy, ...TAMANHO });
    if (fase === "fim") {
      const [x, y] = timer.getPosition();
      pegada = null;
      posicao = { x, y };
      posicionar(); // na lateral, volta a encostar na borda
      gravarJson("posicao.json", posicao);
    }
  }
});
ipcMain.on("clique", () => diminuir() || verPontos());
ipcMain.on("bater-ponto", () => {
  diminuir();
  baterPonto();
});
ipcMain.on("menu", () =>
  Menu.buildFromTemplate([
    { label: "Abrir tela de ponto no Chrome", click: baterPontoNoChrome },
    { label: "Ver pontos de hoje", click: () => verPontos() },
    { label: "Abrir pontos.txt", enabled: fs.existsSync(TXT), click: () => shell.openPath(TXT) },
    { type: "separator" },
    { label: "Esconder na lateral", type: "checkbox", checked: lateral, click: (item) => mudarLateral(item.checked) },
    { type: "separator" },
    { label: "Configurações…", click: abrirConfig },
    { label: "Entrar na Sólides", click: entrar },
    { label: "Trocar código ou PIN", click: abrirConta },
    { type: "separator" },
    { label: "Fechar relógio", click: () => app.quit() },
  ]).popup({ window: timer }));
ipcMain.handle("salvar-conta", (_, { codigo, pin }) => {
  codigo = String(codigo || "").trim();
  pin = String(pin || "").trim();
  if (!codigo || !pin) return "Preencha o código e o PIN.";
  try {
    gravarSegredo("conta.bin", { codigo, pin });
  } catch (e) {
    return e.message;
  }
  setImmediate(() => {
    janelaConta?.close();
    janelaLogin?.close();
    setImmediate(entrar);
  });
  return null;
});

// ---------- início ----------
app.on("second-instance", () => {
  timer?.show();
  if (recolhido) {
    recolhido = false;
    ultimoUso = Date.now();
    posicionar();
  }
});
app.on("window-all-closed", () => app.quit());
app.whenReady().then(async () => {
  ses = session.fromPartition("persist:solides");
  // Localização e câmera só para a Sólides, que pode exigir as duas ao bater ponto.
  ses.setPermissionRequestHandler((wc, permissao, responder) =>
    responder(["geolocation", "media"].includes(permissao) && wc.getURL().startsWith(`${SITE}/`)));
  Object.assign(estado, lerJson("dados.json", {}));
  abrirTimer();
  setInterval(tique, 1000);
  if (process.env.RELOGIO_TESTE)
    return require("./test/visual")({ timer, estado, hoje, tique, mudarLateral, verPontos, abrirConfig, janelaPontos: () => janelaPontos, hora: (h) => (horaDeTeste = h) });
  if (!fs.existsSync(TXT) && estado.dias.length) fs.writeFileSync(TXT, gerarTxt(estado.dias));
  if (!lerSegredo("conta.bin")) abrirConta(); // primeiro uso
  await restaurarSessao(); // sem leitura automática: só busca os pontos quando a pessoa clica
});
