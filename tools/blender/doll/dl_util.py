# Utilidades del generador de la muñeca: ruido, SDF, mallas desde numpy y tubos.
# Blender 5.x + numpy. Unidades en metros, ejes de Blender (Z arriba).
import math
import numpy as np
import bpy

# ------------------------------------------------------------------ ruido

_MASK = np.uint64(0xFFFFFFFF)


def _hash(ix, iy, iz, seed=0):
    """Hash entero -> [0,1). Admite enteros negativos (se envuelven a uint64)."""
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


def tnoise2(u, v, pu, pv, seed=0):
    """Ruido de valor 2D periódico (u, v en celdas; periodo pu x pv celdas)."""
    i = np.floor(u)
    j = np.floor(v)
    wu = _fade(u - i)
    wv = _fade(v - j)
    i = i.astype(np.int64)
    j = j.astype(np.int64)
    z = np.zeros_like(i)

    def h(a, b):
        return _hash(np.mod(a, pu), np.mod(b, pv), z, seed)

    return (h(i, j) * (1 - wu) + h(i + 1, j) * wu) * (1 - wv) + (h(i, j + 1) * (1 - wu) + h(i + 1, j + 1) * wu) * wv


def tfbm2(u, v, pu, pv, octaves=4, seed=0, gain=0.5):
    """fBm periódico en [0,1)x[0,1) (u, v normalizados)."""
    s, tot, amp = 0.0, 0.0, 1.0
    for o in range(octaves):
        a, b = pu * 2 ** o, pv * 2 ** o
        s = s + amp * tnoise2(u * a, v * b, a, b, seed + 31 * o)
        tot += amp
        amp *= gain
    return s / tot


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)

# ------------------------------------------------------------------ SDF


def sd_ellipsoid(p, c, r):
    """Distancia aproximada a un elipsoide (cota de I. Quilez)."""
    r = np.asarray(r, np.float64)
    q = (p - np.asarray(c, np.float64)) / r
    k0 = np.linalg.norm(q, axis=1)
    k1 = np.linalg.norm(q / r, axis=1)
    return k0 * (k0 - 1.0) / np.maximum(k1, 1e-12)


def sd_ellipsoid_rot(p, c, r, m):
    """Elipsoide girado: m (3x3) tiene por columnas los ejes locales."""
    q = (p - np.asarray(c, np.float64)) @ np.asarray(m, np.float64)
    return sd_ellipsoid(q, (0.0, 0.0, 0.0), r)


def sd_capsule(p, a, b, r):
    a = np.asarray(a, np.float64)
    b = np.asarray(b, np.float64)
    pa = p - a
    ba = b - a
    h = np.clip((pa @ ba) / (ba @ ba), 0.0, 1.0)
    return np.linalg.norm(pa - h[:, None] * ba, axis=1) - r


def smin(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0.0, 1.0)
    return b * (1.0 - h) + a * h - k * h * (1.0 - h)


def smax(a, b, k):
    return -smin(-a, -b, k)


def sdf_grad(fn, p, h=1.5e-4):
    """Gradiente normalizado del SDF por diferencias centrales."""
    g = np.zeros_like(p)
    for i in range(3):
        e = np.zeros(3)
        e[i] = h
        g[:, i] = fn(p + e) - fn(p - e)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)


def radial_surface(fn, dirs, t_out, t_in, step=0.0008, iters=16, chunk=60000):
    """Distancia radial a la superficie más exterior del SDF a lo largo de 'dirs'
    (rayos desde el origen). Marcha desde fuera hacia dentro y bisección."""
    dirs = np.asarray(dirs, np.float64)
    out = np.empty(len(dirs))
    n_steps = int(math.ceil((t_out - t_in) / step))
    for c0 in range(0, len(dirs), chunk):
        d = dirs[c0:c0 + chunk]
        lo = np.full(len(d), t_in)          # dentro
        hi = np.full(len(d), t_out)         # fuera
        found = np.zeros(len(d), bool)
        t = t_out
        for _ in range(n_steps):
            t2 = t - step
            inside = fn(d * t2) < 0.0
            newly = inside & ~found
            lo[newly] = t2
            hi[newly] = t
            found |= newly
            if found.all():
                break
            t = t2
        for _ in range(iters):
            mid = 0.5 * (lo + hi)
            ins = fn(d * mid[:, None]) < 0.0
            lo = np.where(ins, mid, lo)
            hi = np.where(ins, hi, mid)
        out[c0:c0 + chunk] = 0.5 * (lo + hi)
    return out


