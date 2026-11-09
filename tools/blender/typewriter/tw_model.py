# La máquina de escribir del abuelo: una de oficina de los años 40-50 a lo Olivetti (las M40 y
# Lexikon que hacía la Hispano Olivetti en Barcelona y había en todos los ayuntamientos), con la
# marca inventada («HISPANIA»): carcasa de fundición pintada en gris verdoso martelé, teclado
# abierto de teclas redondas (aro cromado, cristal negro, letra blanca) sobre sus varillas, la cesta
# de las barras de tipos asomando por la boca de la tapa, las dos bobinas de la cinta (negra y
# roja), y el carro: rodillo de goma, mandos de baquelita, sujetapapeles con sus rodillos, regla,
# palanca de retorno, palanca de soltar el papel, topes de margen y la mesa del papel detrás.
# Ejes glTF: X a la derecha de quien escribe, Y arriba, +Z hacia quien escribe; origen en la mesa,
# en el centro de la planta (0,36 × 0,30 de base; con mandos y palanca, 0,47 de ancho).
# build() -> (partes, meta): partes = [(objeto, etiqueta, densidad)], meta = teclas, hoja, marca...
import math

import numpy as np

import tw_parts as K
import tw_util as U

D = math.radians

# etiquetas por cara (las usa la pintura)
T_PAINT, T_BRAND, T_TABLE, T_BLACK, T_BASE, T_FEET = 1, 2, 3, 4, 5, 6
T_CHROME, T_SCALE, T_LEVER = 10, 11, 12
T_RUBBER, T_ROLLER, T_BAKELITE = 20, 21, 22
T_CAP, T_RIM, T_STEM, T_BAR, T_SLUG, T_SEGMENT = 30, 31, 32, 33, 34, 35
T_SPOOL, T_ROLL, T_RIBBON, T_HUB = 40, 41, 42, 43

# densidad de texels relativa (1 = la carcasa): las caras de las teclas, muy finas (las letras)
DENS = {T_PAINT: 1.0, T_BRAND: 3.4, T_TABLE: 0.8, T_BLACK: 0.4, T_BASE: 0.2, T_FEET: 0.5,
        T_CHROME: 1.3, T_SCALE: 2.6, T_LEVER: 1.4, T_RUBBER: 1.1, T_ROLLER: 1.2, T_BAKELITE: 1.6,
        T_CAP: 4.6, T_RIM: 1.4, T_STEM: 0.6, T_BAR: 0.8, T_SLUG: 1.0, T_SEGMENT: 0.6,
        T_SPOOL: 1.5, T_ROLL: 1.5, T_RIBBON: 1.4, T_HUB: 1.4}

Y0 = 0.008                       # fondo de la carcasa (las patas de goma, debajo)
WALL = (0.163, 0.177)            # costados: cara de dentro y de fuera
PLATEN = {'y': 0.150, 'z': -0.065, 'r': 0.0155, 'half': 0.150}
SHEET_R = 0.016                  # radio de la hoja alrededor del rodillo (studypapers.js: R0)
ALPHA = 0.75                     # la hoja deja el rodillo a 0,75 rad sobre la horizontal de delante
SHEET_UP = 0.0925                # lo que sube la hoja por encima del rodillo (studypapers.js)
OPEN_X, OPEN_Z = 0.095, (-0.042, 0.010)   # boca de la tapa (por donde asoman las barras)
SPOOL = {'x': 0.129, 'z': -0.008}
KEY = {'r': 0.0061, 'rim': 0.0069, 'tilt': D(12.0), 'pitch': 0.0185}
# perfil (z, y) de los costados de la carcasa (también lo usa la pintura: la junta del panel)
SIDE = [(-0.150, Y0), (0.150, Y0), (0.152, 0.030), (0.140, 0.046), (0.102, 0.065), (0.040, 0.097),
        (0.016, 0.113), (-0.022, 0.123), (-0.100, 0.125), (-0.150, 0.119)]
# la falda de la tapa (donde va la marca): de (z, y) arriba-atrás a abajo-delante
SLOPE = ((0.013, 0.116), (0.030, 0.103))


def _bottom(C, N, y=0.012):
    return (N[:, 1] < -0.9) & (C[:, 1] < y)


def _ends(xs, tol=0.0015):
    return lambda C, N: (np.abs(N[:, 0]) > 0.9) & (np.abs(np.abs(C[:, 0]) - xs) < tol)

