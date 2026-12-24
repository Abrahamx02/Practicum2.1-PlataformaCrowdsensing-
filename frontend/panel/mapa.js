// El mapa del panel: el mapa base compartido (js/mapa-base.js) con los datos del equipo. Al tocar un punto se ve una tarjeta con
// lo principal y, desde ahí, el detalle o «Cómo llegar»: no hace falta salir del mapa para decidir a dónde ir.
import { crearMapaBase } from "../js/mapa-base.js";
import { api, estado, parametros } from "./datos.js";
import { ganchos, lugarCorto } from "./reportes.js";
import { abrirRuta } from "./ruta.js";
import { NOMBRE_ESTADO, el, hace, icono, nombreCategoria, pildora, placa } from "./ui.js";

function fichaDe(punto, cerrar) {
  const lugar = el("small", { text: "Buscando la dirección…" }), cuando = el("small", { text: "\u00a0" });
  const estados = el("div", { class: "fila-pildoras" }, pildora(punto.estado_calidad));
  let detalle = null;
  const llegar = el("button", { type: "button", class: "boton boton-secundario", onclick: () => abrirRuta(detalle || punto) }, icono("ruta"), "Cómo llegar");
  const caja = el("div", { class: "ficha" },
    el("div", { class: "ficha-cabeza" }, el("span", { class: "ico-cat grande c-" + punto.categoria }, icono(punto.categoria)),
      el("div", {}, el("strong", {}, nombreCategoria(estado.config, punto.categoria), " ", placa(punto.id)), lugar, cuando)),
    el("button", { type: "button", class: "boton-icono ficha-cerrar", "aria-label": "Cerrar", onclick: cerrar }, icono("cerrar")),
    estados,
    el("div", { class: "acciones-ficha" }, el("button", { type: "button", class: "boton boton-primario", onclick: () => ganchos.abrir(punto.id) }, "Ver detalle"), llegar));
  api("/reportes/" + punto.id).then((r) => {
    detalle = r;
    lugar.textContent = lugarCorto(r) + (r.referencia ? " (" + r.referencia + ")" : "");
    cuando.textContent = "Llegó " + hace(r.recibido_en) + (r.confirmaciones ? ", lo confirman " + r.confirmaciones + (r.confirmaciones === 1 ? " persona" : " personas") + " más" : "");
    estados.replaceChildren(pildora(r.estado_calidad));
  }).catch(() => { lugar.textContent = "No se pudo cargar el detalle"; });
  return caja;
}

export function crearMapa(opciones = {}) {
  return crearMapaBase({
    titulo: "Mapa de reportes",
    ...opciones,
    contexto: () => ({ config: estado.config, zonas: estado.zonas }),
    pedir: (bbox, zoom) => api("/mapa-datos?" + parametros({ bbox, zoom }).toString()),
    nombres: NOMBRE_ESTADO,
    unidad: ["reporte", "reportes"],
    nombreCategoria: (id) => nombreCategoria(estado.config, id),
    ficha: fichaDe,
    colorPorTipo: true,
  });
}
