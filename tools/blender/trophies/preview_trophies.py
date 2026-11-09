# Renders de comprobación (Cycles CPU) de trophies.glb a la luz de una vela.
# Uso:
#   blender --background --factory-startup --python preview_trophies.py -- <glb> <carpeta> [muestras] [vistas]
# vistas (por comas): overview, deer, others, neutral   (por defecto: overview,deer,others)
# La vela es una luz puntual cálida y pequeña a ~1 m de la pared; el relleno, una luz de
# ambiente fría muy tenue. La pared es de yeso claro para ver las sombras de las cuernas.
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import tr_util as U  # noqa: E402


def gl(v):
    """Punto glTF -> Blender."""
    return Vector((v[0], -v[2], v[1]))


def mat(name, color, rough=0.9, metal=0.0):
    m = bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def plaster():
    m = bpy.data.materials.new('plaster')
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 18.0
    noise.inputs['Detail'].default_value = 8.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (0.40, 0.36, 0.30, 1)
    ramp.color_ramp.elements[1].color = (0.52, 0.48, 0.41, 1)
    nt.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.15
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Roughness'].default_value = 0.95
    return m


def box(name, c_gl, size_gl, m):
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.name = name
    o.location = gl(c_gl)
    o.scale = (size_gl[0], size_gl[2], size_gl[1])
    o.data.materials.append(m)
    return o


def look(cam, target_gl):
    d = gl(target_gl) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    glb, outdir = a[0], a[1]
    samples = int(a[2]) if len(a) > 2 else 48
    views = a[3].split(',') if len(a) > 3 else ['overview', 'deer', 'others']
    os.makedirs(outdir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb)
    obs = {o.name: o for o in bpy.context.scene.objects if o.type == 'MESH'}
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 4
    try:
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 1.0
    world = bpy.data.worlds.new('w')
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = world.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.010, 0.014, 0.022, 1)      # relleno frío muy tenue
    bg.inputs['Strength'].default_value = 1.0
    # pared, zócalo y repisa
    wall = box('wall', (0, 1.5, -0.01), (5.0, 3.2, 0.02), plaster())
    floor = box('floor', (0, -0.01, 1.2), (5.0, 0.02, 2.6), mat('floor', (0.12, 0.08, 0.05), 0.8))
    shelf = box('shelf', (0.0, 0.0, 0.0), (0.40, 0.025, 0.22), mat('shelfwood', (0.10, 0.055, 0.03), 0.4))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    ld = bpy.data.lights.new('vela', 'POINT')
    ld.color = (1.0, 0.56, 0.24)
    ld.shadow_soft_size = 0.012
    candle = bpy.data.objects.new('vela', ld)
    sc.collection.objects.link(candle)

    def place(name, pos, yaw_deg=0.0):
        o = obs.get(name)
        if o is not None:
            o.location = gl(pos)
            o.rotation_mode = 'XYZ'
            o.rotation_euler = (0, 0, math.radians(yaw_deg))

    def shot(fname, cam_gl, target_gl, lens, candle_gl, power, res=(960, 720)):
        cam.location = gl(cam_gl)
        cam.data.lens = lens
        look(cam, target_gl)
        candle.location = gl(candle_gl)
        ld.energy = power
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.filepath = os.path.join(outdir, fname)
        bpy.ops.render.render(write_still=True)
        print('render ->', sc.render.filepath)

    if 'overview' in views or 'neutral' in views:
        # el despacho: ciervo en el centro, jabalí a la izquierda, corzo a la derecha y perdiz en la repisa
        place('deer_head', (0.0, 1.70, 0.0))
        place('boar_head', (-1.05, 1.55, 0.0))
        place('roe_antlers', (0.95, 1.70, 0.0))
        shelf.location = gl((0.95, 1.05, 0.11))
        place('partridge', (0.95, 1.0625, 0.11), -25)
        if 'overview' in views:
            shot('overview_candle.png', (0.0, 1.55, 3.1), (0.0, 1.75, 0.0), 30, (-0.30, 1.32, 1.05), 22.0)
        if 'neutral' in views:
            bg.inputs['Color'].default_value = (0.35, 0.35, 0.36, 1)
            shot('overview_neutral.png', (0.0, 1.55, 3.1), (0.0, 1.75, 0.0), 30, (-0.30, 1.32, 1.05), 4.0)
            bg.inputs['Color'].default_value = (0.010, 0.014, 0.022, 1)
    if 'deer' in views:
        place('deer_head', (0.0, 1.70, 0.0))
        place('boar_head', (-3.0, 1.55, 0.0))
        place('roe_antlers', (3.0, 1.70, 0.0))
        place('partridge', (3.0, 1.0, 0.11))
        shelf.location = gl((3.0, 0.95, 0.11))
        shot('deer_candle.png', (-0.35, 1.52, 1.55), (0.0, 1.86, 0.25), 32, (-0.22, 1.38, 1.02), 11.0, (800, 900))
    if 'others' in views:
        place('deer_head', (-4.0, 1.70, 0.0))
        place('boar_head', (-0.30, 1.55, 0.0))
        place('roe_antlers', (0.30, 1.72, 0.0))
        shelf.location = gl((0.30, 1.22, 0.11))
        place('partridge', (0.30, 1.2325, 0.11), -30)
        shot('boar_roe_partridge_candle.png', (0.05, 1.48, 1.60), (0.0, 1.50, 0.15), 30, (-0.20, 1.30, 1.00), 9.0, (900, 800))


if __name__ == '__main__':
    main()
