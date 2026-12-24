"""Cuentas del equipo: contrasenas (scrypt), sesiones firmadas (JWT) guardadas en la base, bloqueo por intentos y primera cuenta.

Donde viven las contrasenas: en la tabla "usuarios" solo se guarda su huella scrypt (con sal al azar); nadie, ni el
administrador, puede leerlas. El administrador crea cuentas con una clave temporal que el servidor inventa y muestra una
sola vez; la persona la cambia al entrar. La primera cuenta sale de las variables ADMIN_USUARIO y ADMIN_CLAVE_INICIAL.
"""
import base64
import hashlib
import hmac
import secrets
import string
import time
import uuid
from datetime import datetime, timedelta, timezone

import jwt
from psycopg.rows import dict_row

from backend import config
from backend.seguridad import huella, llave_sesion

ROLES = ("visualizador", "operador", "cuadrilla", "administrador")
NOMBRE_ROL = {"visualizador": "Visualizador de datos", "operador": "Operador municipal", "cuadrilla": "Cuadrilla", "administrador": "Administrador"}
C = config.CUENTAS
COOKIE = "mcs_sesion"
ALGORITMO = "HS256"

# scrypt: costo de memoria y tiempo para que probar claves a ciegas sea muy lento (16 MB y ~50 ms por intento)
N, R, P, LARGO = 2 ** 14, 8, 1, 32

# claves demasiado comunes (ademas de la regla de largo minimo)
COMUNES = {"123456789012", "contraseña123", "contrasena123", "password1234", "passwordpassword", "qwertyuiop12",
           "administrador", "administrador1", "utpl12345678", "loja12345678", "mcsloja12345", "000000000000",
           "111111111111", "abcdefghijkl", "123456123456", "iloveyou1234", "bienvenido123", "cambiame1234"}


def hash_clave(clave):
    sal = secrets.token_bytes(16)
    resultado = hashlib.scrypt(clave.encode("utf-8"), salt=sal, n=N, r=R, p=P, dklen=LARGO)
    return "scrypt$%d$%d$%d$%s$%s" % (N, R, P, base64.b64encode(sal).decode(), base64.b64encode(resultado).decode())


def verificar_clave(clave, guardada):
    try:
        _, n, r, p, sal, valor = guardada.split("$")
        calculado = hashlib.scrypt(clave.encode("utf-8"), salt=base64.b64decode(sal), n=int(n), r=int(r), p=int(p),
                                   dklen=len(base64.b64decode(valor)))
        return hmac.compare_digest(calculado, base64.b64decode(valor))
    except Exception:
        return False


# huella falsa para gastar el mismo tiempo cuando el usuario no existe (asi no se puede saber que cuentas existen)
_HUELLA_FALSA = hash_clave(secrets.token_urlsafe(16))


def problema_de_clave(clave, usuario=""):
    """Devuelve el motivo por el que una clave nueva no sirve, o "" si esta bien."""
    minimo = C["clave_minima"]
    if len(clave) < minimo:
        return "La contraseña debe tener al menos " + str(minimo) + " caracteres (puede ser una frase)."
    if len(clave) > 128:
        return "La contraseña es demasiado larga (máximo 128)."
    if len(set(clave)) < 6:
        return "La contraseña repite demasiado los mismos caracteres."
    if clave.lower() in COMUNES:
        return "Esa contraseña es demasiado común."
    if usuario and usuario.lower() in clave.lower():
        return "La contraseña no puede contener tu nombre de usuario."
    return ""


def clave_temporal():
    """16 caracteres sin letras que se confundan (0/O, 1/l); se muestra una sola vez y se cambia al entrar."""
    letras = "".join(c for c in string.ascii_letters + string.digits if c not in "0O1lI")
    return "-".join("".join(secrets.choice(letras) for _ in range(4)) for _ in range(4))


# ---------- usuarios ----------
CAMPOS_USUARIO = "id, usuario, nombre, rol, area, activo, debe_cambiar_clave, creado_en, ultimo_acceso, " \
                 "(SELECT count(*) FROM intentos_acceso i WHERE i.usuario_id = usuarios.id AND i.hasta > now())::int AS conexiones_frenadas"


def listar_usuarios(con):
    return con.cursor(row_factory=dict_row).execute("SELECT " + CAMPOS_USUARIO + " FROM usuarios ORDER BY rol, usuario").fetchall()


