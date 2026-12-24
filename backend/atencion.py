"""La atencion de los problemas: la Bandeja, a quien se le asigna cada lugar, lo que marca la cuadrilla, los casos que el visualizador
pide poner primero y la opinion de quien reporto cuando el Municipio dice que ya esta arreglado. Solo consultas y sus reglas;
quien puede llamar a cada cosa se decide en las rutas.

Como se mueve un problema (estado_atencion del reporte principal + su asignacion viva, si la tiene):

    nuevo ── asignar ──> en_atencion (pendiente) ── la cuadrilla termina ──> en_atencion (terminada) ── confirmar ──> resuelto
      ^                        |                                                  |                                     |
      └── no se pudo, sin novedades, cuenta cerrada, quitar ──┘    falta algo: vuelve a pendiente          «sigue igual» o reabrir ──> nuevo

- Cada cambio bloquea primero la fila del problema: dos personas que lo tocan a la vez van una despues de la otra.
- Cada cambio guarda en el historial como estaba todo antes («antes»): asi un toque sin querer se deshace completo.
"""
import logging
from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

from psycopg.rows import dict_row
from psycopg.types.json import Jsonb

from backend import cache, calidad, repositorio
from backend.config import CONFIG
from backend.repositorio import CONFIRMACIONES, DIAS_ESPERA, DIAS_HASTA_RESOLVER, GRUPOS, Filtros, firmes

log = logging.getLogger("urbanica.atencion")
LOJA = ZoneInfo("America/Guayaquil")
VIVAS = ("pendiente", "terminada")
CERRADOS = ("resuelto", "no_procede")
MINUTOS_DESHACER = 10
DIAS_MAXIMO_PARA = 30
MOTIVOS = {"falta_material": "Falta material", "no_encontrado": "No lo encontramos", "otra_area": "Le toca a otra área",
           "volver": "Hay que volver otro día", "sin_novedades": "Nadie marcó nada", "cuenta_cerrada": "La cuenta se desactivó"}
MOTIVOS_PRIMERO = {"peligroso": "Es peligroso", "vecinos": "Muchos vecinos lo piden", "plazo": "Ya se pasó del plazo"}
SIGUE_IGUAL = "dijeron que sigue igual"


class Conflicto(Exception):
    """No se puede hacer porque el problema ya no esta como la persona lo veia. El texto se le muestra tal cual."""


def hoy():
    return datetime.now(LOJA).date()


def dia_en_palabras(dia):
    if dia == hoy():
        return "hoy"
    if dia == hoy() + timedelta(days=1):
        return "mañana"
    return "el " + dia.strftime("%d/%m")


def _cursor(con):
    return con.cursor(row_factory=dict_row)


# ---------- lo comun a todos los cambios ----------
def leer_problema(con, reporte_id):
    """El problema al que pertenece ese reporte (su principal), bloqueado hasta que termine el cambio. None si no existe."""
    cur = _cursor(con)
    for _ in range(3):                  # si entre las dos consultas cambio de principal, se vuelve a mirar
        fila = cur.execute("SELECT coalesce(principal_id, id) AS id FROM reportes WHERE id = %s", (reporte_id,)).fetchone()
        if fila is None:
            return None
        p = cur.execute("SELECT id, principal_id, categoria, estado_atencion, prioridad, atencion_actualizada_en, estado_calidad, revisado "
                        "FROM reportes WHERE id = %s FOR UPDATE", (fila["id"],)).fetchone()
        if p is None or p["principal_id"] is None:
            break
    if p is None:
        return None
    p["asignacion"] = asignacion_viva(con, p["id"])
    return p


def asignacion_viva(con, principal_id):
    return _cursor(con).execute("SELECT * FROM asignaciones WHERE reporte_id = %s AND estado IN ('pendiente', 'terminada')", (principal_id,)).fetchone()


def _como_estaba(con, p):
    a = p["asignacion"]
    primero = _cursor(con).execute("SELECT usuario_id, motivo, pedido_en FROM pedidos_primero WHERE reporte_id = %s", (p["id"],)).fetchone()
    return {"estado": p["estado_atencion"], "prioridad": p["prioridad"], "calidad": [p["estado_calidad"], p["revisado"]],
            "actualizada_en": p["atencion_actualizada_en"].isoformat() if p["atencion_actualizada_en"] else None,
            "asignacion": {"id": a["id"], "estado": a["estado"], "para": a["para"].isoformat(), "indicacion": a["indicacion"],
                           "motivo": a["motivo"], "nota": a["nota"]} if a else None,
            "primero": {**primero, "pedido_en": primero["pedido_en"].isoformat()} if primero else None}


def _guardar(con, p, usuario_id, antes, estado, prioridad=None, nota=""):
    """Deja el problema (y todo su grupo) en ese estado y lo anota en el historial."""
    prioridad = prioridad or p["prioridad"]
    con.execute("UPDATE reportes SET estado_atencion = %s, prioridad = %s, atencion_actualizada_en = now() WHERE id = %s OR principal_id = %s",
                (estado, prioridad, p["id"], p["id"]))
    if estado in ("en_atencion", "resuelto"):
        # quien lo atiende ya comprobo que el problema existe: un dato «por revisar» queda aceptado sin pasar por otra revision
        con.execute("UPDATE reportes SET estado_calidad = 'aceptar', revisado = true WHERE id = %s AND estado_calidad = 'revisar'", (p["id"],))
    if estado != "nuevo":
        con.execute("DELETE FROM pedidos_primero WHERE reporte_id = %s", (p["id"],))          # ya lo atienden: deja de ir primero
    if estado == "resuelto" and p["estado_atencion"] != "resuelto":
        con.execute("DELETE FROM opiniones_arreglo WHERE reporte_id = %s", (p["id"],))        # cada cierre empieza la pregunta de cero
    return con.execute("INSERT INTO historial_atencion (reporte_id, usuario_id, estado_anterior, estado_nuevo, prioridad, nota, antes) "
                       "VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id",
                       (p["id"], usuario_id, p["estado_atencion"], estado, prioridad, nota[:500], Jsonb(antes))).fetchone()[0]


