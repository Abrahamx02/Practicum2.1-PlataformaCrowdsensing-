// Panel del equipo: entrada con usuario y contraseña, cambio de la clave temporal, menu segun el rol y navegacion.
import { botonTema } from "../js/interfaz.js";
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
  if (!mapa) {
    mapa = crearMapa({ modo: estado.perfil.rol === "operador" ? "atencion" : "calidad", alAbrir: abrirHoja });
  }
  const filtros = estado.perfil.rol === "operador" ? ["periodo", "zona", "hora", "categoria", "atencion", "prioridad"] : ["periodo", "zona", "hora", "categoria", "estado"];
  raiz.replaceChildren(encabezado("Mapa"), barraDeFiltros(filtros), mapa.elemento);
  requestAnimationFrame(() => mapa.mostrar());
}

function pintarReportes() {
  listaVisual = crearLista({ modo: "calidad" });
  $("vista-reportes").replaceChildren(encabezado("Reportes"), barraDeFiltros(["texto", "periodo", "zona", "hora", "categoria", "estado", "atencion"]), listaVisual.elemento);
  listaVisual.cargar();
}

// "Ver en el mapa" desde cualquier detalle, aunque el mapa todavia no se haya abierto (irA lo crea)
ganchos.irAlMapa = (lat, lon) => { irA("mapa"); if (mapa) mapa.centrarEn(lat, lon); };

// desde el detalle de un reporte: "otros reportes en esta calle" o "todo El Sagrario" abre la lista ya filtrada
ganchos.filtrar = (cambios) => {
  Object.assign(filtros, { atencion: "", prioridad: "", ...cambios });   // irA vuelve a pintar con estos filtros
  irA(estado.perfil.rol === "operador" ? "bandeja" : "reportes");
};

const PINTAR = { tablero: pintarTablero, mapa: pintarMapa, reportes: pintarReportes, calidad: pintarCalidad, exportar: pintarExportar,
  bandeja: pintarBandeja, informe: pintarInforme, cuentas: pintarCuentas, zonas: pintarZonas, participantes: pintarParticipantes, datos: pintarDatos, sistema: pintarSistema };

export function irA(vista) {
  if (!vistas().some(([id]) => id === vista)) vista = vistas()[0][0];
  actual = vista;
  document.querySelectorAll("#contenido-panel > .vista").forEach((v) => { v.hidden = v.id !== "vista-" + vista; });
  document.querySelectorAll("#nav button[data-vista]").forEach((b) => (b.dataset.vista === vista ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
  if (mapa && vista !== "mapa") mapa.ocultar();
  PINTAR[vista]();
  if (location.hash !== "#" + vista) history.replaceState(null, "", "#" + vista);
  window.scrollTo({ top: 0, behavior: "smooth" });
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

function dibujarBarra() {
  const perfil = estado.perfil;
  const cuenta = el("button", { type: "button", class: "chip-cuenta", "aria-label": "Mi cuenta: " + perfil.usuario, onclick: abrirMiCuenta },
    icono("llave"), el("span", { text: perfil.nombre || perfil.usuario }), el("small", { text: NOMBRE_ROL[perfil.rol] }));
  $("acciones").replaceChildren(cuenta, botonTema(),
    el("button", { type: "button", class: "boton-icono", "aria-label": "Actualizar", title: "Actualizar", onclick: () => irA(actual) }, icono("refrescar")),
    el("button", { type: "button", class: "boton-barra", title: "Cerrar sesión", onclick: cerrarSesion }, icono("salir"), el("span", { text: "Salir" })));
  $("acciones").hidden = false;
}

// ---------- pantallas de acceso ----------
function mostrar(id) {
  for (const p of ["acceso", "cambio-clave", "app"]) $(p).hidden = p !== id;
}

function mostrarAcceso(mensaje) {
  limpiarDatos();
  mapa = null;
  $("acciones").hidden = true;
  mostrar("acceso");
  $("clave").value = "";
  $("error-acceso").hidden = !mensaje;
  if (mensaje) $("error-acceso").lastChild.textContent = mensaje;
  $("usuario").focus();
}

function formularioDeClave(contenedor, { titulo, texto, alTerminar, cancelable }) {
  const actualC = el("input", { type: "password", autocomplete: "current-password", placeholder: "Contraseña actual (o la temporal)", "aria-label": "Contraseña actual", required: true });
  const nueva = el("input", { type: "password", autocomplete: "new-password", placeholder: "Contraseña nueva (12 caracteres o más)", "aria-label": "Contraseña nueva", minlength: "12", required: true });
  const repetir = el("input", { type: "password", autocomplete: "new-password", placeholder: "Repite la contraseña nueva", "aria-label": "Repite la contraseña nueva", required: true });
  const mensaje = el("div", { class: "alerta error", role: "alert", hidden: true }, icono("alerta"), el("p"));
  const guardar = el("button", { type: "submit", class: "boton boton-primario boton-ancho", text: "Guardar contraseña" });
  const fallo = (t) => { mensaje.hidden = false; mensaje.lastChild.textContent = t; };
  const form = el("form", { class: "form-clave", onsubmit: (e) => { e.preventDefault(); mensaje.hidden = true;
    if (nueva.value !== repetir.value) { fallo("Las dos contraseñas nuevas no coinciden."); return; }
    conCarga(guardar, async () => {
      try { await enviarJson("/auth/clave", "POST", { actual: actualC.value, nueva: nueva.value }); alTerminar(); }
      catch (err) { fallo(err.message); }
    }); } },
    actualC, nueva, repetir,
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
    formularioDeClave($("cambio-clave"), { titulo: "Elige tu contraseña", texto: "Hola " + (perfil.nombre || perfil.usuario) + ". Estás usando una clave temporal: elige una tuya para continuar.",
      alTerminar: async () => { aviso("Listo, contraseña guardada."); entrar(await api("/auth/yo")); } });
    return;
  }
  await cargarBase();
  dibujarBarra();
  botonCelulares().then((b) => { if (b) $("acciones").prepend(b); });
  dibujarNavegacion();
  mostrar("app");
  irA(location.hash.slice(1));
}

async function cerrarSesion() {
  try { await api("/auth/salir", { method: "POST" }); } catch (e) { /* si ya vencio, da igual */ }
  history.replaceState(null, "", location.pathname);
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
window.addEventListener("hashchange", () => { if (estado.perfil && !$("app").hidden) irA(location.hash.slice(1)); });
// si la persona no hace nada por mucho tiempo, el servidor cierra la sesion; el panel lo nota al siguiente pedido
iniciarTeclado();

(async function inicio() {
  // si la cookie de sesion sigue viva (recargar la pagina), se entra directo
  try {
    const r = await pedir("/auth/estado", { credentials: "same-origin" });
    if (r && r.sesion) await entrar(r); else mostrarAcceso();
  } catch (e) { mostrarAcceso(); }
})();
