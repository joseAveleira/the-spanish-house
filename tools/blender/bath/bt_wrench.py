# Llave inglesa vieja (tipo "Crescent", ~0.26 m) muy oxidada -> wrench.glb
# Ejes glTF: eje largo en -Z (cabeza en z ~ -0.17..-0.21, final del mango en z = +0.06), caras planas
# perpendiculares a X, las bocas en el plano YZ: la boca mira a la punta (-Z) inclinada 15° hacia +Y y
# la mandíbula móvil está en el lado +Y (al abrir se desplaza hacia +Y). Origen: centro de la zona de
# agarre del mango, a 6 cm del final.
import math
import os

import numpy as np

import bt_paint as BP
import bt_parts as BT
import bt_util as U

ALPHA = math.radians(15.0)
H = np.array([-0.163, 0.004])                       # centro de la cabeza (z, y)
M = np.array([-math.cos(ALPHA), math.sin(ALPHA)])    # eje de la boca (hacia la punta)
PV = np.array([math.sin(ALPHA), math.cos(ALPHA)])    # transversal (lado de la mandíbula móvil)
T_HANDLE, T_HEAD, T_JAW, T_WORM = 1, 2, 3, 4
FRAME = ((0.0, 0.0, 0.0), (0.0, 0.0, 1.0), (0.0, 1.0, 0.0), (-1.0, 0.0, 0.0))   # (u, v) = (z, y)
WORM_C = (-0.0200, -0.0055)                          # centro del sinfín en (a, b)


def hl(a, b):
    """Coordenadas de la cabeza (a a lo largo de la boca, b transversal) -> (z, y)."""
    return H + a * M + b * PV


def _half_w(z):
    return np.interp(z, [-0.112, -0.060, 0.035, 0.060], [0.0128, 0.0122, 0.0110, 0.0110])


def handle_outline():
    zs = np.linspace(-0.106, 0.049, 16)
    up = [(z, _half_w(z)) for z in zs]
    end = [(0.049 + 0.011 * math.cos(t), 0.011 * math.sin(t)) for t in np.linspace(math.pi / 2, -math.pi / 2, 9)[1:-1]]
    lo = [(z, -_half_w(z)) for z in zs[::-1]]
    return np.array(up + end + lo)


def head_outline():
    pts_ab = [(-0.056, -0.0235), (-0.046, -0.0328), (-0.030, -0.0378), (-0.010, -0.0388), (0.008, -0.0372),
              (0.022, -0.0335), (0.032, -0.0282), (0.0378, -0.0222), (0.0398, -0.0160), (0.0392, -0.0118),
              (0.0365, -0.0101), (0.0200, -0.0100), (0.0050, -0.0100), (0.0016, -0.0086), (0.0002, -0.0052),
              (0.0002, 0.0080), (0.0011, 0.0113), (0.0030, 0.0131), (-0.0040, 0.0228), (-0.0260, 0.0262),
              (-0.0440, 0.0232), (-0.0560, 0.0180)]
    head = [tuple(hl(a, b)) for a, b in pts_ab]
    # muñón del cuello (se mete en el mango, más delgado)
    neck = [(-0.100, 0.0136), (-0.100, -0.0136)]
    return np.array(head + neck)


def jaw_outline():
    pts_ab = [(-0.024, 0.0095), (-0.0010, 0.0095), (0.0020, 0.0123), (0.0180, 0.0123), (0.0315, 0.0123),
              (0.0338, 0.0145), (0.0342, 0.0215), (0.0310, 0.0285), (0.0200, 0.0322), (0.0020, 0.0335),
              (-0.0140, 0.0318), (-0.0240, 0.0268)]
    return np.array([tuple(hl(a, b)) for a, b in pts_ab])


def _circle(c, r, n):
    return [(c[0] + r * math.cos(t), c[1] + r * math.sin(t)) for t in np.linspace(0, 2 * np.pi, n + 1)[:-1]]


