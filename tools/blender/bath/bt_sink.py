# Lavabo de pie de loza (años 50-60) con dos grifos de cruceta -> bath_sink.glb
# Ejes glTF: frente +Z, trasera plana en z = -0.215 (contra la pared), origen en el suelo.
# La cavidad de la pila sigue EXACTAMENTE la fórmula que usa el juego para el ratón:
#   fondo plano y = 0.660, elipse bx = 0.085, bz = 0.065, centro (x 0, z 0.010)
#   pared a altura h: ax(h) = 0.085 + 0.47 h, az(h) = 0.065 + 0.36 h (0 <= h <= 0.17)
#   + empalme r = 0.015 fondo-pared y borde redondeado r = 0.010 pared-encimera, ambos
#   construidos en cada semiplano vertical que pasa por el eje de la pila.
import math

import numpy as np

import bt_util as U

# ------------------------------------------------------------------ pila (forma analítica)
Y0, HW, ZC = 0.660, 0.170, 0.010
YD = Y0 + HW                      # encimera 0.830
BX, BZ, KX, KZ = 0.085, 0.065, 0.47, 0.36
RF, RR = 0.015, 0.010             # empalme del fondo, redondeo del borde
NCOL = 56                         # columnas alrededor (múltiplo de 4: hay columna en 0/90/180/270°)
THROAT_R, DRAIN_R = 0.0165, 0.0215
SLOT_Y = (0.784, 0.796)           # rebosadero (ranura en la pared delantera)
SLOT_DEPTH = 0.009

# contorno en planta (rectángulo de esquinas redondeadas)
OUT_W, OUT_ZF, OUT_ZB = 0.28, 0.225, -0.215
RCF, RCB = 0.12, 0.05
# repisa trasera de los grifos
LEDGE_H, LEDGE_Z = 0.012, (-0.126, -0.140)
# pie (columna tulipa)
ZP = 0.0
PED = [(0.000, 0.1120), (0.005, 0.1165), (0.016, 0.1165), (0.028, 0.1070), (0.075, 0.0890), (0.190, 0.0770),
       (0.330, 0.0725), (0.460, 0.0775), (0.560, 0.0900), (0.630, 0.1095), (0.670, 0.1235), (0.695, 0.1320)]
PED_RZ = 0.803                    # semieje z / semieje x
Y_END = 0.690                     # donde la panza de la pila se mete en el pie
NPED = 24
# grifos
TAP_X, TAP_Z = 0.10, -0.165
TAP_PROF = [(0.0236, 0.0000), (0.0226, 0.0034), (0.0160, 0.0080), (0.0118, 0.0115), (0.0120, 0.0615),
            (0.0142, 0.0655), (0.0142, 0.0805), (0.0154, 0.0860), (0.0154, 0.0962), (0.0050, 0.1010),
            (0.0050, 0.1062), (0.0100, 0.1080), (0.0100, 0.1140), (0.0078, 0.1165)]
ARM_Y = 0.1112                    # altura de la cruceta sobre la base del grifo
SPOUT_CTRL = [(-0.004, 0.0725), (0.018, 0.0750), (0.040, 0.0740), (0.060, 0.0695), (0.073, 0.0640),
              (0.0795, 0.0595), (0.0805, 0.0570)]          # (dz, dy) desde la base del grifo
PLUG_C = (0.051, ZC)              # tapón junto al desagüe (x, z), de pie sobre el fondo
PLUG_PROF = [(0.0003, 0.6603), (0.0160, 0.6603), (0.0166, 0.6618), (0.0190, 0.6720), (0.0196, 0.6735),
             (0.0182, 0.6742), (0.0080, 0.6745), (0.0003, 0.6746)]
CHAIN_R = 0.0011

# etiquetas por cara (regiones para pintar)
T_THROAT, T_BOTTOM, T_FILLET, T_WALL, T_RIM, T_DECK, T_EDGE, T_APRON, T_UNDER, T_HIDDEN, T_PED, T_SLOT = range(1, 13)
T_TAPBODY, T_SPOUT, T_OUTLET, T_ARM, T_CAP, T_STRAINER, T_BAR, T_CHAIN, T_PLUG, T_EYE = range(21, 31)


