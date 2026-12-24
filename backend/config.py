"""Configuracion del servidor: variables de entorno (.env en tu computador, "Environment" en Render) y configuracion.json."""
import copy
import json
import logging
import os
import secrets

from dotenv import load_dotenv

load_dotenv()

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

with open(os.path.join(RAIZ, "configuracion.json"), encoding="utf-8") as archivo:
    CONFIG = json.load(archivo)

# por tipo de problema: si se ofrece en la app y que area del Municipio lo atiende (se cambia en Sistema -> Ajustes)
CONFIG["tipos"] = {c["id"]: {"activo": True, "atiende": c.get("atiende", "")} for c in CONFIG["categorias"]}
ORIGINAL = copy.deepcopy(CONFIG)          # la configuracion del archivo, sin lo que se cambia desde el panel


SIN_LIMITE = 36500          # dias (o su equivalente en minutos) que se usan cuando un ajuste de tiempo vale 0 = "siempre"


def dias_o_siempre(dias):
    """0 significa «sin limite»: se convierte en cien años para que las consultas sigan siendo las mismas."""
    return int(dias) or SIN_LIMITE


def minutos_o_siempre(minutos):
    return int(minutos) or SIN_LIMITE * 1440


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
# 1 = si CARTO falla o no hay llave, se usa OpenStreetMap como respaldo (el mapa nunca queda en blanco). Guia: docs/guias/MAPA_DE_FONDO.md
MAPA_RESPALDO_OSM = os.getenv("MAPA_RESPALDO_OSM", "1") == "1"

# "Como llegar" dentro del panel: servicio de rutas de OpenStreetMap (OSRM), gratis y sin cuenta. RUTAS=0 lo apaga (se muestra
# solo la linea recta). Para un servidor de rutas propio basta con cambiar las direcciones. Guia: docs/guias/COMO_LLEGAR.md
RUTAS_ACTIVAS = os.getenv("RUTAS", "1") != "0"
RUTAS_URL_AUTO = (os.getenv("RUTAS_URL_AUTO") or "https://routing.openstreetmap.de/routed-car/route/v1/driving").strip().rstrip("/")
RUTAS_URL_PIE = (os.getenv("RUTAS_URL_PIE") or "https://routing.openstreetmap.de/routed-foot/route/v1/foot").strip().rstrip("/")

# Direccion publica de este servidor (Render la pone sola en RENDER_EXTERNAL_URL). Con ella la app instalada recibe las versiones
# nuevas sin reinstalarse; sin ella, simplemente no se ofrecen. Guia: docs/guias/APPS_MOVILES.md
URL_PUBLICA = (os.getenv("URL_PUBLICA") or os.getenv("RENDER_EXTERNAL_URL") or "").strip().rstrip("/")

# El tiempo que hace en Loja, en la pantalla de entrada del panel (MET Norway: gratis, sin cuenta). Viene apagado: sus terminos los
# lee y acepta una persona, y despues se pone CLIMA=1. Guia: docs/guias/CLIMA.md
CLIMA_ACTIVO = os.getenv("CLIMA", "0") == "1"
CLIMA_URL = (os.getenv("CLIMA_URL") or "https://api.met.no/weatherapi/locationforecast/2.0/compact").strip()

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
