// La entrada del panel: la Puerta de la Ciudad con el cielo que hay en Loja. De día azul, naranja antes de anochecer (el atardecer
// se calcula para cada fecha) y de noche con luna; si el servidor sabe qué tiempo hace, también nublado y con lluvia. El reloj de la
// torre va en hora y los aerogeneradores del Villonaco giran. El dibujo es propio y se hace con scripts/escena_puerta.py: aquí
// se elige cuál mostrar y, si el equipo puede, escena.js le da vida (río, viento, nubes y autos).
import { $, el, icono } from "../js/interfaz.js";
import { darVida } from "./escena.js";

const SVG = "http://www.w3.org/2000/svg";
const svg = (nombre, atributos = {}, ...hijos) => { const e = document.createElementNS(SVG, nombre); for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v); e.append(...hijos); return e; };
const anchaONo = typeof matchMedia === "function" ? matchMedia("(min-width: 900px), (orientation: landscape)") : null;

// ---------- ¿se mueve? ----------
// La escena es un paisaje lento, como un video de fondo: se mueve siempre que el equipo pueda, también si el sistema tiene apagadas sus
// animaciones (en muchos Windows de oficina lo están). El botón de la esquina la detiene y la vuelve a mover, y se recuerda.
const ELEGIDO = "urbanica-escena", QUIETA = "urbanica-escena-quieta";
const leer = (cual) => { try { return localStorage.getItem(cual); } catch { return null; } };
const anotar = (cual, valor) => { try { if (valor === null) localStorage.removeItem(cual); else localStorage.setItem(cual, valor); } catch { /* sin permiso: dura hasta cerrar */ } };
let elegido = leer(ELEGIDO);
const pedida = () => elegido === "viva";                                   // la encendieron a mano: no se rinde aunque vaya algo lenta
const seMueve = () => elegido ? pedida() : document.documentElement.dataset.ligero === undefined && Date.now() - Number(leer(QUIETA) || 0) > 7 * 86400000;

// ---------- hora, sol y cielo ----------
// la hora de Loja (UTC−5 todo el año), aunque el computador esté en otra zona
export function horaDeLoja(ahora = Date.now()) { const d = new Date(ahora - 5 * 3600000); return d.getUTCHours() + d.getUTCMinutes() / 60; }
const diaDelAnio = (ahora) => { const d = new Date(ahora - 5 * 3600000); return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000) + 1; };

/** A qué hora sale y se pone el sol en Loja (4° S, 79,2° O) ese día. */
export function solDeLoja(ahora = Date.now()) {
  const g = 2 * Math.PI * (diaDelAnio(ahora) - 81) / 365, rad = Math.PI / 180, lat = -4 * rad;
  const inclina = 23.44 * rad * Math.sin(g), ecuacion = 9.87 * Math.sin(2 * g) - 7.53 * Math.cos(g) - 1.5 * Math.sin(g);
  const mediodia = 12 + (4 * (79.2 - 75) - ecuacion) / 60, media = Math.acos((Math.sin(-.833 * rad) - Math.sin(lat) * Math.sin(inclina)) / (Math.cos(lat) * Math.cos(inclina))) / rad / 15;
  return { sale: mediodia - media, pone: mediodia + media };
}

/** Qué cielo toca: dia, nublado, limpio, naranja, violeta, noche o noche-nublada. `tiempo` puede venir vacío. */
export function cieloDe(ahora = Date.now(), tiempo = {}) {
  const h = horaDeLoja(ahora), { sale, pone } = solDeLoja(ahora), { nubes, lluvia = 0 } = tiempo, sabe = Number.isFinite(nubes), cubierto = lluvia > 0 || (sabe && nubes > 80);
  if (h < sale - .4 || h >= pone + .6) return cubierto ? "noche-nublada" : "noche";
  if (h < sale + .25) return cubierto ? "nublado" : "violeta";
  if (h < pone - .6) return cubierto ? "nublado" : "dia";
  if (lluvia > 0) return h < pone ? "nublado" : "noche-nublada";
  // el Villonaco ya tapó el sol: el atardecer depende de cuántas nubes hay; si no se sabe, cambia de un día a otro
  if (!sabe) return ["limpio", "naranja", "violeta"][diaDelAnio(ahora) % 3];
  return nubes < 30 ? "limpio" : nubes < 65 ? "naranja" : "violeta";
}
export const saludoDe = (h) => (h >= 5 && h < 12 ? "Buenos días, Loja" : h >= 12 && h < 18.75 ? "Buenas tardes, Loja" : "Buenas noches, Loja");