def ax(h):
    return BX + KX * h


def az(h):
    return BZ + KZ * h


def rho_wall(h, psi):
    """Radio de la pared a altura h en la dirección polar psi (desde +X hacia +Z)."""
    c, s = np.cos(psi), np.sin(psi)
    return 1.0 / np.sqrt((c / ax(h)) ** 2 + (s / az(h)) ** 2)


def section(psi):
    """Sección analítica de la pila en el semiplano de ángulo psi (vectorizada)."""
    psi = np.asarray(psi, np.float64)
    r0, r1 = rho_wall(0.0, psi), rho_wall(HW, psi)
    k = (r1 - r0) / HW
    q = np.sqrt(1 + k * k)
    return dict(r0=r0, r1=r1, k=k, q=q,
                fr=r0 + k * RF - RF * q, fy=Y0 + RF,        # centro del empalme
                rr=r1 + RR * q - k * RR, ry=YD - RR)        # centro del redondeo del borde


def ledge(z):
    return LEDGE_H * U.smoothstep(LEDGE_Z[0], LEDGE_Z[1], z)


def deck_y(x, z):
    return YD + ledge(z)


def _outline_poly(n=180):
    def arc(cx, cz, r, a0, a1):
        a = np.radians(np.linspace(a0, a1, n))
        return np.stack([cx + r * np.cos(a), cz + r * np.sin(a)], 1)

    def line(p, q):
        t = np.linspace(0, 1, n)[:, None]
        return np.asarray(p) * (1 - t) + np.asarray(q) * t

    W, F, B = OUT_W, OUT_ZF, OUT_ZB
    return np.vstack([line((-W + RCB, B), (W - RCB, B)), arc(W - RCB, B + RCB, RCB, -90, 0),
                      line((W, B + RCB), (W, F - RCF)), arc(W - RCF, F - RCF, RCF, 0, 90),
                      line((W - RCF, F), (-W + RCF, F)), arc(-W + RCF, F - RCF, RCF, 90, 180),
                      line((-W, F - RCF), (-W, B + RCB)), arc(-W + RCB, B + RCB, RCB, 180, 270)])


_OUT = _outline_poly()
_OUT_PSI = np.arctan2(_OUT[:, 1] - ZC, _OUT[:, 0])
_OUT_RHO = np.hypot(_OUT[:, 0], _OUT[:, 1] - ZC)
_o = np.argsort(_OUT_PSI)
_OUT_PSI, _OUT_RHO = _OUT_PSI[_o], _OUT_RHO[_o]


def rho_out(psi):
    return np.interp(np.mod(np.asarray(psi) + np.pi, 2 * np.pi) - np.pi, _OUT_PSI, _OUT_RHO, period=2 * np.pi)


def rho_ped_top(psi):
    """Radio polar (desde el eje de la pila) del borde superior del pie."""
    ptx, ptz = PED[-1][1], PED[-1][1] * PED_RZ
    c, s = np.cos(psi), np.sin(psi)
    dz = ZC - ZP
    a = (c / ptx) ** 2 + (s / ptz) ** 2
    b = 2 * dz * s / ptz ** 2
    cc = (dz / ptz) ** 2 - 1
    return (-b + np.sqrt(b * b - 4 * a * cc)) / (2 * a)


def column_angles(n=NCOL):
    q = n // 4
    out = []
    for k in range(4):
        a0 = -np.pi / 2 + k * np.pi / 2
        t = np.linspace(a0, a0 + np.pi / 2, 3001)
        re = rho_wall(HW, t)
        se = U.arclen(np.stack([re * np.cos(t), re * np.sin(t)], 1))
        ro = rho_out(t)
        so = U.arclen(np.stack([ro * np.cos(t), ro * np.sin(t)], 1))
        s = 0.35 * se / se[-1] + 0.65 * so / so[-1]
        out += list(np.interp(np.arange(q) / q, s, t))
    return np.array(out)


def back_factor(psi):
    ro = rho_out(psi)
    zo = ZC + ro * np.sin(psi)
    return U.smoothstep(-0.185, -0.212, zo)