def obtener_usuario(con, usuario_id):
    return con.cursor(row_factory=dict_row).execute("SELECT " + CAMPOS_USUARIO + " FROM usuarios WHERE id = %s", (usuario_id,)).fetchone()


def crear_usuario(con, usuario, nombre, rol, clave=None, debe_cambiar=True, area=""):
    """Crea la cuenta y devuelve (fila, clave_temporal). Si no se da clave, el servidor inventa una temporal."""
    temporal = None
    if clave is None:
        clave = temporal = clave_temporal()
    fila = con.cursor(row_factory=dict_row).execute(
        "INSERT INTO usuarios (usuario, nombre, rol, clave_hash, debe_cambiar_clave, area) VALUES (%s, %s, %s, %s, %s, %s) "
        "RETURNING " + CAMPOS_USUARIO, (usuario.lower(), nombre, rol, hash_clave(clave), debe_cambiar, area)).fetchone()
    return fila, temporal


def administradores_activos(con, excepto=None):
    return con.execute("SELECT count(*) FROM usuarios WHERE rol = 'administrador' AND activo AND id <> %s",
                       (excepto or 0,)).fetchone()[0]


def crear_admin_inicial(con):
    """Si la base no tiene ninguna cuenta y estan ADMIN_USUARIO y ADMIN_CLAVE_INICIAL, crea el primer administrador."""
    # con varios procesos arrancando a la vez, solo uno la crea (los demas esperan y ven que ya existe)
    con.execute("SELECT pg_advisory_xact_lock(hashtext('mcs-admin-inicial'))")
    if con.execute("SELECT 1 FROM usuarios LIMIT 1").fetchone():
        return None
    if not config.ADMIN_USUARIO or not config.ADMIN_CLAVE_INICIAL:
        return None
    if problema_de_clave(config.ADMIN_CLAVE_INICIAL, config.ADMIN_USUARIO):
        return None
    fila, _ = crear_usuario(con, config.ADMIN_USUARIO, "Administrador", "administrador", config.ADMIN_CLAVE_INICIAL, debe_cambiar=True)
    return fila


def aplicar_recuperaciones(con, usuario=None):
    """Recuperacion del administrador desde la base de datos (guia docs/guias/RECUPERAR_ADMIN.md).
    Quien tiene acceso a la base escribe:  INSERT INTO recuperaciones_admin (usuario, clave_temporal) VALUES ('emilio', '...');
    El servidor la aplica al encender o al siguiente intento de ingreso de esa cuenta: la clave pasa a ser temporal (se cambia
    al entrar), la cuenta queda activa, desbloqueada y con rol de administrador, y la clave en texto se borra de la base.
    Devuelve [(usuario, resultado)]; resultado: "restablecida", "creada", "invalida" o "vencida"."""
    con.execute("SELECT pg_advisory_xact_lock(hashtext('mcs-admin-inicial'))")
    # una solicitud olvidada no deja la clave en texto para siempre: a las 24 h se borra sin aplicarse
    con.execute("UPDATE recuperaciones_admin SET clave_temporal = NULL, aplicada_en = now(), resultado = 'vencida' "
                "WHERE aplicada_en IS NULL AND creada_en < now() - interval '24 hours'")
    filtro, args = ("AND lower(usuario) = %s", (usuario.lower(),)) if usuario else ("", ())
    pendientes = con.execute("SELECT id, lower(trim(usuario)), coalesce(clave_temporal, '') FROM recuperaciones_admin "
                             "WHERE aplicada_en IS NULL " + filtro + " ORDER BY id", args).fetchall()
    hechas = []
    for rid, nombre, clave in pendientes:
        problema = problema_de_clave(clave, nombre) if nombre else "falta el usuario"
        if problema:
            resultado, usuario_id = "invalida", None
        else:
            fila = con.execute("SELECT id FROM usuarios WHERE usuario = %s", (nombre,)).fetchone()
            if fila:
                con.execute("UPDATE usuarios SET rol = 'administrador', activo = true WHERE id = %s", (fila[0],))
                cambiar_clave(con, fila[0], clave, debe_cambiar=True)   # tambien desbloquea y cierra sus sesiones
                resultado, usuario_id = "restablecida", fila[0]
            else:
                nueva, _ = crear_usuario(con, nombre, "Administrador", "administrador", clave, debe_cambiar=True)
                resultado, usuario_id = "creada", nueva["id"]
        con.execute("UPDATE recuperaciones_admin SET clave_temporal = NULL, aplicada_en = now(), resultado = %s WHERE id = %s",
                    (resultado + (": " + problema if resultado == "invalida" else ""), rid))
        con.execute("INSERT INTO eventos (rol, accion, detalle, ip, usuario_id) VALUES ('sistema', 'admin_recuperado', %s, '', %s)",
                    ("Recuperacion desde la base de datos: cuenta " + (nombre or "?") + " " + resultado, usuario_id))
        hechas.append((nombre, resultado))
    return hechas


