// Formulario del participante: coordina los tres pasos
import { ErrorApi, buscarSimilares, direccionAproximada, enviarReporte, obtenerConfiguracion, recuperarParticipante } from "./api.js";
import { agregarPendiente, borrarCola, enviarPendientes, iniciarCola, leerPendientes } from "./cola.js";
import { reducirFoto } from "./foto.js";
import { ErrorUbicacion, crearSeguidor } from "./ubicacion.js";
import { precargarMosaicos } from "./geomapa.js";
import { crearMinimapa } from "./minimapa.js";
import { aviso, el, icono } from "./interfaz.js";
import { iniciarTeclado } from "./teclado.js";
import { iniciarParticipante } from "./participante.js";
import { VERSION_APP, consentimientoVigente, crearCodigoParticipante, crearTokenParticipante, crearUuid, dentroDeZona, detectarCanal,
         detectarPlataforma, distanciaM, errorDeContenido, formatearBytes, guardarJson, leerJson, nivelDePrecision } from "./utilidades.js";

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
  zona: { lat_min: -4.010, lat_max: -3.975, lon_min: -79.220, lon_max: -79.185 },
  captura: { max_descripcion: 280, min_descripcion_otro: 8, precision_objetivo_m: 20, precision_aceptable_m: 50, espera_gps_s: 15, foto_max_lado_px: 800, foto_calidad: 0.7, max_fotos: 5 },
  consentimiento: { version: "v5" },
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

function mostrarBienvenida() {
  const anterior = leerJson("mcs.consentimiento", null);
  $("bienvenida-sobre").textContent = anterior ? "Actualizamos el aviso de privacidad" : "Reportes ciudadanos de Loja";
  $("bienvenida").hidden = false;
  $("zona-formulario").hidden = true;
  $("pantalla-exito").hidden = true;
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
  const titulo = $("titulo-" + numero);
  titulo.focus({ preventScroll: true });
  window.scrollTo(0, 0);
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
  for (const categoria of estado.config.categorias) {
    const etiqueta = document.createElement("label");
    etiqueta.className = "categoria c-" + categoria.id + (categoria.id === "otro" ? " ancha" : "");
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
      const primeraVez = !estado.categoria;
      estado.categoria = categoria.id;
      if (!estado.inicio) estado.inicio = Date.now();   // para medir cuanto tarda un reporte (facilidad de uso)
      mostrarAlerta("error-paso-1", "");
      if (navigator.vibrate) navigator.vibrate(8);
      actualizarNotasDeContenido();
      ubicacionEnSegundoPlano();   // el GPS empieza a afinar mientras la persona escribe o saca fotos
      $("detalles").hidden = false;
      if (primeraVez) requestAnimationFrame(() => $("titulo-fotos").scrollIntoView({ behavior: "smooth", block: "center" }));
    });
    etiqueta.append(entrada, contenido);
    contenedor.append(etiqueta);
  }
  $("descripcion").maxLength = estado.config.captura.max_descripcion;
  $("contador-max").textContent = String(estado.config.captura.max_descripcion);
}

// ---------- fotos (hasta 5) ----------
const maxFotos = () => estado.config.captura.max_fotos || 5;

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
  $("fotos-cuenta").textContent = estado.fotos.length + " de " + maxFotos();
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
  const pide = estado.categoria === "otro";
  $("descripcion-nota").textContent = pide ? "(obligatorio si no hay foto)" : "(opcional)";
  $("foto-nota").textContent = pide ? "(obligatoria si no escribes nada; hasta " + maxFotos() + ")" : "(opcional, hasta " + maxFotos() + ")";
  $("descripcion").placeholder = pide ? "Cuéntanos qué pasa (mínimo " + minimo + " letras)" : "Ej.: bache profundo frente a la entrada";
}

