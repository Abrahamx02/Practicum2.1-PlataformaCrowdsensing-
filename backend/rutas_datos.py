"""Rutas de lectura del equipo: tablero, mapa, lista y detalle de reportes, exportaciones (visualizador) y lo comun a todos."""
from typing import Annotated, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, Response
from fastapi.responses import StreamingResponse

from backend import ajustes, almacen, atencion, cache, diccionario, paquete, repositorio
from backend.esquemas import ReglasCalidad
from backend.base import conexion
from backend.config import CONFIG, IDS_CATEGORIAS
from backend.filtros import filtros_de_consulta
from backend.permisos import requiere, tiene
from backend.repositorio import Filtros
from backend.seguridad import huella, ip_del_cliente

router = APIRouter()
LEER = requiere("ver_datos", "ver_incidencias")
EQUIPO = requiere("ver_datos", "ver_incidencias", "gestionar_sistema")


def _clave_cache(prefijo, f: Filtros):
    return prefijo + ":" + repr(sorted(vars(f).items(), key=lambda x: x[0]))


@router.get("/zonas", tags=["Equipo"])
def zonas(geometria: bool = True, usuario=Depends(EQUIPO)):
    """Todas las cuentas del equipo ven la lista de zonas (para filtrar); el administrador las crea y cambia."""
    clave = "zonas:" + str(geometria)
    guardado = cache.leer(clave)
    if guardado is not None:
        return guardado
    with conexion() as con:
        filas = repositorio.listar_zonas(con, geometria)
    cache.guardar(clave, filas, 300)
    return filas


@router.get("/diccionario", tags=["Equipo"])
def diccionario_de_datos(usuario=Depends(EQUIPO)):
    return [dict(zip(("campo", "tipo", "obligatorio", "restriccion", "descripcion"), c)) for c in diccionario.CAMPOS]


@router.get("/reportes", tags=["Visualizador y operador"])
def listar_reportes(f: Filtros = Depends(filtros_de_consulta), antes_de_id: Optional[int] = Query(default=None, ge=1, le=2147483647),
                    limite: int = Query(default=50, ge=1, le=500), contar: bool = True, usuario=Depends(LEER)):
    with conexion() as con:
        filas, siguiente = repositorio.listar_reportes(con, f, antes_de_id, limite)
        total = repositorio.contar_reportes(con, f) if contar else None
    return {"total": total, "cantidad": len(filas), "siguiente": siguiente, "datos": filas}


@router.get("/reportes/cercanos", tags=["Visualizador y operador"])
def reportes_cercanos(lat: float = Query(ge=-90, le=90), lon: float = Query(ge=-180, le=180),
                      radio_m: float = Query(default=100, gt=0, le=5000), categoria: Optional[str] = None, usuario=Depends(LEER)):
    if categoria is not None and categoria not in IDS_CATEGORIAS:
        raise HTTPException(status_code=422, detail="Categoría no permitida")
    with conexion() as con:
        filas = repositorio.buscar_cercanos(con, lat, lon, radio_m, categoria)
    return {"cantidad": len(filas), "datos": filas}


@router.get("/reportes/{reporte_id}", tags=["Visualizador y operador"])
def un_reporte(reporte_id: Annotated[int, Path(ge=1, le=2147483647)], usuario=Depends(LEER)):
    with conexion() as con:
        fila = repositorio.obtener_reporte(con, reporte_id)
        if fila is not None and tiene(usuario, "ver_incidencias"):
            fila["historial"] = repositorio.historial(con, reporte_id)
            atencion.detalle(con, fila)
        elif fila is not None and tiene(usuario, "pedir_primero"):
            fila["pedido"] = next((p for p in atencion.pedidos(con)["datos"] if p["id"] == (fila["principal_id"] or fila["id"])), None)
    if fila is None:
        raise HTTPException(status_code=404, detail="No existe ese reporte")
    return fila


@router.get("/fotos/{foto_id}", tags=["Visualizador y operador"])
def ver_foto(foto_id: Annotated[int, Path(ge=1, le=2147483647)], usuario=Depends(requiere("ver_fotos"))):
    with conexion() as con:
        fila = repositorio.obtener_foto(con, foto_id)
    if fila is None:
        raise HTTPException(status_code=404, detail="No existe esa foto")
    # la foto se sirve como imagen y nada mas: sin adivinar el tipo, sin scripts y sin poder incrustarse en otras paginas
    return Response(content=almacen.leer(fila[0], fila[1]), media_type="image/jpeg", headers={
        "Cache-Control": "private, no-store", "Content-Security-Policy": "default-src 'none'; sandbox",
        "Content-Disposition": "inline; filename=foto.jpg"})


