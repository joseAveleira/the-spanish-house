// Los papeles del despacho del abuelo y lo que cuelga de sus paredes (texturas: textures/study.js).
//
// Sobre la mesa, lo que se coge y se lee (Readable: en VR con la mano; en pantalla, E lo pone
// delante de los ojos), seis papeles:
//   · el libro de caza, abierto por el pliego de 1952–53 («2-XI-52. Alimañas: 1. No fué menester
//     cartucho.», «3-XI-52. Lisardo. Yeso.», «2-XI-53. Rosario reza en el pasillo...»);
//   · dentro del libro, doblados: el telegrama de Sor Encarnación y el borrador a lápiz de la partida
//     de bautismo de Amparo (se despliegan al cogerlos; si coges antes el libro, caen a la mesa);
//   · la hoja del padrón de 1950 (el «4» tachado: «3»), la cuenta del albañil y la guía de pertenencia
//     de la escopeta (prepara la escopeta antes de verla).
// Fijos: la hoja en el rodillo de la máquina de escribir («Lo que está, está.»), el calendario de taco
// en el 2 de noviembre de 1974 con la esquela del abuelo clavada al lado, el retrato de Franco y tres
// fotos de montería. Lo de la mesa y las paredes busca sitio libre entre lo que ya ha puesto
// studyprops.js (mira las cajas de lo que hay en root).
//
// API
//   await loadStudyFonts()  la letra a mano y las imágenes del despacho (antes de buildStudy)
//   buildStudyPapers(H, { root, deskTop, imgs, props, spots }) → { readables, rosarioNoteTexture, ... }
//     deskTop = { x, z, y, w, d, free } (y = tablero; w a lo ancho en x, d en z; free = el rectángulo
//       que studyprops deja libre para los papeles). props = lo que devuelve buildStudyProps: de ahí
//       salen typewriter (la hoja en el rodillo), wall.portrait (el hueco del retrato) y tableFlag (el
//       paño del banderín; si no, se busca su material 'tableFlag' en root). spots (opcional) manda
//       sobre props: { portrait: { pos, ry | normal, maxW, maxH }, typewriter: { pos, quat }, calendar /
//       photos: { pos, ry } }. Sin nada de eso: sitios por defecto que buscan hueco libre (y la hoja de
//       la máquina, tumbada en la mesa).
//     rosarioNoteTexture() → la textura de la nota de la abuela (PAPER.note: 9 × 6 cm, 768×512).
//     También: banderin (la textura, si se puso), typedSheet (malla, por si hay que moverla),
//     portrait, calendar, photos (grupos) y book / telegram / baptism (los Readable).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as L from '../layout.js';
import { G } from '../../interaction/grips.js';
import { Readable } from './letter.js';
import { loadImage } from '../models.js';
import { framedPicture, glassMat, batchGlass } from '../decor.js';
import { mesh } from '../geometry.js';
import * as S from '../textures/study.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), FACE_UP = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -Math.PI / 2);
const lerp = (a, b, t) => a + (b - a) * t;
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
const _ni = (g) => { const o = g.index ? g.toNonIndexed() : g; o.clearGroups(); return o; };
const _v = V(), _b = new THREE.Box3();
const FULL = { u0: 0, v0: 0, u1: 1, v1: 1 };

// ---------------------------------------------------------------------------
// Fuentes e imágenes (las espera la casa antes de montar el despacho)
// ---------------------------------------------------------------------------
const LOADED = { fonts: null, franco: null, picture: null };
export async function loadStudyFonts() {
  const [fonts, franco, picture] = await Promise.all([
    S.loadStudyFonts(),
    loadImage('assets/images/retrato_franco.jpg'), // CC0 (credits.json)
    loadImage('assets/images/calendar_picture_alt.jpg'), // la estampa del calendario
  ]);
  Object.assign(LOADED, { fonts, franco, picture });
  return fonts;
}

// ---------------------------------------------------------------------------
// Mallas de papel
// ---------------------------------------------------------------------------
// (emissiveMap = la misma textura, apagada: el brillo de leer en pantalla no recompila nada)
export const paperMat = (map, name) => new THREE.MeshStandardMaterial({ name, map, emissiveMap: map, emissive: 0x000000, roughness: 0.9, metalness: 0 });

// Papel que se lee. En pantalla, delante de los ojos, la vela queda detrás del papel (abajo a la
// izquierda): mientras se lee, un brillo cálido de vela en la cara (con su parpadeo; casi nada si
// la vela está apagada). En VR no hace falta: la vela va en la otra mano.
export class PaperReadable extends Readable {
  constructor({ light, ...opts }) {
    super(opts);
    this.light = light;
    this.glow = 0;
  }
  update(dt, t) {
    super.update(dt, t);
    const L = this.light?.(), m = this.object.material;
    const k = this.held?.side === 'desktop' ? (L && L.intensity > 0 ? Math.min(1.15, 0.35 + L.intensity / 2) : 0.08) : 0;
    if (Math.abs(k - this.glow) > 0.004 && m?.emissive) { this.glow = k; m.emissive.setRGB(0.62 * k, 0.45 * k, 0.29 * k); }
  }
}
// u, v de un rectángulo del atlas para el punto (x, y) de una hoja w×h (mirror: visto por detrás)
const rectUV = (r, w, h, mirror = false) => (x, y) => [lerp(r.u0, r.u1, mirror ? 0.5 - x / w : x / w + 0.5), lerp(r.v0, r.v1, y / h + 0.5)];

