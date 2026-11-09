// Objetos sueltos: muñeca de flamenca (repuesto), calendario, recordatorio, paño del espejo,
// barreño, orinal, zapatillas, alfombra de trapo, tapetes, ramas secas, la figura de la cocina,
// caja de cerillas, foto suelta y telarañas.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lathe, tube, mesh, mergeByMaterial } from '../geometry.js';
import { mulberry32 } from '../../lib/noise.js';

// ---------------------------------------------------------------------------
// Muñeca flamenca (encima de la cama). Cara hacia +Z. La cabeza gira (evento).
// ---------------------------------------------------------------------------
export function flamencaDoll(R) {
  const g = new THREE.Group();
  const prof = [
    [0.0, 0.0], [0.125, 0.0], [0.132, 0.012], [0.112, 0.034], [0.1, 0.042], [0.118, 0.072], [0.088, 0.096],
    [0.08, 0.102], [0.098, 0.13], [0.068, 0.15], [0.058, 0.158], [0.072, 0.184], [0.044, 0.2],
    [0.034, 0.215], [0.03, 0.24], [0.034, 0.27], [0.037, 0.3], [0.03, 0.318], [0.012, 0.33], [0.0, 0.332],
  ];
  const geo = lathe(prof, 56);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const rr = Math.hypot(x, z);
    if (rr < 1e-5) continue;
    const a = Math.atan2(z, x);
    // volantes: ondulación en los bajos de cada volante
    const hems = [0.012, 0.072, 0.13, 0.184];
    let w = 0;
    for (const hy of hems) w = Math.max(w, 1 - Math.min(1, Math.abs(y - hy) / 0.02));
    const k = 1 + 0.07 * w * Math.sin(a * 14);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  geo.computeVertexNormals();
  g.add(mesh(geo, R.mats.dress, 0, 0, 0));
  const skin = R.mats.dollSkin;
  // brazos: uno en jarras y otro alzado
  g.add(mesh(new THREE.CapsuleGeometry(0.0075, 0.06, 4, 8), skin, 0.05, 0.3, 0.0, { rz: -0.9 }));
  g.add(mesh(new THREE.CapsuleGeometry(0.0065, 0.07, 4, 8), skin, 0.085, 0.37, 0.01, { rz: -0.15 }));
  g.add(mesh(new THREE.CapsuleGeometry(0.0075, 0.06, 4, 8), skin, -0.05, 0.28, 0.005, { rz: 0.9 }));
  g.add(mesh(new THREE.CapsuleGeometry(0.0065, 0.05, 4, 8), skin, -0.052, 0.235, 0.012, { rz: -0.8 }));
  // cuello y cabeza (pivote para girarla)
  g.add(mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.03, 10), skin, 0, 0.345, 0));
  const head = new THREE.Group();
  head.position.set(0, 0.365, 0);
  head.userData.dynamic = true;
  const face = new THREE.Mesh(new THREE.SphereGeometry(0.032, 32, 24), R.mats.dollFace);
  face.position.y = 0.028;
  face.castShadow = true;
  head.add(face);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.0345, 24, 16), R.simple.hair);
  hair.position.set(0, 0.034, -0.008);
  hair.castShadow = true;
  head.add(hair);
  const bun = new THREE.Mesh(new THREE.SphereGeometry(0.019, 16, 12), R.simple.hair);
  bun.position.set(0, 0.05, -0.038);
  head.add(bun);
  const flowerMat = R.mats.flower;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), flowerMat);
    f.position.set(0.026 + Math.cos(a) * 0.008, 0.058 + Math.sin(a) * 0.008, -0.012);
    head.add(f);
  }
  g.add(head);
  mergeByMaterial(head);
  mergeByMaterial(g);
  return { group: g, head };
}

// ---------------------------------------------------------------------------
// Papeles: calendario (con la esquina abarquillada) y recordatorio
// ---------------------------------------------------------------------------
export function calendar(R) {
  const geo = new THREE.PlaneGeometry(0.3, 0.48, 1, 10);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), x = p.getX(i);
    const t = Math.max(0, (-y - 0.1) / 0.14);
    p.setZ(i, t * t * 0.035 + (x > 0 ? t * 0.012 : 0));
  }
  geo.computeVertexNormals();
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, R.mats.calendar);
  m.position.z = 0.002;
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  g.add(mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.02, 6), R.simple.iron, 0, 0.225, 0.01, { rx: Math.PI / 2 }));
  return g;
}

