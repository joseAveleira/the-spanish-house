# Renders de comprobación (Cycles CPU) importando los GLB exportados (lo mismo que verá el juego).
# Luz de vela cálida a ~1 m y un relleno frío muy tenue. Plano de suelo oscuro; pared con agujero
# para 'emerge' y para el brazo.
# Uso:
#   blender --background --factory-startup --python tools/blender/crawler/preview_crawler.py -- \
#       --out <carpeta> [--samples 48] [--only crawl,lunge,emerge,arm,face]
import argparse
import json
import math
import os
import sys

import bpy
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
ASSETS = os.path.join(ROOT, "public", "assets", "blender")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(HERE, "previews"))
    ap.add_argument("--samples", type=int, default=48)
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


def box(name, c, half, m):
    bpy.ops.mesh.primitive_cube_add(location=c)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = half
    ob.data.materials.append(m)
    return ob


def look(ob, pos, tgt):
    ob.location = pos
    ob.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()


def light(name, kind, pos, energy, color, size):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    ob = bpy.data.objects.new(name, ld)
    bpy.context.scene.collection.objects.link(ob)
    ob.location = pos
    return ob


ACTS = {}


def import_glb(path):
    before = set(bpy.data.objects)
    acts0 = set(bpy.data.actions)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == 'ARMATURE')
    ACTS[arm.name] = [a for a in bpy.data.actions if a not in acts0]
    return arm, new


def set_action(arm, name, t):
    mine = ACTS.get(arm.name, list(bpy.data.actions))
    act = next((a for a in mine if a.name == name), None) or next(a for a in mine if a.name.startswith(name))
    if arm.animation_data is None:
        arm.animation_data_create()
    arm.animation_data.action = act
    try:
        arm.animation_data.action_slot = act.slots[0]
    except Exception:
        pass
    bpy.context.scene.frame_set(int(round(t * 60)))


def wall_with_hole(name, z_face, thick, hole_w, hole_h, m, width=2.4, height=1.6):
    """Pared perpendicular a Z (cara hacia +Z en z_face) con un agujero al ras del suelo en x=0."""
    parts = []
    zc = z_face - thick / 2
    side_w = (width - hole_w) / 2
    for s in (1, -1):
        parts.append(box(name + "_s%d" % s, G(s * (hole_w / 2 + side_w / 2), height / 2, zc), (side_w / 2, thick / 2, height / 2), m))
    parts.append(box(name + "_top", G(0, hole_h + (height - hole_h) / 2, zc), (hole_w / 2, thick / 2, (height - hole_h) / 2), m))
    return parts


