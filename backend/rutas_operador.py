"""Rutas del operador municipal: la Bandeja (lista y mapa juntos), cambio de estado y prioridad (con historial y deshacer), decision
de calidad, fotos con caras o placas y el informe de incidencias por zona y periodo. Asignar a una cuadrilla: rutas_cuadrillas.py.
"""
import csv
import io
import json
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response

from backend import almacen, atencion, cache, caminos, paquete, repositorio
from backend.fotos import revisar_foto
from backend.base import conexion
from backend.config import CONFIG
from backend.esquemas import CambioDeAtencion, Decision, PedidoRuta, VariosReportes
from backend.filtros import filtros_de_consulta
from backend.permisos import requiere, tiene
from backend.repositorio import Filtros
from backend.seguridad import huella, ip_del_cliente, limite_rutas

router = APIRouter(tags=["Operador municipal"])
ID = Annotated[int, Path(ge=1, le=2147483647)]
HORA_LOJA = ZoneInfo("America/Guayaquil")


def _periodo_por_defecto(f: Filtros):
    """La bandeja muestra lo reciente (corto plazo): si no se elige fecha, los ultimos N dias. Y cuenta problemas, no
    reportes: las confirmaciones de un mismo bache van dentro de su reporte principal.
    """
    f.solo_principales = f.sin_descartados = True          # los descartados se ven pidiendolos (estado=descartar)
    if not f.desde and not f.hasta and CONFIG["incidencias"]["dias_bandeja"]:            # 0 = todos
        f.desde = datetime.now(timezone.utc) - timedelta(days=CONFIG["incidencias"]["dias_bandeja"])
    return f


Grupo = Literal["por_atender", "en_camino", "por_confirmar", "cerrados"]


def _de_la_bandeja(f: Filtros, grupo=None):
    """Lo abierto se ve siempre, tenga la fecha que tenga: un problema viejo sin resolver no puede desaparecer de la lista. Lo cerrado,
    solo lo de los ultimos dias (Ajustes)."""
    f.solo_principales = f.sin_descartados = True
    f.grupo = grupo
    if not f.desde and not f.hasta and CONFIG["incidencias"]["dias_bandeja"]:
        f.cerrados_desde = datetime.now(timezone.utc) - timedelta(days=CONFIG["incidencias"]["dias_bandeja"])
    return f


def _al_dia():
    """Lo que cambia solo con el tiempo (vencidos, asignaciones sin novedades). Una vez por minuto como mucho y sin frenar la Bandeja."""
    if cache.leer("mantener"):
        return
    cache.guardar("mantener", True, 60)
    try:
        with conexion() as con:
            atencion.mantener(con)
    except Exception as error:
        atencion.log.warning("El mantenimiento de la Bandeja queda para el siguiente minuto: %s", str(error).splitlines()[0][:150])


