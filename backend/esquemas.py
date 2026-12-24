"""Forma de los datos que entran a la API (validaciones con pydantic)"""
import re
from datetime import date, datetime, timedelta, timezone
from typing import Annotated, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from backend.config import CONFIG, IDS_CATEGORIAS, LIMITES

MAX_FOTOS = LIMITES["max_fotos"]
LARGO_FOTO_B64 = int(LIMITES["tamano_maximo_foto_bytes"] * 4 / 3) + 100
# El largo que se puede escribir se cambia en Ajustes y lo cuida la app. El servidor acepta siempre hasta el maximo posible:
# si se rechazara por el ajuste del momento, se perderian los reportes que un celular guardo sin internet antes del cambio.
MAX_DESCRIPCION = 1000
PATRON_CODIGO = r"^[A-Za-z0-9_-]{3,40}$"
PATRON_TOKEN = r"^[A-Za-z0-9_-]{16,128}$"
ESTADOS_ATENCION = tuple(e["id"] for e in CONFIG["incidencias"]["estados"])
PRIORIDADES = tuple(p["id"] for p in CONFIG["incidencias"]["prioridades"])


def limpiar_texto(texto):
    """Quita caracteres de control (incluido el nulo, que la base de datos rechaza); deja salto de linea y tabulacion."""
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", texto).strip()


