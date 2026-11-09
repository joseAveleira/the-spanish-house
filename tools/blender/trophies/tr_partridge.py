# Perdiz roja (Alectoris rufa) disecada, de pie y alerta sobre una peana torneada.
# Cuerpo, cabeza, pico, cola y alas por SDF; patas rojas, ojos y peana explícitos.
# Ejes glTF: origen en el centro de la base de la peana (suelo), mira hacia +Z, Y arriba.
import math

import numpy as np

import sdf as S
import tr_plaque as PL
import tr_util as U

D = math.radians
NAME = 'partridge'

TOP = 0.066                      # altura de la tapa de la peana (donde apoyan las patas)
TRI_BUDGET = 2000
BODY_TRIS = 1120
TAG_LEG, TAG_EYE = 72, 30
STAND_PROFILE = [(0.064, 0.000), (0.066, 0.005), (0.065, 0.012), (0.058, 0.019), (0.061, 0.028),
                 (0.049, 0.042), (0.047, 0.053), (0.052, 0.061), (0.048, TOP)]
EYE_C = {s: np.array([s * 0.0185, TOP + 0.1985, 0.0905]) for s in (-1, 1)}
EYE_N = {s: U.normalize(np.array([s * 0.92, 0.10, 0.36])) for s in (-1, 1)}
EYE_R = 0.0042


def sculpt(res=0.0009):
    y0 = TOP
    G = S.Grid((-0.075, y0 + 0.030, -0.205), (0.075, y0 + 0.225, 0.150), res, far=0.02)
    reg = {}
    Rb = S.rx(D(-24))                     # el cuerpo levanta el pecho
    G.add(S.Ellipsoid((0, y0 + 0.100, -0.012), (0.060, 0.064, 0.094), Rb))                  # cuerpo
    G.add(S.Ellipsoid((0, y0 + 0.110, 0.048), (0.056, 0.060, 0.056)), k=0.025)               # pecho
    G.add(S.Ellipsoid((0, y0 + 0.070, 0.002), (0.050, 0.040, 0.080)), k=0.025)               # vientre
    G.add(S.Cone((0, y0 + 0.142, 0.056), (0, y0 + 0.185, 0.076), 0.032, 0.022), k=0.016)     # cuello
    G.add(S.Ellipsoid((0, y0 + 0.197, 0.086), (0.0230, 0.0240, 0.0300), S.rx(D(8))), k=0.012)  # cabeza
    # pico: mandíbula superior curvada y la inferior
    up = [(0, y0 + 0.199, 0.108), (0, y0 + 0.197, 0.118), (0, y0 + 0.192, 0.126), (0, y0 + 0.186, 0.130)]
    G.add(S.chain(up, [0.0062, 0.0046, 0.0030, 0.0012]), k=0.004)
    G.add(S.chain([(0, y0 + 0.191, 0.108), (0, y0 + 0.189, 0.121)], [0.0045, 0.0022]), k=0.003)
    reg['beak'] = (np.array(up), np.array([(0, y0 + 0.191, 0.108), (0, y0 + 0.189, 0.121)]))
    # cola corta, algo caída
    G.add(S.Ellipsoid((0, y0 + 0.086, -0.118), (0.036, 0.011, 0.055), S.rx(D(-22))), k=0.016)
    # alas plegadas y puntas de las primarias sobre la cola
    for s in (-1, 1):
        G.add(S.Ellipsoid((s * 0.047, y0 + 0.108, -0.030), (0.020, 0.048, 0.090), S.rx(D(-14)) @ S.ry(s * D(5))), k=0.010)
        G.add(S.Ellipsoid((s * 0.032, y0 + 0.096, -0.105), (0.016, 0.020, 0.048), S.rx(D(-18))), k=0.010)
    # muslos (plumas) donde entran las patas
    for s in (-1, 1):
        G.add(S.Ellipsoid((s * 0.026, y0 + 0.055, 0.004), (0.017, 0.022, 0.020)), k=0.012)
    # ojos: pequeña cuenca
    reg['eyes'] = {}
    for s in (-1, 1):
        c = EYE_C[s]
        G.cut(S.Sphere(c, EYE_R * 0.92), k=0.0012)
        reg['eyes'][s] = (c, EYE_N[s])
    G.clip_halfspace(1, y0 + 0.034, keep_above=True)
    return G, reg


def legs():
    """Tarsos rojos y dedos (3 delante, 1 detrás) apoyados en la tapa de la peana."""
    mb = U.MeshB()
    for s in (-1, 1):
        foot = np.array([s * 0.021, TOP + 0.0035, 0.012])
        knee = np.array([s * 0.024, TOP + 0.047, 0.002])
        top = np.array([s * 0.025, TOP + 0.062, 0.000])
        P = U.resample(np.array([foot, knee, top]), 4)
        mb.merge(U.grid_faces_tube(P, np.linspace(0.0038, 0.0044, 4), 5, TAG_LEG, tip=False))
        for ang, L in ((-28, 0.034), (0, 0.040), (28, 0.034), (180, 0.016)):
            d = np.array([math.sin(D(ang + s * 6)), 0.0, math.cos(D(ang + s * 6))])
            pts = np.array([foot, foot + d * L * 0.6 + np.array([0, -0.0010, 0]), foot + d * L + np.array([0, -0.0012, 0])])
            mb.merge(U.grid_faces_tube(U.resample(pts, 3), [0.0021, 0.0016, 0.0010], 4, TAG_LEG, tip=True))
    return mb


