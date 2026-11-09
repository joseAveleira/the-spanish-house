// El candado del armero y su cadena (world/house/study.js decide quién lo golpea y cuándo).
//   · El candado: de latón macizo, de los de Eibar (la marca estampada), con su tapa de bocallave y
//     el arco de acero; unos 5 cm. Origen en el centro del cuerpo; el arco hacia +Y; la cara de la
//     marca hacia +Z.
//   · La cadena: de eslabón corto (alambre de 4 mm). Pasa por el guardamonte de la escopeta y por una
//     armella atornillada en el armero (eyeBolt, estática); el arco del candado coge dos eslabones
//     y lo que sobra cuelga a un lado.
//   · Se mueve de verdad (verlet, solo mientras algo la mueve): se mece si la tocas, si tiras de la
//     escopeta o si le das. A golpes el arco se va saliendo; al último salta: el candado cae al suelo
//     (rebota, gira y se queda tumbado donde caiga) y la cadena se escurre por el guardamonte y la
//     armella y cae hecha un montón.
//   · Sus sonidos: el golpe (una grabación del banco con el cuerpo del candado sintetizado encima),
//     los eslabones, el arco que salta y lo que cae (sintetizados con audio.buf, una vez).
//
//   chainedPadlock(R, opts) → lock (ver el return, al final)
//     opts: guard(out) → dónde pasa por el guardamonte (mundo; se mueve con la escopeta)
//           guardOn() → ¿sigue la escopeta en el armero? (si no, la cadena ya no choca con ella)
//           eye (Vector3: el centro de la anilla de la armella), wallZ (la pared del armero),
//           board { x0, x1, y0, y1, z } (la cara de la tabla), floorAt(x, z, maxY), audio, fxRef,
//           gains { hit, rattle } (el golpe y la cadena)
//   eyeBolt(R) → { group, ring } (ring: el centro de la anilla, en coordenadas de la pieza)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeCanvas, canvasTexture } from '../textures.js';
import { mulberry32 } from '../../lib/noise.js';
import { V3, _ni } from './common.js';

export const PADLOCK = {
  hx: 0.0235, hy: 0.0205, hz: 0.0085, // medio cuerpo (4,7 × 4,1 × 1,7 cm)
  rs: 0.0033, // radio del alambre del arco
  legX: 0.0138, // eje de cada pata del arco
  clear: 0.022, // luz del arco sobre el cuerpo
  hang: 0.054, // dónde quedan los eslabones que coge el arco (sobre el centro)
  mass: 0.25,
};
export const CHAIN = { rw: 0.0021, inL: 0.018, inW: 0.0085, mass: 0.012 };

