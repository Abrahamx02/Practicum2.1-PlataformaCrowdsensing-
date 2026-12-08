// Visualizador · Exportar: CSV, GeoJSON, paquete ZIP versionado (de investigación o publicable) y diccionario de datos.
// Las descargas respetan los filtros elegidos (zona, periodo, tipo...). Ninguna lleva los códigos reales de los participantes.
import { api, bajar, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, aviso, conCarga, el, encabezado, icono, tarjeta } from "./ui.js";

function descarga(titulo, detalle, ruta, nombre) {
  const boton = el("button", { type: "button", class: "boton boton-secundario boton-chico", onclick: () => conCarga(boton, async () => {
    try { await bajar(ruta(), nombre); aviso("Descarga lista."); } catch (e) { aviso(e.message, "error"); }
  }) }, icono("descargar"), "Descargar");
  return el("div", { class: "entregable" }, el("strong", { text: titulo }), el("p", { text: detalle }), el("div", { class: "acciones-fila" }, boton));
}

export async function pintarExportar() {
  const raiz = $("vista-exportar");
  const filtrar = barraDeFiltros(["periodo", "zona", "hora", "categoria", "estado", "atencion"]);
  const q = () => parametros({}, { texto: false }).toString();
  const diccionario = el("div", { class: "contenedor-tabla" });
  raiz.replaceChildren(encabezado("Exportar datos"), filtrar,
    el("div", { class: "rejilla" },
      tarjeta("Descargas (con los filtros de arriba)",
        descarga("Reportes en CSV", "Una fila por reporte, con las seis dimensiones de calidad. Se abre en Excel o pandas.", () => "/exportar.csv?" + q(), "reportes.csv"),
        descarga("Reportes en GeoJSON", "Para QGIS, geopandas o kepler.gl.", () => "/exportar.geojson?" + q(), "reportes.geojson"),
        descarga("Paquete de investigación (ZIP)", "Dataset crudo y depurado, GeoJSON, diccionario y manifiesto con la huella SHA-256 de cada archivo. Participantes con seudónimo.", () => "/exportar.zip?" + q(), "paquete.zip"),
        descarga("Paquete publicable (ZIP)", "Igual, pero con participantes P001, P002… y sin datos del navegador: listo para un repositorio abierto (Zenodo).", () => "/exportar.zip?publico=true&" + q(), "paquete_publicable.zip"),
        descarga("Encuesta de experiencia (CSV)", "Respuestas 1 a 5 y el índice de 0 a 100, para el informe de usabilidad.", () => "/encuestas.csv", "encuesta.csv")),
      tarjeta("Diccionario de datos", diccionario)));
  try {
    const campos = await api("/diccionario");
    diccionario.replaceChildren(el("table", { class: "tabla-simple" }, el("thead", {}, el("tr", {}, ...["Campo", "Tipo", "Obligatorio", "Descripción"].map((t) => el("th", { text: t })))),
      el("tbody", {}, ...campos.map((c) => el("tr", {}, el("td", {}, el("code", { text: c.campo })), el("td", { text: c.tipo }), el("td", { text: c.obligatorio }), el("td", { text: c.descripcion + (c.restriccion ? " (" + c.restriccion + ")" : "") }))))));
  } catch (e) { diccionario.textContent = e.message; }
}
