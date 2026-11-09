# Pintura de los trofeos sobre el atlas (numpy). Cada texel sabe su posición 3D (ejes glTF del
# trofeo), normal, tangente, etiqueta y extras, así que se pinta "en el espacio": el pelo son
# mechones por LIC 3D a lo largo de una dirección de pelo, la madera tiene veta vertical, etc.
# Colores en sRGB 0..1; alturas en metros (de ahí salen las normales finas).
# Objetivo: que se lea a la luz de una vela: pelo mate y polvoriento, ojos de cristal muy
# brillantes, peanas con barniz satinado, puntas de cuerna pulidas.
import math

import numpy as np

import tr_util as U

sm = U.smoothstep
nz = U.normalize

# etiquetas (ver tr_plaque, tr_antler y los módulos de cada pieza)
T_FRONT, T_BEVEL, T_SIDE, T_STAND, T_BRASS, T_SCREW = 1, 2, 3, 4, 60, 61
T_DEER, T_BOAR, T_SKULL, T_BIRD = 10, 11, 50, 70
T_ANTLER, T_BURR, T_EYE, T_TUSK, T_LEG = 20, 21, 30, 40, 72

DUST = np.array([0.50, 0.47, 0.43])


def tangent_dir(N, d):
    """Proyecta direcciones d sobre el plano tangente (pelo pegado a la piel)."""
    d = d - N * np.sum(d * N, 1, keepdims=True)
    return nz(d)


def desat(col, k):
    g = (col @ np.array([0.30, 0.59, 0.11]))[:, None]
    return col * (1 - k) + g * k


def dust(cv, sel, amount=0.22, seed=0):
    """Polvo en lo que mira hacia arriba (y en relieves): aclara y desatura."""
    N = cv.N[sel]
    up = np.clip(N[:, 1], 0, 1) ** 1.4
    n = U.fbm3(cv.P[sel] * 60.0, 3, seed)
    a = amount * up * (0.55 + 0.9 * n)
    cv.col[sel] = U.mix(cv.col[sel], DUST, np.clip(a, 0, 0.6))
    cv.rough[sel] = np.minimum(1.0, cv.rough[sel] + 0.25 * a)


# ------------------------------------------------------------------ madera de nogal barnizada


def walnut(cv, sel, seed=1, axis=(0, 1, 0), dark=1.0):
    if not sel.any():
        return
    P = cv.P[sel]
    ax = nz(np.asarray(axis, np.float64))
    # coordenadas: a lo largo de la veta y dos transversales
    t1 = nz(np.cross(ax, [0.0, 0.0, 1.0] if abs(ax[2]) < 0.9 else [1.0, 0.0, 0.0]))
    t2 = np.cross(ax, t1)
    a, b, c = P @ ax, P @ t1, P @ t2
    Q = np.stack([a * 2.0, b * 30.0, c * 30.0], 1)
    warp = U.fbm3(np.stack([a * 6.0, b * 6.0, c * 6.0], 1), 3, seed) - 0.5
    rings = 0.5 + 0.5 * np.sin((b * 160.0 + warp * 9.0 + U.fbm3(Q, 2, seed + 1) * 3.0))
    figure = U.fbm3(np.stack([a * 9.0, b * 70.0, c * 70.0], 1), 3, seed + 2)
    fine = U.fbm3(np.stack([a * 40.0, b * 900.0, c * 900.0], 1), 2, seed + 3)
    pores = sm(0.70, 0.85, U.vnoise3(np.stack([a * 120.0, b * 1400.0, c * 1400.0], 1), seed + 4))
    dk = np.array([0.075, 0.042, 0.024]) * dark
    lt = np.array([0.185, 0.108, 0.060]) * dark
    t = np.clip(0.25 + 0.45 * rings * figure + 0.35 * figure, 0, 1)
    col = U.mix(np.broadcast_to(dk, (len(P), 3)), lt, t)
    col = col * (0.88 + 0.24 * fine)[:, None] * (1 - 0.28 * pores)[:, None]
    tag = cv.tag[sel]
    # el bisel y los cantos: el barniz se ha gastado en los filos (más claro y mate)
    s_in = cv.ex[sel, 0]
    crest = (tag == T_BEVEL) * np.exp(-((s_in - 0.0035) / 0.003) ** 2) * (0.5 + U.fbm3(P * 90.0, 2, seed + 5))
    col = U.mix(col, col * 1.7 + 0.02, np.clip(crest * 0.45, 0, 1))
    cv.col[sel] = col
    cv.rough[sel] = np.clip(0.30 + 0.10 * fine + 0.12 * pores + 0.25 * crest, 0.2, 0.8)
    cv.metal[sel] = 0.0
    cv.height[sel] = -0.00012 * pores + 0.00005 * (fine - 0.5)
    dust(cv, sel, 0.30, seed + 6)


