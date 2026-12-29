// Gera estados.png com todos os estados do relógio, sem acessar a Sólides.
// Uso: RELOGIO_TESTE=<arquivo.png> RELOGIO_DADOS=<pasta vazia> electron .
const fs = require("node:fs");
const path = require("node:path");
const { app, BrowserWindow, ipcMain } = require("electron");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
const min = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : null);

const manha = ["08:00-"], almoco = ["08:00-12:00"], tarde = ["08:00-12:00", "13:00-"];
// [legenda, pontos, hora, opções] — aviso: chega na hora cruzando o limite, como no dia real
const BATENDO = { batendo: true };
const SECOES = [
  ["Chegada", [
    ["07:50 · Ligou o PC, ainda não leu", [], "07:50", { lidoEm: null }],
    ["07:55 · Leu, falta bater a entrada", [], "07:55"],
    ["08:00 · Clicou no emoji: batendo a entrada", [], "08:00", BATENDO],
  ]],
  ["Manhã: verde ao chegar, vermelho na metade da jornada", [
    ["08:05 · Acabou de chegar", manha, "08:05"], ["10:00", manha, "10:00"], ["12:00 · Metade: hora de almoçar", manha, "12:00"],
    ["Se não foi, 13:00", manha, "13:00"], ["13:30", manha, "13:30"], ["13:55 · Faltam 5 min: vibra", manha, "13:55", { aviso: 1 }],
    ["14:00 · Limite: vibra e fica grande", manha, "14:00", { aviso: 1 }],
  ]],
  ["Almoço (saiu às 12:00): verde até vermelho em 1h", [
    ["12:00 · Batendo a saída para o almoço", manha, "12:00", BATENDO], ["12:02 · Saiu agora", almoco, "12:02"], ["12:30 · Metade", almoco, "12:30"],
    ["12:55 · Faltam 5 min: vibra", almoco, "12:55", { aviso: 1 }], ["12:57 · Faltam 3 min: vibra", almoco, "12:57", { aviso: 1 }], ["12:59 · Falta 1 min: vibra", almoco, "12:59", { aviso: 1 }],
    ["13:00 · Hora de voltar: vibra e fica grande", almoco, "13:00", { aviso: 1 }],
  ]],
  ["Tarde: vermelho até verde na saída", [
    ["13:00 · Batendo a volta", almoco, "13:00", BATENDO], ["13:05 · Voltou agora", tarde, "13:05"], ["15:00 · Metade", tarde, "15:00"],
    ["16:55 · Faltam 5 min: vibra", tarde, "16:55", { aviso: 1 }], ["16:57 · Faltam 3 min: vibra", tarde, "16:57", { aviso: 1 }], ["16:59 · Falta 1 min: vibra", tarde, "16:59", { aviso: 1 }],
    ["17:00 · Hora de sair: vibra e fica grande", tarde, "17:00", { aviso: 1 }],
  ]],
  ["Se ficar depois da hora: piora até 30 min de extra", [
    ["17:05", tarde, "17:05"], ["17:15", tarde, "17:15"], ["17:30", tarde, "17:30"],
  ]],
  ["Saiu no meio da tarde e volta hoje", [
    ["15:00 · Batendo a saída", tarde, "15:00", BATENDO], ["15:40 · Fora desde as 15:00", ["08:00-12:00", "13:00-15:00"], "15:40", { motivos: [{ h: 900, motivo: "volto" }] }],
    ["16:35 · Voltou: a saída muda", ["08:00-12:00", "13:00-15:00", "16:30-"], "16:35", { motivos: [{ h: 900, motivo: "volto" }] }],
  ]],
  ["Foi embora: dia fechado, o clique pergunta se voltou", [
    ["Batendo a saída", tarde, "17:00", BATENDO], ["Saiu na hora", ["08:00-12:00", "13:00-17:00"], "17:10"], ["Fez 16 min de extra", ["08:00-12:00", "13:00-17:16"], "17:20"],
    ["Ficou devendo 25 min", ["08:00-12:00", "13:00-16:35"], "17:00"],
  ]],
  ["Pode acontecer a qualquer hora", [
    ["Lendo os pontos", tarde, "15:00", { lendo: true }], ["Sessão venceu: clique para entrar", tarde, "15:00", { precisaLogin: true }],
    ["Falha ao ler", tarde, "15:00", { erro: "sem conexão" }], ["Fora do ar e sem leitura hoje: bate sem ver", [], "08:00", { lidoEm: null, erro: "Sólides respondeu 503" }],
    ["Sem confirmação da Sólides", manha, "12:05", { incerto: 720 }], ["Fim de semana ou feriado", [], "10:00", { previsto: 0 }],
  ]],
  ["Escondido na lateral, ao longo do dia", [
    ["08:30", manha, "08:30", { lateral: true }], ["12:00", manha, "12:00", { lateral: true }], ["12:50 (almoço)", almoco, "12:50", { lateral: true }],
    ["14:00", tarde, "14:00", { lateral: true }], ["16:40", tarde, "16:40", { lateral: true }], ["17:25", tarde, "17:25", { lateral: true }],
  ]],
];

