# -*- coding: utf-8 -*-
"""Toalla de hilo (marfil, con cenefa bordada en rojo) colgada de la barra del palanganero.

Uso (desde la raíz del repo):
  blender --background --factory-startup --python tools/blender/cloth/towel.py -- [--preview DIR] [--out GLB]

Ejes glTF del palanganero (frente +Z). Barra: y = 0.98, z = -0.16, x de -0.12 a 0.12 (r 6 mm).
Se usa también la jofaina de props.js (borde r ~0.208 a y ~0.825) como colisionador: la mitad
corta (delante, +Z) cuelga sobre el hueco de la jofaina y la larga (detrás, -Z) se apoya en el
borde trasero y cuelga por fuera. Las filas que abrazan la barra van fijas.
"""
import math
import os
import sys

import bmesh
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

OPT = C.cli({'out': os.path.join(C.OUT_DIR, 'towel.glb'), 'preview': '', 'frames': '90'})

# ---------------------------------------------------------------- parámetros
RAIL = dict(y=0.98, z=-0.16, x0=-0.12, x1=0.12, r=0.006, foot=(0.16, 0.78, -0.12))
TOWEL = dict(W=0.22, L=0.65, front=0.16, a_front=4.0, clear=0.005, rim=(0.83, -0.216),
             x_off=0.0, yaw=2.0, flare=0.0, pin_band=0.007, crease=0.0)
RING_Y = 0.78
CLOTH = dict(quality=12, mass=0.2, air_damping=4.0, tension_stiffness=25.0,
             compression_stiffness=25.0, shear_stiffness=10.0, bending_stiffness=8.0,
             bending_damping=0.5)
COLL = dict(collision_quality=5, distance_min=0.002, use_self_collision=True,
            self_distance_min=0.002, friction=5.0)
TEX = os.path.join(C.TEX_DIR, 'towel_linen.jpg')


