# Descargas de datos: CSV y GeoJSON (se envian por partes, sin cargar todo en memoria) y el paquete ZIP versionado
# (dataset crudo y depurado, GeoJSON, diccionario y manifiesto con la huella SHA-256 de cada archivo).
import csv
import hashlib
import io
import json
import tempfile
import zipfile
from datetime import datetime, timezone

from backend import almacen, calidad, diccionario
from backend.config import CONFIG
from backend.repositorio import COLUMNAS_EXPORTAR

COLUMNAS_CSV = COLUMNAS_EXPORTAR + ["p_" + d for d in calidad.DIMENSIONES]
TEXTOS_LIBRES = ("participante", "descripcion", "motivo_calidad", "zona")


def neutralizar(valor):
    # Excel ejecuta como formula los textos que empiezan con = + - @ ; se les antepone una comilla
    if isinstance(valor, str) and valor[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + valor
    return valor


def _fila_csv(original):
    fila = dict(original)
    dimensiones = fila.pop("dimensiones_calidad", None) or {}
    for d in calidad.DIMENSIONES:
        fila["p_" + d] = dimensiones.get(d)
    for campo in TEXTOS_LIBRES:
        fila[campo] = neutralizar(fila.get(campo))
    for campo, valor in fila.items():
        if isinstance(valor, datetime):
            fila[campo] = valor.isoformat()
    return fila


def csv_por_partes(filas, bom=True):
    """Generador: va entregando el CSV de a 500 filas."""
    salida = io.StringIO()
    escritor = csv.DictWriter(salida, fieldnames=COLUMNAS_CSV, extrasaction="ignore")
    if bom:
        salida.write("﻿")                     # para que Excel lea bien las tildes
    escritor.writeheader()
    for i, fila in enumerate(filas, start=1):
        escritor.writerow(_fila_csv(fila))
        if i % 500 == 0:
            yield salida.getvalue()
            salida.seek(0)
            salida.truncate(0)
    yield salida.getvalue()


def _propiedades(fila):
    props = {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in fila.items() if k not in ("lat", "lon")}
    return props


def geojson_por_partes(filas):
    # en GeoJSON el orden es [longitud, latitud]
    yield '{"type": "FeatureCollection", "features": ['
    primera = True
    for fila in filas:
        rasgo = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [fila["lon"], fila["lat"]]}, "properties": _propiedades(fila)}
        yield ("" if primera else ",") + json.dumps(rasgo, default=str, ensure_ascii=False)
        primera = False
    yield "]}"


def para_publicar(fila, numeros):
    """Version publicable: el seudonimo pasa a P01, P02... (por orden de aparicion), sin navegador ni numero de fotos.
    Asi nadie puede cruzar el dataset con el celular de una persona."""
    fila = dict(fila)
    if fila["participante"] not in numeros:
        numeros[fila["participante"]] = "P%03d" % (len(numeros) + 1)
    fila.update({"participante": numeros[fila["participante"]], "navegador": "", "num_fotos": None})
    return fila


def construir_zip(filas, publico=False, fotos=None, con_fotos_de=None):
    """Arma el ZIP en un archivo temporal (no en memoria) y devuelve (archivo_abierto, nombre, sha256, conteos).
    fotos: iterador de filas (id, reporte_id, orden, datos, clave_objeto) para incluir las fotos (solo respaldo/archivo)."""
    ahora = datetime.now(timezone.utc)
    sello = "v" + CONFIG["version_api"] + "_" + ahora.strftime("%Y%m%d_%H%M") + ("_publicable" if publico else "")
    numeros = {}
    filas = [para_publicar(f, numeros) if publico else f for f in filas]
    depurados = [f for f in filas if f.get("estado_calidad") in ("aceptar", "revisar")]
    archivos = {
        "reportes_crudo_" + sello + ".csv": "".join(csv_por_partes(filas)).encode("utf-8"),
        "reportes_depurado_" + sello + ".csv": "".join(csv_por_partes(depurados)).encode("utf-8"),
        "reportes_" + sello + ".geojson": "".join(geojson_por_partes(filas)).encode("utf-8"),
        "diccionario_datos.md": diccionario.a_markdown().encode("utf-8"),
    }
    cal = CONFIG["calidad"]
    manifiesto = {
        "version": CONFIG["version_api"], "generado_en": ahora.isoformat(), "reportes": len(filas), "reportes_depurados": len(depurados),
        "zona_del_piloto": CONFIG["zona"], "reglas_de_calidad": {"pesos": cal["pesos"], "minimo_aceptar": cal["minimo_aceptar"],
                                                              "minimo_revisar": cal["minimo_revisar"]},
        "archivos": {n: {"bytes": len(b), "sha256": hashlib.sha256(b).hexdigest()} for n, b in archivos.items()},
        "uso": "Datos con fines académicos y de investigación. Los participantes aparecen con seudónimos.",
        "version_publicable": publico,
        "sin": ["seudónimos (reemplazados por P001, P002...)", "navegador", "fotos"] if publico else ["códigos reales de participante"],
    }
    temporal = tempfile.SpooledTemporaryFile(max_size=50_000_000)
    n_fotos = 0
    with zipfile.ZipFile(temporal, "w", zipfile.ZIP_DEFLATED) as zip_:
        for nombre, contenido in archivos.items():
            zip_.writestr(nombre, contenido)
        # las fotos entran de a una (sin comprimir: un JPEG ya viene comprimido) y quedan en el manifiesto con su huella
        for id_foto, reporte_id, orden, datos, clave in (fotos or []):
            crudo = almacen.leer(datos, clave)
            ruta = "fotos/reporte_" + str(reporte_id) + "_" + str(orden) + ".jpg"
            manifiesto["archivos"][ruta] = {"bytes": len(crudo), "sha256": hashlib.sha256(crudo).hexdigest()}
            zip_.writestr(ruta, crudo, compress_type=zipfile.ZIP_STORED)
            n_fotos += 1
        manifiesto["fotos"] = n_fotos
        zip_.writestr("manifiesto.json", json.dumps(manifiesto, indent=2, ensure_ascii=False, default=str).encode("utf-8"))
    temporal.seek(0)
    huella = hashlib.sha256()
    for trozo in iter(lambda: temporal.read(1 << 20), b""):
        huella.update(trozo)
    temporal.seek(0)
    return temporal, "observatorio_loja_" + sello + ".zip", huella.hexdigest(), {"reportes": len(filas), "fotos": n_fotos}


def leer_por_partes(archivo, trozo=1 << 16):
    try:
        for parte in iter(lambda: archivo.read(trozo), b""):
            yield parte
    finally:
        archivo.close()
