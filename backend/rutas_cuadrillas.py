"""Quien va a cada lugar. Tres personas usan estas rutas y cada una ve solo lo suyo:
  operador       asigna, mira como va el dia de cada cuadrilla y confirma lo que terminaron.
  cuadrilla      sus lugares, sus fotos y como llegar; marca si termino o si no se pudo. Nada de la Bandeja ni de quien reporto.
  visualizador   pide que un caso vaya primero.
"""
from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response

from backend import almacen, atencion, cache, caminos, mapa, repositorio
from backend.base import conexion
from backend.config import CONFIG
from backend.esquemas import Asignacion, FaltaAlgo, NoSePudo, PedidoPrimero, PedidoRuta, TrabajoTerminado
from backend.fotos import revisar_foto
from backend.permisos import requiere
from backend.seguridad import huella, ip_del_cliente, limite_rutas

router = APIRouter()
ID = Annotated[int, Path(ge=1, le=2147483647)]
OPERADOR = requiere("gestionar_incidencias")
CUADRILLA = requiere("ver_mi_ruta")
NO_ES_TUYO = "Este lugar no está en tu lista"


def _evento(con, request, usuario, accion, detalle):
    repositorio.registrar_evento(con, usuario["rol"], accion, detalle, huella(ip_del_cliente(request)), usuario["id"])


def _encendidas():
    if not CONFIG["cuadrillas"]["activo"]:
        raise HTTPException(status_code=409, detail="El administrador apagó las cuadrillas en Ajustes")


def _dia_valido(para):
    if not atencion.hoy() <= para <= atencion.hoy() + timedelta(days=atencion.DIAS_MAXIMO_PARA):
        raise HTTPException(status_code=422, detail="Elige un día desde hoy hasta dentro de " + str(atencion.DIAS_MAXIMO_PARA) + " días")


# ---------- operador ----------
@router.post("/asignaciones", tags=["Operador municipal"])
def asignar(pedido: Asignacion, request: Request, usuario=Depends(OPERADOR)):
    """Asigna uno o varios problemas a una cuadrilla o a una persona sin cuenta. Lo que otra persona asigno mientras tanto no se
    toca: vuelve en «ya_asignados» para que quien asigna decida."""
    _encendidas()
    _dia_valido(pedido.para)
    with conexion() as con:
        cuadrilla = None
        if pedido.cuadrilla_id:
            cuadrilla = atencion.buscar_cuadrilla(con, pedido.cuadrilla_id)
            if cuadrilla is None:
                raise HTTPException(status_code=409, detail="Esa cuadrilla ya no está activa. Elige otra.")
        hecho = atencion.asignar(con, pedido.reportes, usuario["id"], pedido.para, cuadrilla, pedido.encargado, pedido.indicacion, set(pedido.vistas))
        if hecho["asignados"]:
            _evento(con, request, usuario, "asignar", hecho["encargado"] + ", " + pedido.para.isoformat() + ": reportes " + ", ".join(map(str, hecho["asignados"])))
    cache.olvidar("estadisticas")
    return hecho


@router.post("/incidencias/{reporte_id}/falta-algo", tags=["Operador municipal"])
def falta_algo(reporte_id: ID, cuerpo: FaltaAlgo, request: Request, usuario=Depends(OPERADOR)):
    """La cuadrilla dijo que termino, pero al mirarlo falta algo: el lugar vuelve a su lista con la indicacion."""
    with conexion() as con:
        principal = atencion.devolver_a_la_cuadrilla(con, reporte_id, usuario["id"], cuerpo.nota)
        if principal is None:
            raise HTTPException(status_code=404, detail="No existe ese reporte")
        _evento(con, request, usuario, "falta_algo", "reporte " + str(principal))
    cache.olvidar("estadisticas")
    return {"devuelto": principal}


@router.get("/cuadrillas", tags=["Operador municipal"])
def cuadrillas(usuario=Depends(requiere("ver_incidencias"))):
    """El dia de cada cuadrilla: que lugares tiene, en que orden y como va. No hay seguimiento de donde estan las personas."""
    with conexion() as con:
        return {"hoy": atencion.hoy(), "maximo": CONFIG["cuadrillas"]["lugares_por_dia"], "cuadrillas": atencion.cuadrillas(con)}


