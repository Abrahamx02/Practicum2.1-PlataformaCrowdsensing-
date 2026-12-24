"""Rutas de la app del participante (PWA y apps Android/iOS). El participante no tiene cuenta ni contrasena: se identifica con
un codigo al azar y una llave secreta que vive en su celular (el servidor guarda solo la huella de la llave).
Asi se cumple la minimizacion de datos (LOPDP): nada de correo, telefono ni nombre.
"""
import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Path, Query, Request, Response

from backend import almacen, app_movil, area, atencion, cache, clima, direcciones, mapa, repositorio
from backend.base import conexion
from backend.config import CONFIG, IDS_CATEGORIAS
from backend.esquemas import PATRON_CODIGO, PATRON_TOKEN, Encuesta, Opinion, ReporteNuevo
from backend.fotos import revisar_foto
from backend.seguridad import es_https, huella, ip_del_cliente, limite_altas, limite_consultas, limite_por_codigo, limite_reportes, red_del_cliente

router = APIRouter()

# "Sesion" del participante en el navegador. El codigo y la llave viven en el celular (localStorage), pero Safari borra
# ese almacenamiento si la persona no abre el sitio en 7 dias, y cualquiera puede limpiarlo sin querer. Por eso el servidor
# tambien deja una cookie propia (HttpOnly: ningun script la lee) que solo viaja a /api/v1/participante y dura 400 dias.
# Si el celular perdio su codigo, la app la usa para recuperarlo sola. No se usa IP, IMEI ni nada del aparato.
COOKIE_PARTICIPANTE = "mcs_participante"
RUTA_COOKIE = "/api/v1/participante"
DURACION_COOKIE_S = 400 * 24 * 3600
_VALOR_COOKIE = re.compile(r"^(" + PATRON_CODIGO.strip("^$") + r")\.(" + PATRON_TOKEN.strip("^$") + r")$")


def _recordar_participante(request, respuesta, participante_id, token):
    respuesta.set_cookie(COOKIE_PARTICIPANTE, participante_id + "." + token, max_age=DURACION_COOKIE_S, path=RUTA_COOKIE,
                         httponly=True, secure=es_https(request), samesite="strict")


def _exigir_dueno(con, participante_id, token, registrar=False):
    if not repositorio.comprobar_token(con, participante_id, token, registrar=registrar):
        raise HTTPException(status_code=403, detail="No pudimos comprobar que este código es tuyo en este celular")


@router.get("/salud", tags=["Estado"])
def salud(respuesta: Response, base: bool = False):
    """Estado del servidor (a proposito dice poco). Sin parametros solo confirma que el servidor esta vivo: asi el chequeo de Render (cada pocos
    segundos) no mantiene despierta una base "serverless". Con ?base=1 tambien prueba la conexion a la base.
    """
    estado = {"estado": "ok"}
    if base:
        try:
            with conexion() as con:
                con.execute("SELECT 1")
            estado["base_de_datos"] = "ok"
        except Exception:
            respuesta.status_code = 503
            estado["estado"] = "degradado"
            estado["base_de_datos"] = "sin conexión"
    return estado


@router.get("/clima", tags=["Estado"])
def clima_de_loja():
    """Como esta el cielo de Loja (nubes, lluvia, temperatura) para dibujar la entrada del panel. Vacio si esta apagado o no se sabe."""
    return clima.ahora()


@router.get("/app/version", tags=["App instalada"])
def version_de_la_app():
    """Que version tiene este servidor y de donde baja la app instalada sus archivos nuevos (con su huella para comprobarlos)."""
    return app_movil.version()


@router.get("/app/paquete/{huella}.zip", tags=["App instalada"])
def paquete_de_la_app(huella: str = Path(pattern="^[0-9a-f]{64}$")):
    """Los archivos de la app del ciudadano, los mismos que publica la web. Solo existe el de la version actual."""
    datos, actual = app_movil.paquete()
    if not datos or huella != actual:
        raise HTTPException(status_code=404, detail="Ese paquete ya no está: hay una versión más nueva")
    return Response(content=datos, media_type="application/zip")


