// Panel del equipo: entrada con usuario y contraseña, cambio de la clave temporal, menu segun el rol y navegacion.
import { botonTema, selectorTema } from "../js/interfaz.js";
import { anotar, iniciarNavegacion, terminarNavegacion } from "../js/navegacion.js";
import { pedir } from "../js/api.js";
import { iniciarTeclado } from "../js/teclado.js";
import { pintarCuentas, pintarDatos, pintarParticipantes, pintarSistema, pintarZonas } from "./administracion.js";
import { pintarBandeja, pintarInforme } from "./bandeja.js";
import { pintarCalidad } from "./calidad.js";
import { alCambiarFiltros, api, cargarBase, enviarJson, estado, filtros, limpiarDatos } from "./datos.js";
import { pintarExportar } from "./exportar.js";
import { crearMapa } from "./mapa.js";
import { abrirHoja, crearLista, ganchos } from "./reportes.js";
import { pintarTablero } from "./tablero.js";
import { $, NOMBRE_ROL, aviso, conCarga, el, encabezado, icono } from "./ui.js";
import { barraDeFiltros } from "./filtros.js";

// pestañas de cada rol (el servidor revisa los permisos de todos modos: esto solo ordena la pantalla)
const VISTAS = {
  visualizador: [["tablero", "Resumen", "tablero"], ["mapa", "Mapa", "mapa"], ["reportes", "Reportes", "reportes"], ["calidad", "Calidad", "calidad"], ["exportar", "Exportar", "descargar"]],
  operador: [["bandeja", "Bandeja", "bandeja"], ["mapa", "Mapa", "mapa"], ["informe", "Informe", "documento"]],
  administrador: [["cuentas", "Cuentas", "usuarios"], ["zonas", "Zonas", "zona"], ["participantes", "Participantes", "gente"], ["datos", "Datos", "archivo"], ["sistema", "Sistema", "sistema"]],
};
let actual = "", mapa = null, listaVisual = null;

function vistas() { return VISTAS[estado.perfil.rol] || []; }

// ---------- vistas que se crean una vez ----------
function pintarMapa() {
  const raiz = $("vista-mapa");
  if (!mapa) mapa = crearMapa({ modo: estado.perfil.rol === "operador" ? "atencion" : "calidad" });
  const filtros = estado.perfil.rol === "operador" ? ["texto", "zona", "categoria", "atencion", "prioridad", "periodo"] : ["texto", "zona", "categoria", "estado", "periodo", "hora"];
  // si el mapa ya estaba puesto (cambió un filtro) no se saca de la página: así no parpadea ni pierde el lugar
  const barra = barraDeFiltros(filtros);
  if (mapa.elemento.parentElement === raiz) raiz.querySelector(".filtros").replaceWith(barra);
  else raiz.replaceChildren(encabezado("Mapa"), barra, mapa.elemento);
  requestAnimationFrame(() => mapa.mostrar());
}

function pintarReportes() {
  listaVisual = crearLista({ modo: "calidad" });
  $("vista-reportes").replaceChildren(encabezado("Reportes"), barraDeFiltros(["texto", "zona", "categoria", "estado", "atencion", "periodo", "hora"]), listaVisual.elemento);
  return listaVisual.cargar();
}

// "Ver en el mapa" desde cualquier detalle, aunque el mapa todavia no se haya abierto (irA lo crea)
ganchos.irAlMapa = (lat, lon, id) => { irA("mapa"); if (mapa) mapa.centrarEn(lat, lon, id); };

// desde el detalle de un reporte: "otros reportes en esta calle" o "todo El Sagrario" abre la lista ya filtrada
ganchos.filtrar = (cambios) => {
  Object.assign(filtros, { atencion: "", prioridad: "", ...cambios });   // irA vuelve a pintar con estos filtros
  irA(estado.perfil.rol === "operador" ? "bandeja" : "reportes");
};

ganchos.irA = (vista) => irA(vista);

const PINTAR = { tablero: pintarTablero, mapa: pintarMapa, reportes: pintarReportes, calidad: pintarCalidad, exportar: pintarExportar,
  bandeja: pintarBandeja, informe: pintarInforme, cuentas: pintarCuentas, zonas: pintarZonas, participantes: pintarParticipantes, datos: pintarDatos, sistema: pintarSistema };

