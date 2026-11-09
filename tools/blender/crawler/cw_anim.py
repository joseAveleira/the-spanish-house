# Animaciones procedurales de Amparo (60 fps, en el sitio). Cada clip es una función t -> Pose
# (cw_skel) más el desplazamiento de raíz que aplica el juego (metros en +X y +Z locales).
# El pelo (hair_F, hair_B) y el velo se mueven con muelles amortiguados que sienten la gravedad,
# la cabeza y el desplazamiento de raíz (por eso el pelo vuela en el salto y en el impacto).
import math
import numpy as np

import cw_skel as K
from cw_skel import rx, ry, rz, rot, nrm, D, I3

FPS = 60
SIDES = (("L", 1.0), ("R", -1.0))
FINGERS4 = ("index", "middle", "ring", "pinky")


# ---------------------------------------------------------------------- utilidades
def clamp01(x):
    return min(max(x, 0.0), 1.0)


def ease(t):
    t = clamp01(t)
    return t * t * (3 - 2 * t)


def ease_out3(t):
    t = clamp01(t)
    return 1 - (1 - t) ** 3


def ease_in2(t):
    t = clamp01(t)
    return t * t


def lerp(a, b, t):
    return a + (b - a) * t


def pulse(t, t0, t1):
    if t <= t0 or t >= t1:
        return 0.0
    x = (t - t0) / (t1 - t0)
    return math.sin(math.pi * x) ** 2


def twitch(t, t0, rise=0.035, decay=0.11):
    """Espasmo: subida casi instantánea y caída exponencial."""
    u = t - t0
    if u < 0:
        return 0.0
    if u < rise:
        return u / rise
    return math.exp(-(u - rise) / decay)


def ploop(t, T, seed, ks=(1, 2, 3), amp=(1.0, 0.5, 0.3)):
    """Ruido suave periódico de periodo T (0 en t = 0)."""
    rng = np.random.default_rng(seed)
    v, tot = 0.0, 0.0
    for k, a in zip(ks, amp):
        ph = rng.uniform(0, 2 * math.pi)
        v += a * (math.sin(2 * math.pi * k * t / T + ph) - math.sin(ph))
        tot += a
    return v / tot


# ---------------------------------------------------------------------- pose de base y ayudas
class Ctx:
    def __init__(self, body):
        self.body = body
        self.sk = body.sk
        self.bind = body.pose
        G, P = self.sk.fk(self.bind)
        self.Gb, self.Pb = G, P
        self.Rb, self.Hb, self.Tb = self.sk.world_frames(G, P)
        self.wrist0 = {s: np.array(self.bind.arm_ik[s]["wrist"], float) for s, _ in SIDES}
        self.shoulder0 = {s: self.Hb["upperarm_" + s] for s, _ in SIDES}


def base(ctx):
    return ctx.bind.copy()


def bdelta(ctx, b):
    return ctx.bind.delta.get(b, I3)


def set_hips(p, ctx, dx=0.0, dy=0.0, dz=0.0, yaw=0.0, pitch_up=0.0, roll=0.0):
    p.hips_t = ctx.bind.hips_t + np.array([dx, dy, dz])
    p.hips_R = ry(D(yaw)) @ rx(D(-pitch_up)) @ rz(D(roll)) @ ctx.bind.hips_R


def set_spine(p, ctx, pitch_up=0.0, yaw=0.0, roll=0.0, w=(0.30, 0.35, 0.35)):
    for b, k in zip(("spine1", "spine2", "spine3"), w):
        p.delta[b] = bdelta(ctx, b) @ ry(D(yaw * k)) @ rx(D(-pitch_up * k)) @ rz(D(roll * k))


def set_head(p, ctx, pitch_up=0.0, yaw=0.0, roll=0.0, neck=0.35):
    p.delta["neck"] = bdelta(ctx, "neck") @ ry(D(yaw * neck)) @ rx(D(-pitch_up * neck)) @ rz(D(roll * neck))
    k = 1 - neck
    p.delta["head"] = bdelta(ctx, "head") @ ry(D(yaw * k)) @ rx(D(-pitch_up * k)) @ rz(D(roll * k))


def set_jaw(p, deg):
    p.delta["jaw"] = rx(D(deg))


def set_clav(p, ctx, sfx, up=0.0, fwd=0.0):
    s = 1.0 if sfx == "L" else -1.0
    p.delta["clavicle_" + sfx] = bdelta(ctx, "clavicle_" + sfx) @ rz(D(up * s)) @ ry(D(-fwd * s))


def set_arm(p, sfx, wrist, pole, palm=(0.0, -1.0, 0.0), fingers=(0.0, -0.15, 1.0), twist=0.5):
    p.arm_ik[sfx] = dict(wrist=np.asarray(wrist, float), pole=nrm(pole), palm=nrm(palm),
                         fingers=nrm(fingers), twist=twist)


def set_fingers(p, ctx, sfx, c1, c2, spread=3.0, thumb=(12.0, 12.0, 16.0), each=None):
    for i, f in enumerate(FINGERS4):
        d1, d2 = (each[i] if each else (0.0, 0.0))
        p.delta.update(K.curl(ctx.sk, sfx, f, c1 + d1, c2 + d2, spread))
    p.delta.update(K.thumb_pose(ctx.sk, sfx, *thumb))


def set_leg(p, sfx, flex=6.8, abd=4.0, rot_=0.0, knee=0.0, foot=70.0, inv=0.0):
    s = 1.0 if sfx == "L" else -1.0
    p.delta["thigh_" + sfx] = rz(D(abd * s)) @ ry(D(rot_ * s)) @ rx(D(-flex))
    p.delta["shin_" + sfx] = rx(D(knee))
    p.delta["foot_" + sfx] = rx(D(foot)) @ rz(D(-inv * s))


def pole_dir(s, up, back=-0.25, out=0.9):
    return nrm((out * s, up, back))