@router.get("/configuracion", tags=["Estado"])
def configuracion():
    """El formulario lee de aqui las categorias, la zona, los limites y la version del consentimiento (una sola fuente de verdad).
    Solo lo que el formulario necesita: ni metas, ni reglas de calidad, ni ninguna clave.
    """
    tipos = CONFIG["tipos"]
    return {"version": CONFIG["version_api"], "zona": CONFIG["zona"], "area": area.para_la_app(),
            # todas (hacen falta los nombres de los reportes viejos); "activo" dice si se ofrece para reportar
            "categorias": [{**c, **tipos[c["id"]]} for c in CONFIG["categorias"]], "municipio": CONFIG["municipio"], "captura": CONFIG["captura"],
            "consentimiento": {**{k: CONFIG["consentimiento"][k] for k in ("version", "responsable", "servidores")}, "contacto": CONFIG["municipio"]["contacto"],
                               "meses": CONFIG["retencion"]["fotos_meses"], "huella_dias": CONFIG["confianza"]["red_dias"]}, "estados_atencion": CONFIG["incidencias"]["estados"],
            "gravedad": CONFIG["gravedad"], "foto_obligatoria": CONFIG["confianza"]["foto_tipos"] if CONFIG["confianza"]["foto_obligatoria"] else [],
            "mapa_publico": {k: CONFIG["mapa_publico"][k] for k in ("activo", "dias", "dias_opciones", "redondeo_m")},
            # que mapa de fondo usa la pagina (solo el nombre: las llaves nunca salen del servidor)
            "mapa_fondo": mapa.fuente_principal()}


@router.post("/reportes", status_code=201, tags=["Participante"])
def crear_reporte(datos: ReporteNuevo, request: Request, respuesta: Response, tareas: BackgroundTasks):
    """Dos limites: por IP (amplio, porque muchas personas pueden compartir una) y por codigo de participante."""
    if not limite_reportes.permitir(ip_del_cliente(request)) or not limite_por_codigo.permitir(datos.participante_id):
        raise HTTPException(status_code=429, detail="Enviaste muchos reportes en poco tiempo. Espera un minuto.")
    if datos.consentimiento is not True:
        raise HTTPException(status_code=400, detail="Se necesita el consentimiento para guardar el reporte")
    if not datos.token_participante:
        raise HTTPException(status_code=400, detail="Falta la llave del celular. Actualiza la app y vuelve a intentar.")
    fotos = []
    for numero, texto in enumerate(datos.fotos_base64, start=1):
        try:
            fotos.append(revisar_foto(texto))
        except HTTPException as error:
            raise HTTPException(status_code=error.status_code, detail="Foto " + str(numero) + ": " + str(error.detail))
    with conexion() as con:
        # un celular que nunca ha reportado: hay un tope por conexion y por hora. Al que le toca, su app lo guarda y lo reintenta sola
        if repositorio.es_nuevo(con, datos.participante_id) and not limite_altas.permitir(ip_del_cliente(request)):
            raise HTTPException(status_code=429, detail="Hay muchos celulares nuevos en esta conexión. Tu reporte queda guardado y se envía más tarde.")
        _exigir_dueno(con, datos.participante_id, datos.token_participante, registrar=True)
        nuevo_id, creado = repositorio.guardar_reporte(con, datos, [f for f in fotos if f], red=red_del_cliente(request))
        como = repositorio.como_quedo(con, nuevo_id)
        zona_id = con.execute("SELECT zona_id FROM reportes WHERE id = %s", (nuevo_id,)).fetchone()[0]
        como["tarda"] = atencion.tiempo_habitual(con, datos.categoria, zona_id) if como["resultado"] in ("nuevo", "apoyo") else None
    _recordar_participante(request, respuesta, datos.participante_id, datos.token_participante)
    if not creado:
        respuesta.status_code = 200
    else:
        tareas.add_task(direcciones.completar_reporte, nuevo_id)   # la calle se busca despues de responder: no demora el envio
    return {"id": nuevo_id, "estado": "creado" if creado else "ya_recibido", **como}


