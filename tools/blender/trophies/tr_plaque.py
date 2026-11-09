# Peanas de madera: escudo con bisel tallado (ciervo, jabalí), óvalo (corzo), peana torneada
# (perdiz) y la plaquita de latón. Malla explícita (no SDF): el barniz satinado enseña cualquier
# faceta, así que los perfiles van en anillos con normales suaves.
# El contorno del escudo es una cadena de arcos tangentes ("tortuga"), así los desplazamientos
# hacia dentro del bisel son exactos (mismo centro, otro radio) y no se cruzan.
# Ejes glTF; la cara trasera de las peanas de pared queda en z = 0 (no se genera: va contra la pared).
import math

import numpy as np

import tr_util as U

D = math.radians

# etiquetas por cara (las usa la pintura)
TAG_FRONT, TAG_BEVEL, TAG_SIDE, TAG_STAND, TAG_BRASS, TAG_SCREW = 1, 2, 3, 4, 60, 61


# ------------------------------------------------------------------ contornos


def _turtle(segs, deg_step=14.0, line_step=0.05):
    """Recorre segmentos [('arc', radio, giro_grados) | ('line', largo)] desde (0,0) mirando a +u,
    en sentido horario (el interior queda a la derecha). Devuelve puntos y normales interiores."""
    p = np.zeros(2)
    phi = 0.0
    P, N = [p.copy()], [np.array([math.sin(phi), -math.cos(phi)])]
    for sg in segs:
        if sg[0] == 'line':
            L = sg[1]
            n = max(1, int(math.ceil(L / line_step)))
            d = np.array([math.cos(phi), math.sin(phi)])
            for i in range(1, n + 1):
                P.append(p + d * L * i / n)
                N.append(np.array([math.sin(phi), -math.cos(phi)]))
            p = p + d * L
        else:
            r, turn = sg[1], D(sg[2])
            n = max(2, int(math.ceil(abs(sg[2]) / deg_step)))
            if turn < 0:      # giro a la derecha: centro a la derecha
                c = p + r * np.array([math.sin(phi), -math.cos(phi)])
                for i in range(1, n + 1):
                    a = phi + turn * i / n
                    P.append(c + r * np.array([-math.sin(a), math.cos(a)]))
                    N.append(np.array([math.sin(a), -math.cos(a)]))
            else:             # giro a la izquierda (cóncavo): centro a la izquierda
                c = p + r * np.array([-math.sin(phi), math.cos(phi)])
                for i in range(1, n + 1):
                    a = phi + turn * i / n
                    P.append(c + r * np.array([math.sin(a), -math.cos(a)]))
                    N.append(np.array([math.sin(a), -math.cos(a)]))
            phi += turn
            p = P[-1].copy()
    return np.array(P), np.array(N)


def shield_outline(W, H, notch=True):
    """Escudo de trofeo: cúpula central, dos muescas, orejas en las esquinas y punta redondeada
    abajo. Devuelve (puntos, normales interiores) en sentido antihorario (visto desde +Z), centrado
    en su caja. Radios mínimos >= 0,03·W/0,40 para que el bisel no se cruce."""
    k = W / 0.40
    th_og = 46.0

    def build(L1, Rog):
        segs = [('arc', 0.16 * k, -24.0)]
        if notch:
            segs += [('arc', 0.035 * k, 95.0), ('arc', 0.040 * k, -166.0)]
        else:
            segs += [('arc', 0.05 * k, -71.0)]
        segs += [('line', L1), ('arc', Rog, -th_og), ('arc', 0.032 * k, -(85.0 - th_og))]
        return _turtle(segs)

    def solve_R(L1):
        lo, hi = 0.05 * k, 3.0 * k
        for _ in range(60):
            mid = 0.5 * (lo + hi)
            P, _ = build(L1, mid)
            if P[-1, 0] > 0:
                lo = mid
            else:
                hi = mid
        return 0.5 * (lo + hi)

    lo, hi = 0.0, 2.0 * H
    for _ in range(50):
        L1 = 0.5 * (lo + hi)
        R = solve_R(L1)
        P, _ = build(L1, R)
        w = 2 * P[:, 0].max()
        h = P[:, 1].max() - P[:, 1].min()
        if h / w < H / W:
            lo = L1
        else:
            hi = L1
    P, N = build(0.5 * (lo + hi), solve_R(0.5 * (lo + hi)))
    P[-1, 0] = 0.0
    s = W / (2 * P[:, 0].max())
    P = P * s
    # mitad derecha (horaria desde arriba) -> contorno completo antihorario
    right = P[::-1]          # de abajo (centro) hacia arriba por la derecha
    rn = N[::-1]
    left = P[1:-1] * np.array([-1, 1])
    ln = N[1:-1] * np.array([-1, 1])
    Pf = np.concatenate([right, left])
    Nf = np.concatenate([rn, ln])
    cy = 0.5 * (Pf[:, 1].max() + Pf[:, 1].min())
    Pf[:, 1] -= cy
    return Pf, Nf


