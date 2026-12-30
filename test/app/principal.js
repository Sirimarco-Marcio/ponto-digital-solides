// Electron de verdade com uma Sólides de mentira. Nenhum endereço real é alcançado.
const { app, BrowserWindow, Menu, Notification, dialog, ipcMain, net, safeStorage, session, shell } = require("electron");

// Erro aqui nunca abre janela na tela de quem roda: imprime e sai.
const morrer = (e) => {
  console.log(`FALHOU: ${e?.stack || e}`);
  app.exit(1);
};
process.on("uncaughtException", morrer);
process.on("unhandledRejection", morrer);
dialog.showErrorBox = () => {};
Menu.setApplicationMenu(null);

app.commandLine.appendSwitch("host-resolver-rules", "MAP * ~NOTFOUND");
app.commandLine.appendSwitch("no-proxy-server"); // com o proxy do sistema, a regra acima não vale

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { SITE, criar, dataDe } = require("../apoio/solides-falsa");

// Nenhum programa abre de verdade; vale para o main.js e o src/, carregados depois.
const programas = [];
require("node:child_process").spawn = (...a) => {
  programas.push(a[0]);
  return { unref() {}, on() {}, once() {} };
};

const RAIZ = path.resolve(__dirname, "../..");
const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "relogio-app-"));
process.env.RELOGIO_DADOS = pasta;
process.env.RELOGIO_ESPERA_PONTO = "8000";
delete process.env.RELOGIO_TESTE;
app.setAppPath(RAIZ); // o main.js abre as telas por caminho relativo
app.setPath("userData", pasta);
// No Linux o app reabriria a si mesmo para escolher a tela, e o resultado se perderia.
if (process.platform === "linux" && !process.argv.some((a) => a.startsWith("--ozone-platform="))) {
  const tela = process.env.DISPLAY ? "x11" : "wayland";
  app.commandLine.appendSwitch("ozone-platform", tela);
  process.argv.push(`--ozone-platform=${tela}`);
}

// O dia começa sempre em 29/12/2026 09:00, e o teste adianta o relógio para vencer a espera entre pontos.
const Real = Date;
let salto = new Real("2026-12-29T09:00:00") - Real.now();
globalThis.Date = class extends Real {
  constructor(...a) {
    if (a.length) super(...a);
    else super(Real.now() + salto);
  }
  static now() { return Real.now() + salto; }
};
const adiantar = (min) => (salto += min * 60000);
const irPara = (quando) => (salto = new Real(quando) - Real.now());
const hoje = () => dataDe(new Date());

let menu = [];
Notification.prototype.show = () => {};
shell.openExternal = async () => {};
net.fetch = async () => { throw new Error("sem rede no teste"); }; // a procura de versão falha sem sair do computador

const falsa = criar();
const naRede = []; // pedidos a qualquer lugar que não seja a Sólides falsa
const vigiar = (ses) => ses.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (p, seguir) => {
  if (!p.url.startsWith(`${SITE}/`)) naRede.push(p.url);
  seguir({ cancel: !p.url.startsWith(`${SITE}/`) });
});

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
async function ate(cond, oQue, ms = 15000) {
  for (const fim = Real.now() + ms; Real.now() < fim; await esperar(30)) {
    const v = await cond();
    if (v) return v;
  }
  throw new Error(`não aconteceu: ${oQue}`);
}

