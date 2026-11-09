// Forma analítica del lavabo del baño (la misma que modela tools/blender/bath):
// fondo plano elíptico y paredes que se abren hacia arriba, con un redondeo entre
// ambos. La usan el ratón (patas y cola sobre la porcelana), sus caídas y los choques
// de las manos y la llave inglesa. Coordenadas locales del lavabo: origen en el suelo
// bajo la cubeta, +Z hacia delante, Y arriba.
import * as THREE from 'three';

export const BASIN = {
  y0: 0.66, // fondo
  depth: 0.17, // del fondo a la encimera
  bx: 0.085, bz: 0.065, // semiejes del fondo plano
  kx: 0.47, kz: 0.36, // ensanche de los semiejes por metro de altura
  cz: 0.01, // centro de la cubeta en z
  fillet: 0.015, // redondeo entre fondo y paredes
  plug: { x: 0.051, z: 0.01, r: 0.02 }, // tapón de goma tumbado en el fondo (lo esquiva el ratón)
  // caja exterior (encimera) y pie
  outer: { x0: -0.28, x1: 0.28, z0: -0.215, z1: 0.225, y0: 0.6, y1: 0.83 },
  pedestal: { r: 0.11, y1: 0.62 },
};

const _p = new THREE.Vector3(), _n = new THREE.Vector3();
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

export class Basin {
  constructor(object, params = BASIN) {
    this.object = object; // grupo del lavabo (su matriz de mundo define el marco local)
    this.P = params;
    this.inv = new THREE.Matrix4();
    this.refresh();
  }

  refresh() {
    this.object.updateWorldMatrix(true, false);
    this.inv.copy(this.object.matrixWorld).invert();
    this.rot = new THREE.Quaternion().setFromRotationMatrix(this.object.matrixWorld);
    this.rotInv = this.rot.clone().invert();
  }

  toLocal(w, out = new THREE.Vector3()) { return out.copy(w).applyMatrix4(this.inv); }
  toWorld(l, out = new THREE.Vector3()) { return out.copy(l).applyMatrix4(this.object.matrixWorld); }
  dirToWorld(d, out = new THREE.Vector3()) { return out.copy(d).applyQuaternion(this.rot); }
  dirToLocal(d, out = new THREE.Vector3()) { return out.copy(d).applyQuaternion(this.rotInv); }

  // ¿Está el punto (local) sobre la planta de la cubeta, por debajo de la encimera?
  inBowl(l) {
    const P = this.P, h = Math.min(Math.max(l.y - P.y0, 0), P.depth);
    const ax = P.bx + P.kx * h, az = P.bz + P.kz * h, z = l.z - P.cz;
    return (l.x / ax) ** 2 + (z / az) ** 2 < 1 && l.y < P.y0 + P.depth + 0.002;
  }

  // Distancia con signo (local, + dentro del hueco) a la porcelana interior y normal
  // hacia el hueco. Válida dentro y cerca de la cubeta.
  surface(l, outN = _n) {
    const P = this.P, z = l.z - P.cz, h = l.y - P.y0;
    const hc = Math.min(Math.max(h, 0), P.depth);
    const ax = P.bx + P.kx * hc, az = P.bz + P.kz * hc;
    const F = (l.x / ax) ** 2 + (z / az) ** 2 - 1;
    const gx = (2 * l.x) / (ax * ax), gz = (2 * z) / (az * az);
    const gy = -2 * ((l.x * l.x * P.kx) / (ax * ax * ax) + (z * z * P.kz) / (az * az * az));
    const gl = Math.hypot(gx, gy, gz) || 1;
    const dWall = -F / gl;
    const dBottom = h;
    const d = smin(dWall, dBottom, P.fillet * 2);
    // normal: mezcla de la de la pared y la del fondo según cuál esté más cerca
    const wW = THREE.MathUtils.clamp(0.5 + (dBottom - dWall) / (P.fillet * 2), 0, 1);
    outN.set((-gx / gl) * wW, (-gy / gl) * wW + (1 - wW), (-gz / gl) * wW).normalize();
    return d;
  }

  // Punto del fondo (local) en una dirección desde el centro, a 'inset' m de la pared
  bottomPoint(angle, inset, out = new THREE.Vector3()) {
    const P = this.P, c = Math.cos(angle), s = Math.sin(angle);
    const r = 1 / Math.sqrt((c / P.bx) ** 2 + (s / P.bz) ** 2); // radio de la elipse del fondo
    const k = Math.max(0, r - inset) / r;
    return out.set(c * r * k, P.y0, P.cz + s * r * k);
  }

  // Empuje (local) para sacar una esfera de la porcelana: dentro de la cubeta la
  // aparta de las paredes; fuera, la saca de la encimera y del pie.
  pushSphere(l, r, out) {
    const P = this.P, O = P.outer;
    out.set(0, 0, 0);
    // dentro de la cubeta, o sobre su boca sin tocar el borde: solo cuenta la porcelana
    // interior (la encimera tiene un agujero: por ahí se mete la mano o cae el ratón)
    const z = l.z - P.cz, axT = P.bx + P.kx * P.depth, azT = P.bz + P.kz * P.depth;
    const overMouth = (l.x / Math.max(1e-3, axT - r)) ** 2 + (z / Math.max(1e-3, azT - r)) ** 2 < 1;
    if (this.inBowl(l) || (overMouth && l.y > P.y0)) {
      if (l.y < P.y0 + P.depth + r) {
        const d = this.surface(l, _n);
        if (d < r) out.copy(_n).multiplyScalar(r - d);
      }
      return out;
    }
    // encimera
    if (l.x > O.x0 - r && l.x < O.x1 + r && l.z > O.z0 - r && l.z < O.z1 + r && l.y > O.y0 - r && l.y < O.y1 + r) {
      const pen = [l.x - (O.x0 - r), O.x1 + r - l.x, l.z - (O.z0 - r), O.z1 + r - l.z, O.y1 + r - l.y, l.y - (O.y0 - r)];
      let k = 0;
      for (let i = 1; i < 6; i++) if (pen[i] < pen[k]) k = i;
      const v = pen[k];
      if (k === 0) out.x = -v; else if (k === 1) out.x = v; else if (k === 2) out.z = -v; else if (k === 3) out.z = v; else if (k === 4) out.y = v; else out.y = -v;
      return out;
    }
    // pie (cilindro hasta el suelo)
    const dz = l.z - P.cz, rr = Math.hypot(l.x, dz);
    if (l.y < P.pedestal.y1 && rr < P.pedestal.r + r) {
      const k = (P.pedestal.r + r - rr) / (rr || 1);
      out.set(l.x * k, 0, dz * k);
    }
    return out;
  }

  // Lo mismo en coordenadas de mundo
  pushSphereWorld(w, r, out) {
    this.toLocal(w, _p);
    this.pushSphere(_p, r, out);
    return this.dirToWorld(out, out);
  }
}
