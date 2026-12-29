// Pontos que a Sólides confirmou mas que o histórico dela ainda não mostra (página fora do ar ou atrasada).
// Ficam só neste computador até a leitura online trazer o mesmo ponto. A online sempre vence.
const TOLERANCIA = 3; // minutos entre o clique daqui e a hora gravada lá
const TIPO = "TRABALHANDO";
const deTrabalho = (p) => !p.tipo || p.tipo === TIPO;
const horas = (dia) => (dia?.pontos || []).filter(deTrabalho).flatMap((p) => [p.entrada, p.saida]).filter((h) => h != null);

// Cada ponto online confirma no máximo um ponto local.
function pendentes(dia, locais) {
  const livres = horas(dia);
  return locais.filter((h) => {
    const i = livres.findIndex((o) => Math.abs(o - h) <= TOLERANCIA);
    if (i >= 0) livres.splice(i, 1);
    return i < 0;
  });
}

// Depois de uma leitura boa: tira o que já apareceu. De dias passados, vale só o que a Sólides mostra.
function limpar(locais, dias, hoje) {
  const novo = {};
  for (const [data, lista] of Object.entries(locais)) {
    const dia = dias.find((d) => d.data === data);
    const resto = dia && data < hoje ? [] : pendentes(dia, lista);
    if (resto.length) novo[data] = resto;
  }
  return novo;
}

// Jornada de um dia que a Sólides ainda não mostrou: a última conhecida, ou a configurada.
function previstoProvavel(dias, data, jornada) {
  const semana = new Date(`${data}T00:00:00Z`).getUTCDay();
  if (semana === 0 || semana === 6) return 0;
  return dias.findLast((d) => d.data < data && d.previsto)?.previsto ?? jornada;
}

// Dias online com os pontos locais que faltam neles.
function comLocais(dias, locais, jornada) {
  const mapa = new Map(dias.map((d) => [d.data, d]));
  for (const [data, lista] of Object.entries(locais)) {
    const dia = mapa.get(data) || { data, marca: "", pontos: [], previsto: previstoProvavel(dias, data, jornada), saldo: null };
    const faltam = pendentes(dia, lista);
    if (!faltam.length) continue;
    const todas = [...horas(dia), ...faltam].sort((a, b) => a - b);
    const pares = [];
    for (let i = 0; i < todas.length; i += 2) pares.push({ tipo: TIPO, entrada: todas[i], saida: todas[i + 1] ?? null });
    const pontos = [...dia.pontos.filter((p) => !deTrabalho(p)), ...pares].sort((a, b) => a.entrada - b.entrada);
    const total = pontos.reduce((s, p) => s + (p.entrada != null && p.saida != null ? p.saida - p.entrada : 0), 0);
    mapa.set(data, { ...dia, pontos, saldo: pontos.some((p) => p.saida == null) ? null : total - dia.previsto });
  }
  return [...mapa.values()].sort((a, b) => a.data.localeCompare(b.data));
}

module.exports = { pendentes, limpar, comLocais };
