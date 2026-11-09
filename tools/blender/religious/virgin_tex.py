# Texturas procedurales de la Virgen (numpy): atlas del manto bordado en oro, encarnadura
# pintada (cara de la Virgen y del Niño, ojos de cristal) y encaje del rostrillo.
# Todas las imágenes: fila 0 = abajo (como Blender); los colores se devuelven en lineal.
import numpy as np

import tex2d as tx

V0_M = 0.3125     # el manto ocupa v en [V0_M, 1]; abajo: saya (u<0.5) y túnica del Niño (u>=0.5)


def _uv(n):
    c = (np.arange(n) + 0.5) / n
    return np.meshgrid(c, c)          # U (columnas), V (filas, 0 abajo)


class Emb:
    """Acumula bordado en oro (cobertura y relieve) sobre texeles con coordenadas en mm."""

    def __init__(self, X, Y):
        self.X, self.Y = X, Y
        self.gold = np.zeros_like(X)
        self.h = np.zeros_like(X)

    def put(self, d, idx, w=0.32, relief=0.6):
        cov = tx.aa(d, w)
        hh = np.sqrt(np.clip(-d / relief, 0.0, 1.0))
        self.gold[idx] = np.maximum(self.gold[idx], cov)
        self.h[idx] = np.maximum(self.h[idx], hh)

    def near(self, x0, y0, rx, ry):
        return np.nonzero((np.abs(self.X - x0) < rx) & (np.abs(self.Y - y0) < ry))[0]


# ---------------------------------------------------------------------------
# Motivos (coordenadas locales en mm)
# ---------------------------------------------------------------------------
def spray(lx, ly):
    """Ramo simétrico: tallo, volutas, hojas, flor y puntos (~26 mm de alto)."""
    ax = np.abs(lx)
    d = tx.polyline(lx, ly, [(0, -11.5), (0, -3.5), (0, 3.0), (0, 8.4)], [0.75, 0.70, 0.60, 0.50])
    sp = tx.spiral(5.4, -6.6, 4.4, 1.1, np.pi * 1.02, 0.95, n=20, sense=-1.0)
    d = np.minimum(d, tx.polyline(ax, ly, sp, np.linspace(0.72, 0.42, len(sp))))
    d = np.minimum(d, tx.leaf(ax, ly, 3.9, 1.8, 7.0, 2.5, np.radians(50)))
    d = np.minimum(d, tx.leaf(ax, ly, 2.5, 6.8, 4.4, 1.7, np.radians(64)))
    ros = tx.rosette(lx, ly, 0, 11.2, 3.3, 6, np.pi / 2)
    ros = np.maximum(ros, -tx.circle(lx, ly, 0, 11.2, 0.95))
    d = np.minimum(d, np.minimum(ros, tx.circle(lx, ly, 0, 11.2, 0.5)))
    d = np.minimum(d, tx.circle(ax, ly, 8.0, 2.6, 0.8))
    d = np.minimum(d, tx.circle(ax, ly, 2.3, -13.2, 0.75))
    d = np.minimum(d, tx.circle(lx, ly, 0, -14.7, 0.9))
    return d


def sprig(lx, ly):
    """Ramito pequeño: florecilla con dos hojas (~9 mm)."""
    d = tx.rosette(lx, ly, 0, 1.4, 1.9, 5, np.pi / 2)
    d = np.minimum(d, tx.leaf(lx, ly, -1.8, -1.4, 3.6, 1.3, np.radians(-35)))
    d = np.minimum(d, tx.leaf(lx, ly, 1.8, -1.4, 3.6, 1.3, np.radians(35)))
    return np.minimum(d, tx.polyline(lx, ly, [(0, -3.6), (0, 0.0)], 0.35))


def _resample(pts, n):
    """n puntos equiespaciados a lo largo de una polilínea (y sus tangentes)."""
    P = np.asarray(pts, float)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n)
    Q = np.stack([np.interp(t, s, P[:, 0]), np.interp(t, s, P[:, 1])], 1)
    T = np.gradient(Q, axis=0)
    return Q, T / np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)


