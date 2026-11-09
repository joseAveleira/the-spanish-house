# Texturas pintadas por código (numpy). Colores en sRGB 0..1. Fila 0 = abajo (v = 0),
# igual que el buffer de píxeles de Blender, así que no hay que voltear nada.
import math
import os
import numpy as np
import bpy
import dl_util as U

# ------------------------------------------------------------------ utilidades


def save_image(arr, path, quality=90):
    """Guarda un array (H,W,3|4) sRGB como JPEG (3 canales) o PNG (4 canales)."""
    h, w, ch = arr.shape
    name = os.path.splitext(os.path.basename(path))[0]
    img = bpy.data.images.new(name + "_tmp", w, h, alpha=(ch == 4))
    rgba = np.ones((h, w, 4), np.float32)
    rgba[..., :ch] = np.clip(arr, 0, 1)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = path
    img.file_format = 'PNG' if ch == 4 else 'JPEG'
    img.save(quality=quality)
    bpy.data.images.remove(img)
    out = bpy.data.images.load(path)
    out.name = name
    return out


def over(base, col, a):
    """Mezcla 'col' sobre 'base' con alfa a (N,)."""
    a = np.clip(a, 0, 1)[:, None]
    return base * (1 - a) + np.asarray(col) * a


def seg_dist(Q, a, b):
    """Distancia de los puntos Q (N,2) al segmento ab y parámetro t."""
    ab = b - a
    t = np.clip(((Q - a) @ ab) / max(ab @ ab, 1e-18), 0, 1)
    return np.linalg.norm(Q - (a + t[:, None] * ab), axis=1), t


def stroke(Q, pts, w0, w1, soft=0.5):
    """Cobertura de un trazo (polilínea) con grosor que pasa de w0 a w1."""
    pts = np.asarray(pts)
    lens = np.linalg.norm(np.diff(pts, axis=0), axis=1)
    tot = max(lens.sum(), 1e-12)
    acc = 0.0
    cov = np.zeros(len(Q))
    for i in range(len(pts) - 1):
        d, t = seg_dist(Q, pts[i], pts[i + 1])
        tt = (acc + t * lens[i]) / tot
        w = w0 + (w1 - w0) * tt
        cov = np.maximum(cov, 1 - U.smoothstep(w * soft, w, d))
        acc += lens[i]
    return cov


def voronoi_edges(p, cell, seed=0):
    """F2 - F1 de Voronoi 3D (distancia al borde de celda, en metros)."""
    q = p / cell
    base = np.floor(q).astype(np.int64)
    f1 = np.full(len(p), 1e9)
    f2 = np.full(len(p), 1e9)
    for dx in (-1, 0, 1):
        for dy in (-1, 0, 1):
            for dz in (-1, 0, 1):
                c = base + np.array([dx, dy, dz])
                jit = np.stack([U._hash(c[:, 0], c[:, 1], c[:, 2], seed + k) for k in range(3)], axis=1)
                d = np.linalg.norm(q - (c + jit), axis=1)
                f2 = np.where(d < f1, f1, np.minimum(f2, d))
                f1 = np.minimum(f1, d)
    return (f2 - f1) * cell

# ------------------------------------------------------------------ biscuit


BISQUE = np.array([0.890, 0.818, 0.752])


def _snap(fn, p, iters=8):
    p = np.array(p, np.float64)[None, :]
    for _ in range(iters):
        p = p - fn(p)[:, None] * U.sdf_grad(fn, p)
    return p[0]


