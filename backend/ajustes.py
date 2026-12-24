"""Ajustes del sistema que el administrador cambia desde el panel (Sistema -> Ajustes), sin tocar configuracion.json.

Que no se pueda romper nada desde aqui es parte del diseno:
- Solo se cambia lo que esta en CATALOGO, cada ajuste con su tipo y su rango; las claves, las zonas y los ids quedan fuera.
- Los ajustes que dependen de otro se revisan juntos (_revisar_juntos). Si algo no cuadra no se guarda nada.
- Ningun ajuste borra ni cambia reportes: los umbrales valen para lo que llega desde ese momento (o al recalcular).
- Lo guardado se vuelve a revisar al leerlo (_sanear): un valor viejo o puesto a mano en la base que ya no sirve se ignora
  y vale el de configuracion.json, asi el servidor siempre enciende con una configuracion valida.
- Cada cambio queda en la auditoria con el valor anterior y el nuevo, y se puede devolver al valor por defecto.

Los cambios se guardan en la tabla ajustes_sistema y se aplican al momento; los otros procesos los leen en menos de 30 segundos.
Se aplican sobre los mismos diccionarios que ya usan los demas modulos (se modifican en su lugar, no se reemplazan).
"""
import copy
import json
import logging
import math
import os
import re
import threading
import time
from collections import namedtuple

from backend import config

# tipo: entero | decimal | si_no | opcion (minimo = opciones) | texto (minimo = patron o None, maximo = largo)
# cero: si no es None, el valor 0 tambien se acepta y significa eso ("Siempre", "Todos"...)
# cuidado: por que conviene pensarlo dos veces (el panel lo muestra y pide confirmar)
Ajuste = namedtuple("Ajuste", "clave grupo nombre ayuda tipo minimo maximo unidad cero cuidado", defaults=("", None, ""))


def _a(clave, grupo, nombre, ayuda, tipo, minimo=None, maximo=None, unidad="", cero=None, cuidado=""):
    return Ajuste(clave, grupo, nombre, ayuda, tipo, minimo, maximo, unidad, cero, cuidado)


_MUNICIPIO, _TIPOS, _EQUIPO = "Avisos y contacto", "Tipos de problema", "Qué puede hacer cada rol"
_PLAZOS, _AVISOS, _CUADRILLAS = "Plazo para cada tipo", "Cuándo avisar en la Bandeja", "Cuadrillas"
_GENTE, _CONFIANZA = "Lo que ve la gente", "Confianza en los reportes"
_BANDEJA, _CONCURRIDA = "Bandeja y problemas repetidos", "Prioridad automática"
_CALIDAD, _PESOS = "Calidad de los datos", "Peso de cada dimensión"
_APP, _MAPA, _CUENTAS = "Al reportar (la app)", "Mapa público", "Cuentas y sesiones"
_LIMITES, _ESPACIO = "Límites contra abuso", "Datos antiguos y espacio"
TELEFONO = r"[0-9+*# ()-]{0,20}"

CATALOGO = [
    _a("municipio.aviso", _MUNICIPIO, "Aviso para la ciudadanía", "Se muestra arriba en la app, por ejemplo por un feriado o un mantenimiento. Vacío = sin aviso.", "texto", None, 200),
    _a("municipio.telefono_emergencias", _MUNICIPIO, "Teléfono de emergencias", "La app recuerda llamar a este número si hay peligro inmediato.", "texto", TELEFONO, 20),
    _a("municipio.contacto", _MUNICIPIO, "Contacto del Municipio", "Correo, teléfono u oficina que aparece en Ayuda. Vacío = no se muestra.", "texto", None, 120),
    _a("metas.porcentaje_resueltos", _MUNICIPIO, "Meta: problemas resueltos", "Porcentaje que el Municipio se propone resolver.", "entero", 10, 100, "%"),
]
for _c in config.ORIGINAL["categorias"]:
    CATALOGO.append(_a("plazos." + _c["id"], _PLAZOS, _c["nombre"], "", "entero", 1, 180, "días"))
