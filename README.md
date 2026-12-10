# Urbánica

**Urbánica** — plataforma de reportes ciudadanos para Loja (beta 6.0.2).

![Pruebas](https://github.com/Abrahamx02/Practicum2.1-PlataformaCrowdsensing-/actions/workflows/ci.yml/badge.svg) ![Versión](https://img.shields.io/badge/versi%C3%B3n-6.0.2--beta-0a7a58) ![Python](https://img.shields.io/badge/python-3.12-0a7a58)

Plataforma de *mobile crowdsensing* para la ciudad de Loja (Prácticum 2.1, UTPL). Una persona ve un bache, un foco apagado o
basura acumulada, lo reporta desde el celular en menos de un minuto y el reporte llega con su ubicación GPS. El servidor
**evalúa la calidad de cada dato** (puntaje de 0 a 100), **une los reportes del mismo problema**, el municipio les da
**seguimiento como incidencias** y el equipo de investigación los analiza **por zona y por tiempo**.

Equipo: Emilio Cueva, Abraham Ayala y Carlos Correa.

## Probarlo en tu computador

Necesitas [Docker Desktop](https://www.docker.com/products/docker-desktop/). Luego:

| Sistema | Cómo |
|---|---|
| Windows | Doble clic en **`iniciar.cmd`** |
| Mac o Linux | `./iniciar.sh` |

La primera vez crea un archivo `.env` con claves nuevas para ese computador, descarga lo necesario (unos minutos), enciende
todo y abre el panel. En la ventana aparecen la cuenta inicial del panel y un enlace `https://…trycloudflare.com` para
abrir la app desde cualquier celular (con HTTPS, así el GPS funciona). Para apagar: `detener.cmd` o `./detener.sh`.

Detalle, contraseñas, datos de prueba y problemas comunes: [docs/guias/INSTALAR_EN_LOCAL.md](docs/guias/INSTALAR_EN_LOCAL.md).

## Qué incluye

| Pieza | Para quién | Dirección |
|---|---|---|
| **App del ciudadano** (PWA): reportar, ver el estado de sus reportes y ayuda. Funciona sin internet | Ciudadanía | `/` |
| **Apps de Android e iOS** con la misma app, compiladas por GitHub Actions | Ciudadanía | [Releases](../../releases) |
| **Panel del equipo**, con cuenta y contraseña y vistas según el rol | Investigación, municipio, administración | `/panel/` |
| **API REST** (`/api/v1`) con especificación OpenAPI | Otras aplicaciones | [openapi.json](docs/tecnico/openapi.json) |

| Rol | Entra con | Hace |
|---|---|---|
| Participante | Nada: un código al azar y una llave guardados en su celular | Reporta (tipo, ubicación, hasta 5 fotos), ve lo que envió y si lo atendieron, se retira cuando quiere |
| Visualizador de datos | Usuario y contraseña | Resumen, mapa, reportes, calidad y descargas. Solo lectura |
| Operador municipal | Usuario y contraseña | Bandeja de incidencias: estado, prioridad, historial, decide la calidad y quita fotos con caras o placas |
| Administrador | Usuario y contraseña | Cuentas, zonas, participantes, datos y sistema. No ve los datos de los reportes |

## Cómo está organizado

```
backend/          API en Python (FastAPI) y toda la lógica: calidad, agrupación, cuentas, seguridad
  migraciones/    cambios de la base de datos, numerados; se aplican solos al encender
  tests/          pruebas del servidor (pytest, contra PostgreSQL + PostGIS)
frontend/         lo que ve el navegador, sin compilación: app del ciudadano (/) y panel del equipo (/panel/)
movil/            apps de Android e iOS (Capacitor) que envuelven la app del ciudadano
pruebas_frontend/ pruebas del JavaScript de la app (node --test)
despliegue/       instalación en un servidor propio del Municipio (HTTPS, respaldos)
scripts/          herramientas: crear el .env, encender en local, datos de prueba, regenerar docs y logo
docs/             guías, documentación técnica, documentos del proyecto y entregables en Word
configuracion.json  reglas que se cambian sin tocar código: categorías, zona, calidad, límites
docker-compose.yml  todo el sistema en un computador (lo usa iniciar.cmd)
render.yaml         publicación en Render
```

Quien vaya a trabajar en el código: empezar por la [guía del código](docs/tecnico/GUIA_DEL_CODIGO.md), que explica cada
archivo, el recorrido de un reporte y cómo hacer los cambios más comunes.

## Publicarlo

| Opción | Para qué | Guía |
|---|---|---|
| Render + base PostgreSQL en la nube | Piloto, siempre en línea, sin servidor propio | [DESPLIEGUE_EN_LA_NUBE.md](docs/guias/DESPLIEGUE_EN_LA_NUBE.md) |
| Servidor del Municipio con Docker | Uso real: datos en Ecuador, HTTPS y respaldo diario | [DESPLIEGUE_MUNICIPIO.md](docs/guias/DESPLIEGUE_MUNICIPIO.md) |

## Desarrollo

```
python -m venv venv && venv\Scripts\activate          (Mac/Linux: source venv/bin/activate)
pip install -r requirements-local.txt
python -m pytest -q        139 pruebas del servidor (necesita una base PostgreSQL + PostGIS de pruebas)
npm test                   23 pruebas del JavaScript de la app
```

Cada cambio que llega a GitHub corre las pruebas, `pip-audit`, `bandit` y `gitleaks`. Ramas, commits y versiones:
[CONTRIBUTING.md](CONTRIBUTING.md).

## Documentación

Índice completo en [docs/README.md](docs/README.md). Lo más consultado:
[arquitectura](docs/tecnico/ARQUITECTURA.md) ·
[base de datos](docs/tecnico/BASE_DE_DATOS.md) ·
[diccionario de datos](docs/tecnico/DICCIONARIO_DE_DATOS.md) ·
[seguridad](docs/tecnico/SEGURIDAD.md) ·
[decisiones](docs/tecnico/DECISIONES.md) ·
[cambios por versión](CHANGELOG.md).

Proyecto académico de investigación. Participan personas de 18 años o más, con consentimiento informado (aviso v4).
