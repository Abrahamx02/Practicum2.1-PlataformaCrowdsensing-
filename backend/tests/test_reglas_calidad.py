# 6.6: el equipo de datos ajusta los umbrales y pesos de la calidad desde el panel; se recalculan todos los reportes.
from backend.config import CONFIG
from backend.tests.conftest import reporte

PESOS = {"completitud": 20, "validez": 20, "exactitud": 20, "consistencia": 15, "unicidad": 15, "oportunidad": 10}


def test_solo_el_visualizador_ajusta_desde_calidad(operador, admin, anonimo):
    # el administrador los cambia en Sistema -> Ajustes (separacion de funciones: no entra a las vistas de datos)
    cuerpo = {"minimo_aceptar": 80, "minimo_revisar": 50, "pesos": PESOS}
    assert operador.put("/api/v1/calidad/reglas", json=cuerpo).status_code == 403
    assert admin.put("/api/v1/calidad/reglas", json=cuerpo).status_code == 403
    assert anonimo.put("/api/v1/calidad/reglas", json=cuerpo).status_code in (401, 403)


def test_guardar_reparte_pesos_recalcula_y_restablece(visual, anonimo):
    assert anonimo.post("/api/v1/reportes", json=reporte()).status_code == 201
    originales = visual.get("/api/v1/estadisticas").json()["reglas"]["originales"]
    r = visual.put("/api/v1/calidad/reglas", json={"minimo_aceptar": 85, "minimo_revisar": 45, "pesos": PESOS})
    assert r.status_code == 200, r.text
    assert r.json()["recalculados"] >= 1
    assert CONFIG["calidad"]["minimo_aceptar"] == 85 and CONFIG["calidad"]["minimo_revisar"] == 45
    assert abs(sum(CONFIG["calidad"]["pesos"].values()) - 1) < 0.001 and CONFIG["calidad"]["pesos"]["oportunidad"] == 0.1
    reglas = visual.get("/api/v1/estadisticas").json()["reglas"]
    assert reglas["minimo_aceptar"] == 85
    assert visual.post("/api/v1/calidad/reglas/restablecer").status_code == 200
    assert CONFIG["calidad"]["minimo_aceptar"] == originales["calidad.minimo_aceptar"]


def test_umbrales_fuera_de_orden_o_pesos_raros_se_rechazan(visual):
    assert visual.put("/api/v1/calidad/reglas", json={"minimo_aceptar": 60, "minimo_revisar": 60, "pesos": PESOS}).status_code == 422
    assert visual.put("/api/v1/calidad/reglas", json={"minimo_aceptar": 80, "minimo_revisar": 50, "pesos": {"validez": 1}}).status_code == 422
    assert visual.put("/api/v1/calidad/reglas", json={"minimo_aceptar": 80, "minimo_revisar": 50,
                                                      "pesos": {**PESOS, "validez": 0, "completitud": 0, "exactitud": 0, "consistencia": 0,
                                                                "unicidad": 0, "oportunidad": 0}}).status_code == 422
