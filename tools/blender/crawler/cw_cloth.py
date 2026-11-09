# Vestido de primera comunión (años 50) sobre el cuerpo tumbado: cuerpo de encaje, mangas
# (la derecha rota por encima del codo), falda larga simulada con la tela de Blender, fajín con
# lazo, velo de tul simulado, corona de azahar y tiras de recorte (encaje del cuello y del puño,
# flecos del bajo y de la manga rota).
# Cuerpo y mangas: anillos que se "encogen" sobre el campo del cuerpo (rayos desde fuera hacia
# el eje: queda la superficie más exterior, como una tela tensa).
# Todo en ejes glTF y en la pose de enlace. Cada pieza devuelve un MB (cw_util) con UV por esquina
# ya colocadas en su rectángulo del atlas, y atributos por vértice para pintar y pesar.
import math
import numpy as np

import cw_sdf as S
import cw_skel as K
from cw_skel import nrm, rot, D
import cw_util as U

BODICE_BONES = {"hips", "spine1", "spine2", "spine3", "neck", "clavicle_L", "clavicle_R"}

# rectángulos del atlas del vestido (x0, y0, ancho, alto) en UV de Blender (v hacia arriba)
DRESS_RECT = {
    "skirt_A": (0.000, 0.380, 1.000, 0.310),
    "skirt_B": (0.000, 0.690, 1.000, 0.310),
    "bodice": (0.000, 0.000, 0.600, 0.375),
    "sleeve_L": (0.605, 0.000, 0.215, 0.375),
    "sleeve_R": (0.825, 0.130, 0.175, 0.245),
    "sash": (0.825, 0.070, 0.175, 0.055),
    "bow": (0.825, 0.035, 0.175, 0.032),
    "crown": (0.825, 0.000, 0.175, 0.032),
}
# atlas de recortes (pelo, velo, encaje, flecos)
CUT_RECT = {
    "hair": (0.000, 0.000, 0.500, 1.000),
    "veil": (0.500, 0.500, 0.500, 0.500),
    "lace": (0.500, 0.375, 0.500, 0.115),
    "fringe": (0.500, 0.250, 0.500, 0.115),
    "fringe2": (0.500, 0.125, 0.500, 0.115),
}


def rect_uv(rect, u, v):
    x0, y0, w, h = rect
    return np.stack([x0 + np.asarray(u) * w, y0 + np.asarray(v) * h], -1)


def subset(pieces, bones):
    return [p for p in pieces if p.bone in bones]


def shrink_wrap(pieces, C, Dr, r_max, offset, step=0.0022):
    """Radio de la superficie más exterior (campo = offset) a lo largo de cada rayo."""
    C = np.asarray(C, float)
    Dr = np.asarray(Dr, float)
    ts = np.arange(r_max, 0.0, -step)
    P = C[:, None, :] + Dr[:, None, :] * ts[None, :, None]
    f = S.eval_pieces(pieces, P.reshape(-1, 3)).reshape(len(C), len(ts)) - offset
    inside = f < 0
    has = inside.any(1)
    k = np.maximum(np.argmax(inside, 1), 1)
    rows = np.arange(len(C))
    f0, f1 = f[rows, k - 1], f[rows, k]
    w = np.clip(f0 / np.maximum(f0 - f1, 1e-9), 0, 1)
    t = ts[k - 1] + (ts[k] - ts[k - 1]) * w
    return np.where(has, t, 0.0), has


def grid_faces(mb, base, nr, nc, rect, us, vs, wrap=True, flip=False, mat=0):
    """Quads entre filas (nr) y columnas (nc) con UV por esquina: us (nr, nc+1) y vs (nr, nc+1)."""
    ncol = nc if wrap else nc - 1
    for i in range(nr - 1):
        for j in range(ncol):
            j1 = (j + 1) % nc
            a, b, c, d = base + i * nc + j, base + i * nc + j1, base + (i + 1) * nc + j1, base + (i + 1) * nc + j
            uv = rect_uv(rect, [us[i, j], us[i, j + 1], us[i + 1, j + 1], us[i + 1, j]],
                         [vs[i, j], vs[i, j + 1], vs[i + 1, j + 1], vs[i + 1, j]])
            if flip:
                mb.add_face((a, d, c, b), uv[[0, 3, 2, 1]], mat)
            else:
                mb.add_face((a, b, c, d), uv, mat)


