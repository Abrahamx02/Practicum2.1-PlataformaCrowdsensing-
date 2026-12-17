import { SERVIDOR } from "./destino.js";
import { aviso } from "./interfaz.js";

// Matematica y mosaicos del mapa (la usan el mapa del panel y el mini mapa del formulario). Sin librerias externas.
export const TILE = 256;

// longitud/latitud <-> pixeles del "mapa del mundo" a un nivel de zoom (proyeccion Web Mercator, la de todos los mapas web)
export function aMundo(lon, lat, z) {
  const s = TILE * 2 ** z, seno = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360 * s, (0.5 - Math.log((1 + seno) / (1 - seno)) / (4 * Math.PI)) * s];
}
export function aGeo(x, y, z) {
  const s = TILE * 2 ** z;
  return [x / s * 360 - 180, 180 / Math.PI * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * y / s))];
}
// metros por pixel en una latitud y un zoom (para dibujar el circulo de precision)
export const metrosPorPixel = (lat, z) => 156543.03392 * Math.cos(lat * Math.PI / 180) / 2 ** z;

export const temaMapa = () => (document.documentElement.dataset.tema === "oscuro" ? "oscuro" : "claro");

// Los mosaicos se piden a ESTE servidor (/api/v1/mapa/...), que los trae de CARTO, Stadia Maps u OpenStreetMap, en ese orden
// (y si nada responde, un fondo liso). El navegador nunca ve las llaves. Si no llega ninguno, se avisa una sola vez.
// "fondo" es el proveedor que el servidor dice estar usando; va en la direccion del mosaico para que, si cambia (por ejemplo,
// CARTO se cayo), el mapa se vuelva a pedir entero al nuevo proveedor y no quede mezclado.
let avisoDado = false, fallos = 0, fondo = "auto";
const capas = new Map();             // capa -> { mosaicos, vista } (para redibujar si cambia el proveedor)
function mosaicoFallo() {
  if (sinRed()) { marcarSinRed(true); return; }          // sin internet lo dice el aviso del propio mapa, no un mensaje suelto
  if (++fallos >= 3 && !avisoDado) { avisoDado = true; aviso("El fondo del mapa no cargó. Los puntos y la zona se ven igual.", "error"); }
}

// ---- sin conexion: cada mapa lo dice en su esquina y muestra solo los mosaicos ya guardados; al volver la red, se redibuja ----
const sinRed = () => typeof navigator !== "undefined" && navigator.onLine === false;
function marcarSinRed(si) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("mapa-sin-red", si);
}
export function avisoSinRed() {
  const p = document.createElement("p");
  p.className = "mapa-sin-red-aviso";
  p.setAttribute("role", "status");
  p.textContent = "Sin conexión. El mapa muestra solo lo que ya estaba guardado; tu ubicación y los puntos funcionan igual.";
  return p;
}
if (typeof window !== "undefined") {
  marcarSinRed(sinRed());
  window.addEventListener("offline", () => marcarSinRed(true));
  window.addEventListener("online", () => {
    marcarSinRed(false); fallos = 0;
    for (const [capa, { mosaicos, vista }] of capas) {       // reintenta los mosaicos que no llegaron
      if (!capa.isConnected) { capas.delete(capa); continue; }
      limpiarMosaicos(mosaicos); dibujarMosaicos(capa, mosaicos, vista);
    }
  });
}

export function crearMosaico(tx, ty, z) {
  const n = 2 ** z, x = ((tx % n) + n) % n;
  const img = document.createElement("img");
  img.className = "mosaico";
  img.alt = "";
  img.width = img.height = TILE;
  img.draggable = false;
  img.decoding = "async";
  img.addEventListener("load", () => { img.classList.add("listo"); fallos = 0; });
  img.addEventListener("error", mosaicoFallo);
  img.src = SERVIDOR + "/api/v1/mapa/" + temaMapa() + "/" + z + "/" + x + "/" + ty + ".png" + sufijoMosaico();
  return img;
}

