"""Ajustes del sistema que el administrador cambia desde el panel (Sistema -> Ajustes), sin tocar configuracion.json.

- Solo se pueden cambiar los ajustes de CATALOGO, cada uno con su rango. Lo demas (categorias, zona, ids) queda en el archivo.
- Los cambios se guardan en la tabla ajustes_sistema y se aplican al momento, sin reiniciar. Los otros procesos del servidor los
  leen en menos de 30 segundos.
- Orden de prioridad: lo que guardo el administrador > la variable ETAPA > configuracion.json.
- Se aplican sobre los mismos diccionarios que ya usan los demas modulos (se modifican en su lugar, no se reemplazan).
- Cada cambio queda en la auditoria con el valor anterior y el nuevo.
"""
import copy
import json
import os
import threading
import time
from pathlib import Path

from backend import config

ARCHIVO = Path(__file__).resolve().parent.parent / "configuracion.json"
_ORIGINAL = json.loads(ARCHIVO.read_text(encoding="utf-8"))           # el archivo tal cual, antes de la etapa

# (clave, grupo, nombre, ayuda, tipo, minimo, maximo, unidad). tipo: entero | decimal | si_no | opcion (minimo = opciones)
CATALOGO = [
    ("etapa", "Etapa", "Cuánta gente reporta", "Cambia de una vez los umbrales de zonas concurridas y de prioridad automática. "
     "«Pocas personas» sirve para el arranque o un barrio; «Toda la ciudad», cuando reporta mucha gente.", "opcion", ["piloto", "despliegue"], None, ""),

    ("calidad.minimo_aceptar", "Calidad de los datos", "Puntaje para aceptar solo", "Desde este puntaje el reporte se acepta sin revisión.", "entero", 50, 100, "puntos"),
    ("calidad.minimo_revisar", "Calidad de los datos", "Puntaje para mandar a revisión", "Entre este y el anterior va a revisión; por debajo se descarta.", "entero", 0, 99, "puntos"),
    ("calidad.precision_maxima_m", "Calidad de los datos", "GPS bueno hasta", "Con esta precisión o mejor, la ubicación cuenta como exacta.", "entero", 5, 200, "m"),
    ("calidad.precision_media_m", "Calidad de los datos", "GPS aceptable hasta", "Más allá, la ubicación se considera poco confiable.", "entero", 10, 500, "m"),
    ("calidad.distancia_duplicado_m", "Calidad de los datos", "Duplicado: distancia", "Mismo tipo, misma persona y así de cerca cuenta como repetido.", "entero", 5, 200, "m"),
    ("calidad.minutos_duplicado", "Calidad de los datos", "Duplicado: tiempo", "…y dentro de estos minutos.", "entero", 1, 1440, "min"),
    ("calidad.rafaga_max", "Calidad de los datos", "Ráfaga: reportes", "Más reportes que estos de una misma persona…", "entero", 2, 50, "reportes"),
    ("calidad.rafaga_minutos", "Calidad de los datos", "Ráfaga: en minutos", "…en este tiempo se marcan como sospechosos.", "entero", 1, 60, "min"),
    ("calidad.velocidad_maxima_ms", "Calidad de los datos", "Velocidad imposible", "Si entre dos reportes seguidos la persona se habría movido más rápido que esto, se marca.", "decimal", 5, 100, "m/s"),
    ("calidad.pesos.completitud", "Peso de cada dimensión", "Completitud", "Los seis pesos deben sumar 1.", "decimal", 0, 1, ""),
    ("calidad.pesos.validez", "Peso de cada dimensión", "Validez", "", "decimal", 0, 1, ""),
    ("calidad.pesos.exactitud", "Peso de cada dimensión", "Exactitud", "", "decimal", 0, 1, ""),
    ("calidad.pesos.consistencia", "Peso de cada dimensión", "Consistencia", "", "decimal", 0, 1, ""),
    ("calidad.pesos.unicidad", "Peso de cada dimensión", "Unicidad", "", "decimal", 0, 1, ""),
    ("calidad.pesos.oportunidad", "Peso de cada dimensión", "Oportunidad", "", "decimal", 0, 1, ""),

    ("incidencias.agrupar_distancia_m", "Problemas repetidos y prioridad", "Mismo problema: distancia", "Un reporte del mismo tipo así de cerca de un problema abierto se suma como apoyo.", "entero", 5, 200, "m"),
    ("incidencias.agrupar_dias", "Problemas repetidos y prioridad", "Mismo problema: días", "Solo se suman a problemas abiertos de estos últimos días.", "entero", 1, 365, "días"),
    ("incidencias.prioridad_alta_desde_confirmaciones", "Problemas repetidos y prioridad", "Prioridad alta desde", "Personas distintas que reportan el mismo problema para que suba solo a alta.", "entero", 2, 50, "personas"),
    ("incidencias.dias_bandeja", "Problemas repetidos y prioridad", "Días en la bandeja", "La bandeja del operador muestra los problemas de estos últimos días.", "entero", 7, 365, "días"),
    ("prioridad.radio_m", "Problemas repetidos y prioridad", "Prioridad por zona: radio", "Se cuentan los reportes abiertos a esta distancia…", "entero", 20, 2000, "m"),
    ("prioridad.dias", "Problemas repetidos y prioridad", "Prioridad por zona: días", "…en esta ventana de días.", "entero", 1, 90, "días"),
    ("prioridad.media_desde", "Problemas repetidos y prioridad", "Prioridad media desde", "Reportes cerca para que la prioridad suba a media.", "entero", 2, 100, "reportes"),
    ("prioridad.alta_desde", "Problemas repetidos y prioridad", "Prioridad alta desde", "Reportes cerca para que suba a alta.", "entero", 3, 200, "reportes"),
    ("zona_concurrida.radio_m", "Problemas repetidos y prioridad", "Zona concurrida: radio", "Reportes juntos en este radio…", "entero", 10, 1000, "m"),
    ("zona_concurrida.minutos", "Problemas repetidos y prioridad", "Zona concurrida: tiempo", "…en esta ventana de minutos (10.080 = una semana)…", "entero", 5, 43200, "min"),
    ("zona_concurrida.minimo", "Problemas repetidos y prioridad", "Zona concurrida: mínimo", "…y al menos estos reportes marcan la zona como concurrida.", "entero", 2, 100, "reportes"),
    ("zona_concurrida.subir_a_alta", "Problemas repetidos y prioridad", "Zona concurrida sube a alta", "Si está activo, los problemas de una zona concurrida pasan a prioridad alta.", "si_no", None, None, ""),

    ("captura.precision_objetivo_m", "Al reportar (la app)", "Precisión que busca el GPS", "La app sigue afinando hasta llegar a esto.", "entero", 5, 100, "m"),
    ("captura.precision_aceptable_m", "Al reportar (la app)", "Precisión para poder seguir", "Con esto ya se puede continuar al siguiente paso.", "entero", 10, 300, "m"),
    ("captura.espera_gps_s", "Al reportar (la app)", "Espera máxima del GPS", "Después de esto se usa la mejor lectura que haya.", "entero", 5, 60, "s"),
    ("captura.max_descripcion", "Al reportar (la app)", "Largo de la descripción", "Caracteres que se pueden escribir.", "entero", 80, 1000, "caracteres"),
    ("captura.max_fotos", "Al reportar (la app)", "Fotos por reporte", "", "entero", 0, 5, "fotos"),

    ("mapa_publico.activo", "Mapa público", "Mapa público encendido", "Muestra la pestaña «Ciudad» y la página /mapa con los problemas aceptados.", "si_no", None, None, ""),
    ("mapa_publico.dias", "Mapa público", "Período que se ve al abrir", "", "opcion", [30, 90, 365], None, "días"),
    ("mapa_publico.redondeo_m", "Mapa público", "Redondeo de las ubicaciones", "Los puntos se mueven a una cuadrícula de este tamaño para que no se pueda saber de qué casa salió el reporte. Mínimo 50 m.", "entero", 50, 500, "m"),
    ("mapa.estilo_claro", "Mapa público", "Estilo del mapa en modo claro", "Voyager tiene color y calles legibles; Positron es gris y deja resaltar más los puntos.", "opcion", ["voyager", "positron"], None, ""),

    ("cuentas.sesion_horas", "Cuentas y sesiones", "Duración de la sesión", "Después hay que volver a entrar.", "entero", 1, 24, "horas"),
    ("cuentas.inactividad_minutos", "Cuentas y sesiones", "Cierre por inactividad", "", "entero", 10, 480, "min"),
    ("cuentas.intentos_max", "Cuentas y sesiones", "Intentos de clave", "Claves equivocadas seguidas antes de bloquear la cuenta.", "entero", 3, 10, "intentos"),
    ("cuentas.bloqueo_minutos", "Cuentas y sesiones", "Tiempo de bloqueo", "", "entero", 5, 120, "min"),

    ("limites.reportes_por_minuto_por_participante", "Límites contra abuso", "Reportes por minuto por persona", "", "entero", 3, 30, "reportes"),
    ("limites.reportes_por_minuto_por_ip", "Límites contra abuso", "Reportes por minuto por red", "Amplio: en la universidad o con datos móviles mucha gente comparte la misma IP.", "entero", 20, 600, "reportes"),
    ("limites.consultas_por_minuto_por_ip", "Límites contra abuso", "Consultas por minuto por red", "", "entero", 60, 1200, "consultas"),
    ("limites.logins_por_minuto_por_ip", "Límites contra abuso", "Ingresos al panel por minuto por red", "", "entero", 3, 60, "intentos"),

    ("retencion.fotos_meses", "Datos antiguos y espacio", "Guardar fotos y reportes", "Después se pueden archivar desde Sistema → Datos antiguos.", "entero", 6, 120, "meses"),
    ("retencion.auditoria_meses", "Datos antiguos y espacio", "Guardar la auditoría", "", "entero", 6, 120, "meses"),
    ("retencion.sesiones_dias", "Datos antiguos y espacio", "Guardar sesiones cerradas", "", "entero", 7, 365, "días"),
    ("capacidad.aviso_porcentaje", "Datos antiguos y espacio", "Aviso de espacio desde", "Uso de la base de datos que muestra un aviso.", "entero", 30, 95, "%"),
    ("capacidad.alerta_porcentaje", "Datos antiguos y espacio", "Alerta de espacio desde", "", "entero", 40, 99, "%"),
]
POR_CLAVE = {c[0]: c for c in CATALOGO}
REVISAR_CADA_S = 30

