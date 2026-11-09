# La cabeza de debajo de la cama: piezas (SDF), pose tumbada, ojos, pelo mojado y pintura.
# Usa las herramientas de la niña (tools/blender/crawler: cw_sdf, cw_util, cw_tex): misma escala y
# misma cara de base que Amparo, pero más chupada (sienes y mejillas hundidas, cuencas hondas,
# párpados retraídos, labios finos con la boca entreabierta), piel gris oscura y ojos amarillos.
# Ejes glTF (X = izquierda de la niña, Y arriba, Z al frente), metros. Las piezas se esculpen de pie
# (como en cw_body.py) y se mueven todas a la pose tumbada: de lado sobre la mejilla derecha, la
# coronilla hacia -X, el cuello hacia +X y la cara hacia +Z, algo girada hacia arriba (te mira).
import math
import numpy as np

import cw_sdf as S
from cw_sdf import Ellipsoid, Sphere, Cone, Fn, Piece, smax
import cw_util as U
from cw_util import smoothstep, fbm3, fbm2, vnoise3
import cw_tex as TX

HEAD_C = np.array([0.0, 1.142, -0.014])     # centro del cráneo (de pie)
EYE_C = np.array([0.0262, 1.1190, 0.0600])   # ojo izquierdo (de pie)
EYE_R = 0.0112
MOUTH_C = np.array([0.0, 1.0590, 0.0760])
ROLL = math.radians(16)                      # la cara, girada hacia arriba (hacia quien mira)
SINK = 0.003                                 # m que se hunde la mejilla en el suelo (aplastada)


def rx(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def rz(a):
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


# de pie -> tumbada: la cabeza de lado (arriba de pie = -X, izquierda = +Y) y luego girada hacia arriba
R_POSE = rx(-ROLL) @ rz(math.radians(90))


def hair_cap_fn():
    ell = Ellipsoid((0, 1.146, -0.016), (0.0742, 0.0872, 0.0922))
    n_f = U.nrm(np.array([0.0, -0.45, 0.89]))
    p_f = np.array([0.0, 1.160, 0.060])   # (la línea del pelo, algo más baja que la de Amparo)

    def fn(X, Y, Z):
        d = ell.eval(X, Y, Z)
        pf = (Y - p_f[1]) * n_f[1] + (Z - p_f[2]) * n_f[2]
        d = smax(d, pf, 0.004)
        d = smax(d, 1.066 - Y, 0.006)
        return d
    lo, hi = ell.bounds()
    return Fn(fn, lo, hi)


def head_pieces():
    """Piezas de pie (como cw_body.head_pieces, más chupada)."""
    P = []
    a = P.append
    # cuello largo (se pierde en lo oscuro), algo más ancho abajo, tendones suaves, nuez y nuca
    a(Piece(Cone((0, 0.925, -0.030), (0, 1.078, -0.010), 0.0355, 0.0298)))
    for s in (1, -1):
        a(Piece(Cone((s * 0.013, 0.998, 0.016), (s * 0.044, 1.080, -0.010), 0.0050, 0.0048), k=0.016))
    a(Piece(Ellipsoid((0, 1.012, 0.019), (0.0085, 0.015, 0.0072)), k=0.010))
    a(Piece(Ellipsoid((0, 1.040, -0.033), (0.027, 0.034, 0.017)), k=0.015))
    # cráneo y cara
    a(Piece(Ellipsoid((0, 1.142, -0.014), (0.0675, 0.0795, 0.0855))))
    a(Piece(Ellipsoid((0, 1.162, 0.028), (0.0575, 0.046, 0.046)), k=0.02))
    a(Piece(Ellipsoid((0, 1.098, 0.030), (0.0515, 0.035, 0.038)), k=0.02))
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.0445, 1.1050, 0.0445), (0.0160, 0.0092, 0.0148)), k=0.010))   # pómulos salientes
        a(Piece(Ellipsoid((s * 0.0675, 1.112, -0.010), (0.0085, 0.0255, 0.0155), rx(math.radians(-10))), k=0.006))  # orejas
    a(Piece(Ellipsoid((0, 1.1415, 0.0615), (0.0485, 0.0070, 0.0096)), k=0.016))               # arco de las cejas
    # nariz pequeña y afilada (de niña)
    a(Piece(Cone((0, 1.122, 0.0712), (0, 1.0945, 0.0828), 0.0040, 0.0052), k=0.009))
    a(Piece(Sphere((0, 1.0920, 0.0806), 0.0052), k=0.006))
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.0076, 1.0872, 0.0770), (0.0042, 0.0036, 0.0044)), k=0.004))
    # labios finos y agrietados, la boca entreabierta (mandíbula algo caída) y la barbilla
    a(Piece(Ellipsoid((0, 1.0662, 0.0730), (0.0150, 0.0036, 0.0046)), k=0.005))
    a(Piece(Ellipsoid((0, 1.0505, 0.031), (0.042, 0.022, 0.034)), k=0.018))
    a(Piece(Ellipsoid((0, 1.0350, 0.0535), (0.0168, 0.0118, 0.0128)), k=0.012))
    a(Piece(Ellipsoid((0, 1.0505, 0.0702), (0.0136, 0.0037, 0.0046)), k=0.005))
    # casquete de pelo (mojado, pegado al cráneo)
    a(Piece(hair_cap_fn(), k=0.004, tag="hair"))
    # cortes: sienes y mejillas hundidas, cuencas hondas, nariz y orejas
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.0655, 1.146, 0.027), (0.0100, 0.020, 0.018)), op="cut", k=0.012))
        a(Piece(Ellipsoid((s * 0.0455, 1.0780, 0.0455), (0.0115, 0.0140, 0.0135)), op="cut", k=0.014))
        a(Piece(Ellipsoid((s * 0.0262, 1.1212, 0.0632), (0.0180, 0.0132, 0.0164)), op="cut", k=0.007))
        a(Piece(Ellipsoid((s * 0.0050, 1.0824, 0.0812), (0.0024, 0.0018, 0.0034)), op="cut", k=0.002))
        a(Piece(Ellipsoid((s * 0.0725, 1.108, -0.006), (0.0040, 0.0135, 0.0075)), op="cut", k=0.003))
    # párpados pesados que tapan algo el iris por arriba y por abajo (mira fijo, sin parpadear)
    for s in (1, -1):
        a(Piece(Ellipsoid((s * 0.0262, 1.1268, 0.0609), (0.0143, 0.0055, 0.0107)), k=0.004))
        a(Piece(Ellipsoid((s * 0.0262, 1.1104, 0.0624), (0.0126, 0.0035, 0.0082)), k=0.004))
    # boca entreabierta (una rendija) y su cavidad, que no se coma los labios
    a(Piece(Ellipsoid((0, 1.0584, 0.0735), (0.0145, 0.0030, 0.0090)), op="cut", k=0.0015))
    a(Piece(Ellipsoid((0, 1.0580, 0.0530), (0.0140, 0.0095, 0.0130)), op="cut", k=0.004))
    return P


