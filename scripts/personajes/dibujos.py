# La parte de dibujos.mjs que hace Blender: un dibujo de cuerpo entero de cada figura.
#
#   blender -b --factory-startup -P dibujos.py -- <entrada.glb> <carpeta> <alto> <lado>
#
# `alto`: cuantos px mide el cuerpo, que viene de 1 de alto; `lado`: los px de la imagen.
import math
import os
import sys

import bpy
from mathutils import Euler, Vector

ENTRADA, CARPETA, ALTO, LADO = sys.argv[sys.argv.index('--') + 1 :]
lado = int(LADO)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ENTRADA)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 6
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = lado
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.view_settings.view_transform = 'Standard'

world = bpy.data.worlds.new('cielo')
world.use_nodes = True
world.node_tree.nodes['Background'].inputs[0].default_value = (0.8, 0.9, 1, 1)
world.node_tree.nodes['Background'].inputs[1].default_value = 0.75
scene.world = world
sol = bpy.data.objects.new('sol', bpy.data.lights.new('sol', 'SUN'))
sol.data.energy = 3.4
sol.data.angle = 0.15
sol.data.color = (1, 0.95, 0.86)
sol.rotation_euler = Euler((math.radians(48), 0, math.radians(38)))
scene.collection.objects.link(sol)

# De frente, apenas desde arriba. Los pies quedan cerca del borde.
camara = bpy.data.objects.new('camara', bpy.data.cameras.new('camara'))
camara.data.type = 'ORTHO'
camara.data.ortho_scale = lado / int(ALTO)
baja = math.radians(10)
centro = Vector((0, 0, (lado * 0.46) / int(ALTO) / math.cos(baja)))
camara.location = centro + Vector((0, -math.cos(baja), math.sin(baja))) * 5
camara.rotation_euler = Euler((math.radians(90) - baja, 0, 0))
scene.collection.objects.link(camara)
scene.camera = camara

figuras = [o for o in bpy.data.objects if o.type == 'MESH']
for mat in bpy.data.materials:
    if mat.use_nodes and 'Principled BSDF' in mat.node_tree.nodes:
        mat.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.85
        mat.node_tree.nodes['Principled BSDF'].inputs['Metallic'].default_value = 0
for una in figuras:
    # Un poco de tres cuartos, como se para la gente del pueblo.
    una.rotation_mode = 'XYZ'
    una.rotation_euler.z += math.radians(18)
    for otra in figuras:
        otra.hide_render = otra is not una
    scene.render.filepath = os.path.join(CARPETA, una.name + '.png')
    bpy.ops.render.render(write_still=True)
