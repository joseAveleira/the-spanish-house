# Brazo de Amparo que sale del agujero del armario y agarra la muñeca del jugador:
# antebrazo desnudo (desde el codo) y mano gris con uñas largas y negras. GLB con esqueleto,
# piel, 4 animaciones y texturas incrustadas; añade la sección "arm" a crawler.meta.json.
# Uso (desde la raíz del proyecto, Blender 5.2, ~40 s):
#   blender --background --factory-startup --python tools/blender/crawler/build_arm.py -- \
#       [--out public/assets/blender/crawler_arm.glb] [--meta public/assets/blender/crawler.meta.json]
# Ejes glTF: el brazo apunta a +Z (sale del agujero), palma hacia -Y, origen en el codo. Metros.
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

import cw_util as U  # noqa: E402
import cw_sdf as S  # noqa: E402
import cw_skel as K  # noqa: E402
from cw_skel import nrm, rot, rx, D, I3  # noqa: E402
import cw_body as B  # noqa: E402
import cw_rig as RG  # noqa: E402
import cw_anim as AN  # noqa: E402
import cw_tex as TX  # noqa: E402
import cw_glb as GL  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
OUTDIR = os.path.join(ROOT, "public", "assets", "blender")
FING = ["%s_%d_R" % (f, i) for f in K.FINGERS for i in (1, 2)]
ORDER = ["arm_root", "forearm_R", "hand_R"] + FING
RENAME = {"arm_root": "arm_root", "forearm_R": "forearm", "hand_R": "hand"}
RENAME.update({b: b[:-2] for b in FING})
GRAB_C = np.array([0.0, 0.0, 0.42])      # centro del cilindro (muñeca del jugador)
GRAB_AX = np.array([1.0, 0.0, 0.0])
GRAB_R = 0.03
EMERGE_Z = 0.35
TRI_BUDGET = 3500


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(OUTDIR, "crawler_arm.glb"))
    ap.add_argument("--meta", default=os.path.join(OUTDIR, "crawler.meta.json"))
    ap.add_argument("--tex", default=os.path.join(HERE, "textures"))
    ap.add_argument("--texsize", type=int, default=1024)
    return ap.parse_args(argv)


def log(msg, t0=[time.time()]):
    print("[arm] %6.1fs  %s" % (time.time() - t0[0], msg), flush=True)


def frame2(y, x):
    Y = nrm(y)
    X = nrm(np.asarray(x, float) - Y * np.dot(x, Y))
    return np.stack([X, Y, np.cross(X, Y)], 1)


class ArmBody:
    """Mismo interfaz que cw_body.Body, para el antebrazo y la mano derechos en la pose del brazo."""

    def __init__(self):
        L = K.standing_layout()
        lay = {n: L[n] for n in ORDER if n in L}
        E = np.array(L["forearm_R"][0])
        W = np.array(L["forearm_R"][1])
        ufa = nrm(W - E)
        lay["arm_root"] = (tuple(E), tuple(E - ufa * 0.05), None)
        lay["forearm_R"] = (tuple(E), tuple(W), "arm_root")
        self.sk = K.Skeleton(layout=lay, order=ORDER)
        sk = self.sk
        nR = K.mir(K.HAND_N, -1.0)
        self.root_R = frame2((0, 0, 1), (0, -1, 0)) @ frame2(ufa, nR).T
        p = K.Pose()
        p.hips_R = I3
        p.root_R = self.root_R
        p.root_t = np.zeros(3)
        for f in K.FINGERS[1:]:
            p.delta.update(K.curl(sk, "R", f, 10, 22, spread=6))
        p.delta.update(K.thumb_pose(sk, "R", 12, 8, 12))
        self.pose = p
        self.G, self.P = sk.fk(p)
        self.Rw, self.Hw, self.Tw = sk.world_frames(self.G, self.P)
        full = K.Skeleton()
        pcs = [B.mirror_piece(pc) for pc in B.forearm_pieces(full, False) + B.hand_pieces(full, "bare")]
        self.defs = {"arm_R": pcs}
        self.posed = {"arm_R": B.pose_pieces(pcs, sk, self.G, self.P)}
        yf = self.Rw["forearm_R"][:, 1]
        self.cuts = {"arm_R": [(self.Hw["forearm_R"] - yf * 0.016, yf)]}
        self.grids = {}

    def to_world(self, bone, p_stand):
        return self.sk.xform_point(bone, self.G, self.P, p_stand)

    def to_stand(self, bone, p_world):
        return (np.asarray(p_world, float) - self.P[bone]) @ self.G[bone] + self.sk.head0[bone]

    def grid(self, region):
        if region not in self.grids:
            self.grids[region] = B.build_region(region, self.posed[region], self.cuts[region], res=0.0006)
        return self.grids[region]

    def drop_grid(self, region):
        self.grids.pop(region, None)


