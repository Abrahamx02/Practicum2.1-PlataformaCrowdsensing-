// Formulario del participante: coordina los tres pasos
import { ErrorApi, buscarSimilares, enviarReporte, obtenerConfiguracion, recuperarParticipante } from "./api.js";
import { agregarPendiente, borrarCola, enviarPendientes, iniciarCola, leerPendientes } from "./cola.js";
import { reducirFoto } from "./foto.js";
import { ErrorUbicacion, crearSeguidor } from "./ubicacion.js";
import { precargarMosaicos } from "./geomapa.js";
import { crearMinimapa } from "./minimapa.js";
import { botonTema, el, icono } from "./interfaz.js";
import { iniciarTeclado } from "./teclado.js";
import { iniciarParticipante } from "./participante.js";
import { crearCodigoParticipante, crearTokenParticipante, crearUuid, dentroDeZona, detectarPlataforma, errorDeContenido, formatearBytes, guardarJson,
         leerJson, nivelDePrecision } from "./utilidades.js";

const CONFIG_POR_DEFECTO = {
  version: "",
  categorias: [
    { id: "bache", nombre: "Bache", ayuda: "Hueco o daño en la calzada" },
    { id: "luminaria_danada", nombre: "Luminaria dañada", ayuda: "Poste o foco que no funciona" },
    { id: "basura", nombre: "Basura acumulada", ayuda: "Residuos en la vía pública" },
    { id: "otro", nombre: "Otro", ayuda: "Cualquier otro problema urbano" },
  ],
  zona: { lat_min: -4.010, lat_max: -3.975, lon_min: -79.220, lon_max: -79.185 },
  captura: { max_descripcion: 280, min_descripcion_otro: 8, precision_objetivo_m: 20, precision_aceptable_m: 50, espera_gps_s: 15, foto_max_lado_px: 800, foto_calidad: 0.7, max_fotos: 5 },
  consentimiento: { version: "v3" },
};

const estado = { config: CONFIG_POR_DEFECTO, categoria: null, fotos: [], ubicacion: null, buscando: false, enviando: false, pasoActual: 1 };
const $ = (id) => document.getElementById(id);

