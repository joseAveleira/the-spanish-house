# Texturas (numpy, repetibles) y materiales PBR metal/rugosidad compatibles con glTF.
# Las imágenes se guardan como JPEG en _build/ y se incrustan tal cual en el .glb.
import os
import shutil
import numpy as np
import bpy

from cr_mesh import smoothstep

TEX_SIZE = 512


def _band_noise(shape, seed, f_lo, f_hi, aniso=(1.0, 1.0)):
    """Ruido periódico (repetible sin costuras) filtrado en una banda de frecuencias (ciclos/px)."""
    rng = np.random.default_rng(seed)
    h, w = shape
    fy = np.fft.fftfreq(h)[:, None] * aniso[0]
    fx = np.fft.fftfreq(w)[None, :] * aniso[1]
    f = np.sqrt(fx * fx + fy * fy)
    filt = smoothstep(f_lo * 0.6, f_lo, f) * (1.0 - smoothstep(f_hi, f_hi * 1.5, f))
    spec = np.fft.fft2(rng.normal(size=shape)) * filt
    n = np.real(np.fft.ifft2(spec))
    return (n - n.mean()) / (n.std() + 1e-9)


def _height_to_normal(h, strength):
    # convención OpenGL (+V arriba); fila 0 = abajo, como guarda Blender los píxeles
    dx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    dy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    n = np.stack([-dx * strength, -dy * strength, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def lin2srgb(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def save_jpeg(arr, path, name, non_color=False, quality=90):
    """arr: (h, w, 3) en [0,1] ya codificado (sRGB para color). Devuelve la imagen recargada del JPEG."""
    h, w, _ = arr.shape
    tmp = bpy.data.images.new(name + '_tmp', w, h, alpha=False, float_buffer=False)
    if non_color:
        tmp.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[..., :3] = np.clip(arr, 0.0, 1.0)
    tmp.pixels.foreach_set(rgba.ravel())
    tmp.file_format = 'JPEG'
    try:
        tmp.save(filepath=path, quality=quality)
    except TypeError:
        tmp.filepath_raw = path
        tmp.save()
    bpy.data.images.remove(tmp)
    img = bpy.data.images.load(path, check_existing=False)
    img.name = name
    if non_color:
        img.colorspace_settings.name = 'Non-Color'
    return img


def wool_maps(out_dir):
    """Paño de lana negra (abrigo): color con moteado de fibras y normal de fieltro + sarga leve."""
    s = TEX_SIZE
    fine = _band_noise((s, s), 11, 0.18, 0.5)
    mid = _band_noise((s, s), 12, 0.012, 0.05)
    fib = _band_noise((s, s), 13, 0.06, 0.25, aniso=(0.35, 1.0))   # fibras algo alargadas
    yy, xx = np.mgrid[0:s, 0:s]
    twill = np.sin(2 * np.pi * (xx + yy) / 8.0)                      # sarga diagonal (64 cordones por baldosa)
    h = 0.9 * fine + 0.55 * fib + 0.45 * mid + 0.22 * twill * (0.6 + 0.4 * smoothstep(-1, 1, mid))
    nor = _height_to_normal(h, 0.28)
    # albedo lineal ~0.03 (lana negra), algo de pelusa gris y polvo
    lint = np.clip(_band_noise((s, s), 14, 0.2, 0.5) - 2.4, 0, None)
    lin = 0.024 * (1.0 + 0.16 * mid + 0.10 * fine + 0.12 * fib) + 0.04 * lint
    col = np.stack([lin * 1.00, lin * 0.975, lin * 0.95], -1)
    return (save_jpeg(lin2srgb(col), os.path.join(out_dir, 'coat_wool_col.jpg'), 'coat_wool_col'),
            save_jpeg(nor, os.path.join(out_dir, 'coat_wool_nor.jpg'), 'coat_wool_nor', non_color=True, quality=92))


def felt_normal(out_dir):
    s = 256
    h = _band_noise((s, s), 21, 0.12, 0.5) + 0.6 * _band_noise((s, s), 22, 0.03, 0.09)
    return save_jpeg(_height_to_normal(h, 0.3), os.path.join(out_dir, 'beret_felt_nor.jpg'),
                     'beret_felt_nor', non_color=True, quality=92)


def stick_color(out_dir, ferrule_v, knots_v):
    """Bastón de castaño: veta a lo largo (V), nudos oscuros, contera negra abajo."""
    w, h = 128, 512
    streak = _band_noise((h, w), 31, 0.01, 0.2, aniso=(6.0, 0.6))   # vetas largas en V
    fine = _band_noise((h, w), 32, 0.15, 0.5)
    t = smoothstep(-1.6, 1.6, streak + 0.25 * fine)
    light = np.array([0.20, 0.095, 0.045])
    dark = np.array([0.075, 0.034, 0.016])
    lin = dark[None, None, :] * (1 - t[..., None]) + light[None, None, :] * t[..., None]
    v = (np.arange(h)[:, None] + 0.5) / h
    u = (np.arange(w)[None, :] + 0.5) / w
    for kv, ku in knots_v:
        du = np.minimum(np.abs(u - ku), 1 - np.abs(u - ku))
        d = (du / 0.09) ** 2 + ((v - kv) / 0.010) ** 2
        lin = lin * (1 - 0.65 * np.exp(-d)[..., None])
    # puño desgastado por la mano: algo más oscuro y uniforme
    grip = smoothstep(0.86, 0.95, v)[..., None]
    lin = lin * (1 - 0.25 * grip)
    # contera de goma/hierro
    fer = smoothstep(ferrule_v + 0.004, ferrule_v - 0.002, v)[..., None]
    lin = lin * (1 - fer) + np.array([0.022, 0.021, 0.02])[None, None, :] * fer
    return save_jpeg(lin2srgb(lin), os.path.join(out_dir, 'stick_wood_col.jpg'), 'stick_wood_col')


def rail_maps(out_dir, src_dir):
    """Madera barnizada vieja: reutiliza wood_table_worn (Poly Haven, CC0) reducida a 512."""
    out = []
    for src, dst, nc in (('diff.jpg', 'rack_wood_col.jpg', False), ('nor.jpg', 'rack_wood_nor.jpg', True)):
        p = os.path.join(out_dir, dst)
        shutil.copyfile(os.path.join(src_dir, src), p)          # trabajamos sobre una copia
        img = bpy.data.images.load(p, check_existing=False)
        img.scale(TEX_SIZE, TEX_SIZE)
        img.file_format = 'JPEG'
        try:
            img.save(filepath=p, quality=90)
        except TypeError:
            img.save()
        bpy.data.images.remove(img)
        img = bpy.data.images.load(p, check_existing=False)
        img.name = dst[:-4]
        if nc:
            img.colorspace_settings.name = 'Non-Color'
        out.append(img)
    return out


def make_material(name, color=(0.5, 0.5, 0.5), tex=None, nor=None, nor_strength=1.0,
                  roughness=0.5, metallic=0.0, double_sided=False):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if bsdf is None:
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        outn = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None) or nt.nodes.new('ShaderNodeOutputMaterial')
        nt.links.new(bsdf.outputs['BSDF'], outn.inputs['Surface'])
    if tex is not None:
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = tex
        tn.location = (-500, 250)
        nt.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if nor is not None:
        tn = nt.nodes.new('ShaderNodeTexImage')
        tn.image = nor
        tn.location = (-700, -200)
        nm = nt.nodes.new('ShaderNodeNormalMap')
        nm.location = (-300, -200)
        nm.inputs['Strength'].default_value = nor_strength
        nt.links.new(tn.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    m.use_backface_culling = not double_sided
    m.diffuse_color = (*color, 1.0)
    return m


def build_materials(build_dir, project_root, ferrule_v, knots_v):
    os.makedirs(build_dir, exist_ok=True)
    wool_col, wool_nor = wool_maps(build_dir)
    felt_nor = felt_normal(build_dir)
    stick_col = stick_color(build_dir, ferrule_v, knots_v)
    rail_col, rail_nor = rail_maps(build_dir, os.path.join(project_root, 'public', 'assets', 'textures', 'wood_table_worn'))
    return {
        # el abrigo se ve por dentro (escote, bajo, puños): material a doble cara
        'coat_wool': make_material('coat_wool', (0.03, 0.029, 0.028), wool_col, wool_nor, 0.7, 0.93, 0.0, True),
        'beret_wool': make_material('beret_wool', (0.021, 0.021, 0.024), None, felt_nor, 0.5, 0.96, 0.0, False),
        'rack_wood': make_material('rack_wood', (0.25, 0.12, 0.06), rail_col, rail_nor, 0.6, 0.62, 0.0, False),
        'hook_brass': make_material('hook_brass', (0.56, 0.42, 0.22), None, None, 1.0, 0.42, 1.0, False),
        'stick_wood': make_material('stick_wood', (0.14, 0.07, 0.035), stick_col, None, 1.0, 0.5, 0.0, False),
    }
