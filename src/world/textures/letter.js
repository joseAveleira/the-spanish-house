// La carta del médico de la Seguridad Social (Valdeperal, 1974) y su sobre certificado.
// Lienzos pintados: membrete impreso, texto a máquina (cada tecla con sus manías y la cinta
// gastada), sellos de caucho violeta, rúbrica a pluma, el lápiz de la abuela (la pista del
// puzle del dormitorio: la muñeca boca abajo), sellos de correos inventados, matasellos y la
// etiqueta de certificado. Todo determinista (semillas fijas).
//
// API
//   await loadLetterFonts() → { type, hand }: familias CSS listas para ctx.font. `type` es la de
//       máquina de escribir (Courier Prime, incluida: en las Quest no hay Courier New) con sus
//       reservas; `hand` es una cursiva del sistema (las notas a lápiz de la abuela se dibujan a
//       trazos y no necesitan fuente). Se carga una sola vez. No lanza nunca: sin red (o sin
//       FontFace) devuelve "'Courier New', Courier, monospace".
//   letterTexture(fonts)   → THREE.CanvasTexture 1024×1500 (folio de 21,5×31,5 cm): la carta.
//       El dorso de la hoja usa el rincón de papel liso LETTER_BACK_UV.
//   envelopeTexture(fonts) → THREE.CanvasTexture 1024×1048: mitad de arriba el anverso del sobre
//       (22,5×11,5 cm) y mitad de abajo el reverso (ENVELOPE_UV).
//   LETTER_BACK_UV = { u0, v0, u1, v1 }       ENVELOPE_UV = { front: [v0, v1], back: [v0, v1] }
// Hay que pintar DESPUÉS de `await loadLetterFonts()`: el lienzo usa la fuente que haya cargada.
import { mulberry32, valueNoise2D, fbm } from '../../lib/noise.js';
import { EN } from '../../i18n.js';
import { SERIF, makeCanvas, canvasTexture, noiseCanvas, blobP2D } from './common.js';

// ---------------------------------------------------------------------------
// Fuentes (public/assets/fonts; la web se sirve con base './')
// ---------------------------------------------------------------------------
const FONT_DIR = 'assets/fonts/';
const TYPE_FACE = { family: 'Courier Prime', file: 'courier-prime/CourierPrime-Regular.ttf' }; // OFL
const TYPE_FALLBACK = "'Courier New', Courier, monospace";
const HAND_FALLBACK = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";
export const SANS = "Arial, Helvetica, Roboto, 'Noto Sans', sans-serif"; // sellos, matasellos, etiquetas

let fontsPromise = null;
export async function loadLetterFonts() {
  fontsPromise ||= loadFonts();
  return fontsPromise;
}

async function loadFonts() {
  const out = { type: TYPE_FALLBACK, hand: HAND_FALLBACK };
  if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return out;
  const load = async ({ family, file }) => {
    let timer;
    try {
      const face = new FontFace(family, `url(${FONT_DIR}${file})`);
      const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('tiempo agotado')), 8000); });
      await Promise.race([face.load(), late]);
      document.fonts.add(face);
      return `'${family}', `;
    } catch (e) {
      console.warn('Carta: no se pudo cargar la fuente', file, e?.message ?? e);
      return '';
    } finally {
      clearTimeout(timer);
    }
  };
  out.type = (await load(TYPE_FACE)) + TYPE_FALLBACK;
  return out;
}

export const typeFamily = (fonts) => fonts?.type || TYPE_FALLBACK;

// ---------------------------------------------------------------------------
// Tintas
// ---------------------------------------------------------------------------
export const INK = {
  ribbon: '#151211', // cinta negra de la máquina
  print: '#1b2340', // membrete impreso: azul casi negro
  violet: '#55388c', // tampón violeta
  regBlue: '#3c3f93', // tampón del registro (azul violáceo)
  pen: '#1a2546', // pluma azul-negra
  graphite: '#3e3e44', // lápiz blando
  postmark: '#161517', // matasellos
  red: '#b3262b', // etiqueta de certificado
};

// ---------------------------------------------------------------------------
// Medidas y rincones
// ---------------------------------------------------------------------------
const LW = 1024, LH = 1500; // folio de 21,5 × 31,5 cm (47,6 px/cm)
const BACK_PATCH = [36, 1340, 132, 1480]; // rincón de papel liso (x0, y0, x1, y1) para el dorso
export const LETTER_BACK_UV = { u0: BACK_PATCH[0] / LW, v0: 1 - BACK_PATCH[3] / LH, u1: BACK_PATCH[2] / LW, v1: 1 - BACK_PATCH[1] / LH };
const EW = 1024, EH = 524; // cada cara del sobre (22,5 × 11,5 cm, 45,5 px/cm)
export const ENVELOPE_UV = { front: [0.5, 1], back: [0, 0.5] };

const inPatch = (px, py, pad = 6) => px > BACK_PATCH[0] - pad && px < BACK_PATCH[2] + pad && py > BACK_PATCH[1] - pad && py < BACK_PATCH[3] + pad;

// ---------------------------------------------------------------------------
// Pinceles comunes
// ---------------------------------------------------------------------------
export function layer(w, h) {
  const c = makeCanvas(Math.ceil(w), Math.ceil(h));
  return [c, c.getContext('2d')];
}

