# Geometría del ratón (ejes glTF). Todo sale en acumuladores MB con UV por esquina y
# atributos por vértice que luego usan el esqueleto (pesos) y las texturas.
#  - tronco: cabeza + cuerpo por secciones (superelipses por estaciones) + bultos
#    anatómicos; corte de la boca (labio inferior = colgajo de la mandíbula) y la cola
#    continúa la misma malla (sin costura geométrica en la base).
#  - orejas (concha fina de dos capas), patas (tubo + dedos + uñas), ojos, bigotes,
#    incisivos y bolsa de la boca.
import math
import numpy as np
import ms_params as P
import ms_util as U

TAU = 2.0 * math.pi

# --- parte (atributo 'part')
TRUNK, TAIL, EAR_L, EAR_R, FLEG_L, FLEG_R, HLEG_L, HLEG_R = range(8)
# --- subpieza de pata (atributo 'seg')
SEG_TUBE, SEG_TOE, SEG_CLAW, SEG_FOOT = 0, 1, 2, 3

# --- atlas UV del cuerpo (x0, y0, x1, y1), origen abajo a la izquierda
UV_TRUNK = (0.0, 0.300, 1.0, 0.998)
UV_TAIL = (0.004, 0.262, 0.996, 0.292)
UV_LEG = {FLEG_L: (0.005, 0.068, 0.300, 0.120), FLEG_R: (0.005, 0.008, 0.300, 0.060),
          HLEG_L: (0.005, 0.196, 0.330, 0.250), HLEG_R: (0.005, 0.136, 0.330, 0.190)}
UV_FOOT = {HLEG_L: (0.340, 0.196, 0.560, 0.250), HLEG_R: (0.340, 0.136, 0.560, 0.190)}
UV_TOES = {FLEG_L: (0.310, 0.068, 0.380, 0.120), FLEG_R: (0.310, 0.008, 0.380, 0.060),
           HLEG_L: (0.570, 0.196, 0.660, 0.250), HLEG_R: (0.570, 0.136, 0.660, 0.190)}
UV_CLAWS = (0.390, 0.008, 0.440, 0.060)
UV_EAR = {(EAR_L, 0): (0.730, 0.190, 0.058), (EAR_L, 1): (0.860, 0.190, 0.058),
          (EAR_R, 0): (0.730, 0.064, 0.058), (EAR_R, 1): (0.860, 0.064, 0.058)}


def face_normal(Pts):
    Pts = np.asarray(Pts)
    n = np.zeros(3)
    for i in range(len(Pts)):
        a, b = Pts[i], Pts[(i + 1) % len(Pts)]
        n += np.cross(a, b)
    return n


def add_face_oriented(mb, V, idx, uvs, mat, outward):
    """Añade la cara orientada para que su normal apunte hacia 'outward'."""
    n = face_normal(V[list(idx)])
    if np.dot(n, outward) < 0:
        idx = list(idx)[::-1]
        uvs = np.asarray(uvs)[::-1]
    mb.add_face(idx, uvs, mat)


def rect_uv(rect, u, v):
    x0, y0, x1, y1 = rect
    return np.stack([x0 + (x1 - x0) * np.asarray(u), y0 + (y1 - y0) * np.asarray(v)], -1)

# ====================================================================== tronco


class Trunk:
    def __init__(self):
        S = np.array(P.STATIONS)[::-1]
        z = S[:, 0]
        self.fa, self.ft, self.fb, self.fhw, self.fnt, self.fnb = [U.pchip(z, S[:, k]) for k in range(1, 7)]
        self.zmin, self.zmax = z[0], z[-1]
        # bultos (centro con x >= 0 reflejado a ambos lados, amplitud, sigma xyz)
        self.bumps = [
            ((0.0031, 0.0096, 0.0364), 0.00072, (0.0015, 0.0015, 0.0019)),   # almohadillas de los bigotes
            ((0.0060, 0.0088, 0.0262), 0.00045, (0.0022, 0.0020, 0.0034)),   # maseteros / mejillas
            ((0.0020, 0.0134, 0.0390), 0.00018, (0.0010, 0.0008, 0.0012)),   # alas de la nariz
            ((0.0000, 0.0066, 0.0342), 0.00028, (0.0016, 0.0010, 0.0026)),   # barbilla
            ((0.0099, 0.0116, 0.0110), 0.00060, (0.0034, 0.0042, 0.0050)),   # hombros
            ((0.0124, 0.0134, -0.0228), 0.00055, (0.0040, 0.0058, 0.0062)),  # ancas
            ((0.0000, 0.0262, -0.0150), 0.00030, (0.0060, 0.0030, 0.0100)),  # lomo (cresta suave)
        ]
        self.eye_bumps = []

    def base(self, z, th):
        z = np.asarray(z, np.float64)
        th = np.asarray(th, np.float64)
        z, th = np.broadcast_arrays(z, th)
        a, yt, yb = self.fa(z), self.ft(z), self.fb(z)
        hw, nt, nb = self.fhw(z), self.fnt(z), self.fnb(z)
        yw = yb + hw * (yt - yb)
        c, s = np.cos(th), np.sin(th)
        lower = c >= 0
        ex = np.where(lower, 2.0 / nb, 2.0 / nt)
        x = a * np.sign(s) * np.abs(s) ** ex
        y = np.where(lower, yw - (yw - yb) * np.abs(c) ** ex, yw + (yt - yw) * np.abs(c) ** ex)
        return np.stack([x, y, z], -1)

    def normal(self, z, th):
        e = 1e-5
        pz = self.base(np.asarray(z) + e, th) - self.base(np.asarray(z) - e, th)
        pt = self.base(z, np.asarray(th) + 1e-3) - self.base(z, np.asarray(th) - 1e-3)
        return U.nrm(np.cross(pt, pz))

    def bump(self, p):
        p = np.asarray(p, np.float64)
        q = p.copy()
        q[..., 0] = np.abs(q[..., 0])
        d = np.zeros(p.shape[:-1])
        for c, amp, sg in self.bumps + self.eye_bumps:
            r2 = (((q - np.asarray(c)) / np.asarray(sg)) ** 2).sum(-1)
            d += amp * np.exp(-0.5 * r2)
        return d

    def point(self, z, th):
        p = self.base(z, th)
        return p + self.normal(z, th) * self.bump(p)[..., None]

    def center(self, z):
        return np.stack([np.zeros_like(np.asarray(z, float)), 0.5 * (self.ft(z) + self.fb(z)), np.asarray(z, float)], -1)


