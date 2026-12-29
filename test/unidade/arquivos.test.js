const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { gravarSeguro, gravarJson, lerJson } = require("../../src/arquivos");

const pastaNova = (t) => {
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "relogio-"));
  t.after(() => fs.rmSync(pasta, { recursive: true, force: true }));
  return [pasta, path.join(pasta, "manual.json")];
};
const ler = (arquivo) => fs.readFileSync(arquivo, "utf8");
const estragados = (pasta) => fs.readdirSync(pasta).filter((n) => /^manual\.json\.estragado-\d+$/.test(n)).map((n) => ler(path.join(pasta, n)));
const CORTADO = '{"nome":"Alf';

test("U1 grava e lê, sem sobrar .novo", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  gravarJson(arquivo, { nome: "Alfa", horas: [480] });
  assert.deepEqual(lerJson(arquivo, null), { valor: { nome: "Alfa", horas: [480] }, origem: "arquivo" });
  assert.deepEqual(fs.readdirSync(pasta), ["manual.json", "manual.json.copia"]);
});
test("U2 arquivo cortado volta da .copia e o estragado fica guardado", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  gravarJson(arquivo, { n: 1 });
  gravarJson(arquivo, { n: 2 });
  fs.writeFileSync(arquivo, CORTADO);
  assert.deepEqual(lerJson(arquivo, null), { valor: { n: 2 }, origem: "copia" }, "a cópia tem a última gravação");
  assert.deepEqual(estragados(pasta), [CORTADO]);
  assert.deepEqual(JSON.parse(ler(arquivo)), { n: 2 });
});
test("U3 com a .copia também cortada, usa a cópia do dia mais novo", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.writeFileSync(arquivo, CORTADO);
  fs.writeFileSync(`${arquivo}.copia`, CORTADO);
  fs.mkdirSync(path.join(pasta, "copias"));
  fs.writeFileSync(path.join(pasta, "copias", "manual-2026-12-28.json"), '{"n":28}');
  fs.writeFileSync(path.join(pasta, "copias", "manual-2026-12-29.json"), '{"n":29}');
  assert.deepEqual(lerJson(arquivo, null), { valor: { n: 29 }, origem: "copia" });
});
test("U4 cortado e sem cópia: padrão, dado como perdido", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.writeFileSync(arquivo, CORTADO);
  assert.deepEqual(lerJson(arquivo, { n: 0 }), { valor: { n: 0 }, origem: "perdido" });
  assert.deepEqual(estragados(pasta), [CORTADO]);
});
test("U5 arquivo que não existe: padrão, sem criar nada", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  assert.deepEqual(lerJson(arquivo, []), { valor: [], origem: "vazio" });
  assert.deepEqual(fs.readdirSync(pasta), []);
});
test("U6 arquivo que não abre lança, em vez de virar padrão", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.mkdirSync(arquivo);
  assert.throws(() => lerJson(arquivo, []), { code: "EISDIR" });
  assert.deepEqual(fs.readdirSync(pasta), ["manual.json"]);
});
test("U7 JSON com a forma errada é tratado como estragado", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.writeFileSync(arquivo, '{"a":1}');
  assert.deepEqual(lerJson(arquivo, [], Array.isArray), { valor: [], origem: "perdido" });
  assert.deepEqual(estragados(pasta), ['{"a":1}']);
});
test("U8 guarda as 3 cópias diárias mais novas, uma por dia", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.writeFileSync(arquivo, '{"n":0}');
  let n = 0;
  for (const d of [25, 26, 27, 28, 29])
    for (let vez = 0; vez < 2; vez++) gravarJson(arquivo, { n: ++n }, { hoje: `2026-12-${d}`, diarias: 3 });
  const copias = path.join(pasta, "copias");
  assert.deepEqual(fs.readdirSync(copias).sort().map((nome) => [nome, JSON.parse(ler(path.join(copias, nome))).n]),
    [["manual-2026-12-27.json", 4], ["manual-2026-12-28.json", 6], ["manual-2026-12-29.json", 8]]);
});
test("U9 falha ao trocar: lança, o destino fica e não sobra .novo", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.mkdirSync(arquivo);
  fs.writeFileSync(path.join(arquivo, "dentro.txt"), "fica");
  assert.throws(() => gravarSeguro(arquivo, "novo"), (e) => ["EPERM", "EACCES", "EBUSY", "EISDIR", "ENOTEMPTY", "EEXIST"].includes(e.code));
  assert.deepEqual(fs.readdirSync(pasta), ["manual.json"]);
  assert.equal(ler(path.join(arquivo, "dentro.txt")), "fica");
});
// Troca o renameSync por um que falha com EPERM nas primeiras "falhas" chamadas.
const renameQueFalha = (t, falhas) => {
  const real = fs.renameSync;
  let n = 0;
  return t.mock.method(fs, "renameSync", (...args) => {
    if (n++ < falhas) throw Object.assign(new Error("ocupado"), { code: "EPERM" });
    return real(...args);
  });
};
test("U9b arquivo preso: tenta de novo, desiste e deixa o original", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.writeFileSync(arquivo, "velho");
  const rename = renameQueFalha(t, Infinity);
  assert.throws(() => gravarSeguro(arquivo, "novo"), { code: "EPERM" });
  const chamadas = rename.mock.callCount();
  assert.equal([5, 6].includes(chamadas), true, `${chamadas} chamadas`);
  assert.equal(ler(arquivo), "velho");
  assert.deepEqual(fs.readdirSync(pasta), ["manual.json"]);
});
test("U9c arquivo preso por pouco tempo: grava", (t) => {
  const [pasta, arquivo] = pastaNova(t);
  fs.writeFileSync(arquivo, "velho");
  const rename = renameQueFalha(t, 2);
  gravarSeguro(arquivo, "novo");
  assert.equal(rename.mock.callCount(), 3);
  assert.equal(ler(arquivo), "novo");
  assert.deepEqual(fs.readdirSync(pasta), ["manual.json"]);
});
test("U46 falha só na .copia não lança, e o arquivo fica certo", (t) => {
  const [, arquivo] = pastaNova(t);
  fs.mkdirSync(`${arquivo}.copia`);
  fs.writeFileSync(path.join(`${arquivo}.copia`, "dentro.txt"), "fica");
  gravarJson(arquivo, { n: 1 });
  assert.deepEqual(JSON.parse(ler(arquivo)), { n: 1 });
});
