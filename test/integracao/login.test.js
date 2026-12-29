require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario, ponto, motivos } = require("../apoio/cenario");

cenario("I15 tela de ponto pede login sempre: uma janela só, sem laço", () => ({
  bater: async () => ({ tipo: "login", msg: "", clicou: false }),
}), async (s) => {
  await s.ler();
  await s.emoji();
  for (let i = 0; i < 4; i++) await s.login();
  assert.equal(s.logins, 1, "janelas de login");
  assert.equal(s.tentativas, 2);
  assert.equal(s.cliques, 0);
  assert.equal(s.balao().titulo, "Ponto não registrado");
  assert.equal(s.balao().aviso, "A Sólides pediu login de novo. Nada foi registrado. Clique no emoji para tentar outra vez.");
});

cenario("I16 sessão vencida: depois do login bate 1 vez, com o motivo escolhido antes", () => ({
  agora: "2026-12-29T12:00:00",
  solides: { dias: { "2026-12-29": [["08:00", "", "TRABALHANDO"]] } },
}), async (s) => {
  await s.ler();
  s.solides.modo = "login";
  await ponto(s, "volto");
  assert.equal(s.logins, 1);
  assert.equal(s.cliques, 0, "cliques antes de entrar");
  await s.login();
  assert.equal(s.cliques, 1);
  assert.deepEqual(motivos(s), [{ h: 720, motivo: "volto" }]);
  assert.equal(s.estado().estado, "pausa");
});

cenario("I40 login feito 4 min depois do clique: não bate e avisa", {}, async (s) => {
  await s.ler();
  s.solides.modo = "login";
  await s.emoji();
  assert.equal(s.logins, 1);
  await s.passar(4 * 60000);
  await s.login();
  assert.equal(s.cliques, 0);
  assert.equal(s.balao().titulo, "Ponto não registrado");
  assert.equal(s.balao().aviso, "O login demorou. Clique no emoji para bater.");
});

const semPontos = "<title> </title><h1>Outra tela</h1>"; // título em branco também não é a de login
const vencida = (entrada) => () => ({ agora: "2026-12-29T18:00:00", solides: { entrada, dias: { "2026-12-29": [["08:00", "12:00", "TRABALHANDO"]] } } });

for (const entrada of ["login", "estranha"]) {
  cenario(`I58 sessão vencida com uma página que não é a de login (entrada ${entrada}): pede para entrar, não diz fora do ar`, vencida(entrada), async (s) => {
    await s.ler();
    s.solides.html = semPontos;
    await s.ver();
    assert.deepEqual([s.estado().precisaLogin, s.estado().erro, s.logins], [true, null, 1]);
    s.solides.html = undefined;
    await s.login();
    assert.deepEqual([s.estado().precisaLogin, s.estado().erro], [false, null]);
    assert.equal(s.balao().titulo, "Pontos de hoje");
  });
}

cenario("I59 a página de pontos não abre logo depois do login: é fora do ar, e não pede para entrar de novo", vencida("estranha"), async (s) => {
  await s.ler();
  s.solides.html = semPontos;
  await s.ver();
  await s.login();
  await s.passar(11 * 60000);
  assert.deepEqual([s.estado().precisaLogin, s.logins], [false, 1]);
  assert.equal(s.estado().foraDoAr, "Histórico fora do ar");
});

cenario("I60 sem pontos e a entrada da Sólides não responde: fora do ar", vencida("falha"), async (s) => {
  await s.ler();
  s.solides.html = semPontos;
  await s.ver();
  assert.deepEqual([s.estado().precisaLogin, s.logins], [false, 0]);
  assert.equal(s.balao().titulo, "Histórico fora do ar");
});
