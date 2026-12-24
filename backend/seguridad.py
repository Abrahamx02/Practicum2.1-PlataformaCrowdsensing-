"""Limites de pedidos, direccion IP del visitante, cabeceras de seguridad y CORS de la app instalada."""
import hashlib
import hmac
import ipaddress
import os

from fastapi import Request

from backend import config
from backend.cache import Limitador

# la variable LIMITE_REPORTES_POR_MINUTO sirve para pruebas de carga (no usar en produccion)
limite_reportes = Limitador("reportes", int(os.getenv("LIMITE_REPORTES_POR_MINUTO", config.LIMITES["reportes_por_minuto_por_ip"])), 60)
limite_fallos = Limitador("fallos", config.LIMITES["fallos_de_clave_por_minuto"], 60)
limite_logins = Limitador("logins", config.LIMITES["logins_por_minuto_por_ip"], 60)
limite_por_codigo = Limitador("reportes_codigo", int(os.getenv("LIMITE_REPORTES_POR_CODIGO", config.LIMITES["reportes_por_minuto_por_participante"])), 60)
limite_consultas = Limitador("consultas", int(os.getenv("LIMITE_CONSULTAS_POR_MINUTO", config.LIMITES["consultas_por_minuto_por_ip"])), 60)
# celulares que reportan por primera vez desde una misma conexion, por hora (amplio: una feria o un barrio pueden compartir una)
limite_altas = Limitador("altas", int(os.getenv("LIMITE_ALTAS_POR_HORA", config.LIMITES["celulares_nuevos_por_hora_por_ip"])), 3600)
limite_mapa = Limitador("mapa", 1200, 60)              # mosaicos del mapa por IP y por minuto
limite_rutas = Limitador("rutas", 40, 60)              # «Cómo llegar»: por cuenta y por minuto
LIMITADORES = (limite_reportes, limite_por_codigo, limite_fallos, limite_logins, limite_consultas, limite_altas, limite_mapa, limite_rutas)

# Solo se confia en X-Forwarded-For si el servidor esta detras de un proxy conocido (Render, un tunel propio). Si no,
# cualquiera podria escribir esa cabecera para esquivar los limites. El proxy agrega la IP real al FINAL de la lista.
CONFIAR_EN_PROXY = os.getenv("CONFIAR_EN_PROXY", "0") == "1"
# Render pone delante a Cloudflare y luego su propio balanceador: en la lista, la ultima es una direccion interna que comparten todas las
# visitas. Ahi la IP real llega en CF-Connecting-IP, que Cloudflare escribe siempre (si alguien la manda inventada, rechaza el pedido).
# RENDER lo define Render solo; con otro proveedor parecido se indica la cabecera en CABECERA_IP.
CABECERA_IP = os.getenv("CABECERA_IP", "cf-connecting-ip" if os.getenv("RENDER") else "").strip().lower()


def ip_del_cliente(request: Request):
    if CONFIAR_EN_PROXY:
        # solo se acepta si de verdad es una direccion IP: asi nadie mete texto raro en los registros ni en el limitador
        for dicha in ((request.headers.get(CABECERA_IP, "") if CABECERA_IP else ""), request.headers.get("x-forwarded-for", "").split(",")[-1]):
            try:
                return str(ipaddress.ip_address(dicha.strip()))
            except ValueError:
                continue
    return request.client.host if request.client else "desconocida"


def es_https(request: Request):
    return request.url.scheme == "https" or (CONFIAR_EN_PROXY and request.headers.get("x-forwarded-proto") == "https")


def _llave(proposito):
    """Una llave distinta para cada uso, derivada del secreto maestro."""
    return hmac.new(config.SECRETO_APP.encode(), ("mcs|" + proposito).encode(), hashlib.sha256).digest()


def huella(texto, largo=10):
    """Huella con llave: no se puede revertir ni adivinar probando codigos (a diferencia de un SHA-256 simple)"""
    return hmac.new(_llave("huella"), str(texto).encode("utf-8"), hashlib.sha256).hexdigest()[:largo]


def red_del_cliente(request: Request):
    """Huella de la conexion desde la que llega un reporte (nunca la IP). En IPv6 cada casa recibe un bloque entero: se toma el
    bloque. Devuelve None en redes internas (tunel, intranet del Municipio): ahi todos comparten una direccion y no dice nada."""
    try:
        ip = ipaddress.ip_address(ip_del_cliente(request))
    except ValueError:
        return None
    if not ip.is_global:
        return None
    if ip.version == 6:
        ip = ipaddress.ip_network((ip, 56), strict=False).network_address
    return huella("red|" + str(ip), 16)


def seudonimo(participante_id):
    """Codigo que ven el equipo y las exportaciones en lugar del codigo real del celular: siempre el mismo para el mismo
    participante, pero no sirve para recuperar ni borrar nada en la app
    """
    return "P-" + huella(participante_id, 8)




def llave_sesion():
    return _llave("sesion")


# ---------- cabeceras de seguridad ----------
CABECERAS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "geolocation=(self), camera=(self), microphone=(), payment=(), usb=()",
    "X-Robots-Tag": "noindex, nofollow",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
}

# la pagina solo carga archivos de su propio sitio; los mosaicos del mapa tambien salen de este sitio (/api/v1/mapa)
CSP = ("default-src 'self'; img-src 'self' data: blob:; style-src 'self'; script-src 'self'; "
       "connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; object-src 'none'; "
       "form-action 'self'; frame-ancestors 'none'")

# ---------- CORS solo para la app instalada (Android/iOS) y solo en las rutas del participante ----------
RUTAS_APP = ("/api/v1/configuracion", "/api/v1/reportes", "/api/v1/reportes/similares", "/api/v1/mis-reportes",
             "/api/v1/encuesta", "/api/v1/salud", "/api/v1/direccion", "/api/v1/app/version")


def ruta_de_app(ruta):
    # /mis-reportes/... cubre las fotos propias y la foto de la solucion (antes de la 6.2 la app no podia pedir esta ultima)
    return ruta in RUTAS_APP or ruta == "/api/v1/mapa/atribucion" or ruta.startswith(("/api/v1/mis-datos/", "/api/v1/mis-reportes/", "/api/v1/publico/"))


def origen_permitido(origen):
    return bool(origen) and origen in config.ORIGENES_APP
