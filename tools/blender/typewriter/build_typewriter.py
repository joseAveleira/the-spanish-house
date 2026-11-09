# La máquina de escribir del despacho -> public/assets/blender/typewriter.glb
# Una malla ('typewriter', un material 'typewriter' con atlas de 1024²: color, ORM y normales) y un
# nodo vacío 'tw_sheet': dónde sale la hoja del rodillo y su giro (lo usa studypapers.js).
#
# Uso (headless, Blender 5.2):
#   blender --background --factory-startup --python build_typewriter.py -- [--out ruta.glb]
#           [--tex 1024] [--no-ao] [--ao-samples 48] [--blend fichero.blend]
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import tw_model as M  # noqa: E402
import tw_paint as TP  # noqa: E402
import tw_parts as K  # noqa: E402
import tw_util as U  # noqa: E402

ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'blender', 'typewriter.glb')
TEXDIR = os.path.join(HERE, 'textures')
BRAND = 'HISPANIA'          # marca inventada (a lo Hispano Olivetti)


def args():
    a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    o = {'out': OUT, 'tex': 1024, 'ao': True, 'ao_samples': 48, 'blend': None}
    for i, k in enumerate(a):
        if k == '--out':
            o['out'] = a[i + 1]
        elif k == '--tex':
            o['tex'] = int(a[i + 1])
        elif k == '--no-ao':
            o['ao'] = False
        elif k == '--ao-samples':
            o['ao_samples'] = int(a[i + 1])
        elif k == '--blend':
            o['blend'] = a[i + 1]
    return o


# ------------------------------------------------------------------ letras de las teclas y la marca


def _rect(x0, y0, x1, y1):
    return [np.array([[x0, y0], [x1, y0], [x1, y1]]), np.array([[x0, y0], [x1, y1], [x0, y1]])]


def _symbol(name, r):
    """Flechas de las teclas de función (polígonos en metros, y hacia arriba)."""
    T = []
    if name in ('@SHIFT', '@LOCK'):
        k = 1.0 if name == '@SHIFT' else 0.8
        T.append(np.array([[0, 0.55 * r * k], [-0.42 * r * k, 0.05 * r * k], [0.42 * r * k, 0.05 * r * k]]))
        T += _rect(-0.16 * r * k, -0.45 * r * k, 0.16 * r * k, 0.06 * r * k)
        if name == '@LOCK':
            T += _rect(-0.38 * r, -0.66 * r, 0.38 * r, -0.53 * r)
    elif name == '@BACK':
        T.append(np.array([[-0.6 * r, 0], [-0.1 * r, -0.38 * r], [-0.1 * r, 0.38 * r]]))
        T += _rect(-0.11 * r, -0.14 * r, 0.55 * r, 0.14 * r)
    elif name == '@TAB':
        T.append(np.array([[0.42 * r, 0], [-0.02 * r, 0.36 * r], [-0.02 * r, -0.36 * r]]))
        T += _rect(-0.58 * r, -0.13 * r, -0.01 * r, 0.13 * r)
        T += _rect(0.46 * r, -0.44 * r, 0.58 * r, 0.44 * r)
    return np.array(T)


def legends(keys, N=96):
    """{número de tecla: (cobertura N×N, radio)}: la letra en el cuadrado [-r, r]² de la cara."""
    href, hb = K.text_tris('H')
    caph = float(hb[1][1])                        # altura de mayúscula en unidades de texto
    out = {}
    for k in keys:
        r, lg = k['r'], k['leg']
        if lg.startswith('@'):
            tris = _symbol(lg, r)
        else:
            parts = lg.split('|')
            tris = []
            if len(parts) == 1:
                specs = [(parts[0], 0.70 * r, 0.0)]
            else:
                specs = [(parts[0], 0.46 * r, 0.40 * r), (parts[1], 0.52 * r, -0.36 * r)]
            for ch, cap, cy in specs:
                t, b = K.text_tris(ch, offset=0.012)
                if b is None:
                    print('   (sin glifo para %r)' % ch)
                    continue
                s = cap / caph
                t = t * s
                t[..., 1] += cy - cap / 2
                tris.append(t)
            tris = np.concatenate(tris) if tris else np.zeros((0, 3, 2))
        out[k['id']] = (K.raster2d(tris, N, N, (-r, -r, r, r), ss=4), r)
    return out


