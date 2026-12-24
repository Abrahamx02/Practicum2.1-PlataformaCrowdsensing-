// Pantallas "Mis reportes" y "Ayuda" de la app del participante: ver como le fue a cada reporte, tips de GPS, privacidad,
// encuesta de experiencia y el derecho a retirarse (borra sus reportes sin pedirselo al equipo).
import { BASE, pedir } from "./api.js";
import { crearFondo } from "./geomapa.js";
import { $, aviso, confirmar, el, icono, selectorLetra, selectorTema } from "./interfaz.js";
import { ampliarMapa } from "./mapa-grande.js";
import { detectarCanal, detectarPlataforma, leerJson } from "./utilidades.js";
import { abrirVisor } from "./visor.js";

// numero de reporte como placa de calle (la misma marca que en el panel)
const placa = (id) => el("span", { class: "placa", text: "#" + id, "aria-label": "Reporte número " + id });

// Para la persona que reporta se muestra UN solo estado y con los mismos nombres que en el panel y en «Ciudad»: Recibido,
// En atención, Resuelto o No procede. (El detalle de calidad es para el equipo.)
const NOMBRES_ATENCION = { nuevo: "Recibido", en_atencion: "En atención", resuelto: "Resuelto", no_procede: "No procede" };
function estadoParaPersona(f) {
  if (f.repetido) return { clase: "p-recibido", texto: "Repetido" };          // ni bueno ni malo: ya estaba contado
  if (f.estado === "descartado") return { clase: "a-no_procede", texto: "No procede" };
  const atencion = f.atencion || "nuevo";
  // para quien reporta, "recibido" es neutro (el amarillo de "nuevo" es para el operador: le dice que falta atenderlo)
  return { clase: atencion === "nuevo" ? "p-recibido" : "a-" + atencion, texto: NOMBRES_ATENCION[atencion] || "Recibido" };
}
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

