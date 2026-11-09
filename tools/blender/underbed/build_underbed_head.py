# Genera la cabeza que asoma debajo de la cama 1 (world/house/underbed.js) y la exporta a GLB:
# dos mallas (piel con los ojos, y el pelo mojado con recorte alfa), texturas incrustadas de 1024 como
# mucho y tres nodos vacíos con puntos clave (ub_eyes, ub_mouth, ub_eyeL/ub_eyeR).
# Uso (desde la raíz del proyecto, Blender 5.2, ~1 min):
#   blender --background --factory-startup --python tools/blender/underbed/build_underbed_head.py -- \
#       [--out public/assets/blender/underbed_head.glb] [--tex <carpeta para las texturas>] [--budget 5200]
# Ejes glTF: la cara mira a +Z, Y arriba. Origen en el suelo, bajo el punto medio de los ojos. Metros.
import argparse
import math
import os
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.dont_write_bytecode = True   # (sin __pycache__ en tools/blender)
sys.path.insert(0, HERE)
sys.path.insert(1, os.path.join(HERE, "..", "crawler"))   # cw_sdf, cw_util, cw_tex (de la niña)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import cw_util as U  # noqa: E402
import cw_sdf as S  # noqa: E402
import cw_tex as TX  # noqa: E402
import ub_head as UB  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
OUT = os.path.join(ROOT, "public", "assets", "blender", "underbed_head.glb")
# dónde se supone que está quien mira (desde el origen): agachado a unos 75 cm, los ojos a 36 cm del suelo
VIEWER = np.array([0.0, 0.36, 0.75])


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=OUT)
    ap.add_argument("--tex", default="")
    ap.add_argument("--texsize", type=int, default=1024)
    ap.add_argument("--budget", type=int, default=5200)
    return ap.parse_args(argv)


def log(msg, t0=[time.time()]):
    print("[cabeza] %6.1fs  %s" % (time.time() - t0[0], msg), flush=True)


def face_weights(pose, V):
    """Más detalle en la cara (ojos, nariz, boca) al diezmar."""
    Pst = pose.stand(V)
    x, y, z = Pst[:, 0], Pst[:, 1], Pst[:, 2]
    face = U.smoothstep(0.0, 0.035, z) * U.smoothstep(1.03, 1.05, y) * (1 - U.smoothstep(1.15, 1.18, y))
    detail = (1 - U.smoothstep(0.02, 0.05, np.abs(x))) * face
    return np.clip(0.2 + 0.55 * face + 0.25 * detail, 0, 1)