// Lámina de dos caras sobre una rejilla con altura z(x, y). fold = { axis: 'x' | 'y', gap }: la
// mitad de +x (o de +y) doblada encima de la otra, con lo escrito por dentro (queda entreabierta
// `gap` rad). Origen en el centro de la hoja desplegada (la línea del doblez).
function sheetGeometry(w, h, { nx = 10, ny = 12, zf = () => 0, uvF, uvB, fold = null, t = 0.0001 } = {}) {
  const xs = steps(-w / 2, w / 2, nx), ys = steps(-h / 2, h / 2, ny), NX = xs.length, NY = ys.length;
  const base = new Float32Array(NX * NY * 3), uf = [], ub = [];
  const A = fold ? Math.PI - fold.gap : 0, c = Math.cos(A), s = Math.sin(A);
  for (let j = 0; j < NY; j++) {
    for (let i = 0; i < NX; i++) {
      const x = xs[i], y = ys[j], z = zf(x, y);
      let p = [x, y, z];
      if (fold?.axis === 'x' && x > 1e-6) p = [x * c - z * s, y, x * s + z * c];
      if (fold?.axis === 'y' && y > 1e-6) p = [x, y * c - z * s, y * s + z * c];
      base.set(p, (j * NX + i) * 3);
      uf.push(...uvF(x, y));
      ub.push(...uvB(x, y));
    }
  }
  const idx = [];
  for (let j = 0; j < NY - 1; j++) {
    for (let i = 0; i < NX - 1; i++) {
      const a = j * NX + i, b = a + 1, cc = a + NX, d = cc + 1;
      idx.push(a, b, d, a, d, cc);
    }
  }
  const tmp = new THREE.BufferGeometry();
  tmp.setAttribute('position', new THREE.BufferAttribute(base, 3));
  tmp.setIndex(idx);
  tmp.computeVertexNormals();
  const nrm = tmp.attributes.normal.array, pos = [], nor = [], uv = [], index = [];
  const face = (off, sign, uvs) => {
    const o = pos.length / 3;
    for (let v = 0; v < NX * NY; v++) {
      const k = v * 3;
      pos.push(base[k] + nrm[k] * off, base[k + 1] + nrm[k + 1] * off, base[k + 2] + nrm[k + 2] * off);
      nor.push(nrm[k] * sign, nrm[k + 1] * sign, nrm[k + 2] * sign);
      uv.push(uvs[v * 2], uvs[v * 2 + 1]);
    }
    for (let q = 0; q < idx.length; q += 3) {
      if (sign > 0) index.push(o + idx[q], o + idx[q + 1], o + idx[q + 2]);
      else index.push(o + idx[q], o + idx[q + 2], o + idx[q + 1]);
    }
  };
  face(t, 1, uf);
  face(-t, -1, ub);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// papel que ha estado doblado o guardado: algo ondulado, una esquina levantada
const cockle = (w, h, seed, { amp = 0.0012, curl = 0.004 } = {}) => {
  const p1 = seed * 1.7, p2 = seed * 2.3;
  return (x, y) => {
    const u = (2 * x) / w, v = (2 * y) / h;
    const corner = Math.max(0, (u - 0.55) / 0.45) * Math.max(0, (-v - 0.55) / 0.45);
    return amp * (1 + Math.sin(u * 2.6 + p1) * Math.cos(v * 2.1 + p2) * 0.6 + 0.4 * Math.sin((u + v) * 4 + p2)) + curl * corner * corner; // (nunca por debajo de 0)
  };
};

// hoja suelta de papel: front = rectángulo de la textura para la cara; back = rincón liso
function flatPaper(tex, size, back, { name, front = FULL, seed = 1, fold = null, amp, curl, mirrorBack = true } = {}) {
  const [w, h] = size;
  const geo = sheetGeometry(w, h, {
    nx: fold?.axis === 'x' ? 12 : 10, ny: fold?.axis === 'y' ? 14 : 12, zf: cockle(w, h, seed, { amp, curl }),
    uvF: rectUV(front, w, h), uvB: rectUV(back, w, h, mirrorBack), fold,
  });
  const m = new THREE.Mesh(geo, tex.isMaterial ? tex : paperMat(tex, name));
  m.name = name;
  m.castShadow = m.receiveShadow = true;
  return m;
}

// El libro de caza abierto: las dos páginas (curvas: se hunden en el lomo), los cantos del bloque de
// hojas y la tapa de hule que asoma alrededor. Una malla, una textura (S.LOG). Origen: centro de la
// tapa por debajo; las páginas miran a +z, lo alto de la página a +y.
const BOOK = { PW: S.LOG.page[0], PH: S.LOG.page[1], M: 0.004, CT: 0.0028, tL: 0.0085, tR: 0.0055 };
const pageZ = (u, t) => BOOK.CT + t * (1 - 0.62 * Math.exp(-u / 0.011) - 0.1 * (u / BOOK.PW) ** 2);

function openBookGeometry() {
  const { PW, PH, M, CT, tL, tR } = BOOK, LG = S.LOG;
  const parts = [];
  const quadGrid = (nx, ny, P, U) => { // P(i, j) → [x, y, z]; U(i, j) → [u, v]
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { pos.push(...P(i / nx, j / ny)); uv.push(...U(i / nx, j / ny)); }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const sp = LG.spread, ed = LG.edges;
  const spreadUV = (x, y) => [lerp(sp.u0, sp.u1, (x + PW) / (2 * PW)), lerp(sp.v0, sp.v1, y / PH + 0.5)];
  for (const side of [-1, 1]) {
    const t = side < 0 ? tL : tR;
    // la página: de fuera (s = 0) al lomo (s = 1) en la izquierda, y del lomo a fuera en la derecha
    const X = (s) => (side < 0 ? -PW * (1 - s) : PW * s);
    const Z = (x, y) => pageZ(Math.abs(x), t) + 0.0006 * Math.sin(x * 60 + y * 30);
    parts.push(quadGrid(22, 6, (s, q) => { const x = X(s), y = -PH / 2 + PH * q; return [x, y, Z(x, y)]; }, (s, q) => spreadUV(X(s), -PH / 2 + PH * q)));
    // cantos de arriba y de abajo (de la tapa a la página)
    for (const ey of [-1, 1]) {
      const y = (ey * PH) / 2;
      parts.push(quadGrid(22, 1, (s, q) => { const x = X(ey > 0 ? 1 - s : s); return [x, y, lerp(CT, Z(x, y), q)]; }, (s, q) => [lerp(ed.u0, ed.u1, s), lerp(ed.v0, ed.v1, q)]));
    }
    // el canto de fuera
    const x = side * PW;
    parts.push(quadGrid(1, 6, (s, q) => { const y = -PH / 2 + PH * (side < 0 ? 1 - q : q); return [x, y, lerp(CT, Z(x, y), s)]; }, (s, q) => [lerp(ed.u0, ed.u1, q), lerp(ed.v0, ed.v1, s)]));
  }
  // la tapa (hule por fuera, su vuelta asoma alrededor de las hojas)
  const cover = new THREE.BoxGeometry(2 * PW + 2 * M, PH + 2 * M, CT);
  cover.translate(0, 0, CT / 2);
  const cu = cover.attributes.uv, co = LG.cover;
  for (let i = 0; i < cu.count; i++) cu.setXY(i, lerp(co.u0, co.u1, cu.getX(i)), lerp(co.v0, co.v1, cu.getY(i)));
  parts.push(cover);
  const g = mergeGeometries(parts.map((p) => { const n = _ni(p); for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); return n; }), false);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}

// La hoja en el rodillo de la máquina: sube desde el rodillo, algo echada hacia atrás, y por abajo
// da la vuelta al rodillo (el canto de abajo del lienzo). Origen: el canto de arriba del rodillo
// (donde sale el papel), +z hacia el que escribe, +y hacia arriba.
function rollerSheetGeometry(tex) {
  const [w, h] = S.PAPER.typed.size, R0 = 0.016, wrapV = 72 / 512; // lo que da la vuelta al rodillo
  const up = h * (1 - wrapV), nx = 8, ny = 10, nw = 6;
  const pos = [], uv = [], idx = [];
  const rows = [];
  for (let j = 0; j <= ny; j++) rows.push({ y: (up * j) / ny, z: -0.012 * (j / ny) ** 2, v: lerp(wrapV, 1, j / ny) }); // sube y se echa atrás
  for (let j = 1; j <= nw; j++) { const a = (j / nw) * Math.PI * 0.6; rows.unshift({ y: -Math.sin(a) * R0, z: -(1 - Math.cos(a)) * R0, v: wrapV * (1 - j / nw) }); }
  rows.forEach((r) => { for (let i = 0; i <= nx; i++) { pos.push(-w / 2 + (w * i) / nx, r.y, r.z); uv.push(i / nx, r.v); } });
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, c = a + nx + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, paperMat(tex, 'typedSheet'));
  m.material.side = THREE.DoubleSide; // por detrás se ve el dorso (el mismo papel)
  m.name = 'typedSheet';
  m.castShadow = m.receiveShadow = true;
  return m;
}

