// Segundo puzle: el rosario de la abuela y su muñeca (el dormitorio).
//
// Al volver del baño (tras la niña del rincón), la primera vez que entras en el dormitorio las velas
// del cuarto se encienden solas, una tras otra, y la cabeza de porcelana de la muñeca cruje al
// girarse hacia ti. El rosario cuelga del cabecero de la cama 1 y la muñeca está sentada en esa
// cama, al lado, mirando.
//   · Si vas a cogerlo mientras te mira, sopla: su soplido cruza el cuarto (te pasa rozando) y apaga
//     las velas una tras otra, de la más cercana a la más lejana, y al final la tuya.
//   · Si aun así lo coges, salta a tu mano y te muerde: chillido, tu quejido, la vista que se
//     enrojece y late (systems/hurt.js), el rosario se te cae y ella acaba en el suelo, boca arriba.
//   · Cómo se hace lo cuenta la carta del médico (letter.js) y lo dice algo arañado en la pared, que
//     solo se ve con la vela («QUE NO TE VEA»): hay que ponerla antes boca abajo. Así no ve, y el rosario se deja
//     coger: un suspiro, las velas se encienden solas y, tras la puerta C, alguien vuelve a rezar.
//     Y en cuanto dejas de mirarla, la muñeca ya no está boca abajo: está sentada, mirándote.
// Si la dejas en otro sitio sin ponerla boca abajo, cuando no miras vuelve sola a su sitio en la cama.
// Ajustes: TUNING.rosary (el daño, TUNING.hurt). Avisa por el bus: 'rosary:candles', 'rosary:blow',
// 'doll:bite' (lo recoge main → hurt), 'rosary:attack', 'rosary:taken'.
import * as THREE from 'three';
import * as L from '../layout.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();
const AX = V(1, 0, 0), AY = V(0, 1, 0), AZ = V(0, 0, 1);
const DOOR_C = V(L.CORR.x0 - 0.1, 1.3, L.DOOR_C.z); // tras la puerta C (donde rezan)
const ease = (u) => 1 - (1 - u) * (1 - u);

