# Corzo (Capreolus capreolus): casquete de cráneo blanqueado con cuernas cortas de 3 puntas,
# muy perladas ("gnarled"), sobre peana ovalada con plaquita de latón.
# Casquete por SDF; cuernas, peana y latón explícitos.
# Ejes glTF: origen en el centro de la cara trasera de la peana, +Z sale de la pared, Y arriba.
# El casquete mira a +Z (la frente hacia fuera), la nariz hacia abajo y las cuernas hacia arriba.
import math

import numpy as np

import sdf as S
import tr_antler as A
import tr_plaque as PL
import tr_util as U

D = math.radians
NAME = 'roe_antlers'

PLAQUE_A, PLAQUE_B, PLAQUE_T, PLAQUE_BEVEL = 0.085, 0.115, 0.022, 0.012
Z_FRONT = PLAQUE_T
SKULL_C = np.array([0.0, 0.022, Z_FRONT])
PEDICLE = {s: SKULL_C + np.array([s * 0.0215, 0.047, 0.031]) for s in (-1, 1)}
TRI_BUDGET = 2000
SKULL_TRIS = 520
BRASS = dict(center=(0.0, -0.084, Z_FRONT - 0.0002), w=0.058, h=0.018, t=0.0013)


def sculpt(res=0.0009):
    c = SKULL_C
    G = S.Grid(c + np.array([-0.060, -0.085, -0.008]), c + np.array([0.060, 0.075, 0.058]), res, far=0.02)
    reg = {}
    G.add(S.Ellipsoid(c + np.array([0, 0.012, -0.004]), (0.041, 0.054, 0.034)))                   # bóveda
    G.add(S.Ellipsoid(c + np.array([0, 0.040, 0.004]), (0.034, 0.024, 0.026)), k=0.012)           # occipital/frontales
    for s in (-1, 1):
        G.add(S.Ellipsoid(c + np.array([s * 0.030, 0.002, 0.020]), (0.017, 0.022, 0.011)), k=0.010)  # arcos orbitarios
        G.add(S.Cone(c + np.array([s * 0.016, 0.034, 0.022]), PEDICLE[s], 0.0115, 0.0102), k=0.008)  # pivotes
    nas = S.Cone(c + np.array([0, -0.012, 0.020]), c + np.array([0, -0.072, 0.010]), 0.021, 0.0105)
    G.add(S.Squash(nas, c + np.array([0, -0.04, 0.015]), (0, 0, 1), 0.55), k=0.012)               # nasales
    for s in (-1, 1):
        G.cut(S.Sphere(c + np.array([s * 0.047, -0.004, 0.006]), 0.019), k=0.004)               # órbitas (muesca)
        G.cut(S.Sphere(c + np.array([s * 0.030, -0.050, 0.000]), 0.012), k=0.005)               # escotadura nasal
    # suturas en relieve (surcos finos)
    G.cut(S.chain([c + np.array([0, 0.064, 0.020]), c + np.array([0, 0.030, 0.036]), c + np.array([0, -0.010, 0.032]),
                   c + np.array([0, -0.040, 0.022])], [0.0007] * 4), k=0.0006)
    G.clip_halfspace(2, Z_FRONT - 0.003, keep_above=True)
    reg['c'] = c
    return G, reg


def antlers(seed=21):
    rng = np.random.default_rng(seed)
    mb = U.MeshB()
    ants = []
    for s in (1, -1):
        base = PEDICLE[s]
        ctrl = [(0, 0, 0), (0.006, 0.050, 0.008), (0.012, 0.100, 0.014), (0.012, 0.150, 0.010), (0.006, 0.192, 0.002)]
        ctrl = [np.array([s * q[0], q[1], q[2]]) + (rng.normal(0, 0.003, 3) if i > 1 else 0) for i, q in enumerate(ctrl)]
        an = A.Antler(base, ctrl, 0.0108, 0.0074, 0.0050, sides=6, step=0.018)
        # vara retorcida y perlas gruesas en la mitad baja
        L = len(an.radii)
        t = np.linspace(0, 1, L)
        T_, N_, B_ = U.frames(an.path)
        an.path = an.path + (N_ * rng.normal(0, 0.0022, (L, 1)) + B_ * rng.normal(0, 0.0022, (L, 1))) * (t > 0.05)[:, None]
        bumps = 0.55 * (1 - t) ** 1.6
        m = np.array([s, 1.0, 1.0])
        an.add_tine(0.098 if s > 0 else 0.092, np.array([0.05, 0.55, 0.85]) * m, np.array([0.0, 0.92, 0.38]) * m,
                    0.050, 0.0068, sides=5, rng=rng, wiggle=0.0025)       # punta delantera
        an.add_tine(0.150 if s > 0 else 0.144, np.array([0.10, 0.55, -0.85]) * m, np.array([0.0, 0.95, -0.30]) * m,
                    0.044, 0.0060, sides=5, rng=rng, wiggle=0.0025)       # punta trasera
        mb.merge(an.finish(burr_R=0.0130, burr_r=0.0060, seed=seed + s, bumps=bumps, burr_bump=0.6))
        ants.append(an)
    return mb, ants


def plaque():
    mb, info = PL.oval_plaque(PLAQUE_A, PLAQUE_B, PLAQUE_T, PLAQUE_BEVEL)
    return mb, info


def brass():
    return PL.brass_plate(BRASS['center'], BRASS['w'], BRASS['h'], BRASS['t'])


def extra_parts(reg):
    return {'antlers': antlers()[0], 'plaque': plaque()[0], 'brass': brass()}


# ------------------------------------------------------------------ pintura


def paint(cv, sel, ctx):
    import tr_paint as TP
    G = ctx['G']
    tag = cv.tag
    TP.walnut(cv, sel & np.isin(tag, (TP.T_FRONT, TP.T_BEVEL, TP.T_SIDE)), seed=51, dark=1.05)
    TP.antler(cv, sel & np.isin(tag, (TP.T_ANTLER, TP.T_BURR)), seed=52, base_col=(0.215, 0.150, 0.095),
              tip_len=0.022, pearl_len=0.14, pearl_amp=1.3)
    cv.brass_c = np.array(BRASS['center'])
    TP.brass(cv, sel & np.isin(tag, (TP.T_BRASS, TP.T_SCREW)), seed=53)
    sk = sel & (tag == TP.T_SKULL)
    if sk.any():
        TP.field_normals_ao(cv, sk, G, ao_d=(0.0012, 0.0025, 0.005, 0.009, 0.015))
        cv.skull_c = SKULL_C
        TP.bone(cv, sk, seed=54)
