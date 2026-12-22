// Visualizador · Calidad: las seis dimensiones, como se decide (con los umbrales ajustables), señales de confianza, participacion y encuesta
import { graficoBarras } from "./graficos.js";
import { api, enviarJson, estado, parametros } from "./datos.js";
import { barraDeFiltros } from "./filtros.js";
import { $, NOMBRE_DIMENSION, anillo, aviso, conCarga, colorDeNota, confirmar, cuantos, el, encabezado, hace, icono, num, tarjeta } from "./ui.js";

const DIMENSIONES = {
  completitud: ["¿Trae lo necesario?", "Categoría, ubicación, fecha y algo de texto o una foto.", "Wang y Strong, 1996"],
  validez: ["¿Los datos tienen sentido?", "Categoría permitida y coordenadas que existen.", "Batini et al., 2009"],
  exactitud: ["¿La ubicación es buena?", "Dentro de las parroquias y con GPS preciso.", "ISO 19157-1"],
  consistencia: ["¿La fecha cuadra?", "La hora del celular coincide con la de llegada.", "ISO 19157-1"],
  unicidad: ["¿Es un reporte nuevo?", "No repite uno cercano, del mismo tipo y de hace pocos minutos.", "Batini et al., 2009"],
  oportunidad: ["¿Llegó rápido?", "Mejor si llega en menos de 5 minutos.", "Wang y Strong, 1996"],
};
const SENALES = [
  ["ubicación puesta a mano", "El participante corrigió el pin en el mapa."], ["enviado en movimiento", "El celular iba rápido al capturar (en carro o bus)."],
  ["salto imposible entre reportes", "Dos reportes seguidos de la misma persona, muy lejos y casi al mismo tiempo."], ["ráfaga de reportes", "Muchos reportes de la misma persona en pocos minutos."],
  ["coordenadas redondeadas", "Latitud y longitud con 2 decimales: parecen escritas a mano."], ["precisión sospechosa", "El GPS dice ±0 m, algo que no existe."],
];
const GRAVES = ["duplicado", "fuera de la zona", "fecha incoherente", "faltan datos"];
const PREGUNTAS = ["Fácil de enviar", "Tuve que pensar mucho (al revés)", "Ubicación rápida y buena", "Volvería a usarla", "Confusa (al revés)"];

// Recalcula el estado de un reporte con otros pesos y umbrales (misma logica del servidor) para el calibrador
export function simular(r, pesos, aceptar, revisar, fueraDeArea = "descartar") {
  if (r.revisado || !r.dimensiones_calidad) return r.estado_calidad || "sin_calcular";
  if (revisar > aceptar) revisar = aceptar;
  if (r.dimensiones_calidad.validez === 0) return "descartar";
  const suma = Object.values(pesos).reduce((a, b) => a + b, 0) || 1;
  const puntaje = 100 * Object.keys(pesos).reduce((a, d) => a + (pesos[d] / suma) * (r.dimensiones_calidad[d] || 0), 0);
  const motivo = r.motivo_calidad || "";
  if (GRAVES.some((g) => g !== "fuera de la zona" && motivo.includes(g))) return "descartar";
  if (motivo.includes("fuera de la zona")) return fueraDeArea;            // lo decide el administrador en Ajustes
  const senal = SENALES.some(([s]) => motivo.includes(s));
  let e = puntaje >= revisar ? "revisar" : "descartar";
  if (puntaje >= aceptar && !motivo.includes("baja precisión") && !senal) e = "aceptar";
  else if (puntaje >= aceptar && senal) e = "revisar";
  return e;
}

function contarEstados(lista, pesos, aceptar, revisar, fueraDeArea) {
  const c = { aceptar: 0, revisar: 0, descartar: 0 };
  for (const r of lista) { const e = simular(r, pesos, aceptar, revisar, fueraDeArea); if (c[e] !== undefined) c[e]++; }
  return c;
}

const puede = (permiso) => estado.perfil && estado.perfil.permisos.includes(permiso);

