# Jabalí (Sus scrofa) de cabeza sobre escudo: boca abierta gruñendo, colmillos curvos
# amarillentos, cresta de cerdas en la nuca, ojillos de cristal.
# Cabeza, mandíbula, lengua, dientes y orejas por SDF; colmillos y ojos explícitos.
# Ejes glTF: origen en el centro de la cara trasera del escudo, +Z sale de la pared, Y arriba.
# Locales de la cabeza: x izquierda del animal (= +X), y arriba, z hacia el morro; origen entre los ojos.
import math

import numpy as np

import sdf as S
import tr_antler as A
import tr_plaque as PL
import tr_util as U

D = math.radians
NAME = 'boar_head'

PLAQUE_W, PLAQUE_H, PLAQUE_T, PLAQUE_BEVEL = 0.38, 0.50, 0.030, 0.018
Z_FRONT = PLAQUE_T

PITCH = D(7.0)
R_HEAD = U.rot((1, 0, 0), PITCH)
HEAD_ORIGIN = np.array([0.0, 0.035, 0.192])
H = S.Frame(R_HEAD, HEAD_ORIGIN)
# mandíbula abierta: gira hacia abajo alrededor de la bisagra
HINGE = np.array([0.0, -0.062, -0.075])
JAW_OPEN = D(17.0)
R_JAW = R_HEAD @ U.rot((1, 0, 0), JAW_OPEN)
J = S.Frame(R_JAW, H.p(HINGE))

EYE_C = {s: np.array([s * 0.046, 0.020, 0.0]) for s in (-1, 1)}
EYE_N = {s: U.normalize(np.array([s * 0.80, 0.25, 0.55])) for s in (-1, 1)}
EYE_A = (0.0105, 0.0072, 0.0050)
DISC_Z = 0.258
TRI_BUDGET = 5000
HEAD_TRIS = 3500

TAG_TUSK = 40


def w(q):
    return H.p(q)


def wd(d):
    return R_HEAD @ np.asarray(d, np.float64)


def ld(dw):
    return R_HEAD.T @ np.asarray(dw, np.float64)


def jw(q):
    """Local de la mandíbula (como si estuviera cerrada, desde la bisagra) -> objeto."""
    return J.p(np.asarray(q, np.float64) - HINGE)


def _noise_field(fn):
    def f(X, Y, Z):
        Xb, Yb, Zb = np.broadcast_arrays(X, Y, Z)
        P = np.stack([Xb.ravel(), Yb.ravel(), Zb.ravel()], 1).astype(np.float64)
        return fn(P).reshape(Xb.shape).astype(np.float32)
    return f


def surface_point(G, start, d, step=0.0007, maxd=0.10):
    d = U.normalize(np.asarray(d, np.float64))
    p = np.asarray(start, np.float64)
    prev = float(G.sample(p[None])[0])
    t = 0.0
    while t < maxd:
        t += step
        val = float(G.sample((p + d * t)[None])[0])
        if prev < 0 <= val:
            a = prev / (prev - val)
            return p + d * (t - step + a * step)
        prev = val
    return p + d * t


def eye_frame(s):
    n = EYE_N[s]
    u = U.normalize(np.cross(np.array([0.0, 1.0, 0.0]), n)) * s
    if u[2] < 0:
        u = -u
    v = np.cross(n, u)
    if v[1] < 0:
        v = -v
    return u, v, n