// Caja con una cara de la textura por lado (+x, −x, +y, −y, +z, −z): rects del atlas
function atlasBox(w, h, d, rects) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const r = rects[Math.floor(i / 4)];
    uv.setXY(i, lerp(r.u0, r.u1, uv.getX(i)), lerp(r.v0, r.v1, uv.getY(i)));
  }
  return g;
}

// ---------------------------------------------------------------------------
// Dónde hay sitio (lo que ya ha puesto studyprops.js en root)
// ---------------------------------------------------------------------------
const ARCH = /^(study-|floor-|ceil-|jamb-|threshold-|batch:|alcove)/;
function obstacles(root) {
  const out = [];
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    if (!o.isMesh || o.userData.paper || ARCH.test(o.name || '') || !o.visible) return;
    let p = o.parent, skip = false;
    while (p && p !== root) { if (p.name === 'alcove' || p.userData.paper) { skip = true; break; } p = p.parent; }
    if (skip) return;
    const b = new THREE.Box3().setFromObject(o);
    if (b.isEmpty()) return;
    const s = b.getSize(_v);
    if (Math.max(s.x, s.z) > 1.6 || s.y > 2.2) return; // paredes, suelo, techo, vigas
    out.push(b);
  });
  return out;
}
const hitsXZ = (a, b, m = 0.004) => a.min.x < b.max.x - m && a.max.x > b.min.x + m && a.min.z < b.max.z - m && a.max.z > b.min.z + m;
const hits3 = (a, b, m = 0.004) => hitsXZ(a, b, m) && a.min.y < b.max.y - m && a.max.y > b.min.y + m;

