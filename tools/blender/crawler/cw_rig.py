# Esqueleto de Blender (pose de enlace = tumbada) y pesos de piel.
#  - Piel: para cada vértice, distancia a las piezas de cada hueso de su región; manda el más
#    cercano y se mezcla con su padre o sus hijos según la anchura de la articulación.
#    La mandíbula se pesa por geometría (por debajo de la boca y delante de la oreja).
#  - Vestido: proyección sobre cadenas de huesos (columna, brazos) y reglas propias para la
#    falda (caderas -> muslos, algo de espinilla en el bajo), el velo, el pelo y los adornos.
import math
import numpy as np

import cw_sdf as S
import cw_skel as K
from cw_skel import nrm
import cw_util as U

# anchura de mezcla (m) de cada hueso con su padre
JOINT_W = {"neck": 0.030, "head": 0.026, "jaw": 0.010,
           "forearm": 0.030, "hand": 0.018, "upperarm": 0.040, "clavicle": 0.040,
           "thigh": 0.050, "shin": 0.034, "foot": 0.022}


def joint_width(child):
    base = child.rsplit("_", 1)[0] if child[-2:] in ("_L", "_R") else child
    if base.endswith("_1"):
        return 0.012 if base.startswith("thumb") else 0.010
    if base.endswith("_2"):
        return 0.008 if base.startswith("thumb") else 0.007
    return JOINT_W.get(base, 0.03)


class W:
    """Pesos por vértice: hueso -> array (copiado de mouse/ms_rig.py)."""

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
        M = M / np.maximum(M.sum(1, keepdims=True), 1e-12)
        M[M < 0.01] = 0.0
        M = M / np.maximum(M.sum(1, keepdims=True), 1e-12)
        return {k: M[:, i] for i, k in enumerate(names) if M[:, i].max() > 0}


def merge(*ws):
    """Une diccionarios de pesos de trozos consecutivos de una malla."""
    out = {}
    n_tot = sum(len(next(iter(w.values()))) for w in ws)
    off = 0
    for w in ws:
        n = len(next(iter(w.values())))
        for k, v in w.items():
            out.setdefault(k, np.zeros(n_tot))[off:off + n] = v
        off += n
    return out


def smoothstep(e0, e1, x):
    return U.smoothstep(e0, e1, x)


def adjacency(nv, F):
    nb = [set() for _ in range(nv)]
    for f in F:
        for i in range(len(f)):
            a, b = f[i], f[(i + 1) % len(f)]
            nb[a].add(b)
            nb[b].add(a)
    return [np.array(sorted(s), int) for s in nb]


def smooth_weights(wd, nb, iters=2, alpha=0.5):
    names = list(wd)
    M = np.stack([wd[k] for k in names], 1)
    for _ in range(iters):
        Mn = M.copy()
        for i, n in enumerate(nb):
            if len(n):
                Mn[i] = (1 - alpha) * M[i] + alpha * M[n].mean(0)
        M = Mn
    M /= np.maximum(M.sum(1, keepdims=True), 1e-12)
    return {k: M[:, i] for i, k in enumerate(names)}


# ====================================================================== piel por piezas
def skin_weights(body, region, V, F, bones, smooth=2):
    sk = body.sk
    pcs = body.posed[region]
    d = S.bone_fields(pcs, V, bones)
    names = list(bones)
    Dm = np.stack([d[b] for b in names], 1)
    b0 = np.argmin(Dm, 1)
    dmin = Dm[np.arange(len(V)), b0]
    wt = np.zeros_like(Dm)
    for j, b in enumerate(names):
        wt[:, j] = (b0 == j).astype(float)
    for j, b in enumerate(names):
        par = sk.parent.get(b)
        kids = [c for c in sk.children.get(b, []) if c in names]
        for c in ([par] if par in names else []) + kids:
            jc = names.index(c)
            width = joint_width(b if c == par else c)
            m = b0 == j
            x = (Dm[m, jc] - dmin[m]) / width
            wt[m, jc] = np.maximum(wt[m, jc], np.clip(1 - x, 0, 1) ** 2)
    wd = {b: wt[:, j] for j, b in enumerate(names)}
    if smooth:
        wd = smooth_weights(wd, adjacency(len(V), F), iters=smooth)
    return wd