class Pose:
    """De pie -> tumbada: p' = R (p - HEAD_C) + t."""

    def __init__(self, t=(0.0, 0.0, 0.0)):
        self.R = R_POSE
        self.t = np.asarray(t, float)

    def p(self, q):
        return (np.asarray(q, float) - HEAD_C) @ self.R.T + self.t

    def d(self, v):
        return np.asarray(v, float) @ self.R.T

    def stand(self, P):
        return (np.asarray(P, float) - self.t) @ self.R + HEAD_C

    def pieces(self, pcs):
        return [pc.moved(self.R, self.t, HEAD_C) for pc in pcs]


def bounds(pcs, m):
    lo = np.full(3, np.inf)
    hi = -lo
    for pc in pcs:
        if pc.op != "add":
            continue
        a, b = pc.shape.bounds()
        lo, hi = np.minimum(lo, a), np.maximum(hi, b)
    return lo - m, hi + m


def head_grid(pose, res):
    pcs = pose.pieces(head_pieces())
    lo, hi = bounds(pcs, 4 * res + 0.004)
    G = S.grid_from_pieces(pcs, lo, hi, res, far=0.02)
    # aplastada contra el suelo (y = 0): la mejilla, plana
    G.clip_halfspace(1, 0.0, keep_above=True, k=0.0015)
    # el cuello acaba a oscuras (corte limpio, lejos de la cara)
    G.clip_halfspace(0, pose.p((0, 0.94, -0.03))[0], keep_above=False, k=0.002)
    return G, pcs


