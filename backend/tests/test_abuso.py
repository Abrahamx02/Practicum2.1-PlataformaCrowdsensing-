# Reportes falsos: una sola conexion que se hace pasar por muchos vecinos no puede subir prioridades ni llenar el mapa publico.
# Y lo que cuida las cuentas y los datos del equipo: bloqueo por conexion, clave otra vez para el respaldo y version del aviso.
import io
import json
import zipfile

import psycopg
import pytest

from backend import cuentas, main, repositorio, seguridad
from backend.config import CONFIG
from backend.tests.conftest import CLAVES, PREFIJO, URL, USUARIOS, reporte, token_de

LAT, LON = -3.9871, -79.2011


@pytest.fixture
def detras_del_proxy(monkeypatch):
    monkeypatch.setattr(seguridad, "CONFIAR_EN_PROXY", True)


def _desde(anonimo, ip, persona, **cambios):
    r = anonimo.post("/api/v1/reportes", json=reporte(**{"participante_id": PREFIJO + persona, "lat": LAT, "lon": LON, **cambios}), headers={"x-forwarded-for": ip})
    assert r.status_code in (200, 201), r.text
    return r.json()["id"]


def _leer(consulta, *valores):
    with psycopg.connect(URL) as con:
        return con.execute(consulta, valores).fetchall()


# ---------- vecinos inventados ----------
def test_la_ip_no_se_guarda_solo_una_huella(anonimo, detras_del_proxy):
    n = _desde(anonimo, "200.7.1.9", "red")
    red = _leer("SELECT red FROM reportes WHERE id = %s", n)[0][0]
    assert red and "200" not in red[:3] and len(red) == 16
    en_la_misma_casa = [_desde(anonimo, ip, "v6" + str(i), lat=LAT + .002 * (i + 1)) for i, ip in enumerate(("2800:bf0:1:200::5", "2800:bf0:1:2ff:9::1"))]
    assert len({f[0] for f in _leer("SELECT red FROM reportes WHERE id = ANY(%s)", en_la_misma_casa)}) == 1


def test_en_render_cada_visitante_es_uno(anonimo, detras_del_proxy, monkeypatch):
    # asi llega un pedido a Render: lo que diga la persona, su IP real, la de Cloudflare y la interna del balanceador
    lista = "1.2.3.4, 200.7.1.%d, 172.71.10.10, 10.0.0.7"
    red = lambda i, **mas: _leer("SELECT red FROM reportes WHERE id = %s", anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "r" + str(i), lat=LAT + .002 * i),
                                 headers={"x-forwarded-for": lista % i, **mas}).json()["id"])[0][0]
    assert red(1) is None                                        # sin la cabecera, solo se ve la direccion interna
    monkeypatch.setattr(seguridad, "CABECERA_IP", "cf-connecting-ip")
    uno, dos = red(2, **{"cf-connecting-ip": "200.7.1.2"}), red(3, **{"cf-connecting-ip": "200.7.1.3"})
    assert uno and dos and uno != dos
    assert red(4, **{"cf-connecting-ip": "no-es-una-ip"}) is None


def test_en_una_red_interna_no_hay_huella(anonimo, detras_del_proxy):
    assert _leer("SELECT red FROM reportes WHERE id = %s", _desde(anonimo, "192.168.1.20", "intranet"))[0][0] is None


def test_una_sola_conexion_no_sube_la_prioridad(anonimo, detras_del_proxy, monkeypatch):
    monkeypatch.setitem(CONFIG["incidencias"], "prioridad_alta_desde_confirmaciones", 5)
    monkeypatch.setitem(CONFIG["zona_concurrida"], "minimo", 5)
    n = _desde(anonimo, "200.7.1.1", "dueno")
    for i in range(8):
        _desde(anonimo, "200.7.1.2", "falso" + str(i))
    assert _leer("SELECT prioridad FROM reportes WHERE id = %s", n)[0][0] != "alta"
    for i in range(2):                                    # con dos vecinos de otras conexiones ya son cinco: tres que cuentan y dos
        _desde(anonimo, "190.15.2." + str(i + 1), "vecino" + str(i))
    assert _leer("SELECT prioridad FROM reportes WHERE id = %s", n)[0][0] == "alta"


def test_el_operador_sabe_que_llegaron_de_una_misma_conexion(anonimo, operador, detras_del_proxy):
    n = _desde(anonimo, "200.7.1.1", "dueno")
    for i in range(3):
        _desde(anonimo, "200.7.1.2", "falso" + str(i))
    assert operador.get("/api/v1/reportes/" + str(n)).json()["misma_conexion"] is False
    for i in range(3, 6):
        _desde(anonimo, "200.7.1.2", "falso" + str(i))
    caso = operador.get("/api/v1/reportes/" + str(n)).json()
    assert caso["misma_conexion"] is True and caso["confirmaciones"] == 6


