// Trava de segurança: nenhum teste conversa com a rede de verdade.
const net = require("node:net");
const barrar = () => { throw new Error("teste tentou usar a rede"); };
net.Socket.prototype.connect = barrar;
globalThis.fetch = barrar;
