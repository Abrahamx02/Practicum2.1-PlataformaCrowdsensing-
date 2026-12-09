// Prepara los archivos de la app para Android e iOS "a prueba de curiosos": junta cada pantalla en un solo archivo,
// lo minifica (esbuild) y lo ofusca (javascript-obfuscator) con opciones suaves, para no frenar celulares sencillos.
// No es seguridad de verdad (nada que corre en el celular lo es), pero sube bastante el costo de leer o copiar el codigo.
//   node scripts/endurecer.mjs <carpeta_www>
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import esbuild from "esbuild";
import obfuscator from "javascript-obfuscator";

const www = process.argv[2];
if (!www) { console.error("Uso: node scripts/endurecer.mjs <carpeta_www>"); process.exit(1); }
const js = join(www, "js");

// Opciones suaves: renombra identificadores y esconde los textos, pero SIN aplanar el flujo ni inyectar codigo muerto
// (eso multiplica el tamano y frena los celulares de gama baja, justo lo que queremos evitar).
const OFUSCAR = {
  compact: true,
  identifierNamesGenerator: "mangled",
  renameGlobals: false,
  stringArray: true,
  stringArrayThreshold: 0.7,
  stringArrayEncoding: ["base64"],
  splitStrings: true,
  splitStringsChunkLength: 12,
  controlFlowFlattening: false,   // costo alto en celulares sencillos
  deadCodeInjection: false,       // infla el tamano
  selfDefending: false,           // puede romperse dentro del WebView
  debugProtection: false,         // puede congelar la app
  disableConsoleOutput: true,     // sin console.* en produccion
  unicodeEscapeSequence: false,
};

async function bundle(entrada, salida) {
  // IIFE: todo en un archivo (incluso los import dinamicos), sin modulos: menos pedidos y nada que seguir por separado
  const r = await esbuild.build({
    entryPoints: [join(js, entrada)],
    bundle: true, format: "iife", minify: true, target: ["es2019"], legalComments: "none",
    write: false, logLevel: "silent",
  });
  const ofuscado = obfuscator.obfuscate(r.outputFiles[0].text, OFUSCAR).getObfuscatedCode();
  writeFileSync(join(js, salida), ofuscado);
}

async function minificar(archivo, loader) {
  const r = await esbuild.transform(readFileSync(join(js, archivo), "utf-8"), { loader, minify: true, target: ["es2019"] });
  writeFileSync(join(js, archivo), r.code);
}

// 1) tema.js corre antes de pintar: solo se minifica (tiene que ser rapidisimo y no es logica sensible)
await minificar("tema.js", "js");

// 2) cada pantalla, junta + minifica + ofusca
await bundle("main.js", "app.js");                 // app del ciudadano
await bundle("mapa-publico.js", "ciudad.js");      // mapa publico de transparencia

// 3) fuera los modulos sueltos (ya viven dentro de app.js / ciudad.js); se quedan solo los archivos que el HTML usa
const QUEDAN = new Set(["app.js", "ciudad.js", "tema.js"]);
for (const f of readdirSync(js)) if (f.endsWith(".js") && !QUEDAN.has(f)) rmSync(join(js, f));

// 4) el HTML: apuntar a los archivos nuevos y como script normal (ya no son modulos)
function arreglarHtml(ruta, cambios) {
  let t = readFileSync(join(www, ruta), "utf-8");
  for (const [de, a] of cambios) { if (!t.includes(de)) { console.error("No se encontro en " + ruta + ": " + de); process.exit(1); } t = t.replace(de, a); }
  writeFileSync(join(www, ruta), t);
}
arreglarHtml("index.html", [
  ['<script type="module" src="js/main.js"></script>', '<script src="js/app.js" defer></script>'],
]);
arreglarHtml("mapa/index.html", [
  ['<script type="module" src="../js/mapa-publico.js"></script>', '<script src="../js/ciudad.js" defer></script>'],
]);

// 5) minificar los CSS (bajan a ~60 % y de paso se ven menos legibles)
for (const f of readdirSync(join(www, "css"))) if (f.endsWith(".css")) await minificar(join("..", "css", f), "css");

console.log("App endurecida: app.js, ciudad.js y tema.js (minificados y ofuscados), CSS minificado");