def _eye_boundary(sdf, e, r, n_phi=360, n_rho=260, rho_max=0.013):
    """Radio del contorno visible del ojo (vista frontal) para cada ángulo."""
    phi = np.linspace(0, 2 * math.pi, n_phi, endpoint=False)
    rho = np.linspace(0, rho_max, n_rho)
    PH, RH = np.meshgrid(phi, rho, indexing='ij')
    X = e[0] + RH.ravel() * np.cos(PH.ravel())
    Z = e[2] + RH.ravel() * np.sin(PH.ravel())
    lo = np.full(len(X), -0.075)
    hi = np.full(len(X), -0.015)
    for _ in range(28):
        mid = 0.5 * (lo + hi)
        ins = sdf(np.stack([X, mid, Z], 1)) < 0
        hi = np.where(ins, mid, hi)
        lo = np.where(ins, lo, mid)
    ys = 0.5 * (lo + hi)
    rr = (X - e[0]) ** 2 + (Z - e[2]) ** 2
    yf = e[1] - np.sqrt(np.clip(r * r - rr, 0, None))
    vis = ((rr < r * r) & (yf < ys - 1e-4)).reshape(n_phi, n_rho)
    first_bad = np.argmax(~vis, axis=1)
    return phi, rho[np.maximum(first_bad - 1, 0)]


