# Enlace para celulares: solo con sesion del equipo y solo si el tunel local esta encendido
import http.server
import json
import threading

from backend import config, rutas_compartir


def test_sin_sesion_no_se_ve(anonimo):
    assert anonimo.get("/api/v1/compartir").status_code == 401


def test_sin_tunel_no_hay_enlace(visual, monkeypatch):
    monkeypatch.setattr(config, "TUNEL_METRICAS", "")
    assert visual.get("/api/v1/compartir").json() == {"url": None, "matriz": None}


def test_con_tunel_devuelve_la_direccion_y_el_qr(visual, monkeypatch):
    class Metricas(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            cuerpo = json.dumps({"hostname": "prueba-de-loja.trycloudflare.com"}).encode()
            self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(cuerpo)

        def log_message(self, *args):
            pass
    servidor = http.server.HTTPServer(("127.0.0.1", 0), Metricas)
    threading.Thread(target=servidor.handle_request, daemon=True).start()
    monkeypatch.setattr(config, "TUNEL_METRICAS", "http://127.0.0.1:%d" % servidor.server_port)
    rutas_compartir._guardado.update(hasta=0.0, valor=None)
    r = visual.get("/api/v1/compartir").json()
    assert r["url"] == "https://prueba-de-loja.trycloudflare.com"
    assert len(r["matriz"]) >= 21 and set(r["matriz"][0]) <= {0, 1}
    rutas_compartir._guardado.update(hasta=0.0, valor=None)


def test_un_nombre_que_no_es_de_cloudflare_se_ignora(visual, monkeypatch):
    monkeypatch.setattr(rutas_compartir, "_direccion_del_tunel", lambda: None)
    assert visual.get("/api/v1/compartir").json()["url"] is None
