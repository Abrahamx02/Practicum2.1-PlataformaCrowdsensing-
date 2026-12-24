# Despliegue gratuito y base de datos de 32 GB

Requisito: base de **al menos 30 GB**, **gratis**, **siempre encendida** como Neon, **fácil de integrar**, sin pagar y sin dejar
ninguna computadora del equipo prendida.

## Comparación (consultada en diciembre de 2026)

| Opción | Espacio gratis | ¿Siempre encendida? | ¿PostGIS? | Costo | Integración |
|---|---|---|---|---|---|
| Neon (actual) | 0,5–1 GB por proyecto | Se duerme y despierta sola | Sí | Gratis | Ya está |
| Supabase | 500 MB | Se pausa tras 1 semana sin uso | Sí | Gratis | Cambiar `DATABASE_URL` |
| Aiven | 1 GB | Se apaga por inactividad | Sí | Gratis | Cambiar `DATABASE_URL` |
| Render Postgres | 1 GB | Vence a los 30 días | Sí | Gratis | — |
| **Azure Database for PostgreSQL (Azure for Students)** | **32 GB + 32 GB de respaldos** | **Sí (750 h/mes = todo el mes)** | **Sí** (se habilita) | **Gratis 12 meses, sin tarjeta** | **Cambiar `DATABASE_URL`** |
| Oracle Cloud Always Free (máquina virtual) | 200 GB de disco | Sí, para siempre | Sí (lo instalas tú) | Gratis (pide tarjeta para verificar) | Instalar PostgreSQL en la VM |

**Recomendación:** Azure Database for PostgreSQL *Flexible Server* con la suscripción **Azure for Students** (estudiantes con correo
de la UTPL, sin tarjeta). Es la única opción administrada que cumple los 30 GB sin pagar. Límite: los servicios gratis de Azure duran
12 meses; antes de que venzan se migra con `pg_dump` al plan B (Oracle Always Free, 200 GB para siempre) o a la cuenta institucional
de la UTPL. El código no cambia: solo la variable `DATABASE_URL`.

## Paso a paso: base en Azure (una vez, ~20 minutos)

1. Activar **Azure for Students** en <https://azure.microsoft.com/free/students> con el correo `@utpl.edu.ec` (no pide tarjeta).
2. En el portal de Azure: **Crear un recurso → Azure Database for PostgreSQL → Servidor flexible**.
   - Grupo de recursos y nombre del servidor: los que quieras, pero no los publiques. Región: **Canada Central** o **East US 2**. Lo importante es que quede cerca del servidor de Render (ver «Rapidez»).
   - Versión de PostgreSQL: **16**. Tipo de carga: **Desarrollo**.
   - **Proceso y almacenamiento → Configurar**: nivel **Flexible (Burstable)**, **B1ms**, almacenamiento **32 GiB**. Desactivar
     el crecimiento automático del almacenamiento (para no salir del plan gratis).
   - Autenticación: **solo PostgreSQL**. Usuario administrador: uno que no sea obvio. Contraseña: larga y al azar (guárdala en un gestor de contraseñas).
3. **Redes**: acceso público, pero solo para el servidor. En Render: el servicio → **Connect** → pestaña **Outbound**; ahí salen los rangos
   de IP desde los que se conecta (también en el plan gratis). En Azure se agrega **una regla por rango**, con su primera y su última IP
   (`216.24.60.0/24` va de `216.24.60.0` a `216.24.60.255`).
   - Dejar **sin marcar** «Permitir el acceso público desde cualquier servicio de Azure».
   - **No crear** la regla `0.0.0.0 – 255.255.255.255`. Si ya existe, agregar primero las de Render, comprobar que el panel abre y recién
     entonces borrarla.
   - Para entrar desde tu computador (pgAdmin, `psql`), agregar tu IP solo mientras la uses.
   - Esos rangos los comparten todos los servicios de Render de la misma región: reducen mucho la exposición, pero la contraseña sigue
     siendo larga y al azar. La conexión siempre va cifrada (`require_secure_transport = ON`, viene así).
