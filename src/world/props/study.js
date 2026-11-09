// El despacho del abuelo, D. Eusebio Carbajo Ferrero (alférez provisional, alcalde y cazador): mesa de
// nogal castellana, sillón frailero, lo de encima de la mesa (máquina de escribir, secante, escribanía,
// cenicero de vaina de obús, coñac, banderín, flexo), el armero, ganchos y clavos, los trofeos de
// repuesto (si faltan los de Blender), la jaula del reclamo, la capa parda, la vara de alcalde, la fusta
// y el vergajo, el reloj de péndulo, las botas, la librería con la radio y sus recuerdos de la guerra,
// el reclinatorio de la abuela con sus velas y su mariposa, y la piel de lobo. La máquina de escribir,
// si está, es la de Blender (public/assets/blender/typewriter.glb); en la librería, la Gran
// Enciclopedia Larousse.
// Casi todo comparte tres materiales (studyMats): nogal (PBR), un atlas pintado aquí (muestras de color
// lisas y recuadros con dibujo: cuero, lomos, dial, esfera, teclado, piel…; con su rugosidad y su metal)
// y el paño pardo de la capa. Cada pieza mira a +Z local; el origen, en el suelo (o en la pared).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { boxGeometry, normalizeGeo } from '../geometry.js';
import { makeCanvas, canvasTexture, noiseCanvas, agePaper, SERIF } from '../textures.js';
import { mulberry32 } from '../../lib/noise.js';
import { Flame } from '../fx.js';
import { FLAG } from '../textures/study.js';
import { V3 } from './common.js';

// =====================================================================================================
// Materiales y atlas
// =====================================================================================================
const ATLAS = 1024;
// muestras lisas de 32 px: [color, rugosidad, metal]
const SW = {
  black: ['#0b0a0a', 0.7, 0], leatherBlack: ['#151211', 0.36, 0], leatherBrown: ['#4a2c1a', 0.55, 0], leatherTan: ['#6b4628', 0.6, 0],
  pizzle: ['#5a381c', 0.3, 0], lacquer: ['#0d0b0b', 0.2, 0], paintBlack: ['#151413', 0.42, 0.3], olivetti: ['#6c7767', 0.4, 0.1],
  olivettiDark: ['#3a4238', 0.45, 0.15], keyBlack: ['#121212', 0.35, 0], rubber: ['#0d0d0d', 0.85, 0], brass: ['#9c7a3c', 0.36, 0.95],
  gold: ['#b08d3c', 0.4, 0.9], bronze: ['#7a5630', 0.5, 0.9], iron: ['#1d1b19', 0.55, 0.85], rust: ['#30241b', 0.8, 0.45],
  nickel: ['#a8a69e', 0.28, 1], zinc: ['#8a8c86', 0.5, 0.85], waxIvory: ['#e4d8bf', 0.55, 0], waxOld: ['#cbb68c', 0.6, 0],
  wick: ['#0d0a08', 1, 0], cork: ['#9c7650', 0.9, 0], bottle: ['#1c0e06', 0.06, 0], inkGlass: ['#0e1216', 0.06, 0],
  cognac: ['#6a3008', 0.1, 0], oil: ['#7c5612', 0.08, 0], water: ['#0b0907', 0.05, 0], cigar: ['#4a2c18', 0.85, 0],
  ash: ['#5e5a55', 1, 0], ashDark: ['#1e1c1a', 1, 0], porcelain: ['#e4ddcf', 0.3, 0], paper: ['#d4c8ae', 0.9, 0],
  blotting: ['#d8c0bc', 0.95, 0], velvetRed: ['#4c0c0e', 1, 0], velvetBlue: ['#16224a', 1, 0], caseRed: ['#4a1210', 0.5, 0],
  bakelite: ['#2a160c', 0.3, 0], antler: ['#8a785c', 0.6, 0], bone: ['#d4cab2', 0.55, 0], tusk: ['#e0d2ae', 0.35, 0],
  furGrey: ['#6a5c4c', 1, 0], furDark: ['#2c241e', 1, 0], furLight: ['#a8987c', 1, 0], nose: ['#0a0808', 0.3, 0],
  eye: ['#140c06', 0.05, 0], teeth: ['#d8cfba', 0.4, 0], mouth: ['#3a0c0c', 0.6, 0], flowerRed: ['#6e2a22', 1, 0],
  flowerOchre: ['#8a6a3a', 1, 0], flowerPink: ['#8a5a5a', 1, 0], stem: ['#4e4a2e', 1, 0], tasselGold: ['#a8843a', 0.5, 0.7],
  tasselBlack: ['#0c0b0b', 0.85, 0], hoodVoid: ['#030202', 1, 0], birdGrey: ['#8a8a84', 0.9, 0], birdOchre: ['#9a6a3a', 0.9, 0],
  beakRed: ['#a02a1a', 0.5, 0], bulbGlass: ['#cfc8b8', 0.3, 0], feather: ['#7a7468', 1, 0],
  laroRed: ['#3c0c11', 0.55, 0], paperEdge: ['#cfc4ab', 0.85, 0],
};
const SWK = Object.keys(SW);
// recuadros con dibujo [x, y, ancho, alto] (px del atlas) y su [rugosidad, metal]
const RG = {
  books: [0, 128, 512, 256], pad: [512, 0, 384, 256], leather: [512, 256, 256, 256], star: [768, 256, 64, 64],
  ribbon: [832, 256, 32, 64], label: [864, 256, 96, 128], radio: [256, 384, 256, 192], dial: [256, 576, 128, 128],
  keys: [384, 576, 128, 64], pelt: [512, 512, 448, 512], laroTop: [0, 384, 88, 204], laroBot: [0, 592, 88, 120],
};
const RG_RM = { books: [0.75, 0], pad: [0.55, 0], leather: [0.5, 0], star: [0.9, 0], ribbon: [0.8, 0], label: [0.8, 0], radio: [0.6, 0], dial: [0.25, 0], keys: [0.4, 0], pelt: [1, 0], laroTop: [0.55, 0], laroBot: [0.55, 0] };
const BOOK_STRIPS = 24;

const _mats = new WeakMap();
export function studyMats(R) {
  let S = _mats.get(R);
  if (S) return S;
  const atlas = new THREE.MeshStandardMaterial({
    name: 'studyAtlas', map: canvasTexture(paintAtlas(), { aniso: 8 }), roughness: 1, metalness: 1,
  });
  atlas.roughnessMap = atlas.metalnessMap = canvasTexture(paintRM(), { srgb: false, aniso: 4 });
  const eyeTex = canvasTexture(eyeCanvas(), { aniso: 4 });
  S = {
    atlas,
    walnut: R.lib.standard('wood_table_worn', { tile: 0.45, color: 0x5e3b25, roughness: 0.62, name: 'studyWalnut' }),
    cloth: new THREE.MeshStandardMaterial({ name: 'capaParda', color: 0x2b1e15, roughness: 1, normalMap: R.lib.pbr('rough_linen', 0.14).normalMap, side: THREE.DoubleSide }),
    glass: R.mats.glass,
    // los de abajo van fuera de los lotes (los cambian otros o se mueven)
    // el banderín, de satén (studypapers.js le pone sus texturas: el color con el fleco en el alfa, las
    // normales y la rugosidad y el metal)
    flag: new THREE.MeshStandardMaterial({
      name: 'tableFlag', map: canvasTexture(flagCanvas(), { aniso: 4 }), roughness: 0.45, side: THREE.DoubleSide, alphaTest: 0.5, alphaToCoverage: true,
    }),
    titulo: new THREE.MeshStandardMaterial({ name: 'tituloAlferez', map: canvasTexture(tituloCanvas(), { aniso: 4 }), roughness: 0.85 }),
    eye: new THREE.MeshStandardMaterial({ name: 'ojoMagico', map: eyeTex, emissiveMap: eyeTex, color: 0x6a8a6c, emissive: 0xffffff, emissiveIntensity: 0.32, roughness: 0.25 }),
    decal: new THREE.MeshStandardMaterial({
      name: 'studyDecal', map: canvasTexture(decalCanvas(), { aniso: 4 }), transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.95,
    }),
  };
  _mats.set(R, S);
  return S;
}

// ------------------------------------------------------------------------------------- pintado
function paintAtlas() {
  const c = makeCanvas(ATLAS, ATLAS), x = c.getContext('2d'), rnd = mulberry32(1974);
  x.fillStyle = '#2a1a10';
  x.fillRect(0, 0, ATLAS, ATLAS);
  SWK.forEach((k, i) => { x.fillStyle = SW[k][0]; x.fillRect((i % 16) * 32, Math.floor(i / 16) * 32, 32, 32); });
  paintBooks(x, RG.books, rnd);
  paintPad(x, RG.pad, rnd);
  paintLeather(x, RG.leather, rnd);
  paintStar(x, RG.star, rnd);
  paintRibbon(x, RG.ribbon);
  paintLabel(x, RG.label);
  paintRadio(x, RG.radio);
  paintDial(x, RG.dial);
  paintKeys(x, RG.keys);
  paintPelt(x, RG.pelt, rnd);
  paintLarousse(x, LARO_COL);
  return c;
}

// rugosidad (G) y metal (B), a media resolución (las zonas van en múltiplos de 2 px); los dorados de
// los lomos de la Larousse, de metal
const RM = 512, RMK = RM / ATLAS;
function paintRM() {
  const c = makeCanvas(RM, RM), x = c.getContext('2d'), q = 32 * RMK;
  const f = (r, m) => `rgb(255,${Math.round(r * 255)},${Math.round(m * 255)})`;
  x.fillStyle = f(0.8, 0);
  x.fillRect(0, 0, RM, RM);
  SWK.forEach((k, i) => { x.fillStyle = f(SW[k][1], SW[k][2]); x.fillRect((i % 16) * q, Math.floor(i / 16) * q, q, q); });
  for (const k of Object.keys(RG)) { const [X, Y, W, H] = RG[k]; x.fillStyle = f(...RG_RM[k]); x.fillRect(X * RMK, Y * RMK, W * RMK, H * RMK); }
  x.save();
  x.scale(RMK, RMK);
  paintLarousse(x, LARO_RM);
  x.restore();
  return c;
}

