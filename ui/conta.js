document.getElementById("form").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const erro = await relogio.salvarConta({
    codigo: document.getElementById("codigo").value,
    pin: document.getElementById("pin").value,
  });
  document.getElementById("erro").textContent = erro || "";
});
document.getElementById("manual").addEventListener("click", async () => {
  document.getElementById("erro").textContent = (await relogio.usarManual()) || "";
});