def sculpt(res=0.0016):
    G = S.Grid((-0.175, -0.215, Z_FRONT - 0.010), (0.175, 0.245, 0.465), res, far=0.03)
    reg = {}
    # ---------------- cráneo, frente y jeta
    G.add(H.ell((0, 0.030, -0.075), (0.068, 0.072, 0.085)))
    G.add(H.ell((0, 0.030, 0.010), (0.060, 0.048, 0.100)), k=0.030)
    G.add(H.cone((0, -0.006, 0.040), (0, -0.034, 0.236), 0.056, 0.038), k=0.030)          # jeta
    G.add(H.ell((0, -0.024, 0.140), (0.045, 0.050, 0.105)), k=0.030)
    G.add(H.cone((0, -0.034, 0.232), (0, -0.036, DISC_Z + 0.02), 0.038, 0.036), k=0.012)  # disco
    G.cut(S.Box(w((0, -0.035, DISC_Z + 0.05)), (0.08, 0.08, 0.05), R_HEAD), k=0.004)      # disco plano
    for s in (-1, 1):
        G.add(H.ell((s * 0.056, -0.042, -0.040), (0.039, 0.054, 0.076)), k=0.030)          # carrillos
        G.add(H.ell((s * 0.034, -0.058, 0.115), (0.022, 0.024, 0.092)), k=0.020)           # belfos
        G.add(H.ell((s * 0.046, 0.026, 0.004), (0.022, 0.018, 0.024)), k=0.014)            # órbita
        G.add(H.ell((s * 0.044, 0.044, 0.010), (0.022, 0.009, 0.026)), k=0.010)            # ceja
        G.add(H.ell((s * 0.030, 0.010, 0.080), (0.012, 0.010, 0.050)), k=0.012)            # arruga del hocico
    # ---------------- mandíbula abierta, lengua y dientes
    G.add(S.Ellipsoid(jw((0, -0.090, 0.030)), (0.050, 0.036, 0.100), R_JAW), k=0.025)
    G.add(S.Ellipsoid(jw((0, -0.088, 0.140)), (0.032, 0.024, 0.055), R_JAW), k=0.020)
    G.add(S.Ellipsoid(jw((0, -0.084, 0.180)), (0.024, 0.018, 0.022), R_JAW), k=0.010)
    tongue = S.Ellipsoid(jw((0, -0.068, 0.085)), (0.024, 0.010, 0.070), R_JAW)
    G.add(tongue, k=0.006)
    teeth = []
    for i, x in enumerate((-0.015, -0.0055, 0.0055, 0.015)):
        a = jw((x, -0.074, 0.186))
        b = jw((x * 1.10, -0.069, 0.198))
        teeth.append(S.Cone(a, b, 0.0026, 0.0018))          # incisivos inferiores
    for i, x in enumerate((-0.012, 0.012)):
        a = w((x, -0.054, 0.222))
        b = w((x, -0.068, 0.226))
        teeth.append(S.Cone(a, b, 0.0035, 0.0026))          # incisivos superiores
    for s in (-1, 1):
        for k in range(3):
            z = 0.04 + 0.04 * k
            teeth.append(S.Ellipsoid(jw((s * 0.030, -0.066, z)), (0.006, 0.006, 0.012), R_JAW))   # muelas abajo
            teeth.append(S.Ellipsoid(w((s * 0.030, -0.072, z + 0.01)), (0.006, 0.006, 0.012), R_HEAD))  # muelas arriba
    G.add(teeth, k=0.002)
    reg['teeth'] = teeth
    reg['tongue'] = tongue
    # ---------------- cuello y cresta de cerdas
    a = np.array([0.0, 0.0, Z_FRONT - 0.01])
    b = w((0.0, -0.005, -0.120))
    sp = np.stack([a + (b - a) * t for t in np.linspace(0, 1, 5)], 0)
    for i, c in enumerate(sp):
        t = i / (len(sp) - 1)
        G.add(S.Ellipsoid(c, (0.110 - 0.022 * t, 0.134 - 0.018 * t, 0.060)), k=0.040)

    def locks(P):
        q = P / np.array([0.012, 0.045, 0.012])
        return -0.016 * (U.fbm3(q, 2, seed=9) - 0.42)
    for t in (0.0, 0.3, 0.6, 0.9):
        c = np.array([0.0, 0.110 + 0.030 * (1 - t), Z_FRONT + 0.02 + 0.10 * t])
        e = S.Ellipsoid(c, (0.050, 0.060, 0.060))
        G.add(S.Disp(e, _noise_field(locks), 0.018), k=0.030)
    for s in (-1, 1):           # cerdas largas en las mejillas (gorguera)
        e = S.Ellipsoid(w((s * 0.070, -0.075, -0.075)), (0.045, 0.060, 0.060))
        G.add(S.Disp(e, _noise_field(locks), 0.018), k=0.030)
    reg['spine'] = sp
    # ---------------- orejas tiesas y puntiagudas
    reg['ears'] = {}
    for s in (-1, 1):
        ax = U.normalize(ld(np.array([s * 0.55, 0.78, -0.30])))
        cup = ld(np.array([s * 0.55, 0.0, 0.85]))
        cup = U.normalize(cup - ax * np.dot(cup, ax))
        Re = np.stack([ax, np.cross(cup, ax), cup], 1)
        Fe = S.Frame(R_HEAD @ Re, w((s * 0.052, 0.072, -0.090)))
        G.add(Fe.cone((-0.015, 0, -0.004), (0.030, 0, 0.0), 0.020, 0.016), k=0.014)
        G.add(Fe.ell((0.045, 0, 0.0), (0.048, 0.032, 0.0105)), k=0.010)
        G.add(Fe.cone((0.050, 0, 0.0), (0.112, 0, 0.0015), 0.024, 0.003), k=0.010)
        G.cut(Fe.ell((0.055, 0, 0.0065), (0.040, 0.023, 0.0095)), k=0.003)
        reg['ears'][s] = Fe
    # ---------------- ojillos hundidos
    reg['eyes'] = {}
    for s in (-1, 1):
        u, v, n = eye_frame(s)
        nw = wd(n)
        Cl = surface_point(G, w(EYE_C[s]), nw) - nw * 0.0008
        Fe = S.Frame(R_HEAD @ np.stack([u, v, n], 1), Cl)
        G.cut(Fe.ell((0, 0, -0.002), (EYE_A[0] - 0.0007, EYE_A[1] - 0.0007, 0.009)), k=0.0015)
        t = np.linspace(0, 2 * np.pi, 17)
        rim = np.stack([(EYE_A[0] + 0.0003) * np.cos(t), (EYE_A[1] + 0.0003) * np.sin(t), 0.0004 + 0 * t], 1)
        G.add(Fe.chain(rim, [0.0017] * len(t)), k=0.0014)
        reg['eyes'][s] = (Cl, R_HEAD @ u, R_HEAD @ v, nw)
    # ---------------- ollares en el disco
    reg['nostrils'] = {}
    for s in (-1, 1):
        c = w((s * 0.0125, -0.036, DISC_Z + 0.002))
        e = S.Ellipsoid(c, (0.0058, 0.0080, 0.012), R_HEAD @ U.rot((0, 0, 1), s * D(-12)))
        G.cut(e, k=0.002)
        reg['nostrils'][s] = c
    reg['disc'] = w((0, -0.035, DISC_Z))
    G.clip_halfspace(2, Z_FRONT - 0.006, keep_above=True)
    return G, reg


