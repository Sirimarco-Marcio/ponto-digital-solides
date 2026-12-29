// Hora certa pelo cabeçalho Date da Sólides. desvio = servidor - PC, em ms.
const MINIMO = 120000;

function medirDesvio(cabecalhoDate, antesMs, depoisMs) {
  const desvio = Date.parse(cabecalhoDate) - (antesMs + depoisMs) / 2;
  return Math.abs(desvio) >= MINIMO ? Math.round(desvio) : 0;
}

// O relógio do PC pulou justamente o que faltava: foi acertado.
const aposSalto = (desvio, salto) => (Math.abs(salto - desvio) < 30000 ? 0 : desvio);

const avisoDoRelogio = (desvio) => (desvio
  ? `O relógio deste computador está ${Math.round(Math.abs(desvio) / 60000)} min ${desvio > 0 ? "atrasado" : "adiantado"}. Uso a hora da Sólides.`
  : "");

module.exports = { MINIMO, medirDesvio, aposSalto, avisoDoRelogio };
