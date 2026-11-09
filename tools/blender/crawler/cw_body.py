# Anatomía de Amparo por campos de distancia (SDF).
# Cada pieza se esculpe en la referencia de pie (ejes glTF, metros) y lleva el nombre de su hueso;
# luego se mueve rígidamente con ese hueso a la pose de enlace (tumbada) y se mezcla con las demás.
# Así la malla sale ya en la pose de enlace y los pesos se pueden calcular por hueso.
#
# Regiones (rejillas separadas, cada una con su resolución):
#   torso  : todo el cuerpo simplificado (no se exporta; sirve para el vestido y las colisiones)
#   head   : cuello, cabeza, mandíbula y casquete de pelo
#   arm_R  : antebrazo y mano derechos, desnudos (la manga está rota por encima del codo)
#   hand_L : mano izquierda con guante de algodón
#   leg_L / leg_R : rodilla, pierna y pie descalzo
import math
import numpy as np

import cw_sdf as S
from cw_sdf import Ellipsoid, Sphere, Cone, Box, Fn, Piece, smax, smin, vec
import cw_skel as K
from cw_skel import nrm, rot, mir, D

SX = np.diag([-1.0, 1.0, 1.0])


def mirror_piece(pc):
    """Pieza del lado izquierdo -> derecho (espejo en X, etiqueta _L -> _R)."""
    sh = pc.shape
    if isinstance(sh, Ellipsoid):
        ns = Ellipsoid(SX @ sh.c, sh.r, SX @ sh.R @ SX)
    elif isinstance(sh, Sphere):
        ns = Sphere(SX @ sh.c, sh.r)
    elif isinstance(sh, Cone):
        ns = Cone(SX @ sh.a, SX @ sh.b, sh.ra, sh.rb)
    elif isinstance(sh, Box):
        ns = Box(SX @ sh.c, sh.h, SX @ sh.R @ SX, sh.rr)
    else:
        raise TypeError("sin espejo para %s" % type(sh))
    b = pc.bone.replace("_L", "_R") if pc.bone else None
    return Piece(ns, pc.op, pc.k, b, pc.tag)


def basis_cols(*cols):
    return np.stack([nrm(c) for c in cols], 1)


# ====================================================================== torso (simplificado)
def torso_pieces(sk):
    P = []
    a = P.append
    # pelvis y nalgas
    a(Piece(Ellipsoid((0, 0.668, -0.008), (0.110, 0.074, 0.080)), k=0.0, bone="hips"))
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.050, 0.632, -0.040), (0.054, 0.062, 0.042)), k=0.030, bone="hips"))
    a(Piece(Ellipsoid((0, 0.692, 0.028), (0.088, 0.055, 0.048)), k=0.03, bone="hips"))
    # cintura y vientre
    a(Piece(Ellipsoid((0, 0.765, 0.004), (0.092, 0.064, 0.068)), k=0.03, bone="spine1"))
    a(Piece(Ellipsoid((0, 0.768, -0.043), (0.082, 0.055, 0.038)), k=0.025, bone="spine1"))
    # pecho
    a(Piece(Ellipsoid((0, 0.842, -0.008), (0.096, 0.064, 0.070)), k=0.03, bone="spine2"))
    a(Piece(Ellipsoid((0, 0.905, -0.012), (0.102, 0.072, 0.072)), k=0.03, bone="spine3"))
    a(Piece(Ellipsoid((0, 0.950, -0.018), (0.110, 0.040, 0.060)), k=0.025, bone="spine3"))
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.055, 0.915, -0.060), (0.036, 0.045, 0.012)), k=0.025, bone="spine3"))
    a(Piece(Cone((0, 0.962, -0.024), (0, 1.056, -0.012), 0.036, 0.033), k=0.02, bone="neck"))
    left = []
    b = left.append
    b(Piece(Ellipsoid((0.124, 0.952, -0.016), (0.033, 0.035, 0.035)), k=0.02, bone="clavicle_L"))
    b(Piece(Cone((0.02, 0.968, 0.026), (0.12, 0.982, -0.008), 0.009, 0.010), k=0.012, bone="clavicle_L"))
    b(Piece(Cone((0.02, 0.985, -0.030), (0.11, 0.968, -0.020), 0.021, 0.016), k=0.02, bone="clavicle_L"))
    h = sk.head0
    b(Piece(Cone(h["upperarm_L"], h["forearm_L"], 0.030, 0.0235), k=0.015, bone="upperarm_L"))
    b(Piece(Sphere(h["forearm_L"], 0.0235), k=0.01, bone="forearm_L"))
    b(Piece(Cone(h["forearm_L"], h["hand_L"], 0.0235, 0.0175), k=0.01, bone="forearm_L"))
    b(Piece(Cone(h["hand_L"], sk.tail0["hand_L"], 0.020, 0.018), k=0.01, bone="hand_L"))
    b(Piece(Cone(h["thigh_L"], h["shin_L"], 0.058, 0.040), k=0.03, bone="thigh_L"))
    b(Piece(Sphere(h["shin_L"], 0.040), k=0.012, bone="shin_L"))
    b(Piece(Cone(h["shin_L"], h["foot_L"], 0.037, 0.024), k=0.01, bone="shin_L"))
    b(Piece(Ellipsoid((0.068, 0.255, -0.013), (0.031, 0.070, 0.030)), k=0.02, bone="shin_L"))
    b(Piece(Ellipsoid((0.070, 0.030, 0.035), (0.032, 0.030, 0.070)), k=0.02, bone="foot_L"))
    P += left + [mirror_piece(p) for p in left]
    return P


