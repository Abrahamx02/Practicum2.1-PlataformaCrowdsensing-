// Visualizador · Calidad: las seis dimensiones, reglas, señales de confianza, participacion, encuesta y calibrador de umbrales
import { graficoBarras } from "./graficos.js";
import { api, estado, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, NOMBRE_DIMENSION, anillo, conCarga, colorDeNota, el, encabezado, hace, icono, num, tarjeta } from "./ui.js";

const DIMENSIONES = {
  completitud: ["¿Trae lo necesario?", "Categoría, ubicación, fecha y algo de texto o una foto.", "Wang y Strong (1996)"],
  validez: ["¿Los datos tienen sentido?", "Categoría permitida y coordenadas que existen.", "Batini et al. (2009)"],
  exactitud: ["¿La ubicación es buena?", "Dentro de la zona del piloto y con GPS preciso.", "ISO 19157-1"],
  consistencia: ["¿La fecha cuadra?", "La hora del celular coincide con la de llegada.", "ISO 19157-1"],
  unicidad: ["¿Es un reporte nuevo?", "No repite uno cercano, del mismo tipo y de hace pocos minutos.", "Batini et al. (2009)"],
  oportunidad: ["¿Llegó rápido?", "Mejor si llega en menos de 5 minutos.", "Wang y Strong (1996)"],
};
const SENALES = [
  ["ubicación puesta a mano", "El participante corrigió el pin en el mapa."], ["enviado en movimiento", "El celular iba rápido al capturar (en carro o bus)."],
  ["salto imposible entre reportes", "Dos reportes seguidos de la misma persona, muy lejos y casi al mismo tiempo."], ["ráfaga de reportes", "Muchos reportes de la misma persona en pocos minutos."],
  ["coordenadas redondeadas", "Latitud y longitud con 2 decimales: parecen escritas a mano."], ["precisión sospechosa", "El GPS dice ±0 m, algo que no existe."],
];
const GRAVES = ["duplicado", "fuera de la zona", "fecha incoherente", "faltan datos"];
const PREGUNTAS = ["Fácil de enviar", "Tuve que pensar mucho (al revés)", "Ubicación rápida y buena", "Volvería a usarla", "Confusa (al revés)"];

// Recalcula el estado de un reporte con otros pesos y umbrales (misma logica del servidor) para el calibrador
export function simular(r, pesos, aceptar, revisar) {
  if (r.revisado || !r.dimensiones_calidad) return r.estado_calidad || "sin_calcular";
  if (revisar > aceptar) revisar = aceptar;
  if (r.dimensiones_calidad.validez === 0) return "descartar";
  const suma = Object.values(pesos).reduce((a, b) => a + b, 0) || 1;
  const puntaje = 100 * Object.keys(pesos).reduce((a, d) => a + (pesos[d] / suma) * (r.dimensiones_calidad[d] || 0), 0);
  const motivo = r.motivo_calidad || "";
  if (GRAVES.some((g) => motivo.includes(g))) return "descartar";
  const senal = SENALES.some(([s]) => motivo.includes(s));
  let e = puntaje >= revisar ? "revisar" : "descartar";
  if (puntaje >= aceptar && !motivo.includes("baja precisión") && !senal) e = "aceptar";
  else if (puntaje >= aceptar && senal) e = "revisar";
  return e;
}

function contarEstados(lista, pesos, aceptar, revisar) {
  const c = { aceptar: 0, revisar: 0, descartar: 0 };
  for (const r of lista) { const e = simular(r, pesos, aceptar, revisar); if (c[e] !== undefined) c[e]++; }
  return c;
}

