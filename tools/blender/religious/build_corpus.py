# Cristo crucificado (corpus) de plata vieja para el crucifijo del dormitorio.
# Escultura por campos de distancia -> malla alta -> diezmado -> UV -> horneado de
# normales y oclusión (alta -> baja) -> material "corpus_silver" -> corpus.glb
#
# Uso (headless):
#   blender --background --factory-startup --python build_corpus.py -- [--res 0.0005] [--out ruta.glb]
#
# Ejes de modelado = glTF: X derecha del espectador (izquierda de la figura), Y arriba,
# Z hacia el espectador. La espalda apoya en z = 0. Origen final: centro entre las manos.
import math
import os
import shutil
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import numpy as np  # noqa: E402

from sdf import (Grid, Ellipsoid, Sphere, Cone, Box, Squash, Disp, Fn, Frame,  # noqa: E402
                 chain, bezier, vec, nrm, rx, ry, rz, basis, smin, smax, smoothstep)

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'blender', 'corpus.glb')
HEIGHT = 0.27        # alto total (m)
TRI_BUDGET = 6000    # presupuesto de triángulos
TEX = 1024           # color y normales; ORM a la mitad
D = math.radians
Z3 = vec(0, 0, 1)


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'res': 0.0005, 'out': OUT}
    for i, k in enumerate(a):
        if k == '--res':
            o['res'] = float(a[i + 1])
        if k == '--out':
            o['out'] = a[i + 1]
    return o


# ---------------------------------------------------------------------------
# Pose (articulaciones en metros, cadera a y = 0)
# ---------------------------------------------------------------------------
SHIFT = 0.003                          # cadera hacia la izquierda de la figura
HIP = {-1: vec(-0.0215 + SHIFT, 0.0, 0.0150), 1: vec(0.0215 + SHIFT, 0.0, 0.0150)}
KNEE = {-1: vec(-0.0105, -0.0590, 0.0335), 1: vec(0.0135, -0.0595, 0.0310)}
ANKLE = {-1: vec(-0.0030, -0.1210, 0.0190), 1: vec(0.0042, -0.1185, 0.0095)}
FOOT_DIR = {-1: nrm((0.08, -1.0, -0.03)), 1: nrm((-0.02, -1.0, -0.08))}
ATLAS = vec(-0.0045, 0.0925, 0.0198)
HEAD_S = 0.90                                    # cabeza algo menor que el canon (estilizada)
R_HEAD = rz(D(26)) @ ry(D(-16)) @ rx(D(16))     # cae hacia el hombro derecho
HEAD = Frame(R_HEAD, ATLAS + HEAD_S * (R_HEAD @ vec(0, 0.0095, 0.0025)), HEAD_S)
STRETCH = 0.005                                  # alarga el talle (deformación final)


def arm_joints(side):
    r1, r2 = (D(26), D(28)) if side < 0 else (D(24), D(26))
    S = vec(side * 0.0262, 0.0810, 0.0105)
    d1 = nrm((side * math.cos(r1), math.sin(r1), -0.10))
    E = S + 0.046 * d1
    d2 = nrm((side * math.cos(r2), math.sin(r2), -0.04))
    W = E + 0.039 * d2
    up1 = side * nrm(np.cross(Z3, d1))
    up2 = side * nrm(np.cross(Z3, d2))
    return S, E, W, d1, d2, up1, up2


# ---------------------------------------------------------------------------
# Tronco
# ---------------------------------------------------------------------------
def ribs_fn(X, Y, Z):
    """Costillas marcadas en los flancos (galones que suben hacia el esternón)."""
    ax = np.abs(X)
    s = Y + 0.50 * ax
    wave = 0.5 + 0.5 * np.cos(2 * np.pi * (s - 0.041) / 0.0050)
    mask = (smoothstep(0.008, 0.014, ax) * (1 - smoothstep(0.018, 0.022, ax))
            * smoothstep(0.031, 0.037, Y) * (1 - smoothstep(0.048, 0.055, Y))
            * smoothstep(0.018, 0.026, Z))
    return -0.00030 * wave * mask


