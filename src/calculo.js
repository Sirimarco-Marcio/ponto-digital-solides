// Contas do dia. Tudo em minutos desde a meia-noite.
const { PADRAO } = require("./config");

const hhmm = (min) => {
  const a = Math.abs(Math.round(min));
  return `${min < 0 ? "-" : ""}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
};

// estado: sem-jornada | sem-entrada | trabalhando | almoco | fora
// saida: hora de sair (null quando não há como saber)
function calcularDia(dia, agora, cfg = PADRAO) {
  const { almoco } = cfg;
  const pontos = (dia?.pontos || [])
    .filter((p) => p.entrada != null)
    .sort((a, b) => a.entrada - b.entrada);
  // Previsto zero é folga ou feriado: a jornada configurada não muda isso.
  const previsto = dia?.previsto ? (cfg.seguirSolides ? dia.previsto : cfg.jornada) : 0;

  let fechado = 0;
  let intervalo = 0;
  let aberto = null;
  let fimAnterior = null;
  for (const p of pontos) {
    if (fimAnterior != null) intervalo += Math.max(0, p.entrada - fimAnterior);
    if (p.saida == null) {
      aberto = p.entrada;
      break;
    }
    fechado += p.saida - p.entrada;
    fimAnterior = p.saida;
  }

  const trabalhado = fechado + (aberto != null ? Math.max(0, agora - aberto) : 0);
  const batidos = pontos
    .filter((p) => !p.tipo || p.tipo === "TRABALHANDO")
    .reduce((n, p) => n + (p.saida == null ? 1 : 2), 0);
  const completo = batidos >= (almoco ? 4 : 2); // chegar, sair para almoçar, voltar, ir embora
  const base = { livre: cfg.modo === "manual", almoco, completo, previsto, trabalhado, intervalo, saldo: trabalhado - previsto, saida: null };

  Object.assign(base, { inicio: pontos[0]?.entrada, saiuEm: fimAnterior, voltouEm: aberto });

  if (!pontos.length) return { ...base, estado: previsto ? "sem-entrada" : "sem-jornada" };
  if (!previsto) return { ...base, estado: aberto != null ? "trabalhando" : "fora" };

  const falta = previsto - fechado;
  if (aberto != null) {
    // Almoço conta o tempo configurado no mínimo: o que ainda não foi tirado empurra a saída.
    const almocoRestante = Math.max(0, almoco - intervalo);
    return { ...base, estado: "trabalhando", saida: aberto + falta + almocoRestante };
  }
  if (!completo && falta > 0 && intervalo < almoco) {
    // Saiu e ainda falta jornada: está no almoço. Volta no tempo do almoço, ou agora se já passou disso.
    const volta = Math.max(agora, fimAnterior + almoco - intervalo);
    return { ...base, estado: "almoco", saida: volta + falta };
  }
  return { ...base, estado: "fora" };
}

// Qual é o próximo ponto a bater: chegar | almocar | voltar | casa | fim
function proximoPonto({ livre, almoco, estado, intervalo, saida, completo }, agora) {
  // No modo manual o dia não fecha: dá para voltar e sair quantas vezes quiser.
  if (completo) return !livre ? "fim" : estado === "trabalhando" ? "casa" : "voltar";
  if (estado === "trabalhando") return !almoco || intervalo > 0 || (saida != null && agora >= saida) ? "casa" : "almocar";
  return { almoco: "voltar", fora: "voltar" }[estado] || "chegar";
}

module.exports = { calcularDia, proximoPonto, hhmm };