CATALOGO += [
    _a("avisos.dias_antes", _AVISOS, "Avisar antes de que venza", "Aparece «vence en 2 días» en la fila.", "entero", 1, 15, "días", cero="No avisar"),
    _a("avisos.vencido_sube_alta", _AVISOS, "Al vencer, sube a prioridad alta", "Una sola vez: si después alguien la baja, se queda así.", "si_no"),
    _a("avisos.sin_tocar_dias", _AVISOS, "Nadie lo ha tocado en", "Lo avisa aunque todavía no haya vencido.", "entero", 1, 90, "días", cero="No avisar"),
    _a("avisos.juntos_minimo", _AVISOS, "Muchos avisos juntos", "Del mismo tipo y en la misma parroquia. Sirve en lluvias fuertes o apagones.", "entero", 3, 200, "avisos", cero="No avisar"),
    _a("avisos.juntos_horas", _AVISOS, "Muchos avisos juntos: tiempo", "…en estas últimas horas.", "entero", 1, 48, "horas"),

    _a("cuadrillas.activo", _CUADRILLAS, "Usar cuadrillas", "Apagado: la Bandeja funciona sin asignar a nadie, como antes.", "si_no"),
    _a("cuadrillas.lugares_por_dia", _CUADRILLAS, "Lugares por cuadrilla al día", "Al pasarse avisa, pero deja asignar.", "entero", 1, 40, "lugares"),
    _a("cuadrillas.sin_novedades_dias", _CUADRILLAS, "Sin novedades, vuelve a la Bandeja en", "Se cuentan desde el día en que tenía que ir.", "entero", 1, 30, "días", cero="Nunca"),
    _a("cuadrillas.foto_al_terminar", _CUADRILLAS, "Foto al terminar", "«Exigir» no deja marcarlo como terminado sin una foto de cómo quedó.", "opcion", ["pedir", "exigir"]),
    _a("cuadrillas.quien_cierra", _CUADRILLAS, "Quién cierra el caso", "Si cierra el operador, lo terminado pasa primero a «Por confirmar».", "opcion", ["operador", "cuadrilla"]),
    _a("cuadrillas.pedidos_primero", _CUADRILLAS, "Pedidos del visualizador", "Cuántos casos puede poner primero a la vez.", "entero", 1, 50, "casos", cero="Ninguno"),

    _a("gente.decir_tiempo", _GENTE, "Decir cuánto suele tardar", "Solo cuando ya hay 10 casos resueltos o más de ese tipo.", "si_no"),
    _a("gente.reabrir_personas", _GENTE, "«Sigue igual» reabre el caso con", "Si lo reportaron menos personas, basta con que lo digan todas ellas.", "entero", 1, 20, "personas", cero="Nunca"),
    _a("gente.reabrir_dias", _GENTE, "Se puede reabrir durante", "Desde que se marcó como resuelto.", "entero", 1, 90, "días"),

    _a("confianza.vecinos_aceptan", _CONFIANZA, "Un dudoso se acepta solo con", "Vecinos distintos que confirman lo mismo.", "entero", 1, 20, "vecinos", cero="Nunca"),
    _a("confianza.descartes_para_revisar", _CONFIANZA, "Revisar a quien ya tuvo", "Reportes que el equipo descartó a mano; los que envíe después los mira una persona.", "entero", 1, 50, "descartes", cero="No revisar"),
    _a("confianza.descartes_dias", _CONFIANZA, "Revisar a quien ya tuvo: tiempo", "…en estos últimos días.", "entero", 1, 365, "días"),
    _a("confianza.por_red", _CONFIANZA, "Vecinos que cuentan por conexión", "Para subir la prioridad o aceptar un dudoso. Evita que una sola persona se haga pasar por muchas.", "entero", 1, 50, "vecinos", cero="Sin tope"),
    _a("confianza.nuevos_por_red", _CONFIANZA, "Revisar si llegan juntos más de", "Celulares nuevos en una hora desde la misma conexión. No se rechaza nada: lo mira una persona.", "entero", 3, 200, "celulares", cero="No revisar"),
    _a("confianza.foto_obligatoria", _CONFIANZA, "Foto obligatoria para baches y basura", "La app no deja enviarlos sin foto. En «Otro» siguen valiendo la foto o el texto.", "si_no"),
]
for _c in config.ORIGINAL["categorias"]:
    if _c["id"] != "otro":              # «Otro» queda siempre: asi la app nunca se queda sin un tipo que elegir
        CATALOGO.append(_a("tipos." + _c["id"] + ".activo", _TIPOS, _c["nombre"], "Se puede elegir en la app. Al apagarlo, los reportes que ya existen no cambian.", "si_no"))
    CATALOGO.append(_a("tipos." + _c["id"] + ".atiende", _TIPOS, _c["nombre"] + ": quién lo atiende",
                       "Área o empresa responsable; sale en el detalle y en el informe.", "texto", None, 60))
