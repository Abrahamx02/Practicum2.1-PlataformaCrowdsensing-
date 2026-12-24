"""El paquete con el que la app instalada se pone al dia: completo, sin el panel, con su huella y apuntando solo a este servidor."""
import hashlib
import io
import os
import zipfile

import pytest

from backend import app_movil
from backend.config import CONFIG, RAIZ


@pytest.fixture
def publica(monkeypatch):
    monkeypatch.setattr(app_movil, "URL_PUBLICA", "https://urbanica.ejemplo.ec")
    monkeypatch.setattr(app_movil, "_armado", {})


def test_sin_direccion_publica_no_se_ofrece_nada(anonimo, monkeypatch):
    for mala in ("", "http://urbanica.ejemplo.ec", "https://a b", "https://x.ec/ruta"):
        monkeypatch.setattr(app_movil, "URL_PUBLICA", mala)
        r = anonimo.get("/api/v1/app/version").json()
        assert r["version"] == CONFIG["version_api"] and "paquete" not in r
        assert anonimo.get("/api/v1/app/paquete/" + "a" * 64 + ".zip").status_code == 404


def test_el_paquete_trae_la_app_y_no_el_panel(anonimo, publica):
    r = anonimo.get("/api/v1/app/version", headers={"Host": "otro.sitio.com", "X-Forwarded-Host": "otro.sitio.com"}).json()
    assert r["paquete"].startswith("https://urbanica.ejemplo.ec/api/v1/app/paquete/") and CONFIG["version_api"] in r["instalador"]
    zipeado = anonimo.get(r["paquete"].split("ejemplo.ec")[1])
    assert zipeado.status_code == 200 and len(zipeado.content) == r["bytes"] and hashlib.sha256(zipeado.content).hexdigest() == r["huella"]
    z = zipfile.ZipFile(io.BytesIO(zipeado.content))
    nombres = set(z.namelist())
    assert {"index.html", "js/main.js", "js/actualizar.js", "css/estilo.css", "iconos.svg"} <= nombres
    assert not [n for n in nombres if n.startswith(("panel/", "/", ".")) or ".." in n or n == "sw.js"]
    assert 'SERVIDOR = "https://urbanica.ejemplo.ec"' in z.read("js/destino.js").decode()
    pagina = z.read("index.html").decode()
    assert pagina.count("Content-Security-Policy") == 1 and "otro.sitio.com" not in pagina
    # todo lo que la web publica (menos el panel) esta en el paquete
    esperados = {os.path.relpath(os.path.join(c, a), os.path.join(RAIZ, "frontend")).replace(os.sep, "/") for c, _, aa in os.walk(os.path.join(RAIZ, "frontend")) for a in aa}
    assert {n for n in esperados if not n.startswith(("panel/", ".")) and n != "sw.js" and "/." not in n} == nombres


def test_la_huella_no_cambia_si_los_archivos_no_cambian(publica):
    una = app_movil.paquete()[1]
    app_movil._armado.clear()
    assert app_movil.paquete()[1] == una


def test_la_app_instalada_puede_preguntar_desde_su_origen(anonimo, publica):
    r = anonimo.get("/api/v1/app/version", headers={"Origin": "https://localhost"})
    assert r.headers["access-control-allow-origin"] == "https://localhost"
    assert "access-control-allow-origin" not in anonimo.get("/api/v1/app/version", headers={"Origin": "https://otra.pagina"}).headers


@pytest.mark.parametrize("huella", ["../../etc/passwd", "a" * 63, "g" * 64, "A" * 64])
def test_una_huella_rara_no_pasa(anonimo, publica, huella):
    assert anonimo.get("/api/v1/app/paquete/" + huella + ".zip").status_code in (404, 422)
