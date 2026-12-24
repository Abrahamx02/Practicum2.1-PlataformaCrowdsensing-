// Barra de filtros común: buscar, parroquia, tipo, estado, periodo... Lo elegido se mantiene entre pestañas.
// En pantallas anchas se ven todos; en el celular queda la búsqueda y un botón «Filtros» que abre una hoja, y lo elegido se ve
// como etiquetas que se quitan con un toque.
import { cambiarFiltros, estado, filtros } from "./datos.js";
import { NOMBRE_ATENCION, NOMBRE_ESTADO, el, icono } from "./ui.js";

const PERIODOS = [["hoy", "Hoy"], ["7", "Últimos 7 días"], ["30", "Últimos 30 días"], ["90", "Últimos 90 días"], ["todo", "Todo"], ["rango", "Elegir fechas…"]];
const HORAS = [["", "Todo el día"], ["manana", "Mañana (6 a 12 h)"], ["tarde", "Tarde (12 a 18 h)"], ["noche", "Noche (18 a 6 h)"]];
const VACIOS = { zona: "", categoria: "", estado: "", atencion: "", prioridad: "", hora: "", texto: "" };
const puede = (permiso) => estado.perfil && estado.perfil.permisos.includes(permiso);

// en este orden se muestran: primero lo que más se usa para encontrar un problema
const LISTAS = {
  zona: ["Parroquia", () => [["", "Todas"], ...estado.zonas.map((z) => [String(z.id), z.nombre]), ["0", "Fuera de las parroquias"]]],
  categoria: ["Tipo de problema", () => [["", "Todos"], ...(estado.config ? estado.config.categorias : []).map((c) => [c.id, c.nombre])]],
  atencion: ["Estado", () => [["", "Todos"], ["nuevo,en_atencion", "Abiertos (recibido o en atención)"], ...Object.entries(NOMBRE_ATENCION)]],
  prioridad: ["Prioridad", () => [["", "Todas"], ["alta", "Alta"], ["media", "Media"], ["baja", "Baja"]]],
  periodo: ["Periodo", () => PERIODOS],
  hora: ["Hora del día", () => HORAS],
  estado: ["Calidad", () => [["", "Toda"], ...["aceptar", "revisar", "descartar"].map((k) => [k, NOMBRE_ESTADO[k]])]],
};
const enUso = (clave) => (clave === "periodo" ? false : Boolean(filtros[clave]));
const textoDe = (clave) => (LISTAS[clave][1]().find(([v]) => v === filtros[clave]) || ["", filtros[clave]])[1];

function selector(clave) {
  const [etiqueta, opciones] = LISTAS[clave];
  const s = el("select", { "aria-label": etiqueta, onchange: (e) => cambiarFiltros({ [clave]: e.target.value }) }, ...opciones().map(([v, t]) => el("option", { value: v, text: t })));
  s.value = filtros[clave];
  return el("label", { class: "filtro filtro-" + clave + (enUso(clave) ? " en-uso" : "") }, el("span", { text: etiqueta }), s);
}
function fechas() {
  return ["desde", "hasta"].map((clave) => el("label", { class: "filtro" }, el("span", { text: clave === "desde" ? "Desde" : "Hasta" }),
    el("input", { type: "date", value: filtros[clave], onchange: (e) => cambiarFiltros({ [clave]: e.target.value }) })));
}
const camposDe = (listas) => listas.flatMap((clave) => (clave === "periodo" && filtros.periodo === "rango" ? [selector(clave), ...fechas()] : [selector(clave)]));

// que: los filtros de esa pestaña, por ejemplo ["texto", "zona", "categoria", "periodo"]
export function barraDeFiltros(que) {
  // la calidad del dato solo la filtra quien la revisa; el operador trabaja con problemas, no con puntajes
  const listas = Object.keys(LISTAS).filter((c) => que.includes(c) && (c !== "estado" || puede("decidir_calidad") || puede("ver_datos")));
  const quitar = () => cambiarFiltros({ ...VACIOS });
  const activos = listas.filter(enUso);
  const buscador = que.includes("texto") ? el("label", { class: "buscador" }, icono("buscar"),
    el("input", { type: "search", placeholder: "Número, calle o texto", value: filtros.texto, "aria-label": "Buscar por número, calle o texto", enterkeyhint: "search",
      onchange: (e) => cambiarFiltros({ texto: e.target.value }), onsearch: (e) => { if (e.target.value !== filtros.texto) cambiarFiltros({ texto: e.target.value }); } })) : null;

  const abrir = el("button", { type: "button", class: "boton boton-secundario boton-filtros", "aria-haspopup": "dialog", onclick: abrirHoja }, icono("filtro"), "Filtros", activos.length ? el("span", { class: "cuantos-filtros", text: String(activos.length) }) : null);
  const etiquetas = el("div", { class: "filtros-puestos" },
    listas.includes("periodo") ? el("button", { type: "button", class: "filtro-puesto", onclick: abrirHoja }, icono("calendario"), filtros.periodo === "rango" ? [filtros.desde, filtros.hasta].filter(Boolean).join(" a ") || "Elegir fechas" : textoDe("periodo")) : null,
    ...activos.map((clave) => el("button", { type: "button", class: "filtro-puesto quitable", "aria-label": "Quitar el filtro " + textoDe(clave), onclick: () => cambiarFiltros({ [clave]: "" }) }, textoDe(clave), icono("cerrar"))));

  function abrirHoja() {
    // la hoja sigue abierta mientras se elige: cada cambio se aplica al instante y abajo se ve el resultado
    const hoja = el("dialog", { class: "hoja hoja-filtros", "aria-label": "Filtros" }), cuerpo = el("div", { class: "hoja-cuerpo filtros-en-hoja" });
    const pintar = () => cuerpo.replaceChildren(...camposDe(listas));
    const alCambiar = () => setTimeout(pintar, 0);
    hoja.addEventListener("change", alCambiar);
    hoja.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: "Filtros" })), cuerpo,
      el("div", { class: "hoja-acciones" }, el("button", { type: "button", class: "boton boton-secundario", text: "Quitar todos", onclick: () => { quitar(); alCambiar(); } }), el("button", { type: "button", class: "boton boton-primario", text: "Ver resultados", onclick: () => hoja.close() }))));
    pintar();
    hoja.addEventListener("close", () => hoja.remove(), { once: true });
    document.body.append(hoja);
    hoja.showModal();
  }

  return el("div", { class: "filtros no-imprimir" + (buscador ? "" : " sin-buscador"), role: "search" },
    el("div", { class: "filtros-celular" }, buscador, abrir),
    el("div", { class: "filtros-anchos" }, ...camposDe(listas), activos.length || filtros.texto ? el("button", { type: "button", class: "boton boton-texto boton-chico", text: "Quitar filtros", onclick: quitar }) : null),
    etiquetas);
}
