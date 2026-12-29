// Modo manual (PJ ou quem não usa a Sólides): os pontos ficam só neste computador.
const TIPO = "TRABALHANDO";

function previstoDoDia(data, cfg) {
  const [a, m, d] = data.split("-").map(Number);
  return cfg.dias.includes(new Date(Date.UTC(a, m - 1, d)).getUTCDay()) ? cfg.jornada : 0;
}

// Saldo nulo = ficou ponto aberto: não entra na semana até a pessoa corrigir.
function montarDia(data, pontos, cfg) {
  const previsto = previstoDoDia(data, cfg);
  const aberto = pontos.some((p) => p.saida == null);
  const total = pontos.reduce((s, p) => s + (p.saida ?? p.entrada) - p.entrada, 0);
  return { data, marca: "", pontos, previsto, saldo: aberto ? null : total - previsto };
}

const trocar = (dias, dia) => [...dias.filter((d) => d.data !== dia.data), ...(dia.pontos.length ? [dia] : [])]
  .sort((a, b) => a.data.localeCompare(b.data));

// Entrada e saída se alternam. Devolve null se já houve ponto neste minuto ou depois dele.
function bater(dias, data, minuto, cfg) {
  const pontos = (dias.find((d) => d.data === data)?.pontos || []).map((p) => ({ ...p }));
  const ultimo = pontos.at(-1);
  if (ultimo && minuto <= (ultimo.saida ?? ultimo.entrada)) return null;
  if (ultimo && ultimo.saida == null) ultimo.saida = minuto;
  else pontos.push({ tipo: TIPO, entrada: minuto, saida: null });
  return trocar(dias, montarDia(data, pontos, cfg));
}

// Troca os pontos de um dia pelos corrigidos. Devolve { erro } ou { dias }.
function corrigir(dias, data, faixas, hoje, agora, cfg) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || "") || Number.isNaN(Date.parse(data))) return { erro: "Escolha o dia." };
  if (data > hoje) return { erro: "Esse dia ainda não chegou." };
  const hora = (v) => Number.isInteger(v) && v >= 0 && v < 1440;
  const pontos = (Array.isArray(faixas) ? faixas : [])
    .filter((f) => f.entrada != null || f.saida != null)
    .map((f) => ({ tipo: TIPO, entrada: f.entrada, saida: f.saida ?? null }))
    .sort((a, b) => a.entrada - b.entrada);
  for (const [i, p] of pontos.entries()) {
    if (!hora(p.entrada)) return { erro: "Falta a hora de entrada em uma das linhas." };
    if (p.saida == null) {
      if (data !== hoje || i < pontos.length - 1) return { erro: "Falta a hora de saída em uma das linhas." };
    } else if (!hora(p.saida) || p.saida <= p.entrada) return { erro: "A saída precisa ser depois da entrada." };
    if (i && p.entrada < pontos[i - 1].saida) return { erro: "Há horários que se cruzam." };
    if (data === hoje && (p.saida ?? p.entrada) > agora) return { erro: "Há um horário que ainda não chegou." };
  }
  return { dias: trocar(dias, montarDia(data, pontos, cfg)) };
}

// Hoje aparece mesmo sem ponto, e sempre com a jornada configurada agora.
function comHoje(dias, hoje, cfg) {
  const pontos = dias.find((d) => d.data === hoje)?.pontos || [];
  return [...dias.filter((d) => d.data !== hoje), montarDia(hoje, pontos, cfg)].sort((a, b) => a.data.localeCompare(b.data));
}

// Qual empresa o relógio mostra: ponto aberto > escolha de hoje > dia da semana > primeira.
function empresaDoDia(empresas, livro, data, escolha) {
  const aberta = empresas.find((e) => livro[e.id]?.dias.find((d) => d.data === data)?.pontos.some((p) => p.saida == null));
  const escolhida = escolha?.data === data && empresas.find((e) => e.id === escolha.id);
  const semana = new Date(`${data}T00:00:00Z`).getUTCDay();
  return aberta || escolhida || empresas.find((e) => e.dias.includes(semana)) || empresas[0];
}

// Pontos de todas as empresas em um mês (AAAA-MM), do mais novo para o mais antigo.
// Empresa tirada das configurações continua aqui, com o nome que tinha.
function historico(livro, empresas, mes, hoje, agora) {
  const nomes = new Map([...Object.entries(livro).map(([id, l]) => [id, `${l.nome} (removida)`]), ...empresas.map((e) => [e.id, e.nome])]);
  const linhas = [];
  const resumo = [];
  for (const [id, nome] of nomes) {
    const dias = (livro[id]?.dias || []).filter((d) => d.data.startsWith(mes));
    let total = 0, saldo = 0;
    for (const d of dias) {
      const aberto = d.pontos.some((p) => p.saida == null);
      const fim = d.data === hoje ? agora : null;
      const t = d.pontos.reduce((s, p) => s + Math.max(0, (p.saida ?? fim ?? p.entrada) - p.entrada), 0);
      total += t;
      saldo += d.saldo ?? 0;
      linhas.push({ id, nome, data: d.data, pontos: d.pontos, total: t, saldo: d.saldo, situacao: !aberto ? "" : d.data === hoje ? "em andamento" : "falta a saída" });
    }
    if (dias.length || empresas.some((e) => e.id === id)) resumo.push({ id, nome, dias: dias.length, total, saldo });
  }
  linhas.sort((a, b) => b.data.localeCompare(a.data) || b.pontos[0].entrada - a.pontos[0].entrada);
  return { linhas, resumo };
}

module.exports = { empresaDoDia, historico, bater, corrigir, comHoje, previstoDoDia };
