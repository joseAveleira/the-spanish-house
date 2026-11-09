# Pintura de la máquina de escribir sobre el atlas (numpy). Cada texel sabe su posición 3D (ejes
# glTF de la máquina), normal, etiqueta, oclusión y extras (ex0 = convexidad, o el número de tecla
# en las caras de las teclas, con ex1/ex2 = coordenadas locales). Colores en sRGB 0..1; alturas en
# metros (de ahí salen las normales finas).
# Lectura a la vela: el martelé gris verdoso, satinado (rugosidad ~0,4), con los cantos gastados
# hasta el metal donde se toca; el cromo, picado y con sombra de óxido en los rincones; el cristal
# de las teclas muy brillante con la letra crema; la baquelita brillante y moleteada; la goma del
# rodillo mate, algo cristalizada donde pega el tipo; polvo en lo que mira arriba.
import math

import numpy as np

import tw_model as M
import tw_parts as K
import tw_util as U

sm = U.smoothstep
nz = U.normalize

PAINT = np.array([0.345, 0.405, 0.345])        # gris verdoso (verde Olivetti apagado)
BARE = np.array([0.56, 0.56, 0.54])           # la fundición debajo de la pintura
DUST = np.array([0.47, 0.44, 0.40])
CHROME = np.array([0.80, 0.79, 0.76])
CREAM = np.array([0.86, 0.82, 0.70])


def dust(cv, sel, amount=0.25, seed=0):
    """Polvo en lo que mira arriba y en los rincones: aclara, desatura y quita brillo."""
    N, P = cv.N[sel], cv.P[sel]
    up = np.clip(N[:, 1], 0, 1) ** 1.5
    crev = 1.0 - np.clip(cv.ao[sel], 0, 1)
    n = U.fbm3(P * 90.0, 3, seed)
    a = amount * (0.55 * up + 0.8 * crev * (0.3 + up)) * (0.5 + 0.9 * n)
    a = np.clip(a, 0, 0.55)
    cv.col[sel] = U.mix(cv.col[sel], DUST, a)
    cv.rough[sel] = np.minimum(1.0, cv.rough[sel] + 0.45 * a)
    cv.metal[sel] = cv.metal[sel] * (1 - a)


# ------------------------------------------------------------------ pintura martelé


def paint_body(cv, sel, seed=11):
    if not sel.any():
        return
    P, N = cv.P[sel], cv.N[sel]
    f1, edge = U.voronoi3(P, 0.0034, seed)                 # celdas del martelé
    cell = sm(0.0, 0.0017, f1)                              # 0 en el centro de la gota
    rim = sm(0.0007, 0.0, edge)
    big = U.fbm3(P * 28.0, 3, seed + 1)
    fine = U.fbm3(P * 420.0, 2, seed + 2)
    col = PAINT * (0.90 + 0.16 * big)[:, None] * (0.95 + 0.08 * cell)[:, None]
    col = col + 0.035 * rim[:, None]
    rough = 0.36 + 0.08 * fine + 0.07 * (1 - cell) - 0.05 * rim
    metal = 0.10 + 0.10 * rim
    height = -0.00005 * (1 - cell) + 0.000012 * rim
    # la junta del panel de los costados (fundición): una ranura a 9 mm del borde
    on_side = (np.abs(N[:, 0]) > 0.9) & (np.abs(P[:, 0]) > M.WALL[1] - 0.002)
    if on_side.any():
        dd = poly_dist(P[on_side][:, [2, 1]], np.array(M.SIDE))
        groove = np.zeros(len(P))
        groove[on_side] = sm(0.0009, 0.0002, np.abs(dd - 0.009))
        height = height - 0.00025 * groove
        col = col * (1 - 0.35 * groove)[:, None]
        cv.ao[sel] = cv.ao[sel] * (1 - 0.45 * groove)
    # desgaste: los cantos vivos y lo que se toca (el canto de delante, la izquierda del carro)
    cvx = cv.ex[sel, 0]
    n1 = U.fbm3(P * 180.0, 3, seed + 3)
    n2 = U.fbm3(P * 650.0, 2, seed + 4)
    edge_w = sm(0.18, 0.55, cvx) * (0.25 + 1.0 * n1)
    touch = np.exp(-((P[:, 2] - 0.150) / 0.012) ** 2) * sm(0.045, 0.015, P[:, 1]) * sm(0.17, 0.06, np.abs(P[:, 0]))
    touch += np.exp(-((P[:, 0] + 0.168) / 0.010) ** 2) * sm(0.150, 0.170, P[:, 1]) * sm(-0.11, -0.05, P[:, 2]) * 0.8
    touch += sm(0.112, 0.124, P[:, 1]) * sm(0.010, 0.030, P[:, 2]) * sm(0.16, 0.05, np.abs(P[:, 0])) * 0.35   # el borde de la tapa
    wear = np.clip(edge_w + touch * (0.5 + 0.8 * n1), 0, 1.4)
    chip = sm(0.62, 0.78, wear + 0.25 * (n2 - 0.5))
    thin = sm(0.35, 0.6, wear) * (1 - chip)
    col = col * (1 + 0.10 * thin)[:, None]
    rough = rough - 0.08 * thin
    col = U.mix(col, BARE * (0.85 + 0.25 * n2)[:, None], chip)
    rough = rough * (1 - chip) + (0.32 + 0.15 * n2) * chip
    metal = metal * (1 - chip) + 0.85 * chip
    height = height - 0.00006 * chip
    # arañazos finos (de los papeles y las uñas) en la tapa y la mesa del papel
    sc = scratches(P, seed + 5)
    col = U.mix(col, col * 1.22 + 0.03, sc * 0.6)
    rough = rough - 0.05 * sc
    cv.col[sel] = col
    cv.rough[sel] = np.clip(rough, 0.18, 0.95)
    cv.metal[sel] = np.clip(metal, 0, 1)
    cv.height[sel] = height
    dust(cv, sel, 0.30, seed + 6)


