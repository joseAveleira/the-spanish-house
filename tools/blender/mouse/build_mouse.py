# Genera el ratón (Mus musculus) animado y lo exporta a GLB + máscara de pelo + meta.json.
# Uso (desde la raíz del proyecto, Blender 5.2):
#   blender --background --factory-startup --python tools/blender/mouse/build_mouse.py -- \
#       [--out public/assets/blender/mouse.glb] [--blend tools/blender/mouse/mouse.blend] [--no-ao] [--no-anim]
# Ejes glTF: el ratón mira a +Z, Y arriba, origen en el suelo entre las cuatro patas.
import argparse
import json
import math
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector, Matrix  # noqa: E402
import ms_params as P  # noqa: E402
import ms_util as U  # noqa: E402
import ms_body as B  # noqa: E402
import ms_rig as RG  # noqa: E402
import ms_tex as TX  # noqa: E402
import ms_anim as AN  # noqa: E402

ROOT = os.path.normpath(os.path.join(HERE, "..", "..", ".."))
OUTDIR = os.path.join(ROOT, "public", "assets", "blender")


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.join(OUTDIR, "mouse.glb"))
    ap.add_argument("--fur", default=os.path.join(OUTDIR, "mouse_fur.png"))
    ap.add_argument("--meta", default=os.path.join(OUTDIR, "mouse.meta.json"))
    ap.add_argument("--blend", default=os.path.join(HERE, "mouse.blend"))
    ap.add_argument("--tex", default=os.path.join(HERE, "textures"))
    ap.add_argument("--no-ao", action="store_true")
    ap.add_argument("--no-anim", action="store_true")
    ap.add_argument("--texsize", type=int, default=1024)
    return ap.parse_args(argv)


def log(msg, t0=[time.time()]):
    print("[mouse] %6.1fs  %s" % (time.time() - t0[0], msg), flush=True)


def clean_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = P.FPS
    sc.render.fps_base = 1.0
    sc.frame_start = 0
    sc.unit_settings.system = 'METRIC'
    return sc


def gl(v):
    return [round(float(v[0]), 5), round(float(v[2]), 5), round(float(-v[1]), 5)]


