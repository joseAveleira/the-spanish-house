// Tercer puzle: la Virgen castigada y la llave de la puerta C (el dormitorio).
//
// La Virgen de vestir de la cómoda, bajo su fanal, está de cara a la pared: la abuela la castigó
// así (se hacía con los santos, hasta que concedían lo que se les pedía). Delante del fanal, en el
// polvo del tapete, queda limpia la silueta del rosario: ahí estaba siempre, a su lado.
//   · Con el rosario ya tuyo (rosary.js), déjalo en su sitio, junto a ella (en VR se encaja solo si
//     lo sueltas cerca; en pantalla, E mirando al fanal).
//   · Silencio. Las llamas de la cómoda se encogen. Dentro del cristal, con un roce de escayola, la
//     Virgen se da la vuelta, a tirones, hasta mirar al cuarto (y al armario de enfrente).
//   · Un segundo quieta... y el fanal pega un salto contra el mármol, tiembla el cristal y queda
//     torcido: debajo de la peana estaba escondida la llave (de hierro, con su cinta morada).
//   · El rosario vuelve a ser tuyo, «bendito»: al cogerlo se te enrolla en la muñeca de la vela
//     (stalker.js: así la muñeca no te sigue por el pasillo).
// Avisa por el bus: 'virgin:placed', 'virgin:turned', 'virgin:key' (la llave, ya a la vista),
// 'rosary:wrapped'. Ajustes: TUNING.virgin.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as L from '../layout.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import * as P from '../props.js';
import { Insertable } from '../../interaction/kinds.js';
import { GRIPS } from '../grips-data.js';
import { G } from '../../interaction/grips.js';
import { PaperReadable, paperMat } from './studypapers.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _q = new THREE.Quaternion();
const ease = (u) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);
// el giro, a tirones: [u, fracción de media vuelta] (dos paradas)
const TURN = [[0, 0], [0.3, 0.42], [0.42, 0.42], [0.62, 0.74], [0.74, 0.74], [1, 1]];
function turnFrac(u) {
  for (let i = 1; i < TURN.length; i++) {
    if (u <= TURN[i][0]) { const [u0, a0] = TURN[i - 1], [u1, a1] = TURN[i]; return a0 + (a1 - a0) * ease((u - u0) / Math.max(1e-6, u1 - u0)); }
  }
  return 1;
}

