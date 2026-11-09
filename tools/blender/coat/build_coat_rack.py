# Perchero de pared con abrigo negro, boina y bastón -> public/assets/blender/coat_rack.glb
#
# Uso (sin interfaz):
#   blender --background --factory-startup --python tools/blender/coat/build_coat_rack.py -- \
#       [--out RUTA.glb] [--preview CARPETA] [--samples 32] [--no-export]
#
# Ejes glTF: pared en z=0, frente +Z, origen en el suelo bajo el centro de la tabla.
import argparse
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.dont_write_bytecode = True   # sin __pycache__ en el repo

import bpy  # noqa: E402

import cr_coat  # noqa: E402
import cr_mesh  # noqa: E402
import cr_preview  # noqa: E402
import cr_props  # noqa: E402
import cr_textures  # noqa: E402

PROJECT = os.path.normpath(os.path.join(HERE, '..', '..', '..'))


def parse_args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default=os.path.join(PROJECT, 'public', 'assets', 'blender', 'coat_rack.glb'))
    ap.add_argument('--preview', default='')
    ap.add_argument('--samples', type=int, default=32)
    ap.add_argument('--no-export', action='store_true')
    return ap.parse_args(argv)


def tris(ob):
    me = ob.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def main():
    args = parse_args()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ferrule_v, knots_v = cr_props.stick_tex_marks()
    mats = cr_textures.build_materials(os.path.join(HERE, '_build'), PROJECT, ferrule_v, knots_v)

    root = cr_mesh.make_empty('coat_rack', (0, 0, 0), size=0.1)
    objs = [root]
    objs.append(cr_mesh.make_object('rack_rail', cr_props.build_rail(), mats['rack_wood'], parent=root))
    objs.append(cr_mesh.make_object('rack_hooks', cr_props.build_hooks(), mats['hook_brass'], parent=root))
    # marcadores: punto de apoyo de cada gancho (para colgar/animar cosas)
    for nm, xh in zip(('hook_L', 'hook_C', 'hook_R'), cr_props.HOOK_X):
        objs.append(cr_mesh.make_empty(nm, cr_props.hook_rest_point(xh), parent=root))

    rest_r, arm_c, arm_r, arm_t = cr_props.hook_rest_frame(0.30)
    coat, cstats = cr_coat.build_coat(arm_c, arm_r, arm_t)
    objs.append(cr_mesh.make_object('coat', coat, mats['coat_wool'], origin=rest_r, parent=root))

    rest_l = cr_props.hook_rest_point(-0.30)
    objs.append(cr_mesh.make_object('beret', cr_props.build_beret(-0.30), mats['beret_wool'], origin=rest_l,
                                    parent=root))
    stick, contact, tilt = cr_props.build_stick()
    objs.append(cr_mesh.make_object('walking_stick', stick, mats['stick_wood'], origin=contact, parent=root))

    total = 0
    for ob in objs:
        if ob.type == 'MESH':
            n = tris(ob)
            total += n
            print(f'[stats] {ob.name}: {n} tris')
    print('[stats] coat parts:', cstats)
    print(f'[stats] total tris: {total}  | bastón inclinado {tilt:.1f} grados, apoyo {contact.round(4)}')

    if not args.no_export:
        os.makedirs(os.path.dirname(args.out), exist_ok=True)
        bpy.ops.object.select_all(action='DESELECT')
        for ob in objs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = root
        opts = dict(filepath=args.out, export_format='GLB', use_selection=True, export_apply=True,
                    export_yup=True, export_image_format='AUTO', export_texcoords=True, export_normals=True,
                    export_materials='EXPORT', export_cameras=False, export_lights=False,
                    export_animations=False, export_tangents=False)
        try:
            bpy.ops.export_scene.gltf(**opts)
        except TypeError as e:
            print('[export] opciones reducidas:', e)
            bpy.ops.export_scene.gltf(filepath=args.out, export_format='GLB', use_selection=True,
                                      export_apply=True, export_yup=True)
        print('[export]', args.out, os.path.getsize(args.out), 'bytes')

    if args.preview:
        cr_preview.render_all(args.preview, args.samples)


main()
