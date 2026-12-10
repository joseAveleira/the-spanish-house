// El despacho del abuelo, tras la puerta C, y el final.
//
// La puerta se abre con la llave de la Virgen (girada en su bocallave: se abre sola un palmo, con un
// quejido). Dentro, el cuarto de un hombre de caza y de mando: sus trofeos, su retrato de Franco,
// sus papeles (studyprops.js, studypapers.js) y, en la pared del fondo, una puerta tapiada con yeso
// encima, la cruz de cal de la abuela, un detente y un reclinatorio delante: la alcoba de Amparo.
// La escopeta está en su armero, vacía (la canana, en el armario de la abuela: wardrobe.js), y
// encadenada: la cadena pasa por el guardamonte y por una armella de la tabla, cerrada con un candado
// de latón (props/padlock.js). No sale: tiras y la cadena se tensa. Con la llave inglesa del baño, a
// golpes, el candado revienta, cae al suelo y la cadena se escurre: ya se puede coger.
//   · Sin la canana, al cogerla se abre igual y se queda un momento abierta: las dos recámaras,
//     vacías ('shotgun:empty'); se cierra y el gatillo solo hace clic. Si te cuelgas la canana con
//     ella en la mano, se carga entonces.
//   · Al cogerla con la canana puesta se abre, entran los dos cartuchos y se cierra. Al poco, tras el
//     tabique: tres golpes (los mismos que contestaban tras la puerta C), una niña que tararea,
//     uñas contra el ladrillo, grietas, polvo... y revienta por abajo: sale ella, a rastras, con su
//     vestido de comunión y un barrote de hierro en la mano (entities/crawler.js).
//   · El primer tiro lo esquiva de un latigazo (el plomo destroza el sitio donde estaba). Luego
//     viene a por ti, más deprisa, y salta: si el segundo tiro le da, la tumba.
//   · Si no le das, te alcanza: su cara contra la tuya, a oscuras... y se oye cómo te tabican. La
//     noche vuelve a empezar: estás en la puerta del despacho, la escopeta en su sitio y el tabique
//     entero.
//   · Muerta, se viene abajo lo que queda del tabique. En su alcoba, el ventanuco que daba a la calle
//     también está tapiado, pero entre los ladrillos se cuela la luna (y la llama de tu vela se
//     inclina hacia allí). Con su barrote, a golpes, se abre: y por ese agujero sales.
// Avisa por el bus: 'study:open', 'study:chained' (intentas coger la escopeta encadenada),
// 'study:unchained' (revienta el candado), 'shotgun:empty' (la coges sin cartuchos: abierta, vacía;
// cada vez), 'study:climax', 'study:burst', 'shot', 'crawler:dodge',
// 'crawler:dead', 'study:caught', 'study:reset', 'study:window', 'study:end'.
// Ajustes: TUNING.study (TUNING.shotgun, TUNING.crawler, TUNING.padlock).
import * as THREE from 'three';
import { t as tr } from '../../i18n.js';
import * as L from '../layout.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import * as P from '../props.js';
import { StaticBatcher } from '../geometry.js';
import { Shotgun, Wrench, ActionSpot, Interactable, drivePos } from '../../interaction/kinds.js';
import { Flame } from '../fx.js';
import { GRIPS } from '../grips-data.js';
import { Crawler } from '../../entities/crawler.js';
import { buildAmparoRoom } from './amparo.js';
import { buildTabique } from './tabique.js';
import { buildStudyProps } from './studyprops.js';
import { buildStudyPapers } from './studypapers.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion();
const _lk = V(), _la = V(), _lb = V(), _lc = V(), _ld = V(), _pull = V(); // (el candado)

