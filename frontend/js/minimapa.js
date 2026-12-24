// El mapa del paso «Dónde»: ocupa toda la parte de arriba y el pin queda fijo al centro, como en las apps de transporte. Se
// confirma o se corrige moviendo el mapa. Sin GPS abre en el centro de Loja: nadie se queda esperando.
import { crearCamara, ponerEn } from "./camara.js";
import { aMundo, avisoSinRed, crearFondo, metrosPorPixel } from "./geomapa.js";
import { el, icono } from "./interfaz.js";

const MAXIMO_AJUSTE_M = 150;
export const ZOOM_INICIAL = 17;              // se ven las calles de alrededor con su nombre: así se reconoce el lugar
export const CENTRO_DE_LOJA = { lat: -3.9968, lon: -79.2016 };

// el punto más cercano a (lat, lon) que no se aleja del GPS más de `maximo` metros
export function dentroDelRadio(gps, lat, lon, maximo) {
  const kx = 111320 * Math.cos(gps.lat * Math.PI / 180), ky = 110574;
  const dx = (lon - gps.lon) * kx, dy = (lat - gps.lat) * ky, metros = Math.hypot(dx, dy);
  if (metros <= maximo) return { lat, lon, metros };
  return { lat: gps.lat + dy / metros * maximo / ky, lon: gps.lon + dx / metros * maximo / kx, metros: maximo };
}
// con un GPS impreciso el pin puede alejarse más: el lugar verdadero puede estar lejos del punto
export const radioDeAjuste = (precision) => Math.max(MAXIMO_AJUSTE_M, Math.round((precision || 0) * 2));

// alCambiar(punto): { lat, lon, ajustada }     opciones: { alVolver, alUbicar(corregido), alMover(moviendo) }
export function crearMinimapa(contenedor, alCambiar, { alVolver, alUbicar, alMover = () => {} } = {}) {
  let gps = null, movido = false, abierto = false;
  const capa = el("div", { class: "capa-mosaicos" }), fondo = crearFondo(capa);
  const circulo = el("div", { class: "mini-circulo" });
  const pista = el("p", { class: "lugar-pista", role: "status" });
  const ubicarme = el("button", { type: "button", class: "boton-mapa", "aria-label": "Volver a mi ubicación", title: "Volver a mi ubicación", onclick: () => alUbicar(movido) }, icono("centrar"));
  const pin = el("div", { class: "lugar-pin", "aria-hidden": "true" }, icono("pin-mapa", "lugar-pin-dibujo"), el("b"));
  const caja = el("div", { class: "mapa mapa-donde", tabindex: "0", role: "region", "aria-label": "Mapa para confirmar el lugar", "aria-description": "Mueve el mapa con las flechas para corregir el punto" },
    capa, el("div", { class: "mini-capa" }, circulo), pin, avisoSinRed(),
    el("button", { type: "button", class: "boton-mapa lugar-atras", "aria-label": "Atrás", title: "Atrás", onclick: alVolver }, icono("atras")),
    pista,
    el("div", { class: "lugar-controles" }, ubicarme, el("div", { class: "mapa-zoom" },
      el("button", { type: "button", class: "boton-mapa", "aria-label": "Acercar", onclick: () => camara.acercar(1) }, icono("mas")),
      el("button", { type: "button", class: "boton-mapa", "aria-label": "Alejar", onclick: () => camara.acercar(-1) }, icono("menos")))),
    el("span", { class: "atribucion", text: "© OpenStreetMap, © CARTO" }));
  contenedor.replaceChildren(caja);

  let alLimite = false, textoBase = "";
  const camara = crearCamara(caja, {
    zMin: 12, zMax: 19, alCentro: true,
    limitar: (v) => {                        // el pin no se aleja del GPS más de lo razonable: se frena en el borde, sin saltos
      if (!gps) return;
      const maximo = radioDeAjuste(gps.precision), p = dentroDelRadio(gps, v.lat, v.lon, maximo);
      alLimite = p.metros >= maximo;
      if (alLimite) ponerEn(v, p, v.w / 2, v.h / 2);
    },
    alEmpezar: () => { caja.classList.add("moviendo"); decir(); alMover(true); },
    alDibujar: dibujar,
    alQuedarQuieta: (v, porGesto) => {
      caja.classList.remove("moviendo");
      if (abierto && porGesto) {
        movido = gps ? dentroDelRadio(gps, v.lat, v.lon, Infinity).metros > 5 : true;
        alCambiar(movido ? { lat: v.lat, lon: v.lon, ajustada: true } : { lat: gps.lat, lon: gps.lon, ajustada: false });
      }
      decir();
      alMover(false);
    },
  });
  const vista = camara.vista;

  function decir() {
    ubicarme.classList.toggle("resaltado", movido && Boolean(gps));
    const texto = alLimite ? "El pin no puede alejarse más de tu GPS" : caja.classList.contains("moviendo") ? "Suelta donde está el problema" : textoBase;
    if (pista.textContent !== texto) pista.textContent = texto;
    pista.hidden = !texto;
  }
  function dibujar(v, moviendo) {
    if (!abierto) return;
    fondo.dibujar(v, moviendo);
    circulo.hidden = !gps;
    if (!gps) return;
    const [cx, cy] = aMundo(v.lon, v.lat, v.z), [gx, gy] = aMundo(gps.lon, gps.lat, v.z), radio = Math.max(9, gps.precision / metrosPorPixel(gps.lat, v.z));
    circulo.style.width = circulo.style.height = radio * 2 + "px";
    circulo.style.transform = "translate(" + (v.w / 2 + gx - cx - radio) + "px," + (v.h / 2 + gy - cy - radio) + "px)";
  }
  new ResizeObserver(() => { if (!abierto) return; camara.medir(); camara.dibujar(); }).observe(caja);

  return {
    // punto: { lat, lon, precision } del GPS, o null si todavía no hay (o no va a haber). `donde`: el que ya había puesto la persona.
    // Si llega un punto mejor, el mapa va solo hacia él, menos cuando la persona ya lo corrigió.
    mostrar(punto, donde = null) {
      const primera = !abierto || !vista.w, antes = gps;
      abierto = true;
      gps = punto ? { lat: punto.lat, lon: punto.lon, precision: punto.precision } : null;
      if (primera) {
        movido = Boolean(donde); alLimite = false;
        camara.medir();
        const centro = donde || punto || CENTRO_DE_LOJA;
        camara.ir({ lat: centro.lat, lon: centro.lon, z: donde || (punto && punto.precision <= 60) ? ZOOM_INICIAL : punto ? ZOOM_INICIAL - 1 : 14 }, false);
      } else if (!movido && !camara.ocupada() && punto) camara.ir({ lat: punto.lat, lon: punto.lon, z: antes ? vista.z : punto.precision > 60 ? ZOOM_INICIAL - 1 : ZOOM_INICIAL });
      else camara.dibujar();
      decir();
    },
    // vuelve al punto del GPS y olvida la corrección
    alGps() { movido = false; alLimite = false; if (gps) camara.ir({ lat: gps.lat, lon: gps.lon, z: Math.max(ZOOM_INICIAL - (gps.precision > 60 ? 1 : 0), vista.z) }); decir(); },
    pista(texto) { textoBase = texto; decir(); },
    ocultar() { gps = null; movido = false; abierto = false; alLimite = false; textoBase = ""; caja.classList.remove("moviendo"); fondo.vaciar(); },
  };
}