// La escala de 0 a 100 con las tres franjas: se lee de un vistazo donde empieza cada decision.
function escala(aceptar, revisar) {
  const tramo = (clase, desde, hasta, texto) => { const t = el("div", { class: "tramo " + clase }, el("span", { text: texto })); t.style.flexGrow = String(Math.max(0, hasta - desde)); return t; };
  return el("div", { class: "escala-calidad", role: "img", "aria-label": "Descartar de 0 a " + (revisar - 1) + ", revisar de " + revisar + " a " + (aceptar - 1) + ", aceptar de " + aceptar + " a 100" },
    el("div", { class: "tramos" }, tramo("t-descartar", 0, revisar, "Descartar"), tramo("t-revisar", revisar, aceptar, "Revisar"), tramo("t-aceptar", aceptar, 100, "Aceptar")),
    el("div", { class: "marcas" }, el("span", { text: revisar > 6 ? "0" : "" }), el("span", { class: "marca-umbral", style: "left:" + revisar + "%", text: String(revisar) }),
      el("span", { class: "marca-umbral", style: "left:" + aceptar + "%", text: String(aceptar) }), el("span", { text: aceptar < 94 ? "100" : "" })));
}

function textoReglas(reglas, aceptar, revisar, motivos) {
  return el("div", { class: "reglas" },
    el("div", { class: "regla" }, el("span", { class: "pildora p-aceptar", text: "Aceptar" }), el("span", { text: aceptar + " puntos o más, con GPS de ±" + reglas.precision_maxima_m + " m o mejor y sin señales de confianza." })),
    el("div", { class: "regla" }, el("span", { class: "pildora p-revisar", text: "Revisar" }), el("span", { text: "De " + revisar + " a " + (aceptar - 1) + " puntos, o si tiene alguna señal de confianza." })),
    el("div", { class: "regla" }, el("span", { class: "pildora p-descartar", text: "Descartar" }), el("span", { text: "Menos de " + revisar + " puntos, o si la misma persona lo envió dos veces (a menos de " + reglas.distancia_duplicado_m + " m y " + reglas.minutos_duplicado + " min)" + (reglas.fuera_de_area === "revisar" ? "" : ", está fuera de las parroquias") + ", tiene fecha rara o le faltan datos." })),
    el("div", { class: "regla" }, el("span", { class: "pildora", text: "Mismo problema" }), el("span", { text: "Si otra persona reporta el mismo tipo de problema a menos de " + (reglas.agrupar_distancia_m || 25) + " m de uno que sigue abierto, se suma como confirmación (" + num(motivos["confirma otro reporte"] || 0) + " hasta ahora)." })));
}

