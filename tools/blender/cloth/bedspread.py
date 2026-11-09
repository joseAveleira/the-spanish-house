# -*- coding: utf-8 -*-
"""Colcha de ganchillo + embozo de la sábana + colchón de lana y almohada larga (cama de hierro).

Uso (desde la raíz del repo):
  blender --background --factory-startup --python tools/blender/cloth/bedspread.py -- [--preview DIR] [--out GLB]

Ejes glTF del .glb: largo en X (cabecero en +X), ancho en Z, Y arriba. Origen = origen del modelo
old_bed_frame girado (centro de la huella, en el suelo). La cama de hierro solo se usa como
colisionador y NO se exporta. UV de colcha y sábana en metros (1 unidad = 1 m).
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

OPT = C.cli({'out': os.path.join(C.OUT_DIR, 'bedspread.glb'), 'preview': '', 'frames': '110'})

# ---------------------------------------------------------------- parámetros
MATT = dict(L=1.90, H=0.20, W=0.86, r=0.045, crown=0.012)        # colchón de lana
BOL = dict(L=0.82, a=0.09, b=0.075, sink=0.01, back=0.06)        # almohada larga (a: semieje X)
SPREAD = dict(W=1.90, foot=-0.94, head_gap=0.017, cell=0.03, flat=0.47, angle=50.0,
              lift=0.02, flare=0.22, wob=0.035, noise=0.0011)
SHEET = dict(w=0.25, W=1.28, cell_u=0.03, cell_v=0.028, gap=0.015, flat=0.47, angle=50.0, lip=0.006,
             flare=0.15, wob=0.02, noise=0.0008)
BUDGET = 8800

CLOTH_SPREAD = dict(quality=10, mass=0.35, air_damping=1.5, tension_stiffness=30.0,
                    compression_stiffness=30.0, shear_stiffness=8.0, bending_stiffness=0.1,
                    tension_damping=5.0, compression_damping=5.0, shear_damping=5.0,
                    bending_damping=0.5)
CLOTH_SHEET = dict(quality=10, mass=0.15, air_damping=1.0, tension_stiffness=15.0,
                   compression_stiffness=15.0, shear_stiffness=5.0, bending_stiffness=0.15,
                   bending_damping=0.5)
COLL = dict(collision_quality=4, distance_min=0.003, use_self_collision=True,
            self_distance_min=0.003, friction=5.0)


# ---------------------------------------------------------------- cama (solo medida y colisión)
def slice_y(obj, y0):
    """Puntos donde los triángulos cortan el plano horizontal y = y0 (ejes glTF)."""
    me = obj.data
    me.calc_loop_triangles()
    tri = np.zeros(len(me.loop_triangles) * 3, dtype=np.int64)
    me.loop_triangles.foreach_get('vertices', tri)
    T = C.verts_gl(obj)[tri.reshape(-1, 3)]
    ys = T[:, :, 1] - y0
    out = []
    for a, b in ((0, 1), (1, 2), (2, 0)):
        s = ys[:, a] * ys[:, b] < 0
        t = ys[s, a] / (ys[s, a] - ys[s, b])
        out.append(T[s, a] + (T[s, b] - T[s, a]) * t[:, None])
    return np.concatenate(out)


def load_frame():
    fr = C.import_gltf(os.path.join(C.MODELS, 'old_bed_frame', 'old_bed_frame_1k.gltf'), 'bed_frame')
    g = C.verts_gl(fr)
    head_z = g[g[:, 1] > 1.0, 2].mean()          # cabecero = barrotes más altos
    fr.rotation_euler = (0, 0, -math.pi / 2 if head_z < 0 else math.pi / 2)
    C.apply_transform(fr)
    g = C.verts_gl(fr)
    m = (np.abs(g[:, 0]) < 0.6) & (np.abs(g[:, 2]) < 0.3) & (g[:, 1] < 0.8)
    support = float(g[m, 1].max())               # tela metálica del somier
    pts = slice_y(fr, 0.62)                       # postes y barrotes a media altura
    head_in = float(pts[pts[:, 0] > 0.5, 0].min())
    foot_in = float(pts[pts[:, 0] < -0.5, 0].max())
    xc = 0.5 * (head_in + foot_in)
    zc = 0.5 * (float(pts[:, 2].max()) + float(pts[:, 2].min()))
    info = dict(support=support, head_in=head_in, foot_in=foot_in, xc=xc, zc=zc,
                bbox_min=g.min(0).round(4).tolist(), bbox_max=g.max(0).round(4).tolist())
    print('FRAME', info)
    return fr, info


def frame_collider(fr, F):
    """Copia de la cama sin la tela metálica (queda bajo el colchón) para colisión."""
    col = fr.copy()
    col.data = fr.data.copy()
    col.name = 'bed_frame_collider'
    C.link(col)
    bm = bmesh.new()
    bm.from_mesh(col.data)
    kill = [v for v in bm.verts
            if F['support'] - 0.05 < v.co.z < F['support'] + 0.02
            and abs(-v.co.y - F['zc']) < 0.355 and abs(v.co.x - F['xc']) < 0.93]
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    bm.to_mesh(col.data)
    bm.free()
    col.hide_render = True
    C.add_collider(col, thick=0.003, friction=5.0)
    return col


# ---------------------------------------------------------------- colchón y almohada
def rounded_box(name, size, center, r, seg=(6, 1, 3), seg_r=2, crown=0.0):
    """Caja redondeada (ejes glTF) con UV en metros y abombado superior opcional."""
    half = [s * 0.5 for s in size]
    inner = [h - r for h in half]

    def coords(h, n):
        edge = [h - r + r * math.tan(math.radians(45.0 * k / seg_r)) for k in range(1, seg_r + 1)]
        mid = [-(h - r) + 2 * (h - r) * k / n for k in range(n + 1)]
        return [-e for e in reversed(edge)] + mid + edge

    ax = [coords(half[i], seg[i]) for i in range(3)]
    bm = bmesh.new()
    vmap = {}

    def vert(p):
        key = tuple(round(c, 6) for c in p)
        if key not in vmap:
            vmap[key] = bm.verts.new(p)
        return vmap[key]

    # seis caras de una caja subdividida
    for axis in range(3):
        a1, a2 = [k for k in range(3) if k != axis]
        for side in (-1, 1):
            c1, c2 = ax[a1], ax[a2]
            for i in range(len(c1) - 1):
                for j in range(len(c2) - 1):
                    quad = []
                    for (ii, jj) in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                        p = [0.0, 0.0, 0.0]
                        p[axis] = side * half[axis]
                        p[a1] = c1[ii]
                        p[a2] = c2[jj]
                        quad.append(vert(tuple(p)))
                    bm.faces.new(quad)
    # proyección a caja redondeada + abombado
    for v in bm.verts:
        p = list(v.co)
        q = [max(-inner[k], min(inner[k], p[k])) for k in range(3)]
        d = Vector([p[k] - q[k] for k in range(3)])
        if d.length > 1e-9:
            d = d.normalized() * r
            p = [q[k] + d[k] for k in range(3)]
        if crown and p[1] > 0:
            w = (p[1] / half[1]) * max(0.0, 1 - (p[0] / half[0]) ** 2) * max(0.0, 1 - (p[2] / half[2]) ** 2)
            p[1] += crown * w
        g = (p[0] + center[0], p[1] + center[1], p[2] + center[2])
        v.co = C.gl(*g)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    uvl = bm.loops.layers.uv.new('UVMap')
    for f in bm.faces:
        n = f.normal
        ng = (abs(n.x), abs(n.z), abs(n.y))       # |n| en ejes glTF
        for lp in f.loops:
            x, y, z = C.to_gl(lp.vert.co)
            if ng[1] >= max(ng[0], ng[2]):
                lp[uvl].uv = (z, x)
            elif ng[2] >= ng[0]:
                lp[uvl].uv = (y, x)
            else:
                lp[uvl].uv = (z, y)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return C.link(bpy.data.objects.new(name, me))


def bolster(name, L, a, b, center, nseg=12, nring=14, p=6.0):
    """Almohada larga: cilindro elíptico a lo largo de Z con extremos redondeados."""
    xc, yc, zc = center
    verts, uvs, faces = [], [], []
    ss = [0.5 * L * math.sin(0.5 * math.pi * (-1 + 2 * k / (nring - 1))) * 0.985 for k in range(nring)]
    for s in ss:
        f = (1 - abs(2 * s / L) ** p) ** (1 / p)
        for i in range(nseg):
            t = 2 * math.pi * i / nseg
            verts.append(C.gl(xc + a * f * math.cos(t), yc + b * f * math.sin(t), zc + s))
            uvs.append((t / (2 * math.pi) * 0.52, s))
    for k in range(nring - 1):
        for i in range(nseg):
            i2 = (i + 1) % nseg
            faces.append((k * nseg + i, k * nseg + i2, (k + 1) * nseg + i2, (k + 1) * nseg + i))
    c0 = len(verts)
    verts.append(C.gl(xc, yc, zc - 0.5 * L))
    uvs.append((0.26, -0.5 * L))
    c1 = len(verts)
    verts.append(C.gl(xc, yc, zc + 0.5 * L))
    uvs.append((0.26, 0.5 * L))
    last = (nring - 1) * nseg
    for i in range(nseg):
        i2 = (i + 1) % nseg
        faces.append((c0, i2, i))
        faces.append((c1, last + i, last + i2))
    obj = C.mesh_object(name, verts, faces, uvs)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    return obj


# ---------------------------------------------------------------- telas
def mattress_top(x, F):
    """Altura de la cara superior del colchón a lo largo del eje central."""
    hx, r = MATT['L'] * 0.5, MATT['r']
    y0 = F['support'] + MATT['H']
    dx = np.abs(x - F['xc'])
    y = y0 + MATT['crown'] * np.clip(1 - (dx / hx) ** 2, 0, 1)
    edge = dx > hx - r
    e = np.clip(dx[edge] - (hx - r), 0, r)
    y[edge] = y0 - r + np.sqrt(r * r - e * e)
    return y


def profile(F, B, x0, x1, off):
    """Perfil (X, Y) por longitud de arco: encima del colchón y por encima de la almohada."""
    xs = np.linspace(x0, x1, 6000)
    ys = mattress_top(xs, F) + off
    A, Bb = B['a'] + off, B['b'] + off
    t = (xs - B['x']) / A
    ins = np.abs(t) < 1
    yb = np.full_like(xs, -1.0)
    yb[ins] = B['y'] + Bb * np.sqrt(1 - t[ins] ** 2)
    ys = np.maximum(ys, yb)
    s = np.concatenate([[0], np.cumsum(np.hypot(np.diff(xs), np.diff(ys)))])
    return xs, ys, s


def rest_noise(rng, A, n=7, kmin=12.0, kmax=26.0):
    """Campo suave (suma de senos) que varía las longitudes de reposo: arrugas naturales."""
    k = rng.uniform(kmin, kmax, (2, n))
    phi = rng.uniform(0, 2 * math.pi, (2, n))
    psi = rng.uniform(0, 2 * math.pi, (2, n))
    a = A / math.sqrt(n)

    def f(u, v):
        return [a * sum(np.sin(k[c, m] * (math.cos(phi[c, m]) * u + math.sin(phi[c, m]) * v) + psi[c, m])
                        for m in range(n)) for c in range(2)]
    return f


def draped_grid(name, xs, ys, s, W, cell_u, cell_v, zc, flat, angle, flare=0.0, seed=0,
                wob=0.006, noise=0.0, taper=0.3):
    """Rejilla preformada: plana sobre la cama y faldones inclinados; clave 'rest' plana.

    flare: tela sobrante en el bajo de los faldones (ondas irregulares, nula cerca de los extremos).
    """
    Ls = float(s[-1])
    nu, nv = max(2, round(W / cell_u)), max(2, round(Ls / cell_v))
    ang = math.radians(angle)
    rng = np.random.default_rng(seed)
    dmax = W * 0.5 - flat
    ph = rng.uniform(0, 2 * math.pi, 6)
    S = np.linspace(0.0, Ls, nv + 1)
    U = np.linspace(-W * 0.5, W * 0.5, nu + 1)
    SS, UU = np.meshgrid(S, U, indexing='ij')                 # (nv+1, nu+1), índice j * (nu+1) + i
    D = np.abs(UU) - flat
    T = np.clip(D / dmax, 0, 1) if dmax > 0 else np.zeros_like(D)
    side = UU > 0

    def wave(f1, f2, a, b, c, d):
        return 0.6 * np.sin(SS * f1 + np.where(side, a, b)) + 0.4 * np.sin(SS * f2 + np.where(side, c, d))

    # forma inicial: plano encima y faldones inclinados con ondulación
    X = np.broadcast_to(np.interp(S, s, xs)[:, None], SS.shape)
    Y = np.interp(S, s, ys)[:, None]
    Dp = np.maximum(D, 0)
    wb = wob * T * wave(9.0, 23.0, ph[0], ph[1], ph[2], ph[3])
    Z = np.where(D <= 0, zc + UU, zc + np.sign(UU) * (flat + Dp * math.cos(ang) + wb))
    Yv = np.where(D <= 0, Y, Y - Dp * math.sin(ang))
    # reposo plano: estirado local a lo largo (ondas) + ruido suave
    fm = np.clip(1 + 0.7 * wave(5.3, 12.1, ph[4], ph[5], ph[1], ph[0]), 0.15, None)
    ends = np.clip(np.minimum(SS, Ls - SS) / taper, 0, 1)
    ends = ends * ends * (3 - 2 * ends)
    stretch = 1 + flare * T * fm * ends
    xr = np.vstack([np.zeros((1, nu + 1)),
                    np.cumsum(np.diff(S)[:, None] * 0.5 * (stretch[1:] + stretch[:-1]), axis=0)])
    xr -= xr[nv // 2][None, :]
    zr = UU.copy()
    if noise > 0:
        dx, dz = rest_noise(rng, noise)(UU, SS)
        xr, zr = xr + dx, zr + dz
    verts = C.gl_np(np.stack([X, Yv, Z], -1).reshape(-1, 3))
    rest = C.gl_np(np.stack([xr, np.zeros_like(xr), zr], -1).reshape(-1, 3))
    uvs = np.stack([UU + W * 0.5, SS], -1).reshape(-1, 2)
    obj = C.mesh_object(name, verts, C.grid_faces(nu, nv), uvs)
    C.orient_normals(obj, (0, 1, 0))
    obj.shape_key_add(name='Basis', from_mix=False)
    key = obj.shape_key_add(name='rest', from_mix=False)
    key.data.foreach_set('co', rest.ravel())
    key.value = 0.0
    return obj, nu, nv, Ls


def add_lip(obj, nu, nv, depth, row_j, outward_gl):
    """Pliegue del embozo: baja el borde de la fila row_j unos mm (da grosor a la doblez)."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.verts.ensure_lookup_table()
    bm.normal_update()
    uvl = bm.loops.layers.uv.active
    w = nu + 1
    row = [bm.verts[row_j * w + i] for i in range(w)]
    # UV del borde (de cualquier loop del vértice)
    row_uv = [next(iter(lp[uvl].uv.copy() for lp in v.link_loops)) for v in row]
    out = C.gl(*outward_gl)
    new = []
    for v in row:
        n = v.normal if v.normal.z > 0 else -v.normal
        new.append(bm.verts.new(v.co - n * depth + out * depth * 0.35))
    for i in range(nu):
        f = bm.faces.new((row[i], row[i + 1], new[i + 1], new[i]))
        for lp in f.loops:
            k = row.index(lp.vert) if lp.vert in row else new.index(lp.vert)
            uv = row_uv[k]
            lp[uvl].uv = (uv[0], uv[1] + (depth if lp.vert in new else 0.0))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()


