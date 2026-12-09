# Seguridad y protección de datos (versión 5.1)

## Principios

1. **Minimizar** (LOPDP, art. 10): del participante solo se guarda lo que el estudio necesita. Ni nombre, ni correo, ni teléfono, ni cédula, ni IP.
2. **Seudonimizar**: el celular crea un código al azar (`p-…`) y una llave secreta; el equipo nunca ve el código real, sino un seudónimo
   con llave (`P-xxxxxxxx`, HMAC-SHA256) que no sirve para recuperar ni borrar nada.
3. **Consentimiento primero**: se acepta una vez al empezar (aviso v4) y su versión viaja en cada reporte; si el aviso cambia, la app lo vuelve a pedir antes de enviar nada.
4. **Derecho a retirarse** desde la app, sin pedir permiso; borra en cascada reportes, fotos, historial y encuesta.
5. **Mínimo privilegio y separación de funciones**: cuatro roles con permisos explícitos (`backend/permisos.py`); el administrador no ve datos.

## Contraseñas y sesiones

| Tema | Cómo se resolvió |
|---|---|
| ¿Quién tiene contraseña? | Las personas del equipo (visualizador, operador, administrador), una cuenta por persona. El participante no: su llave vive en el celular y tiene un código de recuperación (así no se piden datos personales como el correo) |
| Dónde se guardan | En la tabla `usuarios`, solo como huella **scrypt** (N=2¹⁴, r=8, p=1, sal de 16 bytes). Nadie puede leerlas |
| Cómo se crean | El administrador crea la cuenta; el servidor inventa una **clave temporal** (16 caracteres) que se muestra **una sola vez**. Al entrar, la persona debe cambiarla; hasta entonces no puede hacer nada más |
| Política | 12 a 128 caracteres, sin el nombre de usuario, no de una lista de claves comunes, con variedad de caracteres. Se recomiendan frases |
| Primera cuenta | Variables `ADMIN_USUARIO` y `ADMIN_CLAVE_INICIAL` (solo si la base no tiene cuentas; exige cambiarla al entrar). Por terminal: `python -m backend.cuentas crear USUARIO administrador` |
| Olvidé mi clave | El administrador genera otra temporal (se cierran las sesiones de esa cuenta). Si se pierde el único administrador: comando por terminal |
| Adivinar claves | 5 claves malas bloquean la cuenta 15 min; 10 intentos por minuto por IP; mismo mensaje y mismo tiempo exista o no el usuario (no se pueden enumerar cuentas) |
| Sesión | JWT HS256 (con `jti`, versión de la clave y vencimiento de 8 h) en cookie **HttpOnly + SameSite=Strict + Secure** (en HTTPS). Se cierra tras 2 h sin uso. Se guarda en la tabla `sesiones`: salir, cambiar la clave, cambiar el rol o desactivar la cuenta la anula al instante |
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
| Acceso a lo que no corresponde | Permiso por ruta; IDs con rango; el código real del participante no sale nunca al equipo | `test_roles.py` (matriz de 26 rutas × 4 perfiles) |
| Fotos maliciosas | Se recorre el JPEG por dentro: solo estructura válida, sin EXIF, sin comentarios ni datos pegados al final; 500 KB por foto, máximo 5 | `test_fotos_que_no_son_jpeg` |
| Inundación | Límites por IP (reportes, consultas, ingresos, mosaicos); 4 MB por envío contando los bytes reales; consultas de 20 s máximo | `test_limite_*`, `test_envios_demasiado_grandes` |
| Fórmulas en Excel | Textos que empiezan con `= + - @` se neutralizan en todo CSV | `test_csv_con_seudonimos_y_sin_formulas` |
| Proxy de mapas abierto (SSRF) | Solo mosaicos de la zona de Loja hacia dos URLs fijas | `test_mosaicos_solo_de_la_zona` |
| Filtrar detalles internos | Errores con mensaje general e identificador; `/docs` apagado; `/salud` mínimo; sin cabecera `Server` | `test_errores_sin_detalles_internos` |
| Secretos en Git | `.gitignore`, `test_repositorio_limpio.py` y `gitleaks` en cada Pull Request | CI |
| Dependencias vulnerables | `pip-audit` en CI; `npm audit` de las apps (sin hallazgos) | CI |
| Acciones sin rastro | Auditoría con usuario, acción y huella de IP; historial de cada incidencia | `test_auditoria_registra_quien_hizo_que` |

## Riesgos aceptados (y cómo reducirlos)

- **Firewall de Azure abierto a todas las IP**: Render gratis no tiene IP fija. Se compensa con TLS obligatorio y una contraseña larga
  al azar. Con un plan con IP fija (o la red de la UTPL), cerrar la regla a esa IP.
- **La app del participante no tiene contraseña**: es una decisión de minimización. El abuso se frena con límites por IP, la llave por
  celular y el control de calidad (duplicados, ráfagas, saltos imposibles). Para un lanzamiento abierto se podría añadir verificación
  (captcha propio o cuenta opcional) sin cambiar el modelo de datos.
- **Ubicaciones repetidas revelan rutinas**: por eso el dataset publicable reemplaza los seudónimos por P001, P002… y quita el navegador.

## Si se filtra algo

1. Cambiar el secreto afectado (contraseña de Azure, `SECRETO_APP`, llave de CARTO) en Render y reiniciar.
2. Si fue una contraseña del equipo: el administrador genera una temporal nueva (se cierran sus sesiones).
3. Si llegó a Git: cambiarlo igual (el historial lo conserva) y avisar a los integrantes.
4. Revisar la auditoría (panel → Sistema → Auditoría).

Resultados de las pruebas de seguridad de esta versión: [INFORME_SEGURIDAD_V5.md](../proyecto/historial/INFORME_SEGURIDAD_V5.md).
