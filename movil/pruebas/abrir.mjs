// Abre la app en un Android o un iPhone simulado antes de publicarla. Si se cierra sola, sale en blanco o no sabe actualizarse, no se publica.
//   node pruebas/abrir.mjs android <app a publicar.apk> <app de prueba.apk>
//   node pruebas/abrir.mjs ios <app de prueba.app>
// La app de prueba (local.mjs) habla con el servidor de aqui abajo, que le ofrece una version nueva.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";

const ID = "ec.edu.utpl.mcsloja", PUERTO = 8000, [sistema, ...apps] = process.argv.slice(2);
const espera = (s) => new Promise((sigue) => setTimeout(sigue, s * 1000));
const corre = (programa, ...datos) => execFileSync(programa, datos, { encoding: "utf-8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
const intenta = (f, si_no = "") => { try { return f(); } catch { return si_no; } };
const nota = (tipo, texto) => console.log("::" + tipo + " title=Abrir la app::" + String(texto).replace(/%/g, "%25").replace(/\r?\n/g, "%0A"));
mkdirSync("capturas", { recursive: true });

const android = {
  preparar: async () => {
    corre("adb", "reverse", "tcp:" + PUERTO, "tcp:" + PUERTO);
    corre("adb", "shell", "settings", "put", "global", "hide_error_dialogs", "1");   // los avisos del emulador («Pixel Launcher no responde») tapan la app
    await espera(20);                                                                 // recien encendido va lento
  },
  // Android cierra a la fuerza lo que se llame igual que una app recien desinstalada, y lo hace unos segundos despues: hay que esperar
  instalar: async (app) => { intenta(() => corre("adb", "uninstall", ID)); await espera(10); corre("adb", "logcat", "-b", "all", "-c"); corre("adb", "install", app); await espera(5); },
  abrir: () => corre("adb", "shell", "am", "start", "-W", "-n", ID + "/.MainActivity"),
  cerrar: () => corre("adb", "shell", "am", "force-stop", ID),
  viva: () => Boolean(intenta(() => corre("adb", "shell", "pidof", ID)).trim()),
  foto: (archivo) => writeFileSync(archivo, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26 })),
  texto: () => [...intenta(() => corre("adb", "exec-out", "uiautomator", "dump", "/dev/tty")).matchAll(/ text="([^"]+)"/g)].map((x) => x[1]).join(" | "),
  porque: () => corre("adb", "logcat", "-d", "-b", "crash").split("\n").filter((l) => /AndroidRuntime|DEBUG/.test(l)).slice(0, 40).join("\n")
    + "\n" + corre("adb", "logcat", "-d", "-b", "system,events").split("\n").filter((l) => l.includes(ID) && /kill|died|Force|removed|am_crash|am_anr/i.test(l)).slice(-12).join("\n")
    + "\n" + corre("adb", "logcat", "-d", "-s", "Capacitor:*", "CapacitorUpdater:*", "chromium:*").split("\n").slice(-25).join("\n"),
};
const ios = {
  preparar: () => {
    const equipos = Object.entries(JSON.parse(corre("xcrun", "simctl", "list", "devices", "available", "-j")).devices).filter(([s]) => s.includes("iOS")).flatMap(([, x]) => x);
    ios.equipo = equipos.filter((x) => x.name.startsWith("iPhone")).at(-1).udid;
    corre("xcrun", "simctl", "boot", ios.equipo);
    corre("xcrun", "simctl", "bootstatus", ios.equipo, "-b");
  },
  instalar: (app) => corre("xcrun", "simctl", "install", ios.equipo, app),
  abrir: () => { ios.proceso = Number(corre("xcrun", "simctl", "launch", ios.equipo, ID).split(":").pop()); },
  cerrar: () => corre("xcrun", "simctl", "terminate", ios.equipo, ID),
  viva: () => intenta(() => { process.kill(ios.proceso, 0); return true; }, false),
  foto: (archivo) => corre("xcrun", "simctl", "io", ios.equipo, "screenshot", archivo),
  texto: () => intenta(() => { ios.foto("capturas/leer.png"); return corre("swift", "pruebas/leer_pantalla.swift", "capturas/leer.png").trim(); }),
  porque: () => intenta(() => corre("xcrun", "simctl", "spawn", ios.equipo, "log", "show", "--last", "3m", "--style", "compact", "--predicate", 'process == "App"')).split("\n").filter((l) => /error|fatal|crash|exception|Capgo/i.test(l)).slice(-30).join("\n"),
};
const equipo = { android, ios }[sistema];