def torso(G):
    rib = Ellipsoid((0, 0.054, 0.0165), (0.0215, 0.0275, 0.0160), rx(D(-8)))
    G.add(Disp(rib, ribs_fn, 0.0006))
    G.add(Ellipsoid((0.0015, 0.016, 0.0150), (0.0168, 0.026, 0.0119)), k=0.009)     # vientre hundido
    G.add(Ellipsoid((0.0018, 0.004, 0.0160), (0.0150, 0.010, 0.0104)), k=0.010)     # bajo vientre
    G.add(Ellipsoid((SHIFT, 0.002, 0.0150), (0.0218, 0.0150, 0.0150)), k=0.009)     # pelvis
    for sd in (-1, 1):
        x = sd * 0.0170 + (SHIFT * 0.5)
        G.add(Ellipsoid((x, 0.022, 0.0135), (0.0060, 0.0130, 0.0095)), k=0.005)    # oblicuos
        G.add(Ellipsoid((sd * 0.0145 + SHIFT, 0.0105, 0.0225), (0.0022, 0.0022, 0.0022)), k=0.003)  # crestas ilíacas
        G.add(Ellipsoid((sd * 0.0110 + SHIFT, -0.006, 0.0095), (0.0110, 0.0135, 0.0095)), k=0.006)  # glúteos
        # pectorales estirados hacia el brazo
        G.add(Ellipsoid((sd * 0.0105, 0.0625, 0.0262), (0.0105, 0.0072, 0.0052), rz(sd * D(18))), k=0.005)
        S, E, W, d1, d2, up1, up2 = arm_joints(sd)
        G.add(Cone((sd * 0.0160, 0.0680, 0.0245), S + 0.012 * d1 + vec(0, -0.002, 0.003), 0.0045, 0.0040), k=0.004)
        G.add(Cone((sd * 0.0170, 0.0400, 0.0090), (sd * 0.0255, 0.0700, 0.0075), 0.0060, 0.0050), k=0.007)  # dorsal
        G.add(Ellipsoid((sd * 0.0255, 0.0665, 0.0085), (0.0070, 0.0105, 0.0068)), k=0.006)                 # axila
        G.add(Cone((sd * 0.0055, 0.0905, 0.0105), (sd * 0.0235, 0.0860, 0.0100), 0.0058, 0.0060), k=0.005)  # trapecio
        G.add(Cone((sd * 0.0030, 0.0812, 0.0255), (sd * 0.0235, 0.0870, 0.0175), 0.0016, 0.0017), k=0.002)  # clavícula
    # surco del esternón y línea alba
    G.cut(Cone((0, 0.0760, 0.0330), (0, 0.0480, 0.0335), 0.0009, 0.0009), k=0.002)
    G.cut(Sphere((0.0015, 0.0205, 0.0272), 0.0009), k=0.0008)                       # ombligo
    # cuello y esternocleidomastoideos
    G.add(Cone((0.0, 0.0790, 0.0150), ATLAS, 0.0082, 0.0072), k=0.005)
    for sd in (-1, 1):
        a = HEAD.p((sd * 0.0068, -0.0050, -0.0030))
        b = vec(sd * 0.0030, 0.0805, 0.0235)
        G.add(Cone(a + 0.25 * (b - a), b, 0.0030, 0.0023), k=0.005)


