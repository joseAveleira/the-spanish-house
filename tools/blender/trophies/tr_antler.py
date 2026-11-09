# Cuernas (ciervo y corzo) como tubos cónicos explícitos: vara por puntos de control, candiles
# que nacen dentro de la vara (la unión queda oculta) y roseta de perlas en la base.
# Atributos por esquina para la pintura: ex0 = arco desde la base, ex1 = distancia a la punta,
# ex2 = ángulo/2π alrededor del tubo.
import math

import numpy as np

import tr_util as U

TAG_ANTLER, TAG_BURR = 20, 21


def smooth_path(ctrl, step=0.03):
    """Catmull-Rom por los puntos de control, remuestreada con paso ~step."""
    dense = U.catmull(np.asarray(ctrl, np.float64), 240)
    L = U.arclen(dense)[-1]
    n = max(4, int(math.ceil(L / step)) + 1)
    return U.resample(dense, n)


def point_at(path, s):
    """Punto y tangente de una polilínea a la distancia s (m) desde el inicio."""
    sl = U.arclen(path)
    s = float(np.clip(s, 0, sl[-1]))
    i = int(np.clip(np.searchsorted(sl, s) - 1, 0, len(path) - 2))
    t = (s - sl[i]) / max(sl[i + 1] - sl[i], 1e-12)
    p = path[i] * (1 - t) + path[i + 1] * t
    return p, U.normalize(path[i + 1] - path[i])


def tine_path(p0, d0, d1, L, step=0.030, wiggle=0.0, rng=None):
    """Candil: Bézier cuadrática que sale en d0 y acaba girando hacia d1 (longitud ~L)."""
    d0, d1 = U.normalize(np.asarray(d0, np.float64)), U.normalize(np.asarray(d1, np.float64))
    p1 = p0 + d0 * L * 0.55
    p2 = p1 + d1 * L * 0.50
    t = np.linspace(0, 1, 120)[:, None]
    B = (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t * t * p2
    n = max(3, int(math.ceil(U.arclen(B)[-1] / step)) + 1)
    P = U.resample(B, n)
    if wiggle > 0 and rng is not None:
        T, N, Bn = U.frames(P)
        k = np.sin(np.linspace(0, math.pi, n))
        P = P + (N * rng.normal(0, wiggle, (n, 1)) + Bn * rng.normal(0, wiggle, (n, 1))) * k[:, None]
    return P


def taper(n, r0, r1, power=0.8):
    t = np.linspace(0, 1, n)
    return r1 + (r0 - r1) * (1 - t) ** power


def burr(center, axis, R, r, n_u=11, n_v=4, seed=0, bump=0.35):
    """Roseta: anillo con perlas alrededor del eje (toro con radio menor irregular)."""
    rng = np.random.default_rng(seed)
    a = U.normalize(np.asarray(axis, np.float64))
    e1 = U.normalize(np.cross(a, [0.0, 0.0, 1.0] if abs(a[2]) < 0.9 else [1.0, 0.0, 0.0]))
    e2 = np.cross(a, e1)
    jit = 1.0 + bump * (rng.random((n_u, n_v)) - 0.3)
    jit[:, 0] = 1.0                                       # el lado interior pegado a la vara
    mb = U.MeshB()
    G = np.zeros((n_u + 1, n_v + 1, 3))
    for i in range(n_u + 1):
        u = 2 * np.pi * i / n_u
        radial = math.cos(u) * e1 + math.sin(u) * e2
        for j in range(n_v + 1):
            v = 2 * np.pi * j / n_v
            rr = r * jit[i % n_u, j % n_v]
            G[i, j] = center + radial * (R + rr * math.cos(v)) + a * (rr * math.sin(v))
    ids = mb.verts(G.reshape(-1, 3)).reshape(n_u + 1, n_v + 1)
    circ = 2 * np.pi * R
    for i in range(n_u):
        for j in range(n_v):
            f = [ids[i, j], ids[i + 1, j], ids[i + 1, j + 1], ids[i, j + 1]]
            uv = [(circ * i / n_u, 2 * np.pi * r * j / n_v), (circ * (i + 1) / n_u, 2 * np.pi * r * j / n_v),
                  (circ * (i + 1) / n_u, 2 * np.pi * r * (j + 1) / n_v), (circ * i / n_u, 2 * np.pi * r * (j + 1) / n_v)]
            ex = [(0, 0.5, 0)] * 4
            p = G[i, j]
            fn = np.cross(G[i + 1, j] - p, G[i + 1, j + 1] - p)
            ring_c = center + (math.cos(2 * np.pi * (i + 0.5) / n_u) * e1 + math.sin(2 * np.pi * (i + 0.5) / n_u) * e2) * R
            if np.dot(fn, G[i:i + 2, j:j + 2].reshape(-1, 3).mean(0) - ring_c) < 0:
                f, uv = f[::-1], uv[::-1]
            mb.face(f, uv, TAG_BURR, ex)
    return mb


class Antler:
    """Una cuerna: vara (beam) + candiles (tines) + roseta."""

    def __init__(self, base, ctrl, r_base, r_mid, r_top, sides=7, step=0.03):
        self.base = np.asarray(base, np.float64)
        self.path = smooth_path(self.base + np.asarray(ctrl, np.float64), step)
        n = len(self.path)
        s = U.arclen(self.path)
        L = s[-1]
        t = s / L
        r = np.interp(t, [0, 0.55, 0.85, 1.0], [r_base, r_mid, r_top, r_top * 0.35])
        self.radii = r
        self.sides = sides
        self.tines = []
        self.mb = U.MeshB()
        self.points = 1      # la punta de la vara

    def add_tine(self, s0, d0, d1, L, r0, sides=6, rng=None, wiggle=0.0):
        p0, _ = point_at(self.path, s0)
        P = tine_path(p0, d0, d1, L, wiggle=wiggle, rng=rng)
        R = taper(len(P), r0, max(0.0022, r0 * 0.16), 0.75)
        self.mb.merge(U.grid_faces_tube(P, R, sides, TAG_ANTLER, s_off=s0, tip=True,
                                        phase=(rng.random() if rng is not None else 0.0)))
        self.points += 1
        self.tines.append((P, R))
        return P

    def finish(self, burr_R=None, burr_r=None, seed=0, bumps=None, burr_bump=0.35):
        self.mb.merge(U.grid_faces_tube(self.path, self.radii, self.sides, TAG_ANTLER, tip=True, bumps=bumps, seed=seed))
        if burr_R:
            ax = U.normalize(self.path[1] - self.path[0])
            self.mb.merge(burr(self.path[0] + ax * burr_r * 0.6, ax, burr_R, burr_r, seed=seed, bump=burr_bump))
        return self.mb

    def capsules(self):
        """Segmentos (a, b, ra, rb) para el campo de AO / colisiones."""
        out = []
        for P, R in [(self.path, self.radii)] + self.tines:
            for i in range(len(P) - 1):
                out.append((P[i], P[i + 1], R[i], R[i + 1]))
        return out