export function memorialCard(R) {
  const front = new THREE.PlaneGeometry(0.09, 0.135), back = new THREE.PlaneGeometry(0.09, 0.135);
  back.rotateY(Math.PI); // dorso en blanco: un rincón vacío de la misma textura
  const uv = back.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.008 + uv.getX(i) * 0.004, 0.008 + uv.getY(i) * 0.004);
  const m = new THREE.Mesh(mergeGeometries([front, back]), R.mats.card);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// Paño negro de luto cubriendo el espejo (cara +Z, centrado en el espejo)
export function mirrorCloth(R, { w = 0.62, h = 0.92 }) {
  const geo = new THREE.PlaneGeometry(w, h, 22, 30);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const t = (h / 2 - y) / h; // 0 arriba, 1 abajo
    const bulge = 0.025 * Math.cos((x / w) * Math.PI) * (1 - t * 0.3);
    const fold = (Math.sin(x * 34 + t * 2) * 0.6 + Math.sin(x * 71) * 0.25) * 0.011 * (0.25 + t);
    const gather = 1 - 0.18 * (1 - t) * (1 - t);
    p.setX(i, x * gather);
    p.setZ(i, 0.03 + bulge + fold);
    if (t > 0.92) p.setY(i, y - Math.sin(x * 9) * 0.02);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, R.mats.mourning);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------
// Pequeñas cosas del suelo
// ---------------------------------------------------------------------------
export function zincTub(R) {
  return mesh(lathe([[0, 0], [0.22, 0], [0.24, 0.01], [0.3, 0.2], [0.31, 0.215], [0.305, 0.22], [0.29, 0.205], [0.23, 0.02], [0, 0.02]], 32), R.simple.zinc, 0, 0, 0);
}

export function chamberPot(R) {
  const g = new THREE.Group();
  g.add(mesh(lathe([[0, 0], [0.075, 0], [0.09, 0.03], [0.1, 0.1], [0.115, 0.12], [0.11, 0.125], [0.09, 0.11], [0.08, 0.03], [0.0, 0.012]], 28), R.simple.enamelWhite, 0, 0, 0));
  g.add(mesh(new THREE.TorusGeometry(0.113, 0.004, 6, 28), R.simple.enamelBlue, 0, 0.122, 0, { rx: Math.PI / 2 }));
  g.add(mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 14, Math.PI * 1.3), R.simple.enamelWhite, 0.11, 0.075, 0, { rz: -Math.PI * 0.65 }));
  return g;
}

export function slippers(R) {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const sl = new THREE.Group();
    sl.position.set(s * 0.065, 0, 0);
    sl.rotation.y = s * 0.06;
    sl.add(mesh(new RoundedBoxGeometry(0.095, 0.022, 0.26, 2, 0.01), R.simple.wick, 0, 0.011, 0));
    sl.add(mesh(new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), R.mats.plaid, 0, 0.02, 0.04, { sv: [0.048, 0.05, 0.095] }));
    g.add(sl);
  }
  return g;
}