# ====================================================================== cabeza
def hair_cap_fn():
    ell = Ellipsoid((0, 1.146, -0.016), (0.0738, 0.0868, 0.0918))
    n_f = nrm((0.0, -0.45, 0.89))
    p_f = np.array([0.0, 1.170, 0.060])

    def fn(X, Y, Z):
        d = ell.eval(X, Y, Z)
        pf = (Y - p_f[1]) * n_f[1] + (Z - p_f[2]) * n_f[2]
        d = smax(d, pf, 0.004)
        d = smax(d, 1.062 - Y, 0.006)
        return d
    lo, hi = ell.bounds()
    return Fn(fn, lo, hi)


EYE_C = np.array([0.0262, 1.1190, 0.0600])      # centro del ojo izquierdo (pie)
EYE_R = 0.0112
MOUTH_C = np.array([0.0, 1.0600, 0.0770])        # entre los labios (pie)


def head_pieces(sk):
    P = []
    a = P.append
    # cuello (base dentro del cuello del vestido)
    a(Piece(Cone((0, 0.958, -0.024), (0, 1.078, -0.010), 0.0340, 0.0305), bone="neck"))
    for s in (1, -1):
        a(Piece(Cone((s * 0.013, 0.984, 0.019), (s * 0.047, 1.086, -0.012), 0.0060, 0.0055), k=0.012, bone="neck"))
    a(Piece(Ellipsoid((0, 1.012, 0.020), (0.0090, 0.015, 0.0075)), k=0.010, bone="neck"))
    a(Piece(Ellipsoid((0, 1.040, -0.033), (0.028, 0.034, 0.017)), k=0.015, bone="neck"))
    # cráneo y cara
    a(Piece(Ellipsoid((0, 1.142, -0.014), (0.0675, 0.0795, 0.0855)), k=0.0, bone="head"))
    a(Piece(Ellipsoid((0, 1.162, 0.028), (0.0580, 0.046, 0.046)), k=0.02, bone="head"))
    a(Piece(Ellipsoid((0, 1.098, 0.032), (0.0540, 0.036, 0.040)), k=0.02, bone="head"))
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.034, 1.090, 0.051), (0.021, 0.019, 0.019)), k=0.016, bone="head"))
        a(Piece(Ellipsoid((s * 0.043, 1.106, 0.046), (0.016, 0.010, 0.016)), k=0.012, bone="head"))
        R_ear = K.rx(D(-10))
        a(Piece(Ellipsoid((s * 0.0675, 1.112, -0.010), (0.0085, 0.0255, 0.0155), R_ear), k=0.006, bone="head"))
    a(Piece(Ellipsoid((0, 1.141, 0.062), (0.048, 0.0065, 0.0090)), k=0.016, bone="head"))
    # nariz pequeña
    a(Piece(Cone((0, 1.128, 0.071), (0, 1.093, 0.0865), 0.0048, 0.0066), k=0.006, bone="head"))
    a(Piece(Sphere((0, 1.0905, 0.0840), 0.0064), k=0.004, bone="head"))
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.0080, 1.0868, 0.0782), (0.0048, 0.0040, 0.0048)), k=0.004, bone="head"))
    # labio superior (cabeza)
    a(Piece(Ellipsoid((0, 1.0655, 0.0735), (0.0160, 0.0040, 0.0048)), k=0.005, bone="head"))
    # mandíbula, barbilla y labio inferior
    a(Piece(Ellipsoid((0, 1.055, 0.034), (0.044, 0.023, 0.035)), k=0.018, bone="jaw"))
    a(Piece(Ellipsoid((0, 1.040, 0.056), (0.018, 0.013, 0.013)), k=0.012, bone="jaw"))
    a(Piece(Ellipsoid((0, 1.0545, 0.0715), (0.0145, 0.0042, 0.0048)), k=0.005, bone="jaw"))
    # casquete de pelo
    a(Piece(hair_cap_fn(), k=0.004, bone="head", tag="hair"))
    # cortes: mejillas hundidas, sienes, cuencas, orificios, orejas, surco nasolabial
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.064, 1.148, 0.030), (0.0085, 0.018, 0.016)), op="cut", k=0.012))
        a(Piece(Ellipsoid((s * 0.0262, 1.1215, 0.0640), (0.0170, 0.0122, 0.0155)), op="cut", k=0.007))
        a(Piece(Ellipsoid((s * 0.0052, 1.0820, 0.0838), (0.0025, 0.0019, 0.0035)), op="cut", k=0.002))
        a(Piece(Ellipsoid((s * 0.0725, 1.108, -0.006), (0.0040, 0.0135, 0.0075)), op="cut", k=0.003))
    a(Piece(Box((0, 1.0728, 0.0820), (0.0022, 0.0036, 0.0012), rr=0.0011), op="cut", k=0.002))
    # párpados pesados (después de las cuencas)
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.0262, 1.1272, 0.0610), (0.0140, 0.0050, 0.0106)), k=0.004, bone="head"))
        a(Piece(Ellipsoid((s * 0.0262, 1.1106, 0.0626), (0.0125, 0.0036, 0.0082)), k=0.004, bone="head"))
    # boca entreabierta y cavidad
    a(Piece(Ellipsoid(MOUTH_C - (0, 0, 0.0040), (0.0160, 0.0024, 0.0100)), op="cut", k=0.0015))
    a(Piece(Ellipsoid((0, 1.061, 0.055), (0.0155, 0.0095, 0.0185)), op="cut", k=0.004))
    # raya del pelo
    a(Piece(Cone((0, 1.236, 0.052), (0, 1.231, -0.062), 0.0017, 0.0017), op="cut", k=0.002))
    return P


