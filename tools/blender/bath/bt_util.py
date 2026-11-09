# Utilidades del generador del baño: ejes, mallas con UV por esquina, tornos, tubos,
# extrusión de contornos, ruido, rasterizado en UV, imágenes, materiales y lectura de GLB.
# Toda la geometría se calcula en ejes glTF (X derecha, Y arriba, +Z al frente, metros);
# solo al crear el objeto de Blender se pasa a sus ejes (Z arriba).
import json
import math
import os
import struct

import bpy
import numpy as np

# ------------------------------------------------------------------ ejes y matemáticas


def gl2bl(P):
    P = np.asarray(P, np.float64)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], -1)


def bl2gl(P):
    P = np.asarray(P, np.float64)
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)


def smoothstep(e0, e1, x):
    """Rampa suave; vale también con e0 > e1 (rampa descendente)."""
    t = np.clip((np.asarray(x, np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def normalize(v, axis=-1):
    v = np.asarray(v, np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-12)


def catmull(points, samples):
    """Curva Catmull-Rom que pasa por los puntos (muestreo uniforme por tramo)."""
    P = np.asarray(points, np.float64)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    nseg = len(P) - 3
    for t in np.linspace(0, nseg, samples):
        i = min(int(t), nseg - 1)
        u = t - i
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return np.array(out)


def arclen(P):
    P = np.asarray(P, np.float64)
    return np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]


def resample(P, n):
    """Remuestrea una polilínea con n puntos equiespaciados por longitud."""
    P = np.asarray(P, np.float64)
    s = arclen(P)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, P[:, i]) for i in range(P.shape[1])], axis=1)


def frames(path, up=(0.0, 1.0, 0.0)):
    """Tangente y marco de transporte paralelo a lo largo de una polilínea."""
    P = np.asarray(path, np.float64)
    T = normalize(np.gradient(P, axis=0))
    up = np.asarray(up, np.float64)
    n0 = up - T[0] * np.dot(up, T[0])
    if np.linalg.norm(n0) < 1e-6:
        alt = np.array([1.0, 0.0, 0.0]) if abs(T[0][0]) < 0.9 else np.array([0.0, 0.0, 1.0])
        n0 = alt - T[0] * np.dot(alt, T[0])
    N = np.empty_like(P)
    N[0] = n0 / np.linalg.norm(n0)
    for i in range(1, len(P)):
        v = N[i - 1] - T[i] * np.dot(N[i - 1], T[i])
        N[i] = v / max(np.linalg.norm(v), 1e-12)
    B = np.cross(T, N)
    return T, N, B


# ------------------------------------------------------------------ ruido (como en la muñeca)

_MASK = np.uint64(0xFFFFFFFF)


def _hash(ix, iy, iz, seed=0):
    """Hash entero -> [0,1). Admite enteros negativos."""
    h = (ix.astype(np.int64).astype(np.uint64) * np.uint64(73856093)) \
        ^ (iy.astype(np.int64).astype(np.uint64) * np.uint64(19349663)) \
        ^ (iz.astype(np.int64).astype(np.uint64) * np.uint64(83492791)) \
        ^ np.uint64((seed * 2654435761) & 0xFFFFFFFF)
    h = h & _MASK
    h = ((h ^ (h >> np.uint64(15))) * np.uint64(2246822519)) & _MASK
    h = ((h ^ (h >> np.uint64(13))) * np.uint64(3266489917)) & _MASK
    h = h ^ (h >> np.uint64(16))
    return (h & np.uint64(0xFFFFFF)).astype(np.float64) / 16777216.0


def _fade(f):
    return f * f * f * (f * (f * 6.0 - 15.0) + 10.0)


def vnoise3(p, seed=0):
    """Ruido de valor 3D suave en [0,1]. p: (N,3)."""
    p = np.asarray(p, np.float64)
    i = np.floor(p)
    w = _fade(p - i)
    i = i.astype(np.int64)
    res = np.zeros(len(p))
    for dx in (0, 1):
        wx = w[:, 0] if dx else 1.0 - w[:, 0]
        for dy in (0, 1):
            wy = w[:, 1] if dy else 1.0 - w[:, 1]
            for dz in (0, 1):
                wz = w[:, 2] if dz else 1.0 - w[:, 2]
                res += _hash(i[:, 0] + dx, i[:, 1] + dy, i[:, 2] + dz, seed) * wx * wy * wz
    return res


