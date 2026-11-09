# Genera los objetos del baño viejo y los exporta a public/assets/blender/:
#   bath_sink.glb   lavabo de pie de loza con dos grifos de cruceta (la pila sigue la fórmula del juego)
#   bath_toilet.glb inodoro con tapa cerrada, cisterna alta de fundición y cadena
#   wrench.glb      llave inglesa oxidada
# y escribe bath_props.meta.json (cajas, triángulos, posiciones clave y desviación medida de la pila).
#
# Uso (desde la raíz del proyecto):
#   blender --background --factory-startup --python tools/blender/bath/build_bath.py -- \
#       [--only sink,toilet,wrench] [--no-ao] [--no-blend]
import argparse
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True   # sin __pycache__ en el repo

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import bt_paint as BP  # noqa: E402
import bt_sink as SK  # noqa: E402
import bt_sink_tex as SKT  # noqa: E402
import bt_util as U  # noqa: E402

PROJECT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
OUT_DIR = os.path.join(PROJECT, 'public', 'assets', 'blender')
TEX_DIR = os.path.join(HERE, 'textures')
META = os.path.join(OUT_DIR, 'bath_props.meta.json')
BLEND = os.path.join(HERE, 'bath_props.blend')


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='sink,toilet,wrench')
    ap.add_argument('--no-ao', action='store_true')
    ap.add_argument('--no-blend', action='store_true')
    return ap.parse_args(argv)


def log(msg, t0=[time.time()]):
    print('[bath] %6.1fs  %s' % (time.time() - t0[0], msg), flush=True)


def r4(v):
    return [round(float(a), 4) for a in np.asarray(v).ravel()]


def ao_or_ones(cv, objs, size, distance, args):
    if args.no_ao:
        return np.ones(cv.n())
    return BP.ao_factor(cv, objs, size, 24, distance)


def park(objs, dx):
    """Aparta un objeto ya exportado para que no estorbe al hornear el siguiente."""
    root = objs[0]
    root.location.x += dx


# ------------------------------------------------------------------ lavabo


def build_sink(args):
    mp = U.placeholder_material('sink_porcelain', (0.86, 0.83, 0.75), 0.2)
    mf = U.placeholder_material('sink_fittings', (0.75, 0.75, 0.77), 0.25, 1.0)
    root = U.make_empty('bath_sink')
    mb, info = SK.build_porcelain()
    ob_p = U.make_object('sink_porcelain', mb, [mp], parent=root, sharp_deg=60)
    mbs, mbh, finfo = SK.build_fittings()
    ob_f = U.make_object('sink_fittings', mbs, [mf], parent=root, sharp_deg=75)
    handles = []
    for name, m in mbh.items():
        handles.append(U.make_object(name, m, [mf], origin=finfo['taps'][name]['hub'], parent=root, sharp_deg=75))
    objs = [root, ob_p, ob_f] + handles
    log('lavabo: loza %d tris, grifería %d tris, manetas %s' % (
        U.tri_count(ob_p), U.tri_count(ob_f), [U.tri_count(h) for h in handles]))
    cvp = BP.Canvas(U.rasterize(U.surface_tris([ob_p]), 1024))
    aop = ao_or_ones(cvp, [ob_p], 512, 0.06, args)
    log('loza: rasterizado + AO')
    SKT.paint_porcelain(cvp, info, finfo, aop)
    U.finish_material(mp, *BP.save_maps(cvp, TEX_DIR, 'sink_porcelain'), nrm_strength=1.0)
    log('loza: pintada')
    fobjs = [ob_f] + handles
    cvf = BP.Canvas(U.rasterize(U.surface_tris(fobjs), 512))
    aof = ao_or_ones(cvf, fobjs, 256, 0.025, args)
    SKT.paint_fittings(cvf, finfo, aof)
    U.finish_material(mf, *BP.save_maps(cvf, TEX_DIR, 'sink_fittings', orm_half=False), nrm_strength=1.0)
    log('grifería: pintada')
    out = os.path.join(OUT_DIR, 'bath_sink.glb')
    U.export_glb(objs, out)
    log('exportado %s (%.0f KB)' % (out, os.path.getsize(out) / 1024))
    return objs, sink_meta(out, info, finfo)