export function irA(vista, nueva = true) {
  if (!estado.perfil) return;
  if (!vistas().some(([id]) => id === vista)) vista = vistas()[0][0];
  actual = vista;
  document.querySelectorAll("#contenido-panel > .vista").forEach((v) => { v.hidden = v.id !== "vista-" + vista; });
  document.querySelectorAll("#nav button[data-vista]").forEach((b) => (b.dataset.vista === vista ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  if (mapa && vista !== "mapa") mapa.ocultar();
  const lista = PINTAR[vista]();
  if (nueva) { anotar({ vista }); window.scrollTo(0, 0); }                 // la flecha «atrás» del navegador vuelve a la pestaña anterior
  return lista;
}

// al cambiar un filtro se vuelve a pintar la pestaña actual (el mapa solo pide los puntos de nuevo)
alCambiarFiltros(() => {
  if (actual === "mapa" && mapa) { pintarMapa(); return; }
  if (PINTAR[actual]) PINTAR[actual]();
});

function dibujarNavegacion() {
  $("nav").replaceChildren(el("div", {}, ...vistas().map(([id, nombre, ico]) =>
    el("button", { type: "button", "data-vista": id, onclick: () => irA(id) }, icono(ico), el("span", { text: nombre })))));
}

// quién es: el nombre, o el usuario si la cuenta no tiene nombre (o si le pusieron el del rol)
const quienEs = (perfil) => (perfil.nombre && perfil.nombre !== NOMBRE_ROL[perfil.rol] ? perfil.nombre : perfil.usuario);

function dibujarBarra() {
  const perfil = estado.perfil;
  const cuenta = el("button", { type: "button", class: "chip-cuenta solo-ancho", title: "Mi cuenta y contraseña", onclick: abrirMiCuenta },
    icono("llave"), el("span", { text: quienEs(perfil) }), el("small", { text: NOMBRE_ROL[perfil.rol] }));
  const tema = botonTema();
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
    estado.perfil = perfil;
    await cargarBase();
    await irA(actual, false);
    pedidoEn = Date.now();
    return true;
  } catch (e) { if (estado.perfil) aviso(e.message, "error"); return false; }
}
// Al volver al panel después de un rato (se atendió una llamada, se cambió de app) los datos se ponen al día solos; no si hay
// una ventana abierta o alguien está escribiendo. No se pide cada cierto tiempo: la sesión tiene que poder vencer sola.
const RATO_MS = 3 * 60 * 1000;
let pedidoEn = Date.now();
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !estado.perfil || $("app").hidden || Date.now() - pedidoEn < RATO_MS) return;
  if (document.querySelector("dialog[open]") || document.activeElement.matches("input, textarea, select")) return;
  if (["bandeja", "tablero", "mapa", "reportes"].includes(actual)) actualizar();
});

function abrirMenu() {
  const menu = $("dialogo"), perfil = estado.perfil;
  const opcion = (dibujo, texto, accion) => el("button", { type: "button", class: "opcion-menu", onclick: () => { menu.close(); accion(); } }, icono(dibujo), texto);
  menu.replaceChildren(el("div", { class: "dialogo-caja menu-cuenta" }, el("h2", { text: quienEs(perfil) }), el("p", { class: "paso-ayuda", text: NOMBRE_ROL[perfil.rol] }),
    el("div", { class: "menu-tema" }, el("span", { text: "Apariencia" }), selectorTema()),
    opcion("llave", "Cambiar mi contraseña", abrirMiCuenta),
    opcion("salir", "Cerrar sesión", cerrarSesion)));
  menu.showModal();
}

// ---------- pantallas de acceso ----------
function mostrar(id) {
  for (const p of ["acceso", "cambio-clave", "app"]) $(p).hidden = p !== id;
}

function mostrarAcceso(mensaje) {
  limpiarDatos();
  mapa = null; listaVisual = null; actual = "";
  // Sin sesión no queda nada que ver: ni ventanas abiertas, ni datos en la página, ni pantallas a las que volver con «atrás»
  terminarNavegacion(location.pathname);
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  document.querySelectorAll("#contenido-panel > .vista, #nav, #hoja, #dialogo, #cambio-clave").forEach((v) => v.replaceChildren());
  $("acciones").hidden = true;
  mostrar("acceso");
  $("clave").value = "";
  $("error-acceso").hidden = !mensaje;
  if (mensaje) $("error-acceso").lastChild.textContent = mensaje;
  $("usuario").focus();
}

