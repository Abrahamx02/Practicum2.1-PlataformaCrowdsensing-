// Accesibilidad en el celular: que los botones nunca queden escondidos.
//  - Cuando se abre el teclado, la barra de pestanas se oculta y la barra de acciones de cada paso sube justo encima del teclado
//    (en iPhone el teclado no achica la pagina: se mide con visualViewport y se corre la barra esa distancia).
//  - El campo donde se escribe se centra en pantalla.
//  - Si hay mas contenido abajo, aparece un boton "Ver más" que baja hasta el final.
import { el, icono } from "./interfaz.js";

const CAMPOS = "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select";

export function iniciarTeclado() {
  const raiz = document.documentElement;
  const vv = window.visualViewport;
  let escribiendo = false;

  function medir() {
    const oculto = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    raiz.style.setProperty("--teclado", oculto + "px");
    document.body.classList.toggle("teclado-abierto", escribiendo || oculto > 120);
    revisarMas();
  }

  document.addEventListener("focusin", (e) => {
    if (!e.target.matches || !e.target.matches(CAMPOS)) return;
    // solo en pantallas tactiles: con mouse y teclado fisico no hay teclado en pantalla que tape nada
    escribiendo = !window.matchMedia || window.matchMedia("(pointer: coarse)").matches;
    medir();
    // espera a que el teclado termine de abrir y centra el campo
    setTimeout(() => { if (document.activeElement === e.target) e.target.scrollIntoView({ block: "center", behavior: "smooth" }); }, 320);
  });
  document.addEventListener("focusout", () => {
    escribiendo = false;
    setTimeout(medir, 120);
  });
  if (vv) {
    vv.addEventListener("resize", medir);
    vv.addEventListener("scroll", medir);
  }

  // ---- "Ver más": aviso de que la pantalla sigue hacia abajo ----
  const mas = el("button", { type: "button", class: "ver-mas-abajo", hidden: true, "aria-label": "Hay más contenido abajo. Toca para bajar",
    onclick: () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" }) }, icono("abajo"), el("span", { text: "Ver más" }));
  document.body.append(mas);

  let pendiente = false;
  function revisarMas() {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => {
      pendiente = false;
      const visible = vv ? vv.height : window.innerHeight;
      const faltan = document.documentElement.scrollHeight - (window.scrollY + visible);
      mas.hidden = faltan < 140 || document.body.classList.contains("teclado-abierto") || Boolean(document.querySelector("dialog[open]"));
    });
  }
  window.addEventListener("scroll", revisarMas, { passive: true });
  window.addEventListener("resize", revisarMas);
  new MutationObserver(revisarMas).observe(document.getElementById("contenido") || document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  medir();
  return { revisar: revisarMas };
}
