# Cuadrillas (6.9): asignar, marcar, confirmar, deshacer; plazos, avisos, «poner primero» y «¿quedo bien?»
import base64
import threading
import uuid
from datetime import timedelta

import psycopg
import pytest
from fastapi.testclient import TestClient

from backend import ajustes, atencion, cache
from backend.base import conexion
from backend.config import CONFIG
from backend.main import app
from backend.tests.conftest import JPEG_B64, JPEG_REAL, PREFIJO, URL, enviar, token_de

API = "/api/v1"
CLAVE = "Pala-Carretilla-Loja-2026"


@pytest.fixture(autouse=True)
def limpio(admin):
    admin.post(API + "/ajustes/restablecer", json={"claves": [c[0] for c in ajustes.CATALOGO]})
    yield
    admin.post(API + "/ajustes/restablecer", json={"claves": [c[0] for c in ajustes.CATALOGO]})


def ajustar(admin, **cambios):
    r = admin.put(API + "/ajustes", json={k.replace("__", "."): v for k, v in cambios.items()})
    assert r.status_code == 200, r.text


def nueva_cuadrilla(admin, nombre="Cuadrilla 1", area="Obras públicas"):
    usuario = "temp-" + uuid.uuid4().hex[:8]
    r = admin.post(API + "/usuarios", json={"usuario": usuario, "nombre": nombre, "rol": "cuadrilla", "area": area})
    assert r.status_code == 201, r.text
    c = TestClient(app)
    c.headers.update({"x-mcs": "1"})
    assert c.post(API + "/auth/ingresar", json={"usuario": usuario, "clave": r.json()["clave_temporal"]}).status_code == 200
    assert c.post(API + "/auth/clave", json={"actual": r.json()["clave_temporal"], "nueva": CLAVE}).status_code == 200
    c.id = r.json()["cuenta"]["id"]
    return c


def hoy(dias=0):
    return (atencion.hoy() + timedelta(days=dias)).isoformat()


def asignar(operador, reportes, cuadrilla=None, **mas):
    reportes = reportes if isinstance(reportes, list) else [reportes]
    cuerpo = {"reportes": reportes, "para": hoy(), **({"cuadrilla_id": cuadrilla.id} if cuadrilla else {}), **mas}
    return operador.post(API + "/asignaciones", json=cuerpo)


def lista(operador, grupo="por_atender", **filtros):
    cache.olvidar("")
    r = operador.get(API + "/incidencias", params={"grupo": grupo, **filtros})
    assert r.status_code == 200, r.text
    return r.json()


def ids(d):
    return [x["id"] for x in d["datos"]]


def envejecer(reporte_id, dias):
    with psycopg.connect(URL) as con:
        con.execute("UPDATE reportes SET recibido_en = recibido_en - make_interval(days => %s), fecha_dispositivo = fecha_dispositivo - make_interval(days => %s) "
                    "WHERE id = %s", (dias, dias, reporte_id))


def test_el_recorrido_completo_de_un_problema(admin, operador, anonimo):
    c = nueva_cuadrilla(admin)
    n = enviar(anonimo, descripcion="hueco junto a la parada")
    assert n in ids(lista(operador))
    r = asignar(operador, n, c, indicacion="  Llevar   conos ")
    assert r.status_code == 200 and r.json()["asignados"] == [n], r.text
    assert n not in ids(lista(operador)) and n in ids(lista(operador, "en_camino"))

    mio = c.get(API + "/cuadrilla/lugares").json()
    lugar = mio["lugares"][0]
    assert lugar["numero"] == n and lugar["indicacion"] == "Llevar conos" and lugar["hoy"] is True
    assert "participante" not in str(mio) and PREFIJO not in str(mio)
    hecho = c.post(API + "/cuadrilla/lugares/" + str(lugar["id"]) + "/terminado", json={"nota": "Se rellenó", "foto_base64": JPEG_B64})
    assert hecho.status_code == 200 and hecho.json()["estado"] == "terminada", hecho.text
    # mandarlo otra vez (el celular sin señal reintenta) no cambia nada
    assert c.post(API + "/cuadrilla/lugares/" + str(lugar["id"]) + "/terminado", json={}).json()["repetido"] is True

    por = lista(operador, "por_confirmar")
    assert ids(por) == [n] and por["grupos"]["por_confirmar"] == 1 and por["datos"][0]["asignacion"]["nota"] == "Se rellenó"
    # quien reporto no ve la foto hasta que el operador confirma
    codigo = PREFIJO + "auto"
    cab = {"x-token-participante": token_de(codigo)}
    foto = API + "/mis-reportes/" + str(n) + "/foto-solucion?participante_id=" + codigo
    assert anonimo.get(foto, headers=cab).status_code == 404
    assert anonimo.get(API + "/mis-reportes?participante_id=" + codigo, headers=cab).json()[0]["foto_solucion"] is False
    assert operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"}).json()["estado_atencion"] == "resuelto"
    assert anonimo.get(foto, headers=cab).status_code == 200
    detalle = operador.get(API + "/reportes/" + str(n)).json()
    assert detalle["asignacion"] is None and len(detalle["historial"]) == 3


