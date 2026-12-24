"""Rutas del administrador: cuentas, zonas, participantes (retiro), sistema, seguridad, auditoria, importacion, datos antiguos
y respaldo. A proposito no incluye el tablero ni el mapa de datos (eso es del visualizador).
"""
import csv
import io
import os
import platform
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Path, Request
from fastapi.responses import StreamingResponse

from backend import ajustes, almacen, area, atencion, caminos, cache, clima, config, cuentas, direcciones, mapa, paquete, repositorio, seguridad
from backend.base import conexion
from backend.config import CONFIG
from backend.esquemas import CambioDeUsuario, ConClave, PedidoDescargaArchivo, PedidoPurga, ReporteNuevo, UsuarioNuevo, ZonaNueva
from backend.fotos import revisar_foto
from backend.permisos import requiere
from backend.repositorio import Filtros
from backend.seguridad import huella, ip_del_cliente

router = APIRouter(tags=["Administrador"])
ID = Annotated[int, Path(ge=1, le=2147483647)]
MAXIMO_CSV_BYTES = 5_000_000


def _evento(con, request, usuario, accion, detalle=""):
    repositorio.registrar_evento(con, usuario["rol"], accion, detalle, huella(ip_del_cliente(request)), usuario["id"])


def _exigir_clave(con, request, usuario, clave):
    """Para lo mas delicado no basta la sesion abierta: un computador olvidado encendido no alcanza para llevarse todo."""
    ip = ip_del_cliente(request)
    if not seguridad.limite_fallos.hay_cupo(ip):
        raise HTTPException(status_code=429, detail="Demasiados intentos seguidos. Espera un minuto.")
    huella_guardada = con.execute("SELECT clave_hash FROM usuarios WHERE id = %s", (usuario["id"],)).fetchone()[0]
    if not cuentas.verificar_clave(clave, huella_guardada):
        seguridad.limite_fallos.anotar(ip)
        raise HTTPException(status_code=403, detail="Esa no es tu contraseña.")


def _cuantos(n, uno, varios):
    return "%d %s" % (n, uno if n == 1 else varios)


