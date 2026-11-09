# Comprueba crawler.glb y crawler_arm.glb leyendo el binario (sin el importador de Blender) y
# evaluando la piel como three.js: huesos, clips, duraciones, bucles, raíz quieta, triángulos,
# tamaño de las texturas, puntos clave del meta y penetraciones en el suelo por zonas del cuerpo.
# En el brazo: contacto de los dedos con el cilindro de agarre (la muñeca del jugador).
# Uso:
#   blender --background --factory-startup --python tools/blender/crawler/validate_glb.py -- [--frames 16]
#   (o con cualquier python con numpy: python validate_glb.py)
import json
import math
import os
import struct
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cw_glb as GL  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
ASSETS = os.path.join(ROOT, "public", "assets", "blender")
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
CRAWLER_BONES = (["root", "hips", "spine1", "spine2", "spine3", "neck", "head", "jaw", "hair_F", "hair_B", "veil"]
                 + [b + s for s in ("_L", "_R") for b in ("clavicle", "upperarm", "forearm", "hand")]
                 + ["%s_%d_%s" % (f, i, s) for s in "LR" for f in FINGERS for i in (1, 2)]
                 + [b + s for s in ("_L", "_R") for b in ("thigh", "shin", "foot")])
CRAWLER_CLIPS = {"crawl": True, "crawl_fast": True, "emerge": False, "dodge_L": False, "dodge_R": False,
                 "lunge": False, "hit_back": False, "death": False, "idle_prone": True}
ARM_BONES = ["arm_root", "forearm", "hand"] + ["%s_%d" % (f, i) for f in FINGERS for i in (1, 2)]
ARM_CLIPS = {"emerge": False, "grab": False, "squeeze": True, "release": False}


def img_size(b):
    if b[:8] == b'\x89PNG\r\n\x1a\n':
        return struct.unpack('>II', b[16:24])
    i = 2
    while i < len(b) - 9:
        if b[i] != 0xFF:
            i += 1
            continue
        mk = b[i + 1]
        if mk in (0xC0, 0xC1, 0xC2):
            h, w = struct.unpack('>HH', b[i + 5:i + 9])
            return w, h
        i += 2 + struct.unpack('>H', b[i + 2:i + 4])[0]
    return None


def zone_of(name):
    if name.startswith(("hand", "thumb", "index", "middle", "ring", "pinky")):
        return "manos"
    if name.startswith("forearm") or name.startswith("upperarm"):
        return "brazos"
    if name.startswith(("shin", "thigh")):
        return "piernas"
    if name.startswith("foot"):
        return "pies"
    if name in ("head", "jaw", "neck"):
        return "cabeza"
    return "tronco"