def sample_triangles(P, T, sub=4):
    """Puntos de muestreo baricéntricos (rejilla triangular de 'sub' divisiones) por triángulo."""
    bc = []
    for i in range(sub + 1):
        for j in range(sub + 1 - i):
            bc.append((i / sub, j / sub, 1 - (i + j) / sub))
    bc = np.array(bc)
    A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    return (bc[None, :, 0, None] * A[:, None] + bc[None, :, 1, None] * B[:, None] + bc[None, :, 2, None] * C[:, None]).reshape(-1, 3)


def sink_meta(path, info, finfo):
    summ, g = U.glb_summary(path)
    mesh = next(m for m in g['meshes'] if m['node'] == 'sink_porcelain')
    P, T = mesh['pos'], mesh['tris']
    # triángulos de la cavidad: sus tres vértices sobre la superficie analítica (fuera quedan el
    # sumidero, el hueco del rebosadero y la encimera)
    fv, _, zv = SK.analytic_deviation(P)
    rho_v = np.hypot(P[:, 0], P[:, 2] - SK.ZC)
    okv = (np.abs(fv) < 0.0015) & (zv <= 3) & (rho_v > SK.DRAIN_R - 1e-4) & (P[:, 1] < SK.YD + 1e-4)
    sel = okv[T].all(axis=1)
    S = sample_triangles(P, T[sel], 6)
    full, sharp, zone = SK.analytic_deviation(S)
    pure = (zone == 0) | (zone == 3)
    dev = {
        'samples': int(len(S)), 'triangles': int(sel.sum()),
        'convention': 'mm; + = el punto de la malla queda dentro de la cavidad analítica (sobra loza), - = fuera',
        'vs_full_shape_mm': {'max': round(float(full.max()) * 1000, 3), 'min': round(float(full.min()) * 1000, 3),
                             'mean_abs': round(float(np.abs(full).mean()) * 1000, 3)},
        'vs_plain_formula_outside_fillet_and_rim_mm': {'max': round(float(sharp[pure].max()) * 1000, 3),
                                                       'min': round(float(sharp[pure].min()) * 1000, 3)},
        'fillet_band_vs_plain_formula_mm': {'max': round(float(sharp[zone == 1].max()) * 1000, 3),
                                            'note': 'el empalme r=0.015 rellena la esquina fondo-pared: hasta ~2.7 mm '
                                                    'más alto/adentro que la fórmula sin empalme, en una franja de ~1 cm'},
        'rim_band_vs_plain_formula_mm': {'min': round(float(sharp[zone == 2].min()) * 1000, 3),
                                         'note': 'el labio redondeado r=0.010 se retira de la arista viva de la fórmula '
                                                 '(solo por encima de y~0.823): la cavidad es ahí algo más ancha'},
    }
    log('desviación interior: completa max %.3f / min %.3f mm; fórmula pura (fuera de empalmes) max %.3f / min %.3f mm; '
        'empalme vs fórmula pura max %.3f mm' % (dev['vs_full_shape_mm']['max'], dev['vs_full_shape_mm']['min'],
                                                 dev['vs_plain_formula_outside_fillet_and_rim_mm']['max'],
                                                 dev['vs_plain_formula_outside_fillet_and_rim_mm']['min'],
                                                 dev['fillet_band_vs_plain_formula_mm']['max']))
    taps = {}
    for name, key in (('tap_hot_handle', 'hot_left_C'), ('tap_cold_handle', 'cold_right_F')):
        t = finfo['taps'][name]
        taps[key] = {'base_center': r4(t['base']), 'spout_outlet': r4(t['outlet']), 'outlet_dir': [0.0, -1.0, 0.0],
                     'handle_node': name, 'handle_pivot': r4(t['hub']), 'cap_top': r4(t['cap_top'])}
    ch = finfo['chain']
    px, pz = SK.PLUG_C
    meta = dict(summ)
    meta.update({
        'file': 'bath_sink.glb', 'frame': 'origen en el suelo bajo la pila; frente +Z; trasera plana en z=-0.215',
        'basin': {
            'center_xz': [0.0, SK.ZC], 'bottom_y': SK.Y0, 'bottom_semi_axes_xz': [SK.BX, SK.BZ],
            'wall': 'h in [0, 0.17] sobre el fondo: ax(h) = 0.085 + 0.47 h, az(h) = 0.065 + 0.36 h',
            'deck_y': round(SK.YD, 4), 'fillet_radius': SK.RF, 'rim_radius': SK.RR,
            'fillet_and_rim_construction': 'en cada semiplano vertical por el eje (x=0, z=0.010) y ángulo psi: '
                'pared = recta rho = r0 + k (y - 0.660) con r0 = rho_wall(0, psi), r1 = rho_wall(0.17, psi), '
                'k = (r1 - r0) / 0.17; empalme = arco r=0.015 tangente al fondo y a esa recta; borde = arco r=0.010 '
                'tangente a la recta y al plano y=0.83. rho_wall(h, psi) = 1/sqrt((cos psi/ax)^2 + (sin psi/az)^2)',
            'opening_at_deck_semi_axes_xz': [round(SK.ax(SK.HW), 4), round(SK.az(SK.HW), 4)],
            'interior_roughness': '~0.15 (0.12-0.20) en la pila; encimera ~0.25-0.45; exterior ~0.36-0.6',
            'measured_deviation': dev,
        },
        'drain': {'center': [0.0, SK.Y0, SK.ZC], 'hole_radius': SK.THROAT_R, 'strainer_outer_radius': 0.0274,
                  'strainer_top_y': 0.6614},
        'overflow_slot': {'center': [0.0, round(float(np.mean(SK.SLOT_Y)), 4),
                                     round(SK.ZC + float(SK.rho_wall(np.mean(SK.SLOT_Y) - SK.Y0, math.pi / 2)), 4)],
                          'size_xy': [0.025, round(SK.SLOT_Y[1] - SK.SLOT_Y[0], 4)], 'depth': SK.SLOT_DEPTH},
        'plug': {'center_bottom': [px, 0.6603, pz], 'radius_bottom': 0.016, 'radius_top': 0.0196, 'height': 0.0143,
                 'note': 'tapón de goma de pie sobre el fondo, junto al desagüe (obstáculo para el ratón)'},
        'chain': {'from_overflow': r4(ch[0]), 'to_plug': r4(ch[-1]), 'radius': SK.CHAIN_R},
        'taps': taps,
        'materials_note': {'sink_porcelain': 'loza (Principled: color + ORM[G rugosidad, B metal] + normal); '
                                             'rugosidad pila ~0.15, encimera ~0.25+, exterior ~0.36+',
                           'sink_fittings': 'grifos, tapitas C/F, rejilla, tapón, anilla y cadenilla (metal/no metal por ORM)'},
    })
    return meta