# ---------------------------------------------------------------------- poses del brazo
def world_delta(G_par, Rw, d0):
    """Delta que añade una rotación del mundo Rw al hueso (sobre su cabeza)."""
    return G_par.T @ Rw @ G_par @ d0


def finger_pts(sk, f):
    """Puntos (referencia de pie, mano derecha) a lo largo del dedo y sus radios: _1 y _2."""
    s = -1.0
    bL1, bL2 = "%s_1_L" % f, "%s_2_L" % f
    full = K.Skeleton()
    A, B_, C = full.head0[bL1], full.head0[bL2], full.tail0[bL2]
    nL = K.HAND_N
    uf = nrm(C - B_)
    L2 = np.linalg.norm(C - B_)
    kax = nrm(np.cross(uf, nL))
    if f == "thumb":
        Dj = B_ + uf * 0.52 * L2
        ud = nrm(np.cross(np.cross(uf, nL), uf) * 0.15 + uf)
        tip = Dj + ud * (0.48 * L2 - 0.003)
        r = 0.0068
    else:
        Dj = B_ + uf * 0.56 * L2
        ud = rot(kax, D(12)) @ uf
        tip = Dj + ud * (0.44 * L2 - 0.003)
        r = {"index": 0.0071, "middle": 0.0074, "ring": 0.0069, "pinky": 0.0060}[f]
    pad = tip - 0.004 * ud + 0.0012 * nL
    pts1 = [(A + 0.5 * (B_ - A), r)]
    pts2 = [(B_, r * 0.95), (B_ + 0.5 * (Dj - B_), r * 0.85), (Dj, r * 0.8), (pad, r * 0.66), (tip + ud * 0.002, r * 0.6)]
    m = lambda q: K.mir(q, s)
    return [(m(q), rr) for q, rr in pts1], [(m(q), rr) for q, rr in pts2]


def cyl_dist(P):
    rel = P - GRAB_C
    rel = rel - np.outer(rel @ GRAB_AX, GRAB_AX)
    return np.linalg.norm(rel, axis=1)


def grab_base(arm, pitch, ext, dz):
    sk = arm.sk
    p = arm.pose.copy()
    Rw = rx(D(-pitch))
    p.delta["forearm_R"] = world_delta(arm.G["arm_root"], Rw, I3)
    G, P = sk.fk(p)
    p.delta["hand_R"] = world_delta(G["forearm_R"], rx(D(-ext)), I3)
    p.offset["forearm_R"] = np.array([0.0, 0.0, dz])
    return p


def palm_point(arm, G, P):
    sk = arm.sk
    W = sk.head0["hand_R"]
    u, n = K.mir(K.HAND_U, -1.0), K.mir(K.HAND_N, -1.0)
    return sk.xform_point("hand_R", G, P, W + 0.040 * u + 0.0105 * n)


