# Utilidades de los trofeos (Blender 5.x + numpy, sin interfaz).
# Casi todo viene de tools/blender/bath/bt_util.py y religious/blutil.py: ejes glTF, ruido 3D,
# mallas con UV por esquina, rasterizado del atlas, imágenes, materiales glTF, AO y exportación.
# Novedades: tangentes MikkTSpace en el rasterizado (para escribir a mano el mapa de normales
# "horneado" desde el campo SDF), mechones de pelo por LIC en 3D (sin costuras entre islas)
# y empaquetado de todas las islas de varios objetos en un solo atlas.
# Toda la geometría se calcula en ejes glTF (X derecha, Y arriba, +Z al frente, metros).
import json
import math
import os
import struct

import bmesh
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


def arclen(P):
    P = np.asarray(P, np.float64)
    return np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]


def resample(P, n):
    """Remuestrea una polilínea con n puntos equiespaciados por longitud."""
    P = np.asarray(P, np.float64)
    s = arclen(P)
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, P[:, i]) for i in range(P.shape[1])], axis=1)


def catmull(points, samples):
    """Curva Catmull-Rom que pasa por los puntos."""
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


def rot(axis, ang):
    x, y, z = normalize(np.asarray(axis, np.float64))
    c, s = math.cos(ang), math.sin(ang)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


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
    """Ruido de valor 3D suave en [0,1]. p: (N,3) en unidades de celda."""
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


def lic3(P, D, L, cell, seed=0, steps=8, aniso=None):
    """Mechones: media de ruido 3D (celda 'cell', m) a lo largo de D (unitaria) en ±L metros.
    Como la LIC de mouse/ms_tex.py pero en 3D, así no hay costuras entre islas del atlas.
    aniso: vector por punto que se estira (p. ej. la normal) para que los pelos no
    cambien al moverse fuera de la superficie."""
    P = np.asarray(P, np.float64)
    acc = vnoise3(P / cell, seed)
    ws = np.ones(len(P))
    for k in range(1, steps + 1):
        t = L * k / steps
        w = 1.0 - k / (steps + 1.0)
        for sg in (1.0, -1.0):
            acc += w * vnoise3((P + (sg * t) * D) / cell, seed)
            ws += w
    return acc / ws


def norm01(a, lo=2, hi=98, sel=None):
    v = a if sel is None else a[sel]
    if len(v) == 0:
        return np.zeros_like(a)
    p0, p1 = np.percentile(v, lo), np.percentile(v, hi)
    return np.clip((a - p0) / max(p1 - p0, 1e-9), 0, 1)


def seg_near3(Q, pts):
    """Distancia de cada Q (N,3) a una polilínea y parámetro de arco (m desde el inicio)."""
    pts = np.asarray(pts, np.float64)
    best = np.full(len(Q), 1e9)
    sbest = np.zeros(len(Q))
    acc = 0.0
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        ab = b - a
        L = max(float(np.linalg.norm(ab)), 1e-12)
        t = np.clip(((Q - a) @ ab) / (L * L), 0, 1)
        d = np.linalg.norm(Q - (a + t[:, None] * ab), axis=1)
        m = d < best
        best = np.where(m, d, best)
        sbest = np.where(m, acc + t * L, sbest)
        acc += L
    return best, sbest


# ------------------------------------------------------------------ mallas