def _minutos(n):
    return _cuantos(n // 60, "hora", "horas") if n >= 60 and n % 60 == 0 else str(n) + " min"


# ---------- cuentas ----------
@router.get("/usuarios")
def usuarios(usuario=Depends(requiere("gestionar_usuarios"))):
    with conexion() as con:
        return cuentas.listar_usuarios(con)


@router.post("/usuarios", status_code=201)
def crear_usuario(datos: UsuarioNuevo, request: Request, usuario=Depends(requiere("gestionar_usuarios"))):
    with conexion() as con:
        if con.execute("SELECT 1 FROM usuarios WHERE lower(usuario) = lower(%s)", (datos.usuario,)).fetchone():
            raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese usuario")
        fila, temporal = cuentas.crear_usuario(con, datos.usuario, datos.nombre, datos.rol, area=datos.area if datos.rol == "cuadrilla" else "")
        _evento(con, request, usuario, "crear_cuenta", fila["usuario"] + " (" + fila["rol"] + ")")
    # la clave temporal se muestra UNA vez: el servidor no la guarda (solo su huella) y la persona debe cambiarla al entrar
    return {"cuenta": fila, "clave_temporal": temporal}


def _soltar(con, usuario_id):
    """Una cuadrilla que deja de existir no puede dejar lugares sin nadie: vuelven a la Bandeja."""
    n = atencion.soltar_cuadrilla(con, usuario_id)
    if n:
        cache.olvidar("estadisticas")
    return n


@router.patch("/usuarios/{usuario_id}")
def cambiar_usuario(usuario_id: ID, datos: CambioDeUsuario, request: Request, usuario=Depends(requiere("gestionar_usuarios"))):
    with conexion() as con:
        actual = cuentas.obtener_usuario(con, usuario_id)
        if actual is None:
            raise HTTPException(status_code=404, detail="No existe esa cuenta")
        deja_de_ser_admin = actual["rol"] == "administrador" and ((datos.rol and datos.rol != "administrador") or datos.activo is False)
        if deja_de_ser_admin and cuentas.administradores_activos(con, excepto=usuario_id) == 0:
            raise HTTPException(status_code=409, detail="Debe quedar al menos un administrador activo")
        cambios = {k: v for k, v in datos.model_dump().items() if v is not None}
        if cambios:
            sets = ", ".join(k + " = %s" for k in cambios)          # las claves vienen del esquema (nombre, rol, activo), no del usuario
            con.execute("UPDATE usuarios SET " + sets + " WHERE id = %s", list(cambios.values()) + [usuario_id])
        if "rol" in cambios or cambios.get("activo") is False:
            cuentas.revocar_sesiones(con, usuario_id)               # el cambio de permisos rige desde ya
        devueltos = 0
        if actual["rol"] == "cuadrilla" and (cambios.get("activo") is False or cambios.get("rol", "cuadrilla") != "cuadrilla"):
            devueltos = _soltar(con, usuario_id)
        _evento(con, request, usuario, "cambiar_cuenta", actual["usuario"] + ": " + ", ".join(k + "=" + str(v) for k, v in cambios.items()))
        return {**cuentas.obtener_usuario(con, usuario_id), "lugares_devueltos": devueltos}


@router.post("/usuarios/{usuario_id}/restablecer")
def restablecer_clave(usuario_id: ID, request: Request, usuario=Depends(requiere("gestionar_usuarios"))):
    """Para quien olvido su clave: se genera otra temporal (se muestra una vez) y se cierran sus sesiones."""
    with conexion() as con:
        actual = cuentas.obtener_usuario(con, usuario_id)
        if actual is None:
            raise HTTPException(status_code=404, detail="No existe esa cuenta")
        temporal = cuentas.clave_temporal()
        cuentas.cambiar_clave(con, usuario_id, temporal, debe_cambiar=True)
        _evento(con, request, usuario, "restablecer_clave", actual["usuario"])
    return {"clave_temporal": temporal}


@router.delete("/usuarios/{usuario_id}")
def borrar_usuario(usuario_id: ID, request: Request, usuario=Depends(requiere("gestionar_usuarios"))):
    if usuario_id == usuario["id"]:
        raise HTTPException(status_code=409, detail="No puedes borrar tu propia cuenta")
    with conexion() as con:
        actual = cuentas.obtener_usuario(con, usuario_id)
        if actual is None:
            raise HTTPException(status_code=404, detail="No existe esa cuenta")
        if actual["rol"] == "administrador" and cuentas.administradores_activos(con, excepto=usuario_id) == 0:
            raise HTTPException(status_code=409, detail="Debe quedar al menos un administrador activo")
        devueltos = _soltar(con, usuario_id) if actual["rol"] == "cuadrilla" else 0
        # el historial y la auditoria conservan lo que hizo (queda como "cuenta borrada")
        con.execute("DELETE FROM usuarios WHERE id = %s", (usuario_id,))
        _evento(con, request, usuario, "borrar_cuenta", actual["usuario"])
    return {"borrada": usuario_id, "lugares_devueltos": devueltos}


# ---------- zonas ----------
def _cambio_de_zonas(con):
    reasignados = repositorio.reasignar_zonas(con)
    area.olvidar()                                       # la app avisa con el contorno nuevo
    cache.olvidar("zonas")
    cache.olvidar("estadisticas")
    return reasignados


@router.post("/zonas", status_code=201)
def crear_zona(datos: ZonaNueva, request: Request, usuario=Depends(requiere("gestionar_zonas"))):
    with conexion() as con:
        if con.execute("SELECT 1 FROM zonas WHERE lower(nombre) = lower(%s)", (datos.nombre,)).fetchone():
            raise HTTPException(status_code=409, detail="Ya existe una zona con ese nombre")
        try:
            with con.transaction():
                zona_id = repositorio.guardar_zona(con, datos.nombre, datos.geometria)
        except Exception as error:
            raise HTTPException(status_code=422, detail=str(error) if isinstance(error, ValueError) else "La geometría no es válida")
        reasignados = _cambio_de_zonas(con)
        _evento(con, request, usuario, "crear_zona", datos.nombre)
    return {"id": zona_id, "reportes_reasignados": reasignados}


@router.put("/zonas/{zona_id}")
def cambiar_zona(zona_id: ID, datos: ZonaNueva, request: Request, usuario=Depends(requiere("gestionar_zonas"))):
    with conexion() as con:
        if con.execute("SELECT 1 FROM zonas WHERE lower(nombre) = lower(%s) AND id <> %s", (datos.nombre, zona_id)).fetchone():
            raise HTTPException(status_code=409, detail="Ya existe otra zona con ese nombre")
        try:
            with con.transaction():
                cambiada = repositorio.guardar_zona(con, datos.nombre, datos.geometria, zona_id)
        except Exception as error:
            raise HTTPException(status_code=422, detail=str(error) if isinstance(error, ValueError) else "La geometría no es válida")
        if not cambiada:
            raise HTTPException(status_code=404, detail="No existe esa zona")
        reasignados = _cambio_de_zonas(con)
        _evento(con, request, usuario, "cambiar_zona", datos.nombre)
    return {"id": zona_id, "reportes_reasignados": reasignados}


@router.delete("/zonas/{zona_id}")
def borrar_zona(zona_id: ID, request: Request, confirmar: bool = False, usuario=Depends(requiere("gestionar_zonas"))):
    """Las zonas son el area que atiende el Municipio: borrar una con reportes deja a esos vecinos fuera, asi que se pide
    confirmarlo aparte. Los reportes no se borran ni se descartan: quedan sin parroquia."""
    with conexion() as con:
        dentro = con.execute("SELECT count(*) FROM reportes WHERE zona_id = %s", (zona_id,)).fetchone()[0]
        if dentro and not confirmar:
            raise HTTPException(status_code=409, detail="Esta zona tiene " + _cuantos(dentro, "reporte", "reportes") +
                                ". Si la borras, los reportes nuevos de ese lugar quedarán fuera del área atendida.")
        if not repositorio.borrar_zona(con, zona_id):
            raise HTTPException(status_code=404, detail="No existe esa zona")
        reasignados = _cambio_de_zonas(con)
        _evento(con, request, usuario, "borrar_zona", "zona " + str(zona_id))
    return {"borrada": zona_id, "reportes_reasignados": reasignados}


@router.post("/zonas/importar")
async def importar_zonas(request: Request, usuario=Depends(requiere("gestionar_zonas"))):
    """Recibe un GeoJSON (FeatureCollection) con poligonos y una propiedad "nombre" (o "name"). Reemplaza las zonas con ese nombre."""
    import json
    try:
        datos = json.loads((await request.body()).decode("utf-8-sig"))
        rasgos = datos["features"] if datos.get("type") == "FeatureCollection" else [datos]
    except Exception:
        raise HTTPException(status_code=400, detail="El archivo debe ser un GeoJSON válido (FeatureCollection)")
    if len(rasgos) > 500:
        raise HTTPException(status_code=413, detail="Máximo 500 zonas por archivo")
    creadas, errores = 0, []
    with conexion() as con:
        for i, rasgo in enumerate(rasgos, start=1):
            props = rasgo.get("properties") or {}
            nombre = str(props.get("nombre") or props.get("name") or props.get("NOMBRE") or "Zona " + str(i)).strip()[:80]
            try:
                zona = ZonaNueva(nombre=nombre, geometria=rasgo.get("geometry") or {})
                with con.transaction():
                    existente = con.execute("SELECT id FROM zonas WHERE lower(nombre) = lower(%s)", (zona.nombre,)).fetchone()
                    repositorio.guardar_zona(con, zona.nombre, zona.geometria, existente[0] if existente else None)
                creadas += 1
            except Exception as error:
                if len(errores) < 20:
                    errores.append({"zona": nombre, "motivo": str(error).splitlines()[0][:120]})
        reasignados = _cambio_de_zonas(con) if creadas else 0
        _evento(con, request, usuario, "importar_zonas", str(creadas) + " zonas")
    return {"zonas": creadas, "errores": errores, "reportes_reasignados": reasignados}


# ---------- participantes (atender pedidos de retiro que llegan por correo o en persona) ----------
@router.get("/participantes")
def participantes(usuario=Depends(requiere("gestionar_participantes"))):
    with conexion() as con:
        return repositorio.listar_participantes(con)


@router.delete("/participantes/{participante_id}")
def retirar_participante(participante_id: Annotated[str, Path(pattern=r"^[A-Za-z0-9_-]{3,40}$")], request: Request,
                         usuario=Depends(requiere("gestionar_participantes"))):
    with conexion() as con:
        borrados, claves = repositorio.retirar_participante(con, participante_id)
        _evento(con, request, usuario, "retirar_participante", "código " + huella(participante_id) + ": " + str(borrados) + " reportes")
    almacen.borrar_objetos(claves)
    cache.olvidar("estadisticas")
    return {"reportes_borrados": borrados}


# ---------- importar y recalcular ----------
SI_NO = {"verdadero": True, "true": True, "1": True, "sí": True, "si": True, "falso": False, "false": False, "0": False, "no": False}


def _fecha_original(texto):
    """La importacion conserva "recibido_en" si el CSV lo trae; si no sirve, vale "ahora"."""
    try:
        fecha = datetime.fromisoformat(str(texto).strip().replace("Z", "+00:00"))
    except ValueError:
        return None
    fecha = fecha if fecha.tzinfo else fecha.replace(tzinfo=timezone.utc)
    return min(fecha, datetime.now(timezone.utc))


@router.post("/importar")
async def importar(request: Request, usuario=Depends(requiere("importar"))):
    cuerpo = await request.body()
    if len(cuerpo) > MAXIMO_CSV_BYTES:
        raise HTTPException(status_code=413, detail="El archivo es demasiado grande (máximo 5 MB)")
    try:
        texto = cuerpo.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="El archivo debe ser un CSV en UTF-8")
    lector = csv.DictReader(io.StringIO(texto))
    buenos = repetidos = 0
    numero = 1
    errores = []
    with conexion() as con:
        for numero, fila in enumerate(lector, start=2):      # la fila 1 es el encabezado
            fila = {clave: valor for clave, valor in fila.items() if clave and valor not in ("", None)}
            recibido = _fecha_original(fila["recibido_en"]) if "recibido_en" in fila else None
            try:
                fila.pop("fotos_base64", None)
                for campo in ("consentimiento", "ubicacion_ajustada"):          # el CSV de Urbanica dice verdadero / falso
                    if campo in fila:
                        fila[campo] = SI_NO.get(str(fila[campo]).strip().lower(), fila[campo])
                datos = ReporteNuevo(**fila)
                fotos = [revisar_foto(f) for f in datos.fotos_base64]
                with con.transaction():           # cada fila en su propia transaccion pequena: si una falla, las demas siguen
                    _, creado = repositorio.guardar_reporte(con, datos, fotos, recibido, evaluar=False)
                if creado:
                    buenos += 1
                else:
                    repetidos += 1
            except Exception as error:
                if len(errores) < 20:
                    errores.append({"fila": numero, "motivo": str(getattr(error, "detail", error)).splitlines()[0][:120]})
        _evento(con, request, usuario, "importar", str(buenos) + " importados")
        if buenos:
            repositorio.recalcular_calidad(con)       # deja los duplicados en el orden correcto
    cache.olvidar("estadisticas")
    return {"importados": buenos, "ya_existian": repetidos, "rechazados": max(0, numero - 1 - buenos - repetidos), "errores": errores}


