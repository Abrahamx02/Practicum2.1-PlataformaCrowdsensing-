// Gráficos del panel: HTML, CSS y SVG sin librerías (la CSP no permite scripts ni estilos en línea).
// Reglas que siguen todos:
//   - cada color significa siempre lo mismo: amarillo recibido, azul en camino, verde resuelto, gris no procede; y para cantidades,
//     una sola escala de claro a oscuro. Ningún color se usa solo: al lado va el nombre o el número;
//   - se elige la forma por la pregunta: comparar (barras), partes de un total (una barra partida), tiempo (líneas), días y horas
//     (cuadrícula), lugar (mapa);
//   - al pasar el puntero o tocar se ve el dato exacto, y cada gráfico tiene su tabla (el botón de la esquina).
import { el, icono } from "../js/interfaz.js";
import { num } from "./ui.js";

const SVG = "http://www.w3.org/2000/svg";
const svg = (etiqueta, atributos = {}, ...hijos) => { const e = document.createElementNS(SVG, etiqueta); for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v); e.append(...hijos); return e; };
const fechaCorta = (iso) => new Date(iso + "T12:00:00Z").toLocaleDateString("es-EC", { timeZone: "UTC", day: "numeric", month: "short" }).replace(".", "");
export const porcentaje = (n, total) => (total ? Math.round(100 * n / total) : 0) + " %";
export const ESTADOS = [["nuevo", "Recibido"], ["en_atencion", "En camino"], ["resuelto", "Resuelto"], ["no_procede", "No procede"]];

// ---------- el globo con el dato exacto ----------
let globo = null;
function mostrarGlobo(x, y, titulo, filas) {
  if (!globo || !globo.isConnected) { globo = el("div", { class: "globo", role: "status" }); document.body.append(globo); }
  globo.replaceChildren(el("small", { text: titulo }), ...filas.map(([valor, texto, clase]) => el("div", {}, clase ? el("i", { class: clase }) : null, el("strong", { text: valor }), el("span", { text: texto }))));
  globo.hidden = false;
  const w = globo.offsetWidth, h = globo.offsetHeight;
  globo.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, x - w / 2)) + "px";
  globo.style.top = (y - h - 14 < 8 ? y + 18 : y - h - 14) + "px";
}
export function ocultarGlobo() { if (globo) globo.hidden = true; }
if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("scroll", ocultarGlobo, { passive: true });
// el mismo dato con el puntero, con el dedo y con el teclado
function conGlobo(nodo, datos) {
  const ver = (x, y) => { const [titulo, filas] = datos(); mostrarGlobo(x, y, titulo, filas); };
  nodo.addEventListener("pointermove", (e) => ver(e.clientX, e.clientY));
  nodo.addEventListener("pointerleave", ocultarGlobo);
  nodo.addEventListener("focus", () => { if (!nodo.matches(":focus-visible")) return; const r = nodo.getBoundingClientRect(); ver(r.left + r.width / 2, r.top); });
  nodo.addEventListener("blur", ocultarGlobo);
  return nodo;
}

export const vacio = (texto = "Sin datos con estos filtros.") => el("p", { class: "vacio", text: texto });

// Tarjeta con un gráfico y su tabla. tabla: { columnas: [...], filas: [[...]] }
export function tarjetaGrafico(titulo, { nota = "", cuerpo, tabla = null, clase = "" }) {
  const lienzo = el("div", { class: "grafico-lienzo" }, cuerpo);
  let boton = null;
  if (tabla && tabla.filas.length) {
    const vista = el("div", { class: "contenedor-tabla", hidden: true }, el("table", { class: "tabla-simple" },
      el("thead", {}, el("tr", {}, ...tabla.columnas.map((c) => el("th", { text: c })))),
      el("tbody", {}, ...tabla.filas.map((f) => el("tr", {}, ...f.map((v) => el("td", { text: typeof v === "number" ? num(v) : v })))))));
    boton = el("button", { type: "button", class: "boton-icono ver-tabla", "aria-pressed": "false", "aria-label": "Ver los datos en una tabla: " + titulo, title: "Ver la tabla", onclick: () => {
      const ver = vista.hidden;
      vista.hidden = !ver; lienzo.hidden = ver;
      boton.setAttribute("aria-pressed", String(ver));
      boton.title = ver ? "Ver el gráfico" : "Ver la tabla";
    } }, icono("tabla"));
    return el("section", { class: "tarjeta tarjeta-grafico " + clase }, el("div", { class: "grafico-cabeza" }, el("div", {}, el("h2", { text: titulo }), nota ? el("p", { text: nota }) : null), boton), lienzo, vista);
  }
  return el("section", { class: "tarjeta tarjeta-grafico " + clase }, el("div", { class: "grafico-cabeza" }, el("div", {}, el("h2", { text: titulo }), nota ? el("p", { text: nota }) : null)), lienzo);
}