def logo_bitmap(cap=0.0068):
    """La marca en la falda de la tapa: cobertura y caja (x0, s0, x1, s1) en metros (s baja por la falda)."""
    href, hb = K.text_tris('H')
    caph = float(hb[1][1])
    t, b = K.text_tris(BRAND, offset=0.02, spacing=1.32)
    s = cap / caph
    t = t * s
    smid = 0.5 * math.hypot(0.030 - 0.013, 0.103 - 0.116)
    w = float(b[1][0] - b[0][0]) * s
    m = 0.004
    x0, x1 = -w / 2 - m, w / 2 + m
    s0, s1 = smid - cap / 2 - m, smid + cap / 2 + m
    tri = np.stack([t[..., 0], -(smid - (t[..., 1] - cap / 2))], -1)    # y del raster = -s
    W = 1024
    H = max(32, int(round(W * (s1 - s0) / (x1 - x0))))
    img = K.raster2d(tri, W, H, (x0, -s1, x1, -s0), ss=3)
    return img, (x0, s0, x1, s1)


# ------------------------------------------------------------------ AO


def bake_ao(ob, tex, samples):
    """AO de Cycles con la mesa debajo (y = 0) para la oclusión de contacto."""
    bpy.ops.mesh.primitive_plane_add(size=1.2)
    pl = bpy.context.active_object
    pl.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    ao = U.bake_ao([ob], size=tex, samples=samples, distance=0.06)
    U.remove(pl)
    return ao


# ------------------------------------------------------------------ principal


