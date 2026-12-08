# Pruebas de seguridad: inyeccion SQL, XSS, cabeceras, archivos, tamanos, rutas, cabeceras falsas y datos que no deben salir
import base64

import psycopg

from backend.tests.conftest import JPEG_REAL, URL, enviar, reporte

INYECCIONES = ["' OR 1=1 --", "1; DROP TABLE reportes; --", "%' UNION SELECT clave_hash FROM usuarios --", "\\'; SELECT pg_sleep(5); --",
               "${jndi:ldap://x}", "../../etc/passwd", "<script>alert(1)</script>"]


def test_inyeccion_sql_en_filtros_y_busqueda(anonimo, visual, operador):
    enviar(anonimo)
    for texto in INYECCIONES:
        r = visual.get("/api/v1/reportes", params={"texto": texto})
        assert r.status_code == 200 and "clave_hash" not in r.text and "scrypt$" not in r.text
        assert operador.get("/api/v1/incidencias/informe", params={"texto": texto}).status_code == 200
    for malo in ["bache' OR '1'='1", "bache;DELETE"]:
        assert visual.get("/api/v1/reportes", params={"categoria": malo}).status_code == 422
    assert visual.get("/api/v1/reportes", params={"zona": "1 OR 1=1"}).status_code == 422
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT to_regclass('reportes') IS NOT NULL").fetchone()[0]


def test_inyeccion_en_el_ingreso(anonimo):
    for usuario in ["admin' --", "' OR '1'='1", "admin-pruebas'/*"]:
        r = anonimo.post("/api/v1/auth/ingresar", json={"usuario": usuario, "clave": "' OR '1'='1"})
        assert r.status_code in (401, 429)


def test_el_texto_con_html_se_guarda_tal_cual_y_se_entrega_como_json(anonimo, visual):
    nuevo = enviar(anonimo, descripcion="<img src=x onerror=alert(1)>")
    r = visual.get("/api/v1/reportes/" + str(nuevo))
    assert r.headers["content-type"].startswith("application/json")
    assert r.json()["descripcion"] == "<img src=x onerror=alert(1)>"     # el panel lo pinta con textContent, nunca como HTML


def test_caracteres_de_control_se_limpian(anonimo, visual):
    nuevo = enviar(anonimo, descripcion="hola\x00\x07 mundo")
    assert visual.get("/api/v1/reportes/" + str(nuevo)).json()["descripcion"] == "hola mundo"


def test_cabeceras_de_seguridad(anonimo):
    for ruta in ("/", "/api/v1/configuracion", "/panel/"):
        h = anonimo.get(ruta).headers
        assert h["x-content-type-options"] == "nosniff" and h["x-frame-options"] == "DENY"
        assert "default-src 'self'" in h["content-security-policy"] and "frame-ancestors 'none'" in h["content-security-policy"]
        assert "unsafe-inline" not in h["content-security-policy"] and "unsafe-eval" not in h["content-security-policy"]
    assert anonimo.get("/api/v1/configuracion").headers["cache-control"] == "no-store"
    assert "server" not in anonimo.get("/api/v1/salud").headers or "uvicorn" not in anonimo.get("/api/v1/salud").headers.get("server", "")


def test_la_documentacion_publica_esta_apagada(anonimo):
    assert anonimo.get("/docs").status_code == 404 and anonimo.get("/openapi.json").status_code == 404


def test_errores_sin_detalles_internos(anonimo):
    r = anonimo.post("/api/v1/reportes", content=b"{no es json", headers={"content-type": "application/json"})
    assert r.status_code == 422 and "Traceback" not in r.text and "psycopg" not in r.text
    assert set(r.json()["error"]) == {"codigo", "mensaje", "detalles", "id_solicitud"}


def test_envios_demasiado_grandes(anonimo):
    grande = anonimo.post("/api/v1/encuesta", content=b"x" * 1_100_000, headers={"content-type": "application/json"})
    assert grande.status_code == 413

    def trozos():
        for _ in range(50):
            yield b"x" * 100_000
    por_trozos = anonimo.post("/api/v1/encuesta", content=trozos(), headers={"content-type": "application/json"})
    assert por_trozos.status_code == 413


def test_fotos_que_no_son_jpeg(anonimo):
    png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"0" * 200).decode()
    html = base64.b64encode(b"<html><script>alert(1)</script></html>" * 5).decode()
    pegado = base64.b64encode(JPEG_REAL + b"<?php system($_GET['c']); ?>").decode()
    for foto in (png, html, "no-es-base64!!"):
        assert anonimo.post("/api/v1/reportes", json=reporte(fotos_base64=[foto])).status_code == 400
    # un JPEG con un programa pegado al final se acepta, pero sin el programa
    r = anonimo.post("/api/v1/reportes", json=reporte(fotos_base64=[pegado]))
    assert r.status_code == 201
    with psycopg.connect(URL) as con:
        datos = con.execute("SELECT datos FROM fotos WHERE reporte_id = %s", (r.json()["id"],)).fetchone()[0]
    assert b"<?php" not in bytes(datos)


def test_la_foto_se_entrega_aislada(anonimo, operador):
    nuevo = enviar(anonimo, fotos_base64=[base64.b64encode(JPEG_REAL).decode()])
    foto = operador.get("/api/v1/reportes/" + str(nuevo)).json()["fotos"][0]["id"]
    r = operador.get("/api/v1/fotos/" + str(foto))
    assert r.headers["content-type"] == "image/jpeg" and "sandbox" in r.headers["content-security-policy"]
    assert "no-store" in r.headers["cache-control"]


def test_no_se_sale_de_la_carpeta_publica(anonimo):
    for ruta in ("/../backend/config.py", "/..%2f..%2fbackend%2fconfig.py", "/%2e%2e/.env", "/.env", "/backend/config.py", "/configuracion.json"):
        r = anonimo.get(ruta)
        assert r.status_code == 404 and "DATABASE_URL" not in r.text


def test_x_forwarded_for_falso_no_esquiva_los_limites(anonimo):
    codigos = [anonimo.post("/api/v1/auth/ingresar", json={"usuario": "nadie-x", "clave": "y" * 12},
                            headers={"x-forwarded-for": "10.0.0." + str(i)}).status_code for i in range(12)]
    assert 429 in codigos


def test_ids_fuera_de_rango(visual):
    for ruta in ("/api/v1/reportes/0", "/api/v1/reportes/99999999999", "/api/v1/reportes/-1", "/api/v1/reportes/abc"):
        assert visual.get(ruta).status_code == 422


def test_metodos_no_permitidos(anonimo):
    assert anonimo.put("/api/v1/configuracion").status_code == 405
    assert anonimo.delete("/api/v1/reportes").status_code == 405


def test_mosaicos_solo_de_la_zona(anonimo):
    assert anonimo.get("/api/v1/mapa/claro/3/1/1.png").status_code == 404
    assert anonimo.get("/api/v1/mapa/raro/15/9000/16000.png").status_code == 422
