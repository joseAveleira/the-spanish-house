# Texturas (numpy, repetibles) y materiales PBR metal/rugosidad del figurante del perchero.
# Reutiliza de cr_textures el ruido periódico, la normal desde altura, el guardado JPEG y make_material.
# Todo oscuro a propósito: en el juego casi solo lo alumbra la vela.
import os
import numpy as np
import bpy

from cr_mesh import smoothstep
from cr_textures import _band_noise, _height_to_normal, lin2srgb, save_jpeg, make_material

S = 512


def _srgb2lin(x):
    x = np.clip(x, 0.0, 1.0)
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def _uv_grids(s):
    v = np.repeat(((np.arange(s) + 0.5) / s)[:, None], s, 1)   # fila 0 = abajo (v = 0), como guarda Blender
    u = np.repeat(((np.arange(s) + 0.5) / s)[None, :], s, 0)
    return u, v


def coat_wool(d):
    """Paño de lana gris marengo: moteado de fibras, pelusa y sarga diagonal suave en la normal."""
    s = S
    fine = _band_noise((s, s), 111, 0.18, 0.5)
    mid = _band_noise((s, s), 112, 0.012, 0.05)
    fib = _band_noise((s, s), 113, 0.06, 0.25, aniso=(0.35, 1.0))
    yy, xx = np.mgrid[0:s, 0:s]
    twill = np.sin(2 * np.pi * (xx + yy) / 8.0)
    h = 0.9 * fine + 0.55 * fib + 0.45 * mid + 0.25 * twill * (0.6 + 0.4 * smoothstep(-1, 1, mid))
    nor = _height_to_normal(h, 0.30)
    lint = np.clip(_band_noise((s, s), 114, 0.2, 0.5) - 2.3, 0, None)
    lin = 0.042 * (1.0 + 0.16 * mid + 0.10 * fine + 0.12 * fib) + 0.05 * lint
    col = np.stack([lin * 1.00, lin * 0.955, lin * 0.91], -1)
    return (save_jpeg(lin2srgb(col), os.path.join(d, 'fig_coat_col.jpg'), 'fig_coat_col'),
            save_jpeg(nor, os.path.join(d, 'fig_coat_nor.jpg'), 'fig_coat_nor', non_color=True, quality=92))


def hat_felt(d):
    """Fieltro pardo casi negro con polvo en la copa y el ala; franja v 0.865-0.985 = cinta de grogrén."""
    s = S
    u, v = _uv_grids(s)
    fine = _band_noise((s, s), 121, 0.15, 0.5)
    mid = _band_noise((s, s), 122, 0.02, 0.08)
    big = _band_noise((s, s), 123, 0.004, 0.015)
    band = smoothstep(0.862, 0.868, v) * (1 - smoothstep(0.984, 0.990, v))
    lin = 0.030 * (1 + 0.14 * mid + 0.07 * fine + 0.10 * big)
    felt = np.stack([lin * 1.0, lin * 0.90, lin * 0.80], -1)
    zone = (smoothstep(0.02, 0.05, v) * (1 - smoothstep(0.10, 0.14, v))
            + smoothstep(0.42, 0.44, v) * (1 - smoothstep(0.49, 0.52, v)))
    dust = np.clip(0.5 + 0.5 * _band_noise((s, s), 124, 0.01, 0.06), 0, 1) * zone
    felt = felt * (1 - 0.35 * dust[..., None]) + np.array([0.075, 0.070, 0.062]) * 0.35 * dust[..., None]
    rib = np.sin(2 * np.pi * u * s / 4.0)
    blin = 0.012 * (1 + 0.08 * fine + 0.10 * rib)
    ribbon = np.stack([blin, blin * 0.97, blin * 0.95], -1)
    col = felt * (1 - band[..., None]) + ribbon * band[..., None]
    edge = np.exp(-((v - 0.866) / 0.003) ** 2)
    h = (0.8 * fine + 0.5 * mid) * (1 - band) + (0.9 * rib + 0.2 * fine) * band + 0.4 * edge
    nor = _height_to_normal(h, 0.35)
    return (save_jpeg(lin2srgb(col), os.path.join(d, 'fig_hat_col.jpg'), 'fig_hat_col'),
            save_jpeg(nor, os.path.join(d, 'fig_hat_nor.jpg'), 'fig_hat_nor', non_color=True, quality=92))


