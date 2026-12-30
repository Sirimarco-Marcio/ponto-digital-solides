const el = (id) => document.getElementById(id);
const hm = (min, casas = 2) => {
  const a = Math.floor(Math.abs(min) + 1e-6);
  return `${String(Math.floor(a / 60)).padStart(casas, "0")}:${String(a % 60).padStart(2, "0")}`;
};
const hms = (min) => {
  const s = Math.round(Math.abs(min) * 60);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};
// O emoji mostra o próximo ponto a bater. O terceiro item troca a dica "Bater ponto: …".
const EMOJI = {
  chegar: ["🏢", "cheguei no trabalho"],
  almocar: ["🍽️", "saí para almoçar"],
  voltar: ["💻", "voltei"],
  casa: ["🏠", "fui embora para casa"],
  fim: ["😴", "dia fechado", "Dia fechado. Clique se voltou a trabalhar"],
  desconhecido: ["⏰", "pontos de hoje ainda não lidos", "Ler os pontos de hoje (não bate ponto)"],
  semHistorico: ["👆", "sem ver os pontos", "Bater ponto sem ver os pontos de hoje"],
};

relogio.aoMudar((e) => {
  const f = e.lidoHoje ? e.fase : null;
  let rotulo, tempo = "--:--", mini = "--:--";
  if (f) {
    const sinal = f.semSinal ? "" : f.valor >= 0 ? "+" : f.saldo ? "-" : "";
    rotulo = f.rotulo;
    tempo = sinal + hms(f.valor);
    mini = sinal + hm(f.valor, 1);
  } else rotulo = !e.lidoHoje ? (e.semHistorico ? "Sem ver os pontos" : "Clique para ler") : e.estado === "sem-entrada" ? "Sem entrada hoje" : "Dia sem jornada";
  // 0 = vermelho, 1 = verde, passando por laranja e amarelo.
  document.body.style.setProperty("--cor", f ? `hsl(${Math.round(f.nota * 135)} 85% 66%)` : "#f4f4f5");

  const lido = e.lidoEm
    ? new Date(e.lidoEm).toLocaleString("pt-BR", { ...(e.lidoHoje ? {} : { day: "2-digit", month: "2-digit" }), hour: "2-digit", minute: "2-digit" })
    : "nunca";
  el("rotulo").textContent = rotulo;
  el("tempo").textContent = tempo;
  el("rodape").textContent = e.batendo ? "Batendo ponto…" : e.baixando != null ? (e.baixando === 100 ? "Pronto para instalar" : `${e.voltando ? "Voltando" : "Atualizando"}… ${e.baixando}%`) : e.lendo ? "Lendo…" : e.duvida ? `Confirme ${e.duvida.includes("/") ? "" : "o ponto "}${e.duvida}` : e.precisaLogin ? "Clique para entrar" : e.erro ? e.foraDoAr.replace(" da Sólides", "") : e.empresa ? e.empresa : !e.lidoEm ? "Ainda não leu" : e.lidoHoje ? `Lido às ${lido}` : `Lido em ${lido}`;
  el("textos").title = e.empresa ? `${e.empresa}\nPontos anotados só neste computador` : `Última leitura: ${lido}${e.erro ? `\n${e.erro}` : ""}`;
  el("caixa").className = e.precisaLogin || e.erro || e.duvida ? "alerta" : "";

  document.body.className = e.recolhido ? "recolhido" : e.grande ? "grande" : "";
  el("mini").textContent = mini;
  el("tira").className = e.lado;
  el("nova").hidden = !e.versaoNova;

  const [emoji, nome, outra] = e.batendo ? ["⏳", "registrando"] : EMOJI[e.lidoHoje ? e.proximo : e.semHistorico ? "semHistorico" : "desconhecido"];
  if (el("ponto").textContent !== emoji) el("ponto").textContent = emoji;
  el("ponto").disabled = e.batendo || e.travado;
  const dica = outra || (e.batendo ? `Ponto: ${nome}` : `Bater ponto: ${nome}`);
  el("ponto").title = dica;
  el("ponto").setAttribute("aria-label", dica);
});

document.addEventListener("mousemove", () => relogio.mouse());
el("tira").addEventListener("mouseenter", () => relogio.mostrar());
el("tira").addEventListener("click", () => relogio.mostrar());

// Arrastar move (também pelo emoji); clique sem mover aciona.
let inicio = null, moveu = false;
const caixa = el("caixa");
caixa.addEventListener("pointerdown", (ev) => {
  if (ev.button !== 0) return;
  inicio = { x: ev.screenX, y: ev.screenY, ponto: !!ev.target.closest("#moldura"), travado: el("ponto").disabled };
  moveu = false;
  caixa.setPointerCapture(ev.pointerId);
  relogio.arrastar("inicio");
});
caixa.addEventListener("pointermove", (ev) => {
  if (!inicio) return;
  if (Math.hypot(ev.screenX - inicio.x, ev.screenY - inicio.y) > 5) moveu = true;
  if (moveu) relogio.arrastar("move");
});
caixa.addEventListener("pointerup", () => {
  if (!inicio) return;
  const { ponto, travado } = inicio;
  inicio = null;
  relogio.arrastar(moveu ? "fim" : "solta"); // sem soltar, ele acha que ainda está em uso e não recolhe
  if (moveu) return;
  if (ponto) { if (!travado) relogio.baterPonto(); }
  else relogio.clique();
});
caixa.addEventListener("pointercancel", () => {
  if (inicio) relogio.arrastar(moveu ? "fim" : "solta");
  inicio = null;
});
caixa.addEventListener("contextmenu", (ev) => { ev.preventDefault(); relogio.menu(); });
