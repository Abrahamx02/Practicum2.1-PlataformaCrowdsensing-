# Bitácora del proyecto Urbánica

Registro semanal de horas, actividades y evidencias (lo pide la ruta de trabajo, diapositiva 14: «Registro en /docs de horas dedicadas, actividades realizadas y evidencias»).

**Cómo leerla.** Lo que está escrito sale del historial de versiones (`CHANGELOG.md`), de los archivos del repositorio y de lo que registró el equipo. Las semanas se cuentan de lunes a domingo desde el 26 de octubre de 2026.

## Cómo se planificó el trabajo

El punto de partida es el **Plan del proyecto** del 29 de octubre de 2026 (archivo del equipo `Plan_del_proyecto_MCS.docx`). Ahí quedaron las decisiones iniciales y la división de responsabilidades. Después se armó el **Cronograma de 10 semanas** (archivo del equipo `Cronograma_10_semanas.docx`), con las tareas de cada sesión por integrante del miércoles 4 de noviembre de 2026 al jueves 7 de enero de 2027 (el lunes 2 y el martes 3 de noviembre son feriados nacionales).

**Horas del Prácticum.** Cada estudiante debe cumplir **96 horas en total** para aprobar el Prácticum.

**Horario.** Los tres integrantes trabajan juntos en el laboratorio **2 horas diarias, de lunes a jueves**: 8 horas por persona a la semana. Cada sesión empieza con 10 minutos para contar qué hizo cada uno, qué hará y qué lo bloquea; siguen 100 minutos de trabajo en el módulo de cada uno (con ayuda del equipo si alguien se traba más de 20 minutos) y termina con 10 minutos para subir los cambios a Git y anotar qué sigue.

**Cómo se llega a las 96 horas por persona**

| Concepto | Horas |
|---|---|
| Planificación en el laboratorio, del lunes 26 al jueves 29 de octubre (4 sesiones) | 8 |
| Sesiones del cronograma, del 4 de noviembre al 7 de enero (38 sesiones de 2 h) | 76 |
| Trabajo de campo del piloto con los ciudadanos (del 14 al 17 de diciembre) | 8 |
| Preparación y exposición del primer y del segundo avance ante las tutoras | 4 |
| **Total por estudiante** | **96** |

**Decisiones del plan (29 de octubre de 2026)**

| Tema | Decisión inicial | Cómo quedó |
|---|---|---|
| Tipo de aplicación | Web responsive para celular | PWA instalable más apps de Android e iOS con Capacitor (5.0) |
| Categorías | Lista fija de tipos de problema | Siete tipos con los mismos identificadores desde la 5.2 |
| Sensores | GPS, cámara y reloj del celular | Igual; hasta 5 fotos por reporte (5.0) |
| Zona de estudio | Campus UTPL para la prueba de humo | Ciudad de Loja, con las 6 parroquias urbanas como zonas (6.5) |
| Tecnología | FastAPI con PostgreSQL + PostGIS | Igual; base en Azure y servidor en Render para el piloto |
| Piloto | 10 a 20 personas durante 2 a 4 semanas | 15 voluntarios, dos semanas (plan del piloto) |

**División del trabajo**

| Integrante | Responsabilidad | Entregables a su cargo |
|---|---|---|
| Emilio Cueva | Captura y aplicación: formulario, ubicación, envío a la API y pruebas funcionales | Prototipo de la app, código, manual técnico y dataset del piloto |
| Abraham Ayala | Backend y almacenamiento: PostgreSQL/PostGIS, API REST, validaciones, control de acceso, importación y exportación | Documentación de la API y pruebas del servidor |
| Carlos Correa | Calidad, análisis y visualización: indicadores, incompletos, repetidos y fuera de rango, scripts de análisis y panel geoespacial | Informe del piloto, calidad de datos y panel |

Cada uno responde por su parte, pero las sesiones son conjuntas: en la práctica los tres revisan y prueban todo, por eso la columna «Quién» dice «Equipo» casi siempre.