# puntos de la cara en la referencia de pie de la cabeza (para no meterla en el suelo)
FACE_PTS = np.array([[0.0, 1.090, 0.092], [0.0, 1.160, 0.078], [0.0, 1.032, 0.066], [0.040, 1.100, 0.060],
                     [-0.040, 1.100, 0.060], [0.0, 1.222, 0.000], [0.066, 1.130, -0.010], [-0.066, 1.130, -0.010],
                     [0.0, 1.120, -0.098]])


# puntas de los dedos de los pies y talón (pie izquierdo, referencia de pie)
TOE_PTS = np.array([[0.048, 0.0125, 0.153], [0.066, 0.0095, 0.146], [0.079, 0.0090, 0.140], [0.091, 0.0085, 0.131],
                    [0.1015, 0.0080, 0.120], [0.066, 0.010, -0.050], [0.0705, 0.005, 0.040]])


def face_low(ctx, G, P):
    sk = ctx.sk
    pts = [P["head"] + G["head"] @ (q - sk.head0["head"]) for q in FACE_PTS]
    return min(q[1] for q in pts)


def floor_fix(ctx, p, margin=0.003, iters=3, legs=True):
    """Sube muñecas, codos y caderas lo justo para que dedos, codos, rodillas y pies no
    atraviesen el suelo (y = 0)."""
    sk = ctx.sk
    for _ in range(iters):
        G, P = sk.fk(p)
        Rw, H, T = sk.world_frames(G, P)
        moved = False
        for sfx in ("L", "R"):
            if sfx not in p.arm_ik:
                continue
            nail = 0.009 if sfx == "R" else 0.006
            tips = [T["%s_2_%s" % (f, sfx)][1] - nail for f in FINGERS4] + [T["thumb_2_" + sfx][1] - 0.007]
            low = min(min(tips), H["hand_" + sfx][1] - 0.018)
            if low < margin:
                w = np.array(p.arm_ik[sfx]["wrist"], float)
                w[1] += margin - low
                p.arm_ik[sfx]["wrist"] = w
                moved = True
            e = H["forearm_" + sfx][1] - 0.024
            if e < margin:
                pole = np.array(p.arm_ik[sfx]["pole"], float)
                pole[1] += (margin - e) * 10.0
                p.arm_ik[sfx]["pole"] = nrm(pole)
                moved = True
        if legs:
            toes = []
            for sfx, s_ in (("L", 1.0), ("R", -1.0)):
                for q in TOE_PTS:
                    toes.append(sk.xform_point("foot_" + sfx, G, P, q * np.array([s_, 1.0, 1.0]))[1] - 0.009)
            low = min(H["shin_L"][1] - 0.040, H["shin_R"][1] - 0.040, T["foot_L"][1] - 0.014, T["foot_R"][1] - 0.014,
                      H["foot_L"][1] - 0.026, H["foot_R"][1] - 0.026, min(toes))
            if low < margin - 0.0005:
                p.hips_t = p.hips_t + np.array([0.0, margin - low, 0.0])
                moved = True
        if not moved:
            break
    return p


# ====================================================================== arrastre
CRAWL = dict(T=1.6, stride=0.42, duty=0.62, z_front=0.665, x_front=0.150, x_back=0.190, lift=0.11, fast=False)
CRAWL_FAST = dict(T=0.8, stride=0.36, duty=0.58, z_front=0.665, x_front=0.155, x_back=0.200, lift=0.085, fast=True)


def crawl_arm_state(c, t, ph0):
    T, duty = c["T"], c["duty"]
    v = c["stride"] / T
    ph = (t / T + ph0) % 1.0
    zf = c["z_front"]
    st = v * duty * T
    zb = zf - st
    if ph < duty:
        u = ph / duty
        z = zf - st * u
        x = lerp(c["x_front"], c["x_back"], u)
        y = 0.046 + 0.004 * math.sin(math.pi * u)
        claw = ease(u / 0.10)
        reach = 0.0
    else:
        u = (ph - duty) / (1 - duty)
        e = ease(u) if not c["fast"] else ease_out3(u) * 0.5 + ease(u) * 0.5
        z = lerp(zb, zf + 0.012, e)
        x = lerp(c["x_back"], c["x_front"], e)
        y = 0.046 + c["lift"] * math.sin(math.pi * u) ** 1.3
        claw = 1.0 - ease(u / 0.30) + ease((u - 0.82) / 0.18)
        reach = math.sin(math.pi * u)
    back = clamp01((zf - z) / max(st, 1e-6))
    return dict(z=z, x=x, y=y, claw=clamp01(claw), reach=reach, back=back, stance=ph < duty, ph=ph)