# anagrama de María (A y M enlazadas) bajo corona, entre dos ramas de laurel con su lazo;
# ~46 × 58 mm, centrado en (0, 0): el bordado grande de la espalda del manto
_BRANCH = [(-2.5, -21.0), (-11.0, -19.5), (-18.0, -11.5), (-20.8, -0.5), (-19.5, 10.0), (-15.5, 17.5)]


def monogram(lx, ly):
    pl = tx.polyline
    d = np.minimum.reduce([
        pl(lx, ly, [(-11.0, -15.0), (-11.0, 11.0)], 1.15),                 # M: astas
        pl(lx, ly, [(11.0, -15.0), (11.0, 11.0)], 1.15),
        pl(lx, ly, [(-11.0, 11.0), (0.0, -7.5)], 0.8),                     # M: diagonales
        pl(lx, ly, [(0.0, -7.5), (11.0, 11.0)], 0.8),
        pl(lx, ly, [(-14.2, -15.0), (-7.8, -15.0)], 0.5),                  # remates
        pl(lx, ly, [(7.8, -15.0), (14.2, -15.0)], 0.5),
        pl(lx, ly, [(-13.6, 11.0), (-9.6, 11.0)], 0.45),
        pl(lx, ly, [(9.6, 11.0), (13.6, 11.0)], 0.45),
        pl(lx, ly, [(0.0, 17.0), (-7.4, -15.0)], 0.75),                    # A: pierna fina
        pl(lx, ly, [(0.0, 17.0), (7.4, -15.0)], 1.25),                     # A: pierna gruesa
        pl(lx, ly, [(-4.4, -3.2), (4.8, -3.2)], 0.55),                     # A: travesaño
        pl(lx, ly, [(-9.4, -15.0), (-5.4, -15.0)], 0.45),
        pl(lx, ly, [(5.4, -15.0), (9.4, -15.0)], 0.45),
        tx.circle(lx, ly, 0.0, 17.2, 0.95),
    ])
    # corona: aro, florones, imperiales, orbe y cruz
    cr = np.minimum.reduce([
        pl(lx, ly, [(-8.5, 20.6), (8.5, 20.6)], 1.15),
        pl(lx, ly, [(-9.0, 18.6), (9.0, 18.6)], 0.32),
        pl(lx, ly, [(-8.2, 21.6), (-7.8, 25.2), (-4.8, 28.2), (0.0, 29.2)], 0.5),
        pl(lx, ly, [(8.2, 21.6), (7.8, 25.2), (4.8, 28.2), (0.0, 29.2)], 0.5),
        pl(lx, ly, [(-3.8, 21.6), (-3.3, 26.0), (-1.4, 28.8)], 0.42),
        pl(lx, ly, [(3.8, 21.6), (3.3, 26.0), (1.4, 28.8)], 0.42),
        pl(lx, ly, [(0.0, 21.6), (0.0, 29.0)], 0.42),
        tx.circle(lx, ly, 0.0, 30.8, 1.35),
        pl(lx, ly, [(0.0, 31.8), (0.0, 36.0)], 0.42),
        pl(lx, ly, [(-1.5, 34.4), (1.5, 34.4)], 0.42),
    ])
    for x0 in (-8.4, -4.2, 4.2, 8.4):
        cr = np.minimum(cr, tx.leaf(lx, ly, x0, 23.0, 2.8, 1.2, np.radians(90)))
    d = np.minimum(d, cr)
    # ramas de laurel (la derecha, en espejo) con hojas alternas y el lazo abajo
    ax = np.abs(lx)
    br = tx.polyline(-ax, ly, _BRANCH, np.linspace(0.62, 0.3, len(_BRANCH)))
    Q, T = _resample(_BRANCH, 11)
    for i in range(1, 11):
        (qx, qy), (tx_, ty_) = Q[i], T[i]
        for side in (-1, 1):
            nx, ny = -ty_ * side, tx_ * side
            ang = np.arctan2(ty_ + 0.9 * ny, tx_ + 0.9 * nx)
            L = 4.4 - 0.16 * i
            br = np.minimum(br, tx.leaf(-ax, ly, qx + nx * 1.9 + tx_ * 0.8, qy + ny * 1.9 + ty_ * 0.8, L, 1.55, ang))
    br = np.minimum(br, tx.circle(-ax, ly, -16.0, 18.6, 0.85))                  # baya del remate
    lazo = np.abs(tx.circle(ax, ly * 1.35, 3.6, -29.0, 2.5)) - 0.45                # las dos lazadas
    lazo = np.minimum(lazo, tx.circle(lx, ly, 0.0, -21.4, 1.0))
    lazo = np.minimum(lazo, tx.polyline(ax, ly, [(0.6, -22.0), (2.6, -25.5), (4.0, -28.5)], [0.6, 0.5, 0.35]))
    return np.minimum.reduce([d, br, lazo])


