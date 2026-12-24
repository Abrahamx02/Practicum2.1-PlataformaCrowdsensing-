// Fotos a pantalla completa: se pasa de una a otra deslizando, se acerca con dos dedos o doble toque y se cierra deslizando
// hacia abajo. También con botones y con el teclado (flechas y Esc).
import { el, icono } from "./interfaz.js";

const entre = (v, a, b) => Math.max(a, Math.min(b, v));

// fotos: [{ url, texto }]
export function abrirVisor(fotos, desde = 0) {
  let i = entre(desde, 0, fotos.length - 1), z = 1, x = 0, y = 0, corrido = 0, bajando = 0;
  const dedos = new Map();
  let gesto = null, ultimo = null, seMovio = false;
  const imagen = el("img", { class: "visor-foto", alt: "", draggable: "false" });
  const pie = el("p", { class: "visor-pie", "aria-live": "polite" });
  const boton = (clase, dibujo, texto, accion) => el("button", { type: "button", class: "visor-boton " + clase, "aria-label": texto, onclick: accion }, icono(dibujo));
  const antes = boton("visor-antes", "atras", "Foto anterior", () => pasar(-1)), despues = boton("visor-despues", "siguiente", "Foto siguiente", () => pasar(1));
  const lienzo = el("div", { class: "visor-lienzo" }, imagen);
  const ventana = el("dialog", { class: "visor", "aria-label": "Foto en grande", "data-fija": "" }, lienzo, antes, despues, boton("visor-cerrar", "cerrar", "Cerrar", () => ventana.close()), pie);

  function pintar(suave = false) {
    imagen.classList.toggle("suave", suave);
    imagen.style.transform = "translate(" + (x + corrido) + "px," + (y + bajando) + "px) scale(" + z + ")";
    ventana.style.setProperty("--velo", String(1 - Math.min(.7, bajando / 400)));
  }
  function mostrar() {
    z = 1; x = y = corrido = bajando = 0;
    imagen.src = fotos[i].url;
    imagen.alt = fotos[i].texto || "Foto " + (i + 1);
    pie.textContent = (fotos[i].texto || "") + (fotos.length > 1 ? (fotos[i].texto ? ", " : "") + (i + 1) + " de " + fotos.length : "");
    antes.hidden = i === 0; despues.hidden = i === fotos.length - 1;
    pintar();
  }
  function pasar(paso) { const n = entre(i + paso, 0, fotos.length - 1); if (n === i) { corrido = 0; pintar(true); return; } i = n; mostrar(); }
  // la foto acercada no se pierde fuera de la pantalla
  function sujetar() {
    const mx = Math.max(0, (imagen.offsetWidth * z - lienzo.clientWidth) / 2), my = Math.max(0, (imagen.offsetHeight * z - lienzo.clientHeight) / 2);
    x = entre(x, -mx, mx); y = entre(y, -my, my);
  }
  const par = () => { const [a, b] = [...dedos.values()]; return { d: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const centro = () => { const c = lienzo.getBoundingClientRect(); return [c.left + c.width / 2, c.top + c.height / 2]; };
  function acercar(nuevo, px, py) { const [cx, cy] = centro(), k = nuevo / z; x = (px - cx) - ((px - cx) - x) * k; y = (py - cy) - ((py - cy) - y) * k; z = nuevo; sujetar(); }

  const conDedo = document.body.classList.contains("con-gestos");      // en el navegador se pasa con las flechas y se cierra con la X
  // El gesto puede empezar encima de una flecha: solo se vuelve gesto si el dedo se mueve; si no, el botón hace lo suyo
  ventana.addEventListener("pointerdown", (e) => {
    if (e.button > 0) return;
    const enBoton = Boolean(e.target.closest("button"));
    if (!enBoton) lienzo.setPointerCapture(e.pointerId);
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (dedos.size === 2) gesto = { tipo: "dos", ...par(), z };
    else if (dedos.size === 1) { seMovio = false; gesto = { tipo: "uno", x: e.clientX, y: e.clientY, ox: x, oy: y, t: Date.now(), eje: null, enBoton }; }
  });
  ventana.addEventListener("pointermove", (e) => {
    if (!dedos.has(e.pointerId) || !gesto) return;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (gesto.tipo === "dos" && dedos.size === 2) { const p = par(); seMovio = true; acercar(entre(gesto.z * p.d / gesto.d, 1, 5), p.x, p.y); pintar(); return; }
    if (gesto.tipo !== "uno") return;
    const dx = e.clientX - gesto.x, dy = e.clientY - gesto.y;
    if (!seMovio && Math.hypot(dx, dy) > 8) { seMovio = true; if (gesto.enBoton) lienzo.setPointerCapture(e.pointerId); }
    if (!seMovio) return;
    if (z > 1.02) { x = gesto.ox + dx; y = gesto.oy + dy; sujetar(); pintar(); return; }
    if (!conDedo) return;
    if (!gesto.eje) gesto.eje = Math.abs(dx) > Math.abs(dy) ? "lados" : "abajo";
    if (gesto.eje === "lados") corrido = (i === 0 && dx > 0) || (i === fotos.length - 1 && dx < 0) ? dx / 3 : dx;
    else bajando = Math.max(0, dy);
    pintar();
  });
  const soltar = (e) => {
    if (!dedos.has(e.pointerId)) return;
    dedos.delete(e.pointerId);
    if (dedos.size === 1) { const [q] = dedos.values(); gesto = { tipo: "uno", x: q.x, y: q.y, ox: x, oy: y, t: Date.now(), eje: z > 1.02 ? null : "nada" }; return; }
    const g = gesto;
    gesto = null;
    if (!g || g.tipo !== "uno") { if (z < 1.05) { z = 1; x = y = 0; } pintar(true); return; }
    const ms = Date.now() - g.t;
    if (!seMovio && e.type === "pointerup") {
      if (g.enBoton) return;
      if (ultimo && Date.now() - ultimo.t < 300 && Math.hypot(e.clientX - ultimo.x, e.clientY - ultimo.y) < 36) { ultimo = null; if (z > 1.02) { z = 1; x = y = 0; } else acercar(2.5, e.clientX, e.clientY); pintar(true); }
      else ultimo = { t: Date.now(), x: e.clientX, y: e.clientY };
      return;
    }
    if (g.eje === "lados" && (Math.abs(corrido) > lienzo.clientWidth * .28 || (Math.abs(corrido) > 40 && Math.abs(corrido) / ms > .45))) { pasar(corrido < 0 ? 1 : -1); return; }
    if (g.eje === "abajo" && (bajando > 120 || (bajando > 40 && bajando / ms > .5))) { ventana.close(); return; }
    corrido = bajando = 0;
    pintar(true);
  };
  ventana.addEventListener("pointerup", soltar);
  ventana.addEventListener("pointercancel", soltar);
  lienzo.addEventListener("wheel", (e) => { e.preventDefault(); acercar(entre(z * (e.deltaY < 0 ? 1.2 : 1 / 1.2), 1, 5), e.clientX, e.clientY); if (z === 1) x = y = 0; pintar(); }, { passive: false });
  // un clic en el fondo negro (no en la foto) cierra, con el mouse
  lienzo.addEventListener("click", (e) => { if (e.target === lienzo && !seMovio && e.pointerType === "mouse") ventana.close(); });
  ventana.addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") pasar(-1); else if (e.key === "ArrowRight") pasar(1); });
  ventana.addEventListener("close", () => ventana.remove(), { once: true });
  document.body.append(ventana);
  ventana.showModal();
  mostrar();
}