def jaw_weights(body, V):
    """Fracción de mandíbula por vértice (geometría en la referencia de pie de la cabeza)."""
    Pst = body.to_stand("head", V)
    x, y, z = Pst[:, 0], Pst[:, 1], Pst[:, 2]
    yb = 1.0600 + 0.20 * np.maximum(0.0, 0.066 - z)
    w = smoothstep(yb + 0.005, yb - 0.004, y)
    w *= smoothstep(-0.030, 0.000, z)                       # detrás de la articulación, nada
    # garganta: por debajo de la barbilla pasa a cuello
    w *= 1.0 - smoothstep(0.035, 0.015, z) * smoothstep(1.040, 1.020, y)
    # labios: corte limpio en la rendija
    lip = (np.abs(x) < 0.019) & (z > 0.058)
    w = np.where(lip, (y < 1.0600).astype(float), w)
    return np.clip(w, 0, 1)


# ====================================================================== cadenas (vestido)
def chain_coord(V, joints):
    J = np.asarray(joints, float)
    seg = np.linalg.norm(np.diff(J, axis=0), axis=1)
    cum = np.r_[0.0, np.cumsum(seg)]
    best = np.full(len(V), np.inf)
    s = np.zeros(len(V))
    dist = np.zeros(len(V))
    for k in range(len(J) - 1):
        a, b = J[k], J[k + 1]
        ab = b - a
        t = ((V - a) @ ab) / (ab @ ab)
        tc = np.clip(t, 0, 1)
        if k == 0:
            tc = np.minimum(t, 1)          # permite seguir antes del primer hueso
        if k == len(J) - 2:
            tc = np.maximum(tc, 0)         # y después del último
        dv = np.linalg.norm(V - (a + tc[:, None] * ab), axis=1)
        m = dv < best
        best[m] = dv[m]
        s[m] = cum[k] + tc[m] * seg[k]
        dist[m] = dv[m]
    return s, cum, dist


def chain_partition(s, cum, widths):
    """Partición de la unidad a lo largo de s: un peso por hueso (len(cum)-1)."""
    joints = cum[1:-1]
    st = [smoothstep(j - w, j + w, s) for j, w in zip(joints, widths)]
    out = []
    for k in range(len(cum) - 1):
        w = np.ones_like(s)
        if k > 0:
            w = w * st[k - 1]
        if k < len(joints):
            w = w * (1 - st[k])
        out.append(w)
    return out


def chain_weights(V, joints, bones, widths):
    s, cum, dist = chain_coord(V, joints)
    ws = chain_partition(s, cum, widths)
    return {b: w for b, w in zip(bones, ws)}, s, dist


def bodice_weights(body, V):
    H, T = body.Hw, body.Tw
    bones = ["hips", "spine1", "spine2", "spine3", "neck"]
    J = [H[b] for b in bones] + [T["neck"]]
    wd, s, dist = chain_weights(V, J, bones, [0.05, 0.05, 0.05, 0.035])
    wt = W(len(V))
    for b, w in wd.items():
        wt.add(b, w)
    for sfx in ("L", "R"):
        a, b = H["clavicle_" + sfx], T["clavicle_" + sfx]
        ab = b - a
        t = np.clip(((V - a) @ ab) / (ab @ ab), 0, 1)
        dcl = np.linalg.norm(V - (a + t[:, None] * ab), axis=1)
        wt.take("clavicle_" + sfx, 0.55 * (1 - smoothstep(0.03, 0.08, dcl)) * smoothstep(0.2, 0.9, t))
        dsh = np.linalg.norm(V - H["upperarm_" + sfx], axis=1)
        wt.take("upperarm_" + sfx, 0.35 * (1 - smoothstep(0.025, 0.06, dsh)))
    return wt.finalize()


def sleeve_weights(body, V, sfx):
    H, T = body.Hw, body.Tw
    bones = ["clavicle_" + sfx, "upperarm_" + sfx, "forearm_" + sfx, "hand_" + sfx]
    J = [H[b] for b in bones] + [T["hand_" + sfx]]
    wd, s, dist = chain_weights(V, J, bones, [0.035, 0.035, 0.016])
    wt = W(len(V))
    for b, w in wd.items():
        wt.add(b, w)
    return wt.finalize()


