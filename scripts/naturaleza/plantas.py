# Los arboles, las matas, las piedras, las flores, los hongos y los juncos del mundo: se
# modelan y se pintan aca, con Blender, en el estilo de los personajes. Deja un GLB con una
# pieza por planta y una sola textura; plantas.mjs lo achica y lo guarda en assets/naturaleza.
#
#   blender -b --factory-startup -P scripts/naturaleza/plantas.py -- <salida.glb> [lado]
#
# Medidas del juego: el heroe mide 2,1. El atributo _TINT dice cuanto toma cada vertice del
# color de su copia (la copa 1, el tronco 0) y 2 es musgo, que toma el del mapa: eso va en gris
# y el mapa lo colorea.
import math
import os
import sys

from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taller import TAU, Planta, corteza, hojas, hornear_todo, pintura, roca, tinte  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1 :]


# ---------- cada planta ----------


# Los racimos de cada copa: [x, y, z, radio].
ROBLE = [
    (0.0, 0.0, 2.34, 0.5), (0.5, 0.1, 1.86, 0.44), (-0.46, 0.26, 1.92, 0.44), (-0.16, -0.5, 1.86, 0.44),
    (0.16, 0.52, 1.84, 0.42), (0.36, -0.36, 2.12, 0.38), (-0.32, -0.12, 2.3, 0.36), (0.2, 0.28, 2.3, 0.36),
    (-0.56, -0.26, 1.64, 0.3), (0.5, -0.3, 1.6, 0.3),
]
ALAMO = [
    (0.0, 0.0, 2.62, 0.26), (0.08, 0.08, 2.3, 0.3), (-0.12, -0.06, 2.2, 0.3), (0.16, -0.1, 1.92, 0.34),
    (-0.16, 0.14, 1.76, 0.34), (0.0, -0.2, 1.52, 0.34), (0.18, 0.14, 1.4, 0.34), (-0.18, -0.02, 1.2, 0.34), (0.06, 0.0, 1.02, 0.3),
]


def pino(nombre, capas, puntas, semilla, hoja, tronco, lados=6):
    p = Planta(nombre, semilla)
    if lados:
        p.tubo(tronco, [(0, 0, -0.05), (0, 0, 0.16), (0.01, 0, 0.95)], [0.17, 0.11, 0.08], lados, False)
    alto = 2.9
    bases = [0.62 + (alto - 1.25) * (k / max(1, capas - 1)) ** 0.92 for k in range(capas)]
    for k, z in enumerate(bases):
        t = k / max(1, capas - 1)
        radio = 0.74 * (1 - t) + 0.24 * t
        alta = 0.72 * (1 - t) + 0.66 * t
        if capas < 4:
            # Con pocas capas, cada una llega hasta adentro de la de arriba.
            alta, radio = (bases[k + 1] - z + 0.34 if k + 1 < capas else 0.8), radio * 1.06
        p.falda(hoja, z, alta, radio, max(min(5, puntas), round(puntas - t * 3)), 0.13 * (1 - t * 0.4), k * 1.3 + p.r(0, 0.4), lados == 0)
    return p


def roble(nombre, racimos, puntas, semilla, hoja, tronco, ramas=True, lejos=False):
    p = Planta(nombre, semilla)
    lados = 7 if ramas else 3
    paso = 1 if ramas else 4 if lejos else 2
    p.tubo(
        tronco,
        [(0, 0, -0.05), (0.01, 0, 0.14), (0.03, 0.01, 0.7), (-0.02, 0, 1.35), (0, 0, 1.8)][::paso],
        ([0.2] if lejos else [0.27] if ramas else [0.22]) + [0.16, 0.115, 0.1, 0.06][paso - 1 :: paso],
        lados,
        False,
    )
    if ramas:
        for k in range(5):
            a = k / 5 * TAU + 0.3
            p.cono(tronco, (math.cos(a) * 0.1, math.sin(a) * 0.1, 0.11), (math.cos(a) * 0.36, math.sin(a) * 0.36, -0.03), 0.075, 4)
        for a, z, l in ((0.5, 0.95, 0.5), (2.7, 1.05, 0.5), (4.5, 0.9, 0.45)):
            p.tubo(tronco, [(0, 0, z), (math.cos(a) * l * 0.6, math.sin(a) * l * 0.6, z + 0.28), (math.cos(a) * l, math.sin(a) * l, z + 0.62)], [0.06, 0.045, 0.02], 4, False)
    for x, y, z, r in racimos:
        fuera = Vector((x, y, (z - 1.75) * 1.1 + 0.25))
        p.racimo(hoja, (x, y, z), fuera, r, puntas, hueca=lejos)
    return p


def alamo(nombre, racimos, puntas, semilla, hoja, tronco, lados=6):
    p = Planta(nombre, semilla)
    p.tubo(tronco, [(0, 0, -0.05), (0, 0.01, 0.12), (0.02, 0, 0.8), (0, 0, 1.7)], [0.17, 0.1, 0.08, 0.05], lados, False)
    for x, y, z, r in racimos:
        p.racimo(hoja, (x, y, z), (x * 1.5, y * 1.5, 0.3 + max(0, z - 2.1) * 1.2), r, puntas, 0.95, 0.45)
    return p


