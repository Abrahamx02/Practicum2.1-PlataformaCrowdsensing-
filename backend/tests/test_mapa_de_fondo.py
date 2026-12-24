# Mapa de fondo: CARTO -> OpenStreetMap -> lo guardado -> fondo liso, nada mas. Nunca queda en blanco y de noche se lee.
# No se llama a ningun proveedor de verdad: se reemplaza la conexion por una falsa.
import io
import struct
import time
import urllib.error
import zlib

import pytest

from backend import mapa

SUELO, CALLE, LETRA, NUMERO = (251, 248, 243), (255, 255, 255), (106, 106, 105), (211, 179, 128)
Z, X, Y = 15, 9173, 16747          # un mosaico del centro de Loja


def png_con_paleta(*colores):
    """Un PNG de 1x1 con tabla de colores, como los que mandan CARTO y OpenStreetMap."""
    return (mapa.PNG + mapa._trozo(b"IHDR", struct.pack(">IIBBBBB", 1, 1, 8, 3, 0, 0, 0)) + mapa._trozo(b"PLTE", bytes(c for color in colores for c in color)) +
            mapa._trozo(b"IDAT", zlib.compress(b"\x00\x00")) + mapa._trozo(b"IEND", b""))


def paleta_de(png):
    i = png.index(b"PLTE")
    largo = struct.unpack(">I", png[i - 4:i])[0]
    datos = png[i + 4:i + 4 + largo]
    assert struct.unpack(">I", png[i + 4 + largo:i + 8 + largo])[0] == zlib.crc32(b"PLTE" + datos)      # el PNG sigue siendo valido
    return [tuple(datos[k:k + 3]) for k in range(0, largo, 3)]


def luz(color):
    return .3 * color[0] + .59 * color[1] + .11 * color[2]


PNG = png_con_paleta(SUELO, CALLE, LETRA, NUMERO)