# ------------------------------------------------------------------ cuernas


def antler(cv, sel, seed=3, base_col=(0.20, 0.14, 0.09), tip_len=0.055, pearl_len=0.22, pearl_amp=1.0):
    if not sel.any():
        return
    P = cv.P[sel]
    s, dt, th = cv.ex[sel, 0], cv.ex[sel, 1], cv.ex[sel, 2]
    burr = cv.tag[sel] == T_BURR
    n1 = U.fbm3(np.stack([s * 25.0, np.cos(2 * np.pi * th) * 0.8, np.sin(2 * np.pi * th) * 0.8], 1), 3, seed)
    g = 0.5 + 0.5 * np.cos(2 * np.pi * th * 7.0 + 7.0 * (n1 - 0.5) + s * 9.0)
    groove = sm(0.55, 0.95, g)
    pearls = sm(0.62, 0.86, U.vnoise3(P / 0.0028, seed + 1)) * sm(pearl_len, pearl_len * 0.3, s)
    pearls = np.where(burr, sm(0.45, 0.80, U.vnoise3(P / 0.0024, seed + 2)), pearls * pearl_amp)
    tip = sm(tip_len, tip_len * 0.18, dt) * ~burr
    base = np.asarray(base_col, np.float64)
    mid = base * 1.65
    n2 = U.fbm3(P * 70.0, 3, seed + 3)
    col = U.mix(np.broadcast_to(base, (len(P), 3)), mid, np.clip(0.35 + 0.6 * (1 - groove) * n2, 0, 1))
    col = U.mix(col, base * 0.45, groove * 0.55)
    col = U.mix(col, base * 2.0 + 0.03, pearls * np.where(burr, 0.30, 0.50))   # perlas gastadas, más claras
    col = np.where(burr[:, None], col * 0.72, col)
    col = U.mix(col, np.array([0.80, 0.74, 0.61]), tip)                # puntas de marfil
    cv.col[sel] = col
    cv.rough[sel] = np.clip(0.58 - 0.18 * pearls - 0.30 * tip + 0.08 * groove, 0.25, 0.9)
    cv.metal[sel] = 0.0
    cv.height[sel] = -0.0007 * groove * (1 - tip) + 0.0011 * pearls
    dust(cv, sel, 0.18, seed + 4)


# ------------------------------------------------------------------ ojos de cristal


def glass_eye(cv, sel, eyes, iris=(0.13, 0.065, 0.025), pupil=(0.55, 0.22), ring=True):
    """eyes: {lado: (centro, u, v, n, (a, b))}. Iris oscuro, pupila (semiejes relativos)."""
    if not sel.any():
        return
    P = cv.P[sel]
    col = np.zeros((len(P), 3))
    best = np.full(len(P), 1e9)
    for s, (c, u, v, n, ab) in eyes.items():
        d = P - c
        du, dv = d @ u / ab[0], d @ v / ab[1]
        r = np.sqrt(du ** 2 + dv ** 2)
        dist = np.linalg.norm(d, axis=1)
        take = dist < best
        best = np.where(take, dist, best)
        pu = np.sqrt((du / pupil[0]) ** 2 + (dv / pupil[1]) ** 2)
        ang = np.arctan2(dv, du)
        fib = 0.75 + 0.25 * np.cos(ang * 23.0 + 3.0 * r)
        ic = np.asarray(iris) * fib[:, None] * (0.6 + 0.6 * sm(0.95, 0.4, r))[:, None]
        cc = U.mix(ic, [0.008, 0.006, 0.005], sm(1.05, 0.85, pu))
        if ring:
            cc = U.mix(cc, [0.02, 0.015, 0.012], sm(0.80, 1.0, r))
        col = np.where(take[:, None], cc, col)
    cv.col[sel] = col
    cv.rough[sel] = 0.035
    cv.metal[sel] = 0.0
    cv.height[sel] = 0.0
    cv.ao[sel] = 1.0


# ------------------------------------------------------------------ pelo


