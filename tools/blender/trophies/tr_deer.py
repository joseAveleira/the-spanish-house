# Ciervo ibérico (Cervus elaphus hispanicus) de busto ("de hombros") sobre escudo de nogal.
# Cabeza y cuello por SDF (sdf.py) -> malla diezmada; cuernas de 11 puntas (6 + 5) en tubos;
# ojos de cristal como casquetes; escudo con bisel tallado (tr_plaque).
# Ejes glTF: origen en el centro de la cara trasera del escudo (plano de la pared), +Z sale de
# la pared, Y arriba. Coordenadas locales de la cabeza: x izquierda del animal (= +X), y arriba,
# z hacia el morro; origen entre los dos ojos.
import math

import numpy as np

import sdf as S
import tr_antler as A
import tr_plaque as PL
import tr_util as U

D = math.radians
NAME = 'deer_head'

# --- escudo
PLAQUE_W, PLAQUE_H, PLAQUE_T, PLAQUE_BEVEL = 0.40, 0.55, 0.034, 0.020
Z_FRONT = PLAQUE_T

# --- postura de la cabeza (cabeceo hacia abajo, giro y alabeo pequeños)
PITCH = D(32.0)
YAW = D(0.0)
ROLL = D(0.0)
HEAD_ORIGIN = np.array([0.0, 0.150, 0.319])
R_HEAD = U.rot((0, 1, 0), YAW) @ U.rot((1, 0, 0), PITCH) @ U.rot((0, 0, 1), ROLL)
H = S.Frame(R_HEAD, HEAD_ORIGIN)

# --- puntos de referencia (locales)
EYE_C = {s: np.array([s * 0.0640, 0.0085, 0.0]) for s in (-1, 1)}
EYE_N = {s: U.normalize(np.array([s * 0.74, 0.08, 0.67])) for s in (-1, 1)}
EYE_A = (0.0210, 0.0145, 0.0105)      # semiejes del ojo de cristal (largo, alto, cúpula)
PEDICLE = {s: np.array([s * 0.050, 0.083, -0.036]) for s in (-1, 1)}
EAR_BASE = {s: np.array([s * 0.050, 0.052, -0.078]) for s in (-1, 1)}
NOSE_TIP = np.array([0.0, -0.032, 0.292])
TRI_BUDGET = 7000
HEAD_TRIS = 4100


def w(q):
    """Local de la cabeza -> objeto."""
    return H.p(q)


def wd(d):
    return R_HEAD @ np.asarray(d, np.float64)


def ld(dw):
    """Dirección del objeto -> local de la cabeza."""
    return R_HEAD.T @ np.asarray(dw, np.float64)


def eye_frame(s):
    n = EYE_N[s]
    up = np.array([0.0, 1.0, 0.0])
    u = U.normalize(np.cross(up, n)) * s          # hacia el morro, aprox.
    if u[2] < 0:
        u = -u
    v = np.cross(n, u)
    if v[1] < 0:
        v = -v
    return u, v, n


# ------------------------------------------------------------------ campo de distancia


def _noise_field(fn):
    """Adapta una función de puntos (N,3) a la evaluación por rejilla de sdf.py."""
    def f(X, Y, Z):
        Xb, Yb, Zb = np.broadcast_arrays(X, Y, Z)
        P = np.stack([Xb.ravel(), Yb.ravel(), Zb.ravel()], 1).astype(np.float64)
        return fn(P).reshape(Xb.shape).astype(np.float32)
    return f


def surface_point(G, start, d, step=0.0008, maxd=0.12):
    """Marcha desde un punto interior en la dirección d hasta cruzar la superficie del campo."""
    d = U.normalize(np.asarray(d, np.float64))
    p = np.asarray(start, np.float64)
    prev = float(G.sample(p[None])[0])
    t = 0.0
    while t < maxd:
        t += step
        q = p + d * t
        val = float(G.sample(q[None])[0])
        if prev < 0 <= val:
            a = prev / (prev - val)
            return p + d * (t - step + a * step)
        prev = val
    return p + d * t


