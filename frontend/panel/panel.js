// Panel del equipo: entrada con usuario y contraseña, cambio de la clave temporal, menu segun el rol y navegacion.
import { botonTema, conOjo, selectorEfectos, selectorTema } from "../js/interfaz.js";
import { anotar, iniciarNavegacion, reemplazar, terminarNavegacion, volverA } from "../js/navegacion.js";
import { pedir } from "../js/api.js";
import { iniciarTeclado } from "../js/teclado.js";
import { vigilarFluidez } from "../js/nivel.js";
import { pintarCuentas, pintarDatos, pintarParticipantes, pintarSistema, pintarZonas } from "./administracion.js";
import { pintarCalidad } from "./calidad.js";
import { crearCaso } from "./caso.js";
import { pintarCuadrillas } from "./cuadrillas.js";
import { alCambiarFiltros, api, cargarBase, enviarJson, estado, filtros, limpiarDatos } from "./datos.js";
import { pintarExportar } from "./exportar.js";
import { pintarInforme } from "./informe.js";
import { crearMapa } from "./mapa.js";
import { crearMesa } from "./mesa.js";
import { crearMiRuta } from "./miruta.js";
import { botonDePrimeros } from "./primero.js";
import { mostrarPuerta } from "./puerta.js";
import { abrirHoja, crearLista, ganchos } from "./reportes.js";
import { borrar, guardarPantallas, guardarQuien, leerCola, olvidarTodo, quienEstaba } from "./sinred.js";
import { pintarTablero } from "./tablero.js";
import { $, NOMBRE_ROL, aviso, conCarga, confirmar, el, encabezado, icono } from "./ui.js";
import { barraDeFiltros } from "./filtros.js";

// pestañas de cada rol (el servidor revisa los permisos de todos modos: esto solo ordena la pantalla)
const VISTAS = {
  visualizador: [["tablero", "Resumen", "tablero"], ["mapa", "Mapa", "mapa"], ["reportes", "Reportes", "reportes"], ["calidad", "Calidad", "calidad"], ["exportar", "Exportar", "descargar"]],
  operador: [["bandeja", "Bandeja", "bandeja"], ["cuadrillas", "Cuadrillas", "gente"], ["informe", "Informe", "documento"]],
  cuadrilla: [["miruta", "Mis lugares", "ruta"]],
  administrador: [["cuentas", "Cuentas", "usuarios"], ["zonas", "Zonas", "zona"], ["participantes", "Participantes", "gente"], ["datos", "Datos", "archivo"], ["sistema", "Sistema", "sistema"]],
};
let actual = "", casoActual = null, mapa = null, listaVisual = null, mesa = null, caso = null, miRuta = null;

// sin cuadrillas encendidas (Ajustes) esa pestaña no tiene nada que mostrar
function vistas() { return (VISTAS[estado.perfil.rol] || []).filter(([id]) => id !== "cuadrillas" || estado.perfil.permisos.includes("asignar_cuadrillas")); }

// ---------- vistas que se crean una vez ----------
function pintarMapa() {
  const raiz = $("vista-mapa");
  if (!mapa) mapa = crearMapa();
  // si el mapa ya estaba puesto (cambió un filtro) no se saca de la página: así no parpadea ni pierde el lugar
  const barra = barraDeFiltros(["texto", "zona", "categoria", "estado", "periodo", "hora"]);
  if (mapa.elemento.parentElement === raiz) raiz.querySelector(".filtros").replaceWith(barra);
  else raiz.replaceChildren(encabezado("Mapa"), barra, mapa.elemento);
  requestAnimationFrame(() => mapa.mostrar());
}

function pintarReportes() {
  listaVisual = crearLista();
  $("vista-reportes").replaceChildren(encabezado("Reportes", botonDePrimeros(abrirHoja)), barraDeFiltros(["texto", "zona", "categoria", "estado", "atencion", "periodo", "hora"]), listaVisual.elemento);
  return listaVisual.cargar();
}

