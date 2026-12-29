const { spawn } = require("node:child_process");
const { app, BrowserWindow, Menu, net, Notification, ipcMain, safeStorage, screen, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { lerPagina } = require("./src/ler-pagina");
const { calcularDia, proximoPonto } = require("./src/calculo");
const { scriptPreencher } = require("./src/preencher");
const { baterPonto: registrarNaSolides } = require("./src/bater");
const { resumoDoDia, saldos } = require("./src/resumo");
const { faseDoDia, avisoCruzado } = require("./src/fases");
const { PADRAO, erroNaConfig, soCampos, completar } = require("./src/config");
const { bater, corrigir, comHoje, empresaDoDia, historico } = require("./src/manual");
const { pendentes, limpar, comLocais } = require("./src/local");
const { baixar, instalarWindows, instalarLinux, limparSobras } = require("./src/instalar");
const { maisNova, ultimaVersao, BAIXAR } = require("./src/atualizacao");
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
const arqTxt = () => path.join(app.getPath("userData"), manual() ? "pontos-manual.txt" : "pontos.txt");
app.setAppUserModelId("relogio-ponto"); // o mesmo do instalador: o Windows exige para notificar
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

// Modo manual: os pontos são anotados aqui, sem a Sólides.
const manual = () => config.modo === "manual";
let livro = {}; // id da empresa -> { nome, dias }
let escolha = null; // empresa escolhida no menu, só para hoje
const empresa = () => empresaDoDia(config.empresas, livro, hoje(), escolha);
const cfgDa = ({ jornada, almoco, dias }) => ({ ...config, seguirSolides: false, jornada, almoco, dias });
const cfgConta = () => (manual() ? cfgDa(empresa()) : config);
let locais = {}; // data -> pontos confirmados que o histórico da Sólides ainda não mostra
const diasVistos = () => (manual() ? comHoje(livro[empresa().id]?.dias || [], hoje(), cfgConta()) : comLocais(estado.dias, locais, config.jornada));
const aguardando = () => (manual() ? 0 : pendentes(estado.dias.find((d) => d.data === hoje()), locais[hoje()] || []).length);
const diaDeHoje = () => diasVistos().find((d) => d.data === hoje());
const contaDeHoje = (agora) => calcularDia(diaDeHoje(), agora, cfgConta());

function carregarDias() {
  Object.assign(estado, { dias: [], lidoEm: null, precisaLogin: false, erro: null }, manual() ? {} : lerJson("dados.json", {}));
  livro = lerJson("manual.json", {});
  locais = lerJson("pontos-locais.json", {});
}
function gravarManual(e, dias) {
  livro[e.id] = { nome: e.nome, dias };
  gravarJson("manual.json", livro);
  fs.writeFileSync(arqTxt(), Object.values(livro).map((l) => `${l.nome}\r\n${gerarTxt(l.dias)}`).join("\r\n"));
  enviar();
}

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

let leitura = null; // quem pedir durante uma leitura espera a mesma
const atualizar = () => (manual() ? Promise.resolve(true) : (leitura ??= lerSolides().finally(() => (leitura = null))));

// Página de login de verdade. Uma página de erro pode ter link para o login, e isso não é sessão vencida.
const ehLogin = (html, url) => /LoginPage/.test(url) || /name="[^"]*codigoEmpregador"/.test(html);

