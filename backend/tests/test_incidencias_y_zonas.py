# Incidencias (operador municipal), zonas y filtros por zona y por tiempo
from datetime import datetime, timedelta, timezone

import psycopg

from backend.tests.conftest import JPEG_B64, URL, enviar

CUADRO = {"type": "Polygon", "coordinates": [[[-79.2050, -3.9940], [-79.2030, -3.9940], [-79.2030, -3.9920], [-79.2050, -3.9920], [-79.2050, -3.9940]]]}


def test_cada_reporte_cae_en_su_zona(anonimo, operador):
    dentro = enviar(anonimo)                                   # -3.9931, -79.2042: dentro de la zona del piloto
    fuera = enviar(anonimo, lat=-2.5, lon=-78.0)
    assert operador.get("/api/v1/reportes/" + str(dentro)).json()["zona"] == "El Sagrario"   # parroquias urbanas (migracion 015)
    assert operador.get("/api/v1/reportes/" + str(fuera)).json()["zona"] is None


def test_filtrar_por_zona(anonimo, operador, admin):
    zona = admin.post("/api/v1/zonas", json={"nombre": "Prueba cuadra", "geometria": CUADRO})
    assert zona.status_code == 201 and zona.json()["reportes_reasignados"] >= 0
    zona_id = zona.json()["id"]
    dentro = enviar(anonimo)
    lejos = enviar(anonimo, lat=-4.005, lon=-79.19)
    ids = [r["id"] for r in operador.get("/api/v1/reportes", params={"zona": zona_id}).json()["datos"]]
    assert dentro in ids and lejos not in ids
    fuera_de_todas = [r["id"] for r in operador.get("/api/v1/reportes", params={"zona": 0}).json()["datos"]]
    assert dentro not in fuera_de_todas


def test_filtrar_por_tiempo_y_hora_del_dia(anonimo, visual):
    nuevo = enviar(anonimo)
    ayer = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    manana = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    assert nuevo in [r["id"] for r in visual.get("/api/v1/reportes", params={"desde": ayer, "hasta": manana}).json()["datos"]]
    assert nuevo not in [r["id"] for r in visual.get("/api/v1/reportes", params={"hasta": ayer}).json()["datos"]]
    hora_local = (datetime.now(timezone.utc) - timedelta(hours=5)).hour
    assert nuevo in [r["id"] for r in visual.get("/api/v1/reportes", params={"hora_desde": hora_local, "hora_hasta": hora_local}).json()["datos"]]
    otra = (hora_local + 12) % 24
    assert nuevo not in [r["id"] for r in visual.get("/api/v1/reportes", params={"hora_desde": otra, "hora_hasta": otra}).json()["datos"]]
    assert visual.get("/api/v1/reportes", params={"desde": manana, "hasta": ayer}).status_code == 422


def test_filtros_por_area_texto_categoria_y_fotos(anonimo, visual):
    con_foto = enviar(anonimo, descripcion="luminaria rota junto al parque", categoria="luminaria_danada", fotos_base64=[JPEG_B64])
    otro = enviar(anonimo, lat=-4.005, lon=-79.19, descripcion="algo distinto")
    def ids(**p):
        return [r["id"] for r in visual.get("/api/v1/reportes", params=p).json()["datos"]]
    assert con_foto in ids(texto="parque") and otro not in ids(texto="parque")
    assert ids(texto="#" + str(otro)) == [otro]
    assert con_foto in ids(categoria="luminaria_danada,basura") and otro not in ids(categoria="luminaria_danada")
    assert con_foto in ids(con_fotos="true") and otro not in ids(con_fotos="true")
    assert otro in ids(bbox="-79.195,-4.01,-79.185,-4.0") and con_foto not in ids(bbox="-79.195,-4.01,-79.185,-4.0")
    assert visual.get("/api/v1/reportes", params={"bbox": "1,2,3"}).status_code == 422
    assert visual.get("/api/v1/reportes", params={"categoria": "inventada"}).status_code == 422


