# Mapa de fondo (version 6.3): CARTO -> Stadia Maps -> OpenStreetMap -> lo guardado -> fondo liso. Nunca queda en blanco.
# No se llama a ningun proveedor de verdad: se reemplaza la conexion por una falsa.
import io
import time
import urllib.error

import pytest

from backend import mapa

PNG = mapa.PNG + b"\x00" * 200
Z, X, Y = 15, 9173, 16747          # un mosaico del centro de Loja


class Respuesta(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


@pytest.fixture
def red(monkeypatch):
    """Proveedores falsos: 'caidos' dice cuales fallan; 'pedidos' guarda cada direccion pedida."""
    estado = {"caidos": set(), "pedidos": []}

    def abrir(pedido, timeout=None):
        url = pedido.full_url
        estado["pedidos"].append(url)
        fuente = "carto" if "cartocdn" in url else "stadia" if "stadiamaps" in url else "osm"
        if fuente in estado["caidos"]:
            raise urllib.error.HTTPError(url, 503, "caido", {}, None)
        return Respuesta(PNG)

    monkeypatch.setattr(mapa.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "carto-de-prueba")
    monkeypatch.setattr(mapa, "STADIA_API_KEY", "stadia-de-prueba")
    monkeypatch.setattr(mapa, "MAPA_RESPALDO_OSM", True)
    mapa.vaciar_memoria()
    yield estado
    mapa.vaciar_memoria()


def _pedir(cliente, estilo="claro", dy=0, **params):
    return cliente.get(f"/api/v1/mapa/{estilo}/{Z}/{X}/{Y + dy}.png", params=params)


def test_carto_es_el_principal_con_voyager_en_claro_y_dark_matter_en_oscuro(red, anonimo):
    r = _pedir(anonimo)
    assert r.status_code == 200 and r.headers["x-mapa-fuente"] == "carto" and r.headers["x-mapa-principal"] == "carto"
    assert r.headers["cache-control"] == "public, max-age=86400"
    assert "/rastertiles/voyager/" in red["pedidos"][-1] and "key=carto-de-prueba" in red["pedidos"][-1]
    _pedir(anonimo, "oscuro")
    assert "/rastertiles/dark_all/" in red["pedidos"][-1]
    assert _pedir(anonimo).headers["x-mapa-fuente"] == "cache"          # el repetido sale de la memoria


def test_si_carto_cae_entra_stadia_y_el_credito_cambia(red, anonimo):
    red["caidos"] = {"carto"}
    r = _pedir(anonimo)
    assert r.headers["x-mapa-fuente"] == "stadia" and r.headers["cache-control"] == "public, max-age=600"
    assert "tiles.stadiamaps.com/tiles/alidade_smooth/" in red["pedidos"][-1]
    a = anonimo.get("/api/v1/mapa/atribucion")
    assert a.json() == {"proveedor": "stadia", "texto": "© OpenStreetMap · © OpenMapTiles · © Stadia Maps", "principal": "carto"}
    assert a.headers["cache-control"] == "no-store"
    antes = len(red["pedidos"])
    _pedir(anonimo, dy=1)
    assert not any("cartocdn" in u for u in red["pedidos"][antes:])     # CARTO descansa: no se le insiste en cada mosaico


def test_si_caen_carto_y_stadia_queda_openstreetmap_y_luego_lo_guardado(red, anonimo):
    _pedir(anonimo)                                                     # queda guardado un mosaico de CARTO
    mapa._cache[("claro", Z, X, Y, False)] = (PNG, time.time() - 2 * 24 * 3600, "carto")   # ya no es fresco
    red["caidos"] = {"carto", "stadia"}
    assert _pedir(anonimo, dy=1).headers["x-mapa-fuente"] == "osm"
    red["caidos"] = {"carto", "stadia", "osm"}
    assert _pedir(anonimo).headers["x-mapa-fuente"] == "cache"          # el de hace dos dias sirve igual


def test_si_todo_falla_hay_un_fondo_liso_y_nunca_un_error(red, anonimo):
    red["caidos"] = {"carto", "stadia", "osm"}
    for estilo in ("claro", "oscuro"):
        r = _pedir(anonimo, estilo, dy=5)
        assert r.status_code == 200 and r.headers["x-mapa-fuente"] == "liso" and r.headers["cache-control"] == "no-store"
        assert r.content.startswith(mapa.PNG) and r.headers["content-type"] == "image/png"
    assert anonimo.get("/api/v1/mapa/atribucion").json()["proveedor"] == "liso"


def test_sin_llaves_funciona_con_openstreetmap_y_las_llaves_no_salen(red, anonimo, monkeypatch):
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "")
    monkeypatch.setattr(mapa, "STADIA_API_KEY", "")
    r = _pedir(anonimo)
    assert r.headers["x-mapa-fuente"] == "osm" and r.headers["x-mapa-principal"] == "osm"
    assert anonimo.get("/api/v1/configuracion").json()["mapa_fondo"] == "osm"
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "carto-de-prueba")
    texto = anonimo.get("/api/v1/configuracion").text + anonimo.get("/api/v1/mapa/atribucion").text
    assert "carto-de-prueba" not in texto and "stadia-de-prueba" not in texto
    assert anonimo.get("/api/v1/configuracion").json()["mapa_fondo"] == "carto"
    assert _pedir(anonimo, p="otro").status_code == 422
