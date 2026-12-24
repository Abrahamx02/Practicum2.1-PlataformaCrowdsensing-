// Lista de reportes (paginas del servidor, con filtros) y la hoja de detalle del equipo de datos: dónde es, las fotos, la calidad y
// la decisión sobre los casos dudosos. El operador trabaja en su Bandeja (mesa.js y caso.js).
import { abrirVisor } from "../js/visor.js";
import { abrirRuta } from "./ruta.js";
import { api, enviarJson, estado, parametros, urlDeFoto } from "./datos.js";
import { botonPrimero } from "./primero.js";
import { $, NOMBRE_ATENCION, NOMBRE_DIMENSION, NOMBRE_PRIORIDAD, aviso, colorDeNota, conCarga, cuantos, el, fechaLarga, hace, icono,
         nombreCategoria, num, pildora, pildoraAtencion, placa } from "./ui.js";

export const ganchos = { irA: null, irAlMapa: null, alCambiar: null, filtrar: null, abrir: (id) => abrirHoja(id) };

// Donde esta, en palabras: la calle (si se conoce) y la parroquia. Las coordenadas solo cuando no hay nada mejor.
export function lugarCorto(r) {
  const parroquia = r.zona || "Fuera de las parroquias";
  return r.direccion ? r.direccion.replace(/, barrio .*$/, "") + ", " + parroquia : parroquia;
}
const NOMBRE_GRAVEDAD = { 1: "Molesta", 2: "Dificulta el paso", 3: "Es un peligro" };
// los textos de gravedad pueden ser propios de cada tipo de problema (configuracion.json); el valor es siempre 1, 2 o 3
function nombreGravedad(categoria, valor) {
  const c = (estado.config.categorias || []).find((x) => x.id === categoria);
  const n = ((c && c.gravedad) || estado.config.gravedad || []).find((g) => g.id === valor);
  return n ? n.nombre : NOMBRE_GRAVEDAD[valor];
}
// área o empresa responsable de ese tipo de problema (se cambia en Sistema → Ajustes)
const atiende = (categoria) => ((estado.config.categorias || []).find((x) => x.id === categoria) || {}).atiende || "";
const CANAL = { web: "navegador", pwa: "app instalada desde el navegador", app: "app de Android/iOS" };
const puede = (permiso) => estado.perfil && estado.perfil.permisos.includes(permiso);

// «confirma otro reporte» no es un defecto del dato; y «zona» se dice igual que en el resto del panel
const TEXTO_MOTIVO = { "fuera de la zona": "fuera de las parroquias", "duplicado": "repetido de la misma persona" };
const NO_ES_PROBLEMA = ["confirma otro reporte", "repite un reporte propio"];
export const motivos = (r) => (r.motivo_calidad || "").split(", ").filter((m) => m && !NO_ES_PROBLEMA.includes(m)).map((m) => TEXTO_MOTIVO[m] || m);

// ---------- lista ----------
export function crearLista() {
  const lista = el("div", { class: "lista lista-reportes" });
  const cuenta = el("span", { class: "cuenta" });
  const mas = el("button", { type: "button", class: "boton boton-secundario", text: "Ver más", hidden: true });
  let siguiente = null, pedido = 0;

  function fila(r) {
    return el("button", { type: "button", class: "fila-reporte", onclick: () => abrirHoja(r.id) },
      el("span", { class: "ico-cat c-" + r.categoria }, icono(r.categoria)),
      el("span", { class: "fila-texto" }, el("strong", {}, nombreCategoria(estado.config, r.categoria), placa(r.id)),
        r.descripcion ? el("span", { class: "fila-desc", text: r.descripcion }) : null,
        el("small", { class: "fila-lugar" }, icono("pin"), lugarCorto(r) + (r.referencia ? " (" + r.referencia + ")" : "")),
        el("small", { text: [hace(r.recibido_en), r.num_fotos ? r.num_fotos + (r.num_fotos > 1 ? " fotos" : " foto") : (r.descripcion ? "" : "sin descripción ni foto")].filter(Boolean).join(", ") }),
        r.confirmaciones ? el("small", { class: "confirmado", text: "Confirmado por " + r.confirmaciones + (r.confirmaciones === 1 ? " persona más" : " personas más") })
          : r.principal_id ? el("small", { class: "confirmado", text: "Mismo problema que el #" + r.principal_id }) : null),
      pildora(r.estado_calidad, r.puntaje_calidad), icono("siguiente", "icono chevron"));
  }

  async function cargar(desdeCero = true) {
    const mio = ++pedido;
    if (desdeCero) { siguiente = null; lista.replaceChildren(...[1, 2, 3].map(() => el("div", { class: "esqueleto" }))); }
    try {
      const r = await api("/reportes?" + parametros({ limite: 40, antes_de_id: desdeCero ? "" : siguiente, contar: desdeCero ? "true" : "false" }).toString());
      if (mio !== pedido) return;
      if (desdeCero) {
        cuenta.textContent = num(r.total) + (r.total === 1 ? " reporte" : " reportes");
        lista.replaceChildren();
      }
      siguiente = r.siguiente;
      if (desdeCero && !r.datos.length) {
        lista.append(el("div", { class: "vacio-grande" }, icono("reportes"), el("strong", { text: "Nada con estos filtros" }),
          el("span", { text: "Prueba con otro periodo u otra parroquia, o quita los filtros." })));
      }
      lista.append(...r.datos.map(fila));
      mas.hidden = siguiente === null;
    } catch (e) {
      if (mio === pedido) lista.replaceChildren(el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: e.message })));
    }
  }
  mas.addEventListener("click", () => conCarga(mas, () => cargar(false)));
  ganchos.alCambiar = () => cargar(true);
  return { elemento: el("div", {}, el("div", { class: "fila-cuenta" }, cuenta), lista, el("div", { class: "centrado" }, mas)), cargar };
}

