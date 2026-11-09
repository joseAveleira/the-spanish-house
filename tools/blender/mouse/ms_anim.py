# Animaciones procedurales: cinemática directa + IK analítica de dos huesos para las patas,
# cola que se apoya en el suelo y claves por fotograma (60 fps) en acciones separadas.
# Todo el cálculo de poses se hace en el espacio de la armadura (ejes Blender, Z arriba,
# el ratón mira a -Y). La raíz no se mueve nunca (animaciones en el sitio).
import math
import numpy as np
import bpy
from mathutils import Vector, Quaternion, Matrix
import ms_params as P
import ms_body as B

DEG = math.pi / 180.0
X = Vector((1.0, 0.0, 0.0))
Y = Vector((0.0, 1.0, 0.0))
Z = Vector((0.0, 0.0, 1.0))
FWD = Vector((0.0, -1.0, 0.0))
I4 = Matrix.Identity(4)
TAILS = ["tail%d" % i for i in range(1, 9)]
SIDES = (("L", 1), ("R", -1))
ST, CS = math.sin(P.WALL_TILT), math.cos(P.WALL_TILT)
WALL_N = Vector((0.0, CS, ST))          # normal de la pared hacia el ratón (Blender)
WALL_U = Vector((0.0, -ST, CS))         # "arriba" a lo largo de la pared


def G(p):
    return Vector((p[0], -p[2], p[1]))


def GL(v):
    return np.array([v.x, v.z, -v.y])


def wall_dist(v):
    return CS * (v.y + P.WALL_Z0) + ST * v.z


def wall_point(x, s, off=0.0):
    """Punto de la pared a 's' metros de la base (medidos sobre la pared) y 'off' delante."""
    return Vector((x, -P.WALL_Z0, 0.0)) + WALL_U * s + WALL_N * off


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


