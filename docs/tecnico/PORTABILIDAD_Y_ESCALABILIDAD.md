# Portabilidad y escalabilidad

## Portabilidad (versión móvil u otros clientes)

El servidor no sabe nada del formulario: solo expone una **API versionada y documentada** (`/api/v1`, especificación en `docs/tecnico/openapi.json`,
la versión viva se descarga en el panel: Sistema → API). Cualquier cliente puede usarla.

| Camino | Esfuerzo | Cómo |
|---|---|---|
| Instalar el formulario como app (PWA) | Ya está | Safari: Compartir > Añadir a pantalla de inicio. Chrome: Instalar app |
| Apps de Android e iOS | **Ya está (v5)** | `movil/` con **Capacitor**; GitHub Actions genera el APK y el IPA ([APPS_MOVILES.md](../guias/APPS_MOVILES.md)) |
| App nativa o Flutter / React Native | Medio | Generar el cliente desde `docs/tecnico/openapi.json`; la lógica de cola y de precisión (`js/cola.js`, `js/ubicacion.js`) está escrita para trasladarse |
| Otra ciudad | Bajo | Cambiar `zona` y `categorias` en `configuracion.json` |
| Otro servidor | Bajo | `Dockerfile` y `render.yaml` incluidos; el servidor no guarda estado propio |

## Escalabilidad (versión 5)

Un reporte sin foto ocupa unos 600 bytes con índices; una foto reducida (800 px), 60 a 120 KB.

| Base | Solo reportes | Con fotos en la base (0,6 por reporte) |
|---|---|---|
| Neon gratis (0,5–1 GB) | ~1 millón | ~10 000 |
| **Azure for Students (32 GB)** | ~50 millones | ~500 000 |

El panel (administrador → Sistema → Servidor) muestra el uso, el nivel de aviso (70 % y 90 %) y cuántos reportes caben.

### Escalera para crecer

| Nivel | Cuándo | Qué hacer | Cambio de código |
|---|---|---|---|
| 0. Piloto | Hoy | Render gratis + Azure 32 GB | Ninguno |
| 1. Fotos fuera de la base | Si la base pasa el 70 % | `ALMACEN_FOTOS=s3` con Cloudflare R2 o Backblaze B2 | Ninguno (variables) |
| 2. Archivo de datos antiguos | Cada año | Panel → Datos → Datos antiguos (archivo con huella y después borrado) | Ninguno |
| 3. Varios servidores | Muchas personas a la vez | Render con varias instancias (pago) o Nginx/HAProxy + `REDIS_URL` para límites y caché compartidos | Ninguno: el servidor no guarda estado |
| 4. Tareas en segundo plano | Avisos al municipio, miniaturas | Tabla `tareas` con `FOR UPDATE SKIP LOCKED` o Render Key Value como cola | Acotado |
| 5. Tablas muy grandes | > 10 millones de reportes | Particionar `reportes` por mes y vistas materializadas para el tablero | Migración nueva |

### Qué ya está resuelto
- Pool de conexiones configurable (`POOL_MAX`) y tiempo máximo por consulta (`TIEMPO_MAXIMO_CONSULTA_MS`).
- El panel pide páginas de 40 reportes y el mapa solo el área visible; con más de 2 500 puntos llegan agrupados en celdas.
- Exportaciones por partes con cursores del servidor; ZIP en archivo temporal.
- Índices espaciales (GiST), por fecha de llegada y de captura, por zona y fecha, y parcial para incidencias abiertas.
- Caché del tablero (20 s) y de las zonas (5 min); mosaicos del mapa en memoria y en el navegador.
- Calidad: 20 000 reportes recalculados en pocos segundos, sin cargar la tabla en memoria.
