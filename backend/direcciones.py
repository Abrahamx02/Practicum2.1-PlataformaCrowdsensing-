"""Direccion aproximada de cada reporte (calle, numero y barrio) para que el Municipio ubique el problema sin leer coordenadas.

Se usa Nominatim de OpenStreetMap: gratis, sin cuenta ni tarjeta. Sus reglas: como maximo una consulta por segundo,
identificarse con un User-Agent y guardar los resultados. Por eso:
- cada punto se redondea a 4 decimales (unos 11 m) y la respuesta se guarda en la tabla direcciones_cache;
- las consultas van de una en una, con 1,1 s entre ellas, y se hacen fuera del envio del reporte (no lo demoran);
- si Nominatim no responde, el reporte queda sin direccion y se completa despues desde Sistema.

Para un despliegue municipal con mucho uso conviene un Nominatim propio: basta con cambiar DIRECCIONES_URL.
Con DIRECCIONES=0 no se consulta nada (las pruebas automaticas lo usan asi).
"""
import json
import logging
import os
import threading
import time
import urllib.parse
import urllib.request

from backend import caminos
from backend.base import conexion

log = logging.getLogger("urbanica.direcciones")

ACTIVO = os.getenv("DIRECCIONES", "1") != "0"
URL = os.getenv("DIRECCIONES_URL", "https://nominatim.openstreetmap.org/reverse").strip()
CONTACTO = os.getenv("DIRECCIONES_CONTACTO", "").strip()     # correo del equipo o del Municipio (Nominatim lo pide)
AGENTE = "Urbanica/6.6 (plataforma de reportes urbanos de Loja; +https://github.com/Abrahamx02/Practicum2.1-PlataformaCrowdsensing-)"
ESPERA_S = 5
PAUSA_S = 1.1
LARGO_MAXIMO = 200

_turno = threading.Lock()
_ultima = [0.0]
_descansa_hasta = [0.0]


def clave(lat, lon):
    return "%.4f,%.4f" % (round(lat, 4), round(lon, 4))


def _misma_calle(a, b):
    def limpia(x):
        return " ".join(p for p in x.lower().replace(".", " ").split() if p not in ("avenida", "av", "calle", "pasaje"))
    return limpia(a) == limpia(b)


def formatear(respuesta, cerca=()):
    """De la respuesta de Nominatim a algo como «Av. Universitaria 10-25 y Colón, barrio El Sagrario»: en Loja la gente se ubica por
    esquinas. cerca: las calles de alrededor, de la mas cercana a la mas lejana; la primera distinta es la que cruza."""
    a = (respuesta or {}).get("address") or {}
    calle = next((a[k] for k in ("road", "pedestrian", "footway", "residential", "path", "square") if a.get(k)), "")
    numero = a.get("house_number", "")
    barrio = next((a[k] for k in ("neighbourhood", "quarter", "suburb", "city_district", "hamlet") if a.get(k)), "")
    lugar = next((a[k] for k in ("amenity", "building", "shop", "school", "university", "park") if a.get(k)), "")
    partes = []
    if calle:
        cruce = next((c for c in cerca if c and not _misma_calle(c, calle)), "")
        partes.append((calle + " " + numero).strip() + (" y " + cruce if cruce else ""))
    elif lugar:
        partes.append(lugar)
    if barrio and barrio not in partes[0:1]:
        partes.append(barrio if barrio.lower().startswith(("barrio", "ciudadela", "parroquia")) else "barrio " + barrio)
    texto = ", ".join(p for p in partes if p)
    return texto[:LARGO_MAXIMO] or None


