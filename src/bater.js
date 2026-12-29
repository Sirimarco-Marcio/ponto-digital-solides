// Bate o ponto pela tela oficial, numa janela oculta, a pedido de um clique da pessoa.
// Clica em "Registrar" UMA vez e nunca tenta de novo: ponto repetido é registro oficial.
const { app, BrowserWindow } = require("electron");
const { scriptPonto } = require("./preencher");

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// O prazo menor é só para os testes.
const prazo = () => (!app.isPackaged && Number(process.env.RELOGIO_ESPERA_PONTO)) || 40000;

// Se a tela recarrega ou congela, a resposta do executeJavaScript nunca chega: toda chamada tem prazo.
function rodar(onde, codigo, ms) {
  let relogio;
  const demorou = new Promise((_, falhou) => (relogio = setTimeout(() => falhou(new Error("A tela da Sólides parou de responder.")), ms)));
  return Promise.race([onde.executeJavaScript(codigo, true), demorou]).finally(() => clearTimeout(relogio));
}

const LOGADO = `!!document.querySelector('a[href*="logout"]')`;
const PRONTO = `document.readyState === "complete" && !!window.jQuery && !!document.getElementById("registraPonto") && !!document.getElementById("codigoPin")`;

// Liga o vigia do envio e aquece a localização, que a página pede só na última hora.
const PREPARAR = `(async () => {
  const r = (window.__relogio = { clicou: false, envios: [], pedidos: 0, resposta: null, aviso: null });
  jQuery(document).ajaxSend((_, xhr, opt) => {
    if (!r.clicou) return; // resposta de envio antigo não prova nada
    r.pedidos++;
    if (/sincronizacaoPontos/.test(opt.url)) r.envios.push(xhr);
  });
  jQuery(document).ajaxComplete((_, xhr) => {
    if (!r.envios.includes(xhr) || r.resposta?.tipo === "ok") return;
    let d = xhr.responseJSON;
    try { d = d || JSON.parse(xhr.responseText); } catch {}
    const disse = !!d && typeof d === "object" && "sucesso" in d;
    const msg = d?.detalhes || d?.mensagem || "";
    r.resposta = d?.sucesso ? { tipo: "ok", msg: d.friendlyMessage || d.mensagem || "" }
      : disse && xhr.status < 500 ? { tipo: "recusado", msg }
      : { tipo: "incerto", msg: msg || "A Sólides não confirmou o registro." };
  });
  await new Promise((r) => { navigator.geolocation.getCurrentPosition(r, r, { timeout: 6000 }); setTimeout(r, 6500); });
  return true;
})()`;

// Guarda o que já estava na tela, para não confundir com a resposta ao clique.
const CLICAR = `(() => {
  const r = window.__relogio;
  if (!r) return false; // a tela recarregou: não é mais a que foi preparada
  r.modais = [...document.querySelectorAll(".modal")].filter((e) => e.getClientRects().length);
  r.toasts = [...document.querySelectorAll("#toast-container > *")];
  r.clicou = true;
  document.getElementById("registraPonto").click();
  return true;
})()`;

const SITUACAO = `(() => {
  const r = window.__relogio;
  if (!r) return { tipo: "incerto", msg: "A tela da Sólides recarregou depois do clique." };
  if (r.resposta) return r.resposta;
  const visivel = (e) => !!e && e.getClientRects().length > 0;
  const enviando = r.envios.some((x) => x.readyState < 4);
  const modalNovo = [...document.querySelectorAll(".modal")].some((e) => visivel(e) && !r.modais.includes(e));
  if (!enviando && (modalNovo || visivel(document.getElementById("cpf")))) return { tipo: "precisa-janela" };
  const t = [...document.querySelectorAll("#toast-container .toast-error, #toast-container .toast-warning")].find((e) => !r.toasts.includes(e));
  if (t && !r.aviso) r.aviso = { msg: t.innerText.trim(), em: performance.now() };
  // Com o envio feito, quem decide é a resposta dele.
  if (!r.aviso || r.envios.length || performance.now() - r.aviso.em < 3000) return null;
  return { tipo: r.pedidos ? "incerto" : "recusado", msg: r.aviso.msg };
})()`;

// Devolve { tipo, msg, clicou, janela }:
//   ok | recusado (não registrou) | incerto (pode ter registrado) | login | precisa-janela (janela fica aberta)
async function baterPonto({ ses, url, site, conta, aoClicar = () => {} }) {
  const j = new BrowserWindow({
    width: 1000, height: 720, show: false, autoHideMenuBar: true, title: "Sólides",
    webPreferences: { session: ses, backgroundThrottling: false },
  });
  const wc = j.webContents;
  let clicou = false;
  const fim = (tipo, msg = "") => {
    if (!j.isDestroyed()) j.destroy();
    return { tipo, msg, clicou };
  };
  const acharQuadro = () => wc.mainFrame.framesInSubtree.find((f) => f.url.startsWith(`${site}/`) && f.url.includes("/baterPonto/"));

  try {
    j.loadURL(url).catch(() => {}); // a Sólides redireciona no meio do carregamento
    // Até o clique nada foi enviado: se a tela recarregar no meio, dá para preparar de novo.
    let quadro = null;
    let abriu = false;
    for (let ate = performance.now() + 25000; !quadro && performance.now() < ate; ) {
      await esperar(500);
      const f = acharQuadro();
      if (!f || !(await rodar(f, PRONTO, 3000).catch(() => false))) continue;
      if (!abriu) ate = performance.now() + 30000;
      abriu = true;
      if (!(await rodar(f, PREPARAR, 8000).catch(() => false))) continue;
      const preencheu = await rodar(f, scriptPonto(conta), 3000).catch(() => null);
      if (preencheu === false) return fim("recusado", "Não consegui preencher código e PIN. Nada foi registrado.");
      if (preencheu) quadro = f;
    }
    if (!quadro) {
      const logado = abriu || (await rodar(wc, LOGADO, 3000).catch(() => true));
      return logado ? fim("recusado", "A tela de ponto não abriu. Nada foi registrado.") : fim("login");
    }

    aoClicar();
    clicou = true;
    if (!(await rodar(quadro, CLICAR, 10000))) {
      clicou = false;
      return fim("recusado", "A tela da Sólides recarregou antes do clique. Nada foi registrado.");
    }
    for (const ate = performance.now() + prazo(); performance.now() < ate; ) {
      await esperar(500);
      const s = await rodar(quadro, SITUACAO, 5000);
      if (s?.tipo === "precisa-janela") {
        j.show();
        return { tipo: s.tipo, msg: "", clicou, janela: j };
      }
      if (s) return fim(s.tipo, s.msg);
    }
    return fim("incerto", "A Sólides não respondeu a tempo.");
  } catch (e) {
    return clicou ? fim("incerto", e.message) : fim("recusado", `Nada foi registrado: ${e.message}`);
  }
}

module.exports = { baterPonto };
