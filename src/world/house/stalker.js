// La muñeca te sigue por el pasillo (tras la llave de la Virgen, hasta que entras en el despacho).
//
// Solo se mueve cuando no la ves (fuera de la vista o tras un tabique): cada vez que te vuelves está
// un poco más cerca, en otra postura (sentada contra la pared, tirada boca arriba, a gatas...), y
// donde aparece suena su porcelana; la llama de tu vela se inclina hacia ella. Cuanto más cerca,
// más deprisa late el corazón en los mandos. Nunca aparece donde la verías ni a menos de un metro:
// si detrás de ti no hay sitio (el pasillo se acaba), espera.
//   · Con el rosario bendito en la muñeca (virgin.js) no pasa de un par de metros: cuando lo
//     intenta, el rosario la frena (una cuenta se raja, chasquido y un toque en la mano de la vela)
//     y ella vuelve atrás. Tres veces: a la tercera se rompe el hilo y las cuentas caen al suelo.
//   · Sin rosario (o roto), si te alcanza salta a tu mano y te muerde (rosary.js: bite), y vuelve a
//     empezar desde lejos.
// En el despacho no entra: se queda sentada en el umbral, mirando.
// Avisa por el bus: 'stalker:start', 'stalker:move', 'rosary:bead', 'rosary:snap', 'stalker:bite'.
// Ajustes: TUNING.stalker.
import * as THREE from 'three';
import * as L from '../layout.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _s = V(), _v = V(), _w = V();
const UP = V(0, 0.12, 0); // (a la altura del cuerpo: «¿la ves?»)
const UP_SND = V(0, 0.1, 0);
const POSES = ['sit', 'supine', 'sit', 'prone', 'sit', 'supine'];
const XS = [-0.38, 0.0, 0.38]; // pegada a una pared o en medio
// por dónde anda: el pasillo y el zaguán (hasta un paso del portón)
const Z_MIN = L.CORR.z0 + 0.5, Z_MAX = L.ZAGUAN.z1 - 0.45;
const DOOR_X = L.BED.x0 + 0.2, DOOR_Z = (L.BED_DOOR.z0 + L.BED_DOOR.z1) / 2; // la puerta del dormitorio, por dentro
const MIN_D = 1.0; // m: nunca aparece más cerca
const BITE_A = [0, 0.6, -0.6, 1.2, -1.2]; // rad desde «justo detrás»: de dónde salta a morderte
// z en el pasillo a la que se puede ir (si hay que acortar más de medio metro, NaN: ahí no cabe)
const along = (z) => { const c = THREE.MathUtils.clamp(z, Z_MIN, Z_MAX); return Math.abs(c - z) <= 0.5 ? c : NaN; };

