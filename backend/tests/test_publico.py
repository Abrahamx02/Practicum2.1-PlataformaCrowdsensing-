# La app del participante: enviar reportes (hasta 5 fotos), sin cuenta, con la llave del celular; ver lo suyo y retirarse.
import base64

import psycopg

from backend.tests.conftest import JPEG_B64, JPEG_CON_METADATOS, PREFIJO, URL, enviar, reporte, token_de


def test_salud_y_configuracion_sin_ninguna_clave(anonimo):
    assert anonimo.get("/api/v1/salud").json() == {"estado": "ok"}
    assert anonimo.get("/api/v1/salud?base=1").json()["base_de_datos"] == "ok"
    conf = anonimo.get("/api/v1/configuracion").json()
    assert conf["captura"]["max_fotos"] == 5 and len(conf["categorias"]) >= 4 and len(conf["gravedad"]) == 3
    texto = str(conf).lower()
    for prohibido in ("clave", "secreto", "token", "pesos", "meta_observaciones"):
        assert prohibido not in texto


def test_reporte_valido_se_guarda(anonimo):
    r = anonimo.post("/api/v1/reportes", json=reporte())
    assert r.status_code == 201 and r.json()["estado"] == "creado"


def test_sin_consentimiento_no_se_guarda(anonimo):
    assert anonimo.post("/api/v1/reportes", json=reporte(consentimiento=False)).status_code == 400


def test_sin_llave_del_celular_no_se_guarda(anonimo):
    datos = reporte()
    datos.pop("token_participante")
    r = anonimo.post("/api/v1/reportes", json=datos)
    assert r.status_code == 400 and "llave" in r.json()["error"]["mensaje"]


def test_el_codigo_queda_atado_a_la_primera_llave(anonimo):
    enviar(anonimo, participante_id=PREFIJO + "duena")
    ajeno = anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "duena", token_participante="x" * 32))
    assert ajeno.status_code == 403


def test_reenvio_del_mismo_reporte_no_duplica(anonimo):
    datos = reporte()
    primero = anonimo.post("/api/v1/reportes", json=datos)
    segundo = anonimo.post("/api/v1/reportes", json=datos)
    assert primero.status_code == 201 and segundo.status_code == 200
    assert segundo.json()["id"] == primero.json()["id"] and segundo.json()["estado"] == "ya_recibido"


def test_hasta_cinco_fotos_por_reporte(anonimo, operador):
    nuevo = enviar(anonimo, fotos_base64=[JPEG_B64] * 5)
    detalle = operador.get("/api/v1/reportes/" + str(nuevo)).json()
    assert detalle["num_fotos"] == 5 and [f["orden"] for f in detalle["fotos"]] == [1, 2, 3, 4, 5]


def test_seis_fotos_se_rechazan(anonimo):
    r = anonimo.post("/api/v1/reportes", json=reporte(fotos_base64=[JPEG_B64] * 6))
    assert r.status_code == 422


def test_la_foto_suelta_de_la_version_4_sigue_funcionando(anonimo, operador):
    # reportes que quedaron guardados en celulares sin internet antes de actualizar la app
    nuevo = enviar(anonimo, foto_base64=JPEG_B64, fotos_base64=[JPEG_B64])
    assert operador.get("/api/v1/reportes/" + str(nuevo)).json()["num_fotos"] == 2
    demasiadas = anonimo.post("/api/v1/reportes", json=reporte(foto_base64=JPEG_B64, fotos_base64=[JPEG_B64] * 5))
    assert demasiadas.status_code == 422


def test_las_fotos_pierden_sus_metadatos(anonimo, operador):
    nuevo = enviar(anonimo, fotos_base64=[base64.b64encode(JPEG_CON_METADATOS).decode()])
    foto_id = operador.get("/api/v1/reportes/" + str(nuevo)).json()["fotos"][0]["id"]
    guardada = operador.get("/api/v1/fotos/" + str(foto_id)).content
    assert guardada.startswith(b"\xff\xd8") and b"Exif" not in guardada and b"comentario secreto" not in guardada


