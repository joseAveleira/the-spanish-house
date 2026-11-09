// Tejidos: ganchillo, cutí, manta, anea, tapetes, terciopelo, cuadros, alfombra de trapo,
// lunares, lino, punto de lana (guantes y mangas), canutillos y la espiral del colchón.
import * as THREE from 'three';
import { mulberry32 } from '../../lib/noise.js';
import { makeCanvas, canvasTexture, c255, noiseCanvas, blobPath, normalFromHeight } from './common.js';

// Colcha de ganchillo blanca sobre manta granate (se ve a través de los huecos).
export function crochetTextures() {
  const S = 512, cell = 128;
  const col = makeCanvas(S, S), hc = makeCanvas(S, S);
  const c = col.getContext('2d'), h = hc.getContext('2d');
  c.fillStyle = '#4b1519';
  c.fillRect(0, 0, S, S);
  c.globalAlpha = 0.5;
  c.drawImage(noiseCanvas(64, 64, { sx: 8, sy: 8, seed: 41, lo: 0.6, hi: 1, tint: [0.45, 0.14, 0.16] }), 0, 0, S, S);
  c.globalAlpha = 1;
  h.fillStyle = '#000';
  h.fillRect(0, 0, S, S);
  const thread = (ctx, color) => {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
  };
  const motif = (ctx, cx, cy) => {
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(cx, cy, 9, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(cx + Math.cos(a) * 22, cy + Math.sin(a) * 22, 6.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.lineWidth = 4;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40);
      ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(0, 0, 9, 5.5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.arc(cx, cy, 55, 0, Math.PI * 2); ctx.stroke();
    // radios que unen anillos
    ctx.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * 30, cy + Math.sin(a) * 30);
      ctx.lineTo(cx + Math.cos(a) * 33, cy + Math.sin(a) * 33);
      ctx.moveTo(cx + Math.cos(a) * 47, cy + Math.sin(a) * 47);
      ctx.lineTo(cx + Math.cos(a) * 55, cy + Math.sin(a) * 55);
      ctx.stroke();
    }
  };
  const filler = (ctx, cx, cy) => {
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 9, cy + Math.sin(a) * 9);
      ctx.rotate(a);
      ctx.beginPath(); ctx.ellipse(0, 0, 8, 4, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  };
  for (const [ctx, color] of [[c, '#ece5d4'], [h, '#fff']]) {
    thread(ctx, color);
    for (let y = 0; y < S; y += cell) {
      for (let x = 0; x < S; x += cell) {
        motif(ctx, x + cell / 2, y + cell / 2);
        filler(ctx, x, y);
        if (x === 0) filler(ctx, S, y);
        if (y === 0) filler(ctx, x, S);
      }
    }
    filler(ctx, S, S);
  }
  // pequeñas variaciones de color del hilo (amarillento)
  c.globalCompositeOperation = 'multiply';
  c.drawImage(noiseCanvas(64, 64, { sx: 4, sy: 4, seed: 42, lo: 0.85, hi: 1, tint: [1, 0.97, 0.9] }), 0, 0, S, S);
  c.globalCompositeOperation = 'source-over';
  const hb = makeCanvas(S, S);
  const hbx = hb.getContext('2d');
  hbx.filter = 'blur(1.2px)';
  hbx.drawImage(hc, 0, 0);
  return {
    map: canvasTexture(col, { repeat: [1, 1] }),
    normalMap: canvasTexture(normalFromHeight(hb, 3), { srgb: false, repeat: [1, 1] }),
  };
}

// Cutí de colchón de lana (rayas).
export function tickingTexture() {
  const c = makeCanvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#ddd5c2';
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 32) {
    x.fillStyle = '#4e5f78';
    x.fillRect(i, 0, 11, 256);
    x.fillRect(i + 17, 0, 3, 256);
    x.fillRect(i + 25, 0, 2, 256);
  }
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(64, 64, { sx: 4, sy: 4, seed: 71, lo: 0.75, hi: 1, tint: [1, 0.95, 0.85] }), 0, 0, 256, 256);
  const rnd = mulberry32(72);
  for (let i = 0; i < 5; i++) {
    x.save();
    x.filter = 'blur(6px)';
    blobPath(x, rnd, rnd() * 256, rnd() * 256, 20 + rnd() * 30, 15 + rnd() * 20, 0.4);
    x.fillStyle = 'rgba(200,170,110,0.5)';
    x.fill();
    x.restore();
  }
  return canvasTexture(c, { repeat: [1, 1] });
}

// Manta de rayas de lana (las del pueblo).
export function blanketTexture() {
  const c = makeCanvas(256, 512), x = c.getContext('2d');
  const bands = ['#a87b3c', '#5a3b26', '#d4c49e', '#8a2a20', '#2a201a', '#d4c49e', '#6b6f3a', '#5a3b26'];
  const rnd = mulberry32(81);
  let y = 0, i = 0;
  while (y < 512) {
    const hgt = 14 + Math.floor(rnd() * 40);
    x.fillStyle = bands[i++ % bands.length];
    x.fillRect(0, y, 256, hgt);
    y += hgt;
  }
  // fibras
  for (let k = 0; k < 4000; k++) {
    x.strokeStyle = rnd() < 0.5 ? 'rgba(255,240,210,0.08)' : 'rgba(0,0,0,0.1)';
    x.lineWidth = 1;
    const px = rnd() * 256, py = rnd() * 512;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + (rnd() - 0.5) * 6, py + (rnd() - 0.5) * 6);
    x.stroke();
  }
  return canvasTexture(c, { repeat: [1, 1] });
}