const janela = (nome) => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().endsWith(`ui/${nome}.html`));
// Uma janela que fecha no meio nunca responde: não dá para esperar por ela.
const js = async (nome, codigo) => (await Promise.race([
  janela(nome)?.webContents.executeJavaScript(codigo).catch(() => null),
  esperar(1000),
])) ?? null;
const texto = (nome, seletor) => js(nome, `document.querySelector(${JSON.stringify(seletor)})?.textContent ?? null`);
const centro = (nome, seletor, contem = "") => js(nome, `(() => {
  const e = [...document.querySelectorAll(${JSON.stringify(seletor)})].find((x) => x.textContent.includes(${JSON.stringify(contem)}));
  const r = e?.getBoundingClientRect();
  return r && r.width ? { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) } : null;
})()`);
function mouse(nome, ponto) {
  const wc = janela(nome).webContents;
  wc.sendInputEvent({ type: "mouseMove", ...ponto });
  wc.sendInputEvent({ type: "mouseDown", button: "left", clickCount: 1, ...ponto });
  wc.sendInputEvent({ type: "mouseUp", button: "left", clickCount: 1, ...ponto });
}
async function clicar(nome, seletor, contem) {
  const p = await ate(() => centro(nome, seletor, contem), `${contem || seletor} na janela ${nome}`, 8000);
  mouse(nome, p);
}

const falhas = [];
let total = 0;
const so = process.argv.filter((a) => /^A\d+$/.test(a)); // npm run test:app -- A19 A20
async function caso(id, nome, corpo) {
  if (so.length && !so.includes(id)) return;
  total++;
  let limite;
  try {
    await Promise.race([corpo(), new Promise((_, r) => (limite = setTimeout(() => r(new Error("passou de 45 s")), 45000)))]);
    console.log(`ok ${id} ${nome}`);
  } catch (e) {
    falhas.push(id);
    console.log(`FALHOU ${id} ${nome}: ${e.message.replace(/\s+/g, " ")}`);
    const [emoji, rodape] = [await texto("timer", "#ponto"), await texto("timer", "#rodape")];
    const botao = await js("timer", "document.querySelector('#ponto')?.className + ' ' + document.querySelector('#ponto')?.disabled");
    console.log(`  na tela: ${JSON.stringify({ emoji, botao, rodape, balao: await texto("pontos", "#titulo"), envios: falsa.envios.length })}`);
  } finally {
    clearTimeout(limite);
  }
}

function terminar(codigo) {
  console.log(`\n${total - falhas.filter((f) => /^A/.test(f)).length} de ${total} passaram${falhas.length ? `; falharam: ${falhas.join(" ")}` : ""}`);
  if (falsa.desconhecidos.length) console.log(`404 na Sólides falsa: ${[...new Set(falsa.desconhecidos)].join(" ")}`);
  setTimeout(() => app.exit(codigo), 300);
}
process.on("exit", () => {
  try {
    fs.rmSync(pasta, { recursive: true, force: true });
  } catch {} // o Chromium ainda pode segurar algum arquivo
});
setTimeout(() => {
  console.log("FALHOU: passou do limite de 5 min");
  falhas.push("limite");
  terminar(1);
}, 300000);

// A1 a A9, A17 e A18 chamam o src/bater de verdade. No clique, nenhum envio pode ter saído.
async function bater(cenario, esperado) {
  falsa.cenario = cenario;
  falsa.envios = [];
  const noClique = []; // envios que já tinham saído a cada chamada de aoClicar
  const { baterPonto } = require(path.join(RAIZ, "src", "bater.js"));
  const r = await baterPonto({
    ses: session.fromPartition("persist:solides"),
    site: SITE,
    url: `${SITE}/Tangerino/?wicket:bookmarkablePage=:com.frw.tangerino.web.pages.web.cadastro.EditBaterPontoPage&funcionalidade=4`,
    conta: { codigo: "0000", pin: "1111" },
    aoClicar: () => noClique.push(falsa.envios.length),
  });
  const viva = !!r.janela && !r.janela.isDestroyed();
  if (viva) r.janela.destroy();
  const { tipo, msg, envios, janela, clicou = true } = esperado;
  assert.equal(r.tipo, tipo);
  if (msg) assert.equal(r.msg, msg);
  if (envios) assert.deepEqual(falsa.envios, envios);
  if (janela) assert.ok(viva, "r.janela aberta");
  assert.deepEqual({ clicou: r.clicou, noClique }, { clicou, noClique: clicou ? [0] : [] });
}
const responde = (status, corpo, extra = {}) => ({ resposta: { status, corpo }, ...extra });
const sucesso = (extra) => responde(200, { sucesso: true }, extra);
const ENVIO = { origem: "clique", codigo: "0000", pin: "1111" };

