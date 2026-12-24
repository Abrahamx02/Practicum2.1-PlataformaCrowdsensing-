# Contrato de datos (versión 5, plataforma 6.0 · Urbánica)

El detalle campo por campo está en [DICCIONARIO_DE_DATOS.md](DICCIONARIO_DE_DATOS.md) y en el Documento de diseño (`docs/entregables/`).
Todo cambio lo aprueba el equipo completo y se registra con versión en el `CHANGELOG.md`.

**Campos que envía la app (JSON):** `id_cliente`, `participante_id`, `token_participante`, `categoria`, `descripcion`, `lat`, `lon`,
`precision_m`, `fecha_dispositivo`, `plataforma`, `navegador`, `consentimiento`, `consentimiento_version` (la vigente es `v6`), `ubicacion_ajustada`,
`velocidad_ms`, `duracion_s`, `ajuste_m`, `canal` (web, pwa, app),
`version_app` y `fotos_base64` (lista de 0 a 5 JPEG; `foto_base64` suelto se acepta por compatibilidad). `fecha_dispositivo` es el
momento en que la persona envía el reporte, con la hora de su celular. Los cinco campos de la versión 5.2 son opcionales para la
API (reportes viejos y CSV); la app siempre los envía. `gravedad` (1 a 3) se sigue aceptando para no romper reportes guardados
en celulares con la 5.2 o la 5.3, pero desde la 5.4 la app ya no la pide.

**Dos detalles a propósito.** La app deja escribir 280 letras en `descripcion` (se cambia en Ajustes) y el servidor acepta hasta 1000: así
no se pierde un reporte guardado sin internet antes de un cambio. Y `consentimiento_version` es la que la persona leyó, aunque ya no sea la
vigente; si el celular no la informa queda `v0`, y una versión que no existe se rechaza.

**Obligatorios para que un reporte sirva para investigar:** tipo de problema, ubicación con su precisión, fecha del celular y de
llegada, consentimiento con su versión y el seudónimo del participante. Descripción y fotos son opcionales (en «Otro», una
de las dos), porque pedirlas siempre baja la participación y la mayoría de problemas se entienden con el tipo y la foto del lugar.

**Campos que pone el servidor:** `id`, `recibido_en`, `ubicacion` (punto PostGIS), `zona_id` (zona que contiene el punto), `num_fotos`
y las fotos en la tabla `fotos` (`reporte_id`, `orden` 1 a 5). También `red` (huella de la conexión, se borra a los 30 días) y `red_dudosa`;
ninguno de los dos sale en las descargas.

**Campos que calcula el control de calidad:** `puntaje_calidad` (0 a 100), `estado_calidad` (aceptar, revisar, descartar),
`motivo_calidad`, `dimensiones_calidad` (seis valores de 0 a 1) y `revisado` (lo decidió una persona del equipo).

**Reportes del mismo problema:** `principal_id` (vacío en el reporte principal; en los demás, el id del principal) y, al exportar,
`confirmaciones` (personas distintas que confirmaron el problema). Un reporte se suma a un problema si es del mismo tipo, está a
menos de 25 m y el problema sigue abierto (últimos 30 días); los valores están en `configuracion.json` (`incidencias`).

**Campos del seguimiento municipal:** `estado_atencion` (nuevo, en_atencion, resuelto, no_procede), `prioridad` (baja, media, alta),
`atencion_actualizada_en` y el historial (`historial_atencion`).

**Al exportar:** el código del participante se reemplaza por un seudónimo `P-xxxxxxxx` (paquete de investigación) o por `P001, P002…`
(paquete publicable, que además lleva la ubicación en la cuadrícula del mapa público, el día sin hora y ningún texto libre).

**Regla de «Otro»:** si la categoría es `otro`, la descripción debe tener al menos 8 letras o debe haber al menos una foto.
