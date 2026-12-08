# "Validacion v1": evalua la calidad de un CSV SIN guardar nada en la base. Es la version de los scripts de validacion
# que pide la ruta de trabajo (dataset sintetico + validacion), pero dentro del panel: usa exactamente las mismas reglas
# que el servidor (backend/calidad.py), asi el resultado coincide con lo que veria un reporte real.
import csv
import io
import uuid
from datetime import datetime, timezone

from pydantic import ValidationError

from backend import calidad, ejemplos
from backend.esquemas import ReporteNuevo

MAXIMO_FILAS = 5000
COLUMNAS_SINTETICO = ["id_cliente", "participante_id", "categoria", "descripcion", "lat", "lon", "precision_m", "fecha_dispositivo",
                      "recibido_en", "plataforma", "navegador", "consentimiento", "consentimiento_version"]


def dataset_sintetico_csv(cantidad, semilla=None):
    salida = io.StringIO()
    escritor = csv.DictWriter(salida, fieldnames=COLUMNAS_SINTETICO)
    escritor.writeheader()
    for datos, recibido in ejemplos.generar(cantidad, semilla):
        fila = datos.model_dump(mode="json")
        fila["recibido_en"] = recibido.isoformat()
        escritor.writerow({c: fila.get(c) for c in COLUMNAS_SINTETICO})
    return salida.getvalue()


def _fecha(texto):
    fecha = datetime.fromisoformat(texto.strip().replace("Z", "+00:00"))
    return fecha if fecha.tzinfo else fecha.replace(tzinfo=timezone.utc)


def validar_csv(texto):
    lector = csv.DictReader(io.StringIO(texto))
    ahora = datetime.now(timezone.utc)
    validas, resultado = [], []
    for numero, fila in enumerate(lector, start=2):               # la fila 1 es el encabezado
        if numero - 1 > MAXIMO_FILAS:
            raise ValueError("El archivo tiene más de " + str(MAXIMO_FILAS) + " filas")
        limpio = {k: (v if v != "" else None) for k, v in fila.items() if k}
        limpio.setdefault("id_cliente", None)
        try:
            datos = ReporteNuevo(**{k: v for k, v in limpio.items() if k in ReporteNuevo.model_fields and v is not None})
            recibido = _fecha(limpio["recibido_en"]) if limpio.get("recibido_en") else ahora
        except (ValidationError, ValueError) as error:
            campo = error.errors()[0]["loc"][-1] if isinstance(error, ValidationError) and error.errors() else "fecha"
            resultado.append({"fila": numero, "categoria": limpio.get("categoria") or "", "puntaje": 0, "estado": "descartar",
                              "motivo": "formato inválido: revisa el campo «" + str(campo) + "»"})
            continue
        validas.append({"id": numero, "participante_id": datos.participante_id, "categoria": datos.categoria, "lat": datos.lat, "lon": datos.lon,
                        "precision_m": datos.precision_m, "fecha_dispositivo": datos.fecha_dispositivo, "recibido_en": recibido,
                        "descripcion": datos.descripcion, "tiene_foto": False, "ubicacion_ajustada": False, "velocidad_ms": datos.velocidad_ms})
    validas.sort(key=lambda r: (r["fecha_dispositivo"], r["id"]))
    duplicados = calidad.marcar_duplicados(validas)
    por_participante, ventana = {}, calidad.CAL["rafaga_minutos"] * 60
    dimensiones = {d: [] for d in calidad.DIMENSIONES}
    for r in validas:
        previos = por_participante.setdefault(r["participante_id"], [])
        recientes = sum(1 for p in previos if (r["fecha_dispositivo"] - p["fecha_dispositivo"]).total_seconds() <= ventana)
        e = calidad.evaluar(r, r["id"] in duplicados, previos[-1] if previos else None, recientes)
        previos.append(r)
        for d in calidad.DIMENSIONES:
            dimensiones[d].append(e["dimensiones"][d])
        resultado.append({"fila": r["id"], "categoria": r["categoria"], "puntaje": e["puntaje"], "estado": e["estado"], "motivo": e["motivo"]})
    resultado.sort(key=lambda x: x["fila"])
    por_estado, motivos = {"aceptar": 0, "revisar": 0, "descartar": 0}, {}
    for x in resultado:
        por_estado[x["estado"]] = por_estado.get(x["estado"], 0) + 1
        for m in filter(None, (x["motivo"] or "").split(", ")):
            motivos[m] = motivos.get(m, 0) + 1
    medias = {d: (round(sum(v) / len(v), 3) if v else None) for d, v in dimensiones.items()}
    return {"total": len(resultado), "por_estado": por_estado, "puntaje_medio": round(sum(x["puntaje"] for x in resultado) / len(resultado), 1) if resultado else None,
            "dimension_media": medias, "motivos": dict(sorted(motivos.items(), key=lambda kv: -kv[1])), "filas": resultado}
