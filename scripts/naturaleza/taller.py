# El taller de las plantas y los objetos del mundo: los materiales pintados que se hornean,
# las formas y el horneado de todas las piezas en una sola textura. Lo usan plantas.py y
# objetos.py.
#
# El atributo _TINT dice cuanto toma cada vertice del color de su copia (la copa 1, el tronco
# 0) y 2 es musgo, que toma el del mapa: eso va en gris y el mapa lo colorea.
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise  # noqa: F401

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'personajes'))
from bichos import Pieza, color, elegir, pintura  # noqa: E402, F401

TAU = math.tau

bpy.ops.wm.read_factory_settings(use_empty=True)


# ---------- la pintura ----------


class Nodos:
    """Un material que se hornea tal cual (emision), armado de a nodos."""

    def __init__(self, nombre):
        self.mat = bpy.data.materials.new(nombre)
        self.mat.use_nodes = True
        self.tree = self.mat.node_tree
        self.tree.nodes.clear()
        self.emit = self.node('ShaderNodeEmission')
        self.emit.name = 'emit'
        out = self.node('ShaderNodeOutputMaterial')
        self.tree.links.new(self.emit.outputs[0], out.inputs[0])
        self.lugar = self.node('ShaderNodeTexCoord').outputs['Object']
        self.geo = self.node('ShaderNodeNewGeometry')
        part = self.node('ShaderNodeSeparateXYZ')
        self.tree.links.new(self.geo.outputs['Normal'], part.inputs[0])
        self.arriba = part.outputs[2]

    def node(self, kind, **values):
        one = self.tree.nodes.new(kind)
        for key, value in values.items():
            setattr(one, key, value)
        return one

    def pone(self, socket, value):
        if isinstance(value, (int, float, list, tuple)):
            socket.default_value = value
        else:
            self.tree.links.new(value, socket)

    def mix(self, mode, fac, a, b):
        one = self.node('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        for k, value in ((0, fac), (6, a), (7, b)):
            self.pone(one.inputs[k], value)
        return one.outputs[2]

    def rampa(self, value, stops, modo='EASE'):
        one = self.node('ShaderNodeValToRGB')
        one.color_ramp.interpolation = modo
        for k, (at, v) in enumerate(stops):
            e = one.color_ramp.elements[k] if k < 2 else one.color_ramp.elements.new(at)
            e.position = at
            e.color = (v, v, v, 1) if isinstance(v, (int, float)) else v
        self.pone(one.inputs[0], value)
        return one.outputs[0]

    def estira(self, escala):
        one = self.node('ShaderNodeMapping')
        one.inputs['Scale'].default_value = escala
        self.pone(one.inputs[0], self.lugar)
        return one.outputs[0]

    def ruido(self, escala, detalle=3, torcido=0.8, vector=None):
        one = self.node('ShaderNodeTexNoise')
        one.inputs['Scale'].default_value = escala
        one.inputs['Detail'].default_value = detalle
        one.inputs['Distortion'].default_value = torcido
        self.pone(one.inputs['Vector'], vector or self.lugar)
        return one.outputs[0]

    def celdas(self, escala, vector=None):
        """Manchas como pinceladas cortas: [distancia al centro, azar de la mancha]."""
        one = self.node('ShaderNodeTexVoronoi')
        one.inputs['Scale'].default_value = escala
        self.pone(one.inputs['Vector'], vector or self.lugar)
        part = self.node('ShaderNodeSeparateColor')
        self.pone(part.inputs[0], one.outputs['Color'])
        return one.outputs['Distance'], part.outputs[0]

    def hueco(self, lejos, piso=0.2):
        one = self.node('ShaderNodeAmbientOcclusion', samples=12)
        one.inputs['Distance'].default_value = lejos
        return self.rampa(one.outputs['AO'], [(0.1, piso), (0.85, 1)])

    def filo(self, ancho, desde=0.74, hasta=0.98):
        bevel = self.node('ShaderNodeBevel', samples=8)
        bevel.inputs[0].default_value = ancho
        dot = self.node('ShaderNodeVectorMath', operation='DOT_PRODUCT')
        self.pone(dot.inputs[0], bevel.outputs[0])
        self.pone(dot.inputs[1], self.geo.outputs['Normal'])
        return self.rampa(dot.outputs['Value'], [(desde, 1), (hasta, 0)])

    def altura(self, desde, hasta, stops):
        part = self.node('ShaderNodeSeparateXYZ')
        self.pone(part.inputs[0], self.lugar)
        one = self.node('ShaderNodeMapRange')
        one.inputs['From Min'].default_value = desde
        one.inputs['From Max'].default_value = hasta
        self.pone(one.inputs['Value'], part.outputs[2])
        return self.rampa(one.outputs[0], stops)

    def fin(self, base, fuerza=1.0):
        self.pone(self.emit.inputs[0], base)
        self.emit.inputs[1].default_value = fuerza
        return self.mat


def hojas(nombre, alto, pincel=9.0, hueco=0.4, estira=(1, 1, 1)):
    """Copa: pinceladas en grises, frias en la sombra y calidas a la luz. El mapa la tine."""
    n = Nodos(nombre)
    vector = n.estira(estira)
    lejos, azar = n.celdas(pincel, vector)
    tono = n.rampa(azar, [(0.0, 0.32), (0.5, 0.52), (1.0, 0.74)])
    base = n.mix('MULTIPLY', 1.0, tono, n.rampa(lejos, [(0.1, 1.0), (0.75, 0.66)]))
    fino = n.ruido(pincel * 2.6, 2, 1.4, vector)
    base = n.mix('OVERLAY', 0.35, base, fino)
    # La luz pintada: arriba calida y abajo fria.
    luz = n.rampa(n.arriba, [(0.0, (0.5, 0.62, 0.72, 1)), (0.45, (0.86, 0.9, 0.86, 1)), (0.95, (1.45, 1.4, 1.08, 1))])
    base = n.mix('MULTIPLY', 1.0, base, luz)
    base = n.mix('MULTIPLY', 1.0, base, n.altura(alto[0], alto[1], [(0.0, 0.6), (1.0, 1.1)]))
    base = n.mix('MULTIPLY', 0.85, base, n.hueco(hueco, 0.34))
    return n.fin(base, 1.25)


def corteza(nombre, claro, oscuro, alto, rayas=(9, 9, 1.6), marcas=None):
    n = Nodos(nombre)
    veta = n.rampa(n.ruido(1.0, 3, 1.1, n.estira(rayas)), [(0.38, 0), (0.62, 1)])
    base = n.mix('MIX', veta, color(oscuro), color(claro))
    if marcas:
        manchas = n.rampa(n.ruido(1.0, 2, 0.4, n.estira((4, 4, 13))), [(0.6, 0), (0.66, 1)])
        base = n.mix('MIX', manchas, base, color(marcas))
    base = n.mix('ADD', 0.35, base, n.mix('MULTIPLY', 1.0, n.filo(0.02), color(claro, 0.6)))
    base = n.mix('MULTIPLY', 1.0, base, n.altura(0, alto, [(0.0, 0.72), (0.35, 1.0), (1.0, 0.62)]))
    base = n.mix('MULTIPLY', 0.85, base, n.hueco(0.35, 0.3))
    return n.fin(base, 1.1)


def roca(nombre, k=1.0):
    """Piedra en grises tibios: caras lisas con el filo gastado. `k`: cuan fino es el dibujo."""
    n = Nodos(nombre)
    planos = n.rampa(n.ruido(5 * k, 3, 1.3), [(0.34, (0.34, 0.36, 0.4, 1)), (0.64, (0.62, 0.61, 0.58, 1))])
    base = n.mix('OVERLAY', 0.3, planos, n.ruido(22 * k, 3, 0.5))
    grieta = n.rampa(n.celdas(4.2 * k, n.estira((1, 1, 0.55)))[0], [(0.0, 0.9), (0.6, 1.0)])
    base = n.mix('MULTIPLY', 1.0, base, grieta)
    base = n.mix('ADD', 0.6, base, n.mix('MULTIPLY', 1.0, n.filo(0.022 / k, 0.7, 0.97), [0.42, 0.41, 0.37, 1]))
    luz = n.rampa(n.arriba, [(0.0, (0.5, 0.55, 0.66, 1)), (0.9, (1.25, 1.22, 1.1, 1))])
    base = n.mix('MULTIPLY', 1.0, base, luz)
    base = n.mix('MULTIPLY', 0.9, base, n.hueco(0.14 / k, 0.25))
    return n.fin(base, 1.3)


# ---------- las formas ----------

TINT = {}


class Planta(Pieza):
    """Una planta: piezas de bichos.py, mas copas, cuanto se tine cada material y su azar."""

    def __init__(self, nombre, semilla):
        super().__init__(nombre)
        self.azar = random.Random(semilla)

    def r(self, a, b):
        return self.azar.uniform(a, b)

    def junta(self, mat, otra, suave=True):
        """Suma una malla suelta (bmesh) con ese material."""
        desde = len(self.bm.faces)
        puntos = {v: self.bm.verts.new(v.co) for v in otra.verts}
        for face in otra.faces:
            self.bm.faces.new([puntos[v] for v in face.verts])
        otra.free()
        self._mat(mat, desde)
        if not suave:
            self.bm.faces.ensure_lookup_table()
            for face in self.bm.faces[desde:]:
                face.smooth = False

    def falda(self, mat, z, alto, radio, puntas, caida, giro, hueca=False):
        """Una capa de ramas de pino: un cono que cae y termina en puntas. `hueca` va sin fondo."""
        cima = (0, 0, z + alto)
        medio, borde = [], []
        for i in range(puntas):
            a = giro + i / puntas * TAU
            k = self.r(0.9, 1.1)
            medio.append((math.cos(a) * radio * 0.46, math.sin(a) * radio * 0.46, z + alto * 0.36))
            baja = z - caida * self.r(0.5, 1.2)
            borde.append((math.cos(a) * radio * k, math.sin(a) * radio * k, baja))
            b = a + TAU / puntas / 2
            borde.append((math.cos(b) * radio * 0.64, math.sin(b) * radio * 0.64, z + caida * 0.45))
        puntos = [cima, *medio, *borde, (0, 0, z + alto * 0.3)]
        fondo = len(puntos) - 1
        caras = []
        for i in range(puntas):
            j = (i + 1) % puntas
            m, n = 1 + i, 1 + j
            p, q, s = 1 + puntas + i * 2, 1 + puntas + i * 2 + 1, 1 + puntas + j * 2
            caras += [(0, m, n), (m, p, q), (m, q, n), (n, q, s)]
            caras += [] if hueca else [(fondo, q, p), (fondo, s, q)]
        self.malla(mat, puntos[:fondo] if hueca else puntos, caras)

    def racimo(self, mat, centro, eje, radio, puntas, alto=0.8, caida=0.3, hueca=False):
        """Un racimo de hojas: un domo con el borde en puntas que caen, mirando hacia `eje`."""
        centro, eje = Vector(centro), Vector(eje).normalized()
        lado = eje.cross(Vector((0.3, 0.9, 0.1))).normalized()
        otro = eje.cross(lado)
        giro = self.r(0, TAU)

        def en(a, r, h):
            return centro + (lado * math.cos(a) + otro * math.sin(a)) * r * radio + eje * h * radio

        medio, borde = [], []
        for i in range(puntas):
            a = giro + i / puntas * TAU
            b = a + TAU / puntas / 2
            medio.append(en(a, 0.62 * self.r(0.92, 1.08), alto * 0.72))
            borde.append(en(a, self.r(1.0, 1.22), -caida * self.r(0.5, 1.3)))
            borde.append(en(b, 0.84, alto * 0.16))
        puntos = [en(0, 0, alto * self.r(0.95, 1.08)), *medio, *borde, en(0, 0, alto * 0.1)]
        fondo = len(puntos) - 1
        caras = []
        for i in range(puntas):
            j = (i + 1) % puntas
            m, n = 1 + i, 1 + j
            p, q, s = 1 + puntas + i * 2, 2 + puntas + i * 2, 1 + puntas + j * 2
            caras += [(0, m, n), (m, p, q), (m, q, n), (n, q, s)]
            caras += [] if hueca else [(fondo, q, p), (fondo, s, q)]
        self.malla(mat, puntos[:fondo] if hueca else puntos, caras)

    def peña(self, mat, musgo, at, medida, puntos=15, giro=0.0, tapa=True):
        """Una piedra de caras grandes; con `musgo`, una tapa verde arriba."""
        suelta = bmesh.new()
        for i in range(puntos):
            h = 1 - 2 * (i + 0.5) / puntos
            a = i * 2.39996 + giro
            r = math.sqrt(1 - h * h)
            k = self.r(0.8, 1.12)
            p = Vector((math.cos(a) * r * k, math.sin(a) * r * k, h * k))
            suelta.verts.new(Vector(p[i] * medida[i] for i in range(3)) + Vector(at))
        hecho = bmesh.ops.convex_hull(suelta, input=suelta.verts)
        sobra = [v for v in hecho['geom_interior'] if isinstance(v, bmesh.types.BMVert)]
        bmesh.ops.delete(suelta, geom=sobra, context='VERTS')
        bmesh.ops.dissolve_limit(suelta, angle_limit=0.3, verts=suelta.verts, edges=suelta.edges)
        bmesh.ops.triangulate(suelta, faces=suelta.faces)
        bmesh.ops.recalc_face_normals(suelta, faces=suelta.faces)
        # El fondo no se ve nunca.
        abajo = [f for f in suelta.faces if f.normal.z < -0.75]
        arriba = [f for f in suelta.faces if f.normal.z > 0.7 and f.calc_center_median().x < at[0] + medida[0] * 0.45]
        verde = None
        if musgo and tapa and arriba:
            verde = bmesh.new()
            centro = sum((f.calc_center_median() for f in arriba), Vector()) / len(arriba)
            nuevos = {}
            for f in arriba:
                for v in f.verts:
                    if v not in nuevos:
                        fuera = (v.co - centro) * Vector((1, 1, 0))
                        nuevos[v] = (v.co + fuera * 0.1 + Vector((0, 0, medida[2] * 0.09)), v.co + fuera * 0.16 - Vector((0, 0, medida[2] * self.r(0.12, 0.4))))
            alto = {v: verde.verts.new(p[0]) for v, p in nuevos.items()}
            bajo = {v: verde.verts.new(p[1]) for v, p in nuevos.items()}
            propias = set(arriba)
            for f in arriba:
                verde.faces.new([alto[v] for v in f.verts])
                for e in f.edges:
                    if sum(o in propias for o in e.link_faces) == 1:
                        a, b = e.verts
                        loop = next(l for l in f.loops if l.edge == e)
                        if loop.vert != a:
                            a, b = b, a
                        verde.faces.new([alto[b], alto[a], bajo[a], bajo[b]])
        bmesh.ops.delete(suelta, geom=abajo, context='FACES')
        self.junta(mat, suelta, suave=False)
        if verde:
            self.junta(musgo, verde)

    def objeto(self):
        one = super().objeto()
        mesh = one.data
        # Cada material en sus propios vertices, para que _TINT no se mezcle.
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bordes = [e for e in bm.edges if len({f.material_index for f in e.link_faces}) > 1]
        bmesh.ops.split_edges(bm, edges=bordes)
        bm.to_mesh(mesh)
        bm.free()
        tint = mesh.attributes.new('_TINT', 'FLOAT', 'POINT')
        for poly in mesh.polygons:
            k = TINT[mesh.materials[poly.material_index].name]
            for v in poly.vertices:
                tint.data[v].value = k
        return one


def tinte(mat, k):
    TINT[mat.name] = k
    return mat


# ---------- hornear ----------


def hornear_todo(piezas, nombre, salida, lado, detalle):
    """Pinta todas las piezas en una textura y las guarda en un GLB. `detalle(nombre)`:
    cuanta textura lleva cada una por metro."""
    piezas = [p.objeto() for p in piezas]
    # Separadas, para que la sombra de una no caiga en otra.
    for k, one in enumerate(piezas):
        one.location = (k * 12, 0, 0)
    bpy.context.view_layer.update()
    elegir(piezas)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    for one in piezas:
        k = detalle(one.name)
        area = sum(p.area for p in one.data.polygons)
        uv = one.data.uv_layers.active.data
        dos = sum(
            abs(sum(uv[a].uv.cross(uv[b].uv) for a, b in zip(list(p.loop_indices), [*p.loop_indices][1:] + [p.loop_start])))
            for p in one.data.polygons
        ) / 2
        escala = k * math.sqrt(area / max(dos, 1e-9)) * 0.1
        for loop in uv:
            loop.uv = loop.uv * escala
    elegir(piezas)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=0.0035, scale=True)
    bpy.ops.object.mode_set(mode='OBJECT')

    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.bake.margin = 4
    image = bpy.data.images.new(nombre, lado, lado)
    for mat in {m for one in piezas for m in one.data.materials}:
        tex = mat.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image = image
        mat.node_tree.nodes.active = tex
    for k, one in enumerate(piezas):
        elegir([one])
        bpy.ops.object.bake(type='EMIT', use_clear=k == 0)
    final = bpy.data.materials.new(nombre)
    final.use_nodes = True
    tex = final.node_tree.nodes.new('ShaderNodeTexImage')
    tex.image = image
    bsdf = final.node_tree.nodes['Principled BSDF']
    final.node_tree.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.9
    for one in piezas:
        one.data.materials.clear()
        one.data.materials.append(final)
        one.location = (0, 0, 0)
        print(f'{one.name}: {sum(len(p.vertices) - 2 for p in one.data.polygons)} triangulos')
    elegir(piezas)
    bpy.ops.export_scene.gltf(
        filepath=salida,
        export_format='GLB',
        use_selection=True,
        export_animations=False,
        export_attributes=True,
        export_image_format='AUTO',
    )
