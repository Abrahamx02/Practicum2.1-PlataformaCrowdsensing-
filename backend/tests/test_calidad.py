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


def test_duplicado_cercano_y_reciente_se_descarta(anonimo, visual):
    primero = enviar(anonimo)
    segundo = enviar(anonimo, lat=-3.99311, participante_id=PREFIJO + "otra", fecha_dispositivo=(ahora() + timedelta(minutes=1)).isoformat())
    assert leer(visual, primero)["estado_calidad"] == "aceptar"
    assert "duplicado" in leer(visual, segundo)["motivo_calidad"]


def test_el_original_que_llega_tarde_corrige_al_repetido(anonimo, visual):
    # el celular sin internet manda el reporte ORIGINAL despues de que llego el repetido de otra persona
    tarde = enviar(anonimo, participante_id=PREFIJO + "b", fecha_dispositivo=(ahora() - timedelta(minutes=2)).isoformat())
    temprano = enviar(anonimo, participante_id=PREFIJO + "a", lat=-3.99312, fecha_dispositivo=(ahora() - timedelta(minutes=5)).isoformat())
    assert "duplicado" not in leer(visual, temprano)["motivo_calidad"]
    assert "duplicado" in leer(visual, tarde)["motivo_calidad"]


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
