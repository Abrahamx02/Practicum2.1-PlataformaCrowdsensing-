// Formulario del participante: coordina los tres pasos
import { alAbrir, iniciarActualizaciones } from "./actualizar.js";
import { vigilarFluidez } from "./nivel.js";
import { ErrorApi, buscarSimilares, direccionAproximada, enviarReporte, obtenerConfiguracion, recuperarParticipante } from "./api.js";
import { agregarPendiente, borrarCola, enviarPendientes, iniciarCola, leerPendientes } from "./cola.js";
import { reducirFoto } from "./foto.js";
import { ErrorUbicacion, crearSeguidor } from "./ubicacion.js";
import { precargarMosaicos } from "./geomapa.js";
import { arrastrarParaCerrar, deslizarALosLados, deslizarParaActualizar, gestosActivosSi, volverDesdeElBorde } from "./gestos.js";
import { ZOOM_INICIAL, crearMinimapa } from "./minimapa.js";
import { alAbrirHoja, aviso, confirmar, el, icono } from "./interfaz.js";
import { anotar, iniciarNavegacion, reemplazar, volverA } from "./navegacion.js";
import { iniciarTeclado } from "./teclado.js";
import { iniciarParticipante } from "./participante.js";
import { listaDelAviso } from "./privacidad.js";
import { fotoDeConstancia, listaDePasos, partirDireccion, textoDeTarda, tipoEnFrase } from "./seguimiento.js";
import { VERSION_APP, consentimientoVigente, crearCodigoParticipante, crearTokenParticipante, crearUuid, ayudaPermisoUbicacion, dentroDelArea, detectarCanal,
         detectarPlataforma, distanciaM, errorDeContenido, formatearBytes, guardarJson, leerJson, textoDeMinutos } from "./utilidades.js";

const CONFIG_POR_DEFECTO = {
  version: "",
  categorias: [
    { id: "bache", nombre: "Bache o vía dañada", ayuda: "Huecos o asfalto roto" },
    { id: "luminaria_danada", nombre: "Alumbrado público", ayuda: "Foco apagado o que parpadea" },
    { id: "basura", nombre: "Basura o escombros", ayuda: "Acumulada en la calle" },
    { id: "agua", nombre: "Agua y alcantarillado", ayuda: "Fugas o alcantarillas sin tapa" },
    { id: "veredas", nombre: "Veredas y accesibilidad", ayuda: "Aceras rotas u obstruidas" },
    { id: "transito", nombre: "Señales y semáforos", ayuda: "Semáforo o señal dañada" },
    { id: "otro", nombre: "Otro", ayuda: "Cuéntanos qué pasa" },
  ],
  zona: { lat_min: -4.06, lat_max: -3.93, lon_min: -79.26, lon_max: -79.175 },     // la ciudad entera; el contorno exacto llega en "area"
  area: { contorno: null, fuera: "descartar" },
  municipio: { aviso: "", telefono_emergencias: "911", contacto: "" },
  captura: { max_descripcion: 280, min_descripcion_otro: 8, precision_objetivo_m: 20, precision_aceptable_m: 50, espera_gps_s: 15, foto_max_lado_px: 800, foto_calidad: 0.7, max_fotos: 5 },
  // igual que en configuracion.json (lo cuida una prueba): el aviso tiene que decir todo aunque la app se abra por primera vez sin internet
  consentimiento: { version: "v6", responsable: "Equipo de Urbánica, proyecto de Prácticum de la Universidad Técnica Particular de Loja", servidores: "Estados Unidos y Canadá", contacto: "", meses: 24, huella_dias: 30 },
  // el mapa publico viene encendido de fabrica: la pestana «Ciudad» se ve aunque el servidor todavia no responda
  mapa_publico: { activo: true, dias: 90, dias_opciones: [30, 90, 365], redondeo_m: 50 },
};

const estado = { config: CONFIG_POR_DEFECTO, categoria: null, fotos: [], ubicacion: null, buscando: false, enviando: false, pasoActual: 1,
                 inicio: null };
const $ = (id) => document.getElementById(id);

// ---------- configuracion (se guarda para poder abrir sin internet) ----------
async function cargarConfiguracion() {
  try {
    estado.config = await obtenerConfiguracion();
    guardarJson("mcs.config", estado.config);
    pintarElAviso();             // puede haber cambiado el responsable o el plazo mientras se leía la copia guardada
  } catch (e) {
    // sin internet: se usa la copia guardada o la de por defecto
  }
}

// Identidad del participante: un codigo al azar y una llave secreta, guardados en este celular. Al abrir la app, si no
// estan (almacenamiento borrado), se piden al servidor, que los recuerda en una cookie propia. Recien si tampoco alli
// existen se crea una identidad nueva. Ademas se pide al navegador que no borre el almacenamiento por falta de espacio.
async function restaurarIdentidad() {
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* no es esencial */ }
  if (leerJson("mcs.participante", null) && leerJson("mcs.token", null)) return;
  try {
    const r = await recuperarParticipante();
    if (r && r.participante_id && r.token_participante) {
      guardarJson("mcs.participante", r.participante_id);
      guardarJson("mcs.token", r.token_participante);
    }
  } catch (e) {
    // sin internet o sin cookie: se seguira con un codigo nuevo cuando haga falta
  }
}

function tokenDeParticipante() {
  let token = leerJson("mcs.token", null);
  if (typeof token !== "string" || token.length < 16) {
    token = crearTokenParticipante();
    guardarJson("mcs.token", token);
  }
  return token;
}

function codigoDeParticipante() {
  let codigo = leerJson("mcs.participante", null);
  if (!codigo) {
    codigo = crearCodigoParticipante();
    guardarJson("mcs.participante", codigo);
  }
  return codigo;
}

// ---------- consentimiento: una vez por version del aviso ----------
const versionAviso = () => estado.config.consentimiento.version;
const hayConsentimiento = () => consentimientoVigente(leerJson("mcs.consentimiento", null), versionAviso());

const pintarElAviso = () => $("aviso-completo").replaceChildren(listaDelAviso(estado.config.consentimiento));

function mostrarBienvenida() {
  const anterior = leerJson("mcs.consentimiento", null);
  $("bienvenida-sobre").textContent = anterior ? "Actualizamos el aviso de privacidad" : "";
  $("bienvenida-sobre").hidden = !anterior;            // el nombre de la plataforma ya está en la cabecera
  pintarElAviso();
  $("bienvenida").hidden = false;
  $("zona-formulario").hidden = true;
  $("pantalla-exito").hidden = true;
  marcarPantalla();
}

function aceptarBienvenida() {
  guardarJson("mcs.consentimiento", { version: versionAviso(), fecha: new Date().toISOString() });
  $("bienvenida").hidden = true;
  mostrarPaso(1);
  // El permiso de ubicacion se pide aqui, justo despues de aceptar el aviso (que ya explica para que se usa), y no al
  // tocar un tipo de problema, donde la ventana del sistema aparece sin contexto. De paso el GPS empieza a afinar.
  obtenerSeguidor().iniciar();
}

