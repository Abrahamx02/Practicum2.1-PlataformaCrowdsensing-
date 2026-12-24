// «Cómo llegar»: la ruta desde donde está la persona hasta el reporte, dentro de Urbánica y sobre el mismo mapa.
//   1. Vista previa: cuánto se tarda en carro y a pie, por dónde se va y las indicaciones. Se puede salir de otro punto.
//   2. En camino: el mapa sigue a la persona, arriba va la próxima indicación (también en voz alta) y abajo lo que falta.
// La calcula el servidor (POST /reportes/{id}/ruta) con las calles de OpenStreetMap. Si no se puede calcular, por lo que sea, se
// ve la línea recta y la distancia: siempre se puede llegar. La ubicación se usa solo con esta ventana abierta y no se guarda.
import { crearMapaBase } from "../js/mapa-base.js";
import { ayudaPermisoUbicacion, detectarPlataforma, distanciaM } from "../js/utilidades.js";
import { enviarJson, estado } from "./datos.js";
import { el, icono, nombreCategoria, placa } from "./ui.js";

const FUERA_DE_RUTA_M = 60;          // más lejos que esto de la línea, dos lecturas seguidas, se vuelve a calcular
const ESPERA_ENTRE_RUTAS_MS = 20000;
const LLEGO_M = 25;
const FLECHA = { salida: "ir-recto", llegada: "bandera", vuelta: "ir-vuelta", izquierda: "ir-izquierda", derecha: "ir-derecha", recto: "ir-recto" };
const MODOS = [["auto", "Carro", "carro", 6.5], ["pie", "A pie", "pie", 1.25]];

export const distanciaLegible = (m) => (m < 1000 ? Math.max(0, Math.round(m / 10) * 10) + " m" : (m / 1000).toLocaleString("es-EC", { maximumFractionDigits: 1 }) + " km");
const LEJOS_M = 60000;
export function tiempoLegible(s) {
  const min = Math.max(1, Math.round(s / 60));
  return min < 60 ? min + " min" : Math.floor(min / 60) + " h" + (min % 60 ? " " + (min % 60) + " min" : "");
}
// para la voz: «120 metros», «1,4 kilómetros»
export const distanciaHablada = (m) => (m < 1000 ? Math.max(10, Math.round(m / 10) * 10) + " metros" : (m / 1000).toLocaleString("es-EC", { maximumFractionDigits: 1 }) + (m < 1050 ? " kilómetro" : " kilómetros"));

// distancia de un punto a la línea de la ruta, qué tramo es el más cercano y el punto exacto sobre él (en metros, sobre un plano
// local: sobra en la ciudad)
export function sobreLaRuta(aqui, puntos) {
  const kx = 111320 * Math.cos(aqui[0] * Math.PI / 180), ky = 110574;
  let mejor = { metros: Infinity, tramo: 0, punto: puntos[0] };
  for (let i = 0; i < puntos.length - 1; i++) {
    const ax = (puntos[i][1] - aqui[1]) * kx, ay = (puntos[i][0] - aqui[0]) * ky;
    const dx = (puntos[i + 1][1] - puntos[i][1]) * kx, dy = (puntos[i + 1][0] - puntos[i][0]) * ky;
    const largo = dx * dx + dy * dy, t = largo ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / largo)) : 0;
    const metros = Math.hypot(ax + t * dx, ay + t * dy);
    if (metros < mejor.metros) mejor = { metros, tramo: i, punto: [puntos[i][0] + (puntos[i + 1][0] - puntos[i][0]) * t, puntos[i][1] + (puntos[i + 1][1] - puntos[i][1]) * t] };
  }
  return mejor;
}
const entre = (a, b) => distanciaM({ lat: a[0], lon: a[1] }, { lat: b[0], lon: b[1] });
export function largoDe(puntos) { let m = 0; for (let i = 1; i < puntos.length; i++) m += entre(puntos[i - 1], puntos[i]); return m; }

// el tramo de la línea donde empieza cada indicación, para saber cuál es la siguiente
export function tramosDeLosPasos(ruta) {
  let desde = 0;
  return ruta.pasos.map((p) => {
    let mejor = desde, d = Infinity;
    for (let i = desde; i < ruta.puntos.length; i++) {
      const x = entre([p.lat, p.lon], ruta.puntos[i]);
      if (x < d) { d = x; mejor = i; }
      if (x < 1) break;
    }
    desde = mejor;
    return mejor;
  });
}

