// El trabajo del Municipio: días para ir, avance de una cuadrilla, lo que se marca sin señal y la hora de la entrada.
import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import { diasParaIr, paraCuando } from "../frontend/panel/acciones.js";
import { paradasDe } from "../frontend/panel/cuadrillas.js";
import { cieloDe, fraseDelTiempo, horaDeLoja, saludoDe, solDeLoja } from "../frontend/panel/puerta.js";
import { encolar, guardar, leer, leerCola, olvidarTodo, quienEstaba, guardarQuien, sacarDeLaCola } from "../frontend/panel/sinred.js";

test("días para ir: hoy, mañana y un viernes que siempre es más adelante", () => {
  const de = (a, m, d) => diasParaIr(new Date(a, m - 1, d)).map(([f]) => f);
  assert.deepEqual(de(2026, 12, 21), ["2026-12-21", "2026-12-22", "2026-12-25"]);      // lunes
  assert.deepEqual(de(2026, 12, 23), ["2026-12-23", "2026-12-24", "2026-12-25"]);      // miércoles
  assert.deepEqual(de(2026, 12, 24), ["2026-12-24", "2026-12-25", "2027-01-01"]);      // jueves: el viernes ya es «mañana»
  assert.deepEqual(de(2026, 12, 25), ["2026-12-25", "2026-12-26", "2027-01-01"]);      // viernes
  assert.deepEqual(de(2026, 12, 26), ["2026-12-26", "2026-12-27", "2027-01-01"]);      // sábado
  for (let d = 1; d <= 31; d++) assert.equal(new Set(de(2026, 10, d)).size, 3, "tres días distintos el " + d);
});

test("para cuándo, dicho en palabras", () => {
  const hoy = new Date(2026, 11, 24);
  assert.equal(paraCuando("2026-12-24", hoy), "para hoy");
  assert.equal(paraCuando("2026-12-25", hoy), "para mañana");
  assert.equal(paraCuando("2026-12-23", hoy), "era para ayer");
  assert.equal(paraCuando("2027-01-01", hoy), "para el viernes 1");
  assert.equal(paraCuando("2026-12-21", hoy), "era para el lunes 21");
});

test("el recorrido numera solo lo que falta y marca lo que no se pudo", () => {
  const l = (id, estado, hoy = true) => ({ id, estado, hoy, lat: -4, lon: -79.2, direccion: "Calle Bolívar y Azuay, barrio Central" });
  const p = paradasDe([l(1, "pendiente"), l(2, "pendiente"), l(3, "pendiente", false), l(4, "terminada"), l(5, "no_se_pudo")], 1);
  assert.deepEqual(p.map((x) => [x.id, x.texto, x.clase]), [[1, "1", "sigue"], [2, "2", ""], [4, "", "lista"], [5, "", "no"]]);
});

test("sin señal: lo último que se marca de un lugar es lo que vale, y cada cuenta tiene lo suyo", async () => {
  await guardar("cola", []);
  await encolar({ usuario: "cuadrilla2", asignacion: 7, accion: "terminado", cuando: 1 });
  await Promise.all([encolar({ usuario: "cuadrilla2", asignacion: 7, accion: "no-se-pudo", cuando: 2 }), encolar({ usuario: "cuadrilla2", asignacion: 8, accion: "terminado", cuando: 3 }), encolar({ usuario: "cuadrilla1", asignacion: 7, accion: "terminado", cuando: 4 })]);
  const cola = await leerCola();
  assert.deepEqual(cola.map((c) => c.usuario + c.asignacion + c.accion), ["cuadrilla27no-se-pudo", "cuadrilla28terminado", "cuadrilla17terminado"]);
  assert.equal(await sacarDeLaCola("cuadrilla2", 7, 1), false, "se cambió mientras se enviaba: lo nuevo no se borra");
  assert.equal(await sacarDeLaCola("cuadrilla2", 7), true);
  assert.equal((await leerCola()).length, 2);
});

test("al cerrar sesión no queda nada en el celular, salvo lo que falta enviar", async () => {
  await guardarQuien({ usuario: "cuadrilla2" }, {});
  await guardar("lista:cuadrilla2", { lugares: [1] });
  await guardar("cola", [{ usuario: "cuadrilla2", asignacion: 8 }]);
  assert.equal((await quienEstaba()).perfil.usuario, "cuadrilla2");
  await olvidarTodo();
  assert.equal(await quienEstaba(), null);
  assert.equal(await leer("lista:cuadrilla2"), undefined);
  assert.equal((await leerCola()).length, 1);
});

