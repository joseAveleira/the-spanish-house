// Baño tras la puerta A (layout.BATH): azulejo viejo, lavabo de porcelana con un
// ratón atrapado, retrete de cisterna alta, llave inglesa oxidada sobre la tapa, un
// cubo de zinc y una ratonera en el rodapié. Sin luces propias: solo se ve con la vela.
// Cuando ya sabes que la escopeta está encadenada, la cisterna llama: se rellena sola, da un
// golpe en la tubería y la llave tiembla en la tapa (la llamada de la llave, más abajo).
//
// Modelos de Blender (tools/blender/bath, tools/blender/mouse) con respaldo procedural
// si falta alguno. El lavabo usa la forma analítica de basin.js para el ratón, sus
// caídas y los choques de manos y llave.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as L from '../layout.js';
import { TUNING } from '../../tuning.js';
import { CFG } from '../../config.js';
import { Basin, BASIN } from '../basin.js';
import { Mouse } from '../../entities/mouse.js';
import { Wrench, Grabbable } from '../../interaction/kinds.js';
import { installBathSfx } from '../../audio/bathsfx.js';
import { boxGeometry, mesh } from '../geometry.js';
import { brokenMirror, mirrorShard, shelf, dirtyGlass, usedSoap, soapDish, safetyRazor, bladeBox, looseBlade, shavingBrush, aftershaveFlask, shavingStick, nickPapers, brokenComb, zincBucket, mouseHole } from '../bathprops.js';
import { mulberry32 } from '../../lib/noise.js';
import { GRIPS } from '../grips-data.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const _h = new THREE.Vector3(), _c = new THREE.Vector3(), _p0 = new THREE.Vector3(), _box = new THREE.Box3();
const _q = new THREE.Quaternion(), _q0 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), AXZ = new THREE.Vector3(0, 0, 1); // (AXZ: el eje largo de la llave)
const TAU = Math.PI * 2;
const between = ([a, b]) => a + Math.random() * (b - a);

async function loadGLB(loader, url) { try { return await loader.loadAsync(url); } catch (e) { return null; } }
async function loadJSON(url) { try { const r = await fetch(url); return r.ok ? await r.json() : null; } catch (e) { return null; } }
function loadTex(url) {
  return new Promise((res) => new THREE.TextureLoader().load(url, (t) => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; res(t); }, undefined, () => res(null)));
}
// materiales del baño: poca luz rebotada (sin la vela, casi negro)
function darken(root, env = 0.25) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false;
    o.receiveShadow = true;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      m.envMapIntensity = env;
      if (m.isMeshPhysicalMaterial) m.clearcoat = 0;
    }
  });
  return root;
}

// ------------------------------------------------------------------ respaldos
const porcelainMat = () => new THREE.MeshStandardMaterial({ name: 'porcelainFallback', color: 0xe6dfcf, roughness: 0.18, envMapIntensity: 0.25 });

function proceduralSink(P = BASIN) {
  const g = new THREE.Group();
  g.name = 'bath_sink_fallback';
  const mat = porcelainMat();
  // cubeta: anillos elípticos desde el fondo a la encimera (misma fórmula que basin.js)
  const seg = 40, rings = 14, pos = [], idx = [];
  for (let j = 0; j <= rings; j++) {
    const h = (j / rings) * P.depth, ax = P.bx + P.kx * h, az = P.bz + P.kz * h;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      pos.push(Math.cos(a) * ax, P.y0 + h, P.cz + Math.sin(a) * az);
    }
  }
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i, b = a + seg + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const wall = new THREE.BufferGeometry();
  wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wall.setIndex(idx);
  wall.computeVertexNormals();
  g.add(new THREE.Mesh(wall, mat));
  const bottom = new THREE.Mesh(new THREE.CircleGeometry(1, seg), mat);
  bottom.rotation.x = -Math.PI / 2;
  bottom.scale.set(P.bx, P.bz, 1);
  bottom.position.set(0, P.y0, P.cz);
  g.add(bottom);
  const drain = new THREE.Mesh(new THREE.CircleGeometry(0.02, 16), new THREE.MeshStandardMaterial({ color: 0x1a1612, roughness: 0.6 }));
  drain.rotation.x = -Math.PI / 2;
  drain.position.set(0, P.y0 + 0.001, P.cz);
  g.add(drain);
  // encimera con el hueco de la cubeta
  const O = P.outer, sh = new THREE.Shape();
  sh.moveTo(O.x0, -O.z1); sh.lineTo(O.x1, -O.z1); sh.lineTo(O.x1, -O.z0); sh.lineTo(O.x0, -O.z0); sh.lineTo(O.x0, -O.z1);
  const hole = new THREE.Path();
  hole.absellipse(0, -P.cz, P.bx + P.kx * P.depth, P.bz + P.kz * P.depth, 0, Math.PI * 2, true);
  sh.holes.push(hole);
  const deck = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false, curveSegments: 32 }), mat);
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = O.y1 - 0.03;
  g.add(deck);
  // faldón y pie
  for (const [w, d, x, z] of [[O.x1 - O.x0, 0.01, 0, O.z1], [O.x1 - O.x0, 0.01, 0, O.z0], [0.01, O.z1 - O.z0, O.x0, 0.005], [0.01, O.z1 - O.z0, O.x1, 0.005]]) {
    g.add(mesh(new THREE.BoxGeometry(w, O.y1 - O.y0 - 0.03, d), mat, x, (O.y0 + O.y1 - 0.03) / 2, z));
  }
  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, P.pedestal.y1, 20), mat);
  ped.position.set(0, P.pedestal.y1 / 2, P.cz);
  g.add(ped);
  // grifos sencillos
  const brass = new THREE.MeshStandardMaterial({ color: 0x8a7a55, metalness: 0.8, roughness: 0.45 });
  for (const x of [-0.1, 0.1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.08, 10), brass, x, O.y1 + 0.04, -0.165));
    g.add(mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 8), brass, x, O.y1 + 0.075, -0.125, { rx: Math.PI / 2 }));
  }
  return g;
}

