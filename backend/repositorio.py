"""Las consultas SQL del proyecto: reportes, filtros, mapa, calidad, estadisticas, zonas y auditoria. Las de la atencion (Bandeja,
asignaciones, cuadrillas y pedidos) estan en atencion.py. Ningun valor del usuario se pega al SQL: todo va como parametro."""
import hashlib
import hmac
import re
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from typing import Optional

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from backend import almacen, calidad
from backend.config import CONFIG, IDS_CATEGORIAS, dias_o_siempre, minutos_o_siempre
from backend.seguridad import seudonimo

ZONA_HORARIA = "America/Guayaquil"
PUNTO = "ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography"

# columnas que ve el equipo (el codigo real del participante NUNCA sale: se reemplaza por su seudonimo)
COLUMNAS_EQUIPO = ["id", "recibido_en", "fecha_dispositivo", "categoria", "descripcion", "lat", "lon", "precision_m", "plataforma",
                   "consentimiento_version", "num_fotos", "puntaje_calidad", "estado_calidad", "motivo_calidad", "revisado",
                   "dimensiones_calidad", "ubicacion_ajustada", "velocidad_ms", "zona_id", "estado_atencion", "prioridad",
                   "atencion_actualizada_en", "principal_id", "gravedad", "duracion_s", "ajuste_m", "canal", "version_app",
                   "direccion", "referencia"]
# columnas de las exportaciones (CSV); "participante" es el seudonimo
COLUMNAS_EXPORTAR = ["id", "participante", "recibido_en", "fecha_dispositivo", "fecha_loja", "categoria", "descripcion", "direccion", "referencia",
                     "lat", "lon", "precision_m",
                     "plataforma", "consentimiento", "consentimiento_version", "num_fotos", "zona", "puntaje_calidad", "estado_calidad",
                     "motivo_calidad", "revisado", "ubicacion_ajustada", "velocidad_ms", "estado_atencion", "prioridad",
                     "atencion_actualizada_en", "principal_id", "confirmaciones", "gravedad", "duracion_s", "ajuste_m", "canal",
                     "version_app"]
# personas distintas (ademas de quien lo reporto primero) que confirmaron el problema con un reporte valido
CONFIRMACIONES = ("(SELECT count(DISTINCT c.participante_id) FROM reportes c WHERE c.principal_id = r.id "
                  "AND c.participante_id <> r.participante_id AND c.estado_calidad IS DISTINCT FROM 'descartar')")
SELECT_EQUIPO = ("SELECT " + ", ".join("r." + c for c in COLUMNAS_EQUIPO) +
                 ", r.participante_id, z.nombre AS zona, " + CONFIRMACIONES + " AS confirmaciones "
                 "FROM reportes r LEFT JOIN zonas z ON z.id = r.zona_id")


def firmes():
    """Las confirmaciones que valen para decidir algo solo (subir la prioridad, dar por bueno un dudoso): de una misma conexion cuentan
    como mucho «por_red» personas y ninguna de las que llegaron en una avalancha de celulares nuevos. Sin esto, alguien con un script
    podria inventarse diez vecinos en un minuto. Lo que se muestra sigue siendo el total (CONFIRMACIONES)."""
    tope = int(CONFIANZA["por_red"])
    return ("(SELECT coalesce(sum(" + ("least(g.n, " + str(tope) + ")" if tope else "g.n") + "), 0)::int FROM (SELECT count(*) AS n FROM "
            "(SELECT DISTINCT ON (c.participante_id) c.participante_id, c.red FROM reportes c WHERE c.principal_id = r.id "
            "AND c.participante_id <> r.participante_id AND c.estado_calidad IS DISTINCT FROM 'descartar' AND NOT c.red_dudosa "
            "ORDER BY c.participante_id, c.id) q GROUP BY coalesce(q.red, q.participante_id)) g)")


POR_VECINOS = "confirmado por vecinos"
AGRUPAR = CONFIG["incidencias"]
SIN_VERSION = "v0"            # el celular no dijo que version del aviso acepto: se anota asi, sin suponer que fue la vigente
# prioridad automatica por concentracion: cuantos reportes abiertos hay cerca (ver "prioridad" en configuracion.json)
PRIORIDAD = CONFIG["prioridad"]
CONFIANZA, GENTE = CONFIG["confianza"], CONFIG["gente"]
ZONA_CONCURRIDA = CONFIG["zona_concurrida"]
ORDEN_PRIORIDAD = {"baja": 0, "media": 1, "alta": 2}
SIN_CAMBIO_MANUAL = "NOT EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = p.id AND h.usuario_id IS NOT NULL)"
# reportes abiertos y no descartados a menos de radio_m de p, en dias alrededor de su fecha (incluye al propio p)
CONCENTRACION = ("(SELECT count(*) FROM reportes o WHERE ST_DWithin(o.ubicacion, p.ubicacion, %(radio)s) "
                 "AND o.fecha_dispositivo BETWEEN p.fecha_dispositivo - make_interval(days => %(dias)s) "
                 "AND p.fecha_dispositivo + make_interval(days => %(dias)s) "
                 "AND o.estado_calidad IS DISTINCT FROM 'descartar' AND NOT o.red_dudosa AND o.estado_atencion IN ('nuevo', 'en_atencion'))")


def nivel_por_concentracion(n):
    """Prioridad que corresponde a n reportes abiertos cerca: 1-2 baja, desde media_desde media, desde alta_desde alta."""
    if n >= PRIORIDAD["alta_desde"]:
        return "alta"
    if n >= PRIORIDAD["media_desde"]:
        return "media"
    return "baja"


# ---------- plazo de cada tipo: dias que lleva esperando y dias que tiene el Municipio (los dos en dias de calendario de Loja) ----------
def _dia(columna):
    return "(" + columna + " AT TIME ZONE '" + ZONA_HORARIA + "')::date"


DIAS_ESPERA = "(" + _dia("now()") + " - " + _dia("r.recibido_en") + ")"
DIAS_HASTA_RESOLVER = "(" + _dia("r.atencion_actualizada_en") + " - " + _dia("r.recibido_en") + ")"


def sql_plazo():
    """El plazo del tipo de r, en dias. Solo lleva ids y enteros de la configuracion: nada de esto lo escribe un usuario."""
    casos = " ".join("WHEN '" + c + "' THEN " + str(int(CONFIG["plazos"][c])) for c in IDS_CATEGORIAS)
    return "(CASE r.categoria " + casos + " ELSE " + str(int(CONFIG["plazos"]["otro"])) + " END)"


def sql_vencido():
    return "(r.estado_atencion IN ('nuevo', 'en_atencion') AND " + DIAS_ESPERA + " > " + sql_plazo() + ")"


# las cuatro listas de la Bandeja. «Por confirmar»: la cuadrilla dice que termino y falta que el operador lo mire
POR_CONFIRMAR = "EXISTS (SELECT 1 FROM asignaciones a WHERE a.reporte_id = r.id AND a.estado = 'terminada')"
GRUPOS = {"por_atender": "r.estado_atencion = 'nuevo'",
          "en_camino": "(r.estado_atencion = 'en_atencion' AND NOT " + POR_CONFIRMAR + ")",
          "por_confirmar": "(r.estado_atencion = 'en_atencion' AND " + POR_CONFIRMAR + ")",
          "cerrados": "r.estado_atencion IN ('resuelto', 'no_procede')"}
SIN_TOCAR = ("(r.estado_atencion = 'nuevo' AND NOT EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = r.id AND h.usuario_id IS NOT NULL) "
             "AND " + DIAS_ESPERA + " >= %s)")


# ---------- filtros (zona, tiempo, hora del dia, categoria, estados, area del mapa, texto) ----------
@dataclass
class Filtros:
    categorias: list = field(default_factory=list)
    estado: Optional[str] = None                 # calidad: aceptar, revisar, descartar, sin_calcular
    atencion: list = field(default_factory=list)  # nuevo, en_atencion, resuelto, no_procede
    prioridad: Optional[str] = None
    zona_id: Optional[int] = None                # 0 = reportes fuera de toda zona
    desde: Optional[datetime] = None
    hasta: Optional[datetime] = None
    hora_desde: Optional[int] = None             # hora local del dia (0 a 23) en que se capturo
    hora_hasta: Optional[int] = None
    plataforma: Optional[str] = None
    con_fotos: Optional[bool] = None
    texto: Optional[str] = None
    bbox: Optional[tuple] = None                 # (oeste, sur, este, norte)
    solo_principales: bool = False               # un reporte por problema (sin las confirmaciones)
    sin_descartados: bool = False                # la bandeja del operador no muestra los datos que se descartaron
    grupo: Optional[str] = None                  # lista de la Bandeja: por_atender, en_camino, por_confirmar, cerrados
    cerrados_desde: Optional[datetime] = None    # la Bandeja: lo abierto siempre, y lo cerrado solo desde esta fecha
    aviso: Optional[str] = None                  # vencidos, por_vencer, sin_tocar


