"""La Puerta de la Ciudad de Loja en 3D, para la entrada del panel (frontend/panel/puerta/).

Dibujo propio: todo se construye aqui con geometria y materiales, sin fotos ni modelos de otros. Hay siete cielos: dia, nublado, limpio,
naranja, violeta, noche y noche-nublada («limpio», «naranja» y «violeta» son los atardeceres que mas se ven en Loja). Necesita Blender
como modulo de Python:

    pip install bpy pillow
    python scripts/escena_puerta.py naranja completo carpeta/naranja.png        la escena y, aparte, su cielo (naranja-cielo.png)
    python scripts/escena_puerta.py dia mascara carpeta/mascara.png             que se mueve en cada punto, y donde estan reloj y aspas
    python scripts/escena_puerta.py dia autos carpeta/autos-dia.png 60 20       los autos vistos desde cada punto de la via

Al final se puede agregar el tamaño en % y las muestras, para probar rapido (25 16). Despues, scripts/puerta_a_web.py los pasa a la pagina.
"""
import math
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector, noise

CIELO, QUE, SALIDA = sys.argv[1], sys.argv[2], sys.argv[3]
AUTOS, MASCARA = QUE == "autos", QUE == "mascara"
ESCALA = int(sys.argv[4]) if len(sys.argv) > 4 else 100
MUESTRAS = int(sys.argv[5]) if len(sys.argv) > 5 else 160
TARDE = CIELO in ("limpio", "naranja", "violeta")
NOCHE = CIELO in ("noche", "noche-nublada")
LUCES = TARDE or NOCHE                       # faroles, ventanas y reflectores encendidos
MOJADO = CIELO in ("nublado", "noche-nublada")  # sirven tambien para cuando llueve
de = lambda **k: k[CIELO.replace("-", "_")] if CIELO.replace("-", "_") in k else k["tarde"] if TARDE else k["noche"] if NOCHE else k["dia"]
R = random.Random(11)
bpy.ops.wm.read_factory_settings(use_empty=True)
E = bpy.context.scene


# ---------- materiales ----------
class Nodos:
    def __init__(self, m):
        m.use_nodes = True
        self.t = m.node_tree
        self.p = self.t.nodes.get("Principled BSDF")

    def n(self, tipo, **k):
        x = self.t.nodes.new("ShaderNode" + tipo)
        for a, v in k.items():
            if a.startswith("_"):
                x.inputs[a[1:].replace("_", " ")].default_value = v
            else:
                setattr(x, a, v)
        return x

    def une(self, a, b):
        self.t.links.new(a, b)

    def rampa(self, *paradas):
        r = self.n("ValToRGB")
        while len(r.color_ramp.elements) < len(paradas):
            r.color_ramp.elements.new(.5)
        for e, (p, c) in zip(r.color_ramp.elements, paradas):
            e.position, e.color = p, (*c, 1) if len(c) == 3 else c
        return r

    def mezcla(self, modo="MIX", f=1.0):
        return self.n("MixRGB", blend_type=modo, _Fac=f)


def niebla(k, color_final, fuerza=1.0):
    """Con la distancia los colores se van al del aire: separa la ciudad de los cerros."""
    cam = k.n("CameraData")
    m = k.n("MapRange", clamp=True)
    m.inputs[1].default_value, m.inputs[2].default_value, m.inputs[3].default_value, m.inputs[4].default_value = 150, 3600, 0, de(dia=.50, nublado=.72, tarde=.86, noche=.55) * fuerza
    pot = k.n("Math", operation="POWER"); pot.inputs[1].default_value = .8
    em = k.n("Emission"); em.inputs[0].default_value = (*AIRE, 1); em.inputs[1].default_value = AIRE_F
    mez = k.n("MixShader")
    sal = k.t.nodes.get("Material Output")
    k.une(cam.outputs["View Distance"], m.inputs[0]); k.une(m.outputs[0], pot.inputs[0]); k.une(pot.outputs[0], mez.inputs[0])
    k.une(color_final, mez.inputs[1]); k.une(em.outputs[0], mez.inputs[2]); k.une(mez.outputs[0], sal.inputs[0])


AIRE = de(dia=(.16, .34, .66), nublado=(.50, .57, .66), limpio=(.030, .022, .022), naranja=(.034, .020, .024), violeta=(.030, .014, .046), noche=(.03, .05, .11), noche_nublada=(.028, .036, .056))
AIRE_F = de(dia=1.0, nublado=.8, tarde=.55, noche=.5)
_mats = {}


def liso(nombre, color, rug=.7, metal=0.0, emite=0.0, color_e=None, lejos=False, grano=.12, esc=3.0):
    if nombre in _mats:
        return _mats[nombre]
    m = bpy.data.materials.new(nombre); k = Nodos(m)
    k.p.inputs["Roughness"].default_value, k.p.inputs["Metallic"].default_value = rug, metal
    if grano:
        co = k.n("TexCoord"); no = k.n("TexNoise", _Scale=esc, _Detail=6.0, _Roughness=.65)
        k.une(co.outputs["Object"], no.inputs["Vector"])
        mz = k.mezcla("MULTIPLY", 1.0); mz.inputs[1].default_value = (*color, 1)
        ra = k.rampa((.25, (1 - 2.2 * grano,) * 3), (.75, (1 + grano,) * 3)); k.une(no.outputs["Fac"], ra.inputs[0]); k.une(ra.outputs[0], mz.inputs[2])
        k.une(mz.outputs[0], k.p.inputs["Base Color"])
    else:
        k.p.inputs["Base Color"].default_value = (*color, 1)
    if emite:
        k.p.inputs["Emission Color"].default_value = (*(color_e or color), 1); k.p.inputs["Emission Strength"].default_value = emite
    if lejos:
        niebla(k, k.p.outputs[0])
    _mats[nombre] = m
    return m


def gastado(k, color, chorreado=.45, rincon=.75, largo=.9):
    """El tiempo sobre un muro: los rincones se oscurecen y el agua deja rayas hacia abajo. Sin esto todo parece recien pintado."""
    geo = k.n("NewGeometry"); ao = k.n("AmbientOcclusion", samples=3); ao.inputs["Distance"].default_value = largo
    f = k.rampa((.0, (1 - rincon, 1 - rincon * 1.02, 1 - rincon * 1.05)), (.75, (1, 1, 1))); k.une(ao.outputs["AO"], f.inputs[0]); a = k.mezcla("MULTIPLY"); k.une(color, a.inputs[1]); k.une(f.outputs[0], a.inputs[2])
    mp = k.n("Mapping"); mp.inputs["Scale"].default_value = (2.6, 2.6, .16); k.une(geo.outputs["Position"], mp.inputs[0]); no = k.n("TexNoise", _Scale=1.0, _Detail=7.0, _Roughness=.7); k.une(mp.outputs[0], no.inputs["Vector"])
    g = k.rampa((.36, (1 - chorreado, 1 - chorreado, 1 - chorreado * .95)), (.58, (1, 1, 1))); k.une(no.outputs["Fac"], g.inputs[0]); b = k.mezcla("MULTIPLY"); k.une(a.outputs[0], b.inputs[1]); k.une(g.outputs[0], b.inputs[2])
    return b.outputs[0]


def piedra(nombre, tonos, junta, tam=(1.5, 1.5, 2.6), relieve=.35):
    """Piedra irregular con junta: cada pieza con su tono, manchas del tiempo y relieve."""
    if nombre in _mats:
        return _mats[nombre]
    m = bpy.data.materials.new(nombre); k = Nodos(m)
    k.p.inputs["Roughness"].default_value = .88
    geo = k.n("NewGeometry"); mapa = k.n("Mapping"); mapa.inputs["Scale"].default_value = tam
    k.une(geo.outputs["Position"], mapa.inputs["Vector"])
    rui = k.n("TexNoise", _Scale=1.4, _Detail=3.0); k.une(mapa.outputs[0], rui.inputs["Vector"])
    corre = k.n("VectorMath", operation="MULTIPLY_ADD"); corre.inputs[1].default_value = (.35,) * 3
    k.une(rui.outputs["Color"], corre.inputs[0]); k.une(mapa.outputs[0], corre.inputs[2])
    celda = k.n("TexVoronoi", feature="F1"); borde = k.n("TexVoronoi", feature="DISTANCE_TO_EDGE")
    for v in (celda, borde):
        v.inputs["Scale"].default_value = 1.0; k.une(corre.outputs[0], v.inputs["Vector"])
    sep = k.n("SeparateColor"); k.une(celda.outputs["Color"], sep.inputs[0])
    col = k.rampa(*[(i / (len(tonos) - 1), t) for i, t in enumerate(tonos)]); k.une(sep.outputs[0], col.inputs[0])
    man = k.n("TexNoise", _Scale=.32, _Detail=8.0, _Roughness=.7); k.une(geo.outputs["Position"], man.inputs["Vector"])
    mr = k.rampa((.3, (.72,) * 3), (.62, (1.06,) * 3)); k.une(man.outputs["Fac"], mr.inputs[0])
    fin = k.n("TexNoise", _Scale=9.0, _Detail=6.0); k.une(geo.outputs["Position"], fin.inputs["Vector"])
    fr = k.rampa((.3, (.86,) * 3), (.7, (1.1,) * 3)); k.une(fin.outputs["Fac"], fr.inputs[0])
    a, b = k.mezcla("MULTIPLY"), k.mezcla("MULTIPLY")
    k.une(col.outputs[0], a.inputs[1]); k.une(mr.outputs[0], a.inputs[2]); k.une(a.outputs[0], b.inputs[1]); k.une(fr.outputs[0], b.inputs[2])
    jr = k.rampa((.0, (0, 0, 0)), (.055, (1, 1, 1))); k.une(borde.outputs["Distance"], jr.inputs[0])
    j = k.mezcla(); j.inputs[1].default_value = (*junta, 1); k.une(jr.outputs[0], j.inputs[0]); k.une(b.outputs[0], j.inputs[2]); k.une(gastado(k, j.outputs[0]), k.p.inputs["Base Color"])
    alto = k.n("Math", operation="MULTIPLY_ADD"); alto.inputs[1].default_value = .25; k.une(fin.outputs["Fac"], alto.inputs[0]); k.une(jr.outputs[0], alto.inputs[2])
    bu = k.n("Bump", _Strength=min(1, relieve * 1.7), _Distance=.16); k.une(alto.outputs[0], bu.inputs["Height"]); k.une(bu.outputs[0], k.p.inputs["Normal"])
    _mats[nombre] = m
    return m


def ladrillo(nombre="ladrillo"):
    if nombre in _mats:
        return _mats[nombre]
    m = bpy.data.materials.new(nombre); k = Nodos(m); k.p.inputs["Roughness"].default_value = .85
    geo = k.n("NewGeometry"); mapa = k.n("Mapping"); mapa.inputs["Rotation"].default_value = (math.pi / 2, 0, 0); k.une(geo.outputs["Position"], mapa.inputs[0])
    br = k.n("TexBrick"); br.inputs["Color1"].default_value = (.20, .052, .030, 1); br.inputs["Color2"].default_value = (.33, .10, .052, 1); br.inputs["Mortar"].default_value = (.27, .21, .165, 1)
    br.inputs["Scale"].default_value = 3.6; br.inputs["Mortar Size"].default_value = .012; k.une(mapa.outputs[0], br.inputs["Vector"])
    no = k.n("TexNoise", _Scale=1.6, _Detail=7.0); k.une(geo.outputs["Position"], no.inputs["Vector"]); r = k.rampa((.3, (.62,) * 3), (.7, (1.18,) * 3)); k.une(no.outputs["Fac"], r.inputs[0])
    mz = k.mezcla("MULTIPLY"); k.une(br.outputs["Color"], mz.inputs[1]); k.une(r.outputs[0], mz.inputs[2]); k.une(gastado(k, mz.outputs[0], .3, .7, .5), k.p.inputs["Base Color"])
    bu = k.n("Bump", _Strength=.3, _Distance=.05); k.une(br.outputs["Fac"], bu.inputs["Height"]); bu.invert = True; k.une(bu.outputs[0], k.p.inputs["Normal"])
    _mats[nombre] = m
    return m


def teja(nombre, claro, oscuro, paso=1.0, lejos=False, lomo="X"):
    """Techo con canales (teja o lamina): rayas en el sentido de la caida."""
    if nombre in _mats:
        return _mats[nombre]
    m = bpy.data.materials.new(nombre); k = Nodos(m); k.p.inputs["Roughness"].default_value = .72
    co = k.n("TexCoord"); on = k.n("TexWave", wave_type="BANDS", bands_direction=lomo, wave_profile="SIN"); on.inputs["Scale"].default_value = paso; k.une(co.outputs["Object"], on.inputs["Vector"])
    no = k.n("TexNoise", _Scale=2.4, _Detail=8.0, _Roughness=.7); k.une(co.outputs["Object"], no.inputs["Vector"])
    r = k.rampa((.28, oscuro), (.72, claro)); k.une(no.outputs["Fac"], r.inputs[0])
    s = k.rampa((.0, (.55,) * 3), (.45, (1,) * 3)); k.une(on.outputs["Fac"], s.inputs[0])
    mz = k.mezcla("MULTIPLY"); k.une(r.outputs[0], mz.inputs[1]); k.une(s.outputs[0], mz.inputs[2]); k.une(mz.outputs[0], k.p.inputs["Base Color"])
    bu = k.n("Bump", _Strength=.5, _Distance=.08); k.une(on.outputs["Fac"], bu.inputs["Height"]); k.une(bu.outputs[0], k.p.inputs["Normal"])
    if lejos:
        niebla(k, k.p.outputs[0])
    _mats[nombre] = m
    return m


