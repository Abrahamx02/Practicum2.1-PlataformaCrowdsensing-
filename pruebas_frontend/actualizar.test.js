// La app instalada se pone al día sola: qué versión es más nueva, qué hacer con lo que dice el servidor y que no interrumpa a nadie.
import test from "node:test";
import assert from "node:assert/strict";
import { masNueva, quePedir } from "../frontend/js/actualizar.js";

test("6.10.0 es más nueva que 6.9.0", () => {
  assert.equal(masNueva("6.10.0", "6.9.0"), true); assert.equal(masNueva("6.9.0", "6.9.0"), false); assert.equal(masNueva("6.8.9", "6.9.0"), false);
  assert.equal(masNueva("7.0.0", "6.99.99"), true); assert.equal(masNueva("", "6.9.0"), false); assert.equal(masNueva("6.9.1", "6.9"), true);
});

test("se bajan archivos, se ofrece el instalador o no se hace nada", () => {
  const servidor = { version: "6.10.0", instalador_minimo: "6.9.0", paquete: "https://x/p.zip", huella: "a".repeat(64) };
  const yo = { actual: "6.9.0", instalada: "6.9.0", mala: "" };
  assert.equal(quePedir(servidor, yo), "bajar");
  assert.equal(quePedir({ ...servidor, version: "6.9.0" }, yo), "nada");
  assert.equal(quePedir(servidor, { ...yo, mala: "6.10.0" }), "nada", "una versión que no arrancó no se vuelve a poner");
  assert.equal(quePedir({ ...servidor, instalador_minimo: "6.10.0" }, yo), "instalar");
  assert.equal(quePedir({ ...servidor, paquete: undefined }, yo), "nada");
  assert.equal(quePedir(null, yo), "nada");
});