export function buildStudy(H, { arch, doorC, wardrobe, crawlerGltf = null, crawlerMeta = null, flameSources = [] }) {
  const { R, world, audio, bus, state: houseState, lights, blockers, addI, grabbableBase, grabCbs, markShadowsNear, fxRef } = H;
  const T = TUNING.study;
  const root = arch.study, alcove = arch.alcove;
  world.add(root);
  // los muebles y los papeles (lo estático se funde con las paredes del despacho)
  const props = buildStudyProps(H, { root }) || {};
  const papers = buildStudyPapers(H, { root, deskTop: props.deskTop, imgs: H.imgs, props }) || {};
  // la mariposa de la abuela, encendida al pie del tabique: con ella se puede volver a encender la vela
  // (mientras dure: el reventón la apaga)
  if (props.mariposaFlame) {
    props.mariposaFlame.group.updateWorldMatrix(true, false);
    const mp = props.mariposaFlame.group.getWorldPosition(V());
    flameSources.push({ id: 'mariposa', pos: mp, isLit: () => props.mariposaFlame.group.visible && root.visible });
  }
  // el pomo de dentro de la C, en el suelo, donde cayó cuando sacaste el de fuera (primer acto)
  const innerKnob = P.bathKnob(R);
  innerKnob.position.set(L.STUDY.x1 - 0.18, 0.025, L.DOOR_C.z - 0.62); // (tumbado, fuera del barrido de la hoja)
  innerKnob.rotation.set(0, 0.7, 0);
  root.add(innerKnob);
  // el tabique de la alcoba y el ventanuco tapiado de la alcoba (este, con la luna detrás)
  const AD = L.ALCOVE_DOOR, AW = L.ALCOVE_WINDOW;
  const tab = buildTabique(H, { root, base: V(AD.x, 0, (L.STUDY.z1 + L.ALCOVE.z0) / 2), width: AD.w, height: AD.h, plaster: true, seed: 23, wallT: L.ALCOVE.z0 - L.STUDY.z1, wall: 'study-S' });
  const win = buildTabique(H, { root: alcove, base: V(L.ALCOVE.x0 - L.EXT_T / 2, AW.y0, AW.z), yaw: -Math.PI / 2, width: AW.w, height: AW.y1 - AW.y0, plaster: false, moon: true, floorY: -AW.y0, outside: 0.06, seed: 41 });
  alcove.add(nightBehind(AW, H.renderer));
  // su vela de comunión: un cirio con su lazo de raso, en el suelo de la alcoba (se enciende sola)
  const cirio = communionCandle(R);
  cirio.group.position.set(AD.x + 0.32, 0, L.ALCOVE.z0 + 0.42);
  alcove.add(cirio.group);
  const cirioFlame = new Flame({ seed: 7, height: 0.03, width: 0.012, glowSize: 0.22 });
  cirioFlame.group.position.copy(cirio.group.position).add(V(0, cirio.top, 0));
  cirioFlame.group.visible = false;
  alcove.add(cirioFlame.group);
  flameSources.push({ id: 'amparo', pos: cirioFlame.group.position, isLit: () => cirioFlame.group.visible });
  // lo suyo: sus dibujos a carbón (bajo el ventanuco, su plan: «CON EL YERRO SALGO»), su muñeca de trapo, las tabas
  buildAmparoRoom(H, { alcove });
  // lotes: la alcoba aparte (se esconde hasta que se rompe el tabique)
  const ab = new StaticBatcher();
  ab.addTree(alcove);
  ab.build(alcove);
  alcove.userData.dynamic = true;
  H.put(P.doorCasing(R, { w: L.DOOR_C.w, h: L.DOOR_C.h, depth: 0.022 }), L.STUDY.x1, 0, L.DOOR_C.z - L.DOOR_C.w / 2, -Math.PI / 2, root); // el marco de la C, por dentro
  const sb = new StaticBatcher();
  sb.addTree(root);
  sb.build(root);
  alcove.visible = false;
  // (las cajas de lo que tiene huesos, ya: seal() las mira al cerrarse la C, y calcularlas en ese
  // momento daba un tirón justo en el portazo)
  H.dynRoot?.updateMatrixWorld(true);
  H.dynRoot?.traverse((o) => { if (o.isSkinnedMesh && !o.boundingBox) o.computeBoundingBox(); });

  // llamar al tabique (en pantalla, E; en VR, tocarlo con la mano): contestan desde dentro
  const knockSpot = addI(new ActionSpot({ id: 'tabique', position: tab.face(V()).setY(1.2), label: 'llamar', radius: 0.3, range: 1.5, action: () => knockBack() }));

  // ---------------------------------------------------------------- la escopeta, en su armero
  const gun = P.shotgun(R);
  const rack = props.rack || { pos: V(-2.2, 1.3, -9.78), quat: new THREE.Quaternion() };
  gun.group.position.copy(rack.pos);
  gun.group.quaternion.copy(rack.quat);
  root.add(gun.group);
  gun.group.userData.dynamic = true;
  const gunItem = addI(new Shotgun({
    id: 'shotgun', object: gun.group, label: 'coger la escopeta', sound: 'metal', parts: gun, ...grabbableBase, ...grabCbs(gun.group),
    grips: GRIPS.shotgun, loaded: 0,
    canGetShells: () => (wardrobe?.shells ?? 0),
    onLoaded: (it) => { wardrobe?.useShells?.(it.loaded); loadedGun(); },
    onEmpty: () => bus?.emit('shotgun:empty', {}), // (abierta en la mano: las dos recámaras, vacías)
    onFire: (shot) => fire(shot),
    onDry: ({ hand }) => { audio?.samples?.play('gun_dry', gun.group.getWorldPosition(_a), { gain: 0.4, cat: 'gun', ref: 0.5 }) || audio?.sfx?.latchClick?.(_a, { gain: 0.4 }); if (hand?.side === 'desktop') club(); },
  }));
  gunItem.flatOff = 0.02;

  // ---------------------------------------------------------------- ella
  const crawler = new Crawler({ gltf: crawlerGltf, meta: crawlerMeta, audio, bus, avoid: keepInside });
  root.add(crawler.root);
  crawler.onReach = () => caught();
  crawler.onDead = () => killed();
  // el barrote de hierro que lleva en la mano (con él rompió el tabique; con él saldrás tú)
  const bar = ironBar(R);
  const handBone = crawler.bones.hand_R || crawler.rag?.arms?.[0];
  if (handBone) { handBone.add(bar); bar.position.set(0, 0.02, 0.04); bar.rotation.set(Math.PI / 2, 0, 0.3); }
  const barItem = addI(new Wrench({
    id: 'iron-bar', object: bar, label: 'coger el barrote', ...grabbableBase, ...grabCbs(bar),
    grips: GRIPS.ironBar, headLocal: V(0, 0, 0.3), headRadius: 0.03, aim: () => windowAim(),
  }));
  barItem.enabled = false;

  const st = {
    state: CFG.act3 ? 'explore' : 'closed', // closed → explore → climax → fight → dead → escape → end (y caught → explore)
    clock: 0, seq: [], player: null, interaction: null, hurt: null, camera: null,
    teased: 0, dodgeUsed: false, flash: null, strikes: 0, winOpen: false, ended: false, fade: 0, fadeTo: 0,
    seen: false,
  };
  const later = (sec, fn) => { const id = st.epoch; st.seq.push({ at: st.clock + sec, fn, id }); };
  st.epoch = 0;
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };
  const inside = () => { const h = st.player?.head; return !!h && h.x < L.CORR.x0 - 0.02 && h.z > L.STUDY.z0 && (h.z < L.STUDY.z1 + 0.2 || (alcove.visible && h.z < L.ALCOVE.z1 && h.x > L.ALCOVE.x0 - 0.5)); }; // (o en la alcoba)
  const deep = () => inside() && st.player.head.x < L.STUDY.x1 - 0.25; // (dentro y pasada la hoja de la puerta: ahí ya puede cerrarse de golpe)

  // ---------------------------------------------------------------- la cadena y el candado
  // Mientras aguanta el candado, la escopeta no se coge: la agarra ChainedGun (VR: la mano se queda en
  // ella y, al tirar, cede un palmo de nada, la cadena se tensa y suena; pantalla: E, dos o tres
  // tirones). La primera vez se dice ('study:chained'). La llave inglesa del baño lo revienta (VR: un
  // golpe con velocidad cuya cabeza pase por el candado; pantalla: el clic con la llave mirándolo de
  // cerca). Lo roto sigue roto si la noche vuelve a empezar (reset).
  const TP = TUNING.padlock;
  const GUARD = V(0, -0.002, -0.05); // por dónde pasa la cadena por el guardamonte (en la escopeta)
  const lock = P.chainedPadlock(R, {
    guard: (out) => { gun.group.updateWorldMatrix(true, false); return out.copy(GUARD).applyMatrix4(gun.group.matrixWorld); },
    guardOn: () => !gunItem.held && !gunItem.falling,
    eye: props.chainEye || V(-2.01, rack.pos.y - 0.038, L.STUDY.z0 + 0.0462),
    wallZ: L.STUDY.z0,
    board: props.rackBoard || { x0: -2.775, x1: -1.725, y0: rack.pos.y - 0.06, y1: rack.pos.y + 0.06, z: L.STUDY.z0 + 0.03 },
    floorAt: H.supportAt || (() => 0),
    audio, fxRef, gains: { hit: TP.hitGain, rattle: TP.rattleGain },
  });
  root.add(lock.group);
  gunItem.enabled = false;
  // (y aunque alguien la pida directamente, encadenada no sale: tira de la cadena)
  const gunUse = gunItem.onUse.bind(gunItem);
  gunItem.onUse = (sys) => (lock.chained && sys.desktopHeld !== gunItem ? chainedGun.onUse(sys) : gunUse(sys));
  // lo que cede la escopeta al tirar de ella (un muelle duro: vuelve a su sitio)
  const tug = { off: V(), vel: V(), want: V(), t: -1, pulses: 0, cool: 0, prev: 0 };
  function tryChained() {
    bus?.emit('study:chained', {});
    lock.jolt(_pull.subVectors(st.player?.head || rack.pos, rack.pos).setY(0).normalize(), 0.6);
  }
  const chainedGun = addI(new ChainedGun({
    gunItem, node: gun.group, grips: GRIPS.shotgun,
    onTry: () => tryChained(),
    onPull: (pull, h, dt) => {
      // cede como mucho TP.slack; si de un tirón se tensa la cadena: suena, salta el candado y en la mano se nota
      const d = pull.length();
      tug.want.copy(pull).multiplyScalar(d > 1e-6 ? (TP.slack * Math.tanh(d / (TP.slack * 2.5))) / d : 0);
      tug.want.z = Math.max(0, tug.want.z); tug.want.y = Math.max(-0.002, tug.want.y); // (contra la tabla y los tacos no entra)
      const sp = (d - tug.prev) / Math.max(dt, 1 / 90);
      tug.prev = d;
      tug.cool -= dt;
      if (d > TP.slack * 1.6 && sp > 0.35 && tug.cool <= 0) { tug.cool = 0.35; h.haptic(0.7, 60); lock.jolt(_pull.copy(pull).normalize(), Math.min(1, sp / 1.2)); }
    },
    onLetGo: () => { tug.want.set(0, 0, 0); tug.prev = 0; },
    onDesktop: () => { if (tug.t < 0) { tug.t = 0; tug.pulses = 0; } tryChained(); },
  }));
  // revienta: la escopeta ya se coge (y si alguien la tenía agarrada por la cadena, la suelta)
  lock.onFree = () => {
    const h = chainedGun.held, I = st.interaction;
    if (h && I && h.side !== 'desktop') { I.release(h); h.pressAge = Infinity; }
    chainedGun.enabled = false;
    gunItem.enabled = true;
    tug.t = -1; tug.want.set(0, 0, 0); tug.off.set(0, 0, 0); tug.vel.set(0, 0, 0);
    gun.group.position.copy(rack.pos);
    bus?.emit('study:unchained', {});
  };
  lock.onSettle = () => markShadowsNear?.(lock.center(_lk), 2);
  // la llave inglesa (del baño): en pantalla, su clic va al candado si lo tienes cerca y delante
  const wrench = H.interactables?.find((it) => it.id === 'wrench') || null;
  function padlockAim() {
    const p = st.player;
    if (!p || !lock.chained || !root.visible) return null;
    const c = lock.center(_lc);
    const d = c.distanceTo(p.head);
    if (d > TP.desktopRange || _ld.subVectors(c, p.head).divideScalar(d).dot(p.viewDir) < Math.cos(THREE.MathUtils.degToRad(TP.desktopAngle))) return null;
    return L.lineOfSight(p.head, c, 0.1) ? c : null;
  }
  if (wrench) {
    const baseAim = wrench.aim;
    wrench.aim = () => { const c = padlockAim(); st.lockAimed = !!c; return c || baseAim(); };
    // en ?despacho (pruebas), la llave ya está en el suelo del despacho, junto a la puerta
    if (CFG.act3) {
      wrench.falling = false;
      wrench.object.position.set(L.STUDY.x1 - 0.5, 0.0075, L.DOOR_C.z - 0.5);
      wrench.object.rotation.set(0, 0.9, Math.PI / 2);
      wrench.object.updateWorldMatrix(true, true);
    }
  }
  // cada fotograma: lo que cede la escopeta, la llave contra el candado y la mano que lo toca
  function updateLock(dt) {
    lock.update(dt);
    if (!lock.chained) {
      if (gunItem.held || gunItem.falling) lock.releaseGuard(); // (te la llevas: la cadena que quedara en el guardamonte, fuera)
      return;
    }
    // en pantalla, E: tres tirones hacia ti
    if (tug.t >= 0) {
      tug.t += dt;
      const k = Math.floor(tug.t / 0.24), ph = tug.t - k * 0.24;
      if (k >= 3) { tug.t = -1; tug.want.set(0, 0, 0); } else {
        if (k >= tug.pulses) { tug.pulses = k + 1; if (k > 0) lock.jolt(_pull.subVectors(st.player?.head || rack.pos, rack.pos).setY(0).normalize(), 0.8); }
        tug.want.subVectors(st.player?.head || rack.pos, rack.pos);
        tug.want.y *= 0.4; // (hacia ti y un poco hacia arriba, como para descolgarla)
        tug.want.normalize().multiplyScalar(ph < 0.13 ? TP.slack * Math.sin((Math.PI * ph) / 0.13) : 0);
      }
    }
    // el muelle (a pasos cortos: estable aunque el fotograma tarde)
    const moving = tug.off.lengthSq() > 1e-12 || tug.vel.lengthSq() > 1e-10 || tug.want.lengthSq() > 1e-12;
    if (moving) {
      for (let n = Math.ceil(dt / (1 / 240)), i = 0; i < n; i++) {
        const h = dt / n;
        _la.subVectors(tug.want, tug.off).multiplyScalar(900).addScaledVector(tug.vel, -40);
        tug.vel.addScaledVector(_la, h);
        tug.off.addScaledVector(tug.vel, h);
      }
      if (tug.want.lengthSq() < 1e-12 && tug.off.lengthSq() < 1e-10 && tug.vel.lengthSq() < 1e-8) { tug.off.set(0, 0, 0); tug.vel.set(0, 0, 0); }
      gun.group.position.copy(rack.pos).add(tug.off);
      lock.wake();
    }
    if (wrench) lockStrikes(dt);
    // VR: la mano libre que lo toca, lo mece
    const I = st.interaction;
    st.nudgeCool = (st.nudgeCool ?? 0) - dt;
    if (I?.renderer.xr.isPresenting && st.nudgeCool <= 0) {
      const c = lock.center(_lk);
      for (const h of I.hands) {
        if (!h.connected || h.held || h.holdsCandle || h.position.distanceTo(c) > 0.06 || (h.rawVel?.length() || 0) < 0.3) continue;
        st.nudgeCool = 0.5;
        lock.tap(h.rawVel, 0.4);
        h.haptic(0.15, 20);
      }
    }
  }
  // la llave contra el candado: lo más cerca que pasa la cabeza en este fotograma y a qué velocidad va hacia él
  function lockStrikes(dt) {
    st.lockCool = (st.lockCool ?? 0) - dt;
    const s = wrench.strike;
    if (s !== st.lastStrike) { st.lastStrike = s; st.lockStrike = s && st.lockAimed ? s : null; st.lockAimed = false; }
    const vr = !!wrench.held && wrench.held.side !== 'desktop';
    if (!vr && !s) { st.headPrev = null; return; }
    const c = lock.center(_lk), head = wrench.headPos;
    if (s && s === st.lockStrike) s.target.copy(c); // (el clic va al candado aunque se esté meciendo)
    const a = st.headPrev || (st.headPrev = V().copy(head)); // (donde estaba la cabeza el fotograma anterior)
    _la.subVectors(head, a);
    const L2 = _la.lengthSq();
    const t = L2 > 1e-10 ? THREE.MathUtils.clamp(_lb.subVectors(c, a).dot(_la) / L2, 0, 1) : 1;
    _lb.copy(a).addScaledVector(_la, t);
    _lc.subVectors(c, a); // (hacia el candado desde donde estaba)
    a.copy(head);
    if (_lb.distanceTo(c) > TP.reach || st.lockCool > 0) return;
    // lo que va hacia él; de refilón cuenta algo menos
    const v = wrench.headVel;
    if (_lc.lengthSq() < 1e-8) _lc.copy(v);
    _lc.normalize();
    let speed = Math.max(v.dot(_lc), 0.6 * v.length());
    if (s) speed = s.soft ? TP.tapSpeed + 0.05 : Math.max(speed, TP.hitSpeed + 0.4);
    if (speed < TP.tapSpeed) return;
    st.lockCool = TP.cooldown;
    const hand = vr ? wrench.held : null;
    if (speed < TP.hitSpeed) { lock.tap(_lc, 0.5); hand?.haptic?.(0.25, 25); return; }
    hand?.haptic?.(0.9, 70);
    lock.hit({ point: _lb, dir: v.lengthSq() > 1e-4 ? _ld.copy(v).normalize() : _lc, speed, power: speed >= TP.strongSpeed ? 1.5 : 1, hits: TP.hits });
  }

  // ---------------------------------------------------------------- la puerta C
  function unlock({ swing = true } = {}) {
    if (!doorC.locked) return;
    doorC.locked = false;
    doorC.pushable = true;
    doorC.label = 'abrir la puerta';
    doorC.setGrips(GRIPS.knobDoorNoKnob(doorC.knob.local));
    L.openArea('study');
    L.openArea('studyDoor');
    later(1.5, () => lock.prepareSounds?.()); // (los sonidos del candado, hechos antes del primer tirón)
    if (swing) { doorC.target = doorC.min + T.swing; doorC.vel = 0; } // se abre sola un palmo, despacio
    const p = doorC.getHandle(_a).clone();
    audio?.samples?.play('key_lock', p, { gain: 0.8, ref: 0.6, cat: 'door' }) || audio?.sfx?.latchClick?.(p, { gain: 0.8 });
    if (swing) later(0.4, () => { audio?.doorCreak?.(p, 0.45); bus?.emit('house:gust', { position: p, radius: 2.5, strength: 0.2, delay: 0.1 }); });
    hold(4);
    if (st.state === 'closed') st.state = 'explore';
    bus?.emit('study:open', {});
  }
  bus?.on('doorC:unlock', () => unlock());
  if (CFG.act3) { unlock({ swing: false }); doorC.angle = doorC.min + 1.4; doorC.pivot.rotation.y = doorC.angle; }

  // ---------------------------------------------------------------- antes: lo que se oye tras el tabique
  function tease() {
    st.teased++;
    const at = tab.face(V());
    if (st.teased === 1) audio?.knocks?.(at, 2);
    else if (!audio?.samples?.play('girl_hum', at, { gain: 0.5, ref: 0.6, cat: 'girl', duration: 3.5, fade: 0.8 })) audio?.samples?.play('giggle_hide', at, { gain: 0.5, ref: 0.6, cat: 'girl' });
  }

  // ---------------------------------------------------------------- la escopeta, cargada: empieza
  function loadedGun() {
    if (st.state !== 'explore') return;
    if (!deep()) { st.pending = true; return; } // (empieza cuando entres del todo)
    st.pending = false;
    st.state = 'climax';
    knockSpot.enabled = false;
    hold(60);
    slamDoor();
    bus?.emit('study:climax', {});
    const at = () => tab.face(V());
    const C = T.climax;
    // (cada paso, solo si sigue el clímax: un tiro al tabique antes de tiempo la saca ya)
    const step = (sec, fn) => later(sec, () => { if (st.state === 'climax') fn(); });
    step(C.knock, () => audio?.knocks?.(at(), 3));
    step(C.hum, () => audio?.samples?.play('girl_hum', at(), { gain: 0.7, ref: 0.7, cat: 'girl' }) || audio?.samples?.play('giggle', at(), { id: 'giggle_2', gain: 0.6, ref: 0.7, cat: 'girl' }));
    step(C.scratch, () => { audio?.samples?.play('nails_brick', at(), { gain: 1.8, ref: 0.6, cat: 'scare' }) || audio?.samples?.play('claw_scratch', at(), { gain: 0.7, ref: 0.6, cat: 'scare' }); tab.crack(1); });
    step(C.crack2, () => { tab.crack(2); shakeKneeler(0.4); });
    step(C.crack3, () => { tab.crack(3); shakeKneeler(0.8); audio?.samples?.play('nails_brick', at(), { gain: 2.2, ref: 0.6, cat: 'scare' }); });
    step(C.burst, () => burstOut());
  }

  // la corriente cierra la C de golpe; por dentro no tiene pomo (está en el suelo): encerrada
  function slamDoor() {
    if (doorC.angle - doorC.min < 0.05) { lockDoor(); return; }
    doorC.target = null;
    doorC.vel = -7;
    const p = doorC.getHandle(_a).clone();
    later(0.25, () => { audio?.samples?.play('door_slam', p, { gain: 0.9, ref: 1, cat: 'scare' }) || audio?.thud?.(p, 0.8); lockDoor(); });
    bus?.emit('house:gust', { position: p, radius: 3, strength: 0.15, delay: 0 });
  }
  function lockDoor() {
    // si el «sitio bueno» de la escopeta quedó fuera (al otro lado de la C), que vuelva al armero
    const gg = gunItem.good;
    if (gg?.parent) {
      const gp = gg.parent.localToWorld(_a.copy(gg.p));
      if (!(gp.x > L.STUDY.x0 && gp.x < L.STUDY.x1 && gp.z > L.STUDY.z0 && gp.z < L.ALCOVE.z1)) gunItem.good = { parent: gunItem.home, p: rack.pos.clone(), q: rack.quat.clone(), pose: null };
    }
    doorC.angle = doorC.min; // (el golpe la deja cerrada del todo)
    doorC.vel = 0;
    doorC.target = null; // (un E durante el portazo no la vuelve a abrir)
    L.closeArea('studyDoor'); // (el hueco ya no se pisa: cerrada con llave, no se cruza)
    doorC.locked = true;
    doorC.pushable = false;
    doorC.label = 'probar la puerta';
    doorC.setGrips(GRIPS.knobDoorNoKnob(doorC.knob.local));
  }

  // llaman al tabique: contestan (dos golpes, desde abajo, a la altura de una niña)
  function knockBack() {
    if (st.state !== 'explore' || (st.knocks || 0) >= 3 || st.clock < (st.knockAt || 0)) return;
    st.knocks = (st.knocks || 0) + 1;
    st.knockAt = st.clock + 3;
    const at = tab.face(V()).setY(0.55);
    later(0.9, () => audio?.knocks?.(at, st.knocks === 3 ? 3 : 2));
  }

  // con la escopeta vacía, un culatazo (VR: un golpe con velocidad cerca de ella; pantalla: el clic)
  function crawlerClose(r = 1.3) {
    const p = st.player;
    if (!p || !crawler.root.visible) return false;
    const h = crawler.keyPoint('head', _b);
    return h.distanceTo(p.head) < r + 0.6 && _c.subVectors(h, p.head).normalize().dot(p.viewDir) > 0.6;
  }
  function club() {
    if (st.state !== 'fight' || !['crawl', 'windup', 'lunge', 'recover'].includes(crawler.state) || !crawlerClose()) return false;
    crawler.hit();
    const at = crawler.keyPoint('head', V());
    audio?.thud?.(at, 0.9);
    audio?.samples?.play('bone_crack', at, { gain: 1, ref: 0.6, cat: 'scare' });
    for (const h of st.interaction?.hands || []) if (h.connected && !h.holdsCandle) h.haptic(1, 120);
    return true;
  }

  // su luz fría mientras viene (la de las velas de la cómoda, prestada: ni una luz más)
  const lend = { light: null, pos: V(), color: new THREE.Color(), distance: 0, decay: 2 };
  function borrow(color, distance) {
    const l = lights.commode;
    if (!l || CFG.quality === 'low') return;
    if (!lend.light) { lend.light = l; lend.pos.copy(l.position); lend.color.copy(l.color); lend.distance = l.distance; lend.decay = l.decay; }
    l.color.setHex(color); l.distance = distance; l.decay = 2;
  }
  function giveBack() {
    const l = lend.light;
    if (!l) return;
    l.position.copy(lend.pos); l.color.copy(lend.color); l.distance = lend.distance; l.decay = lend.decay;
    lend.light = null;
  }
  // la vela de comunión, encendida sola (y su luz, la prestada, ahora cálida)
  function lightCirio() {
    cirioFlame.group.visible = true;
    borrow(0xffa060, 3.6);
    st.glow = 'cirio';
    const p = cirioFlame.group.getWorldPosition(V());
    audio?.samples?.play('match', p, { gain: 0.25, ref: 0.4, cat: 'player', rate: 0.8 });
    audio?.samples?.play('giggle_hide', p, { gain: 0.35, ref: 0.6, cat: 'girl', when: 1.2 });
  }

  // revienta por abajo y sale ella
  function burstOut(early = false) {
    if (st.state !== 'climax' && st.state !== 'explore') return;
    st.state = 'fight';
    hold(90);
    tab.burst({ cx: 0, halfW: 0.3, top: 0.72, dir: V(0, 0, -1), speed: 2.4 });
    topple();
    if (props.mariposaFlame) props.mariposaFlame.group.visible = false; // (la mariposa de la abuela, apagada por el reventón)
    alcove.visible = true;
    crawler.start(tab.face(_a).setY(0), tab.inward);
    borrow(0xb8c8ff, 2.6);
    st.glow = 'her';
    if (early) crawler.frantic = 3;
    st.hurt?.startle?.({ strength: 0.9, delay: 0.08 });
    for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(0.6, 140);
    bus?.emit('house:gust', { position: tab.face(V()), radius: 3, strength: 0.18, delay: 0.05 });
    bus?.emit('study:burst', {});
  }

  // el reclinatorio: tiembla con los golpes y, al reventar, cae de lado
  const kneeler = props.kneeler?.isObject3D ? props.kneeler : null;
  const kneelerHome = kneeler ? { p: kneeler.position.clone(), q: kneeler.quaternion.clone() } : null;
  function shakeKneeler(k) { if (kneeler) st.kshake = { t: 0, k }; }
  // al volcar ya no estorba (ni sostiene nada): fuera su choque y su reposabrazos (y vuelven si la noche se repite)
  function kneelerSolid(on) {
    for (const [list, it] of [[blockers, props.kneelerBlocker], [H.supports, props.kneelerSupport]]) {
      if (!it || !list) continue;
      const i = list.indexOf(it);
      if (on && i < 0) list.push(it); else if (!on && i >= 0) list.splice(i, 1);
    }
    st.interaction?.collider?.refresh?.(); // (las manos tampoco lo encuentran ya donde estaba)
  }
  const _kb = new THREE.Box3();
  function topple() {
    if (kneeler) st.ktop = { t: 0 };
    kneelerSolid(false);
    // lo que estaba posado en su reposabrazos se cae con él
    const ks = props.kneelerSupport;
    if (ks) for (const it of H.interactables || []) {
      if (!it.ph || it.held || it.falling || !it.object?.parent) continue;
      _kb.setFromObject(it.object);
      if (_kb.max.x < ks.x0 || _kb.min.x > ks.x1 || _kb.max.z < ks.z0 || _kb.min.z > ks.z1 || Math.abs(_kb.min.y - ks.y) > 0.04) continue;
      it.vel?.set(0, 0, 0); it.spin?.set(0, 0, 0);
      it.falling = true;
    }
  }

  // ---------------------------------------------------------------- los tiros
  function fire({ index, origin: muzzle, dir, aimFrom, hand }) {
    const T2 = TUNING.shotgun;
    const p = muzzle.clone();
    const origin = aimFrom || muzzle; // (los aciertos, desde la mano o el ojo; el fogonazo, en la boca)
    // el estampido, el fogonazo, el humo; los oídos se cierran y pitan
    audio?.samples?.play('gunshot', p, { gain: T2.blastGain, ref: 2, roll: 0.6, cat: 'gun' }) || audio?.sfx?.doorBlow?.(p, { gain: 1, crack: false });
    audio?.deafen?.({ depth: 1, seconds: T2.deafSeconds, ring: T2.ring });
    fxRef?.fx?.flash?.({ position: p, color: 0xfff0d0, size: 0.9, duration: 0.07 });
    fxRef?.fx?.smoke?.({ position: p.clone().addScaledVector(dir, 0.05), count: 14, ember: true });
    fxRef?.fx?.sparks?.({ position: p.clone().addScaledVector(dir, 0.06), count: 14, speed: 3 });
    flash(p);
    if (index === 0) st.player?.blowOut?.('disparo'); // el estampido te apaga la vela: a oscuras, solo su luz fría
    else bus?.emit('house:gust', { position: p, radius: 1.1, strength: 0.22, delay: 0 });
    bus?.emit('shot', { index, origin: p, dir: dir.clone() });
    // ¿a quién da?
    const her = crawler, out = her.root.visible && ['emerge', 'crawl', 'windup', 'lunge', 'dodge', 'recover'].includes(her.state);
    if (index === 0 && !st.dodgeUsed && out) {
      // el primero lo esquiva: el plomo destroza el sitio donde estaba
      st.dodgeUsed = true;
      const was = her.keyPoint('chest', V());
      const to = _b.subVectors(was, origin);
      const side = (dir.x * to.z - dir.z * to.x) > 0 ? 1 : -1;
      if (her.state === 'emerge') {
        // aún medio dentro del boquete: se encoge y el plomo revienta el ladrillo de al lado
        her.flinch?.();
        const rim = tab.face(V()).setY(Math.min(0.75, Math.max(0.15, was.y)));
        rim.x = AD.x + side * (0.36 + Math.random() * 0.08);
        impactAt(rim);
        tab.crack(3);
      } else {
        her.dodge(side);
        impact(origin, dir, was.distanceTo(origin) + 0.6);
      }
      later(0.1, () => her.sfx('girl_scream', 0.8));
      bus?.emit('crawler:dodge', {});
      return;
    }
    if (out && index > 0 && !['windup', 'lunge'].includes(her.state) && her.keyPoint('head', _b).distanceTo(origin) > TUNING.crawler.closeShot && her.hitTest(origin, dir)) {
      // otro tiro de lejos, apuntándola: también lo lee (hay que esperarla: cuando salta, ya no puede)
      const to = _b.subVectors(her.keyPoint('chest', V()), origin);
      her.dodge((dir.x * to.z - dir.z * to.x) > 0 ? 1 : -1);
      impact(origin, dir, to.length() + 0.6);
      return;
    }
    if (out) {
      const hit = her.hitTest(origin, dir) || ((her.state === 'lunge' || her.state === 'windup') && looseHit(origin, dir));
      if (hit) {
        her.hit(dir);
        fxRef?.fx?.dustFall?.({ position: hit.point || her.keyPoint('chest', V()), radius: 0.15, count: 40, duration: 2 });
        return;
      }
    } else if (st.state === 'climax' && !her.root.visible && rayHitsTabique(origin, dir)) {
      // contra el tabique antes de tiempo: lo revienta, y sale ella (ya no esquiva: le queda uno)
      st.dodgeUsed = true;
      tab.crack(3);
      later(0.15, () => burstOut(true));
      return;
    }
    impact(origin, dir, 12);
  }

  // ¿pasa el tiro cerca de ella mientras salta? (más fácil: viene directa a por ti)
  function looseHit(origin, dir) {
    const c = crawler.keyPoint('head', V());
    const to = _c.subVectors(c, origin);
    const d = to.length();
    if (d > 3) return null;
    return to.normalize().dot(dir) > Math.cos(THREE.MathUtils.degToRad(TUNING.crawler.lungeCone)) ? { point: c } : null;
  }

  // donde da el plomo: polvo, yeso, un chasquido (en la primera pared o el suelo del despacho)
  function impact(origin, dir, maxD) {
    const S = L.STUDY;
    let best = maxD;
    const test = (t) => { if (t > 0.05 && t < best) best = t; };
    if (dir.y < -0.01) test(-origin.y / dir.y);
    if (dir.x < -0.01) test((S.x0 - origin.x) / dir.x);
    if (dir.x > 0.01) test((S.x1 - origin.x) / dir.x);
    if (dir.z < -0.01) test((S.z0 - origin.z) / dir.z);
    if (dir.z > 0.01) test((S.z1 - origin.z) / dir.z);
    impactAt(origin.clone().addScaledVector(dir, best));
  }
  function impactAt(p) {
    fxRef?.fx?.dustFall?.({ position: p, radius: 0.2, count: 50, duration: 2.5 });
    fxRef?.fx?.plasterFlakes?.({ position: p, count: 8 });
    audio?.sfx?.plasterTick?.(p, { gain: 0.6 });
    audio?.thud?.(p, 0.3);
  }

  function rayHitsTabique(origin, dir) {
    const z = tab.face(V()).z;
    if (Math.abs(dir.z) < 1e-3) return false;
    const t = (z - origin.z) / dir.z;
    if (t <= 0 || t > 8) return false;
    const p = _c.copy(origin).addScaledVector(dir, t);
    return Math.abs(p.x - AD.x) < AD.w / 2 && p.y > 0 && p.y < AD.h;
  }

  // el fogonazo: la luz de la bombilla del zaguán (ya muerta), prestada un instante en la boca de
  // los cañones, con su sombra (los trofeos, de golpe, en las paredes). Ni una luz más
  function flash(p) {
    const l = lights.bulb;
    if (!l || CFG.quality === 'low') return;
    st.flash = { t: 0, light: l, pos: l.position.clone(), color: l.color.clone(), at: p.clone() };
  }
  function runFlash(dt) {
    const f = st.flash;
    f.t += dt;
    const l = f.light;
    if (f.t < TUNING.shotgun.flashTime) {
      l.position.copy(f.at);
      l.color.setHex(0xffe6b8);
      l.intensity = TUNING.shotgun.flashLight * (1 - f.t / TUNING.shotgun.flashTime);
      if (l.castShadow && !f.shadowed) { l.shadow.needsUpdate = true; f.shadowed = true; }
    } else {
      l.position.copy(f.pos);
      l.color.copy(f.color);
      st.flash = null;
    }
  }

  // ---------------------------------------------------------------- te alcanza
  function caught() {
    if (st.state !== 'fight') return;
    st.state = 'caught';
    hold(20);
    const p = st.player;
    // su cara contra la tuya: la levanta hasta tus ojos
    st.face = { t: 0 };
    crawler.sfx('girl_scream', 1.2);
    audio?.samples?.play('doll_shriek', p.head.clone().addScaledVector(p.viewDir, 0.4), { gain: 0.9, ref: 0.6, cat: 'doll' });
    st.hurt?.hit?.({ strength: 1 });
    for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(1, 400);
    bus?.emit('study:caught', {});
    // a negro... y te tabican
    later(0.55, () => { st.fadeTo = 1; });
    later(1.6, () => {
      crawler.root.visible = false;
      for (const [t, k] of [[0, 'trowel'], [1.4, 'brick_crack'], [2.1, 'trowel'], [3.3, 'trowel']]) later(t, () => audio?.samples?.play(k, p.head.clone().add(V(0.4, 0, 0.3)), { gain: 0.8, ref: 0.6, cat: 'scare' }));
      later(2.6, () => st.hurt?.heart?.(0.8));
    });
    later(6.5, reset);
    later(1.6, () => { st.glow = null; giveBack(); });
  }

  // la noche vuelve a empezar: tú en la puerta, la escopeta en su sitio, el tabique entero
  function reset() {
    st.epoch++;
    st.seq.length = 0;
    tab.reset();
    alcove.visible = false;
    crawler.root.visible = false;
    crawler.state = 'hidden';
    crawler.reached = false;
    st.dodgeUsed = false;
    const I = st.interaction;
    if (gunItem.held && I) { if (gunItem.held.side === 'desktop') { I.desktopHeld = null; gunItem.held = null; } else I.release(gunItem.held); }
    gunItem.falling = false;
    gunItem.home.attach(gun.group);
    gun.group.position.copy(rack.pos);
    gun.group.quaternion.copy(rack.quat);
    gunItem.loaded = 0; gunItem.fired = 0;
    gunItem.loading = null; gunItem.look = 0; gun.barrels.rotation.x = 0; // (cerrada, aunque estuviera abriéndose)
    for (const s of gun.shells) s.visible = false;
    if (wardrobe) wardrobe.useShells(-2); // (los cartuchos vuelven a la canana)
    if (kneeler && kneelerHome) { kneeler.position.copy(kneelerHome.p); kneeler.quaternion.copy(kneelerHome.q); }
    kneelerSolid(true);
    if (props.mariposaFlame) props.mariposaFlame.group.visible = true;
    st.ktop = st.kshake = null;
    st.glow = null;
    giveBack();
    teleport(V(L.STUDY.x1 - 0.55, 0, L.DOOR_C.z), Math.PI / 2);
    knockSpot.enabled = true;
    st.state = 'explore';
    st.fadeTo = 0;
    markShadowsNear?.(tab.face(V()), 4);
    bus?.emit('study:reset', {});
  }

  // encerrada: fuera los lotes de la casa y lo suelto que no está aquí (el ratón con su pelo, la
  // mecedora, el quinqué...). La hoja de la C y su marco de este lado se quedan (están en el borde).
  // Lo suelto se aparta por capas (no por visible: su propia lógica lo enciende cada fotograma)
  let hiddenDyn = null;
  function seal(on) {
    st.sealed = on;
    if (H.staticRoot) H.staticRoot.visible = !on;
    if (on && !hiddenDyn && H.dynRoot) {
      hiddenDyn = [];
      const b = new THREE.Box3();
      for (const c of H.dynRoot.children) {
        b.setFromObject(c);
        if (b.isEmpty()) continue;
        const here = b.max.x > L.STUDY.x0 - 0.1 && b.min.x < L.STUDY.x1 + 0.3 && b.max.z > L.STUDY.z0 - 0.1 && b.min.z < L.ALCOVE.z1 + 0.1;
        if (here) continue;
        c.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine) { o.layers.disable(0); hiddenDyn.push(o); } });
      }
    } else if (!on && hiddenDyn) { for (const o of hiddenDyn) o.layers.enable(0); hiddenDyn = null; }
  }

  function teleport(target, yaw) {
    const p = st.player;
    if (!p) return;
    const d = _a.copy(target).sub(p.head).setY(0);
    p.rig.position.add(d);
    p.head.add(d);
    if (!p.inVR) { p.yaw = yaw; p.pitch = 0; }
    p.hc?.jump?.();
  }

  // ---------------------------------------------------------------- muerta: el barrote, la alcoba
  function killed() {
    st.state = 'dead';
    hold(30);
    later(1.2, () => {
      // el barrote se le cae de la mano
      const w = bar.getWorldPosition(V());
      const q = bar.getWorldQuaternion(new THREE.Quaternion());
      root.attach(bar);
      bar.position.copy(w); bar.quaternion.copy(q);
      barItem.home = root;
      barItem.falling = true;
      barItem.vel.set(0, 0.3, 0);
      barItem.enabled = true;
      audio?.samples?.play('metal_ceramic', w, { gain: 0.5, ref: 0.7, cat: 'scare', when: 0.35 }) || audio?.sfx?.latchClick?.(w, { gain: 0.5, when: 0.35 });
    });
    st.glow = null;
    giveBack();
    later(T.collapseAt + 1.6, lightCirio);
    later(T.collapseAt, () => {
      alcove.visible = true;
      tab.widen();
      L.setDoorOpen('alcove', true);
      L.openArea('alcove');
      st.state = 'escape';
      st.hurt?.say?.('breath_fear', 0.8, 0.4);
    });
    bus?.emit('crawler:dead', {});
  }

  // en pantalla: el clic con el barrote va al ventanuco si lo tienes delante
  function windowAim() {
    const p = st.player;
    if (!p || st.winOpen) return null;
    const c = win.face(V());
    const d = c.distanceTo(p.head);
    if (d > 1.6 || _b.subVectors(c, p.head).normalize().dot(p.viewDir) < 0.8) return null;
    return c;
  }

  // golpes con el barrote en el ventanuco: a la tercera se abre (los ladrillos caen a la calle)
  function strike(at) {
    st.strikes++;
    const n = st.strikes;
    audio?.samples?.play('brick_crack', at, { gain: 0.9, ref: 0.7, cat: 'scare' });
    audio?.thud?.(at, 0.5);
    barItem.held?.haptic?.(0.8, 70);
    win.back.visible = false; // (por los agujeros, ya la noche de fuera)
    if (n < T.strikes) {
      win.crack(n);
      win.burst({ cx: (Math.random() - 0.5) * 0.15, halfW: 0.06 + 0.05 * n, top: 0.36 + 0.1 * n, bottom: 0.18, dir: V(0, 0, 1), speed: 1.2, sound: false });
    } else {
      win.burst({ halfW: 0.5, top: 1, bottom: -1, dir: V(0, 0, 1), speed: 1.6 });
      st.winOpen = true;
      audio?.windGust?.(1);
      later(1.2, () => audio?.bells?.(2));
      bus?.emit('study:window', {});
    }
  }

  // ---------------------------------------------------------------- el final
  function end() {
    if (st.ended) return;
    st.ended = true;
    st.state = 'end';
    hold(9999);
    // una manita fría te coge la mano de la vela: tres apretones suaves... y un soplo la apaga
    const I = st.interaction, p = st.player;
    const ch = I?.hands.find((h) => h.connected && h.holdsCandle);
    for (const t of [0, 0.45, 0.9]) later(t, () => ch?.haptic?.(0.35, 120));
    later(1.6, () => { if (p?.candleOn) { audio?.blowOut?.(p.wick.clone().add(V(0.05, 0.02, 0)), 0.3, 'girl'); later(0.12, () => p.blowOut?.('soplo')); } });
    later(2.2, () => { st.fadeTo = 1; });
    audio?.windGust?.(0.6);
    later(1.5, () => audio?.bells?.(3));
    later(4, () => endCard());
    bus?.emit('study:end', {});
  }
  function endCard() {
    const cam = st.camera;
    if (!cam) return;
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 256;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(232,220,196,0.92)';
    x.textAlign = 'center';
    x.font = 'italic 46px Georgia, serif';
    x.fillText(tr('Valdeperal, noche de Ánimas de 1974', "Valdeperal, All Souls' Night, 1974"), 512, 110);
    x.font = '34px Georgia, serif';
    x.fillText('Amparo Alonso (1945 – 1952)', 512, 175);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 }));
    m.position.set(0, 0, -0.9);
    m.renderOrder = 1001;
    cam.add(m);
    st.card = m;
  }

  // ---------------------------------------------------------------- cada fotograma
  const _push = V();
  function keepInside(pos, r) {
    // dentro del despacho (o de la alcoba), y fuera de los muebles (por la C, solo si está abierta)
    const S = L.STUDY;
    const out = _push.set(0, 0, 0);
    const inAlcove = pos.z > S.z1 - 0.05;
    if (!inAlcove) {
      if (pos.x < S.x0 + r) out.x = S.x0 + r - pos.x;
      if (pos.x > S.x1 - r && (doorC.locked || !(pos.z > L.DOOR_C.z - 0.35 && pos.z < L.DOOR_C.z + 0.35))) out.x = S.x1 - r - pos.x;
      if (pos.z < S.z0 + r) out.z = S.z0 + r - pos.z;
    }
    for (const b of blockers) {
      if ((b.y1 ?? 1) < 0.3) continue;
      if (pos.x > b.x0 - r && pos.x < b.x1 + r && pos.z > b.z0 - r && pos.z < b.z1 + r) {
        const dx0 = pos.x - (b.x0 - r), dx1 = b.x1 + r - pos.x, dz0 = pos.z - (b.z0 - r), dz1 = b.z1 + r - pos.z;
        const m = Math.min(dx0, dx1, dz0, dz1);
        if (m === dx0) out.x -= dx0; else if (m === dx1) out.x += dx1; else if (m === dz0) out.z -= dz0; else out.z += dz1;
      }
    }
    return out.lengthSq() > 0 ? out : null;
  }

  function update(dt, t, playing = true) {
    if (!playing) return;
    st.clock += dt;
    const ep = st.epoch;
    for (let i = st.seq.length - 1; i >= 0; i--) {
      const s = st.seq[i];
      if (s.id !== st.epoch) { st.seq.splice(i, 1); continue; }
      if (st.clock >= s.at) { st.seq.splice(i, 1); s.fn(); if (st.epoch !== ep) break; }
    }
    const p = st.player;
    // el cuarto solo existe para las gafas con la puerta abierta o contigo dentro
    const open = doorC.angle - doorC.min > 0.02;
    L.setDoorOpen('study', open);
    root.visible = open || inside() || st.state === 'caught';
    // con la C cerrada con llave y tú dentro no se ve nada del resto de la casa: sus lotes, fuera (en
    // las gafas es mucho: camas, cuadros, espejo... caían en el encuadre a través de las paredes)
    const sealed = doorC.locked && st.state !== 'closed' && (inside() || st.state === 'caught');
    if (sealed !== st.sealed) seal(sealed);
    // la lamparilla de ánimas del pasillo no tiene sombras: su luz roja pasaría la pared y teñiría la
    // estantería y la alcoba. Contigo dentro se apaga su luz (la llama no): ese trozo de pasillo no se ve
    st.lampK = THREE.MathUtils.damp(st.lampK ?? 1, inside() || st.state === 'caught' ? 0 : 1, 5, dt);
    if (lights.lamp) lights.lamp.intensity *= st.lampK;
    // lo de antes: algo tras el tabique (un par de veces, cuando estás dentro y tranquila)
    if (st.state === 'explore' && inside() && p) {
      st.exploreT = (st.exploreT || 0) + dt;
      if ((st.teased === 0 && st.exploreT > T.tease1) || (st.teased === 1 && p.head.distanceTo(tab.face(_a)) < 1.3)) tease();
    }
    if (st.pending && st.state === 'explore' && deep()) { st.pending = false; loadedGun(); }
    updateLock(dt);
    tab.update(dt);
    win.update(dt);
    // la luz prestada: fría delante de su cara mientras viene; cálida en su vela al final
    if (st.glow && lend.light) {
      const l = lend.light;
      if (st.glow === 'her' && crawler.root.visible) {
        const h = crawler.keyPoint('head', _b);
        l.position.copy(h).add(_c.set(0, 0.22, 0)).addScaledVector(_c.subVectors(st.player?.head || h, h).setY(0).normalize(), 0.18);
        l.intensity = T.glow * (0.7 + 0.3 * Math.random());
      } else if (st.glow === 'cirio') {
        l.position.copy(cirioFlame.group.position).add(_c.set(0.02, 0.06, 0));
        l.intensity = T.cirioLight * (0.85 + 0.15 * Math.sin(st.clock * 13) * Math.sin(st.clock * 7.3));
      }
    }
    if (cirioFlame.group.visible) cirioFlame.update(st.clock, 1);
    // VR: la mano contra el tabique (llamar) y el culatazo con la escopeta vacía
    if (st.interaction && p && st.interaction.renderer.xr.isPresenting) {
      const f = tab.face(_b);
      if (st.state === 'explore' && inside()) for (const h of st.interaction.hands) {
        if (!h.connected || h.holdsCandle || h.held) continue;
        if (Math.abs(h.position.z - f.z) < 0.05 && Math.abs(h.position.x - f.x) < AD.w / 2 && h.position.y < AD.h && (h.rawVel?.length() || 0) > 0.35) knockBack();
      }
      if (gunItem.held && gunItem.loaded > 0 && gunItem.shotsLeft === 0 && st.state === 'fight') {
        const m = gunItem.muzzleWorld(_c);
        if (st.prevMuzzle) {
          const v = m.distanceTo(st.prevMuzzle) / Math.max(dt, 1 / 90);
          if (v > T.clubSpeed && crawler.root.visible && crawler.keyPoint('head', _a).distanceTo(m) < 0.55) club();
        }
        st.prevMuzzle = (st.prevMuzzle || V()).copy(m);
      } else st.prevMuzzle = null;
    }
    if (st.flash) runFlash(dt);
    // ella
    if (crawler.root.visible && p) {
      const target = _c.copy(p.head).setY(0);
      if (st.state === 'caught' && st.face) {
        // la cara, a un palmo de tus ojos
        st.face.t += dt;
        const k = Math.min(1, st.face.t / 0.18);
        const front = _a.copy(p.head).addScaledVector(_b.copy(p.viewDir).setY(0).normalize(), 0.42);
        crawler.root.position.lerp(_b.set(front.x, Math.max(0, p.head.y - 1.0), front.z), k);
        crawler.yaw = Math.atan2(p.head.x - front.x, p.head.z - front.z);
        crawler.root.rotation.y = crawler.yaw;
        crawler.mixer?.update(dt);
      } else crawler.update(dt, target);
      // el corazón en los mandos, cuanto más cerca
      if (st.state === 'fight') {
        st.beat = (st.beat ?? 0) - dt;
        const d = Math.hypot(crawler.root.position.x - p.head.x, crawler.root.position.z - p.head.z);
        if (d < 3.2 && st.beat <= 0) {
          const k = THREE.MathUtils.clamp(1 - (d - 1) / 2.2, 0, 1);
          st.beat = THREE.MathUtils.lerp(0.9, 0.38, k);
          for (const h of st.interaction?.hands || []) if (h.connected) h.haptic(0.06 + 0.14 * k, 22);
        }
      }
    }
    // el reclinatorio
    if (kneeler) {
      if (st.kshake) {
        const s = st.kshake; s.t += dt;
        kneeler.position.x = kneelerHome.p.x + Math.sin(s.t * 70) * 0.004 * s.k * Math.max(0, 1 - s.t / 0.5);
        if (s.t > 0.5) st.kshake = null;
      }
      if (st.ktop) {
        const s = st.ktop; s.t = Math.min(1, s.t + dt / 0.35);
        const k = s.t * s.t;
        // gira sobre su arista -X de abajo (su origen está en la +X): cae hacia el oeste, lejos de su
        // camino y de la estantería, y resbala un poco hacia el cuarto (sin pisar el tarro de flores)
        const W = P.KNEELER?.w ?? 0.58;
        const pivot = _c.set(-W, 0, 0).applyQuaternion(kneelerHome.q).add(kneelerHome.p).add(_b.set(-0.05 * k, 0, -0.2 * k));
        kneeler.quaternion.copy(kneelerHome.q).multiply(_q.setFromAxisAngle(V(0, 0, 1), 1.45 * k));
        kneeler.position.copy(pivot).add(_b.set(W, 0, 0).applyQuaternion(kneeler.quaternion));
        if (s.t >= 1) { st.ktop = null; audio?.thud?.(kneeler.position, 0.4); markShadowsNear?.(kneeler.position, 2); }
      }
    }
    // el barrote contra el ventanuco (VR: un golpe con velocidad; pantalla: el clic)
    if (st.state === 'escape' && !st.winOpen && barItem.enabled && (barItem.held || barItem.strike)) {
      const c = win.face(_b);
      const head = barItem.headPos;
      st.strikeCool = (st.strikeCool ?? 0) - dt;
      const AW = L.ALCOVE_WINDOW;
      const mouth = head.x < L.ALCOVE.x0 + 0.06 && Math.abs(head.z - AW.z) < AW.w / 2 + 0.04 && head.y > AW.y0 - 0.04 && head.y < AW.y1 + 0.04;
      if ((mouth || head.distanceTo(c) < T.strikeReach) && st.strikeCool <= 0 && (barItem.headVel.length() > T.strikeSpeed || barItem.strike)) {
        st.strikeCool = 0.45;
        strike(c.clone());
      }
    }
    // la luna por las juntas: tu llama se inclina hacia el ventanuco (cuando estás en la alcoba)
    if (st.state === 'escape' && p && p.head.z > L.STUDY.z1 - 0.3) {
      st.draft = (st.draft ?? 0) - dt;
      if (st.draft <= 0) { st.draft = 2.2; bus?.emit('house:gust', { position: win.face(V()), radius: 3, strength: 0.14, delay: 0 }); }
    }
    // salir: la cabeza en el agujero
    if (st.winOpen && !st.ended && p) {
      const c = win.face(_b);
      if (Math.hypot(p.head.x - c.x, p.head.z - c.z) < T.exitReach && p.head.y < c.y + 0.75) end();
    }
    // fundidos (el de la protagonista: player.fade)
    if (p) {
      const k = 1 - Math.exp(-dt * (st.fadeTo > st.fade ? 3.2 : 1.4));
      st.fade += (st.fadeTo - st.fade) * k;
      if (st.fade > 0.002) p.fade = Math.max(p.fade || 0, st.fade);
    }
    if (st.card) st.card.material.opacity = Math.min(0.95, st.card.material.opacity + dt * 0.4);
  }

  // todo lo del despacho, subido ya a la tarjeta al cargar (al abrirse la C no hay nada que subir)
  {
    const up = (t) => { if (t?.isTexture) H.renderer?.initTexture?.(t); };
    const keys = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'];
    root.traverse((o) => { for (const m of [].concat(o.material || [])) { for (const k of keys) up(m[k]); const ov = m.userData?.overlay; up(ov?.isTexture ? ov : ov?.value); } });
  }

  return {
    get state() { return { state: st.state, open: !doorC.locked, visible: root.visible, shots: gunItem.fired, loaded: gunItem.loaded, crawler: crawler.state, strikes: st.strikes, winOpen: st.winOpen, ended: st.ended, chained: lock.chained, lockDamage: lock.damage }; },
    root, alcove, props, papers, tab, win, crawler, gunItem, barItem, update, unlock, lock, chainedGun,
    // para compilar sus shaders con los del resto al cargar (lo oculto no se compila: daría un tirón al abrir)
    prewarm(on) {
      const list = [root, alcove, crawler.root, cirioFlame.group];
      if (on) { st.warm = list.map((o) => o.visible); list.forEach((o) => { o.visible = true; }); } else if (st.warm) { list.forEach((o, i) => { o.visible = st.warm[i]; }); st.warm = null; }
    },
    connect({ interaction, player, hurt, camera }) { st.interaction = interaction; st.player = player; st.hurt = hurt; st.camera = camera; gunItem.camera = camera; },
    // para pruebas y para ajustar
    debugUnchain() { lock.breakOpen(V(0, 0, 1)); }, // (revienta el candado ya: la escopeta se coge)
    debugClimax() { if (st.state === 'closed') unlock({ swing: false }); lock.breakOpen(V(0, 0, 1)); st.state = 'explore'; loadedGun(); },
    debugBurst() { if (st.state === 'closed' || st.state === 'explore') st.state = 'climax'; lock.breakOpen(V(0, 0, 1)); burstOut(); },
    debugKill() { if (crawler.root.visible) crawler.hit(V(0, 0, -1)); },
    debugEscape() { if (st.state !== 'escape') { crawler.root.visible = false; killed(); } },
    debugStrike() { strike(win.face(V())); },
    debugEnd() { end(); },
    debugReset() { reset(); },
  };
}