export function buildVirgin(H, { virgin, cTop, rosaryItem, commodeCandles, doorC }) {
  const { R, audio, bus, state: houseState, dynRoot, addI, grabbableBase, grabCbs, markShadowsNear } = H;
  const T = TUNING.virgin;
  const fig = virgin.userData.fig;
  const dome = virgin; // (todo el fanal: peana, flores, cristal)
  const home = dome.position.clone();
  // el sitio del rosario: delante del fanal, hacia el cuarto (-Z), sobre el mármol de la cómoda
  const spot = V(home.x - 0.02, cTop + 0.0012, home.z - 0.175);

  // ---------------------------------------------------------------- la silueta en el polvo
  const outline = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshStandardMaterial({
    name: 'dustOutline', map: dustOutlineTexture(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  outline.rotation.x = -Math.PI / 2;
  outline.position.copy(spot).setY(cTop + 0.0007);
  outline.renderOrder = 1;
  dynRoot.add(outline);

  // ---------------------------------------------------------------- la llave, bajo la peana
  const key = P.oldKey(R);
  key.position.set(home.x + 0.01, cTop + 0.0035, home.z + 0.005);
  key.quaternion.setFromAxisAngle(V(0, 1, 0), 0.6).multiply(_q.setFromAxisAngle(V(0, 0, 1), Math.PI / 2)); // tumbada
  dynRoot.add(key);
  const keyItem = addI(new Insertable({
    id: 'key-C', object: key, label: 'coger la llave', sound: 'metal', ...grabbableBase, ...grabCbs(key),
    grips: GRIPS.oldKey, axis: P.KEY.axis, tip: P.KEY.tip.clone(), upright: 'flat',
    sockets: doorC?.keyhole ? [{ node: doorC.pivot, mouth: doorC.keyhole.mouth.clone(), normal: doorC.keyhole.normal.clone(), depth: 0.05, accept: () => doorC.locked }] : [],
    onSeat: (it, h) => bus?.emit('doorC:keySeated', { hand: h?.side }),
    onLatch: (it, h) => bus?.emit('doorC:unlock', { hand: h?.side }),
  }));
  keyItem.socketLabel = 'meter la llave';
  keyItem.flatOff = 0.004;
  keyItem.enabled = false;

  const st = {
    state: 'idle', // idle → ready (rosario tuyo) → placed → turning → turned
    clock: 0, seq: [], player: null, interaction: null,
    blessed: false, wrapped: false, settle: null,
  };
  const later = (sec, fn) => st.seq.push({ at: st.clock + sec, fn });
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };

  if (CFG.act3) { // ?despacho: eso ya pasó (la Virgen vuelta, la llave y el rosario en tu mano)
    st.state = 'turned';
    fig.rotation.y = Math.PI;
    st.blessed = true;
  }
  bus?.on('rosary:taken', () => { if (st.state === 'idle') st.state = 'ready'; });
  if (CFG.virginAct) { // ?virgen: el rosario, ya tuyo, sobre la cómoda (a un palmo de su sitio)
    st.state = 'ready';
    const o = rosaryItem.object;
    rosaryItem.home.attach(o);
    o.position.set(spot.x + 0.26, cTop + 0.003, spot.z + 0.05);
    if (rosaryItem.flatQ) o.quaternion.copy(rosaryItem.flatQ);
    rosaryItem.enabled = true;
  }

  // ¿el rosario está en su sitio? (posado, no en la mano, cerca de la silueta)
  function rosaryAtSpot() {
    if (rosaryItem.held || rosaryItem.falling) return false;
    const p = rosaryItem.object.getWorldPosition(_a);
    return Math.hypot(p.x - spot.x, p.z - spot.z) < T.snap && Math.abs(p.y - spot.y) < 0.08;
  }

  // lo suelta cerca: se encaja en la silueta (un clic de cuentas contra el mármol)
  function settleRosary() {
    const o = rosaryItem.object;
    st.settle = { t: 0, p0: o.position.clone(), q0: o.quaternion.clone(), p1: spot.clone().add(V(0, 0.002, 0)), q1: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), Math.PI / 2).multiply(rosaryItem.flatQ || new THREE.Quaternion()) };
    rosaryItem.falling = false;
    rosaryItem.vel.set(0, 0, 0);
  }

  // en VR: ¿lo has soltado cerca del fanal? (antes de que caiga al suelo)
  const baseRelease = rosaryItem.onRelease.bind(rosaryItem);
  rosaryItem.onRelease = (h) => {
    baseRelease(h);
    if (st.state !== 'ready') return;
    const p = rosaryItem.object.getWorldPosition(_a);
    if (Math.hypot(p.x - spot.x, p.z - spot.z) < T.snap && p.y > cTop - 0.05 && p.y < cTop + 0.35) settleRosary();
  };
  // en pantalla: E mirando al fanal con el rosario en la mano → se deja en su sitio
  const baseUse = rosaryItem.onUse.bind(rosaryItem);
  rosaryItem.onUse = (sys) => {
    if (st.state === 'ready' && sys.desktopHeld === rosaryItem && nearDesktop(sys)) {
      sys.desktopHeld = null;
      rosaryItem.held = null;
      rosaryItem.home.attach(rosaryItem.object);
      settleRosary();
      return;
    }
    baseUse(sys);
  };
  const baseHint = rosaryItem.desktopHint?.bind(rosaryItem);
  rosaryItem.desktopHint = (sys) => (st.state === 'ready' && sys.desktopHeld === rosaryItem && nearDesktop(sys) ? 'E: dejarlo junto a la Virgen' : baseHint?.(sys) ?? null);
  function nearDesktop(sys) {
    const p = sys.player;
    if (!p) return false;
    const d = p.head.distanceTo(spot);
    return d < T.desktopReach && _b.subVectors(spot, p.head).normalize().dot(p.viewDir) > 0.82;
  }
  // el brillo de ayuda (VR): la silueta, al acercar el rosario
  rosaryItem.glowTarget = (h, out) => {
    if (st.state !== 'ready') return 0;
    const d = rosaryItem.object.getWorldPosition(_a).distanceTo(spot);
    if (d > 0.45) return 0;
    out.copy(spot);
    return 1 - d / 0.45;
  };

  // ---------------------------------------------------------------- se da la vuelta
  function begin() {
    st.state = 'placed';
    hold(T.turnAt + T.turnTime + 6);
    audio?.sfx?.latchClick?.(spot, { gain: 0.25 });
    bus?.emit('virgin:placed', {});
    later(0.35, () => { for (const c of commodeCandles) if (c.lit) c.duck = 0.8; }); // (se encogen: house.update)
    later(T.turnAt, () => { st.state = 'turning'; st.turn = { t: 0 }; grind(1); });
  }

  function grind(gain) {
    const p = fig.getWorldPosition(_a).clone();
    if (!audio?.samples?.play('statue_grind', p, { gain: T.grindGain * gain, ref: 0.6, roll: 1.4, cat: 'doll' })) audio?.creak?.(p, 0.2 * gain);
  }

  function runTurn(dt) {
    const q = st.turn;
    q.t += dt;
    const u = Math.min(1, q.t / T.turnTime);
    // a tirones: tres empujones con paradas (el roce suena en cada uno)
    if (!q.g2 && u > 0.42) { q.g2 = true; grind(0.8); }
    if (!q.g3 && u > 0.74) { q.g3 = true; grind(1.1); }
    fig.rotation.y = Math.PI * turnFrac(u);
    // el cristal tiembla mientras gira
    dome.position.set(home.x + (Math.random() - 0.5) * 0.0012, home.y, home.z + (Math.random() - 0.5) * 0.0012);
    if (u >= 1) {
      fig.rotation.y = Math.PI;
      dome.position.copy(home);
      st.state = 'turned';
      st.turn = null;
      bus?.emit('virgin:turned', {});
      st.waitBang = { t: 0 }; // quieta... hasta que acercas la mano (o al rato): ¡pum!
    }
  }

  // el golpe: el fanal salta y queda torcido; debajo, la llave
  function bang() {
    st.jump = { t: 0, from: home.clone(), to: home.clone().add(V(T.slide[0], 0, T.slide[1])), rot: (Math.random() - 0.5) * 0.25 };
    // la llave sale disparada de debajo de la peana, hacia delante, y se queda junto al rosario
    st.eject = { t: 0, p0: key.position.clone(), p1: V(home.x + 0.07, key.position.y, home.z - T.keyOut), q0: key.quaternion.clone(), q1: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 2.2).multiply(_q.setFromAxisAngle(V(0, 0, 1), Math.PI / 2)) };
    if (note) { note.object.visible = true; note.object.position.copy(NOTE_FROM); }
    const p = dome.getWorldPosition(_a).clone().add(V(0, 0.15, 0));
    if (!audio?.samples?.play('glass_rattle', p, { gain: T.rattleGain, ref: 0.8, roll: 1.3, cat: 'scare' })) audio?.sfx?.glassTinkle?.(p, 0.8);
    audio?.thud?.(p, 0.55);
    for (const c of commodeCandles) if (c.lit) c.duck = 0.6;
    bus?.emit('house:gust', { position: p.clone(), radius: 2.2, strength: 0.24, delay: 0.05 }); // (la llama se encoge, sin apagarse: hay que ver la llave)
    for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(h.position.distanceTo(p) < 0.5 ? 1 : 0.4, h.position.distanceTo(p) < 0.5 ? 120 : 60); // (en los dedos que se acercaban)
    bus?.emit('virgin:bang', { position: p });
    later(0.3, () => {
      keyItem.enabled = true;
      if (note) note.enabled = true;
      st.blessed = true;
      markShadowsNear?.(home, 1.5);
      bus?.emit('virgin:key', { position: key.getWorldPosition(V()) });
    });
  }

  function runJump(dt) {
    const j = st.jump;
    j.t += dt;
    const u = Math.min(1, j.t / 0.32);
    const hop = Math.sin(Math.min(1, j.t / 0.18) * Math.PI) * T.hop; // sube y cae
    dome.position.lerpVectors(j.from, j.to, ease(u));
    dome.position.y = j.from.y + Math.max(0, hop);
    dome.rotation.y = j.rot * ease(u);
    if (j.t > 0.18 && !j.landed) { j.landed = true; audio?.sfx?.glassTinkle?.(dome.getWorldPosition(_a), 0.3); }
    if (u >= 1) { st.jump = null; dome.position.copy(j.to); dome.position.y = j.from.y; }
  }

  // ---------------------------------------------------------------- el rosario bendito, a la muñeca
  // tras la Virgen, al cogerlo se te enrolla en la muñeca de la vela (queda colgando: se ve)
  const baseGrab = rosaryItem.onGrabCb;
  rosaryItem.onGrabCb = (it) => {
    baseGrab?.(it);
    if (st.blessed && !st.wrapped && st.state === 'turned' && !st.turn && !st.jump) later(0, () => wrap(it.held));
  };
  function wrap(hand) {
    const I = st.interaction, p = st.player;
    if (!I || !p || st.wrapped) return;
    if (hand?.side === 'desktop') { if (I.desktopHeld === rosaryItem) { I.desktopHeld = null; rosaryItem.held = null; } }
    else if (hand && hand.held === rosaryItem) { I.release(hand); hand.pressAge = Infinity; }
    rosaryItem.falling = false;
    rosaryItem.enabled = false;
    rosaryItem.wrapped = true;
    st.wrapped = true;
    // colgado de la palmatoria (va con la mano de la vela, en VR y en pantalla)
    const c = p.candle;
    c.attach(rosaryItem.object);
    rosaryItem.object.position.set(...T.wristAt);
    rosaryItem.object.rotation.set(0, 0, 0);
    rosaryItem.object.traverse((o) => { if (o.isMesh) o.castShadow = false; });
    audio?.samples?.play('porcelain', c.getWorldPosition(_a), { gain: 0.3, ref: 0.5, cat: 'doll' });
    hand?.haptic?.(0.25, 40);
    bus?.emit('rosary:wrapped', {});
  }

  function update(dt, t, playing = true) {
    if (!playing) return;
    st.clock += dt;
    for (let i = st.seq.length - 1; i >= 0; i--) if (st.clock >= st.seq[i].at) { const fn = st.seq[i].fn; st.seq.splice(i, 1); fn(); }
    if (st.settle) {
      const s = st.settle, o = rosaryItem.object;
      s.t = Math.min(1, s.t + dt / 0.18);
      o.position.lerpVectors(s.p0, s.p1, ease(s.t));
      o.quaternion.slerpQuaternions(s.q0, s.q1, ease(s.t));
      if (s.t >= 1) { st.settle = null; markShadowsNear?.(spot, 1); }
    }
    if (st.state === 'ready' && !st.settle && rosaryAtSpot()) begin();
    // (si lo tenías en la mano cuando llegó la bendición, se te enrolla igual)
    if (st.blessed && !st.wrapped && !st.jump && rosaryItem.held && st.state === 'turned') wrap(rosaryItem.held);
    // si tardas en dejarlo (con el rosario ya tuyo): dos golpecitos, desde dentro del cristal
    if (st.state === 'ready') {
      st.idle = (st.idle || 0) + dt;
      if (st.idle > (st.tapAt || T.tapAfter)) {
        st.tapAt = st.idle + T.tapEvery;
        const p = dome.getWorldPosition(_a).clone().add(V(0, 0.18, 0));
        for (const w of [0, 0.42]) audio?.sfx?.glassTinkle?.(p, 0.12, { when: w }) || audio?.sfx?.latchClick?.(p, { gain: 0.12, when: w });
      }
    }
    if (st.turn) runTurn(dt);
    if (st.waitBang) {
      st.waitBang.t += dt;
      const p = st.player, c = dome.getWorldPosition(_a);
      let near = st.waitBang.t > T.bangMax;
      if (st.waitBang.t > T.bangAt) {
        for (const h of st.interaction?.hands || []) if (h.connected && !h.holdsCandle && h.position.distanceTo(c) < T.bangReach) near = true;
        if (p && !p.inVR && p.head.distanceTo(c) < 1.0 && _b.subVectors(c, p.head).normalize().dot(p.viewDir) > 0.9) near = true;
      }
      if (near) { st.waitBang = null; bang(); }
    }
    if (st.jump) runJump(dt);
    if (st.eject) {
      const e = st.eject;
      e.t = Math.min(1, e.t + dt / 0.28);
      const k = 1 - Math.pow(1 - e.t, 3);
      key.position.lerpVectors(e.p0, e.p1, k);
      key.quaternion.slerpQuaternions(e.q0, e.q1, k);
      if (note && !note.held) note.object.position.lerpVectors(NOTE_FROM, NOTE_AT, Math.min(1, k * 1.15)); // (algo por delante: la llave acaba encima)
      if (e.t >= 1) { st.eject = null; audio?.sfx?.latchClick?.(key.getWorldPosition(_a), { gain: 0.35 }); }
    }
    // la silueta de polvo se ve mientras falte el rosario (con él encima, ya no)
    outline.visible = st.state === 'idle' || st.state === 'ready';
  }

  // la nota de la abuela, doblada bajo la peana con la llave: sale con ella al golpe y queda debajo
  // de la llave (la textura la pinta textures/study.js, a lápiz: «Madre: no te vuelvo hasta que
  // salga. —R.»). Boca arriba, legible desde delante de la cómoda (el texto hacia la pared)
  let note = null;
  const NOTE_AT = V(home.x + 0.055, cTop + 0.0009, home.z - T.keyOut + 0.014);
  const NOTE_FROM = V(home.x + 0.005, cTop + 0.0009, home.z - 0.01);
  function addNote(makeTex) {
    if (!makeTex || note) return note;
    const [w, h] = makeTex.size || [0.09, 0.06];
    const o = new THREE.Mesh(noteGeometry(w, h, makeTex.back), paperMat(makeTex(), 'rosarioNote'));
    o.name = 'rosario-note';
    o.castShadow = false;
    o.receiveShadow = true;
    o.userData.dynamic = true;
    o.position.copy(CFG.act3 ? NOTE_AT : NOTE_FROM);
    o.quaternion.setFromAxisAngle(V(0, 1, 0), Math.PI + 0.32).multiply(_q.setFromAxisAngle(V(1, 0, 0), -Math.PI / 2));
    o.visible = !!CFG.act3;
    dynRoot.add(o);
    note = addI(new PaperReadable({
      id: 'rosario-note', object: o, label: 'coger la nota', light: () => houseState?.playerLight, radius: 0.08, upright: 'flat', flatOff: 0.0009, sound: 'paper', readAt: V(0, -0.005, -0.16),
      grips: [G.pinch('auto', [w, h, 0.002], { edge: true })], ...grabbableBase, ...grabCbs(o),
    }));
    note.enabled = !!CFG.act3;
    return note;
  }

  return {
    get state() { return { state: st.state, blessed: st.blessed, wrapped: st.wrapped, keyFree: keyItem.enabled }; },
    addNote,
    get note() { return note; },
    keyItem, key, spot, update,
    get wrapped() { return st.wrapped; },
    connect({ interaction, player }) { st.interaction = interaction; st.player = player; if (CFG.act3 && !st.wrapped) wrap(null); },
    debugPlace() { st.state = 'ready'; const o = rosaryItem.object; rosaryItem.home.attach(o); o.position.copy(spot).add(V(0, 0.01, 0)); rosaryItem.falling = false; settleRosary(); },
    debugTurn() { if (st.state !== 'turned') { st.state = 'turning'; st.turn = { t: 0 }; } },
    debugWrap() { st.blessed = true; st.state = 'turned'; wrap(null); },
  };
}

