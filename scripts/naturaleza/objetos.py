# Los objetos de los campamentos barbaros y de la cripta: carpas, escudos, lenos, totems,
# calaveras, barriles, pilares, antorchas y estandartes, en el estilo de los personajes.
# Comparten una textura. Se hace como las plantas:
#
#   node scripts/naturaleza/plantas.mjs objetos
#
# El frente mira a -y, que en el juego es +z. Los del campamento van en metros; los de la
# cripta, en la medida que esperaba la pagina (una pared mide 4), que los achica.
import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from taller import TAU, Nodos, Planta, color, hornear_todo, pintura, roca, tinte  # noqa: E402

ARGS = sys.argv[sys.argv.index('--') + 1 :]


# ---------- los materiales ----------


def pieles(nombre, k=1.0):
    """Cuero en grises: remiendos de otro tono, pinceladas y costuras. El mapa lo tine."""
    n = Nodos(nombre)
    lejos, azar = n.celdas(1.5 * k)
    base = n.rampa(azar, [(0.0, 0.34), (0.5, 0.5), (1.0, 0.62)])
    base = n.mix('OVERLAY', 0.5, base, n.ruido(4 * k, 3, 1.4))
    base = n.mix('OVERLAY', 0.3, base, n.ruido(18 * k, 2, 0.6, n.estira((1, 1, 0.35))))
    luz = n.rampa(n.arriba, [(0.0, (0.55, 0.6, 0.7, 1)), (0.6, (1.12, 1.08, 0.98, 1)), (0.95, (1.3, 1.24, 1.05, 1))])
    base = n.mix('MULTIPLY', 1.0, base, luz)
    base = n.mix('MULTIPLY', 1.0, base, n.altura(0, 2.2, [(0.0, 0.5), (0.3, 0.92), (1.0, 1.15)]))
    base = n.mix('ADD', 0.35, base, n.mix('MULTIPLY', 1.0, n.filo(0.03), [0.4, 0.38, 0.32, 1]))
    base = n.mix('MULTIPLY', 0.9, base, n.hueco(0.4, 0.25))
    return n.fin(base, 1.15)


def tablas(nombre, claro, oscuro, rayas=(10, 10, 1.5), fuerza=1.1):
    """Madera pintada: la veta sigue el eje al que `rayas` le da menos."""
    n = Nodos(nombre)
    veta = n.rampa(n.ruido(1.0, 3, 1.0, n.estira(rayas)), [(0.36, 0), (0.64, 1)])
    base = n.mix('MIX', veta, color(oscuro), color(claro))
    base = n.mix('OVERLAY', 0.3, base, n.ruido(5, 3, 1.2))
    base = n.mix('ADD', 0.55, base, n.mix('MULTIPLY', 1.0, n.filo(0.018), color(claro, 0.8)))
    luz = n.rampa(n.arriba, [(0.0, (0.62, 0.64, 0.74, 1)), (0.9, (1.2, 1.15, 1.02, 1))])
    base = n.mix('MULTIPLY', 1.0, base, luz)
    base = n.mix('MULTIPLY', 0.9, base, n.hueco(0.2, 0.25))
    return n.fin(base, fuerza)


# ---------- las formas ----------