def poly_dist(Q, poly):
    """Distancia de puntos 2D Q al contorno de un polígono (cerrado)."""
    best = np.full(len(Q), 1e9)
    n = len(poly)
    for i in range(n):
        a, b = poly[i], poly[(i + 1) % n]
        ab = b - a
        t = np.clip(((Q - a) @ ab) / max(float(ab @ ab), 1e-12), 0, 1)
        best = np.minimum(best, np.linalg.norm(Q - (a + t[:, None] * ab), axis=1))
    return best


def scratches(P, seed, n=90, length=0.03, width=0.00018):
    """Rayitas rectas finas al azar (en 3D: valen en cualquier cara)."""
    rng = np.random.default_rng(seed)
    out = np.zeros(len(P))
    lo, hi = P.min(0), P.max(0)
    for _ in range(n):
        a = lo + rng.random(3) * (hi - lo)
        d = nz(rng.normal(size=3))
        L = length * (0.3 + rng.random())
        t = np.clip((P - a) @ d, 0, L)
        dist = np.linalg.norm(P - (a + t[:, None] * d), axis=1)
        out = np.maximum(out, sm(width, 0.0, dist) * (0.4 + 0.6 * rng.random()))
    return out


def paint_brand(cv, sel, logo, seed=21):
    """La marca en la falda de la tapa: letras cromadas sobre la pintura."""
    paint_body(cv, sel, seed)
    if not sel.any():
        return
    P, N = cv.P[sel], cv.N[sel]
    img, box = logo                          # cobertura y caja (x0, s0, x1, s1) en metros
    (za, ya), (zb, yb) = M.SLOPE
    p0 = np.array([0.0, ya, za])
    d = nz(np.array([0.0, yb - ya, zb - za]))
    nslope = nz(np.array([0.0, zb - za, ya - yb]))
    s = (P - p0) @ d
    x0, s0, x1, s1 = box
    H, W = img.shape
    cov = K.sample2d(img, (P[:, 0] - x0) / (x1 - x0) * W, (s - s0) / (s1 - s0) * H)
    cov = cov * sm(0.85, 0.95, N @ nslope)
    halo = K.sample2d(U.blur_img(img[..., None], 2, 2)[..., 0], (P[:, 0] - x0) / (x1 - x0) * W, (s - s0) / (s1 - s0) * H)
    halo = halo * sm(0.85, 0.95, N @ nslope)
    col = cv.col[sel]
    col = U.mix(col, col * 0.55, np.clip(halo - cov, 0, 1) * 0.7)    # la sombrita de las letras
    n = U.fbm3(P * 900.0, 2, seed + 1)
    chrome = CHROME * (0.86 + 0.18 * n)[:, None]
    cv.col[sel] = U.mix(col, chrome, cov)
    cv.rough[sel] = cv.rough[sel] * (1 - cov) + (0.16 + 0.1 * n) * cov
    cv.metal[sel] = cv.metal[sel] * (1 - cov) + 1.0 * cov
    cv.height[sel] = cv.height[sel] + 0.00012 * cov


