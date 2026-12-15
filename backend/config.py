"""Configuracion del servidor: variables de entorno (.env en tu computador, "Environment" en Render) y configuracion.json."""
import json
import logging
import os
import secrets

from dotenv import load_dotenv

load_dotenv()

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

with open(os.path.join(RAIZ, "configuracion.json"), encoding="utf-8") as archivo:
    CONFIG = json.load(archivo)


def aplicar_etapa(config, etapa=None):
    """Mezcla los umbrales de la etapa activa (piloto o despliegue) sobre la configuracion. Una sola app y un solo archivo:
    la etapa sale de la variable ETAPA o del campo "etapa" de configuracion.json."""
    etapa = (etapa or os.getenv("ETAPA") or config.get("etapa") or "piloto").strip().lower()
    if etapa not in config.get("etapas", {}):
        logging.getLogger("mcs").warning("Etapa desconocida %r: se usa 'piloto'", etapa)
        etapa = "piloto"
    for clave, valores in config["etapas"][etapa].items():
        if isinstance(valores, dict) and isinstance(config.get(clave), dict):
            config[clave] = {**config[clave], **valores}
        else:
            config[clave] = valores
    config["etapa"] = etapa
    return config


aplicar_etapa(CONFIG)


def _entero(nombre, defecto):
    try:
        return int(os.getenv(nombre, defecto))
    except ValueError:
        return defecto


DATABASE_URL = os.getenv("DATABASE_URL")

# Secreto maestro del servidor (32 caracteres o mas, al azar). Firma las sesiones y genera los seudonimos de los participantes.
# Si cambia, todas las sesiones se cierran y los seudonimos de las exportaciones cambian.
SECRETO_APP = (os.getenv("SECRETO_APP") or "").strip()
SECRETO_TEMPORAL = False
if len(SECRETO_APP) < 32:
    # sin secreto valido el servidor enciende igual (para no dejar a nadie fuera), pero con uno al azar que se pierde al
    # reiniciar; la revision de seguridad del panel lo marca como alerta
    SECRETO_APP = secrets.token_urlsafe(48)
    SECRETO_TEMPORAL = True
    logging.getLogger("mcs").warning("SECRETO_APP falta o es corto: se usa uno temporal (las sesiones se cierran al reiniciar)")

# Primera cuenta de administrador: solo se usa si la base todavia no tiene ninguna cuenta. Al entrar se pide cambiar la clave.
ADMIN_USUARIO = (os.getenv("ADMIN_USUARIO") or "").strip().lower()
ADMIN_CLAVE_INICIAL = os.getenv("ADMIN_CLAVE_INICIAL") or ""

# si vale 1, al encender el servidor se aplican las migraciones pendientes
MIGRAR_AL_INICIAR = os.getenv("MIGRAR_AL_INICIAR", "1") == "1"

# la documentacion publica de la API (/docs) viene apagada: el panel trae su propio visor. Solo para desarrollo:
HABILITAR_DOCS = os.getenv("HABILITAR_DOCS", "0") == "1"

# llave gratuita de CARTO (mapa de fondo). Vive SOLO en el servidor: el navegador nunca la ve, los mosaicos pasan por /api/v1/mapa
CARTO_API_KEY = (os.getenv("CARTO_API_KEY") or "").strip()
# Mapa principal de Google (Map Tiles API). Si falta, el mapa usa CARTO y OpenStreetMap como antes. Guia: docs/guias/MAPA_GOOGLE.md
GOOGLE_MAPS_API_KEY = (os.getenv("GOOGLE_MAPS_API_KEY") or "").strip()
# Tope de mosaicos de Google por mes; al llegar, el mapa pasa solo a CARTO/OpenStreetMap hasta el mes siguiente
GOOGLE_MAPS_TOPE_MENSUAL = int(os.getenv("GOOGLE_MAPS_TOPE_MENSUAL") or 0)
# 1 = si CARTO falla o no hay llave, se usa OpenStreetMap como respaldo (el mapa nunca queda en blanco)
MAPA_RESPALDO_OSM = os.getenv("MAPA_RESPALDO_OSM", "1") == "1"

# Redis (opcional): limites y cache compartidos entre varios servidores. Sin el, todo vive en la memoria de cada servidor.
REDIS_URL = (os.getenv("REDIS_URL") or "").strip()

# Donde se guardan las fotos: "base" (en PostgreSQL, por defecto) o "s3" (almacen compatible con S3: Cloudflare R2, Backblaze B2...)
ALMACEN_FOTOS = (os.getenv("ALMACEN_FOTOS") or "base").strip().lower()
S3_ENDPOINT = (os.getenv("S3_ENDPOINT") or "").strip()
S3_BUCKET = (os.getenv("S3_BUCKET") or "").strip()
S3_REGION = (os.getenv("S3_REGION") or "auto").strip()
S3_ACCESS_KEY = (os.getenv("S3_ACCESS_KEY") or "").strip()
S3_SECRET_KEY = (os.getenv("S3_SECRET_KEY") or "").strip()

# Origenes de las apps instaladas (Android/iOS con Capacitor) que pueden usar SOLO las rutas del participante
ORIGENES_APP = [o.strip() for o in (os.getenv("ORIGENES_APP") or "capacitor://localhost,https://localhost,http://localhost").split(",") if o.strip()]

# conexiones a la base por servidor (Neon gratis: pocas; Azure B1MS: hasta ~50 en total)
POOL_MIN = max(1, _entero("POOL_MIN", 1))
POOL_MAX = max(POOL_MIN, _entero("POOL_MAX", 8))
# ninguna consulta puede tardar mas de esto (protege a la base de consultas pesadas o maliciosas)
TIEMPO_MAXIMO_CONSULTA_MS = _entero("TIEMPO_MAXIMO_CONSULTA_MS", 20000)

# espacio total de la base (en bytes) para los avisos de capacidad; por defecto el de configuracion.json
LIMITE_BYTES_BASE = _entero("LIMITE_BYTES_BASE", CONFIG["capacidad"]["limite_bytes"])

IDS_CATEGORIAS = [c["id"] for c in CONFIG["categorias"]]
LIMITES = CONFIG["limites"]
CUENTAS = CONFIG["cuentas"]

# Solo en la instalacion local con el tunel de Cloudflare (docker compose --profile celulares): direccion de las metricas de
# cloudflared, de donde se lee la direccion https publica para mostrarla con un QR en el panel. Vacia = sin tunel.
TUNEL_METRICAS = (os.getenv("TUNEL_METRICAS") or "").strip().rstrip("/")