class Objeto(Planta):
    def caja(self, mat, centro, medida, giro=(0, 0, 0), chaflan=0.0):
        """Una caja con las aristas comidas, que es lo que la hace ver tallada."""
        suelta = bmesh.new()
        bmesh.ops.create_cube(suelta, size=1, matrix=Matrix.Diagonal((*medida, 1)))
        if chaflan:
            bmesh.ops.bevel(suelta, geom=suelta.edges[:], offset=chaflan, segments=1, affect='EDGES')
        rot = Matrix.Rotation(giro[2], 4, 'Z') @ Matrix.Rotation(giro[1], 4, 'Y') @ Matrix.Rotation(giro[0], 4, 'X')
        suelta.transform(Matrix.Translation(Vector(centro)) @ rot)
        self.junta(mat, suelta, suave=False)

    def torno(self, mat, centro, perfil, lados=8, eje='Z', giro=0.0, suave=True):
        """Gira un perfil [(radio, alto), ...] alrededor de un eje. Radio 0 cierra la punta."""
        suelta = bmesh.new()
        aros = []
        for r, h in perfil:
            if r <= 0:
                aros.append([suelta.verts.new((0, 0, h))])
            else:
                aros.append([suelta.verts.new((math.cos(giro + i / lados * TAU) * r, math.sin(giro + i / lados * TAU) * r, h)) for i in range(lados)])
        for a, b in zip(aros, aros[1:]):
            for i in range(lados):
                j = (i + 1) % lados
                cara = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]
                suelta.faces.new(list(dict.fromkeys(cara)))
        rot = {'Z': Matrix.Identity(4), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'X': Matrix.Rotation(math.pi / 2, 4, 'Y')}[eje]
        suelta.transform(Matrix.Translation(Vector(centro)) @ rot)
        self.junta(mat, suelta, suave)

    def manto(self, mat, filas, grueso=0.0):
        """Una tela o un cuero: una grilla de puntos, con revés si tiene grosor."""
        alto, ancho = len(filas), len(filas[0])
        puntos = [Vector(p) for fila in filas for p in fila]
        caras = []
        for i in range(alto - 1):
            for j in range(ancho - 1):
                a = i * ancho + j
                caras.append((a, a + 1, a + ancho + 1, a + ancho))
        if grueso:
            n = len(puntos)
            normal = (puntos[1] - puntos[0]).cross(puntos[ancho] - puntos[0]).normalized() * grueso
            puntos += [p - normal for p in puntos]
            borde = [j for j in range(ancho)] + [i * ancho + ancho - 1 for i in range(1, alto)]
            borde += [(alto - 1) * ancho + j for j in range(ancho - 2, -1, -1)] + [i * ancho for i in range(alto - 2, 0, -1)]
            caras += [tuple(n + v for v in cara[::-1]) for cara in caras]
            caras += [(borde[(k + 1) % len(borde)], borde[k], n + borde[k], n + borde[(k + 1) % len(borde)]) for k in range(len(borde))]
        self.malla(mat, puntos, caras)

    def calavera(self, at, r, hueso, negro, cuernos=None):
        x, y, z = at
        self.bola(hueso, (x, y, z), r, (0.86, 1.0, 0.92), u=10, v=7)
        self.caja(hueso, (x, y - r * 0.62, z - r * 0.72), (r * 0.95, r * 0.75, r * 0.55), chaflan=r * 0.16)
        for s in (-1, 1):
            self.bola(negro, (x + s * r * 0.36, y - r * 0.84, z - r * 0.06), r * 0.27, (1, 0.5, 1.1), u=7, v=5)
        self.caja(negro, (x, y - r * 1.02, z - r * 0.4), (r * 0.16, r * 0.1, r * 0.24))
        for k in range(-1, 2):
            self.caja(negro, (x + k * r * 0.26, y - r * 1.0, z - r * 0.86), (r * 0.06, r * 0.08, r * 0.3))
        if cuernos:
            for s in (-1, 1):
                self.tubo(
                    cuernos,
                    [(x + s * r * 0.7, y, z + r * 0.3), (x + s * r * 1.5, y - r * 0.1, z + r * 0.55), (x + s * r * 1.95, y - r * 0.25, z + r * 1.3)],
                    [r * 0.27, r * 0.19, r * 0.03], 6,
                )


# ---------- el campamento ----------


