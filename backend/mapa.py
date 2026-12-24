"""Mosaicos del mapa de fondo. El navegador NO habla con los proveedores: pide los mosaicos a este servidor (/api/v1/mapa/...)
y el servidor los trae con la llave que vive solo en sus variables. Los dos proveedores son gratis y sin tarjeta.

El mapa nunca queda en blanco. Para cada mosaico se prueba, en orden:
  1. CARTO (CARTO_API_KEY): el principal, siempre que responda.
  2. OpenStreetMap directo (MAPA_RESPALDO_OSM=1, encendido de fabrica): no necesita llave.
  3. El ultimo mosaico guardado en memoria (hasta una semana).
  4. Un fondo liso generado aqui mismo: sin calles, pero los puntos y las zonas se siguen viendo encima.
Una fuente que falla descansa un rato en vez de insistir en cada mosaico. Solo se sirve la zona de Loja y sus alrededores:
nadie puede usar el servidor como proxy de mapas de todo el mundo.

Colores propios (6.8): el estilo oscuro de CARTO escribe el nombre de las calles del mismo color que la calle y de cerca no se
lee. Por eso el dia y la noche salen del mismo mosaico (Voyager) con otra paleta: los mosaicos son PNG de pocos colores, asi
que basta cambiar su tabla de colores (menos de un milisegundo, sin decodificar la imagen) y un solo mosaico guardado sirve
para los dos modos.
"""
import colorsys
import math
import struct
import threading
import time
import urllib.error
import urllib.request
import zlib
from collections import OrderedDict
from functools import lru_cache

from backend.config import CARTO_API_KEY, CONFIG, MAPA_RESPALDO_OSM

AJUSTES = CONFIG["mapa"]
ZONA = CONFIG["zona"]
URL_CARTO = "https://basemaps.cartocdn.com/rastertiles/{estilo}/{z}/{x}/{y}{r}.png?key={llave}"
URL_OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
CREDITOS = {"carto": "© OpenStreetMap · © CARTO", "osm": "© OpenStreetMap", "liso": "Mapa sin conexión: se muestran solo los puntos"}
AGENTE = "Urbanica/" + CONFIG["version_api"] + " (proyecto academico UTPL; mapa de reportes urbanos de Loja)"
ESPERA_S = 6
MAXIMO_BYTES_MOSAICO = 400_000
MAXIMO_BYTES_CACHE = 48_000_000
FRESCO_S = 24 * 3600                 # un mosaico guardado se reusa un dia
VIEJO_S = 7 * 24 * 3600              # si todas las fuentes fallan, uno de hasta una semana todavia sirve
PAUSA_TRAS_FALLO_S = 90              # despues de un fallo, esa fuente descansa un rato en vez de insistir en cada mosaico
PNG = b"\x89PNG\r\n\x1a\n"


def _trozo(tipo, datos):
    return struct.pack(">I", len(datos)) + tipo + datos + struct.pack(">I", zlib.crc32(tipo + datos) & 0xFFFFFFFF)


def _png_liso(r, g, b):
    """Un PNG de 1x1 de un solo color (el navegador lo estira al tamano del mosaico)."""
    return PNG + _trozo(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 2, 0, 0, 0)) + _trozo(b"IDAT", zlib.compress(bytes([0, r, g, b]))) + _trozo(b"IEND", b"")


# Colores de Voyager (lo que trae CARTO) y como se ven en Urbanica. Cada lista: suelo, calle, avenida, borde de avenida (dos
# tonos), via de tierra, manzana construida, edificio, borde de edificio, parque, cancha, rio, zona, limite y sendero.
_VOYAGER = ((251, 248, 243), (255, 255, 255), (254, 253, 215), (255, 237, 192), (255, 234, 187), (253, 235, 206), (243, 234, 220), (238, 229, 216),
            (228, 220, 208), (224, 236, 211), (227, 238, 214), (204, 231, 234), (242, 245, 248), (233, 217, 191), (238, 238, 238))


def _rgb(texto):
    return tuple(int(texto[i:i + 2], 16) for i in (0, 2, 4))


def _paleta(colores, borde, calle, lugar, casa):
    """borde: el halo de las letras. calle, lugar y casa: nombres de calles, barrios y numeros de casa."""
    return {"fondo": tuple(zip(_VOYAGER, (_rgb(c) for c in colores.split()))), "borde": _rgb(borde), "calle": _rgb(calle), "lugar": _rgb(lugar), "casa": _rgb(casa)}


