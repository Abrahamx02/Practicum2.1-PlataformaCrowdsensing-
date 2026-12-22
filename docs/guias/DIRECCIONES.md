# Direcciones de los reportes

Desde la versión 6.6 cada reporte guarda, además de sus coordenadas, dos datos para encontrarlo en la calle:

| Dato | De dónde sale | Ejemplo |
|---|---|---|
| **Dirección** | Automática: la calle y el barrio más cercanos según OpenStreetMap | Avenida Universitaria 10-25, barrio El Sagrario |
| **Referencia** | La escribe quien reporta, si quiere (hasta 140 caracteres) | frente a la escuela |

El operador ve los dos en la bandeja y en el detalle, junto con la parroquia. Desde el detalle puede ver la ruta en el
mismo mapa («Cómo llegar», ver `COMO_LLEGAR.md`), copiar las coordenadas o ver los demás reportes de la misma calle o parroquia. La búsqueda de la bandeja también
encuentra por calle o referencia, y las descargas (Excel, CSV y GeoJSON) traen ambas columnas.

## Cómo se obtiene la dirección

La consulta la hace el servidor a **Nominatim**, el buscador de OpenStreetMap. Es gratuito y no pide cuenta ni tarjeta, pero tiene
reglas que la plataforma respeta:

- como máximo una consulta por segundo, con un nombre de aplicación y un correo de contacto;
- cada respuesta se guarda (tabla `direcciones_cache`), por punto redondeado a unos 11 m: dos reportes del mismo lugar hacen una
  sola consulta;
- la consulta se hace después de guardar el reporte, así que nunca demora el envío;
- si Nominatim no responde, la plataforma deja de preguntar durante 5 minutos y el reporte queda sin dirección por ahora.

En el paso «¿Dónde está?» la app también muestra «Cerca de …» para que la persona confirme el punto antes de enviar.

## Configuración

| Variable | Para qué |
|---|---|
| `DIRECCIONES_CONTACTO` | Correo del equipo o de la unidad municipal. Nominatim lo pide; ponerlo en Render. |
| `DIRECCIONES=0` | Apaga la búsqueda (el operador verá solo parroquia y coordenadas). |
| `DIRECCIONES_URL` | Otro servidor con la misma API, por ejemplo un Nominatim propio del Municipio. |

Los reportes que no tienen dirección (los anteriores a la 6.6, o los que llegaron cuando Nominatim no respondía) se completan desde
**Panel → Datos → Direcciones de los reportes → Completar direcciones**. Va de uno en uno, unos 300 por tanda (cerca de 6 minutos).

## Si el Municipio adopta la plataforma

Con miles de reportes al día conviene un Nominatim propio (se instala con Docker y los datos de Ecuador de OpenStreetMap) o el
servicio de direcciones que ya use el Municipio. Basta con cambiar `DIRECCIONES_URL`; el resto no cambia. Si el catastro municipal
tiene nombres de calles más exactos que OpenStreetMap, se pueden cargar después en la misma columna.