// "Ver en el mapa" desde cualquier detalle, aunque el mapa todavia no se haya abierto (irA lo crea)
ganchos.irAlMapa = (lat, lon, id) => { irA("mapa"); if (mapa) mapa.centrarEn(lat, lon, id); };

// desde el detalle de un reporte: "otros reportes en esta calle" o "todo El Sagrario" abre la lista ya filtrada
ganchos.filtrar = (cambios) => {
  Object.assign(filtros, { atencion: "", prioridad: "", ...cambios });   // irA vuelve a pintar con estos filtros
  irA("reportes");
};

// ---------- operador: la Bandeja (lista y mapa) y el detalle de un problema. Se crean una vez y conservan su lugar ----------
function pintarBandeja() {
  if (!mesa) { mesa = crearMesa({ abrirCaso }); $("vista-bandeja").replaceChildren(el("h1", { class: "solo-lector", text: "Bandeja" }), mesa.elemento); }
  requestAnimationFrame(() => { if (actual === "bandeja") mesa.mostrar(); });
}
// de un problema a otro no se llena el historial: «atrás» vuelve siempre a la Bandeja
function abrirCaso(id, enLugar = false) {
  if (enLugar) reemplazar({ vista: "caso", caso: id });
  irA("caso", !enLugar, id);
}
function pintarCaso() {
  if (!mesa) pintarBandeja();
  if (!caso) {
    caso = crearCaso({ abrir: abrirCaso, lugarDe: (id) => mesa.lugarDe(id), filtrar: (cambios) => { irA("bandeja"); mesa.filtrar(cambios); },
      volver: () => volverA({ vista: "bandeja" }, () => irA("bandeja")) });
    $("vista-caso").replaceChildren(caso.elemento);
  }
  mesa.elegir(casoActual);
  return caso.mostrar(casoActual);
}
function pintarMiRuta() {
  if (!miRuta) { miRuta = crearMiRuta(); $("vista-miruta").replaceChildren(miRuta.elemento); }
  return miRuta.mostrar();
}

const PINTAR = { tablero: pintarTablero, mapa: pintarMapa, reportes: pintarReportes, calidad: pintarCalidad, exportar: pintarExportar,
  bandeja: pintarBandeja, caso: pintarCaso, cuadrillas: () => pintarCuadrillas({ abrir: abrirCaso }), miruta: pintarMiRuta, informe: pintarInforme, cuentas: pintarCuentas, zonas: pintarZonas, participantes: pintarParticipantes, datos: pintarDatos, sistema: pintarSistema };

