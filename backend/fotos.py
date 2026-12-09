"""Revision de las fotos que llegan en base64.
No basta con mirar los primeros bytes: alguien podria mandar texto, un programa o un JPEG con datos pegados al final.
Por eso la foto se recorre por dentro: se exige la estructura de un JPEG real, se quitan los datos EXIF (GPS, modelo del celular),
los comentarios y cualquier cosa despues del final de la imagen.
"""
import base64

from fastapi import HTTPException

from backend.config import LIMITES

# marcadores que SI se conservan: tablas de cuantizacion y Huffman, reinicio, la cabecera JFIF y la de Adobe (color)
CONSERVAR = {0xDB, 0xC4, 0xDD, 0xE0, 0xEE}
CABECERAS_DE_IMAGEN = {0xC0, 0xC1, 0xC2}          # JPEG base y progresivo (los que producen los celulares)
LADO_MAXIMO = 10000


def limpiar_jpeg(datos):
    """Devuelve el JPEG sin metadatos ni basura al final, o lanza ValueError si no es un JPEG bien formado."""
    n = len(datos)
    if n < 125 or datos[:2] != b"\xff\xd8":
        raise ValueError("no es JPEG")
    salida = bytearray(b"\xff\xd8")
    i, vio_imagen = 2, False
    while True:
        if i >= n or datos[i] != 0xFF:
            raise ValueError("estructura inválida")
        while i < n and datos[i] == 0xFF:                 # relleno entre marcadores
            i += 1
        if i >= n:
            raise ValueError("estructura inválida")
        marcador = datos[i]
        i += 1
        if marcador in (0x00, 0x01, 0xD8, 0xD9) or 0xD0 <= marcador <= 0xD7:
            raise ValueError("marcador fuera de lugar")
        if i + 2 > n:
            raise ValueError("estructura inválida")
        largo = (datos[i] << 8) | datos[i + 1]
        if largo < 2 or i + largo > n:
            raise ValueError("segmento inválido")
        segmento = datos[i:i + largo]
        if 0xC0 <= marcador <= 0xCF and marcador not in (0xC4, 0xC8, 0xCC):
            if marcador not in CABECERAS_DE_IMAGEN or largo < 8:
                raise ValueError("tipo de JPEG no admitido")
            alto, ancho = (segmento[3] << 8) | segmento[4], (segmento[5] << 8) | segmento[6]
            if not (8 <= alto <= LADO_MAXIMO and 8 <= ancho <= LADO_MAXIMO):
                raise ValueError("dimensiones fuera de rango")
            vio_imagen = True
        if marcador == 0xE0 and datos[i + 2:i + 7] != b"JFIF\x00":
            conservar = False
        else:
            conservar = marcador in CONSERVAR or marcador in CABECERAS_DE_IMAGEN
        if marcador == 0xDA:                               # empiezan los datos de la imagen
            fin = datos.rfind(b"\xff\xd9")
            if not vio_imagen or fin < i + largo:
                raise ValueError("faltan datos de imagen")
            salida += b"\xff\xda" + segmento + datos[i + largo:fin + 2]       # lo que venga despues de FFD9 se descarta
            return bytes(salida)
        if conservar:
            salida += bytes([0xFF, marcador]) + segmento
        i += largo


def revisar_foto(texto_base64):
    """Devuelve los bytes de la foto ya limpia, o None si no vino foto."""
    if not texto_base64:
        return None
    try:
        datos = base64.b64decode(texto_base64, validate=True)
    except Exception:
        raise HTTPException(status_code=400, detail="La foto no es válida")
    if len(datos) > LIMITES["tamano_maximo_foto_bytes"]:
        raise HTTPException(status_code=413, detail="La foto es demasiado grande")
    try:
        return limpiar_jpeg(datos)
    except ValueError:
        raise HTTPException(status_code=400, detail="La foto debe ser una imagen JPEG válida")
