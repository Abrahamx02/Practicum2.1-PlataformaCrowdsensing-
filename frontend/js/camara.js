// La cámara del mapa: qué se ve, a qué zoom, y todos los gestos para moverse. La usan todos los mapas de Urbánica (el del
// paso «Dónde», «Ciudad», el del panel y el de «Cómo llegar») para que se manejen igual:
//   un dedo o el mouse: arrastrar, con impulso al soltar        dos dedos: acercar y mover a la vez
//   doble toque: acercar; doble toque y arrastrar: zoom con un dedo      toque con dos dedos: alejar
//   rueda o panel táctil del computador: zoom hacia el puntero      teclado: flechas, + y -
import { aGeo, aMundo } from "./geomapa.js";

const TOQUE_PX = 8, MOUSE_PX = 4;            // moverse menos que esto es un toque, no un arrastre
const DOBLE_MS = 300, DOBLE_PX = 36;
const IMPULSO_MS = 325;                      // cuánto tarda en frenarse el impulso (como las listas del celular)
const entre = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- cuentas (sin pantalla: se prueban con node) ----------
// el lugar que se ve en el píxel (px, py)
export function lugarEn(vista, px, py) {
  const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z);
  const [lon, lat] = aGeo(cx - vista.w / 2 + px, cy - vista.h / 2 + py, vista.z);
  return { lat, lon };
}
export function pixelDe(vista, lat, lon) {
  const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z), [x, y] = aMundo(lon, lat, vista.z);
  return [x - cx + vista.w / 2, y - cy + vista.h / 2];
}
// mueve el centro para que `lugar` quede justo en el píxel (px, py)
export function ponerEn(vista, lugar, px, py) {
  const [x, y] = aMundo(lugar.lon, lugar.lat, vista.z);
  [vista.lon, vista.lat] = aGeo(x - px + vista.w / 2, y - py + vista.h / 2, vista.z);
  vista.lat = entre(vista.lat, -84, 84);
  return vista;
}
// cambia el zoom sin que se mueva lo que está bajo el dedo o el puntero
export function acercarHacia(vista, z, px, py) {
  const lugar = lugarEn(vista, px, py);
  vista.z = z;
  return ponerEn(vista, lugar, px, py);
}
// el centro y el zoom con los que caben todos los puntos [lat, lon], dejando libre `borde` { arriba, abajo, lados }
export function queQuepan(vista, puntos, zMin, zMax, borde = {}) {
  const { arriba = 40, abajo = 40, lados = 36 } = borde;
  const lats = puntos.map((p) => p[0]), lons = puntos.map((p) => p[1]);
  const [x1, y1] = aMundo(Math.min(...lons), Math.max(...lats), 0), [x2, y2] = aMundo(Math.max(...lons), Math.min(...lats), 0);
  const ancho = Math.max(60, vista.w - lados * 2), alto = Math.max(60, vista.h - arriba - abajo);
  const z = entre(Math.min(Math.log2(ancho / Math.max(1e-9, x2 - x1)), Math.log2(alto / Math.max(1e-9, y2 - y1))), zMin, zMax);
  const [lon, lat] = aGeo((x1 + x2) / 2, (y1 + y2) / 2, 0);
  const [cx, cy] = aMundo(lon, lat, z);
  const [lonC, latC] = aGeo(cx, cy + (abajo - arriba) / 2, z);
  return { lat: latC, lon: lonC, z };
}

