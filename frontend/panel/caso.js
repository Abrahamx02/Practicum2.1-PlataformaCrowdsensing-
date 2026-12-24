// El detalle de un problema para el operador: la foto manda, un solo botón fuerte con el paso que sigue (asignar, confirmar o
// reabrir) y lo que se usa poco, guardado en «Más opciones». Es una pantalla, no una ventana: con «atrás» se vuelve a la lista
// donde estaba.
import { crearFondo } from "../js/geomapa.js";
import { reducirFoto } from "../js/foto.js";
import { antesYAhora, diaDicho, partirDireccion } from "../js/seguimiento.js";
import { abrirVisor } from "../js/visor.js";
import { abrirRuta } from "./ruta.js";
import { api, enviarJson, estado, olvidarFoto, urlDeFoto, urlDeFotoSolucion } from "./datos.js";
import { cambiar, listo, oyentes, paraCuando } from "./acciones.js";
import { abrirAsignar, formularioAsignar } from "./asignar.js";
import { avisosDe, reglas, titulo, vecinos } from "./mesa.js";
import { NOMBRE_ATENCION, NOMBRE_PRIORIDAD, aviso, avisoAlIr, conCarga, confirmar, cuantos, el, fechaLarga, icono, nombreCategoria, placa } from "./ui.js";

const ancha = matchMedia("(min-width: 900px)");
const puede = (permiso) => estado.perfil && estado.perfil.permisos.includes(permiso);
const areaDe = (categoria) => ((estado.config.categorias || []).find((x) => x.id === categoria) || {}).atiende || "";

