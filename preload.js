const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("relogio", {
  aoMudar: (fn) => ipcRenderer.on("estado", (_, e) => fn(e)),
  arrastar: (fase) => ipcRenderer.send("arrastar", fase),
  mouse: () => ipcRenderer.send("mouse"),
  mostrar: () => ipcRenderer.send("mostrar"),
  clique: () => ipcRenderer.send("clique"),
  baterPonto: () => ipcRenderer.send("bater-ponto"),
  aoVerPontos: (fn) => ipcRenderer.on("pontos", (_, p) => fn(p)),
  tamanhoPontos: (altura) => ipcRenderer.send("tamanho-pontos", altura),
  fecharPontos: () => ipcRenderer.send("fechar-pontos"),
  menu: () => ipcRenderer.send("menu"),
  lerConfig: () => ipcRenderer.invoke("ler-config"),
  salvarConfig: (config) => ipcRenderer.invoke("salvar-config", config),
  salvarConta: (conta) => ipcRenderer.invoke("salvar-conta", conta),
});
