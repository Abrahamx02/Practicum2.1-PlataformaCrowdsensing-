# Recuperar el acceso del administrador

Sirve cuando nadie puede entrar como administrador: se olvidó la clave y no estaba guardada, la cuenta quedó bloqueada o
desactivada, o se borró. **Solo puede hacerlo quien tiene acceso a la base de datos** (en el piloto, la base de Azure
`mcs-loja-pg` y su usuario administrador). Tener acceso a Render, al repositorio o al panel no alcanza.

Otro administrador activo puede resolverlo sin nada de esto: en **Cuentas** le da una clave temporal nueva.
Esta guía es para cuando no queda ninguno.

## Cómo funciona

1. En la base se escribe una solicitud con el usuario y una **clave temporal** (12 caracteres o más, sin el nombre de usuario).
2. En el siguiente intento de ingreso al panel (de cualquier persona) o al encender el servidor, la solicitud se aplica:
   - Si la cuenta existe, recibe la clave temporal y queda activa, desbloqueada, con rol de administrador y con sus
     sesiones anteriores cerradas.
   - Si no existe, se crea como administrador.
3. Al entrar, el panel obliga a elegir una clave nueva.
4. Apenas se aplica, la clave en texto **se borra de la base** (en la tabla solo queda la fecha y el resultado). Si nadie
   la usa en 24 horas, se borra igual y la solicitud vence.
5. Queda en la auditoría (acción `admin_recuperado`), en los registros del servidor y, durante 7 días, como aviso en
   **Sistema → Seguridad**. Si ves ese aviso y nadie del equipo lo hizo, alguien tiene acceso a la base: cambia su
   contraseña en Azure.

## Paso a paso con la base de Azure

### 1. Permitir tu conexión

1. Entra a <https://portal.azure.com> y abre el servidor **mcs-loja-pg** (Azure Database for PostgreSQL, servidor flexible).
2. En **Configuración → Redes** (*Settings → Networking*), pulsa **Agregar la dirección IP del cliente actual**
   (*Add current client IP address*) y **Guardar**.
3. Necesitas el usuario administrador de la base y su contraseña (los que se eligieron al crear el servidor). Si tampoco
   los tienes: en la página del servidor, **Restablecer contraseña** (*Reset password*).

### 2. Conectarte

Con cualquier cliente de PostgreSQL. Por ejemplo, con `psql` (viene con PostgreSQL; en Windows, desde *SQL Shell*):

```
psql "host=mcs-loja-pg.postgres.database.azure.com port=5432 dbname=mcs user=USUARIO_DE_LA_BASE sslmode=require"
```

También sirven pgAdmin o DBeaver: servidor `mcs-loja-pg.postgres.database.azure.com`, puerto `5432`, base `mcs`, SSL obligatorio.

### 3. Pedir la recuperación

Cambia el usuario (`emilio`) y la clave temporal por los tuyos:

```sql
INSERT INTO recuperaciones_admin (usuario, clave_temporal) VALUES ('emilio', 'Una-frase-temporal-2026');
```

### 4. Entrar

1. Abre `https://mcs-loja.onrender.com/panel/` y entra con ese usuario y la clave temporal. Si Render estaba dormido,
   espera a que cargue (hasta un minuto).
2. El panel te pide una clave nueva: elígela y guárdala en un gestor de contraseñas.

### 5. Comprobar y cerrar

```sql
SELECT usuario, creada_en, aplicada_en, resultado, clave_temporal IS NULL AS clave_borrada FROM recuperaciones_admin ORDER BY id DESC LIMIT 5;
```

Debe decir `restablecida` o `creada` y `clave_borrada = t`. Si dice `invalida: …`, el motivo está ahí (por ejemplo, una
clave corta): escribe otra solicitud. Al terminar, en **Redes** quita la regla con tu IP.

## En un servidor propio (Docker)

Igual, pero conectándote al contenedor de la base:

```
docker compose exec db psql -U mcs -d mcs
```

y el mismo `INSERT`.

## Si se borró la base completa

No hace falta esto: con la base vacía, el servidor crea la primera cuenta con `ADMIN_USUARIO` y `ADMIN_CLAVE_INICIAL` al encender.
