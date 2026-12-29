// Script que roda nas páginas da Sólides: preenche código e PIN, sem clicar em Acessar.
// Devolve "login" (falta entrar) ou "dentro".
const scriptPreencher = (conta) => `(() => {
  const conta = ${JSON.stringify(conta || {})};
  const logado = !!document.querySelector('a[href*="logout"]');
  const codigo = document.querySelector('input[name$="codigoEmpregador"]');
  const pin = document.querySelector('input[name$="pin"]') || document.querySelector('input[type="password"]');
  const naAbaColaborador = !!document.querySelector('input[name="btnLogin"]');
  if (!logado && !(codigo && pin && naAbaColaborador)) {
    const aba = document.querySelector('a[href*="loginForm:loginFuncionario"]');
    if (aba) aba.click();
    return "login";
  }
  if (codigo && pin && conta.pin) {
    for (const [campo, valor] of [[codigo, conta.codigo], [pin, conta.pin]]) {
      campo.value = valor;
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      campo.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  return logado ? "dentro" : "login";
})()`;
// Clica em Acessar com os campos já preenchidos. Com o reCAPTCHA à mostra não clica: quem responde é a pessoa.
// Devolve "clicou", "pessoa" ou "" (ainda não é a tela com código e PIN).
const scriptEntrar = `(() => {
  const botao = document.querySelector('input[name="btnLogin"]');
  const codigo = document.querySelector('input[name$="codigoEmpregador"]');
  const pin = document.querySelector('input[name$="pin"]') || document.querySelector('input[type="password"]');
  if (!botao || !codigo?.value || !pin?.value) return "";
  if (document.getElementById('captcha')?.offsetHeight) return "pessoa";
  botao.click();
  return "clicou";
})()`;
// Faixa no alto da página, para a pessoa saber por que esta janela abriu.
const scriptFaixa = (texto) => `(() => {
  let faixa = document.getElementById('aviso-do-relogio');
  if (!faixa) {
    faixa = document.createElement('div');
    faixa.id = 'aviso-do-relogio';
    faixa.setAttribute('role', 'status');
    faixa.style.cssText = 'position:sticky;top:0;z-index:2147483647;padding:12px 16px;background:#82297e;color:#fff;font:600 14px/20px "Segoe UI",sans-serif;text-align:center';
    document.body.prepend(faixa);
  }
  faixa.textContent = ${JSON.stringify(texto)};
})()`;
// O formulário de bater ponto fica num iframe do mesmo site.
const scriptPonto = (conta) => `(() => {
  const conta = ${JSON.stringify(conta || {})};
  const codigo = document.getElementById('codigoEmpregador');
  const pin = document.getElementById('codigoPin');
  if (!codigo || !pin || !conta.pin) return false;
  for (const [campo, valor] of [[codigo, conta.codigo], [pin, conta.pin]]) {
    campo.value = valor;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.dispatchEvent(new Event('change', { bubbles: true }));
  }
  return true;
})()`;

module.exports = { scriptPreencher, scriptEntrar, scriptFaixa, scriptPonto };
