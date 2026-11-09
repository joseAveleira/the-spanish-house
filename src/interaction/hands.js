// Manos de VR (mandos de Quest 3): posición, velocidad, botón de agarre y vibración,
// con una mano realista que mueve los dedos según lo que tocas en el mando
// (handmodel.js) y que choca con paredes y muebles (handcollide.js).
//
// Jerarquía: grip del mando → body (la mano «física»: se desplaza si choca) →
// { modelo de la mano, punto de agarre }.
import * as THREE from 'three';
import { HandRig, loadHandTemplate, handMaterial } from './handmodel.js';
import { setGripStyle } from './grips.js';
import { CFG } from '../config.js';

const RADIUS = 0.045; // esfera del puño (centro en el origen del grip)
const TIPS = [['index-finger-tip', 0.01], ['middle-finger-tip', 0.01], ['thumb-tip', 0.01]];
const _w = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _n = new THREE.Vector3(), _m3 = new THREE.Vector3();
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _pp = new THREE.Vector3(), _qq = new THREE.Quaternion(), _ss = new THREE.Vector3();
const ease = (t) => 1 - (1 - t) * (1 - t);
const MAX_TWIST = THREE.MathUtils.degToRad(28); // lo que gira la mano hacia lo que coge (el resto lo gira el objeto)

let material = null;
export const handsMaterial = () => {
  if (!material) { material = handMaterial(CFG.hands); setGripStyle(CFG.hands); } // los guantes, un poco más gruesos al agarrar
  return material;
};
export const preloadHands = () => Promise.all(['left', 'right'].map((s) => loadHandTemplate(s)));

export class Hand {
  constructor(renderer, index, collider = null) {
    this.index = index;
    this.collider = collider;
    this.grip = renderer.xr.getControllerGrip(index);
    this.ray = renderer.xr.getController(index); // hacia dónde apunta el mando (para la escopeta)
    this.body = new THREE.Group();
    this.grip.add(this.body);
    this.side = 'none';
    this.source = null;
    this.connected = false;
    // punto de agarre: un poco por delante de la palma
    this.point = new THREE.Object3D();
    this.point.position.set(0, -0.015, -0.055);
    this.body.add(this.point);
    this.position = new THREE.Vector3();
    // el mismo punto de agarre, pero de la mano de verdad (sin los choques): es la que mueve
    // puertas, cajones y cordones aunque la mano virtual se quede en el objeto
    this.drive = new THREE.Vector3();
    // agarre en curso (interaction.js): { mode 'hand'|'object', node, rootInNode, pose, point }
    this.attach = null;
    this.attachW = new THREE.Vector3(); // dónde está la mano virtual cuando se queda en el objeto
    this.rootFrom = { p: new THREE.Vector3(), q: new THREE.Quaternion(), t: 1 };
    this.pressAge = 1; // segundos desde que se apretó el agarre (para coger un poco antes de llegar)
    this.prev = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.quaternion = new THREE.Quaternion();
    this.gripValue = 0;
    this.pressed = false;
    this.justPressed = false;
    this.justReleased = false;
    this.held = null;
    this.focus = null;
    this.rig = null;
    this.holdsCandle = false; // la mano que lleva la palmatoria (la pone player.js)
    this.candleObj = null;
    this.touchAware = false; // ¿el mando tiene sensores táctiles?
    this.solved = new THREE.Vector3(); // centro del puño tras los choques (mundo)
    this.rawVel = new THREE.Vector3(); // velocidad de la mano de verdad (para los golpes)
    this.rawPrev = null;
    this.rubT = 0;
    this.onImpact = null; // (pos, velocidad, 'wall'|'wood'|'porcelain') → sonido (interaction.js)
    this.hasSolved = false;
    this.contact = false;
    // esferas extra que también chocan: yemas, palmatoria y la herramienta que lleve (llave)
    this.extra = [...TIPS.map(([, r]) => ({ off: new THREE.Vector3(), r, on: false })),
      { off: new THREE.Vector3(), r: 0.04, on: false }, { off: new THREE.Vector3(), r: 0.035, on: false }]; // el plato es plano: 4 cm basta
    this.grip.addEventListener('connected', (e) => {
      this.source = e.data;
      this.side = e.data.handedness;
      this.connected = !!e.data.gamepad;
      this.hasSolved = false;
      if (this.connected) this.attachRig(this.side === 'left' ? 'left' : 'right');
    });
    this.grip.addEventListener('disconnected', () => {
      this.connected = false;
      this.source = null;
    });
  }

