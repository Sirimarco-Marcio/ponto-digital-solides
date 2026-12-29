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

module.exports = { scriptPreencher, scriptPonto };
