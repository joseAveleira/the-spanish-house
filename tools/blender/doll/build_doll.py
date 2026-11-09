# Genera la muñeca antigua (biscuit/composición, sentada) y la exporta a GLB.
# Uso (desde la raíz del proyecto):
#   blender --background --factory-startup --python tools/blender/doll/build_doll.py -- \
#       [--out public/assets/blender/doll.glb] [--tex tools/blender/doll/textures] [--blend x.blend] [--no-ao]
# Jerarquía exportada: "doll" (vacío, origen = asiento sobre la cama) -> "doll_body", "doll_head"
# (pivote en el cuello: girar rotation.y en three.js). Frente hacia +Z en glTF.
import argparse
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
import dl_params as P  # noqa: E402
import dl_util as U  # noqa: E402
import dl_head as H  # noqa: E402
import dl_body as B  # noqa: E402
import dl_textures as TX  # noqa: E402
import dl_materials as M  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(ROOT, "public", "assets", "blender", "doll.glb"))
    ap.add_argument("--tex", default=os.path.join(HERE, "textures"))
    ap.add_argument("--blend", default="")
    ap.add_argument("--no-ao", action="store_true")
    return ap.parse_args(argv)


def log(msg, t0=[time.time()]):
    print("[doll] %6.1fs  %s" % (time.time() - t0[0], msg), flush=True)


def clean_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for x in list(coll):
            coll.remove(x)


def make_textures(texdir):
    os.makedirs(texdir, exist_ok=True)
    imgs, nrms = {}, {}
    imgs["doll_porcelain"] = TX.save_image(TX.paint_porcelain(H.head_context(), 1024), os.path.join(texdir, "doll_porcelain.jpg"), 92)
    log("textura biscuit 1024")
    imgs["doll_eyes"] = TX.save_image(TX.paint_eyes(512), os.path.join(texdir, "doll_eyes.jpg"), 92)
    hc, hn = TX.paint_hair(512)
    imgs["doll_hair"] = TX.save_image(hc, os.path.join(texdir, "doll_hair.jpg"), 90)
    nrms["doll_hair"] = TX.save_image(hn, os.path.join(texdir, "doll_hair_normal.jpg"), 92)
    imgs["doll_dress"] = TX.save_image(TX.paint_dress(512), os.path.join(texdir, "doll_dress.png"))
    imgs["doll_shoes"] = TX.save_image(TX.paint_shoes(256), os.path.join(texdir, "doll_shoes.jpg"), 90)
    log("texturas listas")
    return imgs, nrms


def bake_ao(objs, strength=0.6):
    """AO a color de vértice (atributo 'AO'); el material lo multiplica por la textura."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 96
    if sc.world is None:
        sc.world = bpy.data.worlds.new("bake")
    sc.world.light_settings.distance = 0.03
    for ob in objs:
        me = ob.data
        ca = me.color_attributes.new("AO", 'BYTE_COLOR', 'POINT')
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        col = np.empty(len(me.vertices) * 4, np.float32)
        ca.data.foreach_get("color", col)
        col = col.reshape(-1, 4)
        ao = np.clip(col[:, 0], 0, 1)
        k = np.maximum(1.0 - strength * (1.0 - ao) ** 1.2, 0.58)
        # la mugre de los rincones tira a ocre
        tint = np.stack([k, k * (1 - 0.05 * (1 - k)), k * (1 - 0.14 * (1 - k)), np.ones_like(k)], 1)
        ca.data.foreach_set("color", tint.ravel())
        log("AO %s: media %.2f" % (ob.name, float(ao.mean())))


def scale_all(objs, head, k):
    for ob in objs:
        me = ob.data
        v = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", v)
        me.vertices.foreach_set("co", (v * k).ravel())
        me.update()
    head.location = head.location * k


def main():
    a = parse_args()
    clean_scene()
    imgs, nrms = make_textures(a.tex)
    mats = M.make_all(imgs, "AO", nrms)

    head = H.build_head(mats)
    log("cabeza: %d tris" % U.tri_count(head))

    dress, porc = mats["doll_dress"], mats["doll_porcelain"]
    bodice = B.build_bodice(dress)
    sleeves = B.build_sleeve(1, dress) + B.build_sleeve(-1, dress)
    collar = B.build_collar(dress, [bodice, sleeves[0], sleeves[2]])
    sash = B.build_sash(dress)
    bloomers = B.build_bloomers(dress)
    legs = B.build_leg(1, mats) + B.build_leg(-1, mats)
    cols = B.build_colliders()
    skirt = B.build_skirt(dress, cols)
    for c in cols:
        bpy.data.objects.remove(c)
    log("falda simulada: %d tris" % U.tri_count(skirt))

    # presupuesto: la falda se diezma con lo que sobre
    arms = B.build_arms(mats, [skirt] + bloomers)
    others = [bodice, collar, sash] + sleeves + bloomers + legs + arms
    log("partes: " + ", ".join("%s=%d" % (o.name, U.tri_count(o)) for o in others))
    used = U.tri_count(head) + sum(U.tri_count(o) for o in others)
    target = int(np.clip(P.TRI_BUDGET - 150 - used, 1400, 3200))
    dec = skirt.modifiers.new("dec", 'DECIMATE')
    dec.ratio = min(1.0, target / U.tri_count(skirt))
    dec.use_collapse_triangulate = True
    U.apply_modifiers(skirt)
    for o in arms:
        bpy.data.objects.remove(o)
    arms = B.build_arms(mats, [skirt] + bloomers)   # manos apoyadas en la falda definitiva
    log("falda diezmada: %d tris" % U.tri_count(skirt))

    body = U.join([bodice, collar, sash, skirt] + sleeves + bloomers + legs + arms, "doll_body")

    # raíz y escala final (altura sentada objetivo)
    root = bpy.data.objects.new("doll", None)
    bpy.context.scene.collection.objects.link(root)
    head.location = tuple(P.J)
    bpy.context.view_layer.update()
    vb, _ = U.mesh_arrays(body)
    vh, _ = U.mesh_arrays(head)
    zmax = max(vb[:, 2].max(), (vh + P.J)[:, 2].max())
    k = P.TARGET_HEIGHT / zmax
    scale_all([body, head], head, k)
    head.parent = root
    body.parent = root
    bpy.context.view_layer.update()
    log("escala %.4f (altura previa %.4f m)" % (k, zmax))

    if not a.no_ao:
        bake_ao([body, head])

    total = U.tri_count(body) + U.tri_count(head)
    log("triángulos: cuerpo %d + cabeza %d = %d (límite %d)" % (U.tri_count(body), U.tri_count(head), total, P.TRI_BUDGET))
    if total > P.TRI_BUDGET:
        raise SystemExit("[doll] fuera de presupuesto")

    if a.blend:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend))
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in (root, body, head):
        o.select_set(True)
    bpy.context.view_layer.objects.active = root
    bpy.ops.export_scene.gltf(
        filepath=a.out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
        export_image_format='AUTO', export_image_quality=90, export_vertex_color='MATERIAL',
        export_normals=True, export_tangents=False, export_texcoords=True, export_materials='EXPORT',
        export_cameras=False, export_lights=False, export_animations=False, export_extras=False)
    log("exportado %s (%.0f KB)" % (a.out, os.path.getsize(a.out) / 1024))


main()
