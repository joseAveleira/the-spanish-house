# meta.json de Amparo: contrato de ejes, huesos, clips, desplazamiento de raíz, puntos clave
# (con su hueso y su desplazamiento local leídos del propio GLB), caja, triángulos y notas.
import numpy as np

import cw_glb as GL
import cw_skel as K
import cw_body as B
import cw_anim as AN
import cw_hair as HR


def r5(v):
    return [round(float(x), 5) for x in np.ravel(v)]


def keypoint_defs(body):
    sk = body.sk
    d = {
        "head_center": ("head", HR.HEAD_C),
        "eye_L": ("head", B.EYE_C),
        "eye_R": ("head", B.EYE_C * np.array([-1, 1, 1])),
        "mouth": ("head", B.MOUTH_C),
        "chin": ("jaw", np.array([0.0, 1.030, 0.058])),
        "hips": ("hips", sk.head0["hips"]),
        "chest": ("spine3", np.array([0.0, 0.905, 0.060])),
        "neck": ("neck", sk.head0["neck"] + np.array([0.0, 0.03, 0.0])),
    }
    for sfx, s in K.SIDES:
        W = sk.head0["hand_" + sfx]
        u, n = K.mir(K.HAND_U, s), K.mir(K.HAND_N, s)
        d["palm_" + sfx] = ("hand_" + sfx, W + 0.040 * u + 0.012 * n)
        d["fingertip_" + sfx] = ("middle_2_" + sfx, sk.tail0["middle_2_" + sfx])
        d["elbow_" + sfx] = ("forearm_" + sfx, sk.head0["forearm_" + sfx])
        d["knee_" + sfx] = ("shin_" + sfx, sk.head0["shin_" + sfx])
        d["foot_" + sfx] = ("foot_" + sfx, sk.tail0["foot_" + sfx])
    return d