// volver(): a la lista     abrir(id): otro problema     lugarDe(id): su posición en la lista     filtrar(cambios)     alMapa
export function crearCaso({ volver, abrir, lugarDe, filtrar }) {
  const elemento = el("div", { class: "caso-pagina" });
  // al bajar, los botones de arriba quedan sobre una franja: nunca encima del texto
  elemento.addEventListener("scroll", (e) => { if (e.target.classList.contains("caso-dentro")) e.target.classList.toggle("bajando", e.target.scrollTop > 60); }, true);
  let r = null, pedido = 0, activo = false, asignando = false;

  async function mostrar(id) {
    activo = true;
    const mio = ++pedido;
    if (!r || r.id !== id) { r = null; asignando = false; elemento.scrollTop = 0; elemento.replaceChildren(el("div", { class: "caso-dentro" }, barra(id), el("div", { class: "caso-rejilla" }, el("div", { class: "esqueleto caso-foto-grande" }), el("div", { class: "caso-columna" }, el("div", { class: "esqueleto" }), el("div", { class: "esqueleto" }))))); }
    try {
      const nuevo = await api("/reportes/" + id);
      if (mio !== pedido || !activo) return;
      // el seguimiento es del problema: desde una confirmación se pasa al reporte principal
      if (nuevo.principal_id) { abrir(nuevo.principal_id, true); return; }
      r = nuevo;
      pintar();
    } catch (e) {
      if (mio !== pedido) return;
      elemento.replaceChildren(el("div", { class: "caso-dentro" }, barra(id), el("div", { class: "vacio-grande" }, icono("alerta"), el("strong", { text: e.estado === 404 ? "Ese reporte ya no existe" : "No se pudo cargar" }), el("span", { text: e.estado === 404 ? "" : e.message }),
        el("button", { type: "button", class: "boton boton-secundario", text: e.estado === 404 ? "Volver a la Bandeja" : "Volver a intentar", onclick: () => (e.estado === 404 ? volver() : mostrar(id)) }))));
    }
  }

  function barra(id) {
    const l = lugarDe(id);
    const paso = (texto, dibujo, otro) => el("button", { type: "button", class: "boton-mapa", "aria-label": texto, title: texto, disabled: !otro, onclick: () => abrir(otro, true) }, icono(dibujo));
    return el("div", { class: "caso-barra" }, el("button", { type: "button", class: "caso-volver", onclick: volver }, icono("atras"), el("span", { text: "Bandeja" })),
      l && l.total > 1 ? el("div", { class: "caso-pasar" }, el("span", { text: l.i + 1 + " de " + l.total }), paso("Problema anterior", "atras", l.antes), paso("Problema siguiente", "siguiente", l.despues)) : null);
  }

  // ---------- la foto ----------
  function fotos() {
    const cierre = r.foto_solucion && (r.estado_atencion === "resuelto" || (r.asignacion && r.asignacion.estado === "terminada"));
    const grande = el("div", { class: "caso-foto-grande" }), mini = el("div", { class: "caso-mini" }), lista = r.fotos || [];
    const vistas = lista.map((f, i) => ({ url: null, texto: "Foto " + (i + 1) }));
    if (!puede("ver_fotos") || (!lista.length && !cierre)) {
      grande.classList.add("sin-foto");
      grande.append(icono(r.categoria), el("span", { text: lista.length ? "Tu cuenta no ve las fotos" : "Sin foto" }));
      return [grande];
    }
    const ver = (i) => {
      mini.querySelectorAll("button").forEach((b, k) => b.setAttribute("aria-pressed", String(k === i)));
      grande.classList.add("cargando-foto");
      urlDeFoto(lista[i].id).then((u) => {
        vistas[i].url = u;
        grande.classList.remove("cargando-foto");
        grande.replaceChildren(el("button", { type: "button", class: "caso-ver-foto", "aria-label": "Ver la foto en grande", onclick: () => { const l = vistas.filter((v) => v.url); abrirVisor(l, l.indexOf(vistas[i])); } }, el("img", { src: u, alt: "Foto " + (i + 1) + " del problema" })),
          el("span", { class: "boton-mapa caso-ampliar", "aria-hidden": "true" }, icono("ampliar")));
      }).catch(() => { grande.classList.remove("cargando-foto"); grande.replaceChildren(el("span", { class: "paso-ayuda", text: "No se pudo abrir la foto" })); });
    };
    if (cierre) {
      grande.classList.add("cargando-foto");
      Promise.all([lista.length ? urlDeFoto(lista[0].id) : null, urlDeFotoSolucion(r.id)]).then(([antes, ahora]) => {
        grande.classList.remove("cargando-foto");
        const par = [antes ? { url: antes, texto: "Antes" } : null, { url: ahora, texto: "Ahora" }].filter(Boolean);
        grande.replaceChildren(antes ? antesYAhora(antes, ahora, { alAbrir: () => abrirVisor(par, 1) }) : el("button", { type: "button", class: "caso-ver-foto", "aria-label": "Ver en grande cómo quedó", onclick: () => abrirVisor(par, 0) }, el("img", { src: ahora, alt: "Cómo quedó" })));
      }).catch(() => { grande.classList.remove("cargando-foto"); grande.replaceChildren(el("span", { class: "paso-ayuda", text: "No se pudo abrir la foto" })); });
      return [grande];
    }
    if (lista.length > 1) {
      mini.append(...lista.map((f, i) => { const b = el("button", { type: "button", "aria-label": "Ver la foto " + (i + 1), "aria-pressed": "false", onclick: () => ver(i) }); urlDeFoto(f.id).then((u) => { vistas[i].url = u; b.append(el("img", { src: u, alt: "" })); }).catch(() => {}); return b; }));
    }
    ver(0);
    return [grande, lista.length > 1 ? mini : null];
  }

  // ---------- el paso que sigue ----------
  const enVentana = (id, actual) => { if (ancha.matches) { asignando = true; pintar(); elemento.scrollTo({ top: 0, behavior: "smooth" }); } else abrirAsignar({ ids: [id], actual }); };
  function boton(texto, dibujo, accion, clase = "boton-primario") {
    const b = el("button", { type: "button", class: "boton " + clase, onclick: () => { const t = accion(); if (t && t.then) conCarga(b, () => t); } }, dibujo ? icono(dibujo) : null, texto);
    return b;
  }
  function siguiente() {
    const a = r.asignacion, e = r.estado_atencion;
    if (a && a.estado === "terminada") return [boton("Está bien, cerrar", "check", () => cambiar(r.id, { estado_atencion: "resuelto" }, "Cerrado. Quien lo reportó ya ve cómo quedó.")), boton("Falta algo", null, faltaAlgo, "boton-secundario")];
    if (e === "resuelto" || e === "no_procede") return [boton("Reabrir", "refrescar", () => cambiar(r.id, { estado_atencion: "nuevo" }, "Volvió a «Por atender»."), "boton-secundario")];
    if (e === "nuevo") return [reglas.cuadrillas ? boton("Asignar cuadrilla", "gente", () => enVentana(r.id, null)) : boton("Empezar a atender", "ruta", () => cambiar(r.id, { estado_atencion: "en_atencion" }, "Pasó a «En camino»."))];
    return [boton("Ya está arreglado", "check", cerrarConFoto)];
  }
  const llegar = () => boton("Cómo llegar", "ruta", () => { abrirRuta(r); }, "boton-secundario");

  // ---------- ventanas cortas: qué falta, cómo quedó, por qué no procede ----------
  function pedirTexto({ titulo: t, ayuda, marcador, texto, obligatorio = false, conFoto = false, alEnviar }) {
    let foto = null;
    const nota = el("textarea", { rows: "3", maxlength: "280", placeholder: marcador, "aria-label": t, oninput: revisar });
    const enviar = el("button", { type: "submit", class: "boton boton-primario", text: texto });
    const vista = el("img", { class: "foto-solucion-vista", alt: "Cómo quedó", hidden: true });
    const archivo = el("input", { type: "file", accept: "image/*", class: "solo-lector", id: "foto-de-cierre", onchange: async () => {
      const f = archivo.files && archivo.files[0];
      if (!f) return;
      try { foto = await reducirFoto(f, estado.config.captura.foto_max_lado_px, estado.config.captura.foto_calidad); vista.src = foto.urlVistaPrevia; vista.hidden = false; etiqueta.lastChild.textContent = "Cambiar la foto"; revisar(); }
      catch (e) { aviso("No se pudo usar esa imagen. Prueba con otra.", "error"); }
    } });
    const etiqueta = el("label", { class: "boton boton-secundario", for: "foto-de-cierre" }, icono("camara"), el("span", { text: "Foto de cómo quedó" }));
    function revisar() { enviar.disabled = obligatorio && !nota.value.trim() && !foto; }
    const ventana = el("dialog", { class: "hoja", "aria-label": t });
    ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: t })),
      el("form", { class: "hoja-cuerpo", onsubmit: (e) => { e.preventDefault(); conCarga(enviar, async () => { if (await alEnviar(nota.value.trim(), foto)) ventana.close(); }).then(revisar); } },
        ayuda ? el("p", { class: "paso-ayuda", text: ayuda }) : null, conFoto ? el("div", { class: "foto-solucion" }, archivo, etiqueta, vista) : null, nota,
        el("div", { class: "asignar-botones" }, enviar, el("button", { type: "button", class: "boton boton-secundario", text: "Cancelar", onclick: () => ventana.close() })))));
    ventana.addEventListener("close", () => { if (foto) URL.revokeObjectURL(foto.urlVistaPrevia); ventana.remove(); }, { once: true });
    document.body.append(ventana);
    revisar();
    ventana.showModal();
  }
  const exige = () => reglas.nota_al_cerrar === "exigir";
  function faltaAlgo() {
    pedirTexto({ titulo: "¿Qué falta?", ayuda: "Le vuelve a " + r.asignacion.encargado + " con lo que escribas.", marcador: "Ej.: falta sellar el borde", texto: "Devolver", obligatorio: true, alEnviar: async (nota) => {
      try { await enviarJson("/incidencias/" + r.id + "/falta-algo", "POST", { nota }); listo("Volvió a " + r.asignacion.encargado + ".", [r.id]); return true; } catch (e) { aviso(e.message, "error"); return false; }
    } });
  }
  function cerrarConFoto() {
    pedirTexto({ titulo: "¿Cómo quedó?", ayuda: "Quien lo reportó verá la foto. Sin caras ni placas de carros.", marcador: "Qué se hizo (opcional)", texto: "Cerrar como arreglado", conFoto: puede("ver_fotos"), obligatorio: exige(), alEnviar: async (nota, foto) => {
      const cuerpo = { estado_atencion: "resuelto", nota };
      if (foto) cuerpo.foto_solucion_base64 = foto.base64;
      return Boolean(await cambiar(r.id, cuerpo, "Cerrado como arreglado."));
    } });
  }
  function noProcede() {
    pedirTexto({ titulo: "¿Por qué no procede?", marcador: "Ej.: es un terreno privado", texto: "Cerrar", obligatorio: exige(), alEnviar: async (nota) => Boolean(await cambiar(r.id, { estado_atencion: "no_procede", nota }, "Cerrado: no procede.")) });
  }

  function masOpciones() {
    const ventana = el("dialog", { class: "hoja", "aria-label": "Más opciones" }), abierto = ["nuevo", "en_atencion"].includes(r.estado_atencion);
    const cerrar = (f) => () => { ventana.close(); f(); };
    const opcion = (dibujo, t, d, f) => el("button", { type: "button", class: "opcion-menu", onclick: cerrar(f) }, icono(dibujo), el("span", {}, t, d ? el("small", { text: d }) : null));
    const coordenadas = r.lat.toFixed(5) + ", " + r.lon.toFixed(5), calle = partirDireccion(r.direccion)[0].split(" y ")[0].replace(/ \d[\d-]*$/, "");
    const prioridad = el("div", { class: "segmentos segmentos-ancho", role: "group", "aria-label": "Prioridad" }, ...Object.entries(NOMBRE_PRIORIDAD).map(([k, t]) =>
      el("button", { type: "button", "aria-pressed": String(k === r.prioridad), text: t, onclick: cerrar(() => { if (k !== r.prioridad) cambiar(r.id, { prioridad: k }, "Prioridad " + t.toLowerCase() + "."); }) })));
    ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: "Más opciones" })),
      el("div", { class: "hoja-cuerpo menu-caso" },
        abierto ? el("div", { class: "asignar-campo" }, el("span", { text: "Prioridad" }), prioridad) : null,
        r.estado_atencion === "nuevo" ? opcion("check", "Ya está arreglado", "Si te avisaron por otro lado", cerrarConFoto) : null,
        r.asignacion ? opcion("gente", "Cambiar quién va", "Ahora va " + r.asignacion.encargado, () => enVentana(r.id, r.asignacion)) : null,
        r.estado_atencion === "en_atencion" ? opcion("bandeja", "Devolver a «Por atender»", "Nadie queda a cargo", () => cambiar(r.id, { estado_atencion: "nuevo" }, "Volvió a «Por atender».")) : null,
        abierto ? opcion("cerrar", "No procede", "No le toca al Municipio o no es un problema", noProcede) : null,
        opcion("documento", "Escribir una nota", "Queda en el historial", () => pedirTexto({ titulo: "Nota", marcador: "Lo que el equipo debe saber", texto: "Guardar", obligatorio: true, alEnviar: async (nota) => Boolean(await cambiar(r.id, { nota }, "Nota guardada.")) })),
        r.fotos && r.fotos.length && puede("moderar_fotos") ? opcion("escudo", "Quitar una foto", "Si se ven caras, placas u otros datos personales", quitarFoto) : null,
        opcion("copiar", "Copiar el lugar", coordenadas, async () => { try { await navigator.clipboard.writeText((r.direccion ? r.direccion + " " : "") + "(" + coordenadas + ")"); aviso("Copiado."); } catch (e) { aviso(coordenadas, "info"); } }),
        calle ? opcion("buscar", "Otros en " + calle, "", () => filtrar({ texto: calle })) : null)));
    ventana.addEventListener("close", () => ventana.remove(), { once: true });
    document.body.append(ventana);
    ventana.showModal();
  }
  function quitarFoto() {
    const lista = r.fotos, ventana = el("dialog", { class: "hoja", "aria-label": "Quitar una foto" });
    ventana.append(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }), el("div", { class: "hoja-cabecera" }, el("h2", { text: "¿Cuál se quita?" })), el("div", { class: "hoja-cuerpo" },
      el("p", { class: "paso-ayuda", text: "El reporte se queda, pero sin esa foto. No se puede deshacer." }),
      el("div", { class: "mis-fotos" }, ...lista.map((f, i) => { const b = el("button", { type: "button", class: "mini", "aria-label": "Quitar la foto " + (i + 1), onclick: async () => {
        if (!await confirmar({ titulo: "¿Quitar esta foto?", texto: "Se borra para todos y no se puede recuperar.", boton: "Quitar foto", peligro: true })) return;
        try { await api("/fotos/" + f.id, { method: "DELETE" }); olvidarFoto(f.id); ventana.close(); aviso("Foto quitada."); oyentes.forEach((o) => o([r.id])); } catch (e) { aviso(e.message, "error"); }
      } }); urlDeFoto(f.id).then((u) => b.append(el("img", { src: u, alt: "Foto " + (i + 1) }))).catch(() => { b.textContent = "Foto " + (i + 1); }); return b; })))));
    ventana.addEventListener("close", () => ventana.remove(), { once: true });
    document.body.append(ventana);
    ventana.showModal();
  }

  // ---------- pintar ----------
  function miniMapa() {
    const capa = el("div", { class: "capa-mosaicos" });
    const caja = el("button", { type: "button", class: "mapa-fijo", "aria-label": "Ver el lugar en el mapa y cómo llegar", onclick: () => abrirRuta(r) }, capa,
      el("span", { class: "mini-pin", "aria-hidden": "true" }, el("span", { class: "gota" }), el("b")), el("span", { class: "atribucion", text: "© OpenStreetMap, © CARTO" }));
    requestAnimationFrame(() => { if (caja.clientWidth) crearFondo(capa).dibujar({ z: 17, lat: r.lat, lon: r.lon, w: caja.clientWidth, h: caja.clientHeight }); });
    return caja;
  }
  function espera() {
    const cerrado = r.estado_atencion === "resuelto" || r.estado_atencion === "no_procede", v = vecinos(r);
    if (cerrado) return el("div", { class: "caso-espera" }, el("span", {}, el("strong", { text: NOMBRE_ATENCION[r.estado_atencion] + " " + diaDicho(r.atencion_actualizada_en).toLowerCase() }), el("small", { text: r.estado_atencion === "resuelto" ? "Tardó " + (r.dias === 0 ? "menos de un día" : cuantos(r.dias, "día", "días")) : "" }),
      r.opiniones && (r.opiniones.bien || r.opiniones.igual) ? el("small", { text: [r.opiniones.bien ? cuantos(r.opiniones.bien, "vecino dice que quedó bien", "vecinos dicen que quedó bien") : "", r.opiniones.igual ? cuantos(r.opiniones.igual, "dice que sigue igual", "dicen que sigue igual") : ""].filter(Boolean).join(", ") }) : null));
    return el("div", { class: "caso-espera" + (r.vencido ? " tarde" : "") }, el("b", { text: r.dias === 0 ? "Hoy" : String(r.dias) }), el("span", {}, el("strong", { text: r.dias === 0 ? "llegó" : (r.dias === 1 ? "día" : "días") + " esperando" }), v ? el("small", { text: v + (r.confirmaciones === 1 ? " lo confirmó" : " lo confirmaron") }) : null,
      r.misma_conexion ? el("small", { class: "caso-duda", text: "Varios avisos llegaron desde una misma conexión. Conviene verificar antes de enviar a alguien." }) : null));
  }
  function asignada() {
    const a = r.asignacion;
    if (!a) return null;
    const hecha = a.estado === "terminada";
    return el("div", { class: "caso-asignada" }, icono(hecha ? "check" : "gente"), el("div", {}, el("strong", { text: hecha ? a.encargado + " terminó" : "Va " + a.encargado }), el("small", { text: hecha ? diaDicho(a.actualizada_en, true) : paraCuando(a.para)[0].toUpperCase() + paraCuando(a.para).slice(1) }),
      hecha ? (a.nota ? el("p", { text: "«" + a.nota + "»" }) : null) : a.indicacion ? el("p", { text: "«" + a.indicacion + "»" }) : null),
      hecha ? null : el("button", { type: "button", class: "boton-enlace", text: "Cambiar", onclick: () => enVentana(r.id, a) }));
  }
  function historial() {
    if (!r.historial || !r.historial.length) return null;
    return el("details", { class: "caso-plegable" }, el("summary", { text: "Lo que ha pasado" }), el("ol", { class: "historial" }, ...[...r.historial].reverse().map((h) =>
      el("li", {}, el("strong", { text: h.nota || NOMBRE_ATENCION[h.estado_nuevo] + ", prioridad " + h.prioridad }), el("small", { text: fechaLarga(h.cuando) + ", " + h.quien + (h.nota && h.estado_anterior !== h.estado_nuevo ? ", " + NOMBRE_ATENCION[h.estado_nuevo].toLowerCase() : "") })))));
  }
  function tecnicos() {
    return el("details", { class: "caso-plegable" }, el("summary", { text: "Datos del reporte" }), el("dl", { class: "datos" }, ...[
      ["Llegó", fechaLarga(r.recibido_en)], ["Coordenadas", r.lat.toFixed(5) + ", " + r.lon.toFixed(5)], ["Precisión", r.precision_m != null ? "±" + Math.round(r.precision_m) + " m" + (r.ubicacion_ajustada ? ", corregida a mano" : "") : "Lugar puesto a mano, sin GPS"],
      ["Le corresponde a", areaDe(r.categoria)], ["Plazo", cuantos(r.plazo, "día", "días")], ["Cerca", r.concentracion > 1 ? r.concentracion + " reportes abiertos a menos de " + r.concentracion_radio_m + " m" : ""], ["Se sumaron", (r.grupo || []).length ? r.grupo.map((g) => "#" + g.id).join(", ") : ""]]
      .filter(([, v]) => v).map(([t, v]) => el("div", { class: "dato" }, el("dt", { text: t }), el("dd", { text: v })))));
  }

  function pintar() {
    const [calle, resto] = partirDireccion(r.direccion), alIr = avisoAlIr(r);
    const sector = [resto, r.zona && calle && !resto.toLowerCase().includes(r.zona.toLowerCase()) ? (resto ? "parroquia " : "Parroquia ") + r.zona : ""].filter(Boolean).join(", ");
    const lugar = [r.referencia ? r.referencia[0].toUpperCase() + r.referencia.slice(1) : "", sector].filter(Boolean);
    const avisos = avisosDe(r).filter(([t]) => !t.startsWith("Va ") && !t.endsWith(" terminó"));
    const cabeza = el("div", { class: "caso-titulo" }, el("div", { class: "caso-tipo" }, icono(r.categoria), el("span", { text: nombreCategoria(estado.config, r.categoria) }), placa(r.id)),
      el("h1", { tabindex: "-1", text: titulo(r) }), lugar.length ? el("p", { text: lugar.join(". ") + "." }) : null);
    const pasos = siguiente(), abierto = !["resuelto", "no_procede"].includes(r.estado_atencion), porConfirmar = r.asignacion && r.asignacion.estado === "terminada";
    const enlace = (dibujo, t, f) => el("button", { type: "button", class: "caso-enlace", onclick: f }, icono(dibujo), t);
    const [grande, mini] = fotos();
    const columna = asignando && ancha.matches
      ? [cabeza, el("div", { class: "caso-asignando" }, formularioAsignar({ ids: [r.id], actual: r.asignacion, alListo: () => { asignando = false; }, alCancelar: () => { asignando = false; pintar(); } }))]
      : [cabeza, porConfirmar ? asignada() : null, espera(), avisos.length ? el("div", { class: "caso-avisos" }, ...avisos.map(([t, c]) => el("span", { class: "caso-aviso " + c, text: t }))) : null, porConfirmar ? null : asignada(), alIr ? el("p", { class: "aviso-al-ir" }, icono("info"), el("span", { text: alIr })) : null,
          el("div", { class: "caso-botones" }, ...pasos, abierto && !porConfirmar ? llegar() : null), miniMapa(),
          el("div", { class: "caso-enlaces" }, r.estado_atencion === "nuevo" ? enlace("check", "Ya está arreglado", cerrarConFoto) : null, abierto && !porConfirmar ? enlace("cerrar", "No procede", noProcede) : null, enlace("menu", "Más opciones", masOpciones))];
    elemento.replaceChildren(el("div", { class: "caso-dentro" }, barra(r.id),
      el("div", { class: "caso-rejilla" }, el("div", { class: "caso-izquierda" }, grande, mini || null,
        el("div", { class: "caso-dicho-grande" }, r.descripcion ? el("p", { text: "«" + r.descripcion + "»" }) : el("p", { class: "vacia", text: "No escribió una descripción." }), el("small", { text: "Llegó el " + new Date(r.recibido_en).toLocaleDateString("es-EC", { weekday: "long", day: "numeric", month: "long" }) + " a las " + new Date(r.recibido_en).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }) + "." })),
        historial(), tecnicos()),
      el("div", { class: "caso-columna" }, ...columna.filter(Boolean)))),
    // en el celular los botones van abajo, donde llega el pulgar
    el("div", { class: "caso-pie" + (pasos.length > 1 ? " dos" : "") }, ...siguiente(), porConfirmar || !abierto ? null : llegar(), el("button", { type: "button", class: "boton boton-secundario caso-mas", "aria-label": "Más opciones", onclick: masOpciones }, icono("menu"))));
  }
  ancha.addEventListener("change", () => { if (activo && r) { asignando = false; pintar(); } });
  oyentes.add((ids) => { if (activo && r && ids.includes(r.id)) { asignando = false; mostrar(r.id); } });

  return { elemento, mostrar, actualizar: () => (r ? mostrar(r.id) : null), ocultar() { activo = false; pedido++; }, enfocar() { const h = elemento.querySelector("h1"); if (h) h.focus({ preventScroll: true }); } };
}
