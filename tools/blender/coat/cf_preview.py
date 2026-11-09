# Escenas de prueba del figurante (EEVEE, no se exportan):
#   sil      silueta pura: negro sobre blanco (¿se lee como un hombre?)
#   dim      lejos, ojos a 1.6 m, solo la vela del jugador (muy tenue)
#   backlit  lejos, a contraluz contra una pared encalada iluminada de lado
#   candle   cerca (1.2 m) con la vela del jugador: tiene que verse que es un perchero
#   studio   luz neutra para revisar la forma
import os
import numpy as np
import bpy
from mathutils import Vector

from cr_mesh import gl2bl

WALL_Z = -0.55
SHOTS = [
    # nombre, modo, cámara, objetivo, focal (mm), resolución
    ('a_sil_front_4m', 'sil', (0.0, 1.6, 4.0), (0.0, 0.92, 0.0), 50, (960, 720)),
    ('b_sil_side_4m', 'sil', (4.0, 1.6, 0.05), (0.0, 0.92, 0.05), 50, (960, 720)),
    ('c_sil_34_6m', 'sil', (-4.24, 1.6, 4.24), (0.0, 0.92, 0.0), 50, (960, 720)),
    ('d_far4_dim', 'dim', (0.35, 1.6, 4.0), (0.0, 0.92, 0.0), 50, (960, 720)),
    ('e_far6_backlit', 'backlit', (-0.4, 1.6, 6.0), (0.0, 0.92, 0.0), 50, (960, 720)),
    ('f_far4_backlit_34', 'backlit', (2.4, 1.6, 3.2), (0.0, 0.92, 0.0), 50, (960, 720)),
    ('g_near12_candle', 'candle', (0.30, 1.55, 1.15), (0.0, 1.05, 0.0), 22, (720, 960)),
    ('h_studio_front', 'studio', (0.0, 1.15, 3.0), (0.0, 0.92, 0.0), 40, (720, 960)),
    ('i_studio_34', 'studio', (1.7, 1.45, 2.1), (0.0, 0.98, 0.02), 40, (720, 960)),
    ('j_studio_head', 'studio', (0.45, 1.78, 0.85), (0.0, 1.58, 0.02), 35, (960, 720)),
    ('k_studio_feet', 'studio', (0.55, 0.62, 0.95), (0.0, 0.20, 0.08), 35, (960, 720)),
    ('l_sil_upper_4m', 'sil', (0.0, 1.6, 4.0), (0.0, 1.42, 0.0), 120, (960, 720)),   # zoom de la cabeza a 4 m
]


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


def _black():
    m = bpy.data.materials.new('pv_black')
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    for nd in list(nt.nodes):
        nt.nodes.remove(nd)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (0.0, 0.0, 0.0, 1.0)
    em.inputs['Strength'].default_value = 0.0
    nt.links.new(em.outputs[0], out.inputs['Surface'])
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


def render_all(out_dir, names=None, samples=16):
    os.makedirs(out_dir, exist_ok=True)
    sc = bpy.context.scene
    vl = bpy.context.view_layer
    wall = _quad('pv_wall', [(-4, 0, WALL_Z), (4, 0, WALL_Z), (4, 2.7, WALL_Z), (-4, 2.7, WALL_Z)],
                 _mat('pv_lime', (0.62, 0.58, 0.50), 0.92))
    floor = _quad('pv_floor', [(-4, 0, WALL_Z), (-4, 0, 7.0), (4, 0, 7.0), (4, 0, WALL_Z)],
                  _mat('pv_clay', (0.20, 0.10, 0.065), 0.85))
    warm = (1.0, 0.55, 0.22)
    L = {
        'cand_far': _light('pv_cand_far', 'POINT', (0.6, 1.25, 3.65), 40.0, warm, 0.01),
        'cand_far6': _light('pv_cand_far6', 'POINT', (-0.15, 1.25, 5.65), 60.0, warm, 0.01),
        'cand_near': _light('pv_cand_near', 'POINT', (0.24, 1.20, 0.92), 6.0, warm, 0.01),
        'wall_wash': _light('pv_wall_wash', 'AREA', (1.3, 2.2, -0.2), 60.0, (1.0, 0.72, 0.45), 1.0,
                            target=(-0.6, 1.1, WALL_Z)),
        'key': _light('pv_key', 'AREA', (1.6, 2.6, 3.0), 400.0, (1.0, 1.0, 1.0), 2.0, target=(0.0, 1.1, 0.0)),
        'fill': _light('pv_fill', 'AREA', (-2.2, 1.4, 2.0), 120.0, (1.0, 1.0, 1.0), 1.5, target=(0.0, 1.0, 0.0)),
        'rim': _light('pv_rim', 'AREA', (0.6, 2.4, -0.45), 80.0, (1.0, 1.0, 1.0), 1.0, target=(0.0, 1.3, 0.0)),
    }
    use = {
        'sil': (),
        'dim': ('cand_far',),
        'backlit': ('wall_wash', 'cand_far6'),
        'candle': ('cand_near',),
        'studio': ('key', 'fill', 'rim'),
    }
    black = _black()
    cam = bpy.data.objects.new('pv_cam', bpy.data.cameras.new('pv_cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.engine = 'BLENDER_EEVEE'
    try:
        sc.eevee.taa_render_samples = samples
    except Exception:
        pass
    sc.render.film_transparent = False
    out = []
    for name, mode, pos, tgt, lens, res in SHOTS:
        if names and not any(name.startswith(n) for n in names):
            continue
        for k, ob in L.items():
            ob.hide_render = k not in use[mode]
        sil = mode == 'sil'
        wall.hide_render = sil
        floor.hide_render = sil
        vl.material_override = black if sil else None
        if sil:
            _world((1.0, 1.0, 1.0), 1.0)
            sc.view_settings.view_transform = 'Standard'
            sc.view_settings.exposure = 0.0
        else:
            sc.view_settings.view_transform = 'AgX'
            if mode == 'studio':
                _world((0.06, 0.06, 0.06), 1.0)
                sc.view_settings.exposure = 0.0
            else:
                _world((0.002, 0.0025, 0.004), 1.0)
                sc.view_settings.exposure = {'dim': 1.2, 'backlit': 0.6, 'candle': 1.5}[mode]
        if mode == 'backlit' and pos[2] < 5.0:     # el contraluz cercano usa la vela de 4 m
            L['cand_far6'].hide_render = True
            L['cand_far'].hide_render = False
        sc.render.resolution_x, sc.render.resolution_y = res
        sc.render.resolution_percentage = 100
        cam.data.lens = lens
        _look(cam, pos, tgt)
        path = os.path.join(out_dir, name + '.png')
        sc.render.filepath = path
        bpy.ops.render.render(write_still=True)
        out.append(path)
        print('[preview]', path)
    vl.material_override = None
    return out