def test_una_foto_falsa_se_rechaza_y_dice_cual(anonimo):
    falsa = base64.b64encode(b"\xff\xd8" + b"<script>alert(1)</script>" * 10).decode()
    r = anonimo.post("/api/v1/reportes", json=reporte(fotos_base64=[JPEG_B64, falsa]))
    assert r.status_code == 400 and r.json()["error"]["mensaje"].startswith("Foto 2")


def test_otro_exige_texto_o_foto(anonimo):
    assert anonimo.post("/api/v1/reportes", json=reporte(categoria="otro", descripcion="")).status_code == 422
    assert anonimo.post("/api/v1/reportes", json=reporte(categoria="otro", descripcion="", fotos_base64=[JPEG_B64])).status_code == 201


def test_mis_reportes_muestra_calidad_y_atencion(anonimo, operador):
    nuevo = enviar(anonimo, participante_id=PREFIJO + "mia")
    operador.patch("/api/v1/incidencias/" + str(nuevo), json={"estado_atencion": "resuelto"})
    r = anonimo.get("/api/v1/mis-reportes", params={"participante_id": PREFIJO + "mia"},
                    headers={"x-token-participante": token_de(PREFIJO + "mia")})
    assert r.status_code == 200
    fila = r.json()[0]
    assert fila["id"] == nuevo and fila["estado"] == "aceptado" and fila["atencion"] == "resuelto"


def test_mis_reportes_muestra_lo_que_envio_la_persona_y_sus_fotos(anonimo):
    codigo, otro = PREFIJO + "veo", PREFIJO + "confirma"
    nuevo = enviar(anonimo, participante_id=codigo, descripcion="hueco frente a la tienda", fotos_base64=[JPEG_B64, JPEG_B64])
    enviar(anonimo, participante_id=otro, lat=-3.99311)           # otra persona confirma el mismo problema
    cabecera = {"x-token-participante": token_de(codigo)}
    fila = anonimo.get("/api/v1/mis-reportes", params={"participante_id": codigo}, headers=cabecera).json()[0]
    assert fila["id"] == nuevo and fila["descripcion"] == "hueco frente a la tienda"
    assert round(fila["lat"], 4) == -3.9931 and fila["precision_m"] == 12.5 and len(fila["fotos_ids"]) == 2
    assert fila["otras_personas"] == 1
    assert "prioridad" not in fila and "puntaje_calidad" not in fila      # nada de lo que decide el equipo
    foto = anonimo.get("/api/v1/mis-reportes/fotos/" + str(fila["fotos_ids"][0]), params={"participante_id": codigo}, headers=cabecera)
    assert foto.status_code == 200 and foto.content.startswith(b"\xff\xd8")
    # la foto de un reporte ajeno no se entrega aunque la llave sea valida para el codigo que se pide
    ajena = anonimo.get("/api/v1/mis-reportes/fotos/" + str(fila["fotos_ids"][0]), params={"participante_id": otro},
                        headers={"x-token-participante": token_de(otro)})
    sin_llave = anonimo.get("/api/v1/mis-reportes/fotos/" + str(fila["fotos_ids"][0]), params={"participante_id": codigo})
    assert ajena.status_code == 404 and sin_llave.status_code == 403


def test_mis_reportes_sin_la_llave_correcta_no_se_ven(anonimo):
    enviar(anonimo, participante_id=PREFIJO + "privado")
    sin = anonimo.get("/api/v1/mis-reportes", params={"participante_id": PREFIJO + "privado"})
    mala = anonimo.get("/api/v1/mis-reportes", params={"participante_id": PREFIJO + "privado"}, headers={"x-token-participante": "y" * 32})
    assert sin.status_code == 403 and mala.status_code == 403


