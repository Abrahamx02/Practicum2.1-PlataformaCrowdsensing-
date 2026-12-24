// El mapa de Urbánica: fondo, límites de parroquias, puntos, mapa de calor y rutas. No usa librerías externas.
// Lo usan el panel (calidad o atención), el mapa público «Ciudad» y «Cómo llegar». Los gestos viven en camara.js y el fondo en
// geomapa.js. Pide solo lo que se ve en pantalla; si hay muchos puntos, llegan agrupados.
import { crearCamara } from "./camara.js";
import { avisoSinRed, crearFondo, metrosPorPixel } from "./geomapa.js";
import { aviso, el, icono } from "./interfaz.js";
import { ampliarMapa } from "./mapa-grande.js";
import { ayudaPermisoUbicacion, detectarCanal, detectarPlataforma } from "./utilidades.js";

const ZMIN = 11, ZMAX = 19, Z_PIN = 15, SVG = "http://www.w3.org/2000/svg";
const num = (n) => Number(n).toLocaleString("es-EC");
const mayuscula = (t) => t[0].toUpperCase() + t.slice(1);
const svg = (nombre, atributos = {}) => { const e = document.createElementNS(SVG, nombre); for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v); return e; };

// Posición en un «mundo» de lado 1: se calcula una vez por punto y después cada cuadro solo multiplica (mover el mapa con
// cientos de puntos se mantiene fluido en celulares sencillos).
export function enMundo(lon, lat) {
  const seno = Math.sin(lat * Math.PI / 180);
  return [(lon + 180) / 360, 0.5 - Math.log((1 + seno) / (1 - seno)) / (4 * Math.PI)];
}

