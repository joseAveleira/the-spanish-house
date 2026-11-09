// El dormitorio donde se veló a la abuela: camas, muñeca, rosario, mesilla (cajón con
// cerillas, vela, despertador, gafas), armario, cómoda (cajones, foto, Virgen, quinqué, velas,
// espejo tapado), mecedora, palanganero, baúl, sillas del velatorio, calendario y pila.
import * as THREE from 'three';
import * as L from '../layout.js';
import * as P from '../props.js';
import { Flame } from '../fx.js';
import { findByName, replaceMaterial, headboardSign, bedSupportHeight } from '../models.js';
import { Drawer, HingeDoor, RockerPush, Doll } from '../../interaction/kinds.js';
import { DRAWER_PAPERS, linePaper, drawerFloorY } from '../decor.js';
import { GRIPS } from '../grips-data.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _tmp = new THREE.Vector3();

export function buildBedroom(H) {
  const { R, models, extra, imgs, put, block, blockObj, blockers, support, supports, addI, grabbable, grabbableBase, grabCbs, dynRoot, staticRoot, audio, markShadowsNear, anchorWorld, state } = H;
  const { mats } = R;
  // Camas: primero medimos el modelo
  const bedModel = models.old_bed_frame;
  const headSign = headboardSign(bedModel);
  const supportH = Math.max(0.3, Math.min(0.55, bedSupportHeight(bedModel)));
  const bedRy = headSign > 0 ? Math.PI / 2 : -Math.PI / 2;
  const bedX = L.BED.x1 - 1.0 - 0.03;
  for (const z of [L.BED1_Z, L.BED2_Z]) {
    const b = put(bedModel.clone(), bedX, 0, z, bedRy);
    blockObj(b, 0.02);
  }
  const made = P.madeBed(R, { baseY: supportH });
  let bedTopY = made.topY;
  if (extra.bedspread) {
    const bs = extra.bedspread;
    replaceMaterial(bs, /crochet|bedspread/i, () => mats.crochet);
    replaceMaterial(bs, /sheet/i, () => mats.sheet);
    replaceMaterial(bs, /mattress/i, () => mats.ticking);
    put(bs, bedX, 0, L.BED1_Z);
    const hit = new THREE.Raycaster(V(bedX + 0.38, 2, L.BED1_Z + 0.03), V(0, -1, 0)).intersectObject(bs, true)[0];
    if (hit) bedTopY = hit.point.y;
  } else put(made.group, bedX, 0, L.BED1_Z);
  put(P.rolledMattressBed(R, { baseY: supportH }), bedX, 0, L.BED2_Z);
  supports.push({ x0: bedX - 0.95, x1: bedX + 0.95, z0: L.BED1_Z - 0.44, z1: L.BED1_Z + 0.44, y: bedTopY });
  supports.push({ x0: bedX - 0.95, x1: bedX + 0.95, z0: L.BED2_Z - 0.44, z1: L.BED2_Z + 0.44, y: supportH + 0.02 });

  // Muñeca sentada en la cama, mirando a la puerta (se puede coger; y se queda como la dejes:
  // sentada, boca arriba o boca abajo — kinds/doll.js — que es lo que importa en rosary.js)
  let doll;
  if (extra.doll) {
    const root = extra.doll;
    const head = findByName(root, /doll_head/) || new THREE.Group();
    head.userData.dynamic = true;
    doll = { group: root, head, headBaseY: head.rotation.y };
    root.rotation.order = 'YXZ';
    put(root, bedX + 0.4, bedTopY - 0.005, L.BED1_Z + 0.03, -Math.PI / 2, dynRoot);
    root.rotation.x = -0.015; // el torso ya viene recostado 7° desde Blender
  } else {
    doll = P.flamencaDoll(R);
    doll.group.rotation.order = 'YXZ';
    put(doll.group, bedX + 0.36, bedTopY - 0.01, L.BED1_Z + 0.03, -Math.PI / 2, dynRoot);
    doll.group.rotation.x = -0.16;
  }
  doll.group.userData.dynamic = true;
  const dollItem = addI(new Doll({
    id: 'doll', object: doll.group, label: 'coger la muñeca', radius: 0.14, sound: 'wood', grips: extra.doll ? GRIPS.doll : GRIPS.dollFallback,
    ...grabbableBase, ...grabCbs(doll.group), sitTilt: doll.group.rotation.x,
  }));
  doll.home = { pos: doll.group.position.clone(), quat: doll.group.quaternion.clone() }; // su sitio (vuelve sola: rosary.js)

  // Crucifijo sobre la mesilla
  put(P.crucifix(R, extra.corpus), L.BED.x1 - 0.004, 1.74, L.NIGHTSTAND.z, -Math.PI / 2);
  // Rosario colgado del barrote del cabecero
  const rosary = put(P.rosary(R), L.BED.x1 - 0.07, 1.02, L.BED1_Z + 0.43, Math.PI / 2, dynRoot);
  const rosaryItem = grabbable('rosary', rosary, { label: 'coger el rosario', radius: 0.12, upright: 'flat', sound: 'paper', grips: GRIPS.rosary });

  // Mesilla con cajón (dentro, una caja de cerillas), vela, despertador y gafas
  const ns = put(models.painted_wooden_nightstand.clone(), L.NIGHTSTAND.x, 0, L.NIGHTSTAND.z, -Math.PI / 2);
  blockObj(ns, 0.02);
  const nsTop = 0.616;
  support(ns, nsTop);
  const nsDrawerNode = findByName(ns, /drawer/i);
  let matchItem = null;
  if (nsDrawerNode) {
    nsDrawerNode.userData.dynamic = true;
    const box = new THREE.Box3();
    nsDrawerNode.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
    const floorY = drawerFloorY(nsDrawerNode, box);
    const np = DRAWER_PAPERS['drawer-nightstand'];
    linePaper(nsDrawerNode, box, imgs[np.file], { kind: np.kind, seed: 41, floorY }); // forrado con un periódico viejo
    const mb = P.matchbox(R);
    mb.position.set((box.min.x + box.max.x) / 2 + 0.04, floorY != null ? floorY + 0.003 : box.min.y + 0.012, (box.min.z + box.max.z) / 2 - 0.03);
    mb.rotation.y = 0.3;
    nsDrawerNode.add(mb);
    matchItem = grabbable('matchbox', mb, { label: 'coger las cerillas', radius: 0.08, sound: 'paper', grips: GRIPS.matchbox });
    matchItem.enabled = false;
    addI(new Drawer({ id: 'drawer-nightstand', node: nsDrawerNode, max: 0.2, audio, grips: GRIPS.drawerNightstand, onChange: (open) => { if (matchItem.object.parent === nsDrawerNode) matchItem.enabled = open; } }));
  }
  const cs = P.brassCandlestick(R);
  put(cs.group, L.NIGHTSTAND.x + 0.07, nsTop, L.NIGHTSTAND.z - 0.1);
  const candleFlame = new Flame({ seed: 3, glowSize: 0.26 });
  candleFlame.group.position.copy(anchorWorld(cs.anchor));
  dynRoot.add(candleFlame.group);
  put(P.doily(R, 0.17), L.NIGHTSTAND.x, nsTop + 0.0004, L.NIGHTSTAND.z, 0);
  const alarm = put(models.alarm_clock_01.clone(), L.NIGHTSTAND.x - 0.02, nsTop, L.NIGHTSTAND.z + 0.13, -Math.PI / 2 - 0.25, dynRoot);
  const secondHand = findByName(alarm, /second_hand/i);
  const minuteHand = findByName(alarm, /minute_hand/i);
  const hourHand = findByName(alarm, /houd_hand|hour/i);
  const handBase = new Map([[secondHand, secondHand?.quaternion.clone()], [minuteHand, minuteHand?.quaternion.clone()], [hourHand, hourHand?.quaternion.clone()]]);
  const zAxis = V(0, 0, 1), _q = new THREE.Quaternion();
  const setHand = (h, frac) => { if (h) h.quaternion.copy(handBase.get(h)).premultiply(_q.setFromAxisAngle(zAxis, -frac * Math.PI * 2)); };
  grabbable('alarm', alarm, { label: 'coger el despertador', radius: 0.1, sound: 'metal', grips: GRIPS.alarm });
  const specs = put(models.round_spectacles.clone(), L.NIGHTSTAND.x - 0.12, nsTop + 0.006, L.NIGHTSTAND.z - 0.04, 2.3, dynRoot);
  grabbable('spectacles', specs, { label: 'coger las gafas', radius: 0.08, sound: 'glass', grips: GRIPS.spectacles });

  // Armario con las puertas de arriba practicables y maletas encima
  const wardrobe = models.GothicCabinet_01.clone();
  wardrobe.scale.set(0.9, 0.9, 0.65);
  put(wardrobe, 2.675, 0, L.BED.z0 + 0.46 * 0.65 + 0.017, 0); // separado del rodapié
  for (const d of ['door1', 'door3', 'door4']) { const n = findByName(wardrobe, new RegExp(d)); if (n) n.quaternion.identity(); }
  const wardrobeBox = blockObj(wardrobe, 0.0);
  wardrobe.userData.blocker = blockers[blockers.length - 1]; // (con una puerta de arriba abierta, wardrobe.js le pone cajas huecas para las manos)
  support(wardrobe, wardrobeBox.max.y);
  const wardrobeDoors = [];
  // (las dos cerradas: hasta la llave las sujetan desde dentro, wardrobe.js)
  for (const [name, side, init] of [['door1', -1, 0], ['door2', 1, 0]]) {
    const node = findByName(wardrobe, new RegExp(name));
    if (!node) continue;
    node.quaternion.identity();
    node.rotation.y = init;
    node.userData.dynamic = true;
    const box = new THREE.Box3();
    node.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
    const freeX = side > 0 ? box.min.x : box.max.x;
    const handle = new THREE.Object3D();
    handle.position.set(freeX + (side > 0 ? 0.08 : -0.08), (box.min.y + box.max.y) / 2, box.max.z + 0.02);
    const edge = new THREE.Object3D();
    edge.position.set(freeX, (box.min.y + box.max.y) / 2, box.max.z);
    node.add(handle, edge);
    wardrobeDoors.push(addI(new HingeDoor({
      id: 'wardrobe-' + name, pivot: node, handle, edge, min: side > 0 ? 0 : -1.7, max: side > 0 ? 1.7 : 0, audio,
      label: 'abrir el armario', onMove: () => markShadowsNear(handle.getWorldPosition(_tmp), 3), grips: GRIPS.wardrobeDoor(freeX, side, (box.min.z + box.max.z) / 2),
      pushable: true, leafAngle: side > 0 ? Math.PI : 0, pushY: [box.min.y, box.max.y],
    })));
  }
  const cases = models.vintage_suitcase.clone();
  cases.rotation.x = Math.PI / 2;
  cases.scale.setScalar(0.9);
  cases.position.set(2.675, 2.36 * 0.9 + 0.11 * 0.9 + 0.004, L.BED.z0 + 0.06);
  staticRoot.add(cases);

  // Rueca en el rincón
  blockObj(put(models.spinning_wheel_01.clone(), 1.33, 0, L.BED.z0 + 0.30, Math.PI / 2), 0.05); // (una pata se metía en el rodapié)

  // Cómoda: tres cajones (en el de arriba, una foto), la Virgen bajo fanal,
  // dos velas apagadas que puedes encender, quinqué y espejo tapado
  const commode = models.GothicCommode_01.clone();
  commode.scale.setScalar(0.8);
  put(commode, 1.85, 0, L.BED.z1 - 0.29 * 0.8 - 0.017, Math.PI); // separada del rodapié
  blockObj(commode, 0.0);
  const cTop = 1.212 * 0.8;
  support(commode, cTop);
  let photoItem = null;
  for (const name of ['door01', 'door02', 'door03']) {
    const node = findByName(commode, new RegExp(name));
    if (!node) continue;
    node.userData.dynamic = true;
    let item = null;
    if (name === 'door01') {
      const box = new THREE.Box3();
      node.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
      const floorY = drawerFloorY(node, box);
      const cp = DRAWER_PAPERS['drawer-commode-door01'];
      linePaper(node, box, imgs[cp.file], { kind: cp.kind, seed: 43, floorY }); // la foto, encima de un pliego de ánimas
      const ph = P.loosePhoto(mats.photo);
      ph.position.set((box.min.x + box.max.x) / 2 - 0.08, floorY != null ? floorY + 0.004 : box.min.y + 0.03, (box.min.z + box.max.z) / 2 - 0.02);
      ph.scale.setScalar(1 / 0.8);
      ph.rotation.y = -0.25;
      node.add(ph);
      photoItem = item = grabbable('photo', ph, { label: 'coger la foto', radius: 0.09, upright: 'flat', sound: 'paper', grips: GRIPS.photo });
      item.enabled = false;
    }
    addI(new Drawer({ id: 'drawer-commode-' + name, node, max: 0.24, audio, grips: name === 'door01' ? GRIPS.drawerCommodeTop : GRIPS.drawerCommode, onChange: (open) => { if (item && item.object.parent === node) item.enabled = open; } }));
  }
  put(P.doily(R, 0.158), 1.72, cTop + 0.0004, L.BED.z1 - 0.228, 0); // (asoma bajo la peana; algo hacia la pared, para no tapar la silueta del rosario)
  // (de cara a la pared: la abuela la dejó así, castigada; ver house/virgin.js)
  const virgin = put(P.virginDome(R, extra.virgin), 1.72, cTop, L.BED.z1 - 0.24);
  virgin.userData.dynamic = true; // (todo el fanal fuera de los lotes: al saltar va con su peana y sus flores)
  const lamp = put(models.vintage_oil_lamp.clone(), 2.2, cTop, L.BED.z1 - 0.2, 0, dynRoot);
  const lampFlameMesh = findByName(lamp, /flame/i);
  if (lampFlameMesh) lampFlameMesh.visible = false;
  grabbable('oil-lamp', lamp, { label: 'coger el quinqué', radius: 0.12, sound: 'glass', grips: GRIPS.oilLamp });
  const card = P.memorialCard(R);
  card.rotation.order = 'YXZ';
  put(card, 1.56, cTop + 0.064, L.BED.z1 - 0.42, Math.PI, dynRoot);
  card.rotation.x = -0.28;
  grabbable('card', card, { label: 'coger el recordatorio', radius: 0.08, upright: 'flat', sound: 'paper', grips: GRIPS.card });
  // velas de la cómoda (apagadas al empezar; comparten una luz)
  const commodeCandles = [1.46, 1.98].map((x, i) => {
    const c = P.brassCandlestick(R);
    c.group.scale.setScalar(0.78);
    put(c.group, x, cTop, L.BED.z1 - 0.22);
    const f = new Flame({ seed: 40 + i, glowSize: 0.2 });
    f.group.position.copy(anchorWorld(c.anchor));
    f.visible = false;
    dynRoot.add(f.group);
    return { flame: f, lit: false, pos: f.group.position };
  });
  const mirror = put(models.ornate_mirror_01.clone(), 1.85, 1.66, L.BED.z1, Math.PI);
  if (extra.mirror_cloth) {
    replaceMaterial(extra.mirror_cloth, /mourning|cloth/i, () => mats.mourning);
    put(extra.mirror_cloth, 1.85, 1.66, L.BED.z1, Math.PI);
  } else put(P.mirrorCloth(R, { w: 0.6, h: 0.9 }), 1.85, 1.6, L.BED.z1 - 0.002, Math.PI);

  // Mecedora (se mece sola, o la meces tú). Rueda sobre sus patines: rockTo(ángulo) la inclina y
  // la coloca de modo que el punto de los patines que toca el suelo esté en el suelo y no resbale
  const rockerModel = models.Rockingchair_01.clone();
  const rockPivot = new THREE.Group();
  rockPivot.rotation.order = 'YXZ';
  rockPivot.rotation.y = ROCK_YAW;
  rockerModel.position.set(0, -1.0, 0);
  rockPivot.add(rockerModel);
  rockPivot.userData.dynamic = true;
  dynRoot.add(rockPivot);
  blockers.push({ x0: 2.46, x1: 3.14, z0: -3.47, z1: -2.67, y1: 1.0, noHand: true }); // la mano entra entre los barrotes: se coge el respaldo
  const rockHandle = new THREE.Object3D();
  rockHandle.position.set(0, 0.05, -0.27);
  rockPivot.add(rockHandle);
  const rockTo = rockerRoller(rockPivot, rockerModel.position.y);
  rockTo(0);

  // Palanganero, jarra, barreño, orinal, zapatillas, alfombra
  const ws = put(P.washstand(R, { towel: !extra.towel }), 4.6, 0, -2.9);
  if (extra.towel) put(extra.towel, 4.6, 0, -2.9);
  blockObj(ws, 0.03);
  supports.push({ x0: 4.42, x1: 4.78, z0: -3.08, z1: -2.72, y: 0.8 });
  supports.push({ x0: 4.46, x1: 4.74, z0: -3.04, z1: -2.76, y: 0.266 });
  const jug = put(models.jug_01.clone(), 4.6, 0.266, -2.9, 0.6, dynRoot);
  grabbable('jug', jug, { label: 'coger la jarra', radius: 0.1, sound: 'glass', grips: GRIPS.jug });
  put(P.zincTub(R), 3.92, 0, -2.84);
  block(3.62, -3.14, 4.22, -2.54, 0.25);
  const pot = put(P.chamberPot(R), 3.62, 0, L.BED1_Z - 0.2, 0, dynRoot);
  grabbable('chamber-pot', pot, { label: 'coger el orinal', radius: 0.1, sound: 'glass', grips: GRIPS.chamberPot });
  put(P.slippers(R), 3.58, 0, L.BED1_Z - 0.66, 0);
  { // la jarapa, ante la puerta pero fuera de su barrido, algo torcida; lo que cae encima se posa en ella
    const [rx, rz, m] = [2.25, -5.0, 0.03], S = P.RUG_SIZE;
    put(P.ragRug(R), rx, 0, rz, -0.035);
    supports.push({ x0: rx - S.l / 2 + m, x1: rx + S.l / 2 - m, z0: rz - S.w / 2 + m, z1: rz + S.w / 2 - m, y: S.top });
  }

  // Baúl a los pies de la cama 1
  const tr = put(P.trunk(R), 2.73, 0, L.BED1_Z - 0.02, Math.PI / 2);
  blockObj(tr, 0.0);
  support(tr);

  // Sillas del velatorio
  if (extra.shawl) put(extra.shawl, 0.98, 0, -6.35, Math.PI / 2);
  for (const [x, z, ry] of [[0.98, -6.35, Math.PI / 2], [0.98, -3.3, Math.PI / 2], [3.88, -7.2, 0]]) {
    const ch = put(P.rushChair(R), x, 0, z, ry);
    blockObj(ch, 0.02);
    support(ch, 0.46, -0.04);
  }

  // Alféizar
  supports.push({ x0: L.WINDOW.x0 - 0.03, x1: L.WINDOW.x1 + 0.03, z0: L.BED.z1, z1: L.BED.z1 + L.EXT_T, y: L.WINDOW.y0 + 0.035 });

  // Calendario y pila de agua bendita
  put(P.calendar(R), L.BED.x0 + 0.003, 1.52, -6.95, Math.PI / 2);
  put(P.holyWaterFont(R, imgs.corazon_maria), L.BED.x0 + 0.001, 1.32, -4.28, Math.PI / 2); // pila de agua bendita junto a la puerta

  // la mecedora se empuja cogiendo el respaldo
  addI(new RockerPush({ id: 'rocker', handle: rockHandle, state, forward: V(Math.sin(ROCK_YAW), 0, Math.cos(ROCK_YAW)), grips: GRIPS.rocker }));

  // agujas del despertador (el tic-tac va con él)
  const tickAlarm = (t) => {
    const sec = Math.floor(t);
    setHand(secondHand, (sec % 60) / 60);
    setHand(minuteHand, ((t / 60 + 34) % 60) / 60);
    setHand(hourHand, ((t / 3600 + 3.4) % 12) / 12);
  };
  return { bedX, bedTopY, doll, dollItem, rosaryItem, matchItem, photoItem, candleFlame, alarm, tickAlarm, wardrobeDoors, cTop, commodeCandles, mirror, rockPivot, rockTo, virgin, wardrobe, wardrobeBox };
}

