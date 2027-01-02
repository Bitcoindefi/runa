# El mosquito y el slime, que no son gente: se modelan y se pintan aca, con Blender, en el
# estilo de los demas enemigos y con los colores de su retrato (assets/retratos). Deja el
# modelo en partes y sin movimiento; los clips se los pone bichos.mjs.
#
#   blender -b --factory-startup -P scripts/personajes/bichos.py -- <carpeta> [mosquito|slime]
#
# Frente hacia -Y, que en el GLB es +z; 1 de alto y parado en el piso.
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
LADO = 1024


def color(text, k=1.0):
    rgb = [int(text[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4) * k for c in rgb] + [1]


# ---------- la pintura ----------


def pintura(nombre, claro, oscuro, luz=None, mancha=5.0, borde=0.45, panza=None):
    """Un material que se hornea: dos tonos en pinceladas, sombra en los huecos, filo claro
    en los bordes y mas oscuro hacia abajo. `luz`: lo que da luz propia."""
    mat = bpy.data.materials.new(nombre)
    mat.use_nodes = True
    mat['luz'] = color(luz) if luz else [0, 0, 0, 1]
    tree = mat.node_tree
    n, link = tree.nodes, tree.links.new
    n.clear()
    out = n.new('ShaderNodeOutputMaterial')
    emit = n.new('ShaderNodeEmission')
    emit.name = 'emit'
    link(emit.outputs[0], out.inputs[0])

    def node(kind, **values):
        one = n.new(kind)
        for key, value in values.items():
            setattr(one, key, value)
        return one

    def mix(mode, fac, a, b):
        one = node('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        for socket, value in ((one.inputs[0], fac), (one.inputs[6], a), (one.inputs[7], b)):
            if isinstance(value, (int, float)):
                socket.default_value = value
            elif isinstance(value, list):
                socket.default_value = value
            else:
                link(value, socket)
        return one.outputs[2]

    def ramp(value, stops):
        one = node('ShaderNodeValToRGB')
        one.color_ramp.interpolation = 'EASE'
        for k, (at, v) in enumerate(stops):
            e = one.color_ramp.elements[k] if k < 2 else one.color_ramp.elements.new(at)
            e.position = at
            e.color = (v, v, v, 1)
        link(value, one.inputs[0])
        return one.outputs[0]

    coord = node('ShaderNodeTexCoord')
    # Pinceladas: un ruido estirado y en escalones.
    noise = node('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = mancha
    noise.inputs['Detail'].default_value = 3
    noise.inputs['Distortion'].default_value = 1.2
    link(coord.outputs['Object'], noise.inputs['Vector'])
    base = mix('MIX', ramp(noise.outputs[0], [(0.4, 0), (0.6, 1)]), color(oscuro), color(claro))
    if panza:
        geo = node('ShaderNodeNewGeometry')
        part = node('ShaderNodeSeparateXYZ')
        link(geo.outputs['Normal'], part.inputs[0])
        base = mix('MIX', ramp(part.outputs[2], [(-0.0, 1), (0.35, 0)]), base, color(panza))
    fine = node('ShaderNodeTexNoise')
    fine.inputs['Scale'].default_value = mancha * 5
    link(coord.outputs['Object'], fine.inputs['Vector'])
    base = mix('OVERLAY', 0.35, base, fine.outputs[0])
    ao = node('ShaderNodeAmbientOcclusion', samples=12)
    ao.inputs['Distance'].default_value = 0.22
    base = mix('MULTIPLY', 0.85, base, ramp(ao.outputs['AO'], [(0.15, 0.16), (0.85, 1)]))
    # El filo: donde la normal redondeada se aparta de la de la cara.
    bevel = node('ShaderNodeBevel', samples=8)
    bevel.inputs[0].default_value = 0.02
    geo = node('ShaderNodeNewGeometry')
    dot = node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
    link(bevel.outputs[0], dot.inputs[0])
    link(geo.outputs['Normal'], dot.inputs[1])
    edge = ramp(dot.outputs['Value'], [(0.72, 1), (0.97, 0)])
    base = mix('ADD', borde, base, mix('MULTIPLY', 1.0, edge, color(claro, 0.7)))
    # Mas claro arriba: la luz pintada.
    part = node('ShaderNodeSeparateXYZ')
    link(geo.outputs['Normal'], part.inputs[0])
    base = mix('MULTIPLY', 1.0, base, ramp(part.outputs[2], [(-0.0, 0.62), (0.9, 1.0)]))
    link(base, emit.inputs[0])
    emit.inputs[1].default_value = 1.15
    return mat


# ---------- las formas ----------


class Pieza:
    """Junta formas en una malla, cada cara con su material."""

    def __init__(self, nombre, pivote=(0, 0, 0)):
        self.nombre, self.pivote = nombre, Vector(pivote)
        self.bm, self.mats = bmesh.new(), []

    def _mat(self, mat, desde):
        if mat not in self.mats:
            self.mats.append(mat)
        k = self.mats.index(mat)
        self.bm.faces.ensure_lookup_table()
        for face in self.bm.faces[desde:]:
            face.material_index = k
            face.smooth = True

    def bola(self, mat, at, r, escala=(1, 1, 1), giro=(0, 0, 0), u=14, v=9):
        desde = len(self.bm.faces)
        rot = Matrix.Rotation(giro[2], 4, 'Z') @ Matrix.Rotation(giro[1], 4, 'Y')
        rot = rot @ Matrix.Rotation(giro[0], 4, 'X')
        m = Matrix.Translation(Vector(at)) @ rot @ Matrix.Diagonal((*(Vector(escala) * r), 1))
        bmesh.ops.create_uvsphere(self.bm, u_segments=u, v_segments=v, radius=1, matrix=m)
        self._mat(mat, desde)

    def tubo(self, mat, puntos, radios, lados=6, punta=True):
        """Un tubo por esos puntos, con un radio en cada uno."""
        desde = len(self.bm.faces)
        puntos = [Vector(p) for p in puntos]
        rings = []
        side = None
        for k, p in enumerate(puntos):
            way = (puntos[min(k + 1, len(puntos) - 1)] - puntos[max(k - 1, 0)]).normalized()
            if side is None:
                side = way.orthogonal().normalized()
            side = (side - way * side.dot(way)).normalized()
            up = way.cross(side)
            rings.append(
                [
                    self.bm.verts.new(
                        p
                        + (side * math.cos(a) + up * math.sin(a)) * radios[k]
                    )
                    for a in (i / lados * math.tau for i in range(lados))
                ]
            )
        for a, b in zip(rings, rings[1:]):
            for i in range(lados):
                j = (i + 1) % lados
                self.bm.faces.new((a[i], a[j], b[j], b[i]))
        if punta:
            self.bm.faces.new(rings[0][::-1])
            self.bm.faces.new(rings[-1])
        self._mat(mat, desde)

    def cono(self, mat, desde, hasta, r, lados=5):
        self.tubo(mat, [desde, hasta], [r, r * 0.08], lados)

    def malla(self, mat, puntos, caras):
        desde = len(self.bm.faces)
        vs = [self.bm.verts.new(p) for p in puntos]
        for cara in caras:
            self.bm.faces.new([vs[i] for i in cara])
        self._mat(mat, desde)

    def objeto(self):
        for v in self.bm.verts:
            v.co -= self.pivote
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(self.nombre)
        self.bm.to_mesh(mesh)
        self.bm.free()
        for mat in self.mats:
            mesh.materials.append(mat)
        one = bpy.data.objects.new(self.nombre, mesh)
        one.location = self.pivote
        bpy.context.collection.objects.link(one)
        return one


def espejo(puntos, s):
    return [(x * s, y, z) for x, y, z in puntos]


# ---------- hornear ----------


def elegir(objetos):
    bpy.ops.object.select_all(action='DESELECT')
    for one in objetos:
        one.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]


def hornear(objetos, nombre, rugoso, brillo=True):
    """Una sola textura para todas las piezas, y otra con lo que da luz."""
    elegir(objetos)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.006)
    bpy.ops.object.mode_set(mode='OBJECT')
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    mats = {m for one in objetos for m in one.data.materials}
    fotos = []
    for paso in ['color', 'luces'] if brillo else ['color']:
        lado = LADO if paso == 'color' else 512
        # La luz no se corre a las islas de al lado.
        scene.render.bake.margin = 8 if paso == 'color' else 1
        image = bpy.data.images.new(f'{nombre}-{paso}', lado, lado)
        for mat in mats:
            tree = mat.node_tree
            tex = tree.nodes.new('ShaderNodeTexImage')
            tex.image = image
            tree.nodes.active = tex
            if paso == 'luces':
                emit = tree.nodes['emit']
                for link in list(emit.inputs[0].links):
                    tree.links.remove(link)
                emit.inputs[0].default_value = list(mat['luz'])
                emit.inputs[1].default_value = 1
        for k, one in enumerate(objetos):
            elegir([one])
            bpy.ops.object.bake(type='EMIT', use_clear=k == 0)
        fotos.append(image)
    final = bpy.data.materials.new(nombre)
    final.use_nodes = True
    tree = final.node_tree
    bsdf = tree.nodes['Principled BSDF']
    bsdf.inputs['Roughness'].default_value = rugoso
    bsdf.inputs['Metallic'].default_value = 0
    for image, name in zip(fotos, ['Base Color', 'Emission Color']):
        tex = tree.nodes.new('ShaderNodeTexImage')
        tex.image = image
        tree.links.new(tex.outputs[0], bsdf.inputs[name])
    bsdf.inputs['Emission Strength'].default_value = 1.0 if brillo else 0
    for one in objetos:
        one.data.materials.clear()
        one.data.materials.append(final)
    return final


def guardar(nombre):
    out = os.path.join(ARGS[0], f'runa-e-{nombre}.glb')
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format='GLB',
        use_selection=True,
        export_image_format='AUTO',
        export_animations=False,
        export_yup=True,
    )
    print(f'{out}: {os.path.getsize(out) // 1024} KB, {tris} triangulos')


