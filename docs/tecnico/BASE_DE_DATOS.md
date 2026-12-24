# Base de datos (versión 5.1)

PostgreSQL 16 o 17 con PostGIS 3. Las tablas se crean solas al encender el servidor (migraciones `backend/migraciones/001` a `010`,
cada una en una sola transacción y con candado para que dos servidores no migren a la vez). La migración 009 convierte una base de la
versión 4 sin perder reportes, fotos ni encuestas.

## Modelo

```mermaid
erDiagram
  participantes ||--o{ reportes : "envía"
  participantes ||--o| encuestas : "responde"
  reportes ||--o{ fotos : "tiene (máx. 5)"
  reportes ||--o{ historial_atencion : "seguimiento"
  zonas |o--o{ reportes : "contiene"
  reportes |o--o{ reportes : "mismo problema (principal_id)"
  usuarios ||--o{ sesiones : "abre"
  usuarios |o--o{ historial_atencion : "registra"
  usuarios |o--o{ eventos : "auditoría"
  usuarios |o--o{ archivos_retencion : "archiva"
  reportes ||--o{ asignaciones : "alguien va"
  usuarios |o--o{ asignaciones : "cuadrilla"
  reportes ||--o| pedidos_primero : "va primero"
  reportes ||--o{ opiniones_arreglo : "¿quedó bien?"

  participantes { text id PK "código al azar" text token_hash "huella de la llave del celular" }
  reportes { int id PK uuid id_cliente UK text participante_id FK text categoria geography ubicacion "Point 4326" int zona_id FK int principal_id FK "reporte principal del problema" smallint num_fotos real puntaje_calidad text estado_calidad text estado_atencion text prioridad }
  fotos { int id PK int reporte_id FK smallint orden "1 a 5" bytea datos "o clave_objeto en S3" }
  zonas { int id PK text nombre UK geometry geom "MultiPolygon 4326" }
  historial_atencion { bigint id PK int reporte_id FK int usuario_id FK text estado_nuevo text nota }
  usuarios { int id PK text usuario UK text rol text clave_hash "scrypt" int clave_version bool debe_cambiar_clave }
  sesiones { text jti PK int usuario_id FK timestamptz vence_en bool revocada }
  asignaciones { int id PK int reporte_id FK int cuadrilla_id FK "vacío: una persona sin cuenta" text encargado date para text estado text motivo text nota }
  pedidos_primero { int reporte_id PK int usuario_id FK text motivo }
  opiniones_arreglo { int reporte_id PK text participante_id PK bool quedo_bien }
```

## Decisiones

| Decisión | Por qué |
|---|---|
| `participantes` como tabla propia (antes el código solo vivía en cada reporte) | Normaliza la relación uno a muchos y permite que el **retiro** sea un solo `DELETE` que borra en cascada reportes, fotos, historial y encuesta |
| `fotos.reporte_id` + `orden` (antes `reportes.foto_id`) | Hasta 5 fotos por reporte; `UNIQUE (reporte_id, orden)` y `CHECK (orden BETWEEN 1 AND 5)`. Un disparador mantiene `reportes.num_fotos` para la calidad y las listas sin unir tablas |
| `fotos.datos` o `fotos.clave_objeto` | Las fotos pueden vivir en la base (simple) o en un almacén S3 (R2, B2): `CHECK` exige una de las dos |
| Zonas como polígonos PostGIS y un disparador que asigna `zona_id` | Filtrar por zona es un índice, no un cálculo en cada consulta; al cambiar las zonas se reasignan todos los reportes |
| `geography(Point)` para la ubicación | Distancias en metros reales (`ST_DWithin`) con índice GiST |
| Estados con `CHECK` (calidad, atención, prioridad, rol) | La base rechaza valores inventados aunque falle la validación de la API |
| Claves malas por cuenta y conexión (migración 019) | La tabla `intentos_acceso` frena a quien falla sin tocar a los demás. Se limpia sola al día |
| Huella de la conexión en `reportes.red` (migración 019) | Para que varios avisos de una misma conexión no cuenten como muchos vecinos. Va con índice parcial y queda vacía a los 30 días |
| Una asignación viva por problema (migración 018) | Un índice único parcial lo garantiza aunque dos operadores asignen a la vez. Las terminadas se conservan: son la historia de quién fue |
| `historial_atencion.antes` | Lo que había antes de cada cambio, para que «Deshacer» devuelva el caso exactamente como estaba |
| Sesiones en la base | Cierre inmediato de sesión con varios servidores |
| `archivos_retencion` | Nada se borra sin que exista antes un archivo descargado con su huella SHA-256 |
| `reportes.principal_id` (migración 010) | Varios reportes del mismo problema quedan unidos al primero sin borrar ninguno. El número de confirmaciones se calcula al consultar (personas distintas con reporte válido), así nunca queda desactualizado |

## Cuánto cabe

Un reporte sin foto ocupa unos 600 bytes con sus índices; una foto, unos 60–120 KB (800 px, JPEG 70 %).

| Base | Solo reportes | Con 0,6 fotos por reporte en la base |
|---|---|---|
| Neon gratis (0,5–1 GB) | ~1 millón | ~10 000 |
| Azure for Students (32 GB) | ~50 millones | ~500 000 |
| Fotos en R2/B2 (10 GB gratis) + Azure | ~50 millones | ~120 000 fotos en el almacén (más con plan pago) |

Para el piloto (300 reportes) sobra todo; para el despliegue real en Loja, Azure con fotos en la base aguanta años. El panel avisa al 70 % y al 90 %.

## Prueba con 100.000 reportes

Se cargaron 100.000 reportes sintéticos repartidos en un año sobre la zona del piloto (8 de diciembre de 2026, servidor de 2 núcleos,
un proceso, PostgreSQL en la misma máquina). Ocupan 58 MB con índices. Resultados:

| Operación | Tiempo |
|---|---|
| Recibir un reporte (validación, zona, agrupación del mismo problema y calidad), 10 a la vez | 91 ms de mediana, p95 175 ms |
| Lista de 50 reportes con el total / página siguiente | 25 ms / 9 ms |
| Lista filtrada por zona, periodo y hora del día | 17 ms |
| Bandeja del operador (un renglón por problema) | 11 ms |
| Mapa de toda la ciudad (agrupado) / de una cuadra (puntos) | 78 ms / 6 ms |
| Resumen de todo el año sin caché / de los últimos 30 días | 515 ms / 67 ms |
| Exportar todo en CSV (29 MB) / paquete ZIP | 4 s / 7 s, con memoria estable (el ZIP se arma en disco) |
| Recalcular calidad y agrupación de los 100.000 | 26 s |

La búsqueda del problema abierto más cercano usa el índice espacial y el de categoría y fecha (0,7 ms). El servidor usó unos 160 MB de
memoria durante toda la prueba.
