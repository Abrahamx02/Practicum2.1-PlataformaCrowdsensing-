// Visualizador · Exportar: CSV, GeoJSON, paquete ZIP versionado (de investigación o publicable) y diccionario de datos.
// Las descargas respetan los filtros elegidos (zona, periodo, tipo...). Ninguna lleva los códigos reales de los participantes.
import { api, bajar, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, aviso, el, encabezado, menuDescarga, tarjeta } from "./ui.js";

export async function pintarExportar() {
  const raiz = $("vista-exportar");
  const filtrar = barraDeFiltros(["periodo", "zona", "hora", "categoria", "estado", "atencion"]);
  const q = () => parametros({}, { texto: false }).toString();
  const bajarComo = (ruta, nombre) => async () => {
    try { await bajar(ruta(), nombre); aviso("Descarga lista."); } catch (e) { aviso(e.message, "error"); }
  };
  const descargar = menuDescarga([
    { titulo: "Excel", detalle: "Una fila por reporte, con dirección, estado y prioridad", accion: bajarComo(() => "/exportar.xlsx?" + q(), "reportes.xlsx") },
    { titulo: "CSV completo", detalle: "Todas las columnas, con las seis dimensiones de calidad", accion: bajarComo(() => "/exportar.csv?" + q(), "reportes.csv") },
    { titulo: "Mapa (GeoJSON)", detalle: "Para QGIS, ArcGIS o geopandas", accion: bajarComo(() => "/exportar.geojson?" + q(), "reportes.geojson") },
    "-",
    { titulo: "Paquete de datos (ZIP)", detalle: "Dataset crudo y depurado, diccionario y huellas SHA-256", accion: bajarComo(() => "/exportar.zip?" + q(), "paquete.zip") },
    { titulo: "Paquete para publicar (ZIP)", detalle: "Igual, con participantes P001, P002… y sin datos del navegador", accion: bajarComo(() => "/exportar.zip?publico=true&" + q(), "paquete_publicable.zip") },
    "-",
    { titulo: "Encuesta de experiencia (CSV)", detalle: "Respuestas de 1 a 5 y el índice de 0 a 100", accion: bajarComo(() => "/encuestas.csv", "encuesta.csv") },
  ]);
  const diccionario = el("div", { class: "contenedor-tabla" });
  raiz.replaceChildren(encabezado("Exportar datos", descargar), filtrar,
    el("p", { class: "sub-titulo", text: "Las descargas usan los filtros de arriba. Ninguna lleva el código real de quien reporta." }),
    tarjeta("Qué trae cada columna", diccionario));
  try {
    const campos = await api("/diccionario");
    diccionario.replaceChildren(el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Campo", "Tipo", "Obligatorio", "Descripción"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...campos.map((c) => el("tr", {}, el("td", {}, el("code", { text: c.campo })), el("td", { text: c.tipo }), el("td", { text: c.obligatorio }), el("td", { text: c.descripcion + (c.restriccion ? " (" + c.restriccion + ")" : "") }))))));
  } catch (e) { diccionario.textContent = e.message; }
}