# ------------------------------------------------------------------ cromo, acero, negro


def paint_chrome(cv, sel, seed=31, tarnish=1.0, worn=None):
    if not sel.any():
        return
    P = cv.P[sel]
    n = U.fbm3(P * 500.0, 3, seed)
    crev = 1.0 - np.clip(cv.ao[sel], 0, 1)
    f1, _ = U.voronoi3(P, 0.0016, seed + 1)
    pit = sm(0.00028, 0.00008, f1) * (U.fbm3(P * 60.0, 2, seed + 2) > 0.48)
    tar = np.clip(sm(0.05, 0.45, crev) * 0.8 + 0.25 * sm(0.55, 0.8, U.fbm3(P * 120.0, 3, seed + 3)), 0, 1) * tarnish
    col = CHROME * (0.90 + 0.12 * n)[:, None]
    col = U.mix(col, np.array([0.42, 0.36, 0.25]), tar * 0.55)
    col = U.mix(col, np.array([0.22, 0.18, 0.13]), pit * 0.85)
    rough = 0.09 + 0.06 * n + 0.30 * tar + 0.45 * pit
    metal = 1.0 - 0.35 * pit
    if worn is not None:                      # el niquelado gastado deja ver el latón (a calvas)
        w = worn(P) * (0.5 + 0.8 * U.fbm3(P * 300.0, 2, seed + 4))
        b = sm(0.6, 0.85, w) * 0.7
        col = U.mix(col, np.array([0.62, 0.52, 0.34]), b)
        rough = rough + 0.08 * b
    cv.col[sel] = col
    cv.rough[sel] = np.clip(rough, 0.06, 0.9)
    cv.metal[sel] = metal
    cv.height[sel] = -0.00004 * pit
    dust(cv, sel, 0.18, seed + 5)


def paint_steel(cv, sel, base=0.30, seed=41, rough0=0.42, rust=0.25):
    if not sel.any():
        return
    P = cv.P[sel]
    n = U.fbm3(P * 400.0, 3, seed)
    r = sm(0.62, 0.82, U.fbm3(P * 150.0, 3, seed + 1)) * rust
    col = np.full((len(P), 3), base) * (0.85 + 0.25 * n)[:, None]
    col = U.mix(col, np.array([0.30, 0.17, 0.09]), r)
    cv.col[sel] = col
    cv.rough[sel] = np.clip(rough0 + 0.1 * n + 0.35 * r, 0, 1)
    cv.metal[sel] = 0.85 * (1 - r)
    cv.height[sel] = 0.00003 * r
    dust(cv, sel, 0.22, seed + 2)


def paint_black(cv, sel, base=0.034, rough=0.62, seed=51, amount=0.32):
    if not sel.any():
        return
    P = cv.P[sel]
    n = U.fbm3(P * 300.0, 3, seed)
    cv.col[sel] = np.full((len(P), 3), base) * (0.85 + 0.3 * n)[:, None]
    cv.rough[sel] = rough + 0.1 * n
    cv.metal[sel] = 0.0
    cv.height[sel] = 0.0
    dust(cv, sel, amount, seed + 1)


# ------------------------------------------------------------------ goma, baquelita


def paint_rubber(cv, sel, seed=61):
    if not sel.any():
        return
    P = cv.P[sel]
    n = U.fbm3(P * 700.0, 2, seed)
    c = np.array([0.0, M.PLATEN['y'], M.PLATEN['z']])
    ang = np.arctan2(P[:, 1] - c[1], P[:, 2] - c[2])        # 0 = delante, + arriba
    hit = np.exp(-(ang / 0.25) ** 2) * sm(0.13, 0.08, np.abs(P[:, 0]))   # donde pegan los tipos
    cr = sm(0.62, 0.9, U.fbm3(np.stack([P[:, 0] * 900.0, ang * 4.0, P[:, 0] * 0.0], 1), 3, seed + 1))
    col = np.full((len(P), 3), 0.040) * (0.85 + 0.3 * n)[:, None]
    col = col * (1 + 0.25 * hit)[:, None]
    cv.col[sel] = col
    cv.rough[sel] = np.clip(0.62 - 0.22 * hit + 0.1 * n, 0.3, 0.9)
    cv.metal[sel] = 0.0
    cv.height[sel] = -0.00004 * cr
    dust(cv, sel, 0.12, seed + 2)