@router.get("/direccion", tags=["Participante"])
def direccion_aproximada(request: Request, lat: float = Query(ge=-90, le=90, allow_inf_nan=False),
                         lon: float = Query(ge=-180, le=180, allow_inf_nan=False)):
    """La esquina y la parroquia de un punto de Loja, para que la persona compruebe el lugar antes de enviar. Solo dentro del area
    del mapa; si Nominatim esta ocupado o no responde, la direccion va en null (la parroquia sale de la base) y se puede seguir."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    if not mapa.area_permitida(lon, lat, lon, lat):
        return {"direccion": None, "parroquia": None}
    with conexion() as con:
        zona = con.execute("SELECT nombre FROM zonas WHERE id = mcs_zona_de(ST_SetSRID(ST_MakePoint(%s, %s), 4326))", (lon, lat)).fetchone()
    texto = direcciones.buscar(lat, lon, consultar=not direcciones.ocupado())
    return {"direccion": texto or None, "parroquia": zona[0] if zona else None}


@router.get("/reportes/similares", tags=["Participante"])
def reportes_similares(request: Request, lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180),
                       categoria: str = Query(max_length=40), participante_id: Optional[str] = Query(default=None, pattern=PATRON_CODIGO),
                       x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    """Antes de enviar: avisa si ese problema ya esta reportado y sigue abierto. El reporte se puede enviar igual: se suma
    como confirmacion y ayuda a priorizarlo. Solo devuelve cuantos hay, a que distancia y cuantas confirmaciones.
    Si la persona se identifica con la llave de su celular, tambien dice si ese problema ya lo reporto ella misma ("propio").
    """
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    if categoria not in IDS_CATEGORIAS:
        raise HTTPException(status_code=422, detail="Categoría no permitida")
    with conexion() as con:
        cercanos = repositorio.problemas_abiertos_cerca(con, lat, lon, categoria)
        zona = repositorio.reportes_en_zona(con, lat, lon)
        propio = None
        if participante_id and x_token_participante and repositorio.comprobar_token(con, participante_id, x_token_participante):
            propio = repositorio.ya_lo_reporto(con, participante_id, lat, lon, categoria)
    return {"similares": len(cercanos), "mas_cercano_m": round(cercanos[0]["distancia_m"]) if cercanos else None,
            "confirmaciones": cercanos[0]["confirmaciones"] if cercanos else 0,
            "numero": cercanos[0]["id"] if cercanos else None,
            "propio": {"id": propio["id"], "fecha": propio["fecha_dispositivo"]} if propio else None,
            "zona": {"concurrida": zona["concurrida"], "personas": zona["personas"], "radio_m": zona["radio_m"], "minutos": zona["minutos"]}}


# ---------- mapa publico de transparencia ----------
def _parametros_publicos(request, dias, categoria):
    if not CONFIG["mapa_publico"]["activo"]:
        raise HTTPException(status_code=404, detail="El mapa público está apagado")
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    if dias != 0 and dias not in CONFIG["mapa_publico"]["dias_opciones"]:         # 0 = todo el tiempo
        raise HTTPException(status_code=422, detail="Periodo no permitido")
    if categoria is not None and categoria not in IDS_CATEGORIAS:
        raise HTTPException(status_code=422, detail="Categoría no permitida")


@router.get("/publico/resumen", tags=["Transparencia"])
def resumen_publico(request: Request, respuesta: Response, dias: int = Query(default=90), categoria: Optional[str] = Query(default=None, max_length=40)):
    """Cifras de transparencia: cuantos problemas se reportaron, cuantos se atienden y se resuelven y en cuanto tiempo."""
    _parametros_publicos(request, dias, categoria)
    clave = "publico:resumen:" + str(dias) + ":" + str(categoria)
    datos = cache.leer(clave)
    if datos is None:
        with conexion() as con:
            datos = repositorio.resumen_publico(con, dias, categoria)
        cache.guardar(clave, datos, 120)
    respuesta.headers["Cache-Control"] = "public, max-age=60"
    return datos


@router.get("/publico/mapa", tags=["Transparencia"])
def mapa_publico(request: Request, respuesta: Response, bbox: str = Query(max_length=120), zoom: int = Query(default=14, ge=1, le=22),
                 dias: int = Query(default=90), categoria: Optional[str] = Query(default=None, max_length=40)):
    """Puntos (o grupos, si son muchos) de los problemas aceptados en el area visible. Ubicacion redondeada y solo la fecha."""
    _parametros_publicos(request, dias, categoria)
    try:
        caja = [float(x) for x in bbox.split(",")]
        assert len(caja) == 4 and -180 <= caja[0] <= caja[2] <= 180 and -90 <= caja[1] <= caja[3] <= 90
    except (ValueError, AssertionError):
        raise HTTPException(status_code=422, detail="Área del mapa no válida")
    with conexion() as con:
        datos = repositorio.mapa_publico(con, caja, zoom, dias, categoria)
    respuesta.headers["Cache-Control"] = "public, max-age=60"
    return datos


# ---------- lo que el participante puede hacer con lo suyo ----------
CONSEJOS = {
    "duplicado": "Ya habías enviado este mismo reporte hace unos minutos; contamos solo uno.",
    "confirma otro reporte": "Otra persona ya lo había reportado: tu reporte lo confirma y ayuda a que se atienda antes.",
    "repite un reporte propio": "Ya lo habías reportado antes; se suma a tu primer reporte.",
    "fuera de la zona": "El punto está fuera de las parroquias urbanas de Loja, y el Municipio no puede atenderlo desde aquí.",
    "baja precisión": "El GPS no fue muy preciso. La próxima vez sal a un lugar abierto y espera unos segundos.",
    "fecha incoherente": "La hora de tu celular no coincidió con la del servidor. Activa la hora automática.",
    "sin descripción ni foto": "Una descripción o una foto ayuda a entender mejor el problema.",
    "confirmado por vecinos": "Varias personas confirmaron este problema.",
    "falta la foto": "Para este tipo de problema hace falta una foto; el equipo lo va a revisar.",
    "ubicación puesta a mano": "Pusiste el punto tú mismo en el mapa; el equipo lo va a revisar.",
}
ESTADOS_SIMPLES = {"aceptar": "aceptado", "revisar": "en_revision", "descartar": "descartado"}


@router.get("/participante/recuperar", tags=["Participante"])
def recuperar_participante(request: Request, respuesta: Response):
    """Devuelve el codigo y la llave guardados en la cookie, solo si el servidor todavia los reconoce."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    respuesta.headers["Cache-Control"] = "no-store"
    valor = _VALOR_COOKIE.match(request.cookies.get(COOKIE_PARTICIPANTE, ""))
    if valor:
        with conexion() as con:
            if repositorio.comprobar_token(con, valor.group(1), valor.group(2)):
                _recordar_participante(request, respuesta, valor.group(1), valor.group(2))
                return {"participante_id": valor.group(1), "token_participante": valor.group(2)}
    # sin codigo guardado no es un error: es lo normal la primera vez (204 = no hay nada que devolver)
    sin_nada = Response(status_code=204, headers={"Cache-Control": "no-store"})
    sin_nada.delete_cookie(COOKIE_PARTICIPANTE, path=RUTA_COOKIE)
    return sin_nada