CATALOGO += [
    _a("equipo.visualizador_decide_calidad", _EQUIPO, "El visualizador revisa los datos dudosos", "Acepta o descarta a mano lo que quedó «Por revisar». Apagado: vale solo el cálculo automático.", "si_no"),
    _a("equipo.visualizador_ajusta_calidad", _EQUIPO, "El visualizador ajusta los umbrales de calidad",
       "Encendido: puede mover puntajes y pesos en Calidad. Apagado: solo los ve, y se cambian desde aquí.", "si_no"),
    _a("equipo.visualizador_exporta", _EQUIPO, "El visualizador descarga los datos", "Excel, CSV, GeoJSON y paquete completo (siempre con seudónimos).", "si_no"),
    _a("equipo.visualizador_ve_fotos", _EQUIPO, "El visualizador ve las fotos", "Apagado: solo las ve el operador municipal.", "si_no"),
    _a("equipo.operador_decide_calidad", _EQUIPO, "El operador también revisa la calidad del dato", "Apagado (recomendado): se ocupa solo de atender los problemas y no ve puntajes.", "si_no"),

    _a("incidencias.dias_bandeja", _BANDEJA, "Cerrados que muestra la Bandeja", "Los de estos últimos días; también es el período inicial del Informe. Lo que sigue abierto se ve siempre.", "entero", 7, 730, "días", cero="Todos"),
    _a("incidencias.agrupar_distancia_m", _BANDEJA, "Mismo problema: distancia", "Un reporte del mismo tipo así de cerca de un problema abierto se suma como apoyo.", "entero", 5, 100, "m"),
    _a("incidencias.agrupar_dias", _BANDEJA, "Mismo problema: tiempo", "Se suma a problemas abiertos de estos últimos días.", "entero", 1, 730, "días", cero="Siempre, mientras siga abierto"),
    _a("incidencias.nota_al_cerrar", _BANDEJA, "Al cerrar un problema sin foto ni nota", "«Exigir» no deja marcarlo como resuelto o «no procede» sin explicar qué se hizo.", "opcion", ["recordar", "exigir"]),

    _a("incidencias.prioridad_alta_desde_confirmaciones", _CONCURRIDA, "Sube a alta por apoyos", "Personas distintas que reportan el mismo problema.", "entero", 2, 100, "personas", cero="Nunca"),
    _a("prioridad.radio_m", _CONCURRIDA, "Reportes cerca: distancia", "Se cuentan los reportes abiertos a esta distancia…", "entero", 20, 1000, "m"),
    _a("prioridad.dias", _CONCURRIDA, "Reportes cerca: tiempo", "…de estos días.", "entero", 1, 365, "días", cero="Todo el tiempo"),
    _a("prioridad.media_desde", _CONCURRIDA, "Reportes cerca: sube a media", "", "entero", 2, 200, "reportes"),
    _a("prioridad.alta_desde", _CONCURRIDA, "Reportes cerca: sube a alta", "", "entero", 3, 500, "reportes"),
    _a("zona_concurrida.radio_m", _CONCURRIDA, "Lugar concurrido: distancia", "Personas distintas que reportan a esta distancia…", "entero", 10, 500, "m"),
    _a("zona_concurrida.minutos", _CONCURRIDA, "Lugar concurrido: tiempo", "…en estos minutos (1440 = un día)…", "entero", 5, 43200, "min", cero="Todo el tiempo"),
    _a("zona_concurrida.minimo", _CONCURRIDA, "Lugar concurrido: personas", "…y desde este número la app avisa que ya hay muchos reportes allí.", "entero", 2, 200, "personas"),
    _a("zona_concurrida.subir_a_alta", _CONCURRIDA, "Lugar concurrido sube a alta", "Muchas personas reportando a la vez en un punto suele ser algo urgente.", "si_no"),

    _a("calidad.fuera_de_area", _CALIDAD, "Reportes fuera de las parroquias", "«Descartar» los guarda sin pasarlos a la bandeja; «Revisar» deja que una persona decida.", "opcion", ["descartar", "revisar"]),
    _a("calidad.minimo_aceptar", _CALIDAD, "Se acepta solo desde", "Desde este puntaje el reporte no necesita revisión.", "entero", 50, 100, "puntos"),
    _a("calidad.minimo_revisar", _CALIDAD, "Va a revisión desde", "Entre este y el anterior lo mira una persona; por debajo se descarta.", "entero", 0, 99, "puntos"),
    _a("calidad.precision_maxima_m", _CALIDAD, "GPS bueno hasta", "Con esta precisión o mejor, la ubicación cuenta como exacta.", "entero", 10, 200, "m"),
    _a("calidad.precision_media_m", _CALIDAD, "GPS aceptable hasta", "Más allá, la ubicación se considera poco confiable.", "entero", 15, 500, "m"),
    _a("calidad.distancia_duplicado_m", _CALIDAD, "Doble envío: distancia", "La misma persona, el mismo tipo y así de cerca cuenta como repetido…", "entero", 5, 100, "m"),
    _a("calidad.minutos_duplicado", _CALIDAD, "Doble envío: tiempo", "…si pasa dentro de estos minutos.", "entero", 1, 1440, "min"),
    _a("calidad.rafaga_max", _CALIDAD, "Muchos envíos seguidos", "Si una persona manda esta cantidad…", "entero", 3, 50, "reportes"),
    _a("calidad.rafaga_minutos", _CALIDAD, "Muchos envíos: tiempo", "…en estos minutos, una persona del equipo los revisa.", "entero", 1, 60, "min"),
    _a("calidad.velocidad_maxima_ms", _CALIDAD, "Velocidad imposible", "Si entre dos reportes la persona se habría movido más rápido que esto, se revisa.", "decimal", 10, 100, "m/s"),
    _a("calidad.pesos.completitud", _PESOS, "Completitud", "Los seis pesos deben sumar 1. Es más fácil moverlos desde Calidad.", "decimal", 0, 1),
    _a("calidad.pesos.validez", _PESOS, "Validez", "", "decimal", 0, 1),
    _a("calidad.pesos.exactitud", _PESOS, "Exactitud", "", "decimal", 0, 1),
    _a("calidad.pesos.consistencia", _PESOS, "Consistencia", "", "decimal", 0, 1),
    _a("calidad.pesos.unicidad", _PESOS, "Unicidad", "", "decimal", 0, 1),
    _a("calidad.pesos.oportunidad", _PESOS, "Oportunidad", "", "decimal", 0, 1),

    _a("captura.precision_objetivo_m", _APP, "Precisión que busca el GPS", "La app sigue afinando hasta llegar a esto.", "entero", 5, 100, "m"),
    _a("captura.precision_aceptable_m", _APP, "Precisión aceptable", "Con esto la app muestra la ubicación como buena.", "entero", 20, 300, "m"),
    _a("captura.espera_gps_s", _APP, "Espera máxima del GPS", "Después se usa la mejor lectura que haya.", "entero", 5, 60, "s"),
    _a("captura.max_descripcion", _APP, "Largo de la descripción", "Caracteres que se pueden escribir.", "entero", 80, 1000, "caracteres"),
    _a("captura.max_fotos", _APP, "Fotos por reporte", "0 = la app no pide fotos.", "entero", 0, 5, "fotos"),

    _a("mapa_publico.activo", _MAPA, "Mapa público encendido", "Muestra la pestaña «Ciudad» y la página /mapa con los problemas aceptados.", "si_no"),
    _a("mapa_publico.dias", _MAPA, "Período que se ve al abrir", "", "opcion", [30, 90, 365, 0], None, "días"),
    _a("mapa_publico.redondeo_m", _MAPA, "Redondeo de las ubicaciones", "Los puntos se mueven a una cuadrícula de este tamaño para que no se sepa de qué casa salió el reporte.", "entero", 50, 500, "m"),
    _a("mapa.estilo_claro", _MAPA, "Estilo del mapa en modo claro", "Voyager tiene color (parques, ríos, avenidas); Positron es gris y deja resaltar más los puntos. De noche el mapa siempre es el mismo.", "opcion", ["voyager", "positron"]),

    _a("cuentas.sesion_horas", _CUENTAS, "Duración de la sesión", "Después hay que volver a entrar.", "entero", 1, 24, "horas"),
    _a("cuentas.inactividad_minutos", _CUENTAS, "Cierre por inactividad", "No puede durar más que la sesión.", "entero", 10, 480, "min"),
    _a("cuentas.intentos_max", _CUENTAS, "Intentos de clave", "Claves equivocadas seguidas antes de bloquear la cuenta.", "entero", 3, 10, "intentos"),
    _a("cuentas.bloqueo_minutos", _CUENTAS, "Tiempo de bloqueo", "", "entero", 5, 120, "min"),
    _a("cuentas.clave_minima", _CUENTAS, "Largo mínimo de las claves nuevas", "Las claves actuales siguen sirviendo.", "entero", 12, 32, "caracteres"),

    _a("limites.reportes_por_minuto_por_participante", _LIMITES, "Reportes por minuto por persona", "", "entero", 3, 30, "reportes"),
    _a("limites.reportes_por_minuto_por_ip", _LIMITES, "Reportes por minuto por red", "Amplio: en la universidad o con datos móviles mucha gente comparte la misma red.", "entero", 20, 600, "reportes"),
    _a("limites.celulares_nuevos_por_hora_por_ip", _LIMITES, "Celulares nuevos por hora por red", "Los que reportan por primera vez. A los que pasan de aquí, su app les guarda el reporte y lo reintenta sola.", "entero", 20, 5000, "celulares"),
    _a("limites.consultas_por_minuto_por_ip", _LIMITES, "Consultas por minuto por red", "", "entero", 60, 1200, "consultas"),
    _a("limites.logins_por_minuto_por_ip", _LIMITES, "Ingresos al panel por minuto por red", "", "entero", 5, 60, "intentos"),

    _a("retencion.fotos_meses", _ESPACIO, "Guardar fotos y reportes", "Después se pueden archivar desde Datos. Nada se borra solo.", "entero", 6, 240, "meses", cero="Siempre"),
    _a("retencion.auditoria_meses", _ESPACIO, "Guardar la auditoría", "Lo más antiguo se borra solo.", "entero", 12, 240, "meses", cero="Siempre",
       cuidado="Al bajar este número se borran registros de auditoría antiguos la próxima vez que el servidor se reinicie."),
    _a("retencion.sesiones_dias", _ESPACIO, "Guardar sesiones cerradas", "", "entero", 7, 365, "días"),
    _a("capacidad.aviso_porcentaje", _ESPACIO, "Aviso de espacio desde", "Uso de la base de datos que muestra un aviso.", "entero", 30, 95, "%"),
    _a("capacidad.alerta_porcentaje", _ESPACIO, "Alerta de espacio desde", "", "entero", 40, 98, "%"),
]
POR_CLAVE = {c.clave: c for c in CATALOGO}
REVISAR_CADA_S = 30