def neck_spine():
    a = np.array([0.0, -0.020, -0.020])
    b = w((0.0, -0.050, -0.080))
    c = (a + b) / 2 + np.array([0.0, 0.020, -0.010])
    t = np.linspace(0, 1, 9)[:, None]
    return (1 - t) ** 2 * a + 2 * (1 - t) * t * c + t * t * b


def sculpt(res=0.0018):
    lo = (-0.235, -0.255, Z_FRONT - 0.012)
    hi = (0.235, 0.345, 0.585)
    G = S.Grid(lo, hi, res, far=0.03)
    reg = {}
    # ---------------- cráneo y cara (locales)
    G.add(H.ell((0, 0.020, -0.045), (0.066, 0.058, 0.070)))                          # cráneo
    G.add(H.ell((0, 0.036, 0.022), (0.062, 0.036, 0.080)), k=0.030)                  # frente
    G.add(H.ell((0, -0.008, 0.102), (0.052, 0.056, 0.090)), k=0.035)                 # caña nasal
    G.add(H.ell((0, -0.027, 0.192), (0.042, 0.051, 0.070)), k=0.030)
    G.add(H.ell((0, -0.042, 0.250), (0.037, 0.041, 0.040)), k=0.022)                 # morro
    for s in (-1, 1):
        G.add(H.ell((s * 0.047, -0.062, -0.010), (0.031, 0.050, 0.068), S.rx(D(-14))), k=0.028)  # maseteros
        G.add(H.ell((s * 0.035, -0.048, 0.110), (0.023, 0.035, 0.065)), k=0.030)     # carrillo
        G.add(H.ell((s * 0.057, 0.006, 0.002), (0.030, 0.027, 0.031)), k=0.016)       # órbita
        G.add(H.ell((s * 0.057, 0.034, 0.006), (0.026, 0.011, 0.031)), k=0.012)       # ceja
        G.add(H.cone((s * 0.040, 0.050, -0.028), PEDICLE[s] - np.array([0, 0.002, 0]), 0.018, 0.0175), k=0.012)  # pivote
    G.add(H.ell((0, -0.104, -0.012), (0.052, 0.044, 0.074)), k=0.030)                # mandíbula
    G.add(H.ell((0, -0.090, 0.118), (0.036, 0.028, 0.096)), k=0.030)
    G.add(H.ell((0, -0.088, 0.215), (0.030, 0.022, 0.044)), k=0.020)
    G.add(H.ell((0, -0.090, 0.258), (0.021, 0.012, 0.019)), k=0.010)                 # labio inferior (encogido)
    # ---------------- cuello y busto (objeto)
    sp = neck_spine()
    rx_ = np.linspace(0.112, 0.078, len(sp))
    ry_ = np.linspace(0.150, 0.100, len(sp))
    for i in range(len(sp)):
        tg = U.normalize(sp[min(i + 1, len(sp) - 1)] - sp[max(i - 1, 0)])
        up = U.normalize(np.array([0, 1.0, 0]) - tg * tg[1])
        R = np.stack([np.cross(up, tg), up, tg], 1)
        G.add(S.Ellipsoid(sp[i], (rx_[i], ry_[i], 0.060), R), k=0.040)
    G.add(S.Ellipsoid((0, -0.040, Z_FRONT + 0.008), (0.122, 0.160, 0.048)), k=0.050)  # hombros
    # melena: bultos bajo el cuello con mechones (desplazamiento estirado hacia abajo)
    def locks(P):
        q = P / np.array([0.016, 0.060, 0.014])
        return -0.013 * (U.fbm3(q, 2, seed=5) - 0.45)
    for t, rr in ((0.15, 0.072), (0.32, 0.072), (0.50, 0.068), (0.68, 0.060)):
        c = sp[int(t * (len(sp) - 1))] + np.array([0.0, -0.090 + 0.045 * t, 0.030 * (1 - t)])
        e = S.Ellipsoid(c, (rr * 0.95, rr, rr * 1.05))
        lo_, hi_ = e.bounds()
        G.add(S.Disp(e, _noise_field(locks), 0.014), k=0.030)
    reg['spine'] = sp
    # ---------------- orejas
    reg['ears'] = {}
    for s in (-1, 1):
        ax = U.normalize(ld(np.array([s * 0.76, 0.52, -0.38])))
        cup = ld(np.array([s * 0.85, 0.05, 0.52]))
        cup = U.normalize(cup - ax * np.dot(cup, ax))
        wid = np.cross(cup, ax)
        Re = np.stack([ax, wid, cup], 1)                 # columnas: u (largo), v (ancho), w (concavidad)
        Fe = S.Frame(R_HEAD @ Re, w(EAR_BASE[s]))
        G.add(Fe.cone((-0.020, 0, -0.004), (0.034, 0, 0.0), 0.020, 0.016), k=0.016)
        G.add(Fe.ell((0.072, 0, 0.0), (0.074, 0.039, 0.011)), k=0.012)
        G.add(Fe.ell((0.125, 0, 0.001), (0.052, 0.024, 0.009)), k=0.020)
        G.cut(Fe.ell((0.080, 0, 0.0058), (0.064, 0.031, 0.0105)), k=0.003)
        G.cut(Fe.ell((0.128, 0, 0.0058), (0.040, 0.016, 0.0085)), k=0.004)
        reg['ears'][s] = Fe
    # ---------------- ojos: cuenca almendrada y párpados (sobre la superficie real)
    reg['eyes'] = {}
    for s in (-1, 1):
        u, v, n = eye_frame(s)
        nw = wd(n)
        Cl = surface_point(G, w(EYE_C[s]), nw) - nw * 0.0012
        Fe = S.Frame(R_HEAD @ np.stack([u, v, n], 1), Cl)
        G.cut(Fe.ell((0, 0, -0.002), (EYE_A[0] - 0.0010, EYE_A[1] - 0.0010, 0.013)), k=0.0020)
        t = np.linspace(0, 2 * np.pi, 21)
        rim = np.stack([(EYE_A[0] + 0.0004) * np.cos(t), (EYE_A[1] + 0.0004) * np.sin(t),
                        0.0006 - 0.0016 * np.cos(t) ** 2], 1)
        G.add(Fe.chain(rim, [0.0022] * len(t)), k=0.0016)
        reg['eyes'][s] = (Cl, R_HEAD @ u, R_HEAD @ v, nw)
        # lagrimal (glándula preorbital): ranura oscura delante y debajo del ojo
        gs = surface_point(G, w((s * 0.020, -0.012, 0.046)), wd(U.normalize((s * 1.0, -0.15, 0.25))))
        gd = wd(U.normalize(np.array([s * -0.15, -0.48, 0.86])))
        G.cut(S.Cone(gs - gd * 0.012, gs + gd * 0.012, 0.0036, 0.0022), k=0.004)
        reg.setdefault('gland', {})[s] = (gs, gd)
    # ---------------- morro: ollares y boca
    reg['nostrils'] = {}
    for s in (-1, 1):
        c = surface_point(G, w((s * 0.010, -0.036, 0.235)), wd(U.normalize((s * 0.30, 0.05, 1.0))))
        a = c + wd((s * -0.006, 0.008, 0.0))
        b = c + wd((s * 0.007, -0.010, -0.004))
        nn = U.normalize(np.cross(b - a, wd((0, 0, 1))))
        G.cut(S.Squash(S.Cone(a, b, 0.0050, 0.0036), (a + b) / 2, nn, 0.50), k=0.003)
        reg['nostrils'][s] = (a, b)
    mouth = []
    for s in (-1, 1):
        pts = []
        for (y, z) in ((-0.080, 0.183), (-0.081, 0.212), (-0.082, 0.238), (-0.082, 0.259)):
            pts.append(surface_point(G, w((0.0, y, z)), wd((s * 1.0, 0.0, 0.0))) - wd((s * 0.0010, 0, 0)))
        pts.append(surface_point(G, w((0.0, -0.082, 0.228)), wd((0, -0.05, 1.0))) - wd((0, 0, 0.0010)))
        mouth.append(pts)
        G.cut(S.chain(pts, [0.0024, 0.0026, 0.0026, 0.0025, 0.0024]), k=0.0015)
    reg['mouth'] = mouth
    reg['nose'] = w(NOSE_TIP)
    # ---------------- detrás del escudo no hay nada
    G.clip_halfspace(2, Z_FRONT - 0.006, keep_above=True)
    return G, reg