class MeshB:
    """Acumula una malla: vértices glTF, caras con UV por esquina (en metros), etiqueta por cara
    y atributos extra por esquina (para pintar las texturas)."""

    def __init__(self, n_extra=3):
        self.V = []
        self.n = 0
        self.faces, self.uvs, self.tags, self.ex = [], [], [], []
        self.n_extra = n_extra

    def verts(self, V):
        V = np.asarray(V, np.float64).reshape(-1, 3)
        base = self.n
        self.V.append(V)
        self.n += len(V)
        return base + np.arange(len(V))

    def face(self, idx, uv, tag=0, ex=None):
        idx = [int(i) for i in idx]
        self.faces.append(idx)
        self.uvs.append(np.asarray(uv, np.float64).reshape(len(idx), 2))
        self.tags.append(int(tag))
        e = np.zeros((len(idx), self.n_extra))
        if ex is not None:
            ex = np.asarray(ex, np.float64).reshape(len(idx), -1)
            e[:, :ex.shape[1]] = ex
        self.ex.append(e)

    def positions(self):
        return np.concatenate(self.V) if self.V else np.zeros((0, 3))

    def tris(self):
        return sum(len(f) - 2 for f in self.faces)

    def grid(self, P, UV, closed=False, tag=0, EX=None):
        """Rejilla R x C (P: (R,C,3)); UV: (R, C(+1 si cerrada), 2); EX: (R, C(+1), E).
        Caras (r,c),(r,c+1),(r+1,c+1),(r+1,c)."""
        P = np.asarray(P, np.float64)
        R, C = P.shape[:2]
        ids = self.verts(P.reshape(-1, 3)).reshape(R, C)
        cc = C if closed else C - 1
        for r in range(R - 1):
            for c in range(cc):
                c1 = (c + 1) % C
                idx = (ids[r, c], ids[r, c1], ids[r + 1, c1], ids[r + 1, c])
                uv = (UV[r, c], UV[r, c + 1], UV[r + 1, c + 1], UV[r + 1, c])
                ex = None
                if EX is not None:
                    ex = (EX[r, c], EX[r, c + 1], EX[r + 1, c + 1], EX[r + 1, c])
                self.face(idx, uv, tag, ex)
        return ids

    def orient_from(self, start, want_fn):
        """Invierte cada cara [start:] que no mire hacia want_fn(centro, normal) > 0."""
        V = self.positions()
        for i in range(start, len(self.faces)):
            f = self.faces[i]
            p = V[f]
            n = np.cross(p[1] - p[0], p[2] - p[0])
            if len(f) == 4:
                n = n + np.cross(p[2] - p[0], p[3] - p[0])
            if want_fn(p.mean(0), n) < 0:
                self.faces[i] = f[::-1]
                self.uvs[i] = self.uvs[i][::-1]
                self.ex[i] = self.ex[i][::-1]

    def merge(self, other):
        base = self.n
        for V in other.V:
            self.verts(V)
        for f, uv, t, e in zip(other.faces, other.uvs, other.tags, other.ex):
            self.faces.append([i + base for i in f])
            self.uvs.append(uv)
            self.tags.append(t)
            self.ex.append(e)

    def to_object(self, name, density=1.0, smooth=True, tag_density=None):
        """Objeto de Blender con UV = metros x densidad (o densidad por etiqueta), atributo 'tag'
        (cara) y 'ex0..' (esquina)."""
        me = bpy.data.meshes.new(name)
        V = self.positions()
        me.from_pydata(gl2bl(V).tolist(), [], self.faces)
        npoly = len(me.polygons)
        me.validate(clean_customdata=False)
        if len(me.polygons) != npoly:
            raise RuntimeError('%s: validate() cambió las caras %d -> %d' % (name, npoly, len(me.polygons)))
        uvl = me.uv_layers.new(name='UVMap')
        dens = [density if tag_density is None else tag_density.get(t, density) for t in self.tags]
        k = np.concatenate([np.full(len(f), d) for f, d in zip(self.faces, dens)])
        uvl.data.foreach_set('uv', (np.concatenate(self.uvs) * k[:, None]).astype(np.float32).ravel())
        set_face_attr(me, 'tag', np.asarray(self.tags, np.int32))
        ex = np.concatenate(self.ex)
        for k in range(self.n_extra):
            a = me.attributes.new('ex%d' % k, 'FLOAT', 'CORNER')
            a.data.foreach_set('value', ex[:, k].astype(np.float32))
        if smooth:
            me.shade_smooth()
        me.update()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        return ob


