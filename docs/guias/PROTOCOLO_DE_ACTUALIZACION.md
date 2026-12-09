# Qué hacer cuando llega una versión nueva del proyecto

Cada versión nueva trae su entrada en `CHANGELOG.md` (qué cambia, qué debes hacer, qué se rompe). **No hay scripts de actualización:**
la versión nueva entra por Git, como cualquier cambio, y así no se pisa nada de lo tuyo (`.env`, bitácora, datos).

## Pasos (en la carpeta del proyecto)

```
git checkout main
git pull
git checkout -b chore/actualizacion-X.Y.Z
```

Copia los archivos de la versión nueva encima de la carpeta, **sin tocar `.env` ni `.git`** (en Windows:
`robocopy ORIGEN . /E /XD .git /XF .env`), y revisa qué cambió:

```
git status
git diff --stat
```

Después:

```
docker compose up --build -d          (las migraciones nuevas se aplican solas al encender)
python -m pytest -q                   (y  npm test )
```

En el panel (administrador): **Sistema → Seguridad** no debe mostrar alertas. Luego:

```
git add -A
git commit -m "chore: actualiza a la version X.Y.Z"
git push -u origin chore/actualizacion-X.Y.Z
gh pr create --fill --base main
```

Otra persona revisa el Pull Request, se espera la marca verde y se une. Después:

```
git checkout main
git pull
git tag vX.Y.Z
git push --tags
```

## Qué nunca se sobrescribe
`.env`, `venv/`, `.git/`, `README.md`, `docs/proyecto/BITACORA.md` y `docs/guias/PRUEBAS_EN_CELULARES.md` (son del equipo).

## Si algo falla
| Situación | Qué hacer |
|---|---|
| Las pruebas o la revisión de seguridad fallan | No hagas commit. Lee el mensaje; si no lo entiendes, pásalo con el nombre de la versión. |
| Quieres volver atrás antes de commit | `git checkout .` descarta los cambios sin commit (los archivos nuevos se borran con `git clean -fd`). |
| Ya hiciste commit y quieres deshacerlo | `git reset --soft HEAD~1` (conserva los cambios) o cierra el Pull Request sin unir. |
| Cambió la base de datos | Las migraciones se aplican al encender y solo agregan; nunca borran datos (se revisan antes de entregarse). |
| El servidor ya publicado | Se actualiza solo cuando unes el Pull Request a `main` (Render vuelve a publicar). Revisa `/api/v1/salud`. |

## Reglas de este protocolo
1. Una versión nueva **siempre** entra por rama y Pull Request, nunca directo a `main`.
2. Antes de unir: pruebas sin fallas, revisión de seguridad sin alertas y el CI en verde.
3. El piloto en marcha **no se actualiza** salvo errores graves (el contrato de datos no cambia desde el 10 de diciembre).
4. Si dos personas actualizan a la vez, solo una crea la rama; la otra espera a que se una y hace `git pull`.
