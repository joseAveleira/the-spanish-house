// La palmatoria que lleva el jugador.
//
// En VR va en la mano izquierda, con el índice en el aro y el pulgar encima: se inclina con
// la muñeca (con un poco de holgura, para que no tiemble, y algo de peso). La llama siempre
// sube recta, se ladea al mover la vela (a contraviento) y tiembla más cuanto más deprisa;
// si la sacudes fuerte o la vuelcas, se apaga. Se enciende como de verdad: metiendo la mecha
// en otra llama un momento (o tu llama en la mecha de otra vela) o con las cerillas.
// En pantalla va delante de la cámara; F la apaga/enciende y E enciende la vela que miras.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import { palmatoria } from '../world/props.js';
import { Flame, makeFlicker } from '../world/fx.js';
import * as L from '../world/layout.js';

const UP = new THREE.Vector3(0, 1, 0);
const _fp = new THREE.Vector3(), _fd = new THREE.Vector3(), _fn = new THREE.Vector3();
const _v = new THREE.Vector3(), _u = new THREE.Vector3(), _ax = new THREE.Vector3(), _a = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3();
const _qr = new THREE.Quaternion(), _qt = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _q = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _e = new THREE.Euler();

// Postura «neutra» de la mano que lleva la vela (mango del mando ~40° hacia arriba, mirando
// al frente): en ella la palmatoria va derecha; la holgura absorbe lo que te apartes
const NEUTRAL = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.7, 0, 0, 'YXZ'));
const PLAY = THREE.MathUtils.degToRad(10); // holgura del aro: hasta aquí se queda derecha

export class HandCandle {
  constructor({ scene, camera, house, audio, bus, R }) {
    this.camera = camera;
    this.house = house;
    this.audio = audio;
    this.bus = bus;
    this.interaction = null; // lo asigna main (la mano que la lleva, para vibrar)
    this.fx = null; // humo al apagarse (main)
    const pal = palmatoria(R);
    this.group = new THREE.Group();
    this.group.name = 'palmatoria';
    this.group.add(pal.group);
    this.anchor = pal.anchor;
    this.glowParts = pal.glow; // la cera encendida arriba y la punta del pabilo
    this.loop = pal.loop; // centro del aro (en VR, en el índice)
    this.flame = new Flame({ seed: 13, glowSize: 0.2, glowOpacity: 0.5 });
    this.flame.group.position.copy(pal.anchor.position);
    this.group.add(this.flame.group);
    this.light = new THREE.PointLight(0xffa04a, TUNING.light.playerCandle, TUNING.light.playerCandleRange, TUNING.light.playerCandleDecay);
    this.light.position.copy(pal.anchor.position).add(new THREE.Vector3(0, 0.02, 0));
    this.group.add(this.light);
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    scene.add(this.group);
    this.flicker = makeFlicker(41, { speed: 10, depth: 0.3 });
    this.on = true;
    this.relightGlow = 1; // la llama crece poco a poco al encenderse
    this.onHand = false;
    this.wick = new THREE.Vector3(); // base de la llama (mundo)
    this.offQ = null; // giro de la palmatoria respecto a la mano (se mide una vez por modelo)
    this.offFor = null;
    // la llama: velocidad de la mecha, inclinación (x, z del mundo) y hacia dónde
    this.prevWick = new THREE.Vector3();
    this.hasPrev = false;
    this.vel = new THREE.Vector3();
    this.lean = new THREE.Vector2();
    this.leanYaw = 0;
    this.swingT = 0;
    this.tiltT = 0;
    this.heat = new Map(); // calor acumulado al juntar mecha y llama (por fuente)
    this.gustLean = new THREE.Vector2(); // ráfaga (puerta que se abre de golpe)
    this.gustT = 0;
    this.blowOutAt = 0;
    this.buzzT = 0;
    this.hint = null; // vela apagada a tiro de tu llama: { pos, close } (brillo de ayuda)
  }

