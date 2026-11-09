# Texturas del lavabo: loza envejecida (atlas 1024) y grifería/accesorios (atlas 512).
# Se pinta en 3D sobre los texels rasterizados (ver bt_paint.Canvas).
import math

import numpy as np

import bt_paint as BP
import bt_util as U
from bt_sink import (DRAIN_R, HW, LEDGE_Z, PED, PED_RZ, RF, T_APRON, T_ARM, T_BAR, T_BOTTOM, T_CAP, T_CHAIN,
                     T_DECK, T_EDGE, T_EYE, T_FILLET, T_HIDDEN, T_OUTLET, T_PED, T_PLUG, T_RIM, T_SLOT, T_SPOUT,
                     T_STRAINER, T_TAPBODY, T_THROAT, T_UNDER, T_WALL, TAP_X, TAP_Z, Y0, ZC, ZP, ax, az,
                     rho_wall, section)


def col_of_psi(psis, psi):
    C = len(psis)
    a = psis[0] + np.mod(np.asarray(psi, np.float64) - psis[0], 2 * np.pi)
    return np.interp(a, np.r_[psis, psis[0] + 2 * np.pi], np.arange(C + 1))


def grid_point(P, row, col):
    """Punto de la rejilla del cuerpo (R, C, 3) en coordenadas continuas (fila, columna)."""
    R, C = P.shape[:2]
    row = np.atleast_1d(np.asarray(row, np.float64))
    col = np.atleast_1d(np.asarray(col, np.float64))
    r0 = np.clip(np.floor(row).astype(int), 0, R - 2)
    fr = (row - r0)[:, None]
    c0 = np.floor(col).astype(int) % C
    c1 = (c0 + 1) % C
    fc = (col - np.floor(col))[:, None]
    a = P[r0, c0] * (1 - fc) + P[r0, c1] * fc
    b = P[r0 + 1, c0] * (1 - fc) + P[r0 + 1, c1] * fc
    return a * (1 - fr) + b * fr


def param_crack(P, psis, rows, psis_deg, n=140, seed=0, amp_col=0.10, amp_row=0.06):
    """Grieta definida en (fila, ángulo) sobre la rejilla, con quiebros, llevada a 3D."""
    cols = col_of_psi(psis, np.radians(psis_deg))
    C = len(psis)
    cols = np.unwrap(cols * 2 * np.pi / C) * C / (2 * np.pi)
    ctrl = np.stack([np.asarray(rows, np.float64), cols], 1)
    d = U.resample(U.catmull(ctrl, 300), n)
    rng = np.random.default_rng(seed)
    t = np.linspace(0, 1, n)
    zig = np.cumsum(rng.normal(size=(n, 2)), axis=0)
    zig -= zig[0] + (zig[-1] - zig[0]) * t[:, None]
    zig /= max(np.abs(zig).max(), 1e-9)
    hf = rng.normal(size=(n, 2)) * 0.25
    d[:, 0] += amp_row * (zig[:, 0] + hf[:, 0])
    d[:, 1] += amp_col * (zig[:, 1] + hf[:, 1])
    return grid_point(P, d[:, 0], d[:, 1])


def impact_height(x, z):
    """Altura sobre el fondo donde un chorro vertical en (x, z) toca la pared de la pila."""
    lo, hi = 0.0, HW
    for _ in range(50):
        h = 0.5 * (lo + hi)
        f = (x / ax(h)) ** 2 + ((z - ZC) / az(h)) ** 2 - 1
        if f > 0:
            lo = h
        else:
            hi = h
    return 0.5 * (lo + hi)


def drip_path(x, z, seed=0):
    """Reguero desde donde cae el agua del caño: pared abajo, por el empalme y hasta el desagüe."""
    h0 = impact_height(x, z)
    psi = math.atan2(z - ZC, x)
    S = section(psi)
    k, q, fr, fy = float(S['k']), float(S['q']), float(S['fr']), float(S['fy'])
    pts = []
    y_fe = fy - RF * k / q
    for y in np.linspace(Y0 + h0, y_fe, 14):
        pts.append((float(rho_wall(y - Y0, psi)), y))
    for a in np.linspace(-math.atan(k), -math.pi / 2, 6)[1:]:
        pts.append((fr + RF * math.cos(a), fy + RF * math.sin(a)))
    for r in np.linspace(fr, DRAIN_R + 0.002, 7)[1:]:
        pts.append((r, Y0))
    pts = np.array(pts)
    n = len(pts)
    rng = np.random.default_rng(seed)
    wob = np.cumsum(rng.normal(size=n)) * 0.006
    wob -= wob[0]
    ps = psi + wob * np.linspace(0, 1, n)
    P3 = np.stack([pts[:, 0] * np.cos(ps), pts[:, 1], ZC + pts[:, 0] * np.sin(ps)], 1)
    return U.resample(P3, 80), np.array([x, Y0 + h0, z])


