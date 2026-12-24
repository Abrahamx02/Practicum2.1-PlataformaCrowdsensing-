"""Entrar, salir, quien soy y cambiar la contrasena (cuentas del equipo)"""
from fastapi import APIRouter, Depends, HTTPException, Request, Response

from backend import cuentas, repositorio
from backend.base import conexion
from backend.config import CUENTAS
from backend.esquemas import CambioDeClave, Ingreso
from backend.permisos import permisos_de, usuario_actual
from backend.seguridad import es_https, huella, ip_del_cliente, limite_logins

router = APIRouter(prefix="/auth", tags=["Cuentas"])
MENSAJE_FALLO = "Usuario o contraseña incorrectos. Después de varios intentos hay que esperar unos minutos."


def _poner_cookie(respuesta: Response, request: Request, token, vence):
    """HttpOnly: ningun script de la pagina puede leerla (si hubiera un XSS, no se roba la sesion).
    SameSite=Strict: el navegador no la manda desde otros sitios. Secure: solo por HTTPS (en tu computador, http://127.0.0.1 tambien).
    """
    respuesta.set_cookie(cuentas.COOKIE, token, expires=vence, path="/api/v1", httponly=True, samesite="strict", secure=es_https(request))


def _perfil(fila):
    return {"usuario": fila["usuario"], "nombre": fila["nombre"], "rol": fila["rol"], "nombre_rol": cuentas.NOMBRE_ROL[fila["rol"]], "area": fila["area"],
            "debe_cambiar_clave": fila["debe_cambiar_clave"], "permisos": permisos_de(fila["rol"]),
            "inactividad_minutos": CUENTAS["inactividad_minutos"], "clave_minima": CUENTAS["clave_minima"]}


@router.post("/ingresar")
def ingresar(datos: Ingreso, request: Request, respuesta: Response):
    ip = ip_del_cliente(request)
    if not limite_logins.permitir(ip):
        raise HTTPException(status_code=429, detail="Demasiados intentos seguidos. Espera un minuto.")
    with conexion() as con:
        # recuperacion del administrador pedida desde la base de datos: se aplica aqui, sin reiniciar el servidor
        if con.execute("SELECT 1 FROM recuperaciones_admin WHERE aplicada_en IS NULL LIMIT 1").fetchone():
            cuentas.aplicar_recuperaciones(con)
        token, vence, fila = cuentas.iniciar_sesion(con, datos.usuario.strip(), datos.clave, ip)
        if token is None:
            repositorio.registrar_evento(con, "-", "ingreso_fallido", "usuario " + huella(datos.usuario.strip().lower()), huella(ip))
        else:
            repositorio.registrar_evento(con, fila["rol"], "ingreso", "", huella(ip), fila["id"])
    if token is None:
        raise HTTPException(status_code=401, detail=MENSAJE_FALLO)
    _poner_cookie(respuesta, request, token, vence)
    return _perfil(fila)


@router.post("/salir")
def salir(request: Request, respuesta: Response, usuario=Depends(usuario_actual)):
    with conexion() as con:
        cuentas.cerrar_sesion(con, usuario["jti"])
    respuesta.delete_cookie(cuentas.COOKIE, path="/api/v1", httponly=True, samesite="strict", secure=es_https(request))
    return {"cerrada": True}


@router.get("/yo")
def yo(usuario=Depends(usuario_actual)):
    return _perfil(usuario)


@router.get("/estado")
def estado_de_sesion(request: Request):
    """Para abrir el panel: dice si hay una sesion viva sin responder 401 (asi la consola del navegador queda limpia
    cuando todavia no se ha entrado). Usa la misma comprobacion que el resto del panel."""
    try:
        usuario = usuario_actual(request, request.headers.get("authorization"), request.headers.get("x-mcs"))
    except HTTPException as e:
        if e.status_code == 429:
            raise
        return {"sesion": False}
    return {"sesion": True, **_perfil(usuario)}


@router.post("/clave")
def cambiar_clave(datos: CambioDeClave, request: Request, respuesta: Response, usuario=Depends(usuario_actual)):
    ip = ip_del_cliente(request)
    if not limite_logins.permitir(ip):
        raise HTTPException(status_code=429, detail="Demasiados intentos seguidos. Espera un minuto.")
    problema = cuentas.problema_de_clave(datos.nueva, usuario["usuario"])
    if not problema and datos.nueva == datos.actual:
        problema = "La contraseña nueva debe ser distinta de la actual."
    if problema:
        raise HTTPException(status_code=422, detail=problema)
    with conexion() as con:
        guardada = con.execute("SELECT clave_hash FROM usuarios WHERE id = %s", (usuario["id"],)).fetchone()[0]
        if not cuentas.verificar_clave(datos.actual, guardada):
            raise HTTPException(status_code=400, detail="La contraseña actual no es correcta")
        cuentas.cambiar_clave(con, usuario["id"], datos.nueva)          # cierra TODAS sus sesiones (tambien en otros equipos)
        repositorio.registrar_evento(con, usuario["rol"], "cambio_de_clave", "", huella(ip), usuario["id"])
        fila = con.execute("SELECT id, rol, clave_version FROM usuarios WHERE id = %s", (usuario["id"],)).fetchone()
        token, vence = cuentas.crear_token(con, {"id": fila[0], "rol": fila[1], "clave_version": fila[2]}, ip)
    _poner_cookie(respuesta, request, token, vence)                    # esta sesion sigue abierta con la clave nueva
    return {"cambiada": True}