def _poner_asignacion(con, asignacion_id, estado, **cambios):
    """Los nombres de las columnas los pone este archivo, nunca quien usa el sistema."""
    campos = {"estado": estado, **cambios}
    con.execute("UPDATE asignaciones SET " + ", ".join(c + " = %s" for c in campos) + ", actualizada_en = now() WHERE id = %s",
                list(campos.values()) + [asignacion_id])


def cambiar_atencion(con, reporte_id, usuario_id, estado=None, prioridad=None, nota=""):
    """El operador cambia el estado, la prioridad o deja una nota. La atencion es del PROBLEMA: si se cambia desde una confirmacion se
    aplica a todo el grupo, asi cada persona que lo reporto ve en "Mis reportes" que ya se resolvio."""
    p = leer_problema(con, reporte_id)
    if p is None:
        return None
    nuevo, antes = estado or p["estado_atencion"], _como_estaba(con, p)
    if p["asignacion"] and nuevo in CERRADOS:
        _poner_asignacion(con, p["asignacion"]["id"], "cerrada")
    elif p["asignacion"] and nuevo == "nuevo":
        _poner_asignacion(con, p["asignacion"]["id"], "quitada")
    _guardar(con, p, usuario_id, antes, nuevo, prioridad, nota)
    return repositorio.obtener_reporte(con, reporte_id)


def anotar_foto_nueva(con, reporte_id):
    """La foto de la solucion llego con el ultimo cambio: si se deshace, la foto tambien se va."""
    con.execute("UPDATE historial_atencion SET antes = antes || '{\"foto_nueva\": true}' WHERE id = (SELECT max(h.id) FROM historial_atencion h "
                "WHERE h.reporte_id = (SELECT coalesce(principal_id, id) FROM reportes WHERE id = %s)) AND antes IS NOT NULL", (reporte_id,))


def deshacer(con, reporte_id, usuario_id):
    """Deja el problema como estaba antes del ultimo cambio, solo si lo hizo esa misma persona hace pocos minutos.
    Devuelve (principal_id, clave_de_foto_por_borrar)."""
    p = leer_problema(con, reporte_id)
    if p is None:
        return None, None
    h = _cursor(con).execute("SELECT id, usuario_id, antes, cuando > now() - make_interval(mins => %s) AS a_tiempo FROM historial_atencion "
                             "WHERE reporte_id = %s ORDER BY id DESC LIMIT 1", (MINUTOS_DESHACER, p["id"])).fetchone()
    if h is None or h["antes"] is None or h["usuario_id"] != usuario_id:
        raise Conflicto("Ya no se puede deshacer: alguien más lo cambió después.")
    if not h["a_tiempo"]:
        raise Conflicto("Ya pasaron más de " + str(MINUTOS_DESHACER) + " minutos. Cámbialo desde el detalle.")
    antes, clave = h["antes"], None
    a = antes.get("asignacion")
    # primero se quita la que se creo con el cambio: solo puede haber una viva
    con.execute("DELETE FROM asignaciones WHERE reporte_id = %s AND estado IN ('pendiente', 'terminada') AND id <> %s", (p["id"], a["id"] if a else 0))
    if a:
        _poner_asignacion(con, a["id"], a["estado"], para=date.fromisoformat(a["para"]), indicacion=a["indicacion"], motivo=a["motivo"], nota=a["nota"])
    con.execute("UPDATE reportes SET estado_atencion = %s, prioridad = %s, atencion_actualizada_en = %s WHERE id = %s OR principal_id = %s",
                (antes["estado"], antes["prioridad"], antes["actualizada_en"], p["id"], p["id"]))
    con.execute("UPDATE reportes SET estado_calidad = %s, revisado = %s WHERE id = %s", (*antes["calidad"], p["id"]))
    if antes.get("primero"):
        x = antes["primero"]
        con.execute("INSERT INTO pedidos_primero (reporte_id, usuario_id, motivo, pedido_en) "
                    "SELECT %s, (SELECT id FROM usuarios WHERE id = %s), %s, %s ON CONFLICT DO NOTHING", (p["id"], x["usuario_id"], x["motivo"], x["pedido_en"]))
    if antes.get("foto_nueva"):
        fila = con.execute("DELETE FROM fotos_solucion WHERE reporte_id = %s RETURNING clave_objeto", (p["id"],)).fetchone()
        clave = fila[0] if fila else None
    con.execute("DELETE FROM historial_atencion WHERE id = %s", (h["id"],))
    return p["id"], clave


# ---------- la Bandeja ----------
_BANDEJA = ("SELECT r.id, r.recibido_en, r.categoria, r.descripcion, r.direccion, r.referencia, z.nombre AS zona, r.lat, r.lon, r.estado_atencion, "
            "r.prioridad, r.num_fotos, r.estado_calidad, r.atencion_actualizada_en, " + CONFIRMACIONES + " AS confirmaciones, "
            "CASE WHEN r.estado_atencion IN ('resuelto', 'no_procede') THEN " + DIAS_HASTA_RESOLVER + " ELSE " + DIAS_ESPERA + " END AS dias, "
            "{plazo} AS plazo, {vencido} AS vencido, "
            "(SELECT f.id FROM fotos f WHERE f.reporte_id = r.id ORDER BY f.orden LIMIT 1) AS foto_id, "
            "(r.estado_atencion = 'nuevo' AND EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = r.id AND h.estado_nuevo = 'nuevo' "
            "  AND h.estado_anterior IN ('resuelto', 'no_procede'))) AS reabierto, "
            "NOT EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = r.id AND h.usuario_id IS NOT NULL) AS sin_tocar, "
            "a.id AS a_id, a.cuadrilla_id AS a_cuadrilla_id, a.encargado AS a_encargado, a.para AS a_para, a.estado AS a_estado, a.motivo AS a_motivo, "
            "a.nota AS a_nota, a.indicacion AS a_indicacion, a.actualizada_en AS a_actualizada_en, "
            "pp.motivo AS primero_motivo, coalesce(nullif(pu.nombre, ''), pu.usuario, 'Datos') AS primero_por "
            "FROM reportes r LEFT JOIN zonas z ON z.id = r.zona_id "
            "LEFT JOIN LATERAL (SELECT * FROM asignaciones x WHERE x.reporte_id = r.id ORDER BY x.id DESC LIMIT 1) a ON true "
            "LEFT JOIN pedidos_primero pp ON pp.reporte_id = r.id LEFT JOIN usuarios pu ON pu.id = pp.usuario_id")
