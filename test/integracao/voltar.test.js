require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario } = require("../apoio/cenario");

const VOLTAR = "Voltar uma versão…";
const naQuinta = (resto = {}) => () => ({
  empacotado: true, versao: "1.2.5",
  arquivos: { "atualizacao.json": { data: "2026-12-29", versao: "1.2.5" } },
  github: { tag: "v1.2.5", versoes: ["v1.2.5", "v1.2.4", "v1.2.3"] },
  ...resto,
});
const avisos = (s) => s.notificacoes.map((n) => n.title);
async function confirmar(s) {
  await s.clicarMenu(VOLTAR);
  await s.acao("voltar");
}
async function concluir(s) {
  s.downloads.at(-1)?.concluir();
  await s.passar(3000);
}

cenario("I63 \"Voltar uma versão\": mostra para qual vai e só baixa depois do sim", naQuinta(), async (s) => {
  await s.clicarMenu(VOLTAR);
  const { etapa, versao, atual, aberta } = s.tela();
  assert.deepEqual({ etapa, versao, atual, aberta }, { etapa: "voltar", versao: "1.2.4", atual: "1.2.5", aberta: true });
  assert.equal(s.downloads.length, 0, "baixou sem perguntar");
  await s.acao("fechar");
  await s.passar(5000);
  assert.deepEqual([s.downloads.length, s.tela().aberta], [0, false]);
});

cenario("I63 sem versão anterior: diz isso", naQuinta({ github: { tag: "v1.2.5", versoes: ["v1.2.5"] } }), async (s) => {
  await s.clicarMenu(VOLTAR);
  assert.equal(s.tela().etapa, "sem-anterior");
});

cenario("I63 sem internet: \"Tentar de novo\" procura a anterior, não a mais nova", naQuinta(), async (s) => {
  s.github.falha = true;
  await s.clicarMenu(VOLTAR);
  const { etapa, erro, versao, voltando } = s.tela();
  assert.deepEqual({ etapa, erro, versao, voltando }, { etapa: "erro", erro: "Confira a internet e tente de novo.", versao: undefined, voltando: true });
  s.github.falha = false;
  await s.acao("anterior");
  assert.deepEqual([s.tela().etapa, s.tela().versao], ["voltar", "1.2.4"]);
});

cenario("I64 confirmou: baixa a anterior, instala uma vez e fecha", naQuinta(), async (s) => {
  await confirmar(s);
  await s.acao("voltar"); // clique duplo
  assert.deepEqual(s.downloads.map((d) => d.versao), ["1.2.4"]);
  s.downloads[0].andar(40);
  await s.passar(1100);
  assert.deepEqual([s.estado().baixando, s.estado().voltando], [40, true]);
  await concluir(s);
  assert.deepEqual([s.instalacoes, s.saidas, s.tela().etapa], [1, 1, "instalando"]);
  const { instalando, recusada } = s.arquivo("atualizacao.json");
  assert.deepEqual({ instalando, recusada }, { instalando: "1.2.4", recusada: "1.2.5" });
});

cenario("I65 voltou: avisa uma vez e não insiste na versão recusada; numa mais nova, avisa", naQuinta(), async (s) => {
  await confirmar(s);
  await concluir(s);
  s.versao = "1.2.4";
  await s.reiniciar();
  await s.passar(11000);
  assert.deepEqual(s.notificacoes, [{ title: "O relógio voltou de versão", body: "Agora na versão 1.2.4." }]);
  await s.passar(2 * 86400000);
  assert.deepEqual(avisos(s), ["O relógio voltou de versão"], "insistiu na 1.2.5");
  assert.equal(s.estado().versaoNova, null);
  s.github.tag = "v1.2.6";
  await s.passar(86400000);
  assert.deepEqual(avisos(s).slice(1), ["Relógio de Ponto 1.2.6 disponível"]);
});

cenario("I65 voltou duas vezes: também não insiste na primeira recusada", naQuinta(), async (s) => {
  for (const versao of ["1.2.4", "1.2.3"]) {
    await confirmar(s);
    await concluir(s);
    s.versao = versao;
    await s.reiniciar();
  }
  assert.equal(s.arquivo("atualizacao.json").recusada, "1.2.5");
  await s.passar(2 * 86400000);
  assert.deepEqual(avisos(s), ["O relógio voltou de versão", "O relógio voltou de versão"]);
});