_candado = threading.Lock()
_estado = {"guardados": {}, "marca": None, "revisado": 0.0}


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


def _base(etapa):
    """La configuracion del archivo con la etapa aplicada (los valores por defecto de esa etapa)."""
    base = copy.deepcopy(_ORIGINAL)
    for clave, valores in base.get("etapas", {}).get(etapa, {}).items():
        if isinstance(valores, dict) and isinstance(base.get(clave), dict):
            base[clave].update(valores)
        else:
            base[clave] = valores
    base["etapa"] = etapa
    return base


def valor_original(clave):
    """El valor de configuracion.json (con la etapa activa) para una clave, sin lo que se cambio desde el panel."""
    with _candado:
        guardados = dict(_estado["guardados"])
    return _leer(_base(_etapa(guardados)), clave)


def _etapa(guardados):
    etapa = (guardados.get("etapa") or os.getenv("ETAPA") or _ORIGINAL.get("etapa") or "piloto").strip().lower()
    return etapa if etapa in _ORIGINAL.get("etapas", {}) else "piloto"


def _aplicar(guardados):
    """Rehace la configuracion: archivo + etapa + lo guardado, y la deja en config.CONFIG (en su lugar)."""
    nueva = _base(_etapa(guardados))
    for clave, valor in guardados.items():
        if clave in POR_CLAVE and clave != "etapa":
            _poner(nueva, clave, valor)
    grupos = {c[0].split(".")[0] for c in CATALOGO}
    _fundir(config.CONFIG, {g: nueva[g] for g in grupos})
    # los limitadores guardan su maximo al crearse: se actualizan (salvo que una variable de entorno lo fije)
    from backend import seguridad
    for limitador, clave, variable in ((seguridad.limite_reportes, "reportes_por_minuto_por_ip", "LIMITE_REPORTES_POR_MINUTO"),
                                       (seguridad.limite_por_codigo, "reportes_por_minuto_por_participante", "LIMITE_REPORTES_POR_CODIGO"),
                                       (seguridad.limite_consultas, "consultas_por_minuto_por_ip", "LIMITE_CONSULTAS_POR_MINUTO"),
                                       (seguridad.limite_logins, "logins_por_minuto_por_ip", None)):
        if not (variable and os.getenv(variable)):
            limitador.maximo = int(config.CONFIG["limites"][clave])
    with _candado:
        if _estado["guardados"].get("mapa.estilo_claro") != guardados.get("mapa.estilo_claro"):
            from backend import mapa
            mapa._cache.clear()              # los mosaicos guardados eran del otro estilo
        _estado["guardados"] = dict(guardados)


