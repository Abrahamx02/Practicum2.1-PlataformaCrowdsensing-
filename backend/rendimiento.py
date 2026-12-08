# "Medir velocidad" del panel: reemplaza al antiguo script de prueba de carga. Crea reportes de mentira dentro de una
# transaccion que se DESHACE al final (no queda ningun dato) y mide cuanto tarda el servidor, incluida la base de datos real.
import random
import statistics
import time
import uuid
from datetime import datetime, timedelta, timezone

from backend import paquete, repositorio
from backend.config import CONFIG
from backend.esquemas import ReporteNuevo

ZONA = CONFIG["zona"]
CATEGORIAS = [c["id"] for c in CONFIG["categorias"]]


def _percentil(tiempos, p):
    return tiempos[min(len(tiempos) - 1, int(len(tiempos) * p))]


def medir(con, cantidad):
    azar = random.Random()
    ahora = datetime.now(timezone.utc)
    tiempos = []
    with con.transaction(force_rollback=True):
        inicio_total = time.perf_counter()
        for i in range(cantidad):
            datos = ReporteNuevo(
                id_cliente=uuid.uuid4(), participante_id="rendimiento-" + str(i % 20), categoria=azar.choice(CATEGORIAS),
                descripcion="medicion de velocidad " + str(i), lat=azar.uniform(ZONA["lat_min"], ZONA["lat_max"]),
                lon=azar.uniform(ZONA["lon_min"], ZONA["lon_max"]), precision_m=azar.uniform(4, 60),
                fecha_dispositivo=ahora - timedelta(seconds=azar.randint(0, 3600)), plataforma=azar.choice(["ios", "android"]),
                consentimiento=True)
            antes = time.perf_counter()
            repositorio.guardar_reporte(con, datos, None)          # guarda y calcula la calidad, como un envio real
            tiempos.append((time.perf_counter() - antes) * 1000)
        total = time.perf_counter() - inicio_total
        antes = time.perf_counter()
        repositorio.estadisticas(con)
        ms_estadisticas = (time.perf_counter() - antes) * 1000
        antes = time.perf_counter()
        filas = repositorio.todos_los_reportes(con)
        paquete.a_csv(filas)
        ms_exportar = (time.perf_counter() - antes) * 1000
        total_filas = len(filas)
    tiempos.sort()
    return {"cantidad": cantidad, "segundos": round(total, 2), "reportes_por_segundo": round(cantidad / total, 1),
            "mediana_ms": round(statistics.median(tiempos)), "p95_ms": round(_percentil(tiempos, 0.95)), "maximo_ms": round(tiempos[-1]),
            "estadisticas_ms": round(ms_estadisticas), "exportar_ms": round(ms_exportar), "filas_al_exportar": total_filas}