def solve_grab(arm):
    """Inclinación del antebrazo, extensión de la muñeca, avance y flexiones de cada dedo
    para cerrar la mano sobre el cilindro."""
    sk = arm.sk
    best = None
    for pitch in np.arange(2.0, 16.1, 1.0):
        for ext in np.arange(0.0, 30.1, 2.5):
            p = grab_base(arm, pitch, ext, 0.0)
            G, P = sk.fk(p)
            pp = palm_point(arm, G, P)
            dz = GRAB_C[2] - 0.014 - pp[2]          # la palma algo por detrás: los dedos abrazan por arriba y delante
            err = (pp[1] - (GRAB_R + 0.0015)) ** 2 + 0.002 * (ext / 30) ** 2
            if best is None or err < best[0]:
                best = (err, pitch, ext, dz)
    _, pitch, ext, dz = best
    curls = {}
    p0 = grab_base(arm, pitch, ext, dz)
    for f in ("index", "middle", "ring", "pinky"):
        pts1, pts2 = finger_pts(sk, f)
        bestf = None
        for a1 in np.arange(15.0, 85.1, 2.5):
            for kr in np.arange(1.0, 1.85, 0.05):        # agarre de fuerza: la falange media se dobla más
                a2 = a1 * kr
                if a2 > 125:
                    continue
                p = p0.copy()
                p.delta.update(K.curl(sk, "R", f, a1, a2, spread=1.0))
                G, P = sk.fk(p)
                q1 = np.array([sk.xform_point("%s_1_R" % f, G, P, q) for q, r in pts1])
                q2 = np.array([sk.xform_point("%s_2_R" % f, G, P, q) for q, r in pts2])
                r1 = np.array([r for q, r in pts1])
                r2 = np.array([r for q, r in pts2])
                d1, d2 = cyl_dist(q1) - r1 - GRAB_R, cyl_dist(q2) - r2 - GRAB_R
                pen = np.minimum(np.concatenate([d1, d2]), 0)
                cost = 80 * (pen ** 2).sum() + d2[3] ** 2 + 0.8 * d2[2] ** 2 + 0.6 * d2[1] ** 2 + 0.3 * d2[0] ** 2 + 0.2 * d1[0] ** 2
                if bestf is None or cost < bestf[0]:
                    bestf = (cost, a1, a2, d2.round(4))
        curls[f] = (bestf[1], bestf[2])
    pts1, pts2 = finger_pts(sk, "thumb")
    bestt = None
    for opp in np.arange(0.0, 70.1, 5.0):
        for a1 in np.arange(0.0, 60.1, 5.0):
            for a2 in np.arange(0.0, 80.1, 5.0):
                p = p0.copy()
                p.delta.update(K.thumb_pose(sk, "R", opp, a1, a2))
                G, P = sk.fk(p)
                q2 = np.array([sk.xform_point("thumb_2_R", G, P, q) for q, r in pts2])
                r2 = np.array([r for q, r in pts2])
                d2 = cyl_dist(q2) - r2 - GRAB_R
                pen = np.minimum(d2, 0)
                # el pulgar abraza por el lado contrario a los dedos (debajo y delante)
                below = max(0.0, q2[3][1] + 0.005)
                cost = 80 * (pen ** 2).sum() + d2[3] ** 2 + 0.5 * d2[1] ** 2 + 0.4 * below ** 2
                if bestt is None or cost < bestt[0]:
                    bestt = (cost, opp, a1, a2)
    return dict(pitch=float(pitch), ext=float(ext), dz=float(dz), curls=curls, thumb=tuple(float(v) for v in bestt[1:]))


def arm_pose(arm, sol, k_pos, k_close, squeeze=0.0, spread=0.0, claw=0.0, flick=0.0, dz=None, tremor=0.0, lift=0.0):
    """k_pos: 0 = reposo, 1 = posición de agarre (inclinación, muñeca); k_close: 0 abierta, 1 cerrada."""
    sk = arm.sk
    pitch = sol["pitch"] * k_pos + lift
    ext = sol["ext"] * k_pos - flick
    p = grab_base(arm, pitch, ext, 0.0 if dz is None else dz)
    if tremor:
        G, P = sk.fk(p)
        p.delta["hand_R"] = p.delta["hand_R"] @ rot(np.array([0.3, 1.0, 0.2]), D(tremor))
    for f in ("index", "middle", "ring", "pinky"):
        a1c, a2c = sol["curls"][f]
        a1 = AN.lerp(10.0, a1c, k_close) + squeeze * 1.5 + claw * 30.0 - spread * 14.0
        a2 = AN.lerp(22.0, a2c, k_close) + squeeze * 2.0 + claw * 45.0 - spread * 16.0
        p.delta.update(K.curl(sk, "R", f, a1, a2, spread=AN.lerp(6.0, 1.0, k_close) + spread * 10.0))
    o, t1, t2 = sol["thumb"]
    p.delta.update(K.thumb_pose(sk, "R", AN.lerp(12.0, o, k_close), AN.lerp(8.0, t1, k_close) + squeeze * 3.0,
                                AN.lerp(12.0, t2, k_close) + squeeze * 4.0 + claw * 20.0))
    return p


