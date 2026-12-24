// Revisa los colores de frontend/css/estilo.css en modo claro y oscuro, y los del asfalto de la app del ciudadano (ciudadano.css):
//   - texto: contraste WCAG AA (4.5:1) sobre su fondo; cifras grandes y marcas: 3:1
//   - tipos de problema (puntos del mapa): se distinguen entre todos los pares, con vision normal y con daltonismo
//   - estados (aceptar / revisar / descartar; nuevo / en atencion / resuelto): lo mismo
//   - mapa de calor: un solo tono que avanza siempre en la misma direccion de claridad
// Uso: node scripts/revisar_contraste.mjs        (sale con error si algo no cumple; tambien corre dentro de npm test)
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CSS = readFileSync(fileURLToPath(new URL("../frontend/css/estilo.css", import.meta.url)), "utf8");

// ---------- lectura de variables ----------
// el bloque de ese selector que define los colores base (hay otros :root con otras variables)
function bloque(selector) {
  for (let i = CSS.indexOf(selector + " {"); i >= 0; i = CSS.indexOf(selector + " {", i + 1)) {
    const texto = CSS.slice(i, CSS.indexOf("}", i));
    if (texto.includes("--fondo:")) return texto;
  }
  throw new Error("No encontre los colores de " + selector);
}
function variables(texto) {
  const v = {};
  for (const m of texto.matchAll(/--([a-z0-9-]+):\s*#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
    const h = m[2].length === 3 ? [...m[2]].map((c) => c + c).join("") : m[2];
    v[m[1]] = "#" + h.toLowerCase();
  }
  return v;
}
const CLARO = variables(bloque(":root"));
const OSCURO = { ...CLARO, ...variables(bloque(':root[data-tema="oscuro"]')) };
// las partes que van siempre oscuras en la app del ciudadano
const CIUDADANO = readFileSync(fileURLToPath(new URL("../frontend/css/ciudadano.css", import.meta.url)), "utf8");
const ASFALTO = { ...CLARO, ...variables(CIUDADANO.slice(CIUDADANO.indexOf("color-scheme: dark;"), CIUDADANO.indexOf("}", CIUDADANO.indexOf("color-scheme: dark;")))) };
const TIPOS = ["bache", "luminaria_danada", "basura", "agua", "veredas", "transito"];   // "otro" es gris a proposito
function colorTipo(id, oscuro) {
  const m = CSS.match(new RegExp((oscuro ? ':root\\[data-tema="oscuro"\\] ' : "(?<!\\] )") + "\\.c-" + id + " \\{ --c: (#[0-9a-fA-F]{6})"));
  if (!m) throw new Error("Falta el color de " + id + (oscuro ? " (oscuro)" : ""));
  return m[1].toLowerCase();
}

// ---------- color: sRGB, OKLab y daltonismo (matrices de Machado, Oliveira y Fernandes 2009, severidad 1) ----------
const lineal = (h) => [1, 3, 5].map((i) => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const luminancia = (h) => { const [r, g, b] = lineal(h); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
function oklab([r, g, b]) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const MATRICES = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
function simular(h, tipo) {
  const c = lineal(h);
  return tipo ? MATRICES[tipo].map((f) => Math.max(0, Math.min(1, f[0] * c[0] + f[1] * c[1] + f[2] * c[2]))) : c;
}
export const diferencia = (a, b, tipo) => { const x = oklab(simular(a, tipo)), y = oklab(simular(b, tipo)); return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
const claridad = (h) => oklab(lineal(h))[0];

// umbrales: vision normal >= 15 y con daltonismo >= 8 (diferencia OKLab x100), como en las guias de visualizacion accesible
const NORMAL = 15, DALTONISMO = 8;

export function revisar() {
  const fallas = [], lineas = [];
  const pedir = (ok, texto) => { lineas.push((ok ? "  ok    " : "  FALLA ") + texto); if (!ok) fallas.push(texto); };
  for (const [modo, v, oscuro] of [["claro", CLARO, false], ["oscuro", OSCURO, true], ["asfalto", ASFALTO, null]]) {
    lineas.push("Modo " + modo);
    const texto = [
      ["texto", "fondo"], ["texto", "superficie"], ["texto-suave", "superficie"], ["texto-suave", "fondo"],
      ["sobre-boton", "boton"], ["sobre-acento", "acento"],
      ["ok", "ok-fondo"], ["aviso", "aviso-fondo"], ["error", "error-fondo"], ["azul-texto", "info-fondo"],
      ["ok", "superficie"], ["error", "superficie"], ["azul-texto", "superficie"],
    ];
    for (const [t, f] of texto) { const c = contraste(v[t], v[f]); pedir(c >= 4.5, `texto ${t} sobre ${f}: ${c.toFixed(2)}:1 (minimo 4.5)`); }
    if (oscuro === null) continue;      // en el asfalto solo hay texto: los puntos y estados son del mapa y del panel
    // estados como marcas (puntos del mapa, anillos, barras): 3:1 contra la superficie del panel
    for (const m of ["verde", "naranja", "rojo", "azul", "nuevo"]) {
      const c = contraste(v[m], v.superficie); pedir(c >= 3, `marca ${m} sobre superficie: ${c.toFixed(2)}:1 (minimo 3)`);
    }
    const grupos = { "calidad (aceptar, revisar, descartar)": ["verde", "naranja", "rojo"], "atencion (nuevo, en atencion, resuelto, no procede)": ["nuevo", "azul", "verde", "cerrado"] };
    for (const [nombre, claves] of Object.entries(grupos)) {
      let peorN = 99, peorD = 99;
      for (let i = 0; i < claves.length; i++) for (let j = i + 1; j < claves.length; j++) {
        peorN = Math.min(peorN, diferencia(v[claves[i]], v[claves[j]]));
        for (const t of Object.keys(MATRICES)) peorD = Math.min(peorD, diferencia(v[claves[i]], v[claves[j]], t));
      }
      pedir(peorN >= NORMAL && peorD >= DALTONISMO, `estados de ${nombre}: peor par ${peorN.toFixed(1)} normal / ${peorD.toFixed(1)} daltonismo`);
    }
    // tipos de problema: todos contra todos (en el mapa cualquier punto puede quedar junto a cualquier otro)
    const tipos = TIPOS.map((id) => colorTipo(id, oscuro));
    let peorN = 99, peorD = 99, par = "";
    for (let i = 0; i < tipos.length; i++) for (let j = i + 1; j < tipos.length; j++) {
      const n = diferencia(tipos[i], tipos[j]);
      const d = Math.min(...Object.keys(MATRICES).map((t) => diferencia(tipos[i], tipos[j], t)));
      if (Math.min(n / NORMAL, d / DALTONISMO) < Math.min(peorN / NORMAL, peorD / DALTONISMO)) par = TIPOS[i] + " / " + TIPOS[j];
      peorN = Math.min(peorN, n); peorD = Math.min(peorD, d);
    }
    pedir(peorN >= NORMAL && peorD >= DALTONISMO, `tipos de problema, todos los pares: peor ${peorN.toFixed(1)} normal / ${peorD.toFixed(1)} daltonismo (${par})`);
    const minimoTipo = oscuro ? 3 : 2.4;   // en claro el punto lleva borde blanco y forma propia; en oscuro debe resaltar solo
    for (const [i, c] of tipos.entries()) pedir(contraste(c, v.superficie) >= minimoTipo, `tipo ${TIPOS[i]} sobre superficie: ${contraste(c, v.superficie).toFixed(2)}:1 (minimo ${minimoTipo})`);
    // calor: un tono, claridad siempre en la misma direccion y pasos visibles
    const calor = [1, 2, 3, 4, 5].map((i) => v["calor-" + i]);
    const pasos = calor.slice(1).map((c, i) => claridad(c) - claridad(calor[i]));
    const monotono = pasos.every((p) => (oscuro ? p > 0.06 : p < -0.06));
    pedir(monotono, `mapa de calor: claridad ${calor.map((c) => claridad(c).toFixed(2)).join(" > ")} (${oscuro ? "sube" : "baja"} en cada paso)`);
  }
  return { fallas, lineas };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { fallas, lineas } = revisar();
  console.log(lineas.join("\n"));
  console.log(fallas.length ? "\n" + fallas.length + " punto(s) no cumplen." : "\nTodo cumple.");
  process.exit(fallas.length ? 1 : 0);
}
