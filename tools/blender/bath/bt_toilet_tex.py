# Texturas del inodoro: loza (taza), madera barnizada (asiento, tapa, tirador) y hierro pintado
# en crema con óxido (cisterna, ménsulas, tubos, bisagras, palanca).
import math

import numpy as np

import bt_paint as BP
import bt_util as U
from bt_toilet import (CIST, LID_C, RIM_Y, TI_BODY, TI_BRACKET, TI_CLIP, TI_HINGE, TI_LEAD, TI_LEVER, TI_LID,
                       TI_NUT, TI_PIPE, TI_PIVOT, TI_RUBBER, TP_HORN, TP_IN, TP_OUT, TP_RIM, TP_UNDERRIM, TP_WATER,
                       TW_HANDLE, TW_LID, TW_LUG, TW_SEAT, WATER_Y, ZB)


def _glaze(cv, seed, outside):
    P = cv.P
    n = cv.n()
    col = np.tile(np.array([0.900, 0.875, 0.800]), (n, 1))
    col[outside] = (0.865, 0.838, 0.752)
    col *= (1 + 0.05 * (U.fbm3(P * 7.0, 3, seed) - 0.5) + 0.02 * (U.fbm3(P * 55.0, 2, seed + 1) - 0.5))[:, None]
    col = BP.over(col, (0.84, 0.78, 0.62), 0.24 * U.smoothstep(0.52, 0.78, U.fbm3(P * 4.0, 3, seed + 2)))
    speck = U.smoothstep(0.90, 0.96, U.vnoise3(P * 650.0, seed + 3)) * U.smoothstep(0.5, 0.7, U.vnoise3(P * 40.0, seed + 33))
    return BP.mul(col, (0.45, 0.38, 0.30), 0.6 * speck)


