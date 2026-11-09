# -*- coding: utf-8 -*-
"""Utilidades comunes para las telas simuladas (Blender 5.2, headless).

Convenio: las posiciones se escriben en ejes glTF (Y arriba, metros) con gl(x, y, z).
Blender es Z arriba; el exportador glTF convierte (x, y, z)_blender -> (x, z, -y)_glTF.
"""
import bpy
import bmesh
import json
import os
import struct
import sys
import time

import numpy as np
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
MODELS = os.path.join(ROOT, 'public', 'assets', 'models')
OUT_DIR = os.path.join(ROOT, 'public', 'assets', 'blender')
TEX_DIR = os.path.join(HERE, 'textures')


# ---------------------------------------------------------------- ejes
def gl(x, y, z):
    """glTF -> Blender."""
    return Vector((x, -z, y))


def to_gl(v):
    """Blender -> glTF."""
    return (v[0], v[2], -v[1])


def gl_np(a):
    """glTF -> Blender para arrays (..., 3)."""
    a = np.asarray(a, dtype=np.float64)
    return np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1)


def verts_gl(obj):
    """Vértices en coordenadas de mundo, ejes glTF (array N x 3)."""
    me = obj.data
    co = np.zeros(len(me.vertices) * 3)
    me.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    M = np.array(obj.matrix_world)
    co = co @ M[:3, :3].T + M[:3, 3]
    return np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1)


def set_verts_gl(obj, g):
    """Escribe vértices (ejes glTF, mundo) en un objeto sin transformación."""
    b = np.stack([g[:, 0], -g[:, 2], g[:, 1]], 1).ravel()
    obj.data.vertices.foreach_set('co', b)
    obj.data.update()


# ---------------------------------------------------------------- línea de órdenes
def cli(defaults):
    """Argumentos tras '--': --out <glb> --preview <dir> --frames N ..."""
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    opts = dict(defaults)
    i = 0
    while i < len(argv):
        k = argv[i].lstrip('-')
        if i + 1 < len(argv) and not argv[i + 1].startswith('--'):
            opts[k] = argv[i + 1]
            i += 2
        else:
            opts[k] = True
            i += 1
    return opts


# ---------------------------------------------------------------- escena
def reset(fps=24):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = fps
    sc.frame_start = 1
    sc.frame_set(1)
    return sc


def link(obj):
    bpy.context.scene.collection.objects.link(obj)
    return obj


def apply_transform(obj):
    """Hornea la matriz de mundo en la malla."""
    bpy.context.view_layer.update()
    mw = obj.matrix_world.copy()
    obj.parent = None
    obj.data.transform(mw)
    obj.location = (0, 0, 0)
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = (0, 0, 0)
    obj.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def import_gltf(path, name=None):
    """Importa un glTF y devuelve un único objeto malla con transformaciones aplicadas."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        o.rotation_mode = 'XYZ'
        apply_transform(o)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o)
    obj = meshes[0]
    if len(meshes) > 1:
        bm = bmesh.new()
        for o in meshes:
            bm.from_mesh(o.data)
        bm.to_mesh(obj.data)
        bm.free()
        for o in meshes[1:]:
            bpy.data.objects.remove(o)
    if name:
        obj.name = name
    return obj


def mesh_object(name, verts, faces, uvs=None):
    """Crea un objeto malla. verts en ejes Blender; uvs: lista por vértice (u, v)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    if uvs is not None:
        uvl = me.uv_layers.new(name='UVMap')
        li = np.zeros(len(me.loops), dtype=np.int64)
        me.loops.foreach_get('vertex_index', li)
        uv = np.asarray(uvs, dtype=np.float64)[li]
        uvl.data.foreach_set('uv', uv.ravel())
    return link(bpy.data.objects.new(name, me))


def grid_faces(nu, nv):
    """Caras de una rejilla (nu x nv celdas), índice = j * (nu + 1) + i."""
    w = nu + 1
    return [(j * w + i, j * w + i + 1, (j + 1) * w + i + 1, (j + 1) * w + i)
            for j in range(nv) for i in range(nu)]


