# Cabeza de la muñeca: SDF analítico -> malla por proyección radial (diezmada),
# ojos de cristal y peluca (casquete con flequillo + tirabuzones).
# Todo se construye en coordenadas locales de cabeza (origen = centro del cráneo,
# sin ladear, -Y = cara) y al final se pasa al objeto doll_head (pivote = cuello).
import math
import numpy as np
import bpy
import dl_util as U
import dl_params as P

D = math.radians

# ------------------------------------------------------------------ SDF

_CUT_M = {s: P.rot_y(s * D(4.0)) for s in P.SIDES}     # almendra: rabillo algo caído


def _e(p, c, r):
    return U.sd_ellipsoid(p, c, r)


def head_sdf(p, with_neck=True):
    """Distancia con signo a la cabeza (coords locales de cabeza)."""
    d = _e(p, (0, 0.003, 0.004), (0.0435, 0.0465, 0.0445))                       # cráneo
    d = U.smin(d, _e(p, (0, -0.010, -0.020), (0.0348, 0.0372, 0.0355)), 0.012)   # cara
    for s in P.SIDES:
        d = U.smin(d, _e(p, (s * 0.0182, -0.0290, -0.0235), (0.0150, 0.0128, 0.0136)), 0.008)  # mofletes
    d = U.smin(d, _e(p, (0, -0.0262, -0.0432), (0.0132, 0.0138, 0.0122)), 0.008)  # mandíbula
    d = U.smin(d, _e(p, (0, -0.0350, -0.0482), (0.0085, 0.0062, 0.0066)), 0.004)  # barbilla
    d = U.smin(d, _e(p, (0, -0.0245, 0.0150), (0.0320, 0.0230, 0.0230)), 0.010)   # frente abombada
    # nariz chata de niña
    d = U.smin(d, U.sd_capsule(p, (0, -0.0418, -0.0040), (0, -0.0466, -0.0158), 0.0030), 0.004)
    d = U.smin(d, _e(p, (0, -0.0469, -0.0172), (0.0042, 0.0036, 0.0036)), 0.0025)
    for s in P.SIDES:
        d = U.smin(d, _e(p, (s * 0.0042, -0.0442, -0.0193), (0.0028, 0.0028, 0.0024)), 0.002)
    # labios pequeños
    d = U.smin(d, _e(p, (0, -0.0415, -0.0300), (0.0068, 0.0032, 0.0024)), 0.0022)
    d = U.smin(d, _e(p, (0, -0.0400, -0.0346), (0.0060, 0.0034, 0.0026)), 0.0022)
    # párpados superiores pesados
    for s in P.SIDES:
        e = P.EYE_C[s]
        d = U.smin(d, _e(p, (e[0] + s * 0.0004, e[1] - 0.0090, e[2] + 0.0060), (0.0102, 0.0040, 0.0031)), 0.0025)
    # cuencas: dejan ver el globo ocular
    for s in P.SIDES:
        e = P.EYE_C[s]
        cut = U.sd_ellipsoid_rot(p, (e[0], e[1] - 0.0115, e[2] - 0.0004), (0.0100, 0.0085, 0.0049), _CUT_M[s])
        d = U.smax(d, -cut, 0.0012)
    # boca entreabierta y filtrum
    d = U.smax(d, -_e(p, (0, -0.0432, -0.0322), (0.0042, 0.0040, 0.0008)), 0.0008)
    d = U.smax(d, -_e(p, (0, -0.0458, -0.0255), (0.0011, 0.0020, 0.0030)), 0.0010)
    if with_neck:
        # cuello vertical en el mundo (gira dentro del cuello del vestido)
        a = P.J_LOCAL + P.UP_LOCAL * 0.024
        b = P.J_LOCAL - P.UP_LOCAL * 0.017
        d = U.smin(d, U.sd_capsule(p, a, b, 0.0138), 0.0045)
    return d

# ------------------------------------------------------------------ esfera / UV


def sph_dirs(az, el):
    """az = 0 delante (-Y), positivo hacia +X; el = elevación."""
    ce = np.cos(el)
    return np.stack([np.sin(az) * ce, -np.cos(az) * ce, np.sin(el)], axis=-1)


def dir_angles(d):
    az = np.arctan2(d[:, 0], -d[:, 1])
    el = np.arcsin(np.clip(d[:, 2] / np.linalg.norm(d, axis=1), -1, 1))
    return az, el


def hairline_el(az):
    """Elevación (rad) del borde de la peluca en función del azimut (rad)."""
    xs = [0, 20, 38, 52, 62, 74, 88, 105, 130, 155, 180]
    ys = [13.5, 14.3, 16.0, 10.0, 0.0, -12.0, -20.0, -24.0, -28.0, -31.0, -33.0]
    a = np.degrees(np.abs(az))
    el = sum(np.interp(np.clip(a + o, 0, 180), xs, ys) for o in (-5, 0, 5)) / 3.0
    wave = 0.9 * np.sin(np.degrees(az) / 8.0) * np.clip(1 - a / 40.0, 0, 1)
    return np.radians(el + wave)


