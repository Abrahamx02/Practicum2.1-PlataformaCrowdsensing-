// Despues de "npx cap add android/ios": declara los permisos que la app pide (ubicacion al reportar y camara para las fotos)
// y el texto que el sistema muestra al pedirlos. Nada de ubicacion en segundo plano.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const manifiesto = "android/app/src/main/AndroidManifest.xml";
if (existsSync(manifiesto)) {
  let x = readFileSync(manifiesto, "utf-8");
  const permisos = ["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.CAMERA", "android.permission.VIBRATE"];
  for (const p of permisos) if (!x.includes(p)) x = x.replace("</manifest>", '    <uses-permission android:name="' + p + '" />\n</manifest>');
  if (!x.includes("android.hardware.camera")) x = x.replace("</manifest>", '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n</manifest>');
  // Android 11 o superior solo deja ver la app de camara si el manifiesto lo declara; sin esto "Tomar foto" no abria nada.
  if (!x.includes("android.media.action.IMAGE_CAPTURE")) x = x.replace("</manifest>", '    <queries>\n        <intent><action android:name="android.media.action.IMAGE_CAPTURE" /></intent>\n    </queries>\n</manifest>');
  // Endurecer: sin copia de seguridad en la nube (los reportes no deben salir del celular), sin debug y sin trafico sin cifrar.
  // La plantilla de Capacitor ya trae allowBackup="true": se reemplaza, no basta con agregarlo.
  x = x.replace(/\s*android:(allowBackup|fullBackupContent|dataExtractionRules|usesCleartextTraffic)="[^"]*"/g, "");
  x = x.replace("<application", '<application android:allowBackup="false" android:fullBackupContent="false" android:dataExtractionRules="@xml/reglas_datos" android:usesCleartextTraffic="false"');
  x = x.replace(/android:debuggable="true"/g, 'android:debuggable="false"');
  writeFileSync(manifiesto, x);
  // Regla: ni copia de seguridad ni transferencia a otro equipo saca datos de la app.
  const reglas = "android/app/src/main/res/xml/reglas_datos.xml";
  mkdirSync(dirname(reglas), { recursive: true });
  writeFileSync(reglas, '<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n  <cloud-backup><exclude domain="root" /></cloud-backup>\n  <device-transfer><exclude domain="root" /></device-transfer>\n</data-extraction-rules>\n');
  console.log("Permisos y endurecimiento de Android listos");
}

const plist = "ios/App/App/Info.plist";
if (existsSync(plist)) {
  let x = readFileSync(plist, "utf-8");
  const textos = {
    NSLocationWhenInUseUsageDescription: "Tu ubicación se usa solo al enviar un reporte, para saber dónde está el problema. Nunca en segundo plano.",
    NSCameraUsageDescription: "La cámara se usa solo si quieres agregar fotos del problema (sin caras ni placas).",
    NSPhotoLibraryUsageDescription: "Puedes elegir fotos del problema desde tu galería.",
  };
  for (const [clave, texto] of Object.entries(textos)) {
    if (!x.includes(clave)) x = x.replace(/<dict>/, "<dict>\n\t<key>" + clave + "</key>\n\t<string>" + texto + "</string>");
  }
  // Solo conexiones cifradas (HTTPS): sin excepciones de transporte.
  if (!x.includes("NSAppTransportSecurity")) {
    x = x.replace(/<dict>/, "<dict>\n\t<key>NSAppTransportSecurity</key>\n\t<dict>\n\t\t<key>NSAllowsArbitraryLoads</key>\n\t\t<false/>\n\t</dict>");
  }
  writeFileSync(plist, x);
  console.log("Permisos y endurecimiento de iOS listos");
}
