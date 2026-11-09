// La escopeta: se coge con una mano y viene a la mano apuntando hacia donde apunta el mando; el
// gatillo dispara (un cañón y luego el otro: dos tiros y se acabó). En pantalla, E la coge (y la
// suelta) y el clic dispara hacia el centro de la vista.
// Si llevas los cartuchos (canGetShells()), al cogerla se abre, entran los dos y se cierra sola
// (tryLoad()). Vacía y sin ellos, al cogerla se abre igual y se queda un momento abierta: las dos
// recámaras vacías, a la vista (onEmpty); luego se cierra y el gatillo solo hace clic. Si te llegan
// los cartuchos con ella en la mano (te cuelgas la canana), se carga entonces.
// En pantalla, mientras está abierta se acerca a la vista (TUNING.shotgun.desktopLook).
// Lo que pasa con cada tiro (a quién da, el fogonazo, el estruendo) lo decide quien la usa:
//   onFire({ index, origin, dir, hand }) · onDry({ hand }) · onLoaded(it) · onEmpty(it)
// El golpe del retroceso (hacia arriba y atrás, y vuelve) y la vibración van aquí.
import * as THREE from 'three';
import { TUNING } from '../../tuning.js';
import { Grabbable } from './grabbable.js';

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _m = new THREE.Matrix4(), _e = new THREE.Euler(), _e2 = new THREE.Euler(0, 0, 0, 'YXZ');
const AX = new THREE.Vector3(1, 0, 0);
const OPEN = 0.3, SHUT = 0.12; // s: lo que tarda en abrirse y en cerrarse

export class Shotgun extends Grabbable {
  constructor(opts) {
    super({ ...opts, upright: false });
    this.parts = opts.parts; // { barrels, shells, muzzle }
    this.loaded = opts.loaded ?? 0;
    this.fired = 0;
    this.onFire = opts.onFire;
    this.onDry = opts.onDry;
    this.onLoaded = opts.onLoaded;
    this.onEmpty = opts.onEmpty;
    this.canGetShells = opts.canGetShells || (() => 0);
    this.recoil = 0; // 1 → 0 tras el tiro
    this.kick = 0; // lado del golpe (un poco al azar)
    this.trigArmed = false;
    this.triggerFires = true; // (hands.js: el gatillo no la suelta)
    this.loading = null; // { t, n, close, empty } abrirla (y cargarla, o enseñar que está vacía)
    this.look = 0; // 0 → 1: en pantalla, abierta y acercada a la vista
    this.snapIn = 0; // 0 → 1: de donde estaba a la mano
    this.from = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
    this.desktopLabel = 'clic: disparar · E: soltarla';
  }

  get shotsLeft() { return Math.max(0, this.loaded - this.fired); }

  // dónde va en la mano: la garganta de la culata en la palma, los cañones hacia donde apunta el
  // mando (su rayo), un poco caídos (TUNING.shotgun.pitch)
  handPose(h, outP, outQ) {
    const T = TUNING.shotgun;
    const ray = h.ray;
    if (ray && ray.matrixWorld) {
      ray.updateWorldMatrix(true, false);
      ray.getWorldQuaternion(outQ);
    } else outQ.copy(h.quaternion);
    outQ.multiply(_q2.setFromAxisAngle(AX, T.pitch));
    outP.copy(h.position).add(_v.set(T.offset[0] * (h.side === 'left' ? -1 : 1), T.offset[1], T.offset[2]).applyQuaternion(outQ));
    // retroceso: gira hacia arriba alrededor de la mano y retrocede
    if (this.recoil > 0) {
      const r = this.recoil * this.recoil;
      outQ.multiply(_q2.setFromEuler(_e.set(T.recoilPitch * r, T.recoilYaw * this.kick * r, 0)));
      outP.add(_v.set(0, 0, T.recoilBack * r).applyQuaternion(outQ));
    }
  }

  onGrab(h) {
    this.takeGood(); // (el armero, o donde estuviera quieta: su sitio bueno)
    this.falling = false;
    this.hqOk = false;
    this.hspin.set(0, 0, 0);
    this.home.attach(this.object); // (se coloca a mano cada fotograma, en el mundo)
    this.from.p.copy(this.object.position);
    this.from.q.copy(this.object.quaternion);
    this.snapIn = 0;
    this.trigArmed = (h.trigger ?? 0) < 0.3; // si la cogió con el gatillo, hay que soltarlo antes
    h.haptic(0.35, 40);
    this.onGrabCb?.(this);
    this.tryLoad(h);
  }