def clip_arm(arm, sol, name, t):
    e = AN.ease
    dzg = sol["dz"]
    if name == "emerge":                 # 0,35 s: sale disparado 0,35 m y abre la garra
        u = t / 0.35
        z = -EMERGE_Z * (1 - AN.ease_out3(u))
        return arm_pose(arm, sol, 0.0, 0.0, claw=1.0 - e(u / 0.8), spread=0.6 * AN.pulse(u, 0.55, 1.2), flick=-18.0 * (1 - e(u)), dz=z)
    if name == "grab":                   # 0,2 s: se lanza a la muñeca y cierra los dedos
        u = t / 0.2
        return arm_pose(arm, sol, e(u / 0.7), AN.ease_in2(u), spread=0.5 * AN.pulse(u, 0.0, 0.5), dz=dzg * AN.ease_out3(u))
    if name == "squeeze":                # 0,6 s en bucle: dos apretones con tirón hacia el agujero
        T = 0.6
        sq = AN.pulse(t, 0.02, 0.26) + 0.8 * AN.pulse(t, 0.32, 0.56)
        trem = 1.6 * math.sin(2 * math.pi * 5 * t / T)
        return arm_pose(arm, sol, 1.0, 1.0, squeeze=sq, dz=dzg - 0.004 * sq, tremor=trem)
    if name == "release":                # 0,5 s: abre la mano por encima de la muñeca y se retira al agujero
        u1 = e(t / 0.15)
        u2 = e((t - 0.15) / 0.35)
        z = AN.lerp(dzg, -EMERGE_Z, AN.ease_in2((t - 0.15) / 0.35) if t > 0.15 else 0.0)
        back = AN.clamp01((dzg - z) / 0.12)          # la inclinación se suelta cuando ya ha salido de la muñeca
        return arm_pose(arm, sol, 1.0 - back, 1.0 - u1, spread=0.8 * u1 * (1 - u2), claw=0.8 * u2, dz=z,
                        lift=6.0 * u1 * (1 - back))
    raise KeyError(name)


ARM_CLIPS = [("emerge", 0.35, False), ("grab", 0.2, False), ("squeeze", 0.6, True), ("release", 0.5, False)]