def clip_crawl(ctx, t, c=CRAWL, seed=0):
    T = c["T"]
    p = base(ctx)
    w = 2 * math.pi * t / T
    k = 1.6 if c["fast"] else 1.0
    set_hips(p, ctx, dx=0.006 * k * math.sin(w + 0.4), dy=0.006 * (0.5 - 0.5 * math.cos(2 * w)) * k,
             dz=0.012 * math.sin(2 * w - 0.5), yaw=4.0 * k * math.sin(w), roll=1.5 * k * math.sin(w + 0.6))
    sp_yaw = -6.0 * k * math.sin(w)
    set_spine(p, ctx, pitch_up=3.0 + 3.0 * (0.5 - 0.5 * math.cos(2 * w - 1.0)), yaw=sp_yaw,
              roll=5.0 * k * math.sin(w + 0.3))
    # cabeza: mira al frente compensando el giro del tronco, con espasmos
    if c["fast"]:
        tw = [(0.10, 14, -10, 6), (0.37, -18, 8, -5), (0.62, 10, 12, 4)]
    else:
        tw = [(0.35, 14, -10, 0), (1.05, -6, 4, 8)]
    yaw = -0.85 * (sp_yaw + 4.0 * k * math.sin(w))
    roll = -3.0 * k * math.sin(w + 0.6)
    pitch = 2.0 * math.sin(2 * w + 0.8)
    dec = 0.08 if c["fast"] else 0.12
    for t0, ay, ar, ap in tw:
        f = twitch(t, t0, decay=dec) + twitch(t + T, t0, decay=dec)
        yaw += ay * f
        roll += ar * f
        pitch += ap * f
    set_head(p, ctx, pitch_up=pitch, yaw=yaw, roll=roll)
    set_jaw(p, 3.0 + 2.0 * (0.5 - 0.5 * math.cos(w)))
    for sfx, s in SIDES:
        a = crawl_arm_state(c, t, 0.0 if sfx == "L" else 0.5)
        set_clav(p, ctx, sfx, up=2.0 + 5.0 * a["back"], fwd=13.0 * a["reach"] + 4.0 * (1 - a["back"]))
        wrist = (a["x"] * s, a["y"], a["z"])
        set_arm(p, sfx, wrist, pole_dir(s, lerp(-0.45, 0.85, a["back"]) + 0.3 * a["reach"], back=-0.35),
                fingers=(-0.10 * s, -0.17 - 0.10 * a["claw"] + 0.12 * a["reach"], 1.0), twist=0.5)
        cl = a["claw"]
        set_fingers(p, ctx, sfx, lerp(-4, 26, cl), lerp(4, 48, cl), spread=lerp(9, 2, cl),
                    thumb=(lerp(5, 25, cl), lerp(5, 20, cl), lerp(5, 28, cl)))
    # piernas lacias, una algo torcida
    set_leg(p, "L", flex=6.8 + 1.5 * math.sin(w + 1.2), abd=6.0 + 2.0 * math.sin(w - 0.8), rot_=-8.0,
            knee=4.0 + 2.0 * math.sin(w + 0.5), foot=72.0)
    set_leg(p, "R", flex=6.0 + 1.5 * math.sin(w + 2.0), abd=3.0 - 2.0 * math.sin(w - 0.8), rot_=8.0,
            knee=7.0 + 2.0 * math.sin(w + 1.7), foot=58.0, inv=30.0)
    return floor_fix(ctx, p)


def crawl_contacts(c):
    """Intervalos (s) con la mano apoyada, para sonidos de arañazo/arrastre."""
    T, duty = c["T"], c["duty"]
    out = {}
    for sfx, ph0 in (("L", 0.0), ("R", 0.5)):
        t0 = ((0.0 - ph0) % 1.0) * T
        t1 = t0 + duty * T
        iv = [[t0, t1]] if t1 <= T else [[t0, T], [0.0, t1 - T]]
        out["hand_" + sfx] = sorted([[round(a, 3), round(b, 3)] for a, b in iv])
    return out


# ====================================================================== quieta tumbada
def clip_idle(ctx, t):
    T = 3.0
    p = base(ctx)
    br = 0.5 - 0.5 * math.cos(2 * math.pi * 2 * t / T)       # dos respiraciones
    set_hips(p, ctx, dy=0.002 * br)
    set_spine(p, ctx, pitch_up=1.5 * br)
    p.delta["spine3"] = p.delta["spine3"] @ np.diag([1.0, 1.0, 1.0])
    roll = 15.0 * math.sin(2 * math.pi * t / T)
    yaw = 6.0 * math.sin(2 * math.pi * t / T + 1.1)
    pitch = 2.0 * ploop(t, T, 5)
    set_head(p, ctx, pitch_up=pitch, yaw=yaw, roll=roll, neck=0.3)
    set_jaw(p, 4.0 + 1.5 * br)
    for sfx, s in SIDES:
        set_arm(p, sfx, ctx.wrist0[sfx], p.arm_ik[sfx]["pole"], fingers=p.arm_ik[sfx]["fingers"])
    # dedos que tamborilean (derecha) y arañan despacio (izquierda)
    each = []
    for i, f in enumerate(FINGERS4):
        lift = 0.0
        for t0 in (0.30, 1.80):
            lift += pulse(t, t0 + 0.13 * (3 - i), t0 + 0.13 * (3 - i) + 0.20)
        each.append((-28.0 * lift, -10.0 * lift))
    set_fingers(p, ctx, "R", 8.0, 16.0, spread=3.0, each=each)
    sc = 6.0 * math.sin(2 * math.pi * t / T * 2 + 0.5)
    set_fingers(p, ctx, "L", 10.0 + sc, 20.0 + sc * 1.5, spread=2.0)
    set_leg(p, "L", flex=6.8, abd=4.5, rot_=-4.0, knee=1.0 + 1.0 * br, foot=70.0)
    set_leg(p, "R", flex=6.8, abd=3.5, rot_=10.0, knee=2.0, foot=66.0, inv=8.0)
    return floor_fix(ctx, p)


IDLE_TAPS_R = [round(t0 + 0.13 * (3 - i) + 0.10, 3) for t0 in (0.30, 1.80) for i in range(4)]


# ====================================================================== salir del agujero
EMERGE_T = 2.5
EMERGE_D = 1.40            # avance total de la raíz (m)
EMERGE_WALL0 = 0.62        # cara de la pared respecto a la raíz al empezar (z local)
EM_ZF, EM_ZB, EM_REACH = 0.67, 0.42, 0.24


def emerge_root(t):
    """Avance de la raíz: casi nada mientras salen las manos y luego tirones seguidos."""
    u = clamp01((t - 0.50) / 1.95)
    base_ = ease(u) * 0.75 + u * 0.25
    return EMERGE_D * clamp01(base_ + 0.012 * math.sin(2 * math.pi * u * 4.0) * math.sin(math.pi * u))