const BOOK_COLS = ['#5a1a14', '#1f3524', '#1b2339', '#16120f', '#4c311d', '#9c8558', '#7b2b20', '#47472a', '#3b1a2b', '#6b5132', '#2a2a2a', '#5e2a10'];
function paintBooks(x, [X, Y, W, H], rnd) {
  const w = W / BOOK_STRIPS;
  for (let i = 0; i < BOOK_STRIPS; i++) {
    const x0 = X + i * w, col = BOOK_COLS[(i * 7) % BOOK_COLS.length], vellum = col === '#9c8558';
    x.fillStyle = col;
    x.fillRect(x0, Y, w + 0.5, H);
    // lomo redondeado: bordes en sombra
    const g = x.createLinearGradient(x0, 0, x0 + w, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(0.3, 'rgba(0,0,0,0)'); g.addColorStop(0.7, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
    x.fillStyle = g;
    x.fillRect(x0, Y, w, H);
    const gold = vellum ? 'rgba(60,40,25,0.9)' : 'rgba(196,158,80,0.9)';
    x.fillStyle = gold;
    for (const f of [0.05, 0.075, 0.92, 0.945]) x.fillRect(x0 + 1, Y + f * H, w - 2, 1.6); // nervios y filetes
    // tejuelo con el título (rayitas doradas)
    const ly = Y + H * (0.14 + rnd() * 0.04), lh = H * 0.11;
    x.fillStyle = vellum ? '#7a1a12' : 'rgba(0,0,0,0.35)';
    x.fillRect(x0 + 2, ly, w - 4, lh);
    x.fillStyle = gold;
    for (let k = 0; k < 3; k++) x.fillRect(x0 + 3 + rnd() * 2, ly + 3 + (k * (lh - 6)) / 3, w - 7 - rnd() * 4, 1.3);
    if (rnd() < 0.6) x.fillRect(x0 + w / 2 - 2, Y + H * 0.5, 4, 4); // número de tomo
    x.fillStyle = `rgba(150,130,100,${0.06 + rnd() * 0.1})`; // polvo arriba
    x.fillRect(x0, Y, w, H * 0.03);
  }
}

// tapete de cuero verde con filete dorado (u: a lo largo de la mesa; arriba, el lado del sillón)
function paintPad(x, [X, Y, W, H], rnd) {
  x.save();
  x.translate(X, Y);
  x.fillStyle = '#22392a';
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(96, 64, { sx: 10, sy: 7, seed: 61, lo: 0.7, hi: 1 }), 0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  for (const cx of [W * 0.32, W * 0.68]) { // gastado donde apoyaba los antebrazos
    const g = x.createRadialGradient(cx, H * 0.2, 4, cx, H * 0.2, 64);
    g.addColorStop(0, 'rgba(120,135,95,0.32)'); g.addColorStop(1, 'rgba(120,135,95,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }
  x.strokeStyle = 'rgba(178,142,62,0.85)';
  x.lineWidth = 2.2;
  x.strokeRect(10, 10, W - 20, H - 20);
  x.lineWidth = 1;
  x.strokeRect(15, 15, W - 30, H - 30);
  x.fillStyle = 'rgba(178,142,62,0.85)';
  for (const [cx, cy] of [[10, 10], [W - 10, 10], [10, H - 10], [W - 10, H - 10]]) {
    x.beginPath(); x.moveTo(cx, cy - 6); x.lineTo(cx + 6, cy); x.lineTo(cx, cy + 6); x.lineTo(cx - 6, cy); x.fill();
  }
  for (let i = 0; i < 5; i++) { // manchas de tinta
    const cx = 30 + rnd() * (W - 60), cy = 30 + rnd() * (H - 60), r = 2 + rnd() * 6;
    x.fillStyle = `rgba(8,10,24,${0.5 + rnd() * 0.3})`;
    x.beginPath(); x.ellipse(cx, cy, r, r * (0.6 + rnd() * 0.5), rnd() * 3, 0, Math.PI * 2); x.fill();
  }
  const bx = W * 0.82, by = H * 0.3; // quemadura de puro
  x.fillStyle = 'rgba(40,22,10,0.8)';
  x.beginPath(); x.ellipse(bx, by, 9, 4, 0.4, 0, Math.PI * 2); x.fill();
  x.fillStyle = 'rgba(10,6,3,0.9)';
  x.beginPath(); x.ellipse(bx, by, 4, 2, 0.4, 0, Math.PI * 2); x.fill();
  x.strokeStyle = 'rgba(0,0,0,0.5)';
  x.lineWidth = 3;
  x.strokeRect(1.5, 1.5, W - 3, H - 3);
  x.restore();
}

// cuero del sillón, cuarteado y sobado en el centro
function paintLeather(x, [X, Y, W, H], rnd) {
  x.save();
  x.translate(X, Y);
  x.fillStyle = '#4a2b19';
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(64, 64, { sx: 9, sy: 9, seed: 67, lo: 0.68, hi: 1 }), 0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  const g = x.createRadialGradient(W / 2, H * 0.32, 8, W / 2, H * 0.32, W * 0.45);
  g.addColorStop(0, 'rgba(120,78,46,0.45)'); g.addColorStop(1, 'rgba(120,78,46,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  x.strokeStyle = 'rgba(20,10,5,0.75)';
  x.lineWidth = 1;
  for (let i = 0; i < 150; i++) {
    let px = rnd() * W, py = rnd() * H;
    x.beginPath();
    x.moveTo(px, py);
    for (let k = 0; k < 3 + rnd() * 4; k++) { px += (rnd() - 0.5) * 16; py += (rnd() - 0.5) * 16; x.lineTo(px, py); }
    x.stroke();
  }
  x.strokeStyle = 'rgba(0,0,0,0.35)';
  x.lineWidth = 10;
  x.strokeRect(0, 0, W, H);
  x.restore();
}

// la estrella de seis puntas del alférez provisional, dorada sobre paño negro
function paintStar(x, [X, Y, W, H], rnd) {
  x.save();
  x.translate(X, Y);
  x.fillStyle = '#121010';
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(70,64,58,${rnd() * 0.2})`; x.fillRect(rnd() * W, rnd() * H, 1, 1); }
  x.fillStyle = '#c9a24a';
  const cx = W / 2, cy = H / 2, r = W * 0.33;
  for (const rot of [0, Math.PI]) {
    x.beginPath();
    for (let k = 0; k < 3; k++) { const a = rot - Math.PI / 2 + (k * 2 * Math.PI) / 3; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); }
    x.closePath();
    x.fill();
  }
  x.strokeStyle = 'rgba(201,162,74,0.6)';
  x.lineWidth = 1.5;
  x.strokeRect(4, 4, W - 8, H - 8);
  x.restore();
}

// cinta de la Medalla de la Campaña (rojo, gualda, una lista negra)
function paintRibbon(x, [X, Y, W, H]) {
  let px = X;
  for (const [c, f] of [['#9a1a14', 0.3], ['#caa23c', 0.17], ['#111111', 0.06], ['#caa23c', 0.17], ['#9a1a14', 0.3]]) {
    x.fillStyle = c;
    x.fillRect(px, Y, W * f + 0.5, H);
    px += W * f;
  }
}

function paintLabel(x, [X, Y, W, H]) {
  x.save();
  x.translate(X, Y);
  x.fillStyle = '#ddd0aa';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#7e1812';
  x.fillRect(0, 12, W, 26);
  x.strokeStyle = '#a8843a';
  x.lineWidth = 2;
  x.strokeRect(4, 4, W - 8, H - 8);
  x.textAlign = 'center';
  x.fillStyle = '#ecdca4';
  x.font = `700 16px ${SERIF}`;
  x.fillText('COÑAC', W / 2, 31);
  x.fillStyle = '#1a120c';
  x.font = `italic 600 12px ${SERIF}`;
  x.fillText('Solera', W / 2, 60);
  x.font = `700 12px ${SERIF}`;
  x.fillText('RESERVA', W / 2, 78);
  x.font = `500 7px ${SERIF}`;
  x.fillText('JEREZ DE LA FRONTERA', W / 2, 104);
  agePaper(x, W, H, 7, 0.6, 0.5);
  x.restore();
}

// frente de la radio Iberia: tela de la rejilla con listones, la marca y el dial con las emisoras
function paintRadio(x, [X, Y, W, H]) {
  x.save();
  x.translate(X, Y);
  const gh = Math.round(H * 0.6);
  x.fillStyle = '#8a7048';
  x.fillRect(0, 0, W, gh);
  x.globalAlpha = 0.16;
  for (let k = 0; k < W; k += 2) { x.fillStyle = k % 4 ? '#000' : '#fff'; x.fillRect(k, 0, 1, gh); }
  for (let k = 0; k < gh; k += 2) { x.fillStyle = k % 4 ? '#000' : '#fff'; x.fillRect(0, k, W, 1); }
  x.globalAlpha = 1;
  x.save();
  x.beginPath(); x.rect(0, 0, W, gh); x.clip();
  x.fillStyle = '#2b170c';
  for (let i = -4; i <= 4; i++) { x.save(); x.translate(W / 2, gh + 60); x.rotate(i * 0.12); x.fillRect(-3, -gh - 70, 6, gh + 20); x.restore(); }
  x.restore();
  x.font = `italic 700 24px ${SERIF}`;
  x.fillStyle = '#c9a24e';
  x.textAlign = 'center';
  x.fillText('Iberia', W / 2, gh * 0.42);
  // hueco del ojo mágico (la pieza va encima)
  x.fillStyle = '#0c0a08';
  x.beginPath(); x.arc(W / 2, H * 0.51, 9, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#1c120a';
  x.fillRect(0, gh, W, H - gh);
  x.fillStyle = '#d2c096';
  x.fillRect(10, gh + 6, W - 20, H - gh - 12);
  x.fillStyle = '#2a1a10';
  x.font = '600 9px sans-serif';
  x.textAlign = 'left';
  [['MADRID', 'SEVILLA', 'BILBAO', 'LISBOA'], ['BARCELONA', 'ROMA', 'PARÍS', 'LONDRES']].forEach((row, r) => row.forEach((s, k) => x.fillText(s, 16 + k * 58, gh + 22 + r * 20)));
  for (let k = 0; k < 41; k++) x.fillRect(16 + k * 5.6, H - 16, 1, k % 5 ? 3 : 6);
  x.fillStyle = '#9a1a10';
  x.fillRect(40, gh + 8, 2, H - gh - 16);
  x.restore();
}

// esfera de esmalte con números romanos (el 4, IIII, como en los relojes de antes)
function paintDial(x, [X, Y, W, H]) {
  const cx = X + W / 2, cy = Y + H / 2, r = W / 2 - 1;
  x.fillStyle = '#1a120c';
  x.fillRect(X, Y, W, H);
  x.fillStyle = '#e4dccb';
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  const g = x.createRadialGradient(cx, cy, r * 0.3, cx, cy, r);
  g.addColorStop(0, 'rgba(200,170,110,0)'); g.addColorStop(1, 'rgba(150,110,55,0.4)');
  x.fillStyle = g;
  x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#1a1410';
  x.lineWidth = 1;
  for (const k of [0.9, 0.83]) { x.beginPath(); x.arc(cx, cy, r * k, 0, Math.PI * 2); x.stroke(); }
  for (let k = 0; k < 60; k++) {
    const a = (k / 60) * Math.PI * 2, r0 = k % 5 ? r * 0.86 : r * 0.83;
    x.beginPath(); x.moveTo(cx + Math.sin(a) * r0, cy - Math.cos(a) * r0); x.lineTo(cx + Math.sin(a) * r * 0.9, cy - Math.cos(a) * r * 0.9); x.stroke();
  }
  x.fillStyle = '#16110d';
  x.font = `600 11px ${SERIF}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((s, k) => {
    const a = (k / 12) * Math.PI * 2;
    x.fillText(s, cx + Math.sin(a) * r * 0.68, cy - Math.cos(a) * r * 0.68);
  });
  x.font = `600 6px ${SERIF}`;
  x.fillText('ZAMORA', cx, cy + r * 0.36);
  x.textBaseline = 'alphabetic';
  x.strokeStyle = 'rgba(60,40,20,0.55)';
  x.beginPath(); x.moveTo(cx + r * 0.2, cy - r * 0.95); x.lineTo(cx + r * 0.25, cy - r * 0.6); x.lineTo(cx + r * 0.14, cy - r * 0.3); x.stroke();
}

function paintKeys(x, [X, Y, W, H]) {
  x.fillStyle = '#56614f';
  x.fillRect(X, Y, W, H);
  x.font = '600 6px sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  ['1234567890', 'QWERTYUIOP', 'ASDFGHJKLÑ', 'ZXCVBNM,.'].forEach((row, r) => [...row].forEach((ch, k) => {
    const cx = X + 9 + r * 4 + k * 11.4, cy = Y + 8 + r * 12.5;
    x.fillStyle = '#0e0e0e';
    x.beginPath(); x.arc(cx, cy, 4.7, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(200,200,190,0.5)';
    x.lineWidth = 0.6;
    x.stroke();
    x.fillStyle = '#e8e4da';
    x.fillText(ch, cx, cy + 0.3);
  }));
  x.fillStyle = '#121212';
  x.fillRect(X + 34, Y + 56, 60, 5);
  x.textBaseline = 'alphabetic';
}

// la piel de lobo vista desde arriba (u: el ancho; arriba del recuadro, la cabeza; abajo, la cola): lobo
// ibérico, pardo grisáceo, con la raya del lomo, la «silla» oscura, las marcas negras de las manos y la
// punta de la cola negra
function paintPelt(x, [X, Y, W, H], rnd) {
  x.save();
  x.translate(X, Y);
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#8c7c64'); g.addColorStop(0.3, '#5c4e3e'); g.addColorStop(0.5, '#2a221b'); g.addColorStop(0.7, '#5c4e3e'); g.addColorStop(1, '#8c7c64');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const stroke = (px, py, a, len, tone, al, lw) => {
    x.strokeStyle = `rgba(${tone + 12 | 0},${tone + 2 | 0},${tone - 12 | 0},${al})`;
    x.lineWidth = lw;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len); x.stroke();
  };
  for (let i = 0; i < 11000; i++) { // pelo: trazos cortos hacia la cola, que se abren hacia los lados
    const px = rnd() * W, py = rnd() * H, u = px / W, dc = Math.abs(u - 0.5) * 2;
    const tone = dc < 0.22 ? 24 + rnd() * 36 : dc < 0.65 ? 66 + rnd() * 60 : 118 + rnd() * 52;
    stroke(px, py, Math.PI / 2 + (u - 0.5) * 1.3 + (rnd() - 0.5) * 0.5, 5 + rnd() * 9, tone, 0.4 + rnd() * 0.35, 0.8 + rnd() * 0.9);
  }
  // la silla (los hombros) y las marcas de las manos, en negro
  for (let i = 0; i < 1400; i++) { const px = W * (0.34 + rnd() * 0.32), py = H * (0.27 + rnd() * 0.16); stroke(px, py, Math.PI / 2 + (rnd() - 0.5) * 0.6, 6 + rnd() * 8, 18 + rnd() * 20, 0.35 + rnd() * 0.3, 1.2); }
  for (const [u0, u1] of [[0.73, 0.95], [0.27, 0.05]]) {
    for (let i = 0; i < 500; i++) {
      const t = rnd(), px = W * (u0 + (u1 - u0) * t) + (rnd() - 0.5) * W * 0.035, py = H * (0.38 - 0.14 * t) + (rnd() - 0.5) * H * 0.02;
      stroke(px, py, Math.atan2(-0.14 * H, (u1 - u0) * W) + (rnd() - 0.5) * 0.4, 5 + rnd() * 6, 14 + rnd() * 18, 0.5 + rnd() * 0.3, 1.3);
    }
  }
  const tg = x.createLinearGradient(0, H, 0, H * 0.9); // punta negra de la cola
  tg.addColorStop(0, 'rgba(12,10,8,0.95)'); tg.addColorStop(1, 'rgba(12,10,8,0)');
  x.fillStyle = tg;
  x.fillRect(W * 0.38, H * 0.9, W * 0.24, H * 0.1);
  const mg = x.createRadialGradient(W / 2, H * 0.03, 2, W / 2, H * 0.03, W * 0.09); // hocico y carrillos más claros
  mg.addColorStop(0, 'rgba(176,160,132,0.85)'); mg.addColorStop(1, 'rgba(176,160,132,0)');
  x.fillStyle = mg;
  x.fillRect(0, 0, W, H * 0.12);
  x.restore();
}

// ojo mágico (EM34): abanico verde con su cuña oscura y el centro negro
function eyeCanvas() {
  const S = 64, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#020402';
  x.fillRect(0, 0, S, S);
  const g = x.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, '#5aff86'); g.addColorStop(0.7, '#2fd860'); g.addColorStop(1, '#0a3014');
  x.fillStyle = g;
  x.beginPath(); x.moveTo(S / 2, S / 2); x.arc(S / 2, S / 2, S / 2 - 1, -Math.PI / 2 + 0.55, -Math.PI / 2 - 0.55 + Math.PI * 2); x.closePath(); x.fill();
  x.fillStyle = '#020402';
  x.beginPath(); x.arc(S / 2, S / 2, 7, 0, Math.PI * 2); x.fill();
  return c;
}

// banderín de sobremesa provisional (rojo y gualda; studypapers.js le pone el de verdad), con las zonas
// de FLAG a un cuarto: el fleco, transparente
function flagCanvas() {
  const k = 0.25, [W, H] = FLAG.px, [, , CW, CH] = FLAG.cloth, c = makeCanvas(W * k, H * k), x = c.getContext('2d');
  x.fillStyle = '#a8191a';
  x.fillRect(0, 0, W * k, FLAG.fringe[1] * k);
  x.fillRect(0, (FLAG.sleeve[1] - 2) * k, W * k, (FLAG.sleeve[3] + 2) * k);
  x.fillStyle = '#d8a530';
  x.fillRect(0, (CH / 4) * k, CW * k, (CH / 2) * k);
  return c;
}