def carpa(nombre, semilla, abierta, m):
    """De pieles cosidas, a dos aguas y combada, sobre palos cruzados. El frente da al claro."""
    p = Objeto(nombre, semilla)
    largo, medio, alto = 1.45, 1.75, 2.25
    for lado in (-1, 1):
        filas = []
        for i in range(5):
            t = i / 4
            fila = []
            for j in range(5):
                k = j / 4 * 2 - 1
                # La cumbrera cuelga entre los palos y el faldon se abre abajo.
                x = lado * (medio * (t ** 0.86) - 0.1 * math.sin(t * math.pi) + 0.02)
                z = alto * (1 - t) - 0.14 * (1 - k * k) * (1 - t * 0.5) + (0.05 if i == 4 else 0) * (1 + (-1) ** j) / 2
                fila.append((x + p.r(-0.025, 0.025) * (i > 0), k * largo * (1 + 0.06 * t), max(z, 0.0)))
            filas.append(fila)
        p.manto(m['piel'], filas if lado > 0 else [f[::-1] for f in filas], 0.035)
    # El fondo y el frente: dos panos; abierta, recogidos a los costados.
    for y, sale in ((largo * 0.97, 1), (-largo * 0.97, -1)):
        corte = 0.62 if abierta and sale < 0 else 0.03
        for lado in (-1, 1):
            arriba = [(lado * 0.02, y, alto - 0.12), (lado * 0.06, y, alto - 0.14)]
            centro = [(lado * (corte * 0.55 + 0.01), y + sale * 0.05, 1.25), (lado * 0.82, y, 1.14)]
            abajo = [(lado * (corte + 0.02), y + sale * 0.12, 0.02), (lado * 1.66, y + sale * 0.02, 0.02)]
            filas = [arriba, centro, abajo]
            p.manto(m['piel2'], filas if lado * sale > 0 else [f[::-1] for f in filas], 0.03)
    if abierta:
        p.malla(m['negro'], [(-0.8, -largo * 0.86, 0.01), (0.8, -largo * 0.86, 0.01), (0, -largo * 0.86, alto - 0.3)], [(0, 1, 2)])
    for y in (-largo - 0.02, largo + 0.02):
        for lado in (-1, 1):
            p.tubo(m['palo'], [(lado * 1.5, y, 0), (-lado * 0.2, y, alto + 0.34)], [0.055, 0.04], 6)
        p.tubo(m['soga'], [(-0.12, y, alto - 0.02), (0.12, y, alto + 0.07)], [0.1, 0.1], 7)
    p.tubo(m['palo'], [(0, -largo - 0.2, alto + 0.02), (0, largo + 0.2, alto + 0.02)], [0.05, 0.05], 6)
    # Las estacas con su soga.
    for lado in (-1, 1):
        for y in (-0.9, 0.9):
            p.tubo(m['soga'], [(lado * 1.62, y, 0.3), (lado * 2.02, y, 0.06)], [0.014, 0.014], 3, False)
            p.tubo(m['palo'], [(lado * 2.06, y, -0.02), (lado * 1.98, y, 0.18)], [0.035, 0.028], 5)
    return p


def escudo(m):
    """Redondo, de tablas pintadas en cuartos: dos toman el color del campamento."""
    p = Objeto('escudo', 3)
    lados = 20
    # Cada cuarto es una cuna cerrada: una cara suelta puede quedar mirando para atras.
    for cuarto in range(4):
        arco = [(cuarto + k / 5) / 4 * TAU for k in range(6)]
        puntos = [(0, -0.075, 0), *((math.cos(a) * 0.33, -0.03, math.sin(a) * 0.33) for a in arco), (0, 0, 0)]
        p.malla(m['pintado'] if cuarto % 2 else m['tabla'], puntos, [(0, k, k + 1) for k in range(1, 6)] + [(7, k + 1, k) for k in range(1, 6)] + [(0, 7, 1), (0, 6, 7)])
    p.torno(m['hierro'], (0, 0, 0), [(0.31, 0.055), (0.365, 0.05), (0.375, 0.0), (0.33, -0.015), (0, -0.015)], lados, 'Y')
    p.torno(m['hierro'], (0, 0, 0), [(0.12, 0.06), (0.1, 0.1), (0.055, 0.14), (0, 0.15)], 10, 'Y')
    for k in range(4):
        a = (k + 0.5) / 4 * TAU
        p.bola(m['hierro'], (math.cos(a) * 0.235, -0.055, math.sin(a) * 0.235), 0.022, u=6, v=4)
    return p


def lenos(m):
    p = Objeto('lenos', 8)
    for fila, (n, z) in enumerate(((4, 0.15), (3, 0.4), (2, 0.65))):
        for i in range(n):
            x = (i - (n - 1) / 2) * 0.3 + p.r(-0.02, 0.02)
            r, l = p.r(0.13, 0.155), p.r(0.62, 0.72)
            p.tubo(m['corteza'], [(x, -l, z), (x + p.r(-0.02, 0.02), l, z)], [r, r * p.r(0.9, 1)], 7, False)
            for s in (-1, 1):
                p.torno(m['corte'], (x, 0, z), [(r * 0.97, s * l), (0, s * (l + 0.015))], 7, 'Y')
    return p


