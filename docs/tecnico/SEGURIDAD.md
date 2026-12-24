# Seguridad y protección de datos (versión 6.9)

## Principios

1. **Minimizar** (LOPDP, art. 10): de quien reporta solo se guarda lo que hace falta para atender el problema. Ni nombre, ni correo, ni teléfono, ni cédula, ni IP.
2. **Seudonimizar**: el celular crea un código al azar (`p-…`) y una llave secreta; el equipo nunca ve el código real, sino un seudónimo
   con llave (`P-xxxxxxxx`, HMAC-SHA256) que no sirve para recuperar ni borrar nada.
3. **Consentimiento primero**: se acepta una vez al empezar (aviso v6) y su versión viaja en cada reporte; si el aviso cambia, la app lo vuelve a pedir. Un reporte guardado sin internet conserva la versión que la persona leyó: no se rechaza ni se le cambia.
4. **Derecho a retirarse** desde la app, sin pedir permiso; borra en cascada reportes, fotos, historial y encuesta.
5. **Mínimo privilegio y separación de funciones**: roles con permisos explícitos (`backend/permisos.py`); el administrador no tiene pantallas con los reportes y la cuadrilla solo ve los lugares que le asignaron, sin nada de quien reportó. **Lo que sí puede el administrador** es descargar el respaldo completo, con ubicaciones y fotos: alguien tiene que poder guardarlo. Por eso le pide su clave otra vez y cada descarga queda en la auditoría.

## Contraseñas y sesiones

| Tema | Cómo se resolvió |
|---|---|
| ¿Quién tiene contraseña? | El personal (visualizador, operador, administrador y cada cuadrilla), una cuenta por persona o por cuadrilla. El participante no: su llave vive en el celular y tiene un código de recuperación (así no se piden datos personales como el correo) |
| Dónde se guardan | En la tabla `usuarios`, solo como huella **scrypt** (N=2¹⁴, r=8, p=1, sal de 16 bytes). Nadie puede leerlas |
| Cómo se crean | El administrador crea la cuenta; el servidor inventa una **clave temporal** (16 caracteres) que se muestra **una sola vez**. Al entrar, la persona debe cambiarla; hasta entonces no puede hacer nada más |
| Política | 12 a 128 caracteres, sin el nombre de usuario, no de una lista de claves comunes, con variedad de caracteres. Se recomiendan frases |
| Primera cuenta | Variables `ADMIN_USUARIO` y `ADMIN_CLAVE_INICIAL` (solo si la base no tiene cuentas; exige cambiarla al entrar). Por terminal: `python -m backend.cuentas crear USUARIO administrador` |
| Olvidé mi clave | El administrador genera otra temporal (se cierran las sesiones de esa cuenta). Si se pierde el único administrador: comando por terminal |
| Adivinar claves | 5 claves malas frenan **esa conexión** 15 min para esa cuenta; el dueño sigue entrando desde la suya. Si prueban una cuenta desde muchas conexiones, durante una hora entran solo las que ya la habían usado. Además, 10 intentos por minuto por IP; mismo mensaje y mismo tiempo exista o no el usuario (no se pueden enumerar cuentas) |
| Sesión | JWT HS256 (con `jti`, versión de la clave y vencimiento de 8 h) en cookie **HttpOnly + SameSite=Strict + Secure** (en HTTPS). Se cierra tras 2 h sin uso; la de una cuadrilla dura una jornada (14 h), porque trabaja en la calle y a ratos sin señal. Se guarda en la tabla `sesiones`: salir, cambiar la clave, cambiar el rol o desactivar la cuenta la anula al instante |
| Pedidos falsificados (CSRF) | SameSite=Strict + cabecera obligatoria `X-MCS: 1` en todo cambio; sin CORS para el panel |
| Sesión del participante | El código y la llave viven en el celular. En el navegador, el servidor guarda además una cookie **HttpOnly, SameSite=Strict, Secure** con ruta `/api/v1/participante` (no viaja a ninguna otra ruta) que dura 400 días. Solo sirve para que la app recupere su código si el navegador borró los datos; el servidor la comprueba contra la huella de la llave y la borra al retirarse. No se usa IP, IMEI ni huella del aparato |
| Límites de envío | 60 reportes por minuto por IP (muchas personas pueden compartir una IP con datos móviles) y 10 por minuto por código de participante; 120 consultas por minuto por IP; 10 ingresos al panel por minuto por IP. Con `REDIS_URL` se comparten entre servidores |
| Secretos | `SECRETO_APP` deriva llaves distintas para sesiones y seudónimos. Si falta, el servidor usa uno temporal y la revisión de seguridad lo marca como alerta |

## Qué protege cada capa