  onHold(h, dt) {
    this.trackHand(h, dt); // (el giro con que la sueltes)
    this.handPose(h, _w, _q);
    if (this.snapIn < 1) {
      this.snapIn = Math.min(1, this.snapIn + dt / 0.12);
      const k = 1 - (1 - this.snapIn) * (1 - this.snapIn);
      this.object.position.lerpVectors(this.from.p, _w, k);
      this.object.quaternion.slerpQuaternions(this.from.q, _q, k);
    } else {
      this.object.position.copy(_w);
      this.object.quaternion.copy(_q);
    }
    // el gatillo: un flanco (de suelto a apretado), con el agarre apretado si lo tiene
    const tr = h.trigger ?? 0;
    if (tr < 0.3) this.trigArmed = true;
    else if (this.trigArmed && tr > 0.75) {
      this.trigArmed = false;
      this.pull(h);
    }
  }

  onRelease(h) {
    super.onRelease(h);
    this.vel.multiplyScalar(0.6);
    this.letGo();
  }

  // en pantalla: E la coge (va a la cadera, apuntando al frente) y E la suelta; el clic dispara
  onUse(sys) {
    const had = sys.desktopHeld === this;
    super.onUse(sys);
    if (sys.desktopHeld === this) {
      this.look = 0;
      this.object.position.set(...TUNING.shotgun.desktopAt);
      this.object.quaternion.identity();
      this.tryLoad(sys.desktopHand);
    } else if (had) this.letGo();
  }

  onAttack(sys) { if (sys.desktopHeld === this) this.pull(sys.desktopHand); }

  desktopHint() { return this.shotsLeft > 0 || this.loaded === 0 ? 'clic: disparar · E: soltarla' : 'E: soltarla'; }

  // al cogerla vacía: si llevas los cartuchos, se abre, entran y se cierra (0,92 s); si no, se abre
  // igual y se queda abierta un momento, con las recámaras vacías a la vista (TUNING.shotgun.emptyHold)
  tryLoad(h) {
    if (this.loaded > 0 || this.loading) return;
    const n = Math.min(2, this.canGetShells());
    this.loading = n > 0 ? { t: 0, n, h, step: 0, close: 0.8, empty: false } : { t: 0, n: 0, h, step: 0, close: OPEN + TUNING.shotgun.emptyHold, empty: true };
  }

  // la sueltas mientras enseña las recámaras vacías: se cierra ya (desde lo abierta que esté)
  letGo() {
    const L = this.loading;
    if (!L?.empty || L.t >= L.close) return;
    L.t = L.close + SHUT * (1 - Math.min(1, L.t / OPEN));
    L.step = Math.max(L.step, 2); // (ni el clic de abrir ni el aviso: no la ha visto abierta)
  }

  pull(h) {
    if (this.loading) return; // (abierta no dispara)
    if (this.shotsLeft <= 0) {
      this.onDry?.({ hand: h });
      h?.haptic?.(0.3, 20);
      return;
    }
    const index = this.fired++;
    this.recoil = 1;
    this.kick = Math.random() < 0.5 ? -1 : 1;
    const origin = this.muzzleWorld(new THREE.Vector3());
    const dir = this.aimDir(new THREE.Vector3());
    // desde dónde se apunta: el ojo (pantalla) o la mano que la sujeta (VR); a quemarropa, la boca de
    // los cañones ya ha pasado de largo lo que tienes delante
    const aimFrom = this.held?.side === 'desktop' && this.camera ? this.camera.getWorldPosition(new THREE.Vector3()) : this.object.getWorldPosition(new THREE.Vector3());
    // dos golpes: el del disparo y el rebote
    if (h?.haptic) { h.haptic(1, 110); setTimeout(() => h.haptic?.(0.55, 70), 140); }
    this.onFire?.({ index, origin, dir, aimFrom, hand: h });
  }

  muzzleWorld(out) {
    this.object.updateWorldMatrix(true, false);
    return out.copy(this.parts.muzzle).applyMatrix4(this.object.matrixWorld);
  }

  // hacia dónde va el tiro: a lo largo de los cañones (en pantalla, al centro de la vista)
  aimDir(out) {
    if (this.held?.side === 'desktop' && this.camera) return this.camera.getWorldDirection(out);
    return out.set(0, 0, -1).transformDirection(this.object.matrixWorld);
  }

