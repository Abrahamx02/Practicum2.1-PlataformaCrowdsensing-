"""«Cómo llegar» dentro del panel: la ruta por calles desde donde esta la persona del equipo hasta el reporte.

Se usa OSRM con los datos de OpenStreetMap, en el servidor publico de FOSSGIS (el mismo que usa openstreetmap.org): gratis,
sin cuenta ni tarjeta. Es un servicio comunitario, asi que se lo cuida: una consulta por segundo como maximo, cada una con
nuestro User-Agent, y las respuestas se guardan un rato. El navegador nunca le habla: pide la ruta a este servidor.

Si el servicio no responde, la respuesta es la linea recta con su distancia: la pantalla sigue sirviendo para orientarse.
Con mucho uso conviene un OSRM propio: se cambian RUTAS_URL_AUTO y RUTAS_URL_PIE, nada mas (docs/guias/COMO_LLEGAR.md).
"""
import json
import logging
import math
import threading
import time
import urllib.request

from backend import calidad, mapa
from backend.config import CONFIG, RUTAS_ACTIVAS, RUTAS_URL_AUTO, RUTAS_URL_PIE

log = logging.getLogger("urbanica.caminos")
AGENTE = "Urbanica/" + CONFIG["version_api"] + " (plataforma de reportes urbanos de Loja; +https://github.com/Abrahamx02/Practicum2.1-PlataformaCrowdsensing-)"
URLS = {"auto": RUTAS_URL_AUTO, "pie": RUTAS_URL_PIE}
CREDITO = "Ruta: OSRM, FOSSGIS · © OpenStreetMap"
ESPERA_S = 8
PAUSA_S = 1.0
MAXIMO_BYTES = 3_000_000
MAXIMO_PUNTOS = 6000
MAXIMO_PASOS = 200
GUARDAR_S = 1800
DESCANSO_S = 60                      # si el servicio falla, no se le insiste en cada pedido

_turno = threading.Lock()
_ultima = [0.0]
_descansa_hasta = [0.0]
_memoria = {}                        # la ruta sale de donde esta una persona: se guarda en memoria y se olvida sola
_candado = threading.Lock()


class SinServicio(Exception):
    pass


GIROS = {"left": "Gira a la izquierda", "right": "Gira a la derecha", "slight left": "Gira un poco a la izquierda",
         "slight right": "Gira un poco a la derecha", "sharp left": "Gira cerrado a la izquierda",
         "sharp right": "Gira cerrado a la derecha", "straight": "Sigue recto", "uturn": "Da la vuelta"}
LADOS = {"left": "a la izquierda", "right": "a la derecha", "slight left": "a la izquierda", "slight right": "a la derecha",
         "sharp left": "a la izquierda", "sharp right": "a la derecha"}
RUMBOS = ("norte", "noreste", "este", "sureste", "sur", "suroeste", "oeste", "noroeste")


def _instruccion(paso):
    """Una maniobra de OSRM en una frase corta en español."""
    m = paso.get("maneuver") or {}
    tipo, giro = str(m.get("type", "")), str(m.get("modifier", ""))
    calle = " ".join(str(paso.get("name") or "").split())[:80]
    por = " por " + calle if calle else ""
    en = " en " + calle if calle else ""
    if tipo == "depart":
        rumbo = RUMBOS[round((float(m.get("bearing_after") or 0) % 360) / 45) % 8]
        return "Sal hacia el " + rumbo + por
    if tipo == "arrive":
        return "Llegaste: el problema está " + LADOS[giro] if giro in LADOS else "Llegaste al lugar del reporte"
    if tipo in ("roundabout", "rotary", "roundabout turn"):
        salida = m.get("exit")
        return ("En la rotonda toma la salida " + str(int(salida)) if isinstance(salida, int) and 0 < salida < 20 else "Pasa la rotonda") + (" hacia " + calle if calle else "")
    if tipo in ("exit roundabout", "exit rotary"):
        return "Sal de la rotonda" + por
    if tipo in ("new name", "continue", "notification") and giro in ("", "straight"):
        return "Sigue recto" + por
    if tipo in ("fork", "off ramp", "on ramp", "merge"):
        return ("Mantente " + LADOS[giro] if giro in LADOS else "Sigue recto") + por
    if tipo == "end of road":
        return GIROS.get(giro, "Gira") + " al final de la calle" + (", en " + calle if calle else "")
    return GIROS.get(giro, "Sigue") + (en if giro not in ("straight", "") else por)


def _flecha(paso):
    m = paso.get("maneuver") or {}
    tipo, giro = m.get("type"), str(m.get("modifier", ""))
    if tipo in ("depart", "arrive"):
        return "salida" if tipo == "depart" else "llegada"
    if giro == "uturn":
        return "vuelta"
    return "izquierda" if "left" in giro else "derecha" if "right" in giro else "recto"


def _punto(par):
    lon, lat = float(par[0]), float(par[1])
    if not (math.isfinite(lat) and math.isfinite(lon) and -90 <= lat <= 90 and -180 <= lon <= 180):
        raise ValueError("coordenada imposible")
    return [round(lat, 6), round(lon, 6)]


