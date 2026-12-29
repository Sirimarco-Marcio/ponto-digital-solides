const test = require("node:test");
const assert = require("node:assert/strict");
const { maisNova, ultimaVersao } = require("../src/atualizacao");

test("compara versões por número, não por texto", () => {
  const casos = [["v1.0.1", "1.0.0", true], ["1.10.0", "1.9.9", true], ["2.0.0", "1.9.9", true], ["1.0.0", "1.0.0", false], ["1.0.9", "1.1.0", false], ["teste", "1.0.0", false], [undefined, "1.0.0", false]];
  for (const [nova, atual, esperado] of casos) assert.equal(maisNova(nova, atual), esperado, `${nova} x ${atual}`);
});
test("lê a última tag e recusa resposta estranha", async () => {
  const buscar = (ok, tag_name) => async () => ({ ok, status: 403, json: async () => ({ tag_name }) });
  assert.equal(await ultimaVersao(buscar(true, "v1.2.3")), "1.2.3");
  await assert.rejects(ultimaVersao(buscar(false)), /403/);
  await assert.rejects(ultimaVersao(buscar(true, "<b>")), /padrão/);
});
