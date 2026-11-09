# Inodoro de tanque alto (años 50-70): taza de loza con asiento y tapa de madera cerrados,
# cisterna de fundición pintada en crema sobre dos ménsulas, tubo de bajada y cadena -> bath_toilet.glb
# Ejes glTF: pared en z = 0, la taza mira a +Z, origen en el suelo en el centro de la trasera.
# Nodos: bath_toilet (raíz) -> toilet_bowl, toilet_seat / toilet_lid (pivote en el eje de las
# bisagras: girar en X local, unos -95° para abrir), toilet_cistern (cisterna, ménsulas, tubos,
# bisagras), toilet_lever (pivote de la palanca, girar en Z local), toilet_chain (origen en la punta
# de la palanca; cadena + tirador).
import math
import os

import numpy as np

import bt_paint as BP
import bt_parts as BT
import bt_util as U

ZB = 0.345                       # eje vertical de la taza (z)
NB = 44                          # columnas de la taza
NS = 36                          # columnas del asiento y la tapa
RIM_Y = 0.390                    # canto superior de la taza
WATER_Y = 0.215
HINGE = (0.420, 0.152)           # eje de bisagras (y, z), paralelo a X
SEAT_Y = (0.392, 0.4148)
LID_Y = (0.418, 0.4385)
CIST = dict(hx=0.21, hz=0.10, zc=0.113, y0=1.830, y1=2.032, rc=0.02)   # el vuelo de la tapa no entra en la pared
LID_C = dict(over=0.012, y0=2.030, y1=2.054)
PIPE_Z, PIPE_R = 0.042, 0.016
HORN_Y = 0.352
LEVER_PIVOT = np.array([0.150, 2.066, 0.110])
LEVER_TIP = np.array([0.312, 2.046, 0.110])
CHAIN_TOP = LEVER_TIP + np.array([0.0, -0.005, 0.0])
HANDLE_BOTTOM_Y = 1.250

# plantas: (ax, zc, az_delante, az_detrás, n_delante, n_detrás)
RIM_OUT = (0.178, 0.330, 0.228, 0.200, 2.2, 3.2)
OPENING = (0.126, 0.352, 0.164, 0.120, 2.2, 2.4)
INNER = {  # y: planta interior
    WATER_Y: (0.062, 0.335, 0.080, 0.068, 2.0, 2.0),
    0.245: (0.085, 0.338, 0.110, 0.085, 2.1, 2.1),
    0.300: (0.108, 0.345, 0.140, 0.100, 2.2, 2.2),
    0.350: (0.120, 0.350, 0.158, 0.112, 2.3, 2.3),
    0.374: (0.118, 0.352, 0.156, 0.111, 2.3, 2.3),
}
OUTER = [  # (y, planta) por debajo del canto
    (0.352, None),               # bajo el canto: contorno del canto metido 1 cm
    (0.285, (0.160, 0.335, 0.205, 0.178, 2.2, 2.6)),
    (0.200, (0.130, 0.325, 0.170, 0.165, 2.2, 2.5)),
    (0.120, (0.106, 0.310, 0.140, 0.150, 2.2, 2.4)),
    (0.050, (0.116, 0.305, 0.150, 0.163, 2.2, 2.4)),
    (0.016, (0.132, 0.300, 0.166, 0.180, 2.3, 2.5)),
    (0.000, (0.134, 0.300, 0.168, 0.182, 2.3, 2.5)),
]
SEAT_IN = (0.112, 0.356, 0.152, 0.100, 2.1, 2.3)
SEAT_OUT = (0.172, 0.332, 0.222, 0.165, 2.2, 3.0)
LID_OUT = (0.174, 0.332, 0.224, 0.167, 2.2, 3.0)

# etiquetas
TP_WATER, TP_IN, TP_UNDERRIM, TP_RIM, TP_OUT, TP_HORN = range(1, 7)
TW_SEAT, TW_LID, TW_LUG, TW_HANDLE = range(11, 15)
TI_BODY, TI_LID, TI_BRACKET, TI_PIPE, TI_NUT, TI_CLIP, TI_RUBBER, TI_HINGE, TI_LEAD, TI_LEVER, TI_PIVOT = range(21, 32)