# ------------------------------------------------------------------ piezas explícitas


def eyes_mesh(reg):
    """Ojos de cristal: media elipsoide (EYE_A) sobre el plano de los párpados, con faldón oculto."""
    mb = U.MeshB()
    for s in (-1, 1):
        Cl, uw, vw, nw = reg['eyes'][s]
        a, b, c = EYE_A
        rings = [(-0.25, 1.0), (0.0, 1.0), (0.45, 0.0), (0.80, 0.0), (1.0, 0.0)]
        sides = 10
        pts, uvs = [], []
        for i, (h, _) in enumerate(rings):
            if h >= 1.0:
                pts.append(Cl + nw * c)
                uvs.append((0.0, 0.0))
                continue
            rr = math.sqrt(max(1 - max(h, 0.0) ** 2, 0.0))
            for k in range(sides):
                ph = 2 * np.pi * k / sides
                pts.append(Cl + nw * (c * h) + (uw * a * math.cos(ph) + vw * b * math.sin(ph)) * rr)
                uvs.append((a * rr * math.cos(ph), b * rr * math.sin(ph)))
        ids = mb.verts(np.array(pts))
        uvs = np.array(uvs)
        nr = len(rings) - 1
        for r in range(nr - 1):
            for k in range(sides):
                k1 = (k + 1) % sides
                li = [r * sides + k, r * sides + k1, (r + 1) * sides + k1, (r + 1) * sides + k]
                mb.face(ids[li], uvs[li], 30)
        for k in range(sides):
            k1 = (k + 1) % sides
            li = [(nr - 1) * sides + k, (nr - 1) * sides + k1, len(pts) - 1]
            mb.face(ids[li], uvs[li], 30)
    cen = {s: reg['eyes'][s][0] - reg['eyes'][s][3] * 0.01 for s in (-1, 1)}
    mb.orient_from(0, lambda cc, nn: float(np.dot(nn, cc - cen[1 if cc[0] > 0 else -1])))
    return mb