def orient_normals(obj, ref_dir_gl, center_gl=None):
    """Voltea todas las caras si la normal media apunta contra ref_dir (o hacia center)."""
    me = obj.data
    n = np.zeros(len(me.polygons) * 3)
    me.polygons.foreach_get('normal', n)
    n = n.reshape(-1, 3)
    ng = np.stack([n[:, 0], n[:, 2], -n[:, 1]], 1)
    if center_gl is not None:
        c = np.zeros(len(me.polygons) * 3)
        me.polygons.foreach_get('center', c)
        c = c.reshape(-1, 3)
        cg = np.stack([c[:, 0], c[:, 2], -c[:, 1]], 1)
        d = cg - np.asarray(center_gl)
        score = (ng * d).sum(1).mean()
    else:
        score = (ng @ np.asarray(ref_dir_gl)).mean()
    if score < 0:
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.reverse_faces(bm, faces=bm.faces, flip_multires=False)
        bm.to_mesh(me)
        bm.free()


def recalc_normals(obj):
    """Normales hacia fuera en mallas cerradas (la colisión de tela usa su sentido)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def smooth(obj):
    me = obj.data
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    me.update()


def vgroup(obj, name, weights):
    """weights: dict índice -> peso."""
    g = obj.vertex_groups.new(name=name)
    for i, w in weights.items():
        if w > 0:
            g.add([int(i)], float(w), 'REPLACE')
    return g


def tri_count(obj):
    me = obj.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def relax(obj, factor=0.4, repeat=2):
    """Suavizado ligero tras la simulación (quita dientes de sierra en pliegues muy cerrados)."""
    m = obj.modifiers.new('Smooth', 'SMOOTH')
    m.factor = factor
    m.iterations = repeat
    bake(obj)
    return obj


def decimate(obj, target_tris):
    """Reduce (collapse) hasta ~target_tris conservando UV."""
    t = tri_count(obj)
    if t <= target_tris:
        return t
    m = obj.modifiers.new('Decimate', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = target_tris / t
    m.use_collapse_triangulate = True
    bake(obj)
    return tri_count(obj)


# ---------------------------------------------------------------- simulación
def add_collider(obj, thick=0.003, friction=5.0, damping=0.2, single_sided=False):
    obj.modifiers.new('Collision', 'COLLISION')
    cs = obj.collision
    cs.thickness_outer = thick
    cs.thickness_inner = max(0.001, thick * 0.5)
    cs.cloth_friction = friction
    cs.damping = damping
    cs.use_normal = single_sided
    return cs


def add_cloth(obj, frames, settings=None, collision=None, pin=None):
    mod = obj.modifiers.new('Cloth', 'CLOTH')
    s = mod.settings
    for k, v in (settings or {}).items():
        setattr(s, k, v)
    c = mod.collision_settings
    for k, v in (collision or {}).items():
        setattr(c, k, v)
    if pin:
        s.vertex_group_mass = pin
    mod.point_cache.frame_start = 1
    mod.point_cache.frame_end = frames
    return mod


def simulate(frames, label='cloth', every=20, on_frame=None):
    sc = bpy.context.scene
    sc.frame_end = max(sc.frame_end, frames)
    t0 = time.time()
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if on_frame:
            on_frame(f)
        if f % every == 0 or f == frames:
            print('[%s] frame %d/%d  %.1fs' % (label, f, frames, time.time() - t0), flush=True)
    return time.time() - t0


def bake(obj):
    """Sustituye la malla por la evaluada (modificadores aplicados en el frame actual)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(obj.evaluated_get(dg))
    old = obj.data
    obj.modifiers.clear()
    if old.shape_keys:
        obj.shape_key_clear()
    obj.data = me
    if old.users == 0:
        bpy.data.meshes.remove(old)
    me.name = obj.name
    return obj


def remove(obj):
    me = obj.data if obj.type == 'MESH' else None
    bpy.data.objects.remove(obj)
    if me is not None and me.users == 0:
        bpy.data.meshes.remove(me)


