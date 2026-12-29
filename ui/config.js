const el = (id) => document.getElementById(id);
const TEMPOS = ["jornada", "almoco", "limiteAlmoco"];
const paraHora = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const paraMin = (t) => (t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : -1);
const travar = () => (el("jornada").disabled = el("seguirSolides").checked);

relogio.lerConfig().then((c) => {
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

el("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const erro = await relogio.salvarConfig({
    seguirSolides: el("seguirSolides").checked,
    iniciarSozinho: el("iniciarSozinho").checked,
    ...Object.fromEntries(TEMPOS.map((t) => [t, paraMin(el(t).value)])),
    avisos: el("avisos").value.split(/[\s,;]+/).filter(Boolean).map(Number),
    recolher: Number(el("recolher").value),
    tela: el("tela").value,
  });
  el("erro").textContent = erro || "";
});
