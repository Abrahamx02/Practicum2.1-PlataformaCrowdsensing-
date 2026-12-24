// Las cuentas del mapa y de «Cómo llegar».
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

import { acercarHacia, lugarEn, pixelDe, ponerEn, queQuepan } from "../frontend/js/camara.js";
import { nivelPara } from "../frontend/js/geomapa.js";
import { dentroDelRadio } from "../frontend/js/minimapa.js";
import { distanciaHablada, distanciaLegible, largoDe, lineaRecta, sobreLaRuta, tiempoLegible, tramosDeLosPasos } from "../frontend/panel/ruta.js";

const vista = () => ({ lat: -3.9965, lon: -79.2035, z: 15.3, w: 390, h: 600 });
const cerca = (a, b, margen) => assert.ok(Math.abs(a - b) <= margen, a + " ≈ " + b);

test("de pixel a lugar y de vuelta", () => {
  const v = vista(), l = lugarEn(v, 40, 520), [x, y] = pixelDe(v, l.lat, l.lon);
  cerca(x, 40, 1e-6); cerca(y, 520, 1e-6);
  assert.deepEqual(pixelDe(v, v.lat, v.lon).map(Math.round), [195, 300], "el centro queda en el centro");
});

test("al acercar, lo que esta bajo los dedos no se mueve", () => {
  const v = vista(), antes = lugarEn(v, 300, 120);
  acercarHacia(v, 17.8, 300, 120);
  const despues = lugarEn(v, 300, 120);
  cerca(despues.lat, antes.lat, 1e-9); cerca(despues.lon, antes.lon, 1e-9);
  assert.equal(v.z, 17.8);
});

test("poner un lugar en un pixel", () => {
  const v = vista();
  ponerEn(v, { lat: -4.01, lon: -79.21 }, 100, 450);
  const [x, y] = pixelDe(v, -4.01, -79.21);
  cerca(x, 100, 1e-6); cerca(y, 450, 1e-6);
});

test("encuadrar deja todos los puntos a la vista y respeta el zoom maximo", () => {
  const v = vista(), puntos = [[-4.03, -79.22], [-3.95, -79.19]], e = queQuepan(v, puntos, 11, 19, { arriba: 80, abajo: 40, lados: 30 });
  for (const [lat, lon] of puntos) {
    const [x, y] = pixelDe({ ...v, ...e }, lat, lon);
    assert.ok(x >= 29 && x <= 361 && y >= 79 && y <= 561, x + "," + y);
  }
  assert.equal(queQuepan(v, [[-4, -79.2]], 11, 17).z, 17, "un solo punto no se acerca de mas");
});

test("mientras se pellizca no se cambia de nivel a cada rato; al soltar se elige el mas nitido", () => {
  assert.equal(nivelPara(15.9, 15, true), 15);
  assert.equal(nivelPara(15.9, 15, false), 16);
  assert.equal(nivelPara(17.5, 15, true), 18, "muy lejos del nivel actual: ya se veria borroso");
  assert.equal(nivelPara(25, 18, false), 19);
});

test("el pin no se aleja del GPS mas de lo permitido", () => {
  const gps = { lat: -3.9965, lon: -79.2035 }, igual = dentroDelRadio(gps, -3.9966, -79.2036, 150);
  assert.equal(igual.lat, -3.9966);
  const lejos = dentroDelRadio(gps, -3.98, -79.19, 150);
  assert.equal(lejos.metros, 150);
  cerca(Math.hypot((lejos.lat - gps.lat) * 110574, (lejos.lon - gps.lon) * 111320 * Math.cos(gps.lat * Math.PI / 180)), 150, 0.01);
});

test("distancias y tiempos se leen como los diria una persona", () => {
  assert.equal(distanciaLegible(4), "0 m");
  assert.equal(distanciaLegible(347), "350 m");
  assert.equal(distanciaLegible(1940), "1,9 km");
  assert.equal(distanciaHablada(1000), "1 kilómetro");
  assert.equal(distanciaHablada(2400), "2,4 kilómetros");
  assert.equal(tiempoLegible(20), "1 min");
  assert.equal(tiempoLegible(3600), "1 h");
  assert.equal(tiempoLegible(4000), "1 h 7 min");
});

test("se sabe si la persona sigue en la ruta y que indicacion viene", () => {
  const puntos = [[-4, -79.21], [-4, -79.2], [-3.99, -79.2]];
  const sobre = sobreLaRuta([-4.0001, -79.205], puntos);
  assert.equal(sobre.tramo, 0);
  cerca(sobre.metros, 11, 1);
  assert.ok(sobreLaRuta([-4.002, -79.205], puntos).metros > 200, "se salio de la ruta");
  assert.deepEqual(tramosDeLosPasos({ puntos, pasos: [{ lat: -4, lon: -79.21 }, { lat: -4, lon: -79.2 }, { lat: -3.99, lon: -79.2 }] }), [0, 1, 2]);
  cerca(largoDe(puntos), 1110 + 1112, 12);
});

test("sin servicio de rutas siempre queda la linea recta", () => {
  const r = lineaRecta([-4, -79.2], [-3.99, -79.2]);
  assert.equal(r.tipo, "recta");
  assert.equal(r.puntos.length, 2);
  assert.equal(r.duracion_s, null);
  cerca(r.distancia_m, 1112, 6);
});

test("la pagina guardada para usar sin internet trae todos sus archivos", () => {
  const leer = (ruta) => readFileSync(new URL("../frontend" + ruta, import.meta.url), "utf8");
  const lista = JSON.parse(leer("/sw.js").match(/const ARCHIVOS = (\[[\s\S]*?\]);/)[1]);
  for (const ruta of lista) assert.ok(existsSync(new URL("../frontend" + (ruta === "/" ? "/index.html" : ruta), import.meta.url)), "no existe " + ruta);
  const vistos = new Set();
  (function seguir(ruta) {
    if (vistos.has(ruta)) return;
    vistos.add(ruta);
    assert.ok(lista.includes(ruta), "falta en sw.js: " + ruta);
    for (const [, otro] of leer(ruta).matchAll(/(?:from|import)\s*\(?\s*"(\.\/[^"]+)"/g)) seguir("/js/" + otro.slice(2));
  })("/js/main.js");
  for (const [, ruta] of leer("/index.html").matchAll(/<(?:link|script)[^>]+(?:href|src)="(\/[^"]+\.(?:css|js))"/g)) assert.ok(lista.includes(ruta), "falta en sw.js: " + ruta);
});
