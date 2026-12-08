# Apps de Android e iOS

Las apps son la misma app del participante (la PWA) empaquetada con **Capacitor 9**. Incluyen sus archivos dentro del celular (abren
sin internet) y hablan con el servidor público por HTTPS. El panel del equipo **no** va dentro de las apps.

## Cómo se generan (sin instalar nada)

El flujo `.github/workflows/apps.yml` compila en los servidores de GitHub:

| Plataforma | Archivo | Cómo |
|---|---|---|
| Android | `Observatorio-Loja-android.apk` | `assembleRelease` firmado (instalable en cualquier Android 7 o superior) |
| iOS | `Observatorio-Loja-ios-sin-firmar.ipa` y el proyecto de Xcode | `xcodebuild` en macOS, sin firma (Apple exige firmar con una cuenta de Apple) |

Se ejecuta solo al publicar una versión (etiqueta `v*`) y deja los archivos en la página de la versión (**Releases**). También se puede
lanzar a mano: **Actions → Apps moviles → Run workflow** (con la etiqueta en la que se quieren dejar los archivos).

Antes de compilar hay que decirle a qué servidor hablar: **Settings → Secrets and variables → Actions → Variables** → `MCS_SERVIDOR` =
`https://NOMBRE.onrender.com`. Si no existe, se usa `https://mcs-loja.onrender.com`.

### Firma de Android (para que cada versión se instale encima de la anterior)

Sin secretos, cada compilación usa una llave nueva (para actualizar hay que desinstalar la anterior). Para una llave fija, una sola vez:

```
keytool -genkeypair -keystore mcs.keystore -alias mcs -keyalg RSA -keysize 3072 -validity 10000
# en PowerShell:  [Convert]::ToBase64String([IO.File]::ReadAllBytes("mcs.keystore")) | Set-Clipboard
```

y crear los secretos `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_CLAVE` y `ANDROID_KEY_ALIAS` (`mcs`). Guarda `mcs.keystore` fuera del repositorio.

## Cómo se instalan (entregables, sin tiendas)

- **Android**: pasar el APK al celular (correo, Drive, cable) → abrirlo → permitir «instalar apps de origen desconocido» para esa app → Instalar.
- **iOS**: Apple no permite instalar apps sin firmar. Opciones: (1) firmar el `.ipa` con una cuenta de Apple gratuita usando
  [Sideloadly](https://sideloadly.io) o AltStore (dura 7 días); (2) abrir el proyecto de Xcode en una Mac, elegir el equipo (Apple ID)
  y correrlo en el iPhone; (3) en el piloto, usar la PWA: Safari → Compartir → «Agregar a pantalla de inicio» (hace lo mismo).

## Permisos que pide

Ubicación **solo mientras se usa** (al tomar la ubicación de un reporte) y cámara/fotos (solo si el participante agrega fotos). Nada en
segundo plano. Los textos de cada permiso están en `movil/scripts/permisos.mjs`.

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
