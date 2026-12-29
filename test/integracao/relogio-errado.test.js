require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const { cenario, ponto, naTela, naSolides } = require("../apoio/cenario");

// PC 5 min adiantado: 08:05 aqui é 08:00 na Sólides.
const adiantado = (extra = {}) => () => ({ agora: "2026-12-29T08:05:00", solides: { adiantado: -5 * 60000, ...extra } });

async function diaInteiro(s, conferir) {
  await s.ler();
  const passos = [["08:05"], ["12:05", "almoco"], ["13:05"], ["17:05", "fim"]];
  for (const [i, [hora, motivo]] of passos.entries()) {
    if (i) await s.irPara(hora);
    await ponto(s, motivo);
    assert.equal(naSolides(s).length, i + 1, `pontos na Sólides depois do clique das ${hora}`);
    const tela = await naTela(s);
    assert.equal(tela.length, i + 1, `pontos no app depois do clique das ${hora}: ${tela.join(" ")}`);
    await conferir?.();
  }
  assert.equal(s.cliques, 4);
}

cenario("I1 relógio do PC 5 min adiantado: dia inteiro com a hora da Sólides", adiantado(), async (s) => {
  await diaInteiro(s);
  assert.deepEqual(naSolides(s), ["08:00", "12:00", "13:00", "17:00"]);
  assert.equal(Math.floor(s.estado().agora), 17 * 60, "hora do estado");
  await s.ver();
  assert.match(s.balao().aviso, /O relógio deste computador está 5 min adiantado\. Uso a hora da Sólides\./);
});

cenario("I2 relógio adiantado sem cabeçalho Date: nenhum ponto em dobro", adiantado({ semData: true }), async (s) => {
  await diaInteiro(s);
});

cenario("I31 o PC é acertado sem nova leitura: a hora continua a da Sólides e o aviso some", adiantado(), async (s) => {
  await s.ler();
  assert.equal(Math.floor(s.estado().agora), 8 * 60, "hora antes do acerto");
  s.pularRelogio(-5 * 60000);
  await s.passar(2000);
  assert.equal(Math.floor(s.estado().agora), 8 * 60, "hora depois do acerto");
  s.solides.modo = "falha"; // sem resposta nenhuma, o desvio não é medido de novo
  await s.ver();
  assert.doesNotMatch(s.balao().aviso, /relógio deste computador/);
});
