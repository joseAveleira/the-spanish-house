// Agarres: cómo se pone la mano en cada cosa que coge (VR).
//
// Cada objeto interactivo declara una forma sencilla en coordenadas locales de su nodo
// (posiciones en esas coordenadas; radios en metros):
//   G.bar(a, b, r)           barra, asa, palanca, canto de una puerta: la mano la rodea
//   G.cyl(c, axis, r, h)     vaso, brocha, barra de jabón: la rodea por un lado
//   G.lathe(c, axis, prof)   pieza torneada (pie del quinqué): prof = [[altura, radio], …]
//   G.box(c, size, axis)     frasco plano: la mano lo rodea a lo largo de axis
//   G.ball(c, r)             bola, cabeza: la mano la envuelve
//   G.pinch(c, size)         cosas finas o pequeñas (perilla, gafas, caja): pulgar contra
//                            dedos; con { edge: true }, por el canto más cercano (foto, estampa)
// planGrip() coloca la mano sobre la forma (según por dónde llega la mano) y cierra cada
// dedo hasta que toca de verdad (cinemática directa contra la forma): la misma mano se
// adapta a una palanca de puerta, a un vaso o a la cintura de la muñeca.
import * as THREE from 'three';
import { POSES, FINGERS, fingerAngles } from './handmodel.js';

const V3 = (a) => (a?.isVector3 ? a.clone() : new THREE.Vector3(...(Array.isArray(a) ? a : [0, 0, 0])));
const AXES = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const AX = (a) => V3(AXES[a] || a).normalize();

// c = 'auto': el centro de la caja del objeto (lo pone Grabbable)
export const G = {
  bar: (a, b, r = 0.01, o = {}) => ({ ...o, kind: 'bar', a: V3(a), b: V3(b), r }),
  cyl: (c, axis = 'y', r = 0.03, h = 0.08, o = {}) => ({ ...o, kind: 'cyl', c: V3(c), auto: c === 'auto', axis: AX(axis), r, h }),
  lathe: (c, axis = 'y', prof = [[0, 0.03], [0.05, 0.03]], o = {}) => ({ ...o, kind: 'lathe', c: V3(c), axis: AX(axis), prof: prof.map(([h, r]) => [h, r]) }),
  box: (c, size = [0.03, 0.08, 0.03], axis = 'y', o = {}) => ({ ...o, kind: 'box', c: V3(c), auto: c === 'auto', size: V3(size), axis: AX(axis) }),
  ball: (c, r = 0.02, o = {}) => ({ ...o, kind: 'ball', c: V3(c), auto: c === 'auto', r }),
  // at: dónde queda la pinza (por defecto, el centro de la caja)
  pinch: (c, size = [0.02, 0.02, 0.02], o = {}) => ({ ...o, kind: 'pinch', c: V3(c), auto: c === 'auto', size: V3(size), at: o.at ? V3(o.at) : null }),
};
const LINEAR = { bar: 1, cyl: 1, lathe: 1, box: 1 }; // formas con eje: la mano lo rodea

// copia de una forma (cada objeto la suya: Grabbable rellena las 'auto')
export const cloneGrip = (s) => {
  const o = { ...s };
  for (const k of ['a', 'b', 'c', 'axis', 'size', 'at']) if (s[k]?.isVector3) o[k] = s[k].clone();
  return o;
};

// el puño del modelo en reposo rodea un mango de ~2 cm (el del mando)
const R0 = 0.019;
const FINGER_R = { piel: 0.0085, guantes: 0.0098 };
let fingerR = FINGER_R.piel;
export const setGripStyle = (style) => { fingerR = FINGER_R[style] || FINGER_R.piel; };

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _u = new THREE.Vector3(), _w = new THREE.Vector3();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();
const _f = new THREE.Vector3(), _zc = new THREE.Vector3(), _dc = new THREE.Vector3();
const _qh = new THREE.Quaternion(), _qq = new THREE.Quaternion();
const _m = new THREE.Matrix4(), _mi = new THREE.Matrix4(), _mb = new THREE.Matrix4(), _n3 = new THREE.Matrix3();
const clamp = THREE.MathUtils.clamp;

