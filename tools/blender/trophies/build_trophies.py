# Trofeos de caza del despacho del abuelo -> public/assets/blender/trophies.glb
# Cuatro nodos raíz: deer_head, boar_head, roe_antlers, partridge. Un solo material
# (trophy_atlas) con un atlas de 1024²: color, ORM (R oclusión, G rugosidad, B metal) y normales.
#
# Uso (headless, Blender 5.2):
#   blender --background --factory-startup --python build_trophies.py -- [--out ruta.glb]
#           [--res 1.0] [--no-ao] [--ao-samples 24] [--blend fichero.blend]
# --res multiplica el paso de las rejillas SDF (2.0 = el doble de grueso, para probar rápido).
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import tr_util as U  # noqa: E402
import tr_paint as TP  # noqa: E402
import tr_deer  # noqa: E402
import tr_boar  # noqa: E402
import tr_roe  # noqa: E402
import tr_partridge  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'blender', 'trophies.glb')
TEXDIR = os.path.join(HERE, 'textures')
TEX = 1024
# densidad de texels relativa (1 = pelo del ciervo)
DENS = dict(fur=1.0, eye=1.8, antler=0.85, wood=0.50, wood_side=0.22, tusk=1.5, roe=1.7,
            brass=3.2, bird=2.0, leg=1.5, stand=0.70)


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'out': OUT, 'res': 1.0, 'ao': True, 'ao_samples': 24, 'blend': None}
    for i, k in enumerate(a):
        if k == '--out':
            o['out'] = a[i + 1]
        elif k == '--res':
            o['res'] = float(a[i + 1])
        elif k == '--no-ao':
            o['ao'] = False
        elif k == '--ao-samples':
            o['ao_samples'] = int(a[i + 1])
        elif k == '--blend':
            o['blend'] = a[i + 1]
    return o


# ------------------------------------------------------------------ piezas


def skin_object(G, name, tris, tag, density, keep=None):
    """Malla del campo SDF -> diezmado -> (borra lo oculto) -> UV en metros."""
    V, Q = G.mesh()
    hi = U.mesh_from_arrays(name + '_hi', V, Q)
    nq = len(Q)
    del V, Q
    low = U.decimate(hi, tris, name=name)
    U.remove(hi)
    if keep is not None:
        U.delete_faces(low, keep)
    U.triangulate(low)
    U.smart_uv_metres(low, density=density)
    U.ensure_extras(low, tag=tag)
    print('    %s: %d quads -> %d tris' % (name, nq, U.tri_count(low)))
    return low


def wood_object(mb, name, front=None, side=None, sharp=40):
    front = DENS['wood'] if front is None else front
    side = DENS['wood_side'] if side is None else side
    ob = mb.to_object(name, tag_density={TP.T_FRONT: front, TP.T_BEVEL: front * 1.15, TP.T_SIDE: side})
    ob.data.set_sharp_from_angle(angle=math.radians(sharp))
    return ob


def build_deer(res):
    G, reg = tr_deer.sculpt(res)
    skin = skin_object(G, 'deer_skin', tr_deer.HEAD_TRIS, TP.T_DEER, DENS['fur'],
                       keep=lambda C: C[:, 2] > tr_deer.Z_FRONT - 0.002)
    eyes = tr_deer.eyes_mesh(reg).to_object('deer_eyes', density=DENS['eye'])
    amb, ants = tr_deer.antlers()
    antl = amb.to_object('deer_antlers', density=DENS['antler'])
    pmb, info = tr_deer.plaque()
    plaque = wood_object(pmb, 'deer_plaque')
    ob = U.join([skin, eyes, antl, plaque], tr_deer.NAME)
    meta = {'points': tr_deer.points(ants), 'eyes': [reg['eyes'][s][0].round(4).tolist() for s in (-1, 1)]}
    return ob, dict(G=G, reg=reg, mod=tr_deer, meta=meta)


def build_boar(res):
    G, reg = tr_boar.sculpt(res)
    skin = skin_object(G, 'boar_skin', tr_boar.HEAD_TRIS, TP.T_BOAR, DENS['fur'],
                       keep=lambda C: C[:, 2] > tr_boar.Z_FRONT - 0.002)
    eyes = tr_boar.eyes_mesh(reg).to_object('boar_eyes', density=DENS['eye'])
    tmb, _ = tr_boar.tusks()
    tusks = tmb.to_object('boar_tusks', density=DENS['tusk'])
    pmb, info = tr_boar.plaque()
    plaque = wood_object(pmb, 'boar_plaque')
    ob = U.join([skin, eyes, tusks, plaque], tr_boar.NAME)
    meta = {'eyes': [reg['eyes'][s][0].round(4).tolist() for s in (-1, 1)]}
    return ob, dict(G=G, reg=reg, mod=tr_boar, meta=meta)


