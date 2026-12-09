# La calidad se calcula al llegar cada reporte (seis dimensiones, puntaje 0-100, estado y motivo) y el operador puede decidir
from datetime import datetime, timedelta, timezone

import psycopg

from backend import calidad, repositorio
from backend.tests.conftest import JPEG_B64, PREFIJO, URL, enviar


def ahora():
    return datetime.now(timezone.utc)


def leer(c, id_):
    return c.get("/api/v1/reportes/" + str(id_)).json()


def test_la_calidad_se_calcula_al_llegar(anonimo, visual):
    fila = leer(visual, enviar(anonimo))
    assert fila["estado_calidad"] == "aceptar" and fila["puntaje_calidad"] >= 80
    assert set(fila["dimensiones_calidad"]) == set(calidad.DIMENSIONES) and fila["motivo_calidad"] == ""


def test_fuera_de_la_zona_se_descarta(anonimo, visual):
    fila = leer(visual, enviar(anonimo, lat=-2.5, lon=-78.0))
    assert fila["estado_calidad"] == "descartar" and "fuera de la zona" in fila["motivo_calidad"]


def test_baja_precision_queda_por_revisar(anonimo, visual):
    fila = leer(visual, enviar(anonimo, precision_m=80))
    assert fila["estado_calidad"] == "revisar" and "baja precisión" in fila["motivo_calidad"]


def test_sin_descripcion_pero_con_foto_esta_completo(anonimo, visual):
    con_foto = leer(visual, enviar(anonimo, descripcion="", fotos_base64=[JPEG_B64]))
    sin_nada = leer(visual, enviar(anonimo, descripcion="", lat=-3.996))
    assert con_foto["dimensiones_calidad"]["completitud"] == 1.0
    assert sin_nada["dimensiones_calidad"]["completitud"] == 0.5 and "sin descripción ni foto" in sin_nada["motivo_calidad"]


def test_doble_envio_de_la_misma_persona_se_descarta(anonimo, visual):
    primero = enviar(anonimo)
    segundo = enviar(anonimo, lat=-3.99311, fecha_dispositivo=(ahora() + timedelta(minutes=1)).isoformat())
    assert leer(visual, primero)["estado_calidad"] == "aceptar"
    fila = leer(visual, segundo)
    assert "duplicado" in fila["motivo_calidad"] and fila["estado_calidad"] == "descartar" and fila["principal_id"] == primero


def test_otra_persona_confirma_el_problema_y_no_se_descarta(anonimo, visual, operador):
    primero = enviar(anonimo, lat=-3.9921, lon=-79.2031, fecha_dispositivo=(ahora() - timedelta(hours=3)).isoformat())
    segundo = enviar(anonimo, lat=-3.99218, lon=-79.2031, participante_id=PREFIJO + "vecina")
    fila = leer(visual, segundo)
    assert fila["principal_id"] == primero and "confirma otro reporte" in fila["motivo_calidad"]
    assert fila["estado_calidad"] == "aceptar" and fila["dimensiones_calidad"]["unicidad"] == 0.5
    principal = leer(visual, primero)
    assert principal["confirmaciones"] == 1 and [g["id"] for g in principal["grupo"]] == [segundo]
    # la bandeja del municipio muestra un renglon por problema
    ids = [r["id"] for r in operador.get("/api/v1/reportes?principales=true&limite=200").json()["datos"]]
    assert primero in ids and segundo not in ids
    # el seguimiento se aplica a todo el grupo y el participante que confirmo lo ve
    r = operador.patch("/api/v1/incidencias/" + str(segundo), json={"estado_atencion": "en_atencion", "nota": "cuadrilla asignada"},
                       headers={"x-mcs": "1"})
    assert r.status_code == 200
    assert leer(visual, primero)["estado_atencion"] == "en_atencion" and leer(visual, segundo)["estado_atencion"] == "en_atencion"
    assert leer(operador, segundo)["historial"][-1]["nota"] == "cuadrilla asignada"