def window_outline():
    a0, a1, b0, b1, rc = -0.0310, -0.0090, -0.0180, 0.0068, 0.0030
    pts = []
    for (ca, cb), s in (((a1 - rc, b0 + rc), -90), ((a1 - rc, b1 - rc), 0), ((a0 + rc, b1 - rc), 90), ((a0 + rc, b0 + rc), 180)):
        for k in range(3):
            t = math.radians(s + 45 * k)
            pts.append((ca + rc * math.cos(t), cb + rc * math.sin(t)))
    return np.array([tuple(hl(a, b)) for a, b in pts])


def worm_part():
    """Sinfín moleteado: torno a lo largo del eje transversal PV, dentro de la ventana."""
    c2 = hl(*WORM_C)
    prof = [(-0.0118, 0.0050), (-0.0110, 0.0068), (-0.0080, 0.0072), (-0.0055, 0.0064), (-0.0030, 0.0072),
            (0.0, 0.0064), (0.0030, 0.0072), (0.0055, 0.0064), (0.0080, 0.0072), (0.0110, 0.0068), (0.0118, 0.0050)]
    n = 12
    ph = 2 * np.pi * np.arange(n) / n
    ax = np.array([0.0, PV[1], PV[0]])           # (x, y, z)
    e1 = np.array([1.0, 0.0, 0.0])
    e2 = np.cross(ax, e1)
    rows = []
    for s, r in prof:
        c = np.array([0.0, c2[1], c2[0]]) + s * ax
        rows.append(c[None, :] + r * (np.cos(ph)[:, None] * e1[None, :] + np.sin(ph)[:, None] * e2[None, :]))
    P = np.stack(rows)
    s_ax = np.array([p[0] for p in prof])
    ex = np.stack([np.repeat(s_ax[:, None], n, 1), np.repeat(ph[None, :], len(prof), 0), np.zeros((len(prof), n))], -1)
    g = BT.GridIslands('worm', P, [(0, len(prof) - 1, 'strip')], tag=T_WORM, ex=ex)
    # orientación: comprobar contra el eje
    p = P[1:3, :2].reshape(-1, 3)
    return g


def build_mesh():
    thick = (lambda u, v: 0.0086 + 0.0042 * U.smoothstep(-0.072, -0.106, u))     # se engruesa hacia el cuello
    handle = BT.Plate('handle', handle_outline(), [_circle((0.047, 0.0), 0.0046, 12)], thick, 0.0016, FRAME,
                      tag=T_HANDLE, seg=2, chunk=0.12)
    head = BT.Plate('head', head_outline(), [window_outline()], 0.0136, 0.0016, FRAME, tag=T_HEAD, seg=2, chunk=0.12)
    jaw = BT.Plate('jaw', jaw_outline(), [], 0.0116, 0.0015, FRAME, tag=T_JAW, seg=2, chunk=0.12)
    worm = worm_part()
    parts = [handle, head, jaw, worm]
    rects, dens = BT.pack_parts(parts, 512, pad_px=4)
    mb = U.MeshB(n_extra=3)
    for p, r in zip(parts, rects):
        start = len(mb.faces)
        p.emit(mb, r)
        if p is worm:
            V = mb.positions()
            f = mb.faces[start]
            q = V[f]
            nrm = np.cross(q[1] - q[0], q[2] - q[0])
            c2 = hl(*WORM_C)
            axis_pt = np.array([0.0, c2[1], c2[0]])
            ax = np.array([0.0, PV[1], PV[0]])
            v = q.mean(0) - axis_pt
            v -= ax * np.dot(v, ax)
            if np.dot(nrm, v) < 0:
                mb.flip_from(start)
    return mb, dens