def build_roe(res):
    G, reg = tr_roe.sculpt(res)
    skull = skin_object(G, 'roe_skull', tr_roe.SKULL_TRIS, TP.T_SKULL, DENS['roe'],
                        keep=lambda C: C[:, 2] > tr_roe.Z_FRONT - 0.001)
    amb, ants = tr_roe.antlers()
    antl = amb.to_object('roe_antler_mesh', density=DENS['roe'])
    pmb, info = tr_roe.plaque()
    plaque = wood_object(pmb, 'roe_plaque', front=0.75, side=0.35)
    br = tr_roe.brass().to_object('roe_brass', density=DENS['brass'])
    ob = U.join([skull, antl, plaque, br], tr_roe.NAME)
    meta = {'points': sum(a.points for a in ants), 'brass_plate_center': list(tr_roe.BRASS['center'])}
    return ob, dict(G=G, reg=reg, mod=tr_roe, meta=meta)


def build_partridge(res):
    G, reg = tr_partridge.sculpt(res)
    body = skin_object(G, 'bird_body', tr_partridge.BODY_TRIS, TP.T_BIRD, DENS['bird'])
    legs = tr_partridge.legs().to_object('bird_legs', density=DENS['leg'])
    eyes = tr_partridge.eyes_mesh(reg).to_object('bird_eyes', density=DENS['eye'] * 1.6)
    stand = tr_partridge.stand().to_object('bird_stand', density=DENS['stand'])
    stand.data.set_sharp_from_angle(angle=math.radians(50))
    ob = U.join([body, legs, eyes, stand], tr_partridge.NAME)
    meta = {'eyes': [reg['eyes'][s][0].round(4).tolist() for s in (-1, 1)], 'stand_top_y': tr_partridge.TOP}
    return ob, dict(G=G, reg=reg, mod=tr_partridge, meta=meta)


# ------------------------------------------------------------------ AO


def bake_ao_all(objs, samples):
    """AO de Cycles con los trofeos separados 2 m entre sí, pared detrás de los de pared y
    suelo bajo la perdiz (oclusión de contacto creíble)."""
    helpers = []
    for i, ob in enumerate(objs):
        ob.location = (2.0 * i, 0.0, 0.0)
        bpy.ops.mesh.primitive_plane_add(size=2.6)
        pl = bpy.context.active_object
        if ob.name == tr_partridge.NAME:
            pl.location = (2.0 * i, 0.0, 0.0)                      # suelo (y glTF = 0)
        else:
            pl.location = (2.0 * i, 0.0005, 0.3)                    # pared (z glTF = 0)
            pl.rotation_euler = (math.radians(90), 0, 0)
        helpers.append(pl)
    bpy.context.view_layer.update()
    ao = U.bake_ao(objs, size=TEX, samples=samples, distance=0.10)
    for pl in helpers:
        U.remove(pl)
    for ob in objs:
        ob.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    return ao


# ------------------------------------------------------------------ principal


