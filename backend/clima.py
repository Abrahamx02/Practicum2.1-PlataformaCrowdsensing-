"""El tiempo que hace en Loja, para que la pantalla de entrada del panel se parezca a la calle: nublado, lluvia y temperatura.

Se usa el pronostico de MET Norway (el instituto meteorologico de Noruega): gratis, sin cuenta ni tarjeta, tambien para una
entidad publica, con credito CC BY 4.0. Sus terminos piden que una persona los lea y los acepte: el equipo lo hizo el 24 de diciembre
de 2026. Quien instale su propia copia debe leerlos tambien, o apagarlo con CLIMA=0 (docs/guias/CLIMA.md).

Un solo pedido por hora para toda la ciudad: el navegador nunca le habla, le pregunta a este servidor. No se manda ningun dato de
nadie, solo el centro de Loja. Si el servicio falla, la entrada se ve igual, con el cielo que toca por la hora.
"""
import datetime
import email.utils
import gzip
import io
import json
import logging
import math
import threading
import time
import urllib.error
import urllib.request

from backend.caminos import AGENTE
from backend.config import CLIMA_ACTIVO, CLIMA_URL, CONFIG

log = logging.getLogger("urbanica.clima")
ESPERA_S = 4
MAXIMO_BYTES = 1_500_000
MINIMO_S, MAXIMO_S = 900, 7200       # entre un pedido y el siguiente, diga lo que diga el servicio
DESCANSO_S = 900                     # despues de una falla
HORAS = 12                           # se guardan las proximas horas: si el servicio cae un rato, la hora siguiente ya esta
# el pronostico es para una zona de varios kilometros y en la sierra anuncia lloviznas que muchas veces no caen: con menos de medio
# milimetro en la hora se muestra nublado, no lluvia
LLUEVE_MM, FUERTE_MM = .5, 2.5
CREDITO = "MET Norway"

_turno = threading.Lock()
_estado = {"horas": [], "pedir_desde": 0.0, "cambio": None, "falla": ""}


def _numero(valor, minimo, maximo):
    v = float(valor)
    if not math.isfinite(v) or not minimo <= v <= maximo:
        raise ValueError("valor imposible")
    return v


def leer_respuesta(datos):
    """De todo el pronostico, solo las proximas horas y cuatro numeros comprobados de cada una."""
    horas = []
    for t in datos["properties"]["timeseries"][:HORAS + 2]:
        ya, luego = t["data"]["instant"]["details"], t["data"].get("next_1_hours") or {}
        cae = _numero((luego.get("details") or {}).get("precipitation_amount", 0), 0, 500)
        horas.append({"desde": datetime.datetime.fromisoformat(str(t["time"]).replace("Z", "+00:00")).timestamp(),
                      "nubes": round(_numero(ya["cloud_area_fraction"], 0, 100)), "temperatura": round(_numero(ya["air_temperature"], -30, 50)),
                      "lluvia": 0 if cae < LLUEVE_MM else 2 if cae >= FUERTE_MM else 1})
    if not horas:
        raise ValueError("pronostico vacio")
    return horas


def _actualizar():
    pedido = urllib.request.Request(CLIMA_URL + "?lat=%.3f&lon=%.3f" % ((CONFIG["zona"]["lat_min"] + CONFIG["zona"]["lat_max"]) / 2, (CONFIG["zona"]["lon_min"] + CONFIG["zona"]["lon_max"]) / 2),
                                    headers={"User-Agent": AGENTE, "Accept": "application/json", "Accept-Encoding": "gzip"})
    if _estado["cambio"] and _estado["horas"]:
        pedido.add_header("If-Modified-Since", _estado["cambio"])
    try:
        with urllib.request.urlopen(pedido, timeout=ESPERA_S) as r:   # nosec B310
            crudo, cabeceras = r.read(MAXIMO_BYTES + 1), r.headers
        if len(crudo) <= MAXIMO_BYTES and cabeceras.get("Content-Encoding") == "gzip":
            crudo = gzip.GzipFile(fileobj=io.BytesIO(crudo)).read(MAXIMO_BYTES + 1)          # con tope: un archivo chico no puede inflarse sin fin
        if len(crudo) > MAXIMO_BYTES:
            raise ValueError("respuesta demasiado grande")
        _estado["horas"], _estado["cambio"] = leer_respuesta(json.loads(crudo)), cabeceras.get("Last-Modified")
    except urllib.error.HTTPError as e:
        if e.code != 304:                        # 304: el pronostico no cambio y el guardado sigue sirviendo
            raise
        cabeceras = e.headers
    try:
        falta = email.utils.parsedate_to_datetime(cabeceras.get("Expires") or "").timestamp() - time.time()
    except (TypeError, ValueError):
        falta = 0
    _estado["pedir_desde"] = time.time() + min(MAXIMO_S, max(MINIMO_S, falta))
    _estado["falla"] = ""


def ahora():
    """{nubes, lluvia, temperatura, credito} de esta hora, o {} si esta apagado o no se sabe. Nunca falla."""
    if not CLIMA_ACTIVO or not CLIMA_URL.startswith(("https://", "http://")):
        return {}
    # uno pide y los demas siguen con lo que haya: la entrada no espera a nadie
    if time.time() >= _estado["pedir_desde"] and _turno.acquire(blocking=False):
        try:
            _actualizar()
        except Exception as error:
            _estado["pedir_desde"], _estado["falla"] = time.time() + DESCANSO_S, type(error).__name__
            log.warning("Sin datos del clima (%s): la entrada usa solo la hora", type(error).__name__)
        finally:
            _turno.release()
    t = time.time()
    hora = next((h for h in reversed(_estado["horas"]) if h["desde"] <= t), None)
    if not hora or t - hora["desde"] > 5400:
        return {}
    return {"nubes": hora["nubes"], "lluvia": hora["lluvia"], "temperatura": hora["temperatura"], "credito": CREDITO}


def estado():
    """Para Sistema -> Servidor: que se esta usando."""
    if not CLIMA_ACTIVO:
        return "apagado (el cielo sale de la hora)"
    return "MET Norway" + (" (no responde ahora)" if _estado["falla"] else "")