# ---------- el mosquito ----------


def mosquito():
    caparazon = pintura('caparazon', '#8a8350', '#4d4a2a', panza='#3a2f22')
    oscuro = pintura('oscuro', '#4f4230', '#241c14', mancha=8)
    musgo = pintura('musgo', '#77803c', '#48502a', mancha=9)
    sangre = pintura('sangre', '#a8322a', '#5c1a18', mancha=6, panza='#c8402c')
    ojo = pintura('ojo', '#e02a1c', '#8c1410', luz='#ff3418', borde=0.2)
    pelo = pintura('pelo', '#a08a5c', '#5a4a30', mancha=10)
    nervio = pintura('nervio', '#5c5440', '#2c2618', mancha=10, borde=0.2)

    torso = Pieza('cuerpo', (0, 0, 0.62))
    torso.bola(caparazon, (0, 0.02, 0.66), 0.19, (1, 1.2, 0.95), (0.25, 0, 0), 16, 10)
    torso.bola(musgo, (0, 0.05, 0.77), 0.12, (1.05, 1.5, 0.75), (0.3, 0, 0), 12, 7)
    for s in (1, -1):
        torso.bola(caparazon, (s * 0.13, -0.03, 0.68), 0.1, (0.8, 1.25, 1), (0, 0, 0), 10, 7)
        for y, z in ((-0.06, 0.83), (0.05, 0.86), (0.16, 0.82)):
            torso.cono(oscuro, (s * 0.06, y, z - 0.03), (s * 0.11, y + 0.05, z + 0.07), 0.018)
    # El cuello de pelo.
    for ring, (y, r, largo) in enumerate(((-0.15, 0.13, 0.13), (-0.11, 0.16, 0.12))):
        for i in range(13):
            a = (i + ring * 0.5) / 13 * math.tau
            way = Vector((math.sin(a), 0, math.cos(a)))
            root = Vector((0, y, 0.655)) + way * r * 0.8
            tip = root + way * largo * 0.55 + Vector((0, largo * 0.95, -0.02))
            torso.cono(pelo, root, tip, 0.032, 4)

    cabeza = Pieza('cabeza', (0, -0.16, 0.64))
    cabeza.bola(caparazon, (0, -0.25, 0.66), 0.125, (1, 1.05, 1.08), (0, 0, 0), 14, 9)
    cabeza.bola(musgo, (0, -0.235, 0.745), 0.075, (0.9, 1.2, 0.6), (0, 0, 0), 10, 6)
    cabeza.bola(oscuro, (0, -0.33, 0.6), 0.07, (0.9, 1, 0.9), (0, 0, 0), 10, 7)
    for s in (1, -1):
        cabeza.bola(oscuro, (s * 0.085, -0.3, 0.675), 0.074, (1, 0.9, 1.05), (0, 0, 0), 12, 8)
        cabeza.bola(ojo, (s * 0.097, -0.322, 0.678), 0.066, (1, 0.9, 1.05), (0, 0, 0), 12, 8)
        # El ceno.
        cabeza.tubo(
            caparazon,
            [(s * 0.025, -0.375, 0.69), (s * 0.085, -0.375, 0.745), (s * 0.155, -0.3, 0.755)],
            [0.02, 0.03, 0.012],
            5,
        )
        for k in range(3):
            cabeza.cono(
                oscuro,
                (s * (0.06 + k * 0.03), -0.24 + k * 0.03, 0.765 - k * 0.02),
                (s * (0.09 + k * 0.05), -0.22 + k * 0.05, 0.835 - k * 0.03),
                0.014,
                4,
            )
        # Las antenas y los colmillos.
        cabeza.tubo(
            oscuro,
            espejo([(0.035, -0.33, 0.755), (0.08, -0.45, 0.9), (0.15, -0.5, 1.0), (0.24, -0.48, 1.04)], s),
            [0.012, 0.009, 0.007, 0.003],
            4,
        )
        cabeza.cono(pelo, (s * 0.045, -0.375, 0.575), (s * 0.05, -0.415, 0.49), 0.014, 4)
    # La trompa.
    cabeza.tubo(
        caparazon,
        [(0, -0.35, 0.625), (0, -0.44, 0.575), (0, -0.54, 0.46), (0, -0.62, 0.31), (0, -0.67, 0.14)],
        [0.042, 0.034, 0.024, 0.016, 0.003],
        7,
    )
    for y, z, r in ((-0.44, 0.575, 0.038), (-0.49, 0.52, 0.033)):
        cabeza.bola(oscuro, (0, y, z), r, (1, 0.55, 1), (0.75, 0, 0), 8, 5)

    cola = Pieza('cola', (0, 0.16, 0.62))
    tramos = 7
    for k in range(tramos):
        t = k / (tramos - 1)
        y = 0.2 + 0.62 * t
        z = 0.63 + 0.05 * math.sin(t * 3) - 0.24 * t * t
        r = 0.148 * (1 - t) ** 0.55 * (0.82 + 0.5 * math.sin(min(1, t * 1.6) * math.pi) * 0.4) + 0.03
        mat = sangre if k in (2, 4) else caparazon if k % 2 == 0 else oscuro
        cola.bola(mat, (0, y, z), r, (1, 0.62, 0.95), (0.18 + t * 0.55, 0, 0), 12, 7)
    cola.cono(oscuro, (0, 0.82, 0.43), (0, 0.95, 0.34), 0.026, 5)

    patas = Pieza('patas', (0, 0, 0.56))
    for s in (1, -1):
        for y, lejos, pie in ((-0.1, 0.36, -0.3), (0.02, 0.43, 0.02), (0.13, 0.38, 0.4)):
            cadera = (s * 0.11, y, 0.57)
            rodilla = (s * lejos, y + pie * 0.45, 0.66)
            tobillo = (s * (lejos + 0.1), y + pie * 0.85, 0.2)
            punta = (s * (lejos + 0.17), y + pie, 0.0)
            patas.tubo(oscuro, [cadera, rodilla], [0.032, 0.02], 5)
            patas.bola(caparazon, rodilla, 0.03, (1, 1, 1), (0, 0, 0), 6, 5)
            patas.tubo(caparazon, [rodilla, tobillo], [0.02, 0.012], 5)
            patas.tubo(oscuro, [tobillo, punta], [0.014, 0.004], 4)

    # Las alas: la tela, translucida, y los nervios, que van con la otra textura.
    nervios, telas = [], []
    for s, lado in ((1, 'I'), (-1, 'D')):
        pivote = (s * 0.07, 0.04, 0.82)
        hueso = Pieza('ala' + lado, pivote)
        tela = Pieza('tela' + lado, pivote)
        for largo, ancho, giro, alza, back in ((0.74, 0.2, 0.3, 0.3, 0.0), (0.5, 0.14, 0.85, 0.2, 0.05)):
            way = Vector((s * math.cos(giro), math.sin(giro), alza)).normalized()
            wide = Vector((-s * math.sin(giro), math.cos(giro), 0)).normalized()
            root = Vector(pivote) + Vector((0, back, 0))
            n = 9
            alto = [root + way * largo * (i / (n - 1)) for i in range(n)]
            perfil = [math.sin(min(1, (i / (n - 1)) ** 0.72) * math.pi) ** 0.7 for i in range(n)]
            perfil[0], perfil[-1] = 0.06, 0.1
            adelante = [p - wide * ancho * 0.32 * w for p, w in zip(alto, perfil)]
            atras = [p + wide * ancho * w * (1.0 + 0.1 * (i % 2)) for i, (p, w) in enumerate(zip(alto, perfil))]
            puntos = adelante + alto + atras
            caras = [(i + m * n, i + 1 + m * n, i + 1 + (m + 1) * n, i + (m + 1) * n) for m in (0, 1) for i in range(n - 1)]
            tela.malla(nervio, puntos, caras)
            hueso.tubo(nervio, adelante, [0.014 * (1 - 0.75 * i / n) + 0.002 for i in range(n)], 4)
            hueso.tubo(nervio, alto[:-1], [0.01 * (1 - 0.7 * i / n) + 0.002 for i in range(n - 1)], 4)
            for i in (1, 3, 5):
                fin = atras[i + 2].lerp(alto[i + 2], 0.06)
                hueso.tubo(nervio, [alto[i], alto[i].lerp(fin, 0.5) + way * 0.01, fin], [0.006, 0.005, 0.003], 3)
        nervios.append(hueso.objeto())
        telas.append(tela.objeto())

    cuerpo = torso.objeto()
    partes = [cabeza.objeto(), cola.objeto(), patas.objeto(), *nervios]
    hornear([cuerpo, *partes], 'mosquito', 0.72)
    ala = bpy.data.materials.new('ala')
    ala.use_nodes = True
    bsdf = ala.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = color('#b9b49a')
    bsdf.inputs['Alpha'].default_value = 0.42
    bsdf.inputs['Roughness'].default_value = 0.35
    ala.surface_render_method = 'BLENDED'
    for tela, hueso in zip(telas, nervios):
        tela.data.materials.clear()
        tela.data.materials.append(ala)
        tela.parent = hueso
        tela.location = (0, 0, 0)
    for one in partes:
        one.parent = cuerpo
        one.location = one.location - cuerpo.location
    guardar('mosquito')