# ---------------------------------------------------------------------------
# Brazos y manos
# ---------------------------------------------------------------------------
def hand(G, F):
    """Mano abierta clavada, palma hacia +w; u hacia los dedos, v hacia el pulgar."""
    G.add(F.ell((0.0005, 0.0, 0.0012), (0.0040, 0.0045, 0.0025)), k=0.002)          # muñeca
    G.add(F.box((0.0080, -0.0002, 0.0002), (0.0072, 0.0060, 0.0017), rr=0.0013), k=0.0015)
    G.add(F.ell((0.0042, 0.0038, 0.0009), (0.0050, 0.0030, 0.0020), rz(D(25))), k=0.0015)  # tenar
    G.add(F.ell((0.0060, -0.0046, 0.0007), (0.0058, 0.0020, 0.0016)), k=0.0015)    # hipotenar
    fingers = [  # (v, u base, longitudes, abducción, flexiones, radio)
        (0.0042, 0.0152, (0.0050, 0.0030, 0.0024), D(5), (D(10), D(22), D(18)), 0.00118),
        (0.0014, 0.0156, (0.0055, 0.0034, 0.0025), D(1), (D(14), D(26), D(20)), 0.00125),
        (-0.0014, 0.0152, (0.0052, 0.0032, 0.0024), D(-3), (D(24), D(40), D(30)), 0.00118),
        (-0.0040, 0.0142, (0.0040, 0.0024, 0.0020), D(-9), (D(32), D(46), D(32)), 0.00100),
    ]
    for v, u0, Ls, b, curls, r in fingers:
        p = vec(u0 - 0.0012, v, 0.0004)
        pts, a = [p.copy()], 0.0
        for L, c in zip(Ls, curls):
            a += c
            p = p + L * vec(math.cos(b) * math.cos(a), math.sin(b) * math.cos(a), math.sin(a))
            pts.append(p.copy())
        G.add(F.chain(pts, (r, r * 0.95, r * 0.86, r * 0.74)), k=0.0006)
    # pulgar
    p = vec(0.0030, 0.0040, 0.0004)
    pts, a, b = [p.copy()], 0.0, D(52)
    for L, c in zip((0.0050, 0.0040, 0.0030), (D(14), D(22), D(18))):
        a += c
        p = p + L * vec(math.cos(b) * math.cos(a), math.sin(b) * math.cos(a), math.sin(a))
        pts.append(p.copy())
    G.add(F.chain(pts, (0.0017, 0.0015, 0.0013, 0.0011)), k=0.0012)
    # cabeza cuadrada del clavo
    G.add(F.box((0.0088, 0.0003, 0.0024), (0.0013, 0.0013, 0.0005), rr=0.0003), k=0.0004)
    return F.p((0.0088, 0.0003, 0.0))


def arm(G, side):
    S, E, W, d1, d2, up1, up2 = arm_joints(side)
    F1, F2 = basis(d1, up1, Z3), basis(d2, up2, Z3)
    G.add(Cone(S, E, 0.0068, 0.0052), k=0.004)
    G.add(Ellipsoid(S + 0.007 * d1 + 0.0015 * up1 + vec(0, 0, 0.0015), (0.0125, 0.0080, 0.0072), F1), k=0.005)  # deltoides
    G.add(Ellipsoid(S + 0.025 * d1 + 0.0005 * up1 + vec(0, 0, 0.0028), (0.0120, 0.0046, 0.0046), F1), k=0.004)  # bíceps
    G.add(Ellipsoid(S + 0.022 * d1 - 0.0022 * up1 - vec(0, 0, 0.0005), (0.0135, 0.0045, 0.0050), F1), k=0.004)  # tríceps
    G.add(Sphere(E, 0.0050), k=0.003)
    G.add(Squash(Cone(E, W, 0.0058, 0.0040), (E + W) / 2, Z3, 0.85), k=0.003)
    G.add(Ellipsoid(E + 0.010 * d2 + 0.0015 * up2 + vec(0, 0, 0.0008), (0.0125, 0.0058, 0.0050), F2), k=0.004)
    G.add(Ellipsoid(W, (0.0040, 0.0042, 0.0029), F2), k=0.002)
    Fh = Frame(F2, (W[0], W[1], 0.0019), 1.15)
    return hand(G, Fh)


# ---------------------------------------------------------------------------
# Piernas y pies
# ---------------------------------------------------------------------------
def leg(G, side):
    H, K, A = HIP[side], KNEE[side], ANKLE[side]
    t, s = nrm(K - H), nrm(A - K)
    lat = vec(side, 0, 0)
    Ft, Fs = basis(t, (1, 0, 0), Z3), basis(s, (1, 0, 0), Z3)
    G.add(Cone(H, K, 0.0112, 0.0068), k=0.006)
    G.add(Ellipsoid(H + 0.45 * (K - H) + vec(0, 0, 0.0030), (0.0220, 0.0085, 0.0075), Ft), k=0.005)   # cuádriceps
    G.add(Ellipsoid(H + 0.80 * (K - H) - lat * 0.0030 + vec(0, 0, 0.0020), (0.0085, 0.0045, 0.0045), Ft), k=0.004)
    G.add(Ellipsoid(H + 0.42 * (K - H) + lat * 0.0040, (0.0200, 0.0055, 0.0065), Ft), k=0.005)
    G.add(Ellipsoid(H + 0.22 * (K - H) - lat * 0.0050 - vec(0, 0, 0.0005), (0.0160, 0.0060, 0.0065), Ft), k=0.005)
    G.add(Ellipsoid(K, (0.0072, 0.0062, 0.0066)), k=0.003)
    G.add(Ellipsoid(K + vec(0, 0.0010, 0.0055), (0.0034, 0.0040, 0.0022)), k=0.002)                 # rótula
    G.add(Cone(K, A, 0.0064, 0.0040), k=0.003)
    G.add(Ellipsoid(K + 0.30 * (A - K) - vec(0, 0, 0.0040) - lat * 0.0008, (0.0165, 0.0062, 0.0060), Fs), k=0.004)
    G.add(Ellipsoid(K + 0.25 * (A - K) - vec(0, 0, 0.0030) + lat * 0.0025, (0.0130, 0.0045, 0.0050), Fs), k=0.004)
    G.add(Cone(K + vec(0, -0.004, 0.0050), A + vec(0, 0.008, 0.0030), 0.0016, 0.0013), k=0.003)     # tibia
    G.add(Sphere(A + lat * 0.0040 + vec(0, -0.001, 0), 0.0021), k=0.002)                              # maléolos
    G.add(Sphere(A - lat * 0.0038 + vec(0, 0.001, 0), 0.0022), k=0.002)