  async attachRig(side) {
    this.wantSide = side;
    if (this.rig?.side === side) return;
    const tpl = await loadHandTemplate(side);
    if (this.wantSide !== side) return; // cambió de mano mientras cargaba
    if (this.rig) this.body.remove(this.rig.root);
    this.rig = new HandRig(tpl, side, handsMaterial());
    this.body.add(this.rig.root);
  }

  update(dt, head) {
    this.justPressed = this.justReleased = false;
    if (!this.connected || !this.source?.gamepad) {
      if (this.rig) this.rig.root.visible = false;
      this.hasSolved = false;
      return;
    }
    if (this.rig) this.rig.root.visible = true;
    const gp = this.source.gamepad;
    const squeeze = gp.buttons[1]?.value ?? 0;
    const trigger = gp.buttons[0]?.value ?? 0;
    this.squeeze = squeeze;
    this.trigger = trigger;
    this.gripValue = Math.max(squeeze, trigger);
    const was = this.pressed;
    if (this.held?.triggerFires) {
      // lo que dispara con el gatillo (la escopeta) no se suelta al aflojarlo: solo apretando y
      // aflojando el agarre (si se cogió con el agarre, al aflojarlo, como siempre)
      if (squeeze > 0.6) this.squeezeSeen = true;
      this.pressed = !(this.squeezeSeen && squeeze < 0.35);
    } else {
      this.squeezeSeen = false;
      this.pressed = this.pressed ? this.gripValue > 0.35 : this.gripValue > 0.6;
    }
    this.justPressed = this.pressed && !was;
    this.justReleased = !this.pressed && was;
    this.pressAge = this.justPressed ? 0 : this.pressAge + dt;
    this.collide(head, dt);
    this.point.updateWorldMatrix(true, false);
    this.prev.copy(this.position);
    this.point.getWorldPosition(this.position);
    this.point.getWorldQuaternion(this.quaternion);
    this.drive.copy(this.point.position).applyMatrix4(this.grip.matrixWorld); // sin el desplazamiento de los choques
    if (dt > 0) {
      // velocidad suavizada (para lanzar objetos)
      const vx = (this.position.x - this.prev.x) / dt, vy = (this.position.y - this.prev.y) / dt, vz = (this.position.z - this.prev.z) / dt;
      const k = Math.min(1, dt * 18);
      this.velocity.x += (vx - this.velocity.x) * k;
      this.velocity.y += (vy - this.velocity.y) * k;
      this.velocity.z += (vz - this.velocity.z) * k;
    }
    if (this.rig) {
      this.placeRig(dt);
      if (this.pull) this.applyPull();
      this.rig.drive(this.readFingers(gp, trigger, squeeze), dt);
      this.measureExtra();
    }
  }

  // Algo te ha cogido la mano y tira de ella: el modelo se va hacia pull.target (mundo) en la
  // proporción pull.k, aunque el mando se quede donde está (wardrobe.js)
  applyPull() {
    const p = this.pull, root = this.rig.root;
    if (!(p.k > 0)) return;
    this.body.updateWorldMatrix(true, false);
    _v.copy(p.target);
    this.body.worldToLocal(_v);
    root.position.lerp(_v.sub(this.point.position), p.k);
    if (p.shake) root.position.add(_w.set((Math.random() - 0.5) * p.shake, (Math.random() - 0.5) * p.shake, (Math.random() - 0.5) * p.shake));
  }

