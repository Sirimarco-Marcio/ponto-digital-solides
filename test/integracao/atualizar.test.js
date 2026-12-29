require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario } = require("../apoio/cenario");

const NOVA = "Relógio de Ponto 1.2.2 disponível";
const empacotado = { empacotado: true };
const etapas = (s) => s.telas.map((t) => t.etapa).filter((e, i, todas) => e !== todas[i - 1]);

// O app instalado procura sozinho aos 10 s; o clique na notificação já é o pedido para baixar.
async function peloAviso(s) {
  await s.passar(11000);
  await s.clicarAviso(NOVA);
}
// Termina o download e dá o tempo de ler "Instalando" antes de o app fechar.
async function concluir(s) {
  s.downloads.at(-1)?.concluir();
  await s.passar(3000);
}

for (const [caso, github, esperado] of [
  ["há versão nova", { tag: "v1.2.2" }, { etapa: "disponivel", versao: "1.2.2", atual: "1.2.1" }],
  ["não há versão nova", { tag: "v1.2.1" }, { etapa: "em-dia", atual: "1.2.1" }],
  ["sem internet", { falha: true }, { etapa: "erro", erro: "Confira a internet e tente de novo." }],
]) {
  cenario(`I42 "Procurar atualização": ${caso}`, () => ({ github }), async (s) => {
    await s.clicarMenu("Procurar atualização");
    const tela = s.tela();
    assert.deepEqual(Object.fromEntries(Object.keys(esperado).map((k) => [k, tela[k]])), esperado);
    assert.equal(tela.aberta, true);
    assert.deepEqual(s.notificacoes, []);
    if (!github.falha) return;
    s.github.falha = false;
    await s.acao("procurar");
    assert.equal(s.tela().etapa, "disponivel", "depois de \"Tentar de novo\"");
  });
}

cenario("I43 clique na notificação: baixa com porcentagem, instala uma vez e fecha", empacotado, async (s) => {
  await peloAviso(s);
  assert.equal(s.tela().etapa, "baixando");
  for (const porcento of [10, 45]) {
    s.downloads[0].andar(porcento);
    await s.passar(1100);
  }
  s.downloads[0].concluir();
  await s.passar(1000);
  assert.equal(s.tela().etapa, "instalando");
  assert.equal(s.saidas, 0, "fechou antes de dar tempo de ler");
  await s.passar(3000);
  const porcentos = s.telas.filter((t) => t.etapa === "baixando").map((t) => t.porcento).filter((p) => p > 0);
  assert.deepEqual([...new Set(porcentos)], [10, 45]);
  assert.deepEqual(etapas(s), ["baixando", "instalando"]);
  assert.equal(s.instalacoes, 1);
  assert.equal(s.arquivo("atualizacao.json").instalando, "1.2.2");
  assert.equal(s.saidas, 1);
});

cenario("I44 download falha; \"Tentar de novo\" instala", empacotado, async (s) => {
  await peloAviso(s);
  s.downloads[0]?.falhar("o download parou");
  await s.passar(1100);
  assert.equal(s.tela().etapa, "erro");
  await s.acao("instalar");
  await concluir(s);
  assert.equal(s.tela().etapa, "instalando");
  assert.equal(s.downloads.length, 2);
  assert.equal(s.instalacoes, 1);
});

cenario("I45 dois cliques em \"Atualizar agora\": uma instalação", empacotado, async (s) => {
  await s.clicarMenu("Procurar atualização");
  assert.equal(s.tela().etapa, "disponivel");
  await s.acao("instalar");
  await s.acao("instalar");
  assert.equal(s.downloads.length, 1);
  await concluir(s);
  assert.equal(s.instalacoes, 1);
});

cenario("I46 fecha a tela no meio do download e reabre pelo menu: continua de onde está", empacotado, async (s) => {
  await peloAviso(s);
  assert.equal(s.tela().aberta, true, "tela aberta pelo aviso");
  s.downloads[0].andar(30);
  await s.fecharTela();
  s.downloads[0].andar(45);
  await s.passar(1100);
  assert.equal(s.estado().baixando, 45);
  const item = await s.clicarMenu("Atualizar para 1.2.2…");
  assert.notEqual(item.enabled, false, "item do menu desligado durante o download");
  const { etapa, porcento, aberta } = s.tela();
  assert.deepEqual({ etapa, porcento, aberta }, { etapa: "baixando", porcento: 45, aberta: true });
  assert.equal(s.downloads.length, 1);
  await concluir(s);
  assert.equal(s.instalacoes, 1);
});

const terminando = (versao) => ({
  empacotado: true,
  arquivos: { "atualizacao.json": { data: "2026-12-29", versao: "1.2.1", instalando: versao } },
});

cenario("I47 abre depois de atualizar: avisa uma vez só", () => ({ ...terminando("1.2.1"), github: { tag: "v1.2.1" } }), async (s) => {
  const aviso = { title: "Relógio atualizado", body: "Agora na versão 1.2.1." };
  assert.deepEqual(s.notificacoes, [aviso]);
  assert.equal(s.arquivo("atualizacao.json").instalando, undefined);
  await s.reiniciar();
  await s.passar(11000);
  assert.deepEqual(s.notificacoes, [aviso]);
});

cenario("I47 abre e a atualização não terminou: avisa, e o clique já baixa", () => terminando("1.2.2"), async (s) => {
  assert.deepEqual(s.notificacoes, [{ title: "A atualização não terminou", body: "O relógio continua na versão 1.2.1. Clique para tentar de novo." }]);
  assert.equal(s.arquivo("atualizacao.json").instalando, undefined);
  await s.clicarAviso("A atualização não terminou");
  assert.equal(s.tela().etapa, "baixando");
  assert.equal(s.downloads.length, 1);
});

cenario("I48 download termina com o ponto sendo batido: instala só depois do envio", empacotado, async (s) => {
  let responder;
  s.bater = (o) => (o.aoClicar(), new Promise((r) => (responder = r)));
  await s.ler();
  await peloAviso(s);
  await s.emoji();
  assert.equal(s.estado().batendo, true);
  await concluir(s);
  await s.passar(5000);
  assert.deepEqual([s.instalacoes, s.saidas], [0, 0], "instalou ou fechou durante o envio");
  s.registrar();
  responder({ tipo: "ok", msg: "", clicou: true });
  await s.passar(5000);
  assert.deepEqual([s.instalacoes, s.saidas], [1, 1]);
  assert.equal(s.tela().etapa, "instalando");
});

cenario("I49 download termina com a janela da Sólides aberta para terminar um ponto: instala só depois dela fechar", empacotado, async (s) => {
  let janela;
  s.bater = async (o) => {
    o.aoClicar();
    janela = s.novaJanela();
    return { tipo: "precisa-janela", msg: "", clicou: true, janela };
  };
  await s.ler();
  await peloAviso(s);
  await s.emoji();
  await concluir(s);
  await s.passar(5000);
  assert.deepEqual([s.instalacoes, s.saidas, janela.isDestroyed()], [0, 0, false], "fechou a janela da pessoa");
  s.registrar();
  await s.fecharJanela(janela);
  await s.passar(5000);
  assert.deepEqual([s.instalacoes, s.saidas], [1, 1]);
});

cenario("I50 a internet cai no meio do download: o motivo aparece em português", empacotado, async (s) => {
  await peloAviso(s);
  s.downloads[0].falhar("The operation was aborted due to timeout");
  await s.passar(1100);
  assert.equal(s.tela().erro, "Confira a internet e tente de novo.");
});