def test_cambiar_estado_deja_historial(anonimo, operador):
    nuevo = enviar(anonimo)
    r = operador.patch("/api/v1/incidencias/" + str(nuevo), json={"estado_atencion": "en_atencion", "prioridad": "alta", "nota": "Cuadrilla asignada"})
    assert r.status_code == 200 and r.json()["estado_atencion"] == "en_atencion" and r.json()["prioridad"] == "alta"
    r = operador.patch("/api/v1/incidencias/" + str(nuevo), json={"estado_atencion": "resuelto", "nota": "Bache tapado"})
    historial = r.json()["historial"]
    assert [h["estado_nuevo"] for h in historial] == ["en_atencion", "resuelto"]
    assert historial[1]["nota"] == "Bache tapado" and historial[1]["quien"]
    assert operador.patch("/api/v1/incidencias/" + str(nuevo), json={}).status_code == 422
    assert operador.patch("/api/v1/incidencias/" + str(nuevo), json={"estado_atencion": "inventado"}).status_code == 422
    assert operador.patch("/api/v1/incidencias/999999999", json={"estado_atencion": "resuelto"}).status_code == 404


def test_filtrar_bandeja_por_estado_de_atencion(anonimo, operador):
    abierto = enviar(anonimo)
    cerrado = enviar(anonimo, lat=-3.995)
    operador.patch("/api/v1/incidencias/" + str(cerrado), json={"estado_atencion": "resuelto"})
    abiertos = [r["id"] for r in operador.get("/api/v1/reportes", params={"atencion": "nuevo,en_atencion"}).json()["datos"]]
    assert abierto in abiertos and cerrado not in abiertos


def test_resumen_e_informe_de_incidencias(anonimo, operador):
    a = enviar(anonimo)
    enviar(anonimo, lat=-3.995, categoria="basura")
    operador.patch("/api/v1/incidencias/" + str(a), json={"estado_atencion": "resuelto", "prioridad": "alta"})
    resumen = operador.get("/api/v1/incidencias/resumen").json()
    assert resumen["total"] >= 2 and resumen["resueltos"] >= 1 and resumen["por_zona"]
    informe = operador.get("/api/v1/incidencias/informe", params={"categoria": "bache"}).json()
    assert all(fila["categoria"] == "bache" for fila in informe["lista"]) and informe["generado_en"]
    csv = operador.get("/api/v1/incidencias/informe.csv").text
    assert csv.startswith("﻿Número,Llegó") and str(a) in csv


def test_quitar_una_foto_reordena_las_demas(anonimo, operador):
    nuevo = enviar(anonimo, fotos_base64=[JPEG_B64] * 3)
    fotos = operador.get("/api/v1/reportes/" + str(nuevo)).json()["fotos"]
    assert operador.delete("/api/v1/fotos/" + str(fotos[0]["id"])).status_code == 200
    despues = operador.get("/api/v1/reportes/" + str(nuevo)).json()
    assert despues["num_fotos"] == 2 and [f["orden"] for f in despues["fotos"]] == [1, 2]
    assert operador.delete("/api/v1/fotos/" + str(fotos[0]["id"])).status_code == 404


def test_zonas_invalidas_o_repetidas(admin):
    assert admin.post("/api/v1/zonas", json={"nombre": "Prueba punto", "geometria": {"type": "Point", "coordinates": [0, 0]}}).status_code == 422
    diminuta = {"type": "Polygon", "coordinates": [[[-79.2, -3.99], [-79.19999, -3.99], [-79.19999, -3.98999], [-79.2, -3.99]]]}
    assert admin.post("/api/v1/zonas", json={"nombre": "Prueba diminuta", "geometria": diminuta}).status_code == 422
    assert admin.post("/api/v1/zonas", json={"nombre": "Prueba A", "geometria": CUADRO}).status_code == 201
    assert admin.post("/api/v1/zonas", json={"nombre": "prueba a", "geometria": CUADRO}).status_code == 409


