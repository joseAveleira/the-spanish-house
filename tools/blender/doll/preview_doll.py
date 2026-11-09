# Valida el GLB (reimportándolo en una escena limpia) y hace renders de prueba con Cycles.
# Uso:
#   blender --background --factory-startup --python tools/blender/doll/preview_doll.py -- \
#       --glb public/assets/blender/doll.glb --out <carpeta> [--samples 40] [--res 820] [--only stats]
import argparse
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--glb", default=os.path.join(ROOT, "public", "assets", "blender", "doll.glb"))
    ap.add_argument("--out", default=os.path.join(HERE, "previews"))
    ap.add_argument("--samples", type=int, default=40)
    ap.add_argument("--res", type=int, default=820)
    ap.add_argument("--only", default="")
    ap.add_argument("--extra", action="store_true", help="primeros planos de manos, pies y bajos")
    return ap.parse_args(argv)


def stats():
    print("=== nodos ===")
    for ob in bpy.data.objects:
        par = ob.parent.name if ob.parent else "-"
        loc = ob.matrix_world.translation
        print("  %-12s tipo=%-6s padre=%-6s pos_glTF=(%.4f, %.4f, %.4f)" % (ob.name, ob.type, par, loc.x, loc.z, -loc.y))
    print("=== mallas ===")
    tot = 0
    allv = []
    for ob in bpy.data.objects:
        if ob.type != 'MESH':
            continue
        me = ob.data
        me.calc_loop_triangles()
        per = {}
        for t in me.loop_triangles:
            mn = me.materials[t.material_index].name if me.materials else "-"
            per[mn] = per.get(mn, 0) + 1
        n = len(me.loop_triangles)
        tot += n
        m = np.array(ob.matrix_world)
        v = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", v)
        v = v.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
        allv.append(v)
        print("  %-12s tris=%d verts=%d colores=%s uv=%s" % (ob.name, n, len(me.vertices), [c.name for c in me.color_attributes], [u.name for u in me.uv_layers]))
        for k_, c in per.items():
            print("      material %-16s %d tris" % (k_, c))
    v = np.vstack(allv)
    g = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)   # ejes glTF
    print("=== total triángulos: %d ===" % tot)
    print("bbox glTF min (%.4f, %.4f, %.4f) max (%.4f, %.4f, %.4f) tamaño (%.4f, %.4f, %.4f)" % (*g.min(0), *g.max(0), *(g.max(0) - g.min(0))))
    print("=== materiales ===")
    for m in bpy.data.materials:
        imgs = [n.image.name for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image] if m.node_tree else []
        print("  %-16s blend=%s doble_cara=%s imágenes=%s" % (m.name, getattr(m, "surface_render_method", "?"), not m.use_backface_culling, imgs))
    print("=== imágenes ===")
    for im in bpy.data.images:
        if im.size[0]:
            print("  %-28s %dx%d" % (im.name, im.size[0], im.size[1]))


def yaw_check():
    """Gira la cabeza sobre su pivote y cuenta solapes con el cuerpo (sin contar el cuello)."""
    from mathutils import Matrix
    from mathutils.bvhtree import BVHTree
    head, body = bpy.data.objects.get("doll_head"), bpy.data.objects.get("doll_body")
    if not head or not body:
        print("yaw_check: faltan nodos")
        return
    bv = [body.matrix_world @ v.co for v in body.data.vertices]
    bb = BVHTree.FromPolygons(bv, [tuple(p.vertices) for p in body.data.polygons])
    piv = head.matrix_world.translation.copy()
    hv0 = [head.matrix_world @ v.co for v in head.data.vertices]

    polys = list(head.data.polygons)
    mats = [head.data.materials[p.material_index].name for p in polys]
    print("=== giro de cabeza (pivote glTF y=%.4f) ===" % piv.z)
    print("  (el cuello, por debajo del pivote, entra a propósito en el cuello del vestido)")
    for yaw in (-80, -55, -30, 0, 30, 55, 80):
        R = Matrix.Rotation(math.radians(yaw), 3, 'Z')
        hv = [piv + R @ (v - piv) for v in hv0]
        pairs = BVHTree.FromPolygons(hv, [tuple(p.vertices) for p in polys]).overlap(bb)
        hair = sum(1 for h, _ in pairs if mats[h] != "doll_porcelain")
        above = sum(1 for h, _ in pairs if mats[h] == "doll_porcelain" and min(hv[i].z for i in polys[h].vertices) > piv.z)
        neck = len(pairs) - hair - above
        print("  yaw %+4d°: pelo/ojos=%d  piel sobre pivote=%d  cuello (esperado)=%d" % (yaw, hair, above, neck))


def mat(name, color, rough=0.8):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = color
    b.inputs["Roughness"].default_value = rough
    return m


