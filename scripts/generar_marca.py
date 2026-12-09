# Genera el logo y los iconos de Urbánica (web, Android e iOS) desde un solo dibujo.
# Uso: python scripts/generar_marca.py <carpeta_salida>   (necesita playwright y Chrome; usa la letra Inter Display si está instalada)
# Copia el resultado a frontend/ (icono-*.png, logo-marca.svg) y a movil/recursos/.
#
# El dibujo: una «U» geométrica con tres alturas escalonadas (la torre, la persona y la ciudad pequeña) y un punto
# amarillo dentro, que es el ciudadano y su reporte: la ciudad que sostiene a su gente. Fondo verde Urbánica en degradado.
import asyncio
import os
import sys
from playwright.async_api import async_playwright

VERDE_1, VERDE_2, PUNTO, CLARO, NOCHE = "#1db882", "#0a7a58", "#ffc21a", "#f2f2f5", "#000000"
U = "M15 9.5H25V36.5A7 7 0 0 0 39 36.5V23.5H49V36.5A17 17 0 0 1 15 36.5Z"


def marca(blanco="#fff"):
    return f'<path d="{U}" fill="{blanco}"/><circle cx="32" cy="19.5" r="4.6" fill="{PUNTO}"/>'


def degradado(i="g"):
    return (f'<defs><linearGradient id="{i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{VERDE_1}"/>'
            f'<stop offset="1" stop-color="{VERDE_2}"/></linearGradient></defs>')


def icono(escala=1.0, radio=14.3, fondo=True):
    """La marca centrada en un cuadrado de 64. radio=0 deja el cuadrado sin esquinas (los sistemas ponen su propia forma)."""
    cuerpo = f'<g transform="translate({32*(1-escala)} {32*(1-escala)}) scale({escala})">{marca()}</g>'
    caja = (degradado() + f'<rect width="64" height="64" rx="{radio}" fill="url(#g)"/>') if fondo else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{caja}{cuerpo}</svg>'


def splash(fondo, texto, sub):
    letra = "Inter Display, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732">{degradado()}<rect width="2732" height="2732" fill="{fondo}"/>'
            f'<g transform="translate(1126 900) scale(7.5)"><rect width="64" height="64" rx="14.3" fill="url(#g)"/>{marca()}</g>'
            f'<text x="1366" y="1620" text-anchor="middle" font-family="{letra}" font-weight="700" font-size="150" letter-spacing="-4" fill="{texto}">Urbánica</text>'
            f'<text x="1366" y="1720" text-anchor="middle" font-family="{letra}" font-weight="500" font-size="50" letter-spacing="2" fill="{sub}">Loja · reportes ciudadanos</text></svg>')


SALIDAS = {
    "icono-192.png": (icono(radio=0), 192), "icono-512.png": (icono(radio=0), 512),
    "icono-maskable-512.png": (icono(escala=0.72, radio=0), 512),
    "icon-only.png": (icono(radio=0), 1024),
    "icon-background.png": (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">{degradado()}<rect width="64" height="64" fill="url(#g)"/></svg>', 1024),
    "icon-foreground.png": (icono(escala=0.62, fondo=False), 1024),
    "splash.png": (splash(CLARO, "#1d1d1f", "#6e6e73"), 2732),
    "splash-dark.png": (splash(NOCHE, "#f5f5f7", "#98989f"), 2732),
}


async def main(destino):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
        for nombre, (svg, lado) in SALIDAS.items():
            pg = await b.new_page(viewport={"width": lado, "height": lado})
            await pg.set_content(f'<html><body style="margin:0;background:transparent">{svg.replace("<svg ", f"<svg width=\"{lado}\" height=\"{lado}\" ", 1)}</body></html>')
            await pg.screenshot(path=f"{destino}/{nombre}", omit_background=True)
            await pg.close()
        await b.close()
    # el favicon y el logo vectorial (con esquinas redondeadas, como un icono de app)
    open(f"{destino}/logo-marca.svg", "w").write(icono().replace('<svg ', '<svg role="img" aria-label="Urbánica" ', 1))


asyncio.run(main(sys.argv[1]))