def egg_rho(psi, shape, axis_z=ZB):
    """Radio polar desde el eje (0, axis_z) hasta la curva |x/ax|^n + |(z-zc)/az|^n = 1
    (az, n distintos delante y detrás de zc)."""
    ax, zc, azf, azb, nf, nb = shape
    psi = np.asarray(psi, np.float64)
    c, s = np.cos(psi), np.sin(psi)
    lo = np.zeros_like(psi)
    hi = np.full_like(psi, 1.0)
    for _ in range(48):
        t = 0.5 * (lo + hi)
        x = t * c
        z = axis_z + t * s
        front = z > zc
        az = np.where(front, azf, azb)
        n = np.where(front, nf, nb)
        f = np.abs(x / ax) ** n + np.abs((z - zc) / az) ** n
        inside = f < 1
        lo = np.where(inside, t, lo)
        hi = np.where(inside, hi, t)
    return 0.5 * (lo + hi)


def column_angles(n, shapes, weights):
    q = n // 4
    out = []
    for k in range(4):
        a0 = -np.pi / 2 + k * np.pi / 2
        t = np.linspace(a0, a0 + np.pi / 2, 1501)
        s = np.zeros_like(t)
        for sh, w in zip(shapes, weights):
            r = egg_rho(t, sh)
            si = U.arclen(np.stack([r * np.cos(t), r * np.sin(t)], 1))
            s += w * si / si[-1]
        out += list(np.interp(np.arange(q) / q, s / sum(weights), t))
    return np.array(out)


def polar_pts(psis, rho, y, axis_z=ZB):
    return np.stack([rho * np.cos(psis), np.full_like(psis, y) if np.ndim(y) == 0 else y, axis_z + rho * np.sin(psis)], -1)


# ------------------------------------------------------------------ taza


ROWS_BOWL = ['I0', 'I1', 'I2', 'I3', 'I4', 'I5', 'R0', 'R1', 'R2', 'R3', 'Ra', 'Rb', 'O0',
             'O1', 'O2', 'O3', 'O4', 'O5', 'O6', 'O7']


def build_bowl():
    psis = column_angles(NB, [RIM_OUT, OPENING], [0.5, 0.5])
    r_rim = egg_rho(psis, RIM_OUT)
    r_open = egg_rho(psis, OPENING)
    rows = []
    rows.append(polar_pts(psis, np.full(NB, 0.0004), WATER_Y))
    for y, sh in INNER.items():
        rows.append(polar_pts(psis, egg_rho(psis, sh), y))
    rows.append(polar_pts(psis, r_open - 0.0035, 0.384))
    rows.append(polar_pts(psis, r_open, RIM_Y))
    rows.append(polar_pts(psis, 0.5 * (r_open + r_rim - 0.010), RIM_Y + 0.0006))
    rc = r_rim - 0.010
    for a in np.radians([90, 60, 30, 0]):
        rows.append(polar_pts(psis, rc + 0.010 * math.cos(a), RIM_Y - 0.010 + 0.010 * math.sin(a)))
    for y, sh in OUTER:
        r = (r_rim - 0.010) if sh is None else egg_rho(psis, sh)
        rows.append(polar_pts(psis, r, y))
    P = np.stack(rows)                                    # (20, NB, 3)
    R = len(P)
    seg = np.linalg.norm(np.diff(P, axis=0), axis=2)
    s = np.vstack([np.zeros((1, NB)), np.cumsum(seg, axis=0)])
    # disco UV (interior + canto) y tira exterior, como en el lavabo
    cu, cv = 0.40, 0.60
    ruv = np.zeros((R, NB))
    marks = [(0, 1, 0.003, 0.070), (1, 5, 0.070, 0.270), (5, 7, 0.270, 0.300), (7, 9, 0.300, 0.360), (9, 12, 0.360, 0.390)]
    for r0, r1, a, b in marks:
        f = (s[r0:r1 + 1] - s[r0]) / np.maximum(s[r1] - s[r0], 1e-9)
        ruv[r0:r1 + 1] = a + (b - a) * f
    ang = np.r_[psis, psis[0] + 2 * np.pi]
    ruvc = np.concatenate([ruv, ruv[:, :1]], 1)
    UVd = np.stack([cu + ruvc * np.cos(ang)[None, :], cv + ruvc * np.sin(ang)[None, :]], -1)
    UVs = np.zeros((R, NB + 1, 2))
    r0 = 12
    fr = (s[r0:] - s[r0]).mean(1) / (s[-1] - s[r0]).mean()
    UVs[r0:, :, 0] = (0.797 + 0.196 * fr)[:, None]
    UVs[:, :, 1] = (0.005 + 0.99 * np.arange(NB + 1) / NB)[None, :]
    tags = {0: TP_WATER, 1: TP_IN, 2: TP_IN, 3: TP_IN, 4: TP_IN, 5: TP_UNDERRIM, 6: TP_RIM, 7: TP_RIM, 8: TP_RIM,
            9: TP_RIM, 10: TP_RIM, 11: TP_RIM}
    EX = np.stack([np.repeat(np.arange(R, dtype=float)[:, None], NB, 1), s, np.repeat(psis[None, :], R, 0)], -1)
    mb = U.MeshB(n_extra=3)
    mb.grid(P, lambda r: UVd if r < 12 else UVs, closed=True, tag=lambda r, c: tags.get(r, TP_OUT), EX=EX)
    # tubuladura de entrada (atrás, hacia el tubo de bajada): su final queda dentro del manguito
    zz = np.array([0.165, 0.125, 0.096, 0.092])
    rr = np.array([0.021, 0.021, 0.021, 0.0004])
    ph = 2 * np.pi * np.arange(10) / 10
    Ph = np.stack([np.stack([rr[i] * np.cos(ph), HORN_Y + rr[i] * np.sin(ph), np.full(10, zz[i])], 1) for i in range(4)])
    Ph[3, :, 1] = HORN_Y + (Ph[3, :, 1] - HORN_Y)
    UVh = U.rect_uv(4, 10, (0.02, 0.02, 0.20, 0.10), closed=True)
    start = len(mb.faces)
    mb.grid(Ph, UVh, closed=True, tag=TP_HORN, EX=np.zeros((4, 10, 3)))
    # el perfil va hacia -Z: comprobar que las normales salen del eje del tubo
    V = mb.positions()
    f = mb.faces[start]
    p = V[f]
    nrm = np.cross(p[1] - p[0], p[2] - p[0])
    if np.dot(nrm, p.mean(0) - np.array([0, HORN_Y, p.mean(0)[2]])) < 0:
        mb.flip_from(start)
    return mb, {'psis': psis, 'P': P}


