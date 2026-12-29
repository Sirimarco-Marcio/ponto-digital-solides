// Preferências da pessoa. Tempos em minutos, menos "recolher" (segundos).
const PADRAO = {
  modo: "solides", // solides ou manual (pontos só neste computador)
  // Modo manual: cada empresa tem a própria jornada e os próprios pontos. dias: 0 = domingo.
  empresas: [{ id: "1", nome: "Minha empresa", jornada: 480, almoco: 60, dias: [1, 2, 3, 4, 5] }],
  seguirSolides: true, // usa a jornada que a Sólides informa para o dia
  jornada: 480, // vale quando seguirSolides está desligado
  almoco: 60, // 0 = não tira almoço
  limiteAlmoco: 14 * 60, // última hora para sair para almoçar
  avisos: [5, 3, 1], // minutos antes; na hora sempre avisa
  recolher: 60, // sem uso, até esconder na lateral
  tela: "auto", // só no Linux: auto, x11 ou wayland
};

const inteiro = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

// Devolve a mensagem de erro, ou null se está tudo certo.
function erroNaConfig(c) {
  if (!["solides", "manual"].includes(c?.modo)) return "Escolha como bater o ponto.";
  if (!Array.isArray(c.empresas) || !c.empresas.length) return "Cadastre pelo menos uma empresa.";
  for (const e of c.empresas) {
    const nome = typeof e?.nome === "string" ? e.nome.trim() : "";
    if (!nome || nome.length > 40) return "Dê um nome de até 40 letras para cada empresa.";
    if (!/^\w{1,40}$/.test(e.id)) return "Empresa inválida.";
    if (!inteiro(e.jornada, 30, 960)) return `${nome}: as horas por dia precisam ficar entre 30 min e 16h.`;
    if (!inteiro(e.almoco, 0, 240)) return `${nome}: o almoço precisa ficar entre 0 e 4h.`;
    if (!Array.isArray(e.dias) || !e.dias.every((d) => inteiro(d, 0, 6))) return `${nome}: escolha os dias de trabalho.`;
  }
  const unicos = (campo) => new Set(c.empresas.map(campo)).size === c.empresas.length;
  if (!unicos((e) => e.id) || !unicos((e) => e.nome.trim().toLowerCase())) return "Há duas empresas com o mesmo nome.";
  if (typeof c?.seguirSolides !== "boolean") return "Escolha de onde vem a jornada.";
  if (!inteiro(c.jornada, 60, 960)) return "A jornada precisa ficar entre 1h e 16h.";
  if (!inteiro(c.almoco, 0, 240)) return "O almoço precisa ficar entre 0 e 4h.";
  if (!inteiro(c.limiteAlmoco, 1, 1439)) return "Preencha o limite para sair para o almoço.";
  if (!Array.isArray(c.avisos) || !c.avisos.every((a) => inteiro(a, 1, 60))) return "Avisos: números de 1 a 60, separados por vírgula.";
  if (!inteiro(c.recolher, 5, 3600)) return "O tempo para esconder precisa ficar entre 5 e 3600 segundos.";
  if (!["auto", "x11", "wayland"].includes(c.tela)) return "Escolha o modo de tela.";
  return null;
}

const soCampos = (c) => Object.fromEntries(Object.keys(PADRAO).map((k) => [k, c?.[k] ?? PADRAO[k]]));

// Arquivo antigo, incompleto ou estragado: só o campo ruim volta ao padrão.
function completar(salvo) {
  const c = soCampos(salvo);
  const vale = (campo, valor) => !erroNaConfig({ ...PADRAO, [campo]: valor });
  // As empresas entram uma a uma: a inválida ou repetida fica de fora.
  const boas = [];
  for (const e of Array.isArray(c.empresas) ? c.empresas : []) if (vale("empresas", [...boas, e])) boas.push(e);
  c.empresas = boas.length ? boas : PADRAO.empresas;
  return Object.fromEntries(Object.entries(c).map(([k, v]) => [k, vale(k, v) ? v : PADRAO[k]]));
}

module.exports = { PADRAO, erroNaConfig, soCampos, completar };
