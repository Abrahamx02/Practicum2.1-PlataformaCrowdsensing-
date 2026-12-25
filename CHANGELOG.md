# Historial de cambios

Formato: `MAYOR.MENOR.PARCHE`. Cada versión dice **qué cambia**, **qué debe hacer el equipo** y **qué se rompe**.

## 6.9.4-beta · 2026-12-24

Sale con el instalador corregido de Android, que en la 6.9.3 no llegó a publicarse.

- Si el servidor está dormido cuando la app busca una versión nueva, vuelve a intentarlo al minuto. Antes lo dejaba para la próxima vez.
- La prueba que abre la app en un celular simulado ya no confunde los avisos del simulador con un fallo de la app.

**Qué debe hacer el equipo:** en los celulares con una 6.9 instalada, desinstalarla e instalar el APK de esta versión.

**Qué se rompe:** nada.

## 6.9.3-beta · 2026-12-24

La app de Android vuelve a abrir.

- **Android:** la app instalada se cerraba al abrirla (6.9.0 a 6.9.2). Al compilar se borraba una pieza que usa el complemento de
  actualizaciones. La web y el panel no estaban afectados.
- **iPhone:** la app decía ser siempre la versión 1.0, así que nunca se habría actualizado sola. Ahora lleva su número real.
- **Cada versión se abre antes de publicarse** en un Android y un iPhone simulados: tiene que mostrar la bienvenida, bajar una versión
  nueva, estrenarla y quedarse en ella. Si algo falla, el instalador no sale en la página de la versión.
- La compilación de iPhone prueba con otra Mac cuando GitHub no tiene una libre.

**Qué debe hacer el equipo:** en los celulares con una 6.9 instalada, desinstalarla e instalar el APK de esta versión.

**Qué se rompe:** nada.

## 6.9.2-beta · 2026-12-24

El cielo de la entrada es el que hay en Loja.

- **Cielo blanco:** cuando está cubierto y no llueve, el cielo se ve blanco, la luz es pareja y poca, y el Villonaco se pierde en la neblina.
  Al caer la tarde se encienden los faroles sin pintar nada de naranja.
- **Los atardeceres de colores salen solo si el cielo está abierto.** Si no se sabe qué tiempo hace, la tarde cae en gris.
- Llueve en la pantalla solo si se esperan 0,5 mm o más en la hora; una llovizna anunciada se muestra como nublado.
- **El clima viene encendido.** El equipo leyó y aceptó los términos de MET Norway. Se apaga con `CLIMA=0`.
- Salen los autos y los aerogeneradores. Entran la neblina que se arrastra por los cerros, golondrinas que cruzan a lo lejos y las flores
  que suelta el arupo.
- La entrada pesa 1,3 MB menos.

**Qué debe hacer el equipo:** en Render, si existe la variable `CLIMA` con valor `0`, borrarla.

**Qué se rompe:** nada.

## 6.9.1-beta · 2026-12-24

La entrada del panel, corregida.

- **La escena se mueve también en los computadores con las animaciones de Windows apagadas**, que son muchos. Un botón en la esquina la detiene
  o la vuelve a mover, y se recuerda.
- «Completos», en Movimiento y efectos, ahora manda sobre lo que diga el sistema. En automático se sigue respetando y se explica por qué
  no hay animaciones. En el computador se elige en el botón de apariencia de arriba; antes solo estaba en el menú del celular.
- En los equipos que limitan la pantalla a 30 cuadros para ahorrar batería, la escena ya no se ve borrosa ni se apaga.
- Las contraseñas se ven con un ojo, igual en todas las pantallas: entrar, elegir una nueva y confirmar una descarga. Al cambiarla, cada
  campo lleva su nombre encima.
- «¿Olvidaste tu contraseña?» va centrado debajo de «Entrar» en todos los tamaños, y el aviso de clave incorrecta se lee en dos partes. En
  el computador la clave queda marcada para escribirla otra vez.

**Qué debe hacer el equipo:** nada más que desplegarla. Las apps 6.9.0 reciben el cambio solas.

**Qué se rompe:** nada.

## 6.9.0-beta · 2026-12-24

Quién va a cada lugar. El operador asigna los problemas a cuadrillas, ellas ven su recorrido en el celular y quien reportó dice si quedó
bien. Además, una entrada nueva para el panel y una app instalada que se pone al día sola.

**Bandeja del operador**

- La lista y el mapa van juntos: tocar un punto muestra su fila y al revés. En el celular la lista sube y baja con el dedo o con un botón.
- Cuatro grupos: Por atender, En camino, Por confirmar y Cerrados. Cada fila dice cuántos días lleva esperando y si ya venció.
- Cada tipo de problema tiene su plazo: un semáforo, 2 días; una vereda, 30. Se avisa antes de que venza y cuando llegan muchos avisos
  iguales de la misma parroquia.
- El detalle es una página con las fotos en grande, un botón principal según lo que toca hacer y la historia del caso. Casi todo se puede
  deshacer.

**Cuadrillas**

- Rol nuevo, **Cuadrilla**: ve solo los lugares que le asignaron, en orden de recorrido, y marca «Terminé» con la foto o «No se pudo» con
  el motivo. No ve la Bandeja ni nada de quien reportó.
- Sirve sin señal: guarda lo marcado y lo envía al volver el internet.
- El operador elige quién va y qué día, con una sugerencia según el área, la cercanía y la carga. También puede anotar a alguien sin
  cuenta e imprimir la hoja del día.
- Lo terminado pasa por «Por confirmar» antes de cerrarse. Si nadie da novedades, el caso vuelve solo a la Bandeja.

**Quien reporta**

- La app cambió de cara. Su foto encabeza el reporte de principio a fin, el número va en una placa y una vía amarilla dice hasta dónde
  va. Al elegir el problema queda solo ese, con «Cambiar», y debajo la foto y lo que quiera contar.
- «Mis reportes» es una fila de fotos con su avance. Al abrir uno, lo primero que se lee es cómo va: «Arreglado en 4 días».
- Ve si ya van al lugar y cuánto suele tardar ese tipo de problema.
- Cuando se marca como arreglado, a «¿Quedó bien?» puede responder «Sí» o «Sigue igual». Si varios dicen que sigue igual, el caso se abre otra vez.

**Visualizador**

- Puede pedir que unos pocos casos vayan primero, con el motivo. El operador los ve arriba, con el nombre de quien los pidió.

**Entrada del panel**

- La Puerta de la Ciudad, hecha para la plataforma, con el cielo que toca en Loja: el atardecer se calcula para cada fecha. Corre el río,
  se mueven las hojas y las nubes, y pasan autos por el puente. El reloj de la torre va en hora.
- Si se enciende el clima, se nubla y llueve cuando afuera pasa. Viene apagado: `docs/guias/CLIMA.md`.

**App instalada (Android y iPhone)**

- **Ya no hay que reinstalarla en cada versión.** Baja sola los archivos nuevos desde el servidor, comprueba su huella y los estrena la
  próxima vez que se abre. Nunca interrumpe un reporte y, si una versión no arranca, vuelve a la anterior.
- En Ayuda se ve la versión y hay un botón para buscar otra.

**Seguridad y privacidad** (revisión externa del 24 de diciembre)

- Una sola persona ya no puede hacerse pasar por muchos vecinos: de una misma conexión cuentan como mucho 3 para subir la prioridad, y si
  llegan más de 10 celulares nuevos en una hora sus reportes esperan revisión, fuera del mapa público. No se rechaza a nadie.
- En Render cada visitante se cuenta por separado: se lee su IP real y no la interna del proveedor.
- Las claves malas frenan la conexión que falla, no la cuenta: nadie puede dejar al equipo sin entrar.
- El respaldo completo y el archivo de datos antiguos piden la contraseña otra vez. Los documentos dicen con claridad que el administrador
  puede descargarlos.
