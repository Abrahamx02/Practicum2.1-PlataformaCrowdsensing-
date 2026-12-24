# Guía del código

Para quien recibe el proyecto y va a mantenerlo. Explica qué hace cada archivo, por dónde pasa un reporte desde que alguien
toca «Enviar» hasta que aparece en el panel, y cómo hacer los cambios que más se piden. Lo de arquitectura general (por qué
REST, por qué sin colas, cómo escala) está en [ARQUITECTURA.md](ARQUITECTURA.md); las decisiones y sus razones, en
[DECISIONES.md](DECISIONES.md).

## Ideas que conviene saber antes de tocar nada

- **Una sola fuente para las reglas.** Categorías, zona del piloto, umbrales de calidad, límites, metas y textos de los
  estados están en `configuracion.json`. El servidor la lee al encender y la app la pide en `/api/v1/configuracion`.
  Cambiar una regla casi nunca requiere tocar código.
- **Todo el SQL vive en `backend/repositorio.py`.** Las rutas no escriben SQL; llaman funciones del repositorio. Los valores
  van siempre como parámetros (`%s`), nunca pegados al texto.
- **Las rutas piden permisos, no roles.** `backend/permisos.py` tiene la tabla rol → permisos. Para que un rol haga algo
  nuevo se agrega el permiso ahí; la ruta solo dice `requiere("permiso")`.
- **El frontend no se compila.** Son módulos ES (`import`/`export`) que el navegador carga tal cual. No hay React, ni
  bundler, ni librerías de mapas o gráficos: la política de seguridad del sitio (CSP) no deja cargar scripts de afuera ni
  estilos en línea, y además así la app pesa poco en celulares sencillos.
- **Los textos van con `textContent`.** Nunca `innerHTML`: así un dato raro escrito por alguien no puede ejecutar código.
  El ayudante `el()` de `frontend/js/interfaz.js` ya lo hace.
- **La base cambia solo con migraciones.** Archivos numerados en `backend/migraciones/`; al encender se aplican los que
  falten, con un candado para que dos servidores no lo hagan a la vez. Una migración publicada no se edita: se agrega otra.

## Recorrido de un reporte

| Paso | Dónde | Qué pasa |
|---|---|---|
| 1. La persona elige el problema | `frontend/js/main.js` (`dibujarCategorias`) | Se anota la hora (para `duracion_s`) y el GPS empieza a buscar en segundo plano (`frontend/js/ubicacion.js`, `crearSeguidor`) |
| 2. Fotos y texto | `main.js` (`agregarFoto`), `frontend/js/foto.js` | Las fotos se reducen a 800 px en el celular, lo que de paso borra los datos EXIF |
| 3. Ubicación | `main.js` (`pintarUbicacion`), `frontend/js/minimapa.js` | Medidor de precisión y mini mapa; si la persona mueve el pin, se guarda cuánto (`ajuste_m`) |
| 4. Revisar | `main.js` (`continuarPaso2`) → `GET /api/v1/reportes/similares` | Avisa si el problema ya está reportado cerca |
| 5. Enviar | `main.js` (`armarReporte`, `enviar`) → `frontend/js/api.js` | Sin internet va a la cola (`frontend/js/cola.js`, IndexedDB) y se reintenta solo |
| 6. Validar | `backend/rutas_publicas.py` (`crear_reporte`), `backend/esquemas.py` (`ReporteNuevo`) | Límites por IP y por participante, modelo estricto, llave del celular, revisión de cada foto (`backend/fotos.py`) |
| 7. Guardar | `backend/repositorio.py` (`guardar_reporte`) | Inserta el reporte con prioridad baja; las fotos van a `backend/almacen.py` |
| 8. Agrupar, calificar y priorizar | `repositorio.py` (`evaluar_reporte`, `_evaluar_uno`, `buscar_principal`, `_priorizar_por_zona`), `backend/calidad.py` | ¿Es del mismo problema que otro abierto? ¿Doble envío? Seis dimensiones, puntaje y estado. Después sube la prioridad de los problemas abiertos de la zona si se juntan varios reportes |
| 9. Verlo en el panel | `backend/rutas_datos.py`, `rutas_operador.py` → `frontend/panel/*.js` | Lista, mapa, bandeja y tablero leen con los mismos filtros (`backend/filtros.py`) |

