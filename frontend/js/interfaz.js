// Piezas de interfaz que comparten el formulario y el panel. Los textos entran siempre con textContent (nunca innerHTML):
// asi un dato raro no puede ejecutar codigo.
import { ventanaAbierta, ventanaCerrada } from "./navegacion.js";

const SVG = "http://www.w3.org/2000/svg";
export const $ = (id) => document.getElementById(id);
// La app instalada agrega aquí su gesto para cerrar las ventanas de abajo; en el navegador queda vacío (se cierran con la X)
export const alAbrirHoja = { hacer: null };

// Al saltar a una parte de la pagina (un enlace #algo o scrollIntoView), la cabecera fija no debe taparla. El CSS reserva
// su espacio con scroll-padding-top; aqui se mide la altura real (cambia con la zona segura del celular, la letra o el
// ancho de la pantalla) y se guarda en --alto-barra.
if (typeof document !== "undefined" && typeof ResizeObserver !== "undefined") {
  const medir = () => {
    const barra = document.querySelector("header.barra");
    if (barra) document.documentElement.style.setProperty("--alto-barra", Math.ceil(barra.getBoundingClientRect().height) + "px");
    return barra;
  };
  // y la barra de abajo: con letra grande o en un celular angosto sus nombres pasan a dos renglones y crece
  const medirPestanas = () => {
    const p = document.querySelector("nav.pestanas"), alto = p && getComputedStyle(p).position === "fixed" ? Math.floor(p.getBoundingClientRect().height) : 0;   // hacia abajo: que no quede una rendija
    if (alto) document.documentElement.style.setProperty("--alto-pestanas", alto + "px");
    else if (p && p.offsetParent !== null) document.documentElement.style.removeProperty("--alto-pestanas");       // arriba, en el computador: no tapa nada
  };
  const empezar = () => {
    const barra = medir(), pestanas = document.querySelector("nav.pestanas");
    if (barra) new ResizeObserver(medir).observe(barra);
    if (pestanas) { new ResizeObserver(medirPestanas).observe(pestanas); window.addEventListener("resize", medirPestanas); }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", empezar, { once: true });
  else empezar();
}

// el("button", { class: "boton", onclick: fn }, "Texto", otroNodo)
export function el(etiqueta, atributos, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos || {})) {
    if (valor === false || valor == null) continue;
    if (clave === "class") nodo.className = valor;
    else if (clave === "text") nodo.textContent = valor;
    else if (clave === "style") nodo.style.cssText = valor;      // por CSSOM: setAttribute("style") lo bloquea la politica de contenido del sitio
    else if (clave.startsWith("on")) nodo.addEventListener(clave.slice(2), valor);
    else nodo.setAttribute(clave, valor === true ? "" : valor);
  }
  for (const hijo of hijos.flat()) if (hijo != null && hijo !== false) nodo.append(hijo);
  return nodo;
}

export function icono(nombre, clase = "icono") {
  const dibujo = document.createElementNS(SVG, "svg");
  dibujo.setAttribute("class", clase);
  dibujo.setAttribute("aria-hidden", "true");
  const uso = document.createElementNS(SVG, "use");
  uso.setAttribute("href", "/iconos.svg#i-" + nombre);
  dibujo.append(uso);
  return dibujo;
}

// aviso corto arriba de la pantalla (como las notificaciones del iPhone)
export function aviso(texto, tipo = "ok") {
  let caja = $("avisos");
  if (!caja) { caja = el("div", { class: "avisos", id: "avisos", "aria-live": "polite" }); document.body.append(caja); }
  const nota = el("div", { class: "aviso aviso-" + tipo, role: "status" }, icono(tipo === "error" ? "alerta" : tipo === "info" ? "reloj" : "check"), el("span", { text: texto }));
  caja.append(nota);
  // por encima de todo, también de una ventana abierta: si algo falla ahí dentro, el mensaje tiene que verse
  if (caja.showPopover) { caja.popover = "manual"; if (caja.matches(":popover-open")) caja.hidePopover(); caja.showPopover(); }
  if (tipo === "ok" && navigator.vibrate) navigator.vibrate(10);
  setTimeout(() => nota.classList.add("saliendo"), 3800);
  setTimeout(() => { nota.remove(); if (!caja.childElementCount && caja.hidePopover && caja.matches(":popover-open")) caja.hidePopover(); }, 4300);
}

// pregunta de confirmacion con el mismo estilo del sistema; devuelve true o false.
// Se resuelve al cerrarse la ventana por cualquier camino (botones, X, Esc o tocar fuera): solo "Confirmar" da true.
export function confirmar({ titulo, texto, boton = "Confirmar", cancelar = "Cancelar", peligro = false }) {
  let dialogo = $("dialogo");
  if (!dialogo) { dialogo = el("dialog", { class: "dialogo", id: "dialogo" }); document.body.append(dialogo); }
  return new Promise((resolver) => {
    dialogo.returnValue = "";
    dialogo.replaceChildren(el("div", { class: "dialogo-caja" },
      el("h2", { text: titulo }), el("p", { class: "paso-ayuda", text: texto }),
      el("div", { class: "acciones" },
        el("button", { type: "button", class: "boton boton-secundario", text: cancelar, onclick: () => dialogo.close("no") }),
        el("button", { type: "button", class: "boton " + (peligro ? "boton-peligro" : "boton-primario"), text: boton, onclick: () => dialogo.close("si") }))));
    dialogo.addEventListener("close", () => resolver(dialogo.returnValue === "si"), { once: true });
    dialogo.showModal();
  });
}

