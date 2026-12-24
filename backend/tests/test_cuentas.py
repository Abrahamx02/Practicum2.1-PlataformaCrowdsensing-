# Cuentas del equipo: ingreso, clave temporal, politica de claves, bloqueo, sesiones, cookie y proteccion CSRF
import time

import jwt
import psycopg
from fastapi.testclient import TestClient

from backend import cuentas
from backend.main import app
from backend.seguridad import llave_sesion
from backend.tests.conftest import CLAVES, URL, USUARIOS, entrar_como


def _cuenta_temporal(admin, rol="visualizador", nombre="temp-uno"):
    r = admin.post("/api/v1/usuarios", json={"usuario": nombre, "nombre": "Temporal", "rol": rol})
    assert r.status_code == 201, r.text
    return r.json()["cuenta"]["id"], r.json()["clave_temporal"]


def test_ingreso_correcto_da_cookie_httponly_y_no_devuelve_el_token(anonimo):
    r = anonimo.post("/api/v1/auth/ingresar", json={"usuario": USUARIOS["visualizador"], "clave": CLAVES["visualizador"]})
    assert r.status_code == 200 and r.json()["rol"] == "visualizador" and "ver_datos" in r.json()["permisos"]
    cookie = r.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=strict" in cookie and "path=/api/v1" in cookie
    assert "token" not in r.text and cuentas.COOKIE not in r.text


def test_mensaje_igual_si_el_usuario_no_existe_o_la_clave_es_mala(anonimo):
    malo = anonimo.post("/api/v1/auth/ingresar", json={"usuario": USUARIOS["operador"], "clave": "no-es-la-clave-123"})
    nadie = anonimo.post("/api/v1/auth/ingresar", json={"usuario": "no-existe-nadie", "clave": "no-es-la-clave-123"})
    assert malo.status_code == nadie.status_code == 401
    assert malo.json()["error"]["mensaje"] == nadie.json()["error"]["mensaje"]


def test_la_cuenta_se_bloquea_tras_cinco_claves_malas(admin, anonimo):
    _, temporal = _cuenta_temporal(admin, nombre="temp-bloqueo")
    for _ in range(5):
        anonimo.post("/api/v1/auth/ingresar", json={"usuario": "temp-bloqueo", "clave": "mala-mala-mala-1"})
    correcta = anonimo.post("/api/v1/auth/ingresar", json={"usuario": "temp-bloqueo", "clave": temporal})
    assert correcta.status_code == 401              # bloqueada aunque ahora la clave sea la correcta
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT i.hasta > now() FROM intentos_acceso i JOIN usuarios u ON u.id = i.usuario_id WHERE u.usuario = 'temp-bloqueo'").fetchone()[0]


def test_limite_de_ingresos_por_minuto(anonimo):
    codigos = [anonimo.post("/api/v1/auth/ingresar", json={"usuario": "x" * 5, "clave": "y" * 12}).status_code for _ in range(12)]
    assert codigos.count(429) >= 2


def test_cuenta_nueva_debe_cambiar_la_clave_antes_de_hacer_algo(admin):
    _, temporal = _cuenta_temporal(admin, "visualizador", "temp-nueva")
    c = TestClient(app)
    perfil = c.post("/api/v1/auth/ingresar", json={"usuario": "temp-nueva", "clave": temporal}).json()
    assert perfil["debe_cambiar_clave"] is True
    assert c.get("/api/v1/estadisticas").status_code == 403
    debil = c.post("/api/v1/auth/clave", json={"actual": temporal, "nueva": "corta"}, headers={"x-mcs": "1"})
    assert debil.status_code == 422
    con_usuario = c.post("/api/v1/auth/clave", json={"actual": temporal, "nueva": "mi-usuario-temp-nueva-x"}, headers={"x-mcs": "1"})
    assert con_usuario.status_code == 422
    bien = c.post("/api/v1/auth/clave", json={"actual": temporal, "nueva": "Una frase larga y segura 26"}, headers={"x-mcs": "1"})
    assert bien.status_code == 200
    assert c.get("/api/v1/estadisticas").status_code == 200       # la misma sesion sigue, ya con la clave nueva


def test_cambiar_la_clave_cierra_las_otras_sesiones(admin):
    _, temporal = _cuenta_temporal(admin, "operador", "temp-sesiones")
    a, b = TestClient(app), TestClient(app)
    for c in (a, b):
        c.post("/api/v1/auth/ingresar", json={"usuario": "temp-sesiones", "clave": temporal})
    a.post("/api/v1/auth/clave", json={"actual": temporal, "nueva": "Otra frase larga y segura 26"}, headers={"x-mcs": "1"})
    assert a.get("/api/v1/auth/yo").status_code == 200
    assert b.get("/api/v1/auth/yo").status_code == 401
    # el panel pregunta por la sesion sin recibir 401: la consola del navegador queda limpia
    assert a.get("/api/v1/auth/estado").json()["sesion"] is True
    sin = b.get("/api/v1/auth/estado")
    assert sin.status_code == 200 and sin.json() == {"sesion": False}
    assert TestClient(app).get("/api/v1/auth/estado").json() == {"sesion": False}


def test_salir_anula_la_sesion_aunque_se_guarde_la_cookie():
    c = entrar_como("visualizador")
    cookie = c.cookies.get(cuentas.COOKIE)
    assert c.post("/api/v1/auth/salir").status_code == 200
    copia = TestClient(app)
    copia.cookies.set(cuentas.COOKIE, cookie, path="/api/v1")
    assert copia.get("/api/v1/auth/yo").status_code == 401


