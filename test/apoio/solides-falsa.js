// Sólides de mentira: a página de horas (para os dois tipos de teste) e, para o Electron, a tela de ponto.
const fs = require("node:fs");
const path = require("node:path");

const SITE = "https://app.tangerino.com.br";

const dataDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const horaDe = (d) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

// dias: { "2026-12-29": [["08:00", "12:00", "TRABALHANDO"]] }. Hoje sempre aparece, mesmo sem ponto.
function pagina(dias, hoje, previsto = "08:00") {
  const todos = { [hoje]: [], ...dias };
  const linhas = Object.keys(todos).sort().map((data) =>
    `<tr class="folhaponto-header"><td></td><td>${data.split("-").reverse().join("/")}</td></tr>` +
    todos[data].map(([e, s, tipo = "TRABALHANDO"], i) =>
      `<tr><td>${tipo}</td><td><input name="x:listView:${i}:entrada" value="${e}" disabled><input name="x:listView:${i}:saida" value="${s || ""}" disabled></td></tr>`).join("") +
    `<tr class="folhaponto-resumo"><td>Total Previsto: ${previsto}</td><td>Saldo do dia: 00:00</td></tr>`);
  return `<!doctype html><meta charset="utf-8"><a href="/logout">sair</a><table class="tt">${linhas.join("")}</table>`;
}

// Fecha o ponto aberto ou abre um novo, como a Sólides faz.
function registrar(dias, data, hora) {
  const lista = (dias[data] ||= []);
  const ultimo = lista.filter((p) => !p[2] || p[2] === "TRABALHANDO").at(-1);
  if (ultimo && !ultimo[1]) ultimo[1] = hora;
  else lista.push([hora, "", "TRABALHANDO"]);
}

const LOGIN = `<!doctype html><meta charset="utf-8"><form><input name="loginForm:codigoEmpregador"><input name="pin" type="password"></form>`;

// O login como na Sólides: abre na aba do empregador, e a do colaborador é outra página. O reCAPTCHA vem escondido.
const telaDeLogin = (aba, l) => `<!doctype html><meta charset="utf-8"><title>Sólides</title>
<style>.disabled-element { display: none !important; }</style>
<a href="/Tangerino/pages/LoginPage?aba=loginForm:loginFuncionario">Colaborador</a>
<form onsubmit="return false">${aba ? '<input name="loginForm:codigoEmpregador"><input name="loginForm:pin" type="password">' : '<input name="login"><input name="password" type="password">'}
<div id="captcha" class="${l.captcha ? "" : "disabled-element"}" style="height:78px">Não sou um robô</div>
<input type="submit" name="btnLogin" value="Acessar"></form>
<script>document.querySelector('[name=btnLogin]').onclick = async () => {
  const campo = (n) => document.querySelector('[name="' + n + '"]')?.value || "";
  const r = await fetch("/Tangerino/entrar?codigo=" + campo("loginForm:codigoEmpregador") + "&pin=" + campo("loginForm:pin"));
  location.href = r.ok ? "/Tangerino/" : "/Tangerino/pages/LoginPage?aba=loginForm:loginFuncionario";
};</script>`;

const telaDeDentro = `<!doctype html><meta charset="utf-8"><a href="/logout">sair</a>
<iframe src="/Tangerino/baterPonto/" style="width:600px;height:400px"></iframe>`;