def tusks():
    """Colmillos: navajas (abajo, salen hacia arriba y afuera) y amoladeras (arriba)."""
    mb = U.MeshB()
    out = []
    for s in (-1, 1):
        # navaja inferior: arco desde la encía hacia arriba, afuera y atrás
        base = jw((s * 0.030, -0.078, 0.135))
        p = [base, base + wd((s * 0.012, 0.025, 0.010)), base + wd((s * 0.028, 0.052, 0.004)),
             base + wd((s * 0.040, 0.070, -0.016)), base + wd((s * 0.044, 0.078, -0.040))]
        P = U.resample(U.catmull(np.array(p), 60), 9)
        R = A.taper(len(P), 0.0110, 0.0018, 0.9)
        m = U.grid_faces_tube(P, R, 6, TAG_TUSK, tip=True, phase=0.1)
        mb.merge(m)
        out.append((P, R))
        # amoladera superior
        base = w((s * 0.034, -0.070, 0.132))
        p = [base, base + wd((s * 0.010, -0.002, 0.012)), base + wd((s * 0.022, 0.010, 0.012)),
             base + wd((s * 0.028, 0.024, 0.000))]
        P = U.resample(U.catmull(np.array(p), 40), 6)
        R = A.taper(len(P), 0.0072, 0.0018, 0.9)
        mb.merge(U.grid_faces_tube(P, R, 6, TAG_TUSK, tip=True, phase=0.3))
        out.append((P, R))
    return mb, out


def eyes_mesh(reg):
    mb = U.MeshB()
    for s in (-1, 1):
        Cl, uw, vw, nw = reg['eyes'][s]
        a, b, c = EYE_A
        rings = [-0.30, 0.0, 0.5, 1.0]
        sides = 8
        pts, uvs = [], []
        for h in rings:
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
    cen = {s: reg['eyes'][s][0] - reg['eyes'][s][3] * 0.006 for s in (-1, 1)}
    mb.orient_from(0, lambda cc, nn: float(np.dot(nn, cc - cen[1 if cc[0] > 0 else -1])))
    return mb


def extra_parts(reg):
    return {'eyes': (eyes_mesh(reg), 'eye'), 'tusks': (tusks()[0], 'tusk')}


def plaque():
    return PL.shield_plaque(PLAQUE_W, PLAQUE_H, PLAQUE_T, PLAQUE_BEVEL)


