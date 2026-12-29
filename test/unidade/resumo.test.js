const test = require("node:test");
const assert = require("node:assert/strict");
const { resumoDoDia } = require("../../src/resumo");
test("U36 o intervalo do almoço aparece como almoço", () => {
  const dia = { previsto: 480, pontos: [{ tipo: "TRABALHANDO", entrada: 482, saida: 818 }, { tipo: "TRABALHANDO", entrada: 880, saida: null }] };
  assert.deepEqual(resumoDoDia(dia, 1024.5).map((l) => `${l.texto} ${l.tempo}`), [
    "08:02 → 13:38 5h36", "almoço 1h02", "14:40 → agora 2h24", "Trabalhado 8h00",
  ]);
});
test("sem pontos, sem linhas", () => assert.deepEqual(resumoDoDia(undefined, 600), []));
test("saldos do dia, semana e acumulado, com falta destacada", () => {
  const { saldos } = require("../../src/resumo");
  const d = (data, saldo, marca = "") => ({ data, saldo, marca, previsto: 480, pontos: [] });
  const hoje = { data: "2026-12-29", saldo: -480, marca: "", previsto: 480, pontos: [{ tipo: "TRABALHANDO", entrada: 480, saida: 720 }, { tipo: "TRABALHANDO", entrada: 780, saida: null }] };
  const l = saldos([d("2026-12-23", 13), d("2026-12-24", -480, "FALTA"), d("2026-12-28", 10), hoje], "2026-12-29", 1035);
  assert.deepEqual(l.colunas.map((x) => `${x.rotulo} ${x.valor}`), ["Dia +15min", "Semana +25min", "Acumulado -7h22"]);
  assert.equal(l.extra, "Acumulado desde 23/12 (1 falta)");
});
test("hoje só entra na semana depois de cumprir a jornada ou fechar o dia", () => {
  const { saldos } = require("../../src/resumo");
  const p = (entrada, saida) => ({ tipo: "TRABALHANDO", entrada, saida });
  const ver = (pontos, agora) => {
    const r = saldos([{ data: "2026-12-28", saldo: 16, marca: "", previsto: 480, pontos: [] }, { data: "2026-12-29", saldo: -480, marca: "", previsto: 480, pontos }], "2026-12-29", agora);
    return [...r.colunas.map((x) => `${x.rotulo} ${x.valor}`), r.extra];
  };
  assert.deepEqual(ver([p(481, null)], 601), ["Falta hoje 6h00", "Semana +16min", "Acumulado +16min", "Acumulado desde 28/12, sem contar hoje"]);
  assert.deepEqual(ver([p(480, 720), p(780, null)], 1030).slice(0, 2), ["Dia +10min", "Semana +26min"]);
  assert.deepEqual(ver([p(480, 720), p(780, 1000)], 1001).slice(0, 2), ["Dia -20min", "Semana -4min"]);
});
test("U36 só o almoço é almoço; o outro intervalo aparece como fora", () => {
  const p = (entrada, saida, motivo) => ({ tipo: "TRABALHANDO", entrada, saida, ...(motivo && { motivo }) });
  const linhas = resumoDoDia({ previsto: 480, pontos: [p(480, 540, "volto"), p(630, 720), p(780, null)] }, 840);
  assert.deepEqual(linhas.map((l) => `${l.texto} ${l.tempo}`), [
    "08:00 → 09:00 1h00", "fora 1h30", "10:30 → 12:00 1h30", "almoço 1h00", "13:00 → agora 1h00", "Trabalhado 3h30",
  ]);
  assert.deepEqual(linhas.map((l) => l.classe), ["", "pausa", "", "pausa", "", "total"]);
});
test("U36b o café, sem motivo, aparece como fora", () => {
  const p = (entrada, saida) => ({ tipo: "TRABALHANDO", entrada, saida });
  const linhas = resumoDoDia({ previsto: 480, pontos: [p(480, 600), p(615, 720), p(780, null)] }, 840);
  assert.deepEqual(linhas.map((l) => `${l.texto} ${l.tempo}`), [
    "08:00 → 10:00 2h00", "fora 15min", "10:15 → 12:00 1h45", "almoço 1h00", "13:00 → agora 1h00", "Trabalhado 4h45",
  ]);
});
