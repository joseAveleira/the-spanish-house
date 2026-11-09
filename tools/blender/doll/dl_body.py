# Cuerpo de la muñeca, en coordenadas de la muñeca (Blender, Z arriba, -Y frente):
# cuerpo del vestido, mangas de farol, esclavina de encaje, fajín, falda (simulación de
# tela de Blender), bombachos, brazos con las manos en el regazo, piernas con calcetines
# vueltos y merceditas con trabilla.
import math
import numpy as np
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import dl_util as U
import dl_params as P
import dl_textures as TX

D = math.radians
UP = np.array([0.0, 0.0, 1.0])
TORSO_UP = P.M_LEAN @ UP


def band_v(name, t):
    a, b = TX.BANDS[name]
    return a + (b - a) * np.clip(t, 0.0, 1.0)


def nrm(v):
    v = np.asarray(v, np.float64)
    return v / max(np.linalg.norm(v), 1e-12)


def make_part(name, verts, faces, uv_vert=None, wrap=True, uscale=1.0, mat=None, ref=None, uv_loops=None):
    if uv_loops is None and uv_vert is not None:
        uv_loops = U.loops_uv(faces, uv_vert, wrap_u=wrap)
        uv_loops[:, 0] *= uscale
    ob = U.make_mesh(name, verts, faces, uv_loops, ref_center=ref)
    if mat is not None:
        ob.data.materials.append(mat)
    return ob


def bvh_of(objs):
    vs, fs, off = [], [], 0
    for ob in objs:
        v, t = U.mesh_arrays(ob)
        vs.append(v)
        fs.append(t + off)
        off += len(v)
    v = np.vstack(vs)
    f = np.vstack(fs)
    return BVHTree.FromPolygons([tuple(x) for x in v], [tuple(x) for x in f])

# ------------------------------------------------------------------ torso


_TZ = np.array([s[0] for s in P.TORSO])
_TC = np.array([s[1:] for s in P.TORSO])


def torso_section(z):
    return [np.interp(z, _TZ, _TC[:, i]) for i in range(4)]


def superellipse(th, a, b, ex):
    c, s = np.cos(th), np.sin(th)
    return a * np.sign(c) * np.abs(c) ** (2.0 / ex), b * np.sign(s) * np.abs(s) ** (2.0 / ex)


def torso_ring(z, th, off=0.0):
    """Anillo del torso a la altura z (coords del torso) -> coords de la muñeca.
    th = 0 hacia +X, th = -pi/2 delante."""
    a, b, yo, ex = torso_section(z)
    x, y = superellipse(th, a + off, b + off, ex)
    return P.torso_to_doll(np.stack([x, y + yo, np.full_like(x, z)], 1))


def build_bodice(mat, n=32, rows=14):
    z0, z1 = P.TORSO[0][0], P.TORSO[-1][0]
    zs = np.linspace(z0, z1, rows)
    th = 2 * math.pi * np.arange(n) / n
    verts, uv = [], []
    for z in zs:
        ring = torso_ring(z, th, 0.0006)
        # arrugas horizontales en los costados (por estar sentada)
        wr = 0.0005 * np.sin(2 * math.pi * (z - 0.09) / 0.0075) * math.exp(-((z - 0.100) / 0.012) ** 2)
        side = np.abs(np.cos(th))[:, None]
        c = P.torso_to_doll(np.array([[0, 0, z]]))[0]
        dirv = ring - c
        dirv[:, 2] = 0
        dirv /= np.maximum(np.linalg.norm(dirv, axis=1, keepdims=True), 1e-9)
        verts.append(ring + dirv * wr * side)
        uv += [(j / n, band_v("plain", 0.05 + 0.85 * (z - z0) / (z1 - z0))) for j in range(n)]
    faces = U.grid_quads(rows, n, wrap=True)
    return make_part("bodice", np.vstack(verts), faces, np.array(uv), uscale=2.0, mat=mat,
                     ref=P.torso_to_doll(np.array([[0, 0, 0.13]]))[0])

# ------------------------------------------------------------------ mangas


def shoulder(s):
    return P.torso_to_doll(P.SHOULDER_T * np.array([s, 1.0, 1.0]))


