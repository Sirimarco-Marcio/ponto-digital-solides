const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const raiz = path.join(__dirname, "..", "..");

test("U41 os diagramas citam todo o código, e só o que existe", () => {
  const doc = path.join(raiz, "docs", "como-funciona.md");
  assert.equal(fs.existsSync(doc), true, "falta docs/como-funciona.md");
  const texto = fs.readFileSync(doc, "utf8");
  const citados = new Set(texto.match(/\b(src|ui)\/[\w.-]+\.js\b/g));
  const codigo = ["src", "ui"].flatMap((p) => fs.readdirSync(path.join(raiz, p)).filter((n) => n.endsWith(".js")).map((n) => `${p}/${n}`));
  assert.deepEqual(codigo.filter((a) => !citados.has(a)), [], "sem citação");
  assert.deepEqual([...citados].filter((a) => !fs.existsSync(path.join(raiz, a))), [], "citados que não existem");
});