  // ------------------------------------------------------------------ colocación
  // VR: en el índice de la mano (hand) · sin modelo de mano: sobre el mando (grip) ·
  // pantalla: delante de la cámara
  place(dt, { hand, grip, head, viewDir, inVR, bob, crouch = 0 }) {
    const c = this.group;
    let onHand = false;
    if (inVR && hand?.rig) {
      this.placeOnHand(hand, dt);
      onHand = true;
    } else if (inVR && grip) {
      grip.updateMatrixWorld(true);
      c.position.set(0, -0.01, -0.04).applyMatrix4(grip.matrixWorld);
      _e.setFromQuaternion(grip.getWorldQuaternion(_q), 'YXZ');
      c.rotation.set(0, _e.y, 0);
    } else {
      // (agachada: más cerca y más arriba respecto a los ojos, que la vela no se vaya bajo el suelo)
      c.position.set(-0.27 + 0.07 * crouch, -0.36 + 0.26 * crouch + (inVR ? 0 : Math.sin(bob * 0.5) * 0.006), -0.62 + 0.24 * crouch);
      this.camera.localToWorld(c.position);
      // pegado a una pared: se acerca al cuerpo en vez de atravesarla
      for (let k = 0; k < 8 && !L.inOpenSpace(c.position.x, c.position.z, 0.05); k++) c.position.lerp(head, 0.2);
      if (c.position.y < 0.02) c.position.y = 0.02; // (mirando al suelo, se queda encima)
      c.rotation.set(0, Math.atan2(-viewDir.x, -viewDir.z) + 0.4, 0);
    }
    this.onHand = onHand;
    c.updateMatrixWorld(true);
    this.anchor.getWorldPosition(this.wick);
  }

  placeOnHand(hand, dt) {
    const c = this.group, rig = hand.rig;
    hand.candleObj = c;
    rig.fingerFrame('index', _fp, _fd, _fn);
    rig.root.getWorldQuaternion(_qr);
    if (this.offFor !== rig) { this.offQ = this.neutralOffset(_qr, _fd, _fn); this.offFor = rig; }
    // rígida con la mano (el pulgar la sujeta sobre el aro)…
    _qt.copy(_qr).multiply(this.offQ);
    // …con holgura: poco inclinada, se queda derecha; más, se inclina lo que sobra (suave)
    _u.copy(UP).applyQuaternion(_qt);
    const tilt = _u.angleTo(UP);
    if (tilt > 1e-4) {
      const back = PLAY * Math.tanh(tilt / PLAY);
      _ax.crossVectors(_u, UP).normalize();
      _qt.premultiply(_qa.setFromAxisAngle(_ax, back));
    }
    // …y algo de peso: la sigue con un pelín de retraso
    if (!this.onHand) c.quaternion.copy(_qt);
    else c.quaternion.slerp(_qt, 1 - Math.exp(-dt * 16));
    // el aro, en el dedo (y cae un poco sobre él)
    c.position.copy(this.loop).applyQuaternion(c.quaternion).negate().add(_fp);
    c.position.addScaledVector(_y.copy(UP).applyQuaternion(c.quaternion), -0.004);
  }

  // Giro de la palmatoria respecto a la mano para que en la postura neutra vaya derecha (el
  // aro a lo largo del dedo y la vela del lado de la palma), a partir del dedo de ahora
  neutralOffset(qRoot, dir, palm) {
    const inv = _q.copy(qRoot).invert();
    const d = _a.copy(dir).applyQuaternion(inv).applyQuaternion(NEUTRAL);
    const p = _v.copy(palm).applyQuaternion(inv).applyQuaternion(NEUTRAL);
    _z.set(d.x, 0, d.z);
    if (_z.lengthSq() < 1e-6) _z.set(-p.x, 0, -p.z);
    _z.normalize();
    _y.copy(UP);
    _x.crossVectors(_y, _z);
    if (_x.dot(p) > 0) { _z.negate(); _x.negate(); } // la palmatoria, del lado de la palma
    const level = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    return NEUTRAL.clone().invert().multiply(level);
  }

