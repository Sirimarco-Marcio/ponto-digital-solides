const el = (id) => document.getElementById(id);
const hora = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const duracao = (min) => `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
const comSinal = (min) => `${min > 0 ? "+" : min < 0 ? "-" : ""}${duracao(Math.abs(min))}`;
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dia = (data) => `${data.slice(8)}/${data.slice(5, 7)} ${SEMANA[new Date(`${data}T00:00:00Z`).getUTCDay()]}`;
const cel = (texto, classe = "") => Object.assign(document.createElement("td"), { textContent: texto, className: classe });
const cor = (min) => `n ${min < 0 ? "deve" : min > 0 ? "extra" : ""}`;
const linha = (...celulas) => {
  const tr = document.createElement("tr");
  tr.append(...celulas);
  return tr;
};

let dados = null;
function desenhar() {
  const filtro = el("empresa").value;
  const daEmpresa = (x) => !filtro || x.id === filtro;
  const resumo = dados.resumo.filter(daEmpresa);
  el("resumo").replaceChildren(...resumo.map((r) => linha(cel(r.nome), cel(r.dias, "n"), cel(duracao(r.total), "n"), cel(comSinal(r.saldo), cor(r.saldo)))));
  if (resumo.length > 1) {
    const soma = (campo) => resumo.reduce((s, r) => s + r[campo], 0);
    const total = linha(cel("Todas"), cel("", "n"), cel(duracao(soma("total")), "n"), cel(comSinal(soma("saldo")), cor(soma("saldo"))));
    total.style.fontWeight = 600;
    el("resumo").append(total);
  }
  const linhas = dados.linhas.filter(daEmpresa);
  el("linhas").replaceChildren(...linhas.map((l) => {
    const acao = document.createElement("td");
    acao.className = "n";
    if (dados.ativas.includes(l.id)) {
      const b = Object.assign(document.createElement("button"), { textContent: "Corrigir" });
      b.addEventListener("click", () => relogio.abrirCorrigir({ data: l.data, id: l.id }));
      acao.append(b);
    }
    const pontos = l.pontos.map((p) => `${hora(p.entrada)}–${p.saida == null ? "…" : hora(p.saida)}`).join("  ");
    return linha(cel(dia(l.data), "data"), cel(l.nome), cel(pontos), cel(duracao(l.total), "n"),
      l.situacao ? cel(l.situacao, "n falta") : cel(comSinal(l.saldo), cor(l.saldo)), acao);
  }));
  el("tabela").hidden = !linhas.length;
  el("vazio").hidden = !!linhas.length;
}
async function abrir(mes) {
  const antes = el("empresa").value;
  dados = await relogio.lerHistorico(mes);
  el("mes").value = dados.mes;
  el("mes").max = dados.mesAtual;
  el("empresa").replaceChildren(new Option("Todas", ""), ...dados.resumo.map((r) => new Option(r.nome, r.id)));
  if (dados.resumo.some((r) => r.id === antes)) el("empresa").value = antes;
  desenhar();
}
abrir();
el("mes").addEventListener("change", () => el("mes").value && abrir(el("mes").value));
el("empresa").addEventListener("change", desenhar);
relogio.aoMudarHistorico(() => abrir(el("mes").value));