// título de alférez provisional (genérico; se puede cambiar por el de los papeles)
function tituloCanvas() {
  const W = 384, H = 288, c = makeCanvas(W, H), x = c.getContext('2d'), rnd = mulberry32(37);
  x.fillStyle = '#e2d6b4';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#7a5a2a';
  x.lineWidth = 3;
  x.strokeRect(12, 12, W - 24, H - 24);
  x.lineWidth = 1;
  x.strokeRect(18, 18, W - 36, H - 36);
  x.fillStyle = 'rgba(40,30,20,0.85)';
  x.beginPath(); x.arc(W / 2, 50, 17, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#e2d6b4';
  x.beginPath(); x.arc(W / 2, 50, 12, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#2a1a10';
  x.textAlign = 'center';
  x.font = `700 13px ${SERIF}`;
  x.fillText('ESTADO ESPAÑOL', W / 2, 88);
  x.font = `700 17px ${SERIF}`;
  x.fillText('TÍTULO DE ALFÉREZ PROVISIONAL', W / 2, 114);
  x.font = `italic 13px ${SERIF}`;
  x.fillText('a favor de D. Eusebio Carbajo Ferrero', W / 2, 142);
  x.strokeStyle = 'rgba(40,28,18,0.55)';
  for (let i = 0; i < 6; i++) { const y = 166 + i * 11, l = W - 90 - rnd() * 40; x.beginPath(); x.moveTo((W - l) / 2, y); x.lineTo((W + l) / 2, y); x.stroke(); }
  x.font = `italic 11px ${SERIF}`;
  x.fillStyle = '#2a1a10';
  x.fillText('Burgos, 1937', W * 0.3, 248);
  x.strokeStyle = '#1a120c';
  x.lineWidth = 1.2;
  x.beginPath(); x.moveTo(W * 0.62, 246); x.bezierCurveTo(W * 0.66, 230, W * 0.7, 258, W * 0.74, 240); x.bezierCurveTo(W * 0.77, 232, W * 0.8, 252, W * 0.84, 242); x.stroke();
  x.strokeStyle = 'rgba(140,30,30,0.55)';
  x.lineWidth = 2;
  x.beginPath(); x.arc(W * 0.76, 236, 18, 0, Math.PI * 2); x.stroke();
  agePaper(x, W, H, 41, 1, 0.8);
  return c;
}

// manchas sobre paredes, suelo y mesa (con alfa): la silueta limpia de la canana que colgó años en su
// gancho (sin humo ni polvo: más clara), el óvalo de la placa que quitaron, el cerco fresco de la copa
// y la sombra de contacto de los muebles
export const DECAL_UV = { canana: [0, 0, 0.5, 1], plaque: [0.5, 0.5, 0.75, 1], ring: [0.75, 0.5, 1, 1], shadow: [0.5, 0, 1, 0.5] };
function decalCanvas() {
  const W = 512, H = 256, c = makeCanvas(W, H), x = c.getContext('2d');
  x.save();
  const clean = 'rgba(226,200,150,0.15)'; // apenas: solo se nota a la luz de la vela
  x.shadowColor = 'rgba(226,200,150,0.3)';
  x.shadowBlur = 7;
  x.strokeStyle = clean;
  x.lineCap = 'round';
  x.lineWidth = 24; // el cinturón doblado en lazo bajo el gancho
  x.beginPath(); x.moveTo(128, 16); x.bezierCurveTo(66, 70, 72, 196, 124, 228); x.bezierCurveTo(176, 200, 186, 70, 128, 16); x.stroke();
  x.lineWidth = 10; // la correa del hombro, colgando a un lado
  x.beginPath(); x.moveTo(134, 20); x.bezierCurveTo(196, 70, 214, 150, 200, 244); x.stroke();
  x.fillStyle = clean; // el festón de las trabillas y la hebilla
  for (let i = 0; i < 9; i++) { const t = i / 8, px = 82 - Math.sin(t * Math.PI) * 10 + t * 12, py = 50 + t * 150; x.fillRect(px - 14, py - 4, 6, 8); }
  x.fillRect(116, 218, 22, 18);
  x.restore();
  x.save();
  x.shadowColor = 'rgba(226,200,150,0.35)';
  x.shadowBlur = 6;
  x.fillStyle = 'rgba(226,200,150,0.17)';
  x.beginPath(); x.ellipse(320, 64, 38, 52, 0, 0, Math.PI * 2); x.fill();
  x.restore();
  x.strokeStyle = 'rgba(60,45,30,0.25)'; // el cerco de polvo alrededor
  x.lineWidth = 2;
  x.beginPath(); x.ellipse(320, 64, 41, 55, 0, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = 'rgba(70,32,10,0.6)';
  x.lineWidth = 3;
  x.beginPath(); x.arc(448, 64, 40, 0.3, Math.PI * 2 - 0.2); x.stroke();
  x.save();
  x.shadowColor = 'rgba(0,0,0,0.7)';
  x.shadowBlur = 26;
  x.fillStyle = 'rgba(0,0,0,0.6)';
  x.fillRect(256 + 44, 128 + 30, 168, 68);
  x.restore();
  return c;
}

// =====================================================================================================
// Ayudas de geometría
// =====================================================================================================
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4();
// mueve, gira y escala una geometría en su sitio (escala, luego giro, luego posición)
function at(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  g.applyMatrix4(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
  return g;
}
const B = (w, h, d, swap = false) => boxGeometry(w, h, d, { swap });
const cyl = (rt, rb, h, seg = 12, open = false) => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
const lath = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const sph = (r, ws = 10, hs = 8) => new THREE.SphereGeometry(r, ws, hs);
const torus = (r, t, rs = 6, ts = 16) => new THREE.TorusGeometry(r, t, rs, ts);
const ext = (shape, depth, bevel = 0, seg = 6) => new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: seg });
const curve = (pts) => new THREE.CatmullRomCurve3(pts.map((p) => (Array.isArray(p) ? new THREE.Vector3(...p) : p)));
const tubeG = (pts, r, seg = 12, radial = 5) => new THREE.TubeGeometry(curve(pts), seg, r, radial, false);
// tubo que se afina (r0 → r1, o r0(t) si es una función)
function taper(pts, r0, r1, seg = 16, radial = 6) {
  const c = curve(pts), g = new THREE.TubeGeometry(c, seg, 1, radial, false), p = g.attributes.position;
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, o = c.getPointAt(t), r = typeof r0 === 'function' ? r0(t) : r0 + (r1 - r0) * t;
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      p.setXYZ(k, o.x + (p.getX(k) - o.x) * r, o.y + (p.getY(k) - o.y) * r, o.z + (p.getZ(k) - o.z) * r);
    }
  }
  return g;
}
// varilla recta de a a b
function rod(a, b, r, seg = 6) {
  const d = new THREE.Vector3().subVectors(b, a), L = d.length(), g = cyl(r, r, L, seg, true);
  g.translate(0, L / 2, 0);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.normalize()));
  return g.translate(a.x, a.y, a.z);
}

function uvs(g) {
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g.attributes.uv;
}
// todas las UV en el centro de una muestra lisa (color uniforme, sin sangrado entre mipmaps)
function sw(g, k) {
  const i = SWK.indexOf(k), u = ((i % 16) * 32 + 16) / ATLAS, v = 1 - (Math.floor(i / 16) * 32 + 16) / ATLAS, uv = uvs(g);
  for (let n = 0; n < uv.count; n++) uv.setXY(n, u, v);
  return g;
}
// las UV 0..1 de la geometría → un recuadro del atlas (sub: [u0, v0, u1, v1] dentro del recuadro)
function rg(g, [X, Y, W, H], sub = [0, 0, 1, 1]) {
  const uv = uvs(g), [s0, t0, s1, t1] = sub;
  const u0 = (X + 1 + s0 * (W - 2)) / ATLAS, u1 = (X + 1 + s1 * (W - 2)) / ATLAS;
  const v0 = 1 - (Y + 1 + (1 - t0) * (H - 2)) / ATLAS, v1 = 1 - (Y + 1 + (1 - t1) * (H - 2)) / ATLAS;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
// escala las UV (para que la veta del nogal vaya en metros en tornos y cilindros)
function uvm(g, su, sv) {
  const uv = uvs(g);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}

// junta las piezas por material: una malla por material
class Parts {
  constructor() { this.m = new Map(); }
  add(mat, g) {
    let l = this.m.get(mat);
    if (!l) this.m.set(mat, (l = []));
    l.push(g);
    return g;
  }
  build(group = new THREE.Group()) {
    for (const [mat, list] of this.m) {
      const mesh = new THREE.Mesh(mergeGeometries(list.map((g) => normalizeGeo(g, false)), false), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.m.clear();
    return group;
  }
}

const ctr = (ring) => ring.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / ring.length);
// superficie de anillos (cerrados, con el mismo número de puntos); UV en metros (vuelta, avance)
function ringsGeo(rings, { flip = false, capStart = false, capEnd = false } = {}) {
  if (flip) rings = rings.map((r) => r.slice().reverse());
  const n = rings[0].length, pos = [], uv = [], idx = [];
  let v = 0;
  rings.forEach((ring, i) => {
    if (i) v += ctr(ring).distanceTo(ctr(rings[i - 1]));
    let u = 0;
    for (let j = 0; j <= n; j++) {
      const p = ring[j % n];
      if (j) u += p.distanceTo(ring[j - 1]);
      pos.push(p.x, p.y, p.z);
      uv.push(u, v);
    }
    if (i) {
      const a = (i - 1) * (n + 1), b = i * (n + 1);
      for (let j = 0; j < n; j++) idx.push(a + j, b + j, a + j + 1, a + j + 1, b + j, b + j + 1);
    }
  });
  const cap = (ring, dir) => {
    const c = ctr(ring), base = pos.length / 3;
    pos.push(c.x, c.y, c.z);
    uv.push(0, 0);
    for (const p of ring) { pos.push(p.x, p.y, p.z); uv.push(p.x - c.x, p.z - c.z + p.y - c.y); }
    const nrm = new THREE.Vector3().subVectors(ring[0], c).cross(new THREE.Vector3().subVectors(ring[1], c));
    const keep = nrm.dot(dir) > 0;
    for (let j = 0; j < n; j++) {
      const a = base + 1 + j, b = base + 1 + ((j + 1) % n);
      if (keep) idx.push(base, a, b); else idx.push(base, b, a);
    }
  };
  const L = rings.length;
  if (capStart) cap(rings[0], ctr(rings[0]).sub(ctr(rings[1])));
  if (capEnd) cap(rings[L - 1], ctr(rings[L - 1]).sub(ctr(rings[L - 2])));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
// anillo elíptico horizontal (avanza en +Y) y vertical (avanza en +Z: con flip)
const ringY = (y, a, b, cx = 0, cz = 0, n = 16) => Array.from({ length: n }, (_, j) => { const t = (j / n) * Math.PI * 2; return V3(cx + Math.cos(t) * a, y, cz + Math.sin(t) * b); });
const ringZ = (z, a, h, cx = 0, cy = 0, n = 12) => Array.from({ length: n }, (_, j) => { const t = (j / n) * Math.PI * 2; return V3(cx + Math.cos(t) * a, cy + Math.sin(t) * h, z); });

// cuarterón de punta de diamante (pirámide truncada; base en z = 0, mira a +Z); UV en metros
function diamond(w, h, d, k = 0.2) {
  const a = w / 2, b = h / 2, c = a * k, e = b * k;
  const P = [[-a, -b, 0], [a, -b, 0], [a, b, 0], [-a, b, 0], [-c, -e, d], [c, -e, d], [c, e, d], [-c, e, d]];
  const pos = [];
  for (const f of [[0, 1, 5, 0, 5, 4], [1, 2, 6, 1, 6, 5], [2, 3, 7, 2, 7, 6], [3, 0, 4, 3, 4, 7], [4, 5, 6, 4, 6, 7]]) for (const i of f) pos.push(...P[i]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const uv = [];
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i], pos[i + 1]);
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
// cuarterón con su marco, en (x, y, z) girado ry
function panel(P, mat, w, h, d, x, y, z, ry) {
  const fr = [
    at(B(w, 0.02, 0.012), 0, (h - 0.02) / 2, 0.006), at(B(w, 0.02, 0.012), 0, -(h - 0.02) / 2, 0.006),
    at(B(0.02, h - 0.04, 0.012, true), (w - 0.02) / 2, 0, 0.006), at(B(0.02, h - 0.04, 0.012, true), -(w - 0.02) / 2, 0, 0.006),
  ];
  for (const g of [diamond(w - 0.04, h - 0.04, d), ...fr]) P.add(mat, at(g, x, y, z, 0, ry, 0));
}
// escudo de trofeo (la cara trasera en z = 0)
function shieldGeo(w, h, d) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, h * 0.45);
  s.quadraticCurveTo(0, h * 0.56, w / 2, h * 0.45);
  s.lineTo(w / 2, -h * 0.05);
  s.quadraticCurveTo(w / 2, -h * 0.35, 0, -h / 2);
  s.quadraticCurveTo(-w / 2, -h * 0.35, -w / 2, -h * 0.05);
  s.lineTo(-w / 2, h * 0.45);
  return ext(s, d, 0.006, 6);
}

// =====================================================================================================
// La mesa y el sillón
// =====================================================================================================
// Mesa de nogal «estilo castellano» de 152 × 82 cm, tablero a 0,78: dos pedestales con cuarterones de
// punta de diamante (de frente, +Z, el lado de las visitas, y en los costados), faldón tallado entre
// ellos; del lado del sillón (-Z), seis cajones (uno con bocallave) y el cajón del centro, alto, para
// que quepan los brazos del sillón. Encima, el tapete de cuero verde (a 0,7805). Largo en X.
export const DESK = { top: 0.78, len: 1.52, depth: 0.82, pad: { x: 0.02, z: -0.06, w: 0.7, d: 0.48, y: 0.7805 } };
export function desk(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas, top = DESK.top;
  P.add(W, at(B(DESK.len, 0.024, DESK.depth), 0, top - 0.012, 0));
  P.add(W, at(B(DESK.len - 0.03, 0.014, DESK.depth - 0.03), 0, top - 0.031, 0)); // moldura bajo el canto
  for (const s of [-1, 1]) {
    const px = s * 0.56;
    P.add(W, at(B(0.4, 0.07, 0.76), px, 0.035, 0)); // zócalo
    P.add(W, at(B(0.38, 0.672, 0.74), px, 0.406, 0)); // cuerpo (0.07 – 0.742)
    for (const y of [0.25, 0.555]) panel(P, W, 0.28, 0.25, 0.017, px, y, 0.37, 0);
    for (const z of [-0.18, 0.18]) panel(P, W, 0.3, 0.52, 0.014, s * 0.75, 0.41, z, s * Math.PI / 2);
    [0.19, 0.4, 0.61].forEach((y, k) => {
      P.add(W, at(B(0.33, 0.185, 0.016), px, y, -0.378));
      P.add(A, sw(at(sph(0.011, 5, 3), px, y, -0.39), 'brass'));
      if (s > 0 && k === 2) P.add(A, sw(at(B(0.018, 0.03, 0.003), px + 0.1, y, -0.387), 'brass'));
    });
  }
  P.add(W, at(B(0.74, 0.592, 0.022), 0, 0.446, 0.35)); // faldón (0.15 – 0.742)
  for (const x of [-0.18, 0.18]) panel(P, W, 0.3, 0.42, 0.014, x, 0.45, 0.361, 0);
  P.add(W, at(B(0.74, 0.057, 0.02), 0, 0.7135, -0.36)); // cajón del centro (0.685 – 0.742)
  P.add(W, at(B(0.66, 0.045, 0.012), 0, 0.7135, -0.374));
  for (const x of [-0.2, 0.2]) P.add(A, sw(at(sph(0.009, 5, 3), x, 0.7135, -0.383), 'brass'));
  // tapete (UV: u a lo largo; v hacia el sillón)
  const pd = DESK.pad, pad = new THREE.PlaneGeometry(pd.w, pd.d);
  pad.rotateX(-Math.PI / 2);
  P.add(A, rg(at(pad, pd.x, pd.y, pd.z), RG.pad));
  return P.build();
}

// Sillón frailero: patas rectas, chambrana, brazos planos a 0,645, asiento y respaldo de cuero cuarteado
// (el asiento conserva su forma) con clavos de latón gordos. Mira a +Z; origen, el centro del asiento
// en el suelo; 0,62 de ancho y 0,53 de fondo.
export function fraileroChair(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  const hw = 0.29, d = 0.24, seatY = 0.46, armY = 0.62, backTop = 1.12;
  for (const s of [-1, 1]) {
    P.add(W, at(B(0.045, backTop, 0.045, true), s * hw, backTop / 2, -d));
    P.add(W, at(B(0.045, armY, 0.045, true), s * hw, armY / 2, d));
    P.add(W, at(B(0.065, 0.025, 0.56), s * hw, armY + 0.0125, 0.02));
    P.add(W, at(B(0.025, 0.035, 2 * d), s * hw, 0.12, 0));
    P.add(W, at(B(0.03, 0.05, 2 * d), s * hw, seatY - 0.035, 0));
    P.add(W, uvm(at(lath([[0, 0], [0.026, 0], [0.028, 0.012], [0.016, 0.03], [0.021, 0.046], [0, 0.068]], 8), s * hw, backTop, -d), 0.15, 0.07));
  }
  P.add(W, at(B(2 * hw, 0.1, 0.022), 0, 0.16, d)); // chambrana
  P.add(W, at(B(2 * hw, 0.035, 0.025), 0, 0.12, -d));
  P.add(W, at(B(2 * hw, 0.05, 0.03), 0, seatY - 0.035, d));
  P.add(W, at(B(2 * hw, 0.05, 0.03), 0, seatY - 0.035, -d));
  P.add(W, at(B(2 * hw, 0.07, 0.03), 0, backTop - 0.06, -d)); // travesaños del respaldo
  P.add(W, at(B(2 * hw, 0.035, 0.03), 0, 0.6, -d));
  // asiento de cuero, hundido en el centro, con la vuelta por delante
  const seat = new THREE.PlaneGeometry(2 * hw - 0.03, 2 * d + 0.02, 6, 6);
  seat.rotateX(-Math.PI / 2);
  const sp = seat.attributes.position;
  for (let i = 0; i < sp.count; i++) { const u = sp.getX(i) / hw, v = sp.getZ(i) / d; sp.setY(i, -0.02 * Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v)); }
  seat.computeVertexNormals();
  P.add(A, rg(at(seat, 0, seatY, 0), RG.leather, [0.05, 0.05, 0.95, 0.6]));
  P.add(A, rg(at(new THREE.PlaneGeometry(2 * hw - 0.03, 0.055), 0, seatY - 0.03, d + 0.016), RG.leather, [0.05, 0.0, 0.95, 0.05]));
  // respaldo, algo vencido
  const back = new THREE.PlaneGeometry(2 * hw - 0.045, 0.43, 6, 6), bp = back.attributes.position;
  for (let i = 0; i < bp.count; i++) { const u = bp.getX(i) / hw, v = bp.getY(i) / 0.215; bp.setZ(i, -0.022 * Math.max(0, 1 - u * u) * Math.max(0, 1 - v * v)); }
  back.computeVertexNormals();
  P.add(A, rg(at(back, 0, 0.835, -d + 0.004), RG.leather, [0.05, 0.62, 0.95, 0.98]));
  // clavos de latón
  const nail = () => sw(new THREE.SphereGeometry(0.0085, 5, 2, 0, Math.PI * 2, 0, Math.PI / 2), 'brass');
  for (let i = 0; i < 9; i++) {
    const x = -hw + 0.045 + (i * (2 * hw - 0.09)) / 8;
    P.add(A, at(nail(), x, 1.048, -d + 0.012, Math.PI / 2));
    P.add(A, at(nail(), x, 0.622, -d + 0.012, Math.PI / 2));
    P.add(A, at(nail(), x, seatY - 0.03, d + 0.018, Math.PI / 2));
  }
  return P.build();
}