  // Una ráfaga en pos (una puerta que se abre de golpe): la llama se tumba hacia allí y, si
  // es fuerte y estás cerca, un instante después se apaga
  gust(pos, { radius = 2.5, strength = 1, delay = 0.13 } = {}) {
    const d = pos.distanceTo(this.wick);
    if (d > radius) return;
    const k = strength * (1 - d / radius);
    _v.subVectors(pos, this.wick);
    _v.y = 0;
    if (_v.lengthSq() < 1e-6) _v.set(1, 0, 0);
    _v.normalize();
    this.gustLean.set(_v.x, _v.z).multiplyScalar(Math.min(0.95, 0.45 + k));
    this.gustT = Math.max(0.22, delay + 0.06);
    if (k > 0.3 && this.on) this.blowOutAt = delay;
  }

  // Un salto que no es movimiento de verdad (giro brusco con el stick, recentrar, entrar o salir
  // de VR): la llama no lo nota como viento
  jump() { this.hasPrev = false; }

  // ------------------------------------------------------------------ la llama
  update(dt, t, { playing, moving, sees, head, keys, inVR, matchbox }) {
    const T = TUNING.candle, c = this.group;
    // velocidad de la mecha → la llama se ladea a contraviento y tiembla
    if (this.hasPrev && dt > 0) {
      _v.subVectors(this.wick, this.prevWick).divideScalar(dt);
      if (_v.lengthSq() > 100) _v.set(0, 0, 0); // un salto (teletransporte): no es viento
      this.vel.lerp(_v, 1 - Math.exp(-dt * 12));
    }
    this.prevWick.copy(this.wick);
    this.hasPrev = true;
    const speed = this.vel.length();
    const lk = T.leanPerSpeed * (this.onHand ? 1 : 0.5); // en pantalla gira con la vista: que se ladee menos
    let tx = -this.vel.x * lk, tz = -this.vel.z * lk;
    if (this.gustT > 0) { this.gustT -= dt; tx = this.gustLean.x; tz = this.gustLean.y; } // la ráfaga manda
    const tl = Math.hypot(tx, tz);
    if (tl > 0.95) { tx *= 0.95 / tl; tz *= 0.95 / tl; }
    const k = 1 - Math.exp(-dt * 9);
    this.lean.x += (tx - this.lean.x) * k;
    this.lean.y += (tz - this.lean.y) * k;
    const g = this.lean.length();
    if (g > 0.03) this.leanYaw = Math.atan2(-this.lean.y, this.lean.x); // el +X de la llama, hacia donde se ladea
    // la llama, recta hacia arriba en el mundo y girada hacia su lado
    this.flame.group.quaternion.copy(c.quaternion).invert().multiply(_q.setFromAxisAngle(UP, this.leanYaw));
    this.flame.gust = g;
    // brillo
    this.relightGlow = Math.min(1, this.relightGlow + dt * 1.3);
    const f = this.flicker(t, Math.min(1, speed * 0.35 + (moving ? 0.15 : 0))) * this.relightGlow;
    this.light.intensity = this.on ? TUNING.light.playerCandle * f : 0;
    if (this.glowParts) { // la cera se apaga con la llama (y parpadea con ella)
      this.glowParts.wax.emissiveIntensity = this.on ? 0.9 * f : 0;
      this.glowParts.tip.visible = this.on;
    }
    this.flame.group.scale.setScalar(0.5 + 0.5 * this.relightGlow);
    this.flame.update(t, f);
    if (this.blowOutAt > 0) { this.blowOutAt -= dt; if (this.blowOutAt <= 0) this.blowOut('gust'); }
    if (!playing) return;
    // se apaga si la sacudes fuerte un momento o si la vuelcas (solo en la mano, en VR: en pantalla
    // va pegada a la cámara y girar la vista no es sacudirla)
    if (this.on && this.onHand) {
      this.swingT = speed > T.swingSpeed ? this.swingT + dt : Math.max(0, this.swingT - dt * 2);
      if (this.swingT > T.swingTime) this.blowOut('swing');
      const up = _u.copy(UP).applyQuaternion(c.quaternion).y;
      this.tiltT = up < Math.cos(THREE.MathUtils.degToRad(T.tiltOutDeg)) ? this.tiltT + dt : 0;
      if (this.tiltT > T.tiltTime) this.blowOut('tilt');
    }
    this.checkFlames(dt, { sees, head, keys, inVR, matchbox });
  }