// sin servidor o sin servicio de rutas: la línea recta, hecha aquí mismo
export function lineaRecta(aqui, destino) {
  return { tipo: "recta", puntos: [aqui, destino], distancia_m: Math.round(entre(aqui, destino)), duracion_s: null, pasos: [], credito: "" };
}

// ---------- voz (la del propio celular: no sale nada a internet) ----------
const hayVoz = typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance === "function";
function decir(texto) {
  if (!hayVoz) return;
  const frase = new SpeechSynthesisUtterance(texto);
  const voces = speechSynthesis.getVoices().filter((v) => /^es/i.test(v.lang));
  frase.voice = voces.find((v) => /EC|419|MX|US|CO/i.test(v.lang)) || voces[0] || null;
  frase.lang = frase.voice ? frase.voice.lang : "es-EC";
  speechSynthesis.cancel();
  speechSynthesis.speak(frase);
}
const vozGuardada = () => { try { return localStorage.getItem("mcs.voz") !== "no"; } catch (e) { return true; } };

// un solo mapa para todas las rutas: se vuelve a usar en lugar de crear otro cada vez
let mapaRuta = null, oyente = {};

// opciones: { ruta: de dónde se pide (la cuadrilla solo pide las de sus lugares), alLlegar: texto del botón, hacer: lo que hace }
export function abrirRuta(r, opciones = {}) {
  const destino = [r.lat, r.lon], nombre = nombreCategoria(estado.config, r.categoria);
  let modo = "auto", rutas = {}, tramos = [];
  let aqui = null, precision = null, rumbo = null, aMano = false, vigilancia = null, pantallaDespierta = null;
  let abierta = true, enCamino = false, siguiendo = true, llego = false, voz = vozGuardada(), dicho = "";
  let pedido = 0, ultimoCalculo = 0, lejos = 0, salioDe = null;
  const ruta = () => rutas[modo] || null;

  if (!mapaRuta) {
    mapaRuta = crearMapaBase({ datos: false, interruptores: { calor: false, zonas: false }, ubicarme: false, ampliar: false, titulo: "Mapa de la ruta", contexto: () => ({ config: estado.config, zonas: [] }),
      alTocar: (lat, lon) => { if (oyente.tocar) oyente.tocar(lat, lon); }, alMover: () => { if (oyente.mover) oyente.mover(); } });
  }
  const mapa = mapaRuta;
  oyente = {
    tocar: (lat, lon) => { if (enCamino) return; aMano = true; precision = rumbo = null; aqui = [lat, lon]; rutas = {}; calcular(true); },
    mover: () => { if (enCamino && siguiendo) { siguiendo = false; recentrar.hidden = false; } },
  };

  // ---------- piezas ----------
  const letrero = el("div", { class: "ruta-letrero", role: "status", hidden: true });
  const recentrar = el("button", { type: "button", class: "boton boton-secundario ruta-recentrar", hidden: true, onclick: () => { siguiendo = true; recentrar.hidden = true; seguir(); } }, icono("centrar"), "Volver a centrar");
  const modos = el("div", { class: "ruta-modos", role: "group", "aria-label": "Cómo vas" }, ...MODOS.map(([clave, texto, dibujo]) =>
    el("button", { type: "button", "data-modo": clave, "aria-pressed": String(clave === modo), onclick: () => {
      if (modo === clave) return;
      modo = clave;
      pintarModos();
      if (ruta()) mostrarRuta(true); else if (aqui) calcular(true);
    } }, icono(dibujo), el("span", {}, el("strong", { text: texto }), el("small", { text: "" })))));
  const desde = el("div", { class: "ruta-extremo" });
  const hasta = el("div", { class: "ruta-extremo" }, el("i", { class: "punto-destino" }), el("div", {}, el("strong", { text: r.direccion || r.zona || "Lugar del reporte" }), r.referencia ? el("small", { text: "«" + r.referencia + "»" }) : null));
  const resumen = el("div", { class: "ruta-resumen", "aria-live": "polite" });
  const empezar = el("button", { type: "button", class: "boton boton-primario", onclick: iniciarViaje }, icono("ruta"), "Empezar");
  const verPasos = el("button", { type: "button", class: "boton boton-secundario", "aria-expanded": "false", onclick: () => { const ver = listaPasos.hidden; listaPasos.hidden = !ver; verPasos.setAttribute("aria-expanded", String(ver)); if (ver) listaPasos.scrollIntoView({ block: "nearest", behavior: "smooth" }); } }, icono("lista"), "Indicaciones");
  const listaPasos = el("ol", { class: "ruta-pasos", hidden: true });
  const nota = el("p", { class: "paso-ayuda nota" });
  const previa = el("div", { class: "ruta-previa" }, modos, el("div", { class: "ruta-extremos" }, desde, hasta), resumen, el("div", { class: "ruta-acciones" }, empezar, verPasos), listaPasos, nota);
  const falta = el("div", { class: "ruta-falta" });
  const botonVoz = el("button", { type: "button", class: "boton-icono ruta-voz", onclick: () => {
    voz = !voz;
    try { localStorage.setItem("mcs.voz", voz ? "si" : "no"); } catch (e) { /* sin permiso para guardar */ }
    pintarVoz();
    if (voz) { dicho = ""; avanzar(); } else if (hayVoz) speechSynthesis.cancel();
  } });
  const viaje = el("div", { class: "ruta-viaje", hidden: true }, falta, hayVoz ? botonVoz : null, el("button", { type: "button", class: "boton boton-secundario", text: "Terminar", onclick: () => terminarViaje() }));
  const panel = el("div", { class: "ruta-panel" }, previa, viaje);
  const ventana = el("dialog", { class: "hoja hoja-ruta", "aria-labelledby": "titulo-ruta", "data-fija": "" }, el("div", { class: "hoja-caja" },
    el("div", { class: "ruta-barra" }, el("button", { type: "button", class: "boton-icono", "aria-label": "Volver", onclick: () => ventana.close() }, icono("atras")),
      el("div", {}, el("h2", { id: "titulo-ruta", text: "Cómo llegar" }), el("small", {}, nombre, " ", placa(r.id)))),
    el("div", { class: "ruta-mapa" }, mapa.elemento, letrero, recentrar), panel));

  function pintarVoz() { botonVoz.replaceChildren(icono(voz ? "voz" : "voz-no")); botonVoz.setAttribute("aria-label", voz ? "Quitar la voz" : "Decir las indicaciones en voz alta"); botonVoz.title = voz ? "Voz encendida" : "Voz apagada"; }
  pintarVoz();

  function pintarModos() {
    for (const b of modos.children) {
      const clave = b.dataset.modo, hecha = rutas[clave];
      b.setAttribute("aria-pressed", String(clave === modo));
      b.querySelector("small").textContent = !hecha ? (aqui && !Object.values(rutas).some((x) => x && x.tipo === "recta") ? "…" : "") : hecha.duracion_s != null ? tiempoLegible(hecha.duracion_s) : "sin tiempo";
    }
  }
  function pintarDesde(texto, ayuda) {
    const boton = aMano && navigator.geolocation ? el("button", { type: "button", class: "boton-enlace", text: "Usar mi ubicación", onclick: () => { aMano = false; ubicar(); } }) : null;
    desde.replaceChildren(el("i", { class: "punto-desde" }), el("div", {}, el("strong", { text: texto }), ayuda ? el("small", { text: ayuda }) : null), ...(boton ? [boton] : []));
  }
  function mensaje(texto, tipo = "") {
    resumen.replaceChildren(el("div", { class: "alerta " + tipo }, icono(tipo ? "alerta" : "info"), el("p", { text: texto })));
  }

  // ---------- el mapa ----------
  function dibujar(encuadrar = false) {
    const t = ruta();
    const hecho = enCamino && t && t.tipo === "calles" && aqui ? (() => { const s = sobreLaRuta(aqui, t.puntos); return [...t.puntos.slice(0, s.tramo + 1), s.punto]; })() : null;
    mapa.trazar({ puntos: t ? t.puntos : [], recta: Boolean(t) && t.tipo === "recta", hecho, aqui, precision, rumbo: enCamino ? rumbo : null, destino, borde: { arriba: 70, abajo: 40, lados: 46 } });
    if (encuadrar) mapa.encuadrarRuta(true);
  }
  function seguir() { if (aqui) mapa.ir({ lat: aqui[0], lon: aqui[1], z: modo === "pie" ? 18 : 17 }, true); }

  // ---------- cálculo ----------
  async function pedirRuta(clave) {
    try { return await enviarJson(opciones.ruta || "/reportes/" + r.id + "/ruta", "POST", { lat: aqui[0], lon: aqui[1], modo: clave }); }
    catch (e) {
      if (e.estado === 401) throw e;                                   // la sesión venció: el panel vuelve a la entrada
      return { ...lineaRecta(aqui, destino), fallo: e.estado === 429 ? "Pediste muchas rutas seguidas. Espera un momento y vuelve a intentarlo." : "" };
    }
  }

  async function calcular(encuadrar) {
    const mio = ++pedido, salida = aqui, directo = entre(aqui, destino);
    if (directo > LEJOS_M && !aMano) { estoyLejos(directo); return; }      // ni hace falta preguntar al servidor
    salioDe = aqui;
    ultimoCalculo = Date.now(); lejos = 0;
    if (!enCamino) {
      pintarDesde(aMano ? "Punto elegido en el mapa" : "Tu ubicación", !aMano && precision > 150 ? "Aproximada (±" + distanciaLegible(precision) + "): si no es la correcta, toca el mapa" : "");
      if (!ruta()) { resumen.replaceChildren(el("div", { class: "esqueleto ruta-esqueleto" })); empezar.disabled = verPasos.disabled = true; }
    }
    pintarModos();
    dibujar(encuadrar && !ruta());
    let nueva;
    try { nueva = await pedirRuta(modo); } catch (e) { return; }
    if (mio !== pedido || !abierta) return;                            // se cambió de modo o de punto mientras tanto
    if (nueva.lejos && !aMano) { estoyLejos(nueva.distancia_m); return; }
    rutas[modo] = nueva;
    mostrarRuta(encuadrar);
    // el otro modo se pide después, sin hacer esperar: así los dos tiempos se comparan de un vistazo
    if (enCamino) return;
    const otro = modo === "auto" ? "pie" : "auto";
    if (nueva.tipo !== "calles" || rutas[otro]) return;
    let segunda;
    try { segunda = await pedirRuta(otro); } catch (e) { return; }
    if (abierta && salida === salioDe && !rutas[otro]) { rutas[otro] = segunda; pintarModos(); }
  }

  // Lejos de Loja (o el computador se ubica por internet y cree estar en otra ciudad): se elige la salida en el mapa
  function estoyLejos(metros) {
    aqui = null; rutas = {};
    pintarDesde("¿Desde dónde sales?", "Toca el mapa para elegirlo");
    pintarModos();
    mensaje("Tu ubicación aparece a " + distanciaLegible(metros) + " de aquí. Toca en el mapa el lugar desde donde sales y te mostramos la ruta.");
    empezar.disabled = verPasos.disabled = true;
    listaPasos.hidden = true; nota.textContent = "";
    dibujar();
    mapa.ir({ lat: destino[0], lon: destino[1], z: 15.5 }, false);
  }

  function mostrarRuta(encuadrar) {
    const t = ruta();
    tramos = tramosDeLosPasos(t);
    pintarModos();
    listaPasos.replaceChildren(...t.pasos.map((p) => el("li", {}, icono(FLECHA[p.flecha] || "ir-recto"), el("span", { text: p.texto }), p.distancia_m ? el("small", { text: distanciaLegible(p.distancia_m) }) : null)));
    verPasos.disabled = !t.pasos.length;
    if (!t.pasos.length) { listaPasos.hidden = true; verPasos.setAttribute("aria-expanded", "false"); }
    if (!enCamino) {
      const recta = t.tipo === "recta", yaEsta = t.distancia_m < LLEGO_M;
      resumen.replaceChildren(...yaEsta ? [el("div", { class: "ruta-cifras" }, el("strong", { text: "Ya estás en el lugar" }))] : [
        el("div", { class: "ruta-cifras" }, t.duracion_s != null ? el("strong", { text: tiempoLegible(t.duracion_s) }) : null,
          el(recta ? "strong" : "span", { text: distanciaLegible(t.distancia_m) + (recta ? " en línea recta" : "") }),
          t.duracion_s != null ? el("span", { class: "ruta-hora", text: "Llegas a las " + horaDeLlegada(t.duracion_s) }) : null),
        recta ? el("div", { class: "alerta aviso" }, icono("alerta"), el("div", {}, el("p", { text: t.fallo || "Ahora no se pudo calcular la ruta por las calles. La línea marca hacia dónde queda." }), el("button", { type: "button", class: "boton-enlace", text: "Volver a intentar", onclick: () => { rutas = {}; calcular(false); } }))) : null].filter(Boolean));
      empezar.disabled = aMano;
      nota.textContent = [aMano ? "Para que te guíe en el camino, sal desde tu ubicación." : "Toca el mapa si sales de otro lugar.", recta ? "" : "Tiempo aproximado, sin contar el tráfico.", t.credito ? t.credito + "." : ""].filter(Boolean).join(" ");
    }
    dibujar(encuadrar);
    avanzar();
  }
  const horaDeLlegada = (s) => new Date(Date.now() + s * 1000).toLocaleTimeString("es-EC", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

  // ---------- en camino ----------
  async function iniciarViaje() {
    if (!aqui || aMano || !ruta()) return;
    enCamino = true; siguiendo = true; llego = false; dicho = "";
    ventana.classList.add("en-camino");
    previa.hidden = true; viaje.hidden = false; letrero.hidden = false; recentrar.hidden = true;
    avanzar();
    // la pantalla no se apaga a mitad de camino (si el celular lo permite)
    try { if (navigator.wakeLock) pantallaDespierta = await navigator.wakeLock.request("screen"); } catch (e) { /* ahorro de batería: sigue igual */ }
    if (!abierta || !enCamino) dejarDormir();
    requestAnimationFrame(() => { dibujar(); seguir(); });
  }
  function dejarDormir() { if (pantallaDespierta) pantallaDespierta.release().catch(() => {}); pantallaDespierta = null; }
  function terminarViaje() {
    enCamino = false;
    dejarDormir();
    if (hayVoz) speechSynthesis.cancel();
    ventana.classList.remove("en-camino");
    previa.hidden = false; viaje.hidden = true; letrero.hidden = true; recentrar.hidden = true;
    if (ruta()) mostrarRuta(false);
    requestAnimationFrame(() => dibujar(true));
  }

  // la indicación que sigue, lo que falta, la llegada y si la persona se salió del camino
  function avanzar() {
    const t = ruta();
    if (!t || !aqui || aMano || !enCamino) return;
    const alDestino = entre(aqui, destino);
    if (alDestino <= Math.max(LLEGO_M, Math.min(precision || 0, 45))) { llegar(); return; }
    if (llego) return;
    let restante = alDestino, metrosDeLaRuta = 0, siguiente = null, distancia = 0, despues = null;
    if (t.tipo === "calles") {
      const s = sobreLaRuta(aqui, t.puntos), i = tramos.findIndex((x, k) => k > 0 && x > s.tramo);
      metrosDeLaRuta = s.metros;
      restante = largoDe([s.punto, ...t.puntos.slice(s.tramo + 1)]);
      if (i > 0) { siguiente = t.pasos[i]; distancia = largoDe([s.punto, ...t.puntos.slice(s.tramo + 1, tramos[i] + 1)]); despues = t.pasos[i + 1] || null; }
      [...listaPasos.children].forEach((li, k) => { li.classList.toggle("hecho", i > 0 && k < i - 1); li.classList.toggle("actual", k === i - 1); });
    }
    letrero.className = "ruta-letrero";
    letrero.replaceChildren(...[icono(siguiente ? FLECHA[siguiente.flecha] || "ir-recto" : "bandera"),
      el("div", {}, el("small", { text: "En " + distanciaLegible(siguiente ? distancia : restante) }), el("strong", { text: siguiente ? siguiente.texto : "Sigue la línea hasta el lugar" }),
        despues && distancia < 150 ? el("em", { text: "Después: " + despues.texto[0].toLowerCase() + despues.texto.slice(1) }) : null)]);
    const segundos = t.duracion_s != null && t.distancia_m ? t.duracion_s * restante / t.distancia_m : restante / MODOS.find(([m]) => m === modo)[3];
    falta.replaceChildren(el("strong", { text: tiempoLegible(segundos) }), el("span", { text: distanciaLegible(restante) + ", llegas a las " + horaDeLlegada(segundos) }));
    if (voz && siguiente) {                     // una vez al conocer la maniobra y otra vez al llegar a ella
      const cerca = distancia <= 40, clave = siguiente.lat + "," + siguiente.lon + (cerca ? "!" : "");
      if (clave !== dicho && !(dicho === siguiente.lat + "," + siguiente.lon + "!")) { dicho = clave; decir(cerca ? siguiente.texto : "En " + distanciaHablada(distancia) + ", " + siguiente.texto[0].toLowerCase() + siguiente.texto.slice(1)); }
    }
    lejos = t.tipo === "calles" && metrosDeLaRuta > Math.max(FUERA_DE_RUTA_M, precision || 0) ? lejos + 1 : 0;
    if ((lejos >= 2 || t.tipo === "recta") && Date.now() - ultimoCalculo > ESPERA_ENTRE_RUTAS_MS) { if (lejos >= 2 && voz) decir("Buscando otra ruta"); calcular(false); }
  }

  function llegar() {
    if (!llego && voz) decir("Llegaste al lugar del reporte");
    if (!llego && navigator.vibrate) navigator.vibrate([60, 60, 60]);
    llego = true;
    dejarDormir();
    letrero.className = "ruta-letrero llegaste";
    letrero.replaceChildren(icono("check"), el("div", {}, el("strong", { text: "Llegaste" }), el("small", { text: r.referencia ? "Busca: «" + r.referencia + "»" : "El problema está a unos pasos." })));
    falta.replaceChildren(el("button", { type: "button", class: "boton boton-primario", onclick: () => { ventana.close(); if (opciones.hacer) opciones.hacer(); } }, opciones.alLlegar || "Ver el reporte"));
  }

  // ---------- dónde está la persona ----------
  function recibir(p) {
    if (!abierta || aMano) return;
    const primera = !aqui;
    aqui = [p.coords.latitude, p.coords.longitude]; precision = p.coords.accuracy;
    if (Number.isFinite(p.coords.heading) && p.coords.speed > 0.8) rumbo = p.coords.heading;
    if (primera) { calcular(true); return; }
    if (!enCamino) {
      // la primera lectura suele ser aproximada: cuando llega una buena y queda en otro lado, la ruta sale de ahí
      if (salioDe && entre(aqui, salioDe) > Math.max(60, precision) && Date.now() - ultimoCalculo > 3000) { rutas = {}; calcular(true); } else dibujar();
      return;
    }
    dibujar(); avanzar();
    if (siguiendo && !llego) seguir();
  }

  function sinUbicacion(e) {
    if (!abierta || aqui) return;                       // un corte pasajero con la ruta ya en pantalla no la borra
    pintarDesde("¿Desde dónde sales?", "Toca el mapa para elegirlo");
    mensaje((e && e.code === 1 ? ayudaPermisoUbicacion(detectarPlataforma(navigator.userAgent), "web") : "No se pudo saber dónde estás.") + " También puedes tocar en el mapa el lugar desde donde sales.", "aviso");
    if (!desde.querySelector("button")) desde.append(el("button", { type: "button", class: "boton-enlace", text: "Reintentar", onclick: ubicar }));
  }

  function ubicar() {
    parar();
    aqui = null; rutas = {}; precision = rumbo = null;
    listaPasos.hidden = true; nota.textContent = ""; empezar.disabled = verPasos.disabled = true;
    pintarModos();
    dibujar();
    mapa.ir({ lat: destino[0], lon: destino[1], z: 16 }, false);
    if (!navigator.geolocation) { sinUbicacion(null); return; }
    pintarDesde("Buscando tu ubicación…", "O toca el mapa para elegir desde dónde sales");
    resumen.replaceChildren(el("div", { class: "esqueleto ruta-esqueleto" }));
    vigilancia = navigator.geolocation.watchPosition(recibir, sinUbicacion, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  }
  function parar() { if (vigilancia !== null) navigator.geolocation.clearWatch(vigilancia); vigilancia = null; }

  // al cerrar (botón, Esc o la flecha «atrás») se apaga el GPS, se calla la voz y se olvida la ubicación
  ventana.addEventListener("close", () => {
    abierta = false; enCamino = false; pedido++;
    parar(); dejarDormir();
    if (hayVoz) speechSynthesis.cancel();
    aqui = null; oyente = {};
    mapa.trazar(null); mapa.ocultar();
    ventana.remove();
  }, { once: true });
  document.body.append(ventana);
  ventana.showModal();
  requestAnimationFrame(() => { if (abierta) { mapa.mostrar(); ubicar(); } });
}
