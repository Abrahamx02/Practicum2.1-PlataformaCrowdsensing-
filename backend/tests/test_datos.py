# Tablero, exportaciones, capacidad, datos antiguos (archivo antes de borrar) y respaldo
import io
import json
import zipfile
from datetime import datetime, timedelta, timezone

import psycopg

from backend.config import CONFIG
from backend.tests.conftest import CLAVES, JPEG_B64, PREFIJO, URL, enviar


def test_estadisticas_con_filtros(anonimo, visual):
    enviar(anonimo)
    enviar(anonimo, lat=-3.995, categoria="basura", fotos_base64=[JPEG_B64, JPEG_B64])
    todo = visual.get("/api/v1/estadisticas").json()
    assert todo["reportes"] >= 2 and todo["fotos"] >= 2 and set(todo["dimensiones"]) and todo["por_hora"] and todo["por_dia_semana"]
    basura = visual.get("/api/v1/estadisticas", params={"categoria": "basura"}).json()
    assert set(basura["por_categoria"]) == {"basura"}


def test_csv_con_seudonimos_y_sin_formulas(anonimo, visual):
    enviar(anonimo, participante_id=PREFIJO + "csv", descripcion="=HYPERLINK(\"http://malo\")")
    texto = visual.get("/api/v1/exportar.csv").text
    assert texto.startswith("﻿id,participante,")
    assert PREFIJO + "csv" not in texto and "'=HYPERLINK" in texto and "\n=HYPERLINK" not in texto


def test_geojson_valido(anonimo, visual):
    enviar(anonimo)
    datos = json.loads(visual.get("/api/v1/exportar.geojson").text)
    assert datos["type"] == "FeatureCollection" and datos["features"][0]["geometry"]["type"] == "Point"
    assert len(datos["features"][0]["geometry"]["coordinates"]) == 2


def test_zip_versionado_y_publicable(anonimo, visual):
    enviar(anonimo, participante_id=PREFIJO + "zip", fotos_base64=[JPEG_B64])
    paquete = zipfile.ZipFile(io.BytesIO(visual.get("/api/v1/exportar.zip").content))
    nombres = paquete.namelist()
    assert "manifiesto.json" in nombres and "diccionario_datos.md" in nombres and not any(n.startswith("fotos/") for n in nombres)
    publico = zipfile.ZipFile(io.BytesIO(visual.get("/api/v1/exportar.zip", params={"publico": "true"}).content))
    crudo = [n for n in publico.namelist() if n.startswith("reportes_crudo")][0]
    texto = publico.read(crudo).decode("utf-8")
    assert "P-" not in texto and "P001" in texto and PREFIJO + "zip" not in texto
    assert json.loads(publico.read("manifiesto.json"))["version_publicable"] is True


def test_capacidad_y_servidor(admin):
    cap = admin.get("/api/v1/capacidad").json()
    assert cap["limite_bytes"] >= 30_000_000_000 and cap["nivel"] in ("ok", "aviso", "alerta") and cap["reportes_restantes_estimados"] > 0
    servidor = admin.get("/api/v1/servidor").json()
    assert servidor["version"] == CONFIG["version_api"] and servidor["postgis"] and servidor["zonas"] >= 1


def test_revision_de_seguridad_responde(admin):
    puntos = admin.get("/api/v1/seguridad").json()["puntos"]
    nombres = {p["nombre"] for p in puntos}
    assert "Secreto del servidor" in nombres and "Cuentas del equipo" in nombres


def test_auditoria_registra_quien_hizo_que(anonimo, operador, admin):
    nuevo = enviar(anonimo)
    operador.patch("/api/v1/incidencias/" + str(nuevo), json={"estado_atencion": "en_atencion"})
    eventos = admin.get("/api/v1/auditoria").json()
    hecho = [e for e in eventos if e["accion"] == "atender_incidencia" and str(nuevo) in e["detalle"]]
    assert hecho and hecho[0]["usuario"] == "operador-pruebas"
    assert all(e["ip"] == "" or len(e["ip"]) == 10 for e in eventos)       # IP como huella, nunca la direccion


def _viejo(con, reporte_id, dias):
    con.execute("UPDATE reportes SET recibido_en = now() - make_interval(days => %s) WHERE id = %s", (dias, reporte_id))


def test_no_se_borra_nada_sin_archivo_previo(anonimo, admin):
    viejo = enviar(anonimo, fotos_base64=[JPEG_B64])
    with psycopg.connect(URL) as con:
        _viejo(con, viejo, 400)
    corte = (datetime.now(timezone.utc) - timedelta(days=365)).isoformat()
    sin_archivo = admin.post("/api/v1/retencion/purgar", json={"antes_de": corte, "archivo_id": 999999, "confirmacion": "BORRAR"})
    assert sin_archivo.status_code == 409
    assert admin.post("/api/v1/retencion/archivo", json={"antes_de": datetime.now(timezone.utc).isoformat(), "clave": CLAVES["administrador"]}).status_code == 422


