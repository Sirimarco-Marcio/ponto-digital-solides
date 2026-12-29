const el = (id) => document.getElementById(id);
const linha = (classe, a, b) => {
  const d = document.createElement("div");
  d.className = `linha ${classe}`;
  d.append(Object.assign(document.createElement("span"), { textContent: a }), Object.assign(document.createElement("b"), { textContent: b }));
  return d;
};
relogio.aoVerPontos(({ titulo, linhas, colunas = [], extra, aviso }) => {
  el("titulo").textContent = titulo;
  el("lista").replaceChildren(...linhas.map((l) => linha(l.classe, l.texto, l.tempo)));
  el("saldos").replaceChildren(...colunas.map((c) => {
    const d = document.createElement("div");
    d.className = c.classe;
    d.append(Object.assign(document.createElement("span"), { textContent: c.rotulo }), Object.assign(document.createElement("b"), { textContent: c.valor }));
    return d;
  }));
  el("extra").textContent = extra || "";
  el("aviso").textContent = aviso || "";
  relogio.tamanhoPontos(Math.ceil(el("balao").getBoundingClientRect().height));
});
document.addEventListener("click", () => relogio.fecharPontos());