// ---------------------------------------------------------------------------- en el mundo
// Forma en coordenadas del mundo (sin escala en los radios: van en metros). Las formas con
// eje (bar, cyl, lathe, box) quedan como un tramo a→b.
function worldPrim(spec, node, out = {}) {
  node.updateWorldMatrix(true, false);
  const M = node.matrixWorld;
  out.kind = spec.kind;
  if (spec.kind === 'bar') {
    out.a = (out.a || new THREE.Vector3()).copy(spec.a).applyMatrix4(M);
    out.b = (out.b || new THREE.Vector3()).copy(spec.b).applyMatrix4(M);
    out.r = spec.r;
  } else if (spec.kind === 'cyl') {
    const n = _u.copy(spec.axis).transformDirection(M);
    out.a = (out.a || new THREE.Vector3()).copy(spec.c).applyMatrix4(M).addScaledVector(n, -spec.h / 2);
    out.b = (out.b || new THREE.Vector3()).copy(out.a).addScaledVector(n, spec.h);
    out.r = spec.r;
  } else if (spec.kind === 'lathe') {
    // las alturas del perfil, en metros del mundo (escala a lo largo del eje)
    const s = _c.copy(spec.axis).applyMatrix3(_n3.setFromMatrix4(M)).length();
    out.a = (out.a || new THREE.Vector3()).copy(spec.c).applyMatrix4(M);
    const P = spec.prof, hMax = P[P.length - 1][0];
    out.b = (out.b || new THREE.Vector3()).copy(spec.axis).multiplyScalar(hMax).add(spec.c).applyMatrix4(M);
    out.prof = (out.prof && out.prof.length === P.length ? out.prof : P.map(() => [0, 0]));
    for (let i = 0; i < P.length; i++) { out.prof[i][0] = P[i][0] * s; out.prof[i][1] = P[i][1]; }
  } else if (spec.kind === 'ball') {
    out.c = (out.c || new THREE.Vector3()).copy(spec.c).applyMatrix4(M);
    out.r = spec.r;
  } else { // box, pinch
    out.c = (out.c || new THREE.Vector3()).copy(spec.c).applyMatrix4(M);
    out.at = (out.at || new THREE.Vector3()).copy(spec.at || spec.c).applyMatrix4(M);
    out.q = (out.q || new THREE.Quaternion()).setFromRotationMatrix(_mb.extractRotation(M));
    // medidas en metros del mundo (el nodo puede estar escalado)
    _b.setFromMatrixScale(M);
    out.h = (out.h || new THREE.Vector3()).copy(spec.size).multiply(_b).multiplyScalar(0.5);
    out.edge = !!spec.edge;
    if (spec.kind === 'box') {
      // tramo a lo largo del eje, de tapa a tapa
      const n = _u.copy(spec.axis).transformDirection(M);
      const half = Math.abs(spec.axis.x) * out.h.x + Math.abs(spec.axis.y) * out.h.y + Math.abs(spec.axis.z) * out.h.z;
      out.a = (out.a || new THREE.Vector3()).copy(out.c).addScaledVector(n, -half);
      out.b = (out.b || new THREE.Vector3()).copy(out.c).addScaledVector(n, half);
    }
  }
  return out;
}

// radio de una pieza torneada a la altura h (perfil en metros)
function latheR(P, h) {
  if (h <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) {
    if (h <= P[i][0]) { const [h0, r0] = P[i - 1], [h1, r1] = P[i]; return r0 + (r1 - r0) * ((h - h0) / Math.max(1e-6, h1 - h0)); }
  }
  return P[P.length - 1][1];
}

// medio grosor de una caja en la dirección (mundo) dir
const _be = new THREE.Vector3(), _bq = new THREE.Quaternion();
function boxExtent(prim, dir) {
  _be.copy(dir).applyQuaternion(_bq.copy(prim.q).invert());
  return Math.abs(_be.x) * prim.h.x + Math.abs(_be.y) * prim.h.y + Math.abs(_be.z) * prim.h.z;
}

// distancia con signo de p a la forma (mundo o espacio de la mano, según dónde esté prim)
function sdf(prim, p) {
  const k = prim.kind;
  if (k === 'bar' || k === 'cyl' || k === 'lathe') {
    _u.subVectors(prim.b, prim.a);
    const L2 = _u.lengthSq() || 1e-9;
    const t = clamp(_w.subVectors(p, prim.a).dot(_u) / L2, 0, 1);
    if (k === 'bar') return _c.copy(prim.a).addScaledVector(_u, t).distanceTo(p) - prim.r;
    // cilindro (o pieza torneada) con tapas planas
    const L = Math.sqrt(L2), h = _w.dot(_u) / L;
    const radial = _c.copy(_w).addScaledVector(_u, -h / L).length();
    const dr = radial - (k === 'lathe' ? latheR(prim.prof, clamp(h, 0, L)) : prim.r), dh = Math.abs(h - L / 2) - L / 2;
    return Math.min(Math.max(dr, dh), 0) + Math.hypot(Math.max(dr, 0), Math.max(dh, 0));
  }
  if (k === 'ball') return p.distanceTo(prim.c) - prim.r;
  _w.subVectors(p, prim.c).applyQuaternion(_qq.copy(prim.q).invert());
  const qx = Math.abs(_w.x) - prim.h.x, qy = Math.abs(_w.y) - prim.h.y, qz = Math.abs(_w.z) - prim.h.z;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0);
}