@router.post("/calidad/recalcular")
def recalcular(request: Request, usuario=Depends(requiere("recalcular_calidad"))):
    with conexion() as con:
        resultado = repositorio.recalcular_calidad(con)
        _evento(con, request, usuario, "recalcular_calidad", str(resultado["calculados"]) + " reportes")
    cache.olvidar("estadisticas")
    return resultado


# ---------- direcciones (calle y barrio de cada reporte) ----------
@router.get("/sistema/direcciones")
def estado_direcciones(usuario=Depends(requiere("gestionar_sistema"))):
    with conexion() as con:
        sin = direcciones.pendientes(con)
        sin_calle = con.execute("SELECT count(*) FROM reportes WHERE direccion = ''").fetchone()[0]
    return {"activo": direcciones.ACTIVO, "pendientes": sin, "sin_calle_conocida": sin_calle, "en_curso": direcciones._completando.locked()}


@router.post("/sistema/direcciones/completar", status_code=202)
def completar_direcciones(request: Request, tareas: BackgroundTasks, usuario=Depends(requiere("gestionar_sistema"))):
    """Busca la calle de los reportes que no la tienen, de uno en uno (Nominatim permite una consulta por segundo)."""
    if not direcciones.ACTIVO:
        raise HTTPException(status_code=409, detail="La búsqueda de direcciones está apagada (DIRECCIONES=0).")
    with conexion() as con:
        sin = direcciones.pendientes(con)
        _evento(con, request, usuario, "completar_direcciones", str(sin) + " pendientes")
    if sin:
        tareas.add_task(direcciones.completar_pendientes)
    return {"pendientes": sin, "minutos_aprox": round(min(sin, 300) * 1.2 / 60, 1)}


