// Despues de "npx cap add android/ios": declara los permisos que la app pide (ubicacion al reportar y camara para las fotos)
// y el texto que el sistema muestra al pedirlos. Nada de ubicacion en segundo plano.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const manifiesto = "android/app/src/main/AndroidManifest.xml";
if (existsSync(manifiesto)) {
  let x = readFileSync(manifiesto, "utf-8");
  const permisos = ["android.permission.ACCESS_FINE_LOCATION", "android.permission.ACCESS_COARSE_LOCATION", "android.permission.CAMERA"];
  for (const p of permisos) if (!x.includes(p)) x = x.replace("</manifest>", '    <uses-permission android:name="' + p + '" />\n</manifest>');
  if (!x.includes("android.hardware.camera")) x = x.replace("</manifest>", '    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n</manifest>');
  writeFileSync(manifiesto, x);
  console.log("Permisos de Android listos");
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
  writeFileSync(plist, x);
  console.log("Permisos de iOS listos");
}