def paint(cv, ao, seed=51):
    """Óxido anaranjado y pardo con picaduras, acero oscuro pulido en cantos y caras de la boca,
    mugre grasienta en el mango; acanaladura del mango y rosca del sinfín en el mapa de normales."""
    P, N, tag = cv.P, cv.N, cv.tag
    n = cv.n()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    nz = U.fbm3(P * 120.0, 3, seed)
    fine = U.fbm3(P * 700.0, 3, seed + 1)
    col = BP.over(np.tile(np.array([0.43, 0.20, 0.065]), (n, 1)), (0.20, 0.090, 0.035), U.smoothstep(0.35, 0.70, nz))
    col = BP.mul(col, (0.72, 0.55, 0.40), 0.5 * U.smoothstep(0.4, 0.8, fine))
    col = BP.over(col, (0.55, 0.28, 0.08), 0.35 * U.smoothstep(0.62, 0.80, U.fbm3(P * 300.0, 2, seed + 2)))
    rough = 0.86 + 0.08 * fine
    metal = np.zeros(n)
    height = 0.00012 * (fine - 0.5) + 0.00008 * (nz - 0.5)
    # picaduras
    pit = U.smoothstep(0.80, 0.86, U.vnoise3(P * 1400.0, seed + 3))
    col = BP.mul(col, (0.30, 0.20, 0.14), 0.8 * pit)
    height -= 0.0003 * pit
    # acanaladura central del mango (en ambas caras)
    flat = np.abs(N[:, 0]) > 0.85
    hw = _half_w(z)
    groove = flat * (tag == T_HANDLE) * (z > -0.092) * (z < 0.030) * (1 - U.smoothstep(0.50, 0.62, np.abs(y) / hw))
    height -= 0.0008 * groove
    # rosca del sinfín
    worm = tag == T_WORM
    if worm.any():
        s_ax, ph = cv.ex[:, 0], cv.ex[:, 1]
        thread = 0.5 + 0.5 * np.sin(2 * np.pi * (s_ax / 0.0025 + ph / (2 * np.pi)))
        height += worm * 0.00025 * thread
        knurl = worm * U.smoothstep(0.5, 0.9, thread)
        col = BP.mul(col, (0.75, 0.70, 0.65), 0.4 * knurl)
    # acero desnudo y oscuro en los cantos (chaflanes) y en las caras de la boca
    bevel = U.smoothstep(0.92, 0.55, np.abs(N[:, 0])) * U.smoothstep(0.05, 0.35, np.abs(N[:, 0]))
    side = np.abs(N[:, 0]) < 0.3
    a = (z - H[0]) * M[0] + (y - H[1]) * M[1]
    b = (z - H[0]) * PV[0] + (y - H[1]) * PV[1]
    jawface = side * np.isin(tag, [T_HEAD, T_JAW]) * (a > -0.002) * (a < 0.04) * (np.abs(b - 0.001) < 0.0135)
    bare = np.clip(U.smoothstep(0.42, 0.62, 0.6 * bevel + 0.25 * nz + 0.3 * jawface + 0.2 * side * (fine > 0.5)), 0, 1)
    bare *= 1 - 0.7 * pit
    steel = BP.mul(np.tile(np.array([0.24, 0.235, 0.235]), (n, 1)), (0.55, 0.45, 0.38), 0.45 * U.smoothstep(0.5, 0.8, fine))
    col = col * (1 - bare[:, None]) + steel * bare[:, None]
    rough = rough * (1 - bare) + (0.42 + 0.12 * fine) * bare
    metal = metal * (1 - bare) + 0.85 * bare
    # mugre grasienta en el mango
    grease = (tag == T_HANDLE) * U.smoothstep(0.45, 0.70, U.fbm3(P * 45.0, 3, seed + 4)) * (1 - 0.6 * bevel)
    grease += (tag == T_HANDLE) * 0.5 * groove
    grease = np.clip(grease, 0, 1)
    col = BP.over(col, (0.085, 0.068, 0.050), 0.75 * grease)
    rough = rough * (1 - grease) + 0.55 * grease
    metal = metal * (1 - grease)
    aoF = np.clip(ao, 0, 1)
    col *= (1 - 0.5 * (1 - aoF))[:, None]
    cv.col, cv.rough, cv.metal, cv.height = col, np.clip(rough, 0.1, 0.97), np.clip(metal, 0, 1), height