// Mesa: marco del que se sienta (u a su derecha, v hacia la pared de enfrente)
function deskFrame(D) {
  const alongZ = D.d >= D.w;
  let b;
  if (alongZ) b = D.x - L.STUDY.x0 < L.STUDY.x1 - D.x ? V(-1, 0, 0) : V(1, 0, 0);
  else b = D.z - L.STUDY.z0 < L.STUDY.z1 - D.z ? V(0, 0, -1) : V(0, 0, 1);
  const r = V(-b.z, 0, b.x);
  const len = alongZ ? D.d : D.w, dep = alongZ ? D.w : D.d;
  return {
    D, b, r, len, dep, yaw: Math.atan2(-b.x, -b.z),
    at: (u, v) => V(D.x + r.x * u + b.x * v, D.y, D.z + r.z * u + b.z * v),
  };
}

// Caja en el mundo de un papel w×h tumbado en (u, v) girado rot (y su altura)
function footBox(F, u, v, rot, w, h, y0, y1) {
  const c = Math.cos(rot), s = Math.sin(rot), b = new THREE.Box3();
  for (const [cx, cy] of [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]) {
    const p = F.at(u + cx * c - cy * s, v + cx * s + cy * c);
    b.expandByPoint(_v.set(p.x, y0, p.z));
    b.expandByPoint(_v.set(p.x, y1, p.z));
  }
  return b;
}

// El primer sitio libre de la lista (si no hay, el primero); devuelve también lo que hay debajo
// (vade, papel secante...) para posarlo encima
function pickDeskSpot(F, obs, cands, w, h) {
  const D = F.D;
  for (const [u, v, rot] of cands) {
    if (Math.abs(u) > F.len / 2 - 0.02 || Math.abs(v) > F.dep / 2 - 0.02) continue;
    const fb = footBox(F, u, v, rot, w, h, D.y, D.y + 0.05);
    let lift = 0, free = true;
    for (const o of obs) {
      if (!hitsXZ(fb, o)) continue;
      if (o.min.y > D.y + 0.15 || o.min.y < D.y - 0.03) continue; // por encima (el brazo del flexo) o en el suelo (la mesa misma)
      if (o.max.y - D.y < 0.014) lift = Math.max(lift, o.max.y - D.y); // plano: se posa encima
      else { free = false; break; }
    }
    if (free) return { u, v, rot, lift };
  }
  const [u, v, rot] = cands[0];
  return { u, v, rot, lift: 0, crowded: true };
}

// La pared: plano y orientación. wall = 'W' | 'E' | 'N' | 'S'
const WALLS = {
  W: { n: V(1, 0, 0), ry: Math.PI / 2, at: (s, y) => V(L.STUDY.x0 + 0.001, y, s) },
  E: { n: V(-1, 0, 0), ry: -Math.PI / 2, at: (s, y) => V(L.STUDY.x1 - 0.001, y, s) },
  N: { n: V(0, 0, 1), ry: 0, at: (s, y) => V(s, y, L.STUDY.z0 + 0.001) },
  S: { n: V(0, 0, -1), ry: Math.PI, at: (s, y) => V(s, y, L.STUDY.z1 - 0.001) },
};
// ¿Está libre ese rectángulo de pared (w×h, centro en s, y) hasta `depth` de la pared?
function wallFree(obs, wall, s, y, w, h, depth = 0.12) {
  const W = WALLS[wall], c = W.at(s, y), t = V(W.n.z, 0, -W.n.x); // a lo largo de la pared
  const b = new THREE.Box3();
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const d of [0, depth]) b.expandByPoint(_v.copy(c).addScaledVector(t, (sx * w) / 2).add(V(0, (sy * h) / 2, 0)).addScaledVector(W.n, d));
  return !obs.some((o) => hits3(b, o, 0.005));
}