// Pinza por el canto: el punto del borde de la placa (foto, estampa) más cercano a p,
// metido un poco hacia dentro
const EDGE_IN = 0.012, XYZ = ['x', 'y', 'z'];
function edgePoint(prim, p, out) {
  const iq = _qq.copy(prim.q).invert();
  _w.subVectors(p, prim.c).applyQuaternion(iq);
  const h = prim.h, thin = h.x <= h.y && h.x <= h.z ? 'x' : h.y <= h.z ? 'y' : 'z';
  let best = null, bestK = -1;
  for (const ax of XYZ) {
    if (ax === thin) { _w[ax] = 0; continue; }
    const lim = Math.max(0, h[ax] - EDGE_IN);
    _w[ax] = clamp(_w[ax], -lim, lim);
    const k = lim > 0 ? Math.abs(_w[ax]) / lim : 0;
    if (k > bestK) { bestK = k; best = ax; }
  }
  if (best) _w[best] = Math.sign(_w[best] || 1) * Math.max(0, h[best] - EDGE_IN);
  return out.copy(_w).applyQuaternion(prim.q).add(prim.c);
}

const _wp = {};
// Distancia (m) de un punto del mundo a la forma de agarre: para el brillo y el alcance
export function gripDistance(spec, node, p) {
  return sdf(worldPrim(spec, node, _wp), p);
}
// Lo mismo con la forma ya pasada al mundo (kinds/base.js la guarda un fotograma)
export { worldPrim };
export const primDistance = (prim, p) => sdf(prim, p);

// Punto del eje (o de la caja) donde irá la mano, según por dónde llega p: el centro de la
// pinza, o el punto del eje con un margen en las puntas
function anchorPoint(spec, w, p, out) {
  if (LINEAR[w.kind]) {
    _u.subVectors(w.b, w.a);
    const L = _u.length() || 1e-6;
    _u.divideScalar(L);
    const m = Math.min(L / 2, spec.margin ?? 0.04);
    return out.copy(w.a).addScaledVector(_u, clamp(_w.subVectors(p, w.a).dot(_u), m, L - m));
  }
  if (w.kind === 'ball') return out.copy(w.c);
  return w.edge ? edgePoint(w, p, out) : out.copy(w.at);
}

// Dónde brilla: en la superficie de la forma, del lado por el que llega la mano (p)
export function gripPoint(spec, node, out, p = null) {
  return primGlow(spec, worldPrim(spec, node, _wp), out, p);
}
export function primGlow(spec, w, out, p = null) {
  if (!p) {
    if (LINEAR[w.kind]) return out.lerpVectors(w.a, w.b, 0.5);
    return out.copy(w.kind === 'ball' ? w.c : w.at);
  }
  anchorPoint(spec, w, p, out);
  if (w.kind === 'pinch') return out;
  let r = w.r;
  _p.subVectors(p, out);
  if (LINEAR[w.kind]) {
    _u.subVectors(w.b, w.a).normalize();
    _p.addScaledVector(_u, -_p.dot(_u)); // hacia la mano, de lado
    if (w.kind === 'lathe') r = latheR(w.prof, _q.subVectors(out, w.a).dot(_u));
    else if (w.kind === 'box') r = _p.lengthSq() > 1e-9 ? boxExtent(w, _q.copy(_p).normalize()) : 0;
  }
  const d = _p.length();
  return d > 1e-6 ? out.addScaledVector(_p, Math.min(r, d) / d) : out;
}

// ---------------------------------------------------------------------------- dedos
const CHAIN_SAMPLES = Object.fromEntries(FINGERS.map((f) => [f, ['phalanx-intermediate', 'phalanx-distal', 'tip'].map((j) => `${f}-finger-${j}`)]));

function boneRoot(rig, name, out) {
  return out.copy(rig.bones[name].position).applyMatrix4(rig.place.matrix);
}