def orient_outward(mb, base, nr, nc, center_fn):
    """Comprueba la orientación de las caras recién añadidas (normal hacia fuera del eje)."""
    pass


# ====================================================================== cuerpo del vestido
def spine_axis(body):
    R, H = body.Rw, body.Hw
    pts = []
    for b, off in (("hips", 0.030), ("spine1", 0.034), ("spine2", 0.036), ("spine3", 0.038), ("neck", 0.012)):
        pts.append(H[b] + R[b][:, 2] * off)
    yn = R["neck"][:, 1]
    pts.append(H["neck"] + yn * 0.030 + R["neck"][:, 2] * 0.010)
    P = U.catmull(np.array(pts), 80)
    return P


def ring_dirs(T, N, B, ncol):
    th = 2 * math.pi * np.arange(ncol) / ncol
    return th, np.cos(th)[:, None] * N[None, :] + np.sin(th)[:, None] * B[None, :]


def axis_sample(P, s_list):
    s = U.arclen(P)
    C = U.resample(P, s_new=np.clip(s_list, 0, s[-1]))
    T, N, B = U.frames(P, P[0] * 0 + np.array([0.0, 1.0, 0.0]))
    Ti = np.stack([np.interp(s_list, s, T[:, k]) for k in range(3)], 1)
    Ni = np.stack([np.interp(s_list, s, N[:, k]) for k in range(3)], 1)
    Ti = Ti / np.linalg.norm(Ti, axis=1, keepdims=True)
    Ni = Ni - Ti * (Ni * Ti).sum(1, keepdims=True)
    Ni = Ni / np.linalg.norm(Ni, axis=1, keepdims=True)
    Bi = np.cross(Ti, Ni)
    return C, Ti, Ni, Bi, s[-1]


def build_bodice(body, mb, ncol=40, offset=0.0048):
    pcs = subset(body.posed["torso"], BODICE_BONES)
    P = spine_axis(body)
    sW = arc_at(P, body.Hw["spine1"])            # cintura ~ cabeza de spine1
    L = U.arclen(P)[-1]
    s_rings = np.concatenate([np.linspace(sW - 0.040, L - 0.065, 9), np.linspace(L - 0.055, L - 0.004, 6)])
    C, T, N, B, _ = axis_sample(P, s_rings)
    nr = len(s_rings)
    V = np.zeros((nr, ncol, 3))
    for i in range(nr):
        th, Dr = ring_dirs(T[i], N[i], B[i], ncol)
        t, has = shrink_wrap(pcs, np.repeat(C[i][None], ncol, 0), Dr, 0.26, offset)
        V[i] = C[i] + Dr * t[:, None]
    # suaviza un poco entre anillos (hombros)
    for _ in range(2):
        Vn = V.copy()
        Vn[1:-1] = 0.25 * V[:-2] + 0.5 * V[1:-1] + 0.25 * V[2:]
        V = Vn
    base = mb.add_verts(V.reshape(-1, 3), part=np.full(nr * ncol, PART["bodice"]),
                        tpar=np.repeat(np.linspace(0, 1, nr), ncol),
                        theta=np.tile(np.arange(ncol) / ncol, nr))
    us = np.tile(np.arange(ncol + 1) / ncol, (nr, 1))
    vs = np.repeat(np.linspace(0.0, 1.0, nr)[:, None], ncol + 1, 1)
    grid_faces(mb, base, nr, ncol, DRESS_RECT["bodice"], us, vs, wrap=True, flip=False)
    return dict(rings=V, base=base, nr=nr, nc=ncol, axis=P, sW=sW, neck_ring=V[-1], waist_ring=V[0])


def arc_at(P, q):
    s = U.arclen(P)
    i = int(np.argmin(np.linalg.norm(P - q, axis=1)))
    return float(s[i])


# ====================================================================== mangas
def sleeve_axis(body, sfx):
    H = body.Hw
    Sh, E, W = H["upperarm_" + sfx], H["forearm_" + sfx], H["hand_" + sfx]
    pts = [Sh - (E - Sh) * 0.10, Sh, Sh + (E - Sh) * 0.5, E, E + (W - E) * 0.5, W, W + (W - E) * 0.04]
    return U.catmull(np.array(pts), 90)


