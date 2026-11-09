# Renders de comprobación del ratón (Cycles CPU) a partir de mouse.blend:
# primeros planos (frente, lado, arriba, 3/4 con vela) y fotogramas de algunas animaciones
# sobre un lavabo de porcelana (suelo + pared inclinada 20°).
# Uso:
#   blender --background --factory-startup --python tools/blender/mouse/preview_mouse.py -- \
#       [--blend tools/blender/mouse/mouse.blend] [--out tools/blender/mouse/previews] [--samples 40] [--only front,side]
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--blend", default=os.path.join(HERE, "mouse.blend"))
    ap.add_argument("--out", default=os.path.join(HERE, "previews"))
    ap.add_argument("--samples", type=int, default=40)
    ap.add_argument("--res", default="900x675")
    ap.add_argument("--only", default="")
    return ap.parse_args(argv)


def G(x, y, z):
    """glTF -> Blender."""
    return Vector((x, -z, y))


def mat(name, color, rough):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    return m


def quad(name, corners, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(c) for c in corners], [], [(0, 1, 2, 3)])
    me.materials.append(m)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def look(ob, pos, tgt):
    ob.location = pos
    ob.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()


def light(name, kind, pos, energy, color, size, tgt=None):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    if tgt is not None:
        look(ob, pos, tgt)
    else:
        ob.location = pos
    return ob


def main():
    a = parse_args()
    bpy.ops.wm.open_mainfile(filepath=a.blend)
    sc = bpy.context.scene
    os.makedirs(a.out, exist_ok=True)
    arm = bpy.data.objects["mouse_rig"]
    for o in bpy.data.objects:
        if o.name == "wall_helper":
            o.hide_render = True
    rx, ry = (int(v) for v in a.res.split("x"))
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = a.samples
    sc.cycles.max_bounces = 4
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = rx, ry
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 90
    sc.view_settings.view_transform = 'AgX'
    # lavabo: suelo y pared de porcelana
    porc = mat("pv_porcelain", (0.80, 0.80, 0.76), 0.12)
    quad("pv_floor", [G(-0.25, 0, -0.25), G(0.25, 0, -0.25), G(0.25, 0, 0.040), G(-0.25, 0, 0.040)], porc)
    t20 = math.tan(math.radians(20))
    wall = quad("pv_wall", [G(-0.25, 0, 0.040), G(0.25, 0, 0.040), G(0.25, 0.20, 0.040 + 0.20 * t20),
                            G(-0.25, 0.20, 0.040 + 0.20 * t20)], porc)
    w = sc.world or bpy.data.worlds.new("pv_world")
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    cam = bpy.data.objects.new("pv_cam", bpy.data.cameras.new("pv_cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.clip_start = 0.002
    key = light("pv_key", 'AREA', G(0.10, 0.22, 0.20), 5.5, (1.0, 0.98, 0.95), 0.25, G(0, 0.01, 0))
    fill = light("pv_fill", 'AREA', G(-0.25, 0.12, 0.05), 1.8, (0.92, 0.95, 1.0), 0.3, G(0, 0.01, 0))
    rim = light("pv_rim", 'AREA', G(0.0, 0.15, -0.25), 3.0, (1.0, 1.0, 1.0), 0.2, G(0, 0.015, 0))
    candle = light("pv_candle", 'POINT', G(0.09, 0.11, 0.13), 0.35, (1.0, 0.55, 0.22), 0.006)

    def setup(mode, show_wall, name=""):
        if name.startswith("07"):
            candle.location = G(0.08, 0.10, -0.06)
        else:
            candle.location = G(0.09, 0.11, 0.13)
        cn = mode == "candle"
        for l_ in (key, fill, rim):
            l_.hide_render = cn
        candle.hide_render = not cn
        bg.inputs[0].default_value = (0.004, 0.005, 0.008, 1) if cn else (0.35, 0.36, 0.38, 1)
        bg.inputs[1].default_value = 1.0
        sc.view_settings.exposure = 0.6 if cn else 0.0
        wall.hide_render = not show_wall

    def pose(action, t):
        arm.rotation_euler = (0, 0, 0)
        arm.location = (0, 0, 0)
        if action:
            arm.animation_data.action = bpy.data.actions[action]
            sc.frame_set(int(round(t * 60)))
        else:
            arm.animation_data.action = None
            for pb in arm.pose.bones:
                pb.matrix_basis = Matrix.Identity(4)
            sc.frame_set(0)

    shots = [
        # nombre, acción, t, modo, pared, cámara (glTF), objetivo (glTF), focal
        ("01_front", None, 0, "neutral", False, (0.012, 0.022, 0.135), (0.0, 0.014, 0.025), 85),
        ("02_side", None, 0, "neutral", False, (0.20, 0.03, -0.012), (0.0, 0.013, -0.012), 60),
        ("03_top", None, 0, "neutral", False, (0.0, 0.22, -0.005), (0.0, 0.0, -0.0049), 60),
        ("04_head_candle", None, 0, "candle", False, (0.055, 0.035, 0.085), (0.0, 0.013, 0.030), 80),
        ("05_rear", "rear", 0.40, "neutral", True, (0.20, 0.07, -0.03), (0.0, 0.032, 0.012), 55),
        ("06_scratch", "scratch", 0.15, "neutral", True, (0.17, 0.06, -0.03), (0.0, 0.034, 0.025), 55),
        ("07_scratch_candle", "scratch", 0.40, "candle", True, (0.12, 0.05, -0.04), (0.0, 0.040, 0.028), 55),
        ("08_hang", "hang", 0.30, "neutral", False, (0.15, 0.10, 0.06), (0.0, 0.06, 0.0), 55),
        ("09_dead", "dead", 0.0, "neutral", False, (0.06, 0.13, 0.09), (0.0, 0.0, -0.01), 60),
        ("10_bite", "bite", 0.17, "neutral", False, (0.045, 0.035, 0.12), (0.0, 0.020, 0.040), 70),
    ]
    only = set(a.only.split(",")) if a.only else None
    for name, action, t, mode, show_wall, cpos, ctgt, lens in shots:
        if only and not any(name.startswith(o) or o in name for o in only):
            continue
        setup(mode, show_wall, name)
        pose(action, t)
        if name.startswith("08_hang"):
            # como en el juego: girar el ratón para que cuelgue del punto de mordisco
            m = arm.data.bones["mouth"].head_local.copy()
            R = Matrix.Rotation(math.radians(-90), 4, 'X')
            Mx = Matrix.Translation(Vector((0, 0, 0.09))) @ R @ Matrix.Translation(-m)
            arm.matrix_world = Mx
        cam.data.lens = lens
        look(cam, G(*cpos), G(*ctgt))
        sc.render.filepath = os.path.join(a.out, name + ".jpg")
        bpy.ops.render.render(write_still=True)
        print("[preview]", sc.render.filepath, flush=True)


main()