# ---------- sistema ----------
@router.get("/auditoria")
def auditoria(usuario=Depends(requiere("ver_auditoria"))):
    with conexion() as con:
        return repositorio.listar_eventos(con)


@router.get("/capacidad")
def capacidad(usuario=Depends(requiere("gestionar_sistema"))):
    """Cuanto espacio se usa de la base y cuantos reportes mas caben (estimado)"""
    with conexion() as con:
        fila = repositorio.capacidad(con)
    limite = config.LIMITE_BYTES_BASE
    porcentaje = round(100 * fila["usado_bytes"] / limite, 2)
    # Estimacion: ~600 bytes por reporte + (fotos por reporte x peso promedio) si las fotos viven en la base.
    fotos_por_reporte = fila["fotos"] / fila["reportes"] if fila["reportes"] >= 20 else 0.6
    foto_promedio = float(fila["foto_promedio_bytes"]) if fila["fotos"] > 0 else 100000
    por_reporte = 600 + (0 if almacen.usa_s3() else fotos_por_reporte * foto_promedio)
    restantes = int(max(0, limite - fila["usado_bytes"]) / por_reporte)
    nivel = "ok"
    if porcentaje >= CONFIG["capacidad"]["alerta_porcentaje"]:
        nivel = "alerta"
    elif porcentaje >= CONFIG["capacidad"]["aviso_porcentaje"]:
        nivel = "aviso"
    return {**fila, "limite_bytes": limite, "porcentaje": porcentaje, "nivel": nivel, "almacen_fotos": "S3" if almacen.usa_s3() else "base",
            "bytes_por_reporte_promedio": int(por_reporte), "reportes_restantes_estimados": restantes, "nota": CONFIG["capacidad"]["nota"]}


# ---------- ajustes del sistema (umbrales que el administrador mueve desde el panel) ----------
@router.get("/ajustes")
def ver_ajustes(usuario=Depends(requiere("gestionar_sistema"))):
    ajustes.al_dia()
    return ajustes.listar()