def build_sleeve(body, mb, sfx, ncol=22, torn=False, seed=5):
    bones = {"upperarm_" + sfx, "forearm_" + sfx, "clavicle_" + sfx}
    pcs = subset(body.posed["torso"], bones)
    P = sleeve_axis(body, sfx)
    s_all = U.arclen(P)
    Lsh = np.linalg.norm(body.Hw["forearm_" + sfx] - body.Hw["upperarm_" + sfx])
    s0 = arc_at(P, body.Hw["upperarm_" + sfx]) - 0.012
    rng = np.random.default_rng(seed)
    if torn:
        s1 = s0 + 0.012 + Lsh * 0.76
        nr = 8
    else:
        s1 = s_all[-1] - 0.002
        nr = 17
    th = 2 * math.pi * np.arange(ncol) / ncol
    # longitud por columna (borde roto en la derecha)
    if torn:
        jag = 0.012 * np.sin(3 * th + 1.3) + 0.008 * np.sin(7 * th + 0.4) + rng.uniform(-0.006, 0.006, ncol)
        jag[rng.integers(0, ncol, 2)] -= 0.025
        ends = s1 + jag
    else:
        ends = np.full(ncol, s1)
    V = np.zeros((nr, ncol, 3))
    tq = np.linspace(0, 1, nr)
    for i in range(nr):
        s_col = s0 + (ends - s0) * tq[i]
        C, T, N, B, _ = axis_sample(P, s_col)
        Dr = np.cos(th)[:, None] * N + np.sin(th)[:, None] * B
        sn = (s_col - s0) / (s_all[-1] - s0)
        puff = 0.0070 * (1 - U.smoothstep(0.0, 0.30, sn)) + 0.0040
        puff = puff + 0.0025 * (0.5 + 0.5 * np.cos(12 * th)) * (1 - U.smoothstep(0.0, 0.22, sn))
        if not torn:
            puff = puff + 0.0012 * U.smoothstep(0.86, 1.0, sn)
        t, has = shrink_wrap(pcs, C, Dr, 0.12, 0.0)
        V[i] = C + Dr * (t + puff)[:, None]
    base = mb.add_verts(V.reshape(-1, 3), part=np.full(nr * ncol, PART["sleeve_" + sfx]),
                        tpar=np.repeat(tq, ncol), theta=np.tile(np.arange(ncol) / ncol, nr))
    us = np.tile(np.arange(ncol + 1) / ncol, (nr, 1))
    vs = np.repeat(np.linspace(1.0, 0.0, nr)[:, None], ncol + 1, 1)
    grid_faces(mb, base, nr, ncol, DRESS_RECT["sleeve_" + sfx], us, vs, wrap=True, flip=False)
    return dict(rings=V, base=base, nr=nr, nc=ncol, end_ring=V[-1], axis=P)


# ====================================================================== falda (forma inicial)
def legs_top(body, z_vals):
    """Altura máxima del cuerpo (piernas y nalgas) por cada z (pose de enlace)."""
    pcs = body.posed["torso"]
    xs = np.linspace(-0.16, 0.16, 33)
    ys = np.linspace(0.0, 0.26, 66)
    out = []
    for z in z_vals:
        X, Y = np.meshgrid(xs, ys, indexing="ij")
        Pt = np.stack([X.ravel(), Y.ravel(), np.full(X.size, z)], 1)
        f = S.eval_pieces(pcs, Pt).reshape(X.shape)
        m = f < 0
        out.append(float(Y[m].max()) if m.any() else 0.0)
    return np.array(out)


