// Sistema de interacción: decide qué mira o toca cada mano y reparte los
// eventos de agarre. En VR usa los mandos; en pantalla, la tecla E (o clic)
// sobre lo que tienes delante.
import * as THREE from 'three';
import { Hand, preloadHands, handsMaterial } from './hands.js';
import { HandRig } from './handmodel.js';
import { HandCollider } from './handcollide.js';
import { Interactable } from './kinds.js';
import { TUNING } from '../tuning.js';
import { lineOfSight } from '../world/layout.js';

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q1v = new THREE.Vector3(), _q2v = new THREE.Vector3(), _xa = new THREE.Vector3(), _ya = new THREE.Vector3(), _za = new THREE.Vector3();
const _mm = new THREE.Matrix4();

const _dhw = new THREE.Vector3(); // (lo que llevas en pantalla, agachada)

export class InteractionSystem {
  constructor({ renderer, camera, player, bus, glowTexture, onHint }) {
    this.renderer = renderer;
    this.camera = camera;
    this.player = player;
    this.bus = bus;
    this.onHint = onHint || (() => {});
    this.items = [];
    this.collider = new HandCollider(player.house);
    this.hands = [new Hand(renderer, 0, this.collider), new Hand(renderer, 1, this.collider)];
    for (const h of this.hands) {
      player.rig.add(h.grip, h.ray);
      h.onImpact = (p, v, kind) => player.audio?.tap?.(p, v, kind); // un golpe con la mano: suena
    }

    // punto donde flota lo que coges en modo pantalla
    this.desktopHold = new THREE.Object3D();
    this.desktopHold.position.set(0.16, -0.2, -0.45);
    camera.add(this.desktopHold);
    this.desktopHand = { side: 'desktop', haptic() {}, position: new THREE.Vector3(), velocity: new THREE.Vector3() };
    this.desktopHeld = null;
    this.desktopFocus = null;
    this.lastHint = '';
    this.candleHint = null; // () → { pos, close } | null (main: la vela apagada que tu llama alcanza)
    // mano de pantalla (para probar el ratón en PC): Q acerca la mano adonde apuntas;
    // con el ratón enganchado, pulsar Q varias veces lo sacude
    this.dRig = null;
    this.dReach = false;
    this.dBlend = 0;
    this.dTaps = 0;
    this.dJerk = 0;
    this.dBitten = false;
    this.aimProvider = null;
    this.dTarget = { side: 'desktop', rig: null, visible: false, pos: new THREE.Vector3(), velocity: new THREE.Vector3(), haptic() {}, taps: 0 };
    this.vrTargets = this.hands.map((h) => ({ side: h.side, rig: null, visible: false, pos: h.solved, velocity: h.velocity, haptic: (a, ms) => h.haptic(a, ms) }));
    bus?.on('mouse:bite', ({ side }) => { if (side === 'desktop') this.dBitten = true; });
    bus?.on('mouse:released', () => { this.dBitten = false; });
    bus?.on('mouse:dead', () => { this.dBitten = false; });

    // brillo cálido sobre lo que puede agarrar cada mano (VR): aparece al acercarla, crece y
    // se aviva al llegar (con un toque de vibración) y se apaga suave al alejarla
    this.dots = this.hands.map(() => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTexture, color: 0xffd8a0, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      s.scale.setScalar(0.05);
      s.renderOrder = 20;
      s.visible = false;
      s.userData = { a: 0, pop: 0 };
      return s;
    });
    this.root = new THREE.Group();
    this.root.add(...this.dots);

    addEventListener('keydown', (e) => {
      if (e.code === 'KeyE' && !e.repeat) this.desktopUse();
      if (e.code === 'KeyQ' && !e.repeat) { this.dReach = true; this.dTaps++; this.dJerk = 1; }
      if (!e.repeat && !this.renderer.xr.isPresenting) this.desktopHeld?.onKey?.(e.code); // (la muñeca: R le da la vuelta)
    });
    addEventListener('keyup', (e) => { if (e.code === 'KeyQ') this.dReach = false; });
    renderer.domElement.addEventListener('mousedown', (e) => {
      if (document.pointerLockElement !== renderer.domElement) return;
      if (this.desktopHeld?.onAttack && (e.button === 0 || e.button === 2)) this.desktopHeld.onAttack(this, e.button === 2);
      else if (e.button === 0) this.desktopUse();
    });
    renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Manos que puede morder el ratón (las de VR y, en pantalla, la de la tecla Q)
  handTargets() {
    const out = this.targets || (this.targets = []);
    out.length = 0;
    if (this.renderer.xr.isPresenting) {
      this.hands.forEach((h, i) => {
        const t = this.vrTargets[i];
        t.side = h.side;
        t.rig = h.rig;
        t.visible = h.connected && !!h.rig && h.rig.root.visible;
        out.push(t);
      });
    } else if (this.dRig) out.push(this.dTarget);
    return out;
  }