def column_profile(psi):
    """26 puntos (rho, y) desde el fondo del sumidero hasta la panza oculta en el pie."""
    S = section(psi)
    k = float(S['k'])
    sn = math.sin(psi)
    pts = [(0.0004, 0.630), (THROAT_R, 0.630), (THROAT_R, 0.6555), (DRAIN_R, Y0)]
    a0, a1 = -math.pi / 2, -math.atan(k)
    for t in (0, 1 / 3, 2 / 3, 1):
        a = a0 + t * (a1 - a0)
        pts.append((float(S['fr']) + RF * math.cos(a), float(S['fy']) + RF * math.sin(a)))
    for y in SLOT_Y:
        pts.append((float(rho_wall(y - Y0, psi)), y))
    b0, b1 = math.pi - math.atan(k), math.pi / 2
    for t in (0, 1 / 3, 2 / 3, 1):
        a = b0 + t * (b1 - b0)
        pts.append((float(S['rr']) + RR * math.cos(a), float(S['ry']) + RR * math.sin(a)))
    # encimera (con la repisa trasera)
    bf = float(back_factor(psi))
    ro = float(rho_out(psi))
    re = 0.017 * (1 - bf) + 0.005 * bf
    rho_re, rho_es = float(S['rr']), ro - re
    lo, hi = rho_re + 0.002, rho_es - 0.007
    mids = [lo + (hi - lo) / 3, lo + 2 * (hi - lo) / 3]
    if sn < -0.05:
        c1 = (LEDGE_Z[0] - ZC) / sn
        c2 = (LEDGE_Z[1] - ZC) / sn
        v1, v2 = lo < c1 < hi, lo < c2 < hi
        if v1 and v2:
            mids = [c1, c2]
        elif v1:
            mids = [c1, 0.5 * (c1 + hi)]
        elif v2:
            mids = [0.5 * (lo + c2), c2]
    mids = sorted(mids) + [rho_es - 0.004]          # fila justo antes del canto: sin degradados largos
    mids[1] = max(mids[1], mids[0] + 0.0015)
    mids[2] = max(mids[2], mids[1] + 0.0015)

    def zz(r):
        return ZC + r * sn
    for r in mids:
        pts.append((r, YD + float(ledge(zz(r)))))
    y_top = YD + float(ledge(zz(rho_es)))
    for a in np.radians([90, 60, 30, 0]):
        pts.append((rho_es + re * math.cos(a), y_top - re + re * math.sin(a)))
    # faldón y panza
    taper = 0.006 * (1 - bf)
    y_ab = 0.758 * (1 - bf) + 0.700 * bf
    r_ab = ro - taper
    pts.append((r_ab, y_ab))
    r_end = float(rho_ped_top(psi)) - 0.008
    n = 2.3
    for ph in (math.pi / 6, math.pi / 3, math.pi / 2):
        pts.append((r_end + (r_ab - r_end) * math.cos(ph) ** (2 / n) if ph < math.pi / 2 else r_end,
                    y_ab - (y_ab - Y_END) * math.sin(ph) ** (2 / n)))
    pts.append((float(S['r0']) + 0.012, 0.648))
    return np.array(pts)


ROW_TAGS = [T_THROAT] * 3 + [T_BOTTOM] + [T_FILLET] * 3 + [T_WALL] * 3 + [T_RIM] * 3 + [T_DECK] * 4 + \
           [T_EDGE] * 3 + [T_APRON] + [T_UNDER] * 3 + [T_HIDDEN]
ROW_RIM_END, ROW_APRON_TOP = 13, 20

# ------------------------------------------------------------------ UV del cuerpo de loza
DISC_C, DISC_R = (0.395, 0.605), 0.390
STRIP = (0.797, 0.005, 0.993, 0.995)          # faldón + panza (u = filas, v = columnas)
PED_RECT = (0.005, 0.005, 0.785, 0.205)       # pie (u = vuelta, v = perfil)
SLOT_UV = (DISC_C[0] - 0.003, DISC_C[1] - 0.003, DISC_C[0] + 0.003, DISC_C[1] + 0.003)


