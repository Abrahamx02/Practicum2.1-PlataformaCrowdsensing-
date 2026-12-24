// Lo que la cuadrilla necesita aunque se quede sin señal: su lista del día, las fotos de sus lugares y lo que marcó y todavía no
// se envía. Vive en su celular (IndexedDB) y se borra al cerrar la sesión, menos lo que falta enviar: eso no se pierde nunca.
const BASE_DE_DATOS = "urbanica-cuadrilla", ALMACEN = "datos";
const enMemoria = new Map();                 // navegador sin IndexedDB (modo privado antiguo): dura mientras la página esté abierta
let abierta = null;

function abrir() {
  if (!abierta) {
    abierta = new Promise((resolver) => {
      let p;
      try { p = globalThis.indexedDB.open(BASE_DE_DATOS, 1); } catch (e) { resolver(null); return; }
      p.onupgradeneeded = () => p.result.createObjectStore(ALMACEN);
      p.onsuccess = () => resolver(p.result);
      p.onerror = p.onblocked = () => resolver(null);
    });
  }
  return abierta;
}
async function usar(modo, fn) {
  const bd = await abrir();
  if (!bd) throw new Error("sin almacén");
  return new Promise((resolver, rechazar) => {
    const t = bd.transaction(ALMACEN, modo), r = fn(t.objectStore(ALMACEN));
    t.oncomplete = () => resolver(r ? r.result : undefined);
    t.onerror = t.onabort = () => rechazar(t.error);
  });
}
export async function leer(clave) {
  try { const v = await usar("readonly", (s) => s.get(clave)); return v === undefined ? enMemoria.get(clave) : v; } catch (e) { return enMemoria.get(clave); }
}
// devuelve si de verdad quedó guardado en el celular
export async function guardar(clave, valor) {
  try { await usar("readwrite", (s) => s.put(valor, clave)); enMemoria.delete(clave); return true; } catch (e) { enMemoria.set(clave, valor); return false; }
}
export async function borrar(clave) {
  enMemoria.delete(clave);
  try { await usar("readwrite", (s) => s.delete(clave)); } catch (e) { /* no estaba */ }
}
export async function claves() {
  try { return [...new Set([...await usar("readonly", (s) => s.getAllKeys()), ...enMemoria.keys()])]; } catch (e) { return [...enMemoria.keys()]; }
}

// ---------- quién es, para abrir sin señal ----------
const DURA_MS = 16 * 3600000;                // la jornada; al día siguiente hay que volver a entrar con internet
export const guardarQuien = (perfil, config) => guardar("quien", { perfil, config, cuando: Date.now() });
export async function quienEstaba() {
  const q = await leer("quien");
  return q && q.perfil && Date.now() - q.cuando < DURA_MS ? q : null;
}
export async function olvidarTodo() {
  for (const c of await claves()) if (c !== "cola") await borrar(c);
}

// ---------- lo marcado que falta enviar: [{ usuario, asignacion, accion, cuerpo, cuando, lugar }] ----------
let turno = Promise.resolve();
const enTurno = (fn) => { const p = turno.then(fn, fn); turno = p.catch(() => {}); return p; };       // de uno en uno: nadie pisa lo que otro guardó
export const leerCola = async () => (await leer("cola")) || [];
export const encolar = (cosa) => enTurno(async () => guardar("cola", [...(await leerCola()).filter((x) => !(x.usuario === cosa.usuario && x.asignacion === cosa.asignacion)), cosa]));
export const sacarDeLaCola = (usuario, asignacion, cuando) => enTurno(async () => {
  const cola = await leerCola(), quedan = cola.filter((x) => !(x.usuario === usuario && x.asignacion === asignacion && (cuando === undefined || x.cuando === cuando)));
  await guardar("cola", quedan);
  return quedan.length < cola.length;
});

// ---------- las pantallas del panel, para que abra sin internet ----------
// El service worker las entrega; aquí se le pide que guarde las que ya se bajaron. Solo archivos del programa: ningún dato.
export async function guardarPantallas() {
  if (!("serviceWorker" in navigator) || !globalThis.caches || window.Capacitor) return;
  try {
    if (location.protocol === "https:") await navigator.serviceWorker.register("/sw.js");
    const partes = performance.getEntriesByType("resource").map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && /\.(js|css|svg|woff2)$/.test(u.pathname)).map((u) => u.pathname);
    const caja = await caches.open("urbanica-panel-v1");
    await Promise.all([...new Set(["/panel/", "/iconos.svg", ...partes])].map((r) => caja.add(new Request(r, { cache: "reload" })).catch(() => {})));
  } catch (e) { /* sin permiso para guardar: con internet funciona igual */ }
}