def foot(G, side, nail):
    u = FOOT_DIR[side]
    v = side * nrm(np.cross(u, Z3))         # hacia el dedo gordo
    F = Frame(basis(u, v, Z3), ANKLE[side])
    G.add(F.ell((0.0020, 0.0, -0.0010), (0.0055, 0.0050, 0.0048)), k=0.003)
    G.add(F.sph((-0.0015, 0.0, -0.0050), 0.0045), k=0.003)                         # talón
    G.add(F.ell((0.0120, 0.0, -0.0010), (0.0140, 0.0055, 0.0040)), k=0.003)
    G.add(F.ell((0.0225, 0.0005, -0.0012), (0.0060, 0.0070, 0.0030)), k=0.003)
    toes = [(0.0050, 0.0082, 0.0023, 0.0020), (0.0022, 0.0068, 0.0016, 0.0014),
            (-0.0003, 0.0061, 0.00155, 0.0013), (-0.0026, 0.0053, 0.0015, 0.0012),
            (-0.0047, 0.0045, 0.0014, 0.0011)]
    for dv, L, r0, r1 in toes:
        p0 = vec(0.0250 - 0.12 * abs(dv), dv, -0.0010)
        p1 = p0 + vec(L * 0.55, dv * 0.08, -0.0004)
        p2 = p1 + vec(L * 0.45, dv * 0.04, -0.0010)
        G.add(F.chain([p0, p1, p2], (r0, r0 * 0.95, r1)), k=0.0006)
    if nail:
        G.add(F.box((0.0135, 0.0005, 0.0036), (0.0016, 0.0016, 0.0006), rr=0.0003), k=0.0004)


# ---------------------------------------------------------------------------
# Paño de pureza (perizonium) con nudo a la derecha de la figura
# ---------------------------------------------------------------------------
KNOT = vec(-0.0215, 0.0040, 0.0255)


def _ell(X, Y, Z, c, r):
    x, y, z = (X - c[0]) / r[0], (Y - c[1]) / r[1], (Z - c[2]) / r[2]
    k0 = np.sqrt(x * x + y * y + z * z)
    k1 = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


def cloth_fn(X, Y, Z):
    HR, HL, KR, KL = HIP[-1], HIP[1], KNEE[-1], KNEE[1]
    d = _ell(X, Y, Z, (SHIFT, -0.004, 0.0160), (0.0252, 0.0200, 0.0190))
    d = smin(d, Cone(HR, HR + 0.45 * (KR - HR), 0.0130, 0.0108).eval(X, Y, Z), 0.006)
    d = smin(d, Cone(HL, HL + 0.55 * (KL - HL), 0.0132, 0.0110).eval(X, Y, Z), 0.006)
    d = smin(d, _ell(X, Y, Z, (0.002, -0.021, 0.0262), (0.0170, 0.0105, 0.0060)), 0.006)
    # pliegues en abanico desde el nudo (crestas redondas, valles vivos)
    dx, dy = X - KNOT[0], Y - KNOT[1]
    ang = np.arctan2(dy, dx)
    r = np.sqrt(dx * dx + dy * dy)
    fold = np.abs(np.sin(ang * 9.0 + 0.9 * np.sin(r * 260.0 + ang * 3.0) + 0.5 * np.sin(Y * 410.0)))
    amp = 0.0011 * smoothstep(0.007, 0.024, r) * smoothstep(0.006, 0.016, Z)
    d = d - amp * (fold - 0.45)
    # banda: borde superior e inferior (dobladillo irregular, más largo a la izquierda)
    top = 0.0095 - 0.05 * (X - SHIFT) - 0.0022 * np.exp(-(X / 0.012) ** 2) + 0.004 * smoothstep(0.012, 0.0, Z)
    bot = (-0.028 - 0.16 * X - 0.004 * np.exp(-((X - 0.003) / 0.009) ** 2)
           + 0.0012 * np.sin(X * 520.0 + 1.0))
    band = np.maximum(Y - top, bot - Y)
    return smax(d, band, 0.0012)


