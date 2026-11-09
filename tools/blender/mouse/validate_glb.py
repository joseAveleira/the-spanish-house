# Comprueba mouse.glb leyendo el binario directamente (sin el importador de Blender) y
# evaluando el esqueleto como lo hace three.js: huesos, clips, duraciones, triángulos,
# caja, materiales/imágenes, contacto de las uñas con la pared en 'scratch' y
# penetraciones (pared en rear/scratch/slip, suelo en todos los clips).
# Uso:
#   blender --background --factory-startup --python tools/blender/mouse/validate_glb.py -- [ruta.glb] [--frames N]
#   (o con cualquier python que tenga numpy: python validate_glb.py ruta.glb)
import json
import math
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
DEFAULT = os.path.join(ROOT, "public", "assets", "blender", "mouse.glb")
EXPECTED_BONES = (["root", "hips", "spine1", "spine2", "chest", "neck", "head", "jaw", "nose", "ear_L", "ear_R",
                   "arm_L", "forearm_L", "hand_L", "arm_R", "forearm_R", "hand_R",
                   "thigh_L", "shin_L", "foot_L", "thigh_R", "shin_R", "foot_R"]
                  + ["tail%d" % i for i in range(1, 9)] + ["fclaw_L", "fclaw_R", "hclaw_L", "hclaw_R", "mouth", "nose_tip"])
EXPECTED_CLIPS = {"idle": True, "sniff": True, "walk": True, "rear": False, "scratch": True, "slip": False,
                  "bite": False, "hang": True, "fall": True, "run": True, "dead": False}
TILT = math.radians(20.0)


def wall_dist(p):
    return math.sin(TILT) * p[..., 1] - math.cos(TILT) * (p[..., 2] - 0.040)


CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


