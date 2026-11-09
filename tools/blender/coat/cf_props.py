# Perchero de pie torneado, sombrero de fieltro (fedora), bufanda de punto y botas altas de cuero
# del figurante del abrigo. Ejes glTF: eje del perchero en x=0, z=0; frente +Z; Y arriba; metros.
import numpy as np
from mathutils import Vector

from cr_mesh import (Part, catmull_rom, arclen, resample, normalize, smoothstep, tube, uv_sphere, orient,
                     grid_faces, arclen_rows, arclen_cols)
import cf_coat

# ================================================================= perchero
WOOD_U = 0.5           # metros de madera por repetición de la textura (la veta va a lo largo)
POLE_SIDES = 12
POLE_PROF = [  # (y, r) de abajo arriba
    # pie torneado (aquí entran las patas)
    (0.052, 0.000), (0.052, 0.021), (0.058, 0.028), (0.072, 0.034), (0.095, 0.037), (0.125, 0.037),
    (0.148, 0.033), (0.162, 0.026), (0.170, 0.021), (0.177, 0.025), (0.185, 0.025), (0.192, 0.020),
    # fuste en balaustre con anillos (lo que se ve bajo el abrigo)
    (0.260, 0.0185), (0.330, 0.021), (0.385, 0.0235), (0.418, 0.0225), (0.440, 0.0195),
    (0.450, 0.0250), (0.462, 0.0250), (0.472, 0.0190), (0.560, 0.0180),
    # tramo tapado por el abrigo y anillo de los ganchos
    (1.330, 0.0180), (1.345, 0.0260), (1.360, 0.0300), (1.405, 0.0300), (1.420, 0.0260), (1.432, 0.0190),
    (1.612, 0.0170),
    # copa torneada bajo el sombrero (por encima del cuello subido): rellena la "cara" en la silueta
    (1.618, 0.0320), (1.625, 0.0450), (1.635, 0.0515), (1.646, 0.0520), (1.656, 0.0480),
    (1.663, 0.0380), (1.668, 0.0220), (1.672, 0.0150),
    # pomo (queda dentro de la copa del sombrero)
    (1.690, 0.0145), (1.698, 0.0190), (1.710, 0.0220), (1.722, 0.0200), (1.731, 0.0120), (1.735, 0.0000),
]
LEG_AZ = np.radians([0.0, 140.0, 220.0])          # trípode: una pata entre las botas, dos tras los talones
LEG_CTRL = [(0.018, 0.112), (0.044, 0.117), (0.076, 0.108), (0.108, 0.083), (0.139, 0.049),
            (0.161, 0.024), (0.175, 0.013)]       # (radio, y) de la pata cabriolé
HOOK_AZ = np.radians([65.0, 115.0, 245.0, 295.0])  # ganchos hacia los costados: sostienen los hombros
HOOK_CTRL = [(0.022, 1.386), (0.058, 1.384), (0.095, 1.392), (0.123, 1.409), (0.139, 1.429), (0.144, 1.446)]


def _lathe(prof, sides, u_len=WOOD_U):
    prof = np.asarray(prof, dtype=np.float64)
    n, C = len(prof), sides + 1
    th = np.linspace(0.0, 2 * np.pi, C)
    r = prof[:, 1][:, None]
    G = np.stack([r * np.sin(th)[None, :], np.repeat(prof[:, :1], C, 1), r * np.cos(th)[None, :]], -1)
    s = arclen(prof)
    UV = np.stack([np.repeat((s / u_len)[:, None], C, 1), np.repeat((th / (2 * np.pi))[None, :], n, 0)], -1)
    V = G.reshape(-1, 3)
    faces = []
    for i in range(n - 1):
        for j in range(sides):
            a, b, c, d = i * C + j, (i + 1) * C + j, (i + 1) * C + j + 1, i * C + j + 1
            if prof[i, 1] < 1e-7:
                faces.append((a, b, c))
            elif prof[i + 1, 1] < 1e-7:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    i = int(np.argmin(np.abs(prof[:, 0] - 0.56)))   # tramo recto largo: cara de prueba
    k = i * sides
    want = V[list(faces[k])].mean(0) * np.array([1.0, 0.0, 1.0])
    return V, UV.reshape(-1, 2), orient(V, faces, k, want)


