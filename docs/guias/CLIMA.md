# El clima en la pantalla de entrada

La entrada del panel muestra la Puerta de la Ciudad con el cielo de Loja. Sin configurar nada ya cambia con la hora: azul de día,
naranja o violeta mientras se pone el sol (la hora se calcula para cada fecha) y con luna de noche.

Si además se enciende el clima, el dibujo sigue lo que pasa afuera: se nubla, llueve y muestra la temperatura.

## De dónde sale

De [MET Norway](https://api.met.no/), el instituto meteorológico de Noruega, que publica pronósticos de todo el mundo.

- Es gratis, sin cuenta, sin llave y sin tarjeta. También lo puede usar una institución pública.
- Los datos tienen licencia CC BY 4.0: hay que nombrar la fuente. La entrada ya pone «MET Norway» con su enlace.
- Es un pronóstico para la ciudad, no un sensor en la calle: a veces dirá que llueve cuando en un barrio no llueve.

## Cómo encenderlo

Viene apagado porque sus condiciones piden que una persona las lea y las acepte antes de usar el servicio.

1. Lee los [términos de MET Norway](https://api.met.no/doc/TermsOfService). Son cortos.
2. En Render: servicio **mcs-loja** → **Environment** → agrega `CLIMA` con el valor `1` → **Save Changes**. En tu computador, la misma
   línea en el archivo `.env`.
3. Comprueba en el panel: **Sistema → Servidor → Clima en la entrada** debe decir «MET Norway».

Para apagarlo, borra la variable o ponla en `0`.

## Qué hace el servidor

- Pide el pronóstico una vez cada una o dos horas como mucho, para toda la ciudad, aunque entren cien personas. El navegador nunca le
  habla a MET Norway.
- Solo manda el centro de la ciudad y el nombre de la plataforma con la dirección del repositorio, que es como el servicio pide que uno
  se presente. Ningún dato de usuarios ni de reportes.
- Si no responde en 4 segundos, la entrada usa la hora y se vuelve a intentar a los 15 minutos.

## Consumo

La lluvia son dos láminas pintadas una sola vez que la tarjeta gráfica desliza: no ocupa el procesador. No se muestra si el equipo es
modesto o si la persona pidió menos movimiento en su sistema.

## Cambiar el dibujo

Los dibujos están en `frontend/panel/puerta/`. Son propios: todo se construye con geometría en `scripts/escena_puerta.py`, sin fotos ni
modelos de otros. Hace falta Python 3.13 y `pip install bpy pillow numpy opencv-python-headless`; cada cielo tarda unos 5 minutos.

```
python scripts/escena_puerta.py naranja completo dibujos/naranja.png        # uno por cada cielo
python scripts/escena_puerta.py dia mascara dibujos/mascara.png             # qué se mueve: agua, hojas, bandera
python scripts/escena_puerta.py noche autos dibujos/autos-noche.png 60 20   # los autos con cada luz
python scripts/puerta_a_web.py dibujos                                      # los deja listos para la página
```

Los siete cielos son `dia`, `nublado`, `limpio`, `naranja`, `violeta`, `noche` y `noche-nublada`; los autos se hacen con la luz de `dia`,
`nublado`, `naranja` y `noche`.