// ¿algún tramo de estos huesos se mete en la forma? (también a medio camino entre huesos)
function touches(rig, prim, names, prev) {
  let last = null;
  for (const n of names) {
    const p = boneRoot(rig, n, _p);
    if (sdf(prim, p) < fingerR) return true;
    if (last && sdf(prim, _q.lerpVectors(last, p, 0.5)) < fingerR) return true;
    last = (prev || (prev = new THREE.Vector3())).copy(p);
  }
  return false;
}

const _ang = [0, 0, 0, 0];
const C_OPEN = -0.2; // mano bien abierta (algo más que la postura 'open')
const _pa = new THREE.Vector3(), _pb = new THREE.Vector3(), _pc = new THREE.Vector3(), _prev = new THREE.Vector3();

// ¿Con la mano abierta ya se mete la forma en los dedos o en la palma? (la mano está
// demasiado pegada: un vaso, la panza de la jarra)
function tooClose(rig, prim) {
  for (let i = 0; i < 3; i++) {
    const f = FINGERS[i], spread = fingerAngles(C_OPEN, _ang);
    rig.finger(rig.links[f], _ang[0], _ang[1], _ang[2], _ang[3], POSES.spread[i] * spread * rig.mirror);
    if (touches(rig, prim, CHAIN_SAMPLES[f], _prev)) return true;
  }
  for (const f of FINGERS) {
    boneRoot(rig, `${f}-finger-metacarpal`, _pa);
    boneRoot(rig, `${f}-finger-phalanx-proximal`, _pb);
    if (sdf(prim, _pb) < fingerR) return true; // nudillo
    _pc.lerpVectors(_pa, _pb, 0.6);
    _pc.x -= rig.mirror * 0.012; // la piel de la palma
    if (sdf(prim, _pc) < 0.002) return true;
  }
  return false;
}

// falanges de cada dedo: [hueso donde empieza, hueso donde acaba]
const SEGS = Object.fromEntries(FINGERS.map((f) => [f, ['proximal', 'intermediate', 'distal', 'tip'].map((j) => `${f}-finger-${j === 'tip' ? 'tip' : 'phalanx-' + j}`)]));
// ¿qué falange (0 la de la base, 1 la media, 2 la punta) toca la forma, desde `from`? (o -1)
function segTouch(rig, prim, f, from = 0) {
  const B = SEGS[f];
  for (let s = from; s < 3; s++) {
    boneRoot(rig, B[s + 1], _pb);
    if (sdf(prim, _pb) < fingerR) return s;
    boneRoot(rig, B[s], _pa);
    if (sdf(prim, _pc.lerpVectors(_pa, _pb, 0.5)) < fingerR) return s;
  }
  return -1;
}
const MAX_PIP = 110, MAX_DIP = 80;

// ¿toca el pulgar? (de media falange en adelante: la base está pegada a la palma)
function thumbTouch(rig, prim) {
  boneRoot(rig, 'thumb-phalanx-proximal', _pa);
  boneRoot(rig, 'thumb-phalanx-distal', _pb);
  if (sdf(prim, _pc.lerpVectors(_pa, _pb, 0.6)) < fingerR) return true;
  if (sdf(prim, _pb) < fingerR) return true;
  boneRoot(rig, 'thumb-tip', _pa);
  if (sdf(prim, _pa) < fingerR) return true;
  return sdf(prim, _pc.lerpVectors(_pa, _pb, 0.5)) < fingerR;
}

// Cierra un dedo contra la forma como se cierra de verdad: todo a la vez hasta el primer
// roce; si roza la falange de la base, siguen la media y la punta; si roza la media, solo la
// punta. Así la mano abraza un vaso y se queda en gancho en una palanca.
function fitFinger(rig, prim, i, pinch, out) {
  const f = FINGERS[i], L = rig.links[f], o = i * 5;
  const c0 = pinch && i > 0 ? 0.2 : C_OPEN, cMax = pinch && i > 0 ? 0.62 : 1;
  const set = (a, sp) => rig.finger(L, a[0], a[1], a[2], a[3], POSES.spread[i] * sp * rig.mirror);
  const good = [0, 0, 0, 0];
  let spread = fingerAngles(c0, good), hit = -1;
  for (let c = c0; c <= cMax + 1e-4; c += 0.025) {
    const sp = fingerAngles(c, _ang);
    set(_ang, sp);
    hit = segTouch(rig, prim, f);
    if (hit >= 0) break;
    for (let k = 0; k < 4; k++) good[k] = _ang[k];
    spread = sp;
  }
  if (hit >= 0 && hit < 2 && !(pinch && i > 0)) {
    // la falange de la base ya toca: doblamos la media y la punta (o solo la punta)
    let from = hit + 1;
    for (let n = 0; n < 40 && from < 3; n++) {
      for (let k = 0; k < 4; k++) _ang[k] = good[k];
      if (from === 1) { _ang[2] = Math.min(MAX_PIP, _ang[2] + 4); _ang[3] = Math.min(MAX_DIP, _ang[3] + 2.6); }
      else _ang[3] = Math.min(MAX_DIP, _ang[3] + 4);
      if (_ang[2] === good[2] && _ang[3] === good[3]) break; // al tope
      set(_ang, spread);
      const h = segTouch(rig, prim, f, from);
      if (h >= 0) { from = h + 1; continue; }
      for (let k = 0; k < 4; k++) good[k] = _ang[k];
    }
  }
  out.set(good, o);
  out[o + 4] = spread;
}

