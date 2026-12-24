# Matriz de permisos: cada rol ve y hace solo lo suyo. El administrador NO ve el tablero ni el mapa de datos.
import uuid

import pytest
from fastapi.testclient import TestClient

from backend import atencion
from backend.main import app
from backend.permisos import PERMISOS
from backend.tests.conftest import enviar

# (metodo, ruta, cuerpo) -> roles que SI pueden. Todo lo demas debe responder 401 (sin sesion) o 403 (otro rol).
RUTAS = [
    ("get", "/api/v1/estadisticas", None, {"visualizador"}),
    ("get", "/api/v1/participacion", None, {"visualizador"}),
    ("get", "/api/v1/encuestas", None, {"visualizador"}),
    ("get", "/api/v1/exportar.csv", None, {"visualizador"}),
    ("get", "/api/v1/exportar.geojson", None, {"visualizador"}),
    ("get", "/api/v1/exportar.xlsx", None, {"visualizador"}),
    ("get", "/api/v1/incidencias/informe.xlsx", None, {"operador"}),
    ("get", "/api/v1/exportar.zip", None, {"visualizador"}),
    ("get", "/api/v1/encuestas.csv", None, {"visualizador"}),
    ("get", "/api/v1/reportes", None, {"visualizador", "operador"}),
    ("get", "/api/v1/mapa-datos", None, {"visualizador", "operador"}),
    ("get", "/api/v1/reportes/cercanos?lat=-3.99&lon=-79.2", None, {"visualizador", "operador"}),
    ("get", "/api/v1/zonas", None, {"visualizador", "operador", "administrador"}),
    ("get", "/api/v1/diccionario", None, {"visualizador", "operador", "administrador"}),
    ("get", "/api/v1/reportes/{id}", None, {"visualizador", "operador"}),
    ("get", "/api/v1/incidencias", None, {"operador"}),
    ("get", "/api/v1/incidencias/mapa", None, {"operador"}),
    ("get", "/api/v1/cuadrillas", None, {"operador"}),
    ("get", "/api/v1/cuadrillas/sugeridas?reportes={id}&para={hoy}", None, {"operador"}),
    ("get", "/api/v1/cuadrilla/lugares", None, {"cuadrilla"}),
    ("get", "/api/v1/cuadrilla/recorrido", None, {"cuadrilla"}),
    ("get", "/api/v1/primero", None, {"visualizador"}),
    ("post", "/api/v1/ajustes/efecto", {}, {"administrador"}),
    ("get", "/api/v1/incidencias/resumen", None, {"operador"}),
    ("get", "/api/v1/incidencias/informe", None, {"operador"}),
    ("get", "/api/v1/incidencias/informe.csv", None, {"operador"}),
    ("patch", "/api/v1/incidencias/{id}", {"estado_atencion": "en_atencion"}, {"operador"}),
    ("put", "/api/v1/reportes/{id}/decision", {"decision": "aceptar"}, {"visualizador"}),
    ("put", "/api/v1/calidad/reglas", {"minimo_aceptar": 80, "minimo_revisar": 50, "pesos": dict.fromkeys(
        ("completitud", "validez", "exactitud", "consistencia", "unicidad", "oportunidad"), 1)}, {"visualizador"}),
    ("get", "/api/v1/usuarios", None, {"administrador"}),
    ("get", "/api/v1/participantes", None, {"administrador"}),
    ("get", "/api/v1/auditoria", None, {"administrador"}),
    ("get", "/api/v1/capacidad", None, {"administrador"}),
    ("get", "/api/v1/servidor", None, {"administrador"}),
    ("get", "/api/v1/seguridad", None, {"administrador"}),
    ("get", "/api/v1/retencion", None, {"administrador"}),
    ("get", "/api/v1/especificacion", None, {"administrador"}),
    ("post", "/api/v1/calidad/recalcular", None, {"administrador"}),
]


