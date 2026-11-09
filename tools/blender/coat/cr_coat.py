# Abrigo largo de lana negra colgado por la presilla del cuello (gancho derecho).
# Cuerpo paramétrico por anillos (espalda plana contra la pared, delantero redondeado),
# pliegues de tubo hacia el bajo, solapas + cuello, mangas caídas, botones, bolsillos y presilla.
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from cr_mesh import (Part, grid_faces, smoothstep, normalize, orient, catmull_rom, arclen, resample,
                     arclen_rows, arclen_cols, tube)

X0 = 0.30            # eje del abrigo (gancho derecho)
TILE = 0.10          # metros por repetición de la textura de lana
FAB = 0.0055         # grueso del paño en el canto delantero
NB = 6.0             # exponente de la espalda (casi plana)
Y_BREAK = 1.40       # arranque de las solapas
BUTTONS_Y = (1.375, 1.225, 1.075, 0.925)
S_COLS = 52          # columnas alrededor del cuerpo

# alturas de los anillos (y del costado), de arriba (cuello) al bajo
RINGS = np.array([1.692, 1.684, 1.676, 1.666, 1.655, 1.642, 1.630, 1.618, 1.607, 1.596, 1.583, 1.565,
                  1.540, 1.510, 1.475, 1.440, 1.400, 1.360, 1.310, 1.260, 1.210, 1.160, 1.110, 1.060,
                  1.010, 0.965, 0.925, 0.885, 0.850, 0.820, 0.795, 0.772, 0.752, 0.735, 0.720])

# y | semiancho | z delantero | z espalda | fondo espalda | subida espalda | caída delantera | exponente
# Hombros caídos (cuelga sin percha): línea del cuello (0.072, 1.677) al hombro (0.192, 1.598) con algo de vencimiento.
BODY = np.array([
    [1.692, 0.064, 0.096, 0.048, 0.010, 0.006, 0.075, 2.0],
    [1.684, 0.067, 0.095, 0.045, 0.010, 0.005, 0.064, 2.0],
    [1.677, 0.072, 0.094, 0.043, 0.010, 0.004, 0.055, 2.05],
    [1.6605, 0.096, 0.093, 0.037, 0.011, 0.002, 0.034, 2.2],
    [1.6408, 0.120, 0.094, 0.033, 0.012, 0.001, 0.016, 2.3],
    [1.624, 0.144, 0.096, 0.030, 0.013, 0.000, 0.006, 2.4],
    [1.6101, 0.168, 0.099, 0.028, 0.014, 0.000, 0.002, 2.5],
    [1.598, 0.192, 0.102, 0.026, 0.014, 0.000, 0.000, 2.6],
    [1.585, 0.195, 0.104, 0.024, 0.014, 0.0, 0.0, 2.6],
    [1.560, 0.191, 0.106, 0.020, 0.014, 0.0, 0.0, 2.6],
    [1.520, 0.184, 0.108, 0.014, 0.014, 0.0, 0.0, 2.6],
    [1.460, 0.178, 0.110, 0.008, 0.014, 0.0, 0.0, 2.5],
    [1.400, 0.175, 0.108, 0.006, 0.014, 0.0, 0.0, 2.5],
    [1.300, 0.173, 0.102, 0.006, 0.014, 0.0, 0.0, 2.5],
    [1.150, 0.174, 0.095, 0.006, 0.014, 0.0, 0.0, 2.5],
    [1.000, 0.181, 0.094, 0.006, 0.014, 0.0, 0.0, 2.4],
    [0.900, 0.189, 0.098, 0.006, 0.014, 0.0, 0.0, 2.4],
    [0.800, 0.199, 0.104, 0.006, 0.014, 0.0, 0.0, 2.3],
    [0.720, 0.210, 0.110, 0.006, 0.014, 0.0, 0.0, 2.3],
])