def build_skirt_initial(body, bodice, ncol=56, nrow=24, length=0.585, seed=11):
    """Malla de la falda antes de simular: anillo de cintura + secciones elípticas con pliegues
    que contienen las piernas y no tocan el suelo. Bajo roto: largo distinto por columna."""
    rng = np.random.default_rng(seed)
    pcs = body.posed["torso"]
    Pax = bodice["axis"]
    sW = bodice["sW"]
    C0, T0, N0, B0, _ = axis_sample(Pax, np.array([sW]))
    th = 2 * math.pi * np.arange(ncol) / ncol
    Dr0 = np.cos(th)[:, None] * N0[0] + np.sin(th)[:, None] * B0[0]
    t0, _ = shrink_wrap(pcs, np.repeat(C0, ncol, 0), Dr0, 0.26, 0.0085)
    ring0 = C0[0] + Dr0 * t0[:, None]
    wc = ring0.mean(0)
    knee_mid = 0.5 * (body.Hw["shin_L"] + body.Hw["shin_R"])
    adir = nrm(knee_mid - wc)
    # marco de las secciones: arriba (detrás de la niña) y lateral
    up = np.array([0.0, 1.0, 0.0]) - adir * adir[1]
    up = nrm(up)
    side = np.cross(up, adir)        # mismo sentido de giro que el anillo de cintura
    # bajo roto
    jag = (0.018 * np.sin(2 * th + 0.7) + 0.012 * np.sin(5 * th + 2.1) + 0.008 * np.sin(11 * th + 0.3)
           + rng.uniform(-0.006, 0.006, ncol))
    for c in rng.choice(ncol, 4, replace=False):
        w = rng.integers(2, 4)
        depth = rng.uniform(0.05, 0.10)
        for k in range(-w, w + 1):
            jag[(c + k) % ncol] -= depth * (1 - abs(k) / (w + 1))
    Lc = length + jag - 0.02
    # alturas de las piernas a lo largo de la falda
    zs_probe = np.linspace(0.0, length, 12)
    probe_pts = wc[None] + adir[None] * zs_probe[:, None]
    ltop = legs_top(body, probe_pts[:, 2])
    V = np.zeros((nrow, ncol, 3))
    tq = np.linspace(0, 1, nrow)
    for i in range(nrow):
        dist = Lc * tq[i]
        for j in range(ncol):
            a = 0.115 + (0.250 - 0.115) * U.smoothstep(0.0, 0.85, dist[j] / length) ** 0.8
            lt = np.interp(dist[j], zs_probe, ltop)
            ctr = wc + adir * dist[j]
            yb = 0.007
            yt = max(lt + 0.020, ctr[1] + 0.03)
            cy = 0.5 * (yb + yt)
            b = 0.5 * (yt - yb)
            pleat = 1.0 + 0.10 * U.smoothstep(0.05, 0.6, dist[j] / length) * math.cos(14 * th[j])
            ce = ctr.copy()
            ce[1] = cy
            p_ell = ce + (math.cos(th[j]) * b * up + math.sin(th[j]) * a * side) * pleat
            w0 = U.smoothstep(0.0, 0.16, tq[i])
            V[i, j] = ring0[j] * (1 - w0) + p_ell * w0
    V = push_out(pcs, V.reshape(-1, 3), 0.009, ymin=0.006).reshape(nrow, ncol, 3)
    V[0] = ring0
    return V, dict(ring0=ring0, adir=adir, up=up, side=side, wc=wc, Lc=Lc, ncol=ncol, nrow=nrow)


def push_out(pcs, P, dmin, ymin=None, iters=6):
    P = P.copy()
    for _ in range(iters):
        f = S.eval_pieces(pcs, P)
        bad = f < dmin
        if not bad.any():
            break
        e = 0.0012
        g = np.zeros((bad.sum(), 3))
        Pb = P[bad]
        for k in range(3):
            o = np.zeros(3)
            o[k] = e
            g[:, k] = S.eval_pieces(pcs, Pb + o) - S.eval_pieces(pcs, Pb - o)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)
        P[bad] = Pb + g * (dmin - f[bad])[:, None] * 1.1
        if ymin is not None:
            P[:, 1] = np.maximum(P[:, 1], ymin)
    if ymin is not None:
        P[:, 1] = np.maximum(P[:, 1], ymin)
    return P


