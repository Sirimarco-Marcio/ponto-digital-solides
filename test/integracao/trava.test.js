require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario } = require("../apoio/cenario");

cenario("I3 trava: abre da lateral, clique em 500 ms não bate, em 1100 ms bate", {}, async (s) => {
  await s.ler();
  await s.recolher();
  assert.equal(s.estado().recolhido, true);
  await s.passar(2000);
  await s.abrir();
  await s.passar(500);
  await s.emoji();
  assert.equal(s.cliques, 0, "cliques em 500 ms");
  assert.equal(s.estado().travado, true);
  await s.passar(600);
  assert.equal(s.estado().travado, false);
  await s.emoji();
  assert.equal(s.cliques, 1);
});

cenario("I4 trava: ⏰ sem leitura só lê, trava 1 s e depois bate", {}, async (s) => {
  await s.emoji();
  assert.equal(s.cliques, 0, "cliques no ⏰");
  assert.equal(s.estado().lidoHoje, true);
  assert.equal(s.estado().travado, true);
  await s.passar(1100);
  await s.emoji();
  assert.equal(s.cliques, 1);
});

cenario("I5 trava: histórico 503 sem leitura hoje, o 1º clique lê e o 2º bate", { solides: { modo: "503" } }, async (s) => {
  await s.emoji();
  assert.equal(s.cliques, 0, "cliques no 1º");
  assert.equal(s.pedidos, 1);
  assert.equal(s.estado().semHistorico, true);
  await s.passar(1100);
  await s.emoji();
  assert.equal(s.cliques, 1);
});

cenario("I37 👆 e o histórico voltou com a chegada batida no celular: não bate, depois pergunta a saída", { solides: { modo: "503" } }, async (s) => {
  await s.emoji();
  await s.passar(1100);
  s.solides.modo = "ok";
  s.solides.dias["2026-12-29"] = [["07:30", "", "TRABALHANDO"]];
  await s.emoji();
  assert.equal(s.cliques, 0);
  assert.equal(s.balao().titulo, "Ponto não registrado");
  assert.equal(s.balao().aviso, "O histórico da Sólides voltou. Confira os pontos e clique de novo.");
  await s.passar(1100);
  await s.emoji();
  assert.equal(s.balao().titulo, "Que saída é esta?");
  assert.equal(s.cliques, 0);
});
