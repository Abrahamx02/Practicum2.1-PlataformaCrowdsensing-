# Observatorio urbano · Loja (MCS Loja)

![Pruebas](https://github.com/Abrahamx02/Practicum2.1-PlataformaCrowdsensing-/actions/workflows/ci.yml/badge.svg) ![Versión](https://img.shields.io/badge/versi%C3%B3n-4.1.0-blue) ![Python](https://img.shields.io/badge/python-3.12-blue)

Prototipo de plataforma de **Mobile Crowdsensing** para analítica urbana (Prácticum 2.1, UTPL).
Las personas reportan problemas de la ciudad desde el celular (con ubicación y foto opcional); el sistema guarda los reportes,
**evalúa su calidad con un puntaje de 0 a 100** y todo se ve y se administra desde **un solo panel web**.

Equipo: Emilio Cueva, Abraham Ayala y Carlos Correa.

## Qué incluye

| Pieza | Para quién | Dónde |
|---|---|---|
| App del participante (PWA, funciona sin internet): Reportar, Mis reportes y Ayuda; modo claro y oscuro | Participante | `http://127.0.0.1:8000/` |
| **Panel del equipo**: Inicio, Mapa, Reportes, Calidad, Participantes, Sistema y Defensa | Administrador | `http://127.0.0.1:8000/admin/` |
| API REST versionada (`/api/v1`); su documentación se ve dentro del panel (Sistema → API) | Programadores y otras apps | — |
| Mapa de fondo (CARTO, con respaldo de OpenStreetMap) | Todos | Lo sirve el propio servidor: `/api/v1/mapa/...` |

No hay scripts ni pantallas aparte: el dashboard, el control de calidad, la prueba del sistema, la medición de velocidad, la descarga de
datos y fotos, el informe del piloto y la ficha del dataset viven **dentro del panel**. Las seis dimensiones de calidad, los pesos y los
umbrales están en `backend/calidad.py` y `configuracion.json`.

## Empezar con Docker (lo más fácil)

```
powershell -ExecutionPolicy Bypass -File scripts\crear-env.ps1     (Windows: crea .env con claves nuevas y pide tu llave de CARTO)
docker compose up --build
```

En Mac/Linux: `cp .env.example .env` y completa las tres claves (`python -c "import secrets;print(secrets.token_urlsafe(18))"`).
Abre `http://127.0.0.1:8000/admin/` y entra con `CLAVE_ADMIN`. Las tablas se crean solas (migraciones automáticas).
Para probar desde un celular, usa un túnel HTTPS (el GPS y la cámara lo exigen):  `cloudflared tunnel --url http://localhost:8000`.

### El mapa de fondo
CARTO exige una llave gratuita ([carto.com/basemaps/apikey](https://carto.com/basemaps/apikey)). Ponla en `.env` como `CARTO_API_KEY=...`;
**solo la ve el servidor** (el navegador pide los mosaicos a `/api/v1/mapa`). Sin llave, o si CARTO falla, se usa OpenStreetMap de respaldo.
En el panel: **Sistema → Servidor → Probar el mapa ahora**.

## Empezar sin Docker (con Neon)

```
python -m venv venv
venv\Scripts\activate                      (Mac/Linux: source venv/bin/activate)
pip install -r requirements-local.txt
copy .env.example .env                      (y completa DATABASE_URL con la cadena de Neon, las tres claves y CARTO_API_KEY)
python -m uvicorn backend.main:app --reload
```

## Cada día

| Qué quieres | Cómo |
|---|---|
| Encender / apagar | `docker compose up -d` / `docker compose down` |
| Ver el panel | `http://127.0.0.1:8000/admin/` |
| Probar que todo funciona | Panel → **Defensa → Prueba en vivo** (22 comprobaciones). Para desarrollar: `python -m pytest -q` y `npm test` |
| Espacio de la base, velocidad, seguridad, mapa | Panel → **Sistema** |
| Descargar datos, fotos y la especificación de la API | Panel → **Sistema → Datos / API** |

## Los tres roles

| Rol | Clave (en `.env`) | Puede |
|---|---|---|
| Participante | `CLAVE_ESCRITURA` | Enviar reportes y ver/borrar los suyos (la usa la app) |
| Analista | `CLAVE_LECTURA` | Leer, filtrar y exportar |
| Administrador | `CLAVE_ADMIN` | Todo: decidir reportes, importar, datos de ejemplo, fotos, retirar participantes, seguridad |

## Documentación

- [Guion de la demostración](docs/GUION_DEFENSA.md) · [Auditoría de la versión 4](docs/AUDITORIA_V4.md)
- [Arquitectura](docs/ARQUITECTURA.md) · [Seguridad y protección de datos](docs/SEGURIDAD.md)
- [Cumplimiento de las indicaciones del grupo de investigación](docs/CUMPLIMIENTO_INDICACIONES.md)
- [Portabilidad y escalabilidad](docs/PORTABILIDAD_Y_ESCALABILIDAD.md) · [Cómo actualizar](docs/PROTOCOLO_DE_ACTUALIZACION.md) · [Cómo trabajar con ramas](CONTRIBUTING.md)
- [Diccionario de datos](docs/diccionario_datos.md) · [Contrato de datos](docs/contrato_datos.md) · [Cambios entre versiones](CHANGELOG.md)
