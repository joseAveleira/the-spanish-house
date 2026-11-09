// Ratón atrapado en el lavabo del baño. Modelo, huesos y animaciones de Blender
// (public/assets/blender/mouse.glb; ver tools/blender/mouse).
//
// Vive en el fondo de la cubeta: respira, olfatea y mueve las orejas; cada poco
// intenta escapar (se alza, araña la porcelana y resbala), con silencios entre
// intentos. Si le acercas una mano, se lanza y se queda colgado de ella por los
// dientes hasta que la sacudes; si cae al suelo, huye a la ratonera. Con la llave
// inglesa se le puede matar (golpe con velocidad, no apoyándola).
//
// Contacto con la porcelana: el clip de zarpazos está hecho contra una pared
// inclinada 20° a 4 cm (contrato con Blender) y aquí se corrige la posición con la
// forma real de la cubeta (basin.js). Los arañazos suenan cuando una uña toca la
// porcelana y se desliza (no por tiempo): van con cada zarpazo de verdad.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { addFurShells } from '../fx/fur.js';

const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const clamp = THREE.MathUtils.clamp;
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3(), _n = new THREE.Vector3(), _t = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0), ID = new THREE.Quaternion();
const CLAWS = ['fclaw_L', 'fclaw_R'];
// puntos de la mano donde puede quedarse enganchado (huesos de HandRig)
const HAND_POINTS = ['index-finger-tip', 'index-finger-phalanx-intermediate', 'middle-finger-tip', 'middle-finger-phalanx-intermediate',
  'ring-finger-tip', 'ring-finger-phalanx-intermediate', 'pinky-finger-tip', 'pinky-finger-phalanx-proximal', 'thumb-tip', 'thumb-phalanx-distal'];
const BODY_R = 0.016; // radio del cuerpo para choques
const WALK_V = 0.051, RUN_V = 0.24; // m/s a los que avanzan los clips walk y run (mouse.meta.json)