// ---------- el servidor de prueba: ofrece la version 99 y anota lo que la app le pide ----------
// el paquete lo arma el mismo codigo del servidor real; solo se le cambia el numero y se le agrega un aviso para saber que se estreno
corre("python3", "-c", `
import sys, types, io, zipfile, re
sys.path.insert(0, "..")
sys.modules.setdefault("dotenv", types.SimpleNamespace(load_dotenv=lambda *a, **k: None))
from backend import app_movil
entra = zipfile.ZipFile(io.BytesIO(app_movil._armar("http://127.0.0.1:${PUERTO}")))
with zipfile.ZipFile("capturas/paquete.zip", "w", zipfile.ZIP_DEFLATED) as sale:
    for x in entra.infolist():
        datos = entra.read(x)
        if x.filename == "js/utilidades.js":
            datos, n = re.subn(rb'VERSION_APP = "[^"]+"', b'VERSION_APP = "99.0.0"', datos)
            assert n == 1
        if x.filename == "js/main.js":
            datos += b'\\nfetch("http://127.0.0.1:${PUERTO}/estrenada").catch(() => {});\\n'
        sale.writestr(x, datos)
`);
const paquete = readFileSync("capturas/paquete.zip"), huella = corre("python3", "-c", "import hashlib; print(hashlib.sha256(open('capturas/paquete.zip','rb').read()).hexdigest())").trim();
const minimo = JSON.parse(readFileSync("../configuracion.json", "utf-8")).app.instalador_minimo, pedidos = [];
createServer((pide, da) => {
  pedidos.push(pide.url.split("?")[0]);
  da.setHeader("Access-Control-Allow-Origin", pide.headers.origin || "*");
  da.setHeader("Access-Control-Allow-Headers", pide.headers["access-control-request-headers"] || "*");
  da.setHeader("Access-Control-Allow-Private-Network", "true");
  if (pide.url === "/api/v1/app/version") { da.setHeader("Content-Type", "application/json"); da.end(JSON.stringify({ version: "99.0.0", instalador_minimo: minimo, instalador: "", paquete: "http://127.0.0.1:" + PUERTO + "/paquete.zip", huella })); }
  else if (pide.url === "/paquete.zip") { da.setHeader("Content-Type", "application/zip"); da.setHeader("Content-Length", paquete.length); da.end(paquete); }
  else { da.statusCode = pide.method === "OPTIONS" || pide.url === "/estrenada" ? 204 : 404; da.end(); }
}).listen(PUERTO, "0.0.0.0");
const veces = (ruta) => pedidos.filter((x) => x === ruta).length;
async function llega(ruta, cuantas, segundos, que) {
  for (let i = 0; i < segundos; i++) { if (veces(ruta) >= cuantas) return; await espera(1); if (!equipo.viva()) throw new Error("La app se cerró sola: " + que); }
  throw new Error("No pasó en " + segundos + " s: " + que + ". Pidió: " + [...new Set(pedidos)].join(" "));
}

let paso = "";
async function seAbre(nombre) {
  equipo.abrir();
  for (let i = 0; i < 12; i++) { await espera(1); if (!equipo.viva()) throw new Error("La app se cerró sola a los " + (i + 1) + " s"); }
  let texto = "";
  for (let i = 0; i < 8 && !/Urbánica|Reportar|reporte/i.test(texto); i++) {
    await espera(3);
    if (i === 3 && sistema === "android") { intenta(() => corre("adb", "shell", "am", "broadcast", "-a", "android.intent.action.CLOSE_SYSTEM_DIALOGS")); equipo.abrir(); }   // por si algo quedo encima
    texto = equipo.texto();
  }
  equipo.foto("capturas/" + sistema + "-" + nombre + ".png");
  if (!/Urbánica|Reportar|reporte/i.test(texto)) throw new Error("Está abierta, pero no se ve la app. En pantalla: " + (texto || "(nada)"));
  if (!equipo.viva()) throw new Error("La app se cerró sola después de abrirse");
  return texto;
}
try {
  await equipo.preparar();
  if (sistema === "android") {
    paso = "abrir el APK que se publica";
    await equipo.instalar(apps[0]);
    const texto = await seAbre("publicada");
    equipo.cerrar();
    await seAbre("publicada-otra-vez");
    nota("notice", "El APK abre dos veces seguidas. En pantalla: " + texto.slice(0, 400));
  }
  paso = "abrir la app de prueba";
  await equipo.instalar(apps.at(-1));
  const texto = await seAbre("prueba");
  if (sistema === "ios") nota("notice", "La app abre. En pantalla: " + texto.slice(0, 400));
  paso = "bajar una version nueva";
  await llega("/api/v1/app/version", 1, 40, "preguntar si hay una versión nueva");
  await llega("/paquete.zip", 1, 60, "bajar la versión nueva");
  await espera(8);
  paso = "estrenar la version nueva";
  equipo.cerrar();
  equipo.abrir();
  await llega("/estrenada", 1, 45, "estrenar la versión nueva al volver a abrir");
  await espera(25);                                    // pasados 15 s sin confirmar que arrancó, el complemento vuelve a la anterior
  if (!equipo.viva()) throw new Error("La versión nueva se cerró sola");
  equipo.cerrar();
  equipo.abrir();
  await llega("/estrenada", 2, 45, "seguir en la versión nueva al abrir otra vez");
  await espera(3);
  equipo.foto("capturas/" + sistema + "-actualizada.png");
  nota("notice", "Bajó la versión nueva, la estrenó al volver a abrir y se quedó en ella.");
  process.exit(0);
} catch (e) {
  intenta(() => equipo.foto("capturas/" + sistema + "-fallo.png"));
  nota("error", "Al " + paso + ": " + e.message + "\n" + intenta(() => equipo.porque()).slice(0, 5500));
  process.exit(1);
}
