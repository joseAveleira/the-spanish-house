// La llave de la puerta C: llave de hierro de paletón (de las de cerradura embutida), con la
// anilla en forma de trébol y un trozo de cinta morada, deshilachada, atado a ella (así la
// guardaba la abuela; y así se ve en el suelo a la luz de una vela).
// Origen en la punta (lo que entra primero); el eje de la llave es +Z, de la punta a la anilla;
// el paletón sale hacia -Y (cuelga, como en la bocallave).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from '../geometry.js';
import { V3, _ni } from './common.js';

export const KEY = { len: 0.108, shank: 0.066, tip: V3(0, 0, 0), axis: [0, 0, 1] };

let _keyGeo = null;
function keyGeometry() {
  if (_keyGeo) return _keyGeo;
  const parts = [];
  // la caña: un poco más gruesa junto a la anilla, con un collarín
  const shank = new THREE.CylinderGeometry(0.0034, 0.0038, KEY.shank, 10);
  shank.rotateX(Math.PI / 2);
  shank.translate(0, 0, KEY.shank / 2);
  parts.push(shank);
  const collar = new THREE.TorusGeometry(0.0044, 0.0014, 6, 12);
  collar.translate(0, 0, KEY.shank - 0.004);
  parts.push(collar);
  // el paletón: placa con dos guardas (muescas) cerca de la punta
  const bit = new THREE.Shape();
  bit.moveTo(0, 0); bit.lineTo(0.0175, 0); bit.lineTo(0.0175, 0.004); bit.lineTo(0.0125, 0.004);
  bit.lineTo(0.0125, 0.008); bit.lineTo(0.0175, 0.008); bit.lineTo(0.0175, 0.0135); bit.lineTo(0.006, 0.0135);
  bit.lineTo(0.006, 0.0105); bit.lineTo(0, 0.0105); bit.lineTo(0, 0);
  const bg = new THREE.ExtrudeGeometry(bit, { depth: 0.0028, bevelEnabled: false });
  bg.translate(0, 0, -0.0014);
  bg.rotateY(-Math.PI / 2); // la placa en el plano YZ
  bg.rotateX(Math.PI / 2); // de la caña hacia -Y
  bg.translate(0, -0.002, 0.0015);
  parts.push(bg);
  // la anilla: trébol de tres lóbulos hecho con tres toros, en el plano YZ
  const z0 = KEY.shank + 0.003;
  for (const [dy, dz, r] of [[0, 0.016, 0.0095], [0.0095, 0.03, 0.0082], [-0.0095, 0.03, 0.0082]]) {
    const t = new THREE.TorusGeometry(r, 0.0021, 6, 18);
    t.rotateY(Math.PI / 2);
    t.translate(0, dy, z0 + dz);
    parts.push(t);
  }
  const knot = new THREE.SphereGeometry(0.003, 8, 6);
  knot.translate(0, 0, z0 + 0.008);
  parts.push(knot);
  _keyGeo = mergeGeometries(parts.map(_ni));
  _keyGeo.computeBoundingSphere();
  return _keyGeo;
}

// la cinta: dos cabos que cuelgan de la anilla (planos doblados, de doble cara)
function ribbonGeometry() {
  const g = new THREE.PlaneGeometry(0.009, 0.075, 1, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), u = (0.0375 - y) / 0.075; // 0 arriba, 1 abajo
    p.setXYZ(i, p.getX(i) + Math.sin(u * 2.4) * 0.006, y, Math.sin(u * 3.1) * 0.004 + u * u * 0.01);
  }
  g.translate(0, -0.0375, 0);
  g.computeVertexNormals();
  return g;
}

export function oldKey(R) {
  const g = new THREE.Group();
  g.name = 'oldKey';
  const iron = R.mats.rustIron || (R.mats.rustIron = new THREE.MeshStandardMaterial({ name: 'rustIron', color: 0x3b2c22, roughness: 0.72, metalness: 0.65 }));
  g.add(mesh(keyGeometry(), iron, 0, 0, 0));
  const silk = R.mats.ribbon || (R.mats.ribbon = new THREE.MeshStandardMaterial({ name: 'ribbon', color: 0x4a1838, roughness: 0.6, side: THREE.DoubleSide }));
  const rg = ribbonGeometry();
  for (const [x, rz] of [[0.0012, 0.25], [-0.0012, -0.18]]) {
    const r = mesh(rg, silk, x, -0.002, KEY.shank + 0.037, { rz });
    r.rotation.x = 0.35;
    g.add(r);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}
