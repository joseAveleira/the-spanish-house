// Generador del logo (public/assets/brand/*.svg). Necesita opentype.js y las fuentes de Office/Windows
// (Bodoni MT Condensed Bold, Perpetua Titling MT Light; las otras variantes usan Bodoni MT Black, Engravers MT).
//   npm i --no-save opentype.js@1.3.4
//   node tools/brand/gen-logo.js public/assets/brand cartel     ← los archivos definitivos
//   node tools/brand/gen-logo.js <carpeta> sheet                ← hoja con todas las variantes (sheet.html)
// Los PNG (icon-512, icon-180, og) se sacaron con Chrome headless (--screenshot) a partir de mark.svg y logo.svg.

// Logo tipográfico de The Spanish House. La única imagen es la "O" de HOUSE convertida en un
// ventanuco iluminado con una silueta. Uso: node gen2.js <salida> [variante|sheet]
const fs = require('fs');
const path = require('path');
const opentype = require('opentype.js');

const OUT = process.argv[2];
const WHICH = process.argv[3] || 'sheet';
fs.mkdirSync(OUT, { recursive: true });

const F = (file) => opentype.loadSync('C:/Windows/Fonts/' + file);
const FONTS = {
  pertiB: F('PERTIBD.TTF'), pertiL: F('PERTILI.TTF'),
  bodCB: F('BOD_CB.TTF'), bodBlk: F('BOD_BLAR.TTF'), bodB: F('BOD_B.TTF'),
  felix: F('FELIXTI.TTF'), engr: F('ENGR.TTF'),
};

const INK = '#e9dcc3', DIM = '#9a8a6e', ACCENT = '#b23a26', BG = '#0b0908', AMBER = '#f3b457';
const r2 = (n) => Math.round(n * 100) / 100;

// anchura de un texto con tracking (em) sin el hueco final
function width(font, text, size, tr) {
  return font.getAdvanceWidth(text, size, { letterSpacing: tr, kerning: true }) - tr * size;
}
function run(font, text, x, y, size, tr, fill, extra = '') {
  const d = font.getPath(text, x, y, size, { letterSpacing: tr, kerning: true }).toPathData(2);
  return `<path d="${d}" fill="${fill}" ${extra}/>`;
}
function capHeight(font, size) {
  const bb = font.charToGlyph('H').getBoundingBox();
  return (bb.y2 - bb.y1) / font.unitsPerEm * size;
}
// Centrado: texto con tracking, centrado en cx
function centered(font, text, cx, y, size, tr, fill, extra) {
  return run(font, text, cx - width(font, text, size, tr) / 2, y, size, tr, fill, extra);
}

let uid = 0;
// El ventanuco: caja de x..x+w, de (y-h) a y. sw = grosor del marco.
function windowGlyph(x, y, w, h, sw, { glow = true, figure = true } = {}) {
  const id = 'w' + (uid++);
  const cx = x + w / 2, cy = y - h / 2;
  const s = [];
  s.push(`<defs>
  <radialGradient id="${id}g" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="${AMBER}" stop-opacity="0.5"/><stop offset="0.5" stop-color="${AMBER}" stop-opacity="0.12"/><stop offset="1" stop-color="${AMBER}" stop-opacity="0"/></radialGradient>
  <linearGradient id="${id}p" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8c876"/><stop offset="1" stop-color="#d4862b"/></linearGradient>
  <clipPath id="${id}c"><rect x="${r2(x)}" y="${r2(y - h)}" width="${r2(w)}" height="${r2(h)}"/></clipPath>
</defs>`);
  if (glow) s.push(`<ellipse cx="${r2(cx)}" cy="${r2(cy)}" rx="${r2(w * 2.2)}" ry="${r2(h * 1.5)}" fill="url(#${id}g)"/>`);
  s.push(`<rect x="${r2(x)}" y="${r2(y - h)}" width="${r2(w)}" height="${r2(h)}" fill="url(#${id}p)"/>`);
  if (figure) {
    // la niña: cabeza, trenzas y hombros, a escala de la ventana
    const hr = h * 0.14, hy = y - h * 0.5;
    s.push(`<g fill="#1a110c" clip-path="url(#${id}c)">
  <circle cx="${r2(cx)}" cy="${r2(hy)}" r="${r2(hr)}"/>
  <path d="M${r2(cx - hr * 0.85)} ${r2(hy + hr * 0.4)} q${r2(-hr * 0.5)} ${r2(hr)} ${r2(-hr * 0.35)} ${r2(hr * 2.2)} h${r2(hr * 0.6)} q0 ${r2(-hr)} ${r2(hr * 0.2)} ${r2(-hr * 1.6)} z M${r2(cx + hr * 0.85)} ${r2(hy + hr * 0.4)} q${r2(hr * 0.5)} ${r2(hr)} ${r2(hr * 0.35)} ${r2(hr * 2.2)} h${r2(-hr * 0.6)} q0 ${r2(-hr)} ${r2(-hr * 0.2)} ${r2(-hr * 1.6)} z"/>
  <path d="M${r2(cx - w * 0.5)} ${r2(y)} q${r2(w * 0.1)} ${r2(-h * 0.36)} ${r2(w * 0.5)} ${r2(-h * 0.38)} q${r2(w * 0.4)} ${r2(h * 0.02)} ${r2(w * 0.5)} ${r2(h * 0.38)} z"/>
</g>`);
  }
  // marco
  s.push(`<rect x="${r2(x + sw / 2)}" y="${r2(y - h + sw / 2)}" width="${r2(w - sw)}" height="${r2(h - sw)}" fill="none" stroke="${INK}" stroke-width="${r2(sw)}"/>`);
  return s.join('\n');
}

