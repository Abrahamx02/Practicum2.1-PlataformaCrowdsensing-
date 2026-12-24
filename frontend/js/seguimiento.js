// Cómo va un problema, igual en todas las pantallas: los pasos que ya se dieron y el antes y ahora de las fotos.
import { el, icono } from "./interfaz.js";

// pasos: [{ estado: "hecho" | "ahora" | "falta", titulo, detalle }]. Amarillo lo que ya pasó, un punto en lo que sigue, gris lo demás.
export function listaDePasos(pasos) {
  return el("ol", { class: "pasos-caso" }, ...pasos.map((p) => el("li", { class: p.estado },
    el("i", { "aria-hidden": "true" }, p.estado === "hecho" ? icono("check") : null),
    el("div", {}, el("strong", { text: p.titulo }), p.detalle ? el("span", { text: p.detalle }) : null,
      el("span", { class: "solo-lector", text: p.estado === "hecho" ? "Ya está" : p.estado === "ahora" ? "Es lo que sigue" : "Falta" })))));
}

/** El tipo «Otro», suelto en una frase, no dice nada: «Otro problema en Bolívar y Azuay». */
export const tipoEnFrase = (categoria) => (!categoria ? "Problema" : categoria.id === "otro" ? "Otro problema" : categoria.nombre);

/** La vía en corto: tres tramos, amarillo hasta donde va. Para la lista de «Mis reportes». */
export const viaCorta = (hechos, detenida = false) => el("span", { class: "via-corta" + (detenida ? " detenida" : ""), "aria-hidden": "true" }, ...[1, 2, 3].map((n) => el("i", { class: n < hechos ? "hecho" : n === hechos ? "ahora" : "" })));

/** La cabecera de una constancia: la foto en grande que se funde con el asfalto; si no hay foto, el dibujo del tipo de problema. */
export const fotoDeConstancia = (url, categoria, alt = "") => (url ? el("img", { src: url, alt }) : el("span", { class: "constancia-dibujo c-" + categoria, "aria-hidden": "true" }, icono(categoria)));

const entre = (v, a, b) => Math.max(a, Math.min(b, v));

// Las dos fotos encimadas y una línea que se corre con el dedo, el mouse o las flechas. «Antes» y «Ahora» también se tocan.
export function antesYAhora(antes, ahora, { alAbrir } = {}) {
  let corte = 50;
  const deslizador = el("input", { type: "range", class: "solo-lector", min: "0", max: "100", step: "5", value: "50", "aria-label": "Comparar antes y ahora", oninput: () => poner(Number(deslizador.value)) });
  const boton = (texto, clase, valor) => el("button", { type: "button", class: "antes-nombre " + clase, "aria-label": "Ver solo la foto de " + texto.toLowerCase(), text: texto, onclick: () => poner(corte === valor ? 50 : valor, true) });
  const caja = el("div", { class: "antes-ahora" }, el("img", { src: antes, alt: "Cómo estaba", draggable: "false" }),
    el("img", { class: "despues", src: ahora, alt: "Cómo quedó", draggable: "false" }), el("i", { class: "antes-linea", "aria-hidden": "true" }, el("b", {}, icono("atras"), icono("siguiente"))),
    deslizador, boton("Antes", "izq", 100), boton("Ahora", "der", 0),
    alAbrir ? el("button", { type: "button", class: "boton-mapa antes-abrir", "aria-label": "Ver las fotos en grande", title: "Ver en grande", onclick: alAbrir }, icono("ampliar")) : null);
  function poner(v, suave = false) {
    corte = entre(v, 0, 100);
    caja.classList.toggle("suave", suave);
    caja.style.setProperty("--corte", corte + "%");
    if (document.activeElement !== deslizador) deslizador.value = String(corte);
  }
  let dedo = null;
  const mover = (e) => { const c = caja.getBoundingClientRect(); poner((e.clientX - c.left) / c.width * 100); };
  caja.addEventListener("pointerdown", (e) => { if (e.button > 0 || e.target.closest("button")) return; dedo = e.pointerId; caja.setPointerCapture(dedo); mover(e); });
  caja.addEventListener("pointermove", (e) => { if (e.pointerId === dedo) mover(e); });
  for (const t of ["pointerup", "pointercancel"]) caja.addEventListener(t, (e) => { if (e.pointerId === dedo) dedo = null; });
  poner(50);
  return caja;
}

const FECHA = { day: "numeric", month: "long" };
export function diaDicho(iso, conHora = false) {
  const d = new Date(iso), hoy = new Date(), dia = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const dias = Math.round((dia(hoy) - dia(d)) / 86400000);
  const hora = d.toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const texto = dias === 0 ? "Hoy" : dias === 1 ? "Ayer" : d.toLocaleDateString("es-EC", d.getFullYear() === hoy.getFullYear() ? FECHA : { ...FECHA, year: "numeric" });
  return texto + (conHora && dias < 2 ? ", " + hora : "");
}
export const enDias = (n) => (n === 1 ? "1 día" : n + " días");
// «En esta zona tardan unos 6 días». El servidor lo manda solo cuando hay suficientes casos para decirlo.
export const textoDeTarda = (t) => (t ? (t.donde === "zona" ? "En esta zona tardan " : "En Loja tardan ") + (t.dias === 1 ? "cerca de 1 día" : "unos " + t.dias + " días") : "");

// de «Avenida 24 de Mayo y Azuay, barrio El Sagrario» a la esquina (el título) y lo demás (debajo)
export function partirDireccion(texto) {
  if (!texto) return ["", ""];
  const corte = texto.indexOf(", ");
  const calle = (corte < 0 ? texto : texto.slice(0, corte)).replace(/\bAvenida\b/g, "Av.");
  const resto = corte < 0 ? "" : texto.slice(corte + 2);
  return [calle, resto ? resto[0].toUpperCase() + resto.slice(1) : ""];
}
