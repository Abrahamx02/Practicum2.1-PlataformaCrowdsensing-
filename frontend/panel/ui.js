// Piezas del panel. Lo general (el, icono, aviso, confirmar, contar) viene de ../js/interfaz.js y se comparte con el formulario.
import { el, icono } from "../js/interfaz.js";
export { $, aviso, confirmar, contar, el, icono } from "../js/interfaz.js";

const SVG = "http://www.w3.org/2000/svg";
export const num = (n) => Number(n).toLocaleString("es-EC");
export const NOMBRE_ESTADO = { aceptar: "Aceptado", revisar: "Por revisar", descartar: "Descartado", sin_calcular: "Sin calcular" };
export const NOMBRE_DIMENSION = { completitud: "Completo", validez: "Con sentido", exactitud: "Ubicación", consistencia: "Fecha", unicidad: "No repetido", oportunidad: "Rapidez" };

export function nombreCategoria(config, id) {
  const c = config && config.categorias.find((x) => x.id === id);
  return c ? c.nombre : id;
}

// hora de 24 h: se lee igual en todas partes y no deja puntos sueltos («a. m.») en medio de las frases
export const hora = (iso) => new Date(iso).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const fechaLarga = (iso) => new Date(iso).toLocaleString("es-EC", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(/\./g, "");
export const fechaCorta = (iso) => new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short", year: "numeric" }).replace(/\./g, "");

// "1 reporte", "4 reportes"
export const cuantos = (n, uno, varios) => num(n) + " " + (Number(n) === 1 ? uno : varios);
// 10080 min se lee mejor como "7 días"
export function minutosLegibles(m) {
  if (m >= 1440 && m % 1440 === 0) return cuantos(m / 1440, "día", "días");
  if (m >= 60 && m % 60 === 0) return cuantos(m / 60, "hora", "horas");
  return num(m) + " min";
}
export const porciento = (n) => Number(n).toLocaleString("es-EC", { maximumFractionDigits: 2 }) + " %";

// "hace 5 min", "hace 3 h", "ayer 14:05" o "12 dic"
export function hace(iso) {
  const segundos = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (segundos < 45) return "hace un momento";
  if (segundos < 3600) return "hace " + Math.round(segundos / 60) + " min";
  if (segundos < 86400) return "hace " + Math.round(segundos / 3600) + " h";
  if (segundos < 172800) return "ayer " + hora(iso);
  return new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short" }).replace(".", "");
}

export function pildora(estado, puntaje) {
  const clave = estado || "sin_calcular";
  return el("span", { class: "pildora p-" + clave }, el("i"), puntaje != null ? NOMBRE_ESTADO[clave] + " " + Math.round(puntaje) : NOMBRE_ESTADO[clave]);
}

export const colorDeNota = (p) => (p >= 80 ? "ok" : p >= 50 ? "aviso" : "malo");

// anillo de progreso (SVG) que se llena solo
export function anillo(porcentaje, centro, subtitulo, clase = "") {
  const r = 52, c = 2 * Math.PI * r;
  const dibujo = document.createElementNS(SVG, "svg");
  dibujo.setAttribute("viewBox", "0 0 140 140");
  dibujo.setAttribute("class", "anillo-progreso " + clase);
  dibujo.setAttribute("role", "img");
  dibujo.setAttribute("aria-label", centro + " " + subtitulo);
  const circulo = (clase2) => { const e = document.createElementNS(SVG, "circle"); e.setAttribute("class", clase2); e.setAttribute("cx", 70); e.setAttribute("cy", 70); e.setAttribute("r", r); return e; };
  const fondo = circulo("fondo"), valor = circulo("valor");
  valor.setAttribute("stroke-dasharray", c.toFixed(1));
  valor.setAttribute("stroke-dashoffset", c.toFixed(1));
  requestAnimationFrame(() => requestAnimationFrame(() => valor.setAttribute("stroke-dashoffset", (c * (1 - Math.min(1, Math.max(0, porcentaje) / 100))).toFixed(1))));
  const texto = (y, clase2, contenido) => { const t = document.createElementNS(SVG, "text"); t.setAttribute("x", 70); t.setAttribute("y", y); if (clase2) t.setAttribute("class", clase2); t.textContent = contenido; return t; };
  dibujo.append(fondo, valor, texto(74, "", centro), texto(91, "sub", subtitulo));
  return dibujo;
}

// tarjeta con titulo (la unidad basica de todas las pestañas)
export function tarjeta(titulo, ...contenido) {
  return el("section", { class: "tarjeta" }, titulo ? el("h2", { text: titulo }) : null, ...contenido);
}
export { icono as iconoPanel };

export const NOMBRE_ATENCION = { nuevo: "Recibido", en_atencion: "En atención", resuelto: "Resuelto", no_procede: "No procede" };
export const NOMBRE_PRIORIDAD = { alta: "Alta", media: "Media", baja: "Baja" };
export const NOMBRE_ROL = { visualizador: "Visualizador de datos", operador: "Operador municipal", administrador: "Administrador" };

// Numero de reporte como una placa de calle: asfalto y amarillo de senal. Es la marca propia de Urbanica y se usa igual
// en todas partes donde aparece un numero de reporte.
export function placa(id) {
  return el("span", { class: "placa", text: "#" + id, "aria-label": "Reporte número " + id });
}

export function pildoraAtencion(clave) {
  return el("span", { class: "pildora a-" + clave }, el("i"), NOMBRE_ATENCION[clave] || clave);
}

// texto corto en bytes
export function bytes(n) {
  if (n == null) return "—";
  if (n < 1024) return n + " B";
  if (n < 1048576) return Math.round(n / 1024) + " KB";
  if (n < 1073741824) return (n / 1048576).toFixed(1).replace(".", ",") + " MB";
  return (n / 1073741824).toFixed(2).replace(".", ",") + " GB";
}

// boton que muestra que esta trabajando mientras espera una promesa
export async function conCarga(boton, trabajo) {
  if (boton) { boton.disabled = true; boton.classList.add("cargando"); }
  try { return await trabajo(); } finally { if (boton) { boton.disabled = false; boton.classList.remove("cargando"); } }
}

export function encabezado(titulo, ...extra) {
  return el("div", { class: "encabezado-vista" }, el("h2", { text: titulo }), ...extra);
}

// Selector de archivo con texto en espanol (el control del navegador sale en el idioma del sistema: "Choose File...")
export function selectorArchivo(entrada, texto = "Elegir archivo") {
  const nombre = el("span", { class: "archivo-nombre", text: "Ningún archivo elegido" });
  entrada.addEventListener("change", () => { nombre.textContent = entrada.files[0] ? entrada.files[0].name : "Ningún archivo elegido"; });
  return el("label", { class: "archivo" }, entrada, el("span", { class: "boton boton-secundario boton-chico" }, icono("archivo"), texto), nombre);
}

// 161 h se lee mejor como "6,7 días": horas hasta 48, despues dias con un decimal
export function duracionLegible(horas) {
  if (horas == null) return "—";
  return horas < 48 ? Math.round(horas) + " h" : (horas / 24).toLocaleString("es-EC", { maximumFractionDigits: 1 }) + " días";
}

// Un solo boton "Descargar" con los formatos adentro (en vez de una fila de botones por formato).
// opciones: [{ titulo, detalle, accion }] o "-" para separar grupos. La accion puede ser una promesa (se muestra cargando).
export function menuDescarga(opciones, texto = "Descargar") {
  const caja = el("details", { class: "menu-descarga no-imprimir" });
  const boton = el("summary", { class: "boton boton-secundario" }, icono("descargar"), texto, icono("siguiente", "icono flecha"));
  const lista = el("div", { class: "menu-descarga-lista", role: "menu" });
  for (const o of opciones) {
    if (o === "-") { lista.append(el("hr")); continue; }
    const b = el("button", { type: "button", role: "menuitem", class: "opcion-descarga" },
      el("strong", { text: o.titulo }), o.detalle ? el("small", { text: o.detalle }) : null);
    b.addEventListener("click", async () => {
      caja.open = false;
      boton.classList.add("cargando");
      try { await o.accion(); } finally { boton.classList.remove("cargando"); }
    });
    lista.append(b);
  }
  caja.append(boton, lista);
  // se cierra al tocar fuera o con Escape
  document.addEventListener("click", (e) => { if (caja.open && !caja.contains(e.target)) caja.open = false; });
  caja.addEventListener("keydown", (e) => { if (e.key === "Escape" && caja.open) { caja.open = false; boton.focus(); } });
  return caja;
}