// Cada linha: id, nome e os pares [cenário da página, o esperado]. O atraso deixa a tela ser olhada antes da resposta.
const DA_PAGINA = {
  A1: ["resposta de sucesso", [sucesso(), { tipo: "ok", envios: [ENVIO] }]],
  A2: ["recusa explícita", [responde(200, { sucesso: false, mensagem: "PIN inválido" }), { tipo: "recusado", msg: "PIN inválido" }]],
  A3: ["504 com JSON", [responde(504, { message: "Gateway Timeout" }), { tipo: "incerto" }]],
  A4: ["sucesso de um envio antigo não vale", [{ antigo: true }, { tipo: "incerto", envios: [ENVIO] }]],
  A5: ["aviso que já estava na tela", [sucesso({ toastAntes: "Sua sessão expira em breve", atraso: 1500 }), { tipo: "ok" }]],
  A6: ["aviso novo sem nenhum envio", [{ toastNovo: "Fora do horário permitido", semEnvio: true }, { tipo: "recusado", msg: "Fora do horário permitido" }]],
  A7: ["comunicado aberto antes do clique", [sucesso({ modalAntes: true, atraso: 1500 }), { tipo: "ok" }]],
  A8: ["janela nova da Sólides sem envio", [{ modalNovo: true, semEnvio: true }, { tipo: "precisa-janela", janela: true }]],
  A9: ["tela de ponto deslogada", [{ deslogado: true }, { tipo: "login", clicou: false }]],
  A19: ["a tela recarrega antes do clique: começa de novo e clica uma vez só", [sucesso({ recarregaAntes: true }), { tipo: "ok", envios: [ENVIO] }]],
  A20: ["a tela recarrega ou congela no clique: dúvida, sem ficar preso", 
    [{ mudo: true, recarregaDepois: true }, { tipo: "incerto" }],
    [{ mudo: true, congela: true }, { tipo: "incerto" }]],
  A17: ["recusa com HTTP 500 e resposta vazia são dúvida",
    [responde(500, { sucesso: false, mensagem: "Erro interno" }), { tipo: "incerto" }],
    [responde(200, {}), { tipo: "incerto" }]],
  A18: ["aviso novo não decide quando há envio ou outro pedido",
    [sucesso({ toastNovo: "Localização imprecisa", atraso: 4000 }), { tipo: "ok" }],
    [{ toastNovo: "Localização imprecisa", semEnvio: true, outroAjax: true }, { tipo: "incerto" }]],
};
async function daPagina(id) {
  const [nome, ...passos] = DA_PAGINA[id];
  await caso(id, nome, async () => {
    for (const [cenario, esperado] of passos) await bater(cenario, esperado);
  });
}

