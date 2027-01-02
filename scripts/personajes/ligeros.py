# La parte de ligeros.mjs que hace Blender: a cada figura entera le saca triangulos, le abre
# una textura nueva en su celda y le copia la pintura de la original.
#
#   blender -b --factory-startup -P ligeros.py -- <entrada.glb> <salida.glb> <triangulos> <lado>
import math
import sys

import bpy

ENTRADA, SALIDA, TRIANGULOS, LADO = sys.argv[sys.argv.index('--') + 1 :]
COLUMNAS = 4

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ENTRADA)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
bake = scene.render.bake
bake.use_selected_to_active = True
bake.cage_extrusion = 0.03
bake.max_ray_distance = 0.09
bake.margin = 3

lado = int(LADO)
FILAS = math.ceil(sum(o.type == 'MESH' for o in bpy.data.objects) / COLUMNAS)
atlas = bpy.data.images.new('ligeros', lado * COLUMNAS, lado * FILAS)
final = bpy.data.materials.new('ligeros')
final.use_nodes = True
tree = final.node_tree
bsdf = tree.nodes['Principled BSDF']
bsdf.inputs['Roughness'].default_value = 0.8
tex = tree.nodes.new('ShaderNodeTexImage')
tex.image = atlas
tree.nodes.active = tex

# La original se copia tal cual, sin luces.
for mat in {m for o in bpy.data.objects if o.type == 'MESH' for m in o.data.materials}:
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    image = next(n for n in nodes if n.type == 'TEX_IMAGE')
    emit = nodes.new('ShaderNodeEmission')
    links.new(image.outputs[0], emit.inputs[0])
    links.new(emit.outputs[0], next(n for n in nodes if n.type == 'OUTPUT_MATERIAL').inputs[0])


def solo(*objetos):
    bpy.ops.object.select_all(action='DESELECT')
    for one in objetos:
        one.select_set(True)
    bpy.context.view_layer.objects.active = objetos[-1]


enteras = sorted((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: o.name)
livianas = []
for k, entera in enumerate(enteras):
    solo(entera)
    bpy.ops.object.duplicate()
    low = bpy.context.active_object
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.remove_doubles(threshold=0.0015)
    # Los remaches y las hebillas quedan en la pintura.
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bpy.ops.object.mode_set(mode='OBJECT')
    tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    less = low.modifiers.new('menos', 'DECIMATE')
    less.ratio = min(1, int(TRIANGULOS) / tris)
    bpy.ops.object.modifier_apply(modifier='menos')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
    while low.data.uv_layers:
        low.data.uv_layers.remove(low.data.uv_layers[0])
    low.data.uv_layers.new(name='uv')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.008)
    bpy.ops.object.mode_set(mode='OBJECT')
    x, y = k % COLUMNAS, k // COLUMNAS
    for loop in low.data.uv_layers[0].data:
        u, v = loop.uv
        loop.uv = ((x + 0.01 + u * 0.98) / COLUMNAS, (y + 0.01 + v * 0.98) / FILAS)
    low.data.materials.clear()
    low.data.materials.append(final)
    solo(entera, low)
    bpy.ops.object.bake(type='EMIT', use_clear=k == 0)
    low['tipo'] = entera.name
    livianas.append(low)
    print(f'{entera.name}: {sum(len(p.vertices) - 2 for p in low.data.polygons)} triangulos')

tree.links.new(tex.outputs[0], bsdf.inputs['Base Color'])
names = [one['tipo'] for one in livianas]
for one in enteras:
    bpy.data.objects.remove(one)
for one, name in zip(livianas, names):
    one.name = one.data.name = name
solo(*livianas)
bpy.ops.export_scene.gltf(
    filepath=SALIDA,
    export_format='GLB',
    use_selection=True,
    export_animations=False,
    export_image_format='JPEG',
    export_jpeg_quality=90,
)
