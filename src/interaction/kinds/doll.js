// La muñeca de porcelana. Se coge como cualquier cosa, pero al soltarla se queda como la dejas:
// sentada, boca arriba o BOCA ABAJO (lo que cuenta en el dormitorio: boca abajo no ve; ver
// world/house/rosary.js). Cae sin dar vueltas, da un bote corto si cae de alto y se vuelca hasta su
// postura sobre lo que toca. En pantalla, R le da la vuelta mientras la llevas.
//
// Lo de la postura sale de hacia dónde mira la cara (+Z del modelo) y hacia dónde apunta la
// coronilla (+Y) en el momento de soltarla. Un guion (el ataque) puede moverla a mano: frozen.
import * as THREE from 'three';
import { TUNING } from '../../tuning.js';
import { Grabbable } from './grabbable.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _box = new THREE.Box3();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);

export class Doll extends Grabbable {
  // sitTilt: lo recostada que se sienta (rad, X); proneTilt: boca abajo, apoyada en la cara y las
  // rodillas (las piernas, rígidas, le quedan debajo); supineTilt: boca arriba, piernas al aire
  constructor({ sitTilt = 0, proneTilt = 2.02, supineTilt = -1.5, ...opts }) {
    super({ ...opts, upright: true });
    this.sitTilt = sitTilt;
    this.proneTilt = proneTilt;
    this.supineTilt = supineTilt;
    this.pose = 'sit';
    this.landPose = null; // la postura decidida al soltarla
    this.frozen = false;
    this.dFlip = false; // en pantalla: la llevas boca abajo
    this.ph.lo = Infinity; // su punto más bajo en el fotograma anterior (para no atravesar nada)
    this.ph.g = 0; // el suelo donde se vuelca
  }

  // hacia dónde mira la cara y hacia dónde apunta la coronilla (mundo)
  faceDir(out = new THREE.Vector3()) { this.object.getWorldQuaternion(_q); return out.set(0, 0, 1).applyQuaternion(_q); }
  headDir(out = new THREE.Vector3()) { this.object.getWorldQuaternion(_q); return out.set(0, 1, 0).applyQuaternion(_q); }
  faceDown(limit = -0.55) { return this.faceDir(_v).y < limit; }

  // la postura en la que se queda según cómo la sueltas: cara abajo, cara arriba o, si no, sentada
  // (mirando hacia donde miraba)
  restPose() {
    const f = this.faceDir(_v), h = this.headDir(_w);
    if (f.y < -0.45) return { pose: 'prone', yaw: Math.atan2(h.x, h.z) };
    if (f.y > 0.6) return { pose: 'supine', yaw: Math.atan2(-h.x, -h.z) };
    return { pose: 'sit', yaw: Math.atan2(f.x, f.z) };
  }

  // el giro de esa postura → out
  poseQ(pose, yaw, out) {
    const tilt = pose === 'prone' ? this.proneTilt : pose === 'supine' ? this.supineTilt : this.sitTilt;
    return out.setFromAxisAngle(AY, yaw).multiply(_q2.setFromAxisAngle(AX, tilt));
  }

  // la pone en esa postura (orientación; la altura, con rest)
  setPose(pose, yaw) {
    this.poseQ(pose, yaw, this.object.quaternion);
    this.pose = pose;
  }

  // apoyada por su punto más bajo a la altura 'ground' (su padre es la casa: coordenadas de mundo)
  rest(ground) {
    const o = this.object;
    o.updateMatrixWorld(true);
    _box.setFromObject(o);
    o.position.y += ground - _box.min.y;
    o.updateMatrixWorld(true);
  }

  // colocada de golpe (su sitio en la cama, o donde la deje un guion)
  placeAt(pos, pose, yaw, ground = pos.y) {
    this.falling = false;
    this.ph.mode = null;
    this.stopRescue();
    this.vel.set(0, 0, 0);
    this.home.attach(this.object);
    this.object.position.copy(pos);
    this.setPose(pose, yaw);
    this.rest(ground);
  }

  onGrab(h, plan) {
    this.landPose = null;
    super.onGrab(h, plan);
  }

  onRelease(h) {
    this.landPose = this.restPose(); // (según cómo la llevabas al soltarla)
    super.onRelease(h);
    this.spin.set(0, 0, 0); // cae como la sueltas
  }

  // cae sin dar vueltas (lo de dejarla con cuidado sale solo: cae unos cm, no bota y se acomoda)
  released() {
    const P = this.ph;
    P.mode = 'fly';
    P.t = 0;
    P.snd = -9;
    P.kicks = 0;
    // (el primer fotograma, solo superficies por debajo de su cabeza: la del colchón en que la hundes
    // sí, la del techo del armario si la sueltas en su balda, no)
    this.object.updateMatrixWorld(true);
    _box.setFromObject(this.object);
    P.lo = _box.max.y;
    this.landPose = this.landPose || this.restPose();
  }

