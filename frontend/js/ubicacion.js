// Ubicacion del reporte. El GPS de un celular tarda unos segundos en afinar, asi que no se espera a que la persona
// toque un boton: el seguimiento empieza apenas elige el tipo de problema y sigue mientras escribe o saca fotos.
// Cuando llega al paso "Dónde", casi siempre ya hay un punto bueno y puede continuar de inmediato.
//
// Se guarda la lectura mas precisa y, si hay varias buenas y cercanas entre si, se promedian (las mas precisas pesan
// mas). La precision que se informa es la de la mejor lectura: el promedio no la "mejora" en el papel.
export class ErrorUbicacion extends Error {
  constructor(mensaje, codigo) {
    super(mensaje);
    this.codigo = codigo;   // "denegado", "no_disponible", "sin_senal" o "sin_soporte"
  }
}

const VIGENCIA_MS = 2 * 60 * 1000;   // una lectura de hace mas de 2 minutos ya no sirve (la persona pudo moverse)

// opciones: { objetivoM, esperaMs, geolocation, alCambiar(estado) }
// estado = { mejor, buscando, error }
export function crearSeguidor(opciones) {
  const geo = opciones.geolocation !== undefined ? opciones.geolocation : (globalThis.navigator && globalThis.navigator.geolocation);
  let lecturas = [], mejor = null, buscando = false, error = null, idVigilancia = null, reloj = null, inicio = 0;
  // "Buscar de nuevo": el punto anterior queda de respaldo mientras llega uno nuevo. Asi el mapa no desaparece y, si
  // el GPS no logra nada mejor (bajo techo), se conserva el anterior en lugar de quedarse sin ubicacion.
  let respaldo = null, sinMejora = false;

  const estado = () => {
    const actual = mejor ? { ...mejor, ...promediar(lecturas, mejor) } : respaldo;
    return { mejor: actual, buscando, error, renovando: buscando && !mejor && !!respaldo, sinMejora };
  };
  const avisar = () => { if (opciones.alCambiar) opciones.alCambiar(estado()); };

  function detener() {
    clearTimeout(reloj);
    reloj = null;
    if (idVigilancia !== null && geo) geo.clearWatch(idVigilancia);
    idVigilancia = null;
    if (buscando) { buscando = false; avisar(); }
  }

  function terminarPorTiempo() {
    if (!mejor && respaldo) { mejor = respaldo; lecturas = [respaldo]; sinMejora = true; }
    if (!mejor) error = new ErrorUbicacion("No se pudo obtener la ubicación a tiempo", "sin_senal");
    respaldo = null;
    detener();
    avisar();
  }

  function recibir(posicion) {
    const punto = {
      lat: posicion.coords.latitude,
      lon: posicion.coords.longitude,
      precision: posicion.coords.accuracy,
      marca_de_tiempo: posicion.timestamp || Date.now(),
      velocidad: Number.isFinite(posicion.coords.speed) ? posicion.coords.speed : null,   // m/s, si el celular la da
    };
    if (!Number.isFinite(punto.lat) || !Number.isFinite(punto.lon) || !Number.isFinite(punto.precision)) return;
    error = null;
    respaldo = null;
    lecturas.push(punto);
    if (lecturas.length > 30) lecturas.shift();
    if (mejor === null || punto.precision < mejor.precision) mejor = punto;
    if (mejor.precision <= opciones.objetivoM) detener();   // ya es suficiente: se apaga el GPS para cuidar la bateria
    avisar();
  }

  function fallo(e) {
    if (e && e.code === 1) {
      error = new ErrorUbicacion("Permiso de ubicación denegado", "denegado");
      detener();
      avisar();
    } else if (mejor === null && !respaldo && e && e.code === 2) {
      error = new ErrorUbicacion("Ubicación no disponible", "no_disponible");
      detener();
      avisar();
    }
    // si ya hay un punto y llega un error pasajero (codigo 3, tiempo), se sigue esperando
  }

  return {
    estado,
    // empieza (o retoma) el seguimiento; si ya esta buscando no hace nada
    iniciar({ reiniciar = false } = {}) {
      if (!geo) { error = new ErrorUbicacion("Este navegador no permite obtener la ubicación", "sin_soporte"); avisar(); return; }
      if (buscando) return;
      const ahora = Date.now();
      sinMejora = false;
      if (reiniciar) {
        const previo = mejor ? estado().mejor : null;
        respaldo = previo && ahora - previo.marca_de_tiempo <= VIGENCIA_MS ? previo : null;
      }
      if (reiniciar || (mejor && ahora - mejor.marca_de_tiempo > VIGENCIA_MS)) { lecturas = []; mejor = null; }
      error = null;
      buscando = true;
      inicio = ahora;
      avisar();
      reloj = setTimeout(terminarPorTiempo, opciones.esperaMs);
      // maximumAge: la primera vez acepta una lectura de hasta 10 s que el celular ya tenga, para mostrar algo al instante.
      // Al "Buscar de nuevo" pide una lectura fresca (0): si no, el celular devolveria la misma lectura mala de antes y
      // pareceria que el boton no hizo nada.
      idVigilancia = geo.watchPosition(recibir, fallo, { enableHighAccuracy: true, maximumAge: reiniciar ? 0 : 10000, timeout: opciones.esperaMs });
    },
    detener,
    olvidar() { detener(); lecturas = []; mejor = null; error = null; respaldo = null; sinMejora = false; },
    // no hay punto, o el que hay es de hace mas de 2 minutos
    necesitaActualizar() { return !mejor || Date.now() - mejor.marca_de_tiempo > VIGENCIA_MS; },
    get tiempoBuscando() { return buscando ? Date.now() - inicio : 0; },
  };
}

// Version de una sola vez (la usan las pruebas y quien solo necesita un punto): sigue el GPS hasta llegar a la precision
// objetivo o hasta que se acabe el tiempo, y devuelve el mejor punto.
export function obtenerMejorUbicacion(opciones) {
  return new Promise((resolver, rechazar) => {
    let listo = false;
    const seguidor = crearSeguidor({
      ...opciones,
      alCambiar: (e) => {
        if (listo) return;
        if (e.mejor && opciones.alProgreso) opciones.alProgreso(e.mejor);
        if (e.error && (e.error.codigo === "denegado" || !e.mejor)) { listo = true; seguidor.detener(); rechazar(e.error); return; }
        if (!e.buscando && e.mejor) { listo = true; resolver(e.mejor); }
      },
    });
    seguidor.iniciar();
  });
}

function metros(a, b) {
  const k = 111320;
  return Math.hypot((a.lat - b.lat) * k, (a.lon - b.lon) * k * Math.cos(a.lat * Math.PI / 180));
}

// promedio ponderado (peso = 1 / precision^2) de las lecturas parecidas a la mejor; con menos de 3 no se promedia
export function promediar(lecturas, mejor) {
  const buenas = lecturas.filter((l) => l.precision <= mejor.precision * 2 && metros(l, mejor) <= Math.max(mejor.precision * 2, 10));
  if (buenas.length < 3) return { lecturas: buenas.length || 1 };
  let peso = 0, lat = 0, lon = 0;
  for (const l of buenas) { const w = 1 / (l.precision * l.precision); peso += w; lat += l.lat * w; lon += l.lon * w; }
  return { lat: lat / peso, lon: lon / peso, lecturas: buenas.length };
}