const emoji = () => texto("timer", "#ponto");
const rotulo = () => texto("timer", "#rotulo");
const rodape = () => texto("timer", "#rodape");
const titulo = () => texto("pontos", "#titulo");
// Manda um estado para a tela de atualização (ou só olha o que ela já mostra) e confere o que dá para ver.
async function mostra(nome, estado, { titulo, textos, botoes, barra = null }) {
  if (estado) janela("atualizar").webContents.send("atualizacao", estado);
  const olhar = () => js("atualizar", `(() => {
    const visivel = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== "hidden";
    const todos = [...document.body.querySelectorAll("*")].filter(visivel);
    const barra = todos.find((e) => e.tagName === "PROGRESS");
    return {
      texto: document.body.innerText.replace(/\\s+/g, " "),
      botoes: todos.filter((e) => e.tagName === "BUTTON").map((e) => e.textContent.trim()),
      barra: barra && barra.hasAttribute("value") ? barra.value : null,
      fora: todos.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5;
      }).map((e) => e.tagName + " " + e.textContent.trim().slice(0, 30)),
    };
  })()`);
  await ate(async () => (await olhar())?.texto.includes(titulo), `${nome}: título "${titulo}"`, 5000);
  const visto = await olhar();
  for (const t of textos) assert.ok(visto.texto.includes(t), `${nome}: falta "${t}" em "${visto.texto}"`);
  assert.deepEqual({ botoes: visto.botoes, barra: visto.barra, fora: visto.fora }, { botoes, barra, fora: [] }, nome);
}
// Outro dia, para um caso não herdar os pontos do anterior.
async function novoDia(quando, pontos) {
  irPara(quando);
  falsa.cenario = sucesso();
  falsa.envios = [];
  falsa.foraDoAr = false;
  falsa.dias = pontos ? { [hoje()]: pontos } : {};
  await ate(async () => (await emoji()) === "⏰", "o dia virar no relógio", 5000);
}
// Clica no corpo do relógio e espera a leitura e a trava de 1 s.
async function ler() {
  await clicar("timer", "#textos");
  await ate(async () => (await emoji()) !== "⏰", "a leitura terminar"); // um balão do caso anterior ainda pode estar aberto
  await ate(async () => (await titulo()) !== null && (await titulo()) !== "Verificando na Sólides…", "o balão da leitura");
  await esperar(1500);
}