_candado = threading.Lock()
_estado = {"guardados": {}, "marca": None, "revisado": 0.0}


log = logging.getLogger("urbanica.ajustes")
_CONTROL = re.compile(r"[\x00-\x1f\x7f\u2028\u2029\u202a-\u202e\u2066-\u2069]")


class AjusteInvalido(ValueError):
    pass


def _leer(d, clave):
    for parte in clave.split("."):
        d = d[parte]
    return d


def _poner(d, clave, valor):
    partes = clave.split(".")
    for parte in partes[:-1]:
        d = d.setdefault(parte, {})
    d[partes[-1]] = valor


def _fundir(destino, origen):
    """Copia origen sobre destino sin reemplazar los diccionarios (otros modulos guardan referencias a ellos)."""
    for clave, valor in origen.items():
        if isinstance(valor, dict) and isinstance(destino.get(clave), dict):
            _fundir(destino[clave], valor)
        else:
            destino[clave] = copy.deepcopy(valor)


def _con(guardados):
    """La configuracion del archivo con esos ajustes encima (una copia: no toca la que esta en uso)."""
    nueva = copy.deepcopy(config.ORIGINAL)
    for clave, valor in guardados.items():
        _poner(nueva, clave, valor)
    return nueva


def valor_original(clave):
    """El valor de configuracion.json para una clave, sin lo que se cambio desde el panel."""
    return _leer(config.ORIGINAL, clave)