def build_sleeve(s, mat, n=20, rows=10):
    S, E = shoulder(s), P.ELBOW[s]
    d = nrm(E - S)
    ts = np.linspace(0, 1, rows)
    path = S[None, :] + d[None, :] * (-0.010 + 0.046 * ts)[:, None]
    rr = np.interp(ts, [0, 0.2, 0.5, 0.78, 0.92, 1.0], [0.0150, 0.0215, 0.0228, 0.0205, 0.0155, 0.0138])
    ph = 2 * math.pi * np.arange(n) / n
    A = 0.07 * U.smoothstep(0.72, 1.0, ts) + 0.05 * (1 - U.smoothstep(0.0, 0.25, ts))
    R = rr[:, None] * (1 + A[:, None] * np.cos(12 * ph + 0.4 * s)[None, :]
                       + 0.035 * np.sin(math.pi * ts)[:, None] * np.cos(5 * ph + 1.3)[None, :])
    v, f, uvv = U.tube(path, R, n, up=(0, -1, 0), cap_start=2)
    uv = np.stack([uvv[:, 0], band_v("plain", 0.25 + 12.0 * np.clip(uvv[:, 1], -0.01, 0.05))], 1)
    sl = make_part("sleeve%d" % s, v, f, uv, uscale=1.5, mat=mat, ref=None)
    # volante de puntilla en el borde de la manga
    t2 = np.linspace(0, 1, 4)
    p2 = path[-2][None, :] + d[None, :] * (0.007 * t2)[:, None]
    r2 = np.interp(t2, [0, 1], [0.0141, 0.0182])
    R2 = r2[:, None] * (1 + 0.07 * np.cos(14 * ph + 0.2)[None, :] * U.smoothstep(0.0, 1.0, t2)[:, None])
    v2, f2, uv2v = U.tube(p2, R2, n, up=(0, -1, 0))
    uv2 = np.stack([uv2v[:, 0], band_v("edge", np.repeat(t2, n) * 1.0)], 1)
    fr = make_part("frill%d" % s, v2, f2, uv2, uscale=2.0, mat=mat)
    return [sl, fr]

# ------------------------------------------------------------------ esclavina y fajín


def build_collar(mat, support, n=40, rows=7):
    """Esclavina de encaje proyectada sobre el cuerpo y las mangas."""
    bvh = bvh_of(support)
    C = P.J + P.M_LEAN @ np.array([0.0, 0.0, -0.005])
    th = 2 * math.pi * np.arange(n) / n
    al = np.radians(np.linspace(30, 74, rows))
    pts = np.zeros((rows, n, 3))
    for i, a in enumerate(al):
        for j, t in enumerate(th):
            d = P.M_LEAN @ np.array([math.cos(t) * math.sin(a), math.sin(t) * math.sin(a), -math.cos(a)])
            hit = bvh.ray_cast(Vector(C), Vector(d), 0.2)
            if hit[0] is not None:
                pts[i, j] = np.array(hit[0]) + np.array(hit[1]) * 0.0014
            else:
                pts[i, j] = pts[i - 1, j] + d * 0.006 if i else C + d * 0.02
    # suavizado + separación de la superficie
    for _ in range(4):
        sm = pts.copy()
        sm[:, :] = 0.5 * pts + 0.125 * (np.roll(pts, 1, 1) + np.roll(pts, -1, 1))
        sm[1:-1] += 0.125 * (pts[:-2] + pts[2:])
        sm[0] += 0.25 * pts[0]
        sm[-1] += 0.25 * pts[-1]
        pts = sm
        for i in range(rows):
            for j in range(n):
                loc, no, _, dist = bvh.find_nearest(Vector(pts[i, j]))
                if loc is None:
                    continue
                loc, no = np.array(loc), np.array(no)
                h = np.dot(pts[i, j] - loc, no)
                if h < 0.0012:
                    pts[i, j] += no * (0.0012 - h)
    # la puntilla cae un poco sobre las mangas
    verts = pts.reshape(-1, 3)
    uv = np.array([(j / n, band_v("insert", 0.0) + (TX.BANDS["edge"][1] - TX.BANDS["insert"][0]) * i / (rows - 1))
                   for i in range(rows) for j in range(n)])
    faces = U.grid_quads(rows, n, wrap=True, flip=True)
    return make_part("collar", verts, faces, uv, uscale=5.0, mat=mat, ref=P.J + np.array([0, 0, -0.03]))