MONO_Y = 92.0          # mm: altura del anagrama en la espalda (centro)
MONO_BOX = (24.0, 26.0, 38.0)   # semiancho, alto por debajo y por encima del centro


# ---------------------------------------------------------------------------
# Atlas del manto
# ---------------------------------------------------------------------------
def _mantle_emb(X, Y, E, Cmm):
    em = Emb(X, Y)
    # cenefa del bajo: filetes, roleo ondulado con hojas y rosetas, y festón de picos encima
    idx = np.nonzero(Y < 30)[0]
    x, y = X[idx], Y[idx]
    d = np.minimum.reduce([tx.band(y, 1.6, 0.55), tx.band(y, 3.6, 0.3), tx.band(y, 21.6, 0.45)])
    P = 26.0
    ph = 2 * np.pi * x / P
    yc = 12.4 + 4.8 * np.sin(ph)
    d = np.minimum(d, np.abs(y - yc) / np.sqrt(1 + (4.8 * 2 * np.pi / P * np.cos(ph)) ** 2) - 0.62)
    xp = np.mod(x, P) - P / 2
    d = np.minimum(d, tx.leaf(xp, y, -6.5, 11.6, 6.2, 2.4, np.radians(-80)))
    d = np.minimum(d, tx.leaf(xp, y, 6.5, 13.2, 6.2, 2.4, np.radians(100)))
    ros = tx.rosette(xp, y, -6.5, 17.2, 2.3, 6, np.pi / 2)                    # rosetas sobre el roleo
    ros = np.maximum(ros, -tx.circle(xp, y, -6.5, 17.2, 0.6))
    d = np.minimum(d, ros)
    d = np.minimum(d, tx.rosette(xp, y, 6.5, 7.4, 2.0, 5, np.pi / 2))
    d = np.minimum(d, tx.circle(xp, y, 0.0, 12.4, 0.7))
    xq = np.mod(x, 6.5) - 3.25                                              # festón de picos
    d = np.minimum(d, tx.polyline(np.abs(xq), y, [(0.0, 26.4), (3.25, 22.2)], 0.38))
    d = np.minimum(d, tx.circle(xq, y, 0.0, 27.2, 0.62))
    em.put(d, idx)
    # galón de los bordes delanteros: filetes y cuadrifolios
    idx = np.nonzero(E < 10.5)[0]
    e, y = E[idx], Y[idx]
    d = np.minimum(tx.band(e, 2.0, 0.6), tx.band(e, 9.2, 0.42))
    yp = np.mod(y, 6.6) - 3.3
    q = np.minimum.reduce([tx.circle(e, yp, 5.6 + a, b, 1.0) for a, b in ((1.25, 0), (-1.25, 0), (0, 1.25), (0, -1.25))])
    q = np.maximum(q, -tx.circle(e, yp, 5.6, 0, 0.45))
    em.put(np.minimum(d, q), idx)
    # espalda: el anagrama coronado de María, grande, en el centro
    mw, mlo, mhi = MONO_BOX
    idx = em.near(0.0, MONO_Y + (mhi - mlo) / 2, mw, (mhi + mlo) / 2)
    em.put(monogram(X[idx], Y[idx] - MONO_Y), idx, relief=0.75)

    def free(x0, y0, rx, ry):     # ¿fuera del anagrama?
        return abs(x0) > mw + rx + 1.5 or y0 + ry < MONO_Y - mlo - 1.5 or y0 - ry > MONO_Y + mhi + 1.5
    # campo: ramos al tresbolillo que menguan hacia arriba, estrellas entre ellos
    for r, Y0 in enumerate((45.0, 80.0, 115.0, 149.0)):
        s = 1.0 - 0.36 * (Y0 - 45.0) / 104.0
        C = float(Cmm(Y0))
        n = max(1, int(round(C / 38.0)))
        sp = C / n
        for k in range(n):
            X0 = -C / 2 + sp * (k + 0.5 + 0.5 * (r % 2))
            if X0 > C / 2:
                X0 -= C
            if C / 2 - abs(X0) > 13 * s + 6 and free(X0, Y0, 11 * s, 16.5 * s):
                idx = em.near(X0, Y0, 11 * s, 16.5 * s)
                if len(idx):
                    em.put(spray((X[idx] - X0) / s, (Y[idx] - Y0) / s) * s, idx)
            Xs, Ys = X0 + sp / 2, Y0 + 18.0
            if Xs > C / 2:
                Xs -= C
            if C / 2 - abs(Xs) > 9 and Ys < 178 and free(Xs, Ys, 3.0, 3.0):
                idx = em.near(Xs, Ys, 3.0 * s, 3.0 * s)
                if len(idx):
                    em.put(tx.star((X[idx] - Xs) / s, (Y[idx] - Ys) / s, 0, 0, 2.5, 0.95) * s, idx)
    return em


