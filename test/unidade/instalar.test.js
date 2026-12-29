const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const { baixar } = require("../../src/instalar");

const conteudo = Buffer.from("versao nova");
const nova = { versao: "9.9.9", sha256: createHash("sha256").update(conteudo).digest("hex") };
const buscar = async () => new Response(conteudo, { headers: { "content-length": String(conteudo.length) } });

test("U49 baixa mesmo com a pasta do download anterior presa por outro programa", async (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "relogio-baixar-"));
  const presa = path.join(pasta, "antiga");
  fs.mkdirSync(presa);
  // No Windows, a pasta de trabalho de um programa aberto não pode ser apagada.
  const outro = spawn(process.execPath, ["-e", "console.log('pronto'); setInterval(() => {}, 1000)"], { cwd: presa, stdio: ["ignore", "pipe", "ignore"] });
  t.after(async () => {
    outro.kill();
    await once(outro, "exit");
    fs.rmSync(pasta, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  await once(outro.stdout, "data");
  const arquivo = await baixar(nova, pasta, buscar);
  assert.deepEqual(fs.readFileSync(arquivo), conteudo);
  assert.equal(arquivo.startsWith(pasta + path.sep), true, "fora da pasta que o relógio limpa depois");
});