def test_falta_algo_vuelve_a_la_misma_cuadrilla(admin, operador, anonimo):
    c = nueva_cuadrilla(admin)
    n = enviar(anonimo)
    asignar(operador, n, c)
    assert operador.post(API + "/incidencias/" + str(n) + "/falta-algo", json={"nota": "Falta sellar"}).status_code == 409
    lugar = c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["id"]
    c.post(API + "/cuadrilla/lugares/" + str(lugar) + "/terminado", json={})
    assert operador.post(API + "/incidencias/" + str(n) + "/falta-algo", json={"nota": "Falta sellar el borde"}).status_code == 200
    otra_vez = c.get(API + "/cuadrilla/lugares").json()["lugares"][0]
    assert otra_vez["estado"] == "pendiente" and otra_vez["indicacion"] == "Falta sellar el borde"


def test_no_se_pudo_vuelve_a_la_bandeja_con_el_motivo(admin, operador, anonimo):
    c = nueva_cuadrilla(admin)
    n = enviar(anonimo)
    asignar(operador, n, c)
    lugar = str(c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["id"])
    assert c.post(API + "/cuadrilla/lugares/" + lugar + "/no-se-pudo", json={"motivo": "porque_si"}).status_code == 422
    assert c.post(API + "/cuadrilla/lugares/" + lugar + "/no-se-pudo", json={"motivo": "falta_material", "nota": "Dos sacos"}).status_code == 200
    fila = next(x for x in lista(operador)["datos"] if x["id"] == n)
    assert fila["volvio"] == {"encargado": "Cuadrilla 1", "motivo": "Falta material", "nota": "Dos sacos"} and fila["asignacion"] is None
    # un toque sin querer se deshace desde el celular de la cuadrilla
    assert c.post(API + "/cuadrilla/lugares/" + lugar + "/deshacer").status_code == 200
    assert c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["estado"] == "pendiente" and n in ids(lista(operador, "en_camino"))


def test_cada_cuadrilla_ve_solo_lo_suyo(admin, operador, visual, anonimo):
    una, otra = nueva_cuadrilla(admin, "Cuadrilla 1"), nueva_cuadrilla(admin, "Cuadrilla 2")
    n = enviar(anonimo, fotos_base64=[JPEG_B64])
    ajeno = enviar(anonimo, categoria="agua", fotos_base64=[JPEG_B64], participante_id=PREFIJO + "otra")
    asignar(operador, n, una)
    lugar = una.get(API + "/cuadrilla/lugares").json()["lugares"][0]
    base = API + "/cuadrilla/lugares/" + str(lugar["id"])
    assert otra.get(API + "/cuadrilla/lugares").json()["lugares"] == []
    assert una.get(base + "/fotos/" + str(lugar["fotos_ids"][0])).status_code == 200
    assert otra.get(base + "/fotos/" + str(lugar["fotos_ids"][0])).status_code == 404
    ajena = operador.get(API + "/reportes/" + str(ajeno)).json()["fotos"][0]["id"]
    assert una.get(base + "/fotos/" + str(ajena)).status_code == 404
    for camino, cuerpo in (("/terminado", {}), ("/no-se-pudo", {"motivo": "volver"}), ("/deshacer", {}), ("/ruta", {"lat": -3.99, "lon": -79.2})):
        assert otra.post(base + camino, json=cuerpo).status_code == 404, camino
        assert operador.post(base + camino, json=cuerpo).status_code == 403 and visual.post(base + camino, json=cuerpo).status_code == 403
    # nada del resto del panel
    for ruta in ("/incidencias", "/incidencias/mapa", "/cuadrillas", "/reportes", "/reportes/" + str(n), "/mapa-datos", "/estadisticas", "/usuarios", "/fotos/" + str(lugar["fotos_ids"][0]),
                 "/primero", "/cuadrillas/" + str(otra.id) + "/recorrido", "/ajustes"):
        assert una.get(API + ruta).status_code == 403, ruta
    assert una.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"}).status_code == 403
    assert una.post(API + "/asignaciones", json={"reportes": [n], "cuadrilla_id": una.id, "para": hoy()}).status_code == 403
    assert una.get(API + "/cuadrilla/recorrido").status_code == 200