def common(path, bones, clips, tri_max, nfr):
    g = GL.GLB(path)
    js = g.js
    sc = GL.Scene(g)
    ok = True
    print("\n=== %s (%.0f KB) ===" % (os.path.basename(path), g.size / 1024))
    missing = [b for b in bones if b not in sc.jnames]
    extra = [b for b in sc.jnames if b not in bones]
    print("huesos (%d): faltan %s  sobran %s" % (len(sc.jnames), missing or "-", extra or "-"))
    ok &= not missing and not extra
    tri = 0
    for m in js["meshes"]:
        for p in m["primitives"]:
            t = js["accessors"][p["indices"]]["count"] // 3
            tri += t
            mat = js["materials"][p["material"]]
            print("  malla %-15s material %-15s tris %5d  alpha=%s doble=%s" % (m["name"], mat["name"], t,
                                                                               mat.get("alphaMode", "OPAQUE"), mat.get("doubleSided", False)))
    print("triángulos: %d (máx %d) %s" % (tri, tri_max, "OK" if tri <= tri_max else "REVISAR"))
    ok &= tri <= tri_max
    for im in js.get("images", []):
        b = g.image_bytes(im)
        wh = img_size(b)
        big = wh is None or max(wh) > 1024
        print("  imagen %-24s %s %s %4.0f KB %s" % (im.get("name"), im.get("mimeType"), wh, len(b) / 1024, "REVISAR" if big else ""))
        ok &= not big
    print("clips:")
    for nm, loop in clips.items():
        if nm not in sc.anims:
            print("  FALTA %s" % nm)
            ok = False
            continue
        dur, ch = sc.anims[nm]
        worst = 0.0
        if loop:
            for node, pth, tt, vv, interp in ch:
                if pth == "rotation":
                    worst = max(worst, (1 - abs(float(np.dot(vv[0], vv[-1])))) * 1e3)
                else:
                    worst = max(worst, float(np.abs(vv[0] - vv[-1]).max()) * 1e3)
        print("  %-11s %.3f s canales %3d %s" % (nm, dur, len(ch), ("bucle %.4f %s" % (worst, "OK" if worst < 0.05 else "REVISAR")) if loop else ""))
        ok &= (not loop) or worst < 0.05
    extra_c = [k for k in sc.anims if k not in clips]
    if extra_c:
        print("  clips sobrantes: %s" % extra_c)
    root = bones[0]
    rmax = 0.0
    for nm in sc.anims:
        dur, _ = sc.anims[nm]
        for t in np.linspace(0, dur, 5):
            rmax = max(rmax, float(np.linalg.norm(sc.joint_world(root, nm, t)[:3, 3])))
    print("raíz '%s': desplazamiento máximo %.6f m %s" % (root, rmax, "OK" if rmax < 1e-5 else "REVISAR"))
    ok &= rmax < 1e-5
    return g, sc, ok


def crawler(nfr):
    path = os.path.join(ASSETS, "crawler.glb")
    g, sc, ok = common(path, CRAWLER_BONES, CRAWLER_CLIPS, 18000, nfr)
    meta = json.load(open(os.path.join(ASSETS, "crawler.meta.json"), encoding="utf-8"))
    # puntos clave
    W0 = sc.world()
    err = 0.0
    for k, v in meta["keypoints"].items():
        p = (sc.joint_world(v["bone"], Wm=W0) @ np.r_[v["offset"], 1.0])[:3]
        err = max(err, float(np.linalg.norm(p - np.array(v["rest"]))))
    print("puntos clave: error máximo %.6f m %s" % (err, "OK" if err < 1e-4 else "REVISAR"))
    ok &= err < 1e-4
    meshes = sc.meshes()
    skin = [p for ni, ps in meshes for p in ps if p["mat"] in ("crawler_skin", "crawler_eye")]
    dress = [p for ni, ps in meshes for p in ps if p["mat"] == "crawler_dress"]
    # hueso dominante por vértice de la piel
    dom = []
    for p in skin:
        jj = p["J"][np.arange(len(p["J"])), np.argmax(p["W"], 1)].astype(int)
        dom += [zone_of(sc.jnames[j]) for j in jj]
    dom = np.array(dom)
    print("suelo (y mín. en mm por zona de la piel; negativo = atraviesa)  [vestido aparte]:")
    zones = ["manos", "brazos", "piernas", "pies", "cabeza", "tronco"]
    for nm in CRAWLER_CLIPS:
        if nm not in sc.anims:
            continue
        dur, _ = sc.anims[nm]
        best = {z: (1e9, 0.0) for z in zones}
        dmin = (1e9, 0.0)
        for t in np.linspace(0, dur, max(3, nfr)):
            Wm = sc.world(nm, t)
            pts = np.concatenate(GL.skinned(sc, skin, Wm=Wm))
            for z in zones:
                m = dom == z
                if m.any():
                    y = float(pts[m, 1].min())
                    if y < best[z][0]:
                        best[z] = (y, t)
            dp = np.concatenate(GL.skinned(sc, dress, Wm=Wm))
            yd = float(dp[:, 1].min())
            if yd < dmin[0]:
                dmin = (yd, t)
        print("  %-11s " % nm + "  ".join("%s %+6.1f" % (z, best[z][0] * 1000) for z in zones if best[z][0] < 1e8)
              + "   | vestido %+6.1f@%.2f" % (dmin[0] * 1000, dmin[1]))
    # alcance del salto
    if "lunge" in sc.anims:
        dur, _ = sc.anims["lunge"]
        Wm = sc.world("lunge", dur)
        tips = [(Wm[sc.names.index(meta["keypoints"]["fingertip_" + s]["bone"])] @ np.r_[meta["keypoints"]["fingertip_" + s]["offset"], 1])[1] for s in "LR"]
        print("salto: altura de las yemas al final %.3f / %.3f m (objetivo ~1.3)" % tuple(tips))
    print("RESULTADO crawler: %s" % ("OK" if ok else "REVISAR"))
    return ok