# ====================================================================== ojos
def eye_mesh(c, gaze, up, nseg=20, nring=9, a_max=0.6 * math.pi):
    """Casquete delantero del ojo (lo de detrás no se ve nunca) con el polo, el iris, hacia 'gaze'."""
    fwd = U.nrm(gaze)
    side = U.nrm(np.cross(up, fwd))
    up = np.cross(fwd, side)
    V = [c + fwd * EYE_R]
    F = []
    for i in range(1, nring + 1):
        a = a_max * (i / nring) ** 1.15
        for j in range(nseg):
            b = 2 * math.pi * j / nseg
            d = fwd * math.cos(a) + (up * math.cos(b) + side * math.sin(b)) * math.sin(a)
            V.append(c + d * EYE_R)
    # (caras hacia fuera: en three.js la piel es de una cara y se recortaría por detrás)
    for j in range(nseg):
        F.append((0, 1 + (j + 1) % nseg, 1 + j))
    for i in range(nring - 1):
        for j in range(nseg):
            a = 1 + i * nseg + j
            b = 1 + i * nseg + (j + 1) % nseg
            F.append((a, b, b + nseg, a + nseg))
    return np.array(V), F


# ====================================================================== pelo mojado
def sample_grid(G, P):
    P = np.asarray(P, float)
    inside = np.all((P > G.lo + G.h) & (P < G.lo + (G.n - 2) * G.h), axis=1)
    out = np.full(len(P), 0.05)
    if inside.any():
        out[inside] = G.sample(P[inside])
    return out


def grad_grid(G, P):
    e = G.h
    g = np.zeros((len(P), 3))
    for k in range(3):
        o = np.zeros(3)
        o[k] = e
        g[:, k] = sample_grid(G, P + o) - sample_grid(G, P - o)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def surface_along(pcs, c, d, r_max=0.16, step=0.001):
    """Primer punto de la superficie desde fuera hacia c, por la dirección d."""
    ts = np.arange(r_max, 0.0, -step)
    P = c[None] + d[None] * ts[:, None]
    f = S.eval_pieces(pcs, P)
    ins = np.nonzero(f < 0)[0]
    if len(ins) == 0:
        return c + d * 0.08
    k = max(ins[0], 1)
    f0, f1 = f[k - 1], f[k]
    w = f0 / max(f0 - f1, 1e-9)
    return c + d * (ts[k - 1] + (ts[k] - ts[k - 1]) * w)