def test_una_sola_conexion_no_reabre_un_caso(anonimo, operador, detras_del_proxy):
    n = _desde(anonimo, "200.7.1.1", "dueno")
    for i in range(3):
        _desde(anonimo, "200.7.1.2", "falso" + str(i))
    assert operador.patch("/api/v1/incidencias/" + str(n), json={"estado_atencion": "resuelto"}).status_code == 200
    opina = lambda quien: anonimo.post("/api/v1/mis-reportes/" + str(_leer("SELECT id FROM reportes WHERE participante_id = %s", PREFIJO + quien)[0][0]) + "/opinion",
                                       json={"participante_id": PREFIJO + quien, "quedo_bien": False}, headers={"x-token-participante": token_de(PREFIJO + quien)}).json()["reabierto"]
    assert [opina("falso" + str(i)) for i in range(3)] == [False] * 3 and opina("dueno") is True


def test_la_misma_persona_desde_dos_redes_cuenta_una_vez(anonimo, detras_del_proxy):
    n = _desde(anonimo, "200.7.1.1", "dueno")
    for ip in ("190.15.2.1", "190.15.2.2"):
        _desde(anonimo, ip, "viajero")
    assert _leer("SELECT " + repositorio.firmes() + " FROM reportes r WHERE id = %s", n)[0][0] == 1


def test_una_avalancha_de_celulares_nuevos_espera_revision(anonimo, visual, detras_del_proxy, monkeypatch):
    monkeypatch.setitem(CONFIG["confianza"], "nuevos_por_red", 4)
    sitios = [_desde(anonimo, "200.7.1.3", "nuevo" + str(i), lat=LAT + .001 * i) for i in range(4)]
    assert {f[0] for f in _leer("SELECT estado_calidad FROM reportes WHERE id = ANY(%s)", sitios)} == {"aceptar"}
    otro_barrio = _desde(anonimo, "190.15.2.8", "aparte", lat=LAT + .01)
    sitios.append(_desde(anonimo, "200.7.1.3", "nuevo5", lat=LAT + .005))        # con el quinto, todos pasan a revision
    filas = _leer("SELECT estado_calidad, motivo_calidad FROM reportes WHERE id = ANY(%s)", sitios)
    assert {f[0] for f in filas} == {"revisar"} and all("celulares nuevos" in f[1] for f in filas)
    assert _leer("SELECT estado_calidad FROM reportes WHERE id = %s", otro_barrio)[0][0] == "aceptar"
    # volver a calcular la calidad no los da por buenos, y lo que decide una persona se respeta
    with psycopg.connect(URL) as con:
        repositorio.recalcular_calidad(con)
    assert _leer("SELECT estado_calidad FROM reportes WHERE id = %s", sitios[0])[0][0] == "revisar"
    assert visual.put("/api/v1/reportes/" + str(sitios[0]) + "/decision", json={"decision": "aceptar"}).status_code == 200
    _desde(anonimo, "200.7.1.3", "nuevo6", lat=LAT + .006)
    assert _leer("SELECT estado_calidad FROM reportes WHERE id = %s", sitios[0])[0][0] == "aceptar"


def test_tope_de_celulares_nuevos_por_hora(anonimo, detras_del_proxy, monkeypatch):
    monkeypatch.setattr(seguridad.limite_altas, "maximo", 2)
    for i in range(2):
        _desde(anonimo, "200.7.1.4", "alta" + str(i), lat=LAT + .001 * i)
    r = anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "alta9"), headers={"x-forwarded-for": "200.7.1.4"})
    assert r.status_code == 429 and _leer("SELECT count(*) FROM participantes WHERE id = %s", PREFIJO + "alta9")[0][0] == 0
    _desde(anonimo, "200.7.1.4", "alta0", lat=LAT + .02)         # quien ya habia reportado sigue sin problema


def test_la_huella_se_borra_a_los_dias(anonimo, detras_del_proxy):
    viejo, nuevo = _desde(anonimo, "200.7.1.5", "viejo"), _desde(anonimo, "200.7.1.5", "nuevo", lat=LAT + .003)
    with psycopg.connect(URL) as con:
        con.execute("UPDATE reportes SET recibido_en = now() - interval '31 days' WHERE id = %s", (viejo,))
        main._limpiar(con)
    assert [f[0] is None for f in _leer("SELECT red FROM reportes WHERE id = ANY(%s) ORDER BY id", [viejo, nuevo])] == [True, False]


