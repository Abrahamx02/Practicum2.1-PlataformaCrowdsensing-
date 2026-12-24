// Mapa publico de transparencia: que problemas reporto la gente y como los atiende el Municipio. No necesita cuenta.
// Lo usan la pestaña «Ciudad» de la app y la pagina /mapa/. Solo muestra problemas aceptados, con la ubicacion
// redondeada y sin hora, descripciones, fotos ni participantes (eso lo decide el servidor; aqui solo se dibuja).
import { pedir } from "./api.js";
import { el, icono } from "./interfaz.js";
import { crearMapaBase } from "./mapa-base.js";

const NOMBRES = { nuevo: "Recibido", en_atencion: "En atención", resuelto: "Resuelto", no_procede: "No procede" };
const num = (n) => Number(n || 0).toLocaleString("es-EC");
const fecha = (d) => { const f = new Date(d + "T12:00:00"); return f.toLocaleDateString("es-EC", { day: "numeric", month: "long", ...(f.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) }); };
const dias = (n) => (n < 1 ? "menos de un día" : Math.round(n) === 1 ? "1 día" : Math.round(n) + " días");

function cifra(valor, texto, clase = "") {
  return el("div", { class: "cifra " + clase }, el("strong", { text: valor }), el("span", { text: texto }));
}

