// Funciones pequenas y sin dependencias (se pueden probar con node)

export function crearUuid() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  // respaldo para navegadores viejos: UUID version 4 con numeros aleatorios
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
}

export function crearCodigoParticipante() {
  const letras = "abcdefghijkmnpqrstuvwxyz23456789";
  let codigo = "p-";
  const bytes = new Uint8Array(10);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 10; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  for (const b of bytes) codigo += letras[b % letras.length];
  return codigo;
}

// Llave secreta de este celular (32 letras y numeros al azar). Va junto al codigo del participante pero NO sale en ninguna
// exportacion: sin ella nadie mas puede ver ni borrar los reportes de ese codigo.
export function crearTokenParticipante() {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function detectarPlataforma(userAgent) {
  if (/iPhone|iPad|iPod/i.test(userAgent)) return "ios";
  if (/Android/i.test(userAgent)) return "android";
  return "otro";
}

export function dentroDeZona(lat, lon, zona) {
  return lat >= zona.lat_min && lat <= zona.lat_max && lon >= zona.lon_min && lon <= zona.lon_max;
}

// Dentro del area que atiende el Municipio: el contorno de las parroquias que manda el servidor (par-impar sobre todos los
// anillos). Si no llego (sin internet la primera vez), el rectangulo de la ciudad.
export function dentroDelArea(lat, lon, config) {
  const contorno = config.area && config.area.contorno;
  if (!Array.isArray(contorno) || !contorno.length) return dentroDeZona(lat, lon, config.zona);
  let dentro = false;
  for (const anillo of contorno) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) dentro = !dentro;
    }
  }
  return dentro;
}

// Como volver a dar el permiso de ubicacion, segun donde se abrio Urbanica (cada sistema lo tiene en otro lugar)
export function ayudaPermisoUbicacion(plataforma, canal) {
  const inicio = "El permiso de ubicación está desactivado. ";
  if (canal === "app") {
    return inicio + (plataforma === "ios"
      ? "Abre Ajustes del iPhone, busca Urbánica, entra a Ubicación y elige «Al usar la app»."
      : "Abre Ajustes del celular, entra a Aplicaciones, Urbánica, Permisos, Ubicación, y elige «Permitir solo mientras se usa la app».");
  }
  if (plataforma === "ios") {
    return inicio + "En el iPhone: Ajustes, Privacidad y seguridad, Localización. Actívala y, en Safari, elige «Al usar la app».";
  }
  if (canal === "pwa") {
    return inicio + "Mantén presionado el ícono de Urbánica, entra a Información de la app, Permisos, Ubicación, y elige Permitir.";
  }
  return inicio + "Toca el ícono que está a la izquierda de la dirección de la página, entra a Permisos, Ubicación, y elige Permitir.";
}

// "en los últimos 15 minutos", "en la última hora", "en los últimos 7 días"; 0 = sin límite de tiempo
export function textoDeMinutos(m) {
  if (!m) return "en total";
  if (m < 60) return "en los últimos " + m + " minutos";
  const horas = Math.round(m / 60), dias = Math.round(m / 1440);
  if (m < 1440) return horas === 1 ? "en la última hora" : "en las últimas " + horas + " horas";
  return dias === 1 ? "en el último día" : "en los últimos " + dias + " días";
}

// Devuelve el nivel de precision segun los umbrales de la configuracion
export function nivelDePrecision(metros, captura) {
  if (metros <= captura.precision_objetivo_m) return { nivel: "excelente", texto: "Excelente" };
  if (metros <= captura.precision_aceptable_m) return { nivel: "aceptable", texto: "Aceptable" };
  return { nivel: "baja", texto: "Baja" };
}

export function formatearBytes(bytes) {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

// localStorage puede fallar (modo privado de Safari, almacenamiento lleno): siempre con try/catch
export function leerJson(clave, porDefecto) {
  try {
    const texto = globalThis.localStorage.getItem(clave);
    return texto === null ? porDefecto : JSON.parse(texto);
  } catch (e) {
    return porDefecto;
  }
}

export function guardarJson(clave, valor) {
  try {
    globalThis.localStorage.setItem(clave, JSON.stringify(valor));
    return true;
  } catch (e) {
    return false;
  }
}

// "Otro" no dice nada si no trae texto ni foto: devuelve el mensaje de error, o "" si esta bien
export function errorDeContenido(categoria, descripcion, hayFoto, minimo) {
  if (categoria !== "otro" || hayFoto || (descripcion || "").trim().length >= minimo) return "";
  return "En «Otro» cuéntanos qué pasa (mínimo " + minimo + " letras) o agrega una foto.";
}

// Version de esta app (va en cada reporte para separar datos de versiones distintas). Se cambia al publicar una version.
export const VERSION_APP = "6.9.1";

// Distancia en metros entre dos puntos (haversine). Sirve para saber cuanto movio la persona el pin respecto del GPS.
export function distanciaM(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Desde donde se usa la app: "app" (Android/iOS con Capacitor), "pwa" (instalada desde el navegador) o "web"
export function detectarCanal(ventana) {
  try {
    if (ventana.Capacitor && ventana.Capacitor.isNativePlatform && ventana.Capacitor.isNativePlatform()) return "app";
    if ((ventana.matchMedia && ventana.matchMedia("(display-mode: standalone)").matches) || ventana.navigator.standalone === true) return "pwa";
  } catch (e) { /* navegador sin estas funciones */ }
  return "web";
}

// El consentimiento se da una vez por version del aviso. Devuelve true si el guardado corresponde a la version vigente.
export function consentimientoVigente(guardado, version) {
  return Boolean(guardado && typeof guardado === "object" && guardado.version === version);
}