  // Manos libres que empujan puertas (VR): su posición real, si no están atascadas en un muro
  pushers() {
    const out = this._pushers || (this._pushers = []);
    out.length = 0;
    if (!this.renderer.xr.isPresenting) return out;
    for (const h of this.hands) {
      if (!h.connected || h.held || !h.raw || !h.rig?.root.visible) continue;
      if (h.solved.distanceToSquared(h.raw) > 0.15 * 0.15) continue;
      out.push(h.pusher || (h.pusher = { pos: h.raw, r: 0.045, haptic: (a, ms) => h.haptic(a, ms) }));
    }
    return out;
  }

  // mano de pantalla: palma abajo, dedos hacia el objetivo
  updateDesktopHand(dt) {
    const r = this.dRig;
    if (!r) return;
    const want = this.dReach || this.dBitten ? 1 : 0;
    this.dBlend += (want - this.dBlend) * Math.min(1, dt * 7);
    this.dJerk = Math.max(0, this.dJerk - dt * 6);
    r.root.visible = this.dBlend > 0.02;
    const cam = this.camera;
    const rest = _p.set(0.24, -0.42, -0.3);
    let goal = rest;
    if (this.dBlend > 0.02) {
      const aim = this.aimProvider?.() || _d.copy(this.player.head).addScaledVector(this.player.viewDir, 0.6);
      goal = cam.worldToLocal(_d.copy(aim));
      const len = goal.length();
      if (len > 1.25) goal.multiplyScalar(1.25 / len);
      goal.addScaledVector(_q2v.copy(goal).normalize(), -0.07); // las yemas llegan; la palma se queda antes
    }
    const pos = _q1v.lerpVectors(rest, goal, this.dBlend);
    pos.y += this.dJerk * 0.06 * Math.sin(this.dJerk * 12); // sacudida
    r.root.position.copy(pos);
    const dir = _q2v.copy(pos).sub(_p.set(0.1, -0.15, 0)).normalize(); // del hombro a la mano
    const Yg = _ya.copy(dir).negate(), Xg = _xa.set(0, 1, 0).addScaledVector(dir, -dir.y).normalize();
    const Zg = _za.crossVectors(Xg, Yg);
    r.root.quaternion.setFromRotationMatrix(_mm.makeBasis(Xg, Yg, Zg));
    r.drive({ squeeze: 0.08, triggerTouch: false, thumbDown: false }, dt);
    const t = this.dTarget;
    t.rig = r;
    t.visible = this.dBlend > 0.6;
    t.taps = this.dTaps;
    const prev = _q1v.copy(t.pos);
    r.root.updateWorldMatrix(true, false);
    r.root.getWorldPosition(t.pos);
    if (dt > 0) t.velocity.subVectors(t.pos, prev).divideScalar(dt);
  }

  add(it) {
    this.items.push(it);
    it.sys = this; // (las piezas que cambian de modo al cogerlas lo necesitan: regrab)
    return it;
  }

  // La pieza que lleva la mano ha cambiado de modo (de clavada a suelta, de suelta a metida
  // en su agujero…): la mano se recoloca sin soltarla
  regrab(h, it = h.held) {
    if (!it || h.held !== it) return;
    const plan = it.planGrip(h);
    h.setAttach(plan, it.attachMode);
    it.onGrab(h, plan);
  }

  remove(it) {
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
  }

  update(dt, t, playing) {
    this.playing = playing; // (las animaciones de pantalla de las piezas no siguen en pausa)
    // en pantalla, agachada: lo que llevas en la mano, más cerca y que no se meta bajo el suelo
    if (!this.renderer?.xr?.isPresenting) {
      const k = this.player?.crouchK || 0;
      this.desktopHold.position.set(0.16 - 0.04 * k, -0.2 + 0.14 * k, -0.45 + 0.07 * k);
      if (k > 0.01) {
        this.desktopHold.updateWorldMatrix(true, false);
        const wp = this.desktopHold.getWorldPosition(_dhw);
        if (wp.y < 0.06) { wp.y = 0.06; this.desktopHold.parent.worldToLocal(wp); this.desktopHold.position.copy(wp); }
      }
    }
    Interactable.frame++;
    for (const it of this.items) it.update(dt, t);
    const vr = this.renderer.xr.isPresenting;
    // al salir de VR se suelta lo que llevaban las manos; al entrar, lo de la mano de pantalla
    if (!vr) { for (const h of this.hands) if (h.held) this.release(h); }
    else if (this.desktopHeld) this.desktopHeld.onUse(this);
    if (!playing) {
      this.setHint('');
      for (const d of this.dots) { d.visible = false; d.userData.a = 0; } // en el menú, sin brillos
      return;
    }
    if (vr) {
      this.setHint('');
      this.hands.forEach((h, i) => {
        h.update(dt, this.player.head);
        this.updateHand(h, dt);
        this.updateGlow(h, this.dots[i], dt, t);
      });
    } else {
      for (const d of this.dots) d.visible = false;
      this.updateDesktop();
      this.updateDesktopHand(dt);
    }
    if (vr && this.dRig) this.dRig.root.visible = false;
  }