@router.get("/mapa-datos", tags=["Visualizador y operador"])
def mapa_datos(f: Filtros = Depends(filtros_de_consulta), zoom: int = Query(default=15, ge=1, le=22), usuario=Depends(LEER)):
    """Si en pantalla hay pocos reportes, llegan como puntos; si hay muchos, agrupados (el navegador no se ahoga con 100 000 puntos)"""
    with conexion() as con:
        return repositorio.mapa(con, f, zoom)


@router.get("/estadisticas", tags=["Visualizador"])
def estadisticas(f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_datos"))):
    clave = _clave_cache("estadisticas", f)
    guardado = cache.leer(clave)
    if guardado is not None:
        return guardado
    with conexion() as con:
        datos = repositorio.estadisticas(con, f)
    cal = CONFIG["calidad"]
    datos["reglas"] = {"pesos": cal["pesos"], "minimo_aceptar": cal["minimo_aceptar"], "minimo_revisar": cal["minimo_revisar"],
                       "precision_maxima_m": cal["precision_maxima_m"], "distancia_duplicado_m": cal["distancia_duplicado_m"],
                       "minutos_duplicado": cal["minutos_duplicado"], "fuera_de_area": cal["fuera_de_area"],
                       "agrupar_distancia_m": CONFIG["incidencias"]["agrupar_distancia_m"],
                       "originales": {k: ajustes.valor_original(k) for k in CLAVES_CALIDAD}}
    datos["metas"] = {"porcentaje_resueltos": CONFIG["metas"]["porcentaje_resueltos"], "plazos": dict(CONFIG["plazos"])}
    cache.guardar(clave, datos, 20)           # 20 s: muchas personas mirando el tablero no repiten la consulta
    return datos


# ---------- umbrales y pesos de la calidad (los ajusta el equipo de datos desde Calidad) ----------
CLAVES_CALIDAD = ["calidad.minimo_aceptar", "calidad.minimo_revisar"] + ["calidad.pesos." + d for d in
                                                                         ("completitud", "validez", "exactitud", "consistencia", "unicidad", "oportunidad")]


def _recalcular_y_contar(con):
    resultado = repositorio.recalcular_calidad(con)
    cache.olvidar("estadisticas")
    return resultado


@router.put("/calidad/reglas", tags=["Visualizador"])
def cambiar_reglas_de_calidad(reglas: ReglasCalidad, request: Request, usuario=Depends(requiere("ajustar_calidad"))):
    """Guarda los umbrales y los pesos (los pesos se reparten para que sumen 100 %) y vuelve a evaluar todos los reportes.
    Las decisiones tomadas a mano se respetan. Queda en la auditoria con el valor anterior y el nuevo."""
    cambios = {"calidad.minimo_aceptar": reglas.minimo_aceptar, "calidad.minimo_revisar": reglas.minimo_revisar}
    cambios.update({"calidad.pesos." + d: v for d, v in reglas.pesos_normalizados().items()})
    try:
        with conexion() as con:
            detalle = ajustes.guardar(con, cambios, usuario["id"])
            if detalle:
                repositorio.registrar_evento(con, usuario["rol"], "ajustes_cambiados", "Calidad: " + detalle, huella(ip_del_cliente(request)), usuario["id"])
            resultado = _recalcular_y_contar(con) if detalle else {"calculados": 0}
    except ajustes.AjusteInvalido as error:
        raise HTTPException(status_code=422, detail=str(error))
    return {"cambios": detalle, "recalculados": resultado.get("calculados", 0)}


@router.post("/calidad/reglas/restablecer", tags=["Visualizador"])
def restablecer_reglas_de_calidad(request: Request, usuario=Depends(requiere("ajustar_calidad"))):
    """Vuelve los umbrales y pesos a los de configuracion.json y recalcula."""
    try:
        with conexion() as con:
            detalle = ajustes.restablecer(con, CLAVES_CALIDAD)
            repositorio.registrar_evento(con, usuario["rol"], "ajustes_cambiados", "Calidad: " + detalle, huella(ip_del_cliente(request)), usuario["id"])
            resultado = _recalcular_y_contar(con)
    except ajustes.AjusteInvalido as error:
        raise HTTPException(status_code=422, detail=str(error))
    return {"recalculados": resultado.get("calculados", 0)}


@router.get("/participacion", tags=["Visualizador"])
def participacion(f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_datos"))):
    with conexion() as con:
        return repositorio.participacion(con, f)


@router.get("/encuestas", tags=["Visualizador"])
def encuestas(usuario=Depends(requiere("ver_datos"))):
    with conexion() as con:
        return repositorio.resumen_encuestas(con)


def _registrar_descarga(request, usuario, que):
    with conexion() as con:
        repositorio.registrar_evento(con, usuario["rol"], "exportar", que, huella(ip_del_cliente(request)), usuario["id"])


def _flujo_reportes(f):
    """El cursor vive mientras se envia la descarga: no se carga toda la tabla en memoria."""
    with conexion() as con:
        yield from repositorio.iterar_para_exportar(con, f)


@router.get("/exportar.csv", tags=["Visualizador"])
def exportar_csv(request: Request, f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("exportar")),
                 separador: Literal["coma", "punto_y_coma"] = "coma"):
    """Con separador=punto_y_coma (y coma decimal) se abre directo en Excel en español. Con coma, el formato estandar."""
    _registrar_descarga(request, usuario, "csv")
    return StreamingResponse(paquete.csv_por_partes(_flujo_reportes(f), para_excel=separador == "punto_y_coma"), media_type="text/csv; charset=utf-8",
                             headers={"Content-Disposition": "attachment; filename=reportes.csv"})


@router.get("/exportar.xlsx", tags=["Visualizador"])
def exportar_xlsx(request: Request, f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("exportar"))):
    """Excel legible (nombres en vez de codigos, hora de Loja), hasta 20 000 reportes con los filtros elegidos."""
    from backend.rutas_operador import COLUMNAS_INFORME, _legible
    columnas = [c for c in COLUMNAS_INFORME if c[0] != "encargado"]            # a quien se mando es cosa del operador
    _registrar_descarga(request, usuario, "xlsx")
    with conexion() as con:
        filas, _ = repositorio.listar_reportes(con, f, None, 20000)
    valores = [[paquete.neutralizar(v) if isinstance(v, str) else v for v in (_legible(c, r) for c, _ in columnas)] for r in filas]
    return Response(content=paquete.xlsx([t for _, t in columnas], valores, "Reportes"),
                    media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": "attachment; filename=reportes.xlsx"})


@router.get("/exportar.geojson", tags=["Visualizador"])
def exportar_geojson(request: Request, f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("exportar"))):
    _registrar_descarga(request, usuario, "geojson")
    return StreamingResponse(paquete.geojson_por_partes(_flujo_reportes(f)), media_type="application/geo+json",
                             headers={"Content-Disposition": "attachment; filename=reportes.geojson"})


