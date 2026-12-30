const el = (id) => document.getElementById(id);
// Cada etapa: o que escrever e os botões [ação, texto]; o primeiro é o de destaque.
const TELAS = {
  procurando: ({ voltando }) => ({ titulo: voltando ? "Procurando a versão anterior…" : "Procurando atualização…", barra: null }),
  "em-dia": ({ atual }) => ({
    titulo: "O relógio está atualizado", texto: `Você já usa a versão ${atual}, a mais nova.`, botoes: [["fechar", "Fechar"]],
  }),
  disponivel: ({ versao, atual }) => ({
    titulo: `Versão ${versao} disponível`, texto: `Você usa a ${atual}. Seus dados e pontos continuam.`,
    botoes: [["instalar", "Atualizar agora"], ["fechar", "Depois"]],
  }),
  voltar: ({ versao, atual }) => ({
    titulo: `Voltar para a versão ${versao}?`, texto: `Você usa a ${atual}. Seus dados e pontos continuam.`,
    botoes: [["voltar", "Voltar"], ["fechar", "Cancelar"]],
  }),
  "sem-anterior": ({ atual }) => ({
    titulo: "Não há versão anterior", texto: `Não encontrei uma versão antes da ${atual} que funcione com os seus dados.`, botoes: [["fechar", "Fechar"]],
  }),
  baixando: ({ versao, porcento = 0 }) => ({ titulo: `Baixando a versão ${versao}`, barra: porcento }),
  esperando: ({ versao, naSolides }) => ({
    titulo: `A versão ${versao} está pronta`,
    texto: naSolides ? "Termine o ponto e feche a janela da Sólides para eu instalar." : "Vou instalar assim que você terminar o ponto.", barra: 100,
  }),
  instalando: () => ({ titulo: "Instalando", texto: "O relógio vai fechar e abrir de novo sozinho em até 1 minuto.", barra: null }),
  // Com versão, o erro foi ao baixar ou instalar; sem ela, foi na procura.
  erro: ({ versao, erro, voltando }) => ({
    titulo: voltando ? "Não consegui voltar de versão" : "Não consegui atualizar", erro,
    texto: versao ? "O relógio continua funcionando." : "",
    botoes: voltando ? [[versao ? "voltar" : "anterior", "Tentar de novo"]]
      : versao ? [["instalar", "Tentar de novo"], ["navegador", "Baixar pelo navegador"]] : [["procurar", "Tentar de novo"]],
  }),
};

function pintar(estado) {
  const { titulo, texto = "", erro = "", barra, botoes = [] } = TELAS[estado.etapa](estado);
  el("titulo").textContent = titulo;
  el("texto").textContent = texto;
  el("erro").textContent = erro;
  el("erro").hidden = !erro;
  el("barra").hidden = barra === undefined;
  if (barra == null) el("barra").removeAttribute("value"); // sem porcentagem, a barra só se mexe
  else el("barra").value = barra;
  el("porcento").hidden = barra == null;
  el("porcento").textContent = barra == null ? "" : `${barra}%`;
  el("botoes").replaceChildren(...botoes.map(([acao, nome], i) => Object.assign(document.createElement("button"), {
    textContent: nome, className: i ? "leve" : "", onclick: () => relogio.atualizar(acao),
  })));
}

relogio.aoAtualizar(pintar);
relogio.lerAtualizacao().then(pintar);
