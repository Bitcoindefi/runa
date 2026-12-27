"""Prepara para el horno un personaje de OpenGame Game Character Database.

Vienen con unos 180.000 triangulos y miles de retazos de textura: achicarlos asi nomas les
mancha la cara. Esto hace otro cuerpo de unos 12.000 con el mismo esqueleto, le abre una
textura nueva de 1024 y le pasa los colores del original por cercania.

Su licencia deja usarlos y cambiarlos en el juego, pero no repartirlos: ni el original ni
lo que sale de aca van a git.

    blender -b --factory-startup -P scripts/personajes/adelgazar.py -- entrada.glb salida.glb [triangulos]
"""

import sys
from pathlib import Path

import bpy
import numpy as np

args = sys.argv[sys.argv.index('--') + 1 :]
entrada, salida = Path(args[0]).resolve(), Path(args[1]).resolve()
meta = int(args[2]) if len(args) > 2 else 12000
# El horno compara este nombre con el de elenco.mjs.
nombre = 'opengame_' + entrada.stem

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(entrada))
for action in list(bpy.data.actions):
    bpy.data.actions.remove(action)
viejo = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.polygons))
for other in [o for o in bpy.data.objects if o.type == 'MESH' and o != viejo]:
    bpy.data.objects.remove(other)
antes = len(viejo.data.polygons)


def elegir(*objects):
    bpy.ops.object.select_all(action='DESELECT')
    for one in objects:
        one.select_set(True)
    bpy.context.view_layer.objects.active = objects[-1]


# El original, sin luz: solo su color.
color = next(n for n in viejo.active_material.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
imagen = color.inputs['Base Color'].links[0].from_node.image
plano = bpy.data.materials.new('plano')
plano.use_nodes = True
nodes, links = plano.node_tree.nodes, plano.node_tree.links
nodes.clear()
textura = nodes.new('ShaderNodeTexImage')
textura.image = imagen
luz = nodes.new('ShaderNodeEmission')
links.new(textura.outputs['Color'], luz.inputs['Color'])
links.new(luz.outputs['Emission'], nodes.new('ShaderNodeOutputMaterial').inputs['Surface'])

nuevo = viejo.copy()
nuevo.data = viejo.data.copy()
nuevo.name = nuevo.data.name = nombre
bpy.context.collection.objects.link(nuevo)
viejo.data.materials.clear()
viejo.data.materials.append(plano)

# Unir los retazos y achicar. La cabeza queda con mas detalle que el resto.
elegir(nuevo)
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0001)
bpy.ops.object.mode_set(mode='OBJECT')
cabeza = next(g for g in nuevo.vertex_groups if g.name.split(':')[-1] == 'Head').index
detalle = nuevo.vertex_groups.new(name='detalle')
for v in nuevo.data.vertices:
    head = sum(g.weight for g in v.groups if g.group == cabeza)
    detalle.add([v.index], 1 - 0.97 * head, 'REPLACE')
menos = nuevo.modifiers.new('menos', 'DECIMATE')
menos.ratio = meta / len(nuevo.data.polygons)
menos.vertex_group = 'detalle'
menos.vertex_group_factor = 1.0
menos.use_collapse_triangulate = True
while nuevo.modifiers[0].name != 'menos':
    bpy.ops.object.modifier_move_up(modifier='menos')
bpy.ops.object.modifier_apply(modifier='menos')
nuevo.vertex_groups.remove(nuevo.vertex_groups['detalle'])

# Una textura nueva, sin los retazos.
while nuevo.data.uv_layers:
    nuevo.data.uv_layers.remove(nuevo.data.uv_layers[0])
nuevo.data.uv_layers.new(name='UVMap')
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.003, area_weight=0.6)
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.average_islands_scale()
bpy.ops.object.mode_set(mode='OBJECT')
# La cara se mira de cerca: se lleva mas lugar.
grupo = next(g for g in nuevo.vertex_groups if g.name.split(':')[-1] == 'Head').index
en_cabeza = {
    v.index for v in nuevo.data.vertices if any(g.group == grupo and g.weight > 0.5 for g in v.groups)
}
uvs = nuevo.data.uv_layers.active.data
for poly in nuevo.data.polygons:
    if all(i in en_cabeza for i in poly.vertices):
        for loop in poly.loop_indices:
            uvs[loop].uv *= 2
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.select_all(action='SELECT')
bpy.ops.uv.pack_islands(margin=0.003, rotate=True)
bpy.ops.object.mode_set(mode='OBJECT')
for poly in nuevo.data.polygons:
    poly.use_smooth = True

