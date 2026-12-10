"""Rutas del operador municipal: bandeja de incidencias, cambio de estado y prioridad (con historial), decision de calidad,
fotos con caras o placas y el informe de incidencias por zona y periodo.
"""
import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Request, Response

from backend import almacen, cache, paquete, repositorio
from backend.fotos import revisar_foto
from backend.base import conexion
from backend.config import CONFIG
from backend.esquemas import CambioDeAtencion, Decision
from backend.filtros import filtros_de_consulta
from backend.permisos import requiere
from backend.repositorio import Filtros
from backend.seguridad import huella, ip_del_cliente

router = APIRouter(tags=["Operador municipal"])
ID = Annotated[int, Path(ge=1, le=2147483647)]


def _periodo_por_defecto(f: Filtros):
    """La bandeja muestra lo reciente (corto plazo): si no se elige fecha, los ultimos N dias. Y cuenta problemas, no
    reportes: las confirmaciones de un mismo bache van dentro de su reporte principal.
    """
    f.solo_principales = True
    if not f.desde and not f.hasta:
        f.desde = datetime.now(timezone.utc) - timedelta(days=CONFIG["incidencias"]["dias_bandeja"])
    return f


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
    clave_vieja = None
    with conexion() as con:
        fila = repositorio.cambiar_atencion(con, reporte_id, usuario["id"], cambio.estado_atencion, cambio.prioridad, cambio.nota)
        if fila is not None and foto is not None:
            clave_vieja = almacen.guardar_solucion(con, fila.get("principal_id") or fila["id"], usuario["id"], foto)
            fila["foto_solucion"] = True
        if fila is not None:
            repositorio.registrar_evento(con, usuario["rol"], "atender_incidencia",
                                         "reporte " + str(reporte_id) + ": " + fila["estado_atencion"] + ", prioridad " + fila["prioridad"],
                                         huella(ip_del_cliente(request)), usuario["id"])
            fila["historial"] = repositorio.historial(con, reporte_id)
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


@router.put("/reportes/{reporte_id}/decision")
def decidir(reporte_id: ID, cuerpo: Decision, request: Request, usuario=Depends(requiere("decidir_calidad"))):
    """El operador acepta, descarta o deja "por revisar" un reporte; "auto" devuelve el calculo automatico."""
    with conexion() as con:
        fila = repositorio.decidir_reporte(con, reporte_id, cuerpo.decision)
        if fila is not None:
            repositorio.registrar_evento(con, usuario["rol"], "decidir_calidad", "reporte " + str(reporte_id) + ": " + cuerpo.decision,
                                         huella(ip_del_cliente(request)), usuario["id"])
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


@router.get("/incidencias/informe")
def informe(f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_incidencias"))):
    """Informe de incidencias para el municipio: totales, por zona y categoria, tiempos y la lista (hasta 1000)."""
    f = _periodo_por_defecto(f)
    with conexion() as con:
        datos = repositorio.resumen_incidencias(con, f)
        filas, _ = repositorio.listar_reportes(con, f, None, 1000)
    datos.update({"generado_en": datetime.now(timezone.utc), "desde": f.desde, "hasta": f.hasta,
                  "lista": [{k: r[k] for k in ("id", "recibido_en", "categoria", "descripcion", "zona", "lat", "lon", "estado_atencion",
                                               "prioridad", "estado_calidad", "num_fotos", "atencion_actualizada_en", "confirmaciones")} for r in filas]})
    return datos


@router.get("/incidencias/informe.csv")
def informe_csv(request: Request, f: Filtros = Depends(filtros_de_consulta), usuario=Depends(requiere("ver_incidencias"))):
    f = _periodo_por_defecto(f)
    with conexion() as con:
        filas, _ = repositorio.listar_reportes(con, f, None, 5000)
        repositorio.registrar_evento(con, usuario["rol"], "exportar", "informe de incidencias", huella(ip_del_cliente(request)), usuario["id"])
    salida = io.StringIO()
    salida.write("﻿")
    escritor = csv.writer(salida)
    columnas = ["id", "recibido_en", "categoria", "descripcion", "zona", "lat", "lon", "estado_atencion", "prioridad", "estado_calidad",
                "num_fotos", "atencion_actualizada_en", "confirmaciones"]
    escritor.writerow(columnas)
    for r in filas:
        escritor.writerow([paquete.neutralizar(r[c]) if isinstance(r[c], str) else (r[c].isoformat() if isinstance(r[c], datetime) else r[c])
                           for c in columnas])
    return Response(content=salida.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=informe_incidencias.csv"})
