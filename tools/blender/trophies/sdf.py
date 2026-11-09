# Modelado por campos de distancia (SDF) con numpy + malla por "surface nets".
# Copia de tools/blender/religious/sdf.py; aquí evalúa por rebanadas (menos memoria) y añade intersect().
# Solo depende de numpy: sirve dentro de Blender y fuera.
# Unidades: metros. Ejes: los del glTF (X derecha, Y arriba, Z hacia el espectador).
import math
import numpy as np

F32 = np.float32
CHUNK = 3_000_000     # celdas por rebanada al evaluar una forma (limita la memoria)


# ---------------------------------------------------------------------------
# Álgebra pequeña
# ---------------------------------------------------------------------------
def vec(*a):
    return np.array(a[0] if len(a) == 1 else a, dtype=np.float64)


def nrm(a):
    a = np.asarray(a, dtype=np.float64)
    return a / np.linalg.norm(a)


def rot(axis, ang):
    """Matriz de rotación (Rodrigues), ángulo en radianes."""
    x, y, z = nrm(axis)
    c, s = math.cos(ang), math.sin(ang)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def rx(a): return rot((1, 0, 0), a)
def ry(a): return rot((0, 1, 0), a)
def rz(a): return rot((0, 0, 1), a)


def basis(u, v, w):
    """Matriz con columnas u, v, w (ortonormaliza; admite bases espejo)."""
    u = nrm(u)
    v = nrm(np.asarray(v, float) - np.dot(v, u) * u)
    w = np.asarray(w, float)
    w = nrm(w - np.dot(w, u) * u - np.dot(w, v) * v)
    return np.stack([u, v, w], 1)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def smin(a, b, k):
    """Unión suave polinómica; k = radio de mezcla (m)."""
    if k <= 0.0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0.0) / k
    return np.minimum(a, b) - h * h * (k * 0.25)


def smax(a, b, k):
    return -smin(-a, -b, k)


def _f(m):
    """Matriz/vector a floats de Python (evita que numpy suba a float64)."""
    return tuple(float(x) for x in np.ravel(m))


def to_local(X, Y, Z, c, R):
    """Coordenadas locales p' = R^T (p - c). c y R ya en floats (ver _f)."""
    dx, dy, dz = X - c[0], Y - c[1], Z - c[2]
    r00, r01, r02, r10, r11, r12, r20, r21, r22 = R
    return (r00 * dx + r10 * dy + r20 * dz,
            r01 * dx + r11 * dy + r21 * dz,
            r02 * dx + r12 * dy + r22 * dz)


# ---------------------------------------------------------------------------
# Primitivas (cada una: bounds() -> (lo, hi) y eval(X, Y, Z) -> distancia)
# ---------------------------------------------------------------------------
class Shape:
    def bounds(self):
        raise NotImplementedError

    def eval(self, X, Y, Z):
        raise NotImplementedError


class Ellipsoid(Shape):
    def __init__(self, c, r, R=None):
        self.c = vec(c)
        self.r = vec(r)
        self.R = np.eye(3) if R is None else np.asarray(R, float)
        self._c, self._R = _f(self.c), _f(self.R)

    def bounds(self):
        ext = np.sqrt(((self.R * self.r[None, :]) ** 2).sum(1))
        return self.c - ext, self.c + ext

    def eval(self, X, Y, Z):
        x, y, z = to_local(X, Y, Z, self._c, self._R)
        a, b, c = (float(v) for v in self.r)
        k0 = np.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2)
        k1 = np.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2)
        return k0 * (k0 - 1.0) / np.maximum(k1, 1e-9)


class Sphere(Shape):
    def __init__(self, c, r):
        self.c, self.r = vec(c), float(r)

    def bounds(self):
        return self.c - self.r, self.c + self.r

    def eval(self, X, Y, Z):
        c = self.c
        return np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) - self.r