def hair_roots(pose, pcs, seed=7):
    """Raíces (tumbada), dirección inicial, ancho y largo de cada mechón."""
    rng = np.random.default_rng(seed)
    hc = pose.p(HEAD_C)
    roots = []

    def flow_of(root):
        """Hacia dónde se tiende en el suelo: lejos de la cara y del cuello (detrás de la cabeza y
        más allá de la coronilla), según dónde nace."""
        d = root - hc
        back = smoothstep(0.01, -0.05, d[2])          # nace en la nuca o detrás
        crown = smoothstep(-0.01, -0.06, d[0])        # nace hacia la coronilla
        f = np.array([-(0.45 + 0.55 * crown), 0.0, -(0.25 + 0.75 * back)])
        a = rng.uniform(-0.35, 0.35)
        c, s = math.cos(a), math.sin(a)
        f = np.array([f[0] * c - f[2] * s, 0.0, f[0] * s + f[2] * c])
        return U.nrm(f)

    def add(az, el, comb, width, length, kind):
        a_, e_ = math.radians(az), math.radians(el)
        d_st = np.array([math.sin(a_) * math.cos(e_), math.sin(e_), math.cos(a_) * math.cos(e_)])
        dw = U.nrm(pose.d(d_st))
        root = surface_along(pcs, hc, dw) - dw * 0.0012
        flow = flow_of(root)
        cw = U.nrm(pose.d(U.nrm(np.asarray(comb, float))) * 0.5 + flow)
        cw = U.nrm(cw - dw * np.dot(cw, dw) + dw * 0.12)
        roots.append(dict(root=root, dir=cw, width=width, length=length, kind=kind, out=dw, flow=flow))

    # flequillo y frente: peinados hacia atrás (no tapan los ojos)
    for az in np.linspace(-50, 50, 8):
        add(az + rng.uniform(-3, 3), 55 + rng.uniform(-5, 5), (0.15 * math.sin(math.radians(az)), 0.5, -1.0), rng.uniform(0.012, 0.018), rng.uniform(0.20, 0.28), "front")
    # coronilla, lados y nuca: caen y se tienden en el suelo, mojados, en mechones anchos
    for az in np.concatenate([np.linspace(62, 175, 8), -np.linspace(62, 175, 8)]):
        for el in (20, 46):
            add(az + rng.uniform(-6, 6), el + rng.uniform(-6, 6), (math.copysign(0.6, az), -0.8, -0.3), rng.uniform(0.014, 0.022), rng.uniform(0.22, 0.33), "side")
    for az in np.linspace(-150, 150, 9):
        add(az + rng.uniform(-5, 5), 75 + rng.uniform(-6, 6), (0.2 * math.sin(math.radians(az)), 0.2, -1.0), rng.uniform(0.014, 0.022), rng.uniform(0.24, 0.33), "crown")
    for az in np.linspace(140, 220, 5):
        add(az + rng.uniform(-5, 5), -5 + rng.uniform(-5, 5), (0, -1.0, -0.4), rng.uniform(0.014, 0.020), rng.uniform(0.22, 0.30), "nape")
    # y por la frente, de la raya hacia la sien de abajo, por encima de las cejas
    for k, (az, el, ty) in enumerate(((22, 40, 1.168), (36, 34, 1.160), (12, 46, 1.178), (48, 30, 1.152))):
        a_, e_ = math.radians(az), math.radians(el)
        d_st = np.array([math.sin(a_) * math.cos(e_), math.sin(e_), math.cos(a_) * math.cos(e_)])
        dw = U.nrm(pose.d(d_st))
        root = surface_along(pcs, hc, dw) - dw * 0.0012
        target = pose.p(np.array([-0.045, ty, 0.050]))
        cw = U.nrm(target - root)
        roots.append(dict(root=root, dir=cw, width=0.010 + 0.002 * (k % 2), length=0.16 + 0.03 * (k % 3), kind="face", out=dw,
                          flow=U.nrm(np.array([-0.6, 0.0, -0.4]))))
    # mechones pegados al cráneo, peinados hacia la coronilla (tapan el casquete y caen al suelo detrás)
    for az in np.linspace(-62, 62, 7):
        for el in (50, 64, 80):
            add(az + rng.uniform(-4, 4), el + rng.uniform(-4, 4), (0.1 * math.sin(math.radians(az)), 1.0, -0.6), rng.uniform(0.012, 0.018), rng.uniform(0.20, 0.30), "scalp")
    # mechones mojados pegados a la cara: de la sien de arriba caen por la mejilla, la nariz y la boca
    # (por debajo del ojo de arriba) hasta el suelo
    for k, (az, el, tz) in enumerate(((70, 8, 0.0), (76, -2, 0.006), (64, 16, -0.004))):
        a_, e_ = math.radians(az), math.radians(el)
        d_st = np.array([math.sin(a_) * math.cos(e_), math.sin(e_), math.cos(a_) * math.cos(e_)])
        dw = U.nrm(pose.d(d_st))
        root = surface_along(pcs, hc, dw) - dw * 0.0012
        target = pose.p(np.array([-0.01, 1.072 - 0.012 * k, 0.080 + tz]))  # la nariz y la boca
        cw = U.nrm(target - root)
        roots.append(dict(root=root, dir=cw, width=0.006 + 0.0015 * k, length=0.12 + 0.02 * k, kind="face", out=dw,
                          flow=U.nrm(np.array([0.5, 0.0, 0.4]))))
    return roots


