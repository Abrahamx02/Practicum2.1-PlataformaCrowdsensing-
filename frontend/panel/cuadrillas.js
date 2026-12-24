// Cómo va el día de cada cuadrilla: cuántos lugares lleva, cuál sigue, su recorrido en el mapa y la hoja para imprimir (para quien
// no tiene celular). No se sigue a nadie: solo se ve lo que cada cuadrilla marca.
import { crearMapaBase } from "../js/mapa-base.js";
import { partirDireccion } from "../js/seguimiento.js";
import { api, estado } from "./datos.js";
import { cambiar, oyentes, paraCuando } from "./acciones.js";
import { $, cuantos, el, encabezado, icono, nombreCategoria } from "./ui.js";

const lugarDe = (x) => partirDireccion(x.direccion)[0] || (x.zona ? "Parroquia " + x.zona : "Punto en el mapa");

// Una barra con un tramo por lugar: amarillo lo que ya está, gris lo que falta, granate donde no se pudo. Lo mismo va en palabras.
export function avance(lugares) {
  const de = lugares.filter((x) => x.hoy), hechos = de.filter((x) => x.estado === "terminada" || x.estado === "cerrada").length, no = de.filter((x) => x.estado === "no_se_pudo").length;
  const texto = !de.length ? "Nada para hoy" : hechos === de.length ? (de.length === 1 ? "Listo" : "Los " + de.length + " listos") : hechos + " de " + de.length + (hechos === 1 ? " listo" : " listos");
  const tramos = [...de].sort((a, b) => orden(a) - orden(b)).map((x) => el("i", { class: x.estado === "no_se_pudo" ? "no" : x.estado === "pendiente" ? "" : "ya" }));
  return { texto: texto + (no ? ", " + no + " no se " + (no === 1 ? "pudo" : "pudieron") : ""), barra: el("div", { class: "avance", role: "img", "aria-label": texto }, ...tramos), hechos, total: de.length, no };
}
const orden = (x) => (x.estado === "no_se_pudo" ? 1 : x.estado === "pendiente" ? 2 : 0);

// el mapa con los lugares numerados en el orden en que conviene pasar
export function paradasDe(lugares, sigue) {
  let n = 0;
  return lugares.filter((x) => x.hoy).map((x) => {
    const falta = x.estado === "pendiente";
    if (falta) n++;
    return { id: x.id, lat: x.lat, lon: x.lon, texto: falta ? String(n) : "", icono: falta ? null : x.estado === "no_se_pudo" ? "cerrar" : "check", clase: falta ? (x.id === sigue ? "sigue" : "") : x.estado === "no_se_pudo" ? "no" : "lista",
      nombre: (falta ? n + ", " : x.estado === "no_se_pudo" ? "No se pudo, " : "Listo, ") + lugarDe(x) };
  });
}

let ganchosCaso = { abrir: () => {} };
export async function pintarCuadrillas(ganchos) {
  if (ganchos) ganchosCaso = ganchos;
  const raiz = $("vista-cuadrillas"), dia = new Date().toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" });
  const primera = !raiz.querySelector(".cuadrillas");
  if (primera) raiz.replaceChildren(encabezado("Cuadrillas"), el("div", { class: "esqueleto" }));
  let r;
  try { r = await api("/cuadrillas"); }
  catch (e) { raiz.replaceChildren(encabezado("Cuadrillas"), el("div", { class: "alerta error" }, icono("alerta"), el("div", {}, el("p", { text: e.message }), el("button", { type: "button", class: "boton-enlace", text: "Volver a intentar", onclick: () => pintarCuadrillas() })))); return; }
  // las que tienen algo que hacer van arriba
  const filas = [...r.cuadrillas].sort((a, b) => Number(!a.lugares.length) - Number(!b.lugares.length)).map((c) => {
    const a = avance(c.lugares), pendientes = c.lugares.filter((x) => x.estado === "pendiente"), sigue = pendientes.find((x) => x.hoy), despues = pendientes.filter((x) => !x.hoy).length;
    const problema = c.lugares.filter((x) => x.estado === "no_se_pudo").pop(), porConfirmar = c.lugares.filter((x) => x.estado === "terminada").length;
    const detalle = [sigue ? "Sigue " + lugarDe(sigue) : "", problema ? "En " + lugarDe(problema) + ": " + problema.motivo.toLowerCase() : "", despues ? cuantos(despues, "más para otro día", "más para otros días") : ""].filter(Boolean);
    return el("div", { class: "cuadrilla-fila" }, el("div", { class: "cuadrilla-quien" }, el("strong", { text: c.nombre }), el("small", { text: c.con_cuenta ? c.area || "De todo" : "Sin cuenta" })),
      el("div", { class: "cuadrilla-avance" }, el("div", { class: "cuadrilla-cuenta" }, el("strong", { text: a.texto }), porConfirmar ? el("small", { text: porConfirmar + " por confirmar" }) : null), a.total ? a.barra : null, ...detalle.map((t) => el("small", { text: t }))),
      c.lugares.length ? el("div", { class: "cuadrilla-botones" }, el("button", { type: "button", class: "boton boton-secundario", onclick: () => abrirRecorrido(c) }, icono("ruta"), "Ver su ruta"),
        pendientes.length ? el("button", { type: "button", class: "boton boton-secundario", onclick: () => imprimirHoja(c) }, icono("imprimir"), "Imprimir hoja") : null) : null);
  });
  raiz.replaceChildren(encabezado("Cuadrillas"), el("p", { class: "sub-titulo", text: dia[0].toUpperCase() + dia.slice(1) + "." }),
    filas.length ? el("div", { class: "cuadrillas" }, ...filas) : el("div", { class: "cuadrillas" }, el("div", { class: "vacio-grande" }, icono("gente"), el("strong", { text: "Todavía no hay cuadrillas" }),
      el("span", { text: "El administrador crea sus cuentas en Cuentas. Mientras tanto puedes asignar un lugar a cualquier persona escribiendo su nombre." }))));
}