def test_sin_cabecera_x_mcs_no_se_aceptan_cambios_con_la_cookie():
    c = entrar_como("operador")
    del c.headers["x-mcs"]
    r = c.post("/api/v1/auth/salir")
    assert r.status_code == 403 and "X-MCS" in r.json()["error"]["mensaje"]
    assert c.get("/api/v1/auth/yo").status_code == 200          # leer si se puede (GET no cambia nada)


def test_tokens_falsificados_se_rechazan(anonimo):
    ahora = int(time.time())
    base = {"sub": "1", "rol": "administrador", "cv": 1, "jti": "x" * 32, "iat": ahora, "exp": ahora + 3600, "iss": "mcs-loja"}
    falsos = [jwt.encode(base, "otra-llave-cualquiera-de-32-caracteres!!", algorithm="HS256"),
              jwt.encode(base, None, algorithm="none") if hasattr(jwt, "encode") else "",
              jwt.encode({**base, "exp": ahora - 10}, llave_sesion(), algorithm="HS256"),
              jwt.encode(base, llave_sesion(), algorithm="HS256"),          # bien firmado pero sin sesion real en la base
              "basura.basura.basura"]
    for falso in falsos:
        r = anonimo.get("/api/v1/auth/yo", headers={"Authorization": "Bearer " + falso})
        assert r.status_code == 401, falso


def test_desactivar_una_cuenta_la_saca_al_instante(admin):
    cuenta_id, temporal = _cuenta_temporal(admin, "visualizador", "temp-fuera")
    c = TestClient(app)
    c.post("/api/v1/auth/ingresar", json={"usuario": "temp-fuera", "clave": temporal})
    assert admin.patch("/api/v1/usuarios/" + str(cuenta_id), json={"activo": False}).status_code == 200
    assert c.get("/api/v1/auth/yo").status_code == 401
    assert c.post("/api/v1/auth/ingresar", json={"usuario": "temp-fuera", "clave": temporal}).status_code == 401


def test_cambiar_el_rol_cierra_sus_sesiones(admin):
    cuenta_id, temporal = _cuenta_temporal(admin, "visualizador", "temp-rol")
    c = TestClient(app)
    c.post("/api/v1/auth/ingresar", json={"usuario": "temp-rol", "clave": temporal})
    admin.patch("/api/v1/usuarios/" + str(cuenta_id), json={"rol": "administrador"})
    assert c.get("/api/v1/auth/yo").status_code == 401


def test_restablecer_clave_da_una_temporal_nueva(admin):
    cuenta_id, vieja = _cuenta_temporal(admin, "operador", "temp-olvido")
    nueva = admin.post("/api/v1/usuarios/" + str(cuenta_id) + "/restablecer").json()["clave_temporal"]
    c = TestClient(app)
    assert c.post("/api/v1/auth/ingresar", json={"usuario": "temp-olvido", "clave": vieja}).status_code == 401
    assert c.post("/api/v1/auth/ingresar", json={"usuario": "temp-olvido", "clave": nueva}).json()["debe_cambiar_clave"] is True


def test_siempre_queda_un_administrador(admin):
    yo = admin.get("/api/v1/auth/yo").json()
    with psycopg.connect(URL) as con:
        mi_id = con.execute("SELECT id FROM usuarios WHERE usuario = %s", (yo["usuario"],)).fetchone()[0]
        otros = con.execute("SELECT count(*) FROM usuarios WHERE rol = 'administrador' AND activo AND id <> %s", (mi_id,)).fetchone()[0]
    if otros == 0:
        assert admin.patch("/api/v1/usuarios/" + str(mi_id), json={"rol": "visualizador"}).status_code == 409
    assert admin.delete("/api/v1/usuarios/" + str(mi_id)).status_code == 409


def test_usuario_repetido_o_invalido(admin):
    _cuenta_temporal(admin, nombre="temp-repetido")
    assert admin.post("/api/v1/usuarios", json={"usuario": "TEMP-repetido", "rol": "operador"}).status_code == 409
    assert admin.post("/api/v1/usuarios", json={"usuario": "con espacios", "rol": "operador"}).status_code == 422
    assert admin.post("/api/v1/usuarios", json={"usuario": "temp-rolraro", "rol": "superadmin"}).status_code == 422


def test_las_claves_se_guardan_como_huella_scrypt(admin):
    _cuenta_temporal(admin, nombre="temp-huella")
    with psycopg.connect(URL) as con:
        guardada = con.execute("SELECT clave_hash FROM usuarios WHERE usuario = 'temp-huella'").fetchone()[0]
    assert guardada.startswith("scrypt$") and len(guardada) > 60


def test_primera_cuenta_desde_las_variables(monkeypatch):
    from backend import config
    with psycopg.connect(URL) as con:
        con.execute("CREATE TEMP TABLE IF NOT EXISTS x (a int)")          # misma conexion: probamos la funcion sobre una base sin cuentas
        con.execute("SAVEPOINT s")
        con.execute("DELETE FROM sesiones")
        con.execute("UPDATE eventos SET usuario_id = NULL")
        con.execute("UPDATE historial_atencion SET usuario_id = NULL")
        con.execute("UPDATE archivos_retencion SET usuario_id = NULL")
        con.execute("DELETE FROM usuarios")
        monkeypatch.setattr(config, "ADMIN_USUARIO", "primera")
        monkeypatch.setattr(config, "ADMIN_CLAVE_INICIAL", "corta")
        assert cuentas.crear_admin_inicial(con) is None                     # clave inicial debil: no se crea
        monkeypatch.setattr(config, "ADMIN_CLAVE_INICIAL", "Clave inicial larga 2026")
        fila = cuentas.crear_admin_inicial(con)
        assert fila["rol"] == "administrador" and fila["debe_cambiar_clave"] is True
        assert cuentas.crear_admin_inicial(con) is None                     # ya hay cuentas: nunca crea otra
        con.execute("ROLLBACK TO SAVEPOINT s")