def scarf_knit(d):
    """Punto de media grueso (uves en columnas a lo largo de la bufanda), pardo oscuro."""
    s = S
    nu, nv = 16, 20
    yy, xx = np.mgrid[0:s, 0:s].astype(np.float64)
    cw, ch = s / nu, s / nv
    px = np.mod(xx + 0.5, cw)
    py0 = np.mod(yy + 0.5, ch)
    r = 0.30 * cw
    h = np.zeros((s, s))
    for dy in (-ch, 0.0, ch):          # piernas de la celda y de las vecinas de arriba/abajo
        py = py0 + dy
        for ax, ay, bx, by in ((0.12 * cw, 1.08 * ch, 0.5 * cw, -0.04 * ch),
                               (0.88 * cw, 1.08 * ch, 0.5 * cw, -0.04 * ch)):
            vx, vy = bx - ax, by - ay
            t = np.clip(((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy), 0, 1)
            dd = np.hypot(px - ax - t * vx, py - ay - t * vy)
            h = np.maximum(h, np.sqrt(np.clip(1 - (dd / r) ** 2, 0, 1)))
    fine = _band_noise((s, s), 131, 0.2, 0.5)
    h = h + 0.12 * fine
    rng = np.random.default_rng(132)
    cell = rng.uniform(0.86, 1.14, (nv, nu))[(yy // ch).astype(int) % nv, (xx // cw).astype(int) % nu]
    tone = 1 + 0.10 * _band_noise((s, s), 133, 0.005, 0.03)
    lin = (0.55 + 0.45 * np.clip(h, 0, 1)) * cell * tone
    col = np.stack([0.042 * lin, 0.031 * lin, 0.025 * lin], -1)
    fuzz = np.clip(_band_noise((s, s), 134, 0.25, 0.5) - 2.2, 0, None)
    col = col + 0.015 * fuzz[..., None]
    nor = _height_to_normal(h, 2.2)
    return (save_jpeg(lin2srgb(col), os.path.join(d, 'fig_scarf_col.jpg'), 'fig_scarf_col'),
            save_jpeg(nor, os.path.join(d, 'fig_scarf_nor.jpg'), 'fig_scarf_nor', non_color=True, quality=92))


def boot_leather(d):
    """Cuero pardo viejo. Mapa único: v 0-0.05 canto de la suela, 0.05-0.065 vira, 0.07-0.90 caña y pie
    (0 en la vira, 1 en el borde), 0.90-0.915 borde, 0.92-1 forro. u: 0 talón (costura), 0.5 puntera."""
    s = S
    u, v = _uv_grids(s)
    fine = _band_noise((s, s), 141, 0.2, 0.5)
    grain = _band_noise((s, s), 142, 0.08, 0.25)
    mott = _band_noise((s, s), 143, 0.004, 0.02)
    warp = _band_noise((s, s), 144, 0.01, 0.04)
    speck = np.clip(_band_noise((s, s), 145, 0.15, 0.5) - 1.8, 0, None)
    up = np.clip((v - 0.07) / 0.83, 0, 1)
    front = np.cos(2 * np.pi * (u - 0.5))                  # 1 en la puntera, -1 en el talón
    ank = smoothstep(0.24, 0.31, up) * (1 - smoothstep(0.50, 0.60, up))
    vamp = smoothstep(0.10, 0.14, up) * (1 - smoothstep(0.22, 0.27, up)) * smoothstep(0.2, 0.8, front)
    # arrugas: ruido estirado en horizontal (trazos largos e irregulares alrededor de la caña)
    wr = np.tanh(1.6 * _band_noise((s, s), 146, 0.05, 0.12, aniso=(1.0, 0.12)))
    wv = np.tanh(1.6 * _band_noise((s, s), 147, 0.07, 0.16, aniso=(1.0, 0.18)))
    creases = (ank * (0.6 + 0.4 * front) * wr + vamp * wv) * (0.8 + 0.2 * warp)
    upper = (v > 0.068) & (v < 0.90)
    base = np.array([0.060, 0.034, 0.020])[None, None, :] * (1 + 0.20 * mott + 0.06 * fine)[..., None]
    worn = np.array([0.120, 0.083, 0.057])
    wear = (smoothstep(0.6, 0.95, front) * smoothstep(0.22, 0.08, up)
            + smoothstep(-0.6, -0.95, front) * smoothstep(0.26, 0.10, up)
            + 0.35 * np.clip(creases, 0, 1) + smoothstep(0.965, 0.995, up))
    wear = np.clip(wear * (0.7 + 0.3 * mott), 0, 1)
    col = base * (1 - 0.55 * wear[..., None]) + worn * 0.55 * wear[..., None]
    col = col * (1 - 0.35 * np.clip(-creases, 0, 1))[..., None]          # el fondo de la arruga, más oscuro
    dust_c = np.array([0.150, 0.135, 0.110])
    dust = np.clip(smoothstep(0.14, 0.0, up) * (0.6 + 0.4 * smoothstep(0.0, 0.9, front)) + 0.25 * speck, 0, 0.8)
    col = col * (1 - dust[..., None] * 0.35) + dust_c * dust[..., None] * 0.35
    sole = np.array([0.026, 0.019, 0.014])[None, None, :] * (1 + 0.1 * fine)[..., None]
    sdust = np.clip(smoothstep(0.03, 0.0, v) * 0.8 + 0.4 * speck, 0, 0.9)
    sole = sole * (1 - sdust[..., None] * 0.6) + dust_c * sdust[..., None] * 0.6
    welt = np.array([0.045, 0.029, 0.019])[None, None, :] * (1 - 0.4 * dust[..., None]) + dust_c * 0.3
    lining = np.array([0.036, 0.025, 0.018])[None, None, :] * (1 + 0.1 * fine)[..., None]
    col = np.where(upper[..., None], col, 0)
    col = col + np.where((v < 0.05)[..., None], sole, 0) + np.where(((v >= 0.05) & (v <= 0.068))[..., None], welt, 0)
    col = col + np.where((v >= 0.90)[..., None], lining, 0)
    # costura trasera
    seam = np.exp(-(np.minimum(u, 1 - u) / 0.006) ** 2) * upper
    col = col * (1 - 0.4 * seam[..., None])
    stitch = seam * (0.5 + 0.5 * np.sin(2 * np.pi * up * 140))
    h = 0.45 * grain + 0.2 * fine + 1.2 * creases * upper - 1.2 * seam + 0.6 * stitch
    nor = _height_to_normal(h, 0.55)
    return (save_jpeg(lin2srgb(col), os.path.join(d, 'fig_boot_col.jpg'), 'fig_boot_col'),
            save_jpeg(nor, os.path.join(d, 'fig_boot_nor.jpg'), 'fig_boot_nor', non_color=True, quality=92))


def stand_wood(d, src_dir):
    """Nogal oscuro barnizado y gastado: reutiliza wood_table_worn (Poly Haven, CC0) reducida a 512."""
    out = []
    for src, dst, nc in (('diff.jpg', 'fig_wood_col.jpg', False), ('nor.jpg', 'fig_wood_nor.jpg', True)):
        img = bpy.data.images.load(os.path.join(src_dir, src), check_existing=False)
        if nc:
            img.colorspace_settings.name = 'Non-Color'
        img.scale(S, S)
        arr = np.array(img.pixels[:], dtype=np.float32).reshape(S, S, 4)[..., :3]
        bpy.data.images.remove(img)
        if not nc:
            lin = _srgb2lin(arr)
            lum = lin.mean(-1, keepdims=True)
            lin = (0.6 * lin + 0.4 * lum) * 0.50
            arr = lin2srgb(lin)
        out.append(save_jpeg(arr, os.path.join(d, dst), dst[:-4], non_color=nc, quality=90))
    return out


def build_materials(build_dir, project_root):
    os.makedirs(build_dir, exist_ok=True)
    cc, cn = coat_wool(build_dir)
    hc, hn = hat_felt(build_dir)
    sc, sn = scarf_knit(build_dir)
    bc, bn = boot_leather(build_dir)
    wc, wn = stand_wood(build_dir, os.path.join(project_root, 'public', 'assets', 'textures', 'wood_table_worn'))
    return {
        # el abrigo y las botas se ven por dentro (cuello, bajo, puños, caña): doble cara
        'coat': make_material('fig_coat_wool', (0.042, 0.040, 0.038), cc, cn, 0.7, 0.92, 0.0, True),
        'hat': make_material('fig_hat_felt', (0.030, 0.027, 0.024), hc, hn, 0.6, 0.86, 0.0, False),
        'scarf': make_material('fig_scarf_knit', (0.050, 0.036, 0.028), sc, sn, 1.0, 0.95, 0.0, False),
        'boot': make_material('fig_boot_leather', (0.070, 0.040, 0.024), bc, bn, 0.8, 0.58, 0.0, True),
        'wood': make_material('fig_stand_wood', (0.060, 0.032, 0.020), wc, wn, 0.6, 0.45, 0.0, False),
    }