def mata_lejos(hoja):
    p = Planta('mata-lejos', 5)
    p.racimo(hoja, (0, 0, 0.1), (0.1, 0.1, 1), 0.25, 4, 0.85, 0.35, hueca=True)
    return p


def mata(hoja):
    p = Planta('mata', 5)
    for x, y, z, r in ((0, 0, 0.13, 0.19), (0.11, 0.1, 0.06, 0.14), (-0.1, -0.1, 0.06, 0.15), (-0.08, 0.12, 0.05, 0.12)):
        p.racimo(hoja, (x, y, z), (x, y, 0.3), r, 6, 0.85, 0.35)
    return p


def piedra(mat, musgo):
    p = Planta('piedra', 11)
    p.peña(mat, musgo, (0, 0, 0.1), (0.2, 0.25, 0.23), 16, 0.4)
    p.peña(mat, musgo, (0.06, -0.3, 0.035), (0.1, 0.11, 0.085), 11, 1.1, tapa=False)
    p.peña(mat, musgo, (-0.05, 0.31, 0.04), (0.095, 0.1, 0.09), 11, 2.0)
    return p


def penasco(mat, musgo):
    """Una piedra grande del paisaje, medio enterrada: de radio 1."""
    p = Planta('penasco', 6)
    p.peña(mat, musgo, (0, 0, 0.12), (0.95, 0.85, 0.66), 18, 0.7)
    p.peña(mat, musgo, (0.95, -0.35, 0.0), (0.42, 0.4, 0.34), 11, 1.6, tapa=False)
    return p


def piedrita(mat):
    p = Planta('piedrita', 3)
    p.peña(mat, None, (0, 0, 0.012), (0.075, 0.06, 0.035), 10)
    p.peña(mat, None, (0.085, 0.05, 0.006), (0.032, 0.036, 0.02), 8, 0.9)
    return p


def flor(petalo, centro, tallo):
    """Tres flores de distinto alto en la misma mata: la corola mira al cielo."""
    p = Planta('flor', 8)
    for x, y, h, r in ((0, 0, 0.34, 0.085), (0.1, 0.06, 0.24, 0.07), (-0.07, 0.09, 0.19, 0.058)):
        cabeza = (x * 1.25, y * 1.25 - 0.02, h)
        p.tubo(tallo, [(x * 0.5, y * 0.5, -0.02), (x, y, h * 0.55), cabeza], [0.01, 0.008, 0.007], 3, False)
        puntos, caras = [cabeza], []
        for i in range(5):
            a = i / 5 * TAU + x * 9
            for da, k, dz in ((-0.42, 0.62, 0.018), (0, 1.0, 0.004), (0.42, 0.62, 0.018)):
                puntos.append((cabeza[0] + math.cos(a + da) * r * k, cabeza[1] + math.sin(a + da) * r * k, h + dz * r / 0.085))
            m = 1 + i * 3
            caras += [(0, m, m + 1), (0, m + 1, m + 2)]
        p.malla(petalo, puntos, caras)
        p.bola(centro, (cabeza[0], cabeza[1], h + 0.006), r * 0.27, (1, 1, 0.7), (0, 0, 0), 5, 3)
    for a, largo in ((0.5, 0.16), (2.6, 0.14), (4.4, 0.15)):
        c, s = math.cos(a), math.sin(a)
        p.malla(
            tallo,
            [(0, 0, 0), (c * largo * 0.55 - s * 0.03, s * largo * 0.55 + c * 0.03, 0.1), (c * largo * 0.55 + s * 0.03, s * largo * 0.55 - c * 0.03, 0.1), (c * largo, s * largo, 0.085)],
            [(0, 2, 1), (1, 2, 3)],
        )
    return p


def hongo(sombrero, laminas, pie):
    p = Planta('hongo', 2)
    p.tubo(pie, [(0, 0, -0.01), (0.004, 0, 0.05), (0, 0, 0.1)], [0.026, 0.016, 0.019], 5, False)
    lados = 7
    puntos = [(0, 0, 0.15)]
    for r, z in ((0.046, 0.137), (0.072, 0.095)):
        puntos += [(math.cos(i / lados * TAU) * r, math.sin(i / lados * TAU) * r, z) for i in range(lados)]
    caras = []
    for i in range(lados):
        j = (i + 1) % lados
        caras += [(0, 1 + i, 1 + j), (1 + i, 1 + lados + i, 1 + lados + j, 1 + j)]
    p.malla(sombrero, puntos, caras)
    borde = [(math.cos(i / lados * TAU) * 0.072, math.sin(i / lados * TAU) * 0.072, 0.095) for i in range(lados)]
    p.malla(laminas, [(0, 0, 0.108), *borde], [(0, 1 + (i + 1) % lados, 1 + i) for i in range(lados)])
    return p


