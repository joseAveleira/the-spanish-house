// Epílogo del primer puzle: después del portazo, la niña de la comunión en el rincón del baño.
//
// La puerta del baño se ha abierto de un tirón y dentro no hay nadie (bathdoor.js). Enseguida,
// desde el rincón del fondo, entre el váter y la pared del lavabo, una risita contenida, como de
// niña escondida jugando: sale de allí mismo, para que mires. Ese rincón se ve desde la puerta (a
// oscuras: la ráfaga te acaba de apagar la vela). Si no miras, vuelve a reírse cada pocos segundos.
// En cuanto miras al rincón, ella está ahí... a parpadeos, unos segundos: destellos cortos de
// luz fría, uno largo en el que se le ve bien la cara (y se ríe, juguetona), alguno movido, y el
// último se apaga despacio. Cada destello alumbra el rincón y te hace cosquillas en las manos. Si
// llevas la vela encendida, al final te la apaga de un soplido, ahí al lado. Pasa una sola vez
// (y al acabar avisa: 'bathgirl:done', que pone en marcha lo que viene después).
//
// La figura: fx/cornerghost.js. Su luz es la de las velas de la cómoda del dormitorio, prestada
// mientras parpadea (desde el baño no se ve la cómoda): así no hay una luz más en la casa, ni
// shaders que compilar ni coste por fotograma. Ajustes: TUNING.bathGirl (dónde, cuándo, su luz)
// y TUNING.sound.mix.girl (el volumen de la risa).
import * as THREE from 'three';
import * as L from '../layout.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import { createCornerGhost } from '../../fx/cornerghost.js';

// Los destellos: [desde (s), dura (s), nivel, extra]. extra.double = se ve doble (movida);
// extra.fade = se apaga despacio
const FLICKER = [
  [0.0, 0.05, 0.55], // un chispazo: ¿qué ha sido eso?
  [0.3, 0.04, 0.7],
  [0.41, 0.08, 0.85],
  [0.95, 0.46, 1.0], // ahí está: se le ve bien la cara (y se ríe)
  [1.58, 0.03, 0.6],
  [1.66, 0.06, 0.9, { double: 0.5 }],
  [1.78, 0.03, 0.7],
  [2.32, 0.13, 0.95],
  [2.52, 0.04, 0.5],
  [3.22, 0.07, 0.8, { double: 0.35 }],
  [3.36, 0.03, 0.55],
  [3.95, 0.6, 0.9, { fade: true }], // la última se apaga despacio, como una brasa
];
const GIGGLE_AT = 0.86; // s: la risa clara, justo antes del destello largo
const END = 4.9; // s: después del último destello, ya no está
const BLOW_AT = 5.3; // s: si llevas la vela encendida, te la sopla
const COLD = new THREE.Color(0xc9d8ff); // su luz