// Palabra con la "O" sustituida por el ventanuco. Devuelve {svg, w}
function wordWithWindow(font, word, x, y, size, tr, { oWidth = 1, sw, frameInset = 0 } = {}) {
  const i = word.indexOf('O');
  const before = word.slice(0, i), after = word.slice(i + 1);
  const cap = capHeight(font, size);
  const oAdv = font.charToGlyph('O').advanceWidth / font.unitsPerEm * size;
  const bbO = font.charToGlyph('O').getBoundingBox();
  const lsb = bbO.x1 / font.unitsPerEm * size;                      // margen izq. de la O
  const oInk = (bbO.x2 - bbO.x1) / font.unitsPerEm * size;          // tinta de la O
  const wW = oInk * oWidth;                                         // anchura del ventanuco
  const wBefore = before ? width(font, before, size, tr) + tr * size : 0;
  const parts = [];
  let cx = x;
  if (before) { parts.push(run(font, before, cx, y, size, tr, INK)); cx += wBefore; }
  const wx = cx + lsb + (oInk - wW) / 2;
  const win = windowGlyph(wx, y + frameInset, wW, cap + frameInset, sw ?? size * 0.09);
  cx += oAdv + tr * size;
  if (after) parts.push(run(font, after, cx, y, size, tr, INK));
  const total = (before ? wBefore : 0) + oAdv + tr * size + (after ? width(font, after, size, tr) : 0) - (after ? 0 : tr * size);
  return { svg: win + '\n' + parts.join('\n'), w: total };
}

// Lema: segmentos separados por puntitos dibujados
function taglineDots(font, parts, cx, y, size, tr, fill) {
  const gap = size * 1.5, dot = size * 0.09;
  const ws = parts.map((t) => width(font, t, size, tr));
  const total = ws.reduce((a, b) => a + b, 0) + gap * (parts.length - 1);
  let x = cx - total / 2; const out = [];
  parts.forEach((t, i) => {
    out.push(run(font, t, x, y, size, tr, fill));
    x += ws[i];
    if (i < parts.length - 1) { out.push(`<circle cx="${r2(x + gap / 2)}" cy="${r2(y - size * 0.33)}" r="${r2(dot)}" fill="${fill}"/>`); x += gap; }
  });
  return out.join('\n');
}
const TAG = ['VALDEPERAL', 'NOCHE DE ÁNIMAS', '1974'];
const rule = (cx, y, half, { diamond = true } = {}) => `<g stroke="${DIM}" stroke-width="1.5" fill="none">
  <path d="M${cx - half} ${y} H${cx - 16} M${cx + 16} ${y} H${cx + half}"/>
  ${diamond ? `<path d="M${cx} ${y - 6} l6 6 l-6 6 l-6 -6 z" fill="${ACCENT}" stroke="none"/>` : ''}
</g>`;

const svgOpen = (w, h, title) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${title}">\n<title>${title}</title>\n`;

// ---------- Variantes ----------
const V = {};