def test_un_problema_resuelto_no_recibe_reportes_nuevos(anonimo, visual, operador):
    primero = enviar(anonimo, lat=-3.9902, lon=-79.1975, categoria="luminaria_danada", fecha_dispositivo=(ahora() - timedelta(hours=5)).isoformat())
    operador.patch("/api/v1/incidencias/" + str(primero), json={"estado_atencion": "resuelto"}, headers={"x-mcs": "1"})
    despues = enviar(anonimo, lat=-3.9902, lon=-79.1975, categoria="luminaria_danada", participante_id=PREFIJO + "otro")
    assert leer(visual, despues)["principal_id"] is None     # volvio a fallar: es un problema nuevo


def test_tres_confirmaciones_suben_la_prioridad(anonimo, visual):
    primero = enviar(anonimo, lat=-4.0030, lon=-79.2010, categoria="basura", fecha_dispositivo=(ahora() - timedelta(hours=2)).isoformat())
    for n in range(3):
        enviar(anonimo, lat=-4.0030 + 0.00003 * n, lon=-79.2010, categoria="basura", participante_id=PREFIJO + "vecino" + str(n),
               fecha_dispositivo=(ahora() - timedelta(minutes=30 - n)).isoformat())
    assert leer(visual, primero)["prioridad"] == "alta" and leer(visual, primero)["confirmaciones"] == 3


def test_descartar_el_principal_le_pasa_el_problema_a_la_confirmacion(anonimo, visual, operador):
    primero = enviar(anonimo, lat=-3.9850, lon=-79.2150, categoria="basura", fecha_dispositivo=(ahora() - timedelta(hours=1)).isoformat())
    segundo = enviar(anonimo, lat=-3.9850, lon=-79.2150, categoria="basura", participante_id=PREFIJO + "otra")
    operador.put("/api/v1/reportes/" + str(primero) + "/decision", json={"decision": "descartar"}, headers={"x-mcs": "1"})
    nuevo = leer(visual, segundo)
    assert nuevo["principal_id"] is None and "confirma otro reporte" not in nuevo["motivo_calidad"]
    assert leer(visual, primero)["principal_id"] == segundo


def test_el_original_que_llega_tarde_corrige_al_repetido(anonimo, visual):
    # el celular sin internet manda primero el reporte REPETIDO y despues el original (mismo participante)
    tarde = enviar(anonimo, participante_id=PREFIJO + "b", lat=-3.9960, lon=-79.2000, fecha_dispositivo=(ahora() - timedelta(minutes=2)).isoformat())
    temprano = enviar(anonimo, participante_id=PREFIJO + "b", lat=-3.99602, lon=-79.2000, fecha_dispositivo=(ahora() - timedelta(minutes=5)).isoformat())
    a, b = leer(visual, temprano), leer(visual, tarde)
    assert "duplicado" not in a["motivo_calidad"] and a["principal_id"] is None
    assert "duplicado" in b["motivo_calidad"] and b["principal_id"] == temprano


def test_fecha_muy_vieja_es_incoherente(anonimo, visual):
    fila = leer(visual, enviar(anonimo, fecha_dispositivo=(ahora() - timedelta(days=5)).isoformat()))
    assert "fecha incoherente" in fila["motivo_calidad"] and fila["estado_calidad"] == "descartar"


def test_senales_de_confianza_piden_revision(anonimo, visual):
    a_mano = leer(visual, enviar(anonimo, ubicacion_ajustada=True))
    redondas = leer(visual, enviar(anonimo, lat=-3.99, lon=-79.2, participante_id=PREFIJO + "r"))
    assert a_mano["estado_calidad"] == "revisar" and "ubicación puesta a mano" in a_mano["motivo_calidad"]
    assert "coordenadas redondeadas" in redondas["motivo_calidad"]


