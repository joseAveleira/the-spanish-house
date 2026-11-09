# Texturas de Amparo pintadas con numpy en el espacio UV:
#  1) se rasteriza la malla en el atlas (posición 3D de enlace, normal, parte... por texel),
#  2) la piel toma la normal fina del campo de distancias (SDF) de su región, sin hornear con Cycles,
#  3) color, normal y ORM salen de funciones 3D (venas, cuencas, labios agrietados, uñas negras,
#     guante sucio) y 2D (encaje, cal y mortero en el bajo, barro en las rodillas, pelo, tul, flecos).
# Colores en sRGB 0..1. Fila 0 = abajo (v = 0), como el búfer de píxeles de Blender.
import math
import numpy as np

import cw_util as U
from cw_util import smoothstep, fbm3, fbm2, vnoise3

# ====================================================================== rasterizado (de mouse/ms_tex.py)


def rasterize(V, F, FUV, size, vattrs):
    """V (n,3), F lista de caras, FUV lista de (k,2) por cara. Devuelve imágenes de atributos
    interpolados, la máscara y las derivadas dP/dx, dP/dy por texel (para el espacio tangente)."""
    H = W = size
    out = {k: np.zeros((H, W) + np.shape(a)[1:], np.float64) for k, a in vattrs.items()}
    out["P"] = np.zeros((H, W, 3))
    out["Px"] = np.zeros((H, W, 3))
    out["Py"] = np.zeros((H, W, 3))
    out["face"] = np.full((H, W), -1, np.int32)
    mask = np.zeros((H, W), bool)
    for fi, (f, uv) in enumerate(zip(F, FUV)):
        f = list(f)
        for k in range(1, len(f) - 1):
            ids = [f[0], f[k], f[k + 1]]
            q = np.array([uv[0], uv[k], uv[k + 1]]) * [W, H] - 0.5
            p = V[ids]
            x0, x1 = int(math.floor(q[:, 0].min())), int(math.ceil(q[:, 0].max()))
            y0, y1 = int(math.floor(q[:, 1].min())), int(math.ceil(q[:, 1].max()))
            x0, y0 = max(x0, 0), max(y0, 0)
            x1, y1 = min(x1, W - 1), min(y1, H - 1)
            if x1 < x0 or y1 < y0:
                continue
            Q = np.array([q[1] - q[0], q[2] - q[0]]).T
            det = np.linalg.det(Q)
            if abs(det) < 1e-12:
                continue
            Qi = np.linalg.inv(Q)
            ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
            rel = np.stack([xs - q[0, 0], ys - q[0, 1]], -1)
            l12 = rel @ Qi.T
            l1, l2 = l12[..., 0], l12[..., 1]
            l0 = 1 - l1 - l2
            e = -0.02
            ins = (l0 >= e) & (l1 >= e) & (l2 >= e)
            if not ins.any():
                continue
            yy, xx = ys[ins], xs[ins]
            w0, w1, w2 = l0[ins], l1[ins], l2[ins]
            out["P"][yy, xx] = w0[:, None] * p[0] + w1[:, None] * p[1] + w2[:, None] * p[2]
            for kk, a in vattrs.items():
                av = a[ids]
                if av.ndim == 1:
                    out[kk][yy, xx] = w0 * av[0] + w1 * av[1] + w2 * av[2]
                else:
                    out[kk][yy, xx] = w0[:, None] * av[0] + w1[:, None] * av[1] + w2[:, None] * av[2]
            J = np.array([p[1] - p[0], p[2] - p[0]]).T @ Qi
            out["Px"][yy, xx] = J[:, 0]
            out["Py"][yy, xx] = J[:, 1]
            out["face"][yy, xx] = fi
            mask[yy, xx] = True
    out["mask"] = mask
    return out