def add_skirt(mb, V, info):
    nrow, ncol = info["nrow"], info["ncol"]
    tq = np.repeat(np.linspace(0, 1, nrow), ncol)
    base = mb.add_verts(V.reshape(-1, 3), part=np.full(nrow * ncol, PART["skirt"]), tpar=tq,
                        theta=np.tile(np.arange(ncol) / ncol, nrow))
    half = ncol // 2
    vs_row = np.linspace(1.0, 0.0, nrow)
    for i in range(nrow - 1):
        for j in range(ncol):
            j1 = (j + 1) % ncol
            a, b, c, d = base + i * ncol + j, base + i * ncol + j1, base + (i + 1) * ncol + j1, base + (i + 1) * ncol + j
            if j < half:
                rect, u0, u1 = DRESS_RECT["skirt_A"], j / half, (j + 1) / half
            else:
                rect, u0, u1 = DRESS_RECT["skirt_B"], (j - half) / half, (j + 1 - half) / half
            uv = rect_uv(rect, [u0, u1, u1, u0], [vs_row[i], vs_row[i], vs_row[i + 1], vs_row[i + 1]])
            mb.add_face((a, d, c, b), uv[[0, 3, 2, 1]], 0)       # normal hacia fuera
    return base


# ====================================================================== velo (forma inicial)
CROWN_C = np.array([0.0, 1.198, -0.020])         # centro de la corona (pie)
CROWN_R = 0.071
CROWN_TILT = D(-22.0)                            # anillo inclinado hacia atrás


def crown_ring(body, n=48):
    """Puntos de la corona en el mundo (sobre el casquete de pelo)."""
    Rt = K.rx(CROWN_TILT)
    th = 2 * math.pi * np.arange(n) / n
    loc = np.stack([np.cos(th) * CROWN_R, np.zeros(n), np.sin(th) * CROWN_R], 1) @ Rt.T + CROWN_C
    W = np.array([body.to_world("head", p) for p in loc])
    # proyecta hacia fuera hasta el casquete + 4 mm
    hc = body.to_world("head", CROWN_C + np.array([0, -0.035, 0]))
    Dr = W - hc
    Dr /= np.linalg.norm(Dr, axis=1, keepdims=True)
    t, _ = shrink_wrap(body.posed["head"], np.repeat(hc[None], n, 0), Dr, 0.16, 0.004)
    return hc + Dr * t[:, None], th


def build_veil_initial(body, nu=20, nv=16, length=0.56, width=0.56):
    """Velo antes de simular: fruncido en el arco trasero de la corona y abierto en trapecio,
    como un toldo horizontal sobre la espalda; la tela lo deja caer sobre hombros y costados."""
    ring, th = crown_ring(body, 64)
    sel = np.nonzero(np.sin(th) < 0.30)[0]         # algo más de media corona: tapa la coronilla
    order_ = sel[np.argsort((th[sel] - math.pi / 2) % (2 * math.pi))]   # arco contiguo
    arc = ring[order_]
    if arc[0, 0] < arc[-1, 0]:
        arc = arc[::-1]
    arc = U.resample(arc, nu)
    aw = float(np.linalg.norm(arc[0] - arc[-1]))
    V = np.zeros((nv, nu, 3))
    for i in range(nv):
        t = i / (nv - 1)
        w = aw + (width - aw) * U.smoothstep(0.0, 0.40, t)
        for j in range(nu):
            a = j / (nu - 1) - 0.5
            p0 = arc[j]
            k = U.smoothstep(0.0, 0.25, t)
            x = p0[0] * (1 - k) + (-a * w) * k
            V[i, j] = (x, p0[1] + 0.020 - 0.05 * t, p0[2] - length * t)
    return V


def add_veil(mb, V):
    nv, nu = V.shape[:2]
    base = mb.add_verts(V.reshape(-1, 3), part=np.full(nv * nu, PART["veil"]),
                        tpar=np.repeat(np.linspace(0, 1, nv), nu), theta=np.tile(np.linspace(0, 1, nu), nv))
    us = np.tile(np.linspace(0.0, 1.0, nu), (nv, 1))
    vs = np.repeat(np.linspace(1.0, 0.0, nv)[:, None], nu, 1)
    for i in range(nv - 1):
        for j in range(nu - 1):
            a, b, c, d = base + i * nu + j, base + i * nu + j + 1, base + (i + 1) * nu + j + 1, base + (i + 1) * nu + j
            uv = rect_uv(CUT_RECT["veil"], [us[i, j], us[i, j + 1], us[i + 1, j + 1], us[i + 1, j]],
                         [vs[i, j], vs[i, j + 1], vs[i + 1, j + 1], vs[i + 1, j]])
            mb.add_face((a, d, c, b), uv[[0, 3, 2, 1]], 0)       # normal hacia arriba (fuera)
    return base