def build_sash(mat, n=40):
    z0, z1 = P.SASH_Z
    th = 2 * math.pi * np.arange(n) / n
    rows = [(z0, 0.0034), (0.5 * (z0 + z1), 0.0024), (z1, 0.0022)]
    verts, uv = [], []
    for k, (z, off) in enumerate(rows):
        verts.append(torso_ring(z, th, off))
        uv += [(j / n, band_v("ribbon", 0.1 + 0.8 * k / 2.0)) for j in range(n)]
    faces = U.grid_quads(3, n, wrap=True)
    return make_part("sash", np.vstack(verts), faces, np.array(uv), uscale=3.0, mat=mat,
                     ref=P.torso_to_doll(np.array([[0, 0, 0.085]]))[0])

# ------------------------------------------------------------------ bombachos y colisionadores


PELVIS_C = np.array([0.0, 0.006, 0.040])
PELVIS_R = np.array([0.050, 0.044, 0.039])


def ellipsoid_mesh(c, r, n_u=12, n_v=8):
    verts = [c + np.array([0, 0, -r[2]])]
    for i in range(1, n_v):
        th = math.pi * i / n_v - math.pi / 2
        for j in range(n_u):
            ph = 2 * math.pi * j / n_u
            verts.append(c + r * np.array([math.cos(th) * math.cos(ph), math.cos(th) * math.sin(ph), math.sin(th)]))
    verts.append(c + np.array([0, 0, r[2]]))
    verts = np.array(verts)
    faces = [[0, 1 + (j + 1) % n_u, 1 + j] for j in range(n_u)]
    for i in range(n_v - 2):
        a, b = 1 + i * n_u, 1 + (i + 1) * n_u
        faces += [[a + j, a + (j + 1) % n_u, b + (j + 1) % n_u, b + j] for j in range(n_u)]
    top = len(verts) - 1
    a = 1 + (n_v - 2) * n_u
    faces += [[a + j, a + (j + 1) % n_u, top] for j in range(n_u)]
    return verts, faces


def build_bloomers(mat):
    v, f = ellipsoid_mesh(np.zeros(3), PELVIS_R, 12, 8)
    v = P.torso_to_doll(v + PELVIS_C)
    v[:, 2] = np.maximum(v[:, 2], 0.0005)
    uv = np.stack([np.arctan2(v[:, 1], v[:, 0]) / (2 * math.pi) + 0.5, band_v("plain", 0.2 + 0.4 * v[:, 2] / 0.08)], 1)
    parts = [make_part("pelvis", v, f, uv, uscale=2.0, mat=mat, ref=P.torso_to_doll(PELVIS_C[None])[0])]
    for s in P.SIDES:
        H, K = P.HIP[s], P.KNEE[s]
        ts = np.linspace(-0.08, 0.86, 6)
        path = H + (K - H) * ts[:, None]
        r = np.interp(ts, [-0.08, 0.86], [0.0242, 0.0200])
        r[-1] += 0.0012                                       # puño fruncido
        vv, ff, uvv = U.tube(path, r, 8, up=(0, 0, 1), cap_end=1)
        uv = np.stack([uvv[:, 0], band_v("plain", 0.3 + 3.0 * uvv[:, 1])], 1)
        parts.append(make_part("thigh%d" % s, vv, ff, uv, uscale=1.0, mat=mat))
    return parts