## Hitos del cronograma

| Hito | Fecha prevista | Criterio | Estado |
|---|---|---|---|
| Demo interna | Jueves 26 de noviembre | Un reporte enviado desde un celular con HTTPS aparece en la base y en el panel | Cumplido antes: versión 3.0.0 el 18 de noviembre y 4.1.0 el 26 de noviembre |
| Versión del piloto congelada | Jueves 10 de diciembre | Pruebas en iOS y Android, manual de usuario listo y contrato de datos sin cambios pendientes | Cumplido: 6.1.0-beta publicada en Render con la base en Azure el 10 de diciembre |
| Fin de la recolección | Miércoles 23 de diciembre | Meta de participantes alcanzada y copia del dataset bruto guardada | Cumplido antes: el piloto terminó el jueves 17 de diciembre |
| Dataset depurado | Miércoles 30 de diciembre | Reglas de calidad aplicadas y conteos de la base y del CSV iguales | Planificado |
| Entrega final | Jueves 7 de enero de 2027 | Todos los entregables listos y presentados | Planificado |

El cronograma suponía construir primero un prototipo con Streamlit y scripts sueltos; el equipo avanzó más rápido y lo reemplazó por el panel web (versión 4.0), así que las tareas de las semanas 3 a 6 se cumplieron antes y con más alcance.

## Resumen de horas

Meta: **96 horas por estudiante**, repartidas como dice la tabla anterior. Si una sesión no se hizo, se corrige en la fila de su semana y se recupera antes de la entrega.

| Semana | Carlos | Emilio | Abraham | Total |
|---|---|---|---|---|
| Semana 1 · 26 oct – 1 nov | 8 | 8 | 8 | 24 |
| Semana 2 · 2 – 8 nov (lunes 2 y martes 3 feriados) | 4 | 4 | 4 | 12 |
| Semana 3 · 9 – 15 nov | 8 | 8 | 8 | 24 |
| Semana 4 · 16 – 22 nov | 8 | 8 | 8 | 24 |
| Semana 5 · 23 – 29 nov | 8 | 8 | 8 | 24 |
| Semana 6 · 30 nov – 6 dic (8 laboratorio + 2 primer avance) | 10 | 10 | 10 | 30 |
| Semana 7 · 7 – 13 dic | 8 | 8 | 8 | 24 |
| Semana 8 · 14 – 20 dic (8 laboratorio + 8 campo del piloto + 2 segundo avance) | 18 | 18 | 18 | 54 |
| Semana 9 · 21 – 27 dic | 8 | 8 | 8 | 24 |
| Semana 10 · 28 dic – 7 ene (dos tramos de lunes a jueves) | 16 | 16 | 16 | 48 |
| **Total** | **96** | **96** | **96** | **288** |

## Registro semanal