// Jarapa en el suelo (largo en x, ancho en z): una lámina de 6,5 mm con los cantos redondeados hasta
// la tarima, ondas flojas, un pliegue y una esquina algo levantada; en las cabeceras, borlas de
// flecos tendidas en el suelo. Cuerpo y flecos van en una sola malla (mismo material, con recorte
// alfa: una llamada) y debajo, su sombra de contacto (otra). La textura: textures/fabric.js (RUG).
export const RUG_SIZE = { l: 1.2, w: 0.66, top: 0.0065 };
export function ragRug(R, { w = RUG_SIZE.w, l = RUG_SIZE.l, seed = 7 } = {}) {
  const g = new THREE.Group();
  const lay = R.tex.rug?.layout || { size: 1024, body: 600, fringe: 400, variants: 8 };
  const vBody = lay.body / lay.size, vRoot = 1 - lay.fringe / lay.size;
  const rnd = mulberry32(seed);
  const T = RUG_SIZE.top, RR = 0.006; // grueso y radio del canto
  // muestras más juntas en los bordes (el canto redondeado)
  const edge = [0, 0.0008, 0.002, 0.0037, 0.006, 0.0095];
  const axis = (len, step) => {
    const a = edge.map((e) => -len / 2 + e);
    const n = Math.ceil((len - 0.03) / step);
    for (let i = 1; i < n; i++) a.push(-len / 2 + 0.015 + (i / n) * (len - 0.03));
    for (let i = edge.length - 1; i >= 0; i--) a.push(len / 2 - edge[i]);
    return a;
  };
  const xs = axis(l, 0.04), zs = axis(w, 0.034); // (las ondas son anchas: basta una malla floja por dentro)
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  const height = (x, z) => {
    const e = Math.min(l / 2 - Math.abs(x), w / 2 - Math.abs(z));
    const t = Math.min(1, Math.max(0, e) / RR);
    const roll = Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
    let y = 0.0005 + (T - 0.0005) * roll;
    // la tela nunca queda plana del todo, y un pliegue flojo de tanto pisarla cerca de una cabecera
    y += roll * (0.0009 * Math.sin(x * 7.1 + ph[0]) * Math.sin(z * 9.3 + ph[1]) + 0.0005 * Math.sin(x * 17 + z * 5 + ph[2]));
    y += 0.003 * Math.exp(-(((x + l * 0.3 + z * 0.25) / 0.05) ** 2)) * Math.max(0, 1 - ((z + 0.06) / (w * 0.45)) ** 2);
    // una esquina levantada (hasta 1,3 cm), curvada
    const c = Math.max(0, 1 - Math.hypot(x - l / 2, z - w / 2) / 0.15);
    return y + 0.013 * Math.pow(c, 2.4);
  };
  // tejida a mano: los orillos ondulan un poco y las cabeceras se comban
  const wav = (x, s) => 0.0028 * Math.sin(x * 8.3 + ph[0] + s) + 0.0016 * Math.sin(x * 21 + ph[2] - s);
  const bow = (z, s) => 0.003 * Math.sin(z * 6 + ph[1] + s) - 0.0035 * (1 - (2 * z / w) ** 2);
  const nx = xs.length, nz = zs.length;
  const pos = [], uv = [], idx = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const X = xs[i], Z = zs[j];
      const px = X + Math.sign(X) * bow(Z, X > 0 ? 0 : 2) * (2 * Math.abs(X) / l) ** 6;
      const pz = Z + wav(X, Z > 0 ? 0 : 3) * (2 * Math.abs(Z) / w) ** 4;
      pos.push(px, height(X, Z), pz);
      uv.push(X / l + 0.5, (Z / w + 0.5) * vBody);
    }
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  body.setIndex(idx);
  body.computeVertexNormals();
  // borlas: tarjetas planas sobre el suelo, cada una un poco torcida y doblada
  const fp = [], fn = [], fu = [], fi = [];
  const nT = Math.round(w / 0.0275), seg = 4, cw = (w / nT) * 1.02;
  for (const s of [-1, 1]) {
    for (let i = 0; i < nT; i++) {
      const zc = -w / 2 + (i + 0.5) * (w / nT) + (rnd() - 0.5) * 0.004;
      const a = (rnd() - 0.5) * 0.45, L = 0.058 + rnd() * 0.026, bend = (rnd() - 0.5) * 0.016;
      const dx = s * Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx; // a lo largo / de lado
      const var0 = Math.floor(rnd() * lay.variants), u0 = var0 / lay.variants + 0.002, u1 = (var0 + 1) / lay.variants - 0.002;
      const base = fp.length / 3, x0 = s * (l / 2 - 0.004 + bow(zc, s > 0 ? 0 : 2));
      for (let k = 0; k <= seg; k++) {
        const t = k / seg, cx = x0 + dx * L * t + px * bend * t * t, cz = zc + dz * L * t + pz * bend * t * t;
        const y = 0.0012 + 0.0024 * Math.max(0, 1 - t / 0.3) ** 2; // sale del canto y cae a la tarima
        const hw = cw / 2 * (1 + 0.1 * t);
        fp.push(cx - px * hw, y, cz - pz * hw, cx + px * hw, y, cz + pz * hw);
        fn.push(0, 1, 0, 0, 1, 0);
        const v = vRoot + (1 - vRoot) * t;
        fu.push(u0, v, u1, v);
      }
      for (let k = 0; k < seg; k++) { const q = base + k * 2; fi.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); } // (cara hacia arriba en las dos cabeceras)
    }
  }
  const fr = new THREE.BufferGeometry();
  fr.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fr.setAttribute('normal', new THREE.Float32BufferAttribute(fn, 3));
  fr.setAttribute('uv', new THREE.Float32BufferAttribute(fu, 2));
  fr.setIndex(fi);
  const rug = new THREE.Mesh(mergeGeometries([body, fr], false), R.mats.rug);
  rug.castShadow = false;
  rug.receiveShadow = true;
  g.add(rug);
  if (R.mats.rugShadow) {
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(l + 0.16, w + 0.08), R.mats.rugShadow);
    sh.rotation.x = -Math.PI / 2;
    sh.position.y = 0.0006;
    sh.renderOrder = 1;
    sh.castShadow = sh.receiveShadow = false;
    g.add(sh);
  }
  return g;
}

