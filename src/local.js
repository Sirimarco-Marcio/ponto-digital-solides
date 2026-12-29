// Pontos que a Sólides confirmou mas que o histórico dela ainda não mostra (página fora do ar ou atrasada).
// Ficam só neste computador até a leitura online trazer o mesmo ponto. A online sempre vence.
const TOLERANCIA = 3; // minutos entre o clique daqui e a hora gravada lá
const PERTO = 10; // com o relógio do computador um pouco errado
const TIPO = "TRABALHANDO";
const deTrabalho = (p) => !p.tipo || p.tipo === TIPO;
const horas = (dia) => (dia?.pontos || []).filter(deTrabalho).flatMap((p) => [p.entrada, p.saida]).filter((h) => h != null);
const duvidoso = (p) => p.incerto != null;

// Lê o que está no arquivo, inclusive o formato antigo (só o minuto).
function normalizar(bruto) {
  const novo = {};
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return novo;
  for (const [data, lista] of Object.entries(bruto)) {
    if (!Array.isArray(lista)) continue;
    const pontos = lista
      .map((p) => (Number.isInteger(p) ? { h: p, viu: null } : p))
      .filter((p) => Number.isInteger(p?.h))
      .map(({ h, viu, incerto }) => ({ h, viu: Array.isArray(viu) ? viu.filter(Number.isInteger) : null, ...(typeof incerto === "string" && { incerto }) }));
    if (pontos.length) novo[data] = pontos;
  }
  return novo;
}

// Mesmo ponto apesar do relógio errado: poucos minutos, ou fuso de horas cheias.
function parecido(a, b) {
  const d = Math.abs(a - b);
  return d <= PERTO || (d <= 183 && Math.min(d % 60, 60 - (d % 60)) <= TOLERANCIA);
}

// Cada ponto online confirma no máximo um ponto local; os confirmados escolhem antes.
function conferir(dia, lista) {
  const online = horas(dia);
  const livres = [...online];
  const achados = new Set();
  const ordem = [...lista].sort((a, b) => duvidoso(a) - duvidoso(b));
  const casar = (serve) => {
    for (const p of ordem) {
      if (achados.has(p)) continue;
      const [o] = livres.filter((o) => serve(o, p)).sort((a, b) => Math.abs(a - p.h) - Math.abs(b - p.h));
      if (o === undefined) continue;
      livres.splice(livres.indexOf(o), 1);
      achados.add(p);
    }
  };
  casar((o, p) => Math.abs(o - p.h) <= TOLERANCIA && !(duvidoso(p) && p.viu?.includes(o)));
  // Hora mais distante só vale para ponto confirmado: numa dúvida, a volta do almoço passaria pela saída.
  // Sem saber o que ela mostrava antes do clique, só poucos minutos valem.
  casar((o, p) => !duvidoso(p) && (p.viu ? online.length > p.viu.length && !p.viu.includes(o) && parecido(o, p.h) : Math.abs(o - p.h) <= PERTO));
  return { resto: lista.filter((p) => !achados.has(p)), usadas: online.filter((o) => !livres.includes(o)) };
}
const pendentes = (dia, lista) => conferir(dia, lista).resto;

// Depois de uma leitura boa: tira o que já apareceu. De dias passados, só a dúvida continua guardada.
function limpar(locais, dias, hoje) {
  const novo = {};
  for (const [data, lista] of Object.entries(locais)) {
    const dia = dias.find((d) => d.data === data);
    let resto = lista;
    if (dia) {
      const { resto: faltam, usadas } = conferir(dia, lista);
      // A hora que já confirmou um ponto não pode confirmar outro na próxima leitura.
      resto = faltam.filter((p) => data >= hoje || duvidoso(p)).map((p) => (p.viu ? { ...p, viu: [...new Set([...p.viu, ...usadas])] } : p));
    }
    if (resto.length) novo[data] = resto;
  }
  return novo;
}

const duvidas = (locais) => Object.entries(locais)
  .flatMap(([data, lista]) => lista.filter(duvidoso).map((p) => ({ data, h: p.h, msg: p.incerto })))
  .sort((a, b) => a.data.localeCompare(b.data) || a.h - b.h);

// Jornada de um dia que a Sólides ainda não mostrou: a última conhecida, ou a configurada.
function previstoProvavel(dias, data, jornada) {
  const semana = new Date(`${data}T00:00:00Z`).getUTCDay();
  if (semana === 0 || semana === 6) return 0;
  return dias.findLast((d) => d.data < data && d.previsto)?.previsto ?? jornada;
}

// Dias online com os pontos locais que faltam neles. Dúvida não entra na conta.
function comLocais(dias, locais, jornada) {
  const mapa = new Map(dias.map((d) => [d.data, d]));
  for (const [data, lista] of Object.entries(locais)) {
    const dia = mapa.get(data) || { data, marca: "", pontos: [], previsto: previstoProvavel(dias, data, jornada), saldo: null };
    const faltam = pendentes(dia, lista).filter((p) => !duvidoso(p)).map((p) => p.h);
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

module.exports = { normalizar, horas, deTrabalho, parecido, pendentes, limpar, comLocais, duvidas };
