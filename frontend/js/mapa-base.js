// Mapa propio y liviano (mosaicos CARTO/OpenStreetMap + puntos + zonas). No usa librerias externas.
// Lo usan el panel (puntos de calidad o de atencion) y el mapa publico de transparencia. Pide solo lo que se ve en
// pantalla; si hay muchos puntos llegan agrupados.
import { aGeo, aMundo, dibujarMosaicos, limpiarMosaicos, avisoSinRed } from "./geomapa.js";
import { el, icono } from "./interfaz.js";

const ZMIN = 11, ZMAX = 19, SVG = "http://www.w3.org/2000/svg";
const num = (n) => Number(n).toLocaleString("es-EC");

// opciones:
//   modo: "calidad" | "atencion"         contexto(): { config, zonas }      pedir(bbox, zoom) -> { tipo, total, puntos|grupos }
//   nombres: { estado: texto }           nombreCategoria(id)               datos: false (solo fondo y zonas)
//   alTocar(lat, lon): toque en un lugar vacio del mapa      trazar({ puntos, recta, aqui, destino }): dibuja una ruta encima
//   alAbrir(id, punto)                   alCambiarCuenta(texto)            interruptores: { calor, zonas }   unidad: ["problema", "problemas"]
export function crearMapaBase(opciones = {}) {
  const modo = opciones.modo || "calidad";
  const ctx = () => opciones.contexto();
  const [uno, varios] = opciones.unidad || ["reporte", "reportes"];
  const nombreCategoria = (id) => (opciones.nombreCategoria ? opciones.nombreCategoria(id) : id);
  const verCalor = opciones.interruptores ? opciones.interruptores.calor !== false : true;
  const vista = { z: 14, lon: -79.2, lat: -3.99, w: 0, h: 0 };
  const mosaicos = new Map(), marcas = new Map(), punteros = new Map();
  let activo = false, ajustado = false, calor = false, verZonas = !(opciones.interruptores && opciones.interruptores.zonas === false), trazo = null, datos = { tipo: "puntos", puntos: [], total: 0 };
  // Colorear puntos y calor por estado (calidad o atencion) o por tipo de problema; cada elemento de la leyenda se toca
  // para mostrarlo u ocultarlo (tambien en el calor). Asi cualquiera controla el mapa sin menus ni filtros escondidos.
  const porTipoPosible = opciones.colorPorTipo === true && opciones.datos !== false;
  let colorPor = "estado";
  const ocultos = new Set();
  const categorias = () => (ctx().config && ctx().config.categorias) || [];
  // Mapa de calor: primero se acumula la densidad (cuantos reportes hay cerca) y luego se pinta con una escala de un
  // solo tono (--calor-1 a --calor-5 en estilo.css): mas oscuro en claro, mas brillante en oscuro, siempre = mas reportes.
  // Asi se lee igual con daltonismo y no se mezclan colores de tipos distintos.
  let escalaCalor = null, temaCalor = "";
  function escala() {
    const tema = document.documentElement.dataset.tema || "";
    if (escalaCalor && tema === temaCalor) return escalaCalor;
    const css = getComputedStyle(document.documentElement);
    const paradas = [1, 2, 3, 4, 5].map((i) => { const h = css.getPropertyValue("--calor-" + i).trim().replace("#", "") || "e58e00";
      return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16)); });
    escalaCalor = new Uint8ClampedArray(256 * 3);
    for (let v = 0; v < 256; v++) {
      const t = v / 255 * 4, i = Math.min(3, Math.floor(t)), f = t - i;
      for (let k = 0; k < 3; k++) escalaCalor[v * 3 + k] = paradas[i][k] + (paradas[i + 1][k] - paradas[i][k]) * f;
    }
    temaCalor = tema;
    return escalaCalor;
  }
  const densidad = document.createElement("canvas");
  let arrastrado = false, distanciaInicial = 0, ultimaRueda = 0, reloj = null, pedido = 0;

  const capaMosaicos = el("div", { class: "capa-mosaicos" });
  const capaZonas = document.createElementNS(SVG, "svg");
  capaZonas.setAttribute("class", "capa-zonas");
  capaZonas.setAttribute("aria-hidden", "true");
  const capaRuta = document.createElementNS(SVG, "svg");
  capaRuta.setAttribute("class", "capa-zonas capa-ruta");
  capaRuta.setAttribute("aria-hidden", "true");
  const capaMarcas = el("div", { class: "capa-marcas" });
  const lienzo = el("canvas", { class: "capa-calor", "aria-hidden": "true" });
  const cuenta = el("span", { class: "mapa-cuenta" });
  const leyendaEstados = modo === "atencion" ? ["nuevo", "en_atencion", "resuelto", "no_procede"] : ["aceptar", "revisar", "descartar"];
  const nombres = opciones.nombres || {};
  const leyenda = el("div", { class: "leyenda-mapa", role: "group", "aria-label": "Mostrar u ocultar en el mapa" });
  const selectorColor = porTipoPosible ? el("div", { class: "segmentos segmentos-mapa", role: "group", "aria-label": "Colorear por" },
    ...[["estado", "Estado"], ["tipo", "Tipo"]].map(([v, t]) => el("button", { type: "button", "data-color": v, "aria-pressed": String(v === colorPor), text: t,
      onclick: () => {
        if (colorPor === v) return;
        colorPor = v; ocultos.clear();
        selectorColor.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.color === v)));
        limpiarMarcas(); pintarLeyenda(); dibujar();
      } }))) : null;
  // escala del calor: solo se ve con el calor encendido
  const escalaVisible = el("div", { class: "escala-calor", role: "img", "aria-label": "Escala del mapa de calor: el color más intenso indica más reportes juntos" },
    el("span", { text: "Pocos" }), el("i", { "aria-hidden": "true" }), el("span", { text: "Muchos" }));
  const caja = el("div", { class: "mapa" }, capaMosaicos, capaZonas, capaRuta, lienzo, capaMarcas, avisoSinRed(),
    el("div", { class: "mapa-arriba" }, cuenta,
      el("div", { class: "interruptores" }, selectorColor,
        opciones.datos !== false && verCalor ? el("label", { class: "interruptor" }, el("input", { type: "checkbox", onchange: (e) => { calor = e.target.checked; caja.classList.toggle("con-calor", calor); dibujar(); } }), el("span", { text: "Calor" })) : null,
        !opciones.interruptores || opciones.interruptores.zonas !== false ? el("label", { class: "interruptor" }, el("input", { type: "checkbox", checked: true, onchange: (e) => { verZonas = e.target.checked; dibujar(); } }), el("span", { text: "Zonas" })) : null)),
    // abajo, en una sola columna: los controles siempre quedan encima del pie, mida lo que mida (la leyenda puede ocupar 2 lineas)
    el("div", { class: "mapa-abajo" },
      el("div", { class: "mapa-flotantes" }, escalaVisible,
      el("div", { class: "mapa-controles" },
        el("button", { type: "button", class: "boton-vidrio", "aria-label": "Acercar", onclick: () => zoomEn(1, vista.w / 2, vista.h / 2) }, icono("mas")),
        el("button", { type: "button", class: "boton-vidrio", "aria-label": "Alejar", onclick: () => zoomEn(-1, vista.w / 2, vista.h / 2) }, icono("menos")),
        el("button", { type: "button", class: "boton-vidrio", "aria-label": "Centrar en el área atendida", onclick: () => { ajustar(); cambio(); } }, icono("centrar")))),
      el("div", { class: "mapa-pie" },
        opciones.datos !== false ? leyenda : el("span"),
        el("span", { class: "atribucion", text: "© OpenStreetMap · © CARTO" }))));

  // ---------- gestos: arrastrar, pellizcar, rueda, doble toque ----------
  caja.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".mapa-arriba, .mapa-controles, .mapa-pie")) return;
    punteros.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
    arrastrado = false;
    if (punteros.size === 2) distanciaInicial = distanciaEntrePunteros();
  });
  window.addEventListener("pointermove", (e) => {
    const p = punteros.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > 5) arrastrado = true;
    if (punteros.size === 1) {
      const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z);
      [vista.lon, vista.lat] = aGeo(cx - dx, cy - dy, vista.z);
      vista.lat = Math.max(-84, Math.min(84, vista.lat));
      dibujar();
    } else if (punteros.size === 2 && distanciaInicial) {
      const razon = distanciaEntrePunteros() / distanciaInicial;
      if (razon > 1.5 || razon < 0.67) {
        const [a, b] = [...punteros.values()], c = caja.getBoundingClientRect();
        zoomEn(razon > 1 ? 1 : -1, (a.x + b.x) / 2 - c.left, (a.y + b.y) / 2 - c.top);
        distanciaInicial = distanciaEntrePunteros();
      }
    }
  });
  const soltar = (e) => {
    if (!punteros.has(e.pointerId)) return;
    punteros.delete(e.pointerId); distanciaInicial = 0;
    if (arrastrado) cambio();
    setTimeout(() => { arrastrado = false; }, 0);
  };
  window.addEventListener("pointerup", soltar);
  window.addEventListener("pointercancel", soltar);
  caja.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (Date.now() - ultimaRueda < 260) return;
    ultimaRueda = Date.now();
    const c = caja.getBoundingClientRect();
    zoomEn(e.deltaY < 0 ? 1 : -1, e.clientX - c.left, e.clientY - c.top);
  }, { passive: false });
  // un toque quieto en el fondo (no en un punto ni en un boton): sirve para elegir un lugar, por ejemplo de donde salir
  if (opciones.alTocar) caja.addEventListener("click", (e) => {
    if (arrastrado || e.detail > 1 || e.target.closest("button, a, .mapa-arriba, .mapa-controles, .mapa-pie")) return;
    const c = caja.getBoundingClientRect(), [cx, cy] = aMundo(vista.lon, vista.lat, vista.z);
    const [lon, lat] = aGeo(cx - vista.w / 2 + e.clientX - c.left, cy - vista.h / 2 + e.clientY - c.top, vista.z);
    opciones.alTocar(lat, lon);
  });
  caja.addEventListener("dblclick", (e) => { const c = caja.getBoundingClientRect(); zoomEn(1, e.clientX - c.left, e.clientY - c.top); });
  capaMarcas.addEventListener("click", (e) => {
    const marca = e.target.closest(".marcador, .grupo");
    if (!marca || arrastrado) return;
    if (marca.classList.contains("grupo")) {            // un grupo: se acerca para separarlo
      vista.lat = Number(marca.dataset.lat); vista.lon = Number(marca.dataset.lon);
      zoomEn(2, vista.w / 2, vista.h / 2);
    } else if (opciones.alAbrir) {
      const id = Number(marca.dataset.id);
      opciones.alAbrir(id, (datos.puntos || []).find((p) => p.id === id));
    }
  });
  new ResizeObserver(() => { medir(); if (activo) { dibujar(); cambio(); } }).observe(caja);
  document.addEventListener("mcs-tema", () => { limpiarMosaicos(mosaicos); if (activo) dibujar(); });

  const distanciaEntrePunteros = () => { const [a, b] = [...punteros.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  function medir() { vista.w = caja.clientWidth; vista.h = caja.clientHeight; }

  function ajustar() {
    const z = ctx().config.zona;
    vista.lon = (z.lon_min + z.lon_max) / 2; vista.lat = (z.lat_min + z.lat_max) / 2; vista.z = ZMIN;
    for (let zoom = ZMAX; zoom >= ZMIN; zoom--) {
      const [x1, y1] = aMundo(z.lon_min, z.lat_max, zoom), [x2, y2] = aMundo(z.lon_max, z.lat_min, zoom);
      if (x2 - x1 <= vista.w * 0.9 && y2 - y1 <= vista.h * 0.9) { vista.z = zoom; break; }
    }
  }

  function zoomEn(paso, px, py) {
    const nuevo = Math.max(ZMIN, Math.min(ZMAX, vista.z + paso));
    if (nuevo === vista.z) return;
    const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z), escala = 2 ** (nuevo - vista.z);
    const wx = (cx - vista.w / 2 + px) * escala, wy = (cy - vista.h / 2 + py) * escala;
    [vista.lon, vista.lat] = aGeo(wx - px + vista.w / 2, wy - py + vista.h / 2, nuevo);
    vista.z = nuevo;
    limpiarMarcas();
    dibujar();
    cambio();
  }

  function caja_geo() {
    const [cx, cy] = aMundo(vista.lon, vista.lat, vista.z);
    const [oeste, norte] = aGeo(cx - vista.w / 2, cy - vista.h / 2, vista.z), [este, sur] = aGeo(cx + vista.w / 2, cy + vista.h / 2, vista.z);
    return [Math.max(-180, oeste), Math.max(-90, sur), Math.min(180, este), Math.min(90, norte)].map((v) => v.toFixed(6)).join(",");
  }

  // pide los datos del area visible (espera a que el mapa se quede quieto)
  function cambio() {
    if (!activo || opciones.datos === false || !vista.w || !vista.h) return;
    clearTimeout(reloj);
    reloj = setTimeout(async () => {
      const mio = ++pedido;
      try {
        // el operador ve un punto por problema (las confirmaciones van dentro); el visualizador ve todos los reportes
        const r = await opciones.pedir(caja_geo(), vista.z);
        if (mio !== pedido) return;                 // llego una respuesta vieja: se ignora
        datos = r;
        limpiarMarcas();
        dibujar();
      } catch (e) { cuenta.textContent = "No se pudieron cargar los puntos"; }
    }, 250);
  }

  function limpiarMarcas() { for (const m of marcas.values()) m.remove(); marcas.clear(); }

  function pintarLeyenda() {
    if (opciones.datos === false) return;
    const items = colorPor === "tipo" ? categorias().map((c) => [c.id, c.nombre, "c-" + c.id]) : leyendaEstados.map((e) => [e, nombres[e] || e, "m-" + e]);
    leyenda.replaceChildren(...items.map(([clave, texto, clase]) => el("button", { type: "button", class: "item-leyenda " + clase,
      "aria-pressed": String(!ocultos.has(clave)), title: "Mostrar u ocultar «" + texto + "»",
      onclick: (e) => {
        if (ocultos.has(clave)) ocultos.delete(clave); else ocultos.add(clave);
        e.currentTarget.setAttribute("aria-pressed", String(!ocultos.has(clave)));
        dibujar();
      } }, el("i"), texto)));
  }

  function dibujarZonas(ox, oy) {
    capaZonas.setAttribute("width", vista.w); capaZonas.setAttribute("height", vista.h);
    const piezas = [];
    if (verZonas) {
      for (const zona of ctx().zonas || []) {
        if (!zona.geometria) continue;
        const poligonos = zona.geometria.type === "MultiPolygon" ? zona.geometria.coordinates : [zona.geometria.coordinates];
        let d = "", sx = 0, sy = 0, n = 0;
        for (const poligono of poligonos) for (const anillo of poligono) {
          anillo.forEach(([lon, lat], i) => {
            const [x, y] = aMundo(lon, lat, vista.z);
            d += (i ? "L" : "M") + (x - ox).toFixed(1) + " " + (y - oy).toFixed(1);
            sx += x - ox; sy += y - oy; n++;
          });
          d += "Z";
        }
        const camino = document.createElementNS(SVG, "path");
        camino.setAttribute("d", d);
        camino.setAttribute("class", "zona-forma");
        piezas.push(camino);
        if (vista.z >= 14 && n) {
          const texto = document.createElementNS(SVG, "text");
          texto.setAttribute("x", (sx / n).toFixed(0)); texto.setAttribute("y", (sy / n).toFixed(0));
          texto.setAttribute("class", "zona-nombre");
          texto.textContent = zona.nombre;
          piezas.push(texto);
        }
      }
    }
    capaZonas.replaceChildren(...piezas);
  }

  // La ruta: una linea con borde (se lee sobre cualquier calle), el circulo de quien va y el pin del destino.
  const marcaAqui = el("div", { class: "ruta-aqui", role: "img", "aria-label": "Tu ubicación" }, el("i"));
  const marcaDestino = el("div", { class: "ruta-destino", role: "img", "aria-label": "El reporte" }, icono("pin"));
  function dibujarTrazo(ox, oy) {
    capaRuta.replaceChildren();
    for (const [marca, punto] of [[marcaAqui, trazo && trazo.aqui], [marcaDestino, trazo && trazo.destino]]) {
      if (!punto) { marca.remove(); continue; }
      const [x, y] = aMundo(punto[1], punto[0], vista.z);
      marca.style.transform = "translate(" + (x - ox).toFixed(1) + "px," + (y - oy).toFixed(1) + "px)";
      if (!marca.isConnected) capaMarcas.append(marca);
    }
    if (!trazo || !trazo.puntos || trazo.puntos.length < 2) return;
    capaRuta.setAttribute("width", vista.w); capaRuta.setAttribute("height", vista.h);
    const d = trazo.puntos.map(([lat, lon], i) => { const [x, y] = aMundo(lon, lat, vista.z); return (i ? "L" : "M") + (x - ox).toFixed(1) + " " + (y - oy).toFixed(1); }).join("");
    for (const clase of ["ruta-borde", "ruta-linea"]) {
      const linea = document.createElementNS(SVG, "path");
      linea.setAttribute("d", d);
      linea.setAttribute("class", clase + (trazo.recta ? " recta" : ""));
      capaRuta.append(linea);
    }
  }

  function encuadrar(puntos) {
    medir();                                  // el panel de abajo pudo crecer y achicar el mapa
    if (!puntos.length || !vista.w) return;
    const lats = puntos.map((p) => p[0]), lons = puntos.map((p) => p[1]);
    const [sur, norte, oeste, este] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
    vista.lat = (sur + norte) / 2; vista.lon = (oeste + este) / 2; vista.z = ZMIN;
    for (let zoom = 17; zoom >= ZMIN; zoom--) {
      const [x1, y1] = aMundo(oeste, norte, zoom), [x2, y2] = aMundo(este, sur, zoom);
      if (x2 - x1 <= vista.w * 0.74 && y2 - y1 <= vista.h * 0.62) { vista.z = zoom; break; }
    }
    ajustado = true;
    dibujar();
  }

  function dibujar() {
    if (!vista.w || !ctx().config) return;
    const [ox, oy] = dibujarMosaicos(capaMosaicos, mosaicos, vista);
    dibujarZonas(ox, oy);
    dibujarTrazo(ox, oy);
    const centros = [];
    if (datos.tipo === "grupos") {
      cuenta.textContent = num(datos.total) + " " + varios + " en el mapa (agrupados)";
      for (const g of datos.grupos) {
        const [x, y] = aMundo(g.lon, g.lat, vista.z), px = x - ox, py = y - oy;
        const clave = "g" + g.lat.toFixed(5) + g.lon.toFixed(5);
        let marca = marcas.get(clave);
        if (!marca) {
          const tam = Math.round(30 + Math.min(34, Math.log2(g.n) * 4));
          marca = el("button", { type: "button", class: "grupo", "data-lat": g.lat, "data-lon": g.lon, "aria-label": g.n + " " + varios + "; toca para acercar", text: g.n > 999 ? Math.round(g.n / 1000) + " k" : String(g.n) });
          marca.style.width = marca.style.height = tam + "px";
          marca.style.margin = (-tam / 2) + "px 0 0 " + (-tam / 2) + "px";
          marcas.set(clave, marca); capaMarcas.append(marca);
        }
        marca.style.transform = "translate(" + px.toFixed(1) + "px," + py.toFixed(1) + "px)";
        centros.push([px, py, g.n]);
      }
    } else {
      cuenta.textContent = num(datos.total) + " " + (datos.total === 1 ? uno : varios) + " en el mapa";
      for (const r of datos.puntos) {
        const [x, y] = aMundo(r.lon, r.lat, vista.z), px = x - ox, py = y - oy;
        const clase = modo === "atencion" ? r.estado_atencion : (r.estado_calidad || "sin_calcular");
        const clave = colorPor === "tipo" ? r.categoria : clase;
        let marca = marcas.get(r.id);
        if (ocultos.has(clave)) { if (marca) marca.hidden = true; continue; }
        if (!marca) {
          const color = colorPor === "tipo" ? "por-tipo c-" + r.categoria : "m-" + clase;
          marca = el("button", { type: "button", "data-id": r.id, class: "marcador " + color + (r.prioridad === "alta" && modo === "atencion" ? " alta" : ""),
            "aria-label": uno[0].toUpperCase() + uno.slice(1) + " " + r.id + ", " + nombreCategoria(r.categoria) + ", " + (nombres[clase] || clase) });
          // con color por estado, el tipo de problema va dibujado adentro: se ven las dos cosas sin cambiar de modo
          if (colorPor !== "tipo") marca.append(icono(r.categoria, "icono icono-marca"));
          marcas.set(r.id, marca); capaMarcas.append(marca);
        }
        marca.hidden = false;
        marca.style.transform = "translate(" + px.toFixed(1) + "px," + py.toFixed(1) + "px)";
        centros.push([px, py, 1]);
      }
    }
    if (ocultos.size && datos.tipo === "puntos") {
      const visibles = centros.length;
      cuenta.textContent = num(visibles) + " de " + num(datos.total) + " " + varios + " visibles";
    }
    if (opciones.alCambiarCuenta) opciones.alCambiarCuenta(cuenta.textContent);
    lienzo.width = calor ? vista.w : 0; lienzo.height = calor ? vista.h : 0;
    if (calor && vista.w && vista.h) {
      // a media resolucion: la mancha es suave igual y el calculo es cuatro veces mas rapido
      const w = Math.ceil(vista.w / 2), h = Math.ceil(vista.h / 2);
      densidad.width = w; densidad.height = h;
      const d = densidad.getContext("2d", { willReadFrequently: true });
      for (const [px, py, n] of centros) {
        const radio = (40 + Math.min(40, Math.log2(n) * 6)) / 2, x = px / 2, y = py / 2;
        const g = d.createRadialGradient(x, y, 0, x, y, radio);
        g.addColorStop(0, "rgba(0, 0, 0, " + Math.min(0.6, 0.22 + Math.log2(n) * 0.05) + ")"); g.addColorStop(1, "rgba(0, 0, 0, 0)");
        d.fillStyle = g; d.fillRect(x - radio, y - radio, radio * 2, radio * 2);
      }
      const img = d.getImageData(0, 0, w, h), px = img.data, lut = escala();
      for (let k = 0; k < px.length; k += 4) {
        const a = px[k + 3];
        if (!a) continue;
        px[k] = lut[a * 3]; px[k + 1] = lut[a * 3 + 1]; px[k + 2] = lut[a * 3 + 2];
        px[k + 3] = Math.min(225, 70 + a * 1.4);   // hasta lo mas leve se ve; lo denso no tapa del todo el mapa
      }
      d.putImageData(img, 0, 0);
      const c = lienzo.getContext("2d");
      c.imageSmoothingEnabled = true;
      c.drawImage(densidad, 0, 0, vista.w, vista.h);
    }
  }

  return {
    elemento: caja,
    mostrar() { activo = true; if (!leyenda.childElementCount) pintarLeyenda(); medir(); if (!ajustado && vista.w) { ajustar(); ajustado = true; } dibujar(); cambio(); },
    ocultar() { activo = false; },
    recargar() { cambio(); },
    redibujar() { dibujar(); },
    trazar(nuevo) { trazo = nuevo; dibujar(); },
    encuadrar,
    centrar(lat, lon) { vista.lat = lat; vista.lon = lon; dibujar(); },
    centrarEn(lat, lon) { vista.lat = lat; vista.lon = lon; vista.z = 18; ajustado = true; limpiarMarcas(); if (activo) { dibujar(); cambio(); } },
  };
}