def build_porcelain():
    """Cuerpo de loza (pila + pie) en un solo MeshB con UV y etiquetas."""
    psis = column_angles()
    C = len(psis)
    prof = np.stack([column_profile(p) for p in psis], 1)          # (R, C, 2)
    R = prof.shape[0]
    P = np.stack([prof[..., 0] * np.cos(psis)[None, :], prof[..., 1], ZC + prof[..., 0] * np.sin(psis)[None, :]], -1)
    # longitud de arco por columna
    seg = np.linalg.norm(np.diff(P, axis=0), axis=2)
    s = np.vstack([np.zeros((1, C)), np.cumsum(seg, axis=0)])        # (R, C)
    # disco: radio UV por fila (normalizado por tramo y columna)
    ruv = np.zeros((R, C))
    ruv[:4] = np.array([0.004, 0.012, 0.019, 0.025])[:, None]
    for (ra, rb), (r0, r1) in (((0.025, 0.295), (3, ROW_RIM_END)), ((0.295, DISC_R), (ROW_RIM_END, ROW_APRON_TOP))):
        f = (s[r0:r1 + 1] - s[r0]) / (s[r1] - s[r0])
        ruv[r0:r1 + 1] = ra + (rb - ra) * f
    ang = np.r_[psis, psis[0] + 2 * np.pi]
    ruvc = np.concatenate([ruv, ruv[:, :1]], 1)
    UVd = np.stack([DISC_C[0] + ruvc * np.cos(ang)[None, :], DISC_C[1] + ruvc * np.sin(ang)[None, :]], -1)
    # tira del faldón
    r0, r1 = ROW_APRON_TOP, R - 1
    fr = (s[r0:r1 + 1] - s[r0]).mean(1) / (s[r1] - s[r0]).mean()
    UVs = np.zeros((R, C + 1, 2))
    u0, v0, u1, v1 = STRIP
    UVs[r0:r1 + 1, :, 0] = (u0 + (u1 - u0) * fr)[:, None]
    UVs[:, :, 1] = (v0 + (v1 - v0) * np.arange(C + 1) / C)[None, :]
    uvf = (lambda r: UVd if r < ROW_APRON_TOP else UVs)
    EX = np.stack([np.repeat(np.arange(R, dtype=float)[:, None], C, 1), s, np.zeros((R, C))], -1)
    jf = int(np.argmin(np.abs(psis - np.pi / 2)))                    # columna delantera (90°)
    slot = {(8, jf - 1), (8, jf)}
    mb = U.MeshB(n_extra=3)
    ids = mb.grid(P, uvf, closed=True, mat=0, tag=lambda r, c: ROW_TAGS[r], EX=EX,
                  skip=lambda r, c: (r, c) in slot)
    _slot_pocket(mb, P, ids, jf)
    nbody = len(mb.faces)
    # pie
    prof_p = [(rx, y) for y, rx in PED]
    Pp = U.lathe_pts(prof_p, NPED, center=(0.0, 0.0, ZP), sz=PED_RZ, theta0=-np.pi / 2)
    fa, _ = U.arc_frac_rows(Pp)
    UVp = U.rect_uv(len(PED), NPED, PED_RECT, closed=True, v_of_row=fa)
    sp = np.vstack([[0.0], np.cumsum(np.linalg.norm(np.diff(Pp, axis=0), axis=2).mean(1))[:, None]])
    EXp = np.stack([np.full((len(PED), NPED), -1.0), np.repeat(sp, NPED, 1), np.zeros((len(PED), NPED))], -1)
    mb.grid(Pp, UVp, closed=True, mat=0, tag=T_PED, EX=EXp)
    mb.flip_from(nbody)          # perfil por fuera de abajo arriba: el sólido queda a la izquierda
    info = {'psis': psis, 'P': P, 'front_col': jf, 'nbody_faces': nbody}
    return mb, info