# filas de delante (0) a detrás (3): (z, y del centro de la cara, x de la primera, leyendas)
# 'arriba|abajo' = dos signos en la tecla (mayúsculas encima)
ROWS = [
    (0.103, 0.064, -0.0725, ['Z', 'X', 'C', 'V', 'B', 'N', 'M', ';|,', ':|.', '_|-']),
    (0.083, 0.074, -0.0815, ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ñ', 'Ç']),
    (0.063, 0.084, -0.0870, ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '¨|´']),
    (0.043, 0.094, -0.0925, ['!|1', '"|2', '·|3', '$|4', '%|5', '&|6', '/|7', '(|8', ')|9', '=|0', "?|'"]),
]
# teclas de función: (fila, x relativa a la primera o a la última, leyenda, radio)
FUNC = [(0, ('first', -0.026), '@SHIFT', 0.0074), (0, ('last', 0.026), '@SHIFT', 0.0074),
        (1, ('first', -0.024), '@LOCK', 0.0064), (2, ('first', -0.0245), '@TAB', 0.0064),
        (3, ('last', 0.0225), '@BACK', 0.0064)]


def sheet_pose():
    """Dónde sale la hoja (studypapers.js): el punto del rodillo a ALPHA sobre la horizontal de
    delante, a SHEET_R del eje, y su giro (alrededor de X, -ALPHA)."""
    y = PLATEN['y'] + SHEET_R * math.sin(ALPHA)
    z = PLATEN['z'] + SHEET_R * math.cos(ALPHA)
    return (0.0, y, z), -ALPHA


def sheet_curve(t, off=0.0):
    """Punto (y, z) de la hoja a la fracción t de lo que sube (como rollerSheetGeometry: sube y se
    echa atrás 12 mm arriba); off: desplazado hacia atrás de la hoja (la mesa del papel)."""
    (_, y0, z0), _ = sheet_pose()
    d = np.array([math.cos(ALPHA), -math.sin(ALPHA)])
    n = np.array([math.sin(ALPHA), math.cos(ALPHA)])
    p = np.array([y0, z0]) + t * SHEET_UP * d - 0.012 * t * t * n - off * n
    return p


def keys_list():
    """Todas las teclas: centro de la cara (glTF), radio, leyenda, fila."""
    out = []
    for r, (z, y, x0, legs) in enumerate(ROWS):
        for i, lg in enumerate(legs):
            out.append({'c': np.array([x0 + i * KEY['pitch'], y, z]), 'r': KEY['r'], 'leg': lg, 'row': r})
    for r, (ref, dx), lg, rad in FUNC:
        z, y, x0, legs = ROWS[r]
        x = (x0 if ref == 'first' else x0 + (len(legs) - 1) * KEY['pitch']) + dx
        out.append({'c': np.array([x, y, z]), 'r': rad, 'leg': lg, 'row': r})
    for k, it in enumerate(out):
        it['id'] = k
    return out


def key_frame():
    """Normal de la cara de las teclas (inclinada hacia quien escribe), 'derecha' y 'arriba' de la letra."""
    t = KEY['tilt']
    n = np.array([0.0, math.cos(t), math.sin(t)])
    u = np.array([1.0, 0.0, 0.0])
    v = np.array([0.0, math.sin(t), -math.cos(t)])
    return n, u, v


# ------------------------------------------------------------------ la carcasa


