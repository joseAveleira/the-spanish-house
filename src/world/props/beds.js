// Camas: la colcha que cae por los lados (hecha) y el colchón enrollado.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mesh } from '../geometry.js';

// ---------------------------------------------------------------------------
// Ropa de cama: colchón, colcha de ganchillo con el bulto de la almohada larga
// y el embozo de la sábana. Espacio local: largo en X (cabecero en +X).
// ---------------------------------------------------------------------------
function spreadGeometry({ x0, x1, halfW, topY, hemY, bump, folds = 0.022, hang = true, lift = 0 }) {
  const cs = [];
  const r = 0.045;
  const sideN = hang ? 10 : 3, arcN = 6, topN = 16;
  const lowY = hang ? hemY : topY - 0.07;
  for (let i = 0; i <= sideN; i++) {
    const t = i / sideN;
    cs.push([-halfW - (hang ? 0.035 : 0.005) * (1 - t), lowY + (topY - r - lowY) * t, hang ? 1 - t : 0]);
  }
  for (let i = 1; i <= arcN; i++) {
    const a = Math.PI - (i / arcN) * (Math.PI / 2);
    cs.push([-halfW + r + Math.cos(a) * r, topY - r + Math.sin(a) * r, 0]);
  }
  for (let i = 1; i < topN; i++) cs.push([-halfW + r + 2 * (halfW - r) * (i / topN), topY, 0]);
  for (let i = 0; i <= arcN; i++) {
    const a = Math.PI / 2 - (i / arcN) * (Math.PI / 2);
    cs.push([halfW - r + Math.cos(a) * r, topY - r + Math.sin(a) * r, 0]);
  }
  for (let i = 1; i <= sideN; i++) {
    const t = i / sideN;
    cs.push([halfW + (hang ? 0.035 : 0.005) * t, topY - r - (topY - r - lowY) * t, hang ? t : 0]);
  }
  const us = [0];
  for (let i = 1; i < cs.length; i++) us.push(us[i - 1] + Math.hypot(cs[i][0] - cs[i - 1][0], cs[i][1] - cs[i - 1][1]));
  const nx = 56, Wn = cs.length;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nx; j++) {
    const x = x0 + ((x1 - x0) * j) / nx;
    let b = 0;
    if (bump && x > bump.x0 && x < bump.x1) {
      const t = (x - bump.x0) / (bump.x1 - bump.x0);
      b = bump.h * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.25)), 1.4) * (t > 0.8 ? 1 - (t - 0.8) * 2.5 : 1);
    }
    for (let i = 0; i < Wn; i++) {
      let [z, y, hg] = cs[i];
      const edge = Math.min(1, Math.max(0, (halfW + 0.02 - Math.abs(z)) / 0.12));
      y += b * edge + lift;
      if (hg > 0) {
        const f = Math.sin(x * 19 + (z > 0 ? 1.3 : 0)) * 0.6 + Math.sin(x * 41 + 0.7) * 0.4;
        z += Math.sign(z) * folds * f * hg;
        y += 0.008 * Math.sin(x * 23 + z * 7) * hg;
      }
      // pequeñas arrugas en la parte de arriba
      y += 0.004 * Math.sin(x * 13 + z * 9) * (1 - hg);
      pos.push(x, y, z);
      uv.push(us[i], x - x0);
    }
  }
  for (let j = 0; j < nx; j++) {
    for (let i = 0; i < Wn - 1; i++) {
      const a = j * Wn + i, b2 = a + 1, c = a + Wn, d = c + 1;
      idx.push(a, b2, c, b2, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function madeBed(R, { baseY = 0.4, len = 1.94, halfW = 0.44 } = {}) {
  const g = new THREE.Group();
  const top = baseY + 0.22;
  g.add(mesh(new RoundedBoxGeometry(len - 0.04, 0.2, halfW * 2 - 0.02, 3, 0.05), R.mats.ticking, 0, baseY + 0.1, 0));
  const spread = spreadGeometry({ x0: -len / 2 + 0.01, x1: len / 2 - 0.06, halfW, topY: top + 0.012, hemY: 0.17, bump: { x0: len / 2 - 0.5, x1: len / 2 - 0.04, h: 0.1 } });
  g.add(mesh(spread, R.mats.crochet, 0, 0, 0));
  const fold = spreadGeometry({ x0: len / 2 - 0.68, x1: len / 2 - 0.46, halfW: halfW + 0.006, topY: top + 0.018, hemY: 0, bump: null, hang: false });
  g.add(mesh(fold, R.mats.sheet, 0, 0, 0));
  return { group: g, topY: top + 0.012 };
}

export function rolledMattressBed(R, { baseY = 0.4, len = 1.94, halfW = 0.44 } = {}) {
  const g = new THREE.Group();
  const r = 0.17;
  const roll = mesh(new THREE.CylinderGeometry(r, r, halfW * 2 - 0.04, 28, 1, true), R.mats.tickingRoll, len / 2 - 0.35, baseY + r, 0, { rx: Math.PI / 2 });
  g.add(roll);
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CircleGeometry(r, 28), R.mats.spiral, len / 2 - 0.35, baseY + r, s * (halfW - 0.02), { ry: s > 0 ? 0 : Math.PI }));
    g.add(mesh(new THREE.TorusGeometry(r + 0.004, 0.007, 6, 28), R.simple.rope, len / 2 - 0.35, baseY + r, s * 0.22));
  }
  g.add(mesh(new RoundedBoxGeometry(0.34, 0.07, halfW * 2 - 0.14, 3, 0.03), R.mats.blanket, -len / 2 + 0.3, baseY + 0.035, 0));
  return g;
}