// Asiento de enea: cuatro triángulos de cordón trenzado.
export function rushTextures() {
  const S = 512;
  const col = makeCanvas(S, S), hc = makeCanvas(S, S);
  for (const [cv, isH] of [[col, false], [hc, true]]) {
    const x = cv.getContext('2d');
    x.fillStyle = isH ? '#000' : '#3a2a16';
    x.fillRect(0, 0, S, S);
    for (let q = 0; q < 4; q++) {
      x.save();
      x.translate(S / 2, S / 2);
      x.rotate((q * Math.PI) / 2);
      x.beginPath();
      x.moveTo(-S / 2, -S / 2);
      x.lineTo(S / 2, -S / 2);
      x.lineTo(0, 0);
      x.closePath();
      x.clip();
      for (let yy = -S / 2; yy < 0; yy += 10) {
        x.fillStyle = isH ? '#bbb' : '#b08f52';
        x.fillRect(-S / 2, yy + 1, S, 8);
        // marcas de la torsión
        x.strokeStyle = isH ? '#555' : 'rgba(80,55,25,0.7)';
        x.lineWidth = 1.5;
        for (let xx = -S / 2; xx < S / 2; xx += 6) {
          x.beginPath();
          x.moveTo(xx, yy + 1);
          x.lineTo(xx + 4, yy + 9);
          x.stroke();
        }
        if (isH) {
          x.fillStyle = '#fff';
          x.fillRect(-S / 2, yy + 4, S, 2);
        }
      }
      x.restore();
    }
    if (!isH) {
      x.globalCompositeOperation = 'multiply';
      x.drawImage(noiseCanvas(64, 64, { sx: 5, sy: 5, seed: 91, lo: 0.7, hi: 1 }), 0, 0, S, S);
      x.globalCompositeOperation = 'source-over';
    }
  }
  return { map: canvasTexture(col), normalMap: canvasTexture(normalFromHeight(hc, 2.5), { srgb: false }) };
}

// Tapete redondo de ganchillo (con transparencia).
export function doilyTexture() {
  const S = 512, c = makeCanvas(S, S), x = c.getContext('2d');
  x.strokeStyle = '#efe9da';
  x.fillStyle = '#efe9da';
  x.lineCap = 'round';
  const cx = S / 2, cy = S / 2;
  x.lineWidth = 6;
  x.beginPath(); x.arc(cx, cy, 14, 0, Math.PI * 2); x.stroke();
  const ring = (r, n, size, lw) => {
    x.lineWidth = lw;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      x.save();
      x.translate(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      x.rotate(a);
      x.beginPath(); x.ellipse(0, 0, size, size * 0.55, 0, 0, Math.PI * 2); x.stroke();
      x.restore();
    }
  };
  ring(40, 10, 13, 5);
  x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 62, 0, Math.PI * 2); x.stroke();
  ring(85, 18, 12, 4);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62); x.lineTo(cx + Math.cos(a) * 108, cy + Math.sin(a) * 108); x.lineWidth = 3; x.stroke();
  }
  x.lineWidth = 4; x.beginPath(); x.arc(cx, cy, 110, 0, Math.PI * 2); x.stroke();
  ring(140, 24, 14, 4);
  x.lineWidth = 3.5; x.beginPath(); x.arc(cx, cy, 168, 0, Math.PI * 2); x.stroke();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * 168, cy + Math.sin(a) * 168); x.lineTo(cx + Math.cos(a) * 200, cy + Math.sin(a) * 200); x.lineWidth = 3; x.stroke();
  }
  // borde festoneado
  x.lineWidth = 5;
  for (let i = 0; i < 40; i++) {
    const a0 = (i / 40) * Math.PI * 2, a1 = ((i + 1) / 40) * Math.PI * 2, am = (a0 + a1) / 2;
    x.beginPath();
    x.moveTo(cx + Math.cos(a0) * 200, cy + Math.sin(a0) * 200);
    x.quadraticCurveTo(cx + Math.cos(am) * 240, cy + Math.sin(am) * 240, cx + Math.cos(a1) * 200, cy + Math.sin(a1) * 200);
    x.stroke();
  }
  return canvasTexture(c);
}

export function velvetTexture() {
  const c = noiseCanvas(128, 128, { sx: 10, sy: 10, seed: 61, lo: 0.55, hi: 1, tint: [0.42, 0.06, 0.08] });
  return canvasTexture(c, { repeat: [1, 1] });
}

export function plaidTexture() {
  const c = makeCanvas(128, 128), x = c.getContext('2d');
  x.fillStyle = '#5b5550';
  x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 128; i += 32) {
    x.fillStyle = 'rgba(40,30,28,0.6)';
    x.fillRect(i, 0, 12, 128);
    x.fillRect(0, i, 128, 12);
    x.fillStyle = 'rgba(130,40,30,0.55)';
    x.fillRect(i + 20, 0, 3, 128);
    x.fillRect(0, i + 20, 128, 3);
  }
  return canvasTexture(c, { repeat: [1, 1] });
}

