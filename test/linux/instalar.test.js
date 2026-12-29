const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { instalarLinux, limparSobras } = require("../../src/instalar");
const so = { skip: process.platform !== "linux" };

const EXE = "relogio-ponto";
const programa = (v) => ({ [EXE]: `#!/bin/sh\necho ${v}\n`, "resources/app.asar": `asar ${v}`, "versao.txt": v });
const alheios = { "anotacoes.txt": "minhas", "resources/meu.txt": "meu", "fotos/praia.txt": "praia" };

function escrever(pasta, arquivos) {
  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const destino = path.join(pasta, nome);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(destino, conteudo);
    if (nome === EXE) fs.chmodSync(destino, 0o755);
  }
}
// Todos os arquivos da pasta, com o conteúdo de cada um.
const arvore = (pasta) => Object.fromEntries(fs.readdirSync(pasta, { recursive: true })
  .filter((n) => !fs.statSync(path.join(pasta, n)).isDirectory())
  .map((n) => [n, fs.readFileSync(path.join(pasta, n), "utf8")]));

function cenario(t, instalado, pacote) {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "relogio-"));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const pai = path.join(raiz, "programas");
  const pasta = path.join(pai, "relogio");
  escrever(pasta, instalado);
  const arquivo = path.join(raiz, "pacote.tar.gz");
  if (pacote) {
    escrever(path.join(raiz, "origem", "relogio-de-ponto"), pacote);
    execFileSync("tar", ["-czf", arquivo, "-C", path.join(raiz, "origem"), "relogio-de-ponto"]);
  }
  return { pai, pasta, arquivo, baixados: path.join(raiz, "baixados"), executavel: path.join(pasta, EXE) };
}

test("L1 atualiza sem tocar nos arquivos alheios", so, async (t) => {
  const c = cenario(t, { ...programa("1.2.0"), ...alheios }, programa("1.2.1"));
  await instalarLinux(c.arquivo, c.executavel);
  fs.accessSync(c.executavel, fs.constants.X_OK);
  for (const [nome, conteudo] of Object.entries({ ...programa("1.2.1"), ...alheios }))
    assert.equal(fs.readFileSync(path.join(c.pasta, nome), "utf8"), conteudo, nome);
  limparSobras(c.baixados, c.executavel);
  assert.deepEqual(arvore(c.pasta), { ...programa("1.2.1"), ...alheios });
  assert.deepEqual(fs.readdirSync(c.pasta).filter((n) => n.startsWith(".relogio-")), []);
  assert.deepEqual(fs.readdirSync(c.pai), ["relogio"]);
});
test("L2 falha no meio: tudo volta como estava", so, async (t) => {
  const antes = { ...programa("1.2.0"), ...alheios };
  delete antes["versao.txt"];
  antes["versao.txt/meu.txt"] = "o pacote quer um arquivo onde há uma pasta";
  const c = cenario(t, antes, programa("1.2.1"));
  await assert.rejects(instalarLinux(c.arquivo, c.executavel));
  assert.deepEqual(arvore(c.pasta), antes);
  assert.deepEqual(fs.readdirSync(c.pai), ["relogio"]);
});
for (const n of [2, 4])
  test(`L2b erro na troca número ${n}: tudo volta como estava`, so, async (t) => {
    const antes = { ...programa("1.2.0"), ...alheios };
    const c = cenario(t, antes, programa("1.2.1"));
    const real = fs.renameSync;
    let chamada = 0;
    const rename = t.mock.method(fs, "renameSync", (...args) => {
      if (++chamada === n) throw Object.assign(new Error("disco"), { code: "EIO" });
      return real(...args);
    });
    const erro = await instalarLinux(c.arquivo, c.executavel).then(() => null, (e) => e);
    assert.equal(rename.mock.callCount() >= n, true, `renameSync chamado ${rename.mock.callCount()} vezes`);
    assert.equal(erro?.code, "EIO");
    assert.deepEqual(arvore(c.pasta), antes);
    assert.deepEqual(fs.readdirSync(c.pai), ["relogio"]);
  });
test("L3 resgata o que a 1.2.0 deixou em .antiga", so, (t) => {
  const c = cenario(t, programa("1.2.1"));
  const antiga = `${c.pasta}.antiga`;
  escrever(antiga, { ...programa("1.2.0"), ...alheios });
  limparSobras(c.baixados, c.executavel);
  assert.deepEqual(arvore(c.pasta), { ...programa("1.2.1"), ...alheios });
  assert.equal(fs.existsSync(antiga), false);
});
test("L6 desfazer incompleto: ao abrir, o arquivo que faltou volta de .relogio-antiga", so, (t) => {
  const c = cenario(t, programa("1.2.0"));
  fs.rmSync(path.join(c.pasta, "versao.txt"));
  escrever(path.join(c.pasta, ".relogio-antiga"), { "versao.txt": "1.2.0", [EXE]: "outra" });
  limparSobras(c.baixados, c.executavel);
  assert.deepEqual(arvore(c.pasta), programa("1.2.0"));
});
// limparSobras não pode apagar depois, por fora: confere na hora e um pouco depois.
async function naoMexe(t, outra) {
  const c = cenario(t, programa("1.2.1"));
  const antiga = `${c.pasta}.antiga`;
  escrever(antiga, outra);
  limparSobras(c.baixados, c.executavel);
  const conferir = () => {
    assert.deepEqual(arvore(c.pasta), programa("1.2.1"));
    assert.deepEqual(arvore(antiga), outra);
  };
  conferir();
  await new Promise((ok) => setTimeout(ok, 300));
  conferir();
}
test("L4 pasta .antiga que não é nossa fica como está", so, (t) =>
  naoMexe(t, { [EXE]: "sem o app.asar", "foto.txt": "foto" }));
test("L4b .antiga com app.asar mas sem o executável fica como está", so, (t) =>
  naoMexe(t, { "resources/app.asar": "de outro programa", "foto.txt": "foto" }));
test("L5 pacote sem o executável é recusado e nada muda", so, async (t) => {
  const pacote = programa("1.2.1");
  delete pacote[EXE];
  const antes = { ...programa("1.2.0"), ...alheios };
  const c = cenario(t, antes, pacote);
  await assert.rejects(instalarLinux(c.arquivo, c.executavel));
  assert.deepEqual(arvore(c.pasta), antes);
  assert.deepEqual(fs.readdirSync(c.pai), ["relogio"]);
});
