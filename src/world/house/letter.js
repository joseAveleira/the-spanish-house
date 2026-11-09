// La carta del médico: alguien la echa por debajo del portón.
//
// Un rato después de la niña del rincón (cuando la casa está tranquila): pasos lentos por la calle
// que se acercan, tres golpes en el portón, un silencio... y un sobre que entra raspando la piedra
// por debajo de la puerta, con la carta. Luego los pasos se van y, lejos, ladra un perro. Es una
// carta del médico de la Seguridad Social a la abuela, fechada cinco días antes de su muerte
// (textures/letter.js): cuenta lo de la niña y cómo hay que dejar la muñeca para poder coger el
// rosario (rosary.js). Se lee a la luz de la vela, cogiéndola con la mano; en pantalla, al cogerla
// (E), se pone delante de los ojos.
// Ajustes: TUNING.letter. Avisa por el bus: 'letter:delivered', 'letter:read' (la primera vez).
import * as THREE from 'three';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import { Grabbable } from '../../interaction/kinds.js';
import { G } from '../../interaction/grips.js';
import { letterSheet, envelope } from '../props/letter.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3();
const UP = V(0, 1, 0), FACE_UP = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);

// papel que se lee: en pantalla, al cogerlo, se pone delante de los ojos y de cara
export class Readable extends Grabbable {
  constructor({ readAt = V(0, -0.02, -0.33), flatOff = 0.002, ...opts }) {
    super(opts);
    this.readAt = readAt;
    this.flatOff = flatOff;
  }
  onUse(sys) {
    const picking = !sys.desktopHeld;
    super.onUse(sys);
    if (picking && sys.desktopHeld === this) {
      // (el punto de agarre de pantalla está abajo a la derecha: desde ahí, al centro de la vista)
      this.object.position.copy(this.readAt).sub(sys.desktopHold.position);
      this.object.quaternion.identity();
    }
  }
}

// dónde acaban, ya dentro: en las baldosas del zaguán, junto al portón (x, z, giro)
const REST = { env: [0.06, -0.2, 0.32], sheet: [-0.05, -0.27, -0.18] };
const ENV_Y = 0.0013, SHEET_Y = 0.0056; // (la hoja, doblada en tres, baja 5 mm por los pliegues)
const UNDER = 0.36; // z bajo la hoja del portón (por donde entran)