export function buildBathGirl(H, { doorA, bath }) {
  const { imgs, audio, bus, state: houseState, lights, world, renderer } = H;
  const T = TUNING.bathGirl;
  const ghost = createCornerGhost({ image: imgs?.portrait_comunion || null, x: T.pos[0], z: T.pos[1], eyeHeight: T.eyeHeight });
  world.add(ghost.group);
  for (const t of ghost.textures) renderer?.initTexture?.(t);

  // la luz prestada (lights.commode; house.update le pone cada fotograma la de las velas, y aquí,
  // después, la suya). Se devuelve como estaba
  const lend = { light: null, pos: new THREE.Vector3(), color: new THREE.Color(), distance: 0, decay: 2 };
  function borrow() {
    const l = lights.commode;
    if (!l || lend.light) return;
    lend.light = l;
    lend.pos.copy(l.position); lend.color.copy(l.color); lend.distance = l.distance; lend.decay = l.decay;
    l.color.copy(COLD); l.distance = 2.8; l.decay = 2;
  }
  function giveBack() {
    const l = lend.light;
    if (!l) return;
    l.position.copy(lend.pos); l.color.copy(lend.color); l.distance = lend.distance; l.decay = lend.decay;
    lend.light = null;
  }

  const st = { state: 'idle', clock: 0, at: Infinity, calls: 0, seen: 0, flick: null, player: null, interaction: null };
  const _p = new THREE.Vector3(), _q = new THREE.Vector3();
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };

  // ?bano=nina: sin el puzle, ya esperando (la primera risita, a los pocos segundos de empezar)
  if (CFG.bathGirl) { st.state = 'armed'; st.at = T.callAt; }
  if (CFG.bedroomAct) st.state = 'done'; // ?dormitorio: eso ya pasó

  // el portazo: empieza la cuenta
  bus?.on('bathdoor:burst', () => {
    if (st.state !== 'idle') return;
    st.state = 'armed';
    st.at = st.clock + T.callAt;
  });

  // la risita, desde el rincón (la primera y la segunda, contenidas; la tercera ya se oye clara)
  function call() {
    const id = ['giggle_hide_1', 'giggle_hide_2', 'giggle_2'][Math.min(st.calls, 2)];
    const kind = id.startsWith('giggle_hide') ? 'giggle_hide' : 'giggle';
    audio?.samples?.play(kind, ghost.mouth(_p), { id, ref: 0.9, roll: 1.1, cat: 'girl' });
    st.calls++;
    st.at = st.clock + T.callEvery * (st.calls === 1 ? 1 : 1.25);
    hold(2.5);
    if (st.state === 'armed') {
      st.state = 'called';
      st.since = st.clock;
    }
  }

  // ¿la ves? cerca, el rincón dentro de la vista y, desde fuera del baño, por el hueco de la
  // puerta (abierta): el marco tapa el rincón
  function sees() {
    const p = st.player;
    if (!p?.head) return false;
    const head = p.head, c = ghost.chest(_q);
    if (head.distanceTo(c) > T.seeDist || !p.sees(c, T.seeCos)) return false;
    if (!L.lineOfSight(head, c)) return false; // (ni a través de un tabique: desde el dormitorio o el zaguán)
    if (head.x > L.BATH.x1 - 0.02) {
      if (doorA.angle - doorA.min < 0.5) return false;
      const z0 = L.DOOR_A.z - L.DOOR_A.w / 2 + 0.05, z1 = L.DOOR_A.z + L.DOOR_A.w / 2 - 0.05;
      for (const wx of [L.CORR.x0, L.BATH.x1]) {
        const u = (wx - head.x) / (c.x - head.x), z = head.z + (c.z - head.z) * u;
        if (u > 0 && u < 1 && (z < z0 || z > z1)) return false;
      }
    }
    return true;
  }

  function startFlicker() {
    st.state = 'flicker';
    st.flick = { t: 0, cur: -1, giggled: false, blown: false };
    hold(END + 1.5);
    bath?.mouse?.hush?.(10);
    if (CFG.quality !== 'low') borrow();
    bus?.emit('bathgirl:seen', { position: ghost.chest(new THREE.Vector3()) });
  }

  function runFlicker(dt) {
    const q = st.flick;
    if (!q.frozen) q.t += dt;
    hold(Math.max(END, BLOW_AT) - q.t + 1.5); // (la casa no respira hasta que acaba: ni aunque la puerta, al quedarse quieta, lo pida)
    let i = -1;
    for (let k = 0; k < FLICKER.length; k++) { const f = FLICKER[k]; if (q.t >= f[0] && q.t < f[0] + f[1]) { i = k; break; } }
    let level = 0, double = 0;
    if (i >= 0) {
      const [t0, d, lv, ex = {}] = FLICKER[i];
      const u = (q.t - t0) / d;
      // entra en un instante (15 ms), zumba (no es una luz que se esté quieta) y la última se apaga
      level = lv * Math.min(1, (q.t - t0) / 0.015) * (0.8 + 0.2 * Math.random()) * (ex.fade ? Math.pow(1 - u, 1.6) : 1);
      double = ex.double || 0;
      if (i !== q.cur) { // un destello nuevo: cosquillas en las manos (más en el largo)
        const amp = 0.07 + 0.16 * lv * Math.min(1, d / 0.12);
        for (const h of st.interaction?.hands || []) if (h.connected) h.haptic?.(amp, Math.min(70, d * 1000));
        if (d > 0.3) bus?.emit('house:gust', { position: ghost.chest(_p), radius: 3, strength: 0.18, delay: 0 }); // la llama se encoge
      }
    }
    q.cur = i;
    ghost.flash(level, { double, seed: i >= 0 ? i + 1 : null });
    if (!q.giggled && q.t >= GIGGLE_AT) {
      q.giggled = true;
      audio?.samples?.play('giggle', ghost.mouth(_p), { id: 'giggle_1', ref: 0.9, roll: 1.1, cat: 'girl' });
    }
    // al final, si llevas la vela encendida, un soplido a tu lado y se apaga
    if (!q.blown && q.t >= BLOW_AT) {
      q.blown = true;
      const light = st.player?.light;
      if (light && light.intensity > 0) {
        light.getWorldPosition(_q);
        _p.copy(ghost.chest(_p)).sub(_q).setY(0).normalize().multiplyScalar(0.25).add(_q); // entre ella y tu vela, muy cerca
        audio?.blowOut?.(_p.clone(), TUNING.sound.ghostBlowGain, 'ambient');
        bus?.emit('house:gust', { position: _p.clone(), radius: 1, strength: 1.5, delay: 0.12 });
      }
    }
    if (q.t >= Math.max(END, BLOW_AT + 0.1)) {
      st.flick = null;
      ghost.flash(0);
      giveBack();
      finish(true);
    }
  }

  // se acabó (la hayas visto o no): lo que viene después puede empezar
  function finish(seen) {
    if (st.state === 'done') return;
    st.state = 'done';
    bus?.emit('bathgirl:done', { seen });
  }

  function update(dt, t, playing = true) {
    if (!playing) { // en pausa, ella también espera (sin verse; y la luz prestada, apagada)
      if (lend.light) lend.light.intensity = 0;
      if (st.state === 'flicker') { ghost.flash(0); ghost.update(0, null); }
      return;
    }
    st.clock += dt;
    if (st.state === 'armed' || st.state === 'called') {
      const head = st.player?.head;
      const near = head && Math.hypot(head.x - T.pos[0], head.z - T.pos[1]) < T.callDist;
      if (st.state === 'called') {
        st.seen = sees() ? st.seen + dt : 0;
        if (st.seen > 0.08 && st.clock > st.since + T.showAfter) startFlicker(); // (primero se la oye; luego se la ve)
        else if (st.clock > st.since + T.waitMax) finish(false); // no has querido mirar: se va sin dejarse ver
      }
      if ((st.state === 'armed' || st.state === 'called') && st.clock >= st.at && st.calls < T.callMax && near) call();
    }
    if (st.state === 'flicker') runFlicker(dt);
    ghost.update(dt, st.player?.head || null);
    if (lend.light) { // (después de house.update, que le ha puesto la de las velas)
      ghost.lightAt(lend.light.position);
      lend.light.intensity = ghost.level * T.light;
    }
  }

  return {
    get state() { return st.state; },
    ghost, update,
    connect({ interaction, player }) { st.interaction = interaction; st.player = player; },
    // para pruebas y para ajustar: que se ría ya / que aparezca ya
    debugCall() { if (st.state === 'idle') { st.state = 'armed'; } call(); },
    debugShow() { if (st.state !== 'flicker') startFlicker(); },
    // el parpadeo quieto en el instante t (s): para fotos
    debugAt(t) {
      if (st.state !== 'flicker') startFlicker();
      Object.assign(st.flick, { t, frozen: true, giggled: true, blown: true });
    },
  };
}
