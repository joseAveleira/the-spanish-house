// Atrezo del baño (todo procedural: piezas torneadas y texturas pintadas en canvas):
//   - espejo de marco de madera colgado de un clavo con un cordón, roto: grietas en
//     estrella desde un golpe, dos trozos caídos (se ve el cartón de detrás), el azogue
//     picado por los bordes. Cada trozo refleja un poco distinto (mapa de normales), así
//     que no hace falta un reflejo de verdad.
//   - repisa de loza de los 60-70 (canto redondo con reborde, vidriado cuarteado,
//     desportillada, con los cercos de lo que hay encima) sobre escuadras cromadas
//   - vaso de los dientes desportillado, con cal y poso, y un cepillo viejo
//   - pastilla de jabón gastada, agrietada y con pelos, en su jabonera
//   - trozos de espejo caídos
//   - útiles de afeitar de los 60, cubo de zinc galvanizado y la ratonera
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from './textures.js';
import { mulberry32, valueNoise2D, fbm } from '../lib/noise.js';
import { mesh } from './geometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ utilidades de pintura
function blob(g, x, y, r, rgba0, rgba1 = null) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, rgba0);
  gr.addColorStop(1, rgba1 || rgba0.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = gr;
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  g.fill();
}
function speckle(g, rnd, w, h, n, rgba, r0, r1) {
  g.fillStyle = rgba;
  for (let i = 0; i < n; i++) { g.beginPath(); g.arc(rnd() * w, rnd() * h, r0 + rnd() * (r1 - r0), 0, TAU); g.fill(); }
}
function poly(g, pts) {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

// madera barnizada oscura, gastada (para el marco)
function woodTexture(seed = 3) {
  const S = 256, c = makeCanvas(S, S), g = c.getContext('2d'), rnd = mulberry32(seed);
  g.fillStyle = '#3a2516';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) {
    const y = rnd() * S, a = 0.05 + rnd() * 0.12;
    g.strokeStyle = rnd() < 0.5 ? `rgba(20,11,6,${a})` : `rgba(96,62,36,${a})`;
    g.lineWidth = 0.6 + rnd() * 2.2;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= S; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 2.5 + (rnd() - 0.5) * 1.2);
    g.stroke();
  }
  speckle(g, rnd, S, S, 160, 'rgba(15,8,4,0.25)', 0.4, 1.4);
  return canvasTexture(c, { repeat: [6, 6], aniso: 4 });
}

// ------------------------------------------------------------------ espejo roto
// Patrón de grietas de un golpe: radios quebrados desde el punto de impacto (los que
// mandan), un anillo pequeño alrededor del golpe, trozos sueltos de otros anillos más
// fuera y ramitas que salen de los radios. Devuelve las líneas a pintar y los trozos
// (cuadriláteros entre dos radios y dos anillos) para inclinar cada uno distinto.
function crackPattern(rnd, W, H, P) {
  const nR = 9 + Math.floor(rnd() * 4), M = Math.max(W, H);
  const rings = [0.03, 0.075, 0.14, 0.24, 0.38, 0.6, 1.5].map((r) => r * M * (0.85 + 0.3 * rnd()));
  const clip = (a, b) => { // recorta b contra el borde, desde a (dentro)
    let t = 1;
    if (b[0] < 0) t = Math.min(t, (0 - a[0]) / (b[0] - a[0]));
    if (b[0] > W) t = Math.min(t, (W - a[0]) / (b[0] - a[0]));
    if (b[1] < 0) t = Math.min(t, (0 - a[1]) / (b[1] - a[1]));
    if (b[1] > H) t = Math.min(t, (H - a[1]) / (b[1] - a[1]));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const rad = [];
  for (let i = 0; i < nR; i++) {
    let a = ((i + 0.6 * (rnd() - 0.5)) / nR) * TAU;
    const pts = [P];
    for (let k = 0; k < rings.length; k++) {
      a += (rnd() - 0.5) * 0.22;
      const prev = pts[pts.length - 1];
      pts.push(clip(prev, [P[0] + Math.cos(a) * rings[k], P[1] + Math.sin(a) * rings[k]]));
    }
    rad.push(pts.slice(1));
  }
  const cells = [];
  for (let i = 0; i < nR; i++) {
    const A = rad[i], B = rad[(i + 1) % nR];
    for (let k = 0; k < rings.length - 1; k++) cells.push({ i, k, pts: [A[k], A[k + 1], B[k + 1], B[k]] });
  }
  const lines = []; // [polilínea, grosor]
  for (const r of rad) {
    // cada tramo del radio, quebrado en dos con un pequeño desvío
    for (let k = 0; k < r.length - 1; k++) {
      const a = r[k], b = r[k + 1], m = [(a[0] + b[0]) / 2 + (rnd() - 0.5) * 6, (a[1] + b[1]) / 2 + (rnd() - 0.5) * 6];
      lines.push([[a, m, b], k < 2 ? 1.7 : k < 4 ? 1.25 : 0.9]);
    }
  }
  // anillos: el primero casi entero; luego trozos sueltos, curvados hacia fuera
  for (let k = 0; k < rings.length - 2; k++) {
    const pOn = k === 0 ? 0.9 : k === 1 ? 0.45 : k === 2 ? 0.25 : 0.1;
    for (let i = 0; i < nR; i++) {
      if (rnd() > pOn) continue;
      const a = rad[i][k], b = rad[(i + 1) % nR][k];
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = mx - P[0], dy = my - P[1], l = Math.hypot(dx, dy) || 1;
      const bow = (0.06 + rnd() * 0.08) * Math.hypot(b[0] - a[0], b[1] - a[1]);
      lines.push([[a, [mx + (dx / l) * bow + (rnd() - 0.5) * 3, my + (dy / l) * bow + (rnd() - 0.5) * 3], b], 1]);
    }
  }
  // ramitas
  for (let n = 0; n < nR * 2; n++) {
    const r = rad[Math.floor(rnd() * nR)], k = 1 + Math.floor(rnd() * (r.length - 2)), a = r[k];
    const ang = rnd() * TAU, len = (0.03 + rnd() * 0.07) * M;
    lines.push([[a, clip(a, [a[0] + Math.cos(ang) * len, a[1] + Math.sin(ang) * len])], 0.7]);
  }
  return { cells, lines, center: P };
}

function brokenMirrorTextures(seed, W, H, px) {
  const cw = Math.round(W * px), ch = Math.round(H * px);
  const rnd = mulberry32(seed);
  const col = makeCanvas(cw, ch), orm = makeCanvas(cw, ch), nor = makeCanvas(cw, ch);
  const gc = col.getContext('2d'), go = orm.getContext('2d'), gn = nor.getContext('2d');
  // canvas: y hacia abajo; el golpe, arriba a la derecha (un puñetazo a la altura de la cara)
  const P = [cw * 0.63, ch * 0.33];
  const C = crackPattern(rnd, cw, ch, P);
  // base: plata vieja (en metal, el color es el del reflejo), algo verdosa y apagada
  gc.fillStyle = '#9e9d94';
  gc.fillRect(0, 0, cw, ch);
  go.fillStyle = 'rgb(255,34,255)'; // G = rugosidad, B = metal (algo empañado, sin llegar a borrar el reflejo)
  go.fillRect(0, 0, cw, ch);
  gn.fillStyle = 'rgb(128,128,255)';
  gn.fillRect(0, 0, cw, ch);
  // nubes de vaho seco y cal
  for (let i = 0; i < 18; i++) {
    const x = rnd() * cw, y = ch * (0.45 + rnd() * 0.55), r = 20 + rnd() * 60;
    blob(gc, x, y, r, `rgba(150,148,136,${0.06 + rnd() * 0.08})`);
    blob(go, x, y, r, `rgba(255,${50 + rnd() * 30},255,0.4)`);
  }
  // trozos: cada uno inclinado un pelín distinto (el mismo reflejo, algo corrido de un trozo a otro)
  for (const cell of C.cells) {
    const k = cell.k, amp = k < 2 ? 0.045 : k < 4 ? 0.028 : 0.016;
    const nx = (rnd() - 0.5) * 2 * amp, ny = (rnd() - 0.5) * 2 * amp;
    gn.fillStyle = `rgb(${Math.round(128 + nx * 127)},${Math.round(128 + ny * 127)},250)`;
    poly(gn, cell.pts);
    gn.fill();
  }
  // azogue picado: los bordes se ennegrecen (deja de ser espejo) y manchas sueltas
  const edge = (x, y, r, a) => {
    blob(gc, x, y, r, `rgba(28,22,16,${a})`);
    blob(go, x, y, r, `rgba(255,235,${Math.round(255 * (1 - a))},${a})`);
  };
  for (let i = 0; i < 70; i++) {
    const side = Math.floor(rnd() * 4), t = rnd();
    const x = side === 0 ? t * cw : side === 1 ? t * cw : side === 2 ? 0 : cw;
    const y = side === 0 ? 0 : side === 1 ? ch : side === 2 ? t * ch : t * ch;
    edge(x, y, 6 + rnd() * (side === 1 ? 34 : 22), 0.5 + rnd() * 0.45);
  }
  for (let i = 0; i < 45; i++) edge(rnd() * cw, rnd() * ch, 1 + rnd() * 3.5, 0.6 + rnd() * 0.4);
  // dos trozos caídos junto al golpe: se ve el cartón de detrás
  const missing = C.cells.filter((c) => c.k >= 1 && c.k <= 2).sort(() => rnd() - 0.5).slice(0, 2);
  for (const cell of missing) {
    gc.fillStyle = '#4a3523';
    poly(gc, cell.pts); gc.fill();
    go.fillStyle = 'rgb(255,250,0)';
    poly(go, cell.pts); go.fill();
    gn.fillStyle = 'rgb(128,128,255)';
    poly(gn, cell.pts); gn.fill();
    // fibras y manchas del cartón
    gc.save(); poly(gc, cell.pts); gc.clip();
    speckle(gc, rnd, cw, ch, 300, 'rgba(25,16,9,0.35)', 0.4, 1.6);
    gc.restore();
  }
  // grietas: oscuras (rugosas, sin metal) con un filo claro al lado (el canto del cristal)
  const path = (g, pts, dx = 0, dy = 0) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy))); };
  gc.lineJoin = go.lineJoin = 'round';
  for (const [pts, wd] of C.lines) {
    gc.strokeStyle = 'rgba(18,16,13,0.85)'; gc.lineWidth = wd; path(gc, pts); gc.stroke();
    go.strokeStyle = 'rgba(255,235,40,1)'; go.lineWidth = wd + 0.8; path(go, pts); go.stroke();
    gc.strokeStyle = 'rgba(230,226,212,0.22)'; gc.lineWidth = 0.6; path(gc, pts, 1, 0.7); gc.stroke(); // el canto
  }
  // el golpe: polvo de cristal blanquecino en el centro
  blob(gc, P[0], P[1], 9, 'rgba(225,222,210,0.85)');
  blob(go, P[0], P[1], 10, 'rgba(255,255,60,0.9)');
  // salpicaduras de jabón y pasta de dientes abajo, y dedos
  for (let i = 0; i < 25; i++) { // cada gota, dos o tres manchitas montadas (irregular, no un disco)
    const x = cw * (0.15 + rnd() * 0.7), y = ch * (0.7 + rnd() * 0.3), r = 0.4 + rnd() * 0.9;
    for (let k = 0, m = 2 + Math.floor(rnd() * 2); k < m; k++) {
      const ox = (rnd() - 0.5) * r * 1.6, oy = (rnd() - 0.5) * r * 1.6;
      blob(gc, x + ox, y + oy, r, 'rgba(198,192,178,0.55)');
      blob(go, x + ox, y + oy, r + 0.6, 'rgba(255,200,0,0.8)');
    }
  }
  for (let i = 0; i < 5; i++) blob(go, cw * (0.2 + rnd() * 0.6), ch * (0.4 + rnd() * 0.5), 8 + rnd() * 6, 'rgba(255,120,255,0.6)');
  const tex = (c, srgb) => canvasTexture(c, { srgb, aniso: 4 });
  return { map: tex(col, true), orm: tex(orm, false), normal: tex(nor, false), missing, cw, ch };
}