class ReporteNuevo(BaseModel):
    id_cliente: Optional[UUID] = None
    participante_id: str = Field(pattern=PATRON_CODIGO)
    categoria: str
    descripcion: str = Field(default="", max_length=MAX_DESCRIPCION)
    # 6.6: como ubicarlo sin coordenadas ("frente a la escuela", "junto a la parada"); opcional
    referencia: str = Field(default="", max_length=140)
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False)
    lon: float = Field(ge=-180, le=180, allow_inf_nan=False)
    precision_m: Optional[float] = Field(default=None, ge=0, le=100000, allow_inf_nan=False)
    fecha_dispositivo: datetime
    plataforma: Literal["ios", "android", "otro"] = "otro"
    navegador: str = Field(default="", max_length=200)
    consentimiento: bool
    # la que acepto la persona, que puede ser anterior a la vigente (un reporte guardado sin internet antes del cambio)
    consentimiento_version: Optional[str] = Field(default=None, pattern=r"^v[0-9]{1,3}$")
    # hasta 5 fotos JPEG en base64 (el servidor las revisa por dentro y les quita los metadatos)
    fotos_base64: list[str] = Field(default_factory=list, max_length=MAX_FOTOS)
    # version 4: una sola foto. Se sigue aceptando para los reportes que quedaron guardados en celulares sin internet.
    foto_base64: Optional[str] = Field(default=None, max_length=LARGO_FOTO_B64)
    ubicacion_ajustada: bool = False      # el participante movio el pin en el mapa
    velocidad_ms: Optional[float] = Field(default=None, ge=0, le=400, allow_inf_nan=False)
    # version 5.2: lo que percibe la persona y datos automaticos de contexto (todos opcionales para la API)
    gravedad: Optional[int] = Field(default=None, ge=1, le=3)            # 1 molesta, 2 dificulta el paso, 3 es un peligro
    duracion_s: Optional[int] = Field(default=None, ge=0, le=86400)      # de elegir el problema a enviar
    ajuste_m: Optional[float] = Field(default=None, ge=0, le=100000, allow_inf_nan=False)
    canal: Optional[Literal["web", "pwa", "app"]] = None
    version_app: Optional[str] = Field(default=None, pattern=r"^[0-9A-Za-z.+-]{1,20}$")
    # llave secreta de este celular: el servidor guarda solo su huella. Sin ella nadie mas puede ver ni borrar lo de este codigo.
    token_participante: Optional[str] = Field(default=None, pattern=PATRON_TOKEN)

    @field_validator("consentimiento_version")
    @classmethod
    def version_que_existe(cls, valor):
        if valor is not None and int(valor[1:]) > int(CONFIG["consentimiento"]["version"][1:]):
            raise ValueError("esa versión del aviso de privacidad no existe")
        return valor

    @field_validator("categoria")
    @classmethod
    def categoria_permitida(cls, valor):
        if valor not in IDS_CATEGORIAS:
            raise ValueError("categoría no permitida")
        return valor

    @field_validator("descripcion", "navegador", "referencia")
    @classmethod
    def sin_caracteres_raros(cls, valor):
        return limpiar_texto(valor)

    @field_validator("fotos_base64")
    @classmethod
    def fotos_de_tamano_razonable(cls, valor):
        if any(not isinstance(f, str) or len(f) > LARGO_FOTO_B64 for f in valor):
            raise ValueError("cada foto debe pesar como máximo " + str(LIMITES["tamano_maximo_foto_bytes"] // 1000) + " KB")
        return valor

    @field_validator("fecha_dispositivo")
    @classmethod
    def fecha_razonable(cls, valor):
        if valor.tzinfo is None:
            raise ValueError("la fecha debe incluir la zona horaria (por ejemplo 2026-12-14T10:00:00Z)")
        minima = datetime.fromisoformat(LIMITES["fecha_minima"]).replace(tzinfo=timezone.utc)
        maxima = datetime.now(timezone.utc) + timedelta(days=LIMITES["dias_maximos_futuro"])
        if valor < minima or valor > maxima:
            raise ValueError("la fecha está fuera del rango posible")
        return valor

    @model_validator(mode="after")
    def unir_fotos_y_revisar_otro(self):
        """La foto suelta de la version 4 pasa a la lista; nunca mas de 5 en total."""
        if self.foto_base64:
            self.fotos_base64 = [self.foto_base64] + list(self.fotos_base64)
            self.foto_base64 = None
        if len(self.fotos_base64) > MAX_FOTOS:
            raise ValueError("Máximo " + str(MAX_FOTOS) + " fotos por reporte")
        # un reporte de tipo "otro" sin texto ni foto no dice nada: se pide una de las dos cosas
        minimo = CONFIG["captura"]["min_descripcion_otro"]
        if self.categoria == "otro" and len(self.descripcion) < minimo and not self.fotos_base64:
            raise ValueError("En «Otro» cuenta qué pasa (mínimo " + str(minimo) + " letras) o agrega una foto")
        return self


class Encuesta(BaseModel):
    participante_id: str = Field(pattern=PATRON_CODIGO)
    respuestas: list[int] = Field(min_length=5, max_length=5)
    comentario: str = Field(default="", max_length=280)
    token_participante: Optional[str] = Field(default=None, pattern=PATRON_TOKEN)

    @field_validator("respuestas")
    @classmethod
    def entre_uno_y_cinco(cls, valor):
        if any(v < 1 or v > 5 for v in valor):
            raise ValueError("cada respuesta va de 1 a 5")
        return valor

    @field_validator("comentario")
    @classmethod
    def comentario_limpio(cls, valor):
        return limpiar_texto(valor)


# ---------- equipo ----------
class Ingreso(BaseModel):
    usuario: str = Field(min_length=1, max_length=40)
    clave: str = Field(min_length=1, max_length=128)


class CambioDeClave(BaseModel):
    actual: str = Field(min_length=1, max_length=128)
    nueva: str = Field(min_length=1, max_length=128)


class UsuarioNuevo(BaseModel):
    usuario: str = Field(max_length=40)
    nombre: str = Field(default="", max_length=80)
    rol: Literal["visualizador", "operador", "cuadrilla", "administrador"]
    area: str = Field(default="", max_length=60)          # solo para las cuadrillas: de que se encargan ("" = de todo)

    @field_validator("usuario")
    @classmethod
    def usuario_valido(cls, valor):
        if not re.fullmatch(r"[A-Za-z0-9._-]{3,40}", valor):
            raise ValueError("El usuario lleva de 3 a 40 letras sin tildes, números, punto, guion o guion bajo (sin espacios)")
        return valor

    @field_validator("nombre", "area")
    @classmethod
    def nombre_limpio(cls, valor):
        return " ".join(limpiar_texto(valor).split())


class CambioDeUsuario(BaseModel):
    nombre: Optional[str] = Field(default=None, max_length=80)
    rol: Optional[Literal["visualizador", "operador", "cuadrilla", "administrador"]] = None
    area: Optional[str] = Field(default=None, max_length=60)
    activo: Optional[bool] = None

    @field_validator("nombre", "area")
    @classmethod
    def nombre_limpio(cls, valor):
        return limpiar_texto(valor) if valor is not None else valor


class CambioDeAtencion(BaseModel):
    estado_atencion: Optional[Literal["nuevo", "en_atencion", "resuelto", "no_procede"]] = None
    prioridad: Optional[Literal["baja", "media", "alta"]] = None
    nota: str = Field(default="", max_length=500)
    # foto del trabajo terminado (JPEG en base64); solo se acepta si el problema queda resuelto
    foto_solucion_base64: Optional[str] = Field(default=None, max_length=LARGO_FOTO_B64)

    @field_validator("nota")
    @classmethod
    def nota_limpia(cls, valor):
        return limpiar_texto(valor)

    @model_validator(mode="after")
    def algo_cambia(self):
        if self.estado_atencion is None and self.prioridad is None and not self.nota:
            raise ValueError("Indica un estado, una prioridad o una nota")
        return self


IDS_VARIOS = Field(min_length=1, max_length=50)


class Asignacion(BaseModel):
    """Uno o varios problemas para una cuadrilla (cuenta) o para una persona sin cuenta (solo el nombre)."""
    reportes: list[Annotated[int, Field(ge=1, le=2147483647)]] = IDS_VARIOS
    cuadrilla_id: Optional[int] = Field(default=None, ge=1, le=2147483647)
    encargado: str = Field(default="", max_length=80)
    para: date
    indicacion: str = Field(default="", max_length=280)
    vistas: list[Annotated[int, Field(ge=1, le=2147483647)]] = Field(default_factory=list, max_length=50)

    @field_validator("encargado", "indicacion")
    @classmethod
    def limpio(cls, valor):
        return " ".join(limpiar_texto(valor).split())

    @model_validator(mode="after")
    def a_alguien(self):
        if (self.cuadrilla_id is None) == (not self.encargado):
            raise ValueError("Elige una cuadrilla o escribe el nombre de quien va")
        return self


class VariosReportes(BaseModel):
    reportes: list[Annotated[int, Field(ge=1, le=2147483647)]] = IDS_VARIOS


class FaltaAlgo(BaseModel):
    nota: str = Field(min_length=1, max_length=280)

    @field_validator("nota")
    @classmethod
    def limpia(cls, valor):
        valor = " ".join(limpiar_texto(valor).split())
        if not valor:
            raise ValueError("Cuenta qué falta")
        return valor


class TrabajoTerminado(BaseModel):
    nota: str = Field(default="", max_length=280)
    foto_base64: Optional[str] = Field(default=None, max_length=LARGO_FOTO_B64)

    @field_validator("nota")
    @classmethod
    def limpia(cls, valor):
        return " ".join(limpiar_texto(valor).split())


class NoSePudo(BaseModel):
    motivo: Literal["falta_material", "no_encontrado", "otra_area", "volver"]
    nota: str = Field(default="", max_length=280)

    @field_validator("nota")
    @classmethod
    def limpia(cls, valor):
        return " ".join(limpiar_texto(valor).split())


class PedidoPrimero(BaseModel):
    motivo: Literal["peligroso", "vecinos", "plazo"]


class Opinion(BaseModel):
    participante_id: str = Field(pattern=PATRON_CODIGO)
    quedo_bien: bool


class PedidoRuta(BaseModel):
    """Donde esta la persona del equipo. Va en el cuerpo (no en la direccion) para que no quede en ningun registro."""
    lat: float = Field(ge=-90, le=90, allow_inf_nan=False)
    lon: float = Field(ge=-180, le=180, allow_inf_nan=False)
    modo: Literal["auto", "pie"] = "auto"


class Decision(BaseModel):
    decision: Literal["aceptar", "revisar", "descartar", "auto"]


class ZonaNueva(BaseModel):
    nombre: str = Field(min_length=1, max_length=80)
    # geometria GeoJSON (Polygon o MultiPolygon, en grados WGS84)
    geometria: dict

    @field_validator("nombre")
    @classmethod
    def nombre_limpio(cls, valor):
        valor = limpiar_texto(valor)
        if not valor:
            raise ValueError("El nombre no puede quedar vacío")
        return valor

    @field_validator("geometria")
    @classmethod
    def es_poligono(cls, valor):
        if valor.get("type") not in ("Polygon", "MultiPolygon") or not isinstance(valor.get("coordinates"), list):
            raise ValueError("La geometría debe ser un Polygon o MultiPolygon de GeoJSON")
        return valor


class PedidoArchivo(BaseModel):
    antes_de: datetime

    @field_validator("antes_de")
    @classmethod
    def en_el_pasado(cls, valor):
        valor = valor if valor.tzinfo else valor.replace(tzinfo=timezone.utc)
        if valor > datetime.now(timezone.utc) - timedelta(days=30):
            raise ValueError("Solo se archivan datos de hace más de 30 días")
        return valor


class ConClave(BaseModel):
    """Lo que saca todos los datos de la plataforma pide la clave otra vez."""
    clave: str = Field(min_length=1, max_length=200)


class PedidoDescargaArchivo(PedidoArchivo, ConClave):
    pass


class PedidoPurga(PedidoArchivo):
    archivo_id: int = Field(ge=1, le=2147483647)
    confirmacion: Literal["BORRAR"]


class ReglasCalidad(BaseModel):
    """Umbrales y pesos de la calidad que el equipo de datos cambia desde Calidad. Los pesos pueden venir en cualquier escala
    (por ejemplo, porcentajes): se reparten para que sumen 1. La validez no puede quedar en cero (sin ella entra cualquier dato)."""
    minimo_aceptar: int = Field(ge=50, le=100)
    minimo_revisar: int = Field(ge=0, le=99)
    pesos: dict[str, float]

    @field_validator("pesos")
    @classmethod
    def seis_pesos(cls, valor):
        esperadas = {"completitud", "validez", "exactitud", "consistencia", "unicidad", "oportunidad"}
        if set(valor) != esperadas:
            raise ValueError("faltan pesos o sobran: deben ser los de las seis dimensiones")
        if any(not (0 <= v <= 100) for v in valor.values()):
            raise ValueError("cada peso va de 0 a 100")
        if sum(valor.values()) <= 0:
            raise ValueError("al menos una dimensión tiene que pesar algo")
        return valor

    @model_validator(mode="after")
    def umbrales_en_orden(self):
        if self.minimo_revisar >= self.minimo_aceptar:
            raise ValueError("el puntaje para revisión tiene que ser menor que el de aceptar")
        return self

    def pesos_normalizados(self):
        total = sum(self.pesos.values())
        nombres = list(self.pesos)
        salida = {d: round(self.pesos[d] / total, 4) for d in nombres}
        # el redondeo puede dejar 0,9999: la diferencia va a la dimension con mas peso
        mayor = max(nombres, key=lambda d: salida[d])
        salida[mayor] = round(salida[mayor] + 1 - sum(salida.values()), 4)
        return salida
