const test = require("node:test");
const assert = require("node:assert/strict");
const { anotar, comMotivos } = require("../../src/motivos");

test("U23 anotar ordena, troca o que está a 2 min e tira com motivo nulo", () => {
  const um = anotar([], 720, "almoco");
  assert.deepEqual(um, [{ h: 720, motivo: "almoco" }]);
  const dois = anotar(um, 600, "volto");
  assert.deepEqual(dois, [{ h: 600, motivo: "volto" }, { h: 720, motivo: "almoco" }]);
  assert.deepEqual(um, [{ h: 720, motivo: "almoco" }], "a lista antiga não muda");
  const trocado = anotar(dois, 722, "fim");
  assert.deepEqual(trocado, [{ h: 600, motivo: "volto" }, { h: 722, motivo: "fim" }]);
  assert.deepEqual(anotar(trocado, 720, null), [{ h: 600, motivo: "volto" }]);
});
test("U23 o motivo acha a saída mesmo com 6 min de diferença", () => {
  const p = (entrada, saida) => ({ tipo: "TRABALHANDO", entrada, saida });
  const dia = { data: "2026-12-29", pontos: [p(480, 720), p(780, 1020)] };
  assert.deepEqual(comMotivos(dia, [{ h: 726, motivo: "almoco" }]),
    { data: "2026-12-29", pontos: [{ ...p(480, 720), motivo: "almoco" }, p(780, 1020)] });
  assert.deepEqual(dia.pontos[0], p(480, 720), "o dia original não muda");
  assert.equal(comMotivos(undefined, [{ h: 726, motivo: "almoco" }]), undefined);
});
test("U23b o motivo vai só para a saída mais próxima", () => {
  const p = (entrada, saida) => ({ tipo: "TRABALHANDO", entrada, saida });
  const dia = { pontos: [p(480, 720), p(724, 729)] };
  const quem = (h) => comMotivos(dia, [{ h, motivo: "volto" }]).pontos.map((x) => x.motivo ?? null);
  assert.deepEqual(quem(727), [null, "volto"]);
  assert.deepEqual(quem(722), ["volto", null]);
});
test("U23b abono nunca recebe motivo", () => {
  const abono = { tipo: "ABONO", entrada: 480, saida: 720 };
  const p = (entrada, saida) => ({ tipo: "TRABALHANDO", entrada, saida });
  const lista = [{ h: 720, motivo: "almoco" }];
  assert.deepEqual(comMotivos({ pontos: [abono, p(780, 1020)] }, lista), { pontos: [abono, p(780, 1020)] });
  assert.deepEqual(comMotivos({ pontos: [abono, p(721, 726)] }, lista), { pontos: [abono, { ...p(721, 726), motivo: "almoco" }] });
});
test("U23b anotar a 3 min troca, a 4 min acrescenta", () => {
  const um = [{ h: 600, motivo: "volto" }];
  assert.deepEqual(anotar(um, 603, "fim"), [{ h: 603, motivo: "fim" }]);
  assert.deepEqual(anotar(um, 604, "fim"), [{ h: 600, motivo: "volto" }, { h: 604, motivo: "fim" }]);
});
test("U50 o motivo não gruda numa saída de horas antes", () => {
  const d = { pontos: [{ tipo: "TRABALHANDO", entrada: 480, saida: 720 }, { tipo: "TRABALHANDO", entrada: 780, saida: null }] };
  for (const h of [780, 840, 900]) assert.equal(comMotivos(d, [{ h, motivo: "volto" }]).pontos[0].motivo, undefined, `motivo ${h}`);
});
test("U51 tirar o motivo vale para a saída em que ele aparece", () => {
  assert.deepEqual(anotar([{ h: 725, motivo: "volto" }], 720, null), []);
});
