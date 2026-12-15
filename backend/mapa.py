"""Mosaicos del mapa de fondo. El navegador NO habla con Google ni con CARTO: pide los mosaicos a este servidor
(/api/v1/mapa/...), y el servidor los trae con las llaves que viven solo en sus variables. Asi:
  - las llaves nunca salen del servidor (ni se ven en el navegador ni se suben a GitHub);
  - el mapa principal es Google Maps (Map Tiles API) si hay GOOGLE_MAPS_API_KEY. Sus mosaicos NO se guardan en el servidor
    (asi lo piden las reglas de Google): se reenvian con las cabeceras de cache que manda Google;
  - si Google falla o no hay llave, se usa CARTO, y si CARTO falla, OpenStreetMap: el mapa nunca queda en blanco;
  - los mosaicos de CARTO y OpenStreetMap repetidos se guardan unos minutos en memoria y no gastan su cupo;
  - solo se sirve la zona de Loja y sus alrededores: nadie puede usar el servidor como proxy de mapas de todo el mundo.
"""
import json
import math
import threading
import time
import urllib.error
import urllib.request
from collections import OrderedDict

from backend.config import CARTO_API_KEY, CONFIG, GOOGLE_MAPS_API_KEY, GOOGLE_MAPS_TOPE_MENSUAL, MAPA_RESPALDO_OSM

AJUSTES = CONFIG["mapa"]
ZONA = CONFIG["zona"]
ESTILOS = {"claro": "light_all", "oscuro": "dark_all"}       # Positron y Dark Matter de CARTO (fondos suaves para resaltar los puntos)
URL_CARTO = "https://basemaps.cartocdn.com/rastertiles/{estilo}/{z}/{x}/{y}{r}.png?key={llave}"
URL_OSM = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
AGENTE = "Urbanica/6.0 (proyecto academico UTPL; mapa de reportes urbanos de Loja)"
ESPERA_S = 6
MAXIMO_BYTES_MOSAICO = 400_000
MAXIMO_BYTES_CACHE = 48_000_000
FRESCO_S = 24 * 3600                 # un mosaico guardado se reusa un dia
VIEJO_S = 7 * 24 * 3600              # si CARTO falla, uno de hasta una semana todavia sirve
PAUSA_TRAS_FALLO_S = 90              # despues de un fallo, esa fuente descansa un rato en vez de insistir en cada mosaico
PAUSA_SIN_CUOTA_S = 3600             # Google dijo que no hay cuota (429/403): una hora con CARTO antes de volver a probar
TOPE_GOOGLE = GOOGLE_MAPS_TOPE_MENSUAL or int(AJUSTES.get("google_tope_mensual", 90000))
ANOTAR_CADA = 25                     # el conteo del mes se escribe en la base cada 25 mosaicos (o al pedir el estado)
PNG = b"\x89PNG\r\n\x1a\n"
JPEG = b"\xff\xd8\xff"

# ---------- Google Maps (Map Tiles API) ----------
URL_GOOGLE_SESION = "https://tile.googleapis.com/v1/createSession?key={llave}"
URL_GOOGLE_MOSAICO = "https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session={sesion}&key={llave}"
URL_GOOGLE_VISTA = ("https://tile.googleapis.com/tile/v1/viewport?session={sesion}&key={llave}&zoom={z}"
                    "&north={norte}&south={sur}&east={este}&west={oeste}")
# Fondos discretos para que resalten los puntos: en claro, colores apagados y sin iconos de comercios; en oscuro, de noche.
ESTILOS_GOOGLE = {
    "claro": [{"stylers": [{"saturation": -45}]},
              {"featureType": "poi.business", "stylers": [{"visibility": "off"}]},
              {"featureType": "transit", "elementType": "labels.icon", "stylers": [{"visibility": "off"}]}],
    "oscuro": [{"elementType": "geometry", "stylers": [{"color": "#1b2227"}]},
               {"elementType": "labels.text.fill", "stylers": [{"color": "#9aa5ae"}]},
               {"elementType": "labels.text.stroke", "stylers": [{"color": "#12171b"}]},
               {"featureType": "road", "elementType": "geometry", "stylers": [{"color": "#2b353d"}]},
               {"featureType": "road.arterial", "elementType": "geometry", "stylers": [{"color": "#36424b"}]},
               {"featureType": "road.highway", "elementType": "geometry", "stylers": [{"color": "#47545e"}]},
               {"featureType": "water", "elementType": "geometry", "stylers": [{"color": "#0e2430"}]},
               {"featureType": "poi.park", "elementType": "geometry", "stylers": [{"color": "#18302a"}]},
               {"featureType": "poi.business", "stylers": [{"visibility": "off"}]},
               {"featureType": "transit", "elementType": "labels.icon", "stylers": [{"visibility": "off"}]}],
}


class MosaicoNoDisponible(Exception):
    pass