# ====================================================================== manos
def hand_pieces(sk, style="bare"):
    """Mano izquierda (de pie). style: 'bare' (huesuda) o 'glove' (guante de algodón)."""
    g = 0.0011 if style == "glove" else 0.0
    W = sk.head0["hand_L"]
    u, n, t = K.HAND_U, K.HAND_N, K.HAND_T
    Rb = basis_cols(t, u, n)
    P = []
    a = P.append
    a(Piece(Box(W + 0.040 * u - 0.0005 * t, (0.0262 + g, 0.034, 0.0093 + g), Rb, rr=0.0075 + g * 0.5), k=0.0, bone="hand_L"))
    a(Piece(Ellipsoid(W + 0.028 * u + 0.0145 * t + 0.0055 * n, (0.0135 + g, 0.020, 0.0078 + g), Rb @ K.rz(D(20))), k=0.008, bone="hand_L"))
    a(Piece(Ellipsoid(W + 0.036 * u - 0.0170 * t + 0.0048 * n, (0.0095 + g, 0.023, 0.0072 + g), Rb), k=0.008, bone="hand_L"))
    a(Piece(Ellipsoid(W + 0.002 * u, (0.0215 + g, 0.0145, 0.0152 + g), Rb), k=0.008, bone="hand_L"))
    for f in ("index", "middle", "ring", "pinky"):
        b1, b2 = "%s_1_L" % f, "%s_2_L" % f
        A, B_, C = sk.head0[b1], sk.head0[b2], sk.tail0[b2]
        uf = nrm(C - B_)
        r0 = {"index": 0.0071, "middle": 0.0074, "ring": 0.0069, "pinky": 0.0060}[f] + g
        kax = nrm(np.cross(uf, n))
        L2 = np.linalg.norm(C - B_)
        Dj = B_ + uf * (0.56 * L2)                       # articulación distal (dentro de _2)
        ud = rot(kax, D(12)) @ uf                         # falange distal algo doblada
        tip = Dj + ud * (0.44 * L2 - 0.003)
        if style == "bare":
            a(Piece(Sphere(A - 0.0018 * n, r0 + 0.0008), k=0.004, bone=b1))
        a(Piece(Cone(A, B_, r0, r0 * 0.92), k=0.0035, bone=b1))
        if style == "bare":
            a(Piece(Sphere(B_, r0 * 0.97), k=0.003, bone=b2))
            a(Piece(Sphere(Dj, r0 * 0.84), k=0.003, bone=b2))
        a(Piece(Cone(B_, Dj, r0 * 0.90, r0 * 0.80), k=0.003, bone=b2))
        a(Piece(Cone(Dj, tip, r0 * 0.78, r0 * 0.66), k=0.003, bone=b2))
        a(Piece(Ellipsoid(tip - 0.0042 * ud + 0.0012 * n, (r0 * 0.70, 0.0052, r0 * 0.60), basis_cols(kax, ud, n)), k=0.003, bone=b2))
    # pulgar
    b1, b2 = "thumb_1_L", "thumb_2_L"
    A, B_, C = sk.head0[b1], sk.head0[b2], sk.tail0[b2]
    a(Piece(Cone(A, B_, 0.0100 + g, 0.0084 + g), k=0.006, bone=b1))
    uf = nrm(C - B_)
    L2 = np.linalg.norm(C - B_)
    Ij = B_ + uf * 0.52 * L2
    tip = Ij + nrm(np.cross(np.cross(uf, n), uf) * 0.15 + uf) * (0.48 * L2 - 0.003)
    if style == "bare":
        a(Piece(Sphere(B_, 0.0080), k=0.003, bone=b2))
    a(Piece(Cone(B_, Ij, 0.0078 + g, 0.0071 + g), k=0.003, bone=b2))
    a(Piece(Cone(Ij, tip, 0.0069 + g, 0.0058 + g), k=0.003, bone=b2))
    return P