def olla(m):
    """El caldero en su tripode."""
    p = Objeto('olla', 9)
    for k in range(3):
        a = k / 3 * TAU + 0.5
        p.tubo(m['palo'], [(math.cos(a) * 0.72, math.sin(a) * 0.62, 0), (math.cos(a) * -0.06, math.sin(a) * -0.06, 1.78)], [0.045, 0.032], 6)
    p.tubo(m['soga'], [(0, 0, 1.55), (0, 0, 1.72)], [0.075, 0.075], 7)
    p.tubo(m['hierro'], [(0, 0, 1.6), (0, 0, 1.02)], [0.016, 0.016], 4, False)
    p.torno(m['hierro'], (0, 0, 0.72), [(0, -0.3), (0.2, -0.27), (0.34, -0.1), (0.34, 0.06), (0.28, 0.17), (0.33, 0.22), (0.27, 0.22), (0.25, 0.13)], 12)
    p.torno(m['guiso'], (0, 0, 0.72), [(0.27, 0.15), (0, 0.17)], 12)
    p.tubo(m['hierro'], [(-0.3, 0, 0.88), (-0.2, 0, 1.03), (0, 0, 1.08), (0.2, 0, 1.03), (0.3, 0, 0.88)], [0.018] * 5, 4, False)
    return p


def totem(m):
    """Un tronco tallado con una cara, plumas y una calavera con cuernos."""
    p = Objeto('totem', 10)
    p.torno(m['tronco'], (0, 0, 0), [(0.24, 0), (0.2, 0.25), (0.19, 1.0), (0.22, 1.1), (0.22, 1.72), (0.17, 1.82), (0.16, 2.25), (0.19, 2.32), (0, 2.36)], 8)
    for s in (-1, 1):
        p.caja(m['pintado'], (s * 0.09, -0.2, 1.55), (0.11, 0.06, 0.05), (0, s * 0.35, 0), 0.012)
        p.bola(m['negro'], (s * 0.085, -0.205, 1.47), 0.036, (1.2, 0.6, 0.9), u=7, v=5)
        p.caja(m['tronco'], (s * 0.62, 0, 2.06), (0.76, 0.1, 0.11), (0, -s * 0.16, 0), 0.02)
        for k in range(3):
            x = s * (0.5 + k * 0.2)
            z = 2.05 + k * 0.03
            p.tubo(m['soga'], [(x, -0.03, z), (x, -0.05, z - 0.2)], [0.012, 0.012], 3, False)
            # Un rombo con lomo de los dos lados: dos caras iguales en el mismo lugar no se puede.
            borde = [(x - 0.05, -0.05, z - 0.27), (x, -0.05, z - 0.2), (x + 0.05, -0.05, z - 0.27), (x, -0.05, z - 0.56)]
            p.malla(
                m['pluma'],
                borde + [(x, -0.068, z - 0.3), (x, -0.032, z - 0.3)],
                [(i, (i + 1) % 4, 4) for i in range(4)] + [((i + 1) % 4, i, 5) for i in range(4)],
            )
    p.caja(m['tronco'], (0, -0.23, 1.42), (0.07, 0.1, 0.2), chaflan=0.02)
    p.caja(m['negro'], (0, -0.205, 1.24), (0.24, 0.05, 0.07), chaflan=0.015)
    for k in range(-2, 3):
        p.caja(m['hueso'], (k * 0.046, -0.225, 1.255 if k % 2 else 1.225), (0.028, 0.03, 0.035))
    p.torno(m['pintado'], (0, 0, 0.78), [(0.205, -0.05), (0.215, 0), (0.205, 0.05)], 8)
    p.calavera((0, -0.02, 2.56), 0.21, m['hueso'], m['negro'], m['cuerno'])
    return p


def craneo(nombre, m, cuernos):
    p = Objeto(nombre, 12)
    p.calavera((0, 0, 0), 0.17, m['hueso'], m['negro'], m['cuerno'] if cuernos else None)
    return p


def vasija(m):
    p = Objeto('vasija', 14)
    p.torno(m['barro'], (0, 0, 0), [(0.0, 0.0), (0.18, 0), (0.33, 0.2), (0.34, 0.34), (0.2, 0.52), (0.18, 0.58), (0.24, 0.63), (0.18, 0.63), (0.15, 0.55)], 11)
    p.torno(m['pintado'], (0, 0, 0), [(0.338, 0.24), (0.352, 0.28), (0.345, 0.33)], 11)
    p.torno(m['negro'], (0, 0, 0), [(0.16, 0.56), (0, 0.56)], 11)
    return p


