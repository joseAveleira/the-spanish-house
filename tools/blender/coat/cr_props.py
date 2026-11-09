# Perchero de pared (tabla + 3 ganchos de latón), boina y bastón de castaño.
# Ejes glTF: pared en z=0, frente +Z, origen en el suelo bajo el centro de la tabla.
import numpy as np

from cr_mesh import (Part, catmull_rom, arclen, resample, normalize, smoothstep, tube,
                     uv_sphere, orient, grid_faces)

RAIL_Y, RAIL_W, RAIL_H, RAIL_D = 1.74, 0.85, 0.09, 0.022
HOOK_X = (-0.30, 0.0, 0.30)
PLATE_Z = RAIL_D + 0.004          # cara frontal de la placa del gancho
HOOK_R0, HOOK_R1 = 0.0056, 0.0047  # radio del brazo (base, punta)
BALL_R = 0.0075
# perfil del gancho en J (dy, dz) desde el centro de la placa
HOOK_CTRL = [(0.000, 0.000), (-0.002, 0.010), (-0.008, 0.024), (-0.014, 0.038), (-0.016, 0.050),
             (-0.011, 0.060), (0.000, 0.0655), (0.014, 0.0665), (0.028, 0.0635), (0.038, 0.0595)]
WOOD_TILE = 0.95                  # metros que abarca la textura de la tabla


def hook_centerline(xh, n=60):
    ctrl = np.array([[xh, RAIL_Y + dy, PLATE_Z + dz] for dy, dz in HOOK_CTRL])
    C = catmull_rom(ctrl, 10)
    s = arclen(C)
    return resample(C, np.linspace(0, s[-1], n), s)


def hook_radius(t):
    # cuello más grueso junto a la placa
    boss = 0.0029 * (1 - smoothstep(0.0, 0.09, t))
    return HOOK_R0 + (HOOK_R1 - HOOK_R0) * t + boss


def hook_rest_point(xh):
    """Punto donde se apoya lo colgado: parte superior del brazo en el fondo de la J."""
    C = hook_centerline(xh, 200)
    t = np.linspace(0, 1, len(C))
    i = int(np.argmin(C[:, 1] + 1.0 * (t < 0.3)))   # fondo de la curva (no la base)
    return np.array([xh, C[i, 1] + hook_radius(t[i]), C[i, 2]])


def hook_rest_frame(xh):
    """Punto de apoyo, centro del brazo bajo él, radio y tangente del brazo (para la presilla)."""
    C = hook_centerline(xh, 200)
    t = np.linspace(0, 1, len(C))
    i = int(np.argmin(C[:, 1] + 1.0 * (t < 0.3)))
    r = float(hook_radius(t[i]))
    tan = normalize(C[min(i + 2, len(C) - 1)] - C[max(i - 2, 0)])
    return np.array([xh, C[i, 1] + r, C[i, 2]]), C[i].copy(), r, tan


def hook_ball_center(xh):
    C = hook_centerline(xh, 200)
    T = normalize(C[-1] - C[-4])
    return C[-1] + T * 0.003


# ---------------------------------------------------------------- tabla
def build_rail():
    p = Part()
    x0, x1 = -RAIL_W / 2, RAIL_W / 2
    yb, yt, d, ch = RAIL_Y - RAIL_H / 2, RAIL_Y + RAIL_H / 2, RAIL_D, 0.0035
    prof = [(yb, 0.0), (yb, d - ch), (yb + ch, d), (yt - ch, d), (yt, d - ch), (yt, 0.0)]  # (y, z)
    k = 1.0 / WOOD_TILE
    # caras largas (cada una con sus vértices: sombreado plano)
    for i in range(len(prof)):
        (ya, za), (yb2, zb2) = prof[i], prof[(i + 1) % len(prof)]
        V = [(x0, ya, za), (x1, ya, za), (x1, yb2, zb2), (x0, yb2, zb2)]
        horiz = abs(ya - yb2) < 1e-6
        if horiz:   # cantos superior/inferior: proyectar en XZ
            UV = [(v[0] * k + 0.5, 0.12 + v[2] * k + (0.3 if v[1] > RAIL_Y else 0.0)) for v in V]
        else:       # frente y chaflanes: proyectar en XY (veta horizontal continua)
            UV = [(v[0] * k + 0.5, 0.45 + (v[1] - RAIL_Y) * k + v[2] * 0.5 * k) for v in V]
        faces = [(0, 1, 2, 3)]
        # normal deseada: hacia fuera del perfil
        mid = np.array([0.0, (ya + yb2) / 2, (za + zb2) / 2])
        want = mid - np.array([0.0, RAIL_Y, d / 2])
        faces = orient(np.array(V), faces, 0, want)
        p.add(V, UV, faces, flat=True)
    # testas
    for xs, sgn in ((x0, -1), (x1, 1)):
        V = [(xs, y, z) for (y, z) in prof]
        UV = [(0.9 + z * k, 0.8 + (y - RAIL_Y) * k) for (y, z) in prof]
        faces = [(0, 1, 2, 3), (0, 3, 4, 5)]
        faces = orient(np.array(V), faces, 0, np.array([sgn, 0.0, 0.0]))
        p.add(V, UV, faces, flat=True)
    return p


