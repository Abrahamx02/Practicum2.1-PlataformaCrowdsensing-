# La documentacion que sale del codigo (diccionario de datos y especificacion de la API) debe estar al dia
import subprocess
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[2]


def test_diccionario_y_openapi_al_dia():
    r = subprocess.run([sys.executable, str(RAIZ / "scripts" / "generar_docs.py"), "--revisar"], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_cada_categoria_tiene_icono_y_color():
    import json
    config = json.loads((RAIZ / "configuracion.json").read_text(encoding="utf-8"))
    iconos = (RAIZ / "frontend" / "iconos.svg").read_text(encoding="utf-8")
    estilos = (RAIZ / "frontend" / "css" / "estilo.css").read_text(encoding="utf-8")
    for c in config["categorias"]:
        assert 'id="i-' + c["id"] + '"' in iconos, "falta el icono de " + c["id"]
        assert ".c-" + c["id"] + " {" in estilos, "falta el color de " + c["id"]