@router.get("/cuadrillas/sugeridas", tags=["Operador municipal"])
def cuadrillas_sugeridas(reportes: str = Query(pattern=r"^[0-9]{1,10}(,[0-9]{1,10}){0,49}$"), para: date = Query(), usuario=Depends(OPERADOR)):
    """A quien conviene asignar esos problemas ese dia, y los nombres de personas sin cuenta que ya se usaron."""
    _dia_valido(para)
    ids = [n for n in map(int, reportes.split(",")) if 1 <= n <= 2147483647]
    with conexion() as con:
        return {**atencion.sugerir(con, ids, para), "sin_cuenta": atencion.gente_sin_cuenta(con)}


def _recorrido(usuario, cuadrilla_id):
    """La linea por calles que une los lugares que faltan hoy, para dibujarla en el mapa."""
    if not limite_rutas.permitir(str(usuario["id"])):
        return {"puntos": []}                    # sin linea los puntos se ven igual: no vale la pena molestar con un error
    with conexion() as con:
        lugares = [x for x in atencion.lugares_de(con, cuadrilla_id) if x["estado"] == "pendiente" and x["hoy"]]
    paradas = [(x["lat"], x["lon"]) for x in lugares if mapa.area_permitida(x["lon"], x["lat"], x["lon"], x["lat"])]
    return caminos.recorrido(paradas) or {"puntos": []}


@router.get("/cuadrillas/{cuadrilla_id}/recorrido", tags=["Operador municipal"])
def recorrido_de_una_cuadrilla(cuadrilla_id: ID, usuario=Depends(requiere("ver_incidencias"))):
    return _recorrido(usuario, cuadrilla_id)


# ---------- cuadrilla ----------
@router.get("/cuadrilla/lugares", tags=["Cuadrilla"])
def mis_lugares(usuario=Depends(CUADRILLA)):
    with conexion() as con:
        lugares = atencion.lugares_de(con, usuario["id"])
    for x in lugares:
        del x["cuadrilla_id"], x["encargado"]
    return {"hoy": atencion.hoy(), "foto": CONFIG["cuadrillas"]["foto_al_terminar"], "lugares": lugares}


@router.get("/cuadrilla/recorrido", tags=["Cuadrilla"])
def mi_recorrido(usuario=Depends(CUADRILLA)):
    return _recorrido(usuario, usuario["id"])


@router.get("/cuadrilla/lugares/{asignacion_id}/fotos/{foto_id}", tags=["Cuadrilla"])
def foto_del_lugar(asignacion_id: ID, foto_id: ID, usuario=Depends(CUADRILLA)):
    with conexion() as con:
        fila = atencion.foto_de_mi_lugar(con, asignacion_id, usuario["id"], foto_id)
    if fila is None:
        raise HTTPException(status_code=404, detail="No existe esa foto")
    return Response(content=almacen.leer(fila[0], fila[1]), media_type="image/jpeg", headers={
        "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox"})


@router.post("/cuadrilla/lugares/{asignacion_id}/terminado", tags=["Cuadrilla"])
def terminado(asignacion_id: ID, cuerpo: TrabajoTerminado, request: Request, usuario=Depends(CUADRILLA)):
    """La cuadrilla termino. Se puede mandar dos veces sin problema (el celular sin señal reintenta)."""
    foto = revisar_foto(cuerpo.foto_base64)
    if foto is None and CONFIG["cuadrillas"]["foto_al_terminar"] == "exigir":
        raise HTTPException(status_code=422, detail="Toma una foto de cómo quedó")
    clave_vieja = None
    with conexion() as con:
        hecho = atencion.terminar(con, asignacion_id, usuario["id"], cuerpo.nota)
        if hecho is None:
            raise HTTPException(status_code=404, detail=NO_ES_TUYO)
        if foto is not None and not hecho.get("repetido") and hecho["estado"] != "ya_no_tuyo":
            if repositorio.foto_de_solucion(con, hecho["numero"]) is None:
                atencion.anotar_foto_nueva(con, hecho["numero"])
            clave_vieja = almacen.guardar_solucion(con, hecho["numero"], usuario["id"], foto)
        if not hecho.get("repetido"):
            _evento(con, request, usuario, "trabajo_terminado", "reporte " + str(hecho["numero"]))
    almacen.borrar_objetos([clave_vieja])
    cache.olvidar("estadisticas")
    return hecho


