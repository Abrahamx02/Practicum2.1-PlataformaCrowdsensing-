// Gestos de la app instalada (Android y iPhone). En el navegador no se usan: ahí todo va con botones.
// Son atajos y están hechos para no asustar a nadie: la pantalla acompaña al dedo, valen aunque se hagan despacio o torcidos,
// si uno se arrepiente basta con regresar el dedo, y ninguno envía ni borra nada. Todo tiene también su botón a la vista.
//   hacia abajo, desde el inicio de la página     actualiza lo que se está viendo
//   hacia abajo, sobre una ventana de abajo       la cierra
//   a los lados                                   cambia de pestaña o vuelve al paso anterior del reporte
//   desde el borde izquierdo (iPhone)             vuelve atrás; en Android ya lo hace el sistema
import { el, icono } from "./interfaz.js";

const BORDE_PX = 26;                 // la orilla es del sistema: ahí empieza su gesto de «atrás»
const TOPE_ACTUALIZAR = 120, LISTO_ACTUALIZAR = 56;
let activos = () => true;
export const gestosActivosSi = (condicion) => { activos = condicion; };

// ---------- las cuentas (sin pantalla: se prueban solas) ----------
// Qué quiso hacer el dedo. Se decide una sola vez, apenas se nota la dirección, y no se cambia a mitad de camino.
export function direccionDelGesto(dx, dy, minimo = 10) {
  if (Math.hypot(dx, dy) < minimo) return null;
  if (Math.abs(dx) > Math.abs(dy) * 1.35) return dx > 0 ? "derecha" : "izquierda";
  if (Math.abs(dy) > Math.abs(dx) * 1.1) return dy > 0 ? "abajo" : "arriba";
  return "otro";
}
// ¿Alcanzó? Por distancia, sin apuro (una mano lenta cuenta igual), o por un movimiento corto y rápido en el mismo sentido.
// Si al final el dedo venía de regreso, la persona se arrepintió.
export function gestoCompleto(px, velocidad, distancia, minimo = 32, rapido = 0.35) {
  if (px <= 0 || velocidad <= -rapido) return false;
  return px >= distancia || (px >= minimo && velocidad >= rapido);
}
// el tirón se siente cada vez más pesado, como una lista que ya no da más
export const resistencia = (px, tope) => tope * (1 - Math.exp(-px / (tope * 1.4)));
// velocidad del final del gesto (px por milisegundo): solo cuentan las últimas posiciones
export function velocidadFinal(muestras, ahora, ventana = 90) {
  const utiles = muestras.filter((m) => ahora - m.t <= ventana);
  if (utiles.length < 2) return 0;
  const a = utiles[0], b = utiles[utiles.length - 1];
  return (b.v - a.v) / Math.max(8, b.t - a.t);
}

