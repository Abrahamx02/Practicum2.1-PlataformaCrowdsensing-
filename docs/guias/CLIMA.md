# El clima en la pantalla de entrada

La entrada del panel muestra la Puerta de la Ciudad con el cielo que hay en Loja en ese momento: blanco si está cubierto, oscuro y con
lluvia si llueve, azul si está abierto. También muestra la temperatura.

| Afuera | De día | Al caer la tarde | De noche |
|---|---|---|---|
| Cubierto, sin lluvia | `blanco` | `blanco-tarde` | `noche-nublada` |
| Llueve | `nublado`, con lluvia | `nublado`, con lluvia | `noche-nublada`, con lluvia |
| Abierto o con pocas nubes | `dia` | `limpio`, `naranja` o `violeta`, según las nubes | `noche` |
| No se sabe | `dia` | `blanco-tarde` | `noche` |

La hora a la que sale y se pone el sol se calcula para cada fecha.

## De dónde sale

De [MET Norway](https://api.met.no/), el instituto meteorológico de Noruega, que publica pronósticos de todo el mundo.

- Es gratis, sin cuenta, sin llave y sin tarjeta. También lo puede usar una institución pública.
- Los datos tienen licencia CC BY 4.0: hay que nombrar la fuente. La entrada ya pone «MET Norway» con su enlace.
- Es un pronóstico para la ciudad, no un sensor en la calle: a veces dirá que llueve cuando en un barrio no llueve. Por eso solo se muestra
  lluvia si se esperan 0,5 mm o más en la hora (`LLUEVE_MM`, en `backend/clima.py`).

## Términos de uso

Viene encendido. MET Norway pide que una persona lea y acepte sus [términos](https://api.met.no/doc/TermsOfService) antes de usar el
servicio: el equipo lo hizo el 24 de diciembre de 2026. Quien instale su propia copia, por ejemplo el Municipio, debe leerlos también. Son
cortos: nombrarlos como fuente, no pedir más de lo necesario y no hacerse pasar por ellos.

Para apagarlo, pon la variable `CLIMA` en `0` (en Render, en **Environment**; en tu computador, en el archivo `.env`). En el panel se
comprueba en **Sistema → Servidor → Clima en la entrada**.

## Qué hace el servidor

- Pide el pronóstico una vez cada una o dos horas como mucho, para toda la ciudad, aunque entren cien personas. El navegador nunca le
  habla a MET Norway.
- Solo manda el centro de la ciudad y el nombre de la plataforma con la dirección del repositorio, que es como el servicio pide que uno
  se presente. Ningún dato de usuarios ni de reportes.
- Si no responde en 4 segundos, la entrada usa la hora y se vuelve a intentar a los 15 minutos.

## Lo que se mueve

El río, las hojas, la bandera, las nubes, la neblina de los cerros, las golondrinas y las flores del arupo los pinta la tarjeta gráfica en
un solo lienzo. La lluvia son dos láminas pintadas una sola vez que se deslizan. Si el equipo es modesto queda el dibujo quieto, y el
botón de la esquina detiene o mueve la escena.

## Cambiar el dibujo

Los dibujos están en `frontend/panel/puerta/`. Son propios: todo se construye con geometría en `scripts/escena_puerta.py`, sin fotos ni
modelos de otros. Hace falta Python 3.13 y `pip install bpy pillow numpy opencv-python-headless`; cada cielo tarda unos 5 minutos.

```
python scripts/escena_puerta.py naranja completo dibujos/naranja.png        # uno por cada cielo
python scripts/escena_puerta.py dia mascara dibujos/mascara.png             # qué se mueve (agua, hojas, bandera) y qué está lejos
python scripts/puerta_a_web.py dibujos                                      # los deja listos para la página
```

Los nueve cielos son `dia`, `blanco`, `nublado`, `limpio`, `naranja`, `violeta`, `blanco-tarde`, `noche` y `noche-nublada`.