// A · Titling: Perpetua Titling, una línea, sobria (Resident Evil / Martha is Dead)
V.titling = ({ tagline = true } = {}) => {
  const W = 1200, H = tagline ? 420 : 330, cx = W / 2;
  const s = [svgOpen(W, H, 'The Spanish House')];
  s.push(centered(FONTS.pertiL, 'THE', cx, 96, 40, 0.6, DIM));
  const size = 128, tr = 0.09;
  const ww = wordWithWindow(FONTS.pertiB, 'HOUSE', 0, 0, size, tr, { oWidth: 0.86, sw: size * 0.1 });
  const wS = width(FONTS.pertiB, 'SPANISH', size, tr), gap = size * 0.42;
  const total = wS + gap + ww.w, x0 = cx - total / 2, y = 236;
  s.push(run(FONTS.pertiB, 'SPANISH', x0, y, size, tr, INK));
  const w2 = wordWithWindow(FONTS.pertiB, 'HOUSE', x0 + wS + gap, y, size, tr, { oWidth: 0.86, sw: size * 0.1 });
  s.push(w2.svg);
  s.push(rule(cx, 290, 300));
  if (tagline) s.push(taglineDots(FONTS.pertiL, TAG, cx, 356, 26, 0.32, DIM));
  s.push('</svg>\n');
  return s.join('\n');
};

// B · Cartel: Bodoni condensada negra, apilada (cartel de cine español de los 70).
// HOUSE se escala para justificar con SPANISH; la O es el ventanuco.
V.cartel = ({ tagline = true } = {}) => {
  const W = 900, H = tagline ? 760 : 650, cx = W / 2;
  const s = [svgOpen(W, H, 'The Spanish House')];
  const size = 236, tr = 0.012;
  const wS = width(FONTS.bodCB, 'SPANISH', size, tr);
  // THE entre dos filetes cortos
  const wT = width(FONTS.pertiL, 'THE', 38, 0.6);
  s.push(centered(FONTS.pertiL, 'THE', cx, 96, 38, 0.6, DIM));
  s.push(`<path d="M${r2(cx - wS / 2)} 83 H${r2(cx - wT / 2 - 30)} M${r2(cx + wT / 2 + 30)} 83 H${r2(cx + wS / 2)}" stroke="${DIM}" stroke-width="1.5"/>`);
  s.push(centered(FONTS.bodCB, 'SPANISH', cx, 322, size, tr, INK));
  const probe = wordWithWindow(FONTS.bodCB, 'HOUSE', 0, 0, size, tr, { oWidth: 1 });
  const sizeH = size * wS / probe.w;
  const w2 = wordWithWindow(FONTS.bodCB, 'HOUSE', cx - wS / 2, 568, sizeH, tr, { oWidth: 1, sw: sizeH * 0.085 });
  s.push(w2.svg);
  s.push(rule(cx, 622, wS / 2));
  if (tagline) s.push(taglineDots(FONTS.pertiL, TAG, cx, 696, 26, 0.32, DIM));
  s.push('</svg>\n');
  return s.join('\n');
};

// B2 · Cartel en una línea (cabeceras / README)
V.cartelWide = ({ tagline = true } = {}) => {
  const W = 1200, H = tagline ? 440 : 350, cx = W / 2;
  const s = [svgOpen(W, H, 'The Spanish House')];
  const size = 190, tr = 0.012;
  const wS = width(FONTS.bodCB, 'SPANISH', size, tr), gap = size * 0.3;
  const probe = wordWithWindow(FONTS.bodCB, 'HOUSE', 0, 0, size, tr, { oWidth: 1 });
  const total = wS + gap + probe.w, x0 = cx - total / 2, y = 262;
  const wT = width(FONTS.pertiL, 'THE', 34, 0.6);
  s.push(centered(FONTS.pertiL, 'THE', cx, 72, 34, 0.6, DIM));
  s.push(`<path d="M${r2(x0)} 60 H${r2(cx - wT / 2 - 28)} M${r2(cx + wT / 2 + 28)} 60 H${r2(x0 + total)}" stroke="${DIM}" stroke-width="1.5"/>`);
  s.push(run(FONTS.bodCB, 'SPANISH', x0, y, size, tr, INK));
  s.push(wordWithWindow(FONTS.bodCB, 'HOUSE', x0 + wS + gap, y, size, tr, { oWidth: 1, sw: size * 0.085 }).svg);
  s.push(rule(cx, 312, total / 2));
  if (tagline) s.push(taglineDots(FONTS.pertiL, TAG, cx, 386, 26, 0.32, DIM));
  s.push('</svg>\n');
  return s.join('\n');
};