def perizonium(G):
    G.add(Fn(cloth_fn, (-0.045, -0.060, -0.002), (0.045, 0.026, 0.046)), k=0.0008)
    # rollo del borde superior
    xs = np.linspace(-0.024, 0.030, 14)
    pts = []
    for x in xs:
        y = 0.0095 - 0.05 * (x - SHIFT) - 0.0022 * math.exp(-(x / 0.012) ** 2) - 0.0008
        zf = 0.0160 + 0.0190 * math.sqrt(max(0.0, 1 - ((x - SHIFT) / 0.0275) ** 2)) + 0.0004
        pts.append((x, y, zf))
    G.add(chain(pts, [0.0012] * len(pts)), k=0.0010)
    # nudo y caída del paño
    G.add(Ellipsoid(KNOT, (0.0052, 0.0046, 0.0040), rz(D(30))), k=0.0015)
    G.add(Ellipsoid(KNOT + vec(-0.0035, 0.0030, -0.0010), (0.0035, 0.0026, 0.0030), rz(D(-35))), k=0.0012)
    G.add(Ellipsoid(KNOT + vec(0.0030, -0.0025, 0.0006), (0.0030, 0.0024, 0.0028)), k=0.0012)
    flap = [KNOT + vec(-0.001, -0.004, -0.001), vec(-0.0240, -0.016, 0.0235),
            vec(-0.0262, -0.028, 0.0215), vec(-0.0275, -0.039, 0.0195)]
    for i, (a, b) in enumerate(zip(flap[:-1], flap[1:])):
        w = 0.0036 + 0.0011 * i
        mid = (a + b) / 2
        n_out = nrm((-0.75, 0, 0.66))             # normal de la cinta (hacia fuera)
        G.add(Squash(Cone(a, b, w, w + 0.0011), mid, n_out, 0.30), k=0.0012)
        for o in (-0.55, 0.55):                   # dos pliegues longitudinales
            tng = nrm(np.cross(n_out, b - a))
            G.add(Squash(Cone(a + tng * o * w + n_out * 0.0006, b + tng * o * (w + 0.0011) + n_out * 0.0007,
                              0.0009, 0.0012), mid, n_out, 0.7), k=0.0008)


# ---------------------------------------------------------------------------
# Cabeza: rostro, barba, pelo y corona de espinas (coordenadas locales de HEAD)
# ---------------------------------------------------------------------------
def crown_path(t):
    return np.stack([0.0128 * np.sin(t), 0.0072 - 0.0022 * np.cos(t), -0.0012 + 0.0142 * np.cos(t)], -1)


