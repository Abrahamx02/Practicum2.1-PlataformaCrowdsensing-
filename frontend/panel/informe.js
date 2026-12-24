// Operador municipal: el informe de incidencias, para imprimir, guardar como PDF o descargar.
import { api, bajar, estado, filtros, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, NOMBRE_ATENCION, NOMBRE_PRIORIDAD, aviso, duracionLegible, el, encabezado, fechaLarga, icono, menuDescarga, nombreCategoria, num, tarjeta } from "./ui.js";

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
  raiz.replaceChildren(encabezado("Informe", descargar), barraDeFiltros(["periodo", "zona", "categoria", "atencion", "prioridad"]), cuerpo);
  let r;
  try { r = await api("/incidencias/informe?" + parametros({}, { texto: false }).toString(), {}, 60000); }
  catch (e) { cuerpo.replaceChildren(el("div", { class: "alerta error" }, icono("alerta"), el("div", {}, el("p", { text: e.message }), el("button", { type: "button", class: "boton-enlace", text: "Volver a intentar", onclick: () => pintarInforme() })))); return; }
  const zona = filtros.zona === "" ? "todas las parroquias" : filtros.zona === "0" ? "fuera de las parroquias" : (estado.zonas.find((z) => String(z.id) === filtros.zona) || {}).nombre;
  const periodo = (r.desde ? "desde el " + fechaLarga(r.desde) : "desde el inicio") + (r.hasta ? " hasta el " + fechaLarga(r.hasta) : " hasta hoy");
  cuerpo.replaceChildren(
    el("h1", { text: "Informe de incidencias urbanas de Loja" }),
    el("p", { class: "sub-titulo", text: "Generado el " + fechaLarga(r.generado_en) + " por " + (estado.perfil.nombre || estado.perfil.usuario) + ", " + periodo + ", " + zona + "." }),
    el("div", { class: "kpis" },
      ...[["Problemas", r.total], ["Recibidos", r.nuevos], ["En camino", r.en_atencion], ["Resueltos", r.resueltos], ["No procede", r.no_procede],
          ["Tiempo hasta resolver", r.horas_hasta_resolver != null ? duracionLegible(r.horas_hasta_resolver) : null]]
        .map(([t, v]) => el("div", { class: "kpi" }, el("span", { text: t }), el("strong", { text: v == null ? "—" : typeof v === "string" ? v : num(v) })))),
    el("div", { class: "rejilla dos" },
      tarjeta("Por parroquia", el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, el("th", { text: "Parroquia" }), el("th", { text: "Total" }), el("th", { text: "Abiertos" }))),
        el("tbody", {}, ...r.por_zona.map((z) => el("tr", {}, el("td", { text: z.zona }), el("td", { text: num(z.total) }), el("td", { text: num(z.abiertos) })))))),
      tarjeta("Por tipo", el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, el("th", { text: "Tipo" }), el("th", { text: "Total" }), el("th", { text: "Abiertos" }))),
        el("tbody", {}, ...r.por_categoria.map((c) => el("tr", {}, el("td", { text: nombreCategoria(estado.config, c.categoria) }), el("td", { text: num(c.total) }), el("td", { text: num(c.abiertos) }))))))),
    el("h2", { text: "Detalle" + (r.lista.length >= 1000 ? " (primeros 1000)" : "") }),
    el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" },
      el("thead", {}, el("tr", {}, ...["#", "Llegó", "Tipo", "Dónde", "Parroquia", "Descripción", "Confirmado por", "Estado", "Quién fue", "Prioridad"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...r.lista.map((x) => el("tr", {}, el("td", { text: String(x.id) }), el("td", { text: fechaLarga(x.recibido_en) }),
        el("td", { text: nombreCategoria(estado.config, x.categoria) }),
        el("td", {}, x.direccion || (x.lat.toFixed(5) + ", " + x.lon.toFixed(5)), x.referencia ? el("small", { class: "referencia", text: x.referencia }) : null),
        el("td", { text: x.zona || "Fuera de las parroquias" }), el("td", { text: x.descripcion || "—" }),
        el("td", { text: x.confirmaciones ? "+" + x.confirmaciones + (x.confirmaciones === 1 ? " persona" : " personas") : "—" }),
        el("td", { text: NOMBRE_ATENCION[x.estado_atencion] }), el("td", { text: x.encargado || "—" }), el("td", { text: NOMBRE_PRIORIDAD[x.prioridad] })))))),
    el("p", { class: "sub-titulo", text: "Reportes enviados por ciudadanos desde Urbánica. No incluyen datos personales de quien reporta." }));
}

