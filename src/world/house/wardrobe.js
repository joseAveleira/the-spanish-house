// El armario de la abuela (dormitorio): la canana del abuelo y la mano del agujero.
//
// Hasta que la Virgen se da la vuelta, las puertas de arriba no se abren: algo las sujeta desde
// dentro. Si tiras de una (o E en pantalla), cede una rendija de casi un palmo (negro dentro, un
// quejido); por la rendija sale una manita gris de niña, se engancha al canto... y la cierra de un
// tirón: un portazo, el armario entero se sacude, cae polvo de la cornisa, la otra puerta traquetea
// y a ti te la arranca de la mano (y alguna vez, luego, un golpecito en la madera). Nada más.
// Cuando la Virgen se da la vuelta (virgin.js) mira justo al armario de enfrente: al poco, su
// puerta de arriba se abre sola con un quejido y dentro suena un golpe sordo, como si algo hubiera
// caído. En la balda, a la altura de la cara: la canana del abuelo, enrollada, con los dos últimos
// cartuchos (la abuela se la escondió). Detrás, el fondo está reventado desde la pared: un agujero
// negro con las tablas astilladas hacia fuera, y serrín y yeso en la balda.
//   · Al meter la mano para cogerla, por el agujero sale un brazo gris de niña (la manga rota del
//     vestido de comunión se pierde en el agujero) y te agarra la muñeca: un chasquido húmedo, la
//     protagonista grita y tu mano se va hacia el agujero a tirones (el mando se queda donde está).
//   · Si tiras hacia atrás se nota: el brazo se estira y tiembla, tu mano se queda atrás temblando
//     y el mando vibra cada vez más. Tirando fuerte (o al rato) te suelta: el brazo se mete de golpe
//     en el agujero (un chasquido mojado, un golpe en la madera, polvo) y el mando da un último tirón.
//   · La canana te la quedas: al cogerla te la cuelgas de la palmatoria (va de la mano a ella
//     enrollándose, cruje el cuero y suena la hebilla): enrollada, colgada del aro por la correa
//     del hombro, se balancea bajo la vela, con los cartuchos que te quedan en sus trabillas. (Puesta
//     en bandolera no se veía bien sin cuerpo: en VR, al mirar abajo, quedaba pegada a la cara.)
//     Con ella, la escopeta del despacho se carga sola al cogerla (study.js), y cada cartucho se va
//     de su trabilla al entrar en el cañón.
// En pantalla, E en la canana: tu mano va a por ella y el brazo te la agarra igual (apartarte del
// armario es tirar); al soltarte, te la cuelgas.
// Avisa por el bus: 'wardrobe:open', 'wardrobe:grab', 'wardrobe:release', 'canana:taken'.
// Ajustes: TUNING.wardrobe.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CFG } from '../../config.js';
import { TUNING } from '../../tuning.js';
import * as P from '../props.js';
import { findByName } from '../models.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _q = new THREE.Quaternion();
const UP = V(0, 1, 0);
const ease = (u) => 1 - (1 - u) * (1 - u);
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const DOWN = V(0, -1, 0);
const FLAT_TO_ROLL = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -Math.PI / 2); // (la canana enrollada de la balda, de canto como el rollo)
const SIDE = 0.085; // m: grueso de los costados del armario (medido en el modelo)
const OPEN_ON = 0.3, OPEN_OFF = 0.2; // rad: una puerta de arriba ya deja meter la mano / ya no
const DEEP = 0.24; // m dentro del agujero (tras el negro): de ahí sale la mano y ahí se mete