def build_colliders():
    """Cuerpos simples para la simulación de la falda (no se exportan)."""
    obs = []
    v, f = ellipsoid_mesh(np.zeros(3), PELVIS_R + 0.0008, 20, 12)
    obs.append(U.make_mesh("col_pelvis", P.torso_to_doll(v + PELVIS_C), f, smooth=False))
    v, f = ellipsoid_mesh(np.zeros(3), np.array([0.0465, 0.0365, 0.034]), 20, 12)
    obs.append(U.make_mesh("col_belly", P.torso_to_doll(v + np.array([0, -0.003, 0.092])), f, smooth=False))
    for s in P.SIDES:
        H, K, A = P.HIP[s], P.KNEE[s], P.ANKLE[s]
        for (a, b, r0, r1, nm) in ((H - (K - H) * 0.1, K, 0.0250, 0.0202, "thigh"), (K, A, 0.0180, 0.0118, "shin")):
            path = U.resample(np.vstack([a, b]), 10)
            vv, ff, _ = U.tube(path, np.linspace(r0, r1, 10), 16, cap_start=3, cap_end=3)
            obs.append(U.make_mesh("col_%s%d" % (nm, s), vv, ff, smooth=False))
    bed = U.make_mesh("col_bed", np.array([[-0.5, -0.6, -0.0004], [0.5, -0.6, -0.0004], [0.5, 0.5, -0.0004], [-0.5, 0.5, -0.0004]]),
                      [[0, 1, 2, 3]], smooth=False)
    obs.append(bed)
    for ob in obs:
        ob.modifiers.new("Collision", 'COLLISION')
        c = ob.collision
        c.thickness_outer = 0.0006
        c.thickness_inner = 0.002
        c.cloth_friction = 12.0
        c.damping = 0.6
    return obs

# ------------------------------------------------------------------ falda


def build_skirt(mat, colliders, frames=None, ns=None, nr=None):
    ns = ns or P.SKIRT_SEG
    nr = nr or P.SKIRT_RINGS
    frames = frames or P.SKIRT_FRAMES
    th = 2 * math.pi * np.arange(ns) / ns
    W = torso_ring(P.WAIST_Z, th, 0.0016)
    tang = np.roll(W, -1, 0) - np.roll(W, 1, 0)
    nrmv = np.cross(tang, TORSO_UP)
    nrmv /= np.linalg.norm(nrmv, axis=1, keepdims=True)
    Lth = P.SKIRT_LEN_FRONT + (P.SKIRT_LEN_BACK - P.SKIRT_LEN_FRONT) * (1 + np.sin(th)) / 2
    slope = D(14.0)
    rho = np.linspace(0, 1, nr)
    verts = W[None] + (rho[:, None, None] * Lth[None, :, None]) * \
        (nrmv[None] * math.cos(slope) - TORSO_UP[None, None, :] * math.sin(slope))
    verts = verts.reshape(-1, 3)
    faces = U.grid_quads(nr, ns, wrap=True, flip=True)
    uv = np.stack([np.tile(th / (2 * math.pi), nr), np.repeat(0.17 + (0.985 - 0.17) * rho, ns)], 1)
    ob = make_part("skirt", verts, faces, uv, uscale=P.SKIRT_REPEAT, mat=mat)
    vg = ob.vertex_groups.new(name="pin")
    vg.add(list(range(ns)), 1.0, 'REPLACE')
    cl = ob.modifiers.new("Cloth", 'CLOTH')
    st = cl.settings
    st.quality = 8
    st.mass = 0.004
    st.air_damping = 2.5
    st.tension_stiffness = 14.0
    st.compression_stiffness = 14.0
    st.shear_stiffness = 6.0
    st.bending_stiffness = 0.010
    st.tension_damping = 4.0
    st.compression_damping = 4.0
    st.shear_damping = 4.0
    st.bending_damping = 0.4
    st.vertex_group_mass = "pin"
    st.pin_stiffness = 1.0
    cs = cl.collision_settings
    cs.collision_quality = 4
    cs.distance_min = 0.0011
    cs.use_self_collision = True
    cs.self_distance_min = 0.0006
    cs.self_friction = 6.0
    cs.friction = 8.0
    sc = bpy.context.scene
    sc.frame_start = 1
    sc.frame_end = frames
    cl.point_cache.frame_start = 1
    cl.point_cache.frame_end = frames
    for f in range(1, frames + 1):
        sc.frame_set(f)
    U.apply_modifiers(ob)
    ob.vertex_groups.clear()
    sc.frame_set(1)
    return ob

# ------------------------------------------------------------------ piernas


def leg_radius(t):
    return np.interp(t, [0, 0.12, 0.32, 0.62, 0.86, 1.0, 1.08], [0.0172, 0.0170, 0.0176, 0.0150, 0.0118, 0.0106, 0.0104])