// «Cómo se decide»: muestra las reglas y, a quien puede, le deja moverlas con una vista previa sobre los reportes recientes
// antes de guardar. Guardar vuelve a evaluar todos los reportes (las decisiones tomadas a mano se respetan).
function reglasDeCalidad(reglas, motivos) {
  const caja = el("div");
  const original = reglas.originales || {};
  const distintas = ["minimo_aceptar", "minimo_revisar"].some((k) => original["calidad." + k] != null && original["calidad." + k] !== reglas[k]) ||
    Object.keys(reglas.pesos).some((d) => original["calidad.pesos." + d] != null && Math.abs(original["calidad.pesos." + d] - reglas.pesos[d]) > 0.0005);
  const vista = () => {
    const ajustar = puede("ajustar_calidad") ? el("button", { type: "button", class: "boton boton-secundario", onclick: editar }, icono("calidad"), "Ajustar umbrales") : null;
    caja.replaceChildren(escala(reglas.minimo_aceptar, reglas.minimo_revisar), textoReglas(reglas, reglas.minimo_aceptar, reglas.minimo_revisar, motivos),
      el("div", { class: "acciones-fila" }, ajustar || el("small", { class: "nota-cambiada", text: "El administrador decide si el equipo de datos puede ajustar estos umbrales (Sistema, Ajustes)." }),
        distintas ? el("small", { class: "nota-cambiada", text: "Estos valores se cambiaron desde el panel (los originales: aceptar " + original["calidad.minimo_aceptar"] + ", revisar " + original["calidad.minimo_revisar"] + ")." }) : null));
  };

  async function editar() {
    caja.replaceChildren(el("div", { class: "esqueleto" }));
    const muestra = [];
    try {
      let despues = "";
      for (let i = 0; i < 4; i++) {
        const r = await api("/reportes?" + parametros({ limite: 500, antes_de_id: despues, contar: "false" }, { texto: false, atencion: false }).toString());
        muestra.push(...r.datos);
        if (r.siguiente === null) break;
        despues = r.siguiente;
      }
    } catch (e) { aviso(e.message, "error"); vista(); return; }
    let aceptar = reglas.minimo_aceptar, revisar = reglas.minimo_revisar;
    const pesos = Object.fromEntries(Object.entries(reglas.pesos).map(([d, v]) => [d, Math.round(v * 100)]));
    const fraccion = () => { const t = Object.values(pesos).reduce((a, b) => a + b, 0) || 1; return Object.fromEntries(Object.entries(pesos).map(([d, v]) => [d, v / t])); };
    const antes = contarEstados(muestra, reglas.pesos, reglas.minimo_aceptar, reglas.minimo_revisar, reglas.fuera_de_area);
    const dibujoEscala = el("div"), resultado = el("div"), histograma = el("div", { class: "histograma" }), partes = {};

    const dibujar = () => {
      dibujoEscala.replaceChildren(escala(aceptar, revisar));
      const p = fraccion();
      const ahora = contarEstados(muestra, p, aceptar, revisar, reglas.fuera_de_area);
      const delta = (k) => { const x = ahora[k] - antes[k]; return el("small", { class: x > 0 ? "delta-sube" : x < 0 ? "delta-baja" : "", text: x ? (x > 0 ? "+" : "") + x + " que ahora" : "igual que ahora" }); };
      resultado.replaceChildren(el("div", { class: "comparacion" },
        el("div", {}, el("strong", { text: num(ahora.aceptar) }), el("span", { class: "pildora p-aceptar", text: "Aceptados" }), delta("aceptar")),
        el("div", {}, el("strong", { text: num(ahora.revisar) }), el("span", { class: "pildora p-revisar", text: "Por revisar" }), delta("revisar")),
        el("div", {}, el("strong", { text: num(ahora.descartar) }), el("span", { class: "pildora p-descartar", text: "Descartados" }), delta("descartar"))));
      const cubos = new Array(10).fill(0);
      for (const r of muestra) if (r.dimensiones_calidad) {
        const v = 100 * Object.keys(p).reduce((a, k) => a + p[k] * (r.dimensiones_calidad[k] || 0), 0);
        cubos[Math.min(9, Math.floor(v / 10))]++;
      }
      const maximo = Math.max(1, ...cubos);
      histograma.replaceChildren(...cubos.map((n, i) => { const barra = el("i"); barra.style.height = Math.max(2, 100 * n / maximo) + "%";
        return el("div", { class: "col n-" + colorDeNota(i * 10 + 5 >= aceptar ? 90 : i * 10 + 5 >= revisar ? 60 : 10) }, el("span", { text: n || "" }), barra, el("span", { text: i * 10 })); }));
      for (const d of Object.keys(pesos)) partes[d].textContent = Math.round(100 * p[d]) + " % del puntaje";
    };
    const numero = (texto, ayuda, valor, min, max, alCambiar) => {
      const salida = el("output", { text: String(valor) });
      const campo = el("input", { type: "range", min, max, value: valor, "aria-label": texto,
        oninput: (e) => { const v = alCambiar(Number(e.target.value)); e.target.value = v; salida.textContent = v; dibujar(); } });
      return el("label", { class: "umbral" }, el("span", {}, el("strong", { text: texto }), el("small", { text: ayuda })), campo, salida);
    };
    const campoAceptar = numero("Se acepta solo desde", "puntos; por encima no hace falta revisarlo", aceptar, 50, 100, (v) => { aceptar = Math.max(v, revisar + 1); return aceptar; });
    const campoRevisar = numero("Va a revisión desde", "puntos; por debajo se descarta", revisar, 0, 99, (v) => { revisar = Math.min(v, aceptar - 1); return revisar; });
    const filasPesos = Object.keys(pesos).map((d) => {
      partes[d] = el("output");
      return el("label", { class: "umbral peso" }, el("span", {}, el("strong", { text: DIMENSIONES[d][0] }), el("small", { text: NOMBRE_DIMENSION[d] })),
        el("input", { type: "range", min: d === "validez" ? 1 : 0, max: 50, value: pesos[d], "aria-label": "Peso de " + NOMBRE_DIMENSION[d],
          oninput: (e) => { pesos[d] = Number(e.target.value); dibujar(); } }), partes[d]);
    });
    const guardar = el("button", { type: "button", class: "boton boton-primario", onclick: async () => {
      if (!await confirmar({ titulo: "¿Aplicar estos umbrales?", texto: "Se vuelven a evaluar todos los reportes con los nuevos valores. Las decisiones tomadas a mano por el operador no cambian y el cambio queda en la auditoría.", boton: "Aplicar" })) return;
      await conCarga(guardar, async () => {
        try {
          const r = await enviarJson("/calidad/reglas", "PUT", { minimo_aceptar: aceptar, minimo_revisar: revisar, pesos });
          aviso(r.cambios ? "Listo: se volvió a evaluar " + cuantos(r.recalculados, "reporte", "reportes") + "." : "No había nada que cambiar.");
          pintarCalidad();
        } catch (e) { aviso(e.message, "error"); }
      });
    } }, "Guardar y aplicar");
    const restablecer = distintas ? el("button", { type: "button", class: "boton boton-texto", text: "Volver a los valores originales", onclick: async () => {
      if (!await confirmar({ titulo: "¿Volver a los valores originales?", texto: "Los umbrales y pesos vuelven a los de la instalación y se reevalúan todos los reportes.", boton: "Restablecer" })) return;
      try { const r = await api("/calidad/reglas/restablecer", { method: "POST" }, 120000); aviso("Listo: se volvió a evaluar " + cuantos(r.recalculados, "reporte", "reportes") + "."); pintarCalidad(); }
      catch (e) { aviso(e.message, "error"); }
    } }) : null;
    caja.replaceChildren(
      el("p", { class: "sub-titulo", text: "Mueve los umbrales y mira abajo cómo quedarían los " + num(muestra.length) + " reportes más recientes. Nada cambia hasta que guardes." }),
      dibujoEscala, el("div", { class: "umbrales" }, campoAceptar, campoRevisar),
      el("h3", { class: "grupo-titulo", text: "Cómo quedarían" }), resultado,
      el("h3", { class: "grupo-titulo", text: "Puntajes de esos reportes (0 a 100)" }), histograma,
      el("details", { class: "plegable" }, el("summary", { text: "Cuánto vale cada pregunta (avanzado)" }),
        el("p", { class: "sub-titulo", text: "El puntaje es la suma de las seis preguntas. Sube una para que pese más; el porcentaje se reparte solo." }), el("div", { class: "umbrales" }, ...filasPesos)),
      el("div", { class: "acciones-fila" }, guardar, el("button", { type: "button", class: "boton boton-secundario", text: "Cancelar", onclick: vista }), restablecer));
    dibujar();
    caja.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  vista();
  return tarjeta("Cómo se decide", caja);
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
        el("p", { class: "sub-titulo", text: "Seis preguntas dan un puntaje de 0 a 100 y con eso se decide: aceptar, revisar o descartar." + (s.revisados_a_mano ? " " + (s.revisados_a_mano === 1 ? "1 lo decidió" : num(s.revisados_a_mano) + " los decidió") + " el operador a mano." : "") }),
        el("div", { class: "puntos-calidad" }, caja("aceptar", "Aceptados", "p-aceptar"), caja("revisar", "Por revisar", "p-revisar"), caja("descartar", "Descartados", "p-descartar"))))),
    reglasDeCalidad(reglas, motivos),
    el("div", { class: "rejilla dos" },
      tarjeta("Las seis dimensiones", ...Object.keys(DIMENSIONES).map((d) => {
        const v = dims[d] == null ? null : Math.round(100 * dims[d]), barra = el("i");
        if (v != null) barra.style.width = v + "%";
        return el("div", { class: "dimension" }, el("div", { class: "cab" }, el("span", { text: DIMENSIONES[d][0] }), el("span", { class: "etiqueta-chica", text: "vale " + Math.round(100 * reglas.pesos[d]) + " %" })),
          el("small", { text: DIMENSIONES[d][1].replace(/\.$/, "") + " (" + DIMENSIONES[d][2] + ")." }),
          el("div", { class: "fila-barra n-" + (v == null ? "ok" : colorDeNota(v)) }, el("div", { class: "pista" }, barra), el("span", { class: "valor", text: v == null ? "—" : v + " %" })));
      })),
      el("div", { class: "rejilla" },
        tarjeta("Señales de confianza", el("p", { class: "sub-titulo", text: "No bajan el puntaje, pero impiden que el reporte se acepte solo: una persona lo mira." }),
          ...SENALES.map(([clave, texto]) => el("div", { class: "dimension" }, el("div", { class: "cab" }, el("span", { text: clave[0].toUpperCase() + clave.slice(1) }), el("span", { class: "etiqueta-chica", text: String(motivos[clave] || 0) })), el("small", { text: texto })))))),
    el("div", { class: "rejilla dos" },
      tarjeta("Problemas más frecuentes", motivosGrafico),
      tarjeta("Participación (seudónimos)", el("p", { class: "sub-titulo", text: cuantos(gente.length, "participante", "participantes") + " con estos filtros. Nadie del equipo ve los códigos reales." }),
        el("div", { class: "contenedor-tabla" }, el("table", { class: "tabla-simple" },
          el("thead", {}, el("tr", {}, ...["Participante", "Reportes", "Aceptados", "Puntaje", "Último"].map((t) => el("th", { text: t })))),
          el("tbody", {}, ...gente.slice(0, 30).map((g) => el("tr", {}, el("td", {}, el("code", { text: g.participante })), el("td", { text: String(g.reportes) }),
            el("td", { text: g.reportes ? Math.round(100 * g.aceptados / g.reportes) + " %" : "—" }), el("td", { text: g.puntaje_medio != null ? String(Math.round(g.puntaje_medio)) : "—" }),
            el("td", { text: hace(g.ultimo_reporte) })))))))),
    tarjeta("Encuesta de experiencia", el("p", { class: "sub-titulo", text: cuantos(encuesta.respuestas, "respuesta", "respuestas") + ", índice medio " + (encuesta.indice_medio != null ? Math.round(encuesta.indice_medio) + " de 100" : "—") + " (versión corta inspirada en SUS)." }),
      ...encuesta.medias.map((m, i) => { const barra = el("i"); barra.style.width = (m ? Math.round(100 * (m - 1) / 4) : 0) + "%"; return el("div", { class: "fila-barra" }, el("span", { class: "nombre", text: PREGUNTAS[i] }), el("div", { class: "pista" }, barra), el("span", { class: "valor", text: m ? m.toFixed(1).replace(".", ",") + " / 5" : "—" })); }),
      ...(encuesta.comentarios || []).slice(0, 5).map((c) => el("p", { class: "comentario", text: "«" + c.comentario + "», " + hace(c.creada_en) }))));
  // apoyar un problema es algo bueno, no un defecto del dato: esos motivos no van en esta lista
  const defectos = Object.fromEntries(Object.entries(motivos).filter(([m]) => !["confirma otro reporte", "repite un reporte propio"].includes(m)));
  graficoBarras(motivosGrafico, defectos, { "fuera de la zona": "fuera de las parroquias", "duplicado": "repetido por la misma persona" });
}