def saco(m):
    p = Objeto('saco', 15)
    p.torno(m['arpillera'], (0, 0, 0), [(0, 0), (0.25, 0), (0.31, 0.14), (0.28, 0.36), (0.13, 0.52), (0.1, 0.56), (0.18, 0.66), (0.0, 0.62)], 9)
    p.torno(m['soga'], (0, 0, 0.545), [(0.1, -0.03), (0.13, 0), (0.1, 0.03)], 9)
    return p


def cofre(nombre, m, abierto):
    """De tablas con flejes; abierto deja ver el oro."""
    p = Objeto(nombre, 16)
    k = 1.0
    p.caja(m['tabla2'], (0, 0, 0.3 * k), (1.5, 0.95, 0.6), chaflan=0.04)
    giro = -1.15 if abierto else 0
    eje = Vector((0, 0.46, 0.6))
    desde = len(p.bm.verts)
    p.torno(m['tabla2'], (0, 0, 0.6), [(0.46, -0.74), (0.475, 0), (0.46, 0.74)], 12, 'X')
    for x in (-0.72, 0.72):
        p.torno(m['tabla2'], (x, 0, 0.6), [(0.46, -0.02 if x < 0 else 0.02), (0, -0.03 if x < 0 else 0.03)], 12, 'X')
    for x in (-0.5, 0.5):
        p.torno(m['dorado'], (x, 0, 0.6), [(0.47, -0.07), (0.505, -0.06), (0.505, 0.06), (0.47, 0.07)], 12, 'X')
    p.bm.verts.ensure_lookup_table()
    gira = Matrix.Translation(eje) @ Matrix.Rotation(giro, 4, 'X') @ Matrix.Translation(-eje)
    for v in p.bm.verts[desde:]:
        v.co = gira @ v.co
    for x in (-0.5, 0.5):
        p.caja(m['dorado'], (x, 0, 0.3), (0.14, 1.0, 0.63), chaflan=0.02)
    p.caja(m['dorado'], (0, -0.49, 0.5), (0.24, 0.07, 0.26), chaflan=0.03)
    p.caja(m['negro'], (0, -0.53, 0.49), (0.05, 0.03, 0.1))
    if abierto:
        p.bola(m['oro'], (0, -0.02, 0.58), 0.4, (1.62, 0.98, 0.5), u=12, v=7)
        for i in range(16):
            a, r = i * 2.4, 0.13 * math.sqrt(i)
            p.torno(m['oro'], (math.cos(a) * r * 1.3, math.sin(a) * r * 0.66 - 0.03, 0.8 - r * 0.28), [(0, -0.015), (0.075, -0.015), (0.075, 0.015), (0, 0.015)], 7, 'XYZ'[i % 3])
    return p


# ---------- la cripta ----------


def un_barril(p, m, at, eje, r=0.46, l=0.5):
    p.torno(m['tabla'], at, [(r * 0.84, -l), (r * 0.97, -l * 0.5), (r, 0), (r * 0.97, l * 0.5), (r * 0.84, l)], 12, eje)
    for h in (-0.72, 0.72, -0.28, 0.28):
        k = 1.0 - 0.17 * h * h
        p.torno(m['hierro'], at, [(r * k * 0.98, l * h - 0.045), (r * k * 1.04, l * h - 0.04), (r * k * 1.04, l * h + 0.04), (r * k * 0.98, l * h + 0.045)], 12, eje)
    for s in (-1, 1):
        p.torno(m['corte'], at, [(r * 0.84, s * l), (r * 0.74, s * l), (r * 0.74, s * (l - 0.05)), (0, s * (l - 0.05))], 12, eje)


def barriles(m):
    p = Objeto('barriles', 20)
    for x, z in ((-0.47, 0.46), (0.47, 0.46), (0.0, 1.26)):
        un_barril(p, m, (x, 0, z), 'Y')
    return p


def cajones(m):
    p = Objeto('cajones', 21)
    for at, lado, giro in (((-0.5, 0.35, 0.5), 1.0, 0.12), ((0.52, -0.3, 0.45), 0.9, -0.2), ((-0.05, 0.1, 1.42), 0.86, 0.5)):
        base = Matrix.Translation(Vector(at)) @ Matrix.Rotation(giro, 4, 'Z')
        medio = lado / 2

        def pone(mat, c, t, ch=0.02):
            p.caja(mat, base @ Vector(c), t, (0, 0, giro), ch)

        pone(m['tabla'], (0, 0, 0), (lado * 0.94, lado * 0.94, lado * 0.94), 0)
        g = lado * 0.13
        for a in (-1, 1):
            for b in (-1, 1):
                pone(m['tabla2'], (a * (medio - g / 2), b * (medio - g / 2), 0), (g, g, lado))
                pone(m['tabla2'], (a * (medio - g / 2), 0, b * (medio - g / 2)), (g, lado, g))
                pone(m['tabla2'], (0, a * (medio - g / 2), b * (medio - g / 2)), (lado, g, g))
    return p


