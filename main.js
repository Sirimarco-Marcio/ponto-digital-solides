const { spawn } = require("node:child_process");
const { app, BrowserWindow, Menu, net, Notification, ipcMain, safeStorage, screen, session, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { lerPagina } = require("./src/ler-pagina");
const { calcularDia, proximoPonto, opcoesDeSaida, hhmm } = require("./src/calculo");
const { scriptPreencher, scriptEntrar, scriptFaixa } = require("./src/preencher");
const { baterPonto: registrarNaSolides } = require("./src/bater");
const { resumoDoDia, saldos } = require("./src/resumo");
const { faseDoDia, avisoCruzado } = require("./src/fases");
const { PADRAO, erroNaConfig, soCampos, completar } = require("./src/config");
const { bater, corrigir, comHoje, empresaDoDia, historico } = require("./src/manual");
const { normalizar, horas, deTrabalho, pendentes, limpar, comLocais, duvidas } = require("./src/local");
const { MOTIVOS, anotar, comMotivos } = require("./src/motivos");
const { gravarSeguro, gravarJson, lerJson } = require("./src/arquivos");
const { medirDesvio, aposSalto, avisoDoRelogio } = require("./src/relogio-certo");
const { baixar, instalarWindows, instalarLinux, limparSobras } = require("./src/instalar");
const { maisNova, ultimaVersao, versaoAnterior, BAIXAR } = require("./src/atualizacao");
const { prepararTela, semTela } = require("./src/tela");
const { iniciaSozinho, mudarInicio } = require("./src/inicio");
const { juntarDias, mudouAPagina, gerarTxt } = require("./src/historico");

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
// O mesmo do instalador: o Windows exige para notificar. Rodando do código é outro, para não criar um atalho por cima do instalado.
app.setAppUserModelId(app.isPackaged ? "relogio-ponto" : "relogio-ponto-dev");
if (prepararTela(app)) return; // reabre com X11 ou Wayland
if (!app.requestSingleInstanceLock()) app.exit(0);

const arq = (nome) => path.join(app.getPath("userData"), nome);
// Mede quanto a sessão dura (não guarda nada pessoal).
const anotarSessao = (msg) => {
  try {
    fs.appendFileSync(arq("sessao.log"), `${new Date().toISOString()} ${msg}\n`);
  } catch {} // o diário não pode atrapalhar o relógio
};

// Arquivo que existe mas não abre: enquanto não abrir, nada é gravado por cima dele.
const presos = new Set();
const ehObjeto = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function ler(nome, padrao, valido = ehObjeto) {
  try {
    const lido = lerJson(arq(nome), padrao, valido);
    presos.delete(nome);
    return lido;
  } catch (e) {
    presos.add(nome);
    anotarSessao(`nao abriu ${nome}: ${e.code || e.message}`);
    return { valor: padrao, origem: "preso" };
  }
}
function gravar(nome, v, opcoes) {
  if (presos.has(nome)) return false;
  try {
    gravarJson(arq(nome), v, opcoes);
    return true;
  } catch (e) {
    anotarSessao(`nao gravou ${nome}: ${e.code || e.message}`);
    return false;
  }
}
function gravarTxt(conteudo) {
  try {
    fs.writeFileSync(arqTxt(), conteudo);
  } catch (e) {
    anotarSessao(`nao gravou ${path.basename(arqTxt())}: ${e.code || e.message}`); // aberto em outro programa
  }
}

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
  gravarSeguro(arq(nome), safeStorage.encryptString(JSON.stringify(v)));
};

let ses, timer, janelaLogin, janelaConta, janelaConfig;
let config = PADRAO;
let estado = { dias: [], lidoEm: null, precisaLogin: false, erro: null, erroDia: null, lendo: false, batendo: false };

// Modo manual: os pontos são anotados aqui, sem a Sólides.
const manual = () => config.modo === "manual";
let livro = {}; // id da empresa -> { nome, dias }
let escolha = null; // empresa escolhida no menu, só para hoje
const empresa = () => empresaDoDia(config.empresas, livro, hoje(), escolha);
const cfgDa = ({ jornada, almoco, dias }) => ({ ...config, seguirSolides: false, jornada, almoco, dias });
const cfgConta = () => (manual() ? cfgDa(empresa()) : config);
let locais = {}; // data -> pontos batidos aqui que o histórico ainda não mostra, e as dúvidas
let motivos = {}; // data -> [{ h, motivo }] das saídas
let emEnvio = null; // o ponto que está sendo enviado agora ainda não é dúvida
const mesmoPonto = (a) => (b) => !!a && a.data === b.data && a.h === b.h;
const abertas = () => (manual() ? [] : duvidas(locais).filter((d) => !mesmoPonto(emEnvio)(d)));
const aberta = (d) => abertas().find(mesmoPonto(d));
const diasVistos = () => (manual() ? comHoje(livro[empresa().id]?.dias || [], hoje(), cfgConta()) : comLocais(estado.dias, locais, config.jornada))
  .map((d) => (motivos[d.data] ? comMotivos(d, motivos[d.data]) : d));
const aguardando = () => (manual() ? 0 : pendentes(estado.dias.find((d) => d.data === hoje()), (locais[hoje()] || []).filter((p) => p.incerto == null)).length);
const diaDeHoje = () => diasVistos().find((d) => d.data === hoje());
const contaDeHoje = (agora) => calcularDia(diaDeHoje(), agora, cfgConta());

