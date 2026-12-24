// Gestos de la app instalada: que valgan para una mano lenta o temblorosa y que no se disparen por accidente.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { direccionDelGesto, gestoCompleto, resistencia, velocidadFinal } from "../frontend/js/gestos.js";
import { tecladoAbierto } from "../frontend/js/teclado.js";

test("la direccion se decide recien cuando el dedo se movio lo suficiente", () => {
  assert.equal(direccionDelGesto(4, 3), null);
  assert.equal(direccionDelGesto(-30, 12), "izquierda");
  assert.equal(direccionDelGesto(30, -12), "derecha");
  assert.equal(direccionDelGesto(8, 40), "abajo");
  assert.equal(direccionDelGesto(8, -40), "arriba");
  assert.equal(direccionDelGesto(30, 25), "otro", "una diagonal no es ninguno: no se adivina");
});

test("un gesto lento vale igual que uno rapido, y uno corto y suave no hace nada", () => {
  assert.equal(gestoCompleto(130, 0, 120), true, "llego a la distancia, sin importar la velocidad");
  assert.equal(gestoCompleto(130, 0.02, 120), true);
  assert.equal(gestoCompleto(45, 0.6, 120), true, "corto pero rapido");
  assert.equal(gestoCompleto(45, 0.05, 120), false);
  assert.equal(gestoCompleto(12, 2, 120), false, "un toque con temblor no es un gesto");
});

test("quien regresa el dedo se arrepintio: no pasa nada", () => {
  assert.equal(gestoCompleto(150, -0.6, 120), false);
  assert.equal(gestoCompleto(0, 0, 120), false);
  assert.equal(gestoCompleto(-40, 1, 120), false);
});

test("la velocidad sale solo del final del movimiento", () => {
  const m = [{ v: 0, t: 0 }, { v: 200, t: 100 }, { v: 201, t: 900 }, { v: 201, t: 960 }];
  assert.ok(Math.abs(velocidadFinal(m, 970)) < 0.05, "se detuvo antes de soltar");
  assert.ok(velocidadFinal([{ v: 0, t: 0 }, { v: 40, t: 50 }], 60) > 0.7);
  assert.equal(velocidadFinal([{ v: 10, t: 0 }], 10), 0);
});

test("el tiron se hace pesado y nunca pasa del tope", () => {
  assert.equal(resistencia(0, 120), 0);
  assert.ok(resistencia(60, 120) < 60);
  assert.ok(resistencia(5000, 120) <= 120);
  assert.ok(resistencia(200, 120) > resistencia(100, 120));
});

test("una lista desplegable abierta no es un teclado: la barra de abajo se queda", () => {
  assert.equal(tecladoAbierto(true, 760, 420), true);
  assert.equal(tecladoAbierto(true, 760, 700), false, "solo se escondio la barra del navegador");
  assert.equal(tecladoAbierto(false, 760, 420), false);
});

test("el panel del equipo se maneja con botones: el único gesto es subir y bajar la lista de la Bandeja, y también tiene botón", () => {
  const mesa = readFileSync(new URL("../frontend/panel/mesa.js", import.meta.url), "utf8");
  for (const t of ["Mapa grande", "Ver lista", "mesa-asa"]) assert.ok(mesa.includes(t), t);
  for (const f of ["panel.js", "reportes.js", "caso.js", "cuadrillas.js", "miruta.js", "informe.js", "ui.js"]) {
    assert.doesNotMatch(readFileSync(new URL("../frontend/panel/" + f, import.meta.url), "utf8"), /gestos\.js/, f);
  }
  assert.doesNotMatch(readFileSync(new URL("../frontend/js/interfaz.js", import.meta.url), "utf8"), /gestos\.js/);
});