ORDENES = {"espera": "r.recibido_en, r.id",
           "urgente": "({vencido}) DESC, (r.prioridad = 'alta') DESC, ({plazo} - " + DIAS_ESPERA + "), r.recibido_en, r.id",
           "nuevos": "r.recibido_en DESC, r.id DESC",
           "cerrados": "r.atencion_actualizada_en DESC NULLS LAST, r.id DESC"}


def _con_plazos(sql):
    return sql.replace("{plazo}", repositorio.sql_plazo()).replace("{vencido}", repositorio.sql_vencido())


def _para_la_bandeja(fila):
    fila = dict(fila)
    a = {k[2:]: fila.pop(k) for k in list(fila) if k.startswith("a_")}
    fila["asignacion"] = {k: a[k] for k in ("id", "cuadrilla_id", "encargado", "para", "estado", "indicacion", "nota", "actualizada_en")} if a["estado"] in VIVAS else None
    # por que volvio: la ultima vez que alguien fue y no se pudo, o que nadie dijo nada
    volvio = fila["estado_atencion"] == "nuevo" and a["estado"] in ("no_se_pudo", "devuelta")
    fila["volvio"] = {"encargado": a["encargado"], "motivo": MOTIVOS.get(a["motivo"], ""), "nota": a["nota"]} if volvio else None
    motivo, por = fila.pop("primero_motivo"), fila.pop("primero_por")
    fila["primero"] = {"motivo": MOTIVOS_PRIMERO[motivo], "por": por} if motivo else None
    avisos = CONFIG["avisos"]
    abierto = fila["estado_atencion"] not in CERRADOS
    faltan = fila["plazo"] - fila["dias"]
    fila["vence_en"] = faltan if abierto and avisos["dias_antes"] and 0 <= faltan <= min(avisos["dias_antes"], fila["plazo"] - 1) else None
    fila["sin_tocar"] = bool(fila["estado_atencion"] == "nuevo" and fila["sin_tocar"] and avisos["sin_tocar_dias"] and fila["dias"] >= avisos["sin_tocar_dias"])
    return fila


def bandeja(con, f: Filtros, orden="espera", salto=0, limite=50):
    """Una pagina de la lista. Los que el visualizador pidio poner primero van aparte (solo en la primera pagina de «Por atender»)
    y no dependen de la parte del mapa que se este mirando."""
    if f.grupo == "cerrados":
        orden = "cerrados"
    where, valores = repositorio._where(f)
    unir = (" AND " if where else " WHERE ")
    cur = _cursor(con)
    aparte = f.grupo == "por_atender"
    sin_primero = unir + "pp.reporte_id IS NULL" if aparte else ""
    filas = cur.execute(_con_plazos(_BANDEJA + where + sin_primero + " ORDER BY " + ORDENES[orden] + " LIMIT %s OFFSET %s"),
                        valores + [limite + 1, salto]).fetchall()
    primero = []
    if aparte and not salto:
        w2, v2 = repositorio._where(repositorio.replace(f, bbox=None))
        primero = cur.execute(_con_plazos(_BANDEJA + w2 + " AND pp.reporte_id IS NOT NULL ORDER BY pp.pedido_en LIMIT 50"), v2).fetchall()
    return {"primero": [_para_la_bandeja(x) for x in primero], "datos": [_para_la_bandeja(x) for x in filas[:limite]],
            "siguiente": salto + limite if len(filas) > limite else None}


def contar_grupos(con, f: Filtros):
    where, valores = repositorio._where(repositorio.replace(f, grupo=None))
    return _cursor(con).execute("SELECT " + ", ".join("count(*) FILTER (WHERE " + sql + ")::int AS " + g for g, sql in GRUPOS.items()) +
                                " FROM reportes r" + where, valores).fetchone()


def avisos(con, grupo):
    """Lo que conviene mirar antes que nada en esa parte de la Bandeja, sin importar los filtros puestos. Lo cerrado no avisa nada."""
    if grupo not in ("por_atender", "en_camino"):
        return []
    clave = "estadisticas:avisos:" + grupo
    guardado = cache.leer(clave)
    if guardado is not None:
        return guardado
    c, salida = CONFIG["avisos"], []
    for aviso, activo in (("vencidos", True), ("por_vencer", c["dias_antes"]), ("sin_tocar", c["sin_tocar_dias"])):
        n = repositorio.contar_reportes(con, Filtros(solo_principales=True, sin_descartados=True, grupo=grupo, aviso=aviso)) if activo else 0
        if n:
            salida.append({"tipo": aviso, "n": n})
    if c["juntos_minimo"]:
        for x in _cursor(con).execute(
                "SELECT r.categoria, r.zona_id, z.nombre AS zona, count(*)::int AS n FROM reportes r JOIN zonas z ON z.id = r.zona_id "
                "WHERE r.recibido_en >= now() - make_interval(hours => %s) AND r.estado_calidad IS DISTINCT FROM 'descartar' "
                "AND r.estado_atencion IN ('nuevo', 'en_atencion') GROUP BY 1, 2, 3 HAVING count(*) >= %s ORDER BY 4 DESC LIMIT 3",
                (c["juntos_horas"], c["juntos_minimo"])).fetchall():
            salida.append({"tipo": "juntos", "horas": c["juntos_horas"], **x})
    cache.guardar(clave, salida, 30)
    return salida


