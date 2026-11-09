# Utilidades de Blender compartidas por los generadores (pensadas para --background).
# Convención: la geometría se genera en ejes glTF (Y arriba, +Z al frente) y se
# convierte a Blender (Z arriba) al crear la malla; el exportador la devuelve a glTF.
import json
import math
import os
import struct

import bpy
import numpy as np


# ---------------------------------------------------------------------------
# Escena y ejes
# ---------------------------------------------------------------------------
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def gl2bl(P):
    P = np.asarray(P, float).reshape(-1, 3)
    return np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1)


def bl2gl(P):
    P = np.asarray(P, float).reshape(-1, 3)
    return np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def select_only(objs, active=None):
    bpy.context.view_layer.update()
    for o in bpy.context.scene.objects:
        if o is not None:
            o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def remove(ob):
    me = ob.data if ob.type == 'MESH' else None
    bpy.data.objects.remove(ob, do_unlink=True)
    if me is not None and me.users == 0:
        bpy.data.meshes.remove(me)


# ---------------------------------------------------------------------------
# Mallas
# ---------------------------------------------------------------------------
class MeshAcc:
    """Acumula piezas (vértices glTF, caras, UV por vértice, material por cara)."""

    def __init__(self):
        self.V, self.F, self.UV, self.M = [], [], [], []
        self.n = 0

    def add(self, V, F, UV=None, mat=0):
        V = np.asarray(V, float).reshape(-1, 3)
        if UV is None:
            UV = np.zeros((len(V), 2))
        self.V.append(V)
        self.UV.append(np.asarray(UV, float).reshape(-1, 2))
        mats = [mat] * len(F) if np.isscalar(mat) else list(mat)  # material por cara
        for f, m in zip(F, mats):
            self.F.append(tuple(int(i) + self.n for i in f))
            self.M.append(int(m))
        self.n += len(V)

    def arrays(self):
        return np.concatenate(self.V), self.F, np.concatenate(self.UV), self.M

    def tris(self):
        return sum(len(f) - 2 for f in self.F)


def make_mesh(name, V, F, UV=None, M=None, mats=(), smooth=True):
    """Crea objeto Blender. V en ejes glTF; UV por vértice; M índice de material por cara."""
    me = bpy.data.meshes.new(name)
    me.from_pydata(gl2bl(V).tolist(), [], [list(f) for f in F])
    me.validate(clean_customdata=False)
    if UV is not None:
        uvl = me.uv_layers.new(name='UVMap')
        li = np.empty(len(me.loops), np.int64)
        me.loops.foreach_get('vertex_index', li)
        uvl.data.foreach_set('uv', np.asarray(UV, np.float32)[li].ravel())
    for m in mats:
        me.materials.append(m)
    if M is not None and len(mats) > 1:
        me.polygons.foreach_set('material_index', np.asarray(M, np.int32))
    me.update()
    ob = link(bpy.data.objects.new(name, me))
    if smooth:
        me.shade_smooth()
    return ob


def mesh_arrays(ob, world=True):
    """Lee vértices (glTF), caras (lista) y UV por loop de un objeto."""
    me = ob.data
    V = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get('co', V)
    V = V.reshape(-1, 3)
    if world:
        M = np.array(ob.matrix_world)
        V = V @ M[:3, :3].T + M[:3, 3]
    F = [tuple(p.vertices) for p in me.polygons]
    return bl2gl(V), F


