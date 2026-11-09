# Virgen vestida ("imagen de vestir") para el fanal de cristal de la cómoda (22 cm con la ráfaga).
# Manto rígido de campana, de terciopelo azul bordado en oro (en la espalda, el anagrama de María
# coronado entre laureles), saya marfil, rostrillo y pechero de encaje, cara tallada con
# encarnadura de pulimento y ojos de cristal, corona imperial y ráfaga de plata cincelada, cetro
# en la mano derecha y el Niño en el brazo izquierdo. La peana torneada, las flores y el fanal los
# pone el juego (src/world/props/religious.js, virginDome).
#
# Uso (headless):
#   blender --background --factory-startup --python build_virgin.py -- [--out ruta.glb]
#
# Ejes glTF: Y arriba, +Z al frente. Origen: centro de la base de la figura (y = 0).
import math
import os
import shutil
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

import meshkit as mk  # noqa: E402
import virgin_tex as vt  # noqa: E402
from sdf import Grid, Ellipsoid, Sphere, Cone, Frame, chain, vec, nrm, rx, rz, basis  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'blender', 'virgin.glb')
H_TOTAL = 0.23                      # alto total al modelar, puntas de la ráfaga incluidas
H_FINAL = 0.22                      # alto con que se exporta (todo se escala igual al final)
D = math.radians
MANTLE, SKIN, SILVER, LACE = 0, 1, 2, 3
MAT_NAMES = ('virgin_mantle', 'virgin_skin', 'virgin_silver', 'virgin_lace')


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    return {'out': a[a.index('--out') + 1] if '--out' in a else OUT}


# ---------------------------------------------------------------------------
# Perfil del manto (triángulo rígido con remate sobre la cabeza)
# ---------------------------------------------------------------------------
Y_T, Y_TOP = 0.174, 0.1905              # fin del triángulo / remate bajo la corona
A_TOP, A_HEM, B_TOP, B_HEM = 0.0150, 0.0640, 0.0150, 0.0560      # (más estrecha: cabe en el fanal)
BELL = 1.22                          # el ancho abre en campana hacia el bajo (1 = cono recto)
FACE_S = 1.15                                       # la cara, algo mayor (1/11 del alto: se lee de lejos)
Y_FC, FACE_HW, FACE_HH = 0.1680, 0.0119, 0.0130     # hueco oval de la cara
Y_NECK, W_NECK, W_HEM = 0.1575, 0.0060, 0.0270      # abertura delantera (saya)
N_TH = 41


def _t(y):
    return np.clip((Y_T - np.asarray(y, float)) / Y_T, 0.0, 1.0)


def _prof(y, top, hem, flare, bell=1.0):
    y = np.asarray(y, float)
    lin = top + (hem - top) * _t(y) ** bell + flare * np.exp(-np.maximum(y, 0) / 0.010)
    cap = top * np.sqrt(np.clip(1 - ((y - Y_T) / (Y_TOP - Y_T)) ** 2, 0, 1))
    return np.where(y <= Y_T, lin, cap)


def pa(y):
    return _prof(y, A_TOP, A_HEM, 0.0045, BELL)


def pb(y):
    return _prof(y, B_TOP, B_HEM, 0.0035)


def pcz(y):
    return -0.0010 - 0.0055 * _t(y)


def opening(y):
    y = np.asarray(y, float)
    low = np.where(y < Y_NECK, W_NECK + (W_HEM - W_NECK) * np.clip((Y_NECK - y) / Y_NECK, 0, 1) ** 0.9,
                   W_NECK * np.clip(1 - (y - Y_NECK) / 0.006, 0, 1))
    oval = FACE_HW * np.sqrt(np.clip(1 - ((y - Y_FC) / FACE_HH) ** 2, 0, 1))
    return np.maximum(low, oval)


def front_z(x, y):
    """z de la superficie delantera del manto (sin pliegues)."""
    return pcz(y) + pb(y) * np.sqrt(np.clip(1 - (np.asarray(x) / pa(y)) ** 2, 0, 1))