def main():
    a = parse_args()
    sc = clean_scene()
    os.makedirs(a.tex, exist_ok=True)

    # ------------------------------------------------------------ geometría
    tr = B.Trunk()
    B.setup_eye_bumps(tr)
    mb = U.MB()
    tinfo = B.build_trunk(mb, tr)
    ears = {"L": B.build_ear(mb, tr, 1), "R": B.build_ear(mb, tr, -1)}
    fl = {"L": B.build_front_leg(mb, 1), "R": B.build_front_leg(mb, -1)}
    hl = {"L": B.build_hind_leg(mb, 1), "R": B.build_hind_leg(mb, -1)}
    me_ = U.MB()
    eyes = B.build_eyes(me_, tr)
    mw = U.MB()
    whisk = B.build_whiskers(mw, tr)
    mt = U.MB()
    teeth = B.build_teeth_mouth(mt, tr, tinfo)
    log("geometría: cuerpo %d, ojos %d, bigotes %d, dientes+boca %d tris" % (mb.tris(), me_.tris(), mw.tris(), mt.tris()))

    Vb = mb.verts()
    slit = [Vb[tinfo["ring_idx"][i][j]] for (i, j) in tinfo["dup"]]
    info = dict(trunk=tinfo, eyes=eyes, whiskers=whisk, slit_pts=slit,
                fleg_L=fl["L"], fleg_R=fl["R"], hleg_L=hl["L"], hleg_R=hl["R"])

    # objetos provisionales para el AO (ojos)
    tmp_mat = bpy.data.materials.new("tmp")
    eye_ob = U.make_object("mouse_eyes", me_, [tmp_mat])

    # ------------------------------------------------------------ texturas
    if a.no_ao:
        ao = np.ones(len(Vb))
    else:
        ao = TX.vertex_ao(mb, [eye_ob])
        log("AO por vértice: media %.2f" % ao.mean())
    tex = TX.paint_body(mb, info, ao, a.texsize)
    log("texturas pintadas %s" % tex["stats"])
    img_alb = TX.save_image(tex["albedo"], os.path.join(a.tex, "mouse_albedo.jpg"), 93)
    img_nrm = TX.save_image(tex["normal"], os.path.join(a.tex, "mouse_normal.jpg"), 95, colorspace='Non-Color')
    img_orm = TX.save_image(tex["orm"], os.path.join(a.tex, "mouse_orm.jpg"), 94, colorspace='Non-Color')
    img_wsk = TX.save_image(TX.whisker_gradient(), os.path.join(a.tex, "mouse_whisker.png"))
    os.makedirs(os.path.dirname(a.fur), exist_ok=True)
    furimg = TX.save_image(tex["fur"], a.fur, colorspace='Non-Color')
    bpy.data.images.remove(furimg)
    log("máscara de pelo -> %s" % a.fur)

    # ------------------------------------------------------------ materiales y objetos
    m_body = TX.material("mouse_body", rough=0.7, base_img=img_alb, orm_img=img_orm, normal_img=img_nrm, normal_strength=1.0)
    m_eye = TX.material("mouse_eye", color=(0.012, 0.010, 0.010), rough=0.05)
    m_wsk = TX.material("mouse_whisker", rough=0.45, base_img=img_wsk)
    m_teeth = TX.material("mouse_teeth", color=(0.80, 0.52, 0.18), rough=0.30)
    m_mouth = TX.material("mouse_mouth", color=(0.13, 0.035, 0.035), rough=0.55)
    eye_ob.data.materials.clear()
    eye_ob.data.materials.append(m_eye)
    bpy.data.materials.remove(tmp_mat)
    body_ob = U.make_object("mouse_body", mb, [m_body])
    wsk_ob = U.make_object("mouse_whiskers", mw, [m_wsk])
    teeth_ob = U.make_object("mouse_teeth", mt, [m_teeth, m_mouth])

    # ------------------------------------------------------------ esqueleto y pesos
    lm = {"ear_L": ears["L"], "ear_R": ears["R"], "fclaw_L": fl["L"]["fclaw"], "fclaw_R": fl["R"]["fclaw"],
          "hclaw_L": hl["L"]["hclaw"], "hclaw_R": hl["R"]["hclaw"], "tail_path": tinfo["tail_path"],
          "tail_len": tinfo["tail_len"]}
    arm = RG.build_armature(lm)
    Wb = RG.body_weights(mb, info)
    RG.apply_weights(body_ob, Wb, arm)
    nonflap = (mb.attr("part", -1) == B.TRUNK) & (mb.attr("jaw", 0) < 0.5)
    # ojos: cabeza
    RG.apply_weights(eye_ob, {"head": np.ones(len(eye_ob.data.vertices))}, arm)
    # bigotes: rígidos con la piel de su base
    wv = mw.verts()
    wsk_w = {k: np.zeros(len(wv)) for k in Wb}
    side_attr = mw.attr("side", 0)
    starts = []
    cnt = 0
    per = len(wv) // len(whisk)
    for k, wsk in enumerate(whisk):
        ww = RG.nearest_weights([wsk["base"]], Vb, Wb, nonflap)
        for b_ in ww:
            wsk_w[b_][k * per:(k + 1) * per] = ww[b_][0]
    RG.apply_weights(wsk_ob, {k: v for k, v in wsk_w.items() if v.max() > 0}, arm)
    # dientes y boca
    tv = mt.verts()
    jw = mt.attr("jaw", 0.0)
    up_w = RG.nearest_weights(tv, Vb, Wb, nonflap)
    tw = {}
    for b_ in up_w:
        tw[b_] = up_w[b_] * (1 - jw)
    tw["jaw"] = tw.get("jaw", np.zeros(len(tv))) + jw
    tw = {k: v for k, v in tw.items() if v.max() > 0}
    RG.apply_weights(teeth_ob, tw, arm)
    log("esqueleto: %d huesos; grupos cuerpo=%d" % (len(arm.data.bones), len(body_ob.vertex_groups)))

    # ------------------------------------------------------------ animaciones
    meta_clips = []
    contact = {}
    rig = AN.Rig(arm, lm)
    R = AN.Reared(rig)
    # máscaras por hueso dominante (cuerpo + ojos + dientes) para medir la pose de pared
    names = list(Wb)
    Mw = np.stack([Wb[k] for k in names], 1)
    dom = np.array(names)[np.argmax(Mw, 1)]
    headset = {"head", "jaw", "nose", "ear_L", "ear_R"}
    armset = {"arm_L", "forearm_L", "hand_L", "arm_R", "forearm_R", "hand_R"}
    head_mask = np.concatenate([np.isin(dom, list(headset)), np.ones(len(eye_ob.data.vertices), bool),
                                np.ones(len(teeth_ob.data.vertices), bool)])
    other_mask = np.concatenate([~np.isin(dom, list(headset | armset)), np.zeros(len(eye_ob.data.vertices), bool),
                                 np.zeros(len(teeth_ob.data.vertices), bool)])

    def measure(basis):
        for pb in arm.pose.bones:
            pb.matrix_basis = basis[pb.name]
        bpy.context.view_layer.update()
        dg = bpy.context.evaluated_depsgraph_get()
        out = []
        for ob in (body_ob, eye_ob, teeth_ob):
            ev = ob.evaluated_get(dg)
            mesh = ev.to_mesh()
            co = np.empty(len(mesh.vertices) * 3)
            mesh.vertices.foreach_get("co", co)
            out.append(co.reshape(-1, 3))
            ev.to_mesh_clear()
        return np.concatenate(out)
    if not a.no_anim:
        ground_mask = np.concatenate([np.isin(dom, ["hips", "spine1", "spine2", "chest", "neck"]),
                                      np.zeros(len(eye_ob.data.vertices) + len(teeth_ob.data.vertices), bool)])
        R.solve(measure, head_mask, other_mask, ground_mask)
        for pb in arm.pose.bones:
            pb.matrix_basis = Matrix.Identity(4)
    if not a.no_anim:
        for name, dur, loop in P.CLIPS:
            rig.last_ik_err = 0.0
            frames = AN.sample_clip(rig, name, dur, R)
            AN.write_action(arm, rig, name, frames, loop)
            if name == "dead":
                # apoyar en el suelo: desplazar las caderas hasta que el punto más bajo toque y = 0
                for it in range(3):
                    arm.animation_data.action = bpy.data.actions[name]
                    sc.frame_set(0)
                    dg = bpy.context.evaluated_depsgraph_get()
                    zmin = 1e9
                    for ob in (body_ob, eye_ob, teeth_ob):
                        ev = ob.evaluated_get(dg)
                        mesh = ev.to_mesh()
                        co = np.empty(len(mesh.vertices) * 3)
                        mesh.vertices.foreach_get("co", co)
                        mw_ = np.array(ob.matrix_world)
                        co = co.reshape(-1, 3) @ mw_[:3, :3].T + mw_[:3, 3]
                        zmin = min(zmin, co[:, 2].min())
                        ev.to_mesh_clear()
                    if abs(zmin) < 2e-5:
                        break
                    R.dead_lift -= zmin
                    bpy.data.actions.remove(bpy.data.actions[name])
                    frames = AN.sample_clip(rig, name, dur, R)
                    AN.write_action(arm, rig, name, frames, loop)
                log("dead: elevación de caderas %.4f m" % R.dead_lift)
            meta_clips.append({"name": name, "duration": round((len(frames) - 1) / P.FPS, 5),
                               "loop": bool(loop), "frames": len(frames)})
            log("clip %-8s %.3fs %3d fotogramas  ik_fuera_de_alcance=%.4f m" % (name, (len(frames) - 1) / P.FPS, len(frames),
                                                                                 rig.last_ik_err))
        arm.animation_data.action = bpy.data.actions["idle"]
        sc.frame_set(0)
        for sfx in ("L", "R"):
            contact[sfx] = [[round(c0 % AN.SCR_T, 3), round(c1 % AN.SCR_T if c1 % AN.SCR_T > 1e-9 else AN.SCR_T, 3)]
                            for c0, c1, _, _ in AN.SCR_STROKES[sfx]]
        # el trazo que cruza el final del bucle se parte en dos
        for sfx in contact:
            out = []
            for c0, c1 in contact[sfx]:
                if c0 > c1:
                    out += [[0.0, c1], [c0, AN.SCR_T]]
                else:
                    out.append([c0, c1])
            contact[sfx] = sorted(out)

    # ------------------------------------------------------------ ayudas (no se exportan)
    hc = bpy.data.collections.new("helpers")
    sc.collection.children.link(hc)
    wall_me = bpy.data.meshes.new("wall_helper")
    s0, s1, xw = 0.0, 0.12, 0.08
    corners = [AN.wall_point(-xw, s0), AN.wall_point(xw, s0), AN.wall_point(xw, s1), AN.wall_point(-xw, s1)]
    wall_me.from_pydata([tuple(c) for c in corners], [], [(0, 1, 2, 3)])
    wall_ob = bpy.data.objects.new("wall_helper", wall_me)
    hc.objects.link(wall_ob)
    wall_ob.display_type = 'WIRE'
    wall_ob.hide_render = True

    # ------------------------------------------------------------ medidas y meta
    def bone_head_gl(n):
        return np.array(gl(arm.data.bones[n].head_local))

    def bone_tail_gl(n):
        return np.array(gl(arm.data.bones[n].tail_local))
    tris = {o.name: U.tri_count(o) for o in (body_ob, eye_ob, wsk_ob, teeth_ob)}
    total = sum(tris.values())
    body_v = U.bl2gl(np.array([v.co for v in body_ob.data.vertices]))
    trunk_v = body_v[mb.attr("part", -1) == B.TRUNK]
    nose = bone_head_gl("nose_tip")
    tail_base = bone_head_gl("tail1")
    tail_len = sum(arm.data.bones["tail%d" % i].length for i in range(1, 9))
    sh = trunk_v[np.abs(trunk_v[:, 2] - P.F_SHOULDER[2]) < 0.0015][:, 1].max()
    meta = {
        "asset": "mouse.glb",
        "units": "meters",
        "axes": "glTF: +Z forward (nose), +Y up, +X = mouse's left",
        "origin": "ground (y=0), centre between the four feet in the idle/rest pose",
        "bones": P.ALL_BONES,
        "bone_parents": {b.name: (b.parent.name if b.parent else None) for b in arm.data.bones},
        "deform_bones": P.DEFORM_BONES,
        "leaf_bones": P.LEAF_BONES,
        "clips": meta_clips,
        "fps_sampled": P.FPS,
        "keypoints_rest": {
            "nose_tip": gl(arm.data.bones["nose_tip"].head_local),
            "mouth_bite": gl(arm.data.bones["mouth"].head_local),
            "eye_L": [round(float(v), 5) for v in eyes["L"]["center"]],
            "eye_R": [round(float(v), 5) for v in eyes["R"]["center"]],
            "fclaw_L": gl(arm.data.bones["fclaw_L"].head_local),
            "fclaw_R": gl(arm.data.bones["fclaw_R"].head_local),
            "hclaw_L": gl(arm.data.bones["hclaw_L"].head_local),
            "hclaw_R": gl(arm.data.bones["hclaw_R"].head_local),
            "tail_base": [round(float(v), 5) for v in tail_base],
            "tail_tip": [round(float(v), 5) for v in tinfo["tip"]],
        },
        "sizes": {
            "body_length_nose_to_tail_base": round(float(np.linalg.norm(nose - tail_base)), 4),
            "tail_length": round(float(tail_len), 4),
            "height_back_max": round(float(trunk_v[:, 1].max()), 4),
            "height_with_ears": round(float(body_v[:, 1].max()), 4),
            "shoulder_height": round(float(sh), 4),
            "body_width": round(float(trunk_v[:, 0].max() - trunk_v[:, 0].min()), 4),
            "ear_height": P.EAR_H,
            "eye_diameter": round(2 * P.EYE_R, 4),
        },
        "triangles": dict(tris, total=total),
        "materials": {"mouse_body": "fur body (albedo + normal + ORM: R=AO, G=roughness)", "mouse_eye": "glossy black",
                      "mouse_whisker": "gradient texture", "mouse_teeth": "incisors", "mouse_mouth": "mouth interior"},
        "fur_mask": {"file": "mouse_fur.png", "R": "fur length 0..1 (1 = ~3 mm)", "G": "density", "B": 1, "A": 1,
                     "uv": "same UV set as mouse_body (TEXCOORD_0); load with flipY=false like GLTFLoader"},
        "wall": {"base_z": P.WALL_Z0, "tilt_from_vertical_deg": 20.0,
                 "plane": "contains (y=0,z=0.040) and (y=0.10, z=0.040+0.10*tan20); signed distance d = sin20*y - cos20*(z-0.040)"},
        "scratch_contact_intervals": contact,
        "ground_speed_mps": {"walk": round(AN.WALK_STRIDE / (AN.WALK_DUTY * 0.45), 4), "run": AN.RUN_SPEED},
        "notes": {},
    }
    meta["bone_axes"] = ("exported joints keep Blender's convention: local +Y points from the bone head to its tail "
                         "(towards the child), local +X ~ glTF +X (mouse's left), local Z = X x Y. Armature node has "
                         "identity transform; the root bone is never animated.")
    if not a.no_anim:
        # pose de pared (fin de rear / scratch t=0) y error de contacto en los fotogramas clave
        basis, M = rig.evaluate(AN.clip_scratch(rig, 0.0, R))
        meta["wall_pose_scratch_t0"] = {n: gl(M[n].translation) for n in
                                        ("fclaw_L", "fclaw_R", "hclaw_L", "hclaw_R", "nose_tip", "mouth", "hips")}
        err, sep = 0.0, 0.0
        for f in range(int(round(AN.SCR_T * P.FPS)) + 1):
            t = f / P.FPS
            basis, M = rig.evaluate(AN.clip_scratch(rig, t, R))
            for sfx in ("L", "R"):
                d = AN.wall_dist(M["fclaw_" + sfx].translation)
                inside = any(c0 - 1e-6 <= t <= c1 + 1e-6 for c0, c1 in contact[sfx])
                if inside:
                    err = max(err, abs(d))
                else:
                    sep = max(sep, d)
        meta["scratch_contact_error_max_m"] = round(err, 6)
        meta["scratch_reach_max_separation_m"] = round(sep, 4)
        meta["notes"]["rear_moves_forward_m"] = round(float(-R.hips_loc.y), 4)
        meta["notes"]["rear_scratch_slip"] = ("rear shuffles the hind feet forward (~5 cm) so the mouse ends reared against the "
                                              "wall (body ~68 deg); slip drops back to the exact idle pose at the origin. "
                                              "Whiskers are stiff and cross the wall plane by a few mm in rear/scratch/slip.")
        meta["notes"]["hang"] = ("authored horizontal (head +Z, body towards -Z, spine straight); the 'mouth' bone stays fixed "
                                 "at its rest position during the whole clip; rotate the mouse about it so the body hangs down.")
        meta["notes"]["dead"] = "static pose lying on the right side (-X down), lowest vertex at y=0."
        meta["notes"]["hang_mouth_point"] = meta["keypoints_rest"]["mouth_bite"]
        meta["notes"]["dead_hips_lift_m"] = round(float(R.dead_lift), 4)
    os.makedirs(os.path.dirname(a.meta), exist_ok=True)
    log("tris %s" % meta["triangles"])
    log("medidas %s" % meta["sizes"])

    # ------------------------------------------------------------ guardar .blend y exportar
    for img in bpy.data.images:
        if img.filepath and not img.packed_file:
            try:
                img.pack()
            except Exception as e:
                print("pack", img.name, e)
    if a.blend:
        bpy.context.preferences.filepaths.save_version = 0      # sin copia .blend1
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(a.blend), compress=True)
        log("guardado %s" % a.blend)
    bpy.ops.object.select_all(action='DESELECT')
    for o in (arm, body_ob, eye_ob, wsk_ob, teeth_ob):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    if arm.animation_data:
        arm.animation_data.action = None
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.ops.export_scene.gltf(
        filepath=a.out, export_format='GLB', use_selection=True, export_yup=True, export_apply=False,
        export_texcoords=True, export_normals=True, export_tangents=False, export_materials='EXPORT',
        export_image_format='AUTO', export_image_quality=92, export_cameras=False, export_lights=False,
        export_extras=False, export_skins=True, export_influence_nb=4, export_all_influences=False,
        export_def_bones=False, export_rest_position_armature=True,
        export_animations=not a.no_anim, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_frame_step=1, export_optimize_animation_size=False, export_anim_single_armature=True,
        export_reset_pose_bones=True, export_bake_animation=False, export_morph=False)
    log("exportado %s (%.0f KB)" % (a.out, os.path.getsize(a.out) / 1024))
    with open(a.meta, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=1)
    log("meta -> %s" % a.meta)


main()