@router.put("/ajustes")
def cambiar_ajustes(cambios: dict, request: Request, usuario=Depends(requiere("gestionar_sistema"))):
    """Recibe {clave: valor}. Valida cada valor y las reglas entre ajustes; si algo no cuadra, no guarda nada."""
    if len(cambios) > len(ajustes.CATALOGO):
        raise HTTPException(status_code=400, detail="Demasiados cambios a la vez")
    try:
        with conexion() as con:
            detalle = ajustes.guardar(con, cambios, usuario["id"])
            if detalle:
                _evento(con, request, usuario, "ajustes_cambiados", detalle)
    except ajustes.AjusteInvalido as error:
        raise HTTPException(status_code=400, detail=str(error))
    return ajustes.listar()


@router.post("/ajustes/efecto")
def efecto_de_los_plazos(cambios: dict, usuario=Depends(requiere("gestionar_sistema"))):
    """Antes de guardar: cuantos problemas abiertos quedarian fuera de plazo con esos plazos. Solo la cuenta, ningun dato."""
    try:
        nuevos = {k.split(".", 1)[1]: v for k, v in ajustes.revisar(cambios).items() if k.startswith("plazos.")}
    except ajustes.AjusteInvalido as error:
        raise HTTPException(status_code=400, detail=str(error))
    with conexion() as con:
        filas = con.execute("SELECT r.categoria, " + repositorio.DIAS_ESPERA + " AS dias, count(*) FROM reportes r WHERE r.principal_id IS NULL "
                            "AND r.estado_calidad IS DISTINCT FROM 'descartar' AND r.estado_atencion IN ('nuevo', 'en_atencion') GROUP BY 1, 2").fetchall()

    def fuera(plazos):
        return sum(n for categoria, dias, n in filas if dias > plazos.get(categoria, plazos["otro"]))
    return {"ahora": fuera(CONFIG["plazos"]), "con_cambios": fuera({**CONFIG["plazos"], **nuevos})}


@router.post("/ajustes/restablecer")
def restablecer_ajustes(pedido: dict, request: Request, usuario=Depends(requiere("gestionar_sistema"))):
    """Recibe {"claves": [...]}: esos ajustes vuelven al valor de configuracion.json."""
    claves = pedido.get("claves")
    if not isinstance(claves, list) or not all(isinstance(c, str) for c in claves) or len(claves) > len(ajustes.CATALOGO):
        raise HTTPException(status_code=400, detail="Lista de ajustes no válida")
    try:
        with conexion() as con:
            detalle = ajustes.restablecer(con, claves)
            _evento(con, request, usuario, "ajustes_restablecidos", detalle)
    except ajustes.AjusteInvalido as error:
        raise HTTPException(status_code=400, detail=str(error))
    return ajustes.listar()


@router.get("/servidor")
def servidor(usuario=Depends(requiere("gestionar_sistema"))):
    with conexion() as con:
        postgis = con.execute("SELECT postgis_version()").fetchone()[0].split(" ")[0]
        version_pg = con.execute("SHOW server_version").fetchone()[0].split(" ")[0]
        migraciones = con.execute("SELECT count(*) FROM migraciones").fetchone()[0]
        tablas = con.execute("SELECT (SELECT count(*) FROM reportes), (SELECT count(*) FROM fotos), (SELECT count(*) FROM encuestas), "
                             "(SELECT count(*) FROM usuarios), (SELECT count(*) FROM zonas)").fetchone()
    return {"version": CONFIG["version_api"], "area": CONFIG["zona"]["nombre"],
            "clima": clima.estado(),
            "rutas": "OpenStreetMap (OSRM)" if caminos.RUTAS_ACTIVAS else "apagadas (se muestra la línea recta)",
            "hora_servidor": datetime.now(timezone.utc).isoformat(), "base_de_datos": "ok",
            "postgresql": version_pg, "postgis": postgis, "migraciones": migraciones, "python": platform.python_version(),
            "entorno": "Docker" if os.path.exists("/.dockerenv") else "Servidor o equipo local", "cache": "Redis" if cache.usa_redis() else "memoria",
            "almacen_fotos": "S3" if almacen.usa_s3() else "base de datos",
            "reportes": tablas[0], "fotos": tablas[1], "encuestas": tablas[2], "cuentas": tablas[3], "zonas": tablas[4]}