# ------------------------------------------------------------------ pintura


def paint(cv, sel, ctx):
    """Cerdas negruzcas canosas, jeta y disco de piel, boca rosada, colmillos amarillentos."""
    import tr_paint as TP
    sm = U.smoothstep
    G, reg = ctx['G'], ctx['reg']
    tag = cv.tag
    TP.walnut(cv, sel & np.isin(tag, (TP.T_FRONT, TP.T_BEVEL, TP.T_SIDE)), seed=21, dark=0.95)
    eyes = {s: (Cl, u, v, n, EYE_A[:2]) for s, (Cl, u, v, n) in reg['eyes'].items()}
    TP.glass_eye(cv, sel & (tag == TP.T_EYE), eyes, iris=(0.20, 0.095, 0.025), pupil=(0.42, 0.40))
    # colmillos: marfil amarillento, más oscuro en la base y blanco en la punta
    tk = sel & (tag == TAG_TUSK)
    if tk.any():
        Pt = cv.P[tk]
        s_, dt = cv.ex[tk, 0], cv.ex[tk, 1]
        fr = s_ / np.maximum(s_ + dt, 1e-6)
        n = U.fbm3(np.stack([Pt[:, 0] * 900, Pt[:, 1] * 120, Pt[:, 2] * 900], 1), 3, 22)
        col = U.mix(np.broadcast_to([0.42, 0.31, 0.17], (len(Pt), 3)), [0.74, 0.64, 0.43], sm(0.0, 0.45, fr))
        col = U.mix(col, [0.86, 0.82, 0.70], sm(0.65, 1.0, fr))
        col = col * (0.9 + 0.2 * n)[:, None]
        cv.col[tk] = col
        cv.rough[tk] = 0.38 - 0.14 * sm(0.6, 1.0, fr)
        cv.height[tk] = 0.00006 * (n - 0.5)
    sk = sel & (tag == TP.T_BOAR)
    if not sk.any():
        return
    P = cv.P[sk]
    n_f = TP.field_normals_ao(cv, sk, G, ao_d=(0.002, 0.004, 0.008, 0.015, 0.025))
    q = (P - HEAD_ORIGIN) @ R_HEAD
    # zonas
    disc_n = R_HEAD @ np.array([0, 0, 1.0])
    disc = sm(DISC_Z - 0.010, DISC_Z - 0.003, q[:, 2]) * sm(0.6, 0.85, n_f @ disc_n)
    disc = np.maximum(disc, sm(DISC_Z - 0.004, DISC_Z + 0.002, q[:, 2]))
    snout = sm(0.10, 0.20, q[:, 2]) * (1 - disc)
    # interior de la boca (encías, paladar, lengua, dientes): superficies que se miran entre sí
    box = (np.abs(q[:, 0]) < 0.050) & (q[:, 1] < -0.045) & (q[:, 2] > -0.05) & (q[:, 2] < 0.235)
    inner = np.zeros(len(P), bool)
    idx = np.nonzero(box)[0]
    if len(idx):
        inner[idx] = TP.inside_facing(G, P[idx], n_f[idx], 0.045, 10)
    teeth_d = np.min(np.stack([t.eval(P[:, 0], P[:, 1], P[:, 2]) for t in reg['teeth']], 0), 0)
    tooth = sm(0.0012, 0.0003, teeth_d)
    tongue = sm(0.0015, 0.0004, reg['tongue'].eval(P[:, 0], P[:, 1], P[:, 2])) * inner
    ears = np.zeros(len(P))
    ear_ax = np.zeros((len(P), 3))
    ear_in = np.zeros(len(P))
    for s, Fe in reg['ears'].items():
        e = (P - Fe.t) @ Fe.R
        m = sm(0.0, 0.02, e[:, 0]) * (np.abs(e[:, 1]) < 0.04) * (np.abs(e[:, 2]) < 0.025)
        take = m > ears
        ears = np.where(take, m, ears)
        ear_ax[take] = Fe.R[:, 0]
        ear_in = np.where(take, sm(0.1, 0.5, n_f @ Fe.R[:, 2]), ear_in)
    crest = sm(0.09, 0.13, P[:, 1]) * sm(0.16, 0.10, P[:, 2])
    ruff = np.zeros(len(P))
    for s in (-1, 1):
        ruff = np.maximum(ruff, np.exp(-np.sum(((P - w((s * 0.070, -0.075, -0.075))) / np.array([0.05, 0.065, 0.065])) ** 2, 1)))
    # dirección de las cerdas: del morro hacia atrás; cresta hacia arriba y atrás; gorguera hacia abajo
    d = np.tile(R_HEAD @ np.array([0, -0.15, -1.0]), (len(P), 1))
    d = U.normalize(d * (1 - crest)[:, None] + np.array([0, 0.55, -1.0]) * crest[:, None])
    d = U.normalize(d * (1 - ruff)[:, None] + np.array([0, -1.0, -0.3]) * ruff[:, None])
    d = U.normalize(d * (1 - ears)[:, None] + ear_ax * ears[:, None])
    D = TP.tangent_dir(n_f, d)
    tx = float(np.median(cv.texel[sk]))
    L = 0.010 + 0.012 * crest + 0.010 * ruff - 0.006 * snout - 0.005 * ears
    st, cl = TP.fur(cv, sk, D * L[:, None] / 0.012, 0.012, max(0.0014, 1.35 * tx), seed=41)
    gr = U.fbm3(P * 22.0, 3, 43)
    base = U.mix(np.broadcast_to([0.100, 0.085, 0.072], (len(P), 3)), [0.170, 0.140, 0.110], gr)
    base = U.mix(base, [0.25, 0.215, 0.18], ruff * 0.65)                      # gorguera canosa
    base = U.mix(base, [0.20, 0.165, 0.135], snout * 0.6)
    base = U.mix(base, [0.060, 0.050, 0.045], crest * 0.6)
    TP.fur_paint(cv, sk, base, st, cl, tip_col=np.array([0.34, 0.295, 0.24]), tip_amt=0.55, dark=0.45,
                 height=0.0011 + 0.0012 * crest, rough=0.80)
    col, rough, hgt = cv.col[sk], cv.rough[sk], cv.height[sk]
    # disco del hocico: piel gris rosácea, algo brillante (pintura vieja), ollares negros
    _, edge = U.voronoi3(P, 0.003, 44)
    col = U.mix(col, [0.165, 0.128, 0.118], disc)
    col = U.mix(col, [0.07, 0.055, 0.050], sm(0.0005, 0.0001, edge) * disc * 0.8)
    for s, c in reg['nostrils'].items():
        dno = np.linalg.norm((P - c) / np.array([1.0, 1.25, 1.0]), axis=1)
        col = U.mix(col, [0.012, 0.010, 0.010], sm(0.0085, 0.0055, dno))
    rough = rough * (1 - disc) + 0.88 * disc        # cuero mate: con menos, el disco plano brilla como un tapón
    hgt = hgt * (1 - disc) - 0.00025 * sm(0.0005, 0.0001, edge) * disc
    # boca
    gum = inner & (tooth < 0.5)
    col = np.where(gum[:, None], U.mix(np.broadcast_to([0.40, 0.17, 0.15], (len(P), 3)), [0.22, 0.08, 0.07],
                                       U.fbm3(P * 200, 2, 45)), col)
    col = U.mix(col, [0.50, 0.23, 0.21], tongue)
    col = U.mix(col, [0.73, 0.65, 0.47], tooth)
    rough = np.where(inner, 0.34, rough)
    rough = rough * (1 - tooth) + 0.30 * tooth
    hgt = np.where(inner | (tooth > 0.5), 0.0, hgt)
    # labios oscuros justo en el borde con la boca (texels de piel pegados al interior)
    edge_lip = TP.inside_facing(G, P, n_f, 0.012, 4) & ~inner & box
    col = U.mix(col, [0.06, 0.045, 0.04], edge_lip * 0.8)
    # orejas: dentro algo más claro y con pelos
    col = U.mix(col, [0.20, 0.16, 0.14], ears * ear_in * 0.6)
    # párpados
    for s, (Cl, u, v, n) in reg['eyes'].items():
        dd = P - Cl
        r = np.sqrt((dd @ u / EYE_A[0]) ** 2 + (dd @ v / EYE_A[1]) ** 2)
        lid = sm(1.7, 1.1, r) * (np.abs(dd @ n) < 0.012)
        col = U.mix(col, [0.025, 0.02, 0.018], lid)
        rough = np.where(lid > 0.5, 0.5, rough)
    col = TP.desat(col, 0.10)
    cv.col[sk], cv.rough[sk], cv.height[sk] = col, rough, hgt
    TP.dust(cv, sk, 0.24, 47)
