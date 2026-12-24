# Arquitectura (versión 5.2)

## Cuatro capas, un flujo

```mermaid
flowchart LR
  subgraph Captura
    A[App PWA] --- B[APK Android / IPA iOS]
  end
  subgraph Servidor["Servidor (FastAPI: local, Render o servidor del Municipio)"]
    C[API REST /api/v1]
    Q[Calidad al llegar]
    P[Panel por roles]
  end
  subgraph Datos
    D[(PostgreSQL + PostGIS)]
    F[(Fotos: en la base<br/>o S3/R2/B2)]
    R[(Redis opcional)]
  end
  A -- JSON + llave del celular --> C
  C --> Q --> D
  C --> F
  C -. límites y caché .-> R
  P -- cookie HttpOnly --> C
  D --> X[Dataset versionado<br/>CSV · GeoJSON · ZIP]
```

1. **Captura**: la app del participante (una PWA; las apps de Android e iOS la empaquetan con Capacitor). Funciona sin internet:
   los reportes esperan en IndexedDB y se envían solos al volver la señal.
2. **Recepción y almacenamiento**: API REST en FastAPI; valida cada dato, limpia las fotos por dentro y guarda en PostgreSQL + PostGIS.
3. **Calidad y visualización**: el puntaje de 6 dimensiones se calcula al llegar cada reporte; el panel muestra tablero, mapa,
   calidad e incidencias según el rol.
4. **Resultados**: exportaciones versionadas con manifiesto y huellas SHA-256, versión publicable sin seudónimos.

## Módulos del servidor

| Archivo | Qué hace |
|---|---|
| `main.py` | Arma la aplicación, aplica migraciones, crea la primera cuenta, limpia sesiones y auditoría vieja |
| `config.py` / `configuracion.json` | Variables de entorno y reglas (categorías, zona, calidad, límites, retención, cuentas) |
| `base.py` | Pool de conexiones (con tiempo máximo por consulta) y migraciones con candado |
| `cuentas.py` | Contraseñas scrypt, sesiones JWT guardadas en la base, bloqueo por intentos, primera cuenta |
| `permisos.py` | Tabla de permisos por rol y dependencias `requiere(...)` |
| `rutas_publicas.py` | Participante: configuración, enviar, parecidos, mis reportes, retirarse, encuesta |
| `rutas_auth.py` | Entrar, salir, quién soy, cambiar contraseña |
| `rutas_datos.py` | Visualizador y operador: lista, detalle, fotos, mapa, tablero, participación, exportaciones |
| `rutas_operador.py` | Operador: resumen e informe de incidencias, cambio de estado, decisión de calidad, quitar fotos |
| `atencion.py` | Reglas del trabajo diario: grupos de la Bandeja, plazos y avisos, a quién sugerir, asignar, terminar, devolver, reabrir y deshacer |
| `rutas_cuadrillas.py` | Cuadrillas: sugerencias y avance para el operador; «Mis lugares», terminar y no se pudo para la cuadrilla |
| `rutas_admin.py` | Administrador: cuentas, zonas, participantes, importar, sistema, seguridad, retención y respaldo |
| `repositorio.py` | Todo el SQL (parametrizado), con los filtros comunes de zona, tiempo, hora, área y estado |
| `calidad.py` | Seis dimensiones, puntaje, estado y señales de confianza |
| `fotos.py` / `almacen.py` | Revisión estructural del JPEG (sin EXIF ni datos pegados) y dónde se guarda la foto |
| `cache.py` | Caché con vencimiento y limitador de pedidos (memoria o Redis) |
| `paquete.py` | CSV y GeoJSON por partes, ZIP versionado en archivo temporal |
| `app_movil.py` | Arma el paquete con el que la app instalada se pone al día, con su huella |
| `clima.py` | El tiempo que hace en Loja para la entrada del panel (MET Norway). `CLIMA=0` lo apaga |
| `mapa.py` | Mosaicos del mapa por el servidor (la llave de CARTO nunca sale) |
| `rutas_compartir.py` | Solo en la instalación local con túnel: enlace https y QR para abrir la app desde celulares |

Recorrido de un reporte, archivo por archivo, y recetas para los cambios comunes: [GUIA_DEL_CODIGO.md](GUIA_DEL_CODIGO.md).

## Análisis de los seis conceptos de backend