def _wood_uv(C, sides):
    s = arclen(C)
    U = np.repeat((s / WOOD_U)[:, None], sides + 1, 1)
    V = np.repeat(np.linspace(0.0, 1.0, sides + 1)[None, :], len(C), 0)
    return np.stack([U, V], -1).reshape(-1, 2)


def _radial_curve(az, ctrl, per_seg):
    d = np.array([np.sin(az), 0.0, np.cos(az)])
    side = np.array([np.cos(az), 0.0, -np.sin(az)])
    C = catmull_rom(np.array([d * r + np.array([0.0, y, 0.0]) for r, y in ctrl]), per_seg)
    T = normalize(np.gradient(C, axis=0))
    A = np.tile(side, (len(C), 1))
    B = normalize(np.cross(T, A))
    return C, T, A, B


def _leg(p, az):
    C, T, A, B = _radial_curve(az, LEG_CTRL, 2)
    t = arclen(C) / arclen(C)[-1]
    w = np.interp(t, [0.0, 0.5, 1.0], [0.034, 0.029, 0.024]) / 2
    h = np.interp(t, [0.0, 0.5, 1.0], [0.048, 0.036, 0.026]) / 2
    sides = 8
    V, _, F, ring = tube(C, A, B, w, h, sides, 1.0, 1.0, theta0=np.pi / 8)
    p.add(V, _wood_uv(C, sides), F)
    end = C[-1] + T[-1] * 0.005
    Vc = np.vstack([ring[-1], end[None]])
    fan = [(j, j + 1, sides + 1) for j in range(sides)]
    p.add(Vc, np.zeros((sides + 2, 2)) + 0.5, orient(Vc, fan, 0, T[-1]))


def _hook(p, az):
    C, T, A, B = _radial_curve(az, HOOK_CTRL, 2)
    t = arclen(C) / arclen(C)[-1]
    r = 0.0068 - 0.0014 * t
    V, _, F, ring = tube(C, A, B, r, r, 6, 1.0, 1.0)
    p.add(V, _wood_uv(C, 6), F)
    Vs, UVs, Fs = uv_sphere(C[-1] + T[-1] * 0.004, 0.0085, 6, 4)
    p.add(Vs, UVs * 0.2, Fs)


def build_stand():
    p = Part()
    V, UV, F = _lathe(POLE_PROF, POLE_SIDES)
    p.add(V, UV, F)
    for az in LEG_AZ:
        _leg(p, az)
    for az in HOOK_AZ:
        _hook(p, az)
    return p


# ================================================================= sombrero (fedora)
HAT_POS = np.array([0.006, 1.664, 0.012])   # centro de la base de la copa (nivel del ala)
HAT_TILT = np.radians(4.5)                   # ala delantera más baja
HAT_YAW = np.radians(3.0)
HAT_COLS = 28
# (R, h) en ejes del sombrero: R = semieje delante-detrás (el ancho es R * 0.86 en la copa)
HAT_CROWN = [(0.000, 0.106), (0.028, 0.108), (0.055, 0.1125), (0.074, 0.1150), (0.086, 0.1100),
             (0.0925, 0.0955), (0.0965, 0.0720), (0.0990, 0.0455)]
HAT_BAND = [(0.0990, 0.0455), (0.1012, 0.0435), (0.1030, 0.0060), (0.1040, 0.0020)]
HAT_BRIM = [(0.1040, 0.0020), (0.1120, 0.0002), (0.1350, 0.0000), (0.1550, -0.0010), (0.1610, -0.0030),
            (0.1600, -0.0058), (0.1500, -0.0058), (0.1200, -0.0045), (0.1005, -0.0035)]
HAT_INNER = [(0.0985, 0.008)] + [(max(HAT_CROWN[i][0] - 0.0045, 0.0), HAT_CROWN[i][1] - 0.0035)
                                 for i in (7, 6, 5, 4, 3, 1, 0)]