- Aviso de privacidad **v6**: quién responde por los datos, cuánto tiempo se guardan, en qué países, qué se publica y qué derechos tiene la
  persona. Cada reporte anota el aviso que de verdad se leyó.
- El paquete para publicar ya no lleva el punto exacto, la hora ni lo que escribió la gente.
- La guía de Azure deja entrar a la base solo desde Render y con una cuenta sin permisos de administrador.

**En toda la plataforma**

- Efectos visuales en automático: completos en los equipos que pueden y sencillos en los modestos. Se puede fijar a mano.
- Todo lo que se toca responde al dedo, y los ajustes con número se cambian con «−» y «+».
- Arreglos: «Entrar» no respondía si el teclado se cerraba justo al tocarlo; textos que se cortaban en pantallas angostas; en el celular,
  la primera pantalla del panel sin internet salía sin estilos.

**Qué debe hacer el equipo**

- En Azure, cerrar el cortafuegos de la base: agregar los rangos de Render y borrar la regla `0.0.0.0 – 255.255.255.255`
  (`docs/guias/DESPLIEGUE_EN_LA_NUBE.md`, paso 3).
- En Ajustes, poner el contacto para temas de privacidad y, mientras no haya un acuerdo con el Municipio, un aviso que lo diga.
- Desplegar la 6.9.0. Las migraciones 018 y 019 se aplican solas. Si se había cambiado la meta de días, ese número queda como plazo de todos los tipos.
- Crear las cuentas de cuadrilla en **Cuentas**. Si no se van a usar, se apagan en **Sistema → Ajustes → Cuadrillas**.
- Instalar la app 6.9.0 una última vez. Antes conviene poner la llave de firma fija en GitHub (`docs/guias/APPS_MOVILES.md`).
- En un servidor propio, definir `URL_PUBLICA` para que la app se actualice. En Render no hace falta.

**Qué se rompe:** nada en la API de la app; a todos se les pide aceptar el aviso otra vez. `GET /respaldo.zip` pasa a `POST` con la clave.
En los ajustes, `metas.dias_para_resolver` se reemplaza por `plazos.<tipo>`.

## 6.8.0-beta · 2026-12-24

Un mapa que se maneja como cualquier mapa, «Cómo llegar» con guía en el camino y un panel cómodo en el celular. Recoge las notas del
equipo sobre la 6.7.0.

**Mapa**

- Se mueve con un dedo, se acerca con dos, con doble toque o con la rueda, y todos se abren a pantalla completa. Al soltar sigue un
  poco, como en las listas del celular.
- De noche se leen los nombres de las calles. El servidor cambia los colores del mapa de CARTO antes de enviarlo; antes las letras
  tenían casi el color de la calle.
- Solo usa CARTO y, si falla, OpenStreetMap. Se retira Stadia Maps.
- Tocar un punto abre una tarjeta con la dirección, el estado y «Cómo llegar». Si varios problemas caen en el mismo lugar, se pasa de
  uno a otro en la misma tarjeta: antes alguno quedaba debajo y no se podía abrir.
- «Dónde está», al reportar, muestra las calles de alrededor y deja mover el punto hasta 150 m.

**Cómo llegar**

- Compara el tiempo en carro y a pie, dice la hora de llegada y, al tocar «Empezar», sigue a la persona con la próxima indicación en
  grande y en voz alta.
- **Ya no hay reportes a los que no se pueda llegar.** Con la ubicación apagada, con un computador que cree estar en otra ciudad o
  con el servicio de rutas caído, siempre queda una opción: elegir la salida en el mapa o seguir la línea recta. Antes salía un error.

**Quién hace qué**

- El operador atiende problemas: ya no ve puntajes ni decide sobre la calidad de los datos. Si empieza a atender un reporte dudoso,
  queda aceptado.
- El visualizador decide los reportes dudosos en una cola nueva, «Esperan tu revisión», dentro de Calidad.
- Las dos cosas se cambian en **Sistema → Ajustes → Qué puede hacer cada rol**.

**Resumen y Calidad**

- Gráficos nuevos para decidir: qué se reporta y cómo va, hace cuánto esperan los abiertos, avance por parroquia, lo que llega frente
  a lo que se resuelve, días y horas con más reportes y un mapa por parroquias. Cada uno se puede ver como tabla, y tocar un tipo o
  una parroquia filtra todo el panel.
- «Tiempo hasta resolver» dice lo mismo en el Resumen y en el Informe: antes el Resumen contaba también los apoyos.

**App instalada (Android y iPhone)**

- Gestos pensados para manos lentas o temblorosas: deslizar hacia abajo actualiza, a los lados cambia de pestaña o vuelve un paso, y
  las ventanas se cierran bajándolas. La pantalla acompaña al dedo, se cancelan regresándolo, ninguno envía ni borra nada y se pueden
  apagar en Ayuda. Todos tienen su botón.
- En el navegador no hay gestos, ni al reportar ni en el panel: todo va con botones a la vista.
- Tamaño de letra grande, en Ayuda.
- Tocar dos veces «Continuar» ya no se salta el paso del lugar.

**Interfaz**

- El nombre «Urbánica» reemplaza al cuadro del logo en la barra.
- La barra de abajo ya no desaparece después de elegir en una lista.
- El mensaje para recuperar la contraseña ya no se monta sobre el botón de entrar.
- En el celular, Descargar y los filtros se abren desde abajo, a lo ancho, y «Actualizar» está siempre a la vista.
- Cada pantalla empieza por lo que más se usa: las cuentas antes que el formulario para crearlas, la apariencia al inicio de Ayuda,
  los ajustes al inicio de Sistema.
- Los avisos se ven también encima de una ventana abierta.
- El informe se imprime o se guarda en PDF siempre en claro y ocupa la mitad de hojas: con el modo oscuro salía negro sobre negro.
- «Prioridad alta» solo se marca en los problemas que siguen abiertos.
- Sin desbordes a lo ancho desde 320 px.
- Se retira la página `/admin/`, que solo redirigía al panel.

- **Qué debe hacer el equipo:** desplegar en Render y borrar allí la variable `STADIA_API_KEY`, que ya no se usa. Instalar el APK nuevo
  para tener los gestos. Si el operador debe seguir decidiendo sobre la calidad, encenderlo en Ajustes.
- **Qué se rompe:** nada en los datos ni en la API. La llamada de la ruta ahora responde la línea recta, con `lejos: true`, cuando la
  salida queda fuera de Loja; antes respondía con un error 422.

## 6.7.0-beta · 2026-12-22

La plataforma pasa a ser la del Municipio: atiende toda la ciudad, la ruta se ve adentro y el administrador puede ajustar más
cosas sin poder romperlas. Recoge las pruebas del equipo sobre la 6.6.1.

**Lo más importante**

- **El área atendida son las 6 parroquias, no el rectángulo del piloto.** Hasta la 6.6.1 los reportes de Carigán, buena parte de
  Sucre y todo lo que quedaba lejos del campus se descartaban como «fuera de la zona». Ahora vale estar en una parroquia (o a menos
  de 300 m). Al desplegar, los que se habían descartado por eso se vuelven a evaluar solos; los que decidió una persona no cambian.
- **«Cómo llegar» dentro de Urbánica.** La ruta se calcula desde la ubicación de quien va y se dibuja en el mapa del panel, en vehículo
  o a pie, con el tiempo, la distancia y las indicaciones. Se actualiza al moverse y, si alguien se sale del camino, se vuelve a
  calcular. También se puede tocar el mapa para elegir desde dónde salir. Ya no abre Google Maps. Guía: `docs/guias/COMO_LLEGAR.md`.
- **La flecha «atrás» funciona** en la app, en el panel y en la app de Android: vuelve a la pantalla anterior o cierra la ventana
  abierta, sin perder lo escrito. Después de cerrar sesión no muestra nada del panel.