  // en pantalla: E la coge (delante, mirándote) y la suelta; R le da la vuelta
  onUse(sys) {
    const dropping = sys.desktopHeld === this;
    if (!dropping && sys.desktopHeld) return;
    if (dropping) {
      this.landPose = this.restPose();
      if (this.dFlip) this.landPose.pose = 'prone'; // (la llevabas boca abajo: así cae, mires donde mires)
      this.dFlip = false;
      super.onUse(sys);
      this.spin.set(0, 0, 0);
      return;
    }
    this.dFlip = false;
    super.onUse(sys);
    this.object.quaternion.identity(); // la cara hacia ti
  }
  onKey(code) {
    if (code !== 'KeyR' || !this.held || this.held.side !== 'desktop') return false;
    this.dFlip = !this.dFlip;
    if (this.dFlip) this.holdFaceDown();
    else this.object.quaternion.identity(); // mirándote
    return true;
  }
  desktopHint() { return this.dFlip ? 'E: soltar (boca abajo) · R: darle la vuelta' : 'E: soltar · R: ponerla boca abajo'; }

  // en pantalla, boca abajo de verdad (la cara al suelo y la coronilla hacia delante), aunque la
  // cámara mire arriba o abajo: el punto donde va está pegado a la cámara
  holdFaceDown() {
    const o = this.object, parent = o.parent;
    if (!parent) return;
    parent.getWorldQuaternion(_q);
    _v.set(0, 0, -1).applyQuaternion(_q).setY(0);
    if (_v.lengthSq() < 1e-6) _v.set(0, 0, -1);
    _q2.setFromAxisAngle(AY, Math.atan2(_v.x, _v.z)).multiply(_q3.setFromAxisAngle(AX, Math.PI / 2));
    o.quaternion.copy(_q.invert()).multiply(_q2);
  }

  update(dt) {
    if (this.dFlip && this.held?.side === 'desktop') this.holdFaceDown();
    this.keepTrack(dt);
    if (!this.falling) { this.ph.mode = null; return; }
    if (this.frozen) return;
    if (!this.ph.mode) this.released(); // (un guion la ha soltado: vel y landPose ya puestos)
    if (this.ph.mode === 'pose') this.runPose(dt);
    else this.fly(dt);
  }

  fly(dt) {
    const P = this.ph, o = this.object, T = TUNING.physics;
    this.vel.y -= T.gravity * dt;
    o.position.addScaledVector(this.vel, dt);
    // las paredes: rebota en ellas (ni las atraviesa ni salta a otro sitio)
    _v.copy(o.position);
    this.world?.clampInside?.(o.position);
    _w.subVectors(o.position, _v).setY(0);
    if (_w.lengthSq() > 1e-10) {
      _w.normalize();
      const vn = this.vel.dot(_w);
      if (vn < 0) this.vel.addScaledVector(_w, -1.3 * vn);
    }
    o.updateMatrixWorld(true);
    _box.setFromObject(o);
    const lo = _box.min.y;
    const ground = this.world?.supportAt?.(o.position.x, o.position.z, Math.max(lo, P.lo) + 0.01) ?? 0;
    P.lo = lo;
    if (lo > ground) return;
    o.position.y += ground - lo;
    const speed = -this.vel.y;
    if (speed > T.soundMin) this.landFx(speed);
    // de porcelana y trapo: un bote corto si cae de alto; luego se vuelca a su postura
    if (speed > 1.2 && P.kicks < 2) {
      P.kicks++;
      this.vel.set(this.vel.x * 0.5, speed * 0.16, this.vel.z * 0.5);
      return;
    }
    this.beginPose(ground);
  }

  // de como ha caído a su postura: se vuelca sobre lo que toca (resbalando un poco)
  beginPose(ground) {
    const P = this.ph;
    const lp = this.landPose || this.restPose();
    this.landPose = lp;
    P.q0.copy(this.object.quaternion);
    this.poseQ(lp.pose, lp.yaw, P.q1);
    P.dur = 0.14 + P.q0.angleTo(P.q1) * 0.16;
    P.st = 0;
    P.g = ground;
    P.mode = 'pose';
    this.vel.set(this.vel.x * 0.4, 0, this.vel.z * 0.4);
  }

  runPose(dt) {
    const P = this.ph, o = this.object;
    P.st += dt;
    const u = Math.min(1, P.st / P.dur), k = u * u * (3 - 2 * u);
    o.quaternion.slerpQuaternions(P.q0, P.q1, k);
    o.position.x += this.vel.x * dt;
    o.position.z += this.vel.z * dt;
    this.vel.multiplyScalar(Math.exp(-dt * 9));
    this.world?.clampInside?.(o.position);
    this.rest(P.g);
    if (u < 1) return;
    const lp = this.landPose;
    this.setPose(lp.pose, lp.yaw);
    this.rest(P.g);
    this.landPose = null;
    this.finishRest();
  }
}