export function buildLetter(H, { tex }) {
  const { dynRoot, addI, grabbableBase, grabCbs, audio, bus, state: houseState, markShadowsNear } = H;
  const T = TUNING.letter;
  const sheet = letterSheet(tex.sheet), env = envelope(tex.envelope);
  // tumbados en el suelo, boca arriba (el papel está en el plano XY mirando a +Z) y girados ry
  const lay = (o, [x, z, ry], y) => { o.position.set(x, y, z); o.quaternion.setFromAxisAngle(UP, ry).multiply(FACE_UP); };
  for (const o of [env, sheet]) dynRoot.add(o);
  lay(env, REST.env, ENV_Y);
  lay(sheet, REST.sheet, SHEET_Y);
  const sheetItem = addI(new Readable({
    id: 'letter', object: sheet, label: 'coger la carta', radius: 0.12, upright: 'flat', flatOff: SHEET_Y, sound: 'paper',
    grips: [G.pinch('auto', [0.215, 0.315, 0.002], { edge: true })], ...grabbableBase, ...grabCbs(sheet),
  }));
  const envItem = addI(new Readable({
    id: 'envelope', object: env, label: 'coger el sobre', radius: 0.1, upright: 'flat', flatOff: ENV_Y, sound: 'paper', readAt: V(0, -0.03, -0.3),
    grips: [G.pinch('auto', [0.225, 0.115, 0.002], { edge: true })], ...grabbableBase, ...grabCbs(env),
  }));
  sheetItem.enabled = envItem.enabled = false;
  // hasta que llegan, bajo el suelo (visibles: así su shader se compila al cargar con el resto)
  const HIDE = -1;
  env.position.y = sheet.position.y = HIDE;
  const st = { state: 'waiting', at: Infinity, clock: 0, slide: null, read: false, player: null, seq: [] };
  const later = (sec, fn) => st.seq.push({ at: st.clock + sec, fn });
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };

  // el papel en la mano: cruje (y la primera vez, «la has leído»... y alguien la lee contigo)
  for (const it of [sheetItem, envItem]) {
    const base = it.onGrabCb;
    it.onGrabCb = (x) => {
      base?.(x);
      audio?.samples?.play('paper', it.object.getWorldPosition(_v).clone(), { gain: 0.45, ref: 0.5, roll: 1.3, cat: 'paper' });
      if (it === sheetItem && !st.read) { st.read = true; bus?.emit('letter:read', {}); later(T.overShoulder, overShoulder); }
    };
  }

  // mientras la lees: una risita contenida justo detrás de ti, por encima del hombro, y la llama
  // de tu vela que se ladea como si alguien respirara a tu espalda
  function overShoulder() {
    const p = st.player;
    if (!p) return;
    const back = V(-p.viewDir.x, 0, -p.viewDir.z).normalize();
    const at = p.head.clone().addScaledVector(back, 0.45).add(V(back.z * 0.15, -0.05, -back.x * 0.15));
    audio?.samples?.play('giggle_hide', at, { id: 'giggle_hide_2', gain: T.shoulderGain, ref: 0.4, roll: 1.4, cat: 'girl' });
    bus?.emit('house:gust', { position: at, radius: 1.2, strength: 0.2, delay: 0 });
  }

  function show() {
    lay(env, REST.env, ENV_Y);
    lay(sheet, REST.sheet, SHEET_Y);
    sheetItem.enabled = envItem.enabled = true;
  }

  // ya dentro, sin la escena (pruebas, ?dormitorio)
  function placeInside() {
    show();
    st.state = 'delivered';
    markShadowsNear?.(V(0, 0, -0.3), 2);
  }

  // la escena: pasos que se acercan, tres golpes, silencio, el sobre que entra, pasos que se van
  function deliver() {
    st.state = 'delivering';
    hold(9);
    const street = (z, x = 0.15) => V(x, 0.05, z);
    const steps = (from, to, n, t0, gap) => {
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) : 0, p = street(from + (to - from) * u, 0.4 - 0.5 * u);
        later(t0 + i * gap, () => {
          if (!audio?.samples?.play('step_street', p, { id: 'step_street_1', gain: 1, ref: 1.6, roll: 1, lowpass: 1500, cat: 'street' })) {
            audio?.samples?.play('step_tile', p, { gain: 1.4, ref: 1.6, roll: 1, lowpass: 900, cat: 'street' });
          }
        });
      }
    };
    steps(4.5, 1.1, 5, 0, 0.72); // se acerca alguien por la calle...
    later(4.1, () => { // ...llama al portón...
      const k = V(0, 1.25, 0.45);
      if (!audio?.samples?.play('knock', k, { gain: T.knockGain, ref: 1.5, cat: 'knock' })) audio?.knocks?.(k, 3);
    });
    later(7.4, slideIn); // ...silencio... y el sobre entra por debajo
    steps(1.1, 5, 5, 9.2, 0.7); // se va
    later(13.5, () => audio?.samples?.play('dog_far', V(18, 2, 30), { gain: 0.7, ref: 8, roll: 1, cat: 'ambient' }));
  }

  function slideIn() {
    st.slide = { t: 0 }; // (runSlide la coloca bajo la puerta en este mismo fotograma; se coge al acabar)
    if (!audio?.samples?.play('paper_slide', V(0, 0.02, 0.1), { gain: 1, ref: 0.7, roll: 1.2, cat: 'paper' })) {
      audio?.samples?.play('paper', V(0, 0.02, 0.1), { gain: 0.8, ref: 0.7, roll: 1.2, cat: 'paper' });
    }
  }

  // el sobre y la carta, de debajo de la puerta a su sitio (frenando sobre la piedra)
  const D = 0.75;
  function runSlide(dt) {
    const s = st.slide;
    s.t += dt;
    const u = Math.min(1, s.t / D);
    for (const [o, r, y, lag] of [[env, REST.env, ENV_Y, 0], [sheet, REST.sheet, SHEET_Y, 0.06]]) {
      const e = 1 - Math.pow(1 - Math.max(0, Math.min(1, (u - lag) / (1 - lag))), 2.6);
      lay(o, [r[0] * e + 0.02 * (1 - e), UNDER + (r[1] - UNDER) * e, r[2] * e], y);
    }
    if (u >= 1) {
      st.slide = null;
      st.state = 'delivered';
      sheetItem.enabled = envItem.enabled = true;
      markShadowsNear?.(V(0, 0, -0.3), 2);
      bus?.emit('letter:delivered', {});
    }
  }

  bus?.on('bathgirl:done', () => { if (st.state === 'waiting') st.at = st.clock + T.after; });
  if (CFG.bedroomAct) placeInside();

  function update(dt, t, playing = true) {
    if (!playing) return;
    st.clock += dt;
    for (let i = st.seq.length - 1; i >= 0; i--) if (st.clock >= st.seq[i].at) { const fn = st.seq[i].fn; st.seq.splice(i, 1); fn(); }
    if (st.state === 'waiting' && st.clock >= st.at && !(houseState.quiet > 0)) deliver();
    if (st.slide) runSlide(dt);
  }

  return {
    get state() { return st.state; },
    get read() { return st.read; },
    sheet: sheetItem, envelope: envItem, update,
    connect({ player }) { st.player = player; },
    // para pruebas
    debugDeliver() { if (st.state === 'waiting') deliver(); },
    debugPlace() { if (st.state !== 'delivered') placeInside(); },
  };
}
