# Apps de Android e iOS

Las apps son la misma app del participante (la PWA) empaquetada con **Capacitor 9**. Incluyen sus archivos dentro del celular (abren
sin internet) y hablan con el servidor público por HTTPS. El panel del equipo **no** va dentro de las apps.

## Cómo se generan (sin instalar nada)

El flujo `.github/workflows/apps.yml` compila en los servidores de GitHub:

| Plataforma | Archivo | Cómo |
|---|---|---|
| Android | `Urbanica-android.apk` | `assembleRelease` firmado (instalable en Android 8 o superior) |
| iOS | `Urbanica-ios-sin-firmar.ipa` y `Urbanica-ios-proyecto-xcode.zip` | `xcodebuild` en macOS, sin firma (Apple exige firmar con una cuenta de Apple) |

Se ejecuta solo al publicar una versión (etiqueta `v*`) y deja los archivos en la página de la versión (**Releases**). También se puede
lanzar a mano: **Actions → Apps moviles → Run workflow** (con la etiqueta en la que se quieren dejar los archivos).

Antes de dejar los archivos, el mismo flujo abre la app en un Android y un iPhone simulados (`movil/pruebas/abrir.mjs`): comprueba que no
se cierre, que se vea la bienvenida y que sepa bajar y estrenar una versión nueva. Si falla, no se publica; el motivo sale en la
ejecución, en **Annotations**, y las capturas en **Artifacts**. Para probar un cambio de `movil/` sin publicar nada, se sube a una rama que
empiece con `prueba-`.

Antes de compilar hay que decirle a qué servidor hablar: **Settings → Secrets and variables → Actions → Variables** → `MCS_SERVIDOR` =
`https://NOMBRE.onrender.com`. Si no existe, se usa `https://mcs-loja.onrender.com`. La dirección queda **dentro** de la app al
compilarla: si cambia el servidor, hay que volver a compilar e instalar.

### Qué tiene que aceptar el servidor (CORS y `ORIGENES_APP`)

La app instalada no corre en la dirección del servidor: Android la abre como `https://localhost` y iOS como `capacitor://localhost`.
El servidor solo responde a esas direcciones en las rutas del participante (enviar reportes, ver «Mis reportes», el mapa público).
La variable `ORIGENES_APP` del servidor trae esas tres por defecto (`capacitor://localhost,https://localhost,http://localhost`):
en Render **no hace falta definirla**. Solo se cambia si se cambia `server.androidScheme` o `server.iosScheme` en
`movil/capacitor.config.json`.

## Cómo se actualiza una app ya instalada

Desde la 6.9 no hay que volver a instalar el APK en cada versión:

1. Al abrir la app, y como mucho cada 6 horas, pregunta al servidor qué versión tiene (`/api/v1/app/version`).
2. Si es más nueva, baja en silencio un paquete con los archivos de la página (menos de 1 MB) y comprueba su huella.
3. Lo estrena **la próxima vez que se abre**, o al volver después de 20 minutos si no hay nada a medias. Nunca en medio de un reporte. Los
   reportes, «Mis reportes» y los que esperan internet siguen ahí.
4. Si la versión nueva no arranca en 15 segundos, el celular vuelve solo a la anterior y no la vuelve a intentar.

En **Ayuda**, abajo, se ve la versión y un botón para buscar otra. Sirve igual en Android y en iPhone.

