// Amparo: la niña emparedada, a rastras con su vestido de comunión (el final del despacho).
// Modelo, huesos y animaciones de Blender (public/assets/blender/crawler.glb y crawler.meta.json;
// ver tools/blender/crawler). Los clips van en el sitio: el movimiento por el suelo lo da el meta
// (root_motion: velocidad de los bucles; curva t → x, z de los que se tocan una vez).
//
//   hidden → emerge (sale a rastras por el boquete) → crawl (hacia ti) → windup (se encoge y chilla)
//   → lunge (salta a tu cara) → reach (onReach: la escena decide)
//   dodge(lado): un latigazo de lado (el primer tiro) → recover → crawl, más deprisa
//   hit(dir): hit_back y death; se queda quieta (onDead)
// Sin el modelo, una figura de trapo hecha a mano que hace lo mismo.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _pq = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = THREE.MathUtils.clamp;
const ONCE = ['emerge', 'dodge_L', 'dodge_R', 'lunge', 'hit_back', 'death'];
const KEY = { head: 'head_center', chest: 'chest', hips: 'hips', handL: 'palm_L', handR: 'palm_R', mouth: 'mouth', eyeL: 'eye_L', eyeR: 'eye_R' };
// los clips de reserva (figura de trapo o meta incompleto)
const FALLBACK = {
  crawl: { duration: 1.6, speed: 0.26 }, crawl_fast: { duration: 0.8, speed: 0.45 },
  emerge: { duration: 2.5, x: 0, z: 1.4 }, dodge_L: { duration: 0.25, x: 0.6, z: 0 }, dodge_R: { duration: 0.25, x: -0.6, z: 0 },
  lunge: { duration: 0.5, x: 0, z: 1.0 }, hit_back: { duration: 0.6, x: 0, z: -0.5 }, death: { duration: 1.6, x: 0, z: 0 }, idle_prone: { duration: 3 },
};