def paint_porcelain(cv, info, ao, seed=21):
    P, tag = cv.P, cv.tag
    n = cv.n()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    water = tag == TP_WATER
    inside = tag == TP_IN
    under = tag == TP_UNDERRIM
    rim = tag == TP_RIM
    outside = (tag == TP_OUT) | (tag == TP_HORN)
    col = _glaze(cv, seed, outside)
    rough = np.where(inside | under, 0.15, np.where(rim, 0.24, 0.36)) + 0.03 * (U.fbm3(P * 30.0, 2, seed + 4) - 0.5)
    height = 0.00009 * (U.fbm3(P * 45.0, 3, seed + 5) - 0.5)
    nz = U.fbm3(P * 90.0, 3, seed + 6)
    # cuarteado por zonas
    cz1 = BP.crazing(cv, 0.0068, 0.00018, seed + 10, sel=~water)
    patch = 0.12 + 0.88 * U.smoothstep(0.46, 0.70, U.fbm3(P * 11.0, 3, seed + 11))
    cz2 = BP.crazing(cv, 0.0028, 0.00012, seed + 12, sel=~water) * U.smoothstep(0.55, 0.75, U.fbm3(P * 20.0, 2, seed + 13))
    dirt = np.where(rim, 0.35, np.where(outside, 0.25, 0.15))
    cdark = (0.22 + 0.40 * dirt) * cz1 * patch + 0.14 * cz2
    col = BP.mul(col, (0.40, 0.34, 0.27), cdark * ~water)
    height -= 0.00003 * (cz1 * patch + 0.6 * cz2)
    rough += 0.12 * cdark
    # churretes de cal y óxido bajando desde los orificios del canto hasta el agua
    ang = np.arctan2(z - ZB, x)
    sn = U.fbm3(np.stack([np.cos(ang) * 14.0, y * 2.2, np.sin(ang) * 14.0], 1), 3, seed + 20)
    st = U.smoothstep(0.52, 0.80, sn)
    hfac = U.smoothstep(WATER_Y, 0.37, y)
    back = 0.6 + 0.6 * U.smoothstep(0.30, 0.22, z)
    a_st = inside * st * (0.35 + 0.45 * hfac) * back
    col = BP.mul(col, (0.70, 0.50, 0.28), 0.7 * np.clip(a_st, 0, 1))
    col = BP.mul(col, (0.58, 0.38, 0.18), 0.45 * inside * U.smoothstep(0.70, 0.88, sn) * hfac)
    rough += 0.15 * a_st
    # cerco de la línea de agua y sarro bajo el canto
    ring = np.exp(-((y - (WATER_Y + 0.007)) / 0.0065) ** 2) * inside * (0.7 + 0.6 * (nz - 0.5))
    col = BP.mul(col, (0.55, 0.36, 0.18), 0.75 * np.clip(ring, 0, 1))
    lime = inside * np.exp(-((y - (WATER_Y + 0.016)) / 0.006) ** 2) * U.smoothstep(0.45, 0.62, U.fbm3(P * 300.0, 2, seed + 21))
    col = BP.over(col, (0.80, 0.77, 0.68), 0.6 * lime)
    rough = rough * (1 - lime) + 0.75 * lime
    height += 0.00015 * lime
    col = BP.mul(col, (0.34, 0.27, 0.19), 0.75 * under)
    rough = np.where(under, 0.45, rough)
    # agua: oscura y brillante, más negra hacia el sifón
    r_w = np.hypot(x, z - 0.335)
    wc = np.array([0.11, 0.090, 0.060]) * (0.35 + 0.65 * U.smoothstep(0.0, 0.07, r_w))[:, None]
    col = np.where(water[:, None], wc, col)
    rough = np.where(water, 0.04, rough)
    height = np.where(water, 0.0, height)
    # canto: polvo hacia la bisagra, alguna mancha amarillenta delante
    dust = rim * (0.12 + 0.5 * U.smoothstep(0.24, 0.16, z) * U.smoothstep(0.35, 0.75, U.fbm3(P * 25.0, 3, seed + 22)))
    col = BP.mul(col, (0.62, 0.56, 0.46), np.clip(dust, 0, 0.9))
    yel = rim * U.smoothstep(0.45, 0.55, z) * U.smoothstep(0.55, 0.8, U.fbm3(P * 30.0, 2, seed + 23))
    col = BP.mul(col, (0.85, 0.74, 0.50), 0.35 * yel)
    rough += 0.3 * dust
    # exterior: chorretones, polvo y mugre del suelo
    streaks = U.fbm3(np.stack([x * 150, y * 6, z * 150], 1), 3, seed + 24)
    odirt = outside * (0.10 * U.fbm3(P * 15.0, 2, seed + 25) + 0.17 * U.smoothstep(0.58, 0.88, streaks))
    odirt += outside * 0.65 * (1 - U.smoothstep(0.010, 0.10, y)) * (0.7 + 0.6 * (nz - 0.5))
    col = BP.mul(col, (0.60, 0.53, 0.43), np.clip(odirt, 0, 0.9))
    rough += 0.25 * np.clip(odirt, 0, 1)
    # desconchones en el canto
    for i, (c, rad) in enumerate((((-0.115, RIM_Y - 0.004, 0.52), 0.0055), ((0.168, RIM_Y - 0.006, 0.34), 0.0045))):
        d = BP.blob(cv, c, rad, seed + 40 + i)
        ins = np.nonzero(d < 1.0)[0]
        if len(ins):
            edge = U.smoothstep(0.70, 0.97, d[ins])
            cc = np.tile(np.array([0.40, 0.35, 0.29]), (len(ins), 1))
            cc = BP.mul(cc, (0.62, 0.55, 0.45), 0.7 * U.fbm3(P[ins] * 1200.0, 2, seed + 50 + i))
            col[ins] = BP.over(cc, (0.80, 0.77, 0.70), 0.8 * edge)
            height[ins] -= 0.0006 * (0.35 + np.clip(1 - d[ins], 0, 1))
            rough[ins] = 0.85
    aoF = np.clip(ao, 0, 1)
    col *= (1 - 0.60 * (1 - aoF))[:, None]
    col = BP.mul(col, (0.86, 0.78, 0.66), 0.45 * (1 - aoF))
    cv.col, cv.rough, cv.metal, cv.height = col, np.clip(rough, 0.03, 0.95), np.zeros(n), height