// Grano fino del papel (multiplicador gris por píxel), en tesela
function grainTile(seed, lo = 0.955, S = 256) {
  const [c, g] = layer(S, S), img = g.createImageData(S, S), d = img.data, rnd = mulberry32(seed);
  for (let i = 0; i < S * S; i++) {
    const v = Math.round(255 * (lo + (1 - lo) * rnd()));
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Motas de alfa para quitar tinta (cinta seca, grano del lápiz, poros del caucho)
export function speckTile(seed, density = 0.3, strength = 0.6, S = 128) {
  const [c, g] = layer(S, S), img = g.createImageData(S, S), d = img.data, rnd = mulberry32(seed);
  for (let i = 0; i < S * S; i++) {
    d[i * 4 + 3] = rnd() < density ? Math.round(255 * strength * rnd()) : 0;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Huecos grandes donde la tinta no prendió (alfa = ruido umbralado, a baja resolución)
function blotchMask(w, h, seed, thr = 0.6, soft = 0.1, freq = 0.16) {
  const lw = Math.max(8, Math.ceil(w / 5)), lh = Math.max(8, Math.ceil(h / 5));
  const [c, g] = layer(lw, lh), img = g.createImageData(lw, lh), d = img.data, nz = valueNoise2D(seed);
  for (let j = 0; j < lh; j++) {
    for (let i = 0; i < lw; i++) {
      const n = fbm(nz, i * freq + 3.1, j * freq + 7.7, 3);
      d[(j * lw + i) * 4 + 3] = Math.round(255 * Math.max(0, Math.min(1, (n - thr) / soft)));
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

// Desgasta la tinta de una capa: huecos irregulares + grano fino
export function inkWear(g, w, h, seed, { voids = 1, speck = 0.35, speckStrength = 0.65 } = {}) {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  if (voids > 0) {
    g.globalAlpha = Math.min(1, voids);
    g.drawImage(blotchMask(w, h, seed, 0.66 - 0.1 * voids, 0.12), 0, 0, w, h);
    g.globalAlpha = 1;
  }
  g.fillStyle = g.createPattern(speckTile(seed + 11, speck, speckStrength), 'repeat');
  g.fillRect(0, 0, w, h);
  g.restore();
}

// Estampa una capa (multiplicando, como la tinta sobre el papel)
export function put(x, src, px, py, { rot = 0, alpha = 1, blur = 0, op = 'multiply', scale = 1, cx = src.width / 2, cy = src.height / 2 } = {}) {
  x.save();
  x.globalCompositeOperation = op;
  x.globalAlpha = alpha;
  if (blur) x.filter = `blur(${blur}px)`;
  x.translate(px, py);
  if (rot) x.rotate(rot);
  if (scale !== 1) x.scale(scale, scale);
  x.drawImage(src, -cx, -cy);
  x.restore();
}

// Texto con espaciado entre letras (respeta textAlign)
export function tracked(g, text, x, y, sp) {
  const ch = [...text], ws = ch.map((c) => g.measureText(c).width);
  const total = ws.reduce((a, b) => a + b, 0) + sp * (ch.length - 1);
  let px = g.textAlign === 'center' ? x - total / 2 : g.textAlign === 'right' ? x - total : x;
  g.save();
  g.textAlign = 'left';
  ch.forEach((c, i) => { g.fillText(c, px, y); px += ws[i] + sp; });
  g.restore();
  return total;
}

// Texto ancho (en la medida) estrechado a lo sumo a `maxW`
export function fitText(g, text, x, y, maxW) {
  const w = g.measureText(text).width;
  if (w <= maxW) { g.fillText(text, x, y); return; }
  g.save();
  g.translate(x, y);
  g.scale(maxW / w, 1);
  g.fillText(text, 0, 0);
  g.restore();
}

// Estrella de cuatro puntas (✦: no viene en las fuentes de las gafas)
export function star(g, cx, cy, r) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2, rr = i % 2 ? r * 0.3 : r;
    const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr;
    if (i) g.lineTo(px, py); else g.moveTo(px, py);
  }
  g.closePath();
  g.fill();
}

// Texto en arco, letra a letra. dir = 1: arco de arriba (horario, letras de pie hacia fuera);
// dir = -1: arco de abajo leyéndose de izquierda a derecha. Devuelve el ángulo que abarca.
export function arcText(g, text, cx, cy, r, mid, { dir = 1, squeeze = 0.9, gap = 0.6 } = {}) {
  const ch = [...text], ws = ch.map((c) => g.measureText(c).width * squeeze + gap);
  const span = ws.reduce((a, b) => a + b, 0) / r;
  let s = 0;
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ch.forEach((c, i) => {
    const t = (s + ws[i] / 2) / r;
    s += ws[i];
    const a = dir > 0 ? mid - span / 2 + t : mid + span / 2 - t;
    g.save();
    g.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.rotate(dir > 0 ? a + Math.PI / 2 : a - Math.PI / 2);
    g.scale(squeeze, 1);
    if (c !== ' ') g.fillText(c, 0, 0);
    g.restore();
  });
  g.restore();
  return span;
}

// Anillo de texto: arriba `top`, abajo `bottom` y estrellas en los huecos de los lados
export function ringLabel(g, cx, cy, r, top, bottom, size, { font = SANS, squeeze = 0.88, starR = size * 0.38 } = {}) {
  g.font = `bold ${size}px ${font}`;
  const a1 = arcText(g, top, cx, cy, r, -Math.PI / 2, { dir: 1, squeeze });
  const a2 = arcText(g, bottom, cx, cy, r, Math.PI / 2, { dir: -1, squeeze });
  const gapMid = (-Math.PI / 2 + a1 / 2 + (Math.PI / 2 - a2 / 2)) / 2; // derecha
  star(g, cx + Math.cos(gapMid) * r, cy + Math.sin(gapMid) * r, starR);
  star(g, cx - Math.cos(gapMid) * r, cy + Math.sin(gapMid) * r, starR);
}

// Puntos de la curva (Catmull-Rom) que pasa por `ctrl`, uno cada ~`step` px (con dos puntos, recta)
export function sampleCurve(ctrl, step) {
  const P = (i) => ctrl[Math.max(0, Math.min(ctrl.length - 1, i))];
  const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  return out;
}

// Trazo a mano alzada por puntos de control, con grosor variable: w(t, dx, dy) en px
export function handStroke(g, pts, wFn, step = 0.8) {
  const out = sampleCurve(pts, step);
  g.lineCap = 'round';
  for (let i = 1; i < out.length; i++) {
    const [ax, ay] = out[i - 1], [bx, by] = out[i];
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
    g.lineWidth = Math.max(0.35, wFn(i / out.length, dx / l, dy / l));
    g.beginPath();
    g.moveTo(ax, ay);
    g.lineTo(bx, by);
    g.stroke();
  }
  return out;
}

// Raya a lápiz de a a b (con `sag` px de comba hacia la izquierda del trazo)
export function shakyLine(g, ax, ay, bx, by, rnd, { amp = 0.9, w0 = 2.2, w1 = 2.8, sag = 0 } = {}) {
  const l = Math.hypot(bx - ax, by - ay) || 1, mx = (ax + bx) / 2 - ((by - ay) / l) * sag, my = (ay + by) / 2 + ((bx - ax) / l) * sag;
  pencilStroke(g, sag ? [[ax, ay], [mx, my], [bx, by]] : [[ax, ay], [bx, by]], rnd, { amp, w0, w1 });
}

// Papel barato de la época: color, nubes de la pasta, grano, fibras y motas de impurezas
export function paper(x, W, H, seed, base, { fibers = 300, specks = 40, avoid = null } = {}) {
  const rnd = mulberry32(seed);
  x.fillStyle = base;
  x.fillRect(0, 0, W, H);
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(80, Math.round((80 * H) / W), { sx: 7, sy: (7 * H) / W, seed, lo: 0.92, hi: 1, tint: [1, 0.985, 0.955] }), 0, 0, W, H);
  x.fillStyle = x.createPattern(grainTile(seed + 1), 'repeat');
  x.fillRect(0, 0, W, H);
  x.restore();
  x.save();
  x.lineCap = 'round';
  for (let i = 0; i < fibers; i++) {
    const px = rnd() * W, py = rnd() * H, len = 5 + rnd() * 14, a = rnd() * Math.PI * 2, bend = (rnd() - 0.5) * 0.9;
    const dark = rnd() < 0.55, al = rnd();
    if (avoid && avoid(px, py, 20)) continue;
    x.strokeStyle = dark ? `rgba(120,96,62,${0.05 + al * 0.07})` : `rgba(255,253,246,${0.2 + al * 0.25})`;
    x.lineWidth = 0.6 + rnd() * 0.7;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + Math.cos(a + bend) * len * 0.5, py + Math.sin(a + bend) * len * 0.5, px + Math.cos(a) * len, py + Math.sin(a) * len);
    x.stroke();
  }
  for (let i = 0; i < specks; i++) {
    const px = rnd() * W, py = rnd() * H, r = 0.4 + rnd() * 0.9, al = 0.25 + rnd() * 0.4;
    if (avoid && avoid(px, py, 8)) continue;
    x.fillStyle = `rgba(58,46,34,${al})`;
    x.beginPath();
    x.arc(px, py, r, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
}

// Bordes algo más oscuros y amarillentos (manoseo) y esquinas sucias
export function edgeWear(x, W, H, { k = 0.9, band = 60, tint = [236, 222, 196] } = {}) {
  x.save();
  x.globalCompositeOperation = 'multiply';
  const col = (a) => `rgba(${tint[0]},${tint[1]},${tint[2]},${a})`;
  const g1 = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.55);
  g1.addColorStop(0, 'rgba(255,255,255,0)');
  g1.addColorStop(1, col(k));
  x.fillStyle = g1;
  x.fillRect(0, 0, W, H);
  for (const [x0, y0, x1, y1] of [[0, 0, band, 0], [W, 0, W - band, 0], [0, 0, 0, band], [0, H, 0, H - band]]) {
    const g = x.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, col(0.55 * k));
    g.addColorStop(0.25, col(0.12 * k));
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
  }
  x.restore();
}

// Huella de dedo sucio (hollín de vela, grasa): óvalo tenue con crestas
export function thumbprint(x, cx, cy, rx, ry, rot, seed, alpha = 0.2, color = '#4a3b2e') {
  const rnd = mulberry32(seed);
  const S = Math.ceil(Math.max(rx, ry) * 2.4);
  const [c, g] = layer(S, S);
  g.translate(S / 2, S / 2);
  g.strokeStyle = color;
  g.lineWidth = 1.5;
  const ph = rnd() * 6;
  for (let k = 1; k * 3.1 < Math.max(rx, ry) * 1.15; k++) {
    g.beginPath();
    const rr = k * 3.1;
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      const wob = 1 + 0.05 * Math.sin(a * 3 + ph + k * 0.3);
      const px = Math.cos(a) * rr * wob * (rx / ry), py = Math.sin(a) * rr * wob - (k < 4 ? 0 : 2);
      if (i) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.stroke();
  }
  g.setTransform(1, 0, 0, 1, 0, 0);
  // contorno suave del dedo
  g.globalCompositeOperation = 'destination-in';
  const m = g.createRadialGradient(S / 2, S / 2, Math.min(rx, ry) * 0.3, S / 2, S / 2, Math.max(rx, ry) * 1.05);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = m;
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
  inkWear(g, S, S, seed + 5, { voids: 0.8, speck: 0.4, speckStrength: 0.7 });
  // mancha de fondo (el dedo deja grasa además de crestas)
  const [b, bg] = layer(S, S);
  bg.fillStyle = color;
  bg.globalAlpha = 0.35;
  bg.fill(blobP2D(rnd, S / 2, S / 2, rx * 0.85, ry * 0.85, 0.25, 22));
  put(x, b, cx, cy, { rot, alpha: alpha * 0.6, blur: 3 });
  put(x, c, cx, cy, { rot, alpha, blur: 0.4 });
}

// Gota de cera de vela: el papel se vuelve algo traslúcido, con reborde y un brillo
export function waxDrop(x, cx, cy, r, seed) {
  const rnd = mulberry32(seed);
  const drops = [[cx, cy, r]];
  for (let i = 0; i < 3; i++) {
    const a = rnd() * Math.PI * 2, d = r * (1.6 + rnd() * 1.6);
    drops.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * (0.15 + rnd() * 0.25)]);
  }
  x.save();
  for (const [px, py, rr] of drops) {
    const p = blobP2D(rnd, px, py, rr, rr * 0.88, 0.16, 18);
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = 'rgba(214,190,140,0.7)';
    x.fill(p);
    x.lineWidth = Math.max(0.8, rr * 0.12);
    x.strokeStyle = 'rgba(150,122,80,0.55)';
    x.stroke(p);
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = 'rgba(255,248,226,0.5)';
    x.beginPath();
    x.ellipse(px - rr * 0.3, py - rr * 0.32, rr * 0.32, rr * 0.18, -0.6, 0, Math.PI * 2);
    x.fill();
  }
  x.restore();
}

// Doblez del papel: raya fina, sombra suave a un lado y un brillo leve al otro.
// dir = 1: sombra por debajo; -1: por encima.
export function crease(x, W, y, dir, seed) {
  const rnd = mulberry32(seed);
  x.save();
  x.translate(0, y);
  x.rotate((rnd() - 0.5) * 0.004); // nunca queda recto del todo
  const sh = x.createLinearGradient(0, 0, 0, dir * 16);
  sh.addColorStop(0, 'rgba(120,100,72,0.2)');
  sh.addColorStop(1, 'rgba(120,100,72,0)');
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = sh;
  x.fillRect(-10, dir > 0 ? 0 : -16, W + 20, 16);
  x.globalCompositeOperation = 'source-over';
  const hl = x.createLinearGradient(0, 0, 0, -dir * 9);
  hl.addColorStop(0, 'rgba(255,252,240,0.22)');
  hl.addColorStop(1, 'rgba(255,252,240,0)');
  x.fillStyle = hl;
  x.fillRect(-10, dir > 0 ? -9 : 0, W + 20, 9);
  // la arista: fibras rotas, a tramos
  x.globalCompositeOperation = 'multiply';
  for (let px = -10; px < W + 10;) {
    const len = 20 + rnd() * 90;
    x.strokeStyle = `rgba(110,90,64,${0.12 + rnd() * 0.16})`;
    x.lineWidth = 0.8 + rnd() * 0.6;
    x.beginPath();
    x.moveTo(px, (rnd() - 0.5) * 0.8);
    x.lineTo(px + len, (rnd() - 0.5) * 0.8);
    x.stroke();
    px += len + rnd() * 14;
  }
  x.restore();
}

// ---------------------------------------------------------------------------
// Máquina de escribir de oficina: paso fijo (cada letra en su casilla), cada tecla con sus
// manías de siempre (tipo algo alto, bajo o torcido, más flojo...) y cada golpe distinto.
// Las tildes, con tecla muerta: el acento se estampa aparte y nunca cae del todo centrado.
// ---------------------------------------------------------------------------
const DEAD = { 'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u' };
const CAPS = /[A-ZÁÉÍÓÚÑ]/;

export function typewriter(g, family, { x0, pitch, seed }) {
  const size = pitch / 0.6; // tipo «pica» de 0,6 em de paso
  const rnd = mulberry32(seed);
  const keys = new Map();
  const quirk = (ch) => {
    let k = keys.get(ch);
    if (!k) {
      const r = mulberry32(((ch.codePointAt(0) * 2654435761) ^ seed) >>> 0);
      k = { dx: (r() - 0.5) * 1.0, dy: (r() - 0.5) * 1.2, rot: (r() - 0.5) * 0.026, ink: 0.84 + r() * 0.16 };
      keys.set(ch, k);
    }
    return k;
  };
  // manías marcadas de esta máquina (siempre las mismas: así se reconoce una máquina)
  Object.assign(quirk('e'), { dy: -1.2 });
  Object.assign(quirk('a'), { rot: 0.04, dx: 0.7 });
  Object.assign(quirk('t'), { ink: 0.78 });
  Object.assign(quirk('r'), { dy: 1.0 });
  Object.assign(quirk('o'), { ink: 1 });
  Object.assign(quirk('´'), { dx: 1.6, dy: 1.4, ink: 0.8 });
  let lineInk = 1, lineDx = 0, lineDy = 0;
  g.font = `${size}px ${family}`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillStyle = g.strokeStyle = INK.ribbon;
  g.lineWidth = 0.55; // la tinta se corre un poco: tipos algo más gruesos (y se leen mejor en las gafas)
  const cellX = (col) => x0 + (col + 0.5) * pitch;
  function strike(ch, col, y) {
    const k = quirk(ch);
    let a = k.ink * lineInk * (0.86 + rnd() * 0.14);
    if (rnd() < 0.03) a *= 0.55; // golpe flojo
    g.save();
    g.translate(cellX(col) + k.dx + lineDx + (rnd() - 0.5) * 0.5, y + k.dy + lineDy + (CAPS.test(ch) ? -0.8 : 0) + (rnd() - 0.5) * 0.6);
    g.rotate(k.rot + (rnd() - 0.5) * 0.014);
    g.globalAlpha = Math.min(1, a);
    g.fillText(ch, 0, 0);
    g.strokeText(ch, 0, 0);
    if (rnd() < 0.012) { // rebote del tipo: una sombra corrida
      g.globalAlpha = a * 0.28;
      g.fillText(ch, 1.4, -0.5);
    }
    g.restore();
  }
  // Escribe una línea en la columna `col`. Marcas: [abc] = tecleado y tachado luego con «xxx»
  // encima; {ab} = «a» corregida tecleando «b» en la misma casilla.
  function type(text, col, y) {
    lineInk = 0.9 + rnd() * 0.1;
    lineDx = (rnd() - 0.5) * 1.2;
    lineDy = (rnd() - 0.5) * 0.8;
    let c = col, mark = -1, over = -1;
    for (const ch of text) {
      if (ch === '[') { mark = c; continue; }
      if (ch === ']') { for (let i = mark; i < c; i++) strike('x', i, y); continue; }
      if (ch === '{') { over = 0; continue; }
      if (ch === '}') { over = -1; c++; continue; }
      if (ch !== ' ') {
        if (DEAD[ch]) { strike(DEAD[ch], c, y); strike('´', c, y); } else strike(ch, c, y);
      }
      if (over >= 0) over++; else c++;
    }
  }
  return { type, cellX, pitch };
}

// ---------------------------------------------------------------------------
// Emblema genérico de asistencia (escudo con cruz griega y laurel). Nada de símbolos
// políticos ni logotipos reales.
// ---------------------------------------------------------------------------
function emblem(g, cx, cy, s, color) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.fillStyle = g.strokeStyle = color;
  const shield = new Path2D('M-16,-21 L16,-21 L16,0 Q16,16 0,23 Q-16,16 -16,0 Z');
  g.lineWidth = 2.4;
  g.stroke(shield);
  g.save();
  g.translate(0, 0.8);
  g.scale(0.8, 0.8);
  g.lineWidth = 1.2;
  g.stroke(shield);
  g.restore();
  g.fillRect(-2.6, -14, 5.2, 27); // cruz griega
  g.fillRect(-11, -3.4, 22, 5.2);
  // laurel: dos ramas atadas abajo
  g.lineWidth = 1.1;
  for (const sd of [-1, 1]) {
    g.beginPath();
    const a0 = Math.PI / 2 + sd * 0.25, a1 = Math.PI / 2 + sd * 2.35;
    g.arc(0, 1, 27, Math.min(a0, a1), Math.max(a0, a1));
    g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = a0 + (a1 - a0) * (i / 7.6);
      for (const io of [-1, 1]) {
        const rr = 27 + io * 3.4;
        g.save();
        g.translate(Math.cos(a) * rr, 1 + Math.sin(a) * rr);
        g.rotate(a + (sd > 0 ? Math.PI / 2 : -Math.PI / 2) + io * sd * 0.55);
        g.beginPath();
        g.ellipse(0, 0, 4.2, 1.7, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    }
  }
  g.beginPath(); // lazo
  g.ellipse(-4, 28, 4, 2.2, 0.3, 0, Math.PI * 2);
  g.ellipse(4, 28, 4, 2.2, -0.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

// ---------------------------------------------------------------------------
// Sellos de caucho (tampón): se pintan en su capa, se les quitan huecos de tinta y se
// estampan girados, con un pelín de corrido y un segundo apoyo muy tenue.
// ---------------------------------------------------------------------------
export function rubber(x, w, h, draw, { cx, cy, rot = 0, color, seed, voids = 0.9, alpha = 0.85, blur = 0.7, scale = 1 }) {
  const [c, g] = layer(w, h);
  g.fillStyle = g.strokeStyle = color;
  draw(g, w, h);
  inkWear(g, w, h, seed, { voids, speck: 0.4, speckStrength: 0.75 });
  put(x, c, cx + 1.4, cy + 0.9, { rot: rot + 0.004, alpha: alpha * 0.16, blur: blur + 1, scale });
  put(x, c, cx, cy, { rot, alpha, blur, scale });
  // tinta acumulada en los bordes del caucho: copia más nítida y tenue
  put(x, c, cx, cy, { rot, alpha: alpha * 0.25, scale });
}

function roundStamp(x, cx, cy, seed) {
  const S = 198;
  rubber(x, S, S, (g) => {
    const c = S / 2;
    g.lineWidth = 3.2;
    g.beginPath(); g.arc(c, c, 93, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.4;
    g.beginPath(); g.arc(c, c, 87.5, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c, c, 61, 0, Math.PI * 2); g.stroke();
    ringLabel(g, c, c, 74.2, 'INSTITUTO NACIONAL DE PREVISIÓN', 'VALDEPERAL', 14.5);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillRect(c - 2, c - 49, 4, 15); // crucecita
    g.fillRect(c - 6.5, c - 43.5, 13, 4);
    g.font = `bold 16px ${SANS}`;
    fitText(g, 'ASISTENCIA', c, c - 9, 96);
    fitText(g, 'SANITARIA', c, c + 9, 92);
    g.fillRect(c - 31, c + 16, 62, 1.5);
    g.font = `bold 12.5px ${SANS}`;
    fitText(g, 'MÉDICO DE ZONA', c, c + 32, 90);
  }, { cx, cy, rot: 0.21, color: INK.violet, seed, voids: 0.9, alpha: 0.82, scale: 0.95 });
}

function registryStamp(x, cx, cy, seed) {
  const w = 300, h = 118;
  rubber(x, w, h, (g) => {
    g.lineWidth = 3.6;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.lineWidth = 1.4;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.textAlign = 'center';
    g.font = `bold 21px ${SANS}`;
    tracked(g, 'REGISTRO DE SALIDA', w / 2, 40, 1.6);
    g.fillRect(26, 50, w - 52, 1.6);
    // fechador: ruedas de la fecha, algo torcidas respecto al marco
    g.save();
    g.translate(w / 2 + 2, 77);
    g.rotate(-0.012);
    g.font = `bold 25px ${SANS}`;
    tracked(g, '29 OCT. 1974', 0, 0, 1.5);
    g.restore();
    g.font = `bold 19px ${SANS}`;
    g.textAlign = 'left';
    g.fillText('N.º', 88, 103);
    g.save(); // numerador: entintado aparte, más negro y desplazado
    g.globalAlpha = 0.95;
    g.translate(128, 104);
    g.rotate(0.02);
    g.font = `bold 21px ${SANS}`;
    tracked(g, '2417', 0, 0, 2.5);
    g.restore();
  }, { cx, cy, rot: -0.045, color: INK.regBlue, seed, voids: 0.85, alpha: 0.82 });
}

// ---------------------------------------------------------------------------
// Rúbrica del médico a pluma: nombre ilegible («A. Rubio») y el garabato de debajo
// ---------------------------------------------------------------------------
function signature(x, ox, oy, seed) {
  const W = 470, H = 150;
  const [c, g] = layer(W, H);
  const rnd = mulberry32(seed);
  g.strokeStyle = INK.pen;
  g.translate(16, 66);
  g.scale(1.2, 1.2);
  const jit = (pts) => pts.map(([a, b]) => [a + (rnd() - 0.5) * 1.2, b + (rnd() - 0.5) * 1.2]);
  const name = jit([
    [0, 34], [8, 8], [19, -22], [25, -33], [29, -14], [34, 26], [27, 14], [12, 7], [4, 13], [22, 4], [46, 0],
    [56, -20], [60, -30], [62, 14], [68, -8], [82, -14], [85, -2], [72, 4], [92, 18], [102, 4], [106, 15], [114, 2], [119, 15],
    [131, -32], [136, -38], [138, 15], [150, 2], [144, 12], [160, 4], [164, 15], [174, 4], [184, 7], [180, 15], [171, 8], [198, 2],
  ]);
  const flourish = jit([
    [198, 2], [226, -6], [248, 8], [234, 28], [170, 38], [76, 36], [20, 30], [60, 22], [196, 24], [278, 15], [236, 39], [306, 34], [342, 27],
  ]);
  // la plumilla: más gruesa al bajar, fina al subir y en los latigazos
  const pen = (base) => (t, dx, dy) => base * (0.55 + 0.55 * Math.max(0, dy) + 0.15 * Math.abs(dx)) * Math.min(1, t * 14, (1 - t) * 9 + 0.25);
  handStroke(g, name, pen(2.6), 0.7);
  handStroke(g, flourish, pen(2.4), 0.7);
  // punto de tinta al apoyar la pluma
  g.fillStyle = INK.pen;
  g.beginPath(); g.arc(0, 34, 2.2, 0, Math.PI * 2); g.fill();
  g.setTransform(1, 0, 0, 1, 0, 0);
  inkWear(g, W, H, seed + 3, { voids: 0.2, speck: 0.15, speckStrength: 0.4 });
  put(x, c, ox, oy, { alpha: 0.92, blur: 0.45, cx: 0, cy: 0, rot: -0.06 });
}

// ---------------------------------------------------------------------------
// LA CARTA
// ---------------------------------------------------------------------------
const PITCH = 18, X0 = 96, LINE = 33, GAP = 10;
// Cabecera: [línea base, columna, texto]. Cuerpo: [columna, texto]; null = punto y aparte.
const HEADER = [
  [240, 20, 'N/Ref.: AS-1.183/74'],
  [273, 20, 'Registro de salida n.º 2.417'],
  [328, 15, 'Valdeperal, 28 de octubre de 1974'],
  [386, 0, 'Sra. D.ª Rosario Alonso Prieto'],
  [419, 0, 'C/ del Pozo, 9'],
  [452, 0, 'VALDEPERAL'],
  [506, 0, 'Asunto: Visita domiciliaria. Su escrito'],
  [539, 8, 'del día 21.'],
];
const BODY_TOP = 594;
const BODY_ES = [
  [0, 'Muy señora mía:'], null,
  [6, 'Atendiendo a su escrito del día 21, el'],
  [0, 'pasado 25 giré visita a su domicilio para'],
  [0, 'reconocer a la menor que usted llama «Ampa-'],
  [0, 'rito», de siete años según usted, que «tose'],
  [0, 'de noche».'], null,
  [6, 'No encontré a ninguna menor, ni figura en'],
  [0, 'los archivos de este Inst{ui}tuto beneficiaria'],
  [0, 'alguna con ese nombre. La puerta del fondo del'],
  [0, 'pasillo estaba cerrada, y manifestó usted no'],
  [0, 'tener la llave.'], null,
  [6, 'Durante la visita se oyó toser tras la'],
  [0, 'pared del cuarto de aseo. Lo atribuyo a las'],
  [0, 'cañerías.'], null, // ← el lápiz de la abuela: «ES ELLA.»
  [6, 'Le ruego que no siga dejando leche ante'],
  [0, 'esa puerta, pues atrae a los ratones, y que'],
  [0, 'no rece usted de rodillas en el pasillo, a'],
  [0, 'su edad.'], null,
  [6, 'Le prescribo reposo. No pase sola la'],
  [0, 'noche de Ánimas: he dado aviso a su nieta.'], null,
  [6, 'Dios guarde a Vd. muchos años.'],
];
const SIGN_ES = [[1352, 23, 'EL MÉDICO DE ZONA,'], [1462, 16, 'Fdo.: Dr. Anselmo Rubio Carrasco']];
// En inglés: el mismo número de líneas y de aparte (la maqueta es fija: la firma va debajo).
const HEADER_EN = [
  [240, 20, 'Our ref.: AS-1.183/74'],
  [273, 20, 'Outgoing register no. 2,417'],
  [328, 15, 'Valdeperal, 28 October 1974'],
  [386, 0, 'Mrs Rosario Alonso Prieto'],
  [419, 0, 'C/ del Pozo, 9'],
  [452, 0, 'VALDEPERAL'],
  [506, 0, 'Re: Home visit. Your letter of'],
  [539, 4, 'the 21st.'],
];
const BODY_EN = [
  [0, 'Dear Madam,'], null,
  [6, 'Further to your letter of the 21st, I'],
  [0, 'called on the 25th to examine the child'],
  [0, 'you call "Amparito", aged seven by your'],
  [0, 'account, who "coughs at night".'], null,
  [6, 'I found no child there, nor does this'],
  [0, 'Inst{ui}tute have any beneficiary of that'],
  [0, 'name on record. The door at the end of the'],
  [0, 'corridor was locked, and you said you did'],
  [0, 'not have the key.'], null,
  [6, 'During my visit, coughing was heard from'],
  [0, 'behind the wall of the washroom. I put it'],
  [0, 'down to the pipes.'], null, // ← el lápiz de la abuela: «IT'S HER.»
  [6, 'I must ask you to stop leaving milk in'],
  [0, 'front of that door, as it attracts mice,'],
  [0, 'and not to pray on your knees in the'],
  [0, 'corridor, at your age.'], null,
  [6, "I prescribe rest. On All Souls' Night"],
  [0, 'you must not be alone: I have written to'],
  [0, 'your granddaughter.'], null,
  [6, 'Yours faithfully,'],
];
const SIGN_EN = [[1352, 23, 'THE DISTRICT DOCTOR,'], [1462, 16, 'Signed: Dr Anselmo Rubio Carrasco']];
const HEADER_ES = HEADER;
const BODY = EN ? BODY_EN : BODY_ES;
const SIGN = EN ? SIGN_EN : SIGN_ES;
// la línea de la pista (subrayada a lápiz) y las columnas de lo subrayado
const CLUE = EN ? { line: 'down to the pipes.', c0: 8, c1: 17, note: "IT'S HER." } : { line: 'cañerías.', c0: 0, c1: 8, note: 'ES ELLA.' };

export function letterTexture(fonts) {
  const type = typeFamily(fonts);
  const W = LW, H = LH;
  const [c, x] = layer(W, H);
  paper(x, W, H, 701, '#ece3ce', { fibers: 340, specks: 46, avoid: inPatch });

  // --- membrete impreso (tipografía de imprenta, tinta azul muy oscura) y el modelo del impreso
  const [pr, p] = layer(W, 240);
  p.fillStyle = INK.print;
  p.font = `italic 13px ${SERIF}`;
  p.fillText('Mod. A.S.-14', X0, 34);
  emblem(p, 126, 128, 1.08, INK.print);
  p.textAlign = 'center';
  const mid = 392;
  p.font = `bold 21px ${SERIF}`;
  tracked(p, 'INSTITUTO NACIONAL DE PREVISIÓN', mid, 86, 1.2);
  p.font = `bold 19px ${SERIF}`;
  tracked(p, 'SEGURIDAD SOCIAL', mid, 113, 4.2);
  p.font = `italic 19px ${SERIF}`;
  p.fillText('Delegación Provincial de Zamora', mid, 141);
  p.font = `19px ${SERIF}`;
  p.fillText('Servicio de Asistencia Sanitaria', mid, 166);
  p.fillText('Médico de Zona · Valdeperal', mid, 191);
  p.fillRect(mid - 70, 204, 140, 1.4);
  inkWear(p, W, 240, 702, { voids: 0, speck: 0.12, speckStrength: 0.35 });
  put(x, pr, 0, 0, { cx: 0, cy: 0, alpha: 0.95, blur: 0.35 });

  // --- texto a máquina
  const [ik, k] = layer(W, H);
  const tw = typewriter(k, type, { x0: X0, pitch: PITCH, seed: 703 });
  for (const [y, col, t] of (EN ? HEADER_EN : HEADER_ES)) tw.type(t, col, y);
  let y = BODY_TOP, clueY = 0;
  for (const ln of BODY) {
    if (!ln) { y += GAP; continue; }
    tw.type(ln[1], ln[0], y);
    if (ln[1] === CLUE.line) clueY = y;
    y += LINE;
  }
  for (const [yy, col, t] of SIGN) tw.type(t, col, yy);
  inkWear(k, W, H, 704, { voids: 0.35, speck: 0.3, speckStrength: 0.55 });
  put(x, ik, 0, 0, { cx: 0, cy: 0, alpha: 0.5, blur: 0.8 });
  put(x, ik, 0, 0, { cx: 0, cy: 0, alpha: 0.92 });

  // --- firma, sellos de caucho
  signature(x, 530, 1336, 705);
  roundStamp(x, 505, 1401, 706);
  registryStamp(x, 812, 118, 707);

  // --- el lápiz de la abuela: «ES ELLA.» junto a las cañerías; abajo, la muñeca boca abajo junto al
  // rosario, dibujada, y «¡SIEMPRE!» (lo único que dice de ella)
  pencilNote(x, tw, clueY, 708);
  dollSketch(x, 100, 1352, 714);

  // --- manchas: cera de vela, dedos sucios
  waxDrop(x, 984, 706, 8.5, 709);
  thumbprint(x, 1000, 1462, 30, 40, -0.5, 710, 0.22);
  thumbprint(x, 22, 30, 22, 30, 2.4, 711, 0.1);

  // --- dobleces (en tres: zigzag) y un leve amarilleo de 5 días
  crease(x, W, H / 3, -1, 712);
  crease(x, W, (2 * H) / 3, 1, 713);
  edgeWear(x, W, H, { k: 0.55, band: 40 });
  return canvasTexture(c, { aniso: 16 });
}

function pencilNote(x, tw, baseY, seed) {
  const rnd = mulberry32(seed);
  const ox = 70, oy = baseY - 80, W = 940, H = 132;
  const [c, g] = layer(W, H);
  g.strokeStyle = g.fillStyle = INK.graphite;
  const by = baseY - oy;
  // una raya temblona bajo «cañerías» y, detrás, «ES ELLA.»
  const x0 = tw.cellX(CLUE.c0) - tw.pitch * 0.4 - ox, x1 = tw.cellX(CLUE.c1) + tw.pitch * 0.6 - ox;
  shakyLine(g, x0, by + 7, x1, by + 5, rnd, { amp: 0.9, w0: 2.3, w1: 3.1 });
  handCaps(g, CLUE.note, x1 + 34, by + 4, 34, rnd);
  inkWear(g, W, H, seed + 1, { voids: 0, speck: 0.35, speckStrength: 0.5 });
  put(x, c, ox, oy, { cx: 0, cy: 0, alpha: 0.95, blur: 0.35 });
}

// La muñeca, dibujada a lápiz por la abuela en el margen de abajo: tumbada boca abajo (se le ve la
// nuca con su pelo, la espalda del vestido, los brazos pegados), el rosario al lado y «¡SIEMPRE!»
function dollSketch(x, ox, oy, seed) {
  const rnd = mulberry32(seed);
  const W = 420, H = 150;
  const [c, g] = layer(W, H);
  g.strokeStyle = g.fillStyle = INK.graphite;
  const P = (u, v) => [u, v];
  // la cabeza (de nuca) y el pelo, a rayas
  const hx = 34, hy = 52;
  pencilStroke(g, [P(hx, hy - 14), P(hx - 13, hy - 6), P(hx - 12, hy + 9), P(hx + 2, hy + 15), P(hx + 14, hy + 4), P(hx + 11, hy - 11), P(hx - 1, hy - 15)], rnd, { w0: 2, w1: 2.4 });
  for (let i = 0; i < 9; i++) pencilStroke(g, [P(hx - 9 + i * 2.2, hy - 12 + rnd() * 3), P(hx - 7 + i * 2.4, hy + 10 + rnd() * 3)], rnd, { w0: 1.2, w1: 1.6, amp: 0.4 });
  // el cuerpo: el vestido, ancho, tumbado hacia la derecha
  pencilStroke(g, [P(hx + 14, hy - 8), P(hx + 42, hy - 13), P(hx + 78, hy - 10), P(hx + 98, hy - 2), P(hx + 96, hy + 12), P(hx + 70, hy + 17), P(hx + 36, hy + 15), P(hx + 15, hy + 8)], rnd, { w0: 2.2, w1: 2.6 });
  pencilStroke(g, [P(hx + 44, hy - 12), P(hx + 47, hy + 15)], rnd, { w0: 1.6, w1: 2 }); // el fajín
  // los pies (zapatitos) y un brazo pegado
  pencilStroke(g, [P(hx + 98, hy - 1), P(hx + 112, hy - 4), P(hx + 114, hy + 2)], rnd, { w0: 2, w1: 2 });
  pencilStroke(g, [P(hx + 97, hy + 9), P(hx + 111, hy + 9), P(hx + 112, hy + 14)], rnd, { w0: 2, w1: 2 });
  pencilStroke(g, [P(hx + 22, hy + 13), P(hx + 40, hy + 19), P(hx + 58, hy + 18)], rnd, { w0: 1.6, w1: 2 });
  // una flecha hacia abajo sobre ella (la cara, contra el suelo)
  pencilStroke(g, [P(hx + 56, hy - 44), P(hx + 57, hy - 20)], rnd, { w0: 2.2, w1: 2.4 });
  pencilStroke(g, [P(hx + 49, hy - 29), P(hx + 57, hy - 19), P(hx + 65, hy - 28)], rnd, { w0: 2.2, w1: 2.2 });
  // el suelo, una raya
  shakyLine(g, 6, hy + 24, 176, hy + 23, rnd, { amp: 0.8, w0: 1.6, w1: 2.2 });
  // el rosario, al lado: un lazo de cuentas y la cruz
  const rx = 214, ry = 46;
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    g.beginPath();
    g.ellipse(rx + Math.cos(a) * 22, ry + Math.sin(a) * 13, 2.2, 2.0, 0, 0, Math.PI * 2);
    g.fill();
  }
  pencilStroke(g, [P(rx + 18, ry + 9), P(rx + 30, ry + 26)], rnd, { w0: 1.4, w1: 1.6 });
  pencilStroke(g, [P(rx + 32, ry + 24), P(rx + 37, ry + 44)], rnd, { w0: 2, w1: 2.2 });
  pencilStroke(g, [P(rx + 28, ry + 31), P(rx + 42, ry + 30)], rnd, { w0: 2, w1: 2.2 });
  // ¡SIEMPRE!, subrayado dos veces
  handCaps(g, EN ? 'ALWAYS!' : '¡SIEMPRE!', 30, hy + 74, 34, rnd);
  shakyLine(g, 26, hy + 82, 232, hy + 77, rnd, { amp: 1, w0: 2.2, w1: 3 });
  shakyLine(g, 34, hy + 88, 226, hy + 84, rnd, { amp: 1.1, w0: 1.8, w1: 2.6 });
  inkWear(g, W, H, seed + 1, { voids: 0, speck: 0.35, speckStrength: 0.5 });
  put(x, c, ox, oy, { cx: 0, cy: 0, alpha: 0.92, blur: 0.35, rot: -0.03 });
}

// Mayúsculas a lápiz de la abuela: trazos en una caja de 1 de alto (y hacia abajo, 1 = línea
// base). l = tramos rectos, c = curva suave, d = punto; w = presión al empezar y al acabar.
const BOWL = [[0.05, 0.03], [0.34, 0.0], [0.53, 0.14], [0.5, 0.36], [0.28, 0.5], [0.06, 0.5]];
const HAND_CAPS = {
  '¡': { w: 0.26, s: [{ d: [0.13, 0.08] }, { c: [[0.13, 0.32], [0.12, 0.7], [0.11, 1.06]], w: [1.5, 3.4] }] },
  'S': { w: 0.6, s: [{ c: [[0.56, 0.15], [0.36, 0.0], [0.1, 0.06], [0.07, 0.3], [0.3, 0.47], [0.54, 0.63], [0.55, 0.86], [0.32, 1.0], [0.02, 0.9]] }] },
  'I': { w: 0.24, s: [{ l: [[0.13, 0.0], [0.11, 1.0]] }] },
  'E': { w: 0.55, s: [{ l: [[0.52, 0.03], [0.06, 0.0], [0.04, 1.0], [0.55, 0.97]] }, { l: [[0.05, 0.5], [0.42, 0.47]] }] },
  'M': { w: 0.8, s: [{ l: [[0.02, 1.0], [0.08, 0.0], [0.38, 0.62], [0.68, 0.02], [0.76, 1.0]] }] },
  'P': { w: 0.55, s: [{ l: [[0.06, 1.02], [0.05, 0.0]] }, { c: BOWL }] },
  'R': { w: 0.6, s: [{ l: [[0.06, 1.02], [0.05, 0.0]] }, { c: BOWL }, { l: [[0.24, 0.5], [0.58, 1.0]] }] },
  '!': { w: 0.26, s: [{ c: [[0.13, -0.02], [0.14, 0.36], [0.15, 0.72]], w: [3.4, 1.5] }, { d: [0.15, 0.94] }] },
  'N': { w: 0.64, s: [{ l: [[0.04, 1.0], [0.06, 0.0], [0.58, 1.0], [0.6, 0.0]] }] },
  'O': { w: 0.66, s: [{ c: [[0.34, 0.0], [0.09, 0.12], [0.02, 0.5], [0.12, 0.9], [0.36, 1.0], [0.58, 0.86], [0.64, 0.46], [0.52, 0.1], [0.28, 0.03]] }] },
  'T': { w: 0.6, s: [{ l: [[0.0, 0.03], [0.6, 0.0]] }, { l: [[0.3, 0.02], [0.31, 1.0]] }] },
  'A': { w: 0.64, s: [{ l: [[0.0, 1.0], [0.32, 0.0], [0.64, 1.0]] }, { l: [[0.14, 0.62], [0.52, 0.6]] }] },
  'L': { w: 0.5, s: [{ l: [[0.07, 0.0], [0.05, 1.0], [0.5, 0.97]] }] },
  '.': { w: 0.22, s: [{ d: [0.1, 0.94] }] },
  // (para el inglés)
  'H': { w: 0.6, s: [{ l: [[0.05, 0.0], [0.04, 1.0]] }, { l: [[0.56, 0.0], [0.55, 1.0]] }, { l: [[0.05, 0.5], [0.55, 0.48]] }] },
  'W': { w: 0.9, s: [{ l: [[0.0, 0.0], [0.2, 1.0], [0.45, 0.35], [0.68, 1.0], [0.88, 0.0]] }] },
  'Y': { w: 0.6, s: [{ l: [[0.0, 0.0], [0.3, 0.5]] }, { l: [[0.6, 0.0], [0.3, 0.5], [0.29, 1.0]] }] },
  "'": { w: 0.18, s: [{ c: [[0.1, -0.02], [0.09, 0.14], [0.06, 0.28]], w: [3, 1.4] }] },
  'U': { w: 0.62, s: [{ c: [[0.05, 0.0], [0.04, 0.7], [0.18, 0.98], [0.42, 0.98], [0.57, 0.7], [0.58, 0.0]] }] },
  'D': { w: 0.62, s: [{ l: [[0.06, 1.0], [0.05, 0.0]] }, { c: [[0.05, 0.02], [0.35, 0.03], [0.58, 0.25], [0.6, 0.6], [0.45, 0.9], [0.2, 1.0], [0.05, 0.99]] }] },
  'C': { w: 0.6, s: [{ c: [[0.56, 0.15], [0.36, 0.0], [0.1, 0.12], [0.03, 0.5], [0.12, 0.88], [0.36, 1.0], [0.58, 0.86]] }] },
  'G': { w: 0.64, s: [{ c: [[0.58, 0.15], [0.38, 0.0], [0.1, 0.12], [0.03, 0.5], [0.12, 0.88], [0.36, 1.0], [0.58, 0.86], [0.6, 0.55]] }, { l: [[0.6, 0.55], [0.36, 0.55]] }] },
  'K': { w: 0.58, s: [{ l: [[0.05, 0.0], [0.04, 1.0]] }, { l: [[0.55, 0.0], [0.06, 0.55]] }, { l: [[0.22, 0.4], [0.57, 1.0]] }] },
  'V': { w: 0.62, s: [{ l: [[0.0, 0.0], [0.31, 1.0], [0.62, 0.0]] }] },
  'B': { w: 0.58, s: [{ l: [[0.06, 1.02], [0.05, 0.0]] }, { c: BOWL }, { c: [[0.06, 0.5], [0.38, 0.5], [0.58, 0.66], [0.55, 0.88], [0.3, 1.0], [0.06, 1.0]] }] },
  'F': { w: 0.5, s: [{ l: [[0.5, 0.03], [0.06, 0.0], [0.04, 1.0]] }, { l: [[0.05, 0.5], [0.4, 0.47]] }] },
};

export function handCaps(g, text, x0, base, cap, rnd) {
  let px = x0, drift = 0;
  for (const ch of text) {
    const gl = HAND_CAPS[ch];
    if (!gl) { px += cap * 0.4; continue; }
    const k = cap * (0.92 + rnd() * 0.16), top = base + drift + (rnd() - 0.5) * 3 - k, slant = 0.1 + rnd() * 0.06;
    const P = ([u, v]) => [px + (u + slant * (1 - v)) * k, top + v * k];
    for (const st of gl.s) {
      if (st.d) {
        const [cx, cy] = P(st.d);
        g.beginPath();
        g.ellipse(cx, cy, 2.6, 2.1, rnd(), 0, Math.PI * 2);
        g.fill();
        continue;
      }
      const [w0, w1] = st.w || [2.4, 2.8];
      if (st.l) for (let i = 0; i < st.l.length - 1; i++) pencilStroke(g, [P(st.l[i]), P(st.l[i + 1])], rnd, { w0, w1 });
      else pencilStroke(g, st.c.map(P), rnd, { w0, w1 });
    }
    px += gl.w * k + cap * (0.14 + rnd() * 0.1);
    drift -= 0.45; // la línea se le va subiendo
  }
}

// Trazo de lápiz tembloroso: curva suave (o recta) + temblor lento y fino a lo largo del trazo
export function pencilStroke(g, ctrl, rnd, { w0 = 2.4, w1 = 2.8, amp = 0.75 } = {}) {
  let pts = sampleCurve(ctrl, 1.5);
  const ph1 = rnd() * 9, ph2 = rnd() * 9;
  let s = 0;
  pts = pts.map((p, i) => {
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const q = pts[Math.min(pts.length - 1, i + 1)], r = pts[Math.max(0, i - 1)];
    const tx = q[0] - r[0], ty = q[1] - r[1], l = Math.hypot(tx, ty) || 1;
    const off = amp * (0.8 * Math.sin(s * 0.42 + ph1) + 0.45 * Math.sin(s * 1.3 + ph2));
    return [p[0] - (ty / l) * off, p[1] + (tx / l) * off];
  });
  g.lineCap = 'round';
  for (let i = 1; i < pts.length; i++) {
    const t = i / pts.length;
    g.lineWidth = (w0 + (w1 - w0) * t) * (0.85 + 0.15 * Math.sin(t * 17 + ph1));
    g.beginPath();
    g.moveTo(pts[i - 1][0], pts[i - 1][1]);
    g.lineTo(pts[i][0], pts[i][1]);
    g.stroke();
  }
}

// ---------------------------------------------------------------------------
// EL SOBRE
// ---------------------------------------------------------------------------
export function envelopeTexture(fonts) {
  const [c, x] = layer(EW, EH * 2);
  x.drawImage(envelopeFront(typeFamily(fonts)), 0, 0);
  x.drawImage(envelopeBack(), 0, EH);
  return canvasTexture(c, { aniso: 16 });
}

const ENV_PAPER = '#e5dac0';

function envelopeFront(type) {
  const W = EW, H = EH;
  const [c, x] = layer(W, H);
  paper(x, W, H, 801, ENV_PAPER, { fibers: 220, specks: 30 });

  // membrete impreso
  const [pr, p] = layer(W, 150);
  p.fillStyle = INK.print;
  emblem(p, 66, 76, 0.98, INK.print);
  p.textAlign = 'left';
  p.font = `bold 19px ${SERIF}`;
  tracked(p, 'INSTITUTO NACIONAL DE PREVISIÓN', 112, 62, 1);
  p.font = `bold 17px ${SERIF}`;
  tracked(p, 'SEGURIDAD SOCIAL', 112, 87, 3.4);
  p.font = `italic 18px ${SERIF}`;
  p.fillText('Servicio Oficial', 112, 112);
  p.fillRect(112, 122, 120, 1.3);
  inkWear(p, W, 150, 802, { voids: 0, speck: 0.12, speckStrength: 0.35 });
  put(x, pr, 0, 0, { cx: 0, cy: 0, alpha: 0.95, blur: 0.35 });

  // dirección a máquina (y una referencia abajo)
  const [ik, k] = layer(W, H);
  const tw = typewriter(k, type, { x0: 410, pitch: 16.6, seed: 803 });
  tw.type('Sra. D.ª Rosario Alonso Prieto', 0, 270);
  tw.type('C/ del Pozo, 9', 0, 307);
  tw.type('VALDEPERAL', 0, 344);
  tw.type('__________', 0, 347);
  tw.type('(Zamora)', 0, 381);
  const tw2 = typewriter(k, type, { x0: 40, pitch: 16.6, seed: 804 });
  tw2.type('N/Ref.: AS-1.183/74', 0, 494);
  inkWear(k, W, H, 805, { voids: 0.35, speck: 0.3, speckStrength: 0.55 });
  put(x, ik, 0, 0, { cx: 0, cy: 0, alpha: 0.5, blur: 0.8 });
  put(x, ik, 0, 0, { cx: 0, cy: 0, alpha: 0.92 });

  // sellos de correos (pegados), etiqueta de certificado y matasellos encima
  glueStamp(x, postageStamp('rose', 806), 818, 92, -0.022);
  glueStamp(x, postageStamp('castle', 807), 934, 96, 0.016);
  glueStamp(x, registeredLabel(), 150, 206, -0.03, 1);
  postmark(x, 954, 152, 809, '29 OCT 74', { waves: 6, wavesLen: 350, rot: -0.05, voids: 0.9 });

  // uso: esquinas y bordes manoseados, un doblez del cartero, dedos
  softFold(x, [690, H], [W, 300], 810);
  thumbprint(x, 990, 470, 26, 34, 0.6, 811, 0.12);
  thumbprint(x, 40, 380, 22, 30, -0.9, 812, 0.07);
  edgeWear(x, W, H, { k: 0.7, band: 34 });
  return c;
}

function envelopeBack() {
  const W = EW, H = EH;
  const [c, x] = layer(W, H);
  paper(x, W, H, 821, ENV_PAPER, { fibers: 220, specks: 30 });
  const tip = [W / 2, 300]; // punta de la solapa de arriba
  // solapa de abajo: sus cantos suben desde las esquinas hasta meterse bajo la de arriba
  const cut = 415; // donde los cantos se cruzan con la solapa de arriba
  const yAt = (px) => H - ((H - 178) * px) / (W / 2);
  flapEdge(x, [[0, H], [cut, yAt(cut)]], -1, 0.7);
  flapEdge(x, [[W, H], [W - cut, yAt(cut)]], 1, 0.7);
  // la solapa de arriba (encima de todo): su canto hace sombra
  flapEdge(x, [[0, 0], tip], 1, 1);
  flapEdge(x, [tip, [W, 0]], 1, 1);
  // remite impreso en la solapa
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = INK.print;
  x.globalAlpha = 0.9;
  x.textAlign = 'center';
  x.font = `italic 16px ${SERIF}`;
  x.fillText('Remite: Instituto Nacional de Previsión · Consultorio de Valdeperal', W / 2, 46);
  x.restore();
  // rasgada a dedo: la punta sigue pegada y el resto de la solapa se levantó rompiéndose
  tornFlap(x, tip, 822);
  // matasellos de llegada (certificado) y suciedad
  postmark(x, 196, 404, 823, '30 OCT 74', { waves: 0, rot: 0.42, alpha: 0.72 });
  // la abuela, a lápiz y temblando: no se cree lo que le dice el médico
  const [nc, ng] = layer(470, 92);
  ng.strokeStyle = ng.fillStyle = INK.graphite;
  handCaps(ng, EN ? 'IT IS NOT A LIE!' : '¡NO ES MENTIRA!', 12, 66, 34, mulberry32(826));
  inkWear(ng, 470, 92, 827, { voids: 0, speck: 0.35, speckStrength: 0.5 });
  put(x, nc, 600, 432, { rot: -0.06, alpha: 0.92, blur: 0.35 });
  thumbprint(x, 352, 182, 24, 32, 0.9, 824, 0.16);
  softFold(x, [W - 690, H], [0, 300], 825);
  edgeWear(x, W, H, { k: 0.7, band: 34 });
  return c;
}

// Canto de una solapa que monta sobre el papel de debajo: raya fina y sombra hacia `side`
function flapEdge(x, [a, b], side, k = 1) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
  const nx = (-dy / l) * side, ny = (dx / l) * side;
  x.save();
  x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 6; i++) {
    x.strokeStyle = `rgba(120,98,70,${(0.16 * k * (6 - i)) / 6})`;
    x.lineWidth = 1.6;
    x.beginPath();
    x.moveTo(a[0] + nx * i * 1.3, a[1] + ny * i * 1.3);
    x.lineTo(b[0] + nx * i * 1.3, b[1] + ny * i * 1.3);
    x.stroke();
  }
  x.strokeStyle = `rgba(95,76,54,${0.35 * k})`;
  x.lineWidth = 1.1;
  x.beginPath();
  x.moveTo(a[0], a[1]);
  x.lineTo(b[0], b[1]);
  x.stroke();
  x.restore();
}

// Solapa rasgada a dedo: el borde roto serpentea, con el bisel claro de la fibra rota, una
// rendija fina e irregular (el interior en sombra), un bocado arrancado y la sombra de la
// parte suelta sobre la punta, que sigue pegada.
function tornFlap(x, tip, seed) {
  const rnd = mulberry32(seed), nz = valueNoise2D(seed);
  const W = EW;
  const left = [236, (tip[1] * 236) / (W / 2)], right = [800, (tip[1] * (W - 800)) / (W / 2)];
  const n = 180, top = [], bot = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = left[0] + (right[0] - left[0]) * t;
    const base = left[1] + (right[1] - left[1]) * t + 86 * Math.sin(Math.PI * t) * (1 - 0.2 * t);
    const y = base + (fbm(nz, t * 8, 0.5, 3) - 0.5) * 26 + (nz(t * 120, 3.3) - 0.5) * 2.4;
    const bite = Math.max(0, 1 - Math.abs(t - 0.63) / 0.045);
    const gap = Math.max(0, (fbm(nz, t * 7, 9.1, 2) - 0.3) * 9 * Math.sin(Math.PI * t)) + 10 * bite * bite;
    top.push([px, y]);
    bot.push([px, y + gap]);
  }
  const path = (pts, dy = 0) => {
    x.beginPath();
    pts.forEach(([px, py], i) => (i ? x.lineTo(px, py + dy) : x.moveTo(px, py + dy)));
  };
  x.save();
  x.globalCompositeOperation = 'multiply'; // sombra de la parte suelta
  for (let k = 0; k < 6; k++) {
    path(bot, 1 + k * 1.3);
    x.strokeStyle = `rgba(125,104,78,${0.13 * (1 - k / 6)})`;
    x.lineWidth = 1.6;
    x.stroke();
  }
  x.globalCompositeOperation = 'source-over';
  x.beginPath(); // rendija: el interior del sobre
  top.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
  for (let i = n; i >= 0; i--) x.lineTo(bot[i][0], bot[i][1]);
  x.closePath();
  x.fillStyle = 'rgba(66,52,40,0.78)';
  x.fill();
  for (let i = 0; i < n; i++) { // bisel claro: la capa de arriba se rompe en diagonal y asoma fibra
    const t = i / n, wv = fbm(nz, t * 11, 4.4, 2);
    x.strokeStyle = `rgba(252,248,236,${0.4 + 0.45 * wv})`;
    x.lineWidth = 1 + 2.6 * wv;
    x.beginPath();
    x.moveTo(top[i][0], top[i][1] - 1.2);
    x.lineTo(top[i + 1][0], top[i + 1][1] - 1.2);
    x.stroke();
  }
  path(bot, 0.9);
  x.strokeStyle = 'rgba(252,248,236,0.5)';
  x.lineWidth = 1.4;
  x.stroke();
  x.lineCap = 'round'; // pelusa de fibras colgando sobre la rendija
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const t = rnd(), [ax, ay] = top[i], [bx, by] = top[i + 1];
      const px = ax + (bx - ax) * t, py = ay + (by - ay) * t;
      const len = 1 + rnd() * 3.2, a = Math.PI / 2 + (rnd() - 0.5) * 1.6;
      x.strokeStyle = `rgba(255,252,244,${0.35 + rnd() * 0.45})`;
      x.lineWidth = 0.5 + rnd() * 0.5;
      x.beginPath();
      x.moveTo(px, py - 0.5);
      x.lineTo(px + Math.cos(a) * len, py - 0.5 + Math.sin(a) * len);
      x.stroke();
    }
  }
  x.restore();
}