def toca_revisar():
    return time.time() - _estado["revisado"] >= REVISAR_CADA_S


def cargar(con):
    """Lee lo guardado y lo aplica (al encender y cuando otro proceso cambio algo)."""
    filas = con.execute("SELECT clave, valor FROM ajustes_sistema").fetchall()
    marca = con.execute("SELECT max(cambiado_en) FROM ajustes_sistema").fetchone()[0]
    _aplicar({clave: valor for clave, valor in filas if clave in POR_CLAVE})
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
        pass                       # sin base: se sigue con lo que hay


def listar():
    with _candado:
        guardados = dict(_estado["guardados"])
    defecto = _base(_etapa({k: v for k, v in guardados.items() if k == "etapa"}))
    salida = []
    for clave, grupo, nombre, ayuda, tipo, minimo, maximo, unidad in CATALOGO:
        valor = config.CONFIG["etapa"] if clave == "etapa" else _leer(config.CONFIG, clave)
        por_defecto = _etapa({}) if clave == "etapa" else _leer(defecto, clave)
        item = {"clave": clave, "grupo": grupo, "nombre": nombre, "ayuda": ayuda, "tipo": tipo, "unidad": unidad,
                "valor": valor, "por_defecto": por_defecto, "cambiado": clave in guardados}
        if tipo == "opcion":
            item["opciones"] = minimo
        elif tipo in ("entero", "decimal"):
            item["minimo"], item["maximo"] = minimo, maximo
        salida.append(item)
    return salida