def suelo_vivo(nombre, *tonos, esc=.05, lejos=True, relieve=0.0, playa=None, sombras=0.0):
    m = bpy.data.materials.new(nombre); k = Nodos(m); k.p.inputs["Roughness"].default_value = .95
    geo = k.n("NewGeometry"); a = k.n("TexNoise", _Scale=esc, _Detail=12.0, _Roughness=.68); k.une(geo.outputs["Position"], a.inputs["Vector"])
    r = k.rampa(*tonos); k.une(a.outputs["Fac"], r.inputs[0])
    b = k.n("TexNoise", _Scale=esc * 24, _Detail=6.0, _Roughness=.7); k.une(geo.outputs["Position"], b.inputs["Vector"]); s = k.rampa((.3, (.66,) * 3), (.7, (1.2,) * 3)); k.une(b.outputs["Fac"], s.inputs[0])
    mz = k.mezcla("MULTIPLY"); k.une(r.outputs[0], mz.inputs[1]); k.une(s.outputs[0], mz.inputs[2]); color = mz.outputs[0]
    if playa is not None:                      # junto al agua el pasto se vuelve tierra y piedrecilla
        z = k.n("SeparateXYZ"); k.une(geo.outputs["Position"], z.inputs[0]); borde = k.n("Math", operation="MULTIPLY_ADD"); borde.inputs[1].default_value = -2.2; k.une(b.outputs["Fac"], borde.inputs[0]); k.une(z.outputs[2], borde.inputs[2])
        f = k.n("MapRange", clamp=True); f.inputs[1].default_value, f.inputs[2].default_value = playa - .9, playa + .5; k.une(borde.outputs[0], f.inputs[0])
        t = k.rampa((.35, (.075, .062, .045)), (.55, (.17, .145, .105)), (.7, (.30, .27, .21))); k.une(b.outputs["Fac"], t.inputs[0])
        mm = k.mezcla(); k.une(f.outputs[0], mm.inputs[0]); k.une(t.outputs[0], mm.inputs[1]); k.une(color, mm.inputs[2]); color = mm.outputs[0]
    if sombras:                                # las nubes dejan manchas de sombra en el cerro
        n = k.n("TexNoise", _Scale=.0021, _Detail=3.0, _Roughness=.45); k.une(geo.outputs["Position"], n.inputs["Vector"]); q = k.rampa((.44, (1 - sombras,) * 3), (.56, (1.12,) * 3)); k.une(n.outputs["Fac"], q.inputs[0]); mm = k.mezcla("MULTIPLY"); k.une(color, mm.inputs[1]); k.une(q.outputs[0], mm.inputs[2]); color = mm.outputs[0]
    k.une(color, k.p.inputs["Base Color"])
    if relieve:
        bu = k.n("Bump", _Strength=.9, _Distance=relieve); k.une(b.outputs["Fac"], bu.inputs["Height"]); k.une(bu.outputs[0], k.p.inputs["Normal"])
    if lejos:
        niebla(k, k.p.outputs[0])
    return m


def agua():
    m = bpy.data.materials.new("agua"); k = Nodos(m)
    k.p.inputs["Base Color"].default_value = (.045, .125, .115, 1) if not NOCHE else (.01, .02, .03, 1)
    k.p.inputs["Roughness"].default_value = .07; k.p.inputs["Specular IOR Level"].default_value = .75
    geo = k.n("NewGeometry"); mp = k.n("Mapping"); mp.inputs["Scale"].default_value = (.35, 1.0, 1); k.une(geo.outputs["Position"], mp.inputs[0])
    a = k.n("TexNoise", _Scale=.9, _Detail=5.0, _Roughness=.6, _Distortion=.6); k.une(mp.outputs[0], a.inputs["Vector"])
    bu = k.n("Bump", _Strength=.42, _Distance=.28); k.une(a.outputs["Fac"], bu.inputs["Height"]); k.une(bu.outputs[0], k.p.inputs["Normal"])
    # espuma donde el agua corre entre las piedras
    e = k.n("TexNoise", _Scale=.55, _Detail=9.0, _Roughness=.72, _Distortion=1.1); k.une(mp.outputs[0], e.inputs["Vector"])
    r = k.rampa((.60, (0, 0, 0)), (.72, (1, 1, 1))); k.une(e.outputs["Fac"], r.inputs[0])
    mz = k.mezcla(); mz.inputs[1].default_value = k.p.inputs["Base Color"].default_value; mz.inputs[2].default_value = (.62, .7, .68, 1) if not NOCHE else (.1, .13, .16, 1); k.une(r.outputs[0], mz.inputs[0]); k.une(mz.outputs[0], k.p.inputs["Base Color"])
    ru = k.rampa((.5, (.07,) * 3), (.8, (.5,) * 3)); k.une(e.outputs["Fac"], ru.inputs[0]); k.une(ru.outputs[0], k.p.inputs["Roughness"])
    return m


def asfalto():
    m = bpy.data.materials.new("asfalto"); k = Nodos(m); geo = k.n("NewGeometry")
    a = k.n("TexNoise", _Scale=14.0, _Detail=6.0); b = k.n("TexNoise", _Scale=.25, _Detail=6.0)
    for x in (a, b):
        k.une(geo.outputs["Position"], x.inputs["Vector"])
    r = k.rampa((.3, (.028, .03, .033)), (.7, (.085, .088, .092))); k.une(a.outputs["Fac"], r.inputs[0]); s = k.rampa((.35, (.7,) * 3), (.65, (1.25,) * 3)); k.une(b.outputs["Fac"], s.inputs[0])
    mz = k.mezcla("MULTIPLY"); k.une(r.outputs[0], mz.inputs[1]); k.une(s.outputs[0], mz.inputs[2]); k.une(mz.outputs[0], k.p.inputs["Base Color"]); k.p.inputs["Roughness"].default_value = .17 if MOJADO else .6
    return m


PIEDRA = piedra("piedra", [(.33, .29, .22), (.56, .51, .41), (.70, .65, .54), (.44, .39, .31), (.62, .57, .46)], (.30, .27, .22))
PIEDRA_C = piedra("piedra clara", [(.62, .57, .46), (.74, .69, .57), (.68, .62, .50)], (.52, .47, .38), (2.2, 2.2, 2.6), .22)
ZOCALO = piedra("zocalo", [(.16, .13, .1), (.27, .22, .17), (.21, .18, .14)], (.13, .11, .09), (1.2, 1.2, 2.0), .45)
LADRILLO = ladrillo()
VERDE = teja("verde", (.026, .125, .088), (.010, .052, .040), 1.5)
VERDE_L = liso("verde liso", (.018, .092, .066), .5)
CREMA = liso("crema", (.70, .66, .55), .75)
HIERRO = liso("hierro", (.012, .014, .015), .42, .6, grano=0)
OSCURO = liso("oscuro", (.012, .011, .010), .8, grano=0) if not LUCES else liso("oscuro", (.03, .02, .012), .8, emite=.5, color_e=(1.0, .52, .16), grano=0)
VIDRIO = liso("vidrio", (.02, .03, .04), .06, 0, grano=0) if not LUCES else liso("vidrio", (.05, .04, .03), .2, emite=1.15 if TARDE else 1.5, color_e=(1.0, .40, .07), grano=0)
VIDRIO_A = liso("vidrio apagado", (.02, .028, .036), .08, 0, grano=0)
FAROL = liso("farol", (.9, .86, .74), .3, grano=0) if not LUCES else liso("farol", (1, .85, .6), .3, emite=2.3, color_e=(1.0, .43, .08), grano=0)
BRONCE = liso("bronce", (.45, .27, .08), .32, .9, grano=0)
BLANCO = liso("blanco", (.78, .78, .75), .6)
AMARILLO = liso("amarillo", (.86, .52, .02), .6)
RELOJ = liso("reloj", (.012, .022, .07), .25, grano=0)
MARCAS = liso("marcas", (.86, .74, .42), .4, .3, emite=1.4 if LUCES else 0, color_e=(1, .78, .36), grano=0)
MADERA = liso("madera", (.17, .08, .035), .6)
ROJO = liso("rojo", (.62, .02, .03), .7)


# ---------- geometria ----------
def pon(o, mat=None, liso_=False):
    E.collection.objects.link(o)
    if mat and o.data and hasattr(o.data, "materials"):
        o.data.materials.append(mat)
    if liso_:
        for f in o.data.polygons:
            f.use_smooth = True
    return o


def malla(nombre, bm):
    me = bpy.data.meshes.new(nombre); bm.to_mesh(me); bm.free()
    return bpy.data.objects.new(nombre, me)


