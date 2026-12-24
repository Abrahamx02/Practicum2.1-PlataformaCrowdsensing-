"""Mosaicos del mapa de fondo para el formulario y el panel. No piden clave (un <img> no puede enviar cabeceras):
la proteccion es que solo sirven la zona de Loja y tienen un limite por conexion.
"""
from typing import Literal

from fastapi import APIRouter, HTTPException, Path, Query, Request, Response

from backend import mapa
from backend.seguridad import ip_del_cliente, limite_mapa

router = APIRouter(tags=["Mapa"])


@router.get("/mapa/{estilo}/{z}/{x}/{y}.png", include_in_schema=False)
def mosaico(request: Request, estilo: Literal["claro", "oscuro"], z: int = Path(ge=0, le=22), x: int = Path(ge=0),
            y: int = Path(ge=0), r: int = Query(default=1, ge=1, le=2),
            p: str = Query(default="auto", pattern="^(auto|carto|osm|liso)$")):
    # p no cambia lo que se sirve: separa en el navegador los mosaicos de cada proveedor, para que no se mezclen (y "e", que
    # aqui se ignora, los de cada version de los colores)
    if not limite_mapa.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiados mosaicos de mapa seguidos. Espera un momento.")
    if not mapa.mosaico_permitido(z, x, y):
        raise HTTPException(status_code=404, detail="Ese mosaico queda fuera de la zona del mapa")
    datos, fuente = mapa.obtener_mosaico(estilo, z, x, y, retina=(r == 2))
    principal = mapa.fuente_principal()
    if fuente == "liso":
        cache = "no-store"                       # fondo de emergencia: apenas vuelva un proveedor, se pide de nuevo
    elif fuente in (principal, "cache"):
        cache = "public, max-age=86400"          # el navegador los guarda un dia: menos pedidos y menos gasto del cupo
    else:
        cache = "public, max-age=600"            # vino de un respaldo: cuando el principal vuelva, el mapa se renueva pronto
    return Response(content=datos, media_type="image/png", headers={"Cache-Control": cache, "X-Mapa-Fuente": fuente,
                                                                   "X-Mapa-Principal": principal,
                                                                   # la app instalada (otro origen) tambien puede mostrarlos
                                                                   "Cross-Origin-Resource-Policy": "cross-origin"})


@router.get("/mapa/atribucion", include_in_schema=False)
def atribucion(request: Request, respuesta: Response):
    """Que mapa se esta usando ahora y su credito (la pagina lo muestra abajo y, si cambia, vuelve a pedir los mosaicos)."""
    if not limite_mapa.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas del mapa seguidas. Espera un momento.")
    respuesta.headers["Cache-Control"] = "no-store"
    return mapa.atribucion()