def _where(f: Filtros):
    partes, valores = [], []
    if f.categorias:
        partes.append("r.categoria = ANY(%s)")
        valores.append(list(f.categorias))
    if f.estado == "sin_calcular":
        partes.append("r.estado_calidad IS NULL")
    elif f.estado:
        partes.append("r.estado_calidad = %s")
        valores.append(f.estado)
    if f.atencion:
        partes.append("r.estado_atencion = ANY(%s)")
        valores.append(list(f.atencion))
    if f.prioridad:
        partes.append("r.prioridad = %s")
        valores.append(f.prioridad)
    if f.zona_id == 0:
        partes.append("r.zona_id IS NULL")
    elif f.zona_id:
        partes.append("r.zona_id = %s")
        valores.append(f.zona_id)
    if f.desde:
        partes.append("r.recibido_en >= %s")
        valores.append(f.desde)
    if f.hasta:
        partes.append("r.recibido_en < %s")
        valores.append(f.hasta)
    if f.hora_desde is not None or f.hora_hasta is not None:
        hora = "extract(hour FROM r.fecha_dispositivo AT TIME ZONE '" + ZONA_HORARIA + "')"
        a = 0 if f.hora_desde is None else f.hora_desde
        b = 23 if f.hora_hasta is None else f.hora_hasta
        # 20 a 5 = de noche (cruza la medianoche)
        partes.append("(" + hora + " BETWEEN %s AND %s)" if a <= b else "(" + hora + " >= %s OR " + hora + " <= %s)")
        valores += [a, b]
    if f.plataforma:
        partes.append("r.plataforma = %s")
        valores.append(f.plataforma)
    if f.con_fotos is True:
        partes.append("r.num_fotos > 0")
    elif f.con_fotos is False:
        partes.append("r.num_fotos = 0")
    if f.texto:
        t = f.texto.strip().lstrip("#")
        if t.isdigit() and len(t) < 10:
            partes.append("r.id = %s")
            valores.append(int(t))
        else:
            # los comodines del usuario se escapan: buscar "%" encuentra un % de verdad
            # 6.6: tambien por calle o referencia ("Universitaria", "frente a la escuela")
            patron = "%" + t.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%"
            partes.append("(r.descripcion ILIKE %s OR r.direccion ILIKE %s OR r.referencia ILIKE %s)")
            valores += [patron, patron, patron]
    if f.bbox:
        partes.append("r.ubicacion && ST_MakeEnvelope(%s, %s, %s, %s, 4326)::geography")
        valores += list(f.bbox)
    if f.solo_principales:
        partes.append("r.principal_id IS NULL")
    if f.sin_descartados and not f.estado:
        partes.append("r.estado_calidad IS DISTINCT FROM 'descartar'")
    if f.grupo:
        partes.append(GRUPOS[f.grupo])
    if f.cerrados_desde:
        partes.append("(r.estado_atencion IN ('nuevo', 'en_atencion') OR coalesce(r.atencion_actualizada_en, r.recibido_en) >= %s)")
        valores.append(f.cerrados_desde)
    if f.aviso == "vencidos":
        partes.append(sql_vencido())
    elif f.aviso == "por_vencer":
        # con un plazo de 2 dias, avisar 2 dias antes seria avisar siempre: como mucho, desde el dia siguiente a que llego
        partes.append("(r.estado_atencion IN ('nuevo', 'en_atencion') AND " + sql_plazo() + " - " + DIAS_ESPERA +
                      " BETWEEN 0 AND least(%s, greatest(" + sql_plazo() + " - 1, 0)))")
        valores.append(CONFIG["avisos"]["dias_antes"])
    elif f.aviso == "sin_tocar":
        partes.append(SIN_TOCAR)
        valores.append(CONFIG["avisos"]["sin_tocar_dias"])
    return (" WHERE " + " AND ".join(partes)) if partes else "", valores


def _para_equipo(fila):
    fila = dict(fila)
    fila["participante"] = seudonimo(fila.pop("participante_id"))
    return fila


# ---------- participantes ----------
def asegurar_participante(con, participante_id):
    con.execute("INSERT INTO participantes (id) VALUES (%s) ON CONFLICT (id) DO NOTHING", (participante_id,))


