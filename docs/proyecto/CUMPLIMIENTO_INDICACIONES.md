# Cumplimiento de las indicaciones y del feedback del primer avance

Referencias: `Practicum_MCS_Indicaciones.pptx`, el PDF del Prácticum y las observaciones de las tutoras al primer avance (noviembre de 2026).
Estados: **Cubierto** (hay código y prueba) · **Parcial** (falta algo que depende del equipo o del piloto) · **Pendiente** (lo hace el equipo).

## Observaciones del primer avance (versión 5.0)

| Observación | Estado | Dónde |
|---|---|---|
| Reporte con incidencia | Cubierto | Estado de atención, prioridad e historial (`rutas_operador.py`, migración 009); informe imprimible y CSV (panel → Informe); el participante ve el estado en «Mis reportes» |
| Filtros por zonas, tiempo, etc. | Cubierto | `backend/filtros.py` (zona, periodo, hora del día, tipo, calidad, atención, prioridad, texto, área); zonas PostGIS; `test_incidencias_y_zonas.py` |
| Base de datos: prolongación de los datos y almacenamiento | Cubierto | Azure 32 GB ([guía](../guias/DESPLIEGUE_EN_LA_NUBE.md)); respaldo, archivo con huella antes de borrar, limpieza automática; fotos opcionales en S3; avisos de capacidad |
| Cuatro roles (reporta, visualizador sin permisos de admin, municipio de corto plazo, administrador sin opciones de visualizador) | Cubierto | `backend/permisos.py`, `test_roles.py` (matriz de 26 rutas) |
| Hasta 5 fotos por reporte | Cubierto | `fotos` 1‑N, `test_hasta_cinco_fotos_por_reporte`, app con miniaturas |
| Quitar demo y datos de prueba | Cubierto | Sin ejemplos, dataset sintético, validación v1, prueba en vivo, medición de velocidad, modo presentación ni pestaña Defensa |
| PWA + APK de Android + iOS (solo entregables) | Cubierto; el APK está probado en Android | PWA en `/`; `movil/` + `.github/workflows/apps.yml` (APK firmado e IPA sin firmar en Releases) |
| Subir un escalón en escalabilidad | Cubierto | Paginación y mapa por área con agrupación, exportaciones por partes, caché/límites en Redis opcional, servidor sin estado ([ARQUITECTURA.md](../tecnico/ARQUITECTURA.md)) |
| Base de 30 GB gratis, siempre encendida, fácil de integrar | Cubierto | Azure Database for PostgreSQL (Azure for Students, 32 GB, 12 meses) + plan B Oracle Always Free |
| Accesibilidad: botones ocultos por el teclado / no se intuía bajar | Cubierto | Barra de acciones fija encima del teclado, aviso «Ver más», `js/teclado.js`, `interactive-widget=resizes-content` |
| Una sola versión del proyecto, ordenada, igual a GitHub | Cubierto | Este repositorio; los documentos de entrega en `docs/entregables` |
| Contraseñas | Cubierto | [SEGURIDAD.md](../tecnico/SEGURIDAD.md) (scrypt, clave temporal, dónde vive cada secreto) |
| Pruebas de seguridad | Cubierto | [INFORME_SEGURIDAD_V5.md](historial/INFORME_SEGURIDAD_V5.md), `test_seguridad.py`, CI con pip-audit, bandit y gitleaks |

## Revisión de pantallas, datos y entrega (versión 5.2)

| Pedido | Estado | Dónde |
|---|---|---|
| Flujos más intuitivos en cada ventana | Cubierto | Bienvenida con consentimiento único, categorías compactas, resumen más claro, un solo estado en «Mis reportes» (`frontend/index.html`, `js/main.js`, `js/participante.js`) |
| ¿Bastan las 4 categorías? | Cubierto | Siete categorías por dependencia que atiende (`configuracion.json`), con los mismos ids para los datos viejos |
| Que corra bien en el celular más lento | Cubierto | Sin desenfoques ni animaciones continuas, modo liviano automático, una fuente menos (`css/estilo.css`, `js/tema.js`) |
| Logo y marca propios | Cubierto | `logo-marca.svg`, íconos y pantallas de inicio generados con `scripts/generar_marca.py` |
| Qué datos son de verdad obligatorios para investigar | Cubierto | Datos automáticos (migración 011; la gravedad se quitó en la 5.4 por ser un paso de más); explicación en el diccionario de datos y en la presentación |
| Correrlo en local con un clic y explicar las claves | Cubierto | `iniciar.cmd`, [INSTALAR_EN_LOCAL.md](../guias/INSTALAR_EN_LOCAL.md) |
| Estructura y documentación para entregarlo a otra persona | Cubierto | `docs/` reorganizado, [GUIA_DEL_CODIGO.md](../tecnico/GUIA_DEL_CODIGO.md), [DECISIONES.md](../tecnico/DECISIONES.md), docstrings |

## Segunda revisión del equipo (versiones 5.3 y 5.4)