def arm(nfr):
    path = os.path.join(ASSETS, "crawler_arm.glb")
    if not os.path.exists(path):
        print("\n(no hay crawler_arm.glb)")
        return True
    g, sc, ok = common(path, ARM_BONES, ARM_CLIPS, 4000, nfr)
    meta = json.load(open(os.path.join(ASSETS, "crawler.meta.json"), encoding="utf-8")).get("arm", {})
    gc = np.array(meta.get("grab_center", [0, 0, 0.42]))
    ax = np.array(meta.get("grab_axis", [1, 0, 0]))
    r = meta.get("grab_radius", 0.03)
    meshes = sc.meshes()
    prims = [p for ni, ps in meshes for p in ps]
    print("cilindro de agarre: centro %s eje %s radio %.3f" % (gc.round(3), ax, r))
    for nm in ("grab", "squeeze", "release"):
        if nm not in sc.anims:
            continue
        dur, _ = sc.anims[nm]
        for t in ([dur] if nm == "grab" else np.linspace(0, dur, 4)):
            pts = np.concatenate(GL.skinned(sc, prims, nm, t))
            rel = pts - gc
            along = rel @ ax
            radial = np.linalg.norm(rel - np.outer(along, ax), axis=1)
            near = np.abs(along) < 0.05
            pen = (r - radial[near]).max() if near.any() else -1
            cont = (np.abs(radial[near] - r) < 0.004).sum() if near.any() else 0
            print("  %-8s t=%.2f  penetración máx %.1f mm, vértices en contacto (<4 mm) %d" % (nm, t, pen * 1000, cont))
    print("RESULTADO brazo: %s" % ("OK" if ok else "REVISAR"))
    return ok


def reimport():
    """Dentro de Blender: reimporta cada GLB con el importador glTF y lista huesos, clips y triángulos."""
    try:
        import bpy
    except ImportError:
        return True
    ok = True
    for name in ("crawler.glb", "crawler_arm.glb"):
        path = os.path.join(ASSETS, name)
        if not os.path.exists(path):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        acts0 = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=path)
        arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
        meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.find_armature() is not None]
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
        acts = sorted(a.name for a in bpy.data.actions if a not in acts0)
        bones = [b.name for b in arms[0].data.bones] if arms else []
        print("\n--- reimportado en Blender: %s" % name)
        print("  huesos (%d): %s" % (len(bones), ", ".join(bones)))
        print("  clips (%d): %s" % (len(acts), ", ".join(acts)))
        print("  mallas: %s  triángulos %d" % (", ".join("%s[%s]" % (o.name, ",".join(m.name for m in o.data.materials)) for o in meshes), tris))
        ok &= bool(arms) and len(acts) > 0
    return ok


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    nfr = 16
    if "--frames" in argv:
        nfr = int(argv[argv.index("--frames") + 1])
    a = crawler(nfr)
    b = arm(nfr)
    c = reimport()
    print("\nRESULTADO: %s" % ("OK" if a and b and c else "REVISAR"))


main()