class Cone(Shape):
    """Cono redondeado entre a (radio ra) y b (radio rb). Fórmula exacta de I. Quilez."""

    def __init__(self, a, b, ra, rb):
        self.a, self.b = vec(a), vec(b)
        self.ra, self.rb = float(ra), float(rb)

    def bounds(self):
        lo = np.minimum(self.a - self.ra, self.b - self.rb)
        hi = np.maximum(self.a + self.ra, self.b + self.rb)
        return lo, hi

    def eval(self, X, Y, Z):
        a, b, r1, r2 = self.a, self.b, self.ra, self.rb
        ba = b - a
        l2 = float(np.dot(ba, ba))
        rr = r1 - r2
        a2 = l2 - rr * rr
        if a2 <= 1e-14:  # una esfera contiene a la otra
            c, r = (a, r1) if r1 >= r2 else (b, r2)
            return np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2) - r
        il2 = 1.0 / l2
        bx, by, bz = (float(v) for v in ba)
        px, py, pz = X - float(a[0]), Y - float(a[1]), Z - float(a[2])
        y = px * bx + py * by + pz * bz
        z = y - l2
        qx, qy, qz = px * l2 - bx * y, py * l2 - by * y, pz * l2 - bz * y
        x2 = qx * qx + qy * qy + qz * qz
        y2 = y * y * l2
        z2 = z * z * l2
        k = math.copysign(1.0, rr) * rr * rr * x2
        d1 = np.sqrt(x2 + z2) * il2 - r2
        d2 = np.sqrt(x2 + y2) * il2 - r1
        d3 = (np.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
        return np.where(np.sign(z) * a2 * z2 > k, d1, np.where(np.sign(y) * a2 * y2 < k, d2, d3))


class Box(Shape):
    """Caja redondeada: centro c, semiejes half, rotación R, radio de canto rr."""

    def __init__(self, c, half, R=None, rr=0.0):
        self.c, self.h = vec(c), vec(half)
        self.R = np.eye(3) if R is None else np.asarray(R, float)
        self.rr = float(rr)
        self._c, self._R = _f(self.c), _f(self.R)

    def bounds(self):
        ext = np.abs(self.R) @ self.h
        return self.c - ext, self.c + ext

    def eval(self, X, Y, Z):
        x, y, z = to_local(X, Y, Z, self._c, self._R)
        hx, hy, hz = (float(v) - self.rr for v in self.h)
        qx, qy, qz = np.abs(x) - hx, np.abs(y) - hy, np.abs(z) - hz
        out = np.sqrt(np.maximum(qx, 0) ** 2 + np.maximum(qy, 0) ** 2 + np.maximum(qz, 0) ** 2)
        inside = np.minimum(np.maximum(qx, np.maximum(qy, qz)), 0)
        return out + inside - self.rr


class Squash(Shape):
    """Aplasta otra forma a lo largo de la dirección n (factor s < 1)."""

    def __init__(self, shape, c, n, s):
        self.s, self.c, self.n = float(s), vec(c), nrm(n)
        self.shape = shape

    def bounds(self):
        return self.shape.bounds()

    def eval(self, X, Y, Z):
        c, n, k = self.c, self.n, 1.0 / self.s - 1.0
        d = (X - c[0]) * n[0] + (Y - c[1]) * n[1] + (Z - c[2]) * n[2]
        return self.shape.eval(X + k * d * n[0], Y + k * d * n[1], Z + k * d * n[2]) * self.s


class Disp(Shape):
    """Desplaza otra forma con fn(X, Y, Z) (amplitud máxima amp)."""

    def __init__(self, shape, fn, amp):
        self.shape, self.fn, self.amp = shape, fn, float(amp)

    def bounds(self):
        lo, hi = self.shape.bounds()
        return lo - self.amp, hi + self.amp

    def eval(self, X, Y, Z):
        return self.shape.eval(X, Y, Z) + self.fn(X, Y, Z)


class Fn(Shape):
    """Forma arbitraria: función + caja envolvente."""

    def __init__(self, fn, lo, hi):
        self.fn, self.lo, self.hi = fn, vec(lo), vec(hi)

    def bounds(self):
        return self.lo, self.hi

    def eval(self, X, Y, Z):
        return self.fn(X, Y, Z)


def bezier(p0, p1, p2, n):
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 2 * vec(p0) + 2 * (1 - t) * t * vec(p1) + t * t * vec(p2)


def chain(points, radii):
    """Cadena de conos redondeados por una polilínea con radios por punto."""
    pts = np.asarray(points, float)
    rs = np.asarray(radii, float)
    return [Cone(pts[i], pts[i + 1], rs[i], rs[i + 1]) for i in range(len(pts) - 1)]


class Frame:
    """Sistema local (R con columnas = ejes locales en el mundo, t = origen).
    Permite modelar una parte en sus coordenadas y colocarla."""

    def __init__(self, R, t, s=1.0):
        self.R, self.t, self.s = np.asarray(R, float), vec(t), float(s)

    def p(self, q):
        return self.t + self.s * (self.R @ vec(q))

    def d(self, q):
        return self.R @ vec(q)

    def ell(self, c, r, Rl=None):
        return Ellipsoid(self.p(c), self.s * vec(r), self.R if Rl is None else self.R @ Rl)

    def sph(self, c, r):
        return Sphere(self.p(c), self.s * r)

    def cone(self, a, b, ra, rb):
        return Cone(self.p(a), self.p(b), self.s * ra, self.s * rb)

    def box(self, c, half, Rl=None, rr=0.0):
        return Box(self.p(c), self.s * vec(half), self.R if Rl is None else self.R @ Rl, self.s * rr)

    def chain(self, pts, radii):
        return chain([self.p(q) for q in pts], self.s * np.asarray(radii, float))


# ---------------------------------------------------------------------------
# Rejilla densa y operaciones
# ---------------------------------------------------------------------------
class Grid:
    def __init__(self, lo, hi, h, far=0.02):
        self.lo = vec(lo)
        self.h = float(h)
        self.n = (np.ceil((vec(hi) - self.lo) / self.h).astype(int) + 1)
        self.F = np.full(tuple(int(v) for v in self.n), far, F32)

    def _sub(self, lo, hi):
        i0 = np.maximum(np.floor((vec(lo) - self.lo) / self.h).astype(int), 0)
        i1 = np.minimum(np.ceil((vec(hi) - self.lo) / self.h).astype(int) + 1, self.n)
        if np.any(i1 <= i0):
            return None
        ax = [(self.lo[d] + self.h * np.arange(i0[d], i1[d])).astype(F32) for d in range(3)]
        sl = tuple(slice(int(a), int(b)) for a, b in zip(i0, i1))
        return sl, ax[0][:, None, None], ax[1][None, :, None], ax[2][None, None, :]

    def _apply(self, shapes, k, op):
        # (trofeos) se evalúa por rebanadas en x para no gastar mucha memoria
        if isinstance(shapes, Shape):
            shapes = [shapes]
        for s in shapes:
            lo, hi = s.bounds()
            m = k + 3 * self.h
            r = self._sub(lo - m, hi + m)
            if r is None:
                continue
            sl, X, Y, Z = r
            step = max(1, CHUNK // max(Y.shape[1] * Z.shape[2], 1))
            x0 = sl[0].start
            for i0 in range(0, X.shape[0], step):
                i1 = min(i0 + step, X.shape[0])
                cur = self.F[(slice(x0 + i0, x0 + i1), sl[1], sl[2])]
                d = np.broadcast_to(s.eval(X[i0:i1], Y, Z).astype(F32, copy=False), cur.shape)
                if op == 'add':
                    cur[...] = smin(cur, d, k)
                elif op == 'cut':
                    cur[...] = smax(cur, -d, k)
                elif op == 'and':
                    cur[...] = smax(cur, d, k)

    def add(self, shapes, k=0.0):
        self._apply(shapes, k, 'add')

    def cut(self, shapes, k=0.0):
        self._apply(shapes, k, 'cut')

    def intersect(self, shape, k=0.0):
        """Intersección con una forma (solo dentro de su caja; fuera no cambia nada)."""
        self._apply(shape, k, 'and')

    def clip_halfspace(self, axis, value, keep_above=True, k=0.0):
        """Intersección con un semiespacio (p. ej. espalda plana)."""
        n = int(self.n[axis])
        c = (self.lo[axis] + self.h * np.arange(n)).astype(F32)
        d = (value - c) if keep_above else (c - value)
        shape = [1, 1, 1]
        shape[axis] = n
        d = d.reshape(shape)
        step = max(1, CHUNK // max(int(self.n[1] * self.n[2]), 1))
        for i0 in range(0, int(self.n[0]), step):
            i1 = min(i0 + step, int(self.n[0]))
            cur = self.F[i0:i1]
            dd = d[i0:i1] if axis == 0 else d
            cur[...] = smax(cur, np.broadcast_to(dd, cur.shape), k)

    # --- muestreo trilineal (para AO, normales...) ---
    def sample(self, P):
        g = (np.asarray(P, float) - self.lo) / self.h
        i = np.clip(np.floor(g).astype(np.int64), 0, self.n - 2)
        f = np.clip(g - i, 0.0, 1.0)
        out = np.zeros(len(P))
        for dx in (0, 1):
            wx = f[:, 0] if dx else 1 - f[:, 0]
            for dy in (0, 1):
                wy = f[:, 1] if dy else 1 - f[:, 1]
                for dz in (0, 1):
                    wz = f[:, 2] if dz else 1 - f[:, 2]
                    out += wx * wy * wz * self.F[i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz]
        return out

    def normals(self, P):
        e = self.h
        g = np.zeros((len(P), 3))
        for a in range(3):
            o = np.zeros(3)
            o[a] = e
            g[:, a] = self.sample(P + o) - self.sample(P - o)
        return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)

    def ao(self, P, N, dists=(0.0006, 0.0012, 0.0022, 0.0036, 0.0055), fall=0.8):
        """Oclusión ambiental aproximada a partir del campo (1 = abierto)."""
        occ, w, ws = 0.0, 1.0, 0.0
        for d in dists:
            s = self.sample(P + N * d)
            occ = occ + w * np.clip((d - s) / d, 0.0, 1.0)
            ws += w
            w *= fall
        return 1.0 - occ / ws

    # --- extracción de la malla ---
    def mesh(self):
        return surface_nets(self.F, self.lo, self.h)


def surface_nets(F, origin, h):
    """Isosuperficie F=0 con 'naive surface nets': un vértice por celda activa,
    un quad por arista de la rejilla que cambia de signo. Devuelve (verts, quads)
    con quads orientados hacia fuera (F > 0)."""
    nx, ny, nz = F.shape
    s = F < 0
    cnt = np.zeros((nx - 1, ny - 1, nz - 1), np.uint8)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                cnt += s[dx:nx - 1 + dx, dy:ny - 1 + dy, dz:nz - 1 + dz]
    act = (cnt > 0) & (cnt < 8)
    del cnt
    I, J, K = np.nonzero(act)
    del act
    cy, cz = ny - 1, nz - 1
    lin = (I.astype(np.int64) * cy + J) * cz + K

    # posición del vértice: media de los cruces por las 12 aristas de la celda
    corners = [(dx, dy, dz) for dx in (0, 1) for dy in (0, 1) for dz in (0, 1)]
    vals = np.stack([F[I + a, J + b, K + c] for (a, b, c) in corners], 1).astype(np.float64)
    off = np.array(corners, np.float64)
    edges = [(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7),
             (0, 4), (1, 5), (2, 6), (3, 7)]
    acc = np.zeros((len(I), 3))
    num = np.zeros(len(I))
    for a, b in edges:
        va, vb = vals[:, a], vals[:, b]
        m = (va < 0) != (vb < 0)
        t = va[m] / (va[m] - vb[m])
        acc[m] += off[a] + t[:, None] * (off[b] - off[a])
        num[m] += 1
    verts = (np.stack([I, J, K], 1) + acc / np.maximum(num, 1)[:, None]) * h + origin
    del vals

    def cell(i, j, k):
        return np.searchsorted(lin, (i.astype(np.int64) * cy + j) * cz + k)

    quads = []
    # aristas en x: celdas (i, j-1..j, k-1..k); orden (y-,z-),(y+,z-),(y+,z+),(y-,z+) -> normal +x
    e = s[:-1, :, :] != s[1:, :, :]
    e[:, 0, :] = e[:, -1, :] = False
    e[:, :, 0] = e[:, :, -1] = False
    i, j, k = np.nonzero(e)
    q = np.stack([cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k)], 1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    # aristas en y: ejes cíclicos (z, x)
    e = s[:, :-1, :] != s[:, 1:, :]
    e[0, :, :] = e[-1, :, :] = False
    e[:, :, 0] = e[:, :, -1] = False
    i, j, k = np.nonzero(e)
    q = np.stack([cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1)], 1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    # aristas en z: ejes cíclicos (x, y)
    e = s[:, :, :-1] != s[:, :, 1:]
    e[0, :, :] = e[-1, :, :] = False
    e[:, 0, :] = e[:, -1, :] = False
    i, j, k = np.nonzero(e)
    q = np.stack([cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k)], 1)
    flip = ~s[i, j, k]
    q[flip] = q[flip][:, ::-1]
    quads.append(q)
    return verts, np.concatenate(quads, 0)


def signed_volume(verts, quads):
    """Volumen con signo (positivo si las caras miran hacia fuera)."""
    v = verts
    t1 = quads[:, [0, 1, 2]]
    t2 = quads[:, [0, 2, 3]]
    vol = 0.0
    for t in (t1, t2):
        a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
        vol += np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6.0
    return vol
