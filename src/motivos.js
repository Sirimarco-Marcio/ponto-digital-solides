// Motivo de cada saída. A Sólides não guarda isso: fica só neste computador.
const { deTrabalho } = require("./local");

const MOTIVOS = ["almoco", "volto", "fim"];
const MESMA_SAIDA = 3; // minutos
const PERTO = 10; // o relógio daqui e o da Sólides podem diferir um pouco

function anotar(lista, h, motivo) {
  const outros = lista.filter((x) => Math.abs(x.h - h) > (motivo ? MESMA_SAIDA : PERTO));
  return [...outros, ...(motivo ? [{ h, motivo }] : [])].sort((a, b) => a.h - b.h);
}

// Os pares mais próximos casam primeiro: cada motivo vale para uma saída só.
function comMotivos(dia, lista = []) {
  if (!dia) return dia;
  const pares = lista
    .flatMap((m) => dia.pontos.filter((p) => deTrabalho(p) && p.saida != null && Math.abs(p.saida - m.h) <= PERTO).map((p) => ({ p, m })))
    .sort((a, b) => Math.abs(a.p.saida - a.m.h) - Math.abs(b.p.saida - b.m.h));
  const doPonto = new Map();
  const usados = new Set();
  for (const { p, m } of pares) {
    if (doPonto.has(p) || usados.has(m)) continue;
    doPonto.set(p, m.motivo);
    usados.add(m);
  }
  return { ...dia, pontos: dia.pontos.map((p) => (doPonto.has(p) ? { ...p, motivo: doPonto.get(p) } : p)) };
}

module.exports = { MOTIVOS, anotar, comMotivos };