def body(P):
    w0, w1 = WALL
    for s in (-1, 1):
        a, b = sorted((s * w0, s * w1))
        P.append((K.prism('side_%d' % s, SIDE, a, b, bevel=0.0045, seg=2), T_PAINT, {'cull': _bottom}))
    rear = [(-0.148, Y0), (-0.042, Y0), (-0.042, 0.112), (-0.047, 0.119), (-0.100, 0.121), (-0.148, 0.116)]
    end_w = _ends(w0)
    P.append((K.prism('rear', rear, -w0, w0, bevel=0.004, seg=2), T_PAINT,
              {'cull': lambda C, N: _bottom(C, N) | end_w(C, N)}))
    deck = [(-0.042, 0.050), (0.034, 0.036), (0.034, 0.093), (0.030, 0.103), (0.013, 0.116), (-0.042, 0.116)]
    for s in (-1, 1):
        a, b = sorted((s * OPEN_X, s * w0))
        P.append((K.prism('wing_%d' % s, deck, a, b, bevel=0.003, seg=2), T_PAINT,
                  {'cull': lambda C, N: (N[:, 1] < -0.5) | end_w(C, N)}))
    strip = [(OPEN_Z[1], 0.074), (0.034, 0.036), (0.034, 0.093), (0.030, 0.103), (0.013, 0.116), (OPEN_Z[1], 0.116)]
    end_o = _ends(OPEN_X)
    P.append((K.prism('strip', strip, -OPEN_X, OPEN_X, bevel=0.003, seg=2), T_PAINT,
              {'cull': lambda C, N: (N[:, 1] < -0.5) | end_o(C, N)}))
    # la placa de la marca: un rectángulo fino sobre la falda (solo ahí hace falta tanto detalle)
    (za, ya), (zb, yb) = SLOPE
    d = np.array([0.0, yb - ya, zb - za])
    L = np.linalg.norm(d)
    d /= L
    nrm = np.array([0.0, zb - za, ya - yb]) / L
    c = np.array([0.0, ya, za]) + d * (L / 2) + nrm * 0.00012
    hw, hs = 0.050, 0.0068
    P.append((K.ngon('brand', [c - [hw, 0, 0] + d * hs, c + [hw, 0, 0] + d * hs, c + [hw, 0, 0] - d * hs, c - [hw, 0, 0] - d * hs]),
              T_BRAND, {'weighted': False}))
    lip = [(0.124, Y0), (0.152, Y0), (0.152, 0.026), (0.146, 0.034), (0.124, 0.034)]
    P.append((K.prism('lip', lip, -w0, w0, bevel=0.003, seg=2), T_PAINT, {'cull': lambda C, N: _bottom(C, N) | end_w(C, N)}))
    # suelo del teclado y de la cesta (negro mate), la base y las patas de goma
    P.append((K.rbox('kfloor', (0, 0.031, 0.079), (2 * w0, 0.004, 0.090)), T_BLACK, {'cull': lambda C, N: N[:, 1] < -0.9}))
    P.append((K.rbox('bfloor', (0, 0.052, -0.016), (2 * OPEN_X, 0.004, 0.052)), T_BLACK, {'cull': lambda C, N: N[:, 1] < -0.9}))
    P.append((K.rbox('base', (0, 0.0075, 0.0), (0.354, 0.004, 0.300), bevel=0.002, seg=1), T_BASE,
              {'cull': lambda C, N: np.abs(N[:, 1]) > 0.9}))
    feet = [K.cyl('foot', (sx * 0.150, 0.003, sz * 0.125), 0.011, 0.0062, segs=8, cap0=False, cap1=False) for sx in (-1, 1) for sz in (-1, 1)]
    P.append((K.join_objs(feet, 'feet'), T_FEET))


# ------------------------------------------------------------------ el teclado


def keyboard(P, meta):
    n, u, v = key_frame()
    keys = keys_list()
    caps, rims, stems = [], [], []
    for k in keys:
        c, r = k['c'], k['r']
        seg = 14 if r > 0.007 else 12
        # cara: n-gono algo más ancho que el borde de dentro del aro (queda bajo el bisel: sin rendijas)
        th = 2 * np.pi * (np.arange(seg) + 0.5) / seg
        rc = r + 0.0003
        pts = [c + rc * (math.cos(t) * u + math.sin(t) * v) for t in th]
        caps.append(K.ngon('cap_%d' % k['id'], pts))
        # aro cromado: pared de fuera y bisel hacia la cara
        R = r + 0.0008
        rims.append(K.lathe('rim_%d' % k['id'], [(R, -0.0034), (R, 0.0004), (r - 0.0001, 0.0)], c, n, segs=seg,
                            phase=np.pi / seg, ref=v))
        # varilla: de debajo de la tecla al nivel de las palancas (y = 0,034)
        b = c - n * 0.0034
        stems.append(K.tube('stem_%d' % k['id'], [b, np.array([b[0], 0.034, b[2] - 0.004])], 0.0011, sides=4, flat=0.6,
                            up=(0, 0, 1), cap0=False, cap1=False, spin=np.pi / 4))
    meta['keys'] = keys
    # extras de las caras: ex0 = número de tecla, ex1/ex2 = coordenadas locales (m) en la cara
    cap = K.join_objs(caps, 'keycaps')
    C = np.array([k['c'] for k in keys])

    def cap_ex(Pc):
        d = np.linalg.norm(Pc[:, None, :] - C[None, :, :], axis=2)
        kid = np.argmin(d, axis=1)
        rel = Pc - C[kid]
        return np.stack([kid.astype(np.float64), rel @ u, rel @ v], 1)
    P.append((cap, T_CAP, {'ex': cap_ex, 'conv': False, 'weighted': False}))
    P.append((K.join_objs(rims, 'keyrims'), T_RIM, {'sharp': 50.0}))
    P.append((K.join_objs(stems, 'keystems'), T_STEM, {'weighted': False, 'sharp': 50.0}))
    # barra espaciadora (cromada) y sus brazos
    P.append((K.rbox('space', (0, 0.050, 0.123), (0.158, 0.0062, 0.0105), bevel=0.0026, seg=2), T_CHROME))
    arms = [K.tube('sparm', [(sx * 0.062, 0.047, 0.119), (sx * 0.062, 0.040, 0.104), (sx * 0.062, 0.036, 0.092)], 0.0016, sides=5,
                   cap0=False, cap1=False) for sx in (-1, 1)]
    P.append((K.join_objs(arms, 'spacearms'), T_STEM, {'weighted': False}))


