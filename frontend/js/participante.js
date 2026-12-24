// Pantallas "Mis reportes" y "Ayuda" de la app del participante: ver como le fue a cada reporte, tips de GPS, privacidad,
// encuesta de experiencia y el derecho a retirarse (borra sus reportes sin pedirselo al equipo).
import { filaDeVersion } from "./actualizar.js";
import { BASE, pedir } from "./api.js";
import { crearFondo } from "./geomapa.js";
import { $, aviso, confirmar, el, icono, selectorEfectos, selectorLetra, selectorTema } from "./interfaz.js";
import { ampliarMapa } from "./mapa-grande.js";
import { listaDelAviso } from "./privacidad.js";
import { antesYAhora, diaDicho, enDias, fotoDeConstancia, listaDePasos, partirDireccion, textoDeTarda, tipoEnFrase, viaCorta } from "./seguimiento.js";
import { detectarCanal, detectarPlataforma, leerJson } from "./utilidades.js";
import { abrirVisor } from "./visor.js";

// numero de reporte como placa de calle (la misma marca que en el panel)
const placa = (id) => el("span", { class: "placa", text: "#" + id, "aria-label": "Reporte número " + id });

// Para la persona que reporta se muestra UN solo estado y con los mismos nombres que en el panel y en «Ciudad»: Recibido,
// En camino, Resuelto o No procede. (El detalle de calidad es para el equipo.)
const NOMBRES_ATENCION = { nuevo: "Recibido", en_atencion: "En camino", resuelto: "Resuelto", no_procede: "No procede" };
function estadoParaPersona(f) {
  if (f.repetido) return { clase: "p-recibido", texto: "Repetido" };          // ni bueno ni malo: ya estaba contado
  if (f.estado === "descartado") return { clase: "a-no_procede", texto: "No procede" };
  const atencion = f.atencion || "nuevo";
  // para quien reporta, "recibido" es neutro (el amarillo de "nuevo" es para el operador: le dice que falta atenderlo)
  if (f.reabierto && atencion === "nuevo") return { clase: "p-recibido", texto: "Se reabrió" };
  return { clase: atencion === "nuevo" ? "p-recibido" : "a-" + atencion, texto: NOMBRES_ATENCION[atencion] || "Recibido" };
}
// hasta dónde va, en tres tramos, y si se detuvo ahí
const avanceDe = (f) => (f.repetido || f.estado === "descartado" || f.atencion === "no_procede" ? [1, true] : [f.atencion === "resuelto" ? 4 : f.atencion === "en_atencion" ? 2 : 1, false]);
const textoDeRepetido = (f) => (f.problema && f.problema_propio ? "Lo contamos en tu reporte #" + f.problema : "Ya habías reportado este problema");
// debajo del tipo, en la lista: si el reporte se sumó a otro, eso es lo primero que hay que saber
function relacion(f) {
  if (f.repetido) return textoDeRepetido(f);
  return f.confirma && f.estado !== "descartado" ? "Apoyo al #" + f.problema : "";
}
const PREGUNTAS = [
  "Me resultó fácil enviar un reporte.",
  "Tuve que pensar mucho para saber qué hacer.",
  "La ubicación se tomó rápido y bien.",
  "Volvería a usar esta app.",
  "Me pareció confusa o enredada.",
];

function hace(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 45) return "hace un momento";
  if (s < 3600) return "hace " + Math.round(s / 60) + " min";
  if (s < 86400) return "hace " + Math.round(s / 3600) + " h";
  return new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short" }).replace(".", "");
}