def _slot_pocket(mb, P, ids, jf):
    """Rebosadero: hueco rectangular hundido en la pared delantera (caras oscuras)."""
    cols = [jf - 1, jf, jf + 1]
    bot = [ids[8, c] for c in cols]
    top = [ids[9, c] for c in cols]
    allp = mb.positions()

    def deep(i):
        p = allp[i]
        d = U.normalize(np.array([p[0], 0.0, p[2] - ZC]))
        return p + SLOT_DEPTH * d
    bd = mb.verts([deep(i) for i in bot])
    td = mb.verts([deep(i) for i in top])
    allp = mb.positions()
    centre = 0.5 * (allp[bot[1]] + allp[top[1]]) + 0.5 * SLOT_DEPTH * U.normalize(
        np.array([allp[bot[1]][0], 0, allp[bot[1]][2] - ZC]))
    u0, v0, u1, v1 = SLOT_UV
    quad_uv = [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]
    faces = []
    for i in range(2):
        faces.append((bot[i], bot[i + 1], bd[i + 1], bd[i]))
        faces.append((top[i + 1], top[i], td[i], td[i + 1]))
        faces.append((bd[i], bd[i + 1], td[i + 1], td[i]))
    faces.append((bot[0], bd[0], td[0], top[0]))
    faces.append((top[2], td[2], bd[2], bot[2]))
    for f in faces:
        p = allp[list(f)]
        n = np.cross(p[1] - p[0], p[2] - p[0]) + np.cross(p[2] - p[0], p[3] - p[0])
        if np.dot(n, centre - p.mean(0)) < 0:
            f = f[::-1]
        mb.face(f, quad_uv, 0, T_SLOT, np.zeros((4, 3)))


# ------------------------------------------------------------------ grifería y accesorios


class GridPart:
    """Pieza en rejilla pendiente de UV: P (R,C,3) con C columnas cerradas (vuelta) y R filas.
    mode 'ring': U = vuelta, V = filas; 'tube': U = filas (a lo largo), V = vuelta;
    'planar': proyección desde arriba (x, z) en una isla cuadrada."""

    def __init__(self, name, P, tag, mode='ring', ex=None, closed=True, flip=False):
        self.name, self.P, self.tag, self.mode, self.ex, self.closed = name, np.asarray(P, np.float64), tag, mode, ex, closed
        self.flip = flip      # True si el perfil del torno deja el sólido a su izquierda
        R, C = self.P.shape[:2]
        ring = np.linalg.norm(np.diff(np.concatenate([self.P, self.P[:, :1]], 1) if closed else self.P, axis=1), axis=2).sum(1)
        circ = float(ring.mean())
        self.vf, length = U.arc_frac_rows(self.P)
        if mode == 'ring':
            self.size = (circ, length)
        elif mode == 'tube':
            self.size = (length, circ)
        else:
            self.ext = float(np.ptp(self.P[..., [0, 2]].reshape(-1, 2), axis=0).max())
            self.size = (self.ext * 2.6, self.ext * 2.6)      # más texels: la letra C/F se lee
        self.rect = None

    def uv(self):
        R, C = self.P.shape[:2]
        u0, v0, u1, v1 = self.rect
        nc = C + 1 if self.closed else C
        cf = np.arange(nc) / (nc - 1)
        if self.mode == 'ring':
            return U.rect_uv(R, C, self.rect, self.closed, v_of_row=self.vf, u_of_col=cf)
        if self.mode == 'tube':
            UV = np.zeros((R, nc, 2))
            UV[..., 0] = (u0 + (u1 - u0) * self.vf)[:, None]
            UV[..., 1] = (v0 + (v1 - v0) * cf)[None, :]
            return UV
        Pc = np.concatenate([self.P, self.P[:, :1]], 1) if self.closed else self.P
        c = self.P.reshape(-1, 3).mean(0)
        ext = self.ext
        UV = np.stack([u0 + (u1 - u0) * (0.5 + (Pc[..., 0] - c[0]) / ext),
                       v0 + (v1 - v0) * (0.5 - (Pc[..., 2] - c[2]) / ext)], -1)
        return UV

    def emit(self, mb, mat=0):
        R, C = self.P.shape[:2]
        ex = self.ex if self.ex is not None else np.zeros((R, C, mb.n_extra))
        start = len(mb.faces)
        ids = mb.grid(self.P, self.uv(), closed=self.closed, mat=mat, tag=self.tag, EX=ex)
        if self.flip:
            mb.flip_from(start)
        return ids