def emerge_schedule():
    """Por mano: lista de (t_inicio_alcance, t_apoyo, z_local_al_apoyar). Siempre queda una mano apoyada."""
    ev = {"R": [(0.06, 0.42, 0.69)], "L": [(0.30, 0.66, 0.68)]}
    state = {"R": ("reach", 0.42, 0.69), "L": ("reach", 0.66, 0.68)}
    dt = 1.0 / 240
    t = 0.0
    while t < 2.18:
        t += dt
        for sfx in ("R", "L"):
            mode, tp, zp = state[sfx]
            if mode == "reach" and t >= tp:
                state[sfx] = ("stance", tp, zp)
        for sfx, oth in (("R", "L"), ("L", "R")):
            mode, tp, zp = state[sfx]
            if mode != "stance":
                continue
            zl = zp - (emerge_root(t) - emerge_root(tp))
            om, otp, ozp = state[oth]
            if zl < EM_ZB and om == "stance" and t - otp > 0.06:
                t1 = t + EM_REACH
                ev[sfx].append((t, t1, EM_ZF))
                state[sfx] = ("reach", t1, EM_ZF)
    return ev


EMERGE_EV = emerge_schedule()


def emerge_hand(sfx, t, start):
    """Posición local de la muñeca, cierre de la garra y alcance."""
    cur = np.array(start, float)
    claw, reach = 0.4, 0.0
    s = 1.0 if sfx == "L" else -1.0
    last = None
    for (t0, t1, zp) in EMERGE_EV[sfx]:
        target = np.array([0.15 * s, 0.046, zp])
        if t < t0:
            break
        from_p = cur if last is None else last[0] - np.array([0, 0, emerge_root(t0) - last[1]])
        if t < t1:
            u = (t - t0) / (t1 - t0)
            e = ease(u)
            cur = from_p + (target - from_p) * e
            cur[1] = lerp(from_p[1], target[1], e) + 0.10 * math.sin(math.pi * u) ** 1.2
            claw = 1.0 - ease(u / 0.3) + ease((u - 0.8) / 0.2)
            reach = math.sin(math.pi * u)
            return cur, clamp01(claw), reach
        last = (target, emerge_root(t1))
        cur = target - np.array([0, 0, emerge_root(t) - emerge_root(t1)])
        claw, reach = 1.0, 0.0
    return cur, claw, reach


def clip_emerge(ctx, t):
    p = base(ctx)
    end = clip_crawl(ctx, 0.0)
    head_up = lerp(-22.0, 10.0, ease((t - 0.9) / 0.8)) - 8.0 * ease((t - 2.1) / 0.4)
    roll = 18.0 * math.sin(math.pi * clamp01((t - 1.0) / 1.2)) * (1 - ease((t - 2.2) / 0.3))
    set_head(p, ctx, pitch_up=head_up, yaw=4.0 * math.sin(3.0 * t), roll=roll)
    set_jaw(p, 3.0 + 8.0 * pulse(t, 1.1, 2.0))
    sq = math.sin(math.pi * clamp01((t - 1.5) / 0.8))
    set_hips(p, ctx, dy=-0.004 * (1 - ease((t - 1.6) / 0.5)), yaw=6.0 * sq * math.sin(9.0 * t),
             roll=4.0 * sq * math.sin(9.0 * t + 1.0))
    set_spine(p, ctx, pitch_up=lerp(-8.0, 3.0, ease((t - 0.8) / 0.9)), roll=5.0 * sq * math.sin(9.0 * t + 0.5))
    for sfx, s in SIDES:
        cur, claw, reach = emerge_hand(sfx, t, (0.11 * s, 0.050, 0.47))
        back = clamp01((EM_ZF - cur[2]) / (EM_ZF - EM_ZB))
        set_clav(p, ctx, sfx, up=2.0 + 5.0 * back, fwd=12.0 * reach + 4.0 * (1 - back))
        set_arm(p, sfx, cur, pole_dir(s, lerp(-0.4, 0.85, back) + 0.3 * reach, back=-0.35),
                fingers=(-0.10 * s, -0.20 - 0.08 * claw + 0.12 * reach, 1.0))
        set_fingers(p, ctx, sfx, lerp(-4, 26, claw), lerp(4, 48, claw), spread=lerp(9, 2, claw),
                    thumb=(lerp(5, 25, claw), lerp(5, 20, claw), lerp(5, 28, claw)))
    e = ease((t - 2.0) / 0.5)
    set_leg(p, "L", flex=lerp(4.0, 6.8, e), abd=lerp(2.0, 6.0, e), rot_=lerp(0.0, -8.0, e),
            knee=lerp(2.0, 4.0, e), foot=lerp(76.0, 72.0, e))
    set_leg(p, "R", flex=lerp(4.0, 6.0 + 1.5 * math.sin(2.0), e), abd=lerp(2.0, 3.0, e), rot_=lerp(4.0, 8.0, e),
            knee=lerp(3.0, 7.0 + 2.0 * math.sin(1.7), e), foot=lerp(74.0, 58.0, e), inv=lerp(0.0, 30.0, e))
    p = floor_fix(ctx, p)
    wend = ease((t - (EMERGE_T - 0.30)) / 0.30)
    if wend > 0:
        p = blend_pose(p, end, wend)
    return p


def emerge_plants():
    return {"hand_" + s: [round(t1, 3) for (t0, t1, z) in EMERGE_EV[s]] for s in ("L", "R")}


# ====================================================================== esquivas
DODGE_T = 0.25
DODGE_X = 0.60


def dodge_root(t, s):
    return s * DODGE_X * ease_out3(t / DODGE_T) ** 0.8