def paint_bakelite(cv, sel, seed=71):
    if not sel.any():
        return
    P = cv.P[sel]
    c = np.array([0.0, M.PLATEN['y'], M.PLATEN['z']])
    ang = np.arctan2(P[:, 1] - c[1], P[:, 2] - c[2])
    rad = np.hypot(P[:, 1] - c[1], P[:, 2] - c[2])
    on_rim = sm(0.0195, 0.0208, rad) * sm(0.6, 0.2, np.abs(cv.N[sel, 0]))
    knurl = 0.5 + 0.5 * np.cos(ang * 64.0)
    n = U.fbm3(P * 500.0, 2, seed)
    col = np.array([0.040, 0.029, 0.022]) * (0.85 + 0.3 * n)[:, None]
    col = col * (1 + 0.5 * on_rim * knurl)[:, None]         # las crestas, pulidas por los dedos
    cv.col[sel] = col
    cv.rough[sel] = np.clip(0.24 + 0.08 * n - 0.08 * on_rim * knurl, 0.1, 0.6)
    cv.metal[sel] = 0.0
    cv.height[sel] = 0.00022 * on_rim * knurl
    dust(cv, sel, 0.15, seed + 1)


# ------------------------------------------------------------------ las teclas


def paint_caps(cv, sel, legends, seed=81):
    """Cristal negro y la letra crema (algo gastada en las que más se usan)."""
    if not sel.any():
        return
    P = cv.P[sel]
    kid = np.rint(cv.ex[sel, 0]).astype(np.int64)
    lx, ly = cv.ex[sel, 1], cv.ex[sel, 2]
    cov = np.zeros(len(P))
    for k, (img, r) in legends.items():
        m = kid == k
        if not m.any():
            continue
        Hh, Ww = img.shape
        cov[m] = K.sample2d(img, (lx[m] + r) / (2 * r) * Ww, (r - ly[m]) / (2 * r) * Hh)
    n = U.fbm3(P * 1500.0, 2, seed)
    used = np.isin(kid, [legends_ids.get(c, -1) for c in 'AEOSNRLI']).astype(np.float64)
    cov = cov * (1 - used * 0.25 * sm(0.4, 0.8, n))
    dist = np.hypot(lx, ly)
    col = np.full((len(P), 3), 0.012)
    col = col + (0.02 * sm(0.004, 0.0062, dist))[:, None]   # el borde del cristal, algo más claro
    col = U.mix(col, CREAM * (0.92 + 0.1 * n)[:, None], cov)
    cv.col[sel] = col
    cv.rough[sel] = np.clip(0.05 + 0.05 * cov + 0.06 * sm(0.5, 0.9, n), 0.04, 0.3)
    cv.metal[sel] = 0.0
    cv.height[sel] = 0.0
    cv.ao[sel] = np.maximum(cv.ao[sel], 0.85)


legends_ids = {}


def paint_spool(cv, sel, seed=91):
    if not sel.any():
        return
    P = cv.P[sel]
    out = np.zeros(len(P))
    for s in (-1, 1):
        dx, dz = P[:, 0] - s * M.SPOOL['x'], P[:, 2] - M.SPOOL['z']
        r = np.hypot(dx, dz)
        a = np.arctan2(dz, dx)
        near = r < 0.03
        hole = (np.cos(a * 4.0) > 0.55) & (r > 0.009) & (r < 0.018) & (cv.N[sel, 1] > 0.8)
        out = np.where(near & hole, 1.0, out)
    paint_black(cv, sel, 0.05, 0.42, seed, 0.2)
    cv.col[sel] = U.mix(cv.col[sel], np.full(3, 0.008), out)
    cv.rough[sel] = np.where(out > 0.5, 0.9, cv.rough[sel])
    cvx = cv.ex[sel, 0]
    chip = sm(0.35, 0.6, cvx) * (U.fbm3(P * 400.0, 2, seed + 1) > 0.5)
    cv.col[sel] = U.mix(cv.col[sel], BARE, chip * 0.8)
    cv.metal[sel] = np.maximum(cv.metal[sel], chip * 0.8)