# ---------- asignar ----------
def _crear_asignacion(con, p, usuario_id, cuadrilla, encargado, para, indicacion):
    antes = _como_estaba(con, p)
    if p["asignacion"]:
        _poner_asignacion(con, p["asignacion"]["id"], "quitada")
    nueva = con.execute("INSERT INTO asignaciones (reporte_id, cuadrilla_id, encargado, asignado_por, para, indicacion) VALUES (%s, %s, %s, %s, %s, %s) "
                        "RETURNING id", (p["id"], cuadrilla["id"] if cuadrilla else None, encargado, usuario_id, para, indicacion)).fetchone()[0]
    _guardar(con, p, usuario_id, antes, "en_atencion", None,
             "Asignado a " + encargado + " para " + dia_en_palabras(para) + "." + (" " + indicacion if indicacion else ""))
    return nueva


def buscar_cuadrilla(con, cuadrilla_id):
    return _cursor(con).execute("SELECT id, coalesce(nullif(nombre, ''), usuario) AS nombre, area FROM usuarios WHERE id = %s AND rol = 'cuadrilla' AND activo "
                                "FOR SHARE", (cuadrilla_id,)).fetchone()


def asignar(con, reportes, usuario_id, para, cuadrilla=None, encargado="", indicacion="", vistas=()):
    """Asigna uno o varios problemas. Si otra persona ya asigno alguno mientras tanto, ese no se toca y se devuelve con quien lo hizo,
    para que quien asigna decida. «vistas»: las asignaciones que ya veia en pantalla; esas si las esta cambiando a proposito."""
    encargado = cuadrilla["nombre"] if cuadrilla else encargado
    listos, chocan, cerrados = [], [], []
    for reporte_id in sorted(set(reportes)):                       # siempre en el mismo orden: dos listas a la vez no se traban
        p = leer_problema(con, reporte_id)
        if p is None or p["estado_atencion"] in CERRADOS:
            cerrados.append(reporte_id)
            continue
        a = p["asignacion"]
        if a and a["id"] not in vistas:
            quien = con.execute("SELECT coalesce(nullif(nombre, ''), usuario) FROM usuarios WHERE id = %s", (a["asignado_por"],)).fetchone()
            chocan.append({"id": p["id"], "asignacion": a["id"], "encargado": a["encargado"], "por": quien[0] if quien else "", "para": a["para"], "estado": a["estado"]})
            continue
        _crear_asignacion(con, p, usuario_id, cuadrilla, encargado, para, indicacion)
        listos.append(p["id"])
    return {"asignados": listos, "ya_asignados": chocan, "cerrados": cerrados, "encargado": encargado}


def devolver_a_la_cuadrilla(con, reporte_id, usuario_id, nota):
    """El operador miro la foto y falta algo: el lugar vuelve a la misma cuadrilla con lo que falta como indicacion."""
    p = leer_problema(con, reporte_id)
    if p is None:
        return None
    a = p["asignacion"]
    if not a or a["estado"] != "terminada":
        raise Conflicto("Este lugar ya no está por confirmar.")
    antes = _como_estaba(con, p)
    _poner_asignacion(con, a["id"], "pendiente", para=max(a["para"], hoy()), indicacion=nota[:280])
    _guardar(con, p, usuario_id, antes, "en_atencion", None, "Falta algo: " + nota + " Vuelve a " + a["encargado"] + ".")
    return p["id"]


def _soltar(con, p, a, motivo, nota):
    """El lugar vuelve solo a «Por atender» (sin novedades o cuenta desactivada). Lo firma el sistema."""
    antes = _como_estaba(con, p)
    _poner_asignacion(con, a["id"], "devuelta", motivo=motivo)
    _guardar(con, p, None, antes, "nuevo", None, "Automático: " + nota)


def soltar_cuadrilla(con, usuario_id):
    """La cuenta se desactiva, cambia de rol o se borra: lo que tenia pendiente vuelve a la Bandeja. Lo que ya termino se queda por confirmar."""
    filas = _cursor(con).execute("SELECT reporte_id, encargado FROM asignaciones WHERE cuadrilla_id = %s AND estado = 'pendiente' ORDER BY reporte_id",
                                 (usuario_id,)).fetchall()
    n = 0
    for f in filas:
        p = leer_problema(con, f["reporte_id"])
        a = p and p["asignacion"]
        if a and a["estado"] == "pendiente" and a["cuadrilla_id"] == usuario_id:
            _soltar(con, p, a, "cuenta_cerrada", "la cuenta de " + f["encargado"] + " se desactivó y el lugar volvió a la Bandeja.")
            n += 1
    return n


