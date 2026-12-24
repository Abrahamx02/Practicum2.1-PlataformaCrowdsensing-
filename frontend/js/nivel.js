// Que se vea bien en un equipo bueno y que nunca se trabe en uno modesto. En automático se mide lo que tardan los primeros
// movimientos de la pantalla; si salen a tirones, se quedan los efectos sencillos en este equipo por dos semanas y se vuelve a probar.
// No pregunta nada ni manda nada a ningún lado.
const LENTO_MS = 34, MOVIMIENTOS = 6;

/** De las muestras (parte de cuadros lentos en cada movimiento), ¿va a tirones? Se mira la del medio: un tropiezo suelto no cuenta. */
export function vaATirones(muestras) {
  if (muestras.length < MOVIMIENTOS) return false;
  const orden = [...muestras].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)] > .45;
}

export function vigilarFluidez() {
  const tema = window.MCS_TEMA, raiz = document.documentElement;
  if (!tema || tema.efectos() !== "auto" || raiz.dataset.ligero !== undefined) return;
  const muestras = [];
  let midiendo = false;
  const medir = () => {
    if (midiendo || document.hidden) return;
    midiendo = true;
    const empezo = performance.now();
    let antes = 0, cuadros = 0, lentos = 0;
    const paso = (ahora) => {
      if (antes) { cuadros++; if (ahora - antes > LENTO_MS) lentos++; }
      antes = ahora;
      if (ahora - empezo < 380) { requestAnimationFrame(paso); return; }
      midiendo = false;
      if (cuadros > 2 && !document.hidden) muestras.push(lentos / cuadros);
      if (muestras.length < MOVIMIENTOS) return;
      for (const e of ["transitionrun", "animationstart"]) document.removeEventListener(e, medir, true);
      if (vaATirones(muestras)) tema.fueLento();
    };
    requestAnimationFrame(paso);
  };
  // mientras la página termina de cargar todo va lento: se empieza después
  setTimeout(() => { for (const e of ["transitionrun", "animationstart"]) document.addEventListener(e, medir, true); }, 4000);
}

/** Una cifra que sube hasta su valor la primera vez que se ve. Con efectos sencillos aparece ya puesta. */
export function contar(nodo, texto) {
  nodo.textContent = texto;
  const partes = /^(\d{1,3}(?:\.\d{3})*)( %)?$/.exec(texto), final = partes ? Number(partes[1].replace(/\./g, "")) : 0;
  if (final < 5 || document.documentElement.dataset.ligero !== undefined || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const empezo = performance.now(), dura = 620;
  const paso = (ahora) => {
    const t = Math.min(1, Math.max(0, (ahora - empezo) / dura)), v = Math.round(final * (1 - (1 - t) ** 3));
    nodo.textContent = t < 1 ? v.toLocaleString("es-ES", { useGrouping: "always" }) + (partes[2] || "") : texto;
    if (t < 1 && nodo.isConnected) requestAnimationFrame(paso); else nodo.textContent = texto;
  };
  requestAnimationFrame(() => requestAnimationFrame(paso));
}