function proceduralToilet() {
  const g = new THREE.Group();
  g.name = 'bath_toilet_fallback';
  const mat = porcelainMat(), wood = new THREE.MeshStandardMaterial({ color: 0x3a2618, roughness: 0.6 });
  g.add(mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.38, 20), mat, 0, 0.19, 0.3));
  g.add(mesh(boxGeometry(0.38, 0.03, 0.46), wood, 0, 0.405, 0.3));
  g.add(mesh(boxGeometry(0.42, 0.2, 0.2), new THREE.MeshStandardMaterial({ color: 0xcfc6ae, roughness: 0.7 }), 0, 1.92, 0.1));
  g.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 8), new THREE.MeshStandardMaterial({ color: 0x5a5a55, metalness: 0.6, roughness: 0.5 }), 0, 1.1, 0.07));
  return g;
}

function proceduralWrench() {
  const g = new THREE.Group();
  g.name = 'wrench_fallback';
  const rust = new THREE.MeshStandardMaterial({ color: 0x6a3a1c, roughness: 0.85, metalness: 0.4 });
  g.add(mesh(boxGeometry(0.012, 0.02, 0.2), rust, 0, 0, -0.03));
  g.add(mesh(boxGeometry(0.016, 0.05, 0.035), rust, 0, 0.01, -0.15));
  g.add(mesh(boxGeometry(0.016, 0.018, 0.04), rust, 0, 0.04, -0.17));
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 10), rust, 0, -0.008, -0.12, { rx: Math.PI / 2 }));
  return g;
}