export function leyenda(partes) {
  return el("ul", { class: "leyenda" }, ...partes.map(([clase, texto, valor]) => el("li", {}, el("i", { class: "ficha-color " + clase }), el("span", { text: texto }), valor === undefined ? null : el("strong", { text: valor }))));
}

// Un total partido en sus partes: [[clase, nombre, n]]. El porcentaje va dentro cuando cabe; el número, en la leyenda.
export function barraPartida(partes, etiqueta) {
  const total = partes.reduce((a, p) => a + p[2], 0);
  if (!total) return vacio();
  return el("div", {}, el("div", { class: "barra-partida", role: "img", "aria-label": etiqueta + ": " + partes.map(([, t, n]) => t + " " + n).join(", ") },
    ...partes.filter((p) => p[2]).map(([clase, texto, n]) => { const parte = el("div", { class: "parte " + clase }, n / total >= 0.1 ? el("span", { text: porcentaje(n, total) }) : null); parte.style.flexGrow = String(n); return conGlobo(parte, () => [texto, [[num(n), porcentaje(n, total) + " del total"]]]); })),
  leyenda(partes.map(([clase, texto, n]) => [clase, texto, num(n)])));
}

// Filas comparables, cada una partida por estado de atención. filas: [{ nombre, icono?, clase?, total, nuevo, en_atencion, resuelto, no_procede, atrasados, alTocar? }]
export function filasPorEstado(filas) {
  const visibles = filas.filter((f) => f.total);
  if (!visibles.length) return vacio();
  const maximo = Math.max(...visibles.map((f) => f.total));
  const caja = el("div", { class: "filas-estado" });
  caja.append(leyenda(ESTADOS.map(([k, t]) => ["e-" + k, t])));
  for (const f of visibles) {
    const barra = el("div", { class: "apilada" }, ...ESTADOS.filter(([k]) => f[k]).map(([k]) => { const p = el("i", { class: "e-" + k }); p.style.flexGrow = String(f[k]); return p; }));
    barra.style.width = Math.max(3, 100 * f.total / maximo) + "%";
    const fila = el(f.alTocar ? "button" : "div", { class: "fila-estado", ...(f.alTocar ? { type: "button", onclick: f.alTocar, "aria-label": f.nombre + ": " + f.total + ". Ver solo esto" } : {}) },
      f.icono ? el("span", { class: "ico-cat " + (f.clase || "") }, icono(f.icono)) : null,
      el("span", { class: "fila-estado-nombre", text: f.nombre }), el("span", { class: "fila-estado-valor", text: num(f.total) }), el("div", { class: "fila-estado-pista" }, barra),
      f.atrasados ? el("span", { class: "fila-estado-nota" }, icono("alerta"), num(f.atrasados) + (f.plazo ? " fuera del plazo de " + (f.plazo === 1 ? "1 día" : f.plazo + " días") : " fuera de plazo")) : null);
    conGlobo(fila, () => [f.nombre, ESTADOS.filter(([k]) => f[k]).map(([k, t]) => [num(f[k]), t.toLowerCase(), "e-" + k])]);
    caja.append(fila);
  }
  return caja;
}

// Barras de una sola medida. filas: [[nombre, n]]; un solo color porque es una sola cosa
export function barras(filas, { total = 0, texto = (n) => num(n) } = {}) {
  const visibles = filas.filter(([, n]) => n);
  if (!visibles.length) return vacio();
  const maximo = Math.max(...visibles.map(([, n]) => n));
  return el("div", { class: "barras" }, ...visibles.map(([nombre, n]) => {
    const i = el("i");
    i.style.width = Math.max(1.5, 100 * n / maximo) + "%";
    return conGlobo(el("div", { class: "barra-simple" }, el("span", { text: nombre }), el("strong", { text: texto(n) }), el("div", { class: "pista" }, i)), () => [nombre, [[texto(n), total ? porcentaje(n, total) + " del total" : ""]]]);
  }));
}