// ---------- el recorrido de una cuadrilla, en grande ----------
let mapa = null, alTocar = () => {};
function abrirRecorrido(c) {
  if (!mapa) mapa = crearMapaBase({ datos: false, interruptores: { calor: false, zonas: false }, ubicarme: false, ampliar: false, titulo: "Recorrido", contexto: () => ({ config: estado.config, zonas: [] }), alTocarParada: (id) => alTocar(id) });
  const lugares = c.lugares, sigue = (lugares.find((x) => x.hoy && x.estado === "pendiente") || {}).id;
  const lista = el("ol", { class: "recorrido-lista" }, ...lugares.map((x) => { const p = paradasDe(lugares, sigue).find((y) => y.id === x.id); return el("li", { "data-id": x.id },
    el("button", { type: "button", class: "recorrido-lugar", onclick: () => { ventana.close(); ganchosCaso.abrir(x.numero); } }, el("span", { class: "parada-chica " + (p ? p.clase : "luego") }, p ? (p.icono ? icono(p.icono) : p.texto) : icono("calendario")),
      el("span", {}, el("strong", { text: lugarDe(x) }), el("small", { text: x.estado === "terminada" ? "Terminó, falta confirmar" : x.estado === "cerrada" ? "Listo" : x.estado === "no_se_pudo" ? "No se pudo: " + (x.motivo || "").toLowerCase() : nombreCategoria(estado.config, x.categoria) + (x.hoy ? "" : ", " + paraCuando(x.para)) })), icono("siguiente", "icono chevron")),
    !c.con_cuenta && x.estado === "pendiente" ? el("button", { type: "button", class: "boton boton-secundario boton-chico", text: "Ya está", "aria-label": "Marcar como arreglado: " + lugarDe(x), onclick: async () => { ventana.close(); await cambiar(x.numero, { estado_atencion: "resuelto", nota: "Lo confirmó " + c.nombre + "." }, "Cerrado como arreglado."); } }) : null); }));
  alTocar = (id) => { const li = lista.querySelector('[data-id="' + id + '"]'); if (!li) return; lista.querySelectorAll(".marcada").forEach((n) => n.classList.remove("marcada")); li.classList.add("marcada"); li.scrollIntoView({ block: "nearest", behavior: "smooth" }); };
  const ventana = el("dialog", { class: "hoja hoja-recorrido", "aria-labelledby": "titulo-recorrido" });
  ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("div", {}, el("h2", { id: "titulo-recorrido", text: c.nombre }), el("small", { text: avance(lugares).texto }))),
    el("div", { class: "recorrido-cuerpo" }, el("div", { class: "recorrido-mapa" }, mapa.elemento), lista)));
  let abierta = true;
  ventana.addEventListener("close", () => { abierta = false; mapa.paradas([]); mapa.trazar(null); mapa.ocultar(); ventana.remove(); }, { once: true });
  document.body.append(ventana);
  ventana.showModal();
  requestAnimationFrame(() => {
    mapa.mostrar();
    mapa.paradas(paradasDe(lugares, sigue));
    mapa.encuadrarRuta(false);
    if (c.con_cuenta && lugares.filter((x) => x.hoy && x.estado === "pendiente").length > 1) api("/cuadrillas/" + c.id + "/recorrido").then((t) => { if (abierta && t.puntos.length) mapa.trazar({ puntos: t.puntos, recta: t.tipo === "recta" }); }).catch(() => {});
  });
}

// ---------- la hoja del día, en papel ----------
function imprimirHoja(c) {
  const pendientes = c.lugares.filter((x) => x.estado === "pendiente"), hoy = new Date();
  const hoja = el("section", { class: "hoja-papel" }, el("h1", { text: c.nombre }), el("p", { text: hoy.toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) + ", " + cuantos(pendientes.length, "lugar", "lugares") }),
    el("table", {}, el("thead", {}, el("tr", {}, ...["", "Dónde", "Qué hay que hacer", "Listo", "Qué pasó"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...pendientes.map((x, i) => el("tr", {}, el("td", { text: String(i + 1) }),
        el("td", {}, el("strong", { text: lugarDe(x) }), el("div", { text: [x.referencia, x.zona].filter(Boolean).join(". ") }), x.hoy ? null : el("div", { text: paraCuando(x.para) })),
        el("td", {}, el("strong", { text: nombreCategoria(estado.config, x.categoria) + " #" + x.numero }), x.descripcion ? el("div", { text: x.descripcion }) : null, x.indicacion ? el("div", { text: "Indicación: " + x.indicacion }) : null),
        el("td", { class: "hoja-casilla" }), el("td"))))),
    el("p", { class: "hoja-papel-pie", text: "Urbánica, Municipio de Loja. Al terminar el día, el operador marca lo hecho en Cuadrillas." }));
  document.body.append(hoja);
  document.body.classList.add("imprime-hoja");
  const quitar = () => { document.body.classList.remove("imprime-hoja"); hoja.remove(); window.removeEventListener("afterprint", quitar); };
  window.addEventListener("afterprint", quitar);
  window.print();
}
oyentes.add(() => { const v = $("vista-cuadrillas"); if (v && !v.hidden && estado.perfil) pintarCuadrillas(); });