def crawler_meta(glb_path, body, ctx, clips, rm_curves, tris, mb_s, mb_d, mb_c):
    g = GL.GLB(glb_path)
    sc = GL.Scene(g)
    jidx = {n: i for i, n in enumerate(sc.jnames)}
    kps = {}
    max_err = 0.0
    W0 = sc.world()
    for name, (bone, p_st) in keypoint_defs(body).items():
        rest = body.to_world(bone, p_st)
        ibm = sc.ibm[jidx[bone]]
        off = (ibm @ np.r_[rest, 1.0])[:3]
        back = (sc.joint_world(bone, Wm=W0) @ np.r_[off, 1.0])[:3]
        max_err = max(max_err, float(np.linalg.norm(back - rest)))
        kps[name] = {"bone": bone, "offset": r5(off), "rest": r5(rest)}
    # caja de reposo y por clip (piel evaluada como three.js)
    meshes = sc.meshes()
    prims = [p for ni, ps in meshes for p in ps]
    lo = np.full(3, np.inf)
    hi = -lo
    for p in prims:
        lo = np.minimum(lo, p["P"].min(0))
        hi = np.maximum(hi, p["P"].max(0))
    clip_boxes = {}
    clip_kp = {}
    for c in clips:
        nm = c["name"]
        dur = c["duration"]
        clo, chi = np.full(3, np.inf), np.full(3, -np.inf)
        for t in np.linspace(0, dur, 7):
            Wm = sc.world(nm, t)
            pts = np.concatenate(GL.skinned(sc, prims, Wm=Wm))
            clo = np.minimum(clo, pts.min(0))
            chi = np.maximum(chi, pts.max(0))
        clip_boxes[nm] = {"min": r5(clo), "max": r5(chi)}
        Wm = sc.world(nm, dur)
        clip_kp[nm] = {k: r5((sc.joint_world(v["bone"], Wm=Wm) @ np.r_[v["offset"], 1.0])[:3])
                       for k, v in kps.items() if k in ("head_center", "mouth", "fingertip_L", "fingertip_R", "palm_L", "palm_R", "hips")}
    cr, crf = AN.CRAWL, AN.CRAWL_FAST
    root = {
        "crawl": {"per": "cycle", "x": 0.0, "z": cr["stride"], "speed_mps": round(cr["stride"] / cr["T"], 4)},
        "crawl_fast": {"per": "cycle", "x": 0.0, "z": crf["stride"], "speed_mps": round(crf["stride"] / crf["T"], 4)},
        "emerge": {"per": "clip", "x": 0.0, "z": AN.EMERGE_D},
        "dodge_L": {"per": "clip", "x": AN.DODGE_X, "z": 0.0},
        "dodge_R": {"per": "clip", "x": -AN.DODGE_X, "z": 0.0},
        "lunge": {"per": "clip", "x": 0.0, "z": AN.LUNGE_D},
        "hit_back": {"per": "clip", "x": 0.0, "z": -AN.HIT_D},
        "death": {"per": "clip", "x": 0.0, "z": 0.0},
        "idle_prone": {"per": "cycle", "x": 0.0, "z": 0.0},
    }
    for k in root:
        if k in rm_curves and root[k]["per"] == "clip":
            root[k]["curve_t_x_z"] = rm_curves[k]
    events = {
        "crawl": {"hand_contact_intervals_s": AN.crawl_contacts(cr), "head_twitch_s": [0.35, 1.05]},
        "crawl_fast": {"hand_contact_intervals_s": AN.crawl_contacts(crf), "head_twitch_s": [0.10, 0.37, 0.62]},
        "emerge": {"hand_plant_s": AN.emerge_plants(), "matches_crawl_t0_at_end": True},
        "dodge_L": {"snap_s": [0.0, 0.12], "ends_twisted": True, "blend_into": "crawl"},
        "dodge_R": {"snap_s": [0.0, 0.12], "ends_twisted": True, "blend_into": "crawl"},
        "lunge": {"crouch_s": [0.0, 0.15], "launch_s": 0.15, "apex_s": AN.LUNGE_T, "mouth_open_from_s": 0.22},
        "hit_back": {"impact_s": 0.0, "lands_s": 0.42},
        "death": {"collapse_s": [0.0, 0.42], "twitch_s": [0.52, 0.86], "still_from_s": 1.0},
        "idle_prone": {"finger_tap_R_s": AN.IDLE_TAPS_R},
    }
    meta = {
        "asset": "crawler.glb",
        "character": "Amparo, la niña tapiada (8 años, 1,22 m de pie), vestido de primera comunión de los años 50",
        "units": "meters",
        "axes": "glTF: +Y up, she faces +Z (head end when prone), +X = her left",
        "origin": "floor (y=0) under the hips; the root bone is never animated",
        "bind_pose": "prone crawl pose: lying on the belly, chest a little raised on the forearms, head up looking ahead, "
                     "hands resting on curled fingertips, legs straight with the insteps on the floor",
        "bones": K.ALL_BONES,
        "bone_parents": {n: body.sk.parent[n] for n in K.ALL_BONES},
        "bone_axes": "joints keep Blender's convention: local +Y from the bone head towards its tail; local +X ~ glTF +X "
                     "(her left) where possible (clavicles: +X ~ up); local Z = X x Y. Spine/neck/head: local +Z = belly/face.",
        "dynamic_bones": {"hair_F": "front hair curtain", "hair_B": "side/back hair", "veil": "tulle veil",
                          "note": "baked in every clip with spring dynamics that include the root motion"},
        "clips": clips,
        "fps_sampled": AN.FPS,
        "in_place": True,
        "root_motion": root,
        "root_motion_note": "Clips are in place. Move the model by root_motion: loops at speed_mps (or z per cycle); "
                            "one-shots by curve_t_x_z (time, cumulative local +X, cumulative local +Z), total in x/z.",
        "keypoints": kps,
        "keypoints_note": "rest = glTF position in the bind pose; offset = position in the bone's local frame "
                          "(three.js: bone.localToWorld(new Vector3(...offset)))",
        "keypoints_at_clip_end": clip_kp,
        "bbox_rest": {"min": r5(lo), "max": r5(hi), "size": r5(hi - lo)},
        "bbox_per_clip_local": clip_boxes,
        "sizes": {
            "stature_standing": K.STATURE,
            "prone_length_fingertips_to_toes": round(float(hi[2] - lo[2]), 4),
            "head_top_height_rest": round(float(body.Tw["head"][1]), 4),
        },
        "triangles": dict(tris, total=int(sum(tris.values()))),
        "materials": {
            "crawler_skin": "skin + white cotton glove (left hand) + hair cap + mouth: albedo, normal, ORM (R=AO, G=rough)",
            "crawler_eye": "dull wet eyes: dark, roughness 0.06 (candle glint)",
            "crawler_dress": "communion dress, sash, crown of orange blossom: albedo, normal, ORM; double sided",
            "crawler_cutout": "hair cards, tulle veil, lace collar/cuff, frayed hem and torn sleeve threads: RGBA "
                              "(alphaMode MASK, cutoff 0.5) + normal; double sided. Veil alpha is 0.78 where the tulle is, "
                              "0 in tears, so it also works with alphaMode BLEND (alphaToCoverage recommended for hair)",
        },
        "emerge_wall": {
            "wall_face_z_at_t0": AN.EMERGE_WALL0,
            "hole_assumed": {"width": 0.62, "height": 0.48, "bottom_y": 0.0, "wall_thickness": 0.12},
            "note": "Place the root so that the wall face is at local z=+0.62 at t=0 (she is inside, hands at the hole). "
                    "Move the root along +Z with curve_t_x_z (1.40 m in total): at the end the wall face is 0.78 m "
                    "behind the root, the whole body is out and the pose equals crawl at t=0.",
        },
        "lunge_note": "Ends at the apex: torso ~70 deg up, hips ~0.5 m high and ~0.1 m ahead of the root, hands reaching "
                      "~1.3 m high; mouth wide open. Hold the last frame or cut to the scare.",
        "skirt_weights_note": "dress skinned to hips/spine/thighs; the lower skirt has up to 30% shin so calves do not poke out",
        "keypoint_offset_check_m": round(max_err, 6),
        "events": events,
        "contract_version": 1,
    }
    return meta