// ---------- el tiempo ----------
export function serieDeDias(recibidos, resueltos, desde, hasta) {
  const claves = [...Object.keys(recibidos || {}), ...Object.keys(resueltos || {})].sort();
  if (!claves.length) return [];
  const a = desde || claves[0], b = hasta || claves[claves.length - 1], dias = [];
  for (let d = new Date(a + "T12:00:00Z"); d <= new Date(b + "T12:00:00Z") && dias.length < 1500; d = new Date(d.getTime() + 864e5)) {
    const k = d.toISOString().slice(0, 10);
    dias.push({ desde: k, hasta: k, recibidos: (recibidos || {})[k] || 0, resueltos: (resueltos || {})[k] || 0 });
  }
  if (dias.length <= 62) return dias;
  const semanas = [];                              // con más de dos meses, un punto por semana: se ve la tendencia y no el ruido
  for (let i = dias.length; i > 0; i -= 7) { const s = dias.slice(Math.max(0, i - 7), i); semanas.unshift({ desde: s[0].desde, hasta: s[s.length - 1].hasta, recibidos: s.reduce((t, x) => t + x.recibidos, 0), resueltos: s.reduce((t, x) => t + x.resueltos, 0) }); }
  return semanas;
}
// marcas «redondas» para el eje: 0, 5, 10… nunca 0, 3,7, 7,4
export function marcasDelEje(maximo, cuantas = 3) {
  const paso = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000].find((p) => maximo / p <= cuantas) || Math.ceil(maximo / cuantas);
  const marcas = [];
  for (let v = 0; v < maximo + paso; v += paso) marcas.push(v);
  return marcas;
}
export function tendencia(serie) {
  if (!serie.length) return vacio();
  const caja = el("div", { class: "tendencia" }), semanal = serie.some((p) => p.desde !== p.hasta), marcas = marcasDelEje(Math.max(1, ...serie.map((p) => Math.max(p.recibidos, p.resueltos)))), techo = marcas[marcas.length - 1];
  const dibujar = () => {
    const W = Math.max(260, caja.clientWidth || 600), H = 210, izq = 30, der = 12, arr = 10, aba = 26, pw = W - izq - der, ph = H - arr - aba;
    const x = (i) => izq + (serie.length === 1 ? pw / 2 : pw * i / (serie.length - 1)), y = (v) => arr + ph * (1 - v / techo);
    const linea = (campo) => serie.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[campo]).toFixed(1)).join("");
    const cruz = svg("line", { class: "cruz", y1: arr, y2: arr + ph, x1: -9, x2: -9 }), pr = svg("circle", { class: "punto t-recibidos", r: 5, cx: -9, cy: -9 }), ps = svg("circle", { class: "punto t-resueltos", r: 5, cx: -9, cy: -9 });
    const rotulos = [...new Set(serie.length < 3 ? serie.map((_, i) => i) : W < 420 ? [0, serie.length - 1] : [0, Math.floor((serie.length - 1) / 2), serie.length - 1])];
    const dibujo = svg("svg", { viewBox: "0 0 " + W + " " + H, width: W, height: H, role: "img", "aria-label": "Reportes recibidos y problemas resueltos " + (semanal ? "por semana" : "por día") },
      ...marcas.flatMap((v) => { const t = svg("text", { class: "eje", x: izq - 7, y: y(v) + 4, "text-anchor": "end" }); t.textContent = num(v); return [svg("line", { class: "guia", x1: izq, x2: W - der, y1: y(v), y2: y(v) }), t]; }),
      ...rotulos.map((i) => { const t = svg("text", { class: "eje", x: x(i), y: H - 7, "text-anchor": serie.length < 2 ? "middle" : i === 0 ? "start" : i === serie.length - 1 ? "end" : "middle" }); t.textContent = fechaCorta(serie[i].desde); return t; }),
      svg("path", { class: "area", d: linea("recibidos") + "L" + x(serie.length - 1).toFixed(1) + " " + (arr + ph) + "L" + x(0).toFixed(1) + " " + (arr + ph) + "Z" }),
      svg("path", { class: "linea t-recibidos", d: linea("recibidos") }), svg("path", { class: "linea t-resueltos", d: linea("resueltos") }), cruz, pr, ps);
    if (serie.length === 1) { pr.setAttribute("cx", x(0)); pr.setAttribute("cy", y(serie[0].recibidos)); ps.setAttribute("cx", x(0)); ps.setAttribute("cy", y(serie[0].resueltos)); }
    dibujo.addEventListener("pointermove", (e) => {
      const r = dibujo.getBoundingClientRect(), i = Math.max(0, Math.min(serie.length - 1, Math.round((e.clientX - r.left - izq) / pw * (serie.length - 1)))), p = serie[i];
      cruz.setAttribute("x1", x(i)); cruz.setAttribute("x2", x(i));
      pr.setAttribute("cx", x(i)); pr.setAttribute("cy", y(p.recibidos)); ps.setAttribute("cx", x(i)); ps.setAttribute("cy", y(p.resueltos));
      mostrarGlobo(r.left + x(i), r.top + Math.min(y(p.recibidos), y(p.resueltos)), semanal ? fechaCorta(p.desde) + " al " + fechaCorta(p.hasta) : fechaCorta(p.desde), [[num(p.recibidos), p.recibidos === 1 ? "recibido" : "recibidos", "t-recibidos"], [num(p.resueltos), p.resueltos === 1 ? "resuelto" : "resueltos", "t-resueltos"]]);
    });
    dibujo.addEventListener("pointerleave", () => { ocultarGlobo(); if (serie.length > 1) for (const n of [cruz, pr, ps]) { n.setAttribute(n === cruz ? "x1" : "cx", -9); if (n === cruz) n.setAttribute("x2", -9); } });
    caja.replaceChildren(leyenda([["t-recibidos", "Reportes recibidos"], ["t-resueltos", "Problemas resueltos"]]), dibujo);
  };
  let ancho = 0;
  new ResizeObserver(() => { if (caja.clientWidth && caja.clientWidth !== ancho) { ancho = caja.clientWidth; dibujar(); } }).observe(caja);
  return caja;
}