- **El tipo de problema vuelve a las tarjetas** de dos columnas con su color.

**Ajustes del administrador**

- Desaparece la etapa «pocas personas / toda la ciudad»: queda un solo juego de umbrales, el de la ciudad.
- Los ajustes de tiempo aceptan **Siempre**, **Todos** o **Todo el tiempo**.
- Nuevos: aviso para la ciudadanía, teléfono de emergencias y contacto, metas de atención, encender o apagar cada tipo de problema y
  decir qué área lo atiende, qué hacer con los reportes fuera de las parroquias, exigir una nota al cerrar, largo mínimo de las claves
  y **qué puede hacer cada rol**, con un interruptor para que el visualizador ajuste o no los umbrales de calidad.
- Antes de guardar se ve cada cambio con su valor anterior y el nuevo. Los valores fuera de rango o que chocan entre sí no se
  guardan, y uno inválido puesto a mano en la base se ignora: el servidor siempre enciende con una configuración válida.

**App ciudadana**

- Si la misma persona vuelve a reportar lo suyo, se le dice «Ya reportaste esto» y se la lleva a su reporte; si lo envía igual, sale
  como «Repetido» y no como «No se pudo usar».
- Un punto fuera de las parroquias se avisa antes de enviar, con la opción de mover el pin, y el mensaje final lo repite.
- Al apoyar un reporte, el mensaje dice a cuál se sumó y cuántas personas lo apoyan.
- «Mis reportes» se pone al día sola cuando se envía lo que estaba en espera.
- Un solo nombre por estado en todas partes: Recibido, En atención, Resuelto y No procede.
- «Cómo encontrarlo» ya no queda debajo del botón, el permiso de ubicación se explica según el sistema y en computador las
  pestañas van arriba.

**Panel**

- Bandeja: los datos descartados no aparecen salvo que se pidan; los envíos repetidos se separan de los apoyos; un reporte repetido
  lleva al principal en lugar de ofrecer controles; se recuerda dejar foto o nota al marcar «Resuelto».
- Resumen: las metas del piloto se cambian por cómo va la atención (resueltos, a tiempo y atrasados).
- CSV con verdadero/falso, columna con la hora de Loja y una opción para Excel en español.
- En el celular, los botones de arriba van en un menú con sus nombres. Horas en formato de 24 h, coma decimal y plurales correctos.

**Correcciones que no se veían**

- El servidor rechazaba las descripciones de más de 280 caracteres aunque el ajuste permitiera más, y bajar ese ajuste hacía perder
  reportes guardados sin internet.
- La app instalada no recibía la calle aproximada («Cerca de …»).
- Borrar una zona con reportes pide confirmarlo y no descarta lo ya aceptado.

- **Qué debe hacer el equipo:** desplegar en Render (la migración `017_despliegue_municipal` corre sola) y revisar **Sistema →
  Ajustes**. Instalar la APK nueva para que funcione el botón «atrás» de Android. La variable `ETAPA`, si existe, ya no hace nada y
  se puede borrar.
- **Qué se rompe:** el CSV trae una columna más (`fecha_loja`) y «verdadero/falso» en lugar de «True/False»; el importador acepta los
  dos. `GET /configuracion` ya no trae `etapa`.

## 6.6.1-beta · 2026-12-17

- **Umbrales de calidad a la vista y ajustables por el equipo de datos.** En **Calidad**, justo debajo del resumen, «Cómo se decide»
  muestra una escala de 0 a 100 con las tres franjas (descartar, revisar, aceptar). Con **Ajustar umbrales** el visualizador mueve
  los dos puntajes y, en un apartado avanzado, cuánto vale cada pregunta; antes de guardar ve cuántos de los reportes recientes
  quedarían aceptados, por revisar o descartados. **Guardar y aplicar** vuelve a evaluar todos los reportes (las decisiones tomadas a
  mano no cambian) y queda en la auditoría. También se puede volver a los valores originales.
- Antes era un simulador escondido al final de la página, que no guardaba nada, dejaba poner «revisar» por encima de «aceptar» y
  pedía que los pesos sumaran exactamente 1. Ahora los umbrales no se pueden cruzar y los pesos se reparten solos para sumar 100 %.
- El administrador los sigue pudiendo cambiar en **Sistema → Ajustes**; el visualizador recibe el permiso nuevo `ajustar_calidad`.

## 6.6.0-beta · 2026-12-17

Lista para que el Municipio la use: cada problema con su dirección, una bandeja de trabajo y descargas en Excel.
Recoge las observaciones de la presentación del segundo avance.

- **Dirección de cada reporte.** El servidor busca la calle y el barrio en OpenStreetMap (Nominatim, gratis) después de guardar el
  reporte, sin demorar el envío, y guarda cada respuesta para no repetir consultas. Quien reporta puede escribir una referencia
  («frente a la escuela») y ve «Cerca de …» antes de enviar. Los reportes anteriores se completan desde **Datos → Direcciones**.
  Detalle en `docs/guias/DIRECCIONES.md`.
- **Bandeja del operador como colas de trabajo:** Todos, Por atender, En atención, Resueltos y No procede, cada una con su número;
  los abiertos con prioridad alta se filtran con un toque. Cada fila dice dónde está el problema en palabras.
- **Detalle de un reporte ordenado para salir a atenderlo:** primero el lugar (dirección, referencia, parroquia), con «Cómo llegar»,
  «Ver en el mapa», copiar coordenadas y enlaces a los demás reportes de la misma calle o parroquia. La calidad del dato y los
  datos técnicos quedan plegados.
- **Un solo botón «Descargar»** en la bandeja, el informe y Exportar, con los formatos adentro: Excel (nuevo), CSV, GeoJSON para
  mapas y el informe en PDF. El Excel y el CSV del informe traen nombres en vez de códigos y la hora de Loja.
- **Mapa del panel con color:** el fondo ya no se ve en gris y cada punto lleva dibujado el tipo de problema sobre el color de su
  estado («Nuevo» en amarillo). La prioridad alta es un anillo fino.
- **Foto en Android:** «Tomar foto» no abría la cámara en Android 11 o superior porque la app no declaraba que usa la cámara del
  sistema. Además, la app ya no permite copias de seguridad en la nube (la plantilla de Capacitor las dejaba encendidas).
- **Diseño:** el tipo de problema se elige de una lista; el panel tiene una cabecera oscura con la navegación en una franja
  horizontal; los filtros dicen «Parroquia».
- **Textos para uso municipal:** el aviso de privacidad explica que los reportes los atiende el personal del Municipio (versión v5:
  cada persona lo acepta de nuevo una vez). «Retirarse del estudio» pasa a «Borrar mis reportes y retirarme».
- Qué debe hacer el equipo: desplegar (la migración `016_direcciones` corre sola), poner `DIRECCIONES_CONTACTO` con un correo del
  equipo en Render y, una vez desplegado, tocar **Completar direcciones** en Datos.

## 6.5.0-beta · 2026-12-16

Zonas por parroquia, estado a la vista y un diseño más sobrio.

- **Zonas = parroquias urbanas de Loja.** Las 6 parroquias (El Sagrario, San Sebastián, Sucre, El Valle, Carigán y Punzara)
  reemplazan a los 9 sectores de cuadrícula. Un reporte que cae en el borde, por la simplificación del polígono, va a la parroquia
  más cercana a menos de 300 m. El GeoJSON queda en `docs/datos/parroquias_urbanas_loja.geojson` (límites referenciales de la DPA;
  si el Municipio entrega su capa oficial, se sube en **Zonas** y todo se reasigna). La migración `015_parroquias_urbanas` solo
  cambia las zonas si siguen siendo los 9 sectores de fábrica.
