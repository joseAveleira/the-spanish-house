// Paredes y suelos: grano y ondas del enlucido, la capa de envejecido de cada muro (cal,
// zócalo, rodillo, humedades, desconchones), azulejos del baño y baldosa hidráulica.
import { mulberry32, valueNoise2D, fbm } from '../../lib/noise.js';
import { makeCanvas, canvasTexture, c255, K, V, noiseCanvas, blobPath, chip, drawCrack, tideStain, risingDamp, linGrad, aoEdges, normalFromHeight } from './common.js';

// Lienzo negro cuya opacidad es ruido suave (para modular el canal de brillo)
function alphaNoise(w, h, { sx = 3, sy = 3, seed = 1 } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const nz = valueNoise2D(seed);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) img.data[(y * w + x) * 4 + 3] = c255((fbm(nz, (x / w) * sx, (y / h) * sy, 3) - 0.3) * 2.5);
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Grano fino del enlucido (arenilla de la cal, ~1 mm): normal enlosable para ver de cerca, donde
// la textura de 1k se queda corta. Misma codificación que plasterWaveNormal.
export function plasterGrainNormal({ size = 256, seed = 91 } = {}) {
  const nz = valueNoise2D(seed, 32), nz2 = valueNoise2D(seed + 1, 64);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * 32, v = (y / size) * 32;
      const g = fbm(nz, u, v, 3), p = nz2((x / size) * 64, (y / size) * 64); // granos y poros
      h[y * size + x] = g + 0.6 * Math.max(0, p - 0.62) * 2.5;
    }
  }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const gx = new Float32Array(size * size), gy = new Float32Array(size * size);
  let s2 = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      gx[i] = at(x + 1, y) - at(x - 1, y);
      gy[i] = at(x, y + 1) - at(x, y - 1);
      s2 += gx[i] * gx[i] + gy[i] * gy[i];
    }
  }
  const k = 1 / (2.5 * Math.sqrt(s2 / (2 * size * size)));
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    img.data[i * 4] = c255(0.5 - 0.5 * gx[i] * k);
    img.data[i * 4 + 1] = c255(0.5 + 0.5 * gy[i] * k);
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: false, repeat: [1, 1] });
}

// Ondulación del enlucido hecho a mano (paños de 15-60 cm). Normal en espacio tangente,
// enlosable y calculada en coma flotante (sin escalones). RG = pendiente normalizada
// (±1 ≈ 2,5 veces la típica); la amplitud la pone el shader (uWaveAmt).
export function plasterWaveNormal({ size = 128, cells = 4, seed = 77 } = {}) {
  const nz = valueNoise2D(seed, cells);
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) h[y * size + x] = fbm(nz, (x / size) * cells, (y / size) * cells, 3);
  }
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const gx = new Float32Array(size * size), gy = new Float32Array(size * size);
  let s2 = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      gx[i] = at(x + 1, y) - at(x - 1, y);
      gy[i] = at(x, y + 1) - at(x, y - 1);
      s2 += gx[i] * gx[i] + gy[i] * gy[i];
    }
  }
  const k = 1 / (2.5 * Math.sqrt(s2 / (2 * size * size)));
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) {
    img.data[i * 4] = c255(0.5 - 0.5 * gx[i] * k); // x del lienzo = u
    img.data[i * 4 + 1] = c255(0.5 + 0.5 * gy[i] * k); // la y del lienzo baja (flipY)
    img.data[i * 4 + 2] = 255;
    img.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return canvasTexture(c, { srgb: false, repeat: [1, 1] });
}