# ------------------------------------------------------------------ la cesta de las barras de tipos


def basket(P):
    cz = -0.045                   # bajo el punto de impresión
    n = 30
    bars, slugs = [], []
    for k in range(n):
        f = D(-74.0) + D(148.0) * k / (n - 1)
        d = np.array([math.sin(f), 0.0, math.cos(f)])
        a = np.array([0.0, 0.0935, cz]) + 0.040 * d      # pivote en el segmento
        b = np.array([0.0, 0.060, cz]) + 0.074 * d       # punta (con el tipo) apoyada abajo
        bars.append(K.tube('bar', [a, b], 0.0013, sides=4, flat=0.55, up=(0, 1, 0), cap0=False, cap1=False, spin=np.pi / 4))
        tip = b + (b - a) / np.linalg.norm(b - a) * 0.002
        rot = np.stack([np.cross([0, 1, 0], d), [0, 1, 0], d], 1)  # columnas: x, y, z locales
        slugs.append(K.rbox('slug', tip + np.array([0, 0.0012, 0]), (0.0021, 0.0042, 0.0034), rot=rot))
    P.append((K.join_objs(bars, 'typebars'), T_BAR, {'weighted': False, 'sharp': 50.0}))
    P.append((K.join_objs(slugs, 'slugs'), T_SLUG, {'weighted': False}))
    # el segmento ranurado (medio anillo) y la guía de tipos
    seg = K.lathe('segment', [(0.033, 0.087), (0.043, 0.087), (0.043, 0.097), (0.033, 0.097), (0.033, 0.087)],
                  (0, 0, cz), (0, 1, 0), segs=20, arc=(D(-84), D(84)), ref=(0, 0, 1))
    P.append((seg, T_SEGMENT, {'weighted': False, 'sharp': 40.0}))
    guide = K.rbox('typeguide', (0, 0.126, -0.046), (0.010, 0.010, 0.003), bevel=0.0008, seg=1)
    vib = K.rbox('vibrator', (0, 0.1365, -0.0455), (0.020, 0.012, 0.0012), bevel=0.0005, seg=1)
    card = K.rbox('cardholder', (0, PLATEN['y'] + 0.0010, PLATEN['z'] + SHEET_R + 0.0012), (0.040, 0.0075, 0.0007),
                  bevel=0.0003, seg=1)
    P.append((K.join_objs([guide, vib, card], 'guides'), T_CHROME))


# ------------------------------------------------------------------ las bobinas y la cinta


