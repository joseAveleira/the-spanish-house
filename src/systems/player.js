// Jugador: rig de VR (Quest 3) y modo pantalla (WASD + ratón), colisiones y pasos. Lleva
// la palmatoria (systems/candle.js): F en pantalla o X en VR la apaga y la enciende.
import * as THREE from 'three';
import { CFG } from '../config.js';
import { TUNING } from '../tuning.js';
import { HandCandle } from './candle.js';

const UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _a = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

export class Player {
  constructor({ renderer, scene, camera, house, audio, bus, R }) {
    this.renderer = renderer;
    this.camera = camera;
    this.house = house;
    this.audio = audio;
    this.bus = bus;
    this.spawn = house.spawn;
    this.interaction = null;  // sistema de interacción (lo asigna main)

    this.rig = new THREE.Group();
    this.rig.name = 'rig';
    scene.add(this.rig);
    this.rig.add(camera);
    this.yaw = this.spawn.yaw;
    this.pitch = 0;
    this.eyeHeight = 1.62; // altura de los ojos en modo pantalla
    this.resetDesktop();

    this.keys = new Set();
    this.inVR = false;
    this.xrFrames = 0;
    this.head = new THREE.Vector3();
    this.lastHead = new THREE.Vector3();
    this.viewDir = new THREE.Vector3(0, 0, -1);
    this.stepAcc = 0;
    this.snapReady = true;
    this.btnLatch = false;
    this.fade = 0;
    this.moving = false;
    this.bob = 0;
    this.crouchK = 0; // en pantalla, C: agachada (0 de pie → 1 con los ojos a un palmo del suelo)
    this.visitedBedroom = false;

    // la palmatoria con su vela
    this.hc = new HandCandle({ scene, camera, house, audio, bus, R });
    this.hc.headRef = this.head;
    house.state.playerLight = this.hc.light;

    // mandos (para colocar la vela en la mano izquierda)
    this.grips = [0, 1].map((i) => {
      const g = renderer.xr.getControllerGrip(i);
      g.addEventListener('connected', (e) => { g.userData.hand = e.data.handedness; g.userData.on = true; });
      g.addEventListener('disconnected', () => { g.userData.on = false; });
      this.rig.add(g);
      return g;
    });

    // una ráfaga (una puerta que revienta) tumba la llama y, cerca, la apaga
    bus?.on('house:gust', ({ position, radius, strength, delay }) => this.hc.gust(position, { radius, strength, delay }));
    // la explosión de una bombilla cercana apaga la vela
    bus?.on('bulb:explode', ({ position }) => {
      if (this.candleOn && position.distanceTo(this.head) < TUNING.candle.blowRadius) {
        setTimeout(() => this.blowOut('explosion'), 90);
      }
    });

    // teclado y ratón
    addEventListener('keydown', (e) => {
      this.keys.add(e.code);
      if (e.code === 'KeyF' && !e.repeat) this.candleKey();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== renderer.domElement || this.inVR) return;
      this.yaw -= e.movementX * 0.0022;
      this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch - e.movementY * 0.0022));
    });
  }

  // la vela, para el resto del juego (main, director, pruebas)
  get candle() { return this.hc.group; }
  get candleOn() { return this.hc.on; }
  get wick() { return this.hc.wick; }
  get light() { return this.hc.light; }
  get candleOnHand() { return this.hc.onHand; }
  get fx() { return this._fx; }
  set fx(v) { this._fx = v; if (this.hc) this.hc.fx = v; } // humo al apagarse (lo asigna main)
  blowOut(reason) { this.hc.blowOut(reason); }
  relight(source) { this.hc.relight(source); }

  resetDesktop() {
    this.rig.position.set(this.spawn.x, 0, this.spawn.z);
    this.rig.quaternion.identity();
    this.camera.position.set(0, 1.62, 0);
    this.camera.rotation.set(0, 0, 0);
    if (CFG.cam) {
      const [x, y, z, yaw, pitch] = CFG.cam.split(',').map(Number);
      this.rig.position.set(x, 0, z);
      this.eyeHeight = y || 1.62;
      this.yaw = THREE.MathUtils.degToRad(yaw || 0);
      this.pitch = THREE.MathUtils.degToRad(pitch || 0);
    }
  }

  enterVR() {
    this.hc?.jump();
    this.inVR = true;
    this.vrCrouch = false;
    this.xrFrames = 0;
    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(0, 0, 0);
  }

  exitVR() {
    this.hc?.jump();
    this.inVR = false;
    this.vrCrouch = false;
    const p = this.head.clone();
    this.rig.quaternion.identity();
    this.rig.position.set(p.x, 0, p.z);
    this.camera.position.set(0, this.eyeHeight, 0);
    this.yaw = Math.atan2(-this.viewDir.x, -this.viewDir.z);
    this.pitch = 0;
  }

  // ---------------------------------------------------------------- la vela
  matchboxHeld() {
    const m = this.house.refs.matchItem;
    return m && this.interaction?.holding(m) ? m : null;
  }

  // F en pantalla / X en VR
  candleKey() {
    const hc = this.hc;
    if (hc.on) { hc.blowOut('player'); return; }
    if (this.matchboxHeld()) { hc.relight('match'); return; }
    // en pantalla: si hay una llama cerca, se reenciende con ella
    if (!this.inVR) {
      for (const f of this.house.flameSources) {
        if (f.isLit() && f.pos.distanceTo(this.head) < 1.4) { hc.relight('flame'); return; }
      }
      this.bus?.emit('candle:need-flame', {});
    }
  }

  // ---------------------------------------------------------------- colisión
  blocked(x, z, r) {
    for (const b of this.house.colliders.blockers) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true;
    for (const b of this.house.colliders.dynamic) if (x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true;
    return false;
  }

  insideFurniture(x, y, z) {
    const r = -0.06;
    for (const list of [this.house.colliders.blockers, this.house.colliders.dynamic]) {
      for (const b of list) if (y < (b.y1 ?? 1.2) - 0.04 && x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r) return true;
    }
    return false;
  }

  valid(x, z) {
    let inside = false;
    for (const r of this.house.colliders.walkable) {
      if (r.closed) continue; // (el despacho, la alcoba: hasta que se abren)
      if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) { inside = true; break; }
    }
    return inside && !this.blocked(x, z, TUNING.player.furnitureRadius);
  }

  outside(x, z) {
    let best = Infinity;
    for (const r of this.house.colliders.walkable) {
      if (r.closed) continue;
      const dx = Math.max(r.x0 - x, 0, x - r.x1);
      const dz = Math.max(r.z0 - z, 0, z - r.z1);
      best = Math.min(best, Math.hypot(dx, dz));
    }
    return best;
  }

  tryMove(dx, dz) {
    const hx = this.head.x, hz = this.head.z;
    const free = !this.valid(hx, hz); // si ya estás "dentro" de algo, deja salir
    for (let i = 0; i < 3; i++) {
      const mx = i === 2 ? 0 : dx, mz = i === 1 ? 0 : dz;
      if (mx === 0 && mz === 0) continue;
      if (free || this.valid(hx + mx, hz + mz)) {
        this.rig.position.x += mx;
        this.rig.position.z += mz;
        this.head.x += mx;
        this.head.z += mz;
        return true;
      }
    }
    return false;
  }

  snapTurn(dir) {
    this.hc.jump(); // la llama no se entera del giro
    _q.setFromAxisAngle(UP, dir * THREE.MathUtils.degToRad(TUNING.player.snapDeg));
    _a.set(this.head.x, 0, this.head.z);
    this.rig.position.sub(_a).applyQuaternion(_q).add(_a);
    this.rig.quaternion.premultiply(_q);
  }

  recenter() {
    this.hc?.jump();
    const local = this.camera.position.clone();
    _e.setFromQuaternion(this.camera.quaternion, 'YXZ');
    const rigYaw = this.spawn.yaw - _e.y;
    this.rig.quaternion.setFromAxisAngle(UP, rigYaw);
    local.y = 0;
    local.applyAxisAngle(UP, rigYaw);
    this.rig.position.set(this.spawn.x - local.x, 0, this.spawn.z - local.z);
  }

  readGamepads(out) {
    out.mx = out.my = out.turn = 0;
    out.x = false;
    out.crouch = false;
    const s = this.renderer.xr.getSession();
    if (!s) return out;
    for (const src of s.inputSources) {
      const gp = src.gamepad;
      if (!gp) continue;
      const axX = gp.axes.length >= 4 ? gp.axes[2] : gp.axes[0] || 0;
      const axY = gp.axes.length >= 4 ? gp.axes[3] : gp.axes[1] || 0;
      if (src.handedness === 'left') {
        out.mx = axX;
        out.my = axY;
        if (gp.buttons[4]?.pressed) out.x = true;
      } else if (src.handedness === 'right') {
        out.turn = axX;
        if (gp.buttons[4]?.pressed || gp.buttons[3]?.pressed) out.crouch = true; // A, o el stick derecho pulsado
      }
    }
    return out;
  }

  update(dt, t, playing) {
    const cam = this.camera;
    if (this.inVR) {
      this.xrFrames++;
      if (this.xrFrames === 3) this.recenter();
      // agachada con el botón: el cuerpo baja (hasta dejar los ojos a un palmo del suelo, como mucho 75 cm);
      // mientras baja o sube, la vela no lo toma por viento
      const want = this.vrCrouch ? -Math.min(0.75, Math.max(0, this.camera.position.y - 0.3)) : 0;
      if (Math.abs(this.rig.position.y - want) > 0.002) {
        this.rig.position.y = THREE.MathUtils.damp(this.rig.position.y, want, 7, dt);
        this.hc?.jump?.();
      }
    } else {
      this.rig.quaternion.setFromAxisAngle(UP, this.yaw);
      cam.rotation.set(this.pitch, 0, 0, 'YXZ');
    }
    this.rig.updateMatrixWorld(true);
    cam.getWorldPosition(this.head);
    cam.getWorldDirection(this.viewDir);

    if (playing) {
      _fwd.set(this.viewDir.x, 0, this.viewDir.z).normalize();
      _right.set(-_fwd.z, 0, _fwd.x);
      const speed = TUNING.player.speed * dt * (1 - 0.65 * this.crouchK); // (agachada, despacio)
      let mx = 0, mz = 0;
      if (this.inVR) {
        const g = this.readGamepads(this._gp || (this._gp = {}));
        const dz = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);
        const ix = dz(g.mx), iy = dz(g.my);
        mx = (_right.x * ix - _fwd.x * iy) * speed;
        mz = (_right.z * ix - _fwd.z * iy) * speed;
        if (Math.abs(g.turn) > 0.65 && this.snapReady) { this.snapTurn(-Math.sign(g.turn)); this.snapReady = false; }
        if (Math.abs(g.turn) < 0.3) this.snapReady = true;
        if (g.x && !this.btnLatch) this.candleKey();
        this.btnLatch = g.x;
        if (g.crouch && !this.crouchLatch) this.vrCrouch = !this.vrCrouch; // (agacharse / ponerse de pie)
        this.crouchLatch = g.crouch;
      } else {
        const k = this.keys;
        const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
        const s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
        const len = Math.hypot(f, s) || 1;
        mx = ((_fwd.x * f + _right.x * s) / len) * speed;
        mz = ((_fwd.z * f + _right.z * s) / len) * speed;
      }
      if (mx || mz) this.tryMove(mx, mz);
    }

    // balanceo de cabeza al andar (solo pantalla)
    const moved = Math.hypot(this.head.x - this.lastHead.x, this.head.z - this.lastHead.z);
    this.moving = moved / Math.max(dt, 1e-4) > 0.3;
    if (!this.inVR) {
      this.bob += this.moving ? dt * 7.5 : 0;
      // C: agacharse (hasta mirar por debajo de una cama); se suelta y vuelve a ponerse de pie
      this.crouchK = THREE.MathUtils.damp(this.crouchK, this.keys.has('KeyC') ? 1 : 0, 6, dt);
      const eye = THREE.MathUtils.lerp(this.eyeHeight, Math.min(this.eyeHeight, 0.22), this.crouchK);
      cam.position.y = eye + (this.moving ? Math.sin(this.bob) * 0.012 * (1 - this.crouchK) : 0);
    }

    // pasos
    if (this.moving && playing) {
      this.stepAcc += moved;
      if (this.stepAcc > TUNING.player.stepLength) {
        this.stepAcc = 0;
        if (this.audio.started) this.audio.footstep(this.house.floorType(this.head.x, this.head.z), this.head);
      }
    }
    if (this.head.x > 0.8) this.visitedBedroom = true;
    this.lastHead.copy(this.head);

    // fundido si la cabeza se mete en una pared o dentro de un mueble
    const out = this.outside(this.head.x, this.head.z);
    let f = THREE.MathUtils.clamp((out - 0.06) / 0.12, 0, 1);
    if (this.insideFurniture(this.head.x, this.head.y, this.head.z)) f = Math.max(f, 0.85);
    this.fade = f;
  }

  // Después de mover las manos: la vela (en VR, en la mano izquierda) y las llamas cercanas
  lateUpdate(dt, t, playing) {
    const hc = this.hc;
    hc.interaction = this.interaction;
    const hand = this.inVR ? this.interaction?.candleHand() : null;
    let grip = null;
    if (this.inVR && !hand?.rig) grip = this.grips.find((g) => g.userData.on && g.userData.hand === 'left') || this.grips.find((g) => g.userData.on) || null;
    hc.place(dt, { hand, grip, head: this.head, viewDir: this.viewDir, inVR: this.inVR, bob: this.bob, crouch: this.crouchK });
    hc.update(dt, t, { playing, moving: this.moving, sees: (p, c) => this.sees(p, c), head: this.head, keys: this.keys, inVR: this.inVR, matchbox: this.matchboxHeld() });
  }

  // puntos que empujan la cortina: cabeza, vela y manos
  pushers() {
    const P = this._pp || (this._pp = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0 })));
    const out = this._po || (this._po = []);
    out.length = 0;
    const add = (v) => { const o = P[out.length]; o.x = v.x; o.y = v.y; o.z = v.z; out.push(o); };
    add(this.head);
    add(this.hc.group.position);
    if (this.inVR && this.interaction) for (const h of this.interaction.hands) if (h.connected && out.length < 4) add(h.position);
    return out;
  }

  // ¿está el punto dentro de lo que ve el jugador?
  sees(pos, cosLimit = 0.55) {
    _a.subVectors(pos, this.head).normalize();
    return _a.dot(this.viewDir) > cosLimit;
  }

  distTo(pos) {
    return Math.hypot(pos.x - this.head.x, pos.z - this.head.z);
  }
}