export function buildStalker(H, { rosary, virgin, doorC, flameSources = [] }) {
  const { audio, bus, state: houseState, supportAt, markShadowsNear } = H;
  const T = TUNING.stalker;
  const { dollItem } = rosary;
  const st = {
    state: 'idle', // idle → armed (tras la llave) → stalk (en el pasillo) → threshold (estás en el despacho)
    clock: 0, player: null, interaction: null, hurt: null,
    unseen: 0, dist: T.startDist, at: 0, moves: 0, beads: T.beads, cool: 0, beat: 0, k: 0,
  };
  const inStudy = () => st.player && st.player.head.x < L.CORR.x0 - 0.05 && st.player.head.z < L.STUDY.z1;
  const inBedroom = () => st.player.head.x > L.BED.x0 + 0.3; // (pasada la puerta)

  if (CFG.act3) st.state = 'down';
  bus?.on('virgin:key', () => { if (st.state === 'idle') st.state = 'armed'; });

  // en la puerta C: con la llave metida, un tic justo detrás de ti y el corazón en las dos manos; al
  // soltarse el pestillo, salta a por ti... y el rosario se rompe (si aún tenía cuentas, te salva: ella
  // sale despedida pasillo abajo y queda boca abajo; si no, te muerde). Luego ya no se levanta
  bus?.on('doorC:keySeated', () => {
    if (st.state !== 'stalk' || !st.player) return;
    if (!dollItem.held && !rosary.attacking && !seen() && placeable(spotBehind(1.2, _a))) moveTo(_a, 'sit');
    for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(0.3, 60);
  });
  bus?.on('doorC:unlock', () => {
    if (st.state !== 'stalk' || !st.player) { if (st.state === 'armed') st.state = 'down'; return; }
    st.state = 'down';
    const p = st.player;
    if (virgin.wrapped && st.beads > 0) {
      st.beads = 0;
      const c = p.candle.getWorldPosition(_c).clone();
      audio?.samples?.play('doll_shriek', _b.copy(p.head).addScaledVector(p.viewDir, -0.6), { gain: 0.6, ref: 0.6, cat: 'doll' });
      snap(c);
      for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(0.8, 160);
      st.hurt?.startle?.({ strength: 0.7 });
      // despedida pasillo abajo, boca abajo (ciega: la regla de la abuela); sin sitio, donde está
      const away = (spotBehind(3.2, _b) || dollItem.object.position).clone();
      setTimeout(() => moveTo(away, 'prone'), 120);
    } else {
      const hand = biteHand();
      if (biteSpot(_a)) moveTo(_a, 'sit'); // (si detrás no hay sitio, salta desde donde esté)
      rosary.bite(hand);
      setTimeout(() => { if (!dollItem.held && spotBehind(3.2, _b)) moveTo(_b.clone(), 'prone'); }, 2600);
    }
  });

  // ¿la verías en pos (a ras de suelo)? Dentro de la vista, sin tabiques de por medio... y con luz:
  // tu vela encendida (no muy lejos), una llama a su lado o la bombilla del zaguán. Con la vela
  // apagada, es como cerrar los ojos: se mueve
  function visibleAt(pos) {
    const p = st.player;
    _v.copy(pos).add(UP);
    if (!p.sees(_v, T.seeCos) || !L.lineOfSight(p.head, _v)) return false;
    if (p.candleOn && p.head.distanceTo(_v) < T.litDist) return true;
    for (let i = 0; i < flameSources.length; i++) {
      const f = flameSources[i];
      if (f.isLit?.() && f.pos && f.pos.distanceTo(_v) < 1.6) return true;
    }
    const bulb = H.lights?.bulb;
    return !!bulb && bulb.intensity > 0.5 && bulb.position.distanceTo(_v) < 3;
  }
  function seen() { return visibleAt(dollItem.object.getWorldPosition(_a)); }

  // un sitio donde puede aparecer: a más de un metro de ti y donde no la verías (ni los pies ni la
  // cabeza, sentada)
  function placeable(s) {
    if (!s || Math.hypot(s.x - st.player.head.x, s.z - st.player.head.z) < MIN_D || visibleAt(s)) return false;
    _w.set(s.x, s.y + 0.4, s.z);
    return !visibleAt(_w);
  }

  // el sitio nuevo: detrás de ti, por el pasillo (o el zaguán), a la distancia d; dentro del
  // dormitorio, en su puerta. null si no cabe: el pasillo se acaba antes (ni más cerca ni delante
  // de ti) o la puerta te queda a menos de 1,5 m
  function spotBehind(d, out) {
    const p = st.player, h = p.head;
    if (inBedroom()) {
      out.set(DOOR_X, 0, DOOR_Z + (Math.random() - 0.5) * 0.3);
      return Math.hypot(out.x - h.x, out.z - h.z) >= 1.5 ? out : null;
    }
    // detrás = el lado del pasillo contrario a donde miras (va a lo largo de Z); mirando de lado,
    // vale el otro si por ahí no cabe
    const dirZ = p.viewDir.z > 0 ? -1 : 1;
    let z = along(h.z + dirZ * d);
    if (Number.isNaN(z) && Math.abs(p.viewDir.z) < 0.5) z = along(h.z - dirZ * d);
    if (Number.isNaN(z)) return null;
    return out.set(XS[st.moves % 3] + (Math.random() - 0.5) * 0.08, 0, z);
  }

  // el primer sitio: lo más lejos que quepa detrás de ti, de startDist a pushBack (0: aún no hay)
  function startSpot(out) {
    for (let i = 0; i <= 3; i++) {
      const d = THREE.MathUtils.lerp(T.startDist, T.pushBack, i / 3);
      if (placeable(spotBehind(d, out))) return d;
    }
    return 0;
  }

  // de dónde salta a morderte: medio metro detrás de ti, en suelo libre y sin pared de por medio
  function biteSpot(out) {
    const p = st.player, h = p.head;
    let fx = p.viewDir.x, fz = p.viewDir.z;
    const n = Math.hypot(fx, fz);
    if (n < 1e-3) { fx = 0; fz = -1; } else { fx /= n; fz /= n; }
    for (let i = 0; i < BITE_A.length; i++) {
      const c = Math.cos(BITE_A[i]), s = Math.sin(BITE_A[i]);
      out.set(h.x - (fx * c - fz * s) * 0.6, 0, h.z - (fx * s + fz * c) * 0.6);
      if (L.inOpenSpace(out.x, out.z, 0.12) && L.lineOfSight(h, out)) return out;
    }
    return null;
  }

  // a qué mano salta: a la libre (o, en pantalla, a la cara)
  function biteHand() {
    const I = st.interaction;
    return I?.renderer.xr.isPresenting ? I.hands.find((h) => h.connected && !h.holdsCandle) || I.hands.find((h) => h.connected) : I?.desktopHand;
  }

  function moveTo(pos, pose) {
    const p = st.player;
    const ground = supportAt ? supportAt(pos.x, pos.z, 0.2) : 0;
    const yaw = Math.atan2(p.head.x - pos.x, p.head.z - pos.z); // mirándote
    _w.copy(dollItem.object.position);
    dollItem.placeAt(pos, pose, pose === 'supine' ? yaw + Math.PI : yaw, ground);
    houseState.dollYaw = (Math.random() - 0.5) * 0.9; // la cabeza, ladeada
    markShadowsNear?.(_w, 2);
    markShadowsNear?.(pos, 2);
    st.moves++;
    st.at = Math.hypot(pos.x - p.head.x, pos.z - p.head.z); // (a qué distancia de ti se ha puesto)
    const at = dollItem.object.getWorldPosition(V()).add(UP_SND);
    audio?.samples?.play('porcelain', at, { gain: T.tickGain, ref: 0.7, roll: 1.2, cat: 'doll' }) || audio?.creak?.(at, 0.2);
    // la llama se inclina hacia ella (un soplo muy flojo desde donde está)
    if (p.candleOn) bus?.emit('house:gust', { position: at.clone(), radius: 4, strength: 0.12, delay: 0 });
    bus?.emit('stalker:move', { position: at, dist: st.dist });
  }

  // el rosario la frena: una cuenta se raja (y a la tercera, se rompe)
  function ward() {
    // la última cuenta no se gasta en el pasillo: es para la puerta (allí se rompe y te salva)
    const spend = st.beads > 1;
    if (spend) st.beads--;
    const p = st.player;
    const c = p.candle.getWorldPosition(_c).clone();
    audio?.samples?.play('porcelain', c, { gain: 0.5, ref: 0.4, cat: 'doll', rate: 1.6 }) || audio?.sfx?.latchClick?.(c, { gain: 0.4 });
    for (const h of st.interaction?.hands || []) if (h.connected && h.holdsCandle) h.haptic(0.5, 60);
    if (st.interaction && !st.interaction.renderer.xr.isPresenting) st.hurt?.startle?.({ strength: 0.25, gasp: false });
    st.dist = T.pushBack;
    if (spend) bus?.emit('rosary:bead', { left: st.beads });
  }

  function snap(at) {
    // se rompe el hilo: las cuentas, al suelo (el rosario desaparece de la muñeca)
    const o = rosary.rosaryItem.object;
    o.visible = false;
    for (let i = 0; i < 6; i++) audio?.sfx?.latchClick?.(at.clone().add(V(0, -1 + i * 0.01, 0)), { gain: 0.25, when: 0.25 + i * 0.07 });
    audio?.samples?.play('porcelain', at, { gain: 0.6, ref: 0.4, cat: 'doll', rate: 2 });
    H.fxRef?.fx?.plasterFlakes?.({ position: at, count: 6 });
    bus?.emit('rosary:snap', {});
  }

  function protectedNow() { return virgin.wrapped && st.beads > 0; }

  function update(dt, t, playing = true) {
    if (!playing || !st.player) return;
    st.clock += dt;
    st.cool -= dt;
    const p = st.player;
    if (st.state === 'armed') {
      // empieza al salir al pasillo: deja la cama cuando no la ves y aparece lejos, detrás de ti (si
      // aún no hay sitio donde no la veas, espera)
      if (p.head.x < L.CORR.x1 && p.head.x > L.CORR.x0 && !dollItem.held && !rosary.attacking && !seen()) {
        const d = startSpot(_s);
        if (d > 0) {
          st.state = 'stalk';
          st.dist = d;
          st.unseen = 0;
          rosary.hold(true); // (rosary.js ya no la devuelve a la cama)
          moveTo(_s, 'sit');
          bus?.emit('stalker:start', {});
        }
      }
      return;
    }
    if (st.state === 'stalk') {
      if (inStudy()) { // al despacho no entra: se queda boca abajo en el pasillo
        st.state = 'down';
        moveTo(V(L.CORR.x0 + 0.35, 0, L.DOOR_C.z + 1.6), 'prone');
        return;
      }
      if (dollItem.held || rosary.attacking || dollItem.falling) { st.unseen = 0; return; }
      const d = Math.hypot(dollItem.object.position.x - p.head.x, dollItem.object.position.z - p.head.z);
      // el corazón: mientras está detrás de ti y cerca, cuanto más cerca más deprisa; en cuanto la ves, nada
      const isSeen = seen();
      st.beat -= dt;
      if (!isSeen && d < T.heartFrom && st.beat <= 0) {
        const k = 1 - (d - T.lungeDist) / (T.heartFrom - T.lungeDist);
        st.beat = THREE.MathUtils.lerp(1.1, 0.42, THREE.MathUtils.clamp(k, 0, 1));
        for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(0.06 + 0.12 * k, 22);
      }
      st.unseen = isSeen ? 0 : st.unseen + dt;
      if (st.unseen > T.moveEvery && st.cool <= 0) {
        // lo que le queda: la cuenta, menos lo que te hayas acercado tú a ella desde que se puso ahí
        const next = st.dist - Math.max(0, st.at - d) - T.step;
        if (protectedNow() && next < T.wardDist) { st.unseen = 0; ward(); return; }
        if (next <= T.lungeDist) {
          // te alcanza: salta desde detrás de ti a tu mano libre (o, en pantalla, a la cara);
          // de espaldas a una pared, al siguiente fotograma
          if (!biteSpot(_s)) { st.unseen = T.moveEvery; return; }
          st.unseen = 0;
          moveTo(_s, 'sit');
          rosary.bite(biteHand());
          st.dist = T.startDist;
          st.at = 0; // (sale despedida: ya no está donde se puso)
          st.cool = T.biteCooldown;
          bus?.emit('stalker:bite', {});
          return;
        }
        // un paso más cerca; si ahí la verías (o no cabe), lo intenta en el fotograma siguiente
        if (!placeable(spotBehind(next, _s))) { st.unseen = T.moveEvery; return; }
        st.unseen = 0;
        st.dist = next;
        moveTo(_s, POSES[st.moves % POSES.length]);
      }
    }
  }

  return {
    get state() { return { state: st.state, dist: st.dist, beads: st.beads, moves: st.moves }; },
    update,
    connect({ interaction, player, hurt }) { st.interaction = interaction; st.player = player; st.hurt = hurt; },
    debugArm() { st.state = 'armed'; },
    // para pruebas: ponerla ahí (y la cuenta, a la distancia a la que queda)
    debugPlace(x, z) { if (st.player) { moveTo(V(x, 0, z), 'sit'); st.dist = st.at; st.unseen = 0; } },
  };
}
