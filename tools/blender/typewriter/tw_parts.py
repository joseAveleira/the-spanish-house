# Piezas duras de la máquina de escribir (bmesh, ejes glTF) y letras rasterizadas.
# Cada constructor devuelve un objeto de Blender ya enlazado a la escena, con la geometría en su
# sitio (sin transformación de objeto). finish() deja cada pieza lista para el atlas: sombreado
# suave con aristas vivas y normales ponderadas, UV en metros x densidad, etiqueta por cara y
# extras por esquina (ex0 = convexidad, para el desgaste de la pintura; o lo que se pida).
# text_tris()/raster2d() sacan las letras de un objeto de texto de Blender (fuente de serie) a un
# mapa de cobertura con supermuestreo: las teclas y la marca se pintan con eso.
import math
import os

import bmesh
import bpy
import numpy as np

import tw_util as U

normalize = U.normalize


def _bl(p):
    """Punto glTF -> tupla de Blender."""
    return (float(p[0]), float(-p[2]), float(p[1]))


def bm_object(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.update()
    return U.link(bpy.data.objects.new(name, me))


def _bevel(bm, offset, seg, min_deg=0.0):
    if offset <= 0:
        return
    es = [e for e in bm.edges if len(e.link_faces) == 2 and (min_deg <= 0 or e.calc_face_angle(0.0) > math.radians(min_deg))]
    if es:
        bmesh.ops.bevel(bm, geom=es, offset=offset, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)


def prism(name, prof, x0, x1, bevel=0.0, seg=2, min_deg=20.0):
    """Perfil (z, y) glTF (polígono simple) extruido en X de x0 a x1; bisel en las aristas cuyo
    ángulo pase de min_deg."""
    bm = bmesh.new()
    vs = [bm.verts.new(_bl((x0, y, z))) for z, y in prof]
    f = bm.faces.new(vs)
    bm.normal_update()
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, verts=nv, vec=(x1 - x0, 0.0, 0.0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    _bevel(bm, bevel, seg, min_deg)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm_object(name, bm)


def rbox(name, c, s, bevel=0.0, seg=2, rot=None):
    """Caja (centro c, tamaño s en glTF) con las aristas redondeadas; rot: matriz 3x3 glTF opcional
    (gira alrededor del centro)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(s[0], s[2], s[1]), verts=bm.verts)
    _bevel(bm, bevel, seg)
    if rot is not None:
        R = np.asarray(rot, np.float64)
        for v in bm.verts:
            v.co = _bl(R @ U.bl2gl(np.array(v.co[:])))
    bmesh.ops.translate(bm, vec=_bl(c), verts=bm.verts)
    bm.normal_update()
    return bm_object(name, bm)


def frame_of(axis, ref=None):
    """Base ortonormal (a, u, w) con a = eje (u, hacia ref si se da)."""
    a = normalize(np.asarray(axis, np.float64))
    if ref is not None:
        u = normalize(np.asarray(ref, np.float64) - a * np.dot(ref, a))
    else:
        r0 = np.array([0.0, 1.0, 0.0]) if abs(a[1]) < 0.9 else np.array([1.0, 0.0, 0.0])
        u = normalize(np.cross(r0, a))
    w = np.cross(a, u)
    return a, u, w


def lathe(name, prof, c=(0.0, 0.0, 0.0), axis=(0.0, 1.0, 0.0), segs=16, cap0=False, cap1=False,
          arc=None, phase=0.0, ref=None):
    """Torno: prof [(r, h)] de un extremo al otro a lo largo del eje, centro c. r = 0 hace punta.
    El perfil se recorre con el material a la izquierda (r a la derecha, h arriba): subir por la
    pared de fuera, volver por arriba hacia el eje... así las caras miran hacia fuera sin más
    (normal = (dh, -dr) en el plano r-h). Tapas planas opcionales (n-gonos) en el primer anillo
    (mira hacia -eje) y en el último (+eje). arc = (a0, a1) en radianes: solo ese tramo (abierto
    por los lados). ref: dirección del ángulo 0."""
    a, u, w = frame_of(axis, ref)
    c = np.asarray(c, np.float64)
    full = arc is None
    th = phase + 2 * np.pi * np.arange(segs) / segs if full else np.linspace(arc[0], arc[1], segs + 1)
    bm = bmesh.new()
    rings = []
    for r, h in prof:
        if r <= 1e-9:
            rings.append([bm.verts.new(_bl(c + a * h))])
        else:
            rings.append([bm.verts.new(_bl(c + a * h + r * (math.cos(t) * u + math.sin(t) * w))) for t in th])
    n = len(th)
    cols = n if full else n - 1
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        if len(A) == 1 and len(B) == 1:
            continue
        for j in range(cols):
            j1 = (j + 1) % n
            if len(A) == 1:
                q = [A[0], B[j1], B[j]]
            elif len(B) == 1:
                q = [A[j], A[j1], B[0]]
            else:
                q = [A[j], A[j1], B[j1], B[j]]
            try:
                bm.faces.new(q)
            except ValueError:
                pass
    if cap0 and full and len(rings[0]) > 2:
        bm.faces.new(rings[0][::-1])
    if cap1 and full and len(rings[-1]) > 2:
        bm.faces.new(rings[-1])
    bm.normal_update()
    return bm_object(name, bm)


def cyl(name, c, r, h, axis=(0.0, 1.0, 0.0), segs=16, cap0=True, cap1=True, phase=0.0):
    """Cilindro de radio r y alto h centrado en c a lo largo del eje."""
    return lathe(name, [(r, -h / 2), (r, h / 2)], c, axis, segs, cap0, cap1, phase=phase)


def tube(name, pts, radii, sides=8, flat=1.0, up=(0.0, 1.0, 0.0), cap0=True, cap1=True, spin=0.0, flat_n=False):
    """Tubo por una polilínea (pts glTF); radii por punto; flat < 1 aplasta la sección en la
    binormal (o en la normal, 'up', si flat_n: palancas planas tumbadas). Tapas planas. Con el marco
    de transporte (T, N, B = T x N) y el ángulo creciente de N a B, las caras salen hacia fuera."""
    P = np.asarray(pts, np.float64)
    R = np.broadcast_to(np.asarray(radii, np.float64), (len(P),))
    T, N, B = U.frames(P, up)
    fn, fb = (flat, 1.0) if flat_n else (1.0, flat)
    bm = bmesh.new()
    th = spin + 2 * np.pi * np.arange(sides) / sides
    rings = [[bm.verts.new(_bl(P[i] + R[i] * (fn * math.cos(t) * N[i] + fb * math.sin(t) * B[i]))) for t in th] for i in range(len(P))]
    for i in range(len(P) - 1):
        for j in range(sides):
            j1 = (j + 1) % sides
            bm.faces.new([rings[i][j], rings[i][j1], rings[i + 1][j1], rings[i + 1][j]])
    if cap0:
        bm.faces.new(rings[0][::-1])
    if cap1:
        bm.faces.new(rings[-1])
    bm.normal_update()
    return bm_object(name, bm)


def ngon(name, pts):
    """Una cara plana (n-gono) por puntos glTF, antihoraria vista desde fuera."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(_bl(p)) for p in pts])
    bm.normal_update()
    return bm_object(name, bm)


def band(name, top, bot, thick=0.0004):
    """Cinta fina entre una tira de puntos de arriba y otra de abajo (una caja delgada por tramo)."""
    top = np.asarray(top, np.float64)
    bot = np.asarray(bot, np.float64)
    bm = bmesh.new()
    n = len(top)
    V = []
    for i in range(n):
        t = top[min(i + 1, n - 1)] - top[max(i - 1, 0)]
        o = normalize(np.cross(t, top[i] - bot[i])) * thick / 2
        V.append([bm.verts.new(_bl(top[i] + o)), bm.verts.new(_bl(bot[i] + o)),
                  bm.verts.new(_bl(bot[i] - o)), bm.verts.new(_bl(top[i] - o))])
    for i in range(n - 1):
        for k in range(4):
            k1 = (k + 1) % 4
            bm.faces.new([V[i][k], V[i][k1], V[i + 1][k1], V[i + 1][k]])
    bm.faces.new(V[0][::-1])
    bm.faces.new(V[-1])
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return bm_object(name, bm)


def join_objs(objs, name):
    objs = [o for o in objs if o is not None]
    if len(objs) == 1:
        objs[0].name = name
        objs[0].data.name = name
        return objs[0]
    return U.join(objs, name)


def apply_mods(ob):
    U.select_only([ob], ob)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob], selected_editable_objects=[ob]):
        for m in list(ob.modifiers):
            bpy.ops.object.modifier_apply(modifier=m.name)


