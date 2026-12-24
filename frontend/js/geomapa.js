import { SERVIDOR } from "./destino.js";
import { aviso } from "./interfaz.js";

// Matematica y mosaicos del mapa (los usan todos los mapas de Urbanica). Sin librerias externas.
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

// Los mosaicos se piden a ESTE servidor (/api/v1/mapa/...), que los trae de CARTO o, si no responde, de OpenStreetMap (y si nada
// responde, un fondo liso). El navegador nunca ve la llave. Si no llega ninguno, se avisa una sola vez.
// "proveedor" es el que el servidor dice estar usando; va en la direccion del mosaico para que, si cambia (por ejemplo, CARTO se
// cayo), el mapa se vuelva a pedir entero y no quede mezclado.
const Z_MOSAICO = [11, 19];          // los niveles que sirve el servidor
const COLORES = 2;                   // sube cuando cambian los colores del mapa: los guardados de antes no se mezclan
let avisoDado = false, fallos = 0, proveedor = "auto";
const fondos = new Set();            // los fondos en pantalla, para redibujarlos si cambia el proveedor, el tema o la conexion
function mosaicoFallo() {
  if (sinRed()) { marcarSinRed(true); return; }          // sin internet lo dice el aviso del propio mapa, no un mensaje suelto
  if (++fallos >= 6 && !avisoDado) { avisoDado = true; aviso("El fondo del mapa no cargó. Los puntos y la zona se ven igual.", "error"); }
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
const redibujarTodos = () => { for (const f of fondos) f.renovar(); };
if (typeof window !== "undefined" && window.addEventListener) {
  marcarSinRed(sinRed());
  window.addEventListener("offline", () => marcarSinRed(true));
  window.addEventListener("online", () => { marcarSinRed(false); fallos = 0; redibujarTodos(); });
  if (typeof document !== "undefined") document.addEventListener("mcs-tema", redibujarTodos);
}

function direccionDe(z, x, y) {
  const n = 2 ** z;
  return SERVIDOR + "/api/v1/mapa/" + temaMapa() + "/" + z + "/" + (((x % n) + n) % n) + "/" + y + ".png?p=" + proveedor + "&e=" + COLORES +
    (typeof window !== "undefined" && window.devicePixelRatio > 1 ? "&r=2" : "");
}

// el nivel de mosaicos que conviene a un zoom con decimales; mientras se mueve se queda en el que ya tiene, y estira la imagen
export function nivelPara(z, actual, moviendo) {
  if (moviendo && actual !== null && Math.abs(z - actual) < 1.4) return actual;
  return Math.max(Z_MOSAICO[0], Math.min(Z_MOSAICO[1], Math.round(z)));
}

// El fondo de un mapa. dibujar(vista, moviendo) acepta zoom con decimales: los mosaicos de un nivel viven en una capa que se
// estira. Al cambiar de nivel, el anterior queda debajo hasta que el nuevo termina de llegar: nunca se ve un hueco.
export function crearFondo(capa) {
  const niveles = new Map();         // z -> { caja, ox, oy, mosaicos: Map }
  let actual = null, ultima = null, relojLimpieza = 0;

  function nivel(z, tx, ty) {
    let n = niveles.get(z);
    if (!n) {
      const caja = document.createElement("div");
      caja.className = "nivel-mosaicos";
      n = { caja, ox: tx, oy: ty, mosaicos: new Map() };
      niveles.set(z, n);
      capa.append(caja);
    }
    return n;
  }
  function quitar(z) {
    const n = niveles.get(z);
    if (!n) return;
    for (const img of n.mosaicos.values()) if (!img.complete) img.removeAttribute("src");      // ya no hace falta: se cancela
    n.caja.remove();
    niveles.delete(z);
  }
  // al cambiar de nivel, lo que aun no llega de los otros ya no hace falta: se cancela para que lo nuevo (y los datos) no
  // esperen turno. Quedan como fondo, a lo sumo, los dos niveles mas parecidos que si tengan imagen.
  function soltarOtros(z) {
    const otros = [...niveles.keys()].filter((k) => k !== z).sort((a, b) => Math.abs(a - z) - Math.abs(b - z));
    let quedan = 0;
    for (const k of otros) {
      const n = niveles.get(k);
      for (const [clave, img] of n.mosaicos) if (img.dataset.fin !== "1") { img.removeAttribute("src"); img.remove(); n.mosaicos.delete(clave); }
      if (!n.mosaicos.size || ++quedan > 2) quitar(k);
    }
  }
  // cuando el nivel visible ya llego completo, se van los de abajo (esperando a que termine de aparecer)
  function revisar() {
    clearTimeout(relojLimpieza);
    if (niveles.size < 2) return;
    const n = niveles.get(actual);
    if (!n || [...n.mosaicos.values()].some((img) => !img.dataset.fin)) return;
    relojLimpieza = setTimeout(() => { for (const z of [...niveles.keys()]) if (z !== actual) quitar(z); }, 260);
  }
  function mosaico(z, tx, ty, n) {
    const img = document.createElement("img");
    img.className = "mosaico";
    img.alt = "";
    img.draggable = false;
    img.decoding = "async";
    img.style.left = (tx - n.ox) * TILE + "px";
    img.style.top = (ty - n.oy) * TILE + "px";
    img.addEventListener("load", () => { img.classList.add("listo"); img.dataset.fin = "1"; fallos = 0; revisar(); });
    img.addEventListener("error", () => { if (!img.getAttribute("src")) return; img.dataset.fin = "0"; img.dataset.fallo = String(Date.now()); mosaicoFallo(); revisar(); });
    img.src = direccionDe(z, tx, ty);
    return img;
  }

  const fondo = {
    dibujar(vista, moviendo = false) {
      if (!vista.w || !vista.h) return;
      ultima = { ...vista };
      fondos.add(fondo);
      const z = nivelPara(vista.z, actual, moviendo), escala = 2 ** (vista.z - z), filas = 2 ** z;
      const [cx, cy] = aMundo(vista.lon, vista.lat, z), margen = 90;
      const x0 = Math.floor((cx - (vista.w / 2 + margen) / escala) / TILE), x1 = Math.floor((cx + (vista.w / 2 + margen) / escala) / TILE);
      const y0 = Math.max(0, Math.floor((cy - (vista.h / 2 + margen) / escala) / TILE)), y1 = Math.min(filas - 1, Math.floor((cy + (vista.h / 2 + margen) / escala) / TILE));
      const n = nivel(z, Math.floor(cx / TILE), Math.floor(cy / TILE));
      if (z !== actual) { actual = z; soltarOtros(z); capa.append(n.caja); }   // el nuevo, encima
      const faltan = [], necesarios = new Set();
      for (let tx = x0; tx <= x1; tx++) for (let ty = y0; ty <= y1; ty++) {
        const clave = tx + "/" + ty, img = n.mosaicos.get(clave);
        necesarios.add(clave);
        if (!img) faltan.push([Math.hypot((tx + .5) * TILE - cx, (ty + .5) * TILE - cy), tx, ty, clave]);
        else if (!moviendo && img.dataset.fallo && Date.now() - Number(img.dataset.fallo) > 8000) { delete img.dataset.fallo; delete img.dataset.fin; img.src = direccionDe(z, tx, ty); }
      }
      faltan.sort((a, b) => a[0] - b[0]);                                      // primero lo del centro, que es lo que se mira
      for (const [, tx, ty, clave] of faltan) { const img = mosaico(z, tx, ty, n); n.mosaicos.set(clave, img); n.caja.append(img); }
      if (!moviendo) for (const [clave, img] of n.mosaicos) if (!necesarios.has(clave)) { img.remove(); n.mosaicos.delete(clave); }
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      for (const [zn, capaN] of niveles) {
        const e = 2 ** (vista.z - zn), [nx, ny] = aMundo(vista.lon, vista.lat, zn);
        let x = (capaN.ox * TILE - nx) * e + vista.w / 2, y = (capaN.oy * TILE - ny) * e + vista.h / 2;
        if (!moviendo && Math.abs(e - 1) < 1e-6) { x = Math.round(x * dpr) / dpr; y = Math.round(y * dpr) / dpr; }      // nitido
        capaN.caja.style.transform = "translate3d(" + x + "px," + y + "px,0) scale(" + e + ")";
      }
      revisar();
      if (!moviendo) atribuir(capa, vista);
    },
    // otro proveedor, otro tema o volvio la conexion: se pide todo de nuevo
    renovar() {
      if (!capa.isConnected) { fondos.delete(fondo); fondo.vaciar(); return; }
      const v = ultima;
      fondo.vaciar();
      if (v) fondo.dibujar(v);
    },
    vaciar() { clearTimeout(relojLimpieza); for (const z of [...niveles.keys()]) quitar(z); actual = null; },
  };
  return fondo;
}

// Credito del mapa visible (y que proveedor se usa). Se pregunta al servidor cuando la vista se queda quieta un momento, y no
// mas de una vez por minuto.
let credito = null, creditoVence = 0, pidiendo = null;
const esperas = new WeakMap();
function atribuir(capa, vista) {
  const caja = capa.parentElement && capa.parentElement.querySelector(".atribucion");
  if (!caja || !vista.w) return;
  if (credito) caja.textContent = credito;
  clearTimeout(esperas.get(caja));
  esperas.set(caja, setTimeout(async () => {
    if (Date.now() < creditoVence) return;
    try {
      pidiendo = pidiendo || fetch(SERVIDOR + "/api/v1/mapa/atribucion", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).finally(() => { pidiendo = null; });
      const d = await pidiendo;
      if (!d) return;
      credito = d.texto || ""; creditoVence = Date.now() + 60000;
      caja.textContent = credito;
      if (!d.proveedor || d.proveedor === proveedor || (proveedor === "auto" && d.proveedor === d.principal)) return;   // "auto" ya trae el principal
      proveedor = d.proveedor;
      redibujarTodos();
    } catch (e) { /* sin red: queda el credito anterior */ }
  }, 700));
}

// Pide de antemano los mosaicos alrededor de un punto (3 x 3 a ese zoom) para que el mapa de «Donde» aparezca ya dibujado.
// Quedan en la cache del navegador; si el punto casi no cambio, no se vuelven a pedir.
let ultimaPrecarga = "";
export function precargarMosaicos(lat, lon, z) {
  const [x, y] = aMundo(lon, lat, z), tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), clave = z + "/" + tx + "/" + ty;
  if (clave === ultimaPrecarga || typeof Image === "undefined") return;
  ultimaPrecarga = clave;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    if (ty + dy < 0 || ty + dy >= 2 ** z) continue;
    const img = new Image();
    img.decoding = "async";
    img.src = direccionDe(z, tx + dx, ty + dy);
  }
}
