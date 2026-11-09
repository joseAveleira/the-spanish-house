// Lienzos y pinceles compartidos por todas las texturas: el lienzo y su textura, el color de
// las capas de envejecido (OVL_K), ruido, manchas, grietas, humedades, normales desde altura…
import * as THREE from 'three';
import { mulberry32, valueNoise2D, fbm } from '../../lib/noise.js';

export const SERIF = "Georgia, 'Times New Roman', 'Noto Serif', serif";

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(canvas, { srgb = true, repeat = null, flipY = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = flipY;
  t.anisotropy = aniso;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat[0], repeat[1]);
  }
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------
// "Overlay" = textura multiplicadora única por pared/suelo/techo (manchas,
// pintura, suciedad). Se pinta en espacio sRGB; un valor de 1.0 se guarda como
// OVL_K para poder también aclarar (hasta 1/OVL_K). El shader divide por lin(K).
// ---------------------------------------------------------------------------
export const OVL_K = 0.82;
export const OVL_GAIN = 1 / Math.pow((OVL_K + 0.055) / 1.055, 2.4);

export const c255 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
// Pintura absoluta en "espacio multiplicador" (1 = sin cambio).
export const K = (r, g, b, a = 1) => `rgba(${c255(r * OVL_K)},${c255(g * OVL_K)},${c255(b * OVL_K)},${a})`;
// Valor crudo (para capas en modo multiply o texturas normales).
export const V = (r, g, b, a = 1) => `rgba(${c255(r)},${c255(g)},${c255(b)},${a})`;

export function noiseCanvas(w, h, { sx = 6, sy = 6, octaves = 4, seed = 1, lo = 0.9, hi = 1, tint = [1, 1, 1], period = 256 } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const nz = valueNoise2D(seed, period);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = fbm(nz, (x / w) * sx, (y / h) * sy, octaves);
      const m = lo + (hi - lo) * n;
      const i = (y * w + x) * 4;
      d[i] = c255(m * tint[0]);
      d[i + 1] = c255(m * tint[1]);
      d[i + 2] = c255(m * tint[2]);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function blobPath(ctx, rnd, cx, cy, rx, ry, rough = 0.3, n = 22) {
  ctx.beginPath();
  const ph = rnd() * 10;
  const k1 = 2 + Math.floor(rnd() * 3);
  const k2 = 5 + Math.floor(rnd() * 4);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + rough * (0.6 * Math.sin(a * k1 + ph) + 0.4 * Math.sin(a * k2 + ph * 1.7)) + rough * 0.25 * (rnd() - 0.5);
    const x = cx + Math.cos(a) * rx * r;
    const y = cy + Math.sin(a) * ry * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

export function blobP2D(rnd, cx, cy, rx, ry, rough = 0.3, n = 24) {
  const p = new Path2D();
  const ph = rnd() * 10;
  const k1 = 2 + Math.floor(rnd() * 3);
  const k2 = 5 + Math.floor(rnd() * 4);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + rough * (0.6 * Math.sin(a * k1 + ph) + 0.4 * Math.sin(a * k2 + ph * 1.7)) + rough * 0.35 * (rnd() - 0.5);
    pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  // curva suave entre puntos medios (nada de picos)
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (i === 0) p.moveTo(mx, my);
    else p.quadraticCurveTo(a[0], a[1], mx, my);
  }
  const a = pts[0], b = pts[1 % n];
  p.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  p.closePath();
  return p;
}

// Desconchón: sombra fina en el canto de la pintura + yeso que asoma
export function chip(ctx, rnd, x, y, rx, ry, fill, edge) {
  const p = blobP2D(rnd, x, y, rx, ry, 0.38, 26);
  ctx.save();
  ctx.translate(0.8, 1.2);
  ctx.fillStyle = edge;
  ctx.fill(p);
  ctx.restore();
  ctx.save();
  ctx.filter = 'blur(0.5px)';
  ctx.fillStyle = fill;
  ctx.fill(p);
  ctx.restore();
  return p;
}

export function drawCrack(ctx, rnd, x, y, ang, len, w, depth = 0) {
  let px = x, py = y, a = ang;
  const step = 3 + rnd() * 3;
  const n = Math.max(2, Math.floor(len / step));
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.moveTo(px, py);
  for (let i = 0; i < n; i++) {
    a += (rnd() - 0.5) * 0.8;
    a = a * 0.88 + ang * 0.12;
    px += Math.cos(a) * step;
    py += Math.sin(a) * step;
    ctx.lineTo(px, py);
    if (depth < 2 && rnd() < 0.05) {
      ctx.stroke();
      drawCrack(ctx, rnd, px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.7), len * (0.2 + rnd() * 0.3), w * 0.7, depth + 1);
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(px, py);
    }
  }
  ctx.stroke();
}

export function tideStain(ctx, rnd, cx, cy, rx, ry, fill, edge, rings = 3) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  for (let k = 0; k < rings; k++) {
    const s = 1 - k * 0.22;
    ctx.filter = `blur(${1.5 + k}px)`;
    blobPath(ctx, rnd, cx + (rnd() - 0.5) * rx * 0.1, cy - k * ry * 0.06, rx * s, ry * s, 0.32, 30);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = Math.max(1.2, rx * 0.02);
    ctx.strokeStyle = edge;
    ctx.stroke();
  }
  ctx.restore();
}

