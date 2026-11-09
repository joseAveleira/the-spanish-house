# Pelo largo, liso y oscuro en tarjetas con alfa. Las raíces salen del casquete (raya al medio);
# cada mechón se deja caer con gravedad (cadena de Verlet) chocando con la cabeza, el cuerpo, los
# brazos y el suelo. En la pose de enlace el flequillo y los mechones delanteros cuelgan delante
# de la cara (la tapan) y llegan al suelo entre los antebrazos.
import math
import numpy as np

import cw_sdf as S
import cw_skel as K
from cw_skel import nrm, D
import cw_util as U
from cw_cloth import CUT_RECT, rect_uv, PART

HEAD_C = np.array([0.0, 1.142, -0.014])      # centro del cráneo (pie)
N_VARIANTS = 8
L_MAX = 0.52


def collision_grid(body, h=0.003):
    """Campo combinado (cabeza, torso, brazos) en una caja alrededor de la cabeza y los brazos."""
    pcs = body.posed["head"] + body.posed["torso"] + body.posed["arm_R"] + body.posed["hand_L"]
    lo = np.array([-0.30, -0.02, 0.05])
    hi = np.array([0.30, 0.48, 0.85])
    return S.grid_from_pieces(pcs, lo, hi, h, far=0.05)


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


def root_points(body, seed=7):
    """Raíces (mundo), dirección inicial y grupo (F delante / B detrás) de cada mechón."""
    rng = np.random.default_rng(seed)
    roots = []
    # (azimut desde el frente, elevación sobre el centro, nº, ancho, largo)
    groups = [
        ("front", np.linspace(-46, 46, 13), 50.0, 0.024, (0.42, 0.50)),
        ("front2", np.linspace(-38, 38, 8), 62.0, 0.020, (0.40, 0.48)),
        ("side", np.concatenate([np.linspace(58, 118, 7), -np.linspace(58, 118, 7)]), 28.0, 0.026, (0.40, 0.48)),
        ("side2", np.concatenate([np.linspace(64, 104, 4), -np.linspace(64, 104, 4)]), 46.0, 0.022, (0.38, 0.46)),
        ("crown", np.concatenate([np.linspace(132, 160, 3), -np.linspace(132, 160, 3)]), 52.0, 0.024, (0.30, 0.36)),
    ]
    head_pcs = body.posed["head"]
    hc_w = body.to_world("head", HEAD_C)
    for name, az_list, el, width, (l0, l1) in groups:
        for az in az_list:
            az_j = az + rng.uniform(-3, 3)
            el_j = el + rng.uniform(-4, 4)
            a, e = math.radians(az_j), math.radians(el_j)
            d_st = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
            p_st = HEAD_C + d_st * 0.12
            pw = body.to_world("head", p_st)
            dw = nrm(pw - hc_w)
            t, _ = S_shrink(head_pcs, hc_w, dw)
            root = hc_w + dw * (t - 0.0015)
            # dirección inicial: se aleja de la raya (lateral) y cae; los de delante peinan hacia la cara
            side_st = np.array([math.copysign(1.0, az_j) if abs(az_j) > 3 else 0.0, 0.0, 0.0])
            if name.startswith("front"):
                comb = np.array([0.25 * math.sin(a), -0.35, 1.0])
            elif name == "crown":
                comb = np.array([0.4 * math.sin(a), -0.3, -1.0])
            else:
                comb = side_st * 0.9 + np.array([0.0, -0.6, 0.15])
            cw = body.G["head"] @ nrm(comb)
            cw = cw - dw * np.dot(cw, dw) + dw * 0.15
            group = "F" if name.startswith("front") or (name.startswith("side") and abs(az) < 90) else "B"
            roots.append(dict(root=root, dir=nrm(cw), width=width * rng.uniform(0.85, 1.15),
                              length=rng.uniform(l0, l1), group=group, kind=name, out=dw))
    # mechones sueltos finos
    for k in range(10):
        az = rng.uniform(-70, 70)
        el = rng.uniform(35, 60)
        a, e = math.radians(az), math.radians(el)
        d_st = np.array([math.sin(a) * math.cos(e), math.sin(e), math.cos(a) * math.cos(e)])
        pw = body.to_world("head", HEAD_C + d_st * 0.12)
        dw = nrm(pw - hc_w)
        t, _ = S_shrink(head_pcs, hc_w, dw)
        root = hc_w + dw * (t - 0.0015)
        cw = body.G["head"] @ nrm(np.array([0.3 * math.sin(a), -0.4, 1.0]))
        cw = cw - dw * np.dot(cw, dw) + dw * 0.2
        roots.append(dict(root=root, dir=nrm(cw), width=0.007, length=rng.uniform(0.36, 0.48),
                          group="F", kind="fly", out=dw))
    return roots