- **Estado a la vista para el operador.** Cada fila de la bandeja muestra el estado con color y texto («Nuevo» en amarillo,
  «Resuelto» en verde…), el número de reporte como placa, la descripción y la zona, sin abrir el detalle.
- **Mapa sin conexión.** Se ven los mosaicos ya guardados y un aviso «Sin conexión»; la ubicación y los puntos siguen funcionando y
  al volver la red el mapa se redibuja solo.
- **Fondo del mapa atenuado.** Las farmacias y comercios de CARTO ya no compiten con los puntos de los reportes.
- **Sistema → Seguridad:** el mapa de fondo sale en verde cuando `CARTO_API_KEY` está puesta (Stadia es opcional) y el aviso de
  fotos con datos personales pasa a informativo, porque las fotos ya se limpian al llegar.
- **Diseño más sobrio en la app y el panel:** listas como una sola superficie con separadores, sin íconos en recuadros de color,
  sin animaciones de rebote, radios de esquina coherentes, amarillo solo para la acción principal, lo nuevo y la pestaña activa,
  indicadores del panel en una sola franja y textos más cortos. El separador «·» se cambia por comas.
- Arreglo: los avisos de **Sistema → Seguridad** salían como tarjetas angostas en amarillo (heredaban el estilo de las
  notificaciones).
- Qué debe hacer el equipo: desplegar (la migración corre sola) y, si aún no está, poner `CARTO_API_KEY` en Render.
- Qué se rompe: los filtros e informes guardados con nombres de sector («Sector Centro»…) pasan a nombres de parroquia.

## 6.4.0-beta · 2026-12-14

Ajustes desde el panel, más rapidez y pantallas pulidas.

- **Panel → Sistema → Ajustes.** El administrador cambia la etapa (piloto o despliegue) y 50 umbrales y opciones: calidad y pesos,
  repetidos y prioridad, lo que pide la app al reportar, mapa público, sesiones, límites contra abuso, retención y avisos de espacio.
  Grupos plegables, rango y valor por defecto en cada uno, una sola barra para guardar o descartar, «volver al valor por defecto»
  por ajuste o todos juntos. Se valida en el servidor (rangos y reglas entre ajustes), se aplica sin reiniciar y queda en la
  auditoría. Guía: `docs/guias/AJUSTES_DEL_SISTEMA.md`. Migración `014_ajustes_sistema`.
- **Más rápido al enviar.** Guardar un reporte hace unos 10 viajes a la base en lugar de 18 (participante y reporte en una sola
  sentencia, el contexto de calidad en una consulta, la conexión ya no se prueba en cada pedido). Con la base en otra región cada
  viaje cuenta: `render.yaml` pide ahora Render en **Ohio**, junto a Azure Canada Central (ver «Rapidez» en la guía de despliegue).
- **Servidor despierto** de 6:00 a 23:00 con un flujo de GitHub que lo visita cada 10 minutos (se apaga con
  `MANTENER_DESPIERTO = no`).
- **La app se siente más ágil:** cambiar de pestaña o de paso es inmediato (sin desplazamiento animado ni tarjetas que entran una a
  una) y, si el permiso de ubicación ya está dado, el GPS empieza a afinar desde que se abre la app.
- **Pantallas:** la pestaña «Ciudad» aparece desde el primer instante; en los mapas los botones de zoom ya no tapan la leyenda (la
  leyenda pasa a dos líneas si no cabe, sin cortarse); en oscuro, el mapa de respaldo de OpenStreetMap se oscurece; se quita el
  botón flotante «Ver más», que tapaba mapas y textos; los saltos a «Tu privacidad» y a la encuesta llegan justo bajo la cabecera y
  marcan la tarjeta; el paso «Dónde» entra mejor en celulares bajos; en el panel a 360 px la barra deja solo el logo y las filas de
  zonas no se salen; el separador «·» ya no queda pegado al texto.
- Qué debe hacer el equipo: desplegar (la migración corre sola). Opcional y recomendado: mover el servicio de Render a Ohio.
- Qué se rompe: nada.

## 6.3.2-beta · 2026-12-14

Arreglos de la app instalada (APK) frente a un servidor que se duerme.

- **La pestaña «Ciudad» no aparecía en el APK.** La app esperaba la configuración solo 8 s; Render gratis tarda hasta un minuto en
  despertar y la app se quedaba con la configuración de fábrica, que no traía el mapa público, sin volver a intentarlo. Ahora la
  configuración de fábrica lo trae, la app abre al instante con lo guardado y la del servidor se aplica cuando llega.
- **Servidor dormido:** si una consulta no responde, la app avisa «Conectando con el servidor…», le da hasta 75 s para despertar
  (una sola espera para todas las consultas) y reintenta sola. Vale para «Mis reportes», «Ciudad» y la configuración. Los envíos
  no se repiten: tienen su propia cola. Sin internet, falla al instante como antes.
- En las apps ya no se intenta recuperar el código con la cookie de la página web (entre dominios distintos no puede funcionar).
- Firma fija de Android: la guía de apps explica cómo poner la llave en GitHub para que cada versión se instale encima de la
  anterior sin perder «Mis reportes».
- Qué se rompe: nada.

## 6.3.1-beta · 2026-12-14

Mapa de fondo gratis, sin tarjeta y con dos proveedores.

- **CARTO es el mapa principal.** Su llave es gratuita, sin cuenta ni tarjeta. En claro pasa al estilo **Voyager** (calles y nombres
  más legibles, con color); en oscuro sigue Dark Matter (`mapa.estilo_claro = "positron"` vuelve al claro apagado).
- **Segundo mapa: Stadia Maps** (`STADIA_API_KEY`, gratis y sin tarjeta), de otra empresa y otros servidores, por si CARTO cae.
- **El mapa nunca queda en blanco:** CARTO → Stadia Maps → OpenStreetMap → lo último guardado → un fondo liso con los puntos encima.
  El servidor ya no responde error por falta de mapa. Si cambia de fuente, la página vuelve a pedir el mapa entero y ajusta el crédito.
- **Se quita Google Maps** (la 6.3.0 lo traía como opción): exige tarjeta en Google Cloud. Se quita también su migración `014`, que
  no llegó a publicarse en Render.
- Guía nueva: `docs/guias/MAPA_DE_FONDO.md`, con el paso a paso de las dos llaves.
- Qué debe hacer el equipo: pedir las dos llaves gratis y ponerlas en Render (`CARTO_API_KEY`, `STADIA_API_KEY`). Sin ellas, el mapa
  sigue funcionando con OpenStreetMap.
- Qué se rompe: nada.

## 6.3.0-beta · 2026-12-14

Google Maps como mapa principal, con un respaldo que no deja el mapa en blanco.

- **Mapa de Google** (Map Tiles API) en el formulario, «Mis reportes», el mapa público y el panel, si el servidor tiene
  `GOOGLE_MAPS_API_KEY`. En claro se ve con colores apagados y sin íconos de comercios; en oscuro, con estilo de noche. Así
  los puntos resaltan. La llave vive solo en el servidor.
- **Nunca queda en blanco:** Google → CARTO → OpenStreetMap → último mosaico guardado. El servidor lleva su propio **tope mensual**
  de mosaicos de Google (90.000 por defecto, por debajo de los 100.000 gratis) en la tabla nueva `uso_mapa`, para que no se pierda
  si Render reinicia. Al llegar al tope, o si Google falla o responde sin cuota, pasa solo a CARTO. La página se entera y vuelve a
  pedir el mapa entero al respaldo, para que no quede mezclado.
- **Reglas de Google:** sus mosaicos no se guardan en el servidor ni en el celular, y abajo del mapa se muestra «Google Maps» con
  el texto de derechos del área visible (`GET /api/v1/mapa/atribucion`).
