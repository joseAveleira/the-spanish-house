# Genera a Amparo, la niña tapiada que se arrastra con el vestido de primera comunión, y la exporta
# a GLB con esqueleto, piel, 9 animaciones y texturas incrustadas, más un meta.json con el contrato.
# Uso (desde la raíz del proyecto, Blender 5.2, ~3-4 min):
#   blender --background --factory-startup --python tools/blender/crawler/build_crawler.py -- \
#       [--out public/assets/blender/crawler.glb] [--meta public/assets/blender/crawler.meta.json]
#       [--blend tools/blender/crawler/crawler.blend] [--no-anim] [--texsize 1024]
# Ejes glTF: mira a +Z, Y arriba, X = su izquierda; origen en el suelo bajo las caderas. Metros.
import argparse
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import cw_util as U  # noqa: E402
import cw_sdf as S  # noqa: E402
import cw_skel as K  # noqa: E402
import cw_body as B  # noqa: E402
import cw_cloth as C  # noqa: E402
import cw_hair as HR  # noqa: E402
import cw_rig as RG  # noqa: E402
import cw_anim as AN  # noqa: E402
import cw_tex as TX  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
OUTDIR = os.path.join(ROOT, "public", "assets", "blender")

SKIN_BUDGET = {"head": 4000, "arm_R": 1900, "hand_L": 1200, "leg_L": 650, "leg_R": 650}
SKIN_REGIONS = ["head", "arm_R", "hand_L", "leg_L", "leg_R", "eye"]


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(OUTDIR, "crawler.glb"))
    ap.add_argument("--meta", default=os.path.join(OUTDIR, "crawler.meta.json"))
    ap.add_argument("--blend", default=os.path.join(HERE, "crawler.blend"))
    ap.add_argument("--tex", default=os.path.join(HERE, "textures"))
    ap.add_argument("--no-anim", action="store_true")
    ap.add_argument("--texsize", type=int, default=1024)
    return ap.parse_args(argv)


def log(msg, t0=[time.time()]):
    print("[crawler] %6.1fs  %s" % (time.time() - t0[0], msg), flush=True)


def gl(v):
    return [round(float(x), 5) for x in v]


# ====================================================================== piel
def face_protect(body, V):
    Pst = body.to_stand("head", V)
    x, y, z = Pst[:, 0], Pst[:, 1], Pst[:, 2]
    face = U.smoothstep(0.00, 0.03, z) * U.smoothstep(1.02, 1.04, y) * (1 - U.smoothstep(1.16, 1.19, y))
    detail = (1 - U.smoothstep(0.02, 0.05, np.abs(x))) * face
    w = 0.25 + 0.55 * face + 0.20 * detail
    return np.clip(w, 0, 1)


def hand_protect(body, V, sfx):
    W0 = body.Hw["hand_" + sfx]
    yf = body.Rw["forearm_" + sfx][:, 1]
    along = (V - W0) @ yf
    return np.clip(0.25 + 0.65 * U.smoothstep(-0.02, 0.02, along), 0, 1)


def build_skin_region(body, reg):
    G = body.grid(reg)
    V, Q = G.mesh()
    hi = U.make_mesh(reg + "_hi", V, Q)
    if reg == "head":
        w = face_protect(body, V)
    elif reg in ("arm_R", "hand_L"):
        w = hand_protect(body, V, reg[-1])
    else:
        w = None
    lo = U.decimate(hi, SKIN_BUDGET[reg], weights=w, vg_factor=3.0, name=reg + "_lo")
    U.remove(hi)
    Vl, Fl = U.mesh_arrays(lo)
    return lo, Vl, Fl


def eye_mesh(body, s, nseg=10, nring=6):
    c = body.to_world("head", B.EYE_C * np.array([s, 1, 1]))
    fwd = body.Rw["head"][:, 2]
    up = body.Rw["head"][:, 1]
    side = np.cross(up, fwd)
    V = []
    F = []
    V.append(c + fwd * B.EYE_R)
    for i in range(1, nring):
        a = math.pi * i / nring
        for j in range(nseg):
            b = 2 * math.pi * j / nseg
            d = fwd * math.cos(a) + (up * math.cos(b) + side * math.sin(b)) * math.sin(a)
            V.append(c + d * B.EYE_R)
    V.append(c - fwd * B.EYE_R)
    last = len(V) - 1
    for j in range(nseg):
        F.append((0, 1 + j, 1 + (j + 1) % nseg))
    for i in range(nring - 2):
        for j in range(nseg):
            a = 1 + i * nseg + j
            b = 1 + i * nseg + (j + 1) % nseg
            F.append((a, a + nseg, b + nseg, b))
    for j in range(nseg):
        a = 1 + (nring - 2) * nseg + j
        b = 1 + (nring - 2) * nseg + (j + 1) % nseg
        F.append((a, last, b))
    return np.array(V), F