test("la entrada saluda y pinta el cielo con la hora de Loja", () => {
  assert.equal(horaDeLoja(Date.UTC(2026, 11, 24, 15, 30)), 10.5);
  const en = (hora, dia = "2026-12-24") => Date.parse(dia + "T" + hora + ":00-05:00");
  // en Loja el sol se pone cerca de las 18:25 a fin de año y de las 18:00 a inicios de noviembre
  const minutos = (dia) => Math.round(solDeLoja(en("12:00", dia)).pone * 60);
  assert.ok(Math.abs(minutos("2026-12-24") - (18 * 60 + 23)) <= 4, minutos("2026-12-24")); assert.ok(Math.abs(minutos("2026-11-03") - (18 * 60 + 5)) <= 4, minutos("2026-11-03"));
  assert.deepEqual(["03:00", "09:00", "17:30", "19:10", "23:00"].map((h) => cieloDe(en(h))), ["noche", "dia", "dia", "noche", "noche"]);
  // un atardecer de colores solo si se sabe que el cielo está abierto; cubierto o sin saber, la tarde cae en gris
  assert.deepEqual(["2026-12-24", "2026-12-25", "2026-12-26"].map((d) => cieloDe(en("18:20", d))), ["blanco-tarde", "blanco-tarde", "blanco-tarde"]);
  assert.deepEqual([5, 40, 60, 90].map((nubes) => cieloDe(en("18:20"), { nubes })), ["limpio", "naranja", "violeta", "blanco-tarde"]);
  assert.deepEqual(["06:10", "11:00", "17:30", "18:08", "20:00"].map((h) => cieloDe(en(h), { nubes: 100, lluvia: 0 })), ["blanco-tarde", "blanco", "blanco", "blanco-tarde", "noche-nublada"]);
  assert.deepEqual(["10:00", "18:00", "18:50", "22:00"].map((h) => cieloDe(en(h), { nubes: 95, lluvia: 1 })), ["nublado", "nublado", "noche-nublada", "noche-nublada"]);
  assert.equal(fraseDelTiempo({ temperatura: 18, nubes: 90, lluvia: 1 }), "18 °C en Loja, lloviendo"); assert.equal(fraseDelTiempo({}), "");
  assert.deepEqual([8, 13, 18.2, 20, 2].map((h) => saludoDe(h).split(",")[0]), ["Buenos días", "Buenas tardes", "Buenas tardes", "Buenas noches", "Buenas noches"]);
});

test("las golondrinas cruzan de rato en rato y se van; al arupo se le caen pocas flores a la vez", async () => {
  const { crearBandadas, crearPetalos } = await import("../frontend/panel/escena.js");
  let semilla = 7; const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const b = crearBandadas(azar), pasaron = new Set(); let vacio = 0, total = 0;
  for (let i = 0; i < 30 * 600; i++) {                    // diez minutos
    b.paso(1 / 30); total++; if (!b.todas().length) vacio++;
    for (const a of b.todas()) { pasaron.add(a); assert.ok(a.x > -300 && a.x < 2100 && a.y > 60 && a.y < 620, "por el cielo: " + a.y); assert.ok(Math.abs(b.ala(a)) < 1.2); }
    assert.ok(b.todas().length <= 7);
  }
  assert.ok(pasaron.size > 30 && pasaron.size < 160, "ni vacío ni plaga: " + pasaron.size); assert.ok(vacio / total > .2, "a ratos no hay ninguna");
  const datos = JSON.parse(readFileSync(new URL("../frontend/panel/puerta/datos.json", import.meta.url), "utf8")), f = crearPetalos(datos.arupo, azar);
  for (let i = 0; i < 30 * 120; i++) { f.paso(1 / 30); assert.ok(f.todos().length <= 6); for (const p of f.todos()) assert.ok(p.y < datos.arupo[2][1] + 60 && Math.abs(p.x - datos.arupo[0][0]) < 420, "caen cerca del árbol: " + p.x); }
});

test("solo si casi todos los movimientos van a tirones se pasa a efectos sencillos", async () => {
  const { vaATirones } = await import("../frontend/js/nivel.js");
  assert.equal(vaATirones([.9, .9, .9]), false, "con pocas muestras no se decide"); assert.equal(vaATirones([0, 0, .1, .9, 0, 0]), false); assert.equal(vaATirones([.6, .7, .5, .9, .1, .6]), true);
  // la escena de la entrada: baja la nitidez solo si sirve de algo, y no se rinde en un equipo que va a 30 cuadros para ahorrar batería
  const { queHacer } = await import("../frontend/panel/escena.js"), uno = queHacer({ medio: 33, previo: 0, nitidez: 1.25, completa: 1.25 });
  assert.equal(queHacer({ medio: 16, previo: 0, nitidez: 1.25, completa: 1.25 }).nitidez, 1.25); assert.ok(uno.nitidez < 1.25);
  assert.deepEqual(queHacer({ medio: 33, previo: 33, nitidez: uno.nitidez, completa: 1.25 }), { nitidez: 1.25, conforme: true, lento: false });
  assert.equal(queHacer({ medio: 80, previo: 82, nitidez: .9, completa: 1.25 }).lento, true);
});