def test_archivar_y_luego_borrar_datos_antiguos(anonimo, admin):
    viejo = enviar(anonimo, fotos_base64=[JPEG_B64])
    reciente = enviar(anonimo, lat=-3.995)
    with psycopg.connect(URL) as con:
        _viejo(con, viejo, 400)
    corte = (datetime.now(timezone.utc) - timedelta(days=365)).isoformat()
    r = admin.post("/api/v1/retencion/archivo", json={"antes_de": corte, "clave": CLAVES["administrador"]})
    assert r.status_code == 200 and len(r.headers["x-archivo-sha256"]) == 64
    archivo = zipfile.ZipFile(io.BytesIO(r.content))
    assert any(n.startswith("fotos/reporte_" + str(viejo)) for n in archivo.namelist())
    archivo_id = admin.get("/api/v1/retencion").json()["archivos"][0]["id"]
    sin_confirmar = admin.post("/api/v1/retencion/purgar", json={"antes_de": corte, "archivo_id": archivo_id, "confirmacion": "si"})
    assert sin_confirmar.status_code == 422
    borrar = admin.post("/api/v1/retencion/purgar", json={"antes_de": corte, "archivo_id": archivo_id, "confirmacion": "BORRAR"})
    assert borrar.status_code == 200 and borrar.json()["reportes_borrados"] >= 1
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT count(*) FROM reportes WHERE id = %s", (viejo,)).fetchone()[0] == 0
        assert con.execute("SELECT count(*) FROM reportes WHERE id = %s", (reciente,)).fetchone()[0] == 1


def test_respaldo_completo_con_fotos(anonimo, admin):
    nuevo = enviar(anonimo, fotos_base64=[JPEG_B64, JPEG_B64])
    paquete = zipfile.ZipFile(io.BytesIO(admin.post("/api/v1/respaldo.zip", json={"clave": CLAVES["administrador"]}).content))
    assert "fotos/reporte_" + str(nuevo) + "_2.jpg" in paquete.namelist()
    manifiesto = json.loads(paquete.read("manifiesto.json"))
    assert manifiesto["fotos"] >= 2 and all(len(a["sha256"]) == 64 for a in manifiesto["archivos"].values())


def test_importar_csv(admin, visual):
    filas = ("participante_id,categoria,descripcion,lat,lon,precision_m,fecha_dispositivo,consentimiento\n"
             + PREFIJO + "imp,bache,importado,-3.99,-79.201,10," + datetime.now(timezone.utc).isoformat() + ",true\n"
             + PREFIJO + "imp,inventada,x,-3.99,-79.2,10," + datetime.now(timezone.utc).isoformat() + ",true\n")
    r = admin.post("/api/v1/importar", content=filas.encode(), headers={"content-type": "text/csv"})
    assert r.status_code == 200 and r.json()["importados"] == 1 and r.json()["rechazados"] == 1
    assert visual.get("/api/v1/reportes", params={"texto": "importado"}).json()["total"] == 1


def test_el_resumen_trae_lo_que_ayuda_a_decidir(anonimo, visual, operador):
    antes = visual.get("/api/v1/estadisticas?categoria=veredas").json()
    ids = [enviar(anonimo, categoria="veredas", lat=-3.9931 - i * 0.004, participante_id=PREFIJO + "dec" + str(i)) for i in range(3)]
    apoyo = enviar(anonimo, categoria="veredas", lat=-3.9931, participante_id=PREFIJO + "dec9")          # apoyo: no es otro problema
    operador.patch("/api/v1/incidencias/" + str(ids[0]), json={"estado_atencion": "resuelto", "nota": "listo"})
    operador.patch("/api/v1/incidencias/" + str(ids[1]), json={"estado_atencion": "en_atencion"})
    r = visual.get("/api/v1/estadisticas?categoria=veredas").json()
    fila = r["atencion_por_categoria"][0]
    previa = (antes["atencion_por_categoria"] or [{"total": 0, "resuelto": 0, "en_atencion": 0, "nuevo": 0}])[0]
    assert fila["clave"] == "veredas" and fila["total"] == previa["total"] + 3
    assert [fila[k] - previa[k] for k in ("nuevo", "en_atencion", "resuelto")] == [1, 1, 1]
    assert sum(z["total"] for z in r["atencion_por_zona"]) == fila["total"] and r["edad_abiertos"]["hasta_3"] >= 2
    assert sum(r["resueltos_por_dia"].values()) == fila["resuelto"]
    assert sum(n for _, _, n in r["por_dia_y_hora"]) == r["reportes"] and all(1 <= d <= 7 and 0 <= h <= 23 for d, h, _ in r["por_dia_y_hora"])
    # el tiempo hasta resolver cuenta problemas, no apoyos: el resumen y el informe del operador dicen lo mismo
    with psycopg.connect(URL) as con:
        con.execute("UPDATE reportes SET recibido_en = recibido_en - interval '10 days' WHERE id = %s", (apoyo,))
    informe = operador.get("/api/v1/incidencias/informe?categoria=veredas").json()
    assert abs(visual.get("/api/v1/estadisticas?categoria=veredas").json()["horas_hasta_resolver"] - informe["horas_hasta_resolver"]) < 0.01
    assert r["anterior"] is None                                                                   # sin fecha de inicio no hay periodo anterior
    desde = (datetime.now(timezone.utc) - timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")
    con_periodo = visual.get("/api/v1/estadisticas?desde=" + desde).json()
    assert set(con_periodo["anterior"]) == {"reportes", "problemas"}