  // un chasquido del cierre: esa grabación si está (si no, otra del tipo; si no, el sintético)
  click(kind, id, gain, synth) {
    const s = this.audio?.samples, p = this.object.getWorldPosition(_v);
    return (id && s?.play(kind, p, { id, gain, cat: 'gun', ref: 0.6 })) || s?.play(kind, p, { gain, cat: 'gun', ref: 0.6 }) || this.audio?.sfx?.latchClick?.(p, { gain: synth });
  }

  update(dt, t) {
    super.update(dt, t);
    const rec = this.recoil;
    if (rec > 0) this.recoil = Math.max(0, rec - dt / TUNING.shotgun.recoilTime);
    // vacía en la mano y te llegan los cartuchos (te cuelgas la canana): se carga
    if (!this.loading && this.held && this.loaded === 0 && this.canGetShells() > 0) this.tryLoad(this.held);
    const L = this.loading;
    if (L) this.runLoad(L, dt);
    // en pantalla: abierta se acerca a la vista (y vuelve al cerrarse); y el golpe del retroceso
    if (this.held?.side === 'desktop') {
      const want = L && L.t < L.close ? 1 : 0, was = this.look;
      this.look += (want - this.look) * Math.min(1, dt * (want ? 10 : 7));
      if (!want && this.look < 0.003) this.look = 0;
      if (this.look > 0 || was > 0 || rec > 0) this.deskPose();
    }
  }

  // abrir (0–0,3 s); con cartuchos, entran (0,35 y 0,6 s) y se cierra (0,8–0,92 s); vacía, se queda
  // abierta y se cierra a L.close
  runLoad(L, dt) {
    L.t += dt;
    const open = L.t < OPEN ? L.t / OPEN : L.t < L.close ? 1 : Math.max(0, 1 - (L.t - L.close) / SHUT);
    this.parts.barrels.rotation.x = -open * TUNING.shotgun.breakAngle; // (la boca baja, las recámaras suben)
    if (L.step === 0 && L.t > 0.05) {
      L.step = 1;
      this.click('gun_cock', 'gun_cock_1', 0.6, 0.5); // (la llave y el cerrojo que suelta)
      if (L.empty) L.h?.haptic?.(0.2, 25);
    }
    for (let i = 0; i < L.n; i++) {
      const t0 = 0.35 + i * 0.25, s = this.parts.shells[i];
      if (L.step === 1 + i && L.t > t0) {
        L.step++;
        s.visible = true;
        this.click('shell_in', null, 0.7, 0.35);
        L.h?.haptic?.(0.25, 25);
      }
      // entra deslizando desde atrás (se ve el papel rojo meterse en la recámara)
      if (s.visible && s.userData.seat != null) { const u = Math.min(1, (L.t - t0) / 0.12); s.position.z = s.userData.seat + 0.06 * (1 - u) * (1 - u); }
    }
    if (L.empty && L.step === 1 && L.t >= OPEN) { L.step = 2; this.onEmpty?.(this); } // abierta del todo: vacía
    if (L.t >= L.close + SHUT) {
      this.parts.barrels.rotation.x = 0;
      this.click('gun_cock', 'gun_cock_2', L.empty ? 0.75 : 0.9, 0.8); // (se cierra: el cerrojo encaja)
      L.h?.haptic?.(L.empty ? 0.3 : 0.5, L.empty ? 30 : 40);
      this.loading = null;
      if (!L.empty) {
        this.loaded = L.n;
        this.onLoaded?.(this);
      }
    }
  }

  // en pantalla: de la cadera (desktopAt) a la vista (desktopLook), y el golpe del retroceso
  deskPose() {
    const T = TUNING.shotgun, D = T.desktopLook, o = this.object;
    const k = this.look * this.look * (3 - 2 * this.look);
    o.position.set(...T.desktopAt).lerp(_w.set(...D.at), k);
    o.quaternion.setFromEuler(_e2.set(D.rot[0] * k, D.rot[1] * k, D.rot[2] * k));
    if (this.recoil > 0) {
      const r = this.recoil * this.recoil;
      o.position.add(_v.set(0, 0.02 * r, 0.09 * r));
      o.quaternion.multiply(_q2.setFromAxisAngle(AX, 0.35 * r));
    }
  }
}
