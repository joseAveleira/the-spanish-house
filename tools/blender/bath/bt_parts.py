# Piezas con islas UV para atlas empaquetados: rejillas cuyas filas se reparten en islas
# (GridIslands) y piezas planas extruidas con chaflán redondeado (Plate). Las islas de una pieza
# comparten vértices (normales continuas); solo cambian las UV por esquina.
import math

import numpy as np

import bt_util as U


def _ring_arclen(Q, closed):
    Qc = np.concatenate([Q, Q[:, :1]], 1) if closed else Q
    seg = np.linalg.norm(np.diff(Qc, axis=1), axis=2).mean(0)
    return np.r_[0.0, np.cumsum(seg)]


class GridIslands:
    """Rejilla R x C (columnas = vuelta, cerrada si closed). segs = [(fila0, fila1, modo)]:
    'strip' (u = vuelta, v = perfil), 'strip_t' (u = perfil, v = vuelta) o 'planar' (proyección
    sobre los ejes planar_axes). tags: entero o función(r, c)."""

    def __init__(self, name, P, segs, tag=0, ex=None, closed=True, flip=False, planar_axes=None, scale=1.0):
        self.name, self.P, self.segs, self.tag, self.ex = name, np.asarray(P, np.float64), segs, tag, ex
        self.closed, self.flip = closed, flip
        self.axes = planar_axes or (np.array([1.0, 0, 0]), np.array([0, 0, -1.0]))
        self.isl = []
        for r0, r1, mode in segs:
            Q = self.P[r0:r1 + 1]
            if mode == 'planar':
                eu, ev = self.axes
                uv = np.stack([Q @ eu, Q @ ev], -1).reshape(-1, 2)
                lo, hi = uv.min(0), uv.max(0)
                self.isl.append({'mode': mode, 'lo': lo, 'span': np.maximum(hi - lo, 1e-6),
                                 'size': tuple(np.maximum(hi - lo, 1e-4) * scale)})
            else:
                ring = _ring_arclen(Q, closed)
                prof = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=2).mean(1))]
                w, h = ring[-1], max(prof[-1], 1e-4)
                size = (w, h) if mode == 'strip' else (h, w)
                self.isl.append({'mode': mode, 'cf': ring / max(ring[-1], 1e-12), 'vf': prof / h,
                                 'size': (size[0] * scale, size[1] * scale)})

    def sizes(self):
        return [i['size'] for i in self.isl]

    def emit(self, mb, rects, mat=0):
        P = self.P
        R, C = P.shape[:2]
        nc = C + 1 if self.closed else C
        Pc = np.concatenate([P, P[:, :1]], 1) if self.closed else P
        UVs = []
        for (r0, r1, mode), isl, rect in zip(self.segs, self.isl, rects):
            u0, v0, u1, v1 = rect
            UV = np.zeros((R, nc, 2))
            if mode == 'planar':
                eu, ev = self.axes
                loc = (np.stack([Pc @ eu, Pc @ ev], -1) - isl['lo']) / isl['span']
                UV[..., 0] = u0 + (u1 - u0) * loc[..., 0]
                UV[..., 1] = v0 + (v1 - v0) * loc[..., 1]
            else:
                vf = np.zeros(R)
                vf[r0:r1 + 1] = isl['vf']
                cf = isl['cf']
                if mode == 'strip':
                    UV[..., 0] = u0 + (u1 - u0) * cf[None, :]
                    UV[..., 1] = v0 + (v1 - v0) * vf[:, None]
                else:
                    UV[..., 0] = u0 + (u1 - u0) * vf[:, None]
                    UV[..., 1] = v0 + (v1 - v0) * cf[None, :]
            UVs.append(UV)
        seg_of_row = {}
        for k, (r0, r1, _) in enumerate(self.segs):
            for r in range(r0, r1):
                seg_of_row[r] = k
        ex = self.ex if self.ex is not None else np.zeros((R, C, mb.n_extra))
        start = len(mb.faces)
        ids = mb.grid(P, lambda r: UVs[seg_of_row.get(r, 0)], closed=self.closed, mat=mat, tag=self.tag, EX=ex,
                      skip=lambda r, c: r not in seg_of_row)
        if self.flip:
            mb.flip_from(start)
        return ids