### Semana 1 · 26 oct – 1 nov 2026 · Arranque y diseño

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Lun 26 – Mié 28 oct | Lectura de la ruta de trabajo y de la bibliografía base; primeras decisiones de alcance (zona de Loja, categorías, consentimiento). | Documento de diseño, consentimiento y benchmarking (docs/entregables) | Equipo |
| Jue 29 oct | Plan del proyecto: decisiones iniciales (web responsive, categorías fijas, GPS, cámara y reloj, campus UTPL, FastAPI con PostGIS, piloto de 10 a 20 personas) y división del trabajo por integrante. Horario acordado: 2 h diarias de lunes a jueves en el laboratorio. | Plan_del_proyecto_MCS.docx (archivo del equipo) · sección «Cómo se planificó el trabajo» | Equipo |
### Semana 2 · 2 – 8 nov 2026 · Diseño y primeras versiones

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Durante la semana | Contrato de datos de 12 campos y modelo de la base geoespacial; primeras versiones 2.x (puntaje de calidad, GeoJSON, roles, envío sin conexión, retiro de participantes). | docs/tecnico/CONTRATO_DE_DATOS.md · CHANGELOG (2.x) | Equipo |
### Semana 3 · 9 – 15 nov 2026 · Desarrollo

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Durante la semana | Desarrollo de la app y del backend; pruebas manuales con los 2 iPhones y 1 Android del equipo. | docs/guias/PRUEBAS_EN_CELULARES.md  | Equipo |
### Semana 4 · 16 – 22 nov 2026 · Versiones 3.0 y 4.0

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Mié 18 nov | Versión 3.0.0: backend en capas, API versionada, idempotencia, seguridad por roles, formulario en tres pasos con medidor de GPS y panel de administración. 69 pruebas de Python y 14 de JavaScript. | CHANGELOG 3.0.0 · backend/ · frontend/ | Equipo |
| Sáb 21 nov | Revisión de las indicaciones del Prácticum: arquitectura de cuatro capas (diap. 5) y entregables por estudiante (diap. 13). Los roles son solo en papel: los tres hacen todo juntos. | Capturas de las diapositivas 5 y 13; Practicum_MCS_Indicaciones | Equipo |
| Dom 22 nov | Versión 4.0.0: un solo panel (Inicio, Mapa, Reportes, Calidad, Participantes, Sistema, Defensa), calidad calculada en el servidor, señales de confianza, app con pestañas, prueba en vivo, paquete ZIP versionado. 99 pruebas de Python y 15 de JavaScript. | CHANGELOG 4.0.0 · migraciones 006 y 007 | Equipo |
### Semana 5 · 23 – 29 nov 2026 · Versión 4.1: mapa y seguridad

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Jue 26 nov | Arreglo del mapa: CARTO exige llave desde el 25 de septiembre de 2026. La llave queda solo en el servidor y los mosaicos pasan por /api/v1/mapa con respaldo de OpenStreetMap. | backend/mapa.py · backend/rutas_mapa.py · CHANGELOG 4.1.0 | Equipo |
| Jue 26 nov | Revisión de seguridad: se verificó cada hallazgo contra el código real; se corrigió el límite de tamaño de envíos, las sesiones cerradas, la IP reenviada, el X-Request-ID, los repetidos que llegan a la vez o en desorden y el índice de la base que nunca se había creado (migración 008). | docs/tecnico/SEGURIDAD.md · backend/tests/test_seguridad_v41.py | Equipo |
| Jue 26 nov | Decisión: sin cuentas de usuario en el piloto; identidad por código al azar más llave secreta por celular. | backend/repositorio.py (comprobar_token) · migración 008 | Equipo |
| Jue 26 nov | Eliminación de scripts sueltos (analisis/, tareas.py, verificar.py): todo pasa al panel (descargas, API, capacidad, medir velocidad). | frontend/admin/sistema.js · CHANGELOG 4.1.0 | Equipo |
| Jue 26 nov | Actualización de los 9 documentos Word y de la documentación del repositorio. | docs/entregables · docs/*.md | Equipo |
### Semana 6 · 30 nov – 6 dic 2026 · Cierre de la 4.1 y preparación de la exposición

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Lun 30 nov | Revisión de seguridad a fondo: pruebas con entradas hostiles (SQL, JSON anidado, archivos falsos, rutas con ../); fotos revisadas por dentro (solo JPEG real, sin EXIF ni datos pegados); dependencias sin vulnerabilidades conocidas (pip-audit). | backend/fotos.py · test_seguridad_v41.py | Equipo |
| Lun 30 nov | «Validación v1» dentro del panel (dataset sintético y calificación de CSV sin guardar) como entregable de scripts de validación; código de recuperación del participante; descarga de la encuesta en CSV; prueba que impide subir secretos a GitHub. | backend/validacion.py · test_repositorio_limpio.py | Equipo |
| Mar 1 dic | Presentación de avance de 17 diapositivas con capturas de la app y del panel, y guía de estudio en PDF con preguntas probables, fortalezas y debilidades. | Presentacion_avance_MCS_Loja.pptx y Guia_de_estudio_MCS_Loja.pdf (archivos del equipo, fuera del repositorio) | Equipo |
| Mar 1 dic | Corrección de un defecto de la interfaz: el resultado de Validación v1 desaparecía al refrescarse el panel. | frontend/admin/calidad.js | Equipo |
| Planificado | Presentación del primer avance a las tutoras (demostración de la app y del panel). | Presentacion_avance_MCS_Loja.pptx (fuera del repositorio) | Equipo |
| Planificado | Observaciones de las tutoras: reporte con incidencia; filtros por zona y tiempo; base de datos con prolongación de datos y almacenamiento (mínimo 30 GB, gratis); 4 roles (reporta, visualizador sin permisos de admin, municipio para información de corto plazo, administrador sin opciones de visualizador); hasta 5 fotos; quitar la demo y los datos sintéticos; entregar APK de Android e iOS además de la PWA; subir un escalón en escalabilidad; accesibilidad (los botones quedaban debajo del teclado); una sola versión del proyecto en GitHub; contraseñas; pruebas de seguridad. | docs/proyecto/CUMPLIMIENTO_INDICACIONES.md (primera tabla) | Equipo |
| Planificado | Reunión semanal con la tutora (30 a 45 min). | Acta de la reunión | Equipo |
### Semana 7 · 7 – 13 dic 2026 · Versión 5.0: respuesta a las observaciones del avance

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Mar 8 dic | Investigación de bases de datos gratuitas de 30 GB o más: Neon, Supabase, Aiven y Render dan de 0,5 a 1 GB; se eligió Azure Database for PostgreSQL con Azure for Students (32 GB, sin tarjeta, 12 meses) y Oracle Always Free (200 GB) como plan B. | docs/guias/DESPLIEGUE_EN_LA_NUBE.md | Equipo |
| Mar 8 dic | Cuentas con contraseña (scrypt, clave temporal, bloqueo por intentos, sesión JWT en cookie HttpOnly guardada en la base) y cuatro roles con tabla de permisos; el administrador ya no ve datos. | backend/cuentas.py · backend/permisos.py · test_cuentas.py · test_roles.py | Equipo |
| Mar 8 dic | Migración 009: participantes normalizados (retiro en cascada), hasta 5 fotos por reporte, zonas PostGIS con asignación automática, incidencias con historial, sesiones y archivo de retención. Probada sobre una copia de la base de la versión 4. | backend/migraciones/009_… · docs/tecnico/BASE_DE_DATOS.md | Equipo |
| Mar 8 dic | Panel nuevo por rol: Resumen, Mapa, Reportes, Calidad y Exportar (visualizador); Bandeja, Mapa e Informe de incidencias (operador); Cuentas, Zonas, Participantes, Datos y Sistema (administrador). Filtros por zona, periodo, hora del día, tipo, calidad y atención. | frontend/panel | Equipo |
| Mar 8 dic | App: hasta 5 fotos con miniaturas, cola sin conexión en IndexedDB, botones siempre visibles encima del teclado y aviso «Ver más»; consentimiento v3. | frontend/js/teclado.js · frontend/js/cola.js | Equipo |
| Mar 8 dic | Escalabilidad: páginas y mapa por área con agrupación, exportaciones por partes, caché y límites en Redis opcional, archivo de datos antiguos antes de borrar. | docs/tecnico/ARQUITECTURA.md · docs/tecnico/PORTABILIDAD_Y_ESCALABILIDAD.md | Equipo |
| Mar 8 dic | Apps de Android e iOS con Capacitor y compilación en GitHub Actions. | movil/ · .github/workflows/apps.yml · docs/guias/APPS_MOVILES.md | Equipo |
| Mar 8 dic | Se quitó todo lo de demostración (datos de ejemplo, dataset sintético, validación v1, prueba en vivo, medición de velocidad, pestaña Defensa). | CHANGELOG 5.0.0 | Equipo |
| Mar 8 dic | Pruebas de seguridad: inyección SQL, XSS, CSRF, tokens falsificados, fuerza bruta, escalada de privilegios, archivos maliciosos, tamaños; pip-audit, bandit, npm audit y revisión del historial de Git. 118 pruebas de Python y 18 de JavaScript (124 y 20 en la 5.1.0). | docs/proyecto/historial/INFORME_SEGURIDAD_V5.md | Equipo |
| Mar 8 dic | Una sola versión del proyecto (se unificaron la carpeta personal y la del repositorio) y publicación en GitHub con commits por tema (versiones 4.1.0 y 5.0.0). | Historial de GitHub · etiquetas v4.1.0 y v5.0.0 | Equipo |
| Mar 8 dic | Revisión del equipo antes del piloto (5.1.0): los reportes del mismo problema se agrupan como confirmaciones en lugar de descartarse; el GPS empieza a afinar al elegir el tipo de problema; la identidad del participante se recupera sola si el navegador borra los datos; límites pensados para muchas personas en una misma red. | CHANGELOG 5.1.0 · migración 010 | Equipo |
| Mar 8 dic | Prueba con 100.000 reportes (listas y mapa en menos de 80 ms, 100 reportes por segundo) y kit de instalación propia para el Municipio con guía de traspaso. | docs/tecnico/BASE_DE_DATOS.md · docs/guias/DESPLIEGUE_MUNICIPIO.md | Equipo |
| Mié 9 dic | Versión 5.2.0: revisión de flujos (bienvenida con consentimiento único, siete tipos de problema, gravedad de un toque, un solo estado en «Mis reportes»), datos automáticos para investigar, marca nueva, versión más liviana para celulares sencillos, arranque local con un clic y túnel HTTPS para celulares, documentación reorganizada con guía del código. | CHANGELOG 5.2.0 · migración 011 · docs/tecnico/GUIA_DEL_CODIGO.md | Equipo |
| Mié 9 dic | Versiones 5.3.0 y 5.4.0: prioridad por concentración de reportes, botón de ubicación revisado, un solo botón para fotos, sin gravedad, permiso de ubicación al aceptar el aviso y detalle del reporte en «Mis reportes». Limpieza de imágenes viejas en Docker | CHANGELOG 5.3.0 y 5.4.0 · docs/tecnico/DECISIONES.md (D16 a D19) | Equipo |
| Mié 9 dic | Versión 6.0.0-beta: marca Urbánica, mapa público de transparencia, etapas piloto y despliegue en una sola app, ventanas revisadas en todas las pantallas y apps endurecidas. | CHANGELOG 6.0.0 · docs/tecnico/DECISIONES.md (D20 a D22) | Equipo |
| Jue 10 dic | Versiones 6.0.2 y 6.1.0-beta: revisión final, identidad visual propia y seguimiento completo de cada problema (historial visible para quien reporta). | CHANGELOG 6.0.2 y 6.1.0 | Equipo |
| Jue 10 dic | Piloto en la nube: base Azure Database for PostgreSQL (Canada Central, 32 GB, PostGIS) y servidor en Render (plan gratis); cuentas del equipo creadas. La 6.1.0-beta es la versión que corre en el piloto. | https://mcs-loja.onrender.com · docs/guias/DESPLIEGUE_EN_LA_NUBE.md | Equipo |
### Semana 8 · 14 – 20 dic 2026 · Piloto, segundo avance y versión para el Municipio

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Lun 14 dic | Versión 6.2.0-beta: arreglos de las pruebas del piloto, colores accesibles y recuperación del administrador solo con acceso a la base de Azure. | CHANGELOG 6.2.0 | Equipo |
| Lun 14 dic | Versiones 6.3.0 a 6.3.2-beta: mapa de fondo gratis y sin tarjeta (CARTO con respaldo de OpenStreetMap; se descartó Google Maps porque pide tarjeta) y arreglos de la APK frente a un servidor que se duerme. | CHANGELOG 6.3.x · backend/mapa.py | Equipo |
| Lun 14 dic | Versión 6.4.0-beta: el administrador cambia umbrales y opciones del sistema desde el panel (Sistema → Ajustes), envío más rápido y pantallas revisadas en celular, tableta y computador. APK 6.4.0 compilada en GitHub Actions. | CHANGELOG 6.4.0 · migración 014 | Equipo |
| Mar 15 dic | Preparación del segundo avance: presentación de 4 diapositivas y guía de la demostración con los 15 reportes de ejemplo sobre la 6.1.0-beta, con las alternativas de infraestructura para un despliegue municipal. | Urbanica_segundo_avance.pptx y Guia_demo_Urbanica.pdf (archivos del equipo, fuera del repositorio) | Equipo |
| Lun 14 – Jue 17 dic | Piloto con ciudadanos: recolección de reportes en la ciudad y su atención desde la bandeja del operador. El piloto se dio por terminado el jueves 17. | Panel (Bandeja, Informe) e informe del piloto | Equipo |
| Mié 16 dic | Versión 6.5.0-beta: zonas como las 6 parroquias urbanas de Loja, estado de cada reporte visible en la lista del operador, mapa sin conexión con aviso, fondo del mapa atenuado para que se distingan los reportes y diseño más sobrio. | CHANGELOG 6.5.0 · migración 015 · docs/datos/parroquias_urbanas_loja.geojson | Equipo |
| Jue 17 dic | Exposición del segundo avance y demostración en vivo sobre la 6.1.0-beta. Las tutoras indicaron que el piloto sirve para probar el sistema completo y que sus resultados se reflejan en los informes. Observaciones anotadas: ubicar cada reporte por calle o referencia, pensar la app para el ciudadano y el servidor público (no para técnicos), un solo botón de descarga con varios formatos, el mapa del operador sin color y el botón de foto que no respondía en un Android. | Notas de la exposición | Equipo |
| Jue 17 dic | Versión 6.6.0-beta, orientada al uso municipal: dirección y referencia de cada reporte, bandeja por colas de trabajo, detalle ordenado para salir a atender, descargas en Excel, CSV, GeoJSON y PDF desde un solo botón, mapa con color y tipo visible, arreglo de la cámara en Android y textos de privacidad para el Municipio. | CHANGELOG 6.6.0 · migración 016 · docs/guias/DIRECCIONES.md | Equipo |
| Jue 17 dic | Versión 6.6.1-beta: los umbrales y pesos de la calidad se ajustan desde Calidad (visualizador), con vista previa sobre los reportes recientes y recálculo al guardar; antes era un simulador al final de la página que no guardaba nada. | CHANGELOG 6.6.1 · backend/tests/test_reglas_calidad.py | Equipo |
### Semana 9 · 21 – 27 dic 2026 · Revisión del piloto y versiones 6.7 a 6.9

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Mar 22 dic | Prueba completa de la 6.6.1 con las tres cuentas y como participante (celular, computador y modo oscuro). Se anotaron 26 observaciones con su prioridad, y los límites, superficies y barrios de las seis parroquias urbanas. | Documento de observaciones del equipo | Equipo |
| Mar 22 dic | Versión 6.7.0-beta: se corrigen esas observaciones. El área atendida pasa a ser las parroquias, la ruta hasta un reporte se ve dentro del panel, la flecha «atrás» funciona en toda la plataforma, vuelven las tarjetas para elegir el problema y el administrador tiene más ajustes, con límites que no dejan romper nada. | CHANGELOG 6.7.0 · migración 017 · docs/guias/COMO_LLEGAR.md | Equipo |
| Jue 24 dic | Versión 6.8.0-beta, con las notas del equipo sobre la 6.7: mapa que se maneja con uno o dos dedos y se lee de noche, «Cómo llegar» con guía en el camino, el operador deja de ver puntajes y la revisión de datos pasa al visualizador, gráficos nuevos en Resumen, gestos sencillos en la app instalada y panel cómodo en el celular. | CHANGELOG 6.8.0 · docs/guias/COMO_LLEGAR.md · docs/guias/APPS_MOVILES.md | Equipo |
| Jue 24 dic | Versión 6.9.0-beta: la Bandeja une lista y mapa, los problemas se asignan a cuadrillas con su propia pantalla en el celular (también sin señal), cada tipo tiene su plazo, quien reportó dice si quedó bien, la app instalada se actualiza sola y el panel estrena entrada. | CHANGELOG 6.9.0 · migración 018 · backend/tests/test_cuadrillas.py | Equipo |
| Jue 24 dic | Se comprobó contra el código una revisión de seguridad externa: tope de vecinos por conexión, freno por conexión en vez de por cuenta, clave otra vez para el respaldo, aviso de privacidad v6 y guía para cerrar el cortafuegos de la base. | docs/tecnico/SEGURIDAD.md · migración 019 · backend/tests/test_abuso.py | Equipo |
| Planificado | Revisión de fotos y de reportes por revisar del piloto; resultados de la encuesta de experiencia; pruebas de la 6.9 en celulares Android e iPhone; completar las direcciones de los reportes del piloto. | Panel · Calidad, Bandeja y Datos | Equipo |
### Semana 10 · 28 dic 2026 – 7 ene 2027 · Análisis, informe y entrega final

| Fecha | Qué se hizo | Evidencia | Quién |
|------|------------------------|------------|-----|
| Planificado | Calibrar umbrales con datos reales; dataset crudo y depurado; informe del piloto y ficha del dataset. | Paquete ZIP versionado | Equipo |
| Planificado | Últimos 3 días: pruebas completas. Entrega final el jueves 7 de enero de 2027. | Repositorio y EVA | Equipo |
## Reuniones con la tutora

| Fecha | Temas | Acuerdos | Asistentes |
|---|---|---|---|
| Semanal (30 a 45 min) | Avance del proyecto y revisión de entregables | Ver el detalle de cada semana | Equipo y tutora |
## Inventario de lo construido (versión 6.8)

| Módulo | Qué incluye | Dónde está |
|---|---|---|
| Captura (app y apps móviles) | App instalable en tres pasos; GPS con varias lecturas y medidor; minimapa con corrección del pin; hasta 5 fotos reducidas en el celular; cola sin conexión (IndexedDB); aviso de reporte similar; consentimiento v5; referencia escrita y «Cerca de …» con la calle; Mis reportes con estado de atención, Ayuda, encuesta, retiro y código de recuperación; botones visibles con el teclado; APK e IPA con Capacitor. | frontend/js · frontend/index.html · movil/ |
| Recepción y datos | API REST; PostgreSQL + PostGIS con 17 migraciones; dirección de cada reporte desde OpenStreetMap; validaciones; cuentas y 4 roles; zonas por parroquia urbana; incidencias con historial; importación y exportación (Excel, CSV, GeoJSON, ZIP con huellas); respaldo y archivo de datos antiguos; auditoría; límites; fotos revisadas por dentro. | backend/ · backend/migraciones |
| Calidad | Seis dimensiones con pesos y umbrales en configuración; señales de confianza; reportes del mismo problema agrupados como confirmaciones; doble envío descartado; calibrador con muestra. | backend/calidad.py · frontend/panel/calidad.js |
| Transparencia | Mapa público «Tu ciudad» sin cuenta: cifras y mapa de problemas aceptados, sin datos personales. | frontend/js/transparencia.js · /mapa/ |
| Panel | Visualizador (Resumen, Mapa, Reportes, Calidad, Exportar), operador (Bandeja por colas de trabajo con la dirección de cada problema, Mapa, Informe con descargas en PDF, Excel, CSV y GeoJSON) y administrador (Cuentas, Zonas, Participantes, Datos, Sistema con Ajustes). | frontend/panel |
| Pruebas | 203 pruebas de Python con PostgreSQL + PostGIS; 59 de JavaScript; prueba de volumen con 100.000 reportes; CI con pip-audit, bandit y gitleaks. | backend/tests · pruebas_frontend · .github/workflows |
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
| Si se perdía la clave del administrador, cualquiera con acceso al servidor podía reiniciarla | Solo se recupera con acceso a la base de Azure | 6.2.0 |
| Google Maps pide tarjeta de crédito | CARTO gratis con llave en el servidor y respaldo de OpenStreetMap | 6.3.1 |
| Cada cambio de umbral exigía editar archivos y reiniciar | Ajustes desde el panel, validados en el servidor y aplicados sin reiniciar | 6.4.0 |
| Las zonas eran 9 sectores de cuadrícula que no reconoce el Municipio | Las 6 parroquias urbanas de Loja como zonas; un reporte en el borde va a la más cercana | 6.5.0 |
| Sin conexión el mapa quedaba gris sin explicación | Se muestran los mosaicos guardados y un aviso de que no hay conexión | 6.5.0 |
| En el fondo de CARTO las farmacias y comercios destacaban más que los reportes | Fondo atenuado; los puntos de reportes quedan como lo más visible | 6.5.0 |
| El atenuado de la 6.5 dejó el mapa del operador casi en blanco y negro, y los «Nuevo» (gris oscuro) no se distinguían | Fondo con su color; cada punto lleva el tipo dibujado y «Nuevo» va en amarillo | 6.6.0 |
| En un Android, «Tomar foto» no abría la cámara | La app declara la cámara del sistema (Android 11 o superior lo exige) | 6.6.0 |
| Los reportes lejos del campus se descartaban aunque estuvieran en una parroquia urbana | El área atendida son las parroquias con 300 m de tolerancia; los descartados por eso se volvieron a evaluar | 6.7.0 |
| «Cómo llegar» sacaba al operador a otra app | Ruta con OSRM (OpenStreetMap) dibujada en el mapa del panel | 6.7.0 |
| La flecha «atrás» del navegador sacaba a la gente de la plataforma | Cada pantalla y ventana tiene su lugar en el historial del navegador | 6.7.0 |
| Al pedir «Cómo llegar» desde un computador o con la ubicación apagada salía un error y no se podía ir al reporte | Siempre hay una opción: tocar en el mapa el lugar de salida o seguir la línea recta | 6.8.0 |
| De noche no se leían los nombres de las calles: el mapa oscuro de CARTO los escribe casi del color de la calle | El servidor cambia los colores del mapa claro antes de enviarlo | 6.8.0 |
| Dos problemas en la misma esquina quedaban uno encima del otro y solo se abría el de arriba | La tarjeta del mapa pasa de uno a otro | 6.8.0 |
| La lista de tipos de problema parecía un formulario genérico | Vuelven las tarjetas de dos columnas con color | 6.7.0 |
| Con solo coordenadas, el personal municipal no sabía a qué calle ir | Calle y barrio desde OpenStreetMap y referencia escrita por el ciudadano | 6.6.0 |

## Aprendizajes y próximos pasos

- Medir con celulares reales antes de decidir: precisión del GPS, teclado y cámara cambiaron varias decisiones de diseño.
- Los reportes repetidos son información: agruparlos como confirmaciones vale más que descartarlos.
- La privacidad se diseña desde el inicio: sin cuentas para la ciudadanía, datos mínimos y un mapa público sin datos personales.
- Próximo paso: completar el piloto con los voluntarios, calibrar umbrales con datos reales y preparar el informe final (ver `docs/guias/PRUEBAS_EN_CELULARES.md`).