// «caso» es el detalle de un problema: vive dentro de la Bandeja del operador
const direccionDe = (e) => "#" + e.vista + (e.caso ? "-" + e.caso : "");
function leerDireccion() {
  const [, vista, n] = location.hash.match(/^#([a-z]+)(?:-(\d{1,10}))?$/) || [];
  return { vista: vista || "", caso: n ? Number(n) : null };
}
const estadoActual = () => (actual === "caso" ? { vista: "caso", caso: casoActual } : { vista: actual });

function irA(vista, nueva = true, id = null) {
  if (!estado.perfil) return;
  if (!(vista === "caso" && id && estado.perfil.permisos.includes("gestionar_incidencias")) && !vistas().some(([v]) => v === vista)) vista = vistas()[0][0];
  if (actual === "bandeja" && vista !== "bandeja" && mesa) mesa.ocultar();
  if (actual === "caso" && vista !== "caso" && caso) caso.ocultar();
  actual = vista; casoActual = vista === "caso" ? id : null;
  document.body.classList.toggle("con-mesa", ["bandeja", "caso", "miruta"].includes(vista));      // ocupan justo la pantalla
  document.querySelectorAll("#contenido-panel > .vista").forEach((v) => { v.hidden = v.id !== "vista-" + vista; });
  document.querySelectorAll("#nav button[data-vista]").forEach((b) => (b.dataset.vista === (vista === "caso" ? "bandeja" : vista) ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  if (mapa && vista !== "mapa") mapa.ocultar();
  const lista = PINTAR[vista]();
  if (nueva) { anotar(estadoActual()); window.scrollTo(0, 0); }                 // la flecha «atrás» del navegador vuelve a la pestaña anterior
  return lista;
}

// al cambiar un filtro se vuelve a pintar la pestaña actual (el mapa solo pide los puntos de nuevo)
alCambiarFiltros(() => {
  if (actual === "mapa" && mapa) { pintarMapa(); return; }
  if (PINTAR[actual]) PINTAR[actual]();
});

function dibujarNavegacion() {
  const una = vistas().length < 2;                     // la cuadrilla tiene una sola pantalla: sin pestañas
  document.body.classList.toggle("sin-pestanas", una);
  $("nav").hidden = una;
  $("nav").replaceChildren(el("div", {}, ...vistas().map(([id, nombre, ico]) =>
    el("button", { type: "button", "data-vista": id, onclick: () => irA(id) }, icono(ico), el("span", { text: nombre })))));
}

// quién es: el nombre, o el usuario si la cuenta no tiene nombre (o si le pusieron el del rol)
const quienEs = (perfil) => (perfil.nombre && perfil.nombre !== NOMBRE_ROL[perfil.rol] ? perfil.nombre : perfil.usuario);

function dibujarBarra() {
  const perfil = estado.perfil;
  const cuenta = el("button", { type: "button", class: "chip-cuenta solo-ancho", title: "Mi cuenta y contraseña", onclick: abrirMiCuenta },
    icono("llave"), el("span", { text: quienEs(perfil) }), el("small", { text: NOMBRE_ROL[perfil.rol] }));
  const tema = el("button", { type: "button", class: "boton-icono", title: "Apariencia y movimiento", "aria-label": "Apariencia y movimiento", "aria-haspopup": "dialog", onclick: abrirApariencia }, icono("apariencia"));
  tema.classList.add("solo-ancho");
  // siempre a la vista, también en el celular: es lo que más se toca al vigilar la bandeja
  const actualizador = el("button", { type: "button", class: "boton-barra boton-actualizar", "aria-label": "Actualizar", title: "Volver a pedir los datos", onclick: async () => {
    if (actualizador.classList.contains("girando")) return;
    actualizador.classList.add("girando");
    const bien = await actualizar();
    actualizador.classList.remove("girando");
    if (bien) aviso("Datos al día.");
  } }, icono("refrescar"), el("span", { text: "Actualizar" }));
  $("acciones").replaceChildren(cuenta, tema,
    actualizador,
    el("button", { type: "button", class: "boton-barra solo-ancho", title: "Cerrar sesión", onclick: cerrarSesion }, icono("salir"), el("span", { text: "Salir" })),
    // en el celular no caben cuatro botones con texto: van en un menú, cada uno con su nombre
    el("button", { type: "button", class: "boton-barra solo-celular", "aria-haspopup": "dialog", onclick: abrirMenu }, icono("menu"), el("span", { text: "Menú" })));
  $("acciones").hidden = false;
}

// vuelve a pedir los datos y también los permisos y ajustes (el administrador pudo cambiarlos mientras tanto)
async function actualizar() {
  try {
    const perfil = await api("/auth/yo");
    if (!estado.perfil) return false;
    const cambio = String(perfil.permisos) !== String(estado.perfil.permisos);
    estado.perfil = perfil;
    await cargarBase();
    if (cambio) dibujarNavegacion();
    if (perfil.rol === "cuadrilla") guardarQuien(perfil, estado.config);
    await (actual === "bandeja" && mesa ? mesa.actualizar() : irA(actual, false, casoActual));
    pedidoEn = Date.now();
    return true;
  } catch (e) {
    if (estado.perfil && actual === "miruta" && !e.estado) { miRuta.actualizar(); aviso("Sin señal. Ves lo último que se guardó.", "info"); } else if (estado.perfil) aviso(e.message, "error");
    return false;
  }
}
// Al volver al panel después de un rato (se atendió una llamada, se cambió de app) los datos se ponen al día solos; no si hay
// una ventana abierta o alguien está escribiendo. No se pide cada cierto tiempo: la sesión tiene que poder vencer sola.
const RATO_MS = 3 * 60 * 1000;
let pedidoEn = Date.now();
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !estado.perfil || $("app").hidden || Date.now() - pedidoEn < RATO_MS) return;
  if (document.querySelector("dialog[open]") || document.activeElement.matches("input, textarea, select")) return;
  if (["bandeja", "caso", "cuadrillas", "miruta", "tablero", "mapa", "reportes"].includes(actual)) actualizar();
});

