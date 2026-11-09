# Utilidades de malla compartidas por los generadores.
# Todo se calcula en ejes glTF (X derecha, Y arriba, Z sale de la pared, metros)
# y solo al crear el objeto se pasa a ejes Blender (Z arriba).
import numpy as np
import bpy


def gl2bl(P):
    P = np.asarray(P, dtype=np.float64)
    return np.stack([P[..., 0], -P[..., 2], P[..., 1]], axis=-1)


def bl2gl(P):
    P = np.asarray(P, dtype=np.float64)
    return np.stack([P[..., 0], P[..., 2], -P[..., 1]], axis=-1)


def smoothstep(e0, e1, x):
    # vale también con e0 > e1 (rampa descendente)
    t = np.clip((np.asarray(x, dtype=np.float64) - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def normalize(v, axis=-1):
    v = np.asarray(v, dtype=np.float64)
    n = np.linalg.norm(v, axis=axis, keepdims=True)
    return v / np.maximum(n, 1e-12)


def catmull_rom(points, n_per_seg=10):
    P = np.asarray(points, dtype=np.float64)
    ext = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    t = np.linspace(0.0, 1.0, n_per_seg, endpoint=False)[:, None]
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = ext[i], ext[i + 1], ext[i + 2], ext[i + 3]
        out.append(0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2
                          + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1][None])
    return np.vstack(out)


def arclen(P):
    seg = np.linalg.norm(np.diff(P, axis=0), axis=1)
    return np.concatenate([[0.0], np.cumsum(seg)])


def resample(P, s_new, s=None):
    # remuestrea una polilínea (o cualquier tabla por filas) según longitud de arco
    P = np.asarray(P, dtype=np.float64)
    if s is None:
        s = arclen(P)
    return np.stack([np.interp(s_new, s, P[:, k]) for k in range(P.shape[1])], axis=1)


def grid_faces(R, C, closed=False):
    # quads de una rejilla R x C (índice r*C + c)
    faces = []
    cc = C if closed else C - 1
    for r in range(R - 1):
        for c in range(cc):
            c1 = (c + 1) % C
            faces.append((r * C + c, (r + 1) * C + c, (r + 1) * C + c1, r * C + c1))
    return faces


def face_normal(V, f):
    p = V[list(f)]
    n = np.cross(p[1] - p[0], p[2] - p[0])
    if len(f) == 4:
        n = n + np.cross(p[2] - p[0], p[3] - p[0])
    return n / (np.linalg.norm(n) + 1e-15)


def orient(V, faces, probe, want):
    # invierte todo el bloque si la cara de prueba no mira hacia "want"
    if np.dot(face_normal(V, faces[probe]), want) < 0:
        return [tuple(reversed(f)) for f in faces]
    return faces


class Part:
    """Acumula vértices (glTF), UV por vértice y caras con índices locales."""

    def __init__(self):
        self.Vs, self.UVs, self.F, self.flat = [], [], [], []
        self.n = 0

    def add(self, V, UV, faces, flat=False):
        V = np.asarray(V, dtype=np.float64).reshape(-1, 3)
        UV = np.asarray(UV, dtype=np.float64).reshape(-1, 2)
        assert len(V) == len(UV)
        base = self.n
        self.Vs.append(V)
        self.UVs.append(UV)
        for f in faces:
            self.F.append(tuple(int(base + i) for i in f))
            self.flat.append(flat)
        self.n += len(V)
        return base

    def extend(self, other):
        V, UV = other.arrays()
        base = self.n
        self.Vs.append(V)
        self.UVs.append(UV)
        self.F += [tuple(base + i for i in f) for f in other.F]
        self.flat += list(other.flat)
        self.n += len(V)

    def arrays(self):
        if not self.Vs:
            return np.zeros((0, 3)), np.zeros((0, 2))
        return np.concatenate(self.Vs), np.concatenate(self.UVs)

    def tris(self):
        return sum(len(f) - 2 for f in self.F)


def tube(C, A, B, ra, rb, sides, u_scale, v_scale, theta0=0.0):
    """Tubo por anillos: centros C, ejes de sección A/B, radios ra/rb.
    Devuelve (V, UV, faces) con caras hacia fuera. Columna de costura duplicada."""
    C = np.asarray(C, dtype=np.float64)
    n = len(C)
    th = theta0 + np.linspace(0.0, 2 * np.pi, sides + 1)
    ra = np.broadcast_to(np.asarray(ra, dtype=np.float64), (n,))
    rb = np.broadcast_to(np.asarray(rb, dtype=np.float64), (n,))
    ring = (C[:, None, :] + (ra[:, None] * np.cos(th)[None, :])[..., None] * A[:, None, :]
            + (rb[:, None] * np.sin(th)[None, :])[..., None] * B[:, None, :])
    V = ring.reshape(-1, 3)
    per = arclen_rows(ring)
    s = arclen(C)
    U = per * u_scale
    Vv = np.repeat(s[:, None], sides + 1, axis=1) * v_scale
    UV = np.stack([U, Vv], -1).reshape(-1, 2)
    faces = grid_faces(n, sides + 1)
    mid = (n // 2) * sides
    want = ring[n // 2, 0] - C[n // 2]
    faces = orient(V, faces, min(mid, len(faces) - 1), want)
    return V, UV, faces, ring


def arclen_rows(G):
    # longitud de arco acumulada a lo largo de cada fila de una rejilla (R, C, 3)
    seg = np.linalg.norm(np.diff(G, axis=1), axis=2)
    return np.concatenate([np.zeros((G.shape[0], 1)), np.cumsum(seg, axis=1)], axis=1)


def arclen_cols(G):
    seg = np.linalg.norm(np.diff(G, axis=0), axis=2)
    return np.concatenate([np.zeros((1, G.shape[1])), np.cumsum(seg, axis=0)], axis=0)


def uv_sphere(center, r, seg=8, rings=6, u_scale=1.0):
    th = np.linspace(0, 2 * np.pi, seg + 1)
    ph = np.linspace(0, np.pi, rings + 1)
    V, UV = [], []
    for i, p in enumerate(ph):
        for j, t in enumerate(th):
            V.append(center + r * np.array([np.sin(p) * np.cos(t), np.cos(p), np.sin(p) * np.sin(t)]))
            UV.append((j / seg * u_scale, 1 - i / rings))
    V = np.array(V)
    faces = []
    C = seg + 1
    for i in range(rings):
        for j in range(seg):
            a, b, c, d = i * C + j, (i + 1) * C + j, (i + 1) * C + j + 1, i * C + j + 1
            if i == 0:
                faces.append((a, b, c))
            elif i == rings - 1:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    # orientar hacia fuera
    k = seg * 2
    faces = orient(V, faces, k, V[faces[k][0]] - center)
    return V, np.array(UV), faces


def make_object(name, part, material, origin=(0.0, 0.0, 0.0), parent=None):
    """Crea el objeto Blender. 'origin' (glTF) es el pivote: queda como traslación del nodo."""
    V, UV = part.arrays()
    origin = np.asarray(origin, dtype=np.float64)
    Vb = gl2bl(V - origin[None, :])
    me = bpy.data.meshes.new(name)
    me.from_pydata(Vb.tolist(), [], [list(f) for f in part.F])
    npoly = len(me.polygons)
    me.validate(clean_customdata=False)
    if len(me.polygons) != npoly:
        print(f'[aviso] {name}: validate() cambió el número de caras {npoly} -> {len(me.polygons)}')
    uvl = me.uv_layers.new(name='UVMap')
    li = np.empty(len(me.loops), dtype=np.int64)
    me.loops.foreach_get('vertex_index', li)
    uvl.data.foreach_set('uv', UV[li].astype(np.float32).ravel())
    if len(me.polygons) == len(part.flat):
        smooth = np.array([not f for f in part.flat], dtype=bool)
        me.polygons.foreach_set('use_smooth', smooth)
    me.materials.append(material)
    me.update()
    ob = bpy.data.objects.new(name, me)
    ob.location = tuple(gl2bl(origin))
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob


def make_empty(name, pos, parent=None, size=0.02):
    ob = bpy.data.objects.new(name, None)
    ob.empty_display_type = 'PLAIN_AXES'
    ob.empty_display_size = size
    ob.location = tuple(gl2bl(np.asarray(pos, dtype=np.float64)))
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
    return ob
