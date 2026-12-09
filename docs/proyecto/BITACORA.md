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
| Por confirmar fecha | Contrato de datos de 12 campos y modelo de la base geoespacial; primeras versiones 2.x (puntaje de calidad, GeoJSON, roles, envío sin conexión, retiro de participantes). | docs/tecnico/CONTRATO_DE_DATOS.md · CHANGELOG (2.x) | [completar] |

### Semana 3 · 9 – 15 nov 2026 · Desarrollo

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por confirmar fecha | Desarrollo de la app y del backend; pruebas manuales con los 2 iPhones y 1 Android del equipo. | docs/guias/PRUEBAS_EN_CELULARES.md (por llenar) | [completar] |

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
| Jue 26 nov | Revisión de seguridad: se verificó cada hallazgo contra el código real; se corrigió el límite de tamaño de envíos, las sesiones cerradas, la IP reenviada, el X-Request-ID, los repetidos que llegan a la vez o en desorden y el índice de la base que nunca se había creado (migración 008). | docs/tecnico/SEGURIDAD.md · backend/tests/test_seguridad_v41.py | [completar] |
| Jue 26 nov | Decisión: sin cuentas de usuario en el piloto; identidad por código al azar más llave secreta por celular. | backend/repositorio.py (comprobar_token) · migración 008 | [completar] |
| Jue 26 nov | Eliminación de scripts sueltos (analisis/, tareas.py, verificar.py): todo pasa al panel (descargas, API, capacidad, medir velocidad). | frontend/admin/sistema.js · CHANGELOG 4.1.0 | [completar] |
| Jue 26 nov | Actualización de los 9 documentos Word y de la documentación del repositorio. | docs/entregables · docs/*.md | [completar] |

### Semana 6 · 30 nov – 6 dic 2026 · Cierre de la 4.1 y preparación de la exposición

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Lun 30 nov | Revisión de seguridad a fondo: pruebas con entradas hostiles (SQL, JSON anidado, archivos falsos, rutas con ../); fotos revisadas por dentro (solo JPEG real, sin EXIF ni datos pegados); dependencias sin vulnerabilidades conocidas (pip-audit). | backend/fotos.py · test_seguridad_v41.py | [completar] |
| Lun 30 nov | «Validación v1» dentro del panel (dataset sintético y calificación de CSV sin guardar) como entregable de scripts de validación; código de recuperación del participante; descarga de la encuesta en CSV; prueba que impide subir secretos a GitHub. | backend/validacion.py · test_repositorio_limpio.py | [completar] |
| Mar 1 dic | Presentación de avance de 17 diapositivas con capturas de la app y del panel, y guía de estudio en PDF con preguntas probables, fortalezas y debilidades. | Presentacion_avance_MCS_Loja.pptx y Guia_de_estudio_MCS_Loja.pdf (archivos del equipo, fuera del repositorio) | [completar] |
| Mar 1 dic | Corrección de un defecto de la interfaz: el resultado de Validación v1 desaparecía al refrescarse el panel. | frontend/admin/calidad.js | [completar] |
| Por registrar | Presentación del primer avance a las tutoras (demostración de la app y del panel). | Presentacion_avance_MCS_Loja.pptx (fuera del repositorio) | [completar] |
| Por registrar | Observaciones de las tutoras: reporte con incidencia; filtros por zona y tiempo; base de datos con prolongación de datos y almacenamiento (mínimo 30 GB, gratis); 4 roles (reporta, visualizador sin permisos de admin, municipio para información de corto plazo, administrador sin opciones de visualizador); hasta 5 fotos; quitar la demo y los datos sintéticos; entregar APK de Android e iOS además de la PWA; subir un escalón en escalabilidad; accesibilidad (los botones quedaban debajo del teclado); una sola versión del proyecto en GitHub; contraseñas; pruebas de seguridad. | docs/proyecto/CUMPLIMIENTO_INDICACIONES.md (primera tabla) | [completar] |
| Por registrar | Reunión semanal con la tutora (30 a 45 min). | Tema y acuerdos: [completar] | [completar] |

### Semana 7 · 7 – 13 dic 2026 · Versión 5.0: respuesta a las observaciones del avance

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Mar 8 dic | Investigación de bases de datos gratuitas de 30 GB o más: Neon, Supabase, Aiven y Render dan de 0,5 a 1 GB; se eligió Azure Database for PostgreSQL con Azure for Students (32 GB, sin tarjeta, 12 meses) y Oracle Always Free (200 GB) como plan B. | docs/guias/DESPLIEGUE_EN_LA_NUBE.md | [completar] |
| Mar 8 dic | Cuentas con contraseña (scrypt, clave temporal, bloqueo por intentos, sesión JWT en cookie HttpOnly guardada en la base) y cuatro roles con tabla de permisos; el administrador ya no ve datos. | backend/cuentas.py · backend/permisos.py · test_cuentas.py · test_roles.py | [completar] |
| Mar 8 dic | Migración 009: participantes normalizados (retiro en cascada), hasta 5 fotos por reporte, zonas PostGIS con asignación automática, incidencias con historial, sesiones y archivo de retención. Probada sobre una copia de la base de la versión 4. | backend/migraciones/009_… · docs/tecnico/BASE_DE_DATOS.md | [completar] |
| Mar 8 dic | Panel nuevo por rol: Resumen, Mapa, Reportes, Calidad y Exportar (visualizador); Bandeja, Mapa e Informe de incidencias (operador); Cuentas, Zonas, Participantes, Datos y Sistema (administrador). Filtros por zona, periodo, hora del día, tipo, calidad y atención. | frontend/panel | [completar] |
| Mar 8 dic | App: hasta 5 fotos con miniaturas, cola sin conexión en IndexedDB, botones siempre visibles encima del teclado y aviso «Ver más»; consentimiento v3. | frontend/js/teclado.js · frontend/js/cola.js | [completar] |
| Mar 8 dic | Escalabilidad: páginas y mapa por área con agrupación, exportaciones por partes, caché y límites en Redis opcional, archivo de datos antiguos antes de borrar. | docs/tecnico/ARQUITECTURA.md · docs/tecnico/PORTABILIDAD_Y_ESCALABILIDAD.md | [completar] |
| Mar 8 dic | Apps de Android e iOS con Capacitor y compilación en GitHub Actions. | movil/ · .github/workflows/apps.yml · docs/guias/APPS_MOVILES.md | [completar] |
| Mar 8 dic | Se quitó todo lo de demostración (datos de ejemplo, dataset sintético, validación v1, prueba en vivo, medición de velocidad, pestaña Defensa). | CHANGELOG 5.0.0 | [completar] |
| Mar 8 dic | Pruebas de seguridad: inyección SQL, XSS, CSRF, tokens falsificados, fuerza bruta, escalada de privilegios, archivos maliciosos, tamaños; pip-audit, bandit, npm audit y revisión del historial de Git. 118 pruebas de Python y 18 de JavaScript (124 y 20 en la 5.1.0). | docs/proyecto/historial/INFORME_SEGURIDAD_V5.md | [completar] |
| Mar 8 dic | Una sola versión del proyecto (se unificaron la carpeta personal y la del repositorio) y publicación en GitHub con commits por tema (versiones 4.1.0 y 5.0.0). | Historial de GitHub · etiquetas v4.1.0 y v5.0.0 | [completar] |
| Mar 8 dic | Revisión del equipo antes del piloto (5.1.0): los reportes del mismo problema se agrupan como confirmaciones en lugar de descartarse; el GPS empieza a afinar al elegir el tipo de problema; la identidad del participante se recupera sola si el navegador borra los datos; límites pensados para muchas personas en una misma red. | CHANGELOG 5.1.0 · migración 010 | [completar] |
| Mar 8 dic | Prueba con 100.000 reportes (listas y mapa en menos de 80 ms, 100 reportes por segundo) y kit de instalación propia para el Municipio con guía de traspaso. | docs/tecnico/BASE_DE_DATOS.md · docs/guias/DESPLIEGUE_MUNICIPIO.md | [completar] |
| Mié 9 dic | Versión 5.2.0: revisión de flujos (bienvenida con consentimiento único, siete tipos de problema, gravedad de un toque, un solo estado en «Mis reportes»), datos automáticos para investigar, marca nueva, versión más liviana para celulares sencillos, arranque local con un clic y túnel HTTPS para celulares, documentación reorganizada con guía del código. | CHANGELOG 5.2.0 · migración 011 · docs/tecnico/GUIA_DEL_CODIGO.md | [completar] |
| Mié 9 dic | Versiones 5.3.0 y 5.4.0: prioridad por concentración de reportes, botón de ubicación revisado, un solo botón para fotos, sin gravedad, permiso de ubicación al aceptar el aviso y detalle del reporte en «Mis reportes». Limpieza de imágenes viejas en Docker | CHANGELOG 5.3.0 y 5.4.0 · docs/tecnico/DECISIONES.md (D16 a D19) | [completar] |
| Por registrar | Crear la base en Azure, desplegar en Render, crear las cuentas del equipo y definir MCS_SERVIDOR para las apps. | docs/guias/DESPLIEGUE_EN_LA_NUBE.md | [completar] |
| Por registrar | Prueba de humo: 50 observaciones en el campus, con iPhone y Android reales (PWA y apps). | docs/guias/PRUEBAS_EN_CELULARES.md | [completar] |

### Semana 8 · 14 – 20 dic 2026 · Piloto (semana 1)

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por registrar | Convocatoria y acompañamiento de voluntarios; seguimiento diario del panel. | Panel · Resumen (avance del piloto) | [completar] |

### Semana 9 · 21 – 27 dic 2026 · Piloto (semana 2)

| Fecha | Qué se hizo | Evidencia | Horas (quién) |
|---|---|---|---|
| Por registrar | Cierre de la recolección; revisión de fotos y de reportes por revisar; encuesta de experiencia. | Panel · Calidad (encuesta) y Bandeja | [completar] |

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

## Inventario de lo construido (versión 5.0)

| Módulo | Qué incluye | Dónde está |
|---|---|---|
| Captura (app y apps móviles) | App instalable en tres pasos; GPS con varias lecturas y medidor; minimapa con corrección del pin; hasta 5 fotos reducidas en el celular; cola sin conexión (IndexedDB); aviso de reporte similar; consentimiento v3; Mis reportes con estado de atención, Ayuda, encuesta, retiro y código de recuperación; botones visibles con el teclado; APK e IPA con Capacitor. | frontend/js · frontend/index.html · movil/ |
| Recepción y datos | API REST; PostgreSQL + PostGIS con 10 migraciones; validaciones; cuentas y 4 roles; zonas; incidencias con historial; importación y exportación (CSV, GeoJSON, ZIP con huellas); respaldo y archivo de datos antiguos; auditoría; límites; fotos revisadas por dentro. | backend/ · backend/migraciones |
| Calidad | Seis dimensiones con pesos y umbrales en configuración; señales de confianza; reportes del mismo problema agrupados como confirmaciones; doble envío descartado; calibrador con muestra. | backend/calidad.py · frontend/panel/calidad.js |
| Panel | Visualizador (Resumen, Mapa, Reportes, Calidad, Exportar), operador (Bandeja, Mapa, Informe) y administrador (Cuentas, Zonas, Participantes, Datos, Sistema). | frontend/panel |
| Pruebas | 124 pruebas de Python con PostgreSQL + PostGIS; 20 de JavaScript; prueba de volumen con 100.000 reportes; CI con pip-audit, bandit y gitleaks. | backend/tests · pruebas_frontend · .github/workflows |
| Documentación | Diseño, consentimiento v3, ficha del dataset, calidad, benchmarking, plan del piloto, manuales, informe de pruebas, arquitectura, base de datos, despliegue, apps, seguridad. | docs/entregables · docs/*.md |

## Problemas y cómo se resolvieron

| Problema | Cómo se resolvió | Versión |
|---|---|---|
| El mapa dejó de cargar: CARTO exige llave | La llave vive en el servidor y los mosaicos pasan por /api/v1/mapa con respaldo de OpenStreetMap | 4.1.0 |
| La calidad salía «sin calcular» porque dependía de un script aparte | Se calcula en el servidor al llegar cada reporte | 4.0.0 |
| El código del participante servía de contraseña | Llave secreta por celular; el servidor guarda solo su huella | 4.1.0 |
| Un archivo con texto o programas podía pasar como foto | La foto se revisa por dentro y se limpia | 4.1.0 |
| Quedaban scripts sueltos fuera de la aplicación | Todo se movió al panel | 4.1.0 |
| Neon gratis solo da 0,5–1 GB y se pidieron 30 GB | Azure Database for PostgreSQL con Azure for Students (32 GB) y plan B en Oracle Always Free | 5.0.0 |
| La ingeniera no podía continuar: los botones quedaban debajo del teclado | Barra de acciones fija encima del teclado, se ocultan las pestañas al escribir y aviso «Ver más» | 5.0.0 |
| Una sola clave de administrador compartida | Cuentas personales con contraseña y cuatro roles | 5.0.0 |
| Con 5 fotos la cola del celular (localStorage, ~5 MB) se llenaba | La cola pasó a IndexedDB | 5.0.0 |
| El panel descargaba todos los reportes (no escalaba) | Páginas, mapa por área con agrupación y estadísticas en el servidor | 5.0.0 |
| Dos versiones del proyecto (personal y repositorio) | Una sola, igual a GitHub | 5.0.0 |
| Los reportes repetidos se descartaban y se perdía la señal de que varias personas veían el mismo problema | Se agrupan en el reporte principal como confirmaciones; el dataset depurado trae uno por problema | 5.1.0 |
| La ubicación tardaba hasta 15 s porque esperaba ±20 m antes de dejar seguir | El GPS empieza en el paso 1 y se puede seguir con ±50 m mientras afina | 5.1.0 |
| Safari borra los datos de un sitio tras 7 días sin abrirlo y el participante perdía su código | Cookie HttpOnly de recuperación | 5.1.0 |
| En computadores, el panel se desarmaba al escribir en un filtro | El ajuste del teclado en pantalla solo se aplica en pantallas táctiles | 5.1.0 |
| Con cuatro categorías, «Otro» mezclaba agua, veredas y semáforos, que atienden dependencias distintas | Siete categorías con los mismos ids para los datos viejos | 5.2.0 |
| Marcar el consentimiento en cada reporte era el paso más lento | Se acepta una vez por versión del aviso, en la bienvenida | 5.2.0 |
| Desenfoques y animaciones continuas cargaban a los celulares sencillos | Colores sólidos y modo liviano automático | 5.2.0 |
| Poco avance el jueves 5 de noviembre | [completar causa y cómo se recuperó] | |

## Aprendizajes y pendientes

- [completar: qué aprendió cada integrante esta semana]
- Pendiente de campo: prueba de humo, celulares reales y piloto (ver `docs/guias/PRUEBAS_EN_CELULARES.md`).