// Mapa quieto con el punto del reporte: recuerda dónde fue sin estorbar al deslizar la hoja. Un toque lo abre en grande, y ahí
// sí se puede mover.
function mapaFijo(ctx, lat, lon, precision, titulo) {
  const capa = el("div", { class: "capa-mosaicos" }), z = precision > 60 ? 16 : 17;
  const abrir = async () => {
    const { crearMapaBase } = await import("./mapa-base.js");          // se carga solo si alguien lo abre
    const mapa = crearMapaBase({ datos: false, interruptores: { calor: false, zonas: false }, ampliar: false, ubicarme: false, titulo, contexto: () => ({ config: ctx.config(), zonas: [] }) });
    ampliarMapa(mapa.elemento, { titulo, alCambiar: (si) => { if (!si) mapa.ocultar(); } });
    mapa.mostrar();
    mapa.trazar({ puntos: [], destino: [lat, lon] });
    mapa.ir({ lat, lon, z }, false);
  };
  const caja = el("button", { type: "button", class: "mapa-fijo", "aria-label": "Ver en el mapa grande el lugar del reporte", onclick: abrir }, capa,
    el("span", { class: "mini-pin", "aria-hidden": "true" }, el("span", { class: "gota" }), el("b")),
    el("span", { class: "boton-mapa", "aria-hidden": "true" }, icono("ampliar")), el("span", { class: "atribucion", text: "© OpenStreetMap · © CARTO" }));
  requestAnimationFrame(() => crearFondo(capa).dibujar({ z, lat, lon, w: caja.clientWidth || 320, h: caja.clientHeight || 190 }));
  return caja;
}

