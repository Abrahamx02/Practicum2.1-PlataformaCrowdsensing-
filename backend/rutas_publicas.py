# Rutas de la app del participante (PWA y apps Android/iOS). El participante no tiene cuenta ni contrasena: se identifica con
# un codigo al azar y una llave secreta que vive en su celular (el servidor guarda solo la huella de la llave).
# Asi se cumple la minimizacion de datos (LOPDP): nada de correo, telefono ni nombre.
from typing import Optional

from fastapi import APIRouter, Header, HTTPException, Path, Query, Request, Response

from backend import almacen, repositorio
from backend.base import conexion
from backend.config import CONFIG, IDS_CATEGORIAS
from backend.esquemas import PATRON_CODIGO, PATRON_TOKEN, Encuesta, ReporteNuevo
from backend.fotos import revisar_foto
from backend.seguridad import huella, ip_del_cliente, limite_consultas, limite_reportes

router = APIRouter()


def _exigir_dueno(con, participante_id, token, registrar=False):
    if not repositorio.comprobar_token(con, participante_id, token, registrar=registrar):
        raise HTTPException(status_code=403, detail="No pudimos comprobar que este código es tuyo en este celular")


@router.get("/salud", tags=["Estado"])
def salud(respuesta: Response, base: bool = False):
    # a proposito dice poco. Sin parametros solo confirma que el servidor esta vivo: asi el chequeo de Render (cada pocos
    # segundos) no mantiene despierta una base "serverless". Con ?base=1 tambien prueba la conexion a la base.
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


@router.get("/configuracion", tags=["Estado"])
def configuracion():
    # el formulario lee de aqui las categorias, la zona, los limites y la version del consentimiento (una sola fuente de verdad).
    # Solo lo que el formulario necesita: ni metas del piloto, ni reglas de calidad, ni ninguna clave.
    return {"version": CONFIG["version_api"], "categorias": CONFIG["categorias"], "zona": CONFIG["zona"], "captura": CONFIG["captura"],
            "consentimiento": CONFIG["consentimiento"], "estados_atencion": CONFIG["incidencias"]["estados"]}


@router.post("/reportes", status_code=201, tags=["Participante"])
def crear_reporte(datos: ReporteNuevo, request: Request, respuesta: Response):
    if not limite_reportes.permitir(ip_del_cliente(request)):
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
        _exigir_dueno(con, datos.participante_id, datos.token_participante, registrar=True)
        nuevo_id, creado = repositorio.guardar_reporte(con, datos, [f for f in fotos if f])
    if not creado:
        respuesta.status_code = 200
    return {"id": nuevo_id, "estado": "creado" if creado else "ya_recibido"}


@router.get("/reportes/similares", tags=["Participante"])
def reportes_similares(request: Request, lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180),
                       categoria: Optional[str] = None):
    # antes de enviar: avisa si ya hay un reporte parecido muy cerca y muy reciente (evita duplicados). Solo devuelve cuantos.
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    if categoria is not None and categoria not in IDS_CATEGORIAS:
        raise HTTPException(status_code=422, detail="Categoría no permitida")
    with conexion() as con:
        cercanos = repositorio.buscar_cercanos(con, lat, lon, CONFIG["calidad"]["distancia_duplicado_m"], categoria,
                                               CONFIG["calidad"]["minutos_duplicado"])
    return {"similares": len(cercanos), "mas_cercano_m": round(cercanos[0]["distancia_m"]) if cercanos else None}


# ---------- lo que el participante puede hacer con lo suyo ----------
CONSEJOS = {
    "duplicado": "Ya había un reporte parecido muy cerca.",
    "fuera de la zona": "Quedó fuera de la zona del estudio.",
    "baja precisión": "El GPS no fue muy preciso. La próxima vez sal a un lugar abierto y espera unos segundos.",
    "fecha incoherente": "La hora de tu celular no coincidió con la del servidor. Activa la hora automática.",
    "sin descripción ni foto": "Una descripción o una foto ayuda a entender mejor el problema.",
    "ubicación puesta a mano": "Pusiste el punto tú mismo en el mapa; el equipo lo va a revisar.",
}
ESTADOS_SIMPLES = {"aceptar": "aceptado", "revisar": "en_revision", "descartar": "descartado"}


@router.get("/mis-reportes", tags=["Participante"])
def mis_reportes(request: Request, participante_id: str = Query(pattern=PATRON_CODIGO),
                 x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    # el participante ve como le fue a cada reporte y si el municipio ya lo atendio. Los avisos antifraude no se explican.
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, participante_id, x_token_participante)
        filas = repositorio.mis_reportes(con, participante_id)
    salida = []
    for f in filas:
        motivos = [m for m in f["motivo_calidad"].split(", ") if m]
        consejos = [CONSEJOS[m] for m in motivos if m in CONSEJOS]
        if any(m not in CONSEJOS for m in motivos):
            consejos.append("El equipo lo va a revisar.")
        salida.append({"id": f["id"], "categoria": f["categoria"], "recibido_en": f["recibido_en"], "fotos": f["num_fotos"],
                       "estado": ESTADOS_SIMPLES.get(f["estado_calidad"], "recibido"), "atencion": f["estado_atencion"],
                       "consejos": consejos})
    return salida


@router.delete("/mis-datos/{participante_id}", tags=["Participante"])
def retirarme(request: Request, participante_id: str = Path(pattern=PATRON_CODIGO),
              x_token_participante: Optional[str] = Header(default=None, pattern=PATRON_TOKEN)):
    # derecho a retirarse: quien tiene la llave de su celular borra sus reportes, fotos y encuesta sin pedirselo a nadie
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas seguidas. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, participante_id, x_token_participante)
        borrados, claves = repositorio.retirar_participante(con, participante_id)
        # de un participante no se guarda su direccion IP: en la auditoria queda solo una huella
        repositorio.registrar_evento(con, "participante", "retiro_voluntario", "código " + huella(participante_id) + ": " +
                                     str(borrados) + " reportes", huella(ip_del_cliente(request)))
    almacen.borrar_objetos(claves)
    return {"reportes_borrados": borrados}


@router.post("/encuesta", status_code=201, tags=["Participante"])
def enviar_encuesta(datos: Encuesta, request: Request):
    if not limite_consultas.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiados envíos seguidos. Espera un minuto.")
    with conexion() as con:
        _exigir_dueno(con, datos.participante_id, datos.token_participante, registrar=True)
        return {"id": repositorio.guardar_encuesta(con, datos)}