  // ¿está p dentro de la llama que nace en base (con su inclinación)? La llama mide unos 3 cm y
  // el aire caliente sigue un poco más arriba
  inFlame(base, lean, p) {
    const T = TUNING.candle, dy = p.y - base.y;
    if (dy < -0.01 || dy > T.flameReach) return false;
    const h = Math.max(0, dy);
    const ax = base.x + lean.x * h * 0.6, az = base.z + lean.y * h * 0.6;
    return Math.hypot(p.x - ax, p.z - az) < T.touchRadius + h * 0.15;
  }

  // Encender por contacto (en los dos sentidos), con las cerillas o, en pantalla, con teclas
  checkFlames(dt, { sees, head, keys, inVR, matchbox }) {
    const T = TUNING.candle;
    const hand = inVR ? this.interaction?.candleHand() : null;
    let heating = 0, hint = null, hintD = 0.25;
    for (const f of this.house.flameSources) {
      let hot = false;
      if (!this.on && f.isLit()) hot = this.inFlame(f.pos, ZERO2, this.wick); // tu mecha en su llama
      else if (this.on && !f.isLit() && f.ignite) {
        hot = this.inFlame(this.wick, this.lean, f.pos); // tu llama en su mecha
        const d = f.pos.distanceTo(this.wick);
        if (d < hintD) { hintD = d; hint = f.pos; }
      }
      let h = this.heat.get(f) || 0;
      h = hot ? h + dt : Math.max(0, h - dt * 2);
      if (h > T.igniteTime) {
        h = 0;
        if (!this.on) this.relight('flame');
        else { f.ignite(); hand?.haptic(0.35, 40); }
      }
      this.heat.set(f, h);
      if (hot) heating = Math.max(heating, h / T.igniteTime);
    }
    // chisporroteo en la mano mientras prende
    this.buzzT -= dt;
    if (heating > 0 && this.buzzT <= 0) { hand?.haptic(0.05 + 0.1 * heating, 10); this.buzzT = 0.08; }
    this.hint = hint ? { pos: hint, close: 1 - hintD / 0.25 } : null;
    // cerillas en la mano, junto a la mecha
    if (!this.on && matchbox && matchbox.object.getWorldPosition(_a).distanceTo(this.wick) < 0.13) this.relight('match');
    // en pantalla: con la vela encendida y una vela apagada delante, E la enciende
    if (!inVR && this.on && keys.has('KeyE')) {
      for (const f of this.house.flameSources) {
        if (!f.isLit() && f.ignite && f.pos.distanceTo(head) < 1.2 && sees(f.pos, 0.9)) f.ignite();
      }
    }
  }

  // ------------------------------------------------------------------ encender/apagar
  blowOut(reason = 'player') {
    if (!this.on) return;
    this.on = false;
    this.flame.visible = false;
    this.swingT = this.tiltT = 0;
    this.fx?.smoke?.({ position: this.wick.clone() });
    if (this.audio.started) {
      if (reason === 'player') this.audio.candle(false, this.headRef);
      else this.audio.sfx?.flameWhoosh?.(this.wick.clone()); // la apaga el golpe de aire
    }
    if (reason === 'swing' || reason === 'tilt') this.interaction?.candleHand()?.haptic(0.25, 30);
    this.bus?.emit('candle:out', { who: 'player', reason, position: this.wick.clone() });
  }

  relight(source = 'flame') {
    if (this.on) return;
    this.on = true;
    this.flame.visible = true;
    this.relightGlow = 0.15;
    this.heat.clear();
    if (this.audio.started) {
      if (source === 'match') this.audio.candle(true, this.headRef);
      else this.audio.sfx?.flameWhoosh?.(this.wick);
    }
    this.interaction?.candleHand()?.haptic(0.4, 45);
    this.bus?.emit('candle:lit', { who: 'player', reason: source, position: this.wick.clone() });
  }
}
const ZERO2 = new THREE.Vector2();