def set_face_attr(me, name, vals):
    a = me.attributes.get(name) or me.attributes.new(name, 'INT', 'FACE')
    a.data.foreach_set('value', np.asarray(vals, np.int32))


def ensure_extras(ob, n_extra=3, tag=None):
    """Añade 'tag' y 'ex0..' a una malla que no los tiene (p. ej. la diezmada)."""
    me = ob.data
    if tag is not None or me.attributes.get('tag') is None:
        set_face_attr(me, 'tag', np.full(len(me.polygons), 0 if tag is None else tag, np.int32))
    for k in range(n_extra):
        if me.attributes.get('ex%d' % k) is None:
            me.attributes.new('ex%d' % k, 'FLOAT', 'CORNER')


def grid_faces_tube(pts, radii, sides, tag, s_off=0.0, up=(0, 1, 0), tip=True, phase=0.0, ex_fn=None, bumps=None, seed=0):
    """Tubo cónico a lo largo de pts con anillos de 'sides' lados; si tip, cierra en punta.
    UV en metros: u = arco, v = perímetro. ex: [arco desde la base + s_off, distancia a la punta,
    ángulo/2π]. Devuelve un MeshB."""
    P = np.asarray(pts, np.float64)
    R = np.asarray(radii, np.float64)
    T, N, B = frames(P, up)
    ph = phase + 2 * np.pi * np.arange(sides + 1) / sides
    RR = np.repeat(R[:, None], sides + 1, 1)
    if bumps is not None:      # perlas: radio irregular por vértice (amplitud por anillo)
        rnd = np.random.default_rng(seed).random((len(P), sides))
        rnd = np.concatenate([rnd, rnd[:, :1]], 1)
        RR = RR * (1 + np.asarray(bumps, np.float64)[:, None] * (rnd - 0.35))
    ring = P[:, None, :] + RR[:, :, None] * (np.cos(ph)[None, :, None] * N[:, None, :]
                                             + np.sin(ph)[None, :, None] * B[:, None, :])
    s = arclen(P)
    Ltot = s[-1] + (R[-1] if tip else 0.0)
    mb = MeshB()
    circ = 2 * np.pi * R.mean()
    nr = len(P)
    ids = mb.verts(ring.reshape(-1, 3)).reshape(nr, sides + 1)
    for r in range(nr - 1):
        for c in range(sides):
            idx = (ids[r, c], ids[r, c + 1], ids[r + 1, c + 1], ids[r + 1, c])
            uv = [(s[rr], circ * cc / sides) for rr, cc in ((r, c), (r, c + 1), (r + 1, c + 1), (r + 1, c))]
            ex = [(s[rr] + s_off, Ltot - s[rr], cc / sides) for rr, cc in ((r, c), (r, c + 1), (r + 1, c + 1), (r + 1, c))]
            mb.face(idx, uv, tag, ex)
    if tip:
        apex = mb.verts([P[-1] + T[-1] * R[-1] * 1.5])[0]
        for c in range(sides):
            idx = (ids[-1, c], ids[-1, c + 1], apex)
            uv = [(s[-1], circ * c / sides), (s[-1], circ * (c + 1) / sides), (Ltot, circ * (c + 0.5) / sides)]
            ex = [(s[-1] + s_off, Ltot - s[-1], c / sides), (s[-1] + s_off, Ltot - s[-1], (c + 1) / sides),
                  (Ltot + s_off, 0.0, (c + 0.5) / sides)]
            mb.face(idx, uv, tag, ex)
    # orientación hacia fuera del eje
    V = mb.positions()
    f = mb.faces[0]
    p = V[f]
    n = np.cross(p[1] - p[0], p[2] - p[0])
    if np.dot(n, p.mean(0) - P[0]) < 0:
        for i in range(len(mb.faces)):
            mb.faces[i] = mb.faces[i][::-1]
            mb.uvs[i] = mb.uvs[i][::-1]
            mb.ex[i] = mb.ex[i][::-1]
    return mb


