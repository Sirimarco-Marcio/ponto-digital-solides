const el = (id) => document.getElementById(id);
const TEMPOS = ["jornada", "almoco", "limiteAlmoco"];
const paraHora = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const paraMin = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : -1);
const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const novo = (tag, props) => Object.assign(document.createElement(tag), props);
const campo = (texto, entrada) => {
  const l = novo("label", { className: "campo" });
  l.append(texto, entrada);
  return l;
};
const cartoes = new Map(); // cartão na tela -> como ler a empresa dele

function adicionarEmpresa(e) {
  const nome = novo("input", { className: "nome", value: e.nome, maxLength: 40 });
  const jornada = novo("input", { type: "time", value: paraHora(e.jornada) });
  const almoco = novo("input", { type: "time", value: paraHora(e.almoco) });
  const dias = novo("div", { className: "dias" });
  const caixas = DIAS.map((dia, i) => {
    const x = novo("input", { type: "checkbox", checked: e.dias.includes(i) });
    const l = novo("label", {});
    l.append(x, dia);
    dias.append(l);
    return x;
  });
  const tirar = novo("button", { type: "button", className: "leve tirar", textContent: "Tirar empresa" });
  const cartao = novo("div", { className: "empresa" });
  cartao.append(campo("Empresa", nome), campo("Horas por dia", jornada), campo("Tempo de almoço", almoco), dias, tirar);
  tirar.addEventListener("click", () => {
    cartoes.delete(cartao);
    cartao.remove();
    mostrarTirar();
  });
  cartoes.set(cartao, () => ({
    id: e.id, nome: nome.value.trim(), jornada: paraMin(jornada.value), almoco: paraMin(almoco.value),
    dias: caixas.flatMap((x, i) => (x.checked ? [i] : [])),
  }));
  el("empresas").append(cartao);
  mostrarTirar();
  return nome;
}
const mostrarTirar = () => document.querySelectorAll(".tirar").forEach((b) => (b.hidden = cartoes.size < 2));
el("mais").addEventListener("click", () =>
  adicionarEmpresa({ id: `e${Date.now()}`, nome: "", jornada: 480, almoco: 60, dias: [] }).focus());

function travar() {
  const manual = el("modo").value === "manual";
  el("soSolides").hidden = el("soSolides2").hidden = manual;
  el("soManual").hidden = !manual;
  el("jornada").disabled = el("seguirSolides").checked;
}

relogio.lerConfig().then((c) => {
  el("modo").value = c.modo;
  c.empresas.forEach(adicionarEmpresa);
  el("seguirSolides").checked = c.seguirSolides;
  el("iniciarSozinho").checked = c.iniciarSozinho;
  for (const t of TEMPOS) el(t).value = paraHora(c[t]);
  el("avisos").value = c.avisos.join(", ");
  el("recolher").value = c.recolher;
  el("tela").value = c.tela;
  el("soLinux").hidden = !c.linux;
  travar();
});
el("seguirSolides").addEventListener("change", travar);
el("modo").addEventListener("change", travar);

el("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const erro = await relogio.salvarConfig({
    modo: el("modo").value,
    empresas: [...cartoes.values()].map((ler) => ler()),
    seguirSolides: el("seguirSolides").checked,
    iniciarSozinho: el("iniciarSozinho").checked,
    ...Object.fromEntries(TEMPOS.map((t) => [t, paraMin(el(t).value)])),
    avisos: el("avisos").value.split(/[\s,;]+/).filter(Boolean).map(Number),
    recolher: Number(el("recolher").value),
    tela: el("tela").value,
  });
  el("erro").textContent = erro || "";
});
