# «Cómo llegar»: la ruta dentro del panel

El operador y el visualizador tocan un punto del mapa, o abren un reporte, y eligen **Cómo llegar**. La ruta se ve sobre el mapa de
Urbánica, sin salir a otra app.

**Antes de salir.** Se ven la ruta completa, el tiempo en **carro** y **a pie** para comparar, la distancia, la hora de llegada y la
lista de indicaciones. Sale desde la ubicación de quien va; para salir de otro lugar se toca el mapa.

**En el camino.** Al tocar **Empezar**, el mapa se acerca y sigue a la persona. Arriba se lee la próxima indicación en grande («En
150 m, gira a la derecha en Calle Rocafuerte») y también se escucha, con la voz del propio celular; el parlante la apaga. La pantalla
no se duerme. Si la persona se aleja más de 60 m del camino, la ruta se vuelve a calcular (como mucho una vez cada 20 segundos). Al
llegar aparece **Actualizar el reporte**.

El tiempo no considera el tráfico: OpenStreetMap no tiene ese dato.

## Cuando algo falta

Siempre queda una forma de llegar al reporte:

| Qué pasa | Qué se ve |
|---|---|
| La ubicación está apagada o negada | Cómo activarla en ese equipo, y la opción de tocar el mapa en el punto de salida |
| El computador se ubica por internet y cree estar en otra ciudad | Se pide tocar en el mapa el lugar de salida |
| El servicio de rutas no responde, o se pidieron muchas rutas seguidas | La línea recta con su distancia y un botón para volver a intentar |

## De dónde sale

El servidor de Urbánica le pide la ruta a **OSRM**, el motor de rutas de OpenStreetMap, en el servidor público de FOSSGIS. Es gratis y
no pide cuenta, clave ni tarjeta. Como es un servicio comunitario, la plataforma lo cuida:

- como máximo una consulta por segundo en total y 40 por minuto por cuenta;
- cada ruta se guarda media hora en la memoria del servidor;
- cada consulta se identifica con el nombre del proyecto.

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