@router.post("/cuadrilla/lugares/{asignacion_id}/no-se-pudo", tags=["Cuadrilla"])
def no_se_pudo(asignacion_id: ID, cuerpo: NoSePudo, request: Request, usuario=Depends(CUADRILLA)):
    with conexion() as con:
        hecho = atencion.no_se_pudo(con, asignacion_id, usuario["id"], cuerpo.motivo, cuerpo.nota)
        if hecho is None:
            raise HTTPException(status_code=404, detail=NO_ES_TUYO)
        if not hecho.get("repetido"):
            _evento(con, request, usuario, "no_se_pudo", "reporte " + str(hecho["numero"]) + ": " + cuerpo.motivo)
    cache.olvidar("estadisticas")
    return hecho


@router.post("/cuadrilla/lugares/{asignacion_id}/deshacer", tags=["Cuadrilla"])
def deshacer_lo_mio(asignacion_id: ID, request: Request, usuario=Depends(CUADRILLA)):
    """Para un toque sin querer: el lugar vuelve a la lista como estaba."""
    with conexion() as con:
        fila = con.execute("SELECT reporte_id FROM asignaciones WHERE id = %s AND cuadrilla_id = %s", (asignacion_id, usuario["id"])).fetchone()
        if fila is None:
            raise HTTPException(status_code=404, detail=NO_ES_TUYO)
        principal, clave = atencion.deshacer(con, fila[0], usuario["id"])
        _evento(con, request, usuario, "deshacer", "reporte " + str(principal))
    almacen.borrar_objetos([clave])
    cache.olvidar("estadisticas")
    return {"deshecho": principal}


@router.post("/cuadrilla/lugares/{asignacion_id}/ruta", tags=["Cuadrilla"])
def ruta_al_lugar(asignacion_id: ID, pedido: PedidoRuta, usuario=Depends(CUADRILLA)):
    """Como llegar a uno de sus lugares. La ubicacion de la persona se usa para calcular y no se guarda."""
    if not limite_rutas.permitir(str(usuario["id"])):
        raise HTTPException(status_code=429, detail="Pediste muchas rutas seguidas. Espera un minuto.")
    with conexion() as con:
        fila = con.execute("SELECT r.lat, r.lon FROM asignaciones a JOIN reportes r ON r.id = a.reporte_id WHERE a.id = %s AND a.cuadrilla_id = %s "
                           "AND a.estado IN ('pendiente', 'terminada')", (asignacion_id, usuario["id"])).fetchone()
    if fila is None:
        raise HTTPException(status_code=404, detail=NO_ES_TUYO)
    return caminos.hasta_el_reporte(pedido.modo, (pedido.lat, pedido.lon), (fila[0], fila[1]))


# ---------- visualizador: «poner primero» ----------
@router.get("/primero", tags=["Visualizador"])
def lista_de_primeros(usuario=Depends(requiere("pedir_primero"))):
    with conexion() as con:
        return atencion.pedidos(con)


@router.put("/primero/{reporte_id}", tags=["Visualizador"])
def poner_primero(reporte_id: ID, cuerpo: PedidoPrimero, request: Request, usuario=Depends(requiere("pedir_primero"))):
    with conexion() as con:
        principal = atencion.poner_primero(con, reporte_id, usuario["id"], cuerpo.motivo)
        if principal is None:
            raise HTTPException(status_code=404, detail="No existe ese reporte")
        _evento(con, request, usuario, "poner_primero", "reporte " + str(principal) + ": " + cuerpo.motivo)
        return atencion.pedidos(con)


@router.delete("/primero/{reporte_id}", tags=["Visualizador"])
def quitar_primero(reporte_id: ID, request: Request, usuario=Depends(requiere("pedir_primero"))):
    with conexion() as con:
        if atencion.quitar_primero(con, reporte_id):
            _evento(con, request, usuario, "quitar_primero", "reporte " + str(reporte_id))
        return atencion.pedidos(con)