# ---------------------------------------------------------------- textura (numpy)
def make_texture(path, w=512, h=1024, seed=11):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    ivory = np.array([0.925, 0.894, 0.824])          # sRGB
    # trama de hilo: hilos horizontales y verticales con irregularidades (slubs)
    rows = 1 + 0.035 * rng.standard_normal(h)[:, None] + 0.02 * np.sin(y * math.pi / 1.5)
    cols = 1 + 0.03 * rng.standard_normal(w)[None, :] + 0.02 * np.sin(x * math.pi / 1.5)
    slub = 1 + 0.05 * np.clip(rng.standard_normal((h // 8, 1)), 0, None).repeat(8, 0)[:h]
    shade = rows * cols * slub * (1 + 0.02 * rng.standard_normal((h, w)))
    img = ivory[None, None, :] * shade[..., None]
    red = np.array([0.588, 0.11, 0.125])             # rojo de bordar (sRGB)
    px_mm = h / (TOWEL['L'] * 1000.0)            # píxeles por mm a lo largo
    # motivo de punto de cruz (rombos y aspas), 1 = puntada
    motif = np.array([
        [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
        [0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0],
        [0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0],
        [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0],
        [0, 1, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 1, 0, 0],
        [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
        [0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
    ])
    cell = max(4, int(round(2.6 * px_mm)))       # puntada de ~2.6 mm
    band_h = motif.shape[0] * cell

    def stitch_layer(y0):
        """Dibuja la cenefa con la fila superior en y0 (px)."""
        m = np.zeros((h, w))
        for r in range(motif.shape[0]):
            for c in range(w // cell + 1):
                if not motif[r, c % motif.shape[1]]:
                    continue
                cy, cx = y0 + r * cell, c * cell
                yy, xx = np.mgrid[0:cell, 0:cell]
                d1 = np.abs(yy - xx)
                d2 = np.abs(yy + xx - (cell - 1))
                xmask = ((d1 <= 1) | (d2 <= 1)).astype(float)
                ys, xs = slice(cy, min(h, cy + cell)), slice(cx, min(w, cx + cell))
                m[ys, xs] = np.maximum(m[ys, xs], xmask[:m[ys, xs].shape[0], :m[ys, xs].shape[1]])
        return m

    def line(m, y0, th):
        m[y0:y0 + th, :] = 1.0

    for end in (0, 1):
        m = np.zeros((h, w))
        off = int(48 * px_mm)                    # la cenefa empieza a ~4.8 cm del extremo
        if end == 0:
            y0 = off
        else:
            y0 = h - off - band_h
        m = np.maximum(m, stitch_layer(y0))
        line(m, y0 - int(3 * px_mm), max(2, int(1.2 * px_mm)))
        line(m, y0 + band_h + int(2 * px_mm), max(2, int(1.2 * px_mm)))
        # pequeña greca de puntos fuera de las líneas
        for k in range(0, w, cell * 2):
            for yy in (y0 - int(6 * px_mm), y0 + band_h + int(5 * px_mm)):
                m[yy:yy + cell // 2, k:k + cell // 2] = 1.0
        m *= 0.85 + 0.15 * rng.random((h, w))
        img = img * (1 - m[..., None]) + (red[None, None, :] * (0.9 + 0.2 * rng.random((h, w, 1)))) * m[..., None]
    # dobladillo y vainica en los extremos
    hem = int(12 * px_mm)
    for y0, y1 in ((0, hem), (h - hem, h)):
        img[y0:y1] *= 0.94
    for yy in (hem, h - hem - 1):
        img[yy:yy + 2] *= 0.8
    for yy in (hem + int(4 * px_mm), h - hem - int(4 * px_mm)):
        img[yy:yy + 3, ::3] *= 0.75               # vainica (hilos sacados)
    # orillos laterales
    img[:, :4] *= 0.93
    img[:, -4:] *= 0.93
    img = np.clip(img, 0, 1)
    C.save_image(img, path, quality=88)
    return path


# ---------------------------------------------------------------- palanganero (colisionador)
def lathe(name, prof, y0, seg=40):
    verts, faces = [], []
    n = len(prof)
    for k in range(seg):
        t = 2 * math.pi * k / seg
        for (r, y) in prof:
            verts.append(C.gl(r * math.cos(t), y0 + y, r * math.sin(t)))
    for k in range(seg):
        k2 = (k + 1) % seg
        for i in range(n - 1):
            faces.append((k * n + i, k2 * n + i, k2 * n + i + 1, k * n + i + 1))
    obj = C.mesh_object(name, verts, faces)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(obj.data)
    bm.free()
    return C.recalc_normals(obj)


def torus(name, R, r, y, seg=40, rseg=8):
    verts, faces = [], []
    for k in range(seg):
        t = 2 * math.pi * k / seg
        for i in range(rseg):
            p = 2 * math.pi * i / rseg
            rr = R + r * math.cos(p)
            verts.append(C.gl(rr * math.cos(t), y + r * math.sin(p), rr * math.sin(t)))
    for k in range(seg):
        k2 = (k + 1) % seg
        for i in range(rseg):
            i2 = (i + 1) % rseg
            faces.append((k * rseg + i, k2 * rseg + i, k2 * rseg + i2, k * rseg + i2))
    return C.recalc_normals(C.mesh_object(name, verts, faces))


def washstand_colliders(mat=None, visual=False):
    """Barra, jofaina y patas de props.js. Para simular, la jofaina, su borde y la anilla van
    en un único casco macizo (tapado a la altura del borde): los toros finos dan problemas."""
    objs = []
    # barra recta + bajadas a la anilla (según el encargo)
    objs.append(C.cylinder('rail', (RAIL['x0'] - 0.004, RAIL['y'], RAIL['z']),
                           (RAIL['x1'] + 0.004, RAIL['y'], RAIL['z']), RAIL['r'], 12))
    for s in (-1, 1):
        objs.append(C.cylinder('rail_side', (s * RAIL['x1'], RAIL['y'], RAIL['z']),
                               (s * RAIL['foot'][0], RAIL['foot'][1], RAIL['foot'][2]), RAIL['r'], 12))
    if visual:
        basin = [(0.0, 0.0), (0.07, 0.0), (0.11, 0.03), (0.165, 0.075), (0.2, 0.095), (0.205, 0.1),
                 (0.198, 0.102), (0.16, 0.08), (0.105, 0.036), (0.065, 0.008), (0.0, 0.008)]
        objs.append(lathe('basin', basin, RING_Y - 0.06))
        objs.append(torus('basin_rim', 0.203, 0.005, RING_Y + 0.04))
        objs.append(torus('ring', 0.19, 0.008, RING_Y))
    else:
        hull = [(0.0, 0.0), (0.07, 0.0), (0.11, 0.03), (0.148, 0.052), (0.198, 0.052), (0.198, 0.068),
                (0.2, 0.095), (0.208, 0.1), (0.208, 0.106), (0.0, 0.106)]
        objs.append(lathe('basin_hull', hull, RING_Y - 0.06))
    for i in range(3):
        a = i / 3 * 2 * math.pi + math.pi / 6
        c, s = math.cos(a), math.sin(a)
        pts = [(c * 0.24, 0, s * 0.24), (c * 0.2, 0.15, s * 0.2), (c * 0.15, 0.45, s * 0.15),
               (c * 0.19, RING_Y, s * 0.19)]
        for p0, p1 in zip(pts[:-1], pts[1:]):
            objs.append(C.cylinder('leg', p0, p1, 0.008, 8))
    for o in objs:
        if mat:
            C.assign(o, mat)
    return objs


# ---------------------------------------------------------------- toalla
def towel_path():
    """Camino (y, z) ya colgado: mitad delantera casi vertical hasta la pared interior de la
    jofaina, vuelta a la barra, mitad trasera por fuera del borde y luego vertical."""
    R = RAIL['r'] + TOWEL['clear']
    cy, cz = RAIL['y'], RAIL['z']
    ry, rz = TOWEL['rim']
    af = math.radians(TOWEL['a_front'])
    # ángulo trasero: la recta tangente a la barra pasa por el punto de apoyo en el borde
    best = None
    for ab in np.radians(np.linspace(1, 45, 881)):
        tb = np.array([cy + R * math.sin(ab), cz - R * math.cos(ab)])
        d = np.array([-math.cos(ab), -math.sin(ab)])
        v = np.array([ry, rz]) - tb
        err = abs(v[0] * d[1] - v[1] * d[0])
        if best is None or err < best[0]:
            best = (err, ab, tb, float(v @ d))
    _, ab, tb, L1 = best
    arc = R * (math.pi - af - ab)
    Lf = TOWEL['front'] - arc * 0.5
    L2 = TOWEL['L'] - TOWEL['front'] - arc * 0.5 - L1
    tf = np.array([cy + R * math.sin(af), cz + R * math.cos(af)])
    pts = []
    for t in np.linspace(0, 1, 200):              # sube la mitad delantera
        pts.append(tf + (1 - t) * Lf * np.array([-math.cos(af), math.sin(af)]))
    for p in np.linspace(af, math.pi - ab, 80)[1:]:   # vuelta sobre la barra
        pts.append(np.array([cy + R * math.sin(p), cz + R * math.cos(p)]))
    for t in np.linspace(0, 1, 150)[1:]:         # hasta el borde de la jofaina
        pts.append(tb + t * L1 * np.array([-math.cos(ab), -math.sin(ab)]))
    rim = pts[-1].copy()
    for t in np.linspace(0, 1, 200)[1:]:         # cuelga por detrás
        pts.append(rim + t * L2 * np.array([-1.0, 0.0]))
    pts = np.array(pts)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    s_apex = Lf + R * (math.pi * 0.5 - af)       # punto más alto de la vuelta
    print('TOWEL path: back angle %.1f deg, to rim %.3f m, hanging %.3f m' % (math.degrees(ab), L1, L2))
    return pts, s, s_apex


def crease(x):
    """Sección en reposo con las marcas del doblado en tercios (x, altura)."""
    w3 = TOWEL['W'] / 6.0
    th = math.radians(TOWEL['crease'])
    if abs(x) <= w3:
        return x, 0.0
    d = abs(x) - w3
    return math.copysign(w3 + d * math.cos(th), x), d * math.sin(th)


def v_stations(L, s_rail, fine=0.006, coarse=0.0155, band=0.03):
    """Filas más densas junto a la barra."""
    out, s = [0.0], 0.0
    while s < L - 1e-9:
        step = fine if abs(s - s_rail) < band else coarse
        s = min(L, s + step)
        out.append(s)
    return np.array(out)


def build():
    C.reset()
    if not os.path.exists(TEX) or OPT.get('retex'):
        make_texture(TEX)
    cols = washstand_colliders()
    for o in cols:
        # mucha fricción solo en la barra; en patas y jofaina poca (si no, la tela se engancha)
        C.add_collider(o, thick=0.002, friction=10.0 if o.name.startswith('rail') else 1.0)
    pts, s, s_rail = towel_path()
    vs = v_stations(TOWEL['L'], s_rail)
    nu, nv = 15, len(vs) - 1
    yaw = math.radians(TOWEL['yaw'])
    rng = np.random.default_rng(5)
    verts, rest, uvs = [], [], []
    for j, sj in enumerate(vs):
        y = float(np.interp(sj, s, pts[:, 0]))
        z = float(np.interp(sj, s, pts[:, 1]))
        end = max(0.0, 1 - min(sj, TOWEL['L'] - sj) / 0.12)   # 1 en los extremos
        for i in range(nu + 1):
            x = TOWEL['W'] * i / nu - TOWEL['W'] * 0.5
            # giro leve alrededor de Y (la toalla no queda perfecta) + ruido mínimo
            xr = x * math.cos(yaw) + TOWEL['x_off']
            zr = z + (-x * math.sin(yaw)) + 0.002 * rng.standard_normal() * end
            verts.append(C.gl(xr, y, zr))
            cx, ch = crease(x * (1 + TOWEL['flare'] * end ** 2))
            rest.append(C.gl(cx, ch, sj))
            uvs.append(((x + TOWEL['W'] * 0.5) / TOWEL['W'], sj / TOWEL['L']))
    towel = C.mesh_object('towel', verts, C.grid_faces(nu, nv), uvs)
    C.orient_normals(towel, None, center_gl=(0, RAIL['y'], RAIL['z']))
    # las filas que abrazan la barra quedan fijas (la toalla no resbala)
    pins = {j * (nu + 1) + i: 1.0 for j, sj in enumerate(vs) if abs(sj - s_rail) <= TOWEL['pin_band']
            for i in range(nu + 1)}
    C.vgroup(towel, 'pin', pins)
    towel.shape_key_add(name='Basis', from_mix=False)
    key = towel.shape_key_add(name='rest', from_mix=False)
    key.data.foreach_set('co', np.array([tuple(v) for v in rest]).ravel())
    key.value = 0.0
    frames = int(OPT['frames'])
    C.add_cloth(towel, frames, dict(CLOTH, rest_shape_key=key), COLL, pin='pin')
    C.simulate(frames, 'toalla')
    C.bake(towel)
    C.smooth(towel)
    C.assign(towel, C.material('towel_linen', (1, 1, 1), rough=0.9, image=TEX))
    g = C.verts_gl(towel)
    print('TRIS', C.tri_count(towel), 'grid', nu, nv)
    print('TOWEL bbox', g.min(0).round(4), g.max(0).round(4))
    for o in cols:
        for md in list(o.modifiers):
            o.modifiers.remove(md)
    return towel, cols


def previews(towel, cols, out_dir):
    for o in cols:
        C.remove(o)
    iron = C.material('iron', (0.03, 0.03, 0.03), rough=0.5, metal=0.8)
    enamel = C.material('enamel', (0.8, 0.8, 0.78), rough=0.25)
    for o in washstand_colliders(visual=True):
        C.assign(o, enamel if o.name.startswith('basin') and o.name != 'basin_rim' else iron)
    C.box('floor', (3, 0.02, 3), (0, -0.01, 0), C.material('floor', (0.16, 0.09, 0.06), 0.8))
    views = {
        'back34': ((-0.55, 1.25, -0.85), (0.0, 0.84, -0.12), 40.0),
        'side': ((0.95, 1.0, -0.2), (0.0, 0.85, -0.15), 40.0),
        'front': ((0.25, 1.35, 0.75), (0.0, 0.85, -0.1), 40.0),
    }
    return C.candle_and_neutral(out_dir, 'towel', views, candle_pos=(-0.6, 1.1, -0.6), candle_energy=4.0,
                                neutral=dict(pos=(-0.8, 2.0, -1.2), target=(0, 0.8, -0.1), energy=60, size=1.2))


def main():
    towel, cols = build()
    C.export_glb([towel], OPT['out'])
    if OPT['preview']:
        previews(towel, cols, OPT['preview'])
    C.validate(OPT['out'])


main()
