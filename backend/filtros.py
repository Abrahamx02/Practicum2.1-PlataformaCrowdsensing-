"""Filtros comunes del panel (zona, tiempo, hora del dia, categoria, estados, area del mapa, texto) leidos de la direccion."""
from datetime import datetime
from typing import Literal, Optional

from fastapi import HTTPException, Query

from backend.config import IDS_CATEGORIAS
from backend.repositorio import Filtros


def filtros_de_consulta(
    categoria: Optional[str] = Query(default=None, max_length=200, description="una o varias, separadas por coma"),
    estado: Optional[Literal["aceptar", "revisar", "descartar", "sin_calcular"]] = None,
    atencion: Optional[str] = Query(default=None, max_length=80, description="nuevo, en_atencion, resuelto, no_procede (coma)"),
    prioridad: Optional[Literal["baja", "media", "alta"]] = None,
    zona: Optional[int] = Query(default=None, ge=0, le=2147483647, description="id de la zona; 0 = fuera de todas"),
    desde: Optional[datetime] = None, hasta: Optional[datetime] = None,
    hora_desde: Optional[int] = Query(default=None, ge=0, le=23), hora_hasta: Optional[int] = Query(default=None, ge=0, le=23),
    plataforma: Optional[Literal["ios", "android", "otro"]] = None,
    con_fotos: Optional[bool] = None,
    texto: Optional[str] = Query(default=None, max_length=100),
    bbox: Optional[str] = Query(default=None, max_length=120, description="oeste,sur,este,norte"),
    sin_descartados: bool = Query(default=False, description="deja fuera los datos descartados (si no se pide un estado)"),
    aviso: Optional[Literal["vencidos", "por_vencer", "sin_tocar"]] = None,
    principales: bool = Query(default=False, description="solo un reporte por problema (sin las confirmaciones)"),
) -> Filtros:
    categorias = [c for c in (categoria or "").split(",") if c]
    if any(c not in IDS_CATEGORIAS for c in categorias):
        raise HTTPException(status_code=422, detail="Categoría no permitida")
    estados = [a for a in (atencion or "").split(",") if a]
    if any(a not in ("nuevo", "en_atencion", "resuelto", "no_procede") for a in estados):
        raise HTTPException(status_code=422, detail="Estado de atención no permitido")
    caja = None
    if bbox:
        try:
            caja = tuple(float(v) for v in bbox.split(","))
        except ValueError:
            caja = ()
        if len(caja) != 4 or not (-180 <= caja[0] < caja[2] <= 180 and -90 <= caja[1] < caja[3] <= 90):
            raise HTTPException(status_code=422, detail="El área del mapa (bbox) no es válida")
    if desde and hasta and desde >= hasta:
        raise HTTPException(status_code=422, detail="La fecha «desde» debe ser anterior a «hasta»")
    return Filtros(categorias=categorias, estado=estado, atencion=estados, prioridad=prioridad, zona_id=zona, desde=desde, hasta=hasta,
                   hora_desde=hora_desde, hora_hasta=hora_hasta, plataforma=plataforma, con_fotos=con_fotos,
                   texto=(texto or "").strip() or None, bbox=caja, solo_principales=principales, sin_descartados=sin_descartados, aviso=aviso)
