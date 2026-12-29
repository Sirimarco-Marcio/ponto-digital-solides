// Aviso de versão nova: consulta a última tag publicada no GitHub, uma vez por dia.
const REPO = "Sirimarco-Marcio/ponto-digital-solides";
const API = `https://api.github.com/repos/${REPO}/releases/latest`;
const BAIXAR = process.platform === "win32"
  ? `https://github.com/${REPO}/releases/latest/download/Instalar-Relogio-de-Ponto.exe`
  : `https://github.com/${REPO}#atualizar-e-desinstalar`;

const numeros = (v) => (/^v?(\d+)\.(\d+)\.(\d+)$/.exec(v || "") || []).slice(1).map(Number);

function maisNova(nova, atual) {
  const a = numeros(nova), b = numeros(atual);
  if (!a.length || !b.length) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

// Devolve a última versão publicada, sem o "v". Falha de rede vira exceção.
async function ultimaVersao(buscar) {
  const r = await buscar(API, { headers: { accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`GitHub respondeu ${r.status}`);
  const n = numeros((await r.json()).tag_name);
  if (!n.length) throw new Error("tag fora do padrão");
  return n.join(".");
}

module.exports = { maisNova, ultimaVersao, BAIXAR };