- Panel: Sistema → Servidor muestra qué mapa se usa y cuántos mosaicos de Google van en el mes.
- Guía nueva: `docs/guias/MAPA_DE_FONDO.md` (crear la llave, frenos de gasto en Google Cloud, llave gratis de CARTO, Render).
- Qué debe hacer el equipo: crear las llaves y ponerlas en Render (`GOOGLE_MAPS_API_KEY`, `CARTO_API_KEY`). Sin ellas, todo
  sigue como antes. La migración `014_uso_del_mapa.sql` se aplica sola.
- Qué se rompe: nada.

## 6.2.0-beta · 2026-12-14

Arreglos para las pruebas del piloto, colores accesibles y recuperación del administrador.

- **«Buscar de nuevo» ya no parece trabado.** El punto anterior se queda en el mapa mientras se busca, el botón sigue a la vista
  con un contador («Buscando señal… N s») y, si no llega una señal mejor, se conserva el punto anterior con un aviso. Al buscar de
  nuevo se pide una lectura fresca del GPS (antes podía repetir la misma lectura mala de hace 10 s).
- **Colores de los gráficos y mapas revisados** con `scripts/revisar_contraste.mjs` (corre también en `npm test`): todo el texto
  cumple WCAG AA en claro y oscuro; los seis tipos de problema y los estados se distinguen entre sí con visión normal y con los tres
  tipos de daltonismo. En el mapa, cada tipo tiene además su forma de señal (triángulo, círculo, cuadrado, rombo, pentágono,
  octágono). El mapa de calor pasa a una escala de un solo tono (más intenso = más reportes) con su leyenda «Pocos / Muchos».
  Estados coherentes en todo el sistema: aceptar y resuelto en verde azulado, revisar en naranja, descartar en carmín,
  en atención en azul, nuevo en asfalto y «no procede» en gris.
- **Íconos nuevos de los tipos de problema**: trazo en el color del texto y la parte dañada en amarillo de señal (el bache, el foco,
  la basura que desborda, la fuga, la vereda rota, la luz del semáforo). Se leen a 24 px en claro y oscuro.
- **Saltos dentro de la página** (por ejemplo, Ayuda → Tu privacidad): la cabecera fija ya no tapa el inicio de la sección. Se mide
  su altura real, con la zona segura del celular, en todos los navegadores.
- **Recuperar el administrador desde la base de datos** (guía `docs/guias/RECUPERAR_ADMIN.md`): solo quien tiene acceso a la base
  puede pedirlo, con un `INSERT` en la tabla nueva `recuperaciones_admin`. Se aplica al siguiente ingreso, sin reiniciar; la clave
  queda temporal, la cuenta se desbloquea y la clave en texto se borra de la base. Queda en la auditoría y como aviso en Seguridad.
- **Seguridad:** la app instalada (Android e iOS) no podía abrir la foto de la solución por CORS; corregido y con prueba. El mapa
  público vuelve a guardarse 60 s en el navegador (no tiene datos personales). pip-audit, bandit y npm audit sin hallazgos.
- Guía de apps móviles al día: nombres de los archivos, `ORIGENES_APP` y el paso a paso para instalar el APK desde Windows.
- Qué debe hacer el equipo: nada; la migración `013_recuperar_admin.sql` se aplica sola al iniciar.
- Qué se rompe: nada.

## 6.1.0-beta · 2026-12-10

Identidad visual propia y seguimiento completo de cada problema.

- **Nueva identidad visual**, tomada de la señalética vial de la ciudad: amarillo de señal, asfalto y hormigón, sin
  degradados. La letra es Overpass (licencia OFL), heredera de las letras de las señales de tránsito, alojada en el
  propio servidor: no se pide nada a terceros. Logo, íconos de Android e iOS y pantallas de inicio regenerados.
  Las etiquetas pasan de mayúsculas a texto normal.
- **Resuelto con foto**: al marcar un problema como «Resuelto», el operador puede adjuntar una foto del arreglo. Cada
  persona que lo reportó la ve en «Mis reportes», dentro de la línea de tiempo: Recibido, En proceso, Resuelto.
  Rutas nuevas: `GET /incidencias/{id}/foto-solucion` (equipo) y `GET /mis-reportes/{id}/foto-solucion` (solo quien
  lo reportó, con la llave de su celular). La foto se revisa y se limpia de metadatos igual que las de los reportes.
- **Apoyar en vez de repetir**: si el problema ya está reportado cerca, la app lo dice («Alguien ya reportó esto…
  ¿Quieres apoyarlo?») y el botón pasa a «Apoyar este reporte».
- Qué debe hacer el equipo: nada; la migración `012_foto_de_solucion.sql` se aplica sola al iniciar.
- Qué se rompe: nada.

## 6.0.2-beta · 2026-12-10

Revisión final antes de la entrega.

- Revisión completa: 139 pruebas de Python y 23 de JavaScript; todas las pantallas de la app y del panel en celular, tableta
  y computador, en modo claro y oscuro, sin desbordes ni errores de JavaScript; app compilada (minificada y ofuscada)
  probada de punta a punta; pip-audit, bandit y npm audit sin hallazgos.
- Al abrir el panel sin sesión ya no aparece un error 401 en la consola: la nueva ruta `GET /auth/estado` dice si hay
  sesión sin rechazar el pedido.
- La herramienta que genera los íconos de Android e iOS (`@capacitor/assets`) se ejecuta solo durante la compilación,
  con versión fija, y deja de ser una dependencia del proyecto; así el proyecto queda sin avisos de seguridad en npm.

## 6.0.1-beta · 2026-12-09

Primera beta lista para distribuir, con nombre y marca propios: **Urbánica**.

### Marca
- Nuevo nombre **Urbánica** y logo geométrico (una «U» que sostiene un punto: la ciudad y su gente). Identidad sobria, estilo
  Apple: grises neutros, un solo verde de acento y el amarillo del logo como detalle. Modos claro y oscuro rehechos (el negro
  ahora es negro de verdad y el blanco no encandila). Iconos y pantallas de carga de Android e iOS regenerados.

### Mapa público de transparencia
- Página **«Tu ciudad»** sin cuenta (pestaña en la app y dirección propia `/mapa/`): muestra los problemas que la gente
  reportó y cómo los atiende el Municipio, con cifras (reportados, en atención, resueltos y tiempo típico) y un mapa.
- Solo problemas aceptados, uno por problema. La ubicación va redondeada a 50 m y solo se muestra el día: nunca
  descripciones, fotos ni quién reportó. Nuevas rutas `GET /publico/mapa` y `GET /publico/resumen`.

### Una sola app, dos etapas (piloto y despliegue)
- El aviso «ya hay muchos reportes en esta zona» y la prioridad automática usan umbrales distintos según la etapa, sin
  mantener dos apps: en el **piloto**, 3 personas a 50 m; en el **despliegue** en toda la ciudad, 10 personas a 50 m en
  15 minutos (y en esa ráfaga los problemas de la zona suben solos a prioridad alta). Se cambia con `ETAPA=piloto|despliegue`
  o el campo `etapa` de `configuracion.json`. El panel (Sistema) muestra la etapa activa.

### Apps más ligeras y endurecidas
- La app del celular se junta en un solo archivo por pantalla, minificado y ofuscado (sin aplanar el flujo ni inyectar código
  muerto, para no frenar celulares de gama baja). Android: sin copia de seguridad en la nube ni transferencia de datos, sin
  depuración y solo conexiones cifradas. iOS: sin excepciones de transporte (solo HTTPS).

### Mapa del panel por tipo de problema
- Selector **Estado | Tipo**: los puntos y el mapa de calor se colorean por estado de calidad o por tipo de problema. La
  leyenda es interactiva: se toca un estado o un tipo para ocultarlo o mostrarlo, y el contador dice cuántos quedan visibles.