def pilar(nombre, m, tallado):
    """Bloques ochavados, con base y capitel; el tallado lleva calavera y un aro dorado."""
    p = Objeto(nombre, 22 + tallado)
    p.caja(m['piedra'], (0, 0, 0.16), (1.5, 1.5, 0.32), chaflan=0.07)
    p.torno(m['piedra'], (0, 0, 0), [(0.72, 0.32), (0.74, 0.44), (0.58, 0.62)], 8, giro=TAU / 16, suave=False)
    z = 0.6
    for k, alto in enumerate((0.82, 0.7, 0.86)):
        r = 0.55 + (0.02 if k % 2 else 0)
        p.torno(m['piedra'], (p.r(-0.02, 0.02), p.r(-0.02, 0.02), z), [(r - 0.06, 0), (r, 0.06), (r, alto - 0.06), (r - 0.06, alto)], 8, giro=TAU / 16 + p.r(-0.04, 0.04), suave=False)
        z += alto
    p.torno(m['piedra'], (0, 0, z), [(0.52, 0), (0.6, 0.16), (0.74, 0.4)], 8, giro=TAU / 16, suave=False)
    p.caja(m['piedra'], (0, 0, z + 0.58), (1.5, 1.5, 0.4), chaflan=0.07)
    p.caja(m['piedra'], (0, 0, 3.86), (1.3, 1.3, 0.3), chaflan=0.04)
    if tallado:
        p.torno(m['dorado'], (0, 0, 2.06), [(0.56, -0.06), (0.62, -0.03), (0.62, 0.03), (0.56, 0.06)], 8, giro=TAU / 16)
        for y in (-1, 1):
            p.caja(m['piedra'], (0, y * 0.52, 2.5), (0.56, 0.16, 0.62), chaflan=0.05)
        p.calavera((0, -0.62, 2.52), 0.2, m['hueso'], m['negro'])
        for x in (-0.9, 0.9):
            p.caja(m['piedra'], (x, 0, 0.5), (0.42, 0.7, 1.0), chaflan=0.06)
            p.caja(m['piedra'], (x, 0, 1.06), (0.5, 0.8, 0.14), chaflan=0.03)
    return p


def antorcha(m):
    """En su soporte de pared, que queda atras (+y)."""
    p = Objeto('antorcha', 25)
    p.caja(m['hierro'], (0, -0.04, -0.06), (0.2, 0.08, 0.56), chaflan=0.025)
    p.tubo(m['hierro'], [(0, -0.06, -0.2), (0, -0.28, -0.22), (0, -0.38, -0.06)], [0.035, 0.035, 0.03], 5)
    p.torno(m['hierro'], (0, -0.38, 0.0), [(0.07, -0.05), (0.115, 0), (0.115, 0.05), (0.08, 0.05)], 8)
    p.tubo(m['palo'], [(0, -0.36, -0.34), (0, -0.4, 0.4)], [0.045, 0.06], 7)
    p.torno(m['trapo'], (0, -0.4, 0.44), [(0.06, -0.14), (0.12, -0.08), (0.14, 0.04), (0.1, 0.14), (0, 0.18)], 8)
    for h in (-0.05, 0.05):
        p.torno(m['hierro'], (0, -0.4, 0.44 + h), [(0.125, -0.014), (0.15, 0), (0.125, 0.014)], 8)
    return p


def velas(m):
    p = Objeto('velas', 26)
    for x, y, h, r in ((0, 0, 0.7, 0.11), (0.2, 0.06, 0.46, 0.1), (0.05, -0.17, 0.3, 0.09)):
        p.torno(m['cera'], (x, y, 0), [(r * 1.5, 0), (r * 1.15, 0.05), (r, 0.12), (r, h * 0.9), (r * 0.8, h), (0, h - 0.03)], 8)
        p.tubo(m['negro'], [(x, y, h - 0.04), (x + 0.01, y, h + 0.07)], [0.012, 0.01], 3)
        p.bola(m['llama'], (x + 0.01, y, h + 0.13), 0.045, (0.8, 0.8, 1.9), u=6, v=5)
    return p


