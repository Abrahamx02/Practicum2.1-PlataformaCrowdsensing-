# Enciende todo el proyecto en este computador con Docker y muestra dónde entrar. Lo llama iniciar.cmd (doble clic).
#   1. Revisa que Docker Desktop esté instalado y lo abre si está cerrado.
#   2. Si no hay archivo .env, lo crea con claves nuevas (scripts\crear-env.ps1).
#   3. Construye y enciende la base de datos, el servidor y el túnel HTTPS para celulares.
#   4. Espera a que responda, abre el panel en el navegador y muestra el enlace para celulares y la cuenta inicial.
# Opciones:  -SinTunel (solo en este computador)  -DatosDePrueba (carga ~260 reportes de prueba)  -SinPausa
param([switch]$SinTunel, [switch]$DatosDePrueba, [switch]$SinPausa)
$ErrorActionPreference = "Continue"
$raiz = Split-Path -Parent $PSScriptRoot
Set-Location $raiz
try { Start-Transcript -Path (Join-Path $raiz "ultimo-inicio.log") -Force | Out-Null } catch { }

function Titulo($texto) { Write-Host ""; Write-Host "== $texto" -ForegroundColor Cyan }
function Fin($codigo) { try { Stop-Transcript | Out-Null } catch { }; if (-not $SinPausa) { Read-Host "Enter para cerrar esta ventana (el sistema sigue encendido)" | Out-Null }; exit $codigo }

Titulo "Urbánica: encendiendo en este computador"

# 1. Docker
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Host "No encuentro Docker. Instala Docker Desktop (gratis) y vuelve a abrir este archivo." -ForegroundColor Red
    Start-Process "https://www.docker.com/products/docker-desktop/"
    Fin 1
}
# por cmd: asi el aviso normal de "Docker apagado" no sale como error rojo
cmd /c "docker info >nul 2>&1"
if ($LASTEXITCODE -ne 0) {
    $exe = Join-Path $env:ProgramFiles "Docker\Docker\Docker Desktop.exe"
    if (Test-Path $exe) { Write-Host "Abriendo Docker Desktop (la primera vez tarda un poco)..."; Start-Process $exe }
    $listo = $false
    for ($i = 0; $i -lt 90; $i++) { Start-Sleep -Seconds 3; cmd /c "docker info >nul 2>&1"; if ($LASTEXITCODE -eq 0) { $listo = $true; break } }
    if (-not $listo) { Write-Host "Docker Desktop no terminó de arrancar. Ábrelo a mano, espera a que diga 'Engine running' y vuelve a intentar." -ForegroundColor Red; Fin 1 }
}
Write-Host "Docker listo."

# 2. Claves de este computador
if (-not (Test-Path (Join-Path $raiz ".env"))) {
    Titulo "Primera vez: creando claves nuevas (.env)"
    & (Join-Path $PSScriptRoot "crear-env.ps1") -SinPreguntas
}
$variables = @{}
Get-Content (Join-Path $raiz ".env") | Where-Object { $_ -match '^\s*([A-Z_]+)=(.*)$' } | ForEach-Object { $variables[$Matches[1]] = $Matches[2] }

# 3. Encender (la primera vez descarga las imágenes y construye: unos minutos)
Titulo "Encendiendo base de datos, servidor$(if (-not $SinTunel) { ' y túnel para celulares' })"
$perfil = @(); if (-not $SinTunel) { $perfil = @("--profile", "celulares") }
docker compose @perfil up -d --build
if ($LASTEXITCODE -ne 0) { Write-Host "No se pudo encender. Revisa el mensaje de arriba (¿otro programa usa el puerto 8000 o 5433?)." -ForegroundColor Red; Fin 1 }

# 4. Esperar a que responda
Write-Host "Esperando a que el servidor responda..."
$arriba = $false
for ($i = 0; $i -lt 90; $i++) {
    $r = (& curl.exe -s -m 3 "http://127.0.0.1:8000/api/v1/salud?base=1" 2>$null) -join ""
    if ($r -match '"base_de_datos":"ok"') { $arriba = $true; break }
    Start-Sleep -Seconds 2
}
if (-not $arriba) { Write-Host "El servidor no respondió a tiempo. Mira los registros con: docker compose logs servidor" -ForegroundColor Red; Fin 1 }

if ($DatosDePrueba) {
    Titulo "Cargando datos de prueba"
    docker compose exec -T servidor python scripts/datos_de_prueba.py
}

$enlace = ""
if (-not $SinTunel) {
    for ($i = 0; $i -lt 25; $i++) {
        $registro = (docker compose logs tunel 2>&1) -join "`n"
        $m = [regex]::Matches($registro, 'https://(?!api\.)[a-z0-9-]+\.trycloudflare\.com')
        if ($m.Count -gt 0) { $enlace = $m[$m.Count - 1].Value; break }
        Start-Sleep -Seconds 2
    }
}

Titulo "Listo"
Write-Host "App del ciudadano (este computador):  http://localhost:8000"
Write-Host "Panel del equipo:                     http://localhost:8000/panel/"
Write-Host "Mapa público de transparencia:        http://localhost:8000/mapa/"
if ($enlace) {
    Write-Host "Para celulares (HTTPS, con GPS):      $enlace" -ForegroundColor Green
    Write-Host "  En el panel, el botón 'Celulares' muestra este enlace con un código QR. Cambia cada vez que se enciende."
} elseif (-not $SinTunel) {
    Write-Host "Enlace para celulares: todavía no aparece (¿sin internet?). Ver: docker compose logs tunel" -ForegroundColor Yellow
}
if ($variables["ADMIN_CLAVE_INICIAL"]) {
    Write-Host ""
    Write-Host "Primera cuenta del panel: usuario $($variables['ADMIN_USUARIO'])  /  clave temporal $($variables['ADMIN_CLAVE_INICIAL'])" -ForegroundColor Cyan
    Write-Host "  (solo sirve la primera vez; después usa la contraseña que elegiste)"
}
Write-Host ""
Write-Host "Para apagar: detener.cmd   ·   Los datos se guardan en Docker hasta que borres el volumen."
Start-Process "http://localhost:8000/panel/"
Fin 0
