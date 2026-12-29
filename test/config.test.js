const test = require("node:test");
const assert = require("node:assert/strict");
const { PADRAO, erroNaConfig, completar } = require("../src/config");
const { calcularDia, proximoPonto } = require("../src/calculo");
const { faseDoDia } = require("../src/fases");
const p = (entrada, saida = null) => ({ tipo: "TRABALHANDO", entrada, saida });
const dia = (...pontos) => ({ previsto: 480, pontos });
const cfg = (c) => ({ ...PADRAO, ...c });

test("de manhã conta só o trabalho: 8h, sem o almoço", () => {
  const f = faseDoDia(calcularDia(dia(p(480)), 480), 480);
  assert.deepEqual([f.valor, f.rotulo], [-480, "Sair às 17:00"]);
  const tarde = faseDoDia(calcularDia(dia(p(480, 720), p(780)), 780), 780);
  assert.equal(tarde.valor, -240);
});
test("jornada e almoço configurados mudam a saída", () => {
  const c = cfg({ seguirSolides: false, jornada: 360, almoco: 30 });
  assert.equal(calcularDia(dia(p(480)), 500, c).saida, 480 + 360 + 30);
  assert.equal(calcularDia(dia(p(480)), 500, cfg({ jornada: 360 })).saida, 1020, "seguindo a Sólides, vale o previsto dela");
  assert.equal(calcularDia({ previsto: 0, pontos: [] }, 500, c).estado, "sem-jornada", "folga continua folga");
});
test("sem almoço: dois pontos fecham o dia", () => {
  const c = cfg({ almoco: 0 });
  const r = calcularDia(dia(p(480)), 600, c);
  assert.deepEqual([r.saida, proximoPonto(r, 600), faseDoDia(r, 600, false, c).chave], [960, "casa", "saida"]);
  assert.equal(calcularDia(dia(p(480, 960)), 961, c).completo, true);
});
test("limite do almoço configurado", () => {
  const c = cfg({ limiteAlmoco: 780 });
  assert.equal(faseDoDia(calcularDia(dia(p(480)), 776, c), 776, false, c).rotulo, "Almoçar até 13:00");
});
test("config antiga ou estragada cai no padrão; inválida é recusada", () => {
  assert.deepEqual(completar({ lateral: true }), PADRAO);
  assert.deepEqual(completar({ jornada: "x" }), PADRAO);
  assert.equal(completar({ almoco: 90 }).almoco, 90);
  assert.equal(erroNaConfig(PADRAO), null);
  for (const c of [{ jornada: 0 }, { almoco: -1 }, { avisos: [NaN] }, { recolher: 1 }, { limiteAlmoco: -1 }]) assert.ok(erroNaConfig(cfg(c)));
});