def escombro(m):
    """Piedras caidas de la pared, en abanico."""
    p = Objeto('escombro', 27)
    for x, y, r in ((0, 0.5, 1.0), (-1.3, 0.2, 0.72), (1.2, 0.3, 0.8), (-0.5, -0.6, 0.55), (0.7, -0.8, 0.42), (-2.2, -0.2, 0.42), (2.2, -0.3, 0.46), (0.1, -1.4, 0.3)):
        p.peña(m['roca'], None, (x, y, r * 0.55), (r, r * 0.8, r * 0.72), 11, p.r(0, 6))
    for x, y, a in ((-0.9, -1.1, 0.5), (1.4, -0.6, -0.7)):
        p.caja(m['piedra'], (x, y, 0.22), (0.8, 0.46, 0.42), (0.1, 0.12, a), 0.06)
    return p


def estandarte(nombre, m, ancho, puntas, semilla):
    """Un pano viejo colgado de su barra, roto abajo, con la corona de la cripta."""
    p = Objeto(nombre, semilla)
    y, alto, bajo = -0.5, 3.55, 0.75
    filas = []
    columnas = puntas * 2
    for i in range(7):
        t = i / 6
        fila = []
        for j in range(columnas + 1):
            k = j / columnas * 2 - 1
            z = alto + (bajo - alto) * t
            if i == 6:
                z += (0.42 if j % 2 == 0 else -0.05) * p.r(0.75, 1.15)
            onda = math.sin(k * 4.2 + t * 2.6) * 0.075 * (0.25 + t)
            fila.append((k * ancho * (1 - 0.05 * math.sin(t * math.pi)), y - 0.04 - onda, z))
        filas.append(fila)
    p.manto(m['pano'], filas, 0.03)
    # La franja y la corona, apenas por delante del pano.
    def delante(k, t, d=0.06):
        onda = math.sin(k * 4.2 + t * 2.6) * 0.075 * (0.25 + t)
        return (k * ancho * (1 - 0.05 * math.sin(t * math.pi)), y - 0.04 - onda - d, alto + (bajo - alto) * t)

    for t0, t1 in ((0.07, 0.11), (0.74, 0.78)):
        p.manto(m['bordado'], [[delante(-0.94 + 1.88 * j / 8, t) for j in range(9)] for t in (t0, t1)])
    # Una corona de tres puntas: trazos de (x, alto) en metros, desde el centro del pano.
    corona = [(-0.3, 0.3), (-0.34, -0.26), (-0.14, 0.04), (0, -0.36), (0.14, 0.04), (0.34, -0.26), (0.3, 0.3), (-0.3, 0.3)]
    trazos = list(zip(corona, corona[1:])) + [((-0.3, 0.46), (0.3, 0.46))]
    for (x0, h0), (x1, h1) in trazos:
        k0, k1 = x0 / ancho, x1 / ancho
        t0, t1 = 0.42 + h0 / (alto - bajo), 0.42 + h1 / (alto - bajo)
        d = Vector(((k1 - k0) * ancho, (t1 - t0) * (alto - bajo)))
        lado = Vector((-d.y, d.x)).normalized() * 0.055
        a, b = lado.x / ancho, lado.y / (alto - bajo)
        p.manto(m['bordado'], [[delante(k0 + (k1 - k0) * s / 3 + a * e, t0 + (t1 - t0) * s / 3 + b * e) for s in range(4)] for e in (-1, 1)])
    p.tubo(m['palo'], [(-ancho - 0.16, y - 0.03, alto + 0.03), (ancho + 0.16, y - 0.03, alto + 0.03)], [0.06, 0.06], 7)
    for s in (-1, 1):
        p.bola(m['dorado'], (s * (ancho + 0.2), y - 0.03, alto + 0.03), 0.095, u=8, v=6)
        p.tubo(m['hierro'], [(s * ancho * 0.7, y + 0.16, alto + 0.12), (s * ancho * 0.7, y - 0.03, alto + 0.1)], [0.035, 0.035], 5)
    return p


