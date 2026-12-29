require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { pagina } = require("../apoio/solides-falsa");
const { cenario, naTela, ids } = require("../apoio/cenario");

const dias = { "2026-12-28": [["08:00", "17:00", "TRABALHANDO"]], "2026-12-29": [["08:00", "12:00", "TRABALHANDO"]] };
const salvos = (s) => s.arquivo("dados.json").dias.map((d) => [d.data, d.pontos.length]);

cenario("I27 a página mudou de formato: erro e os pontos salvos ficam", () => ({
  agora: "2026-12-29T12:30:00", solides: { dias: structuredClone(dias) },
}), async (s) => {
  await s.ler();
  s.solides.html = pagina(dias, "2026-12-29").replaceAll(":entrada", ":horaEntrada");
  await s.ver();
  assert.deepEqual(salvos(s), [["2026-12-28", 1], ["2026-12-29", 1]]);
  assert.equal(s.estado().erro, "a Sólides mudou a página de pontos");
  assert.equal(s.estado().foraDoAr, "A página da Sólides mudou");
  assert.deepEqual(await naTela(s), ["08:00", "12:00"]);
});

const empresa = (id, nome) => ({ id, nome, jornada: 360, almoco: 0, dias: [1, 2, 3, 4, 5] });

cenario("I28 um campo inválido na configuração: continua manual, com as empresas", {
  conta: false,
  config: { modo: "manual", recolher: 1, empresas: [empresa("1", "Alfa"), empresa("2", "Beta")] },
}, async (s) => {
  await s.passar(1100);
  assert.equal(s.estado().empresa, "Alfa");
  const menu = (await s.menu()).find((i) => i.label === "Empresa");
  assert.deepEqual(menu.submenu.map((i) => i.label), ["Alfa", "Beta"]);
});

cenario("I29 espera de 5 min depois de um ponto, também depois de reabrir", {}, async (s) => {
  await s.ler();
  await s.emoji();
  assert.equal(s.cliques, 1);
  const recusado = async (quando) => {
    await s.emoji();
    if (ids(s).includes("almoco")) await s.escolher("almoco"); // só quando o relógio pergunta a saída
    assert.equal(s.cliques, 1, quando);
    assert.equal(s.balao().titulo, "Ponto não registrado", quando);
    assert.equal(s.balao().aviso, "Você acabou de bater. Espere 5 min para bater outro.", quando);
  };
  await s.irPara("08:03");
  await recusado("na mesma execução");
  await s.reiniciar();
  await s.passar(1100);
  await recusado("depois de reabrir");
});

const foraDoAr = () => ({ agora: "2026-12-29T12:30:00", solides: { dias: structuredClone(dias) } });

cenario("I55 histórico fora do ar com pontos salvos: a explicação vai para a dica, sem frase no balão", foraDoAr, async (s) => {
  await s.ler();
  await s.passar(11000);
  s.solides.modo = "sem-tabela";
  await s.ver();
  const { titulo, aviso, dica, linhas } = s.balao();
  assert.equal(titulo, "Histórico fora do ar");
  assert.equal(aviso, "");
  assert.equal(dica, "Pontos salvos neste computador, lidos em 29/12/2026, 12:30.");
  assert.equal(linhas.length > 0, true);
});

cenario("I55 histórico fora do ar sem nada salvo: a frase continua no balão", { solides: { modo: "sem-tabela" } }, async (s) => {
  await s.ver();
  assert.equal(s.balao().aviso, "Ainda não há pontos salvos neste computador.");
  assert.equal(s.balao().dica, undefined);
});

cenario("I56 página sem os pontos: o diário guarda o título dela, para saber o que a Sólides mostrou", foraDoAr, async (s) => {
  s.solides.html = "<html><head><title> Manutenção\n programada </title></head><body>volte mais tarde</body></html>";
  await s.ver();
  assert.equal(s.estado().erro, "a página de pontos abriu sem os pontos");
  assert.match(s.diario(), /erro: a página de pontos abriu sem os pontos \(página "Manutenção programada"\)/);
});
