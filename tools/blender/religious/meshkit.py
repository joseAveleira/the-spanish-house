# Piezas de malla explícita con numpy (ejes glTF): rejillas, tornos, tubos, esferas y placas.
# Cada función devuelve (V, F, UV): vértices (n,3), caras (lista de tuplas) y UV por vértice.
import math

import numpy as np


def grid_faces(nu, nv, closed_v=False):
    """Quads de una rejilla nu × nv (índice = i * nv + j)."""
    F = []
    jv = nv if closed_v else nv - 1
    for i in range(nu - 1):
        for j in range(jv):
            j2 = (j + 1) % nv
            F.append((i * nv + j, (i + 1) * nv + j, (i + 1) * nv + j2, i * nv + j2))
    return F


def flip(F):
    return [tuple(reversed(f)) for f in F]


def orient(V, F, inside_point):
    """Gira todas las caras si la mayoría mira hacia inside_point."""
    V = np.asarray(V)
    s = 0.0
    for f in F[:: max(1, len(F) // 200)]:
        p = V[list(f)]
        n = np.cross(p[1] - p[0], p[2] - p[0])
        s += np.dot(n, p.mean(0) - inside_point)
    return F if s >= 0 else flip(F)


def lathe(profile, n=24, sx=1.0, sz=1.0, center=(0, 0, 0), uv_rect=(0, 0, 1, 1), close_ends=False):
    """Torno alrededor de Y. profile: [(r, y)]. UV: u alrededor, v a lo largo del perfil."""
    prof = np.asarray(profile, float)
    m = len(prof)
    th = np.linspace(0, 2 * np.pi, n + 1)
    cx, cy, cz = center
    V, UV = [], []
    seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(prof, axis=0), axis=1))]
    seg = seg / max(seg[-1], 1e-9)
    u0, v0, u1, v1 = uv_rect
    for i, t in enumerate(th):
        for j, (r, y) in enumerate(prof):
            V.append((cx + sx * r * math.sin(t), cy + y, cz + sz * r * math.cos(t)))
            UV.append((u0 + (u1 - u0) * i / n, v0 + (v1 - v0) * seg[j]))
    F = grid_faces(n + 1, m)
    V = np.array(V)
    F = orient(V, F, np.array([cx, cy + prof[:, 1].mean(), cz]))
    return V, F, np.array(UV)


def sphere(c, r, nu=12, nv=8, uv_rect=(0, 0, 1, 1)):
    a = np.linspace(-np.pi / 2, np.pi / 2, nv + 1)
    prof = [(r * math.cos(t), r * math.sin(t)) for t in a]
    return lathe(prof, nu, center=c, uv_rect=uv_rect)


def frames_along(path):
    """Marcos por transporte paralelo a lo largo de una polilínea."""
    P = np.asarray(path, float)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    ref = np.array([0, 0, 1.0]) if abs(T[0, 2]) < 0.9 else np.array([1.0, 0, 0])
    N = [np.cross(T[0], ref)]
    N[0] /= np.linalg.norm(N[0])
    for k in range(1, len(P)):
        n = N[-1] - np.dot(N[-1], T[k]) * T[k]
        N.append(n / np.linalg.norm(n))
    N = np.array(N)
    B = np.cross(T, N)
    return T, N, B


def tube(path, radius, sides=6, cap=True, uv_rect=(0, 0, 1, 1)):
    P = np.asarray(path, float)
    R = np.broadcast_to(np.asarray(radius, float), (len(P),))
    T, N, B = frames_along(P)
    V, UV = [], []
    u0, v0, u1, v1 = uv_rect
    for k in range(len(P)):
        for s in range(sides + 1):
            a = 2 * np.pi * s / sides
            V.append(P[k] + R[k] * (math.cos(a) * N[k] + math.sin(a) * B[k]))
            UV.append((u0 + (u1 - u0) * k / (len(P) - 1), v0 + (v1 - v0) * s / sides))
    F = grid_faces(len(P), sides + 1)
    V = np.array(V)
    # orientación hacia fuera respecto al eje local
    p = V[list(F[0])]
    n = np.cross(p[1] - p[0], p[2] - p[0])
    if np.dot(n, p.mean(0) - P[0]) < 0:
        F = flip(F)
    V, UV = list(V), list(UV)
    if cap:
        for end, k in ((0, 0), (1, len(P) - 1)):
            c = len(V)
            V.append(P[k])
            UV.append((u0, v0))
            base = k * (sides + 1)
            for s in range(sides):
                f = (c, base + s + 1, base + s) if end == 0 else (c, base + s, base + s + 1)
                F.append(f)
    V = np.array(V)
    return V, F, np.array(UV)


