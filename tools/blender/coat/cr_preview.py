# Escena de previsualización (Cycles CPU): pared encalada, suelo de barro,
# luz de vela cálida y tenue o luz neutra de estudio. No se exporta.
import os
import numpy as np
import bpy
from mathutils import Vector

from cr_mesh import gl2bl


def _mat(name, color, rough):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    return m


def _quad(name, corners, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(gl2bl(np.array(corners)).tolist(), [], [[0, 1, 2, 3]])
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def _look(ob, pos, target):
    p = Vector(gl2bl(np.array(pos, float)).tolist())
    t = Vector(gl2bl(np.array(target, float)).tolist())
    ob.location = p
    ob.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()


def _light(name, kind, pos, energy, color, size=0.02, target=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    if target is not None:
        _look(ob, pos, target)
    else:
        ob.location = Vector(gl2bl(np.array(pos, float)).tolist())
    return ob


def _world(color, strength):
    sc = bpy.context.scene
    w = sc.world or bpy.data.worlds.new('pv_world')
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (*color, 1.0)
    bg.inputs[1].default_value = strength


def render_all(out_dir, samples=32):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    _quad('pv_wall', [(-1.6, 0, -0.0005), (1.6, 0, -0.0005), (1.6, 2.7, -0.0005), (-1.6, 2.7, -0.0005)],
          _mat('pv_lime', (0.60, 0.56, 0.48), 0.92))
    _quad('pv_floor', [(-1.6, 0, 0), (-1.6, 0, 2.6), (1.6, 0, 2.6), (1.6, 0, 0)],
          _mat('pv_clay', (0.20, 0.10, 0.065), 0.85))
    candle = _light('pv_candle', 'POINT', (-0.25, 1.05, 1.15), 2.2, (1.0, 0.55, 0.22), 0.012)
    moon = _light('pv_moon', 'AREA', (1.6, 1.9, 1.2), 2.0, (0.55, 0.65, 1.0), 0.6, target=(0.2, 1.2, 0.0))
    key = _light('pv_key', 'AREA', (0.6, 2.3, 2.6), 260.0, (1.0, 1.0, 1.0), 1.6, target=(0.0, 1.2, 0.0))
    fill = _light('pv_fill', 'AREA', (-1.8, 1.3, 1.6), 60.0, (1.0, 1.0, 1.0), 1.2, target=(0.0, 1.1, 0.0))
    cam = bpy.data.objects.new('pv_cam', bpy.data.cameras.new('pv_cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 4
    sc.cycles.diffuse_bounces = 2
    sc.cycles.glossy_bounces = 2
    sc.render.film_transparent = False
    try:
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    shots = [
        # nombre, modo, posición cámara, objetivo, focal, resolución
        ('01_candle_front', 'candle', (-0.05, 1.10, 3.2), (-0.05, 0.95, 0.0), 50, (720, 960)),
        ('02_neutral_front', 'neutral', (-0.05, 1.10, 3.2), (-0.05, 0.95, 0.0), 50, (720, 960)),
        ('03_neutral_34', 'neutral', (1.45, 1.50, 1.55), (0.22, 1.22, 0.04), 42, (720, 960)),
        ('04_neutral_top', 'neutral', (-0.02, 1.86, 0.95), (0.0, 1.66, 0.03), 32, (960, 640)),
        ('05_neutral_side', 'neutral', (1.75, 1.30, 0.62), (0.15, 1.15, 0.05), 38, (720, 960)),
    ]
    out = []
    for name, mode, pos, tgt, lens, res in shots:
        cn = mode == 'candle'
        candle.hide_render = not cn
        moon.hide_render = not cn
        key.hide_render = cn
        fill.hide_render = cn
        _world((0.004, 0.005, 0.008) if cn else (0.05, 0.05, 0.05), 1.0)
        sc.view_settings.exposure = 1.2 if cn else 0.0
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.resolution_percentage = 100
        cam.data.lens = lens
        _look(cam, pos, tgt)
        path = os.path.join(out_dir, name + '.png')
        sc.render.filepath = path
        try:
            bpy.ops.render.render(write_still=True)
        except Exception as e:   # sin denoiser en esta plataforma
            print('[preview] reintento sin denoise:', e)
            sc.cycles.use_denoising = False
            bpy.ops.render.render(write_still=True)
        out.append(path)
        print('[preview]', path)
    return out
