# 6.7: el area atendida son las parroquias (no el rectangulo del piloto), lo que se le dice a la persona al enviar y «Cómo llegar»
import io
import json

import psycopg
import pytest

from backend import caminos, mapa
from backend.config import CONFIG
from backend.tests.conftest import PREFIJO, URL, enviar, reporte, token_de

CARIGAN = {"lat": -3.9550, "lon": -79.2300}       # muy lejos del campus, dentro de la parroquia Carigan
FUERA = {"lat": -3.90, "lon": -79.30}
AJUSTES = "/api/v1/ajustes"


def leer(c, i):
    return c.get("/api/v1/reportes/" + str(i)).json()


def test_toda_la_ciudad_esta_dentro_del_area(anonimo, visual):
    fila = leer(visual, enviar(anonimo, **CARIGAN))
    assert fila["zona"] == "Carigán" and fila["estado_calidad"] == "aceptar" and "fuera" not in fila["motivo_calidad"]
    fila = leer(visual, enviar(anonimo, participante_id=PREFIJO + "sur", lat=-4.0350, lon=-79.2030, categoria="agua"))
    assert fila["zona"] and fila["estado_calidad"] == "aceptar"


def test_la_app_recibe_el_contorno_del_area(anonimo):
    area = anonimo.get("/api/v1/configuracion").json()["area"]
    assert area["fuera"] == "descartar" and area["contorno"]
    puntos = [p for anillo in area["contorno"] for p in anillo]
    assert len(puntos) < 600 and min(p[0] for p in puntos) < -79.25 and max(p[1] for p in puntos) > -3.94      # [lon, lat], toda la ciudad


def test_lo_descartado_por_el_rectangulo_viejo_se_recupera(anonimo, visual, operador):
    from backend import repositorio
    a, b = enviar(anonimo, **CARIGAN), enviar(anonimo, participante_id=PREFIJO + "mano", categoria="agua", **CARIGAN)
    with psycopg.connect(URL) as con:
        con.execute("UPDATE reportes SET estado_calidad = 'descartar', motivo_calidad = 'fuera de la zona' WHERE id = ANY(%s)", ([a, b],))
        con.execute("UPDATE reportes SET revisado = true WHERE id = %s", (b,))
        con.execute(open("backend/migraciones/017_despliegue_municipal.sql", encoding="utf-8").read())
        repositorio.recalcular_calidad(con, solo_pendientes=True)
    assert leer(visual, a)["estado_calidad"] == "aceptar"
    assert leer(visual, b)["estado_calidad"] == "descartar"          # esa la decidio una persona


def test_fuera_del_area_se_puede_mandar_a_revision(admin, anonimo, visual):
    admin.put(AJUSTES, json={"calidad.fuera_de_area": "revisar"})
    try:
        r = anonimo.post("/api/v1/reportes", json=reporte(**FUERA)).json()
        assert r["resultado"] == "fuera_de_area" and leer(visual, r["id"])["estado_calidad"] == "revisar"
    finally:
        admin.post(AJUSTES + "/restablecer", json={"claves": ["calidad.fuera_de_area"]})
    r = anonimo.post("/api/v1/reportes", json=reporte(categoria="agua", **FUERA)).json()
    assert r["resultado"] == "fuera_de_area" and leer(visual, r["id"])["estado_calidad"] == "descartar"


def test_al_enviar_se_dice_si_es_nuevo_apoyo_o_repetido(anonimo):
    uno = anonimo.post("/api/v1/reportes", json=reporte()).json()
    assert uno["resultado"] == "nuevo" and uno["personas"] == 1 and uno["problema"] is None
    apoyo = anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "vecina")).json()
    assert (apoyo["resultado"], apoyo["problema"], apoyo["personas"], apoyo["problema_propio"]) == ("apoyo", uno["id"], 2, False)
    otra_vez = anonimo.post("/api/v1/reportes", json=reporte()).json()
    assert (otra_vez["resultado"], otra_vez["problema"], otra_vez["problema_propio"]) == ("repetido", uno["id"], True)
    mios = anonimo.get("/api/v1/mis-reportes", params={"participante_id": PREFIJO + "auto"}, headers={"x-token-participante": token_de(PREFIJO + "auto")}).json()
    por_id = {m["id"]: m for m in mios}
    assert por_id[otra_vez["id"]]["repetido"] and por_id[otra_vez["id"]]["problema"] == uno["id"] and not por_id[uno["id"]]["repetido"]


