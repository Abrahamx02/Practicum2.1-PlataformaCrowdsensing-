# Mapa de fondo (version 6.2): Google Maps primero, con tope mensual guardado en la base, y CARTO/OpenStreetMap de respaldo.
# No se llama a Google de verdad: se reemplaza la conexion por una falsa.
import io
import urllib.error

import psycopg
import pytest

from backend import mapa
from backend.tests.conftest import URL

PNG = mapa.PNG + b"\x00" * 200
Z, X, Y = 15, 9173, 16747          # un mosaico del centro de Loja


class Respuesta(io.BytesIO):
    def __init__(self, datos, cabeceras=None):
        super().__init__(datos)
        self.headers = cabeceras or {}

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


@pytest.fixture
def google(monkeypatch):
    """Google falso: cuenta pedidos; 'falla' decide si responde con un error HTTP."""
    estado = {"mosaicos": 0, "sesiones": 0, "falla": None}

    def abrir(pedido, timeout=None):
        url = pedido.full_url if hasattr(pedido, "full_url") else pedido
        if "createSession" in url:
            estado["sesiones"] += 1
            return Respuesta(b'{"session": "s1", "expiry": "9999999999"}')
        if "viewport" in url:
            return Respuesta('{"copyright": "Datos del mapa ©2026 Google"}'.encode())
        if "tile.googleapis.com" in url:
            if estado["falla"]:
                raise urllib.error.HTTPError(url, estado["falla"], "x", {}, None)
            estado["mosaicos"] += 1
            return Respuesta(PNG, {"Cache-Control": "public, max-age=3600"})
        return Respuesta(PNG)                                   # CARTO u OpenStreetMap

    monkeypatch.setattr(mapa.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(mapa, "GOOGLE_MAPS_API_KEY", "llave-de-prueba")
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "carto-de-prueba")
    mapa.vaciar_memoria()
    mapa._uso.update(mes="", base=0, pendientes=0, leido=False)
    with psycopg.connect(URL) as con:
        con.execute("DELETE FROM uso_mapa")
    yield estado
    mapa.vaciar_memoria()


def test_usa_google_y_respeta_su_cache(google, anonimo):
    r = anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y}.png")
    assert r.status_code == 200 and r.headers["x-mapa-fuente"] == "google"
    assert r.headers["cache-control"] == "public, max-age=3600"        # la que manda Google, sin guardarlo en el servidor
    assert google["sesiones"] == 1 and google["mosaicos"] == 1
    anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y}.png")
    assert google["mosaicos"] == 2 and google["sesiones"] == 1         # la sesion se reusa; el mosaico no se guarda


def test_al_llegar_al_tope_del_mes_pasa_a_carto_y_el_conteo_queda_en_la_base(google, anonimo, monkeypatch):
    monkeypatch.setattr(mapa, "TOPE_GOOGLE", 3)
    monkeypatch.setattr(mapa, "ANOTAR_CADA", 1)
    fuentes = [anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y + i}.png").headers["x-mapa-fuente"] for i in range(5)]
    assert fuentes[:3] == ["google"] * 3 and fuentes[3] in ("carto", "cache")
    assert google["mosaicos"] == 3
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT pedidos FROM uso_mapa WHERE proveedor = 'google'").fetchone()[0] == 3
    # al reiniciar el servidor (memoria vacia), el tope se lee de la base y Google sigue apagado
    mapa._uso.update(mes="", base=0, pendientes=0, leido=False)
    assert anonimo.get(f"/api/v1/mapa/claro/{Z}/{X + 1}/{Y}.png").headers["x-mapa-fuente"] == "carto"
    assert anonimo.get("/api/v1/mapa/atribucion", params={"z": Z, "oeste": -79.22, "sur": -4.01, "este": -79.18, "norte": -3.97}).json()["proveedor"] == "carto"


@pytest.mark.parametrize("codigo", [403, 429, 500])
def test_si_google_falla_o_se_queda_sin_cuota_el_mapa_sigue_con_carto(google, anonimo, codigo):
    google["falla"] = codigo
    r = anonimo.get(f"/api/v1/mapa/oscuro/{Z}/{X}/{Y}.png")
    assert r.status_code == 200 and r.headers["x-mapa-fuente"] in ("carto", "cache")
    assert r.headers["cache-control"] == "public, max-age=600"         # corto: cuando Google vuelve, el mapa no queda mezclado
    google["falla"] = None
    assert anonimo.get(f"/api/v1/mapa/oscuro/{Z}/{X}/{Y + 1}.png").headers["x-mapa-fuente"] == "carto"   # Google descansa un rato


def test_si_todo_falla_queda_openstreetmap_y_lo_ya_guardado(google, anonimo, monkeypatch):
    google["falla"] = 429
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "")
    assert anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y}.png").headers["x-mapa-fuente"] == "osm"
    monkeypatch.setattr(mapa, "MAPA_RESPALDO_OSM", False)
    assert anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y}.png").headers["x-mapa-fuente"] == "cache"


def test_la_pagina_puede_pedir_el_respaldo_entero_y_ver_la_atribucion(google, anonimo):
    assert anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y}.png", params={"p": "carto"}).headers["x-mapa-fuente"] == "carto"
    assert google["mosaicos"] == 0
    a = anonimo.get("/api/v1/mapa/atribucion", params={"z": Z, "oeste": -79.22, "sur": -4.01, "este": -79.18, "norte": -3.97})
    assert a.json() == {"proveedor": "google", "texto": "Datos del mapa ©2026 Google"} and a.headers["cache-control"] == "no-store"
    lejos = anonimo.get("/api/v1/mapa/atribucion", params={"z": 10, "oeste": 2, "sur": 40, "este": 3, "norte": 41})
    assert lejos.status_code == 404
    assert anonimo.get(f"/api/v1/mapa/claro/{Z}/{X}/{Y}.png", params={"p": "otro"}).status_code == 422
    # la llave nunca llega al navegador
    assert "llave-de-prueba" not in anonimo.get("/api/v1/configuracion").text
    assert anonimo.get("/api/v1/configuracion").json()["mapa_fondo"] == "google"