// Todas las ventanas (dialog) se pueden cerrar igual en cualquier pantalla: con una X arriba a la derecha, con Esc y
// tocando fuera. Se agrega aqui una sola vez para no depender de que cada ventana se acuerde. data-fija="" lo evita.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.__urbanica) {
  const abrir = HTMLDialogElement.prototype.showModal, cerrar = HTMLDialogElement.prototype.close;
  HTMLDialogElement.prototype.__urbanica = true;
  const ponerX = (d) => {
    if ("fija" in d.dataset) return;
    const caja = d.querySelector(":scope > .dialogo-caja, :scope > .hoja-caja");
    // si la ventana ya trae su propio boton de cerrar (por ejemplo la hoja del panel), no se agrega otro
    if (caja && !caja.querySelector(':scope > .cerrar-dialogo') && !caja.querySelector('[aria-label="Cerrar"]')) {
      caja.prepend(el("button", { type: "button", class: "cerrar-dialogo", "aria-label": "Cerrar", title: "Cerrar", onclick: () => d.close() }, icono("cerrar")));
    }
  };
  HTMLDialogElement.prototype.showModal = function () {
    if (!("fija" in this.dataset)) {
      ponerX(this);
      if (!this.__fuera) {
        this.__fuera = true;
        // si el contenido se redibuja con la ventana abierta (por ejemplo al cargar el detalle), la X vuelve a aparecer
        new MutationObserver(() => { if (this.open) ponerX(this); }).observe(this, { childList: true });
        // tocar el fondo oscuro cierra (el clic cae en el propio dialog, fuera de su caja)
        this.addEventListener("click", (e) => {
          if (e.target !== this || "fija" in this.dataset) return;
          const r = this.getBoundingClientRect();
          const dentro = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
          const caja2 = this.firstElementChild && this.firstElementChild.getBoundingClientRect();
          const enCaja = caja2 && e.clientX >= caja2.left && e.clientX <= caja2.right && e.clientY >= caja2.top && e.clientY <= caja2.bottom;
          if (!dentro || !enCaja) this.close();
        });
      }
    }
    if (!this.__historial) { this.__historial = true; this.addEventListener("close", () => { if (!this.open) ventanaCerrada(this); }); }    // cierre con Esc (si ya se reabrió, no)
    if (alAbrirHoja.hacer && this.classList.contains("hoja")) alAbrirHoja.hacer(this);
    abrir.call(this);
    ventanaAbierta(this);             // la flecha «atrás» la cierra
  };
  HTMLDialogElement.prototype.close = function (...valor) {
    const estaba = this.open;
    cerrar.apply(this, valor);
    if (estaba) ventanaCerrada(this);
  };
}

// los numeros "suben" hasta su valor (da sensacion de panel vivo)
export function contar(nodo, valor, formato = (n) => Number(n).toLocaleString("es-EC")) {
  const final = Number(valor);
  if (!Number.isFinite(final) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { nodo.textContent = formato(final); return; }
  const inicio = performance.now();
  const paso = (ahora) => {
    const t = Math.min(1, (ahora - inicio) / 700);
    nodo.textContent = formato(Math.round(final * (1 - Math.pow(1 - t, 3))));
    if (t < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

// boton que cambia entre Auto / Claro / Oscuro
export function botonTema() {
  const ICONOS = { auto: "auto", claro: "sol", oscuro: "luna" }, NOMBRES = { auto: "Automático", claro: "Claro", oscuro: "Oscuro" };
  const boton = el("button", { type: "button", class: "boton-icono" });
  const pintar = () => {
    const modo = window.MCS_TEMA ? window.MCS_TEMA.modo() : "auto";
    boton.replaceChildren(icono(ICONOS[modo]));
    boton.setAttribute("aria-label", "Apariencia: " + NOMBRES[modo] + ". Toca para cambiar");
    boton.title = "Apariencia: " + NOMBRES[modo];
  };
  boton.addEventListener("click", () => {
    const orden = ["auto", "claro", "oscuro"], ahora = window.MCS_TEMA.modo();
    window.MCS_TEMA.fijar(orden[(orden.indexOf(ahora) + 1) % 3]);
    pintar();
  });
  pintar();
  return boton;
}

// selector de tres opciones (para la pantalla de Ayuda)
// Letra normal o grande (tema.js la aplica antes de pintar). Todo está medido en rem: crece el texto y crecen los botones.
export function selectorLetra() {
  const caja = el("div", { class: "segmentos", role: "group", "aria-label": "Tamaño de la letra" });
  const pintar = () => caja.replaceChildren(...[["normal", "Normal"], ["grande", "Grande"]].map(([clave, texto]) =>
    el("button", { type: "button", "aria-pressed": String(window.MCS_TEMA.letra() === clave), text: texto, onclick: () => { window.MCS_TEMA.fijarLetra(clave); pintar(); } })));
  pintar();
  return caja;
}

export function selectorTema() {
  const opciones = [["auto", "Automático"], ["claro", "Claro"], ["oscuro", "Oscuro"]];
  const caja = el("div", { class: "segmentos", role: "group", "aria-label": "Apariencia" });
  const pintar = () => caja.replaceChildren(...opciones.map(([clave, texto]) =>
    el("button", { type: "button", "aria-pressed": String(window.MCS_TEMA.modo() === clave), text: texto, onclick: () => { window.MCS_TEMA.fijar(clave); pintar(); } })));
  pintar();
  return caja;
}