# ---------------------------------------------------------------------- principal
def main():
    a = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    os.makedirs(a.tex, exist_ok=True)
    arm = ArmBody()
    sk = arm.sk
    log("esqueleto %d huesos; muñeca en %s" % (len(sk.order), arm.Hw["hand_R"].round(3)))
    G = arm.grid("arm_R")
    V, Q = G.mesh()
    hi = U.make_mesh("arm_hi", V, Q)
    yf = arm.Rw["forearm_R"][:, 1]
    along = (V - arm.Hw["hand_R"]) @ yf
    wts = np.clip(0.3 + 0.6 * U.smoothstep(-0.03, 0.01, along), 0, 1)
    nV, nF, nB = B.nail_meshes(arm)
    n_nail = sum(U.tri_count_F(f) for f in nF)
    lo = U.decimate(hi, TRI_BUDGET - n_nail, weights=wts, vg_factor=3.0, name="arm_lo")
    U.remove(hi)
    Vl, Fl = U.mesh_arrays(lo)
    U.remove(lo)
    log("malla %d tris + uñas %d" % (U.tri_count_F(Fl), n_nail))
    mb = U.MB()
    b0 = mb.add_verts(Vl, region=np.zeros(len(Vl)))
    for f in Fl:
        mb.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 0)
    nail_rng = []
    for Vn, Fn, bn in zip(nV, nF, nB):
        b0 = mb.add_verts(Vn, region=np.zeros(len(Vn)))
        for f in Fn:
            mb.add_face(tuple(b0 + i for i in f), np.zeros((len(f), 2)), 0)
        nail_rng.append((b0, mb.n, bn))
    m_tmp = bpy.data.materials.new("tmp_arm")
    ob = U.make_object("crawler_arm", mb, [m_tmp])
    U.smart_uv(ob, margin=0.004, angle=62.0)
    U.select_only([ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = ob.data
    uvl = me.uv_layers.active
    uv = np.empty(len(me.loops) * 2, np.float32)
    uvl.data.foreach_get("uv", uv)
    uv = uv.reshape(-1, 2)
    ls = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_start", ls)
    lt = np.empty(len(me.polygons), np.int64)
    me.polygons.foreach_get("loop_total", lt)
    FUV = [uv[ls[i]:ls[i] + lt[i]].astype(np.float64) for i in range(len(me.polygons))]
    Vall = mb.verts()
    ao = TX.vertex_ao(Vall, mb.F, rays=16, dist=0.03)
    N = TX.vertex_normals(Vall, mb.F)
    R = TX.rasterize(Vall, mb.F, FUV, a.texsize, {"N": N, "region": mb.attr("region", 0), "ao_v": ao})
    alb, nmap, orm = TX.paint_skin(arm, R, ["arm_R"], a.texsize)
    del R
    img_a = U.save_image(alb, os.path.join(a.tex, "crawler_arm_albedo.jpg"), 90)
    img_n = U.save_image(nmap, os.path.join(a.tex, "crawler_arm_normal.jpg"), 92, colorspace='Non-Color')
    img_o = U.save_image(orm, os.path.join(a.tex, "crawler_arm_orm.jpg"), 90, colorspace='Non-Color')
    arm.drop_grid("arm_R")
    m = TX.material("crawler_arm_skin", rough=0.64, base_img=img_a, orm_img=img_o, normal_img=img_n)
    me.materials[0] = m
    bpy.data.materials.remove(m_tmp)
    log("texturas")
    # esqueleto y pesos
    rig = RG.build_armature(arm, name="crawler_arm_rig", rename=RENAME)
    bones = ["forearm_R", "hand_R"] + FING
    w = RG.skin_weights(arm, "arm_R", Vl, Fl, bones)
    wt = RG.W(len(Vl))
    for k, v in w.items():
        wt.add(k, v)
    ws = [wt.finalize()]
    for Vn, Fn, bn in zip(nV, nF, nB):
        ws.append({bn: np.ones(len(Vn))})
    W_ = RG.merge(*ws)
    RG.apply_weights(ob, {RENAME[k]: v for k, v in W_.items()}, rig)
    # agarre resuelto
    sol = solve_grab(arm)
    log("agarre: inclinación %.1f°, muñeca %.1f°, avance %.3f m, dedos %s, pulgar %s" % (
        sol["pitch"], sol["ext"], sol["dz"], {k: tuple(round(x, 1) for x in v) for k, v in sol["curls"].items()}, sol["thumb"]))
    sc.render.fps = 60
    sc.frame_start = 0
    clips_meta = []
    for name, dur, loop in ARM_CLIPS:
        n = int(round(dur * 60))
        frames = []
        for f in range(n + 1):
            p = clip_arm(arm, sol, name, f / 60.0)
            frames.append(sk.fk(p))
        AN.write_action(rig, sk, name, frames, loop, loc_bones=("forearm_R",), rename=RENAME)
        clips_meta.append({"name": name, "duration": round(n / 60.0, 5), "loop": loop, "frames": n + 1})
    log("clips %s" % [c["name"] for c in clips_meta])
    # exportar
    bpy.ops.object.select_all(action='DESELECT')
    for o in (rig, ob):
        o.select_set(True)
    bpy.context.view_layer.objects.active = rig
    rig.animation_data.action = None
    for pb in rig.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
    bpy.ops.export_scene.gltf(
        filepath=a.out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_image_format='AUTO', export_image_quality=90, export_cameras=False, export_lights=False,
        export_extras=False, export_skins=True, export_influence_nb=4, export_all_influences=False,
        export_def_bones=False, export_rest_position_armature=True, export_animations=True,
        export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1,
        export_optimize_animation_size=False, export_anim_single_armature=True, export_reset_pose_bones=True,
        export_bake_animation=False, export_morph=False)
    log("exportado %s (%.0f KB)" % (a.out, os.path.getsize(a.out) / 1024))
    # meta (sección "arm" de crawler.meta.json)
    g = GL.GLB(a.out)
    scn = GL.Scene(g)
    jidx = {n_: i for i, n_ in enumerate(scn.jnames)}
    kps = {}
    W0 = scn.world()
    for name, bone, pst in (("palm", "hand_R", sk.head0["hand_R"] + 0.040 * K.mir(K.HAND_U, -1) + 0.0105 * K.mir(K.HAND_N, -1)),
                            ("fingertip_middle", "middle_2_R", sk.tail0["middle_2_R"]),
                            ("thumb_tip", "thumb_2_R", sk.tail0["thumb_2_R"]),
                            ("wrist", "hand_R", sk.head0["hand_R"]), ("elbow", "forearm_R", sk.head0["forearm_R"])):
        rest = arm.to_world(bone, pst)
        jb = RENAME[bone]
        off = (scn.ibm[jidx[jb]] @ np.r_[rest, 1.0])[:3]
        kps[name] = {"bone": jb, "offset": [round(float(x), 5) for x in off], "rest": [round(float(x), 5) for x in rest]}
    lo_ = np.full(3, np.inf)
    hi_ = -lo_
    for mm in g.js["meshes"]:
        for pr in mm["primitives"]:
            acc = g.js["accessors"][pr["attributes"]["POSITION"]]
            lo_ = np.minimum(lo_, acc["min"])
            hi_ = np.maximum(hi_, acc["max"])
    tri = sum(g.js["accessors"][pr["indices"]]["count"] // 3 for mm in g.js["meshes"] for pr in mm["primitives"])
    dzg = sol["dz"]
    arm_meta = {
        "asset": "crawler_arm.glb",
        "what": "Amparo's bare grey right forearm (from the elbow) and hand, long dark broken nails",
        "units": "meters",
        "axes": "glTF: the arm points along +Z (out of the hole), +Y up, the palm faces -Y in the rest pose",
        "origin": "elbow in the rest pose (= end of 'emerge'); arm_root is never animated",
        "bones": ["arm_root", "forearm", "hand"] + [RENAME[b] for b in FING],
        "bone_parents": {RENAME[n_]: (RENAME[sk.parent[n_]] if sk.parent[n_] else None) for n_ in ORDER},
        "clips": clips_meta,
        "forearm_translation_z": {"emerge": [-EMERGE_Z, 0.0], "grab": [0.0, round(dzg, 4)], "squeeze": [round(dzg - 0.004, 4), round(dzg, 4)],
                                  "release": [round(dzg, 4), -EMERGE_Z]},
        "forearm_translation_note": "the 'forearm' joint slides along +Z (the whole arm shoots out); the grab adds a "
                                    "small lunge and the forearm tilts up ~%.0f deg so the palm lands on top of the wrist" % sol["pitch"],
        "grab_center": [round(float(x), 4) for x in GRAB_C],
        "grab_axis": [1.0, 0.0, 0.0],
        "grab_radius": GRAB_R,
        "grab_note": "at the end of 'grab' (and during 'squeeze') the fingers close around a 6 cm cylinder centred "
                     "0.42 m from the origin on +Z, axis along local X, palm on top (+Y side), thumb underneath. "
                     "Place the asset so grab_center sits on the player's wrist and local X follows the forearm.",
        "wall_face_z": round(dzg + 0.04, 3),
        "wall_note": "keep the hole's front face at local z >= wall_face_z so the cut at the elbow stays hidden "
                     "(the elbow reaches z = %.3f during grab/squeeze)" % dzg,
        "keypoints": kps,
        "bbox_rest": {"min": [round(float(x), 4) for x in lo_], "max": [round(float(x), 4) for x in hi_]},
        "triangles": int(tri),
        "materials": {"crawler_arm_skin": "albedo, normal, ORM (R=AO, G=rough)"},
        "events": {"emerge_out_s": 0.35, "grab_closed_s": 0.2, "squeeze_pulses_s": [0.14, 0.44], "release_open_s": 0.15,
                   "release_hidden_s": 0.5},
        "grab_solution": sol,
    }
    meta = {}
    if os.path.exists(a.meta):
        meta = json.load(open(a.meta, encoding="utf-8"))
    meta["arm"] = arm_meta
    with open(a.meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
    log("meta: sección 'arm' en %s" % a.meta)


main()