def mantle():
    ys = np.r_[np.linspace(0.0, 0.150, 14), np.linspace(0.153, Y_T, 8),
               Y_T + (Y_TOP - Y_T) * np.array([0.3, 0.55, 0.75, 0.9])]
    cols, nr = N_TH + 2, len(ys)
    V = np.zeros((cols, nr, 3))
    UV = np.zeros((cols, nr, 2))
    C = []
    for j, y in enumerate(ys):
        a, b, cz, w = float(pa(y)), float(pb(y)), float(pcz(y)), float(opening(y))
        te = math.asin(min(w / a, 0.97)) if w > 1e-6 else 0.0
        th = te + (2 * np.pi - 2 * te) * np.linspace(0, 1, N_TH)
        dr = (0.0011 * np.sin(9 * th + 0.5) + 0.0006 * np.sin(14 * th + 2.1)) * float(_t(y)) ** 1.6
        if w > 1e-6:      # las orillas se abren un poco hacia fuera
            dr = dr + 0.0009 * (np.exp(-(th - te) / 0.12) + np.exp(-(2 * np.pi - te - th) / 0.12))
        nx, nz = b * np.sin(th), a * np.cos(th)
        nl = np.hypot(nx, nz)
        nx, nz = nx / nl, nz / nl
        P = np.stack([a * np.sin(th) + nx * dr, np.full(N_TH, y), cz + b * np.cos(th) + nz * dr], 1)
        C.append(np.linalg.norm(np.diff(P, axis=0), axis=1).sum())
        k = 0.0016 if w > 1e-6 else 0.0          # canto vuelto hacia dentro (grosor)
        V[0, j] = P[0] - k * np.array([nx[0], 0, nz[0]])
        V[1:-1, j] = P
        V[-1, j] = P[-1] - k * np.array([nx[-1], 0, nz[-1]])
        v = vt.V0_M + (1 - vt.V0_M) * y / Y_TOP
        UV[0, j] = (-0.006, v)
        UV[1:-1, j] = np.stack([np.linspace(0, 1, N_TH), np.full(N_TH, v)], 1)
        UV[-1, j] = (1.006, v)
    Vf, UVf = V.reshape(-1, 3), UV.reshape(-1, 2)
    F = mk.grid_faces(cols, nr)
    pole = len(Vf)
    Vf = np.vstack([Vf, [0.0, Y_TOP, float(pcz(Y_TOP))]])
    UVf = np.vstack([UVf, [0.5, 1.0]])
    for i in range(cols - 1):
        F.append((i * nr + nr - 1, (i + 1) * nr + nr - 1, pole))
    F = mk.orient(Vf, F, np.array([0.0, 0.08, -0.005]))
    return (Vf, F, UVf), ys, np.array(C)


def saya():
    ys = np.linspace(0.0, 0.1460, 12)
    nx = 9
    V, UV = [], []
    for i in range(nx):
        for y in ys:
            w = float(opening(y)) + 0.0045
            x = -w + 2 * w * i / (nx - 1)
            z = float(front_z(x, y)) - (0.0032 - 0.0012 * y / 0.146)
            V.append((x, y, z))
            UV.append((0.5 * y / 0.146, vt.V0_M * (x + 0.036) / 0.072))
    V = np.array(V)
    return V, mk.orient(V, mk.grid_faces(nx, len(ys)), np.array([0, 0.07, -0.05])), np.array(UV)


def bib():
    """Pechero de encaje: baja desde debajo de la barbilla hasta el plano del manto."""
    ys = np.linspace(0.1395, 0.1595, 6)
    nx = 9
    V, UV = [], []
    for i in range(nx):
        for y in ys:
            w = float(opening(y)) + 0.0030
            x = -w + 2 * w * i / (nx - 1)
            t = np.clip((y - 0.1395) / 0.020, 0, 1)
            t = t * t * (3 - 2 * t)
            z = (float(front_z(x, y)) - 0.0013) * (1 - t) + 0.0108 * t + 0.00035 * math.cos(2 * math.pi * x / 0.0022)
            V.append((x, y, z))
            UV.append((x / 0.012, y / 0.012))
    V = np.array(V)
    return V, mk.orient(V, mk.grid_faces(nx, len(ys)), np.array([0, 0.15, -0.03])), np.array(UV)


# ---------------------------------------------------------------------------
# Piezas talladas (campos de distancia -> malla -> diezmado)
# ---------------------------------------------------------------------------
FACE = Frame(rx(D(10)), (0.0, Y_FC, 0.0105), FACE_S)  # mira un poco hacia abajo


