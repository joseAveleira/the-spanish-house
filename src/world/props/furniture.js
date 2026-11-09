// Muebles hechos a mano: palanganero, silla de anea, baúl y perchero.
import * as THREE from 'three';
import { boxGeometry, lathe, tube, mesh } from '../geometry.js';

// ---------------------------------------------------------------------------
// Palanganero de hierro con jofaina esmaltada y toalla de hilo
// ---------------------------------------------------------------------------
export function washstand(R, { towel: withTowel = true } = {}) {
  const g = new THREE.Group();
  const iron = R.simple.iron;
  const ringY = 0.78;
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const c = Math.cos(a), s = Math.sin(a);
    g.add(mesh(tube([[c * 0.24, 0, s * 0.24], [c * 0.2, 0.15, s * 0.2], [c * 0.15, 0.45, s * 0.15], [c * 0.19, ringY, s * 0.19]], 0.008, 24, 6), iron, 0, 0, 0));
  }
  g.add(mesh(new THREE.TorusGeometry(0.19, 0.008, 6, 40), iron, 0, ringY, 0, { rx: Math.PI / 2 }));
  g.add(mesh(new THREE.TorusGeometry(0.155, 0.007, 6, 36), iron, 0, 0.26, 0, { rx: Math.PI / 2 }));
  // barra para la toalla (detrás): travesaño recto a 0.98 (la toalla de Blender cuelga de ahí)
  for (const sx of [-1, 1]) g.add(mesh(tube([[sx * 0.16, ringY, -0.12], [sx * 0.15, 0.93, -0.145], [sx * 0.12, 0.98, -0.16]], 0.006, 12, 6), iron, 0, 0, 0));
  g.add(mesh(tube([[-0.12, 0.98, -0.16], [0.12, 0.98, -0.16]], 0.006, 4, 6), iron, 0, 0, 0));
  const basin = lathe([[0.0, 0.0], [0.07, 0.0], [0.11, 0.03], [0.165, 0.075], [0.2, 0.095], [0.205, 0.1], [0.198, 0.102], [0.16, 0.08], [0.105, 0.036], [0.065, 0.008], [0.0, 0.008]], 40);
  g.add(mesh(basin, R.simple.enamelWhite, 0, ringY - 0.06, 0));
  g.add(mesh(new THREE.TorusGeometry(0.203, 0.005, 6, 40), R.simple.enamelBlue, 0, ringY + 0.04, 0, { rx: Math.PI / 2 }));
  if (!withTowel) return g;
  // toalla colgada
  const tw = new THREE.PlaneGeometry(0.22, 0.34, 4, 8);
  const tp = tw.attributes.position;
  for (let i = 0; i < tp.count; i++) tp.setZ(i, Math.sin(tp.getX(i) * 30) * 0.006 + Math.pow((0.17 - tp.getY(i)) / 0.34, 2) * 0.01);
  tw.computeVertexNormals();
  const towel = new THREE.Mesh(tw, R.mats.towel);
  towel.position.set(0, 0.98 - 0.17, -0.168);
  towel.castShadow = true;
  g.add(towel);
  return g;
}

// ---------------------------------------------------------------------------
// Silla de enea (cara hacia +Z)
// ---------------------------------------------------------------------------
export function rushChair(R) {
  const g = new THREE.Group();
  const wood = R.mats.chairWood;
  const legF = lathe([[0.0, 0], [0.016, 0], [0.017, 0.02], [0.013, 0.12], [0.017, 0.14], [0.014, 0.3], [0.018, 0.42], [0.0, 0.44]], 10);
  const W = 0.42, D = 0.38, sy = 0.44;
  for (const x of [-W / 2 + 0.02, W / 2 - 0.02]) {
    g.add(mesh(legF, wood, x, 0, D / 2 - 0.02));
    g.add(mesh(boxGeometry(0.03, 0.92, 0.035, { swap: true }), wood, x * 0.92, 0.46, -D / 2 + 0.02, { rx: -0.08 }));
    g.add(mesh(new THREE.SphereGeometry(0.02, 10, 8), wood, x * 0.92, 0.935, -D / 2 - 0.02));
  }
  for (const y of [0.12, 0.25]) {
    g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, W - 0.04, 6), wood, 0, y, D / 2 - 0.02, { rz: Math.PI / 2 }));
    for (const x of [-W / 2 + 0.02, W / 2 - 0.02]) g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, D - 0.04, 6), wood, x, y + 0.03, 0, { rx: Math.PI / 2 }));
  }
  for (const y of [0.6, 0.74, 0.87]) g.add(mesh(boxGeometry(W * 0.86, 0.06, 0.016), wood, 0, y, -D / 2 - 0.005 - (y - 0.46) * 0.08));
  const seat = new THREE.Mesh(new THREE.BoxGeometry(W - 0.02, 0.035, D), [R.mats.chairWood, R.mats.chairWood, R.mats.rush, R.mats.chairWood, R.mats.chairWood, R.mats.chairWood]);
  seat.position.set(0, sy, 0);
  seat.castShadow = seat.receiveShadow = true;
  seat.userData.multi = true;
  g.add(seat);
  return g;
}