def skirt_weights(body, V, tpar, info):
    """Falda: caderas y spine1 arriba, muslos hacia el bajo (máx. 85 %), algo de espinilla en el bajo."""
    wc, adir, side = info["wc"], info["adir"], info["side"]
    s = (V - wc) @ adir
    lat = (V - wc) @ side
    if side[0] < 0:
        lat = -lat                 # + = izquierda de la niña
    top = 1.0 - smoothstep(0.0, 0.06, s)
    th = 0.85 * smoothstep(0.03, 0.26, s)
    th = th * (1.0 - 0.5 * smoothstep(0.12, 0.24, np.abs(lat)))     # lo que cae al suelo, más a la cadera
    sh = 0.30 * smoothstep(0.40, 0.56, s)
    wL = smoothstep(-0.045, 0.045, lat)
    out = {"hips": (1 - th) * (1 - 0.45 * top), "spine1": (1 - th) * 0.45 * top,
           "thigh_L": (th - sh) * wL, "thigh_R": (th - sh) * (1 - wL),
           "shin_L": sh * wL, "shin_R": sh * (1 - wL)}
    wt = W(len(V))
    for b, w in out.items():
        wt.add(b, w)
    return wt.finalize()


def veil_weights(body, V, tpar):
    H, T = body.Hw, body.Tw
    bones = ["spine1", "spine2", "spine3"]
    J = [H[b] for b in bones] + [T["spine3"]]
    wd, s, dist = chain_weights(V, J, bones, [0.06, 0.06])
    fv = 0.75 * smoothstep(0.08, 0.40, tpar)
    lower = 0.65 * smoothstep(0.35, 0.80, tpar)
    wt = W(len(V))
    wt.add("head", (1 - lower) * (1 - fv))
    wt.add("veil", (1 - lower) * fv)
    for b, w in wd.items():
        wt.add(b, lower * w)
    return wt.finalize()


def hair_weights(tpar, group):
    wt = W(len(tpar))
    wt.add("head", np.ones(len(tpar)))
    w = smoothstep(0.06, 0.40, tpar)
    wt.take("hair_F", w * (group < 0.5))
    wt.take("hair_B", w * (group >= 0.5))
    return wt.finalize()


def const_weights(n, d):
    return {b: np.full(n, float(w)) for b, w in d.items()}


def copy_nearest(Vdst, Vsrc, Wsrc):
    names = list(Wsrc)
    M = np.stack([Wsrc[k] for k in names], 1)
    out = np.zeros((len(Vdst), len(names)))
    for i, p in enumerate(Vdst):
        j = int(np.argmin(((Vsrc - p) ** 2).sum(1)))
        out[i] = M[j]
    return {k: out[:, i] for i, k in enumerate(names)}


# ====================================================================== Blender
def build_armature(body, name="crawler_rig", bones=None, rename=None):
    import bpy
    from mathutils import Vector
    sk = body.sk
    R, H, T = body.Rw, body.Hw, body.Tw
    bones = bones or sk.order
    ad = bpy.data.armatures.new(name)
    ad.display_type = 'STICK'
    ob = bpy.data.objects.new(name, ad)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = ad.edit_bones
    rn = rename or {}
    for nm in bones:
        b = eb.new(rn.get(nm, nm))
        b.head = Vector(U.gl2bl(H[nm]).tolist())
        b.tail = Vector(U.gl2bl(T[nm]).tolist())
        b.align_roll(Vector(U.gl2bl(R[nm][:, 2]).tolist()))
        b.use_deform = nm not in ("root", "arm_root")
    for nm in bones:
        p = sk.parent.get(nm)
        if p and p in bones:
            eb[rn.get(nm, nm)].parent = eb[rn.get(p, p)]
            eb[rn.get(nm, nm)].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')
    for pb in ob.pose.bones:
        pb.rotation_mode = 'QUATERNION'
    return ob


def apply_weights(ob, weights, arm_ob):
    for nm, w in weights.items():
        vg = ob.vertex_groups.get(nm) or ob.vertex_groups.new(name=nm)
        nz = np.nonzero(w > 0)[0]
        # agrupa por valor para no llamar a add() por vértice
        q = np.round(w[nz] * 1000).astype(int)
        for lvl in np.unique(q):
            idx = nz[q == lvl].tolist()
            vg.add(idx, lvl / 1000.0, 'REPLACE')
    mod = ob.modifiers.new("Armature", 'ARMATURE')
    mod.object = arm_ob
    ob.parent = arm_ob
    ob.matrix_parent_inverse.identity()
