"""El area que atiende el Municipio: la union de las zonas (parroquias urbanas) con 300 m de tolerancia en el borde.

La misma regla vale en los tres lugares donde importa: el disparador de la base que le pone la zona a cada reporte
(mcs_zona_de), la evaluacion de calidad y el aviso que ve la persona antes de enviar. Para el aviso, la app recibe el
contorno simplificado y lo revisa en el propio celular, tambien sin internet.
Si todavia no hay zonas cargadas, vale el rectangulo de configuracion.json.
"""
import logging

from backend import cache
from backend.base import conexion
from backend.config import CONFIG

log = logging.getLogger("urbanica.area")
CLAVE = "area:contorno"
DURA_S = 600


def contorno():
    """Anillos del area, simplificados: [[[lon, lat], ...], ...]. None si no hay zonas o la base no responde."""
    guardado = cache.leer(CLAVE)
    if guardado is not None:
        return guardado["anillos"]
    try:
        with conexion(espera=3) as con:              # la app no puede quedarse esperando su configuracion
            fila = con.execute("""
                SELECT ST_AsGeoJSON(ST_Multi(ST_SimplifyPreserveTopology(ST_Buffer(ST_Union(geom)::geography, 300)::geometry, 0.0002)), 5)::json
                FROM zonas""").fetchone()[0]
    except Exception as error:                      # sin base, la app sigue con el rectangulo
        log.warning("No se pudo leer el contorno del area: %s", str(error).splitlines()[0][:120])
        cache.guardar(CLAVE, {"anillos": None}, 30)
        return None
    anillos = [anillo for poligono in fila["coordinates"] for anillo in poligono] if fila else None
    cache.guardar(CLAVE, {"anillos": anillos}, DURA_S)
    return anillos


def para_la_app():
    return {"nombre": CONFIG["zona"]["nombre"], "contorno": contorno(), "fuera": CONFIG["calidad"]["fuera_de_area"]}


def olvidar():
    cache.olvidar(CLAVE)
