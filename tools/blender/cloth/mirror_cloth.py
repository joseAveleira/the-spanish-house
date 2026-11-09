# -*- coding: utf-8 -*-
"""Paño de luto (crespón negro) sobre el espejo ornate_mirror_01.

Uso (desde la raíz del repo):
  blender --background --factory-startup --python tools/blender/cloth/mirror_cloth.py -- [--preview DIR] [--out GLB]

El .glb contiene solo el paño, en las coordenadas locales del espejo (mismo origen y ejes que
ornate_mirror_01_1k.gltf: frente +Z, trasera contra la pared en z = 0). Recogido y prendido en
la cresta, con la esquina inferior derecha escurrida (asoma una tira del cristal).
"""
import os
import sys

import bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

OPT = C.cli({'out': os.path.join(C.OUT_DIR, 'mirror_cloth.glb'), 'preview': '', 'frames': '100'})

# ---------------------------------------------------------------- parámetros
CLOTH_W, CLOTH_H, CELL = 0.70, 0.80, 0.022
TOP_Y, Z0 = 0.355, 0.06                 # posición inicial (plano vertical delante del espejo)
NAIL_L = (-0.285, 0.330, 0.008)         # clavo izquierdo, en la pared
NAIL_R = (0.205, 0.318, 0.008)          # clavo derecho, más adentro y bajo: la esquina derecha se escurre
PIN_LOW_L = (-0.282, 0.40, 0.006)       # alfiler en el canto izquierdo (x, distancia desde arriba, z)
CREST = dict(u0=0.02, ug=0.07, half=0.022, y=0.343, z=0.030, pleat=0.016)  # fruncido en la cresta
ANIM = 25                               # frames en los que la tela se recoge hasta los alfileres

CLOTH = dict(quality=12, mass=0.15, air_damping=1.0, tension_stiffness=8.0,
             compression_stiffness=8.0, shear_stiffness=4.0, bending_stiffness=0.05,
             bending_damping=0.5, pin_stiffness=1.0)
COLL = dict(collision_quality=5, distance_min=0.003, use_self_collision=True,
            self_distance_min=0.003, friction=5.0)


GLASS = dict(hw=0.205, y0=-0.385, yc=0.17, ry=0.12, z=0.009)   # hueco del cristal (aprox.)


def glass_top(x):
    """Altura del arco del cristal en x (elipse)."""
    t = np.clip(np.abs(x) / GLASS['hw'], 0, 1)
    return GLASS['yc'] + GLASS['ry'] * np.sqrt(1 - t * t)


def glass_slab():
    """Bloque macizo que rellena el rebaje del cristal: el plano fino del cristal se atraviesa."""
    import bmesh
    xs = np.linspace(-GLASS['hw'], GLASS['hw'], 25)
    outline = [(GLASS['hw'], GLASS['y0'])] + [(x, float(glass_top(x))) for x in xs[::-1]] + \
              [(-GLASS['hw'], GLASS['y0'])]
    bm = bmesh.new()
    vs = [bm.verts.new(C.gl(x, y, 0.0)) for x, y in outline]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=C.gl(0, 0, GLASS['z']), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('glass_slab')
    bm.to_mesh(me)
    bm.free()
    return C.link(bpy.data.objects.new('glass_slab', me))


def pin_targets(nu, nv):
    """Fila superior: esquinas a los clavos y un fruncido (acordeón) prendido en la cresta."""
    w = nu + 1
    pins, targets = {}, {}
    for i in range(nu + 1):
        u = CLOTH_W * i / nu - CLOTH_W * 0.5
        if i <= 1 or i >= nu - 1:
            k = i if i <= 1 else nu - i            # 0 = esquina, 1 = vecino
            nail = NAIL_L if i <= 1 else NAIL_R
            sign = 1 if i <= 1 else -1
            p = (nail[0] + sign * 0.008 * k, nail[1], nail[2])
        elif abs(u - CREST['u0']) <= CREST['ug']:
            t = (u - CREST['u0']) / CREST['ug']
            p = (t * CREST['half'], CREST['y'] - 0.004 * abs(t), CREST['z'] + CREST['pleat'] * (i % 2))
        else:
            continue
        idx = nv * w + i
        pins[idx] = 1.0
        targets[idx] = C.gl(*p)
    # el canto izquierdo además va prendido a media altura (el de la derecha se soltó)
    k = round(PIN_LOW_L[1] / (CLOTH_H / nv))
    idx = (nv - k) * w
    pins[idx] = 1.0
    targets[idx] = C.gl(PIN_LOW_L[0], NAIL_L[1] - k * (CLOTH_H / nv) * 0.97, PIN_LOW_L[2])
    return pins, targets