def _hat_ring(R, h, psi, kind):
    c, s = np.cos(psi), np.sin(psi)
    xs = 0.86 + 0.065 * np.clip((R - 0.103) / 0.058, 0.0, 1.0) if kind == 'brim' else 0.86
    Rr = np.full_like(psi, R)
    H = np.full_like(psi, h)
    if kind == 'crown':
        rw = min(R / 0.07, 1.0)
        H = H * (1.0 + 0.045 * (-c) * rw)                        # copa más alta detrás
        Rr = Rr * (1.0 + 0.007 * np.sin(2 * psi + 0.4) * rw)
        pw = smoothstep(0.05, 0.095, h) * smoothstep(0.05, 0.08, R)
        for sg in (-1.0, 1.0):                                     # pellizcos delanteros
            dpsi = np.angle(np.exp(1j * (psi - sg * 0.62)))
            Rr = Rr - 0.013 * np.exp(-(dpsi / 0.33) ** 2) * pw
    x, z = Rr * xs * s, Rr * c
    if kind == 'crown':
        dw = float(smoothstep(0.085, 0.098, h))
        if dw > 0:                                                 # hendidura central de delante atrás
            H = H - 0.020 * dw * np.exp(-(x / 0.032) ** 2) * (1.0 - smoothstep(0.045, 0.085, np.abs(z)))
    else:                                                          # ala: delante abajo, detrás arriba
        k = np.clip((R - 0.104) / 0.057, 0.0, 1.0)
        curl = -0.014 * np.maximum(c, 0) ** 2 + 0.009 * np.maximum(-c, 0) ** 2 + 0.004 * s ** 2
        H = H + curl * k ** 2 + 0.0015 * np.sin(3 * psi + 1.0) * k
    return np.stack([x, H, z], -1)


def hat_matrix():
    ca, sa = np.cos(HAT_TILT), np.sin(HAT_TILT)
    Rx = np.array([[1.0, 0.0, 0.0], [0.0, ca, -sa], [0.0, sa, ca]])
    cy, sy = np.cos(HAT_YAW), np.sin(HAT_YAW)
    Ry = np.array([[cy, 0.0, sy], [0.0, 1.0, 0.0], [-sy, 0.0, cy]])
    return Ry @ Rx


def build_hat():
    psi = np.pi + np.linspace(0.0, 2 * np.pi, HAT_COLS + 1)       # costura detrás
    C = HAT_COLS + 1
    M = hat_matrix()
    pieces = [  # filas, rango v en la textura, fila de prueba, normal deseada
        ([(R, h, 'crown') for R, h in HAT_CROWN], 0.02, 0.38, 5, 'out'),
        ([(R, h, 'crown') for R, h in HAT_BAND], 0.875, 0.975, 1, 'out'),
        # la primera fila del ala coincide con la última de la cinta (sin rendija)
        ([(HAT_BRIM[0][0], HAT_BRIM[0][1], 'crown')] + [(R, h, 'brim') for R, h in HAT_BRIM[1:]]
         + [(R, h, 'crown') for R, h in HAT_INNER], 0.42, 0.84, 1, 'up'),
    ]
    p = Part()
    for rows, v0, v1, probe, mode in pieces:
        G = np.stack([_hat_ring(R, h, psi, kind) for R, h, kind in rows], 0)
        nr = len(rows)
        arc = arclen_cols(G).mean(1)
        v = v0 + (v1 - v0) * arc / max(arc[-1], 1e-9)
        u = (psi - np.pi) / (2 * np.pi) * 3.0
        UV = np.stack([np.repeat(u[None, :], nr, 0), np.repeat(v[:, None], C, 1)], -1).reshape(-1, 2)
        Vl = G.reshape(-1, 3)
        faces = []
        for i in range(nr - 1):
            for j in range(HAT_COLS):
                a, b, c, d = i * C + j, (i + 1) * C + j, (i + 1) * C + j + 1, i * C + j + 1
                if rows[i][0] < 1e-7:
                    faces.append((a, b, c))
                elif rows[i + 1][0] < 1e-7:
                    faces.append((a, b, d))
                else:
                    faces.append((a, b, c, d))
        k = probe * HAT_COLS + HAT_COLS // 4
        fc = Vl[list(faces[k])].mean(0)
        want = np.array([0.0, 1.0, 0.0]) if mode == 'up' else fc * np.array([1.0, 0.0, 1.0])
        faces = orient(Vl, faces, k, want)
        p.add(Vl @ M.T + HAT_POS, UV, faces)
    return p


# ================================================================= bufanda
SCARF_W = (0.145, 0.055, 0.135)   # ancho: extremo delantero, vueltas (recogida), extremo de la espalda
SCARF_T = (0.011, 0.018)          # grueso: extremos, vueltas
# sección: canto (1, 0), cara exterior de +u a -u, canto (-1, 0), cara interior de -u a +u (u a lo ancho)
SCARF_U = [1.0, 0.8, 0.4, 0.0, -0.4, -0.8, -1.0, -0.8, -0.4, 0.0, 0.4, 0.8]
SCARF_V = [0.0, 0.85, 1.0, 1.0, 1.0, 0.85, 0.0, -0.85, -1.0, -1.0, -1.0, -0.85]
SCARF_SECT = len(SCARF_U)