// Doblez suave (el sobre se dobló en la cartera del cartero)
export function softFold(x, a, b, seed) {
  const rnd = mulberry32(seed);
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.strokeStyle = 'rgba(140,118,88,0.22)';
  x.lineWidth = 1.2;
  x.beginPath();
  x.moveTo(a[0], a[1]);
  const n = 12;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    x.lineTo(a[0] + (b[0] - a[0]) * t + (rnd() - 0.5) * 2, a[1] + (b[1] - a[1]) * t + (rnd() - 0.5) * 2);
  }
  x.stroke();
  x.lineWidth = 7;
  x.strokeStyle = 'rgba(150,130,100,0.06)';
  x.stroke();
  x.restore();
}

// Pega un sello (lienzo al doble de resolución) con una sombrita de canto
export function glueStamp(x, src, cx, cy, rot, scale = 0.5) {
  const w = src.width * scale, h = src.height * scale;
  x.save();
  x.translate(cx, cy);
  x.rotate(rot);
  x.globalCompositeOperation = 'multiply';
  x.filter = 'blur(1.2px)';
  x.globalAlpha = 0.35;
  x.drawImage(src, -w / 2 + 0.8, -h / 2 + 1.2, w, h);
  x.filter = 'none';
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'source-over';
  x.drawImage(src, -w / 2, -h / 2, w, h);
  x.restore();
}