def paint_wood(cv, ao, seed=31):
    """Madera de caoba barnizada, oscura y gastada (asiento, tapa, orejetas y tirador)."""
    P, N, tag = cv.P, cv.N, cv.tag
    n = cv.n()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    handle = tag == TW_HANDLE
    lid = tag == TW_LID
    seat = tag == TW_SEAT
    # veta: a lo largo de z en asiento y tapa; vertical en el tirador
    warp = U.fbm3(P * np.array([30.0, 30.0, 4.0]), 3, seed)
    g = np.where(handle, (x + z) * 300.0 + 3.0 * U.fbm3(P * np.array([30.0, 3.0, 30.0]), 3, seed + 1), x * 230.0 + 3.5 * warp)
    rings = 0.5 + 0.5 * np.sin(2 * np.pi * g)
    late = U.smoothstep(0.65, 0.95, rings)
    fib = U.fbm3(np.where(handle[:, None], P * np.array([900.0, 60.0, 900.0]), P * np.array([1500.0, 1500.0, 70.0])), 2, seed + 2)
    figure = U.smoothstep(0.3, 0.8, 0.5 + 0.5 * np.sin(2 * np.pi * (x * 55.0 + 1.5 * warp)))
    col = np.tile(np.array([0.205, 0.100, 0.052]), (n, 1))
    col = BP.mul(col, (0.62, 0.55, 0.52), 0.50 * late)
    col = BP.mul(col, (0.80, 0.74, 0.70), 0.35 * figure * (~handle))
    col *= (0.88 + 0.24 * fib)[:, None]
    col *= (0.92 + 0.16 * U.fbm3(P * 9.0, 2, seed + 3))[:, None]
    rough = 0.30 + 0.06 * fib
    # desgaste del barniz: cantos, frente de la tapa y del asiento, panza del tirador
    edge = U.smoothstep(0.85, 0.45, np.abs(N[:, 1])) * (~handle)
    front = U.smoothstep(0.46, 0.54, z) * (lid | seat)
    hand = handle * U.smoothstep(1.272, 1.258, y)
    wear = U.smoothstep(0.66, 0.80, U.fbm3(P * 60.0, 3, seed + 4) + 0.22 * edge + 0.16 * front + 0.30 * hand)
    col = BP.over(col, (0.36, 0.22, 0.12), 0.65 * wear)
    col = BP.mul(col, (0.75, 0.68, 0.60), 0.4 * wear * U.fbm3(P * 400.0, 2, seed + 5))
    rough = rough * (1 - wear) + 0.62 * wear
    height = -0.00004 * late - 0.00006 * fib
    # barniz cuarteado en la tapa y el asiento
    cr = BP.crazing(cv, 0.0035, 0.00012, seed + 6, sel=(lid | seat) & (np.abs(N[:, 1]) > 0.6))
    col = BP.mul(col, (0.45, 0.35, 0.28), 0.35 * cr * (1 - wear))
    height -= 0.00002 * cr
    # arañazos en la tapa
    rng = np.random.default_rng(seed)
    top = lid & (N[:, 1] > 0.9)
    sc = np.zeros(n)
    idx = np.nonzero(top)[0]
    if len(idx):
        Q = P[idx]
        acc = np.zeros(len(idx))
        for _ in range(26):
            c = np.array([rng.uniform(-0.12, 0.12), 0.4385, rng.uniform(0.20, 0.53)])
            a = rng.uniform(0, np.pi)
            L = rng.uniform(0.015, 0.07)
            d = np.array([math.cos(a), 0.0, math.sin(a)]) * L / 2
            dd, _ = U.seg_dist3(Q, np.array([c - d, c + d]), maxd=0.003)
            acc = np.maximum(acc, BP.line_cover(dd, 0.00025, cv.texel[idx]) * rng.uniform(0.4, 1.0))
        sc[idx] = acc
    col = BP.over(col, (0.52, 0.36, 0.22), 0.6 * sc)
    rough += 0.25 * sc
    height -= 0.00004 * sc
    # polvo sobre la tapa
    dust = top * (0.18 + 0.35 * U.smoothstep(0.4, 0.8, U.fbm3(P * 20.0, 3, seed + 7)))
    col = BP.over(col, (0.46, 0.43, 0.39), np.clip(dust, 0, 1) * 0.55)
    rough += 0.35 * dust
    aoF = np.where(handle, 1.0, np.clip(ao, 0, 1))
    col *= (1 - 0.5 * (1 - aoF))[:, None]
    cv.col, cv.rough, cv.metal, cv.height = col, np.clip(rough, 0.1, 0.95), np.zeros(n), height