def fbm3(p, octaves=4, seed=0, gain=0.5):
    p = np.asarray(p, np.float64)
    amp, tot, s = 1.0, 0.0, 0.0
    for o in range(octaves):
        s = s + amp * vnoise3(p * (2.0 ** o), seed + 17 * o)
        tot += amp
        amp *= gain
    return s / tot


def voronoi3(p, cell, seed=0):
    """Voronoi 3D: (F1, F2 - F1) en metros. F2-F1 pequeño = cerca de un borde de celda."""
    q = np.asarray(p, np.float64) / cell
    base = np.floor(q).astype(np.int64)
    f1 = np.full(len(q), 1e9)
    f2 = np.full(len(q), 1e9)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = base + np.array([dx, dy, dz])
                jit = np.stack([_hash(c[:, 0], c[:, 1], c[:, 2], seed + k) for k in range(3)], axis=1)
                d = np.linalg.norm(q - (c + jit), axis=1)
                f2 = np.where(d < f1, f1, np.minimum(f2, d))
                f1 = np.minimum(f1, d)
    return f1 * cell, (f2 - f1) * cell


def seg_near3(Q, pts, maxd=None):
    """Punto más cercano de una polilínea 3D para cada Q (N,3): distancia, parámetro de arco
    normalizado t, punto cercano y tangente del tramo. Con maxd solo calcula los puntos dentro de
    la caja de la polilínea ampliada (el resto: distancia 1e9)."""
    pts = np.asarray(pts, np.float64)
    n = len(Q)
    best = np.full(n, 1e9)
    tbest = np.zeros(n)
    near = np.zeros((n, 3))
    tang = np.zeros((n, 3))
    if maxd is not None:
        lo, hi = pts.min(0) - maxd, pts.max(0) + maxd
        sel = np.nonzero(np.all((Q >= lo) & (Q <= hi), axis=1))[0]
    else:
        sel = np.arange(n)
    if len(sel) == 0:
        return best, tbest, near, tang
    Qs = Q[sel]
    lens = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    tot = max(lens.sum(), 1e-12)
    b_s = np.full(len(sel), 1e9)
    t_s = np.zeros(len(sel))
    q_s = np.zeros((len(sel), 3))
    g_s = np.zeros((len(sel), 3))
    acc = 0.0
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        ab = b - a
        t = np.clip(((Qs - a) @ ab) / max(ab @ ab, 1e-18), 0, 1)
        q = a + t[:, None] * ab
        d = np.linalg.norm(Qs - q, axis=1)
        m = d < b_s
        b_s = np.where(m, d, b_s)
        t_s = np.where(m, (acc + t * lens[i]) / tot, t_s)
        q_s[m] = q[m]
        g_s[m] = ab / max(lens[i], 1e-12)
        acc += lens[i]
    best[sel], tbest[sel], near[sel], tang[sel] = b_s, t_s, q_s, g_s
    return best, tbest, near, tang


def seg_dist3(Q, pts, maxd=None):
    """Distancia mínima de Q (N,3) a una polilínea 3D y parámetro de arco normalizado."""
    d, t, _, _ = seg_near3(Q, pts, maxd)
    return d, t


# ------------------------------------------------------------------ mallas