// ---------- interfaz general ----------
function mostrarPaso(numero) {
  if (!hayConsentimiento()) { mostrarBienvenida(); return; }
  estado.pasoActual = numero;
  for (const n of [1, 2, 3]) $("paso-" + n).hidden = n !== numero;
  $("pantalla-exito").hidden = true;
  $("bienvenida").hidden = true;
  $("zona-formulario").hidden = false;
  document.querySelectorAll("#progreso li").forEach((li, i) => {
    li.classList.toggle("actual", i + 1 === numero);
    li.classList.toggle("hecho", i + 1 < numero);
  });
  marcarPantalla();
  const titulo = $("titulo-" + numero);
  titulo.focus({ preventScroll: true });
  window.scrollTo(0, 0);
  pantallaNueva();
  anotar({ vista: "reportar", paso: numero });
}

// Confirmar el lugar ocupa toda la pantalla: la cabecera y las pestañas se guardan mientras tanto
function marcarPantalla() {
  const aqui = !$("vista-reportar").hidden;
  document.body.classList.toggle("en-el-mapa", aqui && !$("zona-formulario").hidden && !$("paso-2").hidden);
  document.body.classList.toggle("en-asfalto", aqui && (!$("pantalla-exito").hidden || !$("bienvenida").hidden));
  barrasDelSistema();
}

// En la app instalada, la hora y la batería van sobre lo que haya arriba (asfalto o mapa) y los botones del celular sobre lo que haya abajo
function barrasDelSistema() {
  const c = window.Capacitor;
  if (!c || !c.isNativePlatform || !c.isNativePlatform()) return;
  const oscuro = document.documentElement.dataset.tema === "oscuro", hay = (clase) => document.body.classList.contains(clase);
  const poner = (bar, letraClara) => c.nativePromise("SystemBars", "setStyle", { bar, style: letraClara ? "DARK" : "LIGHT" }).catch(() => { /* se quedan como estaban */ });
  poner("StatusBar", oscuro || !hay("en-el-mapa"));
  poner("NavigationBar", oscuro || hay("en-asfalto"));
}
document.addEventListener("mcs-tema", barrasDelSistema);

// Lo que hay a la vista en la pestaña «Reportar», para que la flecha «atrás» sepa a dónde volver
const pantallaDeReportar = () => ($("pantalla-exito").hidden ? { vista: "reportar", paso: estado.pasoActual } : { vista: "reportar", listo: true });

// La flecha «atrás» (o «adelante») del navegador llegó a esta pantalla. Devuelve la que de verdad se puede mostrar: si el
// reporte ya se envió, «Revisa y envía» no existe y se empieza uno nuevo.
function aplicarPantalla(e) {
  if (!hayConsentimiento()) { irA("reportar", false); mostrarBienvenida(); return { vista: "reportar", paso: 1 }; }
  if (e.vista !== "reportar") { irA(e.vista, false); return e; }
  let paso = e.paso || 1;
  if (!estado.categoria || paso < 1) paso = 1;
  else if (paso === 3 && !estado.ubicacion) paso = 2;
  irA("reportar", false);
  mostrarPaso(paso);
  if (paso === 2) entrarAlPaso2();
  return { vista: "reportar", paso };
}

// Aviso que el Municipio escribe en Sistema → Ajustes (un feriado, un mantenimiento). Vacío = no se ve.
function pintarAvisoDelMunicipio() {
  const texto = (estado.config.municipio && estado.config.municipio.aviso) || "";
  $("aviso-municipio").hidden = !texto;
  $("aviso-municipio").lastElementChild.textContent = texto;
}

function mostrarAlerta(id, texto) {
  const caja = $(id);
  if (!texto) { caja.hidden = true; return; }
  caja.querySelector("p").textContent = texto;
  caja.hidden = false;
}

function actualizarRed() {
  const boton = $("estado-red");
  const pendientes = leerPendientes().length;
  const enLinea = navigator.onLine;
  boton.hidden = enLinea && pendientes === 0;          // solo se muestra cuando hay algo que contar
  boton.classList.toggle("sin-red", !enLinea);
  boton.classList.toggle("pendientes", pendientes > 0);
  if (pendientes > 0) {
    $("estado-red-texto").textContent = pendientes + (pendientes === 1 ? " pendiente" : " pendientes");
    boton.title = enLinea ? "Toca para enviar ahora" : "Se enviarán cuando vuelva internet";
  } else {
    $("estado-red-texto").textContent = enLinea ? "En línea" : "Sin conexión";
    boton.title = "";
  }
}

// ---------- paso 1: categoria, descripcion y foto ----------
function dibujarCategorias() {
  const contenedor = $("categorias");
  contenedor.replaceChildren();
  const visibles = estado.config.categorias.filter((c) => c.activo !== false);       // el Municipio puede apagar un tipo
  for (const categoria of visibles) {
    const etiqueta = document.createElement("label");
    etiqueta.className = "categoria c-" + categoria.id + (categoria.id === "otro" && visibles.length % 2 ? " ancha" : "");
    const entrada = document.createElement("input");
    entrada.type = "radio";
    entrada.name = "categoria";
    entrada.value = categoria.id;
    entrada.checked = estado.categoria === categoria.id;
    const contenido = document.createElement("span");
    contenido.className = "contenido";
    const icono = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icono.setAttribute("class", "icono");
    const uso = document.createElementNS("http://www.w3.org/2000/svg", "use");
    uso.setAttribute("href", "/iconos.svg#i-" + categoria.id);
    icono.append(uso);
    const nombre = document.createElement("strong");
    nombre.textContent = categoria.nombre;
    const ayuda = document.createElement("small");
    ayuda.textContent = categoria.ayuda;
    contenido.append(icono, nombre, ayuda);
    entrada.addEventListener("change", () => {
      estado.categoria = categoria.id;
      if (!estado.inicio) estado.inicio = Date.now();   // para medir cuanto tarda un reporte (facilidad de uso)
      mostrarAlerta("error-paso-1", "");
      if (navigator.vibrate) navigator.vibrate(8);
      actualizarNotasDeContenido();
      ubicacionEnSegundoPlano();   // el GPS empieza a afinar mientras la persona escribe o saca fotos
      $("detalles").hidden = false;
      tipoElegido(true);
    });
    // si se abrió «Cambiar» y se toca el mismo tipo, no hay cambio que avisar: también vuelve a los detalles
    entrada.addEventListener("click", () => { if (estado.categoria === categoria.id) tipoElegido(true); });
    etiqueta.append(entrada, contenido);
    contenedor.append(etiqueta);
  }
  tipoElegido(Boolean(estado.categoria));
  $("descripcion").maxLength = estado.config.captura.max_descripcion;
  $("contador-max").textContent = String(estado.config.captura.max_descripcion);
}

// Una decisión a la vez: al elegir el tipo queda solo ese, con «Cambiar», y debajo la foto y las palabras. Todo cabe sin bajar.
function tipoElegido(si) {
  $("paso-1").classList.toggle("elegido", si);
  for (const caja of $("categorias").children) caja.classList.toggle("elegida", caja.classList.contains("c-" + estado.categoria));
  $("cambiar-tipo").hidden = !si;
  $("detalles").hidden = !estado.categoria;
  $("siguiente-1").parentElement.hidden = !estado.categoria;
  if (si && window.innerWidth < 900) window.scrollTo(0, 0);      // la lista se plegó: se sigue leyendo desde arriba
}

// ---------- fotos (hasta 5) ----------
const maxFotos = () => estado.config.captura.max_fotos ?? 5;