def test_importar_zonas_desde_geojson(admin, anonimo, operador):
    datos = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"nombre": "Prueba barrio 1"}, "geometry": CUADRO},
        {"type": "Feature", "properties": {"name": "Prueba malo"}, "geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]}}]}
    r = admin.post("/api/v1/zonas/importar", content=__import__("json").dumps(datos), headers={"content-type": "application/json"})
    assert r.status_code == 200 and r.json()["zonas"] == 1 and len(r.json()["errores"]) == 1
    nuevo = enviar(anonimo)
    assert operador.get("/api/v1/reportes/" + str(nuevo)).json()["zona"] == "Prueba barrio 1"
    assert admin.post("/api/v1/zonas/importar", content=b"no es json", headers={"content-type": "application/json"}).status_code == 400


def test_borrar_zona_reasigna_los_reportes(admin, anonimo, operador):
    zona_id = admin.post("/api/v1/zonas", json={"nombre": "Prueba temporal", "geometria": CUADRO}).json()["id"]
    nuevo = enviar(anonimo)
    assert operador.get("/api/v1/reportes/" + str(nuevo)).json()["zona_id"] == zona_id
    # tiene reportes: sin confirmar aparte no se borra
    assert admin.delete("/api/v1/zonas/" + str(zona_id)).status_code == 409
    assert admin.delete("/api/v1/zonas/" + str(zona_id) + "?confirmar=true").status_code == 200
    despues = operador.get("/api/v1/reportes/" + str(nuevo)).json()
    assert despues["zona"] == "El Sagrario" and despues["estado_calidad"] == "aceptar"


def test_mapa_devuelve_puntos_o_grupos(anonimo, visual):
    from backend import repositorio
    for i in range(4):
        enviar(anonimo, lat=-3.99 - i * 0.002)
    puntos = visual.get("/api/v1/mapa-datos", params={"zoom": 15}).json()
    assert puntos["tipo"] == "puntos" and puntos["total"] >= 4
    with psycopg.connect(URL) as con:
        grupos = repositorio.mapa(con, repositorio.Filtros(), 12, maximo_puntos=2)
    assert grupos["tipo"] == "grupos" and sum(g["n"] for g in grupos["grupos"]) == grupos["total"]


def test_foto_de_la_solucion_la_ven_quienes_reportaron(anonimo, operador, visual):
    from backend.tests.conftest import PREFIJO, token_de
    autor, vecino, ajeno = PREFIJO + "sol-a", PREFIJO + "sol-b", PREFIJO + "sol-c"
    principal = enviar(anonimo, participante_id=autor, lat=-3.99405, lon=-79.20105)
    confirma = enviar(anonimo, participante_id=vecino, lat=-3.99406, lon=-79.20105)
    url = "/api/v1/incidencias/" + str(confirma)
    # la foto solo acompaña al estado resuelto, y tiene que ser un JPEG de verdad
    assert operador.patch(url, json={"estado_atencion": "en_atencion", "foto_solucion_base64": JPEG_B64}).status_code == 422
    assert operador.patch(url, json={"estado_atencion": "resuelto", "foto_solucion_base64": "bm8gZXMgdW5hIGZvdG8="}).status_code == 400
    assert visual.patch(url, json={"estado_atencion": "resuelto", "foto_solucion_base64": JPEG_B64}).status_code == 403
    r = operador.patch(url, json={"estado_atencion": "resuelto", "nota": "Bacheado", "foto_solucion_base64": JPEG_B64})
    assert r.status_code == 200 and r.json()["foto_solucion"] is True
    assert operador.get("/api/v1/incidencias/" + str(principal) + "/foto-solucion").content.startswith(b"\xff\xd8")
    for codigo, rid in ((autor, principal), (vecino, confirma)):
        cab = {"x-token-participante": token_de(codigo)}
        fila = next(f for f in anonimo.get("/api/v1/mis-reportes", params={"participante_id": codigo}, headers=cab).json() if f["id"] == rid)
        assert fila["atencion"] == "resuelto" and fila["foto_solucion"] is True
        foto = anonimo.get("/api/v1/mis-reportes/" + str(rid) + "/foto-solucion", params={"participante_id": codigo}, headers=cab)
        assert foto.status_code == 200 and foto.content.startswith(b"\xff\xd8")
    # nadie mas la ve: ni otra persona con su propia llave, ni sin llave
    otra = anonimo.get("/api/v1/mis-reportes/" + str(principal) + "/foto-solucion", params={"participante_id": ajeno},
                       headers={"x-token-participante": token_de(ajeno)})
    sin_llave = anonimo.get("/api/v1/mis-reportes/" + str(principal) + "/foto-solucion", params={"participante_id": autor})
    assert otra.status_code in (403, 404) and sin_llave.status_code == 403


def test_las_zonas_iniciales_son_las_seis_parroquias_urbanas(visual, anonimo, operador):
    nombres = {z["nombre"] for z in visual.get("/api/v1/zonas").json()}
    assert {"El Sagrario", "San Sebastián", "Sucre", "El Valle", "Carigán", "Punzara"} <= nombres
    borde = enviar(anonimo, lat=-4.03266, lon=-79.19581)      # 130 m fuera del borde simplificado: va a la parroquia mas cercana
    assert operador.get("/api/v1/reportes/" + str(borde)).json()["zona"] is not None