class MeshB:
    """Acumula una malla: vértices glTF, caras con UV por esquina, material, etiqueta
    por cara y atributos extra por esquina (para pintar las texturas)."""

    def __init__(self, n_extra=0):
        self.V = []
        self.n = 0
        self.faces, self.uvs, self.mats, self.tags, self.ex = [], [], [], [], []
        self.n_extra = n_extra

    def verts(self, V):
        V = np.asarray(V, np.float64).reshape(-1, 3)
        base = self.n
        self.V.append(V)
        self.n += len(V)
        return base + np.arange(len(V))

    def face(self, idx, uv, mat=0, tag=0, ex=None):
        idx = [int(i) for i in idx]
        uv = np.asarray(uv, np.float64).reshape(len(idx), 2)
        self.faces.append(idx)
        self.uvs.append(uv)
        self.mats.append(int(mat))
        self.tags.append(int(tag))
        if self.n_extra:
            e = np.zeros((len(idx), self.n_extra)) if ex is None else np.asarray(ex, np.float64).reshape(len(idx), -1)
            self.ex.append(e)

    def positions(self):
        return np.concatenate(self.V) if self.V else np.zeros((0, 3))

    def tris(self):
        return sum(len(f) - 2 for f in self.faces)

    def grid(self, P, UV, closed=False, mat=0, tag=None, EX=None, skip=None):
        """Rejilla R x C (P: (R,C,3)). UV: (R, C(+1 si cerrada), 2), con la columna extra de
        costura, o función(fila_de_cara) -> ese array (islas distintas por tramos de filas).
        tag: entero o función(r, c). EX: (R,C,E). skip(r, c) -> True omite la cara.
        Caras (r,c),(r,c+1),(r+1,c+1),(r+1,c). Devuelve la matriz de índices (R,C)."""
        P = np.asarray(P, np.float64)
        R, C = P.shape[:2]
        ids = self.verts(P.reshape(-1, 3)).reshape(R, C)
        cc = C if closed else C - 1
        for r in range(R - 1):
            UVr = UV(r) if callable(UV) else UV
            for c in range(cc):
                if skip is not None and skip(r, c):
                    continue
                c1 = (c + 1) % C
                idx = (ids[r, c], ids[r, c1], ids[r + 1, c1], ids[r + 1, c])
                uv = (UVr[r, c], UVr[r, c + 1], UVr[r + 1, c + 1], UVr[r + 1, c])
                tg = tag(r, c) if callable(tag) else (tag or 0)
                ex = None
                if EX is not None:
                    ex = (EX[r, c], EX[r, c1], EX[r + 1, c1], EX[r + 1, c])
                self.face(idx, uv, mat, tg, ex)
        return ids

    def flip_from(self, start):
        """Invierte el sentido de las caras [start:] (normales al otro lado)."""
        for i in range(start, len(self.faces)):
            self.faces[i] = self.faces[i][::-1]
            self.uvs[i] = self.uvs[i][::-1]
            if self.n_extra:
                self.ex[i] = self.ex[i][::-1]

    def orient_all(self, start, want_fn):
        """Invierte las caras [start:] si la mayoría no mira hacia want_fn(centro)->vector."""
        V = self.positions()
        score = 0.0
        for f in self.faces[start:]:
            p = V[f]
            n = np.cross(p[1] - p[0], p[2] - p[0])
            if len(f) == 4:
                n = n + np.cross(p[2] - p[0], p[3] - p[0])
            score += float(np.dot(n, want_fn(p.mean(0))))
        if score < 0:
            for i in range(start, len(self.faces)):
                self.faces[i] = self.faces[i][::-1]
                self.uvs[i] = self.uvs[i][::-1]
                if self.n_extra:
                    self.ex[i] = self.ex[i][::-1]


def lathe_pts(profile, n, center=(0.0, 0.0, 0.0), sx=1.0, sz=1.0, theta0=0.0):
    """Torno alrededor de Y: profile [(r, y)] -> (R, n, 3). Ángulo medido desde +X hacia +Z."""
    prof = np.asarray(profile, np.float64)
    th = theta0 + 2 * np.pi * np.arange(n) / n
    cx, cy, cz = center
    X = cx + sx * prof[:, None, 0] * np.cos(th)[None, :]
    Z = cz + sz * prof[:, None, 0] * np.sin(th)[None, :]
    Y = cy + np.repeat(prof[:, None, 1], n, axis=1)
    return np.stack([X, Y, Z], -1)


def tube_pts(path, radius, sides, up=(0.0, 1.0, 0.0), phase=0.0):
    """Anillos de un tubo a lo largo de path: (M, sides, 3)."""
    P = np.asarray(path, np.float64)
    R = np.broadcast_to(np.asarray(radius, np.float64), (len(P),))
    T, N, B = frames(P, up)
    ph = phase + 2 * np.pi * np.arange(sides) / sides
    return P[:, None, :] + R[:, None, None] * (np.cos(ph)[None, :, None] * N[:, None, :]
                                                + np.sin(ph)[None, :, None] * B[:, None, :])


def rect_uv(R, C, rect, closed=False, v_of_row=None, u_of_col=None):
    """UV de una rejilla dentro de un rectángulo (u0, v0, u1, v1). Si closed, añade la columna
    de costura (C+1). v_of_row / u_of_col: fracciones 0..1 por fila / columna."""
    u0, v0, u1, v1 = rect
    nc = C + 1 if closed else C
    uf = np.linspace(0, 1, nc) if u_of_col is None else np.asarray(u_of_col, np.float64)
    vf = np.linspace(0, 1, R) if v_of_row is None else np.asarray(v_of_row, np.float64)
    U = u0 + (u1 - u0) * uf
    V = v0 + (v1 - v0) * vf
    return np.stack(np.meshgrid(U, V), -1)          # (R, nc, 2)