  // Empieza o acaba un agarre (interaction.js). mode 'hand': la mano se va al objeto y se
  // queda en él (puertas, cajones); 'object': el objeto viene a la mano, que sigue al mando
  // pero gira un poco hacia como lo sujetaría (así el objeto gira menos al cogerlo)
  setAttach(plan, mode) {
    const r = this.rig?.root;
    if (r) { this.rootFrom.p.copy(r.position); this.rootFrom.q.copy(r.quaternion); this.rootFrom.t = 0; }
    this.attach = plan ? { ...plan, mode, offQ: null } : null;
    if (plan) this.attachW.setFromMatrixPosition(plan.rootW); // (ya, no en el fotograma siguiente)
    if (plan && mode === 'object' && r) {
      this.body.updateWorldMatrix(true, false);
      _m2.copy(this.body.matrixWorld).invert().multiply(plan.rootW).decompose(_pp, _qq, _ss);
      const ang = 2 * Math.acos(Math.min(1, Math.abs(_qq.w)));
      const k = ang > 1e-3 ? Math.min(0.5, MAX_TWIST / ang) : 0;
      this.attach.offQ = new THREE.Quaternion().slerp(_qq, k);
    }
  }

  // Coloca el modelo de la mano: en el objeto que sujeta (modo 'hand'), algo girada hacia lo
  // que lleva (modo 'object') o, si no, de vuelta en el mando (siempre suavemente)
  placeRig(dt) {
    const root = this.rig.root, a = this.attach;
    const f = this.rootFrom;
    f.t = Math.min(1, f.t + dt / 0.09);
    if (a?.mode === 'hand') {
      a.node.updateWorldMatrix(true, false);
      _m.multiplyMatrices(a.node.matrixWorld, a.rootInNode); // dónde va la mano (mundo)
      this.attachW.setFromMatrixPosition(_m);
      this.body.updateWorldMatrix(true, false);
      _m2.copy(this.body.matrixWorld).invert().multiply(_m).decompose(_pp, _qq, _ss);
    } else if (a?.offQ) {
      _pp.set(0, 0, 0);
      _qq.copy(a.offQ);
    } else {
      if (f.t >= 1 && root.position.lengthSq() === 0 && root.quaternion.w === 1) return; // ya en su sitio
      _pp.set(0, 0, 0);
      _qq.identity();
    }
    if (f.t < 1) {
      const k = ease(f.t);
      root.position.lerpVectors(f.p, _pp, k);
      root.quaternion.slerpQuaternions(f.q, _qq, k);
    } else {
      root.position.copy(_pp);
      root.quaternion.copy(_qq);
    }
  }

  // Qué hace cada dedo según el mando (gatillo, agarre y sensores táctiles)
  readFingers(gp, trigger, squeeze) {
    const b = gp.buttons, s = this._fingers || (this._fingers = {});
    const ax = gp.axes.length >= 4 ? 2 : 0;
    let thumbDown = Math.abs(gp.axes[ax] || 0) + Math.abs(gp.axes[ax + 1] || 0) > 0.12;
    let triggerTouch = trigger > 0.04;
    for (let i = 0; i < b.length; i++) {
      const bt = b[i];
      if (!bt) continue;
      if (bt.touched && !bt.pressed) this.touchAware = true; // toca sin pulsar: sensor de verdad
      if (i === 0) triggerTouch ||= bt.touched;
      else if (i >= 3 && (bt.touched || bt.pressed)) thumbDown = true;
    }
    if (!this.touchAware) { triggerTouch = true; thumbDown = true; } // sin sensores: mano en reposo
    s.trigger = trigger;
    s.squeeze = squeeze;
    s.triggerTouch = triggerTouch;
    s.thumbDown = thumbDown;
    s.hold = !!this.held;
    s.candle = this.holdsCandle;
    s.holdPose = this.attach?.pose || null; // los dedos, cerrados sobre lo que sujeta
    return s;
  }

