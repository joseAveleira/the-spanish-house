# Abrigo largo "puesto" en un perchero de pie: de lejos y con poca luz se lee como un hombre.
# Parte de cr_coat.py (anillos por alturas, pliegues, canto delantero, vuelta del bajo, mangas)
# con estos cambios: cuerpo redondo (no hay pared), hombros cuadrados de percha ancha, cuello
# subido, mangas que caen como brazos (algo dobladas y adelantadas) y abotonado hasta arriba.
# Ejes glTF: eje del perchero en x=0, z=0; frente +Z; Y arriba; metros.
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

from cr_mesh import (Part, grid_faces, smoothstep, normalize, orient, catmull_rom, arclen, resample,
                     arclen_rows, arclen_cols)

Z0 = 0.0               # el cuerpo queda centrado en el poste (la percha cuelga del propio poste)
TILE = 0.10            # metros por repetición de la textura de lana
FAB = 0.0055           # grueso del paño en el canto delantero
XE, XU = -0.035, 0.012  # canto del delantero de encima (izquierdo sobre derecho) y del de debajo
BUTTONS_Y = (1.395, 1.245, 1.095, 0.945)
BUTTON_X = -0.016
S_COLS = 48            # columnas alrededor del cuerpo

# alturas de los anillos (en el costado), del escote al bajo
RINGS = np.array([1.508, 1.506, 1.503, 1.499, 1.494, 1.488, 1.481, 1.473, 1.462, 1.448, 1.430, 1.405,
                  1.375, 1.340, 1.300, 1.255, 1.205, 1.150, 1.095, 1.040, 0.985, 0.930, 0.875, 0.820,
                  0.765, 0.715, 0.670, 0.630, 0.595, 0.565, 0.540, 0.520, 0.505])

# y | semiancho | z delante | z espalda | z costado | caída delantera | subida espalda | exp. delante | exp. espalda
# (z relativas a Z0). Hombros cuadrados de percha ancha: del escote (0.068, 1.508) al hombro (0.207, 1.448).
BODY = np.array([
    [1.508, 0.064, 0.052, -0.046, 0.004, 0.030, 0.006, 2.0, 2.0],
    [1.506, 0.079, 0.060, -0.053, 0.003, 0.032, 0.006, 2.0, 2.0],
    [1.503, 0.098, 0.069, -0.061, 0.002, 0.034, 0.005, 2.1, 2.1],
    [1.499, 0.120, 0.078, -0.069, 0.001, 0.035, 0.004, 2.2, 2.2],
    [1.494, 0.142, 0.085, -0.076, 0.000, 0.035, 0.003, 2.3, 2.3],
    [1.488, 0.162, 0.090, -0.081, 0.000, 0.034, 0.002, 2.4, 2.4],
    [1.481, 0.180, 0.094, -0.085, 0.000, 0.032, 0.001, 2.5, 2.5],
    [1.473, 0.194, 0.097, -0.089, 0.000, 0.030, 0.000, 2.6, 2.6],
    [1.462, 0.203, 0.100, -0.093, 0.000, 0.027, 0.000, 2.7, 2.7],
    [1.448, 0.207, 0.103, -0.097, 0.000, 0.023, 0.000, 2.7, 2.8],
    [1.430, 0.206, 0.106, -0.101, 0.000, 0.018, 0.000, 2.7, 2.8],
    [1.400, 0.199, 0.112, -0.108, 0.000, 0.011, 0.000, 2.6, 2.8],
    [1.360, 0.191, 0.117, -0.113, 0.000, 0.005, 0.000, 2.6, 2.8],
    [1.300, 0.186, 0.121, -0.115, 0.000, 0.000, 0.000, 2.5, 2.8],
    [1.200, 0.183, 0.121, -0.111, 0.000, 0.000, 0.000, 2.5, 2.7],
    [1.100, 0.184, 0.117, -0.104, 0.000, 0.000, 0.000, 2.5, 2.6],
    [1.000, 0.189, 0.116, -0.106, 0.000, 0.000, 0.000, 2.5, 2.6],
    [0.900, 0.197, 0.118, -0.110, 0.000, 0.000, 0.000, 2.4, 2.5],
    [0.800, 0.206, 0.121, -0.113, 0.000, 0.000, 0.000, 2.4, 2.5],
    [0.700, 0.215, 0.125, -0.117, 0.000, 0.000, 0.000, 2.3, 2.4],
    [0.600, 0.224, 0.129, -0.121, 0.000, 0.000, 0.000, 2.3, 2.4],
    [0.505, 0.232, 0.133, -0.125, 0.000, 0.000, 0.000, 2.3, 2.4],
])