El paquete lo arma el propio servidor con los archivos que ya publica la web, así la app y el servidor siempre quedan en la misma
versión. Solo hace falta que el servidor sepa su dirección pública: Render la pone sola; en un servidor propio se define
`URL_PUBLICA=https://…`. El complemento es [capacitor-updater](https://github.com/Cap-go/capacitor-updater), de código abierto, con su
servicio en la nube y sus estadísticas apagados (`movil/capacitor.config.json`).

**Cuándo sí hay que instalar de nuevo:** si cambia algo que va dentro del instalador (un permiso, un complemento). Entonces se sube
`app.instalador_minimo` en `configuracion.json` y la app ofrece el APK en Ayuda. Quien tiene una app anterior a la 6.9 también instala una
vez más.

### Un requisito de Google que viene

Google anunció que, desde 2027, Android pedirá en todo el mundo que las apps instaladas fuera de una tienda sean de un
[desarrollador verificado](https://developer.android.com/developer-verification). No obliga a publicar en Play Store, pero quien firme la
app (el Municipio) debe registrarse. Conviene hacerlo antes de repartirla.

## Paso a paso: compilar e instalar en Android desde Windows

No hace falta Android Studio ni nada instalado en el computador:

1. En GitHub, abre el repositorio → **Actions** → **Apps moviles** → **Run workflow**. En «Version donde dejar los archivos»
   escribe la etiqueta (por ejemplo `v6.2.0-beta`) o déjalo vacío. Pulsa **Run workflow**.
2. Espera a que el trabajo **android** termine en verde (unos 5 a 8 minutos).
3. Descarga el APK:
   - con etiqueta: en **Releases** → esa versión → `Urbanica-android.apk`;
   - sin etiqueta: en la ejecución terminada → **Artifacts** → `android-apk` (baja un .zip; el APK va dentro).
4. Pásalo al celular: por cable USB (cópialo a *Descargas*), por Google Drive o por correo.
5. En el celular, abre el archivo desde la app **Archivos** o **Descargas**. La primera vez Android pide permitir
   «Instalar apps desconocidas» para esa app (Archivos, Chrome o Drive): actívalo y vuelve atrás.
   En Xiaomi (HyperOS/MIUI) puede pedir además confirmar con la cuenta Mi o esperar unos segundos: es normal.
6. Toca **Instalar** y ábrela. La primera vez que reportes, acepta la ubicación «Mientras se usa la app».
7. Si ya tenías otra versión instalada y Android dice que el paquete está en conflicto, desinstala la anterior (pasa cuando no
   hay llave fija de firma; ver abajo).

Render gratis se duerme a los 15 minutos sin visitas: la primera acción después puede tardar hasta un minuto. Si no responde,
la app guarda el reporte en el celular y lo envía después.

### Firma de Android (para que cada versión se instale encima de la anterior)

**Importante:** sin llave fija, cada APK se firma con una llave nueva y Android obliga a desinstalar la anterior. Al desinstalar se
pierde el código del celular: «Mis reportes» queda vacío y se borran los reportes que esperaban internet (la app no hace copia de
seguridad, a propósito, para proteger esos datos). Con la llave fija, las versiones se instalan encima y no se pierde nada.

Sin secretos, cada compilación usa una llave nueva (para actualizar hay que desinstalar la anterior). Para una llave fija, una sola vez:

```
keytool -genkeypair -keystore mcs.keystore -alias mcs -keyalg RSA -keysize 3072 -validity 10000
# en PowerShell:  [Convert]::ToBase64String([IO.File]::ReadAllBytes("mcs.keystore")) | Set-Clipboard
```

y crear los secretos `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_CLAVE` y `ANDROID_KEY_ALIAS` (`mcs`). Guarda `mcs.keystore` fuera del repositorio.

## Cómo se instalan (entregables, sin tiendas)

El APK está probado por el equipo en Android. El paquete de iOS se compila en cada versión y se prueba al firmarlo; en iPhone la app se usa
desde Safari.

- **Android**: pasar el APK al celular (correo, Drive, cable) → abrirlo → permitir «instalar apps de origen desconocido» para esa app → Instalar.
- **iOS**: Apple no permite instalar apps sin firmar. Opciones: (1) firmar el `.ipa` con una cuenta de Apple gratuita usando
  [Sideloadly](https://sideloadly.io) o AltStore (dura 7 días); (2) abrir el proyecto de Xcode en una Mac, elegir el equipo (Apple ID)
  y correrlo en el iPhone; (3) sin firmar nada, usar la app web: Safari → Compartir → «Agregar a pantalla de inicio» (hace lo mismo).

## Gestos

La app instalada (APK, iPhone o agregada a la pantalla de inicio) tiene atajos con el dedo. Se pensaron para personas mayores: no hace
falta hacerlos rápido ni derechos, la pantalla acompaña al dedo, se cancelan regresándolo y ninguno envía ni borra nada.

| Gesto | Qué hace | El botón que hace lo mismo |
|---|---|---|
| Hacia abajo, desde el inicio de «Mis reportes» o «Ciudad» | Actualiza | Flecha circular, arriba a la derecha |
| A los lados | Pasa a la pestaña vecina; en medio de un reporte, vuelve al paso anterior | Barra de abajo y flecha «Atrás» |
| Una ventana de abajo, hacia abajo | La cierra | La X |
| Desde el borde izquierdo (iPhone) | Vuelve atrás | Flecha «Atrás» |

Se explican y se apagan en **Ayuda → Usar la app con el dedo**. En el navegador no hay gestos, ni en el formulario ni en el panel. Los
mapas sí se mueven con uno o dos dedos en todas partes.

## Permisos que pide

Ubicación **solo mientras se usa** (al tomar la ubicación de un reporte), cámara/fotos (solo si el participante agrega fotos) y, en
Android, vibración (un toque breve al completar un gesto). Nada en segundo plano. Los textos de cada permiso están en `movil/scripts/permisos.mjs`.

## Seguridad

- La app solo puede hablar con el servidor configurado (política de contenido dentro de la app) y el servidor solo acepta a la app
  (CORS) en las rutas del participante.
- No guarda contraseñas: usa la misma llave secreta del celular que la PWA.
- Compilación *release*, sin depuración por cable habilitada.

## Para desarrollar en tu computador (opcional)

Necesitas Node 24, y Android Studio (Android) o Xcode (iOS):

```
cd movil
npm ci
set MCS_SERVIDOR=https://NOMBRE.onrender.com        (Mac/Linux: export MCS_SERVIDOR=...)
node scripts/preparar.mjs
npx cap add android        (o ios)
node scripts/permisos.mjs
npx cap open android       (o ios)
```
