# Esqueleto de Amparo (nombres exactos del contrato), referencia anatómica de pie, cinemática
# directa con IK de dos huesos para los brazos y pose de enlace (tumbada boca abajo).
# Solo numpy. Ejes glTF: X = izquierda de la niña, Y arriba, Z al frente (de pie) o hacia la
# cabeza (tumbada). Metros.
#
# Convención de huesos: Y local = de la cabeza a la cola del hueso; X local ≈ +X glTF; Z = X × Y.
#  - columna, cuello y cabeza: Z local = vientre / cara
#  - piernas: Z local = detrás (pantorrilla)
#
# Una pose son rotaciones "delta" por hueso expresadas en los ejes del mundo de pie (como si la
# referencia de pie fuese la identidad): G_hueso = G_padre · delta. Las caderas llevan su rotación
# y posición en el mundo. Los brazos pueden ir por IK (muñeca, polo del codo, palma y dedos).
import math
import numpy as np

D = math.radians
I3 = np.eye(3)
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
SIDES = (("L", 1.0), ("R", -1.0))


def nrm(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def rot(axis, ang):
    x, y, z = nrm(axis)
    c, s = math.cos(ang), math.sin(ang)
    C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def rx(a):
    return rot((1, 0, 0), a)


def ry(a):
    return rot((0, 1, 0), a)


def rz(a):
    return rot((0, 0, 1), a)


def mir(p, s):
    p = np.asarray(p, float)
    return np.array([p[0] * s, p[1], p[2]])


def frame_from(Y, Xhint):
    """Marco con columnas (X, Y, Z): Y exacto, X lo más parecido a Xhint, Z = X × Y."""
    Y = nrm(Y)
    X = np.asarray(Xhint, float) - Y * np.dot(Xhint, Y)
    if np.linalg.norm(X) < 1e-6:
        X = np.array([0.0, 1.0, 0.0]) - Y * Y[1]
    X = nrm(X)
    return np.stack([X, Y, np.cross(X, Y)], 1)


def bone_frame(head, tail):
    Y = nrm(np.asarray(tail, float) - head)
    if abs(Y[0]) > 0.9:      # huesos casi en X (clavículas): X local hacia arriba
        return frame_from(Y, (0.0, 1.0, 0.0))
    return frame_from(Y, (1.0, 0.0, 0.0))


# ---------------------------------------------------------------------- referencia de pie
STATURE = 1.22
# mano izquierda de pie: palma hacia dentro (-X), pulgar delante (+Z), dedos hacia abajo
WRIST_L = np.array([0.163, 0.566, -0.002])
HAND_U = nrm((0.043, -0.988, 0.143))                       # muñeca -> nudillos
HAND_N = nrm(np.array([-1.0, 0, 0]) - HAND_U * np.dot((-1.0, 0, 0), HAND_U))   # normal de la palma
HAND_T = np.cross(HAND_N, HAND_U)                          # hacia el pulgar
# dedos: (base en coords de mano u, t, n), giro del abanico (grados), longitudes _1 y _2
FINGER_DEF = {
    "index": ((0.068, 0.0195, 0.0), 4.0, 0.024, 0.031),
    "middle": ((0.070, 0.0060, 0.0), 0.0, 0.027, 0.034),
    "ring": ((0.067, -0.0075, 0.0), -4.5, 0.025, 0.032),
    "pinky": ((0.0605, -0.0200, 0.0), -10.0, 0.019, 0.026),
}
THUMB_CMC = (0.018, 0.0150, -0.0060)
THUMB_DIR1 = nrm(0.70 * HAND_U + 0.62 * HAND_T - 0.36 * HAND_N)
THUMB_DIR2 = nrm(0.86 * HAND_U + 0.40 * HAND_T - 0.30 * HAND_N)
THUMB_LEN = (0.034, 0.035)


def hand_pt(c):
    return WRIST_L + c[0] * HAND_U + c[1] * HAND_T + c[2] * HAND_N


def standing_layout():
    """nombre -> (cabeza, cola, padre) en la referencia de pie (lado izquierdo y espejo)."""
    L = {}
    L["root"] = ((0, 0, 0), (0, 0, 0.10), None)
    L["hips"] = ((0, 0.665, -0.005), (0, 0.735, -0.015), "root")
    L["spine1"] = ((0, 0.735, -0.015), (0, 0.815, -0.022), "hips")
    L["spine2"] = ((0, 0.815, -0.022), (0, 0.895, -0.024), "spine1")
    L["spine3"] = ((0, 0.895, -0.024), (0, 0.982, -0.026), "spine2")
    L["neck"] = ((0, 0.982, -0.026), (0, 1.058, -0.014), "spine3")
    L["head"] = ((0, 1.058, -0.014), (0, 1.222, 0.000), "neck")
    L["jaw"] = ((0, 1.088, 0.004), (0, 1.036, 0.068), "head")
    L["hair_F"] = ((0, 1.182, 0.064), (0, 0.940, 0.112), "head")
    L["hair_B"] = ((0, 1.186, -0.076), (0, 0.990, -0.118), "head")
    L["veil"] = ((0, 1.205, -0.058), (0, 0.965, -0.150), "head")
    for sfx, s in SIDES:
        m = lambda p: tuple(mir(p, s))
        L["clavicle_" + sfx] = (m((0.018, 0.970, 0.022)), m((0.118, 0.983, -0.014)), "spine3")
        L["upperarm_" + sfx] = (m((0.126, 0.962, -0.016)), m((0.150, 0.744, -0.030)), "clavicle_" + sfx)
        L["forearm_" + sfx] = (m((0.150, 0.744, -0.030)), m(WRIST_L), "upperarm_" + sfx)
        mcp_mid = hand_pt(FINGER_DEF["middle"][0])
        L["hand_" + sfx] = (m(WRIST_L), m(mcp_mid), "forearm_" + sfx)
        for f, (c, fan, l1, l2) in FINGER_DEF.items():
            base = hand_pt(c)
            d = rot(HAND_N, D(fan)) @ HAND_U         # abanico alrededor de la normal de la palma
            # con HAND_N hacia -X, girar +fan acerca el dedo al pulgar (+T)
            pip = base + d * l1
            tip = pip + d * l2
            L["%s_1_%s" % (f, sfx)] = (m(base), m(pip), "hand_" + sfx)
            L["%s_2_%s" % (f, sfx)] = (m(pip), m(tip), "%s_1_%s" % (f, sfx))
        cmc = hand_pt(THUMB_CMC)
        mcp = cmc + THUMB_DIR1 * THUMB_LEN[0]
        tip = mcp + THUMB_DIR2 * THUMB_LEN[1]
        L["thumb_1_" + sfx] = (m(cmc), m(mcp), "hand_" + sfx)
        L["thumb_2_" + sfx] = (m(mcp), m(tip), "thumb_1_" + sfx)
        L["thigh_" + sfx] = (m((0.072, 0.640, 0.000)), m((0.068, 0.345, 0.008)), "hips")
        L["shin_" + sfx] = (m((0.068, 0.345, 0.008)), m((0.066, 0.068, -0.012)), "thigh_" + sfx)
        L["foot_" + sfx] = (m((0.066, 0.068, -0.012)), m((0.074, 0.016, 0.112)), "shin_" + sfx)
    return L


def bone_order():
    out = ["root", "hips", "spine1", "spine2", "spine3", "neck", "head", "jaw", "hair_F", "hair_B", "veil"]
    for sfx, _ in SIDES:
        out += ["clavicle_" + sfx, "upperarm_" + sfx, "forearm_" + sfx, "hand_" + sfx]
        for f in FINGERS:
            out += ["%s_1_%s" % (f, sfx), "%s_2_%s" % (f, sfx)]
    for sfx, _ in SIDES:
        out += ["thigh_" + sfx, "shin_" + sfx, "foot_" + sfx]
    return out


ALL_BONES = bone_order()
DYNAMIC_BONES = ("hair_F", "hair_B", "veil")


class Pose:
    """Parámetros de una pose."""

    def __init__(self):
        self.hips_R = rx(D(90.0))          # boca abajo
        self.hips_t = np.array([0.0, 0.09, 0.0])
        self.delta = {}
        self.arm_ik = {}                   # lado -> dict(wrist, pole, palm, fingers, twist)
        self.root_R = None                 # rotación/posición del hueso sin padre (por defecto, la de pie)
        self.root_t = None
        self.offset = {}                   # hueso -> traslación en el mundo (se hereda)

    def copy(self):
        p = Pose()
        p.hips_R = self.hips_R.copy()
        p.hips_t = self.hips_t.copy()
        p.delta = {k: v.copy() for k, v in self.delta.items()}
        p.arm_ik = {k: dict(v) for k, v in self.arm_ik.items()}
        p.root_R = None if self.root_R is None else self.root_R.copy()
        p.root_t = None if self.root_t is None else np.array(self.root_t, float)
        p.offset = {k: np.array(v, float) for k, v in self.offset.items()}
        return p

    def d(self, bone, R):
        """Encadena una rotación (ejes de pie) a la delta del hueso: delta = R · delta."""
        self.delta[bone] = R @ self.delta.get(bone, I3)


class Skeleton:
    def __init__(self, layout=None, order=None):
        L = layout or standing_layout()
        self.order = order or [n for n in ALL_BONES if n in L]
        self.parent = {n: L[n][2] for n in self.order}
        self.head0 = {n: np.array(L[n][0], float) for n in self.order}
        self.tail0 = {n: np.array(L[n][1], float) for n in self.order}
        self.R0 = {n: bone_frame(self.head0[n], self.tail0[n]) for n in self.order}
        self.length = {n: float(np.linalg.norm(self.tail0[n] - self.head0[n])) for n in self.order}
        self.children = {n: [c for c in self.order if self.parent[c] == n] for n in self.order}

    # ------------------------------------------------------------------ FK + IK
    def fk(self, pose):
        """Devuelve (G, P): rotación relativa a la referencia de pie y cabeza de cada hueso (mundo)."""
        G, P = {}, {}
        done = set()
        for n in self.order:
            if n in done:
                continue
            par = self.parent[n]
            if par is None:
                G[n] = I3.copy() if pose.root_R is None else np.array(pose.root_R, float)
                P[n] = self.head0[n].copy() if pose.root_t is None else np.array(pose.root_t, float)
            elif n == "hips":
                G[n], P[n] = pose.hips_R @ pose.delta.get(n, I3), np.array(pose.hips_t, float)
            elif n.startswith("upperarm_") and n[-1] in pose.arm_ik:
                self._arm(pose, n[-1], G, P)
                done.update(["upperarm_" + n[-1], "forearm_" + n[-1], "hand_" + n[-1]])
                continue
            else:
                G[n] = G[par] @ pose.delta.get(n, I3)
                P[n] = P[par] + G[par] @ (self.head0[n] - self.head0[par])
                if n in pose.offset:
                    P[n] = P[n] + pose.offset[n]
            done.add(n)
        return G, P

    def _arm(self, pose, sfx, G, P):
        spec = pose.arm_ik[sfx]
        cl, ua, fa, ha = "clavicle_" + sfx, "upperarm_" + sfx, "forearm_" + sfx, "hand_" + sfx
        S = P[cl] + G[cl] @ (self.head0[ua] - self.head0[cl])
        W = np.asarray(spec["wrist"], float)
        l1, l2 = self.length[ua], self.length[fa]
        d = W - S
        dist = float(np.linalg.norm(d))
        dc = min(max(dist, abs(l1 - l2) + 1e-4), (l1 + l2) * 0.9985)
        u = d / max(dist, 1e-9)
        pole = np.asarray(spec["pole"], float)
        v = pole - u * np.dot(pole, u)
        if np.linalg.norm(v) < 1e-6:
            v = np.array([0.0, 1.0, 0.0]) - u * u[1]
        v = nrm(v)
        a = math.acos(min(max((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1.0), 1.0))
        E = S + u * (l1 * math.cos(a)) + v * (l1 * math.sin(a))
        Wr = S + u * dc
        Y1, Y2 = nrm(E - S), nrm(Wr - E)
        hinge = np.cross(Y2, Y1)
        if np.linalg.norm(hinge) < 1e-6:
            hinge = np.cross(v, Y1)
        X1 = nrm(hinge - Y1 * np.dot(hinge, Y1))
        R_ua = np.stack([X1, Y1, np.cross(X1, Y1)], 1)
        # mano: dedos y palma en el mundo
        s = 1.0 if sfx == "L" else -1.0
        Yh = nrm(spec["fingers"])
        Xh = frame_from(Yh, -s * np.asarray(spec["palm"], float))[:, 0]
        R_ha = np.stack([Xh, Yh, np.cross(Xh, Yh)], 1)
        # antebrazo: bisagra + parte del giro de la mano (pronación repartida)
        X2 = X1 - Y2 * np.dot(X1, Y2)
        X2 = nrm(X2)
        xp = Xh - Y2 * np.dot(Xh, Y2)
        if np.linalg.norm(xp) > 1e-6:
            xp = nrm(xp)
            phi = math.atan2(np.dot(np.cross(X2, xp), Y2), np.dot(X2, xp))
            X2 = rot(Y2, phi * spec.get("twist", 0.5)) @ X2
        R_fa = np.stack([X2, Y2, np.cross(X2, Y2)], 1)
        G[ua] = R_ua @ self.R0[ua].T
        G[fa] = R_fa @ self.R0[fa].T
        G[ha] = R_ha @ self.R0[ha].T
        P[ua], P[fa], P[ha] = S, E, Wr
        self.last_reach_err = dist - dc

    def world_frames(self, G, P):
        """Marcos del mundo (3x3, columnas = ejes locales), cabezas y colas."""
        R = {n: G[n] @ self.R0[n] for n in G}
        T = {n: P[n] + G[n] @ (self.tail0[n] - self.head0[n]) for n in G}
        return R, dict(P), T

    def xform_point(self, bone, G, P, p_stand):
        """Punto de la referencia de pie que va con 'bone' -> mundo."""
        return P[bone] + G[bone] @ (np.asarray(p_stand, float) - self.head0[bone])


# ---------------------------------------------------------------------- ayudas de pose
def curl(skel, sfx, f, a1, a2, spread=0.0):
    """Deltas de flexión (grados) de un dedo: _1 y _2 hacia la palma; 'spread' abre el abanico."""
    s = 1.0 if sfx == "L" else -1.0
    n = mir(HAND_N, s)
    out = {}
    for i, a in ((1, a1), (2, a2)):
        b = "%s_%d_%s" % (f, i, sfx)
        u = nrm(skel.tail0[b] - skel.head0[b])
        k = nrm(np.cross(u, n))
        R = rot(k, D(a))
        if i == 1 and spread:
            R = R @ rot(n, D(spread) * s * (1 if f in ("index", "thumb") else -1 if f in ("ring", "pinky") else 0))
        out[b] = R
    return out


def thumb_pose(skel, sfx, opp, a1, a2):
    """Pulgar: oposición (gira hacia la palma alrededor del eje de la mano) y flexiones."""
    s = 1.0 if sfx == "L" else -1.0
    n = mir(HAND_N, s)
    u = mir(HAND_U, s)
    b1, b2 = "thumb_1_" + sfx, "thumb_2_" + sfx
    u1 = nrm(skel.tail0[b1] - skel.head0[b1])
    u2 = nrm(skel.tail0[b2] - skel.head0[b2])
    # oposición: rotación alrededor del eje de la mano que lleva el pulgar hacia la palma
    R1 = rot(u, D(opp) * s) @ rot(nrm(np.cross(u1, n)), D(a1))
    R2 = rot(nrm(np.cross(u2, n)), D(a2))
    return {b1: R1, b2: R2}


def bind_pose(skel, hips_y=0.093, wrist_rise=0.050, hand_pitch=-0.17, c1=8.0, c2=16.0):
    """Pose de enlace: boca abajo, pecho algo levantado sobre los antebrazos, cabeza alzada
    mirando al frente, piernas estiradas con los empeines en el suelo."""
    p = Pose()
    p.hips_t = np.array([0.0, hips_y, 0.0])
    p.d("spine1", rx(D(-6)))
    p.d("spine2", rx(D(-8)))
    p.d("spine3", rx(D(-8)))
    p.d("neck", rx(D(-28)))
    p.d("head", rx(D(-38)))
    for sfx, s in SIDES:
        p.d("clavicle_" + sfx, rz(D(6) * s) @ ry(D(-8) * s))      # hombros algo subidos y adelantados
        p.d("thigh_" + sfx, rz(D(4) * s) @ rx(D(-6.8)))
        p.d("shin_" + sfx, rx(D(0.0)))
        p.d("foot_" + sfx, rx(D(70)))
        for f in FINGERS[1:]:
            p.delta.update(curl(skel, sfx, f, c1, c2, spread=3))
        p.delta.update(thumb_pose(skel, sfx, 12, 12, 16))
    # brazos: codos en el suelo, antebrazos hacia delante, palmas abajo
    G, P = skel.fk(p)
    for sfx, s in SIDES:
        cl = "clavicle_" + sfx
        S = P[cl] + G[cl] @ (skel.head0["upperarm_" + sfx] - skel.head0[cl])
        l1 = skel.length["upperarm_" + sfx]
        l2 = skel.length["forearm_" + sfx]
        ey = 0.036
        dx = 0.035 * s
        hz = math.sqrt(max(l1 * l1 - (S[1] - ey) ** 2 - dx * dx, 1e-6))
        E = np.array([S[0] + dx, ey, S[2] + hz * 0.96])
        fd = nrm((-0.20 * s, wrist_rise, 1.0))
        W = E + fd * l2
        p.arm_ik[sfx] = dict(wrist=W, pole=nrm(E - (S + W) / 2), palm=(0.0, -1.0, 0.0),
                             fingers=nrm((-0.12 * s, hand_pitch, 1.0)), twist=0.5)
    return p