# cantos delanteros (x relativa a X0): delantero de encima (xe, a la vista) y de debajo (xu).
# Por encima de la ruptura son las líneas de doblez de las solapas.
EDGE = np.array([
    [0.000, -0.035, 0.012],
    [1.400, -0.035, 0.012],
    [1.450, -0.013, -0.010],
    [1.500, 0.004, -0.022],
    [1.600, 0.030, -0.035],
    [1.650, 0.040, -0.042],
    [1.700, 0.044, -0.044],
])

# ancho de la solapa según la altura: crece hasta la punta, escotadura y arranque del cuello
W_LAPEL = np.array([[1.400, 0.000], [1.450, 0.025], [1.500, 0.048], [1.550, 0.068], [1.582, 0.080],
                    [1.593, 0.076], [1.603, 0.048], [1.611, 0.029], [1.622, 0.038], [1.636, 0.043],
                    [1.800, 0.043]])
COLLAR_W = 0.043

# pliegues verticales: phi en el bajo, deriva (rad/m), amplitud (m), sigma (rad), y inicio, y pleno
FOLDS = [
    # costado izquierdo (nacen bajo la manga y crecen hacia el bajo)
    (-1.46, 0.10, 0.018, 0.14, 1.45, 0.90),
    (-1.20, 0.05, -0.013, 0.11, 1.40, 0.88),
    (-0.98, -0.06, 0.015, 0.14, 1.30, 0.84),
    (-0.74, 0.03, -0.009, 0.13, 1.15, 0.80),
    (-0.50, -0.04, 0.008, 0.14, 1.05, 0.78),
    # delantero de encima y costado derecho
    (0.24, 0.03, 0.006, 0.13, 1.00, 0.76),
    (0.48, -0.03, -0.008, 0.13, 1.10, 0.78),
    (0.72, 0.05, 0.013, 0.15, 1.20, 0.80),
    (0.99, -0.04, -0.012, 0.13, 1.30, 0.84),
    (1.25, 0.06, 0.017, 0.15, 1.40, 0.88),
    (1.55, -0.05, -0.010, 0.16, 1.45, 0.90),
]
# pliegues diagonales de arrastre (cuelga de un punto): phi/y arriba, phi/y abajo, amplitud, sigma
DRAG = [
    (0.74, 1.620, 1.28, 1.44, 0.0060, 0.09),
    (0.98, 1.615, 1.45, 1.46, -0.0045, 0.08),
    (-0.74, 1.620, -1.28, 1.44, 0.0060, 0.09),
    (-0.98, 1.615, -1.45, 1.46, -0.0045, 0.08),
]

# mangas: eje (dx con signo, y, z) desde la copa (oculta dentro del hombro) hasta el puño
SLEEVE_CTRL = [(0.158, 1.592, 0.060), (0.172, 1.560, 0.062), (0.182, 1.500, 0.064), (0.188, 1.380, 0.067),
               (0.192, 1.240, 0.071), (0.195, 1.100, 0.075), (0.197, 0.980, 0.077)]
SLEEVE_R = np.array([[0.00, 0.046, 0.050], [0.15, 0.044, 0.049], [0.35, 0.041, 0.047], [0.70, 0.037, 0.044]])
SLEEVE_ASYM = {-1.0: (0.010, -0.007), 1.0: (-0.004, 0.0)}   # (dz, dy) en el puño: no cuelga simétrico
L_CAP = 0.055
SLEEVE_SIDES = 14


def _interp(T, y):
    T = T[np.argsort(T[:, 0])]
    return [float(np.interp(y, T[:, 0], T[:, k])) for k in range(1, T.shape[1])]


def ring_params(y):
    return _interp(BODY, y) + _interp(EDGE, y)


def _phi_from_dx(dx, a, nf):
    s = min(abs(dx) / a, 0.999) ** (nf / 2.0)
    return float(np.sign(dx) * np.arcsin(s))


def _section(phi, ys, a, zf, zb, db, dyb, dyf, nf):
    c, s = np.cos(phi), np.sin(phi)
    front = c >= 0
    n = np.where(front, nf, NB)
    x = X0 + a * np.sign(s) * np.abs(s) ** (2.0 / n)
    zs = zb + db
    z = np.where(front, zs + (zf - zs) * np.abs(c) ** (2.0 / nf), zs - db * np.abs(c) ** (2.0 / NB))
    y = ys + dyb * np.maximum(-c, 0) ** 3 - dyf * np.maximum(c, 0)
    return np.stack([x, y, z], -1)


