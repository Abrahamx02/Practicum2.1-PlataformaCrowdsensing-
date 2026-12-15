# Ajustes del sistema desde el panel (version 6.4): el administrador mueve umbrales sin tocar configuracion.json
import psycopg
import pytest

from backend import ajustes, seguridad
from backend.config import CONFIG
from backend.tests.conftest import URL

RUTA = "/api/v1/ajustes"


@pytest.fixture(autouse=True)
def limpio(admin):
    admin.post(RUTA + "/restablecer", json={"claves": [c[0] for c in ajustes.CATALOGO]})
    yield
    admin.post(RUTA + "/restablecer", json={"claves": [c[0] for c in ajustes.CATALOGO]})


def _valor(lista, clave):
    return next(a for a in lista if a["clave"] == clave)


def test_solo_el_administrador_ve_y_cambia_los_ajustes(visual, operador, anonimo, admin):
    for c in (visual, operador, anonimo):
        assert c.get(RUTA).status_code in (401, 403)
        assert c.put(RUTA, json={"calidad.minimo_aceptar": 90}).status_code in (401, 403)
    lista = admin.get(RUTA).json()
    assert len(lista) == len(ajustes.CATALOGO)
    item = _valor(lista, "calidad.minimo_aceptar")
    assert item["valor"] == item["por_defecto"] == 80 and item["cambiado"] is False and item["minimo"] == 50


def test_un_cambio_se_aplica_al_momento_y_queda_en_la_auditoria(admin):
    r = admin.put(RUTA, json={"calidad.minimo_aceptar": 85, "mapa_publico.redondeo_m": 100, "zona_concurrida.subir_a_alta": True})
    assert r.status_code == 200
    assert _valor(r.json(), "calidad.minimo_aceptar")["cambiado"] is True
    assert CONFIG["calidad"]["minimo_aceptar"] == 85 and CONFIG["zona_concurrida"]["subir_a_alta"] is True
    assert admin.get("/api/v1/configuracion").json()["mapa_publico"]["redondeo_m"] == 100      # la app lo recibe
    with psycopg.connect(URL) as con:
        detalle = con.execute("SELECT detalle FROM eventos WHERE accion = 'ajustes_cambiados' ORDER BY id DESC LIMIT 1").fetchone()[0]
    assert "80 → 85" in detalle


def test_valores_fuera_de_rango_o_que_no_cuadran_no_guardan_nada(admin):
    malos = [{"calidad.minimo_aceptar": 120}, {"mapa_publico.redondeo_m": 10}, {"calidad.minimo_aceptar": "90"},
             {"cuentas.sesion_horas": 2.5}, {"mapa_publico.activo": 1}, {"categorias": []}, {"etapa": "otra"},
             {"calidad.minimo_revisar": 85}, {"calidad.pesos.validez": 0.5}, {"prioridad.media_desde": 30},
             {"calidad.minimo_aceptar": 90, "calidad.minimo_revisar": 95}]
    for cambio in malos:
        r = admin.put(RUTA, json=cambio)
        assert r.status_code == 400, cambio
    assert CONFIG["calidad"]["minimo_aceptar"] == 80 and CONFIG["mapa_publico"]["redondeo_m"] == 50
    assert all(not a["cambiado"] for a in admin.get(RUTA).json())


def test_los_pesos_se_cambian_juntos_si_siguen_sumando_uno(admin):
    r = admin.put(RUTA, json={"calidad.pesos.validez": 0.25, "calidad.pesos.oportunidad": 0.0})
    assert r.status_code == 200 and CONFIG["calidad"]["pesos"]["validez"] == 0.25


def test_cambiar_de_etapa_mueve_sus_umbrales_y_respeta_lo_cambiado_a_mano(admin):
    admin.put(RUTA, json={"prioridad.dias": 20})
    r = admin.put(RUTA, json={"etapa": "despliegue"})
    assert r.status_code == 200
    assert CONFIG["etapa"] == "despliegue" and CONFIG["zona_concurrida"]["minimo"] == 10
    assert CONFIG["prioridad"]["dias"] == 20 and CONFIG["prioridad"]["alta_desde"] == 25
    assert _valor(r.json(), "prioridad.alta_desde")["por_defecto"] == 25
    admin.post(RUTA + "/restablecer", json={"claves": ["etapa"]})
    assert CONFIG["etapa"] == "piloto" and CONFIG["zona_concurrida"]["minimo"] == 3


def test_restablecer_vuelve_al_archivo_y_los_limitadores_se_actualizan(admin):
    admin.put(RUTA, json={"limites.logins_por_minuto_por_ip": 30, "cuentas.intentos_max": 8})
    assert seguridad.limite_logins.maximo == 30 and CONFIG["cuentas"]["intentos_max"] == 8
    r = admin.post(RUTA + "/restablecer", json={"claves": ["limites.logins_por_minuto_por_ip", "cuentas.intentos_max"]})
    assert r.status_code == 200 and seguridad.limite_logins.maximo == 10 and CONFIG["cuentas"]["intentos_max"] == 5
    assert admin.post(RUTA + "/restablecer", json={"claves": "todo"}).status_code == 400


def test_otro_proceso_lee_los_cambios_de_la_base(admin):
    with psycopg.connect(URL) as con:          # como si otro proceso del servidor hubiera guardado el cambio
        con.execute("INSERT INTO ajustes_sistema (clave, valor) VALUES ('incidencias.dias_bandeja', '45')")
    ajustes._estado["revisado"] = 0
    ajustes.al_dia()
    assert CONFIG["incidencias"]["dias_bandeja"] == 45