def clip_dodge(ctx, t, s):
    """s = +1 esquiva a su izquierda (+X), -1 a su derecha. Quiebro brusco y postura retorcida."""
    u = clamp01(t / DODGE_T)
    snap = ease_out3(u)
    whip = math.sin(math.pi * min(u * 1.25, 1.0))
    p = clip_crawl(ctx, 0.0)
    # el tronco se dobla en C: el pecho va delante, las caderas detrás
    set_hips(p, ctx, dx=-0.10 * s * whip, dy=0.035 * whip, yaw=-14.0 * s * whip + 10.0 * s * snap,
             roll=-10.0 * s * whip + 6.0 * s * snap)
    set_spine(p, ctx, pitch_up=4.0 + 4.0 * whip, yaw=22.0 * s * snap, roll=-24.0 * s * whip - 10.0 * s * snap)
    set_head(p, ctx, pitch_up=6.0 * whip - 4.0 * snap, yaw=-28.0 * s * snap, roll=-40.0 * s * snap + 12.0 * s * whip, neck=0.45)
    set_jaw(p, 5.0 + 14.0 * whip)
    lead = "L" if s > 0 else "R"
    trail = "R" if s > 0 else "L"
    sl, st = (1.0 if lead == "L" else -1.0), (1.0 if trail == "L" else -1.0)
    w_lead = np.array([lerp(0.15, 0.36, snap) * sl, 0.046 + 0.09 * whip, lerp(0.665, 0.54, snap)])
    w_trail = np.array([lerp(0.19, -0.02, snap) * st, 0.046 + 0.05 * whip, lerp(0.46, 0.50, snap)])
    set_arm(p, lead, w_lead, pole_dir(sl, 0.2 + 0.5 * whip, back=-0.3), fingers=(0.35 * sl * snap, -0.18, 1.0))
    set_arm(p, trail, w_trail, pole_dir(st, 0.7, back=-0.4), fingers=(-0.45 * st * snap, -0.18, 1.0))
    set_fingers(p, ctx, lead, lerp(26, 30, snap), lerp(48, 60, snap), spread=lerp(2, 10, whip))
    set_fingers(p, ctx, trail, 26, 50, spread=3)
    set_clav(p, ctx, lead, up=4.0, fwd=10.0 * whip)
    set_clav(p, ctx, trail, up=6.0, fwd=2.0)
    set_leg(p, lead, flex=6.8, abd=lerp(6.0, -4.0, snap), rot_=lerp(-8.0, 8.0, snap), knee=lerp(4.0, 16.0, snap), foot=70.0, inv=lerp(0.0, 20.0, snap))
    set_leg(p, trail, flex=6.0, abd=lerp(3.0, 16.0, snap), rot_=lerp(8.0, -4.0, snap), knee=lerp(7.0, 12.0, snap), foot=60.0, inv=10.0)
    return floor_fix(ctx, p)


# ====================================================================== salto a la cara
LUNGE_T = 0.5
LUNGE_D = 1.0


def lunge_root(t):
    return 0.03 * ease(t / 0.15) + (LUNGE_D - 0.03) * ease((t - 0.15) / 0.33)


def clip_lunge(ctx, t):
    p = clip_crawl(ctx, 0.0)
    a = ease(t / 0.15)                 # anticipación: se encoge
    b = ease((t - 0.15) / 0.30)        # impulso y alcance
    rise = 0.41 * b
    pitch = 70.0 * b
    set_hips(p, ctx, dy=-0.004 * a * (1 - b) + rise, dz=-0.02 * a * (1 - b) + 0.10 * b,
             pitch_up=pitch, roll=4.0 * math.sin(math.pi * b))
    set_spine(p, ctx, pitch_up=lerp(lerp(3.0, -6.0, a), 4.0, b), yaw=3.0 * b)
    set_head(p, ctx, pitch_up=lerp(lerp(0.0, -16.0, a), -34.0, b), yaw=6.0 * b, roll=-10.0 * b, neck=0.4)
    set_jaw(p, lerp(4.0, 30.0, ease((t - 0.22) / 0.2)))
    G, P = ctx.sk.fk(p)
    for sfx, s in SIDES:
        sh = P["clavicle_" + sfx] + G["clavicle_" + sfx] @ (ctx.sk.head0["upperarm_" + sfx] - ctx.sk.head0["clavicle_" + sfx])
        plant = np.array(clip_crawl(ctx, 0.0).arm_ik[sfx]["wrist"])
        crouch = plant + np.array([0.0, 0.0, -0.01])
        reach = np.array([0.11 * s, 1.20, 0.42 + 0.02 * s])
        wr = crouch if t < 0.15 else crouch + (reach - crouch) * ease((t - 0.18) / 0.27)
        if t >= 0.15:
            wr = wr - np.array([0, 0, lunge_root(t) - lunge_root(0.15)]) * (1 - ease((t - 0.18) / 0.27))
        set_arm(p, sfx, wr, pole_dir(s, lerp(0.8, -0.6, b), back=lerp(-0.35, -0.8, b), out=lerp(0.9, 0.6, b)),
                palm=nrm(lerp(np.array([0.0, -1.0, 0.0]), np.array([0.0, -0.2, 1.0]), b)),
                fingers=nrm(lerp(np.array([-0.10 * s, -0.17, 1.0]), np.array([-0.05 * s, 1.0, 0.25]), b)))
        set_fingers(p, ctx, sfx, lerp(26, 16, b), lerp(48, 34, b), spread=lerp(2, 14, b),
                    thumb=(lerp(25, 10, b), lerp(20, 8, b), lerp(28, 12, b)))
        set_clav(p, ctx, sfx, up=lerp(4.0, 16.0, b), fwd=lerp(4.0, 14.0, b))
    # piernas: cuelgan hacia atrás, rodillas dobladas
    set_leg(p, "L", flex=lerp(6.8, -10.0, b), abd=lerp(6.0, 9.0, b), rot_=lerp(-8.0, -12.0, b), knee=lerp(4.0, 52.0, b), foot=lerp(72.0, 40.0, b))
    set_leg(p, "R", flex=lerp(6.0, -4.0, b), abd=lerp(3.0, 6.0, b), rot_=lerp(8.0, 14.0, b), knee=lerp(7.0, 64.0, b), foot=lerp(58.0, 36.0, b), inv=30.0)
    return floor_fix(ctx, p)


# ====================================================================== golpe de escopeta
HIT_T = 0.6
HIT_D = 0.50


def hit_root(t):
    return -HIT_D * ease_out3(t / 0.36)