# ---------- cuentas ----------
def test_quien_falla_se_frena_solo_a_si_mismo(admin, anonimo, detras_del_proxy):
    clave = admin.post("/api/v1/usuarios", json={"usuario": "temp-ajeno", "nombre": "Temporal", "rol": "operador"}).json()["clave_temporal"]
    entrar = lambda ip, c: anonimo.post("/api/v1/auth/ingresar", json={"usuario": "temp-ajeno", "clave": c}, headers={"x-forwarded-for": ip}).status_code
    assert [entrar("200.7.9.1", "mala-mala-mala-1") for _ in range(5)] == [401] * 5
    assert entrar("200.7.9.1", clave) == 401              # esa conexion espera, aunque ahora acierte
    assert entrar("190.15.9.1", clave) == 200             # la persona entra desde la suya
    fila = [c for c in admin.get("/api/v1/usuarios").json() if c["usuario"] == "temp-ajeno"][0]
    assert fila["conexiones_frenadas"] == 1


def test_si_prueban_desde_muchas_redes_solo_entran_las_conocidas(admin, anonimo, detras_del_proxy):
    clave = admin.post("/api/v1/usuarios", json={"usuario": "temp-atacada", "nombre": "Temporal", "rol": "operador"}).json()["clave_temporal"]
    entrar = lambda ip, c: anonimo.post("/api/v1/auth/ingresar", json={"usuario": "temp-atacada", "clave": c}, headers={"x-forwarded-for": ip}).status_code
    assert entrar("190.15.9.2", clave) == 200
    with psycopg.connect(URL) as con:
        n = con.execute("SELECT id FROM usuarios WHERE usuario = 'temp-atacada'").fetchone()[0]
        for i in range(12):
            for _ in range(5):
                cuentas.iniciar_sesion(con, "temp-atacada", "mala-mala-mala-1", "200.8.1." + str(i + 1))
        assert con.execute("SELECT count(*) FROM intentos_acceso WHERE usuario_id = %s", (n,)).fetchone()[0] >= 10
    assert entrar("201.9.9.9", clave) == 401 and entrar("190.15.9.2", clave) == 200


def test_el_respaldo_pide_la_clave_otra_vez(admin, visual):
    assert admin.get("/api/v1/respaldo.zip").status_code == 404
    assert admin.post("/api/v1/respaldo.zip", json={"clave": "no-es-la-clave-123"}).status_code == 403
    assert visual.post("/api/v1/respaldo.zip", json={"clave": CLAVES["visualizador"]}).status_code == 403
    assert admin.post("/api/v1/respaldo.zip", json={"clave": CLAVES["administrador"]}).status_code == 200
    assert _leer("SELECT count(*) FROM eventos e JOIN usuarios u ON u.id = e.usuario_id WHERE accion = 'respaldo' AND u.usuario = %s", USUARIOS["administrador"])[0][0] >= 1


# ---------- lo que se publica y lo que se acepto ----------
def test_el_paquete_publicable_no_dice_donde_ni_a_que_hora(anonimo, visual):
    lat = LAT + .000123
    n = anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "publico", lat=lat, lon=LON, descripcion="Frente a mi casa", referencia="portón verde")).json()["id"]
    paquete = zipfile.ZipFile(io.BytesIO(visual.get("/api/v1/exportar.zip", params={"publico": "true"}).content))
    rasgos = json.loads(paquete.read([x for x in paquete.namelist() if x.endswith(".geojson")][0]))["features"]
    mio = [f for f in rasgos if f["properties"]["id"] == n][0]
    lejos = abs(mio["geometry"]["coordinates"][1] - lat) * 111320
    assert 0 < lejos <= CONFIG["mapa_publico"]["redondeo_m"] and "T00:00:00" in mio["properties"]["fecha_dispositivo"]
    assert not any(b"Frente a mi casa" in paquete.read(x) or "portón verde".encode() in paquete.read(x) for x in paquete.namelist())


@pytest.mark.parametrize("dice, app, queda", [(None, "6.9.0", "v0"), ("v4", "6.9.0", "v4"), ("v6", "6.9.0", "v6"), ("v6", "6.8.0", "v5"), ("v6", None, "v6")])
def test_se_anota_el_aviso_que_la_persona_leyo(anonimo, dice, app, queda):
    n = anonimo.post("/api/v1/reportes", json=reporte(consentimiento_version=dice, version_app=app)).json()["id"]
    assert _leer("SELECT consentimiento_version FROM reportes WHERE id = %s", n)[0][0] == queda


def test_no_se_acepta_un_aviso_que_no_existe(anonimo):
    assert anonimo.post("/api/v1/reportes", json=reporte(consentimiento_version="v99")).status_code == 422


def test_la_app_recibe_lo_que_dice_el_aviso(anonimo):
    c = anonimo.get("/api/v1/configuracion").json()["consentimiento"]
    assert c["version"] == "v6" and c["responsable"] and c["servidores"] and c["meses"] == 24 and set(c) == {"version", "responsable", "servidores", "contacto", "meses", "huella_dias"}
