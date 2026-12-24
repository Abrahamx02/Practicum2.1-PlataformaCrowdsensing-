# Entregar el sistema al Municipio de Loja

Hoy la plataforma corre con servicios gratuitos a nombre del equipo (Render y Azure para Estudiantes). Eso sirve para la universidad, pero no para el Municipio: una cuenta estudiantil vence a los 12 meses, está a nombre de una persona y no tiene contrato ni garantías. Este documento explica cómo pasar el sistema a una instalación propia del Municipio, con sus cuentas, su dominio y sus datos.

El sistema ya está preparado para eso: es un solo contenedor Docker más una base PostgreSQL con PostGIS, y no depende de ningún servicio propietario. Lo único que cambia de una instalación a otra son las variables de entorno.

## 1. Qué cambia cuando el Municipio es el dueño

| Tema | Hoy | Con el Municipio |
|---|---|---|
| Responsable de los datos (LOPDP) | El equipo del Prácticum de la UTPL | El Municipio, para atender problemas de la ciudad |
| Aviso de privacidad | Versión `v6`, con el equipo como responsable y los servidores fuera del país | En `configuracion.json`, bloque `consentimiento`: cambiar `responsable` y `servidores` y subir la versión a `v7`. La app vuelve a pedir la aceptación. El contacto se pone en Ajustes |
| Servidor y base | Render gratis + Azure para Estudiantes | Servidor del Municipio o nube pagada a nombre del Municipio |
| Dirección | `https://mcs-loja.onrender.com` (o la que se use) | Un dominio institucional, por ejemplo `reportes.loja.gob.ec` |
| Cuentas del panel | Equipo del prácticum | Personal del Municipio (operadores y visualizadores) y su área de tecnología (administrador) |
| Apps | APK firmado con la llave del equipo | APK firmado con una llave del Municipio y apuntando a su dominio |

## 2. Opciones de instalación

### Opción A (recomendada): servidor propio del Municipio

El Municipio instala el sistema en una máquina de su centro de datos o en una máquina virtual de un proveedor nacional. Los datos no salen del país, no hay pago mensual por el software y todo queda bajo su control.

**Lo que necesita:** un servidor Linux con Docker (2 núcleos, 4 GB de RAM y 100 GB de disco alcanzan para años de uso; ver la sección 4), un dominio que apunte a ese servidor y los puertos 80 y 443 abiertos.

**Cómo se instala.** El repositorio trae todo listo en `despliegue/servidor-propio/`:

```bash
git clone https://github.com/<organizacion-del-municipio>/<repositorio>.git
cd <repositorio>/despliegue/servidor-propio
cp variables.ejemplo .env        # completar DOMINIO, DB_CLAVE, SECRETO_APP y la primera cuenta
docker compose up -d --build
```

Eso levanta cinco contenedores:

| Contenedor | Qué hace |
|---|---|
| `web` (Caddy) | Recibe las visitas por HTTPS y pide y renueva solo el certificado. Si el Municipio ya tiene un certificado, se indica en `Caddyfile` |
| `servidor` | La aplicación (app de reportes, panel y API) con dos procesos o más |
| `db` | PostgreSQL 17 con PostGIS. No se expone a la red |
| `cache` | Redis: los límites de envío y la caché se comparten entre los procesos |
| `respaldo` | Un volcado diario de la base en `./respaldos`, guardando los últimos 14 días |

Después se entra a `https://<dominio>/panel/` con la primera cuenta, se cambia la clave y se crean las cuentas del personal. Los respaldos no protegen de nada si se quedan en el mismo equipo: en `.env`, `CARPETA_RESPALDOS` puede apuntar a otro disco o a una carpeta de red, y ese destino tiene que estar cifrado (LUKS, BitLocker o el del propio sistema de respaldos), porque ahí van las ubicaciones y las fotos; el procedimiento de restauración está en `docs/guias/DESPLIEGUE_EN_LA_NUBE.md`.

### Opción B: nube administrada, pagada a nombre del Municipio