def clip_hit(ctx, t):
    p = clip_crawl(ctx, 0.0)
    imp = twitch(t, 0.0, rise=0.025, decay=0.10)          # latigazo
    lift = math.sin(math.pi * clamp01(t / 0.42)) ** 0.8
    land = ease((t - 0.30) / 0.22)
    set_hips(p, ctx, dy=0.03 * lift, dz=-0.03 * imp, pitch_up=6.0 * lift * (1 - 0.6 * land), roll=-6.0 * lift + 5.0 * land,
             yaw=-6.0 * land)
    set_spine(p, ctx, pitch_up=lerp(3.0, 36.0, lift) - 14.0 * land, yaw=-8.0 * lift + 5.0 * land, roll=10.0 * land)
    snap = twitch(t, 0.0, rise=0.03, decay=0.06) - 0.6 * twitch(t, 0.10, rise=0.04, decay=0.08)
    set_head(p, ctx, pitch_up=42.0 * snap - 18.0 * land, yaw=-14.0 * land, roll=22.0 * land - 10.0 * lift, neck=0.5)
    set_jaw(p, 4.0 + 22.0 * lift)
    for sfx, s in SIDES:
        fl = clamp01(lift * 1.3)
        wide = np.array([0.46 * s, 0.30, 0.30])
        down = np.array([0.40 * s, 0.045, 0.42 + 0.04 * s])
        plant = np.array(clip_crawl(ctx, 0.0).arm_ik[sfx]["wrist"])
        if t < 0.30:
            wr = plant + (wide - plant) * ease_out3(t / 0.12)
        else:
            wr = wide + (down - wide) * land
        set_arm(p, sfx, wr, pole_dir(s, lerp(0.2, 0.9, land), back=-0.6),
                palm=nrm(lerp(np.array([0.0, 0.3, 1.0]), np.array([0.0, -1.0, 0.0]), land)),
                fingers=nrm(lerp(np.array([0.9 * s, 0.2, 0.3]), np.array([0.4 * s, -0.15, 1.0]), land)))
        set_fingers(p, ctx, sfx, lerp(-8, 20, land), lerp(-4, 40, land), spread=lerp(14, 4, land))
        set_clav(p, ctx, sfx, up=lerp(14.0, 4.0, land), fwd=-6.0 * fl)
    hp = 6.0 * lift * (1 - 0.6 * land)
    set_leg(p, "L", flex=6.8 - hp - 2.0 * lift, abd=lerp(6.0, 12.0, land), rot_=-8.0, knee=4.0 + 18.0 * pulse(t, 0.05, 0.40), foot=70.0)
    set_leg(p, "R", flex=6.0 - hp - 3.0 * lift, abd=lerp(3.0, 10.0, land), rot_=lerp(8.0, 12.0, land), knee=7.0 + 14.0 * pulse(t, 0.08, 0.45), foot=58.0, inv=30.0)
    return floor_fix(ctx, p)


# ====================================================================== muerte
DEATH_T = 1.6


def clip_death(ctx, t):
    p = clip_crawl(ctx, 0.0)
    c = ease(t / 0.42)
    t1 = twitch(t, 0.52, rise=0.03, decay=0.07)
    t2 = twitch(t, 0.86, rise=0.03, decay=0.06) * 0.55
    set_hips(p, ctx, dy=lerp(0.0, -0.004, c) + 0.010 * t1, roll=lerp(0.0, 7.0, c), yaw=lerp(0.0, -5.0, c))
    set_spine(p, ctx, pitch_up=lerp(3.0, -15.0, c) + 7.0 * t1 + 3.0 * t2, yaw=lerp(0.0, 6.0, c), roll=lerp(0.0, -5.0, c) + 4.0 * t1)
    set_head(p, ctx, pitch_up=lerp(0.0, -62.0, ease(t / 0.48)) + 10.0 * t1, yaw=lerp(0.0, 34.0, c) + 12.0 * t1 - 6.0 * t2,
             roll=lerp(0.0, 14.0, c), neck=0.45)
    set_jaw(p, lerp(4.0, 12.0, c) + 6.0 * t1)
    for sfx, s in SIDES:
        plant = np.array(clip_crawl(ctx, 0.0).arm_ik[sfx]["wrist"])
        out = np.array([0.34 * s, 0.040, 0.47 + 0.05 * s])
        wr = plant + (out - plant) * c
        wr = wr + np.array([0.0, 0.03 * t1 * (1 if sfx == "R" else 0.5), 0.0])
        set_arm(p, sfx, wr, pole_dir(s, lerp(0.6, -0.2, c), back=-0.2),
                palm=(0.0, -1.0, 0.0), fingers=(0.25 * s * c - 0.10 * s, -0.18, 1.0))
        tw = t1 if sfx == "R" else t2
        set_fingers(p, ctx, sfx, lerp(26, 12, c) + 20.0 * tw, lerp(48, 22, c) + 30.0 * tw, spread=4.0)
        set_clav(p, ctx, sfx, up=lerp(4.0, -4.0, c) + 6.0 * t1, fwd=lerp(4.0, -2.0, c))
    set_leg(p, "L", flex=6.8, abd=6.0 + 2.0 * c, rot_=-8.0, knee=4.0 + 22.0 * t1, foot=72.0)
    set_leg(p, "R", flex=6.0, abd=3.0 + 2.0 * c, rot_=8.0, knee=7.0 + 18.0 * t2, foot=58.0, inv=30.0)
    p = floor_fix(ctx, p)
    # si la cara toca el suelo, se levanta un poco la cabeza (menos flexión)
    for _ in range(6):
        G, P = ctx.sk.fk(p)
        low = face_low(ctx, G, P)
        if low >= 0.004:
            break
        p.delta["head"] = p.delta["head"] @ rx(D(-4.0 * (0.004 - low) / 0.004))
    return p


