# Contrato de datos (versión 4, plataforma 5.1)

El detalle campo por campo está en [diccionario_datos.md](diccionario_datos.md) y en el Documento de diseño (`docs/entregables/`).
Todo cambio lo aprueba el equipo completo y se registra con versión en el `CHANGELOG.md`.

**Campos que envía la app (JSON):** `id_cliente`, `participante_id`, `token_participante`, `categoria`, `descripcion`, `lat`, `lon`,
`precision_m`, `fecha_dispositivo`, `plataforma`, `navegador`, `consentimiento`, `consentimiento_version` (`v3`), `ubicacion_ajustada`,
`velocidad_ms` y `fotos_base64` (lista de 0 a 5 JPEG; `foto_base64` suelto se acepta por compatibilidad). `fecha_dispositivo` es el
momento en que la persona envía el reporte, con la hora de su celular.

**Campos que pone el servidor:** `id`, `recibido_en`, `ubicacion` (punto PostGIS), `zona_id` (zona que contiene el punto), `num_fotos`
y las fotos en la tabla `fotos` (`reporte_id`, `orden` 1 a 5).

**Campos que calcula el control de calidad:** `puntaje_calidad` (0 a 100), `estado_calidad` (aceptar, revisar, descartar),
`motivo_calidad`, `dimensiones_calidad` (seis valores de 0 a 1) y `revisado` (decisión manual del operador).

**Reportes del mismo problema:** `principal_id` (vacío en el reporte principal; en los demás, el id del principal) y, al exportar,
`confirmaciones` (personas distintas que confirmaron el problema). Un reporte se suma a un problema si es del mismo tipo, está a
menos de 25 m y el problema sigue abierto (últimos 30 días); los valores están en `configuracion.json` (`incidencias`).

**Campos del seguimiento municipal:** `estado_atencion` (nuevo, en_atencion, resuelto, no_procede), `prioridad` (baja, media, alta),
`atencion_actualizada_en` y el historial (`historial_atencion`).

**Al exportar:** el código del participante se reemplaza por un seudónimo `P-xxxxxxxx` (paquete de investigación) o por `P001, P002…`
(paquete publicable).

**Regla de «Otro»:** si la categoría es `otro`, la descripción debe tener al menos 8 letras o debe haber al menos una foto.
