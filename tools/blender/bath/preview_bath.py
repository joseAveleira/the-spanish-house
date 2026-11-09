# Reimporta los .glb del baño en una escena limpia y hace renders de comprobación (Cycles CPU):
# luz neutra de estudio y luz de vela. No modifica los .glb.
# Uso:
#   blender --background --factory-startup --python tools/blender/bath/preview_bath.py -- \
#       [--only sink,toilet,wrench] [--out tools/blender/bath/previews] [--samples 24] [--hide toilet_lid,...]
import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
GLB_DIR = os.path.join(PROJECT, 'public', 'assets', 'blender')


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='sink,toilet,wrench')
    ap.add_argument('--out', default=os.path.join(HERE, 'previews'))
    ap.add_argument('--samples', type=int, default=24)
    ap.add_argument('--shots', default='')
    return ap.parse_args(argv)


def gl(p):
    p = np.asarray(p, np.float64)
    return Vector((p[0], -p[2], p[1]))


def mat(name, color, rough):
    m = bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    return m


def tiles_mat():
    """Azulejo blanco de 15x15 con juntas (solo para el render)."""
    m = bpy.data.materials.new('pv_tiles')
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Mortar Size'].default_value = 0.004
    br.inputs['Brick Width'].default_value = 0.15
    br.inputs['Row Height'].default_value = 0.15
    br.inputs['Color1'].default_value = (0.62, 0.62, 0.58, 1)
    br.inputs['Color2'].default_value = (0.58, 0.58, 0.54, 1)
    br.inputs['Mortar'].default_value = (0.22, 0.20, 0.17, 1)
    nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = 0.35
    return m


