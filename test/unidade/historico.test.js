const test = require("node:test");
const assert = require("node:assert/strict");
const { mudouAPagina } = require("../../src/historico");
const p = (entrada, saida) => ({ tipo: "TRABALHANDO", entrada, saida });
const dia = (data, previsto, ...pontos) => ({ data, previsto, pontos });
const antigos = [dia("2026-12-28", 480, p(480, 720), p(780, 1020)), dia("2026-12-29", 480, p(480, null))];

test("U37 sumiram todos os pontos: a página mudou", () => {
  assert.equal(mudouAPagina(antigos, [dia("2026-12-28", 480), dia("2026-12-29", 480)]), true);
});
test("U37 todos os previstos vieram zerados: a página mudou", () => {
  assert.equal(mudouAPagina(antigos, antigos.map((d) => ({ ...d, previsto: 0 }))), true);
});
test("U37 mês novo, sem dia em comum, não é mudança", () => {
  assert.equal(mudouAPagina(antigos, [dia("2027-01-04", 0)]), false);
});
test("U37 RH tirou um ponto de um dia: não é mudança", () => {
  assert.equal(mudouAPagina(antigos, [dia("2026-12-28", 480, p(480, 720)), antigos[1]]), false);
});
test("U37b um dia sem pontos, com outro ainda com pontos, não é mudança", () => {
  assert.equal(mudouAPagina(antigos, [dia("2026-12-28", 480), antigos[1]]), false);
});
test("U37b só um previsto zerado não é mudança", () => {
  assert.equal(mudouAPagina(antigos, [{ ...antigos[0], previsto: 0 }, antigos[1]]), false);
});
test("U37c RH apagou o único ponto que havia: não é mudança", () => {
  assert.equal(mudouAPagina([dia("2026-12-29", 480, p(480, null))], [dia("2026-12-29", 480)]), false);
});
