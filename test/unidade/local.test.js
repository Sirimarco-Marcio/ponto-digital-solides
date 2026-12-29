const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizar, pendentes, limpar, comLocais } = require("../../src/local");
const p = (entrada, saida = null, tipo = "TRABALHANDO") => ({ tipo, entrada, saida });
const dia = (data, ...pontos) => ({ data, marca: "", previsto: 480, saldo: -480, pontos });
const SEG = "2026-12-28", TER = "2026-12-29";
const pares = (dias, data = TER) => dias.find((d) => d.data === data).pontos.map((x) => [x.entrada, x.saida]);
const certo = (h, viu = null) => ({ h, viu });
const incerto = (h, viu = null) => ({ h, viu, incerto: "A Sólides não respondeu a tempo." });
// Pendente = continua na lista e aparece no dia.
const aindaPendente = (online, ponto, noDia) => {
  assert.deepEqual(pendentes(online[0], [ponto]), [ponto]);
  assert.deepEqual(pares(comLocais(online, { [TER]: [ponto] }, 480)), noDia);
};

test("U13 PC 6 min adiantado: chegada, almoço e volta não contam em dobro", () => {
  const online = [dia(TER, p(480, 720), p(780))];
  const locais = [certo(486, []), certo(726, [480]), certo(786, [480, 720])];
  assert.deepEqual(pendentes(online[0], locais), []);
  assert.deepEqual(comLocais(online, { [TER]: locais }, 480), [dia(TER, p(480, 720), p(780))]);
});
test("U14 fuso errado em 60 min: o ponto é o mesmo", () => {
  assert.deepEqual(pendentes(dia(TER, p(480)), [certo(540, [])]), []);
});
test("U15 histórico atrasado, sem hora nova: o ponto continua pendente", () => {
  aindaPendente([dia(TER, p(480))], certo(486, [480]), [[480, 486]]);
});
test("U16 a hora online confirma o certo, e só o incerto fica pendente", () => {
  const meioDia = incerto(720, []);
  assert.deepEqual(pendentes(dia(TER, p(480)), [certo(480, []), meioDia]), [meioDia]);
});
test("U17 ponto batido no celular, 4 h antes, não confirma o daqui", () => {
  aindaPendente([dia(TER, p(480))], certo(720, []), [[480, 720]]);
});
test("U18 RH mudou a hora de um ponto: o daqui continua pendente", () => {
  aindaPendente([dia(TER, p(485))], certo(492, [480]), [[485, 492]]);
});
test("U19 ponto incerto não entra no dia; o certo entra", () => {
  const online = [dia(TER, p(480))];
  assert.deepEqual(comLocais(online, { [TER]: [incerto(720, [480])] }, 480), [dia(TER, p(480))]);
  assert.deepEqual(pares(comLocais(online, { [TER]: [certo(720, [480])] }, 480)), [[480, 720]]);
});
test("U20 de dia passado só o incerto fica; dia que não veio fica como está", () => {
  const locais = { "2026-12-24": [certo(480)], [SEG]: [certo(990), incerto(1020)] };
  assert.deepEqual(limpar(locais, [dia(SEG, p(480))], TER), { "2026-12-24": [certo(480)], [SEG]: [incerto(1020)] });
});
test("U21 lê o formato da 1.2.0", () => {
  assert.deepEqual(normalizar({ [TER]: [480, 720] }), { [TER]: [certo(480), certo(720)] });
  assert.deepEqual(normalizar({ [TER]: [certo(480, []), incerto(720, [480])] }), { [TER]: [certo(480, []), incerto(720, [480])] });
});
test("U21 descarta lixo e datas sem nada, e sempre devolve objeto", () => {
  assert.deepEqual(normalizar({ [TER]: [480, "x", null, {}], [SEG]: [], "2026-12-24": "lixo", "2026-12-23": [null] }), { [TER]: [certo(480)] });
  for (const bruto of [null, undefined, "lixo", 7, []]) assert.deepEqual(normalizar(bruto), {}, JSON.stringify(bruto));
});