// =====================================================================================================
// Encima de la mesa
// =====================================================================================================
// Máquina de escribir de oficina de los cincuenta (a lo Hispano Olivetti, verde gris martelé): la de
// Blender (glb: la escena de typewriter.glb, una malla y el nodo 'tw_sheet') o, si falta, una sencilla
// (30 × 30 × 8 cm). Mira a +Z (el teclado); origen en la mesa. sheet = dónde sale la hoja del rodillo:
// plano XY con el borde de abajo en el origen, sube por +Y (inclinada hacia atrás) y su cara (+Z) mira
// a quien escribe.
export function typewriter(R, glb = null) {
  const model = glb ? typewriterGLB(glb) : null;
  if (model) return model;
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  const sh = new THREE.Shape();
  sh.moveTo(0.15, 0); sh.lineTo(0.15, 0.016); sh.lineTo(0.06, 0.048); sh.lineTo(-0.07, 0.058); sh.lineTo(-0.15, 0.058); sh.lineTo(-0.15, 0); sh.lineTo(0.15, 0);
  const body = ext(sh, 0.282, 0.004, 2);
  body.rotateY(-Math.PI / 2);
  body.translate(0.141, 0, 0);
  P.add(A, sw(body, 'olivetti'));
  const slope = Math.atan2(0.032, 0.09);
  const kb = new THREE.PlaneGeometry(0.26, 0.085);
  P.add(A, rg(at(kb, 0, 0.032 + Math.cos(slope) * 0.0055, 0.105 + Math.sin(slope) * 0.0055, -Math.PI / 2 + slope), RG.keys));
  P.add(A, sw(at(B(0.13, 0.006, 0.014), 0, 0.016, 0.16), 'keyBlack')); // barra espaciadora
  // carro: rodillo de goma con sus mandos, sujetapapeles, palanca de retorno y la mesa del papel
  P.add(A, sw(at(B(0.3, 0.026, 0.05), 0, 0.072, -0.1), 'olivettiDark'));
  P.add(A, sw(at(cyl(0.016, 0.016, 0.25, 12), 0, 0.094, -0.095, 0, 0, Math.PI / 2), 'rubber'));
  for (const s of [-1, 1]) P.add(A, sw(at(cyl(0.019, 0.019, 0.014, 10), s * 0.142, 0.094, -0.095, 0, 0, Math.PI / 2), 'olivettiDark'));
  P.add(A, sw(at(cyl(0.0022, 0.0022, 0.22, 6), 0, 0.107, -0.074, 0, 0, Math.PI / 2), 'nickel'));
  P.add(A, sw(taper([[-0.15, 0.09, -0.085], [-0.166, 0.1, -0.05], [-0.17, 0.106, -0.012]], 0.003, 0.0024, 6, 5), 'nickel'));
  P.add(A, sw(at(B(0.22, 0.003, 0.07), 0, 0.118, -0.137, 0.6), 'olivetti'));
  for (const s of [-1, 1]) P.add(A, sw(at(cyl(0.024, 0.024, 0.005, 12), s * 0.085, 0.0605, -0.035), 'olivettiDark'));
  return { group: P.build(), sheet: { pos: V3(0, 0.11, -0.1), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.26, 0, 0)) } };
}
// la de Blender: una copia (comparte malla y material) y la pose de la hoja, en sus coordenadas
function typewriterGLB(src) {
  const group = src.clone(true);
  let mesh = null, node = null;
  group.traverse((o) => { if (o.isMesh && !mesh) mesh = o; if (o.name === 'tw_sheet') node = o; });
  if (!mesh || !node) return null;
  group.position.set(0, 0, 0);
  group.quaternion.identity();
  group.scale.setScalar(1);
  group.updateMatrixWorld(true);
  const pos = V3(0, 0, 0), quat = new THREE.Quaternion();
  new THREE.Matrix4().copy(group.matrixWorld).invert().multiply(node.matrixWorld).decompose(pos, quat, V3(1, 1, 1));
  return { group, sheet: { pos, quat } };
}

// secante de balancín: base curva forrada de papel secante, tapa y pomo de latón (largo en X)
export function blotter(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  const sh = new THREE.Shape();
  sh.moveTo(-0.075, 0.014); sh.quadraticCurveTo(0, -0.012, 0.075, 0.014); sh.lineTo(0.075, 0.024); sh.lineTo(-0.075, 0.024); sh.lineTo(-0.075, 0.014);
  P.add(W, at(ext(sh, 0.062, 0, 8), 0, 0.0015, -0.031));
  const bl = new THREE.Shape();
  bl.moveTo(-0.078, 0.013); bl.quadraticCurveTo(0, -0.0135, 0.078, 0.013); bl.lineTo(0.078, 0.0165); bl.quadraticCurveTo(0, -0.0095, -0.078, 0.0165); bl.lineTo(-0.078, 0.013);
  P.add(A, sw(at(ext(bl, 0.066, 0, 8), 0, 0.0015, -0.033), 'blotting'));
  P.add(W, at(B(0.15, 0.008, 0.058), 0, 0.03, 0));
  P.add(A, sw(at(lath([[0, 0], [0.006, 0], [0.004, 0.012], [0.009, 0.02], [0.011, 0.028], [0.006, 0.036], [0, 0.038]], 10), 0, 0.034, 0), 'brass'));
  return P.build();
}

// escribanía: bandeja de latón con patitas, dos tinteros (uno con la tapa abierta) y la plumilla
export function inkstand(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(at(new RoundedBoxGeometry(0.22, 0.012, 0.13, 1, 0.004), 0, 0.012, 0), 'brass'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add(A, sw(at(sph(0.006, 4, 3), sx * 0.095, 0.005, sz * 0.05), 'brass'));
  [-1, 1].forEach((sx, k) => {
    const x = sx * 0.05;
    P.add(A, sw(at(new RoundedBoxGeometry(0.048, 0.042, 0.048, 1, 0.006), x, 0.039, -0.018), 'inkGlass'));
    P.add(A, sw(at(cyl(0.017, 0.019, 0.008, 12), x, 0.064, -0.018), 'brass'));
    const lid = at(cyl(0.021, 0.021, 0.004, 12), 0, 0, 0.021);
    P.add(A, sw(at(lid, x, 0.07, -0.039, k ? -1.1 : 0), 'brass'));
  });
  P.add(A, sw(at(cyl(0.004, 0.004, 0.17, 6), 0, 0.022, 0.042, 0, 0, Math.PI / 2 + 0.05), 'black'));
  P.add(A, sw(at(cyl(0.0012, 0.004, 0.022, 6), 0.096, 0.0172, 0.042, 0, 0, Math.PI / 2 + 0.05), 'nickel'));
  return P.build();
}

// cenicero hecho con el culote de una vaina de obús, con la ceniza y la colilla del puro en el borde
export function shellAshtray(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas, rnd = mulberry32(36);
  P.add(A, sw(lath([[0, 0], [0.05, 0], [0.051, 0.007], [0.046, 0.009], [0.045, 0.062], [0.042, 0.063], [0.041, 0.014], [0, 0.014]], 18), 'brass'));
  P.add(A, sw(at(new THREE.CircleGeometry(0.041, 16), 0, 0.0145, 0, -Math.PI / 2), 'ashDark'));
  for (let i = 0; i < 3; i++) P.add(A, sw(at(sph(0.008, 5, 3), (rnd() - 0.5) * 0.04, 0.016, (rnd() - 0.5) * 0.04, 0, 0, 0, 1, 0.4, 1), 'ash'));
  P.add(A, sw(at(cyl(0.0085, 0.008, 0.055, 10), 0.03, 0.064, 0.006, 0, 0.3, Math.PI / 2 - 0.12), 'cigar'));
  P.add(A, sw(at(cyl(0.0081, 0.0078, 0.012, 10), 0.0, 0.06, 0.015, 0, 0.3, Math.PI / 2 - 0.12), 'ash'));
  return P.build();
}

// botella de coñac (vidrio oscuro, cápsula dorada, etiqueta)
export function cognacBottle(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(lath([[0, 0], [0.04, 0], [0.042, 0.006], [0.042, 0.17], [0.036, 0.205], [0.016, 0.235], [0.0145, 0.262], [0.0165, 0.27], [0.0165, 0.28], [0, 0.28]], 14), 'bottle'));
  P.add(A, sw(at(cyl(0.0172, 0.0172, 0.034, 14), 0, 0.265, 0), 'gold'));
  P.add(A, rg(at(new THREE.CylinderGeometry(0.0426, 0.0426, 0.085, 16, 1, true, -0.75, 1.5), 0, 0.1, 0), RG.label));
  return P.build();
}

// copa de balón (el cristal va aparte, transparente: glass) con un culo de coñac
export function balloonGlass(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(lath([[0, 0.0445], [0.021, 0.0465], [0.031, 0.056], [0, 0.056]], 16), 'cognac'));
  const glass = lath([[0, 0], [0.034, 0], [0.035, 0.003], [0.006, 0.006], [0.004, 0.03], [0.02, 0.042], [0.045, 0.07], [0.042, 0.1], [0.03, 0.118], [0.029, 0.118], [0.041, 0.1], [0.044, 0.07], [0.02, 0.045], [0, 0.044]], 20);
  return { group: P.build(), glass: [glass] };
}

// Banderín de sobremesa como los de los despachos: peana torneada de nogal, asta de latón con su remate
// de lanza y el travesaño del que cuelga el paño (así se ve entero), de satén, con su caída, sus pliegues
// y el fleco de oro abajo y en el vuelo. El paño (cloth, con las mangas y el fleco: una malla, sin lote)
// mide 0,21 × 0,14 (2:3) y mira a +Z; el asta, en el origen. Sus UV, las zonas de FLAG.
export const TABLE_FLAG = { w: 0.21, h: 0.14, top: 0.437, bar: 0.443, fringe: 0.016 };
export function tableFlag(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas, { w, bar } = TABLE_FLAG;
  P.add(W, uvm(lath([[0, 0], [0.046, 0], [0.047, 0.008], [0.04, 0.014], [0.034, 0.024], [0.016, 0.03], [0.012, 0.036], [0, 0.037]], 18), 0.25, 0.04));
  P.add(A, sw(at(cyl(0.0042, 0.0048, 0.012, 10), 0, 0.042, 0), 'brass')); // la virola
  P.add(A, sw(at(cyl(0.0027, 0.0027, bar - 0.04, 8), 0, (bar + 0.04) / 2, 0), 'brass'));
  P.add(A, sw(at(cyl(0.0036, 0.0036, 0.01, 8), 0, bar, 0), 'brass')); // la cruceta
  P.add(A, sw(at(lath([[0, 0], [0.0036, 0], [0.0062, 0.008], [0.0042, 0.016], [0.0012, 0.026], [0, 0.03]], 10), 0, bar + 0.005, 0), 'brass'));
  P.add(A, sw(at(cyl(0.0021, 0.0021, w + 0.012, 6), (w + 0.012) / 2, bar, 0, 0, 0, Math.PI / 2), 'brass'));
  P.add(A, sw(at(sph(0.0042, 8, 6), w + 0.014, bar, 0), 'brass'));
  const group = P.build();
  const cloth = new THREE.Mesh(flagClothGeometry(), S.flag);
  cloth.name = 'tableFlagCloth';
  cloth.userData.dynamic = true;
  cloth.castShadow = false;
  cloth.receiveShadow = true;
  group.add(cloth);
  return { group, cloth };
}

