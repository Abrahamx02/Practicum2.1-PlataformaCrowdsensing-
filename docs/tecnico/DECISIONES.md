# Decisiones del proyecto

Registro corto de las decisiones que más pesan en el diseño, con su razón y lo que implican. Sirve para no volver a
discutir lo mismo y para que quien llegue después sepa qué se puede cambiar sin romper nada. Las más nuevas, arriba.

| # | Decisión | Por qué | Qué implica |
|---|---|---|---|
| D15 | **Consentimiento una vez por versión del aviso**, al empezar, no en cada reporte (5.2) | Marcar la casilla en cada reporte era el paso más lento y la gente la marcaba sin leer. Un consentimiento informado se da una vez y se renueva si cambia lo que se pide | La app guarda versión y fecha en el celular; cada reporte sigue llevando `consentimiento_version`. Si el aviso cambia, la versión sube en `configuracion.json` y la app vuelve a pedirlo |
| D14 | **Gravedad con un toque** (molesta / dificulta el paso / es un peligro) obligatoria en la app (5.2) | Es lo que más ayuda a decidir qué se atiende primero y permite comparar lo que siente la gente con lo que decide el municipio. Un toque cuesta poco | Prioridad inicial según la gravedad; una confirmación que dice «peligro» sube el problema a alta. Opcional en la API y en CSV para no romper datos viejos |
| D13 | **Datos de contexto automáticos**: tiempo para reportar, metros que se movió el pin, canal y versión (5.2) | Miden facilidad de uso y exactitud sin preguntar nada a la persona | Cuatro columnas más; ninguna identifica a nadie |
| D12 | **Siete categorías** en lugar de cuatro (5.2) | Con cuatro, «Otro» se llenaba de agua, veredas y semáforos, que son de otras dependencias. Siete sigue siendo una pantalla | El `id` de las cuatro viejas no cambió: los datos guardados siguen valiendo |
| D11 | **Los reportes del mismo problema se agrupan, no se borran** (5.1) | Diez personas reportando el mismo bache son una señal, no ruido | `principal_id`; el dataset depurado trae un renglón por problema con sus confirmaciones |
| D10 | **Instalación local con Docker y túnel HTTPS** de Cloudflare (5.2) | Mostrar y probar sin depender de un servidor en internet; los celulares exigen HTTPS para el GPS | `iniciar.cmd`; el enlace cambia en cada arranque. No reemplaza al servidor del piloto |
| D9 | **Servidor propio del Municipio con Docker** como camino de traspaso (5.1) | Las cuentas estudiantiles no se pueden entregar; con Docker el Municipio no depende de un proveedor y los datos quedan en Ecuador | `despliegue/servidor-propio/`; la nube pagada queda como alternativa |
| D8 | **Identidad del participante sin cuenta**: código al azar + llave secreta + cookie de recuperación (4.1 y 5.1) | Pedir correo o cédula ahuyenta y obliga a proteger datos personales | Nadie del equipo puede saber quién es quién; si la persona pierde el celular, usa su código de recuperación |
| D7 | **Calidad al llegar**, en el servidor (4.0) | El panel muestra el puntaje enseguida y las reglas están en un solo lugar | `calidad.py` es puro y probado; «Recalcular» aplica reglas nuevas a lo guardado |
| D6 | **Contraseñas scrypt y sesiones JWT guardadas en la base** (5.0) | Cerrar sesión o desactivar una cuenta corta el acceso al instante, con uno o varios servidores | Cada pedido consulta la tabla `sesiones` (milisegundos) |
| D5 | **Seudónimos con HMAC** en todo lo que ve el equipo | El código real del participante nunca sale del servidor; las exportaciones públicas usan P001, P002… | Si cambia `SECRETO_APP`, cambian los seudónimos |
| D4 | **Sin colas (Kafka, RabbitMQ) ni microservicios** | El volumen esperado lo absorbe PostgreSQL; un servicio más siempre encendido cuesta y complica | Si hace falta trabajo en segundo plano, tabla `tareas` con `SKIP LOCKED` (ver ARQUITECTURA) |
| D3 | **Frontend sin frameworks ni librerías externas** | Peso mínimo en celulares lentos, CSP estricta sin excepciones y nada que actualizar cada mes | Gráficos y mapa hechos a mano (`graficos.js`, `mapa.js`); la app pesa menos de 200 KB |
| D2 | **Una PWA y las apps de Android/iOS la envuelven** con Capacitor | Un solo código para todo; la PWA funciona en cualquier celular sin tienda | Las apps se compilan en GitHub Actions; iOS necesita cuenta de Apple para instalarse |
| D1 | **FastAPI + PostgreSQL con PostGIS** | Consultas espaciales (distancia, zonas, mapa) en la base, con índices; Python es lo que el equipo maneja | Cualquier PostgreSQL 14+ con PostGIS sirve: local, Azure, Neon o un servidor propio |