def paint_porcelain(ctx, size=1024, seed=11):
    """Atlas del biscuit: cabeza (v >= v0) y franja lisa para brazos/piernas (v < v0)."""
    H = W = size
    img = np.zeros((H, W, 3), np.float64)
    r0 = int(round(ctx["v0"] * H))
    sdf = ctx["sdf"]
    rng = np.random.default_rng(seed)

    # --- franja de miembros: biscuit con moteado periódico en u
    uu, vv = np.meshgrid((np.arange(W) + 0.5) / W, (np.arange(r0) + 0.5) / r0)
    n1 = U.tfbm2(uu, vv, 12, 2, 4, seed)
    n2 = U.tfbm2(uu, vv, 3, 1, 3, seed + 3)
    strip = BISQUE[None, None, :] * (0.965 + 0.07 * (n1[..., None] - 0.5))
    strip = strip * (1 - 0.10 * U.smoothstep(0.55, 0.8, n2)[..., None] * np.array([0.0, 0.25, 0.6]))
    img[:r0] = strip

    # --- cabeza: posición 3D de cada texel
    rows = np.arange(r0, H)
    UU, VV = np.meshgrid((np.arange(W) + 0.5) / W, (rows + 0.5) / H)
    az, el = ctx["uv_inv"](UU.ravel(), VV.ravel())
    d = ctx["dirs"](az, el)
    # estimación gruesa (1 de cada 4) y refinado por bisección
    dg = d.reshape(len(rows), W, 3)[::4, ::4]
    gshape = dg.shape[:2]
    tg = U.radial_surface(sdf, dg.reshape(-1, 3), 0.098, 0.010).reshape(gshape)
    ri = np.clip(np.arange(len(rows)) / 4.0, 0, tg.shape[0] - 1)
    ci = np.clip(np.arange(W) / 4.0, 0, tg.shape[1] - 1)
    r_lo = np.floor(ri).astype(int)
    c_lo = np.floor(ci).astype(int)
    r_hi = np.minimum(r_lo + 1, tg.shape[0] - 1)
    c_hi = np.minimum(c_lo + 1, tg.shape[1] - 1)
    fr = (ri - r_lo)[:, None]
    fc = (ci - c_lo)[None, :]
    tguess = (tg[r_lo][:, c_lo] * (1 - fc) + tg[r_lo][:, c_hi] * fc) * (1 - fr) + \
             (tg[r_hi][:, c_lo] * (1 - fc) + tg[r_hi][:, c_hi] * fc) * fr
    t = U.radial_refine(sdf, d, tguess.ravel(), span=0.005)
    p = d * t[:, None]
    N = len(p)
    X, Y, Z = p[:, 0], p[:, 1], p[:, 2]
    front = Y < -0.012

    # base: biscuit con manchas de envejecimiento
    n_small = U.fbm3(p * 420.0, 3, seed)
    n_big = U.fbm3(p * 70.0, 3, seed + 1)
    col = BISQUE[None, :] * (0.97 + 0.06 * (n_small[:, None] - 0.5))
    col = over(col, (0.84, 0.74, 0.60), 0.28 * U.smoothstep(0.5, 0.8, n_big))
    # rubor de mejillas, barbilla y párpados (desvaído e irregular)
    blot = U.fbm3(p * 160.0, 3, seed + 2)
    for s in (1, -1):
        c = np.array([s * 0.0218, -0.0378, -0.0228])
        w = np.exp(-np.sum((p - c) ** 2, axis=1) / (2 * 0.0098 ** 2))
        col = over(col, (0.83, 0.44, 0.41), 0.62 * w * (0.65 + 0.7 * (blot - 0.5)))
        e = ctx["eye_c"][s]
        c = e + np.array([0.0, -0.0098, 0.0078])
        w = np.exp(-np.sum((p - c) ** 2, axis=1) / (2 * 0.0048 ** 2))
        col = over(col, (0.72, 0.50, 0.46), 0.22 * w)
    w = np.exp(-np.sum((p - np.array([0.0, -0.0405, -0.0470])) ** 2, axis=1) / (2 * 0.0050 ** 2))
    col = over(col, (0.80, 0.52, 0.48), 0.16 * w)

    # cuarteado fino (craquelado) por zonas, con suciedad metida en las grietas
    vor = voronoi_edges(p, 0.0024, seed + 7)
    crack = 1 - U.smoothstep(0.000022, 0.00008, vor)
    mask = U.smoothstep(0.42, 0.62, U.fbm3(p * 55.0, 3, seed + 8))
    vor2 = voronoi_edges(p, 0.0011, seed + 9)
    crack2 = (1 - U.smoothstep(0.000015, 0.00005, vor2)) * U.smoothstep(0.55, 0.7, U.fbm3(p * 90.0, 2, seed + 10))
    k = np.clip(0.55 * crack * mask + 0.35 * crack2, 0, 1)
    col = col * (1 - k[:, None] * np.array([0.36, 0.40, 0.44]))

    # ---- ojos: rabito, línea del párpado, pestañas pintadas, lagrimal
    Q = np.stack([X, Z], 1)
    for s in (1, -1):
        e = ctx["eye_c"][s]
        phi_t, rho_t = _eye_boundary(sdf, e, ctx["eye_r"])
        near = front & (np.abs(X - e[0]) < 0.017) & (np.abs(Z - e[2]) < 0.014)
        idx = np.nonzero(near)[0]
        q = Q[idx]
        dx, dz = q[:, 0] - e[0], q[:, 1] - e[2]
        ph = np.mod(np.arctan2(dz, dx), 2 * math.pi)
        rb = np.interp(ph, np.r_[phi_t, 2 * math.pi], np.r_[rho_t, rho_t[0]])
        dist = np.hypot(dx, dz) - rb
        upper = np.sin(ph)                    # >0 mitad superior
        c = col[idx]
        # pliegue rojizo del párpado
        crease = np.exp(-((dist - 0.0031) / 0.00045) ** 2) * U.smoothstep(0.15, 0.6, upper)
        c = over(c, (0.62, 0.36, 0.31), 0.30 * crease)
        # línea del párpado superior (más gruesa en el centro) e inferior
        wl = 0.00026 + 0.00042 * np.clip(upper, 0, 1)
        lid = (1 - U.smoothstep(wl * 0.6, wl, dist)) * (dist > -0.0002) * U.smoothstep(0.05, 0.3, upper)
        c = over(c, (0.15, 0.09, 0.08), 0.92 * lid)
        low = (1 - U.smoothstep(0.00010, 0.00026, dist)) * (dist > -0.0002) * U.smoothstep(0.1, 0.4, -upper)
        c = over(c, (0.48, 0.30, 0.26), 0.55 * low)
        # pestañas: trazos que salen del contorno, inclinados hacia el rabillo
        lash = np.zeros(len(idx))
        outer = 0.0 if s > 0 else math.pi
        for i, a in enumerate(np.linspace(math.radians(30), math.radians(150), 13)):
            ang = a + rng.normal(0, 0.03)
            r_b = np.interp(ang, phi_t, rho_t)
            base = np.array([e[0], e[2]]) + (r_b + 0.00025) * np.array([math.cos(ang), math.sin(ang)])
            # dirección radial girada hacia el rabillo exterior
            tw = 0.35 * math.cos(ang - outer)
            dvec = np.array([math.cos(ang + tw * 0.6), math.sin(ang + tw * 0.6)])
            ln = 0.0021 + 0.0008 * math.sin(ang) + rng.normal(0, 0.00015)
            mid = base + dvec * ln * 0.55 + np.array([math.cos(outer), 0.0]) * 0.00025
            tip = base + dvec * ln + np.array([math.cos(outer), 0.0]) * 0.0006
            lash = np.maximum(lash, stroke(q, [base, mid, tip], 0.00030, 0.00007))
        for i, a in enumerate(np.linspace(math.radians(212), math.radians(328), 9)):
            ang = a + rng.normal(0, 0.04)
            r_b = np.interp(ang, phi_t, rho_t)
            base = np.array([e[0], e[2]]) + (r_b + 0.0002) * np.array([math.cos(ang), math.sin(ang)])
            dvec = np.array([math.cos(ang), math.sin(ang)])
            lash = np.maximum(lash, 0.7 * stroke(q, [base, base + dvec * 0.0013], 0.00016, 0.00005))
        c = over(c, (0.10, 0.07, 0.06), 0.95 * lash)
        # lagrimal
        a_in = math.pi if s > 0 else 0.0
        r_in = np.interp(a_in, phi_t, rho_t)
        dot_c = np.array([e[0], e[2]]) + (r_in + 0.0005) * np.array([math.cos(a_in), math.sin(a_in)])
        dd = np.linalg.norm(q - dot_c, axis=1)
        c = over(c, (0.70, 0.32, 0.29), 0.55 * (1 - U.smoothstep(0.00028, 0.00052, dd)))
        col[idx] = c

        # ceja fina y "plumeada"
        near_b = front & (np.abs(X - e[0]) < 0.016) & (Z > e[2] + 0.004) & (Z < e[2] + 0.017)
        ib = np.nonzero(near_b)[0]
        qb = Q[ib]
        cb = np.array([e[0] + s * 0.0006, e[2] + 0.0004])
        brow = np.zeros(len(ib))
        for a in np.linspace(math.radians(50), math.radians(130), 32):
            aj = a + rng.normal(0, 0.012)
            rr_ = 0.0119 + rng.normal(0, 0.00025)
            pos = cb + rr_ * np.array([math.cos(aj), math.sin(aj)])
            # tangente del arco hacia el extremo exterior de la ceja
            tang = s * np.array([math.sin(aj), -math.cos(aj)])
            # 0 = extremo interior, 1 = cola exterior
            tpos = (math.cos(aj) * s + 0.64) / 1.28
            tilt = 0.55 * (1 - tpos)
            dvec = tang * math.cos(tilt) + np.array([0, 1.0]) * math.sin(tilt)
            dvec /= np.linalg.norm(dvec)
            ln = 0.0019 * (0.6 + 0.4 * math.sin(aj))
            brow = np.maximum(brow, stroke(qb, [pos - dvec * ln * 0.5, pos + dvec * ln * 0.5], 0.00019, 0.00008))
        col[ib] = over(col[ib], (0.29, 0.19, 0.14), 0.85 * brow)

    # ---- boca: labios pintados (arco de cupido), comisura oscura y dientecillos
    zm0 = -0.0322
    im = np.nonzero(front & (np.abs(X) < 0.009) & (Z > -0.040) & (Z < -0.026))[0]
    xm, zz = X[im], Z[im]
    zm = zm0 - 0.0007 * (xm / 0.0062) ** 2
    ztop = zm + 0.0024 * np.sqrt(np.clip(1 - (xm / 0.0063) ** 2, 0, 1)) \
        - 0.0006 * np.exp(-(xm / 0.0011) ** 2) + 0.0003 * np.exp(-((np.abs(xm) - 0.0021) / 0.0012) ** 2)
    zbot = zm - 0.0028 * np.sqrt(np.clip(1 - (xm / 0.0054) ** 2, 0, 1))
    up_l = U.smoothstep(-0.00025, 0.00005, ztop - zz) * (zz >= zm - 0.0002)
    lo_l = U.smoothstep(-0.00025, 0.00005, zz - zbot) * (zz <= zm + 0.0002)
    lips = np.clip(up_l + lo_l, 0, 1)
    shade = np.exp(-((zz - zm) / 0.0011) ** 2)
    lipcol = np.array([0.60, 0.25, 0.22])[None, :] * (1 - 0.35 * shade[:, None])
    fade = 0.75 + 0.25 * U.fbm3(p[im] * 600.0, 2, seed + 4)
    c = col[im] * (1 - (lips * fade)[:, None]) + lipcol * (lips * fade)[:, None]
    gap = 0.00052 * np.sqrt(np.clip(1 - (xm / 0.0039) ** 2, 0, 1))
    hole = 1 - U.smoothstep(gap * 0.7, gap + 0.0001, np.abs(zz - zm))
    c = over(c, (0.20, 0.07, 0.06), hole)
    teeth = ((np.abs(xm) > 0.00035) & (np.abs(xm) < 0.0015) & (zz > zm + 0.00002) & (zz < zm + 0.00042)).astype(float)
    c = over(c, (0.86, 0.83, 0.76), teeth * hole)
    col[im] = c

    # orificios nasales pintados (puntos rojizos bajo la punta)
    for s in (1, -1):
        npnt = _snap(sdf, (s * 0.0020, -0.0440, -0.0212))
        dd = np.linalg.norm(p - npnt, axis=1)
        col = over(col, (0.55, 0.24, 0.21), 0.8 * (1 - U.smoothstep(0.00045, 0.0008, dd)))

    # ---- grieta capilar cruzando la mejilla derecha (x < 0) con una rama
    walk = [np.array([-0.0262, -0.0142])]
    ang = math.radians(-96)
    for i in range(26):
        ang += rng.normal(0, 0.22)
        ang = np.clip(ang, math.radians(-125), math.radians(-60))
        walk.append(walk[-1] + 0.0012 * np.array([math.cos(ang), math.sin(ang)]))
    branch = [walk[11]]
    ang = math.radians(-35)
    for i in range(7):
        ang += rng.normal(0, 0.3)
        branch.append(branch[-1] + 0.0009 * np.array([math.cos(ang), math.sin(ang)]))
    ic = np.nonzero(front & (X < -0.006) & (X > -0.045) & (Z < -0.008) & (Z > -0.050))[0]
    qc = Q[ic]
    core = np.maximum(stroke(qc, walk, 0.00011, 0.00006), 0.8 * stroke(qc, branch, 0.00008, 0.00003))
    halo = np.maximum(stroke(qc, walk, 0.0006, 0.0003, soft=0.0), 0.6 * stroke(qc, branch, 0.0004, 0.0002, soft=0.0))
    cc = col[ic] * (1 - 0.10 * halo[:, None])
    col[ic] = over(cc, (0.24, 0.19, 0.17), 0.9 * core)

    # desconchón en la barbilla (lado izquierdo)
    cpt = _snap(sdf, (0.0064, -0.0380, -0.0466))
    dv = p - cpt
    dd = np.linalg.norm(dv, axis=1)
    angn = U.fbm3(p * 1500.0, 2, seed + 12)
    rad = 0.0011 * (0.75 + 0.6 * angn)
    chip = 1 - U.smoothstep(rad * 0.85, rad, dd)
    rim = np.exp(-((dd - rad) / 0.00012) ** 2)
    col = over(col, (0.79, 0.75, 0.69), chip)
    col = over(col, (0.50, 0.45, 0.41), 0.5 * rim * (dd < 0.003))

    # cagaditas de mosca y manchas de agua
    pts = p[rng.choice(np.nonzero(front)[0], 46, replace=False)]
    for q3 in pts:
        rr_ = rng.uniform(0.00008, 0.00022)
        dd = np.linalg.norm(p - q3, axis=1)
        col = over(col, (0.28, 0.23, 0.19), 0.75 * (1 - U.smoothstep(rr_ * 0.5, rr_, dd)))
    for q3 in p[rng.choice(np.nonzero(front)[0], 3, replace=False)]:
        dd = np.linalg.norm(p - q3, axis=1)
        col = over(col, (0.70, 0.62, 0.48), 0.10 * np.exp(-(dd / 0.004) ** 2))

    # pelo bajo la peluca (por si asoma la piel) y sombra tras los tirabuzones
    elb = ctx["hairline"](az)
    hair = U.smoothstep(-math.radians(2.5), math.radians(1.0), el - elb)
    behind = U.smoothstep(math.radians(65), math.radians(85), np.abs(az)) * \
        U.smoothstep(-math.radians(9), -math.radians(1), el - elb)
    col = over(col, (0.10, 0.068, 0.048), np.maximum(hair, 0.85 * behind))
    # cuello más sucio hacia abajo (dentro del vestido)
    neck = U.smoothstep(math.radians(-48), math.radians(-75), el)
    col = col * (1 - 0.18 * neck[:, None])

    img[r0:] = col.reshape(len(rows), W, 3)
    return img