def _hem_wave(phi):
    return 0.004 * np.sin(3.1 * phi + 0.6) + 0.003 * np.sin(5.3 * phi + 2.0)


def _fold_field(phi, y):
    ph = np.angle(np.exp(1j * phi))
    d = np.zeros_like(ph)
    grow = 1.0 + 0.15 * smoothstep(1.0, 0.72, y)
    for p0, dr, amp, sg, y0, y1 in FOLDS:
        t = (ph - (p0 + dr * (y - 0.72))) / sg
        prof = np.exp(-t * t) if amp > 0 else np.exp(-np.abs(t) ** 1.8)   # cresta redonda, valle algo más vivo
        d += amp * prof * smoothstep(y0, y1, y) * grow
    for pt, yt, pb, yb, amp, sg in DRAG:
        k = np.clip((yt - y) / (yt - yb), 0, 1)
        env = smoothstep(yt + 0.01, yt - 0.03, y) * smoothstep(yb - 0.04, yb + 0.03, y)
        t = (ph - (pt + (pb - pt) * k)) / sg
        d += amp * np.exp(-t * t) * env
    d += 0.0025 * np.sin(9.0 * ph + 3.0) * smoothstep(0.92, 0.72, y)
    d *= 1.0 - smoothstep(1.75, 2.15, np.abs(ph))        # la espalda apoya en la pared
    return d