function continuarPaso1() {
  if (!estado.categoria) {
    mostrarAlerta("error-paso-1", "Elige el tipo de problema para continuar.");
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

// ---------- paso 2: ubicacion ----------
function dibujarMedidor(punto, buscando) {
  const medidor = $("medidor");
  const valor = $("medidor-valor");
  medidor.classList.remove("excelente", "aceptable", "baja", "buscando");
  if (!punto) {
    medidor.classList.toggle("buscando", buscando);
    valor.style.strokeDashoffset = buscando ? "330" : "440";
    $("medidor-numero").textContent = buscando ? "…" : "—";
    $("medidor-texto").textContent = buscando ? "buscando señal" : "sin ubicación";
    return;
  }
  const nivel = nivelDePrecision(punto.precision, estado.config.captura);
  medidor.classList.add(nivel.nivel);
  if (buscando) medidor.classList.add("buscando");
  // mas precision (numero chico) = circulo mas lleno; se toma 100 m como "vacio"
  const llenado = Math.max(0.08, Math.min(1, 1 - punto.precision / 100));
  valor.style.strokeDashoffset = String(440 * (1 - llenado));
  $("medidor-numero").textContent = "±" + Math.round(punto.precision) + " m";
  $("medidor-texto").textContent = "precisión " + nivel.texto.toLowerCase();
}

function dibujarEtiquetasUbicacion() {
  const caja = $("etiquetas-ubicacion");
  caja.replaceChildren();
  const punto = estado.ubicacion;
  if (!punto) return;
  const dentro = dentroDeZona(punto.lat, punto.lon, estado.config.zona);
  caja.append(el("span", { class: "etiqueta-estado " + (dentro ? "ok" : "aviso"), text: dentro ? "Dentro del área atendida" : "Fuera del área atendida" }));
  if (punto.ajustada) caja.append(el("span", { class: "etiqueta-estado", text: "Punto corregido a mano" }));
}

function explicarErrorUbicacion(error) {
  if (error instanceof ErrorUbicacion) {
    if (error.codigo === "denegado") {
      const ios = detectarPlataforma(navigator.userAgent) === "ios";
      return ios
        ? "El permiso de ubicación está desactivado. En el iPhone: Ajustes > Privacidad y seguridad > Localización, activa Localización y permite a Safari “Al usar la app”."
        : "El permiso de ubicación está desactivado. Toca el candado junto a la dirección, entra a Permisos > Ubicación y elige Permitir.";
    }
    if (error.codigo === "sin_soporte") return "Este navegador no permite obtener la ubicación. Prueba con Safari o Chrome.";
    if (error.codigo === "no_disponible") return "No hay señal de ubicación. Activa el GPS del celular y sal a un lugar abierto.";
  }
  return "No se pudo obtener una ubicación a tiempo. Sal a un lugar abierto, activa el GPS e inténtalo de nuevo.";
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

function entrarAlPaso2() {
  const s = obtenerSeguidor(), e = s.estado();
  if (!estado.ubicacion || !estado.ubicacion.ajustada) {
    // si el GPS se detuvo con poca precision (por ejemplo, porque la persona estaba bajo techo al escribir), se le da otra
    // oportunidad sola al llegar a este paso, sin que tenga que tocar nada; se conserva el mejor punto que ya habia
    const pobre = e.mejor && e.mejor.precision > estado.config.captura.precision_objetivo_m;
    if (!e.buscando && (!e.mejor || s.necesitaActualizar() || pobre)) s.iniciar();
  }
  pintarUbicacion(s.estado());
}

function alCambiarUbicacion(e) {
  if (e.mejor) precargarMosaicos(e.mejor.lat, e.mejor.lon, e.mejor.precision > 60 ? 17 : 18);
  // mientras la persona no haya movido el pin a mano, el punto sigue al mejor GPS
  if (e.mejor && !(estado.ubicacion && estado.ubicacion.ajustada)) {
    estado.ubicacion = { ...e.mejor, gps: { lat: e.mejor.lat, lon: e.mejor.lon }, ajustada: false };
  }
  if (estado.pasoActual === 2 && !$("paso-2").hidden) pintarUbicacion(e);
}

// El boton de abajo del mapa solo aparece cuando sirve de algo: si el GPS fallo o si termino de buscar con una precision
// peor que la objetivo (por ejemplo bajo techo). Mientras se busca de nuevo, sigue a la vista con un contador: asi se ve
// que el pedido se recibio (antes desaparecia y parecia que no habia hecho nada).
let relojBusqueda = null;

function pintarBotonBuscando(boton, e) {
  const textoBoton = (t) => { boton.lastChild.textContent = " " + t; };
  const total = estado.config.captura.espera_gps_s;
  const pintar = () => {
    const s = seguidor ? Math.floor(seguidor.tiempoBuscando / 1000) : 0;
    textoBoton("Buscando señal… " + Math.max(0, total - s) + " s");
  };
  boton.hidden = false;
  boton.disabled = true;
  boton.classList.add("cargando");
  pintar();
  clearInterval(relojBusqueda);
  relojBusqueda = setInterval(() => { if (seguidor && seguidor.estado().buscando) pintar(); else clearInterval(relojBusqueda); }, 1000);
}

function pintarUbicacion(e) {
  const boton = $("boton-ubicacion");
  const { precision_objetivo_m: objetivo, precision_aceptable_m: aceptable } = estado.config.captura;
  const punto = estado.ubicacion;
  const textoBoton = (t) => { boton.lastChild.textContent = " " + t; };
  clearInterval(relojBusqueda);
  boton.classList.remove("cargando");
  boton.disabled = false;
  if (!punto) {
    minimapa.ocultar();
    dibujarMedidor(null, e.buscando);
    dibujarEtiquetasUbicacion();
    $("siguiente-2").disabled = true;
    if (e.error) {
      estado.buscandoDeNuevo = false;
      $("mensaje-ubicacion").className = "alerta error";
      mostrarAlerta("mensaje-ubicacion", explicarErrorUbicacion(e.error));
      textoBoton("Intentar de nuevo");
      boton.hidden = false;
    } else if (e.buscando && estado.buscandoDeNuevo) {
      $("mensaje-ubicacion").className = "alerta info";
      mostrarAlerta("mensaje-ubicacion", "Buscando tu ubicación. Si estás bajo techo, acércate a una ventana o sal a un lugar abierto.");
      pintarBotonBuscando(boton, e);
    } else {
      mostrarAlerta("mensaje-ubicacion", "");
      textoBoton("Buscar mi ubicación");
      boton.hidden = e.buscando;
    }
    return;
  }
  dibujarMedidor(e.mejor || punto, e.buscando);
  minimapa.mostrar({ lat: punto.gps.lat, lon: punto.gps.lon, precision: punto.precision });
  dibujarEtiquetasUbicacion();
  if (!e.buscando || punto.precision <= aceptable) pedirDireccion();
  // se puede seguir apenas la precision es aceptable, o cuando el GPS ya no puede dar mas
  $("siguiente-2").disabled = e.buscando && punto.precision > aceptable;
  if (e.buscando) {
    if (estado.buscandoDeNuevo) {
      $("mensaje-ubicacion").className = "alerta info";
      mostrarAlerta("mensaje-ubicacion", e.renovando
        ? "Buscando una señal más precisa. Mientras tanto se conserva la ubicación anterior."
        : "Afinando la ubicación…");
      pintarBotonBuscando(boton, e);
    } else {
      boton.hidden = true;
      $("mensaje-ubicacion").className = "alerta info";
      mostrarAlerta("mensaje-ubicacion", punto.precision <= aceptable ? "" : "Afinando la ubicación… unos segundos.");
    }
    return;
  }
  estado.buscandoDeNuevo = false;
  const pobre = punto.precision > objetivo && !punto.ajustada;
  boton.hidden = !pobre;
  textoBoton("Buscar de nuevo");
  if (e.sinMejora) {
    $("mensaje-ubicacion").className = "alerta aviso";
    mostrarAlerta("mensaje-ubicacion", "No se encontró una señal mejor y se conservó la ubicación anterior (±" + Math.round(punto.precision) +
      " m). Puedes continuar o mover el mapa para poner el pin en su lugar.");
  } else if (pobre && punto.precision > aceptable) {
    $("mensaje-ubicacion").className = "alerta aviso";
    mostrarAlerta("mensaje-ubicacion", "La ubicación es poco precisa (±" + Math.round(punto.precision) + " m). Sal a un lugar abierto y toca «Buscar de nuevo», o mueve el mapa para poner el pin en su lugar.");
  } else if (pobre) {
    $("mensaje-ubicacion").className = "alerta info";
    mostrarAlerta("mensaje-ubicacion", "Puedes continuar. Si estás bajo techo, sal a un lugar abierto y toca «Buscar de nuevo» para afinarla.");
  } else {
    mostrarAlerta("mensaje-ubicacion", "");
  }
}

function buscarUbicacion() {
  // "Buscar de nuevo": pide una lectura fresca al GPS. La correccion a mano se descarta (si no, el mapa mostraria un
  // punto y se enviaria otro), pero el ultimo punto del GPS sigue en el mapa como respaldo hasta que llegue uno nuevo.
  const s = obtenerSeguidor();
  estado.buscandoDeNuevo = true;
  if (estado.ubicacion && estado.ubicacion.gps) {
    estado.ubicacion = { ...estado.ubicacion, lat: estado.ubicacion.gps.lat, lon: estado.ubicacion.gps.lon, ajustada: false };
  }
  s.detener();
  s.iniciar({ reiniciar: true });
  pintarUbicacion(s.estado());
}

// ---------- paso 3: revisar y enviar ----------
function nombreDeCategoria(id) {
  const c = estado.config.categorias.find((x) => x.id === id);
  return c ? c.nombre : id;
}

async function continuarPaso2() {
  if (!estado.ubicacion) return;
  obtenerSeguidor().detener();   // se usa el mejor punto hasta ahora y se apaga el GPS
  const descripcion = $("descripcion").value.trim();
  const u = estado.ubicacion;
  const dentro = dentroDeZona(u.lat, u.lon, estado.config.zona);
  $("resumen").replaceChildren(...[
    el("div", { class: "resumen-problema" },
      el("span", { class: "ico-cat grande c-" + estado.categoria }, icono(estado.categoria)),
      el("div", {}, el("strong", { text: nombreDeCategoria(estado.categoria) }))),
    descripcion ? el("p", { class: "resumen-texto", text: "«" + descripcion + "»" }) : null,
    el("p", { class: "resumen-lugar" }, icono("pin"), el("span", { text: (estado.direccion ? "Cerca de " + estado.direccion : dentro ? "Ubicación lista" : "Fuera del área que atiende la plataforma") +
      " (±" + Math.round(u.precision) + " m" + (u.ajustada ? ", corregida a mano" : "") + ")" })),
    $("referencia").value.trim() ? el("p", { class: "resumen-texto" }, el("small", { text: "Cómo encontrarlo: " }), $("referencia").value.trim()) : null,
    estado.fotos.length ? el("div", { class: "resumen-fotos" }, ...estado.fotos.map((f, i) => el("img", { src: f.urlVistaPrevia, alt: "Foto " + (i + 1) }))) : null,
  ].filter(Boolean));     // replaceChildren escribiria "null" como texto
  mostrarAlerta("aviso-similar", "");
  mostrarAlerta("aviso-zona", "");
  mostrarAlerta("error-paso-3", "");
  $("boton-enviar").textContent = "Enviar reporte";
  mostrarPaso(3);
  if (navigator.onLine) {
    try {
      const r = await buscarSimilares(estado.ubicacion.lat, estado.ubicacion.lon, estado.categoria);
      if (r.similares > 0) {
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

function textoDeMinutos(m) {
  if (m < 60) return "en los últimos " + m + " minutos";
  if (m < 1440) return "en las últimas " + Math.round(m / 60) + " horas";
  return "en los últimos " + Math.round(m / 1440) + " días";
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

function mostrarExito(guardadoEnElCelular, id) {
  $("zona-formulario").hidden = true;
  const pantalla = $("pantalla-exito");
  pantalla.hidden = false;
  pantalla.classList.toggle("guardado", guardadoEnElCelular);
  $("titulo-exito").textContent = guardadoEnElCelular ? "Guardado en tu celular" : "Reporte enviado";
  if (guardadoEnElCelular) $("exito-texto").textContent = "No hay internet ahora. Tu reporte queda guardado y se envía solo cuando vuelva.";
  else $("exito-texto").replaceChildren("Tu reporte ", el("span", { class: "placa", text: "#" + id }), " ya está en la plataforma. En «Mis reportes» verás cuando lo atiendan.");
  $("exito-icono").firstElementChild.setAttribute("href", guardadoEnElCelular ? "/iconos.svg#i-reloj" : "/iconos.svg#i-check");
  $("titulo-exito").focus({ preventScroll: true });
  window.scrollTo(0, 0);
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
  try {
    if (!navigator.onLine) throw new ErrorApi("Sin conexión", 0, "sin_conexion");
    const respuesta = await enviarAhora(datos);
    reiniciarFormulario();
    mostrarExito(false, respuesta.id);
  } catch (error) {
    const sinRed = error instanceof ErrorApi && (error.estado === 0 || error.estado >= 500);
    if (sinRed) {
      if (await agregarPendiente(datos)) {
        reiniciarFormulario();
        mostrarExito(true);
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
  mostrarDireccion("");
  ultimaDireccion = "";
  $("descripcion").classList.remove("campo-error");
  $("contador").textContent = "0";
  actualizarNotasDeContenido();
  $("detalles").hidden = true;
  if (seguidor) seguidor.olvidar();
  estado.buscandoDeNuevo = false;
  clearInterval(relojBusqueda);
  $("boton-ubicacion").classList.remove("cargando");
  $("boton-ubicacion").disabled = false;
  minimapa.ocultar();
  dibujarMedidor(null, false);
  dibujarEtiquetasUbicacion();
  $("siguiente-2").disabled = true;
  $("boton-ubicacion").hidden = true;
  mostrarAlerta("mensaje-ubicacion", "");
}

// ---------- envio de pendientes ----------
let vaciando = false;
async function vaciarPendientes() {
  if (vaciando) return;                        // nunca dos envios de la cola a la vez
  if (!navigator.onLine || leerPendientes().length === 0) { actualizarRed(); return; }
  vaciando = true;
  try { await identidadLista; await enviarPendientes(enviarAhora); } finally { vaciando = false; actualizarRed(); }
}

// ---------- arranque ----------
const minimapa = crearMinimapa($("minimapa"), (c) => {
  if (!estado.ubicacion) return;
  Object.assign(estado.ubicacion, { lat: c.lat, lon: c.lon, ajustada: c.ajustada });
  if (c.ajustada && seguidor) seguidor.detener();   // la persona eligio el punto: el GPS ya no lo mueve
  dibujarEtiquetasUbicacion();
  pedirDireccion();
});

// "Cerca de Av. Universitaria, barrio El Sagrario": ayuda a confirmar que el punto es el correcto. Se pide cuando el punto
// deja de moverse; si no hay internet o el servidor no la sabe, simplemente no se muestra.
let relojDireccion = null;
let ultimaDireccion = "";
function pedirDireccion() {
  clearTimeout(relojDireccion);
  const u = estado.ubicacion;
  if (!u || !navigator.onLine) { mostrarDireccion(""); return; }
  relojDireccion = setTimeout(async () => {
    const clave = u.lat.toFixed(4) + "," + u.lon.toFixed(4);
    if (clave === ultimaDireccion) return;
    try {
      const r = await direccionAproximada(u.lat, u.lon);
      if (estado.ubicacion !== u || clave !== u.lat.toFixed(4) + "," + u.lon.toFixed(4)) return;
      ultimaDireccion = clave;
      mostrarDireccion(r.direccion || "");
    } catch (e) { mostrarDireccion(""); }
  }, 900);
}
function mostrarDireccion(texto) {
  estado.direccion = texto;
  const p = $("direccion-cerca");
  p.hidden = !texto;
  p.lastElementChild.textContent = texto ? "Cerca de " + texto : "";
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
function irA(vista) {
  for (const nombre of ["reportar", "ciudad", "mis", "ayuda"]) $("vista-" + nombre).hidden = nombre !== vista;
  if (vista === "ciudad") mostrarCiudad(); else if (transparencia) transparencia.ocultar();
  document.querySelectorAll(".pestanas button").forEach((b) => b.toggleAttribute("aria-current", b.dataset.vista === vista));
  document.querySelectorAll(".pestanas button").forEach((b) => { if (b.dataset.vista === vista) b.setAttribute("aria-current", "page"); });
  window.scrollTo(0, 0);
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
  const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
  destino.scrollIntoView({ block: "start", behavior: quieto ? "auto" : "smooth" });
  destino.classList.remove("destacada"); void destino.offsetWidth; destino.classList.add("destacada");
  const titulo = destino.querySelector("h2");
  if (titulo) { titulo.tabIndex = -1; titulo.focus({ preventScroll: true }); }
}

let identidadLista = Promise.resolve();

async function iniciar() {
  identidadLista = restaurarIdentidad();   // en paralelo: la pantalla no espera a la red
  participante = iniciarParticipante({
    config: () => estado.config, codigo: codigoDeParticipante, token: tokenDeParticipante, pendientes: () => leerPendientes().length, irA,
    restaurar: (codigo, token) => { guardarJson("mcs.participante", codigo); guardarJson("mcs.token", token); },
    olvidarCodigo: () => {
      try { for (const k of ["mcs.participante", "mcs.token", "mcs.consentimiento"]) localStorage.removeItem(k); } catch (e) { /* sin permiso */ }
      borrarCola();
      mostrarBienvenida();
    },
  });
  document.querySelectorAll(".pestanas button").forEach((b) => b.addEventListener("click", () => irA(b.dataset.vista)));
  $("ver-mis").addEventListener("click", () => irA("mis"));
  $("ir-encuesta").addEventListener("click", () => irAParte("ayuda", "caja-encuesta"));
  iniciarTeclado();
  dibujarCategorias();
  dibujarFotos();
  await iniciarCola();
  actualizarRed();

  $("descripcion").addEventListener("input", (e) => {
    $("contador").textContent = String(e.target.value.length);
    if (e.target.classList.contains("campo-error")) { e.target.classList.remove("campo-error"); mostrarAlerta("error-paso-1", ""); }
  });
  $("boton-foto").addEventListener("click", agregarFoto);
  $("archivo-foto").addEventListener("change", elegirFoto);
  $("camara-foto").addEventListener("change", elegirFoto);
  $("siguiente-1").addEventListener("click", continuarPaso1);
  $("boton-ubicacion").addEventListener("click", buscarUbicacion);
  $("atras-2").addEventListener("click", () => mostrarPaso(1));
  $("siguiente-2").addEventListener("click", continuarPaso2);
  $("atras-3").addEventListener("click", () => mostrarPaso(2));
  $("boton-enviar").addEventListener("click", enviar);
  $("otro-reporte").addEventListener("click", () => mostrarPaso(1));
  $("aceptar-bienvenida").addEventListener("click", aceptarBienvenida);
  $("ver-privacidad").addEventListener("click", () => irAParte("ayuda", "caja-privacidad"));
  $("estado-red").addEventListener("click", vaciarPendientes);
  window.addEventListener("online", vaciarPendientes);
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
  addEventListener("servidor-despertando", () => aviso("Conectando con el servidor. La primera vez del día puede tardar hasta un minuto.", "info"));
  pestanaCiudad();
  dibujarCategorias();
  if (hayConsentimiento()) {
    mostrarPaso(1);
    ubicacionEnSegundoPlano();     // si el permiso ya esta dado, el GPS afina desde que se abre la app (se apaga solo al llegar)
  } else mostrarBienvenida();
  const antes = JSON.stringify(estado.config.categorias);
  await cargarConfiguracion();
  pestanaCiudad();
  if (JSON.stringify(estado.config.categorias) !== antes) dibujarCategorias();
  dibujarFotos();
  if (!hayConsentimiento() && !$("zona-formulario").hidden) mostrarBienvenida();   // cambio la version del aviso
  await identidadLista;
  await vaciarPendientes();
}

iniciar();