def _path_rings(path, radii, sides, up=(0.0, 1.0, 0.0), phase=0.0):
    return U.tube_pts(path, radii, sides, up=up, phase=phase)


def tap_parts(side):
    """side = -1 (izquierda, caliente 'C') o +1 (derecha, fría 'F')."""
    x = side * TAP_X
    yb = float(deck_y(x, TAP_Z))
    base = np.array([x, yb, TAP_Z])
    parts = []
    # cuerpo torneado (12 lados), costura hacia la pared
    Pb = U.lathe_pts(TAP_PROF, 12, center=tuple(base), theta0=-np.pi / 2)
    hrel = np.repeat(np.array([p[1] for p in TAP_PROF])[:, None], 12, 1)
    exb = np.stack([np.full_like(hrel, side), hrel, np.zeros_like(hrel)], -1)
    parts.append(GridPart('body', Pb, T_TAPBODY, 'ring', exb, flip=True))
    # caño de cuello de cisne
    ctrl = np.array([[x, yb + dy, TAP_Z + dz] for dz, dy in SPOUT_CTRL])
    path = U.resample(U.catmull(ctrl, 60), 11)
    t = np.linspace(0, 1, len(path))
    rad = 0.0078 - 0.0020 * U.smoothstep(0.1, 0.85, t) + 0.0006 * U.smoothstep(0.86, 0.97, t) - 0.0002 * (t > 0.99)
    rings = _path_rings(path, rad, 8, up=(1.0, 0.0, 0.0))
    T, N, B = U.frames(path, up=(1.0, 0.0, 0.0))
    E, Te, Ne, Be = path[-1], T[-1], N[-1], B[-1]
    ph = 2 * np.pi * np.arange(8) / 8

    def ring(c, r):
        return c[None, :] + r * (np.cos(ph)[:, None] * Ne[None, :] + np.sin(ph)[:, None] * Be[None, :])
    inner = np.stack([ring(E - 0.0004 * Te, 0.0045), ring(E - 0.007 * Te, 0.0045), ring(E - 0.007 * Te, 0.0003)])
    Ps = np.concatenate([rings, inner], 0)
    hs = np.r_[path[:, 1] - yb, [E[1] - yb] * 3]
    exs = np.stack([np.full((len(Ps), 8), side), np.repeat(hs[:, None], 8, 1), np.repeat(np.r_[t, [2.0] * 3][:, None], 8, 1)], -1)
    parts.append(GridPart('spout', Ps, T_SPOUT, 'tube', exs))
    outlet = E.copy()
    # cruceta: 4 brazos a 45°
    hub = base + np.array([0, ARM_Y, 0])
    arms = []
    for k in range(4):
        a = np.pi / 4 + k * np.pi / 2
        d = np.array([math.cos(a), 0.0, math.sin(a)])
        dist = np.array([0.0070, 0.0180, 0.0268, 0.0299, 0.0313])
        rr = np.array([0.0040, 0.0033, 0.0047, 0.0037, 0.0003])
        path_a = hub[None, :] + dist[:, None] * d[None, :] + (0.0022 * (dist / 0.031) ** 2)[:, None] * np.array([0, 1.0, 0])
        Pa = _path_rings(path_a, rr, 5, up=(0.0, 1.0, 0.0))
        exa = np.stack([np.full((5, 5), side), np.repeat((path_a[:, 1] - yb)[:, None], 5, 1),
                        np.repeat((dist / 0.0313)[:, None], 5, 1)], -1)
        arms.append(GridPart('arm%d' % k, Pa, T_ARM, 'tube', exa))
    # tapita de loza con la letra
    cap_prof = [(0.0078, 0.1165), (0.0075, 0.1185), (0.0060, 0.1198), (0.0032, 0.1204), (0.0003, 0.1206)]
    Pc = U.lathe_pts(cap_prof, 10, center=tuple(base), theta0=-np.pi / 2)
    exc = np.stack([np.full((5, 10), side), np.zeros((5, 10)), np.zeros((5, 10))], -1)
    cap = GridPart('cap', Pc, T_CAP, 'planar', exc, flip=True)
    info = {'base': base, 'outlet': outlet, 'hub': hub, 'cap_top': base + np.array([0, 0.1206, 0])}
    return parts, arms + [cap], info