def paint_ribbon(cv, sel, seed=101, roll=False):
    """Cinta bicolor: negra arriba, roja abajo (en la bobina y en los tramos)."""
    if not sel.any():
        return
    P = cv.P[sel]
    if roll:
        mid = 0.1242
    else:
        t = np.clip((M.SPOOL['x'] - np.abs(P[:, 0])) / (M.SPOOL['x'] - 0.009), 0, 1)
        mid = 0.1242 + (0.1355 - 0.1242) * t
    red = sm(0.0003, -0.0003, P[:, 1] - mid)
    n = U.fbm3(P * 600.0, 2, seed)
    if roll:      # vueltas de la cinta: rayitas horizontales
        st = 0.5 + 0.5 * np.sin(P[:, 1] * 7000.0 + 6.0 * n)
    else:
        st = 0.5 + 0.5 * np.sin(P[:, 1] * 9000.0)
    black = np.full((len(P), 3), 0.030) * (0.8 + 0.4 * st)[:, None]
    redc = np.array([0.36, 0.045, 0.040]) * (0.75 + 0.35 * st)[:, None] * (0.8 + 0.3 * n)[:, None]
    cv.col[sel] = U.mix(black, redc, red)
    cv.rough[sel] = 0.78 + 0.1 * n
    cv.metal[sel] = 0.0
    cv.height[sel] = 0.00002 * st
    dust(cv, sel, 0.12, seed + 1)


def paint_scale(cv, sel, meta, seed=111):
    """La regla: cromo con las rayas grabadas (cada 2,54 mm; larga cada 5)."""
    paint_chrome(cv, sel, seed, tarnish=0.8)
    if not sel.any():
        return
    P = cv.P[sel]
    c, upd = meta['scale_c'], meta['scale_up']
    across = (P - c) @ upd
    x = P[:, 0]
    k = x / 0.00254
    fr = np.abs(k - np.rint(k))
    long = (np.abs(np.rint(k)) % 5 == 0)
    line = sm(0.16, 0.08, fr) * (across < 0.0016) * (across > np.where(long, -0.0026, -0.0006)) * (np.abs(x) < 0.12)
    face = sm(0.8, 0.95, cv.N[sel] @ meta['scale_n'])
    line = line * face
    cv.col[sel] = U.mix(cv.col[sel], np.array([0.05, 0.045, 0.04]), line)
    cv.rough[sel] = cv.rough[sel] + 0.4 * line
    cv.height[sel] = cv.height[sel] - 0.00004 * line


# ------------------------------------------------------------------ todo


def paint(cv, meta, legends, logo):
    T = cv.tag
    global legends_ids
    legends_ids = {k['leg']: k['id'] for k in meta['keys']}
    paint_body(cv, (T == M.T_PAINT) | (T == M.T_TABLE), 11)
    paint_brand(cv, T == M.T_BRAND, logo, 21)
    paint_black(cv, T == M.T_BLACK)
    paint_black(cv, T == M.T_BASE, 0.10, 0.55, 52, 0.15)
    paint_black(cv, T == M.T_FEET, 0.03, 0.9, 53, 0.25)
    lever_worn = lambda P: sm(-0.215, -0.235, P[:, 0])          # la pala de la palanca
    space_worn = lambda P: np.exp(-(P[:, 0] / 0.03) ** 2) * (P[:, 1] > 0.051)
    paint_chrome(cv, T == M.T_CHROME, 31, 1.0, space_worn)
    paint_chrome(cv, T == M.T_LEVER, 32, 0.9, lever_worn)
    paint_chrome(cv, T == M.T_HUB, 33, 1.2)
    paint_chrome(cv, T == M.T_RIM, 34, 0.8)
    paint_scale(cv, T == M.T_SCALE, meta)
    paint_rubber(cv, T == M.T_RUBBER)
    paint_black(cv, T == M.T_ROLLER, 0.05, 0.6, 62, 0.1)
    paint_bakelite(cv, T == M.T_BAKELITE)
    paint_caps(cv, T == M.T_CAP, legends)
    paint_steel(cv, (T == M.T_STEM) | (T == M.T_SEGMENT), 0.26, 41, 0.42, 0.3)
    paint_steel(cv, T == M.T_BAR, 0.50, 42, 0.30, 0.12)
    paint_steel(cv, T == M.T_SLUG, 0.62, 43, 0.24, 0.04)
    for t in (M.T_BAR, M.T_SLUG):           # (en la cesta la AO las hundía del todo)
        s_ = T == t
        cv.ao[s_] = 0.35 + 0.65 * cv.ao[s_]
    paint_spool(cv, T == M.T_SPOOL)
    paint_ribbon(cv, T == M.T_ROLL, 101, True)
    paint_ribbon(cv, T == M.T_RIBBON, 102, False)
