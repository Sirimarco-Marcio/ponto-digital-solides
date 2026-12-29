const test = require("node:test");
const assert = require("node:assert/strict");
const { calcularDia, hhmm } = require("../src/calculo");
const { paraMin: m } = require("../src/ler-pagina");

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

test("só a entrada: jornada + 1h de almoço", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-"), "09:00"), ["trabalhando", "17:00"]));
test("dia 28/12 real: almoço de 1h02", () =>
  assert.deepEqual(saida(dia("08:00", "08:02-13:38", "14:40-"), "15:00"), ["trabalhando", "17:04"]));
test("almoço curto conta como 1h", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00", "12:40-"), "13:00"), ["trabalhando", "17:00"]));
test("almoço longo vale o tempo real", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00", "13:30-"), "14:00"), ["trabalhando", "17:30"]));
test("no almoço, supõe volta com 1h", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00"), "12:20"), ["almoco", "17:00"]));
test("almoço passou de 1h: a saída anda junto", () =>
  assert.deepEqual(saida(dia("08:00", "08:00-12:00"), "13:15"), ["almoco", "17:15"]));
test("abono entra na conta", () =>
  assert.deepEqual(saida(dia("08:48", "08:00-09:10", "09:10-13:27", "14:31-"), "15:00"), ["trabalhando", "17:52"]));
test("jornada de 8h48", () =>
  assert.deepEqual(saida(dia("08:48", "08:00-"), "09:00"), ["trabalhando", "17:48"]));
test("depois da hora vira extra", () =>
  assert.equal(calcularDia(dia("08:00", "08:00-12:00", "13:00-"), m("17:20")).saldo, 20));
test("foi embora devendo", () => {
  const r = calcularDia(dia("08:00", "08:20-12:53", "13:54-17:15"), m("18:00"));
  assert.deepEqual([r.estado, r.saldo], ["fora", -6]);
});
test("sem ponto e fim de semana", () => {
  assert.equal(calcularDia(dia("08:00"), m("07:30")).estado, "sem-entrada");
  assert.equal(calcularDia(dia(""), m("10:00")).estado, "sem-jornada");
  assert.equal(calcularDia(undefined, m("10:00")).estado, "sem-jornada");
});
test("emoji segue a ordem dos quatro pontos", () => {
  const { proximoPonto } = require("../src/calculo");
  const prox = (d, h) => proximoPonto(calcularDia(d, m(h)), m(h));
  assert.equal(prox(dia("08:00"), "07:50"), "chegar");
  assert.equal(prox(dia("08:00", "08:00-"), "10:00"), "almocar");
  assert.equal(prox(dia("08:00", "08:00-12:00"), "12:30"), "voltar");
  assert.equal(prox(dia("08:00", "08:00-12:00", "13:00-"), "14:00"), "casa");
  assert.equal(prox(dia("08:00", "08:00-12:00", "13:00-17:00"), "17:05"), "fim");
});
test("com 4 pontos o dia fecha, mesmo devendo e com almoço curto", () => {
  const { proximoPonto } = require("../src/calculo");
  const r = calcularDia(dia("08:00", "08:00-12:00", "12:40-15:00"), m("15:05"));
  assert.deepEqual([r.completo, r.estado, proximoPonto(r, m("15:05"))], [true, "fora", "fim"]);
  assert.equal(calcularDia(dia("08:00", "08:00-12:00", "13:00-"), m("15:05")).completo, false);
});
test("abono não conta como ponto batido", () => {
  const d = dia("08:48", "08:00-09:10", "09:10-13:27");
  d.pontos[0].tipo = "ABONO";
  assert.equal(calcularDia(d, m("13:40")).completo, false);
});
