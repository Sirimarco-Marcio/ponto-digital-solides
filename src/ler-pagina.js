// Lê o HTML da "Apropriação de Horas" da Sólides e devolve os dias com os pontos.
const cheerio = require("cheerio");

const paraMin = (t) => {
  const m = /(-?)(\d{1,3}):(\d{2})/.exec(t || "");
  return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : null;
};

function lerPagina(html) {
  const $ = cheerio.load(html);
  const tabela = $("table.tt").first();
  if (!tabela.length) return null; // sem tabela = sessão expirada ou página diferente

  const dias = [];
  let dia = null;
  tabela.find("tr").each((_, tr) => {
    const linha = $(tr);
    const texto = linha.text().replace(/\s+/g, " ").trim();

    if (linha.hasClass("folhaponto-header")) {
      const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(texto);
      if (!m) return;
      const marca = /\(([^)]+)\)/.exec(texto);
      dia = { data: `${m[3]}-${m[2]}-${m[1]}`, marca: marca ? marca[1] : "", pontos: [], previsto: 0, saldo: null };
      dias.push(dia);
      return;
    }
    if (!dia) return;

    if (linha.hasClass("folhaponto-resumo")) {
      const campo = (nome) => paraMin((new RegExp(nome + ":\\s*(-?\\d{1,3}:\\d{2})").exec(texto) || [])[1]);
      dia.previsto = campo("Total Previsto") ?? 0;
      dia.saldo = campo("Saldo do dia");
      return;
    }

    const entrada = linha.find('input[name$=":entrada"]');
    if (!entrada.length) return;
    dia.pontos.push({
      tipo: linha.find("td").first().text().replace(/\s+/g, " ").trim(),
      entrada: paraMin(entrada.attr("value")),
      saida: paraMin(linha.find('input[name$=":saida"]').attr("value")),
    });
  });
  return dias.length ? dias : null;
}

module.exports = { lerPagina, paraMin };