def face_sdf(G):
    G.add(Ellipsoid((0, 0.0018, -0.0030), (0.0074, 0.0088, 0.0082)))
    G.add(Ellipsoid((0, -0.0042, -0.0016), (0.0060, 0.0066, 0.0074)), k=0.0035)
    for s in (-1, 1):
        G.add(Ellipsoid((s * 0.0034, -0.0024, 0.0028), (0.0030, 0.0028, 0.0030)), k=0.003)   # mejillas
    G.add(Cone((-0.0038, 0.0031, 0.0042), (0.0038, 0.0031, 0.0042), 0.0011, 0.0011), k=0.0025)  # arcos
    for s in (-1, 1):   # cuencas, y en ellas los ojos de cristal (abombados: brillan con la vela)
        G.cut(Ellipsoid((s * 0.0030, 0.0009, 0.0062), (0.0021, 0.0014, 0.0017)), k=0.0012)
        G.add(Sphere((s * 0.0030, 0.0007, 0.0033), 0.0017), k=0.0005)
    G.add(Cone((0, 0.0012, 0.0049), (0, -0.0037, 0.0070), 0.00075, 0.00098), k=0.0010)      # nariz
    for s in (-1, 1):
        G.add(Sphere((s * 0.00095, -0.0038, 0.0057), 0.00065), k=0.0006)
    G.add(Ellipsoid((0, -0.0060, 0.0050), (0.0019, 0.00055, 0.0008)), k=0.0004)             # labios
    G.add(Ellipsoid((0, -0.0071, 0.0047), (0.0015, 0.0006, 0.0008)), k=0.0004)
    G.cut(Cone((-0.0016, -0.0065, 0.0056), (0.0016, -0.0065, 0.0056), 0.00022, 0.00022), k=0.0002)
    G.add(Ellipsoid((0, -0.0090, 0.0030), (0.0020, 0.0016, 0.0020)), k=0.002)              # mentón
    G.add(Cone((0, -0.0085, -0.0030), (0, -0.0190, -0.0040), 0.0042, 0.0048), k=0.003)     # cuello


def fist_sdf(G):
    """Puño que agarra el cetro (local: u dedos, v eje del cetro, w palma)."""
    G.add(Ellipsoid((0, 0, 0), (0.0032, 0.0026, 0.0013)))
    G.add(Ellipsoid((-0.0030, 0, 0), (0.0022, 0.0020, 0.0016)), k=0.0015)
    for v in (0.0018, 0.0006, -0.0006, -0.0018):
        G.add(chain([(0.0026, v, 0.0003), (0.0040, v * 1.05, 0.0014), (0.0036, v * 1.05, 0.0028),
                     (0.0024, v, 0.0030)], (0.00062, 0.00058, 0.00055, 0.0005)), k=0.0004)
    G.add(chain([(0.0006, 0.0024, 0.0005), (0.0018, 0.0030, 0.0018), (0.0026, 0.0020, 0.0028)],
                (0.0007, 0.00062, 0.00055)), k=0.0005)


def open_hand_sdf(G):
    """Mano abierta, palma arriba (sostiene al Niño)."""
    G.add(Ellipsoid((0, 0, 0), (0.0032, 0.0028, 0.0012)))
    G.add(Ellipsoid((-0.0030, 0, 0), (0.0022, 0.0020, 0.0015)), k=0.0015)
    for v in (0.0019, 0.0006, -0.0007, -0.0019):
        G.add(chain([(0.0026, v, 0.0), (0.0042, v * 1.05, 0.0004), (0.0053, v * 1.08, 0.0011)],
                    (0.0006, 0.00055, 0.0005)), k=0.0004)
    G.add(chain([(0.0004, 0.0025, 0.0), (0.0018, 0.0035, 0.0004), (0.0030, 0.0038, 0.0008)],
                (0.00068, 0.0006, 0.00052)), k=0.0005)


CHILD_X, CHILD_Z = 0.0195, 0.0262
CHILD_HEAD = Frame(rz(D(6)), (CHILD_X, 0.1458, CHILD_Z + 0.0012))