const ajustesDeVista = () => [el("div", { class: "menu-tema" }, el("span", { text: "Apariencia" }), selectorTema()),
  el("div", { class: "menu-tema" }, el("span", { text: "Movimiento y efectos" }), selectorEfectos())];
function abrirApariencia() {
  const ventana = $("dialogo");
  ventana.replaceChildren(el("div", { class: "dialogo-caja menu-cuenta" }, el("h2", { text: "Cómo se ve" }), ...ajustesDeVista()));
  ventana.showModal();
}
function abrirMenu() {
  const menu = $("dialogo"), perfil = estado.perfil;
  const opcion = (dibujo, texto, accion) => el("button", { type: "button", class: "opcion-menu", onclick: () => { menu.close(); accion(); } }, icono(dibujo), texto);
  menu.replaceChildren(el("div", { class: "dialogo-caja menu-cuenta" }, el("h2", { text: quienEs(perfil) }), el("p", { class: "paso-ayuda", text: NOMBRE_ROL[perfil.rol] }),
    ...ajustesDeVista(),
    opcion("llave", "Cambiar mi contraseña", abrirMiCuenta),
    opcion("salir", "Cerrar sesión", cerrarSesion)));
  menu.showModal();
}

// ---------- pantallas de acceso ----------
function mostrar(id) {
  for (const p of ["acceso", "cambio-clave", "app"]) $(p).hidden = p !== id;
  const afuera = id !== "app";
  $("entrada").hidden = !afuera;
  document.body.classList.toggle("en-acceso", afuera);
  mostrarPuerta(afuera);
}

function mostrarAcceso(mensaje) {
  if (estado.perfil && estado.perfil.rol === "cuadrilla") borrar("quien");          // sin sesión tampoco abre sin señal
  limpiarDatos();
  if (mesa) mesa.cerrar();
  if (miRuta) miRuta.cerrar();
  mapa = null; listaVisual = null; mesa = null; caso = null; miRuta = null; actual = ""; casoActual = null;
  document.body.classList.remove("con-mesa", "sin-pestanas");
  // Sin sesión no queda nada que ver: ni ventanas abiertas, ni datos en la página, ni pantallas a las que volver con «atrás»
  terminarNavegacion(location.pathname);
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  document.querySelectorAll("#contenido-panel > .vista, #nav, #hoja, #dialogo, #cambio-clave").forEach((v) => v.replaceChildren());
  $("acciones").hidden = $("nav").hidden = true;
  mostrar("acceso");
  claveConOjo.ocultar();
  $("clave").value = "";
  decirEnEntrada(mensaje);
  if (matchMedia("(pointer: fine)").matches) $("usuario").focus();          // en el celular el teclado no se abre solo: primero se ve la pantalla
}