def _loop_normals(L):
    """Normal 2D a la derecha del sentido de recorrido (hacia fuera si el lazo es antihorario
    y es el exterior) y factor de inglete."""
    d1 = L - np.roll(L, 1, 0)
    d2 = np.roll(L, -1, 0) - L
    n1 = U.normalize(np.stack([d1[:, 1], -d1[:, 0]], 1))
    n2 = U.normalize(np.stack([d2[:, 1], -d2[:, 0]], 1))
    m = U.normalize(n1 + n2)
    cosh = np.clip(np.sum(m * n1, 1), 0.55, 1.0)
    return m, 1.0 / cosh


def signed_area(L):
    x, y = L[:, 0], L[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


class Plate:
    """Pieza plana extruida: contorno 2D (u, v) con agujeros, grosor t (número o t(u, v)) centrado
    en el plano, aristas redondeadas de radio 'bevel' (seg tramos por lado). Punto 3D =
    o + u eu + v ev + w en (en = eu x ev hacia la cara delantera). Islas: cara delantera, trasera
    y cantos troceados en tiras de como mucho 'chunk' metros."""

    def __init__(self, name, outer, holes, thick, bevel, frame, tag=0, seg=2, chunk=0.2, tags=None):
        from mathutils import Vector, geometry
        self.name, self.tag, self.tags, self.seg = name, tag, tags or {}, seg
        o, eu, ev, en = [np.asarray(a, np.float64) for a in frame]
        self.frame = (o, eu, ev, en)
        loops = [np.asarray(outer, np.float64)] + [np.asarray(h, np.float64) for h in (holes or [])]
        fixed = []
        for k, L in enumerate(loops):
            a = signed_area(L)
            if (k == 0 and a < 0) or (k > 0 and a > 0):
                L = L[::-1]           # exterior antihorario / agujeros horarios: derecha = fuera del material
            fixed.append(L)
        self.loops = fixed
        tfun = thick if callable(thick) else (lambda u, v, t=thick: np.full(np.shape(u), float(t)))
        self.rings, self.inset, self.outdir = [], [], []
        for L in fixed:
            m, mit = _loop_normals(L)
            t = tfun(L[:, 0], L[:, 1])
            K = []
            for side in (1, -1):
                angs = np.linspace(0, np.pi / 2, seg + 1)
                if side < 0:
                    angs = angs[::-1]
                for a in angs:
                    off = -bevel + bevel * np.sin(a)
                    w = side * (t / 2 - bevel + bevel * np.cos(a))
                    p2 = L + (off * mit)[:, None] * m
                    K.append(o[None, :] + p2[:, :1] * eu[None, :] + p2[:, 1:2] * ev[None, :] + w[:, None] * en[None, :])
            self.rings.append(np.stack(K))
            self.inset.append(L - (bevel * mit)[:, None] * m)
            self.outdir.append(m[:, :1] * eu[None, :] + m[:, 1:2] * ev[None, :])
        tris = geometry.tessellate_polygon([[Vector((p[0], p[1], 0.0)) for p in L] for L in self.inset])
        self.face_tris = [tuple(int(i) for i in t) for t in tris]
        allin = np.concatenate(self.inset)
        lo, hi = allin.min(0), allin.max(0)
        self.flat_lo, self.flat_span = lo, np.maximum(hi - lo, 1e-6)
        self.isl = [tuple(hi - lo), tuple(hi - lo)]
        self.chunks = []
        for k, R in enumerate(self.rings):
            n = R.shape[1]
            per = np.linalg.norm(np.diff(np.concatenate([R, R[:, :1]], 1), axis=1), axis=2).mean(0)
            s = np.r_[0.0, np.cumsum(per)]
            prof = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(R, axis=0), axis=2).mean(1))]
            nchunk = max(1, int(math.ceil(s[-1] / chunk)))
            bounds = np.searchsorted(s, np.linspace(0, s[-1], nchunk + 1))
            bounds[0], bounds[-1] = 0, n
            for c in range(nchunk):
                i0, i1 = int(bounds[c]), int(bounds[c + 1])
                if i1 > i0:
                    self.chunks.append((k, i0, i1, s, prof))
                    self.isl.append((s[i1] - s[i0], prof[-1]))

    def sizes(self):
        return list(self.isl)

    def emit(self, mb, rects, mat=0):
        o, eu, ev, en = self.frame
        nE = mb.n_extra
        zex = (lambda k: np.zeros((k, nE))) if nE else (lambda k: None)
        rid = []
        for R in self.rings:
            K, n = R.shape[:2]
            rid.append(mb.verts(R.reshape(-1, 3)).reshape(K, n))
        # caras planas con vértices propios: su normal no se mezcla con la del chaflán
        front_ids = mb.verts(np.concatenate([R[0] for R in self.rings]))
        back_ids = mb.verts(np.concatenate([R[-1] for R in self.rings]))
        V = mb.positions()
        allin = np.concatenate(self.inset)
        loc = (allin - self.flat_lo) / self.flat_span
        for rect, ids, back in ((rects[0], front_ids, False), (rects[1], back_ids, True)):
            u0, v0, u1, v1 = rect
            uu = 1 - loc[:, 0] if back else loc[:, 0]
            uv = np.stack([u0 + (u1 - u0) * uu, v0 + (v1 - v0) * loc[:, 1]], 1)
            want = -en if back else en
            for t in self.face_tris:
                f = [int(ids[i]) for i in t]
                fu = [uv[i] for i in t]
                p = V[f]
                if np.dot(np.cross(p[1] - p[0], p[2] - p[0]), want) < 0:
                    f, fu = f[::-1], fu[::-1]
                mb.face(f, fu, mat, self.tags.get('back' if back else 'front', self.tag), zex(3))
        for (k, i0, i1, s, prof), rect in zip(self.chunks, rects[2:]):
            ids = rid[k]
            K, n = ids.shape
            u0, v0, u1, v1 = rect
            span = max(s[i1] - s[i0], 1e-9)
            for r in range(K - 1):
                va, vb = prof[r] / prof[-1], prof[r + 1] / prof[-1]
                for i in range(i0, i1):
                    j = (i + 1) % n
                    su, sj = (s[i] - s[i0]) / span, (s[i + 1] - s[i0]) / span
                    f = [int(ids[r, i]), int(ids[r, j]), int(ids[r + 1, j]), int(ids[r + 1, i])]
                    fu = [(u0 + (u1 - u0) * su, v0 + (v1 - v0) * va), (u0 + (u1 - u0) * sj, v0 + (v1 - v0) * va),
                          (u0 + (u1 - u0) * sj, v0 + (v1 - v0) * vb), (u0 + (u1 - u0) * su, v0 + (v1 - v0) * vb)]
                    p = V[f]
                    nrm = np.cross(p[1] - p[0], p[2] - p[0]) + np.cross(p[2] - p[0], p[3] - p[0])
                    want = self.outdir[k][i] + self.outdir[k][j]
                    if np.dot(nrm, want) < 0:
                        f, fu = f[::-1], fu[::-1]
                    mb.face(f, fu, mat, self.tags.get('edge', self.tag), zex(4))


