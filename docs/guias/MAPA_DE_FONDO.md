# Mapa de fondo: gratis, sin tarjeta y sin quedar en blanco

El fondo del mapa (formulario, «Mis reportes», mapa público y panel) sale de dos proveedores gratuitos que **no piden tarjeta**: CARTO y,
si falla, OpenStreetMap. La llave vive solo en el servidor: el navegador y las apps piden los mosaicos al servidor, y el servidor se
los pide al proveedor.

## Cómo se asegura que el mapa nunca deje de verse

Para cada pedazo del mapa (mosaico), el servidor prueba en este orden:

| # | Fuente | Llave | Para qué |
|---|---|---|---|
| 1 | **CARTO** | `CARTO_API_KEY` | El mapa principal, estilo Voyager |
| 2 | **OpenStreetMap** | ninguna | Respaldo (`MAPA_RESPALDO_OSM=1`, encendido por defecto) |
| 3 | Lo ya guardado | — | El último mosaico que el servidor tenía, de hasta una semana |
| 4 | Fondo liso | — | Si nada responde: un fondo del color del suelo con los puntos y las zonas encima. Nunca un error |

- Una fuente que falla **descansa 90 segundos** en vez de insistir en cada mosaico; mientras tanto se usa la siguiente.
- La página pregunta qué fuente se está usando. Si cambió, **vuelve a pedir el mapa entero** a la nueva (no queda mezclado) y
  actualiza el crédito de abajo. Cuando la principal vuelve, pasa lo mismo al revés.
- Los mosaicos de un respaldo se guardan en el navegador solo 10 minutos, y el fondo liso no se guarda: apenas vuelve CARTO,
  el mapa se renueva solo.
- En el celular, los mosaicos quedan guardados: el mini mapa aparece al instante aunque haya mala señal.
- **Sin conexión:** el mapa muestra los mosaicos que ya estaban guardados y un aviso «Sin conexión». La ubicación y los puntos
  funcionan igual; al volver la red, el mapa se redibuja solo.

## Los colores, de día y de noche

El mapa oscuro de CARTO escribe el nombre de las calles casi del mismo color que la calle y no se lee. Por eso el servidor usa un solo
mapa (Voyager) y le cambia los colores antes de enviarlo: de día, calles blancas sobre un suelo claro y sin comercios que compitan con
los reportes; de noche, suelo oscuro, calles más claras y nombres casi blancos.

Los mosaicos de CARTO son imágenes con una lista corta de colores (paleta). Se cambia esa lista y nada más, así que no se decodifica la
imagen ni hace falta una librería, y el mismo mosaico guardado sirve para los dos modos. Los colores están en `PALETAS`, en
`backend/mapa.py`. Al cambiarlos, sube `COLORES` en `frontend/js/geomapa.js` para que los navegadores pidan el mapa de nuevo.

En **Sistema → Servidor → Probar el mapa ahora** se ve qué fuente se usa y si cada una responde. **Sistema → Seguridad** sale en verde
con `CARTO_API_KEY` puesta.

## Paso a paso: llave de CARTO

1. Abre <https://carto.com/basemaps/apikey/>.
2. Llena el formulario con el correo del proyecto. No hace falta cuenta ni tarjeta. Marca **uso no comercial** mientras sea el
   proyecto académico; si el Municipio lo usa después, se cambia escribiendo a support-basemaps@carto.com.
3. La llave llega al correo en un minuto. Cupo: 5 millones de pedidos al mes no comerciales (1 millón comerciales).

## Ponerla en el servidor

- **Render:** servicio **mcs-loja** → **Environment** → agrega `CARTO_API_KEY` → **Save Changes** → **Manual Deploy → Deploy latest
  commit**.
- **En tu computador:** en el archivo `.env`, `CARTO_API_KEY=…`; vuelve a abrir `Iniciar Urbánica.cmd`.
- **Servidor del Municipio:** en `variables` (o `.env`) junto a `docker-compose.yml`, y `docker compose up -d`.

Comprueba en el panel: **Sistema → Servidor → Probar el mapa ahora** → «1. CARTO: Funciona» y «Se usa ahora: CARTO».

Las apps de Android e iOS no hay que volver a compilarlas: piden el mapa al mismo servidor.

## Si se usa comercialmente

El cupo gratuito de CARTO es menor para uso comercial. Si el Municipio lo pone en producción como servicio, hay que avisar a CARTO por
correo. Aunque el cupo se acabe, el mapa sigue con OpenStreetMap, lo guardado y el fondo liso.

## Cambiar el estilo del modo claro

En `configuracion.json` → `mapa.estilo_claro`: `"voyager"` (por defecto) o `"positron"` (gris, más apagado, deja resaltar más los
puntos).