// Cada abrir… junta o arquivo ao que já está na memória: serve para abrir o app e para um arquivo que se soltou.
function abrirDados() {
  const { dias, lidoEm } = ler("dados.json", { dias: [], lidoEm: null }, (v) => Array.isArray(v?.dias)).valor;
  Object.assign(estado, { dias: juntarDias(dias, estado.dias), lidoEm: estado.lidoEm ?? lidoEm });
}
function abrirLocais() {
  const junto = normalizar(ler("pontos-locais.json", {}).valor);
  for (const [data, lista] of Object.entries(locais))
    junto[data] = [...(junto[data] || []).filter((p) => !lista.some((q) => q.h === p.h)), ...lista];
  locais = junto;
}
function abrirMotivos() {
  const junto = {};
  for (const [data, lista] of [...Object.entries(ler("motivos.json", {}).valor), ...Object.entries(motivos)])
    for (const m of Array.isArray(lista) ? lista : [])
      if (Number.isInteger(m?.h) && MOTIVOS.includes(m.motivo)) junto[data] = anotar(junto[data] || [], m.h, m.motivo);
  motivos = junto;
}
const livroValido = (v) => ehObjeto(v) && Object.values(v).every((l) => Array.isArray(l?.dias));
function abrirLivro() {
  const { valor, origem } = ler("manual.json", {}, livroValido);
  livro = valor;
  if (origem === "copia") notificar("Recuperei os seus pontos", "O arquivo estava estragado e usei a cópia mais nova. Confira os últimos pontos.");
  if (origem === "perdido") notificar("O arquivo dos pontos estava estragado", "Guardei o arquivo estragado na pasta de dados. Comecei um novo.");
}
function carregarDias() {
  Object.assign(estado, { dias: [], lidoEm: null, precisaLogin: false, erro: null });
  locais = {};
  motivos = {};
  if (!manual()) abrirDados();
  abrirLocais();
  abrirMotivos();
  abrirLivro();
}
function carregarConfig() {
  const salvo = ler("config.json", {}).valor;
  lateral = !!salvo.lateral;
  config = completar(salvo);
}
function reabrir() {
  if (!presos.size || estado.lendo || estado.batendo) return; // um config que se solta pode trocar o modo
  if (presos.has("config.json")) {
    const antes = config.modo;
    carregarConfig();
    if (config.modo !== antes) return trocarModo();
  }
  if (presos.has("dados.json") && !manual()) abrirDados();
  if (presos.has("pontos-locais.json")) abrirLocais();
  if (presos.has("motivos.json")) abrirMotivos();
  if (presos.has("manual.json")) abrirLivro();
  if (presos.has("posicao.json")) ler("posicao.json", null);
}

// Falso = não deu para gravar, e a memória fica como estava.
function gravarManual(e, dias) {
  const novo = { ...livro, [e.id]: { nome: e.nome, dias } };
  if (!gravar("manual.json", novo, { hoje: hoje(), diarias: 10 })) return false;
  livro = novo;
  gravarTxt(Object.values(livro).map((l) => `${l.nome}\r\n${gerarTxt(l.dias)}`).join("\r\n"));
  enviar();
  return true;
}

function mudarMotivo(data, h, motivo) {
  motivos = { ...motivos, [data]: anotar(motivos[data] || [], h, motivo) };
  gravar("motivos.json", motivos);
}

// A hora certa é a da Sólides; o desvio só vale no modo dela.
let desvio = 0;
const agoraData = () => new Date(Date.now() + (manual() ? 0 : desvio));
const dataDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hoje = () => dataDe(agoraData());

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
const ehLogin = (html, url) => /LoginPage/.test(url) || /name="(btnLogin|[^"]*codigoEmpregador)"/.test(html);

// Vai para o diário: diz se era manutenção, erro ou outra tela.
const tituloDaPagina = (html) => (/<title[^>]*>([^<]*)/i.exec(html)?.[1] || "").replace(/\s+/g, " ").trim().slice(0, 80) || "sem título";

// Página sem os pontos pode ser defeito da Sólides ou sessão vencida: a entrada do site diz qual dos dois.
let ultimoLogin = -Infinity;
async function sessaoVencida() {
  try {
    const r = await ses.fetch(`${SITE}/Tangerino/`, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!r.ok) return false;
    const html = await r.text();
    if (ehLogin(html, r.url)) return true;
    // Nem login nem o "Sair" de quem está dentro: na dúvida pede para entrar, a não ser que a pessoa tenha acabado de fazer isso.
    return !/href="[^"]*logout/i.test(html) && performance.now() - ultimoLogin > 3600000;
  } catch {
    return false;
  }
}

async function lerSolides() {
  estado.lendo = true;
  enviar();
  let apareceram = [];
  try {
    const antes = Date.now();
    const r = await ses.fetch(URL_HORAS, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(25000) });
    desvio = medirDesvio(r.headers.get("date"), antes, Date.now());
    if (!r.ok) throw new Error(`Sólides respondeu ${r.status}`);
    const html = await r.text();
    const dias = lerPagina(html);
    if (!dias) {
      const pagina = ehLogin(html, r.url) ? "" : tituloDaPagina(html);
      if (pagina && !(await sessaoVencida())) throw Object.assign(new Error("a página de pontos abriu sem os pontos"), { pagina });
      if (!estado.precisaLogin) anotarSessao(`sessao expirada ou sem login${pagina ? ` (página "${pagina}")` : ""}`);
      estado.precisaLogin = true;
      estado.erro = null;
      return false;
    }
    if (mudouAPagina(estado.dias, dias)) throw new Error("a Sólides mudou a página de pontos");
    if (estado.precisaLogin || !estado.lidoEm) anotarSessao("leitura ok");
    const emDuvida = abertas();
    Object.assign(estado, { dias: juntarDias(estado.dias, dias), lidoEm: agoraData().getTime(), precisaLogin: false, erro: null });
    guardarLocais(limpar(locais, dias, hoje()));
    apareceram = emDuvida.filter((d) => !aberta(d));
    enviar(); // a trava da primeira leitura vale a partir daqui
    gravar("dados.json", { dias: estado.dias, lidoEm: estado.lidoEm });
    gravarTxt(gerarTxt(diasVistos()));
    await salvarSessao();
    return true;
  } catch (e) {
    falhaNaLeitura(e.message);
    anotarSessao(`erro: ${e.message}${e.pagina ? ` (página "${e.pagina}")` : ""}`);
    return false;
  } finally {
    estado.lendo = false;
    enviar();
    if (apareceram.length)
      verPontos({ reler: false, titulo: "Ponto registrado", aviso: `O ponto das ${quando(apareceram[0])} apareceu na Sólides.` });
  }
}
const falhaNaLeitura = (erro) => Object.assign(estado, { erro, erroDia: hoje() });
// Para depois de um envio: uma leitura começada antes pode não ter o ponto.
async function reler() {
  if (leitura) await leitura;
  return atualizar();
}