def forearm_pieces(sk, with_upper=True, glove=False):
    E, W = sk.head0["forearm_L"], sk.head0["hand_L"]
    Sh = sk.head0["upperarm_L"]
    uf = nrm(W - E)
    P = []
    a = P.append
    if with_upper:
        a(Piece(Cone(Sh + 0.35 * (E - Sh), E, 0.0285, 0.0240), k=0.0, bone="upperarm_L"))
        a(Piece(Ellipsoid(E + (0, 0.004, -0.012), (0.012, 0.016, 0.010)), k=0.010, bone="upperarm_L"))   # olécranon
    a(Piece(Sphere(E, 0.0238), k=0.012, bone="forearm_L"))
    a(Piece(Cone(E, W, 0.0236, 0.0172), k=0.010, bone="forearm_L"))
    Rf = K.bone_frame(E, W)
    a(Piece(Ellipsoid(E + 0.28 * (W - E) + (0.004, 0, 0.002), (0.0255, 0.055, 0.021), Rf), k=0.015, bone="forearm_L"))
    a(Piece(Sphere(W + (0.004, 0.010, -0.010), 0.0060), k=0.006, bone="forearm_L"))   # cabeza del cúbito
    if glove:
        # puño del guante algo acampanado bajo el puño de encaje
        a(Piece(Cone(W + 0.25 * (E - W), W + 0.06 * (E - W), 0.0205, 0.0196), k=0.006, bone="forearm_L", tag="glove"))
    return P


