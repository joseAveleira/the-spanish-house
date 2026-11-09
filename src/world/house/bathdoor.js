// Primer puzle: la puerta del baño no tiene pomo.
//
// La puerta A está cerrada. Le falta el pomo: solo queda la roseta con su agujero cuadrado y la
// mirilla roja de «ocupado»; detrás se oye al ratón arañando la loza (y se calla si tocas la
// puerta). Al fondo del pasillo, la puerta C (cerrada con llave) tiene un pomo de loza igual,
// flojo en su cuadradillo. Después de probar la del baño, de vez en cuando ese pomo se mueve
// solo, como si alguien lo girara desde dentro.
//   1. Sacarlo con cuidado: tirando despacio a lo largo del cuadradillo (si das un tirón se
//      escurre). Así se aprende a encajar sin carteles: la mano se queda en el pomo y se nota
//      rozar. Al salir, al otro lado de la C se cae el pomo de dentro.
//   2. Meterlo en la roseta del baño: al acercarlo brilla el agujero y lo atrapa; se empuja hasta
//      que asienta con un golpe seco. Y la casa se calla.
//   3. Girarlo... a medio giro, ¡PUM!: un golpe tremendo desde dentro, la puerta salta en el
//      marco, el pomo te sacude la mano y, tras el cristal, un instante, la niña de la comunión
//      pegada al vidrio (fx/glassghost.js; deja el vaho de su aliento). Un segundo de silencio,
//      algo se apoya al otro lado... y de golpe: la condena salta, el pomo gira solo en tu mano y
//      la puerta se abre de un tirón desde dentro, revienta contra la pared y la ráfaga (algo que
//      sale y te pasa rozando) apaga la vela. Los cristales aguantan. Dentro no hay nadie.
// Un solo texto (al probar la puerta); lo demás son sonidos, vibración y el brillo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as L from '../layout.js';
import * as P from '../props.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import { Insertable } from '../../interaction/kinds.js';
import { GRIPS } from '../grips-data.js';
import { createGlassGhost } from '../../fx/glassghost.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _ax = new THREE.Vector3(), _qt = new THREE.Quaternion();
const D2R = THREE.MathUtils.degToRad;
const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const FREE = 0xd9d3c3; // la mirilla de la condena, libre