// Sello de correos inventado (grabado calcográfico de un color): papel blanco dentado, marco,
// «ESPAÑA», «CORREOS», el valor y una viñeta de rayas finas. Se pinta al doble y se reduce.
function postageStamp(kind, seed) {
  const w = 208, h = 248;
  let [c, g] = layer(w, h);
  const ink = kind === 'castle' ? '#1d4a33' : '#6c1b2a';
  g.fillStyle = '#f5f1e8';
  g.fillRect(0, 0, w, h);
  g.save(); // dentado de la perforación
  g.globalCompositeOperation = 'destination-out';
  const hole = (px, py) => { g.beginPath(); g.arc(px, py, 4.3, 0, Math.PI * 2); g.fill(); };
  for (let px = 6.5; px < w; px += 13) { hole(px, 0); hole(px, h); }
  for (let py = 6.5; py < h; py += 13) { hole(0, py); hole(w, py); }
  g.restore();
  const paperC = c, pg = g;
  [c, g] = layer(w, h); // la tinta del grabado, en su capa
  const m = 15;
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = 3;
  g.strokeRect(m, m, w - 2 * m, h - 2 * m);
  g.lineWidth = 1.1;
  g.strokeRect(m + 5, m + 5, w - 2 * m - 10, h - 2 * m - 10);
  const vx = m + 10, vy = m + 40, vw = w - 2 * (m + 10), vh = h - 2 * m - 40 - 54;
  g.save();
  g.beginPath();
  g.rect(vx, vy, vw, vh);
  g.clip();
  if (kind === 'castle') castleVignette(g, vx, vy, vw, vh, ink, seed);
  else roseVignette(g, vx, vy, vw, vh, ink);
  g.restore();
  g.lineWidth = 1.6;
  g.strokeRect(vx, vy, vw, vh);
  // el valor, en una cartela arriba a la izquierda de la viñeta
  const [num, unit] = kind === 'castle' ? ['3', 'PTAS'] : ['1', 'PTA'];
  g.fillStyle = '#f5f1e8';
  g.fillRect(vx + 4, vy + 4, 50, 32);
  g.fillStyle = ink;
  g.lineWidth = 1.4;
  g.strokeRect(vx + 4, vy + 4, 50, 32);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `bold 27px ${SERIF}`;
  g.fillText(num, vx + 18, vy + 31);
  g.font = `bold 11px ${SANS}`;
  g.fillText(unit, vx + 40, vy + 29);
  g.font = `bold 27px ${SERIF}`;
  tracked(g, 'ESPAÑA', w / 2, m + 32, 4);
  g.font = `bold 21px ${SERIF}`;
  tracked(g, 'CORREOS', w / 2, h - m - 17, 3.5);
  // tinta del grabado: algo irregular
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = g.createPattern(speckTile(seed, 0.12, 0.35), 'repeat');
  g.fillRect(0, 0, w, h);
  g.restore();
  pg.drawImage(c, 0, 0);
  return paperC;
}