class Respuesta(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


@pytest.fixture
def red(monkeypatch):
    """Proveedores falsos: 'caidos' dice cuales fallan; 'pedidos' guarda cada direccion pedida; 'png' es lo que responden."""
    estado = {"caidos": set(), "pedidos": [], "png": PNG}

    def abrir(pedido, timeout=None):
        url = pedido.full_url
        estado["pedidos"].append(url)
        fuente = "carto" if url.startswith("https://basemaps.cartocdn.com/") else "osm" if url.startswith("https://tile.openstreetmap.org/") else "?"
        assert fuente != "?", "se pidio un mapa a otro proveedor: " + url
        if fuente in estado["caidos"]:
            raise urllib.error.HTTPError(url, 503, "caido", {}, None)
        return Respuesta(estado["png"])

    monkeypatch.setattr(mapa.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "carto-de-prueba")
    monkeypatch.setattr(mapa, "MAPA_RESPALDO_OSM", True)
    mapa.vaciar_memoria()
    yield estado
    mapa.vaciar_memoria()


def _pedir(cliente, estilo="claro", dy=0, **params):
    return cliente.get(f"/api/v1/mapa/{estilo}/{Z}/{X}/{Y + dy}.png", params=params)


def test_carto_es_el_principal_y_el_dia_y_la_noche_salen_del_mismo_mosaico(red, anonimo):
    r = _pedir(anonimo)
    assert r.status_code == 200 and r.headers["x-mapa-fuente"] == "carto" and r.headers["x-mapa-principal"] == "carto"
    assert r.headers["cache-control"] == "public, max-age=86400"
    assert "/rastertiles/voyager/" in red["pedidos"][-1] and "key=carto-de-prueba" in red["pedidos"][-1]
    noche = _pedir(anonimo, "oscuro")
    assert noche.headers["x-mapa-fuente"] == "cache" and len(red["pedidos"]) == 1       # un solo pedido a CARTO para los dos modos
    assert noche.content != r.content


def test_de_noche_el_nombre_de_las_calles_se_lee(red, anonimo):
    suelo, calle, letra, numero = paleta_de(_pedir(anonimo, "oscuro").content)
    assert luz(suelo) < 45 < luz(calle) < 100 and luz(letra) > 200          # suelo oscuro, calle mas clara, letras casi blancas
    assert (luz(letra) + 12) / (luz(calle) + 12) > 2.6                      # contraste de la letra sobre su propia calle
    assert luz(suelo) < luz(numero) < luz(letra)                            # el numero de casa se ve, pero no compite
    dia = paleta_de(_pedir(anonimo).content)
    assert luz(dia[0]) > 225 and dia[1] == (255, 255, 255) and luz(dia[2]) < 80


def test_si_el_mosaico_no_trae_tabla_de_colores_se_pide_el_oscuro_de_carto(red, anonimo):
    red["png"] = mapa._png_liso(9, 9, 9)
    assert _pedir(anonimo, "oscuro").content == red["png"]
    assert ["voyager" in red["pedidos"][0], "dark_all" in red["pedidos"][1]] == [True, True]
    assert _pedir(anonimo).content == red["png"]                            # de dia se muestra tal como llega


@pytest.mark.parametrize("dano", [PNG[:20], PNG[:50], PNG.replace(b"PLTE", b"XLTE"), PNG[:33] + b"\xff\xff\xff\xffPLTE" + PNG[41:], b""])
def test_un_png_roto_no_rompe_nada(dano):
    assert mapa.repintar(dano, "oscuro") is None


def test_si_carto_cae_entra_openstreetmap_y_el_credito_cambia(red, anonimo):
    red["caidos"] = {"carto"}
    r = _pedir(anonimo)
    assert r.headers["x-mapa-fuente"] == "osm" and r.headers["cache-control"] == "public, max-age=600" and r.content == PNG
    a = anonimo.get("/api/v1/mapa/atribucion")
    assert a.json() == {"proveedor": "osm", "texto": "© OpenStreetMap", "principal": "carto"}
    assert a.headers["cache-control"] == "no-store"
    noche = _pedir(anonimo, "oscuro")
    assert noche.headers["cache-control"] == "public, max-age=600"          # guardado de un respaldo: se renueva pronto
    suelo, calle, letra, _ = paleta_de(noche.content)
    assert luz(suelo) < 60 and luz(letra) > 130                             # OpenStreetMap solo viene en claro: tambien se oscurece
    antes = len(red["pedidos"])
    _pedir(anonimo, dy=1)
    assert not any("cartocdn" in u for u in red["pedidos"][antes:])         # CARTO descansa: no se le insiste en cada mosaico


def test_si_caen_los_dos_queda_lo_guardado(red, anonimo):
    _pedir(anonimo)                                                         # queda guardado un mosaico de CARTO
    mapa._cache[("voyager", Z, X, Y, False)] = (PNG, time.time() - 2 * 24 * 3600, "carto")   # ya no es fresco
    red["caidos"] = {"carto", "osm"}
    for estilo in ("claro", "oscuro"):
        assert _pedir(anonimo, estilo).headers["x-mapa-fuente"] == "cache"  # el de hace dos dias sirve igual


def test_si_todo_falla_hay_un_fondo_liso_y_nunca_un_error(red, anonimo):
    red["caidos"] = {"carto", "osm"}
    for estilo in ("claro", "oscuro"):
        r = _pedir(anonimo, estilo, dy=5)
        assert r.status_code == 200 and r.headers["x-mapa-fuente"] == "liso" and r.headers["cache-control"] == "no-store"
        assert r.content.startswith(mapa.PNG) and r.headers["content-type"] == "image/png"
    assert anonimo.get("/api/v1/mapa/atribucion").json()["proveedor"] == "liso"


def test_sin_llave_funciona_con_openstreetmap_y_la_llave_no_sale(red, anonimo, monkeypatch):
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "")
    r = _pedir(anonimo)
    assert r.headers["x-mapa-fuente"] == "osm" and r.headers["x-mapa-principal"] == "osm"
    assert anonimo.get("/api/v1/configuracion").json()["mapa_fondo"] == "osm"
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "carto-de-prueba")
    texto = anonimo.get("/api/v1/configuracion").text + anonimo.get("/api/v1/mapa/atribucion").text
    assert "carto-de-prueba" not in texto
    assert anonimo.get("/api/v1/configuracion").json()["mapa_fondo"] == "carto"
    for otro in ("otro", "stadia"):
        assert _pedir(anonimo, p=otro).status_code == 422


def test_el_estilo_gris_se_respeta_de_dia_y_no_cambia_la_noche(red, anonimo, monkeypatch):
    monkeypatch.setitem(mapa.AJUSTES, "estilo_claro", "positron")
    assert _pedir(anonimo).content == PNG and "/light_all/" in red["pedidos"][-1]
    _pedir(anonimo, "oscuro")
    assert "/voyager/" in red["pedidos"][-1]
