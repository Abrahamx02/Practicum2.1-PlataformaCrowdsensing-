// Barra de filtros comun: periodo, zona, hora del dia, tipo de problema, calidad y atencion. Lo elegido se mantiene entre pestañas.
import { cambiarFiltros, estado, filtros } from "./datos.js";
import { NOMBRE_ATENCION, NOMBRE_ESTADO, el, icono } from "./ui.js";

const PERIODOS = [["hoy", "Hoy"], ["7", "Últimos 7 días"], ["30", "Últimos 30 días"], ["90", "Últimos 90 días"], ["todo", "Todo"], ["rango", "Elegir fechas…"]];
const HORAS = [["", "Todo el día"], ["manana", "Mañana (6 a 12 h)"], ["tarde", "Tarde (12 a 18 h)"], ["noche", "Noche (18 a 6 h)"]];

function selector(etiqueta, clave, opciones) {
  const s = el("select", { "aria-label": etiqueta, onchange: (e) => cambiarFiltros({ [clave]: e.target.value }) },
    ...opciones.map(([v, t]) => el("option", { value: v, text: t })));
  s.value = filtros[clave];
  return el("label", { class: "filtro" }, el("span", { text: etiqueta }), s);
}

// que: lista de filtros a mostrar, por ejemplo ["periodo", "zona", "hora", "categoria", "estado", "atencion", "texto"]
export function barraDeFiltros(que) {
  const caja = el("div", { class: "barra-filtros-v5 no-imprimir", role: "search" });
  const pintar = () => {
    const piezas = [];
    if (que.includes("texto")) {
      piezas.push(el("label", { class: "buscador filtro-ancho" }, icono("buscar"),
        el("input", { type: "search", placeholder: "Buscar por número (#25), calle o texto", value: filtros.texto, "aria-label": "Buscar",
          onchange: (e) => cambiarFiltros({ texto: e.target.value }), onsearch: (e) => cambiarFiltros({ texto: e.target.value }) })));
    }
    if (que.includes("periodo")) piezas.push(selector("Periodo", "periodo", PERIODOS));
    if (que.includes("periodo") && filtros.periodo === "rango") {
      piezas.push(el("label", { class: "filtro" }, el("span", { text: "Desde" }),
        el("input", { type: "date", value: filtros.desde, onchange: (e) => cambiarFiltros({ desde: e.target.value }) })));
      piezas.push(el("label", { class: "filtro" }, el("span", { text: "Hasta" }),
        el("input", { type: "date", value: filtros.hasta, onchange: (e) => cambiarFiltros({ hasta: e.target.value }) })));
    }
    if (que.includes("zona")) {
      piezas.push(selector("Parroquia", "zona", [["", "Todas las parroquias"], ...estado.zonas.map((z) => [String(z.id), z.nombre]), ["0", "Fuera de las parroquias"]]));
    }
    if (que.includes("hora")) piezas.push(selector("Hora del día", "hora", HORAS));
    if (que.includes("categoria")) {
      piezas.push(selector("Tipo", "categoria", [["", "Todos los tipos"], ...(estado.config ? estado.config.categorias : []).map((c) => [c.id, c.nombre])]));
    }
    if (que.includes("estado")) {
      piezas.push(selector("Calidad", "estado", [["", "Toda la calidad"], ...["aceptar", "revisar", "descartar"].map((k) => [k, NOMBRE_ESTADO[k]])]));
    }
    if (que.includes("atencion")) {
      piezas.push(selector("Atención", "atencion", [["", "Todos los estados"], ["nuevo,en_atencion", "Abiertos (recibido o en atención)"],
        ...Object.entries(NOMBRE_ATENCION).map(([k, t]) => [k, t])]));
    }
    if (que.includes("prioridad")) piezas.push(selector("Prioridad", "prioridad", [["", "Toda prioridad"], ["alta", "Alta"], ["media", "Media"], ["baja", "Baja"]]));
    const activos = ["zona", "categoria", "estado", "atencion", "prioridad", "hora", "texto"].filter((k) => que.includes(k) && filtros[k]).length;
    if (activos) {
      piezas.push(el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Quitar filtros",
        onclick: () => cambiarFiltros({ zona: "", categoria: "", estado: "", atencion: "", prioridad: "", hora: "", texto: "" }) }));
    }
    caja.replaceChildren(...piezas);
  };
  pintar();
  caja.pintar = pintar;
  return caja;
}
