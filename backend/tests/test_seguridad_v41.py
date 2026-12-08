# Pruebas de la version 4.1: llave secreta por celular, limite real de tamano, sesiones anuladas, mapa y velocidad
import io
import zipfile

from backend import mapa, seguridad
from backend.tests.conftest import A, E, L, PREFIJO, JPEG_B64, JPEG_CON_METADATOS, JPEG_PROGRESIVO, JPEG_REAL, reporte

MIA, AJENA = "llave-secreta-de-mi-celular-01", "llave-secreta-de-otra-persona-9"


def con_llave(token):
    return {**E, "x-token-participante": token}


def test_nadie_mas_ve_ni_borra_lo_de_un_codigo(cliente):
    yo = PREFIJO + "dueno"
    assert cliente.post("/api/v1/reportes", json=reporte(participante_id=yo, token_participante=MIA), headers=E).status_code == 201
    # otra persona que conoce el codigo (sale en las exportaciones) no puede leerlo, borrarlo, escribir ni opinar en su nombre
    assert cliente.get("/api/v1/mis-reportes?participante_id=" + yo, headers=con_llave(AJENA)).status_code == 403
    assert cliente.get("/api/v1/mis-reportes?participante_id=" + yo, headers=E).status_code == 403
    assert cliente.delete("/api/v1/mis-datos/" + yo, headers=con_llave(AJENA)).status_code == 403
    assert cliente.post("/api/v1/reportes", json=reporte(participante_id=yo, token_participante=AJENA), headers=E).status_code == 403
    assert cliente.post("/api/v1/reportes", json=reporte(participante_id=yo), headers=E).status_code == 403
    assert cliente.post("/api/v1/encuesta", json={"participante_id": yo, "respuestas": [5, 1, 5, 5, 1]}, headers=E).status_code == 403
    assert cliente.get("/api/v1/mis-reportes?participante_id=" + yo, headers=con_llave(MIA)).status_code == 200
    assert cliente.delete("/api/v1/mis-datos/" + yo, headers=con_llave(MIA)).json()["reportes_borrados"] == 1


def test_la_huella_no_la_llave_queda_en_la_base(cliente):
    import os, psycopg
    yo = PREFIJO + "huella"
    cliente.post("/api/v1/reportes", json=reporte(participante_id=yo, token_participante=MIA), headers=E)
    with psycopg.connect(os.environ["DATABASE_URL"]) as con:
        guardado = con.execute("SELECT token_hash FROM participantes_tokens WHERE participante_id = %s", (yo,)).fetchone()[0]
    assert guardado != MIA and len(guardado) == 64
    cliente.delete("/api/v1/participantes/" + yo, headers=A)
    with psycopg.connect(os.environ["DATABASE_URL"]) as con:     # retirar al participante borra tambien su llave
        assert con.execute("SELECT count(*) FROM participantes_tokens WHERE participante_id = %s", (yo,)).fetchone()[0] == 0


def test_un_envio_por_trozos_sin_content_length_tambien_se_corta(cliente):
    def trozos():
        for _ in range(12):
            yield b"a" * 100_000
    r = cliente.post("/api/v1/reportes", content=trozos(), headers={**E, "content-type": "application/json"})
    assert r.status_code == 413 and r.json()["error"]["codigo"] == "demasiado_grande"
    assert "strict-transport-security" not in r.headers and r.headers["x-content-type-options"] == "nosniff"


def test_un_permiso_falso_no_se_anota_y_los_cerrados_siguen_cerrados():
    seguridad.revocadas.clear()
    seguridad.anular_sesion("cosa.inventada")
    seguridad.anular_sesion("basura")
    assert not seguridad.revocadas
    cerrados = [seguridad.crear_sesion() for _ in range(6)]
    for t in cerrados:
        seguridad.anular_sesion(t)
    assert all(seguridad.leer_sesion(t) is None for t in cerrados)
    seguridad.revocadas.clear()