async function rodar() {
  await ate(() => js("timer", `document.getElementById("ponto")?.textContent`), "o relógio abrir");

  for (const id of ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9"]) await daPagina(id);

  falsa.cenario = sucesso();
  falsa.envios = [];
  falsa.dias = {};

  await caso("A10", "⏰ lê, depois o emoji bate a chegada", async () => {
    assert.equal(await texto("timer", "#ponto"), "⏰");
    await clicar("timer", "#ponto");
    await esperar(4000);
    assert.equal(falsa.envios.length, 0, "envios depois do clique no ⏰");
    await clicar("timer", "#ponto");
    await ate(async () => (await texto("pontos", "#titulo")) === "Ponto registrado", "balão \"Ponto registrado\"");
    assert.equal(falsa.envios.length, 1);
    assert.equal(falsa.dias[hoje()].length, 1);
  });

  await caso("A11", "saída \"Saio e volto hoje\" pela pergunta", async () => {
    if (!falsa.dias[hoje()]?.length) falsa.dias[hoje()] = [["07:00", "", "TRABALHANDO"]];
    adiantar(6);
    await clicar("timer", "#textos");
    await ate(async () => (await texto("pontos", "#titulo")) === "Pontos de hoje", "balão com os pontos");
    await esperar(1500);
    const antes = falsa.envios.length;
    await clicar("timer", "#ponto");
    await clicar("pontos", "button", "Saio e volto hoje");
    await ate(async () => (await texto("timer", "#rotulo"))?.startsWith("Fora desde"), "rótulo \"Fora desde\"");
    assert.equal(falsa.envios.length, antes + 1);
  });

  await caso("A12", "clique logo que abre da lateral não bate", async () => {
    adiantar(6);
    ipcMain.emit("menu");
    const item = menu.find((i) => i.label === "Esconder na lateral");
    item.click({ ...item, checked: true });
    await ate(() => js("timer", `document.body.className === "recolhido"`), "recolher na lateral");
    await esperar(1500);
    const antes = falsa.envios.length;
    janela("timer").webContents.sendInputEvent({ type: "mouseMove", x: 11, y: 32 });
    await ate(() => js("timer", `document.body.className !== "recolhido" && innerWidth > 100`), "abrir ao passar o mouse", 3000);
    const botao = await js("timer", `(() => { const b = document.getElementById("ponto"); return { desabilitado: b.disabled, filtro: getComputedStyle(b).filter }; })()`);
    await clicar("timer", "#ponto");
    await esperar(5000);
    assert.equal(falsa.envios.length, antes, "envios");
    assert.equal(botao.desabilitado, true, "botão desabilitado");
    assert.match(botao.filtro, /grayscale\(1\)/);
  });

  // Sai da lateral: com o relógio adiantado em um dia, ele se esconderia no meio dos casos.
  ipcMain.emit("menu");
  const lateral = menu.find((i) => i.label === "Esconder na lateral");
  lateral.click({ ...lateral, checked: false });

  await caso("A14", "dia fechado: o 😴 pergunta se voltou e bate a entrada", async () => {
    await novoDia("2026-12-30T18:00:00", [["08:00", "12:00", "TRABALHANDO"], ["13:00", "15:00", "TRABALHANDO"]]);
    await ler();
    assert.deepEqual([await emoji(), await js("timer", `document.getElementById("ponto").disabled`)], ["😴", false]);
    await clicar("timer", "#ponto");
    await ate(async () => (await titulo()) === "Voltou a trabalhar?", "balão \"Voltou a trabalhar?\"", 5000);
    assert.equal(falsa.envios.length, 0);
    await clicar("pontos", "button", "Bater a entrada");
    await ate(async () => (await titulo()) === "Ponto registrado", "balão \"Ponto registrado\"");
    assert.equal(falsa.envios.length, 1);
  });

  await caso("A16", "histórico fora do ar sem leitura no dia: 👆", async () => {
    await novoDia("2027-01-04T09:00:00");
    assert.equal(await rotulo(), "Clique para ler");
    falsa.foraDoAr = true;
    await clicar("timer", "#textos");
    await ate(async () => (await emoji()) === "👆", "emoji 👆", 8000);
    assert.equal(await rotulo(), "Sem ver os pontos");
    assert.equal(falsa.envios.length, 0);
  });

  await caso("A22", "histórico fora do ar com pontos: a explicação aparece só com o mouse no ⓘ", async () => {
    await novoDia("2027-01-05T15:00:00", [["08:00", "12:00", "TRABALHANDO"], ["13:00", "", "TRABALHANDO"]]);
    await ler();
    falsa.foraDoAr = true;
    await clicar("timer", "#textos");
    await ate(async () => (await titulo()) === "Histórico fora do ar", "o balão fora do ar", 8000);
    assert.equal(await texto("pontos", "#aviso"), "");
    const dica = () => js("pontos", `(() => {
      const d = document.querySelector("#dica [role=tooltip]"), r = d.getBoundingClientRect();
      return { visivel: getComputedStyle(d).visibility === "visible", texto: d.textContent, cabe: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
    })()`);
    janela("pontos").webContents.sendInputEvent({ type: "mouseMove", x: 60, y: 150 });
    await ate(async () => !(await dica()).visivel, "a dica escondida", 2000);
    janela("pontos").webContents.sendInputEvent({ type: "mouseMove", ...(await centro("pontos", "#dica")) });
    await ate(async () => (await dica()).visivel, "a dica aparecer", 2000);
    const { texto: frase, cabe } = await dica();
    assert.match(frase, /^Pontos salvos neste computador, lidos em 05\/01\/2027, 15:0\d\.$/);
    assert.equal(cabe, true, "a dica passa da borda");
  });

  const doSite = () => BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.webContents.getURL().startsWith(`${SITE}/Tangerino/pages/LoginPage`));
  const faixa = () => doSite()?.webContents.executeJavaScript("document.getElementById('aviso-do-relogio')?.textContent ?? null").catch(() => null);
  const vencer = async (login) => {
    Object.assign(falsa, { login, entradas: [], foraDoAr: false });
    await clicar("timer", "#textos");
    await ate(async () => (await faixa())?.startsWith(login.captcha ? "Confira" : "Só para conectar"), "a faixa na tela de login", 8000);
  };

  await caso("A23", "sessão vencida: entra sozinho com um clique, lê e fecha a janela", async () => {
    let responder;
    await vencer({ segura: new Promise((r) => (responder = r)) });
    await ate(() => falsa.entradas.length, "o clique em Acessar", 8000);
    responder();
    await ate(async () => !doSite() && (await titulo()) === "Pontos de hoje", "ler e fechar", 10000);
    assert.equal(falsa.entradas.length, 1);
    assert.ok(falsa.entradas[0].codigo && falsa.entradas[0].pin, "código e PIN preenchidos");
    assert.equal(BrowserWindow.getAllWindows().some((w) => w.isVisible() && w.webContents.getURL().startsWith(SITE)), false, "janela da Sólides aberta");
  });

  await caso("A24", "PIN recusado: não clica de novo e passa a vez para a pessoa", async () => {
    let responder;
    await vencer({ recusa: true, segura: new Promise((r) => (responder = r)) });
    responder();
    await ate(async () => (await faixa())?.startsWith("Confira"), "a faixa passar a vez", 8000);
    await esperar(2000);
    assert.equal(falsa.entradas.length, 1);
    doSite().close();
  });

  await caso("A25", "reCAPTCHA na tela: não clica, quem responde é a pessoa", async () => {
    await vencer({ captcha: true });
    await esperar(2000);
    assert.equal(falsa.entradas.length, 0);
    doSite().close();
    falsa.login = null;
  });

  // Por último entre os da tela: o envio sem resposta deixa o relógio ocupado até desistir.
  await caso("A15", "dúvida na tela: \"Não registrou\" limpa o rodapé", async () => {
    await novoDia("2027-01-06T09:00:00");
    await ler();
    falsa.cenario = { mudo: true };
    await clicar("timer", "#ponto");
    await ate(async () => /^Confirme o ponto 09:0\d$/.test(await rodape()), "rodapé \"Confirme o ponto\"", 20000);
    await clicar("pontos", "button", "Não registrou");
    await ate(async () => !(await rodape()).startsWith("Confirme"), "o rodapé limpar", 5000);
    await esperar(1500);
    assert.equal(falsa.envios.length, 1, "envios");
  });

  await caso("A21", "tela de atualização: textos, barra e botões dentro da janela", async () => {
    ipcMain.emit("menu");
    menu.find((i) => i.label === "Procurar atualização").click();
    await ate(() => janela("atualizar"), "a janela de atualização", 5000);
    await mostra("sem internet", null, { titulo: "Não consegui atualizar", textos: ["Confira a internet e tente de novo."], botoes: ["Tentar de novo"] });
    const versoes = { versao: "1.2.2", atual: "1.2.1" };
    await mostra("disponivel", { etapa: "disponivel", ...versoes }, {
      titulo: "Versão 1.2.2 disponível",
      textos: ["Você usa a 1.2.1. Seus dados e pontos continuam."],
      botoes: ["Atualizar agora", "Depois"],
    });
    await mostra("baixando", { etapa: "baixando", ...versoes, porcento: 45 }, {
      titulo: "Baixando a versão 1.2.2", textos: ["45%"], botoes: [], barra: 45,
    });
    await mostra("esperando a pessoa", { etapa: "esperando", ...versoes, naSolides: true }, {
      titulo: "A versão 1.2.2 está pronta", textos: ["Termine o ponto e feche a janela da Sólides para eu instalar."], botoes: [], barra: 100,
    });
    await mostra("erro no download", { etapa: "erro", ...versoes, erro: "o download parou" }, {
      titulo: "Não consegui atualizar",
      textos: ["O relógio continua funcionando.", "o download parou"],
      botoes: ["Tentar de novo", "Baixar pelo navegador"],
    });
    janela("atualizar").close();
    await ate(() => !janela("atualizar"), "a janela fechar", 5000);
  });

  await caso("A27", "tela de voltar uma versão: textos e botões dentro da janela", async () => {
    ipcMain.emit("menu");
    menu.find((i) => i.label === "Voltar uma versão…").click();
    await ate(() => janela("atualizar"), "a janela de atualização", 5000);
    await mostra("sem internet", null, { titulo: "Não consegui voltar de versão", textos: ["Confira a internet e tente de novo."], botoes: ["Tentar de novo"] });
    const versoes = { versao: "1.2.3", atual: "1.2.4", voltando: true };
    await mostra("voltar", { etapa: "voltar", ...versoes }, {
      titulo: "Voltar para a versão 1.2.3?",
      textos: ["Você usa a 1.2.4. Seus dados e pontos continuam."],
      botoes: ["Voltar", "Cancelar"],
    });
    await mostra("sem anterior", { etapa: "sem-anterior", atual: "1.2.4", voltando: true }, {
      titulo: "Não há versão anterior", textos: ["Não encontrei uma versão antes da 1.2.4 que funcione com os seus dados."], botoes: ["Fechar"],
    });
    await mostra("erro no download", { etapa: "erro", ...versoes, erro: "o download parou" }, {
      titulo: "Não consegui voltar de versão",
      textos: ["O relógio continua funcionando.", "o download parou"],
      botoes: ["Tentar de novo"],
    });
    janela("atualizar").close();
    await ate(() => !janela("atualizar"), "a janela fechar", 5000);
  });

  await daPagina("A19");
  await daPagina("A20");
  await daPagina("A17");
  await daPagina("A18");

  await caso("A13", "nenhum pedido fora da Sólides falsa, nenhum programa aberto", async () => {
    assert.deepEqual({ rede: [...falsa.fora, ...naRede], programas }, { rede: [], programas: [] });
  });

  // Último de todos: fecha o relógio e segura o programa aberto, como quando a atualização o fecha.
  await caso("A26", "fechar com o relógio aberto da lateral não mostra erro", async () => {
    app.on("before-quit", (ev) => ev.preventDefault());
    const soltos = [];
    process.off("uncaughtException", morrer);
    process.on("uncaughtException", (e) => soltos.push(e.message));
    ipcMain.emit("menu");
    const item = menu.find((i) => i.label === "Esconder na lateral");
    item.click({ ...item, checked: true });
    ipcMain.emit("mostrar");
    janela("timer").destroy();
    await esperar(2500);
    assert.deepEqual(soltos, []);
  });
}