def test_retirarse_borra_reportes_fotos_y_encuesta(anonimo):
    codigo = PREFIJO + "seva"
    enviar(anonimo, participante_id=codigo, fotos_base64=[JPEG_B64, JPEG_B64])
    enviar(anonimo, participante_id=codigo, lat=-3.995)
    assert anonimo.post("/api/v1/encuesta", json={"participante_id": codigo, "respuestas": [5, 1, 5, 5, 1],
                                                  "token_participante": token_de(codigo)}).status_code == 201
    ajeno = anonimo.delete("/api/v1/mis-datos/" + codigo, headers={"x-token-participante": "z" * 32})
    assert ajeno.status_code == 403
    r = anonimo.delete("/api/v1/mis-datos/" + codigo, headers={"x-token-participante": token_de(codigo)})
    assert r.status_code == 200 and r.json()["reportes_borrados"] == 2
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT count(*) FROM reportes WHERE participante_id = %s", (codigo,)).fetchone()[0] == 0
        assert con.execute("SELECT count(*) FROM encuestas WHERE participante_id = %s", (codigo,)).fetchone()[0] == 0
        assert con.execute("SELECT count(*) FROM fotos f LEFT JOIN reportes r ON r.id = f.reporte_id WHERE r.id IS NULL").fetchone()[0] == 0


def test_encuesta_se_reemplaza_y_calcula_indice(anonimo, visual):
    codigo = PREFIJO + "encuesta"
    for respuestas in ([3, 3, 3, 3, 3], [5, 1, 5, 5, 1]):
        r = anonimo.post("/api/v1/encuesta", json={"participante_id": codigo, "respuestas": respuestas, "token_participante": token_de(codigo)})
        assert r.status_code == 201
    with psycopg.connect(URL) as con:
        assert con.execute("SELECT count(*), max(indice) FROM encuestas WHERE participante_id = %s", (codigo,)).fetchone() == (1, 100)


def test_aviso_de_reporte_parecido(anonimo):
    enviar(anonimo)
    r = anonimo.get("/api/v1/reportes/similares", params={"lat": -3.99311, "lon": -79.2042, "categoria": "bache"})
    assert r.json()["similares"] >= 1 and r.json()["mas_cercano_m"] <= 25
    assert anonimo.get("/api/v1/reportes/similares", params={"lat": 0, "lon": 0, "categoria": "nada"}).status_code == 422


def test_la_sesion_del_participante_se_recupera_sola(anonimo):
    # si el celular pierde su codigo (Safari borra el almacenamiento, datos limpiados), la cookie HttpOnly lo devuelve
    anonimo.cookies.clear()
    pid = PREFIJO + "sesion"
    r = anonimo.post("/api/v1/reportes", json=reporte(participante_id=pid, lat=-3.9977, lon=-79.2066))
    cabecera = r.headers.get("set-cookie", "")
    assert "mcs_participante=" in cabecera and "HttpOnly" in cabecera and "Path=/api/v1/participante" in cabecera
    assert "samesite=strict" in cabecera.lower() and "Max-Age=" in cabecera
    datos = anonimo.get("/api/v1/participante/recuperar").json()
    assert datos == {"participante_id": pid, "token_participante": token_de(pid)}
    # sin cookie, o con una llave que no es la suya, no devuelve nada
    anonimo.cookies.clear()
    assert anonimo.get("/api/v1/participante/recuperar").status_code == 204
    anonimo.cookies.set("mcs_participante", pid + "." + "f" * 32, path="/api/v1/participante")
    assert anonimo.get("/api/v1/participante/recuperar").status_code == 204
    anonimo.cookies.clear()
    # al retirarse, la cookie se borra
    r = anonimo.delete("/api/v1/mis-datos/" + pid, headers={"x-token-participante": token_de(pid)})
    assert r.status_code == 200 and 'mcs_participante=""' in r.headers.get("set-cookie", "")


def test_limite_de_envios_por_minuto(anonimo):
    from backend import seguridad
    seguridad.limite_reportes.maximo, anterior = 3, seguridad.limite_reportes.maximo
    try:
        codigos = [anonimo.post("/api/v1/reportes", json=reporte(lat=-3.99 - i * 0.001)).status_code for i in range(5)]
    finally:
        seguridad.limite_reportes.maximo = anterior
    assert codigos[:3] == [201, 201, 201] and codigos[3:] == [429, 429]