def _sanear(filas):
    """Lo guardado que todavia es valido. Un ajuste que ya no existe, fuera de rango o que choca con otro se ignora (y se
    anota en el registro): vale el de configuracion.json."""
    buenos = {}
    for clave, valor in filas:
        if clave not in POR_CLAVE:
            continue
        try:
            buenos[clave] = _normalizar(clave, valor)
        except AjusteInvalido as error:
            log.warning("Ajuste guardado que ya no sirve, se ignora: %s (%s)", clave, error)
    try:
        _revisar_juntos(_con(buenos))
        return buenos
    except AjusteInvalido:
        pass
    # alguna combinacion no cuadra: se agregan por grupos y se deja fuera solo el grupo que choca
    listos = {}
    for grupo in sorted({c.split(".")[0] for c in buenos}):
        candidato = {**listos, **{c: v for c, v in buenos.items() if c.split(".")[0] == grupo}}
        try:
            _revisar_juntos(_con(candidato))
            listos = candidato
        except AjusteInvalido as error:
            log.warning("Los ajustes guardados de «%s» no cuadran entre si, se ignoran: %s", grupo, error)
    return listos


def _aplicar(guardados):
    """Rehace la configuracion (archivo + lo guardado) y la deja en config.CONFIG, en su lugar."""
    nueva = _con(guardados)
    _fundir(config.CONFIG, {g: nueva[g] for g in {c.clave.split(".")[0] for c in CATALOGO}})
    # los limitadores guardan su maximo al crearse: se actualizan (salvo que una variable de entorno lo fije)
    from backend import seguridad
    for limitador, clave, variable in ((seguridad.limite_reportes, "reportes_por_minuto_por_ip", "LIMITE_REPORTES_POR_MINUTO"),
                                       (seguridad.limite_por_codigo, "reportes_por_minuto_por_participante", "LIMITE_REPORTES_POR_CODIGO"),
                                       (seguridad.limite_consultas, "consultas_por_minuto_por_ip", "LIMITE_CONSULTAS_POR_MINUTO"),
                                       (seguridad.limite_altas, "celulares_nuevos_por_hora_por_ip", "LIMITE_ALTAS_POR_HORA"),
                                       (seguridad.limite_logins, "logins_por_minuto_por_ip", None)):
        if not (variable and os.getenv(variable)):
            limitador.maximo = int(config.CONFIG["limites"][clave])
    with _candado:
        _estado["guardados"] = dict(guardados)