// El paño colgado: atado arriba al travesaño y por el lado del asta; los pliegues crecen hacia abajo y
// hacia el vuelo, y la esquina libre cede un poco. Con las dos mangas (asta y travesaño) y el fleco.
function flagClothGeometry() {
  const { w, h, top, bar, fringe } = TABLE_FLAG, [TW, TH] = FLAG.px, [, , CW, CH] = FLAG.cloth, [, FY, FW, FH] = FLAG.fringe, [, SY, , SH] = FLAG.sleeve;
  const nx = 28, ny = 18, x0 = 0.0052, T = Math.PI * 2;
  const vt = (py) => 1 - py / TH;
  const P = (u, t) => {
    const a = 0.0078 * Math.min(1, u / 0.2) * (0.12 + 0.88 * t ** 0.8);
    const z = a * (0.64 * Math.sin(T * (1.3 * u + 0.1 * t) + 0.5) + 0.36 * Math.sin(T * (2.45 * u - 0.18 * t) + 1.9))
      + 0.0011 * Math.sin(T * u * 13) * (1 - t) ** 6; // fruncido en el travesaño
    return [x0 + u * (w - x0) * (1 - 0.022 * t * u), top - t * h - 0.007 * u ** 1.6 * t * t, z];
  };
  const grid = (cols, rows, fn) => {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [p, q] = fn(i / cols, j / rows); pos.push(...p); uv.push(...q); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  // el paño (j: de arriba abajo)
  const parts = [grid(nx, ny, (u, t) => [P(u, t), [(u * CW) / TW, vt(t * CH)]])];
  // el fleco de abajo: cuelga a plomo desde el canto (la cabecilla monta un poco sobre la tela)
  const fv = (f) => vt(FY + f * FH);
  parts.push(grid(nx, 1, (u, f) => { const [x, y, z] = P(u, 1); return [[x, y + 0.002 - f * fringe, z + 0.0004], [(u * FW) / TW, fv(f)]]; }));
  // el del vuelo: sale del canto hacia fuera, algo caído
  parts.push(grid(ny, 1, (t, f) => { const [x, y, z] = P(1, t); return [[x - 0.002 + f * fringe * 0.9, y - f * fringe * 0.42, z], [(t * (h / w) * FW) / TW, fv(f)]]; }));
  // las mangas del asta y del travesaño
  const sleeve = (len, r) => {
    const g = new THREE.CylinderGeometry(r, r, len, 8, 1, true), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.2, vt(SY + (1 - uv.getY(i)) * SH));
    return g;
  };
  parts.push(at(sleeve(h + bar - top + 0.002, 0.0046), 0, top - h / 2 + (bar - top) / 2 + 0.001, 0));
  parts.push(at(sleeve(w - x0, 0.0044), x0 + (w - x0) / 2, bar, 0, 0, 0, Math.PI / 2));
  return mergeGeometries(parts, false);
}

// flexo negro de brazos articulados, la tulipa doblada hacia delante y abajo (hacia +Z); bombilla fundida
export function flexo(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(lath([[0, 0], [0.072, 0], [0.07, 0.012], [0.05, 0.022], [0.012, 0.026], [0, 0.026]], 14), 'paintBlack'));
  const b0 = V3(0, 0.03, -0.02), b1 = V3(0, 0.37, 0.06), b2 = V3(0, 0.33, 0.3);
  for (const s of [-1, 1]) {
    P.add(A, sw(rod(b0.clone().setX(s * 0.008), b1.clone().setX(s * 0.008), 0.0035), 'paintBlack'));
    P.add(A, sw(rod(b1.clone().setX(s * 0.008), b2.clone().setX(s * 0.008), 0.003), 'paintBlack'));
  }
  P.add(A, sw(rod(V3(0, 0.08, 0.0), V3(0, 0.3, 0.05), 0.0055), 'nickel')); // muelle
  for (const p of [b0, b1, b2]) P.add(A, sw(at(cyl(0.011, 0.011, 0.026, 10), p.x, p.y, p.z, 0, 0, Math.PI / 2), 'paintBlack'));
  const tilt = -0.6;
  P.add(A, sw(at(lath([[0.07, -0.125], [0.062, -0.1], [0.03, -0.03], [0.022, 0], [0, 0.005]], 16), b2.x, b2.y, b2.z, tilt), 'paintBlack'));
  P.add(A, sw(at(lath([[0, -0.01], [0.019, -0.008], [0.027, -0.034], [0.066, -0.124]], 16), b2.x, b2.y, b2.z, tilt), 'porcelain'));
  const bulb = at(sph(0.021, 8, 6), 0, -0.055, 0);
  P.add(A, sw(at(bulb, b2.x, b2.y, b2.z, tilt), 'bulbGlass'));
  return P.build();
}

// =====================================================================================================
// En las paredes
// =====================================================================================================
// armero: tabla de nogal con dos tacos (con su tope) donde descansa la escopeta. Origen en la pared,
// en el centro de la tabla; pegs = [x, y del centro del taco] (radio 0,013)
export function gunRack(R, { len = 1.05, pegs = [[-0.3, 0.018], [0.3, -0.023]] } = {}) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  P.add(W, at(B(len, 0.12, 0.022), 0, 0, 0.011));
  P.add(W, at(B(len - 0.03, 0.09, 0.008), 0, 0, 0.026));
  for (const [px, py] of pegs) {
    P.add(W, uvm(at(cyl(0.013, 0.014, 0.1, 10), px, py, 0.08, Math.PI / 2), 0.08, 0.1));
    P.add(W, uvm(at(cyl(0.009, 0.01, 0.032, 8), px, py + 0.02, 0.122), 0.06, 0.03));
  }
  for (const sx of [-1, 1]) P.add(A, sw(at(cyl(0.006, 0.006, 0.003, 8), sx * (len / 2 - 0.04), 0, 0.031, Math.PI / 2), 'brass'));
  return P.build();
}

// gancho de hierro forjado; seat = donde se apoya lo que cuelga
export function wallHook(R, len = 0.07) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(at(cyl(0.014, 0.016, 0.005, 10), 0, 0, 0.0025, Math.PI / 2), 'iron'));
  P.add(A, sw(taper([[0, 0, 0.004], [0, -0.006, len * 0.55], [0, 0.004, len * 0.95], [0, 0.024, len * 0.9]], 0.0042, 0.003, 12, 6), 'iron'));
  P.add(A, sw(at(sph(0.0045, 6, 4), 0, 0.025, len * 0.88), 'iron'));
  return { group: P.build(), seat: V3(0, -0.006, len * 0.55) };
}

// clavo suelto en la pared
export function wallNail(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(at(cyl(0.0022, 0.0022, 0.02, 6), 0, 0, 0.01, Math.PI / 2), 'rust'));
  P.add(A, sw(at(cyl(0.005, 0.005, 0.0025, 8), 0, 0, 0.02, Math.PI / 2), 'rust'));
  return P.build();
}

// repisa de pared con dos ménsulas (la cara de arriba en y = 0.011)
export function wallShelf(R, w = 0.58, d = 0.19) {
  const S = studyMats(R), P = new Parts(), W = S.walnut;
  P.add(W, at(B(w, 0.022, d), 0, 0, d / 2));
  const br = new THREE.Shape();
  br.moveTo(0, 0); br.lineTo(0.13, 0); br.quadraticCurveTo(0.12, -0.05, 0, -0.12); br.lineTo(0, 0);
  for (const s of [-1, 1]) {
    const g = ext(br, 0.018, 0.002, 6);
    g.rotateY(-Math.PI / 2);
    P.add(W, g.translate(s * (w / 2 - 0.06) + 0.009, -0.011, 0));
  }
  return P.build();
}

// Trofeos de repuesto (si no están los de Blender). Origen en la pared, mirando a +Z.
export function antlerShield(R) { // ciervo: cornamenta de tubos que se afinan sobre su escudo
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  P.add(W, shieldGeo(0.38, 0.52, 0.026));
  P.add(A, sw(at(sph(1, 10, 8), 0, 0.03, 0.08, 0, 0, 0, 0.075, 0.12, 0.1), 'furDark'));
  P.add(A, sw(at(sph(1, 10, 8), 0, 0.15, 0.07, 0, 0, 0, 0.055, 0.04, 0.05), 'bone'));
  for (const s of [-1, 1]) {
    const beam = [[s * 0.03, 0.17, 0.07], [s * 0.1, 0.3, 0.1], [s * 0.2, 0.5, 0.14], [s * 0.26, 0.68, 0.14], [s * 0.24, 0.8, 0.12]];
    P.add(A, sw(taper(beam, 0.017, 0.006, 16, 6), 'antler'));
    const c = curve(beam);
    for (const [t, dx, dy, dz] of [[0.12, 0.03, 0.05, 0.12], [0.35, 0.02, 0.07, 0.1], [0.62, -0.05, 0.12, 0.05], [0.85, 0.04, 0.1, 0]]) {
      const p = c.getPointAt(t);
      P.add(A, sw(taper([p, V3(p.x + s * dx * 0.5, p.y + dy * 0.5, p.z + dz * 0.5), V3(p.x + s * dx, p.y + dy, p.z + dz)], 0.009, 0.003, 6, 5), 'antler'));
    }
  }
  return P.build();
}

export function roePlaque(R) { // corzo: cráneo y cuernas en su placa oval
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  const ov = new THREE.Shape();
  ov.absellipse(0, 0, 0.075, 0.1, 0, Math.PI * 2, false, 0);
  P.add(W, ext(ov, 0.018, 0.004, 16));
  P.add(A, sw(at(sph(1, 10, 8), 0, 0.02, 0.026, 0, 0, 0, 0.032, 0.05, 0.02), 'bone'));
  for (const s of [-1, 1]) {
    const beam = [[s * 0.014, 0.06, 0.035], [s * 0.022, 0.14, 0.05], [s * 0.026, 0.22, 0.06], [s * 0.022, 0.26, 0.058]];
    P.add(A, sw(taper(beam, 0.0075, 0.0025, 10, 5), 'antler'));
    const c = curve(beam);
    for (const [t, dz, dy] of [[0.45, 0.04, 0.03], [0.7, -0.03, 0.04]]) { const p = c.getPointAt(t); P.add(A, sw(taper([p, V3(p.x, p.y + dy, p.z + dz)], 0.004, 0.0018, 4, 4), 'antler')); }
  }
  P.add(A, sw(at(B(0.04, 0.012, 0.002), 0, -0.07, 0.023), 'brass'));
  return P.build();
}

export function tuskShield(R) { // navajas de jabalí cruzadas en un escudito
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  P.add(W, shieldGeo(0.19, 0.25, 0.02));
  for (const s of [-1, 1]) {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI * 1.1; pts.push([s * (0.02 + Math.sin(a) * 0.05), 0.04 - (1 - Math.cos(a)) * 0.05 + i * 0.002, 0.03 + Math.sin(a) * 0.02]); }
    P.add(A, sw(taper(pts, 0.009, 0.0015, 16, 6), 'tusk'));
  }
  P.add(A, sw(at(B(0.05, 0.014, 0.002), 0, -0.085, 0.022), 'brass'));
  return P.build();
}

export function partridgeFallback(R) { // perdiz disecada sobre su peana (origen: la base)
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  P.add(W, uvm(lath([[0, 0], [0.05, 0], [0.052, 0.012], [0.04, 0.02], [0.036, 0.05], [0.045, 0.06], [0, 0.066]], 14), 0.3, 0.07));
  for (const s of [-1, 1]) P.add(A, sw(taper([[s * 0.012, 0.066, 0], [s * 0.014, 0.1, 0.005]], 0.003, 0.0025, 3, 4), 'beakRed'));
  P.add(A, sw(at(sph(1, 12, 8), 0, 0.15, 0, 0.25, 0, 0, 0.06, 0.065, 0.1), 'birdGrey'));
  P.add(A, sw(at(sph(1, 10, 6), 0, 0.13, 0.02, 0.25, 0, 0, 0.052, 0.05, 0.075), 'birdOchre'));
  P.add(A, sw(at(sph(0.03, 10, 8), 0, 0.235, 0.075), 'birdGrey'));
  P.add(A, sw(at(cyl(0, 0.008, 0.02, 5), 0, 0.235, 0.105, Math.PI / 2), 'beakRed'));
  P.add(A, sw(at(sph(1, 8, 6), 0, 0.16, -0.1, -0.4, 0, 0, 0.035, 0.012, 0.06), 'birdOchre'));
  return P.build();
}

// Capa parda alistana colgada de su gancho por la capucha: cuerpo hasta 0,4 del suelo, esclavina sobre
// los hombros y la capucha alzada con su hueco negro. De lado, desde la puerta, es alguien de pie con la
// capucha puesta. Espalda contra la pared (z = 0), mira a +Z; ~0,66 de ancho y 0,3 de fondo.
export function capaParda(R) {
  const S = studyMats(R), P = new Parts(), C = S.cloth, A = S.atlas;
  const n = 28;
  // anillo en D: delante media elipse con pliegues; detrás, plano contra la pared
  const ringD = (y, a, b, fold, ph) => Array.from({ length: n }, (_, j) => {
    const t = (j / n) * Math.PI * 2, front = t <= Math.PI + 1e-6;
    const f = front ? 1 + fold * (0.6 * Math.sin(t * 7 + ph) + 0.4 * Math.sin(t * 13 + ph * 2.3)) * Math.sin(t) : 1;
    return V3(Math.cos(t) * a * f, y, front ? Math.max(0.012, Math.sin(t) * b * f) : 0.012);
  });
  const body = [[0.4, 0.33, 0.29, 0.12], [0.55, 0.325, 0.285, 0.11], [0.75, 0.315, 0.275, 0.09], [0.95, 0.3, 0.265, 0.07], [1.15, 0.285, 0.255, 0.05], [1.32, 0.27, 0.245, 0.032], [1.48, 0.25, 0.235, 0.015]]
    .map(([y, a, b, f]) => ringD(y, a, b, f, 0.7));
  body[0].forEach((p, j) => { p.y += 0.025 * Math.sin(j * 1.7) + 0.012 * Math.sin(j * 4.1); }); // bajo desigual
  P.add(C, ringsGeo(body));
  const escl = [[1.37, 0.3, 0.285, 0.035], [1.45, 0.285, 0.272, 0.02], [1.53, 0.255, 0.25, 0.012], [1.59, 0.2, 0.215, 0.006], [1.635, 0.13, 0.165, 0], [1.655, 0.1, 0.14, 0]]
    .map(([y, a, b, f]) => ringD(y, a, b, f, 2.1));
  escl[0].forEach((p, j) => { const t = (j / n) * Math.PI * 2; p.y += (t <= Math.PI ? -0.035 * Math.sin(t) : 0) + 0.01 * Math.sin(j * 2.3); });
  P.add(C, ringsGeo(escl));
  P.add(C, ringsGeo([[1.62, 0.13, 0.16], [1.7, 0.15, 0.19], [1.79, 0.155, 0.2], [1.87, 0.14, 0.185], [1.93, 0.105, 0.145], [1.97, 0.055, 0.085], [1.985, 0.012, 0.02]]
    .map(([y, a, b]) => ringD(y, a, b, 0, 0)), { capEnd: true }));
  // el hueco de la capucha y su vuelta de paño
  P.add(A, sw(at(sph(1, 10, 8), 0, 1.765, 0.186, -0.1, 0, 0, 0.066, 0.104, 0.034), 'hoodVoid'));
  // el gancho, asomando por detrás de la capucha
  P.add(A, sw(taper([[0, 1.95, 0.002], [0, 1.94, 0.04], [0, 1.965, 0.062], [0, 1.99, 0.055]], 0.005, 0.004, 8, 5), 'iron'));
  return P.build();
}