def foot_frame(s):
    """Ejes del pie: L lateral, F hacia la punta, N normal de la suela (hacia delante)."""
    R = P.rot_y(s * P.FOOT_OUT[s]) @ P.rot_x(P.FOOT_FWD)
    return R @ np.array([1.0, 0, 0]), R @ np.array([0, 0, 1.0]), R @ np.array([0, -1.0, 0])


SHOE = [  # (y_f, semiancho, z_suela, z_empeine) en coords de pie (m)
    (-0.0125, 0.0068, -0.0182, -0.0055),
    (-0.0096, 0.0093, -0.0192, 0.0002),
    (-0.0040, 0.0114, -0.0196, 0.0034),
    (0.0055, 0.0116, -0.0196, 0.0036),
    (0.0150, 0.0108, -0.0196, 0.0008),
    (0.0240, 0.0110, -0.0196, -0.0036),
    (0.0320, 0.0110, -0.0194, -0.0074),
    (0.0385, 0.0098, -0.0191, -0.0102),
    (0.0425, 0.0068, -0.0186, -0.0124),
]


def _shoe_section(ph, w, zb, zt):
    """Sección redondeada: suela plana, empeine curvo. ph = 0 arriba (empeine)."""
    zc, hz = 0.5 * (zb + zt), 0.5 * (zt - zb)
    c, s_ = np.cos(ph), np.sin(ph)
    ex = np.where(c >= 0, 2.4, 4.0)
    x = w * np.sign(s_) * np.abs(s_) ** (2 / ex)
    z = zc + hz * np.sign(c) * np.abs(c) ** (2 / ex)
    return x, z


def build_leg(s, mats, n=8):
    K, A = P.KNEE[s], P.ANKLE[s]
    sh = A - K
    Ls = np.linalg.norm(sh)
    dsh = sh / Ls
    tt = np.linspace(0, 1.06, 15)
    path = K + dsh * Ls * tt[:, None]
    v, f, uvv = U.tube(path, leg_radius(tt), n, up=(0, 0, 1), cap_start=2)
    uv = np.stack([uvv[:, 0], 0.005 + 0.085 * np.clip(uvv[:, 1] / (Ls * 1.06), 0, 1)], 1)
    parts = [make_part("leg%d" % s, v, f, uv, uscale=0.25, mat=mats["doll_porcelain"])]
    # calcetín vuelto
    t2 = np.array([0.695, 0.70, 0.725, 0.75, 0.775, 0.80, 0.86, 0.93, 1.0, 1.07])
    extra = np.array([0.0002, 0.0020, 0.0030, 0.0030, 0.0022, 0.0012, 0.0011, 0.0011, 0.0011, 0.0011])
    p2 = K + dsh * Ls * t2[:, None]
    v2, f2, uv2v = U.tube(p2, leg_radius(t2) + extra, n, up=(0, 0, 1))
    uv2 = np.stack([uv2v[:, 0], band_v("sock", np.repeat((t2 - 0.695) / (1.07 - 0.695), n))], 1)
    parts.append(make_part("sock%d" % s, v2, f2, uv2, uscale=1.0, mat=mats["doll_dress"]))
    parts += build_shoe(s, A, mats["doll_shoes"])
    return parts


