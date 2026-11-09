// Pieza que se encaja (un pomo, una llave…).
//   · Puede empezar clavada en algún sitio (stuck): se saca tirando despacio a lo largo de su
//     eje; la mano se queda en ella y la nota rozar. Si das un tirón, se te escurre.
//   · Suelta (loose) se coge y se lleva como cualquier objeto (viene a la mano).
//   · Al acercar la punta a su agujero (sockets) bien alineada, el agujero la atrapa; se mete
//     empujando (seating) hasta que asienta con un golpe seco (seated).
//   · Ya puesta, se gira con la muñeca (con muescas que se notan; onTwist en cada paso) y al
//     llegar al tope suelta el pestillo (onLatch). locked = ya no la gira la mano (la mueve
//     otro: el puzle, que puede poner angle y llamar a place()).
// Todo es local a sus nodos (una pared, una puerta que se mueve…). En pantalla (tecla E) lo
// mismo, animado. Las piezas que van en sockets necesitan this.sys (InteractionSystem.add).
import * as THREE from 'three';
import { TUNING } from '../../tuning.js';
import { Grabbable } from './grabbable.js';
import { drivePos, clamp } from './base.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _m = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _qa = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3();
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Insertable extends Grabbable {
  // axis: eje de la pieza en sus coordenadas, hacia fuera (de la punta a la mano)
  // tip: la punta que entra primero · depth: lo que entra hasta asentar
  // stuck: { node, mouth, normal, depth, crumbs }: clavada en node (mouth = boca del agujero,
  //   normal = hacia fuera, depth = lo que tiene dentro, crumbs = false: sin migas de yeso)
  // sockets: [{ node, mouth, normal, depth, accept() }]
  constructor(opts) {
    super({ ...opts, upright: opts.upright ?? false });
    const { axis = [0, 0, 1], tip, stuck = null, sockets = [] } = opts;
    this.axisL = new THREE.Vector3(...axis).normalize();
    this.tipL = tip.clone();
    this.tipLen = Math.abs(this.tipL.dot(this.axisL)); // de la base a la punta
    this.sockets = sockets;
    this.cb = { onFree: opts.onFree, onCapture: opts.onCapture, onSeat: opts.onSeat, onLatch: opts.onLatch, onSlip: opts.onSlip, onTryLocked: opts.onTryLocked, onTwist: opts.onTwist, onGrabStuck: opts.onGrabStuck };
    this.state = 'loose';
    this.hole = null; // { node, mouth, normal, depth } donde está ahora (clavada o metida)
    this.inside = 0; // lo que tiene dentro del agujero (m)
    this.angle = 0; // giro ya puesta (rad)
    this.baseQ = new THREE.Quaternion(); // orientación en el agujero sin girar (local del nodo)
    this.slips = 0;
    this.latched = false;
    this.locked = false; // puesta pero ya no gira (tras abrir)
    this.anim = null; // animación de pantalla
    this.tick = 0; // vibración/sonido mientras roza
    this.fr = null; // roce (sonido continuo)
    if (stuck) {
      this.state = 'stuck';
      this.hole = stuck;
      this.inside = stuck.depth;
      stuck.node.updateWorldMatrix(true, false);
      const qn = stuck.node.getWorldQuaternion(_q).invert();
      this.object.updateWorldMatrix(true, false);
      // orientación: el eje de la pieza a lo largo de la normal del agujero (conserva el giro)
      const cur = this.object.getWorldQuaternion(_q2);
      const nW = _n.copy(stuck.normal).transformDirection(stuck.node.matrixWorld);
      const axW = _a.copy(this.axisL).applyQuaternion(cur);
      this.baseQ.copy(qn).multiply(_qa.setFromUnitVectors(axW, nW).multiply(cur));
      stuck.node.attach(this.object);
      this.place();
    }
  }

  // lo que se coge suelto viene a la mano; clavado, metido o puesto, la mano va a él
  get attachMode() { return this.state === 'loose' ? 'object' : 'hand'; }
  set attachMode(v) { /* lo decide el estado */ }

  // su sitio bueno (adonde vuelve si cae donde no se alcanza) solo es donde estuvo suelta y quieta:
  // ni clavada, ni en su agujero, ni al salir de él en la mano (fresh)
  canKeep() { return this.state === 'loose' && !this.fresh && super.canKeep(); }

  // ------------------------------------------------------------------ colocación
  // pieza en su agujero: base en boca + normal·(punta − dentro), girada this.angle
  place() {
    const H = this.hole, o = this.object;
    o.position.copy(H.normal).multiplyScalar(this.tipLen - this.inside).add(H.mouth);
    o.quaternion.copy(this.baseQ).multiply(_q.setFromAxisAngle(this.axisL, this.angle));
  }

  // mundo: boca y normal de un agujero
  holeWorld(H, mouth, normal) {
    H.node.updateWorldMatrix(true, false);
    mouth.copy(H.mouth).applyMatrix4(H.node.matrixWorld);
    normal.copy(H.normal).transformDirection(H.node.matrixWorld);
  }

  tipWorld(out) {
    this.object.updateWorldMatrix(true, false);
    return out.copy(this.tipL).applyMatrix4(this.object.matrixWorld);
  }

  axisWorld(out) {
    return out.copy(this.axisL).applyQuaternion(this.object.getWorldQuaternion(_q2));
  }

  // giro de la mano alrededor de un eje (mundo): ángulo de un eje de la mano proyectado
  handRoll(h, axisW) {
    const q = h.quaternion;
    const ref = this.rollRef || 'y';
    const r = (ref === 'y' ? _v.set(0, 1, 0) : _v.set(0, 0, 1)).applyQuaternion(q);
    r.addScaledVector(axisW, -r.dot(axisW));
    // base del plano perpendicular al eje
    const u = Math.abs(axisW.y) < 0.9 ? _a.set(0, 1, 0) : _a.set(1, 0, 0);
    u.addScaledVector(axisW, -u.dot(axisW)).normalize();
    const v = _b.crossVectors(axisW, u);
    return Math.atan2(r.dot(v), r.dot(u));
  }

  // ------------------------------------------------------------------ estados
  // de clavada a suelta (sale en la mano si la llevaba alguien)
  free(h) {
    this.state = 'loose';
    this.stopRub();
    this.home.attach(this.object);
    this.hole = null;
    this.cb.onFree?.(this, h);
    this.fresh = true;
    if (h && this.sys) this.sys.regrab(h);
    this.fresh = false;
  }

  capture(S, h) {
    // de suelta a metida: el agujero la atrapa alineada (conserva su giro)
    this.state = 'seating';
    this.hole = S;
    this.inside = 0;
    this.angle = 0;
    S.node.updateWorldMatrix(true, false);
    const qn = S.node.getWorldQuaternion(_q).invert();
    const cur = this.object.getWorldQuaternion(_q2);
    this.holeWorld(S, _m, _n);
    const axW = _a.copy(this.axisL).applyQuaternion(cur);
    this.baseQ.copy(qn).multiply(_qa.setFromUnitVectors(axW, _n).multiply(cur));
    S.node.attach(this.object);
    this.snap = null;
    this.falling = false;
    this.place();
    this.audio?.sfx?.latchClick?.(_m, { gain: 0.25 });
    this.cb.onCapture?.(this, S, h);
    if (h && this.sys) this.sys.regrab(h);
  }

  uncapture(h) {
    this.noCap = this.hole; // no vuelve a atraparla hasta que la punta se aleje un poco
    this.state = 'loose';
    this.stopRub();
    this.home.attach(this.object);
    this.hole = null;
    this.fresh = true;
    if (h && this.sys) this.sys.regrab(h);
    this.fresh = false;
  }

  seat(h) {
    this.state = 'seated';
    this.inside = this.hole.depth;
    this.angle = 0;
    this.place();
    this.stopRub();
    const p = this.object.getWorldPosition(_v);
    this.audio?.sfx?.latchClick?.(p, { gain: 0.7 });
    this.audio?.thud?.(p, 0.12);
    h?.haptic(0.6, 45);
    if (h) this.beginTwist(h); // la mano sigue en el pomo: desde aquí se gira
    this.cb.onSeat?.(this, h);
  }

  // referencia del giro: con qué eje de la mano se mide (el que quede más de través al agujero)
  beginTwist(h) {
    this.holeWorld(this.hole, _m, _n);
    const y = _v.set(0, 1, 0).applyQuaternion(h.quaternion), z = _w.set(0, 0, 1).applyQuaternion(h.quaternion);
    this.rollRef = Math.abs(y.dot(_n)) < Math.abs(z.dot(_n)) ? 'y' : 'z';
    this.r0 = this.handRoll(h, _n);
    this.a0 = this.angle;
    this.detent = Math.round(this.angle / DETENT);
  }

  startRub(p) {
    if (!this.fr) this.fr = this.audio?.sfx?.drawerFriction?.(p, { gain: 0.5 });
  }

  stopRub() {
    this.fr?.stop();
    this.fr = null;
  }

  // ------------------------------------------------------------------ VR
  onGrab(h, plan) {
    if (this.state === 'loose') { super.onGrab(h, plan); return; }
    this.g0 = drivePos(h).clone();
    this.v0 = this.inside;
    this.tick = 0;
    if (this.state === 'seated') {
      this.beginTwist(h);
      if (this.locked || this.latched) this.cb.onTryLocked?.(this, h);
    } else {
      h.haptic(0.12, 18); // la nota: algo duro que cede un poco
      if (this.state === 'stuck') this.cb.onGrabStuck?.(this, h);
    }
  }

  onHold(h, dt) {
    const T = TUNING.insert;
    if (this.state === 'loose') {
      super.onHold(h, dt);
      // ¿la punta junto a la boca de un agujero, bien alineada? → la atrapa
      for (const S of this.sockets) {
        if (S.accept && !S.accept(this)) continue;
        this.holeWorld(S, _m, _n);
        const tip = this.tipWorld(_v);
        if (this.noCap === S) { if (tip.distanceTo(_m) > T.captureRadius * 1.6) this.noCap = null; else continue; }
        if (tip.distanceTo(_m) > T.captureRadius) continue;
        const ax = this.axisWorld(_w);
        if (ax.dot(_n) < Math.cos(THREE.MathUtils.degToRad(T.captureAngle))) continue;
        this.capture(S, h);
        return;
      }
      return;
    }
    this.holeWorld(this.hole, _m, _n);
    const d = _v.subVectors(drivePos(h), this.g0).dot(_n); // + hacia fuera
    if (this.state === 'stuck') {
      // sacar: sigue a la mano despacio; si la mano se adelanta mucho, se escurre
      const want = clamp(this.v0 - d, 0, this.hole.depth);
      const lag = this.inside - want; // lo que la mano va por delante (m)
      if (lag > T.slipLag) { this.slip(h, _m); return; }
      const step = clamp(this.inside - want, -T.pullSpeed * dt, T.pullSpeed * dt);
      const prev = this.inside;
      this.inside -= step;
      this.rub(h, Math.abs(this.inside - prev) / Math.max(dt, 1e-3), dt, _m, this.hole.crumbs !== false);
      this.place();
      if (this.inside <= 0.0005) this.free(h);
      return;
    }
    if (this.state === 'seating') {
      // meter: empujando hacia dentro; si tiras hacia fuera, sale
      const want = this.v0 - d;
      if (want < -T.releaseOut) { this.uncapture(h); return; }
      const step = clamp(want - this.inside, -T.insertSpeed * dt, T.insertSpeed * dt);
      const prev = this.inside;
      this.inside = clamp(this.inside + step, 0, this.hole.depth);
      this.rub(h, Math.abs(this.inside - prev) / Math.max(dt, 1e-3), dt, _m, false);
      this.place();
      if (this.inside >= this.hole.depth - 0.0008) this.seat(h);
      return;
    }
    if (this.state === 'seated') {
      if (this.locked) return;
      const r = this.handRoll(h, _n);
      const max = THREE.MathUtils.degToRad(T.maxTwist);
      this.angle = clamp(this.a0 + wrap(r - this.r0) * (this.hole.twistSign || 1), -max, max);
      this.place();
      // muescas: un toque cada pocos grados
      const k = Math.round(this.angle / DETENT);
      if (k !== this.detent) { this.detent = k; h.haptic(0.07, 9); }
      this.cb.onTwist?.(this, this.angle, h);
      if (this.locked) return; // (se la ha quedado otro: el puzle)
      if (!this.latched && Math.abs(this.angle) >= THREE.MathUtils.degToRad(T.latchAngle)) {
        this.latched = true;
        this.cb.onLatch?.(this, h);
      }
    }
  }

  // roce al sacar o meter: vibración y ruido según la velocidad, migas de yeso al sacar
  rub(h, speed, dt, p, crumbs) {
    this.tick -= dt;
    if (speed > 0.004) {
      this.startRub(p);
      this.fr?.setSpeed(Math.min(0.6, speed * 2.5));
      if (this.tick <= 0) {
        h?.haptic(Math.min(0.32, 0.05 + speed * 1.6), 14);
        this.tick = 0.055;
        if (crumbs && Math.random() < 0.35) {
          this.fx?.plasterFlakes?.({ position: p, count: 1 });
          if (Math.random() < 0.4) this.audio?.sfx?.plasterTick?.(p, { gain: 0.15 });
        }
      }
    } else this.fr?.setSpeed(0);
  }

  slip(h, p) {
    this.slips++;
    this.stopRub();
    h.haptic(0.45, 40);
    if (this.hole?.crumbs !== false) {
      this.audio?.sfx?.plasterTick?.(p, { gain: 0.35 });
      this.fx?.plasterFlakes?.({ position: p, count: 3 });
    } else this.audio?.sfx?.latchClick?.(p, { gain: 0.3 }); // (en una roseta: un clic de metal)
    this.cb.onSlip?.(this, h);
    this.sys?.release(h);
  }

  onRelease(h) {
    this.stopRub();
    if (this.state === 'loose') { super.onRelease(h); return; }
    if (this.state === 'seating' && this.inside < this.hole.depth * 0.3) {
      // poco metida: se sale y cae
      this.state = 'loose';
      this.home.attach(this.object);
      this.hole = null;
      super.onRelease(h);
    }
    // puesta: vuelve sola a su sitio (muelle del pestillo)
  }

  // ------------------------------------------------------------------ pantalla
  // el agujero que tienes a mano (cabeza cerca, mirando hacia él)
  nearSocket(sys) {
    const head = sys.player?.head, view = sys.player?.viewDir;
    if (!head) return null;
    for (const S of this.sockets) {
      if (S.accept && !S.accept(this)) continue;
      this.holeWorld(S, _m, _n);
      const d = _m.distanceTo(head);
      if (d > 1.5) continue;
      if (view && _v.subVectors(_m, head).normalize().dot(view) < 0.75) continue;
      return S;
    }
    return null;
  }

  desktopHint(sys) {
    return sys.desktopHeld === this && this.nearSocket(sys) ? `E: ${this.socketLabel || 'encajarlo'}` : null;
  }

  onUse(sys) {
    if (this.anim) return;
    if (this.state === 'stuck') { this.cb.onGrabStuck?.(this, null); this.anim = { kind: 'pull', t: 0, sys }; return; }
    if (this.state === 'loose' && sys.desktopHeld === this) {
      const S = this.nearSocket(sys);
      if (S) { this.anim = { kind: 'insert', t: 0, sys, S }; return; }
    }
    if (this.state === 'seating') { this.anim = { kind: 'insert', t: 0, sys, S: this.hole, started: true }; return; } // (a medio meter: lo termina)
    if (this.state === 'seated' && !this.locked) { this.anim = { kind: 'twist', t: 0, sys }; return; }
    if (this.state === 'loose') super.onUse(sys);
  }

  // ------------------------------------------------------------------ cada fotograma
  update(dt, t) {
    super.update(dt, t);
    if (this.anim && this.sys?.playing !== false) this.animate(dt); // (en pausa, quieta)
    // puesta y suelta: el pomo vuelve a su sitio poco a poco
    if (this.state === 'seated' && !this.held && !this.anim && Math.abs(this.angle) > 1e-4 && !this.locked) {
      this.angle *= Math.exp(-dt * 10);
      if (Math.abs(this.angle) < 0.002) this.angle = 0;
      this.place();
    }
  }

  animate(dt) {
    const a = this.anim, T = TUNING.insert;
    a.t += dt;
    if (a.kind === 'pull') {
      // sacarla con cuidado: sale poco a poco y viene a la mano de pantalla
      this.holeWorld(this.hole, _m, _n);
      this.inside = Math.max(0, this.inside - dt * T.pullSpeed * 0.8);
      this.rub(null, T.pullSpeed * 0.8, dt, _m, this.hole.crumbs !== false);
      this.place();
      if (this.inside <= 0) {
        this.anim = null;
        this.free(null);
        this.fresh = true; // (recién sacada: su sitio bueno no es el agujero)
        Grabbable.prototype.onUse.call(this, a.sys); // a la mano de pantalla
        this.fresh = false;
      }
      return;
    }
    if (a.kind === 'insert') {
      // de la mano al agujero, dentro y girarla
      if (!a.started) {
        a.started = true;
        a.sys.desktopHeld = null;
        this.held = null;
        this.capture(a.S, null);
      }
      if (this.state === 'seating') {
        this.holeWorld(this.hole, _m, _n);
        this.inside = Math.min(this.hole.depth, this.inside + dt * T.insertSpeed * 0.6);
        this.rub(null, T.insertSpeed * 0.6, dt, _m, false);
        this.place();
        if (this.inside >= this.hole.depth) { this.seat(null); a.kind = 'twist'; a.t = -0.35; }
      }
      return;
    }
    if (a.kind === 'twist') {
      if (a.t < 0) return; // una pausa antes de girarla
      const lat = THREE.MathUtils.degToRad(T.latchAngle);
      this.angle = Math.min(lat, this.angle + dt * 1.3);
      this.place();
      this.cb.onTwist?.(this, this.angle, null);
      if (this.anim !== a) return; // (se la ha quedado otro: el puzle)
      if (this.angle >= lat) {
        this.anim = null;
        if (!this.latched) { this.latched = true; this.cb.onLatch?.(this, null); }
      }
    }
  }

  // el brillo de ayuda: la boca del agujero, cuanto más cerca la punta, más
  glowTarget(h, out) {
    if (this.state !== 'loose') return 0;
    let best = 0;
    for (const S of this.sockets) {
      if (S.accept && !S.accept(this)) continue;
      this.holeWorld(S, _m, _n);
      const d = this.tipWorld(_v).distanceTo(_m);
      const k = 1 - d / TUNING.insert.glowRadius;
      if (k > best) { best = k; out.copy(_m); }
    }
    return best;
  }
}
const DETENT = THREE.MathUtils.degToRad(15);