PALETAS = {
    "claro": _paleta("eceff1 ffffff fff3c4 f8cf6a f8cf6a f7d993 dfe4e8 d9dfe3 cfd6db c4e6c6 cbe9cc 9fd8ec e3e8ec d5dbe0 e2e6e9", "ffffff", "2b353d", "34526b", "8f989f"),
    "oscuro": _paleta("1f272e 434e58 59616a 7a6636 7a6636 5f5a4c 2a343c 2f3a43 35414a 20392f 1f362d 17405a 25303a 33404a 2b343b", "262f37", "eef2f5", "c4d6e6", "7f8a93"),
}


def _mezcla(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))


@lru_cache(maxsize=16384)
def _color(tema, r, g, b):
    """El color de Urbanica que le toca a un color de Voyager. Las letras se reconocen por oscuras; lo demas toma el color del
    vecino mas parecido, y los bordes suavizados quedan entre los dos."""
    paleta, mayor, menor = PALETAS[tema], max(r, g, b), min(r, g, b)
    luz = .3 * r + .59 * g + .11 * b
    if mayor < 200 or (luz < 205 and mayor - menor < 40):
        clase, tinta = ("casa", 170) if r - b > 14 else ("lugar", 92) if b - r > 14 else ("calle", 106)
        return _mezcla(paleta["borde"], paleta[clase], min(1, max(0, (248 - luz) / (248 - tinta * 1.02))) ** .72)
    if r - b > 60 and r < 235 and luz < 215:
        return _mezcla(paleta["borde"], paleta["casa"], min(1, (245 - luz) / 62))
    suma, total = [0.0, 0.0, 0.0], 0.0
    for origen, destino in paleta["fondo"]:
        lejos = (origen[0] - r) ** 2 + (origen[1] - g) ** 2 + (origen[2] - b) ** 2
        if lejos == 0:
            return destino
        peso = 1 / lejos ** 2
        total += peso
        suma = [s + c * peso for s, c in zip(suma, destino)]
    return tuple(round(s / total) for s in suma)


@lru_cache(maxsize=16384)
def _de_noche(_tema, r, g, b):
    """OpenStreetMap solo viene en claro: se invierte la luz de cada color y se conserva su tono."""
    tono, luz, viveza = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
    return tuple(round(c * 255) for c in colorsys.hls_to_rgb(tono, .13 + (1 - luz) * .78, viveza * .45))


def repintar(png, tema, color=_color):
    """El mismo PNG con otra tabla de colores. None si no trae tabla (entonces no se puede sin decodificarlo)."""
    if len(png) < 45 or png[25] != 3:
        return None
    pos = 8
    while pos + 12 <= len(png):
        largo, tipo = int.from_bytes(png[pos:pos + 4], "big"), png[pos + 4:pos + 8]
        if tipo == b"PLTE":
            if largo % 3 or not 0 < largo <= 768 or pos + 12 + largo > len(png):
                return None
            tabla = png[pos + 8:pos + 8 + largo]
            nueva = bytes(c for i in range(0, largo, 3) for c in color(tema, *tabla[i:i + 3]))
            return png[:pos] + _trozo(b"PLTE", nueva) + png[pos + 12 + largo:]
        if tipo == b"IDAT":
            return None
        pos += 12 + largo
    return None


FONDO_LISO = {tema: _png_liso(*paleta["fondo"][0][1]) for tema, paleta in PALETAS.items()}   # el color del suelo

_candado = threading.Lock()
_cache = OrderedDict()               # (variante, z, x, y, retina) -> (bytes tal como llegaron, cuando, fuente)
_bytes_cache = 0
_descansa_hasta = {"carto": 0.0, "osm": 0.0}
servidos = {"carto": 0, "osm": 0, "cache": 0, "liso": 0}


def limites_mosaico(z, x, y):
    """Esquinas (oeste, sur, este, norte) de un mosaico, en grados."""
    n = 2 ** z
    def lat(fila):
        return math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * fila / n))))
    return x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)


def mosaico_permitido(z, x, y):
    if z < AJUSTES["zoom_min"] or z > AJUSTES["zoom_max"] or x < 0 or y < 0 or x >= 2 ** z or y >= 2 ** z:
        return False
    # de lejos una pantalla grande abarca mucho mas que la ciudad: sin este margen se verian franjas vacias a los lados
    return area_permitida(*limites_mosaico(z, x, y), margen=AJUSTES["margen_grados"] * (3 if z <= 13 else 1))


def area_permitida(oeste, sur, este, norte, margen=None):
    m = AJUSTES["margen_grados"] if margen is None else margen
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


def _variante(fuente, tema):
    """Que imagen se le pide a cada fuente. Se lee cada vez: el administrador puede cambiar el estilo desde el panel."""
    if fuente == "osm":
        return "osm"
    return "light_all" if tema == "claro" and AJUSTES.get("estilo_claro") == "positron" else "voyager"