// Espejo colgado de un clavo por un cordón, inclinado hacia delante. Origen: en la pared
// (z = 0, +Z hacia la habitación), a la altura del borde de abajo del marco.
export function brokenMirror({ w = 0.4, h = 0.52, frameW = 0.04, tilt = 0.1, seed = 17 } = {}) {
  const group = new THREE.Group();
  group.name = 'broken-mirror';
  const W = w + 2 * frameW, Hh = h + 2 * frameW;
  const pivot = new THREE.Group(); // gira en el borde de abajo, pegado a la pared
  pivot.rotation.x = tilt; // la parte de arriba se separa de la pared
  group.add(pivot);
  const body = new THREE.Group();
  body.position.set(0, Hh / 2, 0.016); // el canto de abajo toca la pared
  pivot.add(body);
  // marco con moldura (extrusión con bisel)
  const sh = new THREE.Shape();
  sh.moveTo(-W / 2, -Hh / 2); sh.lineTo(W / 2, -Hh / 2); sh.lineTo(W / 2, Hh / 2); sh.lineTo(-W / 2, Hh / 2); sh.lineTo(-W / 2, -Hh / 2);
  const hole = new THREE.Path();
  const iw = w / 2 - 0.004, ih = h / 2 - 0.004;
  hole.moveTo(-iw, -ih); hole.lineTo(-iw, ih); hole.lineTo(iw, ih); hole.lineTo(iw, -ih); hole.lineTo(-iw, -ih);
  sh.holes.push(hole);
  const frameGeo = new THREE.ExtrudeGeometry(sh, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.008, bevelSegments: 3, curveSegments: 1 });
  frameGeo.translate(0, 0, -0.008);
  const frameMat = new THREE.MeshStandardMaterial({ name: 'mirrorFrame', map: woodTexture(seed), roughness: 0.62, envMapIntensity: 0.2 });
  body.add(mesh(frameGeo, frameMat, 0, 0, 0, { cast: false }));
  // trasera de tablero (asoma por los trozos caídos y por los lados)
  body.add(mesh(new THREE.BoxGeometry(w + 0.01, h + 0.01, 0.006), new THREE.MeshStandardMaterial({ color: 0x2e2116, roughness: 1 }), 0, 0, -0.008, { cast: false }));
  // cristal
  const T = brokenMirrorTextures(seed, w, h, 1250);
  const glassMat = new THREE.MeshStandardMaterial({
    name: 'brokenMirror', map: T.map, roughnessMap: T.orm, metalnessMap: T.orm, normalMap: T.normal, normalScale: new THREE.Vector2(1, 1),
    roughness: 1, metalness: 1, envMapIntensity: 0.4,
  });
  const glass = mesh(new THREE.PlaneGeometry(w, h), glassMat, 0, 0, 0.0005, { cast: false });
  body.add(glass);
  // cordón: de dos hembrillas detrás del marco a un clavo en la pared
  pivot.updateMatrixWorld(true);
  body.updateMatrixWorld(true);
  const nail = V(0, Hh + 0.13, 0.004);
  const cordMat = new THREE.MeshStandardMaterial({ name: 'mirrorCord', color: 0x6b5a45, roughness: 1 });
  for (const s of [-1, 1]) {
    const eye = body.localToWorld(V(s * (W / 2 - 0.06), Hh / 2 - 0.03, -0.012));
    group.worldToLocal(eye);
    const d = nail.clone().sub(eye), len = d.length();
    const cord = mesh(new THREE.CylinderGeometry(0.0013, 0.0013, len, 5), cordMat, 0, 0, 0, { cast: false });
    cord.position.copy(eye).addScaledVector(d, 0.5);
    cord.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    group.add(cord);
  }
  const iron = new THREE.MeshStandardMaterial({ name: 'nail', color: 0x2a2420, metalness: 0.6, roughness: 0.7 });
  group.add(mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.002, 10), iron, nail.x, nail.y, 0.012, { rx: Math.PI / 2, cast: false }));
  group.add(mesh(new THREE.CylinderGeometry(0.0012, 0.0012, 0.012, 6), iron, nail.x, nail.y, 0.006, { rx: Math.PI / 2, cast: false }));
  // dónde estaban los trozos que faltan (para dejarlos caídos debajo)
  const holesLocal = T.missing.map((cell) => {
    const cx = cell.pts.reduce((s, p) => s + p[0], 0) / 4, cy = cell.pts.reduce((s, p) => s + p[1], 0) / 4;
    return body.localToWorld(V((cx / T.cw - 0.5) * w, (0.5 - cy / T.ch) * h, 0));
  });
  return { group, holesLocal, height: Hh, width: W };
}

// trozo de espejo suelto: plata por un lado y la pintura gris de detrás por el otro; el canto,
// verde oscuro como el del cristal de verdad (antes, blanco: parecía papel negro recortado).
// up: true = boca arriba (refleja), false = boca abajo, null = al azar
const SHARD_MATS = {};
export function mirrorShard(rnd, size = 0.015, up = null) {
  const n = 3 + Math.floor(rnd() * 2), pts = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rnd() * 0.8; const r = size * (0.5 + rnd() * 0.6); pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r)); }
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.0035, bevelEnabled: false }); // cristal de espejo de 3-4 mm
  geo.rotateX(-Math.PI / 2);
  if (up === null) up = rnd() < 0.45;
  const face = up
    ? (SHARD_MATS.silver ||= new THREE.MeshStandardMaterial({ name: 'shardSilver', color: 0xd6d1c4, metalness: 0.85, roughness: 0.2, userData: { noShadow: true } }))
    : (SHARD_MATS.back ||= new THREE.MeshStandardMaterial({ name: 'shardBack', color: 0x7a776f, metalness: 0, roughness: 0.9, userData: { noShadow: true } }));
  // el canto: verde claro de cristal, que con la vela se ve como una línea fina
  const edge = SHARD_MATS.edge ||= new THREE.MeshStandardMaterial({ name: 'shardEdge', color: 0x7fa792, roughness: 0.3, metalness: 0, userData: { noShadow: true } });
  // caras y canto en dos mallas de un material cada una: el StaticBatcher junta todos los
  // trozos en 3 llamadas de dibujo (con material múltiple no los fusiona: 2 llamadas por trozo)
  const g = new THREE.Group();
  for (const { start, count, materialIndex } of geo.groups) {
    const part = new THREE.BufferGeometry();
    for (const k of ['position', 'normal', 'uv']) {
      const a = geo.attributes[k];
      part.setAttribute(k, new THREE.BufferAttribute(a.array.slice(start * a.itemSize, (start + count) * a.itemSize), a.itemSize));
    }
    g.add(mesh(part, materialIndex === 0 ? face : edge, 0, 0, 0, { cast: false }));
  }
  return g;
}

// ------------------------------------------------------------------ repisa de loza
// Repisa de loza de los 60-70, blanco hueso: canto redondo con reborde levantado en los tres
// lados libres, esquinas de delante redondeadas, vidriado cuarteado, una esquina desportillada
// (asoma el barro), cercos de cal y de óxido, babas de jabón, junta sucia contra el azulejo y
// escuadras cromadas. Origen en la pared (+X hacia el cuarto), centrada en Z; la cara de
// arriba sigue en y = t/2. marks: huellas de lo que hay encima [{ x, z, r | rx+rz, rot, kind }]
// (kind: 'lime' cal, 'rust' óxido, 'soap' jabón, 'amber' colonia); dejan además su "sombra".
// Perfil del canto: [h hacia dentro desde el borde, y respecto a la cara de arriba (por
// debajo de 0 se escala con t), peso del desconchón]
const SHELF_LIP = [
  [0.012, 0, 0], [0.0098, 0.0006, 0.3], [0.0082, 0.0022, 1], [0.0068, 0.0034, 1], [0.0052, 0.004, 1],
  [0.0034, 0.0037, 1], [0.0018, 0.0026, 1], [0.0007, 0.0005, 0.8], [0.0001, -0.0025, 0.5], [0, -0.005, 0.2],
  [0.0004, -0.008, 0], [0.0014, -0.0115, 0], [0.003, -0.0142, 0], [0.005, -0.0156, 0], [0.0072, -0.016, 0],
];
const SH_W = 1024, SH_H = 512; // atlas: arriba 0-255 · canto 256-383 · debajo 384-511 (filas)