module.exports = async ({ timer, estado, hoje, tique, mudarLateral, verPontos, janelaPontos, hora, memoria }) => {
  const foto = async (w) => {
    const img = await w.webContents.capturePage();
    const [largura] = w.getContentSize();
    return `<img width="${largura}" src="data:image/png;base64,${img.toPNG().toString("base64")}">`;
  };
  const figura = (img, legenda) => `<figure>${img}<figcaption>${legenda}</figcaption></figure>`;
  const dia = (faixas, previsto = 480) => [{ data: hoje(), marca: "", previsto, saldo: null, pontos: faixas.map((f) => ({ tipo: "TRABALHANDO", entrada: min(f.slice(0, 5)), saida: min(f.slice(6)) })) }];

  await esperar(1500);
  let html = "";
  let n = 0;
  for (const [titulo, casos] of SECOES) {
    html += `<h2>${titulo}</h2><section>`;
    for (const [legenda, faixas, h, op = {}] of casos) {
      Object.assign(estado, { dias: [], lidoEm: Date.now(), lendo: false, batendo: false, precisaLogin: false, erro: null });
      memoria({ locais: {}, motivos: {} });
      tique(); // zera a fase anterior
      const { aviso, lateral = false, previsto, motivos, incerto, ...resto } = op;
      mudarLateral(lateral);
      Object.assign(estado, { dias: dia(faixas, previsto) }, resto);
      memoria({ locais: incerto ? { [hoje()]: [{ h: incerto, viu: [480], incerto: "A Sólides não respondeu a tempo." }] } : {}, motivos: motivos ? { [hoje()]: motivos } : {} });
      if (aviso) { hora(min(h) - 0.05); tique(); }
      hora(min(h) + (aviso ? 0.02 : 0));
      tique();
      await esperar(350);
      html += figura(await foto(timer), `<b>${++n}.</b> ${legenda}`);
      if (aviso) await esperar(2500); // espera a vibração acabar
    }
    html += "</section>";
  }
  mudarLateral(false);
  memoria({ locais: {}, motivos: {} });
  Object.assign(estado, { dias: dia(tarde), lidoEm: Date.now(), lendo: false, erro: null });
  estado.dias.unshift({ data: "2026-12-24", marca: "FALTA", previsto: 480, saldo: -480, pontos: [] });
  hora(min("17:12"));
  await verPontos({ reler: false });
  await esperar(600);
  html += `<h2>Notificação ao clicar no relógio (some em 10 s)</h2><section>${figura(await foto(janelaPontos()), `<b>${++n}.</b> Pontos de hoje e saldos`)}</section>`;

  // Só abre a pergunta: ninguém responde, então nada é batido.
  ipcMain.emit("bater-ponto", {});
  await esperar(600);
  html += `<h2>Perguntas</h2><section>${figura(await foto(janelaPontos()), `<b>${++n}.</b> Ao bater uma saída`)}`;
  memoria({ locais: { [hoje()]: [{ h: 1025, viu: [480, 720, 780], incerto: "A Sólides não respondeu a tempo." }] }, motivos: {} });
  await verPontos({ reler: false });
  await esperar(600);
  html += `${figura(await foto(janelaPontos()), `<b>${++n}.</b> Quando a Sólides não confirma`)}</section>`;

  // offscreen: a janela pode ser mais alta que o monitor
  const w = new BrowserWindow({ width: 980, height: 800, show: false, webPreferences: { offscreen: true } });
  const tmp = path.join(app.getPath("userData"), "folha.html");
  fs.writeFileSync(tmp, `<!doctype html><meta charset="utf-8"><style>body{font:13px "Segoe UI",sans-serif;background:#e9e9ee;color:#1c1c21;margin:0;padding:12px 28px 28px;overflow:hidden}h2{font-size:16px;margin:22px 0 8px}section{display:flex;flex-wrap:wrap;gap:14px 24px;align-items:flex-end}figure{margin:0}img{display:block}figcaption{margin-top:4px;color:#3a3a42}</style>${html}`);
  await w.loadFile(tmp);
  const altura = await w.webContents.executeJavaScript("Math.ceil(document.documentElement.getBoundingClientRect().height)");
  w.setContentSize(980, altura);
  await esperar(1500);
  fs.writeFileSync(process.env.RELOGIO_TESTE, (await w.webContents.capturePage()).toPNG());
  console.log("ok", altura);
  app.exit(0);
};