def _saya_emb(X, Y):
    em = Emb(X, Y)
    idx = np.nonzero(Y < 10)[0]
    em.put(np.minimum(tx.band(Y[idx], 2.0, 0.5), tx.band(Y[idx], 7.6, 0.4)), idx)
    for Y0 in np.arange(22.0, 146.0, 24.0):
        s = 0.62
        idx = em.near(0.0, Y0, 11 * s, 16.5 * s)
        em.put(spray(X[idx] / s, (Y[idx] - Y0) / s) * s, idx)
    for Y0 in np.arange(34.0, 146.0, 24.0):
        for X0 in (-14.0, 14.0):
            idx = em.near(X0, Y0, 4.5, 5.0)
            em.put(sprig(X[idx] - X0, Y[idx] - Y0), idx)
    return em


def _child_emb(X, Y):
    em = Emb(X, Y)
    idx = np.nonzero(Y < 6)[0]
    em.put(np.minimum(tx.band(Y[idx], 1.4, 0.45), tx.band(Y[idx], 4.4, 0.35)), idx)
    for j, Y0 in enumerate(np.arange(10.0, 38.0, 7.0)):
        for X0 in np.arange(3.0 + 3.0 * (j % 2), 50.0, 6.0):
            idx = em.near(X0, Y0, 2.0, 2.0)
            em.put(tx.star(X[idx], Y[idx], X0, Y0, 1.5, 0.6), idx)
    return em