def head(G):
    """Cabeza en coordenadas locales de HEAD (x izquierda de la figura, y arriba, z cara)."""
    H = HEAD
    G.add(H.ell((0, 0.0040, -0.0020), (0.0108, 0.0122, 0.0130)), k=0.004)          # cráneo
    G.add(H.ell((0, -0.0055, 0.0030), (0.0080, 0.0105, 0.0085)), k=0.004)          # cara
    for s in (-1, 1):
        G.add(H.cone((s * 0.0078, -0.0040, -0.0012), (s * 0.0025, -0.0150, 0.0078), 0.0026, 0.0028), k=0.003)
        G.add(H.ell((s * 0.0056, -0.0018, 0.0082), (0.0026, 0.0017, 0.0021)), k=0.002)   # pómulos
    G.add(H.ell((0, -0.0150, 0.0082), (0.0036, 0.0028, 0.0028)), k=0.003)          # mentón
    G.add(H.cone((-0.0055, 0.0025, 0.0108), (0.0055, 0.0025, 0.0108), 0.0015, 0.0015), k=0.0025)  # arco ciliar
    G.add(H.cone((0, 0.0015, 0.0115), (0, -0.0050, 0.0142), 0.0010, 0.0012), k=0.0012)          # nariz
    for s in (-1, 1):
        G.add(H.sph((s * 0.0016, -0.0050, 0.0125), 0.0011), k=0.0008)              # aletas
        # párpados cerrados, el ángulo externo cae (gesto de dolor)
        G.add(H.ell((s * 0.0037, -0.0001, 0.0094), (0.0021, 0.0013, 0.0015), rz(s * D(-14))), k=0.0007)
    # boca entreabierta y labio inferior
    G.add(H.ell((0, -0.0094, 0.0118), (0.0020, 0.0008, 0.0010)), k=0.0006)
    G.cut(H.cone((-0.0016, -0.0087, 0.0126), (0.0016, -0.0087, 0.0126), 0.0004, 0.0004), k=0.0004)
    # bigote y barba bífida
    for s in (-1, 1):
        G.add(H.cone((s * 0.0006, -0.0068, 0.0132), (s * 0.0034, -0.0102, 0.0108), 0.0011, 0.0007), k=0.0008)
        G.add(H.chain([(s * 0.0085, -0.0010, 0.0005), (s * 0.0078, -0.0085, 0.0038),
                       (s * 0.0040, -0.0155, 0.0080), (s * 0.0015, -0.0200, 0.0084)],
                      (0.0024, 0.0023, 0.0019, 0.0010)), k=0.0015)
    # casquete de pelo con raya al medio; deja libre la frente y la cara
    hs = H.s
    hair = Ellipsoid(H.p((0, 0.0045, -0.0025)), hs * vec(0.0115, 0.0128, 0.0134), H.R)
    n_w = H.d(nrm((0, -0.30, 0.95)))
    c_w = H.p((0, 0.0, 0.0))

    def hair_fn(X, Y, Z):
        d = hair.eval(X, Y, Z)
        plane = ((X - c_w[0]) * n_w[0] + (Y - c_w[1]) * n_w[1] + (Z - c_w[2]) * n_w[2]) - 0.0060 * hs
        return smax(d, plane, 0.0015)
    lo, hi = hair.bounds()
    G.add(Fn(hair_fn, lo, hi), k=0.0010)
    G.cut(H.cone((0, 0.0170, 0.0050), (0, 0.0158, -0.0110), 0.0005, 0.0005), k=0.0008)  # raya
    # melena: baja pegada a la cara (local) y luego cae con la gravedad (mundo)
    for s in (-1, 1):
        for j, zo in enumerate((0.0010, -0.0022, -0.0054)):
            p0 = H.p((s * 0.0098, 0.0060 - 0.0008 * j, zo - 0.0010))
            p1 = H.p((s * (0.0100 + 0.0005 * j), -0.0080, zo))
            fall = (0.0075 if s < 0 else 0.0130) + 0.0015 * j
            p2 = p1 + vec(s * 0.0010, -fall, 0.0010 - 0.0006 * j)
            pts = bezier(p0, p1, p2, 8)
            G.add(chain(pts, np.linspace(0.0032, 0.0019, 8) * hs), k=0.0022)
    # corona de espinas: dos ramas trenzadas
    t = np.linspace(0, 2 * np.pi, 97)
    path = crown_path(t)
    radial = np.stack([np.sin(t), np.zeros_like(t), np.cos(t)], -1)
    up = np.array([0.0, 1.0, 0.0])
    for ph in (0.0, np.pi):
        off = 0.0008 * (np.cos(7 * t + ph)[:, None] * radial + np.sin(7 * t + ph)[:, None] * up)
        G.add(H.chain(path + off, [0.00075] * len(t)), k=0.0003)


def thorns(rng):
    """Espinas como pirámides de 3 caras (malla explícita, coordenadas de modelado)."""
    V, F = [], []
    n = 22
    for i in range(n):
        t = 2 * np.pi * (i + rng.uniform(-0.3, 0.3)) / n
        p = crown_path(np.array([t]))[0]
        radial = nrm((math.sin(t), 0, math.cos(t)))
        tang = nrm((math.cos(t), 0, -math.sin(t)))
        d = nrm(radial * 0.8 + vec(0, 1, 0) * rng.uniform(-0.7, 0.9) + tang * rng.uniform(-0.5, 0.5))
        L = rng.uniform(0.0025, 0.0040)
        rb = 0.00044
        a = nrm(np.cross(d, tang if abs(np.dot(d, tang)) < 0.9 else radial))
        b = np.cross(d, a)
        base = [p + rb * (math.cos(k * 2 * np.pi / 3) * a + math.sin(k * 2 * np.pi / 3) * b) for k in range(3)]
        tip = p + d * L
        k0 = len(V)
        V += [HEAD.p(q) for q in base] + [HEAD.p(tip)]
        F += [(k0, k0 + 1, k0 + 3), (k0 + 1, k0 + 2, k0 + 3), (k0 + 2, k0, k0 + 3)]
    return np.array(V), F