def main():
    o = args()
    T0 = time.time()
    TEX = o['tex']
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts, meta = M.build()
    print('== piezas: %d (%.1fs)' % (len(parts), time.time() - T0))
    objs, by_tag = [], {}
    for ob, tag, dens, opts in parts:
        K.finish(ob, tag, dens, **opts)
        objs.append(ob)
        by_tag[tag] = by_tag.get(tag, 0) + U.tri_count(ob)
    for tag, n in sorted(by_tag.items()):
        print('   etiqueta %2d: %5d tris' % (tag, n))
    ob = K.join_objs(objs, 'typewriter')
    U.triangulate(ob)              # (las tapas son n-gonos; las tangentes del rasterizado piden triángulos)
    print('== unida: %d tris (%.1fs)' % (U.tri_count(ob), time.time() - T0))
    U.pack_atlas([ob], margin=0.0032)
    mat0 = U.atlas_material('tw_tmp')
    ob.data.materials.clear()
    ob.data.materials.append(mat0)
    print('== atlas empaquetado (%.1fs)' % (time.time() - T0))
    ao = bake_ao(ob, TEX, o['ao_samples']) if o['ao'] else np.ones((TEX, TEX))
    ao = U.blur_img(ao, 1, 1)
    print('== AO (%.1fs)' % (time.time() - T0))
    tris = U.surface_tris([ob])
    m = U.rasterize(tris, TEX, dilate=12)
    cv = U.Canvas(m)
    cv.ao = np.clip(cv.from_img(ao), 0.0, 1.0)
    cov = m['cov']
    print('== rasterizado: cobertura %.1f%% (%.1fs)' % (100 * cov.mean(), time.time() - T0))
    for tag in sorted(set(cv.tag.tolist())):
        sel = (cv.tag == tag) & cov.ravel()[cv.idx]
        if sel.any():
            print('   etiqueta %2d: %7d texels, texel mediano %.3f mm' % (tag, int(sel.sum()), 1000 * float(np.median(cv.texel[sel]))))
    leg = legends(meta['keys'])
    logo = logo_bitmap()
    print('== letras (%.1fs)' % (time.time() - T0))
    TP.paint(cv, meta, leg, logo)
    print('== pintado (%.1fs)' % (time.time() - T0))
    # composición: la vela no usa aoMap, así que la oclusión va también en el color
    lin = U.srgb2lin(np.clip(cv.col, 0, 1)) * (0.40 + 0.60 * np.clip(cv.ao, 0, 1) ** 1.2)[:, None]
    albedo = U.lin2srgb(lin)
    nd = U.height_normals(cv, 1.0)
    nn = U.combine_normals(cv.nb, nd)
    orm = np.stack([0.30 + 0.70 * np.clip(cv.ao, 0, 1), np.clip(cv.rough, 0.03, 1), np.clip(cv.metal, 0, 1)], 1)
    os.makedirs(TEXDIR, exist_ok=True)
    filled = m['filled']
    img_c = cv.img(albedo, 0.0)
    img_c[~filled] = (0.10, 0.11, 0.10)
    img_o = cv.img(orm, 0.0)
    img_o[~filled] = (1.0, 0.6, 0.0)
    img_n = cv.img(nn * 0.5 + 0.5, 0.0)
    img_n[~filled] = (0.5, 0.5, 1.0)
    base_img = U.save_image(img_c, os.path.join(TEXDIR, 'typewriter_col.jpg'), 92)
    orm_img = U.save_image(img_o, os.path.join(TEXDIR, 'typewriter_orm.jpg'), 95, non_color=True)
    nrm_img = U.save_image(img_n, os.path.join(TEXDIR, 'typewriter_nrm.jpg'), 95, non_color=True)
    for im in (base_img, orm_img, nrm_img):
        im.pack()
    mat = U.atlas_material('typewriter_final', base_img, orm_img, nrm_img)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for nm in ('tag', 'ex0', 'ex1', 'ex2'):
        a = ob.data.attributes.get(nm)
        if a is not None:
            ob.data.attributes.remove(a)
    bpy.data.materials.remove(mat0)
    mat.name = 'typewriter'
    # la hoja: un nodo vacío donde sale del rodillo, girado como ella
    (sx, sy, sz), rx = meta['sheet']
    em = bpy.data.objects.new('tw_sheet', None)
    em.location = K._bl((sx, sy, sz))
    em.rotation_euler = (rx, 0.0, 0.0)
    U.link(em)
    if o['blend']:
        bpy.ops.wm.save_as_mainfile(filepath=o['blend'], compress=True)
    size = K.export_glb([ob, em], o['out'])
    print('== exportado %s (%.0f KB, %.1fs)' % (o['out'], size / 1024, time.time() - T0))
    rep = U.glb_report(o['out'])
    info = {'file': os.path.basename(o['out']), 'axes': 'glTF: Y arriba, metros; el teclado mira a +Z; origen en la mesa',
            'material': 'typewriter (atlas %d: color, ORM, normales)' % TEX, 'brand': BRAND,
            'tris': rep['tris'], 'nodes': {r['name']: {'tris': r['tris'], 'bbox': r['bbox'], 't': r['translation'],
                                                       'r': r['rotation']} for r in rep['roots']},
            'sheet': {'pos': [round(v, 5) for v in (sx, sy, sz)], 'rotX': round(rx, 5), 'radius': M.SHEET_R},
            'platen': meta['platen']}
    with open(os.path.splitext(o['out'])[0] + '.meta.json', 'w', encoding='utf-8') as f:
        json.dump(info, f, indent=1, ensure_ascii=False)
    validate(o['out'])
    print('== total %.1fs' % (time.time() - T0))


def validate(path):
    """Reimporta el GLB en una escena limpia y lista nodos, triángulos, cajas e imágenes."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    print('== VALIDACIÓN', path)
    for ob in sorted(bpy.context.scene.objects, key=lambda o: o.name):
        if ob.type != 'MESH':
            print('  nodo', ob.name, ob.type, tuple(round(v, 4) for v in ob.location), tuple(round(v, 4) for v in ob.rotation_euler))
            continue
        V, _ = U.mesh_arrays(ob)
        lo, hi = V.min(0), V.max(0)
        print('  nodo %-12s tris=%5d  mats=%s  bbox min %s max %s' % (
            ob.name, U.tri_count(ob), [m.name for m in ob.data.materials], lo.round(3).tolist(), hi.round(3).tolist()))
    rep = U.glb_report(path)
    print('  glb: %.0f KB, tris %d, materiales %s, extensiones %s' % (rep['bytes'] / 1024, rep['tris'], rep['materials'],
                                                                     rep['extensionsUsed']))
    for im in rep['images']:
        print('  img', im)
    print('  material', rep['material_detail'])
    return rep


if __name__ == '__main__':
    main()