// ---------- días y horas ----------
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
export function porBloques(datos) {             // [[día 1-7, hora 0-23, n]] -> 7 filas de 12 bloques de 2 horas
  const m = DIAS.map(() => new Array(12).fill(0));
  for (const [d, h, n] of datos || []) m[d - 1][Math.floor(h / 2)] += n;
  return m;
}
export const nombreBloque = (b) => b * 2 + " a " + (b * 2 + 2) + " h";
export function mejorMomento(m) { let mejor = [0, 0, 0]; m.forEach((fila, d) => fila.forEach((n, b) => { if (n > mejor[2]) mejor = [d, b, n]; })); return mejor[2] ? { dia: DIAS[mejor[0]], bloque: mejor[1], n: mejor[2] } : null; }
const paso = (n, maximo) => (n ? Math.min(5, Math.max(1, Math.ceil(5 * n / maximo))) : 0);
export function semanaPorHoras(m) {
  const maximo = Math.max(...m.flat());
  if (!maximo) return vacio();
  return el("div", { class: "semana", role: "img", "aria-label": "Reportes según el día de la semana y la hora" },
    el("div", { class: "semana-rejilla" },
      ...m.flatMap((fila, d) => [el("span", { class: "semana-dia", text: DIAS[d].slice(0, 3) }), ...fila.map((n, b) => conGlobo(el("i", { class: "q" + paso(n, maximo) }), () => [DIAS[d] + ", " + nombreBloque(b), [[num(n), n === 1 ? "reporte" : "reportes"]]]))]),
      el("span"), ...Array.from({ length: 12 }, (_, b) => el("span", { class: "semana-hora", text: b % 3 === 0 ? b * 2 + " h" : "" }))),
    escala("Pocos", "Muchos"));
}
const escala = (a, b) => el("div", { class: "escala-pasos" }, el("span", { text: a }), ...[1, 2, 3, 4, 5].map((q) => el("i", { class: "q" + q })), el("span", { text: b }));