function dibujarFotos() {
  const caja = $("fotos");
  const boton = $("boton-foto");
  caja.querySelectorAll(".foto-mini").forEach((n) => n.remove());
  estado.fotos.forEach((foto, i) => {
    const mini = el("div", { class: "foto-mini" },
      el("img", { src: foto.urlVistaPrevia, alt: "Foto " + (i + 1) + " del reporte" }),
      el("span", { class: "peso", text: formatearBytes(foto.bytes) }),
      el("button", { type: "button", class: "quitar", "aria-label": "Quitar la foto " + (i + 1), onclick: () => quitarFoto(i) }, icono("cerrar")));
    caja.insertBefore(mini, boton);
  });
  for (const id of ["titulo-fotos", "fotos", "nota-fotos"]) $(id).hidden = maxFotos() === 0;      // el Municipio puede no pedir fotos
  $("fotos-cuenta").textContent = estado.fotos.length + " de " + maxFotos();
  caja.classList.toggle("con-fotos", estado.fotos.length > 0);
  boton.hidden = estado.fotos.length >= maxFotos();
}

// Un solo boton para las fotos. Cada sistema hace lo que su gente espera:
// - iPhone/iPad: el propio sistema ya pregunta "Tomar foto / Fototeca / Elegir archivo", asi que se abre directo.
// - Android y otras pantallas tactiles: se muestran dos opciones (el selector de fotos de Android 14 ya no ofrece la camara).
// - Computador: se abren los archivos (ahi no hay camara que usar).
const esIos = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const esTactil = () => Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

function agregarFoto() {
  if (esIos() || !esTactil()) { $("archivo-foto").click(); return; }
  let menu = $("menu-fotos");
  if (!menu) { menu = el("dialog", { class: "hoja", id: "menu-fotos", "aria-label": "Agregar foto" }); document.body.append(menu); }
  const elegir = (id) => { menu.close(); $(id).click(); };
  menu.replaceChildren(el("div", { class: "hoja-caja" }, el("div", { class: "hoja-asa" }),
    el("div", { class: "menu-opciones" },
      el("h2", { text: "Agregar foto" }),
      el("button", { type: "button", class: "opcion-menu", onclick: () => elegir("camara-foto") }, icono("camara"), "Tomar foto"),
      el("button", { type: "button", class: "opcion-menu", onclick: () => elegir("archivo-foto") }, icono("foto-mas"), "Elegir de la galería"),
      el("button", { type: "button", class: "boton boton-texto", text: "Cancelar", onclick: () => menu.close() }))));
  menu.showModal();
}

async function elegirFoto(evento) {
  const archivos = Array.from(evento.target.files || []);
  evento.target.value = "";
  if (!archivos.length || $("boton-foto").classList.contains("cargando")) return;   // una tanda a la vez: no pasarse de 5
  mostrarAlerta("error-paso-1", "");
  const libres = maxFotos() - estado.fotos.length;
  if (archivos.length > libres) mostrarAlerta("error-paso-1", "Solo caben " + maxFotos() + " fotos por reporte; se agregaron las primeras " + libres + ".");
  const boton = $("boton-foto");
  boton.classList.add("cargando");
  for (const archivo of archivos.slice(0, Math.max(0, libres))) {
    try {
      estado.fotos.push(await reducirFoto(archivo, estado.config.captura.foto_max_lado_px, estado.config.captura.foto_calidad));
    } catch (e) {
      mostrarAlerta("error-paso-1", "No se pudo usar una de las fotos. Prueba con otra.");
    }
  }
  boton.classList.remove("cargando");
  dibujarFotos();
}

function quitarFoto(indice) {
  const [foto] = estado.fotos.splice(indice, 1);
  if (foto) URL.revokeObjectURL(foto.urlVistaPrevia);
  dibujarFotos();
  $("boton-foto").focus();
}

function quitarFotos() {
  for (const foto of estado.fotos) URL.revokeObjectURL(foto.urlVistaPrevia);
  estado.fotos = [];
  dibujarFotos();
}

// En "Otro" la descripcion o la foto son obligatorias; en las demas categorias siguen siendo opcionales
function actualizarNotasDeContenido() {
  const minimo = estado.config.captura.min_descripcion_otro || 8;
  const pide = estado.categoria === "otro", foto = pideFoto();
  $("descripcion-nota").textContent = pide ? (maxFotos() ? "(obligatorio si no hay foto)" : "(obligatorio)") : "(opcional)";
  $("foto-nota").textContent = foto ? "(hace falta al menos una)" : pide ? "(obligatoria si no escribes nada; hasta " + maxFotos() + ")" : "(opcional, hasta " + maxFotos() + ")";
  $("descripcion").placeholder = pide ? "Cuéntanos qué pasa (mínimo " + minimo + " letras)" : "Ej.: bache profundo frente a la entrada";
}

// el Municipio puede pedir una foto sí o sí en algunos tipos (Sistema → Ajustes)
const pideFoto = () => maxFotos() > 0 && (estado.config.foto_obligatoria || []).includes(estado.categoria);

function continuarPaso1() {
  if (!estado.categoria) {
    mostrarAlerta("error-paso-1", "Elige el tipo de problema para continuar.");
    return;
  }
  if (pideFoto() && !estado.fotos.length) {
    mostrarAlerta("error-paso-1", "Para este problema hace falta una foto. Así el Municipio sabe qué llevar.");
    $("boton-foto").scrollIntoView({ block: "center", behavior: "smooth" });
    return;
  }
  const faltaContenido = errorDeContenido(estado.categoria, $("descripcion").value, estado.fotos.length > 0, estado.config.captura.min_descripcion_otro || 8);
  $("descripcion").classList.toggle("campo-error", Boolean(faltaContenido));
  if (faltaContenido) {
    mostrarAlerta("error-paso-1", faltaContenido);
    $("descripcion").focus();
    return;
  }
  mostrarPaso(2);
  entrarAlPaso2();
}

// ---------- paso 2: confirmar el lugar ----------
function explicarErrorUbicacion(error) {
  if (error instanceof ErrorUbicacion) {
    if (error.codigo === "denegado") return "La app no tiene permiso para ver dónde estás.";
    if (error.codigo === "sin_soporte") return "Este navegador no puede ver dónde estás.";
    if (error.codigo === "no_disponible") return "No hay señal de GPS. Mira si la ubicación del celular está encendida.";
  }
  return "El GPS no respondió. Suele pasar bajo techo.";
}

// El permiso se pide al aceptar el aviso. El seguimiento del GPS empieza al elegir el tipo de problema (paso 1) y sigue mientras se completa ese paso. En el paso 2 se
// muestra lo que ya hay y se puede continuar apenas la precision es aceptable, sin esperar al objetivo.
let seguidor = null;
function obtenerSeguidor() {
  if (!seguidor) {
    seguidor = crearSeguidor({
      objetivoM: estado.config.captura.precision_objetivo_m,
      esperaMs: estado.config.captura.espera_gps_s * 1000,
      alCambiar: alCambiarUbicacion,
    });
  }
  return seguidor;
}

// "granted", "prompt", "denied" o "desconocido" (navegadores sin la API de permisos)
async function permisoDeUbicacion() {
  try {
    if (!navigator.permissions || !navigator.permissions.query) return "desconocido";
    return (await navigator.permissions.query({ name: "geolocation" })).state;
  } catch (e) { return "desconocido"; }
}

