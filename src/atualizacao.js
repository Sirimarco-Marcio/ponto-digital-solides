// Versões publicadas no GitHub: a última, para o aviso de uma vez por dia, e a anterior, para voltar.
const REPO = "Sirimarco-Marcio/ponto-digital-solides";
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const VERSOES = `https://api.github.com/repos/${REPO}/releases?per_page=30`;
// "Voltar uma versão" não desce daqui. Suba quando uma versão gravar os dados de um jeito que as anteriores não leem.
const MAIS_ANTIGA = "1.2.3";
const SITE = `https://github.com/${REPO}`;
const ARQUIVO = process.platform === "win32" ? "Instalar-Relogio-de-Ponto.exe" : "relogio-de-ponto-linux.tar.gz";
// Caminho manual, se a atualização por dentro do app falhar.
const BAIXAR = process.platform === "win32" ? `${SITE}/releases/latest/download/${ARQUIVO}` : `${SITE}#atualizar-e-desinstalar`;
const linkDoArquivo = (versao) => `${SITE}/releases/download/v${versao}/${ARQUIVO}`;

const numeros = (v) => (/^v?(\d+)\.(\d+)\.(\d+)$/.exec(v || "") || []).slice(1).map(Number);

function maisNova(nova, atual) {
  const a = numeros(nova), b = numeros(atual);
  if (!a.length || !b.length) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

// Falha de rede vira exceção.
async function consultar(url, buscar) {
  const r = await buscar(url, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  return r.json();
}
// A versão sem o "v" e o SHA-256 do arquivo deste sistema.
const resumir = ({ tag_name, assets = [] }) => ({
  versao: numeros(tag_name).join("."),
  sha256: (assets.find((a) => a.name === ARQUIVO)?.digest || "").replace(/^sha256:/, ""),
});

async function ultimaVersao(buscar) {
  const ultima = resumir(await consultar(API, buscar));
  if (!ultima.versao) throw new Error("tag fora do padrão");
  return ultima;
}

// A mais nova abaixo da atual, ou null se não houver.
async function versaoAnterior(buscar, atual) {
  return (await consultar(VERSOES, buscar))
    .filter((v) => !v.draft && !v.prerelease)
    .map(resumir)
    .filter((v) => v.sha256 && maisNova(atual, v.versao) && !maisNova(MAIS_ANTIGA, v.versao))
    .reduce((a, b) => (a && maisNova(a.versao, b.versao) ? a : b), null);
}

module.exports = { maisNova, ultimaVersao, versaoAnterior, linkDoArquivo, ARQUIVO, BAIXAR };