# ------------------------------------------------------------------ objetos de Blender


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def remove(ob):
    me = ob.data if ob.type == 'MESH' else None
    bpy.data.objects.remove(ob, do_unlink=True)
    if me is not None and me.users == 0:
        bpy.data.meshes.remove(me)


def select_only(objs, active=None):
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def mesh_from_arrays(name, V, F, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(gl2bl(V).tolist(), [], [list(map(int, f)) for f in F])
    me.validate(clean_customdata=False)
    if smooth:
        me.shade_smooth()
    me.update()
    return link(bpy.data.objects.new(name, me))


def mesh_arrays(ob):
    """Vértices (glTF) y triángulos de un objeto."""
    me = ob.data
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', v)
    M = np.array(ob.matrix_world)
    v = v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get('vertices', t)
    return bl2gl(v), t.reshape(-1, 3)


def evaluated_copy(ob, name):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.name = name
    new = link(bpy.data.objects.new(name, me))
    new.matrix_world = ob.matrix_world
    return new


def decimate(ob, target_tris, name=None, weights=None, vg_factor=4.0):
    """Colapso de aristas hasta ~target_tris (weights por vértice protege zonas)."""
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


def delete_faces(ob, keep_fn):
    """Borra las caras cuyo centro (glTF) no cumple keep_fn(C) (vectorizada)."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    C = np.array([f.calc_center_median() for f in bm.faces])
    keep = keep_fn(bl2gl(C))
    dead = [f for f, k in zip(bm.faces, keep) if not k]
    bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(me)
    bm.free()
    me.update()


def triangulate(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='BEAUTY', ngon_method='BEAUTY')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def join(objs, name):
    objs = [o for o in objs if o is not None]
    select_only(objs, objs[0])
    with bpy.context.temp_override(active_object=objs[0], selected_editable_objects=objs,
                                   selected_objects=objs, object=objs[0]):
        bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def smart_uv_metres(ob, density=1.0, angle=66.0, smooth=20):
    """UV de una malla orgánica diezmada: las islas salen de un 'smart project' sobre una copia
    suavizada (así no se trocea en cientos de islitas), luego se desenvuelve la malla real de forma
    conforme con esas costuras y se reescala a metros x densidad."""
    tmp = link(bpy.data.objects.new(ob.name + '_uvtmp', ob.data.copy()))
    bm = bmesh.new()
    bm.from_mesh(tmp.data)
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.6, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bm.to_mesh(tmp.data)
    bm.free()
    select_only([tmp], tmp)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    me = ob.data
    if me.uv_layers.get('UVMap') is None:
        me.uv_layers.new(name='UVMap')
    src = tmp.data.uv_layers.active
    a = np.empty(len(me.loops) * 2, np.float32)
    src.data.foreach_get('uv', a)
    me.uv_layers['UVMap'].data.foreach_set('uv', a)
    remove(tmp)                 # también borra su malla
    select_only([ob], ob)
    me.uv_layers.active = me.uv_layers['UVMap']
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.seams_from_islands()
    bpy.ops.uv.unwrap(method='CONFORMAL', margin=0.0)
    bpy.ops.object.mode_set(mode='OBJECT')
    if me.uv_layers.get('UVMap') is None:
        me.uv_layers.active.name = 'UVMap'
    a3, auv = 0.0, 0.0
    uv = np.empty(len(me.loops) * 2, np.float32)
    me.uv_layers['UVMap'].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2).astype(np.float64)
    for p in me.polygons:
        a3 += p.area
        li = list(p.loop_indices)
        q = uv[li]
        auv += 0.5 * abs(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]))
    k = math.sqrt(a3 / max(auv, 1e-12)) * density
    me.uv_layers['UVMap'].data.foreach_set('uv', (uv * k).astype(np.float32).ravel())


def pack_atlas(objs, margin=0.004):
    """Empaqueta las islas de todos los objetos en [0,1]² conservando sus tamaños relativos."""
    # todas las UV (metros x densidad) dentro de [0,1] con la misma escala: así el empaquetador
    # usa la casilla 0..1 y conserva los tamaños relativos
    uvs = []
    for ob in objs:
        a = np.empty(len(ob.data.loops) * 2, np.float32)
        ob.data.uv_layers['UVMap'].data.foreach_get('uv', a)
        uvs.append(a.reshape(-1, 2).astype(np.float64))
    lo = np.min([u.min(0) for u in uvs], 0)
    hi = np.max([u.max(0) for u in uvs], 0)
    k = 0.98 / max(float((hi - lo).max()), 1e-9)
    for ob, u in zip(objs, uvs):
        ob.data.uv_layers['UVMap'].data.foreach_set('uv', ((u - lo) * k + 0.01).astype(np.float32).ravel())
    sc = bpy.context.scene
    sc.tool_settings.use_uv_select_sync = True
    select_only(objs, objs[0])
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(udim_source='CLOSEST_UDIM', rotate=True, rotate_method='ANY', scale=True,
                            merge_overlap=False, margin_method='FRACTION', margin=margin,
                            pin=False, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')


# ------------------------------------------------------------------ rasterizado en el atlas


def surface_tris(objs, n_extra=3):
    """Triángulos de varios objetos para rasterizar en UV, con tangentes MikkTSpace.
    Devuelve dict de arrays (T,3,k): uv, pos, nrm, tan (glTF), sgn; tag (T,), obj (T,), ex."""
    out = {k: [] for k in ('uv', 'pos', 'nrm', 'tan', 'sgn', 'tag', 'ex', 'obj')}
    for oi, ob in enumerate(objs):
        me = ob.data
        me.calc_tangents(uvmap='UVMap')
        me.calc_loop_triangles()
        nt = len(me.loop_triangles)
        lt = np.empty(nt * 3, np.int64)
        me.loop_triangles.foreach_get('loops', lt)
        pi = np.empty(nt, np.int64)
        me.loop_triangles.foreach_get('polygon_index', pi)
        nl = len(me.loops)
        lv = np.empty(nl, np.int64)
        me.loops.foreach_get('vertex_index', lv)
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        M = np.array(ob.matrix_world)
        co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        uv = np.empty(nl * 2, np.float32)
        me.uv_layers['UVMap'].data.foreach_get('uv', uv)
        cn = np.empty(nl * 3, np.float32)
        me.corner_normals.foreach_get('vector', cn)
        tg = np.empty(nl * 3, np.float32)
        me.loops.foreach_get('tangent', tg)
        sg = np.empty(nl, np.float32)
        me.loops.foreach_get('bitangent_sign', sg)
        L = lt.reshape(-1, 3)
        out['uv'].append(uv.reshape(-1, 2).astype(np.float64)[L])
        out['pos'].append(bl2gl(co[lv[L]]))
        out['nrm'].append(normalize(bl2gl(cn.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T))[L])
        out['tan'].append(normalize(bl2gl(tg.reshape(-1, 3).astype(np.float64) @ M[:3, :3].T))[L])
        out['sgn'].append(sg.astype(np.float64)[L][..., None])
        tag = np.zeros(len(me.polygons), np.int32)
        if me.attributes.get('tag') is not None:
            me.attributes['tag'].data.foreach_get('value', tag)
        out['tag'].append(tag[pi])
        ex = np.zeros((nl, n_extra))
        for k in range(n_extra):
            a = me.attributes.get('ex%d' % k)
            if a is not None:
                v = np.empty(nl, np.float32)
                a.data.foreach_get('value', v)
                ex[:, k] = v
        out['ex'].append(ex[L])
        out['obj'].append(np.full(nt, oi, np.int32))
        me.free_tangents()
    return {k: np.concatenate(v) for k, v in out.items()}


def rasterize(tris, size, dilate=10):
    """Rasteriza los triángulos en el espacio UV (fila 0 = v 0). Devuelve mapas por texel:
    pos, nrm, tan, sgn, ex (interpolados), tag y obj (enteros), cov (cubierto) y filled."""
    H = W = size
    uv = tris['uv'] * size - 0.5
    A = np.concatenate([tris['pos'], tris['nrm'], tris['tan'], tris['sgn'], tris['ex']], axis=2)
    Cn = A.shape[2]
    out = np.zeros((H, W, Cn))
    tag = np.full((H, W), -1, np.int32)
    obj = np.full((H, W), -1, np.int32)
    cov = np.zeros((H, W), bool)
    eps = 1e-7
    for t in range(len(uv)):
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
    m = {'pos': out[..., 0:3], 'nrm': normalize(out[..., 3:6]), 'tan': normalize(out[..., 6:9]),
         'sgn': np.where(out[..., 9] < 0, -1.0, 1.0), 'ex': out[..., 10:], 'tag': tag, 'obj': obj,
         'cov': cov, 'filled': filled, 'size': size}
    m['texel'] = texel_size(m['pos'], filled)
    return m


def texel_size(pos, filled):
    """Tamaño aproximado (m) de un texel a partir del mapa de posiciones."""
    du = np.linalg.norm(np.roll(pos, -1, 1) - np.roll(pos, 1, 1), axis=2) * 0.5
    dv = np.linalg.norm(np.roll(pos, -1, 0) - np.roll(pos, 1, 0), axis=2) * 0.5
    t = np.sqrt(np.maximum(du * dv, 1e-14))
    ok = filled & (t < 0.02)
    med = float(np.median(t[ok])) if ok.any() else 0.001
    return np.where(ok, np.minimum(t, med * 6), med)


class Canvas:
    """Texels cubiertos (y su margen dilatado) del atlas, aplanados a vectores."""

    def __init__(self, m):
        self.m = m
        self.size = m['size']
        self.idx = np.nonzero(m['filled'].ravel())[0]
        f = lambda a: a.reshape(-1, *a.shape[2:])[self.idx]
        self.P = f(m['pos'])
        self.N = f(m['nrm'])
        self.T = f(m['tan'])
        self.S = f(m['sgn'])
        self.tag = f(m['tag'])
        self.obj = f(m['obj'])
        self.ex = f(m['ex'])
        self.texel = f(m['texel'])
        n = len(self.idx)
        self.col = np.full((n, 3), 0.5)        # sRGB 0..1
        self.rough = np.full(n, 0.8)
        self.metal = np.zeros(n)
        self.ao = np.ones(n)
        self.height = np.zeros(n)              # metros (detalle fino -> normales)
        self.nb = np.tile([0.0, 0.0, 1.0], (n, 1))   # normal "horneada" en espacio tangente

    def n(self):
        return len(self.idx)

    def img(self, vals, fill=0.0):
        H = W = self.size
        sh = (H * W,) + vals.shape[1:]
        out = np.full(sh, fill, np.float64)
        out[self.idx] = vals
        return out.reshape((H, W) + vals.shape[1:])

    def from_img(self, im):
        return im.reshape(-1, *im.shape[2:])[self.idx]

    def tbn(self, sel):
        N = normalize(self.N[sel])
        T = normalize(self.T[sel] - N * np.sum(self.T[sel] * N, 1, keepdims=True))
        B = self.S[sel][:, None] * np.cross(N, T)
        return T, B, N

    def set_world_normal(self, sel, nw, strength=1.0):
        """Escribe una normal del objeto (glTF) como normal tangente "horneada"."""
        T, B, N = self.tbn(sel)
        nw = normalize(nw)
        t = np.stack([np.sum(nw * T, 1), np.sum(nw * B, 1), np.sum(nw * N, 1)], 1)
        if strength != 1.0:
            t[:, :2] *= strength
        t[:, 2] = np.maximum(t[:, 2], 0.05)
        self.nb[sel] = normalize(t)


def mix(a, b, t):
    t = np.clip(np.asarray(t, np.float64), 0, 1)
    if t.ndim == 1:
        t = t[:, None]
    return a * (1 - t) + np.asarray(b, np.float64) * t


def height_normals(cv, strength=1.0):
    """Normales tangentes del mapa de alturas (m), con el tamaño real del texel (de bath)."""
    m = cv.m
    h = cv.img(cv.height)
    pos = m['pos']
    lu = np.linalg.norm(np.roll(pos, -1, 1) - np.roll(pos, 1, 1), axis=2)
    lv = np.linalg.norm(np.roll(pos, -1, 0) - np.roll(pos, 1, 0), axis=2)
    dhu = np.roll(h, -1, 1) - np.roll(h, 1, 1)
    dhv = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    lim = m['texel'] * 6
    su = np.where((lu > 1e-7) & (lu < lim), dhu / np.maximum(lu, 1e-7), 0.0)
    sv = np.where((lv > 1e-7) & (lv < lim), dhv / np.maximum(lv, 1e-7), 0.0)
    n = np.stack([-su * strength, -sv * strength, np.ones_like(h)], -1)
    return cv.from_img(normalize(n))


def combine_normals(nb, nd):
    """Mezcla 'whiteout' de la normal horneada nb y la de detalle nd (espacio tangente)."""
    return normalize(np.stack([nb[:, 0] + nd[:, 0], nb[:, 1] + nd[:, 1], nb[:, 2] * nd[:, 2]], 1))


# ------------------------------------------------------------------ imágenes


def lin2srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def srgb2lin(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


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
    tmp.file_format = 'PNG' if ch == 4 or path.lower().endswith('.png') else 'JPEG'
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


def blur_img(a, r=1, passes=1):
    """Desenfoque de caja separable sobre los dos primeros ejes."""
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


# ------------------------------------------------------------------ materiales


def _gltf_output_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def atlas_material(name, base_img=None, orm_img=None, nrm_img=None, nrm_strength=1.0, use_occlusion=True):
    """Principled BSDF exportable: color, ORM (R oclusión, G rugosidad, B metal) y normales."""
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = 1.0
    b.inputs['Metallic'].default_value = 1.0 if orm_img is not None else 0.0
    if base_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = base_img, (-700, 300)
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    if orm_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = orm_img, (-900, 0)
        sep = nt.nodes.new('ShaderNodeSeparateColor')
        sep.location = (-600, 0)
        nt.links.new(t.outputs['Color'], sep.inputs['Color'])
        nt.links.new(sep.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(sep.outputs['Blue'], b.inputs['Metallic'])
        if use_occlusion:
            gn = nt.nodes.new('ShaderNodeGroup')
            gn.node_tree = _gltf_output_group()
            gn.location = (-300, -400)
            nt.links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    if nrm_img is not None:
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = nrm_img, (-900, -350)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.location = (-600, -350)
        nm.inputs['Strength'].default_value = nrm_strength
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], b.inputs['Normal'])
    m.use_backface_culling = True
    return m


# ------------------------------------------------------------------ AO (Cycles)


def bake_ao(objs, size=1024, samples=16, distance=0.10):
    """Hornea oclusión ambiental (Cycles CPU) en una imagen compartida por estos objetos.
    Todos los objetos visibles de la escena hacen sombra (paredes de ayuda incluidas)."""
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
    select_only(objs, objs[0])
    bpy.ops.object.bake(type='AO', margin=8, use_clear=True, target='IMAGE_TEXTURES')
    a = np.empty(size * size * 4, np.float32)
    img.pixels.foreach_get(a)
    ao = a.reshape(size, size, 4)[..., 0].astype(np.float64)
    for m, nd in added:
        m.node_tree.nodes.remove(nd)
    bpy.data.images.remove(img)
    return ao


# ------------------------------------------------------------------ exportación y lectura


def export_glb(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    select_only(objs, objs[0])
    opts = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_image_format='AUTO', export_image_quality=92, export_normals=True,
                export_tangents=True, export_texcoords=True, export_materials='EXPORT',
                export_cameras=False, export_lights=False, export_animations=False, export_extras=False,
                export_attributes=False)
    try:
        bpy.ops.export_scene.gltf(**opts)
    except TypeError as e:
        print('[export] opciones reducidas:', e)
        opts.pop('export_attributes', None)
        bpy.ops.export_scene.gltf(**opts)
    return os.path.getsize(path)


def _img_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    i = 2
    while i < len(b) - 9:
        if b[i] != 0xFF:
            i += 1
            continue
        mk = b[i + 1]
        if mk in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    return None


def glb_report(path):
    """Resumen leído directamente del .glb (sin Blender): nodos raíz, triángulos y cajas por nodo."""
    data = open(path, 'rb').read()
    jlen = struct.unpack('<I', data[12:16])[0]
    js = json.loads(data[20:20 + jlen])
    bin0 = 20 + jlen + 8
    nodes = js.get('nodes', [])
    roots = js['scenes'][js.get('scene', 0)]['nodes']
    out = {'bytes': len(data), 'roots': [], 'materials': [m.get('name') for m in js.get('materials', [])],
           'images': []}

    def node_info(i):
        n = nodes[i]
        info = {'name': n.get('name'), 'translation': n.get('translation', [0, 0, 0]),
                'rotation': n.get('rotation', [0, 0, 0, 1]), 'scale': n.get('scale', [1, 1, 1])}
        tris, lo, hi = 0, np.full(3, np.inf), np.full(3, -np.inf)
        if 'mesh' in n:
            for p in js['meshes'][n['mesh']]['primitives']:
                if 'indices' in p:
                    tris += js['accessors'][p['indices']]['count'] // 3
                a = js['accessors'][p['attributes']['POSITION']]
                lo = np.minimum(lo, a['min'])
                hi = np.maximum(hi, a['max'])
            info['attributes'] = sorted(js['meshes'][n['mesh']]['primitives'][0]['attributes'].keys())
            info['material'] = [js['materials'][p['material']]['name'] for p in js['meshes'][n['mesh']]['primitives']
                                if 'material' in p]
        info['tris'] = tris
        info['bbox'] = (lo.round(4).tolist(), hi.round(4).tolist()) if tris else None
        info['children'] = [nodes[c].get('name') for c in n.get('children', [])]
        return info

    for r in roots:
        out['roots'].append(node_info(r))
    out['tris'] = sum(r['tris'] for r in out['roots'])
    for im in js.get('images', []):
        bv = js['bufferViews'][im['bufferView']]
        b = data[bin0 + bv.get('byteOffset', 0): bin0 + bv.get('byteOffset', 0) + bv['byteLength']]
        out['images'].append((im.get('name'), im.get('mimeType'), _img_size(b), bv['byteLength']))
    mats = []
    for m in js.get('materials', []):
        pb = m.get('pbrMetallicRoughness', {})
        mats.append({'name': m.get('name'), 'metal': pb.get('metallicFactor'), 'rough': pb.get('roughnessFactor'),
                     'tex': [k for k in ('baseColorTexture', 'metallicRoughnessTexture') if k in pb]
                     + [k for k in ('normalTexture', 'occlusionTexture', 'emissiveTexture') if k in m],
                     'doubleSided': m.get('doubleSided', False), 'alpha': m.get('alphaMode', 'OPAQUE'),
                     'extensions': list(m.get('extensions', {}).keys())})
    out['material_detail'] = mats
    out['extensionsUsed'] = js.get('extensionsUsed', [])
    return out
