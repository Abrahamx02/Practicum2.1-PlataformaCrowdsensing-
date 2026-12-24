# Preparacion de las pruebas. Necesitan una base PostgreSQL + PostGIS de DESARROLLO (nunca la del piloto) en DATABASE_URL.
# Las cuentas de prueba se crean solas; los datos de prueba usan participantes "prueba-..." y se borran despues de cada prueba.
import base64
import os
import uuid
from datetime import datetime, timezone

os.environ.setdefault("SECRETO_APP", "secreto-solo-para-pruebas-automaticas-0123456789")
os.environ.setdefault("ADMIN_USUARIO", "admin-pruebas")
os.environ.setdefault("ADMIN_CLAVE_INICIAL", "Clave-Inicial-Pruebas-2026")
os.environ.setdefault("DIRECCIONES", "0")      # sin consultas a Nominatim en las pruebas
os.environ.setdefault("RUTAS", "0")            # ni al servicio de rutas
os.environ.setdefault("CLIMA", "0")            # ni al del clima

import psycopg
import pytest
from dotenv import load_dotenv
from fastapi.testclient import TestClient

load_dotenv()

from backend import cache, cuentas, seguridad
from backend.main import app

PREFIJO = "prueba-"
URL = os.environ["DATABASE_URL"]
CLAVES = {"administrador": "Faro-Loja-Clave-Admin-26!", "visualizador": "Mirador-Datos-Clave-26!",
          "operador": "Municipio-Bandeja-Clave-26!"}
USUARIOS = {"administrador": os.environ["ADMIN_USUARIO"], "visualizador": "visual-pruebas", "operador": "operador-pruebas"}


def token_de(codigo):
    # llave secreta del "celular" de cada participante de prueba (siempre la misma para el mismo codigo)
    return uuid.uuid5(uuid.NAMESPACE_URL, "mcs-pruebas/" + codigo).hex


def reporte(**cambios):
    datos = {
        "id_cliente": str(uuid.uuid4()),
        "participante_id": PREFIJO + "auto",
        "categoria": "bache",
        "descripcion": "bache grande en la calle",
        "lat": -3.9931,
        "lon": -79.2042,
        "precision_m": 12.5,
        "fecha_dispositivo": datetime.now(timezone.utc).isoformat(),
        "plataforma": "android",
        "navegador": "Chrome",
        "consentimiento": True,
    }
    datos.update(cambios)
    if "token_participante" not in cambios:
        datos["token_participante"] = token_de(datos["participante_id"])
    return datos


def limpiar_base():
    with psycopg.connect(URL) as con:
        con.execute("DELETE FROM participantes WHERE id LIKE %s", (PREFIJO + "%",))
        con.execute("DELETE FROM zonas WHERE nombre LIKE 'Prueba %'")
        con.execute("DELETE FROM archivos_retencion")
        con.execute("DELETE FROM usuarios WHERE usuario LIKE 'temp-%'")


def _entrar(c, rol):
    r = c.post("/api/v1/auth/ingresar", json={"usuario": USUARIOS[rol], "clave": CLAVES[rol]})
    assert r.status_code == 200, r.text
    c.headers.update({"x-mcs": "1"})
    return c


@pytest.fixture(scope="session")
def cliente():
    # el unico cliente que enciende y apaga la aplicacion (migraciones, pool y primera cuenta)
    with TestClient(app) as c:
        _preparar_cuentas(c)
        yield c