def build_shoe(s, A, mat, n=12):
    L, F, N = foot_frame(s)
    Zf = -N
    ph = 2 * math.pi * np.arange(n) / n
    secs = []
    for (yf, w, zb, zt) in SHOE:
        x, z = _shoe_section(ph, w, zb, zt)
        secs.append(A + x[:, None] * L + yf * F + z[:, None] * Zf)
    verts = np.vstack(secs)
    m = len(SHOE)
    faces = U.grid_quads(m, n, wrap=True)
    heel = len(verts)
    toe = heel + 1
    y0, w0, zb0, zt0 = SHOE[0]
    y1, w1, zb1, zt1 = SHOE[-1]
    verts = np.vstack([verts, A + (y0 - 0.0022) * F + 0.5 * (zb0 + zt0) * Zf, A + (y1 + 0.0018) * F + 0.5 * (zb1 + zt1) * Zf])
    faces += [[heel, (j + 1) % n, j] for j in range(n)]
    faces += [[(m - 1) * n + j, (m - 1) * n + (j + 1) % n, toe] for j in range(n)]
    uv = np.array([(j / n, k / (m - 1)) for k in range(m) for j in range(n)] + [(0.5, 0.0), (0.5, 1.0)])
    shoe = make_part("shoe%d" % s, verts, faces, uv, uscale=1.0, mat=mat, ref=A + 0.015 * F - 0.008 * Zf)
    # trabilla sobre el empeine y botón en el lado de fuera
    ys = 0.0085
    w, zb, zt = np.interp(ys, [q[0] for q in SHOE], [q[1] for q in SHOE]), -0.0200, 0.0036
    arc = np.radians(np.linspace(-100, 100, 12))
    xa, za = _shoe_section(arc, w + 0.0006, zb, zt + 0.0007)
    path = A + xa[:, None] * L + ys * F + za[:, None] * Zf
    nn = 4
    phs = 2 * math.pi * np.arange(nn) / nn + math.pi / 4
    ra, rb = 0.0022, 0.0005
    rr = 1.0 / np.sqrt((np.cos(phs) / ra) ** 2 + (np.sin(phs) / rb) ** 2)
    vs, fs, uvs = U.tube(path, np.repeat(rr[None, :], len(path), 0), nn, up=F)
    uvs = np.stack([0.1 + 0.2 * uvs[:, 0], 0.4 + 2.0 * uvs[:, 1]], 1)
    strap = make_part("strap%d" % s, vs, fs, uv_loops=U.loops_uv(fs, uvs), mat=mat)
    bc = A + s * (w + 0.0012) * L + ys * F + 0.5 * (zb + zt) * Zf + 0.004 * Zf
    bv, bf = ellipsoid_mesh(np.zeros(3), np.array([0.0015, 0.0015, 0.0008]), 6, 4)
    # orienta el botón hacia fuera del pie
    ax = s * L
    t1 = nrm(np.cross(ax, F))
    Mb = np.stack([t1, F, ax], 1)
    bv = bc + bv @ Mb.T
    buv = np.full((len(bv), 2), 0.2)
    button = make_part("button%d" % s, bv, bf, uv_loops=U.loops_uv(bf, buv), mat=mat, ref=bc)
    return [shoe, strap, button]

# ------------------------------------------------------------------ brazos y manos


ARM_T = np.array([q[0] for q in P.ARM_R])
ARM_RV = np.array([q[1] for q in P.ARM_R])


def place_hand(s, bvh):
    """Coloca la mano apoyada sobre la falda (rayo hacia abajo)."""
    hd = nrm(P.HAND_DIR[s])
    W0 = P.WRIST[s].copy()
    pc = W0 + hd * 0.012

    def surf(p):
        hit = bvh.ray_cast(Vector(p + np.array([0, 0, 0.06])), Vector((0, 0, -1)), 0.2)
        return hit[0].z if hit[0] is not None else p[2] - 0.006

    z_p = surf(pc)
    tip = pc + hd * 0.022
    z_t = surf(tip)
    # dirección siguiendo la pendiente del muslo
    hxy = hd.copy()
    hxy[2] = 0
    hxy = nrm(hxy)
    slope = (z_t - z_p) / 0.022
    Xh = nrm(hxy + np.array([0, 0, slope]))
    W = pc - Xh * 0.012
    W[2] += (z_p + 0.0051) - pc[2]
    Zh = nrm(UP - Xh * np.dot(UP, Xh))
    # leve giro: el lado del pulgar algo levantado
    Yh = np.cross(Zh, Xh)
    roll = D(9.0) * -s
    Zh = nrm(Zh * math.cos(roll) + Yh * math.sin(roll))
    return W, Xh, Zh


def _finger(base, d0, Zh, Yh, length, r0, flex, n=5):
    segs = np.array([0.45, 0.30, 0.25]) * length
    pts = [base]
    ang = 0.0
    for L_, fx in zip(segs, flex):
        ang += fx
        dvec = d0 * math.cos(ang) - Zh * math.sin(ang)
        pts.append(pts[-1] + dvec * L_)
    path = U.catmull(np.array(pts), 7)
    rr = np.linspace(r0, r0 * 0.78, len(path))
    return U.tube(path, rr, n, up=Zh, cap_end=2)