# pliegues verticales: phi en el bajo (0 = delante, +pi/2 = costado +X), deriva (rad/m), amplitud (m),
# sigma (rad), y donde empieza, y donde es pleno. Nacen bajo la cintura y se abren hacia el bajo.
FOLDS = [
    (0.50, 0.03, 0.006, 0.14, 1.05, 0.70),
    (-0.55, -0.03, 0.007, 0.15, 1.00, 0.70),
    (1.02, 0.05, 0.011, 0.17, 1.20, 0.74),
    (1.42, -0.04, -0.008, 0.13, 1.25, 0.78),
    (-1.05, -0.05, 0.011, 0.17, 1.20, 0.74),
    (-1.45, 0.04, -0.008, 0.13, 1.25, 0.78),
    (1.92, 0.04, 0.012, 0.18, 1.15, 0.72),
    (2.42, -0.03, -0.007, 0.14, 1.05, 0.74),
    (-1.95, -0.04, 0.012, 0.18, 1.15, 0.72),
    (-2.45, 0.03, -0.007, 0.14, 1.05, 0.74),
    (np.pi, 0.0, 0.005, 0.10, 0.95, 0.72),      # abertura de la espalda
]

COLLAR_H = (0.112, 0.150)   # altura del cuello subido: delante / detrás (alto todo alrededor)
COLLAR_EXP = 0.5
COLLAR_FLARE = 0.012        # se abre hacia fuera arriba

# mangas: eje (dx con signo, y, z rel. a Z0) desde la copa (oculta en el hombro) hasta el puño
SLEEVE_CTRL = [(0.150, 1.440, -0.006), (0.172, 1.425, -0.004), (0.188, 1.380, -0.002), (0.198, 1.300, 0.002),
               (0.204, 1.200, 0.008), (0.206, 1.120, 0.016), (0.203, 1.040, 0.030), (0.198, 0.960, 0.044),
               (0.193, 0.885, 0.054)]
# radio lateral / radio delante-detrás según la longitud desde la copa
SLEEVE_R = np.array([[0.00, 0.060, 0.062], [0.12, 0.058, 0.060], [0.32, 0.055, 0.057], [0.62, 0.050, 0.052]])
SLEEVE_ASYM = {-1.0: (0.012, -0.004), 1.0: (-0.004, 0.003)}   # (dz, dy) en el puño: no cuelgan iguales
L_CAP = 0.05
SLEEVE_SIDES = 12


def ring_params(y):
    T = BODY[np.argsort(BODY[:, 0])]
    return [float(np.interp(y, T[:, 0], T[:, k])) for k in range(1, T.shape[1])]


def _phi_from_dx(dx, a, n):
    s = min(abs(dx) / a, 0.999) ** (n / 2.0)
    return float(np.sign(dx) * np.arcsin(s))


def _section(phi, ys, a, zf, zb, zs, dyf, dyb, nf, nb):
    c, s = np.cos(phi), np.sin(phi)
    front = c >= 0
    n = np.where(front, nf, nb)
    x = a * np.sign(s) * np.abs(s) ** (2.0 / n)
    zt = np.where(front, zf, zb)
    z = Z0 + zs + (zt - zs) * np.abs(c) ** (2.0 / n)
    y = ys + dyb * np.maximum(-c, 0) ** 3 - dyf * np.maximum(c, 0)
    return np.stack([x, y, z], -1)


def _hem_wave(phi):
    return 0.004 * np.sin(3.1 * phi + 0.6) + 0.003 * np.sin(5.3 * phi + 2.0)


def _fold_field(phi, y):
    ph = np.angle(np.exp(1j * phi))
    d = np.zeros_like(ph)
    grow = 1.0 + 0.2 * smoothstep(0.95, 0.55, y)
    for p0, dr, amp, sg, y0, y1 in FOLDS:
        t = np.angle(np.exp(1j * (ph - (p0 + dr * (y - 0.55))))) / sg
        prof = np.exp(-t * t) if amp > 0 else np.exp(-np.abs(t) ** 1.8)   # cresta redonda, valle más vivo
        d += amp * prof * smoothstep(y0, y1, y) * grow
    d += 0.0022 * np.sin(9.0 * ph + 3.0) * smoothstep(0.80, 0.55, y)   # ondulación menuda del bajo
    return d