// Viñeta del castillo (3 PTAS): cielo de rayas, cerro rayado y castillo con torres almenadas
function castleVignette(g, x, y, w, h, ink, seed) {
  const rnd = mulberry32(seed);
  g.strokeStyle = ink;
  for (let yy = y + 1; yy < y + h;) { // cielo: rayas más juntas y gruesas arriba
    const t = (yy - y) / h;
    g.lineWidth = 1.25 - t * 0.7;
    g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke();
    yy += 2.6 + t * 2.2;
  }
  const hill = new Path2D();
  hill.moveTo(x - 2, y + h * 0.8);
  hill.bezierCurveTo(x + w * 0.3, y + h * 0.66, x + w * 0.7, y + h * 0.7, x + w + 2, y + h * 0.76);
  hill.lineTo(x + w + 2, y + h + 2);
  hill.lineTo(x - 2, y + h + 2);
  hill.closePath();
  g.fillStyle = '#f5f1e8';
  g.fill(hill);
  g.save();
  g.clip(hill);
  g.lineWidth = 1;
  for (let k = -h; k < w + h; k += 3.4) { g.beginPath(); g.moveTo(x + k, y + h); g.lineTo(x + k + h, y); g.stroke(); }
  g.restore();
  g.lineWidth = 1.4;
  g.stroke(hill);
  const base = y + h * 0.78, cx = x + w / 2;
  const block = (bx, top, bw, merlons) => { // torre o lienzo: papel, rayado vertical, almenas
    const p = new Path2D();
    const mw = bw / (merlons * 2 - 1);
    p.moveTo(bx, base);
    p.lineTo(bx, top);
    for (let i = 0; i < merlons * 2 - 1; i++) {
      const mx = bx + i * mw;
      if (i % 2 === 0) { p.lineTo(mx, top - 7); p.lineTo(mx + mw, top - 7); p.lineTo(mx + mw, top); }
      else p.lineTo(mx + mw, top);
    }
    p.lineTo(bx + bw, base);
    p.closePath();
    g.fillStyle = '#f5f1e8';
    g.fill(p);
    g.save();
    g.clip(p);
    g.lineWidth = 0.9;
    for (let k = bx + 1; k < bx + bw; k += 3) { g.beginPath(); g.moveTo(k, top - 8); g.lineTo(k, base); g.stroke(); }
    g.lineWidth = 1; // lado en sombra: trama cruzada
    for (let k = -40; k < 60; k += 3.2) { g.beginPath(); g.moveTo(bx + bw * 0.62, top + k); g.lineTo(bx + bw, top + k + 9); g.stroke(); }
    g.restore();
    g.lineWidth = 1.5;
    g.stroke(p);
  };
  block(cx - 66, base - 52, 34, 3); // lienzos y torres
  block(cx + 32, base - 52, 34, 3);
  block(cx - 40, base - 40, 80, 5);
  block(cx - 20, base - 92, 40, 3); // torre del homenaje
  g.fillStyle = ink; // puerta y saeteras
  g.beginPath();
  g.moveTo(cx - 8, base); g.lineTo(cx - 8, base - 14); g.arc(cx, base - 14, 8, Math.PI, 0); g.lineTo(cx + 8, base); g.closePath();
  g.fill();
  for (const [wx, wy] of [[cx - 3, base - 76], [cx - 3, base - 58], [cx - 52, base - 38], [cx + 46, base - 38]]) g.fillRect(wx, wy, 5, 10);
  g.lineWidth = 1; // un pájaro o dos
  for (let i = 0; i < 2; i++) {
    const bx = x + 20 + rnd() * (w - 40), byy = y + 10 + rnd() * 16;
    g.beginPath(); g.moveTo(bx - 5, byy); g.quadraticCurveTo(bx - 2, byy - 3, bx, byy); g.quadraticCurveTo(bx + 2, byy - 3, bx + 5, byy); g.stroke();
  }
}

