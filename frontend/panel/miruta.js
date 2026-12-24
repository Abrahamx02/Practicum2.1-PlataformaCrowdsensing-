// La pantalla de la cuadrilla: sus lugares de hoy en orden, en el mapa y con foto. Tres cosas para hacer en cada uno: cómo llegar,
// ya terminamos (con una foto) o no se pudo (y por qué). Todo pasa primero por el celular: si no hay señal queda guardado y se
// envía solo cuando vuelve. No se sigue a nadie: el servidor no recibe dónde está la cuadrilla.
import { BASE, ErrorApi } from "../js/api.js";
import { reducirFoto } from "../js/foto.js";
import { crearMapaBase } from "../js/mapa-base.js";
import { partirDireccion } from "../js/seguimiento.js";
import { abrirVisor } from "../js/visor.js";
import { paraCuando } from "./acciones.js";
import { avance, paradasDe } from "./cuadrillas.js";
import { api, enviarJson, estado } from "./datos.js";
import { abrirRuta } from "./ruta.js";
import { encolar, guardar, leer, leerCola, borrar, claves, sacarDeLaCola } from "./sinred.js";
import { aviso, conCarga, el, hora, icono, nombreCategoria, placa } from "./ui.js";

const MOTIVOS = [["falta_material", "Falta material", "archivo"], ["no_encontrado", "No lo encontramos", "buscar"], ["otra_area", "Le toca a otra área", "enlace"], ["volver", "Hay que volver otro día", "calendario"]];
const SE_DESHACE_MS = 9 * 60000;             // el servidor deja deshacer diez minutos
const lugar = (x) => partirDireccion(x.direccion)[0] || (x.zona ? "Parroquia " + x.zona : "Punto en el mapa");
const mayuscula = (t) => (t ? t[0].toUpperCase() + t.slice(1) : "");
const que = (x) => [(x.descripcion || nombreCategoria(estado.config, x.categoria)).replace(/[.\s]+$/, ""), mayuscula(x.referencia)].filter(Boolean).join(". ");
const yo = () => estado.perfil.usuario;