// el calibrador trabaja con una muestra (hasta 2000 reportes recientes con los filtros elegidos), pedida al tocar el boton
function calibrador(reglas) {
  const caja = el("div");
  const cargar = el("button", { type: "button", class: "boton boton-secundario", onclick: () => conCarga(cargar, async () => {
    const muestra = [];
    let despues = "";
    for (let i = 0; i < 4; i++) {
      const r = await api("/reportes?" + parametros({ limite: 500, antes_de_id: despues, contar: "false" }).toString());
      muestra.push(...r.datos);
      if (r.siguiente === null) break;
      despues = r.siguiente;
    }
    pintar(muestra);
  }) }, icono("calidad"), "Cargar una muestra y calibrar");
  caja.append(cargar);

  function pintar(muestra) {
    const pesos = { ...reglas.pesos };
    let aceptar = reglas.minimo_aceptar, revisar = reglas.minimo_revisar;
    const antes = contarEstados(muestra, reglas.pesos, reglas.minimo_aceptar, reglas.minimo_revisar);
    const resultado = el("div"), histograma = el("div", { class: "histograma" });
    const dibujar = () => {
      const ahora = contarEstados(muestra, pesos, aceptar, revisar);
      const d = (k) => { const x = ahora[k] - antes[k]; return x ? el("small", { class: x > 0 ? "delta-sube" : "delta-baja", text: (x > 0 ? "+" : "") + x + " vs. ahora" }) : el("small", { text: "igual que ahora" }); };
      resultado.replaceChildren(el("div", { class: "comparacion" },
        el("div", {}, el("strong", { text: String(ahora.aceptar) }), el("span", { class: "pildora p-aceptar", text: "Aceptados" }), d("aceptar")),
        el("div", {}, el("strong", { text: String(ahora.revisar) }), el("span", { class: "pildora p-revisar", text: "Por revisar" }), d("revisar")),
        el("div", {}, el("strong", { text: String(ahora.descartar) }), el("span", { class: "pildora p-descartar", text: "Descartados" }), d("descartar"))));
      const cubos = new Array(10).fill(0);
      const suma = Object.values(pesos).reduce((a, b) => a + b, 0) || 1;
      for (const r of muestra) if (r.dimensiones_calidad) {
        const p = 100 * Object.keys(pesos).reduce((a, k) => a + (pesos[k] / suma) * (r.dimensiones_calidad[k] || 0), 0);
        cubos[Math.min(9, Math.floor(p / 10))]++;
      }
      const maximo = Math.max(1, ...cubos);
      histograma.replaceChildren(...cubos.map((n, i) => { const barra = el("i"); barra.style.height = Math.max(2, 100 * n / maximo) + "%"; return el("div", { class: "col n-" + colorDeNota(i * 10 + 5 >= aceptar ? 90 : i * 10 + 5 >= revisar ? 60 : 10) }, el("span", { text: n || "" }), barra, el("span", { text: i * 10 })); }));
    };
    const deslizador = (texto, valor, min, max, alCambiar, unidad = "") => {
      const salida = el("output", { text: valor + unidad });
      const campo = el("input", { type: "range", min, max, value: valor, "aria-label": texto, oninput: (e) => { salida.textContent = e.target.value + unidad; alCambiar(Number(e.target.value)); dibujar(); } });
      return el("label", {}, el("span", { text: texto }), campo, salida);
    };
    const filas = [deslizador("Umbral aceptar", aceptar, 50, 100, (v) => { aceptar = v; }), deslizador("Umbral revisar", revisar, 0, 80, (v) => { revisar = v; })];
    for (const d of Object.keys(pesos)) filas.push(deslizador("Peso: " + NOMBRE_DIMENSION[d], Math.round(pesos[d] * 100), 0, 50, (v) => { pesos[d] = v / 100; }, " %"));
    dibujar();
    caja.replaceChildren(el("p", { class: "sub-titulo", text: "Muestra: " + num(muestra.length) + " reportes. Es una simulación: no cambia ningún dato. Para dejar fijos otros valores, se cambia «calidad» en configuracion.json (con un Pull Request)." }),
      el("div", { class: "calibra" }, ...filas), el("h3", { class: "grupo-titulo", text: "Cómo quedarían" }), resultado,
      el("h3", { class: "grupo-titulo", text: "Puntajes de la muestra (0 a 100)" }), histograma);
  }
  return tarjeta("Calibrar las reglas", caja);
}