def antlers(seed=11):
    rng = np.random.default_rng(seed)
    out = []
    mb = U.MeshB()
    for s in (1, -1):
        base = w(PEDICLE[s])
        jit = (lambda a: a + rng.normal(0, 0.006, 3)) if s < 0 else (lambda a: a)
        ctrl = [(0, 0, 0), (0.030, 0.090, -0.058), (0.082, 0.200, -0.118), (0.162, 0.315, -0.152),
                (0.262, 0.425, -0.160), (0.305, 0.515, -0.138), (0.290, 0.585, -0.098), (0.245, 0.636, -0.052)]
        ctrl = [np.array([s * c[0], c[1], c[2]]) for c in ctrl]
        ctrl = [ctrl[0]] + [jit(c) for c in ctrl[1:]]
        an = A.Antler(base, ctrl, 0.0260, 0.0180, 0.0125, sides=7, step=0.04)
        m = np.array([s, 1.0, 1.0])
        an.add_tine(0.045, np.array([0.10, 0.20, 1.0]) * m, np.array([0.05, 0.80, 0.62]) * m, 0.27 if s > 0 else 0.25,
                    0.0180, rng=rng, wiggle=0.004)                                      # luchadera
        if s > 0:
            an.add_tine(0.112, np.array([0.26, 0.30, 1.0]) * m, np.array([0.15, 0.85, 0.50]) * m, 0.19, 0.0150,
                        rng=rng, wiggle=0.004)                                          # contraluchadera
        an.add_tine(0.405 if s > 0 else 0.385, np.array([-0.08, 0.26, 1.0]) * m, np.array([-0.20, 0.82, 0.52]) * m,
                    0.22 if s > 0 else 0.20, 0.0145, rng=rng, wiggle=0.004)              # punta media
        an.add_tine(0.600, np.array([-0.32, 0.60, 0.74]) * m, np.array([-0.35, 0.92, 0.22]) * m,
                    0.14 if s > 0 else 0.15, 0.0120, sides=5, rng=rng, wiggle=0.003)    # corona
        an.add_tine(0.680, np.array([-0.52, 0.74, -0.32]) * m, np.array([-0.40, 0.90, -0.10]) * m,
                    0.12 if s > 0 else 0.09, 0.0105, sides=5, rng=rng, wiggle=0.003)
        mb.merge(an.finish(burr_R=0.0262, burr_r=0.0088, seed=seed + s))
        out.append(an)
    return mb, out