export function shelf({ w = 0.5, d = 0.14, t = 0.016, seed = 5, marks = [], rc = 0.03 } = {}) {
  const g = new THREE.Group();
  g.name = 'bath-shelf';
  const top = t / 2, rnd = mulberry32(seed);
  const prof = SHELF_LIP.map(([h, y, c]) => [h, top + (y < 0 ? y * (t / 0.016) : y), c]);
  const hIn = prof[0][0], J = prof.length;
  // recorrido del borde en planta (de la pared, por la izquierda, el frente y la derecha, a la pared)
  const path = [{ x: 0, z: -w / 2, nx: 0, nz: -1, a: null }];
  const N = 12;
  for (const [cz, a0] of [[-w / 2 + rc, -Math.PI / 2], [w / 2 - rc, 0]]) {
    for (let i = 0; i <= N; i++) {
      const a = a0 + (i / N) * (Math.PI / 2), nx = Math.cos(a), nz = Math.sin(a);
      path.push({ x: d - rc + nx * rc, z: cz + nz * rc, nx, nz, a });
    }
  }
  path.push({ x: 0, z: w / 2, nx: 0, nz: 1, a: null });
  path[0].s = 0;
  for (let i = 1; i < path.length; i++) path[i].s = path[i - 1].s + Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  const LP = path[path.length - 1].s;
  const sp = [0];
  for (let j = 1; j < J; j++) sp.push(sp[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  const LS = sp[J - 1];
  // desportillado en la esquina de delante de -Z (un mordisco en el reborde y el canto)
  const aChip = -Math.PI / 4, chipSpan = 0.42;
  const chipK = (p) => (p.a === null || p.a > 0 ? 0 : Math.pow(Math.max(0, 1 - Math.abs(p.a - aChip) / chipSpan), 1.4));
  const sChip = path.find((p) => p.a !== null && Math.abs(p.a - aChip) < 1e-6)?.s ?? (d - rc + rc * Math.PI / 4);

  // ---- canto barrido: reborde, media caña y arranque de la cara de abajo
  const P = path.length, pos = [], uv = [], idx = [];
  for (let i = 0; i < P; i++) {
    const p = path[i], k = chipK(p);
    for (let j = 0; j < J; j++) {
      const [h0, y0, c] = prof[j];
      const h = h0 + 0.003 * k * c, y = y0 - 0.0035 * k * c;
      pos.push(p.x - p.nx * h, y, p.z - p.nz * h);
      uv.push(p.s / LP, 0.5 - 0.25 * (sp[j] / LS));
    }
  }
  for (let i = 0; i < P - 1; i++) for (let j = 0; j < J - 1; j++) {
    const a = i * J + j, b = a + J;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const rim = new THREE.BufferGeometry();
  rim.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  rim.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  rim.setIndex(idx);
  rim.computeVertexNormals();
  // ---- tapas de arriba y de abajo (contornos = primera y última fila del canto)
  const cap = (j, up) => {
    const ring = path.map((p) => [p.x - p.nx * prof[j][0], p.z - p.nz * prof[j][0]]);
    const tris = THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), []);
    const y = prof[j][1], cp = [], cu = [];
    for (const tri of tris) {
      const [A, B, C] = tri.map((q) => ring[q]);
      const ny = (B[1] - A[1]) * (C[0] - A[0]) - (B[0] - A[0]) * (C[1] - A[1]); // componente Y de (B-A)×(C-A)
      const order = (ny > 0) === up ? [A, B, C] : [A, C, B];
      for (const [x, z] of order) {
        cp.push(x, y, z);
        cu.push((z + w / 2) / w, up ? 1 - x / (2 * d) : 0.25 - 0.25 * (x / d));
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(cu, 2));
    geo.computeVertexNormals();
    return geo;
  };
  // ---- junta de lechada contra el azulejo (un chaflán de 3 mm a lo largo de la pared)
  const jz = w / 2 - hIn, jv = 1 - 3 / SH_H;
  const joint = new THREE.BufferGeometry();
  joint.setAttribute('position', new THREE.Float32BufferAttribute([0.0035, top, -jz, 0, top + 0.003, jz, 0.0035, top, jz, 0.0035, top, -jz, 0, top + 0.003, -jz, 0, top + 0.003, jz], 3));
  joint.setAttribute('uv', new THREE.Float32BufferAttribute([0.02, jv, 0.98, jv, 0.98, jv, 0.02, jv, 0.02, jv, 0.98, jv], 2));
  joint.computeVertexNormals();
  const body = mergeGeometries([ni(rim), cap(0, true), cap(J - 1, false), joint]);

  // ---- texturas: color (1024×512) y rugosidad (512×256, canal G)
  const col = makeCanvas(SH_W, SH_H), rgh = makeCanvas(SH_W / 2, SH_H / 2);
  const gc = col.getContext('2d'), gr = rgh.getContext('2d');
  gr.setTransform(0.5, 0, 0, 0.5, 0, 0); // mismas coordenadas que el de color
  const R = (v) => { const n = Math.round(v * 255); return `rgb(${n},${n},${n})`; };
  const RA = (v, a) => { const n = Math.round(v * 255); return `rgba(${n},${n},${n},${a})`; };
  const both = (f) => { f(gc, false); f(gr, true); };
  // de metros a píxeles en cada zona
  const TX = (z) => ((z + w / 2) / w) * SH_W, TY = (x) => (x / d) * 256; // arriba: y=0 en la pared
  const SY = (j) => 256 + (sp[j] / LS) * 128, SX = (s) => (s / LP) * SH_W; // canto
  // base: vidriado hueso; el canto, igual; debajo, bizcocho mate y polvoriento
  gc.fillStyle = '#eae0c8'; gc.fillRect(0, 0, SH_W, 384);
  gc.fillStyle = '#b9ae99'; gc.fillRect(0, 384, SH_W, 128);
  gr.fillStyle = R(0.2); gr.fillRect(0, 0, SH_W, 384);
  gr.fillStyle = R(0.8); gr.fillRect(0, 384, SH_W, 128);
  // espesor desigual del vidriado: nubes muy suaves
  for (let i = 0; i < 70; i++) {
    const x = rnd() * SH_W, y = rnd() * 384, r = 20 + rnd() * 70;
    blob(gc, x, y, r, rnd() < 0.5 ? `rgba(255,252,242,${0.05 + rnd() * 0.07})` : `rgba(170,152,118,${0.04 + rnd() * 0.06})`);
    blob(gr, x, y, r, RA(0.14 + rnd() * 0.18, 0.5));
  }
  // polvo y grasa hacia la pared y una franja sucia en la junta
  {
    const lg = gc.createLinearGradient(0, 0, 0, 46);
    lg.addColorStop(0, 'rgba(96,82,60,0.55)'); lg.addColorStop(0.15, 'rgba(110,95,70,0.28)'); lg.addColorStop(1, 'rgba(120,105,80,0)');
    gc.fillStyle = lg; gc.fillRect(0, 0, SH_W, 46);
    const lr = gr.createLinearGradient(0, 0, 0, 30);
    lr.addColorStop(0, RA(0.75, 1)); lr.addColorStop(1, RA(0.75, 0));
    gr.fillStyle = lr; gr.fillRect(0, 0, SH_W, 30);
    gc.fillStyle = 'rgb(92,80,62)'; gc.fillRect(0, 0, SH_W, 7); // la lechada de la junta
    for (let i = 0; i < 160; i++) blob(gc, rnd() * SH_W, 2 + rnd() * 9, 2 + rnd() * 7, `rgba(${rnd() < 0.5 ? '70,58,42' : '150,140,118'},${0.3 + rnd() * 0.4})`);
  }
  // babas de jabón y mugre al pie del reborde (frente y costados), por dentro
  const footY = TY(d - hIn), footL = TX(-w / 2 + hIn), footR = TX(w / 2 - hIn);
  const footPath = (g, off) => {
    const rr = ((rc - hIn) / d) * 256 + 2;
    g.beginPath();
    g.moveTo(footL + off, 0);
    g.lineTo(footL + off, footY - rr);
    g.quadraticCurveTo(footL + off, footY - off, footL + rr, footY - off);
    g.lineTo(footR - rr, footY - off);
    g.quadraticCurveTo(footR - off, footY - off, footR - off, footY - rr);
    g.lineTo(footR - off, 0);
  };
  both((g, r) => {
    g.save(); g.lineJoin = 'round';
    g.filter = 'blur(4px)'; footPath(g, 8); g.lineWidth = 16; g.strokeStyle = r ? RA(0.6, 0.8) : 'rgba(130,112,80,0.35)'; g.stroke();
    g.filter = 'blur(1.5px)'; footPath(g, 3); g.lineWidth = 5; g.strokeStyle = r ? RA(0.7, 0.9) : 'rgba(236,230,206,0.75)'; g.stroke();
    g.restore();
  });
  // huellas de lo que hay encima: sombra de contacto (también sirve de cerco de polvo) y cercos
  const ell = (g, m, s) => { g.beginPath(); g.ellipse(TX(m.z), TY(m.x), (m.rz ?? m.r) * s / w * SH_W, (m.rx ?? m.r) * s / d * 256, m.rot || 0, 0, TAU); };
  for (const m of marks) {
    const rpx = ((m.rz ?? m.r) / w) * SH_W, a = m.a ?? 1;
    const cg = gc.createRadialGradient(TX(m.z), TY(m.x), rpx * 0.85, TX(m.z), TY(m.x), rpx * 1.3);
    cg.addColorStop(0, `rgba(70,58,40,${0.2 * a})`); cg.addColorStop(1, 'rgba(70,58,40,0)');
    gc.save(); gc.translate(TX(m.z), TY(m.x)); gc.scale(1, ((m.rx ?? m.r) / d * 256) / rpx); gc.translate(-TX(m.z), -TY(m.x));
    gc.fillStyle = cg; gc.beginPath(); gc.arc(TX(m.z), TY(m.x), rpx * 1.3, 0, TAU); gc.fill(); gc.restore();
    const kind = m.kind;
    both((g, r) => {
      g.save();
      if (kind === 'lime') { // cal: aro blanquecino, algo rugoso, doble
        for (const [s, lw, al] of [[1.02, 3, 0.75], [0.93, 1.5, 0.35], [1.1, 1.2, 0.25]]) {
          ell(g, m, s); g.lineWidth = lw; g.strokeStyle = r ? RA(0.55, al) : `rgba(246,244,232,${al * a})`; g.stroke();
        }
        g.filter = 'blur(3px)'; ell(g, m, 0.9); g.fillStyle = r ? RA(0.35, 0.5) : `rgba(240,238,226,${0.22 * a})`; g.fill();
      } else if (kind === 'rust') { // óxido de la maquinilla mojada: aro naranja y una mancha corrida
        g.filter = 'blur(2px)'; ell(g, m, 0.95); g.fillStyle = r ? RA(0.6, 0.6) : `rgba(150,78,30,${0.28 * a})`; g.fill();
        g.filter = 'none'; ell(g, m, 1); g.lineWidth = 2.5; g.strokeStyle = r ? RA(0.75, 0.8) : `rgba(122,58,22,${0.7 * a})`; g.stroke();
        if (!r) for (let i = 0; i < 26; i++) blob(g, TX(m.z) + (rnd() - 0.5) * rpx * 2.4, TY(m.x) + (rnd() - 0.5) * rpx * 2.4, 0.8 + rnd() * 2.5, 'rgba(120,55,20,0.7)');
      } else if (kind === 'soap') { // jabón seco: una costra mate amarillenta
        g.filter = 'blur(2.5px)'; ell(g, m, 1.05); g.fillStyle = r ? RA(0.65, 0.9) : `rgba(232,222,190,${0.6 * a})`; g.fill();
        g.filter = 'blur(0.8px)'; ell(g, m, 1.08); g.lineWidth = 2; g.strokeStyle = r ? RA(0.7, 0.8) : `rgba(196,180,140,${0.5 * a})`; g.stroke();
      } else if (kind === 'amber') { // colonia derramada: cerco pegajoso pardo con su goterón
        ell(g, m, 1.03); g.lineWidth = 3; g.strokeStyle = r ? RA(0.3, 0.6) : `rgba(150,98,40,${0.45 * a})`; g.stroke();
        g.filter = 'blur(4px)'; g.beginPath(); g.ellipse(TX(m.z) + rpx * 0.9, TY(m.x) + rpx * 0.5, rpx * 0.6, rpx * 0.35, 0.4, 0, TAU);
        g.fillStyle = r ? RA(0.25, 0.7) : `rgba(160,110,50,${0.3 * a})`; g.fill();
      }
      g.restore();
    });
  }
  // cercos viejos de vasos y frascos que ya no están, gotas secas y salpicaduras de pasta
  for (let i = 0; i < 9; i++) {
    const x = TY(0.03 + rnd() * (d - 0.06)), z = TX(-w / 2 + 0.04 + rnd() * (w - 0.08)), r0 = 0.012 + rnd() * 0.02;
    const lime = rnd() < 0.6, a0 = rnd() * TAU, a1 = a0 + 3 + rnd() * 3, lw = 1.2 + rnd() * 1.5, al = rnd();
    // dos o tres pasadas algo corridas y de distinto grosor: un cerco seco, no un trazo de compás
    const passes = [0, 1, 2].map(() => [(rnd() - 0.5) * 1.8, (rnd() - 0.5) * 1.8, 0.93 + rnd() * 0.12, 0.45 + rnd() * 0.7]);
    both((g, r) => {
      for (const [ox, oy, sr, lk] of passes) {
        g.beginPath(); g.ellipse(z + ox, x + oy, (r0 / w) * SH_W * sr, (r0 / d) * 256 * sr, 0, a0, a1);
        g.lineWidth = lw * lk;
        g.strokeStyle = r ? RA(0.45, 0.4) : lime ? `rgba(244,240,226,${(0.25 + al * 0.3) * 0.6})` : `rgba(140,112,70,${(0.15 + al * 0.2) * 0.6})`;
        g.stroke();
      }
    });
  }
  for (let i = 0; i < 90; i++) { // gotas de agua con cal
    const x = rnd() * SH_W, y = 20 + rnd() * 230, r = 1.5 + rnd() * 4;
    gc.strokeStyle = `rgba(240,236,220,${0.25 + rnd() * 0.35})`; gc.lineWidth = 0.8;
    gc.beginPath(); gc.arc(x, y, r, 0, TAU); gc.stroke();
  }
  // pelillos de la barba y polvo (más cerca de la maquinilla y la brocha)
  const hot = marks.filter((m) => m.kind === 'rust' || m.kind === 'soap');
  for (let i = 0; i < 420; i++) {
    const m = hot.length && rnd() < 0.6 ? hot[Math.floor(rnd() * hot.length)] : null;
    const x = m ? TX(m.z) + (rnd() - 0.5) * 140 : rnd() * SH_W, y = m ? TY(m.x) + (rnd() - 0.5) * 90 : 10 + rnd() * 240;
    gc.fillStyle = rnd() < 0.7 ? `rgba(28,22,16,${0.5 + rnd() * 0.4})` : `rgba(120,110,95,${0.3 + rnd() * 0.3})`;
    gc.fillRect(x, y, 0.8 + rnd() * 1.1, 0.8 + rnd() * 0.6);
  }
  for (let i = 0; i < 7; i++) { // algún pelo rizado
    let x = rnd() * SH_W, y = 20 + rnd() * 220;
    gc.strokeStyle = 'rgba(22,16,12,0.85)'; gc.lineWidth = 0.7;
    gc.beginPath(); gc.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 7; y += (rnd() - 0.5) * 5; gc.lineTo(x, y); }
    gc.stroke();
  }
  // canto: dedos grises y chorretones de jabón que bajan por la media caña
  const noseY = SY(9), botY = SY(J - 1);
  for (let i = 0; i < 26; i++) {
    const x = rnd() * SH_W, y0 = SY(3) + rnd() * 10, len = 12 + rnd() * 50;
    const lg = gc.createLinearGradient(0, y0, 0, y0 + len);
    lg.addColorStop(0, 'rgba(236,230,206,0.6)'); lg.addColorStop(1, 'rgba(236,230,206,0)');
    gc.fillStyle = lg; gc.fillRect(x, y0, 2 + rnd() * 4, len);
  }
  for (let i = 0; i < 14; i++) blob(gc, rnd() * SH_W, noseY + (rnd() - 0.3) * 30, 8 + rnd() * 16, `rgba(120,108,88,${0.12 + rnd() * 0.12})`);
  { // la parte de abajo del canto, en sombra y con polvo
    const lg = gc.createLinearGradient(0, noseY, 0, botY);
    lg.addColorStop(0, 'rgba(120,105,80,0)'); lg.addColorStop(1, 'rgba(95,82,62,0.45)');
    gc.fillStyle = lg; gc.fillRect(0, noseY, SH_W, botY - noseY);
  }
  // por debajo: óxido donde apoyan las escuadras y telilla de polvo
  for (const z of [-w / 2 + 0.07, w / 2 - 0.07]) for (let i = 0; i < 6; i++) blob(gc, TX(z) + (rnd() - 0.5) * 24, 384 + rnd() * 128, 6 + rnd() * 14, `rgba(130,70,30,${0.25 + rnd() * 0.3})`);
  for (let i = 0; i < 300; i++) { gc.fillStyle = `rgba(80,70,55,${0.2 + rnd() * 0.3})`; gc.fillRect(rnd() * SH_W, 384 + rnd() * 128, 1.5, 1.5); }
  // cuarteado del vidriado (arriba y canto, en metros para que no se deforme)
  const nz = valueNoise2D(seed + 11);
  const crazeRegion = (y0, h, mx, my, edgeBoost) => {
    const img = gc.createImageData(SH_W, h), D = img.data, cell = 0.011, G = 64;
    const jr = mulberry32(seed + 7), jit = new Float32Array(G * G * 2);
    for (let i = 0; i < jit.length; i++) jit[i] = 0.12 + 0.76 * jr();
    for (let py = 0; py < h; py++) for (let px = 0; px < SH_W; px++) {
      const U = px * mx, Vv = py * my;
      const mask = Math.max(0, (fbm(nz, U * 22, Vv * 22 + y0 * 0.37, 3) - 0.56) / 0.14) + edgeBoost(py) * 0.6; // ~25 %, a parches
      if (mask <= 0.02) continue;
      const u = U / cell, v = Vv / cell, iu = Math.floor(u), iv = Math.floor(v);
      let d1 = 9, d2 = 9;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const cu = iu + a, cv = iv + b, k = ((((cv % G) + G) % G) * G + (((cu % G) + G) % G)) * 2;
        const dx = cu + jit[k] - u, dy = cv + jit[k + 1] - v, dd = dx * dx + dy * dy;
        if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
      }
      const e = (Math.sqrt(d2) - Math.sqrt(d1)) * cell / Math.max(mx, my); // en píxeles, aprox.
      const line = 1 - e / 1.3;
      if (line <= 0) continue;
      const i = (py * SH_W + px) * 4;
      D[i] = 84; D[i + 1] = 68; D[i + 2] = 46; D[i + 3] = Math.min(255, Math.round(255 * line * Math.min(1, mask) * 0.3));
    }
    const c2 = makeCanvas(SH_W, h);
    c2.getContext('2d').putImageData(img, 0, 0);
    gc.drawImage(c2, 0, y0);
  };
  crazeRegion(0, 256, w / SH_W, d / 256, (py) => (py > 215 ? (py - 215) / 90 : py < 26 ? 0.25 : 0));
  crazeRegion(256, 128, LP / SH_W, LS / 128, (py) => 0.2 + (py < 20 ? 0.3 : 0));
  // el desportillado: asoma el barro cocido, con el filo del vidriado y mugre dentro
  {
    const cx = SX(sChip), cy = (SY(1) + SY(9)) / 2, rx = (chipSpan * 0.55 * rc / LP) * SH_W, ry = (SY(9) - SY(1)) * 0.55;
    const shape = (g, k) => {
      g.beginPath();
      for (let i = 0; i <= 18; i++) {
        const a = (i / 18) * TAU, q = 1 + 0.25 * Math.sin(a * 3 + 1) + 0.12 * Math.sin(a * 7);
        const x = cx + Math.cos(a) * rx * q * k, y = cy + Math.sin(a) * ry * q * k;
        i ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.closePath();
    };
    gc.save(); shape(gc, 1.12); gc.fillStyle = 'rgba(70,52,36,0.7)'; gc.fill(); gc.restore();
    shape(gc, 1); gc.fillStyle = '#b48a66'; gc.fill();
    gc.save(); shape(gc, 1); gc.clip();
    for (let i = 0; i < 120; i++) { gc.fillStyle = rnd() < 0.5 ? 'rgba(120,80,52,0.6)' : 'rgba(205,170,135,0.5)'; gc.fillRect(cx + (rnd() - 0.5) * rx * 2.4, cy + (rnd() - 0.5) * ry * 2.4, 1.5, 1.5); }
    const lg = gc.createLinearGradient(0, cy - ry, 0, cy + ry);
    lg.addColorStop(0, 'rgba(60,45,30,0)'); lg.addColorStop(1, 'rgba(60,45,30,0.55)');
    gc.fillStyle = lg; gc.fillRect(cx - rx * 1.5, cy - ry * 1.5, rx * 3, ry * 3);
    gc.restore();
    gr.save(); shape(gr, 1.1); gr.fillStyle = R(0.92); gr.fill(); gr.restore();
  }
  const map = canvasTexture(col, { aniso: 8 });
  const roughnessMap = canvasTexture(rgh, { srgb: false, aniso: 4 });
  const mat = new THREE.MeshStandardMaterial({ name: 'bathShelf', map, roughnessMap, roughness: 1, metalness: 0, envMapIntensity: 0.25 });
  mat.userData.noShadow = true;
  g.add(mesh(body, mat, 0, 0, 0, { cast: false }));

  // ---- escuadras cromadas: brazo con garganta curva, roseta y tornillo
  const La = Math.min(0.09, d * 0.62), Ha = 0.056;
  const arm = new THREE.Shape();
  arm.moveTo(0, 0);
  arm.lineTo(La - 0.005, 0);
  arm.quadraticCurveTo(La, 0, La, -0.005);
  arm.quadraticCurveTo(La * 0.5, -0.007, 0.011, -Ha + 0.008);
  arm.quadraticCurveTo(0.006, -Ha, 0, -Ha);
  arm.lineTo(0, 0);
  const parts = [];
  for (const z of [-w / 2 + 0.07, w / 2 - 0.07]) {
    const a = new THREE.ExtrudeGeometry(arm, { depth: 0.006, bevelEnabled: true, bevelThickness: 0.0012, bevelSize: 0.0012, bevelSegments: 1, curveSegments: 7 });
    a.translate(0, -top, z - 0.003);
    parts.push(a);
    const rose = new THREE.CylinderGeometry(0.0105, 0.0115, 0.004, 16);
    rose.rotateZ(-Math.PI / 2);
    rose.translate(0.002, -top - Ha + 0.011, z);
    parts.push(rose);
    const screw = new THREE.SphereGeometry(0.0034, 8, 3, 0, TAU, 0, Math.PI / 2);
    screw.scale(1, 0.55, 1);
    screw.rotateZ(-Math.PI / 2);
    screw.translate(0.004, -top - Ha + 0.011, z);
    parts.push(screw);
  }
  const chrome = new THREE.MeshStandardMaterial({ name: 'shelfBracket', color: 0xc6c2b8, metalness: 0.88, roughness: 0.3, envMapIntensity: 0.6 });
  chrome.userData.noShadow = true;
  g.add(mesh(mergeGeometries(parts.map(ni)), chrome, 0, 0, 0, { cast: false }));

  // ---- sombra de contacto en el azulejo (la vela no da sombras): encima y debajo de la repisa
  const AW = 128, AH = 64, ac = makeCanvas(AW, AH), ax = ac.getContext('2d'), aimg = ax.createImageData(AW, AH);
  const aH = 0.11, aTop = top + 0.014, aW = w + 0.05; // alto del parche, su borde de arriba, ancho
  for (let py = 0; py < AH; py++) {
    const y = aTop - (py / (AH - 1)) * aH; // altura (local) de esta fila
    const above = y > top ? 0.5 * Math.pow(1 - (y - top) / 0.014, 2) : 0;
    const below = y < -top ? 0.55 * Math.pow(Math.max(0, 1 - (-top - y) / 0.075), 1.8) : y <= top ? 0.55 : 0;
    for (let px = 0; px < AW; px++) {
      const z = (px / (AW - 1) - 0.5) * aW, ez = Math.max(0, Math.abs(z) - w / 2) / 0.025;
      const a = Math.max(above, below) * Math.max(0, 1 - ez) ** 2;
      aimg.data[(py * AW + px) * 4 + 3] = Math.round(255 * a);
    }
  }
  ax.putImageData(aimg, 0, 0);
  const aoMat = new THREE.MeshBasicMaterial({ name: 'bathShelfAO', map: canvasTexture(ac, { aniso: 1 }), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  const ao = new THREE.Mesh(new THREE.PlaneGeometry(aW, aH), aoMat);
  ao.rotation.y = Math.PI / 2;
  ao.position.set(0.0015, aTop - aH / 2, 0);
  ao.castShadow = false;
  g.add(ao);
  return { group: g, top, inner: d - hIn - 0.002 };
}

// ------------------------------------------------------------------ vaso de los dientes
// Vaso de cristal grueso con un mordisco en el borde, cal abajo y poso dentro
export function dirtyGlass({ seed = 9 } = {}) {
  const g = new THREE.Group();
  const rnd = mulberry32(seed);
  const R0 = 0.026, R1 = 0.031, Hh = 0.092, th = 0.0028;
  const prof = [[0, 0], [R0, 0], [R0 + 0.001, 0.004], [R1, Hh], [R1 - th, Hh], [R0 - th + 0.001, 0.009], [0, 0.009]];
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 32);
  // desportillado: un mordisco irregular en el borde
  const p = geo.attributes.position, a0 = rnd() * TAU, span = 0.55;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y < Hh - 0.03) continue;
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const d = Math.abs(Math.atan2(Math.sin(a - a0), Math.cos(a - a0)));
    if (d < span / 2) {
      const k = 1 - d / (span / 2);
      const cut = 0.016 * Math.pow(k, 0.7) * (0.75 + 0.5 * rnd());
      p.setY(i, Math.min(y, Hh - cut));
    }
  }
  geo.computeVertexNormals();
  // textura: u alrededor, v por el perfil (0,17-0,5 pared de fuera, 0,67-0,83 de dentro)
  const S = 256, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = 'rgba(200,210,198,0.16)';
  x.fillRect(0, 0, S, S);
  const v = (t) => (1 - t) * S; // flipY
  // cal: un cerco blanquecino abajo por fuera y por dentro
  for (const [t0, t1, a] of [[0.17, 0.24, 0.55], [0.76, 0.83, 0.6]]) {
    for (let i = 0; i < 60; i++) blob(x, rnd() * S, v(t0 + rnd() * (t1 - t0)), 4 + rnd() * 9, `rgba(228,226,212,${a * (0.5 + rnd() * 0.5)})`);
  }
  // poso pardo en el fondo de dentro
  x.fillStyle = 'rgba(92,72,45,0.75)';
  x.fillRect(0, v(1), S, v(0.86) - v(1));
  for (let i = 0; i < 40; i++) blob(x, rnd() * S, v(0.84 + rnd() * 0.05), 3 + rnd() * 6, 'rgba(110,88,55,0.6)');
  // gotas secas y huellas por las paredes
  for (let i = 0; i < 90; i++) blob(x, rnd() * S, v(0.2 + rnd() * 0.3), 1 + rnd() * 3, `rgba(220,220,205,${0.25 + rnd() * 0.4})`);
  for (let i = 0; i < 4; i++) blob(x, rnd() * S, v(0.3 + rnd() * 0.15), 10 + rnd() * 8, 'rgba(180,175,160,0.22)');
  // el borde, sucio de dedos
  for (let i = 0; i < 30; i++) blob(x, rnd() * S, v(0.48 + rnd() * 0.18), 3 + rnd() * 6, 'rgba(170,160,140,0.3)');
  // grieta desde el mordisco
  const ua = ((a0 / TAU) % 1 + 1) % 1;
  x.strokeStyle = 'rgba(235,240,232,0.85)'; x.lineWidth = 1;
  x.beginPath(); x.moveTo(ua * S, v(0.48)); x.lineTo(ua * S + 6, v(0.4)); x.lineTo(ua * S + 2, v(0.31)); x.lineTo(ua * S + 9, v(0.26)); x.stroke();
  const mat = new THREE.MeshStandardMaterial({
    name: 'dirtyGlass', color: 0xffffff, map: canvasTexture(c, { aniso: 4 }), transparent: true, roughness: 0.18, metalness: 0,
    envMapIntensity: 0.5, side: THREE.DoubleSide, depthWrite: false,
  });
  const cup = new THREE.Mesh(geo, mat);
  cup.renderOrder = 3;
  g.add(cup);
  // cepillo de dientes viejo apoyado en el borde (ver toothbrush)
  const yaw = 0.6, lean = 0.48; // se apoya hacia el lado contrario al mordisco
  const brush = toothbrush(mulberry32(seed + 1));
  brush.position.set(-0.017 * Math.cos(yaw), 0.009, 0.017 * Math.sin(yaw)); // el culo, en el fondo, al otro lado
  brush.rotation.set(0, yaw, -lean);
  g.add(brush);
  return g;
}

