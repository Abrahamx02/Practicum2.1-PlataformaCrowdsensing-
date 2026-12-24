"""Punto de entrada: arma la aplicacion."""
import os
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from starlette.middleware.gzip import GZipMiddleware

from backend import ajustes, area, base, cuentas, repositorio
from backend.config import CONFIG, HABILITAR_DOCS, MIGRAR_AL_INICIAR, RAIZ
from backend.errores import instalar_errores
from backend.registro import configurar_registro, instalar_middleware, registro
from backend.rutas_admin import router as rutas_admin
from backend.rutas_auth import router as rutas_auth
from backend.rutas_compartir import router as rutas_compartir
from backend.rutas_cuadrillas import router as rutas_cuadrillas
from backend.rutas_datos import router as rutas_datos
from backend.rutas_mapa import router as rutas_mapa
from backend.rutas_operador import router as rutas_operador
from backend.rutas_publicas import router as rutas_publicas

DESCRIPCION = """
API de **Urbánica**, la plataforma de reportes urbanos de Loja (Mobile Crowdsensing).

- **Participante** (app): sin cuenta; se identifica con la llave secreta de su celular (`token_participante` / `X-Token-Participante`).
- **Equipo**: cuenta con usuario y contraseña (`POST /api/v1/auth/ingresar`). La sesión viaja en una cookie HttpOnly;
  los cambios piden además la cabecera `X-MCS: 1`. Roles: **visualizador**, **operador** (municipio), **cuadrilla** y **administrador**.
"""


CADA_CUANTO_LIMPIAR_S = 6 * 3600
_ultima_limpieza = time.monotonic()


def _limpiar(con):
    """Lo que tiene fecha de salida: sesiones vencidas, huellas de conexion, claves malas viejas y auditoria."""
    cuentas.limpiar_sesiones(con)
    cuentas.olvidar_intentos(con)
    repositorio.olvidar_redes(con)
    repositorio.limpiar_auditoria(con, CONFIG["retencion"]["auditoria_meses"])


def _limpieza_de_rutina():
    try:
        with base.conexion() as con:
            _limpiar(con)
    except Exception as error:
        registro.warning("Limpieza pendiente: %s", str(error).splitlines()[0][:150])


def _al_encender():
    if MIGRAR_AL_INICIAR:
        try:
            aplicadas = base.aplicar_migraciones()
            if aplicadas:
                registro.info("Migraciones aplicadas: %s", ", ".join(aplicadas))
        except Exception as error:
            # si la base no esta lista, el servidor enciende igual; las migraciones se reintentan en el siguiente arranque
            registro.error("No se pudieron aplicar las migraciones: %s", str(error).splitlines()[0][:200])
    base.abrir_pool()
    try:
        with base.conexion() as con:
            ajustes.cargar(con)                     # los umbrales que el administrador cambio desde el panel
    except Exception as error:
        registro.warning("No se pudieron leer los ajustes guardados: %s", str(error).splitlines()[0][:150])
    area.contorno()                                 # queda en memoria: la primera persona que abra la app no lo espera
    try:
        with base.conexion() as con:
            for usuario, resultado in cuentas.aplicar_recuperaciones(con):   # las pendientes, y vence las viejas
                if resultado in ("restablecida", "creada"):
                    registro.warning("Recuperación de administrador aplicada desde la base de datos: cuenta %s (%s)", usuario, resultado)
        with base.conexion() as con:
            creada = cuentas.crear_admin_inicial(con)
            if creada:
                registro.info("Se creó la primera cuenta de administrador: %s (debe cambiar la clave al entrar)", creada["usuario"])
            elif not con.execute("SELECT 1 FROM usuarios LIMIT 1").fetchone():
                registro.warning("No hay cuentas: define ADMIN_USUARIO y ADMIN_CLAVE_INICIAL (12+ caracteres) y reinicia")
            _limpiar(con)
            hechos = repositorio.recalcular_calidad(con, solo_pendientes=True)["calculados"]
        if hechos:
            registro.info("Calidad calculada para %s reportes que no la tenían", hechos)
    except Exception as error:
        registro.warning("Tareas de arranque pendientes: %s", str(error).splitlines()[0][:150])


@asynccontextmanager
async def ciclo_de_vida(app):
    configurar_registro()
    _al_encender()
    registro.info("Servidor listo (versión %s)", CONFIG["version_api"])
    yield
    base.cerrar_pool()


app = FastAPI(title="Urbánica · API", version=CONFIG["version_api"], description=DESCRIPCION, lifespan=ciclo_de_vida,
              docs_url="/docs" if HABILITAR_DOCS else None, redoc_url=None, openapi_url="/openapi.json" if HABILITAR_DOCS else None)

instalar_middleware(app)


@app.middleware("http")
async def ajustes_al_dia(request, siguiente):
    """Si otro proceso del servidor cambio un ajuste, se aplica aqui tambien (mira la base cada 30 s como mucho)."""
    global _ultima_limpieza
    if ajustes.toca_revisar():
        await run_in_threadpool(ajustes.al_dia)
    if time.monotonic() - _ultima_limpieza > CADA_CUANTO_LIMPIAR_S:        # en un servidor que nunca se reinicia
        _ultima_limpieza = time.monotonic()
        await run_in_threadpool(_limpieza_de_rutina)
    return await siguiente(request)
app.add_middleware(GZipMiddleware, minimum_size=1000)    # respuestas grandes (CSV, listas) viajan comprimidas
instalar_errores(app)

for router in (rutas_publicas, rutas_auth, rutas_compartir, rutas_mapa, rutas_datos, rutas_operador, rutas_cuadrillas, rutas_admin):
    app.include_router(router, prefix="/api/v1")

# la app del participante (carpeta frontend) se entrega en la direccion principal y el panel en /panel/; va siempre al final
app.mount("/", StaticFiles(directory=os.path.join(RAIZ, "frontend"), html=True), name="frontend")