@router.get("/incidencias")
def bandeja(grupo: Grupo = "por_atender", orden: Literal["espera", "urgente", "nuevos"] = "espera", salto: int = Query(default=0, ge=0, le=100000),
            limite: int = Query(default=50, ge=1, le=200), f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_incidencias"))):
    """Una pagina de la lista, cuantos hay en cada estado con esos filtros y lo que conviene mirar primero."""
    _al_dia()
    f = _de_la_bandeja(f, grupo)
    with conexion() as con:
        datos = atencion.bandeja(con, f, orden, salto, limite)
        # los cuatro contadores son de toda la ciudad; «total», de lo que se ve en el mapa si la lista lo sigue
        datos["grupos"] = atencion.contar_grupos(con, repositorio.replace(f, bbox=None))
        datos["total"] = repositorio.contar_reportes(con, f) if f.bbox else datos["grupos"][grupo]
        if not salto:
            datos["avisos"] = atencion.avisos(con, grupo)
    c = CONFIG["cuadrillas"]
    datos["reglas"] = {"cuadrillas": c["activo"], "lugares_por_dia": c["lugares_por_dia"], "dias_cerrados": CONFIG["incidencias"]["dias_bandeja"], "nota_al_cerrar": CONFIG["incidencias"]["nota_al_cerrar"]}
    return datos


@router.get("/incidencias/mapa")
def mapa_de_la_bandeja(grupo: Grupo = "por_atender", zoom: int = Query(default=15, ge=1, le=22), f: Filtros = Depends(filtros_de_consulta),
                       usuario=Depends(requiere("ver_incidencias"))):
    """Los mismos problemas de la lista, como puntos (o agrupados si son muchos)."""
    with conexion() as con:
        return repositorio.mapa(con, _de_la_bandeja(f, grupo), zoom)


@router.post("/incidencias/deshacer")
def deshacer(pedido: VariosReportes, request: Request, usuario=Depends(requiere("gestionar_incidencias"))):
    """Vuelve atras el ultimo cambio de esos problemas, si lo hizo esta misma persona hace menos de 10 minutos. Todo o nada."""
    claves = []
    with conexion() as con:
        for reporte_id in sorted(set(pedido.reportes)):
            principal, clave = atencion.deshacer(con, reporte_id, usuario["id"])
            if principal is None:
                raise HTTPException(status_code=404, detail="No existe ese reporte")
            claves.append(clave)
        repositorio.registrar_evento(con, usuario["rol"], "deshacer", "reportes " + ", ".join(map(str, sorted(set(pedido.reportes)))),
                                     huella(ip_del_cliente(request)), usuario["id"])
    almacen.borrar_objetos(claves)
    cache.olvidar("estadisticas")
    return {"deshechos": sorted(set(pedido.reportes))}


@router.get("/incidencias/resumen")
def resumen(f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_incidencias"))):
    f = _periodo_por_defecto(f)
    with conexion() as con:
        datos = repositorio.resumen_incidencias(con, f)
    datos["desde"] = f.desde
    return datos


@router.patch("/incidencias/{reporte_id}")
def atender(reporte_id: ID, cambio: CambioDeAtencion, request: Request, usuario=Depends(requiere("gestionar_incidencias"))):
    foto = revisar_foto(cambio.foto_solucion_base64)  # 400/413 si no es un JPEG valido; quita los metadatos
    if foto is not None and cambio.estado_atencion != "resuelto":
        raise HTTPException(status_code=422, detail="La foto de la solución va con el estado «Resuelto»")
    if cambio.estado_atencion in ("resuelto", "no_procede") and CONFIG["incidencias"]["nota_al_cerrar"] == "exigir" and foto is None and not cambio.nota:
        raise HTTPException(status_code=422, detail="Antes de cerrarlo cuenta en la nota qué se hizo" +
                            (", o agrega la foto de la solución." if cambio.estado_atencion == "resuelto" else "."))
    clave_vieja = None
    with conexion() as con:
        fila = atencion.cambiar_atencion(con, reporte_id, usuario["id"], cambio.estado_atencion, cambio.prioridad, cambio.nota)
        if fila is not None and foto is not None:
            if not fila["foto_solucion"]:
                atencion.anotar_foto_nueva(con, reporte_id)
            clave_vieja = almacen.guardar_solucion(con, fila.get("principal_id") or fila["id"], usuario["id"], foto)
            fila["foto_solucion"] = True
        if fila is not None:
            repositorio.registrar_evento(con, usuario["rol"], "atender_incidencia",
                                         "reporte " + str(reporte_id) + ": " + fila["estado_atencion"] + ", prioridad " + fila["prioridad"],
                                         huella(ip_del_cliente(request)), usuario["id"])
            fila["historial"] = repositorio.historial(con, reporte_id)
            atencion.detalle(con, fila)
    if fila is None:
        raise HTTPException(status_code=404, detail="No existe ese reporte")
    almacen.borrar_objetos([clave_vieja])
    cache.olvidar("estadisticas")
    return fila


@router.get("/incidencias/{reporte_id}/foto-solucion")
def foto_solucion(reporte_id: ID, usuario=Depends(requiere("ver_incidencias"))):
    with conexion() as con:
        fila = repositorio.foto_de_solucion(con, reporte_id)
    if fila is None:
        raise HTTPException(status_code=404, detail="Este problema no tiene foto de la solución")
    return Response(content=almacen.leer(fila[0], fila[1]), media_type="image/jpeg", headers={
        "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox"})


@router.put("/reportes/{reporte_id}/decision", tags=["Visualizador"])
def decidir(reporte_id: ID, cuerpo: Decision, request: Request, usuario=Depends(requiere("decidir_calidad"))):
    """El equipo de datos acepta, descarta o deja "por revisar" un reporte; "auto" devuelve el calculo automatico. El operador
    solo puede si el administrador lo enciende en Ajustes."""
    with conexion() as con:
        fila = repositorio.decidir_reporte(con, reporte_id, cuerpo.decision)
        if fila is not None:
            repositorio.registrar_evento(con, usuario["rol"], "decidir_calidad", "reporte " + str(reporte_id) + ": " + cuerpo.decision,
                                         huella(ip_del_cliente(request)), usuario["id"])
            if tiene(usuario, "ver_incidencias"):
                fila["historial"] = repositorio.historial(con, reporte_id)
    if fila is None:
        raise HTTPException(status_code=404, detail="No existe ese reporte")
    cache.olvidar("estadisticas")
    return fila


@router.delete("/fotos/{foto_id}")
def quitar_foto(foto_id: ID, request: Request, usuario=Depends(requiere("moderar_fotos"))):
    """Para fotos con caras, placas u otros datos personales: el reporte se queda, la foto se borra."""
    with conexion() as con:
        reporte_id, clave = repositorio.borrar_foto(con, foto_id)
        if reporte_id is not None:
            repositorio.registrar_evento(con, usuario["rol"], "quitar_foto", "foto " + str(foto_id) + " del reporte " + str(reporte_id),
                                         huella(ip_del_cliente(request)), usuario["id"])
    if reporte_id is None:
        raise HTTPException(status_code=404, detail="No existe esa foto")
    almacen.borrar_objetos([clave])
    return {"foto_borrada": foto_id, "reporte": reporte_id}


@router.post("/reportes/{reporte_id}/ruta", tags=["Visualizador y operador"])
def ruta_al_reporte(reporte_id: ID, pedido: PedidoRuta, usuario=Depends(requiere("ver_incidencias", "ver_datos"))):
    """La ruta por calles desde donde esta la persona hasta el reporte, para dibujarla en el mapa del panel. No guarda la
    ubicacion de nadie. Siempre hay respuesta para un reporte que existe: si el servicio de rutas no responde, o si la persona
    esta lejos de Loja ("lejos": true; no se consulta el servicio, para no servir de proxy), devuelve la linea recta."""
    if not limite_rutas.permitir(str(usuario["id"])):
        raise HTTPException(status_code=429, detail="Pediste muchas rutas seguidas. Espera un minuto.")
    with conexion() as con:
        destino = con.execute("SELECT lat, lon FROM reportes WHERE id = %s", (reporte_id,)).fetchone()
    if destino is None:
        raise HTTPException(status_code=404, detail="No existe ese reporte")
    # la conexion a la base ya se devolvio: no queda tomada mientras responde el servicio de rutas
    return caminos.hasta_el_reporte(pedido.modo, (pedido.lat, pedido.lon), (destino[0], destino[1]))


def _con_encargado(con, filas):
    nombres = atencion.encargados(con, [r["id"] for r in filas])
    for r in filas:
        r["encargado"] = nombres.get(r["id"], "")
    return filas


@router.get("/incidencias/informe")
def informe(f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_incidencias"))):
    """Informe de incidencias para el municipio: totales, por zona y categoria, tiempos y la lista (hasta 1000)."""
    f = _periodo_por_defecto(f)
    with conexion() as con:
        datos = repositorio.resumen_incidencias(con, f)
        filas = _con_encargado(con, repositorio.listar_reportes(con, f, None, 1000)[0])
    datos.update({"generado_en": datetime.now(timezone.utc), "desde": f.desde, "hasta": f.hasta,
                  "lista": [{k: r[k] for k in ("id", "recibido_en", "categoria", "descripcion", "direccion", "referencia", "zona", "lat", "lon", "estado_atencion",
                                               "prioridad", "estado_calidad", "num_fotos", "atencion_actualizada_en", "confirmaciones", "encargado")} for r in filas]})
    return datos


COLUMNAS_INFORME = [("id", "Número"), ("recibido_en", "Llegó"), ("categoria", "Tipo"), ("direccion", "Dirección"),
                    ("referencia", "Referencia"), ("zona", "Parroquia"), ("descripcion", "Descripción"),
                    ("atiende", "Área responsable"), ("encargado", "Quién fue"), ("estado_atencion", "Estado"), ("prioridad", "Prioridad"), ("confirmaciones", "Confirmado por (personas)"),
                    ("num_fotos", "Fotos"), ("atencion_actualizada_en", "Último cambio"), ("lat", "Latitud"), ("lon", "Longitud")]
NOMBRES_ESTADO = {e["id"]: e["nombre"] for e in CONFIG["incidencias"]["estados"]}
NOMBRES_PRIORIDAD = {p["id"]: p["nombre"] for p in CONFIG["incidencias"]["prioridades"]}
NOMBRES_CATEGORIA = {c["id"]: c["nombre"] for c in CONFIG["categorias"]}


def _legible(clave, fila):
    """Lo que ve una persona del Municipio: nombres en vez de codigos y fechas en hora de Loja."""
    if clave == "atiende":
        return CONFIG["tipos"].get(fila["categoria"], {}).get("atiende", "")
    valor = fila[clave]
    if clave == "categoria":
        return NOMBRES_CATEGORIA.get(valor, valor)
    if clave == "estado_atencion":
        return NOMBRES_ESTADO.get(valor, valor)
    if clave == "prioridad":
        return NOMBRES_PRIORIDAD.get(valor, valor)
    if isinstance(valor, datetime):
        return valor.astimezone(HORA_LOJA).strftime("%Y-%m-%d %H:%M")
    return valor


@router.get("/incidencias/informe.{formato}")
def informe_descarga(request: Request, formato: Literal["csv", "xlsx", "geojson"], f: Filtros = Depends(filtros_de_consulta),
                     usuario=Depends(requiere("ver_incidencias"))):
    """La lista del informe en Excel, CSV o GeoJSON (para abrir en un SIG), con los mismos filtros."""
    f = _periodo_por_defecto(f)
    with conexion() as con:
        filas = _con_encargado(con, repositorio.listar_reportes(con, f, None, 5000)[0])
        repositorio.registrar_evento(con, usuario["rol"], "exportar", "informe de incidencias (" + formato + ")",
                                     huella(ip_del_cliente(request)), usuario["id"])
    claves = [c for c, _ in COLUMNAS_INFORME]
    if formato == "geojson":
        puntos = [{"type": "Feature", "geometry": {"type": "Point", "coordinates": [r["lon"], r["lat"]]},
                   "properties": {t: (lambda v: v.isoformat() if isinstance(v, datetime) else v)(_legible(c, r))
                                  for c, t in COLUMNAS_INFORME if c not in ("lat", "lon")}} for r in filas]
        return Response(content=json.dumps({"type": "FeatureCollection", "features": puntos}, ensure_ascii=False),
                        media_type="application/geo+json",
                        headers={"Content-Disposition": "attachment; filename=informe_incidencias.geojson"})
    valores = [[paquete.neutralizar(v) if isinstance(v, str) else v for v in (_legible(c, r) for c in claves)] for r in filas]
    if formato == "xlsx":
        return Response(content=paquete.xlsx([t for _, t in COLUMNAS_INFORME], valores, "Incidencias"),
                        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": "attachment; filename=informe_incidencias.xlsx"})
    salida = io.StringIO()
    salida.write("\ufeff")
    escritor = csv.writer(salida)
    escritor.writerow([t for _, t in COLUMNAS_INFORME])
    escritor.writerows(valores)
    return Response(content=salida.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=informe_incidencias.csv"})