def paint_porcelain(cv, info, finfo, ao, seed=7):
    """Loza envejecida: vidriado marfil, cuarteado, grietas, desconchones, churretes de óxido,
    mugre en el empalme y el desagüe, cal, polvo en la encimera. Rugosidad interior ~0.15."""
    P, tag = cv.P, cv.tag
    n = cv.n()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    row = cv.ex[:, 0]
    rho = np.hypot(x, z - ZC)
    inside = np.isin(tag, [T_BOTTOM, T_FILLET, T_WALL]) | ((tag == T_RIM) & (row < 12.0))
    deck = np.isin(tag, [T_DECK, T_EDGE]) | ((tag == T_RIM) & (row >= 12.0))
    outside = np.isin(tag, [T_APRON, T_UNDER, T_HIDDEN, T_PED])
    dark = np.isin(tag, [T_THROAT, T_SLOT])
    Pg, psis = info['P'], info['psis']
    # --- vidriado base
    col = np.tile(np.array([0.905, 0.880, 0.805]), (n, 1))
    col[outside] = (0.868, 0.842, 0.758)
    big = U.fbm3(P * 7.0, 3, seed)
    small = U.fbm3(P * 55.0, 2, seed + 1)
    col *= (1 + 0.05 * (big - 0.5) + 0.022 * (small - 0.5))[:, None]
    col = BP.over(col, (0.84, 0.78, 0.62), 0.24 * U.smoothstep(0.52, 0.78, U.fbm3(P * 4.0, 3, seed + 2)))
    speck = U.smoothstep(0.90, 0.96, U.vnoise3(P * 650.0, seed + 3)) * U.smoothstep(0.5, 0.7, U.vnoise3(P * 40.0, seed + 33))
    col = BP.mul(col, (0.45, 0.38, 0.30), 0.6 * speck)
    rough = np.where(inside, 0.150, np.where(deck, 0.250, 0.360)) + 0.03 * (U.fbm3(P * 30.0, 2, seed + 4) - 0.5)
    height = 0.00009 * (U.fbm3(P * 45.0, 3, seed + 5) - 0.5)
    # --- mugre (empalme, desagüe) y polvo
    grime = np.zeros(n)
    nz = U.fbm3(P * 90.0, 3, seed + 6)
    fil = np.exp(-((row - 5.6) / 1.35) ** 2) * inside
    grime += fil * (0.45 + 0.8 * (nz - 0.5))
    near_drain = (1 - U.smoothstep(0.022, 0.050, rho)) * (y < Y0 + 0.004) * (tag == T_BOTTOM)
    grime += near_drain * (0.55 + 0.6 * (nz - 0.5))
    grime += inside * 0.10 * U.fbm3(P * 20.0, 2, seed + 7)
    dust = deck * (0.18 + 0.55 * U.smoothstep(0.35, 0.8, U.fbm3(P * 22.0, 3, seed + 8)))
    dust += deck * 0.30 * U.smoothstep(-0.10, -0.15, z)
    for side in (-1, 1):
        rt = np.hypot(x - side * TAP_X, z - TAP_Z)
        dust += deck * 0.20 * (1 - U.smoothstep(0.024, 0.034, rt)) * (0.5 + nz)
        ring = np.exp(-((rt - 0.0252) / 0.0014) ** 2) * deck
        col = BP.over(col, (0.86, 0.84, 0.78), 0.40 * ring * (0.6 + 0.8 * (nz - 0.5)))
        rough += 0.25 * ring
    dust += deck * 0.30 * np.exp(-((z - LEDGE_Z[0] + 0.002) / 0.004) ** 2) * (z < -0.08)
    streaks = U.fbm3(np.stack([x * 160, y * 6, z * 160], 1), 3, seed + 9)
    out_dirt = outside * 0.17 * U.smoothstep(0.58, 0.88, streaks)
    out_dirt += outside * 0.10 * U.fbm3(P * 15.0, 2, seed + 19)
    out_dirt += (tag == T_PED) * 0.60 * (1 - U.smoothstep(0.015, 0.11, y)) * (0.7 + 0.6 * (nz - 0.5))
    out_dirt += np.isin(tag, [T_UNDER, T_HIDDEN]) * 0.22
    # --- cuarteado fino
    cz1 = BP.crazing(cv, 0.0068, 0.00018, seed + 10, sel=~dark)
    patch = 0.12 + 0.88 * U.smoothstep(0.46, 0.70, U.fbm3(P * 11.0, 3, seed + 11))
    cz2 = BP.crazing(cv, 0.0028, 0.00012, seed + 12, sel=~dark) * U.smoothstep(0.55, 0.75, U.fbm3(P * 20.0, 2, seed + 13))
    dirt_in = np.clip(grime + dust, 0, 1)
    cdark = (0.20 + 0.42 * dirt_in) * cz1 * patch + 0.14 * cz2 * (0.4 + dirt_in)
    cdark *= np.where(outside, 0.6, np.where(inside, 0.85, 1.0))
    col = BP.mul(col, (0.40, 0.34, 0.27), cdark)
    height -= 0.00003 * (cz1 * patch + 0.6 * cz2)
    rough += 0.12 * cdark
    # --- grietas grandes: una cruza el borde y baja por la pila; otras en el faldón y en el pie
    cracks = [param_crack(Pg, psis, [16.9, 15.6, 14.2, 13.0, 11.6, 10.4, 9.4, 8.5, 7.7],
                          [128, 127.2, 128.4, 127.6, 128.3, 127.0, 128.0, 127.4, 128.6], seed=seed + 20),
              param_crack(Pg, psis, [17.2, 15.4, 13.6, 12.6], [149, 150.5, 149.2, 150.4], n=60, seed=seed + 21),
              param_crack(Pg, psis, [18.4, 19.2, 20.0, 20.6, 21.4, 22.2], [62, 62.8, 61.6, 62.5, 61.8, 62.6],
                          n=80, seed=seed + 22)]
    th = math.radians(112)
    yy = np.linspace(0.30, 0.52, 9)
    rx = np.interp(yy, [p[0] for p in PED], [p[1] for p in PED])
    ped_ctrl = np.stack([rx * math.cos(th), yy, ZP + PED_RZ * rx * math.sin(th)], 1)
    ped_n = np.tile(np.array([math.cos(th), 0.0, math.sin(th)]), (90, 1))
    cracks.append(BP.jagged_path(ped_ctrl, 90, amp=0.0016, seed=seed + 23, normals=ped_n))
    for i, cpts in enumerate(cracks):
        core, halo, _ = BP.crack(cv, cpts, core_w=0.00030 if i == 0 else 0.00022,
                                 halo_w=0.0030 if i == 0 else 0.0020, seed=seed + 30 + i)
        core *= ~dark
        col = BP.mul(col, (0.70, 0.60, 0.46), 0.55 * halo)
        col = BP.over(col, (0.15, 0.12, 0.09), 0.92 * core)
        height -= 0.00014 * core
        rough += 0.35 * core + 0.10 * halo
    # --- desconchones cerca del borde (loza oscura a la vista)
    chips = [(12.5, 100, 0.0055), (12.9, 156, 0.0042), (13.4, 31, 0.0062), (12.3, 206, 0.0040), (13.6, 292, 0.0045),
             (18.9, 76, 0.0070), (19.5, 18, 0.0055), (18.8, 197, 0.0045)]
    rng = np.random.default_rng(seed + 39)
    for i, (r_, ps_, rad) in enumerate(chips):
        # desconchón irregular: unión de 3 manchas desplazadas a lo largo del borde
        d = np.full(n, 9.0)
        for k in range(3):
            dps = math.degrees(rng.uniform(-1.1, 1.1) * rad / 0.17)
            dr = rng.uniform(-0.25, 0.25)
            c = grid_point(Pg, r_ + dr, col_of_psi(psis, math.radians(ps_ + dps)))[0]
            d = np.minimum(d, BP.blob(cv, c, rad * rng.uniform(0.55, 1.0), seed + 40 + 7 * i + k, rough_edge=0.55))
        ins = np.nonzero(d < 1.0)[0]
        if len(ins) == 0:
            continue
        di = d[ins]
        edge = U.smoothstep(0.70, 0.97, di)
        inner = np.clip(1 - di, 0, 1)
        cc = np.tile(np.array([0.40, 0.35, 0.29]), (len(ins), 1))
        cc = BP.mul(cc, (0.62, 0.55, 0.45), 0.7 * U.fbm3(P[ins] * 1200.0, 2, seed + 50 + i))
        cc = BP.over(cc, (0.80, 0.77, 0.70), 0.80 * edge)
        col[ins] = cc
        height[ins] -= 0.0006 * (0.35 + inner)
        rough[ins] = 0.85
    # --- churretes de óxido bajo cada caño (pared trasera -> empalme -> desagüe) + cal
    lime = np.zeros(n)
    for side in (-1, 1):
        info_t = finfo['taps']['tap_hot_handle' if side < 0 else 'tap_cold_handle']
        ox, oz = float(info_t['outlet'][0]), float(info_t['outlet'][2])
        path, imp = drip_path(ox, oz, seed + 60 + side)
        a, tide, t = BP.stain_streaks(cv, path, 0.0125, seed + 61 + side, maxd=0.035, taper=0.55)
        # hilillo secundario que se separa un poco del principal
        path2 = path.copy()
        off = np.linspace(0, 1, len(path2)) ** 0.7
        tw = U.normalize(np.cross(np.gradient(path2, axis=0), np.array([0.0, 1.0, 0.0])))
        path2 = path2 + tw * (0.0075 * side * np.sin(off * np.pi * 0.9))[:, None]
        a2, tide2, _ = BP.stain_streaks(cv, path2[6:-12], 0.0045, seed + 71 + side, maxd=0.02, taper=0.6)
        a = np.clip(a + 0.7 * a2, 0, 1) * inside
        tide = np.clip(tide + 0.5 * tide2, 0, 1) * inside
        col = BP.mul(col, (0.66, 0.42, 0.20), 0.90 * a)
        col = BP.mul(col, (0.52, 0.29, 0.12), 0.60 * a * U.smoothstep(0.35, 0.8, U.fbm3(P * 260.0, 2, seed + 65)))
        col = BP.mul(col, (0.42, 0.24, 0.10), 0.60 * tide)
        rough += 0.10 * a
        d, _ = U.seg_dist3(P, path, maxd=0.03)
        trail = (1 - U.smoothstep(0.006, 0.016, d)) * inside * 0.35
        lime += trail * U.smoothstep(0.45, 0.65, nz)
        di = np.linalg.norm(P - imp[None, :], axis=1)
        lime += inside * (1 - U.smoothstep(0.006, 0.018, di)) * U.smoothstep(0.40, 0.62, U.fbm3(P * 400.0, 2, seed + 62))
        col = BP.mul(col, (0.60, 0.36, 0.17), 0.5 * inside * (1 - U.smoothstep(0.004, 0.012, di)))
    lime += near_drain * U.smoothstep(0.48, 0.62, U.fbm3(P * 320.0, 3, seed + 63)) * (1 - U.smoothstep(0.024, 0.040, rho))
    lime = np.clip(lime, 0, 1)
    # --- composición
    col = BP.mul(col, (0.52, 0.45, 0.36), 0.62 * np.clip(grime, 0, 1))
    col = BP.mul(col, (0.62, 0.56, 0.46), np.clip(dust, 0, 0.9))
    col = BP.mul(col, (0.62, 0.56, 0.46), np.clip(out_dirt, 0, 0.9))
    col = BP.over(col, (0.84, 0.82, 0.75), 0.75 * lime)
    rough += 0.32 * np.clip(grime, 0, 1) + 0.35 * np.clip(dust, 0, 1) + 0.25 * np.clip(out_dirt, 0, 1)
    rough = np.where(lime > 0.05, rough * (1 - lime) + 0.78 * lime, rough)
    height += 0.00018 * lime * U.fbm3(P * 600.0, 2, seed + 64)
    # oscuros: sumidero y rebosadero
    lip = U.smoothstep(1.2, 3.0, row) * (tag == T_THROAT)
    dk = np.array([0.035, 0.030, 0.025])
    col = np.where(dark[:, None], dk[None, :] * (1 + 2.2 * lip[:, None]), col)
    rough = np.where(dark, 0.42, rough)
    height = np.where(dark, 0.0, height)
    # oclusión ambiental horneada
    aoF = np.clip(ao, 0, 1)
    col *= (1 - 0.62 * (1 - aoF))[:, None]
    col = BP.mul(col, (0.86, 0.78, 0.66), 0.45 * (1 - aoF))
    rough += 0.06 * (1 - aoF)
    cv.col, cv.rough, cv.metal, cv.height = col, np.clip(rough, 0.08, 0.95), np.zeros(n), height