# ====================================================================== piernas
def leg_pieces(sk):
    H, Kn, A = sk.head0["thigh_L"], sk.head0["shin_L"], sk.head0["foot_L"]
    P = []
    a = P.append
    a(Piece(Cone(H + 0.45 * (Kn - H), Kn, 0.050, 0.0405), k=0.0, bone="thigh_L"))
    a(Piece(Sphere(Kn, 0.0398), k=0.012, bone="shin_L"))
    a(Piece(Ellipsoid(Kn + (0, 0.004, 0.031), (0.0175, 0.0215, 0.0088)), k=0.008, bone="shin_L"))
    a(Piece(Cone(Kn, A, 0.0362, 0.0232), k=0.010, bone="shin_L"))
    a(Piece(Ellipsoid((0.068, 0.255, -0.0120), (0.0275, 0.066, 0.0250)), k=0.020, bone="shin_L"))
    a(Piece(Cone((0.066, 0.320, 0.029), (0.064, 0.100, 0.0215), 0.0085, 0.0068), k=0.012, bone="shin_L"))
    a(Piece(Sphere((0.0845, 0.0705, -0.0125), 0.0115), k=0.006, bone="shin_L"))
    a(Piece(Sphere((0.0495, 0.0755, -0.0085), 0.0120), k=0.006, bone="shin_L"))
    a(Piece(Cone((0.066, 0.135, -0.034), (0.066, 0.055, -0.039), 0.0098, 0.0118), k=0.010, bone="shin_L"))
    # pie
    a(Piece(Ellipsoid((0.066, 0.031, -0.035), (0.0235, 0.030, 0.0255)), k=0.012, bone="foot_L"))
    a(Piece(Ellipsoid((0.0705, 0.029, 0.035), (0.0285, 0.0255, 0.060)), k=0.015, bone="foot_L"))
    a(Piece(Ellipsoid((0.0725, 0.0165, 0.100), (0.0335, 0.0160, 0.0255)), k=0.012, bone="foot_L"))
    toes = [((0.0505, 0.0165, 0.114), (0.0480, 0.0125, 0.153), 0.0092, 0.0083),
            ((0.0645, 0.0140, 0.117), (0.0655, 0.0095, 0.146), 0.0064, 0.0057),
            ((0.0765, 0.0130, 0.114), (0.0790, 0.0090, 0.140), 0.0060, 0.0053),
            ((0.0870, 0.0125, 0.109), (0.0910, 0.0085, 0.131), 0.0056, 0.0050),
            ((0.0965, 0.0118, 0.102), (0.1015, 0.0080, 0.120), 0.0052, 0.0046)]
    for p0, p1, r0, r1 in toes:
        a(Piece(Cone(p0, p1, r0, r1), k=0.004, bone="foot_L"))
    # planta plana
    a(Piece(Box((0.072, -0.040, 0.050), (0.090, 0.040, 0.160)), op="cut", k=0.004))
    return P


# ====================================================================== posado y regiones
def pose_pieces(pieces, sk, G, P):
    out = []
    for pc in pieces:
        if pc.bone is None:
            # los cortes sin hueso se mueven con el hueso del grupo más cercano (se asigna antes)
            raise ValueError("pieza sin hueso")
        out.append(pc.moved(G[pc.bone], P[pc.bone], sk.head0[pc.bone]))
    return out


def assign_cut_bones(pieces, default):
    """Los cortes heredan el hueso de la pieza 'add' anterior (o 'default')."""
    last = default
    out = []
    for pc in pieces:
        if pc.op == "add" and pc.bone:
            last = pc.bone
        out.append(Piece(pc.shape, pc.op, pc.k, pc.bone or last, pc.tag))
    return out


def region_defs(sk):
    """Piezas (de pie) de cada región exportada y del torso."""
    head = head_pieces(sk)
    # los cortes de la cara van con la cabeza (los de la boca también: la mandíbula se mueve por pesos)
    head = [Piece(p.shape, p.op, p.k, p.bone or "head", p.tag) for p in head]
    arm_R = [mirror_piece(p) for p in forearm_pieces(sk, True) + hand_pieces(sk, "bare")]
    hand_L = forearm_pieces(sk, False, glove=True) + hand_pieces(sk, "glove")
    legL = assign_cut_bones(leg_pieces(sk), "foot_L")
    legR = [mirror_piece(p) for p in legL]
    return {"torso": torso_pieces(sk), "head": head, "arm_R": arm_R, "hand_L": hand_L,
            "leg_L": legL, "leg_R": legR}


