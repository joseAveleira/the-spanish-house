# Texturas del cuerpo pintadas con numpy en el espacio UV:
#  1) se rasteriza la malla en el atlas (posición 3D, normal, parte, AO... por texel),
#  2) se calcula la dirección del pelo en 3D y se proyecta a UV,
#  3) LIC (convolución a lo largo de las líneas de flujo) de ruido -> mechones y pelos,
#  4) color agutí (lomo pardo-gris, vientre gris-beige), piel desnuda (nariz, orejas,
#     patas, cola con escamas), normales de los mechones, rugosidad/AO y máscara de pelo.
# Colores en sRGB 0..1. Fila 0 = abajo (v = 0), como el búfer de píxeles de Blender.
import math
import os
import numpy as np
import bpy
import ms_params as P
import ms_util as U
import ms_body as B


def save_image(arr, path, quality=92, colorspace='sRGB'):
    h, w, ch = arr.shape
    name = os.path.splitext(os.path.basename(path))[0]
    img = bpy.data.images.new(name + "_tmp", w, h, alpha=(ch == 4))
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :ch] = np.clip(arr, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG' if path.lower().endswith(".png") else 'JPEG'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    out = bpy.data.images.load(path)
    out.name = name
    out.colorspace_settings.name = colorspace
    return out

# ====================================================================== rasterizado


def vertex_normals(V, F):
    N = np.zeros_like(V)
    for f in F:
        p = V[list(f)]
        n = np.zeros(3)
        for i in range(len(f)):
            n += np.cross(p[i], p[(i + 1) % len(f)])
        N[list(f)] += n
    return U.nrm(N)


def rasterize(mb, size, vattrs):
    """Devuelve dict de imágenes (H, W, ...) con atributos interpolados, máscara y la
    jacobiana dP/dpixel (Px, Py) por texel para proyectar direcciones."""
    H = W = size
    V = mb.verts()
    out = {k: np.zeros((H, W) + np.shape(a)[1:], np.float64) for k, a in vattrs.items()}
    out["P"] = np.zeros((H, W, 3))
    out["Px"] = np.zeros((H, W, 3))
    out["Py"] = np.zeros((H, W, 3))
    mask = np.zeros((H, W), bool)
    for f, uv in zip(mb.F, mb.FUV):
        f = list(f)
        for k in range(1, len(f) - 1):
            ids = [f[0], f[k], f[k + 1]]
            q = np.array([uv[0], uv[k], uv[k + 1]]) * [W, H] - 0.5
            p = V[ids]
            x0, x1 = int(math.floor(q[:, 0].min())), int(math.ceil(q[:, 0].max()))
            y0, y1 = int(math.floor(q[:, 1].min())), int(math.ceil(q[:, 1].max()))
            x0, y0 = max(x0, 0), max(y0, 0)
            x1, y1 = min(x1, W - 1), min(y1, H - 1)
            if x1 < x0 or y1 < y0:
                continue
            Q = np.array([q[1] - q[0], q[2] - q[0]]).T
            det = np.linalg.det(Q)
            if abs(det) < 1e-12:
                continue
            Qi = np.linalg.inv(Q)
            ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1]
            rel = np.stack([xs - q[0, 0], ys - q[0, 1]], -1)
            l12 = rel @ Qi.T
            l1, l2 = l12[..., 0], l12[..., 1]
            l0 = 1 - l1 - l2
            e = -0.02
            ins = (l0 >= e) & (l1 >= e) & (l2 >= e)
            if not ins.any():
                continue
            yy, xx = ys[ins], xs[ins]
            w0, w1, w2 = l0[ins], l1[ins], l2[ins]
            out["P"][yy, xx] = w0[:, None] * p[0] + w1[:, None] * p[1] + w2[:, None] * p[2]
            for kk, a in vattrs.items():
                av = a[ids]
                if av.ndim == 1:
                    out[kk][yy, xx] = w0 * av[0] + w1 * av[1] + w2 * av[2]
                else:
                    out[kk][yy, xx] = w0[:, None] * av[0] + w1[:, None] * av[1] + w2[:, None] * av[2]
            J = np.array([p[1] - p[0], p[2] - p[0]]).T @ Qi      # 3x2: dP/dx, dP/dy
            out["Px"][yy, xx] = J[:, 0]
            out["Py"][yy, xx] = J[:, 1]
            mask[yy, xx] = True
    out["mask"] = mask
    return out