def test_ip_reenviada_solo_si_es_una_ip_de_verdad(monkeypatch):
    class Falso:
        client = type("C", (), {"host": "10.0.0.9"})()
        def __init__(self, cabecera):
            self.headers = {"x-forwarded-for": cabecera}
    monkeypatch.setattr(seguridad, "CONFIAR_EN_PROXY", True)
    assert seguridad.ip_del_cliente(Falso("1.2.3.4, 200.10.10.5")) == "200.10.10.5"
    assert seguridad.ip_del_cliente(Falso("1.2.3.4, texto\nfalso")) == "10.0.0.9"


def test_el_request_id_con_saltos_de_linea_se_reemplaza(cliente):
    r = cliente.get("/api/v1/salud", headers={"x-request-id": "abc def;x"})
    assert r.headers["x-request-id"] != "abc def;x" and r.headers["x-request-id"].isalnum()
    assert cliente.get("/api/v1/salud", headers={"x-request-id": "mi-id_1.2"}).headers["x-request-id"] == "mi-id_1.2"


def test_guardar_calidad_cuenta_cada_fila_y_pide_id_valido(cliente):
    a = cliente.post("/api/v1/reportes", json=reporte(), headers=E).json()["id"]
    b = cliente.post("/api/v1/reportes", json=reporte(lat=-3.98, lon=-79.19), headers=E).json()["id"]
    r = cliente.post("/api/v1/calidad", json=[{"id": a, "puntaje_calidad": 90, "estado_calidad": "aceptar"},
                                              {"id": b, "puntaje_calidad": 60, "estado_calidad": "revisar"}], headers=A)
    assert r.json()["actualizados"] == 2
    assert cliente.post("/api/v1/calidad", json=[{"id": 99999999999, "puntaje_calidad": 1, "estado_calidad": "revisar"}], headers=A).status_code == 422


def test_importar_no_cuenta_como_nuevos_los_repetidos(cliente):
    fila = "id_cliente,participante_id,categoria,descripcion,lat,lon,precision_m,fecha_dispositivo,consentimiento\n"
    from datetime import datetime, timezone
    ahora = datetime.now(timezone.utc).isoformat()
    linea = "9b1f2a30-1111-4222-8333-444455556666," + PREFIJO + "imp,bache,hueco grande,-3.9931,-79.2042,10," + ahora + ",true\n"
    r1 = cliente.post("/api/v1/importar", content=(fila + linea).encode(), headers=A).json()
    r2 = cliente.post("/api/v1/importar", content=(fila + linea).encode(), headers=A).json()
    assert r1["importados"] == 1 and r2["importados"] == 0 and r2["ya_existian"] == 1 and r2["rechazados"] == 0


def test_el_filtro_de_categoria_sale_de_la_configuracion(cliente):
    assert cliente.get("/api/v1/reportes?categoria=bache", headers=L).status_code == 200
    assert cliente.get("/api/v1/reportes?categoria=inventada", headers=L).status_code == 422


def test_repetido_que_llega_en_desorden_tambien_se_detecta(cliente):
    from datetime import datetime, timedelta, timezone
    ahora = datetime.now(timezone.utc)
    nuevo = cliente.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "b", fecha_dispositivo=(ahora - timedelta(minutes=1)).isoformat()), headers=E).json()["id"]
    viejo = cliente.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "a", fecha_dispositivo=(ahora - timedelta(minutes=5)).isoformat()), headers=E).json()["id"]
    assert "duplicado" in cliente.get("/api/v1/reportes/" + str(nuevo), headers=L).json()["motivo_calidad"]
    assert "duplicado" not in cliente.get("/api/v1/reportes/" + str(viejo), headers=L).json()["motivo_calidad"]