def eye_frame(tr, side=1):
    """Centro del ojo, eje hacia fuera y punto de superficie (lado: +1 izq, -1 der)."""
    th = P.EYE_THETA if side > 0 else TAU - P.EYE_THETA
    S = tr.point(P.EYE_Z, th)
    n = tr.normal(P.EYE_Z, th)
    # inclinar un poco la mirada hacia delante y arriba
    n = U.nrm(n + np.array([0.0, 0.10, 0.22]))
    C = S + n * (P.EYE_OUT - P.EYE_R)
    return C, n, S


def setup_eye_bumps(tr):
    S0 = tr.point(P.EYE_Z, P.EYE_THETA)
    tr.eye_bumps = [((abs(S0[0]), S0[1], S0[2]), 0.00040, (0.0016, 0.0016, 0.0017))]


def build_trunk(mb, tr):
    """Cabeza + cuerpo + cola en una sola malla. Devuelve info útil (filas, colgajo...)."""
    rows = P.trunk_rows()
    nrow = len(rows)
    zs = np.array([r[0] for r in rows])
    Ns = [r[1] for r in rows]

    # --- puntos de cada anillo
    rings_pts = []
    for z, N in rows:
        th = TAU * np.arange(N) / N
        rings_pts.append(tr.point(np.full(N, z), th))

    # --- v por longitud de perfil (cabeza más densa)
    rad = [np.linalg.norm(p - tr.center(z), axis=1).mean() for p, z in zip(rings_pts, zs)]
    prof_z = np.r_[P.NOSE_TIP[2], zs]
    prof_r = np.r_[0.0, rad]
    ds = np.hypot(np.diff(prof_z), np.diff(prof_r))
    wgt = np.where(prof_z[1:] > 0.0165, 1.55, 1.0)
    s = np.r_[0.0, np.cumsum(ds * wgt)]
    s_tail_link = s[-1] + 0.0016            # franja de unión con la cola
    v_of = lambda x: UV_TRUNK[3] - (UV_TRUNK[3] - UV_TRUNK[1]) * x / s_tail_link
    v_rows = v_of(s[1:])
    v_pole = v_of(0.0)
    v_link = v_of(s_tail_link)

    # --- vértices
    pole = mb.add_verts([P.NOSE_TIP], part=TRUNK, tpar=P.NOSE_TIP[2], theta=0.0, jaw=0.0, side=0)
    ring_idx = []
    for i, (pts, z) in enumerate(zip(rings_pts, zs)):
        N = len(pts)
        th = TAU * np.arange(N) / N
        base = mb.add_verts(pts, part=TRUNK, tpar=np.full(N, z), theta=th, jaw=np.zeros(N),
                            side=np.sign(np.round(pts[:, 0], 6)))
        ring_idx.append(base + np.arange(N))
    Vtmp = [np.asarray(P.NOSE_TIP)[None]] + rings_pts

    # --- colgajo de la mandíbula
    ia = int(np.argmin(np.abs(zs - P.JAW_FRONT_Z)))
    ib = int(np.argmin(np.abs(zs - P.JAW_CORNER_Z)))
    J = P.JAW_HALF_COLS
    assert all(Ns[i] == P.N_HEAD for i in range(ia, ib + 1))
    NH = P.N_HEAD
    flap_cols = [(j % NH) for j in range(-J, J)]          # columnas de quads del colgajo
    dup = {}
    for i in range(ia, ib):
        for j in range(-J, J + 1):
            if i == ia or abs(j) == J:
                jj = j % NH
                p = rings_pts[i][jj]
                k = mb.add_verts([p], part=TRUNK, tpar=zs[i], theta=TAU * jj / NH, jaw=1.0,
                                 side=float(np.sign(round(p[0], 6))))
                dup[(i, jj)] = k
    # pesos de mandíbula en el interior del colgajo (vértices originales)
    jaw_inner = set()
    for i in range(ia + 1, ib + 1):
        for j in range(-J + 1, J):
            jaw_inner.add((i, j % NH))

    allV = None  # se calcula al final para orientar

    faces = []   # (idx list, uv list, outward ref point)

    def uvt(i, j):
        N = Ns[i]
        return (j % N) / N, v_rows[i]

    # abanico del polo (nariz)
    N0 = Ns[0]
    for j in range(N0):
        a, b = j, (j + 1) % N0
        us = [0.5 * ((a + 0.5) / N0 + (b + 0.5) / N0), a / N0, b / N0]
        uv = U.loop_uv_wrap([(a + 0.5) / N0, a / N0, (b if b else N0) / N0], [v_pole, v_rows[0], v_rows[0]])
        uv[0, 0] = 0.5 * (uv[1, 0] + uv[2, 0])
        faces.append(([pole, ring_idx[0][a], ring_idx[0][b]], uv, None))

    def zipper(i):
        A, B = ring_idx[i], ring_idx[i + 1]
        na, nb = len(A), len(B)
        ia_, ib_ = 0, 0
        out = []
        while ia_ < na or ib_ < nb:
            ua_next = (ia_ + 1) / na
            ub_next = (ib_ + 1) / nb
            if ib_ >= nb or (ia_ < na and ua_next <= ub_next):
                tri = [(i, ia_ % na), (i + 1, ib_ % nb), (i, (ia_ + 1) % na)]
                us = [ia_ / na, ib_ / nb, (ia_ + 1) / na]
                ia_ += 1
            else:
                tri = [(i, ia_ % na), (i + 1, ib_ % nb), (i + 1, (ib_ + 1) % nb)]
                us = [ia_ / na, ib_ / nb, (ib_ + 1) / nb]
                ib_ += 1
            idx = [ring_idx[r][c] for r, c in tri]
            vs = [v_rows[r] for r, c in tri]
            uv = np.stack([np.array(us), np.array(vs)], 1)
            out.append((idx, uv, None))
        return out

    for i in range(nrow - 1):
        if Ns[i] != Ns[i + 1]:
            faces += zipper(i)
            continue
        N = Ns[i]
        for j in range(N):
            j2 = (j + 1) % N
            corners = [(i, j), (i, j2), (i + 1, j2), (i + 1, j)]
            in_flap = (ia <= i < ib) and (j in flap_cols)
            idx = []
            for r, c in corners:
                if in_flap and (r, c) in dup:
                    idx.append(dup[(r, c)])
                else:
                    idx.append(ring_idx[r][c])
            us = [j / N, (j + 1) / N, (j + 1) / N, j / N]
            vs = [v_rows[i], v_rows[i], v_rows[i + 1], v_rows[i + 1]]
            faces.append((idx, np.stack([us, vs], 1), None))

    # --- cola: continúa el último anillo
    ctrl = np.array(P.TAIL_CTRL)
    path = U.catmull(ctrl, 600)
    L0 = U.arclen(path)[-1]
    if L0 < P.TAIL_LEN:
        raise RuntimeError("TAIL_CTRL demasiado corto: %.4f" % L0)
    sk = P.TAIL_LEN * (np.linspace(0, 1, P.TAIL_ROWS) ** 1.12)
    path_s = U.resample(path, s_new=sk)          # se recorta a TAIL_LEN exacta
    T, Nn, Bn = U.frames(path_s, (0.0, 1.0, 0.0))
    # fuerza N "arriba" en el plano de la sección (marcos de transporte desde la base)
    sl = U.arclen(path_s)
    path_len = sl[-1]
    rr = tail_radius(sl / path_len)
    path_s[:, 1] = np.maximum(path_s[:, 1], rr * 1.04 + 0.00003)   # apoyada, sin atravesar el suelo
    T, Nn, Bn = U.frames(path_s, (0.0, 1.0, 0.0))
    sl = U.arclen(path_s)
    path_len = sl[-1]
    ns = P.TAIL_SIDES
    phi = TAU * np.arange(ns) / ns
    tail_idx = []
    tail_pts = []
    for k in range(len(path_s)):
        pts = path_s[k] + rr[k] * (-np.cos(phi)[:, None] * Nn[k] + np.sin(phi)[:, None] * Bn[k])
        tail_pts.append(pts)
        base = mb.add_verts(pts, part=TAIL, tpar=np.full(ns, sl[k] / path_len), theta=phi, jaw=np.zeros(ns), side=0)
        tail_idx.append(base + np.arange(ns))
    tip = path_s[-1] + T[-1] * rr[-1] * 0.9
    tip_i = mb.add_verts([tip], part=TAIL, tpar=1.0, theta=0.0, jaw=0.0, side=0)

    # unión tronco -> cola (zipper con UV del tronco)
    A = ring_idx[-1]
    B = tail_idx[0]
    na, nb = len(A), len(B)
    ia_, ib_ = 0, 0
    while ia_ < na or ib_ < nb:
        if ib_ >= nb or (ia_ < na and (ia_ + 1) / na <= (ib_ + 1) / nb):
            idx = [A[ia_ % na], B[ib_ % nb], A[(ia_ + 1) % na]]
            us = [ia_ / na, ib_ / nb, (ia_ + 1) / na]
            vs = [v_rows[-1], v_link, v_rows[-1]]
            ia_ += 1
        else:
            idx = [A[ia_ % na], B[ib_ % nb], B[(ib_ + 1) % nb]]
            us = [ia_ / na, ib_ / nb, (ib_ + 1) / nb]
            vs = [v_rows[-1], v_link, v_link]
            ib_ += 1
        faces.append((idx, np.stack([us, vs], 1), None))

    # caras de la cola (isla propia: u = a lo largo, v = alrededor)
    tail_faces = []
    for k in range(len(path_s) - 1):
        for j in range(ns):
            j2 = (j + 1) % ns
            idx = [tail_idx[k][j], tail_idx[k][j2], tail_idx[k + 1][j2], tail_idx[k + 1][j]]
            u0, u1 = sl[k] / path_len, sl[k + 1] / path_len
            v0, v1 = j / ns, (j + 1) / ns
            uv = rect_uv(UV_TAIL, [u0, u0, u1, u1], [v0, v1, v1, v0])
            tail_faces.append((idx, uv, path_s[k]))
    for j in range(ns):
        j2 = (j + 1) % ns
        idx = [tail_idx[-1][j], tail_idx[-1][j2], tip_i]
        uv = rect_uv(UV_TAIL, [sl[-1] / path_len, sl[-1] / path_len, 1.0], [j / ns, (j + 1) / ns, (j + 0.5) / ns])
        tail_faces.append((idx, uv, path_s[-1] - T[-1] * 0.001))

    # --- orientar y añadir
    V = mb.verts()
    for idx, uv, ref in faces:
        c = V[idx].mean(0)
        zc = np.clip(c[2], tr.zmin, tr.zmax)
        o = c - tr.center(zc)
        if c[2] > 0.0405:
            o = c - (P.NOSE_TIP - np.array([0, 0, 0.0012]))
        if c[2] < -0.0362:
            o = c - np.array([0.0, 0.0108, -0.0345])
        add_face_oriented(mb, V, idx, uv, 0, o)
    for idx, uv, ref in tail_faces:
        c = V[idx].mean(0)
        add_face_oriented(mb, V, idx, uv, 0, c - ref)

    return dict(rows=rows, zs=zs, ia=ia, ib=ib, J=J, dup=dup, jaw_inner=jaw_inner, ring_idx=ring_idx, ring_pts=rings_pts,
                tail_path=path_s, tail_radius=rr, tail_len=path_len, tail_T=T, tip=tip)