// Al elegir el tipo de problema el GPS empieza a afinar en silencio, pero solo si el permiso ya esta dado: si todavia
// hay que pedirlo, se pide en el paso "Dónde", que es donde la pregunta tiene sentido.
async function ubicacionEnSegundoPlano() {
  const permiso = await permisoDeUbicacion();
  if (permiso === "prompt" || permiso === "denied") return;   // denegado: el paso "Dónde" explica como activarlo
  const s = obtenerSeguidor(), e = s.estado();
  if (!e.buscando && (!e.mejor || e.mejor.precision > estado.config.captura.precision_objetivo_m || s.necesitaActualizar())) s.iniciar();
}

const ESPERA_PASO_2_MS = 4000;       // con un punto impreciso se espera un poco a que el GPS afine; después se puede seguir igual
let entroAlPaso2 = 0;
function entrarAlPaso2() {
  const s = obtenerSeguidor(), e = s.estado();
  entroAlPaso2 = Date.now();
  if (!estado.ubicacion || !estado.ubicacion.ajustada) {
    // si el GPS se detuvo con poca precision (por ejemplo, porque la persona estaba bajo techo al escribir), se le da otra
    // oportunidad sola al llegar a este paso, sin que tenga que tocar nada; se conserva el mejor punto que ya habia
    const pobre = e.mejor && e.mejor.precision > estado.config.captura.precision_objetivo_m;
    if (!e.buscando && (!e.mejor || s.necesitaActualizar() || pobre)) s.iniciar();
  }
  pintarUbicacion(s.estado());
  setTimeout(() => { if (enPaso2()) pintarUbicacion(s.estado()); }, ESPERA_PASO_2_MS + 50);
}
const enPaso2 = () => estado.pasoActual === 2 && !$("paso-2").hidden && !$("vista-reportar").hidden;

function alCambiarUbicacion(e) {
  if (e.mejor) precargarMosaicos(e.mejor.lat, e.mejor.lon, e.mejor.precision > 60 ? ZOOM_INICIAL - 1 : ZOOM_INICIAL);
  // mientras la persona no haya movido el pin a mano, el punto sigue al mejor GPS
  if (e.mejor && !(estado.ubicacion && estado.ubicacion.ajustada)) {
    estado.ubicacion = { ...e.mejor, gps: { lat: e.mejor.lat, lon: e.mejor.lon }, ajustada: false };
  }
  if (enPaso2()) pintarUbicacion(e);
}

// Todo lo que dice este paso sale de aquí: el mapa, el botón del GPS y si ya se puede seguir
let relojBusqueda = null, moviendoMapa = false;
function pintarUbicacion(e) {
  const u = estado.ubicacion, boton = $("boton-ubicacion"), { precision_aceptable_m: aceptable, espera_gps_s: total } = estado.config.captura;
  clearInterval(relojBusqueda);
  minimapa.mostrar(e.mejor ? { lat: e.mejor.lat, lon: e.mejor.lon, precision: e.mejor.precision } : null, u && u.ajustada ? u : null);
  const impreciso = Boolean(u && !u.ajustada && u.precision > aceptable);
  minimapa.pista(!u ? (e.buscando ? "Buscando dónde estás…" : "Mueve el mapa hasta el lugar") : impreciso ? (e.buscando ? "Afinando tu ubicación…" : "Tu GPS está impreciso: mueve el mapa hasta el lugar")
    : u.ajustada ? "" : "Mueve el mapa si no es aquí");
  // el botón del GPS solo aparece cuando sirve de algo: si falló o si quedó impreciso
  boton.hidden = !(estado.buscandoDeNuevo && e.buscando) && (e.buscando || (u ? !impreciso : false));
  boton.disabled = Boolean(e.buscando);
  boton.classList.toggle("cargando", Boolean(e.buscando));
  const texto = () => (e.buscando ? "Buscando… " + Math.max(0, total - Math.floor((seguidor ? seguidor.tiempoBuscando : 0) / 1000)) + " s" : u ? "Buscar otra vez" : "Intentar con el GPS");
  boton.lastElementChild.textContent = texto();
  if (e.buscando) relojBusqueda = setInterval(() => { if (enPaso2()) boton.lastElementChild.textContent = texto(); else clearInterval(relojBusqueda); }, 1000);
  else estado.buscandoDeNuevo = false;
  $("siguiente-2").disabled = moviendoMapa || !u || (impreciso && e.buscando && Date.now() - entroAlPaso2 < ESPERA_PASO_2_MS);
  if (u && !moviendoMapa) pedirDireccion();
  pintarLugar(e);
}

function pintarLugar(e = obtenerSeguidor().estado()) {
  const u = estado.ubicacion, antes = $("lugar-antes"), titulo = $("titulo-2"), despues = $("lugar-despues");
  const poner = (a, t, d, malo = false) => {
    if (antes.textContent !== a) antes.textContent = a;
    if (titulo.textContent !== t) titulo.textContent = t;
    if (despues.textContent !== d) despues.textContent = d;
    despues.classList.toggle("lugar-fuera", malo);
  };
  if (moviendoMapa) { poner("El reporte queda en", "Buscando la calle…", ""); return; }
  if (!u) {
    if (e.buscando) poner("", "Buscando dónde estás", "También puedes mover el mapa hasta el lugar.");
    else poner("", "Mueve el mapa hasta el lugar", e.error ? explicarErrorUbicacion(e.error) : "Deja el pin justo donde está el problema.");
    return;
  }
  const fuera = !dentroDelArea(u.lat, u.lon, estado.config), [calle, resto] = partirDireccion(estado.direccion), parroquia = estado.parroquia ? "Parroquia " + estado.parroquia : "";
  const lugar = !parroquia || resto.toLowerCase().includes(estado.parroquia.toLowerCase()) ? resto : [resto, resto && parroquia ? parroquia.toLowerCase().slice(0, 1) + parroquia.slice(1) : parroquia].filter(Boolean).join(", ");
  const detalle = fuera ? "Está fuera de las parroquias de Loja" : calle ? lugar : "Mira que el pin esté en el lugar.";
  if (buscandoCalle && !calle) poner("El reporte queda en", "Buscando la calle…", fuera ? detalle : parroquia, fuera);
  else poner("El reporte queda en", calle || parroquia || "Este punto del mapa", detalle, fuera);
}

// Sin permiso, insistir no sirve de nada: se explica dónde se da, según el celular
async function intentarConElGps() {
  const e = obtenerSeguidor().estado();
  if (e.error && e.error.codigo === "denegado" && await permisoDeUbicacion() !== "prompt" && !await confirmar({ titulo: "Falta el permiso de ubicación",
    texto: ayudaPermisoUbicacion(esIos() ? "ios" : detectarPlataforma(navigator.userAgent), detectarCanal(window)), boton: "Ya lo di", cancelar: "Muevo el mapa" })) return;
  buscarUbicacion();
}

// Pide una lectura fresca al GPS. Lo corregido a mano se descarta (lo pidió la persona), pero el último punto del GPS sigue en el
// mapa hasta que llegue uno nuevo.
function buscarUbicacion() {
  const s = obtenerSeguidor(), mejor = s.estado().mejor;
  estado.buscandoDeNuevo = true;
  estado.ubicacion = mejor ? { ...mejor, gps: { lat: mejor.lat, lon: mejor.lon }, ajustada: false } : null;
  minimapa.alGps();
  s.detener();
  s.iniciar({ reiniciar: true });
  pintarUbicacion(s.estado());
}