test("U22 ponto local completa o que a Sólides ainda não mostra", () => {
  assert.deepEqual(pares(comLocais([dia(TER, p(481, 759))], { [TER]: [certo(820)] }, 480)), [[481, 759], [820, null]]);
  assert.deepEqual(pares(comLocais([dia(TER, p(481))], { [TER]: [certo(759), certo(820)] }, 480)), [[481, 759], [820, null]]);
});
test("U22 o mesmo ponto não conta duas vezes", () => {
  const online = [dia(TER, p(481, 759))];
  assert.equal(comLocais(online, { [TER]: [certo(482), certo(760)] }, 480)[0], online[0]);
  assert.deepEqual(pendentes(dia(TER, p(481)), [certo(481), certo(483)]), [certo(483)], "um ponto online confirma um só");
});
test("U22 abono continua no lugar", () => {
  assert.deepEqual(comLocais([dia(TER, p(480, 550, "ABONO"), p(550))], { [TER]: [certo(720)] }, 480)[0].pontos.map((x) => [x.tipo, x.entrada, x.saida]),
    [["ABONO", 480, 550], ["TRABALHANDO", 550, 720]]);
});
test("U22 histórico fora do ar desde cedo: cria o dia com a última jornada", () => {
  const [, hoje] = comLocais([{ ...dia(SEG, p(480, 960)), previsto: 528 }], { [TER]: [certo(480)] }, 480);
  assert.deepEqual([hoje.previsto, hoje.saldo, hoje.pontos.length], [528, null, 1]);
  assert.equal(comLocais([], { [TER]: [certo(480), certo(960)] }, 480)[0].saldo, 0);
  assert.equal(comLocais([], { "2026-12-26": [certo(480)] }, 480)[0].previsto, 0, "sábado");
});
test("U22 leitura boa limpa o que apareceu; dia passado segue a Sólides", () => {
  const locais = { [SEG]: [certo(480), certo(990)], [TER]: [certo(481), certo(820)] };
  assert.deepEqual(limpar(locais, [dia(SEG, p(480)), dia(TER, p(481, 759))], TER), { [TER]: [certo(820)] });
  assert.deepEqual(limpar(locais, [], TER), locais, "dia que não veio na página fica guardado");
});

test("U14b parecido: até 10 min, ou fuso de horas cheias até 183 min", () => {
  const sobra = (dif) => pendentes(dia(TER, p(480)), [certo(480 + dif, [])]).length;
  assert.deepEqual([40, 10, 11, 183, 240].map((d) => [d, sobra(d)]), [[40, 1], [10, 0], [11, 1], [183, 0], [240, 1]]);
});
test("U16b o certo tem preferência sobre o incerto; incerto sozinho também é confirmado", () => {
  const online = dia(TER, p(480));
  assert.deepEqual(pendentes(online, [incerto(480), certo(481)]), [incerto(480)]);
  assert.deepEqual(pendentes(online, [incerto(480)]), []);
});
test("U20b incerto de ontem que apareceu no histórico some", () => {
  assert.deepEqual(limpar({ [SEG]: [incerto(480)] }, [dia(SEG, p(480))], TER), {});
});
test("U47 a hora que já confirmou um ponto não confirma outro na leitura seguinte", () => {
  const online = [dia(TER, p(480))];
  const depois = limpar({ [TER]: [certo(480, []), incerto(487, [])] }, online, TER);
  assert.deepEqual(depois[TER].map((x) => x.h), [487]);
  assert.deepEqual(limpar(depois, online, TER)[TER].map((x) => x.h), [487], "continua em dúvida");
  assert.deepEqual(limpar(depois, [dia(TER, p(480, 487))], TER), {});
});
test("U48 dúvida só se resolve com a mesma hora: a volta batida 1 h depois não prova a saída", () => {
  const duvida = { [TER]: [incerto(720, [480])] };
  for (const volta of [723.5, 730, 780, 840, 900].map(Math.ceil)) assert.deepEqual(limpar(duvida, [dia(TER, p(480, volta))], TER), duvida, `volta ${volta}`);
  for (const mesma of [717, 720, 723]) assert.deepEqual(limpar(duvida, [dia(TER, p(480, mesma))], TER), {}, `mesma ${mesma}`);
});
test("U49 ponto certo batido sem ver o histórico, com o relógio errado, não conta em dobro", () => {
  assert.deepEqual(limpar({ [TER]: [certo(486, null)] }, [dia(TER, p(480))], TER), {});
});