# ====================================================================== mezclas
def mat2quat(R):
    """Cuaternión (w, x, y, z) de una matriz de rotación 3x3."""
    t = np.trace(R)
    if t > 0:
        s_ = math.sqrt(t + 1.0) * 2
        q = np.array([0.25 * s_, (R[2, 1] - R[1, 2]) / s_, (R[0, 2] - R[2, 0]) / s_, (R[1, 0] - R[0, 1]) / s_])
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s_ = math.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        q = np.array([(R[2, 1] - R[1, 2]) / s_, 0.25 * s_, (R[0, 1] + R[1, 0]) / s_, (R[0, 2] + R[2, 0]) / s_])
    elif R[1, 1] > R[2, 2]:
        s_ = math.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        q = np.array([(R[0, 2] - R[2, 0]) / s_, (R[0, 1] + R[1, 0]) / s_, 0.25 * s_, (R[1, 2] + R[2, 1]) / s_])
    else:
        s_ = math.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
        q = np.array([(R[1, 0] - R[0, 1]) / s_, (R[0, 2] + R[2, 0]) / s_, (R[1, 2] + R[2, 1]) / s_, 0.25 * s_])
    return q / np.linalg.norm(q)


def quat2mat(q):
    w, x, y, z = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def qslerp(a, b, t):
    d = float(np.dot(a, b))
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        r = a + (b - a) * t
        return r / np.linalg.norm(r)
    th = math.acos(d)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th)


def blend_pose(a, b, w):
    """Mezcla dos poses (rotaciones por slerp de cuaterniones, posiciones lineales)."""
    out = a.copy()
    out.hips_t = a.hips_t * (1 - w) + b.hips_t * w

    def sl(R1, R2):
        return quat2mat(qslerp(mat2quat(R1), mat2quat(R2), w))
    out.hips_R = sl(a.hips_R, b.hips_R)
    keys = set(a.delta) | set(b.delta)
    for k in keys:
        out.delta[k] = sl(a.delta.get(k, I3), b.delta.get(k, I3))
    for s in a.arm_ik:
        A, B_ = a.arm_ik[s], b.arm_ik.get(s, a.arm_ik[s])
        out.arm_ik[s] = dict(wrist=A["wrist"] * (1 - w) + np.asarray(B_["wrist"]) * w,
                             pole=nrm(np.asarray(A["pole"]) * (1 - w) + np.asarray(B_["pole"]) * w),
                             palm=nrm(np.asarray(A["palm"]) * (1 - w) + np.asarray(B_["palm"]) * w),
                             fingers=nrm(np.asarray(A["fingers"]) * (1 - w) + np.asarray(B_["fingers"]) * w),
                             twist=A.get("twist", 0.5))
    return out


# ====================================================================== catálogo
CLIPS = [  # nombre, duración, bucle
    ("crawl", CRAWL["T"], True),
    ("crawl_fast", CRAWL_FAST["T"], True),
    ("emerge", EMERGE_T, False),
    ("dodge_L", DODGE_T, False),
    ("dodge_R", DODGE_T, False),
    ("lunge", LUNGE_T, False),
    ("hit_back", HIT_T, False),
    ("death", DEATH_T, False),
    ("idle_prone", 3.0, True),
]


def clip_pose(ctx, name, t):
    if name == "crawl":
        return clip_crawl(ctx, t, CRAWL)
    if name == "crawl_fast":
        return clip_crawl(ctx, t, CRAWL_FAST)
    if name == "emerge":
        return clip_emerge(ctx, t)
    if name == "dodge_L":
        return clip_dodge(ctx, t, 1.0)
    if name == "dodge_R":
        return clip_dodge(ctx, t, -1.0)
    if name == "lunge":
        return clip_lunge(ctx, t)
    if name == "hit_back":
        return clip_hit(ctx, t)
    if name == "death":
        return clip_death(ctx, t)
    if name == "idle_prone":
        return clip_idle(ctx, t)
    raise KeyError(name)


def root_motion(name, t):
    """(x, z) acumulado de la raíz en el instante t (lo aplica el juego)."""
    if name == "crawl":
        return 0.0, CRAWL["stride"] * t / CRAWL["T"]
    if name == "crawl_fast":
        return 0.0, CRAWL_FAST["stride"] * t / CRAWL_FAST["T"]
    if name == "emerge":
        return 0.0, emerge_root(t)
    if name == "dodge_L":
        return dodge_root(t, 1.0), 0.0
    if name == "dodge_R":
        return dodge_root(t, -1.0), 0.0
    if name == "lunge":
        return 0.0, lunge_root(t)
    if name == "hit_back":
        return 0.0, hit_root(t)
    return 0.0, 0.0


# ====================================================================== muelles del pelo y del velo
SPRING = {  # largo, rigidez hacia la forma de reposo, amortiguación, ángulo máx. (grados)
    "hair_F": (0.24, 26.0, 5.0, 75.0),
    "hair_B": (0.20, 34.0, 6.0, 60.0),
    "veil": (0.24, 40.0, 8.0, 45.0),
}
# el reposo del velo sigue al pecho (descansa en la espalda), el del pelo a la cabeza
SPRING_FRAME = {"hair_F": "head", "hair_B": "head", "veil": "spine3"}
SPRING_G = {"hair_F": 0.25, "hair_B": 0.30, "veil": 0.70}


def rot_between(a, b):
    a, b = nrm(a), nrm(b)
    v = np.cross(a, b)
    c = float(np.dot(a, b))
    if np.linalg.norm(v) < 1e-9:
        return I3.copy() if c > 0 else rot(np.array([1.0, 0, 0]), math.pi)
    return rot(v, math.atan2(np.linalg.norm(v), c))


