// Visualizador · Resumen: como va la atencion del Municipio y que muestran los datos (con los filtros de zona y tiempo)
import { graficoAnillo, graficoBarras, graficoColumnas, graficoDias } from "./graficos.js";
import { api, estado, nombreZona, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, NOMBRE_ATENCION, anillo, contar, cuantos, duracionLegible, el, encabezado, num, tarjeta } from "./ui.js";

const SEMANA = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
let filtrosUI = null;

function filaMeta(titulo, valor, total) {
  const barra = el("i");
  requestAnimationFrame(() => requestAnimationFrame(() => { barra.style.width = (total ? Math.min(100, Math.round(100 * valor / total)) : 0) + "%"; }));
  return el("div", { class: "meta-fila" }, el("div", {}, el("span", { text: titulo }), el("strong", { text: num(valor) + " de " + num(total) })), el("div", { class: "barra-meta" }, barra));
}

function kpi(titulo, valor, nota, formato) {
  const numero = el("strong", { text: "—" });
  if (valor != null) contar(numero, valor, formato);
  return el("div", { class: "kpi" }, el("span", { text: titulo }), numero, el("small", { text: nota }));
}

export async function pintarTablero() {
  const raiz = $("vista-tablero");
  filtrosUI = barraDeFiltros(["periodo", "zona", "hora", "categoria"]);
  const cuerpo = el("div", { class: "rejilla" }, el("div", { class: "esqueleto" }), el("div", { class: "esqueleto" }));
  raiz.replaceChildren(encabezado("Resumen", el("span", { class: "cuenta", id: "tablero-cuenta" })), filtrosUI, cuerpo);
  let s;
  try { s = await api("/estadisticas?" + parametros({}, { texto: false, atencion: false }).toString()); }
  catch (e) { cuerpo.replaceChildren(el("div", { class: "alerta error" }, el("p", { text: e.message }))); return; }
  const porEstado = s.por_estado || {}, a = s.atencion, meta = s.metas;
  const porAtender = Math.max(0, a.problemas - a.no_procede), avance = porAtender ? 100 * a.resueltos / porAtender : 0;
  $("tablero-cuenta").textContent = cuantos(s.reportes, "reporte", "reportes") + " con estos filtros";
  const horas = Array.from({ length: 24 }, (_, h) => (s.por_hora || {})[String(h)] || 0);
  const semana = [1, 2, 3, 4, 5, 6, 7].map((d) => (s.por_dia_semana || {})[String(d)] || 0);
  const zonas = Object.fromEntries(Object.entries(s.por_zona || {}).map(([k, n]) => [k === "sin_dato" ? "Fuera de las parroquias" : nombreZona(Number(k)), n]));
  const dias = el("div"), categorias = el("div"), calidad = el("div"), porZona = el("div"), porHora = el("div"), porSemana = el("div"), atencion = el("div");
  const canales = el("div");
  cuerpo.replaceChildren(
    tarjeta(null, el("div", { class: "hero" },
      anillo(Math.min(100, avance), Math.round(avance) + " %", "resueltos"),
      el("div", { class: "meta" }, el("h2", { text: "Cómo va la atención" }),
        filaMeta("Problemas resueltos (meta: " + meta.porcentaje_resueltos + " %)", a.resueltos, porAtender),
        filaMeta("Resueltos en " + cuantos(meta.dias_para_resolver, "día", "días") + " o menos", a.en_plazo, a.resueltos),
        el("p", { class: "sub-titulo", text: a.atrasados ? cuantos(a.atrasados, "problema abierto lleva", "problemas abiertos llevan") + " más de " + cuantos(meta.dias_para_resolver, "día", "días") + " sin resolverse."
          : "Ningún problema abierto pasa de " + cuantos(meta.dias_para_resolver, "día", "días") + "." })))),
    el("div", { class: "kpis" },
      kpi("Reportes", s.reportes, "enviados por la ciudadanía"), kpi("Participantes", s.participantes, "personas distintas"),
      kpi("Problemas distintos", s.problemas, s.agrupados ? cuantos(s.agrupados, "reporte lo repite o confirma", "reportes los repiten o confirman") : "sin repetidos"),
      kpi("Aceptados", s.reportes ? Math.round(100 * (porEstado.aceptar || 0) / s.reportes) : null, "de los reportes recibidos", (n) => n + " %"),
      kpi("Fotos", s.fotos, cuantos(s.con_foto, "reporte", "reportes") + " con foto"), kpi("Puntaje medio", s.puntaje_medio != null ? Math.round(s.puntaje_medio) : null, "de 100"),
      kpi("Tiempo hasta resolver", s.horas_hasta_resolver != null ? s.horas_hasta_resolver : null, "promedio del municipio", duracionLegible),
      kpi("Tiempo para reportar", s.duracion_mediana_s != null ? Math.round(s.duracion_mediana_s) : null, "mediana, de elegir el problema a enviar", (n) => n + " s")),
    el("div", { class: "rejilla dos" }, tarjeta("Reportes por día", dias), tarjeta("Calidad de los reportes", calidad)),
    el("div", { class: "rejilla dos" }, tarjeta("Por parroquia", porZona), tarjeta("Qué problemas se reportan", categorias)),
    el("div", { class: "rejilla dos" }, tarjeta("A qué hora se reporta", porHora), tarjeta("Qué día de la semana", porSemana)),
    el("div", { class: "rejilla dos" }, tarjeta("Atención del municipio", atencion), tarjeta("Desde dónde reportan", canales)));
  graficoDias(dias, s.por_dia);
  graficoAnillo(calidad, s.por_estado, { aceptar: "Aceptados", revisar: "Por revisar", descartar: "Descartados", sin_calcular: "Sin calcular" });
  graficoBarras(porZona, zonas);
  graficoBarras(categorias, s.por_categoria, Object.fromEntries((estado.config.categorias || []).map((c) => [c.id, c.nombre])));
  graficoColumnas(porHora, horas.map((_, h) => String(h)), horas, "Reportes por hora del día", " h");
  graficoColumnas(porSemana, SEMANA.slice(1), semana, "Reportes por día de la semana");
  graficoBarras(atencion, s.por_atencion, NOMBRE_ATENCION);
  graficoBarras(canales, s.por_canal, { web: "Navegador", pwa: "Instalada desde el navegador", app: "App de Android/iOS", sin_dato: "Sin dato (versiones anteriores)" });
}