def dilate(img, mask, n=6):
    """Rellena los huecos alrededor de las islas copiando vecinos (evita costuras)."""
    img = img.copy()
    m = mask.copy()
    for _ in range(n):
        acc = np.zeros_like(img)
        cnt = np.zeros(m.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, -1), (1, -1), (-1, 1)):
            mm = np.roll(np.roll(m, dy, 0), dx, 1)
            ii = np.roll(np.roll(img, dy, 0), dx, 1)
            if img.ndim == 3:
                acc += ii * mm[..., None]
            else:
                acc += ii * mm
            cnt += mm
        new = (~m) & (cnt > 0)
        if img.ndim == 3:
            img[new] = acc[new] / cnt[new][:, None]
        else:
            img[new] = acc[new] / cnt[new]
        m = m | new
    return img


def bilinear(img, x, y):
    H, W = img.shape
    x = np.clip(x, 0, W - 1.001)
    y = np.clip(y, 0, H - 1.001)
    x0 = np.floor(x).astype(np.int32)
    y0 = np.floor(y).astype(np.int32)
    fx, fy = x - x0, y - y0
    a = img[y0, x0]
    b = img[y0, x0 + 1]
    c = img[y0 + 1, x0]
    d = img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def lic(noise, flow, mask, L=10, wobble=None):
    """Convolución integral de línea: suaviza 'noise' a lo largo del campo 'flow' (H,W,2)."""
    H, W = noise.shape
    ys, xs = np.mgrid[0:H, 0:W].astype(np.float32)
    acc = noise.astype(np.float32).copy()
    wsum = np.ones((H, W), np.float32)
    fx = np.where(mask, flow[..., 0], 0).astype(np.float32)
    fy = np.where(mask, flow[..., 1], 0).astype(np.float32)
    for sgn in (1.0, -1.0):
        px, py = xs.copy(), ys.copy()
        for k in range(1, L + 1):
            ix = np.clip(np.rint(px).astype(np.int32), 0, W - 1)
            iy = np.clip(np.rint(py).astype(np.int32), 0, H - 1)
            px = px + sgn * fx[iy, ix]
            py = py + sgn * fy[iy, ix]
            w = 1.0 - k / (L + 1.0)
            acc += w * bilinear(noise, px, py)
            wsum += w
    return acc / wsum


def inner_depth(mask, n=6):
    """Nº de erosiones que sobrevive cada píxel (1 = borde de la isla)."""
    d = np.zeros(mask.shape)
    cur = mask.copy()
    for _ in range(n):
        d += cur
        cur = cur & np.roll(cur, 1, 0) & np.roll(cur, -1, 0) & np.roll(cur, 1, 1) & np.roll(cur, -1, 1)
    return d


def norm01(a, mask, lo=2, hi=98):
    v = a[mask]
    p0, p1 = np.percentile(v, lo), np.percentile(v, hi)
    return np.clip((a - p0) / max(p1 - p0, 1e-9), 0, 1)

# ====================================================================== AO por vértice