- La bienvenida de la app muestra la privacidad plegada en una sola línea («Tu privacidad está protegida»); un toque la abre.

### Interfaz
- Todas las ventanas se cierran igual en cualquier pantalla (una «X» arriba, Esc o tocar fuera); se arregló la ventana de
  «Mi cuenta», que en algunos navegadores se veía cortada y sin botón para salir. Revisión de todas las pantallas en celular,
  tableta y computador, en modo claro y oscuro, sin desbordes.
- Un solo botón **«Agregar foto»** (el de la 5.4) y las demás mejoras de la 5.3 y 5.4.
- 139 pruebas de Python y 23 de JavaScript.

## 5.4.0 · 2026-12-09

Segunda vuelta de la revisión del equipo: un reporte más corto y más claro.

### Qué cambia
- **Se quita «¿Qué tan grave es?».** Era un paso de más para la persona. La prioridad ya sale de la concentración de
  reportes (5.3). La columna `gravedad` se queda para los reportes de la 5.2 y 5.3 y la API la sigue aceptando.
- **Un solo botón para las fotos: «Agregar foto».** En iPhone abre el menú del propio sistema (tomar foto o fototeca); en
  Android muestra dos opciones, «Tomar foto» y «Elegir de la galería»; en un computador abre los archivos.
- **El permiso de ubicación se pide al aceptar el aviso**, que ya explica para qué se usa, y no al tocar un tipo de problema.
  Al elegir el problema el GPS solo afina si el permiso ya está dado; si no, se pide en el paso «Dónde».
- **«Mis reportes» muestra lo que enviaste.** Al tocar un reporte se ve el texto, las fotos, el lugar en un mapa y en qué
  va (enviado, en atención, resuelto), y cuántas personas más reportaron el mismo problema. Las fotos se piden a la nueva
  ruta `/api/v1/mis-reportes/fotos/{id}`, que solo entrega las de la propia persona.
- 135 pruebas de Python y 23 de JavaScript.

## 5.3.0 · 2026-12-09

Ajustes después de probar la 5.2 con el equipo.

### Qué cambia
- **Prioridad por concentración.** La prioridad ya no sale de la gravedad que marca la persona. Un problema abierto sube
  solo cuando a su alrededor se juntan reportes abiertos de cualquier tipo: desde 3 a menos de 150 m en 14 días, media;
  desde 6, alta (`prioridad` en `configuracion.json`). Sigue valiendo que 3 confirmaciones del mismo problema lo suben a alta.
  Solo sube, nunca baja sola, y no toca un problema cuya prioridad o estado ya cambió el operador. El detalle del reporte
  muestra cuántos reportes abiertos hay en la zona.
- **Gravedad según el tipo de problema.** Cada tipo tiene sus propios tres niveles (por ejemplo, para un bache «Pequeño,
  Grande, Peligroso»; para alumbrado «Un foco, Un tramo oscuro, Zona a oscuras»). El valor guardado sigue siendo 1, 2 o 3.
  Es un dato para investigar y se puede volver opcional con `captura.gravedad_obligatoria`.
- **Tomar foto desde la app.** Botón «Tomar foto» que abre la cámara directamente (en Android 14 el selector de fotos ya
  no ofrecía la cámara) y botón «Galería» para elegir varias.
- **Botón de ubicación revisado.** Antes, «Mejorar precisión» aparecía siempre, conservaba un punto viejo aunque la persona
  se hubiera movido y, si había corregido el pin, el mapa mostraba un punto y se enviaba otro. Ahora el GPS vuelve a
  intentar solo al llegar al paso «Dónde» si la precisión era mala; el botón «Buscar de nuevo» aparece solo cuando sirve
  (precisión peor que ±20 m o error), empieza de cero y va arriba del mapa junto con el aviso. El botón ⌖ del mapa
  ahora sí devuelve el punto al GPS en el reporte.
- 134 pruebas de Python y 23 de JavaScript.

## 5.2.0 · 2026-12-09

Revisión de cada pantalla pensando en que cualquier persona la entienda al primer intento, en celulares sencillos y en que
el sistema se pueda entregar a alguien que lo mantenga.

### Qué cambia
- **Consentimiento una sola vez.** La primera vez la app muestra una bienvenida (qué es, tres pasos, qué se guarda y qué no)
  con un botón «Acepto y empiezo». Ya no hay casilla en cada reporte. Si el aviso cambia, se vuelve a pedir. Aviso v4.
- **Siete tipos de problema** en lugar de cuatro: se suman agua y alcantarillado, veredas y accesibilidad, y señales y
  semáforos, que antes terminaban en «Otro». Tarjetas más compactas que caben en un celular de 360 px.
- **Gravedad con un toque** (molesta, dificulta el paso, es un peligro). En esta versión definía la prioridad inicial; desde
  la 5.3 ya no (ver arriba). El panel la muestra y la cuenta.
- **Datos automáticos para investigar**: segundos que tomó reportar, metros que se movió el pin respecto del GPS, desde dónde
  llegó (navegador, app instalada o app de Android/iOS) y versión de la app. Migración 011. El resumen del panel muestra la
  mediana del tiempo para reportar y la distribución por gravedad y canal.
- **«Mis reportes» con un solo estado claro**: Recibido, En atención, Resuelto, No procede, En revisión o No se pudo usar.
- **Marca nueva**: un pin con manzanas de la ciudad y un punto amarillo (el reporte). Colores tinta, amarillo de señalética y
  papel. Íconos de la app, de Android e iOS y pantallas de inicio regenerados (`scripts/generar_marca.py`).
- **Más liviana**: sin desenfoques de fondo ni animaciones infinitas; modo liviano automático en celulares con poca memoria;
  se quitó una fuente de 84 KB que no se usaba.
- **Un clic en local**: `iniciar.cmd` / `iniciar.sh` crean las claves de ese computador, encienden todo con Docker y abren un
  túnel HTTPS para probar desde celulares. El panel muestra el enlace con un QR (botón «Celulares»). Datos de prueba
  opcionales con `scripts/datos_de_prueba.py`.
- **Documentación reorganizada** en `docs/guias`, `docs/tecnico` y `docs/proyecto`, con una guía del código, un registro de
  decisiones y la guía de instalación local. El diccionario y la especificación de la API se regeneran con
  `scripts/generar_docs.py` y una prueba avisa si quedan desactualizados. Docstrings en todos los módulos del servidor.
- Panel: «Salir» con texto, selector de archivos en español, tiempos largos en días y sin adornos en los indicadores.
- 133 pruebas de Python y 23 de JavaScript.

### Qué debe hacer el equipo
- En el servidor del piloto no hay que hacer nada: la migración 011 se aplica sola.
- Las personas que ya participaban verán la bienvenida una vez (aceptan el aviso v4).
- Para correr en local con la nueva configuración: borrar el `.env` viejo (usaba otra clave de base) y abrir `iniciar.cmd`.

### Qué se rompe
- Nada en la API: los campos nuevos son opcionales. Los reportes v3 que esperan en la cola de un celular se aceptan igual.

## 5.1.0 · 2026-12-08

Segunda ronda de ajustes antes del piloto, pensando en que el sistema pase después al Municipio.

### Qué cambia
- **Reportes del mismo problema.** Si otra persona reporta el mismo tipo de problema a menos de 25 m de uno que sigue abierto
  (últimos 30 días), ya no se descarta: se suma como confirmación (`principal_id`). La bandeja y el informe del operador muestran un
  renglón por problema con sus confirmaciones, el seguimiento se aplica a todo el grupo y con 3 confirmaciones la prioridad sube sola
  a alta. El dataset depurado trae un reporte por problema y una columna `confirmaciones`. Solo el doble envío de la misma persona en
  pocos minutos se sigue descartando. Si se descarta el reporte principal, la confirmación más antigua toma su lugar. Migración 010.