// Cierra cada dedo hasta tocar la forma (prim en el espacio de la raíz de la mano)
function fitFingers(rig, prim, pinch) {
  const out = new Float32Array(25);
  for (let i = 0; i < 4; i++) fitFinger(rig, prim, i, pinch, out);
  // pulgar: de levantado a cerrado, hasta que toque con la falange o la yema (su base, junto
  // a la palma, casi siempre roza: no cuenta)
  const T0 = pinch ? POSES.thumbRest : POSES.thumbUp, T1 = POSES.thumbWrap, th = [0, 0, 0, 0, 0];
  let tBest = 0;
  for (let t = 0; t <= 1.0001; t += 0.04) {
    for (let k = 0; k < 5; k++) th[k] = T0[k] + (T1[k] - T0[k]) * t;
    rig.thumb(rig.links.thumb, th[0], th[1], th[2], th[3], th[4]);
    if (thumbTouch(rig, prim)) break;
    tBest = t;
  }
  for (let k = 0; k < 5; k++) out[20 + k] = T0[k] + (T1[k] - T0[k]) * tBest;
  rig.apply(); // deja el modelo como estaba (los parámetros suavizados de siempre)
  return out;
}

// Punto entre la yema del índice y la del pulgar en una pinza de referencia (espacio de la raíz)
function pinchPoint(rig) {
  if (rig._pinch) return rig._pinch;
  fingerAngles(0.5, _ang);
  rig.finger(rig.links.index, _ang[0], _ang[1], _ang[2], _ang[3], 0);
  const T0 = POSES.thumbRest, T1 = POSES.thumbWrap;
  rig.thumb(rig.links.thumb, ...T0.map((v, k) => v + (T1[k] - v) * 0.6));
  const a = boneRoot(rig, 'index-finger-tip', new THREE.Vector3());
  const b = boneRoot(rig, 'thumb-tip', new THREE.Vector3());
  rig.apply();
  return (rig._pinch = a.lerp(b, 0.5));
}

// ---------------------------------------------------------------------------- el plan
const _prim = {}, _primR = {}, _sd = new THREE.Vector3();

