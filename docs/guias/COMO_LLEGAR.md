# «Cómo llegar»: la ruta dentro del panel

El operador y el visualizador abren un reporte y tocan **Cómo llegar**. La ruta se ve sobre el mapa de Urbánica, sin salir a otra app.

- Sale desde la ubicación de quien va. Si el equipo no tiene GPS (un computador) o la ubicación es muy aproximada, se toca el mapa en
  el punto de salida.
- Se elige **En vehículo** o **A pie**. Muestra tiempo, distancia, la próxima indicación y la lista completa.
- Mientras la ventana está abierta, el punto azul avanza con la persona. Si se aleja más de 60 m del camino, la ruta se vuelve a
  calcular (como mucho una vez cada 20 segundos).
- El tiempo no considera el tráfico: OpenStreetMap no tiene ese dato.

## De dónde sale

El servidor de Urbánica le pide la ruta a **OSRM**, el motor de rutas de OpenStreetMap, en el servidor público de FOSSGIS. Es gratis y
no pide cuenta, clave ni tarjeta. Como es un servicio comunitario, la plataforma lo cuida:

- como máximo una consulta por segundo en total y 15 por minuto por cuenta;
- cada ruta se guarda media hora en la memoria del servidor;
- cada consulta se identifica con el nombre del proyecto.

Si el servicio no responde, se dibuja la **línea recta** con su distancia y se avisa. El panel sigue funcionando.

## Privacidad

La ubicación de la persona viaja en el cuerpo del pedido (no en la dirección), se usa para calcular la ruta y no se guarda en la base
ni en los registros. El GPS se apaga al cerrar la ventana. El servidor solo acepta puntos de Loja y sus alrededores.

## Configuración

| Variable | Para qué |
|---|---|
| `RUTAS` | `0` lo apaga: solo se muestra la línea recta. Por defecto, `1` |
| `RUTAS_URL_AUTO` | Servidor OSRM para vehículo. Por defecto, el de FOSSGIS |
| `RUTAS_URL_PIE` | Servidor OSRM para ir a pie. Por defecto, el de FOSSGIS |

El servicio público no garantiza disponibilidad. Para el uso diario de varias cuadrillas conviene un OSRM propio con el mapa de
Ecuador (una imagen de Docker, `osrm/osrm-backend`): basta con poner su dirección en esas dos variables.