// C · Didona: Bodoni Black ancha, alto contraste, una línea
V.didona = ({ tagline = true } = {}) => {
  const W = 1300, H = tagline ? 420 : 330, cx = W / 2;
  const s = [svgOpen(W, H, 'The Spanish House')];
  s.push(centered(FONTS.pertiL, 'THE', cx, 96, 40, 0.6, DIM));
  const size = 132, tr = 0.03;
  const wS = width(FONTS.bodBlk, 'SPANISH', size, tr), gap = size * 0.4;
  const probe = wordWithWindow(FONTS.bodBlk, 'HOUSE', 0, 0, size, tr, { oWidth: 0.8, sw: size * 0.13 });
  const total = wS + gap + probe.w, x0 = cx - total / 2, y = 236;
  s.push(run(FONTS.bodBlk, 'SPANISH', x0, y, size, tr, INK));
  s.push(wordWithWindow(FONTS.bodBlk, 'HOUSE', x0 + wS + gap, y, size, tr, { oWidth: 0.8, sw: size * 0.13 }).svg);
  s.push(rule(cx, 290, 320));
  if (tagline) s.push(taglineDots(FONTS.pertiL, TAG, cx, 356, 26, 0.32, DIM));
  s.push('</svg>\n');
  return s.join('\n');
};

// D · Grabado: Engravers MT (inscripcional ancha), dos líneas
V.grabado = ({ tagline = true } = {}) => {
  const W = 1100, H = tagline ? 520 : 430, cx = W / 2;
  const s = [svgOpen(W, H, 'The Spanish House')];
  s.push(centered(FONTS.pertiL, 'THE', cx, 86, 40, 0.6, DIM));
  const size = 118, tr = 0.12;
  s.push(centered(FONTS.engr, 'SPANISH', cx, 212, size, tr, INK));
  const wH = width(FONTS.engr, 'HOUSE', size, tr);
  s.push(wordWithWindow(FONTS.engr, 'HOUSE', cx - wH / 2, 356, size, tr, { oWidth: 0.82, sw: size * 0.1 }).svg);
  s.push(rule(cx, 406, 280));
  if (tagline) s.push(taglineDots(FONTS.pertiL, TAG, cx, 470, 26, 0.32, DIM));
  s.push('</svg>\n');
  return s.join('\n');
};

// Emblema cuadrado: solo el ventanuco (favicon / icono)
function mark() {
  const s = [svgOpen(512, 512, 'The Spanish House')];
  s.push(`<rect width="512" height="512" rx="96" fill="${BG}"/>`);
  s.push(windowGlyph(160, 400, 192, 288, 26));
  s.push('</svg>\n');
  return s.join('\n');
}

if (WHICH === 'sheet') {
  const files = [];
  for (const k of Object.keys(V)) { const f = path.join(OUT, `v-${k}.svg`); fs.writeFileSync(f, V[k]()); files.push([k, f]); }
  fs.writeFileSync(path.join(OUT, 'v-mark.svg'), mark());
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:${BG};display:grid;grid-template-columns:1fr 1fr;gap:24px;padding:24px;font:14px Georgia;color:${DIM}}figure{margin:0;border:1px solid #2a221c;padding:16px;text-align:center}img{max-width:100%;max-height:360px}figcaption{margin-top:8px;letter-spacing:.2em}</style>
${files.map(([k, f]) => `<figure><img src="file:///${f.replace(/\\/g, '/')}"><figcaption>${k.toUpperCase()}</figcaption></figure>`).join('')}
<figure><img src="file:///${path.join(OUT, 'v-mark.svg').replace(/\\/g, '/')}" style="max-height:200px"><figcaption>MARK</figcaption></figure>`;
  fs.writeFileSync(path.join(OUT, 'sheet.html'), html);
  console.log('sheet ok');
} else {
  if (!V[WHICH]) throw new Error('variante desconocida: ' + WHICH);
  fs.writeFileSync(path.join(OUT, 'logo.svg'), V[WHICH]({ tagline: true }));
  fs.writeFileSync(path.join(OUT, 'logo-title.svg'), V[WHICH]({ tagline: false }));
  const wide = V[WHICH + 'Wide'] || V.titling;
  fs.writeFileSync(path.join(OUT, 'logo-wide.svg'), wide({ tagline: true }));
  fs.writeFileSync(path.join(OUT, 'mark.svg'), mark());
  console.log('ok', WHICH);
}