// ---------- paso 3: revisar y enviar ----------
function nombreDeCategoria(id) {
  return tipoEnFrase(estado.config.categorias.find((x) => x.id === id));
}

// Antes de seguir con un punto que el Municipio no atiende: se dice claro y la persona decide
function preguntarFueraDelArea() {
  const revisan = estado.config.area && estado.config.area.fuera === "revisar";
  return confirmar({ titulo: "Este punto está fuera de Loja",
    texto: "Está fuera de las parroquias urbanas de Loja" + (revisan ? ". Puedes enviarlo: una persona del Municipio revisará si lo puede atender." : " y el Municipio no podrá atenderlo.") +
      " Si el pin no está bien puesto, muévelo en el mapa.",
    boton: "Enviarlo igual", cancelar: "Mover el pin" });
}

async function continuarPaso2() {
  if (!estado.ubicacion) return;
  if (!dentroDelArea(estado.ubicacion.lat, estado.ubicacion.lon, estado.config) && !await preguntarFueraDelArea()) {
    return;
  }
  obtenerSeguidor().detener();   // se usa el mejor punto hasta ahora y se apaga el GPS
  const descripcion = $("descripcion").value.trim();
  const u = estado.ubicacion;
  const dentro = dentroDelArea(u.lat, u.lon, estado.config), [calle] = partirDireccion(estado.direccion);
  const otras = estado.fotos.slice(1);
  $("resumen").replaceChildren(...[
    el("div", { class: "constancia-foto" }, fotoDeConstancia(estado.fotos.length ? estado.fotos[0].urlVistaPrevia : null, estado.categoria, "Foto 1")),
    otras.length ? el("div", { class: "resumen-fotos" }, ...otras.map((f, i) => el("img", { src: f.urlVistaPrevia, alt: "Foto " + (i + 2) }))) : null,
    el("strong", { class: "resumen-problema", text: nombreDeCategoria(estado.categoria) }),
    descripcion ? el("p", { class: "resumen-texto", text: "«" + descripcion + "»" }) : null,
    el("p", { class: "resumen-lugar" }, icono("pin"), el("span", { text: !dentro ? "Fuera de las parroquias de Loja" : calle || (estado.parroquia ? "Parroquia " + estado.parroquia : "Lugar marcado en el mapa") })),
    $("referencia").value.trim() ? el("p", { class: "resumen-texto" }, el("small", { text: "Cómo encontrarlo: " }), $("referencia").value.trim()) : null,
  ].filter(Boolean));     // replaceChildren escribiria "null" como texto
  mostrarAlerta("aviso-similar", "");
  mostrarAlerta("aviso-zona", "");
  mostrarAlerta("error-paso-3", "");
  ofrecerElPropio(null);
  mostrarPaso(3);
  if (navigator.onLine) {
    try {
      const r = await buscarSimilares(u.lat, u.lon, estado.categoria, leerJson("mcs.participante", null), leerJson("mcs.token", null));
      if (estado.ubicacion !== u || estado.pasoActual !== 3) return;          // la persona ya volvió atrás o cambió el punto
      if (r.propio) {
        ofrecerElPropio(r.propio);
      } else if (r.similares > 0) {
        const ya = r.confirmaciones > 0 ? " y ya lo apoyan " + (r.confirmaciones + 1) + " personas" : "";
        const donde = r.mas_cercano_m < 5 ? "en este mismo punto" : "a unos " + r.mas_cercano_m + " m de aquí";
        mostrarAlerta("aviso-similar", "Alguien ya reportó esto " + donde + ya + ". ¿Quieres apoyarlo? Si es el mismo problema, " +
                      "tu reporte se suma como apoyo y ayuda a que se atienda antes.");
        $("boton-enviar").textContent = "Apoyar este reporte";
      } else if (r.zona && r.zona.concurrida) {
        // los umbrales los decide el servidor segun la configuracion del administrador
        mostrarAlerta("aviso-zona", "Ya hay muchos reportes en esta zona: " + r.zona.personas + " personas a menos de " + r.zona.radio_m +
                      " m " + textoDeMinutos(r.zona.minutos) + ". ¿Es un problema distinto? Si es el mismo, envíalo igual: suma como confirmación.");
      }
    } catch (e) {
      // el aviso es opcional: si falla, se ignora
    }
  }
}

// La misma persona vuelve a reportar lo suyo: no se le ofrece «apoyarse» a sí misma, se la lleva al reporte que ya hizo.
// Igual puede enviarlo (por ejemplo, con una foto nueva).
function ofrecerElPropio(propio) {
  const boton = $("boton-enviar"), ver = $("ver-propio");
  ver.hidden = !propio;
  boton.classList.toggle("boton-primario", !propio);
  boton.classList.toggle("boton-secundario", Boolean(propio));
  boton.textContent = propio ? "Enviar de todas formas" : "Enviar reporte";
  if (!propio) return;
  const min = Math.max(0, (Date.now() - new Date(propio.fecha).getTime()) / 60000);
  const cuando = min < 60 ? "hace un momento" : min < 1440 ? "hoy" : "hace " + (Math.round(min / 1440) === 1 ? "un día" : Math.round(min / 1440) + " días");
  mostrarAlerta("aviso-similar", "Ya reportaste esto " + cuando + ". Es tu reporte #" + propio.id + " y sigue abierto: no hace falta enviarlo otra vez.");
  ver.textContent = "Ver mi reporte #" + propio.id;
  ver.onclick = () => irA("mis").then(() => participante.abrirPorNumero(propio.id));
}

function armarReporte() {
  const u = estado.ubicacion;
  const ajuste = u.ajustada && u.gps ? distanciaM(u.gps, u) : 0;
  return {
    id_cliente: crearUuid(),
    participante_id: codigoDeParticipante(),
    categoria: estado.categoria,
    descripcion: $("descripcion").value.trim(),
    referencia: $("referencia").value.trim(),
    lat: estado.ubicacion.lat,
    lon: estado.ubicacion.lon,
    precision_m: estado.ubicacion.precision,
    fecha_dispositivo: new Date().toISOString(),   // momento del reporte (el GPS pudo afinarse un rato antes)
    plataforma: detectarPlataforma(navigator.userAgent),
    navegador: navigator.userAgent.slice(0, 150),
    consentimiento: true,
    consentimiento_version: (leerJson("mcs.consentimiento", null) || {}).version || versionAviso(),
    fotos_base64: estado.fotos.map((f) => f.base64),
    ubicacion_ajustada: Boolean(estado.ubicacion.ajustada),
    velocidad_ms: estado.ubicacion.velocidad ?? null,
    duracion_s: estado.inicio ? Math.min(86400, Math.round((Date.now() - estado.inicio) / 1000)) : null,
    ajuste_m: Math.round(ajuste * 10) / 10,
    canal: detectarCanal(window),
    version_app: VERSION_APP,
  };
}

function enviarAhora(datos) {
  return enviarReporte(datos, tokenDeParticipante());
}