def mantle_atlas(n, ys_rows, C_rows, y_top, seed=11):
    """Devuelve (base lineal, orm, normal) del atlas del manto (n × n)."""
    U, V = _uv(n)
    gold = np.zeros((n, n))
    hgt = np.zeros((n, n))
    fabric = np.zeros((n, n), int)            # 0 terciopelo azul, 1 raso marfil
    # manto
    M = V >= V0_M
    y = (V[M] - V0_M) / (1 - V0_M) * y_top
    C = np.interp(y, ys_rows, C_rows)
    X = (U[M] - 0.5) * C * 1000
    E = np.minimum(U[M], 1 - U[M]) * C * 1000
    em = _mantle_emb(X, y * 1000, E, lambda Ymm: np.interp(Ymm / 1000, ys_rows, C_rows) * 1000)
    gold[M], hgt[M] = em.gold, em.h
    # saya (girada: u = altura, v = ancho)
    S = (V < V0_M) & (U < 0.5)
    em = _saya_emb(V[S] / V0_M * 72.0 - 36.0, U[S] / 0.5 * 146.0)
    gold[S], hgt[S] = em.gold, em.h
    fabric[S] = 1
    # túnica del Niño
    Cc = (V < V0_M) & (U >= 0.5)
    em = _child_emb((U[Cc] - 0.5) / 0.5 * 50.0, V[Cc] / V0_M * 38.0)
    gold[Cc], hgt[Cc] = em.gold, em.h
    fabric[Cc] = 1
    # lentejuelas sueltas por el campo del manto
    rng = np.random.default_rng(seed)
    for _ in range(420):
        cu, cv = rng.uniform(0.03, 0.97), rng.uniform(V0_M + 0.05, 0.97)
        i, j = int(cv * n), int(cu * n)
        gold[i - 1:i + 1, j - 1:j + 1] = np.maximum(gold[i - 1:i + 1, j - 1:j + 1], 0.9)
        hgt[i - 1:i + 1, j - 1:j + 1] = np.maximum(hgt[i - 1:i + 1, j - 1:j + 1], 0.7)

    # color de los tejidos con ruido de pelo y aguas (terciopelo azul mariano, raso marfil viejo)
    nz = tx.value_noise(n, n, 24, seed + 1, 4)
    pile = tx.value_noise(n, n, 160, seed + 2, 2)
    velvet = tx.lin((27, 40, 98)) * (0.80 + 0.40 * nz[..., None]) * (0.92 + 0.16 * pile[..., None])
    satin = tx.lin((224, 208, 176)) * (0.90 + 0.14 * nz[..., None])
    cloth = np.where(fabric[..., None] == 1, satin, velvet)
    # sombra del relieve del bordado sobre la tela
    shadow = np.clip(tx.blur(hgt, 3) - hgt, 0, 1)
    cloth = cloth * (1 - 0.55 * shadow[..., None])
    gnz = tx.value_noise(n, n, 64, seed + 3, 3)
    goldc = tx.lin((214, 172, 96)) * (0.84 + 0.26 * gnz[..., None])
    base = tx.mix(cloth, goldc, gold)
    rough_cloth = np.where(fabric == 1, 0.52, 0.86)
    rough = rough_cloth * (1 - gold) + (0.28 + 0.18 * gnz) * gold
    metal = 0.95 * gold
    orm = np.stack([np.ones_like(gold), rough, metal], 2)
    micro = tx.value_noise(n, n, 200, seed + 4, 1) * 0.08
    # hilo de oro: el bordado va en pasadas finas en diagonal (brilla a rayas con la vela)
    I, J = np.meshgrid(np.arange(n), np.arange(n))
    thread = 0.5 + 0.5 * np.sin(2 * np.pi * (I + J) / 4.6)
    return base, orm, hgt + micro * (1 - gold) + 0.16 * thread * gold * (hgt > 0.15)   # la altura se convierte en normales fuera


# ---------------------------------------------------------------------------
# Encarnadura
# ---------------------------------------------------------------------------
def _gauss(X, Y, cx, cy, sx, sy):
    return np.exp(-(((X - cx) / sx) ** 2 + ((Y - cy) / sy) ** 2))


def _paint(col, cov, rgb):
    return col * (1 - cov[..., None]) + tx.lin(rgb) * cov[..., None]