# ------------------------------------------------------------------ asiento y tapa (madera)


def seat_part():
    psis = column_angles(NS, [SEAT_OUT, SEAT_IN], [0.6, 0.4])
    ri, ro = egg_rho(psis, SEAT_IN), egg_rho(psis, SEAT_OUT)
    y0, y1 = SEAT_Y
    w = ro - ri
    prof = [(ri + 0.002, y0), (ri, y0 + 0.008), (ri + 0.004, y0 + 0.018), (ri + 0.014, y1 - 0.0003),
            (ro - 0.012, y1), (ro - 0.003, y1 - 0.0045), (ro, y0 + 0.009), (ro - 0.003, y0), (ri + 0.002, y0)]
    P = np.stack([polar_pts(psis, r, y) for r, y in prof])
    # tiras: canto interior + cara superior (planar) + canto exterior + cara inferior
    segs = [(0, 3, 'strip'), (3, 4, 'planar'), (4, 7, 'strip'), (7, 8, 'planar')]
    return BT.GridIslands('seat', P, segs, tag=TW_SEAT, flip=False,
                          planar_axes=(np.array([1.0, 0, 0]), np.array([0, 0, -1.0])))


def lid_part():
    psis = column_angles(NS, [LID_OUT], [1.0])
    ro = egg_rho(psis, LID_OUT, axis_z=ZB)
    y0, y1 = LID_Y
    prof = [(0.0004, y1), (0.5 * ro, y1 - 0.0003), (ro - 0.010, y1 - 0.0007), (ro - 0.003, y1 - 0.0033),
            (ro, y1 - 0.0085), (ro - 0.0008, y0 + 0.0025), (ro - 0.006, y0), (0.0004, y0)]
    P = np.stack([polar_pts(psis, r if np.ndim(r) else np.full(NS, r), y) for r, y in prof])
    segs = [(0, 2, 'planar'), (2, 6, 'strip'), (6, 7, 'planar')]
    return BT.GridIslands('lid', P, segs, tag=TW_LID, flip=False,
                          planar_axes=(np.array([1.0, 0, 0]), np.array([0, 0, -1.0])))


def lug_parts():
    """Orejetas de madera del asiento (por dentro) y de la tapa (por fuera) alrededor del pasador."""
    hy, hz = HINGE
    parts = []
    out = [(hz - 0.012, hy - 0.022), (hz + 0.026, hy - 0.022), (hz + 0.026, hy + 0.006), (hz + 0.008, hy + 0.012),
           (hz - 0.010, hy + 0.008), (hz - 0.014, hy - 0.004)]
    for x0, x1, owner in ((0.070, 0.088, 'seat'), (0.106, 0.124, 'lid')):
        for sgn in (-1, 1):
            xm = sgn * 0.5 * (x0 + x1)
            fr = ((xm, 0, 0), (0, 0, 1.0), (0, 1.0, 0), (-1.0, 0, 0))
            p = BT.Plate('lug', out, [], x1 - x0, 0.0015, fr, tag=TW_LUG, seg=1)
            p.owner = owner
            parts.append(p)
    return parts