function softRect(ctx, x, y, w, h, color, blur) {
  ctx.save();
  ctx.filter = `blur(${blur}px)`;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

function rollerStamp(size, color) {
  const c = makeCanvas(size, size);
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.strokeStyle = color;
  x.translate(size / 2, size / 2);
  for (let i = 0; i < 5; i++) {
    x.save();
    x.rotate((i * Math.PI * 2) / 5);
    x.beginPath();
    x.ellipse(0, -size * 0.16, size * 0.075, size * 0.14, 0, 0, Math.PI * 2);
    x.fill();
    x.restore();
  }
  x.beginPath();
  x.arc(0, 0, size * 0.055, 0, Math.PI * 2);
  x.fill();
  x.lineWidth = size * 0.035;
  x.beginPath();
  x.moveTo(0, size * 0.12);
  x.quadraticCurveTo(size * 0.12, size * 0.3, size * 0.34, size * 0.4);
  x.stroke();
  x.beginPath();
  x.ellipse(size * 0.2, size * 0.31, size * 0.045, size * 0.11, -0.9, 0, Math.PI * 2);
  x.fill();
  x.beginPath();
  x.ellipse(-size * 0.17, size * 0.27, size * 0.04, size * 0.1, 0.8, 0, Math.PI * 2);
  x.fill();
  return c;
}

/**
 * Overlay de pared.
 * style 'hall': cal + zócalo de almagre. style 'bed': pintura de rodillo.
 * Coordenadas: s = metros desde el extremo izquierdo (visto desde dentro), y = altura.
 */

export function wallOverlay(o) {
  const {
    length: L, height: Hm, seed = 1, pxPerM = 200, style = 'hall', zocalo = 1.05,
    doors = [], ghosts = [], soot = [], smudges = [], contacts = [], leak = null,
    damp = 0.5, efflor = false, ao = { left: true, right: true },
    paint = [0.8, 0.86, 0.79], motif = [0.6, 0.68, 0.6], lower = [0.6, 0.66, 0.58],
    hangs = [], skirting = 0,
  } = o;
  const W = Math.min(2048, Math.max(64, Math.round(L * pxPerM)));
  const H = Math.min(1024, Math.max(64, Math.round(Hm * pxPerM)));
  const sx = W / L, sy = H / Hm;
  const X = (s) => s * sx;
  const Y = (y) => (Hm - y) * sy;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);
  const wob = valueNoise2D(seed + 3);
  const zTop = Y(zocalo);
  const lineY = (x) => zTop + (wob(x * 0.015, 0.5) - 0.5) * 4;
  const zChips = [], dampAreas = []; // para el canal de brillo

  // ---- base ----
  if (style === 'hall') {
    ctx.fillStyle = K(1.0, 0.985, 0.955);
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.fillStyle = K(...paint);
    ctx.fillRect(0, 0, W, H);
    // pintura de rodillo: columnas de ~18 cm, cada pasada desalineada
    const ss = Math.round(0.085 * sx);
    const stamp = rollerStamp(Math.max(8, ss), K(...motif));
    const cw = 0.18 * sx, rh = 0.105 * sy;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, zTop);
    ctx.clip();
    for (let col = 0, x0 = -rnd() * cw; x0 < W; col++, x0 += cw + (rnd() - 0.5) * 3) {
      const yOff = rnd() * rh;
      let load = 0.6 + rnd() * 0.4;
      for (let r = -1, y = -rh + yOff; y < zTop + rh; r++, y += rh) {
        load -= 0.035;
        if (load < 0.25 && rnd() < 0.3) load = 0.6 + rnd() * 0.4; // vuelve a cargar el rodillo
        for (let k = 0; k < 2; k++) {
          if (rnd() < 0.05) continue;
          ctx.globalAlpha = Math.max(0, Math.min(1, load * (0.55 + rnd() * 0.45)));
          const px = x0 + cw * (k ? 0.75 : 0.25) - ss / 2 + (rnd() - 0.5);
          const py = y + (k ? rh / 2 : 0) - ss / 2;
          ctx.drawImage(stamp, px, py, ss, ss);
        }
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  // ---- moteado general + ahumado hacia el techo ----
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(noiseCanvas(128, 48, { sx: 10, sy: 4, seed, lo: style === 'hall' ? 0.84 : 0.88, hi: 1 }), 0, 0, W, H);
  ctx.fillStyle = ctx.createPattern(noiseCanvas(128, 128, { sx: 16, sy: 16, seed: seed + 7, lo: 0.93, hi: 1, octaves: 3, period: 16 }), 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = linGrad(ctx, 0, 0, 0, Y(1.5), [[0, V(0.78, 0.7, 0.56)], [1, V(1, 1, 1)]]);
  ctx.fillRect(0, 0, W, Y(1.5));
  // roce de hombros en pasillos
  if (style === 'hall') {
    ctx.globalAlpha = 0.5;
    ctx.drawImage(noiseCanvas(96, 8, { sx: 14, sy: 1.5, seed: seed + 11, lo: 0.82, hi: 1 }), 0, Y(1.55), W, Y(1.05) - Y(1.55));
    ctx.globalAlpha = 1;
  }

  // ---- marcas de cuadros que ya no están (más limpias) ----
  ctx.globalCompositeOperation = 'source-over';
  for (const g of ghosts) {
    // sutil: solo se nota de cerca y con luz (antes parecía un foco en la pared)
    const col = style === 'hall' ? K(1.02, 1.01, 0.99, 0.42) : K(paint[0] * 1.05, paint[1] * 1.05, paint[2] * 1.05, 0.42);
    ctx.save();
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = col;
    if (g.oval) {
      ctx.beginPath();
      ctx.ellipse(X(g.s), Y(g.y), (g.w / 2) * sx, (g.h / 2) * sy, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillRect(X(g.s - g.w / 2), Y(g.y + g.h / 2), g.w * sx, g.h * sy);
    }
    ctx.restore();
    ctx.fillStyle = V(0.25, 0.22, 0.2);
    ctx.globalCompositeOperation = 'multiply';
    ctx.beginPath();
    ctx.arc(X(g.s), Y(g.y + g.h / 2 + 0.05), 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  // ---- desconchones sueltos en la parte alta (asoma el yeso o la cal) ----
  {
    const n = Math.round(L * (style === 'hall' ? 3.5 : 2.2));
    for (let i = 0; i < n; i++) {
      const nearDoor = doors.length && rnd() < 0.4 ? doors[Math.floor(rnd() * doors.length)] : null;
      const s = nearDoor ? (rnd() < 0.5 ? nearDoor.s0 - 0.05 - rnd() * 0.25 : nearDoor.s1 + 0.05 + rnd() * 0.25) : rnd() * L;
      const y = zocalo + 0.05 + rnd() * rnd() * (Hm - zocalo - 0.3);
      const rx = (0.008 + rnd() * rnd() * 0.05) * sx, ry = rx * (0.55 + rnd() * 0.5);
      if (style === 'hall') chip(ctx, rnd, X(s), Y(y), rx, ry, K(0.86, 0.82, 0.74, 0.9), K(0.5, 0.46, 0.4, 0.45));
      else chip(ctx, rnd, X(s), Y(y), rx, ry, K(1.08, 1.06, 1.0, 0.95), K(paint[0] * 0.5, paint[1] * 0.5, paint[2] * 0.5, 0.5));
    }
  }

  // ---- zócalo ----
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 4) ctx.lineTo(x, lineY(x));
  ctx.lineTo(W, H);
  ctx.closePath();
  const zc = style === 'hall' ? [0.64, 0.29, 0.2] : lower;
  ctx.fillStyle = K(...zc);
  ctx.fill();
  ctx.save();
  ctx.clip();
  // brochazos horizontales
  for (let i = 0; i < W * 0.35; i++) {
    const y = zTop + rnd() * (H - zTop);
    const x = rnd() * W;
    const v = 0.88 + rnd() * 0.22;
    ctx.strokeStyle = K(zc[0] * v, zc[1] * v, zc[2] * v, 0.12 + rnd() * 0.15);
    ctx.lineWidth = 1 + rnd() * 3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 20 + rnd() * 80, y + (rnd() - 0.5) * 3);
    ctx.stroke();
  }
  // desconchones (asoma el yeso blanco)
  const chips = Math.floor(L * (style === 'hall' ? 9 : 4));
  for (let i = 0; i < chips; i++) {
    const nearFloor = rnd() < 0.55;
    const x = rnd() * W;
    const y = nearFloor ? H - rnd() * rnd() * (H - zTop) * 0.5 : zTop + rnd() * (H - zTop);
    const r = (0.004 + rnd() * rnd() * 0.022) * sx;
    zChips.push(chip(ctx, rnd, x, y, r * (1 + rnd() * 0.8), r, K(0.96, 0.93, 0.87, 0.95), K(zc[0] * 0.5, zc[1] * 0.5, zc[2] * 0.5, 0.55)));
  }
  ctx.restore();
  // cenefa (línea oscura sobre el zócalo)
  ctx.beginPath();
  for (let x = 0; x <= W; x += 4) (x ? ctx.lineTo(x, lineY(x)) : ctx.moveTo(x, lineY(x)));
  ctx.strokeStyle = style === 'hall' ? K(0.24, 0.11, 0.08) : K(lower[0] * 0.55, lower[1] * 0.55, lower[2] * 0.55);
  ctx.lineWidth = Math.max(3, 0.022 * sy);
  ctx.stroke();

  // ---- humedad que sube del suelo ----
  const dampN = Math.round(L * damp * 0.6);
  for (let i = 0; i < dampN; i++) {
    const w = (0.6 + rnd() * 1.6) * sx;
    const x0 = rnd() * (W - w * 0.5) - w * 0.25;
    dampAreas.push(risingDamp(ctx, rnd, x0, x0 + w, H, (0.5 + rnd() * 0.9) * sy, V(0.86, 0.8, 0.68), V(0.62, 0.54, 0.42, 0.8)));
  }
  if (efflor) {
    // salitre blanquecino sobre la línea de humedad
    ctx.save();
    for (let i = 0; i < L * 12; i++) {
      const x = rnd() * W;
      const y = Y(0.6 + rnd() * 0.6);
      ctx.filter = 'blur(1.5px)';
      blobPath(ctx, rnd, x, y, (0.01 + rnd() * 0.04) * sx, (0.006 + rnd() * 0.02) * sy, 0.6, 12);
      ctx.fillStyle = K(1.12, 1.12, 1.1, 0.35 + rnd() * 0.3);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- mancha de gotera desde el techo ----
  if (leak) {
    const lx = X(leak.s);
    tideStain(ctx, rnd, lx, Y(Hm) + leak.r * sy * 0.2, leak.r * sx, leak.r * 1.3 * sy, V(0.84, 0.76, 0.6), V(0.55, 0.45, 0.32, 0.9), 4);
    // chorreones
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.filter = 'blur(2px)';
    for (let i = 0; i < 4; i++) {
      const x = lx + (rnd() - 0.5) * leak.r * sx;
      const len = (0.4 + rnd() * 0.9) * sy;
      ctx.fillStyle = linGrad(ctx, 0, Y(Hm), 0, Y(Hm) + leak.r * sy + len, [[0, V(0.7, 0.6, 0.45, 0.8)], [1, V(1, 1, 1, 0)]]);
      ctx.fillRect(x, Y(Hm), 3 + rnd() * 6, leak.r * sy + len);
    }
    ctx.restore();
  }

  // ---- suciedad baja (fregona, polvo) ----
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = linGrad(ctx, 0, H, 0, Y(0.16), [[0, V(0.5, 0.45, 0.4)], [1, V(1, 1, 1)]]);
  ctx.fillRect(0, Y(0.16), W, H - Y(0.16));

  // ---- manos junto a las puertas ----
  for (const d of doors) {
    const sides = [d.s0 - 0.08, d.s1 + 0.08];
    for (const s of sides) {
      for (let i = 0; i < 6; i++) {
        ctx.save();
        ctx.filter = 'blur(5px)';
        ctx.beginPath();
        ctx.ellipse(X(s + (rnd() - 0.5) * 0.1), Y(0.95 + rnd() * 0.5), (0.03 + rnd() * 0.04) * sx, (0.04 + rnd() * 0.06) * sy, 0, 0, Math.PI * 2);
        ctx.fillStyle = V(0.78, 0.74, 0.7, 0.8);
        ctx.fill();
        ctx.restore();
      }
    }
  }
  for (const m of smudges) {
    for (let i = 0; i < 9; i++) {
      ctx.save();
      ctx.filter = 'blur(7px)';
      ctx.beginPath();
      ctx.ellipse(X(m.s + (rnd() - 0.5) * m.w), Y(m.y + (rnd() - 0.5) * 0.25), 0.06 * sx, 0.05 * sy, 0, 0, Math.PI * 2);
      ctx.fillStyle = V(0.72, 0.68, 0.62, 0.85);
      ctx.fill();
      ctx.restore();
    }
  }

  // ---- hollín sobre lamparillas ----
  for (const s of soot) {
    ctx.save();
    ctx.filter = 'blur(10px)';
    for (let k = 0; k < 6; k++) {
      const t = k / 5;
      ctx.beginPath();
      ctx.ellipse(X(s.s) + (rnd() - 0.5) * 6, Y(s.y + 0.08 + t * 0.75), (0.05 + t * 0.14) * sx, 0.14 * sy, 0, 0, Math.PI * 2);
      ctx.fillStyle = V(0.45 + t * 0.45, 0.4 + t * 0.48, 0.36 + t * 0.5, 0.85);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---- grietas ----
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = V(0.32, 0.28, 0.24, 0.85);
  for (const d of doors) {
    if (rnd() < 0.8) drawCrack(ctx, rnd, X(d.s0), Y(d.h), -Math.PI * (0.62 + rnd() * 0.12), (0.3 + rnd() * 0.6) * sx, 1.3);
    if (rnd() < 0.6) drawCrack(ctx, rnd, X(d.s1), Y(d.h), -Math.PI * (0.38 - rnd() * 0.12), (0.3 + rnd() * 0.5) * sx, 1.3);
  }
  const cracks = 1 + Math.floor(L * 0.5 * rnd());
  for (let i = 0; i < cracks; i++) {
    drawCrack(ctx, rnd, rnd() * W, 2, Math.PI * (0.4 + rnd() * 0.2), (0.4 + rnd() * 1.2) * sy, 1.2);
  }
  // cagadas de mosca cerca del techo
  ctx.fillStyle = V(0.3, 0.27, 0.22, 0.7);
  for (let i = 0; i < L * 25; i++) {
    const x = rnd() * W, y = rnd() * rnd() * Y(1.7);
    ctx.fillRect(x, y, 1.2, 1.2);
  }

  // ---- contacto con muebles (sombra suave detrás) ----
  for (const ct of contacts) {
    ctx.save();
    ctx.filter = `blur(${Math.round(0.06 * sx)}px)`;
    ctx.fillStyle = V(0.6, 0.57, 0.54);
    ctx.fillRect(X(ct.s0), Y(ct.h), (ct.s1 - ct.s0) * sx, ct.h * sy);
    ctx.restore();
  }

  // ---- cuadros colgados: sombra de contacto (la vela no hace sombras) y dedos al enderezarlos ----
  for (const f of hangs) {
    const cx = X(f.s), w = f.w * sx, top = Y(f.y + f.h / 2), bot = Y(f.y - f.h / 2);
    ctx.save();
    ctx.filter = `blur(${Math.max(2, Math.round(0.025 * sx))}px)`;
    const g = ctx.createLinearGradient(0, top, 0, bot);
    g.addColorStop(0, V(0.92, 0.91, 0.89)); // arriba se separa de la pared
    g.addColorStop(1, V(0.66, 0.63, 0.6)); // abajo apoya
    ctx.fillStyle = g;
    ctx.beginPath();
    if (f.oval) ctx.ellipse(cx, (top + bot) / 2 + 0.01 * sy, w / 2 + 0.012 * sx, (bot - top) / 2 + 0.014 * sy, 0, 0, Math.PI * 2);
    else ctx.rect(cx - w / 2 - 0.012 * sx, top, w + 0.024 * sx, bot - top + 0.025 * sy);
    ctx.fill();
    ctx.filter = `blur(${Math.max(1, Math.round(0.008 * sx))}px)`;
    ctx.fillStyle = V(0.56, 0.53, 0.5); // el canto de abajo, pegado
    ctx.beginPath();
    if (f.oval) ctx.ellipse(cx, bot, w * 0.16, 0.007 * sy, 0, 0, Math.PI * 2);
    else ctx.rect(cx - w / 2, bot - 0.003 * sy, w, 0.01 * sy);
    ctx.fill();
    ctx.filter = `blur(${Math.max(2, Math.round(0.012 * sx))}px)`;
    ctx.fillStyle = V(0.82, 0.79, 0.75, 0.75); // dedos de enderezarlo
    for (const sg of [-1, 1]) {
      if (rnd() < 0.4) continue;
      ctx.beginPath();
      ctx.ellipse(cx + sg * (w / 2 + 0.008 * sx), bot - 0.05 * sy, 0.011 * sx, 0.02 * sy, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  // ---- rodapié (si lo hay): sombra de contacto fina justo encima ----
  if (skirting > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const y0 = Y(skirting), y1 = Y(skirting + 0.05);
    ctx.fillStyle = linGrad(ctx, 0, y0, 0, y1, [[0, V(0.5, 0.48, 0.46)], [0.25, V(0.8, 0.78, 0.76)], [1, V(1, 1, 1)]]);
    ctx.fillRect(0, y1, W, y0 - y1);
    ctx.restore();
  }

  // ---- oclusión en esquinas, techo y suelo ----
  aoEdges(ctx, W, H, {
    left: ao.left ? 0.38 * sx : 0,
    right: ao.right ? 0.38 * sx : 0,
    top: 0.36 * sy,
    bottom: 0.16 * sy,
    k: 0.44,
  });
  // alrededor de los huecos (puertas/ventanas)
  for (const d of doors) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.filter = `blur(${Math.round(0.05 * sx)}px)`;
    ctx.strokeStyle = V(0.7, 0.67, 0.64);
    ctx.lineWidth = 0.05 * sx;
    ctx.strokeRect(X(d.s0 - 0.07), Y(d.h + 0.07), (d.s1 - d.s0 + 0.14) * sx, (d.h + 0.07 - (d.y0 || 0)) * sy);
    ctx.restore();
  }

  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';

  // ---- brillo (alfa = multiplicador de rugosidad; 1 = como el material) ----
  // Cal y temple, mates. El zócalo (esmalte/óleo lavable), satinado a vetas de brocha,
  // mate abajo (roces) y en desconchones; la humedad lo apaga. Junto a las puertas la cal
  // sobada por las manos brilla un poco. Alfa mínima ~0,4 (el lienzo premultiplica).
  if (zocalo > 0) {
    const pm = makeCanvas(W, H), px = pm.getContext('2d');
    px.fillStyle = '#fff';
    px.fillRect(0, 0, W, H);
    const lw = Math.max(3, 0.022 * sy); // la cenefa entra en el esmalte
    const zp = new Path2D();
    zp.moveTo(0, H);
    for (let x = 0; x <= W; x += 4) zp.lineTo(x, lineY(x) - lw / 2);
    zp.lineTo(W, H);
    zp.closePath();
    px.globalCompositeOperation = 'destination-out'; // quitar alfa = más brillo
    px.fillStyle = `rgba(0,0,0,${style === 'hall' ? 0.44 : 0.3})`; // zaguán/pasillo 0,56; dormitorio 0,7
    px.fill(zp);
    px.save();
    px.clip(zp);
    const rp = mulberry32(seed + 501); // aparte: no cambia el resto del dibujo
    for (let i = 0; i < W * 0.06; i++) {
      const more = rp() < 0.5;
      const x = rp() * W, y = zTop + rp() * (H - zTop);
      px.globalCompositeOperation = more ? 'destination-out' : 'source-over';
      px.strokeStyle = more ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.12)';
      px.lineWidth = 2 + rp() * 5;
      px.beginPath();
      px.moveTo(x, y);
      px.lineTo(x + 30 + rp() * 110, y + (rp() - 0.5) * 3);
      px.stroke();
    }
    px.restore();
    px.globalCompositeOperation = 'source-over'; // poner alfa = más mate
    px.fillStyle = linGrad(px, 0, H, 0, Y(0.3), [[0, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']]);
    px.fillRect(0, Y(0.3), W, H - Y(0.3)); // escoba, fregona y zapatos
    px.fillStyle = '#fff';
    for (const p of zChips) px.fill(p); // yeso a la vista
    px.fillStyle = 'rgba(255,255,255,0.6)';
    for (const p of dampAreas) px.fill(p); // humedad y salitre
    px.globalCompositeOperation = 'destination-out';
    px.filter = `blur(${Math.round(0.04 * sx)}px)`;
    px.fillStyle = 'rgba(0,0,0,0.2)';
    for (const d of doors) {
      for (const s of [d.s0 - 0.09, d.s1 + 0.09]) {
        px.beginPath();
        px.ellipse(X(s), Y(1.25), 0.06 * sx, 0.2 * sy, 0, 0, Math.PI * 2);
        px.fill();
      }
    }
    ctx.globalCompositeOperation = 'destination-in'; // alfa del overlay = esta máscara
    ctx.drawImage(pm, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    pm.width = 0; // libera el lienzo
  }
  return canvasTexture(c);
}

/** Overlay de techo o suelo. Coordenadas locales en metros desde la esquina (x0,z0). */

export function flatOverlay(o) {
  const {
    w, d, seed = 1, pxPerM = 110, kind = 'ceiling',
    bulbs = [], leaks = [], edges = { x0: true, x1: true, z0: true, z1: true },
    path = null, spots = 0, under = [], ghosts = [], beams = [], wax = 0.38,
  } = o;
  const W = Math.min(2048, Math.max(32, Math.round(w * pxPerM)));
  const H = Math.min(2048, Math.max(32, Math.round(d * pxPerM)));
  const sx = W / w, sy = H / d;
  // uvOverlay = ((x-x0)/w, (z-z0)/d) y flipY → canvasY = (1 - lz/d) * H
  const X = (lx) => lx * sx;
  const Y = (lz) => (1 - lz / d) * H;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  const rnd = mulberry32(seed);

  ctx.fillStyle = kind === 'ceiling' ? K(1, 0.985, 0.96) : kind === 'boards' ? K(1.04, 1.03, 1.02) : K(0.93, 0.93, 0.93);
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(noiseCanvas(64, 64, { sx: 6, sy: 6, seed, lo: kind === 'floor' ? 0.8 : 0.85, hi: 1 }), 0, 0, W, H);

  // camino gastado (más claro) en suelos
  if (path) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.filter = `blur(${Math.round(0.15 * sx)}px)`;
    ctx.fillStyle = K(1.06, 1.05, 1.03, 0.7);
    for (const p of path) ctx.fillRect(X(p.x0), Y(p.z1), (p.x1 - p.x0) * sx, (p.z1 - p.z0) * sy);
    ctx.restore();
    ctx.globalCompositeOperation = 'multiply';
  }
  for (const g of ghosts) {
    ctx.globalCompositeOperation = 'source-over';
    softRect(ctx, X(g.x0), Y(g.z1), (g.x1 - g.x0) * sx, (g.z1 - g.z0) * sy, K(1.1, 1.08, 1.04, 0.55), 3);
    ctx.globalCompositeOperation = 'multiply';
  }
  for (const u of under) {
    // polvo y sombra bajo camas/muebles
    softRect(ctx, X(u.x0), Y(u.z1), (u.x1 - u.x0) * sx, (u.z1 - u.z0) * sy, V(u.k || 0.55, (u.k || 0.55) * 0.97, (u.k || 0.55) * 0.93), Math.round(0.08 * sx));
  }
  for (const b of beams) {
    // viga sobre el entablado: oscuro pegado a ella y una sombra amplia y suave
    const y0 = Y(b.z + b.d / 2), y1 = Y(b.z - b.d / 2);
    softRect(ctx, 0, y0 - 0.025 * sy, W, y1 - y0 + 0.05 * sy, V(0.45, 0.43, 0.41), Math.max(1, Math.round(0.035 * sy)));
    softRect(ctx, 0, y0 - 0.12 * sy, W, y1 - y0 + 0.24 * sy, V(0.8, 0.78, 0.76), Math.max(1, Math.round(0.07 * sy)));
  }
  for (const b of bulbs) {
    // hollín alrededor de la bombilla
    const g = ctx.createRadialGradient(X(b.x), Y(b.z), 2, X(b.x), Y(b.z), 0.5 * sx);
    g.addColorStop(0, V(0.38, 0.33, 0.28));
    g.addColorStop(0.25, V(0.62, 0.57, 0.5));
    g.addColorStop(1, V(1, 1, 1));
    ctx.fillStyle = g;
    ctx.fillRect(X(b.x) - 0.5 * sx, Y(b.z) - 0.5 * sx, sx, sx);
  }
  for (const l of leaks) tideStain(ctx, rnd, X(l.x), Y(l.z), l.r * sx, l.r * 0.8 * sy, V(0.85, 0.77, 0.6), V(0.55, 0.46, 0.33, 0.9), 4);
  for (let i = 0; i < spots; i++) {
    ctx.save();
    ctx.filter = 'blur(1px)';
    blobPath(ctx, rnd, rnd() * W, rnd() * H, (0.01 + rnd() * 0.05) * sx, (0.01 + rnd() * 0.04) * sx, 0.5, 12);
    ctx.fillStyle = V(0.6 + rnd() * 0.25, 0.55 + rnd() * 0.25, 0.5 + rnd() * 0.25, 0.7);
    ctx.fill();
    ctx.restore();
  }
  if (kind === 'ceiling') {
    ctx.strokeStyle = V(0.4, 0.36, 0.3, 0.8);
    for (let i = 0; i < 2 + rnd() * 3; i++) drawCrack(ctx, rnd, rnd() * W, rnd() * H, rnd() * Math.PI * 2, (0.5 + rnd()) * sx, 1.2);
    // desconchados del techo
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < w * d * 1.5; i++) {
      blobPath(ctx, rnd, rnd() * W, rnd() * H, (0.02 + rnd() * 0.05) * sx, (0.02 + rnd() * 0.04) * sx, 0.5, 12);
      ctx.fillStyle = K(0.82, 0.78, 0.72, 0.8);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'multiply';
  }
  const e = 0.36 * sx;
  aoEdges(ctx, W, H, {
    left: edges.x0 ? e : 0,
    right: edges.x1 ? e : 0,
    top: edges.z1 ? 0.36 * sy : 0,
    bottom: edges.z0 ? 0.36 * sy : 0,
    k: kind === 'ceiling' ? 0.46 : 0.5,
  });
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'none';

  // ---- brillo del suelo (alfa = multiplicador de rugosidad): cera ----
  // Todo encerado; el paso abrillanta; junto a las paredes y bajo los muebles, polvo y
  // cera vieja: mate. Los techos no se tocan (alfa 1).
  if (kind === 'floor') {
    const pm = makeCanvas(W, H), px = pm.getContext('2d');
    px.fillStyle = '#fff';
    px.fillRect(0, 0, W, H);
    px.globalCompositeOperation = 'destination-out'; // quitar alfa = más brillo
    px.fillStyle = `rgba(0,0,0,${wax})`;
    px.fillRect(0, 0, W, H);
    px.globalAlpha = 0.2; // cera desigual, a manchas de 30-60 cm
    px.drawImage(alphaNoise(32, 32, { seed: seed + 5 }), 0, 0, W, H);
    px.globalAlpha = 1;
    px.globalCompositeOperation = 'source-over'; // poner alfa = más mate
    const eg = 0.28;
    const dust = (x0, y0, x1, y1) => linGrad(px, x0, y0, x1, y1, [[0, 'rgba(255,255,255,0.9)'], [0.35, 'rgba(255,255,255,0.4)'], [1, 'rgba(255,255,255,0)']]);
    if (edges.x0) { px.fillStyle = dust(0, 0, eg * sx, 0); px.fillRect(0, 0, eg * sx, H); }
    if (edges.x1) { px.fillStyle = dust(W, 0, W - eg * sx, 0); px.fillRect(W - eg * sx, 0, eg * sx, H); }
    if (edges.z1) { px.fillStyle = dust(0, 0, 0, eg * sy); px.fillRect(0, 0, W, eg * sy); }
    if (edges.z0) { px.fillStyle = dust(0, H, 0, H - eg * sy); px.fillRect(0, H - eg * sy, W, eg * sy); }
    px.filter = `blur(${Math.round(0.06 * sx)}px)`;
    px.fillStyle = 'rgba(255,255,255,0.85)';
    for (const u of under) px.fillRect(X(u.x0), Y(u.z1), (u.x1 - u.x0) * sx, (u.z1 - u.z0) * sy);
    px.globalCompositeOperation = 'destination-out'; // el paso y la cera protegida, después
    px.filter = `blur(${Math.round(0.15 * sx)}px)`;
    px.fillStyle = 'rgba(0,0,0,0.2)';
    for (const p of path || []) px.fillRect(X(p.x0), Y(p.z1), (p.x1 - p.x0) * sx, (p.z1 - p.z0) * sy);
    px.fillStyle = 'rgba(0,0,0,0.12)'; // donde hubo alfombra
    for (const g of ghosts) px.fillRect(X(g.x0), Y(g.z1), (g.x1 - g.x0) * sx, (g.z1 - g.z0) * sy);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(pm, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    pm.width = 0;
  }
  return canvasTexture(c);
}

// ---------------------------------------------------------------------------
// Baño: azulejo blanco de 15 cm con cenefa (color + normal) y baldosa hidráulica
// ---------------------------------------------------------------------------
// La textura cubre 4 × 4 azulejos (0,6 m). band = true: todos llevan el dibujo de la cenefa.
// Azulejo blanco viejo (o la cenefa, band). Tira de 8×8 azulejos de 15 cm (1,2 m: con 4×4 se veía
// repetirse la misma grieta cada 60 cm); la cenefa, de 4×4.
export function bathTileTextures({ seed = 91, band = false } = {}) {
  const n = band ? 4 : 8, c = 128, S = n * c, g = 5; // c: azulejo en px; g: junta en px
  const col = makeCanvas(S, S), hc = makeCanvas(S, S);
  const x = col.getContext('2d'), h = hc.getContext('2d');
  const rnd = mulberry32(seed);
  x.fillStyle = 'rgb(118,110,96)'; // junta sucia
  x.fillRect(0, 0, S, S);
  h.fillStyle = '#000';
  h.fillRect(0, 0, S, S);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x0 = i * c + g / 2, y0 = j * c + g / 2, w = c - g;
      const v = 0.92 + rnd() * 0.08, warm = rnd() * 0.04;
      const base = [232 * v, (226 - warm * 200) * v, (208 - warm * 400) * v];
      const grd = x.createLinearGradient(x0, y0, x0 + w, y0 + w);
      grd.addColorStop(0, `rgb(${base[0] | 0},${base[1] | 0},${base[2] | 0})`);
      grd.addColorStop(1, `rgb(${(base[0] * 0.93) | 0},${(base[1] * 0.92) | 0},${(base[2] * 0.9) | 0})`);
      x.fillStyle = grd;
      x.fillRect(x0, y0, w, w);
      if (band) { // cenefa: rombos azules de las de antes
        x.fillStyle = 'rgba(40,70,120,0.85)';
        x.beginPath();
        x.moveTo(x0 + w / 2, y0 + 8); x.lineTo(x0 + w - 8, y0 + w / 2); x.lineTo(x0 + w / 2, y0 + w - 8); x.lineTo(x0 + 8, y0 + w / 2);
        x.closePath(); x.fill();
        x.fillStyle = 'rgba(200,170,90,0.8)';
        x.beginPath(); x.arc(x0 + w / 2, y0 + w / 2, w * 0.12, 0, Math.PI * 2); x.fill();
      }
      // azulejo con el canto biselado (relieve) y alguno algo hundido
      const hv = 200 + rnd() * 40;
      h.fillStyle = `rgb(${hv},${hv},${hv})`;
      h.fillRect(x0 + 2, y0 + 2, w - 4, w - 4);
      h.fillStyle = `rgb(${hv * 0.7},${hv * 0.7},${hv * 0.7})`;
      h.fillRect(x0, y0, w, 2); h.fillRect(x0, y0, 2, w);
      // craquelado fino
      x.strokeStyle = 'rgba(90,80,60,0.1)';
      x.lineWidth = 0.6;
      for (let k = 0; k < 4; k++) {
        let px = x0 + rnd() * w, py = y0 + rnd() * w;
        x.beginPath(); x.moveTo(px, py);
        for (let s = 0; s < 5; s++) { px += (rnd() - 0.5) * 30; py += (rnd() - 0.5) * 30; x.lineTo(Math.max(x0, Math.min(x0 + w, px)), Math.max(y0, Math.min(y0 + w, py))); }
        x.stroke();
      }
      // grieta que atraviesa alguna pieza, en cualquier dirección: un pelo, casi sin relieve
      if (rnd() < 0.06) {
        const ang = rnd() * Math.PI, steps = [];
        let px = -w * 0.55, py = (rnd() - 0.5) * w * 0.6;
        while (px < w * 0.55) { px += 10 + rnd() * 14; py += (rnd() - 0.5) * 14; steps.push([px, py]); }
        x.strokeStyle = 'rgba(55,45,35,0.55)';
        h.strokeStyle = 'rgb(170,170,170)';
        for (const ctx of [x, h]) {
          ctx.save();
          ctx.beginPath(); ctx.rect(x0, y0, w, w); ctx.clip(); // dentro de su azulejo
          ctx.translate(x0 + w / 2, y0 + w / 2);
          ctx.rotate(ang);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-w * 0.55, steps[0][1]);
          for (const [sx, sy] of steps) ctx.lineTo(sx, sy);
          ctx.stroke();
          ctx.restore();
        }
      }
      // desconchón en una esquina
      if (rnd() < 0.12) {
        const cx = x0 + (rnd() < 0.5 ? 6 : w - 6), cy = y0 + (rnd() < 0.5 ? 6 : w - 6), r = 6 + rnd() * 9;
        x.fillStyle = 'rgb(150,128,100)';
        x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
        h.fillStyle = 'rgb(90,90,90)';
        h.beginPath(); h.arc(cx, cy, r, 0, Math.PI * 2); h.fill();
      }
    }
  }
  // churretes de óxido y cal que bajan por las juntas
  for (let k = 0; k < 6; k++) {
    const px = rnd() * S, len = 60 + rnd() * 200;
    const gr = x.createLinearGradient(px, 0, px, len);
    gr.addColorStop(0, 'rgba(120,80,40,0.25)');
    gr.addColorStop(1, 'rgba(120,80,40,0)');
    x.fillStyle = gr;
    x.fillRect(px - 2, rnd() * S * 0.5, 3 + rnd() * 3, len);
  }
  const t = canvasTexture(col, { repeat: [1, 1], aniso: 8 });
  const nm = canvasTexture(normalFromHeight(hc, 2.2), { srgb: false, repeat: [1, 1], aniso: 8 });
  return { map: t, normalMap: nm, size: n * 0.15 }; // size: metros que ocupa la textura
}

// Baldosa hidráulica de 20 cm gastada (dibujo geométrico ocre, gris y granate)
export function hydraulicFloorTexture(seed = 93) {
  const S = 512, n = 4, c = S / n;
  const cv = makeCanvas(S, S), x = cv.getContext('2d');
  const rnd = mulberry32(seed);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x0 = i * c, y0 = j * c, m = c / 2;
      x.fillStyle = 'rgb(168,156,138)';
      x.fillRect(x0, y0, c, c);
      // flor de cuatro pétalos en el centro y cuartos de círculo en las esquinas
      x.fillStyle = 'rgb(122,52,40)';
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2;
        x.beginPath();
        x.ellipse(x0 + m + Math.cos(a) * m * 0.32, y0 + m + Math.sin(a) * m * 0.32, m * 0.3, m * 0.15, a, 0, Math.PI * 2);
        x.fill();
      }
      x.fillStyle = 'rgb(190,150,80)';
      x.beginPath(); x.arc(x0 + m, y0 + m, m * 0.12, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgb(70,72,74)';
      for (const [cx, cy] of [[x0, y0], [x0 + c, y0], [x0, y0 + c], [x0 + c, y0 + c]]) {
        x.beginPath(); x.arc(cx, cy, m * 0.42, 0, Math.PI * 2); x.fill();
      }
      x.strokeStyle = 'rgba(40,36,30,0.6)';
      x.lineWidth = 2;
      x.strokeRect(x0 + 1, y0 + 1, c - 2, c - 2);
    }
  }
  // desgaste: manchas claras de pisadas y suciedad, de borde irregular y alargadas (no aros)
  x.save();
  x.filter = 'blur(3px)';
  for (let k = 0; k < 60; k++) {
    x.fillStyle = `rgba(${rnd() < 0.5 ? '200,190,170' : '60,50,40'},${0.05 + rnd() * 0.12})`;
    const r = 8 + rnd() * 40;
    blobPath(x, rnd, rnd() * S, rnd() * S, r * (0.6 + rnd() * 0.9), r * (0.4 + rnd() * 0.6), 0.45, 18);
    x.fill();
  }
  x.restore();
  x.strokeStyle = 'rgba(30,26,22,0.7)';
  x.lineWidth = 1.2;
  for (let k = 0; k < 3; k++) {
    let px = rnd() * S, py = rnd() * S;
    x.beginPath(); x.moveTo(px, py);
    for (let s = 0; s < 8; s++) { px += (rnd() - 0.5) * 40; py += 10 + rnd() * 20; x.lineTo(px, py); }
    x.stroke();
  }
  return canvasTexture(cv, { repeat: [1, 1], aniso: 8 });
}
