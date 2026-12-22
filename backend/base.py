"""Conexion a la base de datos (con "pool") y migraciones."""
import os
import time
import weakref

import psycopg
from psycopg_pool import ConnectionPool

from backend.config import DATABASE_URL, POOL_MAX, POOL_MIN, TIEMPO_MAXIMO_CONSULTA_MS

CARPETA_MIGRACIONES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "migraciones")

pool = None


def _preparar(con):
    """Cada conexion nueva: ninguna consulta puede pasar del tiempo maximo, y la zona horaria es UTC (las fechas salen iguales siempre)"""
    con.execute("SET statement_timeout = " + str(int(TIEMPO_MAXIMO_CONSULTA_MS)))
    con.execute("SET TIME ZONE 'UTC'")
    con.commit()


_ultimo_uso = weakref.WeakKeyDictionary()       # conexion -> cuando se devolvio al pool
REVISAR_SI_QUIETA_S = 20


def _revisar(con):
    """Antes se probaba la conexion en CADA pedido: un viaje extra a la base, que se nota cuando la base esta en otra region.
    Ahora solo se prueba si estuvo quieta un rato (ahi es cuando una red o un firewall pudo cortarla)."""
    if time.monotonic() - _ultimo_uso.get(con, 0) > REVISAR_SI_QUIETA_S:
        ConnectionPool.check_connection(con)


def _al_devolver(con):
    _ultimo_uso[con] = time.monotonic()


def abrir_pool():
    """Un pool reutiliza conexiones abiertas: abrir una conexion nueva en cada pedido es lento.
    max_idle=240: cierra las conexiones quietas antes de que una base "serverless" (Neon) se suspenda.
    keepalives: el sistema detecta solo una conexion cortada (Azure cierra las inactivas) sin esperar a que falle un pedido.
    """
    global pool
    pool = ConnectionPool(DATABASE_URL, min_size=POOL_MIN, max_size=POOL_MAX, max_idle=240, timeout=15,
                          kwargs={"keepalives": 1, "keepalives_idle": 30, "keepalives_interval": 10, "keepalives_count": 3},
                          configure=_preparar, check=_revisar, reset=_al_devolver, open=False)
    # wait=False: el servidor enciende aunque la base tarde en despertar; /salud?base=1 dira 'degradado' hasta que conecte
    pool.open(wait=False)


def cerrar_pool():
    global pool
    if pool is not None:
        pool.close()
        pool = None


def conexion(espera=None):
    """Uso:  with conexion() as con: ...   (guarda al terminar bien, deshace si hay error)"""
    return pool.connection(timeout=espera)


def aplicar_migraciones(url=None):
    """Ejecuta, en orden, los archivos .sql de backend/migraciones que todavia no se aplicaron. Cada archivo va en una
    sola transaccion: si algo falla a la mitad, la base queda como estaba.
    """
    url = url or DATABASE_URL
    aplicadas = []
    with psycopg.connect(url) as con:
        # el candado evita que dos servidores migren al mismo tiempo
        con.execute("SELECT pg_advisory_lock(727272)")
        try:
            con.execute("""CREATE TABLE IF NOT EXISTS migraciones (
                               version TEXT PRIMARY KEY,
                               aplicada_en TIMESTAMPTZ NOT NULL DEFAULT now())""")
            con.commit()
            hechas = {fila[0] for fila in con.execute("SELECT version FROM migraciones").fetchall()}
            for nombre in sorted(os.listdir(CARPETA_MIGRACIONES)):
                if not nombre.endswith(".sql") or nombre in hechas:
                    continue
                with open(os.path.join(CARPETA_MIGRACIONES, nombre), encoding="utf-8") as archivo:
                    con.execute(archivo.read())
                con.execute("INSERT INTO migraciones (version) VALUES (%s)", (nombre,))
                con.commit()
                aplicadas.append(nombre)
        finally:
            con.rollback()
            con.execute("SELECT pg_advisory_unlock(727272)")
            con.commit()
    return aplicadas