def radial_refine(fn, dirs, t_guess, span=0.004, iters=14, chunk=120000):
    """Igual que radial_surface pero partiendo de una estimación (más rápido)."""
    out = np.empty(len(dirs))
    for c0 in range(0, len(dirs), chunk):
        d = dirs[c0:c0 + chunk]
        g = t_guess[c0:c0 + chunk]
        lo = g - span
        hi = g + span
        bad = (fn(d * lo[:, None]) >= 0.0) | (fn(d * hi[:, None]) < 0.0)
        for _ in range(iters):
            mid = 0.5 * (lo + hi)
            ins = fn(d * mid[:, None]) < 0.0
            lo = np.where(ins, mid, lo)
            hi = np.where(ins, hi, mid)
        res = 0.5 * (lo + hi)
        if bad.any():
            idx = np.nonzero(bad)[0]
            res[idx] = radial_surface(fn, d[idx], 0.1, 0.005)
        out[c0:c0 + chunk] = res
    return out

# ------------------------------------------------------------------ mallas


def link(ob, coll=None):
    (coll or bpy.context.scene.collection).objects.link(ob)
    return ob


def loops_uv(faces, uv, wrap_u=False):
    """UV por vértice -> UV por esquina (orden de from_pydata). Arregla la costura en u."""
    out = []
    for f in faces:
        uu = uv[list(f)].copy()
        if wrap_u and uu[:, 0].max() - uu[:, 0].min() > 0.5:
            uu[uu[:, 0] < 0.5, 0] += 1.0
        out.append(uu)
    return np.concatenate(out) if out else np.zeros((0, 2))


def make_mesh(name, verts, faces, uv_loops=None, mat_index=0, smooth=True, ref_center=None):
    """Crea un objeto malla. Si se da ref_center, orienta las caras hacia fuera de ese punto."""
    verts = np.asarray(verts, np.float64)
    faces = [list(map(int, f)) for f in faces]
    if ref_center is not None:
        c = np.asarray(ref_center, np.float64)
        score = 0.0
        for f in faces[:: max(1, len(faces) // 400)]:
            a, b, d = verts[f[0]], verts[f[1]], verts[f[2]]
            n = np.cross(b - a, d - a)
            score += float(np.dot(n, a - c))
        if score < 0:
            faces = [f[::-1] for f in faces]
            if uv_loops is not None:
                # invierte el orden de las esquinas de cada cara
                parts, k = [], 0
                for f in faces:
                    parts.append(uv_loops[k:k + len(f)][::-1])
                    k += len(f)
                uv_loops = np.concatenate(parts)
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts.tolist(), [], faces)
    if uv_loops is not None:
        lay = me.uv_layers.new(name="UVMap")
        lay.data.foreach_set("uv", np.asarray(uv_loops, np.float32).ravel())
    if mat_index:
        me.polygons.foreach_set("material_index", [mat_index] * len(me.polygons))
    if smooth:
        me.shade_smooth()
    me.update()
    return link(bpy.data.objects.new(name, me))


def grid_quads(rows, cols, wrap=False, flip=False):
    """Quads de una rejilla rows x cols (índice = r*cols + c)."""
    faces = []
    cmax = cols if wrap else cols - 1
    for r in range(rows - 1):
        for c in range(cmax):
            c2 = (c + 1) % cols
            q = [r * cols + c, r * cols + c2, (r + 1) * cols + c2, (r + 1) * cols + c]
            faces.append(q[::-1] if flip else q)
    return faces


def frames(path, up=(0.0, 0.0, 1.0)):
    """Tangentes y marco de transporte paralelo a lo largo de una polilínea."""
    P = np.asarray(path, np.float64)
    T = np.gradient(P, axis=0)
    T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-12)
    up = np.asarray(up, np.float64)
    n0 = up - T[0] * np.dot(up, T[0])
    if np.linalg.norm(n0) < 1e-6:
        n0 = np.array([1.0, 0.0, 0.0]) - T[0] * T[0][0]
    N = np.empty_like(P)
    N[0] = n0 / np.linalg.norm(n0)
    for i in range(1, len(P)):
        v = N[i - 1] - T[i] * np.dot(N[i - 1], T[i])
        N[i] = v / max(np.linalg.norm(v), 1e-12)
    B = np.cross(T, N)
    return T, N, B


