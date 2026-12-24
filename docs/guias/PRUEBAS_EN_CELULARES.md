# Pruebas en los celulares

Dispositivos: Android (versión ___ / APK), Android (versión ___ / Chrome), iPhone (iOS ___ / Safari).
El APK ya está probado en Android; en iPhone los casos se hacen desde Safari y con el paquete de iOS cuando esté firmado.
Dirección probada: https://____________  ·  Versión: ____  ·  Fecha: ____  ·  Quién probó: ____

| N.º | Caso | Resultado esperado | APK | Android web | iPhone |
|---|---|---|---|---|---|
| 1 | Abrir la dirección | Carga con candado HTTPS | | | |
| 2 | Continuar sin elegir categoría | Aviso «Elige el tipo de problema» | | | |
| 3 | Negar el permiso de ubicación | Mensaje que explica cómo activarlo | | | |
| 4 | Obtener ubicación al aire libre | Medidor en verde (±20 m o menos) | | | |
| 5 | Obtener ubicación dentro de un edificio | Precisión baja avisada, se puede continuar | | | |
| 6 | Abrir la app por primera vez | Bienvenida con «Acepto y empiezo»; al volver a abrirla ya no aparece | | | |
| 7 | Envío completo sin foto | «Listo, ya lo tiene el Municipio», con la placa y su número | | | |
| 8 | Envío con 5 fotos (cámara y galería, con el botón «Agregar foto») | Miniaturas con peso en KB; la 6.ª no se permite; envío correcto | | | |
| 9 | Descripción de 280 letras | Se envía completa; el contador no pasa de 280 | | | |
| 10 | Modo avión: abrir la página, reportar y reconectar | La página abre; «Guardado en tu celular»; llega solo al volver internet | | | |
| 11 | Primer envío tras 20 min sin uso | Tarda hasta 1 min y no pierde datos | | | |
| 12 | Reportar dos veces lo mismo en el mismo lugar | Aviso de «ya está reportado» y, si se envía, la calidad lo marca como duplicado | | | |
| 13 | Instalar como app (Compartir > Añadir a pantalla de inicio / Instalar app) | Abre a pantalla completa | | | |
| 14 | Modo oscuro del teléfono | Colores legibles | | | |
| 15 | Escribir la descripción con el teclado abierto | El botón «Continuar» sigue visible encima del teclado | | | |
| 16 | Pantalla «Revisa y envía» en un celular pequeño | Aparece «Ver más» si hay contenido abajo; el botón «Enviar» siempre visible | | | |
| 17 | App instalada (APK en Android / IPA en iPhone) | Abre, toma ubicación y envía al servidor público | | | |
| 18 | «Mis reportes» después de que el operador cambie el estado | Muestra «En camino» o «Resuelto»; en los resueltos pregunta si quedó bien | | | |
| 19 | Entrar al panel con cada rol (visualizador, operador, administrador) | Cada uno ve solo sus vistas; el administrador no ve reportes | | | |
| 20 | Elegir el tipo de problema, escribir unos segundos y pasar a «Dónde» (a cielo abierto) | La ubicación ya está lista y «Continuar» se puede tocar enseguida | | | |
| 21 | Enviar un reporte, borrar los datos del sitio en el navegador y volver a abrir la app | «Mis reportes» muestra el mismo código y el reporte enviado | | | |
| 22 | Dos personas reportan el mismo problema en el mismo lugar | El panel muestra un solo problema «Confirmado por 1 persona más»; la segunda persona ve que su reporte lo confirma | | | |
| 23 | Primera vez: tocar «Acepto y empiezo» | El celular pide permiso de ubicación en ese momento (no al elegir el problema) | | | |
| 24 | En «Mis reportes», tocar un reporte | Se ve el texto, las fotos, el lugar en el mapa y en qué va | | | |
| 25 | Celular de gama baja (2 GB de RAM o menos) | Las pantallas cambian sin trabas; no hay animaciones | | | |
| 26 | Abrir el enlace del QR del panel (instalación local con túnel) | Carga con HTTPS y la ubicación funciona | | | |
| 27 | Tocar «Agregar foto» | iPhone: el menú del sistema (tomar foto o fototeca). Android: «Tomar foto» abre la cámara y «Elegir de la galería» las fotos | | | |
| 28 | Diez reportes de tipos distintos a menos de 150 m (personas y conexiones distintas) | En la bandeja, los problemas de esa zona suben a prioridad media (con 25, a alta) | | | |
| 29 | Ubicación bajo techo (más de ±50 m) | Aviso sobre el mapa y botón «Buscar otra vez»; con buena precisión el botón no aparece | | | |
| 30 | Abrir la pestaña «Ciudad» (o la página `/mapa/`) | Carga sin cuenta: cifras y mapa de problemas; al tocar un punto, su estado, sin descripción ni fotos | | | |
| 31 | Comparar el logo y el nombre | Dice «Urbánica» con el logo nuevo; en modo oscuro el fondo es negro y se lee bien | | | |
| 32 | Zona concurrida (piloto: 3 personas a 50 m) | Antes de enviar, aviso «Ya hay muchos reportes en esta zona»; se puede enviar igual | | | |
| 33 | App instalada: deslizar despacio y torcido a los lados | Cambia de pestaña; si se regresa el dedo antes de soltar, no cambia | | | |
| 34 | App instalada: en «Mis reportes», bajar el dedo desde el inicio | «Suelta para actualizar», luego «Listo» | | | |
| 35 | Navegador: los mismos movimientos | No pasa nada; los botones hacen lo mismo | | | |
| 36 | Tocar dos veces seguidas «Continuar» o «Enviar reporte» | No se salta un paso ni se envía dos veces | | | |
| 37 | Mapa: dos dedos, doble toque y el botón de pantalla completa | Acerca y aleja sin trabas; los nombres de las calles se leen de día y de noche | | | |
| 38 | Panel: «Cómo llegar» y «Empezar», caminando unas cuadras | El mapa sigue a la persona, dice la próxima indicación y avisa al llegar | | | |
| 39 | Ayuda → Tamaño de letra → Grande | Crecen textos y botones; nada se sale de la pantalla | | | |