// Viñeta del rosetón (1 PTA): muro rayado, tracería en blanco y vidrieras en trama cruzada
function roseVignette(g, x, y, w, h, ink) {
  g.strokeStyle = ink;
  g.lineWidth = 0.9;
  for (let yy = y + 1; yy < y + h; yy += 3) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); }
  const cx = x + w / 2 + 14, cy = y + h / 2 + 3, R = Math.min(w, h) * 0.42;
  g.fillStyle = '#f5f1e8';
  g.beginPath(); g.arc(cx, cy, R + 6, 0, Math.PI * 2); g.fill();
  g.lineWidth = 1.6;
  g.beginPath(); g.arc(cx, cy, R + 6, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  // vidrios: cuñas entre radios con trama cruzada (oscuras)
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2 + 0.07, a1 = ((i + 1) / N) * Math.PI * 2 - 0.07;
    const wedge = new Path2D();
    wedge.arc(cx, cy, R - 3, a0, a1);
    wedge.arc(cx, cy, R * 0.32, a1, a0, true);
    wedge.closePath();
    g.save();
    g.clip(wedge);
    g.lineWidth = 0.9;
    for (let k = -R; k < R; k += 2.4) { g.beginPath(); g.moveTo(cx - R, cy + k); g.lineTo(cx + R, cy + k + R * 0.5); g.stroke(); }
    for (let k = -R; k < R; k += 2.8) { g.beginPath(); g.moveTo(cx + k, cy - R); g.lineTo(cx + k - R * 0.3, cy + R); g.stroke(); }
    g.restore();
    // lóbulo de piedra en la punta de cada vidrio
    const am = (a0 + a1) / 2;
    g.fillStyle = '#f5f1e8';
    g.beginPath(); g.arc(cx + Math.cos(am) * R * 0.78, cy + Math.sin(am) * R * 0.78, R * 0.11, 0, Math.PI * 2); g.fill();
    g.lineWidth = 1.1;
    g.stroke();
  }
  g.lineWidth = 1.5;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.32, cy + Math.sin(a) * R * 0.32); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke();
  }
  g.fillStyle = '#f5f1e8';
  g.beginPath(); g.arc(cx, cy, R * 0.32, 0, Math.PI * 2); g.fill();
  g.stroke();
  g.fillStyle = ink; // florón central
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.beginPath(); g.ellipse(cx + Math.cos(a) * R * 0.16, cy + Math.sin(a) * R * 0.16, R * 0.09, R * 0.05, a, 0, Math.PI * 2); g.fill();
  }
  g.beginPath(); g.arc(cx, cy, R * 0.06, 0, Math.PI * 2); g.fill();
  // enjutas de las esquinas, en trama más oscura
  g.lineWidth = 0.8;
  g.save();
  const sp = new Path2D();
  sp.rect(x, y, w, h);
  sp.arc(cx, cy, R + 8, 0, Math.PI * 2, true);
  g.clip(sp, 'evenodd');
  for (let k = -h; k < w + h; k += 2.6) { g.beginPath(); g.moveTo(x + k, y); g.lineTo(x + k - h, y + h); g.stroke(); }
  g.restore();
}