| Pedido | Estado | Dónde |
|---|---|---|
| Que la prioridad suba en las zonas con muchos reportes | Cubierto | `prioridad` en `configuracion.json`, `_priorizar_por_zona` en `repositorio.py`; `test_calidad.py` |
| ¿Sirve el botón de mejorar la ubicación? | Cubierto | Rediseñado: «Buscar otra vez» solo cuando hace falta y empieza de cero (`js/main.js`) |
| Tomar fotos desde la app, con un solo botón | Cubierto | «Agregar foto»: en iPhone abre el menú del sistema; en Android, «Tomar foto» o «Elegir de la galería» (`js/main.js`) |
| Quitar «¿Qué tan grave es?» | Cubierto | Ya no se pide; la columna queda para los reportes de la 5.2 y 5.3 |
| Pedir la ubicación al aceptar el aviso, no al elegir el problema | Cubierto | `aceptarBienvenida` y `ubicacionEnSegundoPlano` (`js/main.js`) |
| Ver lo que se reportó en «Mis reportes» | Cubierto | Al tocar un reporte: texto, fotos, mapa y en qué va (`js/participante.js`, `/api/v1/mis-reportes/fotos/{id}`); `test_publico.py` |
| Limpiar versiones viejas en Docker | Cubierto | Solo corre `observatorio-loja-local`; respaldo de la base vieja fuera del repositorio |

## Revisión del equipo antes del piloto (versión 5.1)

| Pedido | Estado | Dónde |
|---|---|---|
| Que el Municipio pueda usarlo sin cuentas estudiantiles | Cubierto | `despliegue/servidor-propio/` (un comando, con HTTPS y respaldo) y [DESPLIEGUE_MUNICIPIO.md](../guias/DESPLIEGUE_MUNICIPIO.md) (opciones, costos, ley y traspaso) |
| La ubicación tardaba en calcularse | Cubierto | El GPS empieza al elegir el tipo de problema, se puede seguir con ±50 m y los mosaicos se piden antes (`js/ubicacion.js`, `js/geomapa.js`, `sw.js`) |
| Que los reportes no se pierdan al volver a entrar | Cubierto | Cookie HttpOnly de recuperación (`/api/v1/participante/recuperar`), almacenamiento persistente y código de recuperación; `test_la_sesion_del_participante_se_recupera_sola` |
| Qué hacer con los reportes repetidos | Cubierto | Se agrupan como confirmaciones del mismo problema; solo el doble envío se descarta (migración 010, `test_calidad.py`) |
| Revisar bugs y lógica | Cubierto | Ver «Correcciones» de la versión 5.1.0 en el `CHANGELOG.md`; prueba con 100.000 reportes en [BASE_DE_DATOS.md](../tecnico/BASE_DE_DATOS.md) |

## Producto (ruta de trabajo)

| Indicación | Estado | Evidencia |
|---|---|---|
| App móvil o web responsive, con consentimiento previo | Cubierto | `frontend/`, `movil/`, consentimiento v3 |
| GPS con precisión, fecha, categoría, descripción y foto | Cubierto | `js/ubicacion.js`, `esquemas.py` |
| Registro sin conexión | Cubierto | `js/cola.js` (IndexedDB), `sw.js` |
| Contrato de datos mínimo | Cubierto | [contrato_datos.md](../tecnico/CONTRATO_DE_DATOS.md), [diccionario_datos.md](../tecnico/DICCIONARIO_DE_DATOS.md) |
| Sin datos personales | Cubierto | Seudónimos con llave; `test_nadie_del_equipo_ve_el_codigo_real_del_participante` |
| API REST + PostgreSQL/PostGIS con validaciones y control de acceso | Cubierto | `backend/`, 55 operaciones, `docs/tecnico/openapi.json` |
| Importar y exportar (CSV, GeoJSON), exportaciones versionadas | Cubierto | Panel → Exportar y Datos |
| Calidad: seis dimensiones, puntaje 0‑100, aceptar/revisar/descartar | Cubierto | `backend/calidad.py`, panel → Calidad |
| Dashboard geoespacial con mapas, filtros e indicadores | Cubierto | Panel del visualizador (Resumen, Mapa, Calidad) |
| Derecho a retirarse | Cubierto | App → Ayuda; administrador → Participantes |
| Fotos identificables se descartan | Cubierto | Operador → quitar foto; fotos sin EXIF |
| Entorno reproducible y pruebas automáticas | Cubierto | Docker, GitHub Actions |

## Proceso y entregables académicos

| Indicación | Estado | Dónde |
|---|---|---|
| Documento de diseño, consentimiento, benchmarking, ficha del dataset, calidad, plan del piloto, informe de pruebas, manuales | Cubierto (versión 5) | `docs/entregables/` |
| Bitácora semanal | Cumplido | `docs/proyecto/BITACORA.md` y `docs/entregables/Bitacora_semanal_MCS_Loja.docx`: plan del 29 de octubre, división del trabajo, 96 horas por estudiante (sesiones de 2 h de lunes a jueves en el laboratorio según el cronograma de 10 semanas, campo del piloto y exposiciones), hitos del cronograma, horas por semana y actividades con evidencia |
| Plan individual y fichas de lectura | Los entrega cada integrante | EVA |
| Prueba de humo y piloto con ciudadanos | Cumplido: el piloto terminó el 17 de diciembre de 2026 y sirvió para probar el sistema completo; sus resultados van en los informes | `docs/entregables/Plan_del_piloto…` · bitácora, semana 8 |
| Resultados del cuestionario de experiencia y del piloto | En curso: se consolidan en el informe del piloto | Encuesta dentro de la app; panel → Calidad y Exportar |
| Informe técnico final, presentación y demostración | Planificado para la entrega final (7 de enero de 2027) | Bitácora, semana 10 |
