"""Donde viven las fotos.
  ALMACEN_FOTOS=base (por defecto): dentro de PostgreSQL (tabla fotos). Simple, con respaldo junto a los datos.
  ALMACEN_FOTOS=s3: en un almacen de objetos compatible con S3 (Cloudflare R2, Backblaze B2, MinIO...). La base solo guarda
                    la "clave" del objeto; las fotos no ocupan espacio de la base y el almacen es privado (nunca publico).
Si se cambia de "base" a "s3", las fotos viejas siguen leyendose desde la base: conviven las dos formas.
"""
import uuid

from backend import config

_cliente = None


def usa_s3():
    return config.ALMACEN_FOTOS == "s3"


def _s3():
    global _cliente
    if _cliente is None:
        import boto3
        from botocore.config import Config

        _cliente = boto3.client("s3", endpoint_url=config.S3_ENDPOINT or None, region_name=config.S3_REGION,
                                aws_access_key_id=config.S3_ACCESS_KEY, aws_secret_access_key=config.S3_SECRET_KEY,
                                config=Config(connect_timeout=5, read_timeout=20, retries={"max_attempts": 2}))
    return _cliente


def configurado():
    if not usa_s3():
        return True
    return bool(config.S3_BUCKET and config.S3_ACCESS_KEY and config.S3_SECRET_KEY)


def guardar(con, reporte_id, orden, datos):
    """Guarda una foto ya limpia (JPEG sin metadatos) del reporte. Devuelve el id de la foto."""
    clave = None
    if usa_s3():
        # nombre al azar: no revela el reporte ni el participante
        clave = "fotos/" + uuid.uuid4().hex + ".jpg"
        _s3().put_object(Bucket=config.S3_BUCKET, Key=clave, Body=datos, ContentType="image/jpeg")
    fila = con.execute("INSERT INTO fotos (reporte_id, orden, tipo, bytes, datos, clave_objeto) VALUES (%s, %s, 'image/jpeg', %s, %s, %s) "
                       "RETURNING id", (reporte_id, orden, len(datos), None if clave else datos, clave)).fetchone()
    return fila[0]


def guardar_solucion(con, reporte_id, usuario_id, datos):
    """Guarda (o reemplaza) la foto de la solucion de un problema. Devuelve la clave externa anterior, para borrarla."""
    clave = None
    if usa_s3():
        clave = "soluciones/" + uuid.uuid4().hex + ".jpg"
        _s3().put_object(Bucket=config.S3_BUCKET, Key=clave, Body=datos, ContentType="image/jpeg")
    anterior = con.execute("SELECT clave_objeto FROM fotos_solucion WHERE reporte_id = %s", (reporte_id,)).fetchone()
    con.execute("INSERT INTO fotos_solucion (reporte_id, usuario_id, bytes, datos, clave_objeto) VALUES (%s, %s, %s, %s, %s) "
                "ON CONFLICT (reporte_id) DO UPDATE SET usuario_id = EXCLUDED.usuario_id, bytes = EXCLUDED.bytes, "
                "datos = EXCLUDED.datos, clave_objeto = EXCLUDED.clave_objeto, creada_en = now()",
                (reporte_id, usuario_id, len(datos), None if clave else datos, clave))
    return anterior[0] if anterior else None


def leer(datos, clave_objeto):
    if datos is not None:
        return bytes(datos)
    respuesta = _s3().get_object(Bucket=config.S3_BUCKET, Key=clave_objeto)
    return respuesta["Body"].read()


def borrar_objetos(claves):
    """Se llama DESPUES de borrar las filas en la base (si falla, quedan objetos huerfanos, nunca filas sin foto)"""
    claves = [c for c in claves if c]
    if not claves or not usa_s3():
        return 0
    for i in range(0, len(claves), 1000):
        _s3().delete_objects(Bucket=config.S3_BUCKET, Delete={"Objects": [{"Key": c} for c in claves[i:i + 1000]], "Quiet": True})
    return len(claves)
