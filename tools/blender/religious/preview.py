# Render de comprobación (Cycles CPU) de un .glb: luz de vela cálida y luz neutra.
# Uso:
#   blender --background --factory-startup --python preview.py -- <glb> <carpeta> <corpus|virgin> [muestras]
# Genera <nombre>_candle.png, <nombre>_neutral.png y <nombre>_detail.png
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import blutil as bu  # noqa: E402


def mat(name, color, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    return m


def box(name, c_gl, size_gl, m):
    """Caja en coordenadas glTF (centro y tamaño)."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.active_object
    o.name = name
    x, y, z = c_gl
    sx, sy, sz = size_gl
    o.location = (x, -z, y)
    o.scale = (sx, sz, sy)
    o.data.materials.append(m)
    return o


def props(kind):
    wood = mat('wood', (0.045, 0.024, 0.012), 0.55)
    if kind == 'corpus':
        velvet = mat('velvet', (0.20, 0.012, 0.015), 1.0)
        box('cross_v', (0, -0.13, -0.0120), (0.0355, 0.50, 0.023), wood)
        box('cross_h', (0, 0.0, -0.011), (0.30, 0.036, 0.022), wood)
        box('board', (0, -0.10, -0.032), (0.42, 0.62, 0.02), velvet)
    else:
        bpy.ops.mesh.primitive_cylinder_add(radius=0.115, depth=0.02, vertices=64, location=(0, 0, -0.01))
        bpy.context.active_object.data.materials.append(wood)
        box('wall', (0, 0.2, -0.30), (1.2, 0.8, 0.02), mat('wall', (0.30, 0.27, 0.22), 0.95))


def look_at(cam, target):
    d = Vector(target) - cam.location
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def main():
    a = sys.argv[sys.argv.index('--') + 1:]
    glb, outdir, kind = a[0], a[1], a[2]
    samples = int(a[3]) if len(a) > 3 else 32
    os.makedirs(outdir, exist_ok=True)
    name = os.path.splitext(os.path.basename(glb))[0]
    bu.reset()
    bpy.ops.import_scene.gltf(filepath=glb)
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    import numpy as np
    P = np.concatenate([bu.mesh_arrays(o, True)[0] for o in objs])   # ya en glTF
    lo, hi = P.min(0), P.max(0)
    ctr = (lo + hi) / 2
    props(kind)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        sc.cycles.use_denoising = False
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes['Background']

    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 85
    size = hi - lo
    c_bl = Vector((ctr[0], -ctr[2], ctr[1]))

    def place_cam(target_gl, extent, yaw=0.0, pitch=4.0):
        t = Vector((target_gl[0], -target_gl[2], target_gl[1]))
        dist = (extent * 0.62) / math.tan(math.atan(18 / 85))
        yw, pt = math.radians(yaw), math.radians(pitch)
        cam.location = t + Vector((math.sin(yw) * dist * math.cos(pt), -math.cos(yw) * dist * math.cos(pt),
                                   math.sin(pt) * dist))
        look_at(cam, t)

    def light(kind_l, loc_gl, color, power, size_l=0.02):
        ld = bpy.data.lights.new(kind_l, kind_l)
        ld.color = color
        ld.energy = power
        if kind_l == 'AREA':
            ld.size = size_l
        else:
            ld.shadow_soft_size = size_l
        lo_ = bpy.data.objects.new(kind_l, ld)
        sc.collection.objects.link(lo_)
        lo_.location = (loc_gl[0], -loc_gl[2], loc_gl[1])
        if kind_l == 'AREA':
            look_at(lo_, c_bl)
        return lo_

    def clear_lights():
        for o in [o for o in sc.objects if o.type == 'LIGHT']:
            bpy.data.objects.remove(o, do_unlink=True)

    H = max(size[1], size[0] * 0.8)
    # 1) vela: baja, delante y a un lado, cálida y tenue
    clear_lights()
    bg.inputs['Color'].default_value = (0.004, 0.0035, 0.003, 1)
    if kind == 'corpus':
        light('POINT', (ctr[0] + 0.08, lo[1] - 0.10, 0.22), (1.0, 0.58, 0.28), 2.5, 0.012)
    else:
        light('POINT', (ctr[0] - 0.12, lo[1] + 0.06, 0.30), (1.0, 0.58, 0.28), 1.6, 0.010)
    sc.render.resolution_x, sc.render.resolution_y = 720, 900
    place_cam(ctr, H, pitch=(-5 if kind == 'corpus' else 8))
    sc.render.filepath = os.path.join(outdir, name + '_candle.png')
    bpy.ops.render.render(write_still=True)
    # 2) neutra: ventana grande arriba a la izquierda + relleno
    clear_lights()
    bg.inputs['Color'].default_value = (0.03, 0.03, 0.03, 1)
    light('AREA', (ctr[0] - 0.35, ctr[1] + 0.35, 0.60), (1, 1, 1), 18.0, 0.35)
    light('AREA', (ctr[0] + 0.45, ctr[1] - 0.05, 0.40), (1, 1, 1), 5.0, 0.40)
    place_cam(ctr, H, yaw=-12, pitch=(-5 if kind == 'corpus' else 8))
    sc.render.filepath = os.path.join(outdir, name + '_neutral.png')
    bpy.ops.render.render(write_still=True)
    # 3) detalle de la cabeza (misma luz neutra)
    sc.render.resolution_x, sc.render.resolution_y = 640, 640
    if kind == 'corpus':
        tgt = (ctr[0] - 0.01, hi[1] - 0.035, ctr[2])
        ext = 0.09
    else:
        tgt = (ctr[0], hi[1] - 0.075, ctr[2])
        ext = 0.10
    place_cam(tgt, ext, yaw=-8, pitch=(-6 if kind == 'corpus' else 6))
    sc.render.filepath = os.path.join(outdir, name + '_detail.png')
    bpy.ops.render.render(write_still=True)
    print('previews ->', outdir)


if __name__ == '__main__':
    main()
