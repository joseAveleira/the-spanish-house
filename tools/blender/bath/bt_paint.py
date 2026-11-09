# Pintura procedural de texturas (numpy) sobre el atlas UV ya rasterizado: cada texel conoce
# su posición 3D (ejes glTF), normal, etiqueta de región y atributos extra, así que todo se
# pinta "en el espacio" (grietas que cruzan islas, churretes que bajan por la pared...).
# Colores en sRGB 0..1. Salida: color, ORM (R=1, G rugosidad, B metal) y normales.
import os

import numpy as np

import bt_util as U


class Canvas:
    """Texels cubiertos (y su margen dilatado) de un atlas, aplanados a vectores."""

    def __init__(self, m):
        self.m = m
        self.size = m['size']
        self.idx = np.nonzero(m['filled'].ravel())[0]
        f = lambda a: a.reshape(-1, *a.shape[2:])[self.idx]
        self.P = f(m['pos'])
        self.N = f(m['nrm'])
        self.tag = f(m['tag'])
        self.obj = f(m['obj'])
        self.ex = f(m['ex']) if 'ex' in m else None
        self.texel = f(m['texel'])
        n = len(self.idx)
        self.col = np.zeros((n, 3))
        self.rough = np.full(n, 0.5)
        self.metal = np.zeros(n)
        self.height = np.zeros(n)

    def n(self):
        return len(self.idx)

    def img(self, vals, fill=0.0):
        """Vector (n,) o (n,k) -> imagen (H,W[,k])."""
        H = W = self.size
        sh = (H * W,) + vals.shape[1:]
        out = np.full(sh, fill, np.float64)
        out[self.idx] = vals
        return out.reshape((H, W) + vals.shape[1:])

    def from_img(self, im):
        return im.reshape(-1, *im.shape[2:])[self.idx]


def over(base, col, a):
    a = np.clip(a, 0, 1)[:, None]
    return base * (1 - a) + np.asarray(col, np.float64)[None, :] * a


def mul(base, col, a):
    """Oscurece/tiñe multiplicando por col con intensidad a."""
    a = np.clip(a, 0, 1)[:, None]
    return base * (1 - a + a * np.asarray(col, np.float64)[None, :])


def line_cover(d, width, texel, soft=0.45):
    """Cobertura de una línea de anchura 'width' (m) antialiasada al tamaño del texel. Si la
    línea es más fina que el texel se ensancha y se aclara un poco."""
    w = np.maximum(width, 0.75 * texel)
    k = np.clip(np.sqrt(width / w), 0.45, 1.0)
    return (1 - U.smoothstep(w * soft, w, d)) * k


def crazing(cv, cell, width, seed, sel=None):
    """Red de cuarteado (bordes de Voronoi 3D): intensidad 0..1 por texel."""
    out = np.zeros(cv.n())
    i = np.arange(cv.n()) if sel is None else np.nonzero(sel)[0]
    if len(i) == 0:
        return out
    _, e = U.voronoi3(cv.P[i], cell, seed)
    out[i] = line_cover(e, width, cv.texel[i])
    return out


def jagged_path(pts, n=120, amp=0.0012, freq=900.0, seed=0, normals=None):
    """Densifica una polilínea y le añade quiebros (para grietas)."""
    P = U.resample(U.catmull(np.asarray(pts, np.float64), 200), n)
    T = U.normalize(np.gradient(P, axis=0))
    if normals is None:
        normals = np.tile(np.array([0.0, 1.0, 0.0]), (n, 1))
    side = U.normalize(np.cross(T, normals))
    s = U.arclen(P)
    rng = np.random.default_rng(seed)
    j = np.cumsum(rng.normal(size=n)) * 0.25
    j = j - np.linspace(j[0], j[-1], n)
    zig = (U.vnoise3(np.stack([s * freq, np.zeros(n), np.full(n, seed * 3.1)], 1), seed) - 0.5) * 2
    off = amp * (0.6 * zig + 0.4 * np.clip(j, -2, 2))
    return P + side * off[:, None]