// Cepillo de dientes de los 70: mango de celuloide de sección ovalada (más fino en el
// cuello) y 27 penachos de nailon amarillento en tres filas, abiertos por el uso.
// Eje +Y; lo estrecho del mango mira a ±X (así toca el borde del vaso sin atravesarlo) y
// las cerdas salen hacia -X.
function toothbrush(rnd) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.0038, 0.0008], [0.0046, 0.006], [0.0048, 0.06], [0.0042, 0.105], [0.0026, 0.13], [0.0024, 0.141],
    [0.0036, 0.146], [0.0043, 0.151], [0.0043, 0.171], [0.0034, 0.1738], [0, 0.1742]];
  const hg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 14);
  hg.scale(0.52, 1, 1); // (scale ya ajusta las normales del torno, sin costura)
  g.add(mesh(hg, new THREE.MeshStandardMaterial({ name: 'toothbrushHandle', color: 0x7a2a22, roughness: 0.32 }), 0, 0, 0, { cast: false }));
  const tufts = [], q = new THREE.Quaternion(), up = V(0, 1, 0);
  for (let row = -1; row <= 1; row++) {
    for (let i = 0; i < 9; i++) {
      const y = 0.1515 + i * 0.0024, z = row * 0.0026, k = (i - 4) / 4; // k: -1 punta de abajo ... 1 punta de arriba
      const len = 0.0092 - (row === 0 ? 0 : 0.0006) + (rnd() - 0.5) * 0.0012;
      const t = new THREE.CylinderGeometry(0.0013, 0.001, len, 5, 1);
      t.translate(0, len / 2, 0);
      // abiertos: las filas de fuera hacia los lados, las puntas hacia arriba/abajo, y aplastados hacia abajo
      const dir = V(-1, 0.08 * k - 0.1 + (rnd() - 0.5) * 0.1, row * 0.12 + (rnd() - 0.5) * 0.1).normalize();
      t.applyQuaternion(q.setFromUnitVectors(up, dir));
      t.translate(-0.0021, y, z);
      tufts.push(t);
    }
  }
  const bristle = new THREE.MeshStandardMaterial({ name: 'toothbrushBristles', color: 0xcfc3a2, roughness: 0.75 });
  g.add(mesh(merge(tufts), bristle, 0, 0, 0, { cast: false }));
  return g;
}

