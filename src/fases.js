// O que o relógio mostra em cada parte do dia: texto, tempo, cor e avisos.
// nota: 0 = vermelho, 1 = verde. alvo: minuto do dia que dispara os avisos.
const { hhmm } = require("./calculo");
const { PADRAO } = require("./config");

const EXTRA_VERMELHO = 30; // minutos de extra até ficar todo vermelho

const entre01 = (x) => Math.min(1, Math.max(0, x));
const parte = (de, ate, x) => (ate <= de ? 1 : entre01((x - de) / (ate - de)));

// Verde ao chegar, vermelho na metade da jornada (hora de almoçar) e assim fica até sair.
const notaDaManha = (inicio, previsto, agora, limite) => 1 - parte(inicio, Math.min(inicio + previsto / 2, limite), agora);

// valor em minutos; negativo = ainda falta, positivo = já passou.
function faseDoDia(conta, agora, destacado = false, { limiteAlmoco: limite, avisos } = PADRAO) {
  const { estado, previsto, saldo, saida, inicio, saiuEm, almoco, almocou } = conta;
  if (estado === "sem-entrada" || estado === "sem-jornada") return null;
  if (estado === "pausa")
    return { chave: "pausa", alvo: null, nota: 0.5, rotulo: `Fora desde ${hhmm(saiuEm)}`, valor: agora - saiuEm, semSinal: true };
  if (estado === "fora" || saida == null)
    return { chave: "fim", alvo: null, nota: 1 - entre01(Math.abs(saldo) / EXTRA_VERMELHO), rotulo: "Saldo do dia", valor: saldo, saldo: true };

  if (estado === "almoco") {
    const volta = saiuEm + almoco;
    return {
      chave: "almoco", alvo: volta, nota: 1 - parte(saiuEm, volta, agora),
      rotulo: `${agora >= volta ? "Volta era" : "Voltar às"} ${hhmm(volta)}`, valor: agora - volta,
    };
  }

  const paraSair = { rotulo: `${agora >= saida ? "Saída era" : "Sair às"} ${hhmm(saida)}`, valor: agora - saida };
  if (almoco && !almocou && agora < saida && inicio < limite) {
    const falta = limite - agora;
    const mostrarLimite = (falta > 0 && falta <= Math.max(0, ...avisos)) || (falta <= 0 && destacado);
    return {
      chave: "manha", alvo: limite, nota: notaDaManha(inicio, previsto, agora, limite),
      ...(mostrarLimite ? { rotulo: `${falta > 0 ? "Almoçar até" : "Limite do almoço"} ${hhmm(limite)}`, valor: -falta }
        // Só o trabalho que falta: o almoço tem a contagem dele.
        : { ...paraSair, valor: Math.min(0, saldo) }),
    };
  }
  const nota = agora < saida ? parte(conta.voltouEm, saida, agora) : 1 - entre01((agora - saida) / EXTRA_VERMELHO);
  return { chave: "saida", alvo: saida, nota, ...paraSair };
}

// Aviso que acabou de ser cruzado entre duas leituras da mesma fase: um dos avisos, 0 (deu a hora) ou null.
function avisoCruzado(antes, falta, avisos = PADRAO.avisos) {
  if (antes == null) return null;
  const cruzados = [...avisos, 0].filter((a) => antes > a && falta <= a);
  return cruzados.length ? Math.min(...cruzados) : null;
}

module.exports = { faseDoDia, avisoCruzado };