export function buildWardrobe(H, { wardrobe, wardrobeBox = null, wardrobeDoors, armGltf = null, armMeta = null }) {
  const { R, audio, bus, state: houseState, dynRoot, grabbable, markShadowsNear, supports } = H;
  const T = TUNING.wardrobe;
  // la caja del armario, medida antes de fusionar los lotes (después solo quedan sus puertas de
  // arriba), y la de esas puertas: el cuerpo de arriba, donde abren
  wardrobe.updateWorldMatrix(true, true);
  const box = wardrobeBox ? wardrobeBox.clone() : new THREE.Box3().setFromObject(wardrobe);
  const doorBox = new THREE.Box3();
  for (const n of ['door1', 'door2']) { const d = findByName(wardrobe, new RegExp(n)); if (d) doorBox.union(new THREE.Box3().setFromObject(d)); }
  const shelfY = doorBox.isEmpty() ? 1.19 : doorBox.min.y + 0.018; // (la balda: el suelo del cuerpo de arriba, justo sobre el canto de las puertas)
  const backZ = box.min.z + T.backInset; // la cara de dentro del fondo
  // el agujero y la canana, en la mitad de la puerta que se abre sola (la otra sigue cerrada)
  const selfDoor = wardrobeDoors[1] || wardrobeDoors[0] || null;
  const sb = selfDoor ? new THREE.Box3().setFromObject(selfDoor.pivot) : null;
  const cx = sb ? (sb.min.x + sb.max.x) / 2 : (box.min.x + box.max.x) / 2;
  const holeAt = V(cx + T.holeOffset[0], shelfY + T.holeOffset[1], backZ + 0.004);
  const N = V(0, 0, 1); // el fondo mira al cuarto
  const ix0 = box.min.x + SIDE, ix1 = box.max.x - SIDE; // por dentro, entre los costados
  const fz = doorBox.isEmpty() ? box.max.z - 0.12 : doorBox.min.z; // la cara de dentro de las puertas
  // lo que sueltas dentro del cuerpo de arriba (o en su canto, delante) se queda en la balda
  supports.push({ x0: ix0, x1: ix1, z0: backZ, z1: box.max.z, y: shelfY });

  // ---------------------------------------------------------------- el agujero del fondo
  const hole = buildHole(R, T, shelfY - holeAt.y);
  hole.visible = false;
  hole.position.copy(holeAt);
  dynRoot.add(hole);

  // ---------------------------------------------------------------- la canana
  const can = P.canana(R);
  can.group.position.set(cx - 0.05, shelfY + 0.001, backZ + 0.16); // (pegada al fondo sin meterse en él)
  can.group.rotation.y = 0.4;
  can.group.visible = false;
  dynRoot.add(can.group);
  const cananaItem = grabbable('canana', can.group, { label: 'coger la canana', radius: 0.14, sound: 'wood', upright: 'flat', grips: [{ kind: 'pinch', c: V(0.05, 0.01, 0), size: V(0.2, 0.025, 0.16), auto: false, at: null }] });
  cananaItem.enabled = false;
  cananaItem.flatOff = 0.001;
  cananaItem.desktopRange = 1.0; // (en pantalla, pegado al armario: el agarre se queda junto al agujero)
  // ya tuya, enrollada y colgada del aro de la palmatoria (props/canana.js): siempre a mano
  const hung = P.cananaHung(R);
  hung.group.visible = false;
  const sw = { p: V(), v: V(), a: V(), th: new THREE.Vector2(), w: new THREE.Vector2(), init: false }; // (el péndulo)
  const _hq = new THREE.Quaternion(), _eu = new THREE.Euler();

  // ---------------------------------------------------------------- las manos
  // Con las dos puertas de arriba cerradas, el armario es macizo para las manos (su caja, como
  // siempre). Con una abierta, el cuerpo de arriba es hueco: el de abajo hasta la balda, los
  // costados, el fondo, el marco a los lados de las puertas y la puerta que siga cerrada. (Andando
  // no cambia nada: el bloqueo es el mismo.)
  const blocker = wardrobe.userData.blocker || null;
  const top = box.max.y;
  const shell = [
    { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: box.max.z, y1: shelfY }, // el cuerpo de abajo
    { x0: box.min.x, x1: ix0, z0: box.min.z, z1: box.max.z, y1: top }, // los costados
    { x0: ix1, x1: box.max.x, z0: box.min.z, z1: box.max.z, y1: top },
    { x0: box.min.x, x1: box.max.x, z0: box.min.z, z1: backZ, y1: top }, // el fondo
  ];
  if (!doorBox.isEmpty()) {
    shell.push({ x0: box.min.x, x1: doorBox.min.x, z0: fz, z1: box.max.z, y1: top }); // el marco
    shell.push({ x0: doorBox.max.x, x1: box.max.x, z0: fz, z1: box.max.z, y1: top });
  }
  const leafBoxes = wardrobeDoors.map((d) => { const b = new THREE.Box3().setFromObject(d.pivot); return { x0: b.min.x, x1: b.max.x, z0: fz, z1: box.max.z, y1: top }; });
  const leafOpen = wardrobeDoors.map(() => false);
  let handKey = -1;
  // (cada fotograma, barato: solo al abrirse o cerrarse una puerta se rehacen las cajas de las manos)
  function syncHands() {
    if (!blocker || !st.interaction?.collider) return;
    let key = 0;
    for (let i = 0; i < wardrobeDoors.length; i++) {
      const a = Math.abs(wardrobeDoors[i].angle);
      leafOpen[i] = leafOpen[i] ? a > OPEN_OFF : a > OPEN_ON;
      if (leafOpen[i]) key |= 1 << i;
    }
    if (key === handKey) return;
    handKey = key;
    blocker.handBoxes = key ? shell.concat(leafBoxes.filter((b, i) => !leafOpen[i])) : null;
    st.interaction.collider.refresh();
  }

  // ---------------------------------------------------------------- el brazo
  const arm = buildArm(armGltf, armMeta, T);
  arm.root.visible = arm.seg.visible = false;
  dynRoot.add(arm.root, arm.seg);

  const st = {
    state: 'idle', // idle → open (la canana a la vista) → grab (te tiene) → done
    clock: 0, seq: [], player: null, interaction: null, hurt: null, fx: null, gun: null,
    grab: null, worn: CFG.act3, shells: CFG.act3 ? 2 : 0,
    wearing: null, // (te la estás colgando: de la mano a la palmatoria)
    held: !CFG.act3, // las puertas de arriba, sujetas desde dentro (hasta la llave)
    tries: 0, // veces que has tirado de ellas
    jolt: null, // (la sacudida del armario tras un portazo)
  };
  const later = (sec, fn) => st.seq.push({ at: st.clock + sec, fn });
  const hold = (sec) => { houseState.quiet = Math.max(houseState.quiet || 0, sec); };

  // ---------------------------------------------------------------- las puertas, sujetas desde dentro
  // Antes de la llave: al tirar (VR) la puerta te sigue la mano contra un muelle duro, hasta abrir
  // una rendija de casi un palmo en el canto (cada vez algo menos): dentro, negro. Pasados 2 cm, por
  // la rendija sale una manita gris de niña, se engancha al canto... y de un tirón la cierra desde
  // dentro: un portazo, el armario entero se sacude, cae polvo de la cornisa, la otra puerta
  // traquetea en su marco y a ti te la arranca de la mano. Con E (pantalla), lo mismo solo. Mientras
  // una cede, la otra ni se mueve. Empujar con la mano libre no hace nada.
  // el negro de dentro (solo mientras una cede): una caja vista por dentro, sin luz
  const topIn = doorBox.isEmpty() ? top - 0.1 : doorBox.max.y;
  const dark = new THREE.Mesh(
    new THREE.BoxGeometry(ix1 - ix0 - 0.006, topIn - shelfY - 0.004, fz - backZ - 0.008),
    new THREE.MeshBasicMaterial({ name: 'wardrobeDark', color: 0x000000, side: THREE.BackSide }),
  );
  dark.name = 'wardrobe-dark';
  dark.position.set((ix0 + ix1) / 2, (shelfY + topIn) / 2, (backZ + fz) / 2 - 0.002);
  dark.visible = false;
  dynRoot.add(dark);
  // la manita (una para las dos puertas)
  const dh = buildDoorHand(arm.skin);
  dh.mesh.visible = false;
  dynRoot.add(dh.mesh);
  const hk = { k: null, t: 0, yank: false }; // de qué puerta tira y desde cuándo
  // el armario entero, para la sacudida: su lote (la caja: su material solo lo usa él) y lo que
  // lleve encima en lote propio (las maletas), y el grupo de las puertas de arriba
  const joltParts = [];
  {
    const room = box.clone().expandByScalar(0.03);
    room.max.y += 0.6;
    const bb = new THREE.Box3();
    for (const m of H.staticRoot?.children || []) {
      if (!m.isMesh || !m.name.startsWith('batch:')) continue;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      if (!room.containsBox(bb.copy(m.geometry.boundingBox))) continue; // (lo que también está en otro sitio, no)
      joltParts.push({ o: m, base: m.position.clone(), k: bb.min.y > box.max.y - 0.05 ? 1.7 : 1, auto: m.matrixAutoUpdate });
    }
    joltParts.push({ o: wardrobe, base: wardrobe.position.clone(), k: 1, auto: true });
  }
  function joltTo(off) {
    for (const p of joltParts) {
      p.o.position.copy(p.base).addScaledVector(off, p.k);
      if (!p.auto) p.o.updateMatrix();
    }
  }
  const doorHolds = wardrobeDoors.map((d) => holdDoor(d));
  function holdDoor(d) {
    const base = { onGrab: d.onGrab.bind(d), onHold: d.onHold.bind(d), onRelease: d.onRelease.bind(d), onUse: d.onUse.bind(d), update: d.update.bind(d) };
    d.pivot.updateWorldMatrix(true, true);
    const leaf = Math.max(0.2, d.pivot.getWorldPosition(_a).distanceTo(d.edge.getWorldPosition(_b))); // m de la bisagra al canto
    const lb = new THREE.Box3();
    d.pivot.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); lb.union(o.geometry.boundingBox); } });
    const thick = lb.isEmpty() ? 0.03 : (lb.max.z - lb.min.z) * d.pivot.getWorldScale(_a).z; // grueso de la puerta (m)
    const k = {
      door: d, sgn: d.max > 0 ? 1 : -1, leaf, thick, phase: 'idle', t: 0, from: 0, phi0: 0, cool: 0, creaked: false, pushable: d.pushable,
      crack: 0, ang: 0, fT: -1, hapT: 0, hand: null, torn: null, rat: 0,
    };
    if (st.held) d.pushable = false;
    // cerrada, la mano se para en la caja del armario (la cornisa y el cuerpo de abajo sobresalen
    // unos 8 cm de las puertas): desde ahí ya se coge
    const baseReach = d.reach.bind(d);
    d.reach = (p) => baseReach(p) - (Math.abs(d.angle) < OPEN_ON ? T.doorReach : 0);
    d.onGrab = (h, plan) => {
      if (!st.held) return base.onGrab(h, plan);
      if (k.phase !== 'idle' || busy(k)) { h.haptic(0.3, 30); return; } // (no cede nada)
      begin(k, 'give');
      k.phi0 = d.handAngle(h);
      k.hand = h;
      h.haptic(0.2, 20);
    };
    d.onHold = (h, dt) => {
      if (!st.held) return base.onHold(h, dt);
      if (k.phase !== 'give') return;
      k.t += dt;
      const want = Math.max(0, k.sgn * wrapA(d.handAngle(h) - k.phi0)); // lo que pides abrir (rad)
      const to = k.crack * (1 - Math.exp(-want / (k.crack * 0.7))); // (un muelle duro: cuanto más abre, más cuesta)
      k.ang += (to - k.ang) * Math.min(1, dt * T.heldFollow);
      setDoor(k, k.sgn * k.ang);
      // en la mano, lo que tiran desde dentro
      k.hapT -= dt;
      if (k.hapT <= 0) { h.haptic(0.12 + 0.55 * clamp01((want - k.ang) / k.crack), 50); k.hapT = 0.07; }
      crackTick(k, dt);
      if (k.fT >= 0 && (k.fT > T.yankAfter || (k.fT > 0.2 && want > k.crack * 2.4))) slamDoor(k, h);
    };
    d.onRelease = (h) => {
      if (!st.held) return base.onRelease(h);
      if (k.phase !== 'give') return;
      k.hand = null;
      if (k.fT >= 0) slamDoor(k, null); // (la manita ya la tenía)
      else if (Math.abs(d.angle) > 0.004) { k.phase = 'close'; k.t = 0; k.from = d.angle; } // (vuelve sola)
      else { setDoor(k, 0); k.phase = 'idle'; }
    };
    d.onUse = (sys) => {
      if (!st.held) return base.onUse(sys);
      if (k.phase !== 'idle' || k.cool > 0 || busy(k)) return;
      begin(k, 'desk');
    };
    d.update = (dt, t) => {
      if (!st.held) return base.update(dt, t);
      d.creakCool -= dt;
      k.cool -= dt;
      d.vel = 0;
      d.target = null;
      if (k.phase === 'desk') { // cede a tirones hasta la rendija... y de un tirón se cierra
        k.t += dt;
        const u = clamp01(k.t / T.deskOpen);
        k.ang = k.crack * ease(u) * (1 - 0.07 * Math.sin(k.t * 47) * (1 - u));
        setDoor(k, k.sgn * k.ang);
        crackTick(k, dt);
        if (k.fT > T.yankAfter) slamDoor(k, null);
      } else if (k.phase === 'slam') { // cada vez más deprisa
        k.t += dt;
        const u = clamp01(k.t / T.slamTime);
        setDoor(k, k.from * (1 - u * u));
        if (u >= 1) { k.phase = 'idle'; k.cool = 0.45; doorThump(k); }
      } else if (k.phase === 'close') { // soltada antes de tiempo: vuelve sola, sin más
        k.t += dt;
        const u = clamp01(k.t / 0.16);
        setDoor(k, k.from * (1 - u * u));
        if (u >= 1) { k.phase = 'idle'; k.cool = 0.3; audio?.thud?.(d.getHandle(_e), 0.08); }
      } else if (k.rat > 0) { // la otra puerta, que ha cerrado de golpe: traquetea en su marco
        k.rat = Math.max(0, k.rat - dt);
        const e = T.rattleTime - k.rat;
        setDoor(k, k.rat > 0 ? k.sgn * T.rattleAmp * Math.exp(-e / 0.09) * Math.abs(Math.sin(e * 70)) : 0);
      }
    };
    return k;
  }
  const busy = (k) => doorHolds.some((o) => o !== k && o.phase !== 'idle');
  // empieza a ceder: esta vez, una rendija de tanto (cada intento, algo menos)
  function begin(k, phase) {
    k.phase = phase; k.t = 0; k.fT = -1; k.creaked = false; k.ang = 0; k.hapT = 0; k.rat = 0;
    k.crack = Math.max(T.heldGapMin, T.heldGap - T.heldGapLoss * st.tries) / k.leaf;
  }
  // abierta una rendija: el quejido; pasados 2 cm, la manita
  function crackTick(k, dt) {
    const open = Math.abs(k.door.angle) * k.leaf; // m en el canto
    if (!k.creaked && open > 0.012) { k.creaked = true; audio?.creak?.(k.door.getHandle(_e), T.heldCreakGain); k.hand?.haptic?.(0.35, 40); }
    if (k.fT < 0) { if (open > T.fingersAt) { k.fT = 0; if (!hk.k) { hk.k = k; hk.t = 0; hk.yank = false; } } }
    else k.fT += dt;
  }
  function setDoor(k, a) {
    const d = k.door;
    d.angle = a;
    if (d.pivot.rotation.y !== a) { d.pivot.rotation.y = a; d.onMove?.(d); }
  }
  // se cierra de un tirón desde dentro (y si la tenías cogida, te la arranca de la mano)
  function slamDoor(k, h) {
    k.phase = 'slam'; k.t = 0; k.from = k.door.angle;
    if (hk.k === k) hk.yank = true;
    const hh = h || k.hand;
    k.hand = null;
    if (hh && hh.held === k.door) { st.interaction?.release(hh); hh.pressAge = Infinity; hh.haptic(1, 120); k.torn = hh; }
  }
  // el portazo: golpe y traqueteo, la sacudida del armario, polvo de la cornisa
  function doorThump(k) {
    const d = k.door, p = d.getHandle(V());
    if (!audio?.sfx?.drawerThump?.(p, { gain: T.heldThumpGain })) audio?.thud?.(p, 0.45);
    audio?.samples?.play('thud', p, { gain: T.heldThudGain, ref: 1.2, cat: 'thud', rate: 1.15 });
    const o = doorHolds.find((x) => x !== k);
    if (o) {
      o.rat = T.rattleTime;
      const q = o.door.getHandle(V());
      if (!audio?.samples?.play('handle_rattle', q, { gain: T.rattleGain, ref: 0.8, cat: 'door', when: 0.025 })) audio?.sfx?.doorHandleRattle?.(q, { gain: T.rattleGain, when: 0.025 });
    }
    if (st.tries === 0) audio?.samples?.play('wood_splinter', p, { gain: T.splinterGain * 0.22, ref: 0.7, cat: 'scare', rate: 1.3 }); // (la primera vez, la madera cruje)
    _a.set(0, 0, 1).applyQuaternion(d.pivot.getWorldQuaternion(_q)).setY(0).normalize().negate(); // (hacia el fondo)
    st.jolt = { t: 0, dir: _a.clone() };
    const e = d.edge.getWorldPosition(V());
    st.fx?.dustFall?.({ position: V(e.x + k.sgn * 0.12, box.max.y - 0.03, box.max.z + 0.03), radius: 0.2, count: 28, duration: 1.3 });
    k.torn?.haptic?.(0.65, 70);
    k.torn = null;
    if (st.tries < 2) st.hurt?.startle?.({ strength: st.tries ? 0.4 : 0.7, gasp: st.tries === 0 });
    st.tries++;
    // alguna vez, un golpecito dentro, flojo y sordo
    if (st.tries === 2 || st.tries % 4 === 0) later(0.75, () => { if (st.held) audio?.samples?.play('knock', holeAt, { gain: T.knockGain, ref: 0.8, lowpass: 800, cat: 'knock' }); });
  }
  // cada fotograma: la manita en el canto, el negro de dentro y la sacudida
  function runHeld(dt) {
    let on = false;
    for (const k of doorHolds) if (k.phase !== 'idle') on = true;
    dark.visible = on;
    const k = hk.k;
    if (k) {
      hk.t += dt;
      const open = Math.abs(k.door.angle) * k.leaf;
      if (k.phase === 'idle' || k.phase === 'close' || (k.phase === 'slam' && open < T.handHide)) { hk.k = null; dh.mesh.visible = false; }
      else {
        const d = k.door;
        d.pivot.updateWorldMatrix(true, false);
        const E = d.edge.getWorldPosition(_b).addScaledVector(UP, T.heldHandY);
        const n = _c.set(0, 0, 1).applyQuaternion(d.pivot.getWorldQuaternion(_q)).setY(0).normalize(); // hacia el cuarto
        const t = d.pivot.getWorldPosition(_d).sub(E).setY(0).normalize(); // hacia la bisagra
        const s = ease(clamp01(hk.t / T.handIn)), c = ease(clamp01((hk.t - T.handIn * 0.6) / T.handCurl));
        const tw = hk.yank ? 0.06 : 0.025 * Math.sin(hk.t * 41) * c; // (aprieta; al tirar, más)
        dh.pose(E, t, n, k.thick, s, Math.min(1.08, c + tw), hk.t);
        dh.mesh.visible = true;
      }
    }
    if (st.jolt) {
      const j = st.jolt;
      j.t += dt;
      const e = Math.exp(-j.t / T.joltDecay), w = j.t * T.joltHz * Math.PI * 2;
      _e.copy(j.dir).multiplyScalar(T.jolt * e * Math.cos(w)).addScaledVector(UP, T.jolt * 0.3 * e * Math.abs(Math.sin(w)));
      if (j.t > 0.5) { _e.set(0, 0, 0); st.jolt = null; markShadowsNear?.(holeAt, 2.5); }
      joltTo(_e);
    }
  }
  // la llave: ya no las sujeta nadie (si tenías una cogida, se te suelta)
  function unhold() {
    if (!st.held) return;
    st.held = false;
    for (const k of doorHolds) {
      const d = k.door, h = d.held;
      if (h && h !== st.interaction?.desktopHand) { st.interaction?.release(h); h.pressAge = Infinity; }
      if (k.phase !== 'idle' || k.rat > 0) setDoor(k, 0); // (si estaba cediendo, cerrada)
      k.phase = 'idle';
      k.rat = 0;
      k.hand = null;
      d.pushable = k.pushable;
      d.vel = 0;
    }
    hk.k = null;
    dh.mesh.visible = false;
    dark.visible = false;
    if (st.jolt) { st.jolt = null; joltTo(_e.set(0, 0, 0)); }
  }

  // tras la Virgen: la puerta se abre sola, un golpe dentro, el fondo reventado y la canana
  bus?.on('virgin:key', () => { if (st.state === 'idle') later(T.openDelay, open); });
  function open() {
    if (st.state !== 'idle') return;
    unhold();
    st.state = 'open';
    hold(3);
    const d = selfDoor;
    if (d) { d.target = d.max > 0 ? d.max * 0.92 : d.min * 0.92; d.vel = 0; }
    const at = holeAt.clone();
    audio?.doorCreak?.(at, 0.5);
    later(0.5, () => {
      hole.visible = true;
      can.group.visible = true;
      cananaItem.enabled = true;
      audio?.thud?.(at, 0.35);
      audio?.samples?.play('wood_splinter', at, { gain: T.splinterGain * 0.6, ref: 0.7, cat: 'scare' });
      st.fx?.dustFall?.({ position: at.clone().addScaledVector(N, 0.03), radius: 0.09, count: 30, duration: 1.4 });
      markShadowsNear?.(at, 1.5);
    });
    bus?.emit('wardrobe:open', { position: at });
  }
  if (CFG.act3) { // ?despacho: eso ya pasó (el armario abierto, el agujero y la canana puesta)
    st.state = 'done';
    hole.visible = true;
    if (selfDoor) { const a = selfDoor.max > 0 ? selfDoor.max * 0.92 : selfDoor.min * 0.92; selfDoor.angle = a; selfDoor.pivot.rotation.y = a; }
  }

  // ¿meten la mano a por ella? (VR: una mano libre muy cerca; pantalla: E en la canana)
  function reachingHand() {
    const I = st.interaction;
    if (!I?.renderer.xr.isPresenting) return null;
    can.group.getWorldPosition(_a);
    for (const h of I.hands) {
      if (!h.connected || h.holdsCandle) continue;
      if (h.held && h.held !== cananaItem) continue;
      if (h.position.distanceTo(_a) < T.reach) return h;
    }
    return null;
  }
  const baseGrab = cananaItem.onGrabCb;
  cananaItem.onGrabCb = (it) => {
    baseGrab?.(it);
    if (st.state === 'open') startGrab(it.held);
    else if (st.state === 'done') later(0.25, () => wear(it.held));
  };
  // en pantalla, E en la canana no la coge todavía: tu mano va a por ella y te la agarran
  const baseUse = cananaItem.onUse.bind(cananaItem);
  cananaItem.onUse = (sys) => {
    if (st.state === 'open' && !sys.desktopHeld) { startGrab(sys.desktopHand); return; }
    if (st.state === 'grab') return;
    baseUse(sys);
  };

  // ---------------------------------------------------------------- te agarra
  const po = { C: V(), Z: V(0, 0, 1), X: V(1, 0, 0), M: holeAt, N, clip: '', ts: 1, s: 1, strain: 0, tremble: 0, time: 0, close: 0 };
  const pull = { target: V(), k: 0, shake: 0 }; // (hands.js: adónde se va tu mano; uno para todo el agarre)
  function startGrab(hand) {
    if (st.state !== 'open') return;
    st.state = 'grab';
    hold(T.holdMax + 3);
    const I = st.interaction;
    const desk = !hand || hand.side === 'desktop';
    const g = st.grab = {
      t: 0, hand, desk, delay: desk ? T.deskDelay : 0, out: false, closed: false, released: false, relT: 0, snapT: T.snap,
      strain: 0, p0: V(), u0: V(), b0: V(), dAway: V(), d0: 0, hasX: false, lastX: V(), W: V(), Wrel: V(), Zrel: V(), Xrel: V(),
      tugs: [], tugI: 0, hapT: 0, creaked: false, knocked: false, aim: V(), prevAim: null, bitten: false,
    };
    // tirones: cada ~tugEvery s (con algo de azar), desde que se cierra la mano
    for (let t = T.shoot + 0.3; t < T.holdMax + 0.5; t += T.tugEvery * (0.8 + 0.4 * Math.random())) g.tugs.push(t);
    if (desk && I?.dRig) { // en pantalla: tu mano va a por la canana (como con Q)
      can.group.getWorldPosition(g.aim).y += 0.03;
      g.prevAim = I.aimProvider;
      I.aimProvider = () => g.aim;
      I.dBitten = true;
      g.bitten = true;
    }
    bus?.emit('wardrobe:grab', { side: hand?.side });
  }

  // sale del agujero: el crujido de la madera, el chasquido, tu grito
  function shootFx(g) {
    const at = holeAt.clone();
    audio?.samples?.play('wood_splinter', at, { gain: T.splinterGain, ref: 0.7, cat: 'scare' });
    if (!audio?.samples?.play('squelch', at, { gain: T.squelchGain, ref: 0.6, cat: 'scare', when: 0.08 })) audio?.sfx?.latchClick?.(at, { gain: 0.6, when: 0.08 });
    later(0.14, () => {
      if (!audio?.samples?.play('scream_woman', null, { gain: T.screamGain, cat: 'hurt' })) st.hurt?.say?.('hurt', 1.2);
      st.hurt?.hit?.({ strength: T.hurt });
    });
    for (const o of st.interaction?.hands || []) if (o !== g.hand && o.connected) o.haptic(0.35, 120);
  }

  // dónde está tu muñeca (la que se ve: la mano de VR o, en pantalla, la de la tecla Q) y hacia
  // dónde va tu antebrazo (out: hacia el codo)
  function wristOf(g, outW, outA) {
    const I = st.interaction;
    const rig = g.desk ? (g.bitten ? I?.dRig : null) : g.hand?.rig;
    const b = rig?.bones?.wrist;
    if (b && rig.root.visible) {
      b.getWorldPosition(outW);
      outA.set(0, 0, 1).applyQuaternion(b.getWorldQuaternion(_q)); // (+Z del hueso: hacia el codo)
      return outW.addScaledVector(outA, T.wristBack);
    }
    // sin mano que se vea: delante de ti, hacia la canana
    const p = st.player;
    if (!g.desk && g.hand?.position) outW.copy(g.hand.position);
    else if (p) outW.copy(p.head).addScaledVector(p.viewDir, 0.45).add(_c.set(0, -0.1, 0));
    else can.group.getWorldPosition(outW);
    outA.copy(p ? p.viewDir : N).negate();
    return outW;
  }

  function runGrab(dt) {
    const g = st.grab, I = st.interaction;
    g.t += dt;
    const tg = g.t - g.delay; // desde que sale el brazo
    if (tg < 0) return; // (en pantalla, tu mano aún va hacia la canana)
    if (!g.out) {
      g.out = true;
      arm.root.visible = arm.seg.visible = true;
      if (!g.desk && g.hand?.position) {
        g.p0.copy(g.hand.position);
        g.u0.subVectors(holeAt, g.p0).normalize();
        // «tirar» es llevarte la mano hacia ti y fuera del agujero
        g.b0.copy(st.player ? _a.subVectors(st.player.head, g.p0).normalize() : N).sub(g.u0).normalize();
      }
      g.d0 = st.player ? st.player.head.distanceTo(holeAt) : 0;
      shootFx(g);
    }
    // ¿tiras? (VR: lo que se ha ido tu mano de verdad hacia atrás; pantalla: lo que te alejas)
    let away = 0;
    if (!g.desk && g.hand?.position) {
      away = Math.max(0, _a.subVectors(g.hand.position, g.p0).dot(g.b0));
      g.dAway.copy(g.b0).multiplyScalar(away);
    } else if (st.player) away = Math.max(0, st.player.head.distanceTo(holeAt) - g.d0) * (T.breakPull / T.deskBreak);
    if (!g.released) g.strain += (clamp01(away / T.breakPull) - g.strain) * Math.min(1, dt * 12);
    const closed = tg >= T.shoot;

    // la mano de la niña: del agujero a tu muñeca, y al soltarte, de vuelta al agujero de golpe
    if (!g.released) {
      wristOf(g, g.W, _d);
      po.Z.subVectors(g.W, holeAt).normalize();
      // X: a lo largo de tu antebrazo (su mano lo rodea); si apuntas al agujero, de lado
      _a.copy(_d).addScaledVector(po.Z, -_d.dot(po.Z));
      const pl = _a.length();
      _b.crossVectors(UP, po.Z);
      if (_b.lengthSq() < 1e-6) _b.set(1, 0, 0);
      _b.normalize();
      if (pl > 1e-4) _a.divideScalar(pl); else _a.copy(_b);
      if (_b.dot(_a) < 0) _b.negate();
      const wx = Math.min(1, pl / 0.35);
      _a.multiplyScalar(wx).addScaledVector(_b, 1 - wx).normalize();
      if (!g.hasX) { // la primera vez: su palma por encima de tu muñeca (o hacia ti)
        g.hasX = true;
        _c.crossVectors(po.Z, _a);
        _e.copy(UP);
        if (st.player) _e.addScaledVector(_b.subVectors(st.player.head, g.W).normalize(), 0.3);
        if (_c.dot(_e) < 0) _a.negate();
      } else if (_a.dot(g.lastX) < 0) _a.negate();
      g.lastX.copy(_a);
      // tiembla (aprieta) un poco sobre su eje, más cuanto más tiras
      const tw = g.strain * 0.07 * Math.sin(g.t * 83);
      _c.crossVectors(po.Z, _a);
      po.X.copy(_a).multiplyScalar(Math.cos(tw)).addScaledVector(_c, Math.sin(tw));
      const u = clamp01(tg / T.shoot);
      if (u < 1) po.C.lerpVectors(_c.copy(holeAt).addScaledVector(po.Z, -DEEP), g.W, ease(u));
      else po.C.copy(g.W);
    } else {
      const tr = g.t - g.relT;
      const u = clamp01((tr - 0.03) / g.snapT);
      po.Z.copy(g.Zrel);
      po.X.copy(g.Xrel);
      po.C.lerpVectors(g.Wrel, _c.copy(holeAt).addScaledVector(g.Zrel, -DEEP), u * u); // (cada vez más deprisa: un latigazo)
      if (!g.knocked && _a.subVectors(po.C, holeAt).dot(N) < 0.015) { g.knocked = true; snapKnock(g); }
    }
    if (g.released) { po.clip = 'release'; po.ts = 1.7; }
    else if (!closed) { po.clip = 'emerge'; po.ts = 0.35 / T.shoot; }
    else if (tg < T.shoot + 0.12) { po.clip = 'grab'; po.ts = 0.2 / 0.12; }
    else { po.clip = 'squeeze'; po.ts = 1 + 1.6 * g.strain; }
    po.s = 1 + T.stretch * g.strain;
    po.strain = g.strain;
    po.tremble = g.released ? 0 : 0.0015 + T.tremble * g.strain;
    po.time = g.t;
    po.close = g.released ? 0 : clamp01((tg - 0.1) / 0.15);
    arm.pose(po, dt);

    // tu mano: hacia el agujero, a tirones; si tiras, se queda atrás y tiembla (el mando no se mueve)
    if (closed && !g.closed) { g.closed = true; if (!g.desk) g.hand?.haptic?.(1, 160); }
    let tugK = 0;
    while (g.tugI < g.tugs.length && tg >= g.tugs[g.tugI]) { // un tirón
      g.tugI++;
      if (!g.released) {
        if (!g.desk) { g.hand?.haptic?.(0.85 + 0.15 * g.strain, 90); g.hapT = 0.09; } else if (I) I.dJerk = 1;
        if (Math.random() < 0.3 + 0.5 * g.strain) audio?.samples?.play('bone_crack', holeAt, { gain: 0.45 + 0.3 * g.strain, ref: 0.5, cat: 'scare' });
      }
    }
    for (const t0 of g.tugs) { const x = tg - t0; if (x >= 0 && x < 0.25) tugK = Math.max(tugK, x < 0.05 ? x / 0.05 : 1 - (x - 0.05) / 0.2); }
    const pb = closed ? T.pull * ease(clamp01((tg - T.shoot) / 0.14)) + T.tug * tugK : 0;
    if (!g.desk && g.hand?.position) {
      if (closed && !g.released) {
        const P0 = g.hand.position;
        _a.subVectors(holeAt, P0).normalize();
        _b.copy(_a).multiplyScalar(pb).addScaledVector(g.dAway, -T.lag); // (de lo que tiras, te sigue solo una parte)
        // (sin meterse en la madera: tu muñeca se queda a un palmo corto del agujero)
        const front = _c.subVectors(P0, holeAt).dot(N), bn = _b.dot(N);
        if (bn < 0 && front + bn < T.minFront) _b.multiplyScalar(Math.max(0, front - T.minFront) / -bn);
        pull.target.copy(P0).add(_b);
        pull.k = 1;
        pull.shake = T.shake * (0.5 + 2 * g.strain);
        g.hand.pull = pull;
        // y vibra: un temblor que crece con lo que tiras (los tirones, aparte)
        g.hapT -= dt;
        if (g.hapT <= 0) { g.hand.haptic?.(0.12 + 0.75 * g.strain, 60); g.hapT = 0.065; }
        if (!g.creaked && g.strain > 0.35) { g.creaked = true; audio?.creak?.(holeAt, 0.4); } // la madera del agujero se queja
      } else if (g.released) {
        pull.k = Math.max(0, 1 - (g.t - g.relT) / 0.07); // te suelta: tu mano vuelve de golpe
        pull.shake = 0;
      }
    } else if (g.bitten && !g.released) {
      can.group.getWorldPosition(g.aim).y += 0.03;
      g.aim.add(_a.subVectors(holeAt, g.aim).normalize().multiplyScalar(pb));
      if (!g.creaked && g.strain > 0.35) { g.creaked = true; audio?.creak?.(holeAt, 0.4); }
    }

    if (!g.released) {
      // ¿te suelta? tirando fuerte hacia fuera, o al rato
      let yank = false;
      if (!g.desk && g.hand?.velocity) yank = g.t > T.holdMin && g.hand.velocity.dot(g.b0) > T.yank;
      if (yank || (g.t > T.holdMin && g.strain > 0.97) || g.t > T.holdMax) release(g);
    } else if (g.t - g.relT > g.snapT + 0.12) {
      arm.root.visible = arm.seg.visible = false;
      if (g.hand) g.hand.pull = null;
      st.grab = null;
      st.state = 'done';
      // si llegó a cogerla (o en pantalla), te la cuelgas
      if (g.desk || cananaItem.held) wear(g.hand);
    }
  }

  // te suelta: el chasquido mojado y el último tirón en el mando
  function release(g) {
    const I = st.interaction;
    g.released = true;
    g.relT = g.t;
    g.Wrel.copy(po.C);
    g.Zrel.copy(po.Z);
    g.Xrel.copy(po.X);
    g.snapT = T.snap * (1 - 0.3 * g.strain); // (si tirabas, más deprisa)
    audio?.samples?.play('squelch', holeAt, { gain: T.squelchGain, ref: 0.6, cat: 'scare', rate: 1.15 });
    if (!g.desk) g.hand?.haptic?.(1, 140);
    if (g.bitten && I) { I.aimProvider = g.prevAim; I.dBitten = false; I.dJerk = 1; g.bitten = false; }
    st.hurt?.say?.('breath_fear', 0.9, 0.3);
    bus?.emit('wardrobe:release', {});
  }
  // ...y se mete en el agujero: un golpe en la madera, las uñas que raspan el canto, polvo
  function snapKnock(g) {
    const at = holeAt.clone();
    if (!audio?.sfx?.drawerThump?.(at, { gain: T.snapThumpGain })) audio?.thud?.(at, 0.4);
    audio?.samples?.play('claw_scratch', at, { gain: 0.45, ref: 0.6, cat: 'scare', rate: 1.25 });
    st.fx?.dustFall?.({ position: at.clone().addScaledVector(N, 0.025), radius: 0.07, count: 24, duration: 1.0 });
    st.fx?.plasterFlakes?.({ position: at.clone().addScaledVector(N, 0.02).add(_a.set(0, -0.05, 0)), count: 2 });
    if (!g.desk) g.hand?.haptic?.(0.5, 50);
  }

  // te la cuelgas: de la mano (o de la balda) a la palmatoria, enrollándose, cruje el cuero y suena
  // la hebilla; queda colgada del aro y se balancea. Ya llevas los dos cartuchos
  function wear(hand) {
    if (st.worn) return;
    const I = st.interaction;
    if (hand?.side === 'desktop' || (!hand && I?.desktopHeld === cananaItem)) { if (I?.desktopHeld === cananaItem) { I.desktopHeld = null; cananaItem.held = null; } }
    else if (hand && hand.held === cananaItem) { I?.release(hand); hand.pressAge = Infinity; }
    st.worn = true;
    st.shells = 2;
    cananaItem.enabled = false;
    cananaItem.falling = false;
    dynRoot.attach(can.group); // (de la mano o de delante de la cámara, tal cual está)
    const p = can.group.getWorldPosition(V());
    const w = st.wearing = { t: 0, hand: hand?.side === 'desktop' ? null : hand || null, p0: can.group.position.clone(), q0: can.group.quaternion.clone(), s0: can.group.scale.x, c1: V() };
    // (si sale de la balda, primero fuera del armario, sin rozarlo; de la mano, un arco suave)
    if (box.containsPoint(p)) w.c1.set(p.x, p.y + 0.06, box.max.z + 0.14);
    else w.c1.copy(p).add(_a.set(0, 0.06, 0));
    dynRoot.updateWorldMatrix(true, false);
    dynRoot.worldToLocal(w.c1);
    if (!st.player?.candle) { can.group.visible = false; hung.group.visible = true; st.wearing = null; } // (sin jugadora, colgada sin más)
    if (!audio?.samples?.play('creak', p, { gain: T.wearCreakGain, rate: 2.1, ref: 0.4, lowpass: 3800, cat: 'player' })) audio?.creak?.(p, 0.12); // el cuero
    w.hand?.haptic?.(0.35, 60);
    bus?.emit('canana:taken', { shells: st.shells });
  }
  function runWear(dt) { // va a la palmatoria (enrollándose: cada vez más pequeña y de canto)
    const w = st.wearing;
    w.t += dt;
    const u = clamp01(w.t / T.wearTime), e = u * u * (3 - 2 * u);
    const at = hung.group.localToWorld(_c.copy(hung.center));
    dynRoot.updateWorldMatrix(true, false);
    dynRoot.worldToLocal(_d.copy(at));
    // (curva: de donde estaba, por c1, y a la vela desde arriba)
    const v = 1 - e, k0 = v * v * v, k1 = 3 * v * v * e, k2 = 3 * v * e * e, k3 = e * e * e;
    can.group.position.copy(w.p0).multiplyScalar(k0).addScaledVector(w.c1, k1).addScaledVector(_d, k2 + k3);
    can.group.position.y += k2 * 0.1;
    _q.copy(dynRoot.getWorldQuaternion(_hq)).invert().multiply(hung.group.quaternion).multiply(FLAT_TO_ROLL);
    can.group.quaternion.slerpQuaternions(w.q0, _q, e);
    can.group.scale.setScalar(w.s0 * (1 - 0.62 * e));
    if (u < 1) return;
    can.group.visible = false;
    hung.group.visible = true;
    sw.w.x += T.hangKick; // (llega y se balancea)
    audio?.sfx?.latchClick?.(at, { gain: T.buckleGain }); // la hebilla
    audio?.tap?.(at, 0.5, 'wall');
    w.hand?.haptic?.(0.3, 30);
    const I = st.interaction;
    if (I?.renderer?.xr?.isPresenting) I.candleHand?.()?.haptic?.(0.45, 45); // (en la mano de la vela: ya pesa)
    st.wearing = null;
  }
  // colgada del aro de la palmatoria, a plomo: se balancea con lo que mueves la mano (un péndulo
  // amortiguado) y gira con ella en planta; en el suelo se apoya: se tumba a un lado (hacia donde se
  // balanceaba, o lejos de ti), con la correa tendida desde el aro (no lo atraviesa)
  function hangRoll(dt) {
    const c = st.player?.candle, loop = st.player?.hc?.loop;
    if (!c || !loop || !(dt > 0)) return;
    hung.setDrop(st.player.inVR ? T.hangDropVR : 0); // (en VR, por debajo de la mano; en pantalla, que asome bajo la vela)
    c.updateWorldMatrix(true, false);
    const P = c.localToWorld(_a.copy(loop));
    if (!sw.init || P.distanceToSquared(sw.p) > 0.09) { sw.init = true; sw.p.copy(P); sw.v.set(0, 0, 0); sw.a.set(0, 0, 0); } // (un giro de golpe o un salto: sin tirón)
    const h = Math.min(dt, 0.033);
    _b.subVectors(P, sw.p).divideScalar(dt);
    sw.a.lerp(_e.subVectors(_b, sw.v).divideScalar(dt), Math.min(1, dt * 25)); // (la aceleración de la mano, suavizada)
    sw.v.copy(_b);
    sw.p.copy(P);
    const len = T.hangLen + hung.drop, k = 9.8 / len, ax = THREE.MathUtils.clamp(sw.a.x, -25, 25), az = THREE.MathUtils.clamp(sw.a.z, -25, 25);
    sw.w.x += (-k * sw.th.x - T.hangDamp * sw.w.x - ax / len) * h;
    sw.w.y += (-k * sw.th.y - T.hangDamp * sw.w.y - az / len) * h;
    sw.th.x = THREE.MathUtils.clamp(sw.th.x + sw.w.x * h, -1.1, 1.1);
    sw.th.y = THREE.MathUtils.clamp(sw.th.y + sw.w.y * h, -1.1, 1.1);
    _eu.setFromQuaternion(c.getWorldQuaternion(_hq), 'YXZ');
    _d.set(Math.sin(sw.th.x), -1, Math.sin(sw.th.y)).normalize();
    const Lc = -hung.center.y, rr = hung.reach - Lc, cmax = (P.y - rr - 0.005) / Lc; // (del aro al rollo; del rollo a lo más bajo)
    if (-_d.y > cmax) { // (llega al suelo: se inclina lo justo y deja de balancearse)
      _e.set(P.x - st.player.head.x, 0, P.z - st.player.head.z);
      if (_e.lengthSq() > 1e-8) _e.setLength(0.15);
      _e.x += _d.x; _e.z += _d.z;
      if (_e.lengthSq() < 1e-8) _e.set(0, 0, 1);
      const cy = Math.max(0, cmax);
      _d.copy(_e.normalize()).multiplyScalar(Math.sqrt(1 - cy * cy)).setY(-cy);
      sw.w.multiplyScalar(Math.exp(-dt * 10));
    }
    _q.setFromUnitVectors(DOWN, _d);
    hung.group.quaternion.copy(_q).multiply(_hq.setFromAxisAngle(UP, _eu.y));
    hung.group.position.copy(P);
    const low = P.y + _d.y * Lc - rr; // (lo más bajo del rollo; con la mano en el suelo, encima)
    if (low < 0.005) hung.group.position.y += 0.005 - low;
    hung.group.updateMatrixWorld(true);
  }
  // los cartuchos que se ven en las trabillas: los que llevas (al cargar la escopeta, cada uno se va
  // de la suya al entrar en el cañón)
  function shellsShown() {
    const L = st.gun?.loading;
    return st.shells - (L ? Math.max(0, Math.min(L.n, L.step - 1)) : 0);
  }

  function update(dt, t, playing = true) {
    if (st.worn) { hangRoll(dt); hung.setShells(shellsShown()); } // (también en el menú: va con la vela)
    if (!playing) return;
    st.clock += dt;
    for (let i = st.seq.length - 1; i >= 0; i--) if (st.clock >= st.seq[i].at) { const fn = st.seq[i].fn; st.seq.splice(i, 1); fn(); }
    syncHands();
    if (st.held) runHeld(dt);
    if (st.state === 'open') { const h = reachingHand(); if (h) startGrab(h); }
    if (st.grab) runGrab(dt);
    if (st.wearing) runWear(dt);
  }

  return {
    get state() { return { state: st.state, worn: st.worn, shells: st.shells, held: st.held, wearing: !!st.wearing, tries: st.tries }; },
    get shells() { return st.shells; },
    get grab() { return st.grab; }, // (para las pruebas)
    useShells(n) { const k = Math.min(n, st.shells); st.shells = Math.min(2, st.shells - k); return k; }, // (en la canana caben los dos)
    cananaItem, hole, arm, update, holeAt,
    hung, doorHand: dh.mesh, dark, // (para las pruebas)
    prewarm(on) {
      const list = [arm.root, arm.seg, hole, can.group, dh.mesh, dark, hung.group];
      if (on) { st.warm = list.map((o) => o.visible); list.forEach((o) => { o.visible = true; }); } else if (st.warm) { list.forEach((o, i) => { o.visible = st.warm[i]; }); st.warm = null; }
    },
    connect({ interaction, player, hurt, fx }) {
      st.interaction = interaction; st.player = player; st.hurt = hurt; st.fx = fx || null;
      st.gun = interaction?.items?.find((i) => i.id === 'shotgun') || null;
      (H.scene || dynRoot).add(hung.group);
      hung.group.visible = st.worn;
    },
    // E en una puerta de arriba, sin E (para las capturas)
    debugHeld(id = 'wardrobe-door2') { const k = doorHolds.find((o) => o.door.id === id); if (k && st.held && k.phase === 'idle') { k.cool = 0; k.door.onUse(st.interaction); } },
    debugWear() { if (!st.worn) { can.group.visible = true; wear(st.interaction?.desktopHand); } }, // (de la balda a la palmatoria)
    debugOpen() { st.state = 'idle'; open(); },
    debugGrab(side) {
      const I = st.interaction;
      if (st.state === 'idle') { open(); }
      later(0.6, () => { const h = side ? I?.hands.find((x) => x.side === side) : null; st.state = 'open'; startGrab(h || I?.desktopHand); });
    },
  };
}