def junco(hoja, espiga, tallo):
    """Una mata de juncos: hojas que se arquean y dos espigas pardas."""
    p = Planta('junco', 21)
    for k in range(8):
        a = k / 8 * TAU + p.r(0, 0.6)
        c, s = math.cos(a), math.sin(a)
        alto, lejos, w = p.r(0.3, 0.5), p.r(0.1, 0.24), p.r(0.02, 0.028)
        pie, medio = 0.035, 0.035 + lejos * 0.38
        p.malla(
            hoja,
            [
                (c * pie - s * w, s * pie + c * w, 0), (c * pie + s * w, s * pie - c * w, 0),
                (c * medio - s * w * 0.8, s * medio + c * w * 0.8, alto * 0.62), (c * medio + s * w * 0.8, s * medio - c * w * 0.8, alto * 0.62),
                (c * (pie + lejos), s * (pie + lejos), alto),
            ],
            [(0, 1, 3, 2), (2, 3, 4)],
        )
    for x, y, h in ((0.02, 0.03, 0.56), (-0.05, -0.02, 0.46)):
        p.tubo(tallo, [(x * 0.4, y * 0.4, 0), (x, y, h)], [0.009, 0.006], 3, False)
        p.tubo(espiga, [(x, y, h - 0.13), (x, y, h - 0.1), (x, y, h - 0.02), (x, y, h + 0.01)], [0.004, 0.019, 0.019, 0.003], 5, False)
    return p


def todas():
    aguja = tinte(hojas('aguja', (0.5, 3.0), 11, 0.35, (1, 1, 0.55)), 1)
    hoja = tinte(hojas('hoja', (1.3, 2.9), 8), 1)
    hoja2 = tinte(hojas('hoja2', (0.8, 3.1), 10), 1)
    verde = tinte(hojas('verde', (0.0, 0.34), 22, 0.12), 1)
    pardo = tinte(corteza('pardo', '#8a5f3c', '#4a2f1e', 1.0), 0)
    roble_ = tinte(corteza('roble', '#80583a', '#43291b', 1.9, (7, 7, 1.3)), 0)
    blanco = tinte(corteza('blanco', '#d8cfbd', '#a79d8c', 1.5, (5, 5, 3), '#4b4038'), 0)
    gris = tinte(roca('gris'), 1)
    gris2 = tinte(roca('gris2', 0.3), 1)
    musgo = tinte(hojas('musgo', (0.0, 0.3), 13, 0.06), 2)
    musgo2 = tinte(hojas('musgo2', (0.0, 0.8), 6, 0.2), 2)
    petalo = tinte(hojas('petalo', (0.0, 0.2), 30, 0.03), 1)
    centro = tinte(pintura('centro', '#f4c542', '#c98a1e', mancha=30, borde=0.2), 0)
    tallo = tinte(pintura('tallo', '#6f9440', '#3f6428', mancha=12, borde=0.2), 0.0)
    sombrero = tinte(hojas('sombrero', (0.06, 0.15), 26, 0.04), 1)
    laminas = tinte(pintura('laminas', '#8f7fb4', '#5c4c80', mancha=40, borde=0.1), 0.6)
    pie = tinte(pintura('pie', '#e6e0f0', '#a79fbe', mancha=30, borde=0.2), 0.22)
    cana = tinte(hojas('cana', (0.0, 0.5), 16, 0.1, (2, 2, 0.4)), 1)
    espiga = tinte(pintura('espiga', '#8a5a34', '#4f3020', mancha=30, borde=0.3), 0)
    return [
        pino('pino', 5, 9, 1, aguja, pardo),
        roble('roble', ROBLE, 6, 2, hoja, roble_),
        alamo('alamo', ALAMO, 6, 4, hoja2, blanco),
        mata(verde),
        piedra(gris, musgo),
        penasco(gris2, musgo2),
        piedrita(gris),
        flor(petalo, centro, tallo),
        hongo(sombrero, laminas, pie),
        junco(cana, espiga, tallo),
        # Los del paisaje, con menos caras: a media distancia y de lejos.
        pino('pino-medio', 3, 5, 7, aguja, pardo, 3),
        roble('roble-medio', [(0.3, 0, 1.75, 0.62), (-0.3, 0.1, 1.85, 0.62), (0, -0.05, 2.25, 0.6)], 5, 2, hoja, roble_, False),
        alamo('alamo-medio', [(0, 0, 1.2, 0.5), (0, 0, 1.68, 0.5), (0, 0, 2.18, 0.42)], 4, 4, hoja2, blanco, 3),
        pino('pino-lejos', 2, 4, 9, aguja, pardo, 0),
        roble('roble-lejos', [(0, 0, 1.55, 0.88), (0, 0, 2.05, 0.74)], 4, 3, hoja, roble_, False, True),
        mata_lejos(verde),
    ]


# Cuanta textura lleva cada una: lo chico se ve de cerca y necesita mas por metro.
DETALLE = {'mata': 2.2, 'piedra': 2.6, 'piedrita': 2.6, 'flor': 2.6, 'hongo': 3.6, 'junco': 2.0, 'penasco': 0.7}


def detalle(nombre):
    return 0.2 if nombre.endswith(('-medio', '-lejos')) else DETALLE.get(nombre, 1)


hornear_todo(todas(), 'plantas', ARGS[0], int(ARGS[1]) if len(ARGS) > 1 else 1024, detalle)