def todos():
    liso = dict(borde=0.35)
    m = {
        'piel': tinte(pieles('piel'), 1),
        'piel2': tinte(pieles('piel2', 1.5), 1),
        'pintado': tinte(tablas('pintado', '#b8b2a8', '#7c766e', (16, 16, 3), 0.95), 1),
        'pluma': tinte(pintura('pluma', '#b9b4aa', '#6e6a64', mancha=30, **liso), 1),
        'palo': pintura('palo', '#8a5f3c', '#4a2f1e', mancha=9, **liso),
        'tronco': tablas('tronco', '#8d6440', '#4f3422', (11, 11, 1.6)),
        'corteza': tablas('corteza', '#7d583a', '#43291b', (12, 1.6, 12)),
        'corte': pintura('corte', '#d2a468', '#9a6a3c', mancha=14, **liso),
        'tabla': tablas('tabla', '#9a6f45', '#5d3d24', (14, 3, 14)),
        'tabla2': tablas('tabla2', '#7b4f2e', '#452a19', (3, 14, 14)),
        'soga': pintura('soga', '#c9a873', '#7e6139', mancha=40, **liso),
        'hierro': pintura('hierro', '#6d727c', '#33363f', mancha=12, borde=0.6),
        'dorado': pintura('dorado', '#e5b548', '#8f5f1c', mancha=14, borde=0.6),
        'oro': pintura('oro', '#ffd452', '#b9781b', mancha=22, borde=0.6),
        'hueso': pintura('hueso', '#f0e6cc', '#ab9a78', mancha=11, **liso),
        'cuerno': pintura('cuerno', '#d9c49a', '#5d4630', mancha=9, **liso),
        'negro': pintura('negro', '#2b211f', '#130d0e', mancha=9, borde=0.1),
        'barro': pintura('barro', '#b9744a', '#6e3d26', mancha=9, **liso),
        'guiso': pintura('guiso', '#8c6a2a', '#4f3a18', mancha=16, **liso),
        'arpillera': pintura('arpillera', '#c7ab78', '#806640', mancha=26, **liso),
        'piedra': tinte(roca('piedra', 0.55), 1),
        'roca': tinte(roca('roca', 0.45), 1),
        'trapo': pintura('trapo', '#5b4130', '#251814', mancha=20, **liso),
        'cera': pintura('cera', '#f2e3bd', '#b59a68', mancha=12, **liso),
        'llama': pintura('llama', '#fff1a8', '#ff9a2a', mancha=8, borde=0.1),
        'pano': pintura('pano', '#a5302a', '#541519', mancha=5, borde=0.3),
        'bordado': pintura('bordado', '#e8bd57', '#a3702a', mancha=18, borde=0.2),
    }
    for uno in m.values():
        if uno.name not in ('piel', 'piel2', 'pintado', 'pluma', 'piedra', 'roca'):
            tinte(uno, 0)
    return [
        carpa('carpa', 1, False, m),
        carpa('carpa-abierta', 2, True, m),
        escudo(m),
        lenos(m),
        olla(m),
        totem(m),
        craneo('calavera', m, False),
        craneo('calavera-cuernos', m, True),
        vasija(m),
        saco(m),
        cofre('cofre', m, False),
        cofre('cofre-oro', m, True),
        barriles(m),
        cajones(m),
        pilar('pilar', m, False),
        pilar('pilar-tallado', m, True),
        antorcha(m),
        velas(m),
        escombro(m),
        estandarte('estandarte', m, 0.52, 3, 30),
        estandarte('estandarte-ancho', m, 0.78, 4, 31),
        estandarte('estandarte-grande', m, 1.7, 7, 32),
    ]


# Lo chico se ve de cerca y necesita mas textura por metro; lo de la cripta, que la pagina
# achica, menos.
DETALLE = {
    'escudo': 2.2, 'calavera': 2.6, 'calavera-cuernos': 2.2, 'vasija': 1.3, 'saco': 1.3, 'totem': 1.3, 'velas': 1.2,
    'antorcha': 1.2, 'escombro': 0.42, 'pilar': 0.7, 'pilar-tallado': 0.7, 'barriles': 0.75, 'cajones': 0.6,
    'estandarte': 0.7, 'estandarte-ancho': 0.7, 'estandarte-grande': 0.5, 'cofre': 0.9, 'cofre-oro': 0.9,
}

hornear_todo(todos(), 'objetos', ARGS[0], int(ARGS[1]) if len(ARGS) > 1 else 1024, lambda nombre: DETALLE.get(nombre, 1))
