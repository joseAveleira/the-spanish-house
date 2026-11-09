// Candeleros: la palmatoria de esmalte que lleva el jugador y el candelero de latón.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeometry, lathe, mesh } from '../geometry.js';
import { mulberry32 } from '../../lib/noise.js';

// ---------------------------------------------------------------------------
// Velas
// ---------------------------------------------------------------------------
export function palmatoria(R) {
  const g = new THREE.Group();
  const dish = lathe([[0, 0], [0.06, 0], [0.066, 0.006], [0.064, 0.012], [0.058, 0.008], [0.02, 0.006], [0.018, 0.03], [0.014, 0.034], [0.0, 0.034]], 32);
  g.add(mesh(dish, R.simple.enamelWhite, 0, 0, 0));
  g.add(mesh(new THREE.TorusGeometry(0.0645, 0.003, 6, 32), R.simple.enamelBlue, 0, 0.0095, 0, { rx: Math.PI / 2 }));
  // asa de aro (se mete el índice) con pestaña para el pulgar
  const loop = new THREE.Vector3(0.078, 0.012, 0);
  g.add(mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 16), R.simple.enamelWhite, loop.x, loop.y, 0));
  g.add(mesh(boxGeometry(0.026, 0.0035, 0.017), R.simple.enamelWhite, loop.x + 0.006, loop.y + 0.0215, 0, { rz: -0.22 }));
  // la vela (siempre a la vista en VR): pozo derretido arriba con el borde desigual, dos
  // goterones, y la cera que solo se enciende arriba, donde la traspasa la llama
  const candleH = 0.085, base = 0.034;
  const body = lathe([[0, 0], [0.011, 0], [0.0108, 0.07], [0.0106, 0.0835], [0.0099, 0.085], [0.008, 0.0818], [0, 0.0808]], 20);
  const bp = body.attributes.position, wr = mulberry32(23), ph = [wr() * 6, wr() * 6];
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i);
    if (y < 0.083) continue;
    const a = Math.atan2(bp.getZ(i), bp.getX(i)), k = 1 + 0.035 * Math.sin(a * 3 + ph[0]) + 0.02 * Math.sin(a * 7 + ph[1]);
    bp.setXYZ(i, bp.getX(i) * k, y - 0.0012 * (0.5 + 0.5 * Math.sin(a * 2 + ph[1])), bp.getZ(i) * k);
  }
  const drips = [[0.6, 0.0105, 0.071], [2.9, 0.0075, 0.074]].map(([a, len, y]) => {
    const d = new THREE.CapsuleGeometry(0.0022, len, 3, 6);
    d.scale(1, 1, 0.7);
    d.translate(Math.cos(a) * 0.0102, y, Math.sin(a) * 0.0102);
    return d;
  });
  const wax = new THREE.MeshStandardMaterial({ name: 'handWax', color: 0xeee3cb, roughness: 0.62, emissive: 0xff8a3c, emissiveIntensity: 0.9 });
  wax.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWaxY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvWaxY = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWaxY;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	totalEmissiveRadiance *= smoothstep( 0.045, 0.085, vWaxY ) * ( 0.5 + 0.5 * smoothstep( 0.074, 0.085, vWaxY ) );`);
  };
  wax.customProgramCacheKey = () => 'handWax-v1';
  g.add(mesh(mergeGeometries([body, ...drips]), wax, 0, base, 0));
  // pabilo: recto al salir de la cera, doblado arriba, con la punta encendida
  const wy = base + 0.0808;
  g.add(mesh(new THREE.CylinderGeometry(0.0011, 0.0012, 0.007, 6), R.simple.wick, 0, wy + 0.0035, 0));
  const bend = new THREE.Group();
  bend.position.set(0, wy + 0.007, 0);
  bend.rotation.z = -0.5;
  bend.add(mesh(new THREE.CylinderGeometry(0.0009, 0.0011, 0.005, 6), R.simple.wick, 0, 0.0025, 0));
  const tip = mesh(new THREE.SphereGeometry(0.0011, 6, 4), new THREE.MeshBasicMaterial({ name: 'wickTip', color: 0xff5a1a }), 0, 0.005, 0, { cast: false });
  bend.add(tip);
  g.add(bend);
  const anchor = new THREE.Object3D();
  anchor.position.set(0, base + candleH + 0.017, 0);
  g.add(anchor);
  return { group: g, anchor, loop, glow: { wax, tip } };
}

export function brassCandlestick(R) {
  const g = new THREE.Group();
  const prof = lathe([[0, 0], [0.055, 0], [0.056, 0.006], [0.045, 0.014], [0.02, 0.022], [0.012, 0.035], [0.017, 0.05], [0.009, 0.07], [0.008, 0.11], [0.014, 0.12], [0.009, 0.135], [0.018, 0.142], [0.02, 0.15], [0.012, 0.152], [0.0, 0.152]], 32);
  g.add(mesh(prof, R.simple.brass, 0, 0, 0));
  const ch = 0.11;
  g.add(mesh(new THREE.CylinderGeometry(0.0105, 0.011, ch, 16), R.simple.wax, 0, 0.152 + ch / 2, 0));
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7;
    g.add(mesh(new THREE.CapsuleGeometry(0.0028, 0.012 + i * 0.006, 3, 6), R.simple.wax, Math.cos(a) * 0.0105, 0.152 + ch - 0.012 - i * 0.004, Math.sin(a) * 0.0105));
  }
  g.add(mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.012, 6), R.simple.wick, 0, 0.152 + ch + 0.005, 0));
  const anchor = new THREE.Object3D();
  anchor.position.set(0, 0.152 + ch + 0.017, 0);
  g.add(anchor);
  return { group: g, anchor };
}
