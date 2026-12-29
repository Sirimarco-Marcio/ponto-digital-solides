require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario, ponto, naSolides, motivos, ids } = require("../apoio/cenario");

const com = (hora, ...pontos) => () => ({ agora: `2026-12-29T${hora}:00`, solides: { dias: { "2026-12-29": structuredClone(pontos) } } });
const manha = ["08:00", "12:00", "TRABALHANDO"];
const aberto = (h) => [h, "", "TRABALHANDO"];
const fechado = com("16:00", manha, ["13:00", "15:00", "TRABALHANDO"]);

cenario("I17 saída \"volto\" às 15:00 deixa em pausa; às 16:30 bate a volta", com("15:00", manha, aberto("13:00")), async (s) => {
  await s.ler();
  await s.emoji();
  assert.equal(s.balao().titulo, "Que saída é esta?");
  assert.deepEqual(ids(s), ["fim", "volto", "almoco", "cancelar"]);
  assert.equal(s.cliques, 0);
  await s.escolher("volto");
  assert.equal(s.cliques, 1);
  assert.equal(s.estado().estado, "pausa");
  assert.deepEqual(motivos(s), [{ h: 900, motivo: "volto" }]);
  await s.irPara("16:30");
  await s.emoji();
  assert.equal(s.cliques, 2);
  assert.deepEqual(naSolides(s), ["08:00", "12:00", "13:00", "15:00", "16:30"]);
  assert.equal(s.estado().estado, "trabalhando");
});

cenario("I18 fechar a pergunta, cancelar ou deixar passar 30 s não bate", com("15:00", manha, aberto("13:00")), async (s) => {
  await s.ler();
  const desistencias = [
    () => s.fecharBalao(),
    () => s.escolher("cancelar"),
    () => s.passar(31000),
  ];
  for (const desistir of desistencias) {
    await s.emoji();
    assert.equal(s.balao().titulo, "Que saída é esta?");
    await desistir();
    await s.escolher("volto"); // resposta atrasada não vale
    assert.equal(s.cliques, 0);
  }
});

cenario("I19 saiu pelo celular antes de responder: não bate", com("12:00", aberto("08:00")), async (s) => {
  await s.ler();
  s.solides.dias["2026-12-29"] = [["08:00", "11:00", "TRABALHANDO"]];
  await ponto(s, "almoco");
  assert.equal(s.cliques, 0);
  assert.equal(s.balao().titulo, "Ponto não registrado");
  assert.equal(s.balao().aviso, "Os pontos de hoje mudaram. Confira e clique de novo.");
});

cenario("I20 dia fechado faltando jornada: pergunta se voltou e \"voltei\" bate", fechado, async (s) => {
  await s.ler();
  await s.emoji();
  assert.equal(s.balao().titulo, "Voltou a trabalhar?");
  assert.deepEqual(ids(s), ["voltei", "cancelar"]);
  assert.equal(s.cliques, 0);
  await s.escolher("voltei");
  assert.equal(s.cliques, 1);
  assert.equal(s.estado().estado, "trabalhando");
});

cenario("I21 menu \"Última saída foi\" muda o dia fechado para pausa", fechado, async (s) => {
  await s.ler();
  assert.equal(s.estado().estado, "fora");
  const sub = (await s.menu()).find((i) => i.label === "Última saída foi");
  assert.ok(sub, "menu sem \"Última saída foi\"");
  assert.deepEqual(sub.submenu.map((i) => i.label), ["Almoço", "Saí e volto hoje", "Fim do dia"]);
  const item = sub.submenu[1];
  item.click({ ...item, checked: true });
  await s.passar(1100);
  assert.equal(s.estado().estado, "pausa");
  assert.deepEqual(motivos(s), [{ h: 900, motivo: "volto" }]);
});

cenario("I22 abono da tarde não conta como ponto recente", com("12:00", aberto("08:00"), ["12:02", "17:00", "ABONO"]), async (s) => {
  await s.ler();
  await ponto(s, "almoco");
  assert.equal(s.cliques, 1);
});

cenario("I41 almoço 0 na configuração: \"Última saída foi\" sem \"Almoço\"", () => ({
  ...com("16:00", ["08:00", "15:00", "TRABALHANDO"])(), config: { almoco: 0 },
}), async (s) => {
  await s.ler();
  const sub = (await s.menu()).find((i) => i.label === "Última saída foi");
  assert.deepEqual(sub.submenu.map((i) => i.label), ["Saí e volto hoje", "Fim do dia"]);
});