// Vara de alcalde: caña negra de 93 cm, contera de latón, puño dorado y cordón con dos borlas negro y oro.
// En vertical, de y = 0 a 0.93; las borlas hacia +Z.
export function varaAlcalde(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(at(cyl(0.0102, 0.0096, 0.85, 10), 0, 0.455, 0), 'lacquer'));
  P.add(A, sw(lath([[0, 0], [0.004, 0], [0.0105, 0.012], [0.0108, 0.032], [0.0098, 0.034], [0, 0.034]], 10), 'brass'));
  P.add(A, sw(at(lath([[0, 0], [0.011, 0], [0.013, 0.006], [0.011, 0.012], [0.016, 0.022], [0.022, 0.038], [0.019, 0.052], [0.008, 0.06], [0.004, 0.068], [0, 0.07]], 10), 0, 0.86, 0), 'gold'));
  P.add(A, sw(at(torus(0.0122, 0.0022, 5, 14), 0, 0.84, 0, Math.PI / 2), 'tasselGold'));
  for (const [dx, len] of [[-0.012, 0.18], [0.014, 0.15]]) {
    const head = V3(dx, 0.835 - len, 0.016);
    P.add(A, sw(taper([V3(dx * 0.6, 0.835, 0.012), V3(dx * 0.9, 0.835 - len * 0.5, 0.016), head], 0.0016, 0.0016, 8, 4), 'tasselBlack'));
    P.add(A, sw(at(sph(0.0075, 6, 4), head.x, head.y, head.z), 'tasselGold'));
    P.add(A, sw(at(cyl(0.005, 0.011, 0.045, 8), head.x, head.y - 0.027, head.z), 'tasselBlack'));
    P.add(A, sw(at(torus(0.0058, 0.0016, 4, 10), head.x, head.y - 0.008, head.z, Math.PI / 2), 'tasselGold'));
  }
  return P.build();
}

// Fusta y vergajo colgados de un clavo (origen: el clavo en la pared; cuelgan hacia -Y, pegados a ella)
export function cropAndPizzle(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  P.add(A, sw(at(cyl(0.0025, 0.0025, 0.03, 6), 0, 0, 0.015, Math.PI / 2), 'iron'));
  P.add(A, sw(at(cyl(0.0055, 0.0055, 0.003, 10), 0, 0, 0.03, Math.PI / 2), 'iron'));
  // fusta: presilla, mango, varilla que se afina y la pala
  const cx = -0.012;
  P.add(A, sw(at(torus(0.026, 0.0028, 4, 12), -0.006, -0.026, 0.012, 0, 0, 0.15), 'leatherBrown'));
  P.add(A, sw(at(cyl(0.0085, 0.0075, 0.12, 8), cx, -0.115, 0.012), 'leatherBlack'));
  P.add(A, sw(taper([[cx, -0.175, 0.012], [cx + 0.004, -0.42, 0.011], [cx + 0.01, -0.66, 0.009]], 0.0055, 0.0024, 14, 5), 'leatherBlack'));
  P.add(A, sw(at(B(0.012, 0.035, 0.0025), cx + 0.011, -0.68, 0.009), 'leatherBlack'));
  // vergajo: presilla, puño forrado y la verga seca, retorcida
  const vx = 0.016;
  P.add(A, sw(at(torus(0.022, 0.003, 4, 10), vx * 0.5, -0.022, 0.016, 0, 0, -0.2), 'leatherTan'));
  P.add(A, sw(at(cyl(0.0125, 0.012, 0.1, 8), vx, -0.095, 0.016), 'leatherTan'));
  for (const y of [-0.055, -0.095, -0.135]) P.add(A, sw(at(torus(0.0128, 0.0018, 3, 8), vx, y, 0.016, Math.PI / 2), 'leatherBrown'));
  const path = [[vx, -0.145, 0.016], [vx + 0.006, -0.3, 0.017], [vx - 0.002, -0.5, 0.015], [vx + 0.008, -0.72, 0.012]];
  P.add(A, sw(taper(path, 0.011, 0.0045, 24, 6), 'pizzle'));
  const c = curve(path), hel = [];
  for (let i = 0; i <= 60; i++) { const t = i / 60, o = c.getPointAt(t), r = 0.011 + (0.0045 - 0.011) * t, a = t * Math.PI * 2 * 9; hel.push(V3(o.x + Math.cos(a) * r, o.y, o.z + Math.sin(a) * r)); }
  P.add(A, sw(taper(hel, 0.0022, 0.0012, 50, 3), 'pizzle'));
  return P.build();
}

// Reloj de pared de péndulo, parado (por defecto a las doce menos veinte). Espalda en z = 0, mira a +Z;
// origen en el centro de la caja (0,72 de alto). pendulum: aparte (sin lote), por si echa a andar.
export function wallClock(R, { h = 11, m = 40 } = {}) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  const w = 0.32, d = 0.13, dy = 0.175;
  P.add(W, at(B(w, 0.3, d), 0, 0.17, d / 2));
  P.add(W, at(B(w + 0.04, 0.035, d + 0.02), 0, 0.3375, (d + 0.02) / 2));
  const ped = new THREE.Shape();
  ped.moveTo(-0.17, 0); ped.lineTo(0.17, 0); ped.lineTo(0, 0.07); ped.lineTo(-0.17, 0);
  P.add(W, at(ext(ped, 0.03, 0.004, 1), 0, 0.355, d - 0.035));
  P.add(A, sw(at(lath([[0, 0], [0.012, 0], [0.008, 0.02], [0.012, 0.03], [0, 0.05]], 8), 0, 0.425, d - 0.02), 'gold'));
  for (const s of [-1, 1]) P.add(W, at(B(0.024, 0.36, d, true), s * (w / 2 - 0.012), -0.16, d / 2));
  P.add(W, at(B(w, 0.045, d), 0, -0.3625, d / 2));
  P.add(W, at(B(w - 0.04, 0.36, 0.01), 0, -0.16, 0.005));
  for (const y of [-0.035, -0.325]) P.add(W, at(B(w - 0.03, 0.022, 0.016), 0, y, d - 0.008));
  for (const s of [-1, 1]) P.add(W, at(B(0.022, 0.27, 0.016, true), s * (w / 2 - 0.026), -0.18, d - 0.008));
  P.add(A, sw(at(lath([[0, -0.05], [0.012, -0.03], [0.02, -0.01], [0.022, 0], [0, 0]], 8), 0, -0.385, d / 2), 'gold'));
  P.add(A, rg(at(new THREE.CircleGeometry(0.1, 32), 0, dy, d + 0.001), RG.dial));
  P.add(A, sw(at(torus(0.103, 0.007, 5, 24), 0, dy, d + 0.002), 'brass'));
  const hand = (len, wd, ang, z) => { const g = B(wd, len, 0.0015); g.translate(0, len / 2 - 0.012, 0); return at(g, 0, dy, z, 0, 0, ang); };
  P.add(A, sw(hand(0.062, 0.0065, -(((h % 12) + m / 60) / 12) * Math.PI * 2, d + 0.004), 'iron'));
  P.add(A, sw(hand(0.088, 0.0042, -(m / 60) * Math.PI * 2, d + 0.0058), 'iron'));
  P.add(A, sw(at(cyl(0.006, 0.006, 0.006, 10), 0, dy, d + 0.006, Math.PI / 2), 'brass'));
  const group = P.build();
  const pp = new Parts();
  pp.add(A, sw(at(B(0.005, 0.26, 0.002), 0, -0.13, 0), 'brass'));
  pp.add(A, sw(at(cyl(0.045, 0.045, 0.008, 18), 0, -0.26, 0, Math.PI / 2), 'brass'));
  const pendulum = pp.build();
  pendulum.position.set(0, 0, d * 0.5);
  pendulum.userData.dynamic = true;
  group.add(pendulum);
  return { group, pendulum };
}

// =====================================================================================================
// En el suelo
// =====================================================================================================
// Botas de montar altas, de pie (el par centrado en el origen, punteras hacia +Z)
export function ridingBoots(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  const sole = new THREE.Shape();
  sole.moveTo(-0.036, -0.08);
  sole.lineTo(0.036, -0.08); sole.quadraticCurveTo(0.05, 0.06, 0.044, 0.15); sole.quadraticCurveTo(0.03, 0.225, 0, 0.226);
  sole.quadraticCurveTo(-0.03, 0.225, -0.044, 0.15); sole.quadraticCurveTo(-0.05, 0.06, -0.036, -0.08);
  [[-0.068, 0.06, 0], [0.068, -0.05, 0.02]].forEach(([ox, ry, oz]) => {
    const parts = [];
    parts.push(sw(ringsGeo([[0.085, 0.046, 0.06, -0.01], [0.14, 0.041, 0.051, -0.012], [0.24, 0.05, 0.058, -0.008], [0.36, 0.058, 0.068, -0.01], [0.46, 0.06, 0.07, -0.012], [0.475, 0.061, 0.071, -0.012]]
      .map(([y, a, b, cz]) => ringY(y, a, b, 0, cz, 16))), 'leatherBlack'));
    parts.push(sw(at(new THREE.CircleGeometry(1, 16), 0, 0.462, -0.012, -Math.PI / 2, 0, 0, 0.056, 0.066, 1), 'black'));
    parts.push(sw(ringsGeo([[-0.075, 0.038, 0.034, 0.05], [-0.04, 0.044, 0.04, 0.052], [0.02, 0.046, 0.035, 0.046], [0.09, 0.047, 0.027, 0.038], [0.15, 0.042, 0.02, 0.03], [0.195, 0.03, 0.014, 0.025], [0.214, 0.014, 0.008, 0.022]]
      .map(([z, a, hh, cy]) => ringZ(z, a, hh, 0, cy, 12)), { flip: true, capStart: true, capEnd: true }), 'leatherBlack'));
    const sg = ext(sole, 0.013, 0, 6);
    sg.rotateX(Math.PI / 2);
    parts.push(sw(sg.translate(0, 0.013, 0), 'black'));
    parts.push(sw(at(B(0.068, 0.03, 0.07), 0, 0.015, -0.045), 'black'));
    for (const g of parts) P.add(A, at(g, ox, 0, oz, 0, ry, 0));
  });
  return P.build();
}

// Librería de nogal (0,94 × 0,3 × 1,8) con libros; en la balda de arriba, la Gran Enciclopedia Larousse;
// en la tercera, el título de alférez enmarcado (picture: aparte), la estrella sobre paño negro, el
// estuche abierto con la Medalla de la Campaña y unos libros tumbados. Espalda en z = 0, mira a +Z;
// arriba, en y = 1.8.
export function bookcase(R, seed = 9) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas, rnd = mulberry32(seed);
  const w = 0.94, d = 0.3, H = 1.8, t = 0.022;
  for (const s of [-1, 1]) P.add(W, at(B(t, H, d, true), s * (w / 2 - t / 2), H / 2, d / 2));
  P.add(W, at(B(w + 0.03, 0.025, d + 0.02), 0, H - 0.0125, (d + 0.02) / 2));
  P.add(W, at(B(w + 0.01, 0.035, d + 0.008), 0, H - 0.042, (d + 0.008) / 2));
  P.add(W, at(B(w - 0.02, 0.07, d - 0.02), 0, 0.035, d / 2 - 0.01));
  P.add(W, at(B(w - 2 * t, H - 0.1, 0.01), 0, H / 2, 0.006));
  const shelves = [0.09, 0.5, 0.9, 1.3];
  for (const y of shelves) P.add(W, at(B(w - 2 * t, 0.02, d - 0.02), 0, y - 0.01, d / 2));
  const x0 = -w / 2 + t + 0.005, x1 = w / 2 - t - 0.005;
  for (const [y0, top] of [[0.09, 0.48], [0.5, 0.88]]) fillBooks(P, A, rnd, x0, x1, y0, d, top - y0 - 0.012);
  // arriba, a la altura de los ojos, la Gran Enciclopedia Larousse entera (el tomo 4, el de
  // «emparedar», a medio sacar) y, al lado, lo que quepa
  let lx = x0 + 0.003;
  LAROUSSE.forEach((_, k) => {
    const out = k === 3 ? 0.032 : 0;
    for (const g of laroBook(k)) P.add(A, at(g, lx + LARO.t / 2, 1.3, d - 0.012 - LARO.d / 2 + out));
    lx += LARO.t + 0.0011;
  });
  fillBooks(P, A, rnd, lx + 0.014, x1, 1.3, d, H - 0.06 - 1.3 - 0.012);
  // tercera balda: libros tumbados
  let y = 0.9;
  for (let i = 0; i < 4; i++) {
    const bh = 0.028 + rnd() * 0.02; // (de pie y luego tumbado: el lomo sigue mirando a +Z)
    P.add(A, at(book(bh, 0.17 + rnd() * 0.04, 0.22 + rnd() * 0.03, (i * 5 + 3) % BOOK_STRIPS), 0.33 + (rnd() - 0.5) * 0.02, y + bh / 2, d / 2 + 0.02, 0, 0.06 * (rnd() - 0.5), Math.PI / 2));
    y += bh;
  }
  // el título de alférez provisional, enmarcado y apoyado contra el fondo
  const fw = 0.3, fh = 0.22, fb = 0.022, lean = -0.2, fx = -0.17;
  const frame = [at(B(fw, fb, 0.016), 0, fh / 2 - fb / 2, 0.008), at(B(fw, fb, 0.016), 0, -fh / 2 + fb / 2, 0.008), at(B(fb, fh - 2 * fb, 0.016), fw / 2 - fb / 2, 0, 0.008), at(B(fb, fh - 2 * fb, 0.016), -fw / 2 + fb / 2, 0, 0.008)];
  const fy = 0.9 + (fh / 2) * Math.cos(lean) + 0.004, fz = 0.013 + (fh / 2) * Math.sin(-lean); // el canto de arriba toca la trasera
  const place = (g) => at(g, fx, fy, fz, lean, 0, 0);
  for (const g of frame) P.add(A, place(sw(g, 'gold')));
  P.add(W, place(at(B(fw - 0.01, fh - 0.01, 0.004), 0, 0, 0.002)));
  // la estrella de seis puntas sobre paño negro, suelta en la balda
  P.add(A, sw(at(B(0.062, 0.003, 0.082), 0.04, 0.9015, 0.17, 0, 0.25, 0), 'black'));
  const st = new THREE.PlaneGeometry(0.06, 0.08);
  st.rotateX(-Math.PI / 2);
  P.add(A, rg(at(st, 0.04, 0.9035, 0.17, 0, 0.25, 0), RG.star));
  // estuche abierto con la medalla (bronce) y su cinta
  const mx = 0.17, mz = 0.16;
  P.add(A, sw(at(B(0.072, 0.018, 0.1), mx, 0.909, mz), 'caseRed'));
  const vel = new THREE.PlaneGeometry(0.062, 0.09);
  vel.rotateX(-Math.PI / 2);
  P.add(A, sw(at(vel, mx, 0.9185, mz), 'velvetBlue'));
  const lid = at(B(0.072, 0.008, 0.1), 0, 0.004, 0.05); // (bisagra en z = 0; abierta hacia atrás)
  P.add(A, sw(at(lid, mx, 0.918, mz - 0.05, -1.85, 0, 0), 'caseRed'));
  P.add(A, sw(at(cyl(0.017, 0.017, 0.003, 20), mx, 0.9205, mz + 0.018), 'bronze'));
  const rib = new THREE.PlaneGeometry(0.028, 0.034);
  rib.rotateX(-Math.PI / 2);
  P.add(A, rg(at(rib, mx, 0.9195, mz - 0.017), RG.ribbon));
  const group = P.build();
  // el papel del título (aparte: lo puede cambiar el encargado de los papeles)
  const picture = new THREE.Mesh(new THREE.PlaneGeometry(fw - 2 * fb, fh - 2 * fb), S.titulo);
  picture.position.set(fx, fy, fz);
  picture.rotation.x = lean;
  picture.translateZ(0.0055);
  picture.userData.dynamic = true;
  picture.castShadow = false;
  picture.receiveShadow = true;
  group.add(picture);
  return { group, picture, pictureSize: [fw - 2 * fb, fh - 2 * fb], top: H };
}