// ------------------------------------------------------------------------------------------------
// El boquete: negro (la pared por dentro). La tabla del fondo se rompió desde detrás, a lo largo de la
// veta (vertical): un óvalo alto con el borde astillado y doblado hacia el armario, la madera clara
// del corte, astillas largas arriba y abajo, grietas siguiendo la veta y, en la balda, serrín,
// astillas y trocitos de yeso y de ladrillo
function buildHole(R, T, shelfDy) {
  const g = new THREE.Group();
  g.name = 'wardrobe-hole';
  const rnd = mulberry32(77);
  const NH = 44;
  const ph = [rnd() * 6.3, rnd() * 6.3, rnd() * 6.3];
  const rim = [], lift = [], band = [];
  for (let i = 0; i < NH; i++) {
    const a = (i / NH) * Math.PI * 2, grain = Math.abs(Math.sin(a)); // (arriba y abajo, a lo largo de la veta)
    let r = 1 + 0.1 * Math.sin(2 * a + ph[0]) + 0.07 * Math.sin(3 * a + ph[1]) + 0.04 * Math.sin(5 * a + ph[2]);
    r += (rnd() - 0.5) * (0.05 + 0.3 * grain ** 3); // dientes de astilla, largos donde va la veta
    rim.push(T.holeR * 0.92 * r);
    lift.push(0.002 + 0.007 * rnd() * (0.4 + 0.6 * grain));
    band.push(0.006 + 0.01 * rnd());
  }
  const pt = (i, dr, z) => { const a = (i / NH) * Math.PI * 2, r = rim[i % NH] + dr; return [Math.cos(a) * r * 0.82, Math.sin(a) * r * 1.18, z]; };
  // el negro (asoma un poco por debajo del borde: no se ve el tablero por las rendijas)
  const bp = [0, 0, 0], bi = [];
  for (let i = 0; i <= NH; i++) bp.push(...pt(i, 0.004, 0));
  for (let i = 1; i <= NH; i++) bi.push(0, i, i + 1);
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bg.setIndex(bi);
  const black = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ name: 'holeBlack', color: 0x000000 }));
  black.name = 'hole-black';
  g.add(black);
  // el canto: el grueso de la tabla (madera del corte, clara) y el borde doblado hacia fuera, que
  // acaba en el tablero (oscuro, como el barniz)
  const raw = [0.42, 0.3, 0.19], cut = [0.27, 0.18, 0.11], stain = [0.09, 0.05, 0.03], deep = [0.04, 0.026, 0.016];
  const pos = [], col = [], idx = [];
  const add = (p, c) => { pos.push(...p); col.push(...c); return pos.length / 3 - 1; };
  const rows = [];
  for (let i = 0; i < NH; i++) {
    rows.push([
      add(pt(i, -0.004, -0.003), deep), // dentro, tras el negro
      add(pt(i, 0, lift[i] * 0.5), cut),
      add(pt(i, 0.0015, lift[i]), raw), // el borde roto
      add(pt(i, band[i], 0.0004), stain), // ya el tablero
    ]);
  }
  for (let i = 0; i < NH; i++) {
    const A = rows[i], B = rows[(i + 1) % NH];
    for (let r = 0; r < 3; r++) idx.push(A[r], A[r + 1], B[r + 1], A[r], B[r + 1], B[r]);
  }
  const rg = new THREE.BufferGeometry();
  rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  rg.setAttribute('uv', new THREE.Float32BufferAttribute(pos.flatMap((v, k) => (k % 3 === 2 ? [] : [v * 3])), 2));
  rg.setIndex(idx);
  rg.computeVertexNormals();
  const parts = [rg];
  const paint = (geo, c) => geo.setAttribute('color', new THREE.Float32BufferAttribute(new Array(geo.attributes.position.count).fill(0).flatMap(() => c), 3));
  const at = (a) => Math.round((((a / (Math.PI * 2)) % 1) + 1) % 1 * NH) % NH; // el vértice del borde más cerca de ese ángulo
  // astillas: largas y finas, arriba y abajo (la veta), dobladas hacia el armario
  for (let n = 0; n < 9; n++) {
    const up = n % 2 ? 1 : -1, j = at(up * Math.PI / 2 + (rnd() - 0.5) * 1.1);
    const len = 0.022 + 0.05 * rnd(), w = 0.004 + 0.005 * rnd();
    const b = new THREE.BoxGeometry(w, len, 0.0025, 1, 3, 1);
    const p = b.attributes.position;
    for (let v = 0; v < p.count; v++) { const y = p.getY(v) / len + 0.5; p.setX(v, p.getX(v) * (1 - 0.9 * y) + (rnd() - 0.5) * 0.0008); p.setZ(v, p.getZ(v) * (1 - 0.7 * y) + 0.006 * y * y); }
    b.translate(0, len / 2, 0);
    b.rotateX((0.25 + 0.7 * rnd()) * (rnd() < 0.8 ? 1 : 0.3)); // hacia fuera
    b.rotateZ(up > 0 ? (rnd() - 0.5) * 0.35 : Math.PI + (rnd() - 0.5) * 0.35); // a lo largo de la veta
    const [x, y, z] = pt(j, -0.002, lift[j] * 0.7);
    b.translate(x, y, z);
    paint(b, rnd() < 0.6 ? raw : cut);
    parts.push(b);
  }
  // grietas en el tablero, siguiendo la veta desde el boquete
  for (let n = 0; n < 5; n++) {
    const up = n % 2 ? 1 : -1, j = at(up * Math.PI / 2 + (rnd() - 0.5) * 0.9);
    const [x, y] = pt(j, band[j] * 0.5, 0);
    const len = 0.03 + 0.08 * rnd(), w = 0.0012 + 0.0016 * rnd();
    const c = new THREE.PlaneGeometry(w, len, 1, 4);
    const p = c.attributes.position;
    for (let v = 0; v < p.count; v++) { const t = p.getY(v) / len + 0.5; p.setX(v, p.getX(v) * (1 - 0.85 * t) + Math.sin(t * 9 + n) * 0.0012); }
    c.translate(0, (len / 2) * up, 0);
    c.rotateZ((rnd() - 0.5) * 0.12);
    c.translate(x, y, 0.0006);
    paint(c, deep);
    parts.push(c);
  }
  // en la balda: astillas, serrín y trocitos de yeso y de ladrillo
  for (let i = 0; i < 18; i++) {
    const kind = i < 9 ? 'wood' : i < 15 ? 'plaster' : 'brick';
    const s = kind === 'wood' ? [0.006 + 0.014 * rnd(), 0.0022, 0.0025 + 0.004 * rnd()] : [0.004 + 0.006 * rnd(), 0.003 + 0.004 * rnd(), 0.004 + 0.005 * rnd()];
    const b = kind === 'wood' ? new THREE.BoxGeometry(...s) : new THREE.DodecahedronGeometry(s[0] * 0.6, 0);
    if (kind !== 'wood') b.scale(1, s[1] / s[0], s[2] / s[0]);
    b.rotateY(rnd() * Math.PI);
    b.translate(-0.06 + 0.2 * rnd(), shelfDy + s[1] * 0.45, 0.012 + 0.08 * rnd() * rnd());
    paint(b, kind === 'wood' ? raw : kind === 'plaster' ? [0.62, 0.59, 0.53] : [0.45, 0.24, 0.16]);
    parts.push(b);
  }
  const merged = mergeGeometries(parts.map((p) => {
    const q = p.index ? p.toNonIndexed() : p;
    if (!q.attributes.uv) q.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
    if (!q.attributes.normal) q.computeVertexNormals();
    return q;
  }));
  const wood = R.mats.doorWood;
  const brokenWood = wood ? wood.clone() : new THREE.MeshStandardMaterial();
  brokenWood.name = 'holeWood';
  brokenWood.vertexColors = true;
  brokenWood.color = new THREE.Color(0xffffff);
  brokenWood.roughness = 0.9;
  brokenWood.side = THREE.DoubleSide;
  const shards = new THREE.Mesh(merged, brokenWood);
  shards.name = 'hole-shards';
  shards.receiveShadow = true;
  g.add(shards);
  // el polvo del boquete, en la balda (serrín y yeso molido)
  const dust = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.12), new THREE.MeshStandardMaterial({
    name: 'holeDust', map: dustTexture(), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2,
  }));
  dust.rotation.x = -Math.PI / 2;
  dust.position.set(0.03, shelfDy + 0.0008, 0.055);
  dust.renderOrder = 1;
  g.add(dust);
  return g;
}

function dustTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d');
  const rnd = mulberry32(5);
  for (let i = 0; i < 70; i++) {
    const px = 128 + (rnd() - 0.5) * 200 * rnd(), py = 30 + 70 * rnd() * rnd(), r = 6 + 26 * rnd();
    const gr = x.createRadialGradient(px, py, 0, px, py, r);
    const a = 0.05 + 0.12 * rnd();
    gr.addColorStop(0, `rgba(176,166,150,${a})`);
    gr.addColorStop(1, 'rgba(176,166,150,0)');
    x.fillStyle = gr;
    x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  for (let i = 0; i < 260; i++) { // granitos
    x.fillStyle = `rgba(${150 + 60 * rnd()},${135 + 50 * rnd()},${110 + 40 * rnd()},${0.25 + 0.4 * rnd()})`;
    x.fillRect(128 + (rnd() - 0.5) * 210 * rnd(), 20 + 90 * rnd() * rnd(), 1 + rnd() * 2, 1 + rnd() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------------------------------------
// El brazo de la niña: el modelo de Blender (crawler_arm.glb, del codo a las uñas, con sus clips) y,
// del codo hacia dentro del agujero, lo que no trae: un poco de brazo desnudo y la manga rota del
// vestido de comunión, que se mete en el agujero. Son dos tubos que se rehacen cada fotograma: el
// brazo siempre sale del agujero, esté donde esté tu mano. Sin el modelo, un antebrazo hecho a mano.
// pose(o, dt): o.C donde cierra la mano (tu muñeca) · o.Z hacia ella · o.X lo que rodea (tu antebrazo)
// · o.M y o.N la boca del agujero y su normal · o.clip/o.ts el clip y su velocidad · o.s estirón del
// antebrazo · o.tremble temblor del brazo (m) · o.strain cuánto tiras (0..1) · o.time · o.close (sin modelo)
function buildArm(gltf, meta, T) {
  const root = new THREE.Group();
  root.name = 'wardrobe-arm';
  const A = meta?.arm || {};
  const grabC = A.grab_center?.[2] ?? 0.42; // a esta distancia del codo se cierra la mano (en su +Z)
  let mixer = null, playing = '', skin = null, bF = null, bH = null;
  const actions = {}, fingers = [], chain = [];
  const gripLocal = V(0, 0, grabC); // dónde cierra la mano, en ejes del hueso de la mano
  const _mA = new THREE.Matrix4(), _mB = new THREE.Matrix4(), _mm = new THREE.Matrix4();
  const play = (name) => {
    const a = actions[name];
    if (!a || playing === name) return;
    for (const b of Object.values(actions)) if (b !== a) b.stop();
    a.reset(); a.play();
    playing = name;
  };
  // el antebrazo y la mano, en ejes del brazo (multiplicando los nodos desde la raíz)
  const forearmMatrix = (out) => { out.identity(); for (const n of chain) { n.updateMatrix(); out.multiply(n.matrix); } return out; };
  if (gltf?.scene) {
    const s = gltf.scene;
    s.traverse((o) => {
      if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; skin = skin || o.material; }
      if (o.isBone && o.name === 'forearm') bF = o;
      if (o.isBone && o.name === 'hand') bH = o;
    });
    root.add(s);
    mixer = new THREE.AnimationMixer(s);
    for (const c of gltf.animations || []) {
      const a = mixer.clipAction(c);
      if (c.name !== 'squeeze') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      actions[c.name] = a;
    }
    if (bF && bH) {
      for (let n = bF; n && n !== root; n = n.parent) chain.unshift(n);
      // la mano cerrada (squeeze): ahí está el centro del agarre (crawler.meta.json)
      if (actions.squeeze) { play('squeeze'); mixer.update(0); }
      forearmMatrix(_mA);
      bH.updateMatrix();
      _mB.multiplyMatrices(_mA, bH.matrix);
      gripLocal.set(0, 0, grabC).applyMatrix4(_mm.copy(_mB).invert());
      for (const a of Object.values(actions)) a.stop();
      playing = '';
    }
  } else {
    skin = new THREE.MeshStandardMaterial({ name: 'deadSkin', color: 0x7f8079, roughness: 0.78 });
    const nail = new THREE.MeshStandardMaterial({ name: 'deadNail', color: 0x16110e, roughness: 0.5 });
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.36, 4, 8), skin);
    fore.rotation.x = Math.PI / 2;
    fore.position.z = 0.2;
    root.add(fore);
    const hand = new THREE.Group();
    hand.position.z = grabC - 0.02;
    root.add(hand);
    const palm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.07), skin);
    palm.position.z = 0.02;
    hand.add(palm);
    for (let i = 0; i < 5; i++) {
      const f = new THREE.Group();
      const thumb = i === 4;
      f.position.set(thumb ? -0.035 : -0.022 + i * 0.015, 0, thumb ? 0.0 : 0.055);
      if (thumb) f.rotation.y = -0.9;
      const seg = new THREE.Mesh(new THREE.CapsuleGeometry(0.0065, thumb ? 0.035 : 0.05, 3, 6), skin);
      seg.rotation.x = Math.PI / 2;
      seg.position.z = 0.03;
      f.add(seg);
      const n = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.003, 0.014), nail);
      n.position.set(0, 0.006, thumb ? 0.055 : 0.07);
      f.add(n);
      hand.add(f);
      fingers.push({ f, thumb });
    }
  }

  // ---- del codo hacia el agujero: brazo desnudo (la misma piel del modelo, sus mismas uv) y la manga
  // anillos de piel: L (m desde el codo; negativo = dentro del antebrazo) y radio. El corte del
  // modelo queda 1,6 cm detrás del codo (r ≈ 2,6 cm): los anillos de fuera lo tapan
  const SKL = [-0.025, -0.01, 0.004, 0.014, 0.026, 0.04, 0.056, 0.072];
  const SKR = [0.0195, 0.0222, 0.0266, 0.0288, 0.0293, 0.0287, 0.0281, 0.0278];
  const SKS = 14, SL = 12, SLS = 18;
  const skinT = makeTube(SKL.length, SKS, skin);
  const slv = makeTube(SL, SLS, sleeveMaterial(), true);
  const seg = new THREE.Group();
  seg.name = 'wardrobe-arm-seg';
  seg.add(skinT.mesh, slv.mesh);
  {
    // piel: en la tira del antebrazo (crawler_arm_albedo: u 0,50–0,59), en espejo alrededor y, a lo
    // largo, desde el codo hacia arriba (v 0,95 en el codo)
    const uv = skinT.g.attributes.uv.array;
    for (let i = 0; i < SKL.length; i++) for (let s = 0; s <= SKS; s++) {
      const q = (s / SKS) * 4, f = q - Math.floor(q), m = Math.floor(q) % 2 ? 1 - f : f;
      const k = (i * (SKS + 1) + s) * 2;
      uv[k] = 0.5 + 0.088 * m;
      uv[k + 1] = 0.95 - Math.abs(SKL[i]) * 3.1; // (uv de glTF, como las del modelo: v hacia abajo)
    }
  }
  // la manga: pliegues fijos (más oscuros en el fondo), el borde roto desigual
  const FOLD = new Float32Array(SL * (SLS + 1)), TEAR = new Float32Array(SLS + 1), JIT = new Float32Array(SLS + 1);
  {
    const rnd = mulberry32(31);
    for (let s = 0; s < SLS; s++) { TEAR[s] = (rnd() - 0.5) * 0.018; JIT[s] = (rnd() - 0.3) * 0.12; }
    TEAR[SLS] = TEAR[0]; JIT[SLS] = JIT[0];
    const uv = slv.g.attributes.uv.array, col = slv.g.attributes.color.array;
    for (let i = 0; i < SL; i++) for (let s = 0; s <= SLS; s++) {
      const th = (s / SLS) * Math.PI * 2, k = i * (SLS + 1) + s;
      const f = 0.07 * Math.sin(3 * th + i * 0.8) + 0.045 * Math.sin(5 * th + 1.3 - i * 1.9) + 0.025 * Math.sin(2 * th - i * 0.5);
      FOLD[k] = f;
      uv[k * 2] = (s / SLS) * 2;
      uv[k * 2 + 1] = i * 0.11;
      const c = (0.78 + 0.22 * clamp01((f + 0.13) / 0.26)) * (1 - 0.35 * (i / (SL - 1)) ** 2) * (i === 0 ? 0.85 : 1);
      col[k * 3] = c; col[k * 3 + 1] = c; col[k * 3 + 2] = c * 0.97;
    }
  }
  const elbow = V(), fdir = V(); // el codo y hacia la muñeca (mundo)
  const sv = { v: V(), e: V(), f: V(), Lvis: 0, thin: 1, amp: 0, time: 0, fold: 1 };
  const cS = SKL.map(() => V()), cL = Array.from({ length: SL }, () => V());
  const _cr = V(), _er = V(), _fr = V(), _yy = V(), _tt = V();
  // el centro del tubo a L m del codo: dentro del antebrazo (L < 0) o hacia el agujero, temblando
  function centre(L, out) {
    if (L < 0) return out.copy(elbow).addScaledVector(fdir, -L);
    out.copy(elbow).addScaledVector(sv.v, L);
    if (L < sv.Lvis && sv.amp > 0) {
      const w = Math.sin((Math.PI * L) / sv.Lvis) * sv.amp;
      out.addScaledVector(sv.e, w * Math.sin(sv.time * 71 + L * 11)).addScaledVector(sv.f, w * Math.cos(sv.time * 97 + L * 7));
    }
    return out;
  }
  const skinRad = (i, s, co, si) => SKR[i] * (i > 4 ? sv.thin : 1) * (1 + 0.04 * (co * co - si * si));
  const sleeveRad = (i, s) => T.sleeveR * sv.thin * (1 + FOLD[i * (SLS + 1) + s] * sv.fold) * (i === 0 ? 1.05 + JIT[s] : 1);
  const sleeveOff = (i, s) => (i === 0 ? TEAR[s] : i === 1 ? TEAR[s] * 0.3 : 0);
  function segment(o) {
    const front = _tt.subVectors(elbow, o.M).dot(o.N); // el codo, ¿ya fuera del agujero?
    if (front > 0.012) { sv.v.subVectors(o.M, elbow); sv.Lvis = sv.v.length(); sv.v.divideScalar(sv.Lvis || 1); }
    else { sv.v.copy(o.Z).negate(); sv.Lvis = 0; }
    sv.thin = Math.min(1, Math.max(0.8, Math.sqrt(0.22 / Math.max(0.22, sv.Lvis)))); // estirado, más fino
    sv.amp = o.tremble;
    sv.time = o.time;
    sv.fold = 1 - 0.7 * o.strain; // (tirante: sin pliegues)
    sv.e.copy(o.X).addScaledVector(sv.v, -o.X.dot(sv.v));
    if (sv.e.lengthSq() < 1e-8) sv.e.set(1, 0, 0);
    sv.e.normalize();
    sv.f.crossVectors(sv.v, sv.e);
    for (let i = 0; i < SKL.length; i++) centre(SKL[i], cS[i]);
    fillTube(skinT, cS, o.X, skinRad, null);
    const L0 = T.bare, span = Math.max(0.02, sv.Lvis + DEEP * 0.6 - L0); // (lo de dentro del agujero no se ve)
    for (let i = 0; i < SL; i++) centre(L0 + span * (i / (SL - 1)), cL[i]);
    fillTube(slv, cL, o.X, sleeveRad, sleeveOff);
  }

  return {
    root, seg, elbow, skin,
    pose(o, dt) {
      if (mixer) {
        if (o.clip !== playing) play(o.clip);
        const act = actions[playing];
        if (act) act.timeScale = o.ts;
        mixer.update(dt);
      }
      if (bF) {
        bF.scale.y = o.s; // el antebrazo se estira (la mano no)
        bH.scale.y = 1 / o.s;
        forearmMatrix(_mA);
        bH.updateMatrix();
        _mB.multiplyMatrices(_mA, bH.matrix);
        _cr.copy(gripLocal).applyMatrix4(_mB); // dónde cierra la mano, en ejes del brazo
        _er.setFromMatrixPosition(_mA); // el codo
        _fr.set(0, 1, 0).transformDirection(_mA); // hacia la muñeca
      } else {
        _cr.set(0, 0, grabC);
        _er.set(0, 0, 0);
        _fr.set(0, 0, 1);
        for (const { f, thumb } of fingers) f.rotation.x = o.close * (thumb ? 0.9 : 1.5) + (o.close >= 1 ? Math.sin(o.time * 26) * 0.08 : 0);
      }
      // ejes: Z hacia tu muñeca, X lo que rodea su mano, Y (Z × X) el lado de su palma
      _yy.crossVectors(o.Z, o.X);
      root.quaternion.setFromRotationMatrix(_mm.makeBasis(o.X, _yy, o.Z));
      root.position.copy(o.C).sub(_tt.copy(_cr).applyQuaternion(root.quaternion));
      elbow.copy(_er).applyQuaternion(root.quaternion).add(root.position);
      fdir.copy(_fr).applyQuaternion(root.quaternion);
      segment(o);
    },
  };
}