# ---------------------------------------------------------------- ganchos
def _plate(xh):
    seg = 12
    t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    back = np.stack([xh + 0.0145 * np.cos(t), RAIL_Y + 0.021 * np.sin(t), np.full(seg, RAIL_D + 0.0002)], -1)
    front = np.stack([xh + 0.0125 * np.cos(t), RAIL_Y + 0.019 * np.sin(t), np.full(seg, PLATE_Z)], -1)
    cen = np.array([[xh, RAIL_Y, PLATE_Z + 0.0005]])
    V = np.vstack([back, front, cen])
    UV = np.zeros((len(V), 2)) + 0.5
    faces = []
    for i in range(seg):
        j = (i + 1) % seg
        faces.append((i, j, seg + j, seg + i))
    side = orient(V, faces, 0, np.array([np.cos(t[0]), np.sin(t[0]), 0.3]))
    fan = [(seg + i, seg + (i + 1) % seg, 2 * seg) for i in range(seg)]
    fan = orient(V, fan, 0, np.array([0, 0, 1.0]))
    return V, UV, side + fan


def _screw(x, y):
    seg = 8
    t = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    r0 = np.stack([x + 0.0048 * np.cos(t), y + 0.0048 * np.sin(t), np.full(seg, RAIL_D + 0.0002)], -1)
    r1 = np.stack([x + 0.0036 * np.cos(t), y + 0.0036 * np.sin(t), np.full(seg, RAIL_D + 0.0016)], -1)
    V = np.vstack([r0, r1, [[x, y, RAIL_D + 0.0022]]])
    faces = [(i, (i + 1) % seg, seg + (i + 1) % seg, seg + i) for i in range(seg)]
    faces = orient(V, faces, 0, np.array([np.cos(t[0]), np.sin(t[0]), 0.5]))
    fan = orient(V, [(seg + i, seg + (i + 1) % seg, 2 * seg) for i in range(seg)], 0, np.array([0, 0, 1.0]))
    return V, np.zeros((len(V), 2)) + 0.5, faces + fan


def build_hooks():
    p = Part()
    for xh in HOOK_X:
        V, UV, F = _plate(xh)
        p.add(V, UV, F)
        C = hook_centerline(xh, 13)
        t = np.linspace(0, 1, len(C))
        T = normalize(np.gradient(C, axis=0))
        A = np.tile([1.0, 0.0, 0.0], (len(C), 1))       # el gancho vive en el plano YZ
        B = normalize(np.cross(T, A))
        r = hook_radius(t)
        V, UV, F, _ = tube(C, A, B, r, r, 8, 4.0, 4.0)
        p.add(V, UV, F)
        V, UV, F = uv_sphere(hook_ball_center(xh), BALL_R, 8, 6)
        p.add(V, UV, F)
    for xs in (-0.395, 0.395):
        V, UV, F = _screw(xs, RAIL_Y)
        p.add(V, UV, F)
    return p


# ---------------------------------------------------------------- boina
BERET_C = np.array([-0.30, 1.655, 0.038])   # centro del plano de la badana
BERET_TILT = np.radians(14.0)                # la parte alta se separa: la sujeta el gancho
BERET_PROF = [  # (r, h): copa desde el centro, vuelta del borde y fondo contra la pared
    (0.000, 0.027), (0.040, 0.0262), (0.078, 0.0228), (0.106, 0.0180), (0.121, 0.0148),
    (0.131, 0.0110), (0.138, 0.0058), (0.135, 0.0013), (0.116, 0.0000), (0.088, 0.0013), (0.000, 0.0026)]
BERET_CROWN_ROWS = 7   # filas 0..7 forman copa y borde (reciben la tienda y las arrugas)


