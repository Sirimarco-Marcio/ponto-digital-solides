// Aviso de versão nova: consulta a última tag publicada no GitHub, uma vez por dia.
const REPO = "Sirimarco-Marcio/ponto-digital-solides";
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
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

// Última versão publicada, sem o "v", e o SHA-256 do arquivo deste sistema. Falha de rede vira exceção.
async function ultimaVersao(buscar) {
  const r = await buscar(API, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  const { tag_name, assets = [] } = await r.json();
  const n = numeros(tag_name);
  if (!n.length) throw new Error("tag fora do padrão");
  const digest = assets.find((a) => a.name === ARQUIVO)?.digest || "";
  return { versao: n.join("."), sha256: digest.replace(/^sha256:/, "") };
}

module.exports = { maisNova, ultimaVersao, linkDoArquivo, ARQUIVO, BAIXAR };