// ---------- hoja de detalle ----------
function dato(titulo, valor) {
  return el("div", { class: "dato" }, el("dt", { text: titulo }), el("dd", {}, valor));
}

export async function abrirHoja(id) {
  const hoja = $("hoja");
  hoja.replaceChildren(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-cuerpo" }, el("div", { class: "esqueleto" }), el("div", { class: "esqueleto" }))));
  if (!hoja.open) hoja.showModal();
  try {
    pintarHoja(await api("/reportes/" + id));
  } catch (e) {
    hoja.close();
    aviso(e.message, "error");
  }
}

async function despuesDeCambiar(r, mensaje) {
  aviso(mensaje);
  pintarHoja(r);
  if (ganchos.alCambiar) ganchos.alCambiar();
}

function fotosDelReporte(r) {
  if (!r.fotos || !r.fotos.length) return null;
  if (!puede("ver_fotos")) return el("p", { class: "paso-ayuda nota", text: cuantos(r.fotos.length, "foto", "fotos") + ". Tu rol no las ve: así lo definió el administrador." });
  const vistas = [];                   // las que ya llegaron, para pasarlas en grande
  return el("div", { class: "hoja-fotos" + (r.fotos.length === 1 ? " una" : "") }, ...r.fotos.map((f, i) => {
    const caja = el("figure", { class: "hoja-foto cargando-foto" });
    const imagen = el("img", { alt: "Foto " + f.orden + " del reporte " + r.id });
    const abrir = el("button", { type: "button", class: "ver-foto", "aria-label": "Ver en grande la foto " + f.orden, disabled: true, onclick: () => { const lista = vistas.filter(Boolean); abrirVisor(lista, lista.indexOf(vistas[i])); } }, imagen);
    urlDeFoto(f.id).then((u) => { imagen.src = u; vistas[i] = { url: u, texto: "Reporte #" + r.id }; abrir.disabled = false; caja.classList.remove("cargando-foto"); }).catch(() => { caja.textContent = "No se pudo abrir la foto"; });
    caja.append(abrir);
    return caja;
  }));
}

// Reportes del mismo problema: uno que se sumó lleva al principal; el principal separa a quienes lo apoyaron de los envíos
// repetidos de la misma persona (no son apoyo de nadie más).
function mismoProblema(r) {
  if (r.principal_id) {
    return el("div", { class: "alerta mismo-problema" }, icono("enlace"), el("div", {},
      el("p", { text: "Es el mismo problema que el #" + r.principal_id + ". Lo que haga el Municipio se aplica a los dos." }),
      el("button", { type: "button", class: "boton boton-primario boton-chico", text: "Ir al reporte #" + r.principal_id, onclick: () => abrirHoja(r.principal_id) })));
  }
  if (!r.grupo || !r.grupo.length) return null;
  const enlaces = (lista) => lista.flatMap((g, i) => [i ? ", " : "", el("button", { type: "button", class: "boton-enlace", text: "#" + g.id, onclick: () => abrirHoja(g.id) })]);
  const repetidos = r.grupo.filter((g) => g.misma_persona);
  const apoyos = r.grupo.filter((g) => !g.misma_persona && g.estado_calidad !== "descartar");
  const otros = r.grupo.filter((g) => !g.misma_persona && g.estado_calidad === "descartar");
  return el("div", { class: "alerta " + (apoyos.length ? "ok" : "") }, icono("usuarios"), el("div", {},
    apoyos.length ? el("p", {}, r.confirmaciones === 1 ? "Otra persona lo confirmó: " : r.confirmaciones + " personas más lo confirmaron: ", ...enlaces(apoyos)) : null,
    repetidos.length ? el("p", {}, repetidos.length === 1 ? "1 envío repetido de la misma persona: " : repetidos.length + " envíos repetidos de la misma persona: ", ...enlaces(repetidos)) : null,
    otros.length ? el("p", {}, otros.length === 1 ? "1 reporte descartado de este problema: " : otros.length + " reportes descartados de este problema: ", ...enlaces(otros)) : null));
}

function avisoDeCalidad(r) {
  const problemas = motivos(r);
  if (problemas.length) return el("div", { class: "alerta aviso" }, icono("alerta"), el("p", { text: "Calidad: " + problemas.join(", ") + "." }));
  return el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "Calidad: todo en orden con este dato." }));
}

