# -*- coding: utf-8 -*-
"""Mantón de luto (lana negra con fleco) echado sobre el respaldo de la silla de enea.

Uso (desde la raíz del repo):
  blender --background --factory-startup --python tools/blender/cloth/shawl.py -- [--preview DIR] [--out GLB]

Ejes glTF de la silla (frente +Z), medidas de rushChair() en props.js: asiento 0.40 x 0.38 con
centro a y = 0.44 (cara superior 0.4575), postes traseros en x = ±0.175 inclinados hacia atrás,
remates a y = 0.935, travesaños a y = 0.60 / 0.74 / 0.87. Fleco con textura alfa (MASK).
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

OPT = C.cli({'out': os.path.join(C.OUT_DIR, 'shawl.glb'), 'preview': '', 'frames': '130'})

# ---------------------------------------------------------------- parámetros
CH = dict(W=0.42, D=0.38, sy=0.44, seat_h=0.035, post=(0.03, 0.92, 0.035), tilt=-0.08)
SHAWL = dict(body=0.90, fringe=0.09, cell=0.0225, yaw=37.0, x0=0.03, w0=0.06, tris=2950, noise=0.0009,
             back_z=-0.25, front_z=-0.135, top_y=0.968)   # perfil inicial ya echado sobre el respaldo
CLOTH = dict(quality=12, mass=0.3, air_damping=1.5, tension_stiffness=15.0,
             compression_stiffness=15.0, shear_stiffness=8.0, bending_stiffness=1.2,
             bending_damping=0.5)
COLL = dict(collision_quality=6, distance_min=0.003, use_self_collision=True,
            self_distance_min=0.003, friction=5.0)
TEX = os.path.join(C.TEX_DIR, 'shawl_wool.png')


# ---------------------------------------------------------------- textura (numpy)
def make_texture(path, n=1024, seed=21):
    rng = np.random.default_rng(seed)
    S = SHAWL['body'] + 2 * SHAWL['fringe']
    band = int(round(SHAWL['fringe'] / S * n))
    y, x = np.mgrid[0:n, 0:n]
    # cuerpo: sarga diagonal fina y algo de irregularidad (valores en sRGB)
    base = np.array([0.085, 0.078, 0.08])
    twill = 0.5 + 0.5 * np.sin((x + y) * 2 * math.pi / 5.0)
    weft = 0.5 + 0.5 * np.sin(y * 2 * math.pi / 2.5)
    noise = np.round(rng.standard_normal((n // 8, n // 8)))
    noise = np.kron(noise, np.ones((8, 8)))[:n, :n]
    lum = 0.86 + 0.1 * twill + 0.04 * weft + 0.025 * noise
    # cenefa tejida junto al borde (dos listas en relieve)
    d_edge = np.minimum.reduce([x - band, y - band, n - 1 - band - x, n - 1 - band - y]).astype(float)
    for d0, d1 in ((10, 16), (22, 25)):
        lum = np.where((d_edge >= d0) & (d_edge < d1), lum * 1.18, lum)
    img = base[None, None, :] * lum[..., None]
    alpha = np.ones((n, n))

    # fleco: tira de ancho 'band' (filas = distancia al cuerpo, columnas = posición en el borde)
    def fringe_strip(length, seed2):
        r2 = np.random.default_rng(seed2)
        a = np.zeros((band, length))
        col = np.zeros((band, length))
        period, width = 7, 4
        knot_d = int(band * 0.22)
        nstr = length // period + 1
        lens = band * (0.80 + 0.17 * r2.random(nstr))
        phase = r2.uniform(0, 6.28, nstr)
        dd, tt = np.mgrid[0:band, 0:length]
        k = (tt // period).astype(int)
        local = tt - k * period
        wav = 1.2 * np.sin(dd * 0.12 + phase[np.clip(k, 0, nstr - 1)])
        on = (np.abs(local - period / 2 + wav) < width / 2) & (dd < lens[np.clip(k, 0, nstr - 1)])
        a[on] = 1
        col[on] = 0.9 + 0.25 * np.cos((local[on] - period / 2) / width * math.pi)
        # nudos cada dos hebras
        kc = (tt // (2 * period)) * 2 * period + period
        knot = (np.abs(tt - kc) < 4.5) & (np.abs(dd - knot_d) < 3.5)
        a[knot] = 1
        col[knot] = 0.75
        return a, col

    for side in range(4):
        a, col = fringe_strip(n - 2 * band, 100 + side)
        # orientar la tira: fila 0 junto al cuerpo
        if side == 0:      # arriba
            sl = (slice(0, band), slice(band, n - band))
            a2, c2 = a[::-1], col[::-1]
        elif side == 1:    # abajo
            sl = (slice(n - band, n), slice(band, n - band))
            a2, c2 = a, col
        elif side == 2:    # izquierda
            sl = (slice(band, n - band), slice(0, band))
            a2, c2 = a[::-1].T, col[::-1].T
        else:              # derecha
            sl = (slice(band, n - band), slice(n - band, n))
            a2, c2 = a.T, col.T
        alpha[sl] = a2
        img[sl] = base[None, None, :] * c2[..., None]
    # esquinas: borlas en abanico
    for cy, cx, sy, sx in ((band, band, -1, -1), (band, n - 1 - band, -1, 1),
                           (n - 1 - band, band, 1, -1), (n - 1 - band, n - 1 - band, 1, 1)):
        ys = slice(0, band) if sy < 0 else slice(n - band, n)
        xs = slice(0, band) if sx < 0 else slice(n - band, n)
        yy, xx = np.mgrid[ys, xs]
        dy, dx = (yy - cy) * sy, (xx - cx) * sx
        r = np.hypot(dx, dy)
        th = np.arctan2(dy, dx)
        on = (np.mod(r * th, 7.0) < 4.0) & (r < band * 0.95) & (r > 1)
        alpha[ys, xs] = on.astype(float)
        img[ys, xs] = base[None, None, :] * 0.95
    img = np.clip(img, 0, 1)
    C.save_image(img, path, alpha=alpha)
    return path


# ---------------------------------------------------------------- silla (colisionador / contexto)
def tilted_box(name, size, center, tilt):
    """Caja girada 'tilt' rad alrededor de X (ejes glTF)."""
    sx, sy, sz = [s * 0.5 for s in size]
    c, s = math.cos(tilt), math.sin(tilt)
    verts = []
    for (px, py, pz) in ((-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz),
                         (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)):
        yy, zz = py * c - pz * s, py * s + pz * c
        verts.append(C.gl(center[0] + px, center[1] + yy, center[2] + zz))
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)]
    return C.recalc_normals(C.mesh_object(name, verts, faces))


def sphere(name, center, r, seg=12, rings=8):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bmesh.ops.translate(bm, vec=C.gl(*center), verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    return C.link(bpy.data.objects.new(name, me))


def chair_parts():
    """Piezas sólidas de rushChair(): cajas (nombre, tamaño, centro, giro X) y esferas."""
    W, D, sy = CH['W'], CH['D'], CH['sy']
    boxes = [('seat', (W - 0.02, CH['seat_h'], D), (0, sy, 0), 0.0)]
    spheres = []
    for x in (-W / 2 + 0.02, W / 2 - 0.02):
        boxes.append(('post', CH['post'], (x * 0.92, 0.46, -D / 2 + 0.02), CH['tilt']))
        spheres.append(('finial', (x * 0.92, 0.935, -D / 2 - 0.02), 0.02))
    for y in (0.6, 0.74, 0.87):
        boxes.append(('slat', (W * 0.86, 0.06, 0.016), (0, y, -D / 2 - 0.005 - (y - 0.46) * 0.08), 0.0))
    return boxes, spheres


def chair():
    W, D, sy = CH['W'], CH['D'], CH['sy']
    boxes, spheres = chair_parts()
    objs = [tilted_box(n, s, c, t) for n, s, c, t in boxes]
    objs += [sphere(n, c, r) for n, c, r in spheres]
    for x in (-W / 2 + 0.02, W / 2 - 0.02):
        objs.append(C.cylinder('leg_front', (x, 0.0, D / 2 - 0.02), (x, sy, D / 2 - 0.02), 0.017, 10))
    return objs


def push_out(obj, margin=0.003):
    """Saca de las piezas de la silla los vértices que el suavizado o el diezmado metieron dentro."""
    g = C.verts_gl(obj)
    boxes, spheres = chair_parts()
    moved = 0
    for _, size, center, tilt in boxes:
        c, s = math.cos(tilt), math.sin(tilt)
        p = g - np.array(center)
        loc = np.stack([p[:, 0], p[:, 1] * c + p[:, 2] * s, -p[:, 1] * s + p[:, 2] * c], 1)
        hs = np.array(size) * 0.5 + margin
        ins = np.all(np.abs(loc) < hs, 1)
        if not ins.any():
            continue
        li = loc[ins]
        k = np.argmin(hs - np.abs(li), 1)
        rows = np.arange(len(k))
        li[rows, k] = np.sign(li[rows, k]) * hs[k]
        loc[ins] = li
        moved += int(ins.sum())
        g = np.stack([loc[:, 0], loc[:, 1] * c - loc[:, 2] * s, loc[:, 1] * s + loc[:, 2] * c], 1) + np.array(center)
    for _, center, r in spheres:
        d = g - np.array(center)
        n = np.linalg.norm(d, axis=1)
        ins = n < r + margin
        g[ins] = np.array(center) + d[ins] / np.maximum(n[ins, None], 1e-9) * (r + margin)
        moved += int(ins.sum())
    C.set_verts_gl(obj, g)
    return moved


# ---------------------------------------------------------------- mantón
def shawl_path():
    """Perfil (z, y) ya echado: cuelga detrás, pasa por encima del respaldo, baja por delante
    de los postes y se apoya en el asiento. Devuelve puntos, longitud de arco y el origen
    (arista delantera de arriba)."""
    zb, zf, yt, ys = SHAWL['back_z'], SHAWL['front_z'], SHAWL['top_y'], CH['sy'] + CH['seat_h'] * 0.5 + 0.007
    r = 0.02
    pts = [(zb, 0.0), (zb, yt - r)]
    pts += [(zb + r - r * math.cos(t), yt - r + r * math.sin(t)) for t in np.linspace(0, math.pi / 2, 6)[1:]]
    pts += [(zf - r + r * math.sin(t), yt - r + r * math.cos(t)) for t in np.linspace(0, math.pi / 2, 6)]
    pts += [(zf, ys + r)]
    pts += [(zf + r - r * math.cos(t), ys + r - r * math.sin(t)) for t in np.linspace(0, math.pi / 2, 6)[1:]]
    pts += [(0.30, ys)]
    pts = np.array(pts)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))])
    i0 = int(np.argmin(np.abs(pts[:, 0] - zf) + np.abs(pts[:, 1] - yt)))
    return pts, s, float(s[i0])


def rest_noise(rng, A, n=7, kmin=12.0, kmax=26.0):
    """Campo suave para variar longitudes de reposo (arrugas suaves de lana)."""
    k = rng.uniform(kmin, kmax, (2, n))
    phi = rng.uniform(0, 2 * math.pi, (2, n))
    psi = rng.uniform(0, 2 * math.pi, (2, n))
    amp = A / math.sqrt(n)
    return lambda u, v: [amp * sum(math.sin(k[c, m] * (math.cos(phi[c, m]) * u + math.sin(phi[c, m]) * v)
                                           + psi[c, m]) for m in range(n)) for c in range(2)]


def build():
    C.reset()
    if not os.path.exists(TEX) or OPT.get('retex'):
        make_texture(TEX)
    objs = chair()
    for o in objs:
        C.add_collider(o, thick=0.003, friction=15.0)
    S = SHAWL['body'] + 2 * SHAWL['fringe']
    n = round(S / SHAWL['cell'])
    yaw = math.radians(SHAWL['yaw'])
    pts, sp, s0 = shawl_path()
    rng = np.random.default_rng(9)
    nf = rest_noise(rng, SHAWL['noise'])
    verts, rest, uvs, pins = [], [], [], {}
    seat_y = float(pts[-1, 1])
    for j in range(n + 1):
        for i in range(n + 1):
            a, b = S * i / n - S / 2, S * j / n - S / 2
            x = a * math.cos(yaw) - b * math.sin(yaw) + SHAWL['x0']
            w = a * math.sin(yaw) + b * math.cos(yaw) + SHAWL['w0']   # coordinada a lo largo del perfil
            z = float(np.interp(s0 + w, sp, pts[:, 0]))
            y = float(np.interp(s0 + w, sp, pts[:, 1]))
            verts.append(C.gl(x, y, z))
            # la punta que ya descansa sobre el asiento queda sujeta (el roce la retiene)
            if y <= seat_y + 1e-4 and SHAWL['front_z'] + 0.03 <= z <= 0.17:
                pins[len(verts) - 1] = 1.0
            dx, dz = nf(a, b)
            rest.append(C.gl(a + dx, 0.0, b + dz))
            uvs.append((i / n, j / n))
    shawl = C.mesh_object('shawl', verts, C.grid_faces(n, n), uvs)
    C.orient_normals(shawl, None, center_gl=(0, 0.6, -0.2))
    shawl.shape_key_add(name='Basis', from_mix=False)
    key = shawl.shape_key_add(name='rest', from_mix=False)
    key.data.foreach_set('co', np.array([tuple(v) for v in rest]).ravel())
    key.value = 0.0
    frames = int(OPT['frames'])
    C.vgroup(shawl, 'pin', pins)
    print('SEAT PINS', len(pins))
    C.add_cloth(shawl, frames, dict(CLOTH, rest_shape_key=key), COLL, pin='pin' if pins else None)
    C.simulate(frames, 'mantón')
    C.bake(shawl)
    C.relax(shawl, 0.4, 2)
    C.decimate(shawl, SHAWL['tris'])
    print('PUSHED OUT', [push_out(shawl) for _ in range(3)])   # varias pasadas (esquinas poste/travesaño)
    C.smooth(shawl)
    C.assign(shawl, C.material('shawl_wool', (1, 1, 1), rough=0.95, image=TEX, alpha_clip=0.5))
    g = C.verts_gl(shawl)
    print('TRIS', C.tri_count(shawl), 'grid', n)
    print('SHAWL bbox', g.min(0).round(4), g.max(0).round(4))
    for o in objs:
        for md in list(o.modifiers):
            o.modifiers.remove(md)
    return shawl, objs


def previews(shawl, objs, out_dir):
    wood = C.material('wood', (0.09, 0.05, 0.03), rough=0.6)
    rush = C.material('rush', (0.35, 0.27, 0.13), rough=0.9)
    for o in objs:
        C.assign(o, rush if o.name.startswith('seat') else wood)
    C.box('floor', (3, 0.02, 3), (0, -0.01, 0), C.material('floor', (0.16, 0.09, 0.06), 0.8))
    views = {
        'front34': ((0.75, 1.25, 1.05), (0.0, 0.62, -0.05), 40.0),
        'back34': ((-0.8, 1.2, -1.0), (0.0, 0.62, -0.15), 40.0),
        'side': ((1.25, 0.8, -0.1), (0.0, 0.62, -0.1), 40.0),
    }
    return C.candle_and_neutral(out_dir, 'shawl', views, candle_pos=(0.6, 0.9, 0.7), candle_energy=4.0,
                                neutral=dict(pos=(1.0, 2.0, 1.2), target=(0, 0.6, 0), energy=60, size=1.2))


def main():
    shawl, objs = build()
    C.export_glb([shawl], OPT['out'])
    if OPT['preview']:
        previews(shawl, objs, OPT['preview'])
    C.validate(OPT['out'])


main()