function formularioDeClave(contenedor, { titulo, texto, alTerminar, cancelable }) {
  const actualC = el("input", { type: "password", autocomplete: "current-password", required: true });
  const minimo = (estado.perfil && estado.perfil.clave_minima) || 12;
  const nueva = el("input", { type: "password", autocomplete: "new-password", "aria-describedby": "largo-clave", maxlength: "128", required: true });
  const largo = el("p", { class: "paso-ayuda nota largo-clave", id: "largo-clave", "aria-live": "polite" });
  const medir = () => {
    const faltan = minimo - nueva.value.length;
    largo.textContent = !nueva.value ? "Mínimo " + minimo + " caracteres." : faltan > 0 ? (faltan === 1 ? "Falta 1 carácter" : "Faltan " + faltan + " caracteres") + " (mínimo " + minimo + ")."
      : repetir.value && repetir.value !== nueva.value ? "El largo está bien, pero las dos no coinciden." : "El largo está bien.";
    largo.classList.toggle("bien", faltan <= 0 && (!repetir.value || repetir.value === nueva.value));
  };
  const repetir = el("input", { type: "password", autocomplete: "new-password", maxlength: "128", required: true });
  nueva.addEventListener("input", medir); repetir.addEventListener("input", medir); medir();
  const mensaje = el("div", { class: "alerta error", role: "alert", hidden: true }, icono("alerta"), el("p"));
  const guardar = el("button", { type: "submit", class: "boton boton-primario boton-ancho", text: "Guardar contraseña" });
  const fallo = (t) => { mensaje.hidden = false; mensaje.lastChild.textContent = t; };
  const campo = (id, nombre, entrada, ...debajo) => { entrada.id = "clave-" + id; return el("div", { class: "campo-entrada" }, el("label", { for: entrada.id, text: nombre }), conOjo(entrada), ...debajo); };
  const form = el("form", { class: "form-clave", onsubmit: (e) => { e.preventDefault(); mensaje.hidden = true;
    if (nueva.value.length < minimo) { fallo("La contraseña nueva es muy corta: necesita " + minimo + " caracteres o más."); nueva.focus(); return; }
    if (nueva.value !== repetir.value) { fallo("Las dos contraseñas nuevas no coinciden."); return; }
    conCarga(guardar, async () => {
      try { await enviarJson("/auth/clave", "POST", { actual: actualC.value, nueva: nueva.value }); alTerminar(); }
      catch (err) { fallo(err.message); }
    }); } },
    campo("actual", estado.perfil && estado.perfil.debe_cambiar_clave ? "Contraseña temporal" : "Contraseña actual", actualC), campo("nueva", "Contraseña nueva", nueva, largo), campo("repetida", "Repite la contraseña nueva", repetir),
    el("p", { class: "paso-ayuda nota", text: "Consejo: usa una frase fácil de recordar para ti y difícil de adivinar, como «la-tortuga-de-Vilcabamba-come-mango». No la reutilices en otros sitios." }),
    mensaje, guardar,
    cancelable ? el("button", { type: "button", class: "boton boton-texto boton-ancho", text: "Cancelar", onclick: () => $("dialogo").close() }) : null);
  contenedor.replaceChildren(el("div", { class: "entrada-saludo" }, el("h1", { class: "paso-titulo", text: titulo }), el("p", { class: "paso-ayuda", text: texto })), form);
  setTimeout(() => actualC.focus(), 50);
}

function abrirMiCuenta() {
  const dialogo = $("dialogo");
  const caja = el("div", { class: "dialogo-caja ancho" });
  formularioDeClave(caja, { titulo: "Mi cuenta", texto: estado.perfil.usuario + ", " + NOMBRE_ROL[estado.perfil.rol] + ". Al cambiar tu contraseña se cierran tus sesiones en otros equipos.",
    cancelable: true, alTerminar: () => { dialogo.close(); aviso("Contraseña cambiada."); } });
  dialogo.replaceChildren(caja);
  dialogo.showModal();
}

