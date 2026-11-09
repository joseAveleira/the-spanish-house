import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3();

// Cuadrilátero con UV (metros) y uvOverlay (0..1). Corrige el orden si la
// normal no coincide con `normalHint`.
export function quadGeometry(pts, uvs, ovs, normalHint) {
  const p = pts.map((v) => (Array.isArray(v) ? new THREE.Vector3(...v) : v));
  _a.subVectors(p[1], p[0]);
  _b.subVectors(p[2], p[0]);
  _n.crossVectors(_a, _b).normalize();
  let order = [0, 1, 2, 3];
  if (normalHint && _n.dot(normalHint) < 0) {
    order = [0, 3, 2, 1];
    _n.negate();
  }
  const pos = [], nor = [], uv = [], ov = [];
  for (const i of order) {
    pos.push(p[i].x, p[i].y, p[i].z);
    nor.push(_n.x, _n.y, _n.z);
    uv.push(uvs[i][0], uvs[i][1]);
    const o = ovs ? ovs[i] : [0, 0];
    ov.push(o[0], o[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uvOverlay', new THREE.Float32BufferAttribute(ov, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/**
 * Pared vista desde dentro: A = extremo izquierdo, B = derecho ([x, z]).
 * holes: [{ s0, s1, h0, h1 }] en coordenadas de la pared (s desde A, h altura).
 */
export function wallGeometry(A, B, y0, y1, holes = []) {
  const dx = B[0] - A[0], dz = B[1] - A[1];
  const L = Math.hypot(dx, dz);
  const ux = dx / L, uz = dz / L;
  const normal = new THREE.Vector3(-uz, 0, ux);
  const H = y1 - y0;
  const cuts = new Set([0, L]);
  for (const h of holes) { cuts.add(Math.max(0, h.s0)); cuts.add(Math.min(L, h.s1)); }
  const xs = [...cuts].sort((a, b) => a - b);
  const rects = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const sa = xs[i], sb = xs[i + 1];
    if (sb - sa < 1e-4) continue;
    const mid = (sa + sb) / 2;
    const hole = holes.find((h) => mid > h.s0 && mid < h.s1);
    if (!hole) rects.push([sa, sb, y0, y1]);
    else {
      if (hole.h0 > y0 + 1e-4) rects.push([sa, sb, y0, hole.h0]);
      if (hole.h1 < y1 - 1e-4) rects.push([sa, sb, hole.h1, y1]);
    }
  }
  const P = (s, y) => [A[0] + ux * s, y, A[1] + uz * s];
  const geos = rects.map(([sa, sb, ya, yb]) =>
    quadGeometry(
      [P(sa, ya), P(sb, ya), P(sb, yb), P(sa, yb)],
      [[sa, ya], [sb, ya], [sb, yb], [sa, yb]],
      [[sa / L, (ya - y0) / H], [sb / L, (ya - y0) / H], [sb / L, (yb - y0) / H], [sa / L, (yb - y0) / H]],
      normal
    )
  );
  return { geometry: mergeGeometries(geos, false), L, H, normal };
}

// Suelo (normal +Y) o techo (normal -Y) rectangular. UV = (x, -z) en metros.
export function flatGeometry(x0, z0, x1, z1, y, up = true) {
  const pts = [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]];
  const uvs = pts.map((p) => [p[0], -p[2]]);
  const ovs = pts.map((p) => [(p[0] - x0) / (x1 - x0), (p[2] - z0) / (z1 - z0)]);
  return quadGeometry(pts, uvs, ovs, new THREE.Vector3(0, up ? 1 : -1, 0));
}

// Caja con UV en metros (para que las texturas mantengan escala).
// swap=true pone la veta en vertical (postes, largueros verticales).
export function boxGeometry(w, h, d, { swap = false } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
    let su, sv;
    if (nx > 0.5) { su = d; sv = h; } else if (ny > 0.5) { su = w; sv = d; } else { su = w; sv = h; }
    let u = uv.getX(i) * su, v = uv.getY(i) * sv;
    if (swap) [u, v] = [v, u];
    uv.setXY(i, u, v);
  }
  return g;
}

export function lathe(points, segments = 24) {
  return new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);
}

// Tubo a lo largo de una curva por puntos
export function tube(points, radius, segments = 32, radial = 6, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => (Array.isArray(p) ? new THREE.Vector3(...p) : p)), closed);
  return new THREE.TubeGeometry(curve, segments, radius, radial, closed);
}

export function mesh(geo, mat, x = 0, y = 0, z = 0, opts = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (opts.rx) m.rotation.x = opts.rx;
  if (opts.ry) m.rotation.y = opts.ry;
  if (opts.rz) m.rotation.z = opts.rz;
  if (opts.s) m.scale.setScalar(opts.s);
  if (opts.sv) m.scale.set(...opts.sv);
  m.castShadow = opts.cast !== false;
  m.receiveShadow = true;
  if (opts.dynamic) m.userData.dynamic = true;
  return m;
}

// Junta los hijos directos de un grupo en una malla por material (espacio local)
export function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const take = group.children.filter((c) => c.isMesh && !c.userData.dynamic && !Array.isArray(c.material) && !c.isInstancedMesh);
  for (const c of take) {
    const g = c.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, c.matrixWorld));
    if (!byMat.has(c.material)) byMat.set(c.material, []);
    byMat.get(c.material).push(g);
    group.remove(c);
  }
  for (const [mat, list] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(list.map((g) => normalizeGeo(g, false)), false), mat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

// Fusiona por material toda la geometría estática: muy pocas llamadas de dibujo.
export class StaticBatcher {
  constructor() {
    this.byMat = new Map();
  }

  add(m) {
    m.updateWorldMatrix(true, false);
    const g = m.geometry.clone().applyMatrix4(m.matrixWorld);
    if (!this.byMat.has(m.material)) this.byMat.set(m.material, []);
    this.byMat.get(m.material).push(g);
  }

  addTree(root) {
    root.updateWorldMatrix(true, true);
    const take = [];
    root.traverse((o) => {
      if (o.isMesh && !o.userData.dynamic && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && !o.material.transparent) take.push(o);
    });
    for (const o of take) {
      let p = o.parent, dyn = false;
      while (p) { if (p.userData.dynamic) { dyn = true; break; } p = p.parent; }
      if (dyn) continue;
      this.add(o);
      o.parent.remove(o);
    }
  }

  build(parent) {
    const out = [];
    for (const [mat, list] of this.byMat) {
      const needOv = list.some((g) => g.attributes.uvOverlay);
      const merged = mergeGeometries(list.map((g) => normalizeGeo(g, needOv)), false);
      if (!merged) {
        console.warn('No se pudo fusionar', mat.name);
        continue;
      }
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      const m = new THREE.Mesh(merged, mat);
      m.name = 'batch:' + mat.name;
      m.castShadow = mat.userData.noShadow !== true;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      parent.add(m);
      out.push(m);
    }
    this.byMat.clear();
    return out;
  }
}

export function normalizeGeo(g, needOv) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) {
    if (!['position', 'normal', 'uv', 'uvOverlay'].includes(k)) ng.deleteAttribute(k);
  }
  const n = ng.attributes.position.count;
  if (!ng.attributes.normal) ng.computeVertexNormals();
  if (!ng.attributes.uv) ng.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (needOv && !ng.attributes.uvOverlay) ng.setAttribute('uvOverlay', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
  if (!needOv && ng.attributes.uvOverlay) ng.deleteAttribute('uvOverlay');
  ng.morphAttributes = {};
  ng.clearGroups();
  return ng;
}
