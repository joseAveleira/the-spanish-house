# Reimporta un .glb en una escena vacía e imprime: nodos, triángulos, caja (ejes glTF),
# materiales, imágenes y el volumen con signo de cada malla (>0 = normales hacia fuera).
# Uso: blender --background --factory-startup --python tools/blender/coat/validate_glb.py -- RUTA.glb
import sys

import bpy

path = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)


def gl(v):  # Blender (x, y, z) -> glTF (x, z, -y)
    return (v.x, v.z, -v.y)


INF = float('inf')
gmin, gmax = [INF] * 3, [-INF] * 3
total = 0
print('\n=== nodos ===')
for ob in sorted(bpy.data.objects, key=lambda o: o.name):
    loc = gl(ob.matrix_world.translation)
    par = ob.parent.name if ob.parent else '-'
    line = f'{ob.name:14s} {ob.type:6s} padre={par:10s} pos(glTF)=({loc[0]:+.3f}, {loc[1]:+.3f}, {loc[2]:+.3f})'
    if ob.type == 'MESH':
        me = ob.data
        me.calc_loop_triangles()
        n = len(me.loop_triangles)
        total += n
        mw = ob.matrix_world
        pts = [gl(mw @ v.co) for v in me.vertices]
        mn = [min(p[k] for p in pts) for k in range(3)]
        mx = [max(p[k] for p in pts) for k in range(3)]
        for k in range(3):
            gmin[k], gmax[k] = min(gmin[k], mn[k]), max(gmax[k], mx[k])
        vol = 0.0
        for t in me.loop_triangles:
            a, b, c = (mw @ me.vertices[i].co for i in t.vertices)
            vol += a.dot(b.cross(c)) / 6.0
        mats = ', '.join(m.name for m in me.materials if m)
        line += (f' tris={n:5d} mats=[{mats}] vol={vol * 1000:+.3f} L'
                 f'\n{"":16s}caja x[{mn[0]:+.3f},{mx[0]:+.3f}] y[{mn[1]:+.3f},{mx[1]:+.3f}] z[{mn[2]:+.3f},{mx[2]:+.3f}]')
    print(line)
print(f'\nTOTAL tris: {total}')
print(f'caja total (glTF, m): x[{gmin[0]:+.3f}, {gmax[0]:+.3f}] y[{gmin[1]:+.3f}, {gmax[1]:+.3f}] '
      f'z[{gmin[2]:+.3f}, {gmax[2]:+.3f}]')
print('\n=== materiales ===')
for m in bpy.data.materials:
    imgs = []
    if m.node_tree:
        for nd in m.node_tree.nodes:
            if nd.type == 'TEX_IMAGE' and nd.image:
                imgs.append(f'{nd.image.name} {nd.image.size[0]}x{nd.image.size[1]}')
    print(f'{m.name:12s} doble_cara={not m.use_backface_culling!s:5s} texturas={imgs}')
print('\n=== imágenes ===')
for im in bpy.data.images:
    print(f'{im.name:20s} {im.size[0]}x{im.size[1]} {im.file_format}')
