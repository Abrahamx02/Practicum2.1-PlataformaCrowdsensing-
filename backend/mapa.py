"""Mosaicos del mapa de fondo. El navegador NO habla con los proveedores: pide los mosaicos a este servidor (/api/v1/mapa/...)
y el servidor los trae con las llaves que viven solo en sus variables. Todos los proveedores son gratis y sin tarjeta.

El mapa nunca queda en blanco. Para cada mosaico se prueba, en orden:
  1. CARTO (CARTO_API_KEY): el principal. En claro, estilo Voyager; en oscuro, Dark Matter.
  2. Stadia Maps (STADIA_API_KEY): otro proveedor, con otros servidores, por si CARTO cae.
  3. OpenStreetMap directo (MAPA_RESPALDO_OSM=1): no necesita llave.
  4. El ultimo mosaico guardado en memoria (hasta una semana).
  5. Un fondo liso generado aqui mismo: sin calles, pero los puntos y las zonas se siguen viendo encima.
Una fuente que falla descansa un rato en vez de insistir en cada mosaico. Solo se sirve la zona de Loja y sus alrededores:
nadie puede usar el servidor como proxy de mapas de todo el mundo.
"""
import math
import struct
import threading
import time
import urllib.error
import urllib.request
import zlib
from collections import OrderedDict

from backend.config import CARTO_API_KEY, CONFIG, MAPA_RESPALDO_OSM, STADIA_API_KEY

AJUSTES = CONFIG["mapa"]
ZONA = CONFIG["zona"]
# En claro, Voyager (calles y nombres legibles, con color); "positron" lo deja mas apagado (configuracion.json -> mapa.estilo_claro)
def _estilo_carto(tema):
    """Se lee cada vez: el administrador puede cambiar el estilo desde el panel."""
    if tema == "oscuro":
        return "dark_all"
    return "light_all" if AJUSTES.get("estilo_claro") == "positron" else "voyager"
ESTILOS_STADIA = {"claro": "alidade_smooth", "oscuro": "alidade_smooth_dark"}
URL_CARTO = "https://basemaps.cartocdn.com/rastertiles/{estilo}/{z}/{x}/{y}{r}.png?key={llave}"
URL_STADIA = "https://tiles.stadiamaps.com/tiles/{estilo}/{z}/{x}/{y}{r}.png?api_key={llave}"
URL_OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
CREDITOS = {"carto": "© OpenStreetMap · © CARTO", "stadia": "© OpenStreetMap · © OpenMapTiles · © Stadia Maps",
            "osm": "© OpenStreetMap", "liso": "Mapa sin conexión: se muestran solo los puntos"}
AGENTE = "Urbanica/6.3 (proyecto academico UTPL; mapa de reportes urbanos de Loja)"
ESPERA_S = 6
MAXIMO_BYTES_MOSAICO = 400_000
MAXIMO_BYTES_CACHE = 48_000_000
FRESCO_S = 24 * 3600                 # un mosaico guardado se reusa un dia
VIEJO_S = 7 * 24 * 3600              # si todas las fuentes fallan, uno de hasta una semana todavia sirve
PAUSA_TRAS_FALLO_S = 90              # despues de un fallo, esa fuente descansa un rato en vez de insistir en cada mosaico
PNG = b"\x89PNG\r\n\x1a\n"


class MosaicoNoDisponible(Exception):
    pass


def _png_liso(r, g, b):
    """Un PNG de 1x1 de un solo color (el navegador lo estira al tamano del mosaico)."""
    def trozo(tipo, datos):
        return struct.pack(">I", len(datos)) + tipo + datos + struct.pack(">I", zlib.crc32(tipo + datos) & 0xFFFFFFFF)
    return PNG + trozo(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)) + trozo(b"IDAT", zlib.compress(bytes([0, r, g, b]))) + trozo(b"IEND", b"")


FONDO_LISO = {"claro": _png_liso(0xE5, 0xE9, 0xEC), "oscuro": _png_liso(0x1B, 0x22, 0x27)}   # hormigon y asfalto

_candado = threading.Lock()
_cache = OrderedDict()               # (estilo, z, x, y, retina) -> (bytes, cuando, fuente)
_bytes_cache = 0
_descansa_hasta = {"carto": 0.0, "stadia": 0.0, "osm": 0.0}
servidos = {"carto": 0, "stadia": 0, "osm": 0, "cache": 0, "liso": 0}


def limites_mosaico(z, x, y):
    """Esquinas (oeste, sur, este, norte) de un mosaico, en grados."""
    n = 2 ** z
    def lat(fila):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * fila / n))))
    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def mosaico_permitido(z, x, y):
    if z < AJUSTES["zoom_min"] or z > AJUSTES["zoom_max"] or x < 0 or y < 0 or x >= 2 ** z or y >= 2 ** z:
        return False
    return area_permitida(*limites_mosaico(z, x, y))


def area_permitida(oeste, sur, este, norte):
    m = AJUSTES["margen_grados"]
    return oeste <= este and sur <= norte and not (este < ZONA["lon_min"] - m or oeste > ZONA["lon_max"] + m or
                                                   norte < ZONA["lat_min"] - m or sur > ZONA["lat_max"] + m)


def _descargar(url):
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "image/png,image/*;q=0.8"})
    with urllib.request.urlopen(pedido, timeout=ESPERA_S) as respuesta:
        datos = respuesta.read(MAXIMO_BYTES_MOSAICO + 1)
    if len(datos) > MAXIMO_BYTES_MOSAICO or not datos.startswith(PNG):
        raise ValueError("la respuesta no es un mosaico PNG valido")
    return datos