def build(args, out_dir, tex_dir, log, ao_or_ones):
    m = U.placeholder_material('wrench_steel', (0.4, 0.22, 0.1), 0.85)
    root = U.make_empty('wrench')
    mb, dens = build_mesh()
    ob = U.make_object('wrench_body', mb, [m], parent=root, sharp_deg=50)
    log('llave: %d tris (atlas %.0f px/m)' % (U.tri_count(ob), dens))
    cv = BP.Canvas(U.rasterize(U.surface_tris([ob]), 512))
    ao = ao_or_ones(cv, [ob], 256, 0.02, args)
    paint(cv, ao)
    U.finish_material(m, *BP.save_maps(cv, tex_dir, 'wrench_steel', orm_half=False), nrm_strength=1.0)
    objs = [root, ob]
    out = os.path.join(out_dir, 'wrench.glb')
    U.export_glb(objs, out)
    log('exportado %s (%.0f KB)' % (out, os.path.getsize(out) / 1024))
    return objs, wrench_meta(out)


def wrench_meta(path):
    summ, g = U.glb_summary(path)
    V = np.concatenate([mm['pos'] for mm in g['meshes']])
    head = V[V[:, 2] < -0.108]
    hc = 0.5 * (head.min(0) + head.max(0))
    hr = float(np.linalg.norm(head - hc, axis=1).max())
    # cápsula a lo largo de Z que contiene todo
    yc = 0.5 * (V[:, 1].min() + V[:, 1].max())
    r = float(np.hypot(V[:, 0], V[:, 1] - yc).max())
    z0, z1 = V[:, 2].min() + r, V[:, 2].max() - r
    a, b = np.array([0.0, yc, z0]), np.array([0.0, yc, z1])

    def seg_d(Q, a, b):
        ab = b - a
        t = np.clip(((Q - a) @ ab) / (ab @ ab), 0, 1)
        return np.linalg.norm(Q - (a + t[:, None] * ab), axis=1)
    r = float(seg_d(V, a, b).max())
    # cápsula del mango (para agarre/colisión fina)
    hd = V[V[:, 2] > -0.10]
    rh = float(np.hypot(hd[:, 0], hd[:, 1]).max())
    ha, hb = np.array([0.0, 0.0, -0.10]), np.array([0.0, 0.0, V[:, 2].max() - rh])
    rh = float(seg_d(hd, ha, hb).max())
    meta = dict(summ)
    meta.update({
        'file': 'wrench.glb',
        'frame': 'origen en el centro de la zona de agarre (6 cm del final del mango); eje largo -Z hacia la cabeza; '
                 'caras planas perpendiculares a X; boca hacia -Z inclinada 15° hacia +Y, mandíbula móvil en +Y',
        'head_center': [round(float(c), 4) for c in hc],
        'head_sphere_radius': round(hr, 4),
        'capsule': {'a': [round(float(c), 4) for c in a], 'b': [round(float(c), 4) for c in b], 'radius': round(r, 4),
                    'note': 'cubre toda la llave (gorda por la cabeza)'},
        'handle_capsule': {'a': [round(float(c), 4) for c in ha], 'b': [round(float(c), 4) for c in hb], 'radius': round(rh, 4)},
        'mouth': {'opening_dir': [0.0, round(math.sin(ALPHA), 4), round(-math.cos(ALPHA), 4)],
                  'jaw_gap_m': 0.0223, 'movable_jaw_side': '+Y'},
        'grip_point': [0.0, 0.0, 0.0],
    })
    return meta
