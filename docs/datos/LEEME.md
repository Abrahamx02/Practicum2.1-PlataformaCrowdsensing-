# Parroquias urbanas de Loja

`parroquias_urbanas_loja.geojson` trae las 6 parroquias urbanas del cantón Loja, que el sistema usa como zonas desde la versión 6.5.0 (migración `015_parroquias_urbanas`).

| Parroquia | Código DPA |
|---|---|
| El Sagrario | 110101 |
| San Sebastián | 110102 |
| Sucre | 110103 |
| El Valle | 110104 |
| Carigán | 110105 |
| Punzara | 110106 |

**De dónde sale.** De la división política administrativa del Ecuador publicada en el proyecto abierto geoecu (versión `datos-v0.1.0`, resolución baja), convertida a WGS84 con coordenadas de 5 decimales (unos 1 m). Cada parroquia trae `nombre`, `codigo_dpa`, `tipo` y `area_km2`. Se comprobó que no se superponen ni dejan huecos entre ellas.

**Qué tan exactos son los límites.** Son referenciales: sirven para filtrar e informar por parroquia, no para trámites. Como el polígono está simplificado, un reporte que cae justo en el borde se asigna a la parroquia más cercana a menos de 300 m.

**Cambiarlos por la capa oficial.** Si el GAD de Loja entrega sus límites (o barrios), el administrador los sube en **Panel → Zonas** y el sistema reasigna todos los reportes. Para cargar este archivo de nuevo en una base vacía no hace falta nada: la migración lo hace sola.
