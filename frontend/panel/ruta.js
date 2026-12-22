// «Cómo llegar»: la ruta desde donde está la persona hasta el reporte, dentro de Urbánica y sobre el mismo mapa.
// La calcula el servidor (POST /reportes/{id}/ruta) con las calles de OpenStreetMap; si ese servicio no responde, se ve la
// línea recta y la distancia. La ubicación se usa solo mientras esta ventana está abierta y no se guarda en ningún lado.
import { ayudaPermisoUbicacion, detectarPlataforma, distanciaM } from "../js/utilidades.js";
import { crearMapaBase } from "../js/mapa-base.js";
import { enviarJson, estado } from "./datos.js";
import { el, icono, nombreCategoria, placa } from "./ui.js";

const FUERA_DE_RUTA_M = 60;          // más lejos que esto de la línea, dos lecturas seguidas, se vuelve a calcular
const ESPERA_ENTRE_RUTAS_MS = 20000;
const LLEGO_M = 25;
const FLECHA = { salida: "centrar", llegada: "pin", vuelta: "ir-vuelta", izquierda: "ir-izquierda", derecha: "ir-derecha", recto: "ir-recto" };

export const distanciaLegible = (m) => (m < 1000 ? Math.max(0, Math.round(m / 10) * 10) + " m" : (m / 1000).toLocaleString("es-EC", { maximumFractionDigits: 1 }) + " km");
export function tiempoLegible(s) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? min + " min" : Math.floor(min / 60) + " h" + (min % 60 ? " " + (min % 60) + " min" : "");
}

// distancia de un punto a la línea de la ruta y qué tramo es el más cercano (en metros, sobre un plano local: sobra en la ciudad)
export function sobreLaRuta(aqui, puntos) {
  const kx = 111320 * Math.cos(aqui[0] * Math.PI / 180), ky = 110574;
  let mejor = { metros: Infinity, tramo: 0 };
  for (let i = 0; i < puntos.length - 1; i++) {
    const ax = (puntos[i][1] - aqui[1]) * kx, ay = (puntos[i][0] - aqui[0]) * ky;
    const dx = (puntos[i + 1][1] - puntos[i][1]) * kx, dy = (puntos[i + 1][0] - puntos[i][0]) * ky;
    const largo = dx * dx + dy * dy, t = largo ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo)) : 0;
    const metros = Math.hypot(ax + t * dx, ay + t * dy);
    if (metros < mejor.metros) mejor = { metros, tramo: i };
  }
  return mejor;
}

// el punto de la línea donde empieza cada indicación, para saber cuál es la siguiente
function tramosDeLosPasos(ruta) {
  let desde = 0;
  return ruta.pasos.map((p) => {
    let mejor = desde, d = Infinity;
    for (let i = desde; i < ruta.puntos.length; i++) {
      const x = distanciaM({ lat: p.lat, lon: p.lon }, { lat: ruta.puntos[i][0], lon: ruta.puntos[i][1] });
      if (x < d) { d = x; mejor = i; }
      if (x < 1) break;
    }
    desde = mejor;
    return mejor;
  });
}

// un solo mapa para todas las rutas: se vuelve a usar en lugar de crear otro cada vez
let mapaRuta = null, alTocarElMapa = null;

