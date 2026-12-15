// Accesibilidad en el celular: que los botones nunca queden escondidos.
//  - Cuando se abre el teclado, la barra de pestanas se oculta y la barra de acciones de cada paso sube justo encima del teclado
//    (en iPhone el teclado no achica la pagina: se mide con visualViewport y se corre la barra esa distancia).
//  - El campo donde se escribe se centra en pantalla.
//  (Antes un boton flotante "Ver más" avisaba que la pagina seguia; se quito porque tapaba mapas y botones en pantallas
//  chicas. La barra de acciones fija con su sombra ya indica que hay mas abajo.)

const CAMPOS = "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea, select";

export function iniciarTeclado() {
  const raiz = document.documentElement;
  const vv = window.visualViewport;
  let escribiendo = false;

  function medir() {
    const oculto = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
    raiz.style.setProperty("--teclado", oculto + "px");
    document.body.classList.toggle("teclado-abierto", escribiendo || oculto > 120);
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

  medir();
  return {};
}