def build_scarf(bvh):
    """Dos vueltas al cuello subido; un extremo cae por el pecho y el otro por la espalda."""
    Zc = cf_coat.Z0 + 0.004

    def on_coat(x, y, front, off):
        o = Vector((x, y, 0.6 if front else -0.6))
        hit = bvh.ray_cast(o, Vector((0.0, 0.0, -1.0 if front else 1.0)))
        z = hit[0].z if hit[0] is not None else Zc + (0.12 if front else -0.11)
        return np.array([x, y, z + (off if front else -off)])

    front = [on_coat(x, y, True, 0.0075) for x, y in ((0.072, 1.200), (0.070, 1.275), (0.066, 1.350),
                                                      (0.060, 1.415))]
    front.append(on_coat(0.054, 1.465, True, 0.010))
    ps, pe = 0.45, 0.45 + 2 * np.pi + 2.95
    psi = np.linspace(ps, pe, 44)
    k = (psi - ps) / (2 * np.pi)
    y = (1.525 + 0.050 * np.clip(k, 0, 1) + 0.006 * np.clip(k - 1, 0, 1)
         + (0.006 + 0.008 * smoothstep(0.5, 1.0, k)) * np.cos(psi))   # la vuelta de arriba sube delante
    grow = smoothstep(0.55, 1.0, k)
    rx = 0.088 + 0.005 * grow
    rz = 0.083 + 0.005 * grow
    wrap = np.stack([rx * np.sin(psi), y, Zc + rz * np.cos(psi)], -1)
    back = [np.array([-0.036, 1.560, Zc - 0.112])]
    back += [on_coat(x, y, False, 0.0075) for x, y in ((-0.042, 1.480), (-0.047, 1.410), (-0.050, 1.340),
                                                       (-0.052, 1.280))]
    ctrl = np.vstack([np.array(front), wrap, np.array(back)])
    Cd = catmull_rom(ctrl, 6)
    s = arclen(Cd)
    L = s[-1]
    n = int(L / 0.024) + 1
    sn = np.linspace(0.0, L, n)
    Cn = resample(Cd, sn, s)
    T = normalize(np.gradient(Cn, axis=0))
    s0 = sn[np.argmin(np.linalg.norm(Cn - wrap[0], axis=1))]
    s1 = sn[np.argmin(np.linalg.norm(Cn - wrap[-1], axis=1))]
    W = smoothstep(s0 - 0.11, s0 + 0.02, sn) * (1 - smoothstep(s1 - 0.02, s1 + 0.09, sn))
    is_front = sn < 0.5 * (s0 + s1)
    w_end = np.where(is_front, SCARF_W[0], SCARF_W[2])
    ww = SCARF_W[1] * (1 + 0.10 * np.sin(2.3 * sn / 0.0935 + 0.5))
    tw = SCARF_T[1] * (1 + 0.15 * np.sin(3.7 * sn / 0.0935 + 1.2))
    width = (w_end + (ww - w_end) * W) * (1 + 0.08 * smoothstep(0.12, 0.0, sn))
    thick = SCARF_T[0] + (tw - SCARF_T[0]) * W
    D = normalize((1 - W)[:, None] * np.array([-1.0, 0.0, 0.0]) + W[:, None] * np.array([0.0, 1.0, 0.0]))
    D = normalize(D - np.sum(D * T, -1)[:, None] * T)
    K = normalize(np.cross(T, D))                      # grueso: hacia fuera del cuerpo
    cx = np.array(SCARF_U + SCARF_U[:1])
    cy = np.array(SCARF_V + SCARF_V[:1])
    G = (Cn[:, None, :] + (width[:, None] / 2 * cx[None, :])[..., None] * D[:, None, :]
         + (thick[:, None] / 2 * cy[None, :])[..., None] * K[:, None, :])
    # pliegues suaves a lo largo en los extremos que cuelgan (solo se separan del abrigo)
    rip = 0.007 * (0.5 + 0.5 * np.sin(np.pi * 1.3 * cx[None, :] + 2.0 + 3.0 * sn[:, None])) * (1 - W)[:, None]
    G = G + rip[..., None] * K[:, None, :]
    # los extremos se ciñen al abrigo (pecho y espalda): cada vértice se apoya en la superficie
    conf = 1 - smoothstep(0.12, 0.40, W)
    for i in range(n):
        if conf[i] <= 0:
            continue
        fr = bool(is_front[i])
        for j in range(SCARF_SECT + 1):
            hit = bvh.ray_cast(Vector((G[i, j, 0], G[i, j, 1], 0.6 if fr else -0.6)),
                               Vector((0.0, 0.0, -1.0 if fr else 1.0)))
            if hit[0] is None:
                continue
            zt = hit[0].z + (1.0 if fr else -1.0) * (0.004 + (cy[j] + 1) / 2 * thick[i] + rip[i, j])
            G[i, j, 2] += (zt - G[i, j, 2]) * conf[i]
    m = SCARF_SECT + 1
    V = G.reshape(-1, 3)
    UV = np.stack([arclen_rows(G) / 0.10, np.repeat(sn[:, None], m, 1) / 0.12], -1).reshape(-1, 2)
    F = grid_faces(n, m)
    i0 = int(np.argmin(np.abs(sn - 0.5 * (s0 + s1))))
    F = orient(V, F, i0 * SCARF_SECT + 2, K[i0])
    p = Part()
    p.add(V, UV, F)
    for end, sgn in ((0, -1.0), (n - 1, 1.0)):
        Vc = np.vstack([G[end, :-1], G[end, :-1].mean(0)[None]])
        q = SCARF_SECT
        fan = [(j, (j + 1) % q, q) for j in range(q)]
        p.add(Vc, np.zeros((q + 1, 2)) + 0.5, orient(Vc, fan, 0, T[end] * sgn))
    return p, (s0, s1, L)


