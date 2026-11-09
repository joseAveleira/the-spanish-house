# Esqueleto (nombres exactos del contrato) y pesos de piel calculados por regiones.
# Convención de huesos: eje local Y = de la cabeza a la cola del hueso; X local lo más
# alineado posible con +X glTF (izquierda del ratón).
import math
import numpy as np
import bpy
from mathutils import Vector
import ms_params as P
import ms_util as U
import ms_body as B


def _v(p_gl):
    return Vector(U.gl2bl(np.asarray(p_gl, np.float64)).tolist())


def bone_layout(lm):
    """Cabeza/cola (glTF) y padre de cada hueso a partir de los puntos de referencia 'lm'."""
    L = {}
    L["root"] = ((0, 0, 0), (0, 0, 0.008), None)
    par = {"hips": "root", "spine1": "hips", "spine2": "spine1", "chest": "spine2", "neck": "chest",
           "head": "neck", "jaw": "head", "nose": "head"}
    for k, (h, t) in P.SPINE.items():
        L[k] = (h, t, par[k])
    L["nose_tip"] = (tuple(P.NOSE_TIP), tuple(P.NOSE_TIP + np.array([0, 0, 0.002])), "nose")
    L["mouth"] = (tuple(P.MOUTH_PT), tuple(P.MOUTH_PT + np.array([0, 0, 0.002])), "head")
    for s, sfx in ((1, "L"), (-1, "R")):
        e = lm["ear_" + sfx]
        L["ear_" + sfx] = (tuple(e["base"] + e["up"] * 0.0008), tuple(e["base"] + e["up"] * 0.0110), "head")
        m = lambda p: tuple(B.mirror(p, s))
        L["arm_" + sfx] = (m(P.F_SHOULDER), m(P.F_ELBOW), "chest")
        L["forearm_" + sfx] = (m(P.F_ELBOW), m(P.F_WRIST), "arm_" + sfx)
        L["hand_" + sfx] = (m(P.F_WRIST), m(P.F_KNUCKLE), "forearm_" + sfx)
        fc = lm["fclaw_" + sfx]
        L["fclaw_" + sfx] = (tuple(fc), tuple(fc + np.array([0, 0, 0.002])), "hand_" + sfx)
        L["thigh_" + sfx] = (m(P.H_HIP), m(P.H_KNEE), "hips")
        L["shin_" + sfx] = (m(P.H_KNEE), m(P.H_ANKLE), "thigh_" + sfx)
        L["foot_" + sfx] = (m(P.H_ANKLE), m(P.H_TOEBASE), "shin_" + sfx)
        hc = lm["hclaw_" + sfx]
        L["hclaw_" + sfx] = (tuple(hc), tuple(hc + np.array([0, 0, 0.002])), "foot_" + sfx)
    tp = lm["tail_path"]
    s = U.arclen(tp)
    pts = U.resample(tp, s_new=np.linspace(0, s[-1], 9))
    for i in range(8):
        L["tail%d" % (i + 1)] = (tuple(pts[i]), tuple(pts[i + 1]), "hips" if i == 0 else "tail%d" % i)
    return L


def build_armature(lm, name="mouse_rig"):
    L = bone_layout(lm)
    ad = bpy.data.armatures.new(name)
    ad.display_type = 'STICK'
    ob = bpy.data.objects.new(name, ad)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = ad.edit_bones
    for nm in P.ALL_BONES:
        h, t, _ = L[nm]
        b = eb.new(nm)
        b.head = _v(h)
        b.tail = _v(t)
        y = (b.tail - b.head).normalized()
        x = Vector((1.0, 0.0, 0.0))
        xt = x - y * x.dot(y)
        if xt.length < 1e-4:
            xt = Vector((0.0, 0.0, 1.0)) - y * y.z
        xt.normalize()
        b.align_roll(xt.cross(y))
        b.use_deform = nm in P.DEFORM_BONES
    for nm in P.ALL_BONES:
        p = L[nm][2]
        if p:
            eb[nm].parent = eb[p]
            eb[nm].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return ob

# ====================================================================== pesos


def _chain(x, joints, widths):
    """Partición de la unidad a lo largo de una coordenada: len(joints)+1 huesos."""
    s = [U.smoothstep(j - w, j + w, x) for j, w in zip(joints, widths)]
    out = []
    for k in range(len(joints) + 1):
        w = np.ones_like(x)
        if k > 0:
            w = w * s[k - 1]
        if k < len(joints):
            w = w * (1 - s[k])
        out.append(w)
    return out


