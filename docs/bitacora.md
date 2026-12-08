# Bitácora del proyecto MCS Loja

Registro semanal de horas, actividades y evidencias (lo pide la ruta de trabajo, diapositiva 14: «Registro en /docs de horas dedicadas, actividades realizadas y evidencias»).

**Cómo leerla.** Lo que está escrito sale del historial de versiones (`CHANGELOG.md`), de los archivos del repositorio o de hechos que el equipo contó. **Las horas, quién hizo cada cosa, las reuniones y las causas de los problemas quedan como `[completar]`**: no se pueden saber desde el código y es un registro del equipo. Las semanas se cuentan de lunes a domingo desde el 26 de octubre de 2026 (cronograma de 10 semanas hasta el 7 de enero de 2027): si su semana 1 fue otra, ajusten las fechas.

## Resumen de horas

| Semana | Carlos | Emilio | Abraham | Total |
|---|---|---|---|---|
| Semana 1 | [completar] | [completar] | [completar] | [completar] |
| Semana 2 | [completar] | [completar] | [completar] | [completar] |
| Semana 3 | [completar] | [completar] | [completar] | [completar] |
| Semana 4 | [completar] | [completar] | [completar] | [completar] |
| Semana 5 | [completar] | [completar] | [completar] | [completar] |
| Semana 6 | [completar] | [completar] | [completar] | [completar] |
| Semana 7 | [completar] | [completar] | [completar] | [completar] |
| Semana 8 | [completar] | [completar] | [completar] | [completar] |
| Semana 9 | [completar] | [completar] | [completar] | [completar] |
| Semana 10 | [completar] | [completar] | [completar] | [completar] |
| **Total** | | | | |

## Registro semanal

### Semana 1 · 26 oct – 1 nov 2026 · Arranque y diseño

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por confirmar fecha | Lectura de la ruta de trabajo y de la bibliografía base; primeras decisiones de alcance (zona de Loja, categorías, consentimiento). | Documento de diseño, consentimiento y benchmarking (docs/entregables) | [completar] |

### Semana 2 · 2 – 8 nov 2026 · Diseño y primeras versiones

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Jue 5 nov | Jornada de poco avance (el equipo la recuerda así). | Causa: [completar] | [completar] |
| Por confirmar fecha | Contrato de datos de 12 campos y modelo de la base geoespacial; primeras versiones 2.x (puntaje de calidad, GeoJSON, roles, envío sin conexión, retiro de participantes). | docs/contrato_datos.md · CHANGELOG (2.x) | [completar] |

### Semana 3 · 9 – 15 nov 2026 · Desarrollo

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por confirmar fecha | Desarrollo de la app y del backend; pruebas manuales con los 2 iPhones y 1 Android del equipo. | docs/pruebas_celulares.md (por llenar) | [completar] |

### Semana 4 · 16 – 22 nov 2026 · Versiones 3.0 y 4.0

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Mié 18 nov | Versión 3.0.0: backend en capas, API versionada, idempotencia, seguridad por roles, formulario en tres pasos con medidor de GPS y panel de administración. 69 pruebas de Python y 14 de JavaScript. | CHANGELOG 3.0.0 · backend/ · frontend/ | [completar] |
| Sáb 21 nov | Revisión de las indicaciones del Prácticum: arquitectura de cuatro capas (diap. 5) y entregables por estudiante (diap. 13). Los roles son solo en papel: los tres hacen todo juntos. | Capturas de las diapositivas 5 y 13; Practicum_MCS_Indicaciones | [completar] |
| Dom 22 nov | Versión 4.0.0: un solo panel (Inicio, Mapa, Reportes, Calidad, Participantes, Sistema, Defensa), calidad calculada en el servidor, señales de confianza, app con pestañas, prueba en vivo, paquete ZIP versionado. 99 pruebas de Python y 15 de JavaScript. | CHANGELOG 4.0.0 · migraciones 006 y 007 | [completar] |