/** Lo que dice la nota del dibujo: «18 °C en Loja, lloviendo». */
export function fraseDelTiempo({ temperatura, nubes, lluvia } = {}) {
  if (!Number.isFinite(temperatura)) return "";
  return temperatura + " °C en Loja, " + (lluvia > 1 ? "llueve fuerte" : lluvia ? "lloviendo" : nubes > 80 ? "nublado" : nubes > 35 ? "con nubes" : "despejado");
}

// ---------- el tiempo que hace: lo sabe el servidor; si no contesta, el cielo sale solo de la hora ----------
const GUARDADO = "urbanica-tiempo", CADA = 15 * 60000;
let tiempo = {}, preguntado = 0;
try { const g = JSON.parse(localStorage.getItem(GUARDADO)); if (g && Date.now() - g.cuando < 2 * CADA) { tiempo = g.tiempo; } } catch { /* sin memoria: se pregunta */ }
async function preguntar() {
  if (Date.now() - preguntado < CADA) return;
  preguntado = Date.now();
  const control = new AbortController(), corta = setTimeout(() => control.abort(), 6000);
  try {
    const r = await fetch("/api/v1/clima", { signal: control.signal }), t = r.ok ? await r.json() : {};
    tiempo = Number.isFinite(t.temperatura) && Number.isFinite(t.nubes) ? t : {};
    localStorage.setItem(GUARDADO, JSON.stringify({ cuando: Date.now(), tiempo }));
  } catch { /* sin internet o sin permiso para guardar */ } finally { clearTimeout(corta); }
}

// ---------- lo que se mueve ----------
// el reloj y los ejes de los aerogeneradores vienen en datos.json, medidos sobre el dibujo completo
function manecilla([c, tres, doce], vuelta, largo, grueso) {
  const punta = (k) => [0, 1].map((i) => (c[i] + ((tres[i] - c[i]) * Math.sin(vuelta) + (doce[i] - c[i]) * Math.cos(vuelta)) * k).toFixed(1));
  const [x1, y1] = punta(-.14), [x2, y2] = punta(largo);
  return svg("line", { x1, y1, x2, y2, "stroke-width": grueso });
}
const molino = (largo, [x, y], i) => svg("g", { transform: "translate(" + x + " " + y + ")" },
  svg("g", { class: "aspas a" + i % 4 }, ...[0, 120, 240].map((g) => svg("line", { x1: 0, y1: 0, x2: 0, y2: -largo, transform: "rotate(" + g + ")" }))));

/** La lluvia son dos láminas con gotas pintadas una sola vez; la tarjeta gráfica las desliza, así no gasta batería ni procesador. */
function llover(fuerza) {
  const escena = $("acceso-escena"), habia = escena.querySelector(".lluvia"), va = fuerza && seMueve() ? String(fuerza) : "";
  if ((habia ? habia.dataset.fuerza : "") === va) return;
  if (habia) habia.remove();
  if (!va) return;
  const caja = el("div", { class: "lluvia", "aria-hidden": "true" }), w = Math.min(900, Math.round(escena.clientWidth * 1.3)) || 600, h = Math.min(900, Math.round(escena.clientHeight * 1.3)) || 600;
  caja.dataset.fuerza = va;
  for (const [cuantas, largo, grueso, tono] of [[fuerza > 1 ? 190 : 110, 15, 1, .34], [fuerza > 1 ? 80 : 42, 27, 1.5, .46]]) {
    const lamina = el("canvas", { width: w, height: h * 2 }), g = lamina.getContext("2d");
    g.strokeStyle = "rgba(226, 236, 245, " + tono + ")"; g.lineWidth = grueso; g.lineCap = "round"; g.beginPath();
    for (let i = 0; i < cuantas; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = largo * (.7 + Math.random() * .6);
      for (const yy of [y - h, y, y + h]) { g.moveTo(x, yy); g.lineTo(x, yy + l); }      // el dibujo se repite: al volver a empezar no se nota
    }
    g.stroke(); caja.append(lamina);
  }
  escena.append(caja);
}

let puesto = "", reloj = 0, datos = null, vida = null, turno = 0;
const apagar = () => { if (vida) vida.parar(); vida = null; document.querySelectorAll("#puerta canvas").forEach((c) => c.remove()); };

/** Con equipo suficiente, el dibujo cobra vida encima del quieto. Si no puede, no pasa nada: el quieto ya está puesto. */
async function animar(cielo, cual) {
  const mio = ++turno, caja = $("puerta");
  apagar();
  if (!seMueve() || !datos) return;
  const lienzo = el("canvas", { "aria-hidden": "true" });
  caja.querySelector(".encima").before(lienzo);
  const nueva = await darVida(lienzo, { cielo, archivo: cual === "alto" ? "" : "-ancho", recorte: datos.recortes[cual], datos, insistir: pedida(),
    alEmpezar: () => lienzo.classList.add("puesta"),
    alDejar: (motivo) => { lienzo.remove(); if (motivo === "lento") { anotar(QUIETA, String(Date.now())); pintarBoton(); llover(tiempo.lluvia || 0); } } });
  if (mio !== turno || !reloj) nueva.parar(); else vida = nueva;
}