export async function pintarCalidad() {
  const raiz = $("vista-calidad");
  const cuerpo = el("div", { class: "rejilla" }, el("div", { class: "esqueleto" }));
  raiz.replaceChildren(encabezado("Calidad"), barraDeFiltros(["periodo", "zona", "categoria"]), cuerpo);
  let s, gente, encuesta;
  try {
    const q = parametros({}, { texto: false, atencion: false }).toString();
    [s, gente, encuesta] = await Promise.all([api("/estadisticas?" + q), api("/participacion?" + q), api("/encuestas")]);
  } catch (e) { cuerpo.replaceChildren(el("div", { class: "alerta error" }, el("p", { text: e.message }))); return; }
  const reglas = s.reglas, dims = s.dimensiones || {}, estados = s.por_estado || {}, motivos = s.motivos || {};
  const medio = s.puntaje_medio != null ? Math.round(s.puntaje_medio) : null;
  const caja = (clave, texto, clase) => el("div", { class: "estado-caja " + clase }, el("strong", { text: num(estados[clave] || 0) }), el("span", { text: texto }));
  const motivosGrafico = el("div");
  cuerpo.replaceChildren(
    tarjeta(null, el("div", { class: "hero" }, medio != null ? anillo(medio, String(medio), "puntaje medio", "n-" + colorDeNota(medio)) : el("p", { class: "vacio", text: "Sin datos todavía." }),
      el("div", { class: "meta" }, el("h2", { text: "Cada reporte se evalúa solo, al llegar" }),
        el("p", { class: "sub-titulo", text: "Seis preguntas dan un puntaje de 0 a 100 y con eso se decide: aceptar, revisar o descartar." + (s.revisados_a_mano ? " " + s.revisados_a_mano + " los decidió el operador a mano." : "") }),
        el("div", { class: "puntos-calidad" }, caja("aceptar", "Aceptados", "p-aceptar"), caja("revisar", "Por revisar", "p-revisar"), caja("descartar", "Descartados", "p-descartar"))))),
    el("div", { class: "rejilla dos" },
      tarjeta("Las seis dimensiones", ...Object.keys(DIMENSIONES).map((d) => {
        const v = dims[d] == null ? null : Math.round(100 * dims[d]), barra = el("i");
        if (v != null) barra.style.width = v + "%";
        return el("div", { class: "dimension" }, el("div", { class: "cab" }, el("span", { text: DIMENSIONES[d][0] }), el("span", { class: "etiqueta-chica", text: "vale " + Math.round(100 * reglas.pesos[d]) + " %" })),
          el("small", { text: DIMENSIONES[d][1] + " · " + DIMENSIONES[d][2] }),
          el("div", { class: "fila-barra n-" + (v == null ? "ok" : colorDeNota(v)) }, el("div", { class: "pista" }, barra), el("span", { class: "valor", text: v == null ? "—" : v + " %" })));
      })),
      el("div", { class: "rejilla" },
        tarjeta("Cómo se decide", el("div", { class: "reglas" },
          el("div", { class: "regla" }, el("span", { class: "pildora p-aceptar", text: "Aceptar" }), el("span", { text: reglas.minimo_aceptar + " puntos o más, con GPS de ±" + reglas.precision_maxima_m + " m o mejor y sin señales de confianza." })),
          el("div", { class: "regla" }, el("span", { class: "pildora p-revisar", text: "Revisar" }), el("span", { text: "De " + reglas.minimo_revisar + " a " + (reglas.minimo_aceptar - 1) + " puntos, o si tiene alguna señal de confianza." })),
          el("div", { class: "regla" }, el("span", { class: "pildora p-descartar", text: "Descartar" }), el("span", { text: "Menos de " + reglas.minimo_revisar + " puntos, o si la misma persona lo envió dos veces (a menos de " + reglas.distancia_duplicado_m + " m y " + reglas.minutos_duplicado + " min), está fuera de la zona, tiene fecha rara o le faltan datos." })),
          el("div", { class: "regla" }, el("span", { class: "pildora", text: "Mismo problema" }), el("span", { text: "Si otra persona reporta el mismo tipo de problema a menos de " + (reglas.agrupar_distancia_m || 25) + " m de uno que sigue abierto, su reporte no se descarta: se suma como confirmación (" + num(motivos["confirma otro reporte"] || 0) + " hasta ahora). El dataset depurado trae un reporte por problema." })))),
        tarjeta("Señales de confianza", el("p", { class: "sub-titulo", text: "No bajan el puntaje, pero impiden que el reporte se acepte solo: una persona lo mira." }),
          ...SENALES.map(([clave, texto]) => el("div", { class: "dimension" }, el("div", { class: "cab" }, el("span", { text: clave[0].toUpperCase() + clave.slice(1) }), el("span", { class: "etiqueta-chica", text: String(motivos[clave] || 0) })), el("small", { text: texto })))))),
    el("div", { class: "rejilla dos" },
      tarjeta("Problemas más frecuentes", motivosGrafico),
      tarjeta("Participación (seudónimos)", el("p", { class: "sub-titulo", text: gente.length + " participantes con estos filtros. Nadie del equipo ve los códigos reales." }),
        el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" },
          el("thead", {}, el("tr", {}, ...["Participante", "Reportes", "Aceptados", "Puntaje", "Último"].map((t) => el("th", { text: t })))),
          el("tbody", {}, ...gente.slice(0, 30).map((g) => el("tr", {}, el("td", {}, el("code", { text: g.participante })), el("td", { text: String(g.reportes) }),
            el("td", { text: g.reportes ? Math.round(100 * g.aceptados / g.reportes) + " %" : "—" }), el("td", { text: g.puntaje_medio != null ? String(Math.round(g.puntaje_medio)) : "—" }),
            el("td", { text: hace(g.ultimo_reporte) })))))))),
    tarjeta("Encuesta de experiencia", el("p", { class: "sub-titulo", text: encuesta.respuestas + " respuestas · índice medio " + (encuesta.indice_medio != null ? Math.round(encuesta.indice_medio) + " de 100" : "—") + " (versión corta inspirada en SUS)." }),
      ...encuesta.medias.map((m, i) => { const barra = el("i"); barra.style.width = (m ? Math.round(100 * (m - 1) / 4) : 0) + "%"; return el("div", { class: "fila-barra" }, el("span", { class: "nombre", text: PREGUNTAS[i] }), el("div", { class: "pista" }, barra), el("span", { class: "valor", text: m ? m.toFixed(1).replace(".", ",") + " / 5" : "—" })); }),
      ...(encuesta.comentarios || []).slice(0, 5).map((c) => el("p", { class: "comentario", text: "«" + c.comentario + "» · " + hace(c.creada_en) }))),
    calibrador(reglas));
  graficoBarras(motivosGrafico, motivos);
}
