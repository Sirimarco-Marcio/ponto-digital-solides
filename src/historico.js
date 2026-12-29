// pontos.txt: uma linha por dia, para abrir e conferir.
const { hhmm } = require("./calculo");

function juntarDias(antigos, novos) {
  const mapa = new Map(antigos.map((d) => [d.data, d]));
  for (const d of novos) mapa.set(d.data, d);
  return [...mapa.values()].sort((a, b) => a.data.localeCompare(b.data));
}

// A leitura "deu certo" mas veio sem o que já se sabia: a página mudou de formato.
function mudouAPagina(antigos, novos) {
  const datas = new Set(antigos.map((d) => d.data));
  const emComum = novos.filter((d) => datas.has(d.data));
  const lidos = new Set(emComum.map((d) => d.data));
  const antes = antigos.filter((d) => lidos.has(d.data));
  // Um dia só não prova nada: o RH pode ter apagado o ponto dele.
  const sumiu = (tem) => antes.filter(tem).length > 1 && !emComum.some(tem);
  return sumiu((d) => d.pontos.length > 0) || sumiu((d) => d.previsto > 0);
}

function gerarTxt(dias) {
  const linhas = dias
    .filter((d) => d.pontos.length || d.previsto)
    .map((d) => {
      const pontos = d.pontos
        .map((p) => {
          const faixa = `${p.entrada == null ? "?" : hhmm(p.entrada)}-${p.saida == null ? "..." : hhmm(p.saida)}`;
          return p.tipo && p.tipo !== "TRABALHANDO" ? `${faixa} (${p.tipo.toLowerCase()})` : faixa;
        })
        .join("  ");
      const [a, m, dd] = d.data.split("-");
      const saldo = d.saldo == null ? "" : `  saldo ${d.saldo > 0 ? "+" : ""}${hhmm(d.saldo)}`;
      const total = d.pontos.reduce((s, p) => s + (p.entrada != null && p.saida != null ? p.saida - p.entrada : 0), 0);
      return `${dd}/${m}/${a}  ${pontos || d.marca || "sem pontos"}  total ${hhmm(total)}${saldo}`;
    });
  return linhas.join("\r\n") + "\r\n";
}

module.exports = { juntarDias, mudouAPagina, gerarTxt };