// ---------------------------------------------------------------------------
// Jarapa: alfombra de telar con la trama de tiras de tela vieja (franjas de colores apagados por el
// sol y los años) sobre urdimbre de algodón, cabeceras de algodón y flecos anudados en borlas.
// Un lienzo de 1024: abajo el cuerpo (u = el largo, 6 px por pasada; v = el ancho, 600 px, 5 px
// por hilo de urdimbre); arriba, 8 borlas de flecos (recorte alfa). La normal de la trama es una
// tesela de 8 pasadas × 8 hilos que repite alineada con las pasadas del color (RUG.normalRepeat),
// y la sombra de contacto, aparte. Devuelve { map, normalMap, shadow }.
// ---------------------------------------------------------------------------
export const RUG = { size: 1024, pick: 6, warp: 5, body: 600, fringe: 400, variants: 8, normalRepeat: [1024 / 48, 1024 / 40] };
export function ragRugTexture(seed = 101) {
  const S = RUG.size, PK = RUG.pick, WP = RUG.warp, BH = RUG.body, Y0 = S - BH;
  const rnd = mulberry32(seed);
  // ruido de valores barato (rejilla gruesa e interpolada) y un hash por cuenta de tela
  const hash = (a, b) => { let h = Math.imul(a * 374761393 + b * 668265263 + seed * 2246822519, 1274126177); h ^= h >>> 13; h = Math.imul(h, 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const field = (gw, gh, oct, sd) => { // campo suave gw×gh en [0,1]
    const out = new Float32Array(gw * gh);
    let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
      const cs = 2 << o, cw = cs + 2;
      const grid = new Float32Array(cw * cw);
      for (let i = 0; i < grid.length; i++) grid[i] = hash(i + o * 977, sd);
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const fx = (i / gw) * cs, fy = (j / gh) * cs, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
        const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
        const a = grid[iy * cw + ix], b = grid[iy * cw + ix + 1], c = grid[(iy + 1) * cw + ix], d = grid[(iy + 1) * cw + ix + 1];
        out[j * gw + i] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
      tot += amp;
      amp *= 0.5;
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  };
  const GW = 256, GH = 150; // rejilla de los campos (el cuerpo entero)
  const dirtF = field(GW, GH, 4, 11), wearF = field(GW, GH, 3, 23), stainF = field(GW, GH, 4, 37);
  const samp = (f, u, v) => { // bilineal, u, v en [0,1]
    const fx = Math.min(GW - 1.001, Math.max(0, u * (GW - 1))), fy = Math.min(GH - 1.001, Math.max(0, v * (GH - 1)));
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, i = iy * GW + ix;
    return (f[i] * (1 - tx) + f[i + 1] * tx) * (1 - ty) + (f[i + GW] * (1 - tx) + f[i + GW + 1] * tx) * ty;
  };
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  // telas de las tiras (ya desvaídas): dos tonos de cada una, que se alternan a ratos en la franja
  const C = {
    denim: ['#4c5a6b', '#5f6d7d'], indigo: ['#3c475a', '#4a5568'], brick: ['#83463a', '#975746'], ochre: ['#a8894f', '#b79a62'],
    olive: ['#66653f', '#767454'], rose: ['#a07a70', '#8f6a62'], char: ['#3b3330', '#4a403a'], ecru: ['#c4b89c', '#b6aa8e'],
    grey: ['#7a756c', '#68635b'], cotton: ['#cbbf9f', '#c2b695'],
  };
  // motas de las telas estampadas (o gastadas: el azul de mahón clarea)
  const SPECK = { denim: '#8d98a2', indigo: '#6f7a88', rose: '#cdbba6', ochre: '#6b5232', brick: '#3f2a24', olive: '#a39a72', grey: '#a39d90', char: '#6a5f55', ecru: '#8f846c' };
  const CLOTHS = Object.keys(C).filter((k) => k !== 'cotton');
  // franjas desde el centro hacia una cabecera: [pasadas, tela, estampada]
  const half = [[14, 'denim', 1], [2, 'ecru'], [3, 'char'], [9, 'brick', 1], [1, 'ochre'], [2, 'char'], [1, 'ochre'], [10, 'olive'],
    [2, 'ecru', 1], [8, 'rose', 1], [3, 'char'], [11, 'ochre', 1], [2, 'indigo'], [6, 'brick'], [8, 'grey', 1]];
  const nPick = Math.ceil(S / PK), H0 = 3, H1 = Math.floor((S - 22) / PK); // cabeceras de algodón: pasadas < H0 y >= H1
  const mid = (H0 + H1) / 2, picks = [];
  const lay = (dir) => { // una mitad, con los anchos algo cambiados (tejida a mano)
    let k = Math.round(mid), left = Math.round((H1 - H0) / 2);
    for (let b = 0; b < half.length && left > 0; b++) {
      const [n0, cloth, print] = half[b];
      let n = b === half.length - 1 ? left : Math.max(1, Math.min(left, n0 + (n0 > 3 ? Math.round((rnd() - 0.5) * 2.4) : 0)));
      let run = 0, tone = 0;
      for (let i = 0; i < n; i++) {
        if (run <= 0) { tone = 1 - tone; run = 1 + Math.floor(rnd() * 3); } // «a la buena de Dios»: tiras de uno y otro tono
        run--;
        const kk = dir > 0 ? k + i : k - 1 - i;
        // (de vez en cuando, una tira suelta de otra tela: retales)
        const scrap = rnd() < 0.07 ? CLOTHS[Math.floor(rnd() * CLOTHS.length)] : null;
        if (kk >= H0 && kk < H1) picks[kk] = { cloth: scrap || cloth, tone, print: !!print && !scrap && rnd() < 0.8, j: (rnd() - 0.5) * 0.16 };
      }
      k += dir * n;
      left -= n;
    }
  };
  lay(1);
  lay(-1);
  for (let k = 0; k < nPick; k++) if (!picks[k]) picks[k] = { cloth: k < H0 || k >= H1 ? 'cotton' : 'ecru', tone: k & 1, print: false, j: (rnd() - 0.5) * 0.06 };

  const c = makeCanvas(S, S), x = c.getContext('2d');
  const img = x.createImageData(S, S), d = img.data;
  const lum = (r, g, b) => 0.3 * r + 0.59 * g + 0.11 * b;
  // por cuentas (cada trozo de tira entre dos hilos de urdimbre: 6 × 5 px), no por píxeles: el color,
  // el desgaste y la mugre se calculan una vez por cuenta y cada píxel solo pone su sombreado
  const ecru = hex(C.cotton[0]).map((v) => v * 0.8);
  const rib = [];
  for (let i = 0; i < PK; i++) rib.push(0.78 + 0.22 * Math.pow(Math.sin(Math.PI * (i + 0.5) / PK), 0.6)); // la tira abombada, el surco entre pasadas
  for (let k = 0; k < Math.ceil(S / PK); k++) {
    const P = picks[k], cot = P.cloth === 'cotton', stag = (k & 1) * 0.5;
    const c0 = hex(C[P.cloth][P.tone]), c1 = hex(SPECK[P.cloth] || C[P.cloth][1 - P.tone]);
    const px0 = k * PK, px1 = Math.min(S, px0 + PK), u = (px0 + PK / 2) / S;
    for (let j = -1; j <= Math.ceil(BH / WP) + 1; j++) {
      const y0 = Math.max(Y0, Math.ceil(S - 0.5 - (j + 1 - stag) * WP)), y1 = Math.min(S - 1, Math.floor(S - 0.5 - (j - stag) * WP));
      if (y0 > y1) continue;
      // cada cuenta asoma con una cara de la tira retorcida: a tramos más clara o más oscura, y en las
      // estampadas, con motas (de una o dos cuentas)
      const hb = hash(k, j), j3 = j / 3, jj = Math.floor(j3), tj = j3 - jj;
      const twist = hash(k + 7919, jj) * (1 - tj) + hash(k + 7919, jj + 1) * tj;
      const spot = P.print && (hash(k + 31, j >> 1) > 0.82 || hb > 0.93);
      const sh = 1 + P.j + (cot ? 0.04 : 0.2) * (twist - 0.5) + (hb - 0.5) * (cot ? 0.05 : 0.12);
      let r = (spot ? c0[0] + (c1[0] - c0[0]) * 0.7 : c0[0]) * sh, g = (spot ? c0[1] + (c1[1] - c0[1]) * 0.7 : c0[1]) * sh, b = (spot ? c0[2] + (c1[2] - c0[2]) * 0.7 : c0[2]) * sh;
      // desvaído, desgaste del paso (el centro, más pálido), mugre y alguna mancha vieja
      const v = (S - (y0 + y1) / 2) / BH;
      const wpath = Math.exp(-(((v - 0.5) / 0.34) ** 2) - (((u - 0.5) / 0.55) ** 4));
      const wear = Math.min(1, 0.35 * wpath + 0.45 * Math.max(0, samp(wearF, u, v) - 0.45) * wpath);
      const L = lum(r, g, b), fade = 0.3 + 0.3 * wear;
      r += (L * 1.06 + 10 - r) * fade; g += (L * 1.04 + 8 - g) * fade; b += (L * 0.98 + 4 - b) * fade;
      const edge = Math.min(v, 1 - v, u * 1.8, (1 - u) * 1.8);
      const st = samp(stainF, u, v), stain = st > 0.66 ? Math.min(1, (st - 0.66) * 9) : 0;
      const kd = (0.8 + 0.2 * samp(dirtF, u, v) - 0.1 * Math.max(0, 0.08 - edge) / 0.08) * (1 - 0.22 * stain) / 255;
      const dot = !cot && hash(k * 3 + 1, j) < 0.3; // entre cuenta y cuenta asoma a veces el algodón de la urdimbre
      for (let py = y0; py <= y1; py++) {
        const fv = (S - py - 0.5) / WP + stag - j, bs = 0.84 + 0.16 * Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, fv))), 0.7);
        const edgeRow = dot && (fv < 0.14 || fv > 0.86);
        for (let px = px0; px < px1; px++) {
          const m = rib[px - px0] * bs;
          let rr = r * m, gg = g * m, bb = b * m;
          if (edgeRow && px - px0 > 1 && px - px0 < PK - 2) { rr += (ecru[0] - rr) * 0.45; gg += (ecru[1] - gg) * 0.45; bb += (ecru[2] - bb) * 0.45; }
          const o = (py * S + px) * 4;
          d[o] = c255(rr * kd); d[o + 1] = c255(gg * kd * 0.985); d[o + 2] = c255(bb * kd * 0.95); d[o + 3] = 255;
        }
      }
    }
  }
  x.putImageData(img, 0, 0);
  // entre el cuerpo y las borlas, la última fila del cuerpo estirada (que el filtrado no traiga nada raro)
  x.drawImage(c, 0, Y0, S, 1, 0, RUG.fringe, S, Y0 - RUG.fringe);
  // borlas: los hilos de urdimbre de un par de centímetros se juntan en un nudo y se abren en flecos
  const FW = S / RUG.variants, FH = RUG.fringe;
  for (let vI = 0; vI < RUG.variants; vI++) {
    const x0 = vI * FW, cx = x0 + FW / 2 + (rnd() - 0.5) * 6;
    const knotY = FH - 64 - rnd() * 14, knotH = 44 + rnd() * 10, knotW = 42 + rnd() * 10;
    const yell = rnd();
    const thread = (pts, w, col) => {
      x.strokeStyle = col;
      x.lineWidth = w;
      x.lineCap = 'round';
      x.beginPath();
      x.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i += 2) x.quadraticCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      x.stroke();
    };
    const cotton = (k, a = 1) => `rgba(${Math.round(196 + 18 * yell - k * 60)},${Math.round(184 + 12 * yell - k * 58)},${Math.round(150 - k * 50)},${a})`;
    // los hilos que salen de la cabecera y van al nudo
    for (let i = 0; i < 8; i++) {
      const sx = x0 + 9 + (i / 7) * (FW - 18);
      thread([[sx, FH + 2], [sx * 0.6 + cx * 0.4, FH - 22], [cx + (i - 3.5) * 3, knotY + knotH * 0.5]], 5.5, cotton(0.1 + 0.12 * rnd()));
    }
    // los flecos: del nudo hacia la punta, abriéndose, retorcidos y con la punta deshilachada y sucia
    const n = 9 + Math.floor(rnd() * 3);
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5), len = (knotY - knotH * 0.4) * (0.7 + 0.3 * rnd());
      const ex = cx + a * (FW * 0.85) + (rnd() - 0.5) * 12, ey = Math.max(6, knotY - knotH * 0.4 - len);
      const mx = cx + a * 22 + (rnd() - 0.5) * 10, my = knotY - knotH * 0.4 - len * 0.45;
      const w = 5 + rnd() * 2.5, k0 = 0.15 + 0.22 * rnd();
      thread([[cx + a * 16, knotY - knotH * 0.2], [mx, my], [ex, ey]], w, cotton(k0));
      thread([[cx + a * 16 + 1, knotY - knotH * 0.2], [mx + 1.5, my], [ex + 1, ey]], w * 0.3, cotton(k0 + 0.22, 0.8)); // el retorcido del cabo
      // la punta, deshilachada en dos o tres hebras más finas y sucias
      for (let h = 0; h < 3; h++) thread([[mx * 0.25 + ex * 0.75, my * 0.25 + ey * 0.75], [ex + (h - 1) * 3 + (rnd() - 0.5) * 4, ey + 3], [ex + (h - 1) * 6 + (rnd() - 0.5) * 6, Math.max(2, ey - 8 - rnd() * 6)]], w * 0.35, cotton(0.4 + 0.25 * rnd(), 0.95));
    }
    // el nudo: un bulto de hilos retorcidos, con su sombra
    for (let i = 0; i < 7; i++) {
      const t = i / 6, yy = knotY - knotH * 0.5 + t * knotH, ww = knotW * (0.75 + 0.25 * Math.sin(Math.PI * t));
      x.fillStyle = cotton(0.05 + 0.3 * Math.abs(t - 0.45));
      x.beginPath();
      x.ellipse(cx + (rnd() - 0.5) * 3, yy, ww / 2, knotH / 7 + 2, (rnd() - 0.5) * 0.5, 0, Math.PI * 2);
      x.fill();
    }
    x.strokeStyle = 'rgba(90,78,60,0.55)';
    x.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) { // vueltas del retorcido
      const yy = knotY - knotH * 0.45 + (i + 0.5) * (knotH * 0.9 / 6);
      x.beginPath();
      x.moveTo(cx - knotW * 0.4, yy + 4);
      x.quadraticCurveTo(cx, yy - 3, cx + knotW * 0.4, yy - 6);
      x.stroke();
    }
  }
  // (donde no hay hilo, el color del algodón: sin halos oscuros al filtrar)
  const fi = x.getImageData(0, 0, S, FH), fd = fi.data;
  for (let i = 0; i < fd.length; i += 4) if (fd[i + 3] < 8) { fd[i] = 186; fd[i + 1] = 174; fd[i + 2] = 142; fd[i + 3] = 0; }
  x.putImageData(fi, 0, 0);

  // la normal: tesela de 8 pasadas (u) × 8 hilos (v), 32 px cada uno, alineada con el color
  const T = 256, hc = makeCanvas(T, T), hx = hc.getContext('2d'), hi = hx.createImageData(T, T), hd = hi.data;
  for (let ty = 0; ty < T; ty++) {
    for (let tx = 0; tx < T; tx++) {
      const k = tx >> 5, fu = ((tx & 31) + 0.5) / 32;
      const bv = (T - ty - 0.5) / 32 + (k & 1) * 0.5, j = Math.floor(bv), fv = bv - j;
      const rib = Math.pow(Math.sin(Math.PI * fu), 0.55);
      const bead = 0.7 + 0.3 * Math.pow(Math.sin(Math.PI * fv), 0.8);
      const tw = 0.07 * Math.sin((fu * 1.3 + fv * 2.0 * ((k & 1) ? 1 : -1)) * Math.PI * 3) * rib; // la tira retorcida
      const fuzz = (hash(tx * 7 + ty * 1031, 5) - 0.5) * 0.05;
      const h = Math.max(0, Math.min(1, rib * bead * 0.9 + tw + fuzz));
      const o = (ty * T + tx) * 4;
      hd[o] = hd[o + 1] = hd[o + 2] = c255(h); hd[o + 3] = 255;
    }
  }
  hx.putImageData(hi, 0, 0);
  const normalMap = canvasTexture(normalFromHeight(hc, 3.2), { srgb: false, repeat: RUG.normalRepeat, aniso: 8 });

  // sombra de contacto: la silueta (cuerpo y flecos) desenfocada, para un plano con 8 cm de margen a
  // lo largo y 4 cm a lo ancho (ragRug)
  const sw = 256, shh = 140, sh = makeCanvas(sw, shh), sx = sh.getContext('2d');
  const kx = sw / 1.36, kz = shh / 0.74; // m → px (alfombra de 1,2 × 0,66 m)
  sx.filter = 'blur(2.5px)';
  sx.fillStyle = 'rgba(0,0,0,0.62)';
  sx.fillRect(0.08 * kx, 0.04 * kz, 1.2 * kx, 0.66 * kz);
  sx.fillStyle = 'rgba(0,0,0,0.22)';
  sx.fillRect(0.015 * kx, 0.05 * kz, 0.07 * kx, 0.64 * kz);
  sx.fillRect(1.275 * kx, 0.05 * kz, 0.07 * kx, 0.64 * kz);
  return { map: canvasTexture(c, { aniso: 8 }), normalMap, shadow: canvasTexture(sh, { aniso: 4 }), layout: RUG };
}

