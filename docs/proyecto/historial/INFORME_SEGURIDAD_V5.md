# Informe de pruebas de seguridad · versión 5.1.0

Fecha: 8 de diciembre de 2026. Entorno: servidor local con PostgreSQL 16 + PostGIS 3.4, navegador Chrome sin interfaz (Playwright).

## 1. Pruebas automáticas (se repiten en cada Pull Request)

| Grupo | Archivo | Pruebas | Resultado |
|---|---|---|---|
| App del participante (incluye la cookie de recuperación y el límite por código) | `test_publico.py` | 21 | Pasan |
| Cuentas, sesiones, CSRF, tokens falsificados | `test_cuentas.py` | 16 | Pasan |
| Matriz de permisos por rol | `test_roles.py` | 30 | Pasan |
| Incidencias, zonas y filtros | `test_incidencias_y_zonas.py` | 12 | Pasan |
| Calidad y reportes del mismo problema | `test_calidad.py` | 16 | Pasan |
| Exportaciones, retención y respaldo | `test_datos.py` | 11 | Pasan |
| Ataques (SQLi, XSS, archivos, tamaños, rutas) | `test_seguridad.py` | 15 | Pasan |
| Repositorio sin secretos | `test_repositorio_limpio.py` | 3 | Pasan |
| JavaScript de la app | `pruebas_frontend` | 20 | Pasan |

Total: **124 pruebas de Python y 20 de JavaScript**.

## 2. Ataques probados

| Ataque | Cómo se probó | Resultado |
|---|---|---|
| Inyección SQL | `' OR 1=1 --`, `UNION SELECT clave_hash…`, `pg_sleep`, en búsqueda, filtros e ingreso | Sin efecto; los valores van como parámetros; filtros con valores no permitidos → 422 |
| XSS guardado | Reporte con `<img src=x onerror=…><script>…</script>` abierto por el operador en el panel | No se ejecuta; se ve como texto |
| Robo de la sesión con JavaScript | `document.cookie` en el panel con sesión abierta | Vacío (cookie HttpOnly) |
| CSRF con `fetch` desde otro sitio | Página en otro puerto con `credentials: "include"` intentando crear un administrador y leer el tablero | Bloqueado por el navegador (sin CORS) |
| CSRF con formulario | Formulario `text/plain` desde otro sitio hacia `/usuarios` | 403 «Falta la cabecera de seguridad X-MCS»; no se creó ninguna cuenta |
| Tokens falsificados | JWT con otra llave, `alg=none`, vencido, bien firmado sin sesión real, texto basura | 401 en todos |
| Sesión robada después de salir | Reusar la cookie tras `/auth/salir` | 401 |
| Fuerza bruta | 5 claves malas → cuenta bloqueada aunque luego se use la correcta; 12 intentos/min por IP → 429 | Bloquea |
| Enumerar usuarios | Comparar respuesta con usuario inexistente vs. clave mala | Mismo código y mensaje; mismo costo (scrypt de relleno) |
| Esquivar límites con `X-Forwarded-For` falso | 12 ingresos cambiando la cabecera | 429 igual (no se confía sin proxy) |
| Escalada de privilegios | Cada rol contra 26 rutas de los demás | 403 en todas las que no le tocan; 401 sin sesión |
| Ver el código real del participante | Listas, detalle, CSV, participación (visualizador y operador) | Nunca aparece; solo el seudónimo |
| IDOR del participante | Ver/borrar/encuestar con el código de otro y otra llave | 403 |
| Archivos disfrazados | PNG, HTML, base64 inválido, JPEG con PHP pegado | Rechazados; el JPEG con PHP se guarda **sin** el PHP |
| Envíos enormes | 1,1 MB declarados y 5 MB «por trozos» | 413 |
| Recorrer carpetas | `/../backend/config.py`, `%2e%2e/.env`, `/configuracion.json` | 404 |
| Proxy de mapas a cualquier lugar | Mosaicos fuera de Loja, estilo inventado | 404 / 422 |
| Borrar datos sin respaldo | Purgar sin archivo previo o sin la palabra `BORRAR` | 409 / 422 |

## 3. Análisis estático y dependencias

| Herramienta | Resultado |
|---|---|
| `pip-audit -r requirements.txt` | Sin vulnerabilidades conocidas |
| `bandit -ll` | Sin hallazgos de severidad media o alta después de revisar los avisos B608 (SQL armado con fragmentos constantes; los valores siempre van como parámetros) y B310 (URL fija `https` de CARTO/OSM), que se marcan como falsos positivos en el CI |
| `npm audit` (apps móviles) | 0 vulnerabilidades (se fijó `tar` 8.1.5, usado por la herramienta de compilación) |
| Historial de Git (22 commits previos) | Sin claves, cadenas de conexión ni tokens (solo el valor de ejemplo `cambiar-esta-clave`) |
| Cabeceras | CSP sin `unsafe-inline`/`unsafe-eval`, `frame-ancestors 'none'`, `nosniff`, `DENY`, `no-referrer`, `no-store` en la API, HSTS en HTTPS |

## 4. Verificaciones en el entorno de producción

- Repetir la revisión en vivo (panel → Sistema → Seguridad) con Render + Azure: debe salir HTTPS y secreto configurado en verde.
- Probar las apps instaladas (Android e iPhone) contra el servidor público: CORS y mosaicos del mapa.