def test_avisa_antes_de_enviar_si_ya_lo_reporto_ella_misma(anonimo):
    mio = enviar(anonimo)
    p = {"lat": -3.9931, "lon": -79.2042, "categoria": "bache"}
    assert anonimo.get("/api/v1/reportes/similares", params=p).json()["propio"] is None
    con_codigo = {**p, "participante_id": PREFIJO + "auto"}
    r = anonimo.get("/api/v1/reportes/similares", params=con_codigo, headers={"x-token-participante": token_de(PREFIJO + "auto")}).json()
    assert r["propio"]["id"] == mio and r["numero"] == mio
    # con la llave de otro celular no se sabe nada de esa persona
    r = anonimo.get("/api/v1/reportes/similares", params=con_codigo, headers={"x-token-participante": token_de(PREFIJO + "intruso")}).json()
    assert r["propio"] is None


def test_el_grupo_separa_apoyos_de_repetidos(anonimo, operador):
    uno = enviar(anonimo)
    enviar(anonimo, participante_id=PREFIJO + "vecina")
    enviar(anonimo)
    grupo = leer(operador, uno)["grupo"]
    assert sorted(g["misma_persona"] for g in grupo) == [False, True]


def test_la_bandeja_no_muestra_descartados_salvo_que_se_pidan(anonimo, operador):
    antes = operador.get("/api/v1/incidencias/resumen").json()["total"]
    malo = enviar(anonimo, **FUERA)
    assert operador.get("/api/v1/incidencias/resumen").json()["total"] == antes
    lista = operador.get("/api/v1/reportes", params={"principales": True, "sin_descartados": True}).json()["datos"]
    assert malo not in [r["id"] for r in lista]
    assert malo in [r["id"] for r in operador.get("/api/v1/reportes", params={"estado": "descartar"}).json()["datos"]]


def test_csv_en_espanol_y_para_excel(anonimo, visual):
    enviar(anonimo)
    lineas = visual.get("/api/v1/exportar.csv").text.lstrip("\ufeff").splitlines()
    fila = dict(zip(lineas[0].split(","), lineas[-1].split(",")))
    assert fila["consentimiento"] == "verdadero" and fila["revisado"] == "falso" and len(fila["fecha_loja"]) == 16
    excel = visual.get("/api/v1/exportar.csv?separador=punto_y_coma").text.lstrip("\ufeff").splitlines()
    fila = dict(zip(excel[0].split(";"), excel[-1].split(";")))
    assert fila["lat"].startswith("-3,99")
    assert visual.get("/api/v1/exportar.csv?separador=tab").status_code == 422


def test_el_csv_exportado_se_puede_volver_a_importar(admin):
    csv = ("participante_id,categoria,descripcion,lat,lon,fecha_dispositivo,consentimiento,ubicacion_ajustada\n"
           + PREFIJO + "papel,bache,hueco,-3.9931,-79.2042,2026-12-01T10:00:00Z,verdadero,falso\n")
    r = admin.post("/api/v1/importar", content=csv.encode(), headers={"content-type": "text/csv"}).json()
    assert r["importados"] == 1, r


def test_usuario_con_tilde_explica_que_esta_mal(admin):
    r = admin.post("/api/v1/usuarios", json={"usuario": "maría pérez", "nombre": "", "rol": "operador"})
    assert r.status_code == 422 and "sin tildes" in json.dumps(r.json(), ensure_ascii=False)


# ---------- como llegar ----------
OSRM = {"routes": [{"distance": 812.4, "duration": 130.2, "geometry": {"coordinates": [[-79.2, -3.99], [-79.201, -3.991], [-79.2042, -3.9931]]}, "legs": [{"steps": [
    {"name": "Calle Bolívar", "distance": 300, "maneuver": {"type": "depart", "bearing_after": 182, "location": [-79.2, -3.99]}},
    {"name": "Av. Universitaria", "distance": 512.4, "maneuver": {"type": "turn", "modifier": "right", "location": [-79.201, -3.991]}},
    {"name": "", "distance": 0, "maneuver": {"type": "arrive", "modifier": "left", "location": [-79.2042, -3.9931]}}]}]}]}