def oval_outline(a, b, n=72):
    t = np.linspace(0, 2 * np.pi, n, endpoint=False) - np.pi / 2
    P = np.stack([a * np.cos(t), b * np.sin(t)], 1)
    Nout = U.normalize(np.stack([np.cos(t) / a, np.sin(t) / b], 1))
    return P, -Nout


def _resample_closed(P, N, step):
    """Remuestrea un contorno cerrado con paso ~step (m) conservando las normales."""
    Q = np.vstack([P, P[:1]])
    M = np.vstack([N, N[:1]])
    s = U.arclen(Q)
    n = max(12, int(round(s[-1] / step)))
    t = np.linspace(0, s[-1], n, endpoint=False)
    Pr = np.stack([np.interp(t, s, Q[:, i]) for i in range(2)], 1)
    Nr = U.normalize(np.stack([np.interp(t, s, M[:, i]) for i in range(2)], 1))
    return Pr, Nr


# ------------------------------------------------------------------ peanas de pared


def plaque(outline, normals, profile, step=None, chunk=0.42, origin_y=0.0):
    """Peana: contorno 2D (antihorario), perfil [(s hacia dentro, z)] desde el canto trasero.
    Anillos del perfil (UV en tiras por tramos de 'chunk' m) + cara delantera plana (n-gono).
    Devuelve (MeshB, info) con el contorno interior y la z de la cara delantera."""
    P, N = (outline, normals) if step is None else _resample_closed(outline, normals, step)
    prof = np.asarray(profile, np.float64)
    n = len(P)
    mb = U.MeshB()
    rings = [np.concatenate([P + s * N, np.full((n, 1), z)], 1) for s, z in prof]
    rings = [r + np.array([0, origin_y, 0]) for r in rings]
    vlen = U.arclen(np.stack([prof[:, 0], prof[:, 1]], 1))
    # tramos a lo largo del contorno (islas manejables)
    per = U.arclen(np.vstack([P, P[:1]]))
    nch = max(1, int(math.ceil(per[-1] / chunk)))
    bounds = [int(round(i * n / nch)) for i in range(nch + 1)]
    for c in range(nch):
        idx = [i % n for i in range(bounds[c], bounds[c + 1] + 1)]
        m = len(idx)
        G = np.stack([r[idx] for r in rings], 0)            # (K, m, 3)
        ids = mb.verts(G.reshape(-1, 3)).reshape(len(prof), m)
        su = []
        for k in range(len(prof)):
            a = U.arclen(G[k])
            su.append(a - a[m // 2])                        # centrado: menos cizalla entre anillos
        Nn = N[idx]
        for k in range(len(prof) - 1):
            tag = TAG_SIDE if (abs(prof[k, 0] - prof[k + 1, 0]) < 1e-6) else TAG_BEVEL
            for j in range(m - 1):
                f = [ids[k, j], ids[k, j + 1], ids[k + 1, j + 1], ids[k + 1, j]]
                q = [(su[k][j], vlen[k]), (su[k][j + 1], vlen[k]), (su[k + 1][j + 1], vlen[k + 1]), (su[k + 1][j], vlen[k + 1])]
                e = [(prof[k, 0], 0, 0), (prof[k, 0], 0, 0), (prof[k + 1, 0], 0, 0), (prof[k + 1, 0], 0, 0)]
                pa, pb, pc = G[k, j], G[k, j + 1], G[k + 1, j + 1]
                fn = np.cross(pb - pa, pc - pa)
                out = np.r_[-(Nn[j] + Nn[j + 1]), 0.0]
                if np.dot(fn, out) + 0.5 * fn[2] * np.linalg.norm(out) < 0:
                    f, q, e = f[::-1], q[::-1], e[::-1]
                mb.face(f, q, tag, e)
    # cara delantera (el contorno va antihorario visto desde +Z: normal +Z)
    inner = rings[-1]
    ids = mb.verts(inner)
    mb.face(list(ids), inner[:, :2], TAG_FRONT, np.tile([prof[-1, 0], 0, 0], (n, 1)))
    return mb, {'inner': inner, 'z_front': prof[-1, 1]}


# perfil del bisel (s hacia dentro, z) para un grosor T: canto vertical, junquillo, gola y filete
def ogee_profile(T, w):
    s = np.array([0.0, 0.0, 0.12, 0.40, 0.72, 0.93, 1.06, 1.14])
    z = np.array([0.0, 0.30, 0.44, 0.66, 0.90, 0.995, 0.975, 1.0])
    return np.stack([s * w, z * T], 1)


def shield_plaque(W, H, T, bevel, notch=True):
    P, N = shield_outline(W, H, notch)
    mb, info = plaque(P, N, ogee_profile(T, bevel))
    info['outline'] = P
    return mb, info


def oval_plaque(a, b, T, bevel):
    P, N = oval_outline(a, b, n=48)
    mb, info = plaque(P, N, ogee_profile(T, bevel))
    info['outline'] = P
    return mb, info


# ------------------------------------------------------------------ peana torneada (perdiz)


def turned_stand(profile, sides=28):
    """Torno alrededor de Y: profile [(r, y)] de abajo arriba; tapas planas abajo y arriba."""
    prof = np.asarray(profile, np.float64)
    th = 2 * np.pi * np.arange(sides + 1) / sides
    R = len(prof)
    G = np.stack([prof[:, None, 0] * np.sin(th)[None, :], np.repeat(prof[:, None, 1], sides + 1, 1),
                  prof[:, None, 0] * np.cos(th)[None, :]], -1)
    vl = U.arclen(prof)
    circ = 2 * np.pi * prof[:, 0].max()
    UV = np.stack([np.repeat((th / (2 * np.pi) * circ)[None, :], R, 0), np.repeat(vl[:, None], sides + 1, 1)], -1)
    mb = U.MeshB()
    ids = mb.verts(G.reshape(-1, 3)).reshape(R, sides + 1)
    EX = np.stack([np.repeat(prof[:, None, 1], sides + 1, 1), np.repeat(prof[:, None, 0], sides + 1, 1),
                   np.zeros((R, sides + 1))], -1)
    for r in range(R - 1):
        for c in range(sides):
            f = (ids[r, c], ids[r, c + 1], ids[r + 1, c + 1], ids[r + 1, c])
            mb.face(f, (UV[r, c], UV[r, c + 1], UV[r + 1, c + 1], UV[r + 1, c]), TAG_STAND,
                    (EX[r, c], EX[r, c + 1], EX[r + 1, c + 1], EX[r + 1, c]))
    # tapas (n-gonos)
    for r, up in ((0, False), (R - 1, True)):
        ring = G[r, :-1]
        ii = mb.verts(ring)
        uv = ring[:, [0, 2]]
        mb.face(list(ii) if up else list(ii)[::-1], uv if up else uv[::-1], TAG_STAND,
                np.tile([prof[r, 1], prof[r, 0], 1.0], (sides, 1)))
    return mb      # perfil de abajo arriba + ángulo creciente: normales hacia fuera


# ------------------------------------------------------------------ plaquita de latón


def brass_plate(center, w, h, t, chamfer=0.0012, screws=True):
    """Placa fina con chaflán en la cara delantera (+Z) y dos tornillos de cabeza redonda."""
    cx, cy, cz = center
    mb = U.MeshB()
    hw, hh = w / 2, h / 2
    c = chamfer
    # anillos: trasero (z=0), canto (z=t-c), delantero chaflanado (z=t, inset c)
    def rect(ix, iy, z):
        return np.array([(cx - ix, cy - iy, cz + z), (cx + ix, cy - iy, cz + z),
                         (cx + ix, cy + iy, cz + z), (cx - ix, cy + iy, cz + z)])
    r0 = rect(hw, hh, 0.0)
    r1 = rect(hw, hh, t - c * 0.5)
    r2 = rect(hw - c, hh - c, t)
    for ra, rb, tag in ((r0, r1, TAG_BRASS), (r1, r2, TAG_BRASS)):
        ia, ib = mb.verts(ra), mb.verts(rb)
        for j in range(4):
            j1 = (j + 1) % 4
            f = (ia[j], ia[j1], ib[j1], ib[j])
            mb.face(f, [ra[j][:2], ra[j1][:2], rb[j1][:2], rb[j][:2]], tag)
    i2 = mb.verts(r2)
    mb.face(list(i2), r2[:, :2], TAG_BRASS, np.tile([1.0, 0, 0], (4, 1)))
    if screws:
        for sx in (-1, 1):
            sc = np.array([cx + sx * (hw - 0.0045), cy, cz + t])
            prof = [(0.0021, 0.0), (0.0019, 0.0006), (0.0012, 0.0011), (0.0, 0.0013)]
            th = 2 * np.pi * np.arange(9) / 8
            G = np.stack([[sc + np.array([r * math.sin(a), r * math.cos(a), y]) for a in th] for r, y in prof], 0)
            ids = mb.verts(G.reshape(-1, 3)).reshape(len(prof), 9)
            for r in range(len(prof) - 1):
                for k in range(8):
                    # orden invertido: así la cúpula mira hacia fuera
                    f = (ids[r, k], ids[r + 1, k], ids[r + 1, k + 1], ids[r, k + 1])
                    mb.face(f, [G[r, k, :2], G[r + 1, k, :2], G[r + 1, k + 1, :2], G[r, k + 1, :2]], TAG_SCREW)
    return mb
