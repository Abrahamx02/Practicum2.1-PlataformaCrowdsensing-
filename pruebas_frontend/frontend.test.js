// Pruebas del JavaScript del formulario. Se ejecutan con:  node --test pruebas_frontend
import test from "node:test";
import assert from "node:assert/strict";

import { consentimientoVigente, crearCodigoParticipante, crearUuid, dentroDeZona, detectarCanal, detectarPlataforma, distanciaM, formatearBytes, guardarJson,
         leerJson, nivelDePrecision } from "../frontend/js/utilidades.js";
import { ErrorApi, buscarSimilares, enviarReporte, obtenerConfiguracion } from "../frontend/js/api.js";
import { agregarPendiente, borrarCola, enviarPendientes, iniciarCola, leerPendientes } from "../frontend/js/cola.js";
import { ErrorUbicacion, crearSeguidor, obtenerMejorUbicacion } from "../frontend/js/ubicacion.js";

function almacenFalso() {
  const datos = {};
  globalThis.localStorage = { getItem: (k) => (k in datos ? datos[k] : null), setItem: (k, v) => { datos[k] = String(v); }, removeItem: (k) => { delete datos[k]; } };
  return datos;
}

test("el UUID tiene el formato correcto y no se repite", () => {
  const a = crearUuid();
  assert.match(a, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.notEqual(a, crearUuid());
});

test("el codigo de participante cumple lo que exige el servidor", () => {
  for (let i = 0; i < 200; i++) assert.match(crearCodigoParticipante(), /^[A-Za-z0-9_-]{3,40}$/);
});

test("deteccion de plataforma", () => {
  assert.equal(detectarPlataforma("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)"), "ios");
  assert.equal(detectarPlataforma("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), "android");
  assert.equal(detectarPlataforma("Mozilla/5.0 (Windows NT 10.0)"), "otro");
});

test("zona y niveles de precision", () => {
  const zona = { lat_min: -4.01, lat_max: -3.975, lon_min: -79.22, lon_max: -79.185 };
  assert.equal(dentroDeZona(-3.99, -79.2, zona), true);
  assert.equal(dentroDeZona(-3.5, -79.2, zona), false);
  const captura = { precision_objetivo_m: 20, precision_aceptable_m: 50 };
  assert.equal(nivelDePrecision(10, captura).nivel, "excelente");
  assert.equal(nivelDePrecision(35, captura).nivel, "aceptable");
  assert.equal(nivelDePrecision(80, captura).nivel, "baja");
  assert.equal(formatearBytes(500), "500 B");
  assert.equal(formatearBytes(2048), "2 KB");
});

test("leerJson y guardarJson no fallan aunque el almacenamiento falle", () => {
  almacenFalso();
  assert.equal(guardarJson("a", { x: 1 }), true);
  assert.deepEqual(leerJson("a", null), { x: 1 });
  globalThis.localStorage = { getItem() { throw new Error("modo privado"); }, setItem() { throw new Error("lleno"); } };
  assert.equal(guardarJson("a", 1), false);
  assert.equal(leerJson("a", "porDefecto"), "porDefecto");
});

test("la API devuelve el mensaje del servidor en los errores", async () => {
  globalThis.fetch = async () => ({ ok: false, status: 422, json: async () => ({ error: { codigo: "datos_invalidos", mensaje: "Hay datos incorrectos" } }) });
  await assert.rejects(() => enviarReporte({}, "llave"), (e) => e instanceof ErrorApi && e.estado === 422 && e.codigo === "datos_invalidos" && e.message === "Hay datos incorrectos");
});

test("la API distingue 'sin conexion' de un error del servidor", async () => {
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(() => obtenerConfiguracion(), (e) => e.estado === 0 && e.codigo === "sin_conexion");
  globalThis.fetch = async () => ({ ok: false, status: 502, json: async () => { throw new Error("no es json"); } });
  await assert.rejects(() => buscarSimilares(1, 2, "bache"), (e) => e.estado === 502);
});

test("la API envia el cuerpo correcto y ninguna clave", async () => {
  let visto = null;
  globalThis.fetch = async (url, op) => { visto = { url, op }; return { ok: true, status: 201, json: async () => ({ id: 7, estado: "creado" }) }; };
  const r = await enviarReporte({ categoria: "bache", fotos_base64: ["a", "b"] }, "llave-del-celular-1234");
  assert.equal(r.id, 7);
  assert.equal(visto.url, "/api/v1/reportes");
  assert.equal(visto.op.headers["x-clave"], undefined);
  assert.deepEqual(JSON.parse(visto.op.body), { categoria: "bache", fotos_base64: ["a", "b"], token_participante: "llave-del-celular-1234" });
});

test("la cola envia en orden y descarta solo lo que el servidor rechaza", async () => {
  almacenFalso();
  await iniciarCola();
  await borrarCola();
  for (const n of [1, 2, 3, 4]) await agregarPendiente({ n });
  const respuestas = { 1: null, 2: new ErrorApi("datos malos", 422, "datos_invalidos"), 3: null, 4: null };
  const enviados = [];
  const r = await enviarPendientes(async (d) => { if (respuestas[d.n]) throw respuestas[d.n]; enviados.push(d.n); });
  assert.deepEqual(enviados, [1, 3, 4]);
  assert.deepEqual(r, { enviados: 3, descartados: 1, quedan: 0 });
  assert.equal(leerPendientes().length, 0);
});

test("la cola se detiene y conserva todo lo que sigue cuando no hay red", async () => {
  almacenFalso();
  await borrarCola();
  for (const n of [1, 2, 3]) await agregarPendiente({ n });
  const r = await enviarPendientes(async (d) => { if (d.n === 2) throw new ErrorApi("sin red", 0, "sin_conexion"); });
  assert.deepEqual(r, { enviados: 1, descartados: 0, quedan: 2 });
  assert.deepEqual(leerPendientes().map((x) => x.n), [2, 3]);
});

test("la cola conserva los reportes si la llave fue rechazada (403) o hay demasiados pedidos (429)", async () => {
  almacenFalso();
  await borrarCola();
  await agregarPendiente({ n: 1 });
  let r0 = await enviarPendientes(async () => { throw new ErrorApi("llave", 403, "prohibido"); });
  assert.equal(r0.quedan, 1);
  let r = await enviarPendientes(async () => { throw new ErrorApi("clave", 401, "no_autorizado"); });
  assert.equal(r.quedan, 1);
  r = await enviarPendientes(async () => { throw new ErrorApi("lento", 429, "demasiadas_solicitudes"); });
  assert.equal(r.quedan, 1);
  r = await enviarPendientes(async () => { /* ahora si */ });
  assert.deepEqual(r, { enviados: 1, descartados: 0, quedan: 0 });
});

function geolocalizacionFalsa(eventos) {
  const llamadas = { limpiadas: 0 };
  return {
    llamadas,
    watchPosition(ok, error) { setTimeout(() => eventos.forEach((e) => (e.error ? error(e.error) : ok(e))), 0); return 1; },
    clearWatch() { llamadas.limpiadas++; },
  };
}
const punto = (precision, t = 1000) => ({ coords: { latitude: -3.99, longitude: -79.2, accuracy: precision }, timestamp: t });

test("la ubicacion se detiene apenas llega a la precision objetivo", async () => {
  const geo = geolocalizacionFalsa([punto(60), punto(30), punto(15), punto(5)]);
  const r = await obtenerMejorUbicacion({ objetivoM: 20, esperaMs: 2000, geolocation: geo });
  assert.equal(r.precision, 15);
  assert.equal(geo.llamadas.limpiadas, 1);
});

test("si no llega al objetivo, devuelve el mejor punto al terminar el tiempo", async () => {
  const geo = geolocalizacionFalsa([punto(90), punto(70), punto(80)]);
  const r = await obtenerMejorUbicacion({ objetivoM: 20, esperaMs: 60, geolocation: geo });
  assert.equal(r.precision, 70);
});

test("permiso denegado y falta de senal dan errores distintos", async () => {
  await assert.rejects(() => obtenerMejorUbicacion({ objetivoM: 20, esperaMs: 500, geolocation: geolocalizacionFalsa([{ error: { code: 1 } }]) }),
    (e) => e instanceof ErrorUbicacion && e.codigo === "denegado");
  await assert.rejects(() => obtenerMejorUbicacion({ objetivoM: 20, esperaMs: 40, geolocation: geolocalizacionFalsa([]) }),
    (e) => e.codigo === "sin_senal");
  await assert.rejects(() => obtenerMejorUbicacion({ objetivoM: 20, esperaMs: 40, geolocation: null }),
    (e) => e.codigo === "sin_soporte" || e.codigo === "sin_soporte");
});

test("el GPS en segundo plano entrega el primer punto al instante y sigue afinando", async () => {
  const cambios = [];
  const geo = geolocalizacionFalsa([punto(80, Date.now()), punto(40, Date.now()), punto(12, Date.now())]);
  const s = crearSeguidor({ objetivoM: 20, esperaMs: 2000, geolocation: geo, alCambiar: (e) => cambios.push({ p: e.mejor && e.mejor.precision, b: e.buscando }) });
  s.iniciar();
  s.iniciar();                                   // llamarlo dos veces no abre dos seguimientos
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(cambios.filter((c) => c.p).map((c) => c.p).slice(0, 3), [80, 40, 12]);
  assert.equal(s.estado().buscando, false);      // llego al objetivo: el GPS se apaga solo
  assert.equal(geo.llamadas.limpiadas, 1);
  assert.equal(s.necesitaActualizar(), false);
  s.olvidar();
  assert.equal(s.estado().mejor, null);
  assert.equal(s.necesitaActualizar(), true);
});

test("un punto de hace mas de 2 minutos se descarta al volver a buscar", async () => {
  const viejo = Date.now() - 3 * 60 * 1000;
  const geo = geolocalizacionFalsa([punto(30, viejo)]);
  const s = crearSeguidor({ objetivoM: 20, esperaMs: 30, geolocation: geo });
  s.iniciar();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(s.estado().mejor.precision, 30);
  assert.equal(s.necesitaActualizar(), true);
});

import { errorDeContenido } from "../frontend/js/utilidades.js";
test("\"Otro\" sin texto ni foto da error; con una de las dos, no", () => {
  assert.notEqual(errorDeContenido("otro", "", false, 8), "");
  assert.notEqual(errorDeContenido("otro", "hola", false, 8), "");
  assert.equal(errorDeContenido("otro", "tapa de alcantarilla rota", false, 8), "");
  assert.equal(errorDeContenido("otro", "", true, 8), "");
  assert.equal(errorDeContenido("bache", "", false, 8), "");
});

// ---------- version 4.1: llave secreta del celular y envio con llave ----------
import { crearTokenParticipante } from "../frontend/js/utilidades.js";

test("la llave del celular tiene 32 letras/numeros y no se repite", () => {
  const a = crearTokenParticipante(), b = crearTokenParticipante();
  assert.match(a, /^[0-9a-f]{32}$/);
  assert.notEqual(a, b);
});

test("enviarReporte agrega la llave al enviar y respeta la que ya trae", async () => {
  const cuerpos = [];
  globalThis.fetch = async (url, opciones) => { cuerpos.push(JSON.parse(opciones.body)); return { ok: true, json: async () => ({ id: 1 }) }; };
  await enviarReporte({ categoria: "bache" }, "llave-del-celular-123456");
  await enviarReporte({ categoria: "bache", token_participante: "ya-traia-su-llave-123456" }, "otra-llave-1234567890");
  assert.equal(cuerpos[0].token_participante, "llave-del-celular-123456");
  assert.equal(cuerpos[1].token_participante, "ya-traia-su-llave-123456");
});

test("la cola pasa a la nueva forma los reportes guardados por la version 4", async () => {
  const datos = almacenFalso();
  datos["mcs.pendientes.v3"] = JSON.stringify([{ n: "viejo", foto_base64: "abc" }]);
  const cuantos = await iniciarCola();
  assert.equal(cuantos >= 1, true);
  assert.equal(leerPendientes().some((x) => x.n === "viejo"), true);
  await borrarCola();
});

test("distanciaM mide en metros (100 m al norte = unos 100 m)", () => {
  const d = distanciaM({ lat: -3.99412, lon: -79.20118 }, { lat: -3.99412 + 100 / 111195, lon: -79.20118 });
  assert.ok(Math.abs(d - 100) < 0.5, String(d));
  assert.equal(distanciaM({ lat: -4, lon: -79 }, { lat: -4, lon: -79 }), 0);
});

test("detectarCanal distingue app, app instalada desde el navegador y web", () => {
  const base = { navigator: {}, matchMedia: () => ({ matches: false }) };
  assert.equal(detectarCanal(base), "web");
  assert.equal(detectarCanal({ ...base, matchMedia: () => ({ matches: true }) }), "pwa");
  assert.equal(detectarCanal({ ...base, navigator: { standalone: true } }), "pwa");
  assert.equal(detectarCanal({ ...base, Capacitor: { isNativePlatform: () => true } }), "app");
});

test("el consentimiento vale solo para la version del aviso que se acepto", () => {
  assert.equal(consentimientoVigente({ version: "v4", fecha: "x" }, "v4"), true);
  assert.equal(consentimientoVigente({ version: "v3" }, "v4"), false);
  assert.equal(consentimientoVigente(null, "v4"), false);
  assert.equal(consentimientoVigente("v4", "v4"), false);
});

// ---------- version 6.2: "Buscar de nuevo" no deja al usuario sin ubicacion ----------
test("la primera busqueda acepta una lectura reciente y, sin punto previo, buscar de nuevo no inventa uno", async () => {
  const pedidas = [];
  const geo = { watchPosition(ok, error, op) { pedidas.push(op.maximumAge); return pedidas.length; }, clearWatch() {} };   // bajo techo: no llega nada
  const s = crearSeguidor({ objetivoM: 20, esperaMs: 30, geolocation: geo });
  s.iniciar();
  s.detener();
  s.iniciar({ reiniciar: true });
  assert.deepEqual(pedidas, [10000, 0]);                   // la primera vez sirve una lectura de hace unos segundos; la segunda, no
  assert.equal(s.estado().renovando, false);               // no hay punto anterior que mostrar
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(s.estado().mejor, null);
  assert.equal(s.estado().sinMejora, false);
  assert.equal(s.estado().error.codigo, "sin_senal");
});

test("si al buscar de nuevo no llega nada, se recupera el punto anterior sin error", async () => {
  const ahora = Date.now();
  let llamada = 0;
  const geo = {
    watchPosition(ok, error, op) { llamada++; if (llamada === 1) setTimeout(() => ok(punto(70, ahora)), 0); this.op = op; return llamada; },
    clearWatch() {},
  };
  const estados = [];
  const s = crearSeguidor({ objetivoM: 20, esperaMs: 40, geolocation: geo, alCambiar: (e) => estados.push(e) });
  s.iniciar();
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(s.estado().mejor.precision, 70);
  s.iniciar({ reiniciar: true });
  assert.equal(geo.op.maximumAge, 0);                      // lectura fresca, no la misma de antes
  assert.equal(s.estado().renovando, true);                // el punto anterior sigue a la vista
  assert.equal(s.estado().mejor.precision, 70);
  await new Promise((r) => setTimeout(r, 80));
  assert.equal(s.estado().buscando, false);
  assert.equal(s.estado().error, null);                    // no se queda sin ubicacion
  assert.equal(s.estado().sinMejora, true);
  assert.equal(s.estado().mejor.precision, 70);
});

test("si al buscar de nuevo llega un punto nuevo, reemplaza al anterior", async () => {
  const ahora = Date.now();
  let llamada = 0;
  const geo = {
    watchPosition(ok) { llamada++; const p = llamada === 1 ? punto(70, ahora) : punto(12, ahora + 1); setTimeout(() => ok(p), 0); return llamada; },
    clearWatch() {},
  };
  const s = crearSeguidor({ objetivoM: 20, esperaMs: 200, geolocation: geo });
  s.iniciar();
  await new Promise((r) => setTimeout(r, 20));
  s.detener();
  s.iniciar({ reiniciar: true });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.estado().mejor.precision, 12);
  assert.equal(s.estado().renovando, false);
  assert.equal(s.estado().sinMejora, false);
});

// ---------- version 6.2: colores de los graficos y del mapa ----------
test("los colores cumplen contraste AA y se distinguen con daltonismo, en claro y oscuro", async () => {
  const { revisar } = await import("../scripts/revisar_contraste.mjs");
  const { fallas } = revisar();
  assert.deepEqual(fallas, []);
});

test("el aviso de privacidad dice quien responde, donde, cuanto tiempo y que derechos hay, tambien sin internet", async () => {
  const { avisoDePrivacidad } = await import("../frontend/js/privacidad.js");
  const { readFileSync } = await import("node:fs");
  const leer = (ruta) => readFileSync(new URL("../" + ruta, import.meta.url), "utf8");
  const c = JSON.parse(leer("configuracion.json")), linea = leer("frontend/js/main.js").match(/consentimiento: (\{ version: .*? \}),\n/)[1];
  const deFabrica = new Function("return " + linea)();
  assert.deepEqual(deFabrica, { version: c.consentimiento.version, responsable: c.consentimiento.responsable, servidores: c.consentimiento.servidores,
    contacto: c.municipio.contacto, meses: c.retencion.fotos_meses, huella_dias: c.confianza.red_dias });
  const texto = avisoDePrivacidad({ ...deFabrica, contacto: "privacidad@ejemplo.ec" }).flat().join(" ");
  for (const debe of [c.consentimiento.responsable, "privacidad@ejemplo.ec", "24 meses", "Estados Unidos y Canadá", "borrar todo", "Superintendencia", "30 días", "18 años"]) assert.ok(texto.includes(debe), "falta: " + debe);
  assert.ok(avisoDePrivacidad({ meses: 0 }).flat().join(" ").includes("mientras la plataforma esté en uso"));
});
