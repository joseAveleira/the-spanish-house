// Llave inglesa: se coge por el mango y sirve de arma (golpes al ratón del baño).
import * as THREE from 'three';
import { Grabbable } from './grabbable.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();

// Llave inglesa: se coge como un martillo y sirve de arma. Sigue la cabeza (posición
// y velocidad) para los golpes; en pantalla, clic = golpe hacia donde apuntas y clic
// derecho = apoyarla despacio (no mata).
//   headLocal: centro de la cabeza en coordenadas del objeto; radius: radio de la cabeza
//   aim(): punto al que apuntar en pantalla (o null)  ·  porcelain(p, r): empuje si choca
export class Wrench extends Grabbable {
  constructor(opts) {
    super({ ...opts, upright: false, sound: 'metal' });
    this.headLocal = opts.headLocal || new THREE.Vector3(0, 0, -0.18);
    this.headRadius = opts.headRadius || 0.035;
    this.aim = opts.aim || (() => null);
    this.porcelain = opts.porcelain || null;
    this.headPos = new THREE.Vector3();
    this.headVel = new THREE.Vector3();
    this.prevHead = null;
    this.strike = null; // animación del golpe en pantalla
    this.clinkCool = 0;
  }

  get active() { return !!this.held || this.falling || !!this.strike; }

  toolHead(out) { return this.object.localToWorld(out.copy(this.headLocal)); }

  onGrab(h, plan) {
    super.onGrab(h, plan);
    if (!plan) { // sin modelo de mano: agarre de martillo, el mango atraviesa el puño
      this.object.position.set(0, 0.015, 0.055);
      this.object.quaternion.identity();
    }
    this.prevHead = null;
  }

  onUse(sys) {
    super.onUse(sys);
    if (sys.desktopHeld === this) { // en pantalla: delante, con la cabeza hacia arriba
      this.object.position.set(0.02, 0.02, 0.05);
      this.object.rotation.set(0.6, 0.15, 0);
      this.rest = { p: this.object.position.clone(), q: this.object.quaternion.clone() };
    }
  }

  // clic en pantalla: golpe (rápido) o, con soft = true, apoyarla despacio
  onAttack(sys, soft = false) {
    if (sys.desktopHeld !== this || this.strike) return;
    const target = this.aim();
    if (!target) return;
    this.strike = { t: 0, soft, target: target.clone(), dIn: soft ? 0.9 : 0.12, hold: soft ? 0.6 : 0.05, dOut: 0.3 };
  }

  update(dt, t) {
    super.update(dt, t); // (al caer se vuelca sola sobre una cara: grabbable.js)
    this.clinkCool -= dt;
    if (this.strike) this.updateStrike(dt);
    // cabeza: posición y velocidad
    this.object.updateWorldMatrix(true, false);
    this.toolHead(this.headPos);
    if (this.prevHead && dt > 0) {
      const k = Math.min(1, dt * 30);
      _v.subVectors(this.headPos, this.prevHead).divideScalar(dt);
      this.headVel.lerp(_v, k);
    } else this.headVel.set(0, 0, 0);
    this.prevHead = (this.prevHead || new THREE.Vector3()).copy(this.headPos);
    // contra la porcelana: tintineo
    if (this.porcelain && this.active) {
      const push = this.porcelain(this.headPos, this.headRadius);
      if (push && push.lengthSq() > 1e-7 && this.clinkCool <= 0) {
        const sp = this.headVel.length();
        if (sp > 0.35) { this.audio?.bath?.wrenchPorcelain?.(this.headPos, Math.min(1, sp / 3)); this.clinkCool = 0.25; }
      }
    }
  }

  updateStrike(dt) {
    const s = this.strike, o = this.object, R = this.rest;
    if (!R) { this.strike = null; return; }
    s.t += dt;
    const parent = o.parent;
    // dónde debe ir el origen para que la cabeza toque el objetivo
    const qHit = _q.setFromEuler(new THREE.Euler(s.soft ? -0.2 : -0.9, 0.1, 0));
    const tgt = parent.worldToLocal(_w.copy(s.target));
    const hit = tgt.sub(_v.copy(this.headLocal).applyQuaternion(qHit));
    let u;
    if (s.t < s.dIn) u = s.soft ? s.t / s.dIn : Math.pow(s.t / s.dIn, 2);
    else if (s.t < s.dIn + s.hold) u = 1;
    else u = Math.max(0, 1 - (s.t - s.dIn - s.hold) / s.dOut);
    o.position.copy(R.p).lerp(hit, u);
    o.quaternion.copy(R.q).slerp(qHit, u);
    if (s.t > s.dIn + s.hold + s.dOut) { o.position.copy(R.p); o.quaternion.copy(R.q); this.strike = null; }
  }

  landFx(speed) {
    if (speed < 0.3) return;
    this.audio?.bath?.wrenchFloor?.(this.object.getWorldPosition(_w), Math.min(1, speed / 4));
  }
}