@router.get("/exportar.zip", tags=["Visualizador"])
def exportar_zip(request: Request, publico: bool = False, f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("exportar"))):
    """Paquete versionado (crudo + depurado + GeoJSON + diccionario + manifiesto). Sin fotos: las fotos solo salen en el respaldo."""
    _registrar_descarga(request, usuario, "zip" + (" publicable" if publico else ""))
    with conexion() as con:
        archivo, nombre, _, _ = paquete.construir_zip(repositorio.iterar_para_exportar(con, f), publico)
    return StreamingResponse(paquete.leer_por_partes(archivo), media_type="application/zip",
                             headers={"Content-Disposition": "attachment; filename=" + nombre})


@router.get("/encuestas.csv", tags=["Visualizador"])
def encuestas_csv(request: Request, usuario=Depends(requiere("exportar"))):
    """Respuestas de la encuesta de experiencia para el informe de usabilidad (con seudonimo)"""
    import csv
    import io
    with conexion() as con:
        filas = repositorio.todas_las_encuestas(con)
    _registrar_descarga(request, usuario, "encuestas")
    salida = io.StringIO()
    escritor = csv.writer(salida)
    escritor.writerow(["participante", "fecha", "p1_facil", "p2_pensar_mucho", "p3_ubicacion", "p4_volveria", "p5_confusa",
                       "indice_0_a_100", "comentario"])
    for f in filas:
        escritor.writerow([f["participante"], f["creada_en"].isoformat()] + list(f["respuestas"]) + [f["indice"], paquete.neutralizar(f["comentario"])])
    return Response(content="﻿" + salida.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=encuesta_experiencia.csv"})
