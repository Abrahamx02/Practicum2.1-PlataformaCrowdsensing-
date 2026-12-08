# Observatorio urbano · Loja (MCS Loja)

![Pruebas](https://github.com/Abrahamx02/Practicum2.1-PlataformaCrowdsensing-/actions/workflows/ci.yml/badge.svg) ![Versión](https://img.shields.io/badge/versi%C3%B3n-5.1.0-blue) ![Python](https://img.shields.io/badge/python-3.12-blue)

Plataforma de **Mobile Crowdsensing** para analítica urbana (Prácticum 2.1, UTPL). Las personas reportan problemas de la ciudad
desde el celular (ubicación y hasta 5 fotos); el sistema guarda los reportes en una base geoespacial, **evalúa su calidad con un
puntaje de 0 a 100**, el municipio les da **seguimiento como incidencias** y el equipo los analiza por **zona y por tiempo**.

Equipo: Emilio Cueva, Abraham Ayala y Carlos Correa.

## Qué incluye

| Pieza | Para quién | Dónde |
|---|---|---|
| **App del participante** (PWA): Reportar, Mis reportes y Ayuda; funciona sin internet; modo claro y oscuro | Ciudadanía | `/` |
| **Apps de Android (APK) e iOS (IPA)** con la misma app, generadas por GitHub Actions | Ciudadanía | [Releases](../../releases) · [cómo se instalan](docs/APPS_MOVILES.md) |
| **Panel del equipo** con cuenta y contraseña, según el rol | Visualizador, operador municipal, administrador | `/panel/` |
| **API REST** versionada (`/api/v1`, especificación OpenAPI) | Otras aplicaciones | [docs/openapi.json](docs/openapi.json) |

## Los cuatro roles

| Rol | Cómo entra | Qué hace |
|---|---|---|
| **Participante** | Sin cuenta: código al azar + llave secreta guardada en su celular; si el navegador la borra, se recupera sola | Envía reportes (hasta 5 fotos), ve cómo les fue y si el municipio los atendió, responde la encuesta y se retira cuando quiera |
| **Visualizador de datos** | Usuario y contraseña | Resumen, mapa, reportes, calidad y exportaciones, con filtros por zona, periodo, hora del día y tipo. Solo lectura |
| **Operador municipal** | Usuario y contraseña | Bandeja de incidencias recientes, cambia su estado (nuevo → en atención → resuelto / no procede) y su prioridad con historial, decide la calidad, quita fotos con caras o placas e imprime el informe de incidencias |
| **Administrador** | Usuario y contraseña | Cuentas, zonas, participantes (retiro), datos (importar, respaldo, archivo de datos antiguos) y sistema (servidor, seguridad, auditoría, API). **No** ve el tablero ni el mapa de datos (separación de funciones) |

Las contraseñas se guardan como huella **scrypt**; nadie puede leerlas. El administrador crea cada cuenta con una clave temporal que
el servidor inventa y muestra una sola vez; la persona elige la suya al entrar. Detalle en [docs/SEGURIDAD.md](docs/SEGURIDAD.md).

## Empezar en tu computador (Docker)

```
powershell -ExecutionPolicy Bypass -File scripts\crear-env.ps1     (Windows: crea .env con el secreto y la primera cuenta)
docker compose up --build
```

En Mac/Linux: `cp .env.example .env` y completa `SECRETO_APP`, `ADMIN_USUARIO` y `ADMIN_CLAVE_INICIAL`.
Abre `http://127.0.0.1:8000/panel/` y entra con la primera cuenta (te pedirá cambiar la clave). La app del participante está en
`http://127.0.0.1:8000/`. Para probar desde un celular (el GPS y la cámara exigen HTTPS): `cloudflared tunnel --url http://localhost:8000`.

## Publicarlo gratis (siempre disponible)

| Pieza | Servicio | Por qué |
|---|---|---|
| Servidor (API, app y panel) | **Render** (plan gratuito) | Se despliega solo desde GitHub; se duerme sin uso y despierta en ~1 min |
| Base de datos (PostgreSQL + PostGIS, **32 GB**) | **Azure Database for PostgreSQL** con *Azure for Students* (sin tarjeta, con correo UTPL) | Encendida siempre, respaldos automáticos, solo cambia `DATABASE_URL` |
| Plan B permanente | Oracle Cloud Always Free (200 GB) o Neon gratis + fotos en Cloudflare R2/Backblaze B2 | Si se acaban los 12 meses de Azure |

Guía paso a paso: [docs/DESPLIEGUE_Y_BASE_DE_DATOS.md](docs/DESPLIEGUE_Y_BASE_DE_DATOS.md).

## Llevarlo al Municipio

El piloto usa cuentas gratuitas del equipo; el Municipio necesita las suyas. La carpeta [`despliegue/servidor-propio`](despliegue/servidor-propio)
instala todo en un servidor del Municipio con un solo comando (HTTPS, base, caché y respaldo diario) y
[docs/DESPLIEGUE_MUNICIPIO.md](docs/DESPLIEGUE_MUNICIPIO.md) explica el traspaso, las opciones en la nube y su costo.

## Para desarrollar

```
python -m venv venv && venv\Scripts\activate          (Mac/Linux: source venv/bin/activate)
pip install -r requirements-local.txt
python -m pytest -q        (124 pruebas contra PostgreSQL + PostGIS; usa una base de desarrollo)
npm test                   (20 pruebas del JavaScript de la app)
```

Cada Pull Request corre las pruebas, `pip-audit`, `bandit` y `gitleaks` en GitHub Actions. Cómo trabajar con ramas: [CONTRIBUTING.md](CONTRIBUTING.md).

## Documentación

- [Arquitectura](docs/ARQUITECTURA.md) · [Base de datos](docs/BASE_DE_DATOS.md) · [Seguridad](docs/SEGURIDAD.md) · [Informe de pruebas de seguridad](docs/INFORME_SEGURIDAD_V5.md)
- [Despliegue y base de 32 GB](docs/DESPLIEGUE_Y_BASE_DE_DATOS.md) · [Entrega al Municipio](docs/DESPLIEGUE_MUNICIPIO.md) · [Apps móviles](docs/APPS_MOVILES.md) · [Escalabilidad](docs/PORTABILIDAD_Y_ESCALABILIDAD.md)
- [Diccionario de datos](docs/diccionario_datos.md) · [Contrato de datos](docs/contrato_datos.md) · [Cumplimiento de las indicaciones](docs/CUMPLIMIENTO_INDICACIONES.md)
- [Bitácora](docs/bitacora.md) · [Cambios entre versiones](CHANGELOG.md) · Entregables en Word: [docs/entregables](docs/entregables)

Datos con fines académicos y de investigación. Participan personas de 18 años o más, con consentimiento informado (versión v3).