def vertex_ao(mb, extra_objs=(), rays=24, dist=0.006, seed=3):
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree
    V = mb.verts()
    F = [list(f) for f in mb.F]
    Vb = U.gl2bl(V)
    allv = [tuple(v) for v in Vb]
    allf = list(F)
    for o in extra_objs:
        base = len(allv)
        allv += [tuple(o.matrix_world @ v.co) for v in o.data.vertices]
        allf += [[base + i for i in p.vertices] for p in o.data.polygons]
    bvh = BVHTree.FromPolygons(allv, allf)
    N = U.gl2bl(vertex_normals(V, F))
    rng = np.random.default_rng(seed)
    # direcciones en el hemisferio (coseno)
    u1, u2 = rng.random(rays), rng.random(rays)
    r = np.sqrt(u1)
    th = 2 * math.pi * u2
    loc = np.stack([r * np.cos(th), r * np.sin(th), np.sqrt(1 - u1)], 1)
    ao = np.ones(len(V))
    for i in range(len(V)):
        n = N[i]
        a = np.array([1.0, 0, 0]) if abs(n[0]) < 0.9 else np.array([0, 1.0, 0])
        t = U.nrm(np.cross(n, a))
        b = np.cross(n, t)
        dirs = loc[:, 0:1] * t + loc[:, 1:2] * b + loc[:, 2:3] * n
        o = Vector(Vb[i] + n * 0.00006)
        hits = 0.0
        for d in dirs:
            h = bvh.ray_cast(o, Vector(d), dist)
            if h[0] is not None:
                hits += 1.0 - (h[3] / dist) ** 0.7
        ao[i] = 1.0 - hits / rays
    return ao

# ====================================================================== pintura