// Tubo de anillos × lados que se rehace cada fotograma (posiciones y normales; uv e índices fijos)
function makeTube(rings, sides, mat, colors = false) {
  const n = rings * (sides + 1);
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pos);
  g.setAttribute('normal', nor);
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (colors) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const idx = [];
  for (let r = 0; r < rings - 1; r++) for (let s = 0; s < sides; s++) {
    const a = r * (sides + 1) + s, b = a + sides + 1;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return { mesh, g, rings, sides, pos, nor };
}

// Varios tubos en una sola malla (una llamada): specs = [{ rings, sides }] → tubes[i] para fillTube
function makeTubes(specs, mat) {
  let n = 0;
  const idx = [], tubes = [];
  for (const { rings, sides } of specs) {
    for (let r = 0; r < rings - 1; r++) for (let s = 0; s < sides; s++) {
      const a = n + r * (sides + 1) + s, b = a + sides + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
    tubes.push({ rings, sides, base: n });
    n += rings * (sides + 1);
  }
  const g = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', pos);
  g.setAttribute('normal', nor);
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setIndex(idx);
  for (const t of tubes) { t.pos = pos; t.nor = nor; }
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return { mesh, g, tubes };
}

// La manita que sujeta las puertas de arriba desde dentro: de niña, cuatro dedos flacos y el pulgar,
// gris (la piel del brazo, con sus mismas uv) y con las yemas negras de mugre. Se engancha al canto
// de la puerta como quien tira de ella desde dentro: los dedos suben por el canto y se doblan sobre
// la cara de fuera; el pulgar, por dentro; la palma y la muñeca se pierden en el armario. Tubos que
// se rehacen cada fotograma mientras se ve.
// pose(E, t, n, thick, s, c, time): E la arista de fuera del canto (a la altura de la mano), t hacia
// la bisagra, n hacia el cuarto, thick el grueso de la puerta; s 0→1 sale por la rendija; c 0→1 se
// engancha (los dedos se doblan sobre la cara de fuera)
const FING = [ // y (m, desde el centro de la mano), largos de las tres falanges, radio
  { y: 0.021, L: [0.026, 0.016, 0.014], r: 0.0058 },
  { y: 0.007, L: [0.029, 0.018, 0.015], r: 0.0061 },
  { y: -0.007, L: [0.027, 0.017, 0.014], r: 0.0058 },
  { y: -0.02, L: [0.021, 0.013, 0.012], r: 0.0052 },
];
const FRAD = [1.08, 1, 0.98, 0.93, 0.9, 0.82, 0.62, 0.14]; // a lo largo del dedo (la yema se cierra)
// y su sitio en la textura del brazo (crawler_arm_albedo: la isla de un dedo, u 0,21–0,28, con la
// yema negra arriba, v < 0,05): [u0, ancho, v]
const FUV = [[0.245, 0.035, 0.4], [0.245, 0.035, 0.32], [0.245, 0.035, 0.25], [0.245, 0.035, 0.18], [0.245, 0.035, 0.11], [0.225, 0.03, 0.065], [0.21, 0.03, 0.04], [0.21, 0.03, 0.025]];
const TUV = [FUV[0], FUV[2], FUV[4], FUV[5], FUV[7]]; // el pulgar
const PALM = [[-0.004, 0.012, 0.005], [0, 0.026, 0.0085], [0.03, 0.027, 0.009], [0.055, 0.021, 0.011], [0.07, 0.0175, 0.012], [0.11, 0.019, 0.0145], [0.2, 0.021, 0.016], [0.32, 0.022, 0.017]]; // d (m desde los nudillos), semiancho, semigrueso
function buildDoorHand(skin) {
  const specs = [{ rings: PALM.length, sides: 12 }, ...FING.map(() => ({ rings: FRAD.length, sides: 8 })), { rings: 5, sides: 8 }];
  // la piel del brazo, algo más oscura y fría (dentro del armario, a la sombra de la puerta): el
  // mismo programa, otro color
  const mat = skin ? skin.clone() : new THREE.MeshStandardMaterial({ color: 0x7f8079, roughness: 0.78 });
  mat.name = 'deadSkinDoor';
  mat.color.multiply(new THREE.Color(0.6, 0.62, 0.67));
  const { mesh, g, tubes } = makeTubes(specs, mat);
  mesh.name = 'wardrobe-door-hand';
  // uv: la palma, en la tira del antebrazo (u 0,50–0,59); los dedos y el pulgar, en la de un dedo
  const uv = g.attributes.uv.array;
  tubes.forEach((tb, ti) => {
    for (let i = 0; i < tb.rings; i++) for (let s = 0; s <= tb.sides; s++) {
      const q = (s / tb.sides) * 2, m = q <= 1 ? q : 2 - q, k = (tb.base + i * (tb.sides + 1) + s) * 2;
      const f = ti === 0 ? null : ti <= FING.length ? FUV[i] : TUV[i];
      if (!f) { uv[k] = 0.5 + 0.085 * m; uv[k + 1] = 0.6 + 0.04 * i; }
      else { uv[k] = f[0] + f[1] * m; uv[k + 1] = f[2]; }
    }
  });
  const cs = specs.map((sp) => Array.from({ length: sp.rings }, () => V()));
  const E = V(), tA = V(), nA = V(), dp = V(), pn = V(), K = V();
  const at = (out, t, n, y) => out.copy(E).addScaledVector(tA, t).addScaledVector(nA, n).addScaledVector(UP, y);
  let curR = null, palmA = 0, palmB = 0;
  const fingRad = (i) => curR * FRAD[i];
  const palmRad = (i, s, co, si) => { const a = PALM[i][1] * palmA, b = PALM[i][2] * palmB; return 1 / Math.sqrt((co * co) / (a * a) + (si * si) / (b * b)); };
  const thumbRad = (i) => [0.0085, 0.0072, 0.0068, 0.006, 0.0016][i];
  return {
    mesh,
    pose(E0, t0, n0, thick, s, c, time) {
      E.copy(E0); tA.copy(t0); nA.copy(n0);
      const sl = -(1 - s) * 0.045; // (aún dentro: más abajo por el canto)
      let kt = 0, kn = 0, ky = 0;
      // los dedos: la primera falange sube por el canto, la segunda pasa la arista y se apoya en la
      // cara de fuera, la tercera aprieta
      for (let fi = 0; fi < FING.length; fi++) {
        const f = FING[fi], r = f.r, L1 = f.L[0], L2 = f.L[1], L3 = f.L[2];
        const cc = c + 0.03 * Math.sin(time * 37 + fi * 1.7) * c;
        const a2 = cc * (Math.PI / 2 + 0.04), a3 = a2 + cc * 0.16;
        const s2 = Math.sin(a2), c2 = Math.cos(a2), s3 = Math.sin(a3), c3 = Math.cos(a3);
        const pt = -0.9 * r, pnn = 0.9 * r + sl, y = f.y, dt = pt + L2 * s2, dn = pnn + L2 * c2;
        const c0 = cs[1 + fi];
        at(c0[0], pt, pnn - L1, y); // el nudillo
        at(c0[1], pt, pnn - L1 * 0.5, y);
        at(c0[2], pt, pnn, y); // la arista
        at(c0[3], pt + 0.5 * L2 * s2, pnn + 0.5 * L2 * c2, y);
        at(c0[4], dt, dn, y);
        at(c0[5], dt + 0.5 * L3 * s3, dn + 0.5 * L3 * c3, y);
        at(c0[6], dt + 0.85 * L3 * s3, dn + 0.85 * L3 * c3, y);
        at(c0[7], dt + L3 * s3, dn + L3 * c3, y); // la yema
        kt += pt / 4; kn += (pnn - L1) / 4; ky += y / 4;
        curR = r;
        fillTube(tubes[1 + fi], c0, UP, fingRad, null);
      }
      // la palma y la muñeca: de los nudillos, metiéndose en el armario por detrás de la puerta
      at(K, kt - 0.0035, kn - 0.004, ky);
      dp.copy(tA).multiplyScalar(0.3).addScaledVector(nA, -0.95).normalize();
      pn.copy(tA).addScaledVector(dp, -tA.dot(dp)).normalize(); // hacia donde mira la palma (al canto)
      palmA = 1; palmB = 1;
      const pc = cs[0];
      for (let i = 0; i < PALM.length; i++) {
        const d = PALM[i][0];
        pc[i].copy(K).addScaledVector(dp, d);
        if (d > 0.12) pc[i].addScaledVector(tA, (d - 0.12) * 0.35); // (el antebrazo se va hacia dentro)
      }
      pc[0].copy(K).addScaledVector(nA, 0.006); // (la punta de la palma, metida entre los dedos)
      fillTube(tubes[0], pc, UP, palmRad, null);
      // el pulgar: por dentro de la puerta, apretando su cara de dentro
      const tc = cs[cs.length - 1], th = -thick - 0.0058 + sl, rel = (1 - c) * 0.02;
      tc[0].copy(K).addScaledVector(dp, 0.045).addScaledVector(pn, 0.004).addScaledVector(UP, 0.016);
      at(tc[1], 0.012, -0.05 + sl - rel * 0.5, ky + 0.03);
      at(tc[2], 0.018, th - 0.007 - rel, ky + 0.032);
      at(tc[3], 0.025, th - rel, ky + 0.032);
      at(tc[4], 0.038, th - rel * 0.5 + 0.0012, ky + 0.03);
      fillTube(tubes[tubes.length - 1], tc, UP, thumbRad, null);
    },
  };
}

// Rellena el tubo: c[i] centros de los anillos, rad(i, s, cos, sen) radio, off(i, s) desplazamiento a
// lo largo (el borde roto de la manga); ref: con qué eje empiezan los marcos (la costura no gira);
// tube.base: su primer vértice (varios tubos en una malla)
const _t = V(), _e1 = V(), _f1 = V();
function fillTube(tube, c, ref, rad, off) {
  const { rings, sides, pos, nor } = tube, Pa = pos.array, Na = nor.array, base = tube.base || 0;
  for (let i = 0; i < rings; i++) {
    _t.subVectors(c[Math.min(rings - 1, i + 1)], c[Math.max(0, i - 1)]);
    if (_t.lengthSq() < 1e-12) _t.copy(ref).cross(UP);
    _t.normalize();
    if (i === 0) _e1.copy(ref);
    _e1.addScaledVector(_t, -_e1.dot(_t)); // (transporte paralelo: el marco del anillo anterior, enderezado)
    if (_e1.lengthSq() < 1e-10) _e1.crossVectors(_t, UP);
    _e1.normalize();
    _f1.crossVectors(_t, _e1);
    for (let s = 0; s <= sides; s++) {
      const th = (s / sides) * Math.PI * 2, co = Math.cos(th), si = Math.sin(th);
      const r = rad(i, s, co, si), o = off ? off(i, s) : 0;
      const nx = _e1.x * co + _f1.x * si, ny = _e1.y * co + _f1.y * si, nz = _e1.z * co + _f1.z * si;
      const k = (base + i * (sides + 1) + s) * 3;
      Pa[k] = c[i].x + nx * r + _t.x * o;
      Pa[k + 1] = c[i].y + ny * r + _t.y * o;
      Pa[k + 2] = c[i].z + nz * r + _t.z * o;
      Na[k] = nx; Na[k + 1] = ny; Na[k + 2] = nz;
    }
  }
  pos.needsUpdate = true;
  nor.needsUpdate = true;
}

// La manga del vestido de comunión: algodón blanco de hace veinte años, sucio de yeso y de humedad
function sleeveMaterial() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d');
  const rnd = mulberry32(19);
  x.fillStyle = '#cdc5b3';
  x.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) { x.fillStyle = `rgba(80,70,52,${0.05 + 0.05 * rnd()})`; x.fillRect(0, y, 256, 1); } // la trama
  for (let i = 0; i < 256; i += 2) { x.fillStyle = `rgba(255,250,236,${0.03 + 0.05 * rnd()})`; x.fillRect(i, 0, 1, 256); }
  for (let i = 0; i < 22; i++) { // manchas: humedad (pardas, con cerco) y yeso
    const px = rnd() * 256, py = rnd() * 256, r = 8 + 40 * rnd();
    for (const [dx, dy] of [[0, 0], [256, 0], [-256, 0], [0, 256], [0, -256]]) {
      const gr = x.createRadialGradient(px + dx, py + dy, 0, px + dx, py + dy, r);
      const a = 0.08 + 0.18 * rnd();
      gr.addColorStop(0, `rgba(105,82,52,${a * 0.6})`);
      gr.addColorStop(0.8, `rgba(95,72,45,${a})`);
      gr.addColorStop(1, 'rgba(95,72,45,0)');
      x.fillStyle = gr;
      x.fillRect(px + dx - r, py + dy - r, r * 2, r * 2);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ name: 'deadSleeve', map: t, vertexColors: true, roughness: 0.94, side: THREE.DoubleSide });
}

function mulberry32(a) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