def pack_parts(parts, tex, pad_px=4):
    """Empaqueta las islas de varias piezas y devuelve (rects por pieza, densidad px/m)."""
    sizes, owner = [], []
    for pi, p in enumerate(parts):
        for s in p.sizes():
            sizes.append(s)
            owner.append(pi)
    rects, dens = U.pack_islands(sizes, pad_px=pad_px, tex=tex)
    out = [[] for _ in parts]
    for r, pi in zip(rects, owner):
        out[pi].append(r)
    return out, dens


def emit_all(parts, rects, mb_of, mat_of=None):
    """Emite cada pieza en su MeshB (mb_of(pieza) -> MeshB)."""
    for p, r in zip(parts, rects):
        p.emit(mb_of(p), r, (mat_of(p) if mat_of else 0))


def rounded_rect(hx, hz, rc, n_corner=4, n_side=(3, 2)):
    """Rectángulo redondeado en planta (x, z) centrado en 0, sentido antihorario visto desde +Y
    (de +X hacia +Z). Devuelve (n, 2)."""
    pts = []
    corners = [((hx - rc, hz - rc), 0), ((-hx + rc, hz - rc), 90), ((-hx + rc, -hz + rc), 180), ((hx - rc, -hz + rc), 270)]
    sides = [n_side[1], n_side[0], n_side[1], n_side[0]]
    for k, ((cx, cz), a0) in enumerate(corners):
        for i in range(n_corner + 1):
            a = math.radians(a0 + 90.0 * i / n_corner)
            pts.append((cx + rc * math.cos(a), cz + rc * math.sin(a)))
        nxt = corners[(k + 1) % 4]
        a_end = math.radians(a0 + 90)
        p0 = np.array([cx + rc * math.cos(a_end), cz + rc * math.sin(a_end)])
        a1 = math.radians(nxt[1])
        p1 = np.array([nxt[0][0] + rc * math.cos(a1), nxt[0][1] + rc * math.sin(a1)])
        for i in range(1, sides[k]):
            t = i / sides[k]
            pts.append(tuple(p0 * (1 - t) + p1 * t))
    return np.array(pts)