  // Distancia de la mano a lo que se coge: la menor desde el punto de agarre, el puño y
  // entre ambos (llegues con los dedos o con la palma)
  reachOf(it, h) {
    const a = it.reach(h.position);
    const b = it.reach(_p.lerpVectors(h.position, h.solved, 0.5));
    const c = it.reach(h.solved) + 0.01;
    return Math.min(a, b, c);
  }

  // ¿La mano de la palmatoria? No coge nada (salvo si es la única mano)
  candleBusy(h) {
    if (!h.holdsCandle) return false;
    for (const o of this.hands) if (o !== h && o.connected) return true;
    return false;
  }

  updateHand(h, dt) {
    const I = TUNING.interaction;
    if (!h.connected) { // sin mando (pilas, reposo): suelta lo que tuviera y no busca nada
      if (h.held) this.release(h);
      h.focus = h.near = null;
      return;
    }
    if (h.held) {
      h.held.onHold(h, dt);
      // la mano de verdad se ha ido lejos de lo que sujeta (la puerta ya no gira más,
      // el cajón está al tope): se suelta sola
      const slipped = h.attach?.mode === 'hand' && h.raw && h.raw.distanceTo(h.attachW) > I.breakDistance;
      if (slipped) h.haptic(0.35, 30);
      if (slipped || h.justReleased || !h.connected) this.release(h);
      return;
    }
    // lo más cercano que se puede coger y se ve desde la mano (nada a través de los tabiques)
    let best = null, bestR = I.nearReach;
    if (!this.candleBusy(h)) {
      for (const it of this.items) {
        if (!it.enabled || it.desktopOnly) continue;
        if (it.held && !(it.attachMode === 'object' && it.held !== h && this.hands.includes(it.held))) continue; // de una mano a otra
        const r = this.reachOf(it, h);
        if (r < bestR && lineOfSight(h.solved, it.glowPoint(h.position, _d), it.losSlack)) { best = it; bestR = r; }
      }
    }
    const focus = best && bestR < I.grabReach ? best : null;
    if (best && !h.near) h.haptic(0.035, 8); // algo a mano: un roce
    if (focus !== h.focus) {
      if (focus) { h.haptic(0.1, 14); this.dots[this.hands.indexOf(h)].userData.pop = 1; }
      h.focus = focus;
    }
    h.near = best;
    h.nearReach = bestR;
    if (focus && h.pressed && h.pressAge < I.grabBuffer) this.grab(h, focus);
  }

  // Coge: la mano se adapta a la forma (grips.js) y el objeto empieza su agarre
  grab(h, it) {
    const prev = it.held;
    if (prev && prev !== h) { // pasa de una mano a otra sin caerse
      prev.held = null;
      prev.setAttach?.(null);
      it.held = null;
      this.bus?.emit('interact:release', { id: it.id, hand: prev.side, handover: true });
    }
    const plan = it.planGrip(h);
    h.setAttach(plan, it.attachMode);
    h.held = it;
    it.held = h;
    h.focus = null;
    h.near = null;
    it.onGrab(h, plan);
    this.bus?.emit('interact:grab', { id: it.id, hand: h.side });
  }

  release(h) {
    const it = h.held;
    if (!it) return;
    it.onRelease(h);
    it.held = null;
    h.held = null;
    h.setAttach(null);
    this.bus?.emit('interact:release', { id: it.id, hand: h.side });
  }