def chain_path(plug_top_y):
    """Cadenilla de bolitas: del rebosadero baja por la pared delantera, cruza el fondo y sube al tapón."""
    psi = np.pi / 2
    S = section(psi)
    k, q = float(S['k']), float(S['q'])
    pts = []
    # dentro del rebosadero y saliendo por su borde inferior
    yw = 0.790
    pts.append((0.0, yw, ZC + float(rho_wall(yw - Y0, psi)) + 0.004))
    for y in (0.7825, 0.760, 0.730, 0.700, 0.680):
        rw = float(rho_wall(y - Y0, psi))
        pts.append((0.0, y + CHAIN_R * k / q, ZC + rw - CHAIN_R / q))
    # empalme (arco desplazado hacia dentro)
    fr, fy = float(S['fr']), float(S['fy'])
    for a in np.linspace(-math.atan(k) - 0.15, -math.pi / 2 + 0.1, 3):
        rr = RF - CHAIN_R
        pts.append((0.0, fy + rr * math.sin(a), ZC + fr + rr * math.cos(a)))
    yb = Y0 + CHAIN_R
    px, pz = PLUG_C
    for xz in ((0.006, 0.050), (0.018, 0.040), (0.028, 0.032), (px - 0.0125, pz + 0.0125)):
        pts.append((xz[0], yb, xz[1]))
    # sube por el costado del tapón hasta la anilla
    d = U.normalize(np.array([-1.0, 0.0, 1.0]))
    pts.append((px + 0.0182 * d[0], 0.6635, pz + 0.0182 * d[2]))
    pts.append((px + 0.0196 * d[0] + CHAIN_R * d[0], 0.6725, pz + 0.0196 * d[2] + CHAIN_R * d[2]))
    pts.append((px + 0.011 * d[0], plug_top_y + CHAIN_R, pz + 0.011 * d[2]))
    pts.append((px, plug_top_y + 0.0035 + 0.0008, pz))
    P = np.array(pts)
    return U.resample(U.catmull(P, 200), 28)


