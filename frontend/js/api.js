// Comunicacion con el servidor. Todos los pedidos tienen limite de tiempo.
import { SERVIDOR } from "./destino.js";

export const BASE = SERVIDOR + "/api/v1";

export class ErrorApi extends Error {
  constructor(mensaje, estado, codigo) {
    super(mensaje);
    this.estado = estado;     // codigo HTTP (0 = no hubo respuesta)
    this.codigo = codigo;     // codigo de error del servidor, por ejemplo "datos_invalidos"
  }
}

// Un servidor gratuito (Render) se duerme tras 15 minutos sin visitas y tarda hasta un minuto en despertar. Si una consulta
// no responde, se le da ese minuto (una sola espera compartida por todas las consultas) y se reintenta sola. Mientras, se
// avisa con el evento "servidor-despertando" para que la pantalla lo diga. Sin internet, el intento falla al instante.
export const ESPERA_DESPERTAR_MS = 75000;
let despertando = null;
export function despertarServidor() {
  if (!despertando) {
    if (typeof dispatchEvent === "function" && typeof CustomEvent === "function") dispatchEvent(new CustomEvent("servidor-despertando"));
    const control = new AbortController();
    const reloj = setTimeout(() => control.abort(), ESPERA_DESPERTAR_MS);
    despertando = fetch(BASE + "/salud", { cache: "no-store", signal: control.signal })
      .then((r) => r.ok, () => false)
      .finally(() => { clearTimeout(reloj); setTimeout(() => { despertando = null; }, 30000); });
  }
  return despertando;
}

export async function pedir(ruta, opciones = {}, esperaMs = 20000) {
  const { reintento, ...opcionesFetch } = opciones;
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), esperaMs);
  let respuesta;
  try {
    respuesta = await fetch(BASE + ruta, { ...opcionesFetch, signal: control.signal });
  } catch (e) {
    const agotado = e && e.name === "AbortError";
    clearTimeout(reloj);
    // solo las consultas (GET) se repiten solas; los envios tienen su propia cola y no deben duplicarse
    const consulta = !opcionesFetch.method || opcionesFetch.method === "GET";
    if (consulta && !reintento && await despertarServidor()) return pedir(ruta, { ...opciones, reintento: true }, Math.max(esperaMs, 20000));
    throw new ErrorApi(agotado ? "El servidor tardó demasiado en responder" : "No hay conexión con el servidor", 0, agotado ? "tiempo_agotado" : "sin_conexion");
  } finally {
    clearTimeout(reloj);
  }
  let cuerpo = null;
  try {
    cuerpo = await respuesta.json();
  } catch (e) {
    cuerpo = null;
  }
  if (!respuesta.ok) {
    const error = cuerpo && cuerpo.error ? cuerpo.error : {};
    throw new ErrorApi(error.mensaje || "Error del servidor (" + respuesta.status + ")", respuesta.status, error.codigo || "error");
  }
  return cuerpo;
}

export function obtenerConfiguracion() {
  return pedir("/configuracion", {}, 8000);
}

export function enviarReporte(datos, token) {
  // la llave del celular se agrega al enviar (no al guardar en la cola): asi tambien sirve para reportes guardados antes
  const cuerpo = token && !datos.token_participante ? { ...datos, token_participante: token } : datos;
  return pedir("/reportes", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  }, 60000);     // 60 s: el servidor gratuito puede tardar en despertar y hay hasta 5 fotos
}

export function direccionAproximada(lat, lon) {
  return pedir("/direccion?" + new URLSearchParams({ lat: lat.toFixed(5), lon: lon.toFixed(5) }).toString(), {}, 8000);
}

export function buscarSimilares(lat, lon, categoria, participante, token) {
  const parametros = new URLSearchParams({ lat: String(lat), lon: String(lon), categoria });
  // con la llave de este celular el servidor tambien dice si ese problema ya lo reporto esta misma persona
  if (participante && token) parametros.set("participante_id", participante);
  return pedir("/reportes/similares?" + parametros.toString(), participante && token ? { headers: { "x-token-participante": token } } : {}, 6000);
}

// Si el celular perdio su codigo (Safari borra el almacenamiento tras 7 dias sin abrir el sitio, o se limpiaron los datos),
// el servidor lo devuelve desde su cookie HttpOnly. Solo funciona en la misma direccion web; en las apps no hace falta.
export function recuperarParticipante() {
  // la cookie que guarda el codigo solo existe en la pagina web (mismo sitio); en las apps no hay nada que recuperar
  if (SERVIDOR) return Promise.resolve(null);
  return pedir("/participante/recuperar", { credentials: "same-origin", reintento: true }, 6000);
}