// La escopeta encadenada, para la mano (y la E) mientras aguanta el candado: se agarra por donde la
// escopeta (sus grips) pero como un asa, la mano se queda en ella; lo que tira la mano (de donde la
// cogió a donde está el mando de verdad) se lo pasa a onPull. Ella no se mueve sola: eso, buildStudy
const _gp = V();
class ChainedGun extends Interactable {
  constructor({ gunItem, node, grips, onTry, onPull, onLetGo, onDesktop }) {
    super({ id: 'shotgun-chained', label: gunItem.label, radius: gunItem.radius, handle: gunItem.handle, grips, gripNode: node });
    this.attachMode = 'hand';
    this.cb = { onTry, onPull, onLetGo, onDesktop };
    this.from = V();
  }

  onGrab(h) { this.from.copy(drivePos(h)); h.haptic(0.3, 30); this.cb.onTry(h); }
  onHold(h, dt) { this.cb.onPull(_gp.subVectors(drivePos(h), this.from), h, dt); }
  onRelease(h) { this.cb.onLetGo(h); }
  onUse(sys) { this.cb.onDesktop(sys); }
}

// El barrote: un hierro de reja de 60 cm, oxidado, con un extremo doblado (lo arrancó de su ventanuco)
function ironBar(R) {
  const g = new THREE.Group();
  g.name = 'ironBar';
  const rust = R.mats.rustIron || (R.mats.rustIron = new THREE.MeshStandardMaterial({ name: 'rustIron', color: 0x3b2c22, roughness: 0.72, metalness: 0.65 }));
  const curve = new THREE.CatmullRomCurve3([V(0, 0, -0.3), V(0, 0, 0.18), V(0.01, 0, 0.26), V(0.04, 0.0, 0.31)]);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.0085, 6), rust));
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