function formularioDeClave(contenedor, { titulo, texto, alTerminar, cancelable }) {
  const actualC = el("input", { type: "password", autocomplete: "current-password", placeholder: "Contraseña actual (o la temporal)", "aria-label": "Contraseña actual", required: true });
  const minimo = (estado.perfil && estado.perfil.clave_minima) || 12;
  const nueva = el("input", { type: "password", autocomplete: "new-password", placeholder: "Contraseña nueva (" + minimo + " caracteres o más)", "aria-label": "Contraseña nueva", "aria-describedby": "largo-clave", maxlength: "128", required: true });
  const largo = el("p", { class: "paso-ayuda nota largo-clave", id: "largo-clave", "aria-live": "polite" });
  const medir = () => {
    const faltan = minimo - nueva.value.length;
    largo.textContent = !nueva.value ? "Mínimo " + minimo + " caracteres." : faltan > 0 ? (faltan === 1 ? "Falta 1 carácter" : "Faltan " + faltan + " caracteres") + " (mínimo " + minimo + ")."
      : repetir.value && repetir.value !== nueva.value ? "El largo está bien, pero las dos no coinciden." : "El largo está bien.";
    largo.classList.toggle("bien", faltan <= 0 && (!repetir.value || repetir.value === nueva.value));
  };
  const repetir = el("input", { type: "password", autocomplete: "new-password", placeholder: "Repite la contraseña nueva", "aria-label": "Repite la contraseña nueva", required: true });
  nueva.addEventListener("input", medir); repetir.addEventListener("input", medir); medir();
  const mensaje = el("div", { class: "alerta error", role: "alert", hidden: true }, icono("alerta"), el("p"));
  const guardar = el("button", { type: "submit", class: "boton boton-primario boton-ancho", text: "Guardar contraseña" });
  const fallo = (t) => { mensaje.hidden = false; mensaje.lastChild.textContent = t; };
  const form = el("form", { class: "form-clave", onsubmit: (e) => { e.preventDefault(); mensaje.hidden = true;
    if (nueva.value.length < minimo) { fallo("La contraseña nueva es muy corta: necesita " + minimo + " caracteres o más."); nueva.focus(); return; }
    if (nueva.value !== repetir.value) { fallo("Las dos contraseñas nuevas no coinciden."); return; }
    conCarga(guardar, async () => {
      try { await enviarJson("/auth/clave", "POST", { actual: actualC.value, nueva: nueva.value }); alTerminar(); }
      catch (err) { fallo(err.message); }
    }); } },
    actualC, nueva, largo, repetir,
    el("p", { class: "paso-ayuda nota", text: "Consejo: usa una frase fácil de recordar para ti y difícil de adivinar, como «la-tortuga-de-Vilcabamba-come-mango». No la reutilices en otros sitios." }),
    mensaje, guardar,
    cancelable ? el("button", { type: "button", class: "boton boton-texto boton-ancho", text: "Cancelar", onclick: () => $("dialogo").close() }) : null);
  contenedor.replaceChildren(el("h1", { class: "paso-titulo", text: titulo }), el("p", { class: "paso-ayuda", text: texto }), form);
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
  dibujarBarra();
  botonCelulares().then((b) => { if (b) $("acciones").prepend(b); });
  dibujarNavegacion();
  mostrar("app");
  const pedida = location.hash.slice(1), vista = vistas().some(([id]) => id === pedida) ? pedida : vistas()[0][0];
  iniciarNavegacion({ vista }, (e) => { irA(e.vista, false); return { vista: actual }; }, (e) => "#" + e.vista);
  irA(vista, false);
}

async function cerrarSesion() {
  try { await api("/auth/salir", { method: "POST" }); } catch (e) { /* si ya vencio, da igual */ }
  mostrarAcceso();
}

$("formulario-acceso").addEventListener("submit", (e) => {
  e.preventDefault();
  $("error-acceso").hidden = true;
  conCarga($("boton-entrar"), async () => {
    try {
      const perfil = await pedir("/auth/ingresar", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usuario: $("usuario").value.trim(), clave: $("clave").value }) });
      $("clave").value = "";
      await entrar(perfil);
    } catch (error) {
      $("error-acceso").hidden = false;
      $("error-acceso").lastChild.textContent = error.message;
    }
  });
});

document.addEventListener("mcs-sesion-vencida", () => mostrarAcceso("Tu sesión venció o se cerró. Entra de nuevo."));
// si alguien escribe #mapa en la dirección a mano (la flecha «atrás» ya la atiende navegacion.js)
window.addEventListener("hashchange", () => { const v = location.hash.slice(1); if (estado.perfil && !$("app").hidden && v !== actual) irA(v); });
// Sin sesión, las pantallas anteriores no llevan a ningún lado: se queda en la entrada y la dirección lo dice
window.addEventListener("popstate", () => { if (!estado.perfil && location.hash) history.replaceState(null, "", location.pathname); });
// Al volver con «atrás» desde otra página, algunos navegadores muestran el panel tal como quedó, sin preguntar al servidor.
// Se recarga: si la sesión ya se cerró, aparece la entrada y no los datos.
window.addEventListener("pageshow", (e) => { if (e.persisted) location.reload(); });
// si la persona no hace nada por mucho tiempo, el servidor cierra la sesion; el panel lo nota al siguiente pedido
iniciarTeclado();

(async function inicio() {
  // si la cookie de sesion sigue viva (recargar la pagina), se entra directo
  try {
    const r = await pedir("/auth/estado", { credentials: "same-origin" });
    if (r && r.sesion) await entrar(r); else mostrarAcceso();
  } catch (e) { mostrarAcceso(); }
})();
