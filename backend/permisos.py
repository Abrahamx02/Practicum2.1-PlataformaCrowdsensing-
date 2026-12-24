"""Que puede hacer cada rol. Cada ruta del equipo pide un permiso, no un rol: asi cambiar lo que hace un rol es tocar solo esta tabla.

  visualizador  -> los datos: resumen, mapa, calidad, participacion y exportaciones. Revisa a mano los datos dudosos (6.8) y
                   ajusta los umbrales, si el administrador lo permite. No cambia el estado de atencion de ningun problema.
  operador      -> los problemas: bandeja, mapa e informe; cambia su estado y prioridad y quita fotos con caras o placas. No ve
                   puntajes ni umbrales: al atender un problema confirma que es real, y con eso basta (6.8).
  cuadrilla     -> sus lugares (6.9): ve solo lo que tiene asignado, como llegar, y marca si termino o si no se pudo. No ve la
                   Bandeja, ni otros lugares, ni nada de quien reporto.
  administrador -> plataforma: cuentas, zonas, participantes, sistema, seguridad, auditoria, datos antiguos y respaldos.
                   A proposito no tiene tablero ni mapa de datos (separacion de funciones). El respaldo si trae todo: por eso
                   pide la clave otra vez y queda en la auditoria (rutas_admin.respaldo).
  participante  -> la app: no tiene cuenta; se identifica con la llave secreta de su celular (ver rutas_publicas.py)
"""
from typing import Optional

from fastapi import Depends, Header, HTTPException, Request

from backend import cuentas
from backend.base import conexion
from backend.config import CONFIG
from backend.seguridad import ip_del_cliente, limite_fallos

PERMISOS = {
    "visualizador": {"ver_datos", "ver_fotos", "exportar", "ajustar_calidad", "decidir_calidad", "pedir_primero"},
    "operador": {"ver_incidencias", "gestionar_incidencias", "asignar_cuadrillas", "decidir_calidad", "ver_fotos", "moderar_fotos"},
    "cuadrilla": {"ver_mi_ruta"},
    "administrador": {"gestionar_usuarios", "gestionar_zonas", "gestionar_participantes", "gestionar_sistema", "ver_auditoria",
                      "importar", "recalcular_calidad", "gestionar_retencion", "respaldo"},
}
# permisos que el administrador enciende o apaga desde Sistema -> Ajustes. La tabla de arriba es el maximo: desde un ajuste
# nadie gana un permiso que no este ahi. El del operador sobre la calidad viene apagado.
APAGABLES = {("visualizador", "ajustar_calidad"): "visualizador_ajusta_calidad", ("visualizador", "exportar"): "visualizador_exporta",
             ("visualizador", "ver_fotos"): "visualizador_ve_fotos", ("visualizador", "decidir_calidad"): "visualizador_decide_calidad",
             ("operador", "decidir_calidad"): "operador_decide_calidad"}
METODOS_SEGUROS = ("GET", "HEAD", "OPTIONS")


def _vigentes(rol):
    vigentes = {p for p in PERMISOS.get(rol, set()) if CONFIG["equipo"].get(APAGABLES.get((rol, p)), True)}
    if not CONFIG["cuadrillas"]["pedidos_primero"]:           # 0 pedidos = el visualizador no puede poner nada primero
        vigentes.discard("pedir_primero")
    if not CONFIG["cuadrillas"]["activo"]:                    # apagadas: la Bandeja funciona sin ellas
        vigentes.discard("asignar_cuadrillas")
    return vigentes


def permisos_de(rol):
    return sorted(_vigentes(rol))


def _token(request: Request, authorization: Optional[str]):
    if authorization and authorization.lower().startswith("bearer "):
        return authorization[7:].strip(), False
    return request.cookies.get(cuentas.COOKIE, ""), True


def usuario_actual(request: Request, authorization: Optional[str] = Header(default=None),
                   x_mcs: Optional[str] = Header(default=None)):
    """Persona del equipo con sesion valida. Rechaza sesiones vencidas, cerradas o de cuentas desactivadas."""
    ip = ip_del_cliente(request)
    if not limite_fallos.hay_cupo(ip):
        raise HTTPException(status_code=429, detail="Demasiados intentos fallidos. Espera un minuto.")
    token, por_cookie = _token(request, authorization)
    # proteccion contra pedidos falsificados desde otro sitio (CSRF): ademas de SameSite=Strict, los cambios que llegan
    # con la cookie deben traer la cabecera X-MCS, que un formulario de otra pagina no puede poner
    if token and por_cookie and request.method not in METODOS_SEGUROS and x_mcs != "1":
        raise HTTPException(status_code=403, detail="Falta la cabecera de seguridad X-MCS")
    with conexion() as con:
        fila = cuentas.usuario_de_token(con, token)
    if fila is None:
        if token:
            limite_fallos.anotar(ip)
        raise HTTPException(status_code=401, detail="Tu sesión no es válida o venció. Entra de nuevo.")
    request.state.rol = fila["rol"]
    request.state.usuario = fila["usuario"]
    return fila


def requiere(*necesarios):
    """Dependencia: la persona debe tener al menos uno de los permisos indicados y haber cambiado su clave temporal."""
    def revisar(request: Request, usuario=Depends(usuario_actual)):
        if usuario["debe_cambiar_clave"]:
            raise HTTPException(status_code=403, detail="Primero cambia tu contraseña temporal")
        if not any(p in _vigentes(usuario["rol"]) for p in necesarios):
            if any((usuario["rol"], p) in APAGABLES or p == "pedir_primero" and p in PERMISOS.get(usuario["rol"], ()) for p in necesarios):
                raise HTTPException(status_code=403, detail="El administrador desactivó esta opción para tu rol")
            raise HTTPException(status_code=403, detail="Tu rol no tiene permiso para esto")
        return usuario
    return revisar


def tiene(usuario, permiso):
    return permiso in _vigentes(usuario["rol"])