// Lo que se ve por el ventanuco abierto (está por debajo de los ojos: se ve la calle y la casa de
// enfrente; asomándose o agachándose, el alero, los tejados y la torre). La luna, a la espalda (al
// este), da de cara en la fachada encalada. Sin luz: dos planos que brillan (toneMapped no), fuera
function nightBehind(AW, renderer = null) {
  let seed = 977;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const g = new THREE.Group();
  g.name = 'night-view';
  const D = 4, PW = 9, PH = 5.6; // la fachada de enfrente: a 4 m del muro, 9 × 5,6 m (con el cielo)
  const W = 1024, Hh = Math.round(W * PH / PW), M = W / PW; // px por metro
  const c = document.createElement('canvas');
  c.width = W; c.height = Hh;
  const x = c.getContext('2d');
  const Y = (m) => Hh - m * M, X = (m) => W / 2 + m * M; // m sobre la calle; m a la derecha del ventanuco
  // cielo (lo que asoma por encima de los tejados)
  const sky = x.createLinearGradient(0, 0, 0, Y(4.0));
  sky.addColorStop(0, '#060a17'); sky.addColorStop(1, '#1d2a4c');
  x.fillStyle = sky;
  x.fillRect(0, 0, W, Y(3.0));
  for (let i = 0; i < 90; i++) {
    x.globalAlpha = 0.35 + rnd() * 0.6;
    x.fillStyle = rnd() < 0.2 ? '#ffe9c8' : '#e2e9ff';
    x.beginPath(); x.arc(rnd() * W, rnd() * Y(4.4), 0.9 + rnd() * 0.9, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 1;
  // la torre de la iglesia, detrás (por la derecha), con su espadaña, las campanas y el nido de cigüeña
  const tx = X(2.3), tw = 0.95 * M, tb = Y(4.0), tt = Y(7.2);
  x.fillStyle = '#323d5c';
  x.fillRect(tx - tw / 2, tt, tw, tb - tt);
  for (let i = 0; i < 2; i++) {
    const bx = tx - tw * 0.22 + i * tw * 0.44, by = tt + 0.25 * M, bw = 0.17 * M, bh = 0.5 * M;
    x.fillStyle = '#05070d';
    x.beginPath(); x.moveTo(bx - bw, by + bh); x.lineTo(bx - bw, by + bw); x.arc(bx, by + bw, bw, Math.PI, 0); x.lineTo(bx + bw, by + bh); x.fill();
    x.fillStyle = '#20283e';
    x.beginPath(); x.moveTo(bx - bw * 0.7, by + bh * 0.95); x.quadraticCurveTo(bx - bw * 0.6, by + bh * 0.35, bx, by + bh * 0.3); x.quadraticCurveTo(bx + bw * 0.6, by + bh * 0.35, bx + bw * 0.7, by + bh * 0.95); x.fill();
  }
  x.fillStyle = '#141a2a'; // el nido: un amasijo de palos sobre el remate
  x.beginPath(); x.ellipse(tx, tt - 0.08 * M, tw * 0.5, 0.13 * M, 0, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#1f2638'; x.lineWidth = 1;
  for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI; x.beginPath(); x.moveTo(tx + Math.cos(a) * tw * 0.55, tt - 0.08 * M + Math.sin(a) * 0.1 * M); x.lineTo(tx - Math.cos(a) * tw * 0.4, tt - 0.12 * M - rnd() * 0.08 * M); x.stroke(); }
  // los tejados de enfrente (un faldón visto de abajo) y una chimenea
  x.fillStyle = '#20273a';
  x.beginPath(); x.moveTo(0, Y(3.05)); x.lineTo(W, Y(3.05)); x.lineTo(W, Y(3.9)); x.lineTo(X(1.2), Y(4.15)); x.lineTo(0, Y(3.95)); x.fill();
  for (let r = 0; r < 7; r++) { x.strokeStyle = 'rgba(70,82,112,0.5)'; x.beginPath(); x.moveTo(0, Y(3.1 + r * 0.12)); x.lineTo(W, Y(3.1 + r * 0.11)); x.stroke(); }
  for (let px = 0; px < W; px += 0.16 * M) { x.strokeStyle = 'rgba(12,15,24,0.55)'; x.beginPath(); x.moveTo(px, Y(3.05)); x.lineTo(px + 6, Y(3.9)); x.stroke(); }
  x.fillStyle = '#3a4560'; x.fillRect(X(-1.9), Y(4.6), 0.42 * M, 0.75 * M); // la chimenea, encalada
  x.fillStyle = '#151b2a'; x.fillRect(X(-1.95), Y(4.68), 0.52 * M, 0.1 * M);
  // la fachada encalada, con la luna de cara: cal gastada, desconchones de adobe, chorretones
  x.fillStyle = '#4f586f';
  x.fillRect(0, Y(3.0), W, 3.0 * M);
  for (let i = 0; i < 140; i++) { // manchas de cal desigual
    x.globalAlpha = 0.08 + rnd() * 0.1;
    x.fillStyle = rnd() < 0.5 ? '#5f6883' : '#3e465e';
    x.beginPath(); x.ellipse(rnd() * W, Y(0.6 + rnd() * 2.3), 10 + rnd() * 50, 6 + rnd() * 30, rnd() * 3, 0, Math.PI * 2); x.fill();
  }
  for (let i = 0; i < 18; i++) { // chorretones bajo el alero
    const sx = rnd() * W, len = (0.4 + rnd() * 1.2) * M;
    const gr = x.createLinearGradient(0, Y(3.0), 0, Y(3.0) + len);
    gr.addColorStop(0, 'rgba(30,34,48,0.35)'); gr.addColorStop(1, 'rgba(30,34,48,0)');
    x.globalAlpha = 1; x.fillStyle = gr;
    x.fillRect(sx, Y(3.0), 3 + rnd() * 8, len);
  }
  for (let i = 0; i < 9; i++) { // desconchones: se ve el adobe
    const cx = rnd() * W, cy = Y(0.7 + rnd() * 2.0), r = (0.08 + rnd() * 0.2) * M;
    x.globalAlpha = 1; x.fillStyle = '#3b3a43';
    x.beginPath();
    for (let k = 0; k < 9; k++) { const a = (k / 9) * Math.PI * 2, rr = r * (0.6 + rnd() * 0.5); x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.7); }
    x.fill();
  }
  x.globalAlpha = 1;
  x.fillStyle = '#0d1019'; x.fillRect(0, Y(3.0), W, 0.12 * M); // la sombra del alero
  for (let px = 0; px < W; px += 0.155 * M) { x.fillStyle = '#141925'; x.beginPath(); x.arc(px, Y(3.04), 0.07 * M, Math.PI, 0); x.fill(); } // las bocas de las tejas
  // el zócalo de piedra
  x.fillStyle = '#3a4152'; x.fillRect(0, Y(0.62), W, 0.62 * M);
  x.strokeStyle = 'rgba(14,16,24,0.7)'; x.lineWidth = 2;
  for (let r = 0; r < 3; r++) { const yy = Y(0.62 - r * 0.2); x.beginPath(); x.moveTo(0, yy); x.lineTo(W, yy); x.stroke(); for (let px = (r % 2) * 20; px < W; px += 0.3 * M + rnd() * 12) { x.beginPath(); x.moveTo(px, yy); x.lineTo(px, yy + 0.2 * M); x.stroke(); } }
  // la puerta de enfrente: tablas, clavos, la aldaba y el dintel de piedra
  const dx0 = X(-1.05), dw = 0.95 * M, dh = 2.0 * M;
  x.fillStyle = '#4a5064'; x.fillRect(dx0 - 0.1 * M, Y(2.18), dw + 0.2 * M, 0.18 * M); // dintel
  x.fillStyle = '#17161b'; x.fillRect(dx0, Y(2.0), dw, dh);
  x.strokeStyle = 'rgba(0,0,0,0.6)'; x.lineWidth = 1.5;
  for (let k = 1; k < 5; k++) { x.beginPath(); x.moveTo(dx0 + (k * dw) / 5, Y(2.0)); x.lineTo(dx0 + (k * dw) / 5, Y(0)); x.stroke(); }
  x.fillStyle = '#4b4f5e';
  for (const yy of [0.35, 1.0, 1.65]) for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(dx0 + ((k + 0.5) * dw) / 5, Y(yy), 2.2, 0, Math.PI * 2); x.fill(); }
  x.strokeStyle = '#5a5f70'; x.lineWidth = 2.5; x.beginPath(); x.arc(dx0 + dw * 0.7, Y(1.18), 0.06 * M, 0, Math.PI * 2); x.stroke(); // la aldaba
  // la ventana con reja: detrás del visillo, la mariposa de Ánimas encendida
  const wx0 = X(0.55), ww = 0.55 * M, wy = Y(1.85), wh = 0.6 * M;
  x.fillStyle = '#4a5064'; x.fillRect(wx0 - 6, wy - 6, ww + 12, wh + 12);
  x.fillStyle = '#0a0b10'; x.fillRect(wx0, wy, ww, wh);
  const glow = x.createRadialGradient(wx0 + ww * 0.45, wy + wh * 0.62, 0, wx0 + ww * 0.45, wy + wh * 0.62, ww * 0.55);
  glow.addColorStop(0, 'rgba(255,196,120,0.95)'); glow.addColorStop(0.18, 'rgba(240,150,70,0.6)'); glow.addColorStop(1, 'rgba(120,60,20,0)');
  x.fillStyle = glow; x.fillRect(wx0, wy, ww, wh);
  x.strokeStyle = 'rgba(200,190,170,0.18)'; x.lineWidth = 1; // el visillo
  for (let k = 0; k < 14; k++) { x.beginPath(); x.moveTo(wx0 + (k * ww) / 14, wy); x.quadraticCurveTo(wx0 + ((k + 0.5) * ww) / 14, wy + wh / 2, wx0 + (k * ww) / 14, wy + wh); x.stroke(); }
  x.strokeStyle = '#090a0e'; x.lineWidth = 3; // la reja
  for (let k = 1; k < 5; k++) { x.beginPath(); x.moveTo(wx0 + (k * ww) / 5, wy - 8); x.lineTo(wx0 + (k * ww) / 5, wy + wh + 8); x.stroke(); }
  for (const f of [0.33, 0.66]) { x.beginPath(); x.moveTo(wx0 - 8, wy + wh * f); x.lineTo(wx0 + ww + 8, wy + wh * f); x.stroke(); }
  // la luz de la mariposa en la cal de alrededor (y en la calle, abajo)
  const halo = x.createRadialGradient(wx0 + ww / 2, wy + wh / 2, ww * 0.4, wx0 + ww / 2, wy + wh / 2, ww * 1.4);
  halo.addColorStop(0, 'rgba(200,120,60,0.12)'); halo.addColorStop(1, 'rgba(200,120,60,0)');
  x.fillStyle = halo; x.fillRect(wx0 - ww, wy - ww, ww * 3, wh + ww * 2);
  // otra casa, más allá (por la izquierda, en sombra)
  x.fillStyle = '#272e40'; x.fillRect(0, Y(3.0), X(-3.2), 3.0 * M);
  x.fillStyle = '#0c0f17'; x.fillRect(X(-3.25), Y(3.0), 0.06 * M, 3.0 * M);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ name: 'nightView', map: t, toneMapped: false, fog: false }));
  face.position.set(L.ALCOVE.x0 - L.EXT_T - D, PH / 2 - 0.02, AW.z);
  face.rotation.y = Math.PI / 2; // de cara a la casa (+X)
  g.add(face);
  // la casa de enfrente de verdad: una foto (Pobladura de Aliste, Zamora; Tamorlan, CC BY 3.0), pasada a
  // noche de luna, sin lo de después del 74 y con la mariposa encendida tras el ventanuco. Lo pintado de
  // arriba queda mientras carga (o si no está)
  new THREE.TextureLoader().load('assets/images/noche_casa_enfrente.jpg', (t) => {
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    const FW = 8.2, FH = FW * t.image.height / t.image.width, BASE = 0.143; // 8,2 m de ancho (el portón, 2,2 m de alto); el pie de la casa, a ese tanto del borde de abajo
    face.geometry.dispose();
    face.geometry = new THREE.PlaneGeometry(FW, FH);
    face.position.y = FH / 2 - BASE * FH;
    face.material.map = t;
    face.material.needsUpdate = true;
    renderer?.initTexture?.(t);
  });
  // la calle: tierra pisada y cantos (4 × 4 m que se repiten a lo largo), con la sombra de esta casa
  // junto al muro (u = 0: el muro; u = 1: la casa de enfrente)
  const sc = document.createElement('canvas');
  sc.width = 256; sc.height = 256;
  const y = sc.getContext('2d');
  y.fillStyle = '#272c39'; y.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 420; i++) {
    const r = 1.5 + rnd() * 4;
    y.fillStyle = rnd() < 0.5 ? '#333949' : '#1c202b';
    y.beginPath(); y.ellipse(rnd() * 256, rnd() * 256, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, Math.PI * 2); y.fill();
  }
  const sh = y.createLinearGradient(0, 0, 256, 0);
  sh.addColorStop(0, 'rgba(4,5,9,0.85)'); sh.addColorStop(0.28, 'rgba(4,5,9,0.55)'); sh.addColorStop(0.36, 'rgba(4,5,9,0)');
  y.fillStyle = sh; y.fillRect(0, 0, 256, 256);
  const st2 = new THREE.CanvasTexture(sc);
  st2.colorSpace = THREE.SRGBColorSpace;
  st2.anisotropy = 4;
  st2.wrapT = THREE.RepeatWrapping;
  st2.repeat.set(1, PW / D);
  const street = new THREE.Mesh(new THREE.PlaneGeometry(D, PW), new THREE.MeshBasicMaterial({ name: 'nightStreet', map: st2, toneMapped: false, fog: false }));
  street.rotation.set(-Math.PI / 2, Math.PI, 0, 'YXZ'); // x local → -X (del muro hacia fuera), boca arriba
  street.position.set(L.ALCOVE.x0 - L.EXT_T - D / 2, -0.03, AW.z);
  g.add(street);
  g.traverse((o) => { if (o.isMesh) { o.userData.dynamic = true; o.castShadow = o.receiveShadow = false; } });
  g.userData.dynamic = true;
  return g;
}