def _preparar_cuentas(c):
    with psycopg.connect(URL) as con:
        con.execute("DELETE FROM sesiones")
        existe = con.execute("SELECT id FROM usuarios WHERE usuario = %s", (USUARIOS["administrador"],)).fetchone()
        if existe:
            # de una corrida anterior: se deja la clave conocida
            con.execute("UPDATE usuarios SET clave_hash = %s, debe_cambiar_clave = false, activo = true, rol = 'administrador', "
                        "ultimo_acceso = now() WHERE id = %s", (cuentas.hash_clave(CLAVES["administrador"]), existe[0]))
            con.execute("DELETE FROM intentos_acceso")
        for rol in ("visualizador", "operador"):
            con.execute("DELETE FROM usuarios WHERE usuario = %s", (USUARIOS[rol],))
    if not existe:
        # primera vez: la cuenta inicial (de ADMIN_USUARIO) exige cambiar la clave
        r = c.post("/api/v1/auth/ingresar", json={"usuario": USUARIOS["administrador"], "clave": os.environ["ADMIN_CLAVE_INICIAL"]})
        assert r.status_code == 200 and r.json()["debe_cambiar_clave"] is True, r.text
        r = c.post("/api/v1/auth/clave", json={"actual": os.environ["ADMIN_CLAVE_INICIAL"], "nueva": CLAVES["administrador"]},
                   headers={"x-mcs": "1"})
        assert r.status_code == 200, r.text
    admin = _entrar(TestClient(app), "administrador")
    for rol in ("visualizador", "operador"):
        r = admin.post("/api/v1/usuarios", json={"usuario": USUARIOS[rol], "nombre": "Prueba " + rol, "rol": rol})
        assert r.status_code == 201, r.text
        temporal = r.json()["clave_temporal"]
        otro = TestClient(app)
        assert otro.post("/api/v1/auth/ingresar", json={"usuario": USUARIOS[rol], "clave": temporal}).status_code == 200
        assert otro.post("/api/v1/auth/clave", json={"actual": temporal, "nueva": CLAVES[rol]}, headers={"x-mcs": "1"}).status_code == 200
    c.cookies.clear()


@pytest.fixture(scope="session")
def admin(cliente):
    return _entrar(TestClient(app), "administrador")


@pytest.fixture(scope="session")
def visual(cliente):
    return _entrar(TestClient(app), "visualizador")


@pytest.fixture(scope="session")
def operador(cliente):
    return _entrar(TestClient(app), "operador")


@pytest.fixture
def anonimo(cliente):
    # sin sesion (como un celular o un visitante cualquiera)
    return TestClient(app)


def entrar_como(rol):
    return _entrar(TestClient(app), rol)


@pytest.fixture(autouse=True)
def ordenar(cliente):
    # cada prueba empieza sin limites acumulados ni cache, y deja la base limpia
    for limitador in seguridad.LIMITADORES:
        limitador.reiniciar()
    cache.olvidar("")
    limpiar_base()
    yield
    limpiar_base()


def enviar(c, **cambios):
    r = c.post("/api/v1/reportes", json=reporte(**cambios))
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


# JPEG reales y diminutos (16x16) para probar fotos: uno limpio, uno con datos EXIF/comentario y uno progresivo
JPEG_REAL = base64.b64decode("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wAARCAAQABADASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDNooor6o6D/9k=")
JPEG_CON_METADATOS = base64.b64decode("/9j/4AAQSkZJRgABAQAAAQABAAD/4QB2RXhpZgAATU0AKgAAAAgAAgEPAAIAAAARAAAAJoglAAQAAAABAAAAOAAAAABUZWxlZm9ub0RlUHJ1ZWJhAAAAAgABAAIAAAACUwAAAAACAAUAAAADAAAAVgAAAAAAAAADAAAAAQAAADsAAAABAAAAIwAAAAH//gAUY29tZW50YXJpbyBzZWNyZXRv/9sAQwAKBwcIBwYKCAgICwoKCw4YEA4NDQ4dFRYRGCMfJSQiHyIhJis3LyYpNCkhIjBBMTQ5Oz4+PiUuRElDPEg3PT47/9sAQwEKCwsODQ4cEBAcOygiKDs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7/8AAEQgAEAAQAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/aAAwDAQACEQMRAD8AzaKKK+qOg//Z")
JPEG_PROGRESIVO = base64.b64decode("/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAoHBwgHBgoICAgLCgoLDhgQDg0NDh0VFhEYIx8lJCIfIiEmKzcvJik0KSEiMEExNDk7Pj4+JS5ESUM8SDc9Pjv/2wBDAQoLCw4NDhwQEBw7KCIoOzs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozs7Ozv/wgARCAAQABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAVAQEBAAAAAAAAAAAAAAAAAAADBf/aAAwDAQACEAMQAAABmFVP/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABBQIf/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQAGPwIf/8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPyEf/9oADAMBAAIAAwAAABAD/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAIP/aAAgBAQABPxAf/9k=")
JPEG_B64 = base64.b64encode(JPEG_REAL).decode()