def crochet_mat():
    """Colcha de ganchillo blanca (procedural, solo para el render)."""
    m = bpy.data.materials.new("crochet")
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes.get("Principled BSDF")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 90.0
    vor.feature = 'DISTANCE_TO_EDGE'
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.05
    ramp.color_ramp.elements[0].color = (0.30, 0.28, 0.25, 1)
    ramp.color_ramp.elements[1].position = 0.12
    ramp.color_ramp.elements[1].color = (0.80, 0.77, 0.70, 1)
    nt.links.new(vor.outputs["Distance"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    b.inputs["Roughness"].default_value = 0.95
    return m


def setup_scene(samples, res):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    sc.render.resolution_x = res
    sc.render.resolution_y = res
    sc.view_settings.view_transform = 'AgX'
    # cama y almohadón
    me = bpy.data.meshes.new("bed")
    me.from_pydata([(-0.6, -0.7, -0.004), (0.6, -0.7, -0.004), (0.6, 0.5, -0.004), (-0.6, 0.5, -0.004)], [], [(0, 1, 2, 3)])
    bed = bpy.data.objects.new("bed", me)
    sc.collection.objects.link(bed)
    bed.data.materials.append(crochet_mat())
    bpy.ops.mesh.primitive_cylinder_add(radius=0.085, depth=0.9, location=(0, 0.175, 0.075), rotation=(0, math.pi / 2, 0), vertices=48)
    pil = bpy.context.active_object
    pil.name = "bolster"
    bpy.ops.object.shade_smooth()
    pil.data.materials.append(mat("pillow", (0.75, 0.72, 0.66, 1), 0.9))
    return sc


def add_light(sc, name, kind, loc, energy, color, size=0.1, target=(0, -0.04, 0.15)):
    ld = bpy.data.lights.new(name, kind)
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    ob = bpy.data.objects.new(name, ld)
    sc.collection.objects.link(ob)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return ob


def lighting(sc, mode):
    for ob in [o for o in bpy.data.objects if o.type == 'LIGHT']:
        bpy.data.objects.remove(ob)
    w = sc.world or bpy.data.worlds.new("w")
    sc.world = w
    bg = w.node_tree.nodes["Background"]
    if mode == "candle":
        bg.inputs[0].default_value = (0.02, 0.025, 0.04, 1)
        bg.inputs[1].default_value = 0.15
        add_light(sc, "candle", 'POINT', (-0.35, -0.55, 0.30), 2.2, (1.0, 0.56, 0.24), 0.012)
        add_light(sc, "moon", 'AREA', (0.6, 0.4, 0.9), 1.5, (0.55, 0.62, 1.0), 0.6)
    else:
        bg.inputs[0].default_value = (0.8, 0.8, 0.8, 1)
        bg.inputs[1].default_value = 0.25
        add_light(sc, "key", 'AREA', (-0.55, -0.75, 0.75), 40.0, (1.0, 0.97, 0.92), 0.6)
        add_light(sc, "fill", 'AREA', (0.7, -0.4, 0.35), 10.0, (0.92, 0.95, 1.0), 0.6)


def shoot(sc, name, out, cam_pos, target, lens):
    cd = bpy.data.cameras.new(name)
    cd.lens = lens
    cd.clip_start = 0.01
    cam = bpy.data.objects.new(name, cd)
    sc.collection.objects.link(cam)
    cam.location = cam_pos
    cam.rotation_euler = (Vector(target) - Vector(cam_pos)).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    sc.render.filepath = os.path.join(out, name + ".png")
    bpy.ops.render.render(write_still=True)
    print("render:", sc.render.filepath)


def main():
    a = parse_args()
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    bpy.ops.import_scene.gltf(filepath=a.glb)
    bpy.context.view_layer.update()
    stats()
    yaw_check()
    if a.only == "stats":
        return
    os.makedirs(a.out, exist_ok=True)
    sc = setup_scene(a.samples, a.res)
    lighting(sc, "neutral")
    shoot(sc, "doll_neutral_34", a.out, (-0.50, -0.72, 0.50), (0.0, -0.07, 0.13), 55)
    shoot(sc, "doll_face_neutral", a.out, (-0.06, -0.48, 0.29), (0.0, -0.02, 0.262), 120)
    lighting(sc, "candle")
    shoot(sc, "doll_candle_player", a.out, (0.12, -1.05, 0.95), (0.0, -0.06, 0.15), 70)
    lighting(sc, "neutral")
    shoot(sc, "doll_back", a.out, (0.45, 0.62, 0.42), (0.0, 0.0, 0.16), 55)
    if a.extra:
        shoot(sc, "doll_hands", a.out, (-0.10, -0.42, 0.30), (0.0, -0.06, 0.07), 85)
        shoot(sc, "doll_feet", a.out, (-0.18, -0.55, 0.12), (0.0, -0.20, 0.03), 85)
        bpy.data.objects["bed"].hide_render = True
        shoot(sc, "doll_under", a.out, (-0.15, -0.45, -0.20), (0.0, -0.05, 0.06), 50)


main()