def cambiar_clave(con, usuario_id, nueva, debe_cambiar=False):
    """Sube la "version" de la clave: todas las sesiones abiertas con la clave anterior dejan de valer."""
    con.execute("UPDATE usuarios SET clave_hash = %s, clave_version = clave_version + 1, debe_cambiar_clave = %s WHERE id = %s",
                (hash_clave(nueva), debe_cambiar, usuario_id))
    con.execute("DELETE FROM intentos_acceso WHERE usuario_id = %s", (usuario_id,))
    revocar_sesiones(con, usuario_id)


# ---------- sesiones ----------
def _ahora():
    return datetime.now(timezone.utc)


def crear_token(con, fila, ip):
    jti = uuid.uuid4().hex
    # la cuadrilla entra en la mañana y trabaja todo el dia en la calle, a ratos sin señal: su sesion dura la jornada
    vence = _ahora() + timedelta(hours=C["sesion_horas_cuadrilla"] if fila["rol"] == "cuadrilla" else C["sesion_horas"])
    con.execute("INSERT INTO sesiones (jti, usuario_id, vence_en, ip_huella) VALUES (%s, %s, %s, %s)",
                (jti, fila["id"], vence, huella(ip)))
    datos = {"sub": str(fila["id"]), "rol": fila["rol"], "cv": fila["clave_version"], "jti": jti,
             "iat": int(time.time()), "exp": int(vence.timestamp()), "iss": "mcs-loja"}
    return jwt.encode(datos, llave_sesion(), algorithm=ALGORITMO), vence


def leer_token(token):
    """Solo HS256 con nuestra llave: un token "alg=none" o firmado con otra llave se rechaza."""
    try:
        return jwt.decode(token, llave_sesion(), algorithms=[ALGORITMO], issuer="mcs-loja",
                          options={"require": ["sub", "jti", "exp", "iat", "cv", "rol"]})
    except Exception:
        return None


def _anotar_fallo(cur, usuario_id, red):
    """Una clave mala desde esa conexion. A las intentos_max seguidas, esa conexion espera bloqueo_minutos para esa cuenta."""
    fallos = cur.execute("""INSERT INTO intentos_acceso (usuario_id, red, fallos, en_la_hora) VALUES (%s, %s, 1, 1)
                            ON CONFLICT (usuario_id, red) DO UPDATE SET fallos = intentos_acceso.fallos + 1,
                                en_la_hora = CASE WHEN intentos_acceso.desde > now() - interval '1 hour' THEN intentos_acceso.en_la_hora + 1 ELSE 1 END,
                                desde = CASE WHEN intentos_acceso.desde > now() - interval '1 hour' THEN intentos_acceso.desde ELSE now() END
                            RETURNING fallos""", (usuario_id, red)).fetchone()["fallos"]
    if fallos < C["intentos_max"]:
        return False
    cur.execute("UPDATE intentos_acceso SET fallos = 0, hasta = now() + make_interval(mins => %s) WHERE usuario_id = %s AND red = %s",
                (C["bloqueo_minutos"], usuario_id, red))
    return True


def _frenada(cur, usuario_id, red):
    """True si esta conexion tiene que esperar. Lo normal es que solo se frene quien falla. Si prueban claves de una cuenta desde muchas
    conexiones a la vez, durante esa hora entran solo las conexiones desde las que esa cuenta ya habia entrado."""
    fila = cur.execute("""SELECT coalesce(bool_or(red = %(red)s AND hasta > now()), false) AS esta,
                                 coalesce(sum(en_la_hora) FILTER (WHERE desde > now() - interval '1 hour'), 0) AS en_total
                          FROM intentos_acceso WHERE usuario_id = %(id)s""", {"id": usuario_id, "red": red}).fetchone()
    if fila["esta"]:
        return True
    if fila["en_total"] < C["intentos_max"] * 10:
        return False
    return cur.execute("SELECT 1 FROM sesiones WHERE usuario_id = %s AND ip_huella = %s LIMIT 1", (usuario_id, red)).fetchone() is None


