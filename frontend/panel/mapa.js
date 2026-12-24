// El mapa del panel: el mapa base compartido (js/mapa-base.js) con los datos del equipo. Al tocar un punto se ve una tarjeta con
// lo principal y, desde ahí, el detalle o «Cómo llegar»: no hace falta salir del mapa para decidir a dónde ir.
import { crearMapaBase } from "../js/mapa-base.js";
import { api, estado, parametros } from "./datos.js";
import { ganchos, lugarCorto } from "./reportes.js";
import { abrirRuta } from "./ruta.js";
import { NOMBRE_ATENCION, NOMBRE_ESTADO, corre, el, hace, icono, nombreCategoria, pildora, pildoraAtencion, placa } from "./ui.js";

function fichaDe(punto, cerrar, modo) {
  const lugar = el("small", { text: "Buscando la dirección…" }), cuando = el("small", { text: "\u00a0" });
  const estadoDe = (r) => (modo === "atencion" ? pildoraAtencion(r.estado_atencion) : pildora(r.estado_calidad));
  const estados = el("div", { class: "fila-pildoras" }, estadoDe(punto));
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
    estados.replaceChildren(...[estadoDe(r), modo === "atencion" && corre(r) ? el("span", { class: "etiqueta-chica prioridad-alta", text: "Prioridad alta" }) : null].filter(Boolean));
  }).catch(() => { lugar.textContent = "No se pudo cargar el detalle"; });
  return caja;
}

// opciones: { modo: "calidad" | "atencion", datos: true, alCambiarCuenta(texto) }
export function crearMapa(opciones = {}) {
  const modo = opciones.modo || "calidad";
  return crearMapaBase({
    titulo: "Mapa de reportes",
    ...opciones,
    contexto: () => ({ config: estado.config, zonas: estado.zonas }),
    // el operador ve un punto por problema (las confirmaciones van dentro); el visualizador ve todos los reportes
    pedir: (bbox, zoom) => api("/mapa-datos?" + parametros({ bbox, zoom, ...(modo === "atencion" ? { principales: "true", sin_descartados: "true" } : {}) }).toString()),
    nombres: modo === "atencion" ? NOMBRE_ATENCION : NOMBRE_ESTADO,
    unidad: modo === "atencion" ? ["problema", "problemas"] : ["reporte", "reportes"],
    nombreCategoria: (id) => nombreCategoria(estado.config, id),
    ficha: (punto, cerrar) => fichaDe(punto, cerrar, modo),
    colorPorTipo: true,
  });
}