def child_head_sdf(G):
    G.add(Ellipsoid((0, 0.0012, -0.0006), (0.0056, 0.0060, 0.0058)))
    G.add(Ellipsoid((0, -0.0018, 0.0012), (0.0046, 0.0042, 0.0045)), k=0.002)
    for s in (-1, 1):
        G.add(Sphere((s * 0.0024, -0.0021, 0.0029), 0.0020), k=0.0015)                      # carrillos
    G.add(Sphere((0, -0.0011, 0.0054), 0.0007), k=0.0006)
    G.add(Ellipsoid((0, -0.0036, 0.0044), (0.0010, 0.0005, 0.0006)), k=0.0004)
    G.add(Cone((0, -0.0040, -0.0010), (0, -0.0078, -0.0012), 0.0026, 0.0028), k=0.0015)
    rng = np.random.default_rng(5)                                                           # rizos
    for _ in range(26):
        th, ph = rng.uniform(-2.7, 2.7), rng.uniform(0.25, 1.35)
        if abs(th) < 0.9 and ph < 0.75:
            continue
        n = np.array([math.sin(th) * math.cos(ph), math.sin(ph), math.cos(th) * math.cos(ph)])
        G.add(Sphere(np.array([0, 0.0012, -0.0006]) + n * np.array([0.0052, 0.0056, 0.0054]), 0.0012), k=0.0008)


def child_hands_sdf(G, rh, lh):
    G.add(Sphere(rh, 0.00125))
    G.add(Cone(rh + vec(-0.0003, 0.0008, 0.0002), rh + vec(-0.0004, 0.0030, 0.0004), 0.00042, 0.00038), k=0.0004)
    G.add(Cone(rh + vec(0.0005, 0.0008, 0.0002), rh + vec(0.0006, 0.0028, 0.0004), 0.0004, 0.00036), k=0.0004)
    G.add(Cone(rh + vec(0.0008, 0.0, 0.0006), rh + vec(0.0014, 0.0010, 0.0010), 0.00042, 0.00036), k=0.0004)
    G.add(Ellipsoid(lh, (0.0015, 0.0011, 0.0013)))


def sdf_part(build, lo, hi, h, tris, name):
    import blutil as bu
    G = Grid(lo, hi, h, far=0.004)
    build(G)
    V, Q = G.mesh()
    ob = bu.make_mesh(name + '_hi', V, Q)
    low = bu.decimate(ob, tris, name=name)
    LV, LF = bu.mesh_arrays(low)
    bu.remove(ob)
    bu.remove(low)
    return LV, LF, G


def place(V, frame):
    return frame.t + (frame.R @ np.asarray(V).T).T * frame.s


def rostrillo(Gf):
    """Gola de encaje plisada alrededor de la cara (coordenadas locales de FACE)."""
    n = 72
    phi = np.linspace(0, 2 * np.pi, n + 1)
    c, s = np.cos(phi), np.sin(phi)
    xi, yi = 0.0066 * c, -0.0004 + 0.0090 * s
    zs = np.linspace(0.0095, -0.012, 216)
    P = np.stack([np.repeat(xi, len(zs)), np.repeat(yi, len(zs)), np.tile(zs, len(xi))], 1)
    inside = Gf.sample(P).reshape(len(xi), len(zs)) < 0
    zi = zs[np.argmax(inside, axis=1)] - 0.0002          # borde interior apoyado en la cara
    sc = 1 + 0.035 * np.abs(np.sin(18 * phi))             # festón
    xo, yo, zo = 0.0124 * c * sc, -0.0004 + 0.0152 * s * sc, np.full_like(phi, -0.0034)
    pleat = np.sin(36 * phi)
    V, UV = [], []
    for i in range(n + 1):
        for k, t in enumerate((0.0, 0.5, 1.0)):
            V.append((xi[i] + (xo[i] - xi[i]) * t, yi[i] + (yo[i] - yi[i]) * t,
                      zi[i] + (zo[i] - zi[i]) * t + (0.00045 * t + 0.0001) * pleat[i]))
            UV.append((phi[i] / (2 * np.pi) * 10, t))
    V = np.array(V)
    return V, mk.orient(V, mk.grid_faces(n + 1, 3), np.array([0, 0, -0.03])), np.array(UV)


def cuff(center, axis, r0, r1, length):
    """Puño de encaje: tronco de cono con borde rizado."""
    ax = nrm(axis)
    a = nrm(np.cross(ax, [0, 1, 0]) if abs(ax[1]) < 0.9 else np.cross(ax, [1, 0, 0]))
    b = np.cross(ax, a)
    n = 12
    V, UV = [], []
    for i in range(n + 1):
        t = 2 * np.pi * i / n
        for k, (rr, off) in enumerate(((r0, -length / 2), (r1 * (1 + 0.12 * math.sin(6 * t)), length / 2))):
            V.append(center + off * ax + rr * (math.cos(t) * a + math.sin(t) * b))
            UV.append((i / n * 2, k))
    V = np.array(V)
    return V, mk.orient(V, mk.grid_faces(n + 1, 2), center), np.array(UV)