function fechaCompleta(iso) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("es-EC", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(/\./g, "");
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
  let filas = [];
  let pedidoLista = 0;
  // conservar: se está actualizando (el botón o el gesto): lo que ya se veía se queda hasta que llega lo nuevo
  async function cargarMisReportes(conservar = false) {
    const mio = ++pedidoLista;
    const raiz = $("vista-mis"), lista = el("div", { class: "lista", id: "mis-lista" });
    const actualizar = el("button", { type: "button", class: "boton-icono", "aria-label": "Actualizar", title: "Actualizar", onclick: () => cargarMisReportes(true) }, icono("refrescar"));
    const cabecera = el("div", { class: "encabezado-vista" }, el("h2", { text: "Mis reportes" }), actualizar);
    // las primeras veces, en la app, se cuenta el atajo; quien ya lo usó no lo vuelve a leer
    const pista = ctx.conGestos() && !leerJson("mcs.sabe-actualizar", false) ? el("p", { class: "paso-ayuda nota pista-gesto", text: "Desliza hacia abajo para actualizar." }) : null;
    const poner = () => raiz.replaceChildren(...[cabecera, filas.length ? pista : null, lista].filter(Boolean));
    const sinReportes = () => lista.append(el("div", { class: "vacio-grande" }, icono("lista"), el("strong", { text: "Aún no tienes reportes en este celular" }), el("span", { text: "Cuando envíes uno, aquí ves cómo va." }),
      el("button", { type: "button", class: "boton boton-primario", text: "Reportar un problema", onclick: () => ctx.irA("reportar") })));
    if (conservar && raiz.querySelector(".encabezado-vista .boton-icono")) raiz.querySelector(".encabezado-vista .boton-icono").classList.add("girando");
    else raiz.replaceChildren(cabecera, el("div", { class: "lista" }, ...[1, 2].map(() => el("div", { class: "esqueleto" }))));
    const pendientes = ctx.pendientes();
    if (pendientes) lista.append(el("div", { class: "alerta aviso" }, icono("reloj"), el("p", { text: pendientes + (pendientes === 1 ? " reporte espera" : " reportes esperan") + " internet para enviarse. Se mandan solos." })));
    try {
      filas = await pedir("/mis-reportes?participante_id=" + encodeURIComponent(ctx.codigo()), conLlave());
      if (mio !== pedidoLista) return;                       // se volvió a pedir la lista: esta respuesta ya no va
      poner();
      if (!filas.length) { sinReportes(); return; }
      for (const f of filas) {
        const c = ctx.config().categorias.find((x) => x.id === f.categoria);
        const resumen = f.descripcion ? "«" + f.descripcion + "»" : hace(f.recibido_en) + (f.fotos ? ", " + f.fotos + (f.fotos === 1 ? " foto" : " fotos") : "");
        lista.append(el("button", { type: "button", class: "fila-reporte abrible", "aria-haspopup": "dialog", onclick: () => abrirReporte(f) },
          el("span", { class: "ico-cat c-" + f.categoria }, icono(f.categoria)),
          el("span", { class: "fila-texto" }, el("strong", {}, c ? c.nombre : f.categoria, placa(f.id)), relacion(f) ? el("small", { class: "confirmado", text: relacion(f) }) : null, el("small", { text: resumen })),
          (() => { const e = estadoParaPersona(f); return el("span", { class: "pildora " + e.clase }, el("i"), e.texto); })()));
      }
    } catch (e) {
      if (mio !== pedidoLista) return;
      poner();
      if (e.estado === 403) { sinReportes(); return; }      // el servidor todavía no conoce este código: aún no se ha enviado nada desde aquí
      lista.append(el("div", { class: "alerta error" }, icono("alerta"), el("p", { text: "No pudimos cargar tus reportes ahora. Revisa tu internet." })),
        el("button", { type: "button", class: "boton boton-secundario", text: "Volver a intentar", onclick: () => cargarMisReportes() }));
    }
  }

  // ---------- detalle de un reporte propio: lo que envio y en que va ----------
  const fotosCargadas = new Map();     // id de foto -> URL local (se piden una sola vez por sesion)
  async function urlDeFoto(id) {
    if (fotosCargadas.has(id)) return fotosCargadas.get(id);
    const r = await fetch(BASE + "/mis-reportes/fotos/" + id + "?participante_id=" + encodeURIComponent(ctx.codigo()), conLlave());
    if (!r.ok) throw new Error("foto " + r.status);
    const url = URL.createObjectURL(await r.blob());
    fotosCargadas.set(id, url);
    return url;
  }

  // la foto que dejo el Municipio al resolverlo (si la dejo)
  function fotoDeSolucion(f) {
    const caja = el("figure", { class: "foto-resuelta", text: "Cargando la foto…" });
    fetch(BASE + "/mis-reportes/" + f.id + "/foto-solucion?participante_id=" + encodeURIComponent(ctx.codigo()), conLlave())
      .then((r) => { if (!r.ok) throw new Error("foto " + r.status); return r.blob(); })
      .then((b) => { const url = URL.createObjectURL(b); const img = el("img", { src: url, alt: "Foto del arreglo que dejó el Municipio" });
        img.onload = () => URL.revokeObjectURL(url); caja.replaceChildren(img, el("figcaption", { text: "Así quedó" })); })
      .catch(() => { caja.textContent = "No se pudo ver la foto del arreglo."; });
    return caja;
  }

  function lineaDeTiempo(f) {
    const pasos = [];
    pasos.push({ hecho: true, titulo: "Recibido", detalle: fechaCompleta(f.recibido_en) });
    if (f.repetido) {
      pasos.push({ hecho: true, titulo: "Repetido", detalle: textoDeRepetido(f) });
      return pasos;
    }
    if (f.estado === "descartado") {
      pasos.push({ hecho: true, titulo: "No procede", detalle: "" });
      return pasos;
    }
    const a = f.atencion || "nuevo";
    const cuando = f.atencion_actualizada_en ? fechaCompleta(f.atencion_actualizada_en) : "";
    pasos.push({ hecho: a !== "nuevo", titulo: "En atención", detalle: a === "en_atencion" ? "El Municipio lo está atendiendo. " + cuando : "" });
    if (a === "no_procede") pasos.push({ hecho: true, titulo: "No procede", detalle: cuando });
    else pasos.push({ hecho: a === "resuelto", titulo: "Resuelto", detalle: a === "resuelto" ? cuando : "", foto: a === "resuelto" && f.foto_solucion });
    return pasos;
  }

  function abrirReporte(f) {
    const c = ctx.config().categorias.find((x) => x.id === f.categoria);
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
    hoja.replaceChildren(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }),
      el("div", { class: "hoja-cabecera" },
        el("span", { class: "ico-cat c-" + f.categoria }, icono(f.categoria)),
        el("div", {}, el("strong", { id: "titulo-mi-reporte", text: c ? c.nombre : f.categoria }), placa(f.id)),
        el("span", { class: "pildora " + e.clase }, el("i"), e.texto)),
      el("div", { class: "hoja-cuerpo" },
        el("h3", { text: "Cómo va" }),
        el("ol", { class: "linea-tiempo" }, ...lineaDeTiempo(f).map((p) => el("li", { class: p.hecho ? "hecho" : "" },
          el("div", {}, el("strong", { text: p.titulo }), p.detalle ? el("small", { text: p.detalle }) : null, p.foto ? fotoDeSolucion(f) : null)))),
        f.confirma && !f.repetido && f.estado !== "descartado" ? el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "Sumaste tu apoyo al reporte #" + f.problema + "." +
          (f.otras_personas ? " Ya lo apoyan " + (f.otras_personas + 1) + " personas." : "") })) : null,
        f.otras_personas > 0 && !f.confirma ? el("div", { class: "alerta ok" }, icono("check"), el("p", { text: (f.otras_personas === 1 ? "Otra persona también lo reportó." : "Otras " + f.otras_personas + " personas también lo reportaron.") + " Eso ayuda a que se atienda antes." })) : null,
        consejos(f).length ? el("div", { class: "alerta" }, icono("info"), el("p", { text: consejos(f).join(" ") })) : null,
        el("h3", { text: "Lo que reportaste" }),
        f.descripcion ? el("p", { class: "mi-texto", text: f.descripcion }) : el("p", { class: "paso-ayuda", text: "No escribiste una descripción." }),
        (f.fotos_ids || []).length ? fotos : null,
        f.direccion || f.referencia ? el("p", { class: "direccion-cerca" }, icono("pin"), el("span", { text: [f.direccion ? "Cerca de " + f.direccion : "", f.referencia ? "«" + f.referencia + "»" : ""].filter(Boolean).join(". ") })) : null,
        tieneLugar ? mapaFijo(ctx, f.lat, f.lon, f.precision_m, (c ? c.nombre : "Reporte") + " #" + f.id) : null,
        tieneLugar ? el("p", { class: "paso-ayuda nota", text: "Precisión del GPS: ±" + Math.round(f.precision_m) + " m" + (f.ajustada ? ", corregiste el punto a mano" : "") }) : null),
      el("div", { class: "hoja-acciones" }, f.repetido && f.problema_propio && filas.some((x) => x.id === f.problema)
        ? el("button", { type: "button", class: "boton boton-secundario boton-ancho", text: "Ver el #" + f.problema, onclick: () => { hoja.close(); abrirPorNumero(f.problema); } }) : null, el("button", { type: "button", class: "boton boton-primario", text: "Cerrar", onclick: () => hoja.close() }))));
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
        el("div", { class: "fila-ajuste" }, el("h2", {}, icono("letra"), "Tamaño de letra"), selectorLetra())),
      el("section", { class: "temas-ayuda" },
        tema("reportar", "Cómo se reporta", "ayuda-reportar",
          el("ol", { class: "pasos-ayuda" }, el("li", { text: "Elige qué problema ves. Si quieres, " + (fotos ? "agrega " + (fotos === 1 ? "una foto (tómala en el momento o elígela de tu galería)" : "hasta " + fotos + " fotos (tómalas en el momento o elígelas de tu galería)") + " o " : "") + "cuéntalo con tus palabras." }),
            el("li", { text: "La app busca tu ubicación sola. Si el pin no queda en el lugar, mueve el mapa con el dedo; con dos dedos lo acercas, y el botón de la esquina lo abre en grande." }),
            el("li", { text: "Revisa y envía. Si no hay internet, se guarda y se manda solo después." }),
            el("li", { text: "En «Mis reportes» ves si lo recibieron, si lo están atendiendo o si ya se resolvió. " + (ctx.conGestos() ? "Desliza hacia abajo para actualizar la lista." : "La flecha circular de arriba actualiza la lista.") }))),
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
          lista("Para qué: para que el personal autorizado del Municipio ubique y atienda cada problema, y para estadísticas de la ciudad que no identifican a nadie.",
            "Qué se guarda: tipo de problema, descripción, la referencia que escribas, ubicación y su precisión, la calle aproximada, fecha y hora, tipo de celular, cómo te movías (velocidad), si moviste el pin, cuánto tardaste en reportar, hasta 5 fotos (si las agregas) y un código al azar.",
            "Qué NO se guarda: tu nombre, correo, teléfono ni cédula. La ubicación solo se toma mientras haces un reporte, nunca en segundo plano ni con la app cerrada. Una cookie técnica recuerda tu código en este navegador; no hay cookies de publicidad.",
            "Quién lo ve: el personal autorizado del Municipio (para atender el problema) y el equipo técnico que mantiene la plataforma, cada uno con su propia cuenta. Nadie ve tu código. Pueden reportar personas de 18 años o más.",
            "Cuando quieras, con «Borrar mis reportes y retirarme» se borran tus reportes, fotos y respuestas."),
          el("p", { class: "paso-ayuda nota" }, "Tu código: ", el("span", { class: "codigo", text: ctx.codigo() })),
          el("button", { type: "button", class: "boton boton-peligro boton-ancho", text: "Borrar mis reportes y retirarme", onclick: retirarme })),
        tema("encuesta", "¿Cómo te fue con la app?", "caja-encuesta",
          el("p", { class: "paso-ayuda", text: "Son 5 preguntas rápidas (1 = nada de acuerdo, 5 = muy de acuerdo)." }),
          el("div", { class: "escala" }, ...preguntas, comentario, enviar))),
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