def eyes_mesh(reg):
    mb = U.MeshB()
    for s in (-1, 1):
        c, n = reg['eyes'][s]
        u = U.normalize(np.cross([0.0, 1.0, 0.0], n))
        v = np.cross(n, u)
        rings = [(0.0, 1.0)] + [(math.sin(D(a)), math.cos(D(a))) for a in (45, 80)]
        pts = [c + n * EYE_R]
        for sa, ca in rings[1:]:
            for k in range(8):
                ph = 2 * np.pi * k / 8
                pts.append(c + EYE_R * (n * ca + (u * math.cos(ph) + v * math.sin(ph)) * sa))
        pts = np.array(pts)
        ids = mb.verts(pts)
        uv = (pts - c) @ np.stack([u, v], 1)
        for k in range(8):
            k1 = (k + 1) % 8
            li = [0, 1 + k, 1 + k1]
            mb.face(ids[li], uv[li], TAG_EYE)
            li = [1 + k, 9 + k, 9 + k1, 1 + k1]
            mb.face(ids[li], uv[li], TAG_EYE)
    cen = {s: reg['eyes'][s][0] for s in (-1, 1)}
    mb.orient_from(0, lambda cc, nn: float(np.dot(nn, cc - cen[1 if cc[0] > 0 else -1])))
    return mb


def stand():
    return PL.turned_stand(STAND_PROFILE, sides=20)


def extra_parts(reg):
    return {'legs': legs(), 'eyes': eyes_mesh(reg), 'stand': stand()}


# ------------------------------------------------------------------ pintura


