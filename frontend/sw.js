// Service worker: guarda la pagina en el celular para que abra aunque no haya internet.
// Con internet siempre trae la version nueva; sin internet usa la guardada.
// IMPORTANTE: al cambiar archivos del formulario, subir el numero de NOMBRE_CACHE.
const NOMBRE_CACHE = "urbanica-v6";
const CACHE_MOSAICOS = "mcs-mosaicos-v2";   // fondo del mapa: se guarda para que el mini mapa aparezca al instante
const MAXIMO_MOSAICOS = 400;
const ARCHIVOS = ["/", "/index.html", "/css/estilo.css", "/fuentes/overpass.woff2", "/iconos.svg", "/logo-marca.svg", "/icono-maskable-512.png", "/js/main.js", "/js/api.js", "/js/cola.js", "/js/foto.js",
                  "/js/ubicacion.js", "/js/utilidades.js", "/js/tema.js", "/js/interfaz.js", "/js/geomapa.js", "/js/minimapa.js", "/js/participante.js", "/js/destino.js", "/js/teclado.js", "/js/mapa-base.js", "/js/transparencia.js", "/manifest.json", "/icono-192.png", "/icono-512.png"];

self.addEventListener("install", function (evento) {
  evento.waitUntil(caches.open(NOMBRE_CACHE).then(function (cache) { return cache.addAll(ARCHIVOS); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (evento) {
  evento.waitUntil(caches.keys().then(function (nombres) {
    return Promise.all(nombres.filter(function (n) { return n !== NOMBRE_CACHE && n !== CACHE_MOSAICOS; }).map(function (n) { return caches.delete(n); }));
  }));
  self.clients.claim();
});

self.addEventListener("fetch", function (evento) {
  if (evento.request.method !== "GET") return;
  const url = new URL(evento.request.url);
  // mosaicos de CARTO u OpenStreetMap: se guardan en el celular. Los de Google Maps NO (sus reglas lo impiden): el navegador
  // los guarda solo el tiempo que Google indica en sus cabeceras. La atribucion tampoco se guarda.
  if (url.origin === location.origin && url.pathname.startsWith("/api/v1/mapa/") && url.pathname.endsWith(".png") &&
      url.searchParams.get("p") !== "google") { evento.respondWith(mosaico(evento.request)); return; }
  // solo los archivos del formulario; la API y el panel del equipo nunca se guardan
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
function mosaico(pedido) {
  return caches.open(CACHE_MOSAICOS).then(function (cache) {
    return cache.match(pedido).then(function (guardado) {
      if (guardado) return guardado;
      return fetch(pedido).then(function (respuesta) {
        if (respuesta.ok && respuesta.headers.get("X-Mapa-Fuente") !== "google") {
          cache.put(pedido, respuesta.clone()).then(function () {
            return cache.keys().then(function (claves) {
              return Promise.all(claves.slice(0, Math.max(0, claves.length - MAXIMO_MOSAICOS)).map(function (k) { return cache.delete(k); }));
            });
          });
        }
        return respuesta;
      });
    });
  });
}