export function buildBathDoor(H, { doorA, daLeaf, doorC, bath }) {
  const { R, dynRoot, addI, audio, bus, grabbableBase, grabCbs, markShadowsNear, imgs, state: houseState, lights, renderer } = H;
  const T = TUNING.bathDoor;
  const K = daLeaf.knob, leaf = daLeaf.group, KC = doorC.knob;
  const st = { state: 'locked', clock: 0, tried: 0, slips: 0, hintAt: Infinity, hints: 0, wobble: null, seq: null, buzz: [], interaction: null, player: null, fx: null };

  // ---------------------------------------------------------------- los cristales
  // los cuatro, en una pieza (una llamada de dibujo); no se rompen: tiemblan en el golpe
  leaf.updateMatrixWorld(true);
  const paneGeos = daLeaf.panes.map((p) => { p.updateMatrix(); return p.geometry.clone().applyMatrix4(p.matrix); });
  for (const p of daLeaf.panes) leaf.remove(p);
  const glass = new THREE.Mesh(mergeGeometries(paneGeos, false), R.mats.doorGlass);
  glass.userData.dynamic = true;
  glass.castShadow = false;
  leaf.add(glass);
  // la niña tras el cristal (en el golpe) y el vaho que deja
  const ghost = createGlassGhost({ leaf, paneRects: daLeaf.paneRects, image: imgs?.portrait_comunion || null, hammered: R.tex.hammered, normalScale: 0.65, seed: 3 });
  for (const t of ghost.textures) renderer?.initTexture?.(t); // ya en la GPU: nada que subir en el instante del golpe

  // ---------------------------------------------------------------- el pomo, en la puerta C
  const knob = P.bathKnob(R);
  knob.quaternion.setFromUnitVectors(V(0, 0, 1), KC.normal);
  knob.position.copy(KC.mouth);
  dynRoot.add(knob);
  const tipLen = P.KNOB.spindle - 0.002;
  const socket = { node: leaf, mouth: K.mouth.clone(), normal: K.normal.clone(), depth: tipLen, accept: () => st.state === 'locked' };
  const knobItem = addI(new Insertable({
    id: 'bath-knob', object: knob, label: 'coger el pomo', sound: 'metal', ...grabbableBase, ...grabCbs(knob),
    grips: GRIPS.bathKnob, axis: [0, 0, 1], tip: V(0, 0, -tipLen),
    stuck: { node: dynRoot, mouth: KC.mouth.clone(), normal: KC.normal.clone(), depth: Math.min(T.stuckDepth, tipLen), crumbs: false },
    sockets: [socket],
    onGrabStuck: () => triedC(),
    onFree: () => freed(),
    onSlip: () => { if (++st.slips === 2) bus?.emit('bathdoor:slow', {}); },
    onSeat: () => seated(),
    onTwist: (it, a, h) => { if (st.state === 'seated' && Math.abs(a) >= D2R(T.pumAngle)) pum(h); },
    onLatch: (it, h) => pum(h), // (por si llegara al tope de un salto)
  }));
  knobItem.socketLabel = 'poner el pomo';
  // si lo tiras contra la puerta cerrada no se cuela en el baño (te quedarías sin pomo)
  const baseWorld = knobItem.world;
  knobItem.world = {
    ...baseWorld,
    clampInside(p) {
      baseWorld?.clampInside?.(p);
      if (st.state !== 'open' && st.state !== 'zas' && p.x < L.CORR.x0 + 0.05 && p.z < L.BATH.z1 + 0.2 && p.z > L.BATH.z0 - 0.2) p.x = L.CORR.x0 + 0.05;
      return p;
    },
  };
  // la C, mientras tiene su pomo: lo que se coge es el pomo (y probarla es cogerlo)
  doorC.enabled = false;

  // ---------------------------------------------------------------- la puerta del baño, cerrada
  doorA.locked = true;
  doorA.pushable = false;
  doorA.label = 'probar la puerta';
  doorA.setGrips(GRIPS.bathDoorNoKnob(K));
  doorA.onLocked = () => tried();

  const mouthWorld = (out) => { leaf.updateMatrixWorld(true); return out.copy(K.mouth).applyMatrix4(leaf.matrixWorld); };
  const innerWorld = (out) => { leaf.updateMatrixWorld(true); return out.copy(K.inner).applyMatrix4(leaf.matrixWorld); };
  const setKnob = (a) => { knobItem.angle = a; knobItem.place(); };
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); }; // la casa contiene el aliento
  // vibraciones encadenadas: [[s desde ahora, fuerza, ms], ...]
  const buzz = (h, pattern) => { if (h?.haptic) for (const [t, a, ms] of pattern) st.buzz.push({ at: st.clock + t, h, a, ms }); };

  // probar la del baño: traquetea, el ratón se calla y (la primera vez) el único texto; un poco
  // después, al fondo, el pomo de la C se mueve solo
  function tried() {
    if (st.state !== 'locked') return;
    st.tried++;
    bath?.mouse?.hush?.(3.5);
    if (st.tried === 1) {
      bus?.emit('bathdoor:hole', { position: mouthWorld(_v).clone() });
      if (knobItem.state === 'stuck') st.hintAt = st.clock + T.hintFirst;
    }
  }

  // coger el pomo de la C es probar esa puerta: cerrada con llave (y desde dentro contestan:
  // director.js)
  function triedC() {
    // (más bajito que la pista: la grabación de sfx no hace caso de la ganancia que se le pasa)
    if (!audio?.samples?.play('handle_rattle', KC.mouth, { gain: 0.6, ref: 1.2, cat: 'rattle' })) audio?.sfx?.doorHandleRattle?.(KC.mouth, { gain: 0.45 });
    doorC.onLocked?.(doorC);
    st.wobble = null;
  }

  // el pomo sale: al otro lado de la C se cae el de dentro (ya no lo sujeta el cuadradillo) y
  // rebota en las baldosas; la C se queda con su roseta vacía
  function freed() {
    st.hintAt = Infinity;
    st.wobble = null;
    const behind = V(KC.mouth.x, 0.05, KC.mouth.z).addScaledVector(KC.normal, -0.3);
    for (const [when, g] of [[0.14, 0.55], [0.43, 0.2]]) {
      if (!audio?.samples?.play('wrench_tile', behind, { gain: g, lowpass: 1500, ref: 0.8, cat: 'wrench', when })) audio?.sfx?.latchClick?.(behind, { gain: g * 0.5, when });
    }
    doorC.enabled = true;
    doorC.setGrips(GRIPS.knobDoorNoKnob(KC.local)); // (en coordenadas de la hoja, que es la bisagra)
  }

  // puesto: todo se calla (el ratón, la casa); ahora se gira el pomo
  function seated() {
    st.state = 'seated';
    doorA.enabled = false;
    knobItem.label = 'girar el pomo';
    if (st.solving) return;
    bath?.mouse?.hush?.(30);
    hold(30);
  }

  // ---------------------------------------------------------------- ¡PUM!
  function pum(h) {
    if (st.state !== 'seated') return;
    st.state = 'pum';
    knobItem.anim = null; // (en pantalla deja de girarlo: desde aquí lo mueve ella)
    knobItem.locked = true;
    knobItem.enabled = false; // ya no se coge (la mano que lo tiene, lo sigue teniendo) ni se ofrece en pantalla
    st.seq = { t: 0, t0: 0, a0: knobItem.angle, dir: Math.sign(knobItem.angle) || 1, stage: 0, detent: 0 };
    const p = mouthWorld(_v).clone();
    // el golpe, en la propia puerta: las tablas, los cristales que tiemblan (sin rajarse), el pomo que traquetea
    audio?.sfx?.doorBlow?.(p, { gain: 1, crack: false });
    audio?.samples?.play('shutter', p, { id: 'shutter_rattle_1', gain: 1.1, ref: 1, roll: 1, cat: 'scare' });
    audio?.sfx?.doorHandleRattle?.(p, { when: 0.09 });
    doorA.jiggle = 0.6; // la hoja salta en el marco (y el pomo, y la mano que lo tiene)
    // la mano del pomo: el golpe y luego tiembla; la otra, el susto
    const holder = knobItem.held || h;
    buzz(holder, [[0, 1, 160], [0.18, 0.7, 60], [0.27, 0.55, 50], [0.36, 0.4, 40], [0.45, 0.28, 30], [0.55, 0.16, 25]]);
    for (const o of st.interaction?.hands || []) if (o !== holder && o.connected) o.haptic(0.45, 90);
    // tras el cristal, un instante, ella (y el vaho de su aliento en el vidrio)
    ghost.flash({ duration: T.ghost });
    // la llama se encoge con el aire que empuja la puerta (sin apagarse) y cae polvo del dintel
    bus?.emit('house:gust', { position: p, radius: 2.4, strength: 0.25, delay: 0 });
    st.fx?.dustFall?.({ position: V(L.CORR.x0 + 0.05, L.DOOR_A.h + 0.04, L.DOOR_A.z), radius: 0.3, count: 40, duration: 1.8 });
    bath?.mouse?.hush?.(12);
    houseState.quiet = 12; // lo que dura el susto (al puesto le dimos de sobra por si tardabas en girarlo)
    markShadowsNear?.(p, 3);
    bus?.emit('bathdoor:pum', { position: p });
  }

  // lo que viene tras el golpe, paso a paso
  function runSeq(dt) {
    const q = st.seq, lat = D2R(TUNING.insert.latchAngle);
    q.t += dt;
    const s = q.t - q.t0;
    if (q.stage === 0) { // el golpe devuelve el pomo de un tirón (con un pequeño rebote)
      const u = Math.min(1, s / 0.2);
      setKnob(q.a0 * Math.max(0, 1 - u * 3) - q.dir * 0.07 * Math.sin(Math.PI * u) * (1 - u));
      if (u >= 1) { setKnob(0); q.stage = 1; }
    } else if (q.stage === 1) { // un segundo de silencio... algo se apoya al otro lado
      if (!q.creak && q.t > T.creakAt) { q.creak = true; audio?.creak?.(V(L.BATH.x1 - 0.35, 0.05, L.DOOR_A.z + 0.1), 0.3); }
      if (q.t > T.unlockAt) { // ...y de golpe: la condena salta (clac) y el pomo gira solo
        audio?.sfx?.latchClick?.(innerWorld(_w), { gain: 0.6 });
        K.indicator?.material.color.set(FREE);
        q.stage = 2; q.t0 = q.t;
      }
    } else if (q.stage === 2) { // el pomo da la vuelta de un tirón en tu mano
      const u = Math.min(1, s / T.turnTime);
      setKnob(q.dir * lat * smooth(u));
      if (u >= 1) {
        q.stage = 3; q.t0 = q.t;
        audio?.sfx?.latchClick?.(mouthWorld(_w), { gain: 0.9 });
        knobItem.held?.haptic?.(0.6, 40);
      }
    } else if (q.stage === 3) { // el clac del pestillo... y el tirón
      if (s > T.zasDelay) { q.stage = 4; q.t0 = q.t; yank(); }
    } else if (q.stage === 4) { // la puerta vuela; el pomo vuelve a su sitio con el muelle
      setKnob(q.dir * lat * Math.max(0, 1 - s / 0.15));
      if (doorA.angle >= doorA.max - 0.03 || s > 0.8) { q.stage = 5; q.t0 = q.t; impact(); }
    } else if (q.stage === 5) {
      if (!q.creak2 && s > 1.2) { q.creak2 = true; audio?.doorCreak?.(mouthWorld(_w), 0.3); }
      if (s > 3.5) { st.seq = null; st.state = 'open'; doorA.damping = 1.5; doorA.pushable = true; houseState.quiet = Math.min(houseState.quiet, 1.5); }
    }
  }

  // el tirón desde dentro: te arranca el pomo de la mano y la puerta se abre de golpe; algo sale
  // del baño y te pasa rozando (la ráfaga que apaga la vela)
  function yank() {
    st.state = 'zas';
    const p = mouthWorld(_v).clone();
    knobItem.enabled = false;
    const holder = knobItem.held;
    if (holder) { holder.haptic?.(1, 170); st.interaction?.release(holder); }
    for (const o of st.interaction?.hands || []) if (o !== holder && o.connected) o.haptic(0.8, 120);
    doorA.enabled = true;
    doorA.locked = false;
    doorA.pushable = false; // mientras vuela no la frena tu mano (que estaba en el pomo); luego, sí
    doorA.target = null;
    doorA.jiggle = 0;
    doorA.vel = T.zasSpeed;
    doorA.label = 'abrir la puerta';
    doorA.setGrips(GRIPS.bathDoorKnob(K));
    K.indicator?.material.color.set(FREE);
    // la ráfaga: sale del baño, te roza la cabeza y se pierde por el pasillo
    const head = st.player?.head;
    const from = V(L.BATH.x1 - 0.5, 1.4, L.DOOR_A.z - 0.15);
    const by = head ? V(head.x + 0.15, head.y + 0.05, head.z - 0.1) : V(0, 1.6, L.DOOR_A.z);
    const to = V(0.1, 1.5, L.ZAGUAN.z0 + 0.6);
    audio?.sfx?.rushBy?.([from, by, to], { duration: 0.7, gain: T.rushGain });
    audio?.samples?.play('wind_gust', p, { gain: 0.8, ref: 1.6, roll: 1.2, cat: 'wind' });
    ghost.clear();
    // la llama se tumba hacia la puerta y aguanta un instante: ves el portazo, y se apaga
    bus?.emit('house:gust', { position: p, radius: 3.2, strength: 1.3, delay: T.blowDelay });
  }

  // la hoja revienta contra la pared del baño (los cristales traquetean, pero aguantan)
  function impact() {
    const p = mouthWorld(_v).clone();
    if (!audio?.samples?.play('shutter', p, { id: 'shutter_bang_1', gain: 1.5, ref: 1.5, roll: 1, cat: 'scare' })) audio?.sfx?.heavyThud?.(p, { muffled: false, gain: 1 });
    audio?.sfx?.doorBlow?.(p, { gain: 0.6, crack: false });
    // polvo del marco y desconchones donde golpea la hoja
    st.fx?.dustFall?.({ position: V(L.CORR.x0 - 0.1, L.DOOR_A.h + 0.05, L.DOOR_A.z), radius: 0.35, count: 70, duration: 2.5 });
    _w.set(daLeaf.paneRects[0].x + 0.35, 1.0, 0).applyMatrix4(leaf.matrixWorld);
    st.fx?.plasterFlakes?.({ position: _w, count: 5 });
    doorA.vel = -0.3; // rebota poco: se queda casi abierta del todo
    doorA.damping = 3.5;
    bath?.mouse?.startle?.();
    for (const hh of st.interaction?.hands || []) if (hh.connected) hh.haptic(0.55, 120);
    markShadowsNear?.(p, 3);
    bus?.emit('bathdoor:burst', { position: p });
  }

  // ---------------------------------------------------------------- cada fotograma
  function update(dt, t, playing = true) {
    if (!playing) return; // en pausa: ni pistas, ni silencio que se gaste, ni susto que siga
    st.clock += dt;
    if (houseState.quiet > 0) houseState.quiet = Math.max(0, houseState.quiet - dt);
    for (let i = st.buzz.length - 1; i >= 0; i--) {
      const b = st.buzz[i];
      if (st.clock >= b.at) { b.h.haptic(b.a, b.ms); st.buzz.splice(i, 1); }
    }
    // pista sin palabras: el pomo de la C se mueve solo, como si lo giraran desde dentro
    if (knobItem.state === 'stuck' && !knobItem.held && !knobItem.anim && st.clock > st.hintAt && st.hints < T.hintMax) {
      const head = st.player?.head;
      const d = head ? Math.hypot(head.x - KC.mouth.x, head.z - KC.mouth.z) : 3;
      if (d < 8 && d > 0.7) {
        st.wobble = { t: 0, inside: knobItem.inside };
        audio?.sfx?.doorHandleRattle?.(KC.mouth);
        st.hints++;
      }
      st.hintAt = st.clock + T.hintEvery * (0.8 + Math.random() * 0.5);
    }
    if (st.wobble) {
      const w = st.wobble;
      w.t += dt;
      if (knobItem.state !== 'stuck' || knobItem.held || knobItem.anim || w.t > 0.95) {
        st.wobble = null;
        if (knobItem.state === 'stuck' && !knobItem.held && !knobItem.anim) { knobItem.inside = w.inside; setKnob(0); }
      } else {
        // gira a tirones (se ve por el prisionero del cuello), baila en el cuadradillo y cabecea
        const e = smooth(w.t / 0.05) * (1 - smooth((w.t - 0.55) / 0.4));
        knobItem.inside = w.inside - 0.0025 * e * Math.abs(Math.sin(w.t * 17));
        setKnob(Math.sin(w.t * 26) * 0.38 * e);
        knob.quaternion.multiply(_qt.setFromAxisAngle(_ax.set(1, 0, 0), Math.sin(w.t * 21) * 0.05 * e));
      }
    }
    if (st.seq) runSeq(dt);
    ghost.update(dt, st.player?.light || null, lights?.bulb || null); // tu vela y, si está encendida, la bombilla
  }

  // Sin el puzle (pruebas, ?bano=abierto): el pomo ya puesto y la puerta abierta de pestillo
  function solve() {
    if (st.state === 'open') return;
    st.solving = true;
    st.seq = null;
    ghost.clear();
    const I = st.interaction;
    if (I?.desktopHeld === knobItem) { I.desktopHeld = null; knobItem.held = null; } // (en la mano de pantalla)
    if (knobItem.held) I?.release(knobItem.held);
    if (knobItem.state === 'stuck') knobItem.free(null);
    if (knobItem.state === 'loose') knobItem.capture(socket, null);
    if (knobItem.state === 'seating') knobItem.seat(null);
    knobItem.anim = null;
    setKnob(0);
    knobItem.locked = true;
    knobItem.enabled = false;
    doorA.enabled = true;
    doorA.locked = false;
    doorA.pushable = true;
    doorA.label = 'abrir la puerta';
    doorA.setGrips(GRIPS.bathDoorKnob(K));
    K.indicator?.material.color.set(FREE);
    st.state = 'open';
    st.hintAt = Infinity;
    st.wobble = null;
    houseState.quiet = 0;
    st.solving = false;
  }
  if (CFG.bathOpen) solve();

  return {
    get state() { return st.state; },
    knob: knobItem, socket, glass, ghost, doorC,
    update, solve,
    connect({ interaction, player }) { st.interaction = interaction; st.player = player; },
    setFx(fx) { st.fx = fx; knobItem.fx = fx; },
  };
}