def handle_part():
    prof = [(0.0004, 1.3045), (0.0042, 1.3040), (0.0055, 1.2985), (0.0095, 1.2905), (0.0135, 1.2775),
            (0.0162, 1.2635), (0.0152, 1.2548), (0.0095, 1.2508), (0.0004, HANDLE_BOTTOM_Y)]
    P = U.lathe_pts([(r, y) for r, y in prof], 10, center=(CHAIN_TOP[0], 0.0, CHAIN_TOP[2]))
    return BT.GridIslands('handle', P, [(0, 8, 'strip')], tag=TW_HANDLE, flip=False)


# ------------------------------------------------------------------ hierro: cisterna, ménsulas, tubos


def _loft_rr(hx, hz, rc, zc, rows, n_corner=3, n_side=(4, 2)):
    """Loft de rectángulos redondeados: rows = [(y, inset)] -> (R, C, 3)."""
    base = BT.rounded_rect(hx, hz, rc, n_corner, n_side)
    out = []
    for y, inset in rows:
        if inset == 'c':
            pts = base * 0.02
        else:
            m, mit = BT._loop_normals(base)
            pts = base - (inset * mit)[:, None] * m
        out.append(np.stack([pts[:, 0], np.full(len(pts), y), zc + pts[:, 1]], 1))
    return np.stack(out)