def spools(P):
    sx, sz = SPOOL['x'], SPOOL['z']
    cups, flanges, rolls, hubs = [], [], [], []
    for s in (-1, 1):
        c = np.array([s * sx, 0.0, sz])
        cups.append(K.cyl('cup', c + [0, 0.1132, 0], 0.026, 0.0066, segs=16, cap0=False))
        for y in (0.1171, 0.1313):
            flanges.append(K.cyl('flange', c + [0, y, 0], 0.0236, 0.0012, segs=16, cap0=(y > 0.12)))
        rolls.append(K.cyl('roll', c + [0, 0.1242, 0], 0.0172 if s < 0 else 0.0105, 0.0130, segs=18, cap0=False, cap1=False))
        hubs.append(K.cyl('hub', c + [0, 0.1332, 0], 0.0052, 0.0026, segs=12, cap0=False))
    P.append((K.join_objs(cups, 'cups'), T_BLACK))
    P.append((K.join_objs(flanges, 'flanges'), T_SPOOL, {'sharp': 45.0}))
    P.append((K.join_objs(rolls, 'rolls'), T_ROLL, {'weighted': False}))
    P.append((K.join_objs(hubs, 'hubs'), T_HUB))
    # la cinta: de cada bobina al vibrador, por delante del rodillo
    bands = []
    for s in (-1, 1):
        rr = 0.0172 if s < 0 else 0.0105
        vib = np.array([s * 0.009, 0.0, -0.0462])
        cen = np.array([s * sx, 0.0, sz])
        d = vib - cen
        d[1] = 0
        d /= np.linalg.norm(d)
        p0 = cen + d * rr
        top = [p0 + [0, 0.1302, 0], p0 * 0.5 + vib * 0.5 + [0, 0.1350, 0], vib + [0, 0.1420, 0]]
        bot = [p0 + [0, 0.1182, 0], p0 * 0.5 + vib * 0.5 + [0, 0.1225, 0], vib + [0, 0.1290, 0]]
        bands.append(K.band('ribbon', top, bot, thick=0.0005))
    P.append((K.join_objs(bands, 'ribbon'), T_RIBBON, {'weighted': False, 'sharp': 60.0}))


# ------------------------------------------------------------------ el carro