def simulate(roots, Gc, nseg=12, steps=320):
    n = len(roots)
    P = np.zeros((n, nseg + 1, 3))
    seg = np.array([r["length"] / nseg for r in roots])
    g_dir = np.array([0.0, -1.0, 0.0])
    face = np.array([r["kind"] in ("face", "scalp") for r in roots])   # (los que se pegan a la piel)
    for i, r in enumerate(roots):
        d = r["dir"]
        stiff = 0.25 if face[i] else 1.2
        for k in range(nseg + 1):
            dd = U.nrm(d + g_dir * (k / nseg) * stiff)
            P[i, k] = r["root"] + dd * seg[i] * k + r["out"] * 0.003 * min(k, 3)
    if face.any():  # los de la cara empiezan ya pegados a la piel
        fl = P[face].reshape(-1, 3)
        for _ in range(3):
            f = sample_grid(Gc, fl) - 0.0016
            fl = fl - grad_grid(Gc, fl) * f[:, None] * (np.abs(f) < 0.02)[:, None]
        P[face] = fl.reshape(-1, nseg + 1, 3)
    prev = P.copy()
    g = g_dir * 9.81 * (1 / 60.0) ** 2
    fixed = 2
    root_dir = np.array([r["dir"] for r in roots])
    flow = np.array([r["flow"] for r in roots])[:, None, :] * 0.00045   # lo tendido en el suelo, peinado hacia allí
    for _ in range(steps):
        vel = (P - prev) * 0.95
        prev = P.copy()
        # mojado: lo que toca la piel de la cara se queda pegado (sin velocidad ni peso)
        gk = np.ones(P[:, fixed:, :1].shape)
        if face.any():
            fv = P[face, fixed:]
            touch = (sample_grid(Gc, fv.reshape(-1, 3)) < 0.0035).reshape(fv.shape[:2])
            vf = vel[face, fixed:]
            vf[touch] = 0.0
            vel[face, fixed:] = vf
            gf = gk[face]
            gf[touch] = 0.0
            gk[face] = gf
        P[:, fixed:] += vel[:, fixed:] + g * gk
        on_floor = (P[:, fixed:, 1:2] < 0.012).astype(float)
        P[:, fixed:] += flow * on_floor
        for _ in range(4):
            for k in range(1, nseg + 1):
                if k <= fixed:
                    continue
                a, b = P[:, k - 1], P[:, k]
                dv = b - a
                L = np.linalg.norm(dv, axis=1, keepdims=True)
                corr = dv * (1 - seg[:, None] / np.maximum(L, 1e-9))
                if k - 1 < fixed:
                    P[:, k] -= corr
                else:
                    P[:, k - 1] += 0.5 * corr
                    P[:, k] -= 0.5 * corr
            # mojado: se pega (poca rigidez)
            P[:, fixed:-1] += 0.04 * (0.5 * (P[:, fixed - 1:-2] + P[:, fixed + 1:]) - P[:, fixed:-1])
            P[:, 1] = P[:, 0] + root_dir * seg[:, None]
            flat = P[:, fixed:].reshape(-1, 3)
            f = sample_grid(Gc, flat) - 0.0016
            bad = f < 0
            if bad.any():
                gr = grad_grid(Gc, flat[bad])
                flat[bad] = flat[bad] - gr * f[bad][:, None]
            flat[:, 1] = np.maximum(flat[:, 1], 0.0012)
            P[:, fixed:] = flat.reshape(n, -1, 3)
    return P


HAIR_VARIANTS = 8


