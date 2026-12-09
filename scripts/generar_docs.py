"""Regenera la documentacion que sale del codigo: el diccionario de datos y la especificacion de la API.

    python scripts/generar_docs.py            # escribe docs/tecnico/DICCIONARIO_DE_DATOS.md y docs/tecnico/openapi.json
    python scripts/generar_docs.py --revisar  # solo revisa que esten al dia (lo usa la prueba test_documentacion.py)

No necesita base de datos: solo importa la aplicacion.
"""
import json
import os
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, RAIZ)
os.environ.setdefault("SECRETO_APP", "solo-para-generar-la-documentacion-0123456789")
os.environ.setdefault("DATABASE_URL", "postgresql://nadie@127.0.0.1:1/nada")

DICCIONARIO = os.path.join(RAIZ, "docs", "tecnico", "DICCIONARIO_DE_DATOS.md")
OPENAPI = os.path.join(RAIZ, "docs", "tecnico", "openapi.json")


def contenidos():
    from backend import diccionario
    from backend.main import app
    return {DICCIONARIO: diccionario.a_markdown(), OPENAPI: json.dumps(app.openapi(), ensure_ascii=False, indent=2) + "\n"}


def main():
    revisar = "--revisar" in sys.argv
    viejos = []
    for ruta, texto in contenidos().items():
        actual = open(ruta, encoding="utf-8").read() if os.path.exists(ruta) else ""
        if actual != texto:
            viejos.append(os.path.relpath(ruta, RAIZ))
            if not revisar:
                open(ruta, "w", encoding="utf-8").write(texto)
    if revisar and viejos:
        print("Desactualizado: " + ", ".join(viejos) + ". Ejecuta: python scripts/generar_docs.py")
        sys.exit(1)
    print("Al día." if not viejos else "Actualizado: " + ", ".join(viejos))


if __name__ == "__main__":
    main()