// Qué pasó con el reporte, dicho según lo que hizo el servidor con él: [título, texto, número que se muestra]
function textoDeExito(r) {
  if (r.resultado === "apoyo") return ["Sumaste tu apoyo", (r.personas > 1 ? "Ya son " + r.personas + " personas. " : "") + "Eso ayuda a que lo atiendan antes.", r.problema];
  if (r.resultado === "repetido") return ["Ya lo teníamos", r.problema_propio ? "Lo contamos en el reporte que ya habías enviado." : "Ya habías reportado este problema.", r.problema || r.id];
  if (r.resultado === "fuera_de_area") {
    const revisan = estado.config.area && estado.config.area.fuera === "revisar";
    return ["Quedó guardado", "Está fuera de las parroquias urbanas de Loja" + (revisan ? ": una persona del Municipio verá si lo puede atender." : " y el Municipio no podrá atenderlo."), r.id];
  }
  return ["Listo, ya lo tiene el Municipio", "No tienes que hacer nada más.", r.id];
}

// Lo que sigue, en tres pasos. No se promete un día: solo lo que suelen tardar, y solo si hay casos de sobra para decirlo.
function pasosDespuesDeEnviar(guardado, r) {
  if (!guardado && r.resultado === "fuera_de_area") return null;
  const enCamino = !guardado && r.atencion === "en_atencion", hora = new Date().toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return listaDePasos([
    guardado ? { estado: "ahora", titulo: "Se envía solo", detalle: "Cuando vuelva la señal" } : { estado: "hecho", titulo: "Lo recibió el Municipio", detalle: "Hoy, " + hora },
    { estado: guardado ? "falta" : "ahora", titulo: enCamino ? "Una cuadrilla ya va al lugar" : "Una cuadrilla va al lugar", detalle: guardado ? "" : textoDeTarda(r.tarda) },
    { estado: "falta", titulo: "Te mostramos cómo quedó", detalle: "En «Mis reportes»" },
  ]);
}

let recienEnviado = null;              // el reporte que abre «Ver mi reporte»
function mostrarExito(guardadoEnElCelular, respuesta, enviado) {
  $("zona-formulario").hidden = true;
  const pantalla = $("pantalla-exito");
  pantalla.hidden = false;
  pantalla.classList.toggle("guardado", guardadoEnElCelular);
  const [titulo, texto, numero] = guardadoEnElCelular
    ? ["Guardado en tu celular", enviado.conSenal ? "Ahora hay muchos envíos. El tuyo sale solo en un rato; no hace falta que lo repitas." : "No hay señal. Se envía solo cuando vuelva; no hace falta que lo repitas.", null] : textoDeExito(respuesta);
  recienEnviado = guardadoEnElCelular ? null : respuesta.id;
  $("titulo-exito").textContent = titulo;
  // la constancia: qué, dónde y su número. La foto en grande es la prueba de que se envió lo que se quería enviar
  $("exito-foto").replaceChildren(fotoDeConstancia(enviado.foto, enviado.categoria, "La foto que enviaste"));
  $("exito-texto").textContent = nombreDeCategoria(enviado.categoria) + (enviado.lugar ? " en " + enviado.lugar.replace(/^Parroquia/, "la parroquia") : "") + ". " + texto;
  $("exito-placa").hidden = !numero;
  $("exito-placa").textContent = "#" + (numero || "");
  $("exito-placa").setAttribute("aria-label", "Reporte número " + numero);
  $("exito-pasos").replaceChildren(...[pasosDespuesDeEnviar(guardadoEnElCelular, respuesta)].filter(Boolean));
  $("ver-mis").textContent = guardadoEnElCelular ? "Ver mis reportes" : "Ver mi reporte";
  marcarPantalla();
  $("titulo-exito").focus({ preventScroll: true });
  window.scrollTo(0, 0);
  pantallaNueva();
  reemplazar({ vista: "reportar", listo: true });        // con «atrás» no se vuelve a un formulario que ya se envió
}

async function enviar() {
  if (estado.enviando) return;
  mostrarAlerta("error-paso-3", "");
  if (!hayConsentimiento()) { mostrarBienvenida(); return; }
  estado.enviando = true;
  const boton = $("boton-enviar");
  boton.disabled = true;
  boton.classList.add("cargando");
  await identidadLista;            // nunca se crea un codigo nuevo si el servidor todavia puede devolver el de antes
  const datos = armarReporte();
  // lo que se muestra después: el formulario se vacía al enviar
  const [calle] = partirDireccion(estado.direccion), primera = datos.fotos_base64[0];
  const enviado = { categoria: datos.categoria, foto: primera ? "data:image/jpeg;base64," + primera.replace(/^data:[^,]*,/, "") : null,
    lugar: calle || (estado.parroquia ? "Parroquia " + estado.parroquia : "") };
  try {
    if (!navigator.onLine) throw new ErrorApi("Sin conexión", 0, "sin_conexion");
    const respuesta = await enviarAhora(datos);
    reiniciarFormulario();
    mostrarExito(false, respuesta, enviado);
  } catch (error) {
    // sin señal, con el servidor caído o con demasiados envíos a la vez (429): se guarda y se manda solo después
    const despues = error instanceof ErrorApi && (error.estado === 0 || error.estado >= 500 || error.estado === 429);
    if (despues) {
      if (await agregarPendiente(datos)) {
        reiniciarFormulario();
        mostrarExito(true, null, { ...enviado, conSenal: error.estado > 0 });
      } else {
        mostrarAlerta("error-paso-3", "No hay conexión y tu celular no pudo guardar el reporte. Inténtalo de nuevo cuando tengas internet.");
      }
    } else {
      mostrarAlerta("error-paso-3", error.message || "No se pudo enviar el reporte.");
    }
  } finally {
    estado.enviando = false;
    boton.disabled = false;
    boton.classList.remove("cargando");
    actualizarRed();
  }
}

function reiniciarFormulario() {
  estado.categoria = null;
  estado.inicio = null;
  estado.ubicacion = null;
  quitarFotos();
  document.querySelectorAll('input[name="categoria"]').forEach((r) => { r.checked = false; });
  $("descripcion").value = "";
  $("referencia").value = "";
  olvidarDireccion();
  $("descripcion").classList.remove("campo-error");
  $("contador").textContent = "0";
  actualizarNotasDeContenido();
  tipoElegido(false);
  if (seguidor) seguidor.olvidar();
  estado.buscandoDeNuevo = false;
  clearInterval(relojBusqueda);
  minimapa.ocultar();
  $("siguiente-2").disabled = true;
}

// ---------- envio de pendientes ----------
let vaciando = false;
async function vaciarPendientes() {
  if (vaciando) return;                        // nunca dos envios de la cola a la vez
  if (!navigator.onLine || leerPendientes().length === 0) { actualizarRed(); return; }
  vaciando = true;
  let r = null;
  try { await identidadLista; r = await enviarPendientes(enviarAhora); } finally { vaciando = false; actualizarRed(); }
  if (r.enviados) aviso(r.enviados === 1 ? "Tu reporte guardado ya se envió." : "Tus " + r.enviados + " reportes guardados ya se enviaron.");
  if (r.descartados) aviso(r.descartados === 1 ? "Un reporte guardado no se pudo enviar: el servidor no lo aceptó." : r.descartados + " reportes guardados no se pudieron enviar: el servidor no los aceptó.", "error");
  if (r.enviados || r.descartados) actualizarMisReportes();
}

