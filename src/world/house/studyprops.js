// Muebles y atrezo del despacho del abuelo (las piezas, en props/study.js). Todo va en el grupo del
// despacho (root, en el origen: coordenadas de mundo); lo estático se funde luego por material
// (StaticBatcher, en study.js) y lo que se mueve o es transparente lleva userData.dynamic.
//   · Pared oeste: la mesa con el sillón detrás; encima de la mesa, el ciervo (y debajo, el hueco del
//     retrato de Franco: wall.portrait); a su lado, el crucifijo.
//   · Pared norte: la fila de corzos (falta uno: el clavo y el óvalo sin polvo), el jabalí, las perdices
//     en su repisa, la jaula del reclamo en el rincón, el armero (con la armella por la que pasa la
//     cadena del candado: study.js) y el gancho vacío de la canana.
//   · Pared este: la capa parda en su gancho, la vara de alcalde en el rincón, la fusta y el vergajo
//     junto a la puerta; al sur, el reloj parado y las botas.
//   · Pared sur: la librería con la radio; ante el tabique, el reclinatorio de la abuela, sus velas, el
//     tarro de flores secas y la mariposa encendida.
//   · Suelo: la piel de lobo, con la cabeza hacia la puerta.
// buildStudyProps(H, { root }) → { deskTop, rack, cananaHook, kneeler, kneelerPos, wall, … } (ver el return)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as L from '../layout.js';
import * as P from '../props.js';
import { findByName } from '../models.js';
import { normalizeGeo } from '../geometry.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HALF = Math.PI / 2;