# ---------------------------------------------------------------------------
# Orfebrería: corona imperial, ráfaga, cetro, corona y orbe del Niño
# ---------------------------------------------------------------------------
CROWN_Z = -0.0010
RAY_C = np.array([0.0, 0.1705, -0.0200])
STAR_R = 0.0042


def crown(cy0, r_band, h_band, h_arch, n_seg, n_arch, fleur=True, cz=CROWN_Z, cx=0.0, scale=1.0):
    """Corona imperial: aro moldurado, florones, imperiales (arcos), orbe y cruz."""
    out = []
    r, hb = r_band, h_band
    prof = [(r, cy0), (r * 1.06, cy0 + 0.09 * hb), (r * 1.04, cy0 + 0.33 * hb), (r * 1.07, cy0 + 0.80 * hb),
            (r * 1.13, cy0 + 0.92 * hb), (r * 1.02, cy0 + hb), (r * 0.95, cy0 + 0.10 * hb)]
    out.append(mk.lathe(prof + [prof[0]], n_seg, center=(cx, 0, cz), uv_rect=(0, 0, 6.0 * scale, 1.0)))
    rim_r, rim_y = r * 1.10, cy0 + hb
    if fleur:
        tall = [(-0.0016, 0), (-0.0019, 0.0018), (-0.0009, 0.0028), (-0.0006, 0.0045), (0, 0.0060),
                (0.0006, 0.0045), (0.0009, 0.0028), (0.0019, 0.0018), (0.0016, 0)]
        small = [(-0.0010, 0), (-0.0004, 0.0016), (0, 0.0030), (0.0004, 0.0016), (0.0010, 0)]
        for k in range(2 * n_arch):
            a = 2 * np.pi * k / (2 * n_arch)
            o = np.array([cx + rim_r * math.sin(a), rim_y - 0.0004, cz + rim_r * math.cos(a)])
            ex = np.array([math.cos(a), 0, -math.sin(a)])
            ey = nrm(np.array([0, 1, 0]) + 0.15 * np.array([math.sin(a), 0, math.cos(a)]))
            pts = np.array(tall if k % 2 == 0 else small) * scale
            out.append(mk.plate(pts, o, ex, ey, 0.0005 * scale))
    for k in range(n_arch):
        a = 2 * np.pi * k / n_arch
        t = np.linspace(0, 1, 7)
        rr = rim_r * 0.97 * np.cos(t * np.pi / 2) ** 0.9
        yy = rim_y + h_arch * np.sin(t * np.pi / 2)
        path = np.stack([cx + rr * math.sin(a), yy, cz + rr * math.cos(a)], 1)
        out.append(mk.tube(path, 0.00062 * scale, sides=4, cap=False))
    top = rim_y + h_arch
    out.append(mk.sphere((cx, top + 0.0019 * scale, cz), 0.0021 * scale, 10, 6))
    out.append(mk.box((cx, top + 0.0062 * scale, cz), np.array([0.00035, 0.0024, 0.00035]) * scale))
    out.append(mk.box((cx, top + 0.0068 * scale, cz), np.array([0.0013, 0.00035, 0.00035]) * scale))
    return out


