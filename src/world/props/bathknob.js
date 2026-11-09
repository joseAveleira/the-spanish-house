// Herraje de las puertas de pomo (la del baño y la C) y lo del puzle: el pomo de loza con su
// cuadradillo, las rosetas (con el agujero cuadrado; la del baño, con la mirilla roja de
// «ocupado» por fuera y la condena por dentro).
import * as THREE from 'three';
import { lathe, mesh } from '../geometry.js';

// medidas del pomo (metros): el cuadradillo sale por -Z desde la base del cuello
export const KNOB = { spindle: 0.085, square: 0.007, ball: 0.025, ballZ: 0.031, length: 0.052 };

// Pomo de loza blanca con cuello de latón y su cuadradillo de hierro (el de la puerta C es igual
// que el que le falta a la del baño). Origen en la base del cuello (donde toca la roseta), +Z
// hacia fuera (hacia la mano).
export function bathKnob(R) {
  const g = new THREE.Group();
  g.name = 'bathKnob';
  // lathe() gira alrededor de Y: luego se tumba a +Z
  const neck = lathe([[0, 0], [0.0115, 0], [0.0122, 0.003], [0.0118, 0.008], [0.0092, 0.0115], [0.0082, 0.013], [0, 0.013]], 20);
  const ball = lathe([[0, 0.012], [0.0078, 0.012], [0.012, 0.016], [0.018, 0.021], [0.0225, 0.027], [0.025, 0.033],
    [0.0242, 0.039], [0.0205, 0.0445], [0.0145, 0.049], [0.0072, 0.0515], [0, 0.052]], 26);
  for (const geo of [neck, ball]) geo.rotateX(Math.PI / 2);
  g.add(mesh(neck, R.simple.brass, 0, 0, 0));
  g.add(mesh(ball, R.simple.porcelain, 0, 0, 0));
  // el prisionero del cuello (el tornillito que lo sujeta al cuadradillo): por él se ve si gira
  const screw = new THREE.CylinderGeometry(0.0017, 0.0017, 0.0024, 8);
  screw.rotateZ(Math.PI / 2);
  g.add(mesh(screw, R.simple.iron, 0.0112, 0, 0.0065));
  // el cuadradillo, gastado en la punta
  const sq = new THREE.BoxGeometry(KNOB.square, KNOB.square, KNOB.spindle);
  sq.translate(0, 0, -KNOB.spindle / 2 + 0.002);
  g.add(mesh(sq, R.simple.iron, 0, 0, 0));
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

// Roseta de latón con el agujero cuadrado (y, en la del baño, debajo, la mirilla de la condena:
// roja = ocupado; o por dentro, la palomilla para echarla; plain: sin condena). Origen en la
// madera, cara hacia +Z.
export function bathRose(R, { inside = false, plain = false } = {}) {
  const g = new THREE.Group();
  const rose = lathe([[0, 0], [0.028, 0], [0.028, 0.0028], [0.0262, 0.0055], [0.0225, 0.0065], [0.0072, 0.0065], [0.0062, 0.0058], [0, 0.0058]], 28);
  rose.rotateX(Math.PI / 2);
  g.add(mesh(rose, R.simple.brass, 0, 0, 0, { cast: false }));
  // el agujero: negro, del tamaño justo del cuadradillo
  const hole = mesh(new THREE.PlaneGeometry(0.0082, 0.0082), R.simple.void, 0, 0, 0.0061, { cast: false });
  g.add(hole);
  if (plain) return { group: g, hole, indicator: null };
  // condena: placa pequeña debajo
  const small = lathe([[0, 0], [0.016, 0], [0.016, 0.002], [0.0145, 0.0042], [0, 0.0042]], 22);
  small.rotateX(Math.PI / 2);
  g.add(mesh(small, R.simple.brass, 0, -0.072, 0, { cast: false }));
  let indicator = null;
  if (inside) {
    // palomilla para echar la condena
    const tab = new THREE.BoxGeometry(0.018, 0.0055, 0.006);
    tab.translate(0, 0, 0.0072);
    g.add(mesh(tab, R.simple.brass, 0, -0.072, 0, { cast: false }));
  } else {
    // mirilla: ranura con el disco rojo de «ocupado»
    const slot = mesh(new THREE.PlaneGeometry(0.013, 0.0055), R.simple.void, 0, -0.072, 0.0043, { cast: false });
    g.add(slot);
    indicator = new THREE.Mesh(new THREE.PlaneGeometry(0.0108, 0.0038), new THREE.MeshStandardMaterial({ name: 'occupied', color: 0x9a1810, roughness: 0.5 }));
    indicator.position.set(0, -0.072, 0.0045);
    indicator.userData.dynamic = true;
    g.add(indicator);
  }
  return { group: g, hole, indicator };
}