def build_beret(hook_x=-0.30):
    seg = 28
    e1 = np.array([1.0, 0.0, 0.0])
    e2 = np.array([0.0, np.cos(BERET_TILT), np.sin(BERET_TILT)])
    nn = np.array([0.0, -np.sin(BERET_TILT), np.cos(BERET_TILT)])
    psi = np.linspace(0, 2 * np.pi, seg + 1)
    prof = np.array(BERET_PROF)
    nP = len(prof)
    R = prof[:, 0][:, None] * np.ones_like(psi)[None, :]
    H = prof[:, 1][:, None] * np.ones_like(psi)[None, :]
    crown_rows = (np.arange(nP)[:, None] <= BERET_CROWN_ROWS)
    # borde blando e irregular
    wob = 1 + 0.04 * np.sin(2 * psi + 0.7) + 0.022 * np.sin(3 * psi + 2.1) + 0.01 * np.sin(5 * psi + 0.4)
    R = R * (1 + (wob[None, :] - 1) * (R / 0.139))
    down = np.maximum(0, -np.sin(psi))[None, :]
    rimw = smoothstep(0.09, 0.139, R)
    H = H - 0.004 * rimw * down * crown_rows
    H = H + 0.0025 * np.sin(psi + 1.3)[None, :] * (1 - R / 0.139) * (np.arange(nP)[:, None] <= BERET_CROWN_ROWS - 1)
    # cuelga: se estira hacia abajo y se estrecha arriba, donde lo pellizca el gancho
    LX = R * np.cos(psi)[None, :]
    LY = R * np.sin(psi)[None, :] * (1 + 0.06 * down * (R / 0.139))
    LX = LX * (1 - 0.12 * smoothstep(0.06, 0.14, LY))
    # tienda: el brazo y la bola del gancho empujan la copa desde dentro
    hc = hook_centerline(hook_x, 60)
    t = np.linspace(0, 1, len(hc))
    pts = np.vstack([hc, hook_ball_center(hook_x)[None]])
    rads = np.concatenate([hook_radius(t), [BALL_R]])
    rel = pts - BERET_C
    hx, hy, hh = rel @ e1, rel @ e2, rel @ nn
    # arrugas radiales que bajan desde el punto de cuelgue
    gam = np.arctan2(LY - hy[-1], LX - hx[-1])
    rho = np.hypot(LY - hy[-1], LX - hx[-1])
    wr = np.cos(9 * gam + 0.8 + 1.2 * np.sin(2 * gam + 0.5)) * (0.7 + 0.3 * np.sin(3 * gam + 1.1))
    H = H + 0.007 * wr * smoothstep(0.03, 0.09, rho) * (1 - smoothstep(0.17, 0.27, rho)) * crown_rows
    inside = hh > 0.0
    lift = np.zeros_like(H)
    crown = crown_rows * np.ones_like(psi)[None, :]
    for k in np.nonzero(inside)[0]:
        need = hh[k] + rads[k] + 0.0045 - H
        ker = np.exp(-(((LX - hx[k]) ** 2 + (LY - hy[k]) ** 2) / 0.034 ** 2))
        lift = np.maximum(lift, need * ker)
    H = H + np.maximum(lift, 0) * crown
    P = BERET_C + LX[..., None] * e1 + LY[..., None] * e2 + H[..., None] * nn
    # nunca dentro de la pared ni de la tabla
    on_board = (P[..., 1] > RAIL_Y - RAIL_H / 2 - 0.002) & (np.abs(P[..., 0]) < RAIL_W / 2 + 0.002)
    P[..., 2] = np.maximum(P[..., 2], np.where(on_board, RAIL_D + 0.0015, 0.0025))
    V = P.reshape(-1, 3)
    C = seg + 1
    UV = np.stack([LX * 6 + 0.5, LY * 6 + 0.5], -1).reshape(-1, 2)
    faces = []
    for i in range(nP - 1):
        for j in range(seg):
            a, b, c, d = i * C + j, (i + 1) * C + j, (i + 1) * C + j + 1, i * C + j + 1
            if i == 0:
                faces.append((a, b, c))
            elif i == nP - 2:
                faces.append((a, b, d))
            else:
                faces.append((a, b, c, d))
    faces = orient(V, faces, seg + 3, nn)   # cara de la copa hacia fuera
    p = Part()
    p.add(V, UV, faces)
    # rabito (txertena) en el centro de la copa
    top = P[0, 0]
    L = 0.017
    tt = np.linspace(0, 1, 5)
    Cc = top[None, :] + (nn[None, :] * (tt * L)[:, None] - np.array([0, 1.0, 0])[None, :] * (0.0045 * tt ** 2)[:, None])
    Cc[0] -= nn * 0.002
    T = normalize(np.gradient(Cc, axis=0))
    A = np.tile(e1, (len(Cc), 1))
    B = normalize(np.cross(T, A))
    r = 0.0027 - 0.0009 * tt
    V2, UV2, F2, ring = tube(Cc, A, B, r, r, 6, 2.0, 2.0)
    base = p.add(V2, UV2, F2)
    tip = Cc[-1] + T[-1] * 0.0018
    tip_i = p.add(tip[None], [[0.5, 0.5]], [])
    last = (len(Cc) - 1) * 7
    fan = [(base + last + j, base + last + j + 1, tip_i) for j in range(6)]
    allV = np.vstack([V, V2, tip[None]])
    fan = orient(allV, fan, 0, T[-1])
    p.F += fan
    p.flat += [False] * len(fan)
    return p