def toca_revisar():
    return time.time() - _estado["revisado"] >= REVISAR_CADA_S


def cargar(con):
    """Lee lo guardado y lo aplica (al encender y cuando otro proceso cambio algo)."""
    filas = con.execute("SELECT clave, valor FROM ajustes_sistema").fetchall()
    marca = con.execute("SELECT max(cambiado_en) FROM ajustes_sistema").fetchone()[0]
    _aplicar(_sanear(filas))
    with _candado:
        _estado["marca"], _estado["revisado"] = marca, time.time()


def al_dia():
    """Si paso el intervalo, mira si otro proceso cambio un ajuste. Barato: una consulta cada 30 s como mucho."""
    with _candado:
        if time.time() - _estado["revisado"] < REVISAR_CADA_S:
            return
        _estado["revisado"] = time.time()
    try:
        from backend.base import conexion
        with conexion() as con:
            marca = con.execute("SELECT max(cambiado_en) FROM ajustes_sistema").fetchone()[0]
            if marca != _estado["marca"]:
                cargar(con)
    except Exception:
        log.debug("Ajustes: sin base por ahora, se sigue con lo que hay")


def listar():
    with _candado:
        guardados = dict(_estado["guardados"])
    salida = []
    for a in CATALOGO:
        item = {"clave": a.clave, "grupo": a.grupo, "nombre": a.nombre, "ayuda": a.ayuda, "tipo": a.tipo, "unidad": a.unidad,
                "valor": _leer(config.CONFIG, a.clave), "por_defecto": valor_original(a.clave), "cambiado": a.clave in guardados}
        if a.tipo == "opcion":
            item["opciones"] = a.minimo
        elif a.tipo == "texto":
            item["largo"] = a.maximo
        elif a.tipo in ("entero", "decimal"):
            item["minimo"], item["maximo"] = a.minimo, a.maximo
        if a.cero:
            item["cero"] = a.cero
        if a.cuidado:
            item["cuidado"] = a.cuidado
        salida.append(item)
    return salida