def _rrect_dist(px, py, cx, cy, hx, hy, r):
    qx = np.abs(px - cx) - (hx - r)
    qy = np.abs(py - cy) - (hy - r)
    return np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) - r


def paint_iron(cv, ao, seed=41):
    """Fundición pintada en crema con ampollas de óxido, desconchones, churretes y polvo;
    goma vieja, plomo, cromo de las bisagras y palanca pintada de negro."""
    P, N, tag = cv.P, cv.N, cv.tag
    n = cv.n()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    painted = np.isin(tag, [TI_BODY, TI_LID, TI_BRACKET, TI_PIPE, TI_NUT, TI_CLIP])
    black = np.isin(tag, [TI_LEVER, TI_PIVOT])
    nz = U.fbm3(P * 55.0, 3, seed)
    fine = U.fbm3(P * 400.0, 2, seed + 1)
    col = np.tile(np.array([0.80, 0.74, 0.58]), (n, 1))
    col *= (1 + 0.05 * (U.fbm3(P * 9.0, 3, seed + 2) - 0.5))[:, None]
    col = BP.mul(col, (0.85, 0.78, 0.60), 0.35 * U.fbm3(P * 4.0, 2, seed + 3))
    col[black] = (0.075, 0.068, 0.062)
    rough = np.where(black, 0.45, 0.50) + 0.06 * (fine - 0.5)
    metal = np.zeros(n)
    height = np.zeros(n)
    # relieve del frente de la cisterna: marco, cartela ovalada y "letras", rosetas
    front = (tag == TI_BODY) & (N[:, 2] > 0.9) & (y > CIST['y0'] + 0.03)
    if front.any():
        fx, fy = x[front], y[front]
        cy = 0.5 * (CIST['y0'] + 0.031 + CIST['y1'])
        dfr = np.abs(_rrect_dist(fx, fy, 0.0, cy, CIST['hx'] - 0.022, 0.5 * (CIST['y1'] - CIST['y0'] - 0.031) - 0.020, 0.012))
        h = 0.0016 * (1 - U.smoothstep(0.0025, 0.0045, dfr))
        e = np.hypot(fx / 0.075, (fy - cy) / 0.040)
        h += 0.0019 * (1 - U.smoothstep(0.04, 0.09, np.abs(e - 1)))
        txt = np.zeros(len(fx))
        rng = np.random.default_rng(seed)
        for row_y in (cy + 0.011, cy, cy - 0.011):
            xs = -0.050
            while xs < 0.050:
                L = rng.uniform(0.004, 0.011)
                txt = np.maximum(txt, ((np.abs(fy - row_y) < 0.0028) & (fx > xs) & (fx < xs + L)).astype(float))
                xs += L + rng.uniform(0.002, 0.004)
        h += 0.0009 * txt * (e < 0.85)
        for sx in (-1, 1):
            for sy in (-1, 1):
                rr = np.hypot(fx - sx * (CIST['hx'] - 0.040), fy - (cy + sy * 0.060))
                h += 0.0014 * (1 - U.smoothstep(0.004, 0.008, rr))
        height[front] += h
        # la mugre se queda al pie del relieve
        col[front] = BP.mul(col[front], (0.60, 0.53, 0.42), 0.6 * U.smoothstep(0.0003, 0.0012, h) * (1 - U.smoothstep(0.0012, 0.0019, h)))
    # ampollas de óxido
    bias = 0.12 * U.smoothstep(CIST['y0'] + 0.05, CIST['y0'], y) * (tag == TI_BODY)
    bias += 0.10 * U.smoothstep(0.004, 0.0, np.abs(y - LID_C['y0'])) * np.isin(tag, [TI_BODY, TI_LID])
    bias += 0.10 * np.isin(tag, [TI_BRACKET, TI_CLIP, TI_NUT]) + 0.06 * (tag == TI_PIPE) * U.smoothstep(0.55, 0.35, y)
    bloom = 0.65 * U.fbm3(P * 30.0, 3, seed + 9) + 0.35 * nz
    r_core = U.smoothstep(0.72, 0.77, bloom + bias) * (painted | black)
    r_halo = U.smoothstep(0.66, 0.73, bloom + bias) * (painted | black) * (1 - r_core)
    col = BP.mul(col, (0.75, 0.55, 0.32), 0.85 * r_halo)
    col = BP.over(col, (0.42, 0.20, 0.07), 0.95 * r_core)
    col = BP.mul(col, (0.60, 0.40, 0.25), 0.5 * r_core * fine)
    rough = rough * (1 - r_core) + 0.85 * r_core
    height += 0.0004 * r_halo * fine - 0.0002 * r_core
    # churretes de óxido bajando por las caras verticales
    vert = np.abs(N[:, 1]) < 0.55
    st = U.smoothstep(0.66, 0.90, U.fbm3(np.stack([x * 120, y * 5, z * 120], 1), 3, seed + 4)) * vert * painted
    st *= 0.3 + 0.9 * U.smoothstep(0.58, 0.78, bloom + bias)
    col = BP.mul(col, (0.66, 0.46, 0.26), 0.45 * np.clip(st, 0, 1))
    # desconchones con hierro y minio a la vista
    cn = 0.6 * U.fbm3(P * 70.0, 3, seed + 5) + 0.4 * U.fbm3(P * 9.0, 2, seed + 15) + 0.4 * bias
    chip = U.smoothstep(0.71, 0.74, cn) * painted
    chip_rim = U.smoothstep(0.68, 0.71, cn) * painted * (1 - chip)
    col = BP.over(col, (0.45, 0.20, 0.12), 0.6 * chip_rim)
    col = BP.over(col, (0.15, 0.13, 0.12), 0.95 * chip)
    metal = np.maximum(metal, 0.35 * chip)
    rough = rough * (1 - chip) + 0.6 * chip
    height -= 0.00025 * chip
    # polvo y pelusa sobre las caras de arriba (la tapa de la cisterna, muy sucia)
    up = U.smoothstep(0.6, 0.95, N[:, 1])
    dust = up * (0.35 + 0.45 * U.smoothstep(0.35, 0.75, U.fbm3(P * 30.0, 3, seed + 6)))
    dust *= np.where(tag == TI_LID, 1.2, 0.8)
    col = BP.over(col, (0.50, 0.48, 0.44), np.clip(dust, 0, 0.85) * 0.75)
    rough = np.maximum(rough, 0.5 + 0.4 * np.clip(dust, 0, 1))
    # goma, plomo y cromo
    rub = tag == TI_RUBBER
    rc = np.tile(np.array([0.065, 0.055, 0.048]), (n, 1))
    rcr = BP.crazing(cv, 0.004, 0.0002, seed + 7, sel=rub)
    rc = BP.over(rc, (0.20, 0.18, 0.16), 0.5 * rcr)
    col = np.where(rub[:, None], rc, col)
    rough = np.where(rub, 0.85, rough)
    metal = np.where(rub, 0.0, metal)
    lead = tag == TI_LEAD
    lc = BP.over(np.tile(np.array([0.40, 0.41, 0.43]), (n, 1)), (0.70, 0.70, 0.66), 0.5 * U.smoothstep(0.55, 0.75, fine))
    col = np.where(lead[:, None], lc, col)
    rough = np.where(lead, 0.55, rough)
    metal = np.where(lead, 0.3, metal)
    hin = tag == TI_HINGE
    hc = BP.mul(np.tile(np.array([0.72, 0.72, 0.74]), (n, 1)), (0.70, 0.62, 0.48), 0.5 * nz)
    pits = U.smoothstep(0.78, 0.84, U.vnoise3(P * 2500.0, seed + 8))
    hc = BP.mul(hc, (0.35, 0.30, 0.24), 0.7 * pits)
    col = np.where(hin[:, None], hc, col)
    rough = np.where(hin, 0.25 + 0.3 * pits, rough)
    metal = np.where(hin, 1.0, metal)
    aoF = np.clip(ao, 0, 1)
    col *= (1 - 0.55 * (1 - aoF))[:, None]
    col = BP.mul(col, (0.70, 0.62, 0.50), 0.4 * (1 - aoF))
    rough += 0.1 * (1 - aoF)
    cv.col, cv.rough, cv.metal, cv.height = col, np.clip(rough, 0.1, 0.95), np.clip(metal, 0, 1), height