def rays():
    """Ráfaga: aro plano, rayos rectos con estrellas y rayos flamígeros, alternados."""
    out = []
    # aro (corona circular plana, delante y detrás)
    n = 40
    t = np.linspace(0, 2 * np.pi, n + 1)
    V, F, UV = [], [], []
    for z, front in ((0.0003, True), (-0.0003, False)):
        base = len(V)
        for i, a in enumerate(t):
            for k, rr in enumerate((0.0185, 0.0212)):
                V.append(RAY_C + np.array([rr * math.sin(a), rr * math.cos(a), z]))
                UV.append((i / n * 3.0, k * 0.15))
        for i in range(n):
            q = (base + 2 * i, base + 2 * i + 1, base + 2 * i + 3, base + 2 * i + 2)
            F.append(q if front else q[::-1])
    V = np.array(V)
    F = [f if np.dot(np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]]), [0, 0, 1 if k < n else -1]) > 0 else f[::-1]
         for k, f in enumerate(F)]
    out.append((V, F, np.array(UV)))
    r0 = 0.0200
    L_long = H_TOTAL - RAY_C[1] - 0.0022 - 1.55 * STAR_R    # la punta de la estrella toca H_TOTAL
    angles = np.radians(np.linspace(-105, 105, 25))
    for i, ph in enumerate(angles):
        d = np.array([math.sin(ph), math.cos(ph), 0.0])
        ey = np.array([-math.cos(ph), math.sin(ph), 0.0])       # d × ey = +Z
        if i % 2 == 0:
            L = L_long if i % 4 == 0 else L_long - 0.007
            outline = [(r0, -0.0016), (L, -0.0007), (L + 0.0024, 0.0), (L, 0.0007), (r0, 0.0016)]
            out.append(mk.plate(outline, RAY_C, d, ey, 0.0008, uv_rect=(0, 0, 3.0, 0.3)))   # (sin estirar la plata)
            if i % 4 == 0:
                star = []
                for k in range(16):
                    rr = STAR_R if k % 2 == 0 else STAR_R * 0.42
                    a = ph + 2 * np.pi * k / 16
                    star.append((rr * math.cos(a), rr * math.sin(a)))
                c = RAY_C + d * (L + 0.0022 + STAR_R * 0.55) + np.array([0, 0, 0.0004])
                out.append(mk.plate(star, c, np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), 0.0006, sides=False))
        else:
            k = np.linspace(0, 1, 9)
            Lw = L_long - 0.014
            rr = r0 + (Lw - r0) * k
            lat = 0.0016 * np.sin(2 * np.pi * 1.25 * k) * k
            C = RAY_C[None, :] + rr[:, None] * d[None, :] + lat[:, None] * ey[None, :]
            out.append(mk.ribbon(C, 0.0016 * (1 - k) ** 0.8 + 0.00008, (0, 0, 1), 0.0007, uv_rect=(0, 0, 2.5, 0.3)))
    return out


SCEPTER_A = np.array([-0.0094, 0.1080, 0.0272])
SCEPTER_B = np.array([-0.0186, 0.1600, 0.0258])


def scepter():
    out = []
    d = nrm(SCEPTER_B - SCEPTER_A)
    path = SCEPTER_A[None, :] + np.linspace(0, 1, 6)[:, None] * (SCEPTER_B - SCEPTER_A)[None, :]
    out.append(mk.tube(path, 0.00055, sides=5))
    for f in (0.42, 0.97):
        out.append(mk.sphere(SCEPTER_A + f * (SCEPTER_B - SCEPTER_A), 0.0010, 8, 4))
    # remate de azucena: pétalo central y dos laterales
    top = SCEPTER_B + d * 0.0008
    ex = nrm(np.cross(d, [0, 0, 1]))
    petal = [(-0.0006, 0), (-0.0008, 0.0016), (0, 0.0042), (0.0008, 0.0016), (0.0006, 0)]
    out.append(mk.plate(petal, top, ex, d, 0.0005))
    for sgn in (-1, 1):
        ey2 = nrm(d * 0.75 + ex * sgn * 0.66)
        ex2 = nrm(np.cross(ey2, [0, 0, 1])) * -1
        side = [(-0.0005, 0), (-0.0006, 0.0012), (0, 0.0028), (0.0006, 0.0012), (0.0005, 0)]
        out.append(mk.plate(side, top - d * 0.0003, ex2, ey2, 0.0005))
    return out