## Servidor (`backend/`)

| Archivo | Qué hay adentro |
|---|---|
| `main.py` | Crea la aplicación FastAPI, registra las rutas y sirve `frontend/`. Al encender: migraciones y primera cuenta |
| `config.py` | Lee las variables de entorno (`.env`) y `configuracion.json`. Todo lo configurable sale de aquí |
| `base.py` | Pool de conexiones a PostgreSQL y aplicación de migraciones |
| `esquemas.py` | Qué forma debe tener cada dato que entra (pydantic). Si un campo no cumple, la API responde 422 sin tocar la base |
| `repositorio.py` | Todas las consultas. Secciones: participantes, reportes, filtros, estadísticas, agrupación y calidad, incidencias, zonas, retención |
| `calidad.py` | Cálculo puro (sin base de datos) del puntaje y el estado. Fácil de probar y de leer junto al documento de calidad |
| `cuentas.py` | Contraseñas (scrypt), sesiones (JWT guardado en la base), bloqueo por intentos, claves temporales |
| `permisos.py` | Rol → permisos y la dependencia `requiere(...)` que usan las rutas |
| `seguridad.py` | Limitadores de pedidos, IP real detrás de un proxy, cabeceras de seguridad, seudónimos con HMAC |
| `registro.py` | Registro de cada pedido con un identificador, tamaño máximo de los envíos y cabeceras |
| `errores.py` | Todas las respuestas de error con el mismo formato y en español |
| `fotos.py`, `almacen.py` | Revisión del JPEG por dentro y dónde se guarda (en la base o en un almacén S3) |
| `paquete.py` | Exportaciones CSV, GeoJSON y el ZIP versionado con manifiesto y huellas |
| `diccionario.py` | La lista de campos con su descripción; de aquí sale `DICCIONARIO_DE_DATOS.md` |
| `mapa.py`, `rutas_mapa.py` | El fondo del mapa pasa por el servidor para que la llave de CARTO no llegue al navegador |
| `rutas_publicas.py` | Lo que usa la app del ciudadano (sin cuenta) |
| `rutas_auth.py` | Entrar, salir, quién soy, cambiar contraseña |
| `rutas_datos.py` | Lectura para el equipo (visualizador y operador) |
| `rutas_operador.py` | Bandeja, cambio de estado y prioridad, decisión de calidad, quitar fotos |
| `rutas_admin.py` | Cuentas, zonas, participantes, importación, sistema, retención y respaldos |
| `rutas_compartir.py` | Solo en local con túnel: enlace https y QR para celulares |
| `migraciones/` | `001` a `011`. Cada archivo explica arriba qué cambia y por qué |
| `tests/` | Una prueba por comportamiento, agrupadas por tema. `conftest.py` arma clientes por rol y limpia lo que crea |

## Navegador (`frontend/`)