# atlas del biscuit: cabeza en v in [HEAD_V0, 1]; brazos y piernas en la franja de abajo
PU, PV = 2.6, 1.6
EL_C, EL_UP, EL_DN = D(-10.0), D(100.0), D(80.0)
HEAD_V0 = 0.1


def _warp(t, p):
    return np.sign(t) * (1 - (1 - np.abs(t)) ** p)


def _unwarp(g, p):
    return np.sign(g) * (1 - (1 - np.abs(g)) ** (1.0 / p))


def head_uv(az, el):
    u = 0.5 + 0.5 * _warp(az / math.pi, PU)
    e = el - EL_C
    en = np.clip(np.where(e >= 0, e / EL_UP, e / EL_DN), -1, 1)
    v = HEAD_V0 + (1 - HEAD_V0) * (0.5 + 0.5 * _warp(en, PV))
    return u, v


def head_uv_inv(u, v):
    az = math.pi * _unwarp(np.clip(2 * u - 1, -1, 1), PU)
    g = np.clip(((v - HEAD_V0) / (1 - HEAD_V0)) * 2 - 1, -1, 1)
    en = _unwarp(g, PV)
    el = EL_C + np.where(en >= 0, en * EL_UP, en * EL_DN)
    return az, el

# ------------------------------------------------------------------ piel