# ====================================================================== simulación de tela
def run_cloth(sims, colliders, frames=70):
    """sims: lista de (objeto, índices fijados, dict de ajustes). Aplica el resultado."""
    import bpy
    sc = bpy.context.scene
    sc.render.fps = 24
    for ob, thick in colliders:
        ob.modifiers.new("Collision", 'COLLISION')
        c = ob.collision
        c.thickness_outer = thick
        c.thickness_inner = 0.004
        c.cloth_friction = 8.0
        c.damping = 0.5
    for ob, pins, prm in sims:
        vg = ob.vertex_groups.new(name="pin")
        vg.add([int(i) for i in pins], 1.0, 'REPLACE')
        cl = ob.modifiers.new("Cloth", 'CLOTH')
        st = cl.settings
        st.quality = prm.get("quality", 7)
        st.mass = prm.get("mass", 0.15)
        st.air_damping = prm.get("air", 1.5)
        st.tension_stiffness = prm.get("tension", 15.0)
        st.compression_stiffness = prm.get("tension", 15.0)
        st.shear_stiffness = prm.get("shear", 5.0)
        st.bending_stiffness = prm.get("bending", 0.5)
        st.tension_damping = 5.0
        st.compression_damping = 5.0
        st.shear_damping = 5.0
        st.bending_damping = 0.5
        st.vertex_group_mass = "pin"
        st.pin_stiffness = 1.0
        cs = cl.collision_settings
        cs.collision_quality = prm.get("cq", 3)
        cs.distance_min = prm.get("dist", 0.003)
        cs.use_self_collision = prm.get("self", True)
        cs.self_distance_min = prm.get("self_dist", 0.002)
        cs.self_friction = 5.0
        cs.friction = 6.0
        cl.point_cache.frame_start = 1
        cl.point_cache.frame_end = frames
    sc.frame_start = 1
    sc.frame_end = frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    out = []
    dg = bpy.context.evaluated_depsgraph_get()
    for ob, pins, prm in sims:
        ev = ob.evaluated_get(dg)
        me = ev.to_mesh()
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get("co", co)
        out.append(U.bl2gl(co.reshape(-1, 3)))
        ev.to_mesh_clear()
    sc.frame_set(1)
    return out


def relax(V, nrow, ncol, iters=1, wrap=True, keep_rows=(0,)):
    V = V.reshape(nrow, ncol, 3).copy()
    for _ in range(iters):
        Vn = V.copy()
        Vn[1:-1] = 0.5 * V[1:-1] + 0.125 * (V[:-2] + V[2:] + np.roll(V, 1, 1)[1:-1] + np.roll(V, -1, 1)[1:-1])
        for r in keep_rows:
            Vn[r] = V[r]
        V = Vn
    return V