def cistern_parts():
    c = CIST
    parts = []
    # cuerpo con zócalo moldurado abajo
    rows = [(c['y0'], 'c'), (c['y0'], 0.012), (c['y0'] + 0.0015, 0.004), (c['y0'] + 0.005, 0.0005),
            (c['y0'] + 0.010, -0.004), (c['y0'] + 0.026, -0.004), (c['y0'] + 0.031, 0.0), (c['y1'], 0.0)]
    P = _loft_rr(c['hx'], c['hz'], c['rc'], c['zc'], rows)
    parts.append(BT.GridIslands('cistern', P, [(0, 3, 'planar'), (3, 7, 'strip')], tag=TI_BODY, flip=True,
                                planar_axes=(np.array([1.0, 0, 0]), np.array([0, 0, 1.0]))))
    # tapa con vuelo
    o = LID_C['over']
    rows = [(LID_C['y0'], 0.016), (LID_C['y0'], -o), (LID_C['y0'] + 0.014, -o), (LID_C['y0'] + 0.0205, -o + 0.002),
            (LID_C['y1'] - 0.0015, -o + 0.006), (LID_C['y1'], 'c')]
    P = _loft_rr(c['hx'], c['hz'], c['rc'], c['zc'], rows)
    parts.append(BT.GridIslands('cist_lid', P, [(0, 1, 'planar'), (1, 4, 'strip'), (4, 5, 'planar')], tag=TI_LID,
                                flip=True, planar_axes=(np.array([1.0, 0, 0]), np.array([0, 0, -1.0]))))
    # ménsulas de fundición: alma de cuarto de elipse (convexa) con dos taladros decorativos
    t = np.linspace(0, np.pi / 2, 11)[1:-1]
    arc = [(0.180 * math.sin(a), c['y0'] - 0.190 * math.cos(a)) for a in t]
    outline = [(0.0, c['y0'] - 0.190)] + arc + [(0.180, c['y0']), (0.0, c['y0'])]
    holes = [[(0.064 + 0.024 * math.cos(a), 1.762 + 0.024 * math.sin(a)) for a in np.linspace(0, 2 * np.pi, 11)[:-1]],
             [(0.124 + 0.010 * math.cos(a), 1.806 + 0.010 * math.sin(a)) for a in np.linspace(0, 2 * np.pi, 8)[:-1]]]
    for xb in (-0.150, 0.150):
        fr = ((xb, 0, 0.0), (0, 0, 1.0), (0, 1.0, 0), (-1.0, 0, 0))
        parts.append(BT.Plate('bracket', outline, holes, 0.012, 0.0018, fr, tag=TI_BRACKET, seg=1))
    # tubo de bajada con codo hacia la tubuladura de la taza
    path = [(0, c['y0'] + 0.004, PIPE_Z), (0, 1.80, PIPE_Z), (0, 1.20, PIPE_Z), (0, 0.80, PIPE_Z), (0, 0.392, PIPE_Z)]
    for a in np.linspace(0, np.pi / 2, 6)[1:]:
        path.append((0, 0.392 - 0.040 * math.sin(a), PIPE_Z + 0.040 * (1 - math.cos(a))))
    path.append((0, HORN_Y, PIPE_Z + 0.040 + 0.012))
    path = np.array(path)
    Pp = U.tube_pts(path, PIPE_R, 8, up=(1.0, 0.0, 0.0))
    parts.append(BT.GridIslands('pipe', Pp, [(0, len(path) - 1, 'strip_t')], tag=TI_PIPE))
    # tuerca de la salida de la cisterna
    Pn = U.lathe_pts([(0.0235, 1.812), (0.0245, 1.818), (0.0245, 1.828), (0.0200, c['y0'] + 0.001)], 8,
                     center=(0.0, 0.0, PIPE_Z), theta0=np.pi / 8)
    parts.append(BT.GridIslands('nut', Pn, [(0, 3, 'strip')], tag=TI_NUT, flip=True))
    # abrazaderas a la pared
    for yc in (1.20, 0.75):
        Pc = U.lathe_pts([(0.0185, yc - 0.007), (0.0190, yc - 0.004), (0.0190, yc + 0.004), (0.0185, yc + 0.007)], 8,
                         center=(0.0, 0.0, PIPE_Z), theta0=np.pi / 8)
        parts.append(BT.GridIslands('clip', Pc, [(0, 3, 'strip')], tag=TI_CLIP, flip=True))
        tab = np.array([[0.0, yc, 0.0], [0.0, yc, PIPE_Z - 0.017]])
        Pt = U.tube_pts(tab, 0.0062, 4, up=(0.0, 1.0, 0.0), phase=np.pi / 4)
        Pt[:, :, 1] = yc + (Pt[:, :, 1] - yc) * 0.45
        parts.append(BT.GridIslands('tab', Pt, [(0, 1, 'strip_t')], tag=TI_CLIP))
    # manguito de goma entre el tubo y la tubuladura
    prof = [(0.100, 0.0255), (0.093, 0.0290), (0.080, 0.0285), (0.066, 0.0245), (0.056, 0.0200), (0.050, 0.0178)]
    ph = 2 * np.pi * np.arange(10) / 10
    Pr = np.stack([np.stack([r * np.cos(ph), HORN_Y + r * np.sin(ph), np.full(10, z)], 1) for z, r in prof])
    parts.append(BT.GridIslands('rubber', Pr, [(0, len(prof) - 1, 'strip')], tag=TI_RUBBER, flip=True))
    # bisagras: postes cromados sobre el canto y pasadores
    hy, hz = HINGE
    post = [(hz - 0.012, RIM_Y - 0.002), (hz + 0.012, RIM_Y - 0.002), (hz + 0.012, hy)]
    post += [(hz + 0.012 * math.cos(a), hy + 0.012 * math.sin(a)) for a in np.linspace(0.3, np.pi - 0.3, 4)]
    post += [(hz - 0.012, hy)]
    for sgn in (-1, 1):
        fr = ((sgn * 0.097, 0, 0), (0, 0, 1.0), (0, 1.0, 0), (-1.0, 0, 0))
        parts.append(BT.Plate('post', post, [], 0.014, 0.0015, fr, tag=TI_HINGE, seg=1))
        pin = np.array([[sgn * 0.066, hy, hz], [sgn * 0.128, hy, hz]])
        parts.append(BT.GridIslands('pin', U.tube_pts(pin, 0.0042, 6, up=(0.0, 1.0, 0.0)), [(0, 1, 'strip_t')], tag=TI_HINGE))
    # tubo de plomo de llegada (de la pared al costado izquierdo) y rebosadero (al muro)
    sup = np.array([(-0.275, 2.000, 0.0), (-0.275, 2.000, 0.060), (-0.268, 2.000, 0.085), (-0.250, 2.000, 0.097),
                    (-0.214, 2.000, 0.100)])
    parts.append(BT.GridIslands('supply', U.tube_pts(U.resample(U.catmull(sup, 40), 8), 0.0075, 6, up=(0.0, 1.0, 0.0)),
                                [(0, 7, 'strip_t')], tag=TI_LEAD))
    ovf = np.array([(0.165, c['y0'] + 0.003, 0.090), (0.165, 1.790, 0.090), (0.165, 1.772, 0.070), (0.165, 1.766, 0.040),
                    (0.165, 1.765, 0.0)])
    parts.append(BT.GridIslands('overflow', U.tube_pts(U.resample(U.catmull(ovf, 40), 8), 0.0085, 6, up=(1.0, 0.0, 0.0)),
                                [(0, 7, 'strip_t')], tag=TI_PIPE))
    # soporte del pivote de la palanca sobre la tapa
    piv = [(-0.012, LID_C['y1'] - 0.002), (0.012, LID_C['y1'] - 0.002), (0.010, 2.072), (0.0, 2.077), (-0.010, 2.072)]
    for dz in (-0.009, 0.009):
        fr = ((LEVER_PIVOT[0], 0, LEVER_PIVOT[2] + dz), (1.0, 0, 0), (0, 1.0, 0), (0, 0, 1.0))
        parts.append(BT.Plate('pivot', piv, [], 0.005, 0.001, fr, tag=TI_PIVOT, seg=1))
    return parts