// ---------- enlace para celulares (solo cuando el servidor corre en un computador con el tunel https encendido) ----------
function dibujarQr(matriz) {
  const SVG = "http://www.w3.org/2000/svg", borde = 3, lado = matriz.length + 2 * borde;
  const dibujo = document.createElementNS(SVG, "svg");
  dibujo.setAttribute("viewBox", "0 0 " + lado + " " + lado);
  dibujo.setAttribute("class", "qr");
  dibujo.setAttribute("role", "img");
  dibujo.setAttribute("aria-label", "Código QR para abrir la app en el celular");
  const fondo = document.createElementNS(SVG, "rect");
  fondo.setAttribute("width", lado); fondo.setAttribute("height", lado); fondo.setAttribute("fill", "#fff");
  dibujo.append(fondo);
  let ruta = "";
  matriz.forEach((fila, y) => fila.forEach((c, x) => { if (c) ruta += "M" + (x + borde) + " " + (y + borde) + "h1v1h-1z"; }));
  const puntos = document.createElementNS(SVG, "path");
  puntos.setAttribute("d", ruta); puntos.setAttribute("fill", "#1d1d1f");
  dibujo.append(puntos);
  return dibujo;
}

async function botonCelulares() {
  let r;
  try { r = await api("/compartir"); } catch (e) { return null; }
  if (!r || !r.url) return null;
  return el("button", { type: "button", class: "boton-barra", title: "Abrir la app en un celular", onclick: () => {
    const dialogo = $("dialogo");
    const copiar = el("button", { type: "button", class: "boton boton-secundario", onclick: async () => {
      try { await navigator.clipboard.writeText(r.url); aviso("Enlace copiado."); } catch (e) { window.prompt("Copia el enlace:", r.url); }
    } }, icono("copiar"), "Copiar enlace");
    dialogo.replaceChildren(el("div", { class: "dialogo-caja compartir" },
      el("h2", { text: "Probar con celulares" }),
      el("p", { class: "paso-ayuda", text: "Escanea el código con la cámara del celular. Abre la app del ciudadano con HTTPS, así el GPS funciona. Sirve mientras este computador y el túnel sigan encendidos." }),
      dibujarQr(r.matriz),
      el("code", { class: "enlace-publico", text: r.url }),
      el("p", { class: "paso-ayuda nota", text: "El panel del equipo queda en la misma dirección con /panel/ al final." }),
      el("div", { class: "acciones" }, copiar, el("button", { type: "button", class: "boton boton-primario", text: "Listo", onclick: () => dialogo.close() }))));
    dialogo.showModal();
  } }, icono("enlace"), el("span", { text: "Celulares" }));
}

async function entrar(perfil) {
  estado.perfil = perfil;
  if (perfil.debe_cambiar_clave) {
    mostrar("cambio-clave");
    formularioDeClave($("cambio-clave"), { titulo: "Elige tu contraseña", texto: "Hola, " + quienEs(perfil) + ". Estás usando una clave temporal: elige una tuya para continuar.",
      alTerminar: async () => { aviso("Listo, contraseña guardada."); entrar(await api("/auth/yo")); } });
    return;
  }
  await cargarBase();
  if (perfil.rol === "cuadrilla") { guardarQuien(perfil, estado.config); guardarPantallas(); } else botonCelulares().then((b) => { if (b) $("acciones").prepend(b); });
  empezar();
}
function empezar() {
  dibujarBarra();
  dibujarNavegacion();
  mostrar("app");
  const pedida = leerDireccion();
  // quien abre el enlace de un problema tiene la Bandeja detrás: «atrás» no lo saca del panel
  irA(pedida.vista === "caso" ? "bandeja" : pedida.vista, false);
  iniciarNavegacion(estadoActual(), (e) => { irA(e.vista, false, e.caso); return estadoActual(); }, direccionDe);
  if (pedida.vista === "caso" && pedida.caso && estado.perfil.permisos.includes("gestionar_incidencias")) abrirCaso(pedida.caso);
}
// La cuadrilla abre su lista aunque no haya internet: con lo último que guardó en su celular
function entrarSinRed(q) {
  if (!q) return false;
  Object.assign(estado, { perfil: q.perfil, config: q.config, zonas: [] });
  empezar();
  return true;
}