def build():
    C.reset()
    mirror = C.import_gltf(os.path.join(C.MODELS, 'ornate_mirror_01', 'ornate_mirror_01_1k.gltf'),
                           'ornate_mirror')
    gm = C.verts_gl(mirror)
    print('MIRROR bbox', gm.min(0).round(4), gm.max(0).round(4))
    C.add_collider(mirror, thick=0.002, friction=6.0)
    wall = C.box('wall_collider', (2.0, 2.0, 0.04), (0, 0, -0.02))
    C.add_collider(wall, thick=0.003, friction=6.0)
    wall.hide_render = True
    slab = glass_slab()
    C.add_collider(slab, thick=0.002, friction=6.0)
    slab.hide_render = True

    nu, nv = round(CLOTH_W / CELL), round(CLOTH_H / CELL)
    verts, uvs = [], []
    for j in range(nv + 1):
        for i in range(nu + 1):
            u = CLOTH_W * i / nu - CLOTH_W * 0.5
            y = TOP_Y - CLOTH_H * (nv - j) / nv  # j = nv -> borde superior
            verts.append(C.gl(u, y, Z0))
            uvs.append((u + CLOTH_W * 0.5, CLOTH_H * j / nv))
    cloth = C.mesh_object('mirror_cloth', verts, C.grid_faces(nu, nv), uvs)
    C.orient_normals(cloth, (0, 0, 1))
    pins, targets = pin_targets(nu, nv)
    C.vgroup(cloth, 'pin', pins)
    print('PINS', len(pins), 'of', nu + 1)

    # clave de forma animada: la fila superior viaja hasta los alfileres
    cloth.shape_key_add(name='Basis', from_mix=False)
    key = cloth.shape_key_add(name='pinned', from_mix=False)
    for idx, t in targets.items():
        key.data[idx].co = t
    key.value = 0.0
    key.keyframe_insert('value', frame=1)
    key.value = 1.0
    key.keyframe_insert('value', frame=ANIM)

    frames = int(OPT['frames'])
    C.add_cloth(cloth, frames, CLOTH, COLL, pin='pin')
    C.simulate(frames, 'paño')
    C.bake(cloth)
    # seguridad: todo delante de la pared y por delante del cristal
    g = C.verts_gl(cloth)
    g[:, 2] = np.maximum(g[:, 2], 0.002)
    ins = (np.abs(g[:, 0]) < GLASS['hw']) & (g[:, 1] > GLASS['y0']) & (g[:, 1] < glass_top(g[:, 0]))
    g[ins, 2] = np.maximum(g[ins, 2], GLASS['z'] + 0.003)
    C.set_verts_gl(cloth, g)
    C.smooth(cloth)
    C.assign(cloth, C.material('mourning_cloth', (0.012, 0.011, 0.012), rough=0.92))
    print('TRIS', C.tri_count(cloth))
    print('CLOTH bbox', g.min(0).round(4), g.max(0).round(4))
    for md in list(mirror.modifiers):
        mirror.modifiers.remove(md)
    C.remove(wall)
    C.remove(slab)
    return mirror, cloth


def previews(mirror, cloth, out_dir):
    C.box('wall', (2.0, 2.0, 0.04), (0, 0, -0.02), C.material('wall', (0.62, 0.6, 0.55), 0.95))
    views = {
        'front': ((0.0, -0.02, 1.45), (0.0, -0.04, 0.0), 45.0),
        'three_q': ((0.85, 0.05, 1.0), (0.0, -0.06, 0.0), 45.0),
        'low_right': ((0.35, -0.55, 0.55), (0.12, -0.3, 0.0), 40.0),
    }
    return C.candle_and_neutral(out_dir, 'mirror_cloth', views, candle_pos=(-0.25, -0.65, 0.35),
                                candle_energy=2.5,
                                neutral=dict(pos=(0.3, 0.6, 1.6), target=(0, -0.05, 0), energy=40, size=1.0))


def main():
    mirror, cloth = build()
    C.export_glb([cloth], OPT['out'])
    if OPT['preview']:
        previews(mirror, cloth, OPT['preview'])
    C.validate(OPT['out'])


main()