### Semana 5 · 23 – 29 nov 2026 · Versión 4.1: mapa y seguridad

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Jue 26 nov | Arreglo del mapa: CARTO exige llave desde el 25 de septiembre de 2026. La llave queda solo en el servidor y los mosaicos pasan por /api/v1/mapa con respaldo de OpenStreetMap. | backend/mapa.py · backend/rutas_mapa.py · CHANGELOG 4.1.0 | [completar] |
| Jue 26 nov | Revisión de seguridad con apoyo de IA: se verificó cada hallazgo contra el código real; se corrigió el límite de tamaño de envíos, las sesiones cerradas, la IP reenviada, el X-Request-ID, los repetidos que llegan a la vez o en desorden y el índice de la base que nunca se había creado (migración 008). | docs/SEGURIDAD.md · backend/tests/test_seguridad_v41.py | [completar] |
| Jue 26 nov | Decisión: sin cuentas de usuario en el piloto; identidad por código al azar más llave secreta por celular. | backend/repositorio.py (comprobar_token) · migración 008 | [completar] |
| Jue 26 nov | Eliminación de scripts sueltos (analisis/, tareas.py, verificar.py): todo pasa al panel (descargas, API, capacidad, medir velocidad). | frontend/admin/sistema.js · CHANGELOG 4.1.0 | [completar] |
| Jue 26 nov | Actualización de los 9 documentos Word y de la documentación del repositorio. | docs/entregables · docs/*.md | [completar] |

### Semana 6 · 30 nov – 6 dic 2026 · Cierre de la 4.1 y preparación de la exposición

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Lun 30 nov | Revisión de seguridad a fondo: pruebas con entradas hostiles (SQL, JSON anidado, archivos falsos, rutas con ../); fotos revisadas por dentro (solo JPEG real, sin EXIF ni datos pegados); dependencias sin vulnerabilidades conocidas (pip-audit). | backend/fotos.py · test_seguridad_v41.py | [completar] |
| Lun 30 nov | «Validación v1» dentro del panel (dataset sintético y calificación de CSV sin guardar) como entregable de scripts de validación; código de recuperación del participante; descarga de la encuesta en CSV; prueba que impide subir secretos a GitHub. | backend/validacion.py · test_repositorio_limpio.py | [completar] |
| Mar 1 dic | Presentación de avance de 17 diapositivas con capturas de la app y del panel, y guía de estudio en PDF con preguntas probables, fortalezas y debilidades. | Documentos/Presentacion_avance_MCS_Loja.pptx · Guia_de_estudio_MCS_Loja.pdf | [completar] |
| Mar 1 dic | Corrección de un defecto de la interfaz: el resultado de Validación v1 desaparecía al refrescarse el panel. | frontend/admin/calidad.js | [completar] |
| Por registrar | Reunión semanal con la tutora (30 a 45 min). | Tema y acuerdos: [completar] | [completar] |

### Semana 7 · 7 – 13 dic 2026 · Despliegue y prueba de humo

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por registrar | Desplegar en Render y Neon; poner CARTO_API_KEY en Render; comprobar «Probar el mapa ahora» y «Medir velocidad». | Captura del panel · Sistema → Servidor | [completar] |
| Por registrar | Prueba de humo: 50 observaciones en el campus, con iPhone y Android reales. | docs/pruebas_celulares.md | [completar] |

### Semana 8 · 14 – 20 dic 2026 · Piloto (semana 1)

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por registrar | Convocatoria y acompañamiento de voluntarios; seguimiento diario del panel. | Panel · Inicio (avance del piloto) | [completar] |

### Semana 9 · 21 – 27 dic 2026 · Piloto (semana 2)

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por registrar | Cierre de la recolección; revisión de fotos y de reportes por revisar; encuesta de experiencia. | Panel · Defensa (encuesta) | [completar] |

### Semana 10 · 28 dic 2026 – 7 ene 2027 · Análisis, informe y entrega final

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por registrar | Calibrar umbrales con datos reales; dataset crudo y depurado; informe del piloto y ficha del dataset. | Paquete ZIP versionado | [completar] |
| Por registrar | Últimos 3 días: pruebas completas. Entrega final el jueves 7 de enero de 2027. | Repositorio y EVA | [completar] |

## Reuniones con la tutora

| Fecha | Temas | Acuerdos | Asistentes |
|---|---|---|---|
| [completar] | [completar] | [completar] | [completar] |
| [completar] | [completar] | [completar] | [completar] |

## Inventario de lo construido

Resumen de lo que existe hoy en el repositorio (útil para repartir las horas y para el informe final).

| Módulo | Qué incluye | Dónde está |
|---|---|---|
| Captura (app) | App web instalable en tres pasos; GPS con varias lecturas y medidor de precisión; minimapa con corrección del pin; foto opcional reducida en el celular; cola sin conexión con reenvío; aviso de reporte similar; consentimiento versionado; Mis reportes, Ayuda, encuesta, retiro y código de recuperación; modo claro/oscuro. | frontend/js · frontend/index.html |
| Recepción y datos | API REST con 40 operaciones; PostgreSQL + PostGIS con 8 migraciones; validaciones; tres roles; importación y exportación (CSV, GeoJSON, ZIP con huellas); auditoría; límites de envío; fotos revisadas por dentro. | backend/ · backend/migraciones |
| Calidad | Seis dimensiones con pesos y umbrales en configuración; señales de confianza; detección de repetidos con concurrencia; calibrador; Validación v1 con dataset sintético. | backend/calidad.py · backend/validacion.py |
| Panel | Inicio, Mapa, Reportes (con foto y decisión manual), Calidad, Participantes, Sistema (datos, seguridad, servidor, API, auditoría) y Defensa (prueba en vivo, entregables, informe, ficha, encuesta). | frontend/admin |
| Pruebas | 105 pruebas de Python con PostgreSQL + PostGIS; 17 de JavaScript; 22 comprobaciones en vivo; integración continua en GitHub. | backend/tests · pruebas_frontend · .github/workflows |
| Documentación | Documento de diseño, consentimiento, ficha del dataset, calidad de datos, benchmarking, plan del piloto, manuales de usuario y técnico, informe de pruebas, guion de defensa, API, seguridad y arquitectura. | docs/entregables · docs/*.md |

## Problemas y cómo se resolvieron

| Problema | Cómo se resolvió | Versión |
|---|---|---|
| El mapa dejó de cargar: CARTO exige llave | La llave vive en el servidor y los mosaicos pasan por /api/v1/mapa con respaldo de OpenStreetMap | 4.1.0 |
| La calidad salía «sin calcular» porque dependía de un script aparte | Se calcula en el servidor al llegar cada reporte | 4.0.0 |
| El código del participante servía de contraseña | Llave secreta por celular; el servidor guarda solo su huella | 4.1.0 |
| Un archivo con texto o programas podía pasar como foto | La foto se revisa por dentro y se limpia | 4.1.0 |
| Quedaban scripts sueltos fuera de la aplicación | Todo se movió al panel | 4.1.0 |
| Poco avance el jueves 5 de noviembre | [completar causa y cómo se recuperó] | |

## Aprendizajes y pendientes

- [completar: qué aprendió cada integrante esta semana]
- Pendiente de campo: prueba de humo, celulares reales y piloto (ver `docs/pruebas_celulares.md`).
