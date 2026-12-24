// Los numeros detras de los graficos del visualizador.
import test from "node:test";
import assert from "node:assert/strict";

import { anchoEn, centroDe, marcasDelEje, mejorMomento, porBloques, porcentaje, serieDeDias } from "../frontend/panel/graficos.js";

test("los dias sin reportes tambien se dibujan, en cero", () => {
  const s = serieDeDias({ "2026-12-01": 3, "2026-12-04": 1 }, { "2026-12-04": 2 });
  assert.deepEqual(s.map((p) => [p.desde, p.recibidos, p.resueltos]), [["2026-12-01", 3, 0], ["2026-12-02", 0, 0], ["2026-12-03", 0, 0], ["2026-12-04", 1, 2]]);
  assert.deepEqual(serieDeDias({}, {}), []);
});

test("en periodos largos se suma por semana y no se pierde ningun reporte", () => {
  const datos = {};
  for (let i = 0; i < 100; i++) datos[new Date(Date.UTC(2026, 7, 1 + i)).toISOString().slice(0, 10)] = 1;
  const s = serieDeDias(datos, {});
  assert.ok(s.length < 20);
  assert.equal(s.reduce((t, p) => t + p.recibidos, 0), 100);
  assert.equal(s[s.length - 1].hasta, "2026-11-08");
});

test("el eje usa numeros redondos y cubre el maximo", () => {
  assert.deepEqual(marcasDelEje(37), [0, 20, 40]);
  assert.deepEqual(marcasDelEje(1), [0, 1]);
  for (const m of [2, 9, 63, 118, 999, 4100]) { const e = marcasDelEje(m); assert.ok(e[e.length - 1] >= m && e.length <= 5, m + ": " + e); }
});

test("dia y hora con mas reportes", () => {
  const m = porBloques([[2, 14, 5], [2, 15, 4], [7, 0, 1]]);
  assert.equal(m[1][7], 9);
  assert.deepEqual(mejorMomento(m), { dia: "Martes", bloque: 7, n: 9 });
  assert.equal(mejorMomento(porBloques([])), null);
});

test("porcentajes sin dividir para cero", () => {
  assert.equal(porcentaje(1, 3), "33 %");
  assert.equal(porcentaje(0, 0), "0 %");
});

test("el nombre de cada parroquia cae dentro de su figura", () => {
  const cuadro = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  assert.deepEqual(centroDe(cuadro).map(Math.round), [5, 5]);
  assert.deepEqual(anchoEn(cuadro, 5), [0, 10]);
  const u = [[0, 0], [2, 0], [2, 8], [8, 8], [8, 0], [14, 0], [14, 10], [0, 10], [0, 0]];
  assert.deepEqual(anchoEn(u, 4), [8, 14], "elige el lado mas ancho de una figura en U");
});
