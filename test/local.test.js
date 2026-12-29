const test = require("node:test");
const assert = require("node:assert/strict");
const { pendentes, limpar, comLocais } = require("../src/local");
const p = (entrada, saida = null, tipo = "TRABALHANDO") => ({ tipo, entrada, saida });
const dia = (data, ...pontos) => ({ data, marca: "", previsto: 480, saldo: -480, pontos });
const SEG = "2026-12-28", TER = "2026-12-29";
const pares = (dias, data = TER) => dias.find((d) => d.data === data).pontos.map((x) => [x.entrada, x.saida]);

test("ponto local completa o que a Sólides ainda não mostra", () => {
  assert.deepEqual(pares(comLocais([dia(TER, p(481, 759))], { [TER]: [820] }, 480)), [[481, 759], [820, null]]);
  assert.deepEqual(pares(comLocais([dia(TER, p(481))], { [TER]: [759, 820] }, 480)), [[481, 759], [820, null]]);
});
test("o mesmo ponto não conta duas vezes", () => {
  const online = [dia(TER, p(481, 759))];
  assert.equal(comLocais(online, { [TER]: [482, 760] }, 480)[0], online[0]);
  assert.deepEqual(pendentes(dia(TER, p(481)), [481, 483]), [483], "um ponto online confirma um só");
});
test("abono continua no lugar", () => {
  assert.deepEqual(comLocais([dia(TER, p(480, 550, "ABONO"), p(550))], { [TER]: [720] }, 480)[0].pontos.map((x) => [x.tipo, x.entrada, x.saida]),
    [["ABONO", 480, 550], ["TRABALHANDO", 550, 720]]);
});
test("histórico fora do ar desde cedo: cria o dia com a última jornada", () => {
  const [, hoje] = comLocais([{ ...dia(SEG, p(480, 960)), previsto: 528 }], { [TER]: [480] }, 480);
  assert.deepEqual([hoje.previsto, hoje.saldo, hoje.pontos.length], [528, null, 1]);
  assert.equal(comLocais([], { [TER]: [480, 960] }, 480)[0].saldo, 0);
  assert.equal(comLocais([], { "2026-12-26": [480] }, 480)[0].previsto, 0, "sábado");
});
test("leitura boa limpa o que apareceu; dia passado segue a Sólides", () => {
  const locais = { [SEG]: [480, 990], [TER]: [481, 820] };
  assert.deepEqual(limpar(locais, [dia(SEG, p(480)), dia(TER, p(481, 759))], TER), { [TER]: [820] });
  assert.deepEqual(limpar(locais, [], TER), locais, "dia que não veio na página fica guardado");
});
