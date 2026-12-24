"""Diccionario de datos: una sola lista que usan el panel, la exportacion y la documentacion."""
from backend.config import IDS_CATEGORIAS

CAMPOS = [
    ("id", "entero", "automático", "", "Número del reporte; no se repite"),
    ("participante", "texto", "automático", "P- + 8 caracteres", "Seudónimo del participante (no es su código ni su nombre; no sirve para recuperar nada)"),
    ("recibido_en", "fecha-hora UTC", "automático", "", "Cuándo llegó al servidor (hora universal: Loja va 5 horas antes)"),
    ("fecha_dispositivo", "fecha-hora UTC", "sí", "trae zona horaria", "Momento en que la persona envió el reporte desde su celular (hora del celular), en hora universal: Loja va 5 horas antes"),
    ("fecha_loja", "texto", "automático", "AAAA-MM-DD HH:MM", "La misma fecha en hora de Loja, para leerla sin convertir (solo en el CSV)"),
    ("categoria", "texto", "sí", ", ".join(IDS_CATEGORIAS), "Tipo de problema urbano"),
    ("descripcion", "texto", "en «Otro» (o foto)", "hasta 280 caracteres, o lo que fije el Municipio", "Detalle escrito por el participante"),
    ("direccion", "texto", "automático", "máximo 200 caracteres", "Calle y barrio aproximados del punto, según OpenStreetMap (vacío si allí no hay calle conocida)"),
    ("referencia", "texto", "no", "máximo 140 caracteres", "Cómo encontrar el lugar, escrito por quien reporta (por ejemplo, frente a la escuela)"),
    ("lat", "decimal", "sí", "-90 a 90", "Latitud WGS84"),
    ("lon", "decimal", "sí", "-180 a 180", "Longitud WGS84"),
    ("precision_m", "decimal", "no", "0 a 100 000", "Precisión del GPS en metros"),
    ("plataforma", "texto", "no", "ios, android, otro", "Sistema del celular"),
    ("consentimiento", "verdadero/falso", "sí", "debe ser verdadero", "Aceptó participar"),
    ("consentimiento_version", "texto", "sí", "v + número", "Versión del aviso de privacidad que leyó y aceptó la persona. v0: el celular no la informó"),
    ("num_fotos", "entero", "automático", "0 a 5", "Cuántas fotos tiene el reporte (JPEG sin datos EXIF, hasta 500 KB cada una)"),
    ("zona", "texto", "automático", "", "Zona (parroquia urbana) que contiene la ubicación; si queda fuera, la más cercana a menos de 300 m"),
    ("ubicacion_ajustada", "verdadero/falso", "no", "", "El participante movió el pin en el mapa"),
    ("velocidad_ms", "decimal", "no", "0 a 400", "Velocidad del celular al capturar (m/s)"),
    ("gravedad", "entero", "no", "1, 2 o 3", "Solo en reportes de las versiones 5.2 y 5.3: qué tan grave lo veía la persona, de 1 (leve) a 3 (peligro). Desde la 5.4 la app ya no lo pide; vacío en los reportes nuevos"),
    ("duracion_s", "entero", "automático", "0 a 86 400", "Segundos entre elegir el tipo de problema y enviar (facilidad de uso)"),
    ("ajuste_m", "decimal", "automático", "0 o más", "Metros que la persona movió el pin respecto del GPS (0 si no lo movió)"),
    ("canal", "texto", "automático", "web, pwa, app", "Desde dónde llegó: navegador, app instalada desde el navegador (PWA) o app de Android/iOS"),
    ("version_app", "texto", "automático", "", "Versión de la app que envió el reporte"),
    ("puntaje_calidad", "decimal", "calculado", "0 a 100", "Puntaje global de calidad"),
    ("estado_calidad", "texto", "calculado", "aceptar, revisar, descartar", "Decisión del control de calidad (o del equipo)"),
    ("motivo_calidad", "texto", "calculado", "", "Por qué no quedó en «aceptar» (vacío si todo está bien)"),
    ("revisado", "verdadero/falso", "calculado", "", "Una persona del equipo decidió el estado a mano"),
    ("estado_atencion", "texto", "municipio", "nuevo, en_atencion, resuelto, no_procede", "Seguimiento de la incidencia por el operador municipal"),
    ("prioridad", "texto", "municipio", "baja, media, alta", "Prioridad de atención. La pone el sistema según cuántos reportes abiertos hay cerca (y las confirmaciones) hasta que el operador la cambia"),
    ("atencion_actualizada_en", "fecha-hora UTC", "municipio", "", "Último cambio de estado o prioridad"),
    ("principal_id", "entero", "automático", "id de otro reporte o vacío", "Si no está vacío, este reporte es del mismo problema que el reporte principal indicado (otra persona lo confirmó o la misma lo repitió). El dataset depurado trae solo los principales"),
    ("confirmaciones", "entero", "automático", "0 o más", "Cuántas personas distintas, además de quien lo reportó primero, confirmaron el problema con un reporte válido (solo en los principales)"),
    ("p_completitud", "decimal", "calculado", "0 a 1", "¿Trae los datos obligatorios y algo de texto o foto?"),
    ("p_validez", "decimal", "calculado", "0 a 1", "¿Categoría permitida y coordenadas posibles?"),
    ("p_exactitud", "decimal", "calculado", "0 a 1", "¿Dentro de las parroquias y con GPS preciso?"),
    ("p_consistencia", "decimal", "calculado", "0 a 1", "¿La fecha del celular cuadra con la de llegada?"),
    ("p_unicidad", "decimal", "calculado", "0 a 1", "¿No es un reporte repetido?"),
    ("p_oportunidad", "decimal", "calculado", "0 a 1", "¿Llegó rápido a la plataforma?"),
]


def a_markdown():
    filas = ["# Diccionario de datos", "", "| Campo | Tipo | Obligatorio | Restricción | Descripción |", "|---|---|---|---|---|"]
    filas += ["| " + " | ".join(c) + " |" for c in CAMPOS]
    return "\n".join(filas) + "\n"
