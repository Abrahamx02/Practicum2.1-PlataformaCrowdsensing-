"""Enlace para probar la app desde celulares cuando el servidor corre en un computador.

Los celulares solo dan la ubicacion GPS a paginas con HTTPS. En la instalacion local, el contenedor ``tunel`` (cloudflared)
abre una direccion https://<algo>.trycloudflare.com que llega a este servidor. Esta ruta lee esa direccion de las metricas
de cloudflared y la devuelve junto con un codigo QR (como matriz de 0 y 1; el panel lo dibuja). Sin tunel devuelve
``{"url": null}`` y el panel no muestra nada.
"""
import json
import time
import urllib.request

import segno
from fastapi import APIRouter, Depends

from backend import config
from backend.permisos import usuario_actual

router = APIRouter(tags=["Equipo"])
_guardado = {"hasta": 0.0, "valor": None}


def _direccion_del_tunel():
    if not config.TUNEL_METRICAS:
        return None
    ahora = time.monotonic()
    if ahora < _guardado["hasta"]:
        return _guardado["valor"]
    valor = None
    try:
        with urllib.request.urlopen(config.TUNEL_METRICAS + "/quicktunnel", timeout=2) as respuesta:   # noqa: S310 (direccion fija de config)
            nombre = json.loads(respuesta.read().decode()).get("hostname") or ""
        if nombre.endswith(".trycloudflare.com"):
            valor = "https://" + nombre
    except (OSError, ValueError):
        valor = None                 # el tunel todavia no arranca o no esta encendido
    _guardado.update(hasta=ahora + (60 if valor else 5), valor=valor)
    return valor


@router.get("/compartir")
def compartir(usuario=Depends(usuario_actual)):
    """Direccion publica (https) de esta instalacion y su QR, solo si el tunel local esta encendido."""
    url = _direccion_del_tunel()
    if not url:
        return {"url": None, "matriz": None}
    qr = segno.make(url, error="m", micro=False)
    return {"url": url, "matriz": [[1 if celda else 0 for celda in fila] for fila in qr.matrix]}