def main():
    o = args()
    T0 = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rs = o['res']
    trophies = []
    for fn, res in ((build_deer, 0.0018), (build_boar, 0.0016), (build_roe, 0.0009), (build_partridge, 0.0009)):
        t = time.time()
        print('== %s (rejilla %.2f mm)' % (fn.__name__[6:], res * rs * 1000))
        ob, ctx = fn(res * rs)
        U.triangulate(ob)
        trophies.append((ob, ctx))
        print('   %s: %d tris (%.1fs)' % (ob.name, U.tri_count(ob), time.time() - t))
    objs = [t[0] for t in trophies]
    # atlas único
    U.pack_atlas(objs, margin=0.0028)
    mat0 = U.atlas_material('trophy_atlas')
    for ob in objs:
        ob.data.materials.clear()
        ob.data.materials.append(mat0)
    print('== atlas empaquetado (%.1fs)' % (time.time() - T0))
    ao = bake_ao_all(objs, o['ao_samples']) if o['ao'] else np.ones((TEX, TEX))
    ao = U.blur_img(ao, 1, 1)
    print('== AO (%.1fs)' % (time.time() - T0))
    tris = U.surface_tris(objs)
    m = U.rasterize(tris, TEX, dilate=12)
    cv = U.Canvas(m)
    cv.ao = np.clip(cv.from_img(ao), 0.0, 1.0)
    cov = m['cov']
    print('== rasterizado: cobertura %.1f%% (%.1fs)' % (100 * cov.mean(), time.time() - T0))
    for i, (ob, ctx) in enumerate(trophies):
        sel = cv.obj == i
        tx = cv.texel[sel & cov.ravel()[cv.idx]]
        print('   %s: %d texels, texel mediano %.2f mm' % (ob.name, int(sel.sum()), 1000 * float(np.median(tx))))
        ctx['mod'].paint(cv, sel, ctx)
    print('== pintado (%.1fs)' % (time.time() - T0))
    # composición: la vela no usa aoMap, así que la oclusión va también en el color
    lin = U.srgb2lin(np.clip(cv.col, 0, 1)) * (0.45 + 0.55 * np.clip(cv.ao, 0, 1) ** 1.1)[:, None]
    albedo = U.lin2srgb(lin)
    nd = U.height_normals(cv, 1.0)
    nn = U.combine_normals(cv.nb, nd)
    orm = np.stack([0.30 + 0.70 * np.clip(cv.ao, 0, 1), np.clip(cv.rough, 0.03, 1), np.clip(cv.metal, 0, 1)], 1)
    os.makedirs(TEXDIR, exist_ok=True)
    filled = m['filled']
    img_c = cv.img(albedo, 0.0)
    img_c[~filled] = (0.08, 0.06, 0.05)
    img_o = cv.img(orm, 0.0)
    img_o[~filled] = (1.0, 0.8, 0.0)
    img_n = cv.img(nn * 0.5 + 0.5, 0.0)
    img_n[~filled] = (0.5, 0.5, 1.0)
    base_img = U.save_image(img_c, os.path.join(TEXDIR, 'trophies_col.jpg'), 92)
    orm_img = U.save_image(img_o, os.path.join(TEXDIR, 'trophies_orm.jpg'), 95, non_color=True)
    nrm_img = U.save_image(img_n, os.path.join(TEXDIR, 'trophies_nrm.jpg'), 95, non_color=True)
    for im in (base_img, orm_img, nrm_img):
        im.pack()
    mat = U.atlas_material('trophy_atlas_final', base_img, orm_img, nrm_img)
    for ob in objs:
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        for nm in ('tag', 'ex0', 'ex1', 'ex2'):
            a = ob.data.attributes.get(nm)
            if a is not None:
                ob.data.attributes.remove(a)
    bpy.data.materials.remove(mat0)
    mat.name = 'trophy_atlas'
    if o['blend']:
        bpy.ops.wm.save_as_mainfile(filepath=o['blend'], compress=True)
    size = U.export_glb(objs, o['out'])
    print('== exportado %s (%.0f KB, %.1fs)' % (o['out'], size / 1024, time.time() - T0))
    # meta: medidas y puntos útiles para colocar los trofeos
    rep = U.glb_report(o['out'])
    meta = {'file': os.path.basename(o['out']), 'axes': 'glTF: Y arriba, metros; las piezas miran a +Z',
            'origin': {'wall': 'centro de la cara trasera de la peana (plano de la pared)',
                       'standing': 'centro de la base de la peana'},
            'material': 'trophy_atlas (atlas 1024: color, ORM, normales)', 'nodes': {}}
    for r in rep['roots']:
        ctx = next(c for ob, c in trophies if ob.name == r['name'])
        meta['nodes'][r['name']] = {'tris': r['tris'], 'bbox': r['bbox'], **ctx['meta']}
    with open(os.path.splitext(o['out'])[0] + '.meta.json', 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
    validate(o['out'])
    print('== total %.1fs' % (time.time() - T0))


def validate(path):
    """Reimporta el GLB en una escena limpia y lista nodos, triángulos, cajas e imágenes."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    print('== VALIDACIÓN', path)
    for ob in sorted(bpy.context.scene.objects, key=lambda o: o.name):
        if ob.type != 'MESH':
            print('  nodo', ob.name, ob.type)
            continue
        V, _ = U.mesh_arrays(ob)
        lo, hi = V.min(0), V.max(0)
        print('  nodo %-12s padre=%s tris=%5d  mats=%s  bbox min %s max %s  tamaño %s' % (
            ob.name, ob.parent.name if ob.parent else None, U.tri_count(ob), [m.name for m in ob.data.materials],
            lo.round(3).tolist(), hi.round(3).tolist(), (hi - lo).round(3).tolist()))
    for im in bpy.data.images:
        print('  imagen', im.name, tuple(im.size), im.file_format, im.colorspace_settings.name)
    rep = U.glb_report(path)
    print('  glb: %.0f KB, tris %d, materiales %s, extensiones %s' % (rep['bytes'] / 1024, rep['tris'], rep['materials'],
                                                                     rep['extensionsUsed']))
    for r in rep['roots']:
        print('  raíz %-12s tris=%5d atributos=%s T=%s R=%s' % (r['name'], r['tris'], r.get('attributes'),
                                                             r['translation'], r['rotation']))
    for im in rep['images']:
        print('  img', im)
    print('  material', rep['material_detail'])
    return rep


if __name__ == '__main__':
    main()