def olvidar_intentos(con):
    return con.execute("DELETE FROM intentos_acceso WHERE desde < now() - interval '1 day' AND (hasta IS NULL OR hasta < now())").rowcount


def iniciar_sesion(con, usuario, clave, ip):
    """Devuelve (token, vence, fila) o (None, motivo, None). Siempre gasta el mismo tiempo, exista o no la cuenta."""
    cur, red = con.cursor(row_factory=dict_row), huella(ip)
    fila = cur.execute("SELECT id, usuario, nombre, rol, area, clave_hash, clave_version, activo, debe_cambiar_clave "
                       "FROM usuarios WHERE lower(usuario) = lower(%s)", (usuario,)).fetchone()
    if fila is None:
        verificar_clave(clave, _HUELLA_FALSA)
        return None, "credenciales", None
    if _frenada(cur, fila["id"], red):
        verificar_clave(clave, _HUELLA_FALSA)
        return None, "bloqueada", None
    if not verificar_clave(clave, fila["clave_hash"]):
        return None, ("bloqueada" if _anotar_fallo(cur, fila["id"], red) else "credenciales"), None
    if not fila["activo"]:
        return None, "credenciales", None
    cur.execute("DELETE FROM intentos_acceso WHERE usuario_id = %s AND red = %s", (fila["id"], red))
    cur.execute("UPDATE usuarios SET ultimo_acceso = now() WHERE id = %s", (fila["id"],))
    token, vence = crear_token(con, fila, ip)
    return token, vence, fila


def usuario_de_token(con, token):
    """Comprueba firma, vencimiento, sesion viva, inactividad, cuenta activa y version de clave. Devuelve la fila o None."""
    datos = leer_token(token) if token else None
    if not datos:
        return None
    fila = con.cursor(row_factory=dict_row).execute(
        """SELECT u.id, u.usuario, u.nombre, u.rol, u.area, u.debe_cambiar_clave, u.clave_version, s.jti
           FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
           WHERE s.jti = %s AND NOT s.revocada AND s.vence_en > now() AND u.activo
             AND (u.rol = 'cuadrilla' OR s.ultima_actividad > now() - make_interval(mins => %s))""",
        (datos["jti"], C["inactividad_minutos"])).fetchone()
    if fila is None or str(fila["id"]) != datos["sub"] or fila["clave_version"] != datos["cv"] or fila["rol"] != datos["rol"]:
        return None
    # se anota la actividad como mucho una vez por minuto (menos escrituras en la base)
    con.execute("UPDATE sesiones SET ultima_actividad = now() WHERE jti = %s AND ultima_actividad < now() - interval '1 minute'",
                (datos["jti"],))
    return fila


def cerrar_sesion(con, jti):
    con.execute("UPDATE sesiones SET revocada = true WHERE jti = %s", (jti,))


def revocar_sesiones(con, usuario_id):
    con.execute("UPDATE sesiones SET revocada = true WHERE usuario_id = %s AND NOT revocada", (usuario_id,))


def limpiar_sesiones(con):
    return con.execute("DELETE FROM sesiones WHERE vence_en < now() - make_interval(days => %s)",
                       (config.CONFIG["retencion"]["sesiones_dias"],)).rowcount


if __name__ == "__main__":
    # Crear una cuenta desde la terminal (por ejemplo si se olvido la clave del unico administrador):
    #   python -m backend.cuentas crear USUARIO administrador "Nombre"
    import sys

    import psycopg

    if len(sys.argv) >= 4 and sys.argv[1] == "crear" and sys.argv[3] in ROLES:
        with psycopg.connect(config.DATABASE_URL) as conexion_cli:
            existente = conexion_cli.execute("SELECT id FROM usuarios WHERE lower(usuario) = lower(%s)", (sys.argv[2],)).fetchone()
            if existente:
                temporal = clave_temporal()
                cambiar_clave(conexion_cli, existente[0], temporal, debe_cambiar=True)
                conexion_cli.execute("UPDATE usuarios SET activo = true, rol = %s WHERE id = %s", (sys.argv[3], existente[0]))
            else:
                _, temporal = crear_usuario(conexion_cli, sys.argv[2], sys.argv[4] if len(sys.argv) > 4 else "", sys.argv[3])
        print("Cuenta lista. Clave temporal (se pide cambiarla al entrar):", temporal)
    else:
        print('Uso: python -m backend.cuentas crear USUARIO visualizador|operador|cuadrilla|administrador ["Nombre"]')