4. Crear. Cuando termine: **Parámetros del servidor → `azure.extensions`** → marcar **POSTGIS** → Guardar.
5. **Una cuenta propia para la plataforma.** La administradora queda solo para mantenimiento. Conectado con ella:

   ```sql
   CREATE ROLE urbanica LOGIN PASSWORD 'una-larga-y-al-azar';
   GRANT urbanica TO CURRENT_USER;
   CREATE DATABASE mcs OWNER urbanica;
   \c mcs
   CREATE EXTENSION postgis;
   ```

   Así, si algún día se filtra la cadena de conexión, no sirve para tocar otras bases ni crear cuentas. En una base que ya funciona con la
   administradora no hace falta cambiarlo de inmediato; Sistema → Seguridad lo recuerda.
6. La cadena de conexión queda así (va en Render, nunca en GitHub):
   `postgresql://urbanica:<CONTRASEÑA>@<SERVIDOR>.postgres.database.azure.com:5432/mcs?sslmode=require`
7. En el portal: **Cost Management → Presupuestos** → crear un presupuesto de 1 USD con aviso por correo. Así cualquier cobro inesperado se ve enseguida.

La primera vez que el servidor arranque con esa cadena, crea todas las tablas solo (migraciones). Para pasar los datos de Neon:

```
pg_dump "CADENA_DE_NEON" --no-owner --no-acl -Fc -f respaldo.dump
pg_restore --no-owner --no-acl -d "CADENA_DE_AZURE" respaldo.dump
```

## Paso a paso: servidor en Render

1. <https://dashboard.render.com> → **New → Blueprint** → elegir este repositorio (usa `render.yaml`).
2. En **Environment** escribir: `DATABASE_URL` (la de Azure), `ADMIN_USUARIO` (por ejemplo `carlos`), `ADMIN_CLAVE_INICIAL`
   (12+ caracteres; al entrar la cambias), y `CARTO_API_KEY` (mapa de fondo, gratis y sin tarjeta): ver [MAPA_DE_FONDO.md](MAPA_DE_FONDO.md). `SECRETO_APP` lo genera Render solo.
3. Al terminar, abrir `https://NOMBRE.onrender.com/panel/`, entrar con la primera cuenta y cambiar la clave. Después se puede borrar
   `ADMIN_CLAVE_INICIAL` de Render. Si algún día se pierde la clave del administrador, ver [RECUPERAR_ADMIN.md](RECUPERAR_ADMIN.md).
4. En GitHub: **Settings → Secrets and variables → Actions → Variables → New**: `MCS_SERVIDOR` = `https://NOMBRE.onrender.com`.
   Así las apps de Android e iOS apuntan a ese servidor (ver [APPS_MOVILES.md](APPS_MOVILES.md)).

Render gratis se duerme a los 15 minutos sin visitas y tarda ~1 minuto en despertar: la app espera hasta 60 s y, si no hay respuesta,
guarda el reporte en el celular y lo reenvía después. La base de Azure **no** se duerme.

## Rapidez: que el servidor y la base estén cerca

Cada pedido de la app hace varias consultas a la base. Si el servidor está en Oregon y la base en Canada Central, cada consulta
cruza el continente (~65 ms ida y vuelta) y un envío de reporte suma cerca de un segundo solo en viajes. Con los dos cerca (~15 ms)
el mismo envío baja a un cuarto.

- **Render en Ohio** con la base en **Azure Canada Central** (o East US 2). `render.yaml` ya pide `region: ohio`.
- Render no deja cambiar la región de un servicio existente: se crea uno nuevo (**New → Blueprint**, mismas variables), se prueba,
  se borra el viejo y, si se quiere conservar la dirección, se le pone el mismo nombre al nuevo después de borrar el anterior.
  Si cambia la dirección, actualizar `MCS_SERVIDOR` en GitHub y `ORIGENES_APP` si se usa, y generar las apps de nuevo.