def tail_radius(t):
    t = np.asarray(t, np.float64)
    return P.TAIL_R1 + (P.TAIL_R0 - P.TAIL_R1) * (1.0 - t) ** 1.15 + 0.00095 * np.exp(-t * P.TAIL_LEN / 0.0032)

# ====================================================================== orejas


def ear_frame(tr, side):
    th = P.EAR_BASE_THETA if side > 0 else TAU - P.EAR_BASE_THETA
    S = tr.point(P.EAR_BASE_Z, th)
    n = tr.normal(P.EAR_BASE_Z, th)
    up = U.nrm(0.42 * n + np.array([0.0, 0.90, -0.16]))
    face = U.nrm(np.array([side * 0.55, 0.02, 0.83]))
    face = U.nrm(face - up * np.dot(face, up))
    w = np.cross(up, face) * side          # hacia el borde posterior
    return S, up, face, w


EAR_QB = -0.0017     # fila de la base (metida en la cabeza)
EAR_QC = 0.0070      # altura del punto más ancho


def ear_halfwidth(q):
    wmax, wb = 0.5 * P.EAR_W, 0.0024
    lo = wb + (wmax - wb) * np.sin(0.5 * np.pi * np.clip((q - EAR_QB) / (EAR_QC - EAR_QB), 0, 1)) ** 0.8
    hi = wmax * np.sqrt(np.clip(1 - ((q - EAR_QC) / (P.EAR_H - EAR_QC)) ** 2, 0, 1))
    return np.where(q < EAR_QC, lo, hi)