// devuelve { elemento, mostrar() } ; config: la respuesta de /configuracion
export function crearTransparencia(config) {
  const opciones = config.mapa_publico || { dias: 90, dias_opciones: [30, 90, 365], redondeo_m: 50 };
  const filtro = { dias: opciones.dias, categoria: "" };
  const nombreCategoria = (id) => { const c = config.categorias.find((x) => x.id === id); return c ? c.nombre : id; };

  const cifras = el("div", { class: "cifras" }, el("div", { class: "esqueleto" }));
  const porTipo = el("div", { class: "por-tipo" });
  const actualizado = el("p", { class: "paso-ayuda nota" });

  const mapa = crearMapaBase({
    modo: "atencion",
    unidad: ["problema", "problemas"],
    interruptores: { calor: false, zonas: false },
    contexto: () => ({ config, zonas: [] }),
    nombres: NOMBRES,
    nombreCategoria,
    pedir: (bbox, zoom) => pedir("/publico/mapa?" + new URLSearchParams({ bbox, zoom: String(zoom), dias: String(filtro.dias), ...(filtro.categoria ? { categoria: filtro.categoria } : {}) }).toString()),
    ficha: (punto, cerrar) => fichaDe(punto, cerrar),
    colorPorTipo: true,
    titulo: "Tu ciudad",
    ubicarme: false,                 // el aviso de privacidad promete tomar la ubicación solo al reportar
  });

  const periodo = el("div", { class: "segmentos", role: "group", "aria-label": "Periodo" },
    ...[...opciones.dias_opciones, 0].map((d) => el("button", { type: "button", "aria-pressed": String(d === filtro.dias), "data-dias": d,
      text: d === 0 ? "Todo" : d === 365 ? "1 año" : d + " días", onclick: (e) => {
        filtro.dias = d;
        periodo.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
        recargar();
      } })));
  const tipo = el("select", { "aria-label": "Tipo de problema", onchange: (e) => { filtro.categoria = e.target.value; recargar(); } },
    el("option", { value: "", text: "Todos los tipos" }), ...config.categorias.map((c) => el("option", { value: c.id, text: c.nombre })));

  const actualizador = el("button", { type: "button", class: "boton-icono", "aria-label": "Actualizar", title: "Actualizar", onclick: async () => {
    actualizador.classList.add("girando");
    try { await recargar(); } finally { actualizador.classList.remove("girando"); }
  } }, icono("refrescar"));
  const elemento = el("div", { class: "transparencia" },
    el("div", { class: "encabezado-vista" }, el("h1", { class: "paso-titulo", text: "Tu ciudad" }), actualizador),
    el("p", { class: "paso-ayuda", text: "Lo que la gente reportó en Loja y cómo lo va atendiendo el Municipio." }),
    el("div", { class: "filtros-publicos" }, periodo, tipo),
    el("div", { class: "tarjeta tarjeta-mapa" }, mapa.elemento),
    el("div", { class: "tarjeta" }, cifras),
    el("div", { class: "tarjeta" }, el("h2", { text: "Por tipo de problema" }), porTipo),
    el("div", { class: "tarjeta" },
      el("h2", { text: "Qué se muestra aquí" }),
      el("ul", { class: "lista-privacidad" },
        el("li", {}, icono("check"), "Solo problemas que pasaron la revisión de calidad, uno por problema aunque lo hayan reportado varias personas."),
        el("li", {}, icono("pin"), "La ubicación es aproximada (cuadrícula de " + opciones.redondeo_m + " m) y solo se muestra el día, no la hora."),
        el("li", {}, icono("escudo"), "Nunca se muestran descripciones, fotos ni quién reportó.")),
      actualizado));

  async function recargarResumen() {
    try {
      const r = await pedir("/publico/resumen?" + new URLSearchParams({ dias: String(filtro.dias), ...(filtro.categoria ? { categoria: filtro.categoria } : {}) }).toString());
      const porcentaje = r.problemas ? Math.round(100 * r.resueltos / r.problemas) : 0;
      cifras.replaceChildren(
        cifra(num(r.problemas), r.problemas === 1 ? "problema reportado" : "problemas reportados"),
        cifra(num(r.en_atencion), "en atención", "c-azul"),
        cifra(num(r.resueltos), "resueltos (" + porcentaje + " %)", "c-verde"),
        cifra(r.mediana_dias_resolver == null ? "—" : dias(r.mediana_dias_resolver), "tiempo típico para resolver"));
      const maximo = Math.max(1, ...r.por_categoria.map((c) => c.total));
      porTipo.replaceChildren(...(r.por_categoria.length ? r.por_categoria.map((c) => {
        const barra = el("i"), hecho = el("b");
        barra.style.width = (100 * c.total / maximo) + "%";
        hecho.style.width = (c.total ? 100 * c.resueltos / c.total : 0) + "%";
        barra.append(hecho);
        return el("div", { class: "fila-tipo c-" + c.categoria },
          el("span", { class: "ico-cat c-" + c.categoria }, icono(c.categoria)),
          el("div", {}, el("div", { class: "cab" }, el("strong", { text: nombreCategoria(c.categoria) }), el("span", { text: num(c.resueltos) + " de " + num(c.total) + " resueltos" })),
            el("div", { class: "pista-tipo" }, barra)));
      }) : [el("p", { class: "paso-ayuda", text: "Todavía no hay problemas en este periodo." })]));
      actualizado.textContent = r.ultima_actualizacion ? "Último cambio de estado: " + new Date(r.ultima_actualizacion).toLocaleString("es-EC", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) + "." : "";
    } catch (e) {
      cifras.replaceChildren(el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: e.message })));
    }
  }

  function recargar() { mapa.recargar(); return recargarResumen(); }

  function fichaDe(p, cerrar) {
    const desde = Math.max(0, Math.floor((Date.now() - new Date(p.fecha + "T12:00:00")) / 86400000));
    const comoVa = p.estado_atencion === "resuelto" && p.dias_para_resolver != null ? "Se resolvió en " + dias(p.dias_para_resolver) + "."
      : p.estado_atencion === "no_procede" ? "El Municipio lo revisó y no procede."
        : p.estado_atencion === "en_atencion" ? "El Municipio está trabajando en esto." : "Espera atención desde hace " + dias(desde) + ".";
    return el("div", { class: "ficha" },
      el("div", { class: "ficha-cabeza" }, el("span", { class: "ico-cat grande c-" + p.categoria }, icono(p.categoria)),
        el("div", {}, el("strong", { text: nombreCategoria(p.categoria) }), el("small", { text: "Reportado el " + fecha(p.fecha) + (p.personas > 1 ? " por " + p.personas + " personas" : "") }))),
      el("button", { type: "button", class: "boton-icono ficha-cerrar", "aria-label": "Cerrar", onclick: cerrar }, icono("cerrar")),
      el("div", { class: "ficha-estado" }, el("span", { class: "pildora a-" + p.estado_atencion }, el("i"), NOMBRES[p.estado_atencion] || p.estado_atencion), el("span", { text: comoVa })),
      el("p", { class: "paso-ayuda nota", text: "Ubicación aproximada (±" + opciones.redondeo_m + " m)." }));
  }

  let primera = true;
  return {
    elemento,
    mostrar() { mapa.mostrar(); if (primera) { primera = false; recargarResumen(); } },
    ocultar() { mapa.ocultar(); },
    actualizar: recargar,
  };
}