// Etiqueta de certificado: «R» grande en su recuadro, «CERTIFICADO» en rojo y el número
function registeredLabel() {
  const w = 196, h = 74;
  const [c, g] = layer(w, h);
  g.fillStyle = '#f6f3ec';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = '#181818';
  g.lineWidth = 1.4;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.lineWidth = 2.2;
  g.strokeRect(9, 9, 56, 56);
  g.textAlign = 'center';
  g.font = `bold 50px ${SERIF}`;
  g.fillText('R', 37, 56);
  g.fillStyle = INK.red;
  g.font = `bold 16px ${SANS}`;
  tracked(g, 'CERTIFICADO', 131, 26, 1);
  g.fillRect(74, 33, 114, 1.6);
  g.fillStyle = '#181818';
  g.font = `11px ${SANS}`;
  g.fillText('VALDEPERAL (Zamora)', 131, 47);
  g.font = `bold 19px ${SANS}`;
  g.fillText('N.º 0417', 131, 66);
  // papel engomado de estanco: algo amarillento y con dedos
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(238,228,204,0.75)';
  g.fillRect(0, 0, w, h);
  const sm = g.createRadialGradient(w - 18, h - 10, 2, w - 18, h - 10, 46);
  sm.addColorStop(0, 'rgba(150,130,104,0.35)');
  sm.addColorStop(1, 'rgba(150,130,104,0)');
  g.fillStyle = sm;
  g.fillRect(0, 0, w, h);
  g.restore();
  return c;
}