// El cirio de la primera comunión: vela larga de cera blanca con su arandela de papel rizado y un lazo
// de raso, tirada en el suelo... de pie, como la dejó (se enciende sola)
function communionCandle(R) {
  const g = new THREE.Group();
  g.name = 'cirio';
  const wax = R.mats.cirioWax || (R.mats.cirioWax = new THREE.MeshStandardMaterial({ name: 'cirioWax', color: 0xeee6d0, roughness: 0.55 }));
  const satin = R.mats.satin || (R.mats.satin = new THREE.MeshStandardMaterial({ name: 'satin', color: 0xe8e2d6, roughness: 0.35, side: THREE.DoubleSide }));
  const H = 0.42;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, H, 12), wax);
  body.position.y = H / 2;
  g.add(body);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.012, 16), wax); // un pegote de cera en el suelo
  base.position.y = 0.006;
  g.add(base);
  const ruff = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.012, 14, 1, true), satin); // la arandela
  ruff.position.y = H * 0.62;
  g.add(ruff);
  for (const s of [-1, 1]) { // el lazo: dos cintas que cuelgan
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.012, 0.09), satin);
    r.position.set(s * 0.012, H * 0.62 - 0.05, 0.012);
    r.rotation.set(0.15, 0, s * 0.25);
    g.add(r);
  }
  const wick = new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.01, 5), R.simple.wick);
  wick.position.y = H + 0.005;
  g.add(wick);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return { group: g, top: H + 0.008 };
}