def mantener(con):
    """Lo que pasa solo con el tiempo: lo vencido sube a prioridad alta y lo que nadie atendio vuelve a la Bandeja. Se llama al abrir
    la Bandeja; si dos procesos llegan a la vez, lo hace uno."""
    if not con.execute("SELECT pg_try_advisory_xact_lock(hashtext('mcs-mantener'))").fetchone()[0]:
        return 0
    cur, cambios = _cursor(con), 0
    if CONFIG["avisos"]["vencido_sube_alta"]:
        for r in cur.execute("SELECT r.id, r.estado_atencion, " + repositorio.sql_plazo() + " AS plazo FROM reportes r WHERE r.principal_id IS NULL "
                             "AND r.prioridad <> 'alta' AND r.estado_calidad IS DISTINCT FROM 'descartar' AND " + repositorio.sql_vencido() +
                             " AND NOT EXISTS (SELECT 1 FROM historial_atencion h WHERE h.reporte_id = r.id AND h.usuario_id IS NULL "
                             "AND h.nota LIKE 'Automático: pasó el plazo%%') ORDER BY r.id LIMIT 500 FOR UPDATE SKIP LOCKED", ()).fetchall():
            repositorio._poner_prioridad(con, r["id"], r["estado_atencion"], "alta", "Automático: pasó el plazo de " + str(r["plazo"]) + " días")
            cambios += 1
    dias = CONFIG["cuadrillas"]["sin_novedades_dias"]
    if dias:
        for f in cur.execute("SELECT reporte_id, id, encargado FROM asignaciones WHERE estado = 'pendiente' AND para + %s < %s ORDER BY reporte_id LIMIT 500",
                             (dias, hoy())).fetchall():
            p = leer_problema(con, f["reporte_id"])
            a = p and p["asignacion"]
            if a and a["id"] == f["id"] and a["estado"] == "pendiente":
                _soltar(con, p, a, "sin_novedades", f["encargado"] + " no marcó nada en " + str(dias) + (" día" if dias == 1 else " días") + ". Volvió a la Bandeja.")
                cambios += 1
    if cambios:
        cache.olvidar("estadisticas")
    return cambios


# ---------- cuando cambia a que problema pertenece un reporte ----------
def mover_al_nuevo_principal(con, viejo, nuevo):
    """El reporte principal dejo de servir y otro toma su lugar: lo asignado, el pedido y las opiniones se van con el."""
    for tabla in ("asignaciones", "pedidos_primero"):
        con.execute("UPDATE " + tabla + " SET reporte_id = %s WHERE reporte_id = %s", (nuevo, viejo))
    con.execute("UPDATE opiniones_arreglo SET reporte_id = %s WHERE reporte_id = %s", (nuevo, viejo))


def reparar_asignaciones(con):
    """Despues de recalcular, un problema pudo quedar dentro de otro. Su asignacion pasa al principal; si ese ya tenia una, sobra."""
    sobra = "EXISTS (SELECT 1 FROM asignaciones o WHERE o.reporte_id = r.principal_id AND o.estado IN ('pendiente', 'terminada'))"
    con.execute("UPDATE asignaciones a SET estado = 'quitada', actualizada_en = now() FROM reportes r WHERE r.id = a.reporte_id "
                "AND r.principal_id IS NOT NULL AND a.estado IN ('pendiente', 'terminada') AND " + sobra)
    for reporte_id, principal_id in con.execute("SELECT a.reporte_id, r.principal_id FROM asignaciones a JOIN reportes r ON r.id = a.reporte_id "
                                                "WHERE r.principal_id IS NOT NULL AND a.estado IN ('pendiente', 'terminada') ORDER BY a.id").fetchall():
        if asignacion_viva(con, principal_id):
            con.execute("UPDATE asignaciones SET estado = 'quitada' WHERE reporte_id = %s AND estado IN ('pendiente', 'terminada')", (reporte_id,))
        else:
            con.execute("UPDATE asignaciones SET reporte_id = %s WHERE reporte_id = %s", (principal_id, reporte_id))
    # y al reves: lo que dejo de ser parte de un problema en atencion no se queda «en atencion» sin nadie que vaya
    con.execute("DELETE FROM pedidos_primero pp USING reportes r WHERE r.id = pp.reporte_id AND (r.principal_id IS NOT NULL OR r.estado_atencion <> 'nuevo')")


# ---------- las cuadrillas ----------
def ordenar_ruta(lugares, desde=None):
    """En que orden conviene pasar por los lugares: siempre al mas cercano, y despues se mejora moviendo paradas mientras el camino se
    acorte. Es distancia en linea recta: alcanza para una jornada y no depende de ningun servicio. Sin punto de partida, el primero
    de la lista se queda primero."""
    if len(lugares) < 2:
        return list(lugares)
    puntos = ([desde] if desde else []) + [(x["lat"], x["lon"]) for x in lugares]
    d = [[calidad.distancia_m(*a, *b) for b in puntos] for a in puntos]
    camino, faltan = [0], set(range(1, len(puntos)))
    while faltan:
        camino.append(min(faltan, key=lambda k: (d[camino[-1]][k], k)))
        faltan.remove(camino[-1])

    def largo(c):
        return sum(d[a][b] for a, b in zip(c, c[1:]))
    mejor = largo(camino)
    for _ in range(20 if len(camino) <= 26 else 0):
        candidatos = [camino[:i] + camino[i:j][::-1] + camino[j:] for i in range(1, len(camino) - 1) for j in range(i + 2, len(camino) + 1)]
        for i in range(1, len(camino)):
            resto = camino[:i] + camino[i + 1:]
            candidatos += [resto[:j] + [camino[i]] + resto[j:] for j in range(1, len(camino))]
        nuevo = min(candidatos, key=largo, default=camino)
        if largo(nuevo) > mejor - 1:
            break
        camino, mejor = nuevo, largo(nuevo)
    return [lugares[k - 1] for k in camino[1:]] if desde else [lugares[k] for k in camino]


# lo que se sabe de cada lugar para ir a verlo. Nada de quien lo reporto: ni su seudonimo ni cuantos reportes tiene
_LUGAR = ("SELECT a.id, a.reporte_id AS numero, a.cuadrilla_id, a.encargado, a.para, a.indicacion, a.estado, a.motivo, a.nota, a.actualizada_en, "
          "r.categoria, r.descripcion, r.direccion, r.referencia, z.nombre AS zona, r.lat, r.lon, r.prioridad, "
          "coalesce((SELECT array_agg(f.id ORDER BY f.orden) FROM fotos f WHERE f.reporte_id = r.id), '{}') AS fotos_ids, "
          "EXISTS (SELECT 1 FROM fotos_solucion s WHERE s.reporte_id = r.id) AS foto_solucion "
          "FROM asignaciones a JOIN reportes r ON r.id = a.reporte_id LEFT JOIN zonas z ON z.id = r.zona_id ")