export function buildStudyProps(H, { root }) {
  const { R, extra, put, block, blockers, supports } = H;
  // (lo que se suelta encima se posa en su parte de arriba, no dentro)
  const topOf = (o) => { const b = new THREE.Box3().setFromObject(o); supports.push({ x0: b.min.x, x1: b.max.x, z0: b.min.z, z1: b.max.z, y: b.max.y }); };
  const S = P.studyMats(R);
  const ST = L.STUDY, WX = ST.x0, EX = ST.x1, NZ = ST.z0, SZ = ST.z1;
  const add = (o, x, y, z, ry = 0) => put(o, x, y, z, ry, root);
  // cristales (transparentes) y manchas (con alfa): cada grupo, una sola malla al final
  const glass = [], decals = [];
  const toWorld = (geos, o) => { o.updateWorldMatrix(true, false); for (const g of geos) glass.push(g.applyMatrix4(o.matrixWorld)); };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), one = V(1, 1, 1);
  const decal = (k, w, h, x, y, z, rx = 0, ry = 0, rz = 0) => decals.push(P.decalQuad(k, w, h).applyMatrix4(_m.compose(V(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), one)));
  // sombra de contacto: la mancha oscura cubre la planta (w × d) y se difumina alrededor
  const floorShadow = (x, z, w, d, rot = 0) => decal('shadow', w / 0.66, d / 0.53, x, 0.0025, z, -HALF, 0, rot);

  // ------------------------------------------------------------- la mesa, el sillón y lo de encima
  const top = P.DESK.top;
  add(P.desk(R), -3.3, 0, -8.1, HALF); // (su largo, a lo largo de la pared; las visitas, hacia +X)
  block(-3.71, -8.86, -2.89, -7.34, top);
  supports.push({ x0: -3.71, x1: -2.89, z0: -8.86, z1: -7.34, y: top });
  floorShadow(-3.3, -8.665, 0.78, 0.42);
  floorShadow(-3.3, -7.535, 0.78, 0.42);
  add(P.fraileroChair(R), -3.69, 0, -8.1, HALF + 0.04);
  block(-3.97, -8.42, -3.71, -7.78, 1.12); // (lo de delante ya está bajo la mesa)
  const tw = P.typewriter(R, extra?.typewriter);
  tw.group.name = 'typewriter';
  add(tw.group, -3.12, top, -7.6, HALF - 0.3); // de cara a las visitas, algo girada
  supports.push({ x0: -3.235, x1: -2.985, z0: -7.739, z1: -7.509, y: top + 0.09 }); // la máquina: solo donde hay máquina, a la altura del cuerpo
  add(P.blotter(R), -3.56, top, -7.66, 0.3);
  add(P.inkstand(R), -3.49, top, -8.6, -HALF + 0.08);
  add(P.flexo(R), -3.63, top, -8.76, -0.12); // la tulipa, doblada hacia el sillón
  add(P.shellAshtray(R), -3.2, top, -8.72, 0.4);
  add(P.cognacBottle(R), -3.0, top, -8.74, -0.5);
  const bglass = P.balloonGlass(R);
  add(bglass.group, -3.08, top, -8.58);
  toWorld(bglass.glass, bglass.group);
  decal('ring', 0.085, 0.085, -2.985, top + 0.0012, -8.5, -HALF, 0, 0.7); // el cerco donde estuvo la copa
  const flag = P.tableFlag(R);
  add(flag.group, -3.62, top, -7.45, HALF);
  const twPos = tw.sheet.pos.clone().applyMatrix4(tw.group.matrixWorld);
  const twQuat = tw.group.getWorldQuaternion(new THREE.Quaternion()).multiply(tw.sheet.quat);
  const pd = P.DESK.pad;
  const pad = { x0: -3.3 + pd.z - pd.d / 2, x1: -3.3 + pd.z + pd.d / 2, z0: -8.1 - pd.x - pd.w / 2, z1: -8.1 - pd.x + pd.w / 2, y: pd.y };

  // ------------------------------------------------------------- pared oeste: el ciervo, el hueco del retrato y el crucifijo
  const T = extra?.trophies || null;
  const trophy = (name) => { const n = T && findByName(T, new RegExp('^' + name + '$')); return n ? n.clone() : null; };
  const portrait = { pos: V(WX, 1.45, -8.1), normal: V(1, 0, 0), maxW: 0.44, maxH: 0.52 };
  const deer = trophy('deer_head') || P.antlerShield(R);
  const db = new THREE.Box3().setFromObject(deer);
  const lo = portrait.pos.y + portrait.maxH / 2 + 0.03, hi = L.H_STUDY - 0.045; // entre el retrato y el techo
  const ds = Math.min(0.8, (hi - lo) / (db.max.y - db.min.y));
  deer.scale.setScalar(ds);
  add(deer, WX + 0.003, lo - db.min.y * ds, -8.1, HALF);
  add(P.crucifix(R, corpusCopy(H)), WX + 0.002, 1.6, -7.45, HALF);

  // ------------------------------------------------------------- pared norte
  // los corzos en fila; del cuarto solo queda el clavo y el óvalo donde la pared no se ahumó
  const roeX = [-3.72, -3.52, -3.32, -3.12, -2.92, -2.72], gone = 3, tilt = [0.02, -0.03, 0.012, 0, 0.035, -0.015];
  roeX.forEach((x, i) => {
    if (i === gone) { add(P.wallNail(R), x, 2.125, NZ); decal('plaque', 0.29, 0.285, x, 2.035, NZ + 0.0015); return; }
    const r = trophy('roe_antlers') || P.roePlaque(R);
    add(r, x, 2.035 + (i % 2 ? 0.008 : -0.004), NZ + 0.002);
    r.rotation.z = tilt[i];
    r.updateWorldMatrix(false, true);
  });
  // el jabalí (y, si falta, sus navajas en un escudito)
  const boar = trophy('boar_head');
  if (boar) { add(boar, -3.2, 1.55, NZ + 0.002); block(-3.41, NZ, -2.99, NZ + 0.46, 1.8); }
  else add(P.tuskShield(R), -3.2, 1.55, NZ + 0.002);
  // dos perdices en su repisa y, debajo, en el rincón, la jaula del reclamo medio tapada
  add(P.wallShelf(R, 0.58, 0.19), -3.69, 1.02, NZ);
  for (const [x, dz, ry] of [[-3.845, 0.095, 1.05], [-3.565, 0.1, 1.3]]) add(trophy('partridge') || P.partridgeFallback(R), x, 1.031, NZ + dz, ry);
  add(P.decoyCage(R), -3.8, 0, -9.62, 0.3);
  block(-3.98, -9.84, -3.62, -9.44, 0.47);
  floorShadow(-3.8, -9.62, 0.3, 0.3);
  // el armero (la escopeta la pone study.js en rack) y el gancho vacío con la silueta de la canana
  const rackY = 1.3;
  add(P.gunRack(R), -2.25, rackY, NZ);
  const rack = { pos: V(-2.0, rackY, NZ + 0.07), quat: new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), HALF) };
  // la tabla del armero (su cara) y la armella atornillada en ella, bajo el guardamonte: por ella pasa
  // la cadena del candado (study.js)
  const rackBoard = { x0: -2.25 - 0.525, x1: -2.25 + 0.525, y0: rackY - 0.06, y1: rackY + 0.06, z: NZ + 0.03 };
  const eye = P.eyeBolt(R);
  add(eye.group, -2.01, rackY - 0.038, rackBoard.z);
  const chainEye = eye.ring.clone().applyMatrix4(eye.group.matrixWorld);
  const hook = P.wallHook(R);
  add(hook.group, -1.45, 1.36, NZ);
  const cananaHook = hook.seat.clone().applyMatrix4(hook.group.matrixWorld);
  decal('canana', 0.47, 0.47, -1.45, cananaHook.y + 0.03 - 0.235, NZ + 0.0015);

  // ------------------------------------------------------------- pared este
  add(P.capaParda(R), EX, 0, -9.35, -HALF); // de lado, desde la puerta: alguien de pie, encapuchado
  block(EX - 0.32, -9.69, EX, -9.01, 1.98);
  const vara = P.varaAlcalde(R);
  add(vara, -0.845, 0, -9.775);
  vara.quaternion.setFromUnitVectors(V(0, 1, 0), V(0.07, 0.93, -0.06).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), -HALF));
  vara.updateWorldMatrix(false, true);
  add(P.cropAndPizzle(R), EX, 1.3, -8.85, -HALF);
  const clock = P.wallClock(R);
  add(clock.group, EX, 1.85, -7.0, -HALF);
  block(EX - 0.17, -7.2, EX, -6.8, 2.25);
  add(P.ridingBoots(R), -0.875, 0, -6.4, Math.PI - 0.15);
  floorShadow(-0.875, -6.43, 0.25, 0.3, -0.15);

  // ------------------------------------------------------------- pared sur
  const bc = P.bookcase(R);
  add(bc.group, -1.52, 0, SZ, Math.PI);
  block(-1.99, SZ - 0.31, -1.05, SZ, bc.top);
  supports.push({ x0: -1.99, x1: -1.05, z0: SZ - 0.31, z1: SZ, y: bc.top });
  floorShadow(-1.52, SZ - 0.15, 0.94, 0.28);
  const rd = P.radio(R);
  add(rd.group, -1.5, bc.top, SZ - 0.15, Math.PI);
  topOf(rd.group);
  // el reclinatorio (vuelca de lado: su origen es la arista de abajo del costado +X) y lo de la abuela
  const kneelerPos = V(-2.7, 0, -6.62);
  const kneeler = P.kneeler(R);
  add(kneeler, kneelerPos.x + P.KNEELER.halfW, 0, kneelerPos.z);
  block(kneelerPos.x - 0.3, kneelerPos.z - 0.26, kneelerPos.x + 0.3, kneelerPos.z + 0.22, 0.87);
  const kneelerBlocker = blockers[blockers.length - 1];
  const kneelerSupport = { x0: kneelerPos.x - 0.27, x1: kneelerPos.x + 0.27, z0: kneelerPos.z + P.KNEELER.armZ[0], z1: kneelerPos.z + P.KNEELER.armZ[1], y: P.KNEELER.armY };
  supports.push(kneelerSupport);
  const altar = P.animasAltar(R);
  add(altar.group, kneelerPos.x, 0, kneelerPos.z);
  toWorld(altar.glass, altar.group);

  // ------------------------------------------------------------- el suelo
  add(P.wolfPelt(R), -2.33, 0, -8.1, 0.05);
  supports.push({ x0: -2.74, x1: -2.02, z0: -8.33, z1: -7.87, y: 0.0125 }); // (el cuerpo de la piel: los papeles, encima)

  // ------------------------------------------------------------- cristales y manchas (fuera de los lotes)
  const merged = (geos, mat, order) => {
    const m = new THREE.Mesh(mergeGeometries(geos.map((g) => normalizeGeo(g, false)), false), mat);
    m.userData.dynamic = true;
    m.renderOrder = order;
    m.castShadow = false;
    root.add(m);
    return m;
  };
  merged(decals, S.decal, 1).receiveShadow = true;
  merged(glass, S.glass, 2);

  const typewriter = { pos: twPos, quat: twQuat };
  return {
    // tablero de la mesa (w: fondo en x; d: largo en z); el tapete, a 0,7805; free: libre para los papeles
    deskTop: { x: -3.3, z: -8.1, y: top, w: P.DESK.depth, d: P.DESK.len, pad, free: { x0: -3.42, x1: -2.92, z0: -8.46, z1: -7.86 }, typewriter },
    // sitios para studypapers.js (su parámetro spots): retrato, hoja de la máquina, calendario y fotos
    spots: {
      portrait: { pos: portrait.pos.clone(), ry: HALF }, typewriter,
      calendar: { pos: V(WX, 1.5, -6.78), ry: HALF }, // pared oeste, entre el crucifijo y el rincón
      photos: { pos: V(WX, 1.4, -9.3), ry: HALF }, // pared oeste, al norte de la mesa
    },
    rack, // dónde va el origen de la escopeta (la garganta) y su giro: los cañones hacia -X, sobre los dos tacos
    rackBoard, chainEye, // la cara de la tabla del armero y el centro de la anilla de la armella (la cadena del candado)
    cananaHook, // el asiento del gancho vacío
    kneeler, kneelerPos, // el reclinatorio (sin lote; origen en su arista +X de abajo) y su centro en el suelo
    kneelerBlocker, kneelerSupport, // su colisión y su reposabrazos (quitarlos cuando vuelque)
    wall: { portrait }, // el hueco del retrato: centro en el plano de la pared (cabe hasta maxW × maxH)
    typewriter, // la hoja: plano XY, borde de abajo en pos (sobre el rodillo), sube por +Y; su cara +Z, al que escribe
    tableFlag: flag.cloth, // el paño del banderín (su material: S.flag; ponerle la textura en .map)
    titulo: { mesh: bc.picture, w: bc.pictureSize[0], h: bc.pictureSize[1] }, // el papel del título de alférez
    radioEye: rd.eye, // el ojo mágico (material propio; emissiveIntensity para que se encienda)
    pendulum: clock.pendulum, // el péndulo del reloj parado (rotation.z para que ande)
    mariposaFlame: altar.flame, // la llamita de la mariposa (Flame; .visible para apagarla)
  };
}

// El Cristo de Blender para el crucifijo. La casa se funde en lotes antes que el despacho, así que el
// del dormitorio ya no tiene malla: se saca su geometría del lote (deshaciendo dónde estaba).
function corpusCopy(H) {
  const src = H.extra?.corpus;
  if (!src) return null;
  let has = false;
  src.traverse((o) => { if (o.isMesh) has = true; });
  if (has) return src.clone();
  let batch = null;
  H.staticRoot?.traverse((o) => { if (!batch && o.isMesh && /corpus/i.test(o.material?.name || '')) batch = o; });
  if (!batch) return null;
  src.updateWorldMatrix(true, false);
  const m = new THREE.Mesh(batch.geometry.clone().applyMatrix4(src.matrixWorld.clone().invert()), batch.material);
  m.castShadow = m.receiveShadow = true;
  return m;
}