// ---------- configuracion (se guarda para poder abrir sin internet) ----------
async function cargarConfiguracion() {
  const guardada = leerJson("mcs.config", null);
  if (guardada) estado.config = guardada;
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

// ---------- interfaz general ----------
function mostrarPaso(numero) {
  estado.pasoActual = numero;
  for (const n of [1, 2, 3]) $("paso-" + n).hidden = n !== numero;
  $("pantalla-exito").hidden = true;
  $("zona-formulario").hidden = false;
  document.querySelectorAll("#progreso li").forEach((li, i) => {
    li.classList.toggle("actual", i + 1 === numero);
    li.classList.toggle("hecho", i + 1 < numero);
  });
  const titulo = $("titulo-" + numero);
  titulo.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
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
    etiqueta.className = "categoria";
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
      mostrarAlerta("error-paso-1", "");
      if (navigator.vibrate) navigator.vibrate(8);
      actualizarNotasDeContenido();
      ubicacionEnSegundoPlano();   // el GPS empieza a afinar mientras la persona escribe o saca fotos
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

async function elegirFoto(evento) {
  const archivos = Array.from(evento.target.files || []);
  evento.target.value = "";
  if (!archivos.length) return;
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
  if (!punto) { $("coordenadas").textContent = ""; return; }
  const dentro = dentroDeZona(punto.lat, punto.lon, estado.config.zona);
  const zona = document.createElement("span");
  zona.className = "etiqueta-estado " + (dentro ? "ok" : "aviso");
  zona.textContent = dentro ? "Dentro de la zona del estudio" : "Fuera de la zona del estudio";
  caja.append(zona);
  $("coordenadas").textContent = punto.lat.toFixed(5) + ", " + punto.lon.toFixed(5);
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

// El seguimiento del GPS empieza al elegir el tipo de problema (paso 1) y sigue mientras se completa ese paso. En el paso 2 se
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

function ubicacionEnSegundoPlano() {
  const s = obtenerSeguidor(), e = s.estado();
  if (!e.buscando && (!e.mejor || e.mejor.precision > estado.config.captura.precision_objetivo_m || s.necesitaActualizar())) s.iniciar();
}

function entrarAlPaso2() {
  const s = obtenerSeguidor(), e = s.estado();
  if (!estado.ubicacion || !estado.ubicacion.ajustada) {
    if (!e.buscando && (!e.mejor || s.necesitaActualizar())) s.iniciar();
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

function pintarUbicacion(e) {
  const boton = $("boton-ubicacion");
  const aceptable = estado.config.captura.precision_aceptable_m;
  const punto = estado.ubicacion;
  boton.classList.toggle("cargando", e.buscando && !punto);
  boton.disabled = e.buscando;
  if (!punto) {
    minimapa.ocultar();
    dibujarMedidor(null, e.buscando);
    dibujarEtiquetasUbicacion();
    $("siguiente-2").disabled = true;
    if (e.error) {
      $("mensaje-ubicacion").className = "alerta error";
      mostrarAlerta("mensaje-ubicacion", explicarErrorUbicacion(e.error));
      boton.lastChild.textContent = " Intentar de nuevo";
    } else {
      mostrarAlerta("mensaje-ubicacion", "");
      boton.lastChild.textContent = e.buscando ? " Buscando tu ubicación…" : " Ver dónde estoy";
    }
    return;
  }
  dibujarMedidor(e.mejor || punto, e.buscando);
  minimapa.mostrar({ lat: punto.gps.lat, lon: punto.gps.lon, precision: punto.precision });
  dibujarEtiquetasUbicacion();
  // se puede seguir apenas la precision es aceptable, o cuando el GPS ya no puede dar mas
  $("siguiente-2").disabled = e.buscando && punto.precision > aceptable;
  if (e.buscando) {
    mostrarAlerta("mensaje-ubicacion", punto.precision <= aceptable ? "" : "Afinando la ubicación… unos segundos.");
    $("mensaje-ubicacion").className = "alerta info";
    boton.lastChild.textContent = " Afinando…";
  } else {
    if (nivelDePrecision(punto.precision, estado.config.captura).nivel === "baja") {
      $("mensaje-ubicacion").className = "alerta aviso";
      mostrarAlerta("mensaje-ubicacion", "La precisión es baja. Puedes mejorarla saliendo a un lugar abierto y tocando “Mejorar precisión”, o continuar así.");
    } else {
      mostrarAlerta("mensaje-ubicacion", "");
    }
    boton.lastChild.textContent = " Mejorar precisión";
  }
}

function buscarUbicacion() {
  // "Mejorar precision" / "Intentar de nuevo": vuelve a encender el GPS y descarta el ajuste a mano
  if (estado.ubicacion) estado.ubicacion.ajustada = false;
  obtenerSeguidor().iniciar();
  pintarUbicacion(obtenerSeguidor().estado());
}

// ---------- paso 3: revisar y enviar ----------
function nombreDeCategoria(id) {
  const c = estado.config.categorias.find((x) => x.id === id);
  return c ? c.nombre : id;
}

function fila(titulo, valor) {
  const dt = document.createElement("dt");
  dt.textContent = titulo;
  const dd = document.createElement("dd");
  if (valor instanceof Node) dd.append(valor); else dd.textContent = valor;
  return [dt, dd];
}

async function continuarPaso2() {
  if (!estado.ubicacion) return;
  obtenerSeguidor().detener();   // se usa el mejor punto hasta ahora y se apaga el GPS
  const descripcion = $("descripcion").value.trim();
  const resumen = $("resumen");
  resumen.replaceChildren();
  resumen.append(...fila("Categoría", nombreDeCategoria(estado.categoria)));
  resumen.append(...fila("Descripción", descripcion || "Sin descripción"));
  resumen.append(...fila("Ubicación", estado.ubicacion.lat.toFixed(5) + ", " + estado.ubicacion.lon.toFixed(5) +
                          " (±" + Math.round(estado.ubicacion.precision) + " m)" + (estado.ubicacion.ajustada ? " · corregida a mano" : "")));
  if (estado.fotos.length) {
    const tira = el("div", { class: "resumen-fotos" }, ...estado.fotos.map((f, i) => el("img", { src: f.urlVistaPrevia, alt: "Foto " + (i + 1) })));
    resumen.append(...fila(estado.fotos.length === 1 ? "Foto" : estado.fotos.length + " fotos", tira));
  }
  mostrarAlerta("aviso-similar", "");
  mostrarAlerta("error-paso-3", "");
  mostrarPaso(3);
  if (navigator.onLine) {
    try {
      const r = await buscarSimilares(estado.ubicacion.lat, estado.ubicacion.lon, estado.categoria);
      if (r.similares > 0) {
        const ya = r.confirmaciones > 0 ? " (" + (r.confirmaciones + 1) + " personas)" : "";
        mostrarAlerta("aviso-similar", "Este problema ya está reportado a unos " + r.mas_cercano_m + " m de aquí" + ya +
                      " y aún no se resuelve. Si es el mismo, envíalo igual: tu reporte lo confirma y ayuda a que se atienda antes.");
      }
    } catch (e) {
      // el aviso es opcional: si falla, se ignora
    }
  }
}

function armarReporte() {
  return {
    id_cliente: crearUuid(),
    participante_id: codigoDeParticipante(),
    categoria: estado.categoria,
    descripcion: $("descripcion").value.trim(),
    lat: estado.ubicacion.lat,
    lon: estado.ubicacion.lon,
    precision_m: estado.ubicacion.precision,
    fecha_dispositivo: new Date().toISOString(),   // momento del reporte (el GPS pudo afinarse un rato antes)
    plataforma: detectarPlataforma(navigator.userAgent),
    navegador: navigator.userAgent.slice(0, 150),
    consentimiento: true,
    consentimiento_version: estado.config.consentimiento.version,
    fotos_base64: estado.fotos.map((f) => f.base64),
    ubicacion_ajustada: Boolean(estado.ubicacion.ajustada),
    velocidad_ms: estado.ubicacion.velocidad ?? null,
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
  $("titulo-exito").textContent = guardadoEnElCelular ? "Guardado en tu celular" : "¡Listo, enviado!";
  $("exito-texto").textContent = guardadoEnElCelular
    ? "No hay internet ahora. Tu reporte queda guardado y se envía solo cuando vuelva."
    : "Gracias por ayudar a Loja. Tu reporte es el número " + id + ".";
  $("exito-icono").firstElementChild.setAttribute("href", guardadoEnElCelular ? "/iconos.svg#i-reloj" : "/iconos.svg#i-check");
  $("exito-codigo").textContent = codigoDeParticipante();
  $("titulo-exito").focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

async function enviar() {
  if (estado.enviando) return;
  mostrarAlerta("error-paso-3", "");
  if (!$("consentimiento").checked) {
    mostrarAlerta("error-paso-3", "Debes aceptar el consentimiento para poder enviar el reporte.");
    return;
  }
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
  estado.ubicacion = null;
  quitarFotos();
  document.querySelectorAll('input[name="categoria"]').forEach((r) => { r.checked = false; });
  $("descripcion").value = "";
  $("descripcion").classList.remove("campo-error");
  $("contador").textContent = "0";
  actualizarNotasDeContenido();
  $("consentimiento").checked = false;
  if (seguidor) seguidor.olvidar();
  minimapa.ocultar();
  dibujarMedidor(null, false);
  dibujarEtiquetasUbicacion();
  $("siguiente-2").disabled = true;
  $("boton-ubicacion").lastChild.textContent = " Ver dónde estoy";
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
  if (c.ajustada) $("coordenadas").textContent += " · corregida";
});

// ---------- pestañas: Reportar / Mis reportes / Ayuda ----------
let participante = null;
function irA(vista) {
  for (const nombre of ["reportar", "mis", "ayuda"]) $("vista-" + nombre).hidden = nombre !== vista;
  document.querySelectorAll(".pestanas button").forEach((b) => b.toggleAttribute("aria-current", b.dataset.vista === vista));
  document.querySelectorAll(".pestanas button").forEach((b) => { if (b.dataset.vista === vista) b.setAttribute("aria-current", "page"); });
  if (vista === "mis") identidadLista.then(() => participante.cargarMisReportes());
  if (vista === "ayuda") identidadLista.then(() => participante.pintarAyuda());
  window.scrollTo({ top: 0, behavior: "smooth" });
}

let identidadLista = Promise.resolve();

async function iniciar() {
  identidadLista = restaurarIdentidad();   // en paralelo: la pantalla no espera a la red
  $("boton-tema").replaceWith(botonTema());
  participante = iniciarParticipante({
    config: () => estado.config, codigo: codigoDeParticipante, token: tokenDeParticipante, pendientes: () => leerPendientes().length, irA,
    restaurar: (codigo, token) => { guardarJson("mcs.participante", codigo); guardarJson("mcs.token", token); },
    olvidarCodigo: () => { try { localStorage.removeItem("mcs.participante"); localStorage.removeItem("mcs.token"); } catch (e) { /* sin permiso */ } borrarCola(); },
  });
  document.querySelectorAll(".pestanas button").forEach((b) => b.addEventListener("click", () => irA(b.dataset.vista)));
  $("ver-mis").addEventListener("click", () => irA("mis"));
  $("ir-encuesta").addEventListener("click", () => { irA("ayuda"); setTimeout(() => $("caja-encuesta").scrollIntoView({ behavior: "smooth" }), 80); });
  iniciarTeclado();
  dibujarCategorias();
  dibujarFotos();
  await iniciarCola();
  actualizarRed();

  $("descripcion").addEventListener("input", (e) => {
    $("contador").textContent = String(e.target.value.length);
    if (e.target.classList.contains("campo-error")) { e.target.classList.remove("campo-error"); mostrarAlerta("error-paso-1", ""); }
  });
  $("boton-foto").addEventListener("click", () => $("archivo-foto").click());
  $("archivo-foto").addEventListener("change", elegirFoto);
  $("siguiente-1").addEventListener("click", continuarPaso1);
  $("boton-ubicacion").addEventListener("click", buscarUbicacion);
  $("atras-2").addEventListener("click", () => mostrarPaso(1));
  $("siguiente-2").addEventListener("click", continuarPaso2);
  $("atras-3").addEventListener("click", () => mostrarPaso(2));
  $("boton-enviar").addEventListener("click", enviar);
  $("otro-reporte").addEventListener("click", () => mostrarPaso(1));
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

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* la app funciona igual sin service worker */ });
  }

  await cargarConfiguracion();
  dibujarCategorias();
  dibujarFotos();
  await identidadLista;
  await vaciarPendientes();
}

iniciar();