def paint(cv, sel, ctx):
    """Plumaje de la perdiz roja: garganta blanca con collar negro, ceja blanca, pecho gris
    azulado, flancos barrados (blanco, negro, castaño), dorso pardo oliva, vientre canela;
    pico, anillo del ojo y patas rojos. Peana de nogal."""
    import tr_paint as TP
    sm = U.smoothstep
    G, reg = ctx['G'], ctx['reg']
    tag = cv.tag
    TP.walnut(cv, sel & (tag == TP.T_STAND), seed=61, axis=(0, 1, 0), dark=0.9)
    eyes = {}
    for s, (c, n) in reg['eyes'].items():
        u = U.normalize(np.cross([0.0, 1.0, 0.0], n))
        eyes[s] = (c, u, np.cross(n, u), n, (EYE_R, EYE_R))
    TP.glass_eye(cv, sel & (tag == TP.T_EYE), eyes, iris=(0.30, 0.12, 0.05), pupil=(0.45, 0.45), ring=False)
    lg = sel & (tag == TAG_LEG)
    if lg.any():
        n = U.fbm3(cv.P[lg] * 900, 2, 62)
        cv.col[lg] = U.mix(np.broadcast_to([0.70, 0.22, 0.15], (int(lg.sum()), 3)), [0.45, 0.13, 0.09], n * 0.6)
        cv.rough[lg] = 0.5
        cv.height[lg] = -0.00008 * sm(0.6, 0.8, U.vnoise3(cv.P[lg] / 0.0012, 63))
    sk = sel & (tag == TP.T_BIRD)
    if not sk.any():
        return
    P = cv.P[sk]
    n_f = TP.field_normals_ao(cv, sk, G, ao_d=(0.0012, 0.0025, 0.005, 0.009, 0.016))
    x, y, z = P[:, 0], P[:, 1] - TOP, P[:, 2]
    ax = np.abs(x)
    # pico (de la cadena SDF)
    up, lo = reg['beak']
    dbk = np.minimum(U.seg_near3(P, up)[0] - 0.0025, U.seg_near3(P, lo)[0] - 0.0020)
    beak = sm(0.0012, 0.0002, dbk) * (z > 0.103)
    head = sm(0.168, 0.176, y)
    eye_c = {s: reg['eyes'][s][0] for s in (-1, 1)}
    de = np.minimum(np.linalg.norm(P - eye_c[1], axis=1), np.linalg.norm(P - eye_c[-1], axis=1))
    # coordenadas de la cabeza respecto al ojo
    hy = y - (eye_c[1][1] - TOP)
    hz = z - eye_c[1][2]
    # dirección de las plumas: del pico a la cola y hacia abajo en los costados
    d = np.stack([np.zeros(len(P)), -0.35 - 0.4 * sm(0.02, 0.05, ax), -np.ones(len(P))], 1)
    D = TP.tangent_dir(n_f, U.normalize(d))
    tx = float(np.median(cv.texel[sk]))
    st, cl = TP.fur(cv, sk, D * 0.006 / 0.006, 0.006, max(0.0008, 1.2 * tx), seed=64, steps=6)
    # plumas: celdas de Voronoi alargadas a lo largo del flujo -> bordes de pluma
    Pf = P + D * (np.sum(P * D, 1, keepdims=True) * -0.45)
    f1, edge = U.voronoi3(Pf, 0.0075, 65)
    fe = sm(0.0011, 0.0002, edge)
    # zonas de color
    wing = sm(0.033, 0.045, ax) * sm(0.096, 0.112, y) * sm(0.05, 0.02, z)
    back = np.clip(sm(0.20, 0.50, n_f[:, 1]) * sm(0.05, 0.0, z) + wing, 0, 1) * (1 - head)
    flank = sm(0.028, 0.042, ax) * sm(0.064, 0.080, y) * sm(0.122, 0.106, y) * sm(0.064, 0.036, z) * sm(-0.085, -0.055, z)
    flank = flank * (1 - wing)
    breast = sm(0.022, 0.048, z) * sm(0.084, 0.100, y) * sm(0.050, 0.034, ax) * (1 - head) * (1 - back)
    belly = sm(0.090, 0.066, y) * (1 - flank)
    tail = sm(-0.085, -0.11, z) * sm(0.11, 0.07, y)
    col = np.tile([0.44, 0.355, 0.255], (len(P), 1))                         # dorso pardo oliva
    col = U.mix(col, [0.49, 0.515, 0.54], breast)                           # pecho gris azulado
    col = U.mix(col, [0.68, 0.50, 0.30], belly)                             # vientre canela
    col = U.mix(col, [0.52, 0.28, 0.14], tail * 0.85)                       # cola rojiza
    # flancos barrados: blanco, negro, castaño, negro
    ph = ((z + 0.25 * y + 0.004 * (U.fbm3(P * 60.0, 2, 68) - 0.5)) / 0.0135) % 1.0
    bar = np.select([ph < 0.34, ph < 0.42, ph < 0.80, ph < 0.86], [0, 1, 2, 1], 0)
    bc = np.array([[0.84, 0.80, 0.70], [0.06, 0.05, 0.045], [0.56, 0.27, 0.12], [0.84, 0.80, 0.70]])[bar]
    col = U.mix(col, bc, flank * 0.92)
    # cabeza: píleo pardo, frente gris, ceja blanca, antifaz negro, garganta blanca con collar negro
    crown = U.mix(np.broadcast_to([0.42, 0.355, 0.285], (len(P), 3)), [0.55, 0.55, 0.54], sm(0.110, 0.118, z))
    col = U.mix(col, crown, head)
    brow = head * sm(0.0030, 0.0042, hy) * sm(0.0088, 0.0070, hy) * sm(-0.024, -0.012, hz) * sm(0.016, 0.010, hz)
    mask_ = head * sm(0.0030, 0.0018, np.abs(hy + 0.0004)) * sm(-0.030, -0.018, hz) * sm(0.019, 0.015, hz)
    throat = sm(0.0, -0.006, hy) * sm(0.185, 0.165, y) * sm(0.055, 0.075, z) * sm(0.18, 0.15, y + 0.0 * z)
    throat = np.clip(throat * (y > 0.150) + head * sm(-0.004, -0.008, hy) * sm(-0.004, 0.004, hz), 0, 1)
    col = U.mix(col, [0.88, 0.86, 0.80], brow)
    col = U.mix(col, [0.88, 0.86, 0.79], throat)
    # collar: borde de la garganta y manchas negras que bajan al pecho
    ring_d = np.abs(y - (0.152 + 0.30 * (z - 0.075)))
    collar = sm(0.0042, 0.0018, ring_d) * sm(0.045, 0.065, z)
    streak = sm(0.74, 0.86, U.vnoise3(np.stack([x / 0.0035, y / 0.012, z / 0.0035], 1), 66)) * \
        sm(0.150, 0.142, y + 0.30 * (z - 0.075)) * sm(0.128, 0.136, y + 0.30 * (z - 0.075)) * sm(0.045, 0.07, z)
    col = U.mix(col, [0.05, 0.04, 0.035], np.clip(np.maximum(mask_, collar) + streak, 0, 1))
    # anillo del ojo rojo
    col = U.mix(col, [0.72, 0.16, 0.10], sm(0.0072, 0.0055, de))
    col = U.mix(col, [0.70, 0.14, 0.09], beak)
    # modulación de plumas
    col = col * (0.86 + 0.22 * st)[:, None] * (1 - 0.18 * fe)[:, None]
    col = TP.desat(col, 0.12)
    cv.col[sk] = col
    cv.rough[sk] = np.clip(0.80 - 0.38 * beak + 0.06 * (1 - st), 0, 1)
    cv.height[sk] = (0.00025 * (st - 0.5) - 0.00035 * fe) * (1 - beak)
    TP.dust(cv, sk, 0.10, 67)
