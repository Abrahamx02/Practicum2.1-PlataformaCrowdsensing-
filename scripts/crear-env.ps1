# Crea el archivo .env para correr el proyecto en este computador. No necesita Python.
# Genera claves nuevas y al azar: el secreto del servidor, la clave de la base de datos y una clave temporal para la primera
# cuenta de administrador. Cada computador tiene las suyas; ninguna se sube a GitHub (.env esta en .gitignore).
#
# Uso (desde la carpeta del proyecto):   powershell -ExecutionPolicy Bypass -File scripts\crear-env.ps1
# Opciones: -LlaveCarto "..."  -UsuarioAdmin "carlos"  -SinPreguntas (no pide la llave del mapa; la usa iniciar.cmd)
param([string]$LlaveCarto = "", [string]$UsuarioAdmin = "admin", [switch]$SinPreguntas)
$destino = Join-Path (Get-Location) ".env"
if (Test-Path $destino) { Write-Host ".env ya existe: no se toca (bórralo si quieres claves nuevas; la base de datos guardada seguirá con la clave anterior)." -ForegroundColor Yellow; exit 0 }

# letras y números al azar con el generador criptográfico de Windows (sin símbolos raros: así no hay que escaparlos)
function Nuevo-Secreto([int]$largo) {
    $abc = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
    $bytes = New-Object byte[] $largo
    [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    return -join ($bytes | ForEach-Object { $abc[$_ % $abc.Length] })
}

if (-not $LlaveCarto -and -not $SinPreguntas) { $LlaveCarto = (Read-Host "Pega tu llave de CARTO (Enter para dejarla vacía; el mapa usará OpenStreetMap)").Trim() }
$claveBase = Nuevo-Secreto 24
$claveInicial = "Loja-" + (Nuevo-Secreto 4) + "-" + (Nuevo-Secreto 4) + "-" + (Nuevo-Secreto 4)

$lineas = @(
    "# Archivo local de este computador: NO se sube a Git (esta en .gitignore). Creado el $(Get-Date -Format 'yyyy-MM-dd HH:mm').",
    "# Clave de la base de datos de Docker (solo se usa la primera vez que se crea la base).",
    "CLAVE_BASE=$claveBase",
    "# Para correr el servidor con Python fuera de Docker (la base sigue en Docker, puerto 5433):",
    "DATABASE_URL=postgresql://mcs:$claveBase@127.0.0.1:5433/mcs",
    "# Firma las sesiones del panel y los seudonimos de los participantes. Si cambia, se cierran todas las sesiones.",
    "SECRETO_APP=$(Nuevo-Secreto 48)",
    "# Primera cuenta del panel (solo se crea si la base no tiene ninguna). Al entrar se pide elegir una clave propia.",
    "ADMIN_USUARIO=$($UsuarioAdmin.ToLower())",
    "ADMIN_CLAVE_INICIAL=$claveInicial",
    "CARTO_API_KEY=$LlaveCarto",
    "MAPA_RESPALDO_OSM=1",
    "CONFIAR_EN_PROXY=1"
)
# ASCII y sin BOM: con UTF-8 "con BOM" Docker Compose lee mal la primera linea.
[IO.File]::WriteAllLines($destino, $lineas, (New-Object Text.UTF8Encoding($false)))
Write-Host "Listo: .env creado con claves nuevas." -ForegroundColor Green
Write-Host "Primera cuenta del panel:  usuario $($UsuarioAdmin.ToLower())  /  clave temporal $claveInicial" -ForegroundColor Cyan
Write-Host "Al entrar te pedirá elegir tu propia contraseña (12 caracteres o más)."