// ---------- el lugar ----------
// Las parroquias pintadas según cuántos problemas tienen. zonas: [{ id, nombre, geometria }], valores: { id: n }
export function mapaDeParroquias(zonas, valores, { elegida = "", alTocar = null, unidad = "problemas" } = {}) {
  const anillos = zonas.filter((z) => z.geometria).map((z) => ({ z, partes: (z.geometria.type === "MultiPolygon" ? z.geometria.coordinates : [z.geometria.coordinates]).flat() }));
  if (!anillos.length) return vacio("No hay parroquias cargadas.");
  const todos = anillos.flatMap((a) => a.partes.flat()), k = Math.cos(4 * Math.PI / 180);
  const x0 = Math.min(...todos.map((p) => p[0])), x1 = Math.max(...todos.map((p) => p[0])), y0 = Math.min(...todos.map((p) => p[1])), y1 = Math.max(...todos.map((p) => p[1]));
  const H = 380, esc = H / (y1 - y0), W = (x1 - x0) * k * esc, X = (lon) => (lon - x0) * k * esc, Y = (lat) => (y1 - lat) * esc;
  const maximo = Math.max(1, ...anillos.map((a) => valores[a.z.id] || 0)), formas = svg("g"), textos = svg("g"), afuera = [];
  for (const { z, partes } of anillos) {
    const n = valores[z.id] || 0;
    const forma = svg("path", { class: "parroquia q" + paso(n, maximo) + (String(z.id) === elegida ? " elegida" : ""), d: partes.map((r) => r.map(([lon, lat], i) => (i ? "L" : "M") + X(lon).toFixed(1) + " " + Y(lat).toFixed(1)).join("") + "Z").join(""), tabindex: "0", role: alTocar ? "button" : "img", "aria-label": z.nombre + ": " + n + " " + unidad });
    conGlobo(forma, () => [z.nombre, [[num(n), unidad]]]);
    if (alTocar) { forma.addEventListener("click", () => alTocar(z)); forma.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alTocar(z); } }); }
    formas.append(forma);
    const [, cy] = centroDe(partes[0]), [a, b] = anchoEn(partes[0], cy), medio = X((a + b) / 2), ancho = X(b) - X(a);
    if (z.nombre.length * 7.4 + 10 <= ancho) {
      const t = svg("text", { class: "parroquia-texto q" + paso(n, maximo), y: Y(cy).toFixed(1), "text-anchor": "middle" }), nombre = svg("tspan", { x: medio.toFixed(1) }), valor = svg("tspan", { class: "numero", x: medio.toFixed(1), dy: "1.15em" });
      nombre.textContent = z.nombre; valor.textContent = num(n);
      t.append(nombre, valor);
      textos.append(t);
    } else afuera.push({ z, n, x: medio, y: Y(cy) });       // no cabe adentro: va al costado, con una guía hasta su parroquia
  }
  afuera.sort((a, b) => a.y - b.y);
  let ultima = -Infinity;
  for (const e of afuera) {
    const y = Math.max(e.y, ultima + 40), x = W + 12;
    ultima = y;
    const t = svg("text", { class: "parroquia-texto", y: (y - 3).toFixed(1) }), nombre = svg("tspan", { x }), valor = svg("tspan", { class: "numero", x, dy: "1.15em" });
    nombre.textContent = e.z.nombre; valor.textContent = num(e.n);
    t.append(nombre, valor);
    textos.append(svg("path", { class: "parroquia-guia", d: "M" + e.x.toFixed(1) + " " + e.y.toFixed(1) + "L" + (x - 6) + " " + y.toFixed(1) }), svg("circle", { class: "parroquia-ancla", r: 3, cx: e.x.toFixed(1), cy: e.y.toFixed(1) }), t);
  }
  const margen = afuera.length ? 18 + Math.max(...afuera.map((e) => e.z.nombre.length)) * 7.4 : 0;
  return el("div", { class: "mapa-parroquias" }, svg("svg", { viewBox: "-6 -6 " + (W + 12 + margen).toFixed(0) + " " + (H + 12), role: "group", "aria-label": "Mapa de Loja por parroquias" }, formas, textos), escala("Menos", "Más"));
}
// de qué borde a qué borde va una figura a esa altura (el tramo más ancho)
export function anchoEn(anillo, y) {
  const cortes = [];
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) { const [xa, ya] = anillo[j], [xb, yb] = anillo[i]; if ((ya > y) !== (yb > y)) cortes.push(xa + (y - ya) / (yb - ya) * (xb - xa)); }
  cortes.sort((a, b) => a - b);
  let mejor = [cortes[0], cortes[0]];
  for (let i = 0; i + 1 < cortes.length; i += 2) if (cortes[i + 1] - cortes[i] > mejor[1] - mejor[0]) mejor = [cortes[i], cortes[i + 1]];
  return mejor;
}
// centro de una figura (por área: el promedio de los vértices cae fuera cuando un lado tiene más detalle)
export function centroDe(anillo) {
  let a = 0, x = 0, y = 0;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) { const f = anillo[j][0] * anillo[i][1] - anillo[i][0] * anillo[j][1]; a += f; x += (anillo[j][0] + anillo[i][0]) * f; y += (anillo[j][1] + anillo[i][1]) * f; }
  return a ? [x / (3 * a), y / (3 * a)] : anillo[0];
}