// libro: lomo (+Z) con su tira del atlas; tapas del color del lomo; cantos de papel
function book(w, h, d, strip) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const [X, Y, W, H] = RG.books, s = W / BOOK_STRIPS;
  const u0 = (X + strip * s + 1) / ATLAS, u1 = (X + (strip + 1) * s - 1) / ATLAS, v0 = 1 - (Y + H - 1) / ATLAS, v1 = 1 - (Y + 1) / ATLAS;
  const cu = (u0 + u1) / 2, cv = 1 - (Y + H * 0.34) / ATLAS;
  const pi = SWK.indexOf('paper'), pu = ((pi % 16) * 32 + 16) / ATLAS, pv = 1 - (Math.floor(pi / 16) * 32 + 16) / ATLAS;
  for (let i = 0; i < 24; i++) { // caras: +x, -x, +y, -y, +z, -z
    const f = Math.floor(i / 4);
    if (f === 4) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    else if (f < 2) uv.setXY(i, cu, cv);
    else uv.setXY(i, pu, pv);
  }
  return g;
}
function fillBooks(P, A, rnd, x0, x1, y, d, hmax) {
  let x = x0;
  while (x < x1 - 0.03) {
    if (rnd() < 0.06) { x += 0.02 + rnd() * 0.04; continue; }
    const bw = 0.022 + rnd() * 0.035, bh = Math.min(hmax, 0.19 + rnd() * 0.15), bd = 0.16 + rnd() * 0.08;
    if (x + bw > x1) break;
    const lean = rnd() < 0.08 ? (rnd() < 0.5 ? -1 : 1) * (0.08 + rnd() * 0.1) : 0;
    P.add(A, at(book(bw, bh, bd, Math.floor(rnd() * BOOK_STRIPS)), x + bw / 2 + Math.abs(lean) * bh * 0.5, y + bh / 2 * Math.cos(lean) + Math.abs(lean) * bw * 0.5, d - 0.014 - bd / 2, 0, 0, lean));
    x += bw + 0.0015 + Math.abs(lean) * bh;
  }
}

// ------------------------------------------------------------------- la Gran Enciclopedia Larousse
// Planeta, 1967: diez tomos de 27,5 cm en skivertex granate con hierros dorados. En el lomo, de arriba
// abajo: filetes, una greca, el título en su tejuelo negro, el tomo y sus letras en otro tejuelo (cada
// uno el suyo), otra greca y la editorial. En el atlas, lo común de arriba (laroTop) y de abajo
// (laroBot) y los diez trozos de en medio (LARO_VOL), a unos 15 px por cm.
const LAROUSSE = [['1', 'A–BEN'], ['2', 'BEO–CLE'], ['3', 'CLI–DUB'], ['4', 'DUC–FRA'], ['5', 'FRE–INF'], ['6', 'ING–MAD'], ['7', 'MAE–ORI'], ['8', 'ORL–REMA'], ['9', 'REMB–TAL'], ['10', 'TAM–ZYW']];
const LARO_VOL = [384, 474, 564, 654, 744, 834, 924].map((y) => [88, y, 88, 90]).concat([704, 794, 884].map((y) => [256, y, 88, 90]));
const LARO = { h: 0.275, t: 0.058, d: 0.205, cut: [0.135, 0.195] }; // medidas (m) y los cortes del lomo (desde arriba)
// colores (o, en el mapa de rugosidad y metal, G = rugosidad y B = metal)
const LARO_COL = { cloth: '#44101a', label: '#15100e', gilt: '#c9a250', rm: false };
const LARO_RM = { cloth: 'rgb(255,140,0)', label: 'rgb(255,150,0)', gilt: 'rgb(255,100,215)', rm: true };