# Las normales del original: el relieve que se perdio se sigue viendo en la luz.
normales = nuevo.modifiers.new('normales', 'DATA_TRANSFER')
normales.object = viejo
normales.use_loop_data = True
normales.data_types_loops = {'CUSTOM_NORMAL'}
normales.loop_mapping = 'POLYINTERP_NEAREST'
while nuevo.modifiers[0].name != 'normales':
    bpy.ops.object.modifier_move_up(modifier='normales')
bpy.ops.object.modifier_apply(modifier='normales')

pintada = bpy.data.images.new(nombre, 1024, 1024)
piel = bpy.data.materials.new(nombre)
piel.use_nodes = True
nodes, links = piel.node_tree.nodes, piel.node_tree.links
destino = nodes.new('ShaderNodeTexImage')
destino.image = pintada
bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
bsdf.inputs['Metallic'].default_value = 0
bsdf.inputs['Roughness'].default_value = 0.9
nuevo.data.materials.clear()
nuevo.data.materials.append(piel)
nodes.active = destino
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 4
elegir(viejo, nuevo)
alto = max(v.co.z for v in viejo.data.vertices) - min(v.co.z for v in viejo.data.vertices)
alto = max(alto, max(viejo.dimensions) / max(viejo.scale))


def pasar(sale, llega):
    """Los colores del original, buscados hasta esa distancia de la malla nueva."""
    bpy.ops.object.bake(
        type='EMIT',
        use_selected_to_active=True,
        cage_extrusion=alto * sale,
        max_ray_distance=alto * llega,
        margin=12,
    )
    out = np.empty(len(pintada.pixels), dtype=np.float32)
    pintada.pixels.foreach_get(out)
    return out.reshape(-1, 4)


# De cerca sale nitido pero algun punto no encuentra nada y queda negro: ese va con el de
# la pasada de lejos.
lejos = pasar(0.008, 0.03)
cerca = pasar(0.003, 0.012)
vacio = cerca[:, :3].max(axis=1) < 0.004
cerca[vacio] = lejos[vacio]


def rellenar(pixeles):
    """Los triangulos tan chicos que no les toco ningun pixel toman el color de al lado."""
    lado = pintada.size[0]
    negro = pixeles[:, :3].max(axis=1) < 0.004
    capa = nuevo.data.uv_layers.active.data
    vecinos, falta, tono = {}, {}, {}
    for poly in nuevo.data.polygons:
        for edge in poly.edge_keys:
            vecinos.setdefault(edge, []).append(poly.index)
        at = np.array([capa[i].uv[:] for i in poly.loop_indices]) * lado
        (x0, y0), (x1, y1) = np.floor(at.min(axis=0)) - 1, np.ceil(at.max(axis=0)) + 1
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        spots = np.stack([xs.ravel() + 0.5, ys.ravel() + 0.5], axis=1)
        a, b, c = at
        area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        inside = np.ones(len(spots), dtype=bool)
        for p, q in ((a, b), (b, c), (c, a)):
            largo = max(np.hypot(*(q - p)), 1e-6)
            cross = (q[0] - p[0]) * (spots[:, 1] - p[1]) - (q[1] - p[1]) * (spots[:, 0] - p[0])
            inside &= cross * (1 if area >= 0 else -1) / largo > -1
        mine = np.clip(np.floor(spots[inside]).astype(int), 0, lado - 1)
        mine = mine[:, 1] * lado + mine[:, 0]
        full = mine[~negro[mine]]
        if len(full):
            tono[poly.index] = pixeles[full, :3].mean(axis=0)
        if len(full) < len(mine) or not len(mine):
            falta[poly.index] = mine[negro[mine]]
    pendientes = [i for i in falta if i not in tono]
    while pendientes:
        quedan = []
        for i in pendientes:
            near = [j for e in nuevo.data.polygons[i].edge_keys for j in vecinos[e] if j in tono]
            if near:
                tono[i] = np.mean([tono[j] for j in near], axis=0)
            else:
                quedan.append(i)
        if len(quedan) == len(pendientes):
            break
        pendientes = quedan
    for i, mine in falta.items():
        if i in tono:
            pixeles[mine, :3] = tono[i]


rellenar(cerca)
cerca[:, 3] = 1
pintada.pixels.foreach_set(cerca.ravel())
pintada.update()
pintada.pack()
links.new(destino.outputs['Color'], bsdf.inputs['Base Color'])

bpy.data.objects.remove(viejo)
salida.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(salida),
    export_format='GLB',
    export_image_format='JPEG',
    export_image_quality=92,
    export_animations=False,
    export_skins=True,
    export_yup=True,
)
print(f'LISTO {salida.name}: {antes} -> {len(nuevo.data.polygons)} triangulos')
