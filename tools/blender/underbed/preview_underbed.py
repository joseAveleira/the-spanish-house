# Renders de comprobación de la cabeza (Cycles, CPU) importando el GLB exportado: tumbada en una
# tarima oscura, bajo el somier, con una vela a la altura de quien se agacha a mirar.
# Uso:
#   blender --background --factory-startup --python tools/blender/underbed/preview_underbed.py -- \
#       --out <carpeta> [--samples 40] [--glb public/assets/blender/underbed_head.glb]
import argparse
import math
import os
import sys

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--samples", type=int, default=40)
    ap.add_argument("--glb", default=os.path.join(ROOT, "public", "assets", "blender", "underbed_head.glb"))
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


def box(name, c, half, m):
    bpy.ops.mesh.primitive_cube_add(location=c)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = half
    ob.data.materials.append(m)
    return ob


def main():
    a = parse_args()
    os.makedirs(a.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = a.samples
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = 900, 675
    sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new("w")
    sc.world = w
    try:
        w.use_nodes = True
        w.node_tree.nodes["Background"].inputs[0].default_value = (0.002, 0.002, 0.003, 1)
    except Exception:
        pass
    bpy.ops.import_scene.gltf(filepath=a.glb)
    # tarima, somier por encima y el bajo de la colcha delante (de 16 cm del suelo para arriba)
    wood = mat("floor", (0.09, 0.055, 0.035), 0.7)
    box("floor", G(0, -0.01, 0), (1.5, 1.5, 0.01), wood)
    dark = mat("under", (0.03, 0.025, 0.02), 0.9)
    box("slats", G(0, 0.42, -0.1), (1.0, 0.45, 0.01), dark)
    cloth = mat("cloth", (0.25, 0.04, 0.04), 0.9)
    box("hem", G(0, 0.36, 0.22), (1.0, 0.003, 0.20), cloth)
    # la vela de quien mira (cálida, pequeña) y la cámara
    ld = bpy.data.lights.new("candle", 'POINT')
    ld.energy = 2.2
    ld.color = (1.0, 0.62, 0.32)
    ld.shadow_soft_size = 0.012
    lo = bpy.data.objects.new("candle", ld)
    sc.collection.objects.link(lo)
    cam_d = bpy.data.cameras.new("cam")
    cam_d.lens = 32
    cam = bpy.data.objects.new("cam", cam_d)
    sc.collection.objects.link(cam)
    sc.camera = cam
    shots = {
        "under_low": ((0.0, 0.26, 0.85), (0.0, 0.07, 0.0), (0.18, 0.22, 0.7)),
        "under_side": ((0.35, 0.24, 0.75), (0.0, 0.07, 0.0), (0.45, 0.2, 0.62)),
        "face_close": ((0.0, 0.12, 0.32), (0.0, 0.07, 0.0), (0.12, 0.16, 0.28)),
        "top": ((0.0, 0.55, 0.30), (0.0, 0.05, 0.0), (0.15, 0.5, 0.35)),
    }
    for name, (cp, tp, lp) in shots.items():
        cam.location = G(*cp)
        cam.rotation_euler = (G(*tp) - G(*cp)).to_track_quat('-Z', 'Y').to_euler()
        lo.location = G(*lp)
        bpy.data.objects["hem"].hide_render = name in ("face_close", "top")
        bpy.data.objects["slats"].hide_render = name == "top"
        sc.render.filepath = os.path.join(a.out, name + ".png")
        bpy.ops.render.render(write_still=True)
        print("[preview]", sc.render.filepath, flush=True)


if __name__ == "__main__":
    main()
