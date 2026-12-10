# Genera el logo y los iconos de Urbánica (web, Android e iOS) desde un solo dibujo.
# Uso: python scripts/generar_marca.py <carpeta_salida>   (necesita playwright y Chrome; usa frontend/fuentes/overpass.woff2)
# Copia el resultado a frontend/ (icono-*.png, logo-marca.svg) y a movil/recursos/.
#
# El dibujo: una «U» geométrica con tres alturas escalonadas (la torre, la persona y la ciudad pequeña) y un punto
# dentro, que es el ciudadano y su reporte. Colores de la señalética vial: asfalto sobre amarillo de señal, sin degradados.
import asyncio
import os
import sys
from playwright.async_api import async_playwright

SENAL, ASFALTO, CLARO, NOCHE = "#f2b705", "#1a2229", "#eceff1", "#12171b"
FUENTE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "frontend", "fuentes", "overpass.woff2")
U = "M15 9.5H25V36.5A7 7 0 0 0 39 36.5V23.5H49V36.5A17 17 0 0 1 15 36.5Z"


def marca(color=ASFALTO):
    return f'<path d="{U}" fill="{color}"/><circle cx="32" cy="19.5" r="4.6" fill="{color}"/>'



def icono(escala=1.0, radio=14.3, fondo=True):
    """La marca centrada en un cuadrado de 64. radio=0 deja el cuadrado sin esquinas (los sistemas ponen su propia forma)."""
    cuerpo = f'<g transform="translate({32*(1-escala)} {32*(1-escala)}) scale({escala})">{marca()}</g>'
    caja = f'<rect width="64" height="64" rx="{radio}" fill="{SENAL}"/>' if fondo else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{caja}{cuerpo}</svg>'


def splash(fondo, texto, sub):
    letra = "Overpass, Segoe UI, Roboto, Arial, sans-serif"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="{fondo}"/>'
            f'<g transform="translate(1126 900) scale(7.5)"><rect width="64" height="64" rx="14.3" fill="{SENAL}"/>{marca()}</g>'
            f'<text x="1366" y="1620" text-anchor="middle" font-family="{letra}" font-weight="800" font-size="150" letter-spacing="-1" fill="{texto}">Urbánica</text>'
            f'<text x="1366" y="1720" text-anchor="middle" font-family="{letra}" font-weight="500" font-size="54" fill="{sub}">Reportes ciudadanos de Loja</text></svg>')


SALIDAS = {
    "icono-192.png": (icono(radio=0), 192), "icono-512.png": (icono(radio=0), 512),
    "icono-maskable-512.png": (icono(escala=0.72, radio=0), 512),
    "icon-only.png": (icono(radio=0), 1024),
    "icon-background.png": (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="{SENAL}"/></svg>', 1024),
    "icon-foreground.png": (icono(escala=0.62, fondo=False), 1024),
    "splash.png": (splash(CLARO, ASFALTO, "#57626c"), 2732),
    "splash-dark.png": (splash(NOCHE, "#eef1f3", "#9aa5ae"), 2732),
}


async def main(destino):
    import base64
    letra64 = base64.b64encode(open(FUENTE, "rb").read()).decode()
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
        for nombre, (svg, lado) in SALIDAS.items():
            pg = await b.new_page(viewport={"width": lado, "height": lado})
            await pg.set_content(f'<html><head><style>@font-face{{font-family:Overpass;src:url(data:font/woff2;base64,{letra64});font-weight:100 900}}</style></head><body style="margin:0;background:transparent">{svg.replace("<svg ", f"<svg width=\"{lado}\" height=\"{lado}\" ", 1)}</body></html>')
            await pg.evaluate("document.fonts.ready")
            await pg.screenshot(path=f"{destino}/{nombre}", omit_background=True)
            await pg.close()
        await b.close()
    # el favicon y el logo vectorial (con esquinas redondeadas, como un icono de app)
    open(f"{destino}/logo-marca.svg", "w").write(icono().replace('<svg ', '<svg role="img" aria-label="Urbánica" ', 1))


asyncio.run(main(sys.argv[1]))