| Archivo | Qué hay adentro |
|---|---|
| `index.html` | La app del ciudadano: bienvenida, tres pasos, éxito y las pestañas |
| `js/main.js` | Coordina la app: consentimiento, pasos, GPS, envío, cola y pestañas |
| `js/ubicacion.js` | Sigue el GPS y se queda con la mejor lectura; se puede probar con `node` |
| `js/participante.js` | Pestañas «Mis reportes» y «Ayuda» (privacidad, recuperación, retiro, encuesta) |
| `js/transparencia.js`, `js/mapa-publico.js` | Mapa público «Tu ciudad» (pestaña de la app y página `/mapa/`, sin cuenta) |
| `js/mapa-base.js` | El mapa (puntos, tarjeta, capas, leyenda, ruta) que comparten el panel, «Cómo llegar» y el mapa público |
| `js/camara.js` | Cómo se mueve cualquier mapa: arrastrar, dos dedos, doble toque, rueda y teclado. Las cuentas se prueban con `node` |
| `js/geomapa.js` | El fondo del mapa: qué mosaicos pedir y cómo estirarlos entre dos niveles de zoom |
| `js/mapa-grande.js`, `js/visor.js` | Un mapa o una foto a pantalla completa |
| `js/gestos.js` | Atajos con el dedo de la app instalada. En el navegador no se usan |
| `js/actualizar.js` | La app instalada se pone al día sola (con `backend/app_movil.py`). En el navegador no hace nada |
| `js/nivel.js` | Mide si las animaciones van fluidas y, si no, pasa a efectos sencillos |
| `js/utilidades.js` | Funciones pequeñas sin dependencias (códigos, distancias, validaciones). Todas tienen prueba |
| `js/api.js`, `js/cola.js`, `js/foto.js`, `js/minimapa.js`, `js/teclado.js`, `js/tema.js` | Servidor, cola sin internet, fotos, mini mapa, teclado en pantalla, modo claro y oscuro |
| `panel/panel.js` | Entrada al panel, menú según el rol y navegación |
| `panel/datos.js`, `panel/filtros.js` | Estado compartido y la barra de filtros que se mantiene entre pestañas |
| `panel/tablero.js`, `mapa.js`, `reportes.js`, `calidad.js`, `exportar.js` | Vistas del visualizador |
| `panel/mesa.js` | La Bandeja del operador: lista y mapa juntos, los cuatro grupos, avisos y elegir varios |
| `panel/caso.js`, `panel/acciones.js` | La página de un caso y lo que se puede hacer con él (con «Deshacer») |
| `panel/asignar.js`, `panel/cuadrillas.js` | Elegir quién va, el avance del día de cada cuadrilla, su ruta y la hoja para imprimir |
| `panel/miruta.js`, `panel/sinred.js` | La pantalla de la cuadrilla y lo que guarda en el celular para trabajar sin señal |
| `panel/informe.js`, `panel/primero.js` | Informe del operador y los casos que el visualizador pide poner primero |
| `panel/puerta.js`, `panel/escena.js` | La entrada: qué cielo toca (hora, puesta del sol y clima) y el movimiento con WebGL. Los dibujos, en `panel/puerta/`, salen de `scripts/escena_puerta.py` |
| `panel/ruta.js` | «Cómo llegar»: la ruta antes de salir y la guía en el camino |
| `panel/administracion.js` | Vistas del administrador |
| `panel/graficos.js` | Gráficos hechos con HTML y SVG, sin librerías |
| `css/estilo.css` | Colores (variables) y componentes que comparten la app y el panel. `css/ciudadano.css`, el aspecto de la app de quien reporta. `css/mapa.css` tiene todos los mapas; `css/panel.css`, lo común del panel; `css/trabajo.css`, Bandeja y cuadrillas; `css/entrada.css`, la entrada |
| `iconos.svg` | Todos los íconos en un archivo (`<use href="/iconos.svg#i-nombre">`) |
| `sw.js` | Guarda la app en el celular para abrir sin internet. **Al cambiar archivos de la app, subir `NOMBRE_CACHE`** |

## Recetas

**Agregar una categoría de problema.** Una entrada en `configuracion.json` → `categorias` (el `id` no se cambia nunca
después), su ícono `i-<id>` en `frontend/iconos.svg` y su color `.c-<id> { --c: ... }` en `frontend/css/estilo.css`.
La base no cambia. La prueba `test_documentacion.py` avisa si falta el ícono o el color. Regenerar la documentación con
`python scripts/generar_docs.py`.

**Agregar un dato al reporte.** Migración nueva con la columna (opcional, para no romper reportes viejos ni la cola de los
celulares) → campo en `ReporteNuevo` (`esquemas.py`) → `guardar_reporte` y las listas `COLUMNAS_EQUIPO` y
`COLUMNAS_EXPORTAR` (`repositorio.py`) → entrada en `diccionario.py` → lo envía `armarReporte` (`main.js`) → se muestra en
la hoja del panel (`panel/reportes.js`). Si se pide a la persona, actualizar el aviso de privacidad y subir la versión del
consentimiento en `configuracion.json`. Ejemplo completo: la migración `011_gravedad_y_contexto.sql`.

**Agregar un ajuste al panel.** El valor de fábrica va en `configuracion.json` y una línea en `CATALOGO` (`backend/ajustes.py`) con su tipo y su rango; el panel lo dibuja solo. Si depende de otro ajuste, la regla va en `_revisar_juntos`. Para que acepte «Siempre», se le pone `cero="Siempre"` y donde se usa se pasa por `dias_o_siempre` o `minutos_o_siempre` (`backend/config.py`).