@router.get("/mis-reportes", tags=["Participante"])
def mis_reportes(request: Request, respuesta: Response, participante_id: str = Query(pattern=PATRON_CODIGO),
                 x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    """El participante ve como le fue a cada reporte y si el municipio ya lo atendio. Los avisos antifraude no se explican."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, participante_id, x_token_participante)
        filas = repositorio.mis_reportes(con, participante_id)
        tardan = {(f["categoria"], f["zona_id"]): atencion.tiempo_habitual(con, f["categoria"], f["zona_id"])
                  for f in filas if f["estado_atencion"] in ("nuevo", "en_atencion")}
    _recordar_participante(request, respuesta, participante_id, x_token_participante)
    limite_para_opinar = datetime.now(timezone.utc) - timedelta(days=CONFIG["gente"]["reabrir_dias"])
    salida = []
    for f in filas:
        motivos = [m for m in f["motivo_calidad"].split(", ") if m]
        consejos = [CONSEJOS[m] for m in motivos if m in CONSEJOS]
        if any(m not in CONSEJOS for m in motivos):
            consejos.append("El equipo lo va a revisar.")
        repetido = "duplicado" in motivos or "repite un reporte propio" in motivos
        salida.append({"id": f["id"], "categoria": f["categoria"], "recibido_en": f["recibido_en"], "fotos": f["num_fotos"],
                       "estado": ESTADOS_SIMPLES.get(f["estado_calidad"], "recibido"), "atencion": f["estado_atencion"],
                       "consejos": consejos, "descripcion": f["descripcion"], "referencia": f["referencia"], "direccion": f["direccion"] or None, "fecha": f["fecha_dispositivo"],
                       "atencion_actualizada_en": f["atencion_actualizada_en"], "lat": f["lat"], "lon": f["lon"],
                       "precision_m": f["precision_m"], "ajustada": f["ubicacion_ajustada"], "fotos_ids": f["fotos_ids"],
                       "otras_personas": f["otras_personas"], "confirma": f["principal_id"] is not None,
                       "problema": f["principal_id"], "problema_propio": bool(f["principal_propio"]), "repetido": repetido,
                       "fuera_de_area": "fuera de la zona" in motivos,
                       "foto_solucion": f["foto_solucion"], "en_camino_desde": f["en_camino_desde"] if f["estado_atencion"] != "nuevo" else None,
                       "reabierto": f["reabierto"], "quedo_bien": f["quedo_bien"], "tarda": tardan.get((f["categoria"], f["zona_id"])),
                       "puede_opinar": f["estado_atencion"] == "resuelto" and f["quedo_bien"] is None and not repetido
                       and (f["atencion_actualizada_en"] or f["recibido_en"]) > limite_para_opinar})
    return salida


@router.post("/mis-reportes/{reporte_id}/opinion", tags=["Participante"])
def opinar(request: Request, cuerpo: Opinion, reporte_id: int = Path(ge=1, le=2147483647),
           x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    """«¿Quedó bien?»: lo responde quien lo reportó cuando el Municipio dice que ya está. Si varias personas dicen que sigue igual,
    el problema se vuelve a abrir."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, cuerpo.participante_id, x_token_participante)
        hecho = atencion.opinar(con, reporte_id, cuerpo.participante_id, cuerpo.quedo_bien)
    if hecho is None:
        raise HTTPException(status_code=404, detail="No existe ese reporte")
    if hecho["reabierto"]:
        cache.olvidar("estadisticas")
    return hecho


@router.get("/mis-reportes/fotos/{foto_id}", tags=["Participante"])
def mi_foto(request: Request, foto_id: int = Path(ge=1, le=2147483647), participante_id: str = Query(pattern=PATRON_CODIGO),
            x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    """La persona ve las fotos de sus propios reportes (con la llave de su celular); las de otros, nunca."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, participante_id, x_token_participante)
        fila = repositorio.foto_de_participante(con, foto_id, participante_id)
    if fila is None:
        raise HTTPException(status_code=404, detail="No existe esa foto")
    return Response(content=almacen.leer(fila[0], fila[1]), media_type="image/jpeg", headers={
        "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox"})


@router.get("/mis-reportes/{reporte_id}/foto-solucion", tags=["Participante"])
def foto_de_la_solucion(request: Request, reporte_id: int = Path(ge=1, le=2147483647), participante_id: str = Query(pattern=PATRON_CODIGO),
                        x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    """La foto que dejo el municipio al resolver el problema, solo para quien lo reporto."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, participante_id, x_token_participante)
        # lo que sube la cuadrilla se ve recien cuando el problema queda resuelto
        es_suyo = con.execute("SELECT 1 FROM reportes WHERE id = %s AND participante_id = %s AND estado_atencion = 'resuelto'", (reporte_id, participante_id)).fetchone()
        fila = repositorio.foto_de_solucion(con, reporte_id) if es_suyo else None
    if fila is None:
        raise HTTPException(status_code=404, detail="No hay foto de la solución")
    return Response(content=almacen.leer(fila[0], fila[1]), media_type="image/jpeg", headers={
        "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox"})


@router.delete("/mis-datos/{participante_id}", tags=["Participante"])
def retirarme(request: Request, respuesta: Response, participante_id: str = Path(pattern=PATRON_CODIGO),
              x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    """Derecho a retirarse: quien tiene la llave de su celular borra sus reportes, fotos y encuesta sin pedirselo a nadie."""
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, participante_id, x_token_participante)
        borrados, claves = repositorio.retirar_participante(con, participante_id)
        # de un participante no se guarda su direccion IP: en la auditoria queda solo una huella
        repositorio.registrar_evento(con, "participante", "retiro_voluntario", "código " + huella(participante_id) + ": " +
                                     str(borrados) + " reportes", huella(ip_del_cliente(request)))
    almacen.borrar_objetos(claves)
    respuesta.delete_cookie(COOKIE_PARTICIPANTE, path=RUTA_COOKIE)
    return {"reportes_borrados": borrados}


@router.post("/encuesta", status_code=201, tags=["Participante"])
def enviar_encuesta(datos: Encuesta, request: Request, respuesta: Response):
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiados envíos seguidos. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, datos.participante_id, datos.token_participante, registrar=True)
        nuevo = repositorio.guardar_encuesta(con, datos)
    _recordar_participante(request, respuesta, datos.participante_id, datos.token_participante)
    return {"id": nuevo}