# ================================================================= botas altas
BOOT = np.array([  # y | centro z | largo delante | largo detrás | semiancho | exponente (bota izquierda, talón en z=0)
    [0.016, 0.142, 0.146, 0.144, 0.048, 2.15],
    [0.030, 0.142, 0.147, 0.145, 0.050, 2.15],
    [0.045, 0.138, 0.143, 0.141, 0.050, 2.15],
    [0.057, 0.132, 0.129, 0.135, 0.049, 2.15],
    [0.068, 0.124, 0.110, 0.126, 0.048, 2.15],
    [0.080, 0.114, 0.088, 0.114, 0.047, 2.15],
    [0.095, 0.103, 0.066, 0.100, 0.046, 2.2],
    [0.115, 0.090, 0.046, 0.083, 0.045, 2.2],
    [0.140, 0.079, 0.037, 0.067, 0.041, 2.1],
    [0.170, 0.072, 0.038, 0.059, 0.039, 2.05],
    [0.210, 0.068, 0.043, 0.056, 0.041, 2.0],
    [0.260, 0.067, 0.049, 0.057, 0.046, 2.0],
    [0.320, 0.068, 0.053, 0.058, 0.050, 2.0],
    [0.375, 0.069, 0.055, 0.058, 0.052, 2.0],
    [0.420, 0.070, 0.056, 0.057, 0.0535, 2.0],
    [0.450, 0.071, 0.056, 0.057, 0.0540, 2.0],
])
BOOT_Y = np.array([0.016, 0.030, 0.045, 0.057, 0.068, 0.080, 0.095, 0.110, 0.125, 0.140, 0.152, 0.164, 0.176,
                   0.188, 0.200, 0.214, 0.228, 0.245, 0.265, 0.290, 0.320, 0.355, 0.400, 0.450])
BOOT_COLS = 20
BOOT_ORIGIN_Z = 0.145   # el origen de cada bota es el centro de la huella
# nombre: (lado (+1 izquierda), centro de la huella en el suelo, giro de la punta hacia fuera (°), vencimiento (x, z))
BOOTS = {
    'boot_L': (1.0, (0.104, 0.0, 0.112), 6.0, (0.010, -0.004)),
    'boot_R': (-1.0, (-0.104, 0.0, 0.096), 7.5, (0.016, -0.010)),
}