// ctx: { config(), codigo(), pendientes(), olvidarCodigo(), irA(vista) }
export function iniciarParticipante(ctx) {
  const conLlave = () => ({ headers: { "x-token-participante": ctx.token() } });

  // ---------- Mis reportes ----------
  // Cada reporte es su foto a lo ancho, dónde es y hasta dónde va. Las fotos se piden cuando la fila se acerca a la pantalla.
  const alAsomar = window.IntersectionObserver ? new IntersectionObserver((vistas) => { for (const v of vistas) if (v.isIntersecting) { alAsomar.unobserve(v.target); v.target.dispatchEvent(new Event("asoma")); } }, { rootMargin: "300px" }) : null;
  function tira(f) {
    const nombre = tipoEnFrase(ctx.config().categorias.find((x) => x.id === f.categoria)), e = estadoParaPersona(f), [calle] = partirDireccion(f.direccion), [hechos, detenida] = avanceDe(f);
    const fondo = el("span", { class: "tira-foto" }, fotoDeConstancia(null, f.categoria));
    const caja = el("button", { type: "button", class: "tira", "aria-haspopup": "dialog", onclick: () => abrirReporte(f) }, fondo,
      el("span", { class: "tira-texto" }, el("span", { class: "tira-alto" }, placa(f.id), el("b", { text: e.texto }), f.puede_opinar ? el("em", { text: "¿Quedó bien?" }) : null),
        el("strong", { text: nombre }), el("small", { text: relacion(f) || [calle, hace(f.recibido_en)].filter(Boolean).join(", ") }), viaCorta(hechos, detenida)));
    const traer = () => (f.foto_solucion && f.atencion === "resuelto" ? urlDelArreglo(f.id) : urlDeFoto(f.fotos_ids[0])).then((url) => fondo.replaceChildren(fotoDeConstancia(url))).catch(() => { /* queda el dibujo */ });
    if ((f.fotos_ids || []).length || (f.foto_solucion && f.atencion === "resuelto")) { if (alAsomar) { caja.addEventListener("asoma", traer, { once: true }); alAsomar.observe(caja); } else traer(); }
    return caja;
  }
  let filas = [];
  let pedidoLista = 0;
  // conservar: se está actualizando (el botón o el gesto): lo que ya se veía se queda hasta que llega lo nuevo
  async function cargarMisReportes(conservar = false) {
    const mio = ++pedidoLista;
    const raiz = $("vista-mis"), lista = el("div", { class: "tiras", id: "mis-lista" });
    const actualizar = el("button", { type: "button", class: "boton-icono", "aria-label": "Actualizar", title: "Actualizar", onclick: () => cargarMisReportes(true) }, icono("refrescar"));
    const cabecera = el("div", { class: "encabezado-vista" }, el("h2", { text: "Mis reportes" }), actualizar);
    // las primeras veces, en la app, se cuenta el atajo; quien ya lo usó no lo vuelve a leer
    const pista = ctx.conGestos() && !leerJson("mcs.sabe-actualizar", false) ? el("p", { class: "paso-ayuda nota pista-gesto", text: "Desliza hacia abajo para actualizar." }) : null;
    const poner = () => raiz.replaceChildren(...[cabecera, filas.length ? pista : null, lista].filter(Boolean));
    const sinReportes = () => lista.append(el("div", { class: "vacio-grande" }, icono("lista"), el("strong", { text: "Aún no tienes reportes en este celular" }), el("span", { text: "Cuando envíes uno, aquí ves cómo va." }),
      el("button", { type: "button", class: "boton boton-primario", text: "Reportar un problema", onclick: () => ctx.irA("reportar") })));
    if (conservar && raiz.querySelector(".encabezado-vista .boton-icono")) raiz.querySelector(".encabezado-vista .boton-icono").classList.add("girando");
    else raiz.replaceChildren(cabecera, el("div", { class: "tiras" }, ...[1, 2].map(() => el("div", { class: "esqueleto" }))));
    const pendientes = ctx.pendientes();
    if (pendientes) lista.append(el("div", { class: "alerta aviso" }, icono("reloj"), el("p", { text: pendientes + (pendientes === 1 ? " reporte espera" : " reportes esperan") + " internet para enviarse. Se mandan solos." })));
    try {
      filas = await pedir("/mis-reportes?participante_id=" + encodeURIComponent(ctx.codigo()), conLlave());
      if (mio !== pedidoLista) return;                       // se volvió a pedir la lista: esta respuesta ya no va
      poner();
      if (!filas.length) { sinReportes(); return; }
      for (const f of filas) lista.append(tira(f));
    } catch (e) {
      if (mio !== pedidoLista) return;
      poner();
      if (e.estado === 403) { sinReportes(); return; }      // el servidor todavía no conoce este código: aún no se ha enviado nada desde aquí
      lista.append(el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: "No pudimos cargar tus reportes ahora. Revisa tu internet." })),
        el("button", { type: "button", class: "boton boton-secundario", text: "Volver a intentar", onclick: () => cargarMisReportes() }));
    }
  }

  // ---------- detalle de un reporte propio: lo que envio y en que va ----------
  // cada foto se pide una sola vez por sesión, aunque la necesiten la lista y el detalle a la vez; si falla, se puede volver a pedir
  const pedidas = new Map();
  function fotoPedida(ruta) {
    if (!pedidas.has(ruta)) {
      const pedido = fetch(BASE + "/mis-reportes/" + ruta + "?participante_id=" + encodeURIComponent(ctx.codigo()), conLlave())
        .then((r) => { if (!r.ok) throw new Error("foto " + r.status); return r.blob(); }).then((b) => URL.createObjectURL(b));
      pedido.catch(() => pedidas.delete(ruta));
      pedidas.set(ruta, pedido);
    }
    return pedidas.get(ruta);
  }
  const urlDeFoto = (id) => fotoPedida("fotos/" + id);
  const urlDelArreglo = (id) => fotoPedida(id + "/foto-solucion");      // la que dejó el Municipio al resolverlo
  // cómo estaba y cómo quedó; si la persona no mandó foto, solo cómo quedó
  function fotoDelArreglo(f) {
    const caja = el("div", { class: "foto-arreglo cargando-foto", text: "Cargando la foto…" });
    (async () => {
      const ahora = await urlDelArreglo(f.id), antes = (f.fotos_ids || []).length ? await urlDeFoto(f.fotos_ids[0]).catch(() => null) : null;
      caja.classList.remove("cargando-foto");
      const fotos = [antes ? { url: antes, texto: "Antes" } : null, { url: ahora, texto: "Ahora" }].filter(Boolean);
      caja.replaceChildren(antes ? antesYAhora(antes, ahora, { alAbrir: () => abrirVisor(fotos, 1) })
        : el("button", { type: "button", class: "mini foto-sola", "aria-label": "Ver en grande cómo quedó", onclick: () => abrirVisor(fotos, 0) }, el("img", { src: ahora, alt: "Cómo quedó" })));
    })().catch(() => { caja.classList.remove("cargando-foto"); caja.textContent = "No se pudo ver la foto de cómo quedó."; });
    return caja;
  }

  function pasosDe(f) {
    const recibido = { estado: "hecho", titulo: "Lo recibió el Municipio", detalle: diaDicho(f.recibido_en, true) };
    if (f.repetido) return [recibido, { estado: "hecho", titulo: "Ya lo teníamos", detalle: textoDeRepetido(f) }];
    if (f.estado === "descartado" || f.atencion === "no_procede") {
      return [recibido, { estado: "hecho", titulo: "No procede", detalle: f.fuera_de_area ? "Está fuera de las parroquias de Loja" : f.atencion === "no_procede" && f.atencion_actualizada_en ? diaDicho(f.atencion_actualizada_en) : "" }];
    }
    if (f.atencion === "resuelto") {
      const dias = Math.round((new Date(f.atencion_actualizada_en) - new Date(f.recibido_en)) / 86400000);
      return [recibido, { estado: "hecho", titulo: "Fueron al lugar", detalle: f.en_camino_desde ? diaDicho(f.en_camino_desde) : "" },
        { estado: "hecho", titulo: "Quedó listo", detalle: diaDicho(f.atencion_actualizada_en) + (dias >= 1 ? ", " + enDias(dias) + " después" : "") }];
    }
    const va = f.atencion === "en_atencion";
    return [recibido, { estado: "ahora", titulo: f.reabierto ? "Van a volver al lugar" : va ? "Una cuadrilla ya va al lugar" : "Una cuadrilla va al lugar", detalle: f.reabierto ? (f.quedo_bien === false ? "Dijiste que sigue igual" : "Varios vecinos dijeron que sigue igual") : textoDeTarda(f.tarda) },
      { estado: "falta", titulo: "Te mostramos cómo quedó", detalle: "" }];
  }

  // «¿Quedó bien?»: una vez por cada arreglo. Si dicen que sigue igual, el Municipio lo ve otra vez.
  function preguntaDelArreglo(f, volverADibujar) {
    if (f.quedo_bien != null) {
      return f.atencion === "resuelto" ? el("p", { class: "arreglo-dicho", text: f.quedo_bien ? "Nos dijiste que quedó bien. Gracias." : "Nos dijiste que sigue igual. Si más vecinos lo dicen, se vuelve a abrir." }) : null;
    }
    if (!f.puede_opinar) return null;
    const caja = el("div", { class: "arreglo-pregunta" });
    const responder = async (bien) => {
      caja.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      try {
        const r = await pedir("/mis-reportes/" + f.id + "/opinion", { method: "POST", headers: { "Content-Type": "application/json", ...conLlave().headers }, body: JSON.stringify({ participante_id: ctx.codigo(), quedo_bien: bien }) });
        f.quedo_bien = bien; f.puede_opinar = false;
        if (r.reabierto) { f.atencion = "nuevo"; f.reabierto = true; f.foto_solucion = false; }
        aviso(bien ? "Gracias por contarnos." : r.reabierto ? "Se volvió a abrir. El Municipio lo verá otra vez." : "Gracias. Si más vecinos lo dicen, se vuelve a abrir.");
        volverADibujar();
      } catch (e) {
        caja.querySelectorAll("button").forEach((b) => { b.disabled = false; });
        aviso(e.estado ? e.message : "Sin conexión. Inténtalo cuando vuelva la señal.", "error");
        if (e.estado === 409) cargarMisReportes(true);
      }
    };
    caja.append(el("strong", { text: "¿Quedó bien?" }), el("div", {},
      el("button", { type: "button", class: "boton boton-secundario", text: "Sí", onclick: () => responder(true) }),
      el("button", { type: "button", class: "boton boton-secundario", text: "Sigue igual", onclick: () => responder(false) })));
    return caja;
  }

  // en una frase, cómo va: lo primero que se lee
  function titularDe(f, e) {
    if (f.repetido) return "Ya lo teníamos";
    if (f.estado === "descartado" || f.atencion === "no_procede") return "No se pudo atender";
    if (f.atencion === "resuelto") { const dias = Math.round((new Date(f.atencion_actualizada_en) - new Date(f.recibido_en)) / 86400000); return dias >= 1 ? "Arreglado en " + enDias(dias) : "Ya está arreglado"; }
    return f.atencion === "en_atencion" ? "Ya van al lugar" : f.reabierto ? "Se volvió a abrir" : "Ya lo tiene el Municipio";
  }

  function abrirReporte(f) {
    const tipo = tipoEnFrase(ctx.config().categorias.find((x) => x.id === f.categoria));
    const e = estadoParaPersona(f);
    let hoja = $("hoja-mi-reporte");
    if (!hoja) { hoja = el("dialog", { class: "hoja", id: "hoja-mi-reporte", "aria-labelledby": "titulo-mi-reporte" }); document.body.append(hoja); }
    const vistas = [];                 // las que ya llegaron, en su orden, para pasarlas en grande
    const fotos = el("div", { class: "mis-fotos" }, ...(f.fotos_ids || []).map((id, i) => {
      const caja = el("button", { type: "button", class: "mini", disabled: true, text: "Cargando…", "aria-label": "Ver en grande la foto " + (i + 1),
        onclick: () => { const listas = vistas.filter(Boolean); abrirVisor(listas, listas.indexOf(vistas[i])); } });
      urlDeFoto(id).then((url) => { vistas[i] = { url, texto: "" }; caja.disabled = false; caja.replaceChildren(el("img", { src: url, alt: "Foto " + (i + 1) + " de tu reporte" })); })
        .catch(() => { caja.textContent = "No se pudo ver"; });
      return caja;
    }));
    const tieneLugar = Number.isFinite(f.lat) && Number.isFinite(f.lon);
    const arreglado = f.atencion === "resuelto" && f.foto_solucion, conFoto = (f.fotos_ids || []).length > 0, [calle] = partirDireccion(f.direccion);
    const portada = el("div", { class: "constancia-foto" + (arreglado ? " con-antes" : "") }, arreglado ? fotoDelArreglo(f) : fotoDeConstancia(null, f.categoria));
    if (!arreglado && conFoto) urlDeFoto(f.fotos_ids[0]).then((url) => portada.replaceChildren(el("button", { type: "button", class: "constancia-abrir", "aria-label": "Ver la foto en grande", onclick: () => abrirVisor(vistas.filter(Boolean), 0) }, fotoDeConstancia(url, f.categoria, "La foto que enviaste")), f.atencion === "resuelto" ? el("span", { class: "constancia-cuando", text: "Antes" }) : "")).catch(() => { /* queda el dibujo */ });
    hoja.replaceChildren(el("div", { class: "hoja-caja constancia" }, el("div", { class: "hoja-asa" }),
      el("div", { class: "hoja-cuerpo" }, portada,
        el("div", { class: "constancia-texto" }, placa(f.id), el("h2", { id: "titulo-mi-reporte", text: titularDe(f, e) }), el("p", { text: tipo + (calle ? " en " + calle : "") + "." })),
        preguntaDelArreglo(f, () => { hoja.close(); abrirReporte(f); cargarMisReportes(true); }),
        listaDePasos(pasosDe(f)),
        f.confirma && !f.repetido && f.estado !== "descartado" ? el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "Sumaste tu apoyo al reporte #" + f.problema + "." +
          (f.otras_personas ? " Ya lo apoyan " + (f.otras_personas + 1) + " personas." : "") })) : null,
        f.otras_personas > 0 && !f.confirma ? el("div", { class: "alerta ok" }, icono("check"), el("p", { text: (f.otras_personas === 1 ? "Otra persona también lo reportó." : "Otras " + f.otras_personas + " personas también lo reportaron.") + " Eso ayuda a que se atienda antes." })) : null,
        consejos(f).length ? el("div", { class: "alerta" }, icono("info"), el("p", { text: consejos(f).join(" ") })) : null,
        f.descripcion || f.referencia || (f.fotos_ids || []).length > (arreglado ? 0 : 1) ? el("h3", { text: "Lo que reportaste" }) : null,
        f.descripcion ? el("p", { class: "mi-texto", text: "«" + f.descripcion + "»" }) : null,
        (f.fotos_ids || []).length > (arreglado ? 0 : 1) ? fotos : null,
        f.direccion || f.referencia ? el("p", { class: "direccion-cerca" }, icono("pin"), el("span", { text: [partirDireccion(f.direccion).filter(Boolean).join(", "), f.referencia ? "«" + f.referencia + "»" : ""].filter(Boolean).join(". ") })) : null,
        tieneLugar ? mapaFijo(ctx, f.lat, f.lon, f.precision_m || 0, tipo + " #" + f.id) : null),
      el("div", { class: "hoja-acciones" }, f.repetido && f.problema_propio && filas.some((x) => x.id === f.problema)
        ? el("button", { type: "button", class: "boton boton-secundario boton-ancho", text: "Ver el #" + f.problema, onclick: () => { hoja.close(); abrirPorNumero(f.problema); } }) : null, el("button", { type: "button", class: "boton boton-secundario boton-ancho", text: "Cerrar", onclick: () => hoja.close() }))));
    hoja.onclick = (ev) => { if (ev.target === hoja) hoja.close(); };
    hoja.showModal();
  }

  // lo que ya dicen los avisos de apoyo y repetido no se dice dos veces
  function consejos(f) {
    return f.consejos.filter((t) => !(f.confirma || f.repetido) || !/ya lo había(s)? reportado|contamos solo uno|lo habías enviado|habías enviado/i.test(t));
  }

  // desde «Ya reportaste esto»: abre ese reporte (si la lista no llegó, la pestaña ya dice por qué)
  function abrirPorNumero(id) {
    const f = filas.find((x) => x.id === id);
    if (f) abrirReporte(f);
  }

  // ---------- Ayuda ----------
  function pintarAyuda() {
    const respuestas = [0, 0, 0, 0, 0];
    const comentario = el("textarea", { rows: "3", maxlength: "280", placeholder: "¿Algo que mejorar? (opcional)" });
    const enviar = el("button", { type: "button", class: "boton boton-primario", text: "Enviar mis respuestas", disabled: true, onclick: async () => {
      enviar.disabled = true;
      try {
        await pedir("/encuesta", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participante_id: ctx.codigo(), respuestas, comentario: comentario.value.trim(), token_participante: ctx.token() }) });
        $("caja-encuesta").lastElementChild.replaceChildren(el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "¡Gracias! Tus respuestas ayudan a mejorar la app." })));
      } catch (e) { enviar.disabled = false; aviso(e.message || "No se pudo enviar", "error"); }
    } });
    const preguntas = PREGUNTAS.map((texto, i) => {
      const botones = [1, 2, 3, 4, 5].map((n) => el("button", { type: "button", "aria-pressed": "false", text: String(n), onclick: () => {
        respuestas[i] = n;
        botones.forEach((b, k) => b.setAttribute("aria-pressed", String(k + 1 === n)));
        enviar.disabled = respuestas.some((r) => !r);
      } }));
      return el("div", { class: "pregunta" }, el("strong", { text: texto }), el("div", { class: "opciones-escala" }, ...botones),
        el("div", { class: "extremos" }, el("span", { text: "Nada de acuerdo" }), el("span", { text: "Muy de acuerdo" })));
    });
    const m = ctx.config().municipio || {}, fotos = ctx.config().captura.max_fotos ?? 5;
    const telefono = (m.telefono_emergencias || "").replace(/[^0-9+*#]/g, "");
    const instalada = detectarCanal(window) !== "web", iphone = detectarPlataforma(navigator.userAgent) === "ios";
    // cada tema es una fila que se abre: se encuentra lo que se busca sin bajar por una página larga
    const tema = (dibujo, titulo, id, ...contenido) => el("details", { class: "tema-ayuda", id }, el("summary", {}, icono(dibujo), el("span", { text: titulo })), el("div", { class: "tema-cuerpo" }, ...contenido));
    const lista = (...textos) => el("ul", { class: "consejos" }, ...textos.map((t) => el("li", { text: t })));
    $("vista-ayuda").replaceChildren(...[
      el("div", { class: "encabezado-vista" }, el("h2", { text: "Ayuda y ajustes" })),
      telefono || m.contacto ? el("section", { class: "tarjeta emergencia" },
        telefono ? el("div", { class: "emergencia-fila" }, el("p", {}, el("strong", { text: "¿Hay peligro ahora mismo?" }), " Cables caídos, un accidente: llama, no esperes al reporte."),
          el("a", { class: "boton boton-peligro", href: "tel:" + telefono }, icono("telefono"), m.telefono_emergencias)) : null,
        m.contacto ? el("p", { class: "paso-ayuda nota", text: "Contacto del Municipio: " + m.contacto }) : null) : null,
      el("section", { class: "tarjeta ajustes-propios" },
        el("div", { class: "fila-ajuste" }, el("h2", {}, icono("apariencia"), "Apariencia"), selectorTema()),
        el("div", { class: "fila-ajuste" }, el("h2", {}, icono("letra"), "Tamaño de letra"), selectorLetra()),
        el("div", { class: "fila-ajuste" }, el("h2", {}, icono("efectos"), "Movimiento y efectos"), selectorEfectos())),
      el("section", { class: "temas-ayuda" },
        tema("reportar", "Cómo se reporta", "ayuda-reportar",
          el("ol", { class: "pasos-ayuda" }, el("li", { text: "Elige qué problema ves. Si quieres, " + (fotos ? "agrega " + (fotos === 1 ? "una foto (tómala en el momento o elígela de tu galería)" : "hasta " + fotos + " fotos (tómalas en el momento o elígelas de tu galería)") + " o " : "") + "cuéntalo con tus palabras." }),
            el("li", { text: "La app busca tu ubicación sola. Si el pin no queda en el lugar, mueve el mapa con el dedo; con dos dedos lo acercas. Si el GPS no responde, lleva el mapa hasta el lugar y listo." }),
            el("li", { text: "Revisa y envía. Si no hay internet, se guarda y se manda solo después." }),
            el("li", { text: "En «Mis reportes» ves si ya van al lugar y, cuando lo arreglan, cómo quedó. Si sigue igual, ahí mismo lo dices. " + (ctx.conGestos() ? "Desliza hacia abajo para actualizar la lista." : "La flecha circular de arriba actualiza la lista.") }))),
        instalada ? tema("mano", "Usar la app con el dedo", "ayuda-gestos",
          el("ul", { class: "lista-gestos" }, ...[
            ["gesto-abajo", "Hacia abajo", "Desde el inicio de «Mis reportes» o de «Ciudad», actualiza lo que ves."],
            ["gesto-lados", "A los lados", "Pasa a la pestaña de al lado. En medio de un reporte, vuelve al paso anterior."],
            ["gesto-hoja", "Una ventana, hacia abajo", "La cierra. También se cierra con la X."],
            ["gesto-dos", "Dos dedos en el mapa", "Lo acercan o lo alejan. Con dos toques seguidos también se acerca."]].map(([d, t, x]) =>
            el("li", {}, icono(d), el("div", {}, el("strong", { text: t }), el("span", { text: x }))))),
          el("p", { class: "paso-ayuda nota", text: "No hay que hacerlos rápido ni perfectos, y ninguno envía ni borra nada. Todo tiene también su botón." }),
          el("label", { class: "conmutador-ajuste" }, el("span", {}, el("strong", { text: "Usar estos atajos" }), el("small", { text: "Apágalos si se activan sin querer. En el mapa los dos dedos siguen sirviendo." })),
            el("span", { class: "conmutador" }, el("input", { type: "checkbox", role: "switch", checked: ctx.conGestos(), onchange: (e) => ctx.usarGestos(e.target.checked) }), el("span")))) : null,
        tema("centrar", "Que tu ubicación sea más exacta", "ayuda-ubicacion",
          lista("Sal a un lugar abierto: entre edificios y techos el GPS se confunde.", "Activa la ubicación «precisa» del celular y el GPS (no solo el Wi-Fi).",
            "Espera unos 10 a 20 segundos sin moverte.", "Desactiva el ahorro de batería: reduce la precisión.", "Deja la hora del celular en automático.")),
        instalada ? null : tema("descargar", "Instalar en tu celular", "ayuda-instalar",
          el("p", { class: "paso-ayuda", text: iphone ? "En Safari toca Compartir y luego «Agregar a pantalla de inicio»." : "En el menú ⋮ del navegador elige «Instalar app» o «Agregar a pantalla de inicio»; en Android también puedes instalar la app." }),
          el("p", { class: "paso-ayuda", text: "Así abre como una app y guarda tus reportes aunque no haya internet." })),
        tema("refrescar", "Cambié de celular", "ayuda-recuperar", recuperacion()),
        tema("escudo", "Tu privacidad", "caja-privacidad",
          listaDelAviso(ctx.config().consentimiento),
          el("p", { class: "paso-ayuda nota" }, "Tu código: ", el("span", { class: "codigo", text: ctx.codigo() })),
          el("button", { type: "button", class: "boton boton-peligro boton-ancho", text: "Borrar mis reportes y retirarme", onclick: retirarme })),
        tema("encuesta", "¿Cómo te fue con la app?", "caja-encuesta",
          el("p", { class: "paso-ayuda", text: "Son 5 preguntas rápidas (1 = nada de acuerdo, 5 = muy de acuerdo)." }),
          el("div", { class: "escala" }, ...preguntas, comentario, enviar))),
      filaDeVersion(),
      el("p", { class: "paso-ayuda nota pie-ayuda", text: "Urbánica, desarrollada en la Universidad Técnica Particular de Loja" })].filter(Boolean));
  }

  // Sin cuentas ni correo: el código solo vive en este celular. Para no perderlo (celular nuevo, datos borrados), se guarda un código
  // de recuperación aparte; pegarlo en otro celular devuelve la misma identidad y sus reportes.
  function recuperacion() {
    const campo = el("input", { type: "text", placeholder: "Pega aquí un código de recuperación", autocomplete: "off", "aria-label": "Código de recuperación" });
    const copiar = el("button", { type: "button", class: "boton boton-secundario boton-ancho", text: "Copiar mi código de recuperación", onclick: async () => {
      const texto = ctx.codigo() + "." + ctx.token();
      try { await navigator.clipboard.writeText(texto); aviso("Copiado. Guárdalo en un lugar privado (no lo compartas)."); }
      catch (e) { window.prompt("Copia este código y guárdalo en un lugar privado:", texto); }
    } });
    const usar = el("button", { type: "button", class: "boton boton-secundario boton-ancho", text: "Recuperar mis reportes", onclick: async () => {
      const [codigo, token] = campo.value.trim().split(".");
      if (!/^p-[a-z0-9]{6,20}$/i.test(codigo || "") || !/^[0-9a-f]{32}$/.test(token || "")) { aviso("Ese código de recuperación no es válido.", "error"); return; }
      try {
        await pedir("/mis-reportes?participante_id=" + encodeURIComponent(codigo), { headers: { "x-token-participante": token } });
        ctx.restaurar(codigo, token);
        aviso("Listo: recuperaste tus reportes.");
        setTimeout(() => location.reload(), 600);
      } catch (e) { aviso("El servidor no reconoce ese código. Revisa que esté completo.", "error"); }
    } });
    return el("div", { class: "recuperacion" },
      el("p", { class: "paso-ayuda", text: "Como no hay cuentas, tus reportes van con un código que vive en tu celular. Llévalo contigo si cambias de equipo." }),
      el("h3", { text: "1. En el celular de antes, copia tu código" }), copiar,
      el("h3", { text: "2. En el celular nuevo, pégalo aquí" }), campo, usar);
  }

  async function retirarme() {
    if (!await confirmar({ titulo: "¿Borrar mis reportes y retirarme?", texto: "Se borran todos tus reportes, fotos y respuestas. No se puede deshacer.", boton: "Sí, borrar todo", peligro: true })) return;
    try {
      const r = await pedir("/mis-datos/" + encodeURIComponent(ctx.codigo()), { method: "DELETE", ...conLlave() });
      ctx.olvidarCodigo();
      aviso("Listo: se borraron " + r.reportes_borrados + (r.reportes_borrados === 1 ? " reporte" : " reportes") + ".");
      pintarAyuda();
    } catch (e) { aviso(e.message || "No se pudo borrar. Intenta de nuevo.", "error"); }
  }

  return { abrirPorNumero, cargarMisReportes, pintarAyuda };
}