@router.get("/seguridad")
def revision_de_seguridad(request: Request, usuario=Depends(requiere("gestionar_sistema"))):
    """Chequeo en vivo: cada punto dice "ok", "aviso" o "alerta" y explica en palabras simples."""
    puntos = []

    def punto(nombre, nivel, detalle):
        puntos.append({"nombre": nombre, "nivel": nivel, "detalle": detalle})
    https = seguridad.es_https(request)
    punto("Conexión cifrada (HTTPS)", "ok" if https else "aviso",
          "Los datos viajan cifrados." if https else "Esta conexión no está cifrada. En tu computador es normal; en Render o con el túnel sí lo está.")
    punto("Secreto del servidor", "alerta" if config.SECRETO_TEMPORAL else "ok",
          "Falta SECRETO_APP (32 caracteres o más): las sesiones se cierran cada vez que el servidor reinicia." if config.SECRETO_TEMPORAL
          else "Configurado. Firma las sesiones y los seudónimos.")
    with conexion() as con:
        sin_cambiar = con.execute("SELECT count(*) FROM usuarios WHERE activo AND debe_cambiar_clave").fetchone()[0]
        admins = con.execute("SELECT count(*) FROM usuarios WHERE activo AND rol = 'administrador'").fetchone()[0]
        frenadas = con.execute("SELECT count(*) FROM intentos_acceso WHERE hasta > now()").fetchone()[0]
        fallidos = con.execute("SELECT count(*) FROM eventos WHERE accion = 'ingreso_fallido' AND cuando > now() - interval '1 hour'").fetchone()[0]
        sin_consentimiento = con.execute("SELECT count(*) FROM reportes WHERE NOT consentimiento").fetchone()[0]
        fotos = con.execute("SELECT count(*) FROM fotos").fetchone()[0]
        recuperaciones = con.execute("SELECT count(*) FROM recuperaciones_admin WHERE creada_en > now() - interval '7 days'").fetchone()[0]
        cap = repositorio.capacidad(con)
        base_cifrada, base_lejos = con.pgconn.ssl_in_use, con.info.host not in ("", "localhost", "127.0.0.1", "::1", "db") and not con.info.host.startswith("/")
        base_admin = con.execute("SELECT EXISTS (SELECT 1 FROM pg_roles WHERE (rolname = current_user AND rolsuper) OR "
                                 "(rolname = 'azure_pg_admin' AND pg_has_role(current_user, oid, 'member')))").fetchone()[0]
        viejo = con.execute("SELECT min(recibido_en) FROM reportes").fetchone()[0]
    if base_lejos:
        punto("Conexión con la base de datos", "alerta" if not base_cifrada else "aviso" if base_admin else "ok",
              "No va cifrada: agrega sslmode=require al final de DATABASE_URL." if not base_cifrada else
              "Va cifrada, pero la plataforma entra con la cuenta administradora de la base. Conviene darle una cuenta propia (docs/guias/DESPLIEGUE_EN_LA_NUBE.md)." if base_admin else
              "Va cifrada y con una cuenta propia, sin permisos de administrador. El cortafuegos de la base se revisa en el portal del proveedor.")
    punto("Cuentas del equipo", "ok" if sin_cambiar == 0 and admins >= 1 else "aviso",
          _cuantos(admins, "administrador activo", "administradores activos") + ". " +
          ("Todas las cuentas cambiaron su clave temporal." if sin_cambiar == 0 else
           _cuantos(sin_cambiar, "cuenta todavía tiene", "cuentas todavía tienen") + " la clave temporal."))
    if recuperaciones:
        punto("Recuperación de administrador", "aviso",
              _cuantos(recuperaciones, "solicitud", "solicitudes") + " de recuperación desde la base de datos en los últimos 7 días. Si no fue tu equipo, "
              "alguien tiene acceso a la base: cambia su contraseña en Azure. El detalle está en Auditoría.")
    punto("Ingresos fallidos (última hora)", "ok" if fallidos < 5 else "aviso" if fallidos < 30 else "alerta",
          ("Ninguno." if fallidos == 0 else _cuantos(fallidos, "intento", "intentos") + ".") +
          (" " + _cuantos(frenadas, "conexión frenada", "conexiones frenadas") + " ahora; el resto del equipo puede entrar." if frenadas else ""))
    punto("Documentación pública de la API", "aviso" if config.HABILITAR_DOCS else "ok",
          "Está encendida (solo para desarrollo)." if config.HABILITAR_DOCS else "Apagada: nadie ve el mapa de la API desde afuera.")
    punto("Límites de uso", "ok", str(seguridad.limite_reportes.maximo) + " reportes por minuto por conexión; " +
          str(seguridad.limite_logins.maximo) + " ingresos por minuto; tras " + str(CONFIG["cuentas"]["intentos_max"]) + " claves malas, esa conexión espera " + _minutos(CONFIG["cuentas"]["bloqueo_minutos"]) + ".")
    detras = bool(request.headers.get("x-forwarded-for") or request.headers.get("cf-connecting-ip"))
    interna = seguridad.CONFIAR_EN_PROXY and detras and seguridad.red_del_cliente(request) is None
    punto("Identificar a cada visitante", "aviso" if interna or (detras and not seguridad.CONFIAR_EN_PROXY) else "ok",
          "Llegan cabeceras de proxy pero no se confía en ellas: todos comparten el mismo límite. Si hay un proxy tuyo delante (Render, Cloudflare), "
          "pon CONFIAR_EN_PROXY=1." if detras and not seguridad.CONFIAR_EN_PROXY else
          "Tu visita llega con una dirección interna. Si estás en la red del Municipio es normal; si no, todos comparten el mismo límite: indica en CABECERA_IP "
          "la cabecera donde tu proveedor pone la IP real." if interna else "Cada visitante se cuenta por separado.")
    punto("Cómo llegar (rutas)", "ok" if caminos.RUTAS_ACTIVAS else "aviso",
          "La ruta se calcula con OpenStreetMap (OSRM) y se ve dentro del panel; si el servicio no responde, se muestra la línea recta."
          if caminos.RUTAS_ACTIVAS else "Apagado (RUTAS=0): se muestra solo la línea recta hasta el reporte.")
    fuentes = [n for n, activa in (("CARTO", config.CARTO_API_KEY), ("OpenStreetMap", config.MAPA_RESPALDO_OSM)) if activa]
    punto("Mapa de fondo", "ok" if config.CARTO_API_KEY else "aviso",
          ("CARTO configurado. " if config.CARTO_API_KEY else "Falta CARTO_API_KEY (gratis, sin tarjeta): se usa el respaldo. ") +
          "Orden si algo falla: " + ", ".join(fuentes + ["lo último guardado", "un fondo liso"]) + ".")
    punto("Almacén de fotos", "ok" if almacen.configurado() else "alerta",
          ("S3 configurado." if almacen.usa_s3() else "Las fotos viven en la base de datos.") if almacen.configurado() else
          "ALMACEN_FOTOS=s3 pero faltan S3_BUCKET, S3_ACCESS_KEY o S3_SECRET_KEY: las fotos no se podrán guardar.")
    punto("Consentimiento", "ok" if sin_consentimiento == 0 else "alerta",
          "Todos los reportes tienen consentimiento." if sin_consentimiento == 0 else _cuantos(sin_consentimiento, "reporte", "reportes") + " sin consentimiento.")
    meses = CONFIG["retencion"]["fotos_meses"]
    pasados = bool(meses and viejo and viejo < datetime.now(timezone.utc) - timedelta(days=meses * 30.44))
    punto("Plazo que promete el aviso de privacidad", "alerta" if pasados else "ok",
          "Hay reportes con más de " + _cuantos(meses, "mes", "meses") + ". Archívalos y bórralos en Datos, Datos antiguos." if pasados else
          "Ningún reporte pasa de " + _cuantos(meses, "mes", "meses") + "." if meses else "Sin plazo: el aviso dice que se guardan mientras la plataforma esté en uso.")
    punto("Contacto para temas de privacidad", "ok" if CONFIG["municipio"]["contacto"] else "aviso",
          "El aviso muestra: " + CONFIG["municipio"]["contacto"] + "." if CONFIG["municipio"]["contacto"] else
          "Falta. La ley pide que las personas sepan a quién escribir: ponlo en Ajustes, Contacto.")
    punto("Direcciones de los reportes", "ok" if direcciones.ACTIVO else "aviso",
          ("Cada reporte nuevo recibe su calle y barrio desde OpenStreetMap (Nominatim)." if direcciones.ACTIVO else
           "Apagado (DIRECCIONES=0): el Municipio verá solo la parroquia y las coordenadas.") +
          ("" if direcciones.CONTACTO or not direcciones.ACTIVO else " Recomendado: DIRECCIONES_CONTACTO con un correo del equipo."))
    punto("Fotos con datos personales", "ok",
          "No hay fotos." if fotos == 0 else _cuantos(fotos, "foto", "fotos") + ". El operador quita las que muestren caras o placas desde el detalle del reporte.")
    uso = round(100 * cap["usado_bytes"] / config.LIMITE_BYTES_BASE, 2)               # el mismo redondeo que en Servidor
    punto("Espacio de la base de datos", "ok" if uso < CONFIG["capacidad"]["aviso_porcentaje"] else "aviso", str(uso).replace(".", ",") + " % del espacio contratado.")
    punto("Sesiones", "ok", "Duran " + str(CONFIG["cuentas"]["sesion_horas"]) + " h (o " + _minutos(CONFIG["cuentas"]["inactividad_minutos"]) +
          " sin uso), viajan en una cookie que ningún script puede leer y se cierran al salir o al cambiar la clave.")
    return {"puntos": puntos, "alertas": sum(p["nivel"] == "alerta" for p in puntos), "avisos": sum(p["nivel"] == "aviso" for p in puntos)}