def _eyes(col, rough, X, Y, cx, cy, hw, up, lo, iris_r, iris_dy, sad, lash=0.0):
    """Ojos de cristal: blanco, iris castaño con su anillo, pupila, párpado pintado (y, con lash,
    el rabillo de las pestañas hacia fuera). Brillan (rugosidad muy baja)."""
    for s in (-1, 1):
        ex = X - s * cx
        ey = Y - cy + s * sad * ex                     # el ángulo externo cae
        t = np.clip(1 - (ex / hw) ** 2, 0, 1)
        yu = up * t ** 0.7
        yl = -lo * t ** 0.8
        inside = (np.abs(ex) < hw) & (ey < yu) & (ey > yl)
        soft = tx.aa(np.maximum(ey - yu, yl - ey), 0.12) * (np.abs(ex) < hw)
        col = _paint(col, soft, (238, 230, 216))
        col = _paint(col, 0.25 * soft * np.clip(np.abs(ex) / hw, 0, 1) ** 2, (196, 160, 140))   # rincones
        ir = np.hypot(ex + s * 0.08, ey - iris_dy)
        iris = tx.aa(ir - iris_r, 0.08) * inside
        col = _paint(col, iris, (66, 42, 28))
        col = _paint(col, tx.aa(np.abs(ir - iris_r * 0.88) - 0.06, 0.06) * inside, (30, 18, 12))
        col = _paint(col, tx.aa(ir - iris_r * 0.44, 0.06) * inside, (8, 6, 5))
        col = _paint(col, 0.4 * tx.aa(ey - yu + 0.14, 0.12) * inside, (40, 26, 20))      # sombra del párpado sobre el ojo
        lid = tx.aa(np.abs(ey - yu) - (0.12 + 0.08 * np.clip(s * ex / hw, 0, 1)), 0.06) * (np.abs(ex) < hw * 1.08)
        col = _paint(col, lid, (44, 28, 22))
        if lash > 0:
            fl = tx.polyline(ex * s, ey, [(hw * 0.85, up * 0.25), (hw * 1.18, up * 0.5)], [0.11, 0.04])
            col = _paint(col, 0.9 * tx.aa(fl, 0.06), (44, 28, 22))
        col = _paint(col, 0.45 * tx.aa(np.abs(ey - yl) - 0.05, 0.06) * (np.abs(ex) < hw), (150, 96, 86))
        rough = np.where(soft > 0.3, 0.05, rough)
    return col, rough