// ------------------------------------------------------------------ jabón y jabonera
// Pastilla de jabón amarillo de lavar, gastada (cóncava por arriba), agrietada al secarse,
// con grises en las grietas y un par de pelos pegados
export function usedSoap({ seed = 21 } = {}) {
  const rnd = mulberry32(seed);
  const a = 0.034, b = 0.009, c = 0.022; // semiejes: largo, alto, ancho
  const geo = new THREE.SphereGeometry(1, 28, 14);
  const p = geo.attributes.position;
  const e = 0.28; // superelipsoide: cantos redondeados
  for (let i = 0; i < p.count; i++) {
    const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
    const f = (t) => Math.sign(t) * Math.pow(Math.abs(t), e);
    let x = f(nx) * a, y = f(ny) * b, z = f(nz) * c;
    if (y > 0) y -= 0.004 * Math.max(0, 1 - (x * x) / (a * a) - (z * z) / (c * c)); // gastada en medio
    x += (rnd() - 0.5) * 0.0004; z += (rnd() - 0.5) * 0.0004;
    p.setXYZ(i, x, y + b, z);
  }
  geo.computeVertexNormals();
  const S = 256, cv = makeCanvas(S, S / 2), g = cv.getContext('2d');
  g.fillStyle = '#c7a24e';
  g.fillRect(0, 0, S, S / 2);
  for (let i = 0; i < 40; i++) blob(g, rnd() * S, rnd() * S / 2, 6 + rnd() * 18, `rgba(${rnd() < 0.5 ? '150,118,52' : '214,186,110'},${0.2 + rnd() * 0.25})`);
  // grietas de jabón seco
  for (let i = 0; i < 26; i++) {
    let x = rnd() * S, y = rnd() * S / 2;
    g.strokeStyle = `rgba(70,58,38,${0.4 + rnd() * 0.4})`; g.lineWidth = 0.6 + rnd() * 0.8;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (rnd() - 0.5) * 14; y += (rnd() - 0.5) * 10; g.lineTo(x, y); }
    g.stroke();
  }
  // mugre gris en los bordes de la pastilla (u = 0 y 1, y abajo)
  for (let i = 0; i < 30; i++) blob(g, rnd() * S, S / 2 * (0.7 + rnd() * 0.3), 5 + rnd() * 10, 'rgba(90,85,70,0.35)');
  // pelos rizados, oscuros
  for (let h = 0; h < 2; h++) {
    let x = S * (0.3 + rnd() * 0.4), y = S / 2 * (0.15 + rnd() * 0.3);
    g.strokeStyle = 'rgba(25,18,12,0.9)'; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { const ang = rnd() * TAU; x += Math.cos(ang) * 5; y += Math.sin(ang) * 3; g.lineTo(x, y); }
    g.stroke();
  }
  const soap = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'usedSoap', map: canvasTexture(cv, { aniso: 4 }), roughness: 0.55, envMapIntensity: 0.25 }));
  soap.castShadow = false;
  return soap;
}

// jabonera de porcelana con babas de jabón
export function soapDish({ seed = 4 } = {}) {
  const g = new THREE.Group();
  const prof = [[0, 0.002], [0.03, 0], [0.042, 0.004], [0.047, 0.013], [0.049, 0.015], [0.046, 0.016], [0.04, 0.008], [0.03, 0.005], [0, 0.006]];
  const geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  geo.scale(1, 1, 0.68);
  const S = 128, c = makeCanvas(S, S), x = c.getContext('2d'), rnd = mulberry32(seed);
  x.fillStyle = '#e4ddcd';
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 30; i++) blob(x, rnd() * S, S * (0.05 + rnd() * 0.3), 4 + rnd() * 12, `rgba(${rnd() < 0.6 ? '196,165,90' : '120,110,90'},${0.35 + rnd() * 0.3})`); // babas y mugre (dentro: v alta → arriba en canvas)
  speckle(x, rnd, S, S, 60, 'rgba(70,60,40,0.3)', 0.4, 1);
  g.add(mesh(geo, new THREE.MeshStandardMaterial({ name: 'soapDish', map: canvasTexture(c, { aniso: 4 }), roughness: 0.3, envMapIntensity: 0.25 }), 0, 0, 0, { cast: false }));
  return { group: g, floor: 0.006 };
}

// ================================================================== útiles de afeitar
// (un hombre de pueblo, años 60-70; envases con los colores y la composición de las
// marcas de entonces, pero con nombres inventados)
const ni = (g) => { const o = g.index ? g.toNonIndexed() : g; o.clearGroups(); return o; };
function uvRect(g, u0, v0, u1, v1) { // lleva las uv de una pieza a un rectángulo del atlas
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
function merge(list) { return mergeGeometries(list.map(ni)); }
// caras de una caja (BoxGeometry, 1 segmento): orden +x, -x, +y, -y, +z, -z; 4 vértices cada una
function boxFaces(g, rects) {
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) {
    const r = rects[f];
    for (let j = 0; j < 4; j++) { const i = f * 4 + j; uv.setXY(i, r[0] + uv.getX(i) * (r[2] - r[0]), r[1] + uv.getY(i) * (r[3] - r[1])); }
  }
  return g;
}
const scriptFont = (px) => `italic 700 ${px}px "Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive, serif`;

// --- maquinilla de seguridad de tres piezas, cromada y gastada (≈ 95 mm), tumbada
export function safetyRazor({ seed = 41 } = {}) {
  const rnd = mulberry32(seed);
  const S = 256, col = makeCanvas(S, S), orm = makeCanvas(S, S), gc = col.getContext('2d'), go = orm.getContext('2d');
  gc.fillStyle = '#b3b3ac'; gc.fillRect(0, 0, S, S);
  go.fillStyle = 'rgb(255,85,200)'; go.fillRect(0, 0, S, S); // cromo viejo: algo mate y no del todo metal (mugre)
  go.fillStyle = 'rgb(255,120,170)'; go.fillRect(0, 0, S, S / 2); // el cabezal, más sucio
  // mango (abajo-izq. del atlas): estrías y latón asomando
  for (let x = 0; x < S / 2; x += 6) { gc.fillStyle = 'rgba(60,60,58,0.5)'; gc.fillRect(x, S / 2, 2, S / 2); }
  for (let i = 0; i < 30; i++) blob(gc, rnd() * S / 2, S / 2 + rnd() * S / 2, 3 + rnd() * 8, 'rgba(176,141,74,0.7)');
  // pomo moleteado (abajo-dcha.)
  for (let y = S / 2; y < S; y += 4) for (let x = S / 2; x < S * 0.7; x += 4) { gc.fillStyle = (x + y) % 8 ? 'rgba(50,48,44,0.6)' : 'rgba(176,141,74,0.6)'; gc.fillRect(x, y, 2, 2); }
  // cabezal (arriba): espuma seca gris entre los dientes del peine, puntos de óxido
  for (let i = 0; i < 70; i++) {
    const x = rnd() * S, y = rnd() * S / 2, r = 2 + rnd() * 7;
    blob(gc, x, y, r, 'rgba(216,210,196,0.75)');
    blob(go, x, y, r, 'rgba(255,230,0,0.8)');
  }
  for (let i = 0; i < 40; i++) {
    const x = rnd() * S, y = rnd() * S, r = 0.8 + rnd() * 2.2;
    blob(gc, x, y, r, 'rgba(122,74,34,0.85)');
    blob(go, x, y, r, 'rgba(255,240,40,0.9)');
  }
  for (const y of [4, S / 2 - 6]) { gc.fillStyle = 'rgba(176,141,74,0.55)'; gc.fillRect(0, y, S, 4); } // cantos de latón
  const parts = [];
  // mango estriado a lo largo de X
  const hg = new THREE.CylinderGeometry(0.0052, 0.0052, 0.07, 24, 1, false);
  const hp = hg.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    const a = Math.atan2(hp.getZ(i), hp.getX(i)), r = Math.hypot(hp.getX(i), hp.getZ(i));
    if (r > 0.001) { const k = 1 + 0.07 * Math.cos(a * 12); hp.setX(i, hp.getX(i) * k); hp.setZ(i, hp.getZ(i) * k); }
  }
  hg.computeVertexNormals();
  hg.rotateZ(Math.PI / 2);
  hg.translate(0.022 + 0.035, 0.0062, 0);
  parts.push(uvRect(hg, 0, 0, 0.5, 0.5));
  const kn = new THREE.CylinderGeometry(0.0062, 0.0062, 0.01, 16);
  kn.rotateZ(Math.PI / 2);
  kn.translate(0.022 + 0.07 + 0.005, 0.0062, 0);
  parts.push(uvRect(kn, 0.5, 0, 0.7, 0.5));
  // cuello que une mango y cabezal
  const nk = new THREE.CylinderGeometry(0.0034, 0.0045, 0.012, 12);
  nk.rotateZ(Math.PI / 2);
  nk.translate(0.016, 0.0062, 0);
  parts.push(uvRect(nk, 0.7, 0, 0.8, 0.5));
  // cabezal: peine (placa) y tapa curvada, de 43 × 20 mm, a lo ancho (Z)
  const comb = new THREE.BoxGeometry(0.02, 0.003, 0.043);
  comb.translate(0, 0.0045, 0);
  parts.push(uvRect(comb, 0, 0.5, 1, 0.75));
  const cap = new THREE.BoxGeometry(0.019, 0.004, 0.043, 6, 1, 1);
  const cp = cap.attributes.position;
  for (let i = 0; i < cp.count; i++) cp.setY(i, cp.getY(i) - 0.003 * (cp.getX(i) / 0.0095) ** 2);
  cap.computeVertexNormals();
  cap.translate(0, 0.0085, 0);
  parts.push(uvRect(cap, 0, 0.75, 1, 1));
  const geo = merge(parts);
  const ormTex = canvasTexture(orm, { srgb: false, aniso: 4 });
  const mat = new THREE.MeshStandardMaterial({ name: 'razorChrome', map: canvasTexture(col, { aniso: 4 }), roughnessMap: ormTex, metalnessMap: ormTex, roughness: 1, metalness: 1, envMapIntensity: 0.8 });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// --- cajita de hojas de afeitar "Oasis oro acanalada" (55 × 30 × 11 mm), gastada