export function dotsTexture() {
  const c = makeCanvas(256, 256), x = c.getContext('2d');
  x.fillStyle = '#a3141a';
  x.fillRect(0, 0, 256, 256);
  x.fillStyle = '#f4ece0';
  for (let r = 0; r < 8; r++) {
    for (let k = 0; k < 8; k++) {
      x.beginPath();
      x.arc(k * 32 + (r % 2) * 16 + 8, r * 32 + 8, 6, 0, Math.PI * 2);
      x.fill();
    }
  }
  return canvasTexture(c, { repeat: [3, 2] });
}

export function linenTexture(stripe = null) {
  const c = noiseCanvas(128, 128, { sx: 8, sy: 8, seed: 191, lo: 0.88, hi: 1, tint: [0.96, 0.94, 0.9] });
  if (stripe) {
    const x = c.getContext('2d');
    x.fillStyle = stripe;
    x.fillRect(0, 100, 128, 6);
    x.fillRect(0, 110, 128, 2);
  }
  return canvasTexture(c, { repeat: [1, 1] });
}

// ---------------------------------------------------------------------------
// Punto de lana para los guantes: columnas de «uves» de hilo grueso (color + normal)
// ---------------------------------------------------------------------------
export function knitTextures(repeat = [7, 7], tint = [0.4, 0.32, 0.26]) {
  const S = 256, cols = 16, rows = 20, cw = S / cols, rh = S / rows;
  const col = makeCanvas(S, S), hc = makeCanvas(S, S);
  const cx = col.getContext('2d'), hx = hc.getContext('2d');
  const rnd = mulberry32(77);
  cx.fillStyle = `rgb(${c255(tint[0] * 0.45)},${c255(tint[1] * 0.45)},${c255(tint[2] * 0.45)})`;
  cx.fillRect(0, 0, S, S);
  hx.fillStyle = '#000';
  hx.fillRect(0, 0, S, S);
  // cada pierna de la uve: un óvalo inclinado, más alto en el centro (hilo redondo)
  const lobe = (ctx, x, y, ang, inner, outer) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      ctx.save();
      ctx.translate(x + ox, y + oy);
      ctx.rotate(ang);
      ctx.scale(cw * 0.3, rh * 0.68);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, inner);
      g.addColorStop(1, outer);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * cw, y = (j + 0.5) * rh, v = 0.8 + rnd() * 0.35;
      for (const s of [-1, 1]) {
        lobe(cx, x + s * cw * 0.23, y, s * 0.55, `rgb(${c255(tint[0] * v)},${c255(tint[1] * v)},${c255(tint[2] * v)})`,
          `rgba(${c255(tint[0] * 0.4)},${c255(tint[1] * 0.4)},${c255(tint[2] * 0.4)},0.9)`);
        lobe(hx, x + s * cw * 0.23, y, s * 0.55, 'rgb(235,235,235)', 'rgba(0,0,0,0.6)');
      }
    }
  }
  // pelusa: fibras sueltas y claras
  for (let k = 0; k < 900; k++) {
    const x = rnd() * S, y = rnd() * S, a = rnd() * Math.PI, l = 2 + rnd() * 5;
    cx.strokeStyle = `rgba(150,135,120,${0.04 + rnd() * 0.08})`;
    cx.lineWidth = 0.6;
    cx.beginPath();
    cx.moveTo(x, y);
    cx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    cx.stroke();
  }
  return {
    map: canvasTexture(col, { repeat, aniso: 4 }),
    normalMap: canvasTexture(normalFromHeight(hc, 3.2), { srgb: false, repeat, aniso: 4 }),
  };
}