def _normalizar(clave, valor):
    _, _, nombre, _, tipo, minimo, maximo, _ = POR_CLAVE[clave]
    if tipo == "si_no":
        if not isinstance(valor, bool):
            raise AjusteInvalido(nombre + ": debe ser sí o no")
        return valor
    if tipo == "opcion":
        if valor not in minimo:
            raise AjusteInvalido(nombre + ": opción no válida")
        return valor
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        raise AjusteInvalido(nombre + ": debe ser un número")
    if tipo == "entero":
        if float(valor) != int(valor):
            raise AjusteInvalido(nombre + ": debe ser un número entero")
        valor = int(valor)
    else:
        valor = round(float(valor), 4)
    if not minimo <= valor <= maximo:
        raise AjusteInvalido(nombre + ": debe estar entre " + str(minimo) + " y " + str(maximo))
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
        raise AjusteInvalido("«Prioridad media desde» tiene que ser menor que «Prioridad alta desde».")
    if v("captura.precision_objetivo_m") > v("captura.precision_aceptable_m"):
        raise AjusteInvalido("La precisión que busca el GPS no puede ser peor que la precisión para poder seguir.")
    if v("capacidad.aviso_porcentaje") >= v("capacidad.alerta_porcentaje"):
        raise AjusteInvalido("El aviso de espacio tiene que llegar antes que la alerta.")


def guardar(con, cambios, usuario_id):
    """Valida, guarda y aplica. cambios: {clave: valor}. Devuelve el detalle para la auditoria ("" si nada cambio)."""
    if not isinstance(cambios, dict) or not cambios:
        raise AjusteInvalido("No hay cambios.")
    desconocidas = [k for k in cambios if k not in POR_CLAVE]
    if desconocidas:
        raise AjusteInvalido("Ajuste desconocido: " + ", ".join(desconocidas[:3]))
    limpios = {k: _normalizar(k, v) for k, v in cambios.items()}
    with _candado:
        guardados = {**_estado["guardados"], **limpios}
    prueba = _base(_etapa(guardados))
    for clave, valor in guardados.items():
        if clave != "etapa":
            _poner(prueba, clave, valor)
    _revisar_juntos(prueba)
    anteriores = {k: (config.CONFIG["etapa"] if k == "etapa" else _leer(config.CONFIG, k)) for k in limpios}
    for clave, valor in limpios.items():
        con.execute("INSERT INTO ajustes_sistema (clave, valor, usuario_id) VALUES (%s, %s, %s) ON CONFLICT (clave) DO UPDATE "
                    "SET valor = EXCLUDED.valor, usuario_id = EXCLUDED.usuario_id, cambiado_en = now()",
                    (clave, json.dumps(valor), usuario_id))
    detalle = "; ".join(POR_CLAVE[k][2] + ": " + str(anteriores[k]) + " → " + str(v) for k, v in limpios.items() if anteriores[k] != v)
    cargar(con)
    return detalle[:900]


def restablecer(con, claves):
    """Vuelve esos ajustes al valor de configuracion.json (y de la etapa). Devuelve el detalle para la auditoria."""
    claves = [k for k in claves if k in POR_CLAVE]
    if not claves:
        raise AjusteInvalido("No hay ajustes para restablecer.")
    with _candado:
        guardados = {k: v for k, v in _estado["guardados"].items() if k not in claves}
    prueba = _base(_etapa(guardados))
    for clave, valor in guardados.items():
        if clave != "etapa":
            _poner(prueba, clave, valor)
    _revisar_juntos(prueba)
    con.execute("DELETE FROM ajustes_sistema WHERE clave = ANY(%s)", (claves,))
    con.execute("UPDATE ajustes_sistema SET cambiado_en = now() WHERE clave = (SELECT clave FROM ajustes_sistema LIMIT 1)")
    cargar(con)
    return "Al valor por defecto: " + ", ".join(POR_CLAVE[k][2] for k in claves)
