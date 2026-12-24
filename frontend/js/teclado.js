// Que los botones nunca queden escondidos al escribir en el celular.
//  - Cuando el teclado se abre de verdad, la barra de pestañas se oculta y la barra de acciones de cada paso sube justo encima
//    (en iPhone el teclado no achica la página: se mide con visualViewport y se corre la barra esa distancia).
//  - El campo donde se escribe se centra en pantalla.
// Que un campo tenga el foco no significa que haya teclado: una lista desplegable, una fecha o un deslizador conservan el foco
// después de elegir, y el teclado también se puede cerrar con «atrás» sin salir del campo. Por eso se mira la altura libre.

const DE_ESCRIBIR = "textarea, input:not([type]), input[type=text], input[type=search], input[type=password], input[type=number], input[type=email], input[type=tel]";
const MINIMO_PX = 120;              // la barra de direcciones del navegador se esconde y achica menos que esto; un teclado, mucho más

// ¿está abierto el teclado? alturaLibre: la mayor altura vista con este ancho (sin teclado)
export const tecladoAbierto = (escribiendo, alturaLibre, altura) => escribiendo && alturaLibre - altura > MINIMO_PX;

export function iniciarTeclado() {
  const raiz = document.documentElement, vv = window.visualViewport;
  const tactil = () => !window.matchMedia || window.matchMedia("(pointer: coarse)").matches;
  const altura = () => Math.round(vv ? vv.height * vv.scale : window.innerHeight);      // × escala: acercar la página con los dedos no es un teclado
  let ancho = window.innerWidth, libre = altura(), escribiendo = false, apretando = false;

  function medir() {
    if (apretando) return;            // con el dedo sobre un botón nada se mueve de lugar: el toque llega a donde apuntó
    if (window.innerWidth !== ancho) { ancho = window.innerWidth; libre = altura(); }   // giró el celular
    libre = Math.max(libre, altura());
    const abierto = tecladoAbierto(escribiendo, libre, altura());
    const tapado = vv && abierto ? Math.max(0, Math.round(window.innerHeight - vv.height * vv.scale - vv.offsetTop)) : 0;
    raiz.style.setProperty("--teclado", tapado + "px");
    // en iPhone, al abrir el teclado la página se corre hacia arriba: lo que está fijo arriba baja esa misma distancia
    raiz.style.setProperty("--vista-arriba", (vv && abierto ? Math.max(0, Math.round(vv.offsetTop)) : 0) + "px");
    document.body.classList.toggle("teclado-abierto", abierto);
  }

  document.addEventListener("focusin", (e) => {
    escribiendo = Boolean(e.target.matches && e.target.matches(DE_ESCRIBIR)) && tactil();
    medir();
    if (!escribiendo) return;
    // espera a que el teclado termine de abrir y centra el campo
    setTimeout(() => { medir(); if (document.activeElement === e.target) e.target.scrollIntoView({ block: "center", behavior: "smooth" }); }, 320);
  });
  document.addEventListener("pointerdown", () => { apretando = true; }, true);
  for (const t of ["pointerup", "pointercancel"]) document.addEventListener(t, () => { apretando = false; setTimeout(medir, 60); }, true);
  document.addEventListener("focusout", () => { escribiendo = false; setTimeout(medir, 60); });
  // después de elegir en una lista o una fecha, el campo suelta el foco: nada queda «abierto» esperando un toque en otro lado
  document.addEventListener("change", (e) => {
    if (tactil() && e.target.matches && e.target.matches("select, input[type=date]")) setTimeout(() => e.target.blur(), 0);
  });
  if (vv) { vv.addEventListener("resize", medir); vv.addEventListener("scroll", medir); }
  window.addEventListener("resize", medir);
  medir();
  return { medir };
}
