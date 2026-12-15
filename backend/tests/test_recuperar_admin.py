# Recuperacion del administrador desde la base de datos (version 6.2): solo quien tiene acceso a la base puede pedirla
import psycopg

from backend.tests.conftest import URL

CLAVE = "Faro-del-Zamora-2026"


def _pedir(usuario="temp-admin-sos", clave=CLAVE, hace=None):
    """Lo que escribe a mano quien administra la base (en Azure: psql, pgAdmin o DBeaver)."""
    with psycopg.connect(URL) as con:
        if hace:
            con.execute("INSERT INTO recuperaciones_admin (usuario, clave_temporal, creada_en) VALUES (%s, %s, now() - %s::interval)",
                        (usuario, clave, hace))
        else:
            con.execute("INSERT INTO recuperaciones_admin (usuario, clave_temporal) VALUES (%s, %s)", (usuario, clave))


def _limpiar():
    with psycopg.connect(URL) as con:
        con.execute("DELETE FROM recuperaciones_admin WHERE usuario LIKE 'temp-%' OR usuario = ''")
        con.execute("DELETE FROM usuarios WHERE usuario LIKE 'temp-%'")


def _ingresar(c, clave=CLAVE, usuario="temp-admin-sos"):
    return c.post("/api/v1/auth/ingresar", json={"usuario": usuario, "clave": clave})


def test_crea_la_cuenta_al_ingresar_sin_reiniciar_y_borra_la_clave_en_texto(anonimo):
    _limpiar()
    _pedir(usuario="Temp-Admin-SOS")
    r = _ingresar(anonimo)
    assert r.status_code == 200 and r.json()["rol"] == "administrador" and r.json()["debe_cambiar_clave"] is True
    with psycopg.connect(URL) as con:
        fila = con.execute("SELECT clave_temporal, aplicada_en, resultado FROM recuperaciones_admin WHERE lower(usuario) = 'temp-admin-sos'").fetchone()
        detalle = con.execute("SELECT detalle FROM eventos WHERE accion = 'admin_recuperado' ORDER BY id DESC LIMIT 1").fetchone()[0]
    assert fila[0] is None and fila[1] is not None and fila[2] == "creada"      # la clave en texto ya no esta en la base
    assert "temp-admin-sos" in detalle and CLAVE not in detalle


def test_recupera_una_cuenta_bloqueada_inactiva_o_sin_rol_de_admin(admin, anonimo):
    _limpiar()
    assert admin.post("/api/v1/usuarios", json={"usuario": "temp-admin-sos", "nombre": "Olvidadizo", "rol": "visualizador"}).status_code == 201
    with psycopg.connect(URL) as con:
        con.execute("UPDATE usuarios SET activo = false, bloqueado_hasta = now() + interval '1 hour', intentos_fallidos = 9 "
                    "WHERE usuario = 'temp-admin-sos'")
    _pedir()
    r = _ingresar(anonimo)
    assert r.status_code == 200 and r.json()["rol"] == "administrador" and r.json()["debe_cambiar_clave"] is True


def test_se_aplica_una_sola_vez(anonimo):
    _limpiar()
    _pedir()
    _ingresar(anonimo)
    nueva = "Puerta-de-la-Ciudad-77"
    assert anonimo.post("/api/v1/auth/clave", json={"actual": CLAVE, "nueva": nueva}, headers={"x-mcs": "1"}).status_code == 200
    assert _ingresar(anonimo).status_code == 401                 # la temporal ya no sirve
    assert _ingresar(anonimo, nueva).status_code == 200


def test_claves_debiles_y_solicitudes_viejas_no_se_aplican_y_no_dejan_la_clave(anonimo):
    _limpiar()
    _pedir(clave="corta")
    _pedir(usuario="temp-admin-viejo", hace="25 hours")
    assert _ingresar(anonimo, "corta").status_code == 401
    with psycopg.connect(URL) as con:
        filas = dict(con.execute("SELECT usuario, resultado FROM recuperaciones_admin WHERE usuario LIKE 'temp-%'").fetchall())
        en_texto = con.execute("SELECT count(*) FROM recuperaciones_admin WHERE clave_temporal IS NOT NULL").fetchone()[0]
        cuentas = con.execute("SELECT count(*) FROM usuarios WHERE usuario IN ('temp-admin-sos', 'temp-admin-viejo')").fetchone()[0]
    assert filas["temp-admin-sos"].startswith("invalida") and filas["temp-admin-viejo"] == "vencida"
    assert en_texto == 0 and cuentas == 0


def test_seguridad_avisa_si_hubo_una_recuperacion_reciente(admin, anonimo):
    _limpiar()
    _pedir()
    _ingresar(anonimo)
    puntos = {p["nombre"]: p for p in admin.get("/api/v1/seguridad").json()["puntos"]}
    assert puntos["Recuperación de administrador"]["nivel"] == "aviso"
    _limpiar()