def tube(path, radii, n=8, up=(0.0, 0.0, 1.0), cap_start=0, cap_end=0, phase=0.0):
    """Tubo por barrido de un círculo. radii: (M,) o (M,n).
    cap_*: nº de anillos del casquete redondeado (0 = extremo abierto).
    Devuelve (verts, faces, uv_vert) con u = ángulo/2π y v = longitud (m)."""
    P = np.asarray(path, np.float64)
    M = len(P)
    T, N, B = frames(P, up)
    R = np.asarray(radii, np.float64)
    if R.ndim == 1:
        R = np.repeat(R[:, None], n, axis=1)
    phi = phase + 2.0 * math.pi * np.arange(n) / n
    cs, sn = np.cos(phi), np.sin(phi)
    seg = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    rings = []   # (centro, radios, tangente, normal, binormal, v)

    def ring_pts(c, r, Ni, Bi):
        return c[None, :] + r[:, None] * (cs[:, None] * Ni[None, :] + sn[:, None] * Bi[None, :])

    if cap_start:
        r0 = R[0]
        for k in range(cap_start, 0, -1):
            a = 0.5 * math.pi * k / (cap_start + 1)
            rings.append((P[0] - T[0] * r0.mean() * math.sin(a), r0 * math.cos(a), N[0], B[0], -r0.mean() * math.sin(a)))
        rings.insert(0, ('apex', P[0] - T[0] * R[0].mean(), -R[0].mean()))
    for i in range(M):
        rings.append((P[i], R[i], N[i], B[i], seg[i]))
    if cap_end:
        r1 = R[-1]
        for k in range(1, cap_end + 1):
            a = 0.5 * math.pi * k / (cap_end + 1)
            rings.append((P[-1] + T[-1] * r1.mean() * math.sin(a), r1 * math.cos(a), N[-1], B[-1], seg[-1] + r1.mean() * math.sin(a)))
        rings.append(('apex', P[-1] + T[-1] * R[-1].mean(), seg[-1] + R[-1].mean()))

    verts, uvs, starts = [], [], []
    for rg in rings:
        starts.append(len(verts))
        if isinstance(rg[0], str):
            verts.append(rg[1])
            uvs.append((0.5, rg[2]))
        else:
            c, r, Ni, Bi, v = rg
            pts = ring_pts(c, r, Ni, Bi)
            verts.extend(pts)
            uvs.extend([(j / n, v) for j in range(n)])
    faces = []
    for k in range(len(rings) - 1):
        a_apex = isinstance(rings[k][0], str)
        b_apex = isinstance(rings[k + 1][0], str)
        sa, sb = starts[k], starts[k + 1]
        for j in range(n):
            j2 = (j + 1) % n
            if a_apex:
                faces.append([sa, sb + j2, sb + j])
            elif b_apex:
                faces.append([sa + j, sa + j2, sb])
            else:
                faces.append([sa + j, sa + j2, sb + j2, sb + j])
    return np.array(verts), faces, np.array(uvs)


def catmull(points, samples):
    """Curva Catmull-Rom (centrípeta simple) que pasa por los puntos."""
    P = np.asarray(points, np.float64)
    P = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    nseg = len(P) - 3
    for t in np.linspace(0, nseg, samples):
        i = min(int(t), nseg - 1)
        u = t - i
        p0, p1, p2, p3 = P[i], P[i + 1], P[i + 2], P[i + 3]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u ** 3))
    return np.array(out)


def resample(path, n):
    """Remuestrea una polilínea con n puntos equiespaciados por longitud."""
    P = np.asarray(path, np.float64)
    s = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, P[:, i]) for i in range(3)], axis=1)

# ------------------------------------------------------------------ objetos


def join(objs, name):
    """Une objetos en uno solo (el primero recibe el resto)."""
    objs = [o for o in objs if o is not None]
    ctx = {"active_object": objs[0], "selected_editable_objects": objs, "selected_objects": objs, "object": objs[0]}
    with bpy.context.temp_override(**ctx):
        bpy.ops.object.join()
    objs[0].name = name
    objs[0].data.name = name
    return objs[0]


def apply_modifiers(ob):
    """Sustituye la malla por la evaluada (modificadores aplicados)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    old = ob.data
    ob.modifiers.clear()
    ob.data = me
    me.name = old.name
    bpy.data.meshes.remove(old)
    return ob


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def mesh_arrays(ob, world=False):
    me = ob.data
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    v = v.reshape(-1, 3)
    if world:
        m = np.array(ob.matrix_world)
        v = v @ m[:3, :3].T + m[:3, 3]
    tris = []
    me.calc_loop_triangles()
    t = np.empty(len(me.loop_triangles) * 3, np.int64)
    me.loop_triangles.foreach_get("vertices", t)
    return v, t.reshape(-1, 3)
