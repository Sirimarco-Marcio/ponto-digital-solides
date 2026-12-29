const test = require("node:test");
const assert = require("node:assert/strict");
const { calcularDia, hhmm } = require("../../src/calculo");
const { paraMin: m } = require("../../src/ler-pagina");

const dia = (previsto, ...faixas) => ({
  previsto: m(previsto) ?? 0,
  pontos: faixas.map((f) => {
    const [e, s] = f.split("-");
    return { tipo: "TRABALHANDO", entrada: m(e), saida: m(s) };
  }),
});
const saida = (d, agora) => {
  const r = calcularDia(d, m(agora));
  return [r.estado, r.saida == null ? null : hhmm(r.saida)];
};

test("U33 só a entrada: jornada + 1h de almoço", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-"), "09:00"), ["trabalhando", "17:00"]));
test("U33 dia 28/12 real: almoço de 1h02", () =>
  assert.deepEqual(saida(dia("08:00", "08:02-13:38", "14:40-"), "15:00"), ["trabalhando", "17:04"]));
test("U33 almoço curto conta como 1h", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00", "12:40-"), "13:00"), ["trabalhando", "17:00"]));
test("U33 almoço longo vale o tempo real", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00", "13:30-"), "14:00"), ["trabalhando", "17:30"]));
test("U33 no almoço, supõe volta com 1h", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00"), "12:20"), ["almoco", "17:00"]));
test("U33 almoço passou de 1h: a saída anda junto", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00"), "13:15"), ["almoco", "17:15"]));
test("U33 abono entra na conta", () =>
  assert.deepEqual(saida(dia("08:48", "08:00-09:10", "09:10-13:27", "14:31-"), "15:00"), ["trabalhando", "17:52"]));
test("U33 jornada de 8h48", () =>
  assert.deepEqual(saida(dia("08:48", "08:00-"), "09:00"), ["trabalhando", "17:48"]));
test("U33 depois da hora vira extra", () =>
  assert.equal(calcularDia(dia("08:00", "08:00-12:00", "13:00-"), m("17:20")).saldo, 20));
test("U33 foi embora devendo", () => {
  const r = calcularDia(dia("08:00", "08:20-12:53", "13:54-17:15"), m("18:00"));
  assert.deepEqual([r.estado, r.saldo], ["fora", -6]);
});
test("U33 sem ponto e fim de semana", () => {
  assert.equal(calcularDia(dia("08:00"), m("07:30")).estado, "sem-entrada");
  assert.equal(calcularDia(dia(""), m("10:00")).estado, "sem-jornada");
  assert.equal(calcularDia(undefined, m("10:00")).estado, "sem-jornada");
});
test("U33 emoji segue a ordem dos quatro pontos", () => {
  const { proximoPonto } = require("../../src/calculo");
  const prox = (d, h) => proximoPonto(calcularDia(d, m(h)), m(h));
  assert.equal(prox(dia("08:00"), "07:50"), "chegar");
  assert.equal(prox(dia("08:00", "08:00-"), "10:00"), "almocar");
  assert.equal(prox(dia("08:00", "08:00-12:00"), "12:30"), "voltar");
  assert.equal(prox(dia("08:00", "08:00-12:00", "13:00-"), "14:00"), "casa");
  assert.equal(prox(dia("08:00", "08:00-12:00", "13:00-17:00"), "17:05"), "fim");
});
test("U33 com 4 pontos o dia fecha, mesmo devendo e com almoço curto", () => {
  const { proximoPonto } = require("../../src/calculo");
  const r = calcularDia(dia("08:00", "08:00-12:00", "12:40-15:00"), m("15:05"));
  assert.deepEqual([r.completo, r.estado, proximoPonto(r, m("15:05"))], [true, "fora", "fim"]);
  assert.equal(calcularDia(dia("08:00", "08:00-12:00", "13:00-"), m("15:05")).completo, false);
});
test("U33 abono não conta como ponto batido", () => {
  const d = dia("08:48", "08:00-09:10", "09:10-13:27");
  d.pontos[0].tipo = "ABONO";
  assert.equal(calcularDia(d, m("13:40")).completo, false);
});

const { proximoPonto, opcoesDeSaida } = require("../../src/calculo");
const { PADRAO } = require("../../src/config");
// "13:00-15:00 volto": o motivo fica no ponto que tem a saída.
const comMotivo = (previsto, ...faixas) => ({
  previsto: m(previsto) ?? 0,
  pontos: faixas.map((f) => {
    const [horas, motivo] = f.split(" ");
    const [e, s] = horas.split("-");
    return { tipo: "TRABALHANDO", entrada: m(e), saida: m(s), ...(motivo && { motivo }) };
  }),
});
const conta = (d, h, cfg) => calcularDia(d, m(h), cfg);
const prox = (d, h) => proximoPonto(conta(d, h), m(h));

test("U24 médico depois do almoço: pausa, e na volta a saída anda", () => {
  const faixas = ["08:00-12:00", "13:00-15:00 volto"];
  const fora = comMotivo("08:00", ...faixas);
  const r = conta(fora, "15:30");
  assert.deepEqual([r.estado, prox(fora, "15:30"), r.completo], ["pausa", "voltar", false]);
  assert.equal(conta(comMotivo("08:00", ...faixas, "16:30-"), "17:00").saida, m("18:30"));
});
test("U25 médico antes do almoço não conta como almoço", () => {
  const d = comMotivo("08:00", "08:00-09:00 volto", "10:30-");
  const r = conta(d, "11:00");
  assert.deepEqual([r.almocou, prox(d, "11:00"), r.saida], [false, "almocar", m("18:30")]);
});
test("U26 café e almoço sem motivo: o maior é o almoço", () => {
  const r = conta(comMotivo("08:00", "08:00-10:00", "10:15-12:00", "13:00-"), "14:00");
  assert.deepEqual([r.almocou, r.almocado, r.almocoDe, r.saida], [true, 60, m("12:00"), m("17:15")]);
});
test("U27 café de 15 min não é almoço", () => {
  const d = comMotivo("08:00", "08:00-10:00", "10:15-");
  const r = conta(d, "11:00");
  assert.deepEqual([r.almocou, r.almocado, r.almocoDe, prox(d, "11:00")], [false, 0, null, "almocar"]);
});
test("U28 o intervalo marcado como almoço vale mais que o maior", () => {
  const r = conta(comMotivo("08:00", "08:00-10:00 almoco", "10:30-12:00", "13:30-"), "14:00");
  assert.deepEqual([r.almocado, r.almocoDe, r.almocoMarcado, r.saida], [30, m("10:00"), true, m("18:30")]);
});
test("U29 almoço curto e saída sem motivo fecham o dia", () => {
  const d = comMotivo("08:00", "08:00-12:00", "12:40-15:00");
  const r = conta(d, "15:05");
  assert.deepEqual([r.estado, prox(d, "15:05"), r.completo], ["fora", "fim", true]);
});
test("U30 fim do dia sem almoço fecha o dia", () => {
  const d = comMotivo("08:00", "08:00-11:00 fim");
  const r = conta(d, "11:10");
  assert.deepEqual([r.estado, r.completo, prox(d, "11:10")], ["fora", true, "fim"]);
});
test("U31 folga: trabalhando, em pausa ou fora, sem hora de sair", () => {
  const ver = (faixa) => {
    const r = conta(comMotivo("", faixa), "12:00");
    return [r.estado, r.saida];
  };
  assert.deepEqual([ver("08:00-"), ver("08:00-11:00 volto"), ver("08:00-11:00")], [["trabalhando", null], ["pausa", null], ["fora", null]]);
});
test("U32 opções de saída conforme a hora, o almoço marcado e quem não almoça", () => {
  const opcoes = (d, h, cfg) => opcoesDeSaida(conta(d, h, cfg), m(h));
  assert.deepEqual(opcoes(comMotivo("08:00", "08:00-"), "10:00"), ["almoco", "volto", "fim"]);
  assert.deepEqual(opcoes(comMotivo("08:00", "08:00-12:00", "13:00-"), "14:00"), ["fim", "volto", "almoco"]);
  assert.deepEqual(opcoes(comMotivo("08:00", "08:00-12:00 almoco", "13:00-"), "14:00"), ["fim", "volto"]);
  assert.deepEqual(opcoes(comMotivo("08:00", "08:00-"), "10:00", { ...PADRAO, almoco: 0 }), ["fim", "volto"]);
});
test("U26b entre dois intervalos longos sem motivo, o almoço é o maior", () => {
  const r = conta(comMotivo("08:00", "08:00-10:00", "10:35-13:00", "14:00-"), "15:00");
  assert.deepEqual([r.almocado, r.almocoDe, r.saida], [60, m("13:00"), m("17:35")]);
});
test("U27b 29 min não é almoço; 30 min é", () => {
  const ver = (volta) => {
    const r = conta(comMotivo("08:00", "08:00-10:00", `${volta}-`), "11:00");
    return [r.almocou, r.almocado];
  };
  assert.deepEqual([ver("10:29"), ver("10:30")], [[false, 0], [true, 30]]);
});
test("U42 médico antes do almoço não desconta do almoço", () => {
  const r = conta(comMotivo("08:00", "08:00-09:00 volto", "10:30-12:00"), "12:20");
  assert.deepEqual([r.estado, r.saida], ["almoco", m("18:30")]);
});
test("U43 na pausa a saída soma o que falta e o almoço que falta", () => {
  const ver = (h, ...faixas) => {
    const r = conta(comMotivo("08:00", ...faixas), h);
    return [r.estado, r.saida];
  };
  assert.deepEqual(ver("10:00", "08:00-09:00 volto"), ["pausa", m("18:00")]);
  assert.deepEqual(ver("15:30", "08:00-12:00", "13:00-15:00 volto"), ["pausa", m("17:30")]);
});
test("U44 saída marcada como almoço vale, mesmo depois de outro intervalo longo", () => {
  const r = conta(comMotivo("08:00", "08:00-10:00", "10:40-12:00 almoco"), "12:20");
  assert.deepEqual([r.estado, r.saida], ["almoco", m("17:40")]);
});
test("U45 jornada cumprida sem intervalo fecha o dia", () => {
  const r = conta(comMotivo("08:00", "08:00-16:00"), "16:05");
  assert.deepEqual([r.estado, r.completo], ["fora", true]);
});
test("U52 voltou depois de cumprir a jornada: a hora de sair não é antes da volta", () => {
  const pontos = [[480, 720], [780, 1080], [1140, null]].map(([entrada, saida]) => ({ tipo: "TRABALHANDO", entrada, saida }));
  assert.equal(calcularDia({ previsto: 480, pontos }, 1141).saida, 1140);
});
