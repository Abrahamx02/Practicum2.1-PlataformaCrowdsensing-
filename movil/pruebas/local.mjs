// Convierte el proyecto recien creado en la "app de prueba": la misma, pero hablando con el servidor de abrir.mjs en este equipo.
// Solo la usa GitHub Actions para ensayar la actualizacion; lo que sale de aqui nunca se publica.
//   MCS_SERVIDOR=http://127.0.0.1:8000 node scripts/preparar.mjs && node pruebas/local.mjs && npx cap copy
import { existsSync, readFileSync, writeFileSync } from "node:fs";

function cambiar(archivo, de, a) {
  if (!existsSync(archivo)) return;
  const antes = readFileSync(archivo, "utf-8"), despues = antes.replace(de, a);
  if (despues === antes) { console.error("No se encontro en " + archivo + ": " + de); process.exit(1); }
  writeFileSync(archivo, despues);
}
cambiar("capacitor.config.json", '"CapacitorUpdater": {', '"CapacitorUpdater": {\n      "httpsOnly": false,');
cambiar("android/app/src/main/AndroidManifest.xml", 'android:usesCleartextTraffic="false"', 'android:usesCleartextTraffic="true"');
cambiar("ios/App/App/Info.plist", "<key>NSAllowsArbitraryLoads</key>", "<key>NSAllowsLocalNetworking</key>\n\t\t<true/>\n\t\t<key>NSAllowsArbitraryLoads</key>");
