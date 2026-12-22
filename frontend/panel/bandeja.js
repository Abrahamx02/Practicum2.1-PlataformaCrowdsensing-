// Operador municipal: la bandeja (colas de trabajo por estado, con filtros) y el informe para imprimir o descargar
import { api, bajar, cambiarFiltros, estado, filtros, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { crearLista, ganchos } from "./reportes.js";
import { $, NOMBRE_ATENCION, NOMBRE_PRIORIDAD, aviso, duracionLegible, el, encabezado, fechaLarga, icono, menuDescarga, nombreCategoria, num, tarjeta } from "./ui.js";


let lista = null;

// Las colas de trabajo del operador: lo que falta atender primero. Cada una muestra cuantos hay y se elige con un toque
// (antes eran seis tarjetas de numeros arriba de los filtros).
const COLAS = [["", "Todos", "total"], ["nuevo", "Recibidos", "nuevos"], ["en_atencion", "En atención", "en_atencion"],
               ["resuelto", "Resueltos", "resueltos"], ["no_procede", "No procede", "no_procede"]];

function descargasDeLaBandeja() {
  const q = (extra = {}) => parametros(extra, { texto: false }).toString();
  const bajarComo = (formato, nombre) => async () => {
    try { await bajar("/incidencias/informe." + formato + "?" + q(), nombre); aviso("Descarga lista."); } catch (e) { aviso(e.message, "error"); }
  };
  return menuDescarga([
    { titulo: "Excel", detalle: "Una fila por problema, con dirección, estado y prioridad", accion: bajarComo("xlsx", "incidencias.xlsx") },
    { titulo: "CSV", detalle: "Lo mismo en texto separado por comas", accion: bajarComo("csv", "incidencias.csv") },
    { titulo: "Mapa (GeoJSON)", detalle: "Para abrir en QGIS o ArcGIS", accion: bajarComo("geojson", "incidencias.geojson") },
    "-",
    { titulo: "Informe para imprimir o PDF", detalle: "Totales por parroquia y por tipo, y la lista", accion: () => ganchos.irA("informe") },
  ]);
}

export async function pintarBandeja() {
  const raiz = $("vista-bandeja");
  const colas = el("div", { class: "colas", role: "tablist", "aria-label": "Qué reportes ver" },
    ...COLAS.map(([clave, texto]) => el("button", { type: "button", role: "tab", class: "cola", "data-cola": clave,
      "aria-selected": String((filtros.atencion || "") === clave),
      onclick: () => cambiarFiltros({ atencion: clave, prioridad: "" }) }, el("span", { text: texto }), el("strong", { class: "cola-numero", text: "·" }))));
  const urgentes = el("button", { type: "button", class: "chip-urgente", "aria-pressed": String(filtros.prioridad === "alta"), hidden: true,
    onclick: () => cambiarFiltros(filtros.prioridad === "alta" ? { prioridad: "" } : { prioridad: "alta", atencion: "nuevo,en_atencion" }) });
  const nota = el("p", { class: "nota-bandeja" });
  lista = crearLista({ modo: "atencion", extra: { principales: "true", sin_descartados: "true" } });   // un renglon por problema
  raiz.replaceChildren(encabezado("Bandeja", descargasDeLaBandeja()),
    colas, el("div", { class: "fila-urgente" }, urgentes, nota),
    barraDeFiltros(["texto", "periodo", "zona", "categoria", "estado"]), lista.elemento);
  lista.cargar();
  try {
    const r = await api("/incidencias/resumen?" + parametros({}, { atencion: false, prioridad: false, texto: false }).toString());
    for (const b of colas.children) {
      const clave = COLAS.find(([c]) => c === b.dataset.cola)[2];
      b.lastChild.textContent = num(r[clave] || 0);
    }
    urgentes.hidden = !r.alta_abiertos && filtros.prioridad !== "alta";
    urgentes.replaceChildren(icono("alerta"), el("span", { text: filtros.prioridad === "alta" ? "Mostrando solo prioridad alta (quitar)" :
      num(r.alta_abiertos) + (r.alta_abiertos === 1 ? " abierto con prioridad alta" : " abiertos con prioridad alta") }));
    nota.textContent = [r.ultimas_24h ? num(r.ultimas_24h) + (r.ultimas_24h === 1 ? " llegó" : " llegaron") + " en las últimas 24 horas." : "Nada nuevo en las últimas 24 horas.",
      r.horas_hasta_resolver != null ? "Se resuelven en " + duracionLegible(r.horas_hasta_resolver) + " en promedio." : "",
      filtros.estado ? "" : "Los datos descartados no se muestran; para verlos, elige «Descartado» en Calidad."].filter(Boolean).join(" ");
  } catch (e) { nota.textContent = e.message; }
}

// ---------- informe de incidencias (para el municipio; se imprime o se guarda como PDF desde el navegador) ----------
export async function pintarInforme() {
  const raiz = $("vista-informe");
  const cuerpo = el("div", { class: "informe tarjeta" }, el("div", { class: "esqueleto" }));
  const q = () => parametros({}, { texto: false }).toString();
  const bajarComo = (formato, nombre) => async () => {
    try { await bajar("/incidencias/informe." + formato + "?" + q(), nombre); aviso("Descarga lista."); } catch (e) { aviso(e.message, "error"); }
  };
  const descargar = menuDescarga([
    { titulo: "PDF o imprimir", detalle: "El informe tal como se ve aquí", accion: () => window.print() },
    { titulo: "Excel", detalle: "La lista completa, con dirección y estado", accion: bajarComo("xlsx", "informe_incidencias.xlsx") },
    { titulo: "CSV", detalle: "La lista en texto separado por comas", accion: bajarComo("csv", "informe_incidencias.csv") },
    { titulo: "Mapa (GeoJSON)", detalle: "Los puntos, para QGIS o ArcGIS", accion: bajarComo("geojson", "informe_incidencias.geojson") },
  ]);
  raiz.replaceChildren(encabezado("Informe de incidencias", descargar), barraDeFiltros(["periodo", "zona", "categoria", "estado", "atencion", "prioridad"]), cuerpo);
  let r;
  try { r = await api("/incidencias/informe?" + parametros({}, { texto: false }).toString(), {}, 60000); }
  catch (e) { cuerpo.replaceChildren(el("div", { class: "alerta error" }, el("p", { text: e.message }))); return; }
  const zona = filtros.zona === "" ? "todas las parroquias" : filtros.zona === "0" ? "fuera de las parroquias" : (estado.zonas.find((z) => String(z.id) === filtros.zona) || {}).nombre;
  const periodo = (r.desde ? "desde el " + fechaLarga(r.desde) : "desde el inicio") + (r.hasta ? " hasta el " + fechaLarga(r.hasta) : " hasta hoy");
  cuerpo.replaceChildren(
    el("h1", { text: "Informe de incidencias urbanas de Loja" }),
    el("p", { class: "sub-titulo", text: "Generado el " + fechaLarga(r.generado_en) + " por " + (estado.perfil.nombre || estado.perfil.usuario) + ", " + periodo + ", " + zona + "." }),
    el("div", { class: "kpis" },
      ...[["Problemas", r.total], ["Recibidos", r.nuevos], ["En atención", r.en_atencion], ["Resueltos", r.resueltos], ["No procede", r.no_procede],
          ["Tiempo hasta resolver", r.horas_hasta_resolver != null ? duracionLegible(r.horas_hasta_resolver) : null]]
        .map(([t, v]) => el("div", { class: "kpi" }, el("span", { text: t }), el("strong", { text: v == null ? "—" : typeof v === "string" ? v : num(v) })))),
    el("div", { class: "rejilla dos" },
      tarjeta("Por parroquia", el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, el("th", { text: "Parroquia" }), el("th", { text: "Total" }), el("th", { text: "Abiertos" }))),
        el("tbody", {}, ...r.por_zona.map((z) => el("tr", {}, el("td", { text: z.zona }), el("td", { text: num(z.total) }), el("td", { text: num(z.abiertos) })))))),
      tarjeta("Por tipo", el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, el("th", { text: "Tipo" }), el("th", { text: "Total" }), el("th", { text: "Abiertos" }))),
        el("tbody", {}, ...r.por_categoria.map((c) => el("tr", {}, el("td", { text: nombreCategoria(estado.config, c.categoria) }), el("td", { text: num(c.total) }), el("td", { text: num(c.abiertos) }))))))),
    el("h2", { text: "Detalle" + (r.lista.length >= 1000 ? " (primeros 1000)" : "") }),
    el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" },
      el("thead", {}, el("tr", {}, ...["#", "Llegó", "Tipo", "Dónde", "Parroquia", "Descripción", "Confirmado por", "Estado", "Prioridad"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...r.lista.map((x) => el("tr", {}, el("td", { text: String(x.id) }), el("td", { text: fechaLarga(x.recibido_en) }),
        el("td", { text: nombreCategoria(estado.config, x.categoria) }),
        el("td", {}, x.direccion || (x.lat.toFixed(5) + ", " + x.lon.toFixed(5)), x.referencia ? el("small", { class: "referencia", text: x.referencia }) : null),
        el("td", { text: x.zona || "Fuera de las parroquias" }), el("td", { text: x.descripcion || "—" }),
        el("td", { text: x.confirmaciones ? "+" + x.confirmaciones + (x.confirmaciones === 1 ? " persona" : " personas") : "—" }),
        el("td", { text: NOMBRE_ATENCION[x.estado_atencion] }), el("td", { text: NOMBRE_PRIORIDAD[x.prioridad] })))))),
    el("p", { class: "sub-titulo", text: "Reportes enviados por ciudadanos desde Urbánica. No incluyen datos personales de quien reporta." }));
}

export function recargarBandeja() { if (lista) lista.cargar(); }