const G = 9.8, STEP = 1 / 120, ITER = 10;
const _a = V3(0, 0, 0), _b = V3(0, 0, 0), _c = V3(0, 0, 0), _d = V3(0, 0, 0), _e = V3(0, 0, 0);
const _x = V3(0, 0, 0), _y = V3(0, 0, 0), _z = V3(0, 0, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _qw = new THREE.Quaternion();
const UP = V3(0, 1, 0), ZP = V3(0, 0, 1);

// ===================================================================================== materiales
function lockMats(R) {
  const M = R.mats;
  if (!M.padlockBrass) {
    const { color, rough } = brassCanvases();
    M.padlockBrass = new THREE.MeshStandardMaterial({ name: 'padlockBrass', map: canvasTexture(color, { aniso: 4 }), roughnessMap: canvasTexture(rough, { srgb: false, aniso: 4 }), roughness: 1, metalness: 0.78 }); // (latón con pátina: la capa de óxido no es metal)
    M.padlockSteel = new THREE.MeshStandardMaterial({ name: 'padlockSteel', color: 0x5f5c57, roughness: 0.38, metalness: 0.95 });
    // la cadena: el color va en cada eslabón (instanceColor: unos más oxidados que otros)
    M.chainIron = new THREE.MeshStandardMaterial({ name: 'chainIron', color: 0xffffff, roughness: 0.58, metalness: 0.72 });
  }
  M.rustIron = M.rustIron || new THREE.MeshStandardMaterial({ name: 'rustIron', color: 0x3b2c22, roughness: 0.72, metalness: 0.65 });
  return { brass: M.padlockBrass, steel: M.padlockSteel, chain: M.chainIron, rust: M.rustIron };
}

// El latón: 512 × 256 (a la izquierda la cara de la marca, a la derecha la de atrás). Pátina oscura en
// los bordes y a manchas, lo de en medio sobado y brillante, rayas, la marca estampada y la bocallave
function brassCanvases() {
  const W = 512, H = 256;
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const rnd = mulberry32(1951);
  for (const side of [0, 1]) {
    const ox = side * 256;
    x.save();
    x.beginPath(); x.rect(ox, 0, 256, 256); x.clip();
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#ad8a43'); g.addColorStop(0.55, '#9d7a33'); g.addColorStop(1, '#80612a');
    x.fillStyle = g; x.fillRect(ox, 0, 256, 256);
    // lo sobado: más claro arriba y en medio
    const pg = x.createRadialGradient(ox + 128, 96, 10, ox + 128, 110, 120);
    pg.addColorStop(0, 'rgba(226,192,110,0.55)'); pg.addColorStop(1, 'rgba(226,192,110,0)');
    x.fillStyle = pg; x.fillRect(ox, 0, 256, 256);
    // pátina a manchas (marrón oliva; algún verdete)
    for (let i = 0; i < 90; i++) {
      const px = ox + rnd() * 256, py = rnd() * 256, r = 6 + rnd() * 34;
      const edge = Math.min(px - ox, ox + 256 - px, py, 256 - py) < 50;
      x.globalAlpha = (edge ? 0.12 : 0.05) + rnd() * 0.1;
      x.fillStyle = rnd() < 0.12 ? '#4b5a33' : rnd() < 0.5 ? '#3f321b' : '#5a4422';
      x.beginPath(); x.ellipse(px, py, r, r * (0.5 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2); x.fill();
    }
    x.globalAlpha = 1;
    // la mugre de los cantos (lo que no se soba)
    for (let k = 0; k < 7; k++) {
      x.strokeStyle = `rgba(36,27,12,${0.42 - k * 0.055})`;
      x.lineWidth = 4 + k * 5;
      x.strokeRect(ox + 1, 1, 254, 254);
    }
    // rayas finas de llaves y manos
    for (let i = 0; i < 70; i++) {
      const px = ox + 20 + rnd() * 216, py = 20 + rnd() * 216, a = rnd() * Math.PI, l = 4 + rnd() * 26;
      x.strokeStyle = rnd() < 0.7 ? `rgba(232,204,140,${0.12 + rnd() * 0.22})` : `rgba(40,30,14,${0.2 + rnd() * 0.2})`;
      x.lineWidth = 0.6 + rnd() * 0.7;
      x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
    }
    // golpecitos (abolladuras pequeñas)
    for (let i = 0; i < 14; i++) {
      const px = ox + 24 + rnd() * 208, py = 24 + rnd() * 208, r = 1.5 + rnd() * 3;
      x.fillStyle = 'rgba(48,36,16,0.45)'; x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(236,210,150,0.35)'; x.beginPath(); x.arc(px - 0.6, py + r * 0.6, r * 0.6, 0, Math.PI); x.fill();
    }
    // dos remaches arriba
    for (const rx of [44, 212]) {
      const rg = x.createRadialGradient(ox + rx - 2, 42, 1, ox + rx, 44, 9);
      rg.addColorStop(0, '#e9cf8c'); rg.addColorStop(0.5, '#a48140'); rg.addColorStop(1, 'rgba(52,38,16,0.9)');
      x.fillStyle = rg; x.beginPath(); x.arc(ox + rx, 44, 8, 0, Math.PI * 2); x.fill();
    }
    if (side === 0) {
      // la marca estampada (hundida: oscura, con un filo de luz debajo)
      const stamp = (txt, y, size, a = 0.85) => {
        x.font = `bold ${size}px Georgia, 'Times New Roman', serif`;
        x.textAlign = 'center';
        x.fillStyle = `rgba(236,208,140,${a * 0.4})`; x.fillText(txt, ox + 128, y + 1.5);
        x.fillStyle = `rgba(46,34,14,${a})`; x.fillText(txt, ox + 128, y);
      };
      x.strokeStyle = 'rgba(46,34,14,0.55)'; x.lineWidth = 2;
      x.beginPath(); x.ellipse(ox + 128, 84, 62, 30, 0, 0, Math.PI * 2); x.stroke();
      stamp('EIBAR', 94, 30);
      stamp('Nº 50', 132, 17, 0.7);
      // la bocallave: ojo y ranura, con el canto gastado y brillante y su sombra de mugre
      const kx = ox + 128, ky = 186;
      x.fillStyle = 'rgba(30,22,10,0.55)'; x.beginPath(); x.arc(kx, ky, 17, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(226,196,128,0.6)';
      x.beginPath(); x.arc(kx, ky + 1.5, 11, 0, Math.PI * 2); x.moveTo(kx - 6.5, ky + 1.5); x.lineTo(kx - 9, ky + 33.5); x.lineTo(kx + 9, ky + 33.5); x.lineTo(kx + 6.5, ky + 1.5); x.fill();
      x.fillStyle = '#0a0705';
      x.beginPath(); x.arc(kx, ky, 10, 0, Math.PI * 2); x.moveTo(kx - 5.5, ky); x.lineTo(kx - 8, ky + 31); x.lineTo(kx + 8, ky + 31); x.lineTo(kx + 5.5, ky); x.fill();
    } else {
      x.font = 'bold 16px Georgia, serif'; x.textAlign = 'center';
      x.fillStyle = 'rgba(46,34,14,0.6)'; x.fillText('17', ox + 128, 210);
    }
    x.restore();
  }
  // la rugosidad sale del propio color: lo oscuro (pátina, mugre) es más áspero; lo sobado, liso
  const r = makeCanvas(W, H), rx = r.getContext('2d');
  const src = x.getImageData(0, 0, W, H).data, img = rx.createImageData(W, H), d = img.data;
  for (let i = 0; i < src.length; i += 4) {
    const lum = (src[i] * 0.3 + src[i + 1] * 0.55 + src[i + 2] * 0.15) / 255;
    const v = Math.round(255 * THREE.MathUtils.clamp(1.02 - lum * 1.15, 0.24, 0.92));
    d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
  }
  rx.putImageData(img, 0, 0);
  return { color: c, rough: r };
}

// ===================================================================================== piezas
// rectángulo de esquinas redondeadas (las de abajo, más: como los candados de latón de antes)
function bodyShape(hx, hy, rt, rb) {
  const s = new THREE.Shape();
  s.moveTo(-hx + rb, -hy);
  s.lineTo(hx - rb, -hy); s.quadraticCurveTo(hx, -hy, hx, -hy + rb);
  s.lineTo(hx, hy - rt); s.quadraticCurveTo(hx, hy, hx - rt, hy);
  s.lineTo(-hx + rt, hy); s.quadraticCurveTo(-hx, hy, -hx, hy - rt);
  s.lineTo(-hx, -hy + rb); s.quadraticCurveTo(-hx, -hy, -hx + rb, -hy);
  return s;
}

let _geo = null;
function padlockGeometry() {
  if (_geo) return _geo;
  const { hx, hy, hz, rs, legX, clear } = PADLOCK;
  const bev = 0.0016;
  const body = new THREE.ExtrudeGeometry(bodyShape(hx - bev, hy - bev, 0.004, 0.011), { depth: 2 * (hz - bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 5 });
  body.translate(0, 0, -(hz - bev));
  // UV: la cara de delante en la mitad izquierda de la textura, la de atrás (en espejo) en la derecha;
  // cantos y biseles toman el borde de la de delante
  const p = body.attributes.position, n = body.attributes.normal, uv = body.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const u = (p.getX(i) + hx) / (2 * hx), v = (p.getY(i) + hy) / (2 * hy);
    uv.setXY(i, n.getZ(i) < -0.6 ? 0.5 + 0.5 * (1 - u) : 0.5 * u, v);
  }
  // la tapa de la bocallave: una paleta de chapa girada a un lado, con su remache
  const fs = new THREE.Shape();
  fs.absarc(0, 0, 0.0042, 0, Math.PI * 2, false);
  const flapTip = new THREE.Shape();
  flapTip.moveTo(-0.0034, -0.002); flapTip.lineTo(-0.0024, -0.0105); flapTip.quadraticCurveTo(0, -0.0128, 0.0024, -0.0105); flapTip.lineTo(0.0034, -0.002); flapTip.lineTo(-0.0034, -0.002);
  const flap = mergeGeometries([fs, flapTip].map((s) => _ni(new THREE.ExtrudeGeometry(s, { depth: 0.0007, bevelEnabled: false, curveSegments: 10 }))));
  flap.rotateZ(0.62); // apartada: se ve media bocallave
  flap.translate(0.0008, -0.0026, hz);
  const rivet = new THREE.SphereGeometry(0.0013, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  rivet.rotateX(Math.PI / 2);
  rivet.translate(0.0008, -0.0026, hz + 0.0007);
  // (la tapa y su remache, de un solo latón: el de lo sobado de la textura)
  const flatUV = (g) => { const o = _ni(g), uv = new Float32Array(o.attributes.position.count * 2); for (let i = 0; i < uv.length; i += 2) { uv[i] = 0.25; uv[i + 1] = 0.62; } o.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return o; };
  const brassBits = mergeGeometries([flatUV(flap), flatUV(rivet)]);
  // el arco: en coordenadas de su eje (la pata larga, en x = 0); la otra entra en el cuerpo
  const yArc = hy + clear - legX, top = hy;
  const pts = [V3(0, top - 0.012, 0), V3(0, yArc, 0)];
  for (let k = 1; k < 12; k++) { const a = Math.PI - (k / 12) * Math.PI; pts.push(V3(legX + Math.cos(a) * legX, yArc + Math.sin(a) * legX, 0)); }
  pts.push(V3(2 * legX, yArc, 0), V3(2 * legX, top - 0.004, 0));
  const path = new THREE.CurvePath();
  for (let i = 0; i < pts.length - 1; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
  const tube = new THREE.TubeGeometry(path, 40, rs, 8, false);
  const toe = new THREE.SphereGeometry(rs, 8, 4, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); // la punta, cerrada
  toe.translate(2 * legX, top - 0.004, 0);
  const shackle = mergeGeometries([tube, toe].map(_ni));
  _geo = { body: _ni(body), brassBits, shackle, toeLocal: V3(2 * legX, top - 0.004, 0), topLocal: V3(legX, yArc + legX + rs, 0) };
  return _geo;
}

// un eslabón: tubo cerrado sobre un óvalo (dos rectas y dos medias vueltas); largo en Y, ancho en X
let _linkGeo = null;
function linkGeometry() {
  if (_linkGeo) return _linkGeo;
  const { rw, inL, inW } = CHAIN;
  const rc = inW / 2 + rw, h = (inL - inW) / 2, nArc = 6, nRad = 6;
  const ring = []; // [x, y, nx, ny]
  ring.push([rc, -h, 1, 0], [rc, h, 1, 0]);
  for (let k = 1; k < nArc; k++) { const a = (k / nArc) * Math.PI; ring.push([rc * Math.cos(a), h + rc * Math.sin(a), Math.cos(a), Math.sin(a)]); }
  ring.push([-rc, h, -1, 0], [-rc, -h, -1, 0]);
  for (let k = 1; k < nArc; k++) { const a = Math.PI + (k / nArc) * Math.PI; ring.push([rc * Math.cos(a), -h + rc * Math.sin(a), Math.cos(a), Math.sin(a)]); }
  const pos = [], nor = [], uv = [], idx = [], M = ring.length;
  ring.forEach(([cx, cy, nx, ny], m) => {
    for (let j = 0; j < nRad; j++) {
      const f = (j / nRad) * Math.PI * 2, cf = Math.cos(f), sf = Math.sin(f);
      pos.push(cx + nx * rw * cf, cy + ny * rw * cf, rw * sf);
      nor.push(nx * cf, ny * cf, sf);
      uv.push(m / M, j / nRad);
    }
  });
  for (let m = 0; m < M; m++) {
    const m2 = (m + 1) % M;
    for (let j = 0; j < nRad; j++) {
      const j2 = (j + 1) % nRad, a = m * nRad + j, b = m2 * nRad + j, c = m2 * nRad + j2, d = m * nRad + j2;
      idx.push(a, b, d, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  _linkGeo = g;
  return g;
}

// La armella: tornillo con anilla, atornillado en la tabla del armero (la anilla, tumbada: la cadena
// pasa por ella de arriba abajo). Origen en la cara de la tabla; sale hacia +Z
export function eyeBolt(R) {
  const M = lockMats(R);
  const re = 0.0072, rt = 0.0021, len = 0.009;
  const ring = new THREE.TorusGeometry(re, rt, 6, 18);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, 0, len + re);
  const shank = new THREE.CylinderGeometry(0.0021, 0.0024, len + 0.002, 8);
  shank.rotateX(Math.PI / 2);
  shank.translate(0, 0, (len + 0.002) / 2);
  const collar = new THREE.CylinderGeometry(0.0034, 0.0034, 0.0016, 10);
  collar.rotateX(Math.PI / 2);
  collar.translate(0, 0, 0.0008);
  const geo = mergeGeometries([ring, shank, collar].map(_ni));
  const m = new THREE.Mesh(geo, M.rust);
  m.castShadow = false;
  m.receiveShadow = true;
  const g = new THREE.Group();
  g.name = 'eyeBolt';
  g.add(m);
  return { group: g, ring: V3(0, 0, len + re), radius: re - rt };
}

// ===================================================================================== sonidos
function lockSounds(audio) {
  let B = null;
  const make = () => {
    const r = mulberry32(4407);
    // seno amortiguado y chasquido de ruido
    const md = (d, sr, t0, f, a, tau) => {
      const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 7 * sr)), w = (2 * Math.PI * f) / sr, k = Math.exp(-1 / (tau * sr));
      let env = a;
      for (let i = 0; i < n; i++) { d[s + i] += env * Math.sin(w * i); env *= k; }
    };
    const nz = (d, sr, t0, a, tau) => {
      const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 6 * sr)), k = Math.exp(-1 / (tau * sr));
      let env = a, prev = 0;
      for (let i = 0; i < n; i++) { const w = r() * 2 - 1; d[s + i] += (w - prev) * env; prev = w; env *= k; } // (derivado: sin graves)
    };
    const link = (d, sr, t, a) => { // un eslabón contra otro: tin seco y agudo
      nz(d, sr, t, a * 0.3, 0.0004);
      md(d, sr, t, 2700 + r() * 2300, a, 0.0035 + r() * 0.004);
      md(d, sr, t, 5600 + r() * 2600, a * 0.55, 0.0025 + r() * 0.002);
      if (r() < 0.35) md(d, sr, t, 1500 + r() * 900, a * 0.35, 0.012);
    };
    const jingle = (d, sr, t0, dur, n, a) => {
      for (let i = 0; i < n; i++) { const u = Math.pow(r(), 1.6); link(d, sr, t0 + u * dur, a * (0.35 + 0.65 * r()) * Math.pow(1 - u, 0.6)); }
    };
    B = {
      // el golpe de la llave en el candado: latón macizo (agudo y corto) + la tabla del armero + la cadena
      clank: [1, 0.95, 1.06].map((s) => audio.buf(0.55, (d, sr) => {
        nz(d, sr, 0, 0.6, 0.0007);
        for (const [f, a, tau] of [[1380, 1, 0.05], [2240, 0.85, 0.042], [3310, 0.6, 0.033], [4720, 0.42, 0.024], [6480, 0.28, 0.016], [8650, 0.14, 0.011]]) md(d, sr, 0.0005, f * s * (0.98 + r() * 0.04), a, tau);
        md(d, sr, 0, 190, 0.45, 0.025); md(d, sr, 0, 420, 0.25, 0.03);
        jingle(d, sr, 0.03, 0.32, 9, 0.22);
      })),
      // la cadena que tintinea (corta, media, larga: al tirar, al mecerse, al escurrirse)
      rattle: [0.22, 0.42, 0.9].map((dur, v) => audio.buf(dur + 0.08, (d, sr) => jingle(d, sr, 0.004, dur, [8, 13, 30][v], 0.8))),
      // un eslabón que da en el suelo
      clink: [0, 1, 2, 3].map(() => audio.buf(0.09, (d, sr) => { link(d, sr, 0.002, 1); if (r() < 0.6) link(d, sr, 0.012 + r() * 0.02, 0.5); md(d, sr, 0.002, 1150 + r() * 400, 0.25, 0.008); })),
      // el candado contra la baldosa
      thunk: [0, 1].map(() => audio.buf(0.4, (d, sr) => {
        nz(d, sr, 0, 0.5, 0.0009);
        for (const [f, a, tau] of [[760, 0.8, 0.05], [1530, 0.6, 0.045], [2710, 0.5, 0.035], [4100, 0.3, 0.02]]) md(d, sr, 0.0005, f * (0.95 + r() * 0.1), a, tau);
        md(d, sr, 0, 300, 0.6, 0.02); md(d, sr, 0, 520, 0.3, 0.018);
      })),
      // el arco que salta: chasquido del muelle y un zumbido corto del acero
      snap: audio.buf(0.35, (d, sr) => {
        nz(d, sr, 0, 0.7, 0.0005);
        md(d, sr, 0, 3500, 0.8, 0.008); md(d, sr, 0, 5200, 0.6, 0.006);
        md(d, sr, 0.004, 980, 0.5, 0.07); md(d, sr, 0.004, 1960, 0.3, 0.045); md(d, sr, 0.004, 2950, 0.18, 0.03);
      }),
    };
  };
  const ok = () => { if (!audio?.started || !audio.buf) return false; if (!B) make(); return true; };
  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const play = (buf, pos, gain, rate = 1, when = 0) => audio.play(buf, pos, { gain, rate: rate * (0.96 + Math.random() * 0.08), ref: 0.6, roll: 1.3, when, cat: 'wrench' });
  return {
    prepare() { ok(); }, // (hace los sonidos ya, si el audio está en marcha)
    clank(pos, k = 1, gain = 0.75) {
      if (!ok()) return;
      play(pick(B.clank), pos, gain * (0.55 + 0.45 * k));
      audio.samples?.play('gun_dry', pos, { gain: 0.32 * k, rate: 0.7 + Math.random() * 0.08, ref: 0.6, cat: 'wrench' });
    },
    rattle(pos, k = 1, len = 0, gain = 0.4, when = 0) { if (ok()) play(B.rattle[len], pos, gain * k, 0.95, when); },
    clink(pos, k = 1) { if (ok()) play(pick(B.clink), pos, 0.12 + 0.2 * k, 1); },
    thunk(pos, k = 1, first = false) {
      if (!ok()) return;
      if (first && audio.samples?.play('wrench_tile', pos, { gain: 0.25 + 0.35 * k, rate: 1.22, ref: 0.8, cat: 'wrench' })) { play(pick(B.thunk), pos, 0.25 * k); return; }
      play(pick(B.thunk), pos, 0.2 + 0.5 * k, 1.05);
    },
    snap(pos) {
      if (!ok()) return;
      play(B.snap, pos, 0.7);
      audio.samples?.play('gun_cock', pos, { gain: 0.55, rate: 0.85, ref: 0.6, cat: 'wrench' });
    },
  };
}

// ===================================================================================== el conjunto
export function chainedPadlock(R, { guard, guardOn = () => true, eye, wallZ, board, floorAt = () => 0, audio = null, fxRef = null, gains = {} } = {}) {
  const M = lockMats(R), geo = padlockGeometry(), P_ = PADLOCK, C_ = CHAIN;
  const sfx = lockSounds(audio);
  const gHit = gains.hit ?? 0.75, gRat = gains.rattle ?? 0.4;
  const group = new THREE.Group();
  group.name = 'padlock-chain';
  group.userData.dynamic = true;
  // ---- el candado (su grupo sigue al cuerpo: colgado o cayendo)
  const lockG = new THREE.Group();
  lockG.name = 'padlock';
  const bodyM = new THREE.Mesh(geo.body, M.brass);
  const bitsM = new THREE.Mesh(geo.brassBits, M.brass);
  const shackle = new THREE.Group();
  shackle.position.set(-P_.legX, 0, 0); // (su eje: la pata larga)
  const shackleM = new THREE.Mesh(geo.shackle, M.steel);
  shackle.add(shackleM);
  lockG.add(bodyM, bitsM, shackle);
  lockG.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  group.add(lockG);

  // ---- la cadena: por dónde va al principio (luego se descuelga sola un rato y queda en reposo)
  const G0 = guard(V3(0, 0, 0)).clone(), E = eye.clone();
  const S0 = V3(G0.x + 0.016, E.y - 0.05, G0.z - 0.004); // donde el arco coge los dos eslabones
  const loop = [
    S0, V3(G0.x - 0.004, S0.y + 0.03, G0.z + 0.016), V3(G0.x - 0.006, G0.y - 0.022, G0.z + 0.02), V3(G0.x - 0.004, G0.y - 0.005, G0.z + 0.013),
    G0, V3(G0.x + 0.003, G0.y - 0.002, G0.z - 0.013), V3(G0.x + 0.013, G0.y - 0.012, E.z + 0.006), V3(E.x - 0.006, E.y + 0.015, E.z + 0.001),
    E, V3(E.x, E.y - 0.014, E.z + 0.002), V3(E.x - 0.008, S0.y + 0.022, (E.z + S0.z) / 2), S0.clone().add(V3(0.004, 0, -0.002)),
  ];
  // muestreo a paso de eslabón (y en qué índice pasa por el guardamonte y por la armella)
  const pitch = C_.inL;
  const centers = [], marks = { G: 0, E: 0 };
  {
    let acc = 0, need = 0;
    for (let i = 0; i < loop.length - 1; i++) {
      const a = loop[i], b = loop[i + 1], L = a.distanceTo(b);
      if (b === G0) marks.G = (acc + L) / pitch;
      if (b === E) marks.E = (acc + L) / pitch;
      while (need <= acc + L) { centers.push(a.clone().lerp(b, (need - acc) / L)); need += pitch; }
      acc += L;
    }
  }
  const stub = 1; // un eslabón suelto antes del arco
  const ia = stub, ib = stub + centers.length - 1;
  const tailN = 8; // (lo que sobra: cuelga por detrás del candado y asoma por debajo)
  const pts = [S0.clone().add(V3(-0.004, -0.014, 0.003)), ...centers];
  for (let k = 1; k <= tailN; k++) pts.push(S0.clone().add(V3(0.01 + 0.016 * Math.min(1, k / 2), -k * pitch * 0.95, -0.002 + 0.002 * Math.sin(k))));
  const n = pts.length;
  const links = new THREE.InstancedMesh(linkGeometry(), M.chain, n);
  links.name = 'chain';
  links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  links.frustumCulled = false; // (se mueve: su esfera de la carga no vale)
  links.castShadow = false;
  links.receiveShadow = true;
  {
    const rnd = mulberry32(83), col = new THREE.Color(), a = new THREE.Color(0x4c4843), b = new THREE.Color(0x5a3d29);
    for (let i = 0; i < n; i++) { col.copy(a).lerp(b, Math.pow(rnd(), 1.5)).multiplyScalar(0.82 + rnd() * 0.3); links.setColorAt(i, col); }
  }
  group.add(links);

  // ---- partículas: los eslabones y, al final, el arco (S) y el centro del candado (B)
  const NP = n + 2, iS = n, iB = n + 1;
  const p = [], o = [], w = new Float32Array(NP);
  for (let i = 0; i < n; i++) { p.push(pts[i].clone()); o.push(pts[i].clone()); w[i] = 1 / C_.mass; }
  p.push(S0.clone(), S0.clone().add(V3(0, -P_.hang, 0)));
  o.push(p[iS].clone(), p[iB].clone());
  w[iS] = 1 / 0.04; w[iB] = 1 / P_.mass;
  const norms = []; for (let i = 0; i < n; i++) norms.push(V3(1, 0, 0));
  const rings = [
    { c: G0.clone(), r: 0.006, s: marks.G + stub, mode: 'fixed' }, // el guardamonte
    { c: E.clone(), r: 0.0045, s: marks.E + stub, mode: 'fixed' }, // la armella
  ];
  const st = {
    chained: true, hanging: true, awake: true, sleepT: 0, downT: 0, vavg: 0, damage: 0, yaw: 0, yawV: 0,
    shackleK: 0, open: 0, openT: -1, clinkCool: 0, impact: 0, hitDir: V3(0, 0, 1),
  };
  const rb = { c: V3(0, 0, 0), v: V3(0, 0, 0), q: new THREE.Quaternion(), w: V3(0, 0, 0), on: false, rest: false, still: 0, touch: 1, hits: 0, cool: 0, refC: V3(0, 0, 0), refQ: new THREE.Quaternion() };
  const IB = V3(12 / (P_.mass * (4 * P_.hy * P_.hy + 4 * P_.hz * P_.hz)), 12 / (P_.mass * (4 * P_.hx * P_.hx + 4 * P_.hz * P_.hz)), 12 / (P_.mass * (4 * P_.hx * P_.hx + 4 * P_.hy * P_.hy)));
  const corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) corners.push(V3(sx * (sy < 0 ? P_.hx - 0.006 : P_.hx), sy * P_.hy, sz * P_.hz));
  const shacklePts = [V3(0, 0, 0), V3(0, 0, 0)]; // (la punta y lo alto del arco, en el candado)
  const lockQ = new THREE.Quaternion(), lockUp = V3(0, 1, 0);

  // orientación del candado colgado: hacia arriba, del cuerpo al arco; de cara, +Z girado yaw
  function hangFrame() {
    lockUp.subVectors(p[iS], p[iB]).normalize();
    _z.set(Math.sin(st.yaw), 0, Math.cos(st.yaw));
    _z.addScaledVector(lockUp, -_z.dot(lockUp)).normalize();
    _x.crossVectors(lockUp, _z);
    _m.makeBasis(_x, lockUp, _z);
    lockQ.setFromRotationMatrix(_m);
  }

  // ------------------------------------------------------------------------- restricciones
  function linkPair(i, j, len, min) {
    const a = p[i], b = p[j];
    _d.subVectors(b, a);
    const L = _d.length();
    if (L < 1e-9) return;
    const target = L > len ? len : L < min ? min : -1;
    if (target < 0) return;
    const k = (L - target) / (L * (w[i] + w[j]));
    a.addScaledVector(_d, k * w[i]);
    b.addScaledVector(_d, -k * w[j]);
  }
  // mover el punto s de la cadena (entre dos eslabones) hacia c hasta quedar a r o menos
  function pinAt(s, c, r, slide) {
    const i = Math.min(n - 2, Math.max(0, Math.floor(s))), f = s - i, a = p[i], b = p[i + 1];
    _a.copy(a).lerp(b, f);
    _d.subVectors(c, _a);
    if (slide) { _e.subVectors(b, a).normalize(); _d.addScaledVector(_e, -_d.dot(_e)); }
    const L = _d.length();
    if (L <= r) return;
    _d.multiplyScalar((L - r) / L);
    const wi = w[i] * (1 - f), wj = w[i + 1] * f, k = 1 / Math.max(1e-6, wi * (1 - f) + wj * f);
    a.addScaledVector(_d, k * wi);
    b.addScaledVector(_d, k * wj);
  }
  // por dónde va la cadena por un anillo que la deja correr: el punto más cercano junto al de antes (una
  // vez por paso y poco a poco: si no, salta al otro ramal, que pasa muy cerca)
  function slideParam(ring) {
    const i0 = Math.max(0, Math.floor(ring.s) - 1), i1 = Math.min(n - 2, Math.floor(ring.s) + 1);
    let best = Infinity, bs = ring.s, raw = 0;
    for (let i = i0; i <= i1; i++) {
      _e.subVectors(p[i + 1], p[i]);
      const L2 = Math.max(1e-10, _e.lengthSq());
      const t0 = _d.subVectors(ring.c, p[i]).dot(_e) / L2, t = THREE.MathUtils.clamp(t0, 0, 1);
      _a.copy(p[i]).addScaledVector(_e, t);
      const dd = _a.distanceToSquared(ring.c);
      if (dd < best) { best = dd; bs = i + t; raw = i === 0 && t0 < 0 ? t0 : i === n - 2 && t0 > 1 ? t0 - 1 : 0; }
    }
    ring.s = THREE.MathUtils.clamp(bs, ring.s - 0.6, ring.s + 0.6);
    // la punta de la cadena ya ha pasado del todo: se sale del anillo
    if (Math.abs(raw) * pitch > C_.rw * 2) ring.mode = 'off';
  }
  function boxOut(i, c, q) { // fuera del cuerpo del candado
    _a.subVectors(p[i], c).applyQuaternion(_qi.copy(q).invert());
    const ex = P_.hx + C_.rw, ey = P_.hy + C_.rw, ez = P_.hz + C_.rw;
    if (Math.abs(_a.x) >= ex || Math.abs(_a.y) >= ey || Math.abs(_a.z) >= ez) return;
    const dx = ex - Math.abs(_a.x), dy = ey - Math.abs(_a.y), dz = ez - Math.abs(_a.z);
    if (dz <= dx && dz <= dy) _a.z = Math.sign(_a.z || 1) * ez; else if (dx <= dy) _a.x = Math.sign(_a.x || 1) * ex; else _a.y = Math.sign(_a.y || 1) * ey;
    p[i].copy(_a.applyQuaternion(q).add(c));
  }
  function collide(i, gOn, gc) {
    const q = p[i], rw = C_.rw;
    if (q.z < wallZ + rw) q.z = wallZ + rw;
    if (q.x > board.x0 - rw && q.x < board.x1 + rw && q.y > board.y0 - rw && q.y < board.y1 + rw && q.z < board.z + rw) q.z = board.z + rw;
    if (gOn && Math.abs(q.x - gc.x) < 0.045 && Math.abs(q.z - gc.z) < 0.028 && q.y > gc.y + 0.006) q.y = gc.y + 0.006; // (bajo la báscula)
    const fl = floorAt(q.x, q.z, q.y + 0.05) + rw + 0.0006;
    if (q.y < fl) q.y = fl;
  }

  function step(h) {
    const gOn = guardOn();
    if (rings[0].mode !== 'off') guard(rings[0].c);
    // verlet (el candado, mientras cuelga; después va por su cuenta)
    const last = st.hanging ? NP : n;
    for (let i = 0; i < last; i++) {
      const q = p[i], r = o[i];
      _d.subVectors(q, r).multiplyScalar(0.99);
      r.copy(q);
      q.add(_d);
      q.y -= G * h * h;
    }
    const cq = st.hanging ? lockQ : rb.q, cc = st.hanging ? p[iB] : rb.c;
    for (const R2 of rings) if (R2.mode === 'slide') slideParam(R2);
    for (let it = 0; it < ITER; it++) {
      for (let i = 0; i < n - 1; i++) linkPair(i, i + 1, pitch, pitch * 0.78);
      if (st.hanging) {
        if (st.chained) { linkPair(iS, ia, 0.0095, 0); linkPair(iS, ib, 0.0095, 0); }
        linkPair(iS, iB, P_.hang, P_.hang);
        const pb = p[iB];
        if (pb.z < wallZ + P_.hz + 0.003) pb.z = wallZ + P_.hz + 0.003;
      }
      for (const R2 of rings) if (R2.mode !== 'off') pinAt(R2.s, R2.c, R2.r, R2.mode === 'slide');
      for (let i = 0; i < n; i++) {
        if ((i !== ia && i !== ib) || !st.chained) boxOut(i, cc, cq);
        collide(i, gOn && rings[0].mode !== 'off', rings[0].c);
      }
    }
    // rozamiento con el suelo; lo que se mueve; los eslabones que dan en el suelo (suenan)
    let vmax = 0, vsum = 0, hitV = 0, hitAt = -1;
    for (let i = 0; i < (st.hanging ? NP : n); i++) {
      const q = p[i], r = o[i];
      if (i < n) {
        const fl = floorAt(q.x, q.z, q.y + 0.05) + C_.rw + 0.0012;
        if (q.y <= fl) {
          const vy = (r.y - q.y) / h; // (lo que bajaba)
          if (vy > hitV) { hitV = vy; hitAt = i; }
          r.x = q.x - (q.x - r.x) * 0.55;
          r.z = q.z - (q.z - r.z) * 0.55;
          if ((q.x - r.x) ** 2 + (q.z - r.z) ** 2 < (0.04 * h) ** 2) { r.x = q.x; r.z = q.z; } // (despacio: se queda)
        }
      }
      const dd = q.distanceToSquared(r);
      vmax = Math.max(vmax, dd);
      if (i < n) vsum += Math.sqrt(dd);
    }
    st.vavg = vsum / n / h;
    if (hitV > 0.45 && st.clinkCool <= 0) { sfx.clink(p[hitAt], Math.min(1, hitV / 2.5)); st.clinkCool = 0.045 + Math.random() * 0.04; }
    return Math.sqrt(vmax) / h;
  }

  // ------------------------------------------------------------------------- el candado suelto
  function invI(out, v) { // I⁻¹ del candado, en el mundo
    return out.copy(v).applyQuaternion(_qi.copy(rb.q).invert()).multiply(IB).applyQuaternion(rb.q);
  }
  function contact(r, nrm, pen) {
    _b.crossVectors(rb.w, r).add(rb.v);
    const vn = _b.dot(nrm);
    if (vn < 0) {
      _c.crossVectors(r, nrm); invI(_d, _c); _e.crossVectors(_d, r);
      const k = 1 / P_.mass + nrm.dot(_e);
      const j = (-(1 + (vn < -0.5 ? 0.32 : 0)) * vn) / k;
      rb.v.addScaledVector(nrm, j / P_.mass);
      _c.crossVectors(r, nrm).multiplyScalar(j); invI(_d, _c); rb.w.add(_d);
      // rozamiento
      _b.crossVectors(rb.w, r).add(rb.v);
      _a.copy(_b).addScaledVector(nrm, -_b.dot(nrm));
      const vt = _a.length();
      if (vt > 1e-5) {
        _a.divideScalar(vt);
        _c.crossVectors(r, _a); invI(_d, _c); _e.crossVectors(_d, r);
        const jt = Math.min(0.5 * j, vt / (1 / P_.mass + _a.dot(_e)));
        rb.v.addScaledVector(_a, -jt / P_.mass);
        _c.crossVectors(r, _a).multiplyScalar(-jt); invI(_d, _c); rb.w.add(_d);
      }
      st.impact = Math.max(st.impact, -vn);
    }
    if (pen > 0) rb.c.addScaledVector(nrm, pen * 0.85);
  }
  function rbStep(h) {
    rb.v.y -= G * h;
    rb.c.addScaledVector(rb.v, h);
    _qw.set(rb.w.x, rb.w.y, rb.w.z, 0).multiply(rb.q);
    rb.q.set(rb.q.x + 0.5 * h * _qw.x, rb.q.y + 0.5 * h * _qw.y, rb.q.z + 0.5 * h * _qw.z, rb.q.w + 0.5 * h * _qw.w).normalize();
    // lo que puede tocar: las esquinas del cuerpo, la punta y lo alto del arco
    shackle.updateMatrix();
    shacklePts[0].copy(geo.toeLocal).applyMatrix4(shackle.matrix);
    shacklePts[1].copy(geo.topLocal).applyMatrix4(shackle.matrix);
    let touching = false;
    for (let k = 0; k < corners.length + 2; k++) {
      const lp = k < corners.length ? corners[k] : shacklePts[k - corners.length];
      _y.copy(lp).applyQuaternion(rb.q);
      _x.copy(rb.c).add(_y);
      const fl = floorAt(_x.x, _x.z, _x.y + 0.05);
      if (_x.y < fl) { touching = true; contact(_y, UP, fl - _x.y); }
      if (_x.z < wallZ) contact(_y, ZP, wallZ - _x.z);
    }
    rb.touch = touching ? 0 : rb.touch + h;
    if (rb.touch < 0.05) { // (en el suelo, o casi: un rebote de nada no cuenta)
      rb.w.multiplyScalar(Math.exp(-h * 3)); rb.v.x *= Math.exp(-h * 3); rb.v.z *= Math.exp(-h * 3);
      // ya casi quieto: el rozamiento lo para del todo (sin resbalar ni girar a paso de tortuga)
      if (rb.v.lengthSq() < 0.15 * 0.15 && rb.w.lengthSq() < 2 * 2) { rb.v.x *= Math.exp(-h * 10); rb.v.z *= Math.exp(-h * 10); rb.w.multiplyScalar(Math.exp(-h * 10)); }
    }
    // quieto (en el suelo, y en lo que va de 0,3 s apenas se ha movido ni girado): se queda así
    rb.still += h;
    if (rb.still >= 0.3) {
      if (rb.touch < 0.1 && rb.c.distanceTo(rb.refC) < 0.012 && rb.q.angleTo(rb.refQ) < 0.12) { rb.on = false; rb.rest = true; rb.v.set(0, 0, 0); rb.w.set(0, 0, 0); }
      rb.refC.copy(rb.c); rb.refQ.copy(rb.q); rb.still = 0;
    }
  }

  // ------------------------------------------------------------------------- dibujar
  function draw() {
    // los eslabones: a lo largo de la cadena; cada uno a 90° del anterior (transporte paralelo)
    for (let i = 0; i < n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)];
      _y.subVectors(b, a);
      if (_y.lengthSq() < 1e-12) _y.set(0, 1, 0);
      _y.normalize();
      const nr = norms[i];
      if (i > 0) nr.copy(norms[i - 1]);
      nr.addScaledVector(_y, -nr.dot(_y));
      if (nr.lengthSq() < 1e-8) { nr.set(_y.y, -_y.x, 0); if (nr.lengthSq() < 1e-8) nr.set(1, 0, 0); nr.addScaledVector(_y, -nr.dot(_y)); }
      nr.normalize();
      if (i % 2) _x.crossVectors(_y, nr); else _x.copy(nr);
      _z.crossVectors(_x, _y);
      _m.makeBasis(_x, _y, _z).setPosition(p[i]);
      links.setMatrixAt(i, _m);
    }
    links.instanceMatrix.needsUpdate = true;
    // el candado
    if (st.hanging) { hangFrame(); lockG.position.copy(p[iB]); lockG.quaternion.copy(lockQ); } else { lockG.position.copy(rb.c); lockG.quaternion.copy(rb.q); }
    // el arco: se va saliendo a golpes y, al reventar, salta y gira sobre la pata larga
    const lift = st.open > 0 ? 0.002 + 0.006 * st.open : [0, 0.0014, 0.0034][Math.min(2, Math.floor(st.damage + 1e-6))];
    st.shackleK += (lift - st.shackleK) * 0.5;
    shackle.position.y = st.shackleK;
    shackle.rotation.y = st.open > 0 ? -1.75 * st.open : st.damage >= 2 ? -0.07 : 0;
  }

  // reposo inicial: un rato de simulación, colgada (la forma la decide el peso)
  hangFrame();
  for (let i = 0; i < 360; i++) { step(STEP); st.yaw *= 0.98; }
  draw();
  st.awake = false;

  let acc = 0;
  function update(dt) {
    st.clinkCool -= dt;
    st.impact = 0;
    // el arco al reventar
    if (st.openT >= 0) { st.openT += dt; st.open = Math.min(1, st.openT / 0.08); if (st.open >= 1) st.openT = -1; }
    // el giro del candado colgado (muelle amortiguado)
    if (st.hanging) {
      st.yawV += (-38 * st.yaw - 2.8 * st.yawV) * dt;
      st.yaw += st.yawV * dt;
    }
    const moving = st.awake || rb.on || st.openT >= 0 || Math.abs(st.yawV) > 0.01;
    if (!moving) return;
    acc = Math.min(acc + dt, 0.05);
    let vmax = 0;
    while (acc >= STEP) {
      acc -= STEP;
      if (st.awake) vmax = Math.max(vmax, step(STEP));
      if (rb.on) { rbStep(STEP / 2); rbStep(STEP / 2); }
    }
    if (st.impact > 0.35 && rb.cool <= 0) { sfx.thunk(rb.c, Math.min(1, st.impact / 4), rb.hits === 0); rb.hits++; rb.cool = 0.07; }
    rb.cool -= dt;
    // quieta un rato: deja de simular (y vuelve en cuanto algo la toque)
    if (st.awake) {
      st.sleepT = (vmax < 0.012 || st.vavg < 0.004) && Math.abs(st.yawV) < 0.05 ? st.sleepT + dt : 0;
      if (!st.chained) {
        st.downT += dt;
        // (si a los 2,5 s aún la sujeta algún anillo, se escurre del todo; y libre en el suelo, a los 6 s se
        // acabó: algún eslabón contra la pared tiembla sin parar)
        if (st.downT > 2.5) for (const r2 of rings) r2.mode = 'off';
      }
      const free = st.chained || (rings[0].mode === 'off' && rings[1].mode === 'off'); // (reventado, no se duerme colgando de un anillo)
      if ((st.sleepT > 0.6 || st.downT > 6) && !rb.on && free) { st.awake = false; st.sleepT = 0; api.onSettle?.(); }
    }
    draw();
  }

  function wake() { st.awake = true; st.sleepT = 0; }
  const kick = (i, dir, k) => o[i].addScaledVector(dir, -k * STEP);

  const api = {
    group, links, padlock: lockG,
    get chained() { return st.chained; },
    get damage() { return st.damage; },
    get awake() { return st.awake || rb.on; },
    get resting() { return !st.awake && !rb.on; },
    // el centro del candado (colgado o en el suelo)
    center(out) { return out.copy(st.hanging ? p[iB] : rb.c); },
    // un golpe: power (1, o 1,5 si es muy fuerte) para reventarlo; dir: hacia dónde va la cabeza
    hit({ point, dir, speed = 2, power = 1, hits = 3 }) {
      if (!st.chained) return false;
      st.damage += power;
      st.hitDir.copy(dir);
      const imp = THREE.MathUtils.clamp(speed * 0.3, 0.35, 1.1);
      _a.copy(dir).setY(Math.max(0.2, dir.y * 0.5)).normalize();
      kick(iB, _a, imp); kick(iS, _a, imp * 0.6);
      for (let i = Math.max(0, ib - 1); i < n; i++) kick(i, _a, imp * 0.5);
      st.yawV += (Math.random() < 0.5 ? -1 : 1) * imp * 5;
      wake();
      const at = point || p[iB];
      sfx.clank(at, Math.min(1, speed / 3), gHit);
      const fx = fxRef?.fx;
      fx?.sparks?.({ position: at, count: Math.round(3 + 4 * power), speed: 1.1 + 0.5 * power }); // (pocas: el latón apenas echa chispas; el acero del arco, alguna)
      fx?.dustFall?.({ position: at, radius: 0.03, count: 10, duration: 0.6 });
      if (st.damage >= hits - 1e-6) api.breakOpen(dir);
      return true;
    },
    // un toque flojo (con la llave despacio o con la mano): se mece y tintinea
    tap(dir, k = 0.5) {
      _a.copy(dir).normalize();
      kick(iB, _a, 0.15 + 0.3 * k);
      st.yawV += (Math.random() - 0.5) * 2 * k;
      wake();
      sfx.rattle(p[iB], 0.6 + 0.4 * k, 0, gRat * 0.75);
    },
    // la escopeta encadenada, de un tirón: la cadena se tensa (el candado salta un poco) y suena
    jolt(dir, k = 1) {
      if (!st.chained) return;
      _a.copy(dir).setY(0.6).normalize();
      kick(iB, _a, 0.25 * k);
      st.yawV += (Math.random() - 0.5) * 3 * k;
      wake();
      sfx.rattle(p[iB], 0.7 + 0.3 * k, 0, gRat * 1.1);
    },
    rattle(k = 1) { wake(); sfx.rattle(p[iB], k, 1, gRat * 0.9); },
    prepareSounds() { sfx.prepare(); },
    wake,
    // revienta: el arco salta, el candado cae y la cadena se escurre
    breakOpen(dir = st.hitDir) {
      if (!st.chained) return;
      st.chained = false;
      st.openT = 0;
      // el candado, por su cuenta: con la velocidad que llevaba, un empujón y dando vueltas
      hangFrame();
      rb.c.copy(p[iB]);
      rb.v.subVectors(p[iB], o[iB]).divideScalar(STEP).addScaledVector(dir, 0.25).add(_a.set(0, 0.25, 0.12));
      rb.q.copy(lockQ);
      rb.w.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 3);
      rb.on = true; rb.rest = false; rb.still = 0; rb.touch = 1; rb.hits = 0; rb.refC.set(0, -9, 0);
      st.hanging = false;
      st.yawV = 0; // (el giro de colgado ya no cuenta: ahora gira el cuerpo entero)
      for (const r2 of rings) if (r2.mode === 'fixed') r2.mode = 'slide';
      wake();
      sfx.snap(p[iB]);
      sfx.rattle(p[iB], 1, 2, gRat * 1.1, 0.05);
      api.onFree?.();
    },
    // se llevan la escopeta (o ya no está en el armero): lo que quede pasado por el guardamonte, fuera
    releaseGuard() { if (rings[0].mode !== 'off') { rings[0].mode = 'off'; st.downT = Math.min(st.downT, 2.5); wake(); } },
    update,
    onFree: null, onSettle: null,
    // para pruebas
    get rings() { return rings.map((r) => ({ mode: r.mode, s: +r.s.toFixed(2) })); },
    get debug() { return { awake: st.awake, rbOn: rb.on, rest: rb.rest, downT: +st.downT.toFixed(2), sleepT: +st.sleepT.toFixed(2), vavg: +st.vavg.toFixed(4) }; },
    get count() { return n; },
  };
  return api;
}