def _huella_token(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def es_nuevo(con, participante_id):
    return con.execute("SELECT 1 FROM participantes WHERE id = %s", (participante_id,)).fetchone() is None


def comprobar_token(con, participante_id, token, registrar=False):
    """True si la llave secreta corresponde a ese codigo. Con registrar=True (al enviar un reporte o la encuesta), un codigo
    nuevo o sin llave queda atado a la primera llave que llega; despues solo vale esa."""
    if not token:
        return False
    if registrar:       # registra y lee en una sola consulta (cada viaje a la base cuenta cuando esta en otra region)
        fila = con.execute("""INSERT INTO participantes (id, token_hash) VALUES (%s, %s)
                              ON CONFLICT (id) DO UPDATE SET token_hash = COALESCE(participantes.token_hash, EXCLUDED.token_hash)
                              RETURNING token_hash""", (participante_id, _huella_token(token))).fetchone()
    else:
        fila = con.execute("SELECT token_hash FROM participantes WHERE id = %s", (participante_id,)).fetchone()
    return bool(fila and fila[0]) and hmac.compare_digest(fila[0], _huella_token(token))


def retirar_participante(con, participante_id):
    """Borra el participante: en cascada se van sus reportes, fotos, historial y encuesta. Devuelve (reportes, claves_s3)."""
    claves = [f[0] for f in con.execute("SELECT f.clave_objeto FROM fotos f JOIN reportes r ON r.id = f.reporte_id "
                                        "WHERE r.participante_id = %s AND f.clave_objeto IS NOT NULL", (participante_id,)).fetchall()]
    # la foto de la solucion se pasa al nuevo principal si lo hay (promover_confirmacion); si no, se borra con el reporte
    claves += [f[0] for f in con.execute("SELECT s.clave_objeto FROM fotos_solucion s JOIN reportes r ON r.id = s.reporte_id "
                                         "WHERE r.participante_id = %s AND s.clave_objeto IS NOT NULL AND NOT EXISTS "
                                         "(SELECT 1 FROM reportes c WHERE c.principal_id = r.id AND c.participante_id <> %s)",
                                         (participante_id, participante_id)).fetchall()]
    n = con.execute("SELECT count(*) FROM reportes WHERE participante_id = %s", (participante_id,)).fetchone()[0]
    # sus problemas que otras personas confirmaron no desaparecen: la confirmacion mas antigua pasa a ser el principal
    for (principal_id,) in con.execute("SELECT DISTINCT r.id FROM reportes r JOIN reportes c ON c.principal_id = r.id "
                                       "WHERE r.participante_id = %s AND c.participante_id <> %s",
                                       (participante_id, participante_id)).fetchall():
        con.execute("UPDATE reportes SET principal_id = NULL WHERE principal_id = %s AND participante_id = %s", (principal_id, participante_id))
        promover_confirmacion(con, principal_id)
    con.execute("DELETE FROM participantes WHERE id = %s", (participante_id,))
    return n, claves


def listar_participantes(con, limite=2000):
    """Solo para el administrador (atender pedidos de retiro): codigo real y cuantos reportes tiene, sin el contenido."""
    return con.cursor(row_factory=dict_row).execute("""
        SELECT p.id AS codigo, p.creado_en, (p.token_hash IS NOT NULL) AS protegido,
               count(r.id) AS reportes, min(r.recibido_en) AS primer_reporte, max(r.recibido_en) AS ultimo_reporte,
               EXISTS (SELECT 1 FROM encuestas e WHERE e.participante_id = p.id) AS respondio_encuesta
        FROM participantes p LEFT JOIN reportes r ON r.participante_id = p.id
        GROUP BY p.id ORDER BY max(r.recibido_en) DESC NULLS LAST LIMIT %s""", (limite,)).fetchall()


def participacion(con, f: Filtros):
    """Para el visualizador: aporte de cada participante (con seudonimo), sin codigos reales."""
    where, valores = _where(f)
    filas = con.cursor(row_factory=dict_row).execute("""
        SELECT r.participante_id, count(*) AS reportes,
               count(*) FILTER (WHERE r.estado_calidad = 'aceptar') AS aceptados,
               count(*) FILTER (WHERE r.estado_calidad = 'revisar') AS por_revisar,
               count(*) FILTER (WHERE r.estado_calidad = 'descartar') AS descartados,
               count(*) FILTER (WHERE r.num_fotos > 0) AS con_foto, avg(r.puntaje_calidad)::float AS puntaje_medio,
               min(r.recibido_en) AS primer_reporte, max(r.recibido_en) AS ultimo_reporte
        FROM reportes r""" + where + " GROUP BY r.participante_id ORDER BY count(*) DESC LIMIT 2000", valores).fetchall()
    return [_para_equipo(x) for x in filas]


# ---------- reportes ----------
def version_del_aviso(datos):
    """La version que la persona de verdad leyo. El texto viene dentro de la app: una anterior a la que lo estreno mostro el de antes,
    aunque diga que acepto el vigente (la app vieja toma el numero de la configuracion del servidor)."""
    c, v, app = CONFIG["consentimiento"], datos.consentimiento_version, datos.version_app
    if not v:
        return SIN_VERSION
    if v == c["version"] and app and _numeros(app) < _numeros(c["desde_app"]):
        return c["anterior"]
    return v


def _numeros(version):
    return tuple(int(x) for x in re.findall(r"[0-9]+", version)[:3])


def guardar_reporte(con, datos, fotos_bytes, recibido_en=None, evaluar=True, red=None):
    """Devuelve (id, creado). Si el celular reenvia el mismo reporte (mismo id_cliente), no lo duplica.
    recibido_en solo lo usa la importacion de CSV (para conservar la fecha original); normalmente es "ahora".
    red: la huella de la conexion desde la que llego (seguridad.red_del_cliente).
    """
    # el participante se asegura en la misma sentencia que el reporte (una ida y vuelta menos a la base)
    sql = """
        WITH p AS (INSERT INTO participantes (id) VALUES (%s) ON CONFLICT (id) DO NOTHING)
        INSERT INTO reportes (id_cliente, participante_id, categoria, descripcion, referencia, lat, lon, precision_m,
                              ubicacion, fecha_dispositivo, plataforma, navegador,
                              consentimiento, consentimiento_version, recibido_en, ubicacion_ajustada, velocidad_ms,
                              gravedad, duracion_s, ajuste_m, canal, version_app, prioridad, red)
        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, """ + PUNTO + """, %s, %s, %s, %s, %s, COALESCE(%s, now()), %s, %s,
                %s, %s, %s, %s, %s, %s, %s)
        ON CONFLICT (id_cliente) DO NOTHING
        RETURNING id
    """
    valores = (datos.participante_id, datos.id_cliente, datos.participante_id, datos.categoria, datos.descripcion, getattr(datos, "referencia", "") or None,
               datos.lat, datos.lon, datos.precision_m, datos.lon, datos.lat, datos.fecha_dispositivo, datos.plataforma,
               datos.navegador, datos.consentimiento, version_del_aviso(datos), recibido_en,
               datos.ubicacion_ajustada, datos.velocidad_ms, datos.gravedad, datos.duracion_s, datos.ajuste_m, datos.canal,
               datos.version_app, "baja", red)      # la prioridad la sube despues la concentracion de reportes (_priorizar_por_zona)
    fila = con.execute(sql, valores).fetchone()
    if fila is None:
        existente = con.execute("SELECT id FROM reportes WHERE id_cliente = %s", (datos.id_cliente,)).fetchone()
        return existente[0], False
    nuevo_id = fila[0]
    for orden, foto in enumerate(fotos_bytes or [], start=1):
        almacen.guardar(con, nuevo_id, orden, foto)
    if red:
        _mirar_avalancha(con, red, nuevo_id)
    if evaluar:
        evaluar_reporte(con, nuevo_id, nuevo=True)
    return nuevo_id, True


def _mirar_avalancha(con, red, reporte_id):
    """Muchos celulares que nunca habian reportado, en poco rato y desde la misma conexion: puede ser una feria con un solo Wi-Fi o alguien
    inventando vecinos. No se rechaza nada: esos reportes, tambien los que ya habian entrado, esperan a que una persona los mire."""
    maximo = CONFIANZA["nuevos_por_red"]
    if not maximo:
        return
    nuevos = [f[0] for f in con.execute("SELECT DISTINCT p.id FROM reportes r JOIN participantes p ON p.id = r.participante_id WHERE r.red = %s "
                                        "AND p.creado_en > now() - make_interval(mins => %s)", (red, CONFIANZA["nuevos_minutos"])).fetchall()]
    if len(nuevos) <= maximo:
        return
    con.execute("UPDATE reportes SET red_dudosa = true WHERE red = %s AND participante_id = ANY(%s) AND NOT red_dudosa AND NOT revisado", (red, nuevos))
    con.execute("UPDATE reportes SET estado_calidad = 'revisar', motivo_calidad = concat_ws(', ', nullif(motivo_calidad, ''), %s::text) "
                "WHERE red = %s AND participante_id = ANY(%s) AND id <> %s AND estado_calidad = 'aceptar' AND NOT revisado",
                (calidad.AVALANCHA, red, nuevos, reporte_id))


def olvidar_redes(con):
    """La huella de la conexion solo sirve los primeros dias: despues se borra."""
    return con.execute("UPDATE reportes SET red = NULL WHERE red IS NOT NULL AND recibido_en < now() - make_interval(days => %s)",
                       (CONFIANZA["red_dias"],)).rowcount


def contar_reportes(con, f: Filtros):
    where, valores = _where(f)
    return con.execute("SELECT count(*) FROM reportes r" + where, valores).fetchone()[0]


def listar_reportes(con, f: Filtros, antes_de_id=None, limite=50):
    """Mas nuevos primero, por paginas (antes_de_id = el ultimo id de la pagina anterior)."""
    where, valores = _where(f)
    if antes_de_id:
        where += (" AND " if where else " WHERE ") + "r.id < %s"
        valores.append(antes_de_id)
    filas = con.cursor(row_factory=dict_row).execute(SELECT_EQUIPO + where + " ORDER BY r.id DESC LIMIT %s",
                                                     valores + [limite + 1]).fetchall()
    siguiente = None
    if len(filas) > limite:
        filas = filas[:limite]
        siguiente = filas[-1]["id"]
    return [_para_equipo(x) for x in filas], siguiente


def obtener_reporte(con, reporte_id):
    fila = con.cursor(row_factory=dict_row).execute(SELECT_EQUIPO + " WHERE r.id = %s", (reporte_id,)).fetchone()
    if fila is None:
        return None
    fila = _para_equipo(fila)
    fila["fotos"] = con.cursor(row_factory=dict_row).execute(
        "SELECT id, orden, bytes FROM fotos WHERE reporte_id = %s ORDER BY orden", (reporte_id,)).fetchall()
    fila["foto_solucion"] = con.execute("SELECT 1 FROM fotos_solucion WHERE reporte_id = coalesce(%s, %s)",
                                        (fila.get("principal_id"), reporte_id)).fetchone() is not None
    # los reportes que se sumaron a este problema (confirmaciones de otras personas o repetidos)
    fila["grupo"] = con.cursor(row_factory=dict_row).execute(
        "SELECT c.id, c.recibido_en, c.estado_calidad, (c.participante_id = p.participante_id) AS misma_persona "
        "FROM reportes c JOIN reportes p ON p.id = c.principal_id WHERE c.principal_id = %s ORDER BY c.fecha_dispositivo, c.id LIMIT 200",
        (reporte_id,)).fetchall()
    fila["concentracion"] = concentracion(con, reporte_id)
    fila["concentracion_radio_m"] = PRIORIDAD["radio_m"]
    return fila


def buscar_cercanos(con, lat, lon, radio_m, categoria=None, minutos=None):
    """PostGIS: ST_DWithin busca por distancia en metros usando el indice espacial."""
    sql = """
        WITH p AS (SELECT """ + PUNTO + """ AS g)
        SELECT r.id, r.categoria, r.lat, r.lon, r.recibido_en, r.estado_atencion, ST_Distance(r.ubicacion, p.g) AS distancia_m
        FROM reportes r, p
        WHERE ST_DWithin(r.ubicacion, p.g, %s)
    """
    valores = [lon, lat, radio_m]
    if categoria:
        sql += " AND r.categoria = %s"
        valores.append(categoria)
    if minutos:
        sql += " AND r.recibido_en >= now() - make_interval(mins => %s)"
        valores.append(minutos)
    sql += " ORDER BY distancia_m LIMIT 50"
    return con.cursor(row_factory=dict_row).execute(sql, valores).fetchall()


def problemas_abiertos_cerca(con, lat, lon, categoria):
    """Para avisar ANTES de enviar: problemas abiertos del mismo tipo a los que este reporte se sumaria."""
    return con.cursor(row_factory=dict_row).execute("""
        WITH p AS (SELECT """ + PUNTO + """ AS g)
        SELECT r.id, r.participante_id, ST_Distance(r.ubicacion, p.g) AS distancia_m, """ + CONFIRMACIONES + """ AS confirmaciones
        FROM reportes r, p
        WHERE r.principal_id IS NULL AND r.categoria = %s AND r.estado_atencion IN ('nuevo', 'en_atencion')
          AND r.estado_calidad IS DISTINCT FROM 'descartar' AND r.fecha_dispositivo >= now() - make_interval(days => %s)
          AND ST_DWithin(r.ubicacion, p.g, %s)
        ORDER BY distancia_m LIMIT 5""", (lon, lat, categoria, dias_o_siempre(AGRUPAR["agrupar_dias"]), AGRUPAR["agrupar_distancia_m"])).fetchall()


def ya_lo_reporto(con, participante_id, lat, lon, categoria):
    """El ultimo reporte de esta misma persona sobre ese problema, si el sistema lo contaria como repetido (mismo tipo, cerca
    y todavia abierto). Sirve para avisarle antes de enviar y llevarla al que ya mando."""
    return con.cursor(row_factory=dict_row).execute("""
        SELECT r.id, r.fecha_dispositivo, r.principal_id FROM reportes r
        WHERE r.participante_id = %s AND r.categoria = %s AND r.estado_atencion IN ('nuevo', 'en_atencion')
          AND (r.estado_calidad IS DISTINCT FROM 'descartar' OR r.motivo_calidad LIKE 'duplicado%%')
          AND r.fecha_dispositivo >= now() - make_interval(days => %s) AND ST_DWithin(r.ubicacion, """ + PUNTO + """, %s)
        ORDER BY (r.motivo_calidad LIKE 'duplicado%%' OR r.motivo_calidad LIKE 'repite%%'), r.fecha_dispositivo DESC LIMIT 1""",
        (participante_id, categoria, dias_o_siempre(AGRUPAR["agrupar_dias"]), lon, lat, AGRUPAR["agrupar_distancia_m"])).fetchone()


def como_quedo(con, reporte_id):
    """Que paso con un reporte recien enviado, para decirselo a la persona: si es nuevo, si se sumo al problema de otra
    persona, si repite uno suyo o si quedo fuera del area. No devuelve nada de las otras personas, solo cuantas son."""
    f = con.cursor(row_factory=dict_row).execute("""
        SELECT r.id, r.motivo_calidad, r.principal_id, r.estado_atencion, p.participante_id = r.participante_id AS propio,
               (SELECT count(DISTINCT o.participante_id) FROM reportes o WHERE coalesce(o.principal_id, o.id) = coalesce(r.principal_id, r.id)
                 AND o.estado_calidad IS DISTINCT FROM 'descartar')::int AS personas
        FROM reportes r LEFT JOIN reportes p ON p.id = r.principal_id WHERE r.id = %s""", (reporte_id,)).fetchone()
    motivos = (f["motivo_calidad"] or "").split(", ")
    fuera = "fuera de la zona" in motivos
    if "duplicado" in motivos or "repite un reporte propio" in motivos:
        resultado = "repetido"
    elif "confirma otro reporte" in motivos and not fuera:
        resultado = "apoyo"
    else:
        resultado = "fuera_de_area" if fuera else "nuevo"
    return {"resultado": resultado, "problema": f["principal_id"], "problema_propio": bool(f["propio"]), "personas": f["personas"],
            "atencion": f["estado_atencion"]}


def reportes_en_zona(con, lat, lon):
    """Para el aviso «ya hay muchos reportes en esta zona»: cuantas personas distintas reportaron (cualquier tipo, sin
    contar descartados) a menos de radio_m en los ultimos minutos."""
    z = ZONA_CONCURRIDA
    fila = con.execute("SELECT count(DISTINCT r.participante_id), count(*) FROM reportes r WHERE ST_DWithin(r.ubicacion, " + PUNTO + ", %s) "
                       "AND r.fecha_dispositivo >= now() - make_interval(mins => %s) AND r.estado_calidad IS DISTINCT FROM 'descartar'",
                       (lon, lat, z["radio_m"], minutos_o_siempre(z["minutos"]))).fetchone()
    return {"personas": fila[0], "reportes": fila[1], "minimo": z["minimo"], "radio_m": z["radio_m"], "minutos": z["minutos"],
            "concurrida": fila[0] >= z["minimo"]}


def iterar_para_exportar(con, f: Filtros):
    """Recorre los reportes de a 2000 con un cursor del servidor (no carga todo en memoria). Codigos como seudonimos."""
    where, valores = _where(f)
    with con.cursor(name="exportar", row_factory=dict_row) as cur:
        cur.itersize = 2000
        cur.execute("SELECT r.*, z.nombre AS zona, " + CONFIRMACIONES + " AS confirmaciones FROM reportes r "
                    "LEFT JOIN zonas z ON z.id = r.zona_id" + where + " ORDER BY r.id", valores)
        for fila in cur:
            fila = dict(fila)
            fila["participante"] = seudonimo(fila.pop("participante_id"))
            for quitar in ("ubicacion", "id_cliente"):
                fila.pop(quitar, None)
            yield fila


# ---------- mapa: puntos o grupos segun cuantos haya en pantalla ----------
def mapa(con, f: Filtros, zoom, maximo_puntos=2500):
    total = contar_reportes(con, f)
    where, valores = _where(f)
    if total <= maximo_puntos:
        filas = con.cursor(row_factory=dict_row).execute(
            "SELECT r.id, r.lat, r.lon, r.categoria, r.estado_calidad, r.estado_atencion, r.prioridad, r.puntaje_calidad, r.principal_id, "
            + sql_vencido() + " AS vencido, (r.estado_atencion = 'en_atencion' AND " + POR_CONFIRMAR + ") AS por_confirmar "
            "FROM reportes r" + where + " ORDER BY r.id DESC LIMIT %s", valores + [maximo_puntos]).fetchall()
        return {"tipo": "puntos", "total": total, "puntos": filas}
    # demasiados: se agrupan en celdas de unos 60 pixeles de pantalla (como hacen los mapas grandes)
    celda = 360 / (2 ** max(1, min(20, int(zoom)))) / 4
    filas = con.cursor(row_factory=dict_row).execute(
        "SELECT avg(r.lat)::float AS lat, avg(r.lon)::float AS lon, count(*) AS n, "
        "count(*) FILTER (WHERE r.estado_calidad = 'aceptar') AS aceptar, count(*) FILTER (WHERE r.estado_calidad = 'revisar') AS revisar, "
        "count(*) FILTER (WHERE r.estado_calidad = 'descartar') AS descartar "
        "FROM reportes r" + where + " GROUP BY floor(r.lon / %s), floor(r.lat / %s) LIMIT 5000", valores + [celda, celda]).fetchall()
    return {"tipo": "grupos", "total": total, "grupos": filas}


# ---------- mapa publico de transparencia (sin cuenta) ----------
# Solo problemas (un punto por problema, sin las confirmaciones) que el sistema o el equipo aceptaron. La ubicacion va
# redondeada a una cuadricula de redondeo_m metros y la fecha sin hora: se ve donde hay problemas y como avanza su
# atencion, pero no se puede saber donde estaba una persona a cierta hora. Nada de descripciones, fotos ni participantes.
MAPA_PUBLICO = CONFIG["mapa_publico"]
_PUBLICO_BASE = ("FROM reportes r WHERE r.principal_id IS NULL AND r.estado_calidad = 'aceptar' "
                 "AND r.recibido_en >= now() - make_interval(days => %(dias)s) AND (%(categoria)s::text IS NULL OR r.categoria = %(categoria)s)")


def _paso_grados():
    return MAPA_PUBLICO["redondeo_m"] / 111320.0


def mapa_publico(con, bbox, zoom, dias, categoria=None):
    paso = _paso_grados()
    p = {"dias": dias_o_siempre(dias), "categoria": categoria, "paso": paso, "o": bbox[0], "s": bbox[1], "e": bbox[2], "n": bbox[3]}
    en_caja = " AND r.lon BETWEEN %(o)s AND %(e)s AND r.lat BETWEEN %(s)s AND %(n)s"
    cur = con.cursor(row_factory=dict_row)
    total = cur.execute("SELECT count(*) AS n " + _PUBLICO_BASE + en_caja, p).fetchone()["n"]
    if total <= MAPA_PUBLICO["maximo_puntos"]:
        puntos = cur.execute(
            "SELECT r.id, r.categoria, r.estado_atencion, round((round(r.lat / %(paso)s) * %(paso)s)::numeric, 6)::float AS lat, "
            "round((round(r.lon / %(paso)s) * %(paso)s)::numeric, 6)::float AS lon, (r.fecha_dispositivo AT TIME ZONE '" + ZONA_HORARIA + "')::date AS fecha, "
            "1 + (SELECT count(DISTINCT c.participante_id) FROM reportes c WHERE c.principal_id = r.id AND c.participante_id <> r.participante_id "
            "     AND c.estado_calidad IS DISTINCT FROM 'descartar') AS personas, "
            "CASE WHEN r.estado_atencion = 'resuelto' THEN round(extract(epoch FROM (r.atencion_actualizada_en - r.recibido_en)) / 86400.0, 1)::float END AS dias_para_resolver "
            + _PUBLICO_BASE + en_caja + " ORDER BY r.id DESC LIMIT %(lim)s", {**p, "lim": MAPA_PUBLICO["maximo_puntos"]}).fetchall()
        return {"tipo": "puntos", "total": total, "puntos": puntos}
    celda = 360 / (2 ** max(1, min(20, int(zoom)))) / 4
    grupos = cur.execute("SELECT avg(r.lat)::float AS lat, avg(r.lon)::float AS lon, count(*) AS n, "
                         "count(*) FILTER (WHERE r.estado_atencion = 'resuelto') AS resueltos " + _PUBLICO_BASE + en_caja +
                         " GROUP BY floor(r.lon / %(celda)s), floor(r.lat / %(celda)s) LIMIT 5000", {**p, "celda": celda}).fetchall()
    return {"tipo": "grupos", "total": total, "grupos": grupos}


def resumen_publico(con, dias, categoria=None):
    p = {"dias": dias_o_siempre(dias), "categoria": categoria}
    cur = con.cursor(row_factory=dict_row)
    g = cur.execute(
        "SELECT count(*) AS problemas, count(*) FILTER (WHERE r.estado_atencion = 'nuevo') AS nuevos, "
        "count(*) FILTER (WHERE r.estado_atencion = 'en_atencion') AS en_atencion, count(*) FILTER (WHERE r.estado_atencion = 'resuelto') AS resueltos, "
        "count(*) FILTER (WHERE r.estado_atencion = 'no_procede') AS no_procede, "
        "percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (r.atencion_actualizada_en - r.recibido_en)) / 86400.0) "
        "  FILTER (WHERE r.estado_atencion = 'resuelto') AS mediana_dias_resolver, max(r.atencion_actualizada_en) AS ultima_actualizacion "
        + _PUBLICO_BASE, p).fetchone()
    por = cur.execute("SELECT r.categoria, count(*) AS total, count(*) FILTER (WHERE r.estado_atencion = 'resuelto') AS resueltos "
                      + _PUBLICO_BASE + " GROUP BY 1 ORDER BY 2 DESC", p).fetchall()
    g["mediana_dias_resolver"] = round(g["mediana_dias_resolver"], 1) if g["mediana_dias_resolver"] is not None else None
    g["por_categoria"] = por
    g["dias"] = dias
    g["redondeo_m"] = MAPA_PUBLICO["redondeo_m"]
    return g


# ---------- estadisticas (tablero del visualizador) ----------
def estadisticas(con, f: Filtros):
    where, valores = _where(f)
    cur = con.cursor(row_factory=dict_row)
    base = "FROM reportes r" + where
    general = cur.execute("SELECT count(*) AS reportes, count(DISTINCT r.participante_id) AS participantes, "
                          "min(r.recibido_en) AS primer_reporte, max(r.recibido_en) AS ultimo_reporte, "
                          "avg(r.precision_m)::float AS precision_media_m, avg(r.puntaje_calidad)::float AS puntaje_medio, "
                          "count(*) FILTER (WHERE r.num_fotos > 0) AS con_foto, coalesce(sum(r.num_fotos), 0) AS fotos, "
                          "count(*) FILTER (WHERE r.revisado) AS revisados_a_mano, "
                          "count(*) FILTER (WHERE r.principal_id IS NULL) AS problemas, "
                          "count(*) FILTER (WHERE r.principal_id IS NOT NULL) AS agrupados " + base, valores).fetchone()

    def agrupar(expresion):
        filas = cur.execute("SELECT coalesce((" + expresion + ")::text, 'sin_dato') AS clave, count(*) AS total " + base +
                            " GROUP BY 1 ORDER BY 2 DESC", valores).fetchall()
        return {x["clave"]: x["total"] for x in filas}

    local = "r.fecha_dispositivo AT TIME ZONE '" + ZONA_HORARIA + "'"
    general["por_categoria"] = agrupar("r.categoria")
    general["por_plataforma"] = agrupar("r.plataforma")
    general["por_estado"] = agrupar("coalesce(r.estado_calidad, 'sin_calcular')")
    general["por_atencion"] = agrupar("r.estado_atencion")
    general["por_zona"] = agrupar("r.zona_id")
    general["por_hora"] = agrupar("extract(hour FROM " + local + ")::int")
    general["por_dia_semana"] = agrupar("extract(isodow FROM " + local + ")::int")
    general["por_canal"] = agrupar("r.canal")
    general["duracion_mediana_s"] = cur.execute("SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY r.duracion_s)::float AS m " + base +
                                                (" AND " if where else " WHERE ") + "r.duracion_s IS NOT NULL", valores).fetchone()["m"]
    filas = cur.execute("SELECT to_char(r.recibido_en AT TIME ZONE '" + ZONA_HORARIA + "', 'YYYY-MM-DD') AS dia, count(*) AS total " +
                        base + " GROUP BY 1 ORDER BY 1", valores).fetchall()
    general["por_dia"] = {x["dia"]: x["total"] for x in filas}
    medias = ", ".join("avg((r.dimensiones_calidad->>'" + d + "')::float) AS " + d for d in calidad.DIMENSIONES)
    fila = cur.execute("SELECT " + medias + " " + base + (" AND " if where else " WHERE ") + "r.dimensiones_calidad IS NOT NULL",
                       valores).fetchone()
    general["dimensiones"] = {d: (round(fila[d], 3) if fila[d] is not None else None) for d in calidad.DIMENSIONES}
    motivos = cur.execute("SELECT m AS motivo, count(*) AS total FROM reportes r CROSS JOIN LATERAL "
                          "unnest(string_to_array(r.motivo_calidad, ', ')) AS m" + where + (" AND " if where else " WHERE ") +
                          "r.motivo_calidad <> '' GROUP BY m ORDER BY total DESC", valores).fetchall()
    general["motivos"] = {x["motivo"]: x["total"] for x in motivos}
    # metas de atencion: cuentan problemas (no confirmaciones ni descartados) y se comparan con el plazo que fija el Municipio
    general["atencion"] = cur.execute(
        "SELECT count(*) AS problemas, count(*) FILTER (WHERE r.estado_atencion = 'resuelto') AS resueltos, "
        "count(*) FILTER (WHERE r.estado_atencion = 'no_procede') AS no_procede, "
        "count(*) FILTER (WHERE r.estado_atencion = 'resuelto' AND " + DIAS_HASTA_RESOLVER + " <= " + sql_plazo() + ") AS en_plazo, "
        "count(*) FILTER (WHERE " + sql_vencido() + ") AS atrasados "
        + base + (" AND " if where else " WHERE ") + "r.principal_id IS NULL AND r.estado_calidad IS DISTINCT FROM 'descartar'",
        valores).fetchone()
    general["horas_hasta_resolver"] = cur.execute(
        "SELECT avg(extract(epoch FROM r.atencion_actualizada_en - r.recibido_en) / 3600)::float AS h " + base +
        (" AND " if where else " WHERE ") + "r.estado_atencion = 'resuelto' AND r.atencion_actualizada_en IS NOT NULL "
        "AND r.principal_id IS NULL AND r.estado_calidad IS DISTINCT FROM 'descartar'", valores).fetchone()["h"]      # igual que el informe
    general.update(_cruces(cur, f, base + (" AND " if where else " WHERE "), valores, local))
    return general


ESTADOS_ATENCION = ("nuevo", "en_atencion", "resuelto", "no_procede")


def _cruces(cur, f, base, valores, local):
    """Lo que ayuda a decidir (6.8): como va la atencion de cada tipo y de cada parroquia, que tan viejos son los problemas
    abiertos, en que dias y horas se reporta, cuanto se recibe y cuanto se resuelve, y como estaba el periodo anterior."""
    problemas = base + "r.principal_id IS NULL AND r.estado_calidad IS DISTINCT FROM 'descartar'"
    cuentas = ", ".join("count(*) FILTER (WHERE r.estado_atencion = '" + e + "') AS " + e for e in ESTADOS_ATENCION)
    abiertos = "r.estado_atencion IN ('nuevo', 'en_atencion')"
    atrasados = "count(*) FILTER (WHERE " + sql_vencido() + ") AS atrasados "
    datos = {}
    for nombre, columna in (("atencion_por_categoria", "r.categoria"), ("atencion_por_zona", "r.zona_id")):
        datos[nombre] = cur.execute("SELECT " + columna + " AS clave, count(*) AS total, " + cuentas + ", " + atrasados + problemas +
                                    " GROUP BY 1 ORDER BY 2 DESC", valores).fetchall()
    edad = "extract(epoch FROM now() - r.recibido_en) / 86400"
    datos["edad_abiertos"] = cur.execute(
        "SELECT count(*) FILTER (WHERE " + edad + " < 3) AS hasta_3, count(*) FILTER (WHERE " + edad + " >= 3 AND " + edad + " < 7) AS hasta_7, "
        "count(*) FILTER (WHERE " + edad + " >= 7 AND " + edad + " < 30) AS hasta_30, count(*) FILTER (WHERE " + edad + " >= 30) AS mas_de_30 "
        + problemas + " AND " + abiertos, valores).fetchone()
    datos["por_dia_y_hora"] = [[x["dia"], x["hora"], x["n"]] for x in cur.execute(
        "SELECT extract(isodow FROM " + local + ")::int AS dia, extract(hour FROM " + local + ")::int AS hora, count(*) AS n " +
        base + "true GROUP BY 1, 2", valores).fetchall()]
    datos["resueltos_por_dia"] = {x["dia"]: x["n"] for x in cur.execute(
        "SELECT to_char(r.atencion_actualizada_en AT TIME ZONE '" + ZONA_HORARIA + "', 'YYYY-MM-DD') AS dia, count(*) AS n " +
        problemas + " AND r.estado_atencion = 'resuelto' AND r.atencion_actualizada_en IS NOT NULL GROUP BY 1 ORDER BY 1", valores).fetchall()}
    datos["anterior"] = None
    if f.desde:
        hasta = f.hasta or datetime.now(timezone.utc)
        where, antes = _where(replace(f, desde=f.desde - (hasta - f.desde), hasta=f.desde))
        datos["anterior"] = cur.execute("SELECT count(*) AS reportes, count(*) FILTER (WHERE r.principal_id IS NULL AND r.estado_calidad IS DISTINCT FROM "
                                        "'descartar') AS problemas FROM reportes r" + where, antes).fetchone()
    return datos


# ---------- calidad (se calcula en el servidor) ----------
CAMPOS_EVALUAR = ("id, participante_id, red_dudosa, categoria, lat, lon, precision_m, fecha_dispositivo, recibido_en, descripcion, num_fotos, "
                  "ubicacion_ajustada, velocidad_ms, revisado, estado_calidad, principal_id, estado_atencion, prioridad, atencion_actualizada_en, "
                  "gravedad, "
                  # dentro del area atendida: en una parroquia o a menos de 300 m (sin zonas cargadas decide el rectangulo)
                  "CASE WHEN EXISTS (SELECT 1 FROM zonas) THEN zona_id IS NOT NULL END AS en_zona")


def _fila_para_evaluar(fila):
    datos = dict(fila)
    datos["tiene_foto"] = (fila["num_fotos"] or 0) > 0
    return datos


def _guardar_evaluacion(cur, reporte_id, evaluacion):
    cur.execute("""UPDATE reportes SET puntaje_calidad = %s, estado_calidad = %s, motivo_calidad = %s,
                   dimensiones_calidad = %s WHERE id = %s""",
                (evaluacion["puntaje"], evaluacion["estado"], evaluacion["motivo"], Jsonb(evaluacion["dimensiones"]), reporte_id))


# Un problema esta "abierto" para sumarle reportes si el municipio no lo cerro, o si lo cerro despues de que se vio este
ABIERTO_PARA_N = "(o.estado_atencion IN ('nuevo', 'en_atencion') OR o.atencion_actualizada_en > n.fecha_dispositivo)"


def buscar_principal(cur, reporte_id):
    """El problema abierto mas cercano del mismo tipo al que este reporte se suma, o None. Solo reportes principales que
    no esten descartados, a menos de agrupar_distancia_m y con fechas a menos de agrupar_dias."""
    return cur.execute("""
        SELECT o.id, o.participante_id, o.estado_atencion, o.prioridad, o.atencion_actualizada_en FROM reportes o, reportes n
        WHERE n.id = %s AND o.id <> n.id AND o.principal_id IS NULL AND o.categoria = n.categoria
          AND o.estado_calidad IS DISTINCT FROM 'descartar'
          AND o.fecha_dispositivo BETWEEN n.fecha_dispositivo - make_interval(days => %s) AND n.fecha_dispositivo + make_interval(days => %s)
          AND """ + ABIERTO_PARA_N + """
          AND ST_DWithin(o.ubicacion, n.ubicacion, %s)
        ORDER BY ST_Distance(o.ubicacion, n.ubicacion), o.fecha_dispositivo, o.id LIMIT 1""",
        (reporte_id, dias_o_siempre(AGRUPAR["agrupar_dias"]), dias_o_siempre(AGRUPAR["agrupar_dias"]), AGRUPAR["agrupar_distancia_m"])).fetchone()


def _tiene_confirmaciones(cur, reporte_id):
    return cur.execute("SELECT 1 FROM reportes WHERE principal_id = %s LIMIT 1", (reporte_id,)).fetchone() is not None


def _sumar_al_principal(cur, reporte_id, principal):
    """El reporte toma el estado de atencion del problema: si ya lo estan atendiendo, la persona lo ve en "Mis reportes"."""
    cur.execute("UPDATE reportes SET principal_id = %s, estado_atencion = %s, prioridad = %s, atencion_actualizada_en = %s "
                "WHERE id = %s", (principal["id"], principal["estado_atencion"], principal["prioridad"],
                                  principal["atencion_actualizada_en"], reporte_id))


def _subir_prioridad_si_corresponde(cur, principal_id):
    """Sube a prioridad alta un problema abierto (y todo su grupo) cuando lo confirman varias personas.
    Deja una linea en el historial firmada por el sistema."""
    minimo = AGRUPAR.get("prioridad_alta_desde_confirmaciones") or 0
    if not minimo:
        return
    fila = cur.execute("SELECT r.prioridad, r.estado_atencion, " + firmes() + " AS n FROM reportes r WHERE r.id = %s",
                       (principal_id,)).fetchone()
    if fila and fila["n"] >= minimo and fila["prioridad"] != "alta" and fila["estado_atencion"] in ("nuevo", "en_atencion"):
        _poner_prioridad(cur, principal_id, fila["estado_atencion"], "alta",
                         "Automático: " + str(fila["n"]) + " personas más confirmaron el problema")


def _aceptar_por_vecinos(cur, principal_id=None):
    """Un problema dudoso que confirman varios vecinos distintos se acepta solo (Confianza en Ajustes; 0 = nunca). No toca lo que
    el equipo ya decidio a mano ni lo que se descarto."""
    if not CONFIANZA["vecinos_aceptan"]:
        return 0
    return cur.execute("UPDATE reportes r SET estado_calidad = 'aceptar', motivo_calidad = concat_ws(', ', nullif(r.motivo_calidad, ''), '" + POR_VECINOS + "') "
                       "WHERE r.principal_id IS NULL AND r.estado_calidad = 'revisar' AND NOT r.revisado AND NOT r.red_dudosa AND " + firmes() + " >= %s"
                       + (" AND r.id = %s" if principal_id else ""),
                       (CONFIANZA["vecinos_aceptan"],) + ((principal_id,) if principal_id else ())).rowcount


def _poner_prioridad(cur, principal_id, estado_atencion, prioridad, nota):
    cur.execute("UPDATE reportes SET prioridad = %s WHERE id = %s OR principal_id = %s", (prioridad, principal_id, principal_id))
    cur.execute("INSERT INTO historial_atencion (reporte_id, usuario_id, estado_anterior, estado_nuevo, prioridad, nota) "
                "VALUES (%s, NULL, %s, %s, %s, %s)", (principal_id, estado_atencion, estado_atencion, prioridad, nota))


def _priorizar_por_zona(cur, reporte_id=None):
    """Prioridad por concentracion: un problema abierto sube de prioridad cuando a su alrededor (radio_m, dias) se juntan
    varios reportes abiertos, sean del mismo tipo o de otros. Solo sube, nunca baja sola, y respeta la prioridad que haya
    puesto una persona del municipio. Con reporte_id revisa los problemas cercanos a ese reporte; sin el, todos."""
    parametros = {"radio": PRIORIDAD["radio_m"], "dias": dias_o_siempre(PRIORIDAD["dias"]), "id": reporte_id}
    cerca = ("AND ST_DWithin(p.ubicacion, (SELECT ubicacion FROM reportes WHERE id = %(id)s), %(radio)s) " if reporte_id else "")
    filas = cur.execute(
        "SELECT p.id, p.prioridad, p.estado_atencion, " + CONCENTRACION + " AS n FROM reportes p "
        "WHERE p.principal_id IS NULL AND p.estado_atencion IN ('nuevo', 'en_atencion') "
        "AND p.estado_calidad IS DISTINCT FROM 'descartar' AND " + SIN_CAMBIO_MANUAL + " " + cerca, parametros).fetchall()
    subidos = 0
    for f in filas:
        fila = f if isinstance(f, dict) else dict(zip(("id", "prioridad", "estado_atencion", "n"), f))
        nuevo = nivel_por_concentracion(fila["n"])
        if ORDEN_PRIORIDAD[nuevo] > ORDEN_PRIORIDAD[fila["prioridad"]]:
            _poner_prioridad(cur, fila["id"], fila["estado_atencion"], nuevo,
                             "Automático: " + str(fila["n"]) + " reportes abiertos a menos de " + str(PRIORIDAD["radio_m"]) +
                             " m" + (" en " + str(PRIORIDAD["dias"]) + " días" if PRIORIDAD["dias"] else ""))
            subidos += 1
    return subidos


def _rafaga_en_zona(cur, reporte_id):
    """Despliegue: si en pocos minutos muchas personas distintas reportan en el mismo punto, suele ser algo urgente. Los
    problemas abiertos de ese punto suben a alta (salvo los que ya decidio una persona del municipio)."""
    z = ZONA_CONCURRIDA
    if not z.get("subir_a_alta"):
        return 0
    parametros = {"id": reporte_id, "radio": z["radio_m"], "minutos": minutos_o_siempre(z["minutos"])}
    tope = int(CONFIANZA["por_red"])            # aqui tambien: de una misma conexion cuentan pocas personas
    n = cur.execute("SELECT coalesce(sum(" + ("least(g.n, " + str(tope) + ")" if tope else "g.n") + "), 0)::int FROM (SELECT count(*) AS n FROM ("
                    "SELECT DISTINCT ON (o.participante_id) o.participante_id, o.red FROM reportes o, reportes p WHERE p.id = %(id)s "
                    "AND ST_DWithin(o.ubicacion, p.ubicacion, %(radio)s) AND o.estado_calidad IS DISTINCT FROM 'descartar' AND NOT o.red_dudosa "
                    "AND o.fecha_dispositivo BETWEEN p.fecha_dispositivo - make_interval(mins => %(minutos)s) AND p.fecha_dispositivo "
                    "ORDER BY o.participante_id, o.id) q GROUP BY coalesce(q.red, q.participante_id)) g", parametros).fetchone()
    n = n[0] if not isinstance(n, dict) else list(n.values())[0]
    if n < z["minimo"]:
        return 0
    filas = cur.execute("SELECT p.id, p.prioridad, p.estado_atencion FROM reportes p WHERE p.principal_id IS NULL "
                        "AND p.estado_atencion IN ('nuevo', 'en_atencion') AND p.prioridad <> 'alta' AND p.estado_calidad IS DISTINCT FROM 'descartar' "
                        "AND ST_DWithin(p.ubicacion, (SELECT ubicacion FROM reportes WHERE id = %(id)s), %(radio)s) AND " + SIN_CAMBIO_MANUAL,
                        parametros).fetchall()
    for f in filas:
        fila = f if isinstance(f, dict) else dict(zip(("id", "prioridad", "estado_atencion"), f))
        _poner_prioridad(cur, fila["id"], fila["estado_atencion"], "alta",
                         "Automático: " + str(n) + " personas reportaron a menos de " + str(z["radio_m"]) + " m" + (" en " + str(z["minutos"]) + " minutos" if z["minutos"] else ""))
    return len(filas)


def concentracion(con, reporte_id):
    """Cuantos reportes abiertos hay alrededor de un reporte (lo que usa la prioridad automatica)."""
    fila = con.execute("SELECT " + CONCENTRACION + " FROM reportes p WHERE p.id = %(id)s",
                       {"radio": PRIORIDAD["radio_m"], "dias": dias_o_siempre(PRIORIDAD["dias"]), "id": reporte_id}).fetchone()
    return fila[0] if fila else 0


def _evaluar_uno(cur, reporte_id, nuevo=False):
    # Mismo tipo de reporte = mismo candado. Si el celular reconecta y manda varios a la vez, se evaluan uno tras otro
    # y asi se ven entre si (sin esto, dos repetidos que llegan juntos podian quedar los dos como "nuevos"). El candado se
    # toma en la misma consulta que lee el reporte; las consultas que siguen ya ven lo que otros guardaron antes.
    fila = cur.execute("SELECT " + CAMPOS_EVALUAR + ", pg_advisory_xact_lock(hashtext('mcs-unicidad-' || categoria)) AS candado "
                       "FROM reportes WHERE id = %s", (reporte_id,)).fetchone()
    if fila is None:
        return None
    # 1) ¿es parte de un problema que ya estaba reportado y sigue abierto? (si ya tiene confirmaciones, es el principal;
    # un reporte recien guardado no puede tenerlas)
    principal = None
    if fila["principal_id"] is None and (nuevo or not _tiene_confirmaciones(cur, reporte_id)):
        principal = buscar_principal(cur, reporte_id)
        if principal is not None:
            _sumar_al_principal(cur, reporte_id, principal)
    elif fila["principal_id"] is not None:
        principal = cur.execute("SELECT id, participante_id FROM reportes WHERE id = %s", (fila["principal_id"],)).fetchone()
    if fila["revisado"]:
        return None                    # el equipo ya decidio su calidad a mano
    # contexto de la persona en UNA consulta: su reporte anterior, cuantos mando en la rafaga y si este es un doble envio
    ctx = cur.execute("""
        SELECT (SELECT json_build_object('lat', a.lat, 'lon', a.lon, 'fecha_dispositivo', a.fecha_dispositivo) FROM reportes a
                 WHERE a.participante_id = %(p)s AND a.id <> %(id)s AND (a.fecha_dispositivo < %(f)s OR (a.fecha_dispositivo = %(f)s AND a.id < %(id)s))
                 ORDER BY a.fecha_dispositivo DESC, a.id DESC LIMIT 1) AS anterior,
               (SELECT count(*) FROM reportes r
                 WHERE r.participante_id = %(p)s AND r.id <> %(id)s AND (r.fecha_dispositivo < %(f)s OR (r.fecha_dispositivo = %(f)s AND r.id < %(id)s))
                   AND r.fecha_dispositivo >= %(f)s - make_interval(mins => %(rafaga)s)) AS recientes,
               EXISTS (SELECT 1 FROM reportes o, reportes n
                 WHERE n.id = %(id)s AND o.id <> n.id AND o.categoria = n.categoria AND o.participante_id = n.participante_id
                   AND o.fecha_dispositivo BETWEEN n.fecha_dispositivo - make_interval(mins => %(dup_min)s) AND n.fecha_dispositivo
                   AND (o.fecha_dispositivo < n.fecha_dispositivo OR o.id < n.id)
                   AND ST_DWithin(o.ubicacion, n.ubicacion, %(dup_m)s)) AS duplicado,
               (SELECT count(*) FROM reportes d WHERE d.participante_id = %(p)s AND d.id <> %(id)s AND d.revisado AND d.estado_calidad = 'descartar'
                   AND d.recibido_en >= now() - make_interval(days => %(descartes_dias)s)) AS descartes""",
                      {"descartes_dias": CONFIANZA["descartes_dias"], "p": fila["participante_id"], "id": reporte_id, "f": fila["fecha_dispositivo"], "rafaga": calidad.CAL["rafaga_minutos"],
                       "dup_min": calidad.CAL["minutos_duplicado"], "dup_m": calidad.CAL["distancia_duplicado_m"]}).fetchone()
    anterior = ctx["anterior"]
    if anterior is not None:
        anterior = {**anterior, "fecha_dispositivo": datetime.fromisoformat(anterior["fecha_dispositivo"])}
    recientes, duplicado = ctx["recientes"], ctx["duplicado"]
    confirma = None
    if principal is not None and not duplicado:
        confirma = "misma_persona" if principal["participante_id"] == fila["participante_id"] else "otra_persona"
    evaluacion = calidad.evaluar(_fila_para_evaluar(fila), duplicado, anterior, recientes, confirma=confirma, descartes=ctx["descartes"])
    _guardar_evaluacion(cur, reporte_id, evaluacion)
    if evaluacion["estado"] == "descartar" and principal is None and _tiene_confirmaciones(cur, reporte_id):
        promover_confirmacion(cur, reporte_id)    # un principal descartado cede el problema a su confirmacion valida
    if confirma == "otra_persona" and evaluacion["estado"] != "descartar":
        _aceptar_por_vecinos(cur, principal["id"])
        _subir_prioridad_si_corresponde(cur, principal["id"])
    if evaluacion["estado"] == "revisar" and principal is None and not nuevo:
        _aceptar_por_vecinos(cur, reporte_id)
    if evaluacion["estado"] != "descartar":
        _priorizar_por_zona(cur, reporte_id)
        _rafaga_en_zona(cur, reporte_id)
    return evaluacion


def evaluar_reporte(con, reporte_id, nuevo=False):
    """Al llegar un reporte: lo suma a un problema abierto si ya estaba reportado, busca si la misma persona lo mando dos
    veces y calcula su calidad. Si un reporte mas NUEVO de esa persona llego antes (celular sin internet que reconecta),
    tambien se vuelve a revisar ese.
    """
    cur = con.cursor(row_factory=dict_row)
    evaluacion = _evaluar_uno(cur, reporte_id, nuevo=nuevo)
    if evaluacion is None:
        return None
    posteriores = cur.execute("""SELECT o.id FROM reportes o, reportes n
                                 WHERE n.id = %s AND o.id <> n.id AND o.categoria = n.categoria AND NOT o.revisado
                                   AND o.participante_id = n.participante_id
                                   AND (o.fecha_dispositivo > n.fecha_dispositivo OR (o.fecha_dispositivo = n.fecha_dispositivo AND o.id > n.id))
                                   AND o.fecha_dispositivo <= n.fecha_dispositivo + make_interval(mins => %s)
                                   AND ST_DWithin(o.ubicacion, n.ubicacion, %s)""",
                              (reporte_id, calidad.CAL["minutos_duplicado"], calidad.CAL["distancia_duplicado_m"])).fetchall()
    for fila in posteriores:
        _evaluar_uno(cur, fila["id"])
    return evaluacion


def recalcular_calidad(con, solo_pendientes=False):
    """Vuelve a calcular todo en orden de captura: a que problema pertenece cada reporte y su calidad. No cambia la calidad
    de los reportes que el equipo decidio a mano. Se recorre con un cursor del servidor: no carga la tabla en memoria.
    """
    escritor = con.cursor()
    descartes = dict(con.execute("SELECT participante_id, count(*) FROM reportes WHERE revisado AND estado_calidad = 'descartar' "
                                 "AND recibido_en >= now() - make_interval(days => %s) GROUP BY 1", (CONFIANZA["descartes_dias"],)).fetchall())
    reciente = datetime.now(timezone.utc) - timedelta(days=CONFIANZA["descartes_dias"])
    por_participante = {}            # participante -> sus ultimos reportes (rafagas, saltos y doble envio)
    ventana = calidad.CAL["rafaga_minutos"] * 60
    ventana_dup = calidad.CAL["minutos_duplicado"] * 60
    distancia_grupo, dias_grupo = AGRUPAR["agrupar_distancia_m"], dias_o_siempre(AGRUPAR["agrupar_dias"]) * 86400
    celda = distancia_grupo / 111320 * 1.3          # rejilla de unos 30 m: solo se comparan los principales de las celdas vecinas
    principales = {}                 # (categoria, fila, columna) -> principales posibles en esa celda
    cambiados = total = 0
    with con.cursor(name="recalcular", row_factory=dict_row) as lector:
        lector.itersize = 5000
        lector.execute("SELECT " + CAMPOS_EVALUAR + " FROM reportes ORDER BY fecha_dispositivo, id")
        for fila in lector:
            total += 1
            fd = fila["fecha_dispositivo"]
            cf, cc = int(fila["lat"] // celda), int(fila["lon"] // celda)
            # 1) el problema abierto mas cercano del mismo tipo
            principal, mejor_d = None, None
            for df in (-1, 0, 1):
                for dc in (-1, 0, 1):
                    lista = principales.get((fila["categoria"], cf + df, cc + dc))
                    if not lista:
                        continue
                    lista[:] = [p for p in lista if (fd - p["fecha_dispositivo"]).total_seconds() <= dias_grupo]
                    for p in lista:
                        abierto = p["estado_atencion"] in ("nuevo", "en_atencion") or (p["atencion_actualizada_en"] and p["atencion_actualizada_en"] > fd)
                        d = calidad.distancia_m(p["lat"], p["lon"], fila["lat"], fila["lon"])
                        if abierto and d <= distancia_grupo and (mejor_d is None or d < mejor_d):
                            principal, mejor_d = p, d
            nuevo_principal = principal["id"] if principal else None
            if nuevo_principal != fila["principal_id"]:
                if principal:
                    escritor.execute("UPDATE reportes SET principal_id = %s, estado_atencion = %s, prioridad = %s, atencion_actualizada_en = %s "
                                     "WHERE id = %s", (principal["id"], principal["estado_atencion"], principal["prioridad"],
                                                       principal["atencion_actualizada_en"], fila["id"]))
                else:
                    escritor.execute("UPDATE reportes SET principal_id = NULL WHERE id = %s", (fila["id"],))
            # 2) doble envio de la misma persona, rafagas y saltos
            previos = por_participante.setdefault(fila["participante_id"], [])
            anterior = previos[-1] if previos else None
            recientes = sum(1 for p in previos if (fd - p["fecha_dispositivo"]).total_seconds() <= ventana)
            duplicado = any(p["categoria"] == fila["categoria"] and (fd - p["fecha_dispositivo"]).total_seconds() <= ventana_dup and
                            calidad.distancia_m(p["lat"], p["lon"], fila["lat"], fila["lon"]) < calidad.CAL["distancia_duplicado_m"]
                            for p in previos)
            previos.append(fila)
            if len(previos) > 50:
                del previos[:-50]
            estado = fila["estado_calidad"]
            if not (fila["revisado"] or (solo_pendientes and fila["estado_calidad"] is not None)):
                confirma = None
                if principal and not duplicado:
                    confirma = "misma_persona" if principal["participante_id"] == fila["participante_id"] else "otra_persona"
                evaluacion = calidad.evaluar(_fila_para_evaluar(fila), duplicado, anterior, recientes, confirma=confirma,
                                             descartes=descartes.get(fila["participante_id"], 0) if fila["recibido_en"] >= reciente else 0)
                _guardar_evaluacion(escritor, fila["id"], evaluacion)
                estado = evaluacion["estado"]
                cambiados += 1
            # 3) si no se sumo a otro y no se descarto, puede recibir confirmaciones de los que vienen despues
            if principal is None and estado != "descartar":
                principales.setdefault((fila["categoria"], cf, cc), []).append(
                    {k: fila[k] for k in ("id", "lat", "lon", "fecha_dispositivo", "participante_id", "estado_atencion", "prioridad",
                                          "atencion_actualizada_en")})
    _aceptar_por_vecinos(con)
    from backend import atencion                # aqui y no arriba: atencion ya usa este archivo
    atencion.reparar_asignaciones(con)          # si cambio a que problema pertenece un reporte, lo asignado se va con el principal
    # prioridad automatica para los problemas con muchas confirmaciones que nadie del municipio ha tocado todavia
    minimo = AGRUPAR.get("prioridad_alta_desde_confirmaciones") or 0
    _priorizar_por_zona(con.cursor(row_factory=dict_row))    # y por concentracion de reportes en la zona
    if minimo:
        subidos = con.execute(
            "UPDATE reportes r SET prioridad = 'alta' WHERE r.principal_id IS NULL AND r.estado_atencion IN ('nuevo', 'en_atencion') "
            "AND r.prioridad <> 'alta' AND " + firmes() + " >= %s "
            "AND NOT EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = r.id) "
            "RETURNING r.id, r.estado_atencion, " + firmes() + " AS n", (minimo,)).fetchall()
        for reporte_id, estado_atencion, n in subidos:
            con.execute("UPDATE reportes SET prioridad = 'alta' WHERE principal_id = %s", (reporte_id,))
            con.execute("INSERT INTO historial_atencion (reporte_id, usuario_id, estado_anterior, estado_nuevo, prioridad, nota) "
                        "VALUES (%s, NULL, %s, %s, 'alta', %s)", (reporte_id, estado_atencion, estado_atencion,
                                                               "Automático: " + str(n) + " personas más confirmaron el problema"))
    return {"total": total, "calculados": cambiados}


def promover_confirmacion(con, principal_id, enlazar_viejo=True):
    """Si el reporte principal deja de servir (se descarta o la persona se retira), la confirmacion valida mas antigua
    pasa a ser el principal y las demas se mueven a ella. Devuelve el id del nuevo principal o None."""
    cur = con.cursor(row_factory=dict_row) if not hasattr(con, "connection") else con.connection.cursor(row_factory=dict_row)
    nuevo = cur.execute("SELECT id FROM reportes WHERE principal_id = %s AND estado_calidad IS DISTINCT FROM 'descartar' "
                        "ORDER BY fecha_dispositivo, id LIMIT 1", (principal_id,)).fetchone()
    if nuevo is None:
        return None
    cur.execute("UPDATE reportes SET principal_id = NULL WHERE id = %s", (nuevo["id"],))
    cur.execute("UPDATE reportes SET principal_id = %s WHERE principal_id = %s", (nuevo["id"], principal_id))
    cur.execute("UPDATE historial_atencion SET reporte_id = %s WHERE reporte_id = %s", (nuevo["id"], principal_id))
    cur.execute("UPDATE fotos_solucion SET reporte_id = %s WHERE reporte_id = %s", (nuevo["id"], principal_id))
    from backend import atencion
    atencion.mover_al_nuevo_principal(cur, principal_id, nuevo["id"])
    if enlazar_viejo:                   # el viejo sigue siendo del mismo problema, ahora como reporte descartado del grupo
        cur.execute("UPDATE reportes SET principal_id = %s WHERE id = %s", (nuevo["id"], principal_id))
    _evaluar_uno(cur, nuevo["id"])     # ya no "confirma otro reporte": se le vuelve a calcular la calidad
    return nuevo["id"]


def decidir_reporte(con, reporte_id, decision):
    """Decision: aceptar, descartar, revisar (el equipo decide) o auto (vuelve al calculo automatico)"""
    fila = con.execute("SELECT principal_id FROM reportes WHERE id = %s", (reporte_id,)).fetchone()
    if fila is None:
        return None
    if decision == "auto":
        con.execute("UPDATE reportes SET revisado = false WHERE id = %s", (reporte_id,))
        evaluar_reporte(con, reporte_id)
    else:
        con.execute("UPDATE reportes SET estado_calidad = %s, revisado = true WHERE id = %s", (decision, reporte_id))
        if decision == "descartar" and fila[0] is None:
            promover_confirmacion(con, reporte_id)     # un problema descartado no se queda con las confirmaciones de otros
    return obtener_reporte(con, reporte_id)


# ---------- incidencias (operador municipal). Los cambios de estado estan en atencion.py ----------
def historial(con, reporte_id):
    """De una confirmacion se muestra el historial de su problema (el del principal)"""
    return con.cursor(row_factory=dict_row).execute(
        "SELECT h.cuando, h.estado_anterior, h.estado_nuevo, h.prioridad, h.nota, "
        "CASE WHEN h.usuario_id IS NULL AND h.nota LIKE 'Automático:%%' THEN 'Sistema' ELSE coalesce(u.nombre, u.usuario, 'cuenta borrada') END AS quien "
        "FROM historial_atencion h LEFT JOIN usuarios u ON u.id = h.usuario_id "
        "WHERE h.reporte_id = (SELECT coalesce(principal_id, id) FROM reportes WHERE id = %s) ORDER BY h.cuando", (reporte_id,)).fetchall()


def resumen_incidencias(con, f: Filtros):
    where, valores = _where(f)
    cur = con.cursor(row_factory=dict_row)
    base = "FROM reportes r" + where
    general = cur.execute(
        "SELECT count(*) AS total, count(*) FILTER (WHERE r.estado_atencion = 'nuevo') AS nuevos, "
        "count(*) FILTER (WHERE r.estado_atencion = 'en_atencion') AS en_atencion, "
        "count(*) FILTER (WHERE r.estado_atencion = 'resuelto') AS resueltos, "
        "count(*) FILTER (WHERE r.estado_atencion = 'no_procede') AS no_procede, "
        "count(*) FILTER (WHERE r.prioridad = 'alta' AND r.estado_atencion IN ('nuevo', 'en_atencion')) AS alta_abiertos, "
        "count(*) FILTER (WHERE r.recibido_en >= now() - interval '24 hours') AS ultimas_24h, "
        "coalesce(sum(" + CONFIRMACIONES + "), 0)::int AS confirmaciones, "
        "avg(extract(epoch FROM r.atencion_actualizada_en - r.recibido_en) / 3600) FILTER (WHERE r.estado_atencion = 'resuelto')::float "
        "AS horas_hasta_resolver " + base, valores).fetchone()
    general["por_zona"] = cur.execute(
        "SELECT coalesce(z.nombre, 'Fuera de las parroquias') AS zona, count(*) AS total, "
        "count(*) FILTER (WHERE r.estado_atencion IN ('nuevo', 'en_atencion')) AS abiertos "
        "FROM reportes r LEFT JOIN zonas z ON z.id = r.zona_id" + where + " GROUP BY 1 ORDER BY 3 DESC, 2 DESC", valores).fetchall()
    general["por_categoria"] = cur.execute(
        "SELECT r.categoria, count(*) AS total, count(*) FILTER (WHERE r.estado_atencion IN ('nuevo', 'en_atencion')) AS abiertos "
        + base + " GROUP BY 1 ORDER BY 2 DESC", valores).fetchall()
    return general


# ---------- encuesta de experiencia ----------
def mis_reportes(con, participante_id, limite=50):
    """Lo que la persona puede ver de lo que ella misma envio: su texto, su punto, sus fotos (por id) y cuantas personas
    mas reportaron el mismo problema. Nada del equipo (notas, prioridad, puntaje) sale de aqui."""
    return con.cursor(row_factory=dict_row).execute(
        "SELECT r.id, r.categoria, r.recibido_en, r.fecha_dispositivo, r.estado_calidad, r.motivo_calidad, r.estado_atencion, "
        "r.atencion_actualizada_en, r.num_fotos, r.principal_id, r.zona_id, "
        # cuando empezaron a atenderlo, si se volvio a abrir y que dijo esta persona de como quedo
        "(SELECT max(h.cuando) FROM historial_atencion h WHERE h.reporte_id = coalesce(r.principal_id, r.id) AND h.estado_nuevo = 'en_atencion' "
        " AND h.estado_anterior <> 'en_atencion') AS en_camino_desde, "
        "(r.estado_atencion = 'nuevo' AND EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = coalesce(r.principal_id, r.id) "
        " AND h.estado_anterior = 'resuelto' AND h.estado_nuevo = 'nuevo')) AS reabierto, "
        "(SELECT o.quedo_bien FROM opiniones_arreglo o WHERE o.reporte_id = coalesce(r.principal_id, r.id) AND o.participante_id = r.participante_id) AS quedo_bien, "
        "(SELECT p.participante_id = r.participante_id FROM reportes p WHERE p.id = r.principal_id) AS principal_propio, r.descripcion, r.referencia, r.direccion, r.lat, r.lon, r.precision_m, r.ubicacion_ajustada, "
        "coalesce((SELECT array_agg(f.id ORDER BY f.orden) FROM fotos f WHERE f.reporte_id = r.id), '{}') AS fotos_ids, "
        "(r.estado_atencion = 'resuelto' AND EXISTS (SELECT 1 FROM fotos_solucion s WHERE s.reporte_id = coalesce(r.principal_id, r.id))) AS foto_solucion, "
        "(SELECT count(*) FROM reportes o WHERE coalesce(o.principal_id, o.id) = coalesce(r.principal_id, r.id) "
        " AND o.participante_id <> r.participante_id AND o.estado_calidad IS DISTINCT FROM 'descartar')::int AS otras_personas "
        "FROM reportes r WHERE r.participante_id = %s ORDER BY r.id DESC LIMIT %s", (participante_id, limite)).fetchall()


def foto_de_solucion(con, reporte_id):
    """La foto de la solucion del problema al que pertenece ese reporte (vive en el principal)."""
    return con.execute("SELECT s.datos, s.clave_objeto FROM fotos_solucion s JOIN reportes r ON s.reporte_id = coalesce(r.principal_id, r.id) "
                       "WHERE r.id = %s", (reporte_id,)).fetchone()


def foto_de_participante(con, foto_id, participante_id):
    """La foto solo se entrega si es de un reporte de ese participante"""
    return con.execute("SELECT f.datos, f.clave_objeto FROM fotos f JOIN reportes r ON r.id = f.reporte_id "
                       "WHERE f.id = %s AND r.participante_id = %s", (foto_id, participante_id)).fetchone()


def guardar_encuesta(con, datos):
    """Indice 0 a 100 (version corta inspirada en SUS): las preguntas 1, 3 y 4 suman (x-1); la 2 y la 5 suman (5-x)"""
    r = datos.respuestas
    indice = 5 * ((r[0] - 1) + (5 - r[1]) + (r[2] - 1) + (r[3] - 1) + (5 - r[4]))
    # una encuesta por participante: si manda otra, reemplaza la anterior (asi nadie pesa dos veces en el promedio)
    return con.execute("""INSERT INTO encuestas (participante_id, respuestas, indice, comentario) VALUES (%s, %s, %s, %s)
                          ON CONFLICT (participante_id) DO UPDATE SET respuestas = EXCLUDED.respuestas, indice = EXCLUDED.indice,
                              comentario = EXCLUDED.comentario, creada_en = now()
                          RETURNING id""", (datos.participante_id, r, indice, datos.comentario)).fetchone()[0]


def resumen_encuestas(con):
    cur = con.cursor(row_factory=dict_row)
    general = cur.execute("SELECT count(*) AS respuestas, avg(indice)::float AS indice_medio, "
                          + ", ".join("avg(respuestas[" + str(i) + "])::float AS p" + str(i) for i in range(1, 6)) + " FROM encuestas").fetchone()
    general["medias"] = [general.pop("p" + str(i)) for i in range(1, 6)]
    general["comentarios"] = cur.execute("SELECT creada_en, comentario, indice FROM encuestas WHERE comentario <> '' ORDER BY id DESC LIMIT 20").fetchall()
    return general


def todas_las_encuestas(con):
    filas = con.cursor(row_factory=dict_row).execute("SELECT participante_id, respuestas, indice, comentario, creada_en FROM encuestas ORDER BY id").fetchall()
    return [_para_equipo(x) for x in filas]


# ---------- fotos ----------
def obtener_foto(con, foto_id):
    return con.execute("SELECT datos, clave_objeto, reporte_id FROM fotos WHERE id = %s", (foto_id,)).fetchone()


def borrar_foto(con, foto_id):
    fila = con.execute("DELETE FROM fotos WHERE id = %s RETURNING reporte_id, clave_objeto", (foto_id,)).fetchone()
    if fila is None:
        return None, None
    # el resto de fotos se reordena (1, 2, 3...) para que no queden huecos
    con.execute("""UPDATE fotos f SET orden = n.nuevo FROM (
                       SELECT id, row_number() OVER (ORDER BY orden) AS nuevo FROM fotos WHERE reporte_id = %s) n
                   WHERE f.id = n.id AND f.orden <> n.nuevo""", (fila[0],))
    return fila[0], fila[1]


def iterar_fotos(con, antes_de=None):
    """Las fotos se leen de a una (cursor del servidor) para no cargar todas juntas en memoria al armar un archivo."""
    sql = "SELECT f.id, f.reporte_id, f.orden, f.datos, f.clave_objeto FROM fotos f JOIN reportes r ON r.id = f.reporte_id"
    valores = []
    if antes_de:
        sql += " WHERE r.recibido_en < %s"
        valores.append(antes_de)
    with con.cursor(name="fotos_archivo") as cur:
        cur.itersize = 20
        cur.execute(sql + " ORDER BY f.id", valores)
        for fila in cur:
            yield fila


# ---------- zonas ----------
def listar_zonas(con, con_geometria=True):
    geometria = ", ST_AsGeoJSON(geom, 6)::json AS geometria" if con_geometria else ""
    return con.cursor(row_factory=dict_row).execute(
        "SELECT z.id, z.nombre, round((ST_Area(z.geom::geography) / 1e6)::numeric, 3)::float AS km2, "
        "(SELECT count(*) FROM reportes r WHERE r.zona_id = z.id) AS reportes" + geometria + " FROM zonas z ORDER BY z.nombre").fetchall()


def guardar_zona(con, nombre, geometria, zona_id=None):
    """La geometria se valida en PostGIS: si se cruza consigo misma se repara (ST_MakeValid) y debe quedar como poligono."""
    import json
    texto = json.dumps(geometria)
    sql_geom = "ST_Multi(ST_CollectionExtract(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)), 3))"
    valida = con.execute("SELECT NOT ST_IsEmpty(" + sql_geom + ") AND ST_Area(" + sql_geom + "::geography) BETWEEN 100 AND 2e9",
                         (texto, texto)).fetchone()[0]
    if not valida:
        raise ValueError("La zona debe ser un polígono válido de entre 100 m² y 2000 km²")
    if zona_id:
        fila = con.execute("UPDATE zonas SET nombre = %s, geom = " + sql_geom + " WHERE id = %s RETURNING id", (nombre, texto, zona_id)).fetchone()
    else:
        fila = con.execute("INSERT INTO zonas (nombre, geom) VALUES (%s, " + sql_geom + ") RETURNING id", (nombre, texto)).fetchone()
    return fila[0] if fila else None


def borrar_zona(con, zona_id):
    return con.execute("DELETE FROM zonas WHERE id = %s RETURNING id", (zona_id,)).fetchone() is not None


def reasignar_zonas(con):
    """Despues de crear, cambiar o borrar zonas: cada reporte vuelve a quedar en la zona que le toca."""
    n = con.execute("UPDATE reportes SET zona_id = mcs_zona_de(ubicacion::geometry)").rowcount
    # lo que se habia descartado por estar fuera y ahora cae dentro se vuelve a evaluar. Al reves no: achicar o borrar una
    # zona por error no debe descartar reportes que ya se aceptaron.
    if con.execute("UPDATE reportes SET estado_calidad = NULL WHERE NOT revisado AND zona_id IS NOT NULL "
                   "AND motivo_calidad LIKE '%fuera de la zona%'").rowcount:
        recalcular_calidad(con, solo_pendientes=True)
    return n


# ---------- auditoria y capacidad ----------
def registrar_evento(con, quien, accion, detalle="", ip="", usuario_id=None):
    """Quien: el rol o "participante". La IP del equipo se guarda como huella (se puede comparar, no leer)."""
    con.execute("INSERT INTO eventos (rol, accion, detalle, ip, usuario_id) VALUES (%s, %s, %s, %s, %s)",
                (quien, accion, detalle[:300], ip, usuario_id))


def listar_eventos(con, limite=300):
    return con.cursor(row_factory=dict_row).execute(
        "SELECT e.id, e.cuando, e.rol, coalesce(u.usuario, '') AS usuario, e.accion, e.detalle, e.ip FROM eventos e "
        "LEFT JOIN usuarios u ON u.id = e.usuario_id ORDER BY e.id DESC LIMIT %s", (limite,)).fetchall()


def limpiar_auditoria(con, meses):
    """Meses = 0 significa guardarla siempre."""
    if not meses:
        return 0
    return con.execute("DELETE FROM eventos WHERE cuando < now() - make_interval(months => %s)", (meses,)).rowcount


def capacidad(con):
    cur = con.cursor(row_factory=dict_row)
    return cur.execute("""SELECT pg_database_size(current_database()) AS usado_bytes,
                                 pg_total_relation_size('reportes') AS bytes_reportes,
                                 pg_total_relation_size('fotos') AS bytes_fotos_en_base,
                                 (SELECT count(*) FROM reportes) AS reportes,
                                 (SELECT count(*) FROM fotos) AS fotos,
                                 (SELECT coalesce(sum(bytes), 0) FROM fotos WHERE clave_objeto IS NOT NULL) AS bytes_fotos_externas,
                                 (SELECT coalesce(avg(bytes), 0) FROM fotos) AS foto_promedio_bytes,
                                 (SELECT min(recibido_en) FROM reportes) AS reporte_mas_antiguo""").fetchone()