function sufijoMosaico() {
  return "?p=" + fondo + (typeof window !== "undefined" && window.devicePixelRatio > 1 ? "&r=2" : "");
}

function cambiarFondo(nuevo, principal) {
  if (!nuevo || nuevo === fondo) return;
  if (fondo === "auto" && nuevo === principal) return;     // "auto" ya trae el principal: no hace falta pedir todo de nuevo
  fondo = nuevo;
  for (const [capa, { mosaicos, vista }] of capas) {
    if (!capa.isConnected) { capas.delete(capa); continue; }
    limpiarMosaicos(mosaicos);
    dibujarMosaicos(capa, mosaicos, vista);
  }
}

// Credito del mapa visible (y que proveedor se usa). Se pregunta al servidor cuando la vista se queda quieta un momento.
const esperas = new WeakMap();
function atribuir(capa, vista) {
  const caja = capa.parentElement && capa.parentElement.querySelector(".atribucion, .mini-atribucion");
  if (!caja || !vista.w) return;
  clearTimeout(esperas.get(caja));
  esperas.set(caja, setTimeout(async () => {
    try {
      const r = await fetch(SERVIDOR + "/api/v1/mapa/atribucion", { credentials: "omit" });
      if (!r.ok) return;
      const d = await r.json();
      caja.textContent = d.texto || "";
      caja.dataset.proveedor = d.proveedor;
      if (capa.parentElement) capa.parentElement.dataset.fondo = d.proveedor;     // para oscurecer OpenStreetMap en modo oscuro
      cambiarFondo(d.proveedor, d.principal);
    } catch (e) { /* sin red: queda el credito anterior */ }
  }, 700));
}

// pone en `capa` los mosaicos que cubren una vista de w x h centrada en (lon, lat); reusa los que ya estan
export function dibujarMosaicos(capa, mosaicos, vista) {
  const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z), ox = cx - vista.w / 2, oy = cy - vista.h / 2, n = 2 ** vista.z;
  const necesarios = new Set();
  for (let tx = Math.floor(ox / TILE); tx <= Math.floor((ox + vista.w) / TILE); tx++) {
    for (let ty = Math.floor(oy / TILE); ty <= Math.floor((oy + vista.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      const clave = vista.z + "/" + tx + "/" + ty;
      necesarios.add(clave);
      let img = mosaicos.get(clave);
      if (!img) { img = crearMosaico(tx, ty, vista.z); mosaicos.set(clave, img); capa.append(img); }
      img.style.transform = "translate(" + Math.round(tx * TILE - ox) + "px," + Math.round(ty * TILE - oy) + "px)";
    }
  }
  for (const [clave, img] of mosaicos) if (!necesarios.has(clave)) { img.remove(); mosaicos.delete(clave); }
  capas.set(capa, { mosaicos, vista: { ...vista } });
  atribuir(capa, vista);
  return [ox, oy];
}

export function limpiarMosaicos(mosaicos) {
  mosaicos.forEach((m) => m.remove());
  mosaicos.clear();
}

// Pide de antemano los mosaicos alrededor de un punto (3 x 3 a ese zoom) para que el mini mapa aparezca ya dibujado.
// Quedan en la cache del navegador; si el punto casi no cambio, no se vuelven a pedir.
let ultimaPrecarga = "";
export function precargarMosaicos(lat, lon, z) {
  const [x, y] = aMundo(lon, lat, z), tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), clave = z + "/" + tx + "/" + ty;
  if (clave === ultimaPrecarga || typeof Image === "undefined") return;
  ultimaPrecarga = clave;
  const n = 2 ** z, sufijo = sufijoMosaico();
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const fy = ty + dy;
    if (fy < 0 || fy >= n) continue;
    const img = new Image();
    img.decoding = "async";
    img.src = SERVIDOR + "/api/v1/mapa/" + temaMapa() + "/" + z + "/" + (((tx + dx) % n) + n) % n + "/" + fy + ".png" + sufijo;
  }
}
