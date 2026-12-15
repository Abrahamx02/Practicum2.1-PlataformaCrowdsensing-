# Ajustes del sistema desde el panel

Desde la versión 6.4 el administrador mueve los umbrales de la plataforma en **Panel → Sistema → Ajustes**, sin tocar
`configuracion.json` ni reiniciar el servidor.

## Cómo funciona

- Arriba está la **etapa del proyecto** (piloto o despliegue). Cambiarla mueve de una vez los umbrales de zonas concurridas y de
  prioridad automática. Lo que se haya cambiado a mano se mantiene.
- Debajo, los ajustes van en grupos plegables: calidad de los datos, peso de cada dimensión, problemas repetidos y prioridad, lo que
  pide la app al reportar, mapa público, cuentas y sesiones, límites contra abuso, y datos antiguos y espacio.
- Cada ajuste dice qué hace, su rango permitido y, si se cambió, cuál es su valor por defecto, con un enlace para volver a él.
- Los cambios se juntan en una barra abajo («3 cambios sin guardar») y se guardan todos a la vez. Si un valor está fuera de rango o
  no cuadra con otro (por ejemplo, el puntaje para revisión mayor que el de aceptar, o pesos que no suman 1), no se guarda nada y la
  pantalla dice qué corregir.
- Cada cambio queda en la **auditoría** con el valor anterior y el nuevo.

## Qué pasa al guardar

- El cambio se aplica al momento en el servidor que lo recibió. Si hay más de un proceso, los demás lo toman en menos de 30 segundos.
- La app de los participantes recibe lo que le toca (precisión del GPS, fotos por reporte, mapa público, etc.) la próxima vez que
  pide la configuración.
- Los reportes que ya estaban no se recalculan solos. Para aplicar las nuevas reglas de calidad a todo: **Datos → Recalcular la
  calidad** (respeta las decisiones tomadas a mano).

## Dónde se guarda

En la tabla `ajustes_sistema` de la base de datos: una fila por ajuste cambiado. Si se borra una fila, ese ajuste vuelve al valor de
`configuracion.json`. El orden es: lo guardado en el panel, después la variable `ETAPA`, después el archivo.

Lo que no aparece en el panel (categorías, zona del estudio, estados, textos del consentimiento) sigue en `configuracion.json`,
porque cambiarlo afecta a los datos ya guardados y a las apps instaladas.