def skin_textures(n=512, seed=21):
    U, V = _uv(n)
    nz = tx.value_noise(n, n, 18, seed, 3)
    col = tx.lin((236, 200, 178)) * (0.95 + 0.08 * nz[..., None])           # encarnadura de pulimento
    rough = np.full((n, n), 0.34)
    # cara de la Virgen: u 0..0.5, v 0.5..1  <->  x [-12, 12] mm, y [-14, 10] mm
    A = (U < 0.5) & (V >= 0.5)
    X = (U[A] - 0.25) / 0.5 * 24.0
    Y = (V[A] - 0.5) / 0.5 * 24.0 - 14.0
    c, r = col[A], rough[A]
    for s in (-1, 1):
        c = _paint(c, 0.46 * _gauss(X, Y, s * 3.8, -2.7, 2.5, 2.2), (216, 132, 120))      # rubor
        c = _paint(c, 0.20 * _gauss(X, Y, s * 6.4, -1.0, 1.6, 4.5), (170, 120, 104))      # sombra lateral
        c = _paint(c, 0.26 * _gauss(X, Y, s * 3.0, 2.1, 1.6, 0.6), (176, 122, 106))       # sombra del párpado
        c = _paint(c, 0.16 * _gauss(X, Y, s * 1.25, -2.4, 0.5, 1.4), (168, 112, 98))      # aletas de la nariz
        brow = tx.polyline(X, Y, [(s * 0.9, 3.5), (s * 2.0, 3.95), (s * 3.3, 3.95), (s * 4.7, 3.25)], [0.15, 0.19, 0.16, 0.07])
        c = _paint(c, 0.8 * tx.aa(brow, 0.08), (96, 64, 46))
        c = _paint(c, 0.5 * tx.aa(tx.circle(X, Y, s * 0.75, -4.25, 0.22), 0.08), (106, 56, 52))
    c = _paint(c, 0.22 * _gauss(X, Y, 0, -7.9, 1.4, 0.45), (170, 112, 100))           # bajo el labio
    c = _paint(c, 0.12 * _gauss(X, Y, 0, -5.3, 0.35, 0.5), (176, 118, 104))           # surco del labio
    # mirada al frente (la cara ya se inclina hacia abajo): de pie delante de la cómoda, te mira
    c, r = _eyes(c, r, X, Y, 3.0, 0.62, 1.70, 0.58, 0.47, 0.66, 0.02, 0.08, lash=1.0)
    # labios
    up = -6.5 + 0.62 * np.clip(1 - (X / 1.9) ** 2, 0, 1) ** 0.6 - 0.16 * np.exp(-(X / 0.35) ** 2)
    lo = -6.5 - 0.78 * np.clip(1 - (X / 1.55) ** 2, 0, 1) ** 0.6
    lips = tx.aa(np.maximum(Y - up, lo - Y), 0.10) * (np.abs(X) < 1.95)
    c = _paint(c, 0.85 * lips, (182, 88, 84))
    c = _paint(c, 0.8 * tx.aa(np.abs(Y + 6.5) - 0.07, 0.06) * (np.abs(X) < 1.7), (112, 46, 46))
    r = np.where(lips > 0.5, 0.30, r)
    col[A], rough[A] = c, r
    # cara del Niño: u 0.5..1, v 0.5..1  <->  x, y [-7.5, 7.5] mm
    B = (U >= 0.5) & (V >= 0.5)
    X = (U[B] - 0.75) / 0.5 * 15.0
    Y = (V[B] - 0.5) / 0.5 * 15.0 - 7.5
    c, r = col[B], rough[B]
    for s in (-1, 1):
        c = _paint(c, 0.40 * _gauss(X, Y, s * 2.6, -2.2, 1.3, 1.1), (226, 140, 128))
        c = _paint(c, 0.55 * tx.aa(tx.polyline(X, Y, [(s * 1.0, 0.75), (s * 1.9, 0.95), (s * 2.7, 0.7)], 0.10), 0.06), (150, 110, 70))
    c, r = _eyes(c, r, X, Y, 1.85, -0.55, 0.72, 0.38, 0.30, 0.34, -0.04, 0.0)
    mouth = tx.aa(tx.leaf(X, Y, 0, -3.55, 1.3, 0.45, 0.0), 0.08)
    c = _paint(c, 0.8 * mouth, (196, 96, 92))
    hair = ((np.abs(X) > 4.3) & (Y > -2.5)) | (Y > 2.8 - 0.06 * X ** 2)
    curls = tx.value_noise(n, n, 90, seed + 5, 2)[B]
    hc = tx.lin((150, 106, 60)) * (0.6 + 0.6 * curls[..., None])
    c = np.where(hair[..., None], hc, c)
    r = np.where(hair, 0.55, r)
    col[B], rough[B] = c, r
    orm = np.stack([np.ones((n, n)), rough, np.zeros((n, n))], 2)
    return col, orm


