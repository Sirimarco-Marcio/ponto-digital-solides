// Linhas da notificação "Pontos de hoje".
const { calcularDia, hhmm } = require("./calculo");

const duracao = (min) => {
  const m = Math.floor(min);
  return m < 60 ? `${m}min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, "0")}`;
};

function resumoDoDia(dia, agora, cfg) {
  const pontos = (dia?.pontos || []).filter((p) => p.entrada != null).sort((a, b) => a.entrada - b.entrada);
  const conta = calcularDia(dia, agora, cfg);
  const linhas = [];
  let fim = null;
  for (const p of pontos) {
    if (fim != null && p.entrada > fim) linhas.push({ classe: "pausa", texto: fim === conta.almocoDe ? "almoço" : "fora", tempo: duracao(p.entrada - fim) });
    const nome = p.tipo && p.tipo !== "TRABALHANDO" ? ` (${p.tipo.toLowerCase()})` : "";
    linhas.push({
      classe: "",
      texto: `${hhmm(p.entrada)} → ${p.saida == null ? "agora" : hhmm(p.saida)}${nome}`,
      tempo: duracao(Math.max(0, (p.saida ?? agora) - p.entrada)),
    });
    fim = p.saida;
  }
  if (linhas.length) linhas.push({ classe: "total", texto: "Trabalhado", tempo: duracao(conta.trabalhado) });
  return linhas;
}

const comSinal = (min) => {
  const m = Math.trunc(min);
  const a = Math.abs(m);
  return `${m > 0 ? "+" : m < 0 ? "-" : ""}${a < 60 ? `${a}min` : `${Math.floor(a / 60)}h${String(a % 60).padStart(2, "0")}`}`;
};

// Saldos do dia, da semana (desde segunda) e de tudo que já foi lido.
// Hoje só entra na semana e no acumulado depois de cumprir a jornada ou de bater todos os pontos.
function saldos(dias, hoje, agora, cfg) {
  const contaHoje = calcularDia(dias.find((d) => d.data === hoje), agora, cfg);
  const hojeConta = contaHoje.saldo >= 0 || (contaHoje.completo && contaHoje.estado !== "trabalhando");
  const doDia = (d) => (d.data !== hoje ? d.saldo ?? 0 : hojeConta ? contaHoje.saldo : 0);
  const ate = dias.filter((d) => d.data <= hoje);
  if (!ate.length) return { colunas: [], extra: "" };
  const [a, m, dd] = hoje.split("-").map(Number);
  const seg = new Date(Date.UTC(a, m - 1, dd));
  seg.setUTCDate(seg.getUTCDate() - ((seg.getUTCDay() + 6) % 7));
  const segunda = seg.toISOString().slice(0, 10);
  const soma = (l) => l.reduce((s, d) => s + doDia(d), 0);
  const coluna = (rotulo, min) => ({ rotulo, valor: comSinal(min), classe: Math.trunc(min) < 0 ? "deve" : "extra" });
  const ddmm = (data) => data.slice(5).split("-").reverse().join("/");

  const faltas = ate.filter((d) => /FALTA/i.test(d.marca) && d.data !== hoje);
  return {
    colunas: [
      hojeConta ? coluna("Dia", contaHoje.saldo) : { rotulo: "Falta hoje", valor: duracao(Math.ceil(-contaHoje.saldo)), classe: "" },
      coluna("Semana", soma(ate.filter((d) => d.data >= segunda))),
      coluna("Acumulado", soma(ate)),
    ],
    extra: `Acumulado desde ${ddmm(ate[0].data)}` +
      (faltas.length ? ` (${faltas.length} ${faltas.length > 1 ? "faltas" : "falta"})` : "") +
      (hojeConta ? "" : ", sem contar hoje"),
  };
}

module.exports = { resumoDoDia, saldos };