def fur(cv, sel, D, L, cell, seed, steps=8):
    """Mechones 0..1 (LIC 3D) y grumos más anchos a lo largo de las direcciones D (n,3)."""
    P = cv.P[sel]
    st = U.norm01(U.lic3(P, D, L, cell, seed, steps))
    cl = U.norm01(U.lic3(P, D, L * 1.6, cell * 3.2, seed + 1, max(4, steps // 2)))
    return st, cl


def fur_paint(cv, sel, base, st, cl, tip_col=None, tip_amt=0.0, dark=0.45, height=0.0008, rough=0.86):
    """Color de pelo: base por texel (n,3) modulado por mechones y grumos."""
    col = base * (0.78 + 0.36 * st)[:, None]
    col = col * (1 - dark * (1 - cl) ** 2)[:, None]
    if tip_col is not None:
        col = U.mix(col, tip_col, sm(0.72, 0.95, st) * tip_amt)
    cv.col[sel] = col
    cv.rough[sel] = np.clip(rough + 0.08 * (1 - st), 0, 1)
    cv.metal[sel] = 0.0
    cv.height[sel] = height * (0.65 * st + 0.35 * cl - 0.5)


def field_normals_ao(cv, sel, G, ao_d=(0.002, 0.004, 0.008, 0.014, 0.022), strength=1.0):
    """Normal "horneada" desde el campo SDF y oclusión fina del campo."""
    P = cv.P[sel]
    n = G.normals(P)
    cv.set_world_normal(sel, n, strength)
    ao = G.ao(P, n, dists=ao_d, fall=0.75)
    cv.ao[sel] *= np.clip(ao, 0.25, 1.0) ** 1.2
    return n


def inside_facing(G, P, N, dmax=0.035, n=9):
    """True si al salir por la normal se vuelve a entrar en el campo (boca, ollares...)."""
    hit = np.zeros(len(P), bool)
    for t in np.linspace(0.004, dmax, n):
        hit |= G.sample(P + N * t) < -0.0005
    return hit


# ------------------------------------------------------------------ latón y hueso


def brass(cv, sel, seed=7):
    if not sel.any():
        return
    P = cv.P[sel]
    n = U.fbm3(P * 400.0, 3, seed)
    tar = sm(0.45, 0.85, U.fbm3(P * 160.0, 3, seed + 1))
    col = U.mix(np.broadcast_to([0.78, 0.60, 0.30], (len(P), 3)), [0.34, 0.27, 0.13], tar * 0.75)
    scr = cv.tag[sel] == T_SCREW
    col = np.where(scr[:, None], col * 0.7, col)
    # dos líneas grabadas "de texto" (rayitas) en la placa
    lx, ly = P[:, 0], P[:, 1]
    eng = np.zeros(len(P))
    for row, y0 in enumerate((0.0038, -0.0038)):
        band = np.abs(ly - (cv.brass_c[1] + y0)) < 0.0016
        k = np.floor((lx - cv.brass_c[0]) / 0.0028)
        dash = U._hash(k.astype(np.int64), np.full(len(k), row, np.int64), np.zeros(len(k), np.int64), seed) > 0.25
        inx = np.abs(lx - cv.brass_c[0]) < (0.020 if row == 0 else 0.014)
        eng = np.maximum(eng, band * dash * inx * (np.abs(((lx - cv.brass_c[0]) / 0.0028) % 1 - 0.5) < 0.38))
    eng = eng * (cv.tag[sel] == T_BRASS) * (cv.N[sel, 2] > 0.9)
    col = U.mix(col, [0.12, 0.09, 0.05], eng * 0.85)
    cv.col[sel] = col
    cv.metal[sel] = np.where(eng > 0.5, 0.6, 1.0)
    cv.rough[sel] = np.clip(0.30 + 0.20 * tar + 0.1 * n + 0.3 * eng, 0.2, 0.9)
    cv.height[sel] = -0.00025 * eng


def bone(cv, sel, seed=8):
    if not sel.any():
        return
    P = cv.P[sel]
    n = U.fbm3(P * 140.0, 4, seed)
    por = sm(0.68, 0.88, U.vnoise3(P / 0.0007, seed + 1))
    st = sm(0.55, 0.85, U.fbm3(P * 45.0, 3, seed + 2))
    col = U.mix(np.broadcast_to([0.80, 0.76, 0.66], (len(P), 3)), [0.60, 0.50, 0.33], st * 0.45)
    col = col * (0.92 + 0.12 * n)[:, None] * (1 - 0.18 * por)[:, None]
    # suturas sinuosas en la frente
    x, y = P[:, 0] - cv.skull_c[0], P[:, 1] - cv.skull_c[1]
    sut = np.abs(x - 0.0025 * np.sin(y * 900.0) - 0.0012 * np.sin(y * 2300.0))
    sut2 = np.abs((y - 0.030) - 0.0025 * np.sin(x * 800.0) - 0.0012 * np.sin(x * 2100.0))
    line = np.maximum(sm(0.0009, 0.0002, sut) * (y > -0.045), sm(0.0009, 0.0002, sut2) * (np.abs(x) < 0.03))
    col = U.mix(col, [0.30, 0.24, 0.16], line * 0.8)
    cv.col[sel] = col
    cv.rough[sel] = np.clip(0.62 + 0.15 * por, 0, 1)
    cv.metal[sel] = 0.0
    cv.height[sel] = -0.00025 * line - 0.00008 * por
    dust(cv, sel, 0.12, seed + 3)
