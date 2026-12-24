# 6.6: direccion aproximada de cada reporte (Nominatim, con cache) y referencia escrita por quien reporta.
import io
import zipfile

import psycopg

from backend import direcciones
from backend.tests.conftest import URL, reporte

RESPUESTA = {"address": {"road": "Avenida Universitaria", "house_number": "10-25", "suburb": "El Sagrario", "city": "Loja"}}


def test_formato_de_la_direccion():
    assert direcciones.formatear(RESPUESTA) == "Avenida Universitaria 10-25, barrio El Sagrario"
    assert direcciones.formatear({"address": {"amenity": "Parque Central", "neighbourhood": "Barrio San Sebastián"}}) == \
        "Parque Central, Barrio San Sebastián"
    assert direcciones.formatear({"address": {}}) is None
    assert direcciones.formatear(None) is None


def test_la_esquina_sale_de_la_calle_que_cruza():
    assert direcciones.formatear(RESPUESTA, ["Av. Universitaria", "Colón", "Imbabura"]) == "Avenida Universitaria 10-25 y Colón, barrio El Sagrario"
    assert direcciones.formatear(RESPUESTA, ["Avenida Universitaria"]) == "Avenida Universitaria 10-25, barrio El Sagrario"


def test_calles_cercanas_nunca_falla(monkeypatch):
    from backend import caminos
    monkeypatch.setattr(caminos, "RUTAS_ACTIVAS", True)
    monkeypatch.setattr(caminos, "PAUSA_S", 0)
    respuestas = [b'{"waypoints": [{"name": "Azuay", "distance": 3}, {"name": "", "distance": 4}, {"name": "Azuay", "distance": 9}, {"name": "Olmedo", "distance": 40}, {"name": "Lejos", "distance": 90}]}',
                  b"no es json", b'{"waypoints": [{}]}']
    monkeypatch.setattr(caminos.urllib.request, "urlopen", lambda *a, **k: io.BytesIO(respuestas.pop(0)))
    assert caminos.calles_cerca(-3.99, -79.2) == ["Azuay", "Olmedo"]
    assert caminos.calles_cerca(-3.99, -79.2) == [] and caminos.calles_cerca(-3.99, -79.2) == []


def test_la_parroquia_sale_aunque_no_haya_direccion(anonimo):
    r = anonimo.get("/api/v1/direccion", params={"lat": -3.9931, "lon": -79.2042}).json()
    assert r["direccion"] is None and r["parroquia"]


def test_referencia_se_guarda_limpia_y_la_direccion_se_completa_una_sola_vez(anonimo, operador, monkeypatch):
    with psycopg.connect(URL) as con:
        con.execute("DELETE FROM direcciones_cache WHERE clave = %s", (direcciones.clave(-3.99531, -79.20172),))
    consultas = []

    def falso(lat, lon):
        consultas.append((lat, lon))
        return direcciones.formatear(RESPUESTA)
    monkeypatch.setattr(direcciones, "ACTIVO", True)
    monkeypatch.setattr(direcciones, "_consultar", falso)
    datos = reporte(referencia="  frente a la escuela\x00 ", lat=-3.99531, lon=-79.20172)
    r = anonimo.post("/api/v1/reportes", json=datos)
    assert r.status_code == 201, r.text
    nuevo = r.json()["id"]
    detalle = operador.get("/api/v1/reportes/" + str(nuevo)).json()
    assert detalle["referencia"] == "frente a la escuela"
    assert detalle["direccion"] == "Avenida Universitaria 10-25, barrio El Sagrario"
    # el mismo punto (a menos de 11 m) sale de lo guardado: Nominatim no se vuelve a consultar
    assert anonimo.get("/api/v1/direccion", params={"lat": -3.99532, "lon": -79.20171}).json()["direccion"].startswith("Avenida")
    assert len(consultas) == 1
    # se puede buscar por calle o referencia
    lista = operador.get("/api/v1/reportes", params={"texto": "universitaria"}).json()
    assert any(x["id"] == nuevo for x in lista["datos"])
    lista = operador.get("/api/v1/reportes", params={"texto": "frente a la escuela"}).json()
    assert any(x["id"] == nuevo for x in lista["datos"])


def test_direccion_fuera_de_loja_no_consulta(anonimo, monkeypatch):
    monkeypatch.setattr(direcciones, "ACTIVO", True)
    monkeypatch.setattr(direcciones, "_consultar", lambda lat, lon: (_ for _ in ()).throw(AssertionError("no debia consultar")))
    assert anonimo.get("/api/v1/direccion", params={"lat": 40.4, "lon": -3.7}).json() == {"direccion": None, "parroquia": None}


def test_referencia_demasiado_larga_se_rechaza(anonimo):
    assert anonimo.post("/api/v1/reportes", json=reporte(referencia="x" * 141)).status_code == 422


def test_informe_en_excel_geojson_y_csv(anonimo, operador):
    assert anonimo.post("/api/v1/reportes", json=reporte(referencia="junto a la parada")).status_code == 201
    op = operador
    x = op.get("/api/v1/incidencias/informe.xlsx")
    assert x.status_code == 200 and x.content[:2] == b"PK"
    hoja = zipfile.ZipFile(io.BytesIO(x.content)).read("xl/worksheets/sheet1.xml").decode()
    assert "Dirección" in hoja and "Bache o vía dañada" in hoja
    g = op.get("/api/v1/incidencias/informe.geojson").json()
    assert g["type"] == "FeatureCollection" and g["features"][0]["properties"]["Tipo"]
    c = op.get("/api/v1/incidencias/informe.csv").text
    assert c.lstrip("\ufeff").startswith("Número,Llegó,Tipo,Dirección,Referencia")
    assert op.get("/api/v1/incidencias/informe.pdf").status_code in (404, 422)


def test_completar_direcciones_solo_administrador(operador, admin):
    assert operador.get("/api/v1/sistema/direcciones").status_code == 403
    r = admin.get("/api/v1/sistema/direcciones")
    assert r.status_code == 200 and "pendientes" in r.json()