// La mecedora: dónde está en reposo (adelantada para que, al mecerse hacia atrás, no dé en la pared
// ni en la cómoda) y hacia dónde mira
const ROCK_AT = { x: 2.784, z: -3.092 };
const ROCK_YAW = 2.5;
// Perfil de los patines (Poly Haven Rockingchair_01, en ejes del modelo: z de atrás a delante, y
// el punto más bajo de la malla), medido con rayos verticales sobre los triángulos
const ROCKER_PROFILE = [
  [-0.34, 0.2986], [-0.30, 0.2503], [-0.26, 0.2160], [-0.22, 0.1888], [-0.18, 0.1677], [-0.14, 0.1511],
  [-0.10, 0.1375], [-0.06, 0.1270], [-0.02, 0.1188], [0.02, 0.1113], [0.06, 0.1077], [0.10, 0.1041],
  [0.14, 0.1017], [0.18, 0.1017], [0.22, 0.1016], [0.26, 0.1045], [0.30, 0.1078], [0.34, 0.1136],
  [0.38, 0.1203], [0.42, 0.1303], [0.46, 0.1423],
];

// Rodar sin resbalar: para un ángulo, el punto del perfil más bajo es el que toca el suelo; se
// sube o baja el pivote para que quede en y = 0 y se avanza lo que mide el patín entre ese punto
// y el de reposo (el que tocaba con la silla quieta)
function rockerRoller(pivot, modelY) {
  const prof = ROCKER_PROFILE.map(([z, y]) => [z, y + modelY]); // en ejes del pivote
  const arc = [0];
  for (let i = 1; i < prof.length; i++) arc.push(arc[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const hit = [0, 0]; // (se reutiliza: rockTo corre cada fotograma)
  const contact = (c, s) => {
    let k = 0, low = Infinity;
    for (let i = 0; i < prof.length; i++) { const y = prof[i][1] * c - prof[i][0] * s; if (y < low) { low = y; k = i; } }
    hit[0] = k; hit[1] = low;
    return hit;
  };
  const k0 = contact(1, 0)[0];
  const fx = Math.sin(ROCK_YAW), fz = Math.cos(ROCK_YAW);
  return (a) => {
    const c = Math.cos(a), s = Math.sin(a);
    const [k, low] = contact(c, s);
    const zNow = prof[k][1] * s + prof[k][0] * c; // dónde queda ahora ese punto, respecto al pivote
    const d = arc[k] - arc[k0] + prof[k0][0] - zNow;
    pivot.position.set(ROCK_AT.x + fx * d, -low, ROCK_AT.z + fz * d);
    pivot.rotation.x = a;
  };
}