# ------------------------------------------------------------------ grifería


def _stroke2(px, py, a, b):
    ab = np.asarray(b, np.float64) - np.asarray(a, np.float64)
    t = np.clip(((px - a[0]) * ab[0] + (py - a[1]) * ab[1]) / max(ab @ ab, 1e-18), 0, 1)
    return np.hypot(px - (a[0] + t * ab[0]), py - (a[1] + t * ab[1]))


def letter_dist(lx, ly, letter):
    """Distancia (m) al trazo de la letra 'C' o 'F' (6-7 mm de alto) en la tapita."""
    if letter == 'C':
        r = np.hypot(lx, ly)
        ang = np.degrees(np.arctan2(ly, lx)) % 360
        on = (ang > 42) & (ang < 318)
        e1 = (0.0029 * math.cos(math.radians(42)), 0.0029 * math.sin(math.radians(42)))
        e2 = (0.0029 * math.cos(math.radians(318)), 0.0029 * math.sin(math.radians(318)))
        de = np.minimum(np.hypot(lx - e1[0], ly - e1[1]), np.hypot(lx - e2[0], ly - e2[1]))
        return np.where(on, np.abs(r - 0.0029), de)
    d = _stroke2(lx, ly, (-0.0017, -0.0033), (-0.0017, 0.0033))
    d = np.minimum(d, _stroke2(lx, ly, (-0.0017, 0.0033), (0.0023, 0.0033)))
    return np.minimum(d, _stroke2(lx, ly, (-0.0017, 0.0002), (0.0015, 0.0002)))