function bladeBoxTexture(rnd) {
  const W = 512, H = 256, c = makeCanvas(W, H), g = c.getContext('2d');
  // tapa: franja de arriba del canvas (y 0..154), 55 × 30 mm
  g.fillStyle = '#e9a23b'; g.fillRect(0, 0, W, 154);
  g.fillStyle = '#2c5c8f'; g.fillRect(0, 52, W, 50); // banda azul
  g.strokeStyle = '#f4e7c8'; g.lineWidth = 2; g.strokeRect(6, 6, W - 12, 142);
  // palmera y pirámide blancas a la izquierda
  g.fillStyle = '#fbf6ea';
  g.beginPath(); g.moveTo(40, 132); g.lineTo(78, 92); g.lineTo(116, 132); g.closePath(); g.fill();
  g.strokeStyle = '#fbf6ea'; g.lineWidth = 5;
  g.beginPath(); g.moveTo(70, 136); g.quadraticCurveTo(62, 90, 74, 40); g.stroke();
  for (const [dx, dy] of [[-30, 10], [-22, -14], [4, -22], [26, -10], [30, 12]]) { g.lineWidth = 4; g.beginPath(); g.moveTo(74, 40); g.quadraticCurveTo(74 + dx * 0.6, 40 + dy - 10, 74 + dx, 40 + dy + 8); g.stroke(); }
  // textos
  g.textBaseline = 'middle';
  g.fillStyle = '#fbf6ea'; g.font = scriptFont(46); g.fillText('Oasis', 168, 78);
  g.fillStyle = '#141414'; g.font = '900 30px Arial, Helvetica, sans-serif'; g.fillText('ORO', 330, 30);
  g.font = '900 26px Arial, Helvetica, sans-serif'; g.fillText('ACANALADA', 230, 128);
  g.fillStyle = '#f4e7c8'; g.font = '700 13px Arial, sans-serif'; g.fillText('10 HOJAS · ACERO SUECO', 330, 92);
  // laterales (franja de abajo): naranja con letra pequeña
  g.fillStyle = '#e9a23b'; g.fillRect(0, 160, W, H - 160);
  g.fillStyle = '#2c5c8f'; g.fillRect(0, 160, W, 14);
  g.fillStyle = '#141414'; g.font = '700 16px Arial, sans-serif'; g.fillText('OASIS · FABRICACIÓN NACIONAL · IRÚN', 20, 205);
  // desgaste: esquinas rozadas (cartón), óxido, cercos de agua y mugre
  for (let i = 0; i < 26; i++) blob(g, rnd() < 0.5 ? rnd() * 30 : W - rnd() * 30, rnd() < 0.5 ? rnd() * 30 : 154 - rnd() * 30, 6 + rnd() * 14, 'rgba(190,178,150,0.7)');
  for (let i = 0; i < 14; i++) blob(g, rnd() * W, rnd() * H, 4 + rnd() * 12, `rgba(156,90,38,${0.25 + rnd() * 0.35})`);
  for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(120,80,40,0.35)'; g.lineWidth = 2; g.beginPath(); g.arc(rnd() * W, rnd() * 154, 10 + rnd() * 18, 0, TAU); g.stroke(); }
  speckle(g, rnd, W, H, 300, 'rgba(60,45,30,0.25)', 0.4, 1.2);
  return canvasTexture(c, { aniso: 4 });
}
export function bladeBox({ seed = 43 } = {}) {
  const rnd = mulberry32(seed);
  const geo = new THREE.BoxGeometry(0.055, 0.011, 0.03);
  const top = [0, 0.4, 1, 1], side = [0, 0, 1, 0.37]; // (flipY: v alta = arriba del canvas)
  boxFaces(geo, [side, side, top, side, side, side]);
  geo.translate(0, 0.0055, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'bladeBox', map: bladeBoxTexture(rnd), roughness: 0.75, envMapIntensity: 0.2 }));
  m.castShadow = false;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

// --- hoja de doble filo (43 × 22 mm) suelta y oxidada, o su envoltorio de papel
export function looseBlade({ seed = 47, wrapped = false } = {}) {
  const rnd = mulberry32(seed);
  const W = 256, H = 132, c = makeCanvas(W, H), g = c.getContext('2d');
  g.textBaseline = 'middle';
  if (wrapped) { // papel encerado amarillento, calado de óxido
    g.fillStyle = '#d9c9a2'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#6b3a1e'; g.lineWidth = 4; g.strokeRect(6, 6, W - 12, H - 12);
    g.fillStyle = '#6b3a1e'; g.font = scriptFont(30); g.fillText('Oasis', 80, 56);
    g.font = '700 13px Arial, sans-serif'; g.fillText('ORIGINAL', 98, 92);
    for (let i = 0; i < 16; i++) blob(g, rnd() * W, rnd() * H, 4 + rnd() * 14, `rgba(156,90,38,${0.3 + rnd() * 0.4})`);
  } else {
    g.fillStyle = '#8e9090'; g.fillRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, 0, H); // filos más claros
    gr.addColorStop(0, 'rgba(210,212,210,0.7)'); gr.addColorStop(0.12, 'rgba(0,0,0,0)'); gr.addColorStop(0.88, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(210,212,210,0.7)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#2a2a2a'; g.font = '700 14px Arial, sans-serif'; g.fillText('OASIS · ACERO', 60, 30);
    for (let i = 0; i < 26; i++) blob(g, W / 2 + (rnd() - 0.5) * W * 0.9, H / 2 + (rnd() - 0.5) * H * 0.6, 2 + rnd() * 9, `rgba(156,90,38,${0.5 + rnd() * 0.4})`);
    // recorte del centro: ranura con tres agujeros
    g.globalCompositeOperation = 'destination-out';
    g.fillStyle = '#000';
    g.fillRect(W * 0.2, H / 2 - 5, W * 0.6, 10);
    for (const x of [W * 0.2, W / 2, W * 0.8]) { g.beginPath(); g.arc(x, H / 2, 13, 0, TAU); g.fill(); }
    g.globalCompositeOperation = 'source-over';
  }
  const geo = new THREE.PlaneGeometry(wrapped ? 0.05 : 0.043, wrapped ? 0.026 : 0.022);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.0006, 0);
  const mat = new THREE.MeshStandardMaterial({
    name: wrapped ? 'bladeWrapper' : 'blade', map: canvasTexture(c, { aniso: 4 }), alphaTest: 0.5, side: THREE.DoubleSide,
    metalness: wrapped ? 0 : 0.85, roughness: wrapped ? 0.9 : 0.4, envMapIntensity: 0.4,
  });
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = false;
  return m;
}

// --- brocha de pie: mango octogonal de baquelita negra y cerdas de jabalí abiertas,
// amarillentas, con jabón seco en la base (≈ 110 mm)
export function shavingBrush({ seed = 53 } = {}) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const hp = [[0, 0], [0.0145, 0], [0.0148, 0.004], [0.0128, 0.016], [0.0118, 0.03], [0.0132, 0.046], [0.0142, 0.052], [0.0125, 0.055], [0, 0.055]];
  const handle = new THREE.LatheGeometry(hp.map(([r, y]) => new THREE.Vector2(r, y)), 8);
  g.add(mesh(handle, new THREE.MeshStandardMaterial({ name: 'brushBakelite', color: 0x1b1a1d, roughness: 0.38, envMapIntensity: 0.35, flatShading: true }), 0, 0, 0, { cast: false }));
  // nudo: sale estrecho del mango y se abre en abanico
  const kp = [[0.0105, 0], [0.0125, 0.012], [0.0165, 0.03], [0.0185, 0.042], [0.016, 0.05], [0.009, 0.056], [0, 0.058]];
  const knot = new THREE.LatheGeometry(kp.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const p = knot.attributes.position;
  for (let i = 0; i < p.count; i++) { // puntas desiguales, mechones salidos
    const y = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i));
    const k = 1 + (y > 0.02 ? 0.12 * Math.sin(a * 7 + seed) * Math.sin(a * 3) + (rnd() - 0.5) * 0.08 : 0);
    p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k);
    if (y > 0.04) p.setY(i, y + (rnd() - 0.5) * 0.003);
  }
  knot.computeVertexNormals();
  const S = 256, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#d9c79a'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 500; i++) { // pelos (abajo del canvas = base del nudo)
    const u = rnd() * S;
    x.strokeStyle = rnd() < 0.15 ? 'rgba(90,75,50,0.5)' : `rgba(${rnd() < 0.5 ? '240,228,196' : '170,150,108'},0.45)`;
    x.lineWidth = 0.6 + rnd(); x.beginPath(); x.moveTo(u, S); x.lineTo(u + (rnd() - 0.5) * 10, S * (rnd() * 0.3)); x.stroke();
  }
  for (let i = 0; i < 60; i++) blob(x, rnd() * S, S * (0.72 + rnd() * 0.28), 5 + rnd() * 12, 'rgba(236,232,220,0.7)'); // jabón seco
  const gr = x.createLinearGradient(0, 0, 0, S * 0.3); gr.addColorStop(0, 'rgba(150,120,60,0.55)'); gr.addColorStop(1, 'rgba(150,120,60,0)');
  x.fillStyle = gr; x.fillRect(0, 0, S, S * 0.3); // puntas amarillentas
  g.add(mesh(knot, new THREE.MeshStandardMaterial({ name: 'brushBristles', map: canvasTexture(c, { aniso: 4 }), roughness: 0.95, envMapIntensity: 0.2 }), 0, 0.053, 0, { cast: false }));
  return g;
}

