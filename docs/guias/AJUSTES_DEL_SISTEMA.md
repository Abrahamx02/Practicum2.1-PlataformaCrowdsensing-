# Ajustes del sistema desde el panel

Desde la versión 6.4 el administrador mueve los umbrales de la plataforma en **Panel → Sistema → Ajustes**, sin tocar
`configuracion.json` ni reiniciar el servidor.

## Cómo funciona

- Los ajustes van en grupos plegables: avisos y contacto, tipos de problema, qué puede hacer cada rol, bandeja y problemas repetidos,
  prioridad automática, calidad de los datos, peso de cada dimensión, lo que pide la app al reportar, mapa público, cuentas y
  sesiones, límites contra abuso, y datos antiguos y espacio.
- Los ajustes de tiempo tienen una casilla para no poner límite: **Todos** en la bandeja, **Siempre** para sumar apoyos mientras el
  problema siga abierto, **Todo el tiempo** en la prioridad.
- Cada ajuste dice qué hace, su rango permitido y, si se cambió, cuál es su valor por defecto, con un enlace para volver a él.
- Los cambios se juntan en una barra abajo («3 cambios sin guardar») y se guardan todos a la vez. Si un valor está fuera de rango o
  no cuadra con otro (por ejemplo, el puntaje para revisión mayor que el de aceptar, o pesos que no suman 1), no se guarda nada y la
  pantalla dice qué corregir.
- Antes de guardar se muestra la lista de cambios, cada uno con su valor anterior y el nuevo.
- Cada cambio queda en la **auditoría** con el valor anterior y el nuevo.

## Qué pasa al guardar

- El cambio se aplica al momento en el servidor que lo recibió. Si hay más de un proceso, los demás lo toman en menos de 30 segundos.
- La app de los participantes recibe lo que le toca (precisión del GPS, fotos por reporte, mapa público, etc.) la próxima vez que
  pide la configuración.
- Los reportes que ya estaban no se recalculan solos. Para aplicar las nuevas reglas de calidad a todo: **Datos → Recalcular la
  calidad** (respeta las decisiones tomadas a mano).

## Qué puede hacer cada rol

En **Qué puede hacer cada rol** hay cinco interruptores. Tres son del visualizador y vienen encendidos con su trabajo: ajustar los
umbrales de calidad, descargar datos y ver las fotos. Otros dos dicen quién decide si un reporte dudoso se acepta o se descarta: el
visualizador (encendido) y el operador (apagado). El operador atiende problemas; no ve puntajes ni tiene que juzgar los datos.

Si el operador empieza a atender un reporte que estaba en revisión, el reporte queda aceptado: alguien del Municipio ya comprobó que el
problema existe. Apagar un interruptor quita el permiso en el servidor al momento, no solo el botón.

## Por qué no se puede romper nada desde aquí

- Solo aparecen ajustes con un rango seguro. No están las claves, las direcciones de la base ni los identificadores de los datos.
- Ningún ajuste borra ni cambia reportes. Los tipos de problema se apagan para reportar, pero los reportes que ya existen siguen igual, y
  uno guardado sin internet antes del cambio también entra. «Otro» no se puede apagar: siempre queda algo que elegir.
- Los límites de seguridad tienen un piso: la clave no puede exigir menos de 12 caracteres, la sesión no pasa de 24 horas y el mapa
  público nunca muestra ubicaciones con menos de 50 m de redondeo.
- Si en la base queda un valor inválido (editado a mano o de una versión anterior), el servidor lo ignora y usa el de fábrica.

## Dónde se guarda

En la tabla `ajustes_sistema` de la base de datos: una fila por ajuste cambiado. Si se borra una fila, ese ajuste vuelve al valor de
`configuracion.json`. Un cero en un ajuste de tiempo significa «sin límite».

Lo que no aparece en el panel (identificadores de las categorías, estados, textos del consentimiento) sigue en `configuracion.json`,
porque cambiarlo afecta a los datos ya guardados y a las apps instaladas.
