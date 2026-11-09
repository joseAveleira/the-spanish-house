# Utilidades de la niña que se arrastra: ejes, ruido, interpolación, mallas y Blender.
# Copia de tools/blender/mouse/ms_util.py más algunas funciones de religious/blutil.py.
# Toda la geometría se calcula en ejes glTF (X = izquierda de la niña, Y arriba,
# Z hacia delante, metros) y solo al crear el objeto se pasa a ejes Blender.
import math
import numpy as np
try:
    import bpy
except ImportError:      # numpy puro fuera de Blender
    bpy = None

# ------------------------------------------------------------------ ejes


def gl2bl(P):
    P = np.asarray(P, np.float64)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], axis=-1)


def bl2gl(P):
    P = np.asarray(P, np.float64)
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], axis=-1)


def nrm(v, axis=-1):
    v = np.asarray(v, np.float64)
    return v / np.maximum(np.linalg.norm(v, axis=axis, keepdims=True), 1e-15)


def smoothstep(e0, e1, x):
    t = np.clip((np.asarray(x, np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def rot_axis(axis, ang):
    """Matriz de rotación 3x3 (Rodrigues)."""
    x, y, z = nrm(axis)
    c, s = math.cos(ang), math.sin(ang)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])

# ------------------------------------------------------------------ ruido

_MASK = np.uint64(0xFFFFFFFF)


def _hash(ix, iy, iz, seed=0):
    h = (np.asarray(ix).astype(np.int64).astype(np.uint64) * np.uint64(73856093)) \
        ^ (np.asarray(iy).astype(np.int64).astype(np.uint64) * np.uint64(19349663)) \
        ^ (np.asarray(iz).astype(np.int64).astype(np.uint64) * np.uint64(83492791)) \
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


def vnoise2(x, y, seed=0):
    """Ruido de valor 2D (arrays de cualquier forma), en [0,1]."""
    ix, iy = np.floor(x), np.floor(y)
    fx, fy = _fade(x - ix), _fade(y - iy)
    ix, iy = ix.astype(np.int64), iy.astype(np.int64)
    z = np.zeros_like(ix)
    a = _hash(ix, iy, z, seed)
    b = _hash(ix + 1, iy, z, seed)
    c = _hash(ix, iy + 1, z, seed)
    d = _hash(ix + 1, iy + 1, z, seed)
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm2(x, y, octaves=4, seed=0, gain=0.5):
    amp, tot, s = 1.0, 0.0, 0.0
    for o in range(octaves):
        k = 2.0 ** o
        s = s + amp * vnoise2(x * k, y * k, seed + 31 * o)
        tot += amp
        amp *= gain
    return s / tot

# ------------------------------------------------------------------ curvas


def pchip(xk, yk):
    """Interpolador cúbico monótono (Fritsch-Carlson). xk creciente."""
    xk = np.asarray(xk, np.float64)
    yk = np.asarray(yk, np.float64)
    h = np.diff(xk)
    d = np.diff(yk) / h
    m = np.zeros_like(yk)
    for i in range(1, len(xk) - 1):
        if d[i - 1] * d[i] > 0:
            w1 = 2 * h[i] + h[i - 1]
            w2 = h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
    m[0] = d[0]
    m[-1] = d[-1]

    def f(x):
        x = np.asarray(x, np.float64)
        i = np.clip(np.searchsorted(xk, x) - 1, 0, len(xk) - 2)
        t = (x - xk[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * yk[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
                + (-2 * t3 + 3 * t2) * yk[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return f


def catmull(points, samples):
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
    return np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]


def resample(P, n=None, s_new=None):
    P = np.asarray(P, np.float64)
    s = arclen(P)
    if s_new is None:
        s_new = np.linspace(0, s[-1], n)
    return np.stack([np.interp(s_new, s, P[:, k]) for k in range(P.shape[1])], axis=1)


def frames(P, up):
    """Tangentes y marco de transporte paralelo (T, N, B) a lo largo de una polilínea.
    N parte de 'up' proyectado."""
    P = np.asarray(P, np.float64)
    T = nrm(np.gradient(P, axis=0))
    up = np.asarray(up, np.float64)
    n0 = up - T[0] * np.dot(up, T[0])
    if np.linalg.norm(n0) < 1e-8:
        n0 = np.array([1.0, 0, 0]) - T[0] * T[0][0]
    N = np.empty_like(P)
    N[0] = nrm(n0)
    for i in range(1, len(P)):
        v = N[i - 1] - T[i] * np.dot(N[i - 1], T[i])
        N[i] = nrm(v)
    B = np.cross(T, N)
    return T, N, B

# ------------------------------------------------------------------ malla


class MB:
    """Acumulador de malla: vértices glTF, caras (tri/quad) con UV por esquina,
    índice de material por cara y atributos por vértice (diccionario de arrays)."""

    def __init__(self):
        self.V = []
        self.F = []
        self.FUV = []
        self.FM = []
        self.attrs = {}
        self.n = 0

    def add_verts(self, V, **attrs):
        V = np.asarray(V, np.float64).reshape(-1, 3)
        base = self.n
        self.V.append(V)
        for k, a in attrs.items():
            a = np.asarray(a)
            if a.ndim == 0:
                a = np.full(len(V), a)
            self.attrs.setdefault(k, []).append((base, a))
        self.n += len(V)
        return base

    def add_face(self, idx, uvs, mat=0):
        self.F.append(tuple(int(i) for i in idx))
        self.FUV.append(np.asarray(uvs, np.float64).reshape(-1, 2))
        self.FM.append(mat)

    def verts(self):
        return np.concatenate(self.V) if self.V else np.zeros((0, 3))

    def attr(self, name, default=0.0, dim=None):
        """Atributo por vértice como array completo (relleno con 'default')."""
        parts = self.attrs.get(name, [])
        sample = parts[0][1] if parts else None
        shape = (self.n,) + (sample.shape[1:] if sample is not None else (() if dim is None else (dim,)))
        out = np.full(shape, default, np.float64)
        for base, a in parts:
            out[base:base + len(a)] = a
        return out

    def tris(self):
        return sum(len(f) - 2 for f in self.F)


def loop_uv_wrap(us, vs):
    """UV por esquina con arreglo de costura en u (u en [0,1) periódico)."""
    us = np.array(us, np.float64)
    if us.max() - us.min() > 0.5:
        us[us < 0.5] += 1.0
    return np.stack([us, np.asarray(vs, np.float64)], 1)


def make_object(name, mb, materials, collection=None):
    """Crea el objeto Blender a partir de un MB (vértices glTF -> Blender)."""
    V = gl2bl(mb.verts())
    me = bpy.data.meshes.new(name)
    me.from_pydata(V.tolist(), [], [list(f) for f in mb.F])
    if len(me.polygons) != len(mb.F):
        raise RuntimeError("%s: from_pydata cambió el número de caras" % name)
    uv = me.uv_layers.new(name="UVMap")
    flat = np.concatenate(mb.FUV).astype(np.float32).ravel()
    uv.data.foreach_set("uv", flat)
    for m in materials:
        me.materials.append(m)
    me.polygons.foreach_set("material_index", np.asarray(mb.FM, np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool))
    me.update()
    ob = bpy.data.objects.new(name, me)
    (collection or bpy.context.scene.collection).objects.link(ob)
    return ob


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ------------------------------------------------------------------ Blender (de religious/blutil.py)


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def select_only(objs, active=None):
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def remove(ob):
    me = ob.data if ob.type == 'MESH' else None
    bpy.data.objects.remove(ob, do_unlink=True)
    if me is not None and me.users == 0:
        bpy.data.meshes.remove(me)


def make_mesh(name, V, F, UV=None, M=None, mats=(), smooth=True):
    """Objeto Blender desde vértices glTF, caras (listas), UV por vértice y material por cara."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(gl2bl(V).tolist(), [], [list(map(int, f)) for f in F])
    me.validate(clean_customdata=False)
    if UV is not None:
        uvl = me.uv_layers.new(name='UVMap')
        li = np.empty(len(me.loops), np.int64)
        me.loops.foreach_get('vertex_index', li)
        uvl.data.foreach_set('uv', np.asarray(UV, np.float32)[li].ravel())
    for m in mats:
        me.materials.append(m)
    if M is not None and len(mats) > 1:
        me.polygons.foreach_set('material_index', np.asarray(M, np.int32))
    me.update()
    ob = link(bpy.data.objects.new(name, me))
    if smooth:
        me.shade_smooth()
    return ob


def mesh_arrays(ob, world=True):
    """Vértices (glTF) y caras de un objeto."""
    me = ob.data
    V = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    V = V.reshape(-1, 3)
    if world:
        Mw = np.array(ob.matrix_world)
        V = V @ Mw[:3, :3].T + Mw[:3, 3]
    F = [tuple(p.vertices) for p in me.polygons]
    return bl2gl(V), F


def loop_uvs(ob, layer=None):
    me = ob.data
    uvl = me.uv_layers[layer] if layer else me.uv_layers.active
    uv = np.empty(len(me.loops) * 2, np.float32)
    uvl.data.foreach_get('uv', uv)
    return uv.reshape(-1, 2)


def evaluated_copy(ob, name):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.name = name
    new = link(bpy.data.objects.new(name, me))
    new.matrix_world = ob.matrix_world
    return new


def decimate(ob, target_tris, weights=None, vg_factor=4.0, name=None):
    """Colapso de aristas hasta ~target_tris. weights (por vértice, 0..1) protege zonas."""
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1.0, target_tris / max(tris, 1))
    mod.use_collapse_triangulate = True
    if weights is not None:
        vg = ob.vertex_groups.new(name='keep')
        q = np.round(np.clip(weights, 0, 1) * 20).astype(int)
        for lvl in np.unique(q):
            idx = np.nonzero(q == lvl)[0].tolist()
            vg.add(idx, lvl / 20.0, 'REPLACE')
        mod.vertex_group = 'keep'
        mod.vertex_group_factor = vg_factor
    low = evaluated_copy(ob, name or (ob.name + '_low'))
    ob.modifiers.remove(mod)
    low.vertex_groups.clear()
    low.data.shade_smooth()
    return low


def smart_uv(ob, margin=0.004, angle=66.0):
    select_only([ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def srgb2lin(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def save_image(arr, path, quality=92, colorspace='sRGB'):
    """Guarda (H, W, 3|4) en 0..1 (fila 0 = abajo, como Blender) como JPG/PNG y lo carga empaquetado."""
    import os
    h, w, ch = arr.shape
    name = os.path.splitext(os.path.basename(path))[0]
    img = bpy.data.images.new(name + "_tmp", w, h, alpha=(ch == 4))
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :ch] = np.clip(arr, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG' if path.lower().endswith(".png") else 'JPEG'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    out = bpy.data.images.load(path)
    out.name = name
    out.colorspace_settings.name = colorspace
    if ch == 4:
        out.alpha_mode = 'STRAIGHT'
    out.pack()
    return out


def tri_count_F(F):
    return sum(len(f) - 2 for f in F)
