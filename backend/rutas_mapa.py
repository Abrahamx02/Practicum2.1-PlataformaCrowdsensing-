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
            y: int = Path(ge=0), r: int = Query(default=1, ge=1, le=2), p: str = Query(default="google", pattern="^(google|carto|osm)$")):
    if not limite_mapa.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiados mosaicos de mapa seguidos. Espera un momento.")
    if not mapa.mosaico_permitido(z, x, y):
        raise HTTPException(status_code=404, detail="Ese mosaico queda fuera de la zona del mapa")
    try:
        # p: el proveedor que la pagina cree activo. Si ya paso al respaldo, se le sirve el respaldo entero (sin mezclar)
        datos, fuente, cache = mapa.obtener_mosaico(estilo, z, x, y, retina=(r == 2), usar_google=(p == "google"))
    except mapa.MosaicoNoDisponible:
        raise HTTPException(status_code=503, detail="El mapa de fondo no está disponible ahora")
    if cache is None:
        # CARTO u OpenStreetMap: el navegador los guarda un dia. Si Google es el principal y este mosaico salio del respaldo,
        # solo diez minutos: asi, cuando Google vuelve, el mapa no queda mezclado mucho tiempo.
        cache = "public, max-age=600" if mapa.GOOGLE_MAPS_API_KEY else "public, max-age=86400"
    tipo = "image/jpeg" if datos.startswith(mapa.JPEG) else "image/png"
    return Response(content=datos, media_type=tipo, headers={"Cache-Control": cache, "X-Mapa-Fuente": fuente,
                                                            # la app instalada (otro origen) tambien puede mostrarlos
                                                            "Cross-Origin-Resource-Policy": "cross-origin"})


@router.get("/mapa/atribucion", include_in_schema=False)
def atribucion(request: Request, respuesta: Response, z: int = Query(ge=0, le=22), oeste: float = Query(ge=-180, le=180), sur: float = Query(ge=-90, le=90),
               este: float = Query(ge=-180, le=180), norte: float = Query(ge=-90, le=90)):
    """Quien hizo el mapa que se ve ahora (Google pide mostrar su texto de derechos segun el area visible)."""
    if not limite_mapa.permitir(ip_del_cliente(request)):
        raise HTTPException(status_code=429, detail="Demasiadas consultas del mapa seguidas. Espera un momento.")
    if not mapa.area_permitida(oeste, sur, este, norte):
        raise HTTPException(status_code=404, detail="Esa área queda fuera de la zona del mapa")
    respuesta.headers["Cache-Control"] = "no-store"
    return mapa.atribucion(z, oeste, sur, este, norte)
