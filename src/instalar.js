// Baixa a versão nova, confere e instala por cima da atual. Os dados ficam fora da pasta do programa.
const { spawn, execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
// O fs do Electron trata app.asar como pasta e não consegue apagar a versão antiga.
const fs = process.versions.electron ? require("original-fs") : require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");
const { linkDoArquivo, ARQUIVO } = require("./atualizacao");

// Só devolve o caminho se o conteúdo bater com o SHA-256 que o GitHub publica para a versão.
async function baixar({ versao, sha256 }, pasta, buscar, aoAndar = () => {}) {
  if (!/^[0-9a-f]{64}$/.test(sha256 || "")) throw new Error("a versão não tem como ser conferida");
  fs.rmSync(pasta, { recursive: true, force: true });
  fs.mkdirSync(pasta, { recursive: true });
  const destino = path.join(pasta, ARQUIVO);
  const r = await buscar(linkDoArquivo(versao));
  if (!r.ok) throw new Error(`download respondeu ${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  const conta = createHash("sha256");
  const arquivo = await fs.promises.open(destino, "w");
  let lido = 0;
  try {
    for await (const parte of r.body) {
      conta.update(parte);
      await arquivo.write(parte);
      lido += parte.length;
      if (total) aoAndar(Math.floor((lido / total) * 100));
    }
  } finally {
    await arquivo.close();
  }
  if (conta.digest("hex") !== sha256) {
    fs.rmSync(destino, { force: true });
    throw new Error("o arquivo baixado não confere");
  }
  return destino;
}

// Windows: o instalador silencioso mantém a pasta e os atalhos escolhidos e reabre o relógio.
function instalarWindows(arquivo) {
  return new Promise((ok, falhou) => {
    const p = spawn(arquivo, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" });
    p.once("error", falhou);
    p.once("spawn", () => {
      p.unref();
      ok();
    });
  });
}

// Linux: extrai ao lado e troca as pastas. Se algo falhar, a versão atual fica no lugar.
async function instalarLinux(arquivo, executavel) {
  const pasta = path.dirname(executavel);
  const nova = `${pasta}.nova`, antiga = `${pasta}.antiga`;
  for (const p of [nova, antiga]) fs.rmSync(p, { recursive: true, force: true });
  fs.mkdirSync(nova);
  await promisify(execFile)("tar", ["-xzf", arquivo, "-C", nova, "--strip-components=1"]);
  fs.accessSync(path.join(nova, path.basename(executavel)), fs.constants.X_OK);
  fs.renameSync(pasta, antiga);
  try {
    fs.renameSync(nova, pasta);
  } catch (e) {
    fs.renameSync(antiga, pasta);
    throw e;
  }
}

// Sobras da atualização anterior.
function limparSobras(pastaBaixados, executavel) {
  const sobras = [pastaBaixados, ...(process.platform === "linux" ? [`${path.dirname(executavel)}.antiga`, `${path.dirname(executavel)}.nova`] : [])];
  for (const p of sobras) fs.rm(p, { recursive: true, force: true }, () => {});
}

module.exports = { baixar, instalarWindows, instalarLinux, limparSobras };