def test_dos_operadores_a_la_vez(admin, operador, anonimo):
    una, otra = nueva_cuadrilla(admin, "Cuadrilla 1"), nueva_cuadrilla(admin, "Cuadrilla 2")
    n, m = enviar(anonimo), enviar(anonimo, categoria="agua")
    respuestas = []
    hilos = [threading.Thread(target=lambda q=q: respuestas.append(asignar(operador, [n, m], q).json())) for q in (una, otra)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert sorted(len(r["asignados"]) for r in respuestas) == [0, 2]
    choque = next(r for r in respuestas if not r["asignados"])["ya_asignados"]
    assert len(choque) == 2 and choque[0]["por"] == "Prueba operador" and choque[0]["encargado"].startswith("Cuadrilla")
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT count(*) FROM asignaciones WHERE reporte_id = ANY(%s) AND estado = 'pendiente'", ([n, m],)).fetchone()[0] == 2
    # quien decide cambiarlo, lo cambia (dice que ya vio la otra asignacion)
    r = asignar(operador, [n, m], otra, vistas=[x["asignacion"] for x in choque]).json()
    assert sorted(r["asignados"]) == sorted([n, m])
    assert una.get(API + "/cuadrilla/lugares").json()["lugares"] == [] and len(otra.get(API + "/cuadrilla/lugares").json()["lugares"]) == 2


def test_deshacer_deja_todo_como_estaba(admin, operador, visual, anonimo):
    c = nueva_cuadrilla(admin)
    dudoso = enviar(anonimo, ubicacion_ajustada=True)
    assert operador.get(API + "/reportes/" + str(dudoso)).json()["estado_calidad"] == "revisar"
    assert visual.put(API + "/primero/" + str(dudoso), json={"motivo": "peligroso"}).status_code == 200
    antes = operador.get(API + "/reportes/" + str(dudoso)).json()
    asignar(operador, dudoso, c)
    assert operador.get(API + "/reportes/" + str(dudoso)).json()["estado_calidad"] == "aceptar"
    assert operador.post(API + "/incidencias/deshacer", json={"reportes": [dudoso]}).status_code == 200
    despues = operador.get(API + "/reportes/" + str(dudoso)).json()
    for k in ("estado_atencion", "prioridad", "estado_calidad", "revisado", "atencion_actualizada_en", "asignacion", "primero", "historial"):
        assert despues[k] == antes[k], k
    assert c.get(API + "/cuadrilla/lugares").json()["lugares"] == []
    assert operador.post(API + "/incidencias/deshacer", json={"reportes": [dudoso]}).status_code == 409           # ya no hay que deshacer
    # la foto que llego con el cierre tambien se va
    operador.patch(API + "/incidencias/" + str(dudoso), json={"estado_atencion": "resuelto", "foto_solucion_base64": JPEG_B64})
    operador.post(API + "/incidencias/deshacer", json={"reportes": [dudoso]})
    assert operador.get(API + "/reportes/" + str(dudoso)).json()["foto_solucion"] is False
    # si la cuadrilla ya marco algo, el operador no se lo pisa
    asignar(operador, dudoso, c)
    c.post(API + "/cuadrilla/lugares/" + str(c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["id"]) + "/terminado", json={})
    assert operador.post(API + "/incidencias/deshacer", json={"reportes": [dudoso]}).status_code == 409


def test_cambiar_de_cuadrilla_y_deshacer_devuelve_la_anterior(admin, operador, anonimo):
    una, otra = nueva_cuadrilla(admin, "Cuadrilla 1"), nueva_cuadrilla(admin, "Cuadrilla 2")
    n = enviar(anonimo)
    asignar(operador, n, una, indicacion="con conos")
    vista = operador.get(API + "/reportes/" + str(n)).json()["asignacion"]["id"]
    asignar(operador, n, otra, vistas=[vista])
    assert operador.post(API + "/incidencias/deshacer", json={"reportes": [n]}).status_code == 200
    lugar = una.get(API + "/cuadrilla/lugares").json()["lugares"]
    assert len(lugar) == 1 and lugar[0]["indicacion"] == "con conos" and otra.get(API + "/cuadrilla/lugares").json()["lugares"] == []


def test_persona_sin_cuenta_y_datos_que_no_valen(admin, operador, anonimo):
    n = enviar(anonimo)
    assert asignar(operador, n).status_code == 422                                               # a nadie
    assert asignar(operador, n, encargado="Luis", para=hoy(-1)).status_code == 422
    assert asignar(operador, n, encargado="Luis", para=hoy(60)).status_code == 422
    assert asignar(operador, n, cuadrilla_id=2147483647).status_code == 409
    assert asignar(operador, n, encargado="Luis Ordóñez").json()["encargado"] == "Luis Ordóñez"
    grupo = next(g for g in operador.get(API + "/cuadrillas").json()["cuadrillas"] if g["nombre"] == "Luis Ordóñez")
    assert grupo["con_cuenta"] is False and grupo["lugares"][0]["numero"] == n
    assert "Luis Ordóñez" in operador.get(API + "/cuadrillas/sugeridas", params={"reportes": n, "para": hoy()}).json()["sin_cuenta"]
    # el operador lo marca cuando le avisan
    assert operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"}).status_code == 200
    assert asignar(operador, n, encargado="Luis").json()["cerrados"] == [n]


def test_al_desactivar_la_cuenta_sus_pendientes_vuelven(admin, operador, anonimo):
    c = nueva_cuadrilla(admin)
    n, terminado = enviar(anonimo), enviar(anonimo, categoria="agua")
    asignar(operador, [n, terminado], c)
    lugar = next(x for x in c.get(API + "/cuadrilla/lugares").json()["lugares"] if x["numero"] == terminado)
    c.post(API + "/cuadrilla/lugares/" + str(lugar["id"]) + "/terminado", json={})
    r = admin.patch(API + "/usuarios/" + str(c.id), json={"activo": False})
    assert r.status_code == 200 and r.json()["lugares_devueltos"] == 1
    assert c.get(API + "/cuadrilla/lugares").status_code == 401
    assert next(x for x in lista(operador)["datos"] if x["id"] == n)["volvio"]["motivo"] == "La cuenta se desactivó"
    assert ids(lista(operador, "por_confirmar")) == [terminado]                                   # lo hecho no se pierde
    assert admin.delete(API + "/usuarios/" + str(c.id)).status_code == 200
    assert lista(operador, "por_confirmar")["datos"][0]["asignacion"]["encargado"] == "Cuadrilla 1"


def test_sin_señal_se_lo_pasaron_a_otra(admin, operador, anonimo):
    una, otra = nueva_cuadrilla(admin, "Cuadrilla 1"), nueva_cuadrilla(admin, "Cuadrilla 2")
    n = enviar(anonimo)
    asignar(operador, n, una)
    lugar = str(una.get(API + "/cuadrilla/lugares").json()["lugares"][0]["id"])
    asignar(operador, n, otra, vistas=[operador.get(API + "/reportes/" + str(n)).json()["asignacion"]["id"]])
    r = una.post(API + "/cuadrilla/lugares/" + lugar + "/terminado", json={"nota": "Quedó listo"})
    assert r.json()["estado"] == "ya_no_tuyo"
    d = operador.get(API + "/reportes/" + str(n)).json()
    assert d["asignacion"]["encargado"] == "Cuadrilla 2" and "ya no lo tenía a cargo" in d["historial"][-1]["nota"]
    # si solo se lo quitaron y nadie mas lo tiene, lo que hizo vale
    m = enviar(anonimo, categoria="agua")
    asignar(operador, m, una)
    lugar = str(next(x for x in una.get(API + "/cuadrilla/lugares").json()["lugares"] if x["numero"] == m)["id"])
    operador.patch(API + "/incidencias/" + str(m), json={"estado_atencion": "nuevo"})
    assert una.post(API + "/cuadrilla/lugares/" + lugar + "/terminado", json={}).json()["estado"] == "terminada"


def test_sin_novedades_vuelve_solo_y_vencido_sube(admin, operador, anonimo):
    c = nueva_cuadrilla(admin)
    olvidado, viejo, fresco = enviar(anonimo), enviar(anonimo, categoria="agua"), enviar(anonimo, categoria="veredas")
    asignar(operador, olvidado, c)
    with psycopg.connect(URL) as con:
        con.execute("UPDATE asignaciones SET para = para - 4 WHERE reporte_id = %s", (olvidado,))
    envejecer(viejo, 4)                          # agua: 3 dias de plazo
    envejecer(fresco, 4)                         # veredas: 30
    with conexion() as con:
        atencion.mantener(con)
    filas = {x["id"]: x for x in lista(operador)["datos"]}
    assert filas[olvidado]["volvio"]["motivo"] == "Nadie marcó nada"
    assert filas[viejo]["vencido"] and filas[viejo]["prioridad"] == "alta" and filas[viejo]["dias"] == 4
    assert not filas[fresco]["vencido"] and filas[fresco]["prioridad"] == "baja"
    # si despues una persona la baja, no vuelve a subir sola
    operador.patch(API + "/incidencias/" + str(viejo), json={"prioridad": "media"})
    with conexion() as con:
        atencion.mantener(con)
    assert operador.get(API + "/reportes/" + str(viejo)).json()["prioridad"] == "media"


def test_la_bandeja_ordena_filtra_y_pagina(operador, anonimo):
    nuevos = [enviar(anonimo, categoria=c, participante_id=PREFIJO + c[:4]) for c in ("bache", "agua", "veredas", "basura")]
    for n, dias in zip(nuevos, (6, 45, 2, 3)):
        envejecer(n, dias)
    d = lista(operador)
    mios = [i for i in ids(d) if i in nuevos]
    assert mios == [nuevos[1], nuevos[0], nuevos[3], nuevos[2]]                                   # el que mas espera, primero; y el de 45 dias no desaparece
    assert lista(operador, orden="nuevos")["datos"][0]["id"] == nuevos[2]
    vistos, salto = [], 0
    while salto is not None:
        pagina = lista(operador, limite=1, salto=salto)
        vistos += ids(pagina)
        salto = pagina["siguiente"]
    assert len(vistos) == len(set(vistos)) == d["grupos"]["por_atender"]
    assert ids(lista(operador, aviso="vencidos")) == [nuevos[1]]
    assert set(ids(lista(operador, aviso="sin_tocar"))) == {nuevos[0], nuevos[1]}
    assert nuevos[3] in ids(lista(operador, aviso="por_vencer")) and nuevos[2] not in ids(lista(operador, aviso="por_vencer"))
    assert {a["tipo"]: a["n"] for a in lista(operador)["avisos"]}["vencidos"] == 1
    cerca, lejos = "-79.21,-4.0,-79.20,-3.98", "-79.30,-4.1,-79.29,-4.0"
    assert set(nuevos) <= set(ids(lista(operador, bbox=cerca))) and not set(nuevos) & set(ids(lista(operador, bbox=lejos)))
    puntos = operador.get(API + "/incidencias/mapa", params={"bbox": cerca, "zoom": 16}).json()["puntos"]
    assert set(nuevos) <= {p["id"] for p in puntos} and next(p for p in puntos if p["id"] == nuevos[1])["vencido"] is True
    assert operador.get(API + "/incidencias?grupo=otro").status_code == 422


def test_muchos_avisos_juntos(admin, operador, anonimo):
    ajustar(admin, avisos__juntos_minimo=3)
    for i in range(3):
        enviar(anonimo, categoria="agua", participante_id=PREFIJO + "lluvia" + str(i), lat=-3.9931 + i * 0.001)
    aviso = next(a for a in lista(operador)["avisos"] if a["tipo"] == "juntos")
    assert aviso["categoria"] == "agua" and aviso["n"] == 3 and aviso["zona"]


def test_poner_primero(admin, visual, operador, anonimo):
    ajustar(admin, cuadrillas__pedidos_primero=1)
    n, m = enviar(anonimo), enviar(anonimo, categoria="agua")
    assert operador.put(API + "/primero/" + str(n), json={"motivo": "peligroso"}).status_code == 403
    r = visual.put(API + "/primero/" + str(n), json={"motivo": "vecinos"})
    assert r.status_code == 200 and r.json()["datos"][0]["por"] == "Prueba visualizador"
    assert visual.put(API + "/primero/" + str(m), json={"motivo": "plazo"}).status_code == 409
    d = lista(operador, bbox="-79.30,-4.1,-79.29,-4.0")                                           # aunque el mapa mire otro lado
    assert [x["id"] for x in d["primero"]] == [n] and d["primero"][0]["primero"] == {"motivo": "Muchos vecinos lo piden", "por": "Prueba visualizador"}
    assert n not in ids(lista(operador))
    assert visual.get(API + "/reportes/" + str(n)).json()["pedido"]["motivo"] == "vecinos"
    operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "en_atencion"})
    assert visual.get(API + "/primero").json()["datos"] == []                                     # ya lo atienden: sale solo
    assert visual.put(API + "/primero/" + str(n), json={"motivo": "plazo"}).status_code == 409
    assert visual.put(API + "/primero/" + str(m), json={"motivo": "plazo"}).status_code == 200
    assert visual.delete(API + "/primero/" + str(m)).json()["datos"] == []
    ajustar(admin, cuadrillas__pedidos_primero=0)
    assert visual.put(API + "/primero/" + str(m), json={"motivo": "plazo"}).status_code == 403