# ====================================================================== principal
def main():
    a = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.unit_settings.system = 'METRIC'
    os.makedirs(a.tex, exist_ok=True)
    body = B.Body()
    sk = body.sk
    log("esqueleto %d huesos; caderas en %s" % (len(sk.order), gl(body.Hw["hips"])))

    # ------------------------------------------------------------ piel (regiones visibles)
    skin_objs, skin_parts = {}, []
    for reg in ["head", "arm_R", "hand_L", "leg_L", "leg_R"]:
        lo, Vl, Fl = build_skin_region(body, reg)
        skin_objs[reg] = lo
        skin_parts.append((reg, Vl, Fl))
        log("piel %-7s %5d tris" % (reg, U.tri_count_F(Fl)))
    nailV, nailF, nailB = B.nail_meshes(body)
    eyes = [eye_mesh(body, s) for s in (1, -1)]
    # colisiones para la tela: torso simplificado
    Gt = body.grid("torso")
    Vt, Qt = Gt.mesh()
    t_hi = U.make_mesh("torso_hi", Vt, Qt)
    torso_col = U.decimate(t_hi, 7000, name="torso_col")
    U.remove(t_hi)
    body.drop_grid("torso")

    # ------------------------------------------------------------ vestido
    mb_d = U.MB()
    rng_ = {}
    n0 = mb_d.n
    bod = C.build_bodice(body, mb_d)
    rng_["bodice"] = (n0, mb_d.n)
    n0 = mb_d.n
    slL = C.build_sleeve(body, mb_d, "L", torn=False)
    rng_["sleeve_L"] = (n0, mb_d.n)
    n0 = mb_d.n
    slR = C.build_sleeve(body, mb_d, "R", torn=True)
    rng_["sleeve_R"] = (n0, mb_d.n)
    Vs0, sinfo = C.build_skirt_initial(body, bod)
    Vv0 = C.build_veil_initial(body)
    mbs = U.MB()
    C.add_skirt(mbs, Vs0, sinfo)
    mbv = U.MB()
    C.add_veil(mbv, Vv0)
    skirt_tmp = U.make_object("skirt_sim", mbs, [bpy.data.materials.new("tmp_s")])
    veil_tmp = U.make_object("veil_sim", mbv, [bpy.data.materials.new("tmp_v")])
    floor = U.make_mesh("floor_col", np.array([[-2, 0, -2], [2, 0, -2], [2, 0, 2], [-2, 0, 2.0]]), [[0, 3, 2, 1]])
    cols = [(torso_col, 0.004), (skin_objs["head"], 0.010), (floor, 0.002), (skin_objs["arm_R"], 0.003),
            (skin_objs["hand_L"], 0.003), (skin_objs["leg_L"], 0.003), (skin_objs["leg_R"], 0.003)]
    nu = Vv0.shape[1]
    res = C.run_cloth([(skirt_tmp, list(range(sinfo["ncol"] * 2)), dict(mass=0.02, bending=0.4, quality=7)),
                       (veil_tmp, list(range(nu)), dict(mass=0.006, bending=0.02, tension=8.0, shear=3.0, quality=6, self=False))],
                      cols, frames=60)
    Vs = res[0].reshape(sinfo["nrow"], sinfo["ncol"], 3)
    Vs[..., 1] = np.maximum(Vs[..., 1], 0.0025)
    Vs = C.relax(Vs, sinfo["nrow"], sinfo["ncol"], iters=1, keep_rows=(0, 1))
    Vv = res[1].reshape(Vv0.shape)
    Vv[..., 1] = np.maximum(Vv[..., 1], 0.003)
    for ob in (skirt_tmp, veil_tmp, floor, torso_col):
        U.remove(ob)
    for ob in skin_objs.values():
        ob.modifiers.clear()
    log("tela simulada: falda %d tris, velo %d tris" % (mbs.tris(), mbv.tris()))
    n0 = mb_d.n
    C.add_skirt(mb_d, Vs, sinfo)
    rng_["skirt"] = (n0, mb_d.n)
    n0 = mb_d.n
    sash = C.build_sash(body, mb_d, Vs, sinfo)
    rng_["sash"] = (n0, mb_d.n)
    n0 = mb_d.n
    crown = C.build_crown(body, mb_d)
    rng_["crown"] = (n0, mb_d.n)
    log("vestido %d tris" % mb_d.tris())

    # ------------------------------------------------------------ recortes: velo, pelo, encajes, flecos
    mb_c = U.MB()
    crng = {}
    n0 = mb_c.n
    C.add_veil(mb_c, Vv)
    crng["veil"] = (n0, mb_c.n)
    Gc = HR.collision_grid(body)
    roots = HR.root_points(body)
    Pst = HR.simulate_strands(roots, Gc)
    del Gc
    n0 = mb_c.n
    HR.build_cards(mb_c, roots, Pst, body.to_world("head", HR.HEAD_C))
    crng["hair"] = (n0, mb_c.n)
    log("pelo: %d mechones" % len(roots))
    # encaje del cuello: anillo superior del cuerpo, hacia fuera y abajo sobre los hombros
    neck = bod["neck_ring"]
    nc = len(neck)
    ctr = neck.mean(0)
    outd = neck - ctr
    yn = body.Rw["neck"][:, 1]
    outd = outd - yn[None] * (outd @ yn)[:, None]
    outd = U.nrm(outd) * 0.8 - yn[None] * 0.6
    outd = U.nrm(outd)
    n0 = mb_c.n
    C.edge_strip(mb_c, neck + outd * 0.002 - yn[None] * 0.004, outd, np.full(nc, 0.032), C.CUT_RECT["lace"],
                 rect_rep=0.10, part=C.PART["lace_collar"])
    crng["lace_collar"] = (n0, mb_c.n)
    # encaje del puño izquierdo: hacia la mano, abierto
    cuff = slL["end_ring"]
    cc = cuff.mean(0)
    yf = body.Rw["forearm_L"][:, 1]
    od = U.nrm(cuff - cc) * 0.55 + yf[None] * 0.85
    od = U.nrm(od)
    n0 = mb_c.n
    C.edge_strip(mb_c, cuff - yf[None] * 0.006, od, np.full(len(cuff), 0.026), C.CUT_RECT["lace"],
                 rect_rep=0.08, part=C.PART["lace_cuff"])
    crng["lace_cuff"] = (n0, mb_c.n)
    # flecos del bajo: continúan la tela y se apoyan en el suelo
    hemr = Vs[-1]
    prev = Vs[-2]
    dirs = U.nrm(hemr - prev)
    rngf = np.random.default_rng(5)
    lens = rngf.uniform(0.022, 0.045, len(hemr))
    pts = hemr - dirs * 0.006
    n0 = mb_c.n
    b0 = C.edge_strip(mb_c, pts, dirs, lens, C.CUT_RECT["fringe"], rect_rep=0.12, part=C.PART["fringe_hem"])
    crng["fringe_hem"] = (n0, mb_c.n)
    Vc_tmp = mb_c.verts()
    # manga rota derecha
    er = slR["end_ring"]
    prev = slR["rings"][-2]
    dirs = U.nrm(er - prev)
    n0 = mb_c.n
    C.edge_strip(mb_c, er - dirs * 0.004, dirs, rngf.uniform(0.012, 0.028, len(er)), C.CUT_RECT["fringe2"],
                 rect_rep=0.10, part=C.PART["fringe_sleeve"])
    crng["fringe_sleeve"] = (n0, mb_c.n)
    Vc = mb_c.verts()
    a_, b_ = crng["fringe_hem"]
    Vc[a_:b_, 1] = np.maximum(Vc[a_:b_, 1], 0.0025)
    mb_c.V = [Vc]
    log("recortes %d tris (velo, pelo, encajes, flecos)" % mb_c.tris())

    # ------------------------------------------------------------ malla de piel combinada y UV
    mb_s = U.MB()
    srng = {}
    for reg, Vl, Fl in skin_parts:
        b0 = mb_s.add_verts(Vl, region=np.full(len(Vl), SKIN_REGIONS.index(reg)))
        for f in Fl:
            mb_s.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 0)
        srng[reg] = (b0, mb_s.n)
    nail_rng = []
    for Vn, Fn, bn in zip(nailV, nailF, nailB):
        b0 = mb_s.add_verts(Vn, region=np.full(len(Vn), SKIN_REGIONS.index("arm_R")))
        for f in Fn:
            mb_s.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 0)
        nail_rng.append((b0, mb_s.n, bn))
    n_skin_faces = len(mb_s.F)
    eye_rng = []
    for Ve, Fe in eyes:
        b0 = mb_s.add_verts(Ve, region=np.full(len(Ve), SKIN_REGIONS.index("eye")))
        for f in Fe:
            mb_s.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 1)
        eye_rng.append((b0, mb_s.n))
    for ob in skin_objs.values():
        U.remove(ob)
    m_tmp = [bpy.data.materials.new("tmp_skin"), bpy.data.materials.new("tmp_eye")]
    skin_ob = U.make_object("crawler_body", mb_s, m_tmp)
    # UV: proyección inteligente, cabeza y mano derecha más grandes, y empaquetado
    U.smart_uv(skin_ob, margin=0.003, angle=62.0)
    me = skin_ob.data
    uvl = me.uv_layers.active
    uv = np.empty(len(me.loops) * 2, np.float32)
    uvl.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    reg_v = mb_s.attr("region", -1).astype(int)
    lstart = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_start", lstart)
    ltot = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_total", ltot)
    vidx = np.empty(len(me.loops), np.int64)
    me.loops.foreach_get("vertex_index", vidx)
    scale_by_reg = {0: 1.75, 1: 1.25, 2: 1.0, 3: 0.8, 4: 0.8, 5: 0.15}
    loop_scale = np.array([scale_by_reg[reg_v[v]] for v in vidx])
    uv = uv * loop_scale[:, None]
    uvl.data.foreach_set("uv", uv.ravel())
    U.select_only([skin_ob], skin_ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = skin_ob.data                       # tras el modo edición las referencias anteriores no valen
    uvl = me.uv_layers.active
    uv = np.empty(len(me.loops) * 2, np.float32)
    uvl.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    skin_FUV = [uv[lstart[i]:lstart[i] + ltot[i]].astype(np.float64) for i in range(len(me.polygons))]
    log("UV de piel empaquetadas")

    # ------------------------------------------------------------ oclusión por vértice
    Vskin = mb_s.verts()
    Vdress = mb_d.verts()
    Vcut = mb_c.verts()
    ao_skin = TX.vertex_ao(Vskin, mb_s.F, extra=[(Vdress, mb_d.F), (Vcut, mb_c.F)], rays=16, dist=0.04)
    ao_dress = TX.vertex_ao(Vdress, mb_d.F, extra=[(Vskin, mb_s.F), (Vcut, mb_c.F)], rays=16, dist=0.08)
    log("AO por vértice: piel %.2f vestido %.2f" % (ao_skin.mean(), ao_dress.mean()))

    # ------------------------------------------------------------ texturas
    size = a.texsize
    Ns = TX.vertex_normals(Vskin, mb_s.F)
    Rs = TX.rasterize(Vskin, mb_s.F, skin_FUV, size, {"N": Ns, "region": mb_s.attr("region", 0).astype(float), "ao_v": ao_skin})
    alb, nmap, orm = TX.paint_skin(body, Rs, SKIN_REGIONS, size)
    del Rs
    img_s_alb = U.save_image(alb, os.path.join(a.tex, "crawler_skin_albedo.jpg"), 90)
    img_s_nrm = U.save_image(nmap, os.path.join(a.tex, "crawler_skin_normal.jpg"), 92, colorspace='Non-Color')
    img_s_orm = U.save_image(orm, os.path.join(a.tex, "crawler_skin_orm.jpg"), 90, colorspace='Non-Color')
    log("textura de piel")
    for reg in list(body.grids):
        body.drop_grid(reg)
    Nd = TX.vertex_normals(Vdress, mb_d.F)
    knees = []
    for sfx in ("L", "R"):
        kp = body.Hw["shin_" + sfx].copy()
        kp[1] = 0.0
        knees.append(kp)
    dinfo = dict(PART=C.PART, bodice_circ=0.62, bodice_len=0.30, skirt_len=0.58, knees=knees)
    Rd = TX.rasterize(Vdress, mb_d.F, mb_d.FUV, size, {"N": Nd, "part": mb_d.attr("part", 0), "tpar": mb_d.attr("tpar", 0),
                                                        "theta": mb_d.attr("theta", 0), "ao_v": ao_dress})
    alb, nmap, orm = TX.paint_dress(Rd, size, dinfo)
    del Rd
    img_d_alb = U.save_image(alb, os.path.join(a.tex, "crawler_dress_albedo.jpg"), 90)
    img_d_nrm = U.save_image(nmap, os.path.join(a.tex, "crawler_dress_normal.jpg"), 92, colorspace='Non-Color')
    img_d_orm = U.save_image(orm, os.path.join(a.tex, "crawler_dress_orm.jpg"), 90, colorspace='Non-Color')
    log("textura del vestido")
    rgba, cn = TX.paint_cutout(size, C.CUT_RECT)
    img_c_alb = U.save_image(rgba, os.path.join(a.tex, "crawler_cutout_albedo.png"))
    img_c_nrm = U.save_image(cn, os.path.join(a.tex, "crawler_cutout_normal.jpg"), 92, colorspace='Non-Color')
    log("textura de recortes (pelo, tul, encaje, flecos)")

    # ------------------------------------------------------------ materiales y objetos
    m_skin = TX.material("crawler_skin", rough=0.66, base_img=img_s_alb, orm_img=img_s_orm, normal_img=img_s_nrm)
    m_eye = TX.material("crawler_eye", color=(0.20, 0.20, 0.21), rough=0.06)
    m_dress = TX.material("crawler_dress", rough=0.84, base_img=img_d_alb, orm_img=img_d_orm, normal_img=img_d_nrm, double=True)
    m_cut = TX.material("crawler_cutout", rough=0.62, base_img=img_c_alb, normal_img=img_c_nrm, double=True, alpha_clip=0.5)
    skin_ob.data.materials[0] = m_skin          # sustituye en su sitio (clear() pone todos los índices a 0)
    skin_ob.data.materials[1] = m_eye
    for m in m_tmp:
        bpy.data.materials.remove(m)
    dress_ob = U.make_object("crawler_dress", mb_d, [m_dress])
    cut_ob = U.make_object("crawler_cutout", mb_c, [m_cut])

    # ------------------------------------------------------------ esqueleto y pesos
    arm = RG.build_armature(body)
    ws = []
    for reg, Vl, Fl in skin_parts:
        if reg == "head":
            w = RG.skin_weights(body, reg, Vl, Fl, ["neck", "head"])
            wt = RG.W(len(Vl))
            for k, v in w.items():
                wt.add(k, v)
            wt.take("jaw", RG.jaw_weights(body, Vl))
            w = wt.finalize()
        else:
            w = RG.skin_weights(body, reg, Vl, Fl, B.REGION_BONES[reg])
            wt = RG.W(len(Vl))
            for k, v in w.items():
                wt.add(k, v)
            w = wt.finalize()
        ws.append(w)
    for Vn, Fn, bn in zip(nailV, nailF, nailB):
        ws.append({bn: np.ones(len(Vn))})
    for Ve, Fe in eyes:
        ws.append({"head": np.ones(len(Ve))})
    W_skin = RG.merge(*ws)
    RG.apply_weights(skin_ob, W_skin, arm)
    # vestido
    Vd = mb_d.verts()
    tp_d = mb_d.attr("tpar", 0.0)
    parts = []
    for key in ("bodice", "sleeve_L", "sleeve_R", "skirt", "sash", "crown"):
        a0, a1 = rng_[key]
        Vp = Vd[a0:a1]
        if key == "bodice":
            parts.append(RG.bodice_weights(body, Vp))
        elif key.startswith("sleeve"):
            parts.append(RG.sleeve_weights(body, Vp, key[-1]))
        elif key in ("skirt", "sash"):
            parts.append(RG.skirt_weights(body, Vp, tp_d[a0:a1], sinfo))
        else:
            parts.append({"head": np.ones(len(Vp))})
    W_dress = RG.merge(*parts)
    RG.apply_weights(dress_ob, W_dress, arm)
    Vc = mb_c.verts()
    tp_c = mb_c.attr("tpar", 0.0)
    th_c = mb_c.attr("theta", 0.0)
    parts = []
    a0, a1 = rng_["bodice"]
    W_bod = RG.bodice_weights(body, Vd[a0:a1])
    b0_, b1_ = rng_["sleeve_L"]
    W_slL = RG.sleeve_weights(body, Vd[b0_:b1_], "L")
    c0_, c1_ = rng_["sleeve_R"]
    W_slR = RG.sleeve_weights(body, Vd[c0_:c1_], "R")
    s0_, s1_ = rng_["skirt"]
    W_sk = RG.skirt_weights(body, Vd[s0_:s1_], tp_d[s0_:s1_], sinfo)
    for key in ("veil", "hair", "lace_collar", "lace_cuff", "fringe_hem", "fringe_sleeve"):
        a0, a1 = crng[key]
        Vp = Vc[a0:a1]
        if key == "veil":
            parts.append(RG.veil_weights(body, Vp, tp_c[a0:a1]))
        elif key == "hair":
            parts.append(RG.hair_weights(tp_c[a0:a1], th_c[a0:a1]))
        elif key == "lace_collar":
            parts.append(RG.copy_nearest(Vp, Vd[rng_["bodice"][0]:rng_["bodice"][1]], W_bod))
        elif key == "lace_cuff":
            parts.append(RG.copy_nearest(Vp, Vd[b0_:b1_], W_slL))
        elif key == "fringe_hem":
            parts.append(RG.copy_nearest(Vp, Vd[s0_:s1_], W_sk))
        else:
            parts.append(RG.copy_nearest(Vp, Vd[c0_:c1_], W_slR))
    W_cut = RG.merge(*parts)
    RG.apply_weights(cut_ob, W_cut, arm)
    tris = {o.name: U.tri_count(o) for o in (skin_ob, dress_ob, cut_ob)}
    log("pesos aplicados; triángulos %s total %d" % (tris, sum(tris.values())))

    # ------------------------------------------------------------ animaciones
    ctx = AN.Ctx(body)
    meta_clips = []
    rm_meta = {}
    sc.render.fps = AN.FPS
    sc.render.fps_base = 1.0
    sc.frame_start = 0
    if not a.no_anim:
        for name, dur, loop in AN.CLIPS:
            frames, poses, rm = AN.sample_clip(ctx, name, dur, loop)
            act, maxloc = AN.write_action(arm, sk, name, frames, loop)
            meta_clips.append({"name": name, "duration": round((len(frames) - 1) / AN.FPS, 5), "loop": bool(loop),
                               "frames": len(frames)})
            step = 2 if len(frames) > 40 else 1
            curve = [[round(f / AN.FPS, 4), round(rm[f][0], 4), round(rm[f][1], 4)] for f in range(0, len(frames), step)]
            if curve[-1][0] < round((len(frames) - 1) / AN.FPS, 4):
                f = len(frames) - 1
                curve.append([round(f / AN.FPS, 4), round(rm[f][0], 4), round(rm[f][1], 4)])
            rm_meta[name] = curve
            log("clip %-11s %.3fs %3d fotogramas (traslación residual %.4f)" % (name, (len(frames) - 1) / AN.FPS, len(frames), maxloc))
        arm.animation_data.action = bpy.data.actions["idle_prone"]
        sc.frame_set(0)

    # ------------------------------------------------------------ guardar .blend y exportar
    for img in bpy.data.images:
        if img.filepath and not img.packed_file:
            try:
                img.pack()
            except Exception as e:
                print("pack", img.name, e)
    if a.blend:
        bpy.context.preferences.filepaths.save_version = 0
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend), compress=True)
        log("guardado %s" % a.blend)
    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm, skin_ob, dress_ob, cut_ob):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    os.makedirs(os.path.dirname(a.out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=a.out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_image_format='AUTO', export_image_quality=90, export_cameras=False, export_lights=False,
        export_extras=False, export_skins=True, export_influence_nb=4, export_all_influences=False,
        export_def_bones=False, export_rest_position_armature=True,
        export_animations=not a.no_anim, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_frame_step=1, export_optimize_animation_size=False, export_anim_single_armature=True,
        export_reset_pose_bones=True, export_bake_animation=False, export_morph=False)
    log("exportado %s (%.0f KB)" % (a.out, os.path.getsize(a.out) / 1024))

    # ------------------------------------------------------------ meta
    import cw_meta as MT
    meta = MT.crawler_meta(a.out, body, ctx, meta_clips, rm_meta, tris, mb_s, mb_d, mb_c)
    if os.path.exists(a.meta):
        try:
            old = json.load(open(a.meta, encoding="utf-8"))
            if "arm" in old:
                meta["arm"] = old["arm"]           # lo escribe build_arm.py
        except Exception:
            pass
    with open(a.meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
    log("meta -> %s" % a.meta)


main()