def dilate(img, mask, n=8):
    img = img.copy()
    m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(img)
        cnt = np.zeros(m.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            mm = np.roll(np.roll(m, dy, 0), dx, 1)
            ii = np.roll(np.roll(img, dy, 0), dx, 1)
            acc += ii * (mm[..., None] if img.ndim == 3 else mm)
            cnt += mm
        new = (~m) & (cnt > 0)
        if img.ndim == 3:
            img[new] = acc[new] / cnt[new][:, None]
        else:
            img[new] = acc[new] / cnt[new]
        m = m | new
    return img


def vertex_normals(V, F):
    N = np.zeros_like(V)
    for f in F:
        p = V[list(f)]
        n = np.zeros(3)
        for i in range(len(f)):
            n += np.cross(p[i], p[(i + 1) % len(f)])
        N[list(f)] += n
    return U.nrm(N)


def tangent_frame(R):
    """T, B, N por texel a partir de las derivadas del rasterizado (convención de Blender)."""
    N = U.nrm(R["N"])
    T = R["Px"] - N * (R["Px"] * N).sum(-1, keepdims=True)
    T = U.nrm(T)
    B = R["Py"] - N * (R["Py"] * N).sum(-1, keepdims=True)
    B = U.nrm(B)
    return T, B, N


def encode_normal(n_world, T, B, N):
    a = (n_world * T).sum(-1)
    b = (n_world * B).sum(-1)
    c = np.maximum((n_world * N).sum(-1), 0.05)
    v = np.stack([a, b, c], -1)
    v = v / np.linalg.norm(v, axis=-1, keepdims=True)
    return v * 0.5 + 0.5


def vertex_ao(V, F, extra=(), rays=20, dist=0.05, seed=3):
    """Oclusión por vértice con rayos (BVH de Blender). extra: lista de (V, F) que también tapan."""
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    allv = [tuple(v) for v in V]
    allf = [list(f) for f in F]
    for Ve, Fe in extra:
        base = len(allv)
        allv += [tuple(v) for v in Ve]
        allf += [[base + i for i in f] for f in Fe]
    bvh = BVHTree.FromPolygons(allv, allf)
    N = vertex_normals(V, F)
    rng = np.random.default_rng(seed)
    u1, u2 = rng.random(rays), rng.random(rays)
    r = np.sqrt(u1)
    th = 2 * math.pi * u2
    loc = np.stack([r * np.cos(th), r * np.sin(th), np.sqrt(1 - u1)], 1)
    ao = np.ones(len(V))
    for i in range(len(V)):
        n = N[i]
        a = np.array([1.0, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1.0, 0])
        t = U.nrm(np.cross(n, a))
        b = np.cross(n, t)
        dirs = loc[:, 0:1] * t + loc[:, 1:2] * b + loc[:, 2:3] * n
        o = Vector(V[i] + n * 0.0006)
        hits = 0.0
        for d in dirs:
            h = bvh.ray_cast(o, Vector(d), dist)
            if h[0] is not None:
                hits += 1.0 - (h[3] / dist) ** 0.6
        ao[i] = 1.0 - hits / rays
    return ao


def mixc(a, b, t):
    t = np.asarray(t)[..., None]
    return np.asarray(a) * (1 - t) + np.asarray(b) * t


def ridge(x):
    return 1.0 - np.abs(2.0 * x - 1.0)


# ====================================================================== piel
def paint_skin(body, R, regions, size, seed=21):
    """R: rasterizado de la malla de piel (con atributos 'region', 'N', 'ao').
    regions: lista de nombres en el orden de los índices de 'region'. Devuelve albedo, normal, ORM."""
    rng = np.random.default_rng(seed)
    m = R["mask"]
    P = R["P"]
    reg = np.rint(R["region"]).astype(int)
    T, Bt, N = tangent_frame(R)
    H = W = size
    alb = np.zeros((H, W, 3))
    rough = np.full((H, W), 0.66)
    nrm_w = N.copy()
    aof = np.ones((H, W))
    hgt_n = np.zeros((H, W, 3))                 # gradiente de detalle (mundo) que se resta a la normal
    for ri, name in enumerate(regions):
        sel = m & (reg == ri)
        if not sel.any():
            continue
        Ps = P[sel]
        if name == "eye":
            alb[sel] = (0.20, 0.20, 0.21)
            rough[sel] = 0.06
            continue
        G = body.grid(name)
        # normal fina del campo: proyecta al cero y toma el gradiente
        Q = Ps.copy()
        for _ in range(2):
            f = G.sample(Q)
            g = G.normals(Q)
            Q = Q - g * f[:, None]
        nrm_w[sel] = G.normals(Q)
        aof[sel] = G.ao(Q, nrm_w[sel], dists=(0.0012, 0.0025, 0.0045, 0.0075, 0.012), fall=0.85)
        bone = {"head": "head", "arm_R": "hand_R", "hand_L": "hand_L", "leg_L": "foot_L", "leg_R": "foot_R"}[name]
        Pst = body.to_stand(bone, Ps)               # coordenadas anatómicas de pie
        col, rgh, det = SKIN_PAINTERS[name](body, Ps, Pst, nrm_w[sel], rng)
        alb[sel] = col
        rough[sel] = rgh
        hgt_n[sel] = det
    # detalle (arrugas, poros, hilos del guante) sobre la normal del campo
    nw = U.nrm(nrm_w - hgt_n)
    nmap = encode_normal(nw, T, Bt, N)
    ao_v = R.get("ao_v", np.ones((H, W)))
    ao = np.clip(aof * (0.35 + 0.65 * ao_v), 0, 1)
    alb = alb * (0.55 + 0.45 * ao[..., None])
    orm = np.stack([ao, np.clip(rough, 0, 1), np.zeros((H, W))], -1)
    alb = dilate(alb, m, 10)
    nmap = dilate(nmap, m, 10)
    orm = dilate(orm, m, 10)
    nmap[~dilate(m.astype(float), m, 10).astype(bool)] = (0.5, 0.5, 1.0)
    return alb, nmap, orm


def grad3(fn, P, e=0.0006):
    g = np.zeros_like(P)
    for k in range(3):
        o = np.zeros(3)
        o[k] = e
        g[:, k] = (fn(P + o) - fn(P - o)) / (2 * e)
    return g


SKIN = np.array([0.66, 0.665, 0.66])
SKIN_DARK = np.array([0.50, 0.48, 0.50])
LIVID = np.array([0.52, 0.45, 0.55])
VEIN = np.array([0.36, 0.33, 0.48])


def skin_base(Ps, Pst, seed, scale=1.0):
    n1 = fbm3(Pst * 22.0 * scale, 4, seed)
    n2 = fbm3(Pst * 7.0 * scale, 3, seed + 5)
    col = SKIN * (0.92 + 0.16 * n1[:, None])
    col = mixc(col, LIVID, 0.35 * smoothstep(0.52, 0.75, n2))
    # venas: crestas finas de ruido
    v = ridge(fbm3(Pst * 38.0 * scale, 3, seed + 9))
    vm = smoothstep(0.86, 0.97, v) * smoothstep(0.35, 0.65, fbm3(Pst * 9.0 * scale, 2, seed + 13))
    return col, vm


def paint_head(body, Ps, Pst, Nw, rng):
    x, y, z = Pst[:, 0], Pst[:, 1], Pst[:, 2]
    col, vm = skin_base(Ps, Pst, 31)
    # venas más visibles en sienes y cuello
    temple = smoothstep(0.050, 0.068, np.abs(x)) * smoothstep(1.10, 1.14, y) * (1 - smoothstep(1.17, 1.20, y))
    neck = 1 - smoothstep(1.04, 1.07, y)
    col = mixc(col, VEIN, 0.55 * vm * np.clip(temple + neck * 0.8 + 0.25, 0, 1))
    rough = np.full(len(Ps), 0.66)
    # cuencas hundidas y oscuras
    for s in (1, -1):
        e = np.array([0.0262 * s, 1.1195, 0.064])
        d = np.linalg.norm((Pst - e) * np.array([1.0, 1.25, 1.0]), axis=1)
        dark = 1 - smoothstep(0.009, 0.026, d)
        col = mixc(col, np.array([0.13, 0.10, 0.12]), 0.88 * dark)
        rough = np.where(d < 0.016, 0.45, rough)
    # labios agrietados (gris morado) y comisuras
    lip = (1 - smoothstep(0.012, 0.021, np.abs(x))) * (1 - smoothstep(0.004, 0.0095, np.abs(y - 1.060))) * smoothstep(0.060, 0.070, z)
    crack = smoothstep(0.80, 0.95, ridge(vnoise3(np.stack([x * 900, y * 60, z * 60], 1), 4)))
    col = mixc(col, np.array([0.40, 0.31, 0.35]), 0.85 * lip)
    col = mixc(col, np.array([0.12, 0.07, 0.08]), 0.75 * lip * crack)
    rough = np.where(lip > 0.5, 0.55, rough)
    # interior de la boca y dientes de leche (alguno falta)
    cav = ((x / 0.0175) ** 2 + ((y - 1.0605) / 0.0110) ** 2 + ((z - 0.058) / 0.022) ** 2) < 1.15
    inside = cav & (z < 0.0745)
    col[inside] = (0.06, 0.020, 0.022)
    rough[inside] = 0.30
    tooth_band = inside & (z > 0.060) & (np.abs(np.abs(y - 1.0600) - 0.0040) < 0.0025) & (np.abs(x) < 0.0135)
    tid = np.floor((x + 0.02) / 0.0046)
    gap = (np.abs(((x + 0.02) / 0.0046) - tid - 0.5) > 0.40) | (np.isin(tid, [2, 6]) & (y < 1.06))
    teeth = tooth_band & ~gap
    col[teeth] = (0.58, 0.53, 0.42)
    rough[teeth] = 0.35
    # orificios de la nariz y orejas más oscuras
    nos = (np.abs(np.abs(x) - 0.0052) < 0.004) & (np.abs(y - 1.0820) < 0.003) & (z > 0.078)
    col[nos] = col[nos] * 0.35
    ear = smoothstep(0.060, 0.070, np.abs(x)) * smoothstep(1.085, 1.095, y) * (1 - smoothstep(1.135, 1.145, y)) * (z < 0.01)
    col = mixc(col, np.array([0.40, 0.33, 0.40]), 0.4 * ear)
    # casquete de pelo
    rr = Pst - np.array([0.0, 1.146, -0.016])
    capd = (rr[:, 0] / 0.0738) ** 2 + (rr[:, 1] / 0.0868) ** 2 + (rr[:, 2] / 0.0918) ** 2
    hairline = (y - 1.170) * -0.45 + (z - 0.060) * 0.89
    cap = (capd > 0.90) & (hairline < 0.002) & (y > 1.058)
    az = np.arctan2(rr[:, 0], rr[:, 2])
    el = np.arctan2(rr[:, 1], np.hypot(rr[:, 0], rr[:, 2]))
    streak = fbm2(az * 90.0, el * 5.0, 3, 41)
    hcol = mixc(np.array([0.030, 0.024, 0.020]), np.array([0.085, 0.066, 0.052]), smoothstep(0.45, 0.80, streak))
    col[cap] = hcol[cap]
    rough[cap] = 0.48
    det = np.zeros_like(Ps)
    # arrugas finas y poros
    gp = grad3(lambda Q: fbm3(body.to_stand("head", Q) * 260.0, 2, 7), Ps)
    det += 0.00006 * gp
    gl = grad3(lambda Q: vnoise3(np.stack([body.to_stand("head", Q)[:, 0] * 900, body.to_stand("head", Q)[:, 1] * 60, body.to_stand("head", Q)[:, 2] * 60], 1), 4), Ps)
    det += 0.00003 * gl * lip[:, None]
    gs = grad3(lambda Q: fbm2(np.arctan2(body.to_stand("head", Q)[:, 0], body.to_stand("head", Q)[:, 2] + 0.016) * 90.0,
                              body.to_stand("head", Q)[:, 1] * 60.0, 2, 41), Ps)
    det += 0.00010 * gs * cap[:, None]
    return col, rough, det


def paint_arm_bare(body, Ps, Pst, Nw, rng):
    """Antebrazo y mano derechos (coordenadas de pie del hueso hand_R)."""
    col, vm = skin_base(Ps, Pst, 51)
    col = mixc(col, VEIN, 0.6 * vm)
    rough = np.full(len(Ps), 0.64)
    sk = body.sk
    # puntas de los dedos negras (arañó los ladrillos) y mugre en los pliegues
    dirt = np.zeros(len(Ps))
    for f in ("index", "middle", "ring", "pinky", "thumb"):
        b = "%s_2_R" % f
        tip = sk.tail0[b]
        tip_w = body.to_world(b, tip)
        d = np.linalg.norm(Ps - tip_w, axis=1)
        n = fbm3(Ps * 300.0, 2, 3)
        dirt = np.maximum(dirt, 1 - smoothstep(0.008 + 0.006 * n, 0.020 + 0.006 * n, d))
    col = mixc(col, np.array([0.055, 0.045, 0.040]), 0.92 * dirt)
    rough = np.where(dirt > 0.5, 0.80, rough)
    kn = np.zeros(len(Ps))
    for f in ("index", "middle", "ring", "pinky"):
        for b in ("%s_1_R" % f, "%s_2_R" % f):
            jw = body.to_world(b, sk.head0[b])
            kn = np.maximum(kn, 1 - smoothstep(0.004, 0.011, np.linalg.norm(Ps - jw, axis=1)))
    col = mixc(col, np.array([0.45, 0.40, 0.45]), 0.35 * kn)
    grime = smoothstep(0.55, 0.80, fbm3(Ps * 120.0, 3, 17))
    col = mixc(col, np.array([0.30, 0.27, 0.24]), 0.25 * grime)
    det = 0.00006 * grad3(lambda Q: fbm3(Q * 250.0, 2, 9), Ps)
    return col, rough, det


def paint_glove(body, Ps, Pst, Nw, rng):
    """Guante de algodón (mano izquierda) y antebrazo bajo el puño."""
    sk = body.sk
    W0 = body.Hw["hand_L"]
    yf = body.Rw["forearm_L"][:, 1]
    along = (Ps - W0) @ yf                      # < 0: antebrazo
    glove = along > -0.045
    n1 = fbm3(Ps * 60.0, 3, 61)
    cot = np.array([0.82, 0.79, 0.70]) * (0.94 + 0.10 * n1[:, None])
    col, vm = skin_base(Ps, Pst, 71)
    col = mixc(col, VEIN, 0.5 * vm)
    col[glove] = cot[glove]
    # suciedad en yemas y palma (lo que toca el suelo)
    dirt = np.zeros(len(Ps))
    for f in ("index", "middle", "ring", "pinky", "thumb"):
        b = "%s_2_L" % f
        tip_w = body.to_world(b, sk.tail0[b])
        d = np.linalg.norm(Ps - tip_w, axis=1)
        dirt = np.maximum(dirt, 1 - smoothstep(0.010, 0.030, d))
    down = smoothstep(0.2, 0.8, -Nw[:, 1])
    grime = smoothstep(0.45, 0.75, fbm3(Ps * 90.0, 3, 19))
    col = mixc(col, np.array([0.36, 0.32, 0.26]), np.clip(0.75 * dirt + 0.45 * down * grime, 0, 0.9) * glove)
    rough = np.where(glove, 0.92, 0.64)
    # punto del tejido y costuras (normal)
    det = 0.00004 * grad3(lambda Q: np.sin(Q @ np.array([1.0, 0.3, 0.2]) * 2600.0) * np.sin(Q @ np.array([0.2, 1.0, -0.4]) * 2600.0), Ps)
    det = det * glove[:, None]
    return col, rough, det


def paint_leg(body, Ps, Pst, Nw, rng):
    col, vm = skin_base(Ps, Pst, 81)
    col = mixc(col, VEIN, 0.45 * vm)
    rough = np.full(len(Ps), 0.68)
    x, y, z = Pst[:, 0], Pst[:, 1], Pst[:, 2]
    # plantas y dedos sucios (en la pose de enlace la planta mira arriba)
    sole = 1 - smoothstep(0.004, 0.016, y)
    toes = smoothstep(0.105, 0.125, z)
    g = fbm3(Pst * 70.0, 3, 23)
    dirt = np.clip(0.9 * sole + 0.6 * toes, 0, 1) * (0.6 + 0.4 * g)
    col = mixc(col, np.array([0.17, 0.14, 0.11]), 0.85 * dirt)
    heel = 1 - smoothstep(0.02, 0.05, np.linalg.norm((Pst - np.array([abs(x[0]) * 0 + 0.066 * np.sign(x.mean()), 0.02, -0.04])) * np.array([0, 1, 1]), axis=1))
    col = mixc(col, np.array([0.30, 0.25, 0.21]), 0.3 * heel * (1 - sole))
    # uñas de los pies
    nail = toes * smoothstep(0.009, 0.013, y) * (z > 0.13)
    col = mixc(col, np.array([0.45, 0.40, 0.30]), 0.6 * nail)
    rough = np.where(dirt > 0.5, 0.85, rough)
    det = 0.00006 * grad3(lambda Q: fbm3(Q * 220.0, 2, 11), Ps)
    return col, rough, det


SKIN_PAINTERS = {"head": paint_head, "arm_R": paint_arm_bare, "hand_L": paint_glove, "leg_L": paint_leg, "leg_R": paint_leg}


# ====================================================================== vestido
IVORY = np.array([0.84, 0.80, 0.68])
YELLOWED = np.array([0.74, 0.66, 0.47])
LIME = np.array([0.76, 0.75, 0.70])
MORTAR = np.array([0.46, 0.41, 0.33])
EARTH = np.array([0.20, 0.16, 0.12])


def F3(P, octaves=4, seed=0, scale=1.0):
    """fbm3 para imágenes (H, W, 3)."""
    sh = P.shape[:-1]
    return fbm3(P.reshape(-1, 3), octaves, seed).reshape(sh)


def lace_pattern(u, v, scale):
    """Encaje: red hexagonal con flores de 5 pétalos. Devuelve (hilo 0..1, agujero 0..1)."""
    x, y = u * scale, v * scale
    # rejilla hexagonal
    r3 = math.sqrt(3)
    qx = x / 1.0
    qy = y / r3
    ix, iy = np.floor(qx), np.floor(qy)
    fx, fy = qx - ix, qy - iy
    # dos centros por celda
    c1 = np.stack([ix + 0.5, (iy + 0.5) * r3], -1)
    c2a = np.stack([ix, iy * r3], -1)
    c2b = np.stack([ix + 1, iy * r3], -1)
    c2c = np.stack([ix, (iy + 1) * r3], -1)
    c2d = np.stack([ix + 1, (iy + 1) * r3], -1)
    P_ = np.stack([x, y], -1)
    best = None
    for c in (c1, c2a, c2b, c2c, c2d):
        d = np.linalg.norm(P_ - c, axis=-1)
        if best is None:
            best, bc = d, c
        else:
            m = d < best
            best = np.where(m, d, best)
            bc = np.where(m[..., None], c, bc)
    dv = P_ - bc
    r = np.linalg.norm(dv, axis=-1)
    th = np.arctan2(dv[..., 1], dv[..., 0])
    petal = 0.30 + 0.10 * np.cos(5 * th)
    flower = (1 - smoothstep(petal - 0.05, petal, r)) * smoothstep(0.06, 0.09, r)
    ring = 1 - smoothstep(0.015, 0.035, np.abs(r - 0.46))
    center = 1 - smoothstep(0.045, 0.06, r)
    net = (1 - smoothstep(0.02, 0.05, np.abs(np.sin(x * math.pi * 3.0)))) + (1 - smoothstep(0.02, 0.05, np.abs(np.sin((x * 0.5 + y * r3 / 2) * math.pi * 3.0))))
    net = np.clip(net, 0, 1) * (r > 0.50)
    thread = np.clip(np.maximum.reduce([flower * 0.9, ring, center, net * 0.7]), 0, 1)
    hole = (1 - thread) * (r < 0.62)
    return thread, hole


def paint_dress(R, size, info, seed=33):
    rng = np.random.default_rng(seed)
    m = R["mask"]
    P = R["P"]
    part = np.rint(R["part"]).astype(int)
    tp = R["tpar"]
    th = R["theta"]
    T, Bt, N = tangent_frame(R)
    H = W = size
    vv, uu = np.mgrid[0:H, 0:W]
    U_ = (uu + 0.5) / W
    V_ = (vv + 0.5) / H
    n1 = F3(P * 9.0, 4, 3)
    n2 = F3(P * 30.0, 3, 7)
    col = IVORY * (0.95 + 0.08 * n2[..., None])
    col = mixc(col, YELLOWED, 0.45 * smoothstep(0.40, 0.80, n1))
    rough = np.full((H, W), 0.84)
    hgt = np.zeros((H, W))
    PART = info["PART"]
    # --- encaje: cuerpo, puño izquierdo y tira del cuello
    lace_m = (part == PART["bodice"]) | ((part == PART["sleeve_L"]) & (tp > 0.80))
    thr, hole = lace_pattern(U_ * 6.0, V_ * 6.0, 9.0)
    under = IVORY * 0.80
    col = np.where(lace_m[..., None], mixc(under, IVORY * 1.04, thr), col)
    col = np.where(lace_m[..., None], mixc(col, np.array([0.45, 0.42, 0.36]), 0.5 * hole), col)
    hgt += np.where(lace_m, thr * 1.0, 0.0)
    rough = np.where(lace_m, 0.88, rough)
    # botones en la espalda del cuerpo (columna theta = 0)
    bod = part == PART["bodice"]
    dth = np.minimum(th, 1 - th) * info["bodice_circ"]
    btn = bod & (dth < 0.006) & (np.abs(((tp * info["bodice_len"]) / 0.022) % 1.0 - 0.5) < 0.18)
    col[btn] = (0.88, 0.86, 0.80)
    hgt += btn * 1.5
    # --- falda: cal y mortero en el bajo, barro en las rodillas
    sk = part == PART["skirt"]
    hem = (1 - tp) * info["skirt_len"]                     # distancia al bajo (m)
    edge = 0.09 + 0.05 * fbm2(th * 18.0, tp * 3.0, 3, 51) + 0.04 * F3(P * 14.0, 2, 53)
    st = (1 - smoothstep(edge - 0.03, edge + 0.03, hem)) * sk
    lime = smoothstep(0.45, 0.70, F3(P * 25.0, 3, 55))
    stain = mixc(MORTAR, LIME, lime)
    stain = mixc(stain, EARTH, 0.4 * smoothstep(0.55, 0.85, F3(P * 40.0, 2, 57)))
    col = mixc(col, stain, 0.85 * st)
    rough = np.where(st > 0.5, 0.92, rough)
    frayed = sk & (hem < 0.014)
    col[frayed] = col[frayed] * 0.72
    # rodillas: barro oscuro en lo que toca el suelo cerca de las rodillas
    for kp in info["knees"]:
        d = np.linalg.norm((P - kp) * np.array([1.0, 2.0, 0.8]), axis=-1)
        k = (1 - smoothstep(0.05, 0.11, d)) * smoothstep(0.1, 0.7, -N[..., 1] + 0.3) * sk
        k = k * (0.6 + 0.4 * F3(P * 35.0, 2, 59))
        col = mixc(col, EARTH, 0.9 * k)
    # manchas de humedad (cercos) y moho
    tide = ridge(F3(P * 6.0, 3, 61))
    col = mixc(col, YELLOWED * 0.8, 0.5 * smoothstep(0.90, 0.97, tide) * (part <= PART["skirt"]))
    mold = smoothstep(0.82, 0.90, F3(P * 70.0, 2, 63)) * smoothstep(0.5, 0.7, F3(P * 8.0, 2, 65))
    col = mixc(col, np.array([0.30, 0.32, 0.26]), 0.6 * mold)
    # polvo gris en lo que mira arriba
    up = smoothstep(0.3, 0.9, N[..., 1])
    col = mixc(col, np.array([0.66, 0.64, 0.60]), 0.25 * up * smoothstep(0.4, 0.8, F3(P * 18.0, 2, 67)))
    # --- fajín y lazo de raso
    satin = (part == PART["sash"]) | (part == PART["bow"])
    col = np.where(satin[..., None], mixc(np.array([0.86, 0.83, 0.74]), YELLOWED, 0.35 * n1), col)
    rough = np.where(satin, 0.42, rough)
    edge_s = satin & ((V_ % 1.0) < 0)
    # --- corona de azahar
    cr = part == PART["crown"]
    col = np.where(cr[..., None], np.array([0.90, 0.88, 0.80]) * (0.9 + 0.15 * n2[..., None]), col)
    col = np.where((cr & (n2 > 0.62))[..., None], np.array([0.62, 0.52, 0.36]), col)
    rough = np.where(cr, 0.60, rough)
    # tejido: ruido fino
    hgt += 0.25 * fbm2(uu * 0.9, vv * 0.9, 2, 71) * ~lace_m
    # pliegues oscuros (AO por vértice)
    ao = np.clip(R.get("ao_v", np.ones((H, W))), 0, 1)
    ao = np.where(satin | cr, np.maximum(ao, 0.75), ao)          # el fajín y la corona no se ensucian tanto
    col = col * (0.50 + 0.50 * ao[..., None])
    # normal desde la altura (en píxeles del atlas)
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    k = 0.9
    nm = np.stack([-dx * k, -dy * k, np.ones_like(hgt)], -1)
    nm /= np.linalg.norm(nm, axis=-1, keepdims=True)
    nm = nm * 0.5 + 0.5
    orm = np.stack([ao, np.clip(rough, 0, 1), np.zeros((H, W))], -1)
    col = dilate(col, m, 8)
    nm = dilate(nm, m, 8)
    orm = dilate(orm, m, 8)
    return col, nm, orm


# ====================================================================== recortes (pelo, tul, encaje, flecos)
def paint_cutout(size, rects, seed=91):
    rng = np.random.default_rng(seed)
    H = W = size
    rgba = np.zeros((H, W, 4))
    hgt = np.zeros((H, W))
    rgba[..., :3] = (0.05, 0.04, 0.035)

    def px(rect):
        x0, y0, w, h = rect
        return int(round(x0 * W)), int(round(y0 * H)), int(round(w * W)), int(round(h * H))
    # --- pelo: 8 variantes de mechón en columnas (cada hilo se pinta por filas, vectorizado)
    x0, y0, w, h = px(rects["hair"])
    nv = 8
    cw = w // nv
    ys = np.arange(h)
    vrel = (h - 1 - ys) / h                         # 0 en la raíz (arriba) ... 1 en la punta
    for k in range(nv):
        cx0 = x0 + k * cw
        for sidx in range(30):
            xc = 3 + rng.uniform(0, cw - 6)
            width = rng.uniform(0.7, 2.0)
            Lf = rng.uniform(0.55, 1.0)
            wa, wf, wp = rng.uniform(0.3, 1.6), rng.uniform(1.0, 3.0), rng.uniform(0, 6.28)
            drift = rng.uniform(-3, 3)
            shade = rng.uniform(0.0, 1.0)
            ok = vrel < Lf
            xs = xc + wa * np.sin(vrel * wf * 6.28 + wp) + (vrel ** 2) * drift
            taper = np.clip(1.0 - (vrel / Lf) ** 3, 0.15, 1.0)
            ww = np.maximum(width * taper, 0.3)
            c = np.array([0.020, 0.016, 0.014]) + np.array([0.075, 0.058, 0.046]) * shade
            for dxi in range(-4, 5):
                xi = np.floor(xs).astype(int) + dxi
                d = np.abs(xi + 0.5 - xs) / ww
                a = np.clip(1.0 - d, 0, 1) ** 0.7 * (0.85 + 0.15 * shade) * ok
                inb = (xi >= 0) & (xi < cw) & (a > 0)
                if not inb.any():
                    continue
                yy = y0 + ys[inb]
                xx = cx0 + xi[inb]
                aa = a[inb]
                old = rgba[yy, xx, 3]
                tot = old + aa
                rgba[yy, xx, :3] = (rgba[yy, xx, :3] * old[:, None] + c[None] * aa[:, None]) / np.maximum(tot, 1e-6)[:, None]
                rgba[yy, xx, 3] = np.minimum(1.0, tot)
                hgt[yy, xx] = np.maximum(hgt[yy, xx], 1.0 - d[inb])
    # --- tul del velo
    x0, y0, w, h = px(rects["veil"])
    vv, uu = np.mgrid[0:h, 0:w]
    u = uu / w
    v = vv / h
    net = 0.5 + 0.5 * np.sin(uu * 1.9) * np.sin(vv * 1.9)
    base = np.array([0.80, 0.78, 0.72]) * (0.93 + 0.07 * net[..., None])
    stain = smoothstep(0.55, 0.80, fbm2(u * 6, v * 6, 4, 93)) * (1 - v) ** 0.5
    base = mixc(base, np.array([0.62, 0.55, 0.42]), 0.55 * stain)
    base = mixc(base, np.array([0.52, 0.48, 0.42]), 0.6 * (1 - smoothstep(0.0, 0.25, v)) * smoothstep(0.4, 0.7, fbm2(u * 20, v * 20, 2, 95)))
    # borde de encaje festoneado abajo y a los lados
    scal = 0.045 + 0.015 * np.abs(np.sin(u * math.pi * 14))
    border = (v < scal + 0.03) | (u < 0.025) | (u > 0.975)
    thr, hole = lace_pattern(u * 2.0, v * 2.0, 22.0)
    alpha = np.full((h, w), 0.78)
    alpha = np.where(border, np.where(thr > 0.4, 1.0, 0.0), alpha)
    alpha = np.where(v < scal, 0.0, alpha)
    # roturas y bajo deshilachado
    rag = fbm2(u * 9, v * 3, 4, 97)
    alpha = np.where(v < 0.10 * rag + 0.02, 0.0, alpha)
    for k_ in range(4):
        cx, cy = rng.uniform(0.15, 0.85), rng.uniform(0.12, 0.60)
        rx_, ry_ = rng.uniform(0.012, 0.035), rng.uniform(0.008, 0.028)
        d = ((u - cx) / rx_) ** 2 + ((v - cy) / ry_) ** 2 + 1.4 * (fbm2(u * 45, v * 45, 3, 99 + k_) - 0.5)
        alpha = np.where(d < 1.0, 0.0, alpha)
    rgba[y0:y0 + h, x0:x0 + w, :3] = base
    rgba[y0:y0 + h, x0:x0 + w, 3] = alpha
    hgt[y0:y0 + h, x0:x0 + w] = net * 0.3 + thr * border * 0.8
    # --- tira de encaje (cuello y puño): borde superior lleno, festones abajo
    x0, y0, w, h = px(rects["lace"])
    vv, uu = np.mgrid[0:h, 0:w]
    u = uu / w
    v = vv / h
    thr, hole = lace_pattern(u * 3.0, v * 0.6, 12.0)
    sc = 0.18 + 0.20 * np.abs(np.sin(u * math.pi * 10))
    a = np.where(v > 0.80, 1.0, np.where(thr > 0.35, 1.0, 0.0))
    a = np.where(v < sc, 0.0, a)
    col = mixc(np.array([0.72, 0.68, 0.58]), np.array([0.86, 0.82, 0.72]), thr)
    rgba[y0:y0 + h, x0:x0 + w, :3] = col
    rgba[y0:y0 + h, x0:x0 + w, 3] = a
    hgt[y0:y0 + h, x0:x0 + w] = thr
    # --- flecos (hilos colgando, puntas sucias): dos variantes
    for key, sd in (("fringe", 101), ("fringe2", 103)):
        x0, y0, w, h = px(rects[key])
        r2 = np.random.default_rng(sd)
        rgba[y0:y0 + h, x0:x0 + w, 3] = 0.0
        ys = np.arange(h)
        vrel = (h - 1 - ys) / h
        for _ in range(170):
            xc = r2.uniform(0, w)
            L = r2.uniform(0.35, 1.0)
            curl = r2.uniform(-6, 6)
            ok = vrel <= L
            xi = (xc + curl * vrel ** 2).astype(int)
            inb = ok & (xi >= 0) & (xi < w)
            tip = np.clip(vrel / L, 0, 1)
            c = mixc(np.array([0.80, 0.76, 0.66]), np.array([0.40, 0.35, 0.28]), smoothstep(0.4, 1.0, tip))
            rgba[y0 + ys[inb], x0 + xi[inb], :3] = c[inb]
            rgba[y0 + ys[inb], x0 + xi[inb], 3] = 1.0
            hgt[y0 + ys[inb], x0 + xi[inb]] = 1.0
        top = slice(y0 + int(h * 0.88), y0 + h)
        rgba[top, x0:x0 + w, :3] = (0.70, 0.66, 0.56)
        rgba[top, x0:x0 + w, 3] = 1.0
    # pelo: color de fondo oscuro donde el alfa es bajo (evita halos claros al filtrar)
    a = rgba[..., 3]
    hair_reg = np.zeros((H, W), bool)
    x0, y0, w, h = px(rects["hair"])
    hair_reg[y0:y0 + h, x0:x0 + w] = True
    rgba[..., :3] = np.where((hair_reg & (a < 0.05))[..., None], np.array([0.03, 0.025, 0.02]), rgba[..., :3])
    dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    nm = np.stack([-dx * 1.2, -dy * 1.2, np.ones_like(hgt)], -1)
    nm /= np.linalg.norm(nm, axis=-1, keepdims=True)
    return rgba, nm * 0.5 + 0.5


# ====================================================================== materiales (Principled compatible con glTF)
def _gltf_output_group():
    import bpy
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def material(name, color=(0.5, 0.5, 0.5), rough=0.5, base_img=None, orm_img=None, normal_img=None,
             normal_strength=1.0, double=False, alpha_clip=None):
    import bpy
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*U.srgb2lin(np.array(color)).tolist(), 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    if base_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = base_img, (-700, 300)
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha_clip is not None:
            # recorte alfa (glTF alphaMode MASK, corte 0.5): el exportador reconoce el nodo Redondear
            rnd = nodes.new('ShaderNodeMath')
            rnd.operation = 'ROUND'
            rnd.location = (-400, 100)
            links.new(t.outputs['Alpha'], rnd.inputs[0])
            links.new(rnd.outputs['Value'], bsdf.inputs['Alpha'])
            try:
                m.surface_render_method = 'DITHERED'
            except Exception:
                pass
    if orm_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = orm_img, (-900, 0)
        sep = nodes.new('ShaderNodeSeparateColor')
        sep.location = (-600, 0)
        links.new(t.outputs['Color'], sep.inputs['Color'])
        links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        gn = nodes.new('ShaderNodeGroup')
        gn.node_tree = _gltf_output_group()
        gn.location = (-300, -400)
        links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    if normal_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = normal_img, (-900, -350)
        nmn = nodes.new('ShaderNodeNormalMap')
        nmn.location = (-600, -350)
        nmn.inputs['Strength'].default_value = normal_strength
        links.new(t.outputs['Color'], nmn.inputs['Color'])
        links.new(nmn.outputs['Normal'], bsdf.inputs['Normal'])
    m.use_backface_culling = not double
    return m