def lever_part():
    a, b = LEVER_PIVOT, LEVER_TIP
    d = (b - a) / np.linalg.norm(b - a)
    path = np.array([a - 0.012 * d, a + (b - a) * 0.25, a + (b - a) * 0.6, b, b + 0.004 * d])
    rad = np.array([0.0065, 0.0058, 0.0050, 0.0046, 0.0004])
    P = U.tube_pts(path, rad, 6, up=(0.0, 0.0, 1.0))
    P[:, :, 2] = a[2] + (P[:, :, 2] - a[2]) * 0.55          # barra aplanada
    return BT.GridIslands('lever', P, [(0, 4, 'strip_t')], tag=TI_LEVER)


# ------------------------------------------------------------------ cadena (planos cruzados con alfa)


LINK_PITCH = 0.0124


def chain_mesh():
    """Dos planos cruzados de 1 cm de ancho desde la punta de la palanca hasta el tirador."""
    mb = U.MeshB(n_extra=3)
    top = CHAIN_TOP
    bot_y = 1.3040
    L = top[1] - bot_y
    reps = L / (2 * LINK_PITCH)
    w = 0.0052
    for k, (du, voff) in enumerate([((1.0, 0, 0), 0.0), ((0, 0, 1.0), 0.5)]):
        du = np.array(du)
        V = np.array([top - du * w, top + du * w, top + du * w - np.array([0, L, 0]), top - du * w - np.array([0, L, 0])])
        ids = mb.verts(V)
        uv = [(0.0, voff), (1.0, voff), (1.0, voff + reps), (0.0, voff + reps)]
        mb.face(ids, uv, 0, 40 + k, np.zeros((4, 3)))
    return mb


def chain_texture(path, links=2, w=64, h=256):
    """Textura RGBA de la cadena: eslabón de frente (arriba) y de canto (abajo) en cada repetición."""
    H, W = h, w
    yy, xx = np.mgrid[0:H, 0:W]
    u = (xx + 0.5) / W * 0.0104 - 0.0052           # metros a lo ancho del plano
    v = (yy + 0.5) / H * (2 * LINK_PITCH)         # metros a lo largo (una repetición = 2 eslabones)
    alpha = np.zeros((H, W))
    shade = np.zeros((H, W))
    L_out, W_out, wire = 0.0160, 0.0090, 0.0019
    for vc, face_on in ((0.25 * 2 * LINK_PITCH, True), (0.75 * 2 * LINK_PITCH, False)):
        for rep in (-1, 0, 1):
            dv = v - (vc + rep * 2 * LINK_PITCH)
            if face_on:
                # estadio: rectángulo con extremos semicirculares
                a = W_out / 2
                hl = L_out / 2 - a
                q = np.where(np.abs(dv) < hl, np.abs(u), np.hypot(u, np.abs(dv) - hl))
                ring = (q < a) & (q > a - wire)
                prof = np.clip(1 - np.abs(q - (a - wire / 2)) / (wire / 2), 0, 1)
            else:
                ring = (np.abs(u) < wire / 2) & (np.abs(dv) < L_out / 2)
                prof = np.clip(1 - np.abs(u) / (wire / 2), 0, 1) * (np.abs(dv) < L_out / 2)
            alpha = np.maximum(alpha, ring.astype(float))
            shade = np.maximum(shade, prof * ring)
    rng = np.random.default_rng(3)
    nz = U.blur(rng.random((H, W)), 2, 2)
    base = np.array([0.30, 0.21, 0.14])
    rust = np.array([0.46, 0.24, 0.10])
    col = base[None, None, :] * (0.55 + 0.6 * shade[..., None])
    col = col * (1 - 0.5 * nz[..., None]) + rust[None, None, :] * 0.5 * nz[..., None]
    rgba = np.concatenate([np.clip(col, 0, 1), alpha[..., None]], -1)
    return U.save_image(rgba, path)