- La base no necesita más: B1ms alcanza de sobra para el piloto. `POOL_MAX=5` está bien para una sola instancia gratis.
- **Que no se duerma:** el flujo `.github/workflows/despierto.yml` pide `/api/v1/salud` cada 10 minutos de 6:00 a 23:00 (hora de
  Loja), así nadie espera el minuto de arranque. Son unas 530 horas al mes, dentro de las 750 gratis de Render (si es el único
  servicio gratis de la cuenta). Para apagarlo: variable de GitHub `MANTENER_DESPIERTO` = `no`.


## Dónde viven las contraseñas y secretos

| Qué | Dónde | Quién lo ve |
|---|---|---|
| Contraseñas del equipo | Tabla `usuarios`, solo su huella scrypt | Nadie (ni el administrador) |
| Contraseña de la base de Azure | Variable `DATABASE_URL` en Render + gestor de contraseñas del equipo | Quien administra Render/Azure |
| `SECRETO_APP` | Variable en Render (generada al azar) | Nadie necesita verla |
| Llave del mapa | Variable `CARTO_API_KEY` en Render | Solo el servidor |
| Llave de firma de Android (opcional) | Secretos de GitHub Actions | Solo GitHub Actions |
| Llave de cada celular | En el celular; el servidor guarda su huella | El participante |

Nada de esto va en el repositorio: el archivo `.env` está en `.gitignore`, y una prueba automática (`test_repositorio_limpio.py`)
más `gitleaks` en GitHub Actions fallan si alguien sube una clave.

## Prolongación de los datos (retención, archivo y respaldo)

- **Respaldos automáticos**: Azure guarda respaldos diarios (7 días, incluidos en los 32 GB de respaldo gratis) y permite restaurar a un momento.
- **Respaldo manual**: panel → **Datos → Descargar respaldo completo** (reportes, fotos, diccionario y manifiesto con huellas). Guardarlo en
  una unidad institucional, cifrada, al menos una vez por semana durante el piloto.
- **Archivo de datos antiguos**: panel → **Datos → Datos antiguos**. Primero se descarga un ZIP con todo lo anterior a una fecha (queda
  registrada su huella SHA-256); solo después se habilita el botón para borrar esos reportes de la base. Así la base nunca se llena y
  ningún dato se pierde sin archivo.
- **Auditoría y sesiones**: se limpian solas (auditoría a los 24 meses, sesiones vencidas a los 30 días; `configuracion.json → retencion`).
- **Fotos fuera de la base (opcional)**: `ALMACEN_FOTOS=s3` + `S3_*` manda las fotos nuevas a Cloudflare R2 o Backblaze B2 (10 GB gratis,
  privados). Las fotos viejas siguen leyéndose desde la base.

## Plan B permanente: Oracle Cloud Always Free (200 GB)

Si se acaban los 12 meses de Azure: crear una VM **Ampere A1** (Ubuntu, 2 OCPU, 12 GB, disco de 100 GB) y correr PostgreSQL + PostGIS:

```
sudo apt update && sudo apt install -y postgresql-16-postgis-3
sudo -u postgres psql -c "CREATE USER mcs WITH PASSWORD 'CLAVE_LARGA';" -c "CREATE DATABASE mcs OWNER mcs;"
sudo -u postgres psql -d mcs -c "CREATE EXTENSION postgis;"
# postgresql.conf: listen_addresses='*' y ssl=on · pg_hba.conf: hostssl mcs mcs 0.0.0.0/0 scram-sha-256
# Abrir el puerto 5432 en la "Security List" de Oracle y en el firewall de Ubuntu (ufw)
```

Luego `pg_dump`/`pg_restore` desde Azure y cambiar `DATABASE_URL` en Render. Oracle pide una tarjeta solo para verificar la identidad;
los recursos *Always Free* no cobran.