class GLB:
    def __init__(self, path):
        data = open(path, "rb").read()
        self.size = len(data)
        jl = struct.unpack("<I", data[12:16])[0]
        self.js = json.loads(data[20:20 + jl])
        off = 20 + jl
        bl = struct.unpack("<I", data[off:off + 4])[0]
        self.bin = data[off + 8:off + 8 + bl]

    def acc(self, i):
        a = self.js["accessors"][i]
        bv = self.js["bufferViews"][a["bufferView"]]
        dt = np.dtype(CT[a["componentType"]])
        n = NC[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        cnt = a["count"]
        if stride and stride != dt.itemsize * n:
            raw = np.frombuffer(self.bin, np.uint8, count=stride * (cnt - 1) + dt.itemsize * n, offset=start)
            out = np.stack([np.frombuffer(raw[k * stride:k * stride + dt.itemsize * n].tobytes(), dt) for k in range(cnt)])
        else:
            out = np.frombuffer(self.bin, dt, count=cnt * n, offset=start).reshape(cnt, n)
        out = out.astype(np.float64)
        if a.get("normalized"):
            out = out / float(np.iinfo(dt).max)
        return out


def quat_mat(q):
    x, y, z, w = q
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def trs(t, r, s):
    M = np.eye(4)
    M[:3, :3] = quat_mat(r) * np.asarray(s)[None, :]
    M[:3, 3] = t
    return M


def slerp(a, b, t):
    d = np.dot(a, b)
    if d < 0:
        b, d = -b, -d
    if d > 0.9995:
        r = a + (b - a) * t
        return r / np.linalg.norm(r)
    th = math.acos(d)
    return (math.sin((1 - t) * th) * a + math.sin(t * th) * b) / math.sin(th)


class Scene:
    def __init__(self, g):
        self.g = g
        js = g.js
        self.nodes = js["nodes"]
        self.parent = {}
        for i, n in enumerate(self.nodes):
            for c in n.get("children", []):
                self.parent[c] = i
        self.rest = [(np.array(n.get("translation", [0, 0, 0]), float), np.array(n.get("rotation", [0, 0, 0, 1]), float),
                      np.array(n.get("scale", [1, 1, 1]), float)) for n in self.nodes]
        self.names = [n.get("name", "") for n in self.nodes]
        self.skin = js["skins"][0]
        self.joints = self.skin["joints"]
        self.ibm = g.acc(self.skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.anims = {}
        for an in js.get("animations", []):
            ch = []
            dur = 0.0
            for c in an["channels"]:
                s = an["samplers"][c["sampler"]]
                tt = g.acc(s["input"])[:, 0]
                vv = g.acc(s["output"])
                dur = max(dur, tt.max())
                ch.append((c["target"]["node"], c["target"]["path"], tt, vv, s.get("interpolation", "LINEAR")))
            self.anims[an["name"]] = (dur, ch)

    def local(self, anim, t):
        loc = [list(r) for r in self.rest]
        if anim:
            dur, ch = self.anims[anim]
            for node, path, tt, vv, interp in ch:
                if t <= tt[0]:
                    v = vv[0]
                elif t >= tt[-1]:
                    v = vv[-1]
                else:
                    k = int(np.searchsorted(tt, t) - 1)
                    f = (t - tt[k]) / (tt[k + 1] - tt[k])
                    if interp == "STEP":
                        v = vv[k]
                    elif path == "rotation":
                        v = slerp(vv[k], vv[k + 1], f)
                    else:
                        v = vv[k] * (1 - f) + vv[k + 1] * f
                idx = {"translation": 0, "rotation": 1, "scale": 2}[path]
                loc[node][idx] = np.array(v, float)
        return loc

    def world(self, anim=None, t=0.0):
        loc = self.local(anim, t)
        Wm = [None] * len(self.nodes)

        def get(i):
            if Wm[i] is None:
                M = trs(*loc[i])
                p = self.parent.get(i)
                Wm[i] = (get(p) @ M) if p is not None else M
            return Wm[i]
        for i in range(len(self.nodes)):
            get(i)
        return Wm

    def bone_pos(self, name, anim=None, t=0.0):
        Wm = self.world(anim, t)
        return Wm[self.names.index(name)][:3, 3]


def skinned_positions(sc, meshes, anim, t):
    Wm = sc.world(anim, t)
    J = np.stack([Wm[j] for j in sc.joints]) @ sc.ibm
    out = []
    for mesh_node, prims in meshes:
        Mm = Wm[mesh_node]
        for P, Jt, Wt in prims:
            # three.js: bindMatrix = matriz del nodo de la malla al enlazar (la ignoramos si es identidad)
            Ms = np.einsum("nk,nkij->nij", Wt, J[Jt.astype(int)])
            Ph = np.concatenate([P, np.ones((len(P), 1))], 1)
            out.append(np.einsum("nij,nj->ni", Ms, Ph)[:, :3])
    return out


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    path = DEFAULT
    nfr = 12
    i = 0
    while i < len(argv):
        if argv[i] == "--frames":
            nfr = int(argv[i + 1])
            i += 2
            continue
        path = argv[i]
        i += 1
    g = GLB(path)
    js = g.js
    sc = Scene(g)
    ok = True
    print("\n=== %s (%.0f KB) ===" % (path, g.size / 1024))
    # --- huesos
    jn = [sc.names[j] for j in sc.joints]
    missing = [b for b in EXPECTED_BONES if b not in jn]
    extra = [b for b in jn if b not in EXPECTED_BONES]
    print("huesos (%d): %s" % (len(jn), ", ".join(jn)))
    print("  faltan: %s  sobran: %s" % (missing or "-", extra or "-"))
    ok &= not missing
    # --- mallas / triángulos / caja
    tris_tot = 0
    meshes = []
    lo, hi = np.full(3, np.inf), np.full(3, -np.inf)
    body_tris = 0
    for ni, n in enumerate(js["nodes"]):
        if "mesh" not in n:
            continue
        m = js["meshes"][n["mesh"]]
        prims = []
        for p in m["primitives"]:
            t = js["accessors"][p["indices"]]["count"] // 3
            tris_tot += t
            mat = js["materials"][p["material"]]["name"] if "material" in p else "-"
            if mat == "mouse_body":
                body_tris += t
            a = js["accessors"][p["attributes"]["POSITION"]]
            lo = np.minimum(lo, a["min"])
            hi = np.maximum(hi, a["max"])
            print("  malla %-15s material %-14s tris %5d verts %5d  skin=%s" % (n.get("name"), mat, t, a["count"], "skin" in n))
            prims.append((g.acc(p["attributes"]["POSITION"]), g.acc(p["attributes"]["JOINTS_0"]), g.acc(p["attributes"]["WEIGHTS_0"])))
        meshes.append((ni, prims))
    print("triángulos: cuerpo %d (máx 9000), total %d (máx 11000)" % (body_tris, tris_tot))
    ok &= body_tris <= 9000 and tris_tot <= 11000
    print("caja reposo (glTF) min %s max %s tamaño %s" % (np.round(lo, 4), np.round(hi, 4), np.round(hi - lo, 4)))
    # --- materiales e imágenes
    for m in js.get("materials", []):
        pb = m.get("pbrMetallicRoughness", {})
        keys = [k for k in ("baseColorTexture", "metallicRoughnessTexture") if k in pb] + \
               [k for k in ("normalTexture", "occlusionTexture") if k in m]
        print("  material %-14s rough=%s tex=%s ext=%s" % (m["name"], pb.get("roughnessFactor", 1), keys, list(m.get("extensions", {}))))
    for im in js.get("images", []):
        bv = js["bufferViews"][im["bufferView"]]
        print("  imagen %-16s %s %.0f KB" % (im.get("name"), im.get("mimeType"), bv["byteLength"] / 1024))
    print("  luces/cámaras: %s / %s" % ("KHR_lights_punctual" in js.get("extensionsUsed", []), len(js.get("cameras", []))))
    # --- clips
    print("clips:")
    for nm, loop in EXPECTED_CLIPS.items():
        if nm not in sc.anims:
            print("  FALTA %s" % nm)
            ok = False
            continue
        dur, ch = sc.anims[nm]
        print("  %-8s %.3f s  canales %d" % (nm, dur, len(ch)))
    # bucles: primer y último fotograma iguales
    for nm, loop in EXPECTED_CLIPS.items():
        if not loop or nm not in sc.anims:
            continue
        dur, ch = sc.anims[nm]
        worst = 0.0
        for node, path, tt, vv, interp in ch:
            if path == "rotation":
                worst = max(worst, (1 - abs(float(np.dot(vv[0], vv[-1])))) * 1e3)
            else:
                worst = max(worst, float(np.abs(vv[0] - vv[-1]).max()) * 1e3)
        print("  bucle %-8s diferencia primer/último fotograma: %.4f %s" % (nm, worst, "OK" if worst < 0.05 else "REVISAR"))
        ok &= worst < 0.05
    extra_c = [k for k in sc.anims if k not in EXPECTED_CLIPS]
    if extra_c:
        print("  clips sobrantes: %s" % extra_c)
    # --- raíz quieta
    rmax = 0.0
    for nm in sc.anims:
        dur, _ = sc.anims[nm]
        for t in np.linspace(0, dur, 6):
            rmax = max(rmax, np.linalg.norm(sc.bone_pos("root", nm, t)))
    print("raíz: desplazamiento máximo %.6f m" % rmax)
    # --- reposo: puntos clave
    for b in ("nose_tip", "mouth", "fclaw_L", "fclaw_R", "hclaw_L", "hclaw_R"):
        print("  reposo %-8s %s" % (b, np.round(sc.bone_pos(b), 4)))
    # --- scratch: uñas contra la pared
    if "scratch" in sc.anims:
        dur, _ = sc.anims["scratch"]
        meta = None
        mp = os.path.join(os.path.dirname(path), "mouse.meta.json")
        if os.path.exists(mp):
            meta = json.load(open(mp, encoding="utf-8"))
        ivs = (meta or {}).get("scratch_contact_intervals", {})
        print("scratch: distancia uña-pared (mm), C = en contacto según meta")
        emax = 0.0
        offmin = {"L": 9, "R": 9}
        for t in np.linspace(0, dur, 25):
            row = []
            for s in ("L", "R"):
                d = wall_dist(sc.bone_pos("fclaw_" + s, "scratch", t)) * 1000
                inside = any(a <= t + 1e-6 and t <= b + 1e-6 for a, b in ivs.get(s, []))
                if inside:
                    emax = max(emax, abs(d))
                else:
                    offmin[s] = min(offmin[s], d)
                row.append("%s %+6.2f%s" % (s, d, "C" if inside else " "))
            print("  t=%.3f  %s" % (t, "   ".join(row)))
        print("  error máx en contacto: %.2f mm (límite 2)" % emax)
        ok &= emax <= 2.0
    # --- penetraciones (mallas sin bigotes)
    def body_meshes():
        out = []
        for ni, prims in meshes:
            if "whisker" in js["nodes"][ni].get("name", ""):
                continue
            out.append((ni, prims))
        return out
    bm = body_meshes()
    wm = [(ni, prims) for ni, prims in meshes if "whisker" in js["nodes"][ni].get("name", "")]
    print("penetraciones (mm; negativo = atraviesa) [hueso dominante del peor vértice, t]:")
    allJ = np.concatenate([Jt for ni, prims in bm for P_, Jt, Wt in prims])
    allW = np.concatenate([Wt for ni, prims in bm for P_, Jt, Wt in prims])
    dom = [sc.names[sc.joints[int(allJ[i, np.argmax(allW[i])])]] for i in range(len(allJ))]
    for nm in sc.anims:
        dur, _ = sc.anims[nm]
        ymin, wmin, wwh = (1e9, "", 0), (1e9, "", 0), 1e9
        for t in np.linspace(0, dur, max(3, nfr)):
            pts = np.concatenate(skinned_positions(sc, bm, nm, t))
            k = int(np.argmin(pts[:, 1]))
            if pts[k, 1] < ymin[0]:
                ymin = (pts[k, 1], dom[k], t)
            if nm in ("rear", "scratch", "slip"):
                wd = wall_dist(pts)
                k = int(np.argmin(wd))
                if wd[k] < wmin[0]:
                    wmin = (wd[k], dom[k], t)
                wp = np.concatenate(skinned_positions(sc, wm, nm, t))
                wwh = min(wwh, wall_dist(wp).min())
        extra = ("  pared %.2f [%s %.2f] (bigotes %.2f)" % (wmin[0] * 1000, wmin[1], wmin[2], wwh * 1000)) if nm in ("rear", "scratch", "slip") else ""
        print("  %-8s suelo min y %.2f [%s %.2f]%s" % (nm, ymin[0] * 1000, ymin[1], ymin[2], extra))
    print("\nRESULTADO: %s" % ("OK" if ok else "REVISAR"))


main()