def build_fittings():
    """Grifos, rejilla del desagüe, tapón, anilla y cadenilla. Devuelve los MeshB (estático y
    dos manetas con pivote en el eje del husillo) ya con UV empaquetadas en un atlas 512."""
    static, handles, infos = [], {}, {}
    for side, name in ((-1, 'tap_hot_handle'), (1, 'tap_cold_handle')):
        p, h, info = tap_parts(side)
        static += p
        handles[name] = h
        infos[name] = info
    # rejilla de latón: aro + dos barras en cruz
    ring_prof = [(0.0168, 0.6575), (0.0168, 0.6606), (0.0200, 0.6614), (0.0255, 0.6610), (0.0272, 0.6600), (0.0274, 0.6594)]
    Pr = U.lathe_pts(ring_prof, 16, center=(0.0, 0.0, ZC), theta0=-np.pi / 2)
    static.append(GridPart('strainer', Pr, T_STRAINER, 'ring'))
    for a in (np.pi / 4, -np.pi / 4):
        d = np.array([math.cos(a), 0, math.sin(a)])
        path = np.array([[0.0, 0.6596, ZC] - 0.0172 * d, [0.0, 0.6596, ZC] + 0.0172 * d])
        Pbar = U.tube_pts(path, 0.00145, 4, up=(0.0, 1.0, 0.0), phase=np.pi / 4)
        Pbar[:, :, 1] = 0.6596 + (Pbar[:, :, 1] - 0.6596) * 0.6        # pletina más plana
        static.append(GridPart('bar', Pbar, T_BAR, 'tube'))
    # tapón de goma de pie junto al desagüe + anilla
    px, pz = PLUG_C
    Pp = U.lathe_pts([(r, y) for r, y in PLUG_PROF], 12, center=(px, 0.0, pz), theta0=-np.pi / 2)
    static.append(GridPart('plug', Pp, T_PLUG, 'ring', flip=True))
    top_y = PLUG_PROF[-1][1]
    tt = np.linspace(0.0, np.pi, 7)
    d = U.normalize(np.array([-1.0, 0.0, 1.0]))     # anilla en el plano por el que llega la cadena
    eye_path = np.stack([px + 0.0035 * np.cos(tt) * d[0], top_y - 0.0004 + 0.0035 * np.sin(tt), pz + 0.0035 * np.cos(tt) * d[2]], 1)
    static.append(GridPart('eye', U.tube_pts(eye_path, 0.0008, 5, up=(0.0, 1.0, 0.0)), T_EYE, 'tube'))
    cpath = chain_path(top_y)
    s = U.arclen(cpath)
    Pch = U.tube_pts(cpath, CHAIN_R, 5, up=(0.0, 1.0, 0.0))
    exch = np.stack([np.repeat(s[:, None], 5, 1), np.zeros((len(s), 5)), np.zeros((len(s), 5))], -1)
    static.append(GridPart('chain', Pch, T_CHAIN, 'tube', exch))
    # atlas
    allparts = static + [p for h in handles.values() for p in h]
    rects, dens = U.pack_islands([p.size for p in allparts], pad_px=5, tex=512)
    for p, r in zip(allparts, rects):
        p.rect = r
    mb_static = U.MeshB(n_extra=3)
    for p in static:
        p.emit(mb_static)
    mbs_h = {}
    for name, hp in handles.items():
        mb = U.MeshB(n_extra=3)
        for p in hp:
            p.emit(mb)
        mbs_h[name] = mb
    info = {'taps': infos, 'atlas_px_per_m': dens, 'chain': cpath, 'plug_top_y': top_y}
    return mb_static, mbs_h, info


# ------------------------------------------------------------------ comprobación de la cavidad


def analytic_deviation(pts):
    """Desviación con signo (m) de puntos de la superficie interior respecto a la forma analítica
    COMPLETA (fondo + empalme + pared + redondeo + encimera) y respecto a la fórmula pura (fondo +
    pared cónica, sin empalmes). Positivo = el punto está dentro de la cavidad (sobra loza)."""
    x, y, z = pts[:, 0], pts[:, 1], pts[:, 2]
    psi = np.arctan2(z - ZC, x)
    rho = np.hypot(x, z - ZC)
    S = section(psi)
    k, q = S['k'], S['q']
    # pared: distancia a la recta rho = r0 + k (y - Y0); positivo hacia dentro de la cavidad
    d_wall = (S['r0'] + k * (y - Y0) - rho) / q
    d_bot = y - Y0
    # forma pura (cono + fondo): cavidad = intersección de semiespacios -> min de distancias
    sharp = np.minimum(d_wall, d_bot)
    # forma completa en el semiplano: sectores del empalme y del redondeo, fondo, pared, encimera
    fr, fy, rr, ry = S['fr'], S['fy'], S['rr'], S['ry']
    tol = 1e-6
    a_f = np.arctan2(y - fy, rho - fr)
    in_f = (a_f <= -np.arctan(k) + tol) & (a_f >= -np.pi / 2 - tol)
    d_fil = RF - np.hypot(rho - fr, y - fy)              # >0 dentro del arco (aire)
    a_r = np.arctan2(y - ry, rho - rr)
    in_r = (a_r >= np.pi / 2 - tol) & (a_r <= np.pi - np.arctan(k) + tol) & ~in_f
    d_rim = np.hypot(rho - rr, y - ry) - RR              # >0 fuera del círculo (aire)
    deck = (rho >= rr) & (y >= ry) & ~in_r
    bottom_zone = (rho <= fr) & ~in_f & ~in_r
    full = np.where(in_f, d_fil, np.where(in_r, d_rim, np.where(deck, y - YD, np.where(bottom_zone, d_bot, d_wall))))
    zone = np.where(in_f, 1, np.where(in_r, 2, np.where(bottom_zone, 0, np.where(deck, 4, 3))))
    return full, sharp, zone