def _seg_dist(p, a, b):
    a, b = np.asarray(a), np.asarray(b)
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - (a + t[:, None] * ab), axis=1), t


class W:
    """Pesos por vértice: diccionario hueso -> array."""

    def __init__(self, n):
        self.n = n
        self.w = {}

    def add(self, bone, vals, mask=None):
        vals = np.asarray(vals, np.float64)
        if vals.ndim == 0:
            vals = np.full(self.n, float(vals))
        if mask is not None:
            vals = np.where(mask, vals, 0.0)
        self.w[bone] = self.w.get(bone, np.zeros(self.n)) + vals

    def scale(self, factor, mask=None):
        for k in self.w:
            self.w[k] = self.w[k] * (factor if mask is None else np.where(mask, factor, 1.0))

    def take(self, bone, amount, mask=None):
        """Sustituye una fracción 'amount' del peso actual por 'bone'."""
        amount = np.clip(np.asarray(amount, np.float64), 0, 1)
        if mask is not None:
            amount = np.where(mask, amount, 0.0)
        self.scale(1.0 - amount)
        self.add(bone, amount)

    def finalize(self, kmax=4):
        names = list(self.w)
        M = np.stack([self.w[k] for k in names], 1)
        M = np.clip(M, 0, None)
        if M.shape[1] > kmax:
            idx = np.argsort(-M, axis=1)[:, kmax:]
            np.put_along_axis(M, idx, 0.0, axis=1)
        s = M.sum(1, keepdims=True)
        M = M / np.maximum(s, 1e-12)
        M[M < 0.004] = 0.0
        M = M / np.maximum(M.sum(1, keepdims=True), 1e-12)
        return {k: M[:, i] for i, k in enumerate(names) if M[:, i].max() > 0}


SPINE_JOINTS = [-0.0170, -0.0060, 0.0040, 0.0135, 0.0205]
SPINE_WIDTHS = [0.0060, 0.0055, 0.0055, 0.0045, 0.0040]
SPINE_NAMES = ["hips", "spine1", "spine2", "chest", "neck", "head"]


