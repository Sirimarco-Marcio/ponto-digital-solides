require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario, ponto, naTela, guardados, motivos, ids, incerto, titulos } = require("../apoio/cenario");

const trabalhando = () => ({ agora: "2026-12-29T12:00:00", solides: { dias: { "2026-12-29": [["08:00", "", "TRABALHANDO"]] } } });
const semResposta = () => ({ bater: incerto });

cenario("I6 incerto e o histórico não mostra: dúvida com 3 botões e não bate de novo", semResposta, async (s) => {
  await s.ler();
  await s.emoji();
  assert.equal(s.balao().titulo, "Não sei se registrou");
  assert.deepEqual(ids(s), ["registrou", "nao", "abrir"]);
  assert.equal(s.estado().duvida, "08:00");
  await s.passar(6 * 60000);
  await s.emoji();
  assert.equal(s.cliques, 1);
});

cenario("I7 incerto e o ponto aparece depois: registrado sozinho", semResposta, async (s) => {
  await s.ler();
  await s.emoji();
  await s.passar(45000);
  assert.equal(s.estado().duvida, "08:00", "dúvida antes de o ponto aparecer");
  s.registrar("08:00");
  await s.passar(16000);
  assert.equal(s.balao().titulo, "Ponto registrado");
  assert.equal(s.balao().aviso, "O ponto das 08:00 apareceu na Sólides.");
  assert.equal(s.estado().duvida, null);
  assert.deepEqual(await naTela(s), ["08:00"]);
  assert.equal(s.cliques, 1);
});

cenario("I8 ok atrasado de manhã não vira prova do incerto do almoço", {}, async (s) => {
  s.bater = async (o) => (o.aoClicar(), { tipo: "ok", msg: "", clicou: true });
  await s.ler();
  await s.emoji();
  await s.irPara("12:00");
  s.bater = incerto;
  const antes = s.baloes.length;
  await ponto(s, "almoco");
  s.registrar("08:00");
  await s.passar(6 * 60000);
  assert.equal(s.cliques, 2);
  assert.equal(s.estado().duvida, "12:00");
  assert.equal(titulos(s, antes).includes("Ponto registrado"), false, titulos(s, antes).join(" / "));
});

cenario("I9 \"Não registrou\": o clique seguinte bate na hora e o motivo antigo some", trabalhando, async (s) => {
  s.bater = incerto;
  await s.ler();
  await ponto(s, "almoco");
  await s.escolher("nao");
  assert.equal(s.balao().titulo, "Ponto não registrado");
  assert.equal(s.balao().aviso, "Clique no emoji para bater de novo.");
  assert.deepEqual(guardados(s), []);
  assert.deepEqual(motivos(s), []);
  s.bater = null;
  await ponto(s, "volto");
  assert.equal(s.cliques, 2);
  assert.deepEqual(motivos(s), [{ h: 720, motivo: "volto" }]);
});

cenario("I10 \"Registrou\": o ponto conta no dia e não pergunta de novo", semResposta, async (s) => {
  await s.ler();
  await s.emoji();
  await s.escolher("registrou");
  assert.equal(s.balao().titulo, "Ponto confirmado por você");
  assert.equal(s.estado().duvida, null);
  assert.deepEqual(await naTela(s), ["08:00"]);
  const antes = s.baloes.length;
  await s.passar(11 * 60000);
  assert.equal(titulos(s, antes).includes("Não sei se registrou"), false);
  assert.equal(guardados(s)[0].incerto, undefined);
});

cenario("I11 fechou durante o envio: reabre em dúvida e o clique não bate", () => ({
  bater: (o) => (o.aoClicar(), new Promise(() => {})),
}), async (s) => {
  await s.ler();
  await s.emoji();
  s.bater = null;
  await s.reiniciar();
  await s.passar(1100);
  assert.equal(s.estado().duvida, "08:00");
  await s.emoji();
  assert.equal(s.cliques, 1);
  assert.equal(s.balao().titulo, "Não sei se registrou");
  assert.match(s.balao().aviso, /Ponto das 08:00: O relógio fechou antes da resposta da Sólides\./);
});

cenario("I12 dúvida de ontem não impede bater hoje e fica no rodapé", () => ({
  arquivos: { "pontos-locais.json": { "2026-12-28": [{ h: 1082, viu: [], incerto: "A Sólides não respondeu a tempo." }] } },
  solides: { dias: { "2026-12-28": [] } },
}), async (s) => {
  await s.ler();
  await s.emoji();
  assert.equal(s.cliques, 1);
  assert.equal(s.estado().duvida, "28/12 18:02");
});