// ---------------------------------------------------------------------------
// EL DESPACHO
// ---------------------------------------------------------------------------
export function buildStudyPapers(H, { root, deskTop, imgs = {}, spots = {}, props = null } = {}) {
  const { R, addI, grabbableBase, grabCbs, audio, supports, supportAt, clampInside } = H;
  const fonts = LOADED.fonts;
  const D = deskTop || props?.deskTop || { x: -3.35, z: -8.1, y: 0.78, w: 0.8, d: 1.5 };
  const F = deskFrame(D);
  const deskY = D.y + Math.max(0, (D.pad?.y ?? D.y) - D.y); // encima del tapete (medio milímetro sobre el tablero)
  // lo que deja studyprops: la hoja de la máquina, el hueco del retrato (el paño del banderín, abajo)
  const PS = props?.spots || {}, wp = props?.wall?.portrait;
  const SP = {
    typewriter: spots.typewriter || PS.typewriter || props?.typewriter,
    portrait: spots.portrait || (wp || PS.portrait ? { ...wp, ...PS.portrait } : null), // (el hueco: maxW × maxH)
    calendar: spots.calendar || PS.calendar,
    photos: spots.photos || PS.photos,
  };
  // el sitio libre para los papeles (deskTop.free, en x/z) en coordenadas de la mesa (u, v)
  const FR = (() => {
    const f = D.free;
    if (!f) return { u0: -0.3, u1: 0.3, v0: -0.36, v1: 0.1 };
    const us = [], vs = [];
    for (const x of [f.x0, f.x1]) for (const z of [f.z0, f.z1]) { us.push((x - D.x) * F.r.x + (z - D.z) * F.r.z); vs.push((x - D.x) * F.b.x + (z - D.z) * F.b.z); }
    return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
  })();
  const fr = (a, b, rot) => [lerp(FR.u0, FR.u1, a), lerp(FR.v0, FR.v1, b), rot]; // fracciones del sitio libre
  const obs = obstacles(root);
  const t0 = performance.now();

  // lo que se suelta en el despacho se queda en el despacho (y cae en la mesa)
  const ST = L.STUDY;
  const world = {
    supportAt,
    clampInside: (p) => (p.x > ST.x0 + 0.04 && p.x < ST.x1 - 0.04 && p.z > ST.z0 + 0.04 && p.z < ST.z1 - 0.04 ? p : clampInside(p)),
  };
  if (supportAt(D.x, D.z, D.y + 0.05) < D.y - 0.01) {
    const hw = F.len / 2, hd = F.dep / 2, ax = Math.abs(F.r.x) > 0.5;
    supports.push({ x0: D.x - (ax ? hw : hd), x1: D.x + (ax ? hw : hd), z0: D.z - (ax ? hd : hw), z1: D.z + (ax ? hd : hw), y: D.y });
  }

  const readables = [];
  const lay = (o, u, v, rot, y) => {
    const p = F.at(u, v);
    o.position.set(p.x, y, p.z);
    o.quaternion.setFromAxisAngle(UP, F.yaw + rot).multiply(FACE_UP);
  };
  const readable = (o, { id, label, size, readAt, flatOff = 0.0015 }) => {
    o.userData.dynamic = true;
    o.userData.paper = true;
    root.add(o);
    o.updateWorldMatrix(true, true);
    const it = addI(new PaperReadable({
      id, object: o, label, light: () => H.state?.playerLight, radius: Math.min(0.15, Math.max(0.08, Math.hypot(size[0], size[1]) * 0.42)), upright: 'flat', flatOff, sound: 'paper', readAt,
      grips: [G.pinch('auto', [size[0], size[1], 0.004], { edge: true })], ...grabbableBase, world, ...grabCbs(o),
    }));
    const base = it.onGrabCb;
    it.onGrabCb = (x) => {
      base?.(x);
      audio?.samples?.play('paper', o.getWorldPosition(V()), { gain: 0.45, ref: 0.5, roll: 1.3, cat: 'paper' });
    };
    readables.push(it);
    return it;
  };
  // papel doblado: al cogerlo se despliega (y ya se queda abierto)
  const unfoldOnGrab = (it, flatGeo) => {
    const base = it.onGrabCb;
    it.onGrabCb = (x) => {
      if (it.object.geometry !== flatGeo) { it.object.geometry.dispose(); it.object.geometry = flatGeo; }
      base?.(x);
    };
  };

  // --- 1. el libro de caza, abierto delante del sillón
  const book = new THREE.Mesh(openBookGeometry(), paperMat(S.huntLogTexture(fonts), 'huntLog'));
  book.name = 'huntLog';
  book.castShadow = book.receiveShadow = true;
  const bookW = 2 * BOOK.PW + 2 * BOOK.M, bookH = BOOK.PH + 2 * BOOK.M;
  const bs = pickDeskSpot(F, obs, [fr(0.52, 0.48, 0.04), fr(0.4, 0.45, -0.05), fr(0.6, 0.55, 0.08), [-0.02, -0.1, 0.05], [0.3, -0.12, 0.0]], bookW, bookH);
  lay(book, bs.u, bs.v, bs.rot, deskY + bs.lift + 0.0003);
  const bookItem = readable(book, { id: 'hunt-log', label: 'coger la libreta', size: [bookW, bookH], readAt: V(0, -0.005, -0.2), flatOff: 0.0004 });
  // un punto del libro (x, y de la tapa) en coordenadas de la mesa
  const onBook = (bx, by) => {
    const c = Math.cos(bs.rot), s = Math.sin(bs.rot);
    return [bs.u + bx * c - by * s, bs.v + bx * s + by * c];
  };

  // --- 2. dentro del libro, doblados: el telegrama (en la página de la izquierda)...
  const TG = S.TELEGRAM, tgSize = TG.size;
  const tgTex = S.telegramTexture(fonts), tgMat = paperMat(tgTex, 'telegram');
  const tgFlat = sheetGeometry(tgSize[0], tgSize[1], { nx: 12, ny: 10, zf: cockle(tgSize[0], tgSize[1], 3), uvF: rectUV(TG.front, ...tgSize), uvB: rectUV(TG.back, ...tgSize, true) });
  const tg = flatPaper(tgMat, tgSize, TG.back, { name: 'telegram', front: TG.front, seed: 3, fold: { axis: 'x', gap: 0.06 }, amp: 0.0006, curl: 0.001 });
  {
    const [u, v] = onBook(-0.016, -0.01);
    lay(tg, u, v, bs.rot + 0.12, deskY + bs.lift + pageZ(0.06, BOOK.tL) + 0.0008);
  }
  const tgItem = readable(tg, { id: 'telegram', label: 'coger el telegrama', size: [tgSize[0] / 2, tgSize[1]], readAt: V(0, -0.005, -0.17) });
  unfoldOnGrab(tgItem, tgFlat);

  // ...y el borrador de la partida de bautismo (doblado por la mitad, en la de la derecha, abajo)
  const BP = S.PAPER.baptism, bpTex = S.baptismTexture(fonts), bpMat = paperMat(bpTex, 'baptism');
  const bpFlat = sheetGeometry(BP.size[0], BP.size[1], { nx: 10, ny: 14, zf: cockle(BP.size[0], BP.size[1], 5), uvF: rectUV(FULL, ...BP.size), uvB: rectUV(BP.back, ...BP.size, true) });
  const bp = flatPaper(bpMat, BP.size, BP.back, { name: 'baptism', seed: 5, fold: { axis: 'y', gap: 0.05 }, amp: 0.0005, curl: 0.001 });
  {
    const [u, v] = onBook(0.07, -0.072); // asoma por abajo, sin tapar lo escrito
    lay(bp, u, v, bs.rot - 0.2, deskY + bs.lift + pageZ(0.07, BOOK.tR) + 0.0008);
  }
  const bpItem = readable(bp, { id: 'baptism', label: 'coger el papel', size: [BP.size[0], BP.size[1] / 2], readAt: V(0, -0.005, -0.21) });
  unfoldOnGrab(bpItem, bpFlat);
  // si coges el libro con ellos dentro, caen a la mesa
  {
    const base = bookItem.onGrabCb;
    bookItem.onGrabCb = (x) => {
      base?.(x);
      for (const it of [tgItem, bpItem]) {
        if (!it.held && !it.falling && it.object.parent === root) { it.vel.set(0, 0, 0); it.spin.set(0, 0, 0); it.falling = true; }
      }
    };
  }

  // --- 3. la hoja del padrón, la cuenta del albañil y la guía de pertenencia, por la mesa
  const loose = [
    { key: 'padron', tex: () => S.padronTexture(fonts), id: 'padron', label: 'coger la hoja', readAt: V(0, -0.005, -0.17), seed: 7,
      cands: [fr(0.74, 0.84, 0.1), fr(0.7, 0.8, -0.08), [0.3, 0.1, 0.12], [-0.3, 0.12, -0.1], [0.3, -0.15, 0.08]] },
    { key: 'bill', tex: () => S.billTexture(fonts), id: 'bill', label: 'coger la cuenta', readAt: V(0, -0.005, -0.2), seed: 9,
      cands: [fr(0.14, 0.52, -0.12), fr(0.16, 0.6, 0.1), [-0.3, -0.06, -0.16], [0.3, -0.08, 0.1], [-0.46, 0.06, 0.06]] },
    { key: 'permit', tex: () => S.permitTexture(fonts), id: 'gun-permit', label: 'coger la cartulina', readAt: V(0, -0.005, -0.13), seed: 11,
      cands: [fr(0.84, 0.2, 0.1), fr(0.8, 0.26, -0.06), [0.22, -0.24, -0.08], [-0.22, -0.26, 0.1], [0.42, -0.24, 0.05]] },
  ];
  const used = [footBox(F, bs.u, bs.v, bs.rot, bookW, bookH, D.y, D.y + 0.05)];
  const blotter = findByName(root, /secante|blotter/i); // el padrón, debajo del secante (si lo hay)
  for (const d of loose) {
    const P = S.PAPER[d.key];
    let o2 = [...obs, ...used];
    if (d.key === 'padron' && blotter) {
      const bb = new THREE.Box3().setFromObject(blotter), c = bb.getCenter(V());
      const du = (c.x - D.x) * F.r.x + (c.z - D.z) * F.r.z, dv = (c.x - D.x) * F.b.x + (c.z - D.z) * F.b.z;
      d.cands.unshift([du + 0.07, dv - 0.02, 0.15]);
      o2 = o2.filter((b) => !bb.containsPoint(b.getCenter(_v)));
    }
    const spot = pickDeskSpot(F, o2, d.cands, P.size[0], P.size[1]);
    const o = flatPaper(d.tex(), P.size, P.back, { name: d.key, seed: d.seed });
    lay(o, spot.u, spot.v, spot.rot, deskY + spot.lift + 0.0008);
    readable(o, { id: d.id, label: d.label, size: P.size, readAt: d.readAt });
    used.push(footBox(F, spot.u, spot.v, spot.rot, P.size[0], P.size[1], D.y, D.y + 0.05));
  }

  // --- 4. la hoja en el rodillo de la máquina de escribir (o sobre la mesa si no hay máquina)
  const typedSheet = rollerSheetGeometry(S.typedSheetTexture(fonts));
  typedSheet.userData.dynamic = true; // (por si la máquina se mueve: no entra en el lote)
  typedSheet.userData.paper = true;
  const tSpot = SP.typewriter || findRoller(root);
  if (tSpot) {
    typedSheet.position.copy(tSpot.pos);
    typedSheet.quaternion.copy(tSpot.quat);
  } else { // tumbada en la mesa, cerca del tintero
    const P = S.PAPER.typed;
    const spot = pickDeskSpot(F, [...obs, ...used], [fr(0.3, 0.9, 0.12), fr(0.7, 0.95, -0.1), [-0.12, 0.24, 0.1], [0.14, 0.24, -0.08]], P.size[0], P.size[1]);
    const p = F.at(spot.u, spot.v);
    typedSheet.position.set(p.x, deskY + spot.lift + 0.0012, p.z);
    typedSheet.quaternion.setFromAxisAngle(UP, F.yaw + spot.rot).multiply(FACE_UP);
    typedSheet.geometry.translate(0, -P.size[1] * 0.4, 0); // tumbada: el centro en el sitio
    typedSheet.geometry.scale(1, 1, 0.06); // casi plana (lo del rodillo, aplastado)
  }
  root.add(typedSheet);

  // --- 5. en las paredes: el retrato, el calendario con la esquela y las fotos de montería
  // lo colgado ya ocupa su sitio (y es nuestro: sus texturas se suben al final)
  const placed = (obj) => {
    root.add(obj);
    obj.updateWorldMatrix(true, true);
    obj.traverse((o) => { o.userData.paper = true; });
    obs.push(new THREE.Box3().setFromObject(obj));
    return obj;
  };
  const hang = (obj, wall, s, y) => {
    const W = WALLS[wall];
    obj.position.copy(W.at(s, y));
    obj.rotation.set(0, W.ry, 0);
    return placed(obj);
  };
  const firstFree = (list, w, h) => list.find(([wall, s, y]) => wallFree(obs, wall, s, y, w, h)) || list[0];

  // el retrato de Franco: sobre la mesa, en la pared de enfrente del sillón
  let portrait = null;
  {
    const tex = LOADED.franco ? S.portraitTexture(LOADED.franco) : genericPortrait();
    const sp = SP.portrait;
    // 40 × 50 cm de marco (lo que cabe bajo el ciervo); si el hueco es más pequeño, más pequeño
    let h = Math.min(0.5, (sp?.maxH ?? 0.52) - 0.01);
    const wOf = (hh) => (hh - 2 * 0.027 - 2 * 0.035) * tex.userData.aspect + 2 * 0.027 + 2 * 0.035;
    while (sp?.maxW && wOf(h) > sp.maxW - 0.01 && h > 0.3) h -= 0.01;
    portrait = framedPicture(R, tex, { h, frame: 'black', mat: 0.035, tilt: 0.012, lean: 0.045, seed: 7 });
    const [pw, ph] = portrait.userData.size;
    if (sp?.isVector3 || sp?.pos) {
      const p = sp.isVector3 ? sp : sp.pos, n = sp.normal;
      portrait.position.copy(p);
      portrait.rotation.set(0, sp.ry ?? (n ? Math.atan2(n.x, n.z) : Math.PI / 2), 0);
      placed(portrait);
    } else {
      const wall = Math.abs(F.b.x) > 0.5 ? (F.b.x < 0 ? 'W' : 'E') : F.b.z < 0 ? 'N' : 'S';
      const s0 = wall === 'W' || wall === 'E' ? D.z : D.x;
      const [, s, y] = firstFree([[wall, s0, 1.45], [wall, s0 - 0.5, 1.45], [wall, s0 + 0.5, 1.45], [wall, s0, 1.62]], pw, ph);
      hang(portrait, wall, s, y);
    }
  }

  // el calendario de taco (y la esquela del abuelo, clavada con una chincheta al lado)
  const cal = calendarGroup(R, S.calendarTexture(fonts, LOADED.picture || imgs.calendar_picture || null));
  {
    const C = S.CAL, [bw, bh] = C.boardSize;
    const sp = SP.calendar;
    // junto a la mesa (pared oeste, al norte); si no, junto a la puerta o en otra pared libre
    const list = sp?.pos ? [] : [['W', -9.4, 1.48], ['W', -9.25, 1.55], ['E', -7.45, 1.45], ['N', -1.0, 1.5], ['S', -3.62, 1.5], ['E', -9.28, 1.5]];
    if (sp?.pos) { cal.position.copy(sp.pos); cal.rotation.set(0, sp.ry ?? 0, 0); placed(cal); }
    else {
      const [wall, s, y] = firstFree(list, bw + 0.24, bh);
      hang(cal, wall, s, y);
    }
  }

  // tres fotos de montería, enmarcadas, juntas
  const photos = new THREE.Group();
  photos.name = 'monteriaPhotos';
  {
    const atlas = S.monteriaTexture(), PH = S.PHOTOS;
    const mat = new THREE.MeshStandardMaterial({ name: 'monteriaPrint', map: atlas, roughness: 0.9 });
    mat.userData.noShadow = true;
    const frame = (k, h, ox, oy, seed, tilt) => {
      atlas.userData = { aspect: PH[k].aspect };
      const f = framedPicture(R, atlas, { h, frame: 'black', mat: 0.018, tilt, lean: 0.04, seed });
      f.traverse((o) => {
        if (!o.isMesh || o.material?.name !== 'print') return;
        const uv = o.geometry.attributes.uv, r = PH[k].uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(r.u0, r.u1, uv.getX(i)), lerp(r.v0, r.v1, uv.getY(i)));
        o.material.dispose();
        o.material = mat;
      });
      f.position.set(ox, oy, 0);
      photos.add(f);
      return f;
    };
    frame('junta', 0.2, 0, 0.17, 31, 0.01);
    frame('lobo', 0.17, -0.12, -0.06, 32, -0.02);
    frame('jabali', 0.17, 0.12, -0.05, 33, 0.015);
    atlas.userData = {};
    const sp = SP.photos;
    if (sp?.pos) { photos.position.copy(sp.pos); photos.rotation.set(0, sp.ry ?? 0, 0); placed(photos); }
    else {
      const [wall, s, y] = firstFree([['W', -6.8, 1.42], ['E', -7.45, 1.3], ['S', -3.62, 1.45], ['N', -3.45, 1.4], ['E', -9.25, 1.15], ['W', -9.3, 1.4]], 0.5, 0.5);
      hang(photos, wall, s, y);
    }
  }
  batchGlass(root, glassMat(R)); // los cristales de estos cuadros, en una sola malla

  // el banderín de la mesa (el paño lo pone studyprops: su material 'tableFlag', con las UV de S.FLAG):
  // el color (el fleco va en el alfa), las normales del satén y la rugosidad y el metal (el oro del fleco)
  const flagCloth = props?.tableFlag || findMesh(root, (o) => o.material?.name === 'tableFlag');
  let banderin = null;
  if (flagCloth?.material) {
    const m = flagCloth.material;
    banderin = S.banderinTexture();
    for (const k of ['map', 'normalMap', 'roughnessMap']) m[k]?.dispose();
    m.map = banderin;
    m.normalMap = banderin.userData.normalMap;
    m.normalScale.set(0.7, 0.7);
    m.roughnessMap = m.metalnessMap = banderin.userData.rmMap;
    m.roughness = 1;
    m.metalness = 1;
    m.needsUpdate = true;
  }

  // las texturas, ya en la GPU: nada que subir de golpe cuando se abra la puerta C
  root.traverse((o) => { if (o.userData.paper && o.material?.map) H.renderer?.initTexture?.(o.material.map); });
  if (banderin) for (const t of [banderin, banderin.userData.normalMap, banderin.userData.rmMap]) H.renderer?.initTexture?.(t);
  console.info('[despacho] papeles en', Math.round(performance.now() - t0), 'ms;', readables.length, 'para leer', tSpot ? '(hoja en la máquina)' : '(hoja en la mesa)');

  let noteTex = null;
  const rosarioNoteTexture = () => (noteTex ||= S.rosarioNoteTexture(fonts));
  rosarioNoteTexture.size = S.PAPER.note.size;
  rosarioNoteTexture.back = S.PAPER.note.back;
  return { readables, rosarioNoteTexture, banderin, typedSheet, portrait, calendar: cal, photos, book: bookItem, telegram: tgItem, baptism: bpItem };
}