def convexity(ob):
    """Convexidad por vértice (≈ seno del ángulo con los vecinos: > 0 en las aristas vivas)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    cv = np.zeros(len(bm.verts))
    for v in bm.verts:
        acc, n = 0.0, 0
        for e in v.link_edges:
            d = v.co - e.other_vert(v).co
            L = d.length
            if L > 1e-9:
                acc += v.normal.dot(d) / L
                n += 1
        cv[v.index] = acc / max(n, 1)
    bm.free()
    return cv


def set_corner(ob, name, vals):
    me = ob.data
    a = me.attributes.get(name) or me.attributes.new(name, 'FLOAT', 'CORNER')
    a.data.foreach_set('value', np.asarray(vals, np.float32))


def cull_faces(ob, fn):
    """Borra las caras que nadie ve (fn(C, N) -> True: centro y normal glTF de cada cara)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    C = U.bl2gl(np.array([f.calc_center_median()[:] for f in bm.faces]))
    N = U.bl2gl(np.array([f.normal[:] for f in bm.faces]))
    dead = [f for f, k in zip(bm.faces, fn(C, N)) if k]
    if dead:
        bmesh.ops.delete(bm, geom=dead, context='FACES')
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.update()


def finish(ob, tag, density=1.0, sharp=33.0, weighted=True, angle=60.0, ex=None, conv=True, cull=None):
    """Acaba una pieza: sombreado suave con aristas vivas por ángulo y normales ponderadas por área,
    UV de 'smart project' a metros x densidad, 'tag' por cara y extras por esquina: ex0 =
    convexidad (si conv); ex(P) -> (n, k) valores por esquina (sustituye a ex0.. desde el principio).
    cull(C, N): caras ocultas que se borran antes (no gastan atlas)."""
    if cull is not None:
        cull_faces(ob, cull)
    me = ob.data
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(sharp))
    nl = len(me.loops)
    lv = np.empty(nl, np.int64)
    me.loops.foreach_get('vertex_index', lv)
    e = np.zeros((nl, 3))
    if conv:
        e[:, 0] = convexity(ob)[lv]
    if ex is not None:
        co = np.empty(len(me.vertices) * 3)
        me.vertices.foreach_get('co', co)
        P = U.bl2gl(co.reshape(-1, 3))[lv]
        vals = np.asarray(ex(P), np.float64).reshape(nl, -1)
        e[:, :vals.shape[1]] = vals
    for k in range(3):
        set_corner(ob, 'ex%d' % k, e[:, k])
    U.set_face_attr(me, 'tag', np.full(len(me.polygons), int(tag), np.int32))
    if weighted:
        m = ob.modifiers.new('wn', 'WEIGHTED_NORMAL')
        m.mode = 'FACE_AREA'
        m.keep_sharp = True
        m.weight = 50
        apply_mods(ob)
    U.select_only([ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=0.0, area_weight=0.0,
                             correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    if me.uv_layers.get('UVMap') is None:
        me.uv_layers.active.name = 'UVMap'
    uv = np.empty(nl * 2, np.float32)
    me.uv_layers['UVMap'].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2).astype(np.float64)
    a3, auv = 0.0, 0.0
    for p in me.polygons:
        a3 += p.area
        q = uv[list(p.loop_indices)]
        auv += 0.5 * abs(np.sum(q[:, 0] * np.roll(q[:, 1], -1) - np.roll(q[:, 0], -1) * q[:, 1]))
    k = math.sqrt(a3 / max(auv, 1e-12)) * density
    me.uv_layers['UVMap'].data.foreach_set('uv', (uv * k).astype(np.float32).ravel())
    return ob


# ------------------------------------------------------------------ letras (texto de Blender -> mapa)


def text_tris(text, font=None, offset=0.0, size=1.0, spacing=1.0, align_y='BOTTOM_BASELINE'):
    """Triángulos 2D (n, 3, 2) de un texto de Blender (unidades de texto; centrado en x, la línea
    base en y = 0) y su caja (min, max)."""
    cu = bpy.data.curves.new('glyph', 'FONT')
    cu.body = text
    cu.align_x = 'CENTER'
    cu.align_y = align_y
    cu.size = size
    cu.space_character = spacing
    if font is not None:
        cu.font = font
    if offset:
        cu.offset = offset
    ob = U.link(bpy.data.objects.new('glyph', cu))
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.calc_loop_triangles()
    V = np.array([v.co[:2] for v in me.vertices], np.float64).reshape(-1, 2)
    T = np.array([t.vertices[:] for t in me.loop_triangles], np.int64).reshape(-1, 3)
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    bpy.data.meshes.remove(me)
    if len(T) == 0:
        return np.zeros((0, 3, 2)), None
    return V[T], (V.min(0), V.max(0))


def raster2d(tris, W, H, box, ss=4):
    """Cobertura 0..1 (H, W) de triángulos 2D dentro de box = (x0, y0, x1, y1); fila 0 = arriba."""
    x0, y0, x1, y1 = box
    Ws, Hs = W * ss, H * ss
    img = np.zeros((Hs, Ws), bool)
    sx, sy = Ws / (x1 - x0), Hs / (y1 - y0)
    for t in tris:
        px = (t[:, 0] - x0) * sx - 0.5
        py = (y1 - t[:, 1]) * sy - 0.5
        xa, xb = max(int(math.floor(px.min())), 0), min(int(math.ceil(px.max())), Ws - 1)
        ya, yb = max(int(math.floor(py.min())), 0), min(int(math.ceil(py.max())), Hs - 1)
        if xb < xa or yb < ya:
            continue
        X, Y = np.meshgrid(np.arange(xa, xb + 1, dtype=np.float64), np.arange(ya, yb + 1, dtype=np.float64))
        (ax, bx, cx), (ay, by, cy) = px, py
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-12:
            continue
        l0 = ((by - cy) * (X - cx) + (cx - bx) * (Y - cy)) / d
        l1 = ((cy - ay) * (X - cx) + (ax - cx) * (Y - cy)) / d
        ins = (l0 >= 0) & (l1 >= 0) & (1 - l0 - l1 >= 0)
        img[ya:yb + 1, xa:xb + 1] |= ins
    return img.reshape(H, ss, W, ss).mean(axis=(1, 3))


def sample2d(img, x, y):
    """Muestra bilineal de img (H, W) en coordenadas de píxel (x a la derecha, y hacia abajo)."""
    H, W = img.shape
    x = np.clip(np.asarray(x, np.float64) - 0.5, 0, W - 1.001)
    y = np.clip(np.asarray(y, np.float64) - 0.5, 0, H - 1.001)
    i, j = np.floor(y).astype(np.int64), np.floor(x).astype(np.int64)
    fy, fx = y - i, x - j
    a = img[i, j] * (1 - fx) + img[i, j + 1] * fx
    b = img[i + 1, j] * (1 - fx) + img[i + 1, j + 1] * fx
    return a * (1 - fy) + b * fy


def export_glb(objs, path, tangents=False):
    """Como tw_util.export_glb, sin tangentes (el juego funde la malla en un lote y las quita)."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    U.select_only(objs, objs[0])
    opts = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                export_image_format='AUTO', export_image_quality=92, export_normals=True,
                export_tangents=tangents, export_texcoords=True, export_materials='EXPORT',
                export_cameras=False, export_lights=False, export_animations=False, export_extras=False,
                export_attributes=False)
    try:
        bpy.ops.export_scene.gltf(**opts)
    except TypeError as e:
        print('[export] opciones reducidas:', e)
        opts.pop('export_attributes', None)
        bpy.ops.export_scene.gltf(**opts)
    return os.path.getsize(path)
