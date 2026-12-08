# Registro (logs) de cada pedido, con un identificador para seguirlo, limite de tamano y cabeceras de seguridad
import logging
import re
import time
import uuid

from fastapi import HTTPException, Request

from backend.seguridad import CABECERAS, CSP, ip_del_cliente

MAXIMO_CUERPO = 1_000_000
MAXIMO_CUERPO_IMPORTAR = 5_500_000
IDENTIFICADOR_VALIDO = re.compile(r"[A-Za-z0-9_.-]{1,40}")

registro = logging.getLogger("mcs")


def configurar_registro():
    if not logging.getLogger().handlers:
        logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    registro.setLevel(logging.INFO)


class LimiteCuerpo:
    """Corta los envios demasiado grandes. Cuenta los bytes que de verdad llegan, no solo la cabecera Content-Length:
    un envio "por trozos" (Transfer-Encoding: chunked) no trae esa cabecera y antes se saltaba el limite."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        maximo = MAXIMO_CUERPO_IMPORTAR if scope["path"] in ("/api/v1/importar", "/api/v1/validar") else MAXIMO_CUERPO
        declarado = dict(scope["headers"]).get(b"content-length", b"")
        leidos = 0

        async def recibir():
            nonlocal leidos
            mensaje = await receive()
            if mensaje["type"] == "http.request":
                leidos += len(mensaje.get("body", b""))
                if leidos > maximo:
                    raise HTTPException(status_code=413, detail="El envío es demasiado grande")
            return mensaje

        if declarado.isdigit() and int(declarado) > maximo:      # se rechaza antes de leer nada
            return await self.app(scope, _cuerpo_excedido, send)
        await self.app(scope, recibir, send)


async def _cuerpo_excedido():
    raise HTTPException(status_code=413, detail="El envío es demasiado grande")


def instalar_middleware(app):
    # el limite de tamano va PRIMERO (queda por dentro) para que su respuesta 413 tambien pase por el registro y las cabeceras
    app.add_middleware(LimiteCuerpo)

    @app.middleware("http")
    async def registrar(request: Request, siguiente):
        crudo = request.headers.get("x-request-id", "")[:40]
        # solo letras, numeros y . _ - : asi nadie puede meter saltos de linea ni texto falso en los registros
        identificador = crudo if IDENTIFICADOR_VALIDO.fullmatch(crudo) else uuid.uuid4().hex[:12]
        request.state.id_solicitud = identificador
        inicio = time.perf_counter()
        respuesta = await siguiente(request)
        milisegundos = round((time.perf_counter() - inicio) * 1000)

        respuesta.headers["X-Request-ID"] = identificador
        for nombre, valor in CABECERAS.items():
            respuesta.headers[nombre] = valor
        # HSTS: el navegador recordara usar siempre HTTPS (solo si la conexion ya es segura)
        if request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https":
            respuesta.headers["Strict-Transport-Security"] = "max-age=31536000"
        ruta = request.url.path
        if not ruta.startswith(("/docs", "/openapi.json", "/redoc")) and "content-security-policy" not in respuesta.headers:
            respuesta.headers["Content-Security-Policy"] = CSP         # (las fotos traen la suya, mas estricta)
        if ruta.startswith("/api/v1/mapa/") and respuesta.status_code == 200:
            pass                                                   # los mosaicos del mapa si se guardan en el navegador (los marca la ruta)
        elif ruta.startswith("/api/"):
            respuesta.headers["Cache-Control"] = "no-store"
        elif not ruta.startswith(("/docs", "/openapi.json", "/redoc")):
            respuesta.headers["Cache-Control"] = "no-cache"      # el navegador pregunta si cambio (ETag) antes de reusar

        rol = getattr(request.state, "rol", "-")
        registro.info("%s %s -> %s %sms rol=%s ip=%s id=%s", request.method, ruta, respuesta.status_code,
                      milisegundos, rol, ip_del_cliente(request), identificador)
        return respuesta