def stats_spread(obj, F):
    g = C.verts_gl(obj)
    side = (np.abs(g[:, 2] - F['zc']) > 0.40) & (g[:, 1] < 0.6)
    top = np.abs(g[:, 2] - F['zc']) < 0.35
    s = dict(hem_y_min=float(g[side, 1].min()), hem_y_mean_low=float(np.sort(g[side, 1])[:60].mean()),
             x_min_top=float(g[top, 0].min()), x_max_top=float(g[top, 0].max()),
             z_min=float(g[:, 2].min()), z_max=float(g[:, 2].max()), y_max=float(g[:, 1].max()))
    print('SPREAD_STATS', {k: round(v, 4) for k, v in s.items()})
    return s


# ---------------------------------------------------------------- principal
def build():
    C.reset()
    fr, F = load_frame()
    col = frame_collider(fr, F)

    # colchón y almohada (colisionadores y parte del .glb)
    y_m = F['support'] + MATT['H'] * 0.5
    matt = rounded_box('bed_mattress', (MATT['L'], MATT['H'], MATT['W']), (F['xc'], y_m, F['zc']),
                       MATT['r'], crown=MATT['crown'])
    B = dict(a=BOL['a'], b=BOL['b'])
    B['x'] = F['xc'] + MATT['L'] * 0.5 - BOL['back'] - BOL['a']
    B['y'] = F['support'] + MATT['H'] + BOL['b'] - BOL['sink']
    bol = bolster('bed_bolster', BOL['L'], BOL['a'], BOL['b'], (B['x'], B['y'], F['zc']))
    for o in (matt, bol):
        C.add_collider(o, thick=0.003, friction=8.0)

    frames = int(OPT['frames'])
    # ---- colcha
    x_head = F['xc'] + MATT['L'] * 0.5 - SPREAD['head_gap']
    xs, ys, s = profile(F, B, SPREAD['foot'], x_head, SPREAD['lift'])
    spread, nu, nv, Ls = draped_grid('bedspread_crochet', xs, ys, s, SPREAD['W'], SPREAD['cell'],
                                     SPREAD['cell'], F['zc'], SPREAD['flat'], SPREAD['angle'],
                                     SPREAD['flare'], seed=7, wob=SPREAD['wob'], noise=SPREAD['noise'])
    print('SPREAD rest %.3f x %.3f m, grid %d x %d' % (SPREAD['W'], Ls, nu, nv))
    cs = dict(CLOTH_SPREAD, rest_shape_key=spread.data.shape_keys.key_blocks['rest'])
    C.add_cloth(spread, frames, cs, COLL)
    C.simulate(frames, 'colcha')
    C.bake(spread)
    stats_spread(spread, F)

    # ---- embozo (sábana doblada sobre la colcha), cae sobre la colcha ya horneada
    C.add_collider(spread, thick=0.002, friction=8.0)
    x1 = B['x'] - B['a'] - SHEET['gap']
    x0 = x1 - SHEET['w']
    g = C.verts_gl(spread)
    m = (g[:, 0] > x0 - 0.02) & (g[:, 0] < x1 + 0.02) & (np.abs(g[:, 2] - F['zc']) < 0.43)
    y0 = float(g[m, 1].max()) + 0.02
    xs2 = np.linspace(x0, x1, 200)
    ys2 = np.full_like(xs2, y0)
    s2 = xs2 - x0
    sheet, nu2, nv2, _ = draped_grid('bed_sheet', xs2, ys2, s2, SHEET['W'], SHEET['cell_u'],
                                     SHEET['cell_v'], F['zc'], SHEET['flat'], SHEET['angle'],
                                     SHEET['flare'], seed=3, wob=SHEET['wob'], noise=SHEET['noise'],
                                     taper=0.05)
    cs2 = dict(CLOTH_SHEET, rest_shape_key=sheet.data.shape_keys.key_blocks['rest'])
    bpy.context.scene.frame_set(1)
    C.add_cloth(sheet, 70, cs2, dict(COLL, distance_min=0.002, use_self_collision=False))
    # la colcha ya no se simula: solo colisiona
    C.simulate(70, 'embozo')
    C.bake(sheet)
    add_lip(sheet, nu2, nv2, SHEET['lip'], nv2, (1, 0, 0))

    # ---- limpieza, presupuesto, materiales
    for o in (spread, matt, bol, col):
        for md in list(o.modifiers):
            o.modifiers.remove(md)
    # colchón + almohada en una sola malla "bed_mattress"
    bm = bmesh.new()
    bm.from_mesh(matt.data)
    bm.from_mesh(bol.data)
    bm.to_mesh(matt.data)
    bm.free()
    C.remove(bol)
    others = C.tri_count(matt) + C.tri_count(sheet)
    C.decimate(spread, BUDGET - others)
    for o in (spread, sheet, matt):
        C.smooth(o)
    C.assign(spread, C.material('bedspread_crochet', (0.78, 0.71, 0.56), rough=0.95))
    C.assign(sheet, C.material('bed_sheet', (0.83, 0.80, 0.73), rough=0.9))
    C.assign(matt, C.material('bed_mattress', (0.60, 0.54, 0.43), rough=0.95, double_sided=False))
    total = sum(C.tri_count(o) for o in (spread, sheet, matt))
    print('TRIS spread %d sheet %d mattress %d total %d' % (C.tri_count(spread), C.tri_count(sheet),
                                                             C.tri_count(matt), total))
    stats_spread(spread, F)
    return fr, col, [spread, sheet, matt], F


def previews(fr, objs, F, out_dir):
    floor = C.box('floor', (6, 0.02, 6), (0, -0.01, 0), C.material('floor', (0.16, 0.09, 0.06), 0.8))
    wall = C.box('wall', (0.05, 3, 4), (1.06, 1.5, 0), C.material('wall', (0.62, 0.6, 0.55), 0.95))
    views = {
        'foot34': ((-2.1, 1.55, 1.75), (0.1, 0.5, 0.0), 30.0),
        'side': ((0.05, 1.1, 2.7), (0.05, 0.5, 0.0), 30.0),
        'head': ((0.05, 1.35, 1.25), (0.75, 0.72, 0.0), 32.0),
    }
    return C.candle_and_neutral(out_dir, 'bedspread', views, candle_pos=(1.05 - 0.25, 0.85, 0.8),
                                candle_energy=7.0,
                                neutral=dict(pos=(-0.5, 2.6, 1.8), target=(0, 0.5, 0), energy=180, size=2.0))


def main():
    fr, col, objs, F = build()
    C.export_glb(objs, OPT['out'])
    if OPT['preview']:
        C.remove(col)
        previews(fr, objs, F, OPT['preview'])
    C.validate(OPT['out'])


main()