/** Detener o mover la escena: el botón de la esquina. Al detenerla se queda como está, no salta a otro dibujo. */
function pintarBoton() {
  const boton = $("escena-boton"), va = seMueve();
  $("acceso-escena").classList.toggle("viva", va);
  boton.hidden = false;
  boton.replaceChildren(icono(va ? "pausa" : "seguir"));
  boton.title = va ? "Detener la animación" : "Mover la escena";
  boton.setAttribute("aria-label", boton.title);
}
function cambiarMovimiento() {
  elegido = seMueve() ? "quieta" : "viva";
  anotar(ELEGIDO, elegido); anotar(QUIETA, null);
  pintarBoton();
  const lluvia = document.querySelector("#acceso-escena .lluvia");
  if (!lluvia || pedida()) llover(tiempo.lluvia || 0);
  if (vida && vida.sigue()) vida.pausar(!pedida());
  else if (pedida() && puesto) { const cual = anchaONo.matches ? "alto" : "ancho"; animar(puesto.slice(0, -cual.length), cual); }
}

function dibujar() {
  const ahora = Date.now(), h = horaDeLoja(ahora), cielo = cieloDe(ahora, tiempo), cual = anchaONo.matches ? "alto" : "ancho", caja = $("puerta"), escena = $("acceso-escena");
  $("saludo").textContent = saludoDe(h);
  escena.dataset.cielo = cielo;
  if (puesto !== cielo + cual) {
    puesto = cielo + cual;
    turno++; apagar();
    const foto = el("img", { alt: "", decoding: "async" });
    // el dibujo nuevo aparece encima del anterior cuando ya cargó: nunca se ve un hueco
    foto.addEventListener("load", () => {
      foto.classList.add("puesta");
      setTimeout(() => { while (foto.previousSibling) foto.previousSibling.remove(); }, 900);
      if (puesto === cielo + cual) setTimeout(() => { if (puesto === cielo + cual && reloj) animar(cielo, cual); }, 350);
    });
    foto.src = "puerta/" + cielo + (cual === "alto" ? "" : "-ancho") + ".webp";
    const encima = caja.querySelector(".encima");
    if (encima) encima.before(foto); else caja.append(foto);
    if (datos) {
      const nuevo = svg("svg", { class: "encima", viewBox: datos.recortes[cual].join(" "), preserveAspectRatio: "xMidYMid slice", "aria-hidden": "true" }, svg("g", { class: "aspas-todas" }, ...datos.ejes.map((p, i) => molino(datos.aspa, p, i))), svg("g", { class: "manecillas" }));
      if (encima) encima.replaceWith(nuevo); else caja.append(nuevo);
    }
  }
  const manos = caja.querySelector(".manecillas");
  if (manos) manos.replaceChildren(manecilla(datos.reloj, h / 6 * Math.PI, .5, 5.4), manecilla(datos.reloj, (h % 1) * 2 * Math.PI, .76, 3.8));
  llover(tiempo.lluvia || 0);
  const frase = fraseDelTiempo(tiempo), nota = $("tiempo-loja");
  nota.hidden = !frase;
  if (frase) nota.firstElementChild.textContent = frase;
}
const traerDatos = async () => { if (!datos) try { datos = await (await fetch("puerta/datos.json")).json(); } catch { /* queda el dibujo solo */ } };

export function mostrarPuerta(si) {
  clearInterval(reloj); reloj = 0;
  if (!si) { turno++; apagar(); llover(0); puesto = ""; $("puerta").replaceChildren(); return; }
  pintarBoton();
  const vuelta = () => { if (!reloj || document.hidden) return; dibujar(); preguntar().then(() => reloj && dibujar()); };
  reloj = setInterval(vuelta, 20000);
  // se le da un momento al servidor para no cambiar de cielo a la vista de todos
  Promise.all([traerDatos(), Promise.race([preguntar(), new Promise((sigue) => setTimeout(sigue, 700))])]).then(vuelta);
}
if (anchaONo) {
  anchaONo.addEventListener("change", () => { if (reloj) { llover(0); dibujar(); } });
  document.addEventListener("mcs-efectos", () => {
    if (window.MCS_TEMA.efectos() === "completos") anotar(QUIETA, null);
    if (reloj && puesto) { llover(0); puesto = ""; pintarBoton(); dibujar(); }
  });
  $("escena-boton").addEventListener("click", cambiarMovimiento);
}
