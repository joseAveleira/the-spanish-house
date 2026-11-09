// Manos realistas para los mandos de las Quest.
//
// Modelo «generic-hand» de WebXR Input Profiles (licencia MIT, © 2019 Amazon), en
// public/assets/hands. Son 25 huesos sueltos bajo una raíz, con los ejes de WebXR:
// -Z apunta hacia la punta del dedo y +Y hacia el dorso. Los colocamos por
// cinemática directa: cada articulación gira sobre su eje X (flexión hacia la palma)
// partiendo de la postura de reposo del modelo.
//
//   const rig = new HandRig(await loadHandTemplate('right'), 'right', handMaterial());
//   grip.add(rig.root);
//   rig.drive({ trigger, triggerTouch, squeeze, thumbDown, hold, candle }, dt); // cada fotograma
//
// Las posturas se ajustan en POSES (grados) y la colocación sobre el mando en
// GRIP_FIT. tools/handlab/ las enseña junto al mando real para retocarlas.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { knitTextures } from '../world/textures.js';

const DEG = THREE.MathUtils.DEG2RAD;
export const FINGERS = ['index', 'middle', 'ring', 'pinky'];
const JOINTS = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'];
const CHAINS = {
  thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'],
  ...Object.fromEntries(FINGERS.map((f) => [f, JOINTS.map((j) => `${f}-finger-${j}`)])),
};

// Posturas en grados (flexión positiva = hacia la palma).
//   dedo:   [base en la palma, nudillo, falange media, punta]
//   pulgar: [flexión, separación, giro] en la base, nudillo, punta
export const POSES = {
  open: [2, 30, 42, 20], // mano suelta (sin apretar el agarre), aún curvada sobre el mango
  wrap: [3, 55, 80, 45], // rodeando el mango
  fist: [6, 82, 100, 65], // puño (al coger cosas)
  point: [0, 4, 6, 3], // índice estirado (sin tocar el gatillo)
  trigger: [0, 34, 44, 24], // índice apoyado en el gatillo
  pull: [0, 56, 76, 44], // gatillo apretado
  thumbUp: [-8, -18, 0, -4, -4], // pulgar levantado
  thumbRest: [22, 22, 0, 18, 12], // pulgar sobre el joystick o los botones
  thumbWrap: [40, 32, 0, 40, 38], // pulgar cerrando el puño
  // sujetando la palmatoria por el asa: el índice dentro del aro y el pulgar encima
  candle: {
    index: [0, 40, 70, 40], middle: [0, 50, 75, 45], ring: [2, 60, 85, 50], pinky: [4, 65, 85, 50],
    thumb: [20, 20, 0, 15, 10],
  },
  spread: [5, 0, -4, -9], // separación de cada dedo con la mano abierta (+ hacia el pulgar)
};

// lana de los guantes: parda clara, para que las manos se lean en la penumbra
export const GLOVE_TINT = [0.56, 0.47, 0.37];

// Ajuste fino sobre la colocación automática (el puño rodea el mango con el dorso
// hacia fuera): metros y grados en el espacio «grip» de la mano derecha; la
// izquierda usa su reflejo.
export const GRIP_FIT = { pos: [0.008, 0, 0.015], rot: [0, 0, 0] }; // medido sobre el Touch Plus

// Suavizado de los dedos (1/s): alto = responde rápido, bajo = más blando
const SMOOTH = 18;

// ---------------------------------------------------------------------------
const loader = new GLTFLoader();
const templates = {};
export function loadHandTemplate(side, base = 'assets/hands/') {
  const key = base + side;
  return (templates[key] ||= loader.loadAsync(`${base}${side}.glb`).then((g) => { fadeWrist(g.scene); return g.scene; }));
}

// La malla acaba en un corte plano en la muñeca: la desvanecemos en sus últimos 2,5 cm
// (transparencia por vértice) para que la mano flote sin brazo, como en las Quest.
const WRIST_FADE = [0.052, 0.076]; // altura en la postura de reposo (los dedos apuntan a -Y)
function fadeWrist(scene) {
  scene.traverse((o) => {
    if (!o.isSkinnedMesh || o.geometry.attributes.color) return;
    const pos = o.geometry.attributes.position, col = new Float32Array(pos.count * 4);
    for (let i = 0; i < pos.count; i++) {
      const a = 1 - THREE.MathUtils.smoothstep(pos.getY(i), WRIST_FADE[0], WRIST_FADE[1]);
      col.set([1, 1, 1, a], i * 4);
    }
    o.geometry.setAttribute('color', new THREE.BufferAttribute(col, 4));
  });
}

