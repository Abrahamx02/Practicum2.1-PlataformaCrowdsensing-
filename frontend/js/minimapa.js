// El mapa del paso «Dónde»: muestra tu punto GPS con su círculo de precisión y deja corregirlo moviendo el mapa (el pin queda
// fijo al centro, como en las apps de transporte). Se puede abrir a pantalla completa. Lo corregido se marca como «puesto a mano».
import { crearCamara, ponerEn } from "./camara.js";
import { aMundo, avisoSinRed, crearFondo, metrosPorPixel } from "./geomapa.js";
import { el, icono } from "./interfaz.js";
import { ampliarMapa } from "./mapa-grande.js";

const MAXIMO_AJUSTE_M = 150;
export const ZOOM_INICIAL = 17;              // se ven las calles de alrededor con su nombre: así se reconoce el lugar

// el punto más cercano a (lat, lon) que no se aleja del GPS más de `maximo` metros
export function dentroDelRadio(gps, lat, lon, maximo) {
  const kx = 111320 * Math.cos(gps.lat * Math.PI / 180), ky = 110574;
  const dx = (lon - gps.lon) * kx, dy = (lat - gps.lat) * ky, metros = Math.hypot(dx, dy);
  if (metros <= maximo) return { lat, lon, metros };
  return { lat: gps.lat + dy / metros * maximo / ky, lon: gps.lon + dx / metros * maximo / kx, metros: maximo };
}

export function crearMinimapa(contenedor, alCambiar) {
  let gps = null, movido = false;
  const capa = el("div", { class: "capa-mosaicos" }), fondo = crearFondo(capa);
  const circulo = el("div", { class: "mini-circulo" });
  const pista = el("p", { class: "mini-aviso", role: "status" });
  const precision = el("span", { class: "mini-precision" }, el("i"), el("span"));
  const volver = el("button", { type: "button", class: "boton-mapa", "aria-label": "Volver a mi ubicación GPS", title: "Volver a mi ubicación GPS", onclick: () => { movido = false; camara.ir({ lat: gps.lat, lon: gps.lon, z: Math.max(ZOOM_INICIAL, camara.vista.z) }); decir(); avisar(); } }, icono("centrar"));
  const grande = el("button", { type: "button", class: "boton-mapa solo-chico", "aria-label": "Ver el mapa en pantalla completa", title: "Pantalla completa",
    onclick: () => ampliarMapa(caja, { titulo: "¿Dónde está?", ayuda: "Mueve el mapa hasta dejar el pin en el lugar", boton: { texto: "Listo" },
      alCambiar: () => requestAnimationFrame(() => { camara.medir(); camara.dibujar(); }) }) }, icono("ampliar"));
  const caja = el("div", { class: "mapa mapa-donde", tabindex: "0", role: "region", "aria-label": "Mapa con tu ubicación", "aria-description": "Mueve el mapa con las flechas para corregir el punto" },
    capa, el("div", { class: "mini-capa" }, circulo), el("div", { class: "mini-pin", "aria-hidden": "true" }, el("span", { class: "gota" }), el("b")), avisoSinRed(),
    el("div", { class: "mapa-arriba" }, precision, el("div", { class: "mapa-arriba-botones" }, grande)),
    el("div", { class: "mapa-abajo" }, el("div", { class: "mapa-flotantes" }, el("div", { class: "mapa-izquierda" }, pista),
      el("div", { class: "mapa-controles" }, volver, el("div", { class: "mapa-zoom" },
        el("button", { type: "button", class: "boton-mapa", "aria-label": "Acercar", onclick: () => camara.acercar(1) }, icono("mas")),
        el("button", { type: "button", class: "boton-mapa", "aria-label": "Alejar", onclick: () => camara.acercar(-1) }, icono("menos")))))),
    el("span", { class: "atribucion", text: "© OpenStreetMap · © CARTO" }));
  contenedor.replaceChildren(caja);

  let alLimite = false;
  const camara = crearCamara(caja, {
    zMin: 14, zMax: 19, alCentro: true,
    limitar: (v) => {                        // el pin no se aleja del GPS más de 150 m: se frena en el borde, sin saltos
      if (!gps) return;
      const p = dentroDelRadio(gps, v.lat, v.lon, MAXIMO_AJUSTE_M);
      alLimite = p.metros >= MAXIMO_AJUSTE_M;
      if (alLimite) ponerEn(v, p, v.w / 2, v.h / 2);
    },
    alEmpezar: () => caja.classList.add("moviendo"),
    alDibujar: dibujar,
    alQuedarQuieta: (v, porGesto) => {
      caja.classList.remove("moviendo");
      if (!gps || !porGesto) return;
      const lejos = dentroDelRadio(gps, v.lat, v.lon, Infinity).metros;
      movido = lejos > 5;
      decir();
      avisar();
    },
  });
  const vista = camara.vista;

  const avisar = () => alCambiar(movido ? { lat: vista.lat, lon: vista.lon, ajustada: true } : { lat: gps.lat, lon: gps.lon, ajustada: false });
  function decir() {
    volver.classList.toggle("resaltado", movido);
    pista.textContent = alLimite ? "Hasta aquí: el pin puede alejarse " + MAXIMO_AJUSTE_M + " m de tu GPS." : movido ? "Punto corregido a mano." : "Mueve el mapa si el pin no está en el lugar.";
  }
  function dibujar(v, moviendo) {
    if (!gps) return;
    fondo.dibujar(v, moviendo);
    const [cx, cy] = aMundo(v.lon, v.lat, v.z), [gx, gy] = aMundo(gps.lon, gps.lat, v.z), radio = Math.max(9, gps.precision / metrosPorPixel(gps.lat, v.z));
    circulo.style.width = circulo.style.height = radio * 2 + "px";
    circulo.style.transform = "translate(" + (v.w / 2 + gx - cx - radio) + "px," + (v.h / 2 + gy - cy - radio) + "px)";
  }
  new ResizeObserver(() => { if (!gps) return; camara.medir(); camara.dibujar(); }).observe(caja);

  return {
    // primera vez: centra en el GPS. Después, si llega un punto mejor, se mueve solo si la persona no corrigió el pin.
    mostrar(punto, nivel) {
      const primera = !gps || contenedor.hidden;
      gps = { lat: punto.lat, lon: punto.lon, precision: punto.precision };
      precision.className = "mini-precision " + (nivel ? nivel.nivel : "");
      precision.lastChild.textContent = "±" + Math.round(punto.precision) + " m" + (nivel ? ", precisión " + nivel.texto.toLowerCase() : "");
      if (primera) { contenedor.hidden = false; movido = false; alLimite = false; camara.medir(); camara.ir({ lat: punto.lat, lon: punto.lon, z: punto.precision > 60 ? ZOOM_INICIAL - 1 : ZOOM_INICIAL }, false); decir(); return; }
      if (movido || camara.ocupada()) { camara.dibujar(); return; }
      camara.ir({ lat: punto.lat, lon: punto.lon, z: vista.z });
    },
    ocultar() { gps = null; movido = false; contenedor.hidden = true; fondo.vaciar(); },
  };
}