def sample_clip(ctx, name, dur, loop):
    """Lista de (G, P) por fotograma con el pelo y el velo simulados."""
    sk = ctx.sk
    n = int(round(dur * FPS))
    poses = [clip_pose(ctx, name, f / FPS) for f in range(n + 1)]
    fk = [sk.fk(p) for p in poses]
    rm = [root_motion(name, f / FPS) for f in range(n + 1)]
    out_dirs = {}
    for b, (L, ks, cd, amax) in SPRING.items():
        d_bind = ctx.Rb[b][:, 1]
        fb = SPRING_FRAME[b]
        Gh0 = ctx.Gb[fb]
        gk = SPRING_G[b]
        # serie de pivotes y direcciones de reposo (mundo, con la raíz)
        piv, drest = [], []
        for (G, P), (mx, mz) in zip(fk, rm):
            Gr = G[fb] @ Gh0.T
            piv.append(P[b] + np.array([mx, 0.0, mz]))
            drest.append(nrm(Gr @ d_bind))
        piv, drest = np.array(piv), np.array(drest)
        dt = 1.0 / FPS
        sub = 4
        h = dt / sub
        g = np.array([0.0, -9.81, 0.0])

        def step(q, v, pv, dr):
            tgt = pv + dr * L
            acc = gk * g + ks * (tgt - q) - cd * v
            qf = q + (v + acc * h) * h
            dv = nrm(qf - pv)
            ang = math.acos(min(max(np.dot(dv, dr), -1.0), 1.0))
            if ang > math.radians(amax):
                ax = np.cross(dr, dv)
                if np.linalg.norm(ax) > 1e-9:
                    dv = rot(ax, math.radians(amax)) @ dr
            qn = pv + dv * L
            return qn, (qn - q) / h

        def run(nloops, q, v):
            res = []
            for _ in range(nloops):
                res = []
                for f in range(n + 1):
                    for s_ in range(sub):
                        fi = max(f - 1 + (s_ + 1) / sub, 0.0)
                        i0 = int(math.floor(fi))
                        i1 = min(i0 + 1, n)
                        w_ = fi - i0
                        pv = piv[i0] * (1 - w_) + piv[i1] * w_
                        dr = nrm(drest[i0] * (1 - w_) + drest[i1] * w_)
                        q, v = step(q, v, pv, dr)
                    res.append(nrm(q - piv[f]))
                if loop:
                    # el siguiente bucle empieza donde acabó éste (la raíz vuelve al origen)
                    q = q - (piv[n] - piv[0])
            return res, q, v
        q0 = piv[0] + drest[0] * L
        v0 = np.zeros(3)
        if not loop:
            for _ in range(240):
                q0, v0 = step(q0, v0, piv[0], drest[0])
            res, _, _ = run(1, q0, v0)
        else:
            res, _, _ = run(3, q0, v0)
            d0, d1 = res[0], res[-1]
            v_ = np.cross(d1, d0)
            if np.linalg.norm(v_) > 1e-9:
                ang = math.atan2(np.linalg.norm(v_), np.dot(d1, d0))
                res = [nrm(rot(v_, ang * f / n) @ res[f]) for f in range(n + 1)]
        out_dirs[b] = (np.array(res), drest)
    frames = []
    for f, (G, P) in enumerate(fk):
        G = dict(G)
        for b in SPRING:
            dirs, drest = out_dirs[b]
            fb = SPRING_FRAME[b]
            Gr = G[fb] @ ctx.Gb[fb].T
            Rrest = Gr @ ctx.Rb[b]
            Rw = rot_between(drest[f], dirs[f]) @ Rrest
            G[b] = Rw @ sk.R0[b].T
        frames.append((G, P))
    return frames, poses, rm


# ====================================================================== Blender
C_GL2BL = np.array([[1.0, 0, 0], [0, 0, -1.0], [0, 1.0, 0]])


def world_to_bl(R, P):
    M = np.eye(4)
    M[:3, :3] = C_GL2BL @ R
    M[:3, 3] = C_GL2BL @ P
    return M


def write_action(arm_ob, sk, name, frames, loop, loc_bones=("hips",), rename=None):
    import bpy
    from mathutils import Matrix
    rn = rename or {}
    inv = {v: k for k, v in rn.items()}
    bones = arm_ob.data.bones
    rest = {inv.get(b.name, b.name): np.array(b.matrix_local) for b in bones}
    parent = {inv.get(b.name, b.name): (inv.get(b.parent.name, b.parent.name) if b.parent else None) for b in bones}
    order = [b for b in sk.order if b in rest]
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if arm_ob.animation_data is None:
        arm_ob.animation_data_create()
    arm_ob.animation_data.action = act
    n = len(frames)
    quats = {b: [] for b in order}
    locs = {b: [] for b in order}
    for G, P in frames:
        R, H, T = sk.world_frames(G, P)
        M = {b: world_to_bl(R[b], H[b]) for b in order}
        for b in order:
            p = parent[b]
            if p is None:
                basis = np.linalg.inv(rest[b]) @ M[b]
            else:
                rel = np.linalg.inv(rest[p]) @ rest[b]
                basis = np.linalg.inv(M[p] @ rel) @ M[b]
            mb = Matrix(basis.tolist())
            loc, q, sc = mb.decompose()
            if quats[b] and np.dot(quats[b][-1], (q.w, q.x, q.y, q.z)) < 0:
                q = -q
            quats[b].append((q.w, q.x, q.y, q.z))
            locs[b].append(tuple(loc))
    fr = np.arange(n, dtype=np.float64)
    chans = []
    max_loc = 0.0
    for b in order:
        bn = rn.get(b, b)
        chans.append(('pose.bones["%s"].rotation_quaternion' % bn, np.array(quats[b]), bn))
        L = np.array(locs[b])
        if b in loc_bones:
            chans.append(('pose.bones["%s"].location' % bn, L, bn))
        elif b not in ("root", "arm_root"):
            max_loc = max(max_loc, float(np.abs(L).max()))
    for path, arr, grp in chans:
        for i in range(arr.shape[1]):
            fc = act.fcurve_ensure_for_datablock(arm_ob, path, index=i, group_name=grp)
            kp = fc.keyframe_points
            kp.add(n)
            kp.foreach_set("co", np.stack([fr, arr[:, i]], 1).ravel())
            kp.foreach_set("interpolation", np.full(n, 1, np.int32))
            fc.update()
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = n - 1
    act.use_cyclic = bool(loop)
    return act, max_loc