export class Mouse {
  constructor({ gltf, furMask, basin, room, obstacles = [], hole, audio, bus, getHands, getWrench, quality = 'high' }) {
    this.basin = basin;
    this.room = room;
    this.obstacles = obstacles;
    this.hole = hole;
    this.audio = audio;
    this.bus = bus;
    this.getHands = getHands;
    this.getWrench = getWrench;
    this.root = gltf.scene;
    this.root.name = 'mouse';
    this.bones = {};
    this.meshes = [];
    this.root.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isMesh) {
        o.castShadow = false;
        o.receiveShadow = false;
        o.frustumCulled = false;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.envMapIntensity = 0.25; // a oscuras de verdad
        this.meshes.push(o);
      }
    });
    const T = TUNING.mouse;
    const body = this.meshes.filter((m) => m.isSkinnedMesh && m.material?.map)
      .sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
    this.shells = body ? addFurShells(body, { count: quality === 'low' ? 3 : T.furShells, length: T.furLength, mask: furMask }) : [];
    // animaciones
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    for (const clip of gltf.animations || []) this.actions[clip.name] = this.mixer.clipAction(clip);
    for (const n of ['rear', 'slip', 'bite', 'dead']) {
      const a = this.actions[n];
      if (a) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    }
    this.cur = null;
    this.curName = '';
    // reposo: hacia dónde mira la cabeza (en su espacio local)
    this.root.updateMatrixWorld(true);
    this.headFwd = this.restDir('head', 'nose_tip', new THREE.Vector3(0, 0, 1));
    this.tail = this.buildTail();
    this.claws = CLAWS.map(() => ({ prev: new THREE.Vector3(), on: false, cool: 0, t: 0 }));
    this.ears = ['ear_L', 'ear_R'].map((n) => ({ bone: this.bones[n], t: 9, amp: 0, axis: new THREE.Vector3(1, 0, 0) }));
    this.earCool = rand(1, 3);
    // estado
    this.state = 'trapped';
    this.posL = basin.bottomPoint(rand(0, Math.PI * 2), 0.05); // en el fondo, coordenadas del lavabo
    this.yaw = rand(-Math.PI, Math.PI);
    this.reach = 0; // corrección hacia la pared mientras araña
    this.task = null;
    this.nextAttempt = rand(2, 6);
    this.biteCool = 0;
    this.fear = 0;
    this.look = { target: new THREE.Vector3(), w: 0 };
    this.vel = new THREE.Vector3();
    this.c = new THREE.Vector3(); // centro del cuerpo en caídas
    this.spin = new THREE.Vector3();
    this.att = null;
    this.squeakCool = 0;
    this.wallScratchAt = Infinity;
    this.hitCool = 0;
    this.T = 0;
    this.play('idle', 0);
    this.placeOnBottom();
  }

  // ------------------------------------------------------------------ utilidades
  restDir(from, to, fallback) {
    const a = this.bones[from], b = this.bones[to];
    if (!a || !b) return fallback;
    return a.worldToLocal(b.getWorldPosition(new THREE.Vector3())).normalize();
  }

  play(name, fade = 0.15, timeScale = 1) {
    const a = this.actions[name] || this.actions.idle;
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
    this.curName = name;
  }

  clipDur(name) { return this.actions[name]?.getClip().duration ?? 0.6; }

  worldPos(out = new THREE.Vector3()) { return (this.bones.hips || this.root).getWorldPosition(out); }

  sfx() { return this.audio?.bath; }

  // Te ha oído (alguien toca la puerta): se queda quieto y callado un rato
  hush(sec = 3) {
    this.quiet = Math.max(this.quiet || 0, sec);
    if (this.state === 'trapped' && (!this.task || this.task.kind !== 'lunge')) this.task = { kind: 'idle', t: 0, dur: sec };
  }

  // Un portazo o un golpe fuerte: chilla y se lanza a trepar por la pared de la pila
  startle() {
    this.quiet = 0;
    if (this.state !== 'trapped') return;
    this.sfx()?.squeak?.(this.worldPos(_v), 0.75);
    this.squeakCool = 1.5;
    const w = this.pickWall();
    this.task = { kind: 'approach', t: 0, target: w.target, yaw: w.yaw };
    this.nextAttempt = this.T;
  }

  emit(type, data = {}) { this.bus?.emit(type, data); }

  setVisible(v) { this.root.visible = v && this.state !== 'hidden'; }

  // vuelve a la cubeta, vivo (pruebas y depuración: __animas.house.bath.mouse.reset())
  reset(angle = rand(-Math.PI, Math.PI), inset = 0.05) {
    this.state = 'trapped';
    this.att = null;
    this.task = { kind: 'idle', t: 0, dur: 3 };
    this.biteCool = 0;
    this.fear = 0;
    this.reach = 0;
    this.vel.set(0, 0, 0);
    this.posL = this.basin.bottomPoint(angle, inset);
    this.root.visible = true;
    this.play('idle', 0);
    this.placeOnBottom();
    if (this.tail) this.tail.ready = false;
  }

  // ------------------------------------------------------------------ cola (física)
  buildTail() {
    const bones = [];
    for (let i = 1; i <= 12; i++) { const b = this.bones['tail' + i]; if (b) bones.push(b); }
    if (bones.length < 2) return null;
    const P = bones.map((b) => b.getWorldPosition(new THREE.Vector3()));
    const last = P[P.length - 1].clone().sub(P[P.length - 2]);
    P.push(P[P.length - 1].clone().add(last)); // punta
    const len = [];
    for (let i = 0; i < P.length - 1; i++) len.push(P[i].distanceTo(P[i + 1]));
    // eje "a lo largo" de cada hueso, en su espacio local
    const along = bones.map((b, i) => b.worldToLocal(P[i + 1].clone()).normalize());
    return { bones, P: P.map((p) => p.clone()), Pp: P.map((p) => p.clone()), A: P.map((p) => p.clone()), len, along, ready: false };
  }

  updateTail(dt) {
    const T = this.tail;
    if (!T || dt <= 0) return;
    const n = T.P.length, dead = this.state === 'dead' || this.state === 'deadFall';
    // posiciones de la animación (objetivo suave)
    this.root.updateMatrixWorld(true);
    for (let i = 0; i < T.bones.length; i++) T.bones[i].getWorldPosition(T.A[i]);
    T.A[n - 1].copy(T.A[n - 2]).add(_v.subVectors(T.A[n - 2], T.A[n - 3]).setLength(T.len[n - 2]));
    if (!T.ready) { for (let i = 0; i < n; i++) { T.P[i].copy(T.A[i]); T.Pp[i].copy(T.A[i]); } T.ready = true; }
    const k = dead ? 0 : 35 * dt * dt, g = -9.8 * 0.55 * dt * dt, damp = 0.9;
    T.P[0].copy(T.A[0]);
    T.Pp[0].copy(T.A[0]);
    for (let i = 1; i < n; i++) {
      const p = T.P[i], pp = T.Pp[i];
      _v.subVectors(p, pp).multiplyScalar(damp);
      pp.copy(p);
      p.add(_v);
      p.y += g;
      p.addScaledVector(_w.subVectors(T.A[i], p), k * (1 - i / (n + 2)));
    }
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < n; i++) {
        const a = T.P[i - 1], b = T.P[i];
        _v.subVectors(b, a);
        const d = _v.length() || 1e-6;
        b.copy(a).addScaledVector(_v, T.len[i - 1] / d);
      }
      for (let i = 1; i < n; i++) this.collidePoint(T.P[i], 0.0025, T.Pp[i]);
    }
    // orienta los huesos a lo largo de la cadena
    for (let i = 0; i < T.bones.length; i++) {
      const b = T.bones[i];
      b.parent.getWorldQuaternion(_q).invert();
      _v.subVectors(T.P[i + 1], T.P[i]).normalize().applyQuaternion(_q); // dirección deseada (marco del padre)
      _w.copy(T.along[i]).applyQuaternion(b.quaternion); // dirección actual (marco del padre)
      _q2.setFromUnitVectors(_w, _v);
      b.quaternion.premultiply(_q2);
      b.updateMatrixWorld(true);
    }
  }

  // aparta un punto de la porcelana, el suelo y la encimera (con rozamiento)
  collidePoint(p, r, prev) {
    const B = this.basin;
    const l = B.toLocal(p, _t);
    if (B.inBowl(l)) {
      const d = B.surface(l, _n);
      if (d < r) {
        B.dirToWorld(_n, _u);
        p.addScaledVector(_u, r - d);
        if (prev) prev.lerp(p, 0.5); // roza: pierde velocidad
      }
    } else {
      B.pushSphere(l, r, _n);
      if (_n.lengthSq() > 0) { B.dirToWorld(_n, _u); p.add(_u); if (prev) prev.lerp(p, 0.5); }
    }
    if (p.y < r) { p.y = r; if (prev) prev.lerp(p, 0.5); }
  }

  // ------------------------------------------------------------------ colocación
  placeOnBottom() {
    const B = this.basin;
    _v.copy(this.posL);
    _v.x += Math.sin(this.yaw) * this.reach;
    _v.z += Math.cos(this.yaw) * this.reach;
    B.toWorld(_v, this.root.position);
    this.root.quaternion.copy(B.rot).multiply(_q.setFromAxisAngle(UP, this.yaw));
  }

  // pared hacia la que intenta escapar: punto del borde del fondo y normal hacia fuera
  pickWall() {
    const B = this.basin, P = B.P;
    // más a menudo hacia delante y atrás (paredes con la inclinación del clip)
    const ang = Math.random() < 0.7 ? (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2) + rand(-0.5, 0.5) : rand(-Math.PI, Math.PI);
    const E = B.bottomPoint(ang, 0);
    const nx = E.x / (P.bx * P.bx), nz = (E.z - P.cz) / (P.bz * P.bz), l = Math.hypot(nx, nz) || 1;
    const yaw = Math.atan2(nx / l, nz / l);
    const target = new THREE.Vector3(E.x - (nx / l) * 0.04, P.y0, E.z - (nz / l) * 0.04);
    return { target, yaw };
  }

  wanderPoint() {
    return this.basin.bottomPoint(rand(-Math.PI, Math.PI), rand(0.035, 0.06));
  }

  // anda por el fondo hacia 'target' y acaba mirando a 'yawEnd'; true al llegar
  walkTo(dt, target, yawEnd, speed = TUNING.mouse.walkSpeed) {
    const dx = target.x - this.posL.x, dz = target.z - this.posL.z, dist = Math.hypot(dx, dz);
    if (dist > 0.004) {
      const want = Math.atan2(dx, dz), err = wrapA(want - this.yaw);
      this.yaw += clamp(err, -5 * dt, 5 * dt);
      if (Math.abs(err) < 0.7) {
        const s = Math.min(dist, speed * dt);
        this.posL.x += Math.sin(this.yaw) * s;
        this.posL.z += Math.cos(this.yaw) * s;
      }
      this.play('walk', 0.12, clamp(speed / WALK_V, 0.6, 2.5)); // al ritmo del clip: sin patinar
      return false;
    }
    const err = wrapA(yawEnd - this.yaw);
    this.yaw += clamp(err, -4 * dt, 4 * dt);
    if (Math.abs(err) > 0.05) { this.play('walk', 0.12, 0.7); return false; }
    return true;
  }

  // ------------------------------------------------------------------ manos
  // mano más cercana que pueda alcanzar: { hand, bone, dist, point }
  nearestHand() {
    const hands = this.getHands?.() || [];
    if (!hands.length || !this.bones.mouth) return null;
    const mouth = this.bones.mouth.getWorldPosition(_u);
    let best = null;
    for (const h of hands) {
      if (!h.rig || !h.visible) continue;
      for (const name of HAND_POINTS) {
        const b = h.rig.bones[name];
        if (!b) continue;
        const p = b.getWorldPosition(_t);
        const d = p.distanceTo(mouth);
        if (!best || d < best.dist) best = { hand: h, bone: b, name, dist: d, point: p.clone() };
      }
    }
    return best;
  }

  // ¿puede llegar? (dentro de la cubeta o justo sobre su boca, nunca a través de la porcelana)
  reachable(p) {
    const l = this.basin.toLocal(p, _t), P = this.basin.P;
    if (l.y > P.y0 + P.depth + 0.05) return false;
    return this.basin.inBowl(l) || l.y > P.y0 + P.depth - 0.005 && this.basin.inBowl(_t.set(l.x, P.y0 + P.depth - 0.001, l.z));
  }

  // ------------------------------------------------------------------ bucle
  update(dt, t) {
    if (dt <= 0) return;
    this.T += dt;
    this.biteCool -= dt;
    this.fear -= dt;
    this.squeakCool -= dt;
    this.hitCool -= dt;
    if (this.quiet > 0) this.quiet -= dt;
    const fn = this['st_' + this.state];
    if (fn) fn.call(this, dt);
    this.mixer.update(dt);
    if (this.state === 'attached') this.placeAttached(dt);
    this.root.updateMatrixWorld(true);
    this.procedural(dt);
    this.updateTail(dt);
    if ((this.state === 'trapped' || this.state === 'lunge') && !(this.quiet > 0)) this.clawSounds(dt);
    this.wrenchCheck(dt);
    if (this.state === 'hidden' && this.T > this.wallScratchAt) {
      this.sfx()?.wallScratch?.(this.hole.pos);
      this.wallScratchAt = Infinity;
    }
  }

  // ---- atrapado en la cubeta
  st_trapped(dt) {
    const T = TUNING.mouse;
    const near = this.nearestHand();
    if (near && near.dist < T.reactDist && this.reachable(near.point)) {
      this.look.target.copy(near.point);
      this.look.w = Math.min(1, this.look.w + dt * 4);
      if (!this.task || (this.task.kind !== 'alert' && this.task.kind !== 'lunge')) { this.task = { kind: 'alert', t: 0 }; this.reach = 0; }
    } else {
      this.look.w = Math.max(0, this.look.w - dt * 2);
    }
    if (!this.task) this.task = this.nextTask();
    const k = this.task;
    k.t += dt;
    switch (k.kind) {
      case 'idle':
        this.play('idle');
        if (k.t > k.dur) this.task = null;
        break;
      case 'sniff':
        this.play('sniff');
        if (k.t > k.dur) this.task = null;
        break;
      case 'wander':
        if (this.walkTo(dt, k.target, k.yaw) || k.t > 6) this.task = { kind: 'idle', t: 0, dur: rand(0.8, 2) };
        break;
      case 'approach': // hacia la pared elegida
        if (this.walkTo(dt, k.target, k.yaw) || k.t > 6) this.task = { kind: 'rear', t: 0 };
        break;
      case 'rear':
        this.play('rear', 0.1);
        if (k.t >= this.clipDur('rear') - 0.02) this.task = { kind: 'scratch', t: 0, dur: this.clipDur('scratch') * randi(...T.scratchCycles) };
        break;
      case 'scratch':
        this.play('scratch', 0.08);
        this.fitToWall(dt);
        if (k.t > k.dur) {
          this.task = { kind: 'slip', t: 0, landed: false };
          this.sfx()?.slide?.(this.worldPos(_v), rand(0.4, 0.8), rand(0.3, 0.55));
          if (Math.random() < 0.2 && this.squeakCool <= 0) { this.sfx()?.squeak?.(this.worldPos(_v), 0.25); this.squeakCool = 4; }
        }
        break;
      case 'slip': {
        this.play('slip', 0.06);
        const d = this.clipDur('slip');
        this.reach *= Math.exp(-dt * 6);
        if (!k.landed && k.t > d * 0.62) { k.landed = true; this.sfx()?.thump?.(this.worldPos(_v), rand(0.3, 0.7)); }
        if (k.t >= d) { this.reach = 0; this.task = { kind: 'idle', t: 0, dur: rand(1.2, 3) }; this.nextAttempt = this.T + rand(...T.attemptEvery); }
        break;
      }
      case 'alert': {
        this.reach *= Math.exp(-dt * 6);
        if (!near || near.dist > T.reactDist * 1.25 || !this.reachable(near.point)) { this.task = { kind: 'sniff', t: 0, dur: rand(0.8, 1.6) }; break; }
        const dl = this.basin.toLocal(near.point, _v);
        const want = Math.atan2(dl.x - this.posL.x, dl.z - this.posL.z);
        if (this.fear > 0) { // aún dolorido: se aparta de la mano
          const away = this.basin.bottomPoint(want + Math.PI, 0.035);
          this.walkTo(dt, away, want, TUNING.mouse.walkSpeed * 1.6);
          if (this.squeakCool <= 0) { this.sfx()?.squeak?.(this.worldPos(_v), 0.3); this.squeakCool = rand(1.5, 3); }
          break;
        }
        this.yaw += clamp(wrapA(want - this.yaw), -6 * dt, 6 * dt);
        this.play('sniff', 0.12);
        if (near.dist < T.biteReach && this.biteCool <= 0 && k.t > 0.35) this.task = { kind: 'lunge', t: 0, near };
        break;
      }
      case 'lunge': {
        this.play('bite', 0.05);
        const dl = this.basin.toLocal(k.near.point, _v);
        const dir = Math.atan2(dl.x - this.posL.x, dl.z - this.posL.z);
        this.yaw += clamp(wrapA(dir - this.yaw), -8 * dt, 8 * dt);
        this.reach = 0.02 * Math.sin(Math.PI * clamp(k.t / this.clipDur('bite'), 0, 1));
        if (!k.tried && k.t > this.clipDur('bite') * 0.55) {
          k.tried = true;
          const now = this.nearestHand();
          if (now && now.dist < 0.045 && this.reachable(now.point)) { this.bite(now); return; }
          this.biteCool = 1.5; // falló
        }
        if (k.t >= this.clipDur('bite')) { this.reach = 0; this.task = { kind: 'sniff', t: 0, dur: rand(0.6, 1.2) }; }
        break;
      }
      default:
        this.task = null;
    }
    this.clampOnBottom();
    this.placeOnBottom();
  }

  nextTask() {
    if (this.quiet > 0) return { kind: 'idle', t: 0, dur: this.quiet };
    if (this.T > this.nextAttempt) { const w = this.pickWall(); return { kind: 'approach', t: 0, target: w.target, yaw: w.yaw }; }
    const r = Math.random();
    if (r < 0.45) return { kind: 'idle', t: 0, dur: rand(1.5, 4) };
    if (r < 0.8) return { kind: 'sniff', t: 0, dur: rand(1, 2.5) };
    const p = this.wanderPoint();
    return { kind: 'wander', t: 0, target: p, yaw: rand(-Math.PI, Math.PI) };
  }

  clampOnBottom() {
    const P = this.basin.P, z = this.posL.z - P.cz;
    const rho = Math.hypot(this.posL.x / (P.bx - 0.02), z / (P.bz - 0.02));
    if (rho > 1) { this.posL.x /= rho; this.posL.z = P.cz + z / rho; }
    // el tapón de goma tumbado en el fondo: lo rodea
    const plug = P.plug;
    if (plug) {
      const dx = this.posL.x - plug.x, dz = this.posL.z - plug.z, d = Math.hypot(dx, dz), min = plug.r + 0.016;
      if (d < min) { const k = d > 1e-4 ? min / d : 1; this.posL.x = plug.x + (d > 1e-4 ? dx * k : min); this.posL.z = plug.z + dz * k; }
    }
    this.posL.y = P.y0;
  }

  // mientras araña: acerca o aleja el cuerpo para que las uñas toquen la pared real
  fitToWall(dt) {
    let sum = 0, n = 0;
    for (const name of CLAWS) {
      const b = this.bones[name];
      if (!b) continue;
      const l = this.basin.toLocal(b.getWorldPosition(_v), _w);
      if (!this.basin.inBowl(l)) continue;
      sum += this.basin.surface(l, _n);
      n++;
    }
    if (!n) return;
    const err = sum / n; // + = las uñas no llegan
    this.reach = clamp(this.reach + err * Math.min(1, dt * 10), -0.015, 0.02);
  }

  // ---- mordisco y colgado de la mano
  bite(near) {
    const T = TUNING.mouse, h = near.hand, bone = near.bone;
    const mouth = this.bones.mouth.getWorldPosition(new THREE.Vector3());
    const bp = bone.getWorldPosition(new THREE.Vector3());
    const off = mouth.clone().sub(bp);
    if (off.lengthSq() < 1e-8) off.set(0, -1, 0);
    off.setLength(0.008); // en la piel, no en el hueso
    const hips = this.worldPos(new THREE.Vector3());
    this.att = {
      hand: h, bone, name: near.name, offLocal: bone.worldToLocal(bp.add(off)),
      bob: hips.clone(), bobPrev: hips.clone(), up: new THREE.Vector3(0, 1, 0).applyQuaternion(this.root.quaternion),
      L: Math.max(0.03, mouth.distanceTo(hips)), squeak: 0.3, buzz: 0.2,
      shake: { last: h.pos ? h.pos.clone() : null, dir: null, rev: [], taps: h.taps || 0 },
    };
    this.state = 'attached';
    this.task = null;
    this.reach = 0;
    this.play('hang', 0.08);
    h.haptic?.(...T.hapticBite);
    this.sfx()?.bite?.(mouth);
    this.emit('mouse:bite', { side: h.side, point: near.name });
  }

  st_attached(dt) {
    const a = this.att, T = TUNING.mouse;
    if (!a || !a.hand.visible) { this.release(new THREE.Vector3()); return; }
    a.squeak -= dt;
    a.buzz -= dt;
    if (a.squeak <= 0) { this.sfx()?.squeak?.(this.worldPos(_v), rand(0.3, 0.7)); a.squeak = rand(0.5, 1.5); }
    if (a.buzz <= 0) { a.hand.haptic?.(...T.hapticStruggle); a.buzz = rand(0.35, 0.9); }
    // sacudidas: cambios de sentido rápidos de la mano
    const h = a.hand, s = a.shake;
    if (h.pos) {
      if (s.last) {
        const v = _v.subVectors(h.pos, s.last).divideScalar(dt);
        const sp = v.length();
        if (sp > T.shakeSpeed) {
          v.divideScalar(sp);
          if (!s.dir) s.dir = v.clone();
          else {
            const d = v.dot(s.dir);
            if (d < -0.2) { s.rev.push(this.T); s.dir.copy(v); } // vuelta atrás: una sacudida
            else if (d < 0.5) s.dir.copy(v); // otro eje: no cuenta, pero es la nueva referencia
          }
        }
        s.last.copy(h.pos);
      } else s.last = h.pos.clone();
    }
    if (h.taps !== undefined && h.taps !== s.taps) { // en PC: pulsaciones de sacudir
      for (let i = s.taps; i < h.taps; i++) s.rev.push(this.T, this.T);
      s.taps = h.taps;
    }
    s.rev = s.rev.filter((x) => this.T - x < T.shakeWindow);
    const need = h.taps !== undefined ? T.desktopShakeTaps * 2 : T.shakeReversals;
    if (s.rev.length >= need) {
      const v = (h.velocity || _w.set(0, 0, 0)).clone().multiplyScalar(1.2);
      v.y += 0.6;
      this.release(v);
    }
  }

  placeAttached(dt) {
    const a = this.att;
    if (!a) return;
    a.bone.updateWorldMatrix(true, false);
    const target = a.bone.localToWorld((this._target ||= new THREE.Vector3()).copy(a.offLocal));
    // péndulo: el cuerpo cuelga de la boca y se balancea con la mano
    const vel = _v.subVectors(a.bob, a.bobPrev).multiplyScalar(0.985);
    a.bobPrev.copy(a.bob);
    a.bob.add(vel);
    a.bob.y -= 9.8 * dt * dt;
    _w.subVectors(a.bob, target);
    if (_w.lengthSq() < 1e-8) _w.set(0, -1, 0);
    a.bob.copy(target).addScaledVector(_w.normalize(), a.L);
    this.collidePoint(a.bob, BODY_R, a.bobPrev);
    this.vel.subVectors(a.bob, a.bobPrev).divideScalar(Math.max(dt, 1e-3));
    // orientación: la cabeza hacia la mano, el lomo hacia donde estaba
    const F = _w.subVectors(target, a.bob).normalize();
    const U = a.up.addScaledVector(F, -a.up.dot(F));
    if (U.lengthSq() < 1e-6) U.set(1, 0, 0).addScaledVector(F, -F.x);
    U.normalize();
    const X = _u.crossVectors(U, F);
    this.root.quaternion.setFromRotationMatrix(_m.makeBasis(X, U, F));
    // que la boca quede justo en el punto de la mano
    this.root.updateMatrixWorld(true);
    const mouth = this.bones.mouth.getWorldPosition(_n);
    this.root.position.add(_v.subVectors(target, mouth));
  }

  release(vel) {
    const a = this.att;
    this.att = null;
    this.state = 'falling';
    this.c.copy(a ? a.bob : this.worldPos(_v));
    this.vel.copy(vel);
    this.spin.set(rand(-6, 6), rand(-4, 4), rand(-6, 6));
    this.biteCool = TUNING.mouse.biteCooldown;
    this.fear = TUNING.mouse.biteCooldown;
    this.play('fall', 0.08);
    this.sfx()?.squeak?.(this.c, 0.8);
    this.emit('mouse:released', { side: a?.hand.side });
  }

  // ---- caída libre (suelto de la mano, o muerto)
  st_falling(dt) { this.fall(dt, false); }
  st_deadFall(dt) { this.fall(dt, true); }

  fall(dt, dead) {
    const B = this.basin;
    this.vel.y -= 9.8 * dt;
    this.c.addScaledVector(this.vel, dt);
    const l = B.toLocal(this.c, _v);
    let landed = null;
    if (B.inBowl(l)) {
      const d = B.surface(l, _n);
      if (d < BODY_R) {
        B.dirToWorld(_n, _u);
        this.c.addScaledVector(_u, BODY_R - d);
        const vn = this.vel.dot(_u);
        if (vn < 0) this.vel.addScaledVector(_u, -vn * 1.2); // rebote corto
        this.vel.multiplyScalar(0.97); // porcelana: resbala
        if (_u.y > 0.85 && l.y < B.P.y0 + 0.03 && Math.abs(vn) < 0.6) landed = 'bowl';
        else if (Math.abs(vn) > 0.4) this.sfx()?.slide?.(this.c, 0.5, 0.25);
      }
    } else {
      B.pushSphere(l, BODY_R, _n);
      if (_n.lengthSq() > 0) {
        B.dirToWorld(_n, _u);
        this.c.add(_u);
        const nl = _u.normalize();
        const vn = this.vel.dot(nl);
        if (vn < 0) this.vel.addScaledVector(nl, -vn * 1.1);
        if (nl.y > 0.8 && !dead) { // sobre la encimera: corre hacia el borde más cercano y se tira
          const out = _w.set(l.x, 0, l.z - B.P.cz);
          if (out.lengthSq() < 1e-6) out.set(0, 0, 1);
          B.dirToWorld(out.normalize(), out);
          this.vel.x = out.x * 0.5;
          this.vel.z = out.z * 0.5;
        } else if (nl.y > 0.8) landed = 'deck';
      }
    }
    for (const o of this.obstacles) { // retrete
      if (this.c.x > o.x0 - BODY_R && this.c.x < o.x1 + BODY_R && this.c.z > o.z0 - BODY_R && this.c.z < o.z1 + BODY_R && this.c.y < o.y1 + BODY_R) {
        const pen = [this.c.x - (o.x0 - BODY_R), o.x1 + BODY_R - this.c.x, this.c.z - (o.z0 - BODY_R), o.z1 + BODY_R - this.c.z, o.y1 + BODY_R - this.c.y];
        const k = pen.indexOf(Math.min(...pen));
        if (k === 4) { this.c.y = o.y1 + BODY_R; this.vel.y = Math.max(0, this.vel.y); if (dead) landed = 'deck'; else { this.vel.x += (this.c.x < (o.x0 + o.x1) / 2 ? -0.4 : 0.4) * dt * 20; } } else if (k === 0) { this.c.x = o.x0 - BODY_R; this.vel.x *= -0.3; } else if (k === 1) { this.c.x = o.x1 + BODY_R; this.vel.x *= -0.3; } else if (k === 2) { this.c.z = o.z0 - BODY_R; this.vel.z *= -0.3; } else { this.c.z = o.z1 + BODY_R; this.vel.z *= -0.3; }
      }
    }
    const R = this.room;
    if (this.c.x < R.x0 + BODY_R) { this.c.x = R.x0 + BODY_R; this.vel.x *= -0.3; }
    if (this.c.x > R.x1 - BODY_R) { this.c.x = R.x1 - BODY_R; this.vel.x *= -0.3; }
    if (this.c.z < R.z0 + BODY_R) { this.c.z = R.z0 + BODY_R; this.vel.z *= -0.3; }
    if (this.c.z > R.z1 - BODY_R) { this.c.z = R.z1 - BODY_R; this.vel.z *= -0.3; }
    if (this.c.y < BODY_R) { this.c.y = BODY_R; landed = 'floor'; }
    // da vueltas en el aire
    _q.setFromEuler(new THREE.Euler(this.spin.x * dt, this.spin.y * dt, this.spin.z * dt));
    this.root.quaternion.premultiply(_q);
    this.root.updateMatrixWorld(true);
    this.root.position.add(_w.subVectors(this.c, this.worldPos(_u)));
    if (!landed) return;
    const speed = this.vel.length();
    this.sfx()?.thump?.(this.c, clamp(speed / 3, 0.3, 1));
    this.vel.set(0, 0, 0);
    _v.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    const yawW = Math.atan2(_v.x, _v.z);
    if (dead) { this.lieDead(landed, yawW); return; }
    if (landed === 'bowl') {
      const bl = B.toLocal(this.c, _v);
      this.posL.set(bl.x, B.P.y0, bl.z);
      B.dirToLocal(_w.set(Math.sin(yawW), 0, Math.cos(yawW)), _w);
      this.yaw = Math.atan2(_w.x, _w.z);
      this.state = 'trapped';
      this.task = { kind: 'idle', t: 0, dur: rand(0.8, 1.6) }; // aturdido
      this.play('idle', 0.1);
    } else {
      this.state = 'fleeing';
      this.floor = { pos: new THREE.Vector3(this.c.x, 0, this.c.z), yaw: yawW, t: 0, stun: 0.35, entering: -1 };
    }
  }

  // ---- en el suelo: huye a la ratonera
  st_fleeing(dt) {
    const f = this.floor, H = this.hole, T = TUNING.mouse;
    f.t += dt;
    if (f.t < f.stun) { this.play('idle', 0.05); this.placeOnFloor(); return; }
    if (f.entering >= 0) { // ya entra en el agujero
      f.entering += dt;
      f.pos.addScaledVector(H.into, dt * 0.35);
      this.play('run', 0.05, 1.2);
      this.placeOnFloor();
      if (f.entering > 0.3) {
        this.state = 'hidden';
        this.root.visible = false;
        this.wallScratchAt = this.T + rand(60, 120);
        this.emit('mouse:hidden', {});
      }
      return;
    }
    const to = _v.subVectors(H.pos, f.pos);
    to.y = 0;
    const dist = to.length();
    if (dist < 0.03) { f.entering = 0; f.yaw = Math.atan2(H.into.x, H.into.z); return; }
    to.divideScalar(dist);
    // esquiva el pie del lavabo y el retrete
    for (const o of this.obstacles) {
      const cx = clamp(f.pos.x, o.x0, o.x1), cz = clamp(f.pos.z, o.z0, o.z1);
      const dx = f.pos.x - cx, dz = f.pos.z - cz, d = Math.hypot(dx, dz);
      if (d < 0.08 && d > 1e-4) { to.x += (dx / d) * (0.08 - d) * 12; to.z += (dz / d) * (0.08 - d) * 12; }
    }
    const pl = this.basin.toLocal(f.pos, _w), P = this.basin.P;
    const dp = Math.hypot(pl.x, pl.z - P.cz);
    if (dp < P.pedestal.r + 0.05) { B2.set(pl.x, 0, pl.z - P.cz).normalize(); this.basin.dirToWorld(B2, B2); to.addScaledVector(B2, 1.5); }
    to.normalize();
    const want = Math.atan2(to.x, to.z);
    f.yaw += clamp(wrapA(want - f.yaw), -10 * dt, 10 * dt);
    const s = T.fleeSpeed * dt;
    f.pos.x += Math.sin(f.yaw) * s;
    f.pos.z += Math.cos(f.yaw) * s;
    const R = this.room;
    f.pos.x = clamp(f.pos.x, R.x0 + 0.02, R.x1 - 0.02);
    f.pos.z = clamp(f.pos.z, R.z0 + 0.02, R.z1 - 0.02);
    this.play('run', 0.08, clamp(T.fleeSpeed / RUN_V, 1, 3));
    this.placeOnFloor();
  }

  placeOnFloor() {
    const f = this.floor;
    this.root.position.set(f.pos.x, 0, f.pos.z);
    this.root.quaternion.setFromAxisAngle(UP, f.yaw);
  }

  st_hidden() {}

  // ---- muerto
  kill(hitDir) {
    if (this.state === 'dead' || this.state === 'deadFall') return;
    const wasAttached = this.state === 'attached';
    const wasTrapped = this.state === 'trapped';
    this.att = null;
    this.emit('mouse:dead', {});
    this.root.updateMatrixWorld(true);
    this.worldPos(this.c);
    _v.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    const yawW = Math.atan2(_v.x, _v.z);
    this.play('dead', 0.06);
    if (wasTrapped) { this.lieDead('bowl', yawW); return; }
    this.state = 'deadFall';
    if (wasAttached) this.vel.set(0, 0, 0);
    this.vel.addScaledVector(hitDir || _w.set(0, -1, 0), 1.2);
    this.spin.set(rand(-4, 4), rand(-3, 3), rand(-4, 4));
  }

  // queda tumbado sobre lo que haya debajo (el clip 'dead' ya lo pone de lado, con
  // el origen en el apoyo): fondo de la cubeta, encimera/tapa o suelo
  lieDead(where, yawW) {
    this.state = 'dead';
    const B = this.basin;
    if (where === 'bowl') {
      const l = B.toLocal(this.c, _v), P = B.P, z = l.z - P.cz;
      const rho = Math.hypot(l.x / (P.bx - 0.025), z / (P.bz - 0.025));
      if (rho > 1) { l.x /= rho; l.z = P.cz + z / rho; }
      l.y = P.y0;
      B.toWorld(l, this.root.position);
    } else if (where === 'deck') {
      this.root.position.set(this.c.x, this.c.y - BODY_R, this.c.z);
    } else {
      this.root.position.set(this.c.x, 0, this.c.z);
    }
    this.root.quaternion.setFromAxisAngle(UP, yawW);
    this.play('dead', 0.05);
  }

  st_dead() {}

  // ------------------------------------------------------------------ capas procedurales
  procedural(dt) {
    if (this.state === 'dead' || this.state === 'deadFall' || this.state === 'hidden') return;
    // mirada hacia la mano
    if (this.look.w > 0.01 && this.bones.head && this.state === 'trapped') {
      const head = this.bones.head;
      const hp = head.getWorldPosition(_v);
      const want = _w.subVectors(this.look.target, hp).normalize();
      head.getWorldQuaternion(_q);
      const cur = _u.copy(this.headFwd).applyQuaternion(_q);
      const ang = cur.angleTo(want);
      if (ang > 1e-3) {
        _q2.setFromUnitVectors(cur, want);
        _q3.copy(ID).slerp(_q2, Math.min(1, 0.75 / ang) * this.look.w);
        head.parent.getWorldQuaternion(_q2).invert();
        head.quaternion.copy(_q2.multiply(_q3).multiply(_q));
        head.updateMatrixWorld(true);
      }
    }
    // orejas: algún movimiento suelto, rápido
    this.earCool -= dt;
    if (this.earCool <= 0) {
      const e = this.ears[Math.random() < 0.5 ? 0 : 1];
      if (e.bone) { e.t = 0; e.amp = rand(0.2, 0.45) * (Math.random() < 0.5 ? -1 : 1); }
      this.earCool = this.task?.kind === 'alert' ? rand(0.3, 0.9) : rand(1.2, 4);
    }
    for (const e of this.ears) {
      if (!e.bone || e.t > 0.6) continue;
      e.t += dt;
      const a = e.amp * Math.sin(Math.min(1, e.t / 0.06) * Math.PI * 0.5) * Math.exp(-e.t * 7);
      e.bone.quaternion.multiply(_q.setFromAxisAngle(e.axis, a));
    }
  }

  // ------------------------------------------------------------------ sonido de las uñas
  clawSounds(dt) {
    const B = this.basin, sfx = this.sfx();
    if (!sfx) return;
    for (let k = 0; k < CLAWS.length; k++) {
      const b = this.bones[CLAWS[k]];
      if (!b) continue;
      const s = this.claws[k];
      const p = b.getWorldPosition(_v);
      const vel = _w.subVectors(p, s.prev).divideScalar(Math.max(dt, 1e-3));
      s.prev.copy(p);
      s.cool -= dt;
      const l = B.toLocal(p, _u);
      if (!B.inBowl(l)) { s.on = false; continue; }
      const d = B.surface(l, _n);
      if (d < 0.0045) {
        B.dirToWorld(_n, _t);
        const vn = vel.dot(_t);
        const tang = vel.addScaledVector(_t, -vn).length();
        if (!s.on) { s.on = true; s.t = 0; if (Math.random() < 0.6) sfx.tick(p, clamp(-vn / 0.3, 0.15, 0.7)); }
        s.t += dt;
        // un raspado al empezar a resbalar la uña y, si sigue, alguno más (no todos: varía)
        if (tang > 0.05 && s.cool <= 0) {
          if (s.t < 0.05 || Math.random() < 0.55) sfx.scrape(p, clamp(tang / 0.5, 0.15, 0.85), clamp(0.22 - tang * 0.15, 0.08, 0.3));
          s.cool = rand(0.22, 0.38);
        }
      } else s.on = false;
    }
  }

  // ------------------------------------------------------------------ la llave inglesa
  wrenchCheck() {
    const w = this.getWrench?.();
    if (!w || !w.active || this.state === 'hidden' || this.hitCool > 0) return;
    const a = (this.bones.hips || this.root).getWorldPosition(_v);
    const b = (this.bones.head || this.root).getWorldPosition(_w);
    const p = w.headPos;
    const ab = _u.subVectors(b, a), t = clamp(_t.subVectors(p, a).dot(ab) / Math.max(ab.lengthSq(), 1e-8), 0, 1);
    const q = _n.copy(a).addScaledVector(ab, t);
    const gap = p.distanceTo(q) - (w.radius + BODY_R);
    if (gap > 0) return;
    const dir = _t.subVectors(q, p).normalize();
    const approach = _u.subVectors(w.headVel, this.vel).dot(dir);
    const T = TUNING.mouse;
    if (this.state === 'dead' || this.state === 'deadFall') return;
    if (approach > T.killSpeed) {
      this.sfx()?.wrenchHit?.(q, clamp(approach / 3, 0.4, 1));
      w.onHit?.(approach);
      this.hitCool = 0.3;
      this.kill(dir.clone());
      return;
    }
    // golpecito o la llave apoyada: chilla y se aparta (sin morir)
    this.hitCool = 0.6;
    if (this.squeakCool <= 0) { this.sfx()?.squeak?.(q, approach > T.nudgeSpeed ? 0.8 : 0.4); this.squeakCool = 1; }
    if (this.state === 'trapped') {
      const dl = this.basin.toLocal(p, _v);
      const away = Math.atan2(this.posL.x - dl.x, this.posL.z - dl.z);
      const target = this.basin.bottomPoint(away, 0.035);
      this.task = { kind: 'wander', t: 0, target, yaw: away };
      this.fear = Math.max(this.fear, 3);
    }
  }
}
const B2 = new THREE.Vector3();
