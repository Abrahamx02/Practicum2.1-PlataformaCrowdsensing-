// Copia la app del participante (carpeta frontend) a movil/www y la apunta al servidor publico.
//   MCS_SERVIDOR=https://mcs-loja.onrender.com node scripts/preparar.mjs
// - Solo va la app del participante: el panel del equipo NO se incluye en el celular.
// - js/destino.js se reescribe con la direccion del servidor.
// - La politica de contenido (CSP) del HTML solo permite hablar con ese servidor.
// - No se copia el service worker: en la app los archivos ya viven dentro del celular.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(dirname(fileURLToPath(import.meta.url)));
const origen = join(aqui, "..", "frontend");
const destino = join(aqui, "www");
const servidor = (process.env.MCS_SERVIDOR || "").trim().replace(/\/+$/, "");

if (!/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(servidor)) {
  console.error("Falta MCS_SERVIDOR con la direccion HTTPS del servidor, por ejemplo: MCS_SERVIDOR=https://mcs-loja.onrender.com");
  process.exit(1);
}

rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
const NO_VAN = ["panel", "admin", "sw.js"];
cpSync(origen, destino, { recursive: true, filter: (ruta) => !NO_VAN.some((n) => ruta === join(origen, n) || ruta.startsWith(join(origen, n) + "/") || ruta.startsWith(join(origen, n) + "\\")) });

writeFileSync(join(destino, "js", "destino.js"),
  "// Generado por movil/scripts/preparar.mjs: la app habla con este servidor\nexport const SERVIDOR = " + JSON.stringify(servidor) + ";\n");

const csp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: " + servidor +
  "; connect-src 'self' " + servidor + "; font-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'";
const html = join(destino, "index.html");
let texto = readFileSync(html, "utf-8");
texto = texto.replace('<meta charset="UTF-8">', '<meta charset="UTF-8">\n  <meta http-equiv="Content-Security-Policy" content="' + csp + '">');
writeFileSync(html, texto);

if (!existsSync(join(destino, "js", "main.js"))) { console.error("No se copio la app"); process.exit(1); }
console.log("Listo: movil/www apunta a " + servidor);