cenario("I65 voltou e mudou de ideia: \"Procurar atualização\" mostra a recusada e instala", naQuinta(), async (s) => {
  await confirmar(s);
  await concluir(s);
  assert.equal(s.arquivo("atualizacao.json").recusada, "1.2.5");
  s.versao = "1.2.4";
  await s.reiniciar();
  await s.clicarMenu("Procurar atualização");
  assert.deepEqual([s.tela().etapa, s.tela().versao], ["disponivel", "1.2.5"]);
  await s.acao("instalar");
  await concluir(s);
  assert.equal(s.downloads.at(-1).versao, "1.2.5");
  assert.equal(s.arquivo("atualizacao.json").recusada, undefined);
  s.versao = "1.2.5";
  await s.reiniciar();
  assert.equal(avisos(s).at(-1), "Relógio atualizado");
});

cenario("I66 não terminou de voltar: diz isso, e o clique mostra a tela de novo", naQuinta(), async (s) => {
  await confirmar(s);
  await concluir(s);
  await s.reiniciar();
  assert.deepEqual(s.notificacoes, [{ title: "Não consegui voltar de versão", body: "O relógio continua na versão 1.2.5. Clique para tentar de novo." }]);
  const { instalando, recusada } = s.arquivo("atualizacao.json");
  assert.deepEqual({ instalando, recusada }, { instalando: undefined, recusada: undefined });
  await s.clicarAviso("Não consegui voltar de versão");
  assert.deepEqual([s.tela().etapa, s.tela().versao], ["voltar", "1.2.4"]);
});

cenario("I66 a segunda volta não terminou: continua sem insistir na primeira recusada", naQuinta({
  versao: "1.2.4", arquivos: { "atualizacao.json": { data: "2026-12-29", versao: "1.2.3", instalando: "1.2.3", recusada: "1.2.5" } },
}), async (s) => {
  assert.deepEqual(avisos(s), ["Não consegui voltar de versão"]);
  await s.passar(2 * 86400000);
  assert.deepEqual(avisos(s), ["Não consegui voltar de versão"], "insistiu na 1.2.5");
});

cenario("I67 a versão confirmada é a que baixa, mesmo se a lista mudar depois", naQuinta(), async (s) => {
  await s.clicarMenu(VOLTAR);
  s.github.versoes = ["v1.2.5", "v1.2.3"];
  await s.acao("voltar");
  assert.deepEqual(s.downloads.map((d) => d.versao), ["1.2.4"]);
});

cenario("I67 voltou, tentou atualizar e o download falhou: continua sem insistir", naQuinta({
  versao: "1.2.4", arquivos: { "atualizacao.json": { data: "2026-12-29", versao: "1.2.4", recusada: "1.2.5" } },
}), async (s) => {
  await s.clicarMenu("Procurar atualização");
  await s.acao("instalar");
  s.downloads[0].falhar("o download parou");
  await s.passar(1100);
  assert.equal(s.tela().etapa, "erro");
  await s.reiniciar();
  await s.passar(2 * 86400000);
  assert.deepEqual(avisos(s), []);
});

cenario("I67 o download falha ao voltar: continua como estava, e \"Tentar de novo\" volta", naQuinta(), async (s) => {
  const antes = s.arquivo("atualizacao.json");
  await confirmar(s);
  s.downloads[0]?.falhar("o download parou");
  await s.passar(1100);
  const { etapa, erro, versao, voltando } = s.tela();
  assert.deepEqual({ etapa, erro, versao, voltando }, { etapa: "erro", erro: "Confira a internet e tente de novo.", versao: "1.2.4", voltando: true });
  assert.deepEqual(s.arquivo("atualizacao.json"), antes);
  assert.equal(s.estado().baixando, null);
  await s.acao("voltar");
  await concluir(s);
  assert.deepEqual([s.downloads.map((d) => d.versao), s.instalacoes], [["1.2.4", "1.2.4"], 1]);
});

cenario("I68 \"Procurar atualização\" e logo \"Voltar uma versão\": vale o último clique", naQuinta({ github: { tag: "v1.2.6", versoes: ["v1.2.6", "v1.2.5", "v1.2.4"] } }), async (s) => {
  let responder;
  s.github.espera = new Promise((r) => (responder = r));
  await s.clicarMenu("Procurar atualização");
  delete s.github.espera;
  await s.clicarMenu(VOLTAR);
  assert.equal(s.tela().etapa, "voltar");
  responder();
  await s.passar(1000);
  assert.deepEqual([s.tela().etapa, s.tela().versao], ["voltar", "1.2.4"], "a resposta atrasada trocou a tela");
});