def _boot_rows(side, lean):
    phi = np.pi + np.linspace(0.0, 2 * np.pi, BOOT_COLS + 1)    # costura en el talón
    c, s = np.cos(phi), np.sin(phi)
    rows, nrms = [], []
    for y in BOOT_Y:
        _, zc, Lf, Lb, W, n = [float(np.interp(y, BOOT[:, 0], BOOT[:, k])) for k in range(6)]
        L = np.where(c >= 0, Lf, Lb)
        ac, as_ = np.abs(c), np.abs(s)
        x = W * np.sign(s) * as_ ** (2.0 / n)
        z = zc + L * np.sign(c) * ac ** (2.0 / n)
        # normal de la superelipse en el plano horizontal
        nx = np.sign(s) * as_ ** (2.0 - 2.0 / n) / W
        nz = np.sign(c) * ac ** (2.0 - 2.0 / n) / L
        nn = normalize(np.stack([nx, np.zeros_like(nx), nz], -1))
        # puntera algo desviada hacia el dedo gordo (lado interior = -x en la bota izquierda)
        x = x - 0.010 * np.maximum(c, 0) ** 3 * smoothstep(0.11, 0.04, y)
        # tacón: la planta sube detrás
        yy = np.full_like(x, y) + 0.018 * smoothstep(0.105, 0.065, z) * max(0.0, 1 - (y - 0.016) / 0.104)
        # arrugas: acordeón en el tobillo y quiebre del empeine
        acc = (0.0026 * np.sin(2 * np.pi * (y - 0.14) / 0.036 + 0.9 * np.sin(2 * phi + side))
               * smoothstep(0.13, 0.17, y) * (1 - smoothstep(0.25, 0.31, y)) * (0.55 + 0.45 * c))
        vamp = -0.0022 * np.sin(np.pi * np.clip((y - 0.085) / 0.035, 0, 1)) ** 2 * np.maximum(c, 0) ** 2
        P = np.stack([x, yy, z], -1) + (acc + vamp)[:, None] * nn
        # caña vencida (cada bota distinta)
        tq = max(0.0, (y - 0.15) / 0.30)
        P[:, 0] += lean[0] * tq ** 1.5
        P[:, 2] += lean[1] * tq
        rows.append(P)
        nrms.append(nn)
    G = np.stack(rows, 0)
    G[-1, :, 1] += 0.010 * c                                     # borde de la caña más alto delante
    return G, np.stack(nrms, 0), phi


def build_boot(name):
    side, pos, yaw, lean = BOOTS[name]
    G, NN, phi = _boot_rows(side, lean)
    if side < 0:                                                 # bota derecha: espejo de la izquierda
        G = G * np.array([-1.0, 1.0, 1.0])
        NN = NN * np.array([-1.0, 1.0, 1.0])
    C = BOOT_COLS + 1
    u = (phi - np.pi) / (2 * np.pi)
    p = Part()

    def grid(rows_g, v_vals, probe, want):
        nr = len(rows_g)
        Vg = np.asarray(rows_g).reshape(-1, 3)
        UV = np.stack([np.repeat(u[None, :], nr, 0), np.repeat(np.asarray(v_vals)[:, None], C, 1)], -1)
        F = orient(Vg, grid_faces(nr, C), probe, want)
        p.add(Vg, UV.reshape(-1, 2), F)

    # caña y pie
    arc = arclen_cols(G).mean(1)
    v_up = 0.07 + 0.83 * arc / arc[-1]
    mid = len(BOOT_Y) // 2
    j = BOOT_COLS // 4
    grid(G, v_up, mid * BOOT_COLS + j, NN[mid, j])
    # suela con vira (sobresale 4.5 mm) y canto hasta el suelo
    ext = G[0] + NN[0] * 0.0045
    bot = ext.copy()
    bot[:, 1] = 0.0
    grid([bot, ext, G[0]], [0.0, 0.05, 0.065], j, NN[0, j])
    # borde de la caña con grueso y forro que baja por dentro
    rim = G[-1] - NN[-1] * 0.0045 + np.array([0.0, 0.0015, 0.0])
    inner = rim - NN[-1] * 0.002 - np.array([0.0, 0.075, 0.0])
    grid([G[-1], rim, inner], [0.90, 0.915, 1.0], j, np.array([0.0, 1.0, 0.0]))
    # colocar: centro de la huella en el origen, girar la punta hacia fuera y llevar a su sitio
    Vl, UVl = p.arrays()
    Vl = Vl - np.array([0.0, 0.0, BOOT_ORIGIN_Z])
    b = np.radians(yaw) * side
    cb, sb = np.cos(b), np.sin(b)
    Ry = np.array([[cb, 0.0, sb], [0.0, 1.0, 0.0], [-sb, 0.0, cb]])
    W = Vl @ Ry.T + np.asarray(pos)
    q = Part()
    q.add(W, UVl, p.F)
    return q