def crack(cv, pts, core_w=0.00028, halo_w=0.0028, seed=0):
    """Grieta: núcleo oscuro + halo de suciedad que se ha colado. Devuelve (núcleo, halo, t)."""
    d, t = U.seg_dist3(cv.P, pts, maxd=halo_w * 4)
    core = line_cover(d, core_w, cv.texel)
    nz = U.fbm3(cv.P * 700.0, 2, seed)
    halo = np.exp(-(d / halo_w) ** 2) * (0.55 + 0.6 * (nz - 0.5))
    halo *= d < halo_w * 3
    return core, np.clip(halo, 0, 1), t


def blob(cv, center, radius, seed, rough_edge=0.45, freq=None):
    """Mancha/desconchón de borde irregular: devuelve d normalizada (<1 dentro)."""
    c = np.asarray(center, np.float64)
    r = np.linalg.norm(cv.P - c[None, :], axis=1)
    near = r < radius * 2.5
    d = np.full(cv.n(), 9.0)
    if near.any():
        f = 0.9 / radius if freq is None else freq
        nz = 0.75 * U.fbm3(cv.P[near] * f, 2, seed) + 0.25 * U.fbm3(cv.P[near] * f * 5, 2, seed + 1)
        d[near] = r[near] / (radius * (1 - rough_edge + 2 * rough_edge * nz))
    return d


def stain_streaks(cv, path, width, seed, maxd=None, taper=0.5):
    """Reguero que baja por una superficie: cuerpo de anchura variable con hilillos a lo largo
    del recorrido y cerco más oscuro en el borde. Devuelve (alfa, cerco, t)."""
    d, t, Q, Td = U.seg_near3(cv.P, path, maxd if maxd is not None else width * 3)
    side = U.normalize(np.cross(Td, cv.N))
    u = np.sum((cv.P - Q) * side, axis=1)
    on = d < 1.0
    tt = np.where(on, t, 0.0)
    bulge = U.vnoise3(np.stack([tt * 7.0, np.zeros_like(tt), np.full_like(tt, seed * 1.7)], 1), seed)
    w = width * (1 - taper * tt) * (0.75 + 0.55 * bulge)
    riv = U.fbm3(np.stack([u * 650.0, tt * 5.0, np.full_like(tt, seed * 0.37)], 1), 3, seed + 1)
    body = (1 - U.smoothstep(0.50 * w, w, np.abs(u))) * on
    alpha = body * (0.30 + 0.70 * U.smoothstep(0.35, 0.72, riv)) * (1 - 0.55 * tt ** 1.5)
    tide = np.exp(-((np.abs(u) - 0.90 * w) / (0.09 * w)) ** 2) * on * (1 - 0.7 * tt)
    return np.clip(alpha, 0, 1), np.clip(tide, 0, 1), tt


def ao_factor(cv, objs, size=512, samples=24, distance=0.06):
    ao = U.bake_ao(objs, size, samples, distance)
    ao = U.blur(ao, 1, 1)
    ao = U.upsample(ao, cv.size)
    return np.clip(cv.from_img(ao), 0, 1)


def save_maps(cv, out_dir, name, orm_half=True, nrm_strength=1.0, quality=90, alpha=None):
    """Escribe <name>_col.jpg (o .png con alfa), <name>_orm.jpg y <name>_nrm.jpg; devuelve las imágenes."""
    os.makedirs(out_dir, exist_ok=True)
    col = cv.img(np.clip(cv.col, 0, 1))
    col_dil = col
    if alpha is not None:
        a = cv.img(np.clip(alpha, 0, 1))
        rgba = np.concatenate([col_dil, a[..., None]], -1)
        img_c = U.save_image(rgba, os.path.join(out_dir, name + '_col.png'))
    else:
        img_c = U.save_image(col_dil, os.path.join(out_dir, name + '_col.jpg'), quality)
    orm = np.stack([np.ones(cv.n()), np.clip(cv.rough, 0.02, 1), np.clip(cv.metal, 0, 1)], 1)
    orm_im = cv.img(orm, 0.5)
    if orm_half:
        orm_im = U.downsample2(orm_im)
    img_o = U.save_image(orm_im, os.path.join(out_dir, name + '_orm.jpg'), 92, non_color=True)
    h = cv.img(cv.height)
    nrm = U.height_to_normal(h, cv.m, nrm_strength)
    img_n = U.save_image(nrm, os.path.join(out_dir, name + '_nrm.jpg'), 92, non_color=True)
    return img_c, img_o, img_n