# ---------------------------------------------------------------------------
# Montaje
# ---------------------------------------------------------------------------
def build():
    import blutil as bu
    acc = bu.MeshAcc()
    T0 = time.time()
    (mV, mF, mUV), ys, C = mantle()
    acc.add(mV, mF, mUV, MANTLE)
    acc.add(*saya(), mat=MANTLE)
    # cara
    fV, fF, Gf = sdf_part(face_sdf, (-0.0095, -0.0250, -0.0125), (0.0095, 0.0120, 0.0090), 0.00012, 700, 'face')
    fUV = np.stack([0.25 + fV[:, 0] / 0.024 * 0.5, 0.5 + (fV[:, 1] + 0.014) / 0.024 * 0.5], 1)
    acc.add(place(fV, FACE), fF, fUV, SKIN)
    rV, rF, rUV = rostrillo(Gf)
    acc.add(place(rV, FACE), rF, rUV, LACE)
    acc.add(*bib(), mat=LACE)
    # manos de la Virgen: puño con el cetro y mano abierta bajo el Niño
    d_rod = nrm(SCEPTER_B - SCEPTER_A)
    u = nrm(np.array([0.30, 0.0, 1.0]) - np.dot([0.30, 0.0, 1.0], d_rod) * d_rod)
    Rf = basis(u, d_rod, np.cross(u, d_rod))
    grip = SCEPTER_A + 0.18 * (SCEPTER_B - SCEPTER_A)
    Ff = Frame(Rf, grip - Rf @ np.array([0.0032, 0.0, 0.0016]))
    hV, hF, _ = sdf_part(fist_sdf, (-0.0060, -0.0040, -0.0025), (0.0050, 0.0040, 0.0040), 0.0001, 160, 'fist')
    hUV = np.stack([0.05 + (hV[:, 0] + 0.006) / 0.011 * 0.4, 0.05 + (hV[:, 1] + 0.004) / 0.008 * 0.4], 1)
    acc.add(place(hV, Ff), hF, hUV, SKIN)
    acc.add(*cuff(Ff.p((-0.0042, 0, 0.0002)), Rf[:, 0], 0.0021, 0.0030, 0.0022), mat=LACE)
    Fo = Frame(basis([-1.0, 0.0, 0.3], [0.3, 0.0, 1.0], [0.0, 1.0, 0.0]), (0.0150, 0.1003, 0.0288))
    oV, oF, _ = sdf_part(open_hand_sdf, (-0.0060, -0.0045, -0.0025), (0.0065, 0.0050, 0.0030), 0.0001, 150, 'hand')
    oUV = np.stack([0.05 + (oV[:, 0] + 0.006) / 0.0125 * 0.4, 0.05 + (oV[:, 1] + 0.0045) / 0.0095 * 0.4], 1)
    acc.add(place(oV, Fo), oF, oUV, SKIN)
    acc.add(*cuff(Fo.p((-0.0042, 0, 0.0)), Fo.R[:, 0], 0.0021, 0.0030, 0.0022), mat=LACE)
    # Niño: túnica, mangas, cabeza, manos, corona y orbe
    prof = [(0.0001, 0.1025), (0.0084, 0.1025), (0.0090, 0.1040), (0.0086, 0.1100), (0.0076, 0.1180),
            (0.0066, 0.1260), (0.0061, 0.1320), (0.0052, 0.1360), (0.0034, 0.1385), (0.0001, 0.1395)]
    acc.add(*mk.lathe(prof, 16, 1.0, 0.85, (CHILD_X, 0, CHILD_Z), uv_rect=(0.5, 0.0, 1.0, vt.V0_M * 0.97)), mat=MANTLE)
    rh = np.array([CHILD_X - 0.0070, 0.1345, CHILD_Z + 0.0105])
    lh = np.array([CHILD_X + 0.0074, 0.1262, CHILD_Z + 0.0098])
    for path in ([[CHILD_X - 0.0050, 0.1335, CHILD_Z + 0.0010], [CHILD_X - 0.0068, 0.1300, CHILD_Z + 0.0055], rh + [0, -0.0012, -0.0012]],
                 [[CHILD_X + 0.0050, 0.1335, CHILD_Z + 0.0010], [CHILD_X + 0.0070, 0.1290, CHILD_Z + 0.0050], lh + [0, 0.0, -0.0012]]):
        acc.add(*mk.tube(np.array(path, float), [0.0021, 0.0019, 0.0016], sides=6, uv_rect=(0.55, 0.12, 0.95, 0.28)), mat=MANTLE)
    cV, cF, _ = sdf_part(child_head_sdf, (-0.0075, -0.0115, -0.0075), (0.0075, 0.0085, 0.0075), 0.0001, 320, 'child_head')
    cUV = np.stack([0.75 + cV[:, 0] / 0.015 * 0.5, 0.5 + (cV[:, 1] + 0.0075) / 0.015 * 0.5], 1)
    acc.add(place(cV, CHILD_HEAD), cF, cUV, SKIN)
    lo = np.minimum(rh, lh) - 0.004
    hi = np.maximum(rh, lh) + np.array([0.004, 0.006, 0.004])
    kV, kF, _ = sdf_part(lambda G: child_hands_sdf(G, rh, lh), lo, hi, 0.0001, 110, 'child_hands')
    acc.add(kV, kF, np.full((len(kV), 2), 0.25), SKIN)
    globe = lh + np.array([0.0, 0.0030, 0.0004])
    for piece in [mk.sphere(globe, 0.0023, 10, 6), mk.box(globe + [0, 0.0034, 0], [0.00025, 0.0012, 0.00025]),
                  mk.box(globe + [0, 0.0038, 0], [0.0008, 0.00025, 0.00025])]:
        acc.add(*piece, mat=SILVER)
    ch = CHILD_HEAD.t
    for piece in crown(ch[1] + 0.0042, 0.0050, 0.0026, 0.0040, 14, 2, fleur=False, cz=ch[2], cx=ch[0], scale=0.45):
        acc.add(*piece, mat=SILVER)
    # Virgen: corona, ráfaga y cetro
    for piece in crown(0.1818, 0.0148, 0.0066, 0.0118, 28, 6):
        acc.add(*piece, mat=SILVER)
    for piece in rays() + scepter():
        acc.add(*piece, mat=SILVER)
    print('  geometría %.1fs, %d tris' % (time.time() - T0, acc.tris()))
    return acc, ys, C