def srgb2lin(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def mixc(a, b, t):
    t = np.asarray(t)[..., None]
    return a * (1 - t) + np.asarray(b) * t


def paint_body(mb, info, ao, size=1024, seed=11):
    rng = np.random.default_rng(seed)
    H = W = size
    V = mb.verts()
    F = [list(f) for f in mb.F]
    Nv = vertex_normals(V, F)
    vat = {"N": Nv, "part": mb.attr("part", -1), "seg": mb.attr("seg", 0), "tpar": mb.attr("tpar", 0),
           "theta": mb.attr("theta", 0), "layer": mb.attr("layer", 0), "jaw": mb.attr("jaw", 0), "ao": ao}
    R = rasterize(mb, size, vat)
    m = R["mask"]
    Pp, Nn = R["P"], U.nrm(R["N"])
    part = np.rint(R["part"]).astype(int)
    seg = np.rint(R["seg"]).astype(int)
    tpar, theta, layer = R["tpar"], R["theta"], R["layer"]
    x, y, z = Pp[..., 0], Pp[..., 1], Pp[..., 2]
    trunk = m & (part == B.TRUNK)
    tail = m & (part == B.TAIL)
    ear = m & ((part == B.EAR_L) | (part == B.EAR_R))
    leg = m & (part >= B.FLEG_L)
    front = m & ((part == B.FLEG_L) | (part == B.FLEG_R))
    hind = m & ((part == B.HLEG_L) | (part == B.HLEG_R))

    # ---------------- dirección del pelo (2D, píxeles)
    flow = np.zeros((H, W, 2))
    f3 = np.zeros((H, W, 3))
    ths = np.where(theta > math.pi, theta - 2 * math.pi, theta)
    flank = np.abs(np.sin(ths))
    f3[..., 2] = -1.0
    f3[..., 1] = -0.55 * flank * U.smoothstep(0.65, 0.15, np.cos(ths))
    # en la cabeza el pelo sale de la nariz hacia atrás
    rad = U.nrm(Pp - P.NOSE_TIP)
    wh = U.smoothstep(0.028, 0.036, z)[..., None]
    f3 = f3 * (1 - wh) + rad * wh * 1.2
    # alrededor de los ojos se abre en abanico
    for k, sgn in (("L", 1), ("R", -1)):
        C = info["eyes"][k]["center"]
        d = Pp - C
        dn = np.linalg.norm(d, axis=-1)
        f3 += U.nrm(d) * (1.4 * np.exp(-(dn / 0.0024) ** 2))[..., None]
    f3 = f3 - Nn * (f3 * Nn).sum(-1, keepdims=True)
    J = np.stack([R["Px"], R["Py"]], -1)            # (H, W, 3, 2)
    JtJ = np.einsum("hwki,hwkj->hwij", J, J)
    Jtf = np.einsum("hwki,hwk->hwi", J, f3)
    det = JtJ[..., 0, 0] * JtJ[..., 1, 1] - JtJ[..., 0, 1] * JtJ[..., 1, 0]
    det = np.where(np.abs(det) < 1e-30, 1e-30, det)
    a = (JtJ[..., 1, 1] * Jtf[..., 0] - JtJ[..., 0, 1] * Jtf[..., 1]) / det
    b = (-JtJ[..., 1, 0] * Jtf[..., 0] + JtJ[..., 0, 0] * Jtf[..., 1]) / det
    fl = np.stack([a, b], -1)
    fl = fl / np.maximum(np.linalg.norm(fl, axis=-1, keepdims=True), 1e-12)
    flow[trunk] = fl[trunk]
    flow[tail | leg] = (1.0, 0.0)          # a lo largo de u: hacia la punta / hacia la pata
    flow[ear] = (0.0, 1.0)                 # de la base al borde
    wob = U.fbm2(np.arange(W)[None, :] / 24.0 + np.zeros((H, 1)), np.arange(H)[:, None] / 24.0 + np.zeros((1, W)), 3, seed)
    ang = (wob - 0.5) * 0.7
    ca, sa = np.cos(ang), np.sin(ang)
    flow = np.stack([flow[..., 0] * ca - flow[..., 1] * sa, flow[..., 0] * sa + flow[..., 1] * ca], -1)

    # ---------------- mechones (LIC)
    n1 = rng.random((H, W))
    strands = lic(n1, flow, m, L=11)
    strands = norm01(strands, m)
    yy, xx = np.mgrid[0:H, 0:W]
    n2 = U.fbm2(xx / 5.0, yy / 5.0, 2, seed + 5)
    clumps = norm01(lic(n2, flow, m, L=16), m)
    n3 = U.fbm2(xx / 2.2, yy / 2.2, 1, seed + 9)
    fine = norm01(lic(n3, flow, m, L=6), m)

    # ---------------- regiones
    D = U.smoothstep(0.30 * math.pi, 0.47 * math.pi, np.abs(ths) + 0.10 * (U.fbm2(xx / 30.0, yy / 30.0, 3, seed + 2) - 0.5))
    dn = np.linalg.norm(Pp - P.NOSE_TIP, axis=-1)
    rhin = trunk & (dn < 0.0019)
    nose_bare = U.smoothstep(0.0017, 0.0011, dn) * trunk
    eye_ring = np.zeros((H, W))
    eye_zone = np.zeros((H, W))
    for k in ("L", "R"):
        C = info["eyes"][k]["center"]
        de = np.linalg.norm(Pp - C, axis=-1)
        eye_ring = np.maximum(eye_ring, U.smoothstep(P.EYE_R * 1.42, P.EYE_R * 1.12, de))
        eye_zone = np.maximum(eye_zone, U.smoothstep(P.EYE_R * 2.4, P.EYE_R * 1.3, de))
    eye_ring *= trunk
    eye_zone *= trunk
    slit = info["slit_pts"]
    dl = np.full((H, W), 1.0)
    for sp in slit:
        dl = np.minimum(dl, np.linalg.norm(Pp - sp, axis=-1))
    lip = U.smoothstep(0.00055, 0.00018, dl) * trunk
    jawz = (R["jaw"] > 0.5) & trunk
    folls = np.zeros((H, W))
    for wsk in info["whiskers"]:
        dw = np.linalg.norm(Pp - wsk["base"], axis=-1)
        folls = np.maximum(folls, U.smoothstep(0.00022, 0.00008, dw))
    folls *= trunk
    # patas: piel desnuda en mano/pie/dedos
    sW = 0.5 * (info["fleg_L"]["sW"] + info["fleg_R"]["sW"])
    paw_f = front & ((seg != B.SEG_TUBE) | (tpar > sW - 0.015))
    paw_h = hind & ((seg != B.SEG_TUBE) | (tpar > 0.57))
    paw = paw_f | paw_h
    leg_fur = (front & (seg == B.SEG_TUBE)) * U.smoothstep(sW + 0.0, sW - 0.12, tpar) + \
              (hind & (seg == B.SEG_TUBE)) * U.smoothstep(0.60, 0.40, tpar)
    claw = leg & (seg == B.SEG_CLAW)
    ear_in = ear & (layer < 0.3)
    ear_out = ear & (layer > 0.7)
    ear_rim = ear & ~ear_in & ~ear_out

    # ---------------- albedo (sRGB)
    dors = np.array([0.285, 0.232, 0.180])
    vent = np.array([0.520, 0.480, 0.425])
    tip = np.array([0.075, 0.062, 0.052])
    band = np.array([0.470, 0.365, 0.240])
    under = np.array([0.170, 0.160, 0.158])
    col = np.zeros((H, W, 3)) + dors
    # pelo (tronco, patas, dorso de la oreja)
    hair = trunk | (leg & (seg == B.SEG_TUBE)) | ear_out
    Dh = np.where(trunk, D, np.where(ear_out, 0.85, 0.75))
    base = mixc(np.broadcast_to(vent, (H, W, 3)), dors, Dh)
    # cara: mejillas y barbilla más claras; hocico algo más pardo
    head = trunk & (z > 0.020)
    base = np.where((head & (D < 0.5))[..., None], mixc(base, [0.58, 0.54, 0.48], 0.30), base)
    hc = base.copy()
    legk = np.where(leg, 0.45, 1.0)
    tk = U.smoothstep(0.55, 0.85, strands) * (0.35 + 0.45 * Dh) * legk
    hc = mixc(hc, tip, tk)
    bd = U.smoothstep(0.35, 0.10, strands) * (0.20 + 0.30 * Dh)
    hc = mixc(hc, band, bd)
    hc = mixc(hc, under, (1 - clumps) ** 2.2 * 0.55)
    hc = hc * (0.90 + 0.20 * fine[..., None])
    col = np.where(hair[..., None], hc, col)
    # patas: el pelo se aclara hacia la muñeca
    col = np.where(leg[..., None] & ~paw[..., None], mixc(col, [0.62, 0.57, 0.52], 1 - leg_fur), col)
    # piel rosada de las patas, con pliegues y almohadillas
    skin_p = np.array([0.74, 0.55, 0.51])
    crease = U.fbm2(xx / 3.0, yy / 1.2, 2, seed + 21)
    pc = mixc(np.broadcast_to(skin_p, (H, W, 3)), [0.66, 0.46, 0.44], U.smoothstep(0.62, 0.8, crease) * 0.6)
    col = np.where(paw[..., None], pc, col)
    col = np.where(claw[..., None], mixc(np.broadcast_to([0.90, 0.86, 0.78], (H, W, 3)), [0.80, 0.62, 0.58],
                                         U.smoothstep(0.5, 0.1, tpar)), col)
    # oreja: cara interna rosa-gris con venillas, borde más oscuro
    veins = U.smoothstep(0.035, 0.0, np.abs(lic(rng.random((H, W)), flow, m, L=14) - 0.5)) * 0.25
    ein = mixc(np.broadcast_to([0.58, 0.45, 0.43], (H, W, 3)), [0.50, 0.30, 0.30], veins)
    ein = mixc(ein, [0.44, 0.38, 0.36], U.smoothstep(4.0, 1.0, inner_depth(ear_in, 5)) * 0.5)
    col = np.where(ear_in[..., None], ein, col)
    col = np.where(ear_rim[..., None], np.broadcast_to([0.47, 0.40, 0.38], (H, W, 3)), col)
    # cola: rosa-gris, más oscura por arriba, anillos de escamas
    L = info["trunk"]["tail_len"]
    tu = (xx + 0.5) / W
    tv = (yy + 0.5) / H
    s_t = (tu - B.UV_TAIL[0]) / (B.UV_TAIL[2] - B.UV_TAIL[0]) * L
    a_t = (tv - B.UV_TAIL[1]) / (B.UV_TAIL[3] - B.UV_TAIL[1])
    ring = s_t / 0.00031
    rowi = np.floor(ring)
    circ = 2 * math.pi * B.tail_radius(np.clip(s_t / L, 0, 1))
    cv = a_t * np.maximum(circ / 0.00055, 3)
    cv = cv + 0.5 * (rowi % 2)
    edge = np.maximum(U.smoothstep(0.80, 0.98, ring - rowi), U.smoothstep(0.88, 0.99, np.abs(cv - np.round(cv)) * 2))
    topd = 0.5 + 0.5 * np.cos(2 * math.pi * (a_t - 0.5))       # 1 arriba (a_t = 0.5)
    tcol = mixc(np.broadcast_to([0.55, 0.46, 0.44], (H, W, 3)), [0.38, 0.33, 0.32], topd * 0.75)
    tcol = mixc(tcol, [0.30, 0.25, 0.25], edge * 0.55)
    tcol = mixc(tcol, [0.20, 0.17, 0.16], U.smoothstep(0.92, 0.99, strands) * 0.4)   # pelillos
    col = np.where(tail[..., None], tcol, col)
    # nariz rosa, fosas nasales y filtro
    nc = np.broadcast_to([0.74, 0.50, 0.48], (H, W, 3))
    col = np.where(trunk[..., None], mixc(col, nc, nose_bare), col)
    for sgn in (1, -1):
        cn = np.array([0.00080 * sgn, 0.01075, 0.04125])
        dnos = np.linalg.norm((Pp - cn) / np.array([0.00030, 0.00020, 0.00030]), axis=-1)
        col = np.where(trunk[..., None], mixc(col, [0.25, 0.11, 0.11], U.smoothstep(1.3, 0.7, dnos) * 0.9), col)
    phil = trunk & (np.abs(x) < 0.00018) & (y < 0.0104) & (z > 0.0388)
    col = np.where(phil[..., None], mixc(col, [0.45, 0.28, 0.27], 0.6), col)
    col = np.where(trunk[..., None], mixc(col, [0.30, 0.22, 0.21], lip * 0.85), col)
    col = np.where(trunk[..., None], mixc(col, [0.10, 0.08, 0.07], eye_ring * 0.95), col)
    col = np.where(trunk[..., None], mixc(col, [0.12, 0.10, 0.09], folls * 0.9), col)
    # oclusión
    aot = np.clip(R["ao"], 0, 1)
    col = col * (0.50 + 0.50 * aot[..., None] ** 1.3)
    col = dilate(col, m, 8)

    # ---------------- altura -> normales
    hgt = np.zeros((H, W))
    hgt = np.where(hair, 0.55 * strands + 0.45 * clumps, hgt)
    nb = U.fbm2(xx / 1.6, yy / 1.6, 2, seed + 31)
    hgt = np.where(rhin | (nose_bare > 0.3), 0.3 * nb, hgt)
    hgt = np.where(tail, 1.0 - edge, hgt)
    hgt = np.where(paw, 0.6 * (1 - U.smoothstep(0.62, 0.8, crease)) + 0.4 * nb, hgt)
    hgt = np.where(ear_in, 0.4 * veins, hgt)
    hgt = dilate(hgt, m, 8)
    gx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 0.5
    gy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 0.5
    strength = np.where(hair, 1.25, np.where(tail, 0.9, np.where(paw, 0.8, 0.6)))
    strength = dilate(strength, m, 8)
    nm = np.stack([-gx * strength, -gy * strength, np.ones_like(hgt)], -1)
    nm = U.nrm(nm) * 0.5 + 0.5

    # ---------------- rugosidad / AO (ORM)
    rough = np.full((H, W), 0.72)
    rough = np.where(hair, 0.62 + 0.20 * (1 - strands) + 0.06 * (1 - clumps), rough)
    rough = np.where(paw, 0.50, rough)
    rough = np.where(claw, 0.32, rough)
    rough = np.where(tail, 0.40 + 0.15 * edge, rough)
    rough = np.where(ear_in, 0.48, rough)
    rough = np.where(trunk, rough * (1 - nose_bare) + 0.30 * nose_bare, rough)
    rough = np.where(trunk, rough * (1 - eye_ring) + 0.35 * eye_ring, rough)
    rough = np.where(trunk, rough * (1 - lip) + 0.40 * lip, rough)
    orm = np.stack([0.35 + 0.65 * aot, rough, np.zeros_like(rough)], -1)
    orm = dilate(orm, m, 8)

    # ---------------- máscara de pelo: R = longitud, G = densidad
    fl_len = np.zeros((H, W))
    dens = np.zeros((H, W))
    # tronco: lomo largo, vientre más corto, cabeza corta, hocico casi nada
    tl = 0.66 + 0.34 * D
    tl = np.where(z > 0.012, tl * (0.55 + 0.45 * U.smoothstep(0.028, 0.012, z)), tl)
    tl = tl * U.smoothstep(0.0022, 0.0075, dn)
    tl = tl * (1 - eye_zone * 0.75) * (1 - eye_ring)
    tl = tl * (1 - lip) * (1 - nose_bare)
    tl = np.where(jawz, tl * 0.6, tl)
    tl = tl * U.smoothstep(-0.0365, -0.0335, z)          # la base de la cola apenas tiene pelo
    fl_len = np.where(trunk, tl, fl_len)
    dens = np.where(trunk, (0.85 + 0.15 * U.smoothstep(0.024, 0.014, z)) * U.smoothstep(0.0, 0.04, tl), dens)
    fl_len = np.where(leg & (seg == B.SEG_TUBE), 0.45 * leg_fur, fl_len)
    dens = np.where(leg & (seg == B.SEG_TUBE), 0.7 * (leg_fur > 0.05), dens)
    fl_len = np.where(paw | claw, 0.0, fl_len)
    dens = np.where(paw | claw, 0.0, dens)
    fl_len = np.where(ear_out, 0.12, fl_len)
    dens = np.where(ear_out, 0.45, dens)
    fl_len = np.where(ear_in | ear_rim | tail, 0.0, fl_len)
    dens = np.where(ear_in | ear_rim | tail, 0.0, dens)
    fur = np.stack([fl_len, dens * (fl_len > 0.01), np.ones_like(fl_len), np.ones_like(fl_len)], -1)
    fur = dilate(fur, m, 8)
    fur[..., 2:] = 1.0
    stats = dict(trunk_px=int(trunk.sum()), tail_px=int(tail.sum()), ear_px=int(ear.sum()), leg_px=int(leg.sum()),
                 coverage=float(m.mean()))
    return dict(albedo=col, normal=nm, orm=orm, fur=fur, stats=stats)


def whisker_gradient(w=64, h=4):
    u = (np.arange(w) + 0.5) / w
    base = np.array([0.05, 0.045, 0.04])
    mid = np.array([0.24, 0.22, 0.20])
    tipc = np.array([0.62, 0.60, 0.57])
    c = np.where(u[:, None] < 0.35, base + (mid - base) * (u[:, None] / 0.35),
                 mid + (tipc - mid) * U.smoothstep(0.35, 1.0, u[:, None]))
    return np.repeat(c[None], h, 0)

# ====================================================================== materiales


def _gltf_output_group():
    g = bpy.data.node_groups.get('glTF Material Output')
    if g is None:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return g


def material(name, color=(0.5, 0.5, 0.5), rough=0.5, base_img=None, orm_img=None, normal_img=None,
             normal_strength=1.0, double=False):
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    nodes, links = nt.nodes, nt.links
    bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*srgb2lin(color).tolist(), 1.0)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = 0.0
    if base_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = base_img, (-700, 300)
        links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
    if orm_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = orm_img, (-900, 0)
        sep = nodes.new('ShaderNodeSeparateColor')
        sep.location = (-600, 0)
        links.new(t.outputs['Color'], sep.inputs['Color'])
        links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
        links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])
        gn = nodes.new('ShaderNodeGroup')
        gn.node_tree = _gltf_output_group()
        gn.location = (-300, -400)
        links.new(sep.outputs['Red'], gn.inputs['Occlusion'])
    if normal_img is not None:
        t = nodes.new('ShaderNodeTexImage')
        t.image, t.location = normal_img, (-900, -350)
        nmn = nodes.new('ShaderNodeNormalMap')
        nmn.location = (-600, -350)
        nmn.inputs['Strength'].default_value = normal_strength
        links.new(t.outputs['Color'], nmn.inputs['Color'])
        links.new(nmn.outputs['Normal'], bsdf.inputs['Normal'])
    m.use_backface_culling = not double
    return m
