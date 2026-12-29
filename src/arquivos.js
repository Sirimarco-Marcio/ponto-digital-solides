// Arquivos de dados: gravar sem deixar pela metade, e nunca tratar um arquivo estragado como vazio.
const fs = require("node:fs");
const path = require("node:path");

const PRESO = ["EPERM", "EACCES", "EBUSY"]; // antivírus ou sincronizador segurando o arquivo por um instante
const esperar = () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);

function tentar(fazer, vale = () => true) {
  for (let vez = 1; ; vez++) {
    try {
      return fazer();
    } catch (e) {
      if (vez === 5 || !vale(e)) throw e;
      esperar();
    }
  }
}

function gravarSeguro(caminho, conteudo) {
  const novo = `${caminho}.novo`;
  try {
    const arquivo = fs.openSync(novo, "w");
    try {
      fs.writeFileSync(arquivo, conteudo);
      fs.fsyncSync(arquivo);
    } finally {
      fs.closeSync(arquivo);
    }
    tentar(() => fs.renameSync(novo, caminho), (e) => PRESO.includes(e.code));
  } catch (e) {
    fs.rmSync(novo, { force: true });
    throw e;
  }
}

// null = não existe. Qualquer outro erro sobe: o arquivo está lá, só não abriu.
const ler = (caminho) => tentar(() => {
  try {
    return fs.readFileSync(caminho, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
});

function interpretar(texto, valido) {
  try {
    const valor = JSON.parse(texto);
    return valido(valor) ? { valor } : null;
  } catch {
    return null;
  }
}

const pastaDasCopias = (caminho) => path.join(path.dirname(caminho), "copias");

// Cópias diárias deste arquivo, da mais velha para a mais nova.
function copiasDiarias(caminho) {
  const nome = path.basename(caminho, ".json");
  const pasta = pastaDasCopias(caminho);
  if (!fs.existsSync(pasta)) return [];
  return fs.readdirSync(pasta)
    .filter((n) => n.startsWith(`${nome}-`) && /^\d{4}-\d{2}-\d{2}\.json$/.test(n.slice(nome.length + 1)))
    .sort()
    .map((n) => path.join(pasta, n));
}

// Guarda como o arquivo estava antes da primeira gravação do dia.
function copiarODia(caminho, hoje, diarias) {
  const destino = path.join(pastaDasCopias(caminho), `${path.basename(caminho, ".json")}-${hoje}.json`);
  if (fs.existsSync(destino)) return;
  const atual = ler(caminho);
  if (atual == null || !interpretar(atual, () => true)) return;
  fs.mkdirSync(pastaDasCopias(caminho), { recursive: true });
  gravarSeguro(destino, atual);
  for (const velha of copiasDiarias(caminho).slice(0, -diarias)) fs.rmSync(velha);
}

function gravarJson(caminho, valor, { hoje, diarias = 0 } = {}) {
  const conteudo = JSON.stringify(valor, null, 1);
  // Falha nas cópias não pode impedir a gravação principal.
  if (diarias > 0) try { copiarODia(caminho, hoje, diarias); } catch {}
  gravarSeguro(caminho, conteudo);
  try { gravarSeguro(`${caminho}.copia`, conteudo); } catch {}
}

function lerJson(caminho, padrao, valido = () => true) {
  const texto = ler(caminho);
  if (texto == null) return { valor: padrao, origem: "vazio" };
  const lido = interpretar(texto, valido);
  if (lido) return { valor: lido.valor, origem: "arquivo" };
  const estragado = `${caminho}.estragado-${Date.now()}`;
  for (const copia of [`${caminho}.copia`, ...copiasDiarias(caminho).reverse()]) {
    const conteudo = ler(copia);
    const boa = conteudo != null && interpretar(conteudo, valido);
    if (!boa) continue;
    // Copia em vez de renomear: se a regravação falhar, o arquivo não "some" na próxima leitura.
    fs.copyFileSync(caminho, estragado);
    gravarSeguro(caminho, conteudo);
    return { valor: boa.valor, origem: "copia" };
  }
  fs.renameSync(caminho, estragado);
  return { valor: padrao, origem: "perdido" };
}

module.exports = { gravarSeguro, gravarJson, lerJson };
