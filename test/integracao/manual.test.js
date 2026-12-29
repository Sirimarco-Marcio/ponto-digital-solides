require("../apoio/sem-rede");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { novaPasta } = require("../apoio/simulador");
const { cenario, ponto } = require("../apoio/cenario");

const manual = { modo: "manual" };
const ontem = { data: "2026-12-28", marca: "", pontos: [{ tipo: "TRABALHANDO", entrada: 480, saida: 1020 }], previsto: 480, saldo: 60 };
const livro = { 1: { nome: "Minha empresa", dias: [ontem] } };
const cortado = JSON.stringify(livro).slice(0, 60);
const faixas = (s, data = "2026-12-29") =>
  s.arquivo("manual.json")?.["1"]?.dias.find((d) => d.data === data)?.pontos.map((p) => [p.entrada, p.saida]);

const segunda = { config: manual, conta: false, agora: "2026-12-28T08:00:00" };

cenario("I23 manual: chegada, almoço, volta, médico, volta e fim", segunda, async (s) => {
  const passos = [
    ["08:00", null, "trabalhando"], ["12:00", "almoco", "almoco"], ["13:00", null, "trabalhando"],
    ["15:00", "volto", "pausa"], ["16:30", null, "trabalhando"], ["18:00", "fim", "fora"],
  ];
  for (const [hora, motivo, estado] of passos) {
    await s.irPara(hora);
    await s.emoji();
    if (motivo) {
      assert.equal(s.balao().titulo, "Que saída é esta?", `pergunta às ${hora}`);
      await s.escolher(motivo);
    }
    assert.equal(s.estado().estado, estado, `estado às ${hora}`);
  }
  assert.deepEqual(faixas(s, "2026-12-28"), [[480, 720], [780, 900], [990, 1080]]);
  assert.equal(s.pedidos, 0);
  assert.equal(s.cliques, 0);
  const doDia = s.arquivo("manual.json");
  assert.deepEqual(s.arquivo("manual.json.copia"), doDia);
  s.pularRelogio(new Date("2026-12-29T08:00:00") - Date.now());
  await s.passar(1100);
  await s.emoji();
  assert.deepEqual(faixas(s), [[480, null]]);
  assert.deepEqual(s.arquivo("copias/manual-2026-12-29.json"), doDia);
});

const formaErrada = { 1: { nome: "Minha empresa", dias: "nenhum" } };

for (const [nome, ruim] of [["I24 manual.json cortado", cortado], ["I32 manual.json com forma errada", formaErrada]]) {
  cenario(`${nome}, com cópia: recupera e o ponto novo soma`, {
    config: manual, conta: false, arquivos: { "manual.json": ruim, "manual.json.copia": livro },
  }, async (s) => {
    assert.deepEqual(s.notificacoes, [{ title: "Recuperei os seus pontos", body: "O arquivo estava estragado e usei a cópia mais nova. Confira os últimos pontos." }]);
    await s.emoji();
    assert.deepEqual(faixas(s, "2026-12-28"), [[480, 1020]]);
    assert.deepEqual(faixas(s), [[480, null]]);
  });
}

cenario("I25 manual.json cortado sem cópia: começa novo e guarda o estragado", {
  config: manual, conta: false, arquivos: { "manual.json": cortado },
}, async (s) => {
  assert.deepEqual(s.notificacoes, [{ title: "O arquivo dos pontos estava estragado", body: "Guardei o arquivo estragado na pasta de dados. Comecei um novo." }]);
  await s.emoji();
  assert.deepEqual(faixas(s), [[480, null]]);
  const estragados = fs.readdirSync(s.pasta).filter((n) => n.startsWith("manual.json.estragado-"));
  assert.equal(estragados.length, 1);
  assert.equal(fs.readFileSync(path.join(s.pasta, estragados[0]), "utf8"), cortado);
});

cenario("I26 manual.json que não abre: não anota nem apaga", () => {
  const pasta = novaPasta();
  fs.mkdirSync(path.join(pasta, "manual.json"));
  fs.writeFileSync(path.join(pasta, "manual.json", "dentro.txt"), "fica");
  return { pasta, config: manual, conta: false };
}, async (s) => {
  await s.emoji();
  assert.equal(s.balao().titulo, "Não consegui abrir os seus pontos");
  assert.equal(s.balao().aviso, "Nada foi anotado. Feche o que estiver usando o arquivo e clique de novo.");
  assert.equal(fs.readFileSync(path.join(s.pasta, "manual.json", "dentro.txt"), "utf8"), "fica");
  assert.equal(fs.existsSync(path.join(s.pasta, "pontos-manual.txt")), false);
  // Liberado o arquivo, o clique seguinte lê de novo e soma ao que havia.
  fs.rmSync(path.join(s.pasta, "manual.json"), { recursive: true });
  fs.writeFileSync(path.join(s.pasta, "manual.json"), JSON.stringify(livro));
  await s.passar(1100);
  await ponto(s);
  assert.deepEqual(faixas(s, "2026-12-28"), [[480, 1020]]);
  assert.deepEqual(faixas(s), [[480, null]]);
});

cenario("I33 corrigir um dia com manual.json preso: nada gravado, nada apagado", {
  config: manual, conta: false, arquivos: { "manual.json": livro }, presos: ["manual.json"],
}, async (s) => {
  const resposta = await s.invocar("corrigir-dia", { data: "2026-12-29", id: "1", pontos: [{ entrada: 420, saida: 450 }] });
  s.soltar();
  assert.deepEqual(s.arquivo("manual.json"), livro);
  assert.equal(typeof resposta, "string", "a janela de correção recebe o motivo");
  assert.equal(fs.existsSync(path.join(s.pasta, "pontos-manual.txt")), false);
});