def arc_frac_rows(P):
    """Fracción de longitud de arco media por fila de una rejilla (R, C, 3)."""
    seg = np.linalg.norm(np.diff(P, axis=0), axis=2).mean(axis=1)
    s = np.r_[0.0, np.cumsum(seg)]
    return s / max(s[-1], 1e-12), s[-1]


def fan_cap(mb, ring_ids, center_pt, uv_ring, uv_center, mat=0, tag=0, ex_ring=None, ex_c=None):
    """Tapa en abanico: anillo (índices) + vértice central."""
    c = mb.verts([center_pt])[0]
    n = len(ring_ids)
    for i in range(n):
        j = (i + 1) % n
        ex = None
        if mb.n_extra:
            ex = (ex_ring[i] if ex_ring is not None else np.zeros(mb.n_extra),
                  ex_ring[j] if ex_ring is not None else np.zeros(mb.n_extra),
                  ex_c if ex_c is not None else np.zeros(mb.n_extra))
        mb.face((ring_ids[i], ring_ids[j], c), (uv_ring[i], uv_ring[j], uv_center), mat, tag, ex)
    return c


# ------------------------------------------------------------------ empaquetado de islas UV


def pack_islands(sizes, pad_px=4, tex=512):
    """Empaqueta rectángulos (ancho_m, alto_m) en [0,1]² por estanterías conservando la
    proporción. Devuelve [(u0, v0, u1, v1)] y la densidad (px/m)."""
    sizes = [(max(w, 1e-4), max(h, 1e-4)) for w, h in sizes]
    order = sorted(range(len(sizes)), key=lambda i: -sizes[i][1])
    pad = pad_px / tex

    def attempt(s):
        rects = [None] * len(sizes)
        x = y = shelf_h = 0.0
        for i in order:
            w, h = sizes[i][0] * s, sizes[i][1] * s
            if w + 2 * pad > 1.0:
                return None
            if x + w + 2 * pad > 1.0:
                x = 0.0
                y += shelf_h
                shelf_h = 0.0
            if y + h + 2 * pad > 1.0:
                return None
            rects[i] = (x + pad, y + pad, x + pad + w, y + pad + h)
            x += w + 2 * pad
            shelf_h = max(shelf_h, h + 2 * pad)
        return rects

    lo, hi = 0.1, 1e4
    best = None
    for _ in range(40):
        mid = math.sqrt(lo * hi)
        r = attempt(mid)
        if r is None:
            hi = mid
        else:
            lo, best = mid, r
    return best, lo * tex


# ------------------------------------------------------------------ objetos de Blender

EXTRA = {}   # nombre de objeto -> (etiquetas por polígono, extras por esquina)


def make_object(name, mb, materials, origin=(0.0, 0.0, 0.0), parent=None, sharp_deg=None, smooth=True):
    """Crea el objeto. 'origin' (glTF) es el pivote y queda como traslación del nodo."""
    V = mb.positions() - np.asarray(origin, np.float64)[None, :]
    me = bpy.data.meshes.new(name)
    me.from_pydata(gl2bl(V).tolist(), [], mb.faces)
    npoly = len(me.polygons)
    me.validate(clean_customdata=False)
    if len(me.polygons) != npoly:
        raise RuntimeError(f'{name}: validate() cambió las caras {npoly} -> {len(me.polygons)}')
    uvl = me.uv_layers.new(name='UVMap')
    uv = np.concatenate(mb.uvs).astype(np.float32)
    uvl.data.foreach_set('uv', uv.ravel())
    for m in materials:
        me.materials.append(m)
    me.polygons.foreach_set('material_index', np.asarray(mb.mats, np.int32))
    if smooth:
        me.shade_smooth()
    if sharp_deg is not None:
        try:
            me.set_sharp_from_angle(angle=math.radians(sharp_deg))
        except Exception as e:  # API antigua
            print('[aviso] set_sharp_from_angle:', e)
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.location = tuple(gl2bl(np.asarray(origin, np.float64)))
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    ex = np.concatenate(mb.ex) if mb.n_extra else None
    EXTRA[name] = (np.asarray(mb.tags, np.int32), ex)
    return ob


