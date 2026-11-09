import * as THREE from 'three';
import { wallGeometry, flatGeometry, quadGeometry, boxGeometry, mesh } from './geometry.js';
import { withOverlay } from './materials.js';
import { wallOverlay, flatOverlay, bathTileTextures, hydraulicFloorTexture } from './textures.js';
import { buildSkirting } from './skirting.js';
import { hangsOn } from './decor.js';
import * as L from './layout.js';

// Paredes, suelos, techos, mochetas y vigas. Todo es geometría estática.
export function buildArchitecture({ lib, simple }) {
  const group = new THREE.Group();
  group.name = 'architecture';

  const lime = (r, g, b) => new THREE.Color().setRGB(r, g, b);
  const hallPlaster = lib.standard('painted_plaster_wall', { tile: 1.7, name: 'hallPlaster', normalScale: 1.9, color: lime(1.5, 1.66, 1.74) });
  const bedPlaster = lib.standard('painted_plaster_wall', { tile: 2.0, name: 'bedPlaster', normalScale: 1.4, color: lime(1.38, 1.52, 1.6) });
  const ceilPlaster = lib.standard('painted_plaster_wall', { tile: 2.2, name: 'ceilPlaster', normalScale: 1.4, color: lime(1.4, 1.55, 1.62) });
  const terracotta = lib.standard('patterned_terracotta_tiling', { tile: 2.0, name: 'terracotta', roughness: 0.95, normalScale: 1.35 });
  const woodFloor = lib.standard('old_wood_floor', { tile: 1.6, name: 'woodFloor', roughness: 0.95, normalScale: 1.2 });
  const jambMat = lib.standard('painted_plaster_wall', { tile: 1.7, color: lime(1.3, 1.42, 1.48), normalScale: 2, name: 'jamb' });
  const bedJamb = lib.standard('painted_plaster_wall', { tile: 2.0, color: lime(1.02, 1.22, 1.15), normalScale: 1.6, name: 'bedJamb' });
  const kitchenMat = lib.standard('white_rough_plaster', { tile: 1.8, color: 0x6a645a, name: 'kitchen' });
  const beamWood = lib.standard('wood_table_worn', { tile: 1.2, color: 0x6b5644, name: 'beam' });
  const boards = lib.standard('dark_wooden_planks', { tile: 1.8, color: 0x9a8a7a, name: 'boards' });
  for (const t of [boards.map, boards.normalMap, boards.roughnessMap]) t.rotation = Math.PI / 2;
  const sill = lib.standard('wood_table_worn', { tile: 1.2, color: 0x3a2a1e, name: 'skirting' }); // alféizar
  // Cómo responde cada superficie a la luz (ver withOverlay). aoMean = AO medio del ARM de
  // cada juego (medido): la cavidad no cambia el brillo medio.
  hallPlaster.userData.ovl = { cavity: 0.6, aoMean: 0.957, waves: 1, detail: 0.22, paintRelief: 0.7, envSpec: 0.75 };
  bedPlaster.userData.ovl = { cavity: 0.6, aoMean: 0.957, waves: 0.85, detail: 0.18, paintRelief: 0.8, envSpec: 0.8 };
  ceilPlaster.userData.ovl = { cavity: 0.5, aoMean: 0.957, waves: 0.8 };
  terracotta.userData.ovl = { roughness: 1.8, cavity: 0.9, aoMean: 0.973, waves: 0.3, envSpec: 0.5 }; // barro encerado
  woodFloor.userData.ovl = { roughness: 1.15, cavity: 0.85, aoMean: 0.937, waves: 0.15, envSpec: 0.5 };
  boards.userData.ovl = { cavity: 0.8, aoMean: 0.969 };
  const SK_CLAY = 0.085, SK_WOOD = 0.1; // alto de los rodapiés (skirting.js): sombra de contacto encima

  const add = (geo, mat, name) => {
    const m = new THREE.Mesh(geo, mat);
    m.name = name || mat.name;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  const wall = (A, B, y0, y1, holes, base, ovl, name) => {
    const { geometry, L: len, H } = wallGeometry(A, B, y0, y1, holes);
    // los cuadros que cuelgan de esta pared dejan su sombra de contacto (decor.js)
    const tex = wallOverlay({ length: len, height: H, hangs: hangsOn(A, B, y0), ...ovl });
    return add(geometry, withOverlay(base, tex, name), name);
  };

  const flat = (x0, z0, x1, z1, y, up, base, ovl, name) => {
    const tex = flatOverlay({ w: x1 - x0, d: z1 - z0, ...ovl });
    return add(flatGeometry(x0, z0, x1, z1, y, up), withOverlay(base, tex, name), name);
  };

  // Cara de mocheta/alféizar: 4 esquinas + normal deseada; UV en metros
  const face = (pts, normal, mat, name) => {
    const P = pts.map((p) => new THREE.Vector3(...p));
    const ex = P[1].distanceTo(P[0]), ey = P[3].distanceTo(P[0]);
    return add(quadGeometry(P, [[0, 0], [ex, 0], [ex, ey], [0, ey]], null, normal), mat, name);
  };
  const nX = new THREE.Vector3(1, 0, 0), nNX = new THREE.Vector3(-1, 0, 0);
  const nZ = new THREE.Vector3(0, 0, 1), nNZ = new THREE.Vector3(0, 0, -1);
  const nY = new THREE.Vector3(0, 1, 0), nNY = new THREE.Vector3(0, -1, 0);

  const door = (s, w = 0.82, h = 2.05) => ({ s0: s - w / 2, s1: s + w / 2, h });
  const Hh = L.H_HALL, Hb = L.H_BED;

  // ---------------- Zaguán ----------------
  const sk = SK_CLAY;
  wall([1, 0], [-1, 0], 0, Hh, [{ s0: 0.45, s1: 1.55, h0: 0, h1: 2.2 }], hallPlaster,
    { seed: 11, doors: [{ s0: 0.45, s1: 1.55, h: 2.2 }], damp: 0.9, skirting: sk }, 'zaguan-S');
  wall([-1, 0], [-1, -2.2], 0, Hh, [], hallPlaster,
    { seed: 12, contacts: [{ s0: 0.9, s1: 1.5, h: 2.1 }], damp: 0.6, skirting: sk }, 'zaguan-W');
  wall([1, -2.2], [1, 0], 0, Hh, [], hallPlaster,
    { seed: 13, contacts: [{ s0: 0.62, s1: 1.78, h: 0.85 }], ghosts: [{ s: 0.45, y: 1.75, w: 0.36, h: 0.46 }], skirting: sk }, 'zaguan-E');
  wall([-1, -2.2], [-0.6, -2.2], 0, Hh, [], hallPlaster, { seed: 14, ao: { left: true, right: false }, skirting: sk }, 'zaguan-RW');
  wall([0.6, -2.2], [1, -2.2], 0, Hh, [], hallPlaster, { seed: 15, ao: { left: false, right: true }, skirting: sk }, 'zaguan-RE');
  // mochetas del portón (muro de 45 cm): el almagre del zócalo dobla la esquina y entra
  // hasta la hoja, como el rodapié; en el umbral, la humedad de la calle
  const FD = L.FRONT_DOOR, ET = L.EXT_T;
  wall([FD.x1, 0], [FD.x1, ET], 0, FD.h, [], hallPlaster, { seed: 16, ao: { left: false, right: true }, damp: 2, skirting: sk }, 'jamb-front-E');
  wall([FD.x0, ET], [FD.x0, 0], 0, FD.h, [], hallPlaster, { seed: 17, ao: { left: true, right: false }, damp: 2, skirting: sk }, 'jamb-front-W');

  // ---------------- Pasillo ----------------
  const sW = (z) => -2.2 - z;
  const dA = door(sW(L.DOOR_A.z), L.DOOR_A.w, L.DOOR_A.h);
  const dC = door(sW(L.DOOR_C.z), L.DOOR_C.w, L.DOOR_C.h);
  wall([-0.6, -2.2], [-0.6, -10], 0, Hh, [{ s0: dA.s0, s1: dA.s1, h0: 0, h1: dA.h }, { s0: dC.s0, s1: dC.s1, h0: 0, h1: dC.h }], hallPlaster, {
    seed: 21,
    doors: [door(sW(L.DOOR_A.z)), door(sW(L.DOOR_C.z))],
    soot: [{ s: sW(-5.6), y: 1.2 }],
    ghosts: [{ s: sW(-4.5), y: 1.62, w: 0.42, h: 0.55 }, { s: sW(-6.9), y: 1.6, w: 0.3, h: 0.4, oval: true }],
    ao: { left: false, right: true }, skirting: sk,
  }, 'corr-W');
  const sE = (z) => z + 10;
  wall([0.6, -10], [0.6, -2.2], 0, Hh, [{ s0: sE(-5.45), s1: sE(-4.55), h0: 0, h1: 2.1 }], hallPlaster, {
    seed: 22,
    doors: [door(sE(L.DOOR_B.z)), { s0: sE(-5.45), s1: sE(-4.55), h: 2.1 }],
    ghosts: [{ s: sE(-6.7), y: 1.5, w: 0.55, h: 0.8 }],
    ao: { left: true, right: false }, skirting: sk,
  }, 'corr-E');
  wall([-0.6, -10], [0.6, -10], 0, Hh, [{ s0: 0.15, s1: 1.05, h0: 0, h1: 2.05 }], hallPlaster,
    { seed: 23, doors: [{ s0: 0.15, s1: 1.05, h: 2.05 }], damp: 1.0, skirting: sk }, 'corr-N');
  // mochetas del hueco de la cortina: también con su zócalo (el rodapié no entra: rozaría
  // los canutillos de los lados)
  const ED = L.END_DOOR, zN = L.CORR.z0, zK = zN - L.WALL_T;
  wall([ED.x1, zK], [ED.x1, zN], 0, ED.h, [], hallPlaster, { seed: 24, ao: { left: false, right: false } }, 'jamb-end-E');
  wall([ED.x0, zN], [ED.x0, zK], 0, ED.h, [], hallPlaster, { seed: 25, ao: { left: false, right: false } }, 'jamb-end-W');

  // ---------------- Dormitorio ----------------
  const bedPaint = {
    style: 'bed', zocalo: 0.95, pxPerM: 300, skirting: SK_WOOD,
    paint: [0.79, 0.86, 0.79], motif: [0.6, 0.69, 0.61], lower: [0.55, 0.62, 0.56],
  };
  wall([0.75, -2.5], [0.75, -7.5], 0, Hb, [{ s0: 2.05, s1: 2.95, h0: 0, h1: 2.1 }], bedPlaster, {
    ...bedPaint, seed: 31, doors: [{ s0: 2.05, s1: 2.95, h: 2.1 }],
    ghosts: [{ s: 4.3, y: 1.75, w: 0.36, h: 0.48 }],
  }, 'bed-W');
  const sBE = (z) => z + 7.5;
  wall([5, -7.5], [5, -2.5], 0, Hb, [], bedPlaster, {
    ...bedPaint, seed: 32,
    smudges: [{ s: sBE(L.BED1_Z), y: 1.0, w: 0.5 }, { s: sBE(L.BED2_Z), y: 1.0, w: 0.5 }],
    contacts: [
      { s0: sBE(L.BED1_Z) - 0.46, s1: sBE(L.BED1_Z) + 0.46, h: 1.18 },
      { s0: sBE(L.BED2_Z) - 0.46, s1: sBE(L.BED2_Z) + 0.46, h: 1.18 },
      { s0: 2.25, s1: 2.75, h: 0.62 },
    ],
    leak: { s: 4.55, r: 0.6 },
    ghosts: [{ s: sBE(L.BED2_Z), y: 1.78, w: 0.32, h: 0.42, oval: true }],
  }, 'bed-E');
  wall([0.75, -7.5], [5, -7.5], 0, Hb, [], bedPlaster, {
    ...bedPaint, seed: 33, contacts: [{ s0: 1.15, s1: 2.7, h: 2.1 }, { s0: 0.11, s1: 1.14, h: 0.95 }, { s0: 2.92, s1: 3.34, h: 0.9 }],
  }, 'bed-N');
  wall([5, -2.5], [0.75, -2.5], 0, Hb, [{ s0: 0.85, s1: 1.75, h0: 0.95, h1: 2.15 }], bedPlaster, {
    ...bedPaint, seed: 34, damp: 1.3, efflor: true,
    doors: [{ s0: 0.85, s1: 1.75, h: 2.15, y0: 0.95 }],
    contacts: [{ s0: 2.67, s1: 3.63, h: 0.95 }],
  }, 'bed-S');

  // ---------------- Baño (tras la puerta A) ----------------
  // azulejo blanco viejo hasta 1,2 m, una fila de cenefa y yeso encima; poca luz rebotada:
  // sin la vela, casi negro
  const BA = L.BATH, Hba = L.H_BATH, T0 = 1.2, T1 = 1.35;
  const tileMat = (t, name) => {
    for (const tx of [t.map, t.normalMap]) tx.repeat.set(1 / t.size, 1 / t.size); // azulejos de 15 cm
    return new THREE.MeshStandardMaterial({ name, map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.32, envMapIntensity: 0.3 });
  };
  const bathTile = tileMat(bathTileTextures({ seed: 91 }), 'bathTile');
  const bathBand = tileMat(bathTileTextures({ seed: 92, band: true }), 'bathBand');
  const bathPlaster = lib.standard('painted_plaster_wall', { tile: 1.6, name: 'bathPlaster', normalScale: 1.8, color: lime(1.25, 1.3, 1.18) });
  bathPlaster.userData.ovl = { cavity: 0.6, aoMean: 0.957, waves: 0.8, detail: 0.15 };
  const bathWall = (A, B, holes, seed, name) => {
    add(wallGeometry(A, B, 0, T0, holes).geometry, bathTile, name + '-tile');
    add(wallGeometry(A, B, T0, T1, holes).geometry, bathBand, name + '-band');
    wall(A, B, T1, Hba, holes, bathPlaster, { seed, zocalo: 0, damp: 1.2, doors: holes.map((h) => ({ s0: h.s0, s1: h.s1, h: h.h1 - T1 })) }, name);
  };
  const sBa = (z) => z - BA.z0; // pared este del baño: de z0 a z1
  const doorBath = { s0: sBa(L.DOOR_A.z - L.DOOR_A.w / 2), s1: sBa(L.DOOR_A.z + L.DOOR_A.w / 2), h0: 0, h1: L.DOOR_A.h };
  bathWall([BA.x1, BA.z0], [BA.x1, BA.z1], [doorBath], 61, 'bath-E');
  bathWall([BA.x0, BA.z1], [BA.x0, BA.z0], [], 62, 'bath-W');
  bathWall([BA.x0, BA.z0], [BA.x1, BA.z0], [], 63, 'bath-N');
  bathWall([BA.x1, BA.z1], [BA.x0, BA.z1], [], 64, 'bath-S');
  const hyd = hydraulicFloorTexture();
  hyd.repeat.set(1 / 0.8, 1 / 0.8);
  const hydMat = new THREE.MeshStandardMaterial({ name: 'bathFloor', map: hyd, roughness: 0.62, envMapIntensity: 0.3 });
  add(flatGeometry(BA.x0, BA.z0, BA.x1, BA.z1, 0, true), hydMat, 'floor-bath');
  flat(BA.x0, BA.z0, BA.x1, BA.z1, Hba, false, ceilPlaster, {
    seed: 56, kind: 'ceiling', leaks: [{ x: 0.45, z: 0.5, r: 0.3 }], edges: { x0: true, x1: true, z0: true, z1: true },
  }, 'ceil-bath');
  // mochetas de la puerta del baño (muro de 15 cm entre x=-0.75 y x=-0.6) y umbral
  const za0 = L.DOOR_A.z - L.DOOR_A.w / 2, za1 = L.DOOR_A.z + L.DOOR_A.w / 2, ha = L.DOOR_A.h;
  face([[-0.6, 0, za0], [-0.75, 0, za0], [-0.75, ha, za0], [-0.6, ha, za0]], nZ, jambMat, 'jamb');
  face([[-0.75, 0, za1], [-0.6, 0, za1], [-0.6, ha, za1], [-0.75, ha, za1]], nNZ, jambMat, 'jamb');
  face([[-0.75, ha, za0], [-0.6, ha, za0], [-0.6, ha, za1], [-0.75, ha, za1]], nNY, jambMat, 'jamb');
  add(flatGeometry(-0.75, za0, -0.6, za1, 0.001, true), hydMat, 'threshold-bath');

  // ---------------- Despacho del abuelo (tras la puerta C) y la alcoba tapiada ----------------
  // Van en su propio grupo (study): no se ven desde el pasillo con la puerta cerrada, así que
  // house/study.js lo esconde mientras tanto (no cuesta nada). Paredes de pintura de rodillo
  // ocre con zócalo de aceite color sangre de buey; suelo de tarima; techo de vigas
  const study = new THREE.Group();
  study.name = 'study';
  const ST = L.STUDY, Hs = L.H_STUDY, AL = L.ALCOVE, Ha = L.H_ALCOVE, AD = L.ALCOVE_DOOR;
  const studyPlaster = lib.standard('painted_plaster_wall', { tile: 2.0, name: 'studyPlaster', normalScale: 1.5, color: lime(1.3, 1.36, 1.3) });
  studyPlaster.userData.ovl = { cavity: 0.6, aoMean: 0.957, waves: 0.9, detail: 0.2, paintRelief: 0.8, envSpec: 0.7 };
  const studyPaint = {
    style: 'bed', zocalo: 1.12, pxPerM: 220, skirting: 0, damp: 0.9,
    paint: [0.66, 0.58, 0.44], motif: [0.45, 0.36, 0.26], lower: [0.3, 0.15, 0.11],
  };
  const sAdd = (m) => { group.remove(m); study.add(m); return m; };
  const sWall = (A, B, holes, o, name) => sAdd(wall(A, B, 0, o.h ?? Hs, holes, o.base ?? studyPlaster, o, name));
  const sC = (z) => z - ST.z0; // pared este (la del pasillo), de z0 a z1
  const doorC = { s0: sC(L.DOOR_C.z - L.DOOR_C.w / 2), s1: sC(L.DOOR_C.z + L.DOOR_C.w / 2) };
  sWall([ST.x1, ST.z0], [ST.x1, ST.z1], [{ ...doorC, h0: 0, h1: L.DOOR_C.h }], {
    ...studyPaint, seed: 71, doors: [{ ...doorC, h: L.DOOR_C.h }], ao: { left: true, right: true },
  }, 'study-E');
  sWall([ST.x0, ST.z0], [ST.x1, ST.z0], [], { ...studyPaint, seed: 72, damp: 1.4 }, 'study-N');
  const sWw = (z) => ST.z1 - z; // pared oeste (exterior), de z1 a z0
  sWall([ST.x0, ST.z1], [ST.x0, ST.z0], [], { ...studyPaint, seed: 73, damp: 1.8, efflor: true }, 'study-W');
  const sS = (x) => ST.x1 - x; // pared sur (la de la alcoba), de x1 a x0
  const alcoveHole = { s0: sS(AD.x + AD.w / 2), s1: sS(AD.x - AD.w / 2) };
  sWall([ST.x1, ST.z1], [ST.x0, ST.z1], [{ ...alcoveHole, h0: 0, h1: AD.h }], {
    ...studyPaint, seed: 74, doors: [{ ...alcoveHole, h: AD.h }],
  }, 'study-S');
  // mochetas de la puerta C (muro de 15 cm entre x=-0.75 y x=-0.6) y su umbral
  const zc0 = L.DOOR_C.z - L.DOOR_C.w / 2, zc1 = L.DOOR_C.z + L.DOOR_C.w / 2, hc = L.DOOR_C.h;
  sAdd(face([[-0.6, 0, zc0], [-0.75, 0, zc0], [-0.75, hc, zc0], [-0.6, hc, zc0]], nZ, jambMat, 'jamb'));
  sAdd(face([[-0.75, 0, zc1], [-0.6, 0, zc1], [-0.6, hc, zc1], [-0.75, hc, zc1]], nNZ, jambMat, 'jamb'));
  sAdd(face([[-0.75, hc, zc0], [-0.6, hc, zc0], [-0.6, hc, zc1], [-0.75, hc, zc1]], nNY, jambMat, 'jamb'));
  sAdd(add(flatGeometry(-0.75, zc0, -0.6, zc1, 0.001, true), woodFloor, 'threshold-study'));
  // mochetas del hueco de la alcoba (el tabique de ladrillo va en medio del grueso: study.js)
  const xa0 = AD.x - AD.w / 2, xa1 = AD.x + AD.w / 2, zs = ST.z1, zl = AL.z0, hAl = AD.h;
  sAdd(face([[xa0, 0, zl], [xa0, 0, zs], [xa0, hAl, zs], [xa0, hAl, zl]], nX, studyPlaster, 'jamb-alcove'));
  sAdd(face([[xa1, 0, zs], [xa1, 0, zl], [xa1, hAl, zl], [xa1, hAl, zs]], nNX, studyPlaster, 'jamb-alcove'));
  sAdd(face([[xa0, hAl, zl], [xa1, hAl, zl], [xa1, hAl, zs], [xa0, hAl, zs]], nNY, studyPlaster, 'jamb-alcove'));
  sAdd(add(flatGeometry(xa0, zs, xa1, zl, 0.001, true), woodFloor, 'threshold-alcove'));
  // suelo y techo del despacho
  sAdd(flat(ST.x0, ST.z0, ST.x1, ST.z1, 0, true, woodFloor, {
    seed: 75, kind: 'floor', pxPerM: 90, spots: 14, wax: 0.25,
    edges: { x0: true, x1: true, z0: true, z1: true },
    path: [{ x0: 0.6, x1: 3.0, z0: 1.25, z1: 2.05 }],
  }, 'floor-study'));
  const sBeamX = Array.from({ length: 5 }, (_, i) => ST.x0 + 0.4 + i * 0.62);
  sAdd(flat(ST.x0, ST.z0, ST.x1, ST.z1, Hs, false, boards, {
    seed: 76, kind: 'boards', pxPerM: 64,
  }, 'ceil-study'));
  sBeamX.forEach((x, i) => {
    const h = 0.15 + ((i * 29) % 4) * 0.01;
    study.add(mesh(boxGeometry(0.13, h, ST.z1 - ST.z0), beamWood, x, Hs - h / 2, (ST.z0 + ST.z1) / 2, { rz: ((i % 3) - 1) * 0.008 }));
  });
  // la alcoba: cal sucia, techo bajo de yeso; solo se ve con el tabique roto
  const alcove = new THREE.Group();
  alcove.name = 'alcove';
  study.add(alcove);
  const alcoveLime = lib.standard('painted_plaster_wall', { tile: 1.6, name: 'alcoveLime', normalScale: 2.0, color: lime(1.32, 1.36, 1.3) });
  alcoveLime.userData.ovl = { cavity: 0.7, aoMean: 0.957, waves: 1.1, detail: 0.3 };
  const aAdd = (m) => { group.remove(m); alcove.add(m); return m; };
  const aWall = (A, B, holes, o, name) => aAdd(wall(A, B, 0, Ha, holes, alcoveLime, { zocalo: 0, damp: 2.2, ...o }, name));
  const aN = (x) => x - AL.x0; // pared norte (la del tabique), de x0 a x1
  const alcoveHoleN = { s0: aN(xa0), s1: aN(xa1) };
  aWall([AL.x0, AL.z0], [AL.x1, AL.z0], [{ ...alcoveHoleN, h0: 0, h1: AD.h }], { seed: 81, doors: [{ ...alcoveHoleN, h: AD.h }] }, 'alcove-N');
  aWall([AL.x1, AL.z0], [AL.x1, AL.z1], [], { seed: 82 }, 'alcove-E');
  aWall([AL.x1, AL.z1], [AL.x0, AL.z1], [], { seed: 83, efflor: true }, 'alcove-S');
  const AW = L.ALCOVE_WINDOW, aW = (z) => AL.z1 - z; // pared oeste (exterior), de z1 a z0
  const winHole = { s0: aW(AW.z + AW.w / 2), s1: aW(AW.z - AW.w / 2), h0: AW.y0, h1: AW.y1 };
  aWall([AL.x0, AL.z1], [AL.x0, AL.z0], [winHole], { seed: 84, damp: 3, doors: [{ s0: winHole.s0, s1: winHole.s1, h: AW.y1, y0: AW.y0 }] }, 'alcove-W');
  // mochetas del ventanuco (muro de 45 cm: el tapiado va en medio)
  const wx0 = AL.x0, wx1 = AL.x0 - L.EXT_T, wz0 = AW.z - AW.w / 2, wz1 = AW.z + AW.w / 2;
  aAdd(face([[wx0, AW.y0, wz0], [wx1, AW.y0, wz0], [wx1, AW.y1, wz0], [wx0, AW.y1, wz0]], nZ, alcoveLime, 'jamb-window'));
  aAdd(face([[wx1, AW.y0, wz1], [wx0, AW.y0, wz1], [wx0, AW.y1, wz1], [wx1, AW.y1, wz1]], nNZ, alcoveLime, 'jamb-window'));
  aAdd(face([[wx0, AW.y1, wz0], [wx1, AW.y1, wz0], [wx1, AW.y1, wz1], [wx0, AW.y1, wz1]], nNY, alcoveLime, 'jamb-window'));
  aAdd(face([[wx1, AW.y0, wz0], [wx0, AW.y0, wz0], [wx0, AW.y0, wz1], [wx1, AW.y0, wz1]], nY, alcoveLime, 'jamb-window'));
  aAdd(flat(AL.x0, AL.z0, AL.x1, AL.z1, 0, true, woodFloor, { seed: 85, kind: 'floor', pxPerM: 90, spots: 30, edges: { x0: true, x1: true, z0: true, z1: true } }, 'floor-alcove'));
  aAdd(flat(AL.x0, AL.z0, AL.x1, AL.z1, Ha, false, ceilPlaster, { seed: 86, kind: 'ceiling', leaks: [{ x: 0.5, z: 0.4, r: 0.35 }], edges: { x0: true, x1: true, z0: true, z1: true } }, 'ceil-alcove'));

  // ---------------- Suelos ----------------
  flat(-1, -2.2, 1, 0, 0, true, terracotta, {
    seed: 41, kind: 'floor', pxPerM: 100, spots: 8,
    path: [{ x0: 0.6, x1: 1.4, z0: 0, z1: 2.2 }],
    edges: { x0: true, x1: true, z0: false, z1: true },
    // sombra y polvo bajo los muebles (coordenadas locales: x + 1, z + 2,2; ver house/bedroom.js)
    under: [
      { x0: 0.0, x1: 0.42, z0: 0.7, z1: 1.3, k: 0.5 }, // reloj de pie
      { x0: 1.5, x1: 2.0, z0: 1.02, z1: 2.19, k: 0.72 }, // banco (con la figura del abrigo)
      { x0: 1.58, x1: 1.92, z0: 0.55, z1: 0.92, k: 0.62 }, // botas del perchero
      { x0: 1.66, x1: 1.9, z0: 0.13, z1: 0.37, k: 0.6 }, // jarrón
      { x0: 0, x1: 0.4, z0: 0, z1: 0.1, k: 0.6 }, { x0: 1.6, x1: 2.0, z0: 0, z1: 0.1, k: 0.6 }, // machones junto al pasillo
    ],
  }, 'floor-zaguan');
  flat(-0.6, -10, 0.6, -2.2, 0, true, terracotta, {
    seed: 42, kind: 'floor', pxPerM: 100, spots: 14,
    path: [{ x0: 0.35, x1: 0.85, z0: 0, z1: 7.8 }],
    edges: { x0: true, x1: true, z0: true, z1: false },
  }, 'floor-corr');
  flat(0.75, -7.5, 5, -2.5, 0, true, woodFloor, {
    seed: 43, kind: 'floor', pxPerM: 90, spots: 22,
    under: [
      { x0: 2.25, x1: 4.25, z0: 1.25, z1: 2.19 },
      { x0: 2.25, x1: 4.25, z0: 2.81, z1: 3.75 },
      { x0: 1.15, x1: 2.7, z0: 0, z1: 0.62, k: 0.45 },
      { x0: 0.62, x1: 1.58, z0: 4.52, z1: 5.0, k: 0.5 },
      // sillas de anea del velatorio
      { x0: 0.05, x1: 0.41, z0: 0.97, z1: 1.33, k: 0.75 }, { x0: 0.05, x1: 0.41, z0: 4.02, z1: 4.38, k: 0.75 }, { x0: 2.95, x1: 3.31, z0: 0.12, z1: 0.48, k: 0.75 },
    ],
    ghosts: [{ x0: 1.4, x1: 2.2, z0: 2.0, z1: 3.3 }],
    path: [{ x0: 0, x1: 2.2, z0: 2.2, z1: 2.8 }],
    wax: 0.3,
  }, 'floor-bed');
  // umbrales
  add(flatGeometry(0.6, -5.45, 0.75, -4.55, 0.001, true), woodFloor, 'threshold-bed');
  add(flatGeometry(-0.45, -10.15, 0.45, -10, 0.001, true), terracotta, 'threshold-end');
  add(flatGeometry(-0.55, 0, 0.55, 0.45, 0.001, true), terracotta, 'threshold-front');

  // ---------------- Techos ----------------
  flat(-1, -2.2, 1, 0, Hh, false, ceilPlaster, {
    seed: 51, kind: 'ceiling', bulbs: [{ x: 1.0, z: 1.05 }],
    edges: { x0: true, x1: true, z0: false, z1: true },
  }, 'ceil-zaguan');
  flat(-0.6, -10, 0.6, -2.2, Hh, false, ceilPlaster, {
    seed: 52, kind: 'ceiling', leaks: [{ x: 0.55, z: 1.3, r: 0.38 }],
    edges: { x0: true, x1: true, z0: true, z1: false },
  }, 'ceil-corr');
  // entablado con la sombra de contacto de cada viga pintada en su overlay
  const beamZ = Array.from({ length: 8 }, (_, i) => -7.2 + i * 0.62);
  flat(0.75, -7.5, 5, -2.5, Hb, false, boards, {
    seed: 57, kind: 'boards', pxPerM: 64,
    beams: [...beamZ.map((z) => ({ z: z + 7.5, d: 0.13 })), { z: -2.62 + 7.5, d: 0.2 }],
  }, 'ceil-bed');
  // vigas irregulares
  beamZ.forEach((z, i) => {
    const h = 0.15 + ((i * 37) % 5) * 0.01;
    group.add(mesh(boxGeometry(4.3, h, 0.13), beamWood, 2.875, Hb - h / 2, z, { rx: ((i % 3) - 1) * 0.01, ry: ((i % 2) - 0.5) * 0.008 }));
  });
  // la viga maestra junto a la pared de la ventana
  group.add(mesh(boxGeometry(4.3, 0.22, 0.2), beamWood, 2.875, Hb - 0.11, -2.62));

  // ---------------- Mochetas ----------------
  // puerta del dormitorio (muro de 15 cm entre x=0.6 y x=0.75)
  face([[0.6, 0, -5.45], [0.75, 0, -5.45], [0.75, 2.1, -5.45], [0.6, 2.1, -5.45]], nZ, jambMat, 'jamb');
  face([[0.75, 0, -4.55], [0.6, 0, -4.55], [0.6, 2.1, -4.55], [0.75, 2.1, -4.55]], nNZ, jambMat, 'jamb');
  face([[0.6, 2.1, -5.45], [0.75, 2.1, -5.45], [0.75, 2.1, -4.55], [0.6, 2.1, -4.55]], nNY, jambMat, 'jamb');
  // hueco del fondo (cortina) y portón (muro exterior de 45 cm): los lados van con su
  // zócalo junto a las paredes del pasillo y del zaguán; aquí, el dintel
  face([[-0.45, 2.05, -10], [0.45, 2.05, -10], [0.45, 2.05, -10.15], [-0.45, 2.05, -10.15]], nNY, jambMat, 'jamb');
  face([[-0.55, 2.2, 0], [0.55, 2.2, 0], [0.55, 2.2, 0.45], [-0.55, 2.2, 0.45]], nNY, jambMat, 'jamb');
  // ventana (muro exterior)
  const W = L.WINDOW, zi = L.BED.z1, zo = L.BED.z1 + L.EXT_T;
  face([[W.x0, W.y0, zi], [W.x0, W.y0, zo], [W.x0, W.y1, zo], [W.x0, W.y1, zi]], nX, bedJamb, 'bedJamb');
  face([[W.x1, W.y0, zo], [W.x1, W.y0, zi], [W.x1, W.y1, zi], [W.x1, W.y1, zo]], nNX, bedJamb, 'bedJamb');
  face([[W.x0, W.y1, zi], [W.x1, W.y1, zi], [W.x1, W.y1, zo], [W.x0, W.y1, zo]], nNY, bedJamb, 'bedJamb');
  // alféizar de madera
  group.add(mesh(boxGeometry(W.x1 - W.x0 + 0.06, 0.035, L.EXT_T + 0.04), sill, (W.x0 + W.x1) / 2, W.y0 + 0.0175, zi + L.EXT_T / 2 - 0.02));

  // ---------------- Rodapiés (barro en zaguán y pasillo, pino en el dormitorio; el baño no lleva) ----------------
  group.add(buildSkirting({ lib }));

  // ---------------- Cocina a oscuras tras la cortina ----------------
  const K0 = { x0: -1.4, x1: 1.4, z0: -12.6, z1: -10.15 };
  const kWall = (A, B, holes) => {
    const { geometry } = wallGeometry(A, B, 0, Hh, holes);
    add(geometry, kitchenMat, 'kitchen');
  };
  kWall([K0.x0, K0.z0], [K0.x1, K0.z0], []);
  kWall([K0.x0, K0.z1], [K0.x0, K0.z0], []);
  kWall([K0.x1, K0.z0], [K0.x1, K0.z1], []);
  kWall([K0.x1, K0.z1], [K0.x0, K0.z1], [{ s0: 0.95, s1: 1.85, h0: 0, h1: 2.05 }]);
  add(flatGeometry(K0.x0, K0.z0, K0.x1, K0.z1, 0, true), terracotta, 'kitchen-floor');
  add(flatGeometry(K0.x0, K0.z0, K0.x1, K0.z1, Hh, false), kitchenMat, 'kitchen');
  // mesa, sillas y campana de chimenea (solo siluetas en la penumbra)
  const kWood = simple.darkWood;
  group.add(mesh(boxGeometry(1.1, 0.05, 0.7), kWood, 0.2, 0.76, -11.5));
  for (const [x, z] of [[-0.3, -11.25], [-0.3, -11.75], [0.7, -11.25], [0.7, -11.75]]) group.add(mesh(boxGeometry(0.05, 0.74, 0.05), kWood, x, 0.37, z));
  group.add(mesh(boxGeometry(0.42, 0.04, 0.4), kWood, -0.65, 0.45, -11.5));
  group.add(mesh(boxGeometry(0.04, 0.5, 0.4), kWood, -0.86, 0.7, -11.5));
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.9, 0.9, 4, 1, true), kitchenMat);
  hood.position.set(0, 2.1, -12.2);
  hood.rotation.y = Math.PI / 4;
  hood.scale.set(1.3, 1, 0.6);
  group.add(hood);

  return { group, study, alcove };
}
