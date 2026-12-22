// Pantallas "Mis reportes" y "Ayuda" de la app del participante: ver como le fue a cada reporte, tips de GPS, privacidad,
// encuesta de experiencia y el derecho a retirarse (borra sus reportes sin pedirselo al equipo).
import { BASE, pedir } from "./api.js";
import { dibujarMosaicos, limpiarMosaicos } from "./geomapa.js";
import { $, aviso, confirmar, el, icono, selectorTema } from "./interfaz.js";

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

// Mapa quieto con el punto del reporte (sin arrastrar: solo para recordar donde fue)
function mapaFijo(lat, lon, precision) {
  const caja = el("div", { class: "mapa-fijo", role: "img", "aria-label": "Lugar del reporte en el mapa" });
  const capa = el("div", { class: "mini-mosaicos" }), mosaicos = new Map();
  caja.append(capa, el("div", { class: "mini-pin" }, icono("pin")), el("span", { class: "mini-atribucion", text: "© OpenStreetMap, © CARTO" }));
  requestAnimationFrame(() => {
    const vista = { z: precision > 60 ? 16 : 17, lat, lon, w: caja.clientWidth || 320, h: caja.clientHeight || 170 };
    limpiarMosaicos(mosaicos);
    dibujarMosaicos(capa, mosaicos, vista);
  });
  return caja;
}