def _grid_normals(P):
    N = normalize(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    i = P.shape[0] // 2
    rad = (P[i] - np.array([X0, 0.0, 0.06])) * np.array([1.0, 0.0, 1.0])
    if np.mean(np.sum(rad * N[i], -1)) < 0:
        N = -N
    return N


# ---------------------------------------------------------------- cuerpo
def body_grid():
    R, S = len(RINGS), S_COLS
    s = np.linspace(0.0, 1.0, S + 1)
    w = s - 0.5 * np.sin(2 * np.pi * s) / (2 * np.pi)   # más columnas delante que en la espalda
    P = np.zeros((R, S + 1, 3))
    PHI = np.zeros((R, S + 1))
    PH0 = np.zeros(R)
    for i, ys in enumerate(RINGS):
        a, zf, zb, db, dyb, dyf, nf, xe, xu = ring_params(ys)
        ph0 = _phi_from_dx(xe, a, nf)
        ph1 = 2 * np.pi + _phi_from_dx(xu, a, nf)
        phi = ph0 + (ph1 - ph0) * w
        Pi = _section(phi, ys, a, zf, zb, db, dyb, dyf, nf)
        Pi[:, 1] += _hem_wave(phi) * smoothstep(0.80, 0.72, ys)
        # cuelga un poco ladeado: el costado izquierdo baja algo más
        Pi[:, 1] += 0.006 * ((Pi[:, 0] - X0) / 0.2) * smoothstep(0.95, 0.72, ys)
        P[i], PHI[i], PH0[i] = Pi, phi, ph0
    N = _grid_normals(P)
    YS = np.repeat(RINGS[:, None], S + 1, axis=1)
    d = _fold_field(PHI, YS)
    # el delantero de debajo se mete bajo el de encima (grueso del paño)
    push = FAB * smoothstep(2 * np.pi + PH0[:, None] - 0.07, 2 * np.pi + PH0[:, None] - 0.005, PHI)
    P = P + N * (d - push)[..., None]
    P[..., 2] = np.maximum(P[..., 2], 0.004)
    board = (P[..., 1] > 1.688) & (P[..., 0] < 0.432)
    P[..., 2] = np.where(board, np.maximum(P[..., 2], 0.0255), P[..., 2])
    return P, _grid_normals(P), PHI


def build_body(P, N):
    R, C = P.shape[:2]
    S = C - 1
    p = Part()
    V = P.reshape(-1, 3)
    F = orient(V, grid_faces(R, C), (R // 2) * S + S // 8, N[R // 2, S // 8])
    U = arclen_rows(P) / TILE
    Vv = arclen_cols(P) / TILE
    p.add(V, np.stack([U, -Vv], -1).reshape(-1, 2), F)
    # canto visible del delantero de encima
    Pst = P[:, 0] - N[:, 0] * FAB
    Vst = np.vstack([Pst, P[:, 0]])
    Fst = [(r, r + 1, R + r + 1, R + r) for r in range(R - 1)]
    Fst = orient(Vst, Fst, R // 2, P[R // 2, 0] - P[R // 2, 1])
    UVst = np.vstack([np.stack([np.full(R, -FAB / TILE), -Vv[:, 0]], -1), np.stack([U[:, 0], -Vv[:, 0]], -1)])
    p.add(Vst, UVst, Fst)
    # vuelta del bajo: canto inferior y entretela interior
    Pb, Nb = P[-1], N[-1]
    Pin = Pb - Nb * 0.005 + np.array([0.0, 0.0015, 0.0])
    Pup = Pin + np.array([0.0, 0.04, 0.0])
    Vh = np.vstack([Pb, Pin, Pup])
    Fh = grid_faces(3, C)
    bot = orient(Vh, Fh[:S], S // 4, np.array([0.0, -1.0, 0.0]))
    inn = orient(Vh, Fh[S:], S // 4, -Nb[S // 4])
    vb = -Vv[-1]
    UVh = np.vstack([np.stack([U[-1], vb], -1), np.stack([U[-1], vb - 0.005 / TILE], -1),
                     np.stack([U[-1], vb - 0.045 / TILE], -1)])
    p.add(Vh, UVh, bot + inn)
    return p, V, F


# ---------------------------------------------------------------- solapas y cuello
def _nearest(bvh, Q, Nref):
    loc = np.zeros_like(Q)
    nrm = np.zeros_like(Q)
    for k, q in enumerate(Q):
        l, n, _, _ = bvh.find_nearest(Vector(q))
        loc[k], nrm[k] = l, n
    flip = np.sum(nrm * Nref, -1) < 0
    nrm[flip] *= -1
    return loc, nrm


def build_flap(P, N, bvh):
    R, C = P.shape[:2]
    S = C - 1
    ib = int(np.argmin(np.abs(RINGS - Y_BREAK)))
    pars = [ring_params(y) for y in RINGS]
    ix = max(i for i in range(R) if pars[i][8] < pars[i][7] - 0.012)   # la solapa izquierda asoma
    right = [(i, 0) for i in range(ib, 0, -1)]
    collar = [(0, j) for j in range(C)]
    left = [(i, S) for i in range(1, ix + 1)]
    path = right + collar + left
    B = np.array([P[i, j] for i, j in path])
    Nb = np.array([N[i, j] for i, j in path])
    D0, W0 = [], []
    for k, (i, j) in enumerate(path):
        if k < len(right):
            D0.append(P[i, 1] - P[i, 0])
            W0.append(np.interp(B[k, 1], W_LAPEL[:, 0], W_LAPEL[:, 1]))
        elif k < len(right) + len(collar):
            D0.append(P[1, j] - P[0, j])
            W0.append(COLLAR_W)
        else:
            D0.append(P[i, S - 1] - P[i, S])
            W0.append(np.interp(B[k, 1], W_LAPEL[:, 0], W_LAPEL[:, 1]))
    D0 = normalize(np.array(D0))
    s = arclen(B)
    L = s[-1]
    # la solapa izquierda nace estrecha (sale de debajo del delantero de encima)
    s_left0 = s[len(right) + len(collar)]
    W0 = np.array(W0) * np.where(s >= s_left0, smoothstep(L, L - 0.04, s), 1.0)
    n = int(L / 0.011) + 1
    sn = np.linspace(0, L, n)
    Bn = resample(B, sn, s)
    Nn = normalize(resample(Nb, sn, s))
    Dn = normalize(resample(D0, sn, s))
    wn = np.interp(sn, s, W0)
    Tp = normalize(np.gradient(Bn, axis=0))
    Dp = normalize(np.cross(Nn, Tp))
    Dp[np.sum(Dp * Dn, -1) < 0] *= -1
    r = 0.0042
    rows = [Bn + Nn * (r * (1 - np.cos(a))) - Dp * (r * np.sin(a)) for a in (0.0, np.pi / 2, np.pi)]
    loc = nrm = None
    for f in (0.5, 1.0):
        loc, nrm = _nearest(bvh, Bn + Dp * (f * wn)[:, None], Nn)
        rows.append(loc + nrm * (2 * r))
    rows.append(loc + nrm * 0.0012)            # canto exterior hasta el paño
    G = np.stack(rows, axis=1)                  # (n, 6, 3)
    V = G.reshape(-1, 3)
    F = grid_faces(n, 6)
    k = n // 3
    F = orient(V, F, k * 5 + 3, Nn[k])
    U = np.repeat(sn[:, None], 6, axis=1) / TILE
    Vv = arclen_rows(G) / TILE
    p = Part()
    p.add(V, np.stack([U, Vv], -1).reshape(-1, 2), F)
    return p


# ---------------------------------------------------------------- botones y bolsillos
def build_buttons(bvh):
    p = Part()
    seg = 10
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    for yb in BUTTONS_Y:
        loc, nrm, _, _ = bvh.ray_cast(Vector((X0, yb, 0.6)), Vector((0.0, 0.0, -1.0)))
        c, n = np.array(loc), np.array(nrm)
        if n[2] < 0:
            n = -n
        t1 = normalize(np.cross(n, [0.0, 1.0, 0.0]))
        t2 = np.cross(n, t1)
        circ = np.cos(th)[:, None] * t1 + np.sin(th)[:, None] * t2
        V = np.vstack([c + n * 0.0050, c + n * 0.0041 + 0.0112 * circ, c + n * 0.0006 + 0.0104 * circ])
        UV = np.vstack([[0.5, 0.5], 0.5 + 0.1 * np.stack([np.cos(th), np.sin(th)], -1),
                        0.5 + 0.12 * np.stack([np.cos(th), np.sin(th)], -1)]) * 0.2
        fan = orient(V, [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)], 0, n)
        side = orient(V, [(1 + i, 1 + seg + i, 1 + seg + (i + 1) % seg, 1 + (i + 1) % seg) for i in range(seg)],
                      0, circ[0] + 0.5 * circ[1])
        p.add(V, UV, fan + side)
    return p


def build_pockets(bvh):
    p = Part()
    for xa, xb in ((X0 + 0.058, X0 + 0.178), (X0 - 0.178, X0 - 0.058)):
        xs = np.linspace(xa, xb, 6)
        ys = np.array([1.012, 0.985, 0.957])
        loc = np.zeros((3, 6, 3))
        nrm = np.zeros((3, 6, 3))
        for i, y in enumerate(ys):
            for j, x in enumerate(xs):
                l, n, _, _ = bvh.ray_cast(Vector((x, y, 0.6)), Vector((0.0, 0.0, -1.0)))
                n = np.array(n)
                loc[i, j], nrm[i, j] = l, (n if n[2] > 0 else -n)
        lift = np.array([0.0038, 0.0044, 0.0055])[:, None, None]   # la tapa se despega abajo
        top = loc + nrm * lift
        low = loc + nrm * 0.0008

        def uv(V):
            return np.stack([(V[:, 0] - xa + V[:, 2]) / TILE, V[:, 1] / TILE], -1)

        Vt = top.reshape(-1, 3)
        p.add(Vt, uv(Vt), orient(Vt, grid_faces(3, 6), 2, nrm[1, 2]))
        # canto inferior de la tapa
        Vb = np.vstack([top[2], low[2]])
        Fb = orient(Vb, [(j, 6 + j, 7 + j, j + 1) for j in range(5)], 2, np.array([0.0, -1.0, 0.2]))
        p.add(Vb, uv(Vb), Fb)
        # costados de la tapa
        for j, sg in ((0, -1.0), (5, 1.0)):
            Vs = np.vstack([top[:, j], low[:, j]])
            Fs = orient(Vs, [(i, i + 1, 4 + i, 3 + i) for i in range(2)], 0, np.array([sg, 0.0, 0.0]))
            p.add(Vs, uv(Vs), Fs)
    return p


# ---------------------------------------------------------------- presilla
def build_loop(arm_c, arm_r, arm_t, top_back):
    rho = arm_r + 0.0016
    betas = np.radians([-105, -60, -25, 0, 25, 60, 105])
    arch = np.stack([arm_c[0] + rho * np.sin(betas), arm_c[1] + rho * np.cos(betas),
                     np.full(len(betas), arm_c[2])], -1)
    # cosida por dentro del cuello, justo bajo el borde de la espalda
    ya, za = top_back[1] - 0.006, top_back[2] + 0.005
    attL = np.array([X0 - 0.0065, ya, za])
    attR = np.array([X0 + 0.0065, ya, za])
    ctrl = np.vstack([attL, 0.5 * (attL + arch[0]) + [-0.0015, 0.002, 0.0], arch,
                      0.5 * (attR + arch[-1]) + [0.0015, 0.002, 0.0], attR])
    Cc = catmull_rom(ctrl, 2)
    T = normalize(np.gradient(Cc, axis=0))
    Wd = normalize(arm_t - (T @ arm_t)[:, None] * T)
    Bd = normalize(np.cross(T, Wd))
    V, UV, F, _ = tube(Cc, Wd, Bd, 0.005 * np.sqrt(2), 0.00125 * np.sqrt(2), 4, 1 / TILE, 1 / TILE,
                       theta0=np.pi / 4)
    p = Part()
    p.add(V, UV, F)
    return p


# ---------------------------------------------------------------- mangas
def build_sleeve(sg, bvh):
    ctrl = np.array([[X0 + sg * dx, y, z] for dx, y, z in SLEEVE_CTRL])
    adz, ady = SLEEVE_ASYM[sg]
    tc = np.linspace(0, 1, len(ctrl)) ** 1.5
    ctrl[:, 2] += adz * tc
    ctrl[:, 1] += ady * tc
    Cd = catmull_rom(ctrl, 16)
    s = arclen(Cd)
    L = s[-1]
    lk = np.concatenate([[0.0, 0.006, 0.016, 0.03, 0.05, 0.075], np.arange(0.105, L - 0.012, 0.03), [L]])
    C = resample(Cd, lk, s)
    T = normalize(resample(normalize(np.gradient(Cd, axis=0)), lk, s))
    X = np.array([sg, 0.0, 0.0])
    A = normalize(X[None, :] - (T @ X)[:, None] * T)
    Bv = normalize(np.cross(T, A))
    Bv[Bv[:, 2] < 0] *= -1
    rho = np.sqrt(1 - (1 - np.minimum(lk / L_CAP, 1.0)) ** 2)
    ra = np.interp(lk, SLEEVE_R[:, 0], SLEEVE_R[:, 1]) * rho
    rb = np.interp(lk, SLEEVE_R[:, 0], SLEEVE_R[:, 2]) * rho
    n = len(C)
    th = np.linspace(0, 2 * np.pi, SLEEVE_SIDES + 1)
    ct, st = np.cos(th), np.sin(th)
    # normal de la elipse en cada punto (para los pliegues)
    nrm = (ct[None, :, None] / np.maximum(ra, 1e-4)[:, None, None] * A[:, None, :]
           + st[None, :, None] / np.maximum(rb, 1e-4)[:, None, None] * Bv[:, None, :])
    nrm = normalize(nrm)
    L2 = lk[:, None] * np.ones_like(th)[None, :]
    # pliegues de compresión en codo y antebrazo (oblicuos) y algo de embolsado en el puño
    d = np.zeros_like(L2)
    for lc, amp, ph in ((0.30, 0.0035, 2.2), (0.36, 0.0055, 0.4), (0.425, -0.004, 1.9), (0.49, 0.005, 3.1),
                        (0.555, -0.003, 0.9)):
        dl = L2 - lc - 0.02 * np.cos(th[None, :] - ph)
        d += amp * np.exp(-(dl / 0.013) ** 2)
    # pliegue largo por delante de la manga y algo de embolsado en el puño
    front = np.arctan2(st, ct)
    d += 0.004 * np.exp(-((np.angle(np.exp(1j * (front - np.pi / 2 - 0.35)))) / 0.4) ** 2)[None, :] \
        * smoothstep(0.15, 0.32, L2)
    d += 0.003 * smoothstep(L - 0.08, L - 0.02, L2)
    d += 0.0018 * np.sin(3 * th[None, :] + 1.0 + 8 * L2)
    d *= smoothstep(0.10, 0.20, L2)
    G = (C[:, None, :] + (ra[:, None] * ct[None, :])[..., None] * A[:, None, :]
         + (rb[:, None] * st[None, :])[..., None] * Bv[:, None, :] + d[..., None] * nrm)
    # bajo la sisa la manga descansa sobre el costado: la parte que mira al frente nunca queda
    # detrás del delantero (lo que queda dentro del cuerpo no se ve y se deja)
    for i in range(n):
        if lk[i] < 0.10:
            continue
        for j in range(SLEEVE_SIDES + 1):
            if nrm[i, j, 2] < 0.15:
                continue
            hit = bvh.ray_cast(Vector((G[i, j, 0], G[i, j, 1], 0.6)), Vector((0.0, 0.0, -1.0)))
            if hit[0] is not None and G[i, j, 2] < hit[0][2] + 0.003:
                G[i, j, 2] = hit[0][2] + 0.003
    G[..., 2] = np.maximum(G[..., 2], 0.005)
    V = G.reshape(-1, 3)
    per = arclen_rows(G)
    UV = np.stack([per / TILE, np.repeat(lk[:, None], SLEEVE_SIDES + 1, axis=1) / TILE], -1).reshape(-1, 2)
    F = grid_faces(n, SLEEVE_SIDES + 1)
    k = (n // 2) * SLEEVE_SIDES
    F = orient(V, F, k, G[n // 2, 0] - C[n // 2])
    # copa: el primer anillo es un polo (triángulos en vez de quads degenerados)
    F = [f[:3] if idx < SLEEVE_SIDES else f for idx, f in enumerate(F)]
    p = Part()
    base = p.add(V, UV, F)
    # boca del puño con grueso y forro hacia dentro
    Pe = G[-1]
    Ne = nrm[-1]
    Pin = Pe - Ne * 0.005 + T[-1] * 0.0012
    Pup = Pin - T[-1] * 0.032
    Vc = np.vstack([Pe, Pin, Pup])
    Fc = grid_faces(3, SLEEVE_SIDES + 1)
    m = SLEEVE_SIDES
    edge = orient(Vc, Fc[:m], 2, T[-1])
    inner = orient(Vc, Fc[m:], 2, -Ne[2])
    UVc = np.vstack([UV[-(m + 1):], UV[-(m + 1):] + [0, 0.005 / TILE], UV[-(m + 1):] - [0, 0.03 / TILE]])
    p.add(Vc, UVc, edge + inner)
    return p


# ---------------------------------------------------------------- conjunto
def build_coat(arm_c, arm_r, arm_t):
    P, N, PHI = body_grid()
    body, Vb, Fb = build_body(P, N)
    bvh = BVHTree.FromPolygons(Vb.tolist(), [list(f) for f in Fb], all_triangles=False)
    top_back = P[0, int(np.argmin(np.abs(PHI[0] - np.pi)))]
    parts = {
        'body': body,
        'flap': build_flap(P, N, bvh),
        'buttons': build_buttons(bvh),
        'pockets': build_pockets(bvh),
        'loop': build_loop(arm_c, arm_r, arm_t, top_back),
        'sleeve_l': build_sleeve(-1.0, bvh),
        'sleeve_r': build_sleeve(1.0, bvh),
    }
    coat = Part()
    for k, prt in parts.items():
        coat.extend(prt)
    stats = {k: prt.tris() for k, prt in parts.items()}
    return coat, stats