def leer_respuesta(datos):
    """Se queda solo con lo que la pantalla necesita y comprueba cada numero: lo que llega de afuera no se da por bueno."""
    ruta = datos["routes"][0]
    puntos = [_punto(p) for p in ruta["geometry"]["coordinates"][:MAXIMO_PUNTOS]]
    if len(puntos) < 2:
        raise ValueError("ruta vacia")
    distancia, duracion = float(ruta["distance"]), float(ruta["duration"])
    if not (0 <= distancia < 1e6 and 0 <= duracion < 1e6):
        raise ValueError("distancia o tiempo imposibles")
    pasos = []
    for tramo in ruta.get("legs") or []:
        for paso in (tramo.get("steps") or [])[:MAXIMO_PASOS]:
            lat, lon = _punto(paso["maneuver"]["location"])
            pasos.append({"texto": _instruccion(paso), "flecha": _flecha(paso), "distancia_m": round(float(paso.get("distance") or 0)), "lat": lat, "lon": lon})
    return {"tipo": "calles", "puntos": puntos, "distancia_m": round(distancia), "duracion_s": round(duracion), "pasos": pasos, "credito": CREDITO}


def _pedir(modo, *paradas):
    """Dos paradas: la ruta con sus indicaciones. Mas de dos: el recorrido entero de una cuadrilla, solo para dibujarlo."""
    base = URLS[modo]
    if not base.startswith(("https://", "http://")):
        raise SinServicio("la direccion del servicio de rutas no es valida")
    url = (base + "/" + ";".join("%.6f,%.6f" % (lon, lat) for lat, lon in paradas) + "?overview=" + ("full" if len(paradas) == 2 else "simplified") +
           "&geometries=geojson&steps=" + ("true" if len(paradas) == 2 else "false") + "&alternatives=false")
    if not _turno.acquire(timeout=ESPERA_S):
        raise SinServicio("hay muchas consultas en fila")
    try:
        espera = _ultima[0] + PAUSA_S - time.monotonic()
        if espera > 0:
            time.sleep(espera)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "application/json"}), timeout=ESPERA_S) as r:   # nosec B310
            crudo = r.read(MAXIMO_BYTES + 1)
    finally:
        _ultima[0] = time.monotonic()
        _turno.release()
    if len(crudo) > MAXIMO_BYTES:
        raise ValueError("respuesta demasiado grande")
    return leer_respuesta(json.loads(crudo.decode("utf-8")))


def calles_cerca(lat, lon, hasta_m=70):
    """Los nombres de las calles a menos de hasta_m del punto, la mas cercana primero, para decir en que esquina queda. Lista vacia
    si el servicio no responde: la direccion sale igual, solo que sin la esquina."""
    if not RUTAS_ACTIVAS or time.monotonic() < _descansa_hasta[0] or "/route/v1/" not in URLS["auto"] or not URLS["auto"].startswith(("https://", "http://")):
        return []
    url = URLS["auto"].replace("/route/v1/", "/nearest/v1/") + "/%.6f,%.6f?number=12" % (lon, lat)
    if not _turno.acquire(timeout=2):
        return []                                    # hay quien espera una ruta: la esquina puede faltar
    try:
        espera = _ultima[0] + PAUSA_S - time.monotonic()
        if espera > 0:
            time.sleep(espera)
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": AGENTE, "Accept": "application/json"}), timeout=4) as r:   # nosec B310
            datos = json.loads(r.read(100_000).decode("utf-8"))
        nombres = []
        for w in datos["waypoints"]:
            nombre = " ".join(str(w.get("name") or "").split())[:80]
            if nombre and float(w["distance"]) <= hasta_m and nombre not in nombres:
                nombres.append(nombre)
        return nombres
    except Exception as error:
        log.info("Calles cercanas: sin respuesta (%s)", type(error).__name__)
        return []
    finally:
        _ultima[0] = time.monotonic()
        _turno.release()


def recta(*paradas):
    return {"tipo": "recta", "puntos": [list(p) for p in paradas], "distancia_m": round(sum(calidad.distancia_m(*a, *b) for a, b in zip(paradas, paradas[1:]))),
            "duracion_s": None, "pasos": [], "credito": ""}


def hasta_el_reporte(modo, desde, hasta):
    """Si la persona esta lejos de Loja ("lejos": true) no se consulta el servicio, para no servir de proxy de rutas."""
    if not all(mapa.area_permitida(lon, lat, lon, lat) for lat, lon in (desde, hasta)):
        return {**recta(desde, hasta), "lejos": True}
    return calcular(modo, desde, hasta)


def recorrido(paradas):
    """La linea que une las paradas de una cuadrilla en orden (hasta 25). Nunca falla: sin servicio, tramos rectos."""
    paradas = paradas[:25]
    return calcular("auto", *paradas) if len(paradas) >= 2 else None


def calcular(modo, *paradas):
    """paradas: (lat, lon), desde donde se sale hasta donde se llega. Nunca falla: si no hay servicio devuelve la linea recta."""
    clave = (modo, round(paradas[0][0], 4), round(paradas[0][1], 4)) + tuple(round(x, 5) for p in paradas[1:] for x in p)      # ~11 m
    ahora = time.monotonic()
    with _candado:
        guardada = _memoria.get(clave)
        if guardada and guardada[0] > ahora:
            return guardada[1]
    if not RUTAS_ACTIVAS or ahora < _descansa_hasta[0]:
        return recta(*paradas)
    try:
        ruta = _pedir(modo, *paradas)
    except Exception as error:
        log.warning("Rutas: el servicio no respondio (%s)", type(error).__name__)       # sin las coordenadas: son de una persona
        if not isinstance(error, SinServicio):
            _descansa_hasta[0] = time.monotonic() + DESCANSO_S
        return recta(*paradas)
    with _candado:
        for k in [k for k, (vence, _) in _memoria.items() if vence <= ahora]:
            del _memoria[k]
        while len(_memoria) >= 200:
            _memoria.pop(next(iter(_memoria)))
        _memoria[clave] = (time.monotonic() + GUARDAR_S, ruta)
    return ruta
