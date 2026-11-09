# Perchero de pie con abrigo largo, sombrero, bufanda y botas -> public/assets/blender/coat_figure.glb
# De lejos y con poca luz se lee como un hombre quieto; de cerca es claramente un perchero.
#
# Uso (sin interfaz, desde la raíz del proyecto):
#   blender --background --factory-startup --python tools/blender/coat/build_coat_figure.py -- \
#       [--out RUTA.glb] [--blend RUTA.blend] [--preview CARPETA] [--shots a_,d_] [--samples 16] [--no-export]
#
# Ejes glTF: origen en el suelo en el eje del poste, frente +Z, Y arriba, metros.
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True   # sin __pycache__ en el repo

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import cf_coat  # noqa: E402
import cf_preview  # noqa: E402
import cf_props  # noqa: E402
import cf_textures  # noqa: E402
import cr_mesh  # noqa: E402

PROJECT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
HEAD_MARK = (0.004, 1.635, 0.020)   # centro de la "cara" (para miradas / zonas)


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(PROJECT, 'public', 'assets', 'blender', 'coat_figure.glb'))
    ap.add_argument('--blend', default=os.path.join(HERE, 'coat_figure.blend'))
    ap.add_argument('--preview', default='')
    ap.add_argument('--shots', default='')
    ap.add_argument('--samples', type=int, default=16)
    ap.add_argument('--no-export', action='store_true')
    return ap.parse_args(argv)


def _bvh(part):
    V, _ = part.arrays()
    return BVHTree.FromPolygons(V.tolist(), [list(f) for f in part.F], all_triangles=False)