def make_empty(name, pos=(0, 0, 0), parent=None):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'PLAIN_AXES'
    ob.empty_display_size = 0.05
    ob.location = tuple(gl2bl(np.asarray(pos, np.float64)))
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def surface_tris(objs):
    """Triángulos de varios objetos para rasterizar en UV: uv (T,3,2), pos/nrm glTF mundo
    (T,3,3), etiqueta (T,), extras (T,3,E) o None, índice de objeto (T,)."""
    out = {'uv': [], 'pos': [], 'nrm': [], 'tag': [], 'ex': [], 'obj': []}
    for oi, ob in enumerate(objs):
        me = ob.data
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        lt = np.empty(nt * 3, np.int64)
        me.loop_triangles.foreach_get('loops', lt)
        pi = np.empty(nt, np.int64)
        me.loop_triangles.foreach_get('polygon_index', pi)
        lv = np.empty(len(me.loops), np.int64)
        me.loops.foreach_get('vertex_index', lv)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        co = co.reshape(-1, 3)
        M = np.array(ob.matrix_world)
        co = co @ M[:3, :3].T + M[:3, 3]
        uv = np.empty(len(me.loops) * 2, np.float32)
        me.uv_layers.active.data.foreach_get('uv', uv)
        uv = uv.reshape(-1, 2).astype(np.float64)
        cn = np.empty(len(me.loops) * 3, np.float32)
        me.corner_normals.foreach_get('vector', cn)
        cn = cn.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T
        L = lt.reshape(-1, 3)
        out['uv'].append(uv[L])
        out['pos'].append(bl2gl(co[lv[L]]))
        out['nrm'].append(normalize(bl2gl(cn[L])))
        tags, ex = EXTRA.get(ob.name, (None, None))
        out['tag'].append(tags[pi] if tags is not None else np.zeros(nt, np.int32))
        out['ex'].append(ex[L] if ex is not None else None)
        out['obj'].append(np.full(nt, oi, np.int32))
    res = {k: np.concatenate(out[k]) for k in ('uv', 'pos', 'nrm', 'tag', 'obj')}
    if all(e is not None for e in out['ex']):
        res['ex'] = np.concatenate(out['ex'])
    else:
        res['ex'] = None
    return res


# ------------------------------------------------------------------ rasterizado en UV


