// Atalhos dos cenários: um teste por cenário, com a instância fechada no fim.
const test = require("node:test");
const assert = require("node:assert/strict");
const { simular } = require("./simulador");

function cenario(nome, opcoes, corpo) {
  test(nome, { timeout: 20000 }, async (t) => {
    const s = await simular(typeof opcoes === "function" ? opcoes() : opcoes);
    t.after(s.fim);
    await corpo(s);
    assert.deepEqual(s.erros, [], "erro solto no main.js");
  });
}

// Clica no emoji e, se o relógio perguntar que saída é, responde.
async function ponto(s, motivo) {
  await s.emoji();
  if (!motivo) return;
  assert.ok(ids(s).includes(motivo), `botão "${motivo}" fora do balão "${s.balao().titulo}": [${ids(s)}]`);
  await s.escolher(motivo);
}

// Horas que o balão mostra hoje, na ordem.
async function naTela(s) {
  await s.ver();
  return s.balao().linhas.filter((l) => l.texto.includes("→")).flatMap((l) => l.texto.match(/\d\d:\d\d/g));
}

const naSolides = (s, data = "2026-12-29") => (s.solides.dias[data] || []).flatMap(([e, x]) => [e, x]).filter(Boolean);
const guardados = (s) => Object.values(s.arquivo("pontos-locais.json") || {}).flat();
const motivos = (s, data = "2026-12-29") => s.arquivo("motivos.json")?.[data] || [];
const ids = (s) => s.balao().botoes.map((b) => b.id);
// A Sólides registra o clique sem responder direito.
const incerto = async (o) => {
  o.aoClicar();
  return { tipo: "incerto", msg: "A Sólides não respondeu a tempo.", clicou: true };
};

const titulos = (s, desde) => s.baloes.slice(desde).map((b) => b.titulo);

module.exports = { cenario, ponto, naTela, naSolides, guardados, motivos, ids, incerto, titulos };