  // La mano virtual no atraviesa paredes ni muebles: se queda en la superficie. Al tocarla, el
  // mando da un golpe según lo rápido que llegas (y suena, si es fuerte: madera, yeso o loza)
  // y, si la deslizas apoyada, un roce que va con la velocidad
  collide(head, dt = 0) {
    const g = this.grip;
    g.updateWorldMatrix(true, false);
    const want = _w.setFromMatrixPosition(g.matrixWorld);
    if (!this.collider) { this.body.position.set(0, 0, 0); return; }
    if (!this.hasSolved || this.solved.distanceToSquared(want) > 1.44) {
      this.solved.copy(head || want); // empezamos desde la cabeza (siempre en sitio libre)
      this.hasSolved = true;
      this.rawPrev = null;
    }
    this.collider.solve(this.solved, want, RADIUS, this.extra, !this.held, this.solved);
    (this.raw || (this.raw = new THREE.Vector3())).copy(want); // dónde está la mano de verdad
    // velocidad de la mano de verdad (suavizada)
    if (this.rawPrev && dt > 0) {
      const k = Math.min(1, dt * 20);
      this.rawVel.x += ((want.x - this.rawPrev.x) / dt - this.rawVel.x) * k;
      this.rawVel.y += ((want.y - this.rawPrev.y) / dt - this.rawVel.y) * k;
      this.rawVel.z += ((want.z - this.rawPrev.z) / dt - this.rawVel.z) * k;
    }
    (this.rawPrev || (this.rawPrev = new THREE.Vector3())).copy(want);
    const push = _v.subVectors(this.solved, want);
    const depth = push.length();
    const contact = depth > 0.0065;
    const onObject = this.attach?.mode === 'hand'; // la mano está en un pomo o un cajón: eso manda
    if (contact && !onObject) {
      const n = _n.copy(push).divideScalar(depth); // hacia fuera de lo que toca
      const kind = this.collider.hitKind || 'wall';
      if (!this.contact) {
        const vn = Math.max(0, -this.rawVel.dot(n)); // velocidad contra la superficie
        this.haptic(Math.min(0.9, 0.08 + vn * 0.5), Math.round(12 + Math.min(1, vn) * 30));
        if (vn > 0.4) this.onImpact?.(this.solved, vn, kind);
        this.rubT = 0.05;
      } else {
        // roce: pulsos más seguidos y más fuertes cuanto más deprisa la deslizas
        const tang = _m3.copy(this.rawVel).addScaledVector(n, -this.rawVel.dot(n)).length();
        this.rubT -= dt;
        if (tang > 0.03 && this.rubT <= 0) {
          const rough = kind === 'wall' ? 1.2 : kind === 'porcelain' ? 0.6 : 0.85;
          this.haptic(Math.min(0.22, (0.035 + tang * 0.28) * rough), 8);
          this.rubT = Math.max(0.025, 0.075 - tang * 0.07);
        }
      }
    }
    this.contact = contact;
    this.body.position.copy(push).applyQuaternion(g.getWorldQuaternion(_q).invert());
  }

  // Yemas y palmatoria respecto al centro del puño (para el fotograma siguiente)
  measureExtra() {
    const B = this.rig.bones;
    const onObject = this.attach?.mode === 'hand'; // la mano está en el objeto, no en el mando
    TIPS.forEach(([name], i) => {
      const e = this.extra[i];
      B[name].getWorldPosition(e.off).sub(this.solved);
      e.on = !onObject;
    });
    const c = this.extra[TIPS.length];
    c.on = !!(this.holdsCandle && this.candleObj);
    if (c.on) c.off.copy(this.candleObj.position).sub(this.solved);
    const tool = this.extra[TIPS.length + 1];
    tool.on = !!this.held?.toolHead;
    if (tool.on) { this.held.toolHead(tool.off).sub(this.solved); tool.r = this.held.headRadius || 0.035; }
  }

  haptic(amp = 0.3, ms = 25) {
    const gp = this.source?.gamepad;
    if (!gp) return;
    try {
      const h = gp.hapticActuators?.[0];
      if (h?.pulse) { h.pulse(amp, ms); return; }
      gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: amp, weakMagnitude: amp });
    } catch (e) { /* sin vibración */ }
  }
}
