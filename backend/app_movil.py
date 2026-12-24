"""Actualizaciones de la app instalada (Android e iPhone) sin volver a instalarla.

La app es la misma pagina del ciudadano, guardada dentro del celular. Cuando este servidor tiene una version mas nueva, la app baja
aqui un paquete con sus archivos, comprueba su huella (SHA-256) y lo estrena la proxima vez que se abre: nunca en medio de un reporte.
Si el paquete no arranca bien, el celular vuelve solo al anterior. Guia: docs/guias/APPS_MOVILES.md

El paquete se arma una vez, con los mismos archivos que publica la web (sin el panel), y apunta siempre a la direccion publica de este
servidor. Esa direccion sale de la configuracion, nunca de lo que diga quien pregunta.
"""
import hashlib
import io
import json
import os
import re
import threading
import zipfile

from backend.config import CONFIG, RAIZ, URL_PUBLICA

ORIGEN = os.path.join(RAIZ, "frontend")
NO_VAN = {"panel", "sw.js"}                     # lo mismo que deja fuera movil/scripts/preparar.mjs
FECHA = (2026, 1, 1, 0, 0, 0)                   # fija: los mismos archivos dan siempre la misma huella
_candado = threading.Lock()
_armado = {}


def _csp(servidor):
    return ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob: " + servidor + "; connect-src 'self' " + servidor +
            "; font-src 'self'; base-uri 'none'; object-src 'none'; form-action 'none'")


def _archivos():
    for carpeta, subcarpetas, nombres in os.walk(ORIGEN):
        relativa = os.path.relpath(carpeta, ORIGEN)
        subcarpetas[:] = sorted(s for s in subcarpetas if not s.startswith(".") and not (relativa == "." and s in NO_VAN))
        for nombre in sorted(nombres):
            if not nombre.startswith(".") and not (relativa == "." and nombre in NO_VAN):
                yield os.path.join(carpeta, nombre), nombre if relativa == "." else relativa.replace(os.sep, "/") + "/" + nombre


def _armar(servidor):
    caja = io.BytesIO()
    with zipfile.ZipFile(caja, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for ruta, nombre in _archivos():
            with open(ruta, "rb") as f:
                datos = f.read()
            if nombre == "js/destino.js":
                datos = ("// La app habla con este servidor\nexport const SERVIDOR = " + json.dumps(servidor) + ";\n").encode()
            elif nombre == "index.html":
                marca = '<meta charset="UTF-8">'
                datos = datos.decode("utf-8").replace(marca, marca + '\n  <meta http-equiv="Content-Security-Policy" content="' + _csp(servidor) + '">', 1).encode("utf-8")
            entrada = zipfile.ZipInfo(nombre, FECHA)
            entrada.compress_type, entrada.external_attr = zipfile.ZIP_DEFLATED, 0o644 << 16
            z.writestr(entrada, datos)
    return caja.getvalue()


def disponible():
    return bool(re.fullmatch(r"https://[a-z0-9.-]+(:\d+)?", URL_PUBLICA, re.I))


def paquete():
    """(bytes, huella) del paquete de esta version, o (None, None) si no se sabe la direccion publica del servidor."""
    if not disponible():
        return None, None
    with _candado:
        if not _armado:
            datos = _armar(URL_PUBLICA)
            _armado["datos"], _armado["huella"] = datos, hashlib.sha256(datos).hexdigest()
        return _armado["datos"], _armado["huella"]


def version():
    """Lo que la app necesita para decidir si hay algo nuevo."""
    app, actual = CONFIG["app"], CONFIG["version_api"]
    # «instalador»: la app instalada mas vieja que puede recibir paquetes. Si la del celular es anterior, hay que instalar de nuevo
    respuesta = {"version": actual, "instalador_minimo": app["instalador_minimo"], "instalador": app["instalador"].replace("{version}", actual)}
    datos, huella = paquete()
    if datos:
        respuesta.update({"paquete": URL_PUBLICA + "/api/v1/app/paquete/" + huella + ".zip", "huella": huella, "bytes": len(datos)})
    return respuesta
