# Mapa de fondo: gratis, sin tarjeta y sin quedar en blanco

El fondo del mapa (formulario, «Mis reportes», mapa público y panel) sale de proveedores gratuitos que **no piden tarjeta**.
Las llaves viven solo en el servidor: el navegador y las apps piden los mosaicos al servidor y el servidor se los pide al proveedor.

## Cómo se asegura que el mapa nunca deje de verse

Para cada pedazo del mapa (mosaico), el servidor prueba en este orden:

| # | Fuente | Llave | Para qué |
|---|---|---|---|
| 1 | **CARTO** | `CARTO_API_KEY` | El mapa principal. En claro, estilo Voyager (calles y nombres legibles, con color); en oscuro, Dark Matter |
| 2 | **Stadia Maps** | `STADIA_API_KEY` | Segundo mapa, de otra empresa y otros servidores, por si CARTO cae |
| 3 | **OpenStreetMap** | ninguna | Tercer respaldo (`MAPA_RESPALDO_OSM=1`, encendido por defecto) |
| 4 | Lo ya guardado | — | El último mosaico que el servidor tenía, de hasta una semana |
| 5 | Fondo liso | — | Si nada responde: un fondo color hormigón (o asfalto en oscuro) con los puntos y las zonas encima. Nunca un error |

- Una fuente que falla **descansa 90 segundos** en vez de insistir en cada mosaico; mientras tanto se usa la siguiente.
- La página pregunta qué fuente se está usando. Si cambió, **vuelve a pedir el mapa entero** a la nueva (no queda mezclado) y
  actualiza el crédito de abajo. Cuando la principal vuelve, pasa lo mismo al revés.
- Los mosaicos de un respaldo se guardan en el navegador solo 10 minutos, y el fondo liso no se guarda: apenas vuelve CARTO,
  el mapa se renueva solo.
- En el celular, los mosaicos quedan guardados: el mini mapa aparece al instante aunque haya mala señal.
- **Sin conexión:** el mapa muestra los mosaicos que ya estaban guardados y un aviso «Sin conexión». La ubicación y los puntos
  funcionan igual; al volver la red, el mapa se redibuja solo.
- El fondo se muestra atenuado (menos saturación) para que los comercios y farmacias de CARTO no compitan con los puntos de los
  reportes.

En **Sistema → Servidor → Probar el mapa ahora** se ve qué fuente se usa y si cada una responde. **Sistema → Seguridad** sale en verde
con `CARTO_API_KEY` puesta; la llave de Stadia es opcional.

## Paso a paso: llave de CARTO (principal)

1. Abre <https://carto.com/basemaps/apikey/>.
2. Llena el formulario con el correo del proyecto. No hace falta cuenta ni tarjeta. Marca **uso no comercial** mientras sea el
   proyecto académico; si el Municipio lo usa después, se cambia escribiendo a support-basemaps@carto.com.
3. La llave llega al correo en un minuto. Cupo: 5 millones de pedidos al mes no comerciales (1 millón comerciales).

## Paso a paso: llave de Stadia Maps (segundo mapa)

1. Abre <https://client.stadiamaps.com/signup/> y crea una cuenta con el correo del proyecto. No pide tarjeta.
2. En el panel de Stadia, **Manage Properties → crea una propiedad** (por ejemplo «Urbánica Loja»).
3. En esa propiedad, **Authentication → API Keys → Create API Key**. Copia la llave.
4. Cupo: 200.000 mosaicos al mes en el plan gratis (uso no comercial, incluido el académico). Si se pasa, Stadia responde con error,
   no cobra, y el mapa sigue con OpenStreetMap.

## Ponerlas en el servidor

- **Render:** servicio **mcs-loja** → **Environment** → agrega `CARTO_API_KEY` y `STADIA_API_KEY` → **Save Changes** →
  **Manual Deploy → Deploy latest commit**.
- **En tu computador:** en el archivo `.env`, `CARTO_API_KEY=…` y `STADIA_API_KEY=…`; vuelve a abrir `Iniciar Urbánica.cmd`.
- **Servidor del Municipio:** en `variables` (o `.env`) junto a `docker-compose.yml`, y `docker compose up -d`.

Comprueba en el panel: **Sistema → Servidor → Probar el mapa ahora** → «1. CARTO: Funciona», «2. Stadia Maps: Funciona» y
«Se usa ahora: CARTO».

Las apps de Android e iOS no hay que volver a compilarlas: piden el mapa al mismo servidor.

## Si se usa comercialmente

Los planes gratis de CARTO (con cupo comercial menor) y de Stadia (solo no comercial) cambian si el Municipio lo pone en producción
como servicio. En ese caso: avisar a CARTO por correo para el cupo comercial, y en Stadia pasar al plan Starter o dejar solo CARTO +
OpenStreetMap + lo guardado + fondo liso, que igual mantiene el mapa siempre visible.

## Cambiar el estilo del modo claro

En `configuracion.json` → `mapa.estilo_claro`: `"voyager"` (por defecto, con color) o `"positron"` (gris, más apagado, deja
resaltar más los puntos).
