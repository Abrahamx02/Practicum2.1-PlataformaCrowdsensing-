// Service worker: guarda la pagina en el celular para que abra aunque no haya internet.
// Con internet siempre trae la version nueva; sin internet usa la guardada.
// IMPORTANTE: al cambiar archivos del formulario, subir el numero de NOMBRE_CACHE.
const NOMBRE_CACHE = "urbanica-v19";
const CACHE_MOSAICOS = "mcs-mosaicos-v4";   // fondo del mapa: se guarda para que el mini mapa aparezca al instante
const MAXIMO_MOSAICOS = 400;
const CACHE_PANEL = "urbanica-panel-v1";       // las pantallas del panel (sin datos) para la cuadrilla que se queda sin señal: ver panel/sinred.js
const ARCHIVOS = ["/", "/index.html", "/css/estilo.css", "/css/mapa.css", "/css/ciudadano.css", "/fuentes/overpass.woff2", "/iconos.svg", "/logo-marca.svg", "/icono-maskable-512.png", "/js/main.js", "/js/api.js", "/js/cola.js", "/js/foto.js",
                  "/js/ubicacion.js", "/js/utilidades.js", "/js/tema.js", "/js/interfaz.js", "/js/geomapa.js", "/js/camara.js", "/js/mapa-grande.js", "/js/gestos.js", "/js/visor.js", "/js/minimapa.js", "/js/participante.js", "/js/seguimiento.js", "/js/destino.js", "/js/actualizar.js", "/js/privacidad.js", "/js/nivel.js", "/js/teclado.js", "/js/mapa-base.js", "/js/transparencia.js", "/js/navegacion.js", "/manifest.json", "/icono-192.png", "/icono-512.png"];

self.addEventListener("install", function (evento) {
  evento.waitUntil(caches.open(NOMBRE_CACHE).then(function (cache) { return cache.addAll(ARCHIVOS); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (evento) {
  evento.waitUntil(caches.keys().then(function (nombres) {
    return Promise.all(nombres.filter(function (n) { return ![NOMBRE_CACHE, CACHE_MOSAICOS, CACHE_PANEL].includes(n); }).map(function (n) { return caches.delete(n); }));
  }));
  self.clients.claim();
});

self.addEventListener("fetch", function (evento) {
  if (evento.request.method !== "GET") return;
  const url = new URL(evento.request.url);
  // mosaicos del mapa: se guardan en el celular (la atribucion no)
  if (url.origin === location.origin && url.pathname.startsWith("/api/v1/mapa/") && url.pathname.endsWith(".png")) {
    evento.respondWith(mosaico(evento.request, url.searchParams.get("p") === "auto")); return;
  }
  // el panel: siempre lo último; sin internet, lo que la cuadrilla guardó. Lo que no se guardó antes no se inventa
  if (url.origin === location.origin && !ARCHIVOS.includes(url.pathname) && /^\/(panel|css|js)\//.test(url.pathname)) {
    evento.respondWith(fetch(evento.request).catch(function () {
      return caches.open(CACHE_PANEL).then(function (cache) { return cache.match(url.pathname); }).then(function (guardado) { return guardado || caches.match(evento.request); }).then(function (r) { return r || Response.error(); });
    }));
    return;
  }
  // solo los archivos del formulario; la API nunca se guarda
  if (url.origin !== location.origin || !ARCHIVOS.includes(url.pathname)) return;
  evento.respondWith(
    fetch(evento.request).then(function (respuesta) {
      const copia = respuesta.clone();
      caches.open(NOMBRE_CACHE).then(function (cache) { cache.put(evento.request, copia); });
      return respuesta;
    }).catch(function () { return caches.match(evento.request); })
  );
});

// Mosaicos del mapa: primero los guardados (no cambian en dias); si no esta, se pide y se guarda. La cache se recorta
// para no ocupar mas de unos pocos megas en el celular.
function mosaico(pedido, automatico) {
  return caches.open(CACHE_MOSAICOS).then(function (cache) {
    return cache.match(pedido).then(function (guardado) {
      if (guardado) return guardado;
      return fetch(pedido).then(function (respuesta) {
        // no se guarda el fondo liso de emergencia, ni (con "auto") un mosaico que vino de un respaldo de paso
        const fuente = respuesta.headers.get("X-Mapa-Fuente");
        if (respuesta.ok && fuente !== "liso" && !(automatico && fuente !== "cache" && fuente !== respuesta.headers.get("X-Mapa-Principal"))) {
          cache.put(pedido, respuesta.clone()).then(function () {
            return cache.keys().then(function (claves) {
              return Promise.all(claves.slice(0, Math.max(0, claves.length - MAXIMO_MOSAICOS)).map(function (k) { return cache.delete(k); }));
            });
          });
        }
        return respuesta;
      }).catch(function () {
        // sin red: el mismo mosaico guardado con otro proveedor o resolucion sirve igual (la direccion solo cambia en ?p= y &r=)
        return cache.match(pedido, { ignoreSearch: true }).then(function (otro) { return otro || Response.error(); });
      });
    });
  });
}