# ---------------------------------------------------------------------------
# Encaje (repetible en horizontal; v = 0 borde interior, v = 1 festón)
# ---------------------------------------------------------------------------
def lace_textures(n=512, seed=31):
    U, V = _uv(n)
    X, Y = U * 12.0, V * 12.0
    th = np.zeros((n, n))
    sp = 6.0 / 7.0                               # paso que encaja con la repetición de 12
    for ang in (0.0, 60.0, 120.0):
        a = np.radians(ang)
        s = X * np.cos(a) + Y * np.sin(a)
        d = np.abs(np.mod(s / sp, 1.0) - 0.5) * sp
        th = np.maximum(th, tx.aa(d - 0.06, 0.05) * 0.85)
    # flores densas y hojas en la franja central
    xm = np.mod(X, 4.0) - 2.0
    flower = tx.rosette(xm, Y, 0, 6.3, 1.7, 6, np.pi / 2)
    flower = np.maximum(flower, -tx.circle(xm, Y, 0, 6.3, 0.45))
    xl = np.mod(X + 2.0, 4.0) - 2.0
    lv = np.minimum(tx.leaf(xl, Y, 0, 7.5, 2.4, 0.9, np.radians(70)), tx.leaf(xl, Y, 0, 5.1, 2.4, 0.9, np.radians(-70)))
    th = np.maximum(th, tx.aa(np.minimum(flower, lv), 0.06))
    th = np.maximum(th, tx.aa(np.abs(tx.circle(xm, Y, 0, 6.3, 2.05)) - 0.10, 0.06))   # cordoncillo
    # franja interior tupida con ojetes
    xo = np.mod(X, 0.75) - 0.375
    inner = (Y < 2.0) * (1.0 - tx.aa(tx.circle(xo, Y, 0, 1.0, 0.18), 0.05))
    th = np.maximum(th, inner)
    # festón exterior con picots
    xs = np.mod(X, 3.0) - 1.5
    ys = 10.0 + 1.1 * np.sqrt(np.clip(1 - (xs / 1.5) ** 2, 0, 1))
    th = np.maximum(th, tx.aa(np.abs(Y - ys + 0.45) - 0.45, 0.06))
    th = np.maximum(th, tx.aa(np.hypot(xs, Y - ys - 0.25) - 0.22, 0.05))                 # picots
    th = np.where(Y > ys + 0.5, 0.0, th)
    nz = tx.value_noise(n, n, 40, seed, 2, periodic=True)
    thread = tx.lin((240, 233, 216)) * (0.92 + 0.10 * nz[..., None])
    gap = tx.lin((112, 100, 90))
    base = tx.mix(np.broadcast_to(gap, thread.shape), thread, th)
    hgt = tx.blur(th, 1, wrap_x=True)
    return base, hgt


# ---------------------------------------------------------------------------
# Plata de la corona, la ráfaga y el cetro: cincelada (granulado y martillado fino), con
# pátina oscura en manchas (la plata vieja ennegrece). Las placas estiran la textura a lo largo:
# en los rayos queda en vetas, como el rayado de un orfebre.
# ---------------------------------------------------------------------------
def silver_textures(n=256, seed=41):
    U, V = _uv(n)
    rng = np.random.default_rng(seed)
    hammer = tx.value_noise(n, n, 22, seed, 3, periodic=True)
    # granulado: puntitos al tresbolillo con algo de desorden
    g = 7.0
    gx, gy = U * n / g, V * n / g
    gx = gx + 0.5 * (np.floor(gy) % 2)
    jit = rng.uniform(-0.18, 0.18, (int(n / g) + 2, int(n / g) + 2, 2))
    ix, iy = np.floor(gx).astype(int) % jit.shape[0], np.floor(gy).astype(int) % jit.shape[1]
    dx = np.mod(gx, 1.0) - 0.5 - jit[ix, iy, 0]
    dy = np.mod(gy, 1.0) - 0.5 - jit[ix, iy, 1]
    dots = np.clip(1.0 - np.hypot(dx, dy) / 0.32, 0.0, 1.0) ** 1.5
    hgt = 0.6 * hammer + 0.25 * dots
    tarn = np.clip((tx.value_noise(n, n, 5, seed + 1, 3, periodic=True) - 0.48) * 3.0, 0.0, 1.0)
    tarn = np.maximum(tarn, 0.6 * (1.0 - dots) * tx.value_noise(n, n, 40, seed + 2, 2, periodic=True))
    base = tx.lin((228, 226, 220)) * (0.92 + 0.08 * hammer[..., None])
    base = tx.mix(base, tx.lin((140, 126, 104)), 0.45 * tarn)              # pátina pardo-negruzca
    rough = 0.22 + 0.18 * tarn + 0.05 * hammer
    orm = np.stack([np.ones((n, n)), rough, np.full((n, n), 1.0)], 2)
    return base, orm, hgt