@router.get("/mapa-estado")
def estado_del_mapa(usuario=Depends(requiere("gestionar_sistema"))):
    """Prueba real: pide un mosaico a CARTO (y a OpenStreetMap) y cuenta cuanto tardo y por que falla."""
    return mapa.diagnosticar()


@router.get("/especificacion")
def especificacion(request: Request, usuario=Depends(requiere("gestionar_sistema"))):
    return request.app.openapi()


# ---------- datos antiguos (retencion) y respaldo ----------
@router.get("/retencion")
def estado_retencion(usuario=Depends(requiere("gestionar_retencion"))):
    with conexion() as con:
        archivos = con.cursor().execute("SELECT id, creado_en, antes_de, reportes, fotos, sha256, purgado_en FROM archivos_retencion "
                                        "ORDER BY id DESC LIMIT 50").fetchall()
        antiguo = con.execute("SELECT min(recibido_en) FROM reportes").fetchone()[0]
    columnas = ("id", "creado_en", "antes_de", "reportes", "fotos", "sha256", "purgado_en")
    return {"politica": CONFIG["retencion"], "reporte_mas_antiguo": antiguo, "archivos": [dict(zip(columnas, a)) for a in archivos]}


@router.post("/retencion/archivo")
def crear_archivo(pedido: PedidoDescargaArchivo, request: Request, usuario=Depends(requiere("gestionar_retencion"))):
    """Descarga un ZIP con los reportes y fotos anteriores a la fecha (nada se borra todavia). Queda anotado con su huella."""
    filtro = Filtros(hasta=pedido.antes_de)
    with conexion() as con:
        _exigir_clave(con, request, usuario, pedido.clave)
        archivo, nombre, sha, conteo = paquete.construir_zip(repositorio.iterar_para_exportar(con, filtro), False,
                                                             repositorio.iterar_fotos(con, pedido.antes_de))
        con.execute("INSERT INTO archivos_retencion (antes_de, reportes, fotos, sha256, usuario_id) VALUES (%s, %s, %s, %s, %s)",
                    (pedido.antes_de, conteo["reportes"], conteo["fotos"], sha, usuario["id"]))
        _evento(con, request, usuario, "archivar", str(conteo["reportes"]) + " reportes antes de " + pedido.antes_de.date().isoformat())
    return StreamingResponse(paquete.leer_por_partes(archivo), media_type="application/zip",
                             headers={"Content-Disposition": "attachment; filename=archivo_" + nombre, "X-Archivo-SHA256": sha})