def body_weights(mb, info):
    """Pesos de la malla del cuerpo (tronco + cola + orejas + patas)."""
    V = mb.verts()
    n = len(V)
    part = mb.attr("part", -1).astype(int)
    tpar = mb.attr("tpar", 0.0)
    jaw = mb.attr("jaw", 0.0)
    seg = mb.attr("seg", 0.0).astype(int)
    theta = mb.attr("theta", 0.0)
    wt = W(n)
    trunk = part == B.TRUNK
    z = V[:, 2]
    # --- columna (tronco y orejas usan la misma partición en z)
    ch = _chain(z, SPINE_JOINTS, SPINE_WIDTHS)
    for nm, w in zip(SPINE_NAMES, ch):
        wt.add(nm, w, trunk)
    # grupa -> tail1 (mitad en el último anillo; la cola continúa)
    wt.take("tail1", 0.5 * U.smoothstep(-0.0322, -0.0362, z), trunk)
    # --- mandíbula
    T = info["trunk"]
    zs, ia, ib, J = T["zs"], T["ia"], T["ib"], T["J"]
    NH = P.N_HEAD
    thm = 2 * math.pi * J / NH
    ths = np.where(theta > math.pi, theta - 2 * math.pi, theta)
    zb = zs[ib]
    wj = np.zeros(n)
    wj[jaw > 0.5] = 1.0
    ring = T["ring_idx"]
    for (i, j) in T["jaw_inner"]:
        wj[ring[i][j]] = 1.0 if i < ib else 0.55
    for j in (J, NH - J):
        wj[ring[ib][j % NH]] = 0.30
    # garganta detrás de la comisura (se estira al abrir)
    fa = U.smoothstep(thm + 0.30, thm - 0.05, np.abs(ths))
    fz = U.smoothstep(zb - 0.0050, zb - 0.0002, z)
    throat = trunk & (z < zb - 0.0002) & (jaw < 0.5)
    wj = np.where(throat, np.maximum(wj, 0.5 * fa * fz), wj)
    wt.take("jaw", wj, trunk)
    # --- nariz (punta del hocico, sin el colgajo)
    wn = U.smoothstep(0.0345, 0.0398, z) * (1 - wj)
    wt.take("nose", wn, trunk)
    # --- hombros y ancas: la piel sigue a la pata
    for s, sfx in ((1, "L"), (-1, "R")):
        same = trunk & (np.sign(V[:, 0]) == s)
        S_, E_, W_ = (B.mirror(p, s) for p in (P.F_SHOULDER, P.F_ELBOW, P.F_WRIST))
        d, _ = _seg_dist(V, S_, E_)
        wt.take("arm_" + sfx, 0.55 * (1 - U.smoothstep(0.0022, 0.0068, d)) * U.smoothstep(0.017, 0.012, V[:, 1]), same)
        d, _ = _seg_dist(V, E_, W_)
        wt.take("forearm_" + sfx, 0.40 * (1 - U.smoothstep(0.0012, 0.0036, d)), same)
        H_, K_, A_ = (B.mirror(p, s) for p in (P.H_HIP, P.H_KNEE, P.H_ANKLE))
        d, _ = _seg_dist(V, H_, K_)
        wt.take("thigh_" + sfx, 0.62 * (1 - U.smoothstep(0.0030, 0.0090, d)) * U.smoothstep(0.022, 0.015, V[:, 1]), same)
        d, _ = _seg_dist(V, K_, A_)
        wt.take("shin_" + sfx, 0.35 * (1 - U.smoothstep(0.0012, 0.0036, d)), same)
    # --- cola
    tail = part == B.TAIL
    L = info["trunk"]["tail_len"]
    sl = tpar * L
    joints = [k * L / 8 for k in range(1, 8)]
    chs = _chain(sl, joints, [0.0028] * 7)
    for k, w in enumerate(chs):
        wt.add("tail%d" % (k + 1), w, tail)
    wt.take("hips", 0.5 * (1 - U.smoothstep(0.0, 0.0035, sl)), tail)
    # --- orejas
    for prt, sfx in ((B.EAR_L, "L"), (B.EAR_R, "R")):
        m = part == prt
        wt.add("head", 1.0, m)
        wt.take("ear_" + sfx, U.smoothstep(0.02, 0.42, tpar), m)
    # --- patas
    for prt, sfx in ((B.FLEG_L, "L"), (B.FLEG_R, "R")):
        m = part == prt
        li = info["fleg_" + sfx]
        tube = m & (seg == B.SEG_TUBE)
        c = _chain(tpar, [0.05, li["sE"], li["sW"]], [0.05, 0.07, 0.045])
        for nm, w in zip(["chest", "arm_" + sfx, "forearm_" + sfx, "hand_" + sfx], c):
            wt.add(nm, w, tube)
        wt.add("hand_" + sfx, 1.0, m & (seg != B.SEG_TUBE))
    for prt, sfx in ((B.HLEG_L, "L"), (B.HLEG_R, "R")):
        m = part == prt
        li = info["hleg_" + sfx]
        tube = m & (seg == B.SEG_TUBE)
        c = _chain(tpar, [0.04, li["sK"], 0.60], [0.04, 0.06, 0.035])
        for nm, w in zip(["hips", "thigh_" + sfx, "shin_" + sfx, "foot_" + sfx], c):
            wt.add(nm, w, tube)
        foot = m & (seg == B.SEG_FOOT)
        # el talón es parte del pie: solo la zona alta junto al tobillo se mezcla un poco con la pierna
        A_ = B.mirror(P.H_ANKLE, 1 if sfx == "L" else -1)
        da = np.linalg.norm(V - A_, axis=1)
        ws = 0.30 * (1 - U.smoothstep(0.0004, 0.0012, da)) * U.smoothstep(0.0012, 0.0019, V[:, 1])
        wt.add("shin_" + sfx, ws, foot)
        wt.add("foot_" + sfx, 1 - ws, foot)
        wt.add("foot_" + sfx, 1.0, m & ((seg == B.SEG_TOE) | (seg == B.SEG_CLAW)))
    return wt.finalize()


def nearest_weights(points, Vsrc, Wsrc, mask=None):
    """Copia los pesos del vértice más cercano de la malla fuente (opcionalmente filtrada)."""
    idx_all = np.arange(len(Vsrc)) if mask is None else np.nonzero(mask)[0]
    Vs = Vsrc[idx_all]
    out = {k: np.zeros(len(points)) for k in Wsrc}
    for i, p in enumerate(points):
        j = idx_all[np.argmin(((Vs - p) ** 2).sum(1))]
        for k in Wsrc:
            out[k][i] = Wsrc[k][j]
    return out


def apply_weights(ob, weights, arm_ob):
    for nm, w in weights.items():
        vg = ob.vertex_groups.get(nm) or ob.vertex_groups.new(name=nm)
        nz = np.nonzero(w > 0)[0]
        for i in nz:
            vg.add([int(i)], float(w[i]), 'REPLACE')
    mod = ob.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm_ob
    ob.parent = arm_ob
    ob.matrix_parent_inverse.identity()