const quieto = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- cámara con gestos ----------
// opciones:
//   zMin, zMax               ignorar: selector de lo que no arrastra el mapa (botones, tarjetas)
//   alCentro: true           el zoom siempre va al centro (el pin fijo del paso «Dónde»)
//   limitar(vista)           corrige la vista mientras se arrastra (por ejemplo, para no salir de la ciudad)
//   alDibujar(vista, moviendo)      una vez por cuadro, como mucho
//   alQuedarQuieta(vista, porGesto) cuando deja de moverse: aquí se piden los datos
//   alTocar(lugar, evento)          un toque en el mapa, sin arrastrar       alEmpezar()     empezó un gesto
export function crearCamara(caja, opciones) {
  const { zMin = 11, zMax = 19, ignorar = "button, a, input, select, label", alCentro = false } = opciones;
  const limitar = opciones.limitar || (() => {});
  const vista = { lon: -79.2, lat: -3.99, z: 14, w: 0, h: 0 };
  const dedos = new Map();
  let cuadro = 0, animacion = 0, enGesto = false, arrastro = false, reloj = 0, porGesto = false;
  let inicio = null;                  // cómo empezó el gesto de dos dedos o el zoom con un dedo
  let esperaToque = 0, ultimoToque = null, muestras = [], zObjetivo = null, anclaRueda = null, dosDedos = null;

  const enMovimiento = () => enGesto || animacion !== 0;
  function dibujar() {
    if (cuadro) return;
    cuadro = requestAnimationFrame(() => { cuadro = 0; if (vista.w && vista.h) opciones.alDibujar(vista, enMovimiento()); });
  }
  function dibujarYa() { cancelAnimationFrame(cuadro); cuadro = 0; if (vista.w && vista.h) opciones.alDibujar(vista, enMovimiento()); }
  function aquietar(gesto) {
    porGesto = porGesto || gesto;
    clearTimeout(reloj);
    reloj = setTimeout(() => {
      if (enMovimiento()) return;
      const g = porGesto;
      porGesto = false;
      dibujarYa();
      if (opciones.alQuedarQuieta) opciones.alQuedarQuieta(vista, g);
    }, 40);
  }
  function medir() { vista.w = caja.clientWidth; vista.h = caja.clientHeight; }
  function frenar() { if (animacion) cancelAnimationFrame(animacion); animacion = 0; zObjetivo = null; }

  // corre `paso(t)` de 0 a 1 con una salida suave
  function animar(ms, paso, gesto = false) {
    frenar();
    if (quieto() || ms <= 0) { paso(1); aquietar(gesto); dibujar(); return; }
    const t0 = performance.now();
    const seguir = (ahora) => {
      const t = Math.min(1, (ahora - t0) / ms);
      paso(1 - Math.pow(1 - t, 3));
      animacion = t < 1 ? requestAnimationFrame(seguir) : 0;
      dibujar();
      if (t >= 1) aquietar(gesto);
    };
    animacion = requestAnimationFrame(seguir);
  }

  function acercar(pasos, px = vista.w / 2, py = vista.h / 2, gesto = true) {
    const desde = vista.z, hasta = entre(Math.round((desde + pasos) * 2) / 2, zMin, zMax);
    if (alCentro) { px = vista.w / 2; py = vista.h / 2; }
    if (hasta === desde) return;
    const lugar = lugarEn(vista, px, py);
    animar(220, (t) => { vista.z = desde + (hasta - desde) * t; ponerEn(vista, lugar, px, py); limitar(vista); }, gesto);
  }

  function ir({ lat, lon, z = vista.z }, suave = true) {
    z = entre(z, zMin, zMax);
    const [x, y] = pixelDe(vista, lat, lon), lejos = Math.hypot(x - vista.w / 2, y - vista.h / 2) > Math.max(vista.w, vista.h) * 2.5;
    if (!suave || !vista.w || lejos) { frenar(); Object.assign(vista, { lat, lon, z }); dibujar(); aquietar(false); return; }
    const a = { ...vista }, [ax, ay] = aMundo(a.lon, a.lat, 0), [bx, by] = aMundo(lon, lat, 0);
    animar(380, (t) => {
      vista.z = a.z + (z - a.z) * t;
      // el centro avanza según lo que falta en pantalla: acercarse y desplazarse terminan juntos, sin dar un latigazo
      const k = Math.abs(z - a.z) < 0.01 ? t : (1 - Math.pow(2, -(z - a.z) * t)) / (1 - Math.pow(2, -(z - a.z)));
      [vista.lon, vista.lat] = t === 1 ? [lon, lat] : aGeo(ax + (bx - ax) * k, ay + (by - ay) * k, 0);
    });
  }

  // ---------- dedos y mouse ----------
  const local = (e) => { const c = caja.getBoundingClientRect(); return [e.clientX - c.left, e.clientY - c.top]; };
  const centroDeDedos = () => { const [a, b] = [...dedos.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(12, Math.hypot(a.x - b.x, a.y - b.y)) }; };

  function empezarConDos() {
    const c = centroDeDedos();
    inicio = { tipo: "dos", d: c.d, z: vista.z, lugar: alCentro ? null : lugarEn(vista, c.x, c.y) };
    muestras = [];
  }

  caja.addEventListener("pointerdown", (e) => {
    // un botón no arrastra el mapa, salvo que ya haya otro dedo encima: al pellizcar, el segundo cae donde caiga
    if (e.button > 0 || (!dedos.size && ignorar && e.target.closest(ignorar) && !e.target.closest("[data-arrastra]"))) return;
    if (dedos.size >= 2) return;
    const [x, y] = local(e);
    if (!dedos.size) {
      window.addEventListener("pointermove", mover);
      window.addEventListener("pointerup", soltar);
      window.addEventListener("pointercancel", soltar);
      arrastro = false; muestras = []; dosDedos = null; inicio = null;
    }
    const venia = animacion !== 0;
    frenar();
    if (venia) { arrastro = true; aquietar(true); }          // tocar mientras se desliza solo lo frena
    dedos.set(e.pointerId, { x, y, x0: x, y0: y });
    enGesto = true;
    if (opciones.alEmpezar) opciones.alEmpezar();
    if (dedos.size === 2) { dosDedos = { t: performance.now(), movio: false }; empezarConDos(); return; }
    if (e.pointerType !== "mouse" && ultimoToque && performance.now() - ultimoToque.t < DOBLE_MS && Math.hypot(x - ultimoToque.x, y - ultimoToque.y) < DOBLE_PX) {
      inicio = { tipo: "doble", y, z: vista.z, px: x, py: y, movio: false };
      arrastro = true;                                       // el segundo toque nunca abre lo que hay debajo
    }
  });

  function mover(e) {
    const p = dedos.get(e.pointerId);
    if (!p) return;
    const [x, y] = local(e), dx = x - p.x, dy = y - p.y;
    p.x = x; p.y = y;
    const umbral = e.pointerType === "mouse" ? MOUSE_PX : TOQUE_PX;
    if (dedos.size === 2 && inicio && inicio.tipo === "dos") {
      const c = centroDeDedos(), z = entre(inicio.z + Math.log2(c.d / inicio.d), zMin, zMax);
      if (Math.abs(c.d - inicio.d) > 10 || Math.hypot(x - p.x0, y - p.y0) > umbral) dosDedos.movio = arrastro = true;
      if (alCentro) vista.z = z;
      else { vista.z = z; ponerEn(vista, inicio.lugar, c.x, c.y); }
      limitar(vista);
      dibujar();
      return;
    }
    if (inicio && inicio.tipo === "doble") {
      if (Math.abs(y - inicio.y) > umbral) inicio.movio = true;
      if (!inicio.movio) return;
      const z = entre(inicio.z + (y - inicio.y) / 110, zMin, zMax);
      if (alCentro) vista.z = z; else acercarHacia(vista, z, inicio.px, inicio.py);
      limitar(vista);
      dibujar();
      return;
    }
    if (!arrastro) {
      if (Math.hypot(x - p.x0, y - p.y0) <= umbral) { return; }
      arrastro = true;
      caja.classList.add("arrastrando");
    }
    const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z);
    [vista.lon, vista.lat] = aGeo(cx - dx, cy - dy, vista.z);
    vista.lat = entre(vista.lat, -84, 84);
    limitar(vista);
    const ahora = performance.now();
    muestras.push([ahora, x, y]);
    while (muestras.length > 2 && ahora - muestras[0][0] > 90) muestras.shift();
    dibujar();
  }

  function soltar(e) {
    const p = dedos.get(e.pointerId);
    if (!p) return;
    dedos.delete(e.pointerId);
    if (dedos.size === 1) {                                  // queda un dedo: sigue arrastrando desde donde está, sin saltar
      const [q] = dedos.values();
      q.x0 = q.x; q.y0 = q.y;
      inicio = null; muestras = [];
      return;
    }
    window.removeEventListener("pointermove", mover);
    window.removeEventListener("pointerup", soltar);
    window.removeEventListener("pointercancel", soltar);
    caja.classList.remove("arrastrando");
    enGesto = false;
    const ahora = performance.now(), cancelado = e.type === "pointercancel";
    if (dosDedos && !dosDedos.movio && !cancelado && ahora - dosDedos.t < DOBLE_MS) { arrastro = true; acercar(-1, p.x, p.y); terminar(); return; }
    if (inicio && inicio.tipo === "doble") {
      if (!inicio.movio && !cancelado) acercar(1, inicio.px, inicio.py); else aquietar(true);
      ultimoToque = null;
      terminar();
      return;
    }
    if (!arrastro) {
      if (e.pointerType !== "mouse") ultimoToque = { t: ahora, x: p.x, y: p.y };
      dibujar(); aquietar(false);
      return;
    }
    ultimoToque = null;
    impulso(ahora);
    terminar();
  }
  // el clic que manda el navegador después de soltar todavía cuenta como parte del arrastre
  function terminar() { inicio = null; setTimeout(() => { if (!dedos.size) arrastro = false; }, 0); }

  function impulso(ahora) {
    const [a] = muestras, b = muestras[muestras.length - 1];
    muestras = [];
    if (!a || !b || a === b || ahora - b[0] > 60 || quieto()) { dibujar(); aquietar(true); return; }
    const dt = Math.max(8, b[0] - a[0]);
    let vx = entre((b[1] - a[1]) / dt, -3.5, 3.5), vy = entre((b[2] - a[2]) / dt, -3.5, 3.5);
    if (Math.hypot(vx, vy) < 0.12) { dibujar(); aquietar(true); return; }
    let antes = ahora;
    const seguir = (t) => {
      const ms = Math.min(40, Math.max(0, t - antes));
      antes = t;
      const freno = Math.exp(-ms / IMPULSO_MS);
      const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z);
      [vista.lon, vista.lat] = aGeo(cx - vx * ms, cy - vy * ms, vista.z);
      vista.lat = entre(vista.lat, -84, 84);
      limitar(vista);
      vx *= freno; vy *= freno;
      animacion = Math.hypot(vx, vy) > 0.03 ? requestAnimationFrame(seguir) : 0;
      dibujar();
      if (!animacion) aquietar(true);
    };
    animacion = requestAnimationFrame(seguir);
  }

  // un arrastre no abre lo que quedó debajo del dedo
  caja.addEventListener("click", (e) => {
    if (arrastro) { e.stopPropagation(); e.preventDefault(); return; }
    if (!opciones.alTocar || e.detail > 1 || (ignorar && e.target.closest(ignorar))) return;
    const [x, y] = local(e), lugar = lugarEn(vista, x, y);
    // se espera un instante: si llega un segundo toque era para acercar, no para elegir un lugar
    esperaToque = setTimeout(() => opciones.alTocar(lugar, e), DOBLE_MS - 20);
  }, true);

  let porDedo = false;
  caja.addEventListener("pointerdown", (e) => { porDedo = e.pointerType !== "mouse"; clearTimeout(esperaToque); }, true);
  caja.addEventListener("dblclick", (e) => {
    e.preventDefault();
    if (porDedo || (ignorar && e.target.closest(ignorar))) return;           // el doble toque con el dedo ya se atendió arriba
    const [x, y] = local(e);
    acercar(e.shiftKey ? -1 : 1, x, y);
  });

  // ---------- rueda: el zoom persigue un objetivo, así varias vueltas seguidas se sienten como un solo movimiento ----------
  let finRueda = 0;
  caja.addEventListener("wheel", (e) => {
    if (ignorar && e.target.closest("[data-desplaza]")) return;
    e.preventDefault();
    const [x, y] = alCentro ? [vista.w / 2, vista.h / 2] : local(e);
    const pixeles = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 300 : e.deltaY;
    if (!pixeles) return;
    // el pellizco del panel táctil llega como rueda con Ctrl y pasos chicos; una rueda de mouse, como pasos de 100 o más
    const cambio = e.ctrlKey ? -pixeles * 0.012 : -entre(pixeles, -240, 240) / 170;
    if (zObjetivo === null) { frenar(); zObjetivo = vista.z; }
    zObjetivo = entre(zObjetivo + cambio, zMin, zMax);
    anclaRueda = { x, y };
    clearTimeout(finRueda);
    finRueda = setTimeout(() => {              // al parar, en pantallas comunes se acomoda en un zoom entero: el mapa queda nítido
      if (zObjetivo !== null && !(window.devicePixelRatio > 1.4)) { zObjetivo = Math.round(zObjetivo); perseguir(); }
    }, 170);
    perseguir();
  }, { passive: false });
  function perseguir() {
    if (animacion) return;
    if (quieto()) { acercarHacia(vista, zObjetivo, anclaRueda.x, anclaRueda.y); zObjetivo = null; limitar(vista); dibujar(); aquietar(true); return; }
    const seguir = () => {
      const falta = zObjetivo - vista.z;
      const listo = Math.abs(falta) < 0.004;
      acercarHacia(vista, listo ? zObjetivo : vista.z + falta * 0.24, anclaRueda.x, anclaRueda.y);
      limitar(vista);
      animacion = listo ? 0 : requestAnimationFrame(seguir);
      dibujar();
      if (listo) { zObjetivo = null; aquietar(true); }
    };
    animacion = requestAnimationFrame(seguir);
  }

  // ---------- teclado ----------
  caja.addEventListener("keydown", (e) => {
    if (e.target !== caja || e.altKey || e.ctrlKey || e.metaKey) return;
    const paso = { ArrowLeft: [-90, 0], ArrowRight: [90, 0], ArrowUp: [0, -90], ArrowDown: [0, 90] }[e.key];
    if (paso) {
      const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z), a = { ...vista };
      const [lon, lat] = aGeo(cx + paso[0], cy + paso[1], vista.z);
      animar(140, (t) => { vista.lon = a.lon + (lon - a.lon) * t; vista.lat = a.lat + (lat - a.lat) * t; limitar(vista); }, true);
    } else if (e.key === "+" || e.key === "=") acercar(1);
    else if (e.key === "-" || e.key === "_") acercar(-1);
    else return;
    e.preventDefault();
  });

  return {
    vista, medir, dibujar, dibujarYa, acercar, ir, frenar,
    encuadrar(puntos, borde, suave = false, zTope = 17) { medir(); if (puntos.length && vista.w) ir(queQuepan(vista, puntos, zMin, Math.min(zMax, zTope), borde), suave); },
    pixelDe: (lat, lon) => pixelDe(vista, lat, lon),
    ocupada: enMovimiento,
  };
}