REGION_RES = {"torso": 0.0045, "head": 0.0010, "arm_R": 0.0008, "hand_L": 0.0009, "leg_L": 0.0014, "leg_R": 0.0014}
REGION_BONES = {
    "head": ["spine3", "neck", "head", "jaw"],
    "arm_R": ["upperarm_R", "forearm_R", "hand_R"] + ["%s_%d_R" % (f, i) for f in K.FINGERS for i in (1, 2)],
    "hand_L": ["forearm_L", "hand_L"] + ["%s_%d_L" % (f, i) for f in K.FINGERS for i in (1, 2)],
    "leg_L": ["thigh_L", "shin_L", "foot_L"],
    "leg_R": ["thigh_R", "shin_R", "foot_R"],
}


def region_cuts(sk, G, P):
    """Planos (punto, normal hacia lo que se conserva) en la pose de enlace."""
    R, H, T = sk.world_frames(G, P)
    cuts = {}
    yn = R["neck"][:, 1]
    cuts["head"] = [(H["neck"] + yn * 0.010, yn)]
    yu = R["upperarm_R"][:, 1]
    cuts["arm_R"] = [(H["upperarm_R"] + yu * sk.length["upperarm_R"] * 0.55, yu)]
    yf = R["forearm_L"][:, 1]
    cuts["hand_L"] = [(H["forearm_L"] + yf * sk.length["forearm_L"] * 0.50, yf)]
    for sfx in ("L", "R"):
        yt = R["thigh_" + sfx][:, 1]
        cuts["leg_" + sfx] = [(H["thigh_" + sfx] + yt * sk.length["thigh_" + sfx] * 0.62, yt)]
    cuts["torso"] = []
    return cuts


def clip_plane(G_, point, normal, k=0.0015):
    nx, ny, nz = G_.n
    X = (G_.lo[0] + G_.h * np.arange(nx)).astype(np.float32)[:, None, None]
    Y = (G_.lo[1] + G_.h * np.arange(ny)).astype(np.float32)[None, :, None]
    Z = (G_.lo[2] + G_.h * np.arange(nz)).astype(np.float32)[None, None, :]
    n = nrm(normal)
    d = -((X - point[0]) * n[0] + (Y - point[1]) * n[1] + (Z - point[2]) * n[2])
    G_.F[...] = smax(G_.F, d.astype(np.float32), k)


def pieces_bounds(pieces, margin):
    lo = np.full(3, np.inf)
    hi = -lo
    for pc in pieces:
        if pc.op != "add":
            continue
        a, b = pc.shape.bounds()
        lo = np.minimum(lo, a)
        hi = np.maximum(hi, b)
    return lo - margin, hi + margin


def build_region(name, pieces_posed, cuts, res=None, lo=None, hi=None):
    res = res or REGION_RES[name]
    if lo is None:
        lo, hi = pieces_bounds(pieces_posed, 4 * res + 0.004)
        # recorta la caja con los planos (no evalúa lo que se va a cortar)
        for pnt, nrm_ in cuts:
            pass
    Gd = S.grid_from_pieces(pieces_posed, lo, hi, res, far=0.02)
    for pnt, nrm_ in cuts:
        clip_plane(Gd, pnt, nrm_)
    return Gd


class Body:
    """Esqueleto, pose de enlace, piezas posadas por región y rejillas."""

    def __init__(self, hips_y=0.093):
        self.sk = K.Skeleton()
        self.pose = K.bind_pose(self.sk, hips_y)
        self.G, self.P = self.sk.fk(self.pose)
        self.Rw, self.Hw, self.Tw = self.sk.world_frames(self.G, self.P)
        self.defs = region_defs(self.sk)
        self.posed = {k: pose_pieces(v, self.sk, self.G, self.P) for k, v in self.defs.items()}
        self.cuts = region_cuts(self.sk, self.G, self.P)
        self.grids = {}

    def to_world(self, bone, p_stand):
        return self.sk.xform_point(bone, self.G, self.P, p_stand)

    def to_stand(self, bone, p_world):
        """Inversa: punto del mundo (enlace) -> referencia de pie del hueso."""
        p_world = np.asarray(p_world, float)
        return (p_world - self.P[bone]) @ self.G[bone] + self.sk.head0[bone]

    def field(self, region, Pts):
        return S.eval_pieces(self.posed[region], Pts)

    def grid(self, region):
        if region not in self.grids:
            self.grids[region] = build_region(region, self.posed[region], self.cuts[region])
        return self.grids[region]

    def drop_grid(self, region):
        self.grids.pop(region, None)