_DE_HOY = "(a.estado = 'pendiente' OR (a.estado IN ('terminada', 'cerrada', 'no_se_pudo') AND a.actualizada_en >= %s))"
_URGENTE_PRIMERO = " ORDER BY greatest(a.para, %s), (r.prioridad = 'alta') DESC, r.recibido_en, a.id"


def _medianoche():
    return datetime.combine(hoy(), datetime.min.time(), LOJA).astimezone(timezone.utc)


def _en_orden(lugares):
    """Primero lo que falta para hoy, en orden de recorrido; despues lo de otros dias; al final lo que ya se marco."""
    dia = hoy()
    hechos = sorted((x for x in lugares if x["estado"] != "pendiente"), key=lambda x: x["actualizada_en"])
    pendientes = [x for x in lugares if x["estado"] == "pendiente"]
    ultimo = (hechos[-1]["lat"], hechos[-1]["lon"]) if hechos and hechos[-1]["actualizada_en"] >= _medianoche() else None
    de_hoy = ordenar_ruta([x for x in pendientes if x["para"] <= dia], ultimo)
    despues = [x for x in pendientes if x["para"] > dia]
    for x in lugares:
        x["hoy"] = x["estado"] != "pendiente" or x["para"] <= dia
        x["motivo"] = MOTIVOS.get(x["motivo"])
    return de_hoy + despues + hechos


def lugares_de(con, cuadrilla_id):
    """Los lugares de una cuadrilla: los que faltan y los que marco hoy."""
    filas = _cursor(con).execute(_LUGAR + "WHERE a.cuadrilla_id = %s AND " + _DE_HOY + _URGENTE_PRIMERO, (cuadrilla_id, _medianoche(), hoy())).fetchall()
    return _en_orden(filas)


def cuadrillas(con):
    """El dia de cada cuadrilla (y de las personas sin cuenta que tienen algo a su cargo)."""
    cur = _cursor(con)
    cuentas = cur.execute("SELECT id, coalesce(nullif(nombre, ''), usuario) AS nombre, area, ultimo_acceso FROM usuarios WHERE rol = 'cuadrilla' AND activo "
                          "ORDER BY nombre, id").fetchall()
    # tambien lo que termino otro dia y nadie ha confirmado todavia
    filas = cur.execute(_LUGAR + "WHERE (" + _DE_HOY + " OR a.estado = 'terminada')" + _URGENTE_PRIMERO, (_medianoche(), hoy())).fetchall()
    grupos = {("c", x["id"]): {**x, "con_cuenta": True, "lugares": []} for x in cuentas}
    for f in filas:
        clave = ("c", f["cuadrilla_id"]) if f["cuadrilla_id"] else ("p", f["encargado"].lower())
        if clave not in grupos:          # persona sin cuenta, o una cuadrilla desactivada que dejo algo por confirmar
            grupos[clave] = {"id": None, "nombre": f["encargado"], "area": "", "ultimo_acceso": None, "con_cuenta": False, "lugares": []}
        grupos[clave]["lugares"].append(f)
    for g in grupos.values():
        g["lugares"] = _en_orden(g["lugares"])
    return list(grupos.values())


def sugerir(con, reportes, para):
    """A quien conviene mandarle esos problemas: a la que se encarga de ese tipo, que tenga cupo ese dia y que ya vaya a pasar cerca."""
    cur = _cursor(con)
    problemas = cur.execute("SELECT id, categoria, lat, lon FROM reportes WHERE id = ANY(%s)", (list(reportes),)).fetchall()
    areas = {CONFIG["tipos"].get(p["categoria"], {}).get("atiende", "").strip().lower() for p in problemas} - {""}
    salida = []
    for c in cur.execute("SELECT id, coalesce(nullif(nombre, ''), usuario) AS nombre, area FROM usuarios WHERE rol = 'cuadrilla' AND activo ORDER BY nombre, id").fetchall():
        suyos = cur.execute("SELECT r.id, r.lat, r.lon, a.para FROM asignaciones a JOIN reportes r ON r.id = a.reporte_id WHERE a.cuadrilla_id = %s AND a.estado = 'pendiente' "
                            "AND r.id <> ALL(%s)", (c["id"], list(reportes))).fetchall()
        ese_dia = [s for s in suyos if (s["para"] <= para if para <= hoy() else s["para"] == para)]
        cerca = min((calidad.distancia_m(p["lat"], p["lon"], s["lat"], s["lon"]) for p in problemas for s in ese_dia), default=None)
        salida.append({**c, "ese_dia": len(ese_dia), "cerca_m": round(cerca) if cerca is not None else None,
                       "le_toca": bool(areas) and c["area"].strip().lower() in areas, "de_todo": not c["area"].strip()})
    maximo = CONFIG["cuadrillas"]["lugares_por_dia"]

    def puntos(c):
        lleno = c["ese_dia"] + len(problemas) > maximo
        paso = 0 if c["cerca_m"] is not None and c["cerca_m"] <= 800 else 1
        return (0 if c["le_toca"] else 1 if c["de_todo"] else 2, lleno, paso, c["ese_dia"])
    salida.sort(key=lambda c: (puntos(c), c["nombre"].lower()))
    for i, c in enumerate(salida):
        c["sugerida"] = i == 0 and (c["le_toca"] or c["de_todo"]) and len(salida) > 1
    return {"cuadrillas": salida, "maximo": maximo}


