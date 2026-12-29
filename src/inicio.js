// Iniciar junto com o computador: o mesmo atalho que o instalador de cada sistema cria.
const fs = require("node:fs");
const path = require("node:path");
const { app, shell } = require("electron");

const LINUX = process.platform === "linux";
const atalho = () => LINUX
  ? path.join(app.getPath("appData"), "autostart/relogio-ponto.desktop")
  : path.join(app.getPath("appData"), "Microsoft/Windows/Start Menu/Programs/Startup/Relógio de Ponto.lnk");

const iniciaSozinho = () => fs.existsSync(atalho());

// Devolve false se o sistema recusar.
function mudarInicio(ligar) {
  if (ligar === iniciaSozinho()) return true;
  try {
    if (!ligar) fs.rmSync(atalho());
    else if (LINUX) {
      const exec = [process.execPath, ...(app.isPackaged ? [] : [app.getAppPath()])].map((p) => `"${p}"`).join(" ");
      fs.mkdirSync(path.dirname(atalho()), { recursive: true });
      fs.writeFileSync(atalho(), `[Desktop Entry]\nType=Application\nName=Relógio de Ponto\nExec=${exec}\n`);
    } else return shell.writeShortcutLink(atalho(), { target: process.execPath, args: app.isPackaged ? "" : `"${app.getAppPath()}"` });
    return true;
  } catch {
    return false;
  }
}

module.exports = { iniciaSozinho, mudarInicio };
