# Lector mínimo de GLB que evalúa el esqueleto y la piel como three.js (sin el importador de
# Blender). Adaptado de tools/blender/mouse/validate_glb.py. Solo numpy.
import json
import math
import struct

import numpy as np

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
            out = np.stack([np.frombuffer(self.bin, dt, count=n, offset=start + k * stride) for k in range(cnt)])
        else:
            out = np.frombuffer(self.bin, dt, count=cnt * n, offset=start).reshape(cnt, n)
        out = out.astype(np.float64)
        if a.get("normalized"):
            out = out / float(np.iinfo(dt).max)
        return out

    def image_bytes(self, im):
        bv = self.js["bufferViews"][im["bufferView"]]
        o = bv.get("byteOffset", 0)
        return self.bin[o:o + bv["byteLength"]]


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
        self.jnames = [self.names[j] for j in self.joints]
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

    def joint_world(self, name, anim=None, t=0.0, Wm=None):
        Wm = Wm or self.world(anim, t)
        return Wm[self.names.index(name)]

    def meshes(self):
        out = []
        for ni, n in enumerate(self.nodes):
            if "mesh" not in n:
                continue
            m = self.g.js["meshes"][n["mesh"]]
            prims = []
            for p in m["primitives"]:
                mat = self.g.js["materials"][p["material"]]["name"] if "material" in p else "-"
                prims.append(dict(P=self.g.acc(p["attributes"]["POSITION"]), J=self.g.acc(p["attributes"]["JOINTS_0"]),
                                  W=self.g.acc(p["attributes"]["WEIGHTS_0"]),
                                  I=self.g.acc(p["indices"])[:, 0].astype(int) if "indices" in p else None,
                                  mat=mat, node=ni, name=n.get("name", "")))
            out.append((ni, prims))
        return out


def skinned(sc, prims, anim=None, t=0.0, Wm=None):
    Wm = Wm or sc.world(anim, t)
    J = np.stack([Wm[j] for j in sc.joints]) @ sc.ibm
    out = []
    for pr in prims:
        Ms = np.einsum("nk,nkij->nij", pr["W"], J[pr["J"].astype(int)])
        Ph = np.concatenate([pr["P"], np.ones((len(pr["P"]), 1))], 1)
        out.append(np.einsum("nij,nj->ni", Ms, Ph)[:, :3])
    return out