function findByName(root, re) {
  return findMesh(root, (o) => re.test(o.name || ''), false);
}
function findMesh(root, test, meshOnly = true) {
  let f = null;
  root.traverse((o) => { if (!f && (!meshOnly || o.isMesh) && test(o)) f = o; });
  return f;
}

// La máquina de escribir de studyprops (si la hay, por su nombre): la hoja sale de su rodillo, arriba
// y atrás (su frente, +z local, mira al que escribe)
function findRoller(root) {
  const tw = findByName(root, /typewriter|m[aá]quina|olivetti/i);
  if (!tw) return null;
  tw.updateWorldMatrix(true, true);
  const inv = new THREE.Matrix4().copy(tw.matrixWorld).invert(), lb = new THREE.Box3(), m4 = new THREE.Matrix4();
  tw.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry.computeBoundingBox();
    lb.union(_b.copy(o.geometry.boundingBox).applyMatrix4(m4.multiplyMatrices(inv, o.matrixWorld)));
  });
  if (lb.isEmpty()) return null;
  const p = V((lb.min.x + lb.max.x) / 2, lb.max.y - 0.012, lerp(lb.min.z, lb.max.z, 0.32)).applyMatrix4(tw.matrixWorld);
  const q = tw.getWorldQuaternion(new THREE.Quaternion()).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -0.16));
  return { pos: p, quat: q };
}