function guardarLocais(novos) {
  if (JSON.stringify(novos) === JSON.stringify(locais)) return;
  locais = novos;
  gravar("pontos-locais.json", locais);
}
// Mexe só no ponto em dúvida daquela hora; o já confirmado fica como está.
function mudarPonto({ data, h }, mudar) {
  const lista = (locais[data] || []).flatMap((p) => (p.h === h && p.incerto != null ? mudar(p) : [p]));
  const { [data]: _, ...resto } = locais;
  guardarLocais(lista.length ? { ...resto, [data]: lista } : resto);
}
const confirmar = (d) => mudarPonto(d, ({ incerto, ...p }) => [p]);
const duvidar = (d, msg) => mudarPonto(d, (p) => [{ ...p, incerto: msg }]);
function retirar(d) {
  mudarPonto(d, () => []);
  mudarMotivo(d.data, d.h, null);
}

const motivo = () => (/mudou a página/.test(estado.erro) ? "A página da Sólides mudou"
  : /ERR_(INTERNET|NAME|NETWORK|ADDRESS|PROXY)/.test(estado.erro || "") ? "Sem internet" : "Histórico fora do ar");
const lidoAs = () => (estado.lidoEm ? new Date(estado.lidoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : null);
const dicaDosSalvos = () => `Pontos salvos neste computador, lidos em ${lidoAs()}.`;
const avisoAguardando = () => {
  const n = aguardando();
  return n ? `${n > 1 ? `${n} pontos batidos aqui ainda não aparecem` : "1 ponto batido aqui ainda não aparece"} no histórico da Sólides.` : "";
};
// "12:03", com o dia na frente quando não é de hoje.
const quando = ({ data, h }) => `${data === hoje() ? "" : `${data.slice(8)}/${data.slice(5, 7)} `}${hhmm(h)}`;

// ---------- timer ----------
let horaDeTeste = null;
const minutosAgora = (d = agoraData()) => horaDeTeste ?? d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;

const leuHoje = () => manual() || !!locais[hoje()]?.some((p) => p.incerto == null) || (!!estado.lidoEm && dataDe(new Date(estado.lidoEm)) === hoje());
// Tentou ler hoje e o histórico está fora do ar: dá para bater assim mesmo.
const semHistorico = () => !leuHoje() && !estado.precisaLogin && !!estado.erro && (!estado.erroDia || estado.erroDia === hoje()); // o erro de ontem não vale

// Trava de 1 s: o emoji que acabou de aparecer (ou mudar) debaixo do mouse não recebe clique.
let travadoAte = 0;
let fimDaTrava = null;
const travado = () => performance.now() < travadoAte;
function travar() {
  if (process.env.RELOGIO_TESTE) return; // as imagens mostram o relógio já solto
  travadoAte = performance.now() + 1000;
  clearTimeout(fimDaTrava);
  fimDaTrava = setTimeout(enviar, 1010);
}
let visto = { recolhido: false, lido: null };

function enviar() {
  if (!timer || timer.isDestroyed()) return;
  const agora = minutosAgora();
  const conta = contaDeHoje(agora);
  const lidoHoje = leuHoje();
  if ((visto.recolhido && !recolhido) || (!manual() && visto.lido === false && lidoHoje)) travar();
  visto = { recolhido, lido: lidoHoje };
  const [duvida] = abertas();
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
    voltando,
    lidoHoje,
    semHistorico: semHistorico(),
    duvida: duvida ? quando(duvida) : null,
    travado: travado(),
    precisaLogin: estado.precisaLogin,
    erro: estado.erro,
    lendo: estado.lendo,
    batendo: estado.batendo,
    recolhido,
    lado,
  });
}