def test_rafaga_de_reportes(anonimo, visual):
    ids = [enviar(anonimo, lat=-3.99 - i * 0.003, fecha_dispositivo=(ahora() + timedelta(seconds=i)).isoformat()) for i in range(6)]
    assert "ráfaga de reportes" in leer(visual, ids[-1])["motivo_calidad"]


def test_decision_manual_sobrevive_al_recalculo(anonimo, operador, admin):
    nuevo = enviar(anonimo, lat=-2.5, lon=-78.0)
    r = operador.put("/api/v1/reportes/" + str(nuevo) + "/decision", json={"decision": "aceptar"})
    assert r.status_code == 200 and r.json()["estado_calidad"] == "aceptar" and r.json()["revisado"] is True
    assert admin.post("/api/v1/calidad/recalcular").status_code == 200
    assert leer(operador, nuevo)["estado_calidad"] == "aceptar"
    volver = operador.put("/api/v1/reportes/" + str(nuevo) + "/decision", json={"decision": "auto"}).json()
    assert volver["revisado"] is False and volver["estado_calidad"] == "descartar"


def test_recalcular_da_lo_mismo_que_al_llegar(anonimo):
    ids = [enviar(anonimo, lat=-3.99 - (i % 3) * 0.00001, participante_id=PREFIJO + str(i % 2),
                  fecha_dispositivo=(ahora() + timedelta(minutes=i)).isoformat()) for i in range(6)]
    with psycopg.connect(URL) as con:
        antes = con.execute("SELECT id, estado_calidad, motivo_calidad FROM reportes WHERE id = ANY(%s) ORDER BY id", (ids,)).fetchall()
        repositorio.recalcular_calidad(con)
        despues = con.execute("SELECT id, estado_calidad, motivo_calidad FROM reportes WHERE id = ANY(%s) ORDER BY id", (ids,)).fetchall()
    assert antes == despues


def test_puntaje_y_pesos_suman_uno():
    assert abs(sum(calidad.PESOS.values()) - 1) < 1e-9


def test_la_gravedad_define_la_prioridad_inicial_y_se_guarda_el_contexto(anonimo, visual):
    peligro = leer(visual, enviar(anonimo, lat=-3.9890, lon=-79.2120, categoria="agua", gravedad=3, duracion_s=41, ajuste_m=6.5,
                                  canal="pwa", version_app="5.2.0"))
    assert peligro["prioridad"] == "alta" and peligro["gravedad"] == 3
    assert peligro["duracion_s"] == 41 and peligro["canal"] == "pwa" and peligro["version_app"] == "5.2.0" and peligro["ajuste_m"] == 6.5
    molesta = leer(visual, enviar(anonimo, lat=-3.9790, lon=-79.1920, categoria="veredas", gravedad=1, participante_id=PREFIJO + "g1"))
    assert molesta["prioridad"] == "baja"
    sin_dato = leer(visual, enviar(anonimo, lat=-3.9795, lon=-79.2195, categoria="transito", participante_id=PREFIJO + "g2"))
    assert sin_dato["prioridad"] == "media" and sin_dato["gravedad"] is None


def test_una_confirmacion_que_dice_peligro_sube_la_prioridad(anonimo, visual):
    primero = enviar(anonimo, lat=-3.9805, lon=-79.2060, categoria="veredas", gravedad=1, fecha_dispositivo=(ahora() - timedelta(hours=1)).isoformat())
    assert leer(visual, primero)["prioridad"] == "baja"
    enviar(anonimo, lat=-3.98052, lon=-79.2060, categoria="veredas", gravedad=3, participante_id=PREFIJO + "peligro")
    assert leer(visual, primero)["prioridad"] == "alta"


def test_valores_de_contexto_fuera_de_rango_se_rechazan(anonimo):
    from backend.tests.conftest import reporte
    for malo in ({"gravedad": 4}, {"gravedad": 0}, {"canal": "telegrama"}, {"duracion_s": -1}, {"version_app": "<script>"}):
        assert anonimo.post("/api/v1/reportes", json=reporte(**malo)).status_code == 422, malo