def _normalizar(clave, valor):
    a = POR_CLAVE[clave]
    if a.tipo == "si_no":
        if not isinstance(valor, bool):
            raise AjusteInvalido(a.nombre + ": debe ser sí o no")
        return valor
    if a.tipo == "opcion":
        if isinstance(valor, bool) or valor not in a.minimo:
            raise AjusteInvalido(a.nombre + ": opción no válida")
        return valor
    if a.tipo == "texto":
        if not isinstance(valor, str):
            raise AjusteInvalido(a.nombre + ": debe ser un texto")
        valor = " ".join(_CONTROL.sub(" ", valor).split())         # una sola linea, sin caracteres de control
        if len(valor) > a.maximo:
            raise AjusteInvalido(a.nombre + ": máximo " + str(a.maximo) + " caracteres")
        if a.minimo and not re.fullmatch(a.minimo, valor):
            raise AjusteInvalido(a.nombre + ": solo números, espacios y + * # ( ) -")
        return valor
    if isinstance(valor, bool) or not isinstance(valor, (int, float)) or not math.isfinite(valor):
        raise AjusteInvalido(a.nombre + ": debe ser un número")
    if a.tipo == "entero":
        if float(valor) != int(valor):
            raise AjusteInvalido(a.nombre + ": debe ser un número entero")
        valor = int(valor)
    else:
        valor = round(float(valor), 4)
    if a.cero and valor == 0:
        return 0
    if not a.minimo <= valor <= a.maximo:
        raise AjusteInvalido(a.nombre + ": debe estar entre " + str(a.minimo) + " y " + str(a.maximo) +
                             (" (o «" + a.cero + "»)" if a.cero else ""))
    return valor


def _revisar_juntos(c):
    """Reglas que cruzan ajustes (c es la configuracion como quedaria)."""
    def v(clave):
        return _leer(c, clave)
    if v("calidad.minimo_revisar") >= v("calidad.minimo_aceptar"):
        raise AjusteInvalido("El puntaje para revisión tiene que ser menor que el puntaje para aceptar.")
    if v("calidad.precision_maxima_m") >= v("calidad.precision_media_m"):
        raise AjusteInvalido("«GPS bueno hasta» tiene que ser menor que «GPS aceptable hasta».")
    if abs(sum(c["calidad"]["pesos"].values()) - 1) > 0.001:
        raise AjusteInvalido("Los seis pesos de las dimensiones deben sumar 1 (ahora suman "
                             + str(round(sum(c["calidad"]["pesos"].values()), 3)) + ").")
    if v("prioridad.media_desde") >= v("prioridad.alta_desde"):
        raise AjusteInvalido("Los reportes cerca para subir a media tienen que ser menos que los de subir a alta.")
    if v("captura.precision_objetivo_m") > v("captura.precision_aceptable_m"):
        raise AjusteInvalido("La precisión que busca el GPS no puede ser peor que la precisión para poder seguir.")
    if v("capacidad.aviso_porcentaje") >= v("capacidad.alerta_porcentaje"):
        raise AjusteInvalido("El aviso de espacio tiene que llegar antes que la alerta.")
    if v("confianza.foto_obligatoria") and v("captura.max_fotos") == 0:
        raise AjusteInvalido("La foto no puede ser obligatoria si la app no pide fotos («Fotos por reporte» está en 0).")
    if v("cuentas.inactividad_minutos") > v("cuentas.sesion_horas") * 60:
        raise AjusteInvalido("El cierre por inactividad no puede durar más que la sesión.")
    if v("calidad.distancia_duplicado_m") > v("incidencias.agrupar_distancia_m"):
        raise AjusteInvalido("La distancia de «Doble envío» no puede ser mayor que la de «Mismo problema»: "
                             "un reporte repetido quedaría suelto, sin su reporte principal.")