// 'guantes' (de lana, por defecto: noche de noviembre) o 'piel'
export function handMaterial(style = 'guantes') {
  const fade = { vertexColors: true, transparent: true, depthWrite: true }; // muñeca desvanecida
  if (style === 'guantes') {
    const { map, normalMap } = knitTextures([7, 7], GLOVE_TINT);
    return new THREE.MeshStandardMaterial({
      name: 'handGlove', map, normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 1, metalness: 0, ...fade,
    });
  }
  return new THREE.MeshStandardMaterial({ name: 'handSkin', color: 0xc99f86, roughness: 0.55, metalness: 0, ...fade });
}

// Manga de jersey de punto que tapa el corte de la muñeca: se oscurece hacia el codo
// hasta perderse en la penumbra. Va pegada al hueso de la muñeca (+Z = hacia el codo).
let sleeveMat = null, sleeveInside = null;
function makeSleeve() {
  if (!sleeveMat) {
    const { map, normalMap } = knitTextures([5, 5]);
    sleeveMat = new THREE.MeshStandardMaterial({
      name: 'sleeve', color: 0x55505a, map, normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 1, vertexColors: true,
    });
    sleeveInside = new THREE.MeshBasicMaterial({ name: 'sleeveInside', color: 0x060505, side: THREE.BackSide });
  }
  const RX = 0.034, RY = 0.028, Z0 = 0.004, LEN = 0.24;
  const g = new THREE.CylinderGeometry(1, 1.3, 1, 20, 8, true);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = 0.5 - pos.getY(i); // 0 en el puño de la manga, 1 al fondo
    pos.setXYZ(i, pos.getX(i) * RX, pos.getZ(i) * RY, Z0 + t * LEN);
    const c = 1 - 0.88 * Math.pow(t, 1.2);
    col.set([c, c, c], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const cuff = new THREE.TorusGeometry(1, 0.13, 6, 20);
  cuff.scale(RX, RY, RX);
  cuff.translate(0, 0, Z0);
  cuff.setAttribute('color', new THREE.BufferAttribute(new Float32Array(cuff.attributes.position.count * 3).fill(0.9), 3));
  const s = new THREE.Group();
  s.name = 'sleeve';
  for (const [geo, mat] of [[g, sleeveMat], [g, sleeveInside], [cuff, sleeveMat]]) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false;
    m.receiveShadow = mat === sleeveMat;
    s.add(m);
  }
  return s;
}

// ---------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _p = new THREE.Vector3(), _v = new THREE.Vector3();
const _e = new THREE.Euler();
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
const N = 25; // 4 dedos × (4 flexiones + separación) + pulgar (5)

function lerp4(out, o, a, b, t) {
  for (let i = 0; i < 4; i++) out[o + i] = a[i] + (b[i] - a[i]) * t;
}
// c: 0 abierta · 0.6 rodeando el mango · 1 puño
function curlFinger(out, i, c) {
  const o = i * 5;
  if (c < 0.6) lerp4(out, o, POSES.open, POSES.wrap, c / 0.6);
  else lerp4(out, o, POSES.wrap, POSES.fist, (c - 0.6) / 0.4);
  out[o + 4] = 1 - 1.7 * c; // separados con la mano abierta, juntos en el puño
}
// Ángulos de un dedo para un cierre c (0..1) → out[0..3]; devuelve su separación
export function fingerAngles(c, out) {
  if (c < 0.6) lerp4(out, 0, POSES.open, POSES.wrap, c / 0.6);
  else lerp4(out, 0, POSES.wrap, POSES.fist, (c - 0.6) / 0.4);
  return 1 - 1.7 * c;
}
function setFinger(out, i, a, spread) {
  lerp4(out, i * 5, a, a, 0);
  out[i * 5 + 4] = spread;
}
function setThumb(out, a, b = a, t = 0) {
  for (let k = 0; k < 5; k++) out[20 + k] = a[k] + (b[k] - a[k]) * t;
}

