require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario } = require("../apoio/cenario");

// O programa ainda vive um instante depois de a janela fechar: nada pode mexer nela nesse meio tempo.
cenario("I61 fechar com o relógio aberto da lateral não dá erro", {}, async (s) => {
  await s.ler();
  await s.recolher();
  await s.abrir();
  assert.equal(s.estado().recolhido, false);
  await s.fecharJanela(s.relogio());
  await s.passar(3000);
  assert.ok(s.saidas >= 1, "o programa fecha");
});

const quaseNaHora = { agora: "2026-12-29T16:54:50", solides: { dias: { "2026-12-29": [["08:00", "12:00"], ["13:00", null]] } } };
cenario("I62 fechar enquanto o relógio vibra não dá erro", quaseNaHora, async (s) => {
  await s.ler();
  const parado = s.relogio().getBounds().x;
  for (let i = 0; i < 200 && s.relogio().getBounds().x === parado; i++) await s.passar(100);
  assert.notEqual(s.relogio().getBounds().x, parado, "o relógio vibrou");
  await s.fecharJanela(s.relogio());
  await s.passar(3000);
});