  // El brillo de una mano: en la superficie de lo que tiene más cerca, un poco hacia la
  // cámara (para que no lo tape el propio objeto); más grande y vivo cuanto más cerca
  updateGlow(h, dot, dt, t) {
    const I = TUNING.interaction, u = dot.userData;
    const target = h.held ? null : h.near;
    // la mano de la vela no coge, pero avisa de las velas apagadas que su llama puede encender
    const hint = !target && this.candleBusy(h) ? this.candleHint?.() : null;
    let want = 0;
    const guide = h.held?.glowTarget ? h.held.glowTarget(h, _p) : 0; // lo que llevas va en algún sitio
    if (guide > 0) {
      dot.position.copy(_p).addScaledVector(_d.subVectors(this.player.head, _p).normalize(), 0.02);
      want = 0.15 + 0.6 * guide * guide;
    } else if (target) {
      target.glowPoint(h.position, dot.position);
      dot.position.addScaledVector(_d.subVectors(this.player.head, dot.position).normalize(), 0.025);
      const close = 1 - THREE.MathUtils.clamp((h.nearReach - I.grabReach) / (I.nearReach - I.grabReach), 0, 1);
      want = h.focus ? 1 : 0.12 + 0.5 * close * close;
    } else if (hint) {
      dot.position.copy(hint.pos).addScaledVector(_d.subVectors(this.player.head, hint.pos).normalize(), 0.02);
      want = 0.1 + 0.4 * hint.close * hint.close;
    }
    u.a += (want - u.a) * Math.min(1, dt * (want > u.a ? 14 : 8));
    u.pop = Math.max(0, u.pop - dt * 5);
    dot.visible = u.a > 0.01;
    if (!dot.visible) return;
    const pulse = h.focus ? 0.12 * Math.sin(t * 6) : hint ? 0.1 * Math.sin(t * 3) : 0;
    dot.material.opacity = Math.min(1, u.a * (0.62 + pulse));
    dot.scale.setScalar((0.045 + 0.035 * u.a) * (1 + 0.45 * u.pop * u.pop));
  }

  updateDesktop() {
    const head = this.player.head, view = this.player.viewDir;
    let best = null, bestScore = -Infinity;
    for (const it of this.items) {
      if (!it.enabled || it.vrOnly || (it.held && it !== this.desktopHeld)) continue;
      it.getHandle(_p);
      _d.subVectors(_p, head);
      const dist = _d.length();
      if (dist > it.desktopRange) continue;
      _d.divideScalar(dist || 1);
      const cos = _d.dot(view);
      const lim = Math.cos(THREE.MathUtils.degToRad(TUNING.interaction.desktopAngleDeg) * (1 + it.radius * 3));
      if (cos < lim) continue;
      const score = cos - dist * 0.02;
      if (score > bestScore && lineOfSight(head, _p, it.losSlack)) { bestScore = score; best = it; } // nada a través de los tabiques
    }
    this.desktopFocus = best;
    const B = this.player.house.bath, inBath = B && head.x < -0.75 && head.z < -2.35 && head.z > -4.45;
    const dh = this.desktopHeld?.desktopHint?.(this);
    if (dh) this.setHint(dh);
    else if (this.desktopHeld?.onAttack) this.setHint('E: soltar · clic: golpear · clic dcho.: apoyar');
    else if (this.desktopHeld) this.setHint('E: soltar');
    else this.setHint(best ? `E: ${best.label}` : inBath && B.mouse && B.mouse.state !== 'hidden' ? 'Q: acercar la mano' : '');
  }

  desktopUse() {
    if (this.renderer.xr.isPresenting) return;
    if (this.desktopHeld) {
      this.desktopHeld.onUse(this);
      return;
    }
    this.desktopFocus?.onUse(this);
  }

  setHint(text) {
    if (text !== this.lastHint) {
      this.lastHint = text;
      this.onHint(text);
    }
  }

  // ¿alguna mano sujeta este objeto?
  holding(it) {
    return this.hands.some((h) => h.held === it) || this.desktopHeld === it;
  }

  // Mano que lleva la palmatoria: la izquierda (o la única conectada)
  candleHand() {
    const on = this.hands.filter((h) => h.connected);
    const hand = on.find((h) => h.side === 'left') || on[0] || null;
    for (const h of this.hands) h.holdsCandle = h === hand;
    return hand;
  }

  // Carga los modelos de las manos y devuelve un par de manos de muestra para
  // compilar ya su shader (si no, el primer fotograma en VR daría un tirón)
  async warmup() {
    const [left, right] = await preloadHands();
    if (!this.dRig) { // la mano de pantalla (tecla Q)
      this.dRig = new HandRig(right, 'right', handsMaterial());
      this.dRig.root.visible = false;
      this.camera.add(this.dRig.root);
    }
    const g = new THREE.Group();
    for (const [tpl, side, x] of [[left, 'left', -0.15], [right, 'right', 0.15]]) {
      const rig = new HandRig(tpl, side, handsMaterial());
      rig.root.position.set(x, -0.25, -0.5);
      g.add(rig.root);
    }
    return g;
  }
}