// ------------------------------------------------------------------ montaje
export async function buildBathroom(H) {
  const { manager, staticRoot, dynRoot, put, addI, blockers, supports, audio, bus, door, grabbableBase, grabCbs } = H;
  const loader = new GLTFLoader(manager);
  const [sinkG, toiletG, wrenchG, mouseG, meta, furMask] = await Promise.all([
    loadGLB(loader, 'assets/blender/bath_sink.glb'),
    loadGLB(loader, 'assets/blender/bath_toilet.glb'),
    loadGLB(loader, 'assets/blender/wrench.glb'),
    loadGLB(loader, 'assets/blender/mouse.glb'),
    loadJSON('assets/blender/bath_props.meta.json'),
    loadTex('assets/blender/mouse_fur.png'),
  ]);
  const bath = installBathSfx(audio);
  const B = L.BATH, zMid = (B.z0 + B.z1) / 2;

  // ---- lavabo contra la pared oeste, frente a la puerta (su +Z local mira a +X)
  const sink = new THREE.Group();
  sink.name = 'bath-sink';
  sink.add(darken(sinkG ? sinkG.scene : proceduralSink(), 0.22));
  put(sink, B.x0 + 0.215 + 0.003, 0, zMid, Math.PI / 2);
  const basin = new Basin(sink);
  const toWorldRect = (x0, z0, x1, z1) => {
    const a = basin.toWorld(V(x0, 0, z0)), b = basin.toWorld(V(x1, 0, z1));
    return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), z0: Math.min(a.z, b.z), z1: Math.max(a.z, b.z) };
  };
  const O = BASIN.outer, rimX = BASIN.bx + BASIN.kx * BASIN.depth, rimZ = BASIN.bz + BASIN.kz * BASIN.depth;
  const sinkRect = toWorldRect(O.x0, O.z0, O.x1, O.z1);
  blockers.push({ ...sinkRect, y1: O.y1, noHand: true }); // no se atraviesa andando; las manos, por la cubeta
  for (const [x0, z0, x1, z1] of [[O.x0, O.z0, O.x1, BASIN.cz - rimZ], [O.x0, BASIN.cz + rimZ, O.x1, O.z1], [O.x0, O.z0, -rimX, O.z1], [rimX, O.z0, O.x1, O.z1]]) {
    supports.push({ ...toWorldRect(x0, z0, x1, z1), y: O.y1 }); // encimera alrededor del hueco
  }
  supports.push({ ...toWorldRect(-BASIN.bx * 0.7, BASIN.cz - BASIN.bz * 0.7, BASIN.bx * 0.7, BASIN.cz + BASIN.bz * 0.7), y: BASIN.y0 }); // fondo

  // ---- retrete con cisterna alta, contra la pared norte
  const lidY = meta?.bath_toilet?.lid_top_y ?? 0.42;
  const toilet = darken(toiletG ? toiletG.scene : proceduralToilet(), 0.22);
  const tx = -1.62;
  put(toilet, tx, 0, B.z0 + 0.004, 0);
  const tBox = { x0: tx - 0.2, x1: tx + 0.2, z0: B.z0, z1: B.z0 + 0.56, y1: lidY };
  blockers.push({ ...tBox });
  const lidRect = { x0: tx - 0.16, x1: tx + 0.16, z0: B.z0 + 0.18, z1: B.z0 + 0.54, y: lidY };
  supports.push(lidRect);
  // la cadena de tirar se mece con el golpe de la cisterna (la llamada de la llave, abajo): fuera de los lotes
  const chainNode = toilet.getObjectByName('toilet_chain');
  if (chainNode) chainNode.userData.dynamic = true;

  // ---- cubo de zinc en el rincón
  const bucket = zincBucket();
  put(bucket, B.x1 - 0.2, 0, B.z0 + 0.2, 0.4);
  blockers.push({ x0: B.x1 - 0.35, x1: B.x1 - 0.05, z0: B.z0 + 0.05, z1: B.z0 + 0.35, y1: 0.25 });

  // ---- repisa de loza, espejo roto colgado de un clavo y lo de encima (bathprops.js)
  const SHELF_Y = 1.13; // a la altura de la vela en la mano: se le ve la cara de arriba
  // huellas en la repisa (x desde la pared, z desde zMid): si se mueve un objeto, mover su huella
  const sh = shelf({ w: 0.5, d: 0.14, marks: [
    { x: 0.05, z: 0.19, r: 0.027, kind: 'lime' }, { x: 0.06, z: 0.172, r: 0.027, kind: 'lime', a: 0.45 }, // el vaso (y donde estuvo)
    { x: 0.046, z: -0.17, rx: 0.018, rz: 0.037, rot: 0.12, kind: 'amber' }, // frasco de masaje
    { x: 0.055, z: -0.075, r: 0.016, kind: 'soap' }, { x: 0.034, z: 0.035, r: 0.0165, kind: 'soap' }, // brocha y barra
    { x: 0.07, z: 0.1, r: 0.013, kind: 'rust' }, // la maquinilla mojada
  ] });
  put(sh.group, B.x0, SHELF_Y, zMid, 0);
  const shelfTop = SHELF_Y + sh.top;
  supports.push({ x0: B.x0, x1: B.x0 + sh.inner, z0: zMid - 0.238, z1: zMid + 0.238, y: shelfTop }); // lo que se suelta cae dentro del reborde
  const mir = brokenMirror({ w: 0.4, h: 0.52 });
  put(mir.group, B.x0 + 0.001, 1.27, zMid, Math.PI / 2);
  mir.group.updateMatrixWorld(true);
  // vaso de los dientes, al fondo de la repisa (se puede coger: más abajo)
  const glassObj = dirtyGlass();
  // trozos del espejo caídos: en la repisa (alguno montado sobre otro y uno apoyado en el
  // azulejo, boca arriba: el que da el destello de la vela) y en el suelo
  const srnd = mulberry32(31);
  const shardAt = (size, x, y, z, ry, tx = 0, tz = 0, up = null) => {
    const s = mirrorShard(srnd, size, up);
    s.rotation.set(tx, 0, tz);
    const g = new THREE.Group();
    g.add(s);
    g.rotation.y = ry;
    g.updateMatrixWorld(true);
    return put(g, x, y - new THREE.Box3().setFromObject(g).min.y, z, ry); // apoyado por su punto más bajo
  };
  mir.holesLocal.forEach((hp, i) => {
    const w = mir.group.localToWorld(hp.clone());
    shardAt(0.011 + srnd() * 0.007, B.x0 + 0.104, shelfTop, THREE.MathUtils.clamp(w.z, zMid - 0.22, zMid + 0.22), srnd() * 6, (srnd() - 0.5) * 0.3, (srnd() - 0.5) * 0.3);
    if (i === 0) put(mirrorShard(srnd, 0.016), B.x0 + 0.42, 0.003, zMid - 0.33, srnd() * 6);
  });
  shardAt(0.008, B.x0 + 0.112, shelfTop, zMid + 0.075, 2.1, 0.12, -0.1);
  const lean = shardAt(0.021, B.x0, shelfTop, zMid - 0.03, 0, 0.05, -1.08, true);
  lean.position.x += B.x0 + 0.0012 - new THREE.Box3().setFromObject(lean).min.x; // tocando el azulejo
  put(mirrorShard(srnd, 0.01), B.x0 + 0.5, 0.003, zMid - 0.12, 0.7);

  // ---- útiles de afeitar de un hombre de pueblo de los 60 (algunos se pueden coger)
  const X0 = B.x0, ST = shelfTop;
  const grab = (id, obj, label, sound, x, z, ry, grips, opts = {}) => {
    put(obj, x, opts.y ?? ST, z, ry, dynRoot);
    return addI(new Grabbable({ id, object: obj, label, sound, grips, ...grabbableBase, ...grabCbs(obj), ...opts }));
  };
  grab('glass', glassObj, 'coger el vaso', 'glass', B.x0 + 0.05, zMid + 0.19, 0.4, GRIPS.glass);
  grab('aftershave', aftershaveFlask(), 'coger el frasco', 'glass', X0 + 0.046, zMid - 0.17, Math.PI / 2 - 0.12, GRIPS.aftershave); // (más pegado, el tapón se metía en el marco)
  grab('shaving-brush', shavingBrush(), 'coger la brocha', 'wood', X0 + 0.055, zMid - 0.075, 0.3, GRIPS.shavingBrush);
  const stick = shavingStick();
  grab('shaving-stick', stick.stick, 'coger el jabón de afeitar', 'wood', X0 + 0.034, zMid + 0.035, 0.5, GRIPS.shavingStick);
  put(stick.cap, X0 + 0.104, ST, zMid + 0.05, 0.45); // (en 0,088 la maquinilla lo atravesaba)
  grab('razor', safetyRazor(), 'coger la maquinilla', 'metal', X0 + 0.084, zMid + 0.12, Math.PI / 2 + 0.18, GRIPS.razor);
  grab('blade-box', bladeBox(), 'coger las cuchillas', 'paper', X0 + 0.036, zMid + 0.11, Math.PI / 2 + 0.25, GRIPS.bladeBox);
  put(looseBlade({ wrapped: true }), X0 + 0.072, ST + 0.0004, zMid + 0.155, 1.1);
  put(looseBlade(), X0 + 0.098, ST + 0.0004, zMid - 0.02, 0.7);
  grab('comb', brokenComb(), 'coger el peine', 'paper', X0 + 0.103, zMid - 0.14, Math.PI / 2 + 0.06, GRIPS.comb, { upright: 'flat' });
  put(nickPapers({ n: 2, spread: 0.03 }), X0 + 0.1, ST, zMid + 0.03, 0);

  const dish = soapDish();
  const dishPos = basin.toWorld(V(0.222, BASIN.outer.y1, 0.03));
  put(dish.group, dishPos.x, dishPos.y, dishPos.z, Math.PI + 0.12);
  const soap = usedSoap();
  put(soap, dishPos.x + 0.004, dishPos.y + dish.floor, dishPos.z - 0.002, Math.PI + 0.32, dynRoot);
  addI(new Grabbable({ id: 'soap', object: soap, label: 'coger el jabón', sound: 'paper', grips: GRIPS.soap, ...grabbableBase, ...grabCbs(soap) }));
  // papelitos de los cortes, pegados al borde del lavabo junto a los grifos
  const np = basin.toWorld(V(-0.2, BASIN.outer.y1, -0.15));
  put(nickPapers({ seed: 73, n: 2, spread: 0.05 }), np.x, np.y, np.z, 0);

  // ---- ratonera en el rodapié de la pared sur, junto al rincón oeste
  const holeX = B.x0 + 0.3;
  put(mouseHole(), holeX, 0, B.z1 - 0.002, Math.PI); // azulejo roto, hueco oscuro y migas
  const hole = { pos: V(holeX, 0, B.z1 - 0.03), into: V(0, 0, 1) };

  // ---- llave inglesa oxidada sobre la tapa del retrete
  const wObj = darken(wrenchG ? wrenchG.scene : proceduralWrench(), 0.3);
  // (su óxido, algo más claro que la madera oscura de la tapa: con la vela se distingue de ella)
  const wMats = new Set();
  wObj.traverse((o) => { if (o.isMesh && !wMats.has(o.material)) { wMats.add(o.material); o.material.color.multiplyScalar(1.5); } });
  wObj.rotation.set(0, 0.5, Math.PI / 2); // tumbada sobre una cara
  wObj.position.set(tx + 0.02, lidY + 0.0075, B.z0 + 0.36);
  dynRoot.add(wObj);
  wObj.updateWorldMatrix(true, true);
  const wm = meta?.wrench || null;
  const headLocal = wm?.head_center ? V(...wm.head_center) : V(0, 0, -0.18);
  const wrench = addI(new Wrench({
    id: 'wrench', object: wObj, label: 'coger la llave inglesa', radius: 0.12, grips: GRIPS.wrench,
    headLocal, headRadius: Math.min(0.045, wm?.head_sphere_radius ?? 0.035), ...grabbableBase, ...grabCbs(wObj),
    porcelain: (p, r) => basin.pushSphereWorld(p, r, _w),
  }));

  // ---- el ratón
  let mouse = null, hands = () => [], player = null;
  const wrenchInfo = {
    get active() { return wrench.active; },
    get headPos() { return wrench.headPos; },
    get headVel() { return wrench.headVel; },
    get radius() { return wrench.headRadius; },
    onHit: (speed) => { const h = wrench.held; h?.haptic?.(Math.min(1, 0.4 + speed * 0.15), 60); },
  };
  if (mouseG) {
    mouse = new Mouse({
      gltf: mouseG, furMask, basin, room: B, obstacles: [tBox, { x0: B.x1 - 0.35, x1: B.x1 - 0.05, z0: B.z0 + 0.05, z1: B.z0 + 0.35, y1: 0.25 }], hole,
      audio, bus, getHands: () => hands(), getWrench: () => wrenchInfo, quality: CFG.quality,
    });
    dynRoot.add(mouse.root);
  }

  // punto al que apuntar en pantalla (golpe con la llave o acercar la mano)
  const aim = () => {
    if (!player) return null;
    if (mouse && mouse.root.visible && mouse.state !== 'hidden') {
      const m = mouse.worldPos(_v);
      const d = m.distanceTo(player.head);
      if (d < 1.8 && _w.subVectors(m, player.head).divideScalar(d).dot(player.viewDir) > Math.cos(THREE.MathUtils.degToRad(14))) return m.clone().add(V(0, 0.012, 0));
    }
    return player.head.clone().addScaledVector(player.viewDir, 0.7);
  };
  wrench.aim = aim;

  const soundSpot = basin.toWorld(V(0, BASIN.y0 + 0.03, BASIN.cz));

  // ---- la llamada de la llave inglesa (cuando ya sabes que la escopeta del despacho está encadenada)
  // La cisterna alta pierde agua: al rato la boya baja y se rellena sola, siseando y borboteando, y al
  // cerrarse da un golpe de ariete en la tubería de hierro. Con el tirón la cadena se mece (su tirador
  // de madera da en el azulejo), el ratón se calla y la llave inglesa tiembla en la tapa y se corre un
  // poco (sin salirse: ese es ya su sitio bueno). Solo si se oye: dentro, o en el pasillo o el zaguán
  // cerca de la puerta A (con la puerta cerrada, sordo: bath.occl). Una vez, y otra al cabo de unos
  // minutos mientras la escopeta siga encadenada y nadie haya cogido la llave. Si ya no está en la
  // tapa, tiembla donde esté si es la loza del lavabo (si no, solo suena la cisterna); fuera del
  // baño, nada. La primera vez, al poco, una gota en la taza. Ajustes: TUNING.bath (call*, wrench*).
  const TL = (x, y, z) => toilet.localToWorld(V(x, y, z));
  const spot = { cistern: TL(0, 1.94, 0.11), pipe: TL(0, 1.74, 0.045), chain: TL(0.312, 1.68, 0.11), bowl: TL(0, 0.22, 0.33) };
  const cm = meta?.bath_toilet?.chain;
  const CH = { L: cm ? cm.top[1] - cm.handle_center[1] : 0.764 }; // m del gancho al tirador
  CH.wall = Math.asin(Math.min(0.9, ((cm?.top[2] ?? 0.11) - (cm?.handle_radius ?? 0.016)) / CH.L)); // rad: ahí da en el azulejo
  const sw = { on: false, ax: 0, vx: 0, az: 0, vz: 0 }; // la cadena: hacia la pared (x) y de lado (z)
  const call = { state: 'idle', clock: 0, at: Infinity, calls: 0, where: null, why: null, log: [], pend: null, jig: null, home: null };
  let sys = null; // (el sistema de interacción: en pausa, nada)
  const note = (e, r) => { if (r && e) e.what.push(r.what); return r; };

  // dónde está la llave: 'lid' (en la tapa), 'sink' (en el lavabo), 'bath' (en otro sitio del baño),
  // 'away' (fuera) u 'off' (en la mano, cayendo o volviendo a su sitio)
  function wrenchWhere() {
    if (wrench.held || wrench.falling || wrench.strike || wrench.rescue || !wObj.parent) return 'off';
    _box.setFromObject(wObj);
    const c = _box.getCenter(_c), lo = _box.min.y;
    if (c.x > lidRect.x0 && c.x < lidRect.x1 && c.z > lidRect.z0 && c.z < lidRect.z1 && Math.abs(lo - lidY) < 0.02) return 'lid';
    if (c.x > sinkRect.x0 && c.x < sinkRect.x1 && c.z > sinkRect.z0 && c.z < sinkRect.z1 && lo > BASIN.y0 - 0.03 && lo < O.y1 + 0.03) return 'sink';
    if (c.x > B.x0 && c.x < B.x1 && c.z > B.z0 && c.z < B.z1) return 'bath';
    return 'away';
  }

  // dónde se oye: dentro, o en el pasillo (o el zaguán) cerca de la puerta A
  function inEarshot(h) {
    if (!h) return false;
    if (h.x > B.x0 && h.x < B.x1 + 0.02 && h.z > B.z0 && h.z < B.z1) return true;
    const C = L.CORR, Z = L.ZAGUAN;
    const hall = (h.x > B.x1 - 0.05 && h.x < C.x1 && h.z > C.z0 && h.z < C.z1) || (h.x > Z.x0 && h.x < Z.x1 && h.z > Z.z0 && h.z < Z.z1);
    return hall && Math.hypot(h.x - C.x0, h.z - L.DOOR_A.z) < TUNING.bath.callDist;
  }

  function arm() {
    if (call.state !== 'idle') return;
    call.state = 'armed';
    call.at = call.clock + TUNING.bath.callAfter;
    bath.prepareCall?.(); // (sus sonidos, ya: a trozos)
  }
  function stopCall(why) {
    if (call.state === 'done') return;
    call.state = 'done';
    call.why = why;
    call.at = Infinity;
  }
  bus?.on('study:chained', () => arm());
  bus?.on('study:unchained', () => stopCall('unchained'));

  // suena (lo que se ve va en su momento: call.pend, en update)
  function fireCall() {
    const T = TUNING.bath, where = wrenchWhere();
    call.where = where;
    if (where === 'away' || where === 'off') { call.at = call.clock + 5; return null; } // (fuera del baño o en una mano: ya se verá)
    const first = call.calls === 0, g = T.callGain;
    const e = { t: +call.clock.toFixed(2), n: call.calls + 1, where, what: [] };
    call.log.push(e);
    if (call.log.length > 12) call.log.shift();
    // la cisterna se rellena (la primera vez, siempre; luego, a veces solo el golpe)
    let knockAt = 0.05;
    if (first || Math.random() < 0.6) {
      const r = note(e, bath.refill(spot.cistern, g, 0.05));
      if (r) knockAt = 0.05 + r.cut;
    }
    // el golpe de ariete y la cadena que tintinea con el tirón (la llave, en su momento: abajo)
    note(e, bath.pipeKnock(spot.pipe, g, knockAt));
    note(e, bath.chainJingle(spot.chain, g, knockAt + 0.006, true));
    if (first) note(e, bath.bowlDrip(spot.bowl, g, knockAt + 1.7)); // (y al poco, una gota en la taza)
    call.pend = { at: call.clock + knockAt, where, first, e };
    call.calls++;
    call.at = call.calls >= T.callMax ? Infinity : call.clock + knockAt + between(T.callEvery);
    const hs = player?.house?.state;
    if (hs) hs.quiet = Math.max(hs.quiet || 0, knockAt + 2.5); // (que la casa no meta otro ruido encima)
    return e;
  }

  // la cadena: un péndulo con su roce y el azulejo detrás (el tirador rebota en él)
  function kickChain(first) {
    if (!chainNode) return;
    const w = Math.sqrt(9.8 / CH.L), A = THREE.MathUtils.degToRad(between(TUNING.bath.chainKick)) * (first ? 1 : 0.85);
    sw.vx -= A * w; // hacia el cuarto: a la vuelta da en el azulejo
    sw.vz += A * w * (0.25 + 0.2 * Math.random()) * (Math.random() < 0.5 ? -1 : 1);
    sw.on = true;
  }
  function swing(dt) {
    if (!sw.on || !chainNode) return;
    const w2 = 9.8 / CH.L, n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let i = 0; i < n; i++) {
      sw.vx += (-w2 * Math.sin(sw.ax) - 0.4 * sw.vx) * h; // (los eslabones rozan: en unos 20 s se para)
      sw.vz += (-w2 * Math.sin(sw.az) - 0.4 * sw.vz) * h;
      sw.ax += sw.vx * h;
      sw.az += sw.vz * h;
      if (sw.ax > CH.wall && sw.vx > 0) { // el tirador da en el azulejo
        const sp = sw.vx * CH.L;
        sw.ax = CH.wall;
        sw.vx *= -0.4;
        if (sp > 0.05) {
          const p = chainNode.localToWorld(_h.set(0, -CH.L, 0)), k = Math.min(1, sp / 0.4);
          note(call.log[call.log.length - 1], bath.handleTap(p, k));
          bath.chainJingle(p, 0.5 * k);
        }
      }
    }
    chainNode.rotation.set(sw.ax, 0, sw.az);
    if (sw.vx * sw.vx + sw.vz * sw.vz + w2 * (sw.ax * sw.ax + sw.az * sw.az) < 4e-5) { // (quieta: como estaba)
      Object.assign(sw, { on: false, ax: 0, vx: 0, az: 0, vz: 0 });
      chainNode.rotation.set(0, 0, 0);
    }
  }

  // a dónde se corre la llave en la tapa: unos mm y unos grados (alrededor de su centro), sin alejarse
  // de donde estaba la primera vez ni acercarse al borde de la tapa (si no hay manera, solo tiembla)
  const overLid = () => { // lo que su caja asoma fuera de la tapa (con medio centímetro de margen)
    _box.setFromObject(wObj);
    const m = 0.005;
    return Math.max(0, lidRect.x0 + m - _box.min.x, _box.max.x - lidRect.x1 + m, lidRect.z0 + m - _box.min.z, _box.max.z - lidRect.z1 + m);
  };
  function shiftTarget(p1, q1) {
    const T = TUNING.bath, home = call.home;
    _p0.copy(wObj.position);
    _q0.copy(wObj.quaternion);
    const over0 = overLid(); // (la cabeza ya llega al borde de atrás: que no asome más)
    _box.getCenter(_c);
    _q.copy(_q0).multiply(_q2.copy(home.q).invert()); // (de como estaba a como está: un giro sobre la vertical)
    const yaw = 2 * Math.atan2(_q.y, _q.w), off = Math.hypot(_p0.x - home.p.x, _p0.z - home.p.z);
    let ok = false;
    for (let k = 0; k < 6 && !ok; k++) {
      let turn = THREE.MathUtils.degToRad(between(T.wrenchTurn)) * (Math.random() < 0.5 ? -1 : 1);
      if (Math.abs(yaw + turn) > THREE.MathUtils.degToRad(T.wrenchTurnMax)) turn = -Math.sign(yaw || 1) * Math.abs(turn);
      p1.copy(_p0).sub(_c).applyQuaternion(_q.setFromAxisAngle(UP, turn)).add(_c);
      q1.copy(_q0).premultiply(_q);
      const a = off > T.wrenchDrift * 0.5 ? Math.atan2(home.p.z - _p0.z, home.p.x - _p0.x) + (Math.random() - 0.5) * 1.4 : Math.random() * TAU; // (lejos: de vuelta)
      const d = between(T.wrenchShift);
      p1.x += Math.cos(a) * d;
      p1.z += Math.sin(a) * d;
      wObj.position.copy(p1);
      wObj.quaternion.copy(q1);
      ok = Math.hypot(p1.x - home.p.x, p1.z - home.p.z) <= T.wrenchDrift && overLid() <= over0 + 1e-4;
    }
    wObj.position.copy(_p0);
    wObj.quaternion.copy(_q0);
    wObj.updateWorldMatrix(false, true);
    if (!ok) { p1.copy(_p0); q1.copy(_q0); }
    return ok;
  }

  // la llave tiembla y repiquetea donde está (en la tapa, madera; en el lavabo, loza) y, en la tapa,
  // acaba en su sitio nuevo (si entretanto la han cogido, nada)
  function startJig(where, e) {
    if (wrench.held || wrench.falling || wrench.strike || wrench.rescue || !wObj.parent || wrenchWhere() !== where) return;
    const shift = where === 'lid';
    if (shift && !call.home) call.home = { p: wObj.position.clone(), q: wObj.quaternion.clone() };
    _box.setFromObject(wObj).getCenter(_c);
    const dur = note(e, bath.wrenchChatter(_c, TUNING.bath.callGain, { when: 0.008, on: shift ? 'wood' : 'porcelain' }))?.dur ?? 0.5;
    const j = call.jig || (call.jig = { on: false, t: 0, dur: 0, f: 0, shift: false, parent: null, p0: V(), q0: new THREE.Quaternion(), p1: V(), q1: new THREE.Quaternion() });
    Object.assign(j, { on: true, t: 0, dur: Math.max(0.3, dur), f: 24 + Math.random() * 10, parent: wObj.parent });
    j.p0.copy(wObj.position);
    j.q0.copy(wObj.quaternion);
    j.shift = shift && shiftTarget(j.p1, j.q1);
    if (!j.shift) { j.p1.copy(j.p0); j.q1.copy(j.q0); }
  }
  function runJig(dt) {
    const j = call.jig;
    if (!j?.on) return;
    if (wrench.held || wrench.falling || wrench.strike || wrench.rescue || wObj.parent !== j.parent) { j.on = false; return; } // (la han cogido)
    j.t += dt;
    const u = Math.min(1, j.t / j.dur), k = 1 - (1 - u) * (1 - u), fade = Math.pow(1 - u, 1.4);
    wObj.position.lerpVectors(j.p0, j.p1, k);
    wObj.quaternion.slerpQuaternions(j.q0, j.q1, k);
    if (u < 1) {
      // saltitos de menos de un milímetro, se mece sobre su canto y gira un pelo
      const rock = Math.sin(j.t * TAU * j.f * 0.61 + 0.7) * 0.016 * fade;
      wObj.position.y += (Math.abs(Math.sin(j.t * TAU * j.f)) * 0.0009 + Math.abs(rock) * 0.04) * fade;
      wObj.quaternion.multiply(_q.setFromAxisAngle(AXZ, rock));
      wObj.quaternion.premultiply(_q.setFromAxisAngle(UP, Math.sin(j.t * TAU * j.f * 0.43 + 1.9) * 0.008 * fade));
      return;
    }
    j.on = false;
    if (j.shift && wrench.canKeep()) wrench.keepGood(); // (su sitio bueno, ya aquí: si un día hay que devolverla, a este)
  }

  function runCall(dt) {
    call.clock += dt;
    const P = call.pend;
    if (P && call.clock >= P.at) { // el golpe: la cadena da un tirón, el ratón se calla, la llave tiembla
      call.pend = null;
      kickChain(P.first);
      if (mouse && mouse.state === 'trapped') mouse.hush(8);
      if (P.where === 'lid' || P.where === 'sink') startJig(P.where, P.e);
      bus?.emit('bath:wrenchCall', { n: call.calls, where: P.where, first: P.first, position: spot.pipe.clone() });
    }
    runJig(dt);
    swing(dt);
    if (call.state !== 'armed') return;
    if (wrench.held) { stopCall('taken'); return; } // la tienes: ya no hace falta
    if (call.clock < call.at || call.pend || player?.house?.state?.quiet > 0) return; // (en mitad de un susto, no)
    if (inEarshot(player?.head)) fireCall();
  }

  function update(dt, t) {
    const open = door.angle - door.min;
    L.setDoorOpen('bath', open > 0.12);
    const head = player?.head;
    const inside = head && head.x < B.x1 + 0.02 && head.z > B.z0 && head.z < B.z1; // (pegado a la pared oeste del zaguán, o en el despacho, no: hay tabique)
    const T = TUNING.bath;
    const occ = inside ? 0 : 1 - THREE.MathUtils.clamp(open / T.doorOpenAngle, 0, 1);
    bath.occl.gain = THREE.MathUtils.lerp(1, T.doorClosedGain, occ);
    bath.occl.lowpass = occ > 0.02 ? THREE.MathUtils.lerp(16000, T.doorClosedLowpass, occ) : 0;
    if (mouse) {
      mouse.setVisible(!!inside || open > 0.1);
      mouse.update(dt, t);
    }
    if (sys?.playing !== false) runCall(dt); // (en pausa, la cisterna también espera)
  }

  return {
    sink, basin, mouse, wrench, hole, soundSpot, update, aim,
    special: [(c, r, out) => basin.pushSphereWorld(c, r, out)],
    connect({ interaction, player: p }) { player = p; sys = interaction; hands = () => interaction.handTargets(); interaction.aimProvider = aim; },
    // la llamada de la llave (pruebas): cómo va, y que suene ya (sin esperar a que la oigas)
    get wrenchCall() {
      return { state: call.state, calls: call.calls, next: call.at === Infinity ? null : +(call.at - call.clock).toFixed(2), where: call.where, why: call.why, swinging: sw.on, chain: +sw.ax.toFixed(3), jig: !!call.jig?.on, log: call.log };
    },
    debugWrenchCall() { arm(); call.at = call.clock; return call.pend ? null : fireCall(); },
  };
}