// ---------------------------------------------------------------------------
// Baúl de madera con tapa abombada y flejes de hierro (largo en X)
// ---------------------------------------------------------------------------
export function trunk(R) {
  const g = new THREE.Group();
  const wood = R.mats.trunkWood, iron = R.simple.rustyIron;
  const L = 0.84, Wd = 0.44, H = 0.38;
  g.add(mesh(boxGeometry(L, H, Wd), wood, 0, H / 2, 0));
  const lid = new THREE.CylinderGeometry(Wd / 2, Wd / 2, L, 24, 1, false, 0, Math.PI);
  g.add(mesh(lid, wood, 0, H, 0, { rz: Math.PI / 2, sv: [1, 1, 0.45] }));
  for (const x of [-0.3, 0, 0.3]) {
    g.add(mesh(new THREE.BoxGeometry(0.035, H + 0.004, Wd + 0.006), iron, x, H / 2, 0));
    g.add(mesh(new THREE.CylinderGeometry(Wd / 2 + 0.003, Wd / 2 + 0.003, 0.035, 24, 1, false, 0, Math.PI), iron, x, H, 0, { rz: Math.PI / 2, sv: [1, 1, 0.45] }));
  }
  g.add(mesh(new THREE.BoxGeometry(0.08, 0.1, 0.01), iron, 0, H - 0.02, Wd / 2 + 0.005));
  return g;
}

// ---------------------------------------------------------------------------
// Perchero de pared con abrigo negro, boina y bastón (de lejos parece alguien)
// Cara hacia +Z local (pegado a la pared en z=0).
// ---------------------------------------------------------------------------
export function coatRack(R) {
  const g = new THREE.Group();
  const wood = R.simple.darkWood;
  g.add(mesh(boxGeometry(0.85, 0.09, 0.022), wood, 0, 1.74, 0.011));
  for (const x of [-0.3, 0, 0.3]) g.add(mesh(tube([[x, 1.74, 0.02], [x, 1.75, 0.07], [x, 1.79, 0.09]], 0.006, 8, 6), R.simple.brass, 0, 0, 0));
  // abrigo
  const prof = [];
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const y = 0.75 + t * 0.93;
    const r = t < 0.8 ? 0.21 - t * 0.04 : 0.178 - (t - 0.8) * 0.75;
    prof.push([Math.max(0.03, r), y]);
  }
  prof.push([0.0, 1.7]);
  const coat = lathe(prof, 32);
  const p = coat.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.06 * Math.sin(a * 9) * (1.7 - y);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  coat.computeVertexNormals();
  const coatMesh = mesh(coat, R.mats.wool, 0.28, 0.0, 0.1, { sv: [1, 1, 0.5] });
  g.add(coatMesh);
  for (const s of [-1, 1]) g.add(mesh(new THREE.CapsuleGeometry(0.042, 0.58, 4, 8), R.mats.wool, 0.28 + s * 0.165, 1.25, 0.1, { rz: s * 0.06, sv: [1, 1, 0.75] }));
  g.add(mesh(new THREE.TorusGeometry(0.075, 0.025, 6, 16, Math.PI), R.mats.wool, 0.28, 1.66, 0.11, { rx: -Math.PI / 2 - 0.3, sv: [1, 1, 0.6] }));
  // boina colgada, plana contra la pared
  g.add(mesh(new THREE.SphereGeometry(0.13, 24, 12), R.mats.beret, -0.02, 1.7, 0.04, { sv: [1, 0.24, 1], rx: Math.PI / 2 - 0.15 }));
  g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.02, 6), R.mats.beret, -0.02, 1.7, 0.075, { rx: Math.PI / 2 }));
  // bastón apoyado
  g.add(mesh(tube([[-0.64, 0, 0.17], [-0.65, 0.5, 0.11], [-0.66, 0.85, 0.06], [-0.61, 0.93, 0.05], [-0.57, 0.9, 0.06]], 0.011, 24, 6), R.mats.trunkWood, 0, 0, 0));
  return g;
}