const hayVentana = () => Boolean(document.querySelector("dialog[open]"));
const sinMovimiento = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
// lo que ya usa el dedo para otra cosa: mapas, deslizadores y zonas que se desplazan a los lados
const NO_TOCAR = ".mapa, input[type=range], textarea, .visor";
function desplazaALosLados(nodo) {
  for (let n = nodo; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
}
const vibrar = (ms) => { if (navigator.vibrate) navigator.vibrate(ms); };
const anotar = (g, v) => { g.muestras.push({ v, t: performance.now() }); if (g.muestras.length > 12) g.muestras.shift(); };

// ---------- deslizar para actualizar ----------
// accion(): lo que se vuelve a pedir en la pantalla que se ve, o null si ahí no hay nada que actualizar.
// contenido: lo que baja con el dedo. La señal lo dice con palabras, no solo con una flecha que gira.
export function deslizarParaActualizar(contenido, accion, alUsar = () => {}) {
  const texto = el("span", { text: "" }), senal = el("div", { class: "actualizar-gesto", role: "status" }, icono("refrescar"), texto);
  document.body.append(senal);
  let g = null, trabajando = false;
  const decir = (t) => { if (texto.textContent !== t) texto.textContent = t; };
  const poner = (y) => {
    contenido.style.transform = y ? "translateY(" + y + "px)" : "";
    senal.style.transform = "translate(-50%, " + y * .82 + "px)";
    senal.style.opacity = String(Math.min(1, y / 34));
    senal.firstChild.style.transform = "rotate(" + Math.round(y * 3.2) + "deg)";
  };
  const guardar = () => {
    contenido.classList.add("volviendo"); senal.classList.add("volviendo"); poner(0);
    setTimeout(() => { contenido.classList.remove("volviendo"); if (!trabajando && !g) decir(""); }, 260);
  };

  document.addEventListener("touchstart", (e) => {
    g = null;
    if (!activos() || trabajando || e.touches.length !== 1 || window.scrollY > 0 || hayVentana() || e.target.closest(NO_TOCAR) || !accion()) return;
    g = { x: e.touches[0].clientX, y: e.touches[0].clientY, tirando: false, px: 0, listo: false, muestras: [] };
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { const t = g.tirando; g = null; if (t) guardar(); return; }
    const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
    if (!g.tirando) {
      const hacia = direccionDelGesto(dx, dy);
      if (!hacia) return;
      if (hacia !== "abajo" || window.scrollY > 0 || !e.cancelable) { g = null; return; }
      g.tirando = true; g.y = e.touches[0].clientY;
      contenido.classList.remove("volviendo"); senal.classList.remove("volviendo");
    }
    if (e.cancelable) e.preventDefault();
    g.px = resistencia(Math.max(0, e.touches[0].clientY - g.y), TOPE_ACTUALIZAR);
    anotar(g, g.px);
    const listo = g.px >= LISTO_ACTUALIZAR;
    if (listo && !g.listo) vibrar(8);
    g.listo = listo;
    senal.classList.toggle("lista", listo);
    decir(listo ? "Suelta para actualizar" : "Baja un poco más");
    poner(g.px);
  }, { passive: false });
  const soltar = async (e) => {
    const f = g;
    g = null;
    if (!f || !f.tirando) return;
    const hacer = e.type === "touchend" && f.listo ? accion() : null;
    if (!hacer) { guardar(); return; }
    trabajando = true;
    alUsar();
    contenido.classList.add("volviendo"); senal.classList.add("volviendo", "trabajando");
    decir("Actualizando…"); poner(LISTO_ACTUALIZAR);
    const desde = Date.now();
    try { await hacer(); decir("Listo"); } catch (err) { decir("No se pudo actualizar"); }
    senal.classList.remove("trabajando");
    await new Promise((r) => setTimeout(r, Math.max(350, 750 - (Date.now() - desde))));       // que se alcance a leer
    trabajando = false;
    senal.classList.remove("lista");
    guardar();
  };
  document.addEventListener("touchend", soltar);
  document.addEventListener("touchcancel", soltar);
}

// ---------- deslizar a los lados ----------
// opciones: { lienzo() lo que se mueve con el dedo, puede("izquierda" | "derecha") si hay a dónde ir, hacer(hacia) }
export function deslizarALosLados(zona, { lienzo, puede, hacer }) {
  let g = null, ocupado = false;
  const soltarLienzo = (nodo, desde) => {
    nodo.style.transform = nodo.style.opacity = "";
    if (desde && !sinMovimiento()) nodo.animate([{ transform: "translateX(" + desde + "px)" }, { transform: "none" }], { duration: 220, easing: "cubic-bezier(.2, .8, .2, 1)" });
  };
  const cancelar = () => { const f = g; g = null; if (f && f.hacia) soltarLienzo(f.nodo, f.visto); };

  zona.addEventListener("touchstart", (e) => {
    if (ocupado) return;
    const t = e.touches[0];
    if (g) { cancelar(); return; }
    if (!activos() || e.touches.length !== 1 || t.clientX <= BORDE_PX || t.clientX >= window.innerWidth - BORDE_PX || hayVentana() ||
        e.target.closest(NO_TOCAR + ", .pestanas, select, input:not([type=radio]):not([type=checkbox])") || desplazaALosLados(e.target)) return;
    g = { x: t.clientX, y: t.clientY, hacia: null, nodo: null, visto: 0, muestras: [] };
  }, { passive: true });
  zona.addEventListener("touchmove", (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { cancelar(); return; }
    const t = e.touches[0];
    if (!g.hacia) {
      const hacia = direccionDelGesto(t.clientX - g.x, t.clientY - g.y, 14);
      if (!hacia) return;
      if ((hacia !== "izquierda" && hacia !== "derecha") || !e.cancelable) { g = null; return; }      // se está leyendo la página
      g.hacia = hacia; g.x = t.clientX; g.nodo = lienzo();
    }
    if (e.cancelable) e.preventDefault();
    g.px = t.clientX - g.x;
    anotar(g, g.px);
    g.va = puede(g.px < 0 ? "izquierda" : "derecha");
    g.visto = g.va ? g.px : Math.sign(g.px) * resistencia(Math.abs(g.px), 40);          // si no hay nada de ese lado, apenas cede
    if (sinMovimiento()) return;
    g.nodo.style.transform = "translateX(" + g.visto + "px)";
    g.nodo.style.opacity = g.va ? String(1 - Math.min(.45, Math.abs(g.px) / window.innerWidth)) : "";
  }, { passive: false });
  zona.addEventListener("touchend", async () => {
    const f = g;
    if (!f || !f.hacia) { g = null; return; }
    const lado = f.px < 0 ? "izquierda" : "derecha", signo = Math.sign(f.px), ancho = window.innerWidth;
    if (!f.va || !gestoCompleto(Math.abs(f.px), velocidadFinal(f.muestras, performance.now()) * signo, Math.min(120, ancho * .27))) { cancelar(); return; }
    g = null; ocupado = true;
    vibrar(6);
    if (!sinMovimiento()) {
      try { await f.nodo.animate([{ transform: "translateX(" + f.visto + "px)", opacity: f.nodo.style.opacity }, { transform: "translateX(" + signo * ancho * .6 + "px)", opacity: 0 }], { duration: 130, easing: "ease-in" }).finished; }
      catch (err) { /* se cambió de pantalla a media animación */ }
    }
    soltarLienzo(f.nodo);
    hacer(lado);
    ocupado = false;
    if (!sinMovimiento()) lienzo().animate([{ transform: "translateX(" + -signo * 56 + "px)", opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 210, easing: "cubic-bezier(.2, .8, .2, 1)" });
  });
  zona.addEventListener("touchcancel", cancelar);
}

// ---------- cerrar una ventana de abajo deslizándola ----------
export function arrastrarParaCerrar(ventana) {
  if (ventana.__arrastrable) return;
  ventana.__arrastrable = true;
  let g = null;
  const caja = () => ventana.firstElementChild;
  // la parte que se desplaza por dentro solo cede el gesto cuando ya está arriba del todo
  const arribaDelTodo = (nodo) => { for (let n = nodo; n && n !== ventana; n = n.parentElement) if (n.scrollTop > 0) return false; return true; };
  function volver() {
    const f = g;
    g = null;
    if (!f || !f.tirando) return;
    const c = caja();
    c.classList.remove("arrastrada"); c.classList.add("soltada");
    c.style.transform = "";
    setTimeout(() => c.classList.remove("soltada"), 240);
  }
  ventana.addEventListener("touchstart", (e) => {
    if (g) { volver(); return; }
    if (!activos() || e.touches.length !== 1 || "fija" in ventana.dataset || e.target.closest(NO_TOCAR) || !arribaDelTodo(e.target)) return;
    g = { x: e.touches[0].clientX, y: e.touches[0].clientY, tirando: false, dy: 0, muestras: [] };
  }, { passive: true });
  ventana.addEventListener("touchmove", (e) => {
    if (!g) return;
    if (e.touches.length !== 1) { volver(); return; }
    if (!g.tirando) {
      const hacia = direccionDelGesto(e.touches[0].clientX - g.x, e.touches[0].clientY - g.y);
      if (!hacia) return;
      if (hacia !== "abajo" || !arribaDelTodo(e.target) || !e.cancelable) { g = null; return; }
      g.tirando = true; g.y = e.touches[0].clientY;
      caja().classList.add("arrastrada");
    }
    if (e.cancelable) e.preventDefault();
    g.dy = Math.max(0, e.touches[0].clientY - g.y);
    anotar(g, g.dy);
    caja().style.transform = "translateY(" + g.dy + "px)";
  }, { passive: false });
  ventana.addEventListener("touchend", () => {
    if (!g || !g.tirando) { g = null; return; }
    if (!gestoCompleto(g.dy, velocidadFinal(g.muestras, performance.now()), Math.min(140, caja().offsetHeight * .28))) { volver(); return; }
    g = null;
    const c = caja();
    c.classList.remove("arrastrada"); c.classList.add("soltada");
    c.style.transform = "translateY(100%)";
    setTimeout(() => { ventana.close(); c.classList.remove("soltada"); c.style.transform = ""; }, sinMovimiento() ? 0 : 180);
  });
  ventana.addEventListener("touchcancel", volver);
}

// ---------- app de iPhone: deslizar desde el borde izquierdo para volver ----------
export function volverDesdeElBorde(volver) {
  const senal = el("div", { class: "borde-gesto", "aria-hidden": "true" }, icono("atras"));
  document.body.append(senal);
  let g = null;
  const poner = (px) => { senal.style.transform = "translate(" + px + "px, -50%)"; senal.style.opacity = String(Math.min(1, px / 30)); senal.classList.toggle("lista", px >= 40); };
  const guardar = () => { senal.classList.add("volviendo"); poner(0); };
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    g = activos() && e.touches.length === 1 && t.clientX <= BORDE_PX ? { x: t.clientX, y: t.clientY, tirando: false, px: 0, muestras: [] } : null;
    if (g) senal.style.top = Math.max(120, Math.min(window.innerHeight - 120, t.clientY)) + "px";
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!g) return;
    const t = e.touches[0];
    if (e.touches.length !== 1) { g = null; guardar(); return; }
    if (!g.tirando) {
      const hacia = direccionDelGesto(t.clientX - g.x, t.clientY - g.y);
      if (!hacia) return;
      if (hacia !== "derecha") { g = null; return; }
      g.tirando = true;
      senal.classList.remove("volviendo");
    }
    if (e.cancelable) e.preventDefault();
    g.px = Math.max(0, t.clientX - g.x);
    anotar(g, g.px);
    poner(resistencia(g.px, 62));
  }, { passive: false });
  document.addEventListener("touchend", () => {
    const f = g;
    g = null;
    if (!f || !f.tirando) return;
    guardar();
    if (gestoCompleto(f.px, velocidadFinal(f.muestras, performance.now()), 78)) { vibrar(6); volver(); }
  });
  document.addEventListener("touchcancel", () => { if (g && g.tirando) guardar(); g = null; });
}
