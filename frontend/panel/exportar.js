// Visualizador · Exportar: CSV, GeoJSON, paquete ZIP versionado (de investigación o publicable) y diccionario de datos.
// Las descargas respetan los filtros elegidos (zona, periodo, tipo...). Ninguna lleva los códigos reales de los participantes.
import { api, bajar, estado, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, aviso, el, encabezado, icono, menuDescarga, tarjeta } from "./ui.js";

export async function pintarExportar() {
  const raiz = $("vista-exportar");
  const filtrar = barraDeFiltros(["periodo", "zona", "categoria", "estado", "atencion", "hora"]);
  const q = () => parametros({}, { texto: false }).toString();
  const bajarComo = (ruta, nombre) => async () => {
    try { await bajar(ruta(), nombre); aviso("Descarga lista."); } catch (e) { aviso(e.message, "error"); }
  };
  const descargar = menuDescarga([
    { titulo: "Excel (recomendado)", detalle: "Una fila por reporte, en hora de Loja y listo para abrir", accion: bajarComo(() => "/exportar.xlsx?" + q(), "reportes.xlsx") },
    { titulo: "CSV para Excel en español", detalle: "Todas las columnas, separadas por punto y coma y con coma decimal", accion: bajarComo(() => "/exportar.csv?separador=punto_y_coma&" + q(), "reportes.csv") },
    { titulo: "CSV estándar", detalle: "Lo mismo separado por comas, para análisis (Python, R, QGIS)", accion: bajarComo(() => "/exportar.csv?" + q(), "reportes.csv") },
    { titulo: "Mapa (GeoJSON)", detalle: "Para QGIS, ArcGIS o geopandas", accion: bajarComo(() => "/exportar.geojson?" + q(), "reportes.geojson") },
    "-",
    { titulo: "Paquete de datos (ZIP)", detalle: "Dataset crudo y depurado, diccionario y huellas SHA-256", accion: bajarComo(() => "/exportar.zip?" + q(), "paquete.zip") },
    { titulo: "Paquete para publicar (ZIP)", detalle: "Sin descripciones, sin la hora y con la ubicación aproximada, como en el mapa público. Los participantes son P001, P002…", accion: bajarComo(() => "/exportar.zip?publico=true&" + q(), "paquete_publicable.zip") },
    "-",
    { titulo: "Encuesta de experiencia (CSV)", detalle: "Respuestas de 1 a 5 y el índice de 0 a 100", accion: bajarComo(() => "/encuestas.csv", "encuesta.csv") },
  ]);
  const diccionario = el("div", { class: "contenedor-tabla diccionario" });
  const puede = estado.perfil.permisos.includes("exportar");         // el administrador puede apagarlo en Ajustes
  raiz.replaceChildren(encabezado("Exportar", puede ? descargar : ""), puede ? filtrar : "",
    puede ? "" : el("div", { class: "alerta aviso" }, icono("alerta"), el("p", { text: "El administrador desactivó las descargas para tu rol. Puedes seguir viendo los datos en las demás pestañas." })),
    el("p", { class: "sub-titulo", text: "Las descargas usan los filtros de arriba. Ninguna lleva el código real de quien reporta. Las fechas del CSV van en hora universal (Loja va 5 horas antes); la columna fecha_loja ya viene convertida." }),
    tarjeta("Qué trae cada columna", diccionario));
  try {
    const campos = await api("/diccionario");
    diccionario.replaceChildren(el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Campo", "Tipo", "Obligatorio", "Descripción"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...campos.map((c) => el("tr", {}, el("td", {}, el("code", { text: c.campo })), el("td", { text: c.tipo }), el("td", { text: c.obligatorio }), el("td", { text: c.descripcion + (c.restriccion ? " (" + c.restriccion + ")" : "") }))))));
  } catch (e) { diccionario.textContent = e.message; }
}