def test_sugerir_cuadrilla(admin, operador, anonimo):
    obras, aguas = nueva_cuadrilla(admin, "Obras", "Obras públicas"), nueva_cuadrilla(admin, "Aguas", "Agua potable y alcantarillado")
    fuga = enviar(anonimo, categoria="agua")
    d = operador.get(API + "/cuadrillas/sugeridas", params={"reportes": fuga, "para": hoy()}).json()
    mias = [c for c in d["cuadrillas"] if c["id"] in (obras.id, aguas.id)]
    assert mias[0]["id"] == aguas.id and mias[0]["le_toca"] and d["maximo"] == 8
    otra = enviar(anonimo, categoria="agua", lat=-3.9950, participante_id=PREFIJO + "otra")
    asignar(operador, fuga, aguas)
    d = operador.get(API + "/cuadrillas/sugeridas", params={"reportes": otra, "para": hoy()}).json()
    mia = next(c for c in d["cuadrillas"] if c["id"] == aguas.id)
    assert mia["ese_dia"] == 1 and 150 < mia["cerca_m"] < 300


def test_cuadrillas_apagadas_y_quien_cierra(admin, operador, anonimo):
    c = nueva_cuadrilla(admin)
    n = enviar(anonimo)
    ajustar(admin, cuadrillas__activo=False)
    assert asignar(operador, n, c).status_code == 409 and lista(operador)["reglas"]["cuadrillas"] is False
    assert operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "en_atencion"}).status_code == 200       # como siempre
    ajustar(admin, cuadrillas__activo=True, cuadrillas__quien_cierra="cuadrilla", cuadrillas__foto_al_terminar="exigir")
    asignar(operador, n, c)
    lugar = str(c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["id"])
    assert c.post(API + "/cuadrilla/lugares/" + lugar + "/terminado", json={}).status_code == 422
    assert c.post(API + "/cuadrilla/lugares/" + lugar + "/terminado", json={"foto_base64": base64.b64encode(b"no es una foto").decode()}).status_code == 400
    assert c.post(API + "/cuadrilla/lugares/" + lugar + "/terminado", json={"foto_base64": base64.b64encode(JPEG_REAL).decode()}).json()["estado"] == "cerrada"
    assert operador.get(API + "/reportes/" + str(n)).json()["estado_atencion"] == "resuelto"