def ease5(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * t * (t * (t * 6 - 15) + 10)


def lerp(a, b, t):
    return a + (b - a) * t


def loopnoise(t, period, seed, ks=(1, 2, 3, 5), amp=(1.0, 0.5, 0.33, 0.2)):
    """Ruido suave periódico (vale 0 en t = 0)."""
    rng = np.random.default_rng(seed)
    v = 0.0
    tot = 0.0
    for k, a in zip(ks, amp):
        ph = rng.uniform(0, 2 * math.pi)
        v += a * (math.sin(2 * math.pi * k * t / period + ph) - math.sin(ph))
        tot += a
    return v / tot


def pulse(t, t0, t1):
    """0 fuera de [t0, t1]; campana suave dentro."""
    if t <= t0 or t >= t1:
        return 0.0
    x = (t - t0) / (t1 - t0)
    return math.sin(math.pi * x) ** 2

# ====================================================================== rig


class Rig:
    def __init__(self, ob, lm):
        self.ob = ob
        bones = ob.data.bones
        self.rest = {b.name: b.matrix_local.copy() for b in bones}
        self.parent = {b.name: (b.parent.name if b.parent else None) for b in bones}
        self.length = {b.name: b.length for b in bones}
        self.rel = {}
        for n, p in self.parent.items():
            self.rel[n] = self.rest[p].inverted() @ self.rest[n] if p else self.rest[n].copy()
        order, seen = [], set()

        def visit(n):
            if n in seen:
                return
            if self.parent[n]:
                visit(self.parent[n])
            seen.add(n)
            order.append(n)
        for n in self.parent:
            visit(n)
        self.order = order
        self.lm = lm
        self.head0 = {n: self.rest[n].translation.copy() for n in self.rest}
        # radios y alturas de reposo de la cola en los extremos de cada hueso
        L = lm["tail_len"]
        self.tail_r = [float(B.tail_radius((i + 1) / 8.0)) for i in range(8)]
        self.tail_z0 = [self.rest["tail%d" % (i + 1)].translation.z for i in range(8)]
        self.tail_z0 = [(self.rest["tail%d" % (i + 1)] @ Vector((0, self.length["tail%d" % (i + 1)], 0))).z for i in range(8)]
        self.tail_base_z0 = self.head0["tail1"].z
        self.tail_s = [(i + 1) * L / 8.0 for i in range(8)]
        # polos de rodilla/codo (dirección de reposo perpendicular a la recta raíz-extremo)
        self.pole0 = {}
        for sfx, s in SIDES:
            for up, lo, en, par in (("arm", "forearm", "hand", "chest"), ("thigh", "shin", "foot", "hips")):
                S = self.head0[up + "_" + sfx]
                E = self.head0[lo + "_" + sfx]
                Wt = self.head0[en + "_" + sfx]
                u = (Wt - S).normalized()
                v = (E - S) - u * (E - S).dot(u)
                self.pole0[up + "_" + sfx] = v.normalized()
        # punta de uña en el marco local del hueso de la mano/pie
        self.claw_off = {}
        for sfx, s in SIDES:
            for en, cl in (("hand", "fclaw"), ("foot", "hclaw")):
                self.claw_off[en + "_" + sfx] = (self.rest[en + "_" + sfx].inverted() @ self.head0[cl + "_" + sfx])

    # --- rotaciones locales expresadas con ejes de reposo de la armadura
    def lrot(self, n, axis, ang):
        R = self.rest[n].to_3x3()
        return Quaternion(R.transposed() @ axis, ang)

    def body_rot(self, n, pitch_up=0.0, yaw_left=0.0, roll_right=0.0):
        """Para huesos que miran hacia delante (columna, cabeza...). Grados."""
        return (self.lrot(n, Z, yaw_left * DEG) @ self.lrot(n, X, -pitch_up * DEG)
                @ self.lrot(n, FWD, roll_right * DEG))

    def tail_rot(self, n, lift=0.0, swing_left=0.0, twist=0.0):
        return self.lrot(n, Z, -swing_left * DEG) @ self.lrot(n, X, lift * DEG)

    # --- evaluación
    def evaluate(self, pp):
        """pp: parámetros de pose (ver Pose). Devuelve (basis local, matrices del mundo)."""
        basis = {n: I4.copy() for n in self.order}
        M = {}
        # caderas
        hl = pp.get("hips_loc", Vector())
        hr = pp.get("hips_rot", (0, 0, 0))
        R = self.rest["hips"]
        q = Quaternion(R.to_3x3().transposed() @ X, 0)
        # rotación en el mundo alrededor de la cabeza de 'hips' + traslación en el mundo
        qw = (Quaternion(Z, hr[1] * DEG) @ Quaternion(X, -hr[0] * DEG) @ Quaternion(FWD, hr[2] * DEG))
        Mh = Matrix.Translation(self.head0["hips"] + hl) @ qw.to_matrix().to_4x4() @ Matrix.Translation(-self.head0["hips"]) @ R
        basis["hips"] = self.rest["hips"].inverted() @ Mh      # la raíz nunca se mueve
        for n in self.order:
            p = self.parent[n]
            if n == "hips":
                M[n] = Mh
                continue
            if p is None:
                M[n] = self.rel[n] @ basis[n]
                continue
            if n in ("spine1", "spine2", "chest", "neck", "head"):
                e = pp.get("spine", {}).get(n, (0, 0, 0))
                b = self.body_rot(n, *e).to_matrix().to_4x4()
                sc = pp.get("scale", {}).get(n)
                if sc is not None:
                    b = b @ Matrix.Diagonal((sc[0], sc[1], sc[2], 1.0))
                basis[n] = b
            elif n == "jaw":
                basis[n] = self.body_rot(n, -pp.get("jaw", 0.0)).to_matrix().to_4x4()
            elif n == "nose":
                e = pp.get("nose", (0, 0))
                basis[n] = self.body_rot(n, e[0], e[1]).to_matrix().to_4x4()
            elif n.startswith("ear_"):
                sfx = n[-1]
                s = 1 if sfx == "L" else -1
                back, out = pp.get("ears", {}).get(sfx, (0.0, 0.0))
                # 'back': plegar hacia atrás (giro sobre X); 'out': abrir hacia fuera (giro sobre -Y)
                q = self.lrot(n, X, back * DEG) @ self.lrot(n, FWD, -out * s * DEG)
                basis[n] = q.to_matrix().to_4x4()
            if n in self.LEG_BONES:
                continue           # se resuelven después (IK/FK)
            if n in TAILS:
                continue
            M[n] = M[p] @ self.rel[n] @ basis[n]
            if n == "chest":
                self._legs(pp, basis, M, "front")
            if n == "hips" or (n == "spine1"):
                pass
        self._legs(pp, basis, M, "hind")
        self._tail(pp, basis, M)
        # hojas que cuelgan de las patas
        for n in self.order:
            if n not in M:
                M[n] = M[self.parent[n]] @ self.rel[n] @ basis[n]
        return basis, M

    LEG_BONES = set(["arm_L", "forearm_L", "hand_L", "fclaw_L", "arm_R", "forearm_R", "hand_R", "fclaw_R",
                     "thigh_L", "shin_L", "foot_L", "hclaw_L", "thigh_R", "shin_R", "foot_R", "hclaw_R"])

    def _legs(self, pp, basis, M, which):
        legs = pp.get("legs", {})
        for sfx, s in SIDES:
            if which == "front":
                key, up, lo, en, cl, par = "F" + sfx, "arm_" + sfx, "forearm_" + sfx, "hand_" + sfx, "fclaw_" + sfx, "chest"
            else:
                key, up, lo, en, cl, par = "H" + sfx, "thigh_" + sfx, "shin_" + sfx, "foot_" + sfx, "hclaw_" + sfx, "hips"
            spec = legs.get(key)
            if spec is None or spec[0] == "fk":
                rots = spec[1] if spec else {}
                for n in (up, lo, en):
                    q = rots.get(n, Quaternion())
                    basis[n] = q.to_matrix().to_4x4()
                    M[n] = M[self.parent[n]] @ self.rel[n] @ basis[n]
            else:
                _, target, rdelta = spec[:3]
                self.ik(basis, M, up, lo, en, par, target, rdelta)
            M[cl] = M[en] @ self.rel[cl] @ basis[cl]

    MIN_JOINT_H = {"thigh": 0.0042, "arm": 0.0032}

    def ik(self, basis, M, up, lo, en, par, claw_target, rdelta):
        """IK de dos huesos + orientación del extremo. claw_target: dónde debe quedar la uña.
        Si no llega, levanta el talón/muñeca girando la mano/pie alrededor de la uña."""
        Rend = (rdelta.to_matrix() @ self.rest[en].to_3x3())
        off = self.claw_off[en]
        F0u = M[par] @ self.rel[up]
        S = F0u.translation
        l1, l2 = self.length[up], self.length[lo]
        reach = l1 + l2 - 0.0002
        Wt = claw_target - Rend @ off
        if (Wt - S).length > reach:
            ax = Rend.col[0].normalized()

            def wpos(a):
                Rr = Matrix.Rotation(a, 3, ax) @ Rend
                return Rr, claw_target - Rr @ off
            hi = math.radians(62.0)
            if (wpos(hi)[1] - S).length > reach:
                Rend, Wt = wpos(hi)
            else:
                lo_a = 0.0
                for _ in range(14):
                    mid = 0.5 * (lo_a + hi)
                    if (wpos(mid)[1] - S).length > reach:
                        lo_a = mid
                    else:
                        hi = mid
                Rend, Wt = wpos(hi)
        d = Wt - S
        dist = d.length
        dc = min(max(dist, abs(l1 - l2) + 1e-6), l1 + l2 - 1e-6)
        u = d.normalized()
        # polo: el de reposo girado con el padre
        Rp = (M[par].to_3x3().to_quaternion() @ self.rest[par].to_3x3().to_quaternion().inverted()).to_matrix()
        pole = Rp @ self.pole0[up]
        v = pole - u * pole.dot(u)
        if v.length < 1e-6:
            v = Rp @ Z
        v.normalize()
        ca = (l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc)
        A = math.acos(min(max(ca, -1.0), 1.0))
        E = S + u * (l1 * math.cos(A)) + v * (l1 * math.sin(A))
        hmin = self.MIN_JOINT_H.get(up.split("_")[0])
        if hmin is not None and math.sin(A) > 1e-4:
            # la rodilla/codo no baja del suelo: girar el plano de flexión lo justo (continuo)
            c = S + u * (l1 * math.cos(A))
            rho = l1 * math.sin(A)
            w = u.cross(v)
            if self.head0[up].x * w.x < 0:
                w = -w                       # w apunta hacia fuera del cuerpo
            zone = 0.0012
            target = hmin + zone
            if c.z + rho * v.z < target:
                Az = math.hypot(v.z, w.z)
                if Az > 1e-9:
                    q = (target - c.z) / rho
                    ph0 = math.atan2(w.z, v.z)
                    if q / Az >= 1.0:
                        ps = ph0
                    else:
                        da = math.acos(max(-1.0, q / Az))
                        c1, c2 = ph0 - da, ph0 + da
                        c1 = (c1 + math.pi) % (2 * math.pi) - math.pi
                        c2 = (c2 + math.pi) % (2 * math.pi) - math.pi
                        # el más pequeño; si son parecidos, hacia fuera (ángulo positivo)
                        ps = c1 if abs(c1) + 0.15 * (c1 < 0) < abs(c2) + 0.15 * (c2 < 0) else c2
                    # suavizado: entra poco a poco dentro de la zona
                    deficit = (target - (c.z + rho * v.z)) / zone
                    ps *= min(1.0, deficit) if deficit < 1.0 else 1.0
                    v = v * math.cos(ps) + w * math.sin(ps)
                    E = c + v * rho
        R0 = F0u.to_3x3().to_quaternion().to_matrix()
        q1 = R0.col[1].rotation_difference((E - S).normalized())
        Ru = q1.to_matrix() @ R0
        basis[up] = (R0.transposed() @ Ru).to_4x4()
        M[up] = M[par] @ self.rel[up] @ basis[up]
        F0l = M[up] @ self.rel[lo]
        R0l = F0l.to_3x3().to_quaternion().to_matrix()
        Wreach = S + u * dc
        q2 = R0l.col[1].rotation_difference((Wreach - F0l.translation).normalized())
        Rl = q2.to_matrix() @ R0l
        basis[lo] = (R0l.transposed() @ Rl).to_4x4()
        M[lo] = M[up] @ self.rel[lo] @ basis[lo]
        F0e = M[lo] @ self.rel[en]
        R0e = F0e.to_3x3().to_quaternion().to_matrix()
        basis[en] = (R0e.transposed() @ Rend).to_4x4()
        M[en] = M[lo] @ self.rel[en] @ basis[en]
        self.last_ik_err = max(getattr(self, "last_ik_err", 0.0), dist - dc)

    def _tail(self, pp, basis, M):
        tl = pp.get("tail", {})
        lifts = tl.get("lift", [0.0] * 8)
        swings = tl.get("swing", [0.0] * 8)
        ground = tl.get("ground", True)
        drape = tl.get("drape", ground)
        zb = (M["hips"] @ self.rel["tail1"]).translation.z
        dzb = zb - self.tail_base_z0
        for i, n in enumerate(TAILS):
            p = self.parent[n]
            q = self.tail_rot(n, lifts[i], swings[i])
            basis[n] = q.to_matrix().to_4x4()
            M[n] = M[p] @ self.rel[n] @ basis[n]
            if not ground:
                continue
            h = M[n].translation
            ln = self.length[n]
            tip = M[n] @ Vector((0.0, ln, 0.0))
            r = max(self.tail_r[i] * 1.02, self.tail_z0[i] + dzb * math.exp(-self.tail_s[i] / 0.010))
            if tip.z < r - 0.00004 or (drape and tip.z > r + 0.0003):
                d = (tip - h) / ln
                dz = min(max((r - h.z) / ln, -0.97), 0.97)
                hor = Vector((d.x, d.y, 0.0))
                if hor.length < 1e-6:
                    hor = Vector((0.0, 1.0, 0.0))
                hor.normalize()
                d2 = hor * math.sqrt(1 - dz * dz) + Z * dz
                qd = d.rotation_difference(d2)
                F0 = M[p] @ self.rel[n]
                Rn = qd.to_matrix() @ M[n].to_3x3()
                R0 = F0.to_3x3().to_quaternion().to_matrix()
                basis[n] = (R0.transposed() @ Rn).to_4x4()
                M[n] = M[p] @ self.rel[n] @ basis[n]

# ====================================================================== pies y patas


def rest_claw(rig, key):
    sfx = key[1]
    return rig.head0[("fclaw_" if key[0] == "F" else "hclaw_") + sfx].copy()


def planted(rig, key, offset=Vector(), rot=None):
    return ("ik", rest_claw(rig, key) + offset, rot or Quaternion())


def all_planted(rig):
    return {k: planted(rig, k) for k in ("FL", "FR", "HL", "HR")}


def paw_pitch(rig, key, ang):
    """Gira la mano/pie sobre su eje lateral alrededor de la uña (grados, + = dedos hacia abajo,
    la muñeca/talón sube)."""
    return Quaternion(X, ang * DEG)

# ====================================================================== clips


def breath_scale(amount):
    a = 1.0 + amount
    return {"spine2": (a, 1.0, a * 1.15 - 0.15 * 1.0), "chest": (1.0 / a, 1.0, 1.0 / (a * 1.15 - 0.15))}


def tail_rest_wave(t, period, amp, seed):
    return [amp * loopnoise(t, period, seed + i, ks=(1, 2)) for i in range(8)]


def clip_idle(rig, t):
    T = 2.8
    b = 0.5 - 0.5 * math.cos(2 * math.pi * 2.5 * t)            # 7 respiraciones (2,5 Hz)
    pp = {
        "hips_loc": Vector((0.00035 * loopnoise(t, T, 1, ks=(1, 2)), 0.0002 * loopnoise(t, T, 2, ks=(1,)),
                            0.00012 * b)),
        "hips_rot": (0.6 * b, 1.5 * loopnoise(t, T, 3, ks=(1, 2)), 1.6 * loopnoise(t, T, 4, ks=(1, 2))),
        "spine": {"spine1": (0.4 * b, 0, 0), "spine2": (0.5 * b, 0, 0), "chest": (-0.4 * b, 0, 0),
                  "neck": (2.5 * loopnoise(t, T, 5), 3.0 * loopnoise(t, T, 6), 0),
                  "head": (3.0 * loopnoise(t, T, 7), 5.0 * loopnoise(t, T, 8), 2.0 * loopnoise(t, T, 9))},
        "scale": breath_scale(0.03 * b),
        "nose": (1.6 * math.sin(2 * math.pi * 5.0 * t), 0.0),
        "jaw": 0.0,
        "ears": {"L": (6.0 * pulse(t, 0.9, 1.15) - 3.0 * pulse(t, 2.0, 2.3), 2.0 * loopnoise(t, T, 10)),
                 "R": (7.0 * pulse(t, 1.6, 1.85), 2.0 * loopnoise(t, T, 11))},
        "tail": {"lift": [0.0] * 8, "swing": [s * (1 + 0.6 * i) for i, s in enumerate(tail_rest_wave(t, T, 1.2, 20))],
                 "ground": True},
        "legs": all_planted(rig),
    }
    return pp


def clip_sniff(rig, t):
    T = 1.2
    b = 0.5 - 0.5 * math.cos(2 * math.pi * 5 * t / T)
    scan = math.sin(2 * math.pi * t / T)
    scan2 = math.sin(4 * math.pi * t / T + 0.6)
    tw = math.sin(2 * math.pi * 10 * t / T)                    # 10 ciclos en 1,2 s = 8,3 Hz
    pp = {
        "hips_loc": Vector((0.0, -0.0003, 0.0002 + 0.0001 * b)),
        "hips_rot": (2.0, 2.0 * scan, 0.0),
        "spine": {"spine1": (0.5, 1.0 * scan, 0), "spine2": (0.8 + 0.4 * b, 1.5 * scan, 0), "chest": (1.0, 2.0 * scan, 0),
                  "neck": (9.0 + 2.0 * scan2, 7.0 * scan, 0), "head": (10.0 + 3.0 * scan2, 12.0 * scan, -5.0 * scan)},
        "scale": breath_scale(0.035 * b),
        "nose": (4.5 * tw, 1.5 * math.sin(2 * math.pi * 5 * t / T)),
        "jaw": 1.2 * max(0.0, tw),
        "ears": {"L": (-6.0 + 12.0 * pulse(t, 0.25, 0.42), 4.0 + 6.0 * pulse(t, 0.7, 0.85)),
                 "R": (-6.0 + 12.0 * pulse(t, 0.62, 0.80), 4.0 + 6.0 * pulse(t, 0.15, 0.3))},
        "tail": {"lift": [0.0] * 8, "swing": [2.0 * scan * (0.5 + 0.2 * i) for i in range(8)], "ground": True},
        "legs": all_planted(rig),
    }
    return pp


def gait_foot(phase, duty, stride, lift):
    """Trayectoria de un pie en el sitio. Devuelve (desplazamiento adelante, altura, inclinación)."""
    phase %= 1.0
    if phase < duty:
        x = stride * (0.5 - phase / duty)
        return x, 0.0, 0.0, True
    s = (phase - duty) / (1 - duty)
    x = stride * (-0.5 + ease(s))
    h = lift * math.sin(math.pi * s) ** 0.9
    return x, h, 28.0 * math.sin(math.pi * s), False


def leg_from_gait(rig, key, fwd, h, pitch):
    off = FWD * fwd + Z * h
    return ("ik", rest_claw(rig, key) + off, paw_pitch(rig, key, pitch))


WALK_DUTY, WALK_STRIDE = 0.70, 0.016
RUN_T = 13 / 60.0
RUN_SPEED = 0.24
RUN_SPEC = {"HL": (0.00, 0.40), "HR": (0.05, 0.40), "FL": (0.50, 0.36), "FR": (0.57, 0.36)}


def clip_walk(rig, t):
    T = 0.45
    ph = t / T
    duty, stride = WALK_DUTY, WALK_STRIDE
    offs = {"HL": 0.0, "FL": 0.25, "HR": 0.5, "FR": 0.75}
    lifts = {"HL": 0.0034, "HR": 0.0034, "FL": 0.0026, "FR": 0.0026}
    legs = {}
    for k, o in offs.items():
        x, h, pt, st = gait_foot(ph + (1 - o), duty, stride, lifts[k])
        if k[0] == "F":
            x = x * (0.014 / stride) - 0.004       # manos: zancada algo menor, centrada atrás
        legs[k] = leg_from_gait(rig, k, x, h, pt)
    w = math.sin(2 * math.pi * ph)
    w2 = math.sin(4 * math.pi * ph)
    pp = {
        "hips_loc": Vector((0.0004 * w, 0.0, 0.00010 + 0.00022 * w2)),
        "hips_rot": (0.3 * w2, 3.0 * w, 2.0 * w),
        "spine": {"spine1": (0.0, -2.5 * w, 0), "spine2": (0.0, -2.5 * w, 0), "chest": (-0.5, -2.0 * w, -1.0 * w),
                  "neck": (3.0 + 1.0 * w2, 3.0 * w, 0), "head": (2.0 - 1.5 * w2, 3.5 * w, 0)},
        "scale": breath_scale(0.0),
        "nose": (2.0 * math.sin(2 * math.pi * 4 * ph), 0.0),
        "ears": {"L": (-4.0, 2.0), "R": (-4.0, 2.0)},
        "tail": {"lift": [0.0] * 8, "swing": [6.0 * math.sin(2 * math.pi * ph - 0.5 * i) * (0.4 + 0.15 * i) for i in range(8)],
                 "ground": True},
        "legs": legs,
    }
    return pp


def clip_run(rig, t):
    T = 13 / 60.0
    ph = t / T
    legs = {}
    for k, (o, duty) in RUN_SPEC.items():
        stride = RUN_SPEED * duty * RUN_T          # misma velocidad de suelo en las cuatro patas
        lift = 0.0070 if k[0] == "H" else 0.0060
        x, h, pt, st = gait_foot(ph + (1 - o), duty, stride, lift)
        x += -0.002 if k[0] == "H" else -0.0045
        legs[k] = leg_from_gait(rig, k, x, h, pt * 1.3)
    flex = math.cos(2 * math.pi * ph)          # +1 flexión (patas traseras bajo el cuerpo)
    bob = -math.cos(4 * math.pi * (ph - 0.20))  # bajo a mitad de cada apoyo, alto en el vuelo
    pp = {
        "hips_loc": Vector((0.0, 0.0010 * flex, 0.0008 + 0.0014 * bob)),
        "hips_rot": (-6.0 * flex + 3.0, 0.0, 0.0),
        "spine": {"spine1": (5.0 * flex, 0, 0), "spine2": (6.0 * flex, 0, 0), "chest": (3.0 * flex, 0, 0),
                  "neck": (-4.0 * flex + 4.0, 0, 0), "head": (-3.0 * flex, 0, 0)},
        "scale": breath_scale(0.0),
        "ears": {"L": (-22.0, -5.0), "R": (-22.0, -5.0)},
        "tail": {"lift": [10.0, 4.0, 1.0, 0.0, -1.0, -1.0, -1.0, -1.0],
                 "swing": [5.0 * math.sin(2 * math.pi * ph - 0.7 * i) for i in range(8)], "ground": False},
        "legs": legs,
    }
    return pp

# ---------------------------------------------------------------- de pie contra la pared


class Reared:
    """Pose base de 'scratch' calculada una vez: caderas, columna y apoyos."""

    def __init__(self, rig):
        self.rig = rig
        self.pitch = 60.0
        self.hip_h = 0.0095          # altura de la grupa (cabeza de 'hips')
        self.dsh = 0.0105            # distancia hombro-pared
        self.head_p = -12.0          # cabeceo de la cabeza respecto al cuello
        self.dead_lift = 0.0
        self.setup()

    def setup(self):
        rig = self.rig
        self.spine = {"spine1": (3.0, 0, 0), "spine2": (3.0, 0, 0), "chest": (1.0, 0, 0),
                      "neck": (-6.0, 0, 0), "head": (self.head_p, 0, 0)}
        pp = {"hips_loc": Vector(), "hips_rot": (self.pitch, 0, 0), "spine": self.spine}
        basis, M = rig.evaluate(dict(pp, legs={}, tail={"ground": False}))
        sh = M["arm_L"].translation
        hip = M["hips"].translation
        dz = self.hip_h - hip.z
        sh2 = sh + Vector((0, 0, dz))
        dwall = wall_dist(sh2)
        dy = (self.dsh - dwall) / CS
        self.hips_loc = Vector((0.0, dy, dz))
        pp["hips_loc"] = self.hips_loc
        basis, M = rig.evaluate(dict(pp, legs={}, tail={"ground": False}))
        self.M = M
        base = Vector((0.0, -P.WALL_Z0, 0.0))
        self.s_sh = (M["arm_L"].translation - base).dot(WALL_U)
        # 2) pies traseros: talón bajo la cadera, pie plano hacia delante
        self.hind = {}
        for sfx, s in SIDES:
            th = M["thigh_" + sfx].translation
            a0 = rig.head0["foot_" + sfx]
            c0 = rig.head0["hclaw_" + sfx]
            ank = Vector((a0.x + 0.0008 * s, th.y + 0.0030, a0.z))
            self.hind["H" + sfx] = ank + (c0 - a0)
        self.shoulder = {sfx: M["arm_" + sfx].translation.copy() for sfx, s in SIDES}
        self.paw_x = {"L": 0.0058, "R": -0.0058}

    def solve(self, measure, head_mask, other_mask, ground_mask, iters=6):
        """Ajusta altura de grupa, distancia a la pared y cabeceo contra la malla deformada."""
        for it in range(iters):
            basis, M = self.rig.evaluate(clip_scratch(self.rig, 0.0, self))
            pts = measure(basis)
            wd = CS * (pts[:, 1] + P.WALL_Z0) + ST * pts[:, 2]
            zmin = pts[ground_mask, 2].min()
            hw = wd[head_mask].min()
            ow = wd[other_mask].min()
            print("[reared] it %d: suelo %.2f mm, cabeza-pared %.2f mm, cuerpo-pared %.2f mm, s_hombro %.1f mm"
                  % (it, zmin * 1000, hw * 1000, ow * 1000, self.s_sh * 1000))
            ch = False
            if zmin < 0.0005:
                self.hip_h += 0.0006 - zmin
                ch = True
            if hw < 0.0032 or hw > 0.0055:
                self.head_p += (0.0040 - hw) / 0.00030
                ch = True
            if ow < 0.0004:
                self.dsh += 0.0007 - ow
                ch = True
            if not ch:
                break
            self.setup()

    def hand_rot(self, rig, sfx, lean=16.0):
        """Mano apuntando hacia arriba por la pared, palma hacia la pared, uñas tocando."""
        en = "hand_" + sfx
        yw = (WALL_U * math.cos(lean * DEG) - WALL_N * math.sin(lean * DEG)).normalized()
        zw = (-WALL_N - yw * (-WALL_N).dot(yw)).normalized()
        xw = yw.cross(zw)
        Rw = Matrix((xw, yw, zw)).transposed()
        return (Rw @ rig.rest[en].to_3x3().inverted()).to_quaternion()


# calendario de 'scratch' (s): por pata, (inicio contacto, fin contacto, arriba, abajo); alturas
# medidas sobre la pared y relativas al hombro (s_sh)
SCR_T = 0.6
LEAN = 22.0          # inclinación de los dedos hacia la pared durante el contacto (grados)
SCR_STROKES = {
    "L": [(0.10, 0.30, 0.0080, -0.0005), (0.40, 0.60, 0.0072, -0.0010)],
    "R": [(-0.05, 0.15, 0.0076, -0.0008), (0.25, 0.45, 0.0084, -0.0002)],
}
S_SH = [0.0]


def scratch_paw(sfx, t):
    """Devuelve (s sobre la pared, separación de la pared, en_contacto)."""
    st = [(a, b, c + S_SH[0], d + S_SH[0]) for a, b, c, d in SCR_STROKES[sfx]]
    t = t % SCR_T
    segs = []
    for k in range(len(st)):
        c0, c1, top, bot = st[k]
        segs.append(("c", c0, c1, top, bot))
        n0, _, ntop, _ = st[(k + 1) % len(st)]
        if n0 <= c1:
            n0 += SCR_T
        segs.append(("r", c1, n0, bot, ntop))
    for kind, a, b, s0, s1 in segs:
        for sh in (0.0, SCR_T, -SCR_T):
            if a <= t + sh <= b:
                x = (t + sh - a) / (b - a)
                if kind == "c":
                    # resbala hacia abajo, acelerando un poco
                    return lerp(s0, s1, x ** 1.25), 0.0, True
                off = 0.0055 * math.sin(math.pi * x) ** 0.8
                return lerp(s0, s1, ease(x)) + 0.002 * math.sin(math.pi * x), off, False
    return st[0][3], 0.0, True


def clip_scratch(rig, t, R):
    T = SCR_T
    ph = t / T
    S_SH[0] = R.s_sh
    legs = {}
    for sfx, s in SIDES:
        sv, off, contact = scratch_paw(sfx, t)
        tgt = wall_point(R.paw_x[sfx], sv, off)
        legs["F" + sfx] = ("ik", tgt, R.hand_rot(rig, sfx, LEAN - 8.0 * off / 0.0055))
    for k in ("HL", "HR"):
        legs[k] = ("ik", R.hind[k].copy(), Quaternion())
    bounce = math.sin(4 * math.pi * ph)
    sway = math.sin(2 * math.pi * ph)
    pp = {
        "hips_loc": R.hips_loc + WALL_U * 0.0004 * bounce + X * 0.0003 * sway,
        "hips_rot": (R.pitch + 0.8 * bounce, 1.5 * sway, 2.0 * sway),
        "spine": {k: (v[0] + (0.6 * bounce if k in ("spine2", "chest") else 0.0), v[1] + (-1.5 * sway if k == "chest" else 0.0),
                      v[2]) for k, v in R.spine.items()},
        "scale": breath_scale(0.02 * (0.5 + 0.5 * math.sin(2 * math.pi * 4 * ph))),
        "nose": (3.0 * math.sin(2 * math.pi * 6 * ph), 0.0),
        "jaw": 0.0,
        "ears": {"L": (-10.0, 4.0), "R": (-10.0, 4.0)},
        "tail": {"lift": [0.0] * 8, "swing": [8.0 * math.sin(2 * math.pi * ph - 0.6 * i) * (0.3 + 0.12 * i) for i in range(8)],
                 "ground": True},
        "legs": legs,
    }
    pp["spine"]["head"] = (R.spine["head"][0] + 1.0 * bounce, 4.0 * sway, 0.0)
    return pp


def blend_pp(a, b, w):
    """Mezcla numérica de dos poses (las patas se tratan aparte)."""
    out = {}
    out["hips_loc"] = a["hips_loc"].lerp(b["hips_loc"], w)
    out["hips_rot"] = tuple(lerp(x, y, w) for x, y in zip(a["hips_rot"], b["hips_rot"]))
    out["spine"] = {k: tuple(lerp(x, y, w) for x, y in zip(a["spine"].get(k, (0, 0, 0)), b["spine"].get(k, (0, 0, 0))))
                    for k in set(a["spine"]) | set(b["spine"])}
    sa, sb = a.get("scale", breath_scale(0)), b.get("scale", breath_scale(0))
    out["scale"] = {k: tuple(lerp(x, y, w) for x, y in zip(sa[k], sb[k])) for k in sa}
    out["nose"] = tuple(lerp(x, y, w) for x, y in zip(a.get("nose", (0, 0)), b.get("nose", (0, 0))))
    out["jaw"] = lerp(a.get("jaw", 0.0), b.get("jaw", 0.0), w)
    ea, eb = a.get("ears", {}), b.get("ears", {})
    out["ears"] = {k: tuple(lerp(x, y, w) for x, y in zip(ea.get(k, (0, 0)), eb.get(k, (0, 0)))) for k in ("L", "R")}
    ta, tb = a.get("tail", {}), b.get("tail", {})
    out["tail"] = {"lift": [lerp(x, y, w) for x, y in zip(ta.get("lift", [0] * 8), tb.get("lift", [0] * 8))],
                   "swing": [lerp(x, y, w) for x, y in zip(ta.get("swing", [0] * 8), tb.get("swing", [0] * 8))],
                   "ground": tb.get("ground", True) if w > 0.5 else ta.get("ground", True)}
    return out


def arc(p0, p1, t, lift_vec):
    return p0.lerp(p1, ease(t)) + lift_vec * math.sin(math.pi * min(max(t, 0), 1))


def clip_rear(rig, t, R):
    """De idle (t=0) a la primera pose de scratch (t=0,7)."""
    T = 0.7
    a = clip_idle(rig, 0.0)
    b = clip_scratch(rig, 0.0, R)
    # cuerpo: preparación (agacharse un poco), luego levantarse
    w = ease5(min(max((t - 0.08) / 0.42, 0.0), 1.0))
    wl = ease5(min(max((t - 0.20) / 0.42, 0.0), 1.0))
    pp = blend_pp(a, b, w)
    pp["hips_loc"] = a["hips_loc"].lerp(b["hips_loc"], wl)
    prep = pulse(t, 0.0, 0.22)
    pp["hips_loc"] = pp["hips_loc"] + Vector((0, 0.0025, -0.0012)) * prep
    pp["spine"]["head"] = (pp["spine"]["head"][0] - 6 * prep, 0, 0)
    pp["ears"] = {"L": (lerp(0, -10, w), 4 * w), "R": (lerp(0, -10, w), 4 * w)}
    legs = {}
    # traseras: saltito hacia delante (0,18-0,42 s), juntas
    for sfx, s in SIDES:
        k = "H" + sfx
        p0 = rest_claw(rig, k)
        p1 = b["legs"][k][1]
        x = min(max((t - 0.20 - (0.015 if s < 0 else 0.0)) / 0.42, 0.0), 1.0)
        xe = ease5(x)
        hop = abs(math.sin(2 * math.pi * x)) * (1 - x * 0.3)      # dos saltitos
        pos = p0.lerp(p1, xe) + Z * (0.0035 * hop)
        legs[k] = ("ik", pos, paw_pitch(rig, k, 25.0 * hop))
    # delanteras: despegan, suben y se apoyan en la pared
    for sfx, s in SIDES:
        k = "F" + sfx
        p0 = rest_claw(rig, k)
        p1 = b["legs"][k][1]
        r1 = b["legs"][k][2]
        x = (t - 0.20 - (0.04 if s < 0 else 0.0)) / (0.46 - (0.04 if s < 0 else 0.0))
        x = min(max(x, 0.0), 1.0)
        mid = WALL_N * 0.006 + Z * 0.004
        pos = p0.lerp(p1, ease(x)) + mid * math.sin(math.pi * x)
        rot = Quaternion().slerp(r1, ease(min(1.0, x * 1.3)))
        legs[k] = ("ik", pos, rot)
    pp["legs"] = legs
    return pp


def clip_slip(rig, t, R):
    """Desde la pose de scratch: resbala por la pared, cae hacia atrás y queda en idle."""
    T = 0.7
    a = clip_scratch(rig, 0.0, R)
    b = clip_idle(rig, 0.0)
    w = ease5(min(max((t - 0.16) / 0.40, 0.0), 1.0))
    wl = ease5(min(max((t - 0.08) / 0.37, 0.0), 1.0))
    pp = blend_pp(a, b, w)
    pp["hips_loc"] = a["hips_loc"].lerp(b["hips_loc"], wl)
    # pequeño rebote al aterrizar
    land = pulse(t, 0.44, 0.66)
    pp["hips_loc"] = pp["hips_loc"] + Vector((0, 0, -0.0012)) * land
    pp["spine"]["head"] = (pp["spine"]["head"][0] - 8.0 * land, pp["spine"]["head"][1], 0.0)
    pp["ears"] = {"L": (lerp(-10, 0, w) - 14 * pulse(t, 0.1, 0.5), 4 * (1 - w)), "R": (lerp(-10, 0, w) - 14 * pulse(t, 0.1, 0.5), 4 * (1 - w))}
    legs = {}
    for sfx, s in SIDES:
        k = "F" + sfx
        sv0, off0, _ = scratch_paw(sfx, 0.0)
        # 0-0,22 s: resbala pegada a la pared (acelerando)
        if t <= 0.22:
            x = t / 0.22
            sv = sv0 - 0.013 * x * x
            legs[k] = ("ik", wall_point(R.paw_x[sfx], sv, 0.0), R.hand_rot(rig, sfx, LEAN))
        else:
            x = (t - 0.22) / 0.26
            p0 = wall_point(R.paw_x[sfx], sv0 - 0.013, 0.0)
            p1 = rest_claw(rig, k)
            pos = arc(p0, p1, x, WALL_N * 0.004 + Z * 0.002)
            r0 = R.hand_rot(rig, sfx, LEAN)
            rot = r0.slerp(Quaternion(), ease(min(1.0, x * 1.2)))
            legs[k] = ("ik", pos, rot)
    for sfx, s in SIDES:
        k = "H" + sfx
        p0 = a["legs"][k][1]
        p1 = rest_claw(rig, k)
        x = min(max((t - 0.08 - (0.02 if s > 0 else 0.0)) / 0.37, 0.0), 1.0)
        hop = abs(math.sin(2 * math.pi * x)) * (1 - 0.3 * x)
        pos = p0.lerp(p1, ease5(x)) + Z * (0.0035 * hop)
        legs[k] = ("ik", pos, paw_pitch(rig, k, 22.0 * hop))
    pp["legs"] = legs
    return pp


def clip_bite(rig, t):
    # 0-0,07 preparación, 0,07-0,19 lanzarse y abrir, 0,19-0,25 cerrar de golpe, sujetar
    pre = pulse(t, 0.0, 0.13) * (1.0 if t < 0.065 else 1.0)
    lunge = ease5(min(max((t - 0.06) / 0.13, 0.0), 1.0))
    openj = ease(min(max((t - 0.07) / 0.10, 0.0), 1.0)) * (1 - ease(min(max((t - 0.19) / 0.05, 0.0), 1.0)))
    hold = ease(min(max((t - 0.24) / 0.06, 0.0), 1.0))
    shake = math.sin(2 * math.pi * (t - 0.24) / 0.055) * hold * 1.5
    pp = {
        "hips_loc": Vector((0, 0.0018 * pre - 0.0060 * lunge, -0.0006 * pre + 0.0020 * lunge)),
        "hips_rot": (-2.0 * pre + 9.0 * lunge, 0, 0),
        "spine": {"spine1": (2 * lunge, 0, 0), "spine2": (4 * lunge, 0, 0), "chest": (6 * lunge, 0, 0),
                  "neck": (-5 * pre + 10 * lunge, 0, 0), "head": (-4 * pre + 12 * lunge - 3 * openj, shake, 0)},
        "scale": breath_scale(0.0),
        "jaw": 32.0 * openj,
        "nose": (3.0 * openj, 0.0),
        "ears": {"L": (-25.0 * lunge, -6.0 * lunge), "R": (-25.0 * lunge, -6.0 * lunge)},
        "tail": {"lift": [0.0] * 8, "swing": [0.0] * 8, "ground": True},
    }
    legs = {}
    for k in ("FL", "FR"):
        x = min(max((t - 0.07) / 0.15, 0.0), 1.0)
        off = FWD * (0.0075 * ease(x)) + Z * (0.0045 * math.sin(math.pi * min(x * 1.2, 1.0)) * (1 - hold * 0.5))
        legs[k] = ("ik", rest_claw(rig, k) + off, paw_pitch(rig, k, 20 * math.sin(math.pi * x)))
    for k in ("HL", "HR"):
        legs[k] = planted(rig, k)
    pp["legs"] = legs
    return pp


def limb_fk(rig, sfx, front, a1, a2, a3, spread=0.0):
    """FK de pata: ángulos (grados) de flexión en hombro/codo/muñeca (o cadera/rodilla/tobillo)."""
    s = 1 if sfx == "L" else -1
    if front:
        up, lo, en = "arm_" + sfx, "forearm_" + sfx, "hand_" + sfx
    else:
        up, lo, en = "thigh_" + sfx, "shin_" + sfx, "foot_" + sfx
    q1 = rig.lrot(up, X, -a1 * DEG) @ rig.lrot(up, FWD, -spread * s * DEG)
    q2 = rig.lrot(lo, X, -a2 * DEG)
    q3 = rig.lrot(en, X, -a3 * DEG)
    return ("fk", {up: q1, lo: q2, en: q3})


def clip_hang(rig, t, pp_only=False):
    T = 0.8
    ph = t / T
    tw = math.sin(2 * math.pi * ph)
    tw2 = math.sin(4 * math.pi * ph + 0.8)
    n = lambda k, o: math.sin(2 * math.pi * k * ph + o)
    pp = {
        "hips_loc": Vector(),
        "hips_rot": (-6.0, 4.0 * tw, 10.0 * tw + 3.0 * tw2),
        # columna casi recta: deshace la curva del lomo
        "spine": {"spine1": (-6.0, -3.0 * tw, -4.0 * tw), "spine2": (-4.0, -2.0 * tw, -3.0 * tw),
                  "chest": (3.0, 0.0, -3.0 * tw), "neck": (4.0, 0.0, 0.0), "head": (6.0, -2.0 * tw, 0.0)},
        "scale": breath_scale(0.03 * (0.5 + 0.5 * math.sin(2 * math.pi * 4 * ph))),
        "jaw": 0.0,
        "nose": (2.0 * math.sin(2 * math.pi * 6 * ph), 0.0),
        "ears": {"L": (-35.0, -10.0), "R": (-35.0, -10.0)},
        "tail": {"lift": [3.0, 3.0, 3.0, 2.0, 1.0, 0.0, 0.0, 0.0],
                 "swing": [(12.0 * n(1, 0.5 * i) + 4.0 * n(2, 1.0 + i)) * (0.35 + 0.1 * i) for i in range(8)],
                 "ground": False},
    }
    legs = {}
    legs["FL"] = limb_fk(rig, "L", True, -55 + 35 * n(2, 0.0) + 10 * n(3, 1.0), -40 + 30 * n(2, 1.2), -25 + 25 * n(3, 0.4), 18 + 10 * n(1, 0))
    legs["FR"] = limb_fk(rig, "R", True, -55 + 35 * n(2, 2.3) + 10 * n(3, 2.0), -40 + 30 * n(2, 3.4), -25 + 25 * n(3, 2.8), 18 + 10 * n(1, 2))
    legs["HL"] = limb_fk(rig, "L", False, -28 + 26 * n(2, 0.9) + 8 * n(5, 0.3), 22 + 24 * n(2, 2.0), 12 + 20 * n(3, 1.0), 20)
    legs["HR"] = limb_fk(rig, "R", False, -28 + 26 * n(2, 3.6) + 8 * n(5, 2.1), 22 + 24 * n(2, 4.6), 12 + 20 * n(3, 3.5), 20)
    pp["legs"] = legs
    return pp


def clip_fall(rig, t):
    T = 0.4
    ph = t / T
    n = lambda k, o: math.sin(2 * math.pi * k * ph + o)
    pp = {
        "hips_loc": Vector((0, 0, 0.004)),
        "hips_rot": (4.0 + 2.0 * n(1, 0), 3.0 * n(1, 1.0), 6.0 * n(1, 0.3)),
        "spine": {"spine1": (-4.0, 0, 0), "spine2": (-3.0, 2.0 * n(1, 0), 0), "chest": (-2.0, 0, 0),
                  "neck": (10.0, 0, 0), "head": (8.0 + 3.0 * n(2, 0), 4.0 * n(1, 0.5), 0)},
        "scale": breath_scale(0.0),
        "jaw": 6.0 + 4.0 * n(2, 0.3),
        "ears": {"L": (-20.0, 25.0), "R": (-20.0, 25.0)},
        "tail": {"lift": [25.0, 12.0, 8.0, 6.0, 4.0, 2.0, 0.0, -2.0],
                 "swing": [10.0 * n(1, 0.6 * i) for i in range(8)], "ground": False},
    }
    legs = {}
    legs["FL"] = limb_fk(rig, "L", True, -40 + 25 * n(2, 0.0), -20 + 20 * n(2, 1.0), -15 + 20 * n(2, 1.6), 40 + 8 * n(1, 0))
    legs["FR"] = limb_fk(rig, "R", True, -40 + 25 * n(2, 3.1), -20 + 20 * n(2, 4.1), -15 + 20 * n(2, 4.7), 40 + 8 * n(1, 3))
    legs["HL"] = limb_fk(rig, "L", False, 20 + 25 * n(2, 1.5), -30 + 25 * n(2, 2.5), 25 + 15 * n(2, 3.0), 35)
    legs["HR"] = limb_fk(rig, "R", False, 20 + 25 * n(2, 4.6), -30 + 25 * n(2, 5.6), 25 + 15 * n(2, 6.1), 35)
    pp["legs"] = legs
    return pp


def clip_dead(rig, t, lift=0.0):
    pp = {
        "hips_loc": Vector((0.0, 0.0, lift)),
        "hips_rot": (0.0, 0.0, 88.0),
        "spine": {"spine1": (-6.0, 6.0, 0), "spine2": (-6.0, 6.0, 0), "chest": (-4.0, 4.0, 0),
                  "neck": (-12.0, 10.0, 6.0), "head": (-14.0, 6.0, 10.0)},
        "scale": breath_scale(0.0),
        "jaw": 12.0,
        "nose": (0.0, 0.0),
        "ears": {"L": (-25.0, -15.0), "R": (-30.0, 10.0)},
        "tail": {"lift": [0.0] * 8, "swing": [4.0, 6.0, 8.0, 6.0, 4.0, 2.0, -2.0, -4.0], "ground": True, "drape": True},
    }
    legs = {}
    legs["FL"] = limb_fk(rig, "L", True, 10, 50, 30, 16)
    legs["FR"] = limb_fk(rig, "R", True, 25, 70, 45, -4)
    legs["HL"] = limb_fk(rig, "L", False, 22, -28, 25, 24)
    legs["HR"] = limb_fk(rig, "R", False, 50, -55, 35, -6)
    pp["legs"] = legs
    return pp

# ====================================================================== claves


KEY_BONES = None


def clip_pose(rig, name, t, R):
    if name == "idle":
        return clip_idle(rig, t)
    if name == "sniff":
        return clip_sniff(rig, t)
    if name == "walk":
        return clip_walk(rig, t)
    if name == "run":
        return clip_run(rig, t)
    if name == "rear":
        return clip_rear(rig, t, R)
    if name == "scratch":
        return clip_scratch(rig, t, R)
    if name == "slip":
        return clip_slip(rig, t, R)
    if name == "bite":
        return clip_bite(rig, t)
    if name == "hang":
        return clip_hang(rig, t)
    if name == "fall":
        return clip_fall(rig, t)
    if name == "dead":
        return clip_dead(rig, t, R.dead_lift)
    raise KeyError(name)


def sample_clip(rig, name, dur, R):
    """Lista de (basis, M) por fotograma (incluye el último = dur)."""
    n = int(round(dur * P.FPS))
    out = []
    mouth0 = rig.head0["mouth"]
    for f in range(n + 1):
        t = f / P.FPS
        pp = clip_pose(rig, name, t, R)
        basis, M = rig.evaluate(pp)
        if name == "hang":
            # la boca (punto de mordisco) se queda fija en su posición de reposo
            d = mouth0 - M["mouth"].translation
            pp["hips_loc"] = pp["hips_loc"] + d
            basis, M = rig.evaluate(pp)
        out.append((basis, M))
    return out


def write_action(arm_ob, rig, name, frames, loop):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    if arm_ob.animation_data is None:
        arm_ob.animation_data_create()
    arm_ob.animation_data.action = act
    n = len(frames)
    fr = np.arange(n, dtype=np.float64)
    chans = []
    for bn in rig.order:
        qs = []
        prev = None
        for basis, M in frames:
            q = basis[bn].decompose()[1]
            if prev is not None and prev.dot(q) < 0:
                q = -q
            qs.append((q.w, q.x, q.y, q.z))
            prev = q
        qs = np.array(qs)
        chans.append(('pose.bones["%s"].rotation_quaternion' % bn, qs))
        if bn == "hips":
            ls = np.array([tuple(basis[bn].decompose()[0]) for basis, M in frames])
            chans.append(('pose.bones["%s"].location' % bn, ls))
        if bn in ("spine2", "chest"):
            ss = np.array([tuple(basis[bn].decompose()[2]) for basis, M in frames])
            chans.append(('pose.bones["%s"].scale' % bn, ss))
    for path, arr in chans:
        for i in range(arr.shape[1]):
            fc = act.fcurve_ensure_for_datablock(arm_ob, path, index=i, group_name=path.split('"')[1])
            kp = fc.keyframe_points
            kp.add(n)
            co = np.stack([fr, arr[:, i]], 1).ravel()
            kp.foreach_set("co", co)
            kp.foreach_set("interpolation", np.full(n, 1, np.int32))   # LINEAR
            fc.update()
    act.use_frame_range = True
    act.frame_start = 0
    act.frame_end = n - 1
    act.use_cyclic = bool(loop)
    return act