| Concepto | ¿Se aplica? | Cómo y por qué |
|---|---|---|
| **REST vs. GraphQL** | REST | Las pantallas piden recursos fijos (lista, detalle, tablero, mapa). Con filtros por parámetros y endpoints de agregación (`/estadisticas`, `/mapa-datos`) ya se pide «solo lo necesario» sin la complejidad de GraphQL (caché HTTP, límites de consulta, n+1). Si aparecen muchos clientes distintos, GraphQL se podría poner encima del mismo repositorio. |
| **Autenticación JWT** | Sí | Al entrar, el servidor firma un JWT (HS256, con `jti`, versión de la clave y vencimiento) y lo guarda en una cookie **HttpOnly, SameSite=Strict**: ningún script puede robarlo. A diferencia de un JWT «puro», cada pedido revisa en la tabla `sesiones` que no esté cerrado: así salir, cambiar la clave o desactivar una cuenta corta el acceso al instante, también con varios servidores. |
| **Relaciones de base de datos** | Sí | Uno a muchos: participante → reportes → fotos (hasta 5) → historial de atención; usuario → sesiones; zona → reportes. Todo con claves foráneas y `ON DELETE CASCADE` donde corresponde (el retiro de un participante borra en cascada). Ver [BASE_DE_DATOS.md](BASE_DE_DATOS.md). |
| **Caché (Redis)** | Sí, opcional | El tablero (20 s) y las zonas (5 min) se guardan en caché; los mosaicos del mapa en memoria y en el navegador (1 día). Con `REDIS_URL` la caché y los límites se comparten entre servidores; sin ella, viven en memoria (suficiente para un solo servidor, como el piloto). |
| **Colas de mensajería (Kafka, RabbitMQ)** | No por ahora, con camino preparado | El volumen esperado (cientos a pocos miles de reportes por día) lo absorbe PostgreSQL sin cola; la calidad tarda milisegundos y el celular ya tiene su propia cola sin conexión. Kafka o RabbitMQ añadirían un servicio siempre encendido (contra el requisito de no pagar). Si se necesitan tareas en segundo plano (avisos al municipio, miniaturas), el siguiente paso es una tabla `tareas` con `SELECT ... FOR UPDATE SKIP LOCKED` en la misma base, o Render Key Value como cola. |
| **Balanceo de carga** | Preparado | El servidor no guarda estado propio: sesiones en la base, límites y caché en Redis (opcional), fotos en la base o en S3. Se pueden poner varias copias detrás del balanceador de Render (plan pago) o de Nginx/HAProxy sin cambiar código. `CONFIAR_EN_PROXY=1` toma la IP real del visitante. |

## Otros cuatro errores comunes, revisados

Las notas del equipo traían una lista de errores típicos de un backend. Cómo está el sistema frente a cada uno:

| Error | Estado en el sistema |
|---|---|
| No indexar la base | Índices en todo lo que se filtra (ubicación GiST, fechas, zona, categoría y fecha, participante, estados). Probado con 100.000 reportes: las listas y el mapa responden en menos de 80 ms ([BASE_DE_DATOS.md](BASE_DE_DATOS.md)) |
| No poner límites de uso | Límites por IP y por código de participante para reportes, por IP para consultas, ingresos y mosaicos del mapa; tamaño máximo de cada envío y tiempo máximo por consulta |
| No usar caché | Resumen (20 s), zonas (5 min), mosaicos del mapa (en el servidor, en el navegador y en el celular) y configuración de la app guardada para abrir sin internet |
| Confiar en lo que escribe el usuario | Todo se valida dos veces: en la app (para avisar rápido) y en el servidor con modelos estrictos; además la base tiene `CHECK` en estados, rangos y tamaños. Las fotos se reabren y se limpian; el texto se muestra siempre como texto |

## Reportes del mismo problema

Que diez personas reporten el mismo bache no es un error de datos: es una señal de que el problema existe y molesta. Por eso un reporte
nuevo del mismo tipo, a menos de 25 m de un problema que sigue abierto (últimos 30 días), se une a ese problema (`principal_id`) en lugar
de descartarse. El operador ve un solo renglón con «Confirmado por N personas más», el seguimiento se aplica a todo el grupo y, con 3
confirmaciones, la prioridad sube sola. Para el análisis, el dataset depurado trae un reporte por problema con su número de
confirmaciones y el crudo los trae todos. Solo se descarta el doble envío de la misma persona en pocos minutos.

## Sesión del participante

El participante no tiene cuenta. Su identidad es un código al azar y una llave secreta guardados en el celular. Para que no la pierda si
el navegador borra sus datos (Safari lo hace tras 7 días sin abrir un sitio), el servidor deja además una cookie HttpOnly que solo viaja
a `/api/v1/participante/recuperar`; al abrir la app sin código, se pide esa ruta y se recupera el mismo código con sus reportes. En las
apps instaladas el almacenamiento no se borra solo, y en cualquier caso queda el código de recuperación de la pestaña Ayuda.

## Escalar del piloto al despliegue real

- El panel ya no descarga todos los reportes: pide **páginas** (40 por vez, con cursor por id) y el mapa pide solo el **área visible**;
  si hay más de 2 500 puntos llegan **agrupados** en celdas.
- Exportaciones por partes con cursores del servidor (no cargan la tabla en memoria). El ZIP se arma en un archivo temporal.
- Índices: espacial (GiST) en ubicación y zonas, por fecha de llegada y de captura, por zona y fecha, y parcial para incidencias abiertas.
- Cada consulta tiene un tiempo máximo (20 s) y cada envío un tamaño máximo (4 MB con 5 fotos).
- Datos antiguos: se archivan (ZIP con huella) y solo después se pueden borrar de la base. Ver [DESPLIEGUE_EN_LA_NUBE.md](../guias/DESPLIEGUE_EN_LA_NUBE.md).
- Para el Municipio: `despliegue/servidor-propio/` levanta varios procesos detrás de Caddy (HTTPS) con Redis compartido y respaldo
  diario. Ver [DESPLIEGUE_MUNICIPIO.md](../guias/DESPLIEGUE_MUNICIPIO.md).
