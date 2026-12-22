// La flecha «atrás» del navegador (y el botón o gesto de atrás del celular) funciona como se espera: vuelve a la pantalla
// anterior de Urbánica y cierra la ventana que esté abierta, en lugar de sacar a la persona de la página.
//
// Cada pantalla es una entrada del historial con su estado ({ vista: "mis" }, { vista: "reportar", paso: 2 }...) y cada
// ventana abierta (<dialog>) agrega una más. Si la ventana se cierra con su propio botón, su entrada se retira: así nunca
// hay que tocar «atrás» dos veces para lo mismo. Lo usan la app y el panel; interfaz.js avisa cuando se abre una ventana.

let aplicar = null;                 // aplicar(estado): muestra esa pantalla. Devuelve el estado que de verdad quedo a la vista.
let actual = null;                  // estado de la pantalla visible
let indice = 0;                     // posicion en el historial propio (0 = la primera pantalla)
let esperando = false;              // se pidio history.go(-n) y todavia no llega su popstate
let porRetirar = 0;                 // ventanas cerradas a mano cuya entrada falta quitar
let programado = false;
let aplicando = false;
const cola = [];                    // pantallas nuevas pedidas mientras tanto
const ventanas = [];                // ventanas abiertas, de abajo hacia arriba
const pantallas = [];               // estados por posicion, para saber que hay justo antes

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const entrada = () => ({ urbanica: 1, estado: actual, indice, ventanas: ventanas.length });
const activo = () => aplicar !== null && typeof history !== "undefined";

function escribir(metodo, direccion) {
  if (metodo === "pushState") indice++;
  pantallas.length = indice + 1;
  pantallas[indice] = ventanas.length ? null : actual;
  history[metodo](entrada(), "", direccion);
}

// direccion(estado): la dirección que se ve arriba para esa pantalla (o undefined para no cambiarla)
let direccionDe = () => undefined;

export function iniciarNavegacion(estado, alAplicar, direccion) {
  aplicar = alAplicar; actual = estado; indice = 0; cola.length = 0; pantallas.length = 0; ventanas.length = 0;
  porRetirar = 0; esperando = false;
  if (direccion) direccionDe = direccion;
  escribir("replaceState", direccionDe(actual));
}

// La sesión terminó: esta entrada queda limpia y las anteriores ya no llevan a ninguna parte.
export function terminarNavegacion(direccion) {
  aplicar = null; actual = null; cola.length = 0; ventanas.length = 0; porRetirar = 0; esperando = false;
  if (typeof history !== "undefined") history.replaceState(null, "", direccion);
}

function despachar() {
  if (programado) return;
  programado = true;
  Promise.resolve().then(() => {
    programado = false;
    if (!activo() || esperando) return;
    // una ventana que se cierra para ir a otra pantalla: la pantalla nueva ocupa el lugar de la ventana
    while (porRetirar > 0 && cola.length) { porRetirar--; actual = cola.shift(); escribir("replaceState", direccionDe(actual)); }
    if (porRetirar > 0) {
      const n = Math.min(porRetirar, indice);
      porRetirar = 0;
      if (n > 0) {
        esperando = true;
        history.go(-n);
        setTimeout(() => { if (esperando) { esperando = false; despachar(); } }, 600);     // por si el navegador no avisa
        return;
      }
    }
    while (cola.length) { actual = cola.shift(); escribir("pushState", direccionDe(actual)); }
  });
}

// Se mostró otra pantalla. La que ya se veía no se repite en el historial.
export function anotar(estado) {
  if (!activo() || aplicando || igual(estado, cola.length ? cola[cola.length - 1] : actual)) return;
  cola.push(estado);
  despachar();
}

// La pantalla cambió pero no es un paso nuevo (por ejemplo, el reporte ya se envió: no se vuelve a «Revisa y envía»).
export function reemplazar(estado) {
  if (!activo() || aplicando) return;
  if (cola.length) { cola[cola.length - 1] = estado; return; }
  if (ventanas.length || esperando || porRetirar) { cola.push(estado); despachar(); return; }
  actual = estado;
  escribir("replaceState", direccionDe(actual));
}

// Botón «atrás» propio de la pantalla. Si lo anterior es justo esa pantalla, se retrocede de verdad; si no, se muestra.
export function volverA(estado, mostrar) {
  if (activo() && !esperando && !ventanas.length && indice > 0 && igual(pantallas[indice - 1], estado)) { history.back(); return; }
  mostrar();
}

export function ventanaAbierta(ventana) {
  if (!activo() || ventanas.includes(ventana)) return;
  ventanas.push(ventana);
  // se cerró otra en este mismo momento (de una hoja a una pregunta): se reusa su entrada
  if (porRetirar > 0 && !esperando) { porRetirar--; escribir("replaceState"); return; }
  if (esperando) return;                // su entrada se agrega cuando termine el retroceso (ver popstate)
  escribir("pushState");
}

export function ventanaCerrada(ventana) {
  const i = ventanas.indexOf(ventana);
  if (i < 0) return;
  ventanas.splice(i, 1);
  porRetirar++;
  despachar();
}

function alRetroceder(evento) {
  const e = evento.state;
  if (!activo()) return;
  if (!e || e.urbanica !== 1) return;                     // un #enlace interno u otra cosa: no es nuestro
  const atras = e.indice < indice;
  indice = e.indice;
  if (esperando) {                                        // el retroceso que pedimos nosotros: no cambia nada a la vista
    esperando = false;
    if (ventanas.length > e.ventanas) escribir("pushState");
    despachar();
    return;
  }
  let cerro = false;
  while (ventanas.length > e.ventanas) {                  // «atrás» con una ventana abierta: la cierra y nada más
    const v = ventanas.pop();
    v.close();
    cerro = true;
  }
  if (e.estado && !igual(e.estado, actual)) {
    aplicando = true;                                     // mostrar una pantalla anterior no es ir a una nueva
    let quedo = e.estado;
    try { quedo = aplicar(e.estado) || e.estado; } finally { aplicando = false; }
    const repetida = igual(quedo, actual);
    actual = quedo;
    if (!igual(quedo, e.estado)) escribir("replaceState", direccionDe(actual));
    // esa pantalla ya no existe (el reporte que se revisaba se envió) y se cae en la misma que se veía: se sigue de largo
    if (repetida && atras && indice > 0) history.back();
    return;
  }
  if (!cerro && atras && indice > 0) history.back();      // entrada repetida: un solo toque tiene que bastar
}
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("popstate", alRetroceder);
