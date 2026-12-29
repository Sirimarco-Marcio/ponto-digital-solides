const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { maisNova, ultimaVersao, ARQUIVO } = require("../src/atualizacao");
const { baixar } = require("../src/instalar");

test("compara versões por número, não por texto", () => {
  const casos = [["v1.0.1", "1.0.0", true], ["1.10.0", "1.9.9", true], ["2.0.0", "1.9.9", true], ["1.0.0", "1.0.0", false], ["1.0.9", "1.1.0", false], ["teste", "1.0.0", false], [undefined, "1.0.0", false]];
  for (const [nova, atual, esperado] of casos) assert.equal(maisNova(nova, atual), esperado, `${nova} x ${atual}`);
});
test("lê a última tag e recusa resposta estranha", async () => {
  const buscar = (ok, tag_name) => async () => ({ ok, status: 403, json: async () => ({ tag_name, assets: [{ name: ARQUIVO, digest: "sha256:abc" }] }) });
  assert.deepEqual(await ultimaVersao(buscar(true, "v1.2.3")), { versao: "1.2.3", sha256: "abc" });
  await assert.rejects(ultimaVersao(buscar(false)), /403/);
  await assert.rejects(ultimaVersao(buscar(true, "<b>")), /padrão/);
});
test("só aceita o download se o conteúdo conferir", async () => {
  const pasta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "relogio-")), "baixados");
  const sha256 = createHash("sha256").update("conteudo").digest("hex");
  const buscar = (texto, status = 200) => async () => new Response(texto, { status });
  assert.equal(fs.readFileSync(await baixar({ versao: "1.2.3", sha256 }, pasta, buscar("conteudo")), "utf8"), "conteudo");
  await assert.rejects(baixar({ versao: "1.2.3", sha256 }, pasta, buscar("trocado")), /não confere/);
  assert.deepEqual(fs.readdirSync(pasta), [], "o arquivo ruim é apagado");
  await assert.rejects(baixar({ versao: "1.2.3", sha256 }, pasta, buscar("x", 404)), /404/);
  await assert.rejects(baixar({ versao: "1.2.3", sha256: "" }, pasta, buscar("conteudo")), /conferida/);
  fs.rmSync(path.dirname(pasta), { recursive: true, force: true });
});