def main():
    a = parse_args()
    tex_dir = a.tex or tempfile.mkdtemp(prefix="ub_tex_")
    os.makedirs(tex_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    # ------------------------------------------------------------ pose: apoyada en el suelo
    p0 = UB.Pose()
    pcs0 = p0.pieces(UB.head_pieces())
    lo, hi = UB.bounds(pcs0, 0.01)
    Gc0 = S.grid_from_pieces(pcs0, lo, hi, 0.003, far=0.02)
    V0, _ = Gc0.mesh()
    eyesL0, eyesR0 = p0.p(UB.EYE_C), p0.p(UB.EYE_C * np.array([-1, 1, 1]))
    mid = (eyesL0 + eyesR0) / 2
    t = np.array([-mid[0], -V0[:, 1].min() - UB.SINK, -mid[2]])
    pose = UB.Pose(t)
    log("pose: desplazamiento %s" % np.round(t, 4).tolist())

    # ------------------------------------------------------------ piel
    G, pcs = UB.head_grid(pose, 0.0009)
    V, Q = G.mesh()
    hi_ob = U.make_mesh("head_hi", V, Q)
    lo_ob = U.decimate(hi_ob, a.budget, weights=face_weights(pose, V), vg_factor=3.0, name="head_lo")
    U.remove(hi_ob)
    Vh, Fh = U.mesh_arrays(lo_ob)
    U.remove(lo_ob)
    log("piel: %d tris" % U.tri_count_F(Fh))
    up_head = pose.d(np.array([0.0, 1.0, 0.0]))
    eyes = []
    for s in (1, -1):
        c = pose.p(UB.EYE_C * np.array([s, 1, 1]))
        gz = U.nrm(VIEWER - c)
        eyes.append((c, gz, UB.eye_mesh(c, gz, up_head)))
    mb = U.MB()
    b0 = mb.add_verts(Vh, region=np.zeros(len(Vh)))
    for f in Fh:
        mb.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 0)
    for c, gz, (Ve, Fe) in eyes:
        b0 = mb.add_verts(Ve, region=np.ones(len(Ve)))
        for f in Fe:
            mb.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 0)
    m_tmp = bpy.data.materials.new("tmp_skin")
    skin_ob = U.make_object("underbed_head", mb, [m_tmp])
    U.smart_uv(skin_ob, margin=0.003, angle=62.0)
    me = skin_ob.data
    uvl = me.uv_layers.active
    uv = np.empty(len(me.loops) * 2, np.float32)
    uvl.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    vidx = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", vidx)
    reg_v = mb.attr("region", 0).astype(int)
    uv = uv * np.where(reg_v[vidx] == 1, 3.0, 1.0)[:, None]      # los ojos, con más texels
    uvl.data.foreach_set("uv", uv.ravel())
    U.select_only([skin_ob], skin_ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = skin_ob.data
    uvl = me.uv_layers.active
    uv = np.empty(len(me.loops) * 2, np.float32)
    uvl.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    lstart = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_start", lstart)
    ltot = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_total", ltot)
    FUV = [uv[lstart[i]:lstart[i] + ltot[i]].astype(np.float64) for i in range(len(me.polygons))]
    log("UV empaquetadas")

    # ------------------------------------------------------------ pelo mojado
    hc = pose.p(UB.HEAD_C)
    lo_c = hc - np.array([0.16, 0.16, 0.16])
    hi_c = hc + np.array([0.20, 0.16, 0.16])
    lo_c[1] = -0.01
    Gc = S.grid_from_pieces(pcs, lo_c, hi_c, 0.0025, far=0.05)
    roots = UB.hair_roots(pose, pcs)
    Ph = UB.simulate(roots, Gc)
    del Gc
    mbh = U.MB()
    UB.hair_cards(mbh, roots, Ph, hc)
    log("pelo: %d mechones, %d tris" % (len(roots), mbh.tris()))

    # ------------------------------------------------------------ oclusión y texturas
    Vs = mb.verts()
    floor = (np.array([[-0.6, 0.0, -0.6], [0.6, 0.0, -0.6], [0.6, 0.0, 0.6], [-0.6, 0.0, 0.6]]), [(0, 3, 2, 1)])
    ao_v = TX.vertex_ao(Vs, mb.F, extra=[(mbh.verts(), mbh.F), floor], rays=16, dist=0.04)
    log("AO por vértice: %.2f" % ao_v.mean())
    size = a.texsize
    Ns = TX.vertex_normals(Vs, mb.F)
    Rr = TX.rasterize(Vs, mb.F, FUV, size, {"N": Ns, "region": mb.attr("region", 0).astype(float), "ao_v": ao_v})
    alb, nmap, orm, emis = UB.paint(G, pose, Rr, size, [(c, gz) for c, gz, _ in eyes])
    del Rr
    img_alb = U.save_image(alb, os.path.join(tex_dir, "underbed_head_albedo.jpg"), 90)
    img_nrm = U.save_image(nmap, os.path.join(tex_dir, "underbed_head_normal.jpg"), 92, colorspace='Non-Color')
    img_orm = U.save_image(orm, os.path.join(tex_dir, "underbed_head_orm.jpg"), 90, colorspace='Non-Color')
    small = emis.reshape(size // 2, 2, size // 2, 2, 3).mean((1, 3))   # el brillo de los iris basta a 512
    img_em = U.save_image(small, os.path.join(tex_dir, "underbed_head_emissive.jpg"), 90)
    hair = UB.paint_hair(512)
    img_hair = U.save_image(hair, os.path.join(tex_dir, "underbed_head_hair.png"))
    log("texturas en %s" % tex_dir)

    # ------------------------------------------------------------ materiales y objetos
    m_skin = TX.material("underbed_skin", rough=0.5, base_img=img_alb, orm_img=img_orm, normal_img=img_nrm)
    nt = m_skin.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    te = nt.nodes.new('ShaderNodeTexImage')
    te.image, te.location = img_em, (-700, -700)
    nt.links.new(te.outputs['Color'], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    m_hair = TX.material("underbed_hair", rough=0.3, base_img=img_hair, double=True, alpha_clip=0.5)
    skin_ob.data.materials[0] = m_skin
    bpy.data.materials.remove(m_tmp)
    hair_ob = U.make_object("underbed_hair", mbh, [m_hair])
    empties = []
    mouth = pose.p(UB.MOUTH_C)
    for name, p in (("ub_eyes", (eyes[0][0] + eyes[1][0]) / 2), ("ub_eyeL", eyes[0][0]), ("ub_eyeR", eyes[1][0]), ("ub_mouth", mouth)):
        e = bpy.data.objects.new(name, None)
        e.location = tuple(U.gl2bl(np.asarray(p, float)).tolist())
        bpy.context.scene.collection.objects.link(e)
        empties.append(e)
        log("%-8s %s" % (name, np.round(p, 4).tolist()))
    Vall = np.concatenate([Vs, mbh.verts()])
    log("caja: %s .. %s" % (np.round(Vall.min(0), 3).tolist(), np.round(Vall.max(0), 3).tolist()))
    log("triángulos: piel %d, pelo %d" % (mb.tris(), mbh.tris()))

    # ------------------------------------------------------------ exportar
    U.select_only([skin_ob, hair_ob] + empties, skin_ob)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_image_format='AUTO', export_image_quality=90, export_cameras=False, export_lights=False,
        export_extras=False, export_skins=False, export_animations=False, export_morph=False)
    log("exportado %s (%.0f KB)" % (a.out, os.path.getsize(a.out) / 1024))


if __name__ == "__main__":
    main()