def textures(ys, C, tmp):
    import blutil as bu
    base, orm, hgt = vt.mantle_atlas(1024, ys, C, Y_TOP)
    m = (bu.save_jpeg(bu.srgb(base), os.path.join(tmp, 'virgin_mantle_base.jpg'), 90),
         bu.save_jpeg(orm, os.path.join(tmp, 'virgin_mantle_orm.jpg'), 92, data=True),
         bu.save_jpeg(bu.height_to_normal(hgt, 3.0, wrap=False), os.path.join(tmp, 'virgin_mantle_normal.jpg'), 92, data=True))
    col, sorm = vt.skin_textures(512)
    s = (bu.save_jpeg(bu.srgb(col), os.path.join(tmp, 'virgin_skin_base.jpg'), 92),
         bu.save_jpeg(sorm, os.path.join(tmp, 'virgin_skin_orm.jpg'), 92, data=True))
    lbase, lh = vt.lace_textures(512)
    lc = (bu.save_jpeg(bu.srgb(lbase), os.path.join(tmp, 'virgin_lace_base.jpg'), 90),
          bu.save_jpeg(bu.height_to_normal(lh, 2.0, wrap=True), os.path.join(tmp, 'virgin_lace_normal.jpg'), 92, data=True))
    sbase, sorm, sh = vt.silver_textures(256)
    ag = (bu.save_jpeg(bu.srgb(sbase), os.path.join(tmp, 'virgin_silver_base.jpg'), 90),
          bu.save_jpeg(sorm, os.path.join(tmp, 'virgin_silver_orm.jpg'), 92, data=True),
          bu.save_jpeg(bu.height_to_normal(sh, 1.1, wrap=True), os.path.join(tmp, 'virgin_silver_normal.jpg'), 92, data=True))
    return m, s, lc, ag


def main():
    import blutil as bu
    o = args()
    T0 = time.time()
    bu.reset()
    acc, ys, C = build()
    V, F, UV, M = acc.arrays()
    V[:, 2] -= float(pcz(0.0))                 # el bajo del manto queda centrado en el origen
    V *= H_FINAL / H_TOTAL                     # a su tamaño: 22 cm con la ráfaga
    lo, hi = V.min(0), V.max(0)
    print('  caja glTF', lo.round(4), hi.round(4))
    tmp = tempfile.mkdtemp(prefix='virgin_tex_')
    (mb, mo, mn), (sb, so), (lb, ln), (ab, ao, an) = textures(ys, C, tmp)
    mats = [bu.pbr_material('virgin_mantle', base_img=mb, orm_img=mo, normal_img=mn, double_sided=True),
            bu.pbr_material('virgin_skin', base_img=sb, orm_img=so),
            bu.pbr_material('virgin_silver', base_img=ab, orm_img=ao, normal_img=an),
            bu.pbr_material('virgin_lace', base_img=lb, normal_img=ln, roughness=0.85, double_sided=True)]
    ob = bu.make_mesh('virgin', V, F, UV, M, mats)
    print('  objeto: %d tris (%.1fs)' % (bu.tri_count(ob), time.time() - T0))
    bu.export_glb([ob], o['out'], tangents=True)
    shutil.rmtree(tmp, ignore_errors=True)      # las imágenes ya van empaquetadas
    print('  exportado', o['out'])
    bu.validate(o['out'])


if __name__ == '__main__':
    main()