async function cerrarSesion() {
  if (estado.perfil.rol === "cuadrilla") {
    const faltan = (await leerCola()).filter((c) => c.usuario === estado.perfil.usuario).length;
    if (faltan && !await confirmar({ titulo: faltan === 1 ? "Hay 1 lugar sin enviar" : "Hay " + faltan + " lugares sin enviar", texto: "Queda guardado en este celular y se envía cuando vuelvas a entrar con esta cuenta.", boton: "Salir igual" })) return;
    await olvidarTodo();
  }
  try { await api("/auth/salir", { method: "POST" }); } catch (e) { /* si ya vencio, da igual */ }
  mostrarAcceso();
}

const claveConOjo = conOjo($("clave"));
/** El aviso de la entrada: lo que pasó, en fuerte; lo que hay que saber, debajo. */
function decirEnEntrada(mensaje) {
  const [que, ...mas] = String(mensaje || "").split(/(?<=\.)\s+/);
  $("error-acceso").hidden = !mensaje;
  $("error-acceso").lastElementChild.replaceChildren(el("strong", { text: que }), ...(mas.length ? [el("span", { text: mas.join(" ") })] : []));
}
$("clave").addEventListener("keyup", (e) => { $("mayusculas").hidden = !(e.getModifierState && e.getModifierState("CapsLock")); });
$("tema-acceso").append(botonTema());

$("formulario-acceso").addEventListener("submit", (e) => {
  e.preventDefault();
  decirEnEntrada("");
  conCarga($("boton-entrar"), async () => {
    try {
      const perfil = await pedir("/auth/ingresar", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario: $("usuario").value.trim(), clave: $("clave").value }) });
      claveConOjo.ocultar();
      $("clave").value = "";
      await entrar(perfil);
    } catch (error) {
      decirEnEntrada(error.message);
      if (!$("acceso").hidden && $("clave").value && matchMedia("(pointer: fine)").matches) { $("clave").focus({ preventScroll: true }); $("clave").select(); }      // lista para escribirla otra vez
    }
  });
});

document.addEventListener("mcs-sesion-vencida", () => mostrarAcceso("Tu sesión venció o se cerró. Entra de nuevo."));
// si alguien escribe #mapa en la dirección a mano (la flecha «atrás» ya la atiende navegacion.js)
window.addEventListener("hashchange", () => { const p = leerDireccion(); if (estado.perfil && !$("app").hidden && (p.vista !== actual || p.caso !== casoActual)) irA(p.vista, true, p.caso); });
// Sin sesión, las pantallas anteriores no llevan a ningún lado: se queda en la entrada y la dirección lo dice
window.addEventListener("popstate", () => { if (!estado.perfil && location.hash) history.replaceState(null, "", location.pathname); });
// Al volver con «atrás» desde otra página, algunos navegadores muestran el panel tal como quedó, sin preguntar al servidor.
// Se recarga: si la sesión ya se cerró, aparece la entrada y no los datos.
window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
// si la persona no hace nada por mucho tiempo, el servidor cierra la sesion; el panel lo nota al siguiente pedido
iniciarTeclado();
vigilarFluidez();

(async function inicio() {
  // si la cookie de sesion sigue viva (recargar la pagina), se entra directo. Una cuadrilla con mala señal no espera: ve lo guardado
  const q = await quienEstaba();
  try {
    const r = await pedir("/auth/estado", { credentials: "same-origin", reintento: Boolean(q) }, q ? 8000 : 20000);
    if (r && r.sesion) await entrar(r); else mostrarAcceso();
  } catch (e) { if (e.estado || !entrarSinRed(q)) mostrarAcceso(); }
})();