// La forma del mundo vista desde una colocación de la mano (rootW, giro Q)
function toRootSpace(w, rootW, Q, r) {
  _mi.copy(rootW).invert();
  r.kind = w.kind;
  if (w.kind === 'bar' || w.kind === 'cyl' || w.kind === 'lathe') {
    r.a = (r.a || new THREE.Vector3()).copy(w.a).applyMatrix4(_mi);
    r.b = (r.b || new THREE.Vector3()).copy(w.b).applyMatrix4(_mi);
    r.r = w.r;
    r.prof = w.prof;
  } else if (w.kind === 'ball') {
    r.c = (r.c || new THREE.Vector3()).copy(w.c).applyMatrix4(_mi);
    r.r = w.r;
  } else {
    r.c = (r.c || new THREE.Vector3()).copy(w.c).applyMatrix4(_mi);
    r.q = (r.q || new THREE.Quaternion()).copy(Q).invert().multiply(w.q);
    r.h = (r.h || new THREE.Vector3()).copy(w.h);
  }
  return r;
}
// Dónde va la mano (raíz del modelo: centro del puño, -Z del meñique al índice, dorso a +X
// en la derecha) y con qué postura de dedos, para coger `spec` del nodo `node`.
//   mode 'hand': la mano irá al objeto (puerta, cajón): se coloca del lado por el que llega
//   mode 'object': el objeto vendrá a la mano: se coge por el lado al que ya mira la palma,
//   para que gire lo menos posible
//   devuelve { node, rootInNode, rootW, pose, point }
export function planGrip(spec, node, hand, mode = 'hand') {
  const rig = hand.rig;
  // desde el mando (body), no desde el modelo: puede estar aún volviendo de otro agarre
  const ref = hand.body || rig.root;
  ref.updateWorldMatrix(true, false);
  const F = _f.setFromMatrixPosition(ref.matrixWorld);
  const Qh = ref.getWorldQuaternion(_qh);
  const zCur = _zc.set(0, 0, -1).applyQuaternion(Qh);
  const dCur = _dc.set(rig.mirror, 0, 0).applyQuaternion(Qh); // hacia el dorso
  const w = worldPrim(spec, node, _prim);
  const O = new THREE.Vector3(), Q = new THREE.Quaternion(), point = new THREE.Vector3();
  const side = _sd.set(0, 0, 0);
  if (LINEAR[w.kind]) {
    anchorPoint(spec, w, F, point);
    _u.subVectors(w.b, w.a).normalize();
    // de qué lado se pone la mano: hacia donde mira su dorso (si el objeto viene a la mano)
    // o por donde llega (y si llega justo encima del eje, también hacia su dorso)
    if (mode === 'object') side.copy(dCur).addScaledVector(_u, -dCur.dot(_u));
    if (side.lengthSq() < 0.04) {
      side.subVectors(F, point).addScaledVector(_u, -_w.subVectors(F, point).dot(_u));
      if (side.lengthSq() < 1e-6) side.copy(dCur).addScaledVector(_u, -dCur.dot(_u));
      if (side.lengthSq() < 1e-6) side.set(0, 1, 0).addScaledVector(_u, -_u.y); // último recurso
      if (side.lengthSq() < 1e-6) side.set(1, 0, 0).addScaledVector(_u, -_u.x);
    }
    side.normalize();
    // el índice, hacia donde ya apunta la mano
    const s = zCur.dot(_u) >= 0 ? 1 : -1;
    _z.copy(_u).multiplyScalar(-s);
    _x.copy(side).multiplyScalar(rig.mirror).addScaledVector(_z, -side.dot(_z) * rig.mirror).normalize();
    _y.crossVectors(_z, _x);
    Q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    const r = w.kind === 'lathe' ? latheR(w.prof, _q.subVectors(point, w.a).dot(_u)) : w.kind === 'box' ? boxExtent(w, side) : w.r;
    O.copy(point).addScaledVector(side, Math.max(0, r - R0));
  } else if (w.kind === 'ball') {
    point.copy(w.c);
    if (mode === 'object') side.copy(dCur);
    else side.subVectors(F, w.c);
    if (side.lengthSq() < 1e-6) side.copy(dCur);
    side.normalize();
    _x.copy(side).multiplyScalar(rig.mirror);
    // +Z de la raíz = -(hacia donde apunta el índice ahora): la mano no se da la vuelta
    _z.copy(zCur).negate().addScaledVector(_x, zCur.dot(_x));
    if (_z.lengthSq() < 1e-6) _z.set(0, 1, 0).addScaledVector(_x, -_x.y);
    if (_z.lengthSq() < 1e-6) _z.set(1, 0, 0).addScaledVector(_x, -_x.x);
    _z.normalize();
    _y.crossVectors(_z, _x);
    Q.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
    O.copy(w.c).addScaledVector(side, Math.max(0, w.r - 0.021));
  } else {
    // pinza: la mano no gira; el objeto queda entre el pulgar y el índice
    anchorPoint(spec, w, hand.position || F, point);
    Q.copy(Qh);
    O.copy(pinchPoint(rig)).applyQuaternion(Q).negate().add(point);
  }
  const rootW = new THREE.Matrix4();
  const r = _primR;
  // si con la mano abierta ya se mete en los dedos o en la palma, la separamos un poco
  // (en pasos de 4 mm) hasta que quepa; luego cerramos los dedos contra la forma
  for (let k = 0; k < 13; k++) {
    rootW.compose(O, Q, _b.set(1, 1, 1));
    toRootSpace(w, rootW, Q, r);
    if (w.kind === 'pinch' || k === 12 || !tooClose(rig, r)) break;
    O.addScaledVector(side, 0.004);
  }
  const pose = fitFingers(rig, r, w.kind === 'pinch');
  node.updateWorldMatrix(true, false);
  const rootInNode = new THREE.Matrix4().copy(node.matrixWorld).invert().multiply(rootW);
  return { node, rootInNode, rootW, pose, point };
}
