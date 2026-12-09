# Genera el logo y los iconos (web, Android e iOS) desde un solo dibujo. Uso: python scripts/generar_marca.py <carpeta_salida>
# Necesita playwright y Chrome. Copia el resultado a frontend/ (icono-*.png, logo-marca.svg) y a movil/recursos/.
# El dibujo: un pin de mapa con tres manzanas de ciudad y un punto amarillo (el reporte). Colores: tinta, senal y papel.
import asyncio
import os
import sys
from playwright.async_api import async_playwright
INK, Y, P, NOCHE = "#0e2f33", "#ffc21a", "#f5f3ec", "#0b1517"
def marca(pin, hueco, punto):
    return (f'<path d="M32 60C20 47 11 37 11 26.5a21 21 0 0 1 42 0C53 37 44 47 32 60Z" fill="{pin}"/>'
            f'<rect x="20.5" y="14.5" width="10" height="10" rx="2.2" fill="{hueco}"/><rect x="33.5" y="14.5" width="10" height="10" rx="2.2" fill="{hueco}"/>'
            f'<rect x="20.5" y="27.5" width="10" height="10" rx="2.2" fill="{hueco}"/><circle cx="38.5" cy="32.5" r="5.6" fill="{punto}"/>')
def icono(fondo=INK, escala=0.78, radio=14):
    """El pin centrado en un cuadrado de 64; escala = cuanto del cuadrado ocupa; fondo=None deja el fondo transparente."""
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">' + (f'<rect width="64" height="64" rx="{radio}" fill="{fondo}"/>' if fondo else "") +
            f'<g transform="translate({32*(1-escala)} {32*(1-escala)+1.2}) scale({escala})">{marca(P if fondo else INK, fondo or P, Y)}</g></svg>')
SALIDAS = {
  "icono-192.png": (icono(radio=0), 192), "icono-512.png": (icono(radio=0), 512), "icono-maskable-512.png": (icono(escala=0.6, radio=0), 512),
  "icon-only.png": (icono(radio=0), 1024), "icon-background.png": (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="{INK}"/></svg>', 1024),
  "icon-foreground.png": (icono(fondo=None, escala=0.5).replace(f'fill="{P}"/><rect', f'fill="{INK}"/><rect').replace(INK, P, 1), 1024),
}
def splash(fondo, pin, hueco, texto, sub):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2732 2732"><rect width="2732" height="2732" fill="{fondo}"/>'
            f'<g transform="translate(1166 1020) scale(6.25)">{marca(pin, hueco, Y)}</g>'
            f'<text x="1366" y="1560" text-anchor="middle" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif" font-weight="800" font-size="112" letter-spacing="-3" fill="{texto}">Observatorio Loja</text>'
            f'<text x="1366" y="1650" text-anchor="middle" font-family="Segoe UI, Roboto, Helvetica, Arial, sans-serif" font-weight="600" font-size="46" letter-spacing="10" fill="{sub}">REPORTES CIUDADANOS</text></svg>')
SALIDAS["splash.png"] = (splash(P, INK, P, INK, "#56625e"), 2732)
SALIDAS["splash-dark.png"] = (splash(NOCHE, P, NOCHE, P, "#9eb0ab"), 2732)
async def main(destino):
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME") or None, args=["--no-sandbox"])
        for nombre, (svg, lado) in SALIDAS.items():
            pg = await b.new_page(viewport={"width": lado, "height": lado})
            await pg.set_content(f'<html><body style="margin:0;background:transparent">{svg.replace("<svg ", f"<svg width=\"{lado}\" height=\"{lado}\" ")}</body></html>')
            await pg.screenshot(path=f"{destino}/{nombre}", omit_background=True)
            await pg.close()
        await b.close()
    # el favicon y el logo vectorial
    open(f"{destino}/logo-marca.svg", "w").write(icono().replace('<svg ', '<svg role="img" aria-label="Observatorio Loja" '))
asyncio.run(main(sys.argv[1]))
