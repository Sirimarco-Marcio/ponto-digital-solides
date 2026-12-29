const test = require("node:test");
const assert = require("node:assert/strict");
const { bater, corrigir, comHoje, empresaDoDia, historico } = require("../../src/manual");
const { calcularDia, proximoPonto } = require("../../src/calculo");
const { saldos } = require("../../src/resumo");
const { PADRAO, erroNaConfig } = require("../../src/config");
const cfg = { ...PADRAO, modo: "manual", seguirSolides: false, dias: [1, 2, 3, 4, 5] };
const TER = "2026-12-29", SAB = "2026-12-26";
const baterTodos = (horas, data = TER) => horas.reduce((d, h) => bater(d, data, h, cfg), []);
const pares = (dias, data = TER) => dias.find((d) => d.data === data).pontos.map((p) => [p.entrada, p.saida]);

test("U39 cliques alternam entrada e saída", () => {
  assert.deepEqual(pares(baterTodos([480, 720, 780])), [[480, 720], [780, null]]);
  assert.equal(bater(baterTodos([480]), TER, 480, cfg), null, "dois cliques no mesmo minuto");
});
test("U39 saldo do dia usa a jornada; fim de semana é tudo extra", () => {
  assert.equal(baterTodos([480, 720, 780, 1030])[0].saldo, 10);
  assert.equal(baterTodos([480, 600], SAB)[0].saldo, 120);
  assert.equal(baterTodos([480])[0].saldo, null, "aberto não entra na conta");
});
test("U39 quatro pontos sem motivo fecham o dia, mas dá para bater de novo", () => {
  const prox = (horas, agora) => proximoPonto(calcularDia(baterTodos(horas)[0], agora, cfg), agora);
  assert.deepEqual([prox([480], 500), prox([480, 720], 730), prox([480, 720, 780], 800), prox([480, 720, 780, 900], 910), prox([480, 720, 780, 900, 960], 970)],
    ["almocar", "voltar", "casa", "fim", "casa"]);
});
test("U39 voltou depois do quarto ponto: hoje espera cumprir a jornada", () => {
  const ver = (horas, agora) => saldos(comHoje(baterTodos(horas), TER, cfg), TER, agora, cfg).colunas[0].rotulo;
  assert.equal(ver([480, 720, 780, 900], 910), "Dia");
  assert.equal(ver([480, 720, 780, 900, 960], 970), "Falta hoje");
});
test("U39 dia sem ponto mostra a jornada", () => {
  assert.equal(calcularDia(comHoje([], TER, cfg)[0], 470, cfg).estado, "sem-entrada");
  assert.equal(calcularDia(comHoje([], SAB, cfg)[0], 470, cfg).estado, "sem-jornada");
});
test("U39 corrigir troca o dia, ordena e apaga quando fica vazio", () => {
  const f = (entrada, saida = null) => ({ entrada, saida });
  const ok = corrigir([], "2026-12-28", [f(780, 1020), f(480, 720)], TER, 600, cfg);
  assert.deepEqual(pares(ok.dias, "2026-12-28"), [[480, 720], [780, 1020]]);
  assert.equal(ok.dias[0].saldo, 0);
  assert.deepEqual(corrigir(ok.dias, "2026-12-28", [], TER, 600, cfg).dias, []);
  assert.deepEqual(pares(corrigir([], TER, [f(480)], TER, 600, cfg).dias), [[480, null]]);
});
test("U39 corrigir recusa horário impossível", () => {
  const erro = (data, ...fs) => corrigir([], data, fs.map(([entrada, saida]) => ({ entrada, saida })), TER, 600, cfg).erro;
  assert.match(erro("2026-12-30", [1, 2]), /não chegou/);
  assert.match(erro("2026-12-28", [480, null]), /saída/);
  assert.match(erro("2026-12-28", [null, 480]), /entrada/);
  assert.match(erro("2026-12-28", [480, 470]), /depois/);
  assert.match(erro("2026-12-28", [480, 720], [700, 800]), /cruzam/);
  assert.match(erro(TER, [480, 700]), /ainda não chegou/);
  assert.match(erro("", [480, 700]), /dia/);
});

const A = { id: "a", nome: "Alfa", jornada: 480, almoco: 60, dias: [1, 3, 5] };
const B = { id: "b", nome: "Beta", jornada: 240, almoco: 0, dias: [2, 4] };
test("U39 a empresa do dia vem do dia da semana, da escolha ou do ponto aberto", () => {
  const qual = (livro, data, escolha) => empresaDoDia([A, B], livro, data, escolha).id;
  assert.equal(qual({}, "2026-12-28"), "a");
  assert.equal(qual({}, TER), "b");
  assert.equal(qual({}, TER, { data: TER, id: "a" }), "a");
  assert.equal(qual({}, TER, { data: "2026-12-28", id: "a" }), "b", "a escolha vale só no dia");
  assert.equal(qual({}, SAB), "a");
  assert.equal(qual({ a: { nome: "Alfa", dias: baterTodos([480]) } }, TER, { data: TER, id: "b" }), "a", "ponto aberto manda");
});
test("U39 histórico junta as empresas, sem misturar os saldos", () => {
  const livro = {
    a: { nome: "Alfa", dias: baterTodos([480, 720, 780, 1030], "2026-12-28") },
    b: { nome: "Beta", dias: baterTodos([480]) },
    c: { nome: "Gama", dias: baterTodos([480, 600], "2026-12-23") },
  };
  const h = historico(livro, [A, B], "2026-12", TER, 600);
  assert.deepEqual(h.linhas.map((l) => [l.data, l.nome, l.total, l.situacao]), [
    [TER, "Beta", 120, "em andamento"], ["2026-12-28", "Alfa", 490, ""], ["2026-12-23", "Gama (removida)", 120, ""]]);
  assert.deepEqual(h.resumo.map((r) => [r.nome, r.dias, r.saldo]).sort(), [["Alfa", 1, 10], ["Beta", 1, 0], ["Gama (removida)", 1, -360]]);
  assert.equal(historico(livro, [A, B], "2026-12", "2026-12-30", 600).linhas[0].situacao, "falta a saída");
  assert.deepEqual(historico(livro, [A, B], "2026-11", TER, 600).linhas, []);
});
test("U39 empresas são conferidas ao salvar", () => {
  const erro = (...empresas) => erroNaConfig({ ...PADRAO, empresas });
  assert.equal(erro(A, B), null);
  assert.match(erro(), /pelo menos uma/);
  assert.match(erro({ ...A, nome: " " }), /nome/);
  assert.match(erro(A, { ...B, nome: "alfa" }), /mesmo nome/);
  assert.match(erro({ ...A, jornada: 0 }), /Alfa: as horas/);
});
