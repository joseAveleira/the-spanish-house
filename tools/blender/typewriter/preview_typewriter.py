# Renders de comprobación (Cycles CPU) de typewriter.glb a la luz de una vela, sobre una mesa de
# nogal, con una hoja de prueba donde dice el nodo 'tw_sheet' (para ver que encaja en el rodillo).
# Uso:
#   blender --background --factory-startup --python preview_typewriter.py -- <glb> <carpeta> [muestras] [vistas]
# vistas (por comas): front, three, keys, top, side   (por defecto: front,three,keys)
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)


def gl(v):
    return Vector((v[0], -v[2], v[1]))


def mat(name, color, rough=0.6, metal=0.0):
    m = bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def look(cam, target_gl):
    d = gl(target_gl) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


VIEWS = {
    # (ojo, mira a, lente mm)
    'front': ((0.0, 0.42, 0.50), (0.0, 0.10, -0.01), 40),
    'three': ((-0.36, 0.40, 0.42), (0.0, 0.10, -0.02), 40),
    'keys': ((0.05, 0.24, 0.30), (0.0, 0.08, 0.05), 45),
    'top': ((0.0, 0.55, 0.12), (0.0, 0.10, -0.02), 40),
    'side': ((-0.55, 0.22, 0.05), (0.0, 0.11, -0.02), 45),
}


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    glb, out = a[0], a[1]
    samples = int(a[2]) if len(a) > 2 else 48
    views = a[3].split(',') if len(a) > 3 else ['front', 'three', 'keys']
    os.makedirs(out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    sheet = bpy.data.objects.get('tw_sheet')
    sc = bpy.context.scene
    # la mesa
    bpy.ops.mesh.primitive_plane_add(size=2.0)
    desk = bpy.context.active_object
    desk.data.materials.append(mat('desk', (0.07, 0.035, 0.018), 0.45))
    # una pared detrás
    bpy.ops.mesh.primitive_plane_add(size=3.0, location=(0, 0.6, 1.0), rotation=(math.radians(90), 0, 0))
    bpy.context.active_object.data.materials.append(mat('wall', (0.25, 0.18, 0.12), 0.95))
    # la hoja de prueba (lo que sube por encima del rodillo; inclinada como el nodo)
    if sheet is not None:
        bpy.ops.mesh.primitive_plane_add(size=1.0)
        p = bpy.context.active_object
        p.scale = (0.215, 0.0925, 1.0)
        bpy.ops.object.transform_apply(scale=True)
        for v in p.data.vertices:          # el plano XY de la hoja: de su borde de abajo hacia +Y
            v.co.y += 0.0925 / 2
            v.co.z, v.co.y = v.co.y, -0.0
        p.parent = sheet
        p.matrix_parent_inverse.identity()
        p.data.materials.append(mat('paper', (0.78, 0.74, 0.64), 0.85))
    # la vela: luz puntual cálida y pequeña, delante a la izquierda y algo arriba; relleno frío tenue
    L = bpy.data.lights.new('candle', 'POINT')
    L.energy = 2.2
    L.color = (1.0, 0.56, 0.24)
    L.shadow_soft_size = 0.01
    lo = bpy.data.objects.new('candle', L)
    lo.location = gl((-0.20, 0.26, 0.30))
    sc.collection.objects.link(lo)
    F = bpy.data.lights.new('fill', 'AREA')
    F.energy = 0.25
    F.color = (0.55, 0.62, 0.8)
    F.size = 1.0
    fo = bpy.data.objects.new('fill', F)
    fo.location = gl((0.6, 1.2, 0.4))
    fo.rotation_euler = (math.radians(30), math.radians(40), 0)
    sc.collection.objects.link(fo)
    sc.world = bpy.data.worlds.new('w')
    sc.world.color = (0.002, 0.002, 0.003)
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = 960, 640
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [x.identifier for x in type(sc.view_settings).bl_rna.properties['view_transform'].enum_items] else 'Filmic'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    for v in views:
        eye, at, lens = VIEWS[v]
        cam.location = gl(eye)
        look(cam, at)
        cam.data.lens = lens
        sc.render.filepath = os.path.join(out, 'tw_%s.png' % v)
        bpy.ops.render.render(write_still=True)
        print('render', sc.render.filepath)


main()