@pytest.fixture
def cuadrilla(admin, ordenar):
    usuario, clave = "temp-" + uuid.uuid4().hex[:8], "Pala-Carretilla-Loja-2026"
    temporal = admin.post("/api/v1/usuarios", json={"usuario": usuario, "nombre": "Cuadrilla de la matriz", "rol": "cuadrilla"}).json()["clave_temporal"]
    c = TestClient(app)
    c.headers.update({"x-mcs": "1"})
    assert c.post("/api/v1/auth/ingresar", json={"usuario": usuario, "clave": temporal}).status_code == 200
    assert c.post("/api/v1/auth/clave", json={"actual": temporal, "nueva": clave}).status_code == 200
    return c


@pytest.mark.parametrize("metodo,ruta,cuerpo,permitidos", RUTAS)
def test_matriz_de_permisos(metodo, ruta, cuerpo, permitidos, anonimo, admin, visual, operador, cuadrilla):
    reporte_id = enviar(anonimo)
    ruta = ruta.replace("{id}", str(reporte_id)).replace("{hoy}", atencion.hoy().isoformat())
    clientes = {"administrador": admin, "visualizador": visual, "operador": operador, "cuadrilla": cuadrilla}
    sin_sesion = getattr(anonimo, metodo)(ruta, **({"json": cuerpo} if cuerpo is not None else {}))
    assert sin_sesion.status_code == 401, (ruta, "sin sesión")
    for rol, c in clientes.items():
        r = getattr(c, metodo)(ruta, **({"json": cuerpo} if cuerpo is not None else {}))
        if rol in permitidos:
            assert r.status_code == 200, (ruta, rol, r.text)
        else:
            assert r.status_code == 403, (ruta, rol, r.status_code)


def test_el_administrador_no_tiene_permisos_de_visualizador():
    assert not PERMISOS["administrador"] & PERMISOS["visualizador"]
    assert "ver_datos" not in PERMISOS["administrador"] and "ver_incidencias" not in PERMISOS["administrador"]


def test_el_visualizador_revisa_datos_pero_no_atiende_problemas():
    assert not any(p.startswith(("gestionar", "moderar")) for p in PERMISOS["visualizador"]) and "ver_incidencias" not in PERMISOS["visualizador"]


def test_el_operador_atiende_problemas_pero_no_decide_la_calidad(operador, visual, anonimo):
    mios = operador.get("/api/v1/auth/yo").json()["permisos"]
    assert not {"decidir_calidad", "ajustar_calidad", "ver_datos", "exportar"} & set(mios)
    nuevo = str(enviar(anonimo))
    assert "historial" in operador.get("/api/v1/reportes/" + nuevo).json()
    # quien revisa la calidad no ve el historial de atencion ni las notas del Municipio, tampoco al decidir
    assert "historial" not in visual.put("/api/v1/reportes/" + nuevo + "/decision", json={"decision": "aceptar"}).json()


def test_nadie_del_equipo_ve_el_codigo_real_del_participante(anonimo, visual, operador):
    from backend.tests.conftest import PREFIJO
    reporte_id = enviar(anonimo, participante_id=PREFIJO + "secreto")
    for c in (visual, operador):
        fila = c.get("/api/v1/reportes/" + str(reporte_id)).json()
        assert "participante_id" not in fila and fila["participante"].startswith("P-")
        assert PREFIJO + "secreto" not in c.get("/api/v1/reportes").text
    assert PREFIJO + "secreto" not in visual.get("/api/v1/exportar.csv").text
    assert PREFIJO + "secreto" not in visual.get("/api/v1/participacion").text


def test_el_administrador_si_ve_los_codigos_para_atender_un_retiro(anonimo, admin):
    from backend.tests.conftest import PREFIJO
    enviar(anonimo, participante_id=PREFIJO + "retiro")
    assert PREFIJO + "retiro" in admin.get("/api/v1/participantes").text
    r = admin.delete("/api/v1/participantes/" + PREFIJO + "retiro")
    assert r.status_code == 200 and r.json()["reportes_borrados"] == 1
