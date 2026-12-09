"""Datos de prueba para ver el panel con algo adentro en un computador local. NO usar en la base del piloto.

Crea unos 260 reportes (sin fotos) de los ultimos 21 dias en la zona del piloto, con todas las categorias y gravedades,
algunos problemas confirmados por varias personas y algunos ya atendidos por el municipio.
Todos los participantes empiezan por ``p-prueba``, asi se pueden borrar sin tocar datos reales.

Uso con Docker (la carpeta scripts se monta dentro del contenedor):
    docker compose exec servidor python scripts/datos_de_prueba.py            # cargar
    docker compose exec servidor python scripts/datos_de_prueba.py --borrar   # quitar todo lo de prueba
Sin Docker: python scripts/datos_de_prueba.py (con DATABASE_URL apuntando a tu base local).
"""
import argparse
import os
import random
import sys
import uuid
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from backend import base, config, repositorio  # noqa: E402
from backend.esquemas import ReporteNuevo  # noqa: E402

PREFIJO = "p-prueba"
# focos donde se concentran los problemas (para que el mapa de calor y los grupos se vean como en una ciudad real)
FOCOS = {
    "bache": [(-3.9985, -79.2035), (-3.9945, -79.2105), (-4.0040, -79.1960)],
    "luminaria_danada": [(-3.9902, -79.1975), (-3.9820, -79.2080)],
    "basura": [(-4.0030, -79.2010), (-3.9930, -79.1930), (-3.9850, -79.2150)],
    "agua": [(-3.9965, -79.2060), (-4.0010, -79.1905)],
    "veredas": [(-3.9950, -79.2015), (-3.9870, -79.2000)],
    "transito": [(-3.9925, -79.2040)],
    "otro": [(-3.9960, -79.2000)],
}
PESOS = {"bache": 30, "luminaria_danada": 18, "basura": 22, "agua": 10, "veredas": 9, "transito": 6, "otro": 5}
TEXTOS = {
    "bache": ["Bache profundo en la mitad de la calle", "Hueco grande junto a la vereda", "Asfalto roto frente al colegio", ""],
    "luminaria_danada": ["Poste sin luz desde hace días", "Foco que parpadea toda la noche", "Toda la cuadra queda a oscuras", ""],
    "basura": ["Fundas de basura acumuladas en la esquina", "Escombros en la vereda", "Contenedor desbordado", ""],
    "agua": ["Fuga de agua potable en la calzada", "Alcantarilla sin tapa", "La calle se inunda cuando llueve"],
    "veredas": ["Vereda rota, difícil para sillas de ruedas", "Rampa bloqueada por un carro", "Baldosas levantadas"],
    "transito": ["Semáforo apagado en la intersección", "Señal de pare caída", "Paso cebra sin pintura"],
    "otro": ["Rótulo de calle caído", "Árbol con ramas a punto de caer", "Parque sin mantenimiento"],
}


def cargar(cantidad, semilla):
    azar = random.Random(semilla)
    ahora = datetime.now(timezone.utc)
    personas = [PREFIJO + "%02d" % n for n in range(1, 31)]
    creados = 0
    with base.conexion() as con:
        for _ in range(cantidad):
            categoria = azar.choices(list(PESOS), weights=list(PESOS.values()))[0]
            lat, lon = azar.choice(FOCOS[categoria]) if azar.random() < 0.7 else (azar.uniform(-4.008, -3.977), azar.uniform(-79.218, -79.187))
            lat, lon = lat + azar.gauss(0, 0.0007), lon + azar.gauss(0, 0.0007)
            fecha = ahora - timedelta(days=azar.uniform(0.05, 21), hours=azar.uniform(0, 3))
            fecha = fecha.replace(hour=azar.choice([7, 8, 9, 10, 12, 13, 15, 16, 17, 18, 19, 20]))
            if fecha > ahora:
                fecha = ahora - timedelta(minutes=azar.uniform(5, 300))
            recibido = fecha + (timedelta(seconds=azar.uniform(2, 90)) if azar.random() < 0.92 else timedelta(minutes=azar.uniform(20, 400)))
            datos = ReporteNuevo(
                id_cliente=uuid.uuid4(), participante_id=azar.choice(personas), categoria=categoria,
                descripcion=azar.choice(TEXTOS[categoria]), lat=round(lat, 6), lon=round(lon, 6),
                precision_m=round(azar.uniform(4, 28) if azar.random() > 0.1 else azar.uniform(55, 110), 1),
                fecha_dispositivo=fecha, plataforma=azar.choice(["android", "android", "ios"]), navegador="datos de prueba",
                consentimiento=True, consentimiento_version=config.CONFIG["consentimiento"]["version"],
                gravedad=azar.choices([1, 2, 3], weights=[35, 45, 20])[0], duracion_s=int(azar.lognormvariate(3.2, 0.45)),
                ajuste_m=0.0, canal=azar.choice(["web", "pwa", "pwa", "app"]), version_app="prueba")
            with con.transaction():
                _, nuevo = repositorio.guardar_reporte(con, datos, [], min(recibido, ahora), evaluar=False)
            creados += int(nuevo)
        repositorio.recalcular_calidad(con)
        # el municipio ya atendio una parte (los mas viejos, sobre todo)
        filas = con.execute("SELECT id, recibido_en FROM reportes WHERE participante_id LIKE %s AND principal_id IS NULL ORDER BY recibido_en",
                            (PREFIJO + "%",)).fetchall()
        for reporte_id, recibido in filas:
            dias = (ahora - recibido).days
            estado = azar.choices(["resuelto", "en_atencion", "no_procede", None], weights=[min(60, dias * 4), 18, 4, 40])[0]
            if estado:
                repositorio.cambiar_atencion(con, reporte_id, None, estado=estado,
                                             nota=azar.choice(["Cuadrilla asignada", "Se reparó", "Recolección programada", "No corresponde al municipio", ""]))
    print("Listo: %d reportes de prueba creados (participantes %s...)." % (creados, PREFIJO))


def borrar():
    with base.conexion() as con:
        personas = [f[0] for f in con.execute("SELECT id FROM participantes WHERE id LIKE %s", (PREFIJO + "%",)).fetchall()]
        total = 0
        for persona in personas:
            n, _ = repositorio.retirar_participante(con, persona)
            total += n
    print("Listo: se borraron %d reportes de prueba de %d participantes." % (total, len(personas)))


if __name__ == "__main__":
    opciones = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    opciones.add_argument("--borrar", action="store_true", help="quita todos los datos de prueba")
    opciones.add_argument("--cantidad", type=int, default=260)
    opciones.add_argument("--semilla", type=int, default=7)
    argumentos = opciones.parse_args()
    base.abrir_pool()
    base.pool.wait(timeout=30)
    try:
        borrar() if argumentos.borrar else cargar(argumentos.cantidad, argumentos.semilla)
    finally:
        base.cerrar_pool()