def evaluated_copy(ob, name):
    """Aplica los modificadores (vía depsgraph) en un objeto nuevo."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    me.name = name
    new = link(bpy.data.objects.new(name, me))
    new.matrix_world = ob.matrix_world
    return new


def decimate(ob, target_tris, weights=None, vg_factor=4.0, name=None):
    """Colapso de aristas hasta ~target_tris. weights (por vértice, 0..1) protege zonas."""
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    mod = ob.modifiers.new('dec', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = min(1.0, target_tris / max(tris, 1))
    mod.use_collapse_triangulate = True
    if weights is not None:
        vg = ob.vertex_groups.new(name='keep')
        q = np.round(np.clip(weights, 0, 1) * 20).astype(int)
        for lvl in np.unique(q):
            idx = np.nonzero(q == lvl)[0].tolist()
            vg.add(idx, lvl / 20.0, 'REPLACE')
        mod.vertex_group = 'keep'
        mod.vertex_group_factor = vg_factor
    low = evaluated_copy(ob, name or (ob.name + '_low'))
    ob.modifiers.remove(mod)
    low.vertex_groups.clear()
    low.data.shade_smooth()
    return low


def smart_uv(ob, margin=0.004, angle=66.0):
    select_only([ob], ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin,
                             area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ---------------------------------------------------------------------------
# Imágenes (numpy <-> Blender). Filas de abajo arriba, como Blender.
# ---------------------------------------------------------------------------
def srgb(lin):
    lin = np.clip(lin, 0.0, 1.0)
    return np.where(lin <= 0.0031308, lin * 12.92, 1.055 * np.power(lin, 1 / 2.4) - 0.055)


def image_from_array(name, arr, float_buffer=False):
    """arr (H, W, 3|4) en 0..1, fila 0 = abajo."""
    h, w = arr.shape[:2]
    if arr.shape[2] == 3:
        arr = np.concatenate([arr, np.ones((h, w, 1))], 2)
    img = bpy.data.images.new(name, w, h, alpha=False, float_buffer=float_buffer)
    img.pixels.foreach_set(np.asarray(arr, np.float32).ravel())
    return img


def image_to_array(img):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def save_jpeg(arr, path, quality=90, data=False):
    """Guarda un array como JPEG y lo carga como imagen de fichero (para que el
    exportador glTF lo incruste tal cual). data=True -> espacio 'Non-Color'."""
    tmp = image_from_array(os.path.basename(path) + '_tmp', arr)
    tmp.file_format = 'JPEG'
    tmp.save(filepath=path, quality=quality)
    bpy.data.images.remove(tmp)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    img.pack()
    return img


def height_to_normal(hgt, strength, wrap=True):
    """Mapa de normales tangente (OpenGL, +Y arriba) desde un mapa de alturas (fila 0 abajo)."""
    if wrap:
        dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
        dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    else:
        dy, dx = np.gradient(hgt)
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(hgt)], 2)
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5


# ---------------------------------------------------------------------------
# Materiales (Principled BSDF compatible con el exportador glTF)
# ---------------------------------------------------------------------------
def _gltf_output_group():
    """Grupo 'glTF Material Output' (el exportador lee de aquí la oclusión)."""
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def pbr_material(name, color=(0.8, 0.8, 0.8), metallic=0.0, roughness=0.5,
                 base_img=None, orm_img=None, normal_img=None, normal_strength=1.0,
                 use_occlusion=False, double_sided=False):
    """orm_img: R = oclusión, G = rugosidad, B = metálico (convención glTF)."""
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    x = -700
    if base_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = base_img, (x, 300)
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if orm_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = orm_img, (x, 0)
        sep = nodes.new('ShaderNodeSeparateColor')
        sep.location = (x + 300, 0)
        links.new(t.outputs['Color'], sep.inputs['Color'])
        links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        if use_occlusion:
            gn = nodes.new('ShaderNodeGroup')
            gn.node_tree = _gltf_output_group()
            gn.location = (x + 600, -350)
            links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    if normal_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = normal_img, (x, -350)
        nm = nodes.new('ShaderNodeNormalMap')
        nm.location = (x + 300, -350)
        nm.inputs['Strength'].default_value = normal_strength
        links.new(t.outputs['Color'], nm.inputs['Color'])
        links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    m.use_backface_culling = not double_sided
    return m


# ---------------------------------------------------------------------------
# Horneado (Cycles CPU)
# ---------------------------------------------------------------------------
def setup_cycles(samples=8):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = False
    except Exception:
        pass
    return sc


def bake_to(low, image, bake_type, high=(), extrusion=0.002, ray=0.005, margin=8):
    """Hornea en 'image' (nodo activo del material de low). high = objetos fuente."""
    sc = bpy.context.scene
    mat = low.active_material
    nodes = mat.node_tree.nodes
    tn = nodes.get('__bake__') or nodes.new('ShaderNodeTexImage')
    tn.name = '__bake__'
    tn.image = image
    nodes.active = tn
    select_only(list(high) + [low], low)
    bk = sc.render.bake
    bk.use_selected_to_active = bool(high)
    bk.cage_extrusion = extrusion
    bk.max_ray_distance = ray
    bk.margin = margin
    bk.use_clear = False
    kw = dict(type=bake_type, use_selected_to_active=bool(high), cage_extrusion=extrusion,
              max_ray_distance=ray, margin=margin, use_clear=False)
    if bake_type == 'NORMAL':
        kw['normal_space'] = 'TANGENT'
    bpy.ops.object.bake(**kw)
    nodes.remove(tn)


# ---------------------------------------------------------------------------
# Exportación y comprobación
# ---------------------------------------------------------------------------
def export_glb(objs, path, tangents=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    select_only(objs, objs[0])
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True, export_apply=True,
        export_yup=True, export_texcoords=True, export_normals=True,
        export_tangents=tangents, export_materials='EXPORT', export_image_format='AUTO',
        export_cameras=False, export_lights=False, export_animations=False,
        export_extras=False)


def _img_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    i = 2
    while i < len(b) - 9:
        if b[i] != 0xFF:
            i += 1
            continue
        mk = b[i + 1]
        if mk in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    return None


def glb_report(path):
    """Resumen leído directamente del .glb (sin Blender)."""
    data = open(path, 'rb').read()
    jlen = struct.unpack('<I', data[12:16])[0]
    js = json.loads(data[20:20 + jlen])
    bin0 = 20 + jlen + 8
    out = {'bytes': len(data), 'nodes': [n.get('name') for n in js.get('nodes', [])],
           'meshes': [], 'materials': [m.get('name') for m in js.get('materials', [])], 'images': []}
    tris = 0
    for m in js.get('meshes', []):
        for p in m['primitives']:
            if 'indices' in p:
                tris += js['accessors'][p['indices']]['count'] // 3
            out['meshes'].append((m.get('name'), js['materials'][p['material']]['name'] if 'material' in p else None,
                                  js['accessors'][p['attributes']['POSITION']]['count']))
    out['tris'] = tris
    for im in js.get('images', []):
        bv = js['bufferViews'][im['bufferView']]
        b = data[bin0 + bv.get('byteOffset', 0): bin0 + bv.get('byteOffset', 0) + bv['byteLength']]
        out['images'].append((im.get('name'), im.get('mimeType'), _img_size(b), bv['byteLength']))
    mats = []
    for m in js.get('materials', []):
        pb = m.get('pbrMetallicRoughness', {})
        mats.append({'name': m.get('name'), 'base': pb.get('baseColorFactor'), 'metal': pb.get('metallicFactor'),
                     'rough': pb.get('roughnessFactor'), 'tex': [k for k in ('baseColorTexture', 'metallicRoughnessTexture') if k in pb]
                     + [k for k in ('normalTexture', 'occlusionTexture', 'emissiveTexture') if k in m],
                     'doubleSided': m.get('doubleSided', False), 'alpha': m.get('alphaMode', 'OPAQUE')})
    out['material_detail'] = mats
    lo = np.full(3, np.inf)
    hi = -lo
    for acc_i in [p['attributes']['POSITION'] for m in js.get('meshes', []) for p in m['primitives']]:
        a = js['accessors'][acc_i]
        lo = np.minimum(lo, a['min'])
        hi = np.maximum(hi, a['max'])
    out['bbox_gltf'] = (lo.round(4).tolist(), hi.round(4).tolist())
    return out


def validate(path):
    """Reimporta en escena limpia e imprime triángulos, caja (ejes glTF), nombres e imágenes."""
    reset()
    bpy.ops.import_scene.gltf(filepath=path)
    tris, P = 0, []
    print('== VALIDATE', path)
    for ob in bpy.context.scene.objects:
        print('  node:', ob.name, ob.type, 'parent:', ob.parent.name if ob.parent else None)
        if ob.type == 'MESH':
            tris += tri_count(ob)
            V, _ = mesh_arrays(ob)
            P.append(V)
            print('    mesh:', ob.data.name, 'verts', len(ob.data.vertices), 'tris', tri_count(ob),
                  'mats', [m.name for m in ob.data.materials], 'uv', [u.name for u in ob.data.uv_layers])
    P = np.concatenate(P)
    print('  TRIS total:', tris)
    print('  BBOX glTF min', P.min(0).round(4), 'max', P.max(0).round(4), 'size', (P.max(0) - P.min(0)).round(4))
    for im in bpy.data.images:
        print('  image:', im.name, tuple(im.size), im.file_format, im.colorspace_settings.name)
    rep = glb_report(path)
    for k, v in rep.items():
        print('  glb.' + k, v)
    return rep
