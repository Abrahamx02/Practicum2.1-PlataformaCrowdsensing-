"""El clima de la entrada: se puede apagar, un pedido por hora como mucho, y si el servicio falla la pantalla ni se entera."""
import datetime
import email.message
import gzip
import io
import json
import time
import urllib.error

import pytest

from backend import clima


def _pronostico(nubes=88.4, temperatura=17.6, cae=.6, simbolo="lightrain"):
    base = datetime.datetime.now(datetime.timezone.utc).replace(minute=0, second=0, microsecond=0)
    return {"properties": {"timeseries": [{"time": (base + datetime.timedelta(hours=h)).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "data": {"instant": {"details": {"cloud_area_fraction": nubes, "air_temperature": temperatura}},
                     "next_1_hours": {"summary": {"symbol_code": simbolo}, "details": {"precipitation_amount": cae}}}} for h in range(20)]}}


class _Respuesta(io.BytesIO):
    def __init__(self, datos, **cabeceras):
        super().__init__(datos if isinstance(datos, bytes) else json.dumps(datos).encode())
        self.headers = email.message.Message()
        for nombre, valor in cabeceras.items():
            self.headers[nombre.replace("_", "-")] = valor


@pytest.fixture
def servicio(monkeypatch):
    """Un MET Norway de mentira: guarda lo que se le pide y responde lo que diga la prueba."""
    pedidos, responde = [], {"con": lambda: _Respuesta(_pronostico(), Last_Modified="Thu, 24 Dec 2026 12:00:00 GMT")}

    def abrir(pedido, timeout):
        pedidos.append(pedido)
        assert timeout <= 5
        return responde["con"]()
    monkeypatch.setattr(clima.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(clima, "CLIMA_ACTIVO", True)
    monkeypatch.setattr(clima, "_estado", {"horas": [], "pedir_desde": 0.0, "cambio": None, "falla": ""})
    return pedidos, responde


def test_apagado_no_se_pide_nada(cliente, servicio, monkeypatch):
    monkeypatch.setattr(clima, "CLIMA_ACTIVO", False)
    assert cliente.get("/api/v1/clima").json() == {} and servicio[0] == []


def test_dice_como_esta_el_cielo_y_se_presenta(cliente, servicio):
    r = cliente.get("/api/v1/clima")
    assert r.json() == {"nubes": 88, "lluvia": 1, "temperatura": 18, "credito": "MET Norway"}
    pedido = servicio[0][0]
    assert "github.com" in pedido.get_header("User-agent") and pedido.full_url.endswith("lat=-3.995&lon=-79.218")
    for _ in range(5):
        cliente.get("/api/v1/clima")
    assert len(servicio[0]) == 1                       # muchas visitas, un solo pedido
    # una llovizna de decimas anunciada para toda la sierra no es lluvia en la pantalla
    assert [clima.leer_respuesta(_pronostico(cae=c))[0]["lluvia"] for c in (0, .1, .4, .5, 3)] == [0, 0, 0, 1, 2]
    # lo piden comprimido; y un archivo que se infla sin fin no pasa
    assert pedido.get_header("Accept-encoding") == "gzip"
    clima._estado.update(horas=[], pedir_desde=0.0, cambio=None)
    servicio[1]["con"] = lambda: _Respuesta(gzip.compress(json.dumps(_pronostico(nubes=100, cae=0, simbolo="cloudy")).encode()), Content_Encoding="gzip")
    assert cliente.get("/api/v1/clima").json()["nubes"] == 100
    clima._estado.update(horas=[], pedir_desde=0.0, cambio=None)
    servicio[1]["con"] = lambda: _Respuesta(gzip.compress(b" " * (clima.MAXIMO_BYTES * 3)), Content_Encoding="gzip")
    assert cliente.get("/api/v1/clima").json() == {}


def test_si_no_cambio_se_usa_lo_guardado(cliente, servicio):
    pedidos, responde = servicio
    cliente.get("/api/v1/clima")
    clima._estado["pedir_desde"] = 0

    def sin_cambios():
        raise urllib.error.HTTPError("https://api.met.no", 304, "Not Modified", _Respuesta({}).headers, None)
    responde["con"] = sin_cambios
    assert cliente.get("/api/v1/clima").json()["lluvia"] == 1
    assert pedidos[1].get_header("If-modified-since") == "Thu, 24 Dec 2026 12:00:00 GMT" and clima.estado() == "MET Norway"


@pytest.mark.parametrize("respuesta", [b"<html>", {}, {"properties": {"timeseries": []}}, _pronostico(nubes=900), _pronostico(temperatura=float("nan")), b"x" * 1_600_000])
def test_una_respuesta_rara_no_rompe_nada(cliente, servicio, respuesta):
    pedidos, responde = servicio
    responde["con"] = lambda: _Respuesta(respuesta)
    assert cliente.get("/api/v1/clima").json() == {}
    assert cliente.get("/api/v1/clima").status_code == 200 and len(pedidos) == 1      # y no se le insiste
    assert "no responde" in clima.estado()


def test_no_se_pregunta_antes_de_la_hora_que_pide_el_servicio(cliente, servicio):
    servicio[1]["con"] = lambda: _Respuesta(_pronostico(cae=5, simbolo="heavyrain"), Expires=email.utils.formatdate(time.time() + 3000, usegmt=True))
    assert cliente.get("/api/v1/clima").json()["lluvia"] == 2
    assert 2900 < clima._estado["pedir_desde"] - time.time() <= 3001


def test_con_datos_viejos_se_calla(cliente, servicio):
    cliente.get("/api/v1/clima")
    for h in clima._estado["horas"]:
        h["desde"] -= 86400
    clima._estado["pedir_desde"] = time.time() + 900
    assert cliente.get("/api/v1/clima").json() == {}