def test_limite_por_codigo_de_participante(anonimo):
    # aunque muchas personas compartan una IP (Wi-Fi, datos moviles), cada codigo tiene su propio limite
    from backend import seguridad
    seguridad.limite_por_codigo.maximo, anterior = 2, seguridad.limite_por_codigo.maximo
    try:
        uno = [anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "rapido", lat=-3.99 - i * 0.001)).status_code for i in range(3)]
        otro = anonimo.post("/api/v1/reportes", json=reporte(participante_id=PREFIJO + "tranquilo", lat=-3.985)).status_code
    finally:
        seguridad.limite_por_codigo.maximo = anterior
    assert uno == [201, 201, 429] and otro == 201


def test_cors_solo_para_la_app_instalada_y_rutas_del_participante(anonimo):
    app = {"Origin": "capacitor://localhost", "Access-Control-Request-Method": "POST"}
    previo = anonimo.options("/api/v1/reportes", headers=app)
    assert previo.status_code == 204 and previo.headers["access-control-allow-origin"] == "capacitor://localhost"
    assert "access-control-allow-credentials" not in previo.headers
    ajeno = anonimo.options("/api/v1/reportes", headers={"Origin": "https://sitio-malo.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in ajeno.headers
    panel = anonimo.options("/api/v1/auth/ingresar", headers=app)
    assert "access-control-allow-origin" not in panel.headers
    # la app instalada tambien puede ver la foto de la solucion de sus reportes (version 6.2)
    leer = {"Origin": "capacitor://localhost", "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "x-token-participante"}
    solucion = anonimo.options("/api/v1/mis-reportes/1/foto-solucion", headers=leer)
    assert solucion.status_code == 204 and solucion.headers["access-control-allow-origin"] == "capacitor://localhost"
    assert "x-token-participante" in solucion.headers["access-control-allow-headers"].lower()
    for ruta in ("/api/v1/incidencias/1/foto-solucion", "/api/v1/exportar", "/api/v1/usuarios"):
        assert "access-control-allow-origin" not in anonimo.options(ruta, headers=leer).headers


def test_mapa_publico_sin_cuenta_y_sin_datos_personales(anonimo):
    from backend.tests.conftest import JPEG_B64
    nuevo = enviar(anonimo, participante_id=PREFIJO + "publico", descripcion="frente a mi casa, la de rejas azules", fotos_base64=[JPEG_B64])
    enviar(anonimo, participante_id=PREFIJO + "publico2", lat=-3.99311)       # lo confirma otra persona
    caja = "-79.3,-4.1,-79.1,-3.9"
    r = anonimo.get("/api/v1/publico/mapa", params={"bbox": caja, "zoom": 15, "dias": 90})
    assert r.status_code == 200
    punto = next(p for p in r.json()["puntos"] if p["id"] == nuevo)
    assert set(punto) == {"id", "categoria", "estado_atencion", "lat", "lon", "fecha", "personas", "dias_para_resolver"}
    assert punto["personas"] == 2 and len(r.json()["puntos"]) == 1      # un punto por problema
    paso = 50 / 111320.0
    assert abs(punto["lat"] - round(punto["lat"] / paso) * paso) * 111320 < 1   # redondeada a la cuadricula (menos de 1 m)
    resumen = anonimo.get("/api/v1/publico/resumen", params={"dias": 90}).json()
    assert resumen["problemas"] == 1 and resumen["por_categoria"][0]["total"] == 1
    assert anonimo.get("/api/v1/publico/mapa", params={"bbox": caja, "dias": 7}).status_code == 422
    assert anonimo.get("/api/v1/publico/mapa", params={"bbox": "1,2,3", "dias": 90}).status_code == 422
    assert "rejas" not in r.text and "publico" not in r.text