# ---------- el slime ----------


def slime():
    gel = pintura('gel', '#57ad58', '#3a8f4a', mancha=2.4, borde=0.55, panza='#1d5a2c')
    hondo = pintura('hondo', '#2c6a34', '#164420', mancha=5)
    claro = pintura('claro', '#b9f2a0', '#8fe07c', mancha=4, borde=0.3)
    ojo = pintura('ojo', '#c8ff6a', '#8cf04a', luz='#a8ff4a', borde=0.1)
    negro = pintura('negro', '#10240f', '#081408', borde=0.05)
    diente = pintura('diente', '#e8e2c0', '#bdb48a', mancha=8)

    def campana(x, a, b):
        return math.exp(-(((x - a) / b) ** 2))

    def radio(h):
        # De la falda derramada al craneo.
        base = 0.57 * math.exp(-((h / 0.13) ** 1.5)) * 0.42
        domo = 0.43 * math.sqrt(max(0.0, 1 - max(0.0, (h - 0.42) / 0.58) ** 2.3))
        return domo * (1 + 0.06 * math.sin(h * 7)) + base

    def punto(a, h, fuera=0.0):
        """a: giro desde el frente; h: altura de 0 a 1."""
        r = radio(h)
        lobo = math.sin(a * 5 + 0.7) * 0.5 + math.sin(a * 8 + 2) * 0.3
        r += lobo * 0.07 * math.exp(-((h / 0.16) ** 2))
        lado = abs(a)
        # El ceno, los pomulos, la nariz y el menton; las cuencas, hacia adentro.
        r += 0.075 * campana(h, 0.745 + 0.16 * (lado - 0.38), 0.045) * campana(lado, 0.42, 0.3)
        r += 0.05 * campana(h, 0.5, 0.07) * campana(lado, 0.72, 0.26)
        r += 0.05 * campana(h, 0.56, 0.07) * campana(lado, 0, 0.13)
        r += 0.045 * campana(h, 0.27, 0.06) * campana(lado, 0, 0.3)
        r -= 0.055 * campana(h, 0.645, 0.06) * campana(lado, 0.4, 0.2)
        r += fuera
        # La punta cae un poco hacia atras.
        y = -math.cos(a) * r * 0.95 + 0.1 * max(0, h - 0.6) ** 1.5
        return Vector((math.sin(a) * r, y, h))

    gota = Pieza('gota')
    vueltas, pisos = 44, 26
    puntos, caras = [], []
    for j in range(pisos):
        h = (j / (pisos - 1)) ** 1.05 * 0.992
        # Mas angosto cada paso al llegar arriba, que el domo se cierra rapido.
        h = 1 - (1 - h) ** 1.35 if h > 0.0 else 0.0
        for i in range(vueltas):
            puntos.append(punto(i / vueltas * math.tau - math.pi, h))
    for j in range(pisos - 1):
        for i in range(vueltas):
            k = (i + 1) % vueltas
            caras.append((j * vueltas + i, j * vueltas + k, (j + 1) * vueltas + k, (j + 1) * vueltas + i))
    caras.append([(pisos - 1) * vueltas + i for i in range(vueltas)])
    gota.malla(gel, puntos, caras)

    for s in (1, -1):
        at = punto(s * 0.4, 0.645, 0.012)
        gota.bola(hondo, at, 0.1, (1.12, 0.55, 0.92), (0, 0, s * 0.4), 12, 8)
        at = punto(s * 0.4, 0.645, 0.036)
        gota.bola(ojo, at, 0.083, (1.1, 0.55, 0.86), (0, 0, s * 0.4), 12, 8)
        at = punto(s * 0.385, 0.645, 0.079)
        gota.bola(negro, at, 0.022, (0.5, 0.4, 1.9), (0, 0, s * 0.4), 6, 5)
        # El parpado, que le da la mirada.
        gota.tubo(
            gel,
            [punto(s * a, h, 0.045) for a, h in ((0.12, 0.665), (0.3, 0.7), (0.5, 0.735), (0.68, 0.74))],
            [0.02, 0.034, 0.034, 0.014],
            6,
        )
    # La boca: una media luna oscura sobre la piel, y dos filas de dientes.
    n = 14
    ancho = 0.66
    arriba = lambda t: 0.415 + 0.085 * t * t
    abajo = lambda t: 0.315 + 0.175 * t * t
    borde = [-1 + 2 * i / n for i in range(n + 1)]
    puntos = [punto(t * ancho, arriba(t), 0.008) for t in borde] + [punto(t * ancho, abajo(t), 0.008) for t in borde]
    gota.malla(negro, puntos, [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)])
    gota.tubo(hondo, [punto(t * ancho, arriba(t), 0.012) for t in borde], [0.014] * (n + 1), 5)
    gota.tubo(hondo, [punto(t * ancho, abajo(t), 0.012) for t in borde], [0.016] * (n + 1), 5)
    for i in range(10):
        t = -0.78 + 1.56 * i / 9
        alto = arriba(t) - abajo(t)
        for fila, desde, largo in ((0, arriba(t) - 0.008, -0.55), (1, abajo(t) + 0.008, 0.34)):
            if fila and i in (0, 9):
                continue
            gota.cono(
                diente,
                punto(t * ancho + fila * 0.03, desde, 0.008),
                punto(t * ancho + fila * 0.03, desde + alto * largo, 0.016),
                0.026 if fila == 0 else 0.02,
                4,
            )
    # Burbujas, el brillo de la cabeza y gotas que chorrean.
    for a, h, r in ((0.95, 0.85, 0.035), (-1.3, 0.6, 0.045), (-0.9, 0.3, 0.03), (1.5, 0.42, 0.04), (2.4, 0.66, 0.05), (-2.5, 0.48, 0.045), (3.0, 0.3, 0.035)):
        gota.bola(claro, punto(a, h, -r * 0.35), r, (1, 1, 1), (0, 0, 0), 8, 6)
    gota.bola(claro, punto(-0.35, 0.9, -0.012), 0.05, (1.5, 0.7, 0.55), (-0.9, 0, -0.3), 9, 6)
    for a, h, largo in ((1.1, 0.5, 0.2), (-1.0, 0.55, 0.24), (2.0, 0.55, 0.26), (-1.9, 0.44, 0.2), (2.8, 0.6, 0.3)):
        fin = punto(a, h - largo, 0.004)
        gota.tubo(gel, [punto(a, h, -0.014), punto(a, h - largo * 0.5, -0.002), fin], [0.012, 0.022, 0.034], 7)
        gota.bola(gel, fin, 0.037, (1, 1, 1.15), (0, 0, 0), 9, 6)
    for x, y, r in ((0.66, -0.2, 0.07), (-0.62, -0.38, 0.055), (-0.55, 0.45, 0.08), (0.3, 0.66, 0.05)):
        gota.bola(gel, (x, y, r * 0.45), r, (1.2, 1.1, 0.6), (0, 0, 0), 9, 6)
    hornear([gota.objeto()], 'slime', 0.24)
    guardar('slime')


# plantas.py usa lo de arriba sin hacer bichos.
if __name__ == '__main__':
    for cual in ARGS[1:] or ['mosquito', 'slime']:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        {'mosquito': mosquito, 'slime': slime}[cual]()