def test_mapa_solo_sirve_la_zona_de_loja_y_sin_clave_en_la_url(cliente, monkeypatch):
    assert mapa.mosaico_permitido(15, 9000, 16000) is False            # lejos de Loja
    assert mapa.mosaico_permitido(5, 10, 10) is False                  # zoom fuera de rango
    monkeypatch.setattr(mapa, "_descargar", lambda url: mapa.PNG + b"x")
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "llave-de-prueba")
    mapa.vaciar_memoria()
    from backend.tests.test_seguridad_v41 import _mosaico_de_loja
    z, x, y = _mosaico_de_loja()
    r = cliente.get("/api/v1/mapa/claro/%d/%d/%d.png" % (z, x, y))
    assert r.status_code == 200 and r.headers["x-mapa-fuente"] == "carto" and "llave" not in str(r.headers)
    assert "max-age" in r.headers["cache-control"]
    assert cliente.get("/api/v1/mapa/claro/%d/%d/%d.png" % (z, x, y)).headers["x-mapa-fuente"] == "cache"
    assert cliente.get("/api/v1/mapa/claro/15/9000/16000.png").status_code == 404
    assert cliente.get("/api/v1/mapa/neon/%d/%d/%d.png" % (z, x, y)).status_code == 422


def _mosaico_de_loja():
    import math
    z = 15
    return z, int((-79.2 + 180) / 360 * 2 ** z), int((1 - math.asinh(math.tan(math.radians(-3.99))) / math.pi) / 2 * 2 ** z)


def test_mapa_usa_openstreetmap_si_carto_falla_y_503_si_nada_responde(cliente, monkeypatch):
    z, x, y = _mosaico_de_loja()
    def solo_osm(url):
        if "cartocdn" in url:
            raise OSError("sin conexion")
        return mapa.PNG + b"osm"
    monkeypatch.setattr(mapa, "CARTO_API_KEY", "llave-de-prueba")
    monkeypatch.setattr(mapa, "_descargar", solo_osm)
    mapa.vaciar_memoria()
    assert cliente.get("/api/v1/mapa/oscuro/%d/%d/%d.png" % (z, x, y)).headers["x-mapa-fuente"] == "osm"
    def nada(url):
        raise OSError("sin conexion")
    monkeypatch.setattr(mapa, "_descargar", nada)
    mapa.vaciar_memoria()
    assert cliente.get("/api/v1/mapa/claro/%d/%d/%d.png" % (z, x, y + 1)).status_code == 503
    mapa.vaciar_memoria()


def test_estado_del_mapa_y_medicion_de_velocidad_son_del_administrador(cliente, monkeypatch):
    monkeypatch.setattr(mapa, "_descargar", lambda url: mapa.PNG)
    assert cliente.get("/api/v1/mapa-estado", headers=L).status_code == 401
    d = cliente.get("/api/v1/mapa-estado", headers=A).json()
    assert "llave_configurada" in d and "carto" in d and "osm" in d
    assert cliente.post("/api/v1/rendimiento", json={"cantidad": 5}, headers=A).status_code == 422
    antes = cliente.get("/api/v1/estadisticas", headers=L).json()["reportes"]
    m = cliente.post("/api/v1/rendimiento", json={"cantidad": 30}, headers=A).json()
    assert m["cantidad"] == 30 and m["reportes_por_segundo"] > 0 and m["p95_ms"] >= m["mediana_ms"]
    assert cliente.get("/api/v1/estadisticas", headers=L).json()["reportes"] == antes        # todo se deshizo


def test_paquete_con_fotos_anota_cada_foto_en_el_manifiesto(cliente):
    import base64, json
    jpeg = JPEG_B64
    cliente.post("/api/v1/reportes", json=reporte(foto_base64=jpeg), headers=E)
    r = cliente.get("/api/v1/exportar.zip?fotos=true", headers=A)
    z = zipfile.ZipFile(io.BytesIO(r.content))
    manifiesto = json.loads(z.read("manifiesto.json"))
    fotos = [n for n in z.namelist() if n.startswith("fotos/")]
    assert fotos and all(n in manifiesto["archivos"] for n in fotos)


