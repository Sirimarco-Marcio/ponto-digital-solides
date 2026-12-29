const test = require("node:test");
const assert = require("node:assert/strict");
const { escolherTela, argumentos } = require("../../src/tela");

test("automático usa X11 quando existe, senão Wayland", () => {
  assert.equal(escolherTela("auto", { DISPLAY: ":0" }), "x11");
  assert.equal(escolherTela("auto", { DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0" }), "x11");
  assert.equal(escolherTela("auto", { WAYLAND_DISPLAY: "wayland-0" }), "wayland");
  assert.equal(escolherTela(undefined, { DISPLAY: ":0" }), "x11");
});
test("a escolha da pessoa vence", () => {
  assert.equal(escolherTela("wayland", { DISPLAY: ":0" }), "wayland");
  assert.equal(escolherTela("x11", { WAYLAND_DISPLAY: "wayland-0" }), "x11");
});
test("troca a opção antiga em vez de repetir", () =>
  assert.deepEqual(argumentos(["/app", "--ozone-platform=x11"], "wayland", {}), ["/app", "--ozone-platform=wayland", "--lang=pt-BR"]));