def _urls(fuente, variante, z, x, y, retina):
    """Las direcciones de un mosaico (primero la de alta definicion si la pantalla la usa)."""
    if fuente == "osm":
        return [URL_OSM.format(z=z, x=x, y=y)]
    return [URL_CARTO.format(estilo=variante, z=z, x=x, y=y, r=r, llave=CARTO_API_KEY) for r in (("@2x", "") if retina else ("",))]


def _fuentes():
    """Las fuentes configuradas, en orden: CARTO siempre primero."""
    return [f for f, activa in (("carto", CARTO_API_KEY), ("osm", MAPA_RESPALDO_OSM)) if activa]


def _vestir(datos, variante, tema):
    """El mosaico con los colores que se ven en pantalla. None si de noche no se pudo oscurecer."""
    if variante == "osm":
        return datos if tema == "claro" else repintar(datos, tema, _de_noche)
    if variante != "voyager":
        return datos
    return repintar(datos, tema) or (datos if tema == "claro" else None)


def _traer(fuente, variante, z, x, y, retina):
    """Un mosaico de una fuente, guardado o recien traido: (bytes, si salio de la memoria). None si no se consiguio."""
    clave = (variante, z, x, y, bool(retina))
    guardado = _leer(clave)
    if guardado and time.time() - guardado[1] < FRESCO_S:
        return guardado[0], True
    for url in _urls(fuente, variante, z, x, y, retina):
        datos = _intentar(fuente, url)
        if datos:
            _guardar(clave, datos, fuente)
            return datos, False
    return None


def obtener_mosaico(tema, z, x, y, retina=False):
    """Devuelve (bytes_png, fuente): 'cache', 'carto', 'osm' o 'liso'. Siempre devuelve algo."""
    for fuente in _fuentes():
        variantes = [_variante(fuente, tema)]
        if fuente == "carto" and tema == "oscuro":
            variantes.append("dark_all")            # por si algun dia CARTO deja de mandar mosaicos con tabla de colores
        for variante in variantes:
            hallado = _traer(fuente, variante, z, x, y, retina)
            vestido = _vestir(hallado[0], variante, tema) if hallado else None
            if vestido:
                # lo guardado de un respaldo no cuenta como «cache»: el navegador debe renovarlo pronto
                quien = "cache" if hallado[1] and fuente == fuente_principal() else fuente
                servidos[quien] += 1
                return vestido, quien
            if not hallado:
                break
    for fuente in _fuentes():                       # nadie respondio: sirve el que ya teniamos
        variante = _variante(fuente, tema)
        guardado = _leer((variante, z, x, y, bool(retina)))
        if guardado and time.time() - guardado[1] < VIEJO_S:
            vestido = _vestir(guardado[0], variante, tema)
            if vestido:
                servidos["cache"] += 1
                return vestido, "cache"
    servidos["liso"] += 1
    return FONDO_LISO[tema], "liso"


def fuente_principal():
    """El mapa principal segun las llaves que hay."""
    return "carto" if CARTO_API_KEY else "osm"


def fuente_actual():
    """La primera fuente que no esta descansando ahora (lo que la pagina muestra en el credito)."""
    ahora = time.time()
    for fuente in _fuentes():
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
        motivo = "CARTO rechazó la llave (revisa que esté completa)" if fuente == "carto" and error.code in (401, 403) else "respondió con el código " + str(error.code)
        return {"ok": False, "detalle": motivo, "ms": round((time.perf_counter() - inicio) * 1000)}
    except Exception as error:
        return {"ok": False, "detalle": "sin conexión con el servicio (" + type(error).__name__ + ")", "ms": round((time.perf_counter() - inicio) * 1000)}


def diagnosticar():
    """Prueba real, sin usar la memoria: pide a cada fuente un mosaico del centro de la zona."""
    lat, lon = (ZONA["lat_min"] + ZONA["lat_max"]) / 2, (ZONA["lon_min"] + ZONA["lon_max"]) / 2
    z = 15
    x = int((lon + 180) / 360 * 2 ** z)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)
    pruebas = {fuente: _probar(fuente, _urls(fuente, _variante(fuente, "claro"), z, x, y, False)[-1]) for fuente in _fuentes()}
    with _candado:
        guardados, usados = len(_cache), _bytes_cache
    return {"llave_configurada": bool(CARTO_API_KEY), "respaldo_osm": MAPA_RESPALDO_OSM,
            "carto": pruebas.get("carto"), "osm": pruebas.get("osm"), "proveedor": fuente_actual(),
            "mosaicos_en_memoria": guardados, "bytes_en_memoria": usados, "servidos": dict(servidos)}


def vaciar_memoria():
    global _bytes_cache
    with _candado:
        _cache.clear()
        _bytes_cache = 0
    for fuente in _descansa_hasta:
        _descansa_hasta[fuente] = 0.0