function historial(r) {
  if (!r.historial || !r.historial.length) return null;
  return el("div", {}, el("h3", { text: "Historial" }), el("ol", { class: "historial" }, ...r.historial.map((h) =>
    el("li", {}, el("strong", { text: (NOMBRE_ATENCION[h.estado_nuevo] || h.estado_nuevo) + (h.estado_anterior !== h.estado_nuevo ? "" : " (sin cambio)") }),
      el("small", { text: fechaLarga(h.cuando) + ", " + h.quien + ", prioridad " + h.prioridad }), h.nota ? el("p", { text: h.nota }) : null))));
}

// El lugar, primero y en grande. Con enlaces para llegar y para ver lo cercano.
function bloqueLugar(r) {
  const hoja = $("hoja");
  const coordenadas = r.lat.toFixed(5) + ", " + r.lon.toFixed(5);
  const copiar = el("button", { type: "button", class: "boton-enlace", text: "Copiar coordenadas", onclick: async () => {
    try { await navigator.clipboard.writeText(coordenadas); aviso("Coordenadas copiadas."); } catch (e) { aviso(coordenadas); }
  } });
  const calle = r.direccion ? r.direccion.replace(/ \d[\d-]*(,|$)/, "$1").split(",")[0] : "";
  return el("section", { class: "bloque-lugar" },
    el("div", { class: "lugar-principal" }, icono("pin"),
      el("div", {}, el("strong", { text: r.direccion || "Calle sin identificar" }),
        r.referencia ? el("p", { class: "referencia", text: "«" + r.referencia + "»" }) : null,
        el("small", { text: (r.zona ? "Parroquia " + r.zona : "Fuera de las parroquias") + ", " + coordenadas +
          (r.precision_m != null ? " (±" + Math.round(r.precision_m) + " m)" : "") }))),
    el("div", { class: "lugar-acciones" },
      el("button", { type: "button", class: "boton boton-secundario", onclick: () => abrirRuta(r) }, icono("ruta"), "Cómo llegar"),
      ganchos.irAlMapa ? el("button", { type: "button", class: "boton boton-secundario", onclick: () => { hoja.close(); ganchos.irAlMapa(r.lat, r.lon, r.principal_id || r.id); } }, icono("mapa"), "Ver en el mapa") : null),
    el("p", { class: "lugar-relacionados" }, copiar),
    ganchos.filtrar && (calle || r.zona_id) ? el("p", { class: "lugar-relacionados" }, el("span", { text: "Ver también:" }),
      calle ? el("button", { type: "button", class: "boton-enlace", text: "Otros reportes en " + calle, onclick: () => { hoja.close(); ganchos.filtrar({ texto: calle }); } }) : null,
      r.zona_id ? el("button", { type: "button", class: "boton-enlace", text: "Todo " + r.zona, onclick: () => { hoja.close(); ganchos.filtrar({ zona: String(r.zona_id), texto: "" }); } }) : null) : null);
}