export class HandRig {
  constructor(template, side, material, { sleeve = false } = {}) {
    this.side = side;
    this.mirror = side === 'left' ? -1 : 1;
    this.root = new THREE.Group(); // se cuelga del grip del mando
    this.root.name = `hand-${side}`;
    this.place = new THREE.Group(); // colocación de la mano respecto al mando
    this.root.add(this.place);
    this.model = cloneSkinned(template);
    this.place.add(this.model);
    this.bones = {};
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isSkinnedMesh) {
        o.material = material;
        o.frustumCulled = false; // los huesos se mueven fuera de la caja original
        o.castShadow = false;
        o.receiveShadow = true;
        this.mesh = o;
      }
    });
    if (sleeve) this.bones.wrist.add(makeSleeve());
    // eslabones de cada cadena: reposo de la base y, para el resto, desplazamiento y
    // giro relativos al hueso anterior (lo que se conserva al doblar)
    this.links = {};
    for (const [name, chain] of Object.entries(CHAINS)) {
      this.links[name] = chain.map((j, k) => {
        const b = this.bones[j];
        const link = { bone: b, p: b.position.clone(), q: b.quaternion.clone() };
        if (k > 0) {
          const prev = this.bones[chain[k - 1]];
          const inv = prev.quaternion.clone().invert();
          link.t = b.position.clone().sub(prev.position).applyQuaternion(inv);
          link.r = inv.multiply(b.quaternion);
        }
        return link;
      });
    }
    this.params = new Float32Array(N);
    this.target = new Float32Array(N);
    this.fit();
    this.compose({});
    this.params.set(this.target);
    this.apply();
  }

  // Postura objetivo a partir del estado del mando:
  //   trigger, squeeze (0..1) · triggerTouch, thumbDown (dedo apoyado) ·
  //   hold (sujeta algo) · candle (lleva la palmatoria) ·
  //   holdPose (postura de agarre ya calculada para lo que sujeta: grips.js)
  compose(s, out = this.target) {
    if (s.holdPose) {
      out.set(s.holdPose);
      return out;
    }
    if (s.candle && !s.hold) {
      const C = POSES.candle;
      FINGERS.forEach((f, i) => setFinger(out, i, C[f], 0));
      setThumb(out, C.thumb);
      return out;
    }
    const squeeze = s.squeeze || 0, trigger = s.trigger || 0;
    const grip = s.hold ? 0.92 : 0.06 + 0.8 * squeeze;
    for (let i = 1; i < 4; i++) curlFinger(out, i, grip);
    if (s.hold) curlFinger(out, 0, 0.88);
    else if (s.triggerTouch) {
      lerp4(out, 0, POSES.trigger, POSES.pull, trigger);
      out[4] = 0.3;
    } else setFinger(out, 0, POSES.point, 0.8);
    if (s.hold) setThumb(out, POSES.thumbWrap);
    else if (s.thumbDown) setThumb(out, POSES.thumbRest, POSES.thumbWrap, THREE.MathUtils.clamp((squeeze - 0.5) * 2, 0, 1));
    else setThumb(out, POSES.thumbUp);
    return out;
  }

  // Cada fotograma: postura objetivo → suavizado → huesos
  drive(s, dt) {
    this.compose(s);
    const k = dt > 0 ? 1 - Math.exp(-dt * SMOOTH) : 1;
    const P = this.params, T = this.target;
    for (let i = 0; i < N; i++) P[i] += (T[i] - P[i]) * k;
    this.apply();
  }

  apply(P = this.params) {
    for (let i = 0; i < 4; i++) {
      const o = i * 5;
      this.finger(this.links[FINGERS[i]], P[o], P[o + 1], P[o + 2], P[o + 3], POSES.spread[i] * P[o + 4] * this.mirror);
    }
    this.thumb(this.links.thumb, P[20], P[21], P[22], P[23], P[24]);
  }

  finger(L, base, mcp, pip, dip, spread) {
    const q = _q.copy(L[0].q), p = _p.copy(L[0].p);
    if (base) q.multiply(_r.setFromAxisAngle(AX, -base * DEG));
    L[0].bone.position.copy(p);
    L[0].bone.quaternion.copy(q);
    for (let k = 1; k < L.length; k++) {
      const l = L[k];
      p.add(_v.copy(l.t).applyQuaternion(q));
      q.multiply(l.r);
      if (k === 1 && spread) q.multiply(_r.setFromAxisAngle(AY, spread * DEG));
      const a = k === 1 ? mcp : k === 2 ? pip : k === 3 ? dip : 0;
      if (a) q.multiply(_r.setFromAxisAngle(AX, -a * DEG));
      l.bone.position.copy(p);
      l.bone.quaternion.copy(q);
    }
  }

  thumb(L, flex, abd, twist, mcp, ip) {
    const q = _q.copy(L[0].q), p = _p.copy(L[0].p);
    q.multiply(_r.setFromEuler(_e.set(-flex * DEG, abd * DEG * this.mirror, twist * DEG * this.mirror, 'YXZ')));
    L[0].bone.position.copy(p);
    L[0].bone.quaternion.copy(q);
    for (let k = 1; k < L.length; k++) {
      const l = L[k];
      p.add(_v.copy(l.t).applyQuaternion(q));
      q.multiply(l.r);
      const a = k === 1 ? mcp : k === 2 ? ip : 0;
      if (a) q.multiply(_r.setFromAxisAngle(AX, -a * DEG));
      l.bone.position.copy(p);
      l.bone.quaternion.copy(q);
    }
  }

  // Coloca la mano en el espacio «grip»: con los dedos rodeando el mango, el centro
  // del puño va al origen, el eje del mango (del meñique al índice) a -Z y el dorso
  // a +X (derecha) o -X (izquierda), como define WebXR.
  fit() {
    this.compose({ squeeze: 0.68, thumbDown: true, triggerTouch: true, trigger: 0.4 }, this.params);
    this.apply();
    const B = (n) => this.bones[n].position; // huesos sueltos: espacio de la armadura
    const axis = new THREE.Vector3().subVectors(B('index-finger-phalanx-proximal'), B('pinky-finger-phalanx-proximal')).normalize();
    const dorsal = new THREE.Vector3(0, 1, 0).applyQuaternion(this.bones.wrist.quaternion);
    const c = new THREE.Vector3();
    let n = 0;
    for (const f of ['middle', 'ring']) {
      for (const j of JOINTS.slice(1)) { c.add(B(`${f}-finger-${j}`)); n++; }
      c.add(_p.copy(B(`${f}-finger-metacarpal`)).lerp(B(`${f}-finger-phalanx-proximal`), 0.6).addScaledVector(dorsal, -0.014));
      n++;
    }
    c.divideScalar(n);
    const gz = axis.negate();
    const gx = dorsal.multiplyScalar(this.mirror);
    gx.addScaledVector(gz, -gx.dot(gz)).normalize();
    const gy = new THREE.Vector3().crossVectors(gz, gx);
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(gx, gy, gz)).invert();
    const F = GRIP_FIT, m = this.mirror;
    const off = new THREE.Quaternion().setFromEuler(new THREE.Euler(F.rot[0] * DEG, F.rot[1] * DEG * m, F.rot[2] * DEG * m));
    this.place.quaternion.copy(q).premultiply(off);
    this.place.position.copy(c).applyQuaternion(q).negate().applyQuaternion(off).add(new THREE.Vector3(F.pos[0] * m, F.pos[1], F.pos[2]));
    this.place.updateMatrix(); // grips.js pasa los huesos al espacio de la raíz con ella
  }

  // Falange proximal de un dedo, en coordenadas del mundo: centro, dirección hacia la
  // punta y normal de la palma (por ahí pasa el asa de la palmatoria)
  fingerFrame(finger, pos, dir, palm) {
    const a = this.bones[`${finger}-finger-phalanx-proximal`], b = this.bones[`${finger}-finger-phalanx-intermediate`];
    a.updateWorldMatrix(true, false);
    b.updateWorldMatrix(false, false);
    _v.setFromMatrixPosition(a.matrixWorld);
    dir.setFromMatrixPosition(b.matrixWorld).sub(_v).normalize();
    pos.copy(_v).addScaledVector(dir, 0.5 * _v.distanceTo(_p.setFromMatrixPosition(b.matrixWorld)));
    palm.set(0, -1, 0).transformDirection(a.matrixWorld);
  }
}