# ---------------------------------------------------------------- materiales
def material(name, color, rough=0.9, metal=0.0, image=None, alpha_clip=None, double_sided=True):
    """Principled BSDF simple. image: ruta a la textura de color. alpha_clip: umbral (MASK)."""
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (color[0], color[1], color[2], 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    m.diffuse_color = (color[0], color[1], color[2], 1.0)
    m.roughness = rough
    if image:
        img = bpy.data.images.load(image, check_existing=True)
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        tex.location = (-500, 200)
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha_clip is not None:
            # glTF MASK: Alpha -> Math(Greater Than, umbral) -> Alpha
            gt = nt.nodes.new('ShaderNodeMath')
            gt.operation = 'GREATER_THAN'
            gt.inputs[1].default_value = alpha_clip
            gt.location = (-250, -100)
            nt.links.new(tex.outputs['Alpha'], gt.inputs[0])
            nt.links.new(gt.outputs[0], bsdf.inputs['Alpha'])
            try:
                m.surface_render_method = 'DITHERED'
            except Exception:
                pass
    m.use_backface_culling = not double_sided
    return m


def assign(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def save_image(rgb, path, alpha=None, quality=90):
    """Guarda un array float (H, W, 3) en 0..1 (fila 0 = arriba) como JPEG o PNG."""
    h, w = rgb.shape[:2]
    a = np.ones((h, w)) if alpha is None else alpha
    px = np.dstack([rgb, a])[::-1].astype(np.float32).ravel()
    img = bpy.data.images.new(os.path.basename(path), w, h, alpha=alpha is not None)
    img.pixels.foreach_set(px)
    img.filepath_raw = path
    img.file_format = 'PNG' if path.lower().endswith('.png') else 'JPEG'
    if alpha is not None:
        img.alpha_mode = 'STRAIGHT'
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(filepath=path, quality=quality)
    bpy.data.images.remove(img)
    return path


# ---------------------------------------------------------------- exportación y validación
def export_glb(objs, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    for o in bpy.context.scene.objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
              export_yup=True, export_animations=False, export_morph=False, export_skins=False,
              export_cameras=False, export_lights=False, export_extras=False,
              export_texcoords=True, export_normals=True, export_tangents=False,
              export_vertex_color='NONE', export_image_format='AUTO', export_materials='EXPORT')
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        for k in ('export_vertex_color', 'export_texcoords'):
            kw.pop(k, None)
        bpy.ops.export_scene.gltf(**kw)
    print('EXPORTED', path, os.path.getsize(path), 'bytes')
    return path


def glb_json(path):
    with open(path, 'rb') as f:
        data = f.read()
    n = struct.unpack_from('<I', data, 12)[0]
    return json.loads(data[20:20 + n].decode('utf-8'))


def validate(path):
    """Reimporta el .glb en una escena limpia e imprime un resumen."""
    reset()
    bpy.ops.import_scene.gltf(filepath=path)
    tris, mn, mx, nodes = 0, np.full(3, 1e9), np.full(3, -1e9), []
    for o in bpy.context.scene.objects:
        nodes.append(o.name)
        if o.type != 'MESH':
            continue
        tris += tri_count(o)
        g = verts_gl(o)
        mn = np.minimum(mn, g.min(0))
        mx = np.maximum(mx, g.max(0))
    j = glb_json(path)
    mats = [{'name': m.get('name'), 'alphaMode': m.get('alphaMode', 'OPAQUE'),
             'alphaCutoff': m.get('alphaCutoff'), 'doubleSided': m.get('doubleSided', False),
             'baseColorFactor': m.get('pbrMetallicRoughness', {}).get('baseColorFactor'),
             'roughness': m.get('pbrMetallicRoughness', {}).get('roughnessFactor'),
             'textured': 'baseColorTexture' in m.get('pbrMetallicRoughness', {})}
            for m in j.get('materials', [])]
    imgs = [(im.name, tuple(im.size)) for im in bpy.data.images]
    info = {
        'file': path, 'bytes': os.path.getsize(path), 'triangles': tris,
        'bbox_min_gltf': [round(float(v), 4) for v in mn],
        'bbox_max_gltf': [round(float(v), 4) for v in mx],
        'size_gltf': [round(float(v), 4) for v in (mx - mn)],
        'nodes': [n.get('name') for n in j.get('nodes', [])],
        'meshes': [m.get('name') for m in j.get('meshes', [])],
        'materials': mats,
        'images': [{'name': im.get('name'), 'mimeType': im.get('mimeType')} for im in j.get('images', [])],
        'image_sizes': imgs,
        'extensionsUsed': j.get('extensionsUsed', []),
    }
    print('VALIDATE ' + json.dumps(info, indent=1))
    return info


# ---------------------------------------------------------------- vista previa (Cycles CPU)
def preview_setup(res=(820, 620), samples=32):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.max_bounces = 6
    try:
        sc.cycles.use_denoising = True
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'PNG'
    if not sc.world:
        sc.world = bpy.data.worlds.new('preview_world')
    try:
        sc.world.use_nodes = True
    except Exception:
        pass
    cam = bpy.data.objects.get('preview_cam')
    if cam is None:
        cam = link(bpy.data.objects.new('preview_cam', bpy.data.cameras.new('preview_cam')))
    sc.camera = cam
    return sc


def world(color=(0.05, 0.05, 0.05), strength=1.0):
    bg = bpy.context.scene.world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (color[0], color[1], color[2], 1.0)
    bg.inputs[1].default_value = strength


def camera(pos_gl, target_gl, lens=35.0):
    cam = bpy.context.scene.camera
    cam.data.lens = lens
    cam.data.clip_start = 0.01
    p, t = gl(*pos_gl), gl(*target_gl)
    cam.location = p
    cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler()


def light(name, kind, pos_gl, energy, color=(1, 1, 1), size=0.05, target_gl=None):
    lo = bpy.data.objects.get(name)
    if lo is None:
        ld = bpy.data.lights.new(name, type=kind)
        lo = link(bpy.data.objects.new(name, ld))
    ld = lo.data
    ld.energy = energy
    ld.color = color
    if kind == 'AREA':
        ld.size = size
    else:
        ld.shadow_soft_size = size
    lo.location = gl(*pos_gl)
    if target_gl is not None:
        lo.rotation_euler = (gl(*target_gl) - lo.location).to_track_quat('-Z', 'Y').to_euler()
    return lo


def hide_lights():
    for o in bpy.context.scene.objects:
        if o.type == 'LIGHT':
            o.hide_render = True


def render(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    sc = bpy.context.scene
    sc.render.filepath = path
    t0 = time.time()
    bpy.ops.render.render(write_still=True)
    print('RENDER', path, '%.1fs' % (time.time() - t0), flush=True)


def candle_and_neutral(out_dir, name, views, candle_pos, candle_energy=6.0, neutral=None):
    """Renderiza cada vista con luz de vela (cálida, tenue) y una vista con luz neutra."""
    preview_setup()
    sc = bpy.context.scene
    for o in [o for o in sc.objects if o.type == 'LIGHT']:
        ld = o.data
        bpy.data.objects.remove(o)
        bpy.data.lights.remove(ld)
    paths = []
    # vela: punto cálido pequeño + cielo casi negro
    world((0.012, 0.014, 0.02), 1.0)
    light('candle', 'POINT', candle_pos, candle_energy, (1.0, 0.56, 0.24), 0.012)
    sc.view_settings.exposure = 0.0
    for vname, (pos, tgt, lens) in views.items():
        camera(pos, tgt, lens)
        p = os.path.join(out_dir, '%s_%s_candle.png' % (name, vname))
        render(p)
        paths.append(p)
    # neutra: luz de área blanca + entorno gris
    hide_lights()
    world((0.42, 0.42, 0.42), 0.6)
    n = neutral or {}
    light('key', 'AREA', n.get('pos', (1.5, 2.5, 1.5)), n.get('energy', 60.0), (1, 1, 1), n.get('size', 1.0),
          target_gl=n.get('target', (0, 0.5, 0)))
    first = n.get('view') or list(views.keys())[0]
    pos, tgt, lens = views[first]
    camera(pos, tgt, lens)
    p = os.path.join(out_dir, '%s_%s_neutral.png' % (name, first))
    render(p)
    paths.append(p)
    return paths


def box(name, size_gl, center_gl, mat=None):
    """Caja simple (colisionador / contexto). size y center en ejes glTF."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    sx, sy, sz = size_gl
    for v in bm.verts:
        v.co = Vector((v.co.x * sx, -v.co.z * sz, v.co.y * sy)) + gl(*center_gl)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me))
    if mat:
        assign(obj, mat)
    return obj


def cylinder(name, p0_gl, p1_gl, radius, seg=16, mat=None, caps=True):
    """Cilindro entre dos puntos (ejes glTF)."""
    a, b = gl(*p0_gl), gl(*p1_gl)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=caps, segments=seg, radius1=radius, radius2=radius, depth=d.length)
    rot = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) * 0.5) @ rot, verts=bm.verts)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = link(bpy.data.objects.new(name, me))
    if mat:
        assign(obj, mat)
    return obj