# ====================================================================== fajín, lazo y corona
def build_sash(body, mb, skirt_V, info, width=0.050, out=0.0045):
    """Banda en la cintura sobre la unión del cuerpo y la falda, y lazo a la espalda."""
    ring0 = skirt_V[0]
    ring1 = skirt_V[1]
    ncol = len(ring0)
    ctr = ring0.mean(0)
    adir = info["adir"]
    rows = []
    for k, off in enumerate((-0.55, 0.0, 0.45)):
        r = ring0 + adir[None] * (off * width)
        rad = r - ctr
        rad -= adir[None] * (rad @ adir)[:, None]
        rad /= np.maximum(np.linalg.norm(rad, axis=1, keepdims=True), 1e-9)
        rows.append(r + rad * out)
    # el borde inferior sigue a la falda
    rows[2] = ring0 + (ring1 - ring0) * 0.35 + (rows[2] - ring0) * 0.6 + (rows[1] - ring0) * 0.4
    Vs = np.stack(rows)
    base = mb.add_verts(Vs.reshape(-1, 3), part=np.full(3 * ncol, PART["sash"]),
                        tpar=np.repeat([0.0, 0.5, 1.0], ncol), theta=np.tile(np.arange(ncol) / ncol, 3))
    us = np.tile(np.arange(ncol + 1) / ncol, (3, 1))
    vs = np.repeat(np.array([1.0, 0.5, 0.0])[:, None], ncol + 1, 1)
    grid_faces(mb, base, 3, ncol, DRESS_RECT["sash"], us, vs, wrap=True, flip=True)
    # lazo: dos lazadas y dos caídas sobre la falda, en la espalda (arriba en la pose de enlace)
    top = int(np.argmax(ring0[:, 1]))
    knot = rows[1][top] + np.array([0, 0.006, 0])
    up = np.array([0.0, 1.0, 0.0])
    side = nrm(np.cross(adir, up))
    loops = []
    for s in (1, -1):
        n = 14
        a = np.linspace(0, 2 * math.pi, n, endpoint=False)
        cx = knot + side * s * 0.040
        pts = cx + side * s * 0.040 * np.cos(a)[:, None] * -1 + up * (0.016 * np.sin(a))[:, None] + adir * 0.006
        loops.append(pts)
    for pts in loops:
        n = len(pts)
        inner = pts - adir[None] * 0.016
        outer = pts + adir[None] * 0.016
        Vb = np.concatenate([inner, outer])
        b0 = mb.add_verts(Vb, part=np.full(2 * n, PART["bow"]), tpar=np.zeros(2 * n), theta=np.zeros(2 * n))
        for j in range(n):
            j1 = (j + 1) % n
            uv = rect_uv(DRESS_RECT["bow"], [j / n, (j + 1) / n, (j + 1) / n, j / n], [0, 0, 1, 1])
            mb.add_face((b0 + j, b0 + j1, b0 + n + j1, b0 + n + j), uv, 0)
    # caídas: siguen la superficie superior de la falda
    for s in (1, -1):
        pts = []
        for k in range(8):
            d = k * 0.026
            p = knot + side * s * (0.010 + 0.012 * k) + adir * d
            pts.append(p)
        pts = np.array(pts)
        pts = drape_on(skirt_V, pts, 0.004)
        w = side * 0.017
        Vt = np.concatenate([pts - w, pts + w])
        n = len(pts)
        b0 = mb.add_verts(Vt, part=np.full(2 * n, PART["bow"]), tpar=np.zeros(2 * n), theta=np.zeros(2 * n))
        for k in range(n - 1):
            uv = rect_uv(DRESS_RECT["bow"], [k / n, (k + 1) / n, (k + 1) / n, k / n], [0, 0, 1, 1])
            mb.add_face((b0 + k, b0 + k + 1, b0 + n + k + 1, b0 + n + k), uv, 0)
    return dict(knot=knot)


def drape_on(surfV, pts, off):
    """Baja cada punto hasta la superficie (vértices de la falda) más cercana por arriba."""
    S_ = surfV.reshape(-1, 3)
    out = pts.copy()
    for i, p in enumerate(pts):
        d = np.linalg.norm(S_[:, [0, 2]] - p[[0, 2]], axis=1)
        near = np.argsort(d)[:6]
        y = np.max(S_[near, 1])
        out[i, 1] = y + off
    return out