// cenario: { resposta: { status, corpo }, atraso, mudo, antigo, semEnvio, outroAjax, toastAntes, toastNovo, modalAntes, modalNovo,
//   recarregaAntes (a tela recarrega uma vez, antes do clique), recarregaDepois (recarrega no clique), congela (a tela para de responder no clique) }
const quadro = (cenario) => `<!doctype html><meta charset="utf-8">
<script src="/Tangerino/baterPonto/jquery.js"></script>
<input id="codigoEmpregador"><input id="codigoPin"><button id="registraPonto">Registrar</button><div id="toast-container"></div>
<script>
  navigator.geolocation.getCurrentPosition = (ok) => ok({});
  const C = ${JSON.stringify(cenario)};
  const campo = (id) => document.getElementById(id);
  const enviar = (origem) => jQuery.ajax({ url: "/Tangerino/baterPonto/sincronizacaoPontos", method: "POST",
    data: { origem, codigo: campo("codigoEmpregador").value, pin: campo("codigoPin").value } });
  const toast = (t) => campo("toast-container").insertAdjacentHTML("beforeend", '<div class="toast-error">' + t + "</div>");
  const modal = () => document.body.insertAdjacentHTML("beforeend", '<div class="modal" style="display:block">Comunicado</div>');
  // Como na Sólides, a localização demora: é nesse meio tempo que a tela recarrega.
  if (C.recarregaAntes) navigator.geolocation.getCurrentPosition = (ok) => setTimeout(() => ok({}), 3000);
  if (C.recarregaAntes && window.name !== "2") setTimeout(() => { window.name = "2"; location.reload(); }, 1500);
  if (C.antigo) enviar("antigo");
  if (C.toastAntes) toast(C.toastAntes);
  if (C.modalAntes) modal();
  campo("registraPonto").onclick = () => {
    if (C.toastNovo) toast(C.toastNovo);
    if (C.modalNovo) modal();
    if (C.outroAjax) jQuery.ajax({ url: "/Tangerino/baterPonto/outro" });
    if (!C.semEnvio) enviar("clique");
    if (C.recarregaDepois) setTimeout(() => location.reload(), 100);
    if (C.congela) setTimeout(() => { for (;;); }, 100);
  };
</script>`;

const SUCESSO = { status: 200, corpo: { sucesso: true, mensagem: "Ponto registrado" } };

// Atende os pedidos https interceptados no Electron.
function criar() {
  const falsa = {
    dias: {},
    cenario: {},
    foraDoAr: false, // a página de horas responde 503
    login: null, // { captcha, recusa, segura }: sessão vencida, até alguém entrar. A resposta espera a promessa segura
    entradas: [], // cada clique em Acessar
    envios: [], // corpo de cada envio feito pelo clique em Registrar
    fora: [], // pedidos a outro endereço
    desconhecidos: [],
  };
  const html = (corpo) => new Response(corpo, { headers: { "content-type": "text/html; charset=utf-8", date: new Date().toUTCString() } });
  let soltarAntigo = null;

  falsa.atender = async (pedido) => {
    const url = new URL(pedido.url);
    if (url.origin !== SITE) {
      falsa.fora.push(pedido.url);
      return new Response("", { status: 404 });
    }
    const c = falsa.cenario;
    const resposta = ({ status, corpo }) => new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });
    switch (url.pathname) {
      case "/Tangerino/pages/LoginPage": return html(falsa.login ? telaDeLogin(url.search.includes("loginFuncionario"), falsa.login) : LOGIN);
      case "/Tangerino/entrar":
        falsa.entradas.push(Object.fromEntries(url.searchParams));
        await falsa.login?.segura;
        if (falsa.login?.recusa) return new Response("", { status: 401 });
        falsa.login = null;
        return html("");
      case "/Tangerino/pages/apropriacao-horas":
        if (falsa.login) return html(LOGIN);
        return falsa.foraDoAr ? new Response("", { status: 503 }) : html(pagina(falsa.dias, dataDe(new Date())));
      case "/Tangerino/baterPonto/outro": return resposta({ status: 200, corpo: {} });
      case "/Tangerino/": return html(c.deslogado ? LOGIN : telaDeDentro);
      case "/Tangerino/baterPonto/": return html(quadro(c));
      case "/Tangerino/baterPonto/jquery.js":
        return new Response(fs.readFileSync(path.join(__dirname, "../../node_modules/jquery/dist/jquery.min.js")), { headers: { "content-type": "text/javascript" } });
      case "/Tangerino/baterPonto/sincronizacaoPontos": {
        const corpo = Object.fromEntries(new URLSearchParams(await pedido.text()));
        // O envio antigo só é respondido (com sucesso) quando o do clique chega, e o do clique fica sem resposta.
        if (corpo.origem === "antigo") return new Promise((r) => (soltarAntigo = () => r(resposta(SUCESSO))));
        falsa.envios.push(corpo);
        if (c.mudo) return new Promise(() => {});
        if (c.antigo) {
          soltarAntigo?.();
          return new Promise(() => {});
        }
        if (c.atraso) await new Promise((r) => setTimeout(r, c.atraso));
        const r = c.resposta || SUCESSO;
        if (r.corpo.sucesso) registrar(falsa.dias, dataDe(new Date()), horaDe(new Date()));
        return resposta(r);
      }
      default:
        falsa.desconhecidos.push(pedido.url);
        return new Response("", { status: 404 });
    }
  };
  return falsa;
}

module.exports = { SITE, pagina, registrar, criar, dataDe, horaDe };