// El calendario de taco: el cartón, el taco con la hoja de hoy y, al lado, la esquela clavada con
// una chincheta. Un solo material (el atlas). Origen: centro del cartón, en la pared; frente a +z.
function calendarGroup(R, tex) {
  const C = S.CAL, [bw, bh] = C.boardSize, [sw, sh] = C.sheetSize, [ew, eh] = C.esquelaSize;
  const mat = paperMat(tex, 'studyCalendar');
  const g = new THREE.Group();
  g.name = 'calendar';
  const edgeR = { u0: C.edges.u0, v0: C.edges.v0, u1: C.edges.u0 + 0.01, v1: C.edges.v1 };
  const board = new THREE.Mesh(atlasBox(bw, bh, 0.003, [edgeR, edgeR, edgeR, edgeR, C.board, edgeR]), mat);
  board.position.set(0, 0, 0.0015);
  board.rotation.z = 0.012;
  const block = new THREE.Mesh(atlasBox(sw, sh, 0.012, [C.edges, C.edges, C.edges, C.edges, C.sheet, C.edges]), mat);
  block.position.set(0, -bh / 2 + 0.035 + sh / 2, 0.003 + 0.006);
  block.rotation.z = 0.012;
  const clip = new THREE.Mesh(sheetGeometry(ew, eh, { nx: 4, ny: 5, zf: (x, y) => 0.0015 * (1 - (2 * y) / eh) ** 2 * 0.5, uvF: rectUV(C.esquela, ew, eh), uvB: rectUV(C.edges, ew, eh) }), mat);
  clip.position.set(bw / 2 + 0.03 + ew / 2, -0.05, 0.0012);
  clip.rotation.z = -0.05;
  for (const m of [board, block, clip]) { m.castShadow = true; m.receiveShadow = true; g.add(m); }
  g.add(mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.002, 8), R.simple.iron, 0, bh / 2 - 0.012, 0.004, { rx: Math.PI / 2 })); // el clavo
  g.add(mesh(new THREE.CylinderGeometry(0.005, 0.0055, 0.0025, 10), R.simple.brass, clip.position.x, -0.05 + eh / 2 - 0.01, 0.0035, { rx: Math.PI / 2 })); // la chincheta
  return g;
}

// Sin la foto: un retrato militar genérico, oscuro (busto de uniforme con gorra, en sepia)
function genericPortrait() {
  const W = 512, H = 700, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const bg = x.createRadialGradient(W / 2, H * 0.38, 40, W / 2, H / 2, H * 0.7);
  bg.addColorStop(0, '#8a7c66');
  bg.addColorStop(1, '#1e1914');
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#211b15';
  x.beginPath(); x.moveTo(60, H); x.quadraticCurveTo(90, 470, 256, 440); x.quadraticCurveTo(422, 470, 452, H); x.fill();
  x.fillStyle = '#a08a6c';
  x.beginPath(); x.ellipse(256, 330, 78, 98, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#17120e';
  x.beginPath(); x.ellipse(256, 236, 96, 34, 0, 0, Math.PI * 2); x.fill();
  x.fillRect(176, 214, 160, 30);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData = { aspect: W / H };
  return t;
}