# ---------------------------------------------------------------------------
# Construcción completa
# ---------------------------------------------------------------------------
def sculpt(res):
    G = Grid((-0.150, -0.180, -0.004), (0.150, 0.150, 0.062), res, far=0.012)
    t = time.time()
    torso(G)
    palms = [arm(G, -1), arm(G, 1)]
    for sd in (-1, 1):
        leg(G, sd)
        foot(G, sd, nail=(sd == -1))
    perizonium(G)
    head(G)
    G.clip_halfspace(2, 0.0, keep_above=True, k=0.0008)          # espalda plana
    print('  sdf %.1fs  grid %s' % (time.time() - t, tuple(G.n)))
    return G, palms


def compose_textures(nrm_px, ao_px, tmp):
    """Plata vieja: brillo en relieves, pátina oscura y algo más rugosa en huecos."""
    ao = ao_px[..., 0]
    valid = ao_px[..., 3] > 0.5
    fill = float(np.median(ao[valid])) if valid.any() else 0.8
    ao = np.where(valid, ao, fill)
    a = np.clip((ao - 0.42) / 0.50, 0.0, 1.0) ** 1.4
    silver = np.array([0.53, 0.52, 0.495])
    tarnish = np.array([0.050, 0.044, 0.038])
    rng = np.random.default_rng(3)
    mott = rng.normal(0, 1, (ao.shape[0] // 8 + 1, ao.shape[1] // 8 + 1))
    mott = np.kron(mott, np.ones((8, 8)))[:ao.shape[0], :ao.shape[1]]
    base = tarnish + (silver - tarnish) * a[..., None]
    base *= (1.0 + 0.035 * mott)[..., None]
    import blutil as bu
    base_img = bu.save_jpeg(bu.srgb(base), os.path.join(tmp, 'corpus_silver_base.jpg'), 90)
    rough = 0.42 + 0.24 * (1.0 - a) + 0.03 * mott
    metal = 0.90 - 0.14 * (1.0 - a)
    orm = np.stack([np.clip(ao * 1.05, 0, 1), np.clip(rough, 0, 1), np.clip(metal, 0, 1)], 2)
    h, w = orm.shape[:2]
    orm = orm.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3))
    orm_img = bu.save_jpeg(orm, os.path.join(tmp, 'corpus_silver_orm.jpg'), 92, data=True)
    nv = nrm_px[..., :3]
    nvalid = nrm_px[..., 3] > 0.5
    nv = np.where(nvalid[..., None], nv, np.array([0.5, 0.5, 1.0]))
    nrm_img = bu.save_jpeg(nv, os.path.join(tmp, 'corpus_silver_normal.jpg'), 94, data=True)
    return base_img, orm_img, nrm_img