def build_hand(s, W, Xh, Zh, mat):
    Yh = np.cross(Zh, Xh)
    thumb = -s                       # lado del pulgar en Yh (hacia el centro del cuerpo)
    parts = []
    # palma: tubo de sección superelíptica
    xs = np.array([-0.0030, 0.0033, 0.0110, 0.0176, 0.0220])
    ws = np.array([0.0068, 0.0083, 0.0091, 0.0094, 0.0088])
    hs = np.array([0.0041, 0.0043, 0.0041, 0.0036, 0.0030])
    n = 12
    ph = 2 * math.pi * np.arange(n) / n
    ex = 3.0
    R = np.array([1.0 / ((np.abs(np.sin(ph)) / w) ** ex + (np.abs(np.cos(ph)) / h) ** ex) ** (1 / ex) for w, h in zip(ws, hs)])
    path = W + xs[:, None] * Xh + 0.0006 * Zh
    v, f, uvv = U.tube(path, R, n, up=Zh, cap_start=1, cap_end=2)
    uv = np.stack([uvv[:, 0], 0.03 + 1.2 * uvv[:, 1]], 1)
    parts.append(make_part("palm%d" % s, v, f, uv, uscale=0.12, mat=mat))
    # dedos (índice junto al pulgar)
    ys = np.array([-0.0066, -0.0022, 0.0022, 0.0063]) * -thumb
    lens = [0.0160, 0.0180, 0.0170, 0.0136]
    rads = [0.0026, 0.0027, 0.0025, 0.0022]
    flex = [(0.28, 0.36, 0.26), (0.30, 0.40, 0.28), (0.32, 0.40, 0.28), (0.34, 0.42, 0.30)]
    for i in range(4):
        spread = 4.5 * ys[i]
        d0 = nrm(Xh * math.cos(spread) + Yh * math.sin(spread))
        base = W + 0.0190 * Xh + ys[i] * Yh + 0.0003 * Zh
        v, f, uvv = _finger(base, d0, Zh, Yh, lens[i], rads[i], flex[i])
        uv = np.stack([uvv[:, 0], 0.03 + 1.5 * uvv[:, 1]], 1)
        parts.append(make_part("finger%d_%d" % (s, i), v, f, uv, uscale=0.08, mat=mat))
    # pulgar
    base = W + 0.0044 * Xh + thumb * 0.0064 * Yh - 0.0011 * Zh
    d1 = nrm(0.78 * Xh + 0.42 * thumb * Yh - 0.30 * Zh)
    d2 = nrm(0.92 * Xh - 0.10 * thumb * Yh - 0.38 * Zh)
    path = U.catmull(np.array([base, base + d1 * 0.0086, base + d1 * 0.0086 + d2 * 0.0072]), 6)
    v, f, uvv = U.tube(path, np.linspace(0.0031, 0.0024, len(path)), 5, up=Zh, cap_end=2)
    uv = np.stack([uvv[:, 0], 0.03 + 1.5 * uvv[:, 1]], 1)
    parts.append(make_part("thumb%d" % s, v, f, uv, uscale=0.08, mat=mat))
    return parts


def build_arm(s, W, mat, n=9):
    S, E = shoulder(s), P.ELBOW[s]
    ctrl = np.array([S + (E - S) * 0.22, S + (E - S) * 0.6, E, E + (W - E) * 0.5, W])
    path = U.catmull(ctrl, 22)
    tpar = np.interp(np.linspace(0, 4, 22), [0, 1, 2, 3, 4], [0.22, 0.6, 1.0, 1.5, 2.0])
    rr = np.interp(tpar, ARM_T, ARM_RV)
    v, f, uvv = U.tube(path, rr, n, up=(0, -1, 0), cap_end=2)
    uv = np.stack([uvv[:, 0], 0.005 + 0.085 * np.clip(uvv[:, 1] / 0.15, 0, 1)], 1)
    return make_part("arm%d" % s, v, f, uv, uscale=0.25, mat=mat)


def build_arms(mats, support):
    bvh = bvh_of(support)
    parts = []
    for s in P.SIDES:
        W, Xh, Zh = place_hand(s, bvh)
        parts.append(build_arm(s, W, mats["doll_porcelain"]))
        parts += build_hand(s, W, Xh, Zh, mats["doll_porcelain"])
    return parts