export function abrirRuta(r) {
  const destino = [r.lat, r.lon];
  let modo = "auto", aqui = null, precision = null, aMano = false, ruta = null, tramos = [], vigilancia = null;
  let pedido = 0, ultimoCalculo = 0, lejos = 0, abierta = true;

  const ventana = el("dialog", { class: "hoja hoja-ruta", "aria-labelledby": "titulo-ruta" });
  if (!mapaRuta) {
    mapaRuta = crearMapaBase({ datos: false, interruptores: { calor: false, zonas: false }, contexto: () => ({ config: estado.config, zonas: [] }),
      alTocar: (lat, lon) => { if (alTocarElMapa) alTocarElMapa(lat, lon); } });
  }
  const mapa = mapaRuta;
  alTocarElMapa = (lat, lon) => { aMano = true; precision = null; aqui = [lat, lon]; calcular(true); };
  const resumen = el("div", { class: "ruta-resumen", "aria-live": "polite" });
  const siguiente = el("div", { class: "ruta-siguiente", hidden: true });
  const nota = el("p", { class: "paso-ayuda nota" });
  const pasos = el("ol", { class: "ruta-pasos" });
  const detalle = el("details", { class: "plegable", hidden: true }, el("summary", { text: "Indicaciones" }), pasos);
  const miUbicacion = el("button", { type: "button", class: "boton boton-secundario boton-chico", hidden: true, onclick: () => { aMano = false; aqui = null; ubicar(); } }, icono("centrar"), "Usar mi ubicación");
  const modos = el("div", { class: "segmentos", role: "group", "aria-label": "Cómo vas" }, ...[["auto", "En vehículo", "carro"], ["pie", "A pie", "pie"]].map(([clave, texto, dibujo]) =>
    el("button", { type: "button", "aria-pressed": String(clave === modo), onclick: (e) => {
      if (modo === clave) return;
      modo = clave;
      modos.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
      if (aqui) calcular(true);
    } }, icono(dibujo), texto)));

  ventana.append(el("div", { class: "hoja-caja" },
    el("div", { class: "hoja-cabecera" }, el("div", {}, el("h2", { id: "titulo-ruta", text: "Cómo llegar" }),
      el("small", {}, nombreCategoria(estado.config, r.categoria), " ", placa(r.id), r.direccion ? ", " + r.direccion.split(",")[0] : ""))),
    el("div", { class: "ruta-mapa" }, mapa.elemento),
    el("div", { class: "hoja-cuerpo ruta-panel" }, el("div", { class: "ruta-fila" }, modos, miUbicacion), siguiente, resumen, detalle, nota)));

  function dibujar(encuadrar = false) {
    mapa.trazar({ puntos: ruta ? ruta.puntos : [], recta: Boolean(ruta) && ruta.tipo === "recta", aqui, destino });
    if (encuadrar) mapa.encuadrar([...(ruta ? ruta.puntos : []), ...(aqui ? [aqui] : []), destino]);
  }

  function mensaje(texto, tipo = "") {
    resumen.replaceChildren(el("div", { class: "alerta " + tipo }, icono(tipo === "error" || tipo === "aviso" ? "alerta" : "info"), el("p", { text: texto })));
  }

  async function calcular(encuadrar) {
    const mio = ++pedido;
    ultimoCalculo = Date.now(); lejos = 0;
    miUbicacion.hidden = !aMano || !navigator.geolocation;
    if (!ruta) { resumen.replaceChildren(el("div", { class: "esqueleto" })); dibujar(encuadrar); }
    let nueva;
    try { nueva = await enviarJson("/reportes/" + r.id + "/ruta", "POST", { lat: aqui[0], lon: aqui[1], modo }); }
    catch (e) {
      if (mio !== pedido || !abierta) return;
      ruta = null; detalle.hidden = siguiente.hidden = true; nota.textContent = aMano ? "" : "También puedes tocar el mapa para elegir desde dónde sales.";
      mensaje(e.message, "error"); dibujar(encuadrar);
      return;
    }
    if (mio !== pedido || !abierta) return;              // se cambió de modo o de punto mientras tanto
    ruta = nueva; tramos = tramosDeLosPasos(ruta);
    pasos.replaceChildren(...ruta.pasos.map((p) => el("li", {}, icono(FLECHA[p.flecha] || "ir-recto"), el("span", { text: p.texto }), p.distancia_m ? el("small", { text: distanciaLegible(p.distancia_m) }) : null)));
    detalle.hidden = !ruta.pasos.length;
    pintarResumen();
    dibujar(encuadrar);
    avanzar();
  }

  function pintarResumen() {
    const recta = ruta.tipo === "recta";
    resumen.replaceChildren(...[el("div", { class: "ruta-cifras" },
      ruta.duracion_s != null ? el("strong", { text: tiempoLegible(ruta.duracion_s) }) : null,
      el(recta ? "strong" : "span", { text: distanciaLegible(ruta.distancia_m) + (recta ? " en línea recta" : "") })),
      recta ? el("div", { class: "alerta aviso" }, icono("alerta"), el("p", { text: "Ahora no se pudo calcular la ruta por calles. La línea marca hacia dónde queda." })) : null].filter(Boolean));
    nota.textContent = [recta ? "" : "Tiempo aproximado, sin contar el tráfico.",
      aMano ? "Sales desde el punto que tocaste en el mapa." : precision > 150 ? "Tu ubicación es aproximada (±" + distanciaLegible(precision) + "): si no es la correcta, toca el mapa para elegir desde dónde sales." : "",
      ruta.credito ? ruta.credito + "." : ""].filter(Boolean).join(" ");
  }

  // la indicación que sigue, la llegada y si la persona se salió del camino
  function avanzar() {
    if (!ruta || !aqui) return;
    const falta = distanciaM({ lat: aqui[0], lon: aqui[1] }, { lat: destino[0], lon: destino[1] });
    if (!aMano && falta <= Math.max(LLEGO_M, Math.min(precision || 0, 50))) {
      siguiente.hidden = false;
      siguiente.replaceChildren(icono("check"), el("strong", { text: "Llegaste al lugar del reporte" }));
      return;
    }
    if (ruta.tipo !== "calles") { siguiente.hidden = true; return; }
    const { metros, tramo } = sobreLaRuta(aqui, ruta.puntos);
    const i = tramos.findIndex((t, k) => k > 0 && t > tramo);
    siguiente.hidden = aMano || i < 0;
    if (i > 0) {
      const p = ruta.pasos[i];
      siguiente.replaceChildren(icono(FLECHA[p.flecha] || "ir-recto"), el("strong", { text: p.texto }), el("small", { text: "en " + distanciaLegible(distanciaM({ lat: aqui[0], lon: aqui[1] }, p)) }));
      [...pasos.children].forEach((li, k) => { li.classList.toggle("hecho", k < i - 1); li.classList.toggle("actual", k === i - 1); });
    }
    if (aMano) return;
    lejos = metros > Math.max(FUERA_DE_RUTA_M, precision || 0) ? lejos + 1 : 0;
    if (lejos >= 2 && Date.now() - ultimoCalculo > ESPERA_ENTRE_RUTAS_MS) calcular(false);
  }

  function recibir(p) {
    if (!abierta || aMano) return;
    const primera = !aqui;
    aqui = [p.coords.latitude, p.coords.longitude]; precision = p.coords.accuracy;
    if (primera) { calcular(true); return; }
    dibujar(); avanzar();
  }

  function sinUbicacion(e) {
    if (!abierta || aqui) return;                       // un corte pasajero con la ruta ya en pantalla no la borra
    const denegado = e && e.code === 1;
    mensaje((denegado ? ayudaPermisoUbicacion(detectarPlataforma(navigator.userAgent), "web") : "No se pudo saber dónde estás.") + " O toca el mapa para elegir desde dónde sales.", "aviso");
    miUbicacion.hidden = false;
  }

  function ubicar() {
    parar();
    miUbicacion.hidden = true; ruta = null; detalle.hidden = siguiente.hidden = true; nota.textContent = "";
    dibujar(true);
    if (!navigator.geolocation) { sinUbicacion(null); return; }
    mensaje("Buscando tu ubicación…");
    vigilancia = navigator.geolocation.watchPosition(recibir, sinUbicacion, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }

  function parar() { if (vigilancia !== null) navigator.geolocation.clearWatch(vigilancia); vigilancia = null; }

  // al cerrar (botón, Esc, tocar fuera o la flecha «atrás») se apaga el GPS y se olvida la ubicación
  ventana.addEventListener("close", () => { abierta = false; pedido++; parar(); aqui = null; alTocarElMapa = null; mapa.trazar(null); mapa.ocultar(); ventana.remove(); }, { once: true });
  document.body.append(ventana);
  ventana.showModal();
  requestAnimationFrame(() => { if (abierta) { mapa.mostrar(); ubicar(); } });
}