// Registrado antes do main.js: a Sólides falsa já está no lugar quando ele abrir o relógio.
app.whenReady().then(() => {
  // O menu continua de verdade, mas não aparece: guardo os itens para clicar por código.
  const montar = Menu.buildFromTemplate.bind(Menu);
  let dentro = false; // o Electron chama de novo para cada submenu
  Menu.buildFromTemplate = (itens) => {
    if (dentro) return montar(itens);
    menu = itens;
    dentro = true;
    try {
      return Object.assign(montar(itens), { popup() {} });
    } finally {
      dentro = false;
    }
  };
  const ses = session.fromPartition("persist:solides");
  ses.protocol.handle("https", falsa.atender);
  vigiar(ses);
  vigiar(session.defaultSession);
  fs.writeFileSync(path.join(pasta, "conta.bin"), safeStorage.encryptString(JSON.stringify({ codigo: "0000", pin: "1111" })));
  // Longe do canto onde fica o relógio de verdade.
  fs.writeFileSync(path.join(pasta, "posicao.json"), JSON.stringify({ x: 40, y: 40 }));
  setImmediate(() => rodar().then(() => terminar(falhas.length ? 1 : 0), (e) => {
    console.log(`FALHOU: ${e.stack}`);
    falhas.push("geral");
    terminar(1);
  }));
});

require(path.join(RAIZ, "main.js"));