def _consultar(lat, lon):
    """Una consulta a Nominatim, respetando su limite de una por segundo. Devuelve el texto o None."""
    parametros = {"format": "jsonv2", "lat": "%.6f" % lat, "lon": "%.6f" % lon, "zoom": "18", "addressdetails": "1",
                  "accept-language": "es"}
    if CONTACTO:
        parametros["email"] = CONTACTO
    pedido = urllib.request.Request(URL + "?" + urllib.parse.urlencode(parametros), headers={"User-Agent": AGENTE})
    with _turno:
        espera = _ultima[0] + PAUSA_S - time.monotonic()
        if espera > 0:
            time.sleep(espera)
        try:
            with urllib.request.urlopen(pedido, timeout=ESPERA_S) as r:   # nosec B310
                datos = json.loads(r.read(200_000).decode("utf-8"))
        finally:
            _ultima[0] = time.monotonic()
    return formatear(datos, caminos.calles_cerca(lat, lon))


def ocupado():
    """True si ya hay una consulta a Nominatim en curso (quien no puede esperar, no se pone en la fila)."""
    return _turno.locked()


def _guardada(con, k):
    """(True, texto) si el punto ya se consulto (texto puede ser "" si alli no hay calle conocida); (False, None) si no."""
    fila = con.execute("SELECT direccion FROM direcciones_cache WHERE clave = %s", (k,)).fetchone()
    return (True, fila[0] or "") if fila is not None else (False, None)


def buscar(lat, lon, consultar=True):
    """Direccion de un punto: primero la guardada; si no hay y se permite, se pide a Nominatim y se guarda.
    Devuelve el texto, "" si alli no hay calle conocida, o None si no se pudo saber ahora.
    La conexion a la base no queda tomada mientras se espera a Nominatim (el pool es chico)."""
    k = clave(lat, lon)
    with conexion() as con:
        hay, texto = _guardada(con, k)
    if hay:
        return texto
    if not (ACTIVO and consultar) or time.monotonic() < _descansa_hasta[0]:
        return None
    try:
        texto = _consultar(lat, lon) or ""
    except Exception as error:      # sin red, limite de Nominatim o respuesta rara: se reintenta mas tarde
        log.warning("Direcciones: Nominatim no respondio (%s); se pausa 5 minutos", type(error).__name__)
        _descansa_hasta[0] = time.monotonic() + 300
        return None
    with conexion() as con:
        con.execute("INSERT INTO direcciones_cache (clave, direccion) VALUES (%s, %s) ON CONFLICT (clave) DO NOTHING", (k, texto))
    return texto


def _poner(reporte_id, texto):
    with conexion() as con:
        con.execute("UPDATE reportes SET direccion = %s WHERE id = %s AND direccion IS NULL", (texto, reporte_id))


def completar_reporte(reporte_id):
    """Tarea de fondo despues de guardar un reporte: le pone la direccion si aun no tiene ("" = sin calle conocida)."""
    try:
        with conexion() as con:
            fila = con.execute("SELECT lat, lon FROM reportes WHERE id = %s AND direccion IS NULL", (reporte_id,)).fetchone()
        if fila:
            texto = buscar(fila[0], fila[1])
            if texto is not None:
                _poner(reporte_id, texto)
    except Exception:
        log.exception("Direcciones: no se pudo completar el reporte %s", reporte_id)


def pendientes(con):
    return con.execute("SELECT count(*) FROM reportes WHERE direccion IS NULL").fetchone()[0]


_completando = threading.Lock()


def completar_pendientes(limite=300):
    """Para los reportes viejos o los que llegaron cuando Nominatim no respondia. Va de uno en uno (1 por segundo).
    Si ya hay una tanda en curso, no empieza otra."""
    if not _completando.acquire(blocking=False):
        return 0
    hechos = 0
    try:
        with conexion() as con:
            filas = con.execute("SELECT id, lat, lon FROM reportes WHERE direccion IS NULL ORDER BY id DESC LIMIT %s",
                                (limite,)).fetchall()
        for reporte_id, lat, lon in filas:
            texto = buscar(lat, lon)
            if texto is None:
                break
            _poner(reporte_id, texto)
            hechos += 1
    finally:
        _completando.release()
    return hechos