def quad(name, corners, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(gl(c)) for c in corners], [], [[0, 1, 2, 3]])
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def light(name, kind, pos, energy, color, size, target=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = gl(pos)
    if target is not None:
        ob.rotation_euler = (gl(target) - gl(pos)).to_track_quat('-Z', 'Y').to_euler()
    return ob


def setup(samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 6
    sc.cycles.glossy_bounces = 3
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('pv_world')
    sc.world = w
    cam = bpy.data.objects.new('pv_cam', bpy.data.cameras.new('pv_cam'))
    cam.data.clip_start = 0.01
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, cam


def lighting(sc, mode, key_pos, key_target, candle_pos):
    for ob in [o for o in sc.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(ob)
    bg = sc.world.node_tree.nodes['Background']
    if mode == 'candle':
        bg.inputs[0].default_value = (0.004, 0.005, 0.008, 1)
        bg.inputs[1].default_value = 1.0
        light('pv_candle', 'POINT', candle_pos, 1.6, (1.0, 0.55, 0.22), 0.012)
        sc.view_settings.exposure = 1.3
    else:
        bg.inputs[0].default_value = (0.05, 0.05, 0.05, 1)
        bg.inputs[1].default_value = 1.0
        k = np.asarray(key_pos, float)
        d2 = float(np.sum((k - np.asarray(key_target, float)) ** 2)) / 2.0 ** 2      # energía según la distancia
        light('pv_key', 'AREA', key_pos, 120.0 * d2, (1.0, 0.97, 0.92), 1.2 * math.sqrt(d2), key_target)
        fill = (-k[0] * 1.2, k[1] * 0.8, k[2] * 0.9)
        light('pv_fill', 'AREA', fill, 35.0 * d2, (0.92, 0.95, 1.0), 1.0 * math.sqrt(d2), key_target)
        sc.view_settings.exposure = 0.0


def shoot(sc, cam, out, name, pos, target, lens, res=(960, 720)):
    cam.location = gl(pos)
    cam.rotation_euler = (gl(target) - gl(pos)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    path = os.path.join(out, name + '.png')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('[preview]', path, flush=True)


def import_glb(name):
    bpy.ops.import_scene.gltf(filepath=os.path.join(GLB_DIR, name + '.glb'))
    bpy.context.view_layer.update()


def want(args, shot):
    return not args.shots or shot in args.shots.split(',')


def sink(args):
    sc, cam = setup(args.samples)
    import_glb('bath_sink')
    quad('pv_wall', [(-1.5, 0, -0.2152), (1.5, 0, -0.2152), (1.5, 2.6, -0.2152), (-1.5, 2.6, -0.2152)], tiles_mat())
    quad('pv_floor', [(-1.5, 0, -0.2152), (-1.5, 0, 2.5), (1.5, 0, 2.5), (1.5, 0, -0.2152)], mat('pv_floor', (0.20, 0.11, 0.07), 0.8))
    lighting(sc, 'neutral', (0.9, 1.9, 1.4), (0.0, 0.75, 0.0), None)
    if want(args, 'sink_34'):
        shoot(sc, cam, args.out, 'sink_34', (0.95, 1.30, 1.25), (0.0, 0.58, 0.0), 38, (720, 960))
    if want(args, 'sink_basin'):
        shoot(sc, cam, args.out, 'sink_basin', (0.02, 1.32, 0.40), (0.0, 0.70, 0.0), 34)
    if want(args, 'sink_taps'):
        shoot(sc, cam, args.out, 'sink_taps', (0.20, 1.03, 0.16), (0.0, 0.875, -0.13), 50)
    lighting(sc, 'candle', None, None, (-0.18, 1.12, 0.38))
    if want(args, 'sink_candle'):
        shoot(sc, cam, args.out, 'sink_candle', (0.05, 1.55, 0.62), (0.0, 0.70, -0.02), 40)


def toilet(args):
    sc, cam = setup(args.samples)
    import_glb('bath_toilet')
    quad('pv_wall', [(-1.5, 0, -0.0005), (1.5, 0, -0.0005), (1.5, 2.6, -0.0005), (-1.5, 2.6, -0.0005)], tiles_mat())
    quad('pv_floor', [(-1.5, 0, -0.0005), (-1.5, 0, 2.5), (1.5, 0, 2.5), (1.5, 0, -0.0005)], mat('pv_floor', (0.20, 0.11, 0.07), 0.8))
    lighting(sc, 'neutral', (1.2, 2.2, 1.8), (0.0, 1.0, 0.2), None)
    if want(args, 'toilet_34'):
        shoot(sc, cam, args.out, 'toilet_34', (1.45, 1.35, 2.05), (0.05, 1.05, 0.12), 30, (720, 960))
    if want(args, 'toilet_low'):
        shoot(sc, cam, args.out, 'toilet_low', (0.75, 0.80, 1.05), (0.0, 0.32, 0.28), 38)
    if want(args, 'toilet_cistern'):
        shoot(sc, cam, args.out, 'toilet_cistern', (0.55, 1.45, 0.95), (0.05, 1.90, 0.10), 40)
    if want(args, 'toilet_open'):
        for n in ('toilet_lid', 'toilet_seat'):
            ob = bpy.data.objects.get(n)
            if ob:
                ob.hide_render = True
        shoot(sc, cam, args.out, 'toilet_open', (0.12, 1.15, 0.78), (0.0, 0.25, 0.33), 36)
        for n in ('toilet_lid', 'toilet_seat'):
            ob = bpy.data.objects.get(n)
            if ob:
                ob.hide_render = False
    lighting(sc, 'candle', None, None, (0.32, 1.05, 0.80))
    if want(args, 'toilet_candle'):
        shoot(sc, cam, args.out, 'toilet_candle', (0.55, 1.45, 1.55), (0.02, 0.95, 0.15), 30, (720, 960))


def wrench(args):
    sc, cam = setup(args.samples)
    import_glb('wrench')
    root = bpy.data.objects.get('wrench')
    # tumbada sobre una baldosa de barro: cara plana hacia arriba (giro de 90° sobre Z en glTF)
    root.rotation_mode = 'XYZ'
    root.rotation_euler = (0.0, -1.5708, 0.0)
    root.location = gl((0.0, 0.0072, 0.0))
    quad('pv_floor', [(-1, 0, -1), (-1, 0, 1), (1, 0, 1), (1, 0, -1)], mat('pv_floor', (0.24, 0.13, 0.08), 0.75))
    lighting(sc, 'neutral', (0.35, 0.65, 0.45), (0.0, 0.0, -0.06), None)
    if want(args, 'wrench_close'):
        shoot(sc, cam, args.out, 'wrench_close', (0.16, 0.30, 0.20), (0.0, 0.0, -0.06), 45)
    if want(args, 'wrench_head'):
        shoot(sc, cam, args.out, 'wrench_head', (0.06, 0.16, -0.06), (0.0, 0.0, -0.165), 60)
    lighting(sc, 'candle', None, None, (0.20, 0.32, 0.12))
    if want(args, 'wrench_candle'):
        shoot(sc, cam, args.out, 'wrench_candle', (0.10, 0.42, 0.30), (0.0, 0.0, -0.07), 40)


def main():
    args = parse_args()
    os.makedirs(args.out, exist_ok=True)
    only = args.only.split(',')
    if 'sink' in only:
        sink(args)
    if 'toilet' in only:
        toilet(args)
    if 'wrench' in only:
        wrench(args)


main()