def _guardar(clave, datos, fuente):
    global _bytes_cache
    with _candado:
        anterior = _cache.pop(clave, None)
        if anterior:
            _bytes_cache -= len(anterior[0])
        _cache[clave] = (datos, time.time(), fuente)
        _bytes_cache += len(datos)
        while _bytes_cache > MAXIMO_BYTES_CACHE and _cache:
            _, (viejo, _, _) = _cache.popitem(last=False)
            _bytes_cache -= len(viejo)


def _leer(clave):
    with _candado:
        valor = _cache.get(clave)
        if valor:
            _cache.move_to_end(clave)
        return valor


def _intentar(fuente, url):
    """Trae un mosaico de una fuente; si falla, la deja descansar un rato y devuelve None."""
    if time.time() < _descansa_hasta[fuente]:
        return None
    try:
        return _descargar(url)
    except Exception:
        _descansa_hasta[fuente] = time.time() + PAUSA_TRAS_FALLO_S
        return None


def _direcciones(estilo, z, x, y, retina):
    """Las fuentes configuradas, en orden, con su direccion (primero la de alta definicion si la pantalla la usa)."""
    r = ("@2x", "") if retina else ("",)
    if CARTO_API_KEY:
        yield "carto", [URL_CARTO.format(estilo=_estilo_carto(estilo), z=z, x=x, y=y, r=s, llave=CARTO_API_KEY) for s in r]
    if STADIA_API_KEY:
        yield "stadia", [URL_STADIA.format(estilo=ESTILOS_STADIA[estilo], z=z, x=x, y=y, r=s, llave=STADIA_API_KEY) for s in r]
    if MAPA_RESPALDO_OSM:
        yield "osm", [URL_OSM.format(z=z, x=x, y=y)]


def obtener_mosaico(estilo, z, x, y, retina=False):
    """Devuelve (bytes_png, fuente): 'cache', 'carto', 'stadia', 'osm' o 'liso'. Siempre devuelve algo."""
    clave = (estilo, z, x, y, bool(retina))
    guardado = _leer(clave)
    if guardado and time.time() - guardado[1] < FRESCO_S and guardado[2] == fuente_principal():
        servidos["cache"] += 1
        return guardado[0], "cache"
    for fuente, urls in _direcciones(estilo, z, x, y, retina):
        for url in urls:
            datos = _intentar(fuente, url)
            if datos:
                _guardar(clave, datos, fuente)
                servidos[fuente] += 1
                return datos, fuente
    if guardado and time.time() - guardado[1] < VIEJO_S:         # nadie respondio: sirve el que ya teniamos
        servidos["cache"] += 1
        return guardado[0], "cache"
    servidos["liso"] += 1
    return FONDO_LISO[estilo], "liso"


def fuente_principal():
    """El mapa principal segun las llaves que hay."""
    return "carto" if CARTO_API_KEY else ("stadia" if STADIA_API_KEY else "osm")


def fuente_actual():
    """La primera fuente que no esta descansando ahora (lo que la pagina muestra en el credito)."""
    ahora = time.time()
    for fuente, _ in _direcciones("claro", 0, 0, 0, False):
        if ahora >= _descansa_hasta[fuente]:
            return fuente
    return "liso"


def atribucion():
    actual = fuente_actual()
    return {"proveedor": actual, "texto": CREDITOS[actual], "principal": fuente_principal()}


def _probar(fuente, url):
    """Una descarga de prueba que cuenta cuanto tarda y por que falla (para el panel)"""
    inicio = time.perf_counter()
    try:
        datos = _descargar(url)
        return {"ok": True, "detalle": "responde (" + str(len(datos)) + " bytes)", "ms": round((time.perf_counter() - inicio) * 1000)}
    except urllib.error.HTTPError as error:
        nombre = {"carto": "CARTO", "stadia": "Stadia Maps"}.get(fuente)
        motivo = (nombre + " rechazó la llave (revisa que esté completa)") if nombre and error.code in (401, 403) else "respondió con el código " + str(error.code)
        return {"ok": False, "detalle": motivo, "ms": round((time.perf_counter() - inicio) * 1000)}
    except Exception as error:
        return {"ok": False, "detalle": "sin conexión con el servicio (" + type(error).__name__ + ")", "ms": round((time.perf_counter() - inicio) * 1000)}


def diagnosticar():
    """Prueba real, sin usar la memoria: pide a cada fuente un mosaico del centro de la zona."""
    lat, lon = (ZONA["lat_min"] + ZONA["lat_max"]) / 2, (ZONA["lon_min"] + ZONA["lon_max"]) / 2
    z = 15
    x = int((lon + 180) / 360 * 2 ** z)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)
    pruebas = {fuente: _probar(fuente, urls[-1]) for fuente, urls in _direcciones("claro", z, x, y, False)}
    with _candado:
        guardados, usados = len(_cache), _bytes_cache
    return {"llave_configurada": bool(CARTO_API_KEY), "stadia_configurado": bool(STADIA_API_KEY), "respaldo_osm": MAPA_RESPALDO_OSM,
            "carto": pruebas.get("carto"), "stadia": pruebas.get("stadia"), "osm": pruebas.get("osm"), "proveedor": fuente_actual(),
            "mosaicos_en_memoria": guardados, "bytes_en_memoria": usados, "servidos": dict(servidos)}


def vaciar_memoria():
    global _bytes_cache
    with _candado:
        _cache.clear()
        _bytes_cache = 0
    for fuente in _descansa_hasta:
        _descansa_hasta[fuente] = 0.0