_candado = threading.Lock()
_cache = OrderedDict()               # (estilo, z, x, y, retina) -> (bytes, cuando, fuente)
_bytes_cache = 0
_descansa_hasta = {"google": 0.0, "carto": 0.0, "osm": 0.0}
servidos = {"google": 0, "carto": 0, "osm": 0, "cache": 0, "fallidos": 0}
_sesiones = {}                       # (estilo, retina) -> (token, vence_en)
_uso = {"mes": "", "base": 0, "pendientes": 0}   # mosaicos de Google este mes: lo que dice la base + lo aun no anotado


def _mes():
    return time.strftime("%Y-%m", time.gmtime())


def _anotar_uso(forzar=False):
    """Suma a la base los mosaicos de Google pedidos y trae el total del mes (de todos los procesos del servidor).
    Si la base no responde, sigue contando en memoria: el tope se respeta igual."""
    with _candado:
        mes = _mes()
        if _uso["mes"] != mes:
            _uso.update(mes=mes, base=0, pendientes=0, leido=False)
        pendientes = _uso["pendientes"]
        if not forzar and pendientes < ANOTAR_CADA and _uso.get("leido"):
            return
        _uso["pendientes"] = 0
    try:
        from backend.base import conexion
        with conexion() as con:
            total = con.execute("INSERT INTO uso_mapa (mes, proveedor, pedidos) VALUES (%s, 'google', %s) "
                                "ON CONFLICT (mes, proveedor) DO UPDATE SET pedidos = uso_mapa.pedidos + EXCLUDED.pedidos "
                                "RETURNING pedidos", (mes, pendientes)).fetchone()[0]
        with _candado:
            if _uso["mes"] == mes:
                _uso["base"], _uso["leido"] = int(total), True
    except Exception:
        with _candado:
            if _uso["mes"] == mes:
                _uso["pendientes"] += pendientes      # se intentara anotar en la proxima vuelta


def uso_google():
    with _candado:
        return (_uso["base"] + _uso["pendientes"]) if _uso["mes"] == _mes() else 0


def _google_disponible():
    if not GOOGLE_MAPS_API_KEY or time.time() < _descansa_hasta["google"]:
        return False
    _anotar_uso()
    return uso_google() < TOPE_GOOGLE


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


def _pedir_json(url, cuerpo=None):
    datos = json.dumps(cuerpo).encode() if cuerpo is not None else None
    pedido = urllib.request.Request(url, data=datos, headers={"User-Agent": AGENTE, "Content-Type": "application/json"})
    with urllib.request.urlopen(pedido, timeout=ESPERA_S) as respuesta:
        return json.loads(respuesta.read(200_000))


def _sesion_google(estilo, retina, nueva=False):
    """Token de sesion de Google (dura unas dos semanas; se renueva una hora antes de vencer)."""
    clave = (estilo, bool(retina))
    with _candado:
        actual = _sesiones.get(clave)
    if actual and not nueva and time.time() < actual[1] - 3600:
        return actual[0]
    cuerpo = {"mapType": "roadmap", "language": "es-419", "region": "EC", "imageFormat": "png", "styles": ESTILOS_GOOGLE[estilo]}
    if retina:
        cuerpo.update({"scale": "scaleFactor2x", "highDpi": True})
    r = _pedir_json(URL_GOOGLE_SESION.format(llave=GOOGLE_MAPS_API_KEY), cuerpo)
    token, vence = str(r["session"]), float(r.get("expiry") or time.time() + 86400)
    with _candado:
        _sesiones[clave] = (token, vence)
    return token