def rasterize(tris, size, dilate=8):
    """Rasteriza los triángulos en el espacio UV (fila 0 = v 0). Devuelve mapas por texel:
    pos, nrm, ex (interpolados), tag y obj (enteros), cov (cubierto antes de dilatar)."""
    H = W = size
    uv = tris['uv'] * size - 0.5
    T = len(uv)
    attrs = [tris['pos'], tris['nrm']]
    if tris['ex'] is not None:
        attrs.append(tris['ex'])
    A = np.concatenate(attrs, axis=2)                  # (T, 3, C)
    Cn = A.shape[2]
    out = np.zeros((H, W, Cn))
    tag = np.full((H, W), -1, np.int32)
    obj = np.full((H, W), -1, np.int32)
    cov = np.zeros((H, W), bool)
    eps = 1e-7
    for t in range(T):
        (x0, y0), (x1, y1), (x2, y2) = uv[t]
        xmin = max(int(math.floor(min(x0, x1, x2))), 0)
        xmax = min(int(math.ceil(max(x0, x1, x2))), W - 1)
        ymin = max(int(math.floor(min(y0, y1, y2))), 0)
        ymax = min(int(math.ceil(max(y0, y1, y2))), H - 1)
        if xmax < xmin or ymax < ymin:
            continue
        d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
        if abs(d) < 1e-14:
            continue
        X, Y = np.meshgrid(np.arange(xmin, xmax + 1, dtype=np.float64), np.arange(ymin, ymax + 1, dtype=np.float64))
        l0 = ((y1 - y2) * (X - x2) + (x2 - x1) * (Y - y2)) / d
        l1 = ((y2 - y0) * (X - x2) + (x0 - x2) * (Y - y2)) / d
        l2 = 1.0 - l0 - l1
        ins = (l0 >= -eps) & (l1 >= -eps) & (l2 >= -eps)
        if not ins.any():
            continue
        yy = Y[ins].astype(np.int64)
        xx = X[ins].astype(np.int64)
        a = A[t]
        out[yy, xx] = l0[ins, None] * a[0] + l1[ins, None] * a[1] + l2[ins, None] * a[2]
        tag[yy, xx] = tris['tag'][t]
        obj[yy, xx] = tris['obj'][t]
        cov[yy, xx] = True
    # triángulos más pequeños que un texel: marca su centro
    cen = uv.mean(axis=1)
    ci = np.clip(np.round(cen).astype(np.int64), 0, [W - 1, H - 1])
    miss = ~cov[ci[:, 1], ci[:, 0]]
    if miss.any():
        idx = np.nonzero(miss)[0]
        out[ci[idx, 1], ci[idx, 0]] = A[idx].mean(axis=1)
        tag[ci[idx, 1], ci[idx, 0]] = tris['tag'][idx]
        obj[ci[idx, 1], ci[idx, 0]] = tris['obj'][idx]
        cov[ci[idx, 1], ci[idx, 0]] = True
    # dilatación: los texels vacíos toman la media de sus vecinos cubiertos (márgenes de mipmap)
    filled = cov.copy()
    for _ in range(dilate):
        acc = np.zeros_like(out)
        cnt = np.zeros((H, W))
        tg = tag.copy()
        ob = obj.copy()
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            f = np.roll(np.roll(filled, dy, 0), dx, 1)
            acc += np.roll(np.roll(out, dy, 0), dx, 1) * f[..., None]
            cnt += f
            src_t = np.roll(np.roll(tag, dy, 0), dx, 1)
            src_o = np.roll(np.roll(obj, dy, 0), dx, 1)
            take = (~filled) & f & (tg < 0)
            tg[take] = src_t[take]
            ob[take] = src_o[take]
        new = (~filled) & (cnt > 0)
        out[new] = acc[new] / cnt[new, None]
        tag, obj = tg, ob
        filled |= new
    m = {'pos': out[..., 0:3], 'nrm': normalize(out[..., 3:6]), 'tag': tag, 'obj': obj, 'cov': cov,
         'filled': filled, 'size': size}
    if Cn > 6:
        m['ex'] = out[..., 6:]
    m['texel'] = texel_size(m['pos'], filled)
    return m


def texel_size(pos, filled):
    """Tamaño aproximado (m) de un texel a partir del mapa de posiciones."""
    du = np.linalg.norm(np.roll(pos, -1, 1) - np.roll(pos, 1, 1), axis=2) * 0.5
    dv = np.linalg.norm(np.roll(pos, -1, 0) - np.roll(pos, 1, 0), axis=2) * 0.5
    t = np.sqrt(np.maximum(du * dv, 1e-14))
    ok = filled & (t < 0.02)
    med = float(np.median(t[ok])) if ok.any() else 0.001
    t = np.where(ok, np.minimum(t, med * 6), med)
    return t


def blur(a, r=1, passes=1):
    """Desenfoque de caja separable (envolvente) sobre los dos primeros ejes."""
    for _ in range(passes):
        acc = np.zeros_like(a)
        for d in range(-r, r + 1):
            acc += np.roll(a, d, 0)
        a = acc / (2 * r + 1)
        acc = np.zeros_like(a)
        for d in range(-r, r + 1):
            acc += np.roll(a, d, 1)
        a = acc / (2 * r + 1)
    return a


def downsample2(a):
    return 0.25 * (a[0::2, 0::2] + a[1::2, 0::2] + a[0::2, 1::2] + a[1::2, 1::2])


def height_to_normal(h, m, strength=1.0):
    """Mapa de normales tangente (OpenGL, +V arriba) desde alturas en metros, usando el tamaño
    real del texel para que la pendiente no dependa de la densidad de cada isla."""
    pos = m['pos']
    lu = np.linalg.norm(np.roll(pos, -1, 1) - np.roll(pos, 1, 1), axis=2)
    lv = np.linalg.norm(np.roll(pos, -1, 0) - np.roll(pos, 1, 0), axis=2)
    dhu = np.roll(h, -1, 1) - np.roll(h, 1, 1)
    dhv = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    lim = m['texel'] * 6
    su = np.where((lu > 1e-7) & (lu < lim), dhu / np.maximum(lu, 1e-7), 0.0)
    sv = np.where((lv > 1e-7) & (lv < lim), dhv / np.maximum(lv, 1e-7), 0.0)
    n = np.stack([-su * strength, -sv * strength, np.ones_like(h)], -1)
    n = normalize(n)
    return n * 0.5 + 0.5