def opinar(c, reporte_id, codigo, bien):
    return c.post(API + "/mis-reportes/" + str(reporte_id) + "/opinion", json={"participante_id": codigo, "quedo_bien": bien}, headers={"x-token-participante": token_de(codigo)})


def test_sigue_igual_reabre_el_caso(operador, anonimo):
    a, b, z = PREFIJO + "ana", PREFIJO + "beto", PREFIJO + "zoe"
    n, m = enviar(anonimo, participante_id=a), enviar(anonimo, participante_id=b)
    enviar(anonimo, participante_id=z)
    assert opinar(anonimo, n, a, False).status_code == 409                                        # todavia no esta resuelto
    operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"})
    assert opinar(anonimo, n, b, False).status_code == 404                                        # ese reporte es de otra persona
    assert opinar(anonimo, n, a, False).json() == {"reabierto": False}
    assert opinar(anonimo, n, a, False).json() == {"reabierto": False}                            # la misma persona no cuenta dos veces
    assert opinar(anonimo, m, b, False).json() == {"reabierto": True}
    fila = next(x for x in lista(operador)["datos"] if x["id"] == n)
    assert fila["reabierto"] is True
    # al cerrarlo de nuevo la pregunta empieza de cero
    operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"})
    mio = anonimo.get(API + "/mis-reportes?participante_id=" + a, headers={"x-token-participante": token_de(a)}).json()[0]
    assert mio["quedo_bien"] is None and mio["puede_opinar"] is True
    assert opinar(anonimo, n, a, True).json() == {"reabierto": False}