export function risingDamp(ctx, rnd, x0, x1, yFloor, hTop, fill, edge) {
  const nz = valueNoise2D(Math.floor(rnd() * 1e6));
  const n = Math.max(6, Math.floor((x1 - x0) / 5));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const env = Math.pow(Math.sin(Math.PI * t), 0.5);
    const h = hTop * env * (0.55 + 0.45 * fbm(nz, t * 7, 0.3, 3));
    pts.push([x0 + (x1 - x0) * t, yFloor - h]);
  }
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.filter = 'blur(2px)';
  const area = new Path2D(); // zona húmeda: también apaga el brillo del zócalo
  area.moveTo(x0, yFloor);
  pts.forEach(([x, y]) => area.lineTo(x, y));
  area.lineTo(x1, yFloor);
  area.closePath();
  ctx.fillStyle = fill;
  ctx.fill(area);
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.stroke();
  // segunda línea de marea, más tenue
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y - 6 - rnd() * 3) : ctx.moveTo(x, y - 6)));
  ctx.lineWidth = 1.5;
  ctx.globalAlpha = 0.5;
  ctx.stroke();
  ctx.restore();
  return area;
}

export function linGrad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
}

// Oscurecimiento de esquinas (falsa oclusión ambiental): da muchísimo realismo.
// Muy oscuro en la arista y cola larga y suave (la rampa lineal ensuciaba y marcaba poco).
export const AO_CURVE = [[0, 0], [0.1, 0.4], [0.3, 0.72], [0.6, 0.92], [1, 1]];
export function aoEdges(ctx, W, H, { left = 0, right = 0, top = 0, bottom = 0, k = 0.55 }) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  const st = AO_CURVE.map(([o, t]) => {
    const v = k + (1 - k) * t; // algo cálido solo en lo oscuro
    return [o, V(v, 1 - (1 - v) * 1.02, 1 - (1 - v) * 1.05)];
  });
  if (left) { ctx.fillStyle = linGrad(ctx, 0, 0, left, 0, st); ctx.fillRect(0, 0, left, H); }
  if (right) { ctx.fillStyle = linGrad(ctx, W, 0, W - right, 0, st); ctx.fillRect(W - right, 0, right, H); }
  if (top) { ctx.fillStyle = linGrad(ctx, 0, 0, 0, top, st); ctx.fillRect(0, 0, W, top); }
  if (bottom) { ctx.fillStyle = linGrad(ctx, 0, H, 0, H - bottom, st); ctx.fillRect(0, H - bottom, W, bottom); }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Normal map a partir de un mapa de alturas (canvas en escala de grises).
// ---------------------------------------------------------------------------
export function normalFromHeight(src, strength = 2.5) {
  const w = src.width, h = src.height;
  const s = src.getContext('2d').getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h);
  const octx = out.getContext('2d');
  const img = octx.createImageData(w, h);
  const d = img.data;
  const Hh = (x, y) => s[((((y + h) % h) * w) + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (Hh(x + 1, y) - Hh(x - 1, y)) * strength;
      const dy = (Hh(x, y + 1) - Hh(x, y - 1)) * strength;
      let nx = -dx, ny = dy, nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l; ny /= l; nz /= l;
      const i = (y * w + x) * 4;
      d[i] = c255(nx * 0.5 + 0.5);
      d[i + 1] = c255(ny * 0.5 + 0.5);
      d[i + 2] = c255(nz * 0.5 + 0.5);
      d[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}

// ---------------------------------------------------------------------------
// Tejidos
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Papel: recordatorio de defunción, calendario, placa del Sagrado Corazón
// ---------------------------------------------------------------------------
// edge: 1 = papel viejo (bordes tostados y manchado); poco = casi nuevo
export function agePaper(x, w, h, seed, amount = 1, edge = 1) {
  const rnd = mulberry32(seed);
  x.globalCompositeOperation = 'multiply';
  x.globalAlpha = Math.min(1, 0.35 + 0.65 * edge);
  x.drawImage(noiseCanvas(64, 96, { sx: 5, sy: 7, seed, lo: 0.82, hi: 1, tint: [1, 0.96, 0.86] }), 0, 0, w, h);
  x.globalAlpha = 1;
  for (let i = 0; i < 18 * amount; i++) {
    const r = 1 + rnd() * 3;
    x.fillStyle = `rgba(150,110,60,${0.15 + rnd() * 0.3})`;
    x.beginPath(); x.arc(rnd() * w, rnd() * h, r, 0, Math.PI * 2); x.fill();
  }
  const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  const ec = (v) => Math.round(255 - (255 - v) * edge);
  g.addColorStop(1, `rgba(${ec(190)},${ec(160)},${ec(110)},1)`);
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'source-over';
}

// ---------------------------------------------------------------------------
// Fotos y láminas reales (dominio público) adaptadas a los marcos del juego.
// ---------------------------------------------------------------------------
export function drawCover(x, img, dx, dy, dw, dh, focusY = 0.42) {
  const ir = img.width / img.height, r = dw / dh;
  let sw, sh, sx, sy;
  if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; }
  else { sw = img.width; sh = sw / r; sx = 0; sy = Math.max(0, Math.min(img.height - sh, img.height * focusY - sh / 2)); }
  x.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}