# ------------------------------------------------------------------ ojos


def paint_eyes(size=512, seed=21):
    u = (np.arange(size) + 0.5) / size
    UU, VV = np.meshgrid(u, u)
    x, z = (UU - 0.5) * 2, (VV - 0.5) * 2
    r = np.hypot(x, z)
    th = np.arctan2(z, x)
    iris_r, pupil_r = 0.60, 0.29
    # esclerótica amarillenta
    col = np.zeros((size, size, 3))
    col[:] = (0.84, 0.80, 0.72)
    col *= (1 - 0.25 * U.smoothstep(0.75, 1.0, r))[..., None]
    # iris casi negro con estrías radiales
    tt = (th + math.pi) / (2 * math.pi)
    streak = U.tfbm2(tt, np.clip(r, 0, 1), 96, 3, 3, seed)
    streak2 = U.tfbm2(tt, np.clip(r, 0, 1), 40, 2, 2, seed + 1)
    ir = np.stack([0.040 + 0.085 * streak, 0.026 + 0.050 * streak, 0.018 + 0.030 * streak], -1)
    ir *= (0.75 + 0.5 * streak2)[..., None]
    collar = np.exp(-((r - 0.36) / 0.05) ** 2)
    ir = ir * (1 + 0.30 * collar)[..., None]
    limbal = U.smoothstep(iris_r - 0.10, iris_r, r)
    ir = ir * (1 - 0.65 * limbal)[..., None]
    m_iris = 1 - U.smoothstep(iris_r - 0.012, iris_r + 0.012, r)
    col = col * (1 - m_iris[..., None]) + ir * m_iris[..., None]
    m_pupil = 1 - U.smoothstep(pupil_r - 0.02, pupil_r + 0.015, r)
    col = col * (1 - m_pupil[..., None]) + np.array([0.012, 0.009, 0.008]) * m_pupil[..., None]
    return col