function posicaoInicial() {
  const p = ler("posicao.json", null).valor;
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

let marca = { pc: Date.now(), real: performance.now() };
let voltas = 0;
function tique() {
  // Quanto o relógio do PC pulou além do tempo que passou de verdade.
  const nova = { pc: Date.now(), real: performance.now() };
  desvio = aposSalto(desvio, nova.pc - marca.pc - (nova.real - marca.real));
  marca = nova;
  if (++voltas % 10 === 0) reabrir();
  vigiarAvisos();
  vigiarUso();
  agendarConferencia();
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

const gravarConfig = () => gravar("config.json", { lateral, ...config });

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
  carregarConfig();
  timer = new BrowserWindow({
    ...TAMANHO, ...posicao,
    frame: false, transparent: true, hasShadow: false, roundedCorners: false, resizable: false, maximizable: false, fullscreenable: false,
    alwaysOnTop: true, skipTaskbar: true, title: "Relógio de ponto", webPreferences: prefs,
  });
  timer.setAlwaysOnTop(true, "screen-saver");
  timer.loadFile("ui/timer.html");
  timer.webContents.on("did-finish-load", posicionar);
  const batida = setInterval(tique, 1000);
  timer.on("closed", () => {
    // O programa ainda vive um instante, e nada mais pode mexer nesta janela.
    clearInterval(batida);
    clearInterval(vibracao);
    app.quit();
  });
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
  clearTimeout(conferencia);
  conferencia = duvidaDesde = aposLogin = null;
  fecharBalao(janelaPontos);
  carregarDias();
  if (manual()) {
    janelaLogin?.close();
    janelaConta?.close();
  } else {
    janelaCorrigir?.close();
    janelaHistorico?.close();
    if (!lerSegredo("conta.bin")) abrirConta();
  }
}
const SEM_CONFIG = "Não consegui abrir as configurações. Tente de novo em instantes.";
ipcMain.handle("usar-manual", () => {
  if (estado.lendo || estado.batendo) return "Espere a Sólides responder e tente de novo.";
  if (presos.has("config.json")) return SEM_CONFIG;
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
  reabrir();
  if (presos.has("manual.json")) return "Não consegui abrir os seus pontos. Nada foi gravado.";
  const r = corrigir(livro[id]?.dias || [], data, pontos, hoje(), Math.floor(minutosAgora()), cfgDa(e));
  if (r.erro) return r.erro;
  if (!gravarManual(e, r.dias)) return "Não consegui gravar. Nada foi mudado.";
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
  if (presos.has("config.json")) return SEM_CONFIG;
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

const CONECTANDO = "Só para conectar o relógio à Sólides. A janela fecha sozinha, e você não precisa entrar de novo enquanto a sessão valer.";
const SUA_VEZ = "Confira os dados e clique em Acessar. Depois a janela fecha sozinha.";
function entrar() {
  if (!lerSegredo("conta.bin")) return abrirConta();
  if (janelaLogin) return janelaLogin.focus();
  let clicou = false; // uma tentativa por janela: PIN errado repetido bloquearia a conta
  let faixa = CONECTANDO;
  const mostrarFaixa = (texto) => {
    faixa = texto;
    if (!janela.isDestroyed()) janela.webContents.executeJavaScript(scriptFaixa(faixa)).catch(() => {});
  };
  const janela = (janelaLogin = abrirSite(URL_LOGIN, { width: 480, height: 720 }, async (tela, j) => {
    if (tela === "login") {
      const r = clicou ? "pessoa" : await j.webContents.executeJavaScript(scriptEntrar).catch(() => "");
      if (r === "clicou") clicou = true;
      return mostrarFaixa(r === "pessoa" ? SUA_VEZ : faixa);
    }
    j.hide(); // entrou: o resto é só leitura
    anotarSessao("login feito");
    ultimoLogin = performance.now();
    const leu = await atualizar();
    if (j.isDestroyed() || j.atendida) return;
    j.atendida = true; // a página pode terminar de carregar mais de uma vez
    if (!leu) {
      // Entrou, mas o histórico não abre: não adianta pedir login de novo.
      if (estado.precisaLogin) {
        estado.precisaLogin = false;
        falhaNaLeitura("o login funcionou, mas a página de pontos não abriu");
      }
      await salvarSessao();
    }
    const pedido = aposLogin; // o login foi pedido por um clique no emoji
    j.close();
    if (pedido && performance.now() - pedido.desde >= 3 * 60000) naoRegistrado("O login demorou. Clique no emoji para bater.");
    else if (pedido) baterPonto(pedido);
    else verPontos({ reler: false, foraDoAr: !leu });
  }));
  janela.webContents.on("dom-ready", () => mostrarFaixa(faixa));
  setTimeout(() => !janela.isDestroyed() && !janela.atendida && mostrarFaixa(SUA_VEZ), 12000);
  janela.on("closed", () => {
    janelaLogin = null;
    aposLogin = null;
  });
}

// ---------- bater ponto ----------
const TRAVA = 5 * 60000; // evita dois pontos seguidos por engano
let esperandoPonto = null;
let ultimoEnvio = -Infinity;
let aposLogin = null; // pedido de ponto esperando a pessoa entrar

const maisDeUma = () => config.empresas.length > 1;
const tipoDoProximo = () => (contaDeHoje(minutosAgora()).estado === "trabalhando" ? "saida" : "entrada");
// O pedido vale para o dia, a empresa e o tipo de ponto de quando a pessoa clicou.
const mudou = (p) => p.data !== hoje() || (manual() && p.empresa !== empresa().id) || (p.esperado && p.esperado !== tipoDoProximo());

const MUDARAM = "Os pontos de hoje mudaram. Confira e clique de novo.";
const naoRegistrado = (aviso) => verPontos({ reler: false, titulo: "Ponto não registrado", aviso });
const naoAnotado = (aviso) => verPontos({ reler: false, titulo: "Ponto não anotado", aviso });

// Um clique no emoji. Cada saída e cada volta depois do dia fechado é perguntada antes.
function pedirPonto() {
  if (travado() || estado.batendo || instalando) return;
  reabrir();
  if (manual() && presos.has("manual.json")) return semLivro();
  if (!leuHoje() && !semHistorico()) return verPontos(); // ainda sem os pontos de hoje: só lê
  const duvida = abertas().find((d) => d.data === hoje());
  if (duvida) return mostrarDuvida(duvida);
  const pedido = { data: hoje(), empresa: manual() ? empresa().id : null };
  if (semHistorico()) return baterPonto({ ...pedido, esperado: null });
  const conta = contaDeHoje(minutosAgora());
  if (conta.estado === "trabalhando") return perguntarSaida(conta, { ...pedido, esperado: "saida" });
  if (conta.completo) return perguntarVolta({ ...pedido, esperado: "entrada" });
  return baterPonto({ ...pedido, esperado: "entrada" });
}

const OPCOES = { almoco: "🍽️ Almoço", volto: "🚶 Saio e volto hoje", fim: "🏠 Fim do dia" };
function perguntarSaida(conta, pedido) {
  const botoes = opcoesDeSaida(conta, minutosAgora()).map((id, i) => ({ id, texto: OPCOES[id], destaque: i === 0 }));
  return balao({
    titulo: "Que saída é esta?",
    linhas: [],
    aviso: manual() ? "" : "Na Sólides o ponto é o mesmo. O motivo fica só aqui.",
    botoes: [...botoes, { id: "cancelar", texto: "Cancelar" }],
  }, 30000, (id) => id !== "cancelar" && baterPonto({ ...pedido, motivo: id }));
}
function perguntarVolta(pedido) {
  return balao({
    titulo: "Voltou a trabalhar?",
    linhas: [],
    aviso: "Os pontos de hoje estão fechados.",
    botoes: [{ id: "voltei", texto: "💻 Bater a entrada", destaque: true }, { id: "cancelar", texto: "Não" }],
  }, 30000, (id) => id === "voltei" && baterPonto(pedido));
}

function anotarPonto(pedido) {
  reabrir();
  if (presos.has("manual.json")) return semLivro();
  if (mudou(pedido)) return naoAnotado(MUDARAM);
  const e = empresa();
  const h = Math.floor(minutosAgora());
  const dias = bater(livro[e.id]?.dias || [], hoje(), h, cfgDa(e));
  if (!dias) return naoAnotado("Você acabou de bater. Espere 1 minuto para bater outro.");
  escolha = { data: hoje(), id: e.id }; // continua nela depois da saída
  if (!gravarManual(e, dias)) return naoAnotado("Não consegui gravar. Nada foi anotado.");
  if (pedido.motivo) {
    mudarMotivo(hoje(), h, pedido.motivo);
    enviar();
  }
  return verPontos({ titulo: `Ponto anotado${maisDeUma() ? `: ${e.nome}` : ""}` });
}

function pedirLogin(pedido) {
  aposLogin = { ...pedido, depoisDoLogin: true, desde: performance.now() };
  estado.precisaLogin = true;
  return entrar();
}

// Só bate uma vez por pedido: nenhum caminho daqui repete o envio.
async function baterPonto(pedido) {
  if (instalando) return;
  if (manual()) return anotarPonto(pedido);
  if (estado.batendo) return;
  const conta = lerSegredo("conta.bin");
  if (!conta) return abrirConta();
  aposLogin = null;
  estado.batendo = true;
  enviar();
  const loginDeNovo = "A Sólides pediu login de novo. Nada foi registrado. Clique no emoji para tentar outra vez.";
  let ponto = null; // existe a partir do clique em Registrar
  try {
    // Lê antes: confirma a sessão e vê se já não há ponto recente (batido pelo celular, por exemplo).
    // Histórico fora do ar não impede: a tela de bater ponto é outra e confirma sozinha.
    const leu = await atualizar();
    if (!leu && estado.precisaLogin) return pedido.depoisDoLogin ? naoRegistrado(loginDeNovo) : pedirLogin(pedido);
    const duvida = abertas().find((d) => d.data === hoje());
    if (duvida) return mostrarDuvida(duvida);
    if (mudou(pedido)) return naoRegistrado(MUDARAM);
    // Clicou sem ver os pontos, mas eles voltaram: pode ser outro tipo de ponto, então a pessoa olha antes.
    if (pedido.esperado === null && leu) return naoRegistrado("O histórico da Sólides voltou. Confira os pontos e clique de novo.");
    const agora = minutosAgora();
    if (horas(diaDeHoje()).some((h) => Math.abs(agora - h) < TRAVA / 60000) || Math.abs(agoraData() - ultimoEnvio) < TRAVA)
      return naoRegistrado("Você acabou de bater. Espere 5 min para bater outro.");

    const viu = leu ? horas(estado.dias.find((d) => d.data === hoje())) : null;
    const r = await registrarNaSolides({
      ses, site: SITE, url: URL_PONTO, conta,
      // Gravado antes do clique: se o relógio fechar no meio, a dúvida continua lá.
      aoClicar: () => {
        ultimoEnvio = agoraData().getTime();
        ponto = emEnvio = { data: hoje(), h: Math.floor(minutosAgora()) };
        const novo = { h: ponto.h, viu, incerto: "O relógio fechou antes da resposta da Sólides." };
        guardarLocais({ ...locais, [ponto.data]: [...(locais[ponto.data] || []), novo] });
        if (pedido.motivo) mudarMotivo(ponto.data, ponto.h, pedido.motivo);
      },
    });
    if (r.tipo === "login") return pedido.depoisDoLogin ? naoRegistrado(loginDeNovo) : pedirLogin(pedido);
    if (r.tipo === "recusado") {
      if (ponto) {
        retirar(ponto);
        ultimoEnvio = -Infinity;
      }
      return naoRegistrado(r.msg);
    }
    if (r.tipo === "precisa-janela") {
      if (ponto) duvidar(ponto, "Faltou terminar na janela da Sólides.");
      const alvo = ponto;
      pendente = { ponto, janela: r.janela };
      const conferirDepois = () => timer.isDestroyed() || conferir(() => aberta(alvo));
      if (r.janela.isDestroyed()) setImmediate(conferirDepois);
      else r.janela.on("closed", conferirDepois);
      return;
    }
    if (ponto) r.tipo === "ok" ? confirmar(ponto) : duvidar(ponto, r.msg);
    await reler();
    const resta = duvidas(locais).find(mesmoPonto(ponto));
    if (resta) return mostrarDuvida(resta);
    return verPontos({ reler: false, titulo: "Ponto registrado", aviso: [estado.erro ? `${motivo()}.` : "", avisoAguardando()].filter(Boolean).join(" ") });
  } catch (e) {
    anotarSessao(`erro ao bater: ${e.message}`);
    if (!ponto) return naoRegistrado(`Nada foi registrado: ${e.message}`);
    duvidar(ponto, e.message);
    return mostrarDuvida(duvidas(locais).find(mesmoPonto(ponto)));
  } finally {
    // Dúvida nova: a conferência recomeça no ritmo curto.
    if (ponto && duvidas(locais).some(mesmoPonto(ponto))) {
      clearTimeout(conferencia);
      conferencia = duvidaDesde = null;
    }
    emEnvio = null;
    estado.batendo = false;
    enviar();
  }
}

// ---------- dúvida ----------
let pendente = null; // janela da Sólides onde a pessoa ficou de terminar um ponto
let conferencia = null;
let duvidaDesde = null;

// Relê o histórico e, se o alvo continuar em dúvida, mostra o balão. O que aparecer é avisado pela leitura.
async function conferir(alvo) {
  if (manual() || estado.batendo || !abertas().length) return;
  await reler();
  const d = !estado.batendo && alvo?.();
  if (d) mostrarDuvida(d);
}
// A cada 30 s nos primeiros 5 min, depois a cada 10 min.
function agendarConferencia() {
  if (!abertas().length) {
    clearTimeout(conferencia);
    conferencia = duvidaDesde = null;
    return;
  }
  if (conferencia || process.env.RELOGIO_TESTE) return;
  duvidaDesde ??= performance.now();
  const rapida = performance.now() - duvidaDesde < 5 * 60000;
  const esta = (conferencia = setTimeout(async () => {
    if (!estado.precisaLogin) await conferir(rapida ? null : () => abertas().find((d) => d.data === hoje()));
    if (conferencia !== esta) return; // uma dúvida nova já marcou a próxima
    conferencia = null;
    agendarConferencia();
  }, rapida ? 30000 : 10 * 60000));
}

function responderDuvida(d, id) {
  if (id === "abrir") {
    const j = abrirSite(URL_HORAS, { width: 1000, height: 720 }, () => {});
    return j.on("closed", () => timer.isDestroyed() || conferir(() => aberta(d)));
  }
  if (!aberta(d)) return verPontos({ reler: false });
  if (id === "registrou") {
    confirmar(d);
    enviar();
    return verPontos({ reler: false, titulo: "Ponto confirmado por você" });
  }
  retirar(d);
  ultimoEnvio = -Infinity;
  // Terminado ali depois do "Não registrou", o ponto sairia em dobro com o próximo clique.
  if (mesmoPonto(pendente?.ponto)(d) && !pendente.janela.isDestroyed()) pendente.janela.destroy();
  enviar();
  return naoRegistrado(d.data === hoje() ? "Clique no emoji para bater de novo." : "Se faltou esse ponto, peça a correção à sua empresa.");
}

async function mostrarDuvida(d, j = novoBalao()) {
  await j.carregada;
  const atual = aberta(d);
  if (!atual) return fecharBalao(j);
  const msg = atual.msg.trim().replace(/([^.!?])$/, "$1.");
  mostrar(j, {
    titulo: "Não sei se registrou",
    linhas: resumoDoDia(diaDeHoje(), minutosAgora(), cfgConta()),
    aviso: [`Ponto das ${quando(atual)}:`, msg, estado.precisaLogin ? "Entre na Sólides para eu conferir." : "Estou conferindo na Sólides."].filter(Boolean).join(" "),
    botoes: [{ id: "registrou", texto: "Registrou" }, { id: "nao", texto: "Não registrou" }, { id: "abrir", texto: "Ver na Sólides" }],
  }, 60000, (id) => responderDuvida(atual, id));
}

// Reserva, caso a empresa só autorize o navegador de sempre.
function baterPontoNoChrome() {
  if (fs.existsSync(CHROME)) spawn(CHROME, [`--app=${URL_PONTO}`, "--window-size=1100,760"], { detached: true, stdio: "ignore" }).unref();
  else shell.openExternal(URL_PONTO);
  esperarPontoNovo();
}

// O Chrome tem outra sessão, então dá para reler até o ponto novo aparecer (no máximo 5 min).
function esperarPontoNovo() {
  const assinatura = () => JSON.stringify(diaDeHoje()?.pontos || []);
  let antes = null;
  let tentativas = 0;
  const olhar = async () => {
    const ok = await atualizar();
    if (ok && antes === null) antes = assinatura();
    const mudou = ok && assinatura() !== antes;
    if (mudou) verPontos({ reler: false });
    if (mudou || estado.precisaLogin || ++tentativas >= 15) clearInterval(esperandoPonto);
  };
  clearInterval(esperandoPonto);
  esperandoPonto = setInterval(olhar, 20000);
  olhar();
}

// ---------- balão: pontos de hoje e perguntas ----------
let janelaPontos = null;
// Fechado não responde mais: resposta atrasada de uma pergunta não vale.
function fecharBalao(j) {
  if (!j || j.isDestroyed()) return;
  j.responder = null;
  j.close();
}
function novoBalao() {
  fecharBalao(janelaPontos);
  const j = (janelaPontos = new BrowserWindow({
    width: 244, height: 60, show: false, frame: false, transparent: true, hasShadow: false, roundedCorners: false, resizable: false,
    focusable: false, alwaysOnTop: true, skipTaskbar: true, title: "Pontos de hoje", webPreferences: prefs,
  }));
  j.setAlwaysOnTop(true, "screen-saver");
  j.on("closed", () => janelaPontos === j && (janelaPontos = null));
  j.carregada = j.loadFile("ui/pontos.html").catch(() => {});
  return j;
}
// Sem prazo, o conteúdo é provisório. Balão já trocado por outro não recebe nada.
function mostrar(j, conteudo, prazo, responder) {
  if (janelaPontos !== j || j.isDestroyed()) return;
  j.responder = responder && ((id) => conteudo.botoes.some((b) => b.id === id) && responder(id));
  j.webContents.send("pontos", conteudo);
  if (prazo) setTimeout(() => fecharBalao(j), prazo);
}
async function balao(conteudo, prazo, responder) {
  const j = novoBalao();
  await j.carregada;
  mostrar(j, conteudo, prazo, responder);
}
const semLivro = () => balao({ titulo: "Não consegui abrir os seus pontos", linhas: [], aviso: "Nada foi anotado. Feche o que estiver usando o arquivo e clique de novo." }, 20000);

async function verPontos({ reler = true, titulo, aviso, foraDoAr = false } = {}) {
  if (timer.isDestroyed()) return;
  if (manual() && presos.has("manual.json")) return semLivro();
  const j = novoBalao();
  await j.carregada;

  let ok = !foraDoAr;
  if (reler && !manual()) {
    const salvos = resumoDoDia(diaDeHoje(), minutosAgora(), cfgConta());
    mostrar(j, { titulo: "Verificando na Sólides…", linhas: salvos, dica: salvos.length && lidoAs() ? dicaDosSalvos() : undefined });
    ok = await atualizar();
    if (estado.precisaLogin) {
      fecharBalao(j);
      return entrar(); // depois do login a notificação abre sozinha
    }
  }
  if (janelaPontos !== j) return;
  const [duvida] = abertas();
  if (!titulo && duvida) return mostrarDuvida(abertas().find((d) => d.data === hoje()) || duvida, j);
  const doDia = resumoDoDia(diaDeHoje(), minutosAgora(), cfgConta());
  mostrar(j, {
    titulo: titulo || (!ok ? motivo() : doDia.length ? "Pontos de hoje" : "Nenhum ponto hoje") + (manual() && maisDeUma() ? `: ${empresa().nome}` : ""),
    linhas: doDia,
    ...saldos(diasVistos(), hoje(), minutosAgora(), cfgConta()),
    // A dica só aparece com o mouse no ⓘ; na frase fica só o que pede atenção.
    dica: !ok && lidoAs() ? dicaDosSalvos() : undefined,
    aviso: [aviso ?? [ok || lidoAs() ? "" : "Ainda não há pontos salvos neste computador.", avisoAguardando()].filter(Boolean).join(" "), manual() ? "" : avisoDoRelogio(desvio)].filter(Boolean).join(" "),
  }, ok ? 10000 : 20000); // mais tempo para ler o aviso
}
ipcMain.on("fechar-pontos", () => fecharBalao(janelaPontos));
ipcMain.on("escolher", (ev, id) => {
  const j = janelaPontos;
  if (!j || j.isDestroyed() || ev.sender !== j.webContents || !j.responder) return;
  const responder = j.responder;
  fecharBalao(j);
  responder(id);
});
ipcMain.on("tamanho-pontos", (_, altura) => {
  if (!janelaPontos || janelaPontos.isDestroyed() || timer.isDestroyed()) return;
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
      gravar("posicao.json", posicao);
    }
  }
});
ipcMain.on("clique", () => diminuir() || verPontos());
ipcMain.on("bater-ponto", () => {
  diminuir();
  pedirPonto();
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
// A pessoa pode corrigir o motivo da última saída (inclusive a batida no celular).
function menuUltimaSaida() {
  const ultimo = diaDeHoje()?.pontos.filter(deTrabalho).at(-1);
  if (ultimo?.saida == null) return [];
  const data = hoje();
  const opcoes = [["almoco", "Almoço"], ["volto", "Saí e volto hoje"], ["fim", "Fim do dia"]]
    .filter(([id]) => id !== "almoco" || cfgConta().almoco);
  const submenu = opcoes.map(([id, label]) => ({
    label, type: "checkbox", checked: ultimo.motivo === id,
    click: (item) => {
      mudarMotivo(data, ultimo.saida, item.checked ? id : null);
      faseAnterior = { chave: null, falta: null }; // o alvo mudou: não é um aviso cruzado
      enviar();
    },
  }));
  return [{ label: "Última saída foi", submenu }];
}
ipcMain.on("menu", () =>
  Menu.buildFromTemplate([
    ...(versaoNova ? [{ label: `Atualizar para ${versaoNova}…`, click: instalarVersao }, { type: "separator" }] : []),
    ...(manual() ? menuManual() : [{ label: "Abrir tela de ponto no Chrome", click: baterPontoNoChrome }]),
    ...menuUltimaSaida(),
    { label: "Ver pontos de hoje", click: () => verPontos() },
    { label: `Abrir ${path.basename(arqTxt())}`, enabled: fs.existsSync(arqTxt()), click: () => shell.openPath(arqTxt()) },
    { type: "separator" },
    { label: "Esconder na lateral", type: "checkbox", checked: lateral, click: (item) => mudarLateral(item.checked) },
    { type: "separator" },
    { label: "Configurações…", click: abrirConfig },
    ...(manual() ? [] : [{ label: "Entrar na Sólides", click: entrar }, { label: "Trocar código ou PIN", click: abrirConta }]),
    { type: "separator" },
    { label: "Procurar atualização", click: procurarNaTela },
    { label: "Voltar uma versão…", click: procurarAnterior },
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

// ---------- versão nova ----------
let versaoNova = null;
function notificar(title, body, aoClicar) {
  const n = new Notification({ title, body });
  if (aoClicar) n.on("click", aoClicar);
  n.show();
}
const buscar = (url, op) => net.fetch(url, op);
async function consultarVersao() {
  const { versao } = await ultimaVersao(buscar);
  const { recusada } = ler("atualizacao.json", {}).valor;
  gravar("atualizacao.json", { data: hoje(), versao, recusada });
  return versao;
}
// Procura sozinho, uma vez por dia, e só fala se houver versão nova. Não insiste nas que a pessoa recusou ao voltar.
async function procurarVersao() {
  let { data, versao, recusada } = ler("atualizacao.json", {}).valor;
  if (data !== hoje()) {
    try {
      versao = await consultarVersao();
    } catch {} // sem internet: tenta de novo na próxima hora
  }
  if (!maisNova(versao, app.getVersion()) || versao === versaoNova || (recusada && !maisNova(versao, recusada))) return;
  versaoNova = versao;
  enviar();
  notificar(`Relógio de Ponto ${versao} disponível`, "Clique para atualizar. Seus dados continuam.", instalarVersao);
}

// ---------- tela de atualização ----------
let janelaAtualizar = null;
let atualizacao = { etapa: "procurando" }; // o que a tela mostra; fica guardado para quando ela reabrir
const telaAberta = () => !!janelaAtualizar && !janelaAtualizar.isDestroyed();
function mostrarEtapa(nova) {
  atualizacao = { atual: app.getVersion(), ...nova };
  if (telaAberta()) janelaAtualizar.webContents.send("atualizacao", atualizacao);
}
function abrirAtualizacao() {
  if (telaAberta()) {
    janelaAtualizar.show();
    return janelaAtualizar.focus();
  }
  const j = (janelaAtualizar = new BrowserWindow({
    width: 380, height: 210, useContentSize: true, center: true, resizable: false, maximizable: false, fullscreenable: false,
    autoHideMenuBar: true, title: "Atualizar o relógio", webPreferences: prefs,
  }));
  j.removeMenu();
  j.loadFile("ui/atualizar.html");
  j.on("closed", () => janelaAtualizar === j && (janelaAtualizar = null));
}

// Mostra a tela, consulta o GitHub e entrega a resposta, se a pessoa não pediu outra coisa nesse meio tempo.
let procura = 0;
async function consultarNaTela(voltando, consulta, aoResponder) {
  if (baixando != null) return abrirAtualizacao(); // já está atualizando: mostra onde está
  const esta = ++procura;
  const valendo = () => esta === procura && baixando == null;
  mostrarEtapa({ etapa: "procurando", voltando });
  abrirAtualizacao();
  let resposta;
  try {
    resposta = await consulta();
  } catch {
    if (valendo()) mostrarEtapa({ etapa: "erro", voltando, erro: "Confira a internet e tente de novo." });
    return;
  }
  if (valendo()) aoResponder(resposta);
}
const procurarNaTela = () => consultarNaTela(false, consultarVersao, (versao) => {
  if (!maisNova(versao, app.getVersion())) return mostrarEtapa({ etapa: "em-dia" });
  versaoNova = versao;
  enviar();
  mostrarEtapa({ etapa: "disponivel", versao });
});
let paraVoltar = null; // a versão que a tela ofereceu: é ela que baixa depois do sim
const procurarAnterior = () => consultarNaTela(true, () => versaoAnterior(buscar, app.getVersion()), (anterior) => {
  if (!anterior) return mostrarEtapa({ etapa: "sem-anterior" });
  paraVoltar = anterior;
  mostrarEtapa({ etapa: "voltar", versao: anterior.versao });
});

let baixando = null; // porcentagem
let voltando = false; // a troca em andamento é para a versão anterior
let instalando = false; // daqui em diante nenhum ponto novo começa
const pastaBaixados = () => path.join(app.getPath("userData"), "atualizacao");
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Fechar agora perderia um ponto pedido ou um aviso sobre ele: envio, janela da Sólides, login ou balão na tela.
const terminandoNaJanela = () => !!pendente && !pendente.janela.isDestroyed();
const dependeDaPessoa = () => estado.batendo || terminandoNaJanela() || !!aposLogin || !!janelaPontos;

const motivoDaFalha = (e) => (/net::|fetch|abort|timeout|parou/i.test(e.message) ? "Confira a internet e tente de novo."
  : /^(EPERM|EACCES|EBUSY|EROFS)$/.test(e.code) ? "Não consegui gravar o arquivo neste computador."
  : e.code === "ENOSPC" ? "Falta espaço no disco." : e.message);

// O clique na notificação, no menu ou na tela já é o pedido para baixar.
const instalarVersao = () => trocarVersao(false);
const voltarVersao = () => paraVoltar && trocarVersao(true);
async function trocarVersao(volta) {
  if (!app.isPackaged) {
    shell.openExternal(BAIXAR);
    if (telaAberta()) janelaAtualizar.close();
    return;
  }
  if (baixando != null) return abrirAtualizacao();
  baixando = 0;
  voltando = volta;
  const atual = app.getVersion();
  const antes = ler("atualizacao.json", {}).valor;
  let versao = volta ? paraVoltar.versao : versaoNova;
  const andar = (porcento) => mostrarEtapa({ etapa: "baixando", versao, porcento });
  andar(0);
  abrirAtualizacao();
  enviar();
  try {
    let nova = paraVoltar;
    if (!volta) {
      nova = await ultimaVersao(buscar);
      if (!maisNova(nova.versao, atual)) throw new Error("não há versão mais nova");
      versao = versaoNova = nova.versao;
      andar(0);
    }
    const arquivo = await baixar(nova, pastaBaixados(), buscar, (n) => {
      if (n !== baixando) andar((baixando = n));
    });
    while (dependeDaPessoa()) {
      const naSolides = !!aposLogin || terminandoNaJanela(); // há janela da Sólides para a pessoa fechar
      if (atualizacao.etapa !== "esperando" || atualizacao.naSolides !== naSolides) mostrarEtapa({ etapa: "esperando", versao, naSolides });
      await pausa(500);
    }
    instalando = true;
    mostrarEtapa({ etapa: "instalando", versao });
    await pausa(1500); // tempo de ler antes de o relógio fechar
    // Na próxima abertura ele confere se a versão mudou mesmo.
    const recusada = volta ? (maisNova(antes.recusada, atual) ? antes.recusada : atual) : undefined;
    gravar("atualizacao.json", { data: hoje(), versao, instalando: versao, recusada });
    if (LINUX) {
      await instalarLinux(arquivo, process.execPath);
      app.relaunch({ execPath: process.execPath, args: semTela(process.argv.slice(1)) });
    } else await instalarWindows(arquivo);
    app.quit();
  } catch (e) {
    baixando = null;
    voltando = instalando = false;
    gravar("atualizacao.json", volta ? antes : { ...antes, data: hoje(), versao });
    anotarSessao(`atualizacao: ${e.message}`);
    mostrarEtapa({ etapa: "erro", versao, voltando: volta, erro: motivoDaFalha(e) });
    enviar();
    // Com a tela fechada, o erro passaria sem ninguém ver.
    if (!telaAberta()) notificar(volta ? "Não consegui voltar de versão" : "Não consegui atualizar", "O relógio continua funcionando. Clique para ver.", abrirAtualizacao);
  }
}

// Primeira abertura depois de atualizar ou voltar: diz uma vez se deu certo.
function conferirAtualizacao() {
  const { instalando: alvo, ...resto } = ler("atualizacao.json", {}).valor;
  if (!alvo) return;
  const atual = app.getVersion();
  const naoVoltou = !!resto.recusada && maisNova(atual, alvo);
  if (naoVoltou && resto.recusada === atual) delete resto.recusada; // a de uma volta anterior continua recusada
  gravar("atualizacao.json", resto);
  if (naoVoltou) return notificar("Não consegui voltar de versão", `O relógio continua na versão ${atual}. Clique para tentar de novo.`, procurarAnterior);
  if (!maisNova(alvo, atual)) return notificar(resto.recusada ? "O relógio voltou de versão" : "Relógio atualizado", `Agora na versão ${atual}.`);
  versaoNova = alvo;
  notificar("A atualização não terminou", `O relógio continua na versão ${atual}. Clique para tentar de novo.`, instalarVersao);
}

ipcMain.handle("ler-atualizacao", () => atualizacao);
ipcMain.on("atualizar", (_, acao) => {
  if (acao === "instalar") instalarVersao();
  else if (acao === "procurar") procurarNaTela();
  else if (acao === "voltar") voltarVersao();
  else if (acao === "anterior") procurarAnterior();
  else if (acao === "navegador") shell.openExternal(BAIXAR);
  else if (acao === "fechar" && telaAberta()) janelaAtualizar.close();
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
  abrirTimer();
  carregarDias();
  if (app.isPackaged) {
    limparSobras(pastaBaixados(), process.execPath);
    conferirAtualizacao();
    setTimeout(() => procurarVersao(), 10000);
    setInterval(() => procurarVersao(), 3600000); // só vai à internet uma vez por dia
  }
  // Enquanto o histórico estiver fora do ar ou atrasado, tenta de novo sozinho.
  setInterval(() => (estado.erro || Object.keys(locais).length) && !manual() && !estado.precisaLogin && !estado.batendo && atualizar(), 10 * 60000);
  if (process.env.RELOGIO_TESTE) {
    const memoria = (m) => ({ locais = {}, motivos = {} } = m); // troca os dois na memória, sem gravar
    return require("./test/visual")({ timer, estado, hoje, tique, mudarLateral, verPontos, abrirConfig, abrirCorrigir, abrirHistorico, procurarVersao, baterPonto, memoria, janelaPontos: () => janelaPontos, hora: (h) => (horaDeTeste = h) });
  }
  if (!manual() && !fs.existsSync(arqTxt()) && estado.dias.length) gravarTxt(gerarTxt(estado.dias));
  if (!manual() && !lerSegredo("conta.bin")) abrirConta(); // primeiro uso
  await restaurarSessao(); // sem leitura automática: só busca os pontos quando a pessoa clica
  conferir(); // a não ser que tenha ficado uma dúvida
});
