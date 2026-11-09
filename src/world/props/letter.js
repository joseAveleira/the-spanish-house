// La carta del médico y su sobre (mallas). Una malla, un material y una llamada de dibujo por
// objeto; origen en el centro, el plano en XY mirando a +Z (el anverso), con sombras.
//
// API
//   letterSheet(map) → THREE.Mesh: folio de 0,215 × 0,315 m que estuvo doblado en tres (dos
//       pliegues en zigzag a 1/3 y 2/3 de la altura, ±3,5 mm) y algo combado. Anverso: la carta;
//       dorso: papel liso (el rincón LETTER_BACK_UV de la misma textura). En z ocupa unos ±5 mm.
//   envelope(map)    → THREE.Mesh: sobre de 0,225 × 0,115 m. Anverso (+Z: dirección, sellos y
//       matasellos) y reverso (−Z: solapas, la de arriba rasgada) a 0,5 mm; un poco combado.
//   `map` = la textura (letterTexture / envelopeTexture) o directamente un material.
//   letterMaterial(map), envelopeMaterial(map) → MeshStandardMaterial mate (roughness 0,9).
//   LETTER_SIZE = [0.215, 0.315], ENVELOPE_SIZE = [0.225, 0.115] (ancho, alto en metros).
import * as THREE from 'three';
import { LETTER_BACK_UV, ENVELOPE_UV } from '../textures/letter.js';

export const LETTER_SIZE = [0.215, 0.315];
export const ENVELOPE_SIZE = [0.225, 0.115];

const material = (map, name) => (map?.isMaterial ? map : new THREE.MeshStandardMaterial({ name, map, roughness: 0.9, metalness: 0 }));
export const letterMaterial = (map) => material(map, 'letter');
export const envelopeMaterial = (map) => material(map, 'envelope');

const lerp = (a, b, t) => a + (b - a) * t;
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));