- **Ubicación más rápida.** El GPS empieza a afinar en cuanto se elige el tipo de problema, así que al llegar al paso «Dónde» casi
  siempre ya hay un punto. Se puede continuar apenas la precisión es aceptable (±50 m) mientras sigue afinando, y los mosaicos del
  mini mapa se piden de antemano y quedan guardados en el celular.
- **La identidad del participante no se pierde.** Además del almacenamiento del celular, el servidor deja una cookie técnica HttpOnly
  (solo para `/api/v1/participante`, 400 días). Si Safari o la persona borran los datos del sitio, la app recupera sola el código y
  sus reportes. Al retirarse, la cookie se borra.
- **Límites pensados para una ciudad.** Muchas personas pueden compartir una IP (Wi-Fi, datos móviles), así que el límite por IP es
  más amplio y cada código de participante tiene además su propio límite.
- **Instalación propia para el Municipio** en `despliegue/servidor-propio/` (HTTPS con Caddy, Redis, varios procesos y respaldo diario)
  y guía de traspaso en `docs/guias/DESPLIEGUE_MUNICIPIO.md`.
- Correcciones: en computadores, el panel se desarmaba al escribir en un filtro; la fecha del reporte ahora es la del envío y no la
  de la lectura del GPS; los reportes guardados sin internet se reintentan cada minuto; el paquete ZIP se arma en disco (no en memoria);
  el texto «corregida» ya no aparece dos veces; el tipo de problema elegido no se pierde si la configuración llega tarde.
- Prueba de volumen con 100.000 reportes (resultados en `docs/tecnico/BASE_DE_DATOS.md`).
- 124 pruebas de Python y 20 de JavaScript.

### Qué debe hacer el equipo
- Nada obligatorio: la migración 010 se aplica sola. Si ya había datos, usar Datos → Recalcular la calidad para agrupar lo anterior.

### Qué se rompe
- `GET /reportes/similares` ahora exige `categoria` y busca problemas abiertos (25 m, 30 días) en lugar de reportes de los últimos 10 minutos.

## 5.0.0 · 2026-12-08

Responde a las observaciones de las tutoras al primer avance.

### Qué cambia
- **Cuentas con contraseña y cuatro roles**: participante (app, sin cuenta), **visualizador de datos** (solo lectura), **operador municipal**
  (incidencias de corto plazo) y **administrador** (cuentas, zonas, participantes, datos y sistema; ya no ve el tablero ni el mapa de datos).
  Contraseñas con scrypt, clave temporal que se cambia al entrar, bloqueo tras 5 intentos, sesión JWT en cookie HttpOnly guardada en la base
  (se cierra al instante), protección CSRF. Se acabaron las tres claves compartidas (`CLAVE_ESCRITURA`, `CLAVE_LECTURA`, `CLAVE_ADMIN`).
- **Reporte con incidencia**: cada reporte es una incidencia con estado de atención (nuevo, en atención, resuelto, no procede), prioridad e
  historial con nota y autor. El participante ve en «Mis reportes» si el municipio ya lo atendió. **Informe de incidencias** imprimible y en CSV.
- **Filtros por zona y tiempo** en todo el panel: periodo (hoy, 7/30/90 días, fechas), zona, hora del día (mañana, tarde, noche), tipo,
  calidad, atención, prioridad, texto y área del mapa. **Zonas** como polígonos PostGIS (9 sectores iniciales; se suben barrios reales en GeoJSON).
- **Hasta 5 fotos por reporte** (tabla `fotos` uno a muchos). La cola sin conexión pasa a IndexedDB para que quepan.
- **Base de datos**: migración 009 (participantes normalizados con borrado en cascada, fotos 1‑N, zonas, usuarios, sesiones, historial,
  archivo de retención). Guía para **Azure Database for PostgreSQL con 32 GB gratis** (Azure for Students) y plan B Oracle Always Free.
- **Prolongación de los datos**: respaldo completo desde el panel; archivo de datos antiguos con huella SHA-256 antes de poder borrarlos;
  limpieza automática de auditoría y sesiones; fotos opcionalmente en almacén S3 (R2/B2).
- **Escalabilidad**: el panel ya no carga todos los reportes (páginas y mapa por área con agrupación), exportaciones por partes, caché y límites
  compartibles en Redis (opcional), tiempo máximo por consulta, servidor sin estado (listo para balanceador).
- **Accesibilidad**: los botones de cada paso quedan siempre visibles (encima del teclado y de las pestañas), aviso «Ver más» cuando la pantalla
  sigue hacia abajo, el campo en uso se centra, botones de al menos 44 px.
- **Apps de Android (APK) e iOS (IPA)** con Capacitor, compiladas por GitHub Actions (`.github/workflows/apps.yml`).
- **Sin demo**: se quitaron los datos de ejemplo, el dataset sintético, la validación v1, la prueba en vivo, la medición de velocidad, el modo
  presentación y la pestaña Defensa.
- **Seguridad**: CI con `pip-audit`, `bandit` y `gitleaks`; huellas con llave (HMAC) para IPs y códigos en la auditoría; informe en
  `docs/proyecto/historial/INFORME_SEGURIDAD_V5.md`.
- Consentimiento **v3** (hasta 5 fotos y acceso del personal autorizado del municipio).
- 118 pruebas de Python y 18 de JavaScript.

### Qué debe hacer el equipo
- Cambiar las variables: quitar `CLAVE_*` y agregar `SECRETO_APP`, `ADMIN_USUARIO` y `ADMIN_CLAVE_INICIAL` (`scripts/crear-env.ps1` lo hace;
  en Render, `SECRETO_APP` se genera solo).
- Crear la base en Azure y cambiar `DATABASE_URL` ([guía](docs/guias/DESPLIEGUE_EN_LA_NUBE.md)); crear las cuentas del equipo desde el panel.
- Definir la variable `MCS_SERVIDOR` en GitHub para compilar las apps.

### Qué se rompe
- El panel pasa de `/admin/` a `/panel/` (la dirección vieja redirige).
- `POST /reportes` exige `token_participante` y acepta `fotos_base64` (lista); `foto_base64` sigue aceptándose.
- Ya no existen `/sesion`, `/ejemplos`, `/dataset-sintetico`, `/validar`, `/autoverificacion`, `/rendimiento` ni `POST /calidad`.
- El código real del participante ya no sale en exportaciones ni en el panel: se usa un seudónimo `P-xxxxxxxx`.

## 4.1.0 · 2026-11-26