def main():
    import bpy
    import blutil as bu
    o = args()
    T0 = time.time()
    print('== corpus: esculpiendo (res %.2f mm)' % (o['res'] * 1000))
    G, palms = sculpt(o['res'])
    V, Q = G.mesh()
    N = G.normals(V)
    AO = G.ao(V, N)
    tv, tf = thorns(np.random.default_rng(7))
    del G
    print('  malla alta: %d verts, %d quads (%.1fs)' % (len(V), len(Q), time.time() - T0))
    # alarga el talle: todo lo que queda por encima de la cintura sube STRETCH
    def stretch(P):
        P = P.copy()
        P[:, 1] += STRETCH * smoothstep(0.005, 0.055, P[:, 1])
        return P
    V, tv = stretch(V), stretch(tv)
    palms = [stretch(p[None])[0] for p in palms]
    # colocación final: origen entre las palmas, espalda en z = 0, alto exacto
    org = (palms[0] + palms[1]) / 2
    org[2] = 0.0
    allv = np.concatenate([V, tv])
    s = HEIGHT / (allv[:, 1].max() - allv[:, 1].min())
    V = (V - org) * s
    tv = (tv - org) * s
    zmin = min(V[:, 2].min(), tv[:, 2].min())
    V[:, 2] -= zmin
    tv[:, 2] -= zmin
    print('  escala %.4f' % s)

    bu.reset()
    sc = bu.setup_cycles(samples=8)
    # objetos de alta (fuente del horneado), con la AO en un atributo de color
    hi = bu.make_mesh('corpus_hi', V, Q)
    col = np.concatenate([np.repeat(AO[:, None], 3, 1), np.ones((len(AO), 1))], 1)
    ca = hi.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', col.astype(np.float32).ravel())
    th = bu.make_mesh('thorns_hi', tv, tf, smooth=False)
    ca = th.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
    ca.data.foreach_set('color', np.tile([0.55, 0.55, 0.55, 1.0], len(tv)).astype(np.float32))
    em = bpy.data.materials.new('bake_src')
    em.use_nodes = True
    nt = em.node_tree
    for n in list(nt.nodes):
        if n.type != 'OUTPUT_MATERIAL':
            nt.nodes.remove(n)
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'ao'
    es = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(at.outputs['Color'], es.inputs['Color'])
    nt.links.new(es.outputs['Emission'], next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL').inputs['Surface'])
    hi.data.materials.append(em)
    th.data.materials.append(em)

    # baja: diezmado con pesos + espinas
    target = TRI_BUDGET - len(tf) - 150
    # sin pesos: la métrica cuádrica ya reparte más detalle en cara, manos y pies
    low_body = bu.decimate(hi, target, name='corpus_dec')
    LV, LF = bu.mesh_arrays(low_body)
    bu.remove(low_body)
    # el diezmado encoge los extremos: reajusta al alto exacto (alta y baja por igual)
    f = HEIGHT / (max(LV[:, 1].max(), tv[:, 1].max()) - min(LV[:, 1].min(), tv[:, 1].min()))
    LV, tv = LV * f, tv * f
    LV[:, 2] = np.maximum(LV[:, 2], 0.0)
    from mathutils import Matrix
    hi.data.transform(Matrix.Scale(f, 4))
    th.data.transform(Matrix.Scale(f, 4))
    print('  ajuste de alto x%.4f' % f)
    acc = bu.MeshAcc()
    acc.add(LV, LF)
    acc.add(tv, tf)
    AV, AF, _, _ = acc.arrays()
    bake_mat = bu.pbr_material('bake_dst')
    low = bu.make_mesh('corpus', AV, AF, mats=[bake_mat])
    bu.smart_uv(low, margin=0.006, angle=60.0)
    print('  baja: %d tris (%.1fs)' % (bu.tri_count(low), time.time() - T0))

    # horneado alta -> baja
    img_n = bpy.data.images.new('bake_nrm', TEX, TEX, float_buffer=True)
    img_n.colorspace_settings.name = 'Non-Color'
    img_a = bpy.data.images.new('bake_ao', TEX, TEX, float_buffer=True)
    img_a.colorspace_settings.name = 'Non-Color'
    for im in (img_n, img_a):
        im.pixels.foreach_set(np.zeros(TEX * TEX * 4, np.float32))
    bu.bake_to(low, img_n, 'NORMAL', high=[hi, th], extrusion=0.0018, ray=0.005, margin=8)
    bu.bake_to(low, img_a, 'EMIT', high=[hi, th], extrusion=0.0018, ray=0.005, margin=8)
    print('  horneado (%.1fs)' % (time.time() - T0))
    tmp = tempfile.mkdtemp(prefix='corpus_tex_')
    base_img, orm_img, nrm_img = compose_textures(bu.image_to_array(img_n), bu.image_to_array(img_a), tmp)

    mat = bu.pbr_material('corpus_silver', color=(1, 1, 1), metallic=1.0, roughness=1.0,
                          base_img=base_img, orm_img=orm_img, normal_img=nrm_img, use_occlusion=True)
    low.data.materials.clear()
    low.data.materials.append(mat)
    bu.remove(hi)
    bu.remove(th)
    bu.export_glb([low], o['out'], tangents=True)
    shutil.rmtree(tmp, ignore_errors=True)      # las imágenes ya van empaquetadas
    print('  exportado %s (%.1fs)' % (o['out'], time.time() - T0))
    bu.validate(o['out'])


if __name__ == '__main__':
    main()