def _texto(clave, valor):
    """Un valor como se lee en la auditoria."""
    a = POR_CLAVE[clave]
    if a.tipo == "si_no":
        return "sí" if valor else "no"
    if a.tipo == "texto":
        return "«" + valor + "»" if valor else "(vacío)"
    return a.cero if a.cero and valor == 0 else str(valor)


def _guardados_en_base(con):
    """Lo guardado en este momento, con un candado: dos administradores que guardan a la vez van uno despues del otro."""
    con.execute("SELECT pg_advisory_xact_lock(hashtext('mcs-ajustes'))")
    return _sanear(con.execute("SELECT clave, valor FROM ajustes_sistema").fetchall())


def revisar(cambios):
    """Los cambios con su tipo y su rango comprobados, uno por uno."""
    desconocidas = [str(k)[:40] for k in cambios if k not in POR_CLAVE]
    if desconocidas:
        raise AjusteInvalido("Ajuste desconocido: " + ", ".join(desconocidas[:3]))
    return {k: _normalizar(k, v) for k, v in cambios.items()}


def guardar(con, cambios, usuario_id):
    """Valida, guarda y aplica. cambios: {clave: valor}. Devuelve el detalle para la auditoria ("" si nada cambio)."""
    if not isinstance(cambios, dict) or not cambios:
        raise AjusteInvalido("No hay cambios.")
    limpios = revisar(cambios)
    guardados = _guardados_en_base(con)
    antes = _con(guardados)
    _revisar_juntos(_con({**guardados, **limpios}))
    limpios = {k: v for k, v in limpios.items() if _leer(antes, k) != v}
    if not limpios:
        return ""
    for clave, valor in limpios.items():
        con.execute("INSERT INTO ajustes_sistema (clave, valor, usuario_id) VALUES (%s, %s, %s) ON CONFLICT (clave) DO UPDATE "
                    "SET valor = EXCLUDED.valor, usuario_id = EXCLUDED.usuario_id, cambiado_en = now()",
                    (clave, json.dumps(valor), usuario_id))
    cargar(con)
    return "; ".join(POR_CLAVE[k].nombre + ": " + _texto(k, _leer(antes, k)) + " → " + _texto(k, v) for k, v in limpios.items())[:900]


def restablecer(con, claves):
    """Vuelve esos ajustes al valor de configuracion.json. Devuelve el detalle para la auditoria."""
    claves = [k for k in claves if k in POR_CLAVE]
    if not claves:
        raise AjusteInvalido("No hay ajustes para restablecer.")
    guardados = {k: v for k, v in _guardados_en_base(con).items() if k not in claves}
    _revisar_juntos(_con(guardados))
    con.execute("DELETE FROM ajustes_sistema WHERE clave = ANY(%s)", (claves,))
    con.execute("UPDATE ajustes_sistema SET cambiado_en = now() WHERE clave = (SELECT clave FROM ajustes_sistema LIMIT 1)")
    cargar(con)
    return "Al valor por defecto: " + ", ".join(POR_CLAVE[k].nombre for k in claves)