| Amenaza | Medida | Prueba |
|---|---|---|
| Espiar datos en tránsito | HTTPS (Render), `sslmode=require` y TLS obligatorio en Azure, HSTS | revisión en vivo |
| Datos en reposo | Azure cifra el disco y los respaldos (AES-256, administrado por Microsoft); fotos sin EXIF | proveedor + `fotos.py` |
| Robo de sesión por XSS | Cookie HttpOnly; CSP estricta (`script-src 'self'`, sin `unsafe-inline`); el panel pinta todo con `textContent` | `test_seguridad.py`, prueba con navegador |
| Inyección SQL | Todo valor va como parámetro; los nombres de columnas salen de listas fijas | `test_inyeccion_*` |
| Acceso a lo que no corresponde | Permiso por ruta; IDs con rango; el código real del participante no sale nunca al equipo | `test_roles.py` (matriz de todas las rutas por cada rol), `test_cuadrillas.py` |
| Un paquete falso para la app instalada | Se baja por HTTPS del mismo servidor y se comprueba su huella SHA-256; la dirección sale de la configuración, nunca de quien pregunta. Si no arranca, la app vuelve a la anterior | `test_app_movil.py` |
| Datos de una cuadrilla en un celular perdido | Solo guarda sus lugares del día y las fotos por enviar; al cerrar sesión se borra todo. El administrador puede anular la cuenta al instante | `trabajo.test.js`, `test_cuadrillas.py` |
| Datos raros de un servicio externo (rutas, direcciones, clima) | Los pide el servidor, con tamaño y tiempo máximos, y revisa cada número antes de usarlo | `test_clima.py`, `test_area_y_rutas.py` |
| Fotos maliciosas | Se recorre el JPEG por dentro: solo estructura válida, sin EXIF, sin comentarios ni datos pegados al final; 500 KB por foto, máximo 5 | `test_fotos_que_no_son_jpeg` |
| Vecinos inventados (una persona que se hace pasar por muchas) | De una misma conexión cuentan como mucho 3 para subir la prioridad, dar por bueno un dudoso o avisar de una zona concurrida; para reabrir un caso, 1. Si en una hora aparecen más de 10 celulares nuevos en la misma conexión, sus reportes esperan revisión y no salen en el mapa público. El operador ve el aviso en el caso. Los números se cambian en Ajustes | `test_abuso.py` |
| Dejar al equipo sin entrar | El freno por claves malas es por conexión, no por cuenta | `test_abuso.py` |
| Llevarse todo con una sesión olvidada | El respaldo y el archivo de datos antiguos piden la clave otra vez | `test_el_respaldo_pide_la_clave_otra_vez` |
| Inundación | Límites por IP (reportes, consultas, ingresos, mosaicos); 4 MB por envío contando los bytes reales; consultas de 20 s máximo | `test_limite_*`, `test_envios_demasiado_grandes` |
| Fórmulas en Excel | Textos que empiezan con `= + - @` se neutralizan en todo CSV | `test_csv_con_seudonimos_y_sin_formulas` |
| Proxy de mapas abierto (SSRF) | Solo mosaicos de la zona de Loja hacia dos URLs fijas | `test_mosaicos_solo_de_la_zona` |
| Filtrar detalles internos | Errores con mensaje general e identificador; `/docs` apagado; `/salud` mínimo; sin cabecera `Server` | `test_errores_sin_detalles_internos` |
| Secretos en Git | `.gitignore`, `test_repositorio_limpio.py` y `gitleaks` en cada Pull Request | CI |
| Dependencias vulnerables | `pip-audit` en CI; `npm audit` de las apps (sin hallazgos) | CI |
| Acciones sin rastro | Auditoría con usuario, acción y huella de IP; historial de cada incidencia | `test_auditoria_registra_quien_hizo_que` |

## Riesgos aceptados (y cómo reducirlos)

- **La base en la nube tiene dirección pública.** El cortafuegos deja pasar solo los rangos de salida de Render, pero esos rangos los
  comparten otros clientes de la misma región. La barrera final es la contraseña, larga y al azar, sobre una conexión cifrada. En la
  instalación propia del Municipio la base no se expone a la red.
- **Quien reporta no tiene contraseña**: es una decisión de minimización. No se pide captcha porque manda datos a un tercero y deja fuera a
  personas mayores o con poca vista. El abuso se frena como dice la tabla, sin rechazar a nadie: lo dudoso lo mira una persona.
- **La marca de la conexión** es una huella con llave de la IP (en IPv6, del bloque de la casa). No se puede revertir, no sale en ninguna
  descarga y se borra a los 30 días. En redes internas no se guarda.
- **De dónde sale la IP.** Detrás de Caddy, de la última de `X-Forwarded-For`; en Render, de `CF-Connecting-IP`, porque la última de la lista es
  una dirección interna. Con otro proveedor se indica en `CABECERA_IP`. Sistema → Seguridad avisa si las visitas llegan con una dirección
  interna: en ese caso los límites valdrían para todos juntos.
- **Con la conexión de un barrio entero no se puede distinguir a cada vecino.** Las operadoras móviles juntan a muchas personas detrás de
  una IP: por eso el tope no bloquea, solo limita lo que se decide sin que nadie lo mire.
- **Ubicaciones repetidas revelan rutinas.** El paquete para publicar lleva P001, P002…, la ubicación en una cuadrícula de 50 m, el día sin
  hora y ningún texto escrito por la gente. El de investigación sí trae el punto exacto: es para el equipo, con acuerdo de uso.

## Si se filtra algo

1. Cambiar el secreto afectado (contraseña de Azure, `SECRETO_APP`, llave de CARTO) en Render y reiniciar.
2. Si fue una contraseña del equipo: el administrador genera una temporal nueva (se cierran sus sesiones).
3. Si llegó a Git: cambiarlo igual (el historial lo conserva) y avisar a los integrantes.
4. Revisar la auditoría (panel → Sistema → Auditoría).

Resultados de las pruebas de seguridad de esta versión: [INFORME_SEGURIDAD_V5.md](../proyecto/historial/INFORME_SEGURIDAD_V5.md).