def test_si_lo_reporto_una_sola_persona_basta_con_ella(operador, anonimo, admin):
    n = enviar(anonimo)
    operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"})
    assert opinar(anonimo, n, PREFIJO + "auto", False).json() == {"reabierto": True}
    operador.patch(API + "/incidencias/" + str(n), json={"estado_atencion": "resuelto"})
    with psycopg.connect(URL) as con:
        con.execute("UPDATE reportes SET atencion_actualizada_en = now() - interval '16 days' WHERE id = %s", (n,))
    assert opinar(anonimo, n, PREFIJO + "auto", False).status_code == 409


def test_cuanto_suele_tardar_solo_con_suficientes_casos(admin, anonimo):
    n = enviar(anonimo, categoria="transito")
    with psycopg.connect(URL) as con:
        zona = con.execute("SELECT zona_id FROM reportes WHERE id = %s", (n,)).fetchone()[0]
        con.execute("INSERT INTO reportes (id_cliente, participante_id, categoria, lat, lon, ubicacion, fecha_dispositivo, consentimiento, consentimiento_version, recibido_en, "
                    "estado_atencion, atencion_actualizada_en, estado_calidad) SELECT gen_random_uuid(), participante_id, categoria, lat, lon, ubicacion, now() - interval '9 days', "
                    "true, consentimiento_version, now() - interval '9 days', 'resuelto', now() - interval '4 days', 'aceptar' FROM reportes, generate_series(1, 9) WHERE id = %s", (n,))
        con.commit()
        with conexion() as c:
            assert atencion.tiempo_habitual(c, "transito", zona) is None
        con.execute("UPDATE reportes SET estado_atencion = 'resuelto', atencion_actualizada_en = now() + interval '5 days' WHERE id = %s", (n,))
        con.commit()
    cache.olvidar("")
    with conexion() as c:
        assert atencion.tiempo_habitual(c, "transito", zona) == {"dias": 5, "donde": "zona"}
        assert atencion.tiempo_habitual(c, "transito", -1) == {"dias": 5, "donde": "ciudad"}
    ajustar(admin, gente__decir_tiempo=False)
    with conexion() as c:
        assert atencion.tiempo_habitual(c, "transito", zona) is None