// --- frasco plano de masaje "Barbal, el legítimo" (≈ 146 × 72 × 34 mm): cristal, líquido
// ámbar a un tercio, tapón de baquelita marrón estriado y etiqueta limón medio despegada
function flaskLabel(rnd) {
  const W = 256, H = 320, c = makeCanvas(W, H), g = c.getContext('2d');
  const shape = () => { g.beginPath(); g.moveTo(0, H); g.lineTo(0, 70); g.quadraticCurveTo(W / 2, -20, W, 70); g.lineTo(W, H); g.closePath(); };
  shape(); g.fillStyle = '#e9d86a'; g.fill();
  g.save(); shape(); g.clip();
  g.strokeStyle = '#c8312b'; g.lineWidth = 14; shape(); g.stroke();
  g.lineWidth = 2; g.beginPath(); g.moveTo(16, H - 16); g.lineTo(16, 78); g.quadraticCurveTo(W / 2, 6, W - 16, 78); g.lineTo(W - 16, H - 16); g.closePath(); g.stroke();
  // óvalo con un señor dándose palmaditas en la mejilla
  g.fillStyle = '#f6efc9'; g.beginPath(); g.ellipse(W / 2, 130, 52, 46, 0, 0, TAU); g.fill();
  g.strokeStyle = '#1e3c8c'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#1e3c8c'; g.fillRect(W / 2 - 30, 150, 52, 22); // chaqueta
  g.fillStyle = '#d9a27a'; g.beginPath(); g.ellipse(W / 2 - 4, 126, 20, 25, 0, 0, TAU); g.fill(); // cara
  g.fillStyle = '#2b2118'; g.beginPath(); g.ellipse(W / 2 - 4, 106, 21, 9, 0, Math.PI, TAU); g.fill(); // pelo
  g.fillStyle = '#d9a27a'; g.beginPath(); g.ellipse(W / 2 + 18, 132, 8, 13, -0.4, 0, TAU); g.fill(); // mano
  g.strokeStyle = '#2b2118'; g.lineWidth = 1.5; g.beginPath(); g.arc(W / 2 - 4, 132, 9, 0.2, Math.PI - 0.2); g.stroke(); // sonrisa
  // nombre en letra de mano azul con filo rojo
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = scriptFont(58); g.lineWidth = 5; g.strokeStyle = '#c8312b'; g.strokeText('Barbal', W / 2, 212);
  g.fillStyle = '#1e3c8c'; g.fillText('Barbal', W / 2, 212);
  g.font = 'italic 700 18px Georgia, serif'; g.fillText('El Legítimo', W / 2, 250);
  g.fillStyle = '#c8312b'; g.font = '900 15px Arial, sans-serif'; g.fillText('MASAJE MENTOLADO', W / 2, 280);
  g.fillStyle = '#333'; g.font = '700 10px Arial, sans-serif'; g.fillText('BARCELONA', W / 2, 300);
  // agua, grasa y roces
  for (let i = 0; i < 12; i++) blob(g, rnd() * W, H * (0.4 + rnd() * 0.6), 8 + rnd() * 26, `rgba(150,120,60,${0.15 + rnd() * 0.25})`);
  speckle(g, rnd, W, H, 200, 'rgba(60,45,25,0.2)', 0.5, 1.4);
  g.restore();
  // esquina de abajo a la derecha, despegada y rota
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.moveTo(W, H - 70); g.lineTo(W - 30, H - 40); g.lineTo(W - 46, H - 18); g.lineTo(W - 64, H); g.lineTo(W, H); g.closePath(); g.fill();
  g.globalCompositeOperation = 'source-over';
  return canvasTexture(c, { aniso: 4 });
}
export function aftershaveFlask({ seed = 59 } = {}) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const D = 0.47; // aplastado: 72 de ancho, 34 de grueso
  const prof = [[0, 0], [0.033, 0], [0.036, 0.006], [0.036, 0.1], [0.033, 0.112], [0.022, 0.122], [0.0105, 0.128], [0.0095, 0.132], [0.0095, 0.137]];
  const glassGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  glassGeo.scale(1, 1, D);
  const glass = new THREE.Mesh(glassGeo, new THREE.MeshStandardMaterial({ name: 'flaskGlass', color: 0xdfe8dc, transparent: true, opacity: 0.3, roughness: 0.08, envMapIntensity: 0.6, depthWrite: false }));
  glass.renderOrder = 3;
  glass.castShadow = false;
  // líquido a un tercio
  const lq = [[0, 0.004], [0.034, 0.004], [0.034, 0.046], [0, 0.046]];
  const liqGeo = new THREE.LatheGeometry(lq.map(([r, y]) => new THREE.Vector2(r, y)), 28);
  liqGeo.scale(1, 1, D * 0.98);
  const liquid = new THREE.Mesh(liqGeo, new THREE.MeshStandardMaterial({ name: 'aftershave', color: 0xc8701e, emissive: 0x3a1a04, transparent: true, opacity: 0.8, roughness: 0.15, envMapIntensity: 0.3, depthWrite: false }));
  liquid.renderOrder = 2;
  liquid.castShadow = false;
  // tapón de rosca estriado
  const capGeo = new THREE.CylinderGeometry(0.0118, 0.0122, 0.019, 24);
  const cp = capGeo.attributes.position;
  for (let i = 0; i < cp.count; i++) { const a = Math.atan2(cp.getZ(i), cp.getX(i)), r = Math.hypot(cp.getX(i), cp.getZ(i)); if (r > 0.005) { const k = 1 + 0.05 * Math.cos(a * 24); cp.setX(i, cp.getX(i) * k); cp.setZ(i, cp.getZ(i) * k); } }
  capGeo.computeVertexNormals();
  const cap = mesh(capGeo, new THREE.MeshStandardMaterial({ name: 'flaskCap', color: 0x3a2214, roughness: 0.42, envMapIntensity: 0.3 }), 0, 0.137 + 0.0085, 0, { cast: false });
  // etiqueta delante (+Z), pegada al cristal
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.052, 0.065), new THREE.MeshStandardMaterial({ name: 'flaskLabel', map: flaskLabel(rnd), alphaTest: 0.5, roughness: 0.8, envMapIntensity: 0.2 }));
  label.position.set(0, 0.055, 0.036 * D + 0.0012);
  label.castShadow = false;
  g.add(liquid, glass, cap, label);
  return g;
}

// --- barra de jabón de afeitar "Sálvora" (estuche granate Ø32 mm), destapada: el jabón
// gastado en cúpula y el collarín de papel de plata deshilachado; la tapa, tumbada al lado
function stickTexture(rnd) {
  const W = 512, H = 256, c = makeCanvas(W, H), g = c.getContext('2d');
  // mitad de arriba del canvas (v 0,5..1): estuche granate con letras crema alrededor
  g.fillStyle = '#5e1a26'; g.fillRect(0, 0, W, 128);
  g.fillStyle = '#efe2c4'; g.textBaseline = 'middle';
  g.font = '900 30px Georgia, serif'; g.fillText('SÁLVORA', 40, 50); g.fillText('SÁLVORA', 296, 50);
  g.font = 'italic 14px Georgia, serif'; g.fillText('jabón de afeitar · sales termales', 30, 86); g.fillText('jabón de afeitar · sales termales', 286, 86);
  g.fillRect(0, 112, W, 3);
  for (let i = 0; i < 20; i++) blob(g, rnd() * W, rnd() * 128, 4 + rnd() * 12, 'rgba(230,220,200,0.35)'); // cal y espuma seca
  // abajo izq. (v 0..0,5, u 0..0,5): jabón tostado gastado
  g.fillStyle = '#d6a574'; g.fillRect(0, 128, W / 2, 128);
  for (let i = 0; i < 30; i++) blob(g, rnd() * W / 2, 128 + rnd() * 128, 4 + rnd() * 10, `rgba(${rnd() < 0.5 ? '240,225,200' : '170,120,80'},0.4)`);
  // abajo dcha.: papel de plata arrugado
  g.fillStyle = '#b8b8b2'; g.fillRect(W / 2, 128, W / 2, 128);
  for (let i = 0; i < 80; i++) { g.strokeStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.5)' : 'rgba(60,60,60,0.5)'; g.lineWidth = 1; g.beginPath(); const x = W / 2 + rnd() * W / 2, y = 128 + rnd() * 128; g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 20, y + (rnd() - 0.5) * 20); g.stroke(); }
  return canvasTexture(c, { aniso: 4 });
}
export function shavingStick({ seed = 61 } = {}) {
  const rnd = mulberry32(seed);
  const tex = stickTexture(rnd);
  const R = 0.016;
  const caseGeo = uvRect(new THREE.CylinderGeometry(R, R, 0.055, 24, 1, true), 0, 0.5, 1, 1);
  caseGeo.translate(0, 0.0275, 0);
  const base = uvRect(new THREE.CircleGeometry(R, 24), 0, 0.5, 1, 0.55);
  base.rotateX(Math.PI / 2);
  const foil = uvRect(new THREE.CylinderGeometry(R * 0.97, R * 0.93, 0.008, 24, 1, true), 0.5, 0, 1, 0.5);
  const fp = foil.attributes.position;
  for (let i = 0; i < fp.count; i++) if (fp.getY(i) > 0) fp.setY(i, fp.getY(i) + (rnd() - 0.5) * 0.004); // deshilachado
  foil.translate(0, 0.059, 0);
  const sp = [[R * 0.9, 0], [R * 0.9, 0.006], [R * 0.75, 0.014], [R * 0.42, 0.019], [0, 0.0205]];
  const soap = uvRect(new THREE.LatheGeometry(sp.map(([r, y]) => new THREE.Vector2(r, y)), 24), 0, 0, 0.5, 0.5);
  soap.translate(0, 0.055, 0);
  const mat = new THREE.MeshStandardMaterial({ name: 'shavingStick', map: tex, roughness: 0.55, envMapIntensity: 0.3, side: THREE.DoubleSide });
  const stick = new THREE.Group();
  stick.add(mesh(merge([caseGeo, base, foil, soap]), mat, 0, 0, 0, { cast: false }));
  // tapa tumbada de lado
  const lid = uvRect(new THREE.CircleGeometry(R * 1.04, 24), 0, 0.9, 1, 1);
  lid.rotateX(-Math.PI / 2);
  lid.translate(0, 0.015, 0);
  const capGeo = merge([uvRect(new THREE.CylinderGeometry(R * 1.04, R * 1.04, 0.03, 24, 1, true), 0, 0.5, 1, 1), lid]);
  const cap = new THREE.Group();
  const cm = mesh(capGeo, mat, 0, R * 1.04, 0, { cast: false });
  cm.rotation.z = Math.PI / 2;
  cap.add(cm);
  return { stick, cap };
}

// --- papelitos de periódico con puntos de sangre (para los cortes al afeitarse)
export function nickPapers({ seed = 67, n = 3, spread = 0.08 } = {}) {
  const rnd = mulberry32(seed);
  const g = new THREE.Group();
  const W = 128, H = 128;
  for (let k = 0; k < n; k++) {
    const c = makeCanvas(W, H), x = c.getContext('2d');
    const pts = [];
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; const r = 40 + rnd() * 22; pts.push([W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r * 0.8]); }
    poly(x, pts); x.fillStyle = '#d8d0bc'; x.fill();
    x.save(); poly(x, pts); x.clip();
    x.fillStyle = 'rgba(40,36,30,0.55)';
    for (let y = 8; y < H; y += 7) for (let xx = 4; xx < W; xx += 4 + rnd() * 6) x.fillRect(xx, y, 2 + rnd() * 3, 2); // letra de periódico
    blob(x, W / 2 + (rnd() - 0.5) * 20, H / 2 + (rnd() - 0.5) * 20, 9 + rnd() * 6, 'rgba(110,18,14,0.95)', 'rgba(110,18,14,0)');
    blob(x, W / 2 + (rnd() - 0.5) * 40, H / 2 + (rnd() - 0.5) * 30, 4, 'rgba(90,14,10,0.9)', 'rgba(90,14,10,0)');
    x.restore();
    const geo = new THREE.PlaneGeometry(0.022, 0.022);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'nickPaper', map: canvasTexture(c, { aniso: 4 }), alphaTest: 0.5, roughness: 0.95, side: THREE.DoubleSide }));
    m.castShadow = false;
    m.position.set((rnd() - 0.5) * spread, 0.0006 + k * 0.0002, (rnd() - 0.5) * spread * 0.7);
    m.rotation.y = rnd() * TAU;
    g.add(m);
  }
  return g;
}

// --- peine de celuloide negro con dientes rotos (≈ 130 mm)
export function brokenComb({ seed = 71 } = {}) {
  // peine de pasta negra de 13 cm: lomo redondeado y púas de verdad (gruesas en una mitad y
  // finas en la otra), con alguna que falta y alguna partida; 2,6 mm de grueso
  const rnd = mulberry32(seed);
  const L = 0.13, W = 0.017, spine = 0.0056, thick = 0.0026, toothLen = W - spine;
  const shapes = [];
  const sp = new THREE.Shape(), r = spine / 2, y0 = W / 2 - spine; // lomo arriba (de y0 a W/2)
  sp.moveTo(-L / 2 + r, y0);
  sp.lineTo(L / 2 - r, y0);
  sp.absarc(L / 2 - r, y0 + r, r, -Math.PI / 2, Math.PI / 2, false);
  sp.lineTo(-L / 2 + r, W / 2);
  sp.absarc(-L / 2 + r, y0 + r, r, Math.PI / 2, Math.PI * 1.5, false);
  shapes.push(sp);
  let x = -L / 2 + 0.004;
  while (x < L / 2 - 0.004) {
    const coarse = x < 0;
    const tw = coarse ? 0.00115 : 0.0008, pitch = coarse ? 0.0022 : 0.0015;
    if (rnd() > 0.1) { // a veces falta
      const len = rnd() < 0.08 ? toothLen * (0.25 + rnd() * 0.5) : toothLen * (0.96 + rnd() * 0.04);
      const t = new THREE.Shape();
      t.moveTo(x, y0 + 0.0005);
      t.lineTo(x + tw, y0 + 0.0005);
      t.lineTo(x + tw * 0.8, y0 - len);
      t.lineTo(x + tw * 0.2, y0 - len);
      t.closePath();
      shapes.push(t);
    }
    x += pitch;
  }
  const geo = new THREE.ExtrudeGeometry(shapes, { depth: thick, bevelEnabled: false, curveSegments: 4 });
  geo.translate(0, 0, -thick / 2);
  geo.rotateX(-Math.PI / 2); // tumbado: el grueso hacia arriba
  geo.translate(0, thick / 2, 0);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'comb', color: 0x16110f, roughness: 0.36, metalness: 0 }));
  m.castShadow = false;
  return m;
}


