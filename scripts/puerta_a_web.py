"""Pasa los dibujos de escena_puerta.py a los archivos que usa la pagina (frontend/panel/puerta/).

    python scripts/puerta_a_web.py carpeta_con_los_dibujos

Necesita en esa carpeta: <cielo>.png y <cielo>-cielo.png de los siete cielos, mascara.png y .json, y autos-<luz>.png y .json (dia,
nublado, naranja y noche). Necesita: pip install pillow numpy opencv-python-headless
"""
import json
import os
import sys

import cv2
import numpy as np
from PIL import Image

ENTRA, SALE = sys.argv[1], os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "frontend", "panel", "puerta")
if len(sys.argv) > 2:
    SALE = sys.argv[2]
os.makedirs(SALE, exist_ok=True)
CON_LUCES = {"limpio", "naranja", "violeta", "noche", "noche-nublada"}


def revela(im, luces, suelo=None):
    """Como en el lente de una camara: las luces fuertes se derraman un poco alrededor, y un punto mas de color y contraste."""
    a = im.astype(np.float32) / 255
    chico = cv2.resize(a, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA)
    fuerte = np.clip(chico - (.60 if luces else .86), 0, 1) * (2.2 if luces else 1.0)
    if suelo is not None:                                    # el cielo ya trae su propio brillo
        fuerte *= 1 - cv2.resize(suelo, (chico.shape[1], chico.shape[0]), interpolation=cv2.INTER_AREA)[..., None] * (1.0 if luces else .85)
    brillo = cv2.GaussianBlur(fuerte, (0, 0), 3) * .55 + cv2.GaussianBlur(fuerte, (0, 0), 14) * (.75 if luces else .25)
    brillo = cv2.resize(brillo, (a.shape[1], a.shape[0]), interpolation=cv2.INTER_LINEAR)
    a = 1 - (1 - a) * (1 - np.clip(brillo, 0, 1))
    gris = a @ np.array([.299, .587, .114], np.float32); a = gris[..., None] + (a - gris[..., None]) * (1.12 if luces else 1.16)
    a = np.clip(a, 0, 1); a = a + .10 * (a - .5) * (1 - np.abs(2 * a - 1))
    return (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)


def guarda(im, nombre, calidad, **k):
    ruta = os.path.join(SALE, nombre + ".webp"); im.save(ruta, "WEBP", quality=calidad, method=6, **k); print(nombre, im.size, os.path.getsize(ruta) // 1024, "KB")


datos = json.load(open(os.path.join(ENTRA, "mascara.json")))
m = Image.open(os.path.join(ENTRA, "mascara.png")).convert("RGB"); ancho = m.width // 2; k = 900 / ancho
partes = [m.crop((x, 0, x + ancho, m.height)).resize((900, round(m.height * k)), Image.LANCZOS) for x in (0, ancho)]
doble = Image.new("RGB", (1800, partes[0].height)); doble.paste(partes[0], (0, 0)); doble.paste(partes[1], (900, 0)); guarda(doble, "mascara", 90)
cielo_ = np.asarray(m.crop((ancho, 0, 2 * ancho, m.height)).convert("L"), np.float32) / 255
# los aerogeneradores que quedan detras de la torre no se dibujan
visible = lambda x, y: cielo_[max(0, int(y) - 9):int(y) + 4, max(0, int(x) - 9):int(x) + 10].mean() > .38 if 0 < x < ancho else False
datos["ejes"] = [e for e in datos["ejes"] if visible(*e)]
for c in ("dia", "nublado", "limpio", "naranja", "violeta", "noche", "noche-nublada"):
    if not os.path.exists(os.path.join(ENTRA, c + ".png")):
        continue
    luces = c in CON_LUCES
    todo = Image.fromarray(revela(np.asarray(Image.open(os.path.join(ENTRA, c + ".png")).convert("RGB")), luces, cielo_))
    for recorte, final, tam, q in (("alto", "", None, 80), ("ancho", "-ancho", (1170, 980), 78)):
        x, y, w, h = datos["recortes"][recorte]; i = todo.crop((x, y, x + w, y + h)); guarda(i.resize(tam, Image.LANCZOS) if tam else i, c + final, q)
    solo = Image.fromarray(revela(np.asarray(Image.open(os.path.join(ENTRA, c + "-cielo.png")).convert("RGB")), luces, np.ones_like(cielo_)))
    guarda(solo if c == "noche" else solo.resize((1100, 1008), Image.LANCZOS), c + "-cielo", 78)
datos["autos"] = {}
for luz in ("dia", "nublado", "naranja", "noche"):
    ruta = os.path.join(ENTRA, "autos-" + luz)
    if os.path.exists(ruta + ".json"):
        d = json.load(open(ruta + ".json")); datos["via"] = d.pop("via"); datos["autos"][luz] = d
        guarda(Image.open(ruta + ".png"), "autos-" + luz, 80, alpha_quality=85)
json.dump(datos, open(os.path.join(SALE, "datos.json"), "w"), separators=(",", ":"))