// ctx: { config(), codigo(), pendientes(), olvidarCodigo(), irA(vista) }
export function iniciarParticipante(ctx) {
  const cabecera = () => ({ headers: { "x-token-participante": ctx.token() } });

  // ---------- Mis reportes ----------
  let filas = [];
  let pedidoLista = 0;
  async function cargarMisReportes() {
    const mio = ++pedidoLista;
    const raiz = $("vista-mis");
    raiz.replaceChildren(el("div", { class: "encabezado-vista" }, el("h2", { text: "Mis reportes" }),
      el("button", { type: "button", class: "boton-icono", "aria-label": "Actualizar", onclick: cargarMisReportes }, icono("refrescar"))), el("div", { class: "lista", id: "mis-lista" }));
    const lista = $("mis-lista");
    const pendientes = ctx.pendientes();
    if (pendientes) lista.append(el("div", { class: "alerta aviso" }, icono("reloj"), el("p", { text: pendientes + (pendientes === 1 ? " reporte espera" : " reportes esperan") + " internet para enviarse. Se mandan solos." })));
    try {
      filas = await pedir("/mis-reportes?participante_id=" + encodeURIComponent(ctx.codigo()), cabecera());
      if (mio !== pedidoLista) return;                       // se volvió a pedir la lista: esta respuesta ya no va
      if (!filas.length) {
        lista.append(el("div", { class: "vacio-grande" }, icono("lista"), el("strong", { text: "Aún no tienes reportes" }), el("span", { text: "Cuando envíes uno, aquí ves cómo le fue." }),
          el("button", { type: "button", class: "boton boton-primario", text: "Hacer mi primer reporte", onclick: () => ctx.irA("reportar") })));
        return;
      }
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
      const sinLlave = e.estado === 403;      // codigo de antes de la llave secreta: se activa con el siguiente reporte
      lista.append(el("div", { class: "alerta " + (sinLlave ? "aviso" : "error") }, icono("alerta"), el("p", { text: sinLlave
        ? "Aún no hay reportes protegidos en este celular. Envía uno nuevo y aquí verás cómo le va."
        : "No pudimos cargar tus reportes ahora. Revisa tu internet." })));
    }
  }

  // ---------- detalle de un reporte propio: lo que envio y en que va ----------
  const fotosCargadas = new Map();     // id de foto -> URL local (se piden una sola vez por sesion)
  async function urlDeFoto(id) {
    if (fotosCargadas.has(id)) return fotosCargadas.get(id);
    const r = await fetch(BASE + "/mis-reportes/fotos/" + id + "?participante_id=" + encodeURIComponent(ctx.codigo()), cabecera());
    if (!r.ok) throw new Error("foto " + r.status);
    const url = URL.createObjectURL(await r.blob());
    fotosCargadas.set(id, url);
    return url;
  }

  // la foto que dejo el Municipio al resolverlo (si la dejo)
  function fotoDeSolucion(f) {
    const caja = el("figure", { class: "foto-resuelta", text: "Cargando la foto…" });
    fetch(BASE + "/mis-reportes/" + f.id + "/foto-solucion?participante_id=" + encodeURIComponent(ctx.codigo()), cabecera())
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
    const fotos = el("div", { class: "mis-fotos" }, ...(f.fotos_ids || []).map((id, i) => {
      const caja = el("div", { class: "mini", text: "Cargando…" });
      urlDeFoto(id).then((url) => caja.replaceChildren(el("img", { src: url, alt: "Foto " + (i + 1) + " de tu reporte" })))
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
        el("h3", { text: "Lo que reportaste" }),
        f.descripcion ? el("p", { class: "mi-texto", text: f.descripcion }) : el("p", { class: "paso-ayuda", text: "No escribiste una descripción." }),
        (f.fotos_ids || []).length ? fotos : null,
        f.direccion || f.referencia ? el("p", { class: "direccion-cerca" }, icono("pin"), el("span", { text: [f.direccion ? "Cerca de " + f.direccion : "", f.referencia ? "«" + f.referencia + "»" : ""].filter(Boolean).join(". ") })) : null,
        tieneLugar ? mapaFijo(f.lat, f.lon, f.precision_m) : null,
        tieneLugar ? el("p", { class: "paso-ayuda nota", text: "Precisión del GPS: ±" + Math.round(f.precision_m) + " m" + (f.ajustada ? ", corregiste el punto a mano" : "") }) : null,
        el("h3", { text: "Cómo va" }),
        el("ol", { class: "linea-tiempo" }, ...lineaDeTiempo(f).map((p) => el("li", { class: p.hecho ? "hecho" : "" },
          el("div", {}, el("strong", { text: p.titulo }), p.detalle ? el("small", { text: p.detalle }) : null, p.foto ? fotoDeSolucion(f) : null)))),
        f.confirma && !f.repetido && f.estado !== "descartado" ? el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "Sumaste tu apoyo al reporte #" + f.problema + "." +
          (f.otras_personas ? " Ya lo apoyan " + (f.otras_personas + 1) + " personas." : "") })) : null,
        f.otras_personas > 0 && !f.confirma ? el("div", { class: "alerta ok" }, icono("check"), el("p", { text: (f.otras_personas === 1 ? "Otra persona también lo reportó." : "Otras " + f.otras_personas + " personas también lo reportaron.") + " Eso ayuda a que se atienda antes." })) : null,
        consejos(f).length ? el("div", { class: "alerta" }, icono("info"), el("p", { text: consejos(f).join(" ") })) : null),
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
        $("caja-encuesta").replaceChildren(el("div", { class: "alerta ok" }, icono("check"), el("p", { text: "¡Gracias! Tus respuestas ayudan a mejorar la app." })));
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
    $("vista-ayuda").replaceChildren(
      el("div", { class: "encabezado-vista" }, el("h2", { text: "Ayuda" })),
      ...(telefono || m.contacto ? [el("section", { class: "tarjeta" },
        telefono ? el("p", {}, "¿Hay peligro ahora mismo (cables caídos, un accidente)? No esperes al reporte: llama al ", el("a", { href: "tel:" + telefono, text: m.telefono_emergencias }), ".") : null,
        m.contacto ? el("p", { class: "paso-ayuda", text: "Contacto del Municipio: " + m.contacto }) : null)] : []),
      el("section", { class: "tarjeta" }, el("h2", { text: "Cómo se reporta" }),
        el("ol", { class: "pasos-ayuda" }, el("li", { text: "Elige qué problema ves. Si quieres, " + (fotos ? "agrega " + (fotos === 1 ? "una foto (tómala en el momento o elígela de tu galería)" : "hasta " + fotos + " fotos (tómalas en el momento o elígelas de tu galería)") + " o " : "") + "cuéntalo con tus palabras." }),
          el("li", { text: "La app busca tu ubicación sola desde que eliges el problema (el permiso se pide una vez, al empezar). Cuando el círculo se pone verde puedes seguir; si el pin no queda justo, mueve el mapa." }),
          el("li", { text: "Revisa y envía. Si no hay internet, se guarda y se manda solo después." }),
          el("li", { text: "En «Mis reportes» ves si lo recibieron, si lo están atendiendo o si ya se resolvió. Toca uno para ver lo que enviaste: tu texto, tus fotos y el lugar en el mapa." }))),
      el("section", { class: "tarjeta" }, el("h2", { text: "Para que tu ubicación sea más exacta" }),
        el("ul", { class: "consejos" }, el("li", { text: "Sal a un lugar abierto: entre edificios y techos el GPS se confunde." }),
          el("li", { text: "Activa la ubicación «precisa» del celular y el GPS (no solo el Wi-Fi)." }),
          el("li", { text: "Espera unos 10 a 20 segundos sin moverte hasta que el círculo se ponga verde." }),
          el("li", { text: "Desactiva el ahorro de batería: reduce la precisión." }),
          el("li", { text: "Deja la hora del celular en automático." }))),
      el("section", { class: "tarjeta" }, el("h2", { text: "Apariencia" }), el("p", { class: "paso-ayuda", text: "Elige cómo se ve la app." }), selectorTema()),
      el("section", { class: "tarjeta" }, el("h2", { text: "Instalar en tu celular" }),
        el("p", { class: "paso-ayuda", text: "iPhone: toca Compartir y luego «Agregar a pantalla de inicio». Android: menú ⋮ y «Instalar app», o instala la app de Android. Así abre como una app y también guarda tus reportes sin internet." })),
      el("section", { class: "tarjeta", id: "caja-privacidad" }, el("h2", { text: "Tu privacidad" }),
        el("ul", { class: "consejos" },
          el("li", { text: "Para qué: para que el personal autorizado del Municipio ubique y atienda cada problema, y para estadísticas de la ciudad que no identifican a nadie." }),
          el("li", { text: "Qué se guarda: tipo de problema, descripción, la referencia que escribas, ubicación y su precisión, la calle aproximada, fecha y hora, tipo de celular, cómo te movías (velocidad), si moviste el pin, cuánto tardaste en reportar, hasta 5 fotos (si las agregas) y un código al azar." }),
          el("li", { text: "Qué NO se guarda: tu nombre, correo, teléfono ni cédula. La ubicación solo se toma mientras haces un reporte, nunca en segundo plano ni con la app cerrada. Una cookie técnica recuerda tu código en este navegador; no hay cookies de publicidad." }),
          el("li", { text: "Quién lo ve: el personal autorizado del Municipio (para atender el problema) y el equipo técnico que mantiene la plataforma, cada uno con su propia cuenta. Nadie ve tu código. Pueden reportar personas de 18 años o más." }),
          el("li", { text: "Cuando quieras, con «Borrar mis reportes y retirarme» se borran tus reportes, fotos y respuestas." })),
        el("p", { class: "paso-ayuda nota" }, "Tu código: ", el("span", { class: "codigo", text: ctx.codigo() })),
        recuperacion(),
        el("button", { type: "button", class: "boton boton-peligro boton-ancho", style: "margin-top:12px", text: "Borrar mis reportes y retirarme", onclick: retirarme })),
      el("section", { class: "tarjeta", id: "caja-encuesta" }, el("h2", { text: "¿Cómo te fue con la app?" }),
        el("p", { class: "paso-ayuda", text: "Son 5 preguntas rápidas (1 = nada de acuerdo, 5 = muy de acuerdo)." }),
        el("div", { class: "escala" }, ...preguntas, comentario, enviar)),
      el("p", { class: "paso-ayuda nota", style: "text-align:center", text: "Urbánica, desarrollada en la Universidad Técnica Particular de Loja" }));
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
    const usar = el("button", { type: "button", class: "boton boton-texto", text: "Recuperar mi identidad", onclick: async () => {
      const [codigo, token] = campo.value.trim().split(".");
      if (!/^p-[a-z0-9]{6,20}$/i.test(codigo || "") || !/^[0-9a-f]{32}$/.test(token || "")) { aviso("Ese código de recuperación no es válido.", "error"); return; }
      try {
        await pedir("/mis-reportes?participante_id=" + encodeURIComponent(codigo), { headers: { "x-token-participante": token } });
        ctx.restaurar(codigo, token);
        aviso("Listo: recuperaste tu identidad.");
        setTimeout(() => location.reload(), 600);
      } catch (e) { aviso("El servidor no reconoce ese código. Revisa que esté completo.", "error"); }
    } });
    return el("div", { class: "recuperacion" },
      el("p", { class: "paso-ayuda nota", text: "Tu código no cambia mientras uses este celular, y si el navegador borra sus datos la app lo recupera sola. Si cambias de celular, pega aquí tu código de recuperación para volver a ser la misma persona." }),
      copiar, campo, usar);
  }

  async function retirarme() {
    if (!await confirmar({ titulo: "¿Borrar mis reportes y retirarme?", texto: "Se borran todos tus reportes, fotos y respuestas. No se puede deshacer.", boton: "Sí, borrar todo", peligro: true })) return;
    try {
      const r = await pedir("/mis-datos/" + encodeURIComponent(ctx.codigo()), { method: "DELETE", ...cabecera() });
      ctx.olvidarCodigo();
      aviso("Listo: se borraron " + r.reportes_borrados + (r.reportes_borrados === 1 ? " reporte" : " reportes") + ".");
      pintarAyuda();
    } catch (e) { aviso(e.message || "No se pudo borrar. Intenta de nuevo.", "error"); }
  }

  return { abrirPorNumero, cargarMisReportes, pintarAyuda };
}