class _Respuesta(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False


@pytest.fixture
def servicio(monkeypatch):
    """Un servicio de rutas de mentira: guarda lo que se le pidio y responde lo que se le diga."""
    pedidos, estado = [], {"cuerpo": json.dumps(OSRM).encode()}

    def abrir(pedido, timeout=0):
        pedidos.append(pedido)
        if isinstance(estado["cuerpo"], Exception):
            raise estado["cuerpo"]
        return _Respuesta(estado["cuerpo"])
    monkeypatch.setattr(caminos.urllib.request, "urlopen", abrir)
    monkeypatch.setattr(caminos, "RUTAS_ACTIVAS", True)
    monkeypatch.setattr(caminos, "PAUSA_S", 0)
    caminos._memoria.clear()
    caminos._descansa_hasta[0] = 0
    yield pedidos, estado
    caminos._memoria.clear()
    caminos._descansa_hasta[0] = 0


AQUI = {"lat": -3.99, "lon": -79.2}


def test_la_ruta_llega_en_espanol_y_se_guarda_un_rato(anonimo, operador, visual, servicio):
    pedidos, _ = servicio
    ruta = "/api/v1/reportes/" + str(enviar(anonimo)) + "/ruta"
    r = operador.post(ruta, json=AQUI).json()
    assert r["tipo"] == "calles" and r["distancia_m"] == 812 and r["puntos"][0] == [-3.99, -79.2]
    assert [p["texto"] for p in r["pasos"]] == ["Sal hacia el sur por Calle Bolívar", "Gira a la derecha en Av. Universitaria", "Llegaste: el problema está a la izquierda"]
    assert "OpenStreetMap" in r["credito"] and pedidos[0].get_header("User-agent").startswith("Urbanica/")
    assert visual.post(ruta, json=AQUI).json()["tipo"] == "calles" and len(pedidos) == 1       # la segunda sale de la memoria
    operador.post(ruta, json={**AQUI, "modo": "pie"})
    assert "routed-foot" in pedidos[1].full_url


def test_si_el_servicio_falla_queda_la_linea_recta(anonimo, operador, servicio):
    _, estado = servicio
    ruta = "/api/v1/reportes/" + str(enviar(anonimo)) + "/ruta"
    roto = json.loads(json.dumps(OSRM))
    roto["routes"][0]["geometry"]["coordinates"][1] = [999, 999]
    for cuerpo in (OSError("sin red"), b"<html>", b'{"routes": []}', json.dumps(roto).encode()):
        estado["cuerpo"] = cuerpo
        caminos._descansa_hasta[0] = 0
        r = operador.post(ruta, json=AQUI)
        assert r.status_code == 200 and r.json()["tipo"] == "recta" and len(r.json()["puntos"]) == 2 and r.json()["distancia_m"] > 400


def test_la_ruta_pide_sesion_y_desde_lejos_no_da_error(anonimo, admin, operador, servicio):
    pedidos, _ = servicio
    ruta = "/api/v1/reportes/" + str(enviar(anonimo)) + "/ruta"
    assert anonimo.post(ruta, json=AQUI).status_code == 401
    assert admin.post(ruta, json=AQUI).status_code == 403
    # desde otra ciudad hay respuesta (la linea recta), pero no se consulta el servicio: no sirve de proxy para todo el mundo
    lejos = operador.post(ruta, json={"lat": -0.18, "lon": -78.47})
    assert lejos.status_code == 200 and lejos.json()["tipo"] == "recta" and lejos.json()["lejos"] is True and lejos.json()["distancia_m"] > 400_000
    assert operador.post(ruta, json={**AQUI, "modo": "avion"}).status_code == 422
    assert operador.post("/api/v1/reportes/2147483000/ruta", json=AQUI).status_code == 404
    assert pedidos == []
    for _ in range(41):
        ultimo = operador.post(ruta, json=AQUI)
    assert ultimo.status_code == 429


def test_a_todo_reporte_que_existe_se_puede_llegar(anonimo, operador, servicio):
    """También a los que están fuera de las parroquias, a los repetidos y a los descartados."""
    fuera, uno = enviar(anonimo, **FUERA), enviar(anonimo)
    for reporte_id in (fuera, uno, enviar(anonimo), enviar(anonimo, lat=-2.5, lon=-78.0)):
        r = operador.post("/api/v1/reportes/" + str(reporte_id) + "/ruta", json=AQUI)
        assert r.status_code == 200 and len(r.json()["puntos"]) >= 2


def test_el_mapa_cubre_toda_la_ciudad():
    z = CONFIG["zona"]
    assert mapa.area_permitida(z["lon_min"], z["lat_min"], z["lon_max"], z["lat_max"])