export function crearMiRuta() {
  let datos = null, cola = [], elegido = null, activa = false, enviando = null, sinSenal = false, pedido = 0, linea = "", viejo = null;
  const fotos = new Map();                   // foto → blob: url (de sus lugares)

  // ---------- piezas ----------
  const nombre = el("h1", { text: "" }), cuenta = el("span", { class: "ruta-cuenta" }), barra = el("div");
  const senal = el("div", { class: "alerta miruta-senal", role: "status", hidden: true }, icono("reloj"), el("p"));
  const mapa = crearMapaBase({ datos: false, interruptores: { calor: false, zonas: false }, ampliar: false, titulo: "Mapa de tus lugares", contexto: () => ({ config: estado.config, zonas: [] }), alTocarParada: (id) => elegir(id, true) });
  const tarjeta = el("section", { class: "miruta-lugar", "aria-live": "polite" }), luego = el("section", { class: "miruta-luego" });
  const elemento = el("div", { class: "miruta" }, el("div", { class: "miruta-mapa" }, mapa.elemento),
    el("div", { class: "miruta-lista" }, el("div", { class: "miruta-cabeza" }, el("div", {}, nombre, cuenta), barra), senal, tarjeta, luego));

  // lo que ya se marcó en este celular manda sobre lo último que dijo el servidor
  function lugares() {
    if (!datos) return [];
    const mios = new Map(cola.filter((c) => c.usuario === yo()).map((c) => [c.asignacion, c]));
    return datos.lugares.map((x) => { const c = mios.get(x.id); return c ? { ...x, estado: c.accion === "terminado" ? "terminada" : "no_se_pudo", motivo: c.motivo || null, nota: c.cuerpo.nota, actualizada_en: new Date(c.cuando).toISOString(), hoy: true, porEnviar: true } : x; });
  }
  const pendientes = () => lugares().filter((x) => x.estado === "pendiente");
  const sigue = () => pendientes().find((x) => x.hoy) || null;

  // ---------- pedir y enviar ----------
  async function actualizar() {
    const mio = ++pedido;
    await enviarLoPendiente();
    try {
      const r = await api("/cuadrilla/lugares");
      if (mio !== pedido || !estado.perfil) return true;
      datos = r; sinSenal = false; viejo = null;
      guardar("lista:" + yo(), { ...r, cuando: Date.now() });
      pintar(); pedirLinea(); guardarFotos();
      return true;
    } catch (e) {
      if (mio !== pedido || !estado.perfil) return false;
      if (e.estado === 401) return false;                        // el panel ya volvió a la entrada
      sinSenal = !e.estado;
      if (!datos) { const g = await leer("lista:" + yo()); if (g) { datos = g; viejo = g.cuando; } }
      if (datos) pintar(); else pintarFallo(e);
      return false;
    }
  }
  // Manda lo guardado, en el orden en que se marcó. Sin señal se queda; si el servidor dice que no, se avisa por qué.
  function enviarLoPendiente() {
    if (!enviando) enviando = (async () => {
      cola = await leerCola();
      let enviados = 0;
      for (const c of cola.filter((x) => x.usuario === yo())) {
        try {
          const r = await enviarJson("/cuadrilla/lugares/" + c.asignacion + "/" + c.accion, "POST", c.cuerpo);
          if (r.estado === "ya_no_tuyo") aviso("«" + c.lugar + "» ya lo tenía otra persona. Lo que hiciste quedó anotado.", "info");
          enviados++;
        } catch (e) {
          if (!e.estado || e.estado >= 500 || [401, 403, 429].includes(e.estado)) { sinSenal = !e.estado; break; }
          aviso("«" + c.lugar + "»: " + e.message, "error");
        }
        await sacarDeLaCola(c.usuario, c.asignacion, c.cuando);
      }
      cola = await leerCola();
      return enviados;
    })().finally(() => { enviando = null; });
    return enviando;
  }
  async function marcar(x, accion, cuerpo, motivo = "") {
    const cuando = Date.now();
    const guardado = await encolar({ usuario: yo(), asignacion: x.id, accion, cuerpo, cuando, motivo, lugar: lugar(x) });
    cola = await leerCola();
    elegido = null;
    pintar();
    elemento.scrollTop = 0;                                      // lo que sigue, a la vista
    if (enviando) await enviando;
    await enviarLoPendiente();
    const falta = cola.some((c) => c.asignacion === x.id && c.usuario === yo());
    aviso(falta ? (guardado ? "Guardado en tu celular. Se envía solo cuando haya señal." : "No hay señal. No cierres esta pantalla: se envía apenas vuelva.") : accion === "terminado" ? "Listo, enviado." : "Enviado. El Municipio decide qué sigue.", falta ? "info" : "ok", { texto: "Deshacer", hacer: () => deshacer(x) });
    if (!falta) actualizar(); else pintar();
  }
  async function deshacer(x) {
    if (await sacarDeLaCola(yo(), x.id)) { cola = await leerCola(); elegido = x.id; pintar(); aviso("Listo, sigue en tu lista."); return; }
    try { await api("/cuadrilla/lugares/" + x.id + "/deshacer", { method: "POST" }); elegido = x.id; aviso("Listo, sigue en tu lista."); } catch (e) { aviso(e.estado ? e.message : "Sin señal: no se pudo deshacer. Inténtalo otra vez.", "error"); }
    actualizar();
  }

  // ---------- fotos: se guardan en el celular para verlas sin señal ----------
  async function fotoDe(x, id) {
    if (fotos.has(id)) return fotos.get(id);
    const clave = "foto:" + yo() + ":" + id;
    let b = await leer(clave);
    if (!b) {
      const r = await fetch(BASE + "/cuadrilla/lugares/" + x.id + "/fotos/" + id, { credentials: "same-origin" });
      if (!r.ok) throw new ErrorApi("No se pudo abrir la foto", r.status, "foto");
      b = await r.blob();
      guardar(clave, b);
    }
    const url = URL.createObjectURL(b);
    fotos.set(id, url);
    return url;
  }
  async function guardarFotos() {
    const de = pendientes().filter((x) => x.hoy), vigentes = new Set(datos.lugares.flatMap((x) => x.fotos_ids.map((id) => "foto:" + yo() + ":" + id)));
    for (const c of await claves()) if (String(c).startsWith("foto:") && !vigentes.has(c)) await borrar(c);
    for (const x of de) for (const id of x.fotos_ids.slice(0, 2)) { try { await fotoDe(x, id); } catch (e) { return; } }
  }

  // ---------- pintar ----------
  function pintarFallo(e) {
    tarjeta.replaceChildren(el("div", { class: "vacio-grande" }, icono("alerta"), el("strong", { text: e.estado ? "No se pudo cargar" : "Sin señal" }), el("span", { text: e.estado ? e.message : "Cuando tengas internet aparecen tus lugares." }), el("button", { type: "button", class: "boton boton-secundario", text: "Volver a intentar", onclick: () => actualizar() })));
    luego.replaceChildren();
  }
  function elegir(id, desdeMapa = false) {
    elegido = id;
    pintar(false);
    if (!desdeMapa) return;
    if (elemento.clientWidth < 900) tarjeta.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }
  function pintar(encuadrar = true) {
    const todos = lugares(), a = avance(todos), primero = sigue();
    let x = todos.find((y) => y.id === elegido) || null;
    if (!x) { x = primero; elegido = x ? x.id : null; }
    nombre.textContent = estado.perfil.nombre || estado.perfil.usuario;
    cuenta.textContent = a.texto;
    barra.replaceChildren(a.total ? a.barra : "");
    const faltan = cola.filter((c) => c.usuario === yo()).length;
    senal.hidden = !faltan && !sinSenal;
    senal.lastChild.textContent = faltan ? (faltan === 1 ? "1 lugar guardado en tu celular" : faltan + " lugares guardados en tu celular") + ". Se envía solo cuando haya señal." : "Sin señal. Ves tu lista" + (viejo ? " de las " + hora(new Date(viejo).toISOString()) : "") + "; puedes seguir trabajando.";
    pintarLugar(x, primero, todos);
    pintarLuego(x, todos);
    elemento.classList.toggle("sin-lugares", !todos.some((y) => y.hoy));
    if (!activa) return;
    const p = paradasDe(todos, x ? x.id : null);
    mapa.paradas(p);
    if (p.length && encuadrar) mapa.encuadrarRuta(true);
    else if (x && !encuadrar) mapa.acomodar(x);
  }
  function pintarLugar(x, primero, todos) {
    if (!x) {
      const hechos = todos.filter((y) => y.hoy).length, despues = todos.filter((y) => !y.hoy).length;
      tarjeta.replaceChildren(el("div", { class: "vacio-grande" }, icono(hechos ? "check" : "calendario"), el("strong", { text: hechos ? "Terminaron por hoy" : "No tienes lugares para hoy" }),
        el("span", { text: despues ? (despues === 1 ? "Hay 1 lugar" : "Hay " + despues + " lugares") + " para otros días." : hechos ? "Gracias. El Municipio revisa las fotos y cierra cada caso." : "Cuando el Municipio te asigne uno, aparece aquí." })));
      return;
    }
    const abierto = x.estado === "pendiente", ids = x.fotos_ids, tarde = abierto && paraCuando(x.para).startsWith("era");
    const foto = ids.length ? el("button", { type: "button", class: "miruta-foto cargando-foto", "aria-label": "Ver la foto en grande", onclick: async () => {
      const l = (await Promise.all(ids.map((id) => fotoDe(x, id).catch(() => null)))).filter(Boolean).map((url, i) => ({ url, texto: "Foto " + (i + 1) }));
      if (l.length) abrirVisor(l, 0); else aviso("Las fotos se ven cuando haya señal.", "info");
    } }) : null;
    if (foto) fotoDe(x, ids[0]).then((u) => { foto.classList.remove("cargando-foto"); foto.replaceChildren(el("img", { src: u, alt: "Foto del problema" }), ids.length > 1 ? el("span", { class: "miruta-mas", text: ids.length + " fotos" }) : ""); }).catch(() => { foto.classList.remove("cargando-foto"); foto.classList.add("sin-foto"); foto.replaceChildren(icono(x.categoria)); });
    const cuerpo = [foto, el("div", { class: "miruta-dicho" }, el("div", { class: "miruta-tipo" }, icono(x.categoria), el("span", { text: nombreCategoria(estado.config, x.categoria) }), placa(x.numero)), el("h2", { text: lugar(x) }), el("p", { text: que(x) }),
      abierto && !x.hoy ? el("p", { class: "caso-aviso va", text: "Es " + paraCuando(x.para) + "." }) : tarde ? el("p", { class: "caso-aviso tarde", text: "Este " + paraCuando(x.para) + "." }) : null)];
    if (abierto && x.indicacion) cuerpo.push(el("p", { class: "miruta-nota" }, el("strong", { text: "Indicación: " }), x.indicacion));
    if (abierto) cuerpo.push(el("div", { class: "miruta-botones" }, el("button", { type: "button", class: "boton boton-primario", onclick: () => abrirRuta({ ...x, id: x.numero }, { ruta: "/cuadrilla/lugares/" + x.id + "/ruta", alLlegar: "Ya terminamos", hacer: () => terminar(x) }) }, icono("ruta"), "Cómo llegar"),
      el("button", { type: "button", class: "boton boton-secundario", onclick: () => terminar(x) }, icono("check"), "Ya terminamos")), el("button", { type: "button", class: "boton-enlace miruta-no", text: "No se pudo", onclick: () => noSePudo(x) }));
    else {
      const hecho = x.estado !== "no_se_pudo";
      cuerpo.push(el("div", { class: "miruta-hecho" }, icono(hecho ? "check" : "cerrar"), el("div", {}, el("strong", { text: (hecho ? "Lo marcaste listo a las " : "No se pudo, a las ") + hora(x.actualizada_en) }), el("small", { text: [x.motivo, x.nota].filter(Boolean).join(". ") || (x.porEnviar ? "Falta enviarlo" : x.estado === "cerrada" ? "El Municipio ya lo cerró" : "El Municipio lo revisa y lo cierra") }))));
      const botones = [x.porEnviar || Date.now() - new Date(x.actualizada_en).getTime() < SE_DESHACE_MS && x.estado !== "cerrada" ? el("button", { type: "button", class: "boton boton-secundario", text: "Deshacer", onclick: () => deshacer(x) }) : null,
        primero ? el("button", { type: "button", class: "boton boton-primario", text: "Ir al que sigue", onclick: () => elegir(primero.id) }) : null].filter(Boolean);
      if (botones.length) cuerpo.push(el("div", { class: "miruta-botones" + (botones.length === 1 ? " uno" : "") }, ...botones));
    }
    tarjeta.replaceChildren(...cuerpo.filter(Boolean));
  }
  function pintarLuego(x, todos) {
    const p = new Map(paradasDe(todos, null).map((y) => [y.id, y]));
    const fila = (y) => { const m = p.get(y.id); return el("button", { type: "button", class: "miruta-fila", "aria-current": x && y.id === x.id ? "true" : null, onclick: () => { elegir(y.id); if (elemento.clientWidth < 900) tarjeta.scrollIntoView({ block: "start", behavior: "smooth" }); } },
      el("span", { class: "parada-chica " + (m ? m.clase : "luego") }, m ? (m.icono ? icono(m.icono) : m.texto) : icono("calendario")), el("span", {}, el("strong", { text: lugar(y) }), el("small", { text: y.estado === "no_se_pudo" ? "No se pudo. " + (y.motivo || "") : y.porEnviar ? "Listo, falta enviarlo" : y.hoy ? que(y) : mayuscula(paraCuando(y.para)) + ". " + que(y) })), icono("siguiente", "icono chevron")); };
    const grupo = (t, l) => (l.length ? [el("h3", { text: t }), ...l.map(fila)] : []);
    const falta = todos.filter((y) => y.estado === "pendiente" && y.id !== (x && x.id));
    luego.replaceChildren(...grupo("Después", falta.filter((y) => y.hoy)), ...grupo("Otros días", falta.filter((y) => !y.hoy)), ...grupo("Ya marcados hoy", todos.filter((y) => y.estado !== "pendiente" && y.id !== (x && x.id))));
  }
  // la línea por las calles entre un lugar y otro; si no llega, los números bastan
  async function pedirLinea() {
    const clave = pendientes().filter((x) => x.hoy).map((x) => x.id).join(",");
    if (clave === linea) return;
    linea = clave;
    if (!clave.includes(",")) { mapa.trazar(null); return; }
    try { const t = await api("/cuadrilla/recorrido"); if (clave === linea && activa) mapa.trazar(t.puntos.length ? { puntos: t.puntos, recta: t.tipo === "recta" } : null); } catch (e) { linea = ""; }
  }

  // ---------- ya terminamos ----------
  function pantalla(titulo, texto, ...contenido) {
    const v = el("dialog", { class: "hoja hoja-miruta", "aria-label": titulo, "data-fija": "" }, el("div", { class: "hoja-caja" }, el("div", { class: "ruta-barra" }, el("button", { type: "button", class: "boton-icono", "aria-label": "Volver", onclick: () => v.close() }, icono("atras")), el("div", {}, el("h2", { text: titulo }), texto ? el("small", { text: texto }) : null)), ...contenido));
    v.addEventListener("close", () => v.remove(), { once: true });
    return v;
  }
  function terminar(x) {
    let foto = null;
    const exige = datos.foto === "exigir";
    const archivo = el("input", { type: "file", accept: "image/*", capture: "environment", class: "solo-lector", tabindex: "-1", "aria-hidden": "true", onchange: async () => {
      const f = archivo.files && archivo.files[0];
      if (!f) return;
      marco.classList.add("cargando-foto");
      try {
        const nueva = await reducirFoto(f, estado.config.captura.foto_max_lado_px, estado.config.captura.foto_calidad);
        if (foto) URL.revokeObjectURL(foto.urlVistaPrevia);
        foto = nueva;
      } catch (e) { aviso("No se pudo usar esa foto. Toma otra.", "error"); }
      archivo.value = "";
      marco.classList.remove("cargando-foto");
      pintarFoto();
    } });
    const marco = el("div", { class: "fin-foto" }), nota = el("input", { type: "text", maxlength: "280", autocomplete: "off", enterkeyhint: "done", placeholder: "Algo que anotar (opcional)", "aria-label": "Algo que anotar" });
    const pregunta = el("h3"), botones = el("div", { class: "fin-botones" });
    const enviar = (texto, clase) => { const b = el("button", { type: "button", class: "boton " + clase, text: texto, onclick: () => conCarga(b, async () => { const cuerpo = { nota: nota.value.trim() }; if (foto) cuerpo.foto_base64 = foto.base64; await encolarYCerrar(cuerpo); }) }); return b; };
    async function encolarYCerrar(cuerpo) { v.close(); await marcar(x, "terminado", cuerpo); }
    const tomar = (texto, clase) => el("button", { type: "button", class: "boton " + clase, onclick: () => archivo.click() }, icono("camara"), texto);
    function pintarFoto() {
      const antes = x.fotos_ids.length ? el("figure", { class: "fin-antes" }) : null;
      if (antes) fotoDe(x, x.fotos_ids[0]).then((u) => antes.append(el("img", { src: u, alt: "Cómo estaba" }), el("figcaption", { text: "Antes" }))).catch(() => antes.remove());
      marco.classList.toggle("vacia", !foto);
      marco.replaceChildren(...[foto ? el("img", { class: "fin-ahora", src: foto.urlVistaPrevia, alt: "Cómo quedó" }) : el("button", { type: "button", class: "fin-tomar", onclick: () => archivo.click() }, icono("camara"), el("strong", { text: "Toma una foto de cómo quedó" }), el("small", { text: "Que se vea todo el arreglo, sin caras ni placas de carros" })), antes].filter(Boolean));
      pregunta.textContent = foto ? "¿Se ve bien cómo quedó?" : exige ? "La foto es necesaria para terminar" : "Quien lo reportó verá la foto";
      botones.replaceChildren(...(foto ? [enviar("Enviar", "boton-primario"), tomar("Tomar otra", "boton-secundario")] : [tomar("Tomar la foto", "boton-primario"), exige ? null : enviar("Terminar sin foto", "boton-secundario")]).filter(Boolean));
    }
    const v = pantalla("Ya terminamos", lugar(x), marco, archivo, el("div", { class: "fin-pie" }, pregunta, nota, botones));
    v.addEventListener("close", () => { if (foto) URL.revokeObjectURL(foto.urlVistaPrevia); }, { once: true });
    pintarFoto();
    document.body.append(v);
    v.showModal();
    if (matchMedia("(pointer: coarse)").matches) archivo.click();          // en el celular se abre la cámara de una vez
  }

  // ---------- no se pudo ----------
  function noSePudo(x) {
    let motivo = null;
    const enviar = el("button", { type: "button", class: "boton boton-primario", text: "Enviar", disabled: true, onclick: () => conCarga(enviar, async () => { v.close(); await marcar(x, "no-se-pudo", { motivo, nota: nota.value.trim() }, MOTIVOS.find(([m]) => m === motivo)[1]); }) });
    const nota = el("input", { type: "text", maxlength: "280", autocomplete: "off", enterkeyhint: "done", placeholder: "Más detalle (opcional)", "aria-label": "Más detalle" });
    const lista = el("div", { class: "motivo-lista", role: "radiogroup", "aria-label": "Qué pasó" }, ...MOTIVOS.map(([m, t, dibujo]) => el("button", { type: "button", role: "radio", "aria-checked": "false", onclick: (e) => {
      motivo = m; enviar.disabled = false; [...lista.children].forEach((b) => b.setAttribute("aria-checked", String(b === e.currentTarget)));
    } }, icono(dibujo), t)));
    const v = pantalla("¿Qué pasó?", lugar(x), el("div", { class: "motivo-cuerpo" }, el("p", { class: "paso-ayuda", text: "Vuelve al Municipio con tu respuesta y ahí deciden qué sigue." }), lista, nota), el("div", { class: "fin-pie" }, el("div", { class: "fin-botones" }, enviar)));
    document.body.append(v);
    v.showModal();
  }

  const alVolver = () => { if (activa && estado.perfil) actualizar(); };
  window.addEventListener("online", alVolver);
  const reintento = setInterval(() => { if (activa && estado.perfil && !document.hidden && (sinSenal || cola.some((c) => c.usuario === yo()))) actualizar(); }, 45000);

  return {
    elemento, actualizar,
    mostrar() {
      activa = true;
      if (!datos) tarjeta.replaceChildren(el("div", { class: "esqueleto miruta-esqueleto" }));
      requestAnimationFrame(() => { mapa.mostrar(); if (datos) pintar(); });
      // lo guardado se ve al instante; lo nuevo llega encima
      if (!datos) Promise.all([leer("lista:" + yo()), leerCola()]).then(([g, c]) => { if (g && !datos && activa) { datos = g; cola = c; viejo = g.cuando; pintar(); } });
      return actualizar();
    },
    ocultar() { activa = false; mapa.ocultar(); },
    cerrar() { activa = false; mapa.ocultar(); clearInterval(reintento); window.removeEventListener("online", alVolver); for (const u of fotos.values()) URL.revokeObjectURL(u); fotos.clear(); },
  };
}