**Agregar una pantalla o una ventana.** La flecha «atrás» la maneja `frontend/js/navegacion.js`: una pantalla nueva llama a `anotar({ vista })`; una ventana `<dialog>` no necesita nada, porque `interfaz.js` avisa al abrir y cerrar.

**Cambiar el área atendida.** Son las zonas que se suben en el panel. `backend/area.py` arma el contorno que recibe la app y `mcs_zona_de` (migración 015) decide a qué zona va cada reporte. El rectángulo `zona` de `configuracion.json` solo vale si no hay zonas y para limitar el mapa.

**Cambiar el mapa público.** `configuracion.json` → `mapa_publico` (periodos, redondeo en metros). El servidor arma los datos en `repositorio.py` (`mapa_publico`, `resumen_publico`) y las rutas están en `rutas_publicas.py` (`/publico/mapa`, `/publico/resumen`); el dibujo, en `frontend/js/transparencia.js`. Solo problemas aceptados, ubicación redondeada y sin hora.

**Cambiar cómo se prioriza.** `configuracion.json` → `prioridad` (radio en metros, días y desde cuántos reportes es media o alta) y `incidencias.prioridad_alta_desde_confirmaciones`. La lógica está en `_priorizar_por_zona` (`repositorio.py`): solo sube, nunca baja sola, y no toca los problemas cuya prioridad o estado ya cambió una persona.

**Cambiar lo que ve la persona en «Mis reportes».** `frontend/js/participante.js` (`abrirReporte`). Los datos salen de `mis_reportes` en `repositorio.py`: solo lo que la persona envió y en qué va su atención; nunca notas, prioridad ni puntaje del equipo. Sus fotos se piden a `/api/v1/mis-reportes/fotos/{id}` con la llave del celular.

**Agregar un gesto.** Solo en `frontend/js/gestos.js`, y solo si lo mismo se puede hacer con un botón a la vista. Vale aunque se haga lento o torcido, se cancela regresando el dedo y nunca envía ni borra nada. El panel se abre en el navegador, que ya tiene los suyos: su único gesto es subir y bajar la lista de la Bandeja en el celular.

**Cambiar cómo se asigna o se cierra un caso.** Las reglas (sugerencias, grupos de la Bandeja, avisos, vuelta automática, deshacer) están en `backend/atencion.py`; las rutas, en `rutas_operador.py` y `rutas_cuadrillas.py`. Una cuadrilla solo puede tocar lo que tiene asignado: se revisa en cada consulta, no en la pantalla.

**Agregar algo que se mueve.** Que tenga sentido quieto: en los equipos modestos y para quien pide menos movimiento no se anima nada (`:root[data-ligero]` en `estilo.css`).

**Cambiar una regla de calidad.** Umbrales y pesos en `configuracion.json` → `calidad`. La lógica está en
`backend/calidad.py`. Después, en el panel del administrador, «Recalcular la calidad» aplica la regla a todo lo guardado.

**Darle algo nuevo a un rol.** Agregar el permiso en `PERMISOS` (`permisos.py`), proteger la ruta con
`requiere("permiso")` y sumar la pestaña en `VISTAS` (`frontend/panel/panel.js`). La prueba de la matriz de roles
(`test_roles.py`) obliga a declarar quién puede usar cada ruta nueva.

**Cambiar la zona del piloto.** `configuracion.json` → `zona` (rectángulo). Las zonas con nombre (barrios o sectores) se
suben como GeoJSON desde el panel del administrador.

**Publicar una versión.** [PUBLICAR_UNA_VERSION.md](../guias/PUBLICAR_UNA_VERSION.md). Recordar subir `VERSION_APP` en
`frontend/js/utilidades.js`, `NOMBRE_CACHE` en `frontend/sw.js` y `version_api` en `configuracion.json`.

## Convenciones

- Nombres, comentarios y textos en español, sin abreviaturas raras.
- Una función hace una cosa y su docstring dice qué y, si no es obvio, por qué.
- Cada error que ve una persona está escrito para ella: qué pasó y qué puede hacer.
- Toda corrección de un error trae su prueba.
