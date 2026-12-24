# Urbánica

Plataforma de reportes ciudadanos para la ciudad de Loja. Versión 6.9.2 (beta).

![Pruebas](https://github.com/Abrahamx02/Practicum2.1-PlataformaCrowdsensing-/actions/workflows/ci.yml/badge.svg) ![Versión](https://img.shields.io/badge/versi%C3%B3n-6.9.2--beta-1a2229) ![Python](https://img.shields.io/badge/python-3.12-1a2229)

Una persona ve un bache, un foco apagado o basura acumulada y lo reporta desde el celular en menos de un minuto. El reporte
llega con la ubicación GPS, la calle aproximada y, si la persona quiere, fotos y una referencia («frente a la escuela»).
El personal del Municipio lo recibe en una bandeja, lo atiende y cambia su estado; quien reportó ve en su celular cómo avanza.
Por detrás, el servidor revisa la calidad de cada dato, junta los reportes del mismo problema y sube la prioridad donde se
concentran.

La plataforma funciona hoy en Render, con la base de datos en Azure, y puede instalarse en un servidor propio del Municipio
(carpeta `despliegue/`). La prueba piloto con ciudadanos terminó el 17 de diciembre de 2026.

Desarrollada por Emilio Cueva, Abraham Ayala y Carlos Correa en el Prácticum 2.1 de la Universidad Técnica Particular de Loja.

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
| **Panel**, con cuenta y contraseña y vistas según el rol | Personal del Municipio, análisis de datos, administración | `/panel/` |
| **API REST** (`/api/v1`) con especificación OpenAPI | Otras aplicaciones | [openapi.json](docs/tecnico/openapi.json) |

| Rol | Entra con | Hace |
|---|---|---|
| Ciudadano | Nada: un código al azar y una llave guardados en su celular | Reporta (tipo, ubicación, referencia, hasta 5 fotos), ve lo que envió y cómo avanza, dice si el arreglo quedó bien y borra sus datos cuando quiere |
| Visualizador de datos | Usuario y contraseña | Resumen con gráficos, mapa, reportes, descargas y calidad: decide qué reportes dudosos se aceptan. No cambia la atención de un problema |
| Operador municipal | Usuario y contraseña | Bandeja con lista y mapa (por atender, en camino, por confirmar, cerrados), asigna cada problema a una cuadrilla, cómo llegar, historial, informe en PDF o Excel y quita fotos con caras o placas |
| Cuadrilla | Usuario y contraseña | En el celular, sus lugares del día en orden de recorrido: cómo llegar, foto al terminar o motivo si no se pudo. Sirve sin señal. No ve nada más |
| Administrador | Usuario y contraseña | Cuentas, zonas, participantes, datos y sistema. No tiene pantallas con los reportes; solo puede sacarlos en el respaldo completo, que pide su clave otra vez y queda en la auditoría |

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

Proyecto de Prácticum de la UTPL, preparado para que el Municipio de Loja lo pueda usar. Hoy los datos los administra el equipo. Pueden reportar personas de 18 años o más, que aceptan el aviso de privacidad (v6) al empezar.