// La nota: hoja de w×h en el plano XY (la cara escrita a +Z), con el pliegue de haber estado doblada
// en dos (las mitades levantan un poco). back = { u0, v0, u1, v1 }: el rincón liso para el dorso
function noteGeometry(w, h, back) {
  const f = new THREE.PlaneGeometry(w, h, 6, 2);
  const b = new THREE.PlaneGeometry(w, h, 6, 2);
  b.rotateY(Math.PI);
  b.translate(0, 0, -0.00025);
  const r = back || { u0: 0.9, v0: 0.05, u1: 0.98, v1: 0.12 };
  const uv = b.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, r.u0 + (r.u1 - r.u0) * uv.getX(i), r.v0 + (r.v1 - r.v0) * uv.getY(i));
  const g = mergeGeometries([f, b]);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + 0.0011 * Math.abs((2 * pos.getX(i)) / w));
  g.computeVertexNormals();
  return g;
}

// La silueta del rosario en el polvo del mármol: alrededor, polvo gris; donde estaba, limpio (el
// lazo de cuentas, el tramo que cuelga y la cruz). Transparente: se pinta encima de la cómoda
function dustOutlineTexture() {
  const W = 384, Hh = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = Hh;
  const x = c.getContext('2d');
  // polvo: motas grises, más espesas hacia los bordes del rectángulo (se funde con el mármol)
  const img = x.createImageData(W, Hh);
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = j / Hh;
    const edge = Math.min(u, 1 - u, v, 1 - v) * 4; // 0 en el borde
    const a = Math.min(1, edge) * (0.42 + 0.28 * rnd());
    const k = (j * W + i) * 4;
    img.data[k] = 120 + rnd() * 30; img.data[k + 1] = 114 + rnd() * 26; img.data[k + 2] = 100 + rnd() * 20;
    img.data[k + 3] = a * 255;
  }
  x.putImageData(img, 0, 0);
  // lo limpio: el rosario (borra el polvo)
  x.globalCompositeOperation = 'destination-out';
  x.strokeStyle = 'rgba(0,0,0,0.92)';
  x.fillStyle = 'rgba(0,0,0,0.92)';
  x.lineCap = 'round';
  x.lineWidth = 9;
  x.beginPath();
  x.ellipse(W * 0.42, Hh * 0.46, W * 0.22, Hh * 0.27, -0.12, 0, Math.PI * 2);
  x.stroke();
  // las cuentas: bultos a lo largo del lazo
  for (let k = 0; k < 44; k++) {
    const a = (k / 44) * Math.PI * 2;
    const px = W * 0.42 + Math.cos(a) * W * 0.22 * Math.cos(-0.12) - Math.sin(a) * Hh * 0.27 * Math.sin(-0.12);
    const py = Hh * 0.46 + Math.cos(a) * W * 0.22 * Math.sin(-0.12) + Math.sin(a) * Hh * 0.27 * Math.cos(-0.12);
    x.beginPath(); x.arc(px, py, 6.5, 0, Math.PI * 2); x.fill();
  }
  // el tramo que cuelga y la cruz
  x.beginPath(); x.moveTo(W * 0.62, Hh * 0.55); x.lineTo(W * 0.8, Hh * 0.62); x.stroke();
  x.lineWidth = 11;
  x.beginPath(); x.moveTo(W * 0.8, Hh * 0.62); x.lineTo(W * 0.93, Hh * 0.67); x.stroke();
  x.beginPath(); x.moveTo(W * 0.865, Hh * 0.56); x.lineTo(W * 0.845, Hh * 0.73); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
