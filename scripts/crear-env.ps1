# Crea el archivo .env para correr el proyecto en tu computador (Windows PowerShell). No necesita Python.
# Genera el secreto del servidor y una clave inicial para la primera cuenta de administrador, y pide la llave del mapa.
# Uso (desde la carpeta del proyecto):   powershell -ExecutionPolicy Bypass -File scripts\crear-env.ps1
# Opcional: -LlaveCarto "..."  -UsuarioAdmin "carlos"
param([string]$LlaveCarto = "", [string]$UsuarioAdmin = "admin")
$destino = Join-Path (Get-Location) ".env"
if (Test-Path $destino) { Write-Host ".env ya existe: no se toca (bórralo si quieres crearlo de nuevo)." -ForegroundColor Yellow; exit 0 }

function Nuevo-Secreto([int]$largo) {
    $bytes = New-Object byte[] $largo
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return ([Convert]::ToBase64String($bytes)).TrimEnd('=').Replace('+', 'A').Replace('/', 'B')
}

if (-not $LlaveCarto) { $LlaveCarto = (Read-Host "Pega tu llave de CARTO (Enter para dejarla vacia; el mapa usara OpenStreetMap)").Trim() }
$claveInicial = "Inicio-" + (Nuevo-Secreto 12)

$lineas = @(
    "# Archivo local: NO se sube a Git (esta en .gitignore).",
    "DATABASE_URL=postgresql://mcs:mcs@127.0.0.1:5433/mcs",
    "SECRETO_APP=$(Nuevo-Secreto 48)",
    "ADMIN_USUARIO=$($UsuarioAdmin.ToLower())",
    "ADMIN_CLAVE_INICIAL=$claveInicial",
    "CARTO_API_KEY=$LlaveCarto",
    "MAPA_RESPALDO_OSM=1",
    "# 1 solo porque en esta maquina el unico proxy posible es tu tunel de Cloudflare (el puerto solo abre en 127.0.0.1). Sin tunel, 0.",
    "CONFIAR_EN_PROXY=1"
)
# ASCII y sin BOM: con UTF-8 "con BOM" Docker Compose lee mal la primera linea.
[IO.File]::WriteAllLines($destino, $lineas, (New-Object Text.UTF8Encoding($false)))
Write-Host "Listo: .env creado." -ForegroundColor Green
Write-Host "Primera cuenta del panel:  usuario $($UsuarioAdmin.ToLower())  /  clave temporal $claveInicial" -ForegroundColor Cyan
Write-Host "Al entrar te pedira elegir tu propia contraseña. Despues puedes borrar ADMIN_CLAVE_INICIAL del .env."
