// Cola de reportes pendientes (cuando no hay internet). Se guardan en el celular y se envian despues.
// Con hasta 5 fotos por reporte, localStorage (unos 5 MB) se llenaba con 2 o 3 reportes: por eso la cola vive en IndexedDB
// (cientos de MB). Si el navegador no tiene IndexedDB (modo privado antiguo, pruebas), se usa localStorage como antes.
import { guardarJson, leerJson } from "./utilidades.js";

const CLAVE = "mcs.pendientes.v3";
const BASE_DE_DATOS = "mcs-loja", ALMACEN = "pendientes";
let lista = null;          // copia en memoria (para mostrar cuantos hay sin esperar)
let bd = null;

function abrir() {
  if (!globalThis.indexedDB) return Promise.resolve(null);
  return new Promise((resolver) => {
    let pedido;
    try { pedido = globalThis.indexedDB.open(BASE_DE_DATOS, 1); } catch (e) { resolver(null); return; }
    pedido.onupgradeneeded = () => pedido.result.createObjectStore(ALMACEN);
    pedido.onsuccess = () => resolver(pedido.result);
    pedido.onerror = () => resolver(null);
    pedido.onblocked = () => resolver(null);
  });
}

function transaccion(modo, fn) {
  return new Promise((resolver, rechazar) => {
    const t = bd.transaction(ALMACEN, modo);
    const resultado = fn(t.objectStore(ALMACEN));
    t.oncomplete = () => resolver(resultado && "result" in resultado ? resultado.result : undefined);
    t.onerror = () => rechazar(t.error);
    t.onabort = () => rechazar(t.error);
  });
}

async function guardar(nueva) {
  lista = nueva;
  if (bd) {
    try { await transaccion("readwrite", (s) => s.put(nueva, "lista")); return true; } catch (e) { /* lleno: se intenta abajo */ }
  }
  return guardarJson(CLAVE, nueva);
}

// se llama una vez al abrir la app: carga la cola y pasa a IndexedDB lo que habia quedado en localStorage (version 4)
export async function iniciarCola() {
  bd = await abrir();
  let guardada = [];
  if (bd) {
    try { guardada = (await transaccion("readonly", (s) => s.get("lista"))) || []; } catch (e) { guardada = []; }
  }
  const vieja = leerJson(CLAVE, []);
  lista = [...(Array.isArray(guardada) ? guardada : []), ...(Array.isArray(vieja) ? vieja : [])];
  if (bd && Array.isArray(vieja) && vieja.length) {
    if (await guardar(lista)) { try { globalThis.localStorage.removeItem(CLAVE); } catch (e) { /* sin permiso */ } }
  }
  return lista.length;
}

export function leerPendientes() {
  if (lista === null) {
    const vieja = leerJson(CLAVE, []);
    lista = Array.isArray(vieja) ? vieja : [];
  }
  return lista;
}

export async function agregarPendiente(datos) {
  return guardar([...leerPendientes(), datos]);
}

export async function borrarCola() {
  await guardar([]);
}

// Intenta enviar todos. "enviar" es una funcion que recibe un reporte y lanza ErrorApi si falla.
// Reglas: sin conexion o error del servidor (5xx) -> se conserva y se detiene;
//         llave rechazada o demasiados pedidos (401/403/429) -> se conserva y se detiene; rechazo de datos (otros 4xx) -> se descarta.
export async function enviarPendientes(enviar) {
  const pendientes = leerPendientes();
  const quedan = [];
  let enviados = 0;
  let descartados = 0;
  for (let i = 0; i < pendientes.length; i++) {
    try {
      await enviar(pendientes[i]);
      enviados++;
    } catch (error) {
      const estado = error && typeof error.estado === "number" ? error.estado : 0;
      if (estado === 0 || estado >= 500 || estado === 401 || estado === 403 || estado === 429) {
        quedan.push(...pendientes.slice(i));
        break;
      }
      descartados++;
    }
  }
  // lo que se agregó mientras se enviaban los demás (un reporte nuevo sin señal) también se queda
  await guardar([...quedan, ...leerPendientes().slice(pendientes.length)]);
  return { enviados, descartados, quedan: quedan.length };
}
