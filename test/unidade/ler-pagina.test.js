const test = require("node:test");
const assert = require("node:assert/strict");
const { lerPagina } = require("../../src/ler-pagina");
const { gerarTxt, juntarDias } = require("../../src/historico");

// Mesma estrutura vista na página da Sólides (classes, nomes dos campos e textos).
const cab = (t) => `<tr class="folhaponto-header"><td></td><td>${t}</td></tr>`;
const ponto = (tipo, e, s) =>
  `<tr><td>${tipo}</td><td></td><td class="folhaponto-listpontos"><input type="text" name="x:listView:1:entrada" value="${e}" disabled><input type="text" name="x:listView:1:saida"${s ? ` value="${s}"` : ' value=""'} disabled></td><td>05:36</td></tr>`;
const resumo = (prev, saldo) =>
  `<tr class="folhaponto-resumo"><td></td><td>Trabalhadas:<b>05:36</b></td><td>Total de Intervalos: 00:00</td><td>Total Previsto:\n ${prev}</td><td>Saldo do dia:\n ${saldo}</td></tr>`;
const html = `<main><table class="tt"><tr><th>AÇÃO</th></tr>
${cab("24/12/2026 - Quinta (FALTA)")}${resumo("08:00", "-08:00")}
${cab("27/12/2026 - Domingo")}${resumo("", "00:00")}
${cab("28/12/2026 - Segunda")}${ponto("TRABALHANDO", "08:02", "13:38")}${ponto("TRABALHANDO", "14:40", "")}${resumo("08:00", "-02:24")}
</table></main>`;

test("lê pontos, previsto, saldo e marca", () => {
  const [falta, domingo, hoje] = lerPagina(html);
  assert.deepEqual([falta.data, falta.marca, falta.saldo], ["2026-12-24", "FALTA", -480]);
  assert.equal(domingo.previsto, 0);
  assert.deepEqual(hoje.pontos.map((p) => [p.entrada, p.saida]), [[482, 818], [880, null]]);
  assert.deepEqual([hoje.previsto, hoje.saldo], [480, -144]);
});
test("página de login não vira dado", () =>
  assert.equal(lerPagina('<form><input name="codigoEmpregador"></form>'), null));
test("txt: uma linha por dia, sem dias vazios, sem duplicar", () => {
  const dias = lerPagina(html);
  const txt = gerarTxt(juntarDias(dias, dias));
  assert.equal(txt.trim().split("\r\n").length, 2);
  assert.match(txt, /28\/12\/2026  08:02-13:38  14:40-\.\.\.  total 05:36  saldo -02:24/);
});