def build_skin(target_tris, n_az=224, n_el=168):
    az = -math.pi + 2 * math.pi * np.arange(n_az) / n_az
    el = -0.5 * math.pi + math.pi * np.arange(1, n_el) / n_el
    AZ, EL = np.meshgrid(az, el)
    AZ, EL = AZ.ravel(), EL.ravel()
    dirs = sph_dirs(AZ, EL)
    t = U.radial_surface(head_sdf, dirs, 0.098, 0.010)
    poles = np.array([[0, 0, -1.0], [0, 0, 1.0]])
    tp = U.radial_surface(head_sdf, poles, 0.098, 0.010)
    verts = np.vstack([dirs * t[:, None], poles * tp[:, None]])
    rows, cols = n_el - 1, n_az
    i_s, i_n = rows * cols, rows * cols + 1
    faces = U.grid_quads(rows, cols, wrap=True)
    faces += [[i_s, (c + 1) % cols, c] for c in range(cols)]
    faces += [[(rows - 1) * cols + c, (rows - 1) * cols + (c + 1) % cols, i_n] for c in range(cols)]
    # oculta lo que tapa la peluca (con margen)
    hidden = np.r_[EL > hairline_el(AZ) + D(7.0), [False, True]]
    faces = [f for f in faces if not hidden[f].all()]
    # UV por esquina
    u, v = head_uv(AZ, EL)
    uv = np.stack([np.r_[u, 0.5, 0.5], np.r_[v, HEAD_V0, 1.0]], axis=1)
    loops = []
    for f in faces:
        uu = uv[f].copy()
        pole = np.array([i >= i_s for i in f])
        if pole.any():
            uu[pole, 0] = uu[~pole, 0].mean()
        if uu[:, 0].max() - uu[:, 0].min() > 0.5:
            uu[uu[:, 0] < 0.5, 0] += 1.0
        loops.append(uu)
    # compacta vértices
    used = np.unique(np.concatenate([np.array(f) for f in faces]))
    remap = -np.ones(len(verts), np.int64)
    remap[used] = np.arange(len(used))
    faces = [[int(remap[i]) for i in f] for f in faces]
    ob = U.make_mesh("head_skin", verts[used], faces, np.concatenate(loops))
    m = ob.modifiers.new("dec", 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = min(1.0, target_tris / max(1, U.tri_count(ob)))
    m.use_collapse_triangulate = True
    U.apply_modifiers(ob)
    return ob

# ------------------------------------------------------------------ ojos


def eye_frame(s):
    g = P.rot_z(-s * P.GAZE_IN[s]) @ P.rot_x(-P.GAZE_UP) @ np.array([0.0, -1.0, 0.0])
    up = np.array([0.0, 0.0, 1.0])
    ue = up - g * np.dot(up, g)
    ue /= np.linalg.norm(ue)
    re = np.cross(g, ue)
    return g, re, ue


def build_eyes(n=16, rings=7, th_max=D(105.0)):
    obs = []
    for s in P.SIDES:
        c = P.EYE_C[s]
        g, re, ue = eye_frame(s)
        verts, uvs = [c + g * P.EYE_R], [(0.5, 0.5)]
        for k in range(1, rings + 1):
            th = th_max * k / rings
            for j in range(n):
                ph = 2 * math.pi * j / n
                q = math.cos(th) * g + math.sin(th) * (math.cos(ph) * re + math.sin(ph) * ue)
                verts.append(c + q * P.EYE_R)
                uvs.append((0.5 + 0.5 * math.sin(th) * math.cos(ph), 0.5 + 0.5 * math.sin(th) * math.sin(ph)))
        faces = [[0, 1 + (j + 1) % n, 1 + j] for j in range(n)]
        for k in range(rings - 1):
            a, b = 1 + k * n, 1 + (k + 1) * n
            faces += [[a + j, a + (j + 1) % n, b + (j + 1) % n, b + j] for j in range(n)]
        uvs = np.array(uvs)
        obs.append(U.make_mesh("eye%d" % s, np.array(verts), faces, U.loops_uv(faces, uvs), ref_center=c))
    return obs

# ------------------------------------------------------------------ peluca


def build_cap(n_az=48, n_s=12):
    t = -1 + 2 * np.arange(n_az) / n_az
    az = math.pi * np.sign(t) * np.abs(t) ** 1.3
    s_rows = np.r_[[(k / (n_s - 1)) ** 0.8 * 0.975 for k in range(1, n_s)], 1.0]
    elb = hairline_el(az)
    S, AZ = np.meshgrid(s_rows, az, indexing='ij')
    EL = 0.5 * math.pi - S * (0.5 * math.pi - elb[None, :])
    dirs = sph_dirs(AZ.ravel(), EL.ravel())
    th = U.radial_surface(head_sdf, dirs, 0.098, 0.010)
    sv = S.ravel()
    aa = np.abs(AZ.ravel())
    front = 1.0 - U.smoothstep(D(40), D(62), aa)                # 1 en el flequillo
    side = U.smoothstep(D(45), D(80), aa) * (1.0 - 0.5 * U.smoothstep(D(140), D(180), aa))
    off = 0.0040 + 0.0032 * (1 - sv) ** 1.5
    off += 0.0024 * side * np.sin(np.pi * np.clip(sv, 0, 1)) ** 0.8     # volumen en los lados
    off += 0.0014 * (U.fbm3(dirs * 24.0, 3, seed=5) - 0.5) * (sv < 0.95)  # mechones
    # flequillo: canto redondeado metido en la piel; lados y nuca: se abre para enlazar
    # con los tirabuzones que salen por debajo
    edge = 0.0034 * front + 0.0062 * (1 - front)
    last = -0.0004 * front + 0.0048 * (1 - front)
    off = np.where(sv >= 0.999, last, off)
    off = np.where((sv > 0.96) & (sv < 0.999), edge, off)
    verts = dirs * (th + off)[:, None]
    crown = np.array([[0, 0, 1.0]])
    tc = U.radial_surface(head_sdf, crown, 0.098, 0.010)
    verts = np.vstack([verts, crown * (tc + 0.0072)[:, None]])
    rows, cols = len(s_rows), n_az
    ic = rows * cols
    faces = U.grid_quads(rows, cols, wrap=True)
    faces += [[ic, (c + 1) % cols, c] for c in range(cols)]
    u0 = (AZ.ravel() / (2 * math.pi) + 0.5)
    uv = np.stack([np.r_[u0, 0.5], np.r_[sv * 1.8, 0.0]], axis=1)
    loops = U.loops_uv(faces, uv, wrap_u=True)
    loops[:, 0] *= 3.0
    return U.make_mesh("hair_cap", verts, faces, loops, ref_center=(0, -0.004, -0.004))


RINGLET_AZ = [80, 93, 106, 119, 132, 145, 158, 171, -176, -163, -150, -137, -124, -111, -98, -85]
RINGLET_ZMIN = 0.2050     # el extremo nunca baja de aquí (no choca con hombros al girar)


def build_ringlets(seed=3):
    rng = np.random.default_rng(seed)
    down = -P.UP_LOCAL
    obs = []
    for k, azd in enumerate(RINGLET_AZ):
        az = D(azd + rng.uniform(-3, 3))
        el = hairline_el(np.array([az]))[0] + D(5.0)
        d = sph_dirs(np.array([az]), np.array([el]))
        t0 = U.radial_surface(head_sdf, d, 0.098, 0.010)[0]
        top = d[0] * (t0 - 0.0005)
        rc = 0.0045 + rng.uniform(-0.0004, 0.0004)
        bulge = 0.0011
        pitch = rng.uniform(0.0086, 0.0100)
        # largo: el extremo inferior queda por encima de RINGLET_ZMIN (en la muñeca)
        z_top = P.head_to_doll(top)[2]
        length = float(np.clip(z_top - RINGLET_ZMIN - 0.004, 0.02, 0.046))   # el eje baja en vertical
        hs = np.linspace(0.0, length, 18)
        axis = top[None, :] + hs[:, None] * down[None, :]
        # separa el eje de la cabeza (salvo el arranque, que va bajo el casquete)
        out = rc + bulge + 0.0012
        for _ in range(6):
            dd = head_sdf(axis)
            g = U.sdf_grad(head_sdf, axis)
            need = np.clip(out - dd, 0, None) * U.smoothstep(0.002, 0.010, hs)
            axis = axis + g * need[:, None] * 0.9
        for _ in range(3):
            axis[1:-1] = 0.25 * axis[:-2] + 0.5 * axis[1:-1] + 0.25 * axis[2:]
        hand = 1 if azd > 0 else -1
        obs.append(_ringlet_mesh("ringlet%d" % k, axis, rc, bulge, pitch, hand, rng.uniform(0, 2 * math.pi), k * 0.137))
    return obs


def _ringlet_mesh(name, axis, rc, bulge, pitch, hand, phase, uoff, per_turn=7, bs=(-0.07, 0.33, 0.67, 1.07)):
    axis = U.resample(axis, 40)
    T, N, B = U.frames(axis, up=(0.0, -1.0, 0.0))
    seg = np.r_[0.0, np.cumsum(np.linalg.norm(np.diff(axis, axis=0), axis=1))]
    L = seg[-1]
    turns = L / pitch - 1.0
    na = int(math.ceil(turns * per_turn)) + 1
    a_vals = np.linspace(0.0, turns, na)
    verts, uvs = [], []
    for a in a_vals:
        for b in bs:
            h = np.clip(pitch * (a + b), 0.0, L)
            idx = np.interp(h, seg, np.arange(len(seg)))
            i0 = int(min(idx, len(seg) - 2))
            f = idx - i0
            c = axis[i0] * (1 - f) + axis[i0 + 1] * f
            n_ = N[i0] * (1 - f) + N[i0 + 1] * f
            b_ = B[i0] * (1 - f) + B[i0 + 1] * f
            hn = h / L
            taper = (0.55 + 0.45 * U.smoothstep(0.0, 0.18, hn)) * (1.0 - 0.55 * U.smoothstep(0.72, 1.0, hn))
            bump = math.sin(math.pi * min(max(b, 0.0), 1.0)) ** 0.7
            r = (rc + bulge * bump) * taper
            th = hand * 2 * math.pi * a + phase
            verts.append(c + r * (math.cos(th) * n_ + math.sin(th) * b_))
            uvs.append((uoff + 0.25 * (b - bs[0]), a * 0.32))
    nb = len(bs)
    faces = []
    for i in range(na - 1):
        for j in range(nb - 1):
            q = [i * nb + j, (i + 1) * nb + j, (i + 1) * nb + j + 1, i * nb + j + 1]
            faces.append(q if hand > 0 else q[::-1])
    uvs = np.array(uvs)
    return U.make_mesh(name, np.array(verts), faces, U.loops_uv(faces, uvs))

# ------------------------------------------------------------------ montaje


def to_head_object(ob):
    """Pasa los vértices de coords locales de cabeza a coords del objeto doll_head."""
    me = ob.data
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    v = P.head_to_obj(v.reshape(-1, 3))
    me.vertices.foreach_set("co", v.ravel())
    me.update()


def build_head(mats):
    """Devuelve el objeto doll_head (sin padre) y el número de vértices de piel."""
    skin = build_skin(P.HEAD_SKIN_TRIS)
    skin.data.materials.append(mats["doll_porcelain"])
    eyes = build_eyes()
    for e in eyes:
        e.data.materials.append(mats["doll_eyes"])
    hair = [build_cap()] + build_ringlets()
    for h in hair:
        h.data.materials.append(mats["doll_hair"])
    # normales suaves de la piel a partir del gradiente del SDF (antes de mover)
    me = skin.data
    v = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("co", v)
    skin_n = U.sdf_grad(head_sdf, v.reshape(-1, 3))
    n_skin = len(me.vertices)
    for ob in [skin] + eyes + hair:
        to_head_object(ob)
    head = U.join([skin] + eyes + hair, "doll_head")
    # normales personalizadas: piel = SDF girado, resto = las de la malla
    me = head.data
    vn = np.empty(len(me.vertices) * 3)
    me.vertices.foreach_get("normal", vn)
    vn = vn.reshape(-1, 3)
    vn[:n_skin] = skin_n @ P.HEAD_TILT.T
    me.normals_split_custom_set_from_vertices(vn.tolist())
    return head


def head_context():
    """Datos para pintar la textura de la cara."""
    return dict(sdf=head_sdf, uv_inv=head_uv_inv, dirs=sph_dirs, hairline=hairline_el,
                eye_c=P.EYE_C, eye_r=P.EYE_R, v0=HEAD_V0)
