const test = require("node:test");
const assert = require("node:assert/strict");
const { calcularDia } = require("../../src/calculo");
const { faseDoDia, avisoCruzado } = require("../../src/fases");
const { paraMin: m } = require("../../src/ler-pagina");
const fase = (faixas, hora, destaque) => {
  const d = { previsto: 480, pontos: faixas.map((f) => ({ tipo: "TRABALHANDO", entrada: m(f.split("-")[0]), saida: m(f.split("-")[1]) })) };
  return faseDoDia(calcularDia(d, m(hora)), m(hora), destaque);
};
const nota = (f, h) => Number(fase(f, h).nota.toFixed(2));

test("manhã: verde ao chegar, vermelho na metade da jornada", () => {
  assert.deepEqual(["08:00", "10:00", "12:00", "13:00", "14:00", "14:30"].map((h) => nota(["08:00-"], h)), [1, 0.5, 0, 0, 0, 0]);
});
test("almoço: verde até vermelho em 1h, contando a volta", () => {
  assert.deepEqual(["12:00", "12:30", "13:00", "13:10"].map((h) => nota(["08:00-12:00"], h)), [1, 0.5, 0, 0]);
  const f = fase(["08:00-12:00"], "12:20");
  assert.deepEqual([f.rotulo, f.valor], ["Voltar às 13:00", -40]);
});
test("tarde: vermelho até verde na saída, e piora com extra", () => {
  assert.deepEqual(["13:00", "15:00", "17:00", "17:15", "17:30", "18:00"].map((h) => nota(["08:00-12:00", "13:00-"], h)), [0, 0.5, 1, 0.5, 0, 0]);
});
test("perto das 14h mostra o limite do almoço", () => {
  assert.equal(fase(["08:00-"], "13:56").rotulo, "Almoçar até 14:00");
  assert.equal(fase(["08:00-"], "14:01", true).rotulo, "Limite do almoço 14:00");
  assert.equal(fase(["08:00-"], "14:01").rotulo, "Sair às 17:00");
});
test("avisos disparam uma vez, e o mais urgente vence", () => {
  assert.deepEqual([[5.01, 5], [5, 4.9], [3.01, 2.99], [1.01, 1], [0.01, -0.01], [10, -2], [null, 4], [-1, -2]].map(([a, b]) => avisoCruzado(a, b)), [5, null, 3, 1, 0, 0, null, null]);
});
test("cada fase tem seu alvo", () => {
  assert.deepEqual([fase(["08:00-"], "09:00"), fase(["08:00-12:00"], "12:10"), fase(["08:00-12:00", "13:00-"], "14:00"), fase(["08:00-12:00", "13:00-17:00"], "17:10")].map((f) => [f.chave, f.alvo]),
    [["manha", 840], ["almoco", 780], ["saida", 1020], ["fim", null]]);
});
const comMotivo = (previsto, ...faixas) => ({ previsto, pontos: faixas.map((f) => {
  const [horas, motivo] = f.split(" ");
  const [e, s] = horas.split("-");
  return { tipo: "TRABALHANDO", entrada: m(e), saida: m(s), ...(motivo && { motivo }) };
}) });
const em = (d, h) => faseDoDia(calcularDia(d, m(h)), m(h));

test("U34 pausa: mostra desde quando está fora, sem alvo nem sinal; na folga também", () => {
  const esperado = { chave: "pausa", alvo: null, nota: 0.5, rotulo: "Fora desde 15:00", valor: 30, semSinal: true };
  assert.deepEqual(em(comMotivo(480, "08:00-12:00", "13:00-15:00 volto"), "15:30"), esperado);
  assert.deepEqual(em(comMotivo(0, "08:00-15:00 volto"), "15:30"), esperado);
});
test("U35 pausa antes do almoço não apaga o limite do almoço", () => {
  const f = em(comMotivo(480, "08:00-09:00 volto", "10:30-"), "11:00");
  assert.deepEqual([f.chave, f.alvo], ["manha", 840]);
});
test("U42b no almoço depois do médico, volta uma hora depois de sair", () => {
  const f = em(comMotivo(480, "08:00-09:00 volto", "10:30-12:00"), "12:20");
  assert.deepEqual([f.chave, f.rotulo, f.alvo, f.valor], ["almoco", "Voltar às 13:00", 780, -40]);
});
