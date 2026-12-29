const test = require("node:test");
const assert = require("node:assert/strict");
const { medirDesvio, aposSalto, avisoDoRelogio } = require("../../src/relogio-certo");
const PC = Date.parse("2026-12-29T12:00:00Z");
const cabecalho = (atraso) => new Date(PC - atraso).toUTCString();
const medir = (c) => medirDesvio(c, PC - 500, PC + 500);

test("U10 servidor 5 min atrás do PC é medido; 1 min, cabeçalho ausente e lixo não", () => {
  assert.equal(medir(cabecalho(300000)), -300000);
  assert.equal(medir(cabecalho(60000)), 0);
  for (const c of [null, undefined, "", "lixo"]) assert.equal(medir(c), 0, String(c));
});
test("U11 salto do relógio: PC acertado zera; suspensão de 8 h mantém; sem desvio fica zero", () => {
  assert.equal(aposSalto(-300000, -290000), 0);
  assert.equal(aposSalto(-300000, 8 * 3600000), -300000);
  assert.equal(aposSalto(0, 8 * 3600000), 0);
});
test("U12 aviso diz se o computador está adiantado ou atrasado", () => {
  assert.equal(avisoDoRelogio(-300000), "O relógio deste computador está 5 min adiantado. Uso a hora da Sólides.");
  assert.equal(avisoDoRelogio(420000), "O relógio deste computador está 7 min atrasado. Uso a hora da Sólides.");
  assert.equal(avisoDoRelogio(0), "");
});
test("U10b o mínimo é 2 min; PC atrasado dá desvio positivo", () => {
  assert.equal(medir(cabecalho(119000)), 0);
  assert.equal(medir(cabecalho(121000)), -121000);
  assert.equal(medir(cabecalho(-300000)), 300000);
});
test("U11b só zera a menos de 30 s do desvio, e no mesmo sentido", () => {
  const apos = (salto) => aposSalto(-300000, salto);
  assert.deepEqual([-271000, -329000, -269000, -331000, 300000].map(apos), [0, 0, -300000, -300000, -300000]);
  assert.equal(aposSalto(300000, -300000), 300000);
});
test("U12b os minutos são arredondados", () => {
  assert.equal(avisoDoRelogio(-280000), "O relógio deste computador está 5 min adiantado. Uso a hora da Sólides.");
});