def build_crown(body, mb, seed=3):
    rng = np.random.default_rng(seed)
    ring, th = crown_ring(body, 32)
    hc = body.to_world("head", CROWN_C)
    n = len(ring)
    T = np.roll(ring, -1, 0) - np.roll(ring, 1, 0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    out = ring - hc
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    up = np.cross(T, out)
    # banda (tubo aplastado de 6 lados)
    sides = 6
    Vb = []
    for i in range(n):
        for k in range(sides):
            a = 2 * math.pi * k / sides
            Vb.append(ring[i] + out[i] * 0.0035 * (1 + math.cos(a)) + up[i] * 0.0030 * math.sin(a))
    Vb = np.array(Vb)
    b0 = mb.add_verts(Vb, part=np.full(len(Vb), PART["crown"]), tpar=np.zeros(len(Vb)), theta=np.zeros(len(Vb)))
    for i in range(n):
        i1 = (i + 1) % n
        for k in range(sides):
            k1 = (k + 1) % sides
            uv = rect_uv(DRESS_RECT["crown"], [i / n, (i + 1) / n, (i + 1) / n, i / n],
                         [0.1 + 0.15 * k / sides, 0.1 + 0.15 * k / sides, 0.1 + 0.15 * k1 / sides, 0.1 + 0.15 * k1 / sides])
            mb.add_face((b0 + i * sides + k, b0 + i1 * sides + k, b0 + i1 * sides + k1, b0 + i * sides + k1), uv, 0)
    # flores de azahar: 5 pétalos curvos + botón
    flowers = []
    for i in range(0, n, 2):
        if math.sin(th[i]) < -0.55 and rng.random() < 0.6:
            continue            # atrás, bajo el velo, menos flores
        c = ring[i] + out[i] * 0.006 + up[i] * 0.002
        nrm_f = nrm(out[i] * 0.8 + up[i] * 0.6)
        tx = T[i]
        ty = np.cross(nrm_f, tx)
        r = rng.uniform(0.0075, 0.0105)
        rot0 = rng.uniform(0, 2 * math.pi)
        for p in range(5):
            a = rot0 + 2 * math.pi * p / 5
            d = math.cos(a) * tx + math.sin(a) * ty
            q0 = c + nrm_f * 0.001
            q1 = c + d * r * 0.55 + nrm_f * 0.0025 + (math.cos(a + 0.5) * tx + math.sin(a + 0.5) * ty) * r * 0.30
            q2 = c + d * r + nrm_f * 0.0010
            q3 = c + d * r * 0.55 + nrm_f * 0.0025 + (math.cos(a - 0.5) * tx + math.sin(a - 0.5) * ty) * r * 0.30
            bb = mb.add_verts(np.array([q0, q1, q2, q3]), part=np.full(4, PART["crown"]), tpar=np.ones(4), theta=np.zeros(4))
            uv = rect_uv(DRESS_RECT["crown"], [0.5, 0.62, 0.74, 0.62], [0.55, 0.9, 0.55, 0.3])
            mb.add_face((bb, bb + 1, bb + 2, bb + 3), uv, 0)
        # botón central (pirámide)
        tip = c + nrm_f * 0.0045
        q = [c + (math.cos(a) * tx + math.sin(a) * ty) * 0.0022 + nrm_f * 0.0015 for a in np.linspace(0, 2 * math.pi, 4, endpoint=False)]
        bb = mb.add_verts(np.array(q + [tip]), part=np.full(5, PART["crown"]), tpar=np.ones(5), theta=np.zeros(5))
        for k in range(4):
            uv = rect_uv(DRESS_RECT["crown"], [0.30, 0.38, 0.34], [0.5, 0.5, 0.9])
            mb.add_face((bb + k, bb + (k + 1) % 4, bb + 4), uv, 0)
        flowers.append(c)
    return dict(ring=ring, flowers=np.array(flowers))


# ====================================================================== tiras de recorte
def edge_strip(mb, pts, dirs, lengths, rect, rect_rep=0.09, part=None, flip=False, closed=True, v_top=1.0):
    """Tira de quads colgando de 'pts' en la dirección 'dirs' (longitudes por punto).
    El UV recorre el rectángulo cada ~rect_rep metros (UV por esquina, sin costuras visibles)."""
    n = len(pts)
    top = pts
    bot = pts + dirs * lengths[:, None]
    V = np.concatenate([top, bot])
    b0 = mb.add_verts(V, part=np.full(2 * n, part), tpar=np.concatenate([np.zeros(n), np.ones(n)]),
                      theta=np.tile(np.arange(n) / n, 2))
    seg = np.linalg.norm(np.roll(pts, -1, 0) - pts, axis=1)
    acc = 0.0
    m = n if closed else n - 1
    for j in range(m):
        j1 = (j + 1) % n
        u0 = acc / rect_rep
        acc += seg[j]
        u1 = acc / rect_rep
        if u1 > 1.0:
            u0, u1 = 0.0, seg[j] / rect_rep
            acc = seg[j]
        uv = rect_uv(rect, [u0, u1, u1, u0], [v_top, v_top, 0.0, 0.0])
        if flip:
            mb.add_face((b0 + j, b0 + n + j, b0 + n + j1, b0 + j1), uv[[0, 3, 2, 1]], 0)
        else:
            mb.add_face((b0 + j, b0 + j1, b0 + n + j1, b0 + n + j), uv, 0)
    return b0


PART = {"bodice": 0, "sleeve_L": 1, "sleeve_R": 2, "skirt": 3, "sash": 4, "bow": 5, "crown": 6,
        "veil": 10, "lace_collar": 11, "lace_cuff": 12, "fringe_hem": 13, "fringe_sleeve": 14, "hair": 15}