def carriage(P, meta):
    py, pz, pr, ph = PLATEN['y'], PLATEN['z'], PLATEN['r'], PLATEN['half']
    X = (1.0, 0.0, 0.0)
    P.append((K.cyl('platen', (0, py, pz), pr, 2 * ph, axis=X, segs=24, cap0=False, cap1=False), T_RUBBER, {'weighted': False}))
    ends = [K.lathe('pend', [(0.0, 0.0), (0.0105, 0.0), (0.0105, 0.010)], (s * ph, py, pz), (s, 0, 0), segs=16)
            for s in (-1, 1)]
    P.append((K.join_objs(ends, 'platen_ends'), T_CHROME))
    # costados del carro (pintados), sobre los costados de la carcasa
    endp = [(-0.110, 0.124), (-0.030, 0.124), (-0.030, 0.150), (-0.038, 0.170), (-0.060, 0.179),
            (-0.090, 0.176), (-0.110, 0.160)]
    for s in (-1, 1):
        a, b = sorted((s * 0.159, s * 0.168))
        P.append((K.prism('cend_%d' % s, endp, a, b, bevel=0.0028, seg=2), T_PAINT))
    # travesaño de detrás (con los topes de margen) y la regla cromada por delante
    P.append((K.rbox('crail', (0, 0.1285, -0.100), (0.330, 0.010, 0.016), bevel=0.002, seg=1), T_PAINT,
              {'cull': lambda C, N: N[:, 1] < -0.9}))
    stops = [K.rbox('stop', (sx * 0.072, 0.1355, -0.1005), (0.007, 0.0045, 0.010), bevel=0.0008, seg=1) for sx in (-1, 1)]
    P.append((K.join_objs(stops, 'stops'), T_CHROME))
    a = -0.36
    sc = (0, py + 0.0205 * math.sin(a), pz + 0.0205 * math.cos(a))
    rot = U.rot((1, 0, 0), -a)
    P.append((K.rbox('scale', sc, (0.27, 0.0060, 0.0011), rot=rot), T_SCALE, {'weighted': False}))
    meta['scale_c'] = np.array(sc)
    meta['scale_up'] = rot @ np.array([0.0, 1.0, 0.0])
    meta['scale_n'] = rot @ np.array([0.0, 0.0, 1.0])
    # mandos de baquelita (con el botón del interlineado en el de la izquierda)
    knob = [(0.0060, 0.000), (0.0190, 0.0015), (0.0214, 0.0055), (0.0216, 0.0150), (0.0196, 0.0205),
            (0.0130, 0.0235), (0.0, 0.0245)]
    knobs = [K.lathe('knob', knob, (s * 0.169, py, pz), (s, 0, 0), segs=20) for s in (-1, 1)]
    P.append((K.join_objs(knobs, 'knobs'), T_BAKELITE, {'sharp': 60.0}))
    btn = K.lathe('button', [(0.0, -0.001), (0.0048, -0.001), (0.0048, 0.0022), (0.0035, 0.0034), (0.0, 0.0037)],
                  (-0.169 - 0.0245, py, pz), (-1, 0, 0), segs=12)
    P.append((btn, T_CHROME))
    # el sujetapapeles: varilla cromada que aprieta la hoja contra el rodillo, con dos rodillitos
    b = ALPHA - 0.25
    rb = SHEET_R + 0.0003 + 0.0018
    by, bz = py + rb * math.sin(b), pz + rb * math.cos(b)
    bail = [K.tube('bail', [(-0.152, by, bz), (0.152, by, bz)], 0.0018, sides=8)]
    for s in (-1, 1):
        bail.append(K.tube('bailarm', [(s * 0.152, by, bz), (s * 0.156, by + 0.006, bz - 0.012), (s * 0.157, 0.170, -0.090)],
                           0.0015, sides=6))
    P.append((K.join_objs(bail, 'bail'), T_CHROME))
    rr = SHEET_R + 0.0003 + 0.0034
    rol = [K.cyl('broller', (s * 0.055, py + rr * math.sin(b), pz + rr * math.cos(b)), 0.0034, 0.010, axis=X, segs=12)
           for s in (-1, 1)]
    P.append((K.join_objs(rol, 'bail_rollers'), T_ROLLER))
    # palanca de retorno del carro (cromada, plana, con su pala) y su pivote
    lev = K.tube('rlever', [(-0.168, 0.171, -0.055), (-0.181, 0.184, -0.043), (-0.199, 0.193, -0.026),
                            (-0.217, 0.197, -0.008), (-0.229, 0.196, 0.006), (-0.236, 0.194, 0.016)],
                 [0.0038, 0.0038, 0.0040, 0.0052, 0.0072, 0.0068], sides=10, flat=0.48, up=(0, 1, 0), flat_n=True)
    piv = K.rbox('rpivot', (-0.1665, 0.169, -0.055), (0.009, 0.013, 0.016), bevel=0.0025, seg=2)
    P.append((K.join_objs([lev, piv], 'return_lever'), T_LEVER))
    # palanca de soltar el papel (detrás, a la derecha) con su bolita
    rel = K.tube('release', [(0.165, 0.171, -0.094), (0.169, 0.188, -0.100), (0.171, 0.203, -0.106)], 0.0021, sides=6)
    ball = K.lathe('rball', [(0.0, -0.0042), (0.0032, -0.0030), (0.0042, 0.0), (0.0032, 0.0030), (0.0, 0.0042)],
                   (0.171, 0.206, -0.107), (0, 1, 0), segs=10)
    P.append((K.join_objs([rel, ball], 'release_lever'), T_CHROME))
    # la mesa del papel: sube por detrás del rodillo y se echa atrás pegada a la hoja
    t0 = 0.45
    zj = float(sheet_curve(t0, 0.0035)[1])
    path = [(zj, 0.126)]
    yj = float(sheet_curve(t0, 0.0035)[0])
    for k in range(5):
        path.append((zj, 0.126 + (yj - 0.008 - 0.126) * (k + 1) / 5))
    for t in np.linspace(t0, 0.97, 7):
        y, z = sheet_curve(t, 0.0035)
        path.append((float(z), float(y)))
    # contorno cerrado de la placa (1,8 mm de grueso, hacia atrás)
    pp = np.array(path)
    tg = np.gradient(pp, axis=0)
    nr = np.stack([tg[:, 1], -tg[:, 0]], 1)
    nr /= np.linalg.norm(nr, axis=1, keepdims=True)
    if nr[len(nr) // 2, 0] > 0:              # el grueso, hacia -z (detrás)
        nr = -nr
    back = pp + nr * 0.0018
    outline = [tuple(p) for p in pp] + [tuple(p) for p in back[::-1]]
    P.append((K.prism('ptable', outline, -0.116, 0.116, bevel=0.0007, seg=1, min_deg=50), T_TABLE))
    meta['sheet'] = sheet_pose()
    meta['platen'] = dict(PLATEN)


def build():
    """Todas las piezas: [(objeto, etiqueta, densidad, opciones de finish)] y el meta."""
    parts, meta = [], {}
    body(parts)
    keyboard(parts, meta)
    basket(parts)
    spools(parts)
    carriage(parts, meta)
    out = []
    for p in parts:
        ob, tag = p[0], p[1]
        opts = p[2] if len(p) > 2 else {}
        out.append((ob, tag, DENS[tag], opts))
    return out, meta