# ------------------------------------------------------------------ montaje


def build(args, out_dir, tex_dir, log, ao_or_ones):
    import bt_toilet_tex as TT
    m_por = U.placeholder_material('toilet_porcelain', (0.86, 0.83, 0.75), 0.2)
    m_wood = U.placeholder_material('toilet_wood', (0.25, 0.12, 0.06), 0.35)
    m_iron = U.placeholder_material('toilet_iron', (0.78, 0.72, 0.56), 0.5)
    m_chain = U.placeholder_material('toilet_chain', (0.3, 0.22, 0.15), 0.6, 0.6)
    root = U.make_empty('bath_toilet')
    # taza
    mb, binfo = build_bowl()
    bowl = U.make_object('toilet_bowl', mb, [m_por], parent=root, sharp_deg=70)
    # madera: asiento, tapa, orejetas y tirador en un atlas
    seat, lid, lugs, handle = seat_part(), lid_part(), lug_parts(), handle_part()
    wparts = [seat, lid, handle] + lugs
    wrects, wd = BT.pack_parts(wparts, 512, pad_px=4)
    mb_seat, mb_lid = U.MeshB(3), U.MeshB(3)
    seat.emit(mb_seat, wrects[0])
    lid.emit(mb_lid, wrects[1])
    for p, r in zip(lugs, wrects[3:]):
        p.emit(mb_seat if p.owner == 'seat' else mb_lid, r)
    hinge = (0.0, HINGE[0], HINGE[1])
    o_seat = U.make_object('toilet_seat', mb_seat, [m_wood], origin=hinge, parent=root, sharp_deg=70)
    o_lid = U.make_object('toilet_lid', mb_lid, [m_wood], origin=hinge, parent=root, sharp_deg=70)
    # hierro
    iparts = cistern_parts()
    lev = lever_part()
    irects, idn = BT.pack_parts(iparts + [lev], 1024, pad_px=4)
    mb_c = U.MeshB(3)
    for p, r in zip(iparts, irects[:-1]):
        p.emit(mb_c, r)
    mb_l = U.MeshB(3)
    lev.emit(mb_l, irects[-1])
    o_cist = U.make_object('toilet_cistern', mb_c, [m_iron], parent=root, sharp_deg=55)
    o_lever = U.make_object('toilet_lever', mb_l, [m_iron], origin=tuple(LEVER_PIVOT), parent=root, sharp_deg=70)
    # cadena: planos cruzados (material con alfa) + tirador de madera en el mismo nodo
    mb_ch = chain_mesh()
    n_chain_faces = len(mb_ch.faces)
    hb = U.MeshB(3)
    handle.emit(hb, wrects[2])
    base = mb_ch.n
    mb_ch.V.append(hb.positions())
    mb_ch.n += hb.n
    for f, uv, tg, ex in zip(hb.faces, hb.uvs, hb.tags, hb.ex):
        mb_ch.face([i + base for i in f], uv, 1, tg, ex)
    o_chain = U.make_object('toilet_chain', mb_ch, [m_chain, m_wood], origin=tuple(CHAIN_TOP), parent=root, sharp_deg=None)
    objs = [root, bowl, o_seat, o_lid, o_cist, o_lever, o_chain]
    log('inodoro: taza %d, asiento %d, tapa %d, hierro %d, palanca %d, cadena+tirador %d tris' % tuple(
        U.tri_count(o) for o in objs[1:]))
    # --- texturas
    # loza: AO sin asiento ni tapa (la taza se ve igual con la tapa abierta)
    o_seat.hide_render = o_lid.hide_render = True
    cvp = BP.Canvas(U.rasterize(U.surface_tris([bowl]), 1024))
    aop = ao_or_ones(cvp, [bowl], 512, 0.07, args)
    o_seat.hide_render = o_lid.hide_render = False
    TT.paint_porcelain(cvp, binfo, aop)
    U.finish_material(m_por, *BP.save_maps(cvp, tex_dir, 'toilet_porcelain'))
    log('inodoro: loza pintada')
    wobjs = [o_seat, o_lid, o_chain]
    cvw = BP.Canvas(U.rasterize(_tris_mat(wobjs, 'toilet_wood'), 512))
    aow = ao_or_ones(cvw, [o_seat, o_lid], 256, 0.03, args) if not args.no_ao else np.ones(cvw.n())
    TT.paint_wood(cvw, aow)
    U.finish_material(m_wood, *BP.save_maps(cvw, tex_dir, 'toilet_wood', orm_half=False))
    log('inodoro: madera pintada')
    iobjs = [o_cist, o_lever]
    cvi = BP.Canvas(U.rasterize(U.surface_tris(iobjs), 1024))
    aoi = ao_or_ones(cvi, iobjs, 512, 0.05, args)
    TT.paint_iron(cvi, aoi)
    U.finish_material(m_iron, *BP.save_maps(cvi, tex_dir, 'toilet_iron'))
    log('inodoro: hierro pintado')
    chain_img = chain_texture(os.path.join(tex_dir, 'toilet_chain_col.png'))
    U.finish_material(m_chain, chain_img, None, None, double_sided=True, alpha_clip=True, rough=0.62, metal=0.55)
    out = os.path.join(out_dir, 'bath_toilet.glb')
    U.export_glb(objs, out)
    log('exportado %s (%.0f KB)' % (out, os.path.getsize(out) / 1024))
    return objs, toilet_meta(out)


