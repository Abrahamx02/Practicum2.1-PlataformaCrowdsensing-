# Correr el proyecto en tu computador

Sirve para desarrollar, para hacer pruebas con el equipo y para mostrar el sistema sin depender de un servidor en
internet. Todo corre en Docker: no hace falta instalar Python, PostgreSQL ni Node.

## Un clic

1. Instala [Docker Desktop](https://www.docker.com/products/docker-desktop/) (una sola vez) y ábrelo.
2. En la carpeta del proyecto: doble clic en **`iniciar.cmd`** (Windows) o `./iniciar.sh` (Mac y Linux).

La primera vez tarda entre 3 y 10 minutos porque descarga las imágenes y arma el servidor. Las siguientes, menos de un
minuto. Al terminar se abre el panel en el navegador y la ventana muestra:

| Qué | Dónde |
|---|---|
| App del ciudadano | `http://localhost:8000` |
| Panel del equipo | `http://localhost:8000/panel/` |
| Enlace para celulares | `https://<palabras>.trycloudflare.com` (también en el panel, botón **Celulares**, con un QR) |
| Cuenta inicial del panel | usuario `admin` y una clave temporal (también está en el archivo `.env`) |

Para apagar: `detener.cmd` (o `./detener.sh`). Los datos se quedan guardados en Docker para la próxima vez.

Opciones de `iniciar.cmd`: `-SinTunel` (solo en este computador, sin enlace para celulares) y `-DatosDePrueba` (carga
unos 260 reportes de ejemplo para ver el panel con datos).

## Las claves: de dónde salen y cómo se cambian

Ninguna clave está en GitHub. Cada computador genera las suyas la primera vez, en el archivo `.env` de la carpeta del
proyecto (Git lo ignora). Las crea `scripts/crear-env.ps1` (Windows) o `iniciar.sh` con el generador de números al
azar del sistema operativo.

| Variable en `.env` | Para qué | Si la cambias |
|---|---|---|
| `CLAVE_BASE` | Contraseña del usuario `mcs` de la base de datos de Docker | Solo vale la primera vez que se crea la base. Para cambiarla hay que borrar la base (`docker compose --profile celulares down -v`) |
| `SECRETO_APP` | Firma las sesiones del panel y los seudónimos de los participantes | Se cierran todas las sesiones y los seudónimos de las exportaciones cambian |
| `ADMIN_USUARIO` / `ADMIN_CLAVE_INICIAL` | Primera cuenta del panel. Solo se usa si la base no tiene ninguna cuenta | Al entrar por primera vez el panel pide elegir una contraseña propia (12 caracteres o más); desde ahí la temporal ya no sirve |
| `GOOGLE_MAPS_API_KEY` | Mapa principal de Google (opcional, [MAPA_GOOGLE.md](MAPA_GOOGLE.md)). Vacía: CARTO u OpenStreetMap | Reiniciar con `iniciar.cmd` |
| `CARTO_API_KEY` | Fondo del mapa de CARTO, respaldo de Google (opcional). Vacía: se usa OpenStreetMap | Reiniciar con `iniciar.cmd` |

Las demás cuentas (visualizadores y operadores) las crea el administrador en el panel, pestaña **Cuentas**: el servidor
inventa una clave temporal que se ve una sola vez y la persona elige la suya al entrar. Si alguien la olvida, el
administrador le genera otra temporal con **Nueva clave**. Las contraseñas se guardan como huella scrypt: nadie, ni el
administrador, puede leerlas.

Para empezar de cero en un computador: apagar, borrar `.env` y ejecutar `docker compose --profile celulares down -v`.
Con el siguiente `iniciar.cmd` se crean claves y base nuevas.

## Probar con celulares

Los celulares solo entregan la ubicación GPS a páginas con HTTPS. El contenedor `tunel` abre un túnel gratuito de
Cloudflare (sin cuenta) que da una dirección `https://…trycloudflare.com` hacia tu computador. Esa dirección cambia cada
vez que se enciende y funciona mientras el computador esté prendido y con internet. Escanea el QR del panel (botón
**Celulares**) o copia el enlace de la ventana.

Si el lugar no tiene buen internet, se puede usar el hotspot de un celular para el computador.

## Datos de prueba

```
docker compose exec servidor python scripts/datos_de_prueba.py            cargar ~260 reportes de ejemplo
docker compose exec servidor python scripts/datos_de_prueba.py --borrar   quitarlos (solo los de prueba)
```

Son participantes `p-prueba01` a `p-prueba30`. No se mezclan con datos reales y se borran con el segundo comando. No se
usan en la base del piloto.

## Problemas comunes

| Síntoma | Qué hacer |
|---|---|
| «No encuentro Docker» | Instalar Docker Desktop y abrirlo una vez (acepta los términos y espera a que diga *Engine running*) |
| «Docker Desktop no terminó de arrancar» | Abrirlo a mano, esperar y volver a abrir `iniciar.cmd` |
| El puerto 8000 o 5433 está ocupado | Cerrar el otro programa que lo usa o cambiar el número a la izquierda en `docker-compose.yml` |
| No aparece el enlace para celulares | Revisar internet y mirar `docker compose logs tunel`. El sistema funciona igual en el computador |
| El panel dice que la clave temporal no sirve | Ya se usó: entra con la contraseña que elegiste. Si nadie la recuerda, empezar de cero como se explica arriba |
| Cambié código y no se ve | `iniciar.cmd` reconstruye solo. En el celular, cerrar y abrir la app (el service worker guarda la versión anterior un momento) |

## Sin Docker (para desarrollar el servidor)

Con la base en Docker y el servidor en Python, para ver los cambios al instante:

```
docker compose up -d db
python -m venv venv && venv\Scripts\activate
pip install -r requirements-local.txt
uvicorn backend.main:app --reload --port 8000     (lee DATABASE_URL y SECRETO_APP del .env)
```

Las pruebas necesitan una base aparte (se crean y borran datos): ver [CONTRIBUTING.md](../../CONTRIBUTING.md).