# ====================================================================== uñas (mano derecha)
def nail_meshes(body, seed=13):
    """Uñas largas, oscuras y rotas de la mano derecha (geometría propia, pesadas a *_2_R)."""
    rng = np.random.default_rng(seed)
    sk = K.Skeleton()                      # geometría de referencia (mano izquierda de pie)
    Vs, Fs, bones = [], [], []
    nL = K.HAND_N
    for f in ("index", "middle", "ring", "pinky", "thumb"):
        bL = "%s_2_L" % f
        B_, Ct = sk.head0[bL], sk.tail0[bL]
        uf = K.nrm(Ct - B_)
        L2 = np.linalg.norm(Ct - B_)
        kax = K.nrm(np.cross(uf, nL))
        if f == "thumb":
            Dj = B_ + uf * 0.52 * L2
            ud = K.nrm(np.cross(np.cross(uf, nL), uf) * 0.15 + uf)
            tip = Dj + ud * (0.48 * L2 - 0.003)
            r0 = 0.0060
        else:
            Dj = B_ + uf * (0.56 * L2)
            ud = K.rot(kax, math.radians(12)) @ uf
            tip = Dj + ud * (0.44 * L2 - 0.003)
            r0 = {"index": 0.0071, "middle": 0.0074, "ring": 0.0069, "pinky": 0.0060}[f] * 0.70
        dors = -K.nrm(nL - ud * np.dot(nL, ud))          # lado del dorso
        lat = K.nrm(np.cross(ud, dors))
        broken = rng.random() < 0.45
        length = rng.uniform(0.004, 0.007) if broken else rng.uniform(0.010, 0.016)
        base = tip - ud * 0.010 + dors * (r0 * 0.95)
        nu, nv = 3, 6
        V = []
        for i in range(nv):
            t = i / (nv - 1)
            s_ = -0.002 + t * (0.010 + length)
            curl = -dors * (0.0035 * (max(0.0, s_ - 0.008) / 0.012) ** 2)    # se curva hacia la palma
            wid = (r0 * 0.95) * (1 - 0.35 * max(0.0, (s_ - 0.010) / max(length, 1e-3)))
            if broken and t > 0.8:
                wid *= rng.uniform(0.6, 1.0)
            for j in range(nu):
                a = (j / (nu - 1) - 0.5) * 2
                arch = dors * 0.0012 * (1 - a * a)
                p = base + ud * s_ + lat * a * wid + arch + curl
                V.append(p)
        V = np.array(V)
        top = V
        bot = V - dors * 0.0009
        allV = np.concatenate([top, bot])
        F = []
        n = len(top)
        for i in range(nv - 1):
            for j in range(nu - 1):
                a, b, c, d = i * nu + j, i * nu + j + 1, (i + 1) * nu + j + 1, (i + 1) * nu + j
                F.append((a, b, c, d))
                F.append((n + a, n + d, n + c, n + b))
        for i in range(nv - 1):
            for j in (0, nu - 1):
                a, d = i * nu + j, (i + 1) * nu + j
                F.append((a, d, n + d, n + a) if j == 0 else (a, n + a, n + d, d))
        for j in range(nu - 1):
            a, b = (nv - 1) * nu + j, (nv - 1) * nu + j + 1
            F.append((a, n + a, n + b, b))
        allV = allV * np.array([-1.0, 1.0, 1.0])          # espejo: mano derecha
        F = [tuple(reversed(ff)) for ff in F]             # el espejo invierte el sentido
        bR = "%s_2_R" % f
        Vw = np.array([body.to_world(bR, p) for p in allV])
        Vs.append(Vw)
        Fs.append(F)
        bones.append(bR)
    return Vs, Fs, bones