// Lámina de dos caras sobre una rejilla xs × ys con altura z(x, y): el anverso desplazado
// `front` y el dorso `back` a lo largo de la normal (el dorso con la normal y el orden al revés).
// `rim`: añade los cantos (tiras finas alrededor) con esa UV.
function sheetGeometry(xs, ys, zf, uvFront, uvBack, { front = 0, back = 0, rim = null } = {}) {
  const nx = xs.length, ny = ys.length, n = nx * ny;
  const base = new Float32Array(n * 3), idx = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) base.set([xs[i], ys[j], zf(xs[i], ys[j])], (j * nx + i) * 3);
  }
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', new THREE.BufferAttribute(base, 3));
  tmp.setIndex(idx);
  tmp.computeVertexNormals();
  const nrm = tmp.attributes.normal.array;
  const pos = [], nor = [], uv = [], index = [];
  const face = (off, sign, uvf) => {
    const o = pos.length / 3;
    for (let v = 0; v < n; v++) {
      const k = v * 3, x = base[k], y = base[k + 1];
      pos.push(x + nrm[k] * off, y + nrm[k + 1] * off, base[k + 2] + nrm[k + 2] * off);
      nor.push(nrm[k] * sign, nrm[k + 1] * sign, nrm[k + 2] * sign);
      uv.push(...uvf(x, y));
    }
    for (let t = 0; t < idx.length; t += 3) {
      if (sign > 0) index.push(o + idx[t], o + idx[t + 1], o + idx[t + 2]);
      else index.push(o + idx[t], o + idx[t + 2], o + idx[t + 1]);
    }
    return o;
  };
  const f0 = face(front, 1, uvFront);
  const b0 = face(-back, -1, uvBack);
  if (rim) {
    // contorno en orden antihorario visto desde +Z
    const ring = [];
    for (let i = 0; i < nx; i++) ring.push(i);
    for (let j = 1; j < ny; j++) ring.push(j * nx + nx - 1);
    for (let i = nx - 2; i >= 0; i--) ring.push((ny - 1) * nx + i);
    for (let j = ny - 2; j > 0; j--) ring.push(j * nx);
    for (let r = 0; r < ring.length; r++) {
      const a = ring[r], b = ring[(r + 1) % ring.length];
      const ex = base[b * 3] - base[a * 3], ey = base[b * 3 + 1] - base[a * 3 + 1], l = Math.hypot(ex, ey) || 1;
      const o = pos.length / 3;
      for (const v of [f0 + a, f0 + b, b0 + b, b0 + a]) {
        pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]);
        nor.push(ey / l, -ex / l, 0); // hacia fuera
        uv.push(rim[0], rim[1]);
      }
      index.push(o, o + 2, o + 1, o, o + 3, o + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

function finish(geo, mat, name) {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------
// La hoja: doblada en tres (zigzag), los paneles algo vencidos y una esquina abarquillada
// ---------------------------------------------------------------------------
export function letterSheet(map) {
  const [W, H] = LETTER_SIZE;
  const c = H / 6, A = 0.0035, e = 0.003; // pliegues a ±H/6 del centro (1/3 y 2/3)
  const ys = [-H / 2, -0.12, -0.088, -c - e, -c, -c + e, -0.026, 0, 0.026, c - e, c, c + e, 0.088, 0.12, H / 2];
  const xs = steps(-W / 2, W / 2, 10);
  const fold = (y) => {
    if (y > c) { const t = (y - c) / (H / 2 - c); return A * (1 - 0.75 * t) - 0.0006 * Math.sin(Math.PI * t); }
    if (y < -c) { const t = (-c - y) / (H / 2 - c); return -A * (1 - 0.75 * t) + 0.0006 * Math.sin(Math.PI * t); }
    const t = y / c;
    return A * t + 0.0008 * (1 - t * t);
  };
  const zf = (x, y) => {
    const u = (2 * x) / W, v = (2 * y) / H;
    const curl = Math.max(0, (u - 0.5) / 0.5) * Math.max(0, (-v - 0.6) / 0.4); // esquina de abajo a la derecha
    return fold(y) - 0.0016 * u * u + 0.0026 * curl * curl;
  };
  const B = LETTER_BACK_UV;
  const geo = sheetGeometry(xs, ys, zf,
    (x, y) => [x / W + 0.5, y / H + 0.5],
    (x, y) => [lerp(B.u1, B.u0, x / W + 0.5), lerp(B.v0, B.v1, y / H + 0.5)], // dorso: papel liso
    { front: 0.00005, back: 0.00005 });
  return finish(geo, letterMaterial(map), 'letter');
}

// ---------------------------------------------------------------------------
// El sobre: anverso y reverso del atlas (arriba / abajo), 0,5 mm entre ambos, combado
// ---------------------------------------------------------------------------
export function envelope(map) {
  const [W, H] = ENVELOPE_SIZE;
  const xs = steps(-W / 2, W / 2, 12), ys = steps(-H / 2, H / 2, 6);
  const zf = (x, y) => {
    const u = (2 * x) / W, v = (2 * y) / H;
    return 0.0012 * (1 - u * u) * (0.7 + 0.3 * (1 - v * v)) - 0.0004 * u * v;
  };
  const t = 1 / 1048; // un texel de margen en la costura de las dos mitades
  const [f0, f1] = ENVELOPE_UV.front, [b0, b1] = ENVELOPE_UV.back;
  const geo = sheetGeometry(xs, ys, zf,
    (x, y) => [x / W + 0.5, lerp(f0 + t, f1, y / H + 0.5)],
    (x, y) => [0.5 - x / W, lerp(b0, b1 - t, y / H + 0.5)], // visto por detrás: espejo en x
    { front: 0.00025, back: 0.00025, rim: [0.5, f0 + 6 * t] });
  return finish(geo, envelopeMaterial(map), 'envelope');
}