def plaque():
    mb, info = PL.shield_plaque(PLAQUE_W, PLAQUE_H, PLAQUE_T, PLAQUE_BEVEL)
    return mb, info


def points(ants):
    return sum(a.points for a in ants)


# ------------------------------------------------------------------ pintura


def _seg_dist(P, a, b):
    ab = b - a
    t = np.clip(((P - a) @ ab) / max(ab @ ab, 1e-12), 0, 1)
    return np.linalg.norm(P - (a + t[:, None] * ab), axis=1)


def paint(cv, sel, ctx):
    """Pelaje polvoriento de taxidermia de los años 50, cuernas, ojos y escudo."""
    import tr_paint as TP
    sm = U.smoothstep
    G, reg = ctx['G'], ctx['reg']
    tag = cv.tag
    # ---------------- escudo, cuernas, ojos
    TP.walnut(cv, sel & np.isin(tag, (TP.T_FRONT, TP.T_BEVEL, TP.T_SIDE)), seed=11)
    TP.antler(cv, sel & np.isin(tag, (TP.T_ANTLER, TP.T_BURR)), seed=12, base_col=(0.185, 0.128, 0.082))
    eyes = {s: (Cl, u, v, n, EYE_A[:2]) for s, (Cl, u, v, n) in reg['eyes'].items()}
    TP.glass_eye(cv, sel & (tag == TP.T_EYE), eyes, iris=(0.11, 0.058, 0.026), pupil=(0.60, 0.22))
    # ---------------- piel
    sk = sel & (tag == TP.T_DEER)
    if not sk.any():
        return
    P = cv.P[sk]
    n_f = TP.field_normals_ao(cv, sk, G, ao_d=(0.002, 0.004, 0.008, 0.016, 0.028))
    q = (P - HEAD_ORIGIN) @ R_HEAD                      # coordenadas locales de la cabeza
    nl = n_f @ R_HEAD
    head = sm(-0.130, -0.070, q[:, 2])
    # orejas (coordenadas de cada oreja)
    ear = np.zeros(len(P))
    ear_in = np.zeros(len(P))
    ear_ax = np.zeros((len(P), 3))
    ear_u = np.zeros(len(P))
    for s, Fe in reg['ears'].items():
        e = (P - Fe.t) @ Fe.R
        m = sm(0.004, 0.022, e[:, 0]) * (np.abs(e[:, 1]) < 0.05) * (np.abs(e[:, 2]) < 0.03)
        take = m > ear
        ear = np.where(take, m, ear)
        ear_in = np.where(take, sm(0.1, 0.5, n_f @ Fe.R[:, 2]), ear_in)
        ear_ax[take] = Fe.R[:, 0]
        ear_u = np.where(take, e[:, 0], ear_u)
    # cuello y melena
    sp = reg['spine']
    a, b = sp[0], sp[-1]
    tdir = U.normalize(b - a)
    up_n = U.normalize(np.cross(np.array([1.0, 0, 0]), tdir))
    tt = np.clip((P - a) @ tdir / np.linalg.norm(b - a), 0, 1)
    C = a + tt[:, None] * (b - a)
    rel = P - C
    ventral = -(rel @ up_n) / np.maximum(np.linalg.norm(rel, axis=1), 1e-6)
    mane = sm(0.15, 0.65, ventral) * (1 - head) + sm(-0.115, -0.150, q[:, 1]) * sm(-0.10, -0.03, q[:, 2]) * head
    mane = np.clip(mane, 0, 1) * (1 - ear)
    # ---------------- dirección del pelo
    d_head = np.stack([np.zeros(len(P)), -0.35 * sm(0.02, 0.065, np.abs(q[:, 0])), -np.ones(len(P))], 1)
    cw = np.array([0.0, 0.056, 0.030])
    rw = q - cw
    ww = np.exp(-(np.linalg.norm(rw, axis=1) / 0.030) ** 2)
    d_head = U.normalize(d_head * (1 - ww)[:, None] + U.normalize(rw) * ww[:, None])
    d_head = d_head @ R_HEAD.T
    d_neck = U.normalize(-tdir + np.array([0, -0.45, 0]))
    d = d_head * head[:, None] + d_neck * (1 - head)[:, None]
    d = U.normalize(d * (1 - mane)[:, None] + np.array([0.0, -1.0, -0.25]) * mane[:, None])
    d = U.normalize(d * (1 - ear)[:, None] + ear_ax * ear[:, None])
    D = TP.tangent_dir(n_f, d)
    tx = float(np.median(cv.texel[sk]))
    cell = max(0.0011, 1.10 * tx)
    L = 0.009 * head + 0.013 * (1 - head)
    L = L * (1 - mane) + 0.024 * mane
    L = L * (1 - ear) + 0.0045 * ear
    st, cl = TP.fur(cv, sk, D * L[:, None] / 0.010, 0.010, cell, seed=31)
    # ---------------- colores
    rng_n = U.fbm3(P * 18.0, 3, 33)
    body = np.array([0.385, 0.312, 0.240])
    hcol = np.array([0.425, 0.352, 0.272])
    base = U.mix(np.broadcast_to(body, (len(P), 3)), hcol, head) * (0.88 + 0.24 * rng_n)[:, None]
    nasal = head * sm(0.06, 0.12, q[:, 2]) * sm(-0.02, 0.02, q[:, 1]) * sm(0.03, 0.0, np.abs(q[:, 0]) - 0.015)
    base = U.mix(base, [0.25, 0.20, 0.155], nasal * 0.75)
    fore = head * np.exp(-((q[:, 1] - 0.060) / 0.022) ** 2) * sm(0.085, 0.0, np.abs(q[:, 2] - 0.0)) * sm(0.07, 0.03, np.abs(q[:, 0]))
    base = U.mix(base, [0.22, 0.165, 0.12], fore * 0.8)
    base = U.mix(base, [0.175, 0.130, 0.096], mane)
    chin = head * sm(-0.086, -0.097, q[:, 1]) * sm(0.13, 0.19, q[:, 2]) * sm(-0.2, -0.6, nl[:, 1])
    base = U.mix(base, [0.58, 0.535, 0.455], chin * 0.85)
    upl = head * sm(0.16, 0.22, q[:, 2]) * np.exp(-((q[:, 1] + 0.070) / 0.009) ** 2)
    base = U.mix(base, [0.43, 0.385, 0.33], upl * 0.35)
    base = U.mix(base, [0.40, 0.335, 0.265], ear * (1 - ear_in))
    rim = ear * sm(0.13, 0.17, ear_u)
    base = U.mix(base, [0.20, 0.165, 0.13], rim * 0.7)
    base = U.mix(base, [0.20, 0.165, 0.14], ear_in * ear)
    TP.fur_paint(cv, sk, base, st, cl, tip_col=np.array([0.52, 0.47, 0.40]), tip_amt=0.18, dark=0.40,
                 height=0.0007 + 0.0012 * mane)
    col = cv.col[sk]
    rough = cv.rough[sk]
    hgt = cv.height[sk]
    # pelos blancos largos dentro de la oreja
    wh = ear * ear_in * sm(0.72, 0.93, st) * sm(0.03, 0.08, ear_u)
    col = U.mix(col, [0.55, 0.52, 0.47], wh * 0.30)
    # párpados negros y anillo claro alrededor del ojo
    for s, (Cl, u, v, n) in reg['eyes'].items():
        dd = P - Cl
        r = np.sqrt((dd @ u / EYE_A[0]) ** 2 + (dd @ v / EYE_A[1]) ** 2)
        near = np.abs(dd @ n) < 0.02
        lid = sm(1.55, 1.08, r) * near
        ring = sm(1.5, 1.9, r) * sm(3.2, 2.2, r) * near
        col = U.mix(col, [0.43, 0.38, 0.31], ring * 0.55)
        col = U.mix(col, [0.030, 0.024, 0.020], lid)
        rough = np.where(lid > 0.5, 0.45, rough)
        hgt = hgt * (1 - lid)
        # lagrimal
        gs, gd = reg['gland'][s]
        dg = _seg_dist(P, gs - gd * 0.016, gs + gd * 0.016)
        gl = sm(0.0065, 0.0030, dg)
        col = U.mix(col, [0.050, 0.040, 0.034], gl)
        rough = np.where(gl > 0.5, 0.5, rough)
    # morro (rinario pintado y cuarteado), ollares y labios
    dn = np.linalg.norm(q - np.array([0.0, -0.038, 0.270]), axis=1)
    pad = head * sm(0.036, 0.027, dn) * sm(-0.078, -0.068, q[:, 1]) * sm(-0.3, 0.2, nl[:, 2])
    _, edge = U.voronoi3(P, 0.0035, 35)
    crack = sm(0.00035, 0.0001, edge) * pad
    col = U.mix(col, [0.080, 0.070, 0.066], pad)
    col = U.mix(col, [0.20, 0.18, 0.16], crack * 0.6)
    rough = rough * (1 - pad) + (0.42 + 0.3 * crack) * pad
    hgt = hgt * (1 - pad) - 0.00015 * crack
    for s, (na, nb) in reg['nostrils'].items():
        dno = _seg_dist(P, na, nb)
        no = sm(0.0062, 0.0035, dno)
        col = U.mix(col, [0.012, 0.010, 0.010], no)
    for pts in reg['mouth']:
        dm = np.full(len(P), 1e9)
        for i in range(len(pts) - 1):
            dm = np.minimum(dm, _seg_dist(P, pts[i], pts[i + 1]))
        lip = sm(0.0055, 0.0028, dm) * head
        col = U.mix(col, [0.045, 0.036, 0.030], lip)
        rough = rough * (1 - lip) + 0.5 * lip
        hgt = hgt * (1 - lip)
    # descolorido: algo desaturado y con polvo
    col = TP.desat(col, 0.15)
    cv.col[sk] = col
    cv.rough[sk] = rough
    cv.height[sk] = hgt
    TP.dust(cv, sk, 0.26, 37)