// ---------------------------------------------------------------------------
// Un objeto colgado de un dedo por un aro (la palmatoria): el aro rodea la falange
// y el objeto se mantiene horizontal girando alrededor del dedo; solo se inclina si
// el dedo se inclina más que la holgura del aro. El objeto queda del lado de la palma.
//   loop: centro del aro en coordenadas locales del objeto (su eje es Z local; el
//   objeto queda hacia -X desde el aro)
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _h = new THREE.Vector3();
const _m = new THREE.Matrix4(), _qt = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
export function hangFromFinger(obj, loop, pos, dir, palm, { play = 25, sag = 0.004, k = 1 } = {}) {
  _h.set(dir.x, 0, dir.z);
  let hl = _h.length();
  if (hl < 1e-3) { _h.set(-palm.x, 0, -palm.z); hl = _h.length() || 1; }
  _h.divideScalar(hl);
  const pitch = Math.atan2(dir.y, hl), lim = play * DEG;
  const extra = Math.sign(pitch) * Math.max(0, Math.abs(pitch) - lim);
  _z.copy(_h).multiplyScalar(Math.cos(extra)).addScaledVector(UP, Math.sin(extra));
  _y.copy(UP).addScaledVector(_z, -_z.y).normalize();
  _x.crossVectors(_y, _z);
  if (_x.dot(palm) > 0) { _z.negate(); _x.negate(); } // el objeto, del lado de la palma
  _qt.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  if (k >= 1) obj.quaternion.copy(_qt);
  else obj.quaternion.slerp(_qt, k);
  obj.position.copy(loop).applyQuaternion(obj.quaternion).negate().add(pos).addScaledVector(_y, -sag);
}