def main():
    a = parse_args()
    a.out = os.path.abspath(a.out)
    os.makedirs(a.out, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    rx, ry = (int(v) for v in a.res.split("x"))
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = a.samples
    sc.cycles.max_bounces = 4
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = rx, ry
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 90
    sc.view_settings.view_transform = 'AgX'
    sc.render.fps = 60
    meta = json.load(open(os.path.join(ASSETS, "crawler.meta.json"), encoding="utf-8"))
    floor_m = mat("pv_floor", (0.10, 0.085, 0.07), 0.85)
    wall_m = mat("pv_wall", (0.42, 0.38, 0.33), 0.92)
    bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 0, 0))
    bpy.context.active_object.data.materials.append(floor_m)
    w = bpy.data.worlds.new("pv_world")
    sc.world = w
    try:
        w.use_nodes = True
    except Exception:
        pass
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs[0].default_value = (0.0015, 0.002, 0.003, 1)
    cam = bpy.data.objects.new("pv_cam", bpy.data.cameras.new("pv_cam"))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.clip_start = 0.02
    candle = light("pv_candle", 'POINT', G(0, 1, 1), 6.0, (1.0, 0.52, 0.20), 0.012)
    fill = light("pv_fill", 'AREA', G(-2.0, 2.5, 1.0), 4.0, (0.55, 0.65, 1.0), 2.0)
    fill.rotation_euler = (math.radians(60), 0, math.radians(-60))
    sc.view_settings.exposure = 1.6

    arm, objs = import_glb(os.path.join(ASSETS, "crawler.glb"))
    arm_c = None
    only = set(a.only.split(",")) if a.only else None

    def shot(name, action, t, cam_pos, cam_tgt, lens, candle_pos, rm=(0.0, 0.0), extra=None, energy=6.0):
        if only and not any(o in name for o in only):
            return
        arm.location = G(rm[0], 0, rm[1])
        set_action(arm, action, t)
        candle.location = G(*candle_pos)
        candle.data.energy = energy
        cam.data.lens = lens
        look(cam, G(*cam_pos), G(*cam_tgt))
        sc.render.filepath = os.path.join(a.out, name + ".jpg")
        bpy.ops.render.render(write_still=True)
        print("[preview]", sc.render.filepath, flush=True)

    def rm_at(clip, t):
        cur = meta["root_motion"][clip].get("curve_t_x_z")
        if not cur:
            return (0.0, 0.0)
        best = min(cur, key=lambda r: abs(r[0] - t))
        return (best[1], best[2])

    # 1) arrastre a mitad de ciclo, desde los ojos de alguien de pie a 2 m
    shot("01_crawl_eye2m", "crawl", 0.8, (0.25, 1.62, 2.35), (0.0, 0.18, 0.25), 40, (-0.25, 1.05, 1.15))
    # 2) salto a la cara (final del salto), desde los ojos del jugador a ~1,1 m de la raíz final
    rmL = rm_at("lunge", 0.5)
    shot("02_lunge", "lunge", 0.48, (0.10, 1.60, 1.0 + 1.15), (0.0, 1.05, 1.0 + 0.25), 35, (-0.30, 1.10, 1.0 + 0.95), rm=rmL)
    # 3) salida del agujero
    if not only or any("emerge" in o for o in only):
        W0 = meta["emerge_wall"]["wall_face_z_at_t0"]
        hole = meta["emerge_wall"]["hole_assumed"]
        parts = wall_with_hole("pv_wall", W0, hole["wall_thickness"], hole["width"], hole["height"], wall_m)
        t = 1.15
        rme = rm_at("emerge", t)
        shot("03_emerge", "emerge", t, (0.9, 1.55, W0 + 1.6), (0.0, 0.25, W0 + 0.05), 35, (0.10, 0.95, W0 + 1.0), rm=rme)
        for p_ in parts:
            bpy.data.objects.remove(p_, do_unlink=True)
    # 5) primer plano de la cara (quieta), luz de vela baja
    shot("05_face_close", "idle_prone", 0.0, (0.05, 0.36, 1.05), (0.0, 0.28, 0.40), 60, (0.25, 0.55, 0.95), energy=3.0)
    shot("06_death", "death", 1.5, (1.4, 1.3, 1.4), (0.0, 0.08, 0.0), 35, (0.6, 0.9, 0.9))
    # 7) vista neutra desde atrás y arriba (comprobar velo, lazo y espalda del vestido)
    if not only or any("back" in o for o in only):
        key = light("pv_key", 'AREA', G(0.8, 2.2, -1.2), 120.0, (1.0, 0.97, 0.92), 1.5)
        key.rotation_euler = (math.radians(35), 0, math.radians(150))
        bg.inputs[0].default_value = (0.05, 0.05, 0.055, 1)
        shot("07_back_neutral", "crawl", 0.8, (0.9, 1.3, -1.3), (0.0, 0.12, 0.05), 35, (0.0, 1.5, 0.0), energy=0.0)
        bpy.data.objects.remove(key, do_unlink=True)
        bg.inputs[0].default_value = (0.0015, 0.002, 0.003, 1)
    # 4) brazo agarrando la muñeca
    arm_path = os.path.join(ASSETS, "crawler_arm.glb")
    if os.path.exists(arm_path) and (not only or any("arm" in o for o in only)):
        for o in objs:
            o.hide_render = True
        am = meta.get("arm", {})
        arm2, objs2 = import_glb(arm_path)
        gc = am.get("grab_center", [0, 0, 0.42])
        wz = am.get("wall_face_z", 0.22)
        # pared del armario con agujero (el brazo sale por +Z) a media altura
        base_y = 1.10
        arm2.location = G(0, base_y, 0)
        parts = []
        for s in (1, -1):
            parts.append(box("pv_w%d" % s, G(s * 0.35, base_y, wz - 0.01), (0.27, 0.01, 0.4), wall_m))
        parts.append(box("pv_wt", G(0, base_y + 0.27, wz - 0.01), (0.08, 0.01, 0.20), wall_m))
        parts.append(box("pv_wb", G(0, base_y - 0.27, wz - 0.01), (0.08, 0.01, 0.20), wall_m))
        # muñeca del jugador: cilindro a lo largo de X
        bpy.ops.mesh.primitive_cylinder_add(radius=am.get("grab_radius", 0.03), depth=0.30,
                                            location=G(gc[0], base_y + gc[1], gc[2]), rotation=(0, math.radians(90), 0))
        cyl = bpy.context.active_object
        cyl.data.materials.append(mat("pv_wrist", (0.55, 0.42, 0.34), 0.6))
        set_action(arm2, "grab", 0.2)
        candle.location = G(-0.25, base_y + 0.15, 0.85)
        candle.data.energy = 4.0
        cam.data.lens = 38
        look(cam, G(0.32, base_y + 0.30, 0.95), G(0.0, base_y, 0.36))
        sc.render.filepath = os.path.join(a.out, "04_arm_grab.jpg")
        bpy.ops.render.render(write_still=True)
        print("[preview]", sc.render.filepath, flush=True)
        set_action(arm2, "emerge", 0.18)
        sc.render.filepath = os.path.join(a.out, "04b_arm_emerge.jpg")
        bpy.ops.render.render(write_still=True)


main()