function pintarHoja(r) {
  const hoja = $("hoja");
  const dims = r.dimensiones_calidad;
  const porQue = dims ? el("div", { class: "por-que" }, ...Object.keys(NOMBRE_DIMENSION).map((d) => {
    const v = Math.round(100 * (dims[d] ?? 0));
    const barra = el("i"); barra.style.width = v + "%";
    return el("div", { class: "fila-barra mini n-" + colorDeNota(v) }, el("span", { text: NOMBRE_DIMENSION[d] }), el("div", { class: "pista" }, barra), el("span", { class: "valor", text: v + " %" }));
  })) : el("p", { class: "paso-ayuda", text: "Este reporte todavía no tiene el detalle por dimensión." });
  const demora = Math.max(0, Math.round((new Date(r.recibido_en) - new Date(r.fecha_dispositivo)) / 60000));
  const decidir = async (decision, mensaje) => {
    try { despuesDeCambiar(await enviarJson("/reportes/" + r.id + "/decision", "PUT", { decision }), mensaje); } catch (e) { aviso(e.message, "error"); }
  };
  const acciones = puede("decidir_calidad") ? el("div", { class: "hoja-acciones" },
    el("button", { type: "button", class: "boton boton-secundario", text: "Aceptar dato", disabled: r.estado_calidad === "aceptar" && r.revisado, onclick: () => decidir("aceptar", "Dato aceptado.") }),
    el("button", { type: "button", class: "boton boton-peligro", text: "Descartar dato", disabled: r.estado_calidad === "descartar" && r.revisado, onclick: () => decidir("descartar", "Dato descartado.") }),
    r.revisado ? el("button", { type: "button", class: "boton boton-texto", text: "Volver al cálculo automático", onclick: () => decidir("auto", "Vuelve al cálculo automático.") }) : null) : null;
  hoja.replaceChildren(el("div", { class: "hoja-caja" },
    el("div", { class: "hoja-asa", "aria-hidden": "true" }),
    el("div", { class: "hoja-cabecera" },
      el("span", { class: "ico-cat grande c-" + r.categoria }, icono(r.categoria)),
      el("div", {}, el("h2", {}, nombreCategoria(estado.config, r.categoria), " ", placa(r.id)), el("small", { text: hace(r.recibido_en).startsWith("hace") ? "Llegó " + hace(r.recibido_en) + " (" + fechaLarga(r.recibido_en) + ")" : "Llegó el " + fechaLarga(r.recibido_en) })),
      el("button", { type: "button", class: "boton-icono", "aria-label": "Cerrar", onclick: () => hoja.close() }, icono("cerrar"))),
    el("div", { class: "hoja-cuerpo" },
      bloqueLugar(r),
      fotosDelReporte(r),
      el("div", { class: "fila-pildoras" }, pildoraAtencion(r.estado_atencion), pildora(r.estado_calidad, r.puntaje_calidad),
        r.revisado ? el("span", { class: "etiqueta-chica", text: "Decidido por una persona" }) : null,
        el("span", { class: "etiqueta-chica prioridad-" + r.prioridad, text: "Prioridad " + NOMBRE_PRIORIDAD[r.prioridad].toLowerCase() }),
        r.gravedad ? el("span", { class: "nivel-pildora nivel-" + r.gravedad, text: "Según quien reporta: " + nombreGravedad(r.categoria, r.gravedad).toLowerCase() }) : null),
      el("p", { class: "descripcion-reporte" + (r.descripcion ? "" : " vacia"), text: r.descripcion || "Quien reportó no escribió una descripción." }),
      r.concentracion > 1 ? el("p", { class: "paso-ayuda nota", text: "En la zona: " + r.concentracion + " reportes abiertos a menos de " + r.concentracion_radio_m +
        " m (de cualquier tipo). La prioridad automática sube cuando se concentran reportes." }) : null,
      atiende(r.categoria) ? el("p", { class: "paso-ayuda nota", text: "Le corresponde a: " + atiende(r.categoria) + "." }) : null,
      mismoProblema(r),
      botonPrimero(r, async () => { try { pintarHoja(await api("/reportes/" + r.id)); } catch (e) { hoja.close(); } if (ganchos.alCambiar) ganchos.alCambiar(); }),
      historial(r),
      el("details", { class: "plegable", open: true }, el("summary", { text: "Calidad del dato" }), avisoDeCalidad(r), porQue, acciones),
      el("details", { class: "plegable" }, el("summary", { text: "Datos técnicos" }),
      el("dl", { class: "datos" },
        dato("Capturado", fechaLarga(r.fecha_dispositivo)),
        dato("Llegó", fechaLarga(r.recibido_en) + (demora > 1 ? " (tardó " + demora + " min)" : "")),
        dato("Celular", (r.plataforma === "ios" ? "iPhone" : r.plataforma === "android" ? "Android" : "Otro") + (r.canal ? ", " + CANAL[r.canal] : "") +
          (r.version_app ? ", app " + r.version_app : "")),
        r.duracion_s != null ? dato("Tardó en reportar", r.duracion_s < 90 ? r.duracion_s + " s" : Math.round(r.duracion_s / 60) + " min") : null,
        r.ubicacion_ajustada ? dato("Pin corregido", r.ajuste_m != null ? "Sí, " + Math.round(r.ajuste_m) + " m desde el GPS" : "Sí") : null,
        dato("Participante", el("code", { text: r.participante })),
        dato("Consentimiento", "Aceptado, " + r.consentimiento_version))))));
  hoja.onclick = (e) => { if (e.target === hoja) hoja.close(); };
}
