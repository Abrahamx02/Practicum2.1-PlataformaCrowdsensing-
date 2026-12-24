"""Descargas de datos: CSV y GeoJSON (se envian por partes, sin cargar todo en memoria) y el paquete ZIP versionado
(dataset crudo y depurado, GeoJSON, diccionario y manifiesto con la huella SHA-256 de cada archivo).
"""
import csv
import hashlib
import io
import json
import math
import os
import re
import tempfile
import zipfile
from datetime import datetime, timezone
from xml.sax.saxutils import escape
from zoneinfo import ZoneInfo

from backend import almacen, calidad, diccionario
from backend.config import CONFIG
from backend.repositorio import COLUMNAS_EXPORTAR

HORA_LOJA = ZoneInfo("America/Guayaquil")
COLUMNAS_CSV = COLUMNAS_EXPORTAR + ["p_" + d for d in calidad.DIMENSIONES]
TEXTOS_LIBRES = ("participante", "descripcion", "motivo_calidad", "zona", "direccion", "referencia")


def neutralizar(valor):
    """Excel ejecuta como formula los textos que empiezan con = + - @ ; se les antepone una comilla."""
    if isinstance(valor, str) and valor[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + valor
    return valor


def _fila_csv(original, para_excel=False):
    fila = dict(original)
    fila["fecha_loja"] = fila["fecha_dispositivo"].astimezone(HORA_LOJA).strftime("%Y-%m-%d %H:%M") if fila.get("fecha_dispositivo") else ""
    dimensiones = fila.pop("dimensiones_calidad", None) or {}
    for d in calidad.DIMENSIONES:
        fila["p_" + d] = dimensiones.get(d)
    for campo in TEXTOS_LIBRES:
        fila[campo] = neutralizar(fila.get(campo))
    for campo, valor in fila.items():
        if isinstance(valor, datetime):
            fila[campo] = valor.isoformat()
        elif isinstance(valor, bool):
            fila[campo] = "verdadero" if valor else "falso"
        elif para_excel and isinstance(valor, float):
            fila[campo] = str(valor).replace(".", ",")          # Excel en espanol lee el punto como separador de miles
    return fila


def csv_por_partes(filas, bom=True, para_excel=False):
    """Generador: va entregando el CSV de a 500 filas."""
    salida = io.StringIO()
    escritor = csv.DictWriter(salida, fieldnames=COLUMNAS_CSV, extrasaction="ignore", delimiter=";" if para_excel else ",")
    if bom:
        salida.write("﻿")                     # para que Excel lea bien las tildes
    escritor.writeheader()
    for i, fila in enumerate(filas, start=1):
        escritor.writerow(_fila_csv(fila, para_excel))
        if i % 500 == 0:
            yield salida.getvalue()
            salida.seek(0)
            salida.truncate(0)
    yield salida.getvalue()


class _EscritorCsv:
    """Convierte filas a texto CSV de a una (para escribirlas directo en un archivo)."""
    def __init__(self):
        self.salida = io.StringIO()
        self.escritor = csv.DictWriter(self.salida, fieldnames=COLUMNAS_CSV, extrasaction="ignore")

    def _tomar(self):
        texto = self.salida.getvalue()
        self.salida.seek(0)
        self.salida.truncate(0)
        return texto

    def encabezado(self):
        self.salida.write("\ufeff")                # para que Excel lea bien las tildes
        self.escritor.writeheader()
        return self._tomar()

    def fila(self, fila):
        self.escritor.writerow(_fila_csv(fila))
        return self._tomar()


def _rasgo(fila):
    return json.dumps({"type": "Feature", "geometry": {"type": "Point", "coordinates": [fila["lon"], fila["lat"]]},
                       "properties": _propiedades(fila)}, default=str, ensure_ascii=False)


def _propiedades(fila):
    props = {k: (v.isoformat() if isinstance(v, datetime) else v) for k, v in fila.items() if k not in ("lat", "lon")}
    return props


def geojson_por_partes(filas):
    """En GeoJSON el orden es [longitud, latitud]."""
    yield '{"type": "FeatureCollection", "features": ['
    primera = True
    for fila in filas:
        rasgo = {"type": "Feature", "geometry": {"type": "Point", "coordinates": [fila["lon"], fila["lat"]]}, "properties": _propiedades(fila)}
        yield ("" if primera else ",") + json.dumps(rasgo, default=str, ensure_ascii=False)
        primera = False
    yield "]}"


def _a_la_cuadricula(grados):
    """El mismo redondeo del mapa publico: el centro de la celda de redondeo_m metros."""
    paso = CONFIG["mapa_publico"]["redondeo_m"] / 111320
    return round((math.floor(grados / paso) + .5) * paso, 6)


def _solo_el_dia(momento):
    return momento.astimezone(HORA_LOJA).replace(hour=0, minute=0, second=0, microsecond=0) if momento else momento


# lo que escribe la persona o dice exactamente donde estaba no sale de la plataforma
FUERA_DE_LO_PUBLICO = ("descripcion", "direccion", "referencia", "navegador")


def para_publicar(fila, numeros):
    """Version publicable: el seudonimo pasa a P001, P002... (por orden de aparicion), la ubicacion va a la cuadricula del mapa publico,
    las fechas quedan sin hora y se quitan los textos libres. Un punto exacto con su hora basta para saber de quien es un reporte."""
    fila = dict(fila)
    if fila["participante"] not in numeros:
        numeros[fila["participante"]] = "P%03d" % (len(numeros) + 1)
    fila.update({"participante": numeros[fila["participante"]], "num_fotos": None, "lat": _a_la_cuadricula(fila["lat"]), "lon": _a_la_cuadricula(fila["lon"])},
                **{c: "" for c in FUERA_DE_LO_PUBLICO}, **{c: _solo_el_dia(fila.get(c)) for c in ("recibido_en", "fecha_dispositivo", "atencion_actualizada_en")})
    return fila


class _Salida:
    """Archivo temporal en disco que se va escribiendo por partes y calcula su huella SHA-256 al mismo tiempo."""
    def __init__(self):
        self.archivo = tempfile.NamedTemporaryFile(prefix="mcs_", suffix=".tmp", delete=False)
        self.huella, self.bytes = hashlib.sha256(), 0

    def escribir(self, texto):
        datos = texto.encode("utf-8")
        if datos:
            self.archivo.write(datos)
            self.huella.update(datos)
            self.bytes += len(datos)

    def cerrar(self):
        self.archivo.close()
        return {"bytes": self.bytes, "sha256": self.huella.hexdigest()}


def construir_zip(filas, publico=False, fotos=None):
    """Arma el ZIP en un archivo temporal y devuelve (archivo_abierto, nombre, sha256, conteos).
    Las filas se recorren UNA sola vez y se escriben a la vez en el CSV crudo, el depurado y el GeoJSON (en disco), asi la
    memoria no crece con la cantidad de reportes (cientos de miles en un servidor de 512 MB).
    fotos: iterador de filas (id, reporte_id, orden, datos, clave_objeto) para incluir las fotos (solo respaldo/archivo)."""
    ahora = datetime.now(timezone.utc)
    sello = "v" + CONFIG["version_api"] + "_" + ahora.strftime("%Y%m%d_%H%M") + ("_publicable" if publico else "")
    numeros = {}
    crudo, depurado, geo = _Salida(), _Salida(), _Salida()
    n_filas = n_depurados = 0
    try:
        partes_crudo, partes_depurado = _EscritorCsv(), _EscritorCsv()
        crudo.escribir(partes_crudo.encabezado())
        depurado.escribir(partes_depurado.encabezado())
        geo.escribir('{"type": "FeatureCollection", "features": [')
        for fila in filas:
            if publico:
                fila = para_publicar(fila, numeros)
            crudo.escribir(partes_crudo.fila(fila))
            geo.escribir(("," if n_filas else "") + _rasgo(fila))
            n_filas += 1
            # depurado: un reporte por problema (las confirmaciones cuentan en la columna "confirmaciones" de su principal)
            if fila.get("estado_calidad") in ("aceptar", "revisar") and not fila.get("principal_id"):
                depurado.escribir(partes_depurado.fila(fila))
                n_depurados += 1
        geo.escribir("]}")
        temporales = {"reportes_crudo_" + sello + ".csv": crudo, "reportes_depurado_" + sello + ".csv": depurado,
                      "reportes_" + sello + ".geojson": geo}
        resumen = {nombre: salida.cerrar() for nombre, salida in temporales.items()}
        texto_diccionario = diccionario.a_markdown().encode("utf-8")
        resumen["diccionario_datos.md"] = {"bytes": len(texto_diccionario), "sha256": hashlib.sha256(texto_diccionario).hexdigest()}
        cal = CONFIG["calidad"]
        manifiesto = {
            "version": CONFIG["version_api"], "generado_en": ahora.isoformat(), "reportes": n_filas, "reportes_depurados": n_depurados,
            "area_atendida": CONFIG["zona"]["nombre"], "reglas_de_calidad": {"pesos": cal["pesos"], "minimo_aceptar": cal["minimo_aceptar"],
                                                                  "minimo_revisar": cal["minimo_revisar"]},
            "agrupacion_de_repetidos": {k: CONFIG["incidencias"][k] for k in ("agrupar_distancia_m", "agrupar_dias")},
            "archivos": resumen,
            "uso": "Datos con fines académicos y de investigación. Los participantes aparecen con seudónimos.",
            "version_publicable": publico,
            "sin": ["seudónimos (reemplazados por P001, P002...)", "ubicación exacta (cuadrícula de " + str(CONFIG["mapa_publico"]["redondeo_m"]) + " m)", "hora",
                    "descripciones, direcciones y referencias", "navegador", "fotos"] if publico else ["códigos reales de participante"],
        }
        temporal = tempfile.SpooledTemporaryFile(max_size=50_000_000)
        n_fotos = 0
        with zipfile.ZipFile(temporal, "w", zipfile.ZIP_DEFLATED) as zip_:
            for nombre, salida in temporales.items():
                zip_.write(salida.archivo.name, nombre)
            zip_.writestr("diccionario_datos.md", texto_diccionario)
            # las fotos entran de a una (sin comprimir: un JPEG ya viene comprimido) y quedan en el manifiesto con su huella
            for id_foto, reporte_id, orden, datos, clave in (fotos or []):
                foto = almacen.leer(datos, clave)
                ruta = "fotos/reporte_" + str(reporte_id) + "_" + str(orden) + ".jpg"
                manifiesto["archivos"][ruta] = {"bytes": len(foto), "sha256": hashlib.sha256(foto).hexdigest()}
                zip_.writestr(ruta, foto, compress_type=zipfile.ZIP_STORED)
                n_fotos += 1
            manifiesto["fotos"] = n_fotos
            zip_.writestr("manifiesto.json", json.dumps(manifiesto, indent=2, ensure_ascii=False, default=str).encode("utf-8"))
    finally:
        for salida in (crudo, depurado, geo):
            if not salida.archivo.closed:
                salida.archivo.close()
            try:
                os.unlink(salida.archivo.name)
            except OSError:
                pass
    temporal.seek(0)
    huella = hashlib.sha256()
    for trozo in iter(lambda: temporal.read(1 << 20), b""):
        huella.update(trozo)
    temporal.seek(0)
    return temporal, "urbanica_" + sello + ".zip", huella.hexdigest(), {"reportes": n_filas, "fotos": n_fotos}


def leer_por_partes(archivo, trozo=1 << 16):
    try:
        for parte in iter(lambda: archivo.read(trozo), b""):
            yield parte
    finally:
        archivo.close()


# ---------- Excel (.xlsx) sin dependencias: un libro con una hoja, textos en linea y fechas como texto ----------
def _celda_xlsx(fila, columna, valor):
    ref = ""
    n = columna + 1
    while n:
        n, resto = divmod(n - 1, 26)
        ref = chr(65 + resto) + ref
    ref += str(fila)
    if valor is None or valor == "":
        return ""
    if isinstance(valor, bool):
        return '<c r="%s" t="b"><v>%d</v></c>' % (ref, valor)
    if isinstance(valor, (int, float)):
        return '<c r="%s"><v>%s</v></c>' % (ref, valor)
    if isinstance(valor, datetime):
        valor = valor.strftime("%Y-%m-%d %H:%M")
    texto = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", str(valor))
    return '<c r="%s" t="inlineStr"><is><t xml:space="preserve">%s</t></is></c>' % (ref, escape(texto))


def xlsx(columnas, filas, hoja="Reportes"):
    """Devuelve los bytes de un .xlsx. Las celdas de texto no se evaluan como formula (van como texto en linea)."""
    renglones = ['<row r="1">' + "".join(_celda_xlsx(1, i, c) for i, c in enumerate(columnas)) + "</row>"]
    for n, fila in enumerate(filas, start=2):
        renglones.append('<row r="%d">' % n + "".join(_celda_xlsx(n, i, v) for i, v in enumerate(fila)) + "</row>")
    anchos = "".join('<col min="%d" max="%d" width="%d" customWidth="1"/>' % (i + 1, i + 1, 40 if c in ("descripcion", "direccion", "referencia", "Descripción", "Dirección", "Referencia") else 16)
                     for i, c in enumerate(columnas))
    hoja_xml = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
                '<cols>' + anchos + '</cols><sheetData>' + "".join(renglones) + '</sheetData></worksheet>')
    archivos = {
        "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                               '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                               '<Default Extension="xml" ContentType="application/xml"/>'
                               '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                               '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
        "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                       '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                           'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="%s" sheetId="1" r:id="rId1"/></sheets></workbook>' % escape(hoja[:31]),
        "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                                      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
        "xl/worksheets/sheet1.xml": hoja_xml,
    }
    memoria = io.BytesIO()
    with zipfile.ZipFile(memoria, "w", zipfile.ZIP_DEFLATED) as z:
        for nombre, contenido in archivos.items():
            z.writestr(nombre, contenido)
    return memoria.getvalue()
