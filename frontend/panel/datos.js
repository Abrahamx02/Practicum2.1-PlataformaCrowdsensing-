// Datos del panel: sesion (cookie HttpOnly que pone el servidor), configuracion, zonas y filtros compartidos entre pestañas.
// El panel ya no descarga todos los reportes: cada pestaña pide al servidor solo lo que muestra (filtrado y por paginas).
import { BASE, ErrorApi, pedir } from "../js/api.js";

export const estado = { perfil: null, config: null, zonas: [], actualizado: 0 };

// filtros comunes: lo que se elige en una pestaña se mantiene al pasar a otra
const SIN_FILTROS = { periodo: "30", desde: "", hasta: "", zona: "", categoria: "", estado: "", atencion: "", prioridad: "", hora: "", texto: "" };
export const filtros = { ...SIN_FILTROS };
const oyentesFiltros = [];
export const alCambiarFiltros = (fn) => oyentesFiltros.push(fn);
export function cambiarFiltros(cambios) {
  Object.assign(filtros, cambios);
  oyentesFiltros.forEach((fn) => fn());
}

const HORAS = { manana: [6, 11], tarde: [12, 17], noche: [18, 5] };

// convierte los filtros en parametros de la direccion (?zona=3&desde=...)
export function parametros(extra = {}, incluir = {}) {
  const p = new URLSearchParams();
  const ahora = new Date();
  if (filtros.periodo === "rango") {
    if (filtros.desde) p.set("desde", new Date(filtros.desde + "T00:00:00").toISOString());
    if (filtros.hasta) p.set("hasta", new Date(new Date(filtros.hasta + "T00:00:00").getTime() + 864e5).toISOString());
  } else if (filtros.periodo === "hoy") {
    p.set("desde", new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).toISOString());
  } else if (filtros.periodo && filtros.periodo !== "todo") {
    p.set("desde", new Date(ahora.getTime() - Number(filtros.periodo) * 864e5).toISOString());
  }
  if (filtros.zona !== "") p.set("zona", filtros.zona);
  if (filtros.categoria) p.set("categoria", filtros.categoria);
  if (filtros.estado) p.set("estado", filtros.estado);
  if (filtros.atencion && incluir.atencion !== false) p.set("atencion", filtros.atencion);
  if (filtros.prioridad) p.set("prioridad", filtros.prioridad);
  if (filtros.hora && HORAS[filtros.hora]) { p.set("hora_desde", HORAS[filtros.hora][0]); p.set("hora_hasta", HORAS[filtros.hora][1]); }
  if (filtros.texto.trim() && incluir.texto !== false) p.set("texto", filtros.texto.trim());
  for (const [k, v] of Object.entries(extra)) if (v !== undefined && v !== null && v !== "") p.set(k, v);
  return p;
}

// todos los pedidos del panel: la cookie viaja sola; los cambios llevan X-MCS (proteccion contra pedidos falsificados)
export function api(ruta, opciones = {}, espera = 30000) {
  const metodo = (opciones.method || "GET").toUpperCase();
  const cabeceras = { ...(opciones.headers || {}) };
  if (metodo !== "GET") cabeceras["X-MCS"] = "1";
  return pedir(ruta, { credentials: "same-origin", ...opciones, headers: cabeceras }, espera).catch((e) => {
    if (e instanceof ErrorApi && e.estado === 401 && estado.perfil) document.dispatchEvent(new CustomEvent("mcs-sesion-vencida"));
    throw e;
  });
}

export const enviarJson = (ruta, metodo, cuerpo) => api(ruta, { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) });

export async function cargarBase() {
  const conZonas = estado.perfil.rol !== "cuadrilla";                    // la cuadrilla solo necesita sus lugares
  const [config, zonas] = await Promise.all([pedir("/configuracion"), conZonas ? api("/zonas?geometria=true") : []]);
  Object.assign(estado, { config, zonas, actualizado: Date.now() });
}

export async function recargarZonas() {
  estado.zonas = await api("/zonas?geometria=true");
}

// las fotos piden la sesion: se bajan con fetch y se muestran como "blob"
const fotos = new Map();
export async function urlDeFoto(id) {
  if (!fotos.has(id)) {
    const r = await fetch(BASE + "/fotos/" + id, { credentials: "same-origin" });
    if (!r.ok) throw new ErrorApi("No se pudo abrir la foto", r.status, "foto");
    fotos.set(id, URL.createObjectURL(await r.blob()));
  }
  return fotos.get(id);
}
// la foto del trabajo terminado (una por problema); no se guarda en memoria para ver siempre la ultima
export async function urlDeFotoSolucion(reporteId) {
  const r = await fetch(BASE + "/incidencias/" + reporteId + "/foto-solucion", { credentials: "same-origin" });
  if (!r.ok) throw new ErrorApi("No se pudo abrir la foto", r.status, "foto");
  return URL.createObjectURL(await r.blob());
}
export function olvidarFoto(id) { if (fotos.has(id)) URL.revokeObjectURL(fotos.get(id)); fotos.delete(id); }

export function limpiarDatos() {
  // al cerrar sesion no se deja nada en memoria: ni fotos ni datos
  for (const url of fotos.values()) URL.revokeObjectURL(url);
  fotos.clear();
  Object.assign(estado, { perfil: null, zonas: [], actualizado: 0 });
  Object.assign(filtros, SIN_FILTROS);                    // quien entre después no hereda la búsqueda de otra persona
}

// descarga un archivo del servidor (GET o POST) y lo guarda con el nombre que manda el servidor
export async function bajar(ruta, nombre, opciones = {}) {
  const metodo = (opciones.method || "GET").toUpperCase();
  const r = await fetch(BASE + ruta, { credentials: "same-origin", ...opciones, headers: { ...(opciones.headers || {}), ...(metodo !== "GET" ? { "X-MCS": "1" } : {}) } });
  if (!r.ok) {
    let mensaje = "No se pudo descargar (" + r.status + ")";
    try { mensaje = (await r.json()).error.mensaje || mensaje; } catch (e) { /* no era json */ }
    throw new ErrorApi(mensaje, r.status, "descarga");
  }
  const sugerido = (r.headers.get("content-disposition") || "").match(/filename=([^;]+)/);
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(await r.blob());
  enlace.download = sugerido ? sugerido[1].trim() : nombre;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 4000);
  return r.headers.get("x-archivo-sha256");
}

export function nombreZona(id) {
  const z = estado.zonas.find((x) => x.id === id);
  return z ? z.nombre : "Fuera de las parroquias";
}
