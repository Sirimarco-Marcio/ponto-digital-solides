// Bate o ponto pela tela oficial, numa janela oculta, a pedido de um clique da pessoa.
// Clica em "Registrar" UMA vez e nunca tenta de novo: ponto repetido é registro oficial.
const { BrowserWindow } = require("electron");
const { scriptPonto } = require("./preencher");

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

const LOGADO = `!!document.querySelector('a[href*="logout"]')`;
const PRONTO = `document.readyState === "complete" && !!window.jQuery && !!document.getElementById("registraPonto") && !!document.getElementById("codigoPin")`;

// Liga o vigia do envio e aquece a localização, que a página pede só na última hora.
const PREPARAR = `(async () => {
  window.__relogio = null;
  jQuery(document).ajaxComplete((_, xhr, opt) => {
    if (!/sincronizacaoPontos/.test(opt.url)) return;
    let d = xhr.responseJSON;
    try { d = d || JSON.parse(xhr.responseText); } catch {}
    window.__relogio = d && d.sucesso
      ? { tipo: "ok", msg: d.friendlyMessage || d.mensagem || "" }
      : { tipo: d ? "recusado" : "incerto", msg: (d && (d.detalhes || d.mensagem)) || "Sem resposta da Sólides" };
  });
  await new Promise((r) => { navigator.geolocation.getCurrentPosition(r, r, { timeout: 6000 }); setTimeout(r, 6500); });
  return true;
})()`;
const CLICAR = `document.getElementById("registraPonto").click(); true`;
const SITUACAO = `(() => {
  if (window.__relogio) return window.__relogio;
  const visivel = (e) => !!e && e.getClientRects().length > 0;
  if ([...document.querySelectorAll(".modal")].some(visivel) || visivel(document.getElementById("cpf"))) return { tipo: "precisa-janela" };
  const t = document.querySelector("#toast-container .toast-error, #toast-container .toast-warning");
  return t ? { tipo: "recusado", msg: t.innerText.trim() } : null;
})()`;

// Devolve { tipo, msg, janela }:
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
    return { tipo, msg };
  };
  const acharQuadro = () => wc.mainFrame.framesInSubtree.find((f) => f.url.startsWith(`${site}/`) && f.url.includes("/baterPonto/"));

  try {
    j.loadURL(url).catch(() => {}); // a Sólides redireciona no meio do carregamento
    let quadro = null;
    for (let i = 0; i < 50 && !quadro; i++) {
      await esperar(500);
      const f = acharQuadro();
      if (f && (await f.executeJavaScript(PRONTO).catch(() => false))) quadro = f;
    }
    if (!quadro) {
      const logado = await wc.executeJavaScript(LOGADO).catch(() => true);
      return logado ? fim("recusado", "A tela de ponto não abriu. Nada foi registrado.") : fim("login");
    }
    await quadro.executeJavaScript(PREPARAR, true);
    if (!(await quadro.executeJavaScript(scriptPonto(conta)))) return fim("recusado", "Não consegui preencher código e PIN. Nada foi registrado.");

    clicou = true;
    aoClicar();
    await quadro.executeJavaScript(CLICAR, true);
    for (let i = 0; i < 80; i++) {
      await esperar(500);
      const s = await quadro.executeJavaScript(SITUACAO);
      if (s?.tipo === "precisa-janela") {
        j.show();
        return { ...s, janela: j };
      }
      if (s) return fim(s.tipo, s.msg);
    }
    return fim("incerto", "A Sólides não respondeu a tempo.");
  } catch (e) {
    return clicou ? fim("incerto", e.message) : fim("recusado", `Nada foi registrado: ${e.message}`);
  }
}

module.exports = { baterPonto };