# ------------------------------------------------------------------ principal


def main():
    args = parse_args()
    only = set(args.only.split(','))
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(TEX_DIR, exist_ok=True)
    meta = {}
    if os.path.exists(META):
        try:
            meta = json.load(open(META, encoding='utf-8'))
        except Exception:
            meta = {}
    meta['generator'] = 'tools/blender/bath/build_bath.py (Blender %s)' % bpy.app.version_string
    meta['units'] = 'metros, ejes glTF (Y arriba)'
    built = []
    if 'sink' in only:
        objs, meta['bath_sink'] = build_sink(args)
        park(objs, 0.0)
        built.append(objs)
    if 'toilet' in only:
        import bt_toilet as TO
        objs, meta['bath_toilet'] = TO.build(args, OUT_DIR, TEX_DIR, log, ao_or_ones)
        park(objs, 1.0)
        built.append(objs)
    if 'wrench' in only:
        import bt_wrench as WR
        objs, meta['wrench'] = WR.build(args, OUT_DIR, TEX_DIR, log, ao_or_ones)
        park(objs, -0.7)
        built.append(objs)
    with open(META, 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=1, ensure_ascii=False)
    log('meta: %s' % META)
    if not args.no_blend and only >= {'sink', 'toilet', 'wrench'}:
        bpy.ops.wm.save_as_mainfile(filepath=BLEND, compress=True, relative_remap=True)
        log('blend: %s' % BLEND)


main()
