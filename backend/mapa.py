"""Mosaicos del mapa de fondo. El navegador NO habla con CARTO: pide los mosaicos a este servidor (/api/v1/mapa/...),
y el servidor los trae de CARTO usando la llave que vive solo en el .env. Asi:
  - la llave nunca sale del servidor (ni se ve en el navegador ni se sube a GitHub);
  - los mosaicos repetidos se guardan unos minutos en memoria y no gastan el cupo de CARTO;
  - si CARTO falla o no hay llave, se usa OpenStreetMap de respaldo y el mapa nunca queda en blanco;
  - solo se sirve la zona de Loja y sus alrededores: nadie puede usar el servidor como proxy de mapas de todo el mundo.
"""
import math
import threading
import time
import urllib.error
import urllib.request
from collections import OrderedDict

from backend.config import CARTO_API_KEY, CONFIG, MAPA_RESPALDO_OSM

AJUSTES = CONFIG["mapa"]
ZONA = CONFIG["zona"]
ESTILOS = {"claro": "light_all", "oscuro": "dark_all"}       # Positron y Dark Matter de CARTO (fondos suaves para resaltar los puntos)
URL_CARTO = "https://basemaps.cartocdn.com/rastertiles/{estilo}/{z}/{x}/{y}{r}.png?key={llave}"
URL_OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
AGENTE = "MCS-Loja/5.0 (proyecto academico UTPL; mapa de reportes urbanos de Loja)"
ESPERA_S = 6
MAXIMO_BYTES_MOSAICO = 400_000
MAXIMO_BYTES_CACHE = 48_000_000
FRESCO_S = 24 * 3600                 # un mosaico guardado se reusa un dia
VIEJO_S = 7 * 24 * 3600              # si CARTO falla, uno de hasta una semana todavia sirve
PAUSA_TRAS_FALLO_S = 90              # despues de un fallo, esa fuente descansa un rato en vez de insistir en cada mosaico
PNG = b"\x89PNG\r\n\x1a\n"


class MosaicoNoDisponible(Exception):
    pass


_candado = threading.Lock()
_cache = OrderedDict()               # (estilo, z, x, y, retina) -> (bytes, cuando, fuente)
_bytes_cache = 0
_descansa_hasta = {"carto": 0.0, "osm": 0.0}
servidos = {"carto": 0, "osm": 0, "cache": 0, "fallidos": 0}


def limites_mosaico(z, x, y):
    """Esquinas (oeste, sur, este, norte) de un mosaico, en grados."""
    n = 2 ** z
    def lat(fila):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * fila / n))))
    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def mosaico_permitido(z, x, y):
    if z < AJUSTES["zoom_min"] or z > AJUSTES["zoom_max"] or x < 0 or y < 0 or x >= 2 ** z or y >= 2 ** z:
        return False
    oeste, sur, este, norte = limites_mosaico(z, x, y)
    m = AJUSTES["margen_grados"]
    return not (este < ZONA["lon_min"] - m or oeste > ZONA["lon_max"] + m or norte < ZONA["lat_min"] - m or sur > ZONA["lat_max"] + m)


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


def obtener_mosaico(estilo, z, x, y, retina=False):
    """Devuelve (bytes_png, fuente). fuente: 'cache', 'carto' u 'osm'. Lanza MosaicoNoDisponible si nada responde."""
    clave = (estilo, z, x, y, bool(retina))
    guardado = _leer(clave)
    if guardado and time.time() - guardado[1] < FRESCO_S and guardado[2] == "carto":
        servidos["cache"] += 1
        return guardado[0], "cache"
    if CARTO_API_KEY:
        for r in (("@2x", "") if retina else ("",)):
            url = URL_CARTO.format(estilo=ESTILOS[estilo], z=z, x=x, y=y, r=r, llave=CARTO_API_KEY)
            datos = _intentar("carto", url)
            if datos:
                _guardar(clave, datos, "carto")
                servidos["carto"] += 1
                return datos, "carto"
    if guardado and time.time() - guardado[1] < VIEJO_S:         # CARTO no respondio: sirve el que ya teniamos
        servidos["cache"] += 1
        return guardado[0], "cache"
    if MAPA_RESPALDO_OSM:
        datos = _intentar("osm", URL_OSM.format(z=z, x=x, y=y))
        if datos:
            _guardar(clave, datos, "osm")
            servidos["osm"] += 1
            return datos, "osm"
    servidos["fallidos"] += 1
    raise MosaicoNoDisponible()


def _probar(fuente, url):
    """Una descarga de prueba que cuenta cuanto tarda y por que falla (para el panel)"""
    inicio = time.perf_counter()
    try:
        datos = _descargar(url)
        return {"ok": True, "detalle": "responde (" + str(len(datos)) + " bytes)", "ms": round((time.perf_counter() - inicio) * 1000)}
    except urllib.error.HTTPError as error:
        motivo = "CARTO rechazó la llave (revisa que esté completa y en minúsculas)" if fuente == "carto" and error.code in (401, 403) else "respondió con el código " + str(error.code)
        return {"ok": False, "detalle": motivo, "ms": round((time.perf_counter() - inicio) * 1000)}
    except Exception as error:
        return {"ok": False, "detalle": "sin conexión con el servicio (" + type(error).__name__ + ")", "ms": round((time.perf_counter() - inicio) * 1000)}


def diagnosticar():
    """Prueba real, sin usar la memoria: pide al servicio un mosaico del centro de la zona."""
    lat, lon = (ZONA["lat_min"] + ZONA["lat_max"]) / 2, (ZONA["lon_min"] + ZONA["lon_max"]) / 2
    z = 15
    x = int((lon + 180) / 360 * 2 ** z)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)
    carto = _probar("carto", URL_CARTO.format(estilo="light_all", z=z, x=x, y=y, r="", llave=CARTO_API_KEY)) if CARTO_API_KEY else None
    osm = _probar("osm", URL_OSM.format(z=z, x=x, y=y)) if MAPA_RESPALDO_OSM else None
    with _candado:
        guardados, usados = len(_cache), _bytes_cache
    return {"llave_configurada": bool(CARTO_API_KEY), "respaldo_osm": MAPA_RESPALDO_OSM, "carto": carto, "osm": osm,
            "mosaicos_en_memoria": guardados, "bytes_en_memoria": usados, "servidos": dict(servidos)}


def vaciar_memoria():
    global _bytes_cache
    with _candado:
        _cache.clear()
        _bytes_cache = 0
    for fuente in _descansa_hasta:
        _descansa_hasta[fuente] = 0.0