def S_shrink(pcs, c, d, r_max=0.16, step=0.0015):
    ts = np.arange(r_max, 0.0, -step)
    P = c[None] + d[None] * ts[:, None]
    f = S.eval_pieces(pcs, P)
    inside = np.nonzero(f < 0)[0]
    if len(inside) == 0:
        return 0.08, False
    k = max(inside[0], 1)
    f0, f1 = f[k - 1], f[k]
    w = f0 / max(f0 - f1, 1e-9)
    return ts[k - 1] + (ts[k] - ts[k - 1]) * w, True


def simulate_strands(roots, Gc, nseg=11, steps=260, seed=3):
    rng = np.random.default_rng(seed)
    n = len(roots)
    P = np.zeros((n, nseg + 1, 3))
    seg = np.array([r["length"] / nseg for r in roots])
    for i, r in enumerate(roots):
        d = r["dir"]
        for k in range(nseg + 1):
            # empieza siguiendo la dirección inicial y se curva hacia abajo
            dd = nrm(d + np.array([0, -1.0, 0]) * (k / nseg) * 1.4)
            P[i, k] = r["root"] + dd * seg[i] * k + r["out"] * 0.004 * min(k, 3)
    prev = P.copy()
    g = np.array([0.0, -9.81, 0.0]) * (1 / 60.0) ** 2
    fixed = 2
    root_dir = np.array([r["dir"] for r in roots])
    for it in range(steps):
        vel = (P - prev) * 0.96
        prev = P.copy()
        P[:, fixed:] += vel[:, fixed:] + g
        for _ in range(4):
            # longitudes
            for k in range(1, nseg + 1):
                a, b = P[:, k - 1], P[:, k]
                dv = b - a
                L = np.linalg.norm(dv, axis=1, keepdims=True)
                corr = dv * (1 - seg[:, None] / np.maximum(L, 1e-9))
                if k <= fixed:
                    continue
                if k - 1 < fixed:
                    P[:, k] -= corr
                else:
                    P[:, k - 1] += 0.5 * corr
                    P[:, k] -= 0.5 * corr
            # rigidez suave (pelo liso)
            P[:, fixed:-1] += 0.06 * (0.5 * (P[:, fixed - 1:-2] + P[:, fixed + 1:]) - P[:, fixed:-1])
            P[:, 1] = P[:, 0] + root_dir * seg[:, None]
            # colisiones
            flat = P[:, fixed:].reshape(-1, 3)
            f = sample_grid(Gc, flat) - 0.0045
            bad = f < 0
            if bad.any():
                gr = grad_grid(Gc, flat[bad])
                flat[bad] = flat[bad] - gr * f[bad][:, None]
            flat[:, 1] = np.maximum(flat[:, 1], 0.0035)
            P[:, fixed:] = flat.reshape(n, -1, 3)
    return P


def build_cards(mb, roots, P, head_center_w, seed=5):
    rng = np.random.default_rng(seed)
    n, m = P.shape[:2]
    for i, r in enumerate(roots):
        C = U.catmull(P[i], 2 * (m - 1) - 5)
        C = U.resample(C, m)
        T = np.gradient(C, axis=0)
        T /= np.linalg.norm(T, axis=1, keepdims=True)
        # normal de la tarjeta: hacia fuera de la cabeza (o hacia delante si cuelga ante la cara)
        out = C - head_center_w
        if r["group"] == "F":
            out = out + np.array([0.0, 0.0, 0.06])
        out = out - T * (out * T).sum(1, keepdims=True)
        out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
        Bv = np.cross(T, out)
        v = np.linspace(0, 1, m)
        w = r["width"] * (1.0 - 0.45 * v ** 1.5)
        L = r["length"]
        var = rng.integers(0, N_VARIANTS)
        x0, y0, W_, H_ = CUT_RECT["hair"]
        u0 = x0 + W_ * var / N_VARIANTS + 0.003
        u1 = x0 + W_ * (var + 1) / N_VARIANTS - 0.003
        left = C - Bv * (w / 2)[:, None]
        right = C + Bv * (w / 2)[:, None]
        V = np.concatenate([left, right])
        b0 = mb.add_verts(V, part=np.full(2 * m, PART["hair"]), tpar=np.concatenate([v, v]),
                          theta=np.full(2 * m, 0.0 if r["group"] == "F" else 1.0))
        vv = y0 + H_ * (1.0 - v * (L / L_MAX))
        for k in range(m - 1):
            uv = np.array([[u0, vv[k]], [u1, vv[k]], [u1, vv[k + 1]], [u0, vv[k + 1]]])
            mb.add_face((b0 + k, b0 + m + k, b0 + m + k + 1, b0 + k + 1), uv, 0)
    return mb