def paint_fittings(cv, finfo, ao, seed=11):
    """Cromo gastado sobre latón, latón oxidado, cardenillo, cal; tapitas C/F; goma; cadenilla."""
    P, N, tag = cv.P, cv.N, cv.tag
    n = cv.n()
    ex = cv.ex
    nz = U.fbm3(P * 160.0, 3, seed)
    fine = U.fbm3(P * 900.0, 2, seed + 1)
    tapm = np.isin(tag, [T_TAPBODY, T_SPOUT, T_ARM])
    hrel = ex[:, 1]
    metal = np.ones(n)
    height = np.zeros(n)
    # cromo envejecido
    col = np.tile(np.array([0.74, 0.74, 0.76]), (n, 1))
    col = BP.mul(col, (0.86, 0.80, 0.68), 0.45 * U.fbm3(P * 60.0, 3, seed + 2))
    rough = 0.17 + 0.10 * U.fbm3(P * 80.0, 2, seed + 3)
    # pérdida del cromo -> latón
    bias = 0.05 * (N[:, 1] > 0.6) + 0.06 * (hrel < 0.006) * (tag == T_TAPBODY)
    bias = bias + 0.12 * U.smoothstep(0.70, 0.95, ex[:, 2]) * (tag == T_ARM)
    bias = bias + 0.04 * (tag == T_SPOUT) * (N[:, 1] > 0.4)
    wear = 0.65 * nz + 0.35 * U.fbm3(P * 420.0, 2, seed + 8)
    loss = U.smoothstep(0.60, 0.66, wear + bias) * tapm
    brass = BP.over(np.tile([0.60, 0.48, 0.28], (n, 1)), (0.36, 0.28, 0.16), U.smoothstep(0.35, 0.7, fine))
    col = col * (1 - loss[:, None]) + brass * loss[:, None]
    rough = rough * (1 - loss) + (0.40 + 0.15 * fine) * loss
    pits = U.smoothstep(0.88, 0.93, U.vnoise3(P * 1800.0, seed + 4)) * tapm
    col = BP.mul(col, (0.35, 0.30, 0.24), 0.7 * pits)
    rough = rough + 0.3 * pits
    # cardenillo en la base y en la unión del caño
    junction = (tag == T_SPOUT) & (ex[:, 2] < 0.12)
    verd_zone = ((tag == T_TAPBODY) & (hrel < 0.016)) | junction
    crev = ((hrel > 0.0065) & (hrel < 0.0125)) | junction
    verd = verd_zone * U.smoothstep(0.66, 0.74, fine + 0.10 * crev) * (0.4 + 0.6 * crev)
    col = BP.over(col, (0.40, 0.60, 0.50), 0.9 * verd)
    metal = metal * (1 - verd)
    rough = rough * (1 - verd) + 0.85 * verd
    height = height + 0.00012 * verd
    # cal en la boca del caño
    limez = (tag == T_SPOUT) & (ex[:, 2] > 0.84) & (ex[:, 2] < 1.5)
    lime = limez * U.smoothstep(0.45, 0.62, U.fbm3(P * 700.0, 2, seed + 5))
    col = BP.over(col, (0.80, 0.78, 0.70), 0.85 * lime)
    metal = metal * (1 - lime)
    rough = rough * (1 - lime) + 0.8 * lime
    height = height + 0.0001 * lime
    outlet = (tag == T_OUTLET) | ((tag == T_SPOUT) & (ex[:, 2] > 1.5))
    col[outlet] = (0.03, 0.03, 0.03)
    metal[outlet] = 0.0
    rough[outlet] = 0.5
    # rejilla del desagüe y barras: latón muy oxidado con mugre y cal
    sm = np.isin(tag, [T_STRAINER, T_BAR])
    sc = BP.over(np.tile([0.46, 0.35, 0.19], (n, 1)), (0.20, 0.16, 0.11), U.smoothstep(0.4, 0.75, nz))
    sl = U.smoothstep(0.55, 0.68, fine) * sm
    sc = BP.over(sc, (0.80, 0.78, 0.70), 0.8 * sl)
    col = np.where(sm[:, None], sc, col)
    rough = np.where(sm, 0.55 + 0.25 * sl, rough)
    metal = np.where(sm, np.clip(1 - 0.9 * sl - 0.4 * U.smoothstep(0.5, 0.8, nz), 0, 1), metal)
    # anilla del tapón
    em = tag == T_EYE
    col[em] = (0.55, 0.42, 0.22)
    rough[em] = 0.45
    # tapón de goma
    pm = tag == T_PLUG
    pc = np.tile([0.075, 0.062, 0.055], (n, 1))
    pc = BP.over(pc, (0.55, 0.53, 0.48), 0.5 * U.smoothstep(0.55, 0.75, fine) * (N[:, 1] > 0.5))
    col = np.where(pm[:, None], pc, col)
    rough = np.where(pm, 0.78, rough)
    metal = np.where(pm, 0.0, metal)
    # cadenilla de bolitas (latón niquelado sucio)
    chm = tag == T_CHAIN
    s = ex[:, 0]
    ph = np.mod(s / 0.0032, 1.0)
    bead = np.clip(np.sin(ph * np.pi), 0, 1) ** 0.6
    cc = np.tile([0.62, 0.58, 0.49], (n, 1))
    cc = BP.mul(cc, (0.30, 0.26, 0.20), (1 - bead) * 0.85)
    cc = BP.mul(cc, (0.70, 0.62, 0.48), 0.5 * U.smoothstep(0.4, 0.8, nz))
    col = np.where(chm[:, None], cc, col)
    rough = np.where(chm, 0.35 + 0.3 * (1 - bead), rough)
    height = np.where(chm, height + 0.0004 * bead, height)
    # tapitas de loza con la letra (C caliente a la izquierda, F fría a la derecha)
    capm = tag == T_CAP
    for name, side, letter, ink in (('tap_hot_handle', -1, 'C', (0.62, 0.10, 0.07)),
                                    ('tap_cold_handle', 1, 'F', (0.10, 0.20, 0.58))):
        m = capm & (np.sign(ex[:, 0]) == side)
        if not m.any():
            continue
        ct = finfo['taps'][name]['cap_top']
        lx = P[m, 0] - ct[0]
        ly = -(P[m, 2] - ct[2])          # "arriba" de la letra hacia la pared: se lee desde delante
        r = np.hypot(lx, ly)
        c0 = np.tile([0.88, 0.86, 0.80], (int(m.sum()), 1))
        c0 = BP.mul(c0, (0.70, 0.62, 0.50), 0.35 * U.fbm3(P[m] * 900.0, 2, seed + 7))
        dl = letter_dist(lx, ly, letter)
        ink_a = 1 - U.smoothstep(0.00045, 0.00075, dl)
        band = ((r > 0.0061) & (r < 0.0071)).astype(np.float64)
        ink_a = np.maximum(ink_a, band * 0.9)
        col[m] = BP.over(c0, ink, 0.92 * ink_a)
        rough[m] = 0.22
        metal[m] = 0.0
    # mugre en recovecos (oclusión)
    aoF = np.clip(ao, 0, 1)
    col *= (1 - 0.55 * (1 - aoF))[:, None]
    col = BP.mul(col, (0.55, 0.45, 0.32), 0.5 * (1 - aoF) * tapm)
    rough = rough + 0.25 * (1 - aoF)
    cv.col, cv.rough, cv.metal, cv.height = col, np.clip(rough, 0.08, 0.95), np.clip(metal, 0, 1), height