def test_confianza(admin, operador, visual, anonimo):
    dudoso = enviar(anonimo, participante_id=PREFIJO + "primero", ubicacion_ajustada=True)
    calidad = lambda i: operador.get(API + "/reportes/" + str(i)).json()["estado_calidad"]       # noqa: E731
    for i in range(2):
        enviar(anonimo, participante_id=PREFIJO + "vecino" + str(i))
    assert calidad(dudoso) == "revisar"
    enviar(anonimo, participante_id=PREFIJO + "vecino2")
    assert calidad(dudoso) == "aceptar"
    assert admin.post(API + "/calidad/recalcular").status_code == 200 and calidad(dudoso) == "aceptar"
    # quien ya tuvo varios descartes a mano: lo siguiente lo mira una persona
    ajustar(admin, confianza__descartes_para_revisar=2)
    for i, c in enumerate(("agua", "basura")):
        visual.put(API + "/reportes/" + str(enviar(anonimo, participante_id=PREFIJO + "bromas", categoria=c)) + "/decision", json={"decision": "descartar"})
    assert calidad(enviar(anonimo, participante_id=PREFIJO + "bromas", categoria="veredas")) == "revisar"
    assert calidad(enviar(anonimo, participante_id=PREFIJO + "seria", categoria="transito")) == "aceptar"
    # foto obligatoria: la app la pide y, si llega uno sin foto (por ejemplo guardado sin internet), no se pierde
    assert anonimo.get(API + "/configuracion").json()["foto_obligatoria"] == []
    ajustar(admin, confianza__foto_obligatoria=True)
    assert anonimo.get(API + "/configuracion").json()["foto_obligatoria"] == ["bache", "basura"]
    assert calidad(enviar(anonimo, participante_id=PREFIJO + "sinfoto", lat=-3.98, lon=-79.2)) == "revisar"
    assert admin.put(API + "/ajustes", json={"captura.max_fotos": 0}).status_code == 400


