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
// la prioridad importa mientras el problema sigue abierto; en uno resuelto solo distrae
export const corre = (r) => r.prioridad === "alta" && (r.estado_atencion === "nuevo" || r.estado_atencion === "en_atencion");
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

// Un solo botón «Descargar» con los formatos adentro (en vez de una fila de botones por formato).
// opciones: [{ titulo, detalle, accion }] o "-" para separar grupos. La acción puede ser una promesa (se muestra cargando).
// En pantallas anchas se abre junto al botón; en el celular, como una hoja desde abajo: siempre entera y a la mano.
export function menuDescarga(opciones, texto = "Descargar") {
  const boton = el("button", { type: "button", class: "boton boton-secundario boton-descarga no-imprimir", "aria-haspopup": "menu", "aria-expanded": "false" }, icono("descargar"), texto);
  let cerrarMenu = null;
  const lista = () => el("div", { class: "menu-descarga-lista", role: "menu", "aria-label": texto }, ...opciones.map((o) => (o === "-" ? el("hr") :
    el("button", { type: "button", role: "menuitem", class: "opcion-descarga", onclick: async () => {
      cerrarMenu();
      boton.classList.add("cargando");
      try { await o.accion(); } finally { boton.classList.remove("cargando"); }
    } }, el("strong", { text: o.titulo }), o.detalle ? el("small", { text: o.detalle }) : null))));

  function abrirHojaDeAbajo() {
    const hoja = el("dialog", { class: "hoja", "aria-label": texto }, el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: texto })), lista()));
    hoja.addEventListener("close", () => { hoja.remove(); cerrarMenu = null; boton.setAttribute("aria-expanded", "false"); }, { once: true });
    document.body.append(hoja);
    cerrarMenu = () => hoja.close();
    hoja.showModal();
  }
  function abrirJunto() {
    const menu = lista(), b = boton.getBoundingClientRect(), ancho = Math.min(340, window.innerWidth - 24);
    menu.classList.add("flotante");
    menu.style.width = ancho + "px";
    menu.style.left = Math.max(12, Math.min(window.innerWidth - ancho - 12, b.right - ancho)) + window.scrollX + "px";       // nunca se sale de la pantalla
    menu.style.top = b.bottom + 6 + window.scrollY + "px";
    const fuera = (e) => { if (!menu.contains(e.target) && !boton.contains(e.target)) cerrarMenu(); };
    const teclas = (e) => {
      const items = [...menu.querySelectorAll("button")], i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { cerrarMenu(); boton.focus(); } else if (e.key === "ArrowDown") items[(i + 1) % items.length].focus(); else if (e.key === "ArrowUp") items[(i - 1 + items.length) % items.length].focus(); else return;
      e.preventDefault();
    };
    cerrarMenu = () => { menu.remove(); document.removeEventListener("pointerdown", fuera, true); document.removeEventListener("keydown", teclas); window.removeEventListener("resize", cerrarMenu); cerrarMenu = null; boton.setAttribute("aria-expanded", "false"); };
    document.addEventListener("pointerdown", fuera, true);
    document.addEventListener("keydown", teclas);
    window.addEventListener("resize", cerrarMenu);
    document.body.append(menu);
    menu.querySelector("button").focus({ preventScroll: true });
  }
  boton.addEventListener("click", () => {
    if (cerrarMenu) { cerrarMenu(); return; }
    boton.setAttribute("aria-expanded", "true");
    if (window.innerWidth < 720) abrirHojaDeAbajo(); else abrirJunto();
  });
  return boton;
}

// Lo que el operador necesita saber de un dato dudoso, dicho para quien va a ir al lugar (sin puntajes ni nombres técnicos)
const AVISO_AL_IR = [
  ["baja precisión", (r) => "El GPS no fue preciso" + (r.precision_m != null ? " (±" + Math.round(r.precision_m) + " m)" : "") + ": el problema puede estar un poco más allá."],
  ["enviado en movimiento", () => "Se envió en movimiento, quizá desde un carro o un bus: el lugar puede estar corrido."],
  ["ubicación puesta a mano", () => "La persona corrigió el punto en el mapa: confirma el lugar con la referencia."],
];
export function avisoAlIr(r) {
  const motivo = r.motivo_calidad || "", dichos = AVISO_AL_IR.filter(([m]) => motivo.includes(m)).map(([, texto]) => texto(r));
  if (!dichos.length && r.estado_calidad === "revisar") dichos.push("Algo no cuadra del todo en este reporte: confírmalo en el lugar.");
  return dichos.join(" ");
}