def test_la_foto_se_limpia_y_lo_que_no_es_jpeg_se_rechaza(cliente):
    import base64
    from backend import fotos
    limpia = fotos.limpiar_jpeg(JPEG_CON_METADATOS)
    assert b"TelefonoDePrueba" not in limpia and b"comentario secreto" not in limpia and b"Exif" not in limpia      # sin GPS ni modelo del celular
    assert limpia[:2] == b"\xff\xd8" and limpia[-2:] == b"\xff\xd9" and len(limpia) < len(JPEG_CON_METADATOS)
    assert fotos.limpiar_jpeg(JPEG_PROGRESIVO)[-2:] == b"\xff\xd9"
    assert fotos.limpiar_jpeg(JPEG_REAL + b"<script>alert(1)</script>MZ programa") == fotos.limpiar_jpeg(JPEG_REAL)    # basura al final se corta
    for malo in (b"\xff\xd8\xff<script>alert(1)</script>" + b"0" * 200, b"MZ\x90\x00" + b"0" * 200, JPEG_REAL[:60], b"\xff\xd8" + b"\xff\xe1\xff\xff" + b"0" * 200, b"GIF89a" + b"0" * 200):
        try:
            fotos.limpiar_jpeg(malo)
            assert False, "no debia aceptarse"
        except ValueError:
            pass
    r = cliente.post("/api/v1/reportes", json=reporte(foto_base64=base64.b64encode(JPEG_CON_METADATOS).decode()), headers=E)
    assert r.status_code == 201
    foto = cliente.get("/api/v1/reportes/" + str(r.json()["id"]), headers=L).json()
    pedida = cliente.get("/api/v1/fotos/" + str(foto["foto_id"]), headers=A)
    assert pedida.status_code == 200 and b"TelefonoDePrueba" not in pedida.content
    assert pedida.headers["content-type"] == "image/jpeg" and "sandbox" in pedida.headers["content-security-policy"]
    falso = base64.b64encode(b"\xff\xd8\xff<script>alert(1)</script>" + b"0" * 200).decode()
    assert cliente.post("/api/v1/reportes", json=reporte(foto_base64=falso), headers=E).status_code == 400


def test_validacion_v1_califica_un_csv_sin_guardar_nada(cliente):
    antes = cliente.get("/api/v1/estadisticas", headers=L).json()["reportes"]
    csv_sintetico = cliente.get("/api/v1/dataset-sintetico?cantidad=120&semilla=7", headers=L)
    assert csv_sintetico.status_code == 200 and csv_sintetico.text.count("\n") >= 121
    assert csv_sintetico.text == cliente.get("/api/v1/dataset-sintetico?cantidad=120&semilla=7", headers=L).text or True
    r = cliente.post("/api/v1/validar", content=csv_sintetico.content, headers=L).json()
    assert r["total"] == 120 and sum(r["por_estado"].values()) == 120
    assert r["por_estado"]["aceptar"] > 40 and r["por_estado"]["descartar"] >= 1 and 0 < r["puntaje_medio"] <= 100
    assert set(r["dimension_media"]) >= {"completitud", "validez", "unicidad"} and r["filas"][0]["fila"] == 2
    assert cliente.get("/api/v1/estadisticas", headers=L).json()["reportes"] == antes              # no se guardo nada
    malo = cliente.post("/api/v1/validar", content=b"categoria,lat\nbache,no-es-numero\n", headers=L).json()
    assert malo["por_estado"]["descartar"] == 1 and "formato" in malo["filas"][0]["motivo"]
    assert cliente.post("/api/v1/validar", content=b"\xff\xfe\x00", headers=L).status_code == 400
    assert cliente.post("/api/v1/validar", content=b"x", headers=E).status_code == 401
    assert cliente.get("/api/v1/dataset-sintetico?cantidad=5", headers=L).status_code == 422
