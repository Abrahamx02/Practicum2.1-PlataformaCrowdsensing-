// Visualizador · Resumen: como va el piloto y que muestran los datos (con los filtros de zona y tiempo)
import { graficoAnillo, graficoBarras, graficoColumnas, graficoDias } from "./graficos.js";
import { api, estado, nombreZona, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, NOMBRE_ATENCION, anillo, contar, duracionLegible, el, encabezado, num, tarjeta } from "./ui.js";

const SEMANA = ["", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
let filtrosUI = null;

function meta(titulo, valor, total) {
  const barra = el("i");
  requestAnimationFrame(() => requestAnimationFrame(() => { barra.style.width = Math.min(100, Math.round(100 * valor / total)) + "%"; }));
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
  const p = s.piloto, porEstado = s.por_estado || {};
  $("tablero-cuenta").textContent = num(s.reportes) + " reportes con estos filtros";
  const horas = Array.from({ length: 24 }, (_, h) => (s.por_hora || {})[String(h)] || 0);
  const semana = [1, 2, 3, 4, 5, 6, 7].map((d) => (s.por_dia_semana || {})[String(d)] || 0);
  const zonas = Object.fromEntries(Object.entries(s.por_zona || {}).map(([k, n]) => [k === "sin_dato" ? "Fuera de las zonas" : nombreZona(Number(k)), n]));
  const dias = el("div"), categorias = el("div"), calidad = el("div"), porZona = el("div"), porHora = el("div"), porSemana = el("div"), atencion = el("div");
  const gravedad = el("div"), canales = el("div");
  cuerpo.replaceChildren(
    tarjeta(null, el("div", { class: "hero" },
      anillo(Math.min(100, 100 * s.reportes / p.meta_observaciones),
        s.reportes >= p.meta_observaciones ? "✓" : Math.round(100 * s.reportes / p.meta_observaciones) + " %",
        s.reportes >= p.meta_observaciones ? "meta cumplida" : "de la meta"),
      el("div", { class: "meta" }, el("h2", { text: "Avance del piloto" }),
        meta("Reportes", s.reportes, p.meta_observaciones), meta("Participantes (mínimo)", s.participantes, p.participantes_min),
        meta("Prueba de humo", Math.min(s.reportes, p.prueba_de_humo), p.prueba_de_humo)))),
    el("div", { class: "kpis" },
      kpi("Reportes", s.reportes, "meta: " + num(p.meta_observaciones)), kpi("Participantes", s.participantes, "mínimo: " + p.participantes_min),
      kpi("Problemas distintos", s.problemas, s.agrupados ? num(s.agrupados) + " reportes los repiten o confirman" : "sin repetidos"),
      kpi("Aceptados", s.reportes ? Math.round(100 * (porEstado.aceptar || 0) / s.reportes) : null, "de cada 100", (n) => n + " %"),
      kpi("Fotos", s.fotos, s.con_foto + " reportes con foto"), kpi("Puntaje medio", s.puntaje_medio != null ? Math.round(s.puntaje_medio) : null, "de 100"),
      kpi("Tiempo hasta resolver", s.horas_hasta_resolver != null ? s.horas_hasta_resolver : null, "promedio del municipio", duracionLegible),
      kpi("Tiempo para reportar", s.duracion_mediana_s != null ? Math.round(s.duracion_mediana_s) : null, "mediana, de elegir el problema a enviar", (n) => n + " s")),
    el("div", { class: "rejilla dos" }, tarjeta("Reportes por día", dias), tarjeta("Calidad de los reportes", calidad)),
    el("div", { class: "rejilla dos" }, tarjeta("Por zona", porZona), tarjeta("Qué problemas se reportan", categorias)),
    el("div", { class: "rejilla dos" }, tarjeta("A qué hora se reporta", porHora), tarjeta("Qué día de la semana", porSemana)),
    el("div", { class: "rejilla dos" }, tarjeta("Qué tan grave lo ven las personas", gravedad), tarjeta("Desde dónde reportan", canales)),
    tarjeta("Atención del municipio", atencion));
  graficoDias(dias, s.por_dia);
  graficoAnillo(calidad, s.por_estado, { aceptar: "Aceptados", revisar: "Por revisar", descartar: "Descartados", sin_calcular: "Sin calcular" });
  graficoBarras(porZona, zonas);
  graficoBarras(categorias, s.por_categoria, Object.fromEntries((estado.config.categorias || []).map((c) => [c.id, c.nombre])));
  graficoColumnas(porHora, horas.map((_, h) => String(h)), horas, "Reportes por hora del día");
  graficoColumnas(porSemana, SEMANA.slice(1), semana, "Reportes por día de la semana");
  graficoBarras(atencion, s.por_atencion, NOMBRE_ATENCION);
  graficoBarras(gravedad, s.por_gravedad, { "1": "Molesta", "2": "Dificulta el paso", "3": "Es un peligro", sin_dato: "Sin dato (versiones anteriores)" });
  graficoBarras(canales, s.por_canal, { web: "Navegador", pwa: "Instalada desde el navegador", app: "App de Android/iOS", sin_dato: "Sin dato (versiones anteriores)" });
}