// Matasellos: círculo con «VALDEPERAL ✦ (ZAMORA) ✦», la fecha en medio y, si es de rodillo,
// las líneas onduladas que cruzan los sellos hacia la izquierda. Tinta negra irregular.
function postmark(x, cx, cy, seed, date, { waves = 6, wavesLen = 330, rot = 0, alpha = 0.88, voids = 1.15 } = {}) {
  const r = 56, pad = 14;
  const w = 2 * r + 2 * pad + (waves ? wavesLen : 0), h = 2 * r + 2 * pad;
  const lx = w - pad - r, ly = h / 2; // centro del círculo dentro de la capa
  const [c, g] = layer(w, h);
  g.strokeStyle = g.fillStyle = INK.postmark;
  g.lineWidth = 2.8;
  g.beginPath(); g.arc(lx, ly, r, 0, Math.PI * 2); g.stroke();
  ringLabel(g, lx, ly, r - 12, 'VALDEPERAL', '(ZAMORA)', 13.5, { squeeze: 0.86, starR: 4.6 });
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold 16px ${SANS}`;
  tracked(g, date, lx, ly + 1, 1.2);
  g.fillRect(lx - 30, ly - 13, 60, 1.6);
  g.fillRect(lx - 30, ly + 13, 60, 1.6);
  if (waves) {
    const rnd = mulberry32(seed);
    g.lineWidth = 2.6;
    for (let i = 0; i < waves; i++) {
      const yy = ly - ((waves - 1) / 2) * 13 + i * 13, ph = rnd() * 0.4;
      g.beginPath();
      for (let px = lx - r - 8; px > lx - r - 8 - wavesLen; px -= 2) {
        const yv = yy + 4.6 * Math.sin((px / 62) * Math.PI * 2 + ph);
        if (px === lx - r - 8) g.moveTo(px, yv); else g.lineTo(px, yv);
      }
      g.stroke();
    }
  }
  inkWear(g, w, h, seed + 1, { voids, speck: 0.45, speckStrength: 0.8 });
  // el rodillo apretó menos por un lado
  g.save();
  g.globalCompositeOperation = 'destination-out';
  const fade = g.createLinearGradient(0, 0, w, 0);
  fade.addColorStop(0, 'rgba(0,0,0,0.55)');
  fade.addColorStop(0.5, 'rgba(0,0,0,0.1)');
  fade.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
  g.restore();
  put(x, c, cx, cy, { rot, alpha, blur: 0.6, cx: lx, cy: ly });
}
