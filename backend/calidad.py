"""Evaluacion de calidad de cada reporte: seis dimensiones, puntaje de 0 a 100 y estado (aceptar, revisar, descartar).
Corre dentro del servidor al llegar cada reporte, asi el panel muestra el puntaje enseguida.
Base: Wang y Strong (1996), Batini et al. (2009) e ISO 19157-1. Los umbrales y pesos se leen de configuracion.json.
"""
import math
from datetime import timedelta

from backend.config import CONFIG, IDS_CATEGORIAS

ZONA = CONFIG["zona"]
CAL = CONFIG["calidad"]
PESOS = CAL["pesos"]
CONFIANZA = CONFIG["confianza"]

AVALANCHA = "muchos celulares nuevos en la misma conexión"
DIMENSIONES = ("completitud", "validez", "exactitud", "consistencia", "unicidad", "oportunidad")


def distancia_m(lat1, lon1, lat2, lon2):
    """Haversine: distancia entre dos puntos en metros."""
    f1, f2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((f2 - f1) / 2) ** 2 + math.cos(f1) * math.cos(f2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(a))


def dentro_de_zona(lat, lon):
    """Solo cuando no hay zonas cargadas: el rectangulo de configuracion.json."""
    return ZONA["lat_min"] <= lat <= ZONA["lat_max"] and ZONA["lon_min"] <= lon <= ZONA["lon_max"]


def senales(r, anterior=None, recientes=0, descartes=0):
    """Avisos de confianza (no cambian el puntaje; impiden aceptar solos y piden que una persona lo mire).
    anterior: el reporte previo del mismo participante; recientes: cuantos envio en los ultimos minutos;
    descartes: cuantos reportes suyos descarto el equipo a mano en los ultimos dias."""
    avisos = []
    if CONFIANZA["descartes_para_revisar"] and descartes >= CONFIANZA["descartes_para_revisar"]:
        avisos.append("varios reportes suyos descartados")
    if r.get("red_dudosa"):
        avisos.append(AVALANCHA)
    if CONFIANZA["foto_obligatoria"] and r["categoria"] in CONFIANZA["foto_tipos"] and not r["tiene_foto"]:
        avisos.append("falta la foto")
    if r.get("ubicacion_ajustada"):
        avisos.append("ubicación puesta a mano")
    if (r.get("velocidad_ms") or 0) > CAL["velocidad_reporte_ms"]:
        avisos.append("enviado en movimiento")
    if anterior is not None and r["fecha_dispositivo"] is not None:
        metros = distancia_m(anterior["lat"], anterior["lon"], r["lat"], r["lon"])
        segundos = max(1.0, (r["fecha_dispositivo"] - anterior["fecha_dispositivo"]).total_seconds())
        if metros >= CAL["salto_minimo_m"] and metros / segundos > CAL["velocidad_maxima_ms"]:
            avisos.append("salto imposible entre reportes")
    if recientes >= CAL["rafaga_max"]:
        avisos.append("ráfaga de reportes")
    if r["lat"] is not None and r["lon"] is not None and round(r["lat"], 2) == r["lat"] and round(r["lon"], 2) == r["lon"]:
        avisos.append("coordenadas redondeadas")
    if r["precision_m"] is not None and r["precision_m"] < 1:
        avisos.append("precisión sospechosa")
    return avisos


def evaluar(r, duplicado=False, anterior=None, recientes=0, confirma=None, descartes=0):
    """R: dict con categoria, lat, lon, precision_m, fecha_dispositivo, recibido_en, descripcion, tiene_foto
    (y, si los hay, ubicacion_ajustada, velocidad_ms y en_zona: si cae en una parroquia o a menos de 300 m de una).
    duplicado: la misma persona ya mando este reporte hace pocos minutos (doble envio): se descarta.
    confirma: "otra_persona" si otra persona ya habia reportado este problema y sigue abierto (es un dato valido que lo
    confirma, pero no es un problema nuevo: unicidad a medias y en el dataset depurado cuenta dentro del principal);
    "misma_persona" si es la misma persona que vuelve a reportar su propio problema mas tarde."""
    faltan = not r["categoria"] or r["lat"] is None or r["lon"] is None or r["fecha_dispositivo"] is None
    tiene_texto = bool((r["descripcion"] or "").strip()) or bool(r["tiene_foto"])
    precision = r["precision_m"]

    valida = (r["categoria"] in IDS_CATEGORIAS and r["lat"] is not None and r["lon"] is not None
              and -90 <= r["lat"] <= 90 and -180 <= r["lon"] <= 180)
    en_zona = r.get("en_zona")
    fuera_zona = (not faltan) and not (dentro_de_zona(r["lat"], r["lon"]) if en_zona is None else en_zona)
    baja_precision = precision is None or precision > CAL["precision_maxima_m"]

    fecha_mala = False
    demora_min = 0.0
    if not faltan:
        diferencia = r["recibido_en"] - r["fecha_dispositivo"]
        demora_min = diferencia.total_seconds() / 60
        fecha_futura = diferencia < -timedelta(minutes=CAL["minutos_futuro_tolerado"])
        fecha_vieja = diferencia > timedelta(days=CAL["dias_demora_maxima"])
        fecha_mala = fecha_futura or fecha_vieja

    p = {
        "completitud": 0.0 if faltan else (1.0 if tiene_texto else 0.5),
        "validez": 1.0 if valida else 0.0,
        "exactitud": 0.0,
        "consistencia": 0.0 if (faltan or fecha_mala) else 1.0,
        "unicidad": 0.0 if duplicado else (0.5 if confirma else 1.0),
        "oportunidad": 0.0,
    }
    if not faltan and not fuera_zona and precision is not None:
        if precision <= CAL["precision_maxima_m"]:
            p["exactitud"] = 1.0
        elif precision <= CAL["precision_media_m"]:
            p["exactitud"] = 0.5
    if not faltan:
        if demora_min <= CAL["oportunidad_buena_min"]:
            p["oportunidad"] = 1.0
        elif demora_min <= CAL["oportunidad_aceptable_min"]:
            p["oportunidad"] = 0.5

    puntaje = round(100 * sum(PESOS[d] * p[d] for d in DIMENSIONES), 1)
    estado = "descartar"
    if puntaje >= CAL["minimo_revisar"]:
        estado = "revisar"
    if puntaje >= CAL["minimo_aceptar"] and not faltan and not baja_precision:
        estado = "aceptar"
    if fuera_zona and CAL["fuera_de_area"] == "revisar":                  # el Municipio prefiere que lo mire una persona
        estado = "revisar"
        fuera_descarta = False
    else:
        fuera_descarta = fuera_zona
    if duplicado or fuera_descarta or fecha_mala or faltan or not valida:     # problemas graves
        estado = "descartar"

    avisos = senales(r, anterior, recientes, descartes)
    if avisos and estado == "aceptar":
        estado = "revisar"            # con un aviso de confianza, una persona del equipo debe mirarlo

    motivos = []
    if duplicado:
        motivos.append("duplicado")
    elif confirma == "otra_persona":
        motivos.append("confirma otro reporte")
    elif confirma:
        motivos.append("repite un reporte propio")
    if fuera_zona:
        motivos.append("fuera de la zona")
    if fecha_mala:
        motivos.append("fecha incoherente")
    if faltan:
        motivos.append("faltan datos")
    elif not tiene_texto:
        motivos.append("sin descripción ni foto")
    if baja_precision:
        motivos.append("baja precisión")
    motivos.extend(avisos)
    return {"puntaje": puntaje, "estado": estado, "motivo": ", ".join(motivos), "dimensiones": p, "avisos": avisos}
