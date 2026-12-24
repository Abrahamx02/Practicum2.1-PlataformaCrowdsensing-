# Documentación

## Según lo que necesitas

| Si quieres… | Lee |
|---|---|
| Encender el sistema en tu computador y probarlo | [guias/INSTALAR_EN_LOCAL.md](guias/INSTALAR_EN_LOCAL.md) |
| Entender el código para cambiarlo | [tecnico/GUIA_DEL_CODIGO.md](tecnico/GUIA_DEL_CODIGO.md) |
| Saber por qué está hecho así | [tecnico/DECISIONES.md](tecnico/DECISIONES.md) · [tecnico/ARQUITECTURA.md](tecnico/ARQUITECTURA.md) |
| Publicarlo para el piloto | [guias/DESPLIEGUE_EN_LA_NUBE.md](guias/DESPLIEGUE_EN_LA_NUBE.md) |
| Entregarlo al Municipio | [guias/DESPLIEGUE_MUNICIPIO.md](guias/DESPLIEGUE_MUNICIPIO.md) |
| Trabajar con los datos | [tecnico/DICCIONARIO_DE_DATOS.md](tecnico/DICCIONARIO_DE_DATOS.md) · [tecnico/CONTRATO_DE_DATOS.md](tecnico/CONTRATO_DE_DATOS.md) · [tecnico/BASE_DE_DATOS.md](tecnico/BASE_DE_DATOS.md) |
| Revisar la seguridad | [tecnico/SEGURIDAD.md](tecnico/SEGURIDAD.md) |

## Carpetas

**`guias/`**: pasos para hacer algo.

| Documento | Para qué |
|---|---|
| [INSTALAR_EN_LOCAL.md](guias/INSTALAR_EN_LOCAL.md) | Un clic con Docker, claves, celulares por túnel HTTPS, datos de prueba |
| [DESPLIEGUE_EN_LA_NUBE.md](guias/DESPLIEGUE_EN_LA_NUBE.md) | Render y una base PostgreSQL en la nube (Azure, Neon), secretos y retención |
| [DESPLIEGUE_MUNICIPIO.md](guias/DESPLIEGUE_MUNICIPIO.md) | Servidor propio o nube pagada para el Municipio: costos, ley y traspaso |
| [APPS_MOVILES.md](guias/APPS_MOVILES.md) | Cómo se generan e instalan las apps de Android e iOS |
| [MAPA_DE_FONDO.md](guias/MAPA_DE_FONDO.md) | Mapa de fondo gratis y sin tarjeta: CARTO, OpenStreetMap de respaldo y qué pasa si todo falla |
| [DIRECCIONES.md](guias/DIRECCIONES.md) | Calle y barrio de cada reporte (OpenStreetMap) y la referencia que escribe el ciudadano |
| [CLIMA.md](guias/CLIMA.md) | El cielo de la pantalla de entrada según el tiempo que hace en Loja, y cómo encenderlo |
| [COMO_LLEGAR.md](guias/COMO_LLEGAR.md) | La ruta hasta un reporte dentro del panel (OSRM), sus límites y cómo usar un servidor propio |
| [RECUPERAR_ADMIN.md](guias/RECUPERAR_ADMIN.md) | Recuperar el acceso del administrador desde la base de datos |
| [AJUSTES_DEL_SISTEMA.md](guias/AJUSTES_DEL_SISTEMA.md) | Mover umbrales y opciones desde el panel, sin reiniciar |
| [PUBLICAR_UNA_VERSION.md](guias/PUBLICAR_UNA_VERSION.md) · [PROTOCOLO_DE_ACTUALIZACION.md](guias/PROTOCOLO_DE_ACTUALIZACION.md) | Publicar una versión y actualizar sin perder datos |
| [PRUEBAS_EN_CELULARES.md](guias/PRUEBAS_EN_CELULARES.md) | Casos para probar a mano en iPhone y Android |

**`tecnico/`**: cómo funciona.

| Documento | Contenido |
|---|---|
| [GUIA_DEL_CODIGO.md](tecnico/GUIA_DEL_CODIGO.md) | Cada archivo, el recorrido de un reporte y recetas para cambios comunes |
| [ARQUITECTURA.md](tecnico/ARQUITECTURA.md) | Capas, módulos y análisis de REST, JWT, caché, colas y balanceo |
| [DECISIONES.md](tecnico/DECISIONES.md) | Las decisiones importantes y sus razones |
| [BASE_DE_DATOS.md](tecnico/BASE_DE_DATOS.md) | Modelo, índices, cuánto cabe y la prueba con 100.000 reportes |
| [DICCIONARIO_DE_DATOS.md](tecnico/DICCIONARIO_DE_DATOS.md) · [CONTRATO_DE_DATOS.md](tecnico/CONTRATO_DE_DATOS.md) | Cada campo y sus reglas (el diccionario se genera con `scripts/generar_docs.py`) |
| [SEGURIDAD.md](tecnico/SEGURIDAD.md) | Contraseñas, sesiones, límites, cabeceras, fotos y privacidad |
| [PORTABILIDAD_Y_ESCALABILIDAD.md](tecnico/PORTABILIDAD_Y_ESCALABILIDAD.md) | Cambiar de proveedor o crecer |
| [openapi.json](tecnico/openapi.json) | Especificación de la API (generada) |

**`datos/`**: capas geográficas.

| Archivo | Contenido |
|---|---|
| [parroquias_urbanas_loja.geojson](datos/parroquias_urbanas_loja.geojson) | Las 6 parroquias urbanas de Loja que el sistema usa como zonas (límites referenciales; ver [datos/LEEME.md](datos/LEEME.md)) |

**`proyecto/`**: el prácticum.

| Documento | Contenido |
|---|---|
| [BITACORA.md](proyecto/BITACORA.md) | Bitácora semanal del equipo |
| [CUMPLIMIENTO_INDICACIONES.md](proyecto/CUMPLIMIENTO_INDICACIONES.md) | Qué pidieron la ruta de trabajo y las tutoras, y dónde se cumple |
| [historial/](proyecto/historial) | Revisiones de versiones anteriores (auditoría v4, informe de seguridad v5) |

**`entregables/`**: documentos en Word para la UTPL.

| Documento | Para qué |
|---|---|
| Documento de diseño | Historias de usuario, requisitos, roles, arquitectura, contrato de datos, decisiones y riesgos |
| Consentimiento y aviso de privacidad | Texto para los participantes y derechos según la LOPDP |
| Ficha del dataset | Datasheet y principios FAIR |
| Benchmarking | Comparación con FixMyStreet, SeeClickFix y «Cómo va mi barrio» |
| Plan del piloto y protocolo de campo | Cómo se hace el piloto |
| Calidad de datos | Dimensiones, señales de confianza, indicadores y calibración |
| Informe de pruebas | Pruebas automáticas, de seguridad y plan de usabilidad |
| Manual de usuario | Para participantes y para cada rol del equipo |
| Manual técnico y guía de despliegue | Docker, nube, servidor propio, apps móviles y respaldos |
| Bitácora semanal | Plan del proyecto, división del trabajo, horas, actividades y evidencias |