def test_efecto_de_los_plazos_antes_de_guardar(admin, operador, anonimo):
    n = enviar(anonimo, categoria="veredas")
    envejecer(n, 10)
    d = admin.post(API + "/ajustes/efecto", json={"plazos.veredas": 5}).json()
    assert d["con_cambios"] == d["ahora"] + 1 and CONFIG["plazos"]["veredas"] == 30
    assert admin.post(API + "/ajustes/efecto", json={"plazos.veredas": 0}).status_code == 400
    assert operador.post(API + "/ajustes/efecto", json={}).status_code == 403


def test_si_el_principal_se_descarta_la_asignacion_pasa_al_que_queda(admin, operador, visual, anonimo):
    c = nueva_cuadrilla(admin)
    n = enviar(anonimo, participante_id=PREFIJO + "uno")
    m = enviar(anonimo, participante_id=PREFIJO + "dos")
    asignar(operador, m, c)                      # desde la confirmacion: vale para el problema
    assert c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["numero"] == n
    visual.put(API + "/reportes/" + str(n) + "/decision", json={"decision": "descartar"})
    assert c.get(API + "/cuadrilla/lugares").json()["lugares"][0]["numero"] == m
    assert ids(lista(operador, "en_camino")) == [m]
    admin.post(API + "/calidad/recalcular")
    assert len(c.get(API + "/cuadrilla/lugares").json()["lugares"]) == 1


def test_el_orden_del_recorrido_no_da_vueltas():
    puntos = [{"id": i, "lat": lat, "lon": lon} for i, (lat, lon) in enumerate([(-4.00, -79.20), (-3.97, -79.20), (-3.99, -79.20), (-3.98, -79.20), (-3.995, -79.21)])]
    orden = [p["id"] for p in atencion.ordenar_ruta(puntos)]
    assert orden[0] == 0 and sorted(orden) == [0, 1, 2, 3, 4] and orden[-3:] == [2, 3, 1]
    assert atencion.ordenar_ruta([]) == []
    assert atencion.ordenar_ruta(puntos, (-3.96, -79.20))[0]["id"] == 1


def test_el_informe_dice_quien_fue(admin, operador, visual, anonimo):
    n = enviar(anonimo)
    asignar(operador, n, encargado="Luis")
    fila = next(x for x in operador.get(API + "/incidencias/informe").json()["lista"] if x["id"] == n)
    assert fila["encargado"] == "Luis" and "Quién fue" in operador.get(API + "/incidencias/informe.csv").text.splitlines()[0]
    assert "Luis" not in visual.get(API + "/exportar.csv").text


def test_la_sesion_de_la_cuadrilla_dura_la_jornada(admin, operador):
    """En la calle pasa horas sin tocar el celular: no se le cierra por inactividad. A los demas, si."""
    c = nueva_cuadrilla(admin)
    with conexion() as con:
        con.execute("UPDATE sesiones SET ultima_actividad = now() - interval '9 hours' WHERE usuario_id = %s AND NOT revocada", (c.id,))
        vence = con.execute("SELECT max(vence_en) > now() + interval '13 hours' FROM sesiones WHERE usuario_id = %s", (c.id,)).fetchone()[0]
    assert vence and c.get(API + "/cuadrilla/lugares").status_code == 200
    with conexion() as con:
        con.execute("UPDATE sesiones SET vence_en = now() - interval '1 minute' WHERE usuario_id = %s", (c.id,))
    assert c.get(API + "/cuadrilla/lugares").status_code == 401


def test_los_avisos_son_de_la_parte_que_se_mira(admin, operador, anonimo):
    ajustar(admin, plazos__agua=1)
    uno, dos = enviar(anonimo, categoria="agua"), enviar(anonimo, categoria="agua", lat=-3.9712, lon=-79.2101)
    with conexion() as con:
        con.execute("UPDATE reportes SET recibido_en = now() - interval '6 days' WHERE id = ANY(%s)", ([uno, dos],))
    n = lambda grupo: {a["tipo"]: a["n"] for a in operador.get(API + "/incidencias?grupo=" + grupo).json().get("avisos", [])}.get("vencidos", 0)
    cache.olvidar("estadisticas")
    por_atender, en_camino = n("por_atender"), n("en_camino")
    assert operador.patch(API + "/incidencias/" + str(dos), json={"estado_atencion": "en_atencion"}).status_code == 200
    cache.olvidar("estadisticas")
    assert (n("por_atender"), n("en_camino")) == (por_atender - 1, en_camino + 1)
    assert operador.get(API + "/incidencias?grupo=cerrados").json()["avisos"] == []