def _mosaico_google(estilo, z, x, y, retina):
    """Devuelve (bytes, cache_control) o None. Si la sesion vencio, la renueva una vez."""
    if not _google_disponible():
        return None
    pausa = PAUSA_TRAS_FALLO_S
    for intento in (0, 1):
        try:
            sesion = _sesion_google(estilo, retina, nueva=bool(intento))
            pedido = urllib.request.Request(URL_GOOGLE_MOSAICO.format(z=z, x=x, y=y, sesion=sesion, llave=GOOGLE_MAPS_API_KEY),
                                            headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(pedido, timeout=ESPERA_S) as respuesta:
                datos = respuesta.read(MAXIMO_BYTES_MOSAICO + 1)
                cache = respuesta.headers.get("Cache-Control") or "private, max-age=3600"
            if len(datos) > MAXIMO_BYTES_MOSAICO or not (datos.startswith(PNG) or datos.startswith(JPEG)):
                raise ValueError("la respuesta no es un mosaico valido")
            with _candado:
                _uso["pendientes"] += 1
            return datos, cache
        except urllib.error.HTTPError as error:
            if error.code in (400, 401) and intento == 0:      # sesion vencida o invalida: se pide otra y se reintenta
                continue
            if error.code in (403, 429):                       # sin cuota o sin facturacion: CARTO por una hora
                pausa = PAUSA_SIN_CUOTA_S
            break
        except Exception:
            break
    _descansa_hasta["google"] = time.time() + pausa
    return None


def fondo_configurado():
    """El mapa principal segun las llaves que hay (lo que lee la pagina al empezar)."""
    return "google" if GOOGLE_MAPS_API_KEY else ("carto" if CARTO_API_KEY else "osm")


def proveedor_actual():
    """Que mapa se esta usando ahora: google, carto u osm (para la atribucion que muestra la pagina)."""
    if _google_disponible():
        return "google"
    return "carto" if CARTO_API_KEY and time.time() >= _descansa_hasta["carto"] else "osm"


def atribucion(z, oeste, sur, este, norte):
    """Texto de derechos del mapa para el area visible. Con Google, se le pregunta a Google (lo exigen sus reglas)."""
    if proveedor_actual() == "google":
        try:
            sesion = _sesion_google("claro", False)
            r = _pedir_json(URL_GOOGLE_VISTA.format(sesion=sesion, llave=GOOGLE_MAPS_API_KEY, z=z, norte=norte, sur=sur, este=este, oeste=oeste))
            return {"proveedor": "google", "texto": str(r.get("copyright") or "Google")[:300]}
        except Exception:
            _descansa_hasta["google"] = time.time() + PAUSA_TRAS_FALLO_S
    if proveedor_actual() == "carto":
        return {"proveedor": "carto", "texto": "© OpenStreetMap · © CARTO"}
    return {"proveedor": "osm", "texto": "© OpenStreetMap"}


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


def obtener_mosaico(estilo, z, x, y, retina=False, usar_google=True):
    """Devuelve (bytes, fuente, cache_control). fuente: 'google', 'cache', 'carto' u 'osm'. cache_control es None salvo con
    Google, cuyas cabeceras se respetan tal cual. Lanza MosaicoNoDisponible si nada responde."""
    de_google = _mosaico_google(estilo, z, x, y, retina) if usar_google else None
    if de_google:
        servidos["google"] += 1
        return de_google[0], "google", de_google[1]
    datos, fuente = _respaldo(estilo, z, x, y, retina)
    return datos, fuente, None


def _respaldo(estilo, z, x, y, retina):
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


def _descargar_cualquiera(url):
    pedido = urllib.request.Request(url, headers={"User-Agent": AGENTE})
    with urllib.request.urlopen(pedido, timeout=ESPERA_S) as respuesta:
        datos = respuesta.read(MAXIMO_BYTES_MOSAICO + 1)
    if not (datos.startswith(PNG) or datos.startswith(JPEG)):
        raise ValueError("no es una imagen")
    return datos


def diagnosticar():
    """Prueba real, sin usar la memoria: pide al servicio un mosaico del centro de la zona."""
    _anotar_uso(forzar=True)
    lat, lon = (ZONA["lat_min"] + ZONA["lat_max"]) / 2, (ZONA["lon_min"] + ZONA["lon_max"]) / 2
    z = 15
    x = int((lon + 180) / 360 * 2 ** z)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2 ** z)
    google = None
    if GOOGLE_MAPS_API_KEY:
        inicio = time.perf_counter()
        _descansa_hasta["google"] = 0.0
        try:
            sesion = _sesion_google("claro", False, nueva=True)
            _descargar_cualquiera(URL_GOOGLE_MOSAICO.format(z=z, x=x, y=y, sesion=sesion, llave=GOOGLE_MAPS_API_KEY))
            with _candado:
                _uso["pendientes"] += 1
            google = {"ok": True, "detalle": "responde", "ms": round((time.perf_counter() - inicio) * 1000)}
        except urllib.error.HTTPError as error:
            motivo = ("Google rechazó la llave: revisa que Map Tiles API esté habilitada, que haya facturación y que la llave "
                      "no tenga restricción de sitio web" if error.code in (400, 401, 403) else "respondió con el código " + str(error.code))
            google = {"ok": False, "detalle": motivo, "ms": round((time.perf_counter() - inicio) * 1000)}
        except Exception as error:
            google = {"ok": False, "detalle": "sin conexión con Google (" + type(error).__name__ + ")", "ms": round((time.perf_counter() - inicio) * 1000)}
    carto = _probar("carto", URL_CARTO.format(estilo="light_all", z=z, x=x, y=y, r="", llave=CARTO_API_KEY)) if CARTO_API_KEY else None
    osm = _probar("osm", URL_OSM.format(z=z, x=x, y=y)) if MAPA_RESPALDO_OSM else None
    with _candado:
        guardados, usados = len(_cache), _bytes_cache
    return {"llave_configurada": bool(CARTO_API_KEY), "google_configurado": bool(GOOGLE_MAPS_API_KEY), "google": google,
            "proveedor": proveedor_actual(), "google_uso_mes": uso_google(), "google_tope_mes": TOPE_GOOGLE, "respaldo_osm": MAPA_RESPALDO_OSM, "carto": carto, "osm": osm,
            "mosaicos_en_memoria": guardados, "bytes_en_memoria": usados, "servidos": dict(servidos)}


def vaciar_memoria():
    global _bytes_cache
    with _candado:
        _cache.clear()
        _bytes_cache = 0
    for fuente in _descansa_hasta:
        _descansa_hasta[fuente] = 0.0
    with _candado:
        _sesiones.clear()