// Tapete de ganchillo: un disco algo ondulado (nunca queda plano del todo) y, debajo,
// su sombra suave sobre la madera
export function doily(R, r = 0.12) {
  const g = new THREE.Group();
  const geo = new THREE.RingGeometry(0.0005, r, 72, 10);
  const pos = geo.attributes.position, rnd = mulberry32(Math.round(r * 1000));
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), rr = Math.hypot(x, y) / r, a = Math.atan2(y, x);
    // ondas suaves que crecen hacia el borde (±1 mm) y el centro un pelín abombado
    const z = (Math.sin(a * 3 + ph[0]) * 0.0006 + Math.sin(a * 5 + ph[1]) * 0.0004) * rr * rr + (1 - rr) * 0.0004;
    pos.setZ(i, z);
  }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, R.mats.doily);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.0012;
  m.receiveShadow = true;
  m.castShadow = false;
  g.add(m);
  if (R.mats.doilyShadow) {
    const s = new THREE.Mesh(new THREE.CircleGeometry(r * 1.01, 48), R.mats.doilyShadow);
    s.rotation.x = -Math.PI / 2;
    s.position.y = 0.0003;
    s.renderOrder = 1;
    g.add(s);
  }
  return g;
}

export function driedBranches(R) {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const h = 0.55 + (i % 3) * 0.12;
    g.add(mesh(tube([[0, 0.3, 0], [Math.cos(a) * 0.05, 0.3 + h * 0.5, Math.sin(a) * 0.05], [Math.cos(a) * 0.14, 0.3 + h, Math.sin(a) * 0.14]], 0.004, 10, 4), R.mats.branch, 0, 0, 0));
  }
  return g;
}

// La presencia de la cocina (evento): silueta negra quieta
export function figure() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x050404, roughness: 0.95 });
  const body = lathe([[0, 0], [0.24, 0], [0.22, 0.6], [0.2, 1.1], [0.21, 1.35], [0.17, 1.45], [0.06, 1.5], [0, 1.5]], 20);
  g.add(new THREE.Mesh(body, mat));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), mat);
  head.position.y = 1.6;
  head.scale.set(0.9, 1.1, 0.95);
  g.add(head);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; } });
  g.userData.dynamic = true;
  g.visible = false;
  return g;
}

// Caja de cerillas (en el cajón de la mesilla). Raspador en los laterales.
export function matchbox(R) {
  const g = new THREE.Group();
  const label = R.mats.matchLabel;
  const side = R.mats.matchSide;
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.016, 0.037), [side, side, label, side, side, side]);
  box.position.y = 0.008;
  box.castShadow = box.receiveShadow = true;
  g.add(box);
  return g;
}

// Foto suelta: la cara a la izquierda de la textura, el dorso a la derecha
export function loosePhoto(mat) {
  const geo = new THREE.BoxGeometry(0.09, 0.0015, 0.12), uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    const f = Math.floor(i / 4); // caras: +x, −x, +y (foto), −y (dorso), +z, −z
    if (f === 2) uv.setX(i, uv.getX(i) * 0.5);
    else if (f === 3) uv.setX(i, 0.5 + uv.getX(i) * 0.5);
    else uv.setXY(i, 0.01, 0.5); // cantos: el borde de la cartulina
  }
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.00075;
  m.castShadow = m.receiveShadow = true;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// Telarañas en esquinas de techo: corner = [x, z], dir = [sx, sz] hacia dentro del cuarto
export function cobwebs(R, list) {
  const g = new THREE.Group();
  for (const w of list) {
    const d = new THREE.Vector2(w.dir[0], w.dir[1]).normalize();
    const a = w.inset ?? 0.16;
    const wd = 2 * a, h = w.h ?? 0.3;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wd, h), R.mats.cobweb);
    m.position.set(w.corner[0] + d.x * a, w.y - h / 2 + 0.005, w.corner[1] + d.y * a);
    m.rotation.y = Math.atan2(d.x, d.y);
    m.receiveShadow = false;
    m.castShadow = false;
    g.add(m);
  }
  mergeByMaterial(g);
  g.children.forEach((c) => { c.castShadow = false; c.renderOrder = 3; });
  g.userData.dynamic = true; // transparente: fuera del lote estático
  return g;
}
