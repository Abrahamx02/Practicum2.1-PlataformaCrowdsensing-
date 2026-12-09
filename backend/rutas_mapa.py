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
            y: int = Path(ge=0), r: int = Query(default=1, ge=1, le=2)):
    if not limite_mapa.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiados mosaicos de mapa seguidos. Espera un momento.")
    if not mapa.mosaico_permitido(z, x, y):
        raise HTTPException(status_code=404, detail="Ese mosaico queda fuera de la zona del mapa")
    try:
        datos, fuente = mapa.obtener_mosaico(estilo, z, x, y, retina=(r == 2))
    except mapa.MosaicoNoDisponible:
        raise HTTPException(status_code=503, detail="El mapa de fondo no está disponible ahora")
    # el navegador los guarda un dia: menos pedidos al servidor y menos gasto del cupo de CARTO
    return Response(content=datos, media_type="image/png", headers={"Cache-Control": "public, max-age=86400", "X-Mapa-Fuente": fuente,
                                                                   # la app instalada (otro origen) tambien puede mostrarlos
                                                                   "Cross-Origin-Resource-Policy": "cross-origin"})
