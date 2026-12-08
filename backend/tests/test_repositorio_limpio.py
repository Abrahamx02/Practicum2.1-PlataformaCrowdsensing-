# Guardia para GitHub: el repositorio publico NO puede llevar claves, cadenas de conexion, llaves de mapa, rutas personales,
# archivos de datos ni respaldos. Si alguien lo intenta, esta prueba falla (y el CI de GitHub tambien).
import os
import re

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SALTAR = {".git", "node_modules", "venv", "__pycache__", ".pytest_cache"}
PROHIBIDOS_POR_NOMBRE = re.compile(r"(^\.env$|\.env\.[a-z]+$(?<!\.example)|\.(zip|dump|sql\.gz|pem|key|pfx|sqlite3?|db)$)", re.I)
PERMITIDOS = {".env.example"}
PATRONES = {
    "cadena de conexion con contrasena real": re.compile(r"postgres(?:ql)?://[^:\s/@]+:(?!contrasena|password|clave|mcs@|mcs\b|xxx|\*|<|\$|TU_)[^@\s]{4,}@(?!localhost|127\.0\.0\.1|db\b|HOST)", re.I),
    "llave privada": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "token de GitHub": re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"),
    "llave de AWS": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "llave de mapa en una URL": re.compile(r"[?&]key=[A-Za-z0-9_-]{16,}"),
    "llave de CARTO escrita": re.compile(r"CARTO_API_KEY[ \t]*=[ \t]*[A-Za-z0-9_-]{12,}"),
    "ruta personal de Windows": re.compile(r"[A-Za-z]:\\Users\\(?!usuario|tu_usuario|<)[A-Za-z0-9_.-]+", re.I),
}
# el LEEME y PENDIENTES (con rutas y datos personales) viven FUERA de esta carpeta, en el paquete personal; aqui no deben existir
NO_DEBEN_EXISTIR = ["00_LEEME_PRIMERO.md", "PENDIENTES.md", "Documentos", "analisis", "tareas.py", "verificar.py"]


def _archivos():
    for carpeta, dirs, nombres in os.walk(RAIZ):
        dirs[:] = [d for d in dirs if d not in SALTAR]
        for nombre in nombres:
            yield os.path.join(carpeta, nombre), nombre


def test_no_hay_archivos_de_secretos_ni_de_datos():
    malos = [os.path.relpath(r, RAIZ) for r, n in _archivos() if n not in PERMITIDOS and PROHIBIDOS_POR_NOMBRE.search(n)]
    assert not malos, "No deben ir a GitHub: " + ", ".join(malos)


def test_ningun_archivo_de_texto_lleva_claves_ni_rutas_personales():
    encontrados = []
    for ruta, nombre in _archivos():
        if os.path.getsize(ruta) > 2_000_000 or nombre.endswith((".docx", ".png", ".jpg", ".ico", ".woff2", ".pdf")) or nombre == "test_repositorio_limpio.py":
            continue
        try:
            texto = open(ruta, encoding="utf-8").read()
        except (UnicodeDecodeError, OSError):
            continue
        for que, patron in PATRONES.items():
            if patron.search(texto):
                encontrados.append(os.path.relpath(ruta, RAIZ) + ": " + que)
    assert not encontrados, "Datos sensibles en el repositorio: " + "; ".join(encontrados)


def test_lo_personal_no_esta_en_el_repositorio():
    sobran = [n for n in NO_DEBEN_EXISTIR if os.path.exists(os.path.join(RAIZ, n))]
    assert not sobran, "Solo van en el paquete personal: " + ", ".join(sobran)