# ------------------------------------------------------------------ imágenes


def save_image(arr, path, quality=90, non_color=False):
    """Guarda (H,W,3|4) en 0..1 (ya codificado) como JPEG (3 canales) o PNG (4) y lo recarga."""
    h, w, ch = arr.shape
    name = os.path.splitext(os.path.basename(path))[0]
    tmp = bpy.data.images.new(name + '_tmp', w, h, alpha=(ch == 4))
    if non_color:
        tmp.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :ch] = np.clip(arr, 0, 1)
    tmp.pixels.foreach_set(rgba.ravel())
    tmp.filepath_raw = path
    tmp.file_format = 'PNG' if ch == 4 else 'JPEG'
    try:
        tmp.save(filepath=path, quality=quality)
    except TypeError:
        tmp.save()
    bpy.data.images.remove(tmp)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    return img


def lin2srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


# ------------------------------------------------------------------ materiales


def placeholder_material(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0):
    m = bpy.data.materials.new(name)
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = (*color, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    m.diffuse_color = (*color, 1.0)
    return m


def finish_material(m, base_img, orm_img=None, nrm_img=None, nrm_strength=1.0, double_sided=False,
                    alpha_clip=False, rough=None, metal=None):
    """Conecta texturas a un Principled BSDF de forma que el exportador glTF las reconozca:
    color (+alfa), ORM (G rugosidad, B metal) y normales."""
    nt = m.node_tree
    for nd in list(nt.nodes):
        if nd.type not in ('BSDF_PRINCIPLED', 'OUTPUT_MATERIAL'):
            nt.nodes.remove(nd)
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    if base_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = base_img, (-700, 300)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        if alpha_clip:
            # alfa redondeado -> el exportador lo escribe como alphaMode MASK (corte 0.5)
            rnd = nt.nodes.new('ShaderNodeMath')
            rnd.operation = 'ROUND'
            rnd.location = (-400, 420)
            nt.links.new(t.outputs['Alpha'], rnd.inputs[0])
            nt.links.new(rnd.outputs['Value'], b.inputs['Alpha'])
            try:
                m.surface_render_method = 'DITHERED'
            except Exception:
                pass
    if orm_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = orm_img, (-700, 0)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        sep.location = (-400, 0)
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
    else:
        if rough is not None:
            b.inputs['Roughness'].default_value = rough
        if metal is not None:
            b.inputs['Metallic'].default_value = metal
    if nrm_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = nrm_img, (-700, -320)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.location = (-400, -320)
        nm.inputs['Strength'].default_value = nrm_strength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    m.use_backface_culling = not double_sided
    return m


def bake_ao(objs, size=512, samples=24, distance=0.08):
    """Hornea oclusión ambiental (Cycles CPU) en la imagen compartida por estos objetos."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = False
    except Exception:
        pass
    if sc.world is None:
        sc.world = bpy.data.worlds.new('bake_world')
    sc.world.light_settings.distance = distance
    img = bpy.data.images.new('__ao__', size, size, alpha=False, float_buffer=True)
    added = []
    for ob in objs:
        for m in ob.data.materials:
            if m is None or any(mm is m for mm, _ in added):
                continue
            nd = m.node_tree.nodes.new('ShaderNodeTexImage')
            nd.image = img
            m.node_tree.nodes.active = nd
            added.append((m, nd))
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.bake(type='AO', margin=6, use_clear=True, target='IMAGE_TEXTURES')
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    ao = a.reshape(size, size, 4)[..., 0].astype(np.float64)
    for m, nd in added:
        m.node_tree.nodes.remove(nd)
    bpy.data.images.remove(img)
    return ao


def upsample(a, size):
    """Reescalado bilineal simple (cuadrado) a size x size."""
    h = a.shape[0]
    if h == size:
        return a
    x = (np.arange(size) + 0.5) * h / size - 0.5
    x0 = np.clip(np.floor(x).astype(int), 0, h - 1)
    x1 = np.clip(x0 + 1, 0, h - 1)
    f = np.clip(x - x0, 0, 1)
    rows = a[x0] * (1 - f)[:, None] + a[x1] * f[:, None]
    return rows[:, x0] * (1 - f)[None, :] + rows[:, x1] * f[None, :]


# ------------------------------------------------------------------ exportación


def export_glb(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    opts = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_image_format='AUTO', export_image_quality=90, export_normals=True,
                export_tangents=False, export_texcoords=True, export_materials='EXPORT',
                export_cameras=False, export_lights=False, export_animations=False, export_extras=False,
                export_vertex_color='NONE')
    try:
        bpy.ops.export_scene.gltf(**opts)
    except TypeError as e:
        print('[export] opciones reducidas:', e)
        opts.pop('export_vertex_color', None)
        bpy.ops.export_scene.gltf(**opts)
    return os.path.getsize(path)


# ------------------------------------------------------------------ lectura directa de GLB


def _quat_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def read_glb(path):
    """Lee un .glb sin Blender: nodos (nombre, padre, matriz de mundo) y, por malla,
    sus primitivas con posiciones de mundo (glTF), índices y material."""
    data = open(path, 'rb').read()
    jlen = struct.unpack('<I', data[12:16])[0]
    js = json.loads(data[20:20 + jlen])
    bin0 = 20 + jlen + 8
    comp = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    ncomp = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}

    def acc(i):
        a = js['accessors'][i]
        bv = js['bufferViews'][a['bufferView']]
        off = bin0 + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        dt = comp[a['componentType']]
        n = ncomp[a['type']]
        arr = np.frombuffer(data, dtype=dt, count=a['count'] * n, offset=off)
        return arr.reshape(a['count'], n) if n > 1 else arr

    nodes = js.get('nodes', [])
    parent = {}
    for i, nd in enumerate(nodes):
        for c in nd.get('children', []):
            parent[c] = i

    def local(nd):
        M = np.eye(4)
        if 'matrix' in nd:
            return np.array(nd['matrix']).reshape(4, 4).T
        S = np.diag(nd.get('scale', [1, 1, 1]))
        R = _quat_mat(nd.get('rotation', [0, 0, 0, 1]))
        M[:3, :3] = R @ S
        M[:3, 3] = nd.get('translation', [0, 0, 0])
        return M

    world = {}

    def wm(i):
        if i not in world:
            world[i] = (wm(parent[i]) if i in parent else np.eye(4)) @ local(nodes[i])
        return world[i]

    out = {'nodes': [], 'meshes': [], 'json': js, 'bytes': len(data)}
    for i, nd in enumerate(nodes):
        M = wm(i)
        out['nodes'].append({'name': nd.get('name'), 'parent': nodes[parent[i]].get('name') if i in parent else None,
                             'translation': M[:3, 3].tolist()})
        if 'mesh' in nd:
            mesh = js['meshes'][nd['mesh']]
            for p in mesh['primitives']:
                P = acc(p['attributes']['POSITION']).astype(np.float64)
                P = P @ M[:3, :3].T + M[:3, 3]
                I = acc(p['indices']).astype(np.int64).reshape(-1, 3)
                mat = js['materials'][p['material']]['name'] if 'material' in p else None
                out['meshes'].append({'node': nd.get('name'), 'material': mat, 'pos': P, 'tris': I})
    return out


def glb_summary(path):
    g = read_glb(path)
    js = g['json']
    allp = np.concatenate([m['pos'] for m in g['meshes']])
    tris = int(sum(len(m['tris']) for m in g['meshes']))
    per_node = {}
    for m in g['meshes']:
        per_node[m['node']] = per_node.get(m['node'], 0) + len(m['tris'])
    imgs = []
    for im in js.get('images', []):
        imgs.append(im.get('name'))
    mats = []
    for m in js.get('materials', []):
        pb = m.get('pbrMetallicRoughness', {})
        tex = [k for k in ('baseColorTexture', 'metallicRoughnessTexture') if k in pb] + \
              [k for k in ('normalTexture', 'occlusionTexture') if k in m]
        mats.append({'name': m.get('name'), 'textures': tex, 'doubleSided': m.get('doubleSided', False),
                     'alphaMode': m.get('alphaMode', 'OPAQUE'),
                     'roughnessFactor': pb.get('roughnessFactor', 1.0), 'metallicFactor': pb.get('metallicFactor', 1.0)})
    return {'bytes': g['bytes'], 'triangles': tris, 'triangles_per_node': per_node,
            'bbox_min': np.round(allp.min(0), 4).tolist(), 'bbox_max': np.round(allp.max(0), 4).tolist(),
            'nodes': [(n['name'], n['parent']) for n in g['nodes']], 'materials': mats, 'images': imgs}, g