// cubo de zinc galvanizado: pie y aro de refuerzo, borde enrollado, dos abolladuras, el
// florecido del galvanizado (que brilla distinto al mover la vela) y el asa de alambre con
// su agarradera de madera, caída por fuera
// Color (sRGB) y rugosidad (lineal, aparte): la mugre y el óxido, más mates; el zinc, satinado.
function galvanizedTexture(rnd) {
  const W = 512, H = 256, c = makeCanvas(W, H), x = c.getContext('2d'), img = x.createImageData(W, H);
  const rc = makeCanvas(W, H), rx = rc.getContext('2d'), rimg = rx.createImageData(W, H);
  // celdas de ~8 mm (el florecido de un cubo de verdad; más grandes parecían camuflaje)
  const G = 96, GJ = 48, pts = [];
  for (let j = 0; j < GJ; j++) for (let i = 0; i < G; i++) pts.push([(i + rnd()) * (W / G), (j + rnd()) * (H / GJ), rnd()]);
  for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { // florecido: celdas de Voronoi de distinto gris
    const ci = Math.floor(xx / (W / G)), cj = Math.floor(y / (H / GJ));
    let best = 1e9, v = 0.5;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ii = (ci + a + G) % G, jj = cj + b;
      if (jj < 0 || jj >= GJ) continue;
      const p = pts[jj * G + ii];
      let dx = Math.abs(p[0] - xx); dx = Math.min(dx, W - dx);
      const d = dx * dx + (p[1] - y) ** 2;
      if (d < best) { best = d; v = p[2]; }
    }
    const i = (y * W + xx) * 4, cv = 182 + v * 16, r = 148 + v * 30; // cada cristal de zinc, su gris y su brillo
    img.data[i] = cv * 0.98; img.data[i + 1] = cv; img.data[i + 2] = cv * 0.97; img.data[i + 3] = 255;
    rimg.data[i] = rimg.data[i + 1] = rimg.data[i + 2] = r; rimg.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  rx.putImageData(rimg, 0, 0);
  for (let i = 0; i < 40; i++) { // óxido blanco del zinc y churretes (mate)
    const gx = rnd() * W, gy = rnd() * H, r = 6 + rnd() * 26, a = 0.25 + rnd() * 0.35;
    for (const [ctx, col] of [[x, '232,232,222'], [rx, '215,215,215']]) {
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
      g.addColorStop(0, `rgba(${col},${a})`);
      g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(gx - r, gy - r, 2 * r, 2 * r);
    }
  }
  for (const [ctx, col] of [[x, '70,52,34'], [rx, '210,210,210']]) { // mugre y algo de herrumbre abajo (v baja = abajo)
    const lg = ctx.createLinearGradient(0, H, 0, H * 0.7);
    lg.addColorStop(0, `rgba(${col},0.75)`);
    lg.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = lg;
    ctx.fillRect(0, H * 0.7, W, H * 0.3);
  }
  for (let i = 0; i < 30; i++) {
    const px = rnd() * W, py = H - rnd() * 40, r = 1 + rnd() * 4, a = 0.3 + rnd() * 0.4;
    x.fillStyle = `rgba(130,70,30,${a})`; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
    rx.fillStyle = `rgba(225,225,225,${a})`; rx.beginPath(); rx.arc(px, py, r, 0, Math.PI * 2); rx.fill();
  }
  return { map: canvasTexture(c, { aniso: 4 }), rough: canvasTexture(rc, { srgb: false, aniso: 4 }) };
}
export function zincBucket() {
  const rnd = mulberry32(19);
  const g = new THREE.Group();
  // perfil sin los fondos (van aparte con UV planas: en el torno se juntaban en estrella); la
  // pared de dentro, con puntos intermedios para que las abolladuras la hundan igual que la de fuera
  const inner = [];
  for (let k = 1; k <= 6; k++) { const t = k / 7; inner.push([0.137 + (0.112 - 0.137) * t, 0.24 + (0.012 - 0.24) * t]); }
  const prof = [[0.104, 0.002], [0.11, 0], [0.113, 0.006], [0.112, 0.016], [0.114, 0.02], [0.125, 0.112], [0.1285, 0.116], [0.126, 0.121],
    [0.139, 0.232], [0.1405, 0.236], [0.147, 0.24], [0.148, 0.246], [0.144, 0.25], [0.139, 0.246], [0.137, 0.24], ...inner, [0.112, 0.012]];
  const S = 40, geo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), S);
  const sp = [0];
  for (let j = 1; j < prof.length; j++) sp.push(sp[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  const p = geo.attributes.position, uv = geo.attributes.uv, np = prof.length;
  const dents = [[0.9, 0.15, 0.009], [3.6, 0.07, 0.006]]; // ángulo, altura, hondura
  for (let i = 0; i < p.count; i++) {
    const j = i % np, y = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i));
    uv.setY(i, sp[j] / sp[np - 1]); // v por longitud del perfil (si no, las paredes salen estiradas)
    let k = 0;
    for (const [da, dy, dd] of dents) {
      const dA = Math.atan2(Math.sin(a - da), Math.cos(a - da)) * 0.13, dY = y - dy;
      k += dd * Math.exp(-(dA * dA + dY * dY) / (2 * 0.028 * 0.028));
    }
    if (y > 0.022 && y < 0.228 && k > 0) { const r = Math.hypot(p.getX(i), p.getZ(i)), s = Math.max(0.5, 1 - k / r); p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); }
  }
  geo.computeVertexNormals();
  const nr = geo.attributes.normal, na = new THREE.Vector3(), nb = new THREE.Vector3();
  for (let j = 0; j < np; j++) { // la costura (columnas 0 y S, que coinciden) con la misma normal
    const a = j, b = S * np + j;
    na.fromBufferAttribute(nr, a).add(nb.fromBufferAttribute(nr, b)).normalize();
    nr.setXYZ(a, na.x, na.y, na.z);
    nr.setXYZ(b, na.x, na.y, na.z);
  }
  const outB = new THREE.CircleGeometry(0.104, S); // fondo por fuera (mira abajo)
  outB.rotateX(Math.PI / 2);
  outB.translate(0, 0.002, 0);
  const inB = new THREE.CircleGeometry(0.112, S); // fondo por dentro (mira arriba)
  inB.rotateX(-Math.PI / 2);
  inB.translate(0, 0.012, 0);
  const tex = galvanizedTexture(rnd);
  // zinc viejo: medio metal medio óxido, que recoge la luz de la vela
  const zinc = new THREE.MeshStandardMaterial({ name: 'bucketZinc', map: tex.map, roughnessMap: tex.rough, roughness: 1, metalness: 0.5, side: THREE.DoubleSide, userData: { noShadow: true } });
  g.add(mesh(mergeGeometries([geo, outB, inB]), zinc, 0, 0, 0));
  // orejetas remachadas y asa: medio óvalo de alambre girado 100° (caída por fuera)
  const ears = [];
  for (const s of [-1, 1]) { const e = new THREE.BoxGeometry(0.004, 0.03, 0.022); e.rotateZ(-s * 0.11); e.translate(s * 0.1405, 0.222, 0); ears.push(e); }
  g.add(mesh(mergeGeometries(ears.map(ni)), zinc, 0, 0, 0));
  const arc = [];
  for (let i = 0; i <= 16; i++) { const t = (i / 16) * Math.PI; arc.push(new THREE.Vector3(Math.cos(t) * 0.143, Math.sin(t) * 0.165, 0)); }
  const bail = new THREE.Group();
  bail.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 24, 0.0024, 5), zinc, 0, 0, 0));
  bail.add(mesh(new THREE.CylinderGeometry(0.0105, 0.0105, 0.075, 10), new THREE.MeshStandardMaterial({ name: 'bailGrip', color: 0x4a3626, roughness: 0.8, userData: { noShadow: true } }), 0, 0.165, 0, { rz: Math.PI / 2 }));
  bail.position.y = 0.226;
  bail.rotation.x = 1.75;
  g.add(bail);
  g.scale.set(1, 1, 0.97);
  return g;
}

// Ratonera: un arco en el azulejo roto (asoma el bizcocho y el yeso del canto), el hueco
// que se oscurece hacia dentro y migas en el suelo. Origen en la pared, cara hacia +Z.
export function mouseHole(seed = 29) {
  const rnd = mulberry32(seed), g = new THREE.Group();
  const arch = (k, n) => { // contorno: base recta y arco desigual (mordido)
    const s = new THREE.Shape(), pts = [];
    for (let i = 0; i <= 18; i++) {
      const a = Math.PI - (i / 18) * Math.PI, j = 1 + n * (rnd() - 0.5) + (i > 6 && i < 12 ? n * 0.6 : 0);
      pts.push(new THREE.Vector2(Math.cos(a) * 0.029 * k * j, 0.019 * k + Math.sin(a) * 0.029 * k * j));
    }
    s.moveTo(pts[0].x, 0);
    pts.forEach((p) => s.lineTo(p.x, p.y));
    s.lineTo(pts[pts.length - 1].x, 0);
    s.lineTo(pts[0].x, 0);
    return s;
  };
  const inner = arch(1, 0.12);
  // dentro: oscuro, con algo de polvo en el suelo del hueco
  const hc = makeCanvas(64, 64), hx = hc.getContext('2d');
  const hg = hx.createRadialGradient(32, 60, 4, 32, 40, 40);
  hg.addColorStop(0, '#000000'); hg.addColorStop(0.7, '#070504'); hg.addColorStop(1, '#2a1e15');
  hx.fillStyle = hg; hx.fillRect(0, 0, 64, 64);
  hx.fillStyle = 'rgba(70,58,44,0.8)'; hx.fillRect(0, 58, 64, 6);
  const holeGeo = new THREE.ShapeGeometry(inner, 6), hu = holeGeo.attributes.uv;
  for (let i = 0; i < hu.count; i++) hu.setXY(i, 0.5 + hu.getX(i) / 0.08, hu.getY(i) / 0.06);
  g.add(mesh(holeGeo, new THREE.MeshBasicMaterial({ name: 'mouseHole', map: canvasTexture(hc, { aniso: 1 }), userData: { noShadow: true } }), 0, 0, 0.0004, { cast: false }));
  // canto roto del azulejo alrededor: bizcocho claro, una raya de vidriado y mugre
  const ring = arch(1.22, 0.3);
  ring.holes.push(inner);
  const rc = makeCanvas(64, 64), rx = rc.getContext('2d');
  rx.fillStyle = '#9c8866'; rx.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 90; i++) { rx.fillStyle = rnd() < 0.5 ? 'rgba(90,72,52,0.5)' : 'rgba(220,206,180,0.5)'; rx.fillRect(rnd() * 64, rnd() * 64, 2, 2); }
  const ringGeo = new THREE.ShapeGeometry(ring, 6), ru = ringGeo.attributes.uv;
  for (let i = 0; i < ru.count; i++) ru.setXY(i, 0.5 + ru.getX(i) / 0.09, ru.getY(i) / 0.07);
  const crumbs = [];
  for (let i = 0; i < 9; i++) {
    const c = new THREE.IcosahedronGeometry(0.003 + rnd() * 0.004, 0);
    c.scale(1, 0.5 + rnd() * 0.3, 1);
    c.rotateY(rnd() * 6);
    c.translate((rnd() - 0.5) * 0.09, 0.0015, 0.01 + rnd() * 0.05);
    crumbs.push(c);
  }
  const body = mergeGeometries([ni(ringGeo), ...crumbs.map((c) => { const o = ni(c); const u = o.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5, 0.5); return o; })]);
  body.computeVertexNormals();
  g.add(mesh(body, new THREE.MeshStandardMaterial({ name: 'brokenTile', map: canvasTexture(rc, { aniso: 1 }), roughness: 0.9, userData: { noShadow: true } }), 0, 0, 0.0002, { cast: false }));
  return g;
}