export function buildRosary(H, { doll, dollItem, rosaryItem, roomFlames }) {
  const { audio, bus, state: houseState, supportAt, markShadowsNear } = H;
  const T = TUNING.rosary;
  // el centro de la cabeza, en coordenadas de la muñeca (medido con ella en su sitio)
  doll.group.updateWorldMatrix(true, true);
  const headLocal = doll.head?.parent ? doll.group.worldToLocal(doll.head.getWorldPosition(V())).add(V(0, 0.05, 0)) : V(-0.008, 0.25, -0.011);
  const st = {
    clock: 0, player: null, interaction: null,
    act: CFG.bedroomAct ? 'armed' : 'idle', // las velas que se encienden solas: idle → armed (tras la niña) → done
    solved: false, blowCool: 0, attackCool: 0,
    pending: null, // un agarre del rosario que se resuelve en el fotograma siguiente
    attack: null,
    seq: [], buzz: [],
    unseen: 0, unseenSolved: 0, sat: false,
    held: false, // otro guion la lleva (stalker.js): aquí no se la toca
    shy: false, shyT: -9,
  };
  const later = (sec, fn) => st.seq.push({ at: st.clock + sec, fn });
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };
  if (CFG.virginAct || CFG.act3) { st.solved = true; st.act = 'done'; st.sat = true; } // (?virgen, ?despacho: el rosario ya es tuyo)
  const buzz = (h, pattern) => { if (h?.haptic) for (const [t, a, ms] of pattern) st.buzz.push({ at: st.clock + t, h, a, ms }); };
  const dollHead = (out) => { doll.group.updateWorldMatrix(true, false); return out.copy(headLocal).applyMatrix4(doll.group.matrixWorld); };
  const awake = () => !dollItem.faceDown(T.faceDownY); // boca abajo no ve
  const anyLight = () => !!st.player?.candleOn || roomFlames.some((f) => f.isLit());
  const inBedroom = () => !!st.player && st.player.head.x > L.BED.x0 + 0.35;

  // la cabeza de porcelana se gira hacia p (y cruje)
  function turnHeadTo(p) {
    const local = doll.group.worldToLocal(_d.copy(p));
    houseState.dollYaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -1.4, 1.4);
  }
  // aparta la cabeza de p (el rosario: no lo soporta)
  function turnHeadAway(p) {
    const local = doll.group.worldToLocal(_d.copy(p));
    const a = Math.atan2(local.x, local.z) + Math.PI;
    houseState.dollYaw = THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.4, 1.4);
  }
  function creak(pos, gain = 1) {
    if (!audio?.samples?.play('porcelain', pos, { gain: T.creakGain * gain, ref: 0.6, roll: 1.3, cat: 'doll' })) audio?.creak?.(pos, 0.18 * gain);
  }
  function giggle(pos, id = 'giggle_3', gain = 0.8) {
    audio?.samples?.play('giggle', pos, { id, gain, ref: 0.9, roll: 1.1, cat: 'girl' });
  }

  // ---------------------------------------------------------------- las velas del cuarto
  // se encienden solas, una tras otra (la de la mesilla, luego las de la cómoda)
  function lightRoom(delay = 0) {
    roomFlames.forEach((f, k) => later(delay + k * T.lightGap, () => { if (!f.isLit()) f.light(); }));
  }

  // el soplido: cruza el cuarto y las apaga de la más cercana a la más lejana; la tuya también
  function blow() {
    st.blowCool = T.blowCooldown;
    hold(4);
    const head = dollHead(V());
    turnHeadTo(st.player.head);
    creak(head);
    audio?.blowOut?.(head.clone(), T.blowGain, 'doll');
    const eye = st.player.head;
    const by = _b.subVectors(eye, head).setY(0).normalize();
    audio?.sfx?.rushBy?.([head.clone(), V(eye.x - by.z * 0.2, eye.y - 0.1, eye.z + by.x * 0.2), eye.clone().addScaledVector(by, 2.2)], { duration: 0.65, gain: T.rushGain });
    for (const f of roomFlames) if (f.isLit()) later(0.12 + f.pos.distanceTo(head) / T.blowWave, () => f.out({ sound: false }));
    if (st.player.candleOn) {
      later(0.08 + st.player.wick.distanceTo(head) / T.blowWave, () => {
        // la ráfaga, entre ella y tu vela: la llama se tumba un instante y se apaga
        const w = st.player.wick;
        _c.subVectors(dollHead(_d), w).setY(0).normalize().multiplyScalar(0.25).add(w);
        bus?.emit('house:gust', { position: _c.clone(), radius: 1, strength: 1.5, delay: 0.1 });
      });
    }
    bus?.emit('rosary:blow', { position: head });
  }

  // ---------------------------------------------------------------- el rosario en la mano
  function reaching() {
    const I = st.interaction, p = st.player;
    if (!I || !p) return null;
    if (I.renderer.xr.isPresenting) {
      for (const h of I.hands) if (h.connected && !h.held && h.near === rosaryItem && h.nearReach < T.reach) return h;
      return null;
    }
    if (I.desktopFocus === rosaryItem && !I.desktopHeld && rosaryItem.getHandle(_a).distanceTo(p.head) < T.desktopReach) return I.desktopHand;
    return null;
  }

  // en el primer acto no se deja coger (es del segundo: tras la niña del rincón); así no hay forma
  // de saltarse el orden ni de llevárselo antes de tiempo
  rosaryItem.enabled = st.act !== 'idle';

  const baseGrabCb = rosaryItem.onGrabCb;
  rosaryItem.onGrabCb = (it) => {
    baseGrabCb?.(it);
    if (st.solved || st.act === 'idle') return;
    if (!awake()) solve(it.held);
    else st.pending = { hand: it.held }; // (al fotograma siguiente: no se suelta nada a mitad de un agarre)
  };

  // se te cae de la mano (en pantalla, de delante de la cámara)
  function dropRosary(hand) {
    const I = st.interaction;
    if (!I) return;
    if (hand?.side === 'desktop') { if (I.desktopHeld === rosaryItem) rosaryItem.onUse(I); }
    else if (hand && hand.held === rosaryItem) {
      I.release(hand);
      hand.pressAge = Infinity; // (aunque sigas apretando no vuelve a cogerlo: hay que soltar y apretar otra vez)
    }
  }

  // ya te ha mordido hace nada: te lo arranca de la mano con un soplo frío
  function tearAway(hand) {
    dropRosary(hand);
    if (st.clock - (st.tearAt ?? -9) < 0.6) return; // (un soplo, no una ráfaga de ellos)
    st.tearAt = st.clock;
    hand?.haptic?.(0.45, 60);
    audio?.blowOut?.(rosaryItem.getHandle(_a).clone(), T.blowGain * 0.6, 'doll');
  }

  // ---------------------------------------------------------------- el ataque
  // su luz mientras te muerde (las velas ya están apagadas): fría y temblona, delante de su cara,
  // para que la veas. Es la de las velas de la cómoda, prestada y devuelta tal cual (como hace la
  // niña del baño: ni una luz más, ni shaders que compilar)
  const lend = { light: null, pos: V(), color: new THREE.Color(), distance: 0, decay: 2 };
  function borrow() {
    const l = H.lights?.commode;
    if (!l || lend.light || CFG.quality === 'low') return;
    lend.light = l;
    lend.pos.copy(l.position); lend.color.copy(l.color); lend.distance = l.distance; lend.decay = l.decay;
    l.color.setHex(0xc9d8ff); l.distance = 2.2; l.decay = 2;
  }
  function giveBack() {
    const l = lend.light;
    if (!l) return;
    l.position.copy(lend.pos); l.color.copy(lend.color); l.distance = lend.distance; l.decay = lend.decay;
    lend.light = null;
  }

  function attack(hand) {
    const I = st.interaction;
    st.attackCool = T.attackCooldown;
    hold(5);
    dropRosary(hand);
    // si la llevabas tú, se te escapa
    if (I?.desktopHeld === dollItem) dollItem.onUse(I);
    for (const h of I?.hands || []) if (h.held === dollItem) I.release(h);
    dollItem.enabled = false;
    dollItem.frozen = true;
    dollItem.falling = false;
    dollItem.home.attach(doll.group);
    dollItem.onGrabCb?.(dollItem); // (como al cogerla: deja su sombra estática hasta que se pose)
    st.attack = { t: 0, hand, from: { p: doll.group.position.clone(), q: doll.group.quaternion.clone() }, ph: Math.random() * 6 };
    if (anyLight() && st.blowCool <= T.blowCooldown - 1.5) blow(); // si aún había luz, la apaga de un soplo
    borrow();
    const at = biteAnchor(hand, V());
    if (!audio?.samples?.play('doll_shriek', at, { gain: T.shriekGain, ref: 0.8, roll: 1.2, cat: 'doll' })) {
      audio?.samples?.play('giggle', at, { id: 'giggle_1', rate: 0.62, gain: 1.4, ref: 0.8, roll: 1.2, cat: 'doll' }); // (sin grabación: su risa, grave y deformada)
    }
    audio?.sfx?.latchClick?.(at, { gain: 0.5, when: 0.04 }); // los dientes de porcelana
    bus?.emit('doll:bite', { strength: 1, side: hand?.side });
    buzz(hand, [[0, 1, 220], [0.24, 0.8, 80], [0.38, 0.95, 90], [0.52, 0.7, 70], [0.66, 0.85, 80], [0.8, 0.55, 60], [0.92, 0.35, 40]]);
    for (const o of I?.hands || []) if (o !== hand && o.connected) o.haptic(0.4, 100);
    bus?.emit('rosary:attack', { side: hand?.side });
  }

  // dónde muerde: en tu mano (VR) o, en pantalla, delante de tu cara (la mano de pantalla no tiene sitio)
  function biteAnchor(hand, out) {
    const p = st.player;
    return hand?.side !== 'desktop' && hand?.position ? out.copy(hand.position) : out.copy(p.head).addScaledVector(p.viewDir, 0.36).add(_d.set(0, -0.1, 0));
  }

  // dónde va la muñeca mordiéndote: la cabeza en tu mano, la cara hacia tus ojos, el cuerpo colgando
  function bitePose(hand, outP, outQ) {
    const eye = st.player.head;
    const anchor = biteAnchor(hand, _a);
    const f = _b.subVectors(eye, anchor).normalize();
    const u = _c.copy(AY).addScaledVector(f, -f.y).normalize();
    const x = _d.crossVectors(u, f);
    outQ.setFromRotationMatrix(_m.makeBasis(x, u, f));
    const head = anchor.addScaledVector(f, 0.03).add(_d.set(0, -0.02, 0));
    outP.copy(headLocal).applyQuaternion(outQ).negate().add(head);
  }

  const _tp = V(), _tq = new THREE.Quaternion();
  function runAttack(dt) {
    const a = st.attack;
    a.t += dt;
    bitePose(a.hand, _tp, _tq);
    const g = doll.group;
    if (a.t < T.leapTime) { // salta a tu mano
      const u = ease(a.t / T.leapTime);
      g.position.lerpVectors(a.from.p, _tp, u);
      g.quaternion.slerpQuaternions(a.from.q, _tq, u);
    } else if (a.t < T.leapTime + T.biteTime) { // te muerde y se sacude
      const s = a.t * 1.0 + a.ph;
      g.quaternion.copy(_tq).multiply(_q.setFromAxisAngle(AX, 0.14 * Math.sin(s * 31))).multiply(_q2.setFromAxisAngle(AZ, 0.11 * Math.sin(s * 23 + 1)));
      g.position.copy(_tp).add(_d.set(Math.sin(s * 41) * 0.006, Math.sin(s * 37 + 2) * 0.006, Math.sin(s * 29 + 4) * 0.004));
      houseState.dollYaw = 0.32 * Math.sin(s * 38);
    } else { endAttack(); return; }
    g.updateMatrixWorld(true);
    if (lend.light) { // su luz, un palmo delante de la cara, hacia ti
      const head = dollHead(_a), eye = st.player.head;
      lend.light.position.copy(head).addScaledVector(_b.subVectors(eye, head).normalize(), 0.22);
      lend.light.intensity = T.attackLight * Math.min(1, a.t / T.leapTime) * (0.55 + 0.45 * Math.random());
    }
  }

  // te suelta: cae lejos de ti, boca arriba
  function endAttack() {
    const a = st.attack;
    st.attack = null;
    giveBack();
    const away = _b.subVectors(doll.group.position, st.player.head).setY(0);
    if (away.lengthSq() < 1e-6) away.set(1, 0, 0);
    away.normalize();
    dollItem.frozen = false;
    dollItem.falling = true;
    dollItem.vel.copy(away).multiplyScalar(1.3).add(_c.set(0, 1.1, 0));
    if (a.hand?.velocity) dollItem.vel.addScaledVector(a.hand.velocity, 0.25);
    dollItem.spin.set(0, 0, 0);
    dollItem.landPose = { pose: 'supine', yaw: Math.atan2(-away.x, -away.z) }; // la cabeza lejos, los pies hacia ti
    dollItem.enabled = true;
    houseState.dollYaw = 0;
    later(1.3, () => giggle(dollHead(_a).clone(), 'giggle_2', 0.7));
  }

  // ---------------------------------------------------------------- como se debe
  function solve(hand) {
    st.solved = true;
    hold(6);
    hand?.haptic?.(0.2, 40);
    audio?.blowOut?.(rosaryItem.getHandle(_a).clone().add(_b.set(0, 0.12, 0)), T.blowGain * 0.3, 'doll'); // un suspiro, muy flojo
    lightRoom(0.9);
    later(3.5, () => audio?.sfx?.murmur?.(DOOR_C, { duration: 16, gain: T.prayerGain }));
    bus?.emit('rosary:taken', {});
  }

  // ---------------------------------------------------------------- la muñeca, sola
  function returnHome({ creak: withCreak = true } = {}) {
    const was = doll.group.position.clone();
    dollItem.home.attach(doll.group);
    doll.group.position.copy(doll.home.pos);
    doll.group.quaternion.copy(doll.home.quat);
    doll.group.updateMatrixWorld(true);
    dollItem.pose = 'sit';
    houseState.dollYaw = 0;
    if (withCreak) creak(doll.home.pos, 0.6);
    markShadowsNear?.(was, 2);
    markShadowsNear?.(doll.home.pos, 2);
  }

  function watchDoll(dt) {
    const p = st.player;
    if (st.held) return;
    if (!p || st.attack || dollItem.held || dollItem.falling || !dollItem.enabled) { st.unseen = st.unseenSolved = 0; return; }
    const pos = doll.group.position, head = dollHead(_a);
    // ya sentada, mirándote: si le acercas el rosario, aparta la cabeza con un crujido (no lo
    // soporta); al alejarlo, vuelve a mirarte. Así se ve, sin peligro, lo que el rosario le hace
    if (st.solved && st.sat) {
      const r = (rosaryItem.held || rosaryItem.wrapped) && rosaryItem.object.visible ? rosaryItem.object.getWorldPosition(_b) : null; // (en la mano o enrollado en la muñeca)
      // con holgura (se aparta por debajo de shyDist - 0,1 m y vuelve pasados shyDist + 0,15 m) y como
      // mucho un cambio cada 0,6 s: el temblor de la mano no la hace cabecear ni crujir sin parar
      const dr = r ? r.distanceTo(head) : Infinity;
      const near = st.shy ? dr < T.shyDist + 0.15 : dr < T.shyDist - 0.1;
      if (near !== st.shy && st.clock - st.shyT > 0.6) {
        st.shy = near;
        st.shyT = st.clock;
        if (near) { turnHeadAway(r); creak(head, 0.7); } else { turnHeadTo(p.head); creak(head, 0.35); }
      }
    }
    // tras coger el rosario: en cuanto no la miras, se ha sentado sola, mirándote
    if (st.solved && !st.sat) {
      st.unseenSolved = !p.sees(head, 0.3) && p.head.distanceTo(pos) > 1.0 ? st.unseenSolved + dt : 0;
      if (st.unseenSolved > 2.5) {
        st.sat = true;
        const ground = supportAt ? supportAt(pos.x, pos.z, pos.y + 0.1) : 0;
        dollItem.placeAt(pos.clone(), 'sit', Math.atan2(p.head.x - pos.x, p.head.z - pos.z), ground);
        markShadowsNear?.(pos);
        houseState.dollYaw = 0;
        creak(dollHead(_a), 0.7);
        later(1.6, () => giggle(dollHead(_a).clone(), 'giggle_3', 0.6));
      }
      return;
    }
    // la dejaste en otro sitio, sin ponerla boca abajo: vuelve a la cama cuando no miras
    const away = pos.distanceTo(doll.home.pos) > 0.25;
    if (!away || !awake()) { st.unseen = 0; return; }
    const seen = p.sees(head, 0.35) || p.sees(doll.home.pos, 0.35);
    const far = p.head.distanceTo(pos) > 1.4 && p.head.distanceTo(doll.home.pos) > 1.4;
    st.unseen = !seen && far ? st.unseen + dt : 0;
    if (st.unseen > T.returnAfter) { st.unseen = 0; returnHome(); }
  }

  // ---------------------------------------------------------------- cada fotograma
  bus?.on('bathgirl:done', () => {
    if (st.act !== 'idle') return;
    st.act = 'armed';
    rosaryItem.enabled = true;
    // la muñeca, otra vez sentada en su sitio (si en el primer acto la dejaste por ahí, o boca abajo):
    // estás en el baño, no lo ves
    if (!dollItem.held && !st.attack) returnHome({ creak: false });
  });

  function update(dt, t, playing = true) {
    if (!playing) { if (lend.light) lend.light.intensity = 0; return; } // en pausa, todo espera (y su luz, apagada)
    st.clock += dt;
    st.blowCool -= dt;
    st.attackCool -= dt;
    for (let i = st.buzz.length - 1; i >= 0; i--) {
      const b = st.buzz[i];
      if (st.clock >= b.at) { b.h.haptic(b.a, b.ms); st.buzz.splice(i, 1); }
    }
    for (let i = st.seq.length - 1; i >= 0; i--) {
      if (st.clock >= st.seq[i].at) { const fn = st.seq[i].fn; st.seq.splice(i, 1); fn(); }
    }
    if (!st.player) return;
    // al volver del baño: las velas del cuarto se encienden solas
    if (st.act === 'armed' && !st.solved && inBedroom() && !(houseState.quiet > 0) && !st.attack) {
      st.act = 'done';
      hold(4);
      lightRoom(0.4);
      later(0.5 + roomFlames.length * T.lightGap, () => { if (awake() && !dollItem.held && !st.attack) { turnHeadTo(st.player.head); creak(dollHead(_a)); } });
      bus?.emit('rosary:candles', {});
    }
    if (st.pending) {
      const { hand } = st.pending;
      st.pending = null;
      if (rosaryItem.held === hand && !st.solved) {
        if (!st.attack && st.attackCool <= 0) attack(hand);
        else tearAway(hand);
      }
    }
    if (st.attack) runAttack(dt);
    else if (st.act !== 'idle' && !st.solved && st.blowCool <= 0 && anyLight() && awake() && reaching()) blow();
    watchDoll(dt);
  }

  return {
    get state() { return { act: st.act, solved: st.solved, attacking: !!st.attack, sat: st.sat, awake: awake(), pose: dollItem.pose }; },
    get attacking() { return !!st.attack; }, // (barato: stalker.js lo mira cada fotograma)
    doll, dollItem, rosaryItem, update,
    connect({ interaction, player }) { st.interaction = interaction; st.player = player; },
    // para pruebas y para ajustar
    debugCandles() { st.act = 'armed'; },
    debugBlow() { blow(); },
    debugAttack(side) {
      const I = st.interaction;
      const h = side ? I?.hands.find((x) => x.side === side) : I?.renderer.xr.isPresenting ? I.hands.find((x) => x.connected) : I?.desktopHand;
      st.attackCool = 0;
      attack(h || I?.desktopHand);
    },
    debugFaceDown() { const p = doll.group.position.clone(); dollItem.placeAt(p, 'prone', 0, supportAt ? supportAt(p.x, p.z, p.y + 0.1) : p.y); markShadowsNear?.(p); },
    debugHome() { returnHome(); },
    // para stalker.js: dejar de vigilarla (no vuelve sola a la cama) y que te muerda
    hold(v) { st.held = !!v; },
    bite(hand) {
      const I = st.interaction;
      st.attackCool = 0;
      attack(hand || I?.desktopHand);
    },
  };
}