// opciones:
//   modo: "calidad" | "atencion"         contexto(): { config, zonas }      pedir(bbox, zoom) -> { tipo, total, puntos|grupos }
//   nombres: { estado: texto }           nombreCategoria(id)                datos: false (solo fondo y ruta)
//   ficha(punto, cerrar): la tarjeta que se abre sobre el mapa con lo principal del punto
//   alTocar(lat, lon): toque en un lugar vacío   interruptores: { calor, zonas }   colorPorTipo   unidad: ["problema", "problemas"]
//   alElegir(punto | null): se eligió o se soltó un punto     tapado(): píxeles de abajo que tapa otra cosa (la lista del celular)
//   cabecera: lo que va arriba a la izquierda en lugar de la cuenta      leyenda: false      alTocarParada(id): un lugar numerado
//   titulo: el del mapa a pantalla completa      ubicarme: false (sin el botón «Mi ubicación»)   ampliar: false
export function crearMapaBase(opciones = {}) {
  const modo = opciones.modo || "calidad", conDatos = opciones.datos !== false;
  const ctx = () => opciones.contexto();
  const [uno, varios] = opciones.unidad || ["reporte", "reportes"];
  const nombreCategoria = (id) => (opciones.nombreCategoria ? opciones.nombreCategoria(id) : id);
  const nombres = opciones.nombres || {};
  const puedeCalor = conDatos && (!opciones.interruptores || opciones.interruptores.calor !== false);
  const puedeZonas = !opciones.interruptores || opciones.interruptores.zonas !== false;
  const puedeTipo = conDatos && opciones.colorPorTipo === true;
  const tapado = () => (opciones.tapado ? opciones.tapado() : 0);
  const marcas = new Map();
  let activo = false, ajustado = false, calor = false, verZonas = puedeZonas, colorPor = "estado", elegido = null, enPantallaCompleta = false;
  let buscado = null, datos = { tipo: "puntos", puntos: [], total: 0 }, trazo = null, persona = null, reloj = null, pedido = 0, llegaron = !conDatos;
  const ocultos = new Set();
  const categorias = () => (ctx().config && ctx().config.categorias) || [];

  // ---------- piezas ----------
  const capaMosaicos = el("div", { class: "capa-mosaicos" });
  const fondo = crearFondo(capaMosaicos);
  const capaZonas = svg("svg", { class: "capa-zonas", "aria-hidden": "true" }), formas = svg("g"), letreros = svg("g");
  capaZonas.append(formas, letreros);
  const capaRuta = svg("svg", { class: "capa-zonas capa-ruta", "aria-hidden": "true" }), lineaRuta = svg("g");
  capaRuta.append(lineaRuta);
  const lienzo = el("canvas", { class: "capa-calor", "aria-hidden": "true" });
  const capaMarcas = el("div", { class: "capa-marcas" });
  const cuenta = el("span", { class: "mapa-cuenta", role: "status" });
  const lugarFicha = el("div", { class: "mapa-ficha", hidden: true, "data-desplaza": "" });
  const boton = (clase, dibujo, texto, accion, extra = {}) => el("button", { type: "button", class: "boton-mapa " + clase, "aria-label": texto, title: texto, onclick: accion, ...extra }, icono(dibujo));

  const opcionesDeCapas = [
    puedeTipo ? el("div", { class: "capa-opcion" }, el("span", { text: "Colores por" }), selectorDeColor()) : null,
    puedeCalor ? conmutador("Dónde se concentran", "Mapa de calor: más intenso, más " + varios + " juntos", false, (v) => { calor = v; caja.classList.toggle("con-calor", calor); limpiarMarcas(); camara.dibujarYa(); }) : null,
    puedeZonas && conDatos ? conmutador("Límites de las parroquias", "", true, (v) => { verZonas = v; camara.dibujarYa(); }) : null].filter(Boolean);
  const panelCapas = opcionesDeCapas.length ? el("div", { class: "mapa-capas", role: "group", "aria-label": "Qué se ve en el mapa", hidden: true, "data-desplaza": "" }, ...opcionesDeCapas) : null;
  const botonCapas = panelCapas ? el("button", { type: "button", class: "boton-mapa con-texto", "aria-expanded": "false", onclick: () => verCapas(panelCapas.hidden) }, icono("capas"), el("span", { text: "Capas" })) : null;
  const botonGrande = opciones.ampliar === false ? null : boton("solo-chico", "ampliar", "Ver el mapa en pantalla completa", agrandar);
  const escala = el("div", { class: "escala-calor", role: "img", "aria-label": "Escala del mapa de calor: el color más intenso indica más " + varios + " juntos" },
    el("span", { text: "Pocos" }), el("i", { "aria-hidden": "true" }), el("span", { text: "Muchos" }));

  const caja = el("div", { class: "mapa", role: "region", tabindex: "0", "aria-label": opciones.titulo || "Mapa", "aria-description": "Flechas para moverte, más y menos para el zoom" },
    capaMosaicos, capaZonas, lienzo, capaRuta, capaMarcas, avisoSinRed(),
    el("div", { class: "mapa-arriba" }, opciones.cabecera || (conDatos ? cuenta : el("span")), el("div", { class: "mapa-arriba-botones" }, botonCapas, botonGrande)),
    panelCapas,
    el("div", { class: "mapa-abajo" },
      el("div", { class: "mapa-flotantes" }, el("div", { class: "mapa-izquierda" }, escala),
        el("div", { class: "mapa-controles" },
          opciones.ubicarme === false ? null : boton("", "centrar", "Ir a mi ubicación", ubicarme),
          boton("", "ciudad", trazoOZona(), () => { if ((trazo || paradas.length) && !conDatos) encuadrarTrazo(true); else ajustar(true); }),
          el("div", { class: "mapa-zoom" }, boton("", "mas", "Acercar", () => camara.acercar(1)), boton("", "menos", "Alejar", () => camara.acercar(-1))))),
      lugarFicha),
    el("span", { class: "atribucion", text: "© OpenStreetMap · © CARTO" }));
  const leyenda = el("div", { class: "mapa-leyenda", role: "group", "aria-label": "Qué significa cada color. Toca uno para mostrarlo u ocultarlo" });
  const bloque = el("div", { class: "mapa-bloque" }, caja, conDatos && opciones.leyenda !== false ? leyenda : null);

  function trazoOZona() { return conDatos ? "Ver toda la ciudad" : "Ver toda la ruta"; }

  function selectorDeColor() {
    const grupo = el("div", { class: "segmentos", role: "group", "aria-label": "Colores por" }, ...[["estado", "Estado"], ["tipo", "Tipo"]].map(([v, t]) =>
      el("button", { type: "button", "data-color": v, "aria-pressed": String(v === colorPor), text: t, onclick: () => {
        if (colorPor === v) return;
        colorPor = v; ocultos.clear();
        grupo.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.color === v)));
        limpiarMarcas(); pintarLeyenda(); camara.dibujarYa();
      } })));
    return grupo;
  }
  function conmutador(texto, ayuda, valor, alCambiar) {
    return el("label", { class: "capa-opcion conmutador-fila" }, el("span", {}, texto, ayuda ? el("small", { text: ayuda }) : null),
      el("span", { class: "conmutador" }, el("input", { type: "checkbox", role: "switch", checked: valor, onchange: (e) => alCambiar(e.target.checked) }), el("span")));
  }
  function verCapas(si) { if (!panelCapas) return; panelCapas.hidden = !si; botonCapas.setAttribute("aria-expanded", String(si)); }

  const camara = crearCamara(caja, {
    zMin: ZMIN, zMax: ZMAX, limitar: dentroDeLaRegion,
    alDibujar: dibujar,
    alEmpezar: () => { verCapas(false); if (persona) persona.seguir = false; if (opciones.alMover) opciones.alMover(); },
    alQuedarQuieta: (v, porGesto) => cambio(porGesto),
    alTocar: (lugar) => { if (conDatos && trazo) { trazo = null; buscado = null; camara.dibujar(); } if (elegido !== null) { soltarPunto(); return; } if (opciones.alTocar) opciones.alTocar(lugar.lat, lugar.lon); },
  });
  const vista = camara.vista;

  // La persona no se pierde: el centro no se aleja de Loja (el servidor tampoco sirve mapas de más lejos)
  function dentroDeLaRegion(v) {
    const z = ctx().config && ctx().config.zona;
    if (!z) return;
    v.lat = Math.max(z.lat_min - .2, Math.min(z.lat_max + .2, v.lat));
    v.lon = Math.max(z.lon_min - .2, Math.min(z.lon_max + .2, v.lon));
  }

  capaMarcas.addEventListener("click", (e) => {
    const parada = e.target.closest(".parada");
    if (parada) { if (opciones.alTocarParada) opciones.alTocarParada(Number(parada.dataset.id)); return; }
    const marca = e.target.closest(".marcador, .grupo");
    if (!marca) return;
    if (marca.classList.contains("grupo")) { camara.ir({ lat: Number(marca.dataset.lat), lon: Number(marca.dataset.lon), z: Math.min(ZMAX, vista.z + 2) }); return; }
    const id = Number(marca.dataset.id), punto = (datos.puntos || []).find((p) => p.id === id);
    if (!punto) return;
    // muchos amontonados vistos de lejos: primero se acerca, como con un grupo
    if (vista.z < 17 && juntosCon(punto).length > 7) { soltarPunto(); camara.ir({ lat: punto.lat, lon: punto.lon, z: vista.z + 2 }); return; }
    if (opciones.ficha || opciones.alElegir) elegir(punto);
  });
  new ResizeObserver(() => { camara.medir(); if (activo) { camara.dibujar(); cambio(); } }).observe(caja);
  document.addEventListener("mcs-tema", () => { escalaCalor = null; if (activo) camara.dibujar(); });

  // ---------- el punto elegido y su tarjeta ----------
  // Varios problemas pueden quedar uno encima de otro (la misma esquina): la tarjeta deja pasar de uno a otro, así ninguno
  // queda debajo sin poder abrirse.
  const JUNTOS_PX = 18;
  function juntosCon(punto) {
    const [x, y] = camara.pixelDe(punto.lat, punto.lon);
    const cerca = (datos.puntos || []).map((p) => { const [px, py] = camara.pixelDe(p.lat, p.lon), m = marcas.get(p.id); return { p, d: m && !ocultos.has(m.tipo) ? Math.hypot(px - x, py - y) : Infinity }; });
    return cerca.filter((c) => c.d <= JUNTOS_PX && c.p.id !== punto.id).sort((a, b) => a.d - b.d).map((c) => c.p);
  }
  function pasarEntre(lista, i) {
    if (lista.length < 2) return null;
    const ir = (paso) => elegir(lista[(i + paso + lista.length) % lista.length], lista);
    return el("div", { class: "ficha-juntos" }, el("button", { type: "button", class: "boton-icono", "aria-label": "Anterior de este lugar", onclick: () => ir(-1) }, icono("atras")),
      el("span", { "aria-live": "polite", text: (i + 1) + " de " + lista.length + " en este lugar" }),
      el("button", { type: "button", class: "boton-icono", "aria-label": "Siguiente de este lugar", onclick: () => ir(1) }, icono("siguiente")));
  }
  function elegir(punto, lista = null) {
    const juntos = lista || [punto, ...juntosCon(punto)];
    elegido = punto.id;
    for (const [id, m] of marcas) m.nodo.classList.toggle("elegido", id === elegido);
    if (opciones.alElegir) opciones.alElegir(punto);
    const ficha = opciones.ficha ? opciones.ficha(punto, soltarPunto) : null;
    lugarFicha.replaceChildren(...(ficha ? [pasarEntre(juntos, juntos.indexOf(punto)), ficha].filter(Boolean) : []));
    lugarFicha.hidden = !ficha;
    caja.classList.toggle("con-ficha", Boolean(ficha));
    if (opciones.alElegir) { requestAnimationFrame(() => traerALaVista(punto)); return; }
    // la tarjeta se ve entera aunque el mapa esté a medias en la pantalla, y no tapa el punto que explica
    if (!enPantallaCompleta) caja.scrollIntoView({ block: "nearest", behavior: "smooth" });
    requestAnimationFrame(() => {
      const [x, y] = camara.pixelDe(punto.lat, punto.lon), libre = vista.h - lugarFicha.offsetHeight - 30;
      if (y > libre || y < 90 || x < 30 || x > vista.w - 30) camara.ir({ ...centrarEntre(punto, libre), z: vista.z });
    });
  }
  function centrarEntre(punto, libre) {
    const px = 40075016.686 * Math.cos(punto.lat * Math.PI / 180) / (256 * 2 ** vista.z);       // metros por píxel
    return { lat: punto.lat - (vista.h / 2 - Math.max(100, libre * .55)) * px / 110574, lon: punto.lon };
  }
  // el punto elegido queda en la parte del mapa que se ve: ni debajo de la lista ni de su tarjeta
  function traerALaVista(punto, siempre = false, z = vista.z) {
    camara.medir();
    if (!vista.w) return;
    const [x, y] = camara.pixelDe(punto.lat, punto.lon), libre = vista.h - tapado() - (lugarFicha.hidden || lugarFicha.offsetWidth < vista.w * .7 ? 0 : lugarFicha.offsetHeight + 20);
    const izquierda = !lugarFicha.hidden && lugarFicha.offsetWidth < vista.w * .7 && y > vista.h - lugarFicha.offsetHeight - 40 ? lugarFicha.offsetWidth + 40 : 36;
    if (!siempre && z === vista.z && y > 84 && y < libre - 14 && x > izquierda && x < vista.w - 72) return;
    const px = 40075016.686 * Math.cos(punto.lat * Math.PI / 180) / (256 * 2 ** z), alto = Math.max(70, (70 + libre) / 2 + 16);      // metros por píxel; a qué altura queda
    camara.ir({ lat: punto.lat - (vista.h / 2 - alto) * px / 110574, lon: punto.lon, z });
  }
  function soltarPunto() {
    const habia = elegido !== null;
    if (habia && opciones.alElegir) setTimeout(() => { if (elegido === null) opciones.alElegir(null); }, 0);
    elegido = null;
    for (const m of marcas.values()) m.nodo.classList.remove("elegido");
    lugarFicha.hidden = true;
    lugarFicha.replaceChildren();
    caja.classList.remove("con-ficha");
  }

  // ---------- mi ubicación: un punto azul que se ve solo mientras el mapa está abierto; no se guarda ni se envía ----------
  function ubicarme() {
    if (persona && persona.lat !== undefined) { persona.seguir = true; camara.ir({ lat: persona.lat, lon: persona.lon, z: Math.max(16, vista.z) }); return; }
    if (!navigator.geolocation) { aviso("Este navegador no permite saber dónde estás.", "error"); return; }
    caja.classList.add("buscando-persona");
    persona = { seguir: true, vigilancia: navigator.geolocation.watchPosition((p) => {
      const primera = persona && persona.lat === undefined;
      if (!persona) return;
      Object.assign(persona, { lat: p.coords.latitude, lon: p.coords.longitude, precision: p.coords.accuracy });
      caja.classList.remove("buscando-persona");
      const z = ctx().config.zona, fuera = persona.lat < z.lat_min - .2 || persona.lat > z.lat_max + .2 || persona.lon < z.lon_min - .2 || persona.lon > z.lon_max + .2;
      if (primera && fuera) { aviso("Estás fuera de Loja: tu ubicación no entra en este mapa.", "info"); olvidarPersona(); return; }
      if (persona.seguir) camara.ir({ lat: persona.lat, lon: persona.lon, z: primera ? Math.max(16, vista.z) : vista.z }); else camara.dibujar();
    }, (e) => {
      if (persona && persona.lat !== undefined) return;               // un corte pasajero no borra lo que ya se ve
      olvidarPersona();
      aviso(e.code === 1 ? ayudaPermisoUbicacion(detectarPlataforma(navigator.userAgent), detectarCanal(window)) : "No se pudo saber dónde estás. Activa el GPS e inténtalo de nuevo.", "error");
    }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 }) };
  }
  function olvidarPersona() {
    caja.classList.remove("buscando-persona");
    if (persona && persona.vigilancia !== undefined && navigator.geolocation) navigator.geolocation.clearWatch(persona.vigilancia);
    persona = null;
    camara.dibujar();
  }

  function agrandar() {
    verCapas(false);
    ampliarMapa(bloque, { titulo: opciones.titulo || "Mapa", alCambiar: (si) => { enPantallaCompleta = si; if (activo) requestAnimationFrame(() => { camara.medir(); camara.dibujar(); }); } });
  }

  // ---------- lo que se ve ----------
  function ajustar(suave = false) {
    const z = ctx().config.zona;
    camara.encuadrar([[z.lat_min, z.lon_min], [z.lat_max, z.lon_max]], { arriba: 20, abajo: 20 + tapado(), lados: 10 }, suave, 16);
  }

  function areaVisible() {
    const n = 256 * 2 ** vista.z, [cx, cy] = enMundo(vista.lon, vista.lat);
    const lonDe = (x) => x * 360 - 180, latDe = (y) => 180 / Math.PI * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * y));
    return [lonDe(cx - vista.w / 2 / n), latDe(cy + (vista.h / 2 - tapado()) / n), lonDe(cx + vista.w / 2 / n), latDe(cy - vista.h / 2 / n)]
      .map((v, i) => (i % 2 ? Math.max(-90, Math.min(90, v)) : Math.max(-180, Math.min(180, v))).toFixed(6)).join(",");
  }

  // pide los datos del área visible (espera a que el mapa se quede quieto)
  let gestoPendiente = false;
  function cambio(porGesto = false) {
    gestoPendiente = gestoPendiente || porGesto;
    if (!activo || !conDatos || !vista.w || !vista.h) return;
    clearTimeout(reloj);
    reloj = setTimeout(async () => {
      const mio = ++pedido, gesto = gestoPendiente;
      gestoPendiente = false;
      caja.classList.add("cargando-puntos");
      try {
        const r = await opciones.pedir(areaVisible(), Math.round(vista.z), gesto);
        if (mio !== pedido) return;                 // llego una respuesta vieja: se ignora
        datos = r; llegaron = true;
        actualizarMarcas();
        camara.dibujarYa();
      } catch (e) { if (mio === pedido) cuenta.textContent = "No se pudieron cargar los puntos"; } finally { if (mio === pedido) caja.classList.remove("cargando-puntos"); }
    }, 180);
  }

  function limpiarMarcas() { for (const m of marcas.values()) m.nodo.remove(); marcas.clear(); actualizarMarcas(); }

  // crea y quita marcadores según los datos; los que siguen se conservan (así no parpadean al mover el mapa)
  function actualizarMarcas() {
    const vigentes = new Set();
    if (datos.tipo === "grupos") {
      for (const g of datos.grupos) {
        const clave = "g" + g.lat.toFixed(5) + "," + g.lon.toFixed(5) + "," + g.n;
        vigentes.add(clave);
        if (marcas.has(clave)) continue;
        const tam = Math.round(32 + Math.min(30, Math.log2(g.n) * 3.6)), [nx, ny] = enMundo(g.lon, g.lat);
        const nodo = el("button", { type: "button", class: "grupo", "data-arrastra": "", "data-lat": g.lat, "data-lon": g.lon, "aria-label": g.n + " " + varios + " juntos; toca para acercar", text: g.n > 999 ? Math.round(g.n / 1000) + " mil" : String(g.n) });
        nodo.style.width = nodo.style.height = tam + "px";
        nodo.style.margin = (-tam / 2) + "px 0 0 " + (-tam / 2) + "px";
        marcas.set(clave, { nodo, nx, ny, n: g.n, tipo: null });
        capaMarcas.append(nodo);
      }
    } else {
      for (const r of datos.puntos) {
        const estado = modo === "atencion" ? r.estado_atencion : (r.estado_calidad || "sin_calcular"), firma = estado + r.prioridad + (r.vencido ? "v" : "") + (r.por_confirmar ? "c" : "");
        vigentes.add(r.id);
        const previa = marcas.get(r.id);
        if (previa && previa.firma === firma) continue;
        if (previa) previa.nodo.remove();
        const [nx, ny] = enMundo(r.lon, r.lat);
        const nodo = el("button", { type: "button", "data-arrastra": "", "data-id": r.id, class: "marcador " + (colorPor === "tipo" ? "por-tipo c-" + r.categoria : "m-" + (r.por_confirmar && modo === "atencion" ? "por_confirmar" : estado)) +
            (r.prioridad === "alta" && modo === "atencion" && (estado === "nuevo" || estado === "en_atencion") ? " alta" : "") + (r.id === elegido ? " elegido" : ""),
          "aria-label": mayuscula(uno) + " " + r.id + ", " + nombreCategoria(r.categoria) + ", " + (nombres[estado] || estado) + (r.vencido && modo === "atencion" ? ", fuera de plazo" : "") }, el("span", { class: "gota" }, icono(r.categoria, "icono icono-marca")));
        nodo.style.zIndex = String(Math.max(1, Math.round((ny - 0.5) * 1e6) % 20000));       // el de más al sur va delante, como en un plano
        marcas.set(r.id, { nodo, nx, ny, n: 1, firma, tipo: colorPor === "tipo" ? r.categoria : estado });
        capaMarcas.append(nodo);
      }
    }
    for (const [clave, m] of marcas) if (!vigentes.has(clave)) { m.nodo.remove(); marcas.delete(clave); }
    // «Ver en el mapa»: el punto llega con los datos; si los filtros lo dejan fuera, queda señalado con un pin
    if (buscado !== null && marcas.has(buscado)) { const id = buscado; buscado = null; trazo = null; if (opciones.ficha || opciones.alElegir) elegir(datos.puntos.find((p) => p.id === id)); }
    if (elegido !== null && !marcas.has(elegido)) soltarPunto();
    contar();
  }

  function contar() {
    if (!llegaron) { cuenta.textContent = "Cargando…"; return; }
    if (datos.tipo === "grupos") cuenta.textContent = num(datos.total) + " " + varios + ", agrupados";
    else if (ocultos.size) cuenta.textContent = num([...marcas.values()].filter((m) => !ocultos.has(m.tipo)).length) + " de " + num(datos.total) + " " + varios;
    else cuenta.textContent = datos.total ? num(datos.total) + " " + (datos.total === 1 ? uno : varios) + " en esta parte" : "Sin " + varios + " en esta parte";
    if (opciones.alCambiarCuenta) opciones.alCambiarCuenta(cuenta.textContent);
  }

  function pintarLeyenda() {
    if (!conDatos) return;
    const estados = modo === "atencion" ? ["nuevo", "en_atencion", "resuelto", "no_procede"] : ["aceptar", "revisar", "descartar"];
    const items = colorPor === "tipo" ? categorias().map((c) => [c.id, c.nombre, "c-" + c.id, c.id]) : estados.map((e) => [e, nombres[e] || e, "m-" + e, null]);
    leyenda.replaceChildren(...items.map(([clave, texto, clase, dibujo]) => el("button", { type: "button", class: "item-leyenda " + clase, "aria-pressed": String(!ocultos.has(clave)), title: "Mostrar u ocultar «" + texto + "»",
      onclick: (e) => {
        if (ocultos.has(clave)) ocultos.delete(clave); else ocultos.add(clave);
        e.currentTarget.setAttribute("aria-pressed", String(!ocultos.has(clave)));
        contar(); camara.dibujarYa();
      } }, el("i", {}, dibujo ? icono(dibujo) : null), texto)));
  }

  // Cada parroquia se traza una vez, en coordenadas de un zoom fijo; después solo se estira y se mueve.
  const Z_REF = 14, LADO_REF = 256 * 2 ** Z_REF;
  let zonasHechas = null, origen = [0, 0];
  function prepararZonas() {
    const zonas = ctx().zonas || [];
    if (zonasHechas === zonas) return;
    zonasHechas = zonas;
    const z = ctx().config.zona, [ox, oy] = enMundo((z.lon_min + z.lon_max) / 2, (z.lat_min + z.lat_max) / 2);
    origen = [ox * LADO_REF, oy * LADO_REF];
    const caminos = [], textos = [];
    for (const zona of zonas) {
      if (!zona.geometria) continue;
      const poligonos = zona.geometria.type === "MultiPolygon" ? zona.geometria.coordinates : [zona.geometria.coordinates];
      let d = "", mayor = 0, centro = null;
      for (const poligono of poligonos) for (const anillo of poligono) {
        let a = 0, cx = 0, cy = 0, antes = null;            // el centro por área: el nombre cae dentro de la figura
        anillo.forEach(([lon, lat], i) => {
          const [x, y] = enMundo(lon, lat), px = x * LADO_REF - origen[0], py = y * LADO_REF - origen[1];
          d += (i ? "L" : "M") + px.toFixed(1) + " " + py.toFixed(1);
          if (antes) { const f = antes[0] * py - px * antes[1]; a += f; cx += (antes[0] + px) * f; cy += (antes[1] + py) * f; }
          antes = [px, py];
        });
        d += "Z";
        if (Math.abs(a) > mayor) { mayor = Math.abs(a); centro = [(cx / (3 * a) + origen[0]) / LADO_REF, (cy / (3 * a) + origen[1]) / LADO_REF]; }
      }
      caminos.push(svg("path", { d, class: "zona-forma", "vector-effect": "non-scaling-stroke" }));
      const t = svg("text", { class: "zona-nombre" });
      t.textContent = zona.nombre;
      if (centro) textos.push(Object.assign(t, { __lugar: centro }));
    }
    formas.replaceChildren(...caminos);
    letreros.replaceChildren(...textos);
  }

  // ---------- la ruta: una línea con borde (se lee sobre cualquier calle), quien va y el destino ----------
  const marcaAqui = el("div", { class: "ruta-aqui", role: "img", "aria-label": "Tu ubicación" }, el("b"), el("i"));
  const marcaDestino = el("div", { class: "ruta-destino", role: "img", "aria-label": "El reporte" }, el("span", { class: "gota" }));
  const caminoDe = (puntos) => puntos.map(([lat, lon], i) => { const [x, y] = enMundo(lon, lat); return (i ? "L" : "M") + (x * LADO_REF - origen[0]).toFixed(2) + " " + (y * LADO_REF - origen[1]).toFixed(2); }).join("");
  function prepararTrazo() {
    lineaRuta.replaceChildren();
    if (!trazo || !trazo.puntos || trazo.puntos.length < 2) return;
    const z = ctx().config.zona, [ox, oy] = enMundo((z.lon_min + z.lon_max) / 2, (z.lat_min + z.lat_max) / 2);
    origen = [ox * LADO_REF, oy * LADO_REF];
    const recta = trazo.recta ? " recta" : "", d = caminoDe(trazo.puntos);
    lineaRuta.append(svg("path", { d, class: "ruta-borde" + recta, "vector-effect": "non-scaling-stroke" }), svg("path", { d, class: "ruta-linea" + recta, "vector-effect": "non-scaling-stroke" }));
    if (trazo.hecho && trazo.hecho.length > 1) lineaRuta.append(svg("path", { d: caminoDe(trazo.hecho), class: "ruta-hecha", "vector-effect": "non-scaling-stroke" }));
  }
  // Lugares numerados (el recorrido de una cuadrilla): { id, lat, lon, texto, clase, nombre }. El que sigue va resaltado.
  let paradas = [];
  function ponerParadas(lista) {
    for (const p of paradas) p.nodo.remove();
    paradas = lista.map((p) => ({ lat: p.lat, lon: p.lon, nodo: el("button", { type: "button", "data-arrastra": "", "data-id": p.id, class: "parada " + (p.clase || ""), "aria-label": p.nombre }, el("span", {}, p.icono ? icono(p.icono) : p.texto)) }));
  }
  function encuadrarTrazo(suave) {
    if (!trazo && !paradas.length) return;
    if (!trazo || paradas.length) { camara.encuadrar([...paradas.map((p) => [p.lat, p.lon])], { arriba: 44, abajo: 34 + tapado(), lados: 70 }, suave, 16.5); return; }
    const puntos = [...(trazo.puntos || []), ...(trazo.aqui ? [trazo.aqui] : []), ...(trazo.destino ? [trazo.destino] : [])];
    if (puntos.length) camara.encuadrar(puntos, trazo.borde || { arriba: 70, abajo: 50, lados: 50 }, suave, puntos.length > 1 ? 17 : 16.5);
  }

  // ---------- mapa de calor ----------
  // Primero se acumula la densidad (cuántos hay cerca) y luego se pinta con una escala de un solo tono (--calor-1 a --calor-5 en
  // estilo.css): más oscuro de día, más brillante de noche, siempre = más. Se lee igual con daltonismo.
  let escalaCalor = null, vistaCalor = null;
  const densidad = document.createElement("canvas");
  function tonos() {
    if (escalaCalor) return escalaCalor;
    const css = getComputedStyle(document.documentElement);
    const paradas = [1, 2, 3, 4, 5].map((i) => { const h = css.getPropertyValue("--calor-" + i).trim().replace("#", "") || "e58e00"; return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)); });
    escalaCalor = new Uint8ClampedArray(256 * 3);
    for (let v = 0; v < 256; v++) {
      const t = v / 255 * 4, i = Math.min(3, Math.floor(t)), f = t - i;
      for (let k = 0; k < 3; k++) escalaCalor[v * 3 + k] = paradas[i][k] + (paradas[i + 1][k] - paradas[i][k]) * f;
    }
    return escalaCalor;
  }
  function dibujarCalor(centros, moviendo) {
    if (!calor) { if (lienzo.width) lienzo.width = lienzo.height = 0; vistaCalor = null; return; }
    if (moviendo && vistaCalor) {              // mientras se mueve se estira la mancha ya hecha; al parar se vuelve a calcular
      const e = 2 ** (vista.z - vistaCalor.z), n = 256 * 2 ** vista.z, [ax, ay] = enMundo(vistaCalor.lon, vistaCalor.lat), [bx, by] = enMundo(vista.lon, vista.lat);
      lienzo.style.transform = "translate(" + ((ax - bx) * n + vista.w / 2 - vistaCalor.w / 2 * e) + "px," + ((ay - by) * n + vista.h / 2 - vistaCalor.h / 2 * e) + "px) scale(" + e + ")";
      return;
    }
    vistaCalor = { ...vista };
    lienzo.style.transform = "none";
    lienzo.width = vista.w; lienzo.height = vista.h;
    const w = Math.ceil(vista.w / 2), h = Math.ceil(vista.h / 2);         // a media resolución: igual de suave y cuatro veces más rápido
    densidad.width = w; densidad.height = h;
    const d = densidad.getContext("2d", { willReadFrequently: true });
    for (const [px, py, n] of centros) {
      const radio = (40 + Math.min(40, Math.log2(n) * 6)) / 2, x = px / 2, y = py / 2;
      if (x < -radio || y < -radio || x > w + radio || y > h + radio) continue;
      const g = d.createRadialGradient(x, y, 0, x, y, radio);
      g.addColorStop(0, "rgba(0, 0, 0, " + Math.min(0.6, 0.22 + Math.log2(n) * 0.05) + ")"); g.addColorStop(1, "rgba(0, 0, 0, 0)");
      d.fillStyle = g; d.fillRect(x - radio, y - radio, radio * 2, radio * 2);
    }
    const img = d.getImageData(0, 0, w, h), px = img.data, lut = tonos();
    for (let k = 0; k < px.length; k += 4) {
      const a = px[k + 3];
      if (!a) continue;
      px[k] = lut[a * 3]; px[k + 1] = lut[a * 3 + 1]; px[k + 2] = lut[a * 3 + 2];
      px[k + 3] = Math.min(225, 70 + a * 1.4);   // hasta lo más leve se ve; lo denso no tapa del todo el mapa
    }
    d.putImageData(img, 0, 0);
    const c = lienzo.getContext("2d");
    c.imageSmoothingEnabled = true;
    c.drawImage(densidad, 0, 0, vista.w, vista.h);
  }

  // ---------- un cuadro ----------
  function dibujar(_, moviendo) {
    if (!activo || !ctx().config) return;
    fondo.dibujar(vista, moviendo);
    const n = 256 * 2 ** vista.z, [mx, my] = enMundo(vista.lon, vista.lat), ox = mx * n - vista.w / 2, oy = my * n - vista.h / 2, e = n / LADO_REF;
    const mover = (nodo, x, y) => { nodo.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)"; };
    capaZonas.style.display = verZonas ? "" : "none";
    if (verZonas) {
      prepararZonas();
      formas.setAttribute("transform", "translate(" + (origen[0] * e - ox) + " " + (origen[1] * e - oy) + ") scale(" + e + ")");
      letreros.style.display = vista.z >= 11.9 && vista.z < 16.6 ? "" : "none";
      const puestos = [];                                     // un nombre no se escribe sobre otro: se corre un renglón o espera a que se acerquen
      for (const t of letreros.children) {
        const x = t.__lugar[0] * n - ox, medio = t.textContent.length * 3.9 + 4;
        const y = [0, 17, -17].map((c) => t.__lugar[1] * n - oy + c).find((c) => !puestos.some((q) => Math.abs(q.x - x) < q.medio + medio && Math.abs(q.y - c) < 16));
        t.style.display = y === undefined ? "none" : "";
        if (y === undefined) continue;
        puestos.push({ x, y, medio });
        t.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")");
      }
    }
    if (lineaRuta.firstChild) lineaRuta.setAttribute("transform", "translate(" + (origen[0] * e - ox) + " " + (origen[1] * e - oy) + ") scale(" + e + ")");
    for (const p of paradas) { const [x, y] = enMundo(p.lon, p.lat); mover(p.nodo, x * n - ox, y * n - oy); if (!p.nodo.isConnected) capaMarcas.append(p.nodo); }
    const quien = trazo && trazo.aqui ? { lat: trazo.aqui[0], lon: trazo.aqui[1], precision: trazo.precision, rumbo: trazo.rumbo } : persona && persona.lat !== undefined ? persona : null;
    for (const [marca, punto] of [[marcaAqui, quien], [marcaDestino, trazo && trazo.destino ? { lat: trazo.destino[0], lon: trazo.destino[1] } : null]]) {
      if (!punto) { marca.remove(); continue; }
      const [x, y] = enMundo(punto.lon, punto.lat);
      mover(marca, x * n - ox, y * n - oy);
      if (!marca.isConnected) capaMarcas.append(marca);
    }
    if (quien) {
      const radio = Math.min(vista.w, (quien.precision || 0) / metrosPorPixel(quien.lat, vista.z));
      marcaAqui.style.setProperty("--radio", (radio > 14 ? radio : 0).toFixed(0) + "px");
      marcaAqui.classList.toggle("con-rumbo", Number.isFinite(quien.rumbo));
      if (Number.isFinite(quien.rumbo)) marcaAqui.style.setProperty("--rumbo", quien.rumbo.toFixed(0) + "deg");
    }
    capaMarcas.classList.toggle("de-lejos", vista.z < Z_PIN || calor);
    const centros = [];
    for (const m of marcas.values()) {
      const x = m.nx * n - ox, y = m.ny * n - oy, fuera = ocultos.has(m.tipo) || x < -60 || y < -60 || x > vista.w + 60 || y > vista.h + 70;
      if (m.nodo.hidden !== fuera) m.nodo.hidden = fuera;
      if (fuera && !(calor && !ocultos.has(m.tipo))) continue;
      if (!fuera) mover(m.nodo, x, y);
      centros.push([x, y, m.n]);
    }
    dibujarCalor(centros, moviendo);
  }

  return {
    elemento: bloque,
    mostrar() {
      activo = true;
      if (conDatos && !leyenda.childElementCount) pintarLeyenda();
      camara.medir();
      if (!ajustado && vista.w) { ajustar(); ajustado = true; }
      contar(); camara.dibujarYa(); cambio();
    },
    ocultar() { activo = false; verCapas(false); if (persona) olvidarPersona(); },
    recargar() { cambio(); },
    redibujar() { camara.dibujar(); },
    soltar: soltarPunto,
    // elige un punto por su número aunque todavía no esté dibujado (la fila que se tocó en la lista trae el lugar)
    elegir(punto) {
      if (!activo) return;
      const este = (datos.puntos || []).find((p) => p.id === punto.id && marcas.has(p.id));
      ajustado = true;
      if (este) { elegir(este, [este]); return; }
      buscado = punto.id; soltarPunto();
      traerALaVista(punto, true, Math.max(vista.z, Z_PIN + 1));
    },
    paradas(lista) { ponerParadas(lista); camara.dibujar(); },
    area: areaVisible,
    acomodar(punto) { if (punto) traerALaVista(punto); else { camara.medir(); camara.dibujar(); } },
    verTodo: (suave = true) => ajustar(suave),
    // ruta: { puntos, recta, hecho, aqui, precision, rumbo, destino, borde }
    trazar(nuevo) { const otra = !trazo || !nuevo || trazo.puntos !== nuevo.puntos || trazo.hecho !== nuevo.hecho; trazo = nuevo; if (otra) prepararTrazo(); camara.dibujar(); },
    encuadrarRuta(suave = true) { camara.medir(); ajustado = true; encuadrarTrazo(suave); },
    ir(lugar, suave = true) { camara.medir(); ajustado = true; camara.ir(lugar, suave); },
    centrarEn(lat, lon, id = null) {
      ajustado = true;
      soltarPunto();
      buscado = id; trazo = { puntos: [], destino: [lat, lon] };
      camara.medir();
      camara.ir({ lat, lon, z: 17 }, false);
      if (activo) cambio();
    },
    grande: () => enPantallaCompleta,
  };
}
