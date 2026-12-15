# Google Maps como mapa principal (con respaldo que nunca falla)

El fondo del mapa (formulario, «Mis reportes», mapa público y panel) sale de **Google Maps** si el servidor tiene la variable
`GOOGLE_MAPS_API_KEY`. El navegador y las apps nunca ven la llave: piden los mosaicos al servidor y el servidor se los pide a Google.

## Cómo se asegura que el mapa nunca deje de verse

El servidor prueba, en este orden, mosaico por mosaico:

1. **Google Maps** (Map Tiles API), mientras no se pase del **tope del mes**.
2. **CARTO**, si hay `CARTO_API_KEY` (gratis).
3. **OpenStreetMap**.
4. El último mosaico que ya tenía guardado (hasta una semana).

- **Tope mensual propio.** El servidor cuenta los mosaicos de Google del mes y guarda la cuenta en la base de datos (tabla
  `uso_mapa`), así no se pierde aunque Render reinicie. Al llegar a **90.000** (Google regala 100.000 al mes), deja de pedirle a Google
  y usa CARTO hasta el mes siguiente. Se cambia con la variable `GOOGLE_MAPS_TOPE_MENSUAL`.
- **Si Google falla o responde «sin cuota»**, ese mosaico sale de CARTO al instante y Google descansa (90 s si fue una falla, una
  hora si fue por cuota o facturación).
- **El mapa no queda mezclado.** La página pregunta qué mapa se está usando; si el servidor pasó a CARTO, vuelve a pedir el mapa
  entero a CARTO y cambia el crédito de abajo. Cuando Google vuelve, pasa lo mismo al revés.
- **Reglas de Google:** sus mosaicos no se guardan en el servidor ni en el celular (solo el tiempo que Google indica), y abajo del
  mapa se muestra «Google Maps» con el texto de derechos que Google entrega para el área visible.

En **Sistema → Servidor → Probar el mapa ahora** se ve qué mapa se usa, cuántos mosaicos de Google van en el mes y si cada
proveedor responde. **Sistema → Seguridad** también lo resume.

## Paso a paso: crear la llave de Google

1. Entra a <https://console.cloud.google.com> con la cuenta de Google del proyecto.
2. Arriba, **Seleccionar proyecto → Proyecto nuevo**. Nombre: `urbanica-loja`. Crear.
3. Menú → **Facturación** → vincula una cuenta de facturación (pide tarjeta). Mientras no se pase del uso gratis, no se cobra.
4. Menú → **APIs y servicios → Biblioteca** → busca **Map Tiles API** → **Habilitar**. Es la única API que hace falta.
5. **APIs y servicios → Credenciales → Crear credenciales → Clave de API**. Copia la clave.
6. En esa clave, **Editar**:
   - **Restricciones de API → Restringir clave → Map Tiles API**. Guardar.
   - Restricción de aplicaciones: **Ninguna** (la usa el servidor, no un navegador). Si quieres más seguridad, elige
     **Direcciones IP** y pon las IP de salida que Render muestra en tu servicio (*Connect → Outbound*).
7. Freno de gasto, en dos capas:
   - **APIs y servicios → Map Tiles API → Cuotas**: baja el límite de solicitudes por día a **3.000**. Si se alcanza, Google
     responde «sin cuota» y el mapa pasa solo a CARTO.
   - **Facturación → Presupuestos y alertas → Crear presupuesto**: por ejemplo 1 USD, con aviso por correo al 50 % y al 100 %.

## Paso a paso: la llave de CARTO (respaldo)

1. Abre <https://carto.com/basemaps/apikey/>, llena el formulario (no hace falta cuenta) y marca el uso no comercial si sigue
   siendo el proyecto académico.
2. La llave llega al correo en un minuto.

## Ponerlas en Render

1. <https://dashboard.render.com> → servicio **mcs-loja** → **Environment**.
2. Agrega `GOOGLE_MAPS_API_KEY` con la llave de Google y `CARTO_API_KEY` con la de CARTO.
3. Opcional: `GOOGLE_MAPS_TOPE_MENSUAL` (por defecto `90000`).
4. **Save Changes**, y **Manual Deploy → Deploy latest commit**.
5. En el panel: **Sistema → Servidor → Probar el mapa ahora**. Debe decir «Google Maps (principal): Funciona» y «Se usa ahora:
   Google Maps».

Las apps de Android e iOS no necesitan compilarse de nuevo: piden el mapa al mismo servidor.

## Si algo no anda

| Lo que se ve | Qué pasa | Qué hacer |
|---|---|---|
| «Google rechazó la llave» | La API no está habilitada, falta facturación o la llave tiene restricción de sitio web | Revisa los pasos 3, 4 y 6 |
| «Se usa ahora: CARTO» a mitad de mes | Se llegó al tope, a la cuota diaria, o Google falló hace poco | Nada: el mapa sigue funcionando. Mira el uso del mes en el panel |
| El crédito dice «© OpenStreetMap» | No hay `CARTO_API_KEY` y Google no está disponible | Agrega la llave gratis de CARTO |
