// Linux: decide se o app desenha por X11 ou Wayland. Precisa ir na linha de comando,
// porque depois que o app começa as janelas já foram para um e o desenho iria para o outro.
const fs = require("node:fs");
const path = require("node:path");

const OPCAO = "--ozone-platform=";
const IDIOMA = "--lang=pt-BR";

// Automático: X11 sempre que houver, inclusive dentro do Wayland (XWayland), porque o Wayland
// não deixa o app escolher a posição nem ficar por cima. Sem X11, Wayland puro.
const escolherTela = (modo, env) => (modo === "x11" || modo === "wayland" ? modo : env.DISPLAY ? "x11" : "wayland");

const semTela = (args) => args.filter((a) => !a.startsWith(OPCAO) && a !== IDIOMA);

function argumentos(args, modo, env) {
  return [...semTela(args), OPCAO + escolherTela(modo, env), IDIOMA];
}

// Reabre o app com a tela certa. Devolve true se vai reabrir.
function prepararTela(app) {
  if (process.platform !== "linux" || process.argv.some((a) => a.startsWith(OPCAO))) return false;
  let modo = "auto";
  try {
    modo = JSON.parse(fs.readFileSync(path.join(app.getPath("userData"), "config.json"), "utf8")).tela;
  } catch {} // primeiro uso
  app.relaunch({ args: argumentos(process.argv.slice(1), modo, process.env) });
  app.exit(0);
  return true;
}

module.exports = { prepararTela, argumentos, semTela, escolherTela };
