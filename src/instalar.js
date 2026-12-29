// Baixa a versão nova, confere e troca os arquivos do programa. Os dados ficam fora da pasta dele.
const { spawn, execFile } = require("node:child_process");
const { createHash } = require("node:crypto");
// O fs do Electron trata app.asar como pasta e não consegue apagar a versão antiga.
const fs = process.versions.electron ? require("original-fs") : require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");
const { linkDoArquivo, ARQUIVO } = require("./atualizacao");

// Só devolve o caminho se o conteúdo bater com o SHA-256 que o GitHub publica para a versão.
async function baixar({ versao, sha256 }, pasta, buscar, aoAndar = () => {}, parado = 30000) {
  if (!/^[0-9a-f]{64}$/.test(sha256 || "")) throw new Error("a versão não tem como ser conferida");
  apagar(pasta); // o que outro programa estiver segurando, como o antivírus, fica para a próxima
  fs.mkdirSync(pasta, { recursive: true });
  const nossa = fs.mkdtempSync(path.join(pasta, "v"));
  const destino = path.join(nossa, ARQUIVO);
  // Sem limite total: conexão lenta termina, conexão parada é cancelada.
  const corte = new AbortController();
  const desistiu = new Promise((_, falhou) => corte.signal.addEventListener("abort", () => falhou(corte.signal.reason)));
  const ou = (promessa) => Promise.race([promessa, desistiu]);
  let prazo;
  const vivo = () => {
    clearTimeout(prazo);
    prazo = setTimeout(() => corte.abort(new Error("o download parou")), parado);
  };
  const conta = createHash("sha256");
  try {
    vivo();
    const r = await ou(buscar(linkDoArquivo(versao), { signal: corte.signal }));
    if (!r.ok) throw new Error(`download respondeu ${r.status}`);
    const total = Number(r.headers.get("content-length")) || 0;
    const arquivo = await fs.promises.open(destino, "w");
    let lido = 0;
    try {
      const leitor = r.body.getReader();
      for (;;) {
        vivo();
        const { done, value } = await ou(leitor.read());
        if (done) break;
        conta.update(value);
        await arquivo.write(value);
        lido += value.length;
        if (total) aoAndar(Math.floor((lido / total) * 100));
      }
    } finally {
      await arquivo.close();
    }
  } catch (e) {
    throw corte.signal.aborted ? corte.signal.reason : e;
  } finally {
    clearTimeout(prazo);
  }
  if (conta.digest("hex") !== sha256) {
    apagar(nossa);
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

const NOVA = ".relogio-nova";
const ANTIGA = ".relogio-antiga";
const apagar = (p) => {
  try {
    fs.rmSync(p, { recursive: true, force: true });
  } catch {}
};
const existe = (p) => !!fs.lstatSync(p, { throwIfNoEntry: false });
// Caminhos relativos de tudo que não é pasta (link conta como arquivo).
const arquivosDe = (raiz, sub = "") => fs.readdirSync(path.join(raiz, sub), { withFileTypes: true })
  .flatMap((d) => (d.isDirectory() ? arquivosDe(raiz, path.join(sub, d.name)) : [path.join(sub, d.name)]));

// Linux: troca só os arquivos do pacote; o resto da pasta não é tocado. Se algo falhar, desfaz.
async function instalarLinux(arquivo, executavel) {
  const pasta = path.dirname(executavel);
  const nova = path.join(pasta, NOVA), antiga = path.join(pasta, ANTIGA);
  const trocas = [], criadas = [];
  const criar = (p) => {
    const primeira = fs.mkdirSync(p, { recursive: true });
    if (primeira) criadas.push(primeira);
  };
  const mover = (de, para) => {
    fs.renameSync(de, para);
    trocas.push([de, para]);
  };
  apagar(nova);
  devolver(antiga, pasta); // sobra de uma troca que não deu para desfazer
  try {
    fs.mkdirSync(nova);
    await promisify(execFile)("tar", ["-xzf", arquivo, "-C", nova, "--strip-components=1"]);
    fs.accessSync(path.join(nova, path.basename(executavel)), fs.constants.X_OK);
    for (const nome of arquivosDe(nova)) {
      const destino = path.join(pasta, nome), guardado = path.join(antiga, nome);
      const atual = fs.lstatSync(destino, { throwIfNoEntry: false });
      if (atual?.isDirectory()) throw new Error(`há uma pasta no lugar de ${nome}`);
      criar(path.dirname(destino));
      if (atual) {
        fs.mkdirSync(path.dirname(guardado), { recursive: true });
        mover(destino, guardado);
      }
      mover(path.join(nova, nome), destino);
    }
  } catch (e) {
    let voltou = true;
    for (const [de, para] of trocas.reverse()) {
      try {
        try {
          fs.renameSync(para, de);
        } catch {
          fs.renameSync(para, de); // segunda chance
        }
      } catch {
        voltou = false;
      }
    }
    criadas.reverse().forEach(apagar);
    // Se algo não voltou, a versão antiga continua guardada.
    if (voltou) apagar(antiga);
    throw e;
  } finally {
    apagar(nova);
  }
}

// Devolve à pasta do programa o que falta nela, e só então apaga a sobra.
function devolver(sobra, pasta) {
  if (!existe(sobra)) return;
  for (const nome of arquivosDe(sobra)) {
    const destino = path.join(pasta, nome);
    if (existe(destino)) continue;
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.renameSync(path.join(sobra, nome), destino);
  }
  apagar(sobra);
}

// Sobras da atualização anterior.
function limparSobras(pastaBaixados, executavel) {
  apagar(pastaBaixados);
  if (process.platform !== "linux") return;
  const pasta = path.dirname(executavel);
  apagar(path.join(pasta, NOVA));
  try {
    devolver(path.join(pasta, ANTIGA), pasta);
    // A 1.2.0 trocava a pasta inteira: o que a pessoa tinha nela ficou em <pasta>.antiga.
    const da120 = `${pasta}.antiga`;
    if ([path.basename(executavel), "resources/app.asar"].every((n) => existe(path.join(da120, n)))) devolver(da120, pasta);
  } catch {} // o que não deu para mover continua guardado
}

module.exports = { baixar, instalarWindows, instalarLinux, limparSobras };