// si «Mis reportes» está abierta, se pone al día sola (volvió internet o se envió lo que estaba en espera)
function actualizarMisReportes() {
  if (participante && !$("vista-mis").hidden) participante.cargarMisReportes();
}

// ---------- arranque ----------
const minimapa = crearMinimapa($("minimapa"), (c) => {
  if (c.ajustada && seguidor) seguidor.detener();   // la persona eligio el punto: el GPS ya no lo mueve
  estado.ubicacion = estado.ubicacion ? { ...estado.ubicacion, lat: c.lat, lon: c.lon, ajustada: c.ajustada }
    : { lat: c.lat, lon: c.lon, precision: null, velocidad: null, gps: null, ajustada: true };       // sin GPS: el lugar lo puso la persona
}, {
  alVolver: () => $("atras-2").click(),
  alUbicar: (corregido) => {
    const e = obtenerSeguidor().estado();
    if (corregido && e.mejor && e.mejor.precision <= estado.config.captura.precision_aceptable_m && !seguidor.necesitaActualizar()) {
      estado.ubicacion = { ...e.mejor, gps: { lat: e.mejor.lat, lon: e.mejor.lon }, ajustada: false };
      minimapa.alGps();
      pintarUbicacion(e);
    } else intentarConElGps();
  },
  alMover: (si) => { if (si === moviendoMapa) return; moviendoMapa = si; if (enPaso2()) { if (si) { $("siguiente-2").disabled = true; olvidarDireccion(); pintarLugar(); } else pintarUbicacion(obtenerSeguidor().estado()); } },
});

// La esquina y la parroquia del punto: ayudan a confirmar que es el lugar. Se piden cuando el mapa deja de moverse; si no hay
// internet o el servidor no las sabe, se puede seguir igual.
let relojDireccion = null, ultimaDireccion = "", buscandoCalle = false;
const claveDelPunto = (u) => u.lat.toFixed(4) + "," + u.lon.toFixed(4);
function olvidarDireccion() { clearTimeout(relojDireccion); ultimaDireccion = ""; buscandoCalle = false; estado.direccion = ""; estado.parroquia = ""; }
function pedirDireccion() {
  const u = estado.ubicacion, clave = u ? claveDelPunto(u) : "";
  if (!u || clave === ultimaDireccion) return;
  clearTimeout(relojDireccion);
  if (!navigator.onLine) { olvidarDireccion(); return; }
  buscandoCalle = !estado.direccion;
  relojDireccion = setTimeout(async () => {
    const mia = () => estado.ubicacion && claveDelPunto(estado.ubicacion) === clave && !moviendoMapa;
    let r = null;
    try { r = await direccionAproximada(u.lat, u.lon); } catch (e) { /* sin calle: se muestra la parroquia o el punto */ }
    if (!mia()) return;
    ultimaDireccion = clave; buscandoCalle = false;
    estado.direccion = (r && r.direccion) || ""; estado.parroquia = (r && r.parroquia) || "";
    if (enPaso2()) pintarLugar();
  }, 350);
}

// ---------- pestañas: Reportar / Mis reportes / Ayuda ----------
let participante = null;
let transparencia = null;
async function mostrarCiudad() {
  if (!transparencia) {
    const { crearTransparencia } = await import("./transparencia.js");    // se carga solo si la persona abre la pestaña
    transparencia = crearTransparencia(estado.config);
    $("vista-ciudad").replaceChildren(transparencia.elemento);
  }
  transparencia.mostrar();
}

// la pestaña «Ciudad» aparece solo si el servidor tiene encendido el mapa publico
function pestanaCiudad() {
  const activo = Boolean(estado.config && estado.config.mapa_publico && estado.config.mapa_publico.activo);
  $("pestana-ciudad").hidden = !activo;
}

// Cambiar de pestaña es inmediato: se muestra la vista y se sube al inicio sin animacion (la animacion larga hacia
// sentir lenta la app). Devuelve una promesa que se cumple cuando la vista ya tiene su contenido dibujado.
function irA(vista, nueva = true) {
  if (vista === "ciudad" && $("pestana-ciudad").hidden) vista = "reportar";
  for (const nombre of ["reportar", "ciudad", "mis", "ayuda"]) $("vista-" + nombre).hidden = nombre !== vista;
  marcarPantalla();
  if (vista === "ciudad") mostrarCiudad(); else if (transparencia) transparencia.ocultar();
  document.querySelectorAll(".pestanas button").forEach((b) => b.toggleAttribute("aria-current", b.dataset.vista === vista));
  document.querySelectorAll(".pestanas button").forEach((b) => { if (b.dataset.vista === vista) b.setAttribute("aria-current", "page"); });
  window.scrollTo(0, 0);
  if (nueva) anotar(vista === "reportar" ? pantallaDeReportar() : { vista });
  if (vista === "mis") return identidadLista.then(() => participante.cargarMisReportes());
  if (vista === "ayuda") return identidadLista.then(() => participante.pintarAyuda());
  return Promise.resolve();
}