# ---------------------------------------------------------------- bastón
STICK_BASE = np.array([-0.62, 0.0, 0.17])
STICK_SHAFT = 0.84
STICK_CROOK_R = 0.047
STICK_TAIL = 0.042
FERRULE_L = 0.032
STICK_KNOTS = (0.28, 0.51, 0.70)


def _stick_local():
    """Bastón en vertical (+Y), curva del puño hacia -X, base en el origen."""
    ys = np.array([0.0, 0.0035, FERRULE_L - 0.002, FERRULE_L + 0.002, 0.12, 0.22, 0.28, 0.36, 0.45, 0.51,
                   0.58, 0.66, 0.70, 0.76, STICK_SHAFT])
    shaft = np.stack([np.zeros_like(ys), ys, np.zeros_like(ys)], -1)
    a = np.linspace(0, np.pi, 13)[1:]
    arc = np.stack([-STICK_CROOK_R + STICK_CROOK_R * np.cos(a), STICK_SHAFT + STICK_CROOK_R * np.sin(a), 0 * a], -1)
    tail = np.array([[-2 * STICK_CROOK_R, STICK_SHAFT - STICK_TAIL * f, 0.0] for f in (0.5, 1.0)])
    C = np.vstack([shaft, arc, tail])
    s = arclen(C)
    ltot = s[-1]
    r = np.interp(s, [0, 0.0035, FERRULE_L, FERRULE_L + 0.002, STICK_SHAFT, s[len(ys) + 6], ltot],
                  [0.0102, 0.0116, 0.0116, 0.0106, 0.0130, 0.0127, 0.0117])
    for k in STICK_KNOTS:
        r = r + 0.0013 * np.exp(-((s - k) / 0.008) ** 2)
    return C, r, s, ltot


def stick_tex_marks():
    C, r, s, ltot = _stick_local()
    return FERRULE_L / ltot, [(k / ltot, u) for k, u in zip(STICK_KNOTS, (0.2, 0.65, 0.4))]


def build_stick():
    C, r, s, ltot = _stick_local()
    T = normalize(np.gradient(C, axis=0))
    A = np.tile([0.0, 0.0, 1.0], (len(C), 1))
    B = normalize(np.cross(T, A))
    sides = 10
    V, UV, F, ring = tube(C, A, B, r, r, sides, 1.0, 1.0)
    UV[:, 0] = np.tile(np.linspace(0, 1, sides + 1), len(C))
    UV[:, 1] = np.repeat(s / ltot, sides + 1)
    p = Part()
    base = p.add(V, UV, F)
    # tapa inferior y punta redonda del puño
    bot = np.array([0.0, 0.0, 0.0])
    tipc = C[-1] + T[-1] * 0.008
    ib = p.add(bot[None], [[0.5, 0.0]], [])
    it = p.add(tipc[None], [[0.5, 1.0]], [])
    Vall = np.vstack([V, bot[None], tipc[None]])
    fb = [(base + j + 1, base + j, ib) for j in range(sides)]
    fb = orient(Vall, fb, 0, -T[0])
    last = (len(C) - 1) * (sides + 1)
    ft = [(base + last + j, base + last + j + 1, it) for j in range(sides)]
    ft = orient(Vall, ft, 0, T[-1])
    p.F += fb + ft
    p.flat += [False] * (len(fb) + len(ft))
    # apoyado contra la pared: girar sobre X hasta que el puño toque la pared
    Vl, UVl = p.arrays()

    def place(theta):
        c, s_ = np.cos(theta), np.sin(theta)
        Rm = np.array([[1, 0, 0], [0, c, s_], [0, -s_, c]])   # +Y -> (0, cos, -sin)
        W = Vl @ Rm.T
        W = W + (STICK_BASE - np.array([0.0, W[:, 1].min(), 0.0]))
        return W

    lo, hi = 0.0, 0.5
    for _ in range(50):
        mid = 0.5 * (lo + hi)
        if place(mid)[:, 2].min() > 0.0015:
            lo = mid
        else:
            hi = mid
    W = place(lo)
    q = Part()
    q.add(W, UVl, p.F)
    contact = W[np.argmin(W[:, 1])]
    return q, contact, np.degrees(lo)