def _grid_normals(P):
    N = normalize(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    i = P.shape[0] // 2
    rad = (P[i] - np.array([0.0, 0.0, Z0])) * np.array([1.0, 0.0, 1.0])
    if np.mean(np.sum(rad * N[i], -1)) < 0:
        N = -N
    return N


# ---------------------------------------------------------------- cuerpo
def body_grid():
    R, S = len(RINGS), S_COLS
    s = np.linspace(0.0, 1.0, S + 1)
    w = s - 0.25 * np.sin(2 * np.pi * s) / (2 * np.pi)   # algo más de columnas delante que detrás
    P = np.zeros((R, S + 1, 3))
    PHI = np.zeros((R, S + 1))
    PH0 = np.zeros(R)
    for i, ys in enumerate(RINGS):
        a, zf, zb, zs, dyf, dyb, nf, nb = ring_params(ys)
        ph0 = _phi_from_dx(XE, a, nf)
        ph1 = 2 * np.pi + _phi_from_dx(XU, a, nf)
        phi = ph0 + (ph1 - ph0) * w
        Pi = _section(phi, ys, a, zf, zb, zs, dyf, dyb, nf, nb)
        Pi[:, 1] += _hem_wave(phi) * smoothstep(0.62, 0.505, ys)
        P[i], PHI[i], PH0[i] = Pi, phi, ph0
    N = _grid_normals(P)
    YS = np.repeat(RINGS[:, None], S + 1, axis=1)
    d = _fold_field(PHI, YS)
    # el delantero de debajo se mete bajo el de encima (grueso del paño)
    push = FAB * smoothstep(2 * np.pi + PH0[:, None] - 0.07, 2 * np.pi + PH0[:, None] - 0.005, PHI)
    P = P + N * (d - push)[..., None]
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


# ---------------------------------------------------------------- cuello subido
def build_collar(P):
    """Banda de doble paño que se levanta desde el escote (fila 0 del cuerpo) y se abre arriba."""
    row = P[0]                                   # del canto de encima, por la espalda, al de debajo
    s = arclen(row)
    n = max(int(s[-1] / 0.013), 12) + 1
    sn = np.linspace(0.0, s[-1], n)
    B = resample(row, sn, s)
    ctr = np.array([0.0, 0.0, Z0 + 0.004])
    Nh = normalize((B - ctr) * np.array([1.0, 0.0, 1.0]))
    c = Nh[:, 2]                                 # 1 delante, -1 detrás
    h = COLLAR_H[0] + (COLLAR_H[1] - COLLAR_H[0]) * ((1 - c) / 2) ** COLLAR_EXP
    U = np.array([0.0, 1.0, 0.0])
    fl = COLLAR_FLARE

    def at(t, off):
        return B + U * (h * t)[:, None] + Nh * (fl * t ** 1.5 + off)

    rows = [B - U * 0.004 - Nh * 0.0015, at(0.5, -0.0015), at(0.93, -0.0015),
            B + U * (h + 0.003)[:, None] + Nh * (fl + 0.0035),
            at(0.93, 0.0075), at(0.5, 0.0080), at(0.1, 0.0085),
            B + Nh * 0.0095 - U * 0.010]
    G = np.stack(rows, axis=1)                   # (n, 8, 3)
    m = G.shape[1]
    V = G.reshape(-1, 3)
    F = grid_faces(n, m)
    k = n // 2
    F = orient(V, F, k * (m - 1) + 4, Nh[k])     # cara exterior hacia fuera
    Uu = np.repeat(sn[:, None], m, axis=1) / TILE
    Vv = arclen_rows(G) / TILE
    p = Part()
    p.add(V, np.stack([Uu, Vv], -1).reshape(-1, 2), F)
    # tapas de los extremos (puntas del cuello), con vértices propios
    for end, sgn in ((0, -1.0), (n - 1, 1.0)):
        ring = G[end]
        Vc = np.vstack([ring, ring.mean(0)[None]])
        fan = [(j, j + 1, m) for j in range(m - 1)] + [(m - 1, 0, m)]
        tan = normalize(B[min(end + 1, n - 1)] - B[max(end - 1, 0)]) * sgn
        p.add(Vc, np.zeros((m + 1, 2)), orient(Vc, fan, 2, tan))
    return p


# ---------------------------------------------------------------- botones y bolsillos
def build_buttons(bvh):
    p = Part()
    seg = 10
    th = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    for yb in BUTTONS_Y:
        loc, nrm, _, _ = bvh.ray_cast(Vector((BUTTON_X, yb, 0.6)), Vector((0.0, 0.0, -1.0)))
        c, n = np.array(loc), np.array(nrm)
        if n[2] < 0:
            n = -n
        t1 = normalize(np.cross(n, [0.0, 1.0, 0.0]))
        t2 = np.cross(n, t1)
        circ = np.cos(th)[:, None] * t1 + np.sin(th)[:, None] * t2
        V = np.vstack([c + n * 0.0050, c + n * 0.0041 + 0.0115 * circ, c + n * 0.0006 + 0.0107 * circ])
        UV = np.vstack([[0.5, 0.5], 0.5 + 0.1 * np.stack([np.cos(th), np.sin(th)], -1),
                        0.5 + 0.12 * np.stack([np.cos(th), np.sin(th)], -1)]) * 0.2
        fan = orient(V, [(0, 1 + i, 1 + (i + 1) % seg) for i in range(seg)], 0, n)
        side = orient(V, [(1 + i, 1 + seg + i, 1 + seg + (i + 1) % seg, 1 + (i + 1) % seg) for i in range(seg)],
                      0, circ[0] + 0.5 * circ[1])
        p.add(V, UV, fan + side)
    return p


def build_pockets(bvh):
    p = Part()
    for xa, xb in ((0.056, 0.172), (-0.172, -0.056)):
        xs = np.linspace(xa, xb, 6)
        ys = np.array([0.985, 0.958, 0.930])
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
        Vb = np.vstack([top[2], low[2]])
        Fb = orient(Vb, [(j, 6 + j, 7 + j, j + 1) for j in range(5)], 2, np.array([0.0, -1.0, 0.2]))
        p.add(Vb, uv(Vb), Fb)
        for j, sg in ((0, -1.0), (5, 1.0)):
            Vs = np.vstack([top[:, j], low[:, j]])
            Fs = orient(Vs, [(i, i + 1, 4 + i, 3 + i) for i in range(2)], 0, np.array([sg, 0.0, 0.0]))
            p.add(Vs, uv(Vs), Fs)
    return p


# ---------------------------------------------------------------- mangas
def build_sleeve(sg):
    ctrl = np.array([[sg * dx, y, Z0 + z] for dx, y, z in SLEEVE_CTRL])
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
    nrm = (ct[None, :, None] / np.maximum(ra, 1e-4)[:, None, None] * A[:, None, :]
           + st[None, :, None] / np.maximum(rb, 1e-4)[:, None, None] * Bv[:, None, :])
    nrm = normalize(nrm)
    L2 = lk[:, None] * np.ones_like(th)[None, :]
    # pliegues de compresión en el codo y el antebrazo (oblicuos)
    d = np.zeros_like(L2)
    for lc, amp, ph in ((0.29, 0.0035, 2.2), (0.35, 0.0055, 0.4), (0.415, -0.004, 1.9), (0.48, 0.005, 3.1),
                        (0.545, -0.003, 0.9)):
        dl = L2 - lc - 0.02 * np.cos(th[None, :] - ph)
        d += amp * np.exp(-(dl / 0.013) ** 2)
    front = np.arctan2(st, ct)
    d += 0.004 * np.exp(-((np.angle(np.exp(1j * (front - np.pi / 2 - 0.35)))) / 0.4) ** 2)[None, :] \
        * smoothstep(0.15, 0.32, L2)
    d += 0.003 * smoothstep(L - 0.08, L - 0.02, L2)            # algo de embolsado en el puño
    d += 0.0018 * np.sin(3 * th[None, :] + 1.0 + 8 * L2)
    d *= smoothstep(0.10, 0.20, L2)
    G = (C[:, None, :] + (ra[:, None] * ct[None, :])[..., None] * A[:, None, :]
         + (rb[:, None] * st[None, :])[..., None] * Bv[:, None, :] + d[..., None] * nrm)
    V = G.reshape(-1, 3)
    per = arclen_rows(G)
    UV = np.stack([per / TILE, np.repeat(lk[:, None], SLEEVE_SIDES + 1, axis=1) / TILE], -1).reshape(-1, 2)
    F = grid_faces(n, SLEEVE_SIDES + 1)
    k = (n // 2) * SLEEVE_SIDES
    F = orient(V, F, k, G[n // 2, 0] - C[n // 2])
    F = [f[:3] if idx < SLEEVE_SIDES else f for idx, f in enumerate(F)]   # la copa es un polo
    p = Part()
    p.add(V, UV, F)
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
def build_coat():
    """Devuelve (Part, estadísticas por pieza, BVH del cuerpo, rejilla del cuerpo)."""
    P, N, PHI = body_grid()
    body, Vb, Fb = build_body(P, N)
    bvh = BVHTree.FromPolygons(Vb.tolist(), [list(f) for f in Fb], all_triangles=False)
    parts = {
        'body': body,
        'collar': build_collar(P),
        'buttons': build_buttons(bvh),
        'pockets': build_pockets(bvh),
        'sleeve_l': build_sleeve(1.0),
        'sleeve_r': build_sleeve(-1.0),
    }
    coat = Part()
    for prt in parts.values():
        coat.extend(prt)
    stats = {k: prt.tris() for k, prt in parts.items()}
    return coat, stats, bvh, P
