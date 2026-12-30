// Carrega o main.js de verdade com um Electron de mentira e o relógio do teste (mock.timers).
require("./sem-rede");
const { mock } = require("node:test");
const { EventEmitter } = require("node:events");
const Module = require("node:module");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SITE, pagina, registrar, dataDe, horaDe } = require("./solides-falsa");

const RAIZ = path.resolve(__dirname, "../..");
const MAIN = path.join(RAIZ, "main.js");
const BATER = path.join(RAIZ, "src", "bater.js");
const INSTALAR = path.join(RAIZ, "src", "instalar.js");

const novaPasta = () => fs.mkdtempSync(path.join(os.tmpdir(), "relogio-teste-"));
// setImmediate fica de verdade: é com ele que as promessas pendentes assentam.
const assentar = async (voltas = 20) => {
  for (let i = 0; i < voltas; i++) await new Promise((r) => setImmediate(r));
};

async function simular({ pasta = novaPasta(), config, arquivos = {}, conta = true, agora = "2026-12-29T08:00:00", solides = {}, bater, presos = [], empacotado = false, versao = "1.2.1", github = {} } = {}) {
  solides = Object.assign(solides, { dias: {}, previsto: "08:00", modo: "ok", adiantado: 0, html: null, semData: false, ...solides });
  if (conta) fs.writeFileSync(path.join(pasta, "conta.bin"), JSON.stringify({ codigo: "0000", pin: "1111" }));
  const gravar = (nome, v) => fs.writeFileSync(path.join(pasta, nome), typeof v === "string" ? v : JSON.stringify(v));
  if (config) gravar("config.json", config);
  for (const [nome, v] of Object.entries(arquivos)) gravar(nome, v);

  const s = { pasta, solides, cliques: 0, logins: 0, pedidos: 0, tentativas: 0, spawns: 0, notificacoes: [], baloes: [], erros: [] };
  // Atualização: GitHub de mentira, download que o teste conduz e instalação que só é contada.
  Object.assign(s, { versao, github: { tag: "v1.2.2", versoes: [], falha: false, ...github }, downloads: [], instalacoes: 0, saidas: 0, telas: [], avisosClicaveis: [] });
  const falsoInstalar = {
    baixar: (nova, pasta, buscar, aoAndar) => new Promise((concluir, falhar) =>
      s.downloads.push({ versao: nova.versao, andar: aoAndar, concluir: () => concluir(path.join(pasta, "pacote-falso")), falhar: (m) => falhar(typeof m === "string" ? new Error(m) : m) })),
    instalarWindows: async () => void s.instalacoes++,
    instalarLinux: async () => void s.instalacoes++,
    limparSobras() {},
  };
  const doGithub = async (url) => {
    if (s.github.espera) await s.github.espera;
    await assentar(2);
    if (s.github.falha) throw new Error("net::ERR_INTERNET_DISCONNECTED");
    const assets = ["Instalar-Relogio-de-Ponto.exe", "relogio-de-ponto-linux.tar.gz"].map((name) => ({ name, digest: `sha256:${"0".repeat(64)}` }));
    const ultima = { tag_name: s.github.tag, assets };
    const lista = s.github.versoes.map((tag_name) => ({ tag_name, assets }));
    return { ok: true, status: 200, json: async () => (url.includes("/latest") ? ultima : lista) };
  };
  // No Linux o main.js reabriria o app para escolher a tela, se ela não vier na linha de comando.
  const argv = [...process.argv];
  if (process.platform === "linux") process.argv.push("--ozone-platform=x11");
  let pulo = 0; // quanto o relógio do PC foi mexido; os temporizadores não sentem
  let Falso; // o Date do mock.timers, sem o pulo

  // Arquivo que existe mas não abre, como quando um antivírus o segura.
  const lerReal = fs.readFileSync;
  const trancados = new Set(presos.map((n) => path.join(pasta, n)));
  fs.readFileSync = (p, ...resto) => {
    if (trancados.has(String(p))) throw Object.assign(new Error("EBUSY: arquivo preso"), { code: "EBUSY" });
    return lerReal(p, ...resto);
  };
  s.soltar = () => trancados.clear();

  const falhou = (e) => s.erros.push(e?.message || String(e));
  // Nenhum programa abre de verdade (o Chrome da pessoa, por exemplo).
  const programa = () => {
    s.spawns++;
    return { unref() {}, on() {}, once() {} };
  };
  const inicio = new Date(agora).getTime();
  let app; // a instância aberta agora

  const doServidor = () => new Date(Date.now() + solides.adiantado);
  s.registrar = (hora, data) => registrar(solides.dias, data || dataDe(doServidor()), hora || horaDe(doServidor()));

  // A entrada do site, sem contar como leitura: solides.entrada = "logada" (padrão), "login", "estranha" ou "falha".
  function entrada() {
    if (solides.entrada === "falha") throw new Error("net::ERR_INTERNET_DISCONNECTED");
    const html = { login: '<input type="submit" name="btnLogin">', estranha: "<h1>Olá</h1>" }[solides.entrada] || '<a href="../logout">Sair</a>';
    return { ok: true, status: 200, url: `${SITE}/Tangerino/`, headers: cabecalhos(), text: async () => html };
  }
  async function buscar(url) {
    if (String(url).endsWith("/Tangerino/")) return entrada();
    s.pedidos++;
    await assentar(2); // rede de verdade não responde no mesmo tique: a janela fechada avisa antes
    if (solides.modo === "falha") throw new Error("net::ERR_INTERNET_DISCONNECTED");
    if (solides.modo === "503") return { ok: false, status: 503, url: SITE, headers: cabecalhos(), text: async () => "" };
    const html = solides.modo === "login" ? '<input name="x:codigoEmpregador">'
      : solides.modo === "sem-tabela" ? "<h1>Erro inesperado</h1>"
      : solides.html ?? pagina(solides.dias, dataDe(doServidor()), solides.previsto);
    return { ok: true, status: 200, url: `${SITE}/Tangerino/pages/apropriacao-horas`, headers: cabecalhos(), text: async () => html };
  }
  const cabecalhos = () => {
    const data = solides.semData ? null : doServidor().toUTCString();
    return { get: (nome) => (nome.toLowerCase() === "date" ? data : null) };
  };

  function electron(inst) {
    class Janela extends EventEmitter {
      constructor(o = {}) {
        super();
        this.o = o;
        this.destruida = false;
        this.fechando = false;
        this.visivel = o.show !== false;
        this.limites = { x: o.x ?? 0, y: o.y ?? 0, width: o.width, height: o.height };
        this.url = "";
        this.tela = "login";
        const wc = (this.webContents = new EventEmitter());
        wc.isDestroyed = () => this.destruida;
        wc.send = (canal, v) => {
          this.viva();
          if (inst.morta) return;
          if (canal === "estado") inst.estado = v;
          if (canal === "atualizacao" && this.carregada) s.telas.push({ ...v, janela: this });
          if (canal === "pontos" && v.titulo !== "Verificando na Sólides…") s.baloes.push({ ...v, janela: this });
        };
        wc.setWindowOpenHandler = () => {};
        wc.reload = () => this.viva();
        wc.getURL = () => (this.viva(), this.url);
        wc.executeJavaScript = async () => (this.viva(), this.tela);
        inst.janelas.push(this);
      }
      // Como no Electron: janela destruída recusa quase tudo.
      viva() {
        if (this.destruida) throw new TypeError("Object has been destroyed");
      }
      async loadFile(arquivo = "") {
        this.viva();
        this.atualizador ||= this.o.title === "Atualizar o relógio" || arquivo.includes("atualizar");
        if (this.o.title === "Relógio de ponto") setImmediate(() => this.webContents.emit("did-finish-load"));
        if (!this.atualizador) return;
        // Como a tela de verdade: só recebe depois de carregada, e aí pede o estado atual.
        await assentar(2);
        if (this.destruida) return;
        this.carregada = true;
        const atual = await inst.pedidos["ler-atualizacao"]?.({ sender: this.webContents });
        if (atual?.etapa) s.telas.push({ ...atual, janela: this });
        this.emit("ready-to-show");
        this.webContents.emit("did-finish-load");
      }
      async loadURL(url) {
        this.viva();
        this.url = url;
        if (this.o.title === "Sólides") s.logins++;
      }
      close() {
        this.viva();
        if (this.fechando) return;
        this.fechando = true;
        setImmediate(() => !inst.morta && this.destroy());
      }
      destroy() {
        if (this.destruida) return;
        this.destruida = true;
        this.emit("closed");
      }
      isDestroyed() { return this.destruida; }
      isVisible() { this.viva(); return this.visivel; }
      show() { this.viva(); this.visivel = true; }
      showInactive() { this.show(); }
      hide() { this.viva(); this.visivel = false; }
      setAlwaysOnTop() { this.viva(); }
      removeMenu() { this.viva(); }
      setMenu() { this.viva(); }
      setMenuBarVisibility() { this.viva(); }
      moveTop() { this.viva(); }
      center() { this.viva(); }
      focus() { this.viva(); }
      reload() { this.viva(); }
      getBounds() { this.viva(); return { ...this.limites }; }
      setBounds(b) { this.viva(); this.limites = { ...this.limites, ...b }; }
      getPosition() { this.viva(); return [this.limites.x, this.limites.y]; }
    }
    inst.Janela = Janela;
    const tela = { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
    const caminhos = { appData: path.join(pasta, "appData") };
    return {
      app: {
        isPackaged: empacotado,
        commandLine: { appendSwitch() {} },
        disableHardwareAcceleration() {},
        getPath: (n) => caminhos[n] || pasta,
        setPath: (n, v) => (caminhos[n] = v),
        getAppPath: () => RAIZ,
        getVersion: () => s.versao,
        setAppUserModelId() {},
        requestSingleInstanceLock: () => true,
        on() {},
        whenReady: () => Promise.resolve(),
        relaunch() {}, quit: () => void s.saidas++, exit() {},
      },
      BrowserWindow: Janela,
      Menu: { buildFromTemplate: (t) => ((inst.itens = t), { popup() {} }) },
      net: { fetch: (url) => (String(url).startsWith("https://api.github.com/") ? doGithub(String(url)) : Promise.reject(new Error("teste tentou usar a rede"))) },
      Notification: class {
        constructor(o) { this.o = o; }
        on(ev, f) { if (ev === "click") this.aoClicar = f; }
        show() {
          s.notificacoes.push({ title: this.o.title, body: this.o.body });
          s.avisosClicaveis.push({ title: this.o.title, clicar: this.aoClicar });
        }
      },
      ipcMain: Object.assign(inst.ipc, {
        handle: (c, f) => (inst.pedidos[c] = f),
        removeHandler: (c) => delete inst.pedidos[c],
      }),
      powerMonitor: { on() {}, once() {}, removeListener() {} },
      safeStorage: {
        isEncryptionAvailable: () => true,
        getSelectedStorageBackend: () => "teste",
        encryptString: (t) => Buffer.from(t),
        decryptString: (b) => b.toString(),
      },
      screen: {
        getAllDisplays: () => [tela],
        getPrimaryDisplay: () => tela,
        getDisplayMatching: () => tela,
        getCursorScreenPoint: () => ({ x: -100, y: -100 }),
      },
      session: {
        fromPartition: () => ({
          setPermissionRequestHandler() {},
          fetch: (...a) => (inst.morta ? new Promise(() => {}) : buscar(...a)),
          cookies: { get: async () => [], set: async () => {} },
        }),
      },
      shell: { openExternal: async () => {}, openPath: async () => "", writeShortcutLink: () => true },
    };
  }

  // Troca src/bater: conta os cliques em Registrar e deixa cada cenário decidir o que a Sólides faz.
  const padrao = async (o) => {
    o.aoClicar();
    s.registrar();
    return { tipo: "ok", msg: "", clicou: true };
  };
  const falsoBater = {
    baterPonto: (o) => {
      s.tentativas++;
      return assentar(2).then(() => (s.bater || padrao)({ ...o, aoClicar: () => { s.cliques++; o.aoClicar?.(); } }));
    },
  };
  s.bater = bater;

  const carregar = Module._load;
  async function abrir(quando) {
    mock.timers.enable({ apis: ["Date", "setTimeout", "setInterval"], now: quando });
    Falso = Date;
    globalThis.Date = class extends Falso {
      constructor(...a) {
        if (a.length) super(...a);
        else super(Falso.now() + pulo);
      }
      static now() { return Falso.now() + pulo; }
    };
    const inst = (app = { morta: false, janelas: [], ipc: new EventEmitter(), pedidos: {}, estado: undefined, itens: [] });
    const falso = electron(inst);
    Module._load = function (pedido, pai, ...resto) {
      if (pedido === "electron") return falso;
      const doApp = pai?.filename === MAIN || pai?.filename?.startsWith(path.join(RAIZ, "src") + path.sep);
      if (doApp && /^(node:)?child_process$/.test(pedido)) {
        return { ...carregar.call(this, pedido, pai, ...resto), spawn: programa, exec: programa, execFile: programa };
      }
      const alvo = pai && Module._resolveFilename(pedido, pai);
      if (alvo === BATER) return falsoBater;
      if (alvo === INSTALAR) return falsoInstalar;
      return carregar.call(this, pedido, pai, ...resto);
    };
    for (const id of Object.keys(require.cache)) if (id === MAIN || id.startsWith(path.join(RAIZ, "src") + path.sep)) delete require.cache[id];
    process.env.RELOGIO_DADOS = pasta;
    delete process.env.RELOGIO_TESTE;
    require(MAIN);
    await assentar();
  }

  // Erro solto no main.js entra em s.erros, para o teste falhar pelo comportamento e não no meio.
  const ouvintes = ["unhandledRejection", "uncaughtException"].map((ev) => {
    const antes = process.listeners(ev);
    process.removeAllListeners(ev);
    process.on(ev, falhou);
    return [ev, antes];
  });
  // O relógio monotônico anda junto com o Date de mentira.
  const agoraReal = performance.now;
  performance.now = () => Falso.now() - inicio;

  const remetente = () => ({ sender: s.baloes.at(-1)?.janela.webContents });
  // Como no Electron, ninguém espera o que um ouvinte de ipcMain.on devolve.
  const enviarIpc = async (canal, ...args) => {
    for (const ouvinte of app.ipc.rawListeners(canal)) {
      try {
        ouvinte.call(app.ipc, remetente(), ...args)?.then?.(null, falhou);
      } catch (e) {
        falhou(e);
      }
    }
    await assentar();
  };
  s.invocar = async (canal, ...args) => {
    const r = await app.pedidos[canal]?.(remetente(), ...args);
    await assentar();
    return r;
  };
  // O PC é acertado (ou errado): a hora da Sólides continua a mesma.
  s.pularRelogio = (ms) => {
    pulo += ms;
    solides.adiantado -= ms;
  };

  s.emoji = () => enviarIpc("bater-ponto");
  s.escolher = (id) => enviarIpc("escolher", id);
  s.fecharBalao = () => enviarIpc("fechar-pontos");
  // Clique no corpo do relógio (grande, o primeiro clique só diminui).
  s.ver = async () => {
    if (app.estado?.grande) await enviarIpc("clique");
    await enviarIpc("clique");
  };
  // Lê os pontos e espera passar a trava de 1 s.
  s.ler = async () => {
    await s.ver();
    await s.passar(1100);
  };
  s.passar = async (ms) => {
    const passo = ms > 60000 ? 5000 : 100;
    for (let falta = ms; falta > 0; falta -= passo) {
      mock.timers.tick(Math.min(passo, falta));
      await assentar(4);
    }
    await assentar();
  };
  // Hora do relógio do PC.
  s.irPara = (hora) => s.passar(new Date(`${dataDe(new Date())}T${hora}:00`) - Date.now());
  s.balao = () => {
    const p = s.baloes.at(-1);
    if (!p) return { titulo: undefined, linhas: [], colunas: [], aviso: undefined, botoes: [], aberto: false };
    const { janela, linhas = [], colunas = [], botoes = [], ...resto } = p;
    return { ...resto, linhas, colunas, botoes, aberto: !janela.fechando && !janela.destruida };
  };
  s.estado = () => app.estado;
  s.arquivo = (nome) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(pasta, nome), "utf8"));
    } catch {
      return undefined;
    }
  };
  s.diario = () => fs.readFileSync(path.join(pasta, "sessao.log"), "utf8");
  s.menu = async () => {
    await enviarIpc("menu");
    return app.itens;
  };
  s.login = async () => {
    const j = app.janelas.findLast((x) => x.o.title === "Sólides" && !x.fechando && !x.destruida);
    if (!j) return false;
    if (solides.modo === "login") solides.modo = "ok";
    j.tela = "dentro";
    j.webContents.emit("did-finish-load");
    await assentar(50);
    return true;
  };
  s.recolher = async () => {
    const item = (await s.menu()).find((i) => i.label === "Esconder na lateral");
    item.click({ ...item, checked: true });
    await assentar();
  };
  s.abrir = () => enviarIpc("mostrar");
  s.relogio = () => app.janelas.find((x) => x.o.title === "Relógio de ponto");
  s.janelaSite = () => app.janelas.findLast((x) => x.url.startsWith(SITE) && !x.fechando && !x.destruida);
  s.novaJanela = () => new app.Janela({ title: "Sólides" });
  s.fecharJanela = async (j) => {
    j.close();
    await assentar(50);
  };
  const janelaDaTela = () => app.janelas.findLast((x) => x.atualizador && !x.fechando && !x.destruida);
  // O que a tela de atualização mostra: o último estado que ela recebeu.
  s.tela = () => {
    const { janela, ...v } = s.telas.at(-1) || {};
    return { ...v, aberta: !!janelaDaTela() };
  };
  s.fecharTela = async () => {
    janelaDaTela()?.close();
    await assentar(50);
  };
  // Botão da tela: relogio.atualizar(acao).
  s.acao = async (acao) => {
    const de = { sender: janelaDaTela()?.webContents };
    for (const ouvinte of app.ipc.rawListeners("atualizar")) ouvinte.call(app.ipc, de, acao)?.then?.(null, falhou);
    app.pedidos.atualizar?.(de, acao)?.then?.(null, falhou);
    await assentar(50);
  };
  s.clicarAviso = async (titulo) => {
    s.avisosClicaveis.findLast((a) => a.title === titulo)?.clicar?.()?.then?.(null, falhou);
    await assentar(50);
  };
  s.clicarMenu = async (rotulo) => {
    const item = (await s.menu()).find((i) => i.label === rotulo);
    if (item && item.enabled !== false) item.click(item)?.then?.(null, falhou);
    await assentar(50);
    return item;
  };
  s.reiniciar = async () => {
    const quando = Falso.now();
    app.morta = true;
    mock.timers.reset();
    await abrir(quando);
  };
  s.fim = () => {
    if (app) app.morta = true;
    mock.timers.reset();
    Module._load = carregar;
    process.argv.splice(0, process.argv.length, ...argv);
    fs.readFileSync = lerReal;
    performance.now = agoraReal;
    for (const [ev, antes] of ouvintes) {
      process.removeAllListeners(ev);
      for (const f of antes) process.on(ev, f);
    }
    fs.rmSync(pasta, { recursive: true, force: true });
  };

  try {
    await abrir(inicio);
  } catch (e) {
    s.fim();
    throw e;
  }
  return s;
}

module.exports = { simular, novaPasta };