def _tris_mat(objs, matname):
    """Triángulos de los objetos que usan el material 'matname' (para atlas compartidos)."""
    t = U.surface_tris(objs)
    keep = np.ones(len(t['uv']), bool)
    # filtra por material: reconstruye el índice de material de cada triángulo
    mats = []
    for ob in objs:
        me = ob.data
        me.calc_loop_triangles()
        mi = np.empty(len(me.loop_triangles), np.int64)
        me.loop_triangles.foreach_get('material_index', mi)
        names = [m.name for m in me.materials]
        mats.append(np.array([names[i] == matname for i in mi]))
    keep = np.concatenate(mats)
    out = {k: (v[keep] if v is not None else None) for k, v in t.items()}
    return out


def toilet_meta(path):
    summ, g = U.glb_summary(path)
    lid = np.concatenate([m['pos'] for m in g['meshes'] if m['node'] == 'toilet_lid'])
    top = lid[:, 1].max()
    flat = lid[lid[:, 1] > top - 0.0012]
    handle = [m for m in g['meshes'] if m['node'] == 'toilet_chain' and m['material'] == 'toilet_wood']
    hp = handle[0]['pos'] if handle else np.zeros((1, 3))
    meta = dict(summ)
    meta.update({
        'file': 'bath_toilet.glb', 'frame': 'origen en el suelo en el centro de la trasera; pared en z=0; la taza mira a +Z',
        'lid_top_y': round(float(top), 4),
        'lid_top_flat_region': {'x': [round(float(flat[:, 0].min()), 3), round(float(flat[:, 0].max()), 3)],
                                'z': [round(float(flat[:, 2].min()), 3), round(float(flat[:, 2].max()), 3)],
                                'note': 'tapa casi plana (bombeo < 1 mm); centro aprox. x 0, z 0.36'},
        'seat_lid_hinge_axis': {'y': HINGE[0], 'z': HINGE[1], 'axis': 'X',
                                'nodes': ['toilet_seat', 'toilet_lid'],
                                'open': 'rotation.x ~ -95° (tapa y asiento suben hacia la pared)'},
        'bowl_rim_y': RIM_Y, 'water_y': WATER_Y,
        'cistern': {'box_min': r4([-CIST['hx'] - LID_C['over'], CIST['y0'], CIST['zc'] - CIST['hz'] - LID_C['over']]),
                    'box_max': r4([CIST['hx'] + LID_C['over'], LID_C['y1'], CIST['zc'] + CIST['hz'] + LID_C['over']]),
                    'note': 'incluye el vuelo de la tapa; el cuerpo mide 0.42 x 0.20 x 0.20'},
        'lever': {'node': 'toilet_lever', 'pivot': r4(LEVER_PIVOT), 'tip': r4(LEVER_TIP),
                  'pull': 'rotation.z negativa (unos -12°) baja la punta'},
        'chain': {'node': 'toilet_chain', 'top': r4(CHAIN_TOP), 'handle_top_y': 1.3045,
                  'handle_bottom_y': HANDLE_BOTTOM_Y,
                  'handle_center': [round(float(CHAIN_TOP[0]), 4), round(float(hp[:, 1].mean()), 4), round(float(CHAIN_TOP[2]), 4)],
                  'handle_radius': 0.0162},
        'flush_pipe': {'x': 0.0, 'z': PIPE_Z, 'radius': PIPE_R, 'y_range': [HORN_Y, CIST['y0']]},
    })
    return meta


def r4(v):
    return [round(float(a), 4) for a in np.asarray(v).ravel()]