// ---------------------------------------------------------------------------
// Tapete de ganchillo de verdad (no un dibujo de líneas): cada hebra de algodón con su
// perfil redondo (clara en el centro, en sombra en los bordes) y las estrías del hilo
// retorcido en los puntos altos. Centro de puntos altos, grupos con arcos de cadeneta,
// red de arcos al tresbolillo, abanicos y borde de arcos con piquitos.
// Devuelve { map (RGBA, recorte alfa), normalMap, shadow (sombra suave para la madera) }
// ---------------------------------------------------------------------------
export function doilyTextures(seed = 37) {
  const S = 1024, C = S / 2, TAU = Math.PI * 2, rnd = mulberry32(seed);
  const col = makeCanvas(S, S), hc = makeCanvas(S, S);
  const cx = col.getContext('2d'), hx = hc.getContext('2d');
  hx.fillStyle = '#000';
  hx.fillRect(0, 0, S, S);
  const P = (r, a) => [C + Math.cos(a) * r, C + Math.sin(a) * r];
  const pass = (ctx, draw, w, style) => {
    ctx.lineWidth = w; ctx.strokeStyle = style; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); draw(ctx); ctx.stroke();
  };
  const cotton = (k, v) => `rgb(${c255(0.98 * k * v)},${c255(0.95 * k * v)},${c255(0.86 * k * v)})`;
  // una hebra: pasadas concéntricas = perfil redondo (en altura y en color)
  const thread = (draw, w) => {
    pass(hx, draw, w, 'rgb(80,80,80)');
    pass(hx, draw, w * 0.66, 'rgb(165,165,165)');
    pass(hx, draw, w * 0.32, 'rgb(240,240,240)');
    const v = 0.94 + rnd() * 0.06;
    pass(cx, draw, w, cotton(0.7, v));
    pass(cx, draw, w * 0.62, cotton(0.88, v));
    pass(cx, draw, w * 0.28, cotton(0.99, v));
  };
  // estrías del hilo retorcido a lo largo de un punto alto
  const twist = (x0, y0, x1, y1, w) => {
    const L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(2, Math.round(L / (w * 0.55)));
    const ang = Math.atan2(y1 - y0, x1 - x0) + 1.0, dx = Math.cos(ang) * w * 0.48, dy = Math.sin(ang) * w * 0.48;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
      for (const [ctx, st] of [[hx, 'rgba(0,0,0,0.4)'], [cx, 'rgba(120,108,88,0.45)']]) {
        ctx.lineWidth = 1.3; ctx.strokeStyle = st; ctx.beginPath(); ctx.moveTo(px - dx, py - dy); ctx.lineTo(px + dx, py + dy); ctx.stroke();
      }
    }
  };
  const post = (r0, r1, a, w = 8) => {
    const [x0, y0] = P(r0, a), [x1, y1] = P(r1, a);
    thread((c) => { c.moveTo(x0, y0); c.lineTo(x1, y1); }, w);
    twist(x0, y0, x1, y1, w);
  };
  const ring = (r, w = 6) => thread((c) => c.arc(C, C, r, 0, TAU), w);
  const arch = (r0, a0, a1, rPeak, w = 5) => {
    const [x0, y0] = P(r0, a0), [x1, y1] = P(r0, a1), [xm, ym] = P(rPeak, (a0 + a1) / 2);
    thread((c) => { c.moveTo(x0, y0); c.quadraticCurveTo(xm, ym, x1, y1); }, w);
  };
  const jit = () => (rnd() - 0.5) * 0.012; // la mano de quien lo tejió no es una máquina
  // vuelta maciza de puntos altos pegados (lo que más hilo lleva en un tapete)
  const solid = (r0, r1, w) => {
    const n = Math.round((TAU * (r0 + r1) * 0.5) / (w * 0.92));
    for (let i = 0; i < n; i++) post(r0, r1, (i / n) * TAU + jit() * 0.5, w);
  };
  // 1 · centro: anillo mágico y dos vueltas macizas
  ring(14, 9);
  solid(20, 52, 11);
  ring(56, 8);
  solid(60, 92, 11);
  ring(96, 7.5);
  // 2 · doce pétalos en abanico, con un arco de cadeneta entre pétalo y pétalo
  for (let g = 0; g < 12; g++) {
    const a = (g / 12) * TAU;
    for (let j = 0; j < 8; j++) post(100, 150, a + (j - 3.5) * 0.034 + jit(), 10);
    arch(104, a + 0.15, a + TAU / 12 - 0.15, 146, 6.5);
  }
  ring(156, 7.5);
  // 3 · red cerrada de arquitos al tresbolillo
  for (let k = 0; k < 4; k++) {
    const r0 = 158 + k * 33, n = 40 + k * 8;
    for (let i = 0; i < n; i++) {
      const a0 = ((i + (k % 2) * 0.5) / n) * TAU + jit() * 0.5, a1 = a0 + TAU / n;
      arch(r0, a0, a1, r0 + 36, 6.5);
    }
  }
  ring(294, 7.5);
  // 4 · banda maciza y conchas de siete puntos
  solid(298, 330, 10);
  ring(334, 7);
  for (let f = 0; f < 30; f++) {
    const a = (f / 30) * TAU;
    for (let j = 0; j < 7; j++) post(338, 398, a + (j - 3) * 0.03 + jit(), 9);
    arch(336, a + 0.11, a + TAU / 30 - 0.11, 352, 5.5);
  }
  // 5 · borde: doble arco y piquitos
  for (let i = 0; i < 60; i++) {
    const a0 = (i / 60) * TAU, a1 = a0 + TAU / 60;
    arch(400, a0, a1, 444, 6.5);
    arch(404, a0 + 0.02, a1 - 0.02, 430, 5);
    // piquito: una anilla de tres cadenetas en lo alto del arco (el arco llega a r ≈ 422)
    const [px, py] = P(428, (a0 + a1) / 2);
    thread((c) => c.arc(px, py, 6, 0, TAU), 5);
  }
  // un poco de amarillo de los años y alguna mancha de cera
  cx.globalCompositeOperation = 'source-atop';
  for (let k = 0; k < 14; k++) {
    const r = 20 + rnd() * 90, x = C + (rnd() - 0.5) * S * 0.7, y = C + (rnd() - 0.5) * S * 0.7;
    const g = cx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(170,140,80,${0.1 + rnd() * 0.12})`);
    g.addColorStop(1, 'rgba(170,140,80,0)');
    cx.fillStyle = g;
    cx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  cx.globalCompositeOperation = 'source-over';
  // sombra suave sobre la madera: el relieve desenfocado
  const sh = makeCanvas(512, 512), sx = sh.getContext('2d');
  sx.filter = 'blur(3px)';
  sx.drawImage(hc, 0, 0, 512, 512);
  const img = sx.getImageData(0, 0, 512, 512), d = img.data;
  for (let i = 0; i < d.length; i += 4) { const a = d[i] / 255; d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = c255(Math.min(1, a * 1.6) * 0.55); }
  sx.putImageData(img, 0, 0);
  return {
    map: canvasTexture(col, { aniso: 8 }),
    normalMap: canvasTexture(normalFromHeight(hc, 3.4), { srgb: false, aniso: 8 }),
    shadow: canvasTexture(sh, { aniso: 4 }),
  };
}

// Cortina de canutillos: una tira (repite cada 12 cm a lo largo) de canutos de madera y
// plástico de 14 a 22 mm con cuentas redondas entre medias, sombreados como cilindros.
// Con transparencia entre pieza y pieza.
export function beadStripTexture() {
  const W = 32, H = 256, c = makeCanvas(W, H), x = c.getContext('2d');
  const cols = [['#a87436', '#4a2c10'], ['#d8c49a', '#7a6646'], ['#3e2616', '#140a04'], ['#9a2e1c', '#3e0e06']];
  const rnd = mulberry32(205);
  let y = 0, i = 0;
  while (y < H - 10) {
    const tubeH = Math.min(H - y - 2, 30 + Math.floor(rnd() * 18));
    for (const [h, round] of [[tubeH, false], [9, true]]) {
      if (y + h > H) break;
      const [a, b] = round ? cols[2] : cols[i++ % cols.length];
      const w = round ? W - 10 : W - 6, x0 = (W - w) / 2;
      const g = x.createLinearGradient(x0, 0, x0 + w, 0);
      g.addColorStop(0, b); g.addColorStop(0.35, a); g.addColorStop(0.55, a); g.addColorStop(1, b);
      x.fillStyle = g;
      x.beginPath();
      x.roundRect(x0, y + 1, w, h - 1, round ? 4 : 3);
      x.fill();
      x.fillStyle = 'rgba(255,240,210,0.25)'; // brillo
      x.fillRect(x0 + w * 0.3, y + 3, 1.5, h - 5);
      y += h;
    }
  }
  const t = canvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

export function spiralTexture() {
  const S = 256, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#d6cdb8';
  x.fillRect(0, 0, S, S);
  x.strokeStyle = '#4e5f78';
  x.lineWidth = 5;
  x.beginPath();
  for (let a = 0; a < Math.PI * 14; a += 0.05) {
    const r = 4 + a * 2.7;
    const px = S / 2 + Math.cos(a) * r, py = S / 2 + Math.sin(a) * r;
    a ? x.lineTo(px, py) : x.moveTo(px, py);
  }
  x.stroke();
  return canvasTexture(c);
}
