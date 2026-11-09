# Pintura procedural 2D con numpy: distancias firmadas 2D, cobertura suavizada, ruido y desenfoque.
# Las unidades las decide quien llama (aquí casi siempre milímetros sobre la superficie).
import numpy as np


def aa(d, w):
    """Cobertura 0..1 de una forma de distancia firmada d (negativa dentro); w = suavizado."""
    return np.clip(0.5 - d / w, 0.0, 1.0)


def circle(x, y, cx, cy, r):
    return np.hypot(x - cx, y - cy) - r


def segment(x, y, ax, ay, bx, by):
    px, py = x - ax, y - ay
    bax, bay = bx - ax, by - ay
    h = np.clip((px * bax + py * bay) / (bax * bax + bay * bay + 1e-12), 0.0, 1.0)
    return np.hypot(px - bax * h, py - bay * h)


def capsule(x, y, a, b, r):
    return segment(x, y, a[0], a[1], b[0], b[1]) - r


def polyline(x, y, pts, w):
    """Trazo por una polilínea con semiancho w (escalar o por punto)."""
    pts = np.asarray(pts, float)
    w = np.broadcast_to(np.asarray(w, float), (len(pts),))
    d = np.full(np.shape(x), 1e9)
    for i in range(len(pts) - 1):
        ax, ay = pts[i]
        bx, by = pts[i + 1]
        px, py = x - ax, y - ay
        bax, bay = bx - ax, by - ay
        h = np.clip((px * bax + py * bay) / (bax * bax + bay * bay + 1e-12), 0.0, 1.0)
        d = np.minimum(d, np.hypot(px - bax * h, py - bay * h) - (w[i] + (w[i + 1] - w[i]) * h))
    return d


def spiral(cx, cy, r0, r1, a0, turns, n=22, sense=1.0):
    t = np.linspace(0.0, 1.0, n)
    a = a0 + sense * turns * 2 * np.pi * t
    r = r0 + (r1 - r0) * t
    return np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)


def leaf(x, y, cx, cy, length, width, ang):
    """Hoja (vesica) centrada en (cx, cy) con el eje largo a 'ang' radianes."""
    ca, sa = np.cos(ang), np.sin(ang)
    lx = (x - cx) * ca + (y - cy) * sa
    ly = -(x - cx) * sa + (y - cy) * ca
    R = (length * length / 4 + width * width / 4) / width
    off = R - width / 2
    return np.maximum(np.hypot(lx, ly - off) - R, np.hypot(lx, ly + off) - R)


def rosette(x, y, cx, cy, r, n=6, ang=0.0):
    dx, dy = x - cx, y - cy
    th = np.arctan2(dy, dx) - ang
    rp = r * (0.58 + 0.42 * np.abs(np.cos(n * th / 2)))
    return (np.hypot(dx, dy) - rp) * 0.85


def star(x, y, cx, cy, ro, ri, n=8, ang=np.pi / 2):
    dx, dy = x - cx, y - cy
    th = np.arctan2(dy, dx) - ang
    f = np.abs(((th * n / (2 * np.pi)) % 1.0) - 0.5) * 2.0
    return (np.hypot(dx, dy) - (ri + (ro - ri) * f)) * 0.75


def band(v, v0, w):
    """Franja horizontal de semiancho w centrada en v0 (distancia firmada)."""
    return np.abs(v - v0) - w


def value_noise(h, w, cells, seed, octaves=3, periodic=False):
    """Ruido de valor suave (0..1) de tamaño (h, w); periodic hace que repita en horizontal."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        c = int(cells * 2 ** o)
        g = rng.random((c + 1, c + 1))
        if periodic:
            g[:, -1] = g[:, 0]
        ys = np.linspace(0, c, h, endpoint=False) + 0.5 * c / h
        xs = np.linspace(0, c, w, endpoint=False) + 0.5 * c / w
        y0 = np.clip(np.floor(ys).astype(int), 0, c - 1)
        x0 = np.clip(np.floor(xs).astype(int), 0, c - 1)
        fy = ys - y0
        fx = xs - x0
        fy = fy * fy * (3 - 2 * fy)
        fx = fx * fx * (3 - 2 * fx)
        top = g[y0][:, x0] * (1 - fx) + g[y0][:, x0 + 1] * fx
        bot = g[y0 + 1][:, x0] * (1 - fx) + g[y0 + 1][:, x0 + 1] * fx
        out += amp * (top * (1 - fy)[:, None] + bot * fy[:, None])
        tot += amp
        amp *= 0.5
    return out / tot


def blur(img, r, wrap_x=False):
    """Desenfoque de caja separable (dos pasadas ~ gaussiano), radio r en píxeles."""
    if r < 1:
        return img
    out = img.astype(float)
    for _ in range(2):
        for ax in (0, 1):
            pad = [(0, 0), (0, 0)]
            pad[ax] = (r, r)
            mode = 'wrap' if (wrap_x and ax == 1) else 'edge'
            p = np.pad(out, pad + [(0, 0)] * (out.ndim - 2), mode=mode)
            c = np.cumsum(p, axis=ax)
            c = np.concatenate([np.zeros_like(np.take(c, [0], axis=ax)), c], axis=ax)
            n = out.shape[ax]
            out = (np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax)
                   - np.take(c, np.arange(0, n), axis=ax)) / (2 * r + 1)
    return out


def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) == np.ndim(a) - 1 else t
    return a * (1 - t) + b * t


def lin(srgb8):
    """Color sRGB 0..255 -> lineal 0..1."""
    c = np.asarray(srgb8, float) / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