Si el Municipio no quiere administrar un servidor, puede usar los mismos servicios del piloto con una cuenta institucional y un plan pagado. Con los precios publicados por Render en diciembre de 2026, un servicio web siempre encendido cuesta desde 7 USD al mes (512 MB) o 25 USD al mes (1 CPU y 2 GB), la base PostgreSQL desde 19 USD al mes con 1 GB de RAM y el almacenamiento de la base 0,30 USD por GB al mes; el plan de equipo Pro cuesta 25 USD al mes y trae recuperación a un momento dado de 7 días ([precios de Render](https://render.com/pricing)). Una configuración razonable (servicio de 1 CPU, base de 1 GB de RAM con 50 GB) queda alrededor de 60 USD al mes sin el plan Pro, o 85 USD con él.

Otras nubes sirven igual, porque el sistema solo necesita un PostgreSQL con PostGIS: por ejemplo, la base administrada de DigitalOcean con 2 GiB de RAM y 30 GiB cuesta unos 30 USD al mes ([precios de DigitalOcean](https://docs.digitalocean.com/products/databases/postgresql/details/pricing/)), o Azure Database for PostgreSQL con una suscripción del Municipio (el precio exacto se calcula en la calculadora de Azure según la región).

**Ojo con la ley.** Si los servidores están fuera del Ecuador, guardar ahí los datos es una transferencia internacional de datos personales. En febrero de 2026 la Superintendencia de Protección de Datos Personales expidió la norma general que la regula (Resolución SPDP-SPD-2026-0004-R). El delegado de protección de datos del Municipio debe revisarlo antes de elegir esta opción; la opción A evita el problema.

## 3. Pasos del traspaso

1. **Repositorio.** Transferir el repositorio a una organización de GitHub del Municipio, o que el Municipio haga una copia (fork). Así los cambios futuros y las apps salen de su cuenta.
2. **Secretos nuevos.** El Municipio genera su propio `SECRETO_APP`, la clave de la base y la llave del mapa. Ninguno de los secretos del piloto se reutiliza.
3. **Datos.** Dos caminos: empezar con la base vacía (recomendado: los datos del piloto son de un estudio académico con otro consentimiento) o, si las partes lo acuerdan, pasar solo los datos anonimizados con el paquete «publicable».
4. **Consentimiento.** Redactar con el área legal el texto nuevo (responsable, finalidad, plazo de conservación, delegado de protección de datos). El aviso está en `frontend/js/privacidad.js`; el responsable, los servidores y la versión, en `configuracion.json`; el plazo sale de Ajustes, Datos antiguos.
5. **Dominio y HTTPS.** Apuntar el dominio institucional al servidor (opción A) o al servicio en la nube (opción B).
6. **Apps.** En GitHub del Municipio: variable `MCS_SERVIDOR` con el dominio nuevo (y en el servidor, `URL_PUBLICA` con el mismo), y los secretos `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_CLAVE` y `ANDROID_KEY_ALIAS` con una llave de firma del Municipio (guardarla en un lugar seguro: sin ella no se pueden publicar actualizaciones de la misma app). Publicar una versión genera el APK y el paquete de iOS (ver `docs/guias/APPS_MOVILES.md`). Para publicar en Google Play o App Store se necesitan las cuentas de desarrollador del Municipio.
7. **Zonas.** Subir los polígonos de las parroquias o barrios oficiales (GeoJSON) en Zonas: los reportes se asignan solos.
8. **Cuentas y capacitación.** Crear una cuenta por persona: operadores para quienes atienden los problemas, visualizadores para quienes analizan y un administrador del área de tecnología. El manual de usuario trae una sección por rol.
9. **Reglas de uso.** Ajustar en `configuracion.json` lo que dependa del Municipio: categorías, días de la bandeja, distancia para agrupar reportes del mismo problema y política de conservación.
10. **Operación.** Vigilar `https://<dominio>/api/v1/salud?base=1` con el monitoreo del Municipio, revisar Sistema → Seguridad después de cada cambio y probar una restauración de respaldo cada cierto tiempo.

## 4. Cuánto aguanta

Medido con 100.000 reportes en la base (8 de diciembre de 2026, un servidor de 2 núcleos con un solo proceso):

| Operación | Tiempo |
|---|---|
| Recibir un reporte (validación, zona, agrupación y calidad) | 91 ms de mediana con 10 envíos a la vez, unos 100 por segundo |
| Lista de reportes, bandeja del operador, puntos del mapa | menos de 50 ms |
| Resumen de todo el año (sin caché) | 0,5 s; con el filtro de 30 días, 70 ms |
| Exportar los 100.000 reportes en CSV o ZIP | 4 y 7 s, sin cargar todo en memoria |
| Recalcular la calidad y la agrupación de todo | 26 s |

100.000 reportes ocupan unos 60 MB sin fotos. Cada foto pesa entre 60 y 120 KB, así que el espacio lo deciden las fotos: 100 GB alcanzan para cerca de un millón de fotos. Para una ciudad del tamaño de Loja, un servidor de 2 núcleos y 4 GB sobra; si un día no alcanza, se suben los procesos (`PROCESOS`) o se agrega otro servidor detrás del mismo Redis y la misma base.
