# Ajustes del sistema desde el panel (version 6.4): el administrador mueve umbrales sin tocar configuracion.json
import psycopg
import pytest

from backend import ajustes, seguridad
from backend.config import CONFIG
from backend.tests.conftest import PREFIJO, URL, enviar, reporte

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


def test_ya_no_hay_etapas_y_los_umbrales_son_los_de_la_ciudad(admin):
    assert "etapa" not in {a["clave"] for a in admin.get(RUTA).json()} and "etapa" not in CONFIG
    assert CONFIG["zona_concurrida"]["minimo"] == 10 and CONFIG["prioridad"]["alta_desde"] == 25


def test_siempre_y_todos_en_los_ajustes_de_tiempo(admin, anonimo, operador):
    sin_limite = ["incidencias.dias_bandeja", "incidencias.agrupar_dias", "prioridad.dias", "zona_concurrida.minutos", "retencion.fotos_meses",
                  "retencion.auditoria_meses", "incidencias.prioridad_alta_desde_confirmaciones"]
    r = admin.put(RUTA, json={**{k: 0 for k in sin_limite}, "mapa_publico.dias": 0})
    assert r.status_code == 200, r.text
    assert all(_valor(r.json(), k)["cero"] for k in sin_limite)
    # con todo en «siempre», el recorrido completo sigue andando
    enviar(anonimo, categoria="agua")
    segundo = enviar(anonimo, categoria="agua", participante_id=PREFIJO + "otra")
    assert operador.get("/api/v1/reportes/" + str(segundo)).json()["principal_id"] is not None
    assert operador.get("/api/v1/incidencias/resumen").json()["desde"] is None
    assert anonimo.get("/api/v1/publico/resumen?dias=0").json()["problemas"] >= 1
    assert admin.post("/api/v1/calidad/recalcular").status_code == 200
    # donde no tiene sentido, cero no entra
    for clave in ("cuentas.sesion_horas", "calidad.minutos_duplicado", "zona_concurrida.minimo", "retencion.sesiones_dias", "limites.reportes_por_minuto_por_ip"):
        assert admin.put(RUTA, json={clave: 0}).status_code == 400, clave


def test_el_administrador_no_puede_dejar_el_sistema_roto(admin):
    malos = [{"cuentas.sesion_horas": 1}, {"calidad.distancia_duplicado_m": 60}, {"captura.precision_aceptable_m": 10}, {"cuentas.clave_minima": 6},
             {"tipos.otro.activo": False}, {"tipos.bache.atiende": 5}, {"municipio.telefono_emergencias": "<b>911</b>"},
             {"municipio.aviso": "x" * 201}, {"capacidad.alerta_porcentaje": 100}, {"calidad.velocidad_maxima_ms": float(1e400)}]
    for cambio in malos:
        texto = __import__("json").dumps(cambio)
        assert admin.put(RUTA, content=texto, headers={"content-type": "application/json"}).status_code in (400, 422), cambio
    assert not any(a["cambiado"] for a in admin.get(RUTA).json())


def test_un_valor_invalido_en_la_base_se_ignora_y_el_resto_sigue(admin):
    with psycopg.connect(URL) as con:          # alguien edito la tabla a mano, o el rango cambio en una version nueva
        con.execute("INSERT INTO ajustes_sistema (clave, valor) VALUES ('calidad.minimo_aceptar', '9999'), ('prioridad.alta_desde', '6'), "
                    "('etapa', '\"piloto\"'), ('incidencias.dias_bandeja', '45')")
        ajustes.cargar(con)
    assert CONFIG["calidad"]["minimo_aceptar"] == 80 and CONFIG["incidencias"]["dias_bandeja"] == 45
    assert CONFIG["prioridad"]["alta_desde"] == 25          # 6 chocaba con «media desde 10»
    with psycopg.connect(URL) as con:
        con.execute("DELETE FROM ajustes_sistema")


def test_textos_del_municipio_llegan_limpios_a_la_app(admin, anonimo):
    r = admin.put(RUTA, json={"municipio.aviso": "  Feriado:\n atendemos   el lunes\u202e ", "tipos.agua.activo": False, "tipos.bache.atiende": "Obras"})
    assert r.status_code == 200
    c = anonimo.get("/api/v1/configuracion").json()
    assert c["municipio"]["aviso"] == "Feriado: atendemos el lunes"
    tipos = {x["id"]: x for x in c["categorias"]}
    assert tipos["agua"]["activo"] is False and tipos["agua"]["nombre"] and tipos["bache"]["atiende"] == "Obras"
    # un tipo apagado no se ofrece, pero un reporte que quedo en cola sin internet no se pierde
    assert enviar(anonimo, categoria="agua")


def test_el_largo_de_la_descripcion_no_hace_perder_reportes_en_cola(admin, anonimo):
    admin.put(RUTA, json={"captura.max_descripcion": 80})
    assert enviar(anonimo, descripcion="a" * 280)
    admin.put(RUTA, json={"captura.max_descripcion": 1000})
    assert enviar(anonimo, descripcion="a" * 1000, participante_id=PREFIJO + "larga")
    assert anonimo.post("/api/v1/reportes", json=reporte(descripcion="a" * 1001)).status_code == 422


def test_permisos_que_se_encienden_y_se_apagan(admin, visual, operador, anonimo):
    nuevo = enviar(anonimo)
    reglas = {"minimo_aceptar": 82, "minimo_revisar": 50, "pesos": CONFIG["calidad"]["pesos"]}
    decision = "/api/v1/reportes/" + str(nuevo) + "/decision"
    assert operador.put(decision, json={"decision": "aceptar"}).status_code == 403         # de fabrica, la calidad no es del operador
    admin.put(RUTA, json={"equipo.operador_decide_calidad": True})
    assert operador.put(decision, json={"decision": "aceptar"}).status_code == 200
    admin.put(RUTA, json={"equipo.visualizador_ajusta_calidad": False, "equipo.visualizador_exporta": False, "equipo.visualizador_decide_calidad": False,
                          "equipo.operador_decide_calidad": False})
    assert "ajustar_calidad" not in visual.get("/api/v1/auth/yo").json()["permisos"]
    r = visual.put("/api/v1/calidad/reglas", json=reglas)
    assert r.status_code == 403 and "administrador" in r.json()["error"]["mensaje"]
    assert visual.get("/api/v1/exportar.csv").status_code == 403 and visual.get("/api/v1/estadisticas").status_code == 200
    assert operador.put(decision, json={"decision": "descartar"}).status_code == visual.put(decision, json={"decision": "descartar"}).status_code == 403
    admin.put(RUTA, json={"equipo.visualizador_ajusta_calidad": True})
    assert visual.put("/api/v1/calidad/reglas", json=reglas).status_code == 200
    # apagar o encender no le da permisos nuevos a nadie
    assert operador.put("/api/v1/calidad/reglas", json=reglas).status_code == 403


def test_exigir_nota_al_cerrar(admin, operador, anonimo):
    nuevo = enviar(anonimo)
    ruta = "/api/v1/incidencias/" + str(nuevo)
    admin.put(RUTA, json={"incidencias.nota_al_cerrar": "exigir"})
    assert operador.patch(ruta, json={"estado_atencion": "resuelto"}).status_code == 422
    assert operador.patch(ruta, json={"estado_atencion": "en_atencion"}).status_code == 200
    assert operador.patch(ruta, json={"estado_atencion": "resuelto", "nota": "Se tapó el bache"}).status_code == 200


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