def report(parts):
    allV = []
    for nm, (part, _, _) in parts.items():
        V, _ = part.arrays()
        allV.append(V)
        mn, mx = V.min(0), V.max(0)
        print(f'[caja] {nm:8s} x[{mn[0]:+.3f},{mx[0]:+.3f}] y[{mn[1]:+.3f},{mx[1]:+.3f}] '
              f'z[{mn[2]:+.3f},{mx[2]:+.3f}]  tris={part.tris()}')
    A = np.vstack(allV)
    mn, mx = A.min(0), A.max(0)
    print(f'[caja] TOTAL    x[{mn[0]:+.3f},{mx[0]:+.3f}] y[{mn[1]:+.3f},{mx[1]:+.3f}] z[{mn[2]:+.3f},{mx[2]:+.3f}]')
    C, _ = parts['coat'][0].arrays()
    ax = np.abs(C[:, 0])
    sh = C[(ax > 0.15) & (ax < 0.26)]
    print(f'[medidas] hombros: arriba y={sh[:, 1].max():.3f}')
    top = C[(C[:, 1] > 1.36) & (C[:, 1] < 1.50)]
    print(f'[medidas] ancho de hombros (mangas, y 1.36-1.50): {2 * np.abs(top[:, 0]).max():.3f}')
    el = C[(C[:, 1] > 1.0) & (C[:, 1] < 1.25)]
    print(f'[medidas] ancho en los codos (y 1.00-1.25): {2 * np.abs(el[:, 0]).max():.3f}')
    print(f'[medidas] bajo del abrigo: y min={C[:, 1].min():.3f}; cuello subido: y max={C[:, 1].max():.3f}')
    H, _ = parts['hat'][0].arrays()
    print(f'[medidas] sombrero: copa y max={H[:, 1].max():.3f}; ala delante y={H[np.argmax(H[:, 2]), 1]:.3f} '
          f'detrás y={H[np.argmin(H[:, 2]), 1]:.3f}; ala más baja y={H[:, 1].min():.3f}')
    Sc, _ = parts['scarf'][0].arrays()
    nk = Sc[Sc[:, 1] > 1.49]
    print(f'[medidas] bufanda (vueltas): y {nk[:, 1].min():.3f}-{nk[:, 1].max():.3f}, ancho {np.ptp(nk[:, 0]):.3f}, '
          f'fondo {np.ptp(nk[:, 2]):.3f}')
    for nm in ('boot_L', 'boot_R'):
        B, _ = parts[nm][0].arrays()
        f = B[B[:, 1] < 0.02]
        print(f'[medidas] {nm}: huella x[{f[:, 0].min():+.3f},{f[:, 0].max():+.3f}] '
              f'z[{f[:, 2].min():+.3f},{f[:, 2].max():+.3f}], caña hasta y={B[:, 1].max():.3f}')
    bv = {nm: _bvh(p) for nm, (p, _, _) in parts.items()}
    pairs = [('stand', 'coat'), ('stand', 'scarf'), ('stand', 'hat'), ('stand', 'boot_L'), ('stand', 'boot_R'),
             ('coat', 'scarf'), ('hat', 'scarf'), ('hat', 'coat'), ('boot_L', 'boot_R'), ('coat', 'boot_L'),
             ('coat', 'boot_R')]
    print('[cruces] ' + ', '.join(f'{a}/{b}={len(bv[a].overlap(bv[b]))}' for a, b in pairs))
    for a, b in pairs:
        ov = bv[a].overlap(bv[b])
        if not ov:
            continue
        Va, _ = parts[a][0].arrays()
        Vb, _ = parts[b][0].arrays()
        ca = np.array([Va[list(parts[a][0].F[i])].mean(0) for i, _ in ov])
        cb = np.array([Vb[list(parts[b][0].F[j])].mean(0) for _, j in ov])
        print(f'[cruces] {a}/{b}: {a} y[{ca[:, 1].min():.3f},{ca[:, 1].max():.3f}] '
              f'x[{ca[:, 0].min():+.3f},{ca[:, 0].max():+.3f}] z[{ca[:, 2].min():+.3f},{ca[:, 2].max():+.3f}] | '
              f'{b} y[{cb[:, 1].min():.3f},{cb[:, 1].max():.3f}] x[{cb[:, 0].min():+.3f},{cb[:, 0].max():+.3f}]')


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = cf_textures.build_materials(os.path.join(HERE, '_build'), PROJECT)

    coat, cstats, body_bvh, _ = cf_coat.build_coat()
    scarf, sinfo = cf_props.build_scarf(body_bvh)
    parts = {
        'stand': (cf_props.build_stand(), mats['wood'], (0.0, 0.0, 0.0)),
        'coat': (coat, mats['coat'], (0.0, 1.47, cf_coat.Z0)),
        'scarf': (scarf, mats['scarf'], (0.0, 1.57, cf_coat.Z0 + 0.004)),
        'hat': (cf_props.build_hat(), mats['hat'], tuple(cf_props.HAT_POS)),
    }
    for nm, spec in cf_props.BOOTS.items():
        parts[nm] = (cf_props.build_boot(nm), mats['boot'], spec[1])

    root = cr_mesh.make_empty('coat_figure', (0, 0, 0), size=0.1)
    objs = [root]
    total = 0
    for nm, (part, mat, origin) in parts.items():
        objs.append(cr_mesh.make_object(nm, part, mat, origin=origin, parent=root))
        total += part.tris()
    objs.append(cr_mesh.make_empty('head', HEAD_MARK, parent=root))
    print('[stats] piezas del abrigo:', cstats)
    print(f'[stats] bufanda: vueltas entre s={sinfo[0]:.2f} y s={sinfo[1]:.2f} de {sinfo[2]:.2f} m')
    print(f'[stats] total tris: {total}')
    report(parts)

    if not args.no_export:
        os.makedirs(os.path.dirname(args.out), exist_ok=True)
        bpy.ops.object.select_all(action='DESELECT')
        for ob in objs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = root
        bpy.ops.export_scene.gltf(filepath=args.out, export_format='GLB', use_selection=True, export_apply=True,
                                  export_yup=True, export_image_format='AUTO', export_texcoords=True,
                                  export_normals=True, export_materials='EXPORT', export_cameras=False,
                                  export_lights=False, export_animations=False, export_tangents=False)
        print('[export]', args.out, os.path.getsize(args.out), 'bytes')
        if args.blend:
            for im in bpy.data.images:
                if im.source == 'FILE' and not im.packed_file:
                    im.pack()
            bpy.ops.wm.save_as_mainfile(filepath=args.blend, compress=True, copy=True)
            print('[blend]', args.blend, os.path.getsize(args.blend), 'bytes')

    if args.preview:
        names = [s for s in args.shots.split(',') if s]
        cf_preview.render_all(os.path.abspath(args.preview), names, args.samples)


main()
