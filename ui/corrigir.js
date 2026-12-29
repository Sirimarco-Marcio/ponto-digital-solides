const el = (id) => document.getElementById(id);
const paraHora = (min) => (min == null ? "" : `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`);
const paraMin = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);

function adicionar({ entrada = null, saida = null } = {}) {
  const l = document.createElement("div");
  l.className = "linha";
  const campo = (nome, valor) => Object.assign(document.createElement("input"), { type: "time", value: paraHora(valor), ariaLabel: nome });
  const tirar = Object.assign(document.createElement("button"), { type: "button", textContent: "Tirar" });
  tirar.addEventListener("click", () => l.remove());
  l.append(campo("Entrada", entrada), "até", campo("Saída", saida), tirar);
  el("linhas").append(l);
}

async function abrir(dia) {
  const r = await relogio.lerDia(dia);
  el("empresa").replaceChildren(...r.empresas.map((e) => new Option(e.nome, e.id, false, e.id === r.id)));
  el("linhaEmpresa").hidden = r.empresas.length < 2;
  el("data").value = r.data;
  el("data").max = r.hoje;
  el("linhas").replaceChildren();
  r.pontos.forEach(adicionar);
  if (!r.pontos.length) adicionar();
  el("erro").textContent = "";
}
abrir();
const trocar = () => el("data").value && abrir({ data: el("data").value, id: el("empresa").value });
el("data").addEventListener("change", trocar);
el("empresa").addEventListener("change", trocar);
el("mais").addEventListener("click", () => adicionar());

el("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const pontos = [...document.querySelectorAll(".linha")].map((l) => {
    const [entrada, saida] = [...l.querySelectorAll("input")].map((i) => paraMin(i.value));
    return { entrada, saida };
  });
  el("erro").textContent = (await relogio.corrigirDia({ data: el("data").value, id: el("empresa").value, pontos })) || "";
});
