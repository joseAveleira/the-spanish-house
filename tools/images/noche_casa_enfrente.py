# La casa de enfrente, de la foto (Commons, «Casa Pobladura-Era-2011.JPG», Tamorlan, CC BY 3.0): fuera
# lo de después de 1974 (antena y parabólica, el contador), de noche con la luna de cara, y la mariposa
# de Ánimas encendida tras el ventanuco. Uso: python -I night_photo.py <foto> <salida.jpg> [vista.jpg]
import sys
import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
W0, H0 = im.size  # 3840 x 2560
S = W0 / 1400.0  # (las coordenadas de abajo, medidas en la copia de 1400 px)
a = np.asarray(im).astype(np.float32) / 255.0

def box(x0, y0, x1, y1):
    return int(x0 * S), int(y0 * S), int(x1 * S), int(y1 * S)

def clone(dst, dx, dy, feather=6):
    """copia sobre dst (en coords de 1400 px) lo que hay desplazado (dx, dy), con el borde difuminado"""
    x0, y0, x1, y1 = box(*dst)
    sx, sy = int(dx * S), int(dy * S)
    patch = a[y0 + sy:y1 + sy, x0 + sx:x1 + sx].copy()
    h, w = patch.shape[:2]
    m = np.ones((h, w), np.float32)
    f = int(feather * S)
    if f > 0:
        r = np.minimum(np.minimum(np.arange(w)[None, :], np.arange(w)[::-1][None, :]), np.minimum(np.arange(h)[:, None], np.arange(h)[::-1][:, None]))
        m = np.clip(r / f, 0, 1)
    a[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - m[..., None]) + patch * m[..., None]

# la parabólica y el mástil de la antena (sobre los árboles: árboles de al lado; sobre la pared: piedra)
clone((1078, 0, 1192, 120), 150, 0)
clone((1078, 110, 1192, 210), 150, 0)
clone((1140, 200, 1178, 345), -60, 0, 4)
# el contador de la luz (piedra de su izquierda)
clone((1122, 554, 1200, 616), 0, -92, 4)
# el parche de chapa roja del portón: tablas de su izquierda
clone((462, 650, 614, 800), 0, -170, 3)

# --- de noche, con la luna: desaturar, bajar, tono frío, sombras más hondas
L = (0.3 * a[..., 0] + 0.59 * a[..., 1] + 0.11 * a[..., 2])[..., None]
c = a * 0.35 + L * 0.65
c = np.power(c, 1.35)  # (más contraste abajo: la luna)
c = c * np.array([0.42, 0.50, 0.70], np.float32) * 0.80
c = c / (1 + 0.9 * c)  # (las luces, comprimidas: las persianas blancas no brillan tanto)
c = c * 1.35
# el cielo y los árboles de arriba, casi negros (y un poco más azules hacia el borde de arriba)
yy = np.linspace(0, 1, a.shape[0])[:, None, None]
trees = np.clip((0.28 - yy) / 0.28, 0, 1)
c = c * (1 - 0.55 * trees) + np.array([0.01, 0.015, 0.035], np.float32) * trees * 0.6
# viñeta suave (la luna da en el centro de la fachada)
xx = np.linspace(-1, 1, a.shape[1])[None, :, None]
vy = np.linspace(-1, 1, a.shape[0])[:, None, None]
c = c * (1 - 0.35 * np.clip(xx * xx * 0.8 + vy * vy * 0.4, 0, 1))

# --- la mariposa de Ánimas tras el ventanuco (cristal y marco de madera bajo la persiana del centro)
gx0, gy0, gx1, gy1 = box(782, 357, 868, 398)
h, w = gy1 - gy0, gx1 - gx0
yv, xv = np.mgrid[0:h, 0:w].astype(np.float32)
cx, cy = w * 0.55, h * 0.7
d = np.sqrt(((xv - cx) / (w * 0.6)) ** 2 + ((yv - cy) / (h * 0.9)) ** 2)
glow = np.clip(1 - d, 0, 1) ** 1.6
warm = np.array([1.0, 0.62, 0.28], np.float32)
glass = c[gy0:gy1, gx0:gx1]
# (solo donde es cristal: lo oscuro del hueco; el marco de madera queda)
dark = np.clip((0.18 - L[gy0:gy1, gx0:gx1, 0]) / 0.18, 0, 1)[..., None]
c[gy0:gy1, gx0:gx1] = glass + (warm * (0.25 + 0.75 * glow[..., None]) * 0.85) * np.clip(dark * 1.6, 0, 1)
# y su luz en la piedra de alrededor, muy floja
Hh, Ww = c.shape[:2]
Y, X = np.mgrid[0:Hh, 0:Ww].astype(np.float32)
gcx, gcy = (gx0 + gx1) / 2, (gy0 + gy1) / 2
r = np.sqrt((X - gcx) ** 2 + ((Y - gcy) * 1.3) ** 2) / (95 * S)
spill = np.clip(1 - r, 0, 1) ** 2.2
c = c + (warm * 0.10)[None, None, :] * spill[..., None]

c = np.clip(c, 0, 1)
img = Image.fromarray((c * 255 + 0.5).astype(np.uint8))
img = img.resize((2048, int(round(2048 * H0 / W0))), Image.LANCZOS)
img = img.filter(ImageFilter.UnsharpMask(radius=1.2, percent=40, threshold=2))
img.save(out, quality=86, optimize=True, progressive=True)
print('ok', img.size)
if len(sys.argv) > 3:
    v = img.copy(); v.thumbnail((1400, 1000)); v.save(sys.argv[3], quality=88)