def gente_sin_cuenta(con):
    """Los ultimos nombres escritos a mano, para no volver a teclearlos."""
    return [x[0] for x in con.execute("SELECT encargado FROM asignaciones WHERE cuadrilla_id IS NULL AND creada_en > now() - interval '90 days' "
                                      "AND NOT EXISTS (SELECT 1 FROM usuarios u WHERE u.rol = 'cuadrilla' AND u.nombre = encargado) "
                                      "GROUP BY encargado ORDER BY max(creada_en) DESC LIMIT 6").fetchall()]


# ---------- lo que marca la cuadrilla ----------
def _mia(con, asignacion_id, usuario_id):
    """(problema bloqueado, asignacion) si es de esta cuadrilla; (None, None) si no existe o es de otra."""
    fila = con.execute("SELECT reporte_id FROM asignaciones WHERE id = %s AND cuadrilla_id = %s", (asignacion_id, usuario_id)).fetchone()
    p = leer_problema(con, fila[0]) if fila else None
    if p is None:
        return None, None
    return p, _cursor(con).execute("SELECT * FROM asignaciones WHERE id = %s AND cuadrilla_id = %s", (asignacion_id, usuario_id)).fetchone()


def _marcar(con, asignacion_id, usuario_id, estado_asignacion, estado, texto, motivo=None, nota=""):
    p, a = _mia(con, asignacion_id, usuario_id)
    if a is None:
        return None
    # el celular sin internet puede mandar lo mismo dos veces: la segunda no cambia nada
    if a["estado"] == estado_asignacion or (a["estado"] == "cerrada" and estado_asignacion == "terminada"):
        return {"estado": a["estado"], "repetido": True, "numero": p["id"]}
    viva = p["asignacion"]
    if (viva and viva["id"] != a["id"]) or (not viva and p["estado_atencion"] in CERRADOS):
        # mientras no tenia señal se lo pasaron a otra persona o se cerro: no se pierde lo que hizo, queda anotado
        _guardar(con, p, usuario_id, _como_estaba(con, p), p["estado_atencion"], None, a["encargado"] + " (ya no lo tenía a cargo): " + texto)
        return {"estado": "ya_no_tuyo", "numero": p["id"]}
    antes = _como_estaba(con, p)
    _poner_asignacion(con, a["id"], estado_asignacion, motivo=motivo, nota=nota[:280])
    _guardar(con, p, usuario_id, antes, estado, None, texto)
    return {"estado": estado_asignacion, "numero": p["id"]}


def terminar(con, asignacion_id, usuario_id, nota=""):
    cierra = CONFIG["cuadrillas"]["quien_cierra"] == "cuadrilla"
    return _marcar(con, asignacion_id, usuario_id, "cerrada" if cierra else "terminada", "resuelto" if cierra else "en_atencion",
                   "Trabajo terminado." + (" " + nota if nota else ""), nota=nota)


def no_se_pudo(con, asignacion_id, usuario_id, motivo, nota=""):
    return _marcar(con, asignacion_id, usuario_id, "no_se_pudo", "nuevo", "No se pudo: " + MOTIVOS[motivo] + "." + (" " + nota if nota else ""), motivo, nota)


def foto_de_mi_lugar(con, asignacion_id, usuario_id, foto_id):
    """La cuadrilla ve las fotos de los lugares que tiene a su cargo o que marco hoy; de ningun otro."""
    return con.execute("SELECT f.datos, f.clave_objeto FROM fotos f JOIN asignaciones a ON a.reporte_id = f.reporte_id "
                       "WHERE f.id = %s AND a.id = %s AND a.cuadrilla_id = %s AND " + _DE_HOY, (foto_id, asignacion_id, usuario_id, _medianoche())).fetchone()


# ---------- «poner primero» ----------
def pedidos(con):
    filas = _cursor(con).execute(
        "SELECT pp.reporte_id AS id, pp.motivo, pp.pedido_en, r.categoria, r.direccion, z.nombre AS zona, coalesce(nullif(u.nombre, ''), u.usuario, 'cuenta borrada') AS por "
        "FROM pedidos_primero pp JOIN reportes r ON r.id = pp.reporte_id LEFT JOIN zonas z ON z.id = r.zona_id LEFT JOIN usuarios u ON u.id = pp.usuario_id "
        "WHERE r.estado_atencion = 'nuevo' AND r.principal_id IS NULL ORDER BY pp.pedido_en").fetchall()
    for f in filas:
        f["texto"] = MOTIVOS_PRIMERO[f["motivo"]]
    return {"maximo": CONFIG["cuadrillas"]["pedidos_primero"], "datos": filas}


def poner_primero(con, reporte_id, usuario_id, motivo):
    con.execute("SELECT pg_advisory_xact_lock(hashtext('mcs-primero'))")          # para que dos pedidos a la vez no pasen del maximo
    p = leer_problema(con, reporte_id)
    if p is None:
        return None
    if p["estado_calidad"] == "descartar":
        raise Conflicto("Este reporte está descartado: no llega a la Bandeja.")
    if p["estado_atencion"] != "nuevo":
        raise Conflicto("Ya no hace falta: el Municipio " + ("lo está atendiendo." if p["estado_atencion"] == "en_atencion" else "ya lo cerró."))
    maximo = CONFIG["cuadrillas"]["pedidos_primero"]
    ya = [x["id"] for x in pedidos(con)["datos"]]
    if p["id"] not in ya and len(ya) >= maximo:
        raise Conflicto("Ya hay " + str(maximo) + (" caso" if maximo == 1 else " casos") + " primero. Quita uno o espera a que los atiendan.")
    con.execute("INSERT INTO pedidos_primero (reporte_id, usuario_id, motivo) VALUES (%s, %s, %s) ON CONFLICT (reporte_id) DO UPDATE "
                "SET motivo = EXCLUDED.motivo, usuario_id = EXCLUDED.usuario_id", (p["id"], usuario_id, motivo))
    return p["id"]