cenario("I13 recusa explícita: não guarda o ponto nem o motivo e libera novo clique", trabalhando, async (s) => {
  let noEnvio;
  s.bater = async (o) => {
    o.aoClicar();
    noEnvio = { pontos: guardados(s), motivos: motivos(s) };
    return { tipo: "recusado", msg: "PIN inválido", clicou: true };
  };
  await s.ler();
  await ponto(s, "almoco");
  assert.deepEqual(noEnvio, {
    pontos: [{ h: 720, viu: [480], incerto: "O relógio fechou antes da resposta da Sólides." }],
    motivos: [{ h: 720, motivo: "almoco" }],
  }, "guardado no momento do clique");
  assert.equal(s.balao().titulo, "Ponto não registrado");
  assert.equal(s.balao().aviso, "PIN inválido");
  assert.deepEqual(guardados(s), []);
  assert.deepEqual(motivos(s), []);
  s.bater = null;
  await ponto(s, "almoco");
  assert.equal(s.cliques, 2);
});

async function precisaJanela(s, registra) {
  let janela;
  s.bater = async (o) => {
    o.aoClicar();
    janela = s.novaJanela();
    return { tipo: "precisa-janela", msg: "", clicou: true, janela };
  };
  await s.ler();
  await s.emoji();
  if (registra) s.registrar("08:00");
  await s.fecharJanela(janela);
}

cenario("I14 precisa-janela: ao fechar, o ponto está no histórico", {}, async (s) => {
  await precisaJanela(s, true);
  assert.equal(s.balao().titulo, "Ponto registrado");
  assert.equal(s.estado().duvida, null);
});

cenario("I14 precisa-janela: ao fechar, o ponto não está e fica a dúvida", {}, async (s) => {
  await precisaJanela(s, false);
  assert.equal(s.balao().titulo, "Não sei se registrou");
  assert.equal(s.estado().duvida, "08:00");
});

cenario("I30 segundo clique com o ponto ainda sendo enviado: uma tentativa só", {
  bater: (o) => (o.aoClicar(), new Promise(() => {})),
}, async (s) => {
  await s.ler();
  await s.emoji();
  await s.passar(1100);
  await s.emoji();
  assert.equal(s.tentativas, 1);
});

for (const [apareceu, fim, titulo] of [[true, "o ponto apareceu", "Ponto registrado"], [false, "o ponto não apareceu", "Não sei se registrou"]]) {
  cenario(`I34 "Ver na Sólides" e fechar: ${fim}`, semResposta, async (s) => {
    await s.ler();
    await s.emoji();
    const abertas = s.logins;
    await s.escolher("abrir");
    assert.equal(s.logins - abertas, 1, "janelas abertas");
    if (apareceu) s.registrar("08:00");
    const antes = s.baloes.length;
    await s.fecharJanela(s.janelaSite());
    assert.equal(titulos(s, antes).at(-1), titulo);
    assert.equal(s.estado().duvida, apareceu ? null : "08:00");
  });
}

cenario("I35 reabre em dúvida com o ponto já no histórico: confere sozinho", semResposta, async (s) => {
  await s.ler();
  await s.emoji();
  s.registrar("08:00");
  const antes = s.baloes.length;
  await s.reiniciar();
  await s.passar(1100);
  assert.equal(titulos(s, antes).at(-1), "Ponto registrado");
  assert.equal(s.estado().duvida, null);
});

cenario("I36 dúvida de hoje aberta há mais de 10 min: o balão volta sozinho", semResposta, async (s) => {
  await s.ler();
  await s.emoji();
  await s.passar(61000);
  const antes = s.baloes.length;
  await s.passar(15 * 60000);
  assert.equal(titulos(s, antes).at(-1), "Não sei se registrou");
  assert.equal(s.cliques, 1);
});

cenario("I38 \"Não registrou\" com a janela da Sólides aberta: fecha a janela e libera o clique", {}, async (s) => {
  let janela;
  s.bater = async (o) => {
    o.aoClicar();
    janela = s.novaJanela();
    return { tipo: "precisa-janela", msg: "", clicou: true, janela };
  };
  await s.ler();
  await s.emoji();
  await s.passar(1100);
  await s.emoji(); // com a dúvida de hoje, o clique mostra o balão dela
  assert.equal(s.balao().titulo, "Não sei se registrou");
  await s.escolher("nao");
  assert.equal(janela.isDestroyed(), true, "janela da Sólides continua aberta");
  s.bater = null;
  await s.emoji();
  assert.equal(s.cliques, 2);
});

cenario("I39 \"Não registrou\" numa dúvida de ontem: manda pedir a correção", () => ({
  arquivos: { "pontos-locais.json": { "2026-12-28": [{ h: 1082, viu: [], incerto: "A Sólides não respondeu a tempo." }] } },
  solides: { dias: { "2026-12-28": [] } },
}), async (s) => {
  await s.ler();
  await s.escolher("nao");
  assert.equal(s.balao().aviso, "Se faltou esse ponto, peça a correção à sua empresa.");
  assert.deepEqual(guardados(s), []);
});