def plate(outline, origin, ex, ey, thick, uv_rect=(0, 0, 1, 1), sides=True):
    """Placa plana con grosor: contorno 2D (en el plano ex, ey) triangulado en abanico desde
    su centroide; caras delantera (+ez), trasera y cantos con vértices propios (aspecto plano)."""
    O = np.asarray(outline, float)
    ex, ey = np.asarray(ex, float), np.asarray(ey, float)
    ez = np.cross(ex, ey)
    ez /= np.linalg.norm(ez)
    org = np.asarray(origin, float)
    c2 = O.mean(0)
    k = len(O)

    def P(q, z):
        return org + q[0] * ex + q[1] * ey + z * ez

    lo, hi = O.min(0), O.max(0)
    u0, v0, u1, v1 = uv_rect

    def uv(q):
        return (u0 + (u1 - u0) * (q[0] - lo[0]) / max(hi[0] - lo[0], 1e-9),
                v0 + (v1 - v0) * (q[1] - lo[1]) / max(hi[1] - lo[1], 1e-9))
    V, UV, F = [], [], []
    for z, front in ((thick / 2, True), (-thick / 2, False)):
        c = len(V)
        V.append(P(c2, z))
        UV.append(uv(c2))
        for q in O:
            V.append(P(q, z))
            UV.append(uv(q))
        for i in range(k):
            a, b = c + 1 + i, c + 1 + (i + 1) % k
            F.append((c, a, b) if front else (c, b, a))
    # cantos
    for i in range(k if sides else 0):
        q0, q1 = O[i], O[(i + 1) % k]
        c = len(V)
        V += [P(q0, thick / 2), P(q1, thick / 2), P(q1, -thick / 2), P(q0, -thick / 2)]
        UV += [uv(q0), uv(q1), uv(q1), uv(q0)]
        F.append((c, c + 3, c + 2, c + 1))
    V = np.array(V)
    # el abanico delantero debe mirar a +ez (contorno antihorario)
    f = F[0]
    n = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
    if np.dot(n, ez) < 0:
        F = flip(F)
    return V, F, np.array(UV)


def ribbon(center, half_w, normal, thick, uv_rect=(0, 0, 1, 1)):
    """Cinta plana (delante/detrás) a lo largo de una polilínea en el plano de 'normal'."""
    C = np.asarray(center, float)
    W = np.broadcast_to(np.asarray(half_w, float), (len(C),))
    n = np.asarray(normal, float)
    n = n / np.linalg.norm(n)
    T = np.gradient(C, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True)
    S = np.cross(n, T)
    S /= np.linalg.norm(S, axis=1, keepdims=True)
    u0, v0, u1, v1 = uv_rect
    V, UV, F = [], [], []
    for z, front in ((thick / 2, True), (-thick / 2, False)):
        base = len(V)
        for k in range(len(C)):
            for s in (-1, 1):
                V.append(C[k] + s * W[k] * S[k] + z * n)
                UV.append((u0 + (u1 - u0) * k / (len(C) - 1), v0 + (v1 - v0) * (s + 1) / 2))
        for k in range(len(C) - 1):
            a, b, c, d = base + 2 * k, base + 2 * k + 1, base + 2 * k + 3, base + 2 * k + 2
            F.append((a, b, c, d) if front else (a, d, c, b))
    V = np.array(V)
    f = F[0]
    nn = np.cross(V[f[1]] - V[f[0]], V[f[2]] - V[f[0]])
    if np.dot(nn, n) < 0:
        F = flip(F)
    return V, F, np.array(UV)


def box(c, half, R=None):
    """Caja con vértices propios por cara (aristas vivas)."""
    c = np.asarray(c, float)
    h = np.asarray(half, float)
    R = np.eye(3) if R is None else np.asarray(R, float)
    V, F, UV = [], [], []
    for ax in range(3):
        for sgn in (-1, 1):
            u, v = [a for a in range(3) if a != ax]
            if sgn < 0:
                u, v = v, u
            base = len(V)
            for (a, b) in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                q = np.zeros(3)
                q[ax] = sgn * h[ax]
                q[u] = a * h[u]
                q[v] = b * h[v]
                V.append(c + R @ q)
                UV.append(((a + 1) / 2, (b + 1) / 2))
            F.append((base, base + 1, base + 2, base + 3))
    V = np.array(V)
    return V, orient(V, F, c), np.array(UV)