def quitar_primero(con, reporte_id):
    return con.execute("DELETE FROM pedidos_primero WHERE reporte_id = (SELECT coalesce(principal_id, id) FROM reportes WHERE id = %s)", (reporte_id,)).rowcount


# ---------- lo que ve quien reporto ----------
def tiempo_habitual(con, categoria, zona_id):
    """Cuantos dias suele tardar un problema de ese tipo: en esa parroquia si ya hay suficientes resueltos, o en toda la ciudad.
    None si todavia no hay con que decirlo: mejor callar que prometer."""
    g = CONFIG["gente"]
    if not g["decir_tiempo"]:
        return None
    clave = "estadisticas:tiempo:" + categoria + ":" + str(zona_id)
    guardado = cache.leer(clave)
    if guardado is None:
        fila = con.execute(
            "SELECT count(*) FILTER (WHERE r.zona_id = %(z)s), percentile_cont(0.5) WITHIN GROUP (ORDER BY " + DIAS_HASTA_RESOLVER + ") FILTER (WHERE r.zona_id = %(z)s), "
            "count(*), percentile_cont(0.5) WITHIN GROUP (ORDER BY " + DIAS_HASTA_RESOLVER + ") FROM reportes r WHERE r.principal_id IS NULL "
            "AND r.estado_atencion = 'resuelto' AND r.categoria = %(c)s AND r.estado_calidad IS DISTINCT FROM 'descartar' "
            "AND r.atencion_actualizada_en >= now() - interval '365 days'", {"z": zona_id, "c": categoria}).fetchone()
        guardado = {}
        for n, mediana, donde in ((fila[0], fila[1], "zona"), (fila[2], fila[3], "ciudad")):
            if n >= g["minimo_resueltos"] and mediana is not None:
                guardado = {"dias": max(1, round(mediana)), "donde": donde}
                break
        cache.guardar(clave, guardado, 600)
    return guardado or None


def opinar(con, reporte_id, participante_id, quedo_bien):
    """Quien lo reporto dice como quedo. Si varias personas distintas dicen que sigue igual, el problema se reabre solo."""
    if con.execute("SELECT 1 FROM reportes WHERE id = %s AND participante_id = %s", (reporte_id, participante_id)).fetchone() is None:
        return None
    p, g = leer_problema(con, reporte_id), CONFIG["gente"]
    if p["estado_atencion"] != "resuelto":
        raise Conflicto("El Municipio ya lo está viendo otra vez.")
    if p["atencion_actualizada_en"] and p["atencion_actualizada_en"] < datetime.now(timezone.utc) - timedelta(days=g["reabrir_dias"]):
        raise Conflicto("Ya pasó mucho tiempo desde el arreglo. Repórtalo otra vez.")
    con.execute("INSERT INTO opiniones_arreglo (reporte_id, participante_id, quedo_bien) VALUES (%s, %s, %s) ON CONFLICT (reporte_id, participante_id) "
                "DO UPDATE SET quedo_bien = EXCLUDED.quedo_bien, opinado_en = now()", (p["id"], participante_id, quedo_bien))
    if quedo_bien or not g["reabrir_personas"]:
        return {"reabierto": False}
    # cuentan conexiones distintas, no codigos: quien se invento varios vecinos no puede reabrir un caso solo
    dicen, son = con.execute("SELECT count(DISTINCT coalesce(r.red, r.participante_id)) FILTER (WHERE o.reporte_id IS NOT NULL), count(DISTINCT coalesce(r.red, r.participante_id)) "
                             "FROM reportes r LEFT JOIN opiniones_arreglo o ON o.reporte_id = %s AND o.participante_id = r.participante_id AND NOT o.quedo_bien "
                             "WHERE (r.id = %s OR r.principal_id = %s) AND r.estado_calidad IS DISTINCT FROM 'descartar'", (p["id"], p["id"], p["id"])).fetchone()
    if dicen < min(g["reabrir_personas"], max(1, son)):
        return {"reabierto": False}
    _guardar(con, p, None, _como_estaba(con, p), "nuevo", None,
             "Automático: " + ("1 persona dijo que sigue igual" if dicen == 1 else str(dicen) + " personas " + SIGUE_IGUAL) + ". Se reabrió.")
    return {"reabierto": True}


def detalle(con, fila):
    """Lo que el operador ve en el detalle ademas del reporte: cuanto lleva, a quien esta asignado, si alguien pidio ponerlo primero y
    que dijo la gente del arreglo."""
    principal = fila.get("principal_id") or fila["id"]
    extra = _para_la_bandeja(_cursor(con).execute(_con_plazos(_BANDEJA + " WHERE r.id = %s"), (principal,)).fetchone())
    for k in ("dias", "plazo", "vencido", "vence_en", "sin_tocar", "reabierto", "asignacion", "volvio", "primero"):
        fila[k] = extra[k]
    fila["opiniones"] = _cursor(con).execute("SELECT count(*) FILTER (WHERE quedo_bien)::int AS bien, count(*) FILTER (WHERE NOT quedo_bien)::int AS igual "
                                             "FROM opiniones_arreglo WHERE reporte_id = %s", (principal,)).fetchone()
    # varios de los que lo confirman llegaron juntos desde una misma conexion: el operador lo sabe antes de mandar a alguien
    fila["misma_conexion"] = _cursor(con).execute("SELECT r.red_dudosa OR " + CONFIRMACIONES + " - " + firmes() + " >= 3 AS si FROM reportes r WHERE r.id = %s",
                                                  (principal,)).fetchone()["si"]
    return fila


def encargados(con, ids):
    """Quien tuvo a su cargo cada problema (la ultima asignacion), para el informe."""
    return dict(con.execute("SELECT DISTINCT ON (reporte_id) reporte_id, encargado FROM asignaciones WHERE reporte_id = ANY(%s) AND estado <> 'quitada' "
                            "ORDER BY reporte_id, id DESC", (list(ids),)).fetchall())