export class Crawler {
  constructor({ gltf = null, meta = null, audio = null, bus = null, avoid = null }) {
    this.audio = audio;
    this.bus = bus;
    this.avoid = avoid; // (pos, r) → empuje fuera de los muebles y las paredes (o null)
    this.meta = meta || {};
    this.root = new THREE.Group();
    this.root.name = 'crawler';
    this.root.visible = false;
    this.bones = {};
    this.actions = {};
    this.mixer = null;
    if (gltf?.scene) {
      const s = gltf.scene;
      s.traverse((o) => {
        if (o.isBone) this.bones[o.name] = o;
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = false;
          o.frustumCulled = false;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.envMapIntensity = 0.2;
        }
      });
      this.root.add(s);
      this.mixer = new THREE.AnimationMixer(s);
      for (const clip of gltf.animations || []) this.actions[clip.name] = this.mixer.clipAction(clip);
      for (const n of ONCE) { const a = this.actions[n]; if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } }
    } else this.rag = this.buildRag();
    this.cur = null;
    this.curName = '';
    this.state = 'hidden';
    this.t = 0;
    this.yaw = 0;
    this.os = null; // un clip de una vez con su movimiento: { name, t, from, yaw, scale, onEnd }
    this.look = 0;
    this.dragCool = 0;
    this.crackCool = 0;
    this.frantic = 0;
    this.onReach = null;
    this.onDead = null;
  }

  // ------------------------------------------------------------------ clips y movimiento
  clipLen(name) { return this.actions[name]?.getClip().duration || FALLBACK[name]?.duration || 1; }
  // m/s a los que avanza un bucle a velocidad normal
  loopSpeed(name) { return this.meta?.root_motion?.[name]?.speed_mps ?? FALLBACK[name]?.speed ?? 0.3; }
  // lo que lleva movido un clip de una vez en el instante t (en su espacio: x a su izquierda, z al frente)
  motionAt(name, t, out) {
    const rm = this.meta?.root_motion?.[name];
    const c = rm?.curve_t_x_z;
    if (c && c.length) {
      if (t <= c[0][0]) return out.set(c[0][1], 0, c[0][2]);
      for (let i = 1; i < c.length; i++) {
        if (t <= c[i][0]) { const [t0, x0, z0] = c[i - 1], [t1, x1, z1] = c[i]; const k = (t - t0) / Math.max(1e-6, t1 - t0); return out.set(x0 + (x1 - x0) * k, 0, z0 + (z1 - z0) * k); }
      }
      const e = c[c.length - 1];
      return out.set(e[1], 0, e[2]);
    }
    const f = FALLBACK[name] || { x: 0, z: 0 }, d = this.clipLen(name), k = clamp(t / d, 0, 1);
    const e = 1 - (1 - k) * (1 - k);
    return out.set((rm?.x ?? f.x ?? 0) * e, 0, (rm?.z ?? f.z ?? 0) * e);
  }

  play(name, fade = 0.15, timeScale = 1) {
    this.curName = name;
    if (this.rag) { this.rag.t0 = this.t; return; }
    const a = this.actions[name] || this.actions.crawl;
    if (!a) return;
    a.timeScale = timeScale;
    if (this.cur === a) return;
    a.reset();
    a.enabled = true;
    a.setEffectiveWeight(1);
    a.play();
    if (this.cur && fade > 0) this.cur.crossFadeTo(a, fade, false);
    else if (this.cur) this.cur.stop();
    this.cur = a;
  }

  // un clip de una vez con su movimiento (escala: cuánto más lejos que en el clip)
  once(name, { fade = 0.1, timeScale = 1, scale = 1, onEnd = null } = {}) {
    this.play(name, fade, timeScale);
    this.os = { name, t: 0, from: this.root.position.clone(), yaw: this.yaw, scale, timeScale, onEnd };
  }

  runOnce(dt) {
    const o = this.os;
    o.t += dt * o.timeScale;
    this.motionAt(o.name, o.t, _v).multiplyScalar(o.scale).applyAxisAngle(UP, o.yaw);
    this.root.position.copy(o.from).add(_v);
    if (o.t >= this.clipLen(o.name)) { this.os = null; o.onEnd?.(); }
  }

  // ------------------------------------------------------------------ desde la escena
  // sale por el boquete: face = punto del suelo en la cara del muro (lado del cuarto), dir = hacia el cuarto
  start(face, dir) {
    this.root.visible = true;
    this.state = 'emerge';
    this.t = 0;
    this.reached = false;
    this.yaw = Math.atan2(dir.x, dir.z);
    const back = this.meta?.emerge_wall?.wall_face_z_at_t0 ?? TUNING.crawler.emergeBack;
    this.root.position.copy(face).addScaledVector(dir, -back);
    this.root.rotation.y = this.yaw;
    this.once('emerge', { fade: 0, onEnd: () => { this.state = 'crawl'; this.t = 0; this.wasFast = null; } });
  }

  // un respingo: chilla y da un tirón de cabeza, sin salirse de lo que hacía (mientras sale del boquete)
  flinch() {
    this.flinchT = 0.35;
    this.sfx('bone_crack', 0.6);
  }

  dodge(side = 1) {
    if (!['crawl', 'windup', 'recover'].includes(this.state)) return false; // (saliendo del boquete, no: se metería tras el muro)
    const T = TUNING.crawler;
    this.state = 'dodge';
    this.t = 0;
    const name = side > 0 ? 'dodge_R' : 'dodge_L'; // (dodge_L va a su izquierda, +X)
    this.once(name, { fade: 0.03, scale: T.dodgeDist / 0.6, onEnd: () => { this.state = 'recover'; this.t = 0; this.play('idle_prone', 0.12); } });
    this.sfx('bone_crack', 0.9);
    return true;
  }

  hit() {
    if (this.state === 'dead' || this.state === 'hit') return;
    this.state = 'hit';
    this.t = 0;
    this.once('hit_back', { fade: 0.03, scale: TUNING.crawler.hitBack / 0.5, onEnd: () => {
      this.state = 'dead'; this.t = 0;
      this.once('death', { fade: 0.08 });
      this.onDead?.(this);
    } });
    this.sfx('bone_crack', 1);
  }

  // ¿un tiro desde origin hacia dir le da? (cono: el plomo se abre; más cerca, más fácil)
  hitTest(origin, dir) {
    if (!this.root.visible || this.state === 'dead' || this.state === 'hidden' || this.state === 'hit') return null;
    const T = TUNING.crawler;
    let best = null;
    for (const k of ['head', 'chest', 'hips']) {
      const p = this.keyPoint(k, new THREE.Vector3());
      _v.subVectors(p, origin);
      const d = _v.length();
      if (d < 0.05 || d > T.shotRange) continue;
      const along = _v.dot(dir);
      if (along <= 0) continue;
      const off = Math.sqrt(Math.max(0, d * d - along * along));
      const r = T.bodyRadius + along * Math.tan(THREE.MathUtils.degToRad(T.spreadDeg));
      if (off < r && (!best || off / r < best.k)) best = { point: p, k: off / r, part: k, dist: d };
    }
    return best;
  }

  // puntos del cuerpo (mundo): del meta (hueso + desplazamiento) o, en la figura de trapo, a ojo
  keyPoint(name, out) {
    const kp = this.meta?.keypoints?.[KEY[name] || name];
    const bone = kp && this.bones[kp.bone];
    if (bone) return bone.localToWorld(out.set(...kp.offset));
    const loc = { head: [0, 0.32, 0.42], chest: [0, 0.2, 0.2], hips: [0, 0.12, -0.05], handL: [0.15, 0.03, 0.6], handR: [-0.15, 0.03, 0.55], mouth: [0, 0.27, 0.46] }[name] || [0, 0.2, 0];
    return this.root.localToWorld(out.set(...loc));
  }

  // ------------------------------------------------------------------ cada fotograma
  update(dt, target) {
    if (!this.root.visible) return;
    this.t += dt;
    const T = TUNING.crawler;
    this.dragCool -= dt;
    this.crackCool -= dt;
    this.frantic = Math.max(0, this.frantic - dt);
    if (this.os) this.runOnce(dt);
    if (this.state === 'emerge') {
      if (this.dragCool <= 0 && this.t > 0.3) { this.sfx('crawl_drag', 0.8); this.dragCool = 0.6; }
    } else if (this.state === 'crawl' && target) {
      // hacia ti, girando como puede; más deprisa lejos de ti o tras esquivar
      _v.subVectors(target, this.root.position).setY(0);
      const d = _v.length();
      this.yaw += clamp(wrapA(Math.atan2(_v.x, _v.z) - this.yaw), -T.turnRate * dt, T.turnRate * dt);
      const fast = d > T.fastFrom || this.frantic > 0;
      const clip = fast ? 'crawl_fast' : 'crawl';
      const want = fast ? T.fastSpeed : T.speed;
      const ts = want / this.loopSpeed(clip); // el clip, al ritmo de lo que avanza (sin patinar)
      if (fast !== this.wasFast) { this.play(clip, 0.2, ts); this.wasFast = fast; } else if (this.cur) this.cur.timeScale = ts;
      // avanza a tirones, al compás de los brazos
      const cyc = this.clipLen(clip) / ts;
      const phase = (this.t % cyc) / cyc;
      const surge = 0.45 + 1.1 * Math.max(0, Math.sin(phase * Math.PI * 4));
      _w.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).multiplyScalar(want * surge * dt);
      this.root.position.add(_w);
      if (this.avoid) { const push = this.avoid(this.root.position, 0.32); if (push) this.root.position.add(push); }
      if (this.dragCool <= 0) { this.sfx('crawl_drag', fast ? 0.9 : 0.6); this.dragCool = cyc / 2; }
      if (this.crackCool <= 0 && Math.random() < dt * 0.6) { this.sfx('bone_crack', 0.5); this.crackCool = 1.5; }
      if (d < T.lungeDist) { this.state = 'windup'; this.t = 0; this.play('lunge', 0.08, T.windupRate); this.sfx('girl_scream', 1); }
    } else if (this.state === 'windup') {
      // se encoge, te mira y chilla: medio segundo (ahí está el tiro bueno)
      if (target) { _v.subVectors(target, this.root.position).setY(0); this.yaw += clamp(wrapA(Math.atan2(_v.x, _v.z) - this.yaw), -4 * dt, 4 * dt); }
      if (this.t > T.windup) {
        this.state = 'lunge'; this.t = 0;
        this.actions.lunge?.reset();
        this.once('lunge', { fade: 0, onEnd: () => { if (!this.reached) { this.reached = true; this.state = 'reach'; this.onReach?.(this); } } });
      }
    } else if (this.state === 'recover') {
      // tras el latigazo, quieta un instante, retorcida, mirándote
      if (this.t > T.recover) { this.state = 'crawl'; this.t = 0; this.frantic = 2.5; this.wasFast = null; }
    }
    this.root.rotation.y = this.os ? this.os.yaw : this.yaw;
    if (this.mixer) this.mixer.update(dt);
    else this.animateRag();
    this.lookAt(dt, target);
    if (this.flinchT > 0 && this.bones.head) { // el respingo, encima del clip
      this.flinchT -= dt;
      const k = Math.max(0, this.flinchT) / 0.35;
      this.bones.head.rotateX(-0.55 * Math.sin(k * Math.PI));
      this.bones.head.rotateZ(0.3 * Math.sin(this.flinchT * 55) * k);
    }
  }

  // la cabeza, hacia ti (encima del clip), ladeada como si no le importara el cuello
  lookAt(dt, target) {
    const head = this.bones.head;
    if (!head || !target || this.state === 'dead' || this.state === 'hit' || this.state === 'emerge') { this.look = 0; return; }
    this.look = Math.min(1, this.look + dt * 2);
    head.updateWorldMatrix(true, false);
    const hp = head.getWorldPosition(_u);
    _v.set(target.x, target.y + 1.5, target.z).sub(hp).normalize(); // a tus ojos
    const fwd = _w.set(0, 0, 1).transformDirection(head.matrixWorld); // la cara: +Z del hueso
    const ang = Math.acos(clamp(fwd.dot(_v), -1, 1));
    if (ang < 0.01) return;
    const k = Math.min(1, TUNING.crawler.headLook / ang) * this.look * 0.85;
    _q.setFromUnitVectors(fwd, _v);
    _q2.identity().slerp(_q, k);
    head.parent.getWorldQuaternion(_pq);
    head.getWorldQuaternion(_q).premultiply(_q2);
    head.quaternion.copy(_pq.invert().multiply(_q));
    head.rotateZ(Math.sin(this.t * 0.7) * 0.22);
  }

  sfx(kind, gain = 1) {
    const p = this.keyPoint(kind === 'crawl_drag' ? 'hips' : 'head', new THREE.Vector3());
    const g = gain * (TUNING.crawler.gains[kind] ?? 1);
    const id = kind === 'bone_crack' && gain >= 0.9 ? 'bone_crack_2' : undefined; // (el crujido feo, para el latigazo y el tiro)
    const ok = this.audio?.samples?.play(kind, p, { gain: g, ref: 0.8, roll: 1.2, cat: 'girl', id });
    if (ok) return;
    if (kind === 'girl_scream') this.audio?.samples?.play('doll_shriek', p, { gain: g, ref: 0.8, cat: 'doll' });
    else if (kind === 'bone_crack') this.audio?.sfx?.latchClick?.(p, { gain: 0.3 * g });
    else if (kind === 'crawl_drag') this.audio?.samples?.play('chair_drag', p, { gain: 0.25 * g, ref: 0.8, cat: 'girl' });
  }

  // ------------------------------------------------------------------ figura de trapo (sin modelo)
  buildRag() {
    const R = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xc8c2b0, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0x8c8c86, roughness: 0.8 });
    const hair = new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 0.9, side: THREE.DoubleSide });
    const dress = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.75, 10, 1, true), white);
    dress.rotation.x = Math.PI / 2;
    dress.position.set(0, 0.11, -0.12);
    dress.scale.set(1, 1, 0.45);
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.2, 4, 8), white);
    torso.rotation.x = Math.PI / 2 - 0.35;
    torso.position.set(0, 0.17, 0.2);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), skin);
    head.position.set(0, 0.32, 0.42);
    const hairM = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.32), hair);
    hairM.position.set(0, 0.24, 0.5);
    hairM.rotation.x = -0.3;
    const arms = [-1, 1].map((s) => {
      const a = new THREE.Group();
      a.position.set(s * 0.1, 0.2, 0.3);
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.025, 0.34, 3, 6), skin);
      m.rotation.x = Math.PI / 2;
      m.position.z = 0.18;
      a.add(m);
      R.add(a);
      return a;
    });
    R.add(dress, torso, head, hairM);
    this.root.add(R);
    return { R, arms, head, t0: 0 };
  }

  animateRag() {
    const r = this.rag, t = this.t, n = this.curName;
    const sp = n === 'crawl_fast' ? 9 : n === 'lunge' ? 14 : 5;
    r.arms[0].rotation.x = Math.sin(t * sp) * 0.6 - 0.2;
    r.arms[1].rotation.x = Math.sin(t * sp + Math.PI) * 0.6 - 0.2;
    r.head.rotation.z = Math.sin(t * 1.3) * 0.4;
    r.R.rotation.x = n === 'lunge' ? -0.5 : n === 'death' ? 0.15 : 0;
    r.R.position.y = n === 'lunge' ? 0.25 : 0;
  }
}
