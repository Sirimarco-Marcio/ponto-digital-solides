// Contas do dia. Tudo em minutos desde a meia-noite.
const { PADRAO } = require("./config");

const hhmm = (min) => {
  const a = Math.abs(Math.round(min));
  return `${min < 0 ? "-" : ""}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
};

// estado: sem-jornada | sem-entrada | trabalhando | almoco | pausa | fora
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
  let anterior = null; // último ponto fechado
  const intervalos = [];
  for (const p of pontos) {
    if (anterior && p.entrada > anterior.saida) {
      const min = p.entrada - anterior.saida;
      intervalos.push({ de: anterior.saida, min, motivo: anterior.motivo });
      intervalo += min;
    }
    if (p.saida == null) {
      aberto = p.entrada;
      break;
    }
    fechado += p.saida - p.entrada;
    anterior = p;
  }

  const almocoMarcado = pontos.some((p) => p.motivo === "almoco");
  let doAlmoco = intervalos.find((i) => i.motivo === "almoco");
  // Sem ninguém dizer qual foi, o almoço é o maior intervalo, se tiver pelo menos metade do tempo dele.
  if (!almocoMarcado && almoco) doAlmoco = intervalos.filter((i) => !i.motivo && i.min >= almoco / 2).sort((a, b) => b.min - a.min)[0];
  const almocou = !!doAlmoco;
  const almocado = doAlmoco?.min ?? 0;

  const saiuEm = anterior?.saida ?? null;
  const trabalhado = fechado + (aberto != null ? Math.max(0, agora - aberto) : 0);
  const falta = previsto - fechado;
  const almocoRestante = Math.max(0, almoco - almocado);

  const conta = (estado, saida = null) => ({
    estado, saida, completo: estado === "fora", almoco, almocou, almocado, almocoMarcado, almocoDe: doAlmoco?.de ?? null,
    previsto, trabalhado, intervalo, saldo: trabalhado - previsto, inicio: pontos[0]?.entrada, saiuEm, voltouEm: aberto,
  });

  if (!pontos.length) return conta(previsto ? "sem-entrada" : "sem-jornada");
  // Almoço conta o tempo configurado no mínimo: o que ainda não foi tirado empurra a saída.
  if (aberto != null) return conta("trabalhando", previsto ? Math.max(aberto, aberto + falta + almocoRestante) : null);
  const motivo = anterior.motivo;
  if (!previsto) return conta(motivo === "volto" || motivo === "almoco" ? "pausa" : "fora");
  if (motivo === "volto") return conta("pausa", agora + Math.max(0, falta) + almocoRestante);
  // Sem motivo, sair devendo jornada e sem ter almoçado é o almoço.
  if (motivo === "almoco" || (!motivo && almoco && !almocou && falta > 0))
    return conta("almoco", Math.max(agora, saiuEm + almoco) + Math.max(0, falta));
  return conta("fora");
}

// Qual é o próximo ponto a bater: chegar | almocar | voltar | casa | fim
function proximoPonto({ almoco, almocou, estado, saida }, agora) {
  if (estado === "trabalhando") return !almoco || almocou || (saida != null && agora >= saida) ? "casa" : "almocar";
  return { almoco: "voltar", pausa: "voltar", fora: "fim" }[estado] || "chegar";
}

// Motivos oferecidos ao bater uma saída, o mais provável primeiro.
function opcoesDeSaida(conta, agora) {
  const opcoes = proximoPonto(conta, agora) === "almocar" ? ["almoco", "volto", "fim"] : ["fim", "volto", "almoco"];
  return opcoes.filter((o) => o !== "almoco" || (conta.almoco && !conta.almocoMarcado));
}

module.exports = { calcularDia, proximoPonto, opcoesDeSaida, hhmm };