def build_ear(mb, tr, side):
    """Oreja: dos capas (delante = cara cóncava, detrás) que comparten el borde.
    Rejilla filas (base -> punta) x columnas (de delante a detrás)."""
    part = EAR_L if side > 0 else EAR_R
    S, up, face, wax = ear_frame(tr, side)
    A, Bc = 10, 9
    a = 1.0 - (1.0 - np.linspace(0, 1, A)) ** 1.45
    q = EAR_QB + (P.EAR_H - EAR_QB) * a
    q[-1] = P.EAR_H
    b = np.linspace(-1, 1, Bc)
    wmax = 0.5 * P.EAR_W
    hw = ear_halfwidth(q)
    cup = 0.0020

    def pos(i, j, layer):
        bb = b[j]
        w = hw[i] * bb * (1.0 + 0.07 * bb)
        hq = np.clip(q[i] / P.EAR_H, 0, 1)
        dz = -cup * (1 - bb * bb) * (0.30 + 0.70 * np.sin(np.pi * hq) ** 0.6)
        dz += 0.0006 * max(bb, 0.0) ** 3 * np.sin(np.pi * hq)   # borde posterior curvado (0 en la punta)
        dz += -0.0006 * hq ** 2                          # la punta se inclina un poco hacia atrás
        thick = 0.00032 * (1 - bb * bb) * (1 - 0.7 * hq) + 0.00003
        if layer is not None:
            dz += (0.5 if layer == 0 else -0.5) * thick
        return S + w * wax + q[i] * up + dz * face

    idx = {}
    for i in range(A - 1):
        for j in range(Bc):
            edge = j in (0, Bc - 1)
            if edge:
                k = mb.add_verts([pos(i, j, None)], part=part, tpar=q[i] / P.EAR_H, layer=0.5, side=side)
                idx[(i, j, 0)] = idx[(i, j, 1)] = k
            else:
                for layer in (0, 1):
                    idx[(i, j, layer)] = mb.add_verts([pos(i, j, layer)], part=part, tpar=q[i] / P.EAR_H,
                                                      layer=float(layer), side=side)
    apex = mb.add_verts([pos(A - 1, Bc // 2, None)], part=part, tpar=1.0, layer=0.5, side=side)
    V = mb.verts()
    for layer in (0, 1):
        cx, cy, rad = UV_EAR[(part, layer)]
        sg = 1.0 if layer == 0 else -1.0

        def uv(i, j):
            return (cx + sg * rad * b[j] * hw[i] / wmax * 0.98, cy - rad + 2 * rad * a[i])
        want = face if layer == 0 else -face
        for i in range(A - 2):
            for j in range(Bc - 1):
                ids = [idx[(i, j, layer)], idx[(i, j + 1, layer)], idx[(i + 1, j + 1, layer)], idx[(i + 1, j, layer)]]
                add_face_oriented(mb, V, ids, [uv(i, j), uv(i, j + 1), uv(i + 1, j + 1), uv(i + 1, j)], 0, want)
        i = A - 2
        for j in range(Bc - 1):
            ids = [idx[(i, j, layer)], idx[(i, j + 1, layer)], apex]
            add_face_oriented(mb, V, ids, [uv(i, j), uv(i, j + 1), (cx, cy + rad)], 0, want)
    return dict(base=S, up=up, face=face, w=wax, tip=V[apex])


# ====================================================================== patas


def limb_frames(path, side):
    T = U.nrm(np.gradient(path, axis=0))
    X = np.array([1.0, 0.0, 0.0])
    N = U.nrm(np.cross(T, X))
    B = np.cross(T, N)
    return T, N, B


def tube_part(mb, path, ra, rb, ns, part, side, seg, uv_rect, tpar, cap0=False, cap1=True, N_B=None,
              phase=0.0):
    """Tubo elíptico. ra: semieje lateral (B), rb: semieje "arriba" (N). Devuelve índices."""
    path = np.asarray(path)
    if N_B is None:
        T, Nn, Bn = limb_frames(path, side)
    else:
        T, Nn, Bn = N_B
    phi = phase + TAU * np.arange(ns) / ns
    rings = []
    allp = []
    for k in range(len(path)):
        pts = path[k] + ra[k] * np.sin(phi)[:, None] * Bn[k] - rb[k] * np.cos(phi)[:, None] * Nn[k]
        allp.append(pts)
        b = mb.add_verts(pts, part=part, tpar=np.full(ns, tpar[k]), seg=float(seg), side=side, theta=phi)
        rings.append(b + np.arange(ns))
    sl = U.arclen(path)
    L = max(sl[-1], 1e-9)
    V = None
    caps = []
    if cap1:
        tip = path[-1] + T[-1] * 0.85 * min(ra[-1], rb[-1] * 1.6)
        caps.append(("end", mb.add_verts([tip], part=part, tpar=tpar[-1], seg=float(seg), side=side, theta=0.0), tip))
    if cap0:
        tip0 = path[0] - T[0] * 0.85 * min(ra[0], rb[0] * 1.6)
        caps.append(("start", mb.add_verts([tip0], part=part, tpar=tpar[0], seg=float(seg), side=side, theta=0.0), tip0))
    V = mb.verts()
    for k in range(len(path) - 1):
        for j in range(ns):
            j2 = (j + 1) % ns
            idx = [rings[k][j], rings[k][j2], rings[k + 1][j2], rings[k + 1][j]]
            u0, u1 = sl[k] / L, sl[k + 1] / L
            uv = rect_uv(uv_rect, [u0, u0, u1, u1], [j / ns, (j + 1) / ns, (j + 1) / ns, j / ns])
            c = V[idx].mean(0)
            add_face_oriented(mb, V, idx, uv, 0, c - 0.5 * (path[k] + path[k + 1]))
    for kind, ci, tip in caps:
        rk = rings[-1] if kind == "end" else rings[0]
        pk = path[-1] if kind == "end" else path[0]
        uu = 1.0 if kind == "end" else 0.0
        for j in range(ns):
            j2 = (j + 1) % ns
            idx = [rk[j], rk[j2], ci]
            uv = rect_uv(uv_rect, [uu, uu, uu], [j / ns, (j + 1) / ns, (j + 0.5) / ns])
            c = V[idx].mean(0)
            add_face_oriented(mb, V, idx, uv, 0, c - pk + (tip - pk) * 0.2)
    return rings, sl / L


def interp_prof(t, keys):
    keys = np.asarray(keys)
    return np.interp(t, keys[:, 0], keys[:, 1])


def mirror(p, side):
    p = np.array(p, np.float64)
    p[..., 0] *= side
    return p


def toe(mb, base, d, up, length, r0, r1, part, side, uv_rect, claw_len, droop=0.00025, ground=True, ns=5):
    """Dedo (tubo con casquete) + uña (cono curvo). Devuelve la punta de la uña."""
    pts = []
    for t in np.linspace(0, 1, 4):
        p = base + d * length * t - up * droop * t * t
        pts.append(p)
    pts = np.array(pts)
    if ground:
        # la punta del dedo apoya: centro a la altura de su radio (y un pequeño arco)
        pts[-1, 1] = r1 * 0.95
        pts[1:-1, 1] = np.interp([1 / 3, 2 / 3], [0, 1], [pts[0, 1], pts[-1, 1]]) + np.array([0.00008, 0.00004])
    ra = np.linspace(r0, r1, 4)
    rb = ra * 0.86
    T = U.nrm(np.gradient(pts, axis=0))
    Nn = U.nrm(up[None] - T * (T @ up)[:, None])
    Bn = np.cross(T, Nn)
    tube_part(mb, pts, ra, rb, ns, part, side, SEG_TOE, uv_rect, np.linspace(0, 1, 4), cap1=True, N_B=(T, Nn, Bn))
    # uña: arranca dentro de la punta del dedo y se curva hacia el suelo
    tdir = T[-1]
    c0 = pts[-1] - tdir * r1 * 0.4 + up * r1 * 0.25
    tipc = pts[-1] + tdir * claw_len
    tipc[1] = 0.00004 if ground else pts[-1][1] - claw_len * 0.45
    mid = 0.5 * (c0 + tipc) + up * claw_len * 0.22
    cp = U.catmull([c0, mid, tipc], 4)
    rc = np.array([r1 * 0.62, r1 * 0.48, r1 * 0.26, 0.00002])
    Tc = U.nrm(np.gradient(cp, axis=0))
    Nc = U.nrm(up[None] - Tc * (Tc @ up)[:, None])
    Bc = np.cross(Tc, Nc)
    tube_part(mb, cp, rc, rc * 0.8, 3, part, side, SEG_CLAW, UV_CLAWS, np.linspace(0, 1, 4), cap1=True,
              N_B=(Tc, Nc, Bc))
    return cp[-1] + Tc[-1] * 0.00002


def build_front_leg(mb, side):
    part = FLEG_L if side > 0 else FLEG_R
    S, E, W, K = (mirror(p, side) for p in (P.F_SHOULDER, P.F_ELBOW, P.F_WRIST, P.F_KNUCKLE))
    ctrl = [S + np.array([0, 0.0008, 0.0010]), S, 0.55 * S + 0.45 * E, E,
            0.5 * (E + W) + np.array([0, 0.0002, -0.0004]), W, 0.5 * (W + K) + np.array([0, -0.0001, 0]), K]
    dense = U.catmull(ctrl, 300)
    sl = U.arclen(dense)
    L = sl[-1]
    sW = sl[np.argmin(np.linalg.norm(dense - W, axis=1))] / L
    tk = np.r_[np.linspace(0.0, 0.30, 4), np.linspace(0.36, sW, 5), np.linspace(sW + 0.06, 1.0, 4)]
    path = U.resample(dense, s_new=tk * L)
    ra = interp_prof(tk, [(0, 0.0022), (0.3, 0.0018), (0.5, 0.00145), (sW - 0.04, 0.00095), (sW, 0.00086),
                          (sW + 0.10, 0.00118), (1.0, 0.00128)])
    rb = interp_prof(tk, [(0, 0.0022), (0.3, 0.0017), (0.5, 0.00135), (sW - 0.04, 0.00090), (sW, 0.00076),
                          (sW + 0.10, 0.00056), (1.0, 0.00046)])
    tube_part(mb, path, ra, rb, 8, part, side, SEG_TUBE, UV_LEG[part], tk, cap1=True)
    # dedos: 4 + pulgar
    f = U.nrm(np.array([0.06 * side, -0.10, 1.0]))
    upv = np.array([0.0, 1.0, 0.0])
    offs = np.array([-0.00092, -0.00031, 0.00031, 0.00092])       # de dentro a fuera
    spread = np.radians([-24, -8, 8, 24])
    lens = [0.00130, 0.00168, 0.00170, 0.00138]
    tips = []
    for o, a, ln in zip(offs, spread, lens):
        d = U.rot_axis(upv, a * side) @ f
        d = U.nrm(d - upv * 0.10)
        b = K + np.array([o * side, 0.0, 0.0]) + f * (-0.0002) + upv * 0.00005
        tips.append(toe(mb, b, d, upv, ln, 0.00035, 0.00024, part, side, UV_TOES[part], 0.00050))
    # pulgar (muñón interior)
    thumb_b = W + f * 0.0011 - np.array([0.00072 * side, 0.0002, 0.0])
    dth = U.nrm(f - np.array([0.55 * side, 0.25, 0.0]))
    toe(mb, thumb_b, dth, upv, 0.00065, 0.00026, 0.00018, part, side, UV_TOES[part], 0.00030, ground=False)
    tips = np.array(tips)
    sE = sl[np.argmin(np.linalg.norm(dense - E, axis=1))] / L
    return dict(claw_tips=tips, fclaw=0.5 * (tips[1] + tips[2]), sE=float(sE), sW=float(sW))


def build_hind_leg(mb, side):
    part = HLEG_L if side > 0 else HLEG_R
    Hh, Kn, A, Tb = (mirror(p, side) for p in (P.H_HIP, P.H_KNEE, P.H_ANKLE, P.H_TOEBASE))
    # 1) muslo (oculto en el anca) + pierna hasta el tobillo, con casquete en el talón
    ctrl = [Hh + np.array([0, 0.0010, -0.0010]), Hh, 0.5 * (Hh + Kn), Kn, 0.55 * Kn + 0.45 * A,
            A + np.array([0, 0.0004, 0.0012]), A]
    dense = U.catmull(ctrl, 300)
    sl = U.arclen(dense)
    L = sl[-1]
    tk = np.r_[np.linspace(0, 0.32, 4), np.linspace(0.40, 1.0, 6)]
    path = U.resample(dense, s_new=tk * L)
    ra = interp_prof(tk, [(0, 0.0031), (0.32, 0.0024), (0.55, 0.00155), (0.8, 0.00105), (1.0, 0.00088)])
    rb = interp_prof(tk, [(0, 0.0031), (0.32, 0.0023), (0.55, 0.00165), (0.8, 0.00115), (1.0, 0.00092)])
    tube_part(mb, path, ra, rb, 8, part, side, SEG_TUBE, UV_LEG[part], tk * 0.62, cap1=True)
    sK = 0.62 * sl[np.argmin(np.linalg.norm(dense - Kn, axis=1))] / L
    # 2) pie: del talón a la base de los dedos
    heel = A + np.array([0, -0.0009, -0.0011])
    fctrl = [heel, A + np.array([0, -0.0006, 0.0010]), 0.5 * (A + Tb) + np.array([0, -0.0006, 0]), Tb]
    fd = U.catmull(fctrl, 200)
    fl = U.arclen(fd)
    tf = np.linspace(0, 1, 7)
    fpath = U.resample(fd, s_new=tf * fl[-1])
    fra = interp_prof(tf, [(0, 0.00072), (0.15, 0.00090), (0.6, 0.00118), (1.0, 0.00148)])
    frb = interp_prof(tf, [(0, 0.00070), (0.15, 0.00080), (0.6, 0.00062), (1.0, 0.00050)])
    # que la planta apoye en el suelo: centro a la altura del semieje vertical
    fpath[:, 1] = np.maximum(fpath[:, 1], frb * 0.98)
    fpath[:, 1] = frb * 0.98 + np.clip(fpath[:, 1] - frb * 0.98, 0, None) * np.linspace(1, 0, 7)
    tube_part(mb, fpath, fra, frb, 8, part, side, SEG_FOOT, UV_FOOT[part], 0.62 + 0.38 * tf, cap0=True, cap1=True)
    # dedos (5)
    f = U.nrm(np.array([0.08 * side, -0.02, 1.0]))
    upv = np.array([0.0, 1.0, 0.0])
    lat = np.array([1.0, 0.0, 0.0])
    offs = np.array([-0.00140, -0.00072, 0.0, 0.00070, 0.00132])      # de dentro (pulgar) a fuera
    spread = np.radians([-20, -8, 0, 8, 21])
    lens = [0.0020, 0.0031, 0.0034, 0.0031, 0.0024]
    back = [0.0006, 0.0, -0.0002, 0.0, 0.0004]
    tips = []
    for o, a, ln, bk in zip(offs, spread, lens, back):
        d = U.rot_axis(upv, a * side) @ f
        b = Tb + lat * o * side + f * (-0.0003 - bk) + upv * 0.0
        b[1] = 0.00045
        tips.append(toe(mb, b, d, upv, ln, 0.00036, 0.00024, part, side, UV_TOES[part], 0.00062))
    tips = np.array(tips)
    return dict(claw_tips=tips, hclaw=tips[1:4].mean(0), heel=heel, sK=float(sK))

# ====================================================================== ojos, bigotes, dientes, boca


def build_eyes(mb, tr):
    info = {}
    for side in (1, -1):
        C, n, S = eye_frame(tr, side)
        ns, nr = 18, 7
        th_max = math.radians(118)
        a = U.nrm(np.cross(n, [0.0, 1.0, 0.0]))
        b = np.cross(n, a)
        pole = mb.add_verts([C + n * P.EYE_R], part=0, side=side)
        rings = []
        for k in range(1, nr + 1):
            t = th_max * k / nr
            ph = TAU * np.arange(ns) / ns
            pts = C + P.EYE_R * (math.cos(t) * n + math.sin(t) * (np.cos(ph)[:, None] * a + np.sin(ph)[:, None] * b))
            rings.append(mb.add_verts(pts, part=0, side=side) + np.arange(ns))
        V = mb.verts()
        for j in range(ns):
            j2 = (j + 1) % ns
            add_face_oriented(mb, V, [pole, rings[0][j], rings[0][j2]],
                              [(0.5, 1.0), (j / ns, 1 - 1 / nr), ((j + 1) / ns, 1 - 1 / nr)], 0, n)
            for k in range(nr - 1):
                idx = [rings[k][j], rings[k][j2], rings[k + 1][j2], rings[k + 1][j]]
                c = V[idx].mean(0)
                add_face_oriented(mb, V, idx, [(j / ns, 1 - (k + 1) / nr), ((j + 1) / ns, 1 - (k + 1) / nr),
                                               ((j + 1) / ns, 1 - (k + 2) / nr), (j / ns, 1 - (k + 2) / nr)], 0, c - C)
        info["L" if side > 0 else "R"] = dict(center=C, axis=n, surface=S)
    return info


def pad_point(tr, z, y, side):
    th = np.linspace(0.05, math.pi - 0.05, 400)
    pts = tr.point(np.full(len(th), z), th)
    k = np.argmin(np.abs(pts[:, 1] - y))
    p = pts[k].copy()
    nrmv = tr.normal(z, th[k])
    if side < 0:
        p[0] *= -1
        nrmv = nrmv * np.array([-1, 1, 1])
    return p, nrmv


def build_whiskers(mb, tr, seed=7):
    rng = np.random.default_rng(seed)
    rows = [(0.0108, 16, 4), (0.0101, 8, 5), (0.0094, 1, 5), (0.0087, -4, 5), (0.0081, -8, 3)]
    lens_arc = [0.034, 0.030, 0.0255, 0.0205, 0.0160]
    azim_arc = [104, 92, 79, 66, 54]
    info = []
    for side in (1, -1):
        items = []
        for ri, (y, elev, narc) in enumerate(rows):
            for k in range(narc):
                arc = k if narc == 5 else (k + (5 - narc) // 2 + (1 if ri == 0 else 0))
                arc = min(arc, 4)
                z = 0.0335 + arc * 0.00088 + rng.uniform(-0.00015, 0.00015)
                L = lens_arc[arc] * rng.uniform(0.93, 1.05) * (0.9 if ri in (0, 4) else 1.0)
                az = azim_arc[arc] + rng.uniform(-5, 5)
                el = elev + rng.uniform(-4, 4)
                items.append((z, y + rng.uniform(-0.00012, 0.00012), L, az, el, 1.0))
        # supraorbitales y genal
        items.append(("supra", 0.0, 0.0125, 140, 50, 0.8))
        items.append(("supra2", 0.0, 0.0105, 120, 56, 0.8))
        items.append(("genal", 0.0, 0.0115, 112, 24, 0.8))
        for z, y, L, az, el, thick in items:
            if isinstance(z, str):
                if z.startswith("supra"):
                    C, n, S = eye_frame(tr, side)
                    base = S + np.array([-0.0006 * side, 0.0019, -0.0004 if z == "supra" else -0.0013])
                    base = base - n * 0.0001
                else:
                    base, _ = pad_point(tr, 0.0262, 0.0098, side)
                d0 = None
            else:
                base, _ = pad_point(tr, z, y, side)
                base = base - _ * 0.00018
            a, e = math.radians(az), math.radians(el)
            d0 = U.nrm(np.array([side * math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)]))
            # curvatura: la punta se dobla hacia delante y algo hacia abajo
            fwd = np.array([0.0, -0.05, 1.0])
            ax = U.nrm(np.cross(d0, fwd))
            bend = math.radians(rng.uniform(24, 36))
            ss = np.array([0.0, 0.20, 0.45, 0.72, 1.0])
            pts = [base]
            p = base.copy()
            for i in range(1, len(ss)):
                tm = 0.5 * (ss[i] + ss[i - 1])
                d = U.rot_axis(ax, bend * tm ** 1.25) @ d0
                d = U.nrm(d + np.array([0, -0.05 * tm, 0]))
                p = p + d * L * (ss[i] - ss[i - 1])
                pts.append(p)
            pts = np.array(pts)
            rad = (0.000072 * thick) * (1.0 - ss) ** 0.85 + 0.000015
            T = U.nrm(np.gradient(pts, axis=0))
            refu = np.array([0.0, 1.0, 0.0])
            Nn = U.nrm(refu[None] - T * (T @ refu)[:, None])
            Bn = np.cross(T, Nn)
            ns = 3
            ph = TAU * np.arange(ns) / ns
            rings = []
            for k in range(len(ss) - 1):
                q = pts[k] + rad[k] * (np.cos(ph)[:, None] * Nn[k] + np.sin(ph)[:, None] * Bn[k])
                rings.append(mb.add_verts(q, side=side) + np.arange(ns))
            tipi = mb.add_verts([pts[-1]], side=side)
            V = mb.verts()
            for k in range(len(rings) - 1):
                for j in range(ns):
                    j2 = (j + 1) % ns
                    idx = [rings[k][j], rings[k][j2], rings[k + 1][j2], rings[k + 1][j]]
                    uv = [(ss[k], j / ns), (ss[k], (j + 1) / ns), (ss[k + 1], (j + 1) / ns), (ss[k + 1], j / ns)]
                    add_face_oriented(mb, V, idx, uv, 0, V[idx].mean(0) - 0.5 * (pts[k] + pts[k + 1]))
            for j in range(ns):
                j2 = (j + 1) % ns
                idx = [rings[-1][j], rings[-1][j2], tipi]
                add_face_oriented(mb, V, idx, [(ss[-2], j / ns), (ss[-2], (j + 1) / ns), (1.0, (j + 0.5) / ns)], 0,
                                  V[idx].mean(0) - pts[-2])
            info.append(dict(side=side, base=base, tip=pts[-1], length=float(U.arclen(pts)[-1])))
    return info


def build_teeth_mouth(mb, tr, trunk_info):
    """Incisivos (material 0) y bolsa de la boca (material 1). Atributo 'jaw' = 1 si van con la mandíbula."""
    teeth = []
    for side in (1, -1):
        x = 0.00026 * side
        up_path = np.array([(x, 0.0093, 0.03838), (x, 0.0085, 0.03872), (x, 0.0078, 0.03880), (x, 0.0072, 0.03868)])
        lo_path = np.array([(x, 0.0074, 0.03650), (x, 0.0076, 0.03730), (x, 0.0079, 0.03790), (x, 0.0083, 0.03825)])
        for path, jawv in ((up_path, 0.0), (lo_path, 1.0)):
            T = U.nrm(np.gradient(path, axis=0))
            refx = np.array([1.0, 0.0, 0.0])
            Bn = U.nrm(refx[None] - T * (T @ refx)[:, None])
            Nn = np.cross(Bn, T)
            hw, hd = 0.000205, 0.00026
            corners = [(-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd)]
            rings = []
            for k in range(len(path)):
                taper = 1.0 if k < len(path) - 1 else 0.75
                q = np.array([path[k] + taper * (cx * Bn[k] + cy * Nn[k]) for cx, cy in corners])
                rings.append(mb.add_verts(q, jaw=jawv, side=side) + np.arange(4))
            V = mb.verts()
            for k in range(len(path) - 1):
                for j in range(4):
                    j2 = (j + 1) % 4
                    idx = [rings[k][j], rings[k][j2], rings[k + 1][j2], rings[k + 1][j]]
                    uv = [(j / 4, k / 3), ((j + 1) / 4, k / 3), ((j + 1) / 4, (k + 1) / 3), (j / 4, (k + 1) / 3)]
                    add_face_oriented(mb, V, idx, uv, 0, V[idx].mean(0) - 0.5 * (path[k] + path[k + 1]))
            # tapa de la punta (cincel)
            idx = list(rings[-1])
            add_face_oriented(mb, V, idx, [(0, 1), (0.25, 1), (0.5, 1), (0.75, 1)], 0, T[-1])
            teeth.append(path[-1])
    build_mouth_bag(mb, tr, trunk_info)
    return dict(upper_tips=[teeth[0], teeth[2]], lower_tips=[teeth[1], teeth[3]])


def slit_path(trunk_info):
    """Vértices del corte de la boca en orden: comisura izq. -> frente -> comisura der.
    Devuelve [(fila, columna)] con columnas en el rango [-J, J]."""
    ia, ib, J = trunk_info["ia"], trunk_info["ib"], trunk_info["J"]
    path = [(i, J) for i in range(ib, ia, -1)]
    path += [(ia, j) for j in range(J, -J - 1, -1)]
    path += [(i, -J) for i in range(ia + 1, ib + 1)]
    return path


def build_mouth_bag(mb, tr, trunk_info, R=2):
    """Interior de la boca unido a los bordes de los labios (material 1):
    paladar (cabeza), suelo (mandíbula) y pared del fondo que se estira al abrir.
    Cerrada queda dentro de la cabeza."""
    ring = trunk_info["ring_pts"]
    NH = P.N_HEAD
    path = slit_path(trunk_info)
    K = len(path)
    Pk = np.array([ring[i][j % NH] for i, j in path])
    corner = np.zeros(K)
    corner[0] = corner[-1] = 1.0
    surf = {}
    for name, dy, arch, jawv in (("roof", 0.0010, 0.00030, 0.0), ("floor", -0.0006, -0.00020, 1.0)):
        Tk = Pk.copy()
        Tk[:, 0] = 0.0
        Tk[:, 1] = Pk[:, 1] + dy
        rows = []
        for r in range(R + 1):
            sr = r / R
            pts = Pk * (1 - sr) + Tk * sr
            pts[:, 1] += arch * math.sin(math.pi * sr)
            if r == 0:
                jv = np.where(corner > 0, 0.3, jawv)
            else:
                jv = np.full(K, jawv)
            rows.append(mb.add_verts(pts, jaw=jv, side=0, mouth=1.0) + np.arange(K))
        surf[name] = rows
    V = mb.verts()
    for name, want in (("roof", -1.0), ("floor", 1.0)):
        rows = surf[name]
        for r in range(R):
            for k in range(K - 1):
                idx = [rows[r][k], rows[r][k + 1], rows[r + 1][k + 1], rows[r + 1][k]]
                add_face_oriented(mb, V, idx, [(0, 0), (1, 0), (1, 1), (0, 1)], 1, np.array([0.0, want, 0.0]))
    # pared del fondo: une el borde trasero del paladar con el del suelo (lado izq. k=0 y der. k=K-1)
    for k in (0, K - 1):
        for r in range(R):
            idx = [surf["roof"][r][k], surf["roof"][r + 1][k], surf["floor"][r + 1][k], surf["floor"][r][k]]
            add_face_oriented(mb, V, idx, [(0, 0), (1, 0), (1, 1), (0, 1)], 1, np.array([0.0, 0.0, 1.0]))