// Lleva a una parte de una pestaña (por ejemplo, «Tu privacidad» dentro de Ayuda). Espera a que la pestaña este dibujada
// y a que el navegador acomode todo antes de desplazarse: si no, el salto quedaba a medias o pasado. Al llegar, la tarjeta
// se marca un momento para que se vea donde se aterrizo.
async function irAParte(vista, id) {
  await irA(vista);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const destino = $(id);
  if (!destino) return;
  if (destino.tagName === "DETAILS") destino.open = true;
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  destino.scrollIntoView({ block: "start", behavior: quieto ? "auto" : "smooth" });
  destino.classList.remove("destacada"); void destino.offsetWidth; destino.classList.add("destacada");
  const titulo = destino.querySelector("summary, h2");
  if (titulo) { if (titulo.tagName !== "SUMMARY") titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
}

let identidadLista = Promise.resolve();

// En la app de Android, el botón o el gesto de «atrás» recorre las pantallas igual que en la web; en la primera, minimiza
// la app como hacen las demás (sin esto se cerraba desde cualquier pantalla y se perdía lo escrito).
function botonAtrasDeAndroid() {
  const c = window.Capacitor;
  if (!c || !c.isNativePlatform || !c.isNativePlatform() || c.getPlatform() !== "android" || !c.addListener) return;
  c.addListener("App", "backButton", (datos) => { if (datos && datos.canGoBack) history.back(); else c.nativePromise("App", "minimizeApp"); });
}

// Los atajos con el dedo son solo de la app instalada; en el navegador, que ya tiene los suyos, todo va con botones.
// Se pueden apagar en Ayuda (a quien le tiembla la mano le estorban).
const conGestos = () => detectarCanal(window) !== "web" && leerJson("mcs.gestos", true) !== false;
const marcarGestos = () => document.body.classList.toggle("con-gestos", conGestos());
function prepararGestos() {
  if (detectarCanal(window) === "web") return;
  gestosActivosSi(conGestos);
  marcarGestos();
  alAbrirHoja.hacer = arrastrarParaCerrar;
  const visible = () => ["reportar", "ciudad", "mis", "ayuda"].find((v) => !$("vista-" + v).hidden);
  const enMedioDeUnReporte = () => visible() === "reportar" && !$("zona-formulario").hidden && estado.pasoActual > 1;
  const vecina = (hacia) => {
    if (!hayConsentimiento()) return null;
    const orden = [...document.querySelectorAll(".pestanas button:not([hidden])")].map((b) => b.dataset.vista);
    return orden[orden.indexOf(visible()) + (hacia === "izquierda" ? 1 : -1)] || null;
  };
  deslizarParaActualizar($("contenido"), () => {
    const v = visible();
    if (v === "mis") return () => participante.cargarMisReportes(true);
    if (v === "ciudad" && transparencia) return () => transparencia.actualizar();
    return null;
  }, () => guardarJson("mcs.sabe-actualizar", true));
  // En medio de un reporte solo se vuelve al paso anterior: avanzar y enviar se hacen con el botón, a propósito
  deslizarALosLados(document.body, {          // toda la pantalla: también el espacio vacío debajo de una lista corta
    lienzo: () => (enMedioDeUnReporte() ? $("paso-" + estado.pasoActual) : $("vista-" + visible())),
    puede: (hacia) => (enMedioDeUnReporte() ? hacia === "derecha" : Boolean(vecina(hacia))),
    hacer: (hacia) => { if (enMedioDeUnReporte()) $("atras-" + estado.pasoActual).click(); else irA(vecina(hacia)); },
  });
  const c = window.Capacitor;
  if (c && c.isNativePlatform && c.isNativePlatform() && c.getPlatform() === "ios") volverDesdeElBorde(() => history.back());
}

// Quien toca dos veces seguidas «Continuar» no se salta el paso siguiente: al cambiar de pantalla, los toques se
// ignoran un instante.
let cambioDePantalla = 0;
const pantallaNueva = () => { cambioDePantalla = performance.now(); };
document.addEventListener("click", (e) => {
  if (e.isTrusted && performance.now() - cambioDePantalla < 380 && e.target.closest(".acciones, .enviado, .bienvenida, .lugar-hoja")) { e.preventDefault(); e.stopPropagation(); }
}, true);

async function iniciar() {
  if (await alAbrir()) await new Promise((sigue) => setTimeout(sigue, 6000));      // se recarga con la versión nueva; si no pasara, la app sigue
  identidadLista = restaurarIdentidad();   // en paralelo: la pantalla no espera a la red
  participante = iniciarParticipante({
    config: () => estado.config, codigo: codigoDeParticipante, token: tokenDeParticipante, pendientes: () => leerPendientes().length, irA,
    conGestos, usarGestos: (si) => { guardarJson("mcs.gestos", si); marcarGestos(); },
    restaurar: (codigo, token) => { guardarJson("mcs.participante", codigo); guardarJson("mcs.token", token); },
    olvidarCodigo: () => {
      try { for (const k of ["mcs.participante", "mcs.token", "mcs.consentimiento"]) localStorage.removeItem(k); } catch (e) { /* sin permiso */ }
      borrarCola();
      mostrarBienvenida();
    },
  });
  document.querySelectorAll(".pestanas button").forEach((b) => b.addEventListener("click", () => irA(b.dataset.vista)));
  $("ver-mis").addEventListener("click", () => irA("mis").then(() => { if (recienEnviado) participante.abrirPorNumero(recienEnviado); }));
  iniciarTeclado();
  vigilarFluidez();
  dibujarCategorias();
  dibujarFotos();
  await iniciarCola();
  actualizarRed();

  $("descripcion").addEventListener("input", (e) => {
    $("contador").textContent = String(e.target.value.length);
    if (e.target.classList.contains("campo-error")) { e.target.classList.remove("campo-error"); mostrarAlerta("error-paso-1", ""); }
  });
  $("cambiar-tipo").addEventListener("click", () => { tipoElegido(false); window.scrollTo(0, 0); });
  $("boton-foto").addEventListener("click", agregarFoto);
  $("archivo-foto").addEventListener("change", elegirFoto);
  $("camara-foto").addEventListener("change", elegirFoto);
  $("siguiente-1").addEventListener("click", continuarPaso1);
  $("boton-ubicacion").addEventListener("click", intentarConElGps);
  $("referencia").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
  $("atras-2").addEventListener("click", () => volverA({ vista: "reportar", paso: 1 }, () => mostrarPaso(1)));
  $("siguiente-2").addEventListener("click", continuarPaso2);
  $("atras-3").addEventListener("click", () => volverA({ vista: "reportar", paso: 2 }, () => mostrarPaso(2)));
  $("boton-enviar").addEventListener("click", enviar);
  $("otro-reporte").addEventListener("click", () => mostrarPaso(1));
  $("aceptar-bienvenida").addEventListener("click", aceptarBienvenida);
  $("ver-privacidad").addEventListener("click", () => irAParte("ayuda", "caja-privacidad"));
  $("estado-red").addEventListener("click", vaciarPendientes);
  window.addEventListener("online", () => { if (leerPendientes().length) vaciarPendientes(); else { actualizarRed(); actualizarMisReportes(); } });
  // si el servidor estaba dormido o fallo un envio, se reintenta solo cada minuto y al volver a la app
  setInterval(() => { if (!document.hidden && leerPendientes().length) vaciarPendientes(); }, 60000);
  window.addEventListener("offline", actualizarRed);
  // si la app pasa a segundo plano se apaga el GPS (bateria); al volver al paso 2 se retoma
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && leerPendientes().length) vaciarPendientes();
    if (!seguidor) return;
    if (document.hidden) seguidor.detener();
    else if (estado.pasoActual === 2 && !$("paso-2").hidden && !(estado.ubicacion && estado.ubicacion.ajustada)) entrarAlPaso2();
  });

  // El service worker es solo para la web (PWA). En las apps Android/iOS (Capacitor) los archivos ya viven en el celular.
  if ("serviceWorker" in navigator && !window.Capacitor && location.protocol === "https:" && location.hostname !== "localhost") {
    navigator.serviceWorker.register("sw.js").catch(() => { /* la app funciona igual sin service worker */ });
  }

  // primero con la configuracion guardada (o la de fabrica): la app se usa al instante aunque el servidor este dormido
  const guardada = leerJson("mcs.config", null);
  if (guardada) estado.config = { ...CONFIG_POR_DEFECTO, ...guardada };    // una copia vieja puede no traer todo
  iniciarNavegacion({ vista: "reportar", paso: 1 }, aplicarPantalla);
  botonAtrasDeAndroid();
  prepararGestos();
  pintarAvisoDelMunicipio();
  addEventListener("servidor-despertando", () => aviso("Conectando con el servidor. La primera vez del día puede tardar hasta un minuto.", "info"));
  pestanaCiudad();
  dibujarCategorias();
  if (hayConsentimiento()) {
    mostrarPaso(1);
    ubicacionEnSegundoPlano();     // si el permiso ya esta dado, el GPS afina desde que se abre la app (se apaga solo al llegar)
  } else mostrarBienvenida();
  iniciarActualizaciones(() => Boolean(estado.categoria || estado.fotos.length || $("descripcion").value.trim()));
  const antes = JSON.stringify(estado.config.categorias);
  await cargarConfiguracion();
  pintarAvisoDelMunicipio();
  pestanaCiudad();
  if (JSON.stringify(estado.config.categorias) !== antes) dibujarCategorias();
  dibujarFotos();
  if (!hayConsentimiento() && !$("zona-formulario").hidden) mostrarBienvenida();   // cambio la version del aviso
  await identidadLista;
  await vaciarPendientes();
}

iniciar();
