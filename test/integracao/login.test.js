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