function paintLarousse(x, pal) {
  const rnd = mulberry32(1967);
  const [tx, ty, tw, th] = RG.laroTop, [bx, by, bw, bh] = RG.laroBot;
  laroCloth(x, tx, ty, tw, th, pal, 0, rnd);
  laroTop(x, tx, ty, tw, th, pal);
  laroCloth(x, bx, by, bw, bh, pal, LARO.cut[1], rnd);
  laroBottom(x, bx, by, bw, bh, pal);
  LARO_VOL.forEach(([X, Y, W, H], i) => {
    laroCloth(x, X, Y, W, H, pal, LARO.cut[0], rnd);
    laroVol(x, X, Y, W, H, LAROUSSE[i], pal);
  });
  if (pal.rm) return;
  // el oro gastado: se va donde roza el dedo (y algo por todas partes)
  for (const [X, Y, W, H] of [RG.laroTop, RG.laroBot, ...LARO_VOL]) {
    for (let i = 0; i < 70; i++) {
      x.fillStyle = `rgba(52,16,16,${0.2 + rnd() * 0.35})`;
      x.beginPath(); x.arc(X + rnd() * W, Y + rnd() * H, 0.6 + rnd() * 1.6, 0, Math.PI * 2); x.fill();
    }
  }
}
// el skivertex: grano, el lomo redondeado (sombra en los cantos), el sol de arriba y el polvo del canto
function laroCloth(x, X, Y, W, H, pal, off, rnd) {
  x.fillStyle = pal.cloth;
  x.fillRect(X, Y, W, H);
  if (pal.rm) return;
  x.save();
  x.beginPath(); x.rect(X, Y, W, H); x.clip();
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(22, Math.round(22 * H / W), { sx: 9, sy: 9 * H / W, seed: 71 + Math.round(off * 1000), lo: 0.8, hi: 1 }), X, Y, W, H);
  const g = x.createLinearGradient(X, 0, X + W, 0);
  g.addColorStop(0, 'rgba(0,0,0,0.55)'); g.addColorStop(0.18, 'rgba(0,0,0,0.12)'); g.addColorStop(0.5, 'rgba(255,255,255,0)');
  g.addColorStop(0.82, 'rgba(0,0,0,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
  x.fillStyle = g;
  x.fillRect(X, Y, W, H);
  x.globalCompositeOperation = 'screen';
  const k = H / ((off === 0 ? LARO.cut[0] : off === LARO.cut[0] ? LARO.cut[1] - LARO.cut[0] : LARO.h - LARO.cut[1]) * 100); // px por cm
  const sun = x.createLinearGradient(0, Y - off * 100 * k, 0, Y - off * 100 * k + LARO.h * 100 * k);
  sun.addColorStop(0, 'rgba(120,60,60,0.13)'); sun.addColorStop(0.5, 'rgba(120,60,60,0.04)'); sun.addColorStop(1, 'rgba(120,60,60,0)');
  x.fillStyle = sun;
  x.fillRect(X, Y, W, H);
  if (off === 0) { // polvo en la cabeza del lomo
    const dg = x.createLinearGradient(0, Y, 0, Y + 0.6 * k);
    dg.addColorStop(0, 'rgba(150,130,110,0.5)'); dg.addColorStop(1, 'rgba(150,130,110,0)');
    x.fillStyle = dg;
    x.fillRect(X, Y, W, 0.6 * k);
  }
  x.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 6; i++) { // rozaduras
    x.strokeStyle = `rgba(150,90,80,${0.1 + rnd() * 0.15})`;
    x.lineWidth = 0.7;
    const px = X + rnd() * W, py = Y + rnd() * H;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + (rnd() - 0.5) * 8, py + (rnd() - 0.5) * 3); x.stroke();
  }
  x.restore();
}
// filetes, grecas y tejuelos (en cm: k px por cm, desde arriba del trozo)
function laroRule(x, X, W, y, k, pal, t = 0.07) { x.fillStyle = pal.gilt; x.fillRect(X + 0.2 * k, y, W - 0.4 * k, Math.max(1, t * k)); }
function laroGreca(x, X, W, y0, y1, k, pal) {
  laroRule(x, X, W, y0, k, pal); laroRule(x, X, W, y0 + 0.16 * k, k, pal, 0.04);
  laroRule(x, X, W, y1 - 0.16 * k, k, pal, 0.04); laroRule(x, X, W, y1, k, pal);
  const cy = (y0 + y1) / 2 + 0.03 * k, n = 5, step = (W - 0.8 * k) / n;
  x.fillStyle = pal.gilt;
  for (let i = 0; i < n; i++) {
    const cx = X + 0.4 * k + step * (i + 0.5), r = Math.min(step * 0.38, (y1 - y0) * 0.3);
    x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r * 0.75, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r * 0.75, cy); x.closePath(); x.fill();
    if (i < n - 1) { x.beginPath(); x.arc(cx + step / 2, cy, Math.max(0.6, r * 0.22), 0, Math.PI * 2); x.fill(); }
  }
}
function laroLabel(x, X, W, y0, y1, k, pal) {
  x.fillStyle = pal.label;
  x.fillRect(X + 0.35 * k, y0, W - 0.7 * k, y1 - y0);
  x.strokeStyle = pal.gilt;
  x.lineWidth = Math.max(0.8, 0.05 * k);
  x.strokeRect(X + 0.55 * k, y0 + 0.2 * k, W - 1.1 * k, y1 - y0 - 0.4 * k);
}
function laroText(x, text, cx, cy, size, maxW, pal) {
  x.save();
  x.fillStyle = pal.gilt;
  x.font = `700 ${size}px ${SERIF}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const w = x.measureText(text).width;
  x.translate(cx, cy);
  if (w > maxW) x.scale(maxW / w, 1);
  x.fillText(text, 0, 0);
  x.restore();
}
function laroTop(x, X, Y, W, H, pal) {
  const k = H / (LARO.cut[0] * 100), cx = X + W / 2;
  laroRule(x, X, W, Y + 0.35 * k, k, pal, 0.05); laroRule(x, X, W, Y + 0.55 * k, k, pal, 0.09);
  laroGreca(x, X, W, Y + 1.2 * k, Y + 3.2 * k, k, pal);
  laroLabel(x, X, W, Y + 3.8 * k, Y + 11.3 * k, k, pal);
  laroText(x, 'GRAN', cx, Y + 5.3 * k, 0.72 * k, W - 1.6 * k, pal);
  laroText(x, 'ENCICLOPEDIA', cx, Y + 7.15 * k, 0.6 * k, W - 1.5 * k, pal);
  laroText(x, 'LAROUSSE', cx, Y + 9.35 * k, 0.95 * k, W - 1.4 * k, pal);
  laroRule(x, X, W, Y + 12.0 * k, k, pal); laroRule(x, X, W, Y + 12.35 * k, k, pal, 0.04);
}
function laroVol(x, X, Y, W, H, [n, letters], pal) {
  const k = H / ((LARO.cut[1] - LARO.cut[0]) * 100), cx = X + W / 2;
  laroLabel(x, X, W, Y + 0.45 * k, Y + 5.55 * k, k, pal);
  laroText(x, n, cx, Y + 2.35 * k, 1.75 * k, W - 1.6 * k, pal);
  x.fillStyle = pal.gilt;
  x.fillRect(cx - W * 0.17, Y + 3.75 * k, W * 0.34, Math.max(1, 0.04 * k));
  laroText(x, letters, cx, Y + 4.55 * k, 0.62 * k, W - 1.5 * k, pal);
}
function laroBottom(x, X, Y, W, H, pal) {
  const k = H / ((LARO.h - LARO.cut[1]) * 100), cx = X + W / 2;
  laroGreca(x, X, W, Y + 0.9 * k, Y + 2.9 * k, k, pal);
  laroRule(x, X, W, Y + 3.6 * k, k, pal, 0.04);
  laroText(x, 'PLANETA', cx, Y + 4.85 * k, 0.5 * k, W - 1.4 * k, pal);
  laroRule(x, X, W, Y + 6.1 * k, k, pal, 0.04);
  laroRule(x, X, W, Y + 7.2 * k, k, pal, 0.09); laroRule(x, X, W, Y + 7.45 * k, k, pal, 0.05);
}

// un tomo: tapas granates que sobresalen de las hojas, el bloque de hojas y el lomo redondeado en tres
// tiras (UV: la de arriba y la de abajo, comunes; la de en medio, la del tomo k). Lomo hacia +Z; origen
// en el centro de la base.
function laroBook(k) {
  const { h, t, d, cut } = LARO, board = 0.0028, sq = 0.003, out = [];
  for (const s of [-1, 1]) out.push(sw(at(B(board, h, d - 0.006), s * (t / 2 - board / 2), h / 2, -0.003), 'laroRed'));
  out.push(sw(at(B(t - 2 * board - 0.001, h - 2 * sq, d - 0.006 - sq), 0, h / 2, -0.003 - sq / 2), 'paperEdge'));
  const n = 6, z0 = d / 2 - 0.0065, bulge = 0.0065;
  const strip = (y0, y1, region) => {
    const pos = [], uv = [], idx = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i <= n; i++) {
      const s = (i / n) * 2 - 1;
      pos.push((s * t) / 2, j ? y1 : y0, z0 + bulge * (1 - s * s));
      uv.push(i / n, j);
    }
    for (let i = 0; i < n; i++) idx.push(i, i + 1, n + 2 + i, i, n + 2 + i, n + 1 + i);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return rg(g, region);
  };
  out.push(strip(h - cut[0], h, RG.laroTop), strip(h - cut[1], h - cut[0], LARO_VOL[k]), strip(0, h - cut[1], RG.laroBot));
  return out;
}

// Radio de válvulas Iberia: caja de nogal con el techo en arco, frente pintado (tela, marca, dial) con
// su marco, mandos de baquelita y el ojo mágico (eye: aparte, verde, brilla un poco). Origen: la base.
export function radio(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  const w = 0.48, h = 0.24, d = 0.23;
  P.add(W, at(B(w, h, d), 0, h / 2 + 0.012, 0));
  const arch = new THREE.CylinderGeometry(w / 2, w / 2, d, 20, 1, false, -Math.PI / 2, Math.PI);
  arch.rotateX(-Math.PI / 2);
  arch.scale(1, 0.28, 1);
  P.add(W, uvm(at(arch, 0, h + 0.012, 0), (Math.PI * w) / 2, d));
  P.add(A, rg(at(new THREE.PlaneGeometry(w - 0.06, 0.18), 0, 0.144, d / 2 + 0.0008), RG.radio));
  for (const [x, y, fw, fh] of [[0, 0.243, w, 0.02], [0, 0.0345, w, 0.045], [-(w / 2 - 0.015), 0.144, 0.03, 0.2], [w / 2 - 0.015, 0.144, 0.03, 0.2]]) P.add(W, at(B(fw, fh, 0.01), x, y, d / 2 + 0.003));
  for (const s of [-1, 1]) P.add(A, sw(at(cyl(0.017, 0.018, 0.02, 10), s * 0.17, 0.034, d / 2 + 0.016, Math.PI / 2), 'bakelite'));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.add(A, sw(at(cyl(0.012, 0.012, 0.012, 8), sx * 0.2, 0.006, sz * 0.08), 'bakelite'));
  const ey = 0.142;
  P.add(A, sw(at(torus(0.0125, 0.0025, 5, 12), 0, ey, d / 2 + 0.003), 'nickel'));
  const group = P.build();
  const eye = new THREE.Mesh(new THREE.CircleGeometry(0.0112, 20), S.eye);
  eye.position.set(0, ey, d / 2 + 0.0022);
  eye.userData.dynamic = true;
  eye.castShadow = false;
  group.add(eye);
  return { group, eye };
}

// Reclinatorio de nogal con almohadillas de terciopelo granate. Quien reza mira a +Z (reposabrazos
// delante y arriba; la tabla de rodillas detrás). Origen: la arista de abajo del costado +X (el canto
// sobre el que vuelca de lado), a media profundidad: el mueble va de x = -0.58 a 0.
export const KNEELER = { w: 0.58, halfW: 0.29, armY: 0.875, armZ: [0.06, 0.19] };
export function kneeler(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas, ox = -KNEELER.halfW;
  const side = new THREE.Shape();
  side.moveTo(-0.25, 0); side.lineTo(0.21, 0); side.lineTo(0.21, 0.83); side.lineTo(0.07, 0.83); side.lineTo(0.05, 0.36);
  side.quadraticCurveTo(0.02, 0.2, -0.12, 0.19); side.lineTo(-0.25, 0.19); side.lineTo(-0.25, 0);
  for (const s of [-1, 1]) { const g = ext(side, 0.022, 0.003, 4); g.rotateY(-Math.PI / 2); P.add(W, g.translate(ox + s * 0.268 + 0.011, 0, 0)); }
  P.add(W, at(B(0.52, 0.028, 0.2), ox, 0.12, -0.14));
  P.add(A, sw(at(new RoundedBoxGeometry(0.48, 0.035, 0.16, 2, 0.012), ox, 0.15, -0.14), 'velvetRed'));
  P.add(W, at(B(0.52, 0.46, 0.018), ox, 0.57, 0.19));
  P.add(W, at(B(0.52, 0.04, 0.018), ox, 0.06, 0.19));
  P.add(W, at(B(0.58, 0.026, 0.16), ox, 0.84, 0.13, -0.2));
  P.add(A, sw(at(new RoundedBoxGeometry(0.52, 0.028, 0.13, 2, 0.01), ox, 0.862, 0.126, -0.2), 'velvetRed'));
  const g = P.build();
  g.userData.dynamic = true;
  return g;
}

// Lo de la abuela al pie del tabique (alrededor del reclinatorio; origen = su centro, en el suelo):
// cabos de vela con sus charcos de cera, un tarro con flores secas y la mariposa (cuenco de cristal con
// agua, un dedo de aceite y tres mariposas de corcho; una sigue encendida). glass: los cristales (en
// coordenadas locales); flame: la llamita (se anima sola, sin luz).
export function animasAltar(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas, rnd = mulberry32(1102);
  const glass = [];
  for (const [x, z, h, r] of [[-0.32, 0.29, 0.05, 0.016], [-0.23, 0.335, 0.028, 0.013], [0.24, 0.31, 0.062, 0.017], [0.34, 0.25, 0.022, 0.015], [0.46, 0.04, 0.04, 0.014]]) {
    const wax = rnd() < 0.5 ? 'waxIvory' : 'waxOld';
    P.add(A, sw(at(lath([[0, 0], [r * 1.06, 0], [r, h * 0.3], [r * 1.03, h * 0.75], [r * 0.98, h], [r * 0.6, h - 0.003], [0.002, h - 0.006], [0, h - 0.006]], 8), x, 0.002, z), wax));
    const pd = cyl(r * 2.1, r * 2.3, 0.003, 10), pp = pd.attributes.position, ph = rnd() * 6;
    for (let i = 0; i < pp.count; i++) { const a = Math.atan2(pp.getZ(i), pp.getX(i)), k = 1 + 0.22 * Math.sin(a * 3 + ph) + 0.1 * Math.sin(a * 7 + ph * 2); pp.setX(i, pp.getX(i) * k); pp.setZ(i, pp.getZ(i) * k); }
    P.add(A, sw(at(pd, x + (rnd() - 0.5) * 0.01, 0.0015, z + (rnd() - 0.5) * 0.01), wax));
    for (let k = 0; k < 1; k++) { const a = rnd() * 6.28; P.add(A, sw(at(sph(1, 5, 3), x + Math.cos(a) * r * 0.95, h * (0.4 + rnd() * 0.3), z + Math.sin(a) * r * 0.95, 0, 0, 0, 0.0035, h * 0.3, 0.0035), wax)); }
    P.add(A, sw(at(cyl(0.0011, 0.0013, 0.009, 5), x, h - 0.002, z, 0.2, 0, 0.15), 'wick'));
  }
  // tarro con flores secas (y unos pétalos caídos)
  const jx = -0.42, jz = 0.17;
  glass.push(at(lath([[0, 0], [0.036, 0], [0.04, 0.008], [0.04, 0.1], [0.033, 0.115], [0.034, 0.125], [0.031, 0.125], [0.03, 0.115], [0.037, 0.1], [0.037, 0.008], [0, 0.004]], 14), jx, 0, jz));
  const heads = ['flowerRed', 'flowerOchre', 'flowerPink'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + rnd(), lean = 0.03 + rnd() * 0.05, hgt = 0.19 + rnd() * 0.1;
    const tip = V3(jx + Math.cos(a) * lean * 1.6, hgt, jz + Math.sin(a) * lean * 1.6);
    P.add(A, sw(taper([V3(jx + Math.cos(a) * 0.01, 0.01, jz + Math.sin(a) * 0.01), V3(jx + Math.cos(a) * lean * 0.6, hgt * 0.55, jz + Math.sin(a) * lean * 0.6), tip], 0.0018, 0.0012, 6, 3), 'stem'));
    for (let k = 0; k < 2; k++) P.add(A, sw(at(sph(0.009 + rnd() * 0.006, 5, 3), tip.x + (rnd() - 0.5) * 0.02, tip.y + (rnd() - 0.3) * 0.015, tip.z + (rnd() - 0.5) * 0.02), heads[(i + k) % 3]));
  }
  for (let i = 0; i < 5; i++) P.add(A, sw(at(new THREE.CircleGeometry(1, 6), jx + 0.05 + rnd() * 0.08, 0.0015, jz - 0.04 + rnd() * 0.1, -Math.PI / 2, 0, rnd() * 3, 0.006, 0.0035, 1), heads[i % 3]));
  // la mariposa
  const mx = 0, mz = 0.32;
  glass.push(at(lath([[0, 0], [0.04, 0], [0.055, 0.015], [0.062, 0.04], [0.063, 0.046], [0.06, 0.046], [0.059, 0.04], [0.052, 0.017], [0.038, 0.004], [0, 0.004]], 20), mx, 0, mz));
  P.add(A, sw(at(lath([[0, 0.004], [0.037, 0.004], [0.05, 0.016], [0.054, 0.026], [0, 0.026]], 16), mx, 0, mz), 'water'));
  P.add(A, sw(at(lath([[0, 0.026], [0.054, 0.026], [0.0565, 0.033], [0, 0.033]], 16), mx, 0, mz), 'oil'));
  const corks = [[-0.022, -0.012], [0.02, -0.016], [0.004, 0.024]];
  for (const [cx, cz] of corks) {
    P.add(A, sw(at(cyl(0.0085, 0.0085, 0.004, 10), mx + cx, 0.034, mz + cz), 'cork'));
    for (const ry of [0.3, 0.3 + Math.PI / 2]) P.add(A, sw(at(B(0.022, 0.0006, 0.0035), mx + cx, 0.0365, mz + cz, 0, ry, 0), 'zinc'));
    P.add(A, sw(at(cyl(0.0011, 0.0013, 0.006, 5), mx + cx, 0.039, mz + cz), 'wick'));
  }
  const group = P.build();
  const flame = new Flame({ height: 0.022, width: 0.009, glowSize: 0.11, glowOpacity: 0.42, seed: 13, intensity: 2.2 });
  flame.group.position.set(mx + corks[0][0], 0.0415, mz + corks[0][1]);
  const fm = flame.group.children[0];
  fm.onBeforeRender = () => { const t = performance.now() / 1000; flame.update(t, 0.86 + 0.14 * Math.sin(t * 6.1) * Math.sin(t * 2.3 + 1)); };
  group.add(flame.group);
  return { group, glass, flame };
}

// Jaula de reclamo de perdiz: campana de alambre sobre su base torneada, con un paño echado por encima
// que tapa la mitad de atrás (la de la esquina: -X, -Z). Origen: el centro, en el suelo.
export function decoyCage(R) {
  const S = studyMats(R), P = new Parts(), W = S.walnut, A = S.atlas;
  P.add(W, uvm(lath([[0, 0], [0.155, 0], [0.158, 0.012], [0.15, 0.02], [0.152, 0.042], [0.142, 0.05], [0, 0.05]], 24), 0.9, 0.06));
  const prof = [[0.136, 0.05], [0.138, 0.15], [0.131, 0.25], [0.112, 0.33], [0.078, 0.39], [0.035, 0.425], [0.004, 0.433]];
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; P.add(A, sw(tubeG(prof.map(([r, y]) => [Math.cos(a) * r, y, Math.sin(a) * r]), 0.0016, 10, 3), 'zinc')); }
  for (const [r, y, t] of [[0.137, 0.052, 0.003], [0.138, 0.15, 0.0018], [0.131, 0.25, 0.0018], [0.112, 0.33, 0.0018], [0.078, 0.39, 0.0018]]) P.add(A, sw(at(torus(r, t, 3, 24), 0, y, 0, Math.PI / 2), 'zinc'));
  P.add(A, sw(at(sph(0.011, 8, 6), 0, 0.436, 0), 'zinc'));
  P.add(A, sw(at(torus(0.024, 0.0026, 4, 16), 0, 0.466, 0), 'zinc'));
  const cp = [[0.168, 0.02], [0.156, 0.05], [0.152, 0.15], [0.145, 0.25], [0.126, 0.33], [0.092, 0.392], [0.048, 0.43], [0.012, 0.448], [0, 0.45]].map(([r, y]) => new THREE.Vector2(r, y));
  const cl = new THREE.LatheGeometry(cp, 22, (5 * Math.PI) / 4 - 1.85, 3.7), cpos = cl.attributes.position;
  for (let i = 0; i < cpos.count; i++) {
    const x = cpos.getX(i), y = cpos.getY(i), z = cpos.getZ(i), a = Math.atan2(x, z), lo = 1 - y / 0.45;
    const k = 1 + 0.07 * Math.sin(a * 9) * lo;
    cpos.setXYZ(i, x * k, y - (y < 0.06 ? 0.012 * (1 + Math.sin(a * 3)) : 0), z * k);
  }
  cl.computeVertexNormals();
  P.add(S.cloth, cl);
  return P.build();
}

// Piel de lobo: plana (1,2 cm), las patas abiertas, la cola, y la cabeza alzada, gruñendo, hacia +X.
// Origen: el centro, en el suelo; 1,42 de largo (x), 0,9 de ancho; la cabeza no pasa de 15 cm.
export function wolfPelt(R) {
  const S = studyMats(R), P = new Parts(), A = S.atlas;
  const half = [[-0.7, 0], [-0.6, 0.035], [-0.47, 0.05], [-0.41, 0.12], [-0.42, 0.22], [-0.49, 0.33], [-0.53, 0.42], [-0.46, 0.445], [-0.36, 0.31], [-0.29, 0.23], [-0.14, 0.245],
    [0.04, 0.255], [0.17, 0.225], [0.23, 0.3], [0.3, 0.4], [0.37, 0.43], [0.395, 0.38], [0.33, 0.26], [0.31, 0.17], [0.38, 0.12], [0.45, 0.095], [0.5, 0.06], [0.53, 0]];
  const other = half.slice(1, -1).reverse().map(([x, z], i) => [x + Math.sin(i * 2.1) * 0.012, -z * (1 + Math.sin(i * 1.3) * 0.04)]);
  const pts = [...half, ...other].map(([x, z]) => new THREE.Vector2(x, z));
  const sp = new THREE.Shape();
  sp.moveTo(pts[0].x, pts[0].y);
  sp.splineThru([...pts.slice(1), pts[0]]);
  const outline = sp.getSpacedPoints(120);
  outline.pop();
  const fur = (g) => { const p = g.attributes.position, uv = uvs(g); for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getZ(i) + 0.48) / 0.96, (p.getX(i) + 0.72) / 1.44); return rg(g, RG.pelt); };
  const top = new THREE.ShapeGeometry(new THREE.Shape(outline));
  top.rotateX(-Math.PI / 2);
  P.add(A, fur(top.translate(0, 0.012, 0)));
  // canto: tira vertical alrededor (normales hacia fuera)
  const ep = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const A0 = [a.x, 0, -a.y], B0 = [b.x, 0, -b.y], A1 = [a.x, 0.012, -a.y], B1 = [b.x, 0.012, -b.y];
    const nx = -(B0[2] - A0[2]), nz = B0[0] - A0[0], out = nx * (A0[0] + B0[0]) / 2 + nz * (A0[2] + B0[2]) / 2 > 0;
    ep.push(...(out ? [...A0, ...B0, ...B1, ...A0, ...B1, ...A1] : [...A0, ...B1, ...B0, ...A0, ...A1, ...B1]));
  }
  const edge = new THREE.BufferGeometry();
  edge.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3));
  edge.computeVertexNormals();
  P.add(A, fur(edge));
  // la cabeza
  P.add(A, fur(at(sph(1, 12, 8), 0.475, 0.055, 0, 0, 0, 0, 0.115, 0.075, 0.1)));
  P.add(A, fur(at(cyl(0.026, 0.04, 0.16, 10), 0.6, 0.055, 0, 0, 0, -Math.PI / 2, 1, 1, 0.85)));
  P.add(A, fur(at(cyl(0.018, 0.028, 0.13, 8), 0.595, 0.022, 0, 0, 0, -Math.PI / 2 - 0.18, 1, 0.8, 0.8)));
  P.add(A, sw(at(B(0.11, 0.014, 0.046), 0.6, 0.036, 0, 0, 0, -0.08), 'mouth'));
  for (const s of [-1, 1]) {
    P.add(A, sw(at(cyl(0, 0.0045, 0.02, 5), 0.655, 0.026, s * 0.019, Math.PI), 'teeth'));
    P.add(A, sw(at(cyl(0, 0.004, 0.017, 5), 0.645, 0.03, s * 0.013), 'teeth'));
    P.add(A, sw(at(sph(0.009, 6, 5), 0.548, 0.084, s * 0.041), 'eye'));
    P.add(A, fur(at(cyl(0, 0.03, 0.065, 6), 0.43, 0.118, s * 0.056, s * 0.25, 0, 0.45)));
  }
  P.add(A, sw(at(sph(0.014, 6, 5), 0.684, 0.066, 0, 0, 0, 0, 1, 0.8, 1.15), 'nose'));
  return P.build();
}

// mancha (decal) de w × h con las UV del trozo k de la textura de manchas; plano XY mirando a +Z
export function decalQuad(k, w, h) {
  const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv, [u0, v0, u1, v1] = DECAL_UV[k];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  return g;
}