def caja(x, y, z, w, d, h, mat, rot=0.0, bisel=0.0):
    """Centrada en x, y; z es la base."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    if bisel:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bisel, segments=2, affect="EDGES")
    o = pon(malla("caja", bm), mat); o.location = (x, y, z + h / 2); o.rotation_euler[2] = rot
    return o


def cilindro(x, y, z, r, h, mat, r2=None, lados=56, suave=True):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=lados, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = pon(malla("cilindro", bm), mat); o.location = (x, y, z + h / 2)
    if suave:
        for f in o.data.polygons:
            f.use_smooth = len(f.vertices) == 4
    return o


def bola(x, y, z, r, mat, seg=20):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=r)
    o = pon(malla("bola", bm), mat, True); o.location = (x, y, z)
    return o


def lamina(contornos, grueso, mat, lugar=(0, 0, 0), giro=0.0, bisel=0.0):
    """Una pared recortada: el primer contorno es el borde y los demas, huecos. Se dibuja de frente (x, z) y tiene grueso."""
    c = bpy.data.curves.new("lamina", "CURVE"); c.dimensions = "2D"; c.fill_mode = "BOTH"; c.extrude = grueso / 2; c.bevel_depth = bisel
    for puntos in contornos:
        s = c.splines.new("POLY"); s.points.add(len(puntos) - 1)
        for p, (x, z) in zip(s.points, puntos):
            p.co = (x, z, 0, 1)
        s.use_cyclic_u = True
    o = pon(bpy.data.objects.new("lamina", c), mat); o.matrix_world = Matrix.Translation(lugar) @ Matrix.Rotation(giro, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
    return o


def arco(cx, z0, r, recto, n=24, r2=None):
    """Hueco de puerta o ventana: base en z0, lados rectos y medio punto arriba."""
    return [(cx - r, z0), (cx + r, z0)] + [(cx + r * math.cos(math.pi * i / n), z0 + recto + (r2 or r) * math.sin(math.pi * i / n)) for i in range(n + 1)]


rect = lambda x, z, w, h: [(x - w / 2, z), (x + w / 2, z), (x + w / 2, z + h), (x - w / 2, z + h)]


def _merlon():
    bm = bmesh.new(); w, d, h, n = .30, .24, .42, 10
    perfil = [(-w, 0), (w, 0), (w, h)] + [(w * math.cos(math.pi * i / n), h + w * .95 * math.sin(math.pi * i / n)) for i in range(1, n)] + [(-w, h)]
    a = [bm.verts.new((x, -d, z)) for x, z in perfil]; b = [bm.verts.new((x, d, z)) for x, z in perfil]
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    for i in range(len(a)):
        j = (i + 1) % len(a); bm.faces.new((a[j], a[i], b[i], b[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.02, segments=1, affect="EDGES")
    me = bpy.data.meshes.new("merlon"); bm.to_mesh(me); bm.free(); me.materials.append(LADRILLO)
    return me


MERLON = _merlon()


def _ménsula():
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=(.17, .34, .42), verts=bm.verts)
    for v in bm.verts:
        if v.co.z < 0 and v.co.y < 0:
            v.co.y = .06
    me = bpy.data.meshes.new("mensula"); bm.to_mesh(me); bm.free(); me.materials.append(LADRILLO)
    return me


MENSULA = _ménsula()


def suelta(me, x, y, z, rot=0.0, k=1.0):
    o = bpy.data.objects.new(me.name, me); o.location = (x, y, z); o.rotation_euler[2] = rot; o.scale = (k, k, k); E.collection.objects.link(o)
    return o


def corona_recta(x1, y1, x2, y2, z, k=1.0, grueso=.75):
    """Banda de ladrillo con ménsulas por debajo y almenas redondeadas encima, de un punto a otro (la cara mira a la derecha del recorrido)."""
    dx, dy = x2 - x1, y2 - y1; L = math.hypot(dx, dy); a = math.atan2(dy, dx); fx, fy = math.sin(a), -math.cos(a)
    caja((x1 + x2) / 2 + fx * .1, (y1 + y2) / 2 + fy * .1, z, L + .2, grueso * k, .42 * k, LADRILLO, a)
    n = max(2, round(L / (.98 * k)))
    for i in range(n):
        t = (i + .5) / n; suelta(MERLON, x1 + dx * t + fx * .18 * k, y1 + dy * t + fy * .18 * k, z + .42 * k, a, k)
    n = max(2, round(L / (.42 * k)))
    for i in range(n):
        t = (i + .5) / n; suelta(MENSULA, x1 + dx * t + fx * (.1 + .27 * k), y1 + dy * t + fy * (.1 + .27 * k), z - .2 * k, a, k)


def corona_redonda(x, y, z, r, k=1.0):
    cilindro(x, y, z, r + .28 * k, .42 * k, LADRILLO)
    n = round(2 * math.pi * r / (1.0 * k))
    for i in range(n):
        a = 2 * math.pi * i / n; suelta(MERLON, x + (r + .06) * math.cos(a), y + (r + .06) * math.sin(a), z + .42 * k, a + math.pi / 2, k)
    n = round(2 * math.pi * r / (.44 * k))
    for i in range(n):
        a = 2 * math.pi * i / n; suelta(MENSULA, x + (r + .12) * math.cos(a), y + (r + .12) * math.sin(a), z - .2 * k, a + math.pi / 2, k)


def torreon(x, y, r, h, ventanas=((-math.pi / 2, .55),), z=0.0):
    cilindro(x, y, z, r, h, PIEDRA); cilindro(x, y, z, r + .16, 1.15, ZOCALO); corona_redonda(x, y, z + h, r)
    cilindro(x, y, z + h * .62, r + .05, .14, PIEDRA_C)
    for a, alto in ventanas:
        g = a + math.pi / 2; px, py = x + (r - .1) * math.cos(a), y + (r - .1) * math.sin(a)
        caja(px, py, z + h * alto - .12, 1.0, .5, 1.7, PIEDRA_C, g, .04); caja(px + .08 * math.cos(a), py + .08 * math.sin(a), z + h * alto, .58, .5, 1.35, VIDRIO, g)


# ---------- la Puerta ----------
def puerta():
    # cuerpo: pared con el gran arco; se ve el paso y la luz del otro lado
    ancho, alto = 8.6, 8.4
    borde = [(-ancho / 2 - .4, 0), (ancho / 2 + .4, 0), (ancho / 2 + .4, alto), (-ancho / 2 - .4, alto)]
    lamina([borde, arco(0, 0, 2.95, 2.7)], 1.0, PIEDRA, (0, -3.2, 0))
    lamina([borde, arco(0, 0, 2.45, 2.3)], .9, PIEDRA, (0, .2, 0)); lamina([borde, arco(0, 0, 2.45, 2.3)], 1.0, PIEDRA, (0, 6.6, 0))
    for s in (-1, 1):
        caja(s * 3.6, 1.8, 0, 2.2, 9.0, alto, PIEDRA); caja(s * 2.98, -3.75, 0, .34, .5, .95, ZOCALO)
    caja(0, 1.8, 5.8, 7, 8.4, 2.6, PIEDRA)
    # dovelas: piedras del arco, una mas salida que otra
    for r0, y0, n, z0 in ((3.28, -3.78, 21, 2.7), (2.72, -.32, 17, 2.3)):
        for i in range(n):
            a = math.pi * (i + .5) / n; g = caja(0, 0, -.5, .70, .34 if i % 2 else .42, 1.0, PIEDRA_C, 0, .035)
            g.scale = (1, 1, math.pi * r0 / n * .96); g.matrix_world = Matrix.Translation((r0 * math.cos(a), y0, z0 + r0 * math.sin(a))) @ Matrix.Rotation(-a, 4, "Y") @ Matrix.Diagonal((1, 1, math.pi * r0 / n * .97, 1))
    for s in (-1, 1):
        for i in range(4):
            caja(s * 3.28, -3.78, .55 + i * .56, .72, .36 if i % 2 else .44, .53, PIEDRA_C, 0, .035)
    # reja levantada dentro del arco
    for i in range(-5, 6):
        x = i * .45; h = math.sqrt(max(0, 2.4 ** 2 - x * x)); caja(x, .75, 3.0, .07, .07, h + .1, HIERRO)
    for z in (3.15, 3.65, 4.15):
        w = 2 * math.sqrt(max(.1, 2.4 ** 2 - max(0, z - 2.3) ** 2)); caja(0, .75, z, w, .07, .07, HIERRO)
    # fronton de curvas sobre el arco
    curva = [(-4.0, 6.9), (4.0, 6.9), (4.0, 8.0)]
    def tramo(x1, z1, x2, z2, panza, n=9):
        return [(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t + panza * math.sin(math.pi * t)) for t in (i / n for i in range(1, n + 1))]
    der = tramo(4.0, 8.0, 2.7, 9.0, -.28) + [(2.7, 9.45)] + tramo(2.7, 9.45, 1.25, 10.5, -.25) + [(1.25, 10.85)] + tramo(1.25, 10.85, 0, 11.35, .1)
    perfil = curva + der + [(-x, z) for x, z in reversed(der[:-1])] + [(-4.0, 8.0)]
    lamina([perfil], .7, PIEDRA_C, (0, -3.62, 0), 0, .05)
    filo = [(4.0, 8.0)] + der; filo = filo + [(-x, z) for x, z in reversed(filo[:-1])]
    cu = bpy.data.curves.new("filo", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = .16; s = cu.splines.new("POLY"); s.points.add(len(filo) - 1)
    for p, (x, z) in zip(s.points, filo):
        p.co = (x, -3.72, z + .05, 1)
    pon(bpy.data.objects.new("filo", cu), PIEDRA_C)
    caja(0, -4.0, 7.35, 1.5, .16, 1.75, PIEDRA_C, 0, .08); caja(0, -4.1, 7.55, 1.05, .1, 1.3, LADRILLO, 0, .12)
    # dos torreones a los lados del arco y las esquinas del cuerpo
    for s in (-1, 1):
        torreon(s * 6.1, -2.6, 1.95, 9.4, ((-math.pi / 2, .6), (-math.pi / 2, .2)))
        corona_recta(*((-10.5, -.6, -8, -.6) if s < 0 else (8, -.6, 10.5, -.6)), 7.6)
        caja(s * 9.2, 2.2, 0, 2.8, 6, 7.6, PIEDRA)
    caja(0, 2.4, 8.3, 13.2, 8.6, 1.5, PIEDRA); corona_recta(-6.6, -1.9, -4.1, -1.9, 9.8); corona_recta(4.1, -1.9, 6.6, -1.9, 9.8)
    # segundo cuerpo y alero verde con sus canecillos
    caja(0, 3.0, 9.6, 9.6, 8.0, 2.9, PIEDRA)
    luna = [(2.7 * math.cos(math.pi * i / 24), 10.15 + 1.75 * math.sin(math.pi * i / 24)) for i in range(25)]
    lamina([luna], .3, VIDRIO, (0, -1.0, 0)); lamina([[(3.15 * math.cos(math.pi * i / 24), 9.95 + 2.2 * math.sin(math.pi * i / 24)) for i in range(25)], luna], .5, PIEDRA_C, (0, -1.1, 0), 0, .03)
    for i in range(-4, 5):
        x = i * .6; caja(x, -1.2, 10.15, .07, .07, 1.75 * math.sqrt(max(0, 1 - (x / 2.7) ** 2)), HIERRO)
    piramide(0, 3.0, 12.45, 7.4, 6.6, 3.75, 3.75, 2.5, VERDE); caja(0, 3.0, 12.2, 14.9, 13.3, .3, VERDE_L)
    for i in range(27):
        x = -7.2 + i * 14.4 / 26; caja(x, -3.0, 11.85, .2, 1.5, .34, HIERRO)
    for i in range(21):
        y = -3.2 + i * 12.4 / 20
        for s in (-1, 1):
            caja(s * 6.7, y, 11.85, 1.5, .2, .34, HIERRO)
    # torre del reloj: cuatro caras iguales con arco hundido
    z0, h, t = 13.6, 11.6, 3.35
    caja(0, 3, z0, 2 * t - 2.3, 2 * t - 2.3, h, PIEDRA)
    for i in range(4):
        g = i * math.pi / 2; c, s = math.cos(g), math.sin(g); en = lambda x, y, z: (x * c - y * s, 3 + x * s + y * c, z)
        lamina([[(-t, z0), (t, z0), (t, z0 + h), (-t, z0 + h)], arco(0, z0 + 2.2, 1.75, 5.6)], .62, PIEDRA, en(0, -t + .3, 0), g)
        for r0 in range(13):
            a = math.pi * (r0 + .5) / 13; b = caja(0, 0, -.5, .5, .26 if r0 % 2 else .32, 1, PIEDRA_C, 0, .03)
            b.matrix_world = Matrix.Translation(en(0, 0, 0)) @ Matrix.Rotation(g, 4, "Z") @ Matrix.Translation((1.98 * math.cos(a), -t - .02, z0 + 7.8 + 1.98 * math.sin(a))) @ Matrix.Rotation(-a, 4, "Y") @ Matrix.Diagonal((1, 1, .455, 1))
        for lado in (-1, 1):
            for j in range(16):
                w = .95 if j % 2 else .62; x, y, z = en(lado * (t - w / 2 + .05), -t - .02, z0 + .1 + j * .715); caja(x, y, z, w, .2, .66, PIEDRA_C, g, .03)
        x, y, z = en(0, -t + .74, z0 + 7.75); d = cilindro(x, y, z, 1.5, .16, RELOJ); d.matrix_world = Matrix.Translation((x, y, z)) @ Matrix.Rotation(g, 4, "Z") @ Matrix.Rotation(math.pi / 2, 4, "X")
        aro = bpy.data.curves.new("aro", "CURVE"); aro.dimensions = "3D"; aro.bevel_depth = .11; q = aro.splines.new("POLY"); q.points.add(47); q.use_cyclic_u = True
        for p, k in zip(q.points, range(48)):
            p.co = (1.55 * math.cos(k * math.pi / 24), -t + .62, z0 + 7.75 + 1.55 * math.sin(k * math.pi / 24), 1)
        o = pon(bpy.data.objects.new("aro", aro), MADERA); o.matrix_world = Matrix.Translation((0, 3, 0)) @ Matrix.Rotation(g, 4, "Z")
        for k in range(12):
            a = k * math.pi / 6; b = caja(0, 0, -.5, .13 if k % 3 == 0 else .07, .06, .36 if k % 3 == 0 else .24, MARCAS)
            b.matrix_world = Matrix.Translation((0, 3, 0)) @ Matrix.Rotation(g, 4, "Z") @ Matrix.Translation((1.2 * math.sin(a), -t + .60, z0 + 7.75 + 1.2 * math.cos(a))) @ Matrix.Rotation(a, 4, "Y")
        x, y, z = en(0, -t + .7, z0 + 2.2); caja(x, y, z, 3.5, .12, 3.3, OSCURO, g)
        for k in range(-3, 4):
            x, y, z = en(k * .47, -t + .56, z0 + 2.2); caja(x, y, z, .08, .08, 3.3, HIERRO, g)
        for k in range(5):
            x, y, z = en(0, -t + .56, z0 + 2.55 + k * .62); caja(x, y, z, 3.4, .08, .08, HIERRO, g)
        x, y, z = en(0, -t + .35, z0 + 5.45); caja(x, y, z, 3.6, .5, .62, PIEDRA_C, g, .05)
        a1, a2 = en(-t - .1, -t - .05, 0), en(t + .1, -t - .05, 0); corona_recta(a1[0], a1[1], a2[0], a2[1], z0 + h, .92)
        x, y, z = en(-t - .1, -t - .1, z0 + h); cilindro(x, y, z, .34, 1.5, PIEDRA_C); cilindro(x, y, z + 1.5, .42, .95, VERDE_L, .02)
    # campanario verde, con un arco, su campana y un tejadito en cada cara
    z1 = z0 + h + .4; b = 2.35
    for i in range(4):
        g = i * math.pi / 2; c, s = math.cos(g), math.sin(g); en = lambda x, y, z: (x * c - y * s, 3 + x * s + y * c, z)
        lamina([[(-b, z1), (b, z1), (b * .9, z1 + 3.6), (0, z1 + 5.6), (-b * .9, z1 + 3.6)], arco(0, z1 + .8, 1.05, 1.7)], .3, VERDE_L, en(0, -b + .1, 0), g)
        lamina([arco(0, z1 + .62, 1.38, 1.88), arco(0, z1 + .8, 1.05, 1.7)], .5, CREMA, en(0, -b + .02, 0), g)
        lamina([[(-3.1, z1 + 2.95), (-2.65, z1 + 2.75), (0, z1 + 5.35), (2.65, z1 + 2.75), (3.1, z1 + 2.95), (0, z1 + 6.1)]], 1.5, VERDE_L, en(0, -b - .25, 0), g, .03)
        lamina([[(-2.45, z1 + 2.95), (0, z1 + 5.3), (2.45, z1 + 2.95), (2.1, z1 + 2.95), (0, z1 + 4.95), (-2.1, z1 + 2.95)]], .2, CREMA, en(0, -b - .85, 0), g)
        cam = cilindro(0, 0, 0, .72, 1.05, BRONCE, .3, 28); cam.location = en(0, -.95, z1 + 1.6)
    piramide(0, 3, z1 + 4.1, 2.35, 2.35, .06, .06, 9.4, VERDE); cilindro(0, 3, z1 + 13.3, .07, 1.7, HIERRO); bola(0, 3, z1 + 13.6, .3, BRONCE); cilindro(0, 3, z1 + 14.0, .05, 4.6, HIERRO, .03, 10)
    bandera(0.05, 3, z1 + 16.7); BANDERA[:] = [(0.05, 3, z1 + 16.2), (3.35, 3, z1 + 18.9)]
    if LUCES:
        luz_punto(0, 3, z1 + 2.2, 260, (1, .6, .25), .5)


BANDERA = []


def bandera(x, y, z, w=3.1, h=1.75):
    """Tres franjas que ondean con el viento, como la que esta en la punta de la torre."""
    for mat, z0, z1 in ((ROJO, 0, .25), (AMARILLO, .25, .75), (ROJO, .75, 1)):
        bm = bmesh.new(); fila = []
        for i in range(29):
            t = i / 28; d = .30 * math.sin(t * 7.5) * t ** .6; c = -.42 * t ** 1.5
            fila.append([bm.verts.new((x + w * t * .94, y - d, z + h * q + c + .07 * math.sin(t * 6))) for q in (z0, z1)])
        for a, b in zip(fila, fila[1:]):
            bm.faces.new((a[0], b[0], b[1], a[1]))
        pon(malla("bandera", bm), mat, True)


def piramide(x, y, z, a, b, a2, b2, h, mat):
    bm = bmesh.new()
    v = [bm.verts.new((sx * a, sy * b, 0)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))] + [bm.verts.new((sx * a2, sy * b2, h)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7), (3, 2, 1, 0)):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = pon(malla("piramide", bm), mat); o.location = (x, y, z)
    return o


def murallas():
    """A la izquierda la larga, con dos filas de ventanas y la torre de corona inclinada detras; a la derecha, casi tapada por los arboles."""
    def muro(x1, x2, y, h, ventanas, filas=(2.0, 5.0)):
        c = (x1 + x2) / 2; w = x2 - x1
        lamina([rect(c, 0, w, h)] + [rect(x, z, .95, 1.75) for x in ventanas for z in filas], .9, PIEDRA, (0, y, 0)); caja(c, y + .5, 0, w, .3, h - .1, VIDRIO); caja(c, y - .1, 0, w, 1.0, 1.0, ZOCALO); corona_recta(x1, y - .3, x2, y - .3, h)
        for x in ventanas:
            for z in filas:
                for dx, dz, ww, hh in ((0, z - .18, 1.35, .2), (0, z + 1.75, 1.35, .24), (-.56, z, .2, 1.75), (.56, z, .2, 1.75)):
                    caja(x + dx, y - .48, dz, ww, .16, hh, PIEDRA_C)
                caja(x, y - .3, z + .85, .95, .06, .07, BLANCO); caja(x, y - .3, z, .06, .06, 1.75, BLANCO)
    muro(-27.5, -10.2, -.8, 7.9, (-25.6, -23.4, -21.2, -18.2, -16, -13.2)); torreon(-29.4, -1.4, 2.2, 8.8, ((-math.pi / 2, .62), (-math.pi / 2 - .5, .3)))
    muro(-41, -31.4, .4, 6.4, (-39, -36.6, -34.2), (2.4,)); torreon(-42.6, -.2, 1.9, 7.4, ((-math.pi / 2, .5),))
    # torre inclinada: la corona sube como una escalera hacia la derecha
    lamina([[(-23.6, 6), (-16.4, 6), (-16.4, 14.2), (-23.6, 10.8)], rect(-21.4, 9.0, .9, 1.5), rect(-18.2, 9.8, .9, 1.5)], 1.0, PIEDRA, (0, 4.2, 0)); caja(-20, 6.6, 0, 7.0, 4.6, 10.4, PIEDRA); caja(-19.9, 4.8, 8.6, 6.4, .3, 3.6, VIDRIO)
    o = caja(-20, 4.1, 0, 8.1, .85, .55, LADRILLO); o.location = (-20, 4.1, 12.65); o.rotation_euler = (0, -math.atan2(3.4, 7.2), 0)
    for i in range(8):
        t = (i + .5) / 8; suelta(MERLON, -23.6 + 7.2 * t, 4.0, 10.8 + 3.4 * t + .3)
    caja(-14.9, 6.4, 0, 3.2, 4.4, 14.4, PIEDRA); corona_recta(-16.5, 4.1, -13.3, 4.1, 14.4)
    muro(10.2, 21, -.8, 7.0, (12.6, 15.2, 17.8), (2.4,)); torreon(23, -1.2, 2.5, 9.4, ((-math.pi / 2, .6),)); muro(25.2, 40, .4, 5.4, (28.5, 31.5, 34.5, 37.5), (2.2,)); torreon(41.6, -.2, 1.9, 6.6, ((-math.pi / 2, .5),))


# ---------- puente, via, rio ----------
RIO1, RIO2, AGUA = -56.0, -13.0, -5.0


def orilla(x, y):
    """Altura del terreno cerca: el cauce del rio, las orillas y la loma suave de la ciudad detras."""
    s = 2.6 * math.sin(x / 17) + 1.4 * math.sin(x / 7 + 1)
    a, b = RIO2 + s, RIO1 + s * .6
    ruido = .5 * noise.fractal(Vector((x / 6, y / 6, 3)), 1, 2, 4)
    if b < y < a:
        d = min(a - y, y - b); z = -6.2 + max(0, 4.6 - d) ** 1.35 * .42
    elif y >= a:
        d = y - a; z = -2.7 + 2.7 * min(1, d / 6.5) ** .8
        if y > 26:
            z += max(0, y - 40) ** 1.2 * .013 * (1 + .22 * math.sin(x / 46 + .6))
    else:
        z = -2.7 + 2.7 * min(1, (b - y) / 5) ** .8
    return z + ruido * (.7 if b - 3 < y < a + 8 else .15)


def terreno():
    bm = bmesh.new(); nx, ny = 230, 260; vs = []
    for j in range(ny + 1):
        y = -105 + 395 * (j / ny) ** 1.35
        vs.append([bm.verts.new((x, y, orilla(x, y) - (.4 if abs(x) < 7 and y > RIO2 - 2 else 0))) for x in (-190 + 380 * i / nx for i in range(nx + 1))])
    for j in range(ny):
        for i in range(nx):
            bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
    m = suelo_vivo("pasto", (.32, (.035, .095, .018)), (.48, (.065, .155, .028)), (.6, (.105, .20, .038)), (.74, (.20, .21, .075)), esc=.09, relieve=.25, playa=AGUA)
    pon(malla("terreno", bm), m, True)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1); bmesh.ops.scale(bm, vec=(190, 30, 1), verts=bm.verts)
    o = pon(malla("agua", bm), agua()); o.location = (0, -35, AGUA)
    # piedras del rio
    rocas = []
    for k in range(5):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
        for v in bm.verts:
            v.co *= 1 + .33 * noise.noise(v.co * 1.3 + Vector((k * 7, 0, 0))); v.co.z *= .62
        me = bpy.data.meshes.new("roca"); bm.to_mesh(me); bm.free(); me.materials.append(piedra_rio())
        for f in me.polygons:
            f.use_smooth = True
        rocas.append(me)
    for _ in range(620):
        x = R.uniform(-75, 75); lado = R.random(); s = 2.6 * math.sin(x / 17) + 1.4 * math.sin(x / 7 + 1)
        y = RIO2 + s - abs(R.gauss(0, 2.6)) + .6 if lado < .5 else RIO1 + s * .6 + abs(R.gauss(0, 2.4)) if lado < .72 else R.uniform(RIO1 + 4, RIO2 - 4)
        k = R.choice([.18, .25, .3, .4, .55, .8, 1.15]) * (1 if lado < .72 else 1.15)
        o = suelta(R.choice(rocas), x, y, max(orilla(x, y), AGUA - k * .25), R.uniform(0, 6), k); o.scale = (k * R.uniform(.8, 1.4), k, k * R.uniform(.7, 1.1))


def piedra_rio():
    if "roca" in _mats:
        return _mats["roca"]
    m = bpy.data.materials.new("roca"); k = Nodos(m); k.p.inputs["Roughness"].default_value = .8; inf = k.n("ObjectInfo"); no = k.n("TexNoise", _Scale=2.0, _Detail=8.0); co = k.n("TexCoord"); k.une(co.outputs["Object"], no.inputs["Vector"])
    r = k.rampa((0, (.2, .19, .17)), (.5, (.36, .34, .30)), (1, (.46, .41, .33))); k.une(inf.outputs["Random"], r.inputs[0]); s = k.rampa((.3, (.6,) * 3), (.7, (1.2,) * 3)); k.une(no.outputs["Fac"], s.inputs[0])
    mz = k.mezcla("MULTIPLY"); k.une(r.outputs[0], mz.inputs[1]); k.une(s.outputs[0], mz.inputs[2]); k.une(mz.outputs[0], k.p.inputs["Base Color"]); _mats["roca"] = m
    return m


LOMO, PU1, PU2 = 2.7, RIO1 - 34, RIO2 + 6


def sube(y):
    """El puente tiene lomo: sube hasta la mitad y vuelve a bajar antes de la puerta."""
    c, m = (RIO1 + RIO2) / 2 + 2, (PU2 - (RIO1 + RIO2) / 2 - 2)
    return LOMO * max(0, 1 - ((y - c) / m) ** 2) if y > c else LOMO * max(0, 1 - ((y - c) / (c - PU1)) ** 2) ** .9


def cinta(x1, x2, y1, y2, z, alto, mat, n=None):
    """Una franja que sigue el lomo del puente (via, vereda, baranda, pasamanos)."""
    n = n or max(2, int((y2 - y1) / 1.1)); bm = bmesh.new(); filas = []
    for i in range(n + 1):
        y = y1 + (y2 - y1) * i / n; b = sube(y) + z; filas.append([bm.verts.new(p) for p in ((x1, y, b), (x2, y, b), (x2, y, b + alto), (x1, y, b + alto))])
    for a, b in zip(filas, filas[1:]):
        for q in range(4):
            bm.faces.new((a[q], a[(q + 1) % 4], b[(q + 1) % 4], b[q]))
    bm.faces.new(filas[0]); bm.faces.new(filas[-1][::-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return pon(malla("cinta", bm), mat)


def adoquin():
    m = bpy.data.materials.new("adoquin"); k = Nodos(m); k.p.inputs["Roughness"].default_value = .3 if MOJADO else .85; geo = k.n("NewGeometry")
    br = k.n("TexBrick"); br.inputs["Color1"].default_value = (.20, .105, .075, 1); br.inputs["Color2"].default_value = (.31, .19, .14, 1); br.inputs["Mortar"].default_value = (.12, .1, .085, 1); br.inputs["Scale"].default_value = 2.6; br.inputs["Mortar Size"].default_value = .014; k.une(geo.outputs["Position"], br.inputs["Vector"])
    no = k.n("TexNoise", _Scale=.8, _Detail=7.0); k.une(geo.outputs["Position"], no.inputs["Vector"]); r = k.rampa((.3, (.7,) * 3), (.7, (1.2,) * 3)); k.une(no.outputs["Fac"], r.inputs[0]); mz = k.mezcla("MULTIPLY"); k.une(br.outputs["Color"], mz.inputs[1]); k.une(r.outputs[0], mz.inputs[2]); k.une(gastado(k, mz.outputs[0], .3, .7, .5), k.p.inputs["Base Color"])
    return m


def puente():
    a, b = PU1, PU2; L = b - a
    asf, ado = asfalto(), adoquin()
    cinta(-3.3, 3.3, a, b, -.12, .12, asf); caja(0, b + 26, -.16, 7.4, 60, .14, asf)                      # la via sigue por debajo de la puerta
    for s in (-1, 1):
        x1, x2 = sorted((s * 3.35, s * 6.75)); cinta(x1, x2, a, b, -.1, .30, ado); x1, x2 = sorted((s * 3.2, s * 3.55)); cinta(x1, x2, a, b, -.1, .35, BLANCO)
    for s in (-1, 1):
        x1, x2 = sorted((s * 2.92, s * 3.03)); cinta(x1, x2, a, b, .001, .010, BLANCO)
    for i in range(5):                                                              # paso cebra antes del arco
        cinta(-2.6 + i * 1.12, -2.05 + i * 1.12, RIO2 + 3.4, RIO2 + 5.8, .002, .014, BLANCO, 3)
    # estructura: tres arcos de piedra sobre el rio y el borde siguiendo el lomo
    n = 3; pas = (RIO2 - RIO1 - 2) / n
    borde = [(b, -8), (a, -8)] + [(a + L * i / 60, sube(a + L * i / 60) - .1) for i in range(61)]
    medio = lambda i: 4.3 + (1.5 if i == 1 else .9)
    huecos = [arco(RIO1 + 1 + pas * (i + .5), -7.9, pas / 2 - 1.1, 1.7, 28, medio(i)) for i in range(n)]
    for s in (-1, 1):
        lamina([borde] + huecos, .7, PIEDRA, (s * 6.85, 0, 0), math.pi / 2)
        for h in range(n):
            cy = RIO1 + 1 + pas * (h + .5); rx, rz = pas / 2 - 1.1, medio(h)
            for i in range(27):
                t = math.pi * (i + .5) / 27; g = caja(0, 0, -.5, .7, .85 if i % 2 else .95, 1, PIEDRA_C, 0, .03)
                nx, nz = math.cos(t) / rx, math.sin(t) / rz; ang = math.atan2(nz, nx); g.matrix_world = Matrix.Translation((s * 6.92, cy + (rx + .25) * math.cos(t), -6.2 + (rz + .25) * math.sin(t))) @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(-ang, 4, "Y") @ Matrix.Diagonal((1, 1, .92, 1))
        x1, x2 = sorted((s * 6.5, s * 7.5)); cinta(x1, x2, a, b, -.35, .3, PIEDRA_C)
    cinta(-6.6, 6.6, a, b, -1.2, 1.0, PIEDRA)
    for i in range(n + 1):
        y = RIO1 + 1 + pas * i; caja(0, y, -8, 13.6, 2.0, 7.4, PIEDRA)
        for s in (-1, 1):
            cilindro(s * 7.1, y, -8, 1.15, 6.6, PIEDRA); cilindro(s * 7.1, y, -1.4, 1.15, .9, PIEDRA_C, .2)
    # barandas: pie y pasamanos de ladrillo, tablero de piedra clara y postes con remate escalonado
    paso = 3.7; postes = [a + 1.5 + i * paso for i in range(int((L - 2) / paso) + 1)]
    for s in (-1, 1):
        for i, y in enumerate(postes):
            z = sube(y); caja(s * 7.0, y, z + .1, .66, .66, 1.32, LADRILLO, 0, .02)
            for j, (w, h) in enumerate(((.92, .14), (.78, .13), (.60, .14), (.40, .12))):
                caja(s * 7.0, y, z + 1.42 + j * .13, w, w, h, LADRILLO, 0, .02)
            if i < len(postes) - 1:
                y1, y2 = y + .3, y + paso - .3
                for w, z0, h, mat in ((.44, .1, .2, LADRILLO), (.26, .3, .62, PIEDRA_C), (.50, .92, .2, LADRILLO), (.38, 1.12, .09, LADRILLO)):
                    cinta(s * 7.0 - w / 2, s * 7.0 + w / 2, y1, y2, z0, h, mat, 3)
                for q in (1 / 3, 2 / 3):
                    yy = y1 + (y2 - y1) * q; caja(s * 7.0, yy, sube(yy) + .3, .36, .16, .62, LADRILLO)
            if i % 4 == 2:
                farol(s * 7.0, y, z + 1.9)
    for x, y in ((-9.6, -7.6), (9.6, -7.6), (-24, -8)):
        farol(x, y, max(0, orilla(x, y)) + .05, True)


FORMAS = {"sedan": ([(-2.1, .32), (-2.15, .62), (-1.95, .86), (-.95, .95), (1.55, .97), (2.05, .9), (2.12, .6), (2.05, .32)], [(-1.15, .9), (-.45, 1.40), (.95, 1.43), (1.65, .92)], [(-.42, 1.36), (-.35, 1.45), (.85, 1.48), (.95, 1.38)]),
          "alto": ([(-2.1, .38), (-2.16, .74), (-1.95, 1.0), (-1.05, 1.08), (1.95, 1.10), (2.12, .95), (2.14, .68), (2.06, .38)], [(-1.2, 1.03), (-.62, 1.60), (1.62, 1.64), (2.0, 1.06)], [(-.6, 1.56), (-.52, 1.68), (1.55, 1.72), (1.66, 1.6)]),
          "camioneta": ([(-2.2, .42), (-2.25, .78), (-2.05, 1.02), (-1.2, 1.10), (2.35, 1.10), (2.45, .95), (2.45, .62), (2.3, .42)], [(-1.35, 1.05), (-.8, 1.62), (.35, 1.64), (.55, 1.08)], [(-.78, 1.58), (-.7, 1.70), (.28, 1.72), (.4, 1.6)])}


def carro(x, y, giro, color, forma="sedan", frente=True):
    """Un auto sencillo: cuerpo redondeado, vidrios, ruedas y luces."""
    m = liso("pintura" + str(color), color, .22, .1, grano=0); k = Matrix.Translation((x, y, sube(y) + .02)) @ Matrix.Rotation(giro, 4, "Z") @ Matrix.Rotation(math.atan2(sube(y + 1) - sube(y - 1), 2) * (1 if frente else -1), 4, "X")
    def perfil(puntos, ancho, mat, cierre=.0):
        bm = bmesh.new(); lados = []
        for sx in (-1, 1):
            lados.append([bm.verts.new((sx * (ancho / 2 - (cierre if z > .95 else 0)), yy, z)) for yy, z in puntos])
        bm.faces.new(lados[0]); bm.faces.new(lados[1][::-1])
        for i in range(len(puntos)):
            j = (i + 1) % len(puntos); bm.faces.new((lados[0][j], lados[0][i], lados[1][i], lados[1][j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.07, segments=3, affect="EDGES")
        o = pon(malla("carro", bm), mat, True); o.matrix_world = k; return o
    cuerpo, vidrios, techo = FORMAS[forma]; perfil(cuerpo, 1.74 if forma == "sedan" else 1.84, m); perfil(vidrios, 1.60 if forma == "sedan" else 1.70, VIDRIO_A, .14); perfil(techo, 1.36 if forma == "sedan" else 1.46, m)
    if forma == "camioneta":                   # el balde, hundido y oscuro
        o = caja(0, 0, 0, 1.46, 1.62, .05, liso("balde", (.03, .03, .032), .8, grano=0)); o.matrix_world = k @ Matrix.Translation((0, 1.45, 1.085))
    for sx in (-1, 1):
        for yy in (-1.35, 1.3):
            o = cilindro(0, 0, 0, .33, .24, HIERRO, lados=24); o.matrix_world = k @ Matrix.Translation((sx * .78, yy, .33)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
            o = cilindro(0, 0, 0, .19, .26, liso("aro de rueda", (.26, .26, .27), .35, .8, grano=0), lados=16); o.matrix_world = k @ Matrix.Translation((sx * .78, yy, .33)) @ Matrix.Rotation(math.pi / 2, 4, "Y")
        o = caja(0, 0, 0, .42, .1, .15, liso("luz de atras", (.5, .01, .01), .3, emite=9 if LUCES else .2, color_e=(1, .03, .015), grano=0)); o.matrix_world = k @ Matrix.Translation((sx * .6, {"sedan": 2.09, "alto": 2.13, "camioneta": 2.44}[forma], .72 if forma == "sedan" else .84))
        o = caja(0, 0, 0, .42, .1, .15, liso("luz de adelante", (.9, .9, .85), .2, emite=16 if LUCES else 0, color_e=(1, .9, .7), grano=0)); o.matrix_world = k @ Matrix.Translation((sx * .6, -2.12, .68))
    goma = liso("goma", (.018, .018, .02), .6, grano=0)
    for yy in (-2.13, 2.42 if forma == "camioneta" else 2.1):                    # parachoques, placa y parrilla
        o = caja(0, 0, 0, 1.62, .12, .16, goma); o.matrix_world = k @ Matrix.Translation((0, yy, .36)); o = caja(0, 0, 0, .46, .15, .13, BLANCO); o.matrix_world = k @ Matrix.Translation((0, yy, .5))
    o = caja(0, 0, 0, .7, .1, .1, goma); o.matrix_world = k @ Matrix.Translation((0, -2.11, .7))
    for sx in (-1, 1):                         # parante, zocalo y espejo
        o = caja(0, 0, 0, .05, .09, .5, m); o.matrix_world = k @ Matrix.Translation((sx * .745, .22, .93)) @ Matrix.Rotation(sx * -.28, 4, "Y")
        o = caja(0, 0, 0, .05, 2.3, .13, goma); o.matrix_world = k @ Matrix.Translation((sx * .86, 0, .3)); o = caja(0, 0, 0, .2, .1, .13, m); o.matrix_world = k @ Matrix.Translation((sx * .92, -.72, .95))
    if LUCES:
        c = k @ Vector((0, -2.3, .7)); d = k @ Vector((0, -12, 0)); reflector(c.x, c.y, c.z, tuple(d), 260, (1, .88, .68), 60)


def _farola():
    """Cuatro faroles en brazos y uno al centro, como los del puente."""
    partes = []
    def agrega(o):
        partes.append(o)
    agrega(cilindro(0, 0, 0, .2, .5, HIERRO, .12, 16)); agrega(cilindro(0, 0, .5, .075, 3.7, HIERRO, .06, 12)); agrega(bola(0, 0, 2.4, .13, HIERRO, 12)); agrega(caja(0, 0, 3.55, 1.7, .06, .06, HIERRO)); agrega(caja(0, 0, 3.55, .06, 1.7, .06, HIERRO))
    for x, y, z in ((.85, 0, 3.6), (-.85, 0, 3.6), (0, .85, 3.6), (0, -.85, 3.6), (0, 0, 4.2)):
        agrega(cilindro(x, y, z, .05, .16, HIERRO, .12, 8, False)); agrega(cilindro(x, y, z + .16, .13, .46, FAROL, .2, 6, False)); agrega(cilindro(x, y, z + .62, .27, .2, HIERRO, .04, 6, False)); agrega(cilindro(x, y, z + .8, .03, .16, HIERRO, .01, 6, False))
        for i in range(6):
            t = i * math.pi / 3; agrega(caja(x + .165 * math.cos(t), y + .165 * math.sin(t), z + .16, .025, .025, .46, HIERRO))
    col = bpy.data.collections.new("farola")
    for o in partes:
        E.collection.objects.unlink(o); col.objects.link(o)
    return col


FAROLA = None


def farol(x, y, z, suelo=False):
    global FAROLA
    if FAROLA is None:
        FAROLA = _farola()
    o = bpy.data.objects.new("farol", None); o.instance_type = "COLLECTION"; o.instance_collection = FAROLA; o.location = (x, y, z); k = 1.18 if suelo else .95; o.scale = (k, k, k); E.collection.objects.link(o)
    if LUCES:
        luz_punto(x, y - .1, z + 4.9 * k, 520 if NOCHE else 330, (1, .52, .17), .35)


def luz_punto(x, y, z, w, color, r=.3):
    l = bpy.data.lights.new("luz", "POINT"); l.energy, l.color, l.shadow_soft_size = w, color, r; o = bpy.data.objects.new("luz", l); o.location = (x, y, z); E.collection.objects.link(o)
    return o


def reflector(x, y, z, hacia, w, color=(1, .52, .16), ang=62):
    l = bpy.data.lights.new("reflector", "SPOT"); l.energy, l.color, l.spot_size, l.spot_blend, l.shadow_soft_size = w, color, math.radians(ang), .7, .3
    o = bpy.data.objects.new("reflector", l); o.location = (x, y, z); o.rotation_euler = (Vector(hacia) - Vector((x, y, z))).to_track_quat("-Z", "Y").to_euler(); E.collection.objects.link(o)


# ---------- arboles y plantas: hojas de verdad, repartidas en copas ----------
def hojas(nombre, tonos, transl=.35):
    m = bpy.data.materials.new(nombre); k = Nodos(m); k.p.inputs["Roughness"].default_value = .6
    geo = k.n("NewGeometry"); r = k.rampa(*tonos); k.une(geo.outputs["Random Per Island"], r.inputs[0]); k.une(r.outputs[0], k.p.inputs["Base Color"])
    tr = k.n("BsdfTranslucent"); k.une(r.outputs[0], tr.inputs[0]); mz = k.n("MixShader"); mz.inputs[0].default_value = transl; k.une(k.p.outputs[0], mz.inputs[1]); k.une(tr.outputs[0], mz.inputs[2]); k.une(mz.outputs[0], k.t.nodes["Material Output"].inputs[0])
    return m


def copa(bolas, n, tam, semilla):
    """Hojas sueltas en la superficie de varias bolas: [(x, y, z, radio)]."""
    r = random.Random(semilla); verts, caras = [], []; pesos = [b[3] ** 2 for b in bolas]
    for _ in range(n):
        x, y, z, rad = r.choices(bolas, pesos)[0]; d = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized(); q = rad * (r.random() ** .40) * (1.12 if r.random() < .12 else 1)
        p = Vector((x, y, z)) + Vector((d.x, d.y, d.z * .82)) * q; u = Vector((r.gauss(0, 1), r.gauss(0, 1), r.gauss(0, 1))).normalized(); w = u.cross(d + Vector((.01, .02, .5))).normalized(); s = tam * r.uniform(.6, 1.3)
        i = len(verts); verts += [p - u * s, p + w * s * .5, p + u * s, p - w * s * .5]; caras.append((i, i + 1, i + 2, i + 3))
    me = bpy.data.meshes.new("copa"); me.from_pydata([tuple(v) for v in verts], [], caras)
    return me


def arbol(semilla, alto, ancho, mat, n=15000, tam=.17, tronco=True, bolas=11):
    r = random.Random(semilla); lista = [(0, 0, alto * .72, ancho * .50)]
    for _ in range(bolas):
        a = r.uniform(0, 6.28); d = r.uniform(.25, .92) * ancho; lista.append((d * math.cos(a), d * math.sin(a), alto * r.uniform(.46, 1.0) - d * .18, ancho * r.uniform(.17, .40)))
    col = bpy.data.collections.new("arbol"); o = bpy.data.objects.new("copa", copa(lista, n, tam, semilla)); o.data.materials.append(mat); col.objects.link(o)
    if tronco:
        for x, y, z, _ in lista[:7]:
            cu = bpy.data.curves.new("rama", "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = ancho * .055; s = cu.splines.new("POLY"); s.points.add(3)
            for p, (t, g) in zip(s.points, ((0, 1.25), (.35, .9), (.7, .5), (1, .15))):
                p.co = (x * t ** 1.8, y * t ** 1.8, z * t, 1); p.radius = g
            b = bpy.data.objects.new("rama", cu); cu.materials.append(liso("corteza", (.13, .09, .06), .9, esc=6, grano=.25)); col.objects.link(b)
    return col


def pino(mat):
    """Araucaria joven: pisos de ramas cada vez mas cortas."""
    bolas = [(math.cos(a + j) * w * .55, math.sin(a + j) * w * .55, z, w * .5) for j, (z, w) in enumerate(((1.3, 2.5), (2.6, 2.3), (3.9, 2.0), (5.2, 1.65), (6.4, 1.3), (7.5, .95), (8.5, .6), (9.3, .32))) for a in (0, 1.05, 2.1, 3.15, 4.2, 5.25)]
    col = bpy.data.collections.new("pino"); o = bpy.data.objects.new("copa", copa(bolas, 15000, .13, 5)); o.data.materials.append(mat); col.objects.link(o)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=.2, radius2=.03, depth=9.6); bmesh.ops.translate(bm, vec=(0, 0, 4.8), verts=bm.verts); t = malla("tronco", bm); t.data.materials.append(liso("corteza", (.13, .09, .06), .9, esc=6, grano=.25)); col.objects.link(t)
    return col


def planta(col, x, y, k=1.0, z=None):
    o = bpy.data.objects.new("planta", None); o.instance_type = "COLLECTION"; o.instance_collection = col; o.location = (x, y, orilla(x, y) - .1 if z is None else z); o.rotation_euler[2] = R.uniform(0, 6.28); f = k * R.uniform(.88, 1.14); o.scale = (f, f, f * R.uniform(.94, 1.08)); E.collection.objects.link(o)


def vegetacion():
    verde = hojas("hoja verde", ((0, (.022, .062, .010)), (.5, (.055, .125, .018)), (1, (.135, .215, .035)))); oliva = hojas("hoja sauce", ((0, (.045, .080, .020)), (.6, (.105, .155, .042)), (1, (.20, .25, .085)))); hondo = hojas("hoja honda", ((0, (.012, .045, .012)), (1, (.05, .11, .03))))
    rosa = hojas("arupo", ((0, (.52, .09, .22)), (.4, (.78, .2, .36)), (.8, (.92, .42, .55)), (1, (.95, .62, .7))), .45); flor = hojas("flor", ((0, (.75, .04, .03)), (.35, (.9, .4, .02)), (.6, (.92, .72, .05)), (.8, (.8, .1, .35)), (1, (.95, .9, .85))), .3)
    A = [arbol(1, 8.5, 3.6, verde, 52000, .092, True, 22), arbol(2, 10, 4.1, verde, 60000, .096, True, 26), arbol(3, 9, 3.9, oliva, 56000, .10, True, 24)]; H = [arbol(8, 11, 3.6, hondo, 30000, .13, True, 18), arbol(9, 13, 3.0, hondo, 30000, .13, True, 18)]; P = [arbol(4, 5.2, 3.1, rosa, 34000, .085, True, 20), arbol(5, 5.8, 3.3, rosa, 36000, .085, True, 20)]
    M = [arbol(6, 1.3, .95, verde, 1700, .09, False, 6), arbol(7, 1.6, 1.2, oliva, 1900, .1, False, 6)]; F = arbol(12, .75, .8, flor, 1500, .055, False, 7); PINO = pino(hondo)
    # a la derecha, los arboles grandes que tapan la muralla; a la izquierda, dos pinos y arupos en flor
    for x, y, i, k in ((15.5, -7.5, 2, 1.12), (20.5, -9.5, 1, 1.18), (27, -7.5, 2, 1.32), (34, -9, 0, 1.3), (42, -7, 1, 1.35), (51, -4, 2, 1.4), (60, -7, 0, 1.4), (70, -2, 1, 1.4), (24, -4.6, 0, 1.0)):
        planta(A[i], x, y, k)
    for x, y, k in ((-20.6, -6.4, .92), (-27.2, -7.4, .74), (12.2, -5.8, .6)):
        planta(PINO, x, y, k)
    for x, y, i, k in ((-14.6, -6.6, 0, .95),):
        planta(P[i], x, y, k)
    for x, y, i, k in ((-33.5, -8.5, 2, .98), (-39, -6, 0, .9), (-45, -9, 1, 1.15), (-51, -4, 1, 1.25), (-58, 3, 0, 1.3), (-66, -9, 2, 1.25), (-40, 11, 0, 1.1), (37, 10, 2, 1.05), (-49, 12, 2, 1.2), (47, 12, 0, 1.1), (62, 10, 1, 1.2)):
        planta(A[i], x, y, k)
    for x, y, k in ((-32, 15, .9), (30, 16, 1.0), (56, 16, 1.1), (-60, 17, 1.1)):
        planta(R.choice(H), x, y, k)
    for _ in range(330):                                                  # arboles entre las casas
        y = 16 + 260 * R.random() ** 1.25; x = R.uniform(-1, 1) * (45 + y * .66)
        if abs(x) > 11 or y > 60:
            planta(R.choice(A + H + H), x, y, R.uniform(.55, 1.0))
    for _ in range(360):                                                  # matas de la orilla
        x = R.uniform(-72, 72); s = 2.6 * math.sin(x / 17) + 1.4 * math.sin(x / 7 + 1); y = RIO2 + s + abs(R.gauss(0, 2.2)) - .8
        if abs(x) > 8.6:
            planta(R.choice(M), x, y, R.uniform(.5, 1.25))
    for s in (-1, 1):                                                     # jardineras al pie de la muralla
        for i in range(34):
            planta(F, s * (8.6 + i * .95), -4.9 - R.random() * .8, R.uniform(.8, 1.15))
    # pasto de cerca
    ma = hojas("brizna", ((0, (.06, .13, .02)), (.6, (.14, .24, .05)), (1, (.27, .33, .1))), .3); r = random.Random(3); v, c = [], []
    for _ in range(420):
        x, y = r.gauss(0, .55), r.gauss(0, .55); a = r.uniform(0, 6.28); h = r.uniform(.12, .34); dx, dy = .02 * math.cos(a), .02 * math.sin(a); i = len(v); v += [(x - dx, y - dy, 0), (x + dx, y + dy, 0), (x + r.gauss(0, .07), y + r.gauss(0, .07), h)]; c.append((i, i + 1, i + 2))
    me = bpy.data.meshes.new("pasto"); me.from_pydata(v, [], c); me.materials.append(ma)
    for _ in range(2600):
        x = R.uniform(-62, 62); y = R.uniform(RIO2 - 3, -3.5)
        if abs(x) > 8.4 and orilla(x, y) > -3.4:
            suelta(me, x, y, orilla(x, y) - .03, R.uniform(0, 6), R.uniform(.8, 1.35))


# ---------- la ciudad y los cerros ----------
def ciudad():
    paredes = [liso("pared" + str(i), c, .85, lejos=True, esc=.7, grano=.1) for i, c in enumerate(((.62, .59, .52), (.58, .53, .43), (.48, .27, .15), (.40, .43, .43), (.66, .64, .60), (.45, .46, .36), (.56, .46, .28), (.34, .19, .13), (.80, .78, .74), (.70, .62, .50)))]
    tejas = [teja("teja1", (.46, .15, .07), (.27, .075, .035), 3.0, True), teja("teja2", (.54, .22, .11), (.33, .1, .05), 3.0, True), teja("teja3", (.36, .13, .08), (.2, .065, .04), 3.0, True)]; losa = liso("losa", (.42, .42, .41), .9, lejos=True)
    marco = liso("marco", (.8, .8, .78), .6, lejos=True, grano=0)
    monton = {}                                      # una sola malla por material: miles de cajas sin miles de objetos
    def bloque(g, x, y, z, w, d, h, mat):
        v, c = monton.setdefault(mat.name, (mat, [], []))[1:]
        i = len(v)
        v += [tuple(g @ Vector((x + sx * w / 2, y + sy * d / 2, z + sz * h))) for sz in (0, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        c += [(i + 3, i + 2, i + 1, i), (i + 4, i + 5, i + 6, i + 7)] + [(i + q, i + (q + 1) % 4, i + 4 + (q + 1) % 4, i + 4 + q) for q in range(4)]
    def casa(x, y, w, d, h, giro, plano):
        g = Matrix.Translation((x, y, orilla(x, y) - 1.2)) @ Matrix.Rotation(giro, 4, "Z"); mat = R.choice(paredes)
        bloque(g, 0, 0, 0, w, d, h + 1.2, mat)
        if plano:
            bloque(g, 0, 0, h + 1.2, w + .3, d + .3, .35, losa)
            if R.random() < .6:
                bloque(g, w * .2, d * .1, h + 1.5, w * .35, d * .35, 2.0, mat)
            if R.random() < .4:
                bloque(g, -w * .25, 0, h + 1.5, 1.4, 1.4, 1.4, liso("tanque", (.05, .12, .3), .5, lejos=True, grano=0))
        else:
            bm = bmesh.new(); a, b, al = w / 2 + .45, d / 2 + .45, d * .27
            v = [bm.verts.new(p) for p in ((-a, -b, 0), (a, -b, 0), (a, b, 0), (-a, b, 0), (-a * .86, 0, al), (a * .86, 0, al))]
            for f in ((0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4), (3, 2, 1, 0)):
                bm.faces.new([v[i] for i in f])
            pon(malla("techo", bm), R.choice(tejas)).matrix_basis = g @ Matrix.Translation((0, 0, h + 1.2))
        pisos = max(1, int(h // 2.9)); nx = max(2, int(w // 2.5))
        for p in range(pisos):
            for i in range(nx):
                vx = -w / 2 + (i + .5) * w / nx; vz = 2.1 + p * 2.9; vid = VIDRIO if R.random() < (.44 if NOCHE else .34 if TARDE else 0) else VIDRIO_A
                es_puerta = p == 0 and i == nx // 2; baja = .9 if es_puerta else 0
                bloque(g, vx, -d / 2 - .02, vz - baja, 1.25, .1, 2.2 if es_puerta else 1.4, marco); bloque(g, vx, -d / 2 - .06, vz + .1 - baja, 1.02, .1, 1.95 if es_puerta else 1.2, vid)
            if p and R.random() < .35:
                bloque(g, 0, -d / 2 - .5, 1.65 + p * 2.9, w * .7, 1.0, .14, losa); bloque(g, 0, -d / 2 - .98, 1.8 + p * 2.9, w * .7, .05, .75, HIERRO)
    puestos = []
    def libre(x, y, r):
        return all((x - a) ** 2 + (y - b) ** 2 > (r + c) ** 2 for a, b, c in puestos)
    # tres edificios sueltos y, mas lejos, casas bajas entre arboles: desde el puente la ciudad es una franja al pie del cerro
    for x, y, w, d, h, p in ((92, 150, 16, 13, 17, 1), (-88, 176, 15, 13, 14, 1), (44, 214, 14, 12, 12, 1)):
        casa(x, y, w, d, h, R.uniform(-.1, .1), p); puestos.append((x, y, w * .62))
    n = 0
    for _ in range(9000):
        if n >= 185:
            break
        y = 74 + 205 * R.random() ** .75; x = R.uniform(-1, 1) * (62 + y * .66); w, d = R.uniform(8, 13), R.uniform(7, 11)
        if abs(x) < 8 and y < 120 or not libre(x, y, w * .62):
            continue
        casa(x, y, w, d, R.choice([3.2, 3.4, 5.8, 6.2, 6.2, 9]), R.uniform(-.35, .35), R.random() < .45); puestos.append((x, y, w * .56)); n += 1
    for mat, v, c in monton.values():
        me = bpy.data.meshes.new("casas"); me.from_pydata(v, [], c); pon(bpy.data.objects.new("casas", me), mat)
    # la catedral: dos torres claras que asoman sobre los techos
    x, y = -33, 112; z = orilla(x, y); clara = liso("catedral", (.86, .82, .72), .8, lejos=True)
    caja(x, y + 14, z, 15, 30, 13, clara); piramide(x, y + 14, z + 13, 8, 15.5, .3, 13, 5, tejas[1])
    for s in (-1, 1):
        caja(x + s * 6.6, y, z, 5.4, 5.4, 19, clara); caja(x + s * 6.6, y, z + 19, 6.0, 6.0, .6, marco); caja(x + s * 6.6, y, z + 19.6, 4.2, 4.2, 4.6, clara); caja(x + s * 6.6, y - 2.15, z + 20.3, 1.5, .1, 2.8, OSCURO); piramide(x + s * 6.6, y, z + 24.2, 2.5, 2.5, .1, .1, 5, tejas[0]); caja(x + s * 6.6, y - 2.75, z + 9, 1.5, .1, 3, VIDRIO_A)


def cerros():
    """El Villonaco con sus aerogeneradores, detras de lomas mas cercanas. Verde de montaña, con quebradas y bosques."""
    def loma(nombre, y1, y2, ancho, perfil, semilla, tonos, nx=260, ny=90, rug=1.0):
        bm = bmesh.new(); vs = []
        for j in range(ny + 1):
            t = j / ny; y = y1 + (y2 - y1) * t; fila = []
            for i in range(nx + 1):
                x = -ancho + 2 * ancho * i / nx; cresta = perfil(x); q = math.sin(min(1, t * 1.18) * math.pi / 2) ** 1.25
                p = Vector((x / 420 + semilla, y / 420, semilla)); f = noise.fractal(p, 1.0, 2.05, 7); g = 1 - abs(noise.noise(Vector((x / 230 + semilla, y / 520, 1.5))))
                fila.append(bm.verts.new((x, y, -6 + cresta * q * (1 + .20 * rug * f) - cresta * .16 * rug * (g ** 3) * math.sin(math.pi * min(1, t)))))
            vs.append(fila)
        for j in range(ny):
            for i in range(nx):
                bm.faces.new((vs[j][i], vs[j][i + 1], vs[j + 1][i + 1], vs[j + 1][i]))
        puntos = [tuple(v.co) for f in vs for v in f]; pon(malla(nombre, bm), suelo_vivo(nombre, *tonos, esc=.0065 if rug == 1 else .012, relieve=11.0 if rug == 1 else 6.0, sombras=.55 if CIELO == "dia" else 0), True); return puntos
    bosque = ((.36, (.008, .030, .010)), (.46, (.018, .058, .014)), (.56, (.045, .105, .022)), (.68, (.105, .155, .042)), (.80, (.17, .16, .07)))
    pl = loma("loma", 270, 1000, 1500, lambda x: 40 + 17 * math.sin(x / 260 + 1) + 11 * math.sin(x / 110), 3.3, bosque, rug=.8)
    # las casas que suben por la loma: a esta distancia son puntos claros de dia y luces de noche
    paredes = [liso("lejos" + str(i), c, .85, lejos=True, grano=0) for i, c in enumerate(((.46, .43, .38), (.36, .32, .26), (.30, .17, .11), (.40, .40, .40)))]; techo = liso("lejos techo", (.26, .10, .06), .9, lejos=True, grano=0)
    luces = liso("lejos luz", (.03, .03, .03), .5, emite=5.0 if NOCHE else 2.6 if TARDE else 0, color_e=(1, .50, .14), grano=0); cajas = {}
    for _ in range(1700):
        x, y = R.gauss(0, 360), 280 + 330 * R.random() ** 2.3
        if noise.noise(Vector((x / 90, y / 70, 4.0))) < -.14 + (y - 280) / 1700 or abs(x) > 1450:
            continue
        fi, co = (y - 270) / 730 * 90, (x + 1500) / 3000 * 260; z = pl[int(fi) * 261 + int(co)][2]; w, d, h = R.uniform(5, 10), R.uniform(5, 9), R.choice((3, 3, 4, 5.5, 6))
        for mat, dy, dz, a1, b1, c1 in ((R.choice(paredes), 0, 0, w, d, h), (techo if R.random() < .6 else paredes[0], 0, h, w + .8, d + .8, .8)) + (((luces, -d / 2 - .2, h * .5, 1.7, .2, 1.5),) if LUCES and R.random() < .62 else ()):
            v, c = cajas.setdefault(mat.name, (mat, [], []))[1:]; i = len(v); dx = R.uniform(-w * .3, w * .3) if mat is luces else 0
            v += [(x + dx + sx * a1 / 2, y + dy + sy * b1 / 2, z - 2 + dz + sz * c1) for sz in (0, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; c += [(i + 3, i + 2, i + 1, i), (i + 4, i + 5, i + 6, i + 7)] + [(i + q, i + (q + 1) % 4, i + 4 + (q + 1) % 4, i + 4 + q) for q in range(4)]
    if LUCES:                                  # la ciudad de noche se lee por sus luces: calles y ventanas regadas por la loma
        tonos = [liso("punto" + str(i), (.02, .02, .02), .5, emite=e * (1 if NOCHE else .7), color_e=c, grano=0) for i, (c, e) in enumerate((((1, .36, .06), 3.6), ((1, .48, .14), 3.0), ((1, .74, .44), 3.4), ((.78, .88, 1), 2.6)))]
        for _ in range(7600):
            x, y = R.gauss(0, 430), 110 + 725 * R.random() ** 1.25
            if abs(x) > 1450 or noise.noise(Vector((x / 80, y / 60, 9.0))) + .35 * noise.noise(Vector((x / 17, y / 17, 2.0))) < -.10 + (y - 275) / 1500:
                continue
            z = (orilla(x, y) if y < 270 else pl[int((y - 270) / 730 * 90) * 261 + int((x + 1500) / 3000 * 260)][2]) + R.uniform(3, 7); t = R.uniform(.28, .62) * (.45 + y / 480); mat = R.choices(tonos, (6, 4, 2, 1))[0]
            v, c = cajas.setdefault(mat.name, (mat, [], []))[1:]; i = len(v); v += [(x - t, y, z), (x + t, y, z), (x + t, y, z + t * 1.7), (x - t, y, z + t * 1.7)]; c.append((i, i + 1, i + 2, i + 3))
    for mat, v, c in cajas.values():
        me = bpy.data.meshes.new("caserio"); me.from_pydata(v, [], c); pon(bpy.data.objects.new("caserio", me), mat)
    def filo(x):
        d = (x - 1180) / 270                                               # la cumbre redonda, a la derecha
        return 188 + 20 * math.sin(x / 520 + 1.1) + 8 * math.sin(x / 130) + 92 * math.exp(-d * d) + (34 * math.exp(-((x + 1500) / 500) ** 2))
    puntos = loma("villonaco", 1100, 3000, 3400, filo, 7.1, bosque, 340, 110)
    blanco = liso("aerogenerador", (.86, .87, .88) if not TARDE else (.02, .018, .02), .4, lejos=not TARDE, grano=0)
    cima = lambda x: max(p[2] for p in puntos if abs(p[0] - x) < 12)
    for i, x in enumerate((-330, -205, -85, 40, 160, 520, 625, 730, 835, 930)):
        y = 2560; z = cima(x) - 3; k = .36; AEROS.append((x, y, z + 93 * k, i))
        cilindro(x, y, z, 2.6 * k, 92 * k, blanco, 1.4 * k, 10); caja(x, y - 5 * k, z + 90 * k, 5 * k, 14 * k, 5.4 * k, blanco)


AEROS = []                                # las aspas las pone y las mueve la pagina, encima del dibujo (puerta.js)


# ---------- cielo ----------
def c8(*rgb, f=1.0):
    """Color medido en una foto (0 a 255) pasado a luz lineal."""
    return tuple(f * ((v / 255) / 12.92 if v <= 10 else ((v / 255 + .055) / 1.055) ** 2.4) for v in rgb)


def cielo():
    """Se pinta por direccion: un degradado segun la altura, el brillo del lado por donde se fue el sol y las nubes de cada hora."""
    w = bpy.data.worlds.new("cielo"); E.world = w; w.use_nodes = True; t = w.node_tree; k = Nodos.__new__(Nodos); k.t = t; k.p = None
    fondo, sal = t.nodes["Background"], t.nodes["World Output"]
    geo = k.n("TexCoord"); sep = k.n("SeparateXYZ"); k.une(geo.outputs["Generated"], sep.inputs[0]); alto = sep.outputs[2]
    def suma(color, otro, f=1.0, modo="ADD"):
        m = k.mezcla(modo, f); k.une(color, m.inputs[1]); k.une(otro, m.inputs[2]); return m.outputs[0]
    def entre(valor, a, b):
        m = k.n("MapRange", clamp=True, interpolation_type="SMOOTHSTEP"); m.inputs[1].default_value, m.inputs[2].default_value = a, b; k.une(valor, m.inputs[0]); return m.outputs[0]
    def por(a, b):
        m = k.n("Math", operation="MULTIPLY"); k.une(a, m.inputs[0])
        if isinstance(b, float):
            m.inputs[1].default_value = b
        else:
            k.une(b, m.inputs[1])
        return m.outputs[0]
    def ruido(estira, escala, corre=(0, 0, 0), detalle=12.0, aspero=.55, tuerce=.15):
        mp = k.n("Mapping"); mp.inputs["Scale"].default_value = estira; mp.inputs["Location"].default_value = corre; k.une(geo.outputs["Generated"], mp.inputs[0])
        n = k.n("TexNoise", _Scale=escala, _Detail=detalle, _Roughness=aspero, _Distortion=tuerce); k.une(mp.outputs[0], n.inputs["Vector"]); return n.outputs["Fac"]
    def sobre(color, mascara, nube):
        m = k.mezcla(); k.une(mascara, m.inputs[0]); k.une(color, m.inputs[1]); k.une(nube, m.inputs[2]); return m.outputs[0]
    def luz(n1, n2, a=-.05, b=.075):
        d = k.n("Math", operation="SUBTRACT"); k.une(n1, d.inputs[0]); k.une(n2, d.inputs[1]); return entre(d.outputs[0], a, b)
    def rampa(valor, *paradas):
        r = k.rampa(*paradas); k.une(valor, r.inputs[0]); return r.outputs[0]

    # el filo del Villonaco queda a unos 0,14 de altura; arriba de la imagen, 0,33
    color = rampa(alto, *de(
        dia=[(.0, (.60, .80, .97)), (.10, (.34, .62, .95)), (.24, (.10, .36, .86)), (.7, (.03, .16, .62))],
        nublado=[(.0, (.62, .68, .76)), (.2, (.42, .48, .57)), (.7, (.27, .32, .41))],
        limpio=[(0.0267, c8(255, 206, 62)), (0.07, c8(253, 190, 56)), (0.1018, c8(232, 154, 54)), (0.1364, c8(176, 116, 56)), (0.174, c8(112, 82, 58)), (0.2216, c8(66, 63, 66)), (0.2794, c8(37, 49, 68)), (0.3444, c8(24, 36, 57)), (0.7, c8(12, 20, 38))],
        naranja=[(0.0267, c8(255, 168, 62)), (0.07, c8(250, 142, 56)), (0.1075, c8(212, 116, 72)), (0.1494, c8(142, 104, 98)), (0.2, c8(92, 98, 116)), (0.2649, c8(62, 74, 100)), (0.3444, c8(42, 52, 80)), (0.7, c8(18, 26, 48))],
        violeta=[(0.0267, c8(250, 176, 178)), (0.07, c8(238, 140, 176)), (0.1018, c8(178, 100, 178)), (0.1422, c8(116, 80, 176)), (0.2, c8(76, 62, 156)), (0.2722, c8(52, 42, 124)), (0.3444, c8(38, 29, 94)), (0.7, c8(20, 14, 56))],
        noche=[(.0, (.045, .075, .16)), (.12, (.022, .045, .115)), (.4, (.009, .02, .062)), (.8, (.004, .009, .032))],
        noche_nublada=[(.0, (.05, .06, .085)), (.2, (.026, .032, .05)), (.7, (.012, .015, .026))]))
    dsol = Vector(de(dia=(-.72, -.62, .92), tarde=(.02, .985, .05), noche=(.395, .915, .238))).normalized()
    pro = k.n("VectorMath", operation="DOT_PRODUCT"); pro.inputs[1].default_value = dsol; k.une(geo.outputs["Generated"], pro.inputs[0]); hacia_sol = pro.outputs["Value"]
    if CIELO in ("limpio", "naranja"):
        color = suma(color, rampa(hacia_sol, (.93, (0, 0, 0)), (.99, c8(70, 34, 8)), (1, c8(120, 74, 20))))
    if CIELO == "dia":
        # nubes grandes de media tarde, blancas arriba y grises por debajo
        n1, n2 = ruido((1, 1, 2.1), 4.4, (1.3, .2, 0)), ruido((1, 1, 2.1), 4.4, (1.27, .2, .065)); color = sobre(color, por(por(entre(n1, .468, .625), entre(alto, .02, .10)), .95), rampa(luz(n1, n2), (0, (.40, .49, .63)), (.42, (.72, .79, .88)), (.75, (.98, .985, .99)), (1, (1.12, 1.10, 1.06))))
    elif CIELO == "nublado":
        n1, n2 = ruido((1, 1, 2.3), 3.6, (5.3, .7, 0)), ruido((1, 1, 2.3), 3.6, (5.27, .7, .06)); color = sobre(color, por(entre(n1, .32, .56), .96), rampa(luz(n1, n2, -.06, .08), (0, (.16, .185, .235)), (.5, (.42, .465, .54)), (1, (.98, 1.0, 1.04))))
        n3 = ruido((1, 1, 3.4), 7.0, (2.2, 4.4, 1)); color = sobre(color, por(entre(n3, .56, .74), .5), rampa(alto, (0, (.13, .15, .2)), (1, (.13, .15, .2))))
    elif CIELO == "limpio":
        # dos o tres nubes alargadas, oscuras a contraluz
        n = ruido((1, 1, 6.5), 5.6, (3.55, .4, .37), 9.0, .5); color = sobre(color, por(por(entre(n, .615, .665), entre(alto, .085, .13)), .92), rampa(alto, (.07, c8(92, 58, 40)), (.15, c8(50, 38, 38)), (.28, c8(20, 24, 34))))
    elif CIELO == "naranja":
        # brochazos encendidos por debajo
        n1, n2 = ruido((1, 1, 6.0), 3.3, (7.1, 1.4, .2), 13.0, .6, .35), ruido((1, 1, 6.0), 3.3, (7.1, 1.4, .30), 13.0, .6, .35)
        color = sobre(color, por(por(entre(n1, .44, .66), entre(alto, .02, .08)), .96), rampa(luz(n2, n1, -.07, .09), (0, c8(84, 62, 80)), (.4, c8(176, 88, 72)), (.72, c8(240, 122, 58)), (1, c8(255, 186, 104))))
    elif CIELO == "violeta":
        # cielo aborregado: grumos chicos dentro de bandas grandes
        banda = ruido((1, 1, 3.6), 2.7, (2.6, 3.1, .5), 6.0, .5, .3); g1, g2 = ruido((1, 1, 3.0), 23.0, (1, 2, 3), 5.0, .55, .5), ruido((1, 1, 3.0), 23.0, (1, 2, 3.035), 5.0, .55, .5)
        junta = k.n("Math", operation="MULTIPLY_ADD"); junta.inputs[1].default_value = .62; k.une(g1, junta.inputs[0]); k.une(por(banda, 1.0), junta.inputs[2])
        color = sobre(color, por(por(entre(junta.outputs[0], .755, .93), entre(alto, .04, .10)), .95), rampa(luz(g2, g1, -.09, .10), (0, c8(58, 30, 92)), (.35, c8(116, 32, 86)), (.7, c8(184, 44, 78)), (1, c8(242, 112, 116))))
    elif CIELO == "noche":
        es = k.n("TexVoronoi", feature="F1"); es.inputs["Scale"].default_value = 170; k.une(geo.outputs["Generated"], es.inputs["Vector"])
        color = suma(color, suma(rampa(es.outputs["Distance"], (.0, (2.6, 2.6, 2.9)), (.075, (0, 0, 0))), rampa(ruido((1, 1, 1), 9.0, detalle=2.0), (.40, (0, 0, 0)), (.60, (1, 1, 1))), 1.0, "MULTIPLY"))
        color = suma(color, rampa(hacia_sol, (.965, (0, 0, 0)), (.996, (.010, .015, .027)), (1, (.07, .08, .10))))
        luna = k.n("MapRange", clamp=True); luna.inputs[1].default_value, luna.inputs[2].default_value = .99990, .99992; k.une(hacia_sol, luna.inputs[0]); blanco = k.n("RGB"); blanco.outputs[0].default_value = (1.5, 1.42, 1.2, 1); color = sobre(color, luna.outputs[0], blanco.outputs[0])
        n1, n2 = ruido((1, 1, 2.4), 4.0, (7.2, 1, 0)), ruido((1, 1, 2.4), 4.0, (7.17, 1, .05)); color = sobre(color, por(entre(n1, .55, .70), .9), rampa(luz(n1, n2), (0, (.012, .018, .038)), (1, (.05, .062, .095))))
    else:
        n1, n2 = ruido((1, 1, 2.3), 3.4, (9.3, .7, 0)), ruido((1, 1, 2.3), 3.4, (9.3, .7, -.06)); color = sobre(color, por(entre(n1, .34, .58), .95), rampa(luz(n1, n2, -.06, .08), (0, (.010, .012, .02)), (.6, (.035, .038, .05)), (1, (.095, .085, .085))))
    k.une(color, fondo.inputs[0]); fondo.inputs[1].default_value = de(dia=.95, nublado=.85, tarde=1.5, noche=1.0); k.une(fondo.outputs[0], sal.inputs[0])
    # el sol, la claridad de un cielo cubierto, lo que queda de luz al anochecer o la luna
    l = bpy.data.lights.new("sol", "SUN"); l.energy, l.angle, l.color = de(dia=(5.4, .010, (1, .87, .70)), nublado=(1.1, .9, (.92, .95, 1)), limpio=(.42, .8, (1, .70, .48)), naranja=(.44, .8, (1, .60, .46)), violeta=(.40, .8, (.86, .55, .90)), noche=(.10, .02, (.62, .74, 1)), noche_nublada=(.07, .9, (.7, .78, 1)))
    o = bpy.data.objects.new("sol", l); o.rotation_euler = Vector(de(dia=(-.84, -.58, .60), nublado=(-.5, -.6, 1.2), tarde=(-.75, -.75, .75), noche=(-.6, -.5, .8))).to_track_quat("Z", "Y").to_euler(); E.collection.objects.link(o)


# ---------- camara y salida ----------
ANCHO, ALTO = 1800, 1650                    # de aqui salen los dos recortes de la pagina: (x, y, ancho, alto)
RECORTES = {"alto": (166, 42, 1500, 1608), "ancho": (0, 37, 1800, 1508)}


def camara():
    c = bpy.data.cameras.new("camara"); o = bpy.data.objects.new("camara", c); E.collection.objects.link(o); E.camera = o; c.clip_end = 9000; c.sensor_fit = "HORIZONTAL"
    o.location = (-21, -94, 13.5); c.angle = math.radians(42); c.shift_y = -.0067; o.rotation_euler = (math.pi / 2, 0, math.atan2(94, 21.5) - math.pi / 2)
    E.render.resolution_x, E.render.resolution_y, E.render.resolution_percentage = ANCHO, ALTO, ESCALA
    return o


import time
_t = time.time()
for f in (puente, cielo) if AUTOS else (puerta, murallas, terreno, puente, vegetacion, ciudad, cerros, cielo):
    f(); print(f.__name__, round(time.time() - _t, 1), flush=True)
cam = camara()
if LUCES:
    for x in (-11.5, 11.5):
        reflector(x, -11, .4, (0, 0, 17), 8200, ang=46)
    for x in (-16, -24, -34, 14):
        reflector(x, -8, .3, (x * 1.02, 0, 5), 1500, ang=95)
    reflector(-5.4, -2.2, 12.9, (0, 3, 25), 2300, ang=80); reflector(5.4, -2.2, 12.9, (0, 3, 25), 2300, ang=80); luz_punto(0, 1, 5.0, 520, (1, .62, .28), .6); reflector(0, -5, 25.6, (0, 3, 34), 1100, (.75, 1, .8), 80)

E.render.engine = "CYCLES"; cy = E.cycles; cy.device = "CPU"; cy.samples = MUESTRAS; cy.use_adaptive_sampling = True; cy.adaptive_threshold = .04; cy.use_denoising = True; cy.denoiser = "OPENIMAGEDENOISE"; cy.max_bounces = 6; cy.diffuse_bounces = 2; cy.glossy_bounces = 3; cy.transmission_bounces = 2; cy.sample_clamp_indirect = 6; cy.caustics_reflective = cy.caustics_refractive = False
E.view_settings.view_transform = "AgX"; E.view_settings.look = "AgX - Punchy"; E.view_settings.exposure = de(dia=.86, nublado=.70, tarde=.95, noche=1.2)
E.render.image_settings.file_format = "PNG"; E.render.image_settings.color_mode = "RGBA"; E.render.film_transparent = True; E.render.filepath = SALIDA
# donde caen en la imagen las cosas que se mueven encima (aspas, manecillas, bandera y via): lo usa la pagina
from bpy_extras.object_utils import world_to_camera_view as en_imagen
from PIL import Image
import json
bpy.context.view_layer.update()


VIA = .8                                    # por donde van los autos: una sola via, hacia la ciudad


def pixel(x, y, z):
    p = en_imagen(E, cam, Vector((x, y, z))); return [round(p.x * ANCHO, 1), round((1 - p.y) * ALTO, 1)]


def dibuja(ruta, transparente, cielo=False, muestras=MUESTRAS):
    """La escena usa la curva de color de una camara; el cielo sale tal como se midio en las fotos."""
    E.render.film_transparent = transparente; E.render.filepath = ruta; cy.samples = muestras; cy.use_denoising = not cielo
    v = E.view_settings; v.view_transform, v.look, v.exposure = ("Standard", "None", 0) if cielo else ("AgX", "AgX - Punchy", de(dia=.86, nublado=.70, tarde=.95, noche=1.2))
    bpy.ops.render.render(write_still=True); return Image.open(ruta)


if AUTOS:
    # cada auto se dibuja solo, en 26 puestos a lo largo del puente, con su sombra en la calle. La pagina lo desliza de uno a otro.
    calle = [o for o in E.objects if o.type == "MESH" and any(m and m.name == "asfalto" for m in o.data.materials)]
    for o in E.objects:
        if o.type not in ("LIGHT", "CAMERA"):
            o.hide_render = o not in calle
    for o in calle:
        o.is_shadow_catcher = True
    E.render.use_persistent_data = True; E.render.use_border = E.render.use_crop_to_border = True; cy.adaptive_threshold = .03
    N, puestos, hojas_, x0, y0, fila = 26, {}, [], 0, 0, 0; lienzo = Image.new("RGBA", (2048, 2048))
    for nombre, forma, color in (("blanco", "sedan", (.60, .60, .58)), ("plomo", "alto", (.17, .18, .19)), ("azul", "camioneta", (.022, .050, .115)), ("vino", "sedan", (.24, .016, .020)), ("negro", "alto", (.012, .013, .015))):
        for x in (VIA,):
            antes = set(E.objects); carro(x, 0, math.pi, color, forma, False); piezas = [o for o in E.objects if o not in antes]; inicio = {o: o.matrix_world.copy() for o in piezas}
            a1, a2 = math.atan2(x + 21, -67 + 94), math.atan2(x + 21, 9 + 94); lista = []
            for i in range(N):
                y = (x + 21) / math.tan(a1 + (a2 - a1) * i / (N - 1)) - 94; bpy.context.view_layer.update()
                p0, p = Matrix.Translation((x, 0, sube(0) + .02)), Matrix.Translation((x, y, sube(y) + .02)); inc = lambda t: Matrix.Rotation(math.atan2(sube(t + 1) - sube(t - 1), 2), 4, "X")
                for o in piezas:
                    o.matrix_world = p @ inc(y) @ inc(0).inverted() @ p0.inverted() @ inicio[o]
                e = [pixel(x + sx * 1.5, y + sy * 3.1, sube(y) + sz) for sx in (-1, 1) for sy in (-1, 1) for sz in (-.1, 1.9)]
                izq, der, arr, aba = min(q[0] for q in e) - 16, max(q[0] for q in e) + 16, min(q[1] for q in e) - 6, max(q[1] for q in e) + 8
                izq, der, arr, aba = max(0, izq), min(ANCHO, der), max(0, arr), min(ALTO, aba); r_ = E.render
                if der - izq < 8 or aba - arr < 8:
                    continue
                r_.border_min_x, r_.border_max_x, r_.border_min_y, r_.border_max_y = izq / ANCHO, der / ANCHO, 1 - aba / ALTO, 1 - arr / ALTO
                im = dibuja(SALIDA + ".t.png", True).convert("RGBA").copy(); bb = im.split()[3].point(lambda v: 255 if v > 5 else 0).getbbox()
                if not bb:
                    continue
                im = im.crop(bb); w, h = im.size
                if x0 + w > lienzo.width:
                    x0, y0, fila = 0, y0 + fila + 2, 0
                lienzo.paste(im, (x0, y0)); s_ = ESCALA / 100; ancla = pixel(x, y, sube(y)); lista.append([round(y, 2), x0, y0, w, h, round((ancla[0] - round(izq)) * s_ - bb[0], 1), round((ancla[1] - round(arr)) * s_ - bb[1], 1)]); x0 += w + 2; fila = max(fila, h)
            puestos[nombre] = lista
            for o in piezas:
                bpy.data.objects.remove(o)
    lienzo.crop((0, 0, 2048, y0 + fila)).save(SALIDA)
    via = [[y] + pixel(VIA, y, sube(y)) + [round(1000 / (Vector((0, y, 2)) - cam.location).length, 2)] for y in range(-72, 14, 2)]
    json.dump({"escala": ESCALA / 100, "autos": puestos, "via": via}, open(SALIDA.replace(".png", ".json"), "w"))
elif MASCARA:
    # que se mueve en cada punto: rojo el agua y la bandera, verde las hojas, azul lo que tapa a los autos; al lado, el cielo
    m = bpy.data.materials.new("plano"); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); inf, em, sl = t.nodes.new("ShaderNodeObjectInfo"), t.nodes.new("ShaderNodeEmission"), t.nodes.new("ShaderNodeOutputMaterial"); t.links.new(inf.outputs["Color"], em.inputs[0]); t.links.new(em.outputs[0], sl.inputs[0])
    for o in bpy.data.objects:
        n = o.name.split(".")[0]; c = [Vector(q) for q in o.bound_box] if o.type in ("MESH", "CURVE") else []; p = o.matrix_world @ (sum(c, Vector()) / 8) if c else o.matrix_world.translation
        cerca = n not in ("cinta",) and p.x < -3.6 and PU1 - 1 < p.y < -9.5 and p.z > -.3 or n == "cinta" and p.x < -3.6 and p.z > sube(p.y) + .28
        o.color = (1, 0, 0, 1) if n in ("agua", "bandera") else (0, 1, 0, 1) if n in ("planta", "copa", "pasto") else (0, .5, 0, 1) if n == "rama" else (0, 0, 1, 1) if cerca else (0, 0, .5, 1) if p.y > -3.5 and p.z > .3 and p.y < 12 else (0, 0, 0, 1)
    # los faroles son copias de una sola pieza: aqui se separan para saber cuales quedan delante de los autos
    for o in [o for o in E.objects if o.instance_type == "COLLECTION" and o.instance_collection.name.startswith("farola")]:
        for q in o.instance_collection.objects:
            k_ = q.copy(); k_.matrix_world = o.matrix_world @ q.matrix_world; k_.color = (0, 0, 1 if o.location.x < -3.6 and o.location.y < -9 else 0, 1); E.collection.objects.link(k_)
        o.hide_render = True
    bpy.context.view_layer.material_override = m; cy.use_adaptive_sampling = False
    im = dibuja(SALIDA, True, True, 12).convert("RGBA"); r_, g_, b_, a_ = im.split(); ancho, alto = im.size
    doble = Image.new("RGB", (ancho * 2, alto)); doble.paste(Image.merge("RGB", (r_, g_, b_)), (0, 0)); neg = a_.point(lambda v: 255 - v); doble.paste(Image.merge("RGB", (neg, neg, neg)), (ancho, 0)); doble.save(SALIDA)
    datos = {"reloj": [pixel(0, -.42, 21.35), pixel(1.5, -.42, 21.35), pixel(0, -.42, 22.85)], "aspa": round(20.5 / 2660 * ANCHO / (2 * math.tan(cam.data.angle / 2)), 1), "ejes": [pixel(x, y - 9, z) for x, y, z, i in AEROS], "recortes": RECORTES,
             "bandera": [pixel(*q) for q in BANDERA]}
    json.dump(datos, open(SALIDA.replace(".png", ".json"), "w")); print(json.dumps(datos))
else:
    frente = dibuja(SALIDA, True).convert("RGBA").copy()
    for o in E.objects:
        o.hide_render = o.type != "CAMERA"
    fondo = dibuja(SALIDA.replace(".png", "-cielo.png"), False, True, 24).convert("RGBA").copy(); fondo.alpha_composite(frente); fondo.convert("RGB").save(SALIDA)
