// Operador municipal · Bandeja: incidencias recientes (corto plazo) con filtros de zona y tiempo, y el informe para imprimir
import { api, bajar, cambiarFiltros, estado, filtros, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { crearLista } from "./reportes.js";
import { $, NOMBRE_ATENCION, NOMBRE_PRIORIDAD, aviso, conCarga, duracionLegible, el, encabezado, fechaLarga, icono, nombreCategoria, num, tarjeta } from "./ui.js";


let lista = null;

function tarjetaNumero(titulo, valor, nota, clase, accion) {
  return el("button", { type: "button", class: "kpi kpi-boton " + (clase || ""), onclick: accion },
    el("span", { text: titulo }), el("strong", { text: valor == null ? "—" : num(valor) }), el("small", { text: nota }));
}

export async function pintarBandeja() {
  const raiz = $("vista-bandeja");
  const resumen = el("div", { class: "kpis" }, el("div", { class: "esqueleto" }));
  lista = crearLista({ modo: "atencion", extra: { principales: "true" } });   // un renglon por problema
  raiz.replaceChildren(encabezado("Bandeja de incidencias"),
    el("p", { class: "sub-titulo", text: "Lo más reciente primero, un renglón por problema: si varias personas reportaron el mismo, se ve una sola vez con sus confirmaciones. La prioridad sube sola donde se juntan varios reportes abiertos (de cualquier tipo) y en los problemas que confirman varias personas; si la cambias tú, el sistema ya no la toca. Toca un reporte para ver fotos, cambiar su estado o su prioridad. Si no eliges periodo, se muestran los últimos 30 días." }),
    resumen, barraDeFiltros(["texto", "periodo", "zona", "hora", "categoria", "atencion", "prioridad"]), lista.elemento);
  lista.cargar();
  try {
    const r = await api("/incidencias/resumen?" + parametros({}, { atencion: false, texto: false }).toString());
    resumen.replaceChildren(
      tarjetaNumero("Nuevos", r.nuevos, "sin atender todavía", "k-nuevo", () => cambiarFiltros({ atencion: "nuevo", prioridad: "" })),
      tarjetaNumero("En atención", r.en_atencion, "alguien los está viendo", "k-atencion", () => cambiarFiltros({ atencion: "en_atencion", prioridad: "" })),
      tarjetaNumero("Prioridad alta", r.alta_abiertos, "zonas con muchos reportes o problemas muy confirmados", "k-alta", () => cambiarFiltros({ atencion: "nuevo,en_atencion", prioridad: "alta" })),
      tarjetaNumero("Resueltos", r.resueltos, r.horas_hasta_resolver != null ? "en " + duracionLegible(r.horas_hasta_resolver) + " en promedio" : "en este periodo", "k-resuelto", () => cambiarFiltros({ atencion: "resuelto", prioridad: "" })),
      tarjetaNumero("Últimas 24 h", r.ultimas_24h, "reportes que llegaron", "", () => cambiarFiltros({ periodo: "hoy", atencion: "", prioridad: "" })),
      tarjetaNumero("Total", r.total, (r.confirmaciones ? num(r.confirmaciones) + " confirmaciones de vecinos" : "problemas con estos filtros"), "", () => cambiarFiltros({ atencion: "", prioridad: "" })));
  } catch (e) { resumen.replaceChildren(el("div", { class: "alerta error" }, el("p", { text: e.message }))); }
}

// ---------- informe de incidencias (para el municipio; se imprime o se guarda como PDF desde el navegador) ----------
export async function pintarInforme() {
  const raiz = $("vista-informe");
  const cuerpo = el("div", { class: "informe tarjeta" }, el("div", { class: "esqueleto" }));
  const imprimir = el("button", { type: "button", class: "boton boton-primario", onclick: () => window.print() }, icono("imprimir"), "Imprimir o guardar PDF");
  const csv = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(csv, async () => {
    try { await bajar("/incidencias/informe.csv?" + parametros({}, { texto: false }).toString(), "informe_incidencias.csv"); } catch (e) { aviso(e.message, "error"); }
  }) }, icono("descargar"), "Descargar CSV");
  raiz.replaceChildren(encabezado("Informe de incidencias"), barraDeFiltros(["periodo", "zona", "categoria", "atencion", "prioridad"]),
    el("div", { class: "acciones no-imprimir" }, imprimir, csv), cuerpo);
  let r;
  try { r = await api("/incidencias/informe?" + parametros({}, { texto: false }).toString(), {}, 60000); }
  catch (e) { cuerpo.replaceChildren(el("div", { class: "alerta error" }, el("p", { text: e.message }))); return; }
  const zona = filtros.zona === "" ? "todas las zonas" : filtros.zona === "0" ? "fuera de las zonas" : (estado.zonas.find((z) => String(z.id) === filtros.zona) || {}).nombre;
  const periodo = (r.desde ? "desde el " + fechaLarga(r.desde) : "desde el inicio") + (r.hasta ? " hasta el " + fechaLarga(r.hasta) : " hasta hoy");
  cuerpo.replaceChildren(
    el("h1", { text: "Informe de incidencias urbanas · Loja" }),
    el("p", { class: "sub-titulo", text: "Generado el " + fechaLarga(r.generado_en) + " por " + (estado.perfil.nombre || estado.perfil.usuario) + " · " + periodo + " · " + zona + "." }),
    el("div", { class: "kpis" },
      ...[["Problemas", r.total], ["Nuevos", r.nuevos], ["En atención", r.en_atencion], ["Resueltos", r.resueltos], ["No procede", r.no_procede],
          ["Tiempo hasta resolver", r.horas_hasta_resolver != null ? duracionLegible(r.horas_hasta_resolver) : null]]
        .map(([t, v]) => el("div", { class: "kpi" }, el("span", { text: t }), el("strong", { text: v == null ? "—" : typeof v === "string" ? v : num(v) })))),
    el("div", { class: "rejilla dos" },
      tarjeta("Por zona", el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, el("th", { text: "Zona" }), el("th", { text: "Total" }), el("th", { text: "Abiertos" }))),
        el("tbody", {}, ...r.por_zona.map((z) => el("tr", {}, el("td", { text: z.zona }), el("td", { text: num(z.total) }), el("td", { text: num(z.abiertos) })))))),
      tarjeta("Por tipo", el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, el("th", { text: "Tipo" }), el("th", { text: "Total" }), el("th", { text: "Abiertos" }))),
        el("tbody", {}, ...r.por_categoria.map((c) => el("tr", {}, el("td", { text: nombreCategoria(estado.config, c.categoria) }), el("td", { text: num(c.total) }), el("td", { text: num(c.abiertos) }))))))),
    el("h2", { text: "Detalle" + (r.lista.length >= 1000 ? " (primeros 1000)" : "") }),
    el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" },
      el("thead", {}, el("tr", {}, ...["#", "Llegó", "Tipo", "Zona", "Descripción", "Confirmado por", "Estado", "Prioridad", "Ubicación"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...r.lista.map((x) => el("tr", {}, el("td", { text: String(x.id) }), el("td", { text: fechaLarga(x.recibido_en) }),
        el("td", { text: nombreCategoria(estado.config, x.categoria) }), el("td", { text: x.zona || "—" }), el("td", { text: x.descripcion || "—" }),
        el("td", { text: x.confirmaciones ? "+" + x.confirmaciones + (x.confirmaciones === 1 ? " persona" : " personas") : "—" }),
        el("td", { text: NOMBRE_ATENCION[x.estado_atencion] }), el("td", { text: NOMBRE_PRIORIDAD[x.prioridad] }),
        el("td", {}, el("code", { text: x.lat.toFixed(5) + ", " + x.lon.toFixed(5) }))))))),
    el("p", { class: "sub-titulo", text: "Datos de un proyecto académico de la UTPL (Mobile Crowdsensing). Los reportes son de ciudadanos voluntarios y no incluyen datos personales." }));
}

export function recargarBandeja() { if (lista) lista.cargar(); }