# ------------------------------------------------------------------ pelo


def paint_hair(size=512, seed=31):
    """Mechones a lo largo de v (periódico). Devuelve (albedo, normal)."""
    u = (np.arange(size) + 0.5) / size
    UU, VV = np.meshgrid(u, u)
    h = 0.55 * U.tfbm2(UU, VV, 48, 2, 4, seed) + 0.45 * U.tfbm2(UU, VV, 150, 3, 3, seed + 1)
    h = (h - h.min()) / (h.max() - h.min())
    clump = U.tfbm2(UU, VV, 10, 1, 3, seed + 2)
    hh = np.clip(h * (0.7 + 0.6 * clump), 0, 1)
    dark = np.array([0.070, 0.046, 0.032])
    light = np.array([0.27, 0.18, 0.115])
    col = dark + (light - dark) * (hh ** 1.5)[..., None]
    dust = U.smoothstep(0.58, 0.85, U.tfbm2(UU, VV, 4, 4, 3, seed + 3))
    col = col * (1 - 0.3 * dust[..., None]) + np.array([0.34, 0.31, 0.28]) * 0.3 * dust[..., None]
    # normal en espacio tangente (convención OpenGL, +Y = +v)
    k = 5.0
    dhdu = (np.roll(hh, -1, 1) - np.roll(hh, 1, 1)) * 0.5
    dhdv = (np.roll(hh, -1, 0) - np.roll(hh, 1, 0)) * 0.5
    n = np.stack([-dhdu * k, -dhdv * k, np.ones_like(hh)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return col, n * 0.5 + 0.5

# ------------------------------------------------------------------ vestido


# franjas verticales del atlas del vestido (v de Blender)
BANDS = {
    "sock": (0.005, 0.095),
    "ribbon": (0.105, 0.155),
    "plain": (0.17, 0.60),
    "insert": (0.62, 0.84),
    "edge": (0.84, 0.985),
}


def paint_dress(size=512, seed=41):
    """Atlas RGBA del vestido: calcetín, cinta, batista, entredós de encaje y puntilla."""
    u = (np.arange(size) + 0.5) / size
    UU, VV = np.meshgrid(u, u)
    col = np.zeros((size, size, 3))
    alpha = np.ones((size, size))
    ivory = np.array([0.86, 0.81, 0.70])
    weave = U.tfbm2(UU, VV, 128, 128, 2, seed)
    stain = U.tfbm2(UU, VV, 3, 3, 4, seed + 1)
    # batista marfil
    col[:] = ivory * (0.95 + 0.08 * (weave[..., None] - 0.5))
    # alforzas sobre el entredós
    for vt in (0.565, 0.585):
        line = np.exp(-((VV - vt) / 0.0022) ** 2)
        sh = np.exp(-((VV - vt + 0.0045) / 0.0025) ** 2)
        col *= (1 + 0.08 * line - 0.12 * sh)[..., None]
    # entredós de encaje (opaco: los huecos se ven oscuros)
    b0, b1 = BANDS["insert"]
    m = (VV >= b0) & (VV < b1)
    lu = UU * 16.0
    lv = (VV - b0) / (b1 - b0)
    cu = (lu % 1.0) - 0.5
    cv = lv - 0.5
    rr = np.hypot(cu, cv * 2.2)
    holes = np.zeros_like(UU)
    holes = np.maximum(holes, 1 - U.smoothstep(0.07, 0.10, rr))                      # ojete central
    for k in range(8):
        a = 2 * math.pi * k / 8
        dd = np.hypot(cu - 0.26 * math.cos(a), (cv - 0.12 * math.sin(a)) * 2.2)
        holes = np.maximum(holes, 1 - U.smoothstep(0.035, 0.055, dd))                # pétalos
    net = (np.sin(UU * 2 * math.pi * 128) * np.sin(VV * 2 * math.pi * 128 * 1.0)) > 0.55
    ring = np.exp(-((rr - 0.40) / 0.03) ** 2)
    border = np.exp(-((lv - 0.06) / 0.025) ** 2) + np.exp(-((lv - 0.94) / 0.025) ** 2)
    lace = ivory * 1.04
    holecol = np.array([0.42, 0.37, 0.30])
    tex = lace * (1 - holes[..., None]) + holecol * holes[..., None]
    tex = np.where((net & (holes < 0.2) & (ring < 0.3) & (border < 0.4))[..., None], holecol * 1.3, tex)
    tex = tex * (1 + 0.12 * ring[..., None] + 0.1 * border[..., None])
    col = np.where(m[..., None], tex, col)
    # puntilla festoneada (con transparencia)
    e0, e1 = BANDS["edge"]
    m = VV >= e0
    lv = (VV - e0) / (e1 - e0)
    nsc = 12.0
    su = (UU * nsc) % 1.0
    edge_v = 0.70 + 0.27 * np.sqrt(np.clip(1 - ((su - 0.5) / 0.5) ** 2, 0, 1))
    picot = 0.025 * np.cos(su * 2 * math.pi * 6) ** 2
    inside = lv < edge_v + picot
    cu = su - 0.5
    eye_c = np.hypot(cu, (lv - 0.52) * 1.6)
    eyelets = (eye_c < 0.13)
    for k in range(5):
        a = math.pi * (0.1 + 0.8 * k / 4)
        dd = np.hypot(cu - 0.33 * math.cos(a), (lv - 0.30 - 0.33 * math.sin(a)) * 1.6)
        eyelets |= dd < 0.055
    meshh = (np.sin(UU * 2 * math.pi * 96) * np.sin(VV * 2 * math.pi * 96)) > 0.6
    a_edge = (inside & ~eyelets & ~(meshh & (lv > 0.15) & (eye_c > 0.18))).astype(float)
    a_edge[lv < 0.06] = 1.0
    alpha = np.where(m, a_edge, alpha)
    alpha[VV > e1] = 0.0
    col = np.where(m[..., None], ivory * 1.05 * (0.95 + 0.1 * weave[..., None]), col)
    # cinta del fajín: seda rosa desvaída con canutillo
    r0_, r1_ = BANDS["ribbon"]
    m = (VV >= r0_ - 0.006) & (VV < r1_ + 0.006)
    rib = 0.94 + 0.06 * np.sin(VV * 2 * math.pi * 170)
    sheen = 0.92 + 0.12 * np.exp(-(((VV - r0_) / (r1_ - r0_) - 0.35) / 0.25) ** 2)
    col = np.where(m[..., None], np.array([0.74, 0.58, 0.56]) * (rib * sheen)[..., None], col)
    # calcetín de algodón blanco con canalé
    s0, s1 = BANDS["sock"]
    m = VV < s1 + 0.004
    ribk = 0.93 + 0.07 * (np.sin(UU * 2 * math.pi * 72) > 0)
    knit = 0.96 + 0.06 * U.tfbm2(UU, VV, 72, 40, 2, seed + 5)
    col = np.where(m[..., None], np.array([0.90, 0.88, 0.83]) * (ribk * knit)[..., None], col)
    # amarilleo, polvo y manchas (más hacia el bajo)
    yell = 0.10 + 0.25 * U.smoothstep(0.45, 1.0, VV)
    col = col * (1 - yell[..., None] * np.array([0.0, 0.08, 0.26]))
    col = col * (1 - 0.10 * U.smoothstep(0.55, 0.8, stain)[..., None] * np.array([0.3, 0.5, 0.9]))
    grime = U.smoothstep(0.88, 1.0, VV) * 0.12
    col = col * (1 - grime[..., None])
    out = np.concatenate([col, alpha[..., None]], -1)
    return out

# ------------------------------------------------------------------ zapatos


def paint_shoes(size=256, seed=51):
    """Charol/cuero negro gastado. u = vuelta al pie (suela en u = 0.5), v = talón -> punta."""
    u = (np.arange(size) + 0.5) / size
    UU, VV = np.meshgrid(u, u)
    n = U.tfbm2(UU, VV, 16, 16, 4, seed)
    col = np.zeros((size, size, 3))
    col[:] = np.array([0.050, 0.045, 0.042])
    col *= (0.85 + 0.3 * n)[..., None]
    # rozaduras claras, más en la puntera
    sc = U.tfbm2(UU, VV, 48, 12, 3, seed + 1)
    scuff = U.smoothstep(0.66, 0.8, sc) * (0.3 + 0.7 * U.smoothstep(0.5, 1.0, VV))
    col = col * (1 - scuff[..., None]) + np.array([0.24, 0.22, 0.20]) * scuff[..., None]
    # suela marrón oscura con vira
    sole = U.smoothstep(0.36, 0.38, UU) * (1 - U.smoothstep(0.62, 0.64, UU))
    col = col * (1 - sole[..., None]) + (np.array([0.13, 0.095, 0.07]) * (0.8 + 0.4 * n)[..., None]) * sole[..., None]
    welt = np.exp(-((UU - 0.37) / 0.006) ** 2) + np.exp(-((UU - 0.63) / 0.006) ** 2)
    col = col * (1 + 0.8 * welt[..., None])
    return col