@router.post("/retencion/purgar")
def purgar(pedido: PedidoPurga, request: Request, usuario=Depends(requiere("gestionar_retencion"))):
    """Borra los reportes (y sus fotos) anteriores a la fecha. Solo si ya se descargo un archivo que los cubre."""
    with conexion() as con:
        archivo = con.execute("SELECT antes_de, purgado_en FROM archivos_retencion WHERE id = %s FOR UPDATE", (pedido.archivo_id,)).fetchone()
        if archivo is None or archivo[0] < pedido.antes_de:
            raise HTTPException(status_code=409, detail="Primero descarga el archivo de esos datos (debe cubrir hasta esa fecha)")
        claves = [c[0] for c in con.execute("SELECT f.clave_objeto FROM fotos f JOIN reportes r ON r.id = f.reporte_id "
                                            "WHERE r.recibido_en < %s AND f.clave_objeto IS NOT NULL", (pedido.antes_de,)).fetchall()]
        claves += [c[0] for c in con.execute("SELECT s.clave_objeto FROM fotos_solucion s JOIN reportes r ON r.id = s.reporte_id "
                                             "WHERE r.recibido_en < %s AND s.clave_objeto IS NOT NULL", (pedido.antes_de,)).fetchall()]
        borrados = con.execute("DELETE FROM reportes WHERE recibido_en < %s", (pedido.antes_de,)).rowcount
        con.execute("DELETE FROM participantes p WHERE NOT EXISTS (SELECT 1 FROM reportes r WHERE r.participante_id = p.id) "
                    "AND NOT EXISTS (SELECT 1 FROM encuestas e WHERE e.participante_id = p.id) AND p.creado_en < %s", (pedido.antes_de,))
        con.execute("UPDATE archivos_retencion SET purgado_en = now() WHERE id = %s", (pedido.archivo_id,))
        _evento(con, request, usuario, "purgar", str(borrados) + " reportes antes de " + pedido.antes_de.date().isoformat())
    almacen.borrar_objetos(claves)
    cache.olvidar("estadisticas")
    return {"reportes_borrados": borrados}


@router.post("/respaldo.zip")
def respaldo(pedido: ConClave, request: Request, usuario=Depends(requiere("respaldo"))):
    """Respaldo completo (reportes con seudonimo, fotos, diccionario y manifiesto) para guardar fuera de la plataforma. Es la unica forma en
    que el administrador llega a los reportes: por eso pide su clave otra vez y cada descarga queda en la auditoria."""
    with conexion() as con:
        _exigir_clave(con, request, usuario, pedido.clave)
        archivo, nombre, sha, _ = paquete.construir_zip(repositorio.iterar_para_exportar(con, Filtros()), False, repositorio.iterar_fotos(con))
        _evento(con, request, usuario, "respaldo", sha[:16])
    return StreamingResponse(paquete.leer_por_partes(archivo), media_type="application/zip",
                             headers={"Content-Disposition": "attachment; filename=respaldo_" + nombre, "X-Archivo-SHA256": sha})
