const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { maisNova, ultimaVersao, versaoAnterior, ARQUIVO } = require("../../src/atualizacao");
const { baixar } = require("../../src/instalar");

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
test("U53 a versão anterior é a mais nova abaixo da atual, publicada e com arquivo para este sistema", async () => {
  const v = (tag_name, resto = {}) => ({ tag_name, draft: false, prerelease: false, assets: [{ name: ARQUIVO, digest: `sha256:${tag_name}` }], ...resto });
  const buscar = (lista, ok = true) => async () => ({ ok, status: 403, json: async () => lista });
  const todas = [v("v1.10.0"), v("v1.4.1", { draft: true }), v("v1.4.0", { prerelease: true }), v("v1.3.9", { assets: [] }), v("teste"), v("v1.2.9"), v("v1.3.8"), v("v1.2.10")];
  assert.deepEqual(await versaoAnterior(buscar(todas), "1.5.0"), { versao: "1.3.8", sha256: "v1.3.8" });
  assert.deepEqual(await versaoAnterior(buscar(todas), "1.3.8"), { versao: "1.2.10", sha256: "v1.2.10" });
  assert.equal(await versaoAnterior(buscar([v("v1.2.4")]), "1.2.4"), null, "a própria versão não é anterior");
  await assert.rejects(versaoAnterior(buscar([], false), "1.2.4"), /403/);
});
test("U54 não volta para antes da 1.2.3", async () => {
  const buscar = async () => ({ ok: true, json: async () => ["v1.2.2", "v1.2.1"].map((tag_name) => ({ tag_name, assets: [{ name: ARQUIVO, digest: "sha256:a" }] })) });
  assert.equal(await versaoAnterior(buscar, "1.2.4"), null);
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
// Como o fetch de verdade: só desiste quando o sinal manda. "soltar" encerra o que ficar pendurado.
async function desiste(t, fetchParado) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "relogio-"));
  let soltar = () => {}, prazo;
  let sinal;
  const buscar = (url, { signal } = {}) => fetchParado((sinal = signal), (f) => (soltar = () => f(new Error("fim do teste"))));
  const download = baixar({ versao: "1.2.3", sha256: "0".repeat(64) }, path.join(raiz, "baixados"), buscar, () => {}, 50);
  t.after(async () => {
    clearTimeout(prazo);
    soltar();
    await download.catch(() => {});
    fs.rmSync(raiz, { recursive: true, force: true });
  });
  const limite = new Promise((_, falhou) => (prazo = setTimeout(falhou, 2000, new Error("não desistiu em 2 s"))));
  await assert.rejects(Promise.race([download, limite]), /parou/);
  assert.equal(sinal?.aborted, true, "o pedido é cancelado");
}

test("U40 download que para no meio é cancelado", (t) =>
  desiste(t, async (signal, guardar) => new Response(new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode("metade"));
      guardar((e) => c.error(e));
      signal?.addEventListener("abort", () => c.error(signal.reason));
    },
  }))));
test("U40 resposta que nunca vem é cancelada", (t) =>
  desiste(t, (signal, guardar) => new Promise((_, falhou) => {
    guardar(falhou);
    signal?.addEventListener("abort", () => falhou(signal.reason));
  })));
test("U40b download lento, mas sem parar, termina", async (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "relogio-"));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const partes = ["um ", "dois ", "tres ", "quatro ", "cinco ", "seis"];
  const sha256 = createHash("sha256").update(partes.join("")).digest("hex");
  // 6 pedaços a cada 100 ms: 600 ms no total, com o limite de 300 ms entre eles. O tempo é simulado: a máquina ocupada não conta.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const buscar = async (url, { signal } = {}) => {
    let i = 0;
    return new Response(new ReadableStream({
      async pull(c) {
        t.mock.timers.tick(100);
        if (signal?.aborted) return c.error(signal.reason);
        c.enqueue(new TextEncoder().encode(partes[i++]));
        if (i === partes.length) c.close();
      },
    }));
  };
  const destino = await baixar({ versao: "1.2.3", sha256 }, path.join(raiz, "baixados"), buscar, () => {}, 300);
  assert.equal(fs.readFileSync(destino, "utf8"), partes.join(""));
});