async function lerSolides() {
  estado.lendo = true;
  enviar();
  try {
    const r = await ses.fetch(URL_HORAS, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(25000) });
    if (!r.ok) throw new Error(`Sólides respondeu ${r.status}`);
    const html = await r.text();
    const dias = lerPagina(html);
    if (!dias) {
      if (!ehLogin(html, r.url)) throw new Error("a página de pontos abriu sem os pontos");
      if (!estado.precisaLogin) anotarSessao("sessao expirada ou sem login");
      estado.precisaLogin = true;
      estado.erro = null;
      return false;
    }
    if (estado.precisaLogin || !estado.lidoEm) anotarSessao("leitura ok");
    Object.assign(estado, { dias: juntarDias(estado.dias, dias), lidoEm: Date.now(), precisaLogin: false, erro: null });
    gravarJson("dados.json", { dias: estado.dias, lidoEm: estado.lidoEm });
    guardarLocais(limpar(locais, dias, hoje()));
    fs.writeFileSync(arqTxt(), gerarTxt(diasVistos()));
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

function guardarLocais(novos) {
  if (JSON.stringify(novos) === JSON.stringify(locais)) return;
  locais = novos;
  gravarJson("pontos-locais.json", locais);
}
const motivo = () => (/ERR_(INTERNET|NAME|NETWORK|ADDRESS|PROXY)/.test(estado.erro || "") ? "Sem internet" : "Histórico da Sólides fora do ar");
const lidoAs = () => (estado.lidoEm ? new Date(estado.lidoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null);
const avisoForaDoAr = () => (lidoAs() ? `Estes são os pontos salvos neste computador, lidos em ${lidoAs()}.` : "Ainda não há pontos salvos neste computador.");
const avisoAguardando = () => {
  const n = aguardando();
  return n ? `${n > 1 ? `${n} pontos batidos aqui ainda não aparecem` : "1 ponto batido aqui ainda não aparece"} no histórico da Sólides.` : "";
};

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
    versaoNova,
    empresa: manual() ? empresa().nome : null,
    foraDoAr: estado.erro ? motivo() : null,
    baixando,
    lidoHoje: manual() || !!locais[hoje()] || !!estado.lidoEm && new Date(estado.lidoEm).toDateString() === d.toDateString(),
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
  clearInterval(vibracao); // senão a vibração devolve o tamanho grande
  vibracao = null;
  grande = false;
  ultimoUso = Date.now();
  posicionar();
  return true;
}

function vigiarAvisos() {
  const agora = minutosAgora();
  const f = faseDoDia(contaDeHoje(agora), agora, false, config);
  const falta = f?.alvo == null ? null : f.alvo - agora;
  const chave = f ? `${hoje()} ${manual() ? empresa().id : ""} ${f.chave}` : null;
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
  janelaConta = new BrowserWindow({ width: 360, height: 470, useContentSize: true, resizable: false, autoHideMenuBar: true, title: "Entrar na Sólides", webPreferences: prefs });
  janelaConta.loadFile("ui/conta.html");
  janelaConta.on("closed", () => (janelaConta = null));
}

function abrirConfig() {
  if (janelaConfig) return janelaConfig.focus();
  janelaConfig = new BrowserWindow({ width: 400, height: LINUX ? 640 : 560, useContentSize: true, minWidth: 416, autoHideMenuBar: true, title: "Configurações do relógio", webPreferences: prefs });
  janelaConfig.loadFile("ui/config.html");
  janelaConfig.on("closed", () => (janelaConfig = null));
}
// Cada modo tem o próprio arquivo: trocar não mistura nem apaga pontos.
function trocarModo() {
  clearInterval(esperandoPonto);
  carregarDias();
  janelaPontos?.close();
  if (manual()) {
    janelaLogin?.close();
    janelaConta?.close();
  } else {
    janelaCorrigir?.close();
    janelaHistorico?.close();
    if (!lerSegredo("conta.bin")) abrirConta();
  }
}
ipcMain.handle("usar-manual", () => {
  if (estado.lendo || estado.batendo) return "Espere a Sólides responder e tente de novo.";
  config = { ...config, modo: "manual" };
  gravarConfig();
  setImmediate(() => {
    trocarModo();
    enviar();
    abrirConfig(); // para definir horas e dias
  });
  return null;
});

let janelaCorrigir = null;
let janelaHistorico = null;
let aCorrigir = null; // { data, id } que a janela deve abrir
function abrirCorrigir(dia = null) {
  aCorrigir = dia;
  if (janelaCorrigir) {
    janelaCorrigir.reload();
    return janelaCorrigir.focus();
  }
  janelaCorrigir = new BrowserWindow({ width: 400, height: 470, useContentSize: true, autoHideMenuBar: true, title: "Corrigir pontos", webPreferences: prefs });
  janelaCorrigir.loadFile("ui/corrigir.html");
  janelaCorrigir.on("closed", () => (janelaCorrigir = null));
}
function abrirHistorico() {
  if (janelaHistorico) return janelaHistorico.focus();
  janelaHistorico = new BrowserWindow({ width: 760, height: 600, useContentSize: true, minWidth: 560, minHeight: 360, autoHideMenuBar: true, title: "Todos os pontos", webPreferences: prefs });
  janelaHistorico.loadFile("ui/historico.html");
  janelaHistorico.on("closed", () => (janelaHistorico = null));
}
ipcMain.handle("ler-dia", (_, pedido) => {
  const { data = hoje(), id = empresa().id } = pedido || aCorrigir || {};
  return {
    data, id, hoje: hoje(), pontos: livro[id]?.dias.find((d) => d.data === data)?.pontos || [],
    empresas: config.empresas.map(({ id, nome }) => ({ id, nome })),
  };
});
ipcMain.handle("corrigir-dia", (_, { data, id, pontos }) => {
  const e = config.empresas.find((x) => x.id === id);
  if (!manual() || !e) return "Escolha uma empresa das configurações.";
  const r = corrigir(livro[id]?.dias || [], data, pontos, hoje(), Math.floor(minutosAgora()), cfgDa(e));
  if (r.erro) return r.erro;
  gravarManual(e, r.dias);
  faseAnterior = { chave: null, falta: null };
  janelaHistorico?.webContents.send("historico-mudou");
  setImmediate(() => janelaCorrigir?.close());
  return null;
});
ipcMain.handle("ler-historico", (_, mes) => {
  const m = /^\d{4}-\d{2}$/.test(mes || "") ? mes : hoje().slice(0, 7);
  return { mes: m, mesAtual: hoje().slice(0, 7), ativas: config.empresas.map((e) => e.id), ...historico(livro, config.empresas, m, hoje(), Math.floor(minutosAgora())) };
});
ipcMain.on("abrir-corrigir", (_, dia) => abrirCorrigir(dia));

ipcMain.handle("ler-config", () => ({ ...config, iniciarSozinho: iniciaSozinho(), linux: LINUX }));
ipcMain.handle("salvar-config", (_, nova) => {
  const erro = erroNaConfig(nova);
  if (erro) return erro;
  if (nova.modo !== config.modo && (estado.lendo || estado.batendo)) return "Espere a Sólides responder e salve de novo.";
  if (!mudarInicio(!!nova.iniciarSozinho)) return "Não consegui mudar o início junto com o computador.";
  const mudouModo = nova.modo !== config.modo;
  const mudouTela = LINUX && nova.tela !== config.tela;
  config = soCampos(nova);
  gravarConfig();
  if (mudouTela) {
    app.relaunch({ args: semTela(process.argv.slice(1)) });
    app.quit();
    return null;
  }
  if (mudouModo) trocarModo();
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
    const leu = await atualizar();
    if (j.isDestroyed()) return;
    if (!leu) {
      // Entrou, mas o histórico não abre: não adianta pedir login de novo.
      if (estado.precisaLogin) Object.assign(estado, { precisaLogin: false, erro: "o login funcionou, mas a página de pontos não abriu" });
      await salvarSessao();
    }
    const continuar = Date.now() - pontoPedidoEm < 3 * 60000;
    j.close();
    if (continuar) baterPonto(); // o login foi pedido por um clique no emoji
    else verPontos({ reler: false, foraDoAr: !leu });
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

const pontosDeHoje = () => diaDeHoje()?.pontos || [];
const batidas = () => pontosDeHoje().flatMap((p) => [p.entrada, p.saida]).filter((x) => x != null);

// Um clique no emoji = um ponto registrado. Com todos os do dia batidos, não bate mais nenhum.
const diaCompleto = () => contaDeHoje(minutosAgora()).completo;

const maisDeUma = () => config.empresas.length > 1;

async function baterPonto() {
  if (manual()) {
    const e = empresa();
    const dias = bater(livro[e.id]?.dias || [], hoje(), Math.floor(minutosAgora()), cfgDa(e));
    if (!dias) return verPontos({ titulo: "Ponto não anotado", aviso: "Você acabou de bater. Espere 1 minuto para bater outro." });
    escolha = { data: hoje(), id: e.id }; // continua nela depois da saída
    gravarManual(e, dias);
    return verPontos({ titulo: `Ponto anotado${maisDeUma() ? `: ${e.nome}` : ""}` });
  }
  if (estado.batendo || diaCompleto()) return;
  if (!lerSegredo("conta.bin")) return abrirConta();
  estado.batendo = true;
  enviar();
  try {
    // Lê antes: confirma a sessão e vê se já não há ponto recente (batido pelo celular, por exemplo).
    // Histórico fora do ar não impede: a tela de bater ponto é outra e confirma sozinha.
    if (!(await atualizar()) && estado.precisaLogin) {
      pontoPedidoEm = Date.now();
      return entrar();
    }
    const antes = batidas();
    const recente = antes.length && minutosAgora() - Math.max(...antes) < TRAVA / 60000;
    if (recente || Date.now() - ultimoEnvio < TRAVA)
      return verPontos({ reler: false, titulo: "Ponto não registrado", aviso: "Você acabou de bater. Espere 5 min para bater outro." });
    if (diaCompleto()) return verPontos({ reler: false, aviso: "Os pontos de hoje já foram batidos." });

    let dataDoClique = hoje(), minutoDoClique = Math.floor(minutosAgora());
    const r = await registrarNaSolides({
      ses, site: SITE, url: URL_PONTO, conta: lerSegredo("conta.bin"),
      aoClicar: () => {
        ultimoEnvio = Date.now();
        dataDoClique = hoje();
        minutoDoClique = Math.floor(minutosAgora());
      },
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
    const naSolides = () => (estado.dias.find((d) => d.data === hoje())?.pontos || []).flatMap((p) => [p.entrada, p.saida]).filter((x) => x != null).length;
    const tinha = naSolides();
    if (r.tipo === "ok") guardarLocais({ ...locais, [dataDoClique]: [...(locais[dataDoClique] || []), minutoDoClique] });
    const leu = await atualizar();
    const entrou = leu && naSolides() > tinha;
    if (entrou || r.tipo === "ok")
      return verPontos({ reler: false, titulo: "Ponto registrado", aviso: [estado.erro ? `${motivo()}.` : "", avisoAguardando()].filter(Boolean).join(" ") });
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
async function verPontos({ reler = true, titulo, aviso, foraDoAr = false } = {}) {
  janelaPontos?.close();
  const j = (janelaPontos = new BrowserWindow({
    width: 244, height: 60, show: false, frame: false, transparent: true, hasShadow: false, resizable: false,
    focusable: false, alwaysOnTop: true, skipTaskbar: true, title: "Pontos de hoje", webPreferences: prefs,
  }));
  j.setAlwaysOnTop(true, "screen-saver");
  j.on("closed", () => janelaPontos === j && (janelaPontos = null));
  await j.loadFile("ui/pontos.html").catch(() => {});
  const mandar = (p) => !j.isDestroyed() && j.webContents.send("pontos", p);

  let ok = !foraDoAr;
  if (reler && !manual()) {
    const salvos = resumoDoDia(diaDeHoje(), minutosAgora(), cfgConta());
    mandar({ titulo: "Verificando na Sólides…", linhas: salvos, aviso: salvos.length ? "Pontos salvos neste computador." : "" });
    ok = await atualizar();
    if (estado.precisaLogin) {
      if (!j.isDestroyed()) j.close();
      return entrar(); // depois do login a notificação abre sozinha
    }
  }
  const doDia = resumoDoDia(diaDeHoje(), minutosAgora(), cfgConta());
  mandar({
    titulo: titulo || (!ok ? motivo() : doDia.length ? "Pontos de hoje" : "Nenhum ponto hoje") + (manual() && maisDeUma() ? `: ${empresa().nome}` : ""),
    linhas: doDia,
    ...saldos(diasVistos(), hoje(), minutosAgora(), cfgConta()),
    aviso: aviso ?? [ok ? "" : avisoForaDoAr(), avisoAguardando()].filter(Boolean).join(" "),
  });
  setTimeout(() => !j.isDestroyed() && j.close(), ok ? 10000 : 20000); // mais tempo para ler o aviso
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
function menuManual() {
  const trocar = config.empresas.map((e) => ({
    label: e.nome, type: "radio", checked: e.id === empresa().id,
    click: () => {
      escolha = { data: hoje(), id: e.id };
      if (empresa().id !== e.id) verPontos({ aviso: `Bata a saída em ${empresa().nome} antes de trocar.` });
      enviar();
    },
  }));
  return [
    ...(maisDeUma() ? [{ label: "Empresa", submenu: trocar }] : []),
    { label: "Todos os pontos…", click: abrirHistorico },
    { label: "Corrigir pontos…", click: () => abrirCorrigir() },
  ];
}
ipcMain.on("menu", () =>
  Menu.buildFromTemplate([
    ...(versaoNova ? [{ label: `Atualizar para ${versaoNova}…`, enabled: baixando == null, click: instalarVersao }, { type: "separator" }] : []),
    ...(manual() ? menuManual() : [{ label: "Abrir tela de ponto no Chrome", click: baterPontoNoChrome }]),
    { label: "Ver pontos de hoje", click: () => verPontos() },
    { label: `Abrir ${path.basename(arqTxt())}`, enabled: fs.existsSync(arqTxt()), click: () => shell.openPath(arqTxt()) },
    { type: "separator" },
    { label: "Esconder na lateral", type: "checkbox", checked: lateral, click: (item) => mudarLateral(item.checked) },
    { type: "separator" },
    { label: "Configurações…", click: abrirConfig },
    ...(manual() ? [] : [{ label: "Entrar na Sólides", click: entrar }, { label: "Trocar código ou PIN", click: abrirConta }]),
    { type: "separator" },
    { label: "Procurar atualização", click: () => procurarVersao({ pedido: true }) },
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

// ---------- aviso de versão nova ----------
let versaoNova = null;
function notificar(title, body, aoClicar) {
  const n = new Notification({ title, body });
  if (aoClicar) n.on("click", aoClicar);
  n.show();
}
// pedido = a pessoa clicou em "Procurar atualização": confere na hora e sempre responde.
async function procurarVersao({ pedido = false } = {}) {
  let { data, versao } = lerJson("atualizacao.json", {});
  if (pedido || data !== hoje()) {
    try {
      ({ versao } = await ultimaVersao((url, op) => net.fetch(url, op)));
      gravarJson("atualizacao.json", { data: hoje(), versao });
    } catch {
      // sem internet: tenta de novo na próxima hora
      if (pedido) return notificar("Não consegui procurar atualização", "Confira a internet e tente de novo.");
    }
  }
  if (!maisNova(versao, app.getVersion())) {
    if (pedido) notificar("O relógio está atualizado", `Você já usa a versão ${app.getVersion()}, a mais nova.`);
    return;
  }
  if (versao === versaoNova && !pedido) return;
  versaoNova = versao;
  enviar();
  notificar(`Relógio de Ponto ${versao} disponível`, "Clique para atualizar. Seus dados continuam.", instalarVersao);
}

let baixando = null; // porcentagem
const pastaBaixados = () => path.join(app.getPath("userData"), "atualizacao");
async function instalarVersao() {
  if (baixando != null) return;
  if (!app.isPackaged) return void shell.openExternal(BAIXAR);
  baixando = 0;
  enviar();
  try {
    const buscar = (url, op) => net.fetch(url, op);
    const nova = await ultimaVersao(buscar);
    if (!maisNova(nova.versao, app.getVersion())) throw new Error("não há versão mais nova");
    const arquivo = await baixar(nova, pastaBaixados(), buscar, (n) => (baixando = n));
    while (estado.batendo) await new Promise((r) => setTimeout(r, 500)); // nunca fecha no meio de um ponto
    if (LINUX) {
      await instalarLinux(arquivo, process.execPath);
      app.relaunch({ execPath: process.execPath, args: semTela(process.argv.slice(1)) });
    } else await instalarWindows(arquivo);
    app.quit();
  } catch (e) {
    baixando = null;
    enviar();
    anotarSessao(`atualizacao: ${e.message}`);
    notificar("Não consegui atualizar", "O relógio continua funcionando. Clique para baixar pelo navegador.", () => shell.openExternal(BAIXAR));
  }
}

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
  abrirTimer();
  carregarDias();
  setInterval(tique, 1000);
  if (app.isPackaged) {
    limparSobras(pastaBaixados(), process.execPath);
    setTimeout(() => procurarVersao(), 10000);
    setInterval(() => procurarVersao(), 3600000); // só vai à internet uma vez por dia
  }
  // Enquanto o histórico estiver fora do ar ou atrasado, tenta de novo sozinho.
  setInterval(() => (estado.erro || Object.keys(locais).length) && !manual() && !estado.precisaLogin && !estado.batendo && atualizar(), 10 * 60000);
  if (process.env.RELOGIO_TESTE)
    return require("./test/visual")({ timer, estado, hoje, tique, mudarLateral, verPontos, abrirConfig, abrirCorrigir, abrirHistorico, procurarVersao, baterPonto, janelaPontos: () => janelaPontos, hora: (h) => (horaDeTeste = h) });
  if (!manual() && !fs.existsSync(arqTxt()) && estado.dias.length) fs.writeFileSync(arqTxt(), gerarTxt(estado.dias));
  if (!manual() && !lerSegredo("conta.bin")) abrirConta(); // primeiro uso
  await restaurarSessao(); // sem leitura automática: só busca os pontos quando a pessoa clica
});