### Qué cambia
- **Mapa de fondo arreglado**: CARTO dejó de servir mosaicos sin llave (desde el 25 de septiembre de 2026). Ahora el servidor los pide con `CARTO_API_KEY` (solo vive en el `.env`/Render, nunca en el navegador ni en Git), los guarda en memoria, y si CARTO falla usa OpenStreetMap. Solo sirve la zona de Loja. Prueba en el panel: Sistema → Servidor → «Probar el mapa ahora». La política de contenido ya no permite ningún dominio externo.
- **Llave secreta por celular**: el código del participante sale en las exportaciones, así que ya no basta para ver o borrar sus reportes. Cada celular manda además una llave secreta (el servidor guarda solo su huella). Migración 008.
- **Todo en el panel, sin scripts sueltos**: se eliminaron `analisis/`, `tareas.py` y `verificar.py`. Lo que hacían está en el panel: datos y fotos (Sistema → Datos), especificación OpenAPI (Sistema → API), capacidad y **medir velocidad** (Sistema → Servidor, reemplaza la prueba de carga), prueba en vivo (22 comprobaciones).
- **Seguridad**: el límite de tamaño ahora cuenta los bytes reales (un envío «por trozos» ya no lo esquiva); las sesiones cerradas ya no se pueden «revivir»; `X-Forwarded-For` solo se acepta si es una IP válida; `X-Request-ID` se limpia; `CONFIAR_EN_PROXY` queda en 0 por defecto en Docker; la IP de quien se retira no se guarda; las encuestas cuentan una vez por participante; los estilos puestos por JavaScript ya no los bloquea la política de contenido.
- **Calidad**: dos reportes que llegan a la vez ya se ven entre sí; si un reporte más nuevo llega antes que el original (celular sin internet), se vuelve a evaluar; «decidir → automático» recalcula solo ese reporte; el índice `(participante, fecha)` que nunca se había creado (migración 008); `POST /calidad` cuenta bien las filas; importar distingue «ya existían».
- **Optimización**: `/salud` ya no toca la base (no mantiene despierta la de Neon; usa `?base=1` para probarla); el paquete con fotos las lee de a una; el filtro de categorías sale de `configuracion.json`.
- **Fotos revisadas por dentro**: solo se aceptan JPEG bien formados; se quitan EXIF (GPS, modelo del celular), comentarios y cualquier dato pegado al final; se sirven con política `sandbox`.
- **Validación v1** (Calidad): descarga un dataset sintético con errores a propósito y califica cualquier CSV con las reglas del servidor sin guardar nada (entregable «scripts de validación v1», ahora dentro del panel).
- **Código de recuperación** del participante (Ayuda): permite conservar la misma identidad al cambiar de celular, sin cuentas.
- **Encuesta**: una por participante y descarga de respuestas en CSV (Defensa).
- **Guardia de GitHub**: una prueba falla si el repositorio lleva claves, cadenas de conexión, llaves de mapa, rutas personales, `.env`, zips o respaldos.
- 105 pruebas de Python y 17 de JavaScript.

### Qué debe hacer el equipo
- Agregar `CARTO_API_KEY=` al `.env` y a las variables de Render; reconstruir con `docker compose up --build`.
- Quien usa túnel de Cloudflare: dejar `CONFIAR_EN_PROXY=1` en su `.env` (el `crear-env.ps1` ya lo escribe); sin túnel, 0.
- Los celulares con código anterior: «Mis reportes» se activa con el siguiente reporte que envíen.

### Qué se rompe
- Ya no existen `python tareas.py ...`, `verificar.py` ni la carpeta `analisis/`.
- `GET /mis-reportes` y `DELETE /mis-datos/{codigo}` piden la cabecera `x-token-participante`.
- `/api/v1/salud` sin parámetros ya no incluye `base_de_datos`.

## 4.0.0 · 2026-11-22

### Qué cambia
- **Todo en un solo panel** (`/admin/`): Inicio, Mapa, Reportes, Calidad, Participantes, Sistema y Defensa. Se eliminó el dashboard de Streamlit.
- **La calidad se calcula en el servidor** al llegar cada reporte (antes dependía de un script aparte, por eso el puntaje salía «sin calcular»). Se puede recalcular, decidir a mano y calibrar los umbrales.
- **Señales de confianza** (ubicación a mano, en movimiento, salto imposible, ráfaga, coordenadas redondeadas, precisión sospechosa).
- **«Otro» necesita descripción o foto** (en la app y en el servidor; mínimo configurable en `configuracion.json`).
- **Ubicación mejor**: varias lecturas del GPS con promedio ponderado, velocidad, mini mapa con círculo de precisión y corrección del punto (máximo 150 m).
- **App del participante con pestañas**: Mis reportes (cómo le fue a cada uno), Ayuda (tips, privacidad, retirarse, encuesta) y modo claro/oscuro/automático.
- **Defensa en el panel**: entregables con evidencia, «Prueba en vivo» (20 comprobaciones que no dejan datos), informe del piloto, ficha del dataset y encuesta de experiencia.
- **Datos**: paquete ZIP versionado (crudo, depurado, GeoJSON, diccionario, huellas), importación con fecha original y datos de ejemplo que se pueden quitar.
- **Seguridad**: documentación pública apagada, `/salud` mínimo, sesión con vencimiento, revisión de seguridad en vivo, contenedor sin root. Ver `docs/tecnico/SEGURIDAD.md`.
- **Diseño nuevo** con animaciones suaves, botones uniformes y hojas inferiores; un solo `estilo.css` y `iconos.svg`.
- Migraciones 006 y 007 (se aplican solas). 99 pruebas de Python y 15 de JavaScript.

### Qué debe hacer el equipo
- Reconstruir el contenedor: `docker compose up --build`. Los datos existentes se conservan y la calidad pendiente se calcula al encender.
- Poner `CONFIAR_EN_PROXY=1` en `.env` si usan túnel o Render. Cambiar las claves si estuvieron expuestas.

### Qué se rompe
- `/docs` y `/openapi.json` ya no existen públicamente (usar el panel o `HABILITAR_DOCS=1` solo en desarrollo).
- `/salud` ya no devuelve versión ni PostGIS (usar `/servidor` con la clave de administrador). `/configuracion` ya no trae `piloto`, `duplicado` ni `version_api`.
- El panel usa sesión (`x-sesion`) en lugar de enviar la clave en cada petición (la clave en `x-clave` sigue sirviendo para otros clientes).

## 3.0.0 · 2026-11-18

### Qué cambia
- **Backend en capas**: configuración, base de datos con *pool* de conexiones, migraciones versionadas, seguridad por roles, errores en español con formato común, registro con identificador de solicitud y repositorio de consultas SQL.
- **API versionada** en `/api/v1`. Nuevas rutas: `/configuracion`, `/estadisticas`, `/capacidad`, `/reportes/{id}`, `/reportes/cercanos`, `/reportes/similares`, `/auditoria`.
- **Idempotencia**: cada reporte lleva un `id_cliente`; si el celular lo reenvía, no se duplica.
- **Seguridad**: comparación de claves en tiempo constante, bloqueo por intentos fallidos, límite de envíos por IP, cabeceras de seguridad (CSP, HSTS, etc.), validación estricta (fechas, texto, números, fotos JPEG), protección contra fórmulas en el CSV y auditoría de acciones del administrador.
- **Formulario nuevo** en tres pasos, con diseño sobrio, modo oscuro, medidor de precisión del GPS, aviso de reporte similar cercano, envío sin conexión y módulos de JavaScript con pruebas.
- **Panel de administración** (`/admin/`): resumen del piloto, almacenamiento, revisión de fotos, retiro de participantes, auditoría y exportación.
- **Calidad**: configuración compartida con el servidor (`configuracion.json`), más rápida (20 000 reportes en ~1,5 s), con motivo de cada decisión y resumen por participante.
- **Dashboard rediseñado** con pestañas, mapa, calidad, participación y descargas.
- Resistencia a fallos de la base de datos (503 en español y recuperación automática), cuerpo máximo de 1 MB, IP detrás de proxy solo con `CONFIAR_EN_PROXY=1`.
- 69 pruebas de Python (API, calidad y cumplimiento de las indicaciones) y 14 de JavaScript.
- Comandos unificados (`tareas.py`), autodiagnóstico (`verificar.py`), prueba de carga, Docker, `render.yaml` y pruebas de CI.

### Qué debe hacer el equipo
1. Seguir `docs/guias/PROTOCOLO_DE_ACTUALIZACION.md`.
2. Las claves del formulario ya no se escriben en `app.js`: el servidor las entrega en `/api/v1/configuracion`.
3. `backend/schema.sql` desaparece: las tablas se crean con las migraciones (se adoptan las bases que ya existían).

### Qué se rompe
- Las rutas antiguas sin prefijo (`/reportes`, `/exportar.csv`...) ahora son `/api/v1/...`.
- `GET /api/v1/reportes` devuelve `{cantidad, siguiente, datos}` (paginado) en vez de una lista.

## 2.x
Versiones anteriores (puntaje de calidad, GeoJSON, roles, envío sin conexión, retiro de participantes).