def hair_cards(mb, roots, P, hc, seed=5):
    rng = np.random.default_rng(seed)
    n, m = P.shape[:2]
    for i, r in enumerate(roots):
        C = U.catmull(P[i], 2 * (m - 1) - 5)
        C = U.resample(C, m)
        T = np.gradient(C, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        out = U.nrm(C - hc)
        floor = smoothstep(0.016, 0.004, C[:, 1])[:, None]      # tendido en el suelo: plano hacia arriba
        out = U.nrm(out * (1 - floor) + np.array([0.0, 1.0, 0.0]) * floor)
        out = out - T * (out * T).sum(1, keepdims=True)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
        Bv = np.cross(T, out)
        v = np.linspace(0, 1, m)
        # mechón mojado: estrecho en la raíz, se abre al tenderse y acaba en punta
        w = r["width"] * (0.55 + 0.45 * smoothstep(0.0, 0.35, v)) * (1.0 - 0.6 * smoothstep(0.55, 1.0, v))
        lift = out * 0.0007                                          # (que no se meta en la piel ni en el suelo)
        var = rng.integers(0, HAIR_VARIANTS)
        u0 = var / HAIR_VARIANTS + 0.004
        u1 = (var + 1) / HAIR_VARIANTS - 0.004
        left = C - Bv * (w / 2)[:, None] + lift
        right = C + Bv * (w / 2)[:, None] + lift
        b0 = mb.add_verts(np.concatenate([left, right]))
        vv = 1.0 - v * (r["length"] / 0.34) * 0.98
        for k in range(m - 1):
            uv = np.array([[u0, vv[k]], [u1, vv[k]], [u1, vv[k + 1]], [u0, vv[k + 1]]])
            mb.add_face((b0 + k, b0 + m + k, b0 + m + k + 1, b0 + k + 1), uv, 0)
    return mb


def paint_hair(size=512, seed=91):
    """Mechones mojados (8 variantes en columnas): hebras que se juntan en punta. RGBA (fila 0 = abajo)."""
    rng = np.random.default_rng(seed)
    H, W = size, size
    rgba = np.zeros((H, W, 4))
    rgba[..., :3] = (0.028, 0.024, 0.021)
    cw = W // HAIR_VARIANTS
    ys = np.arange(H)
    vrel = (H - 1 - ys) / H                       # 0 en la raíz (arriba) ... 1 en la punta
    for k in range(HAIR_VARIANTS):
        x0 = k * cw
        tipx = cw * (0.5 + rng.uniform(-0.12, 0.12))
        for _ in range(22):
            xr = rng.uniform(4, cw - 4)
            Lf = rng.uniform(0.6, 1.0)
            conv = rng.uniform(0.55, 0.95)          # mojado: las hebras se juntan hacia la punta
            wav = rng.uniform(0.2, 1.2)
            ph = rng.uniform(0, 6.28)
            width = rng.uniform(0.8, 1.8)
            shade = rng.uniform(0.0, 1.0)
            ok = vrel < Lf
            xs = xr + (tipx - xr) * conv * (vrel / Lf) ** 1.2 + wav * np.sin(vrel * 9.0 + ph)
            taper = np.clip(1.0 - (vrel / Lf) ** 2.5, 0.2, 1.0)
            ww = np.maximum(width * taper, 0.35)
            c = np.array([0.022, 0.019, 0.017]) + np.array([0.060, 0.050, 0.040]) * shade
            for dxi in range(-3, 4):
                xi = np.floor(xs).astype(int) + dxi
                d = np.abs(xi + 0.5 - xs) / ww
                a = np.clip(1.0 - d, 0, 1) ** 0.6 * ok
                inb = (xi >= 0) & (xi < cw) & (a > 0)
                if not inb.any():
                    continue
                yy, xx, aa = ys[inb], x0 + xi[inb], a[inb]
                old = rgba[yy, xx, 3]
                tot = old + aa
                rgba[yy, xx, :3] = (rgba[yy, xx, :3] * old[:, None] + c[None] * aa[:, None]) / np.maximum(tot, 1e-6)[:, None]
                rgba[yy, xx, 3] = np.minimum(1.0, tot)
    rgba[..., :3] = np.where((rgba[..., 3] < 0.05)[..., None], np.array([0.025, 0.021, 0.018]), rgba[..., :3])
    return rgba                                    # (fila 0 = abajo, como Blender: la raíz queda arriba, v = 1)


# ====================================================================== pintura de la piel y los ojos
# (gris oscuro algo frío: bajo la luz cálida de la vela sigue viéndose gris, no beis)
SKIN = np.array([0.195, 0.208, 0.212])
LIVID = np.array([0.175, 0.162, 0.205])
GREEN = np.array([0.175, 0.195, 0.172])
VEIN = np.array([0.075, 0.085, 0.120])


def paint(G, pose, R, size, eyes, seed=21):
    """R: rasterizado (atributos 'N', 'region' (0 piel, 1 ojo), 'ao_v'). eyes: [(centro, mirada)].
    Devuelve albedo, normal, ORM y emisivo."""
    m = R["mask"]
    P = R["P"]
    reg = np.rint(R["region"]).astype(int)
    T, Bt, N = TX.tangent_frame(R)
    H = W = size
    alb = np.zeros((H, W, 3))
    rough = np.full((H, W), 0.5)
    emis = np.zeros((H, W, 3))
    nrm_w = N.copy()
    aof = np.ones((H, W))
    det = np.zeros((H, W, 3))
    # ---- piel
    sel = m & (reg == 0)
    Ps = P[sel]
    Q = Ps.copy()
    for _ in range(2):
        f = G.sample(Q)
        g = G.normals(Q)
        Q = Q - g * f[:, None]
    Nw = G.normals(Q)
    nrm_w[sel] = Nw
    aof[sel] = G.ao(Q, Nw, dists=(0.0012, 0.0025, 0.0045, 0.0075, 0.012), fall=0.85)
    Pst = pose.stand(Ps)
    x, y, z = Pst[:, 0], Pst[:, 1], Pst[:, 2]
    n1 = fbm3(Pst * 24.0, 4, seed)
    n2 = fbm3(Pst * 7.0, 3, seed + 5)
    n3 = fbm3(Pst * 11.0, 3, seed + 8)
    col = SKIN * (0.86 + 0.26 * n1[:, None])
    col = TX.mixc(col, LIVID, 0.55 * smoothstep(0.5, 0.75, n2))
    col = TX.mixc(col, GREEN, 0.45 * smoothstep(0.55, 0.8, n3))
    v = TX.ridge(fbm3(Pst * 40.0, 3, seed + 9))
    vm = smoothstep(0.85, 0.97, v) * smoothstep(0.3, 0.6, fbm3(Pst * 9.0, 2, seed + 13))
    temple = smoothstep(0.045, 0.066, np.abs(x)) * smoothstep(1.09, 1.13, y)
    neck = 1 - smoothstep(1.03, 1.07, y)
    col = TX.mixc(col, VEIN, 0.75 * vm * np.clip(temple + neck + 0.3, 0, 1))
    rgh = np.full(len(Ps), 0.42) + 0.12 * (n1 - 0.5)
    # cuencas negras y hondas, ojeras moradas, mejillas y sienes en sombra
    for s in (1, -1):
        e = np.array([0.0262 * s, 1.1195, 0.064])
        d = np.linalg.norm((Pst - e) * np.array([1.0, 1.2, 1.0]), axis=1)
        col = TX.mixc(col, np.array([0.035, 0.028, 0.03]), 0.92 * (1 - smoothstep(0.010, 0.025, d)))
        col = TX.mixc(col, np.array([0.12, 0.09, 0.12]), 0.5 * (1 - smoothstep(0.018, 0.034, d)) * (y < 1.112))
        rgh = np.where(d < 0.016, 0.3, rgh)
        ch = np.linalg.norm((Pst - np.array([0.0465 * s, 1.0775, 0.050])) / np.array([0.016, 0.018, 0.018]), axis=1)
        col = col * (1 - 0.35 * (1 - smoothstep(0.4, 1.0, ch)))[:, None]
    # labios finos, agrietados, gris morado oscuro
    lip = (1 - smoothstep(0.011, 0.019, np.abs(x))) * (1 - smoothstep(0.0045, 0.010, np.abs(y - 1.0585))) * smoothstep(0.060, 0.069, z)
    crack = smoothstep(0.78, 0.95, TX.ridge(vnoise3(np.stack([x * 900, y * 60, z * 60], 1), 4)))
    col = TX.mixc(col, np.array([0.17, 0.12, 0.14]), 0.85 * lip)
    col = TX.mixc(col, np.array([0.05, 0.03, 0.035]), 0.8 * lip * crack)
    rgh = np.where(lip > 0.5, 0.36, rgh)
    # boca: negra por dentro; dientes amarillentos, alguno falta
    cav = ((x / 0.0172) ** 2 + ((y - 1.0585) / 0.0115) ** 2 + ((z - 0.057) / 0.022) ** 2) < 1.15
    inside = cav & (z < 0.0742)
    col[inside] = (0.015, 0.008, 0.008)
    rgh[inside] = 0.25
    band = inside & (z > 0.059) & (np.abs(np.abs(y - 1.0585) - 0.0041) < 0.0024) & (np.abs(x) < 0.0132)
    tid = np.floor((x + 0.02) / 0.0046)
    gap = (np.abs(((x + 0.02) / 0.0046) - tid - 0.5) > 0.38) | (np.isin(tid, [1, 5, 6]) & (y < 1.0585)) | (np.isin(tid, [3]) & (y > 1.0585))
    teeth = band & ~gap
    col[teeth] = (0.40, 0.34, 0.22)
    rgh[teeth] = 0.32
    nos = (np.abs(np.abs(x) - 0.0052) < 0.004) & (np.abs(y - 1.0820) < 0.003) & (z > 0.078)
    col[nos] = col[nos] * 0.25
    # casquete: pelo negro mojado y pegado
    rr = Pst - np.array([0.0, 1.146, -0.016])
    capd = (rr[:, 0] / 0.0742) ** 2 + (rr[:, 1] / 0.0872) ** 2 + (rr[:, 2] / 0.0922) ** 2
    hairline = (y - 1.160) * -0.45 + (z - 0.060) * 0.89
    # (por la línea del pelo y no por la distancia al casquete: las sienes hundidas también son pelo)
    cap = (hairline < -0.002) & (y > 1.074) & (capd > 0.55)
    az = np.arctan2(rr[:, 0], rr[:, 2])
    el = np.arctan2(rr[:, 1], np.hypot(rr[:, 0], rr[:, 2]))
    streak = fbm2(az * 90.0, el * 6.0, 3, 41)
    hcol = TX.mixc(np.array([0.018, 0.016, 0.014]), np.array([0.06, 0.05, 0.042]), smoothstep(0.45, 0.85, streak))
    col[cap] = hcol[cap]
    rgh[cap] = 0.6
    # el lado del suelo, empolvado (pelusa y polvo de debajo de la cama); el cuello se pierde en lo oscuro
    down = smoothstep(-0.2, -0.75, Nw[:, 1]) * smoothstep(0.35, 0.65, fbm3(Pst * 30.0, 3, seed + 21))
    col = TX.mixc(col, np.array([0.36, 0.33, 0.29]), 0.4 * down * ~cap)
    rgh = np.where(down > 0.3, 0.85, rgh)
    col = col * (0.12 + 0.88 * smoothstep(0.96, 1.045, y))[:, None]
    alb[sel] = col
    rough[sel] = np.clip(rgh, 0.05, 1)
    # poros y arrugas finas (sobre la normal del campo)
    gp = TX.grad3(lambda Qq: fbm3(pose.stand(Qq) * 260.0, 2, 7), Ps)
    det[sel] += 0.00012 * gp
    gs = TX.grad3(lambda Qq: fbm2(np.arctan2(pose.stand(Qq)[:, 0], pose.stand(Qq)[:, 2] + 0.016) * 90.0, pose.stand(Qq)[:, 1] * 60.0, 2, 41), Ps)
    det[sel] += 0.00045 * gs * cap[:, None]   # (mechones pegados al cráneo, no una bola lisa)
    # ---- ojos: iris amarillo con su anillo oscuro, pupila, esclerótica sucia con venillas; mojados
    sel = m & (reg == 1)
    Pe = P[sel]
    acol = np.zeros((len(Pe), 3))
    em = np.zeros((len(Pe), 3))
    best = np.full(len(Pe), np.inf)
    for c, gz in eyes:
        dist = np.linalg.norm(Pe - c, axis=1)
        take = dist < best
        best = np.where(take, dist, best)
        dl = U.nrm(Pe - c)
        th = np.arccos(np.clip(dl @ U.nrm(gz), -1, 1))
        # ángulo alrededor del eje de la mirada (estrías del iris)
        up = np.array([0.0, 1.0, 0.0])
        sd = U.nrm(np.cross(up, gz))
        upp = np.cross(U.nrm(gz), sd)
        ang = np.arctan2(dl @ sd, dl @ upp)
        stri = fbm2(ang * 9.0, th * 30.0, 3, 61)
        iris = np.array([0.90, 0.64, 0.08]) * (0.65 + 0.6 * stri)[:, None]
        iris = TX.mixc(iris, np.array([0.98, 0.82, 0.30]), 0.8 * smoothstep(0.34, 0.25, th))
        iris = iris * (1 - 0.8 * smoothstep(0.36, 0.47, th))[:, None]
        scl = np.array([0.36, 0.32, 0.23]) * (0.85 + 0.2 * fbm2(ang * 4, th * 8, 2, 63))[:, None]
        vein = smoothstep(0.86, 0.97, TX.ridge(fbm2(ang * 14, th * 10, 3, 65))) * smoothstep(0.6, 1.3, th)
        scl = TX.mixc(scl, np.array([0.40, 0.14, 0.10]), 0.7 * vein)
        scl = scl * (1 - 0.45 * smoothstep(0.9, 1.6, th))[:, None]
        c_ = np.where((th < 0.47)[:, None], iris, scl)
        c_ = np.where((th < 0.19)[:, None], np.array([0.01, 0.008, 0.008]), c_)
        e_ = np.where(((th < 0.42) & (th > 0.2))[:, None], iris * 0.85, 0.0)
        acol = np.where(take[:, None], c_, acol)
        em = np.where(take[:, None], e_, em)
    alb[sel] = acol
    emis[sel] = em
    rough[sel] = 0.04
    nw = U.nrm(nrm_w - det)
    nmap = TX.encode_normal(nw, T, Bt, N)
    ao_v = R.get("ao_v", np.ones((H, W)))
    ao = np.clip(aof * (0.3 + 0.7 * ao_v), 0, 1)
    alb = alb * (0.5 + 0.5 * ao[..., None])
    orm = np.stack([ao, np.clip(rough, 0, 1), np.zeros((H, W))], -1)
    alb = TX.dilate(alb, m, 10)
    nmap = TX.dilate(nmap, m, 10)
    orm = TX.dilate(orm, m, 10)
    emis = TX.dilate(emis, m, 6)
    nmap[~TX.dilate(m.astype(float), m, 10).astype(bool)] = (0.5, 0.5, 1.0)
    return alb, nmap, orm, emis
