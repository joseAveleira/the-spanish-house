// Los papeles del despacho del abuelo, D. Eusebio Carbajo Ferrero (1908–1971), y lo que cuelga de
// sus paredes. Lienzos pintados como la carta del médico (de textures/letter.js salen el papel, la
// máquina de escribir, los sellos de caucho, los dobleces y el desgaste de la tinta), más una letra
// a mano de verdad (La Belle Aurore, OFL: public/assets/fonts/la-belle-aurore) escrita letra a
// letra: cada una algo torcida, la línea que se va, la pluma que se gasta o el grano del lápiz.
// Todo determinista (semillas fijas).
//
// API (hay que pintar DESPUÉS de `await loadStudyFonts()`)
//   await loadStudyFonts() → { type, hand }: familias CSS para ctx.font (la máquina, Courier
//       Prime, de loadLetterFonts; la mano, La Belle Aurore). Se carga una vez. No lanza nunca.
//   PAPER.<papel> = { size: [ancho, alto] en m, px: [W, H] del lienzo, back: rincón liso para el
//       dorso { u0, v0, u1, v1 } }  (bill, padron, baptism, permit, typed, note)
//   billTexture(f)          la cuenta del albañil Lisardo Gallego (1952), a pluma, papel de cuentas
//   huntLogTexture(f)       el libro de caza abierto (atlas: el pliego, la tapa de hule y los cantos: LOG)
//   padronTexture(f)        la hoja del padrón de 1950 (impresa, a máquina; «4» tachado y «3» a pluma)
//   telegramTexture(f)      el telegrama de Sor Encarnación (1952): cara arriba, dorso abajo (TELEGRAM)
//   baptismTexture(f)       el borrador a lápiz de la partida de bautismo de Amparo (1945)
//   permitTexture(f)        la guía de pertenencia de la escopeta (Guardia Civil, 1964)
//   typedSheetTexture(f)    la hoja de la máquina de escribir: «Lo que está, está.»
//   calendarTexture(f, img) el calendario de taco en el 2 de noviembre de 1974 y la esquela del
//       abuelo recortada de El Correo de Zamora, en un atlas (CAL). img: la estampa (opcional)
//   rosarioNoteTexture(f)   la nota de la abuela bajo la Virgen (lápiz, mayúsculas temblonas)
//   portraitTexture(img)    el retrato de Franco (foto real CC0), envejecido: userData.aspect
//   monteriaTexture()       tres fotos de montería pintadas, en un atlas (PHOTOS)
//   banderinTexture()       el banderín de mesa: la bandera de 1945 con el águila, en satén con
//       su fleco de oro (FLAG: las zonas del lienzo; userData: normalMap y rmMap)
import { mulberry32, valueNoise2D, fbm } from '../../lib/noise.js';
import { EN } from '../../i18n.js';
import { SERIF, canvasTexture, noiseCanvas, blobP2D, drawCover, makeCanvas } from './common.js';
import {
  loadLetterFonts, layer, inkWear, put, tracked, fitText, ringLabel, handStroke, paper,
  edgeWear, thumbprint, waxDrop, crease, typewriter, rubber, pencilStroke, glueStamp, typeFamily, SANS,
} from './letter.js';

// ---------------------------------------------------------------------------
// La letra a mano (public/assets/fonts; la web se sirve con base './')
// ---------------------------------------------------------------------------
const HAND = { family: 'La Belle Aurore', file: 'assets/fonts/la-belle-aurore/LaBelleAurore.ttf' }; // OFL
const HAND_FALLBACK = "'Segoe Print', 'Bradley Hand', 'Comic Sans MS', cursive";

let fontsP = null;
export function loadStudyFonts() {
  fontsP ||= (async () => {
    const out = { type: typeFamily(await loadLetterFonts()), hand: HAND_FALLBACK };
    if (typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return out;
    let timer;
    try {
      const face = new FontFace(HAND.family, `url(${HAND.file})`);
      const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error('tiempo agotado')), 8000); });
      await Promise.race([face.load(), late]);
      document.fonts.add(face);
      out.hand = `'${HAND.family}', ${HAND_FALLBACK}`;
    } catch (e) {
      console.warn('Despacho: no se pudo cargar la letra a mano', e?.message ?? e);
    } finally {
      clearTimeout(timer);
    }
    return out;
  })();
  return fontsP;
}
const handFamily = (f) => f?.hand || HAND_FALLBACK;

// ---------------------------------------------------------------------------
// Tintas
// ---------------------------------------------------------------------------
const INK = {
  pen: '#19203f', // pluma estilográfica, azul-negra (el abuelo)
  brown: '#35271a', // tinta de tintero de escuela, ya parda (el albañil)
  pencil: '#3c3c42', // lápiz blando
  print: '#1c1b20', // imprenta
  blue: '#22397a', // imprenta azul (Telégrafos)
  green: '#1c3a2a', // imprenta verde (Guardia Civil)
  violet: '#55388c', // tampón
  red: '#a3221d', // numerador
  tele: '#24221f', // teleimpresor
};

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------
const uvOf = ([x0, y0, x1, y1], W, H) => ({ u0: x0 / W, v0: 1 - y1 / H, u1: x1 / W, v1: 1 - y0 / H });
const inside = ([x0, y0, x1, y1]) => (px, py, pad = 6) => px > x0 - pad && px < x1 + pad && py > y0 - pad && py < y1 + pad;
const gray = (v, a = 1) => `rgba(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)},${a})`;

// doblez vertical: el de la carta, girado
function vcrease(x, H, px, dir, seed) {
  x.save();
  x.translate(px, 0);
  x.rotate(Math.PI / 2);
  crease(x, H, 0, dir, seed);
  x.restore();
}

// Pasa una capa de tinta al papel: la pluma se corre algo en el papel barato y pierde tinta a
// parches; el lápiz deja grano.
function inkOnto(x, c, seed, { pencil = false, alpha = 0.95, bleed = 0.3, voids = 0.12 } = {}) {
  const g = c.getContext('2d');
  g.globalAlpha = 1;
  if (pencil) inkWear(g, c.width, c.height, seed, { voids: 0, speck: 0.45, speckStrength: 0.5 });
  else inkWear(g, c.width, c.height, seed, { voids, speck: 0.12, speckStrength: 0.35 });
  if (!pencil && bleed) put(x, c, 0, 0, { cx: 0, cy: 0, alpha: alpha * bleed, blur: 1.3 });
  put(x, c, 0, 0, { cx: 0, cy: 0, alpha, blur: pencil ? 0.5 : 0.35 });
}
// lo escrito a máquina: cinta gastada (como en la carta)
function typedOnto(x, c, seed, voids = 0.35) {
  inkWear(c.getContext('2d'), c.width, c.height, seed, { voids, speck: 0.3, speckStrength: 0.55 });
  put(x, c, 0, 0, { cx: 0, cy: 0, alpha: 0.5, blur: 0.8 });
  put(x, c, 0, 0, { cx: 0, cy: 0, alpha: 0.92 });
}
// lo impreso: tinta de imprenta, algo irregular
function printOnto(x, c, seed, alpha = 0.95) {
  inkWear(c.getContext('2d'), c.width, c.height, seed, { voids: 0, speck: 0.12, speckStrength: 0.35 });
  put(x, c, 0, 0, { cx: 0, cy: 0, alpha, blur: 0.35 });
}

// línea de puntos impresa (donde se rellena)
function dotted(g, x0, x1, y, step = 5) {
  for (let px = x0; px < x1; px += step) g.fillRect(px, y, 1.6, 1.6);
}

// Manchas de humedad viejas y motas de óxido del papel (foxing)
function foxing(x, W, H, seed, n = 6, k = 1) {
  const rnd = mulberry32(seed);
  x.save();
  x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < n; i++) {
    const cx = rnd() * W, cy = rnd() * H, sp = (10 + rnd() * 30) * k;
    for (let j = 0; j < 4 + rnd() * 8; j++) {
      const px = cx + (rnd() - 0.5) * 2 * sp, py = cy + (rnd() - 0.5) * 2 * sp, r = (1 + rnd() * rnd() * 5) * k;
      const gr = x.createRadialGradient(px, py, 0, px, py, r * 2);
      gr.addColorStop(0, `rgba(150,96,48,${0.3 + rnd() * 0.3})`);
      gr.addColorStop(1, 'rgba(200,160,110,0)');
      x.fillStyle = gr;
      x.fillRect(px - r * 2, py - r * 2, r * 4, r * 4);
    }
  }
  x.restore();
}

// Borrón de tinta (la plumilla goteó) con sus salpicaduras
function blot(g, cx, cy, r, seed, color) {
  const rnd = mulberry32(seed);
  g.save();
  g.fillStyle = color;
  g.globalAlpha = 0.95;
  g.fill(blobP2D(rnd, cx, cy, r, r * 0.82, 0.3, 20));
  for (let i = 0; i < 5; i++) {
    const a = rnd() * Math.PI * 2, d = r * (1.3 + rnd() * 1.5), rr = r * (0.08 + rnd() * 0.18);
    g.beginPath();
    g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, rr, 0, Math.PI * 2);
    g.fill();
  }
  g.restore();
}

// ---------------------------------------------------------------------------
// La mano: letra a letra con la cursiva, cada una algo torcida y de su tamaño; la línea sube o
// baja; la pluma de mojar se queda sin tinta y se vuelve a mojar (dip). Los meses en números
// romanos ({XI}) van a trazos y con su raya encima y debajo, como se escribían.
// ---------------------------------------------------------------------------
const ROMAN = /(\{[IVX]+\})/;
const ROMAN_TOK = /^\{[IVX]+\}$/;

function handWriter(g, family, { size = 36, slant = 0, seed = 1, color = INK.pen, weight = 0.03, dip = 0, jitter = 1 } = {}) {
  const rnd = mulberry32(seed);
  let flow = 1;
  const setup = () => {
    g.font = `${size}px ${family}`;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillStyle = g.strokeStyle = color;
    g.lineJoin = 'round';
    g.lineCap = 'round';
  };
  setup();
  const adv = (ch) => g.measureText(ch).width;
  const romanW = (s) => [...s].reduce((a, ch) => a + size * (ch === 'I' ? 0.2 : 0.42), size * 0.2);
  const measure = (text) => {
    setup();
    let w = 0;
    for (const part of text.split(ROMAN)) {
      if (ROMAN_TOK.test(part)) w += romanW(part.slice(1, -1));
      else for (const ch of part) w += adv(ch);
    }
    return w;
  };
  function glyph(ch, x, y, a, k) {
    g.save();
    g.translate(x, y);
    if (slant) g.transform(1, 0, -slant, 1, 0, 0);
    g.rotate((rnd() - 0.5) * 0.05 * jitter);
    const s = k * (1 + (rnd() - 0.5) * 0.07 * jitter);
    g.scale(s, s);
    g.globalAlpha = a;
    g.fillText(ch, 0, 0);
    if (weight > 0) {
      g.lineWidth = size * weight;
      g.strokeText(ch, 0, 0);
    }
    g.restore();
  }
  function roman(s, x, y, a) {
    const h = size * 0.5, pen = (t) => size * 0.05 * (0.75 + 0.5 * Math.sin(Math.PI * t));
    const j = () => (rnd() - 0.5) * size * 0.03;
    g.save();
    g.translate(x, y);
    if (slant) g.transform(1, 0, -slant, 1, 0, 0);
    g.globalAlpha = a;
    let px = size * 0.08;
    for (const ch of s) {
      if (ch === 'I') {
        handStroke(g, [[px + size * 0.1 + j(), -h + j()], [px + size * 0.08 + j(), j()]], pen);
        px += size * 0.2;
      } else if (ch === 'V') {
        handStroke(g, [[px + j(), -h + j()], [px + size * 0.2 + j(), j()], [px + size * 0.4 + j(), -h + j()]], pen);
        px += size * 0.42;
      } else {
        handStroke(g, [[px + j(), -h + j()], [px + size * 0.38 + j(), j()]], pen);
        handStroke(g, [[px + size * 0.38 + j(), -h + j()], [px + j(), j()]], pen);
        px += size * 0.42;
      }
    }
    px += size * 0.03;
    handStroke(g, [[size * 0.02, -h - size * 0.1 + j()], [px, -h - size * 0.12 + j()]], pen);
    handStroke(g, [[size * 0.02, size * 0.08 + j()], [px, size * 0.06 + j()]], pen);
    g.restore();
    return romanW(s);
  }
  // Un renglón: pen = begin(x, y); pen.write('...'); pen.strike('...'); pen.x es por dónde va
  function begin(x, y, { rise = (rnd() - 0.5) * 0.014, press = 1, sizeK = 1 } = {}) {
    setup();
    const ph = rnd() * 6, x0 = x;
    let px = x;
    const yAt = (p) => y - (p - x0) * rise + Math.sin((p - x0) * 0.012 + ph) * size * 0.03 * jitter;
    const pen = {
      get x() { return px; },
      yAt,
      write(text, o = {}) {
        const k = o.sizeK ?? sizeK, pr = o.press ?? press;
        g.fillStyle = g.strokeStyle = o.color ?? color;
        for (const part of text.split(ROMAN)) {
          if (ROMAN_TOK.test(part)) { px += roman(part.slice(1, -1), px, yAt(px), Math.min(1, 0.95 * pr)); continue; }
          for (const ch of part) {
            const w = adv(ch) * k;
            if (ch !== ' ') {
              if (dip) { flow -= dip * (0.5 + rnd()); if (flow < 0.5) flow = 1; }
              glyph(ch, px, yAt(px), Math.min(1, (0.86 + rnd() * 0.14) * flow * pr), k);
            }
            px += w * (1 + (rnd() - 0.5) * 0.05 * jitter);
          }
        }
        g.globalAlpha = 1;
        return pen;
      },
      // tachado (a pluma o a lápiz) de lo que se escribe ahora
      strike(text, o = {}) {
        const a = px;
        pen.write(text, o);
        const b = px, y1 = yAt(a) - size * 0.2, y2 = yAt(b) - size * 0.23;
        g.globalAlpha = 1;
        handStroke(g, [[a - 3, y1], [(a + b) / 2, (y1 + y2) / 2 + (rnd() - 0.5) * 3], [b + 3, y2]], () => size * 0.055);
        if (o.twice) handStroke(g, [[a, y1 + size * 0.09], [b + 2, y2 + size * 0.06]], () => size * 0.045);
        return pen;
      },
      gap(w) { px += w; return pen; },
    };
    return pen;
  }
  // corta un texto en renglones de ancho máximo (el primero puede ser otro)
  function wrap(text, maxW, firstW = maxW) {
    const lines = [];
    let cur = '';
    for (const w of text.split(' ')) {
      const t = cur ? cur + ' ' + w : w;
      if (cur && measure(t) > (lines.length ? maxW : firstW)) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  return { begin, measure, wrap, size, setup, rnd };
}

// Rúbrica: la firma española de siempre, con su lazo por debajo (puntos relativos a la caja w×h)
function rubrica(g, x, y, w, h, seed, color, width = 2.6) {
  const rnd = mulberry32(seed);
  const P = (u, v) => [x + u * w + (rnd() - 0.5) * 2, y + v * h + (rnd() - 0.5) * 2];
  const pts = [P(0.0, 0.1), P(0.3, 0.0), P(0.75, 0.05), P(1.0, 0.3), P(0.85, 0.75), P(0.45, 0.95), P(0.08, 0.8), P(0.25, 0.45), P(0.7, 0.4), P(1.05, 0.55)];
  g.save();
  g.strokeStyle = color;
  handStroke(g, pts, (t, dx, dy) => width * (0.5 + 0.6 * Math.max(0, dy) + 0.15 * Math.abs(dx)) * Math.min(1, t * 12, (1 - t) * 8 + 0.2), 0.7);
  g.restore();
}

// Sello de caucho redondo: anillo de texto (arriba / abajo) y el centro
function roundRubber(x, cx, cy, seed, top, bottom, center, { r = 86, color = INK.violet, rot = 0.15, alpha = 0.8, sub = '' } = {}) {
  const S = Math.ceil(r * 2 + 16);
  rubber(x, S, S, (g) => {
    const c = S / 2;
    g.lineWidth = 3;
    g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 1.3;
    g.beginPath(); g.arc(c, c, r - 6, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c, c, r * 0.62, 0, Math.PI * 2); g.stroke();
    ringLabel(g, c, c, r * 0.8, top, bottom, r * 0.16);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold ${Math.round(r * 0.17)}px ${SANS}`;
    fitText(g, center, c, c - (sub ? r * 0.1 : 0), r * 1.05);
    if (sub) { g.font = `bold ${Math.round(r * 0.14)}px ${SANS}`; fitText(g, sub, c, c + r * 0.16, r * 1.0); }
  }, { cx, cy, rot, color, seed, voids: 0.85, alpha });
}

// ---------------------------------------------------------------------------
// 1. LA CUENTA DEL ALBAÑIL (1952): media cuartilla de papel de cuentas (renglones, margen y las
//    columnas de pesetas y céntimos), a pluma de mojar con tinta parda; el timbre móvil con la
//    firma encima; el agujero del pincho de las facturas y la huella de un pulgar con yeso.
// ---------------------------------------------------------------------------
const BILL = { px: [768, 1024], size: [0.155, 0.2067], back: [130, 940, 230, 1000] };

export function billTexture(fonts) {
  const [W, H] = BILL.px;
  const [c, x] = layer(W, H);
  paper(x, W, H, 901, '#e7dfca', { fibers: 280, specks: 70, avoid: inside(BILL.back) });
  // rayado
  const top = 156, gap = 46, ptas = [612, 700], cts = [708, 760];
  const [rc, r] = layer(W, H);
  r.strokeStyle = 'rgba(70,110,180,0.55)';
  r.lineWidth = 1.6;
  for (let y = top; y < 930; y += gap) { r.beginPath(); r.moveTo(0, y); r.lineTo(W, y); r.stroke(); }
  r.strokeStyle = 'rgba(200,62,62,0.6)';
  r.lineWidth = 1.8;
  for (const xx of [86, 91, ptas[0] - 4, ptas[0], cts[0] - 2]) { r.beginPath(); r.moveTo(xx, 0); r.lineTo(xx, 930); r.stroke(); }
  printOnto(x, rc, 903, 0.9);

  const L = (k) => top + gap * k - 6; // línea base del renglón k

  // a pluma
  const [hc, h] = layer(W, H);
  const hw = handWriter(h, handFamily(fonts), { size: 37, slant: -0.1, seed: 905, color: INK.brown, weight: 0.05, dip: 0.016, jitter: 1.3 });
  const X = 102, AMT = ptas[0] - 16;
  hw.begin(ptas[0] + 14, L(-1) + 8, { sizeK: 0.8 }).write('Ptas.');
  hw.begin(cts[0] + 6, L(-1) + 8, { sizeK: 0.8 }).write('Cts.');
  hw.begin(X, L(0)).write('CUENTA que presenta Lisardo Gallego,');
  hw.begin(X, L(1)).write('albañil, a D. Eusebio Carbajo:');
  const items = [
    ['Por quitar el cerrojo de fuera y la trampilla de la puerta del fondo', '4', '00'],
    ['Por tabicar el hueco a panderete: ladrillo, yeso, oficial y peón', '78', '00'],
    ['Por enlucir y blanquear, igualándolo con lo viejo', '9', '50'],
  ];
  const amount = (p, ct, y) => {
    hw.begin(ptas[1] - 10 - hw.measure(p), y).write(p);
    hw.begin(cts[0] + 8, y).write(ct);
  };
  const dots = (x0, x1, y) => {
    h.save();
    for (let px = x0; px < x1; px += 11) {
      h.globalAlpha = 0.75 + hw.rnd() * 0.25;
      h.beginPath();
      h.ellipse(px + (hw.rnd() - 0.5) * 2, y - 3 + (hw.rnd() - 0.5) * 2, 1.9, 1.5, hw.rnd(), 0, Math.PI * 2);
      h.fill();
    }
    h.restore();
  };
  let k = 3;
  for (const [text, p, ct] of items) {
    const lines = hw.wrap(text, W - X - 40, W - X - 20);
    // el último renglón deja sitio a los puntos y a la cantidad
    let last = lines[lines.length - 1];
    while (hw.measure(last) > AMT - X - 70 && last.includes(' ')) {
      const i = last.lastIndexOf(' ');
      lines[lines.length - 1] = last.slice(0, i);
      lines.push(last.slice(i + 1));
      last = lines[lines.length - 1];
    }
    lines.forEach((ln, i) => {
      const pen = hw.begin(X + (i ? 22 : 0), L(k)).write(ln);
      if (i === lines.length - 1) { dots(pen.x + 12, AMT, L(k)); amount(p, ct, L(k)); }
      k++;
    });
  }
  // la raya de la suma y la suma
  h.globalAlpha = 1;
  handStroke(h, [[ptas[0] + 8, L(k) - gap * 0.66], [cts[1] - 6, L(k) - gap * 0.7]], () => 2.4);
  const sum = hw.begin(X + 160, L(k)).write('Suma');
  dots(sum.x + 12, AMT, L(k));
  amount('91', '50', L(k));
  hw.begin(X + 160, L(k + 1) - 4, { sizeK: 0.85 }).write('(noventa y una pesetas con cincuenta)');
  k += 3;
  hw.begin(X, L(k)).write('Recibí.');
  hw.begin(X, L(k + 1)).write('Valdeperal, 3 de noviembre de 1952.');
  // firma: «L. Gallego» y su rúbrica, cruzando el timbre
  const sig = handWriter(h, handFamily(fonts), { size: 50, slant: -0.05, seed: 906, color: INK.brown, weight: 0.06, jitter: 1.4 });
  const sp = sig.begin(400, L(k + 3) - 2, { rise: 0.03 }).write('L. Gallego');
  rubrica(h, 390, L(k + 3) + 6, sp.x - 380, 46, 907, INK.brown, 3);
  // un borrón (la plumilla cargada)
  blot(h, AMT - 30, L(5) - 20, 5.5, 908, INK.brown);
  // el timbre móvil, pegado bajo la firma (la firma, encima, lo inutiliza)
  glueStamp(x, fiscalStamp(904), 522, L(k + 3) - 22, -0.05);
  inkOnto(x, hc, 909, { bleed: 0.35, voids: 0.18 });

  // el agujero del pincho donde se clavaban las facturas, con su cerco de óxido
  spikeHole(x, W / 2 + 40, 70, 910);
  // el pulgar del albañil, con polvo de yeso y mortero
  thumbprint(x, 668, 872, 26, 34, 0.5, 911, 0.2, '#6c665a');
  thumbprint(x, 40, 520, 20, 28, 2.6, 912, 0.08, '#6c665a');
  foxing(x, W, H, 913, 5, 0.9);
  crease(x, W, H / 2, 1, 914);
  edgeWear(x, W, H, { k: 0.75, band: 44 });
  return canvasTexture(c, { aniso: 16 });
}

// Timbre móvil del Estado (0,25 ptas.), dentado y en verde; se pinta al doble
function fiscalStamp(seed) {
  const w = 220, h = 272, ink = '#35553b';
  const [pc, pg] = layer(w, h);
  pg.fillStyle = '#f1ede0';
  pg.fillRect(0, 0, w, h);
  pg.save();
  pg.globalCompositeOperation = 'destination-out';
  const hole = (px, py) => { pg.beginPath(); pg.arc(px, py, 4.6, 0, Math.PI * 2); pg.fill(); };
  for (let px = 7; px < w; px += 14) { hole(px, 0); hole(px, h); }
  for (let py = 7; py < h; py += 14) { hole(0, py); hole(w, py); }
  pg.restore();
  const [c, g] = layer(w, h);
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = 3;
  g.strokeRect(16, 16, w - 32, h - 32);
  g.lineWidth = 1.2;
  g.strokeRect(22, 22, w - 44, h - 44);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = `bold 27px ${SERIF}`;
  tracked(g, 'TIMBRE', w / 2, 58, 3);
  g.font = `bold 15px ${SERIF}`;
  tracked(g, 'DEL ESTADO', w / 2, 78, 2);
  // óvalo de líneas finas (guilloché sencillo) con el valor en blanco
  const cx = w / 2, cy = h / 2 + 10;
  g.lineWidth = 0.9;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
      const rr = 1 + 0.06 * Math.sin(a * 9 + i * 0.5);
      const px = cx + Math.cos(a) * (40 + i * 1.1) * rr, py = cy + Math.sin(a) * (50 + i * 1.1) * rr;
      if (a) g.lineTo(px, py); else g.moveTo(px, py);
    }
    g.stroke();
  }
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.ellipse(cx, cy, 38, 46, 0, 0, Math.PI * 2); g.fill();
  g.restore();
  g.font = `bold 40px ${SERIF}`;
  g.fillText('0,25', cx, cy + 6);
  g.font = `bold 15px ${SERIF}`;
  g.fillText('PTAS.', cx, cy + 28);
  g.font = `bold 22px ${SERIF}`;
  tracked(g, 'MÓVIL', w / 2, h - 30, 4);
  inkWear(g, w, h, seed, { voids: 0.2, speck: 0.15, speckStrength: 0.4 });
  pg.drawImage(c, 0, 0);
  return pc;
}

// Agujero del pincho de las facturas: el papel rasgado alrededor y un cerco de óxido
function spikeHole(x, cx, cy, seed) {
  const rnd = mulberry32(seed);
  x.save();
  x.globalCompositeOperation = 'multiply';
  const g1 = x.createRadialGradient(cx, cy, 2, cx, cy, 30);
  g1.addColorStop(0, 'rgba(120,64,26,0.6)');
  g1.addColorStop(0.45, 'rgba(160,104,56,0.28)');
  g1.addColorStop(1, 'rgba(210,170,120,0)');
  x.fillStyle = g1;
  x.fillRect(cx - 32, cy - 32, 64, 64);
  x.globalCompositeOperation = 'source-over';
  x.fillStyle = 'rgba(232,224,204,0.9)'; // el papel levantado alrededor
  x.fill(blobP2D(rnd, cx + 1, cy + 1, 8.5, 7.5, 0.5, 14));
  x.fillStyle = '#22180f';
  x.fill(blobP2D(rnd, cx, cy, 5.5, 5, 0.45, 12));
  x.restore();
}

// ---------------------------------------------------------------------------
// 2. EL LIBRO DE CAZA: una libreta de hule negro abierta por el pliego de 1952–53. Atlas
//    1024×1024: el pliego (dos páginas de 12 × 17,5 cm) arriba; abajo, la tapa de hule y los cantos.
// ---------------------------------------------------------------------------
const LOG_PX = 1024, LOG_SH = 746, LOG_PW = 512;
const LOG_RULE = { top: 104, gap: 37, margin: 50 };
export const LOG = {
  px: [LOG_PX, LOG_PX],
  page: [0.12, 0.175], // cada página (ancho, alto) en m
  spread: uvOf([0, 0, 1024, LOG_SH], LOG_PX, LOG_PX),
  cover: uvOf([0, 752, 508, 1024], LOG_PX, LOG_PX),
  edges: uvOf([516, 752, 1024, 872], LOG_PX, LOG_PX),
};

const LOG_LEFT = [
  '6-{I}-52. Reyes. Montería en la Culebra. 2 jabalíes. 5 cart.',
  '17-{II}-52. Al reclamo. El macho no canta: la del fondo llora toda la mañana.',
  '2-{III}-52. Al reclamo. 3 machos. 4 cart.',
  '12-{X}-52. El Teso, con el guarda. 9 perdices, 2 liebres. 31 cart.',
  '19-{X}-52. Las Navas. 1 zorro. 3 cart.',
  '26-{X}-52. A Zamora, a las monjas. No hubo caza.',
];
const LOG_RIGHT = [
  ['2-{XI}-52. Alimañas: 1. No fué menester cartucho.', { press: 1.12, blot: true }],
  ['3-{XI}-52. Lisardo. Yeso.'],
  ['23-{XI}-52. Montería en la Culebra. 2 jabalíes. 7 cart.'],
  ['2-{XI}-53. Rosario reza en el pasillo. Se lo he prohibido.', { skip: 2 }],
];

export function huntLogTexture(fonts) {
  const W = LOG_PX, SH = LOG_SH, PW = LOG_PW, R = LOG_RULE;
  const [c, x] = layer(W, W);
  // --- las dos páginas: papel amarillento, renglones, el margen rojo y el número de página
  for (let p = 0; p < 2; p++) {
    const [pc, pg] = layer(PW, SH);
    paper(pg, PW, SH, 921 + p, '#e2d6ba', { fibers: 220, specks: 46 });
    pg.save();
    pg.globalCompositeOperation = 'multiply';
    pg.strokeStyle = 'rgba(104,128,172,0.45)';
    pg.lineWidth = 1.5;
    for (let y = R.top; y < SH - 16; y += R.gap) { pg.beginPath(); pg.moveTo(0, y); pg.lineTo(PW, y); pg.stroke(); }
    pg.strokeStyle = 'rgba(196,72,68,0.55)';
    pg.lineWidth = 1.6;
    pg.beginPath(); pg.moveTo(R.margin, 0); pg.lineTo(R.margin, SH); pg.stroke();
    pg.fillStyle = INK.print;
    pg.globalAlpha = 0.8;
    pg.font = `16px ${SERIF}`;
    pg.textAlign = p ? 'right' : 'left';
    pg.fillText(p ? '35' : '34', p ? PW - 20 : 20, 44);
    pg.restore();
    edgeWear(pg, PW, SH, { k: 0.8, band: 50, tint: [226, 206, 168] });
    x.drawImage(pc, p * PW, 0);
  }
  // --- lo escrito, a pluma estilográfica
  const [hc, h] = layer(W, SH);
  const hw = handWriter(h, handFamily(fonts), { size: 34, slant: 0.03, seed: 925, color: INK.pen, weight: 0.045 });
  const head = hw.begin(PW / 2 - 40, 56, { rise: 0.01 }).write('1952');
  h.globalAlpha = 1;
  handStroke(h, [[PW / 2 - 46, 63], [head.x + 6, 61]], () => 2.2);
  const page = (x0, entries) => {
    let row = 0;
    for (const e of entries) {
      const [text, o = {}] = Array.isArray(e) ? e : [e];
      row += o.skip || 0;
      const colW = PW - R.margin - 34;
      hw.wrap(text, colW - 20, colW).forEach((ln, i, all) => {
        const y = R.top + R.gap * row - 6;
        const pen = hw.begin(x0 + R.margin + 10 + (i ? 20 : 0), y, { press: o.press ?? 1 }).write(ln);
        if (o.blot && i === all.length - 1) { // apretó la pluma: un borrón que escurre
          blot(h, pen.x + 24, y - 7, 9, 926, INK.pen);
          handStroke(h, [[pen.x + 24, y - 2], [pen.x + 26, y + 7], [pen.x + 25, y + 13]], (t) => 5 * (1 - t) + 1.5);
        }
        row++;
      });
    }
  };
  page(0, LOG_LEFT);
  page(PW, LOG_RIGHT);
  inkOnto(x, hc, 927, { bleed: 0.25, voids: 0.1 });
  // --- la sombra del lomo y el uso
  x.save();
  x.globalCompositeOperation = 'multiply';
  const gs = x.createLinearGradient(PW - 64, 0, PW + 64, 0);
  gs.addColorStop(0, 'rgba(255,255,255,0)');
  gs.addColorStop(0.4, 'rgba(196,178,148,1)');
  gs.addColorStop(0.5, 'rgba(120,98,70,1)');
  gs.addColorStop(0.6, 'rgba(196,178,148,1)');
  gs.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gs;
  x.fillRect(PW - 64, 0, 128, SH);
  x.restore();
  foxing(x, W, SH, 928, 7, 1);
  waxDrop(x, 880, 652, 7, 929);
  thumbprint(x, 986, 690, 24, 30, 0.4, 930, 0.2, '#3a3027'); // dedos con grasa de la escopeta
  thumbprint(x, 30, 700, 22, 28, -0.6, 931, 0.12, '#3a3027');

  // --- la tapa de hule negro (y su vuelta, que asoma alrededor de las páginas)
  const [cc, cg] = layer(508, 272);
  cg.fillStyle = '#161414';
  cg.fillRect(0, 0, 508, 272);
  cg.globalCompositeOperation = 'screen';
  cg.drawImage(noiseCanvas(127, 68, { sx: 40, sy: 22, seed: 932, lo: 0, hi: 0.16 }), 0, 0, 508, 272);
  const rnd = mulberry32(933);
  for (let i = 0; i < 40; i++) { // rozaduras: el hule gastado deja ver la tela gris
    cg.strokeStyle = `rgba(120,112,100,${0.08 + rnd() * 0.18})`;
    cg.lineWidth = 0.6 + rnd() * 1.6;
    const px = rnd() * 508, py = rnd() * 272, a = rnd() * Math.PI;
    cg.beginPath(); cg.moveTo(px, py); cg.lineTo(px + Math.cos(a) * (4 + rnd() * 24), py + Math.sin(a) * (4 + rnd() * 24)); cg.stroke();
  }
  cg.globalCompositeOperation = 'source-over';
  x.drawImage(cc, 0, 752);
  // --- los cantos del bloque de hojas: rayitas finas (las hojas) y suciedad
  const [ec, eg] = layer(508, 120);
  eg.fillStyle = '#d6c8a8';
  eg.fillRect(0, 0, 508, 120);
  for (let y = 0; y < 120; y += 2) {
    eg.fillStyle = `rgba(118,96,66,${0.12 + rnd() * 0.22})`;
    eg.fillRect(0, y, 508, 1);
  }
  eg.globalCompositeOperation = 'multiply';
  eg.drawImage(noiseCanvas(64, 16, { sx: 8, sy: 2, seed: 934, lo: 0.78, hi: 1, tint: [1, 0.95, 0.86] }), 0, 0, 508, 120);
  x.drawImage(ec, 516, 752);
  return canvasTexture(c, { aniso: 16 });
}

// ---------------------------------------------------------------------------
// 3. LA HOJA DEL PADRÓN (1950): impreso, relleno a máquina por el secretario; el cuarto renglón
//    tecleado y tachado con equis encima (se lee a medias lo que había), y el total de personas,
//    «4», tachado a pluma por el alcalde, que firma: «3».
// ---------------------------------------------------------------------------
const PADRON = { px: [1024, 744], size: [0.22, 0.16], back: [14, 8, 120, 36] };

export function padronTexture(fonts) {
  const [W, H] = PADRON.px;
  const [c, x] = layer(W, H);
  paper(x, W, H, 941, '#e9e1ca', { fibers: 300, specks: 46, avoid: inside(PADRON.back) });
  // --- el impreso
  const [pc, p] = layer(W, H);
  p.fillStyle = p.strokeStyle = INK.print;
  p.textAlign = 'center';
  p.font = `bold 31px ${SERIF}`;
  tracked(p, 'PADRÓN MUNICIPAL DE HABITANTES', W / 2, 64, 2.4);
  p.font = `italic 19px ${SERIF}`;
  p.fillText('referido al 31 de diciembre de 1950', W / 2, 92);
  p.textAlign = 'left';
  p.font = `18px ${SERIF}`;
  const label = (t, px, py, x1) => { p.fillText(t, px, py); dotted(p, px + p.measureText(t).width + 6, x1, py + 2); };
  label('Provincia de', 40, 140, 380);
  label('Ayuntamiento de', 40, 172, 380);
  label('Distrito', 40, 204, 170);
  label('Sección', 186, 204, 300);
  label('Calle o plaza', 420, 172, 690);
  label('Número', 420, 204, 560);
  p.lineWidth = 2;
  p.strokeRect(830, 114, 162, 66);
  p.font = `bold 15px ${SERIF}`;
  p.fillText('HOJA N.º', 842, 134);
  // la tabla
  const T0 = 226, TH = 60, RH = 46, ROWS = 5, cols = [30, 80, 420, 650, 720, 994];
  p.lineWidth = 2;
  p.strokeRect(cols[0], T0, cols[5] - cols[0], TH + RH * ROWS);
  p.lineWidth = 1.2;
  for (const cx of cols.slice(1, -1)) { p.beginPath(); p.moveTo(cx, T0); p.lineTo(cx, T0 + TH + RH * ROWS); p.stroke(); }
  p.beginPath(); p.moveTo(cols[0], T0 + TH); p.lineTo(cols[5], T0 + TH); p.stroke();
  p.lineWidth = 0.7;
  for (let r = 1; r < ROWS; r++) { p.beginPath(); p.moveTo(cols[0], T0 + TH + RH * r); p.lineTo(cols[5], T0 + TH + RH * r); p.stroke(); }
  p.textAlign = 'center';
  p.font = `bold 14px ${SERIF}`;
  const heads = [['N.º de', 'orden'], ['NOMBRE Y APELLIDOS'], ['Parentesco con el', 'cabeza de familia'], ['Edad'], ['Profesión u oficio']];
  heads.forEach((hd, i) => {
    const cx = (cols[i] + cols[i + 1]) / 2;
    hd.forEach((t, j) => p.fillText(t, cx, T0 + TH / 2 + 5 + (j - (hd.length - 1) / 2) * 17));
  });
  p.textAlign = 'left';
  p.font = `18px ${SERIF}`;
  p.fillText('Total de personas inscritas en esta hoja:', 40, 600);
  p.fillText('El Alcalde,', 700, 676);
  p.font = `italic 11.5px ${SERIF}`;
  p.fillText('Se inscribirán en esta hoja todas las personas, presentes o ausentes, que residan habitualmente en el domicilio. La falsedad u omisión será sancionada conforme a la Ley.', 40, 730);
  printOnto(x, pc, 942);
  // --- a máquina (el secretario)
  const P = 12.5, at = (px) => Math.round(px / P);
  const [tc, t] = layer(W, H);
  const tw = typewriter(t, typeFamily(fonts), { x0: 0, pitch: P, seed: 943 });
  tw.type('ZAMORA', at(166), 140);
  tw.type('VALDEPERAL', at(196), 172);
  tw.type('1.º', at(112), 204);
  tw.type('1.ª', at(258), 204);
  tw.type('del Pozo', at(560), 172);
  tw.type('9', at(500), 204);
  tw.type('37', at(898), 166);
  const rows = [
    ['1', 'Carbajo Ferrero, Eusebio', 'cabeza de familia', '42', 'labrador propietario'],
    ['2', 'Alonso Prieto, Rosario', 'esposa', '38', 'sus labores'],
    ['3', 'Carbajo Alonso, Teresa', 'hija', '18', 'sus labores'],
    ['[4]', '[Alonso Prieto, Amparo]', '[hija]', '[5]', ''],
  ];
  rows.forEach((row, r) => {
    const y = T0 + TH + RH * r + 30;
    [50, 92, 432, 668, 732].forEach((px, i) => { if (row[i]) tw.type(row[i], at(px), y); });
  });
  const totalCol = at(432);
  tw.type('4', totalCol, 600);
  tw.type('Valdeperal, a 31 de diciembre de 1950', at(500), 644);
  typedOnto(x, tc, 944);
  // --- el alcalde, a pluma: el 4 tachado, el 3, y su firma
  const [hc, h] = layer(W, H);
  const fx = tw.cellX(totalCol);
  h.strokeStyle = h.fillStyle = INK.pen;
  handStroke(h, [[fx - 11, 607], [fx + 12, 579]], () => 2.6); // una raya: el 4 se sigue leyendo debajo
  const hw = handWriter(h, handFamily(fonts), { size: 44, seed: 945, color: INK.pen, weight: 0.05 });
  hw.begin(fx + 26, 604).write('3', { press: 1.1 });
  const sg = handWriter(h, handFamily(fonts), { size: 46, slant: 0.05, seed: 946, color: INK.pen, weight: 0.055 });
  const sp = sg.begin(716, 704, { rise: 0.04 }).write('E. Carbajo');
  rubrica(h, 708, 708, sp.x - 700, 16, 947, INK.pen, 2.8);
  inkOnto(x, hc, 948);
  // --- el sello de la alcaldía, en violeta
  roundRubber(x, 560, 676, 949, 'AYUNTAMIENTO DE VALDEPERAL', 'ZAMORA', 'ALCALDÍA', { r: 64, rot: -0.2 });
  // --- uso: doblado en cuatro, manoseado
  crease(x, W, H / 2, -1, 950);
  vcrease(x, H, W / 2, 1, 951);
  foxing(x, W, H, 952, 6, 1);
  thumbprint(x, 990, 700, 26, 32, 0.6, 953, 0.14);
  edgeWear(x, W, H, { k: 0.7, band: 40 });
  return canvasTexture(c, { aniso: 16 });
}

// ---------------------------------------------------------------------------
// 4. EL TELEGRAMA (28-X-1952): impreso de Telégrafos con las tiras del teleimpresor pegadas.
//    Lienzo 1024×1024: la cara arriba (1024×716) y, abajo, el dorso (1024×308, aplastado: se
//    estira al pegarlo en la hoja). Al doblarlo por la mitad, por fuera queda la mitad izquierda
//    del dorso (como se ve desde detrás): «TELEGRAMA» y el destinatario a lápiz.
// ---------------------------------------------------------------------------
export const TELEGRAM = {
  px: [1024, 1024], size: [0.215, 0.15],
  front: uvOf([0, 0, 1024, 716], 1024, 1024),
  back: uvOf([0, 718, 1024, 1024], 1024, 1024),
};

export function telegramTexture(fonts) {
  const W = 1024, FH = 716, BH = 306;
  const [c, x] = layer(W, W);
  // --- la cara
  const [fc, f] = layer(W, FH);
  paper(f, W, FH, 961, '#eadfc0', { fibers: 260, specks: 40 });
  const [pc, p] = layer(W, FH);
  p.fillStyle = p.strokeStyle = INK.blue;
  telegraphEmblem(p, 92, 70, 1);
  p.textAlign = 'center';
  p.font = `bold 46px ${SERIF}`;
  tracked(p, 'TELÉGRAFOS', W / 2 - 20, 72, 9);
  p.font = `italic 16px ${SERIF}`;
  p.fillText('Dirección General de Correos y Telecomunicación', W / 2 - 20, 98);
  p.lineWidth = 2.2;
  p.strokeRect(808, 34, 180, 54);
  p.font = `bold 25px ${SERIF}`;
  tracked(p, 'TELEGRAMA', 898, 70, 1.5);
  // casillas del preámbulo
  const boxes = [['CLASE', 40, 150], ['NÚMERO', 190, 300], ['PALABRAS', 490, 150], ['DÍA', 640, 110], ['HORA', 750, 120], ['', 870, 120]];
  p.lineWidth = 1.3;
  p.font = `bold 12px ${SERIF}`;
  for (const [t, bx, bw] of boxes) { p.strokeRect(bx, 120, bw, 58); p.fillText(t, bx + bw / 2, 134); }
  p.textAlign = 'left';
  p.font = `italic 17px ${SERIF}`;
  p.fillText('Origen', 44, 214);
  p.fillText('Destinatario', 44, 262);
  p.fillText('Texto', 44, 312);
  p.lineWidth = 0.9;
  for (const y of [222, 270, 372, 432, 492, 552]) { p.beginPath(); p.moveTo(150, y); p.lineTo(984, y); p.stroke(); }
  p.font = `italic 11.5px ${SERIF}`;
  p.fillText('Las reclamaciones se presentarán acompañadas de este telegrama. La Administración no responde de los retrasos ni de las alteraciones del texto.', 44, 690);
  printOnto(f, pc, 962);
  // las tiras del teleimpresor
  const tape = typeFamily(fonts);
  // el preámbulo, a lápiz por el telegrafista, en sus casillas
  const [lc, l] = layer(W, FH);
  const clerk = handWriter(l, handFamily(fonts), { size: 34, seed: 963, color: INK.pencil, weight: 0.03 });
  for (const [t, bx] of [['Ord.', 82], ['412', 316], ['16', 548], ['28', 676], ['11,40', 778]]) clerk.begin(bx, 166).write(t);
  inkOnto(f, lc, 964, { pencil: true });
  pasteTape(f, tape, 'ZAMORA', 170, 212, 965, -0.006);
  pasteTape(f, tape, 'CARBAJO VALDEPERAL', 170, 260, 966, 0.004);
  pasteTape(f, tape, EN ? 'WITHOUT BIRTH CERTIFICATE OR REGISTRATION' : 'SIN PARTIDA NI INSCRIPCION NO PUEDE', 170, 362, 967, -0.008);
  pasteTape(f, tape, EN ? 'CANNOT BE ADMITTED STOP DO NOT INSIST STOP' : 'ADMITIRSE STOP NO INSISTA STOP', 176, 422, 968, 0.005);
  pasteTape(f, tape, EN ? 'WE WILL PRAY FOR YOU = SISTER ENCARNACION' : 'REZAREMOS POR USTEDES = SOR ENCARNACION', 168, 482, 969, -0.003);
  // el matasellos de la oficina que lo entregó
  roundRubber(f, 830, 600, 970, 'TELÉGRAFOS', 'VALDEPERAL', '28 OCT 52', { r: 62, color: '#23212a', rot: 0.25, alpha: 0.75 });
  foxing(f, W, FH, 971, 5, 1);
  crease(f, W, FH * 0.5, 1, 972); // el doblez del cartero (en dos, a lo ancho: vcrease abajo)
  vcrease(f, FH, W / 2, -1, 973);
  edgeWear(f, W, FH, { k: 0.7, band: 40 });
  x.drawImage(fc, 0, 0);
  // --- el dorso (aplastado a 308 px de alto)
  const [bc, b] = layer(W, FH);
  paper(b, W, FH, 974, '#e6dbbd', { fibers: 200, specks: 30 });
  b.fillStyle = INK.blue;
  b.globalAlpha = 0.9;
  b.textAlign = 'center';
  b.font = `bold 40px ${SERIF}`;
  tracked(b, 'TELEGRAMA', W / 4, 250, 8);
  b.font = `italic 16px ${SERIF}`;
  b.fillText('Servicio oficial de Telégrafos', W / 4, 280);
  b.globalAlpha = 1;
  const [nc, ng] = layer(W, FH);
  const hw = handWriter(ng, handFamily(fonts), { size: 38, seed: 975, color: INK.pencil, weight: 0.02 });
  hw.begin(70, 420).write('Sr. D. Eusebio Carbajo');
  hw.begin(150, 480).write('Valdeperal');
  inkOnto(b, nc, 976, { pencil: true });
  vcrease(b, FH, W / 2, 1, 977);
  edgeWear(b, W, FH, { k: 0.7, band: 40 });
  x.drawImage(bc, 0, 718, W, BH);
  return canvasTexture(c, { aniso: 16 });
}

// Emblema genérico de Telégrafos: un círculo con rayos y alas (nada real)
function telegraphEmblem(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineWidth = 2.4;
  g.beginPath(); g.arc(0, 0, 24, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 1.2;
  g.beginPath(); g.arc(0, 0, 19, 0, Math.PI * 2); g.stroke();
  for (const sd of [-1, 1]) { // alas
    for (let i = 0; i < 4; i++) {
      g.beginPath();
      g.ellipse(sd * (34 + i * 7), -4 - i * 3, 11 - i, 3.2, sd * (0.5 + i * 0.12), 0, Math.PI * 2);
      g.fill();
    }
  }
  // rayo en zigzag
  g.beginPath();
  g.moveTo(-6, -15); g.lineTo(5, -3); g.lineTo(-2, -1); g.lineTo(7, 15); g.lineTo(-5, 2); g.lineTo(2, 0); g.closePath();
  g.fill();
  g.restore();
}

// Tira del teleimpresor: papel engomado, mayúsculas de la máquina, pegada algo torcida
function pasteTape(x, family, text, px, py, seed, rot = 0, k = 1) {
  const pitch = 15.6 * k, h = Math.round(30 * k), w = Math.ceil(text.length * pitch + 24 * k);
  const [c, g] = layer(w + 8, h + 8);
  g.fillStyle = '#f4f0e4';
  g.fillRect(4, 4, w, h);
  const [tc, t] = layer(w + 8, h + 8);
  const tw = typewriter(t, family, { x0: 4 + 12 * k, pitch, seed });
  t.fillStyle = t.strokeStyle = INK.tele;
  tw.type(text, 0, 4 + h * 0.74);
  inkWear(t, w + 8, h + 8, seed + 1, { voids: 0.5, speck: 0.35, speckStrength: 0.6 });
  g.drawImage(tc, 0, 0);
  // la goma se transparenta en los bordes
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(222,208,170,0.5)';
  g.fillRect(4, 4, w, 2);
  g.fillRect(4, h + 2, w, 2);
  x.save();
  x.translate(px, py - h * 0.5);
  x.rotate(rot);
  x.globalCompositeOperation = 'multiply';
  x.globalAlpha = 0.3;
  x.filter = 'blur(1.4px)';
  x.drawImage(c, 1, 2);
  x.filter = 'none';
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'source-over';
  x.drawImage(c, 0, 0);
  x.restore();
}

// ---------------------------------------------------------------------------
// 5. EL BORRADOR DE LA PARTIDA DE BAUTISMO (1945): cuartilla suelta, a lápiz, como en el libro
//    de la parroquia (al margen el nombre y la nota). «legítima» tachado; donde iría el padre,
//    una raya sobre algo escrito y borrado.
// ---------------------------------------------------------------------------
const BAPTISM = { px: [738, 1024], size: [0.155, 0.215], back: [600, 966, 700, 1012] };
const BAPTISM_TEXT = [
  'En Valdeperal, a dos de noviembre de mil novecientos cuarenta y cinco, yo, el infrascrito Cura Ecónomo, bauticé sub conditione a una niña nacida hoy, bautizada de socorro por la partera; hija',
  '#legítima', // tachado
  'de D.ª Rosario Alonso Prieto y de',
  '#DASH', // la raya sobre lo borrado
  '. Se le puso por nombre AMPARO. Padrinos: no los hubo.',
];

export function baptismTexture(fonts) {
  const [W, H] = BAPTISM.px;
  const [c, x] = layer(W, H);
  paper(x, W, H, 981, '#e8e2d0', { fibers: 240, specks: 50, avoid: inside(BAPTISM.back) });
  const [hc, h] = layer(W, H);
  const hw = handWriter(h, handFamily(fonts), { size: 33, slant: 0.04, seed: 982, color: INK.pencil, weight: 0.025, jitter: 1.1 });
  const rnd = hw.rnd;
  // la raya del margen, a mano
  h.strokeStyle = INK.pencil;
  pencilStroke(h, [[214, 96], [212, 520], [215, 940]], rnd, { w0: 1.8, w1: 2.2, amp: 0.6 });
  // al margen: número, nombre y la nota
  hw.begin(30, 150, { sizeK: 0.85 }).write('N.º ——');
  const nm = hw.begin(30, 214, { sizeK: 1.15 }).write('AMPARO');
  pencilStroke(h, [[28, 224], [nm.x + 4, 221]], rnd, { w0: 1.8, w1: 2.4 });
  const note = handWriter(h, handFamily(fonts), { size: 31, slant: 0.08, seed: 983, color: INK.pencil, weight: 0.04, jitter: 1.4 });
  let ny = 520;
  for (const ln of ['No se asiente.', 'Lo pide', 'D. Eusebio.']) { note.begin(26, ny, { press: 1.15 }).write(ln); ny += 42; }
  pencilStroke(h, [[24, ny - 30], [196, ny - 34]], rnd, { w0: 2.2, w1: 2.6 });
  pencilStroke(h, [[30, ny - 22], [190, ny - 25]], rnd, { w0: 1.8, w1: 2.2 });
  // el asiento, en la columna de la derecha
  const X0 = 232, X1 = W - 30, LH = 46;
  let y = 150, pen = hw.begin(X0, y);
  const newLine = () => { y += LH; pen = hw.begin(X0, y); };
  const fits = (t) => pen.x + hw.measure(t) <= X1;
  for (const part of BAPTISM_TEXT) {
    if (part === '#legítima') {
      if (!fits(' legítima')) newLine(); else pen.gap(hw.measure(' '));
      pen.strike('legítima');
      continue;
    }
    if (part === '#DASH') {
      // un nombre escrito y borrado (queda el fantasma) y, encima, la raya
      if (pen.x + 170 > X1) newLine(); else pen.gap(hw.measure(' '));
      const a = pen.x, by = pen.yAt(a);
      erasedName(h, a + 6, by, 160, rnd);
      pencilStroke(h, [[a + 4, by - 9], [a + 170, by - 11]], rnd, { w0: 2.4, w1: 2.6, amp: 0.4 });
      pen.gap(176);
      continue;
    }
    const words = part.split(' ');
    words.forEach((w, i) => {
      if (!w) return;
      const t = (i || pen.x > X0 + 1) && !/^[.,;]/.test(w) ? ' ' + w : w;
      if (!fits(t)) { newLine(); pen.write(w); } else pen.write(t);
    });
  }
  newLine();
  pen = hw.begin(X0 + 160, y + 8);
  pen.write('Doy fe.');
  rubrica(h, X0 + 290, y + 30, 150, 40, 984, INK.pencil, 2.2);
  inkOnto(x, hc, 985, { pencil: true, alpha: 0.92 });
  // goma de borrar: un velo gris donde se borró
  // (lo pinta erasedName en la capa; aquí, solo el uso del papel)
  crease(x, W, H / 2, 1, 986);
  vcrease(x, H, W / 2, -1, 987);
  foxing(x, W, H, 988, 4, 0.8);
  thumbprint(x, 690, 120, 22, 30, -0.4, 989, 0.1);
  edgeWear(x, W, H, { k: 0.75, band: 40 });
  return canvasTexture(c, { aniso: 16 });
}

// Nombre escrito a lápiz y borrado con goma: trazos fantasma ilegibles y el velo de la goma
function erasedName(g, x, y, w, rnd) {
  g.save();
  g.globalAlpha = 0.22;
  let px = x;
  while (px < x + w - 10) {
    const lw = 8 + rnd() * 14, hh = 10 + rnd() * 14;
    pencilStroke(g, [[px, y], [px + lw * 0.3, y - hh], [px + lw * 0.6, y - 2], [px + lw, y - hh * 0.6]], rnd, { w0: 1.6, w1: 1.9, amp: 0.5 });
    px += lw + rnd() * 4;
  }
  g.globalAlpha = 0.16;
  g.fillStyle = '#8a857c';
  g.fill(blobP2D(rnd, x + w / 2, y - 10, w * 0.55, 16, 0.25, 18));
  g.restore();
}

// ---------------------------------------------------------------------------
// 7. LA GUÍA DE PERTENENCIA de la escopeta (Guardia Civil, Zamora, 1964): cartulina verde,
//    impresa en verde oscuro, rellena a máquina, con el sello y la revista de armas de 1970.
// ---------------------------------------------------------------------------
const PERMIT = { px: [1024, 717], size: [0.15, 0.105], back: [890, 600, 980, 640] };

export function permitTexture(fonts) {
  const [W, H] = PERMIT.px;
  const [c, x] = layer(W, H);
  paper(x, W, H, 1001, '#d3dbc1', { fibers: 160, specks: 34, avoid: inside(PERMIT.back) });
  const [pc, p] = layer(W, H);
  p.fillStyle = p.strokeStyle = INK.green;
  p.lineWidth = 3;
  p.strokeRect(20, 20, W - 40, H - 40);
  p.lineWidth = 1.2;
  p.strokeRect(28, 28, W - 56, H - 56);
  p.textAlign = 'left';
  p.font = `bold 17px ${SERIF}`;
  tracked(p, 'DIRECCIÓN GENERAL DE LA GUARDIA CIVIL', 50, 64, 1.2);
  p.font = `15px ${SERIF}`;
  tracked(p, 'INTERVENCIÓN DE ARMAS', 50, 86, 1.6);
  p.textAlign = 'right';
  p.font = `bold 16px ${SERIF}`;
  p.fillText('N.º', 852, 64);
  p.textAlign = 'center';
  p.font = `bold 44px ${SERIF}`;
  tracked(p, 'GUÍA DE PERTENENCIA', W / 2, 150, 3);
  p.font = `italic 18px ${SERIF}`;
  p.fillText('de arma de fuego — escopeta de caza', W / 2, 178);
  p.fillRect(W / 2 - 160, 192, 320, 1.6);
  p.textAlign = 'left';
  p.font = `italic 18px ${SERIF}`;
  // [rótulo, línea base, x del rótulo, fin de la línea de puntos]
  const F = [
    ['Clase de arma', 228, 52, 960], ['Sistema', 270, 52, 960], ['Marca', 312, 52, 620], ['Calibre', 312, 650, 960],
    ['Número de fabricación', 354, 52, 960], ['Propietario', 396, 52, 960], ['Domicilio', 438, 52, 960], ['Licencia de armas n.º', 480, 52, 560],
  ];
  for (const [t, y, x0, x1] of F) { p.fillText(t, x0, y); dotted(p, x0 + p.measureText(t).width + 8, x1, y + 2); }
  p.font = `bold 16px ${SERIF}`;
  p.fillText('EL TENIENTE CORONEL JEFE,', 560, 566);
  p.font = `italic 13.5px ${SERIF}`;
  p.fillText('Esta guía acompañará siempre al arma y se exhibirá a requerimiento de la Autoridad o de sus Agentes.', 52, 670);
  printOnto(x, pc, 1002);
  // numerador rojo
  const [nc, n] = layer(W, H);
  n.fillStyle = INK.red;
  n.font = `bold 30px ${SANS}`;
  n.textAlign = 'left';
  tracked(n, '0183274', 862, 66, 3);
  inkWear(n, W, H, 1003, { voids: 0.3, speck: 0.3, speckStrength: 0.5 });
  put(x, nc, 0, 0, { cx: 0, cy: 0, alpha: 0.9, blur: 0.4 });
  // a máquina
  const P = 14, at = (px) => Math.round(px / P);
  const [tc, t] = layer(W, H);
  const tw = typewriter(t, typeFamily(fonts), { x0: 0, pitch: P, seed: 1004 });
  tw.type('ESCOPETA DE DOS CAÑONES', at(206), 226);
  tw.type('paralela, de percusión central, con perrillos', at(130), 268);
  tw.type('AyA (Aguirre y Aranzabal), Eibar', at(112), 310);
  tw.type('12', at(730), 310);
  tw.type('31.447', at(260), 352);
  tw.type('D. Eusebio Carbajo Ferrero', at(160), 394);
  tw.type('Calle del Pozo, 9 - VALDEPERAL (Zamora)', at(146), 436);
  tw.type('5.612', at(260), 478);
  tw.type('Zamora, 9 de octubre de 1964', at(52), 566);
  typedOnto(x, tc, 1005);
  // firma del jefe, sello y la revista de armas
  const [hc, h] = layer(W, H);
  const sg = handWriter(h, handFamily(fonts), { size: 42, slant: 0.1, seed: 1006, color: INK.pen, weight: 0.05 });
  const sp = sg.begin(600, 628, { rise: 0.03 }).write('M. Represa');
  rubrica(h, 590, 632, sp.x - 580, 26, 1007, INK.pen, 2.6);
  inkOnto(x, hc, 1008);
  roundRubber(x, 470, 600, 1009, 'GUARDIA CIVIL · ZAMORA', 'INTERVENCIÓN DE ARMAS', 'COMANDANCIA', { r: 66, rot: -0.3 });
  revistaStamp(x, 880, 520, 1010);
  // uso: una esquina doblada, aceite de la escopeta, el doblez de la cartera
  oilStain(x, 170, 622, 1011);
  crease(x, W, H * 0.5, 1, 1012);
  thumbprint(x, 980, 360, 26, 34, 0.3, 1013, 0.16, '#3a3027');
  edgeWear(x, W, H, { k: 0.65, band: 36, tint: [214, 214, 186] });
  return canvasTexture(c, { aniso: 16 });
}

// Sello rectangular de la revista de armas: «REVISADA / 14 MAY 1970»
function revistaStamp(x, cx, cy, seed) {
  rubber(x, 220, 96, (g, w, h) => {
    g.lineWidth = 3;
    g.strokeRect(4, 4, w - 8, h - 8);
    g.textAlign = 'center';
    g.font = `bold 20px ${SANS}`;
    tracked(g, 'REVISTA DE ARMAS', w / 2, 34, 1.2);
    g.fillRect(16, 44, w - 32, 1.6);
    g.font = `bold 24px ${SANS}`;
    tracked(g, '14 MAY. 1970', w / 2, 76, 1.5);
  }, { cx, cy, rot: 0.12, color: INK.violet, seed, voids: 0.9, alpha: 0.8 });
}

// Mancha de aceite de engrasar: el papel se oscurece y se vuelve algo traslúcido
function oilStain(x, cx, cy, seed) {
  const rnd = mulberry32(seed);
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.filter = 'blur(3px)';
  x.fillStyle = 'rgba(160,140,96,0.45)';
  x.fill(blobP2D(rnd, cx, cy, 46, 34, 0.35, 22));
  x.filter = 'none';
  x.strokeStyle = 'rgba(120,100,64,0.35)';
  x.lineWidth = 2;
  x.stroke(blobP2D(rnd, cx, cy, 47, 35, 0.35, 22));
  x.restore();
}

// ---------------------------------------------------------------------------
// 8. LA HOJA DE LA MÁQUINA DE ESCRIBIR: lo que asoma por encima del rodillo (21,5 × 10,75 cm;
//    la parte de abajo del lienzo da la vuelta al rodillo). Una línea, a medio escribir.
// ---------------------------------------------------------------------------
const TYPED = { px: [1024, 512], size: [0.215, 0.1075], back: [20, 470, 120, 506] };

export function typedSheetTexture(fonts) {
  const [W, H] = TYPED.px;
  const [c, x] = layer(W, H);
  paper(x, W, H, 1021, '#eee8d8', { fibers: 200, specks: 26, avoid: inside(TYPED.back) });
  const [tc, t] = layer(W, H);
  const tw = typewriter(t, typeFamily(fonts), { x0: 140, pitch: 19, seed: 1022 });
  tw.type(EN ? 'What is done is done.' : 'Lo que está, está.', 0, 352);
  typedOnto(x, tc, 1023, 0.25);
  // el rodillo apretó el papel: una franja algo más oscura abajo, y la cinta manchó un poco
  x.save();
  x.globalCompositeOperation = 'multiply';
  const g = x.createLinearGradient(0, 380, 0, H);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.5, 'rgba(214,204,182,1)');
  g.addColorStop(1, 'rgba(190,178,154,1)');
  x.fillStyle = g;
  x.fillRect(0, 380, W, H - 380);
  x.restore();
  edgeWear(x, W, H, { k: 0.45, band: 30 });
  return canvasTexture(c, { aniso: 16 });
}

// ---------------------------------------------------------------------------
// 9. LA NOTA DE LA ABUELA, bajo la peana de la Virgen: un trozo de hoja de libreta, a lápiz, con
//    sus mayúsculas lentas y temblonas (las mismas de la carta del médico).
// ---------------------------------------------------------------------------
const NOTE = { px: [768, 512], size: [0.09, 0.06], back: [660, 450, 750, 500] };
const BOWL = [[0.05, 0.03], [0.34, 0.0], [0.53, 0.14], [0.5, 0.36], [0.28, 0.5], [0.06, 0.5]];
const OVAL = [[0.34, 0.0], [0.09, 0.12], [0.02, 0.5], [0.12, 0.9], [0.36, 1.0], [0.58, 0.86], [0.64, 0.46], [0.52, 0.1], [0.28, 0.03]];
const CAPS = {
  'M': { w: 0.8, s: [{ l: [[0.02, 1.0], [0.08, 0.0], [0.38, 0.62], [0.68, 0.02], [0.76, 1.0]] }] },
  'A': { w: 0.64, s: [{ l: [[0.0, 1.0], [0.32, 0.0], [0.64, 1.0]] }, { l: [[0.14, 0.62], [0.52, 0.6]] }] },
  'D': { w: 0.6, s: [{ l: [[0.06, 1.0], [0.05, 0.0]] }, { c: [[0.05, 0.02], [0.32, 0.04], [0.55, 0.25], [0.58, 0.55], [0.45, 0.85], [0.22, 0.98], [0.04, 0.98]] }] },
  'R': { w: 0.6, s: [{ l: [[0.06, 1.02], [0.05, 0.0]] }, { c: BOWL }, { l: [[0.24, 0.5], [0.58, 1.0]] }] },
  'E': { w: 0.55, s: [{ l: [[0.52, 0.03], [0.06, 0.0], [0.04, 1.0], [0.55, 0.97]] }, { l: [[0.05, 0.5], [0.42, 0.47]] }] },
  'N': { w: 0.64, s: [{ l: [[0.04, 1.0], [0.06, 0.0], [0.58, 1.0], [0.6, 0.0]] }] },
  'O': { w: 0.66, s: [{ c: OVAL }] },
  'T': { w: 0.6, s: [{ l: [[0.0, 0.03], [0.6, 0.0]] }, { l: [[0.3, 0.02], [0.31, 1.0]] }] },
  'V': { w: 0.62, s: [{ l: [[0.0, 0.0], [0.31, 1.0], [0.62, 0.0]] }] },
  'U': { w: 0.6, s: [{ c: [[0.04, 0.0], [0.05, 0.6], [0.14, 0.92], [0.3, 1.0], [0.47, 0.92], [0.55, 0.6], [0.56, 0.0]] }] },
  'L': { w: 0.5, s: [{ l: [[0.06, 0.0], [0.05, 1.0], [0.5, 0.97]] }] },
  'H': { w: 0.6, s: [{ l: [[0.05, 0.0], [0.04, 1.0]] }, { l: [[0.56, 0.0], [0.55, 1.0]] }, { l: [[0.05, 0.5], [0.55, 0.48]] }] },
  'S': { w: 0.6, s: [{ c: [[0.56, 0.15], [0.36, 0.0], [0.1, 0.06], [0.07, 0.3], [0.3, 0.47], [0.54, 0.63], [0.55, 0.86], [0.32, 1.0], [0.02, 0.9]] }] },
  'Q': { w: 0.68, s: [{ c: OVAL }, { l: [[0.38, 0.72], [0.68, 1.08]] }] },
  'G': { w: 0.64, s: [{ c: [[0.58, 0.16], [0.42, 0.02], [0.2, 0.04], [0.05, 0.3], [0.05, 0.7], [0.22, 0.97], [0.45, 0.98], [0.6, 0.82], [0.6, 0.58]] }, { l: [[0.6, 0.58], [0.36, 0.58]] }] },
  ':': { w: 0.22, s: [{ d: [0.11, 0.36] }, { d: [0.11, 0.92] }] },
  '.': { w: 0.22, s: [{ d: [0.11, 0.94] }] },
  '—': { w: 0.7, s: [{ l: [[0.02, 0.56], [0.68, 0.53]] }] },
  // (para el inglés)
  'C': { w: 0.6, s: [{ c: [[0.56, 0.15], [0.36, 0.0], [0.1, 0.12], [0.03, 0.5], [0.12, 0.88], [0.36, 1.0], [0.58, 0.86]] }] },
  'I': { w: 0.24, s: [{ l: [[0.13, 0.0], [0.11, 1.0]] }] },
  'B': { w: 0.58, s: [{ l: [[0.06, 1.02], [0.05, 0.0]] }, { c: BOWL }, { c: [[0.06, 0.5], [0.38, 0.5], [0.58, 0.66], [0.55, 0.88], [0.3, 1.0], [0.06, 1.0]] }] },
  'K': { w: 0.58, s: [{ l: [[0.05, 0.0], [0.04, 1.0]] }, { l: [[0.55, 0.0], [0.06, 0.55]] }, { l: [[0.22, 0.4], [0.57, 1.0]] }] },
  "'": { w: 0.18, s: [{ l: [[0.1, -0.02], [0.07, 0.26]] }] },
};

// Mayúsculas a lápiz, temblonas: trazos en una caja de 1 de alto (y hacia abajo; 1 = línea base)
function shakyCaps(g, text, x0, base, cap, rnd) {
  let px = x0, drift = 0;
  for (const ch of text) {
    const gl = CAPS[ch];
    if (!gl) { px += cap * 0.42; continue; }
    const k = cap * (0.92 + rnd() * 0.16), top = base + drift + (rnd() - 0.5) * 3 - k, slant = 0.1 + rnd() * 0.06;
    const P = ([u, v]) => [px + (u + slant * (1 - v)) * k, top + v * k];
    for (const st of gl.s) {
      if (st.d) {
        const [cx, cy] = P(st.d);
        g.beginPath();
        g.ellipse(cx, cy, 3.2, 2.6, rnd(), 0, Math.PI * 2);
        g.fill();
        continue;
      }
      if (st.l) for (let i = 0; i < st.l.length - 1; i++) pencilStroke(g, [P(st.l[i]), P(st.l[i + 1])], rnd, { w0: 3.0, w1: 3.5, amp: 0.9 });
      else pencilStroke(g, st.c.map(P), rnd, { w0: 3.0, w1: 3.5, amp: 0.9 });
    }
    px += gl.w * k + cap * (0.14 + rnd() * 0.1);
    drift -= 0.5; // la línea se le va subiendo
  }
  return px;
}

export function rosarioNoteTexture() {
  const [W, H] = NOTE.px;
  const [c, x] = layer(W, H);
  paper(x, W, H, 1031, '#e6decb', { fibers: 160, specks: 30, avoid: inside(NOTE.back) });
  // renglones de la libreta de donde lo arrancó
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.strokeStyle = 'rgba(104,128,176,0.4)';
  x.lineWidth = 1.5;
  for (let y = 40; y < H - 60; y += 84) { x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); }
  x.restore();
  const [hc, h] = layer(W, H);
  h.strokeStyle = h.fillStyle = INK.pencil;
  const rnd = mulberry32(1032);
  if (EN) {
    shakyCaps(h, 'MOTHER: NOT', 50, 120, 58, rnd);
    shakyCaps(h, 'COMING BACK', 50, 230, 58, rnd);
    shakyCaps(h, "TILL SHE'S OUT.", 50, 340, 54, rnd);
  } else {
    shakyCaps(h, 'MADRE: NO TE', 50, 120, 66, rnd);
    shakyCaps(h, 'VUELVO HASTA', 50, 230, 66, rnd);
    shakyCaps(h, 'QUE SALGA.', 50, 340, 66, rnd);
  }
  shakyCaps(h, '— R.', 420, 440, 60, rnd);
  inkOnto(x, hc, 1033, { pencil: true, alpha: 0.95 });
  // doblada en cuatro, una gota de cera, un dedo
  crease(x, W, H / 2, 1, 1034);
  vcrease(x, H, W / 2, -1, 1035);
  waxDrop(x, 690, 90, 6, 1036);
  thumbprint(x, 60, 450, 22, 30, 2.2, 1037, 0.12);
  foxing(x, W, H, 1038, 3, 0.8);
  edgeWear(x, W, H, { k: 0.85, band: 36 });
  return canvasTexture(c, { aniso: 16 });
}

// ---------------------------------------------------------------------------
// 6 y el calendario. Atlas 1024×1024: el cartón del calendario de taco (la Hermandad Sindical de
//    Labradores y Ganaderos, 1974), la hoja de hoy (SÁBADO 2 NOVIEMBRE 1974), los cantos del taco
//    y la esquela del abuelo recortada de El Correo de Zamora (4-XI-1971) y metida en el cartón.
// ---------------------------------------------------------------------------
const CAL_PX = 1024;
export const CAL = {
  px: [CAL_PX, CAL_PX],
  board: uvOf([0, 0, 569, 1024], CAL_PX, CAL_PX), boardSize: [0.2, 0.36],
  sheet: uvOf([569, 0, 1024, 364], CAL_PX, CAL_PX), sheetSize: [0.1, 0.08],
  edges: uvOf([569, 366, 1024, 410], CAL_PX, CAL_PX),
  esquela: uvOf([569, 414, 1024, 1024], CAL_PX, CAL_PX), esquelaSize: [0.096, 0.128],
};

export function calendarTexture(fonts, picture = null) {
  const [c, x] = layer(CAL_PX, CAL_PX);
  x.drawImage(calendarBoard(picture), 0, 0);
  x.drawImage(calendarSheet(), 569, 0);
  // cantos del taco
  const rnd = mulberry32(1041);
  x.fillStyle = '#ece6d6';
  x.fillRect(569, 366, 455, 44);
  for (let y = 366; y < 410; y += 2) {
    x.fillStyle = `rgba(130,116,92,${0.1 + rnd() * 0.2})`;
    x.fillRect(569, y, 455, 1);
  }
  x.drawImage(esquela(fonts), 569, 414);
  return canvasTexture(c, { aniso: 16 });
}

function calendarBoard(picture) {
  const W = 569, H = 1024;
  const [c, x] = layer(W, H);
  paper(x, W, H, 1042, '#e6dcc6', { fibers: 200, specks: 40 });
  const [pc, p] = layer(W, H);
  p.fillStyle = p.strokeStyle = '#2a2622';
  p.lineWidth = 3;
  p.strokeRect(16, 16, W - 32, H - 32);
  // el yugo y las flechas de la Organización Sindical, en rojo
  p.save();
  p.fillStyle = p.strokeStyle = '#a5281f';
  yokeArrows(p, W / 2, 62, 0.9);
  p.restore();
  p.textAlign = 'center';
  p.font = `bold 23px ${SERIF}`;
  fitText(p, 'HERMANDAD SINDICAL DE LABRADORES', W / 2, 122, W - 60);
  fitText(p, 'Y GANADEROS', W / 2, 150, W - 60);
  p.font = `italic 19px ${SERIF}`;
  p.fillText('Valdeperal (Zamora)', W / 2, 176);
  printOnto(x, pc, 1043);
  // la estampa
  const ix = 40, iy = 196, iw = W - 80, ih = 330;
  if (picture) {
    x.save();
    x.filter = 'saturate(0.7) sepia(0.2) contrast(0.95)';
    drawCover(x, picture, ix, iy, iw, ih, 0.55);
    x.restore();
  } else {
    const sky = x.createLinearGradient(0, iy, 0, iy + ih);
    sky.addColorStop(0, '#8aa0ad');
    sky.addColorStop(1, '#dccaa2');
    x.fillStyle = sky;
    x.fillRect(ix, iy, iw, ih);
    x.fillStyle = '#b39a66';
    x.fillRect(ix, iy + ih * 0.62, iw, ih * 0.38);
  }
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = 'rgba(236,222,190,0.55)';
  x.fillRect(ix, iy, iw, ih);
  x.restore();
  x.strokeStyle = '#3a3530';
  x.lineWidth = 2;
  x.strokeRect(ix, iy, iw, ih);
  const [qc, q] = layer(W, H);
  q.fillStyle = '#2a2622';
  q.textAlign = 'center';
  q.font = `bold 66px ${SERIF}`;
  q.fillStyle = '#a5281f';
  tracked(q, '1974', W / 2, 610, 10);
  q.fillStyle = '#2a2622';
  q.font = `italic 20px ${SERIF}`;
  q.fillText('Abonos · Piensos · Semillas selectas', W / 2, 646);
  q.font = `17px ${SERIF}`;
  q.fillText('Cooperativa del Campo «San Isidro»', W / 2, 672);
  q.font = `italic 15px ${SERIF}`;
  q.fillText('Le desea felices Pascuas y un próspero Año Nuevo', W / 2, 968);
  printOnto(x, qc, 1044);
  foxing(x, W, H, 1045, 6, 1.1);
  // el hollín de la estufa sube por arriba
  x.save();
  x.globalCompositeOperation = 'multiply';
  const sg = x.createLinearGradient(0, 0, 0, 300);
  sg.addColorStop(0, 'rgba(150,132,104,0.7)');
  sg.addColorStop(1, 'rgba(150,132,104,0)');
  x.fillStyle = sg;
  x.fillRect(0, 0, W, 300);
  x.restore();
  edgeWear(x, W, H, { k: 0.8, band: 50 });
  return c;
}

// el yugo y las flechas (en pequeño)
function yokeArrows(g, cx, cy, s) {
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineCap = 'round';
  // las cinco flechas, en abanico
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.2;
    g.save();
    g.rotate(a);
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 26); g.lineTo(0, -26); g.stroke();
    g.beginPath(); g.moveTo(0, -34); g.lineTo(-5, -24); g.lineTo(5, -24); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(0, 22); g.lineTo(-5, 30); g.moveTo(0, 22); g.lineTo(5, 30); g.stroke();
    g.restore();
  }
  // el yugo, atravesado
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(-34, -2); g.quadraticCurveTo(-17, 10, 0, 0); g.quadraticCurveTo(17, 10, 34, -2); g.stroke();
  g.lineWidth = 3;
  for (const sd of [-1, 1]) { g.beginPath(); g.arc(sd * 18, 10, 9, 0.2, Math.PI - 0.2); g.stroke(); }
  g.restore();
}

// la hoja de hoy del taco
function calendarSheet() {
  const W = 455, H = 364;
  const [c, x] = layer(W, H);
  paper(x, W, H, 1046, '#f1ece0', { fibers: 120, specks: 20 });
  const [pc, p] = layer(W, H);
  p.fillStyle = '#1f1d1c';
  p.textAlign = 'center';
  p.font = `bold 30px ${SERIF}`;
  tracked(p, 'NOVIEMBRE 1974', W / 2, 66, 2);
  p.fillRect(30, 78, W - 60, 1.6);
  p.font = `bold 190px ${SERIF}`;
  p.fillText('2', W / 2, 252);
  p.font = `bold 38px ${SERIF}`;
  tracked(p, 'SÁBADO', W / 2, 298, 5);
  p.font = `italic 22px ${SERIF}`;
  p.fillText('Los Fieles Difuntos', W / 2, 330);
  p.font = `13px ${SERIF}`;
  p.textAlign = 'left';
  p.fillText('Sale el sol 8,01', 24, 352);
  p.textAlign = 'right';
  p.fillText('Faltan 59 días', W - 24, 352);
  printOnto(x, pc, 1047, 0.96);
  // arriba, lo que queda de las hojas arrancadas y el fleje que las sujeta
  const rnd = mulberry32(1048);
  x.fillStyle = '#2b2622';
  x.fillRect(0, 0, W, 12);
  x.fillStyle = '#ece6d8';
  x.beginPath();
  x.moveTo(0, 12);
  for (let px = 0; px <= W; px += 6) x.lineTo(px, 14 + rnd() * 9);
  x.lineTo(W, 12);
  x.closePath();
  x.fill();
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = 'rgba(140,124,100,0.35)';
  x.fillRect(0, 12, W, 3);
  x.restore();
  edgeWear(x, W, H, { k: 0.45, band: 24 });
  return c;
}

// la esquela, recortada a tijera (papel de periódico, borde negro de luto)
function esquela() {
  const W = 455, H = 610;
  const [c, x] = layer(W, H);
  paper(x, W, H, 1051, '#dcd4c0', { fibers: 120, specks: 60 });
  // lo de la otra cara se transparenta (papel de periódico)
  const [bc, b] = layer(W, H);
  b.fillStyle = '#5a5248';
  b.font = `13px ${SERIF}`;
  const rnd = mulberry32(1052);
  for (let y = 14; y < H; y += 16) for (let px = 8; px < W; px += 30 + rnd() * 40) b.fillRect(px, y - 8, 20 + rnd() * 30, 7);
  x.save();
  x.globalAlpha = 0.08;
  x.globalCompositeOperation = 'multiply';
  x.translate(W, 0);
  x.scale(-1, 1);
  x.drawImage(bc, 0, 0);
  x.restore();
  const [pc, p] = layer(W, H);
  p.fillStyle = p.strokeStyle = '#151413';
  // la cabecera de la página, cortada
  p.textAlign = 'center';
  p.font = `11.5px ${SERIF}`;
  p.fillText('EL CORREO DE ZAMORA — Jueves, 4 de noviembre de 1971 — Pág. 9', W / 2, 16);
  p.fillRect(8, 22, W - 16, 1);
  // el borde de luto
  p.fillRect(14, 32, W - 28, 12);
  p.fillRect(14, H - 26, W - 28, 12);
  p.fillRect(14, 32, 12, H - 46);
  p.fillRect(W - 26, 32, 12, H - 46);
  p.lineWidth = 1.5;
  p.strokeRect(32, 50, W - 64, H - 82);
  // la cruz
  p.fillRect(W / 2 - 3, 66, 6, 40);
  p.fillRect(W / 2 - 14, 78, 28, 6);
  let y = 134;
  const ln = (t, font, dy, maxW = W - 90) => { p.font = font; fitText(p, t, W / 2, y, maxW); y += dy; };
  ln('ROGAD A DIOS EN CARIDAD POR EL ALMA DE', `bold 15px ${SERIF}`, 40);
  ln('DON EUSEBIO CARBAJO FERRERO', `bold 30px ${SERIF}`, 38);
  ln('Alférez Provisional', `italic 20px ${SERIF}`, 26);
  ln('Ex Alcalde y Jefe Local del Movimiento', `17px ${SERIF}`, 22);
  ln('de Valdeperal,', `17px ${SERIF}`, 30);
  ln('que falleció repentinamente en dicho pueblo', `16px ${SERIF}`, 22);
  ln('el día 2 de noviembre de 1971.', `16px ${SERIF}`, 40);
  ln('D. E. P.', `bold 26px ${SERIF}`, 40);
  ln('Su desconsolada esposa, D.ª Rosario Alonso Prieto;', `15px ${SERIF}`, 21);
  ln('su hija, Teresa; nieta y demás familia', `15px ${SERIF}`, 28);
  ln('RUEGAN una oración por su alma.', `bold 16px ${SERIF}`, 34);
  ln('El funeral se celebrará el viernes, día 5, a las once,', `italic 14px ${SERIF}`, 19);
  ln('en la iglesia parroquial de Valdeperal.', `italic 14px ${SERIF}`, 19);
  inkWear(p, W, H, 1053, { voids: 0.25, speck: 0.25, speckStrength: 0.5 });
  put(x, pc, 0, 0, { cx: 0, cy: 0, alpha: 0.4, blur: 1.1 }); // la tinta de periódico se corre
  put(x, pc, 0, 0, { cx: 0, cy: 0, alpha: 0.92, blur: 0.3 });
  // la abuela la dobló y la guardó; amarillea más por los bordes
  crease(x, W, H * 0.48, -1, 1054);
  foxing(x, W, H, 1055, 4, 0.9);
  edgeWear(x, W, H, { k: 0.9, band: 40, tint: [220, 200, 160] });
  return c;
}

// ---------------------------------------------------------------------------
// EL RETRATO DE FRANCO: la foto oficial de 1950 (Biblioteca Virtual de Defensa, CC0) en blanco y
// negro, con el barniz algo amarillento, foxing, cagadas de mosca y el borde tostado por el marco.
// ---------------------------------------------------------------------------
export function portraitTexture(img, seed = 1061) {
  const H = 1024, W = Math.round((H * img.width) / img.height);
  const [c, x] = layer(W, H);
  x.filter = 'grayscale(1) contrast(1.06) brightness(0.97)';
  x.drawImage(img, 0, 0, W, H);
  x.filter = 'none';
  // gelatina vieja: algo cálida, negros levantados y blancos de papel viejo
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = 'rgb(236,228,210)';
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'lighten';
  x.fillStyle = 'rgb(30,27,24)';
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  // borde tostado (ácido del cartón y el polvo que entra por el marco)
  x.save();
  x.globalCompositeOperation = 'multiply';
  const v = x.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.36, W / 2, H / 2, Math.hypot(W, H) * 0.58);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(1, 'rgba(150,122,88,1)');
  x.fillStyle = v;
  x.fillRect(0, 0, W, H);
  x.restore();
  foxing(x, W, H, seed, 7, 1.4);
  // cagadas de mosca: puntitos negros con su cerco
  const rnd = mulberry32(seed + 1);
  for (let i = 0; i < 70; i++) {
    const px = rnd() * W, py = rnd() * rnd() * H, r = 0.9 + rnd() * 1.6;
    x.fillStyle = `rgba(150,120,80,${0.2 + rnd() * 0.2})`;
    x.beginPath(); x.arc(px, py, r * 2, 0, Math.PI * 2); x.fill();
    x.fillStyle = `rgba(28,20,14,${0.6 + rnd() * 0.35})`;
    x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill();
  }
  // grano fino
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = x.createPattern(noiseCanvas(128, 128, { sx: 40, sy: 40, octaves: 2, seed: seed + 2, lo: 0.9, hi: 1, period: 32 }), 'repeat');
  x.fillRect(0, 0, W, H);
  x.restore();
  const t = canvasTexture(c, { aniso: 8 });
  t.userData = { aspect: W / H };
  return t;
}

// ---------------------------------------------------------------------------
// FOTOS DE MONTERÍA (pintadas): atlas 1024×1024 con tres copias en blanco y negro con su margen
// blanco: arriba, la junta de carnes (venados y jabalíes en fila ante los cazadores; a uno le han
// rayado la cara); abajo a la izquierda, el lobo colgado de un palo; a la derecha, el cazador con
// la escopeta, los perros y el jabalí.
// ---------------------------------------------------------------------------
export const PHOTOS = {
  px: [1024, 1024],
  junta: { uv: uvOf([0, 0, 1024, 512], 1024, 1024), aspect: 2 },
  lobo: { uv: uvOf([0, 512, 512, 1024], 1024, 1024), aspect: 1 },
  jabali: { uv: uvOf([512, 512, 1024, 1024], 1024, 1024), aspect: 1 },
};

export function monteriaTexture() {
  const [c, x] = layer(1024, 1024);
  x.drawImage(oldPhoto(1024, 512, 1071, (g, w, h, rnd) => juntaScene(g, w, h, rnd)), 0, 0);
  x.drawImage(oldPhoto(512, 512, 1072, (g, w, h, rnd) => loboScene(g, w, h, rnd)), 0, 512);
  x.drawImage(oldPhoto(512, 512, 1073, (g, w, h, rnd) => jabaliScene(g, w, h, rnd)), 512, 512);
  return canvasTexture(c, { aniso: 8 });
}

// Copia de papel de los años 50: margen blanco dentado, la imagen algo blanda, grano, viñeta,
// el espejado de la plata en los negros de los bordes, rayas y polvo.
function oldPhoto(W, H, seed, scene) {
  const rnd = mulberry32(seed);
  const [c, x] = layer(W, H);
  x.fillStyle = '#ebe5d6';
  x.fillRect(0, 0, W, H);
  const m = Math.round(Math.min(W, H) * 0.06), iw = W - 2 * m, ih = H - 2 * m;
  const [ic, g] = layer(iw, ih);
  scene(g, iw, ih, rnd);
  // óptica: blanda, grano, viñeta
  const [oc, o] = layer(iw, ih);
  o.filter = 'blur(1.1px) grayscale(1) contrast(0.92)';
  o.drawImage(ic, 0, 0);
  o.filter = 'none';
  o.globalCompositeOperation = 'multiply';
  o.fillStyle = o.createPattern(noiseCanvas(128, 128, { sx: 64, sy: 64, octaves: 1, seed: seed + 1, lo: 0.82, hi: 1, period: 64 }), 'repeat');
  o.fillRect(0, 0, iw, ih);
  const v = o.createRadialGradient(iw / 2, ih / 2, Math.min(iw, ih) * 0.3, iw / 2, ih / 2, Math.hypot(iw, ih) * 0.56);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(1, 'rgba(120,112,100,1)');
  o.fillStyle = v;
  o.fillRect(0, 0, iw, ih);
  // virado: negros cálidos, blancos de papel viejo
  o.globalCompositeOperation = 'multiply';
  o.fillStyle = 'rgb(232,222,200)';
  o.fillRect(0, 0, iw, ih);
  o.globalCompositeOperation = 'lighten';
  o.fillStyle = 'rgb(36,32,28)';
  o.fillRect(0, 0, iw, ih);
  // espejado de plata por los bordes
  o.globalCompositeOperation = 'screen';
  const s = o.createRadialGradient(iw / 2, ih / 2, Math.min(iw, ih) * 0.42, iw / 2, ih / 2, Math.hypot(iw, ih) * 0.55);
  s.addColorStop(0, 'rgba(0,0,0,0)');
  s.addColorStop(1, 'rgba(70,78,88,0.5)');
  o.fillStyle = s;
  o.fillRect(0, 0, iw, ih);
  o.globalCompositeOperation = 'source-over';
  // rayas y polvo
  for (let i = 0; i < 8; i++) {
    o.strokeStyle = `rgba(240,236,226,${0.25 + rnd() * 0.4})`;
    o.lineWidth = 0.6 + rnd();
    const px = rnd() * iw, py = rnd() * ih, a = rnd() * Math.PI;
    o.beginPath(); o.moveTo(px, py); o.lineTo(px + Math.cos(a) * (20 + rnd() * 120), py + Math.sin(a) * (20 + rnd() * 120)); o.stroke();
  }
  for (let i = 0; i < 60; i++) {
    o.fillStyle = rnd() < 0.5 ? `rgba(245,242,232,${0.4 + rnd() * 0.5})` : `rgba(20,18,16,${0.3 + rnd() * 0.4})`;
    o.beginPath(); o.arc(rnd() * iw, rnd() * ih, 0.5 + rnd() * 1.4, 0, Math.PI * 2); o.fill();
  }
  x.drawImage(oc, m, m);
  // margen dentado (tijera de picos) y papel amarillento
  x.save();
  x.globalCompositeOperation = 'destination-out';
  const tooth = Math.max(5, Math.round(m * 0.18));
  for (let px = 0; px < W; px += tooth * 2) { tri(x, px, 0, tooth, 1); tri(x, px, H, tooth, -1); }
  for (let py = 0; py < H; py += tooth * 2) { triV(x, 0, py, tooth, 1); triV(x, W, py, tooth, -1); }
  x.restore();
  x.save();
  x.globalCompositeOperation = 'destination-over'; // lo recortado: el fondo del marco (oscuro)
  x.fillStyle = '#2b2520';
  x.fillRect(0, 0, W, H);
  x.restore();
  foxing(x, W, H, seed + 2, 4, Math.min(W, H) / 512);
  edgeWear(x, W, H, { k: 0.8, band: m * 1.4 });
  return c;
}
function tri(x, px, y, t, dir) { x.beginPath(); x.moveTo(px, y); x.lineTo(px + t, y + dir * t * 0.8); x.lineTo(px + 2 * t, y); x.closePath(); x.fill(); }
function triV(x, xx, py, t, dir) { x.beginPath(); x.moveTo(xx, py); x.lineTo(xx + dir * t * 0.8, py + t); x.lineTo(xx, py + 2 * t); x.closePath(); x.fill(); }

// --- piezas de las escenas (siluetas en grises, como se ven en una copia vieja)
function sky(g, w, h, horizon, rnd, { tone = 0.86 } = {}) {
  const s = g.createLinearGradient(0, 0, 0, horizon);
  s.addColorStop(0, gray(tone + 0.08));
  s.addColorStop(1, gray(tone - 0.04));
  g.fillStyle = s;
  g.fillRect(0, 0, w, horizon + 2);
  // monte lejano
  g.fillStyle = gray(0.62);
  g.beginPath();
  g.moveTo(0, horizon);
  for (let px = 0; px <= w; px += w / 24) g.lineTo(px, horizon - 8 - rnd() * 18 * (h / 400));
  g.lineTo(w, horizon + 4);
  g.lineTo(0, horizon + 4);
  g.closePath();
  g.fill();
}
function ground(g, w, h, horizon, seed, { tone = 0.5 } = {}) {
  const s = g.createLinearGradient(0, horizon, 0, h);
  s.addColorStop(0, gray(tone + 0.08));
  s.addColorStop(1, gray(tone - 0.12));
  g.fillStyle = s;
  g.fillRect(0, horizon, w, h - horizon);
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.drawImage(noiseCanvas(96, 48, { sx: 30, sy: 12, seed, lo: 0.75, hi: 1 }), 0, horizon, w, h - horizon);
  g.restore();
}
function oak(g, x, y, s, rnd) { // encina: copa redonda y oscura, tronco corto
  g.fillStyle = gray(0.22);
  g.fillRect(x - 3 * s, y - 22 * s, 6 * s, 22 * s);
  g.fillStyle = gray(0.28 + rnd() * 0.08);
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.ellipse(x + (rnd() - 0.5) * 34 * s, y - 30 * s - rnd() * 16 * s, (12 + rnd() * 10) * s, (9 + rnd() * 6) * s, 0, 0, Math.PI * 2);
    g.fill();
  }
}
// un cazador de pie: x = centro, y = los pies, h = alto
function hunterFig(g, x, y, h, rnd, { gun = 'shoulder', coat = 0.22 + rnd() * 0.16, hat = rnd() < 0.6 ? 'boina' : 'gorra', faceScratch = false } = {}) {
  const k = h / 100;
  const P = (u, v) => [x + u * k, y - v * k];
  const poly = (pts, col) => { g.fillStyle = col; g.beginPath(); pts.forEach(([u, v], i) => (i ? g.lineTo(...P(u, v)) : g.moveTo(...P(u, v)))); g.closePath(); g.fill(); };
  const lean = (rnd() - 0.5) * 3;
  poly([[-9, 0], [-6, 46], [6, 46], [9, 0], [3, 0], [0.5, 30], [-2, 0]], gray(0.18 + rnd() * 0.08)); // piernas
  poly([[-10, 2], [-4, 2], [-4, 0], [-11, 0]], gray(0.1)); // botas
  poly([[3, 2], [10, 2], [11, 0], [3, 0]], gray(0.1));
  poly([[-13, 44], [-12 + lean, 79], [-5 + lean, 84], [5 + lean, 84], [12 + lean, 79], [13, 44]], gray(coat)); // zamarra
  poly([[-12 + lean, 78], [-17, 56], [-14, 54], [-9 + lean, 72]], gray(coat - 0.04)); // brazo
  poly([[12 + lean, 78], [17, 58], [14, 55], [9 + lean, 72]], gray(coat - 0.04));
  g.fillStyle = gray(0.82); // el cuello de la camisa
  g.beginPath(); g.ellipse(...P(lean, 83.5), 4 * k, 1.8 * k, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = faceScratch ? gray(0.58) : gray(0.56 + rnd() * 0.1); // la cara
  g.beginPath(); g.ellipse(...P(lean, 90), 5.4 * k, 6.8 * k, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = gray(0.3);
  g.beginPath(); g.ellipse(...P(lean - 1.5, 89.5), 3.6 * k, 1.1 * k, 0, 0, Math.PI * 2); g.fill(); // sombra de los ojos
  g.fillStyle = gray(0.1);
  if (hat === 'boina') { g.beginPath(); g.ellipse(...P(lean + 1, 96), 7.4 * k, 2.6 * k, -0.12, 0, Math.PI * 2); g.fill(); }
  else { poly([[lean - 6, 95], [lean - 5, 99], [lean + 5, 99], [lean + 6, 95], [lean + 10, 94.5], [lean - 6, 94]], gray(0.12)); }
  g.strokeStyle = gray(0.06);
  g.lineCap = 'round';
  g.lineWidth = 1.7 * k;
  g.beginPath();
  if (gun === 'shoulder') { g.moveTo(...P(9, 76)); g.lineTo(...P(30, 112)); }
  else if (gun === 'down') { g.moveTo(...P(15, 58)); g.lineTo(...P(24, 2)); }
  else if (gun === 'cross') { g.moveTo(...P(-14, 52)); g.lineTo(...P(16, 72)); }
  if (gun) g.stroke();
  if (gun === 'shoulder' || gun === 'down') { // la culata
    g.lineWidth = 3.2 * k;
    g.beginPath();
    if (gun === 'shoulder') { g.moveTo(...P(9, 76)); g.lineTo(...P(4, 66)); } else { g.moveTo(...P(15, 58)); g.lineTo(...P(13, 46)); }
    g.stroke();
  }
  if (faceScratch) { // la cara rayada con una aguja: blanco nervioso
    g.strokeStyle = gray(0.97);
    g.lineWidth = 0.9;
    const [fx, fy] = P(lean, 90);
    for (let i = 0; i < 26; i++) {
      g.beginPath();
      g.moveTo(fx + (rnd() - 0.5) * 12 * k, fy + (rnd() - 0.5) * 14 * k);
      g.lineTo(fx + (rnd() - 0.5) * 12 * k, fy + (rnd() - 0.5) * 14 * k);
      g.stroke();
    }
  }
}
// un venado muerto, tumbado de lado: x = centro, y = el suelo, s = escala
function deadStag(g, x, y, s, rnd, flip = 1) {
  g.save();
  g.translate(x, y);
  g.scale(flip * s, s);
  g.fillStyle = gray(0.34 + rnd() * 0.1);
  g.beginPath(); g.ellipse(0, -9, 26, 9, 0.04, 0, Math.PI * 2); g.fill(); // el cuerpo
  g.fillStyle = gray(0.62);
  g.beginPath(); g.ellipse(-2, -4, 18, 3.4, 0, 0, Math.PI * 2); g.fill(); // la panza clara
  g.fillStyle = gray(0.3);
  g.beginPath(); g.moveTo(22, -12); g.lineTo(36, -14); g.lineTo(42, -8); g.lineTo(34, -5); g.lineTo(22, -5); g.closePath(); g.fill(); // cuello y cabeza
  g.strokeStyle = gray(0.2);
  g.lineCap = 'round';
  g.lineWidth = 1.6;
  const ant = (bx, by, dir) => { // la cuerna
    g.beginPath(); g.moveTo(bx, by); g.quadraticCurveTo(bx + 4 * dir, by - 14, bx + 2 * dir, by - 24); g.stroke();
    for (let i = 1; i <= 3; i++) { const t = i / 3.6; g.beginPath(); g.moveTo(bx + 3 * dir * t, by - 24 * t); g.lineTo(bx + (3 + 7) * dir * t + 6 * dir, by - 24 * t - 5); g.stroke(); }
  };
  ant(36, -14, 1);
  ant(33, -13, -0.6);
  g.lineWidth = 1.8; // las patas
  for (const [a, b] of [[-18, -6], [-12, -5], [12, -5], [17, -6]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(a + 8 + rnd() * 6, b + 7); g.stroke(); }
  g.restore();
}
// un jabalí muerto: bulto oscuro con el hocico
function deadBoar(g, x, y, s, rnd, flip = 1) {
  g.save();
  g.translate(x, y);
  g.scale(flip * s, s);
  g.fillStyle = gray(0.14 + rnd() * 0.06);
  g.beginPath(); g.ellipse(0, -8, 20, 9, 0, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(16, -13); g.lineTo(30, -8); g.lineTo(31, -4); g.lineTo(16, -2); g.closePath(); g.fill();
  g.strokeStyle = gray(0.85);
  g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(27, -6); g.quadraticCurveTo(29, -10, 27, -12); g.stroke(); // el colmillo
  g.restore();
}
function dog(g, x, y, s, rnd, flip = 1) {
  g.save();
  g.translate(x, y);
  g.scale(flip * s, s);
  g.fillStyle = gray(0.5 + rnd() * 0.3);
  g.beginPath(); g.ellipse(0, -16, 13, 5.5, -0.05, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(10, -19); g.lineTo(18, -27); g.lineTo(23, -25); g.lineTo(17, -17); g.closePath(); g.fill();
  g.strokeStyle = g.fillStyle;
  g.lineWidth = 2.4;
  for (const a of [-9, -6, 7, 10]) { g.beginPath(); g.moveTo(a, -13); g.lineTo(a + (rnd() - 0.5) * 3, 0); g.stroke(); }
  g.beginPath(); g.moveTo(-12, -18); g.quadraticCurveTo(-20, -24, -22, -18); g.stroke();
  g.restore();
}

function juntaScene(g, w, h, rnd) {
  const hz = h * 0.4;
  sky(g, w, h, hz, rnd, { tone: 0.88 });
  ground(g, w, h, hz, 1074, { tone: 0.66 }); // tierra seca y clara: las piezas oscuras resaltan
  for (let i = 0; i < 8; i++) oak(g, rnd() * w, hz + 6 + rnd() * 10, 1.2 + rnd() * 0.6, rnd);
  // los cazadores en fila, detrás; al tercero por la izquierda le han rayado la cara
  const n = 7, hy = h * 0.7;
  for (let i = 0; i < n; i++) {
    const x = w * (0.12 + (0.76 * i) / (n - 1)) + (rnd() - 0.5) * 18;
    hunterFig(g, x, hy + (rnd() - 0.5) * 6, h * 0.44, rnd, { gun: ['shoulder', 'down', 'cross'][Math.floor(rnd() * 3)], faceScratch: i === 2 });
  }
  // las piezas, en fila delante (la junta de carnes): venados y jabalíes
  for (let i = 0; i < 8; i++) {
    const x = w * (0.1 + (0.8 * i) / 7) + (rnd() - 0.5) * 10, y = h * 0.93 + (rnd() - 0.5) * 6;
    if (i % 3 === 1) deadBoar(g, x, y, 1.9, rnd, i % 2 ? 1 : -1); else deadStag(g, x, y, 1.7, rnd, i % 2 ? 1 : -1);
  }
}

function loboScene(g, w, h, rnd) {
  const hz = h * 0.52;
  sky(g, w, h, hz, rnd, { tone: 0.84 });
  ground(g, w, h, hz, 1075, { tone: 0.6 });
  // una tapia encalada y un portón al fondo (en el pueblo)
  g.fillStyle = gray(0.8);
  g.fillRect(0, h * 0.18, w, hz - h * 0.18 + 4);
  g.fillStyle = gray(0.34);
  g.fillRect(w * 0.06, h * 0.26, w * 0.16, hz - h * 0.26);
  // dos hombres con el palo al hombro y el lobo colgado de las patas, cabeza abajo
  const y = h * 0.92, hh = h * 0.62;
  hunterFig(g, w * 0.17, y, hh, rnd, { gun: null, hat: 'boina' });
  hunterFig(g, w * 0.83, y, hh, rnd, { gun: null, hat: 'boina' });
  const py = y - hh * 0.8;
  const cx = w * 0.5;
  g.fillStyle = gray(0.3);
  g.beginPath(); g.ellipse(cx, py + h * 0.17, w * 0.1, h * 0.14, 0.03, 0, Math.PI * 2); g.fill(); // el cuerpo
  g.beginPath(); g.moveTo(cx - w * 0.045, py + h * 0.28); g.lineTo(cx + w * 0.005, py + h * 0.4); g.lineTo(cx + w * 0.05, py + h * 0.28); g.closePath(); g.fill(); // la cabeza
  g.beginPath(); g.moveTo(cx - w * 0.02, py + h * 0.39); g.lineTo(cx + w * 0.005, py + h * 0.44); g.lineTo(cx + w * 0.03, py + h * 0.39); g.closePath(); g.fill(); // el hocico
  g.strokeStyle = gray(0.28);
  g.lineCap = 'round';
  g.lineWidth = 4;
  for (const dx of [-0.05, -0.02, 0.02, 0.05]) { g.beginPath(); g.moveTo(cx + w * dx, py + h * 0.06); g.lineTo(cx + w * dx * 0.4, py); g.stroke(); } // las patas atadas
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(cx + w * 0.06, py + h * 0.07); g.quadraticCurveTo(cx + w * 0.16, py + h * 0.12, cx + w * 0.13, py + h * 0.26); g.stroke(); // el rabo
  g.strokeStyle = gray(0.2);
  g.lineWidth = 6;
  g.beginPath(); g.moveTo(w * 0.1, py + 6); g.lineTo(w * 0.9, py - 2); g.stroke(); // el palo
  // chiquillos mirando
  hunterFig(g, w * 0.66, y + 2, h * 0.32, rnd, { gun: null, coat: 0.55 });
  hunterFig(g, w * 0.34, y, h * 0.3, rnd, { gun: null, coat: 0.45 });
}

function jabaliScene(g, w, h, rnd) {
  const hz = h * 0.46;
  sky(g, w, h, hz, rnd, { tone: 0.88 });
  ground(g, w, h, hz, 1076, { tone: 0.5 });
  oak(g, w * 0.18, hz + 10, 2.2, rnd);
  oak(g, w * 0.86, hz + 6, 1.8, rnd);
  // el cazador de pie, con la escopeta, un pie sobre el jabalí; los perros
  deadBoar(g, w * 0.52, h * 0.92, 4.2, rnd, -1);
  hunterFig(g, w * 0.42, h * 0.86, h * 0.68, rnd, { gun: 'down', hat: 'gorra', coat: 0.18 });
  dog(g, w * 0.78, h * 0.93, 2.6, rnd, -1);
  dog(g, w * 0.16, h * 0.95, 2.4, rnd, 1);
}

// ---------------------------------------------------------------------------
// EL BANDERÍN: la bandera de 1945–1977 (rojo, gualda y rojo, 1:2:1) con el escudo hacia el asta,
// como en el modelo oficial: el águila de San Juan con su nimbo y la cinta «UNA GRANDE LIBRE», el
// escudo cuartelado con su corona, las garras, el yugo y las flechas, y las columnas de Hércules
// sobre las ondas con «PLUS ULTRA». Dibujado aquí, sin imágenes (las de Commons no son de dominio
// público). Satén de colores vivos con los años encima: algo de sol, polvo, las marcas de haberlo
// tenido doblado en un cajón y el fleco de canutillo de oro.
// Un lienzo FLAG.px con tres zonas [x, y, ancho, alto] (en el lienzo; v = 1 − y / alto):
//   cloth: el paño; fringe: el fleco (con alfa: los hilos y el aire; arriba, la cabecilla);
//   sleeve: tira lisa para las mangas del asta y del travesaño.
// banderinTexture() → la textura de color (con alfa); userData.normalMap y userData.rmMap
// (rugosidad en G, metal en B: roughnessMap y metalnessMap), a media resolución.
// ---------------------------------------------------------------------------
export const FLAG = { px: [1024, 768], cloth: [0, 0, 1024, 683], fringe: [0, 690, 1024, 62], sleeve: [0, 756, 1024, 12] };
const FLAG_RED = '#b0161b', FLAG_GOLD = '#e2a619';

export function banderinTexture() {
  const [W, H] = FLAG.px, [, , CW, CH] = FLAG.cloth;
  const [c, x] = layer(W, H);
  // el paño y, por debajo, un margen del mismo rojo (que los mipmaps no muerdan el canto)
  x.fillStyle = FLAG_RED;
  x.fillRect(0, 0, W, FLAG.fringe[1]);
  x.fillStyle = FLAG_GOLD;
  x.fillRect(0, CH / 4, CW, CH / 2);
  x.save();
  x.beginPath(); x.rect(0, 0, CW, CH); x.clip();
  const s = (CH * 0.67) / 1223; // el escudo (1280 × 1263 en sus coordenadas) ocupa 2/3 del alto
  x.translate(CW * 0.354, CH * 0.5);
  x.scale(s, s);
  x.translate(-641, -633);
  arms1945(x);
  x.restore();
  agedSatin(x, CW, CH);
  fringeStrip(x, FLAG.fringe);
  const [, sy, , sh] = FLAG.sleeve;
  x.fillStyle = FLAG_RED;
  x.fillRect(0, sy - 2, W, sh + 2);
  x.save();
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(64, 4, { sx: 12, sy: 1, seed: 1083, lo: 0.8, hi: 1, tint: [1, 0.96, 0.9] }), 0, sy - 2, W, sh + 2);
  x.restore();
  const tex = canvasTexture(c, { aniso: 8 });
  tex.userData = flagMaps();
  return tex;
}

// el sol, el polvo y el cajón: colores vivos pero no nuevos
function agedSatin(x, W, H) {
  x.save();
  x.beginPath(); x.rect(0, 0, W, H); x.clip();
  // la trama del satén (muy fina) y el polvo
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = x.createPattern(satinWeave(), 'repeat');
  x.fillRect(0, 0, W, H);
  x.drawImage(noiseCanvas(96, 64, { sx: 6, sy: 4, seed: 1081, lo: 0.8, hi: 1, tint: [1, 0.96, 0.88] }), 0, 0, W, H);
  // el polvo se queda en el borde de abajo y en el lado del vuelo
  const gd = x.createLinearGradient(0, H * 0.55, 0, H);
  gd.addColorStop(0, 'rgba(255,255,255,0)'); gd.addColorStop(1, 'rgba(196,170,132,0.42)');
  x.fillStyle = gd;
  x.fillRect(0, 0, W, H);
  // el sol de la ventana: la parte de arriba, algo comida (sin llegar a pálida)
  x.globalCompositeOperation = 'screen';
  const gs = x.createLinearGradient(0, 0, 0, H * 0.45);
  gs.addColorStop(0, 'rgba(120,70,40,0.16)'); gs.addColorStop(1, 'rgba(120,70,40,0)');
  x.fillStyle = gs;
  x.fillRect(0, 0, W, H);
  // las marcas de doblarlo en cuatro y luego en dos: la arista gastada y su sombra de polvo
  x.globalCompositeOperation = 'source-over';
  const crease = (x0, y0, x1, y1, k = 1) => {
    const mx = (x0 + x1) / 2 + (y1 - y0) * 0.004, my = (y0 + y1) / 2 - (x1 - x0) * 0.004;
    x.strokeStyle = `rgba(255,236,200,${0.07 * k})`; x.lineWidth = 2.5;
    x.beginPath(); x.moveTo(x0, y0); x.quadraticCurveTo(mx, my, x1, y1); x.stroke();
    x.strokeStyle = `rgba(60,30,10,${0.09 * k})`; x.lineWidth = 6;
    x.beginPath(); x.moveTo(x0 + 4, y0 + 4); x.quadraticCurveTo(mx + 4, my + 4, x1 + 4, y1 + 4); x.stroke();
  };
  crease(W / 2, 0, W / 2 + 3, H, 0.8);
  crease(W / 4, 0, W / 4 - 2, H, 0.35);
  crease((3 * W) / 4, 0, (3 * W) / 4 + 2, H, 0.35);
  crease(0, H / 2, W, H / 2 - 3, 0.8);
  // manchitas (moscas, humedad)
  const rnd = mulberry32(1945);
  for (let i = 0; i < 26; i++) {
    x.fillStyle = `rgba(${40 + rnd() * 30},${24 + rnd() * 16},${10},${0.12 + rnd() * 0.22})`;
    x.beginPath(); x.arc(rnd() * W, rnd() * H, 0.8 + rnd() * 2.2, 0, Math.PI * 2); x.fill();
  }
  x.globalAlpha = 0.1;
  x.fillStyle = '#6a4a22';
  x.fill(blobP2D(rnd, W * 0.83, H * 0.78, 48, 30, 0.45, 22));
  x.restore();
}
function satinWeave() {
  const [c, g] = layer(6, 6);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 6, 6);
  g.fillStyle = 'rgba(0,0,0,0.07)';
  for (let i = 0; i < 6; i++) g.fillRect(i, (i * 2) % 6, 1, 1); // el punto de atadura, salteado
  return c;
}

// el fleco de canutillo: la cabecilla tejida y los cordoncillos retorcidos, de largo desigual
function fringeStrip(x, [X, Y, W, H]) {
  const rnd = mulberry32(1977), head = 11;
  x.save();
  x.clearRect(X, Y, W, H);
  const pitch = 9.5, tw = 7;
  for (let px = X + 2; px < X + W - 2; px += pitch) {
    const len = H - head - 2 - rnd() * 7, cx = px + (rnd() - 0.5) * 1.2;
    const g = x.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0);
    g.addColorStop(0, '#5e3d10'); g.addColorStop(0.3, '#d7a640'); g.addColorStop(0.5, '#f6dd8a'); g.addColorStop(0.75, '#b07e26'); g.addColorStop(1, '#4e320c');
    x.fillStyle = g;
    x.beginPath();
    x.moveTo(cx - tw / 2, Y + head - 1);
    x.lineTo(cx + tw / 2, Y + head - 1);
    x.lineTo(cx + tw / 2 - 0.6, Y + head + len - 2);
    x.quadraticCurveTo(cx, Y + head + len + 1.5, cx - tw / 2 + 0.6, Y + head + len - 2);
    x.closePath();
    x.fill();
    // la vuelta del retorcido
    x.strokeStyle = 'rgba(60,36,8,0.55)';
    x.lineWidth = 1.1;
    for (let yy = Y + head + 1 + rnd() * 3; yy < Y + head + len - 3; yy += 3.6) {
      x.beginPath(); x.moveTo(cx - tw / 2 + 0.5, yy + 1.6); x.lineTo(cx + tw / 2 - 0.5, yy - 0.6); x.stroke();
    }
  }
  // la cabecilla: galón de oro con su dibujo de espiguilla
  const gh = x.createLinearGradient(0, Y, 0, Y + head);
  gh.addColorStop(0, '#8a6218'); gh.addColorStop(0.35, '#f0d27a'); gh.addColorStop(0.65, '#c99a34'); gh.addColorStop(1, '#6a4810');
  x.fillStyle = gh;
  x.fillRect(X, Y, W, head);
  x.strokeStyle = 'rgba(70,44,8,0.6)';
  x.lineWidth = 1;
  for (let px = X; px < X + W; px += 5) {
    x.beginPath(); x.moveTo(px, Y + 1); x.lineTo(px + 2.5, Y + head / 2); x.lineTo(px, Y + head - 1); x.stroke();
  }
  x.restore();
}

// Normales y rugosidad/metal (media resolución): la trama del satén, las aristas de los dobleces,
// los cordoncillos del fleco (cilindros retorcidos) y la cabecilla
function flagMaps() {
  const [W0, H0] = FLAG.px, k = 0.5, W = W0 * k, H = H0 * k;
  const h = new Float32Array(W * H), rough = new Float32Array(W * H).fill(0.44), metal = new Float32Array(W * H);
  const [, , CW, CH] = FLAG.cloth, [, FY, , FH] = FLAG.fringe;
  const cw = CW * k, ch = CH * k, fy = FY * k, fh = FH * k, head = 11 * k;
  const nz = valueNoise2D(1084, 64);
  const ridge = (d, w) => Math.exp(-(d * d) / (w * w));
  for (let y = 0; y < H; y++) {
    for (let xx = 0; xx < W; xx++) {
      const i = y * W + xx;
      if (y < fy - 2) { // el paño (y su margen)
        const n = fbm(nz, xx / 40, y / 40, 3);
        let v = 0.06 * Math.sin((xx + y * 0.5) * 2.4) + 1.4 * n; // trama y ondulado de la tela
        v += 0.6 * ridge(xx - cw / 2, 1.8) - 0.3 * ridge(xx - cw / 4, 1.6) - 0.3 * ridge(xx - (3 * cw) / 4, 1.6) + 0.55 * ridge(y - ch / 2, 1.8);
        h[i] = v;
        rough[i] = 0.4 + 0.1 * n + 0.08 * ridge(y - ch / 2, 3) + (y > ch * 0.8 ? 0.06 : 0);
      } else if (y >= fy && y < fy + fh) { // el fleco
        const ly = y - fy;
        if (ly < head) {
          h[i] = 0.6 + 0.3 * Math.sin(xx * 2.5) * Math.sin(ly * 1.4);
          rough[i] = 0.35; metal[i] = 0.9;
        } else {
          const p = 9.5 * k, r = 3.5 * k, t = ((xx - 2 * k + r) % p + p) % p, dx = t - r;
          const cyl = Math.abs(dx) < r ? Math.sqrt(1 - (dx / r) ** 2) : 0;
          h[i] = cyl * (0.8 + 0.2 * Math.sin((ly + dx * 0.6) * 3.4));
          rough[i] = 0.3; metal[i] = 1;
        }
      } else h[i] = 0;
    }
  }
  // normales (diferencias centradas; en el lienzo y baja, en la textura v sube)
  const nc = makeCanvas(W, H), ng = nc.getContext('2d'), nimg = ng.createImageData(W, H), nd = nimg.data;
  const rc = makeCanvas(W, H), rg = rc.getContext('2d'), rimg = rg.createImageData(W, H), rd = rimg.data;
  for (let y = 0; y < H; y++) {
    for (let xx = 0; xx < W; xx++) {
      const i = y * W + xx, inFringe = y >= fy;
      const s = inFringe ? 1.6 : 0.9;
      const hx = (h[y * W + Math.min(W - 1, xx + 1)] - h[y * W + Math.max(0, xx - 1)]) * s;
      const hy = (h[Math.min(H - 1, y + 1) * W + xx] - h[Math.max(0, y - 1) * W + xx]) * s;
      let nx = -hx, ny = hy, nzz = 1;
      const L = Math.hypot(nx, ny, nzz);
      nx /= L; ny /= L; nzz /= L;
      nd[i * 4] = Math.round((nx * 0.5 + 0.5) * 255);
      nd[i * 4 + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nd[i * 4 + 2] = Math.round((nzz * 0.5 + 0.5) * 255);
      nd[i * 4 + 3] = 255;
      rd[i * 4] = 255;
      rd[i * 4 + 1] = Math.round(Math.min(1, Math.max(0.05, rough[i])) * 255);
      rd[i * 4 + 2] = Math.round(metal[i] * 255);
      rd[i * 4 + 3] = 255;
    }
  }
  ng.putImageData(nimg, 0, 0);
  rg.putImageData(rimg, 0, 0);
  return { normalMap: canvasTexture(nc, { srgb: false, aniso: 4 }), rmMap: canvasTexture(rc, { srgb: false, aniso: 4 }) };
}

// ---------------------------------------------------------------------------
// El escudo de 1945, en coordenadas de un lienzo de 1280 × 1263 (el eje del águila en x = 641)
// ---------------------------------------------------------------------------
const AK = {
  black: '#141213', feather: '#46403c', red: '#b8171d', redDark: '#7a0e13', redLight: '#de4f42',
  gold: '#e3ae2a', goldDark: '#8e6418', goldLight: '#f7de86', white: '#eee8da', grey: '#b3ab9e', greyDark: '#6e675d',
  blue: '#2a58a4', green: '#2c7a3b', lion: '#a8142a', ink: '#1a1012', halo: '#d39a1e',
};
const P2 = (d) => new Path2D(d);
const mirrored = (g, fn) => { g.save(); g.translate(1282, 0); g.scale(-1, 1); fn(); g.restore(); };

function arms1945(g) {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  pillar1945(g, 95, -1, 'PLVS');
  pillar1945(g, 1187, 1, 'VLTRA');
  // el nimbo
  g.fillStyle = AK.halo;
  g.beginPath(); g.arc(628, 133, 112, 0, Math.PI * 2); g.fill();
  g.strokeStyle = AK.goldDark; g.lineWidth = 4; g.stroke();
  g.strokeStyle = 'rgba(255,236,160,0.5)'; g.lineWidth = 3;
  g.beginPath(); g.arc(628, 133, 100, Math.PI * 1.05, Math.PI * 1.7); g.stroke();
  // las alas
  wing1945(g);
  mirrored(g, () => wing1945(g));
  motto1945(g);
  // la cola
  tail1945(g);
  // el cuello y la cabeza (mira a la diestra: a la izquierda de quien mira)
  neckHead1945(g);
  crown1945(g);
  shield1945(g);
  talon1945(g);
  mirrored(g, () => talon1945(g));
  yoke1945(g);
  arrows1945(g);
}

function wing1945(g) {
  const tips = [[226, 1034], [262, 1022], [296, 1006], [330, 988], [364, 968], [398, 946], [430, 920]];
  const notch = [[246, 1006], [280, 994], [314, 976], [348, 958], [382, 938], [414, 914]];
  let d = 'M500 330 C486 270 470 236 446 216 C410 203 340 203 300 216 C262 230 238 270 232 330 C226 420 222 600 222 760 L224 1020';
  tips.forEach(([tx, ty], i) => {
    d += ` Q${tx - 2} ${ty + 4} ${tx + 4} ${ty}`;
    if (notch[i]) d += ` Q${notch[i][0] - 4} ${notch[i][1] + 8} ${notch[i][0]} ${notch[i][1]}`;
  });
  d += ' L454 880 L462 700 L468 560 L476 440 Z';
  const wing = P2(d);
  g.fillStyle = AK.black;
  g.fill(wing);
  g.save();
  g.clip(wing);
  g.strokeStyle = AK.feather;
  g.lineWidth = 3;
  // las remeras: largas, colgando
  notch.forEach(([nx, ny], i) => {
    const top = 452 + i * 3;
    g.beginPath(); g.moveTo(nx, ny); g.bezierCurveTo(nx - 8, ny - 200, nx - 6, top + 160, nx + 2 + i * 2, top); g.stroke();
  });
  g.lineWidth = 1.6;
  g.strokeStyle = 'rgba(90,84,80,0.7)';
  tips.forEach(([tx, ty], i) => { // el cañón de cada pluma
    g.beginPath(); g.moveTo(tx + 3, ty - 14); g.bezierCurveTo(tx - 2, ty - 200, tx, 640, tx + 6 + i * 3, 470); g.stroke();
  });
  // las cobijas: filas de plumas redondas, como escamas
  g.lineWidth = 3;
  g.strokeStyle = AK.feather;
  const rows = [[262, 38, 250, 470], [318, 40, 236, 480], [376, 42, 230, 476], [438, 44, 228, 470]];
  rows.forEach(([y, w, x0, x1], r) => {
    for (let cx = x0 + (r % 2) * w * 0.5; cx < x1; cx += w) {
      g.beginPath();
      g.moveTo(cx - w / 2, y - 18);
      g.bezierCurveTo(cx - w / 2, y + 10, cx - w * 0.2, y + 22, cx, y + 24);
      g.bezierCurveTo(cx + w * 0.2, y + 22, cx + w / 2, y + 10, cx + w / 2, y - 18);
      g.stroke();
    }
  });
  g.restore();
  g.strokeStyle = 'rgba(0,0,0,0.6)';
  g.lineWidth = 2;
  g.stroke(wing);
}

function tail1945(g) {
  const tips = [[522, 1186], [548, 1214], [580, 1236], [612, 1247], [642, 1252], [672, 1247], [704, 1236], [736, 1214], [762, 1186]];
  let d = 'M566 1020 C560 1080 538 1140 520 1180';
  for (let i = 0; i < tips.length; i++) {
    const [tx, ty] = tips[i];
    d += ` L${tx} ${ty}`;
    if (i < tips.length - 1) { const [ux, uy] = tips[i + 1]; d += ` L${(tx + ux) / 2} ${(ty + uy) / 2 - 24}`; }
  }
  d += ' C746 1140 724 1080 718 1020 Z';
  const tail = P2(d);
  g.fillStyle = AK.black;
  g.fill(tail);
  g.save();
  g.clip(tail);
  g.strokeStyle = AK.feather;
  g.lineWidth = 3;
  for (let i = 0; i < tips.length - 1; i++) {
    const [tx, ty] = tips[i], [ux, uy] = tips[i + 1], mx = (tx + ux) / 2, my = (ty + uy) / 2 - 24;
    g.beginPath(); g.moveTo(642 + (mx - 642) * 0.25, 1040); g.lineTo(mx, my); g.stroke();
  }
  g.restore();
}

function neckHead1945(g) {
  const neck = P2('M470 480 C474 400 500 345 548 312 C570 296 580 262 588 232 C592 214 596 200 600 190 L690 196 C696 226 704 262 720 296 C760 330 800 390 812 480 Z');
  g.fillStyle = AK.black;
  g.fill(neck);
  // plumas del cuello, en escamas que crecen hacia el pecho
  g.save();
  g.clip(neck);
  g.strokeStyle = AK.feather;
  g.lineWidth = 2.6;
  for (let r = 0; r < 7; r++) {
    const y = 226 + r * 34, w = 22 + r * 5, half = 56 + r * 30;
    for (let cx = 642 - half + (r % 2) * w * 0.5; cx < 642 + half; cx += w) {
      g.beginPath();
      g.moveTo(cx - w / 2, y - 10);
      g.quadraticCurveTo(cx, y + 26, cx + w / 2, y - 10);
      g.stroke();
    }
  }
  g.restore();
  // la cabeza, con el moño de plumas detrás
  const head = P2('M586 104 C606 86 648 82 684 92 L708 86 L700 102 L720 104 L703 116 L716 130 L698 134 C700 154 694 174 688 190 L706 206 L684 204 C670 222 640 236 612 240 C604 222 598 204 592 186 C586 168 584 140 586 104 Z');
  g.fill(head);
  g.save();
  g.clip(head);
  g.strokeStyle = AK.feather;
  g.lineWidth = 2.4;
  for (const [x0, y0, x1, y1] of [[640, 150, 676, 170], [628, 170, 670, 196], [636, 192, 676, 214], [660, 112, 698, 118], [650, 132, 690, 146]]) {
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2, y0 - 8, x1, y1); g.stroke();
  }
  g.restore();
  // el pico abierto (gules) y la lengua
  g.fillStyle = AK.redDark;
  g.beginPath(); g.moveTo(590, 134); g.lineTo(560, 150); g.lineTo(592, 168); g.closePath(); g.fill();
  g.fillStyle = AK.red;
  g.fill(P2('M590 104 C558 92 530 104 526 130 C523 150 532 170 552 188 C548 170 548 152 558 142 C568 134 580 132 592 136 Z'));
  g.fill(P2('M592 152 C578 154 566 162 560 176 C572 170 582 170 594 174 Z'));
  g.strokeStyle = AK.ink;
  g.lineWidth = 2.4;
  g.stroke(P2('M590 104 C558 92 530 104 526 130 C523 150 532 170 552 188 C548 170 548 152 558 142 C568 134 580 132 592 136'));
  g.strokeStyle = 'rgba(255,170,150,0.55)';
  g.lineWidth = 3;
  g.beginPath(); g.moveTo(560, 104); g.quadraticCurveTo(538, 112, 536, 136); g.stroke();
  // el ojo, con la ceja fruncida
  g.fillStyle = AK.white;
  g.beginPath(); g.ellipse(614, 127, 13, 9, -0.1, 0, Math.PI * 2); g.fill();
  g.fillStyle = AK.black;
  g.beginPath(); g.arc(611, 127, 6, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(592, 112); g.lineTo(642, 114); g.lineTo(628, 122); g.lineTo(598, 120); g.closePath(); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.beginPath(); g.arc(609, 125, 2, 0, Math.PI * 2); g.fill();
}

// la cinta: VNA a la izquierda, GRAN·DE en U por detrás del cuello y LIBRE a la derecha
function motto1945(g) {
  const C = [632, 118], R = 176, HW = 31;
  const arcPt = (a, r) => [C[0] + Math.cos(a) * r, C[1] + Math.sin(a) * r];
  const D = Math.PI / 180, a0 = 172 * D, a1 = 8 * D;
  // la U (va por detrás de las bandas de arriba y del cuello)
  g.beginPath();
  for (let a = a0; a >= a1 - 1e-6; a -= 2 * D) { const [px, py] = arcPt(a, R + HW); g.lineTo(px, py); }
  for (let a = a1; a <= a0 + 1e-6; a += 2 * D) { const [px, py] = arcPt(a, R - HW); g.lineTo(px, py); }
  g.closePath();
  g.fillStyle = AK.red; g.fill();
  g.strokeStyle = AK.redDark; g.lineWidth = 3; g.stroke();
  g.strokeStyle = 'rgba(232,96,80,0.75)'; g.lineWidth = 3;
  for (const r of [R + HW - 7, R - HW + 7]) { g.beginPath(); g.arc(C[0], C[1], r, a1, a0); g.stroke(); }
  // las vueltas de la cinta (el revés, más oscuro)
  g.fillStyle = AK.redDark;
  g.beginPath(); g.moveTo(452, 92); g.lineTo(512, 70); g.lineTo(486, 150); g.lineTo(438, 142); g.closePath(); g.fill();
  g.beginPath(); g.moveTo(812, 92); g.lineTo(752, 70); g.lineTo(778, 150); g.lineTo(826, 142); g.closePath(); g.fill();
  // las colas de los extremos (dobladas hacia abajo, en cola de golondrina)
  g.fill(P2('M306 86 L294 150 L304 198 L322 172 L346 194 L354 150 Z'));
  g.fill(P2('M958 86 L970 150 L960 198 L942 172 L918 194 L910 150 Z'));
  // las bandas de arriba
  const band = (p0, p1, p2) => {
    const pt = (t) => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]];
    const tan = (t) => { const dx = 2 * (1 - t) * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]), dy = 2 * (1 - t) * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]), L = Math.hypot(dx, dy); return [dx / L, dy / L]; };
    const off = (t, k) => { const [px, py] = pt(t), [tx, ty] = tan(t); return [px - ty * k, py + tx * k]; };
    g.beginPath();
    for (let i = 0; i <= 16; i++) g.lineTo(...off(i / 16, -HW));
    for (let i = 16; i >= 0; i--) g.lineTo(...off(i / 16, HW));
    g.closePath();
    g.fillStyle = AK.red; g.fill();
    g.strokeStyle = AK.redDark; g.lineWidth = 3; g.stroke();
    g.strokeStyle = 'rgba(232,96,80,0.75)';
    for (const k of [-HW + 7, HW - 7]) { g.beginPath(); for (let i = 0; i <= 16; i++) g.lineTo(...off(i / 16, k)); g.stroke(); }
    return { pt, tan };
  };
  const left = band([300, 118], [400, 88], [508, 92]);
  const right = band([756, 92], [864, 88], [964, 118]);
  // las letras (romanas, negras)
  g.fillStyle = AK.ink;
  g.font = `bold 56px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const onBand = (b, text, t0, t1) => {
    [...text].forEach((ch, i) => {
      const t = t0 + ((t1 - t0) * (i + 0.5)) / text.length, [px, py] = b.pt(t), [tx, ty] = b.tan(t);
      g.save(); g.translate(px, py + 2); g.rotate(Math.atan2(ty, tx)); g.fillText(ch, 0, 0); g.restore();
    });
  };
  onBand(left, 'VNA', 0.18, 0.86);
  onBand(right, 'LIBRE', 0.12, 0.9);
  const onArc = (text, aStart, step) => {
    [...text].forEach((ch, i) => {
      const a = aStart - i * step, [px, py] = arcPt(a, R + 2);
      g.save(); g.translate(px, py); g.rotate(a - Math.PI / 2); g.fillText(ch, 0, 0); g.restore();
    });
  };
  onArc('GRAN', 160 * D, 13.5 * D);
  onArc('DE', 58 * D, 15 * D);
}

function crown1945(g) {
  const gold = g.createLinearGradient(0, 380, 0, 560);
  gold.addColorStop(0, AK.goldLight); gold.addColorStop(0.55, AK.gold); gold.addColorStop(1, AK.goldDark);
  g.strokeStyle = AK.goldDark;
  g.lineWidth = 3;
  // los florones y las puntas con perlas, y la labor calada entre ellos
  const fl = [[452, 412], [548, 394], [642, 386], [738, 394], [832, 412]];
  const sm = [[500, 424], [595, 414], [690, 414], [785, 424]];
  g.fillStyle = gold;
  const arcs = new Path2D();
  for (let i = 0; i < fl.length - 1; i++) {
    const [ax, ay] = fl[i], [bx, by] = fl[i + 1], mx = (ax + bx) / 2;
    arcs.moveTo(ax, ay + 40); arcs.quadraticCurveTo(mx, ay - 6, bx, by + 40);
  }
  g.lineWidth = 10; g.strokeStyle = gold; g.stroke(arcs);
  g.lineWidth = 2; g.strokeStyle = AK.goldDark; g.stroke(arcs);
  for (let i = 0; i < fl.length - 1; i++) { // las volutas (dos anillos por tramo)
    const [ax] = fl[i], [bx] = fl[i + 1];
    for (const f of [0.3, 0.7]) {
      const cx = ax + (bx - ax) * f;
      g.beginPath(); g.arc(cx, 468, 13, 0, Math.PI * 2); g.lineWidth = 6; g.strokeStyle = gold; g.stroke();
      g.lineWidth = 1.5; g.strokeStyle = AK.goldDark; g.stroke();
    }
  }
  for (const [cx, cy] of fl) { // flor de lis
    const f = P2(`M${cx} ${cy + 10} C${cx - 12} ${cy + 26} ${cx - 10} ${cy + 46} ${cx - 2} ${cy + 60} L${cx - 2} ${cy + 88} L${cx + 2} ${cy + 88} L${cx + 2} ${cy + 60} C${cx + 10} ${cy + 46} ${cx + 12} ${cy + 26} ${cx} ${cy + 10} Z M${cx - 4} ${cy + 66} C${cx - 18} ${cy + 52} ${cx - 30} ${cy + 60} ${cx - 26} ${cy + 76} C${cx - 20} ${cy + 70} ${cx - 12} ${cy + 72} ${cx - 4} ${cy + 80} Z M${cx + 4} ${cy + 66} C${cx + 18} ${cy + 52} ${cx + 30} ${cy + 60} ${cx + 26} ${cy + 76} C${cx + 20} ${cy + 70} ${cx + 12} ${cy + 72} ${cx + 4} ${cy + 80} Z`);
    g.fillStyle = gold; g.fill(f);
    g.lineWidth = 2; g.strokeStyle = AK.goldDark; g.stroke(f);
  }
  for (const [cx, cy] of sm) {
    g.fillStyle = gold;
    g.beginPath(); g.moveTo(cx - 6, 500); g.lineTo(cx, cy + 12); g.lineTo(cx + 6, 500); g.closePath(); g.fill(); g.stroke();
  }
  const pearl = (cx, cy, r) => {
    g.fillStyle = '#e9e6dc'; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(80,70,60,0.8)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(cx - r * 0.3, cy - r * 0.3, r * 0.35, 0, Math.PI * 2); g.fill();
  };
  for (const [cx, cy] of fl) pearl(cx, cy, 9);
  for (const [cx, cy] of sm) pearl(cx, cy, 7);
  // el aro, con sus piedras
  const rim = P2('M470 498 L815 498 L813 548 Q642 562 472 548 Z');
  g.fillStyle = gold; g.fill(rim);
  g.lineWidth = 3; g.strokeStyle = AK.goldDark; g.stroke(rim);
  g.strokeStyle = 'rgba(255,240,180,0.7)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(474, 506); g.lineTo(811, 506); g.stroke();
  for (const cx of [548, 738]) {
    g.fillStyle = AK.green;
    g.beginPath(); g.moveTo(cx - 20, 523); g.lineTo(cx, 513); g.lineTo(cx + 20, 523); g.lineTo(cx, 533); g.closePath(); g.fill();
    g.strokeStyle = AK.goldDark; g.lineWidth = 2; g.stroke();
  }
  g.fillStyle = AK.redDark;
  g.beginPath(); g.ellipse(642, 523, 17, 10, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d0402e';
  g.beginPath(); g.ellipse(640, 521, 10, 5, 0, 0, Math.PI * 2); g.fill();
  for (const cx of [500, 597, 690, 783]) pearl(cx, 523, 6);
}

// el escudo: 1.º y 4.º contracuartelado de Castilla y León; 2.º y 3.º partido de Aragón y Navarra;
// entado en punta de Granada
function shield1945(g) {
  const sh = P2('M470 560 L815 560 L815 905 C815 988 736 1036 642 1036 C548 1036 470 988 470 905 Z');
  g.save();
  g.clip(sh);
  const X0 = 470, XM = 642, X1 = 815, Y0 = 560, YM = 780;
  const cw = (XM - X0) / 2, chh = (YM - Y0) / 2;
  castle1945(g, X0, Y0, cw, chh); lion1945(g, X0 + cw, Y0, cw, chh);
  lion1945(g, X0, Y0 + chh, cw, chh); castle1945(g, X0 + cw, Y0 + chh, cw, chh);
  aragon1945(g, XM, Y0, cw, YM - Y0); navarra1945(g, XM + cw, Y0, cw, YM - Y0);
  aragon1945(g, X0, YM, cw, 260); navarra1945(g, X0 + cw, YM, cw, 260);
  castle1945(g, XM, YM, cw, 110); lion1945(g, XM + cw, YM, cw, 110);
  lion1945(g, XM, YM + 110, cw, 150); castle1945(g, XM + cw, YM + 110, cw, 150);
  // Granada
  const gr = P2('M642 932 C628 976 596 1006 546 1022 L546 1040 L738 1040 L738 1022 C688 1006 656 976 642 932 Z');
  g.fillStyle = AK.white; g.fill(gr);
  g.lineWidth = 2.5; g.strokeStyle = AK.ink; g.stroke(gr);
  g.fillStyle = AK.green;
  g.beginPath(); g.moveTo(642, 1004); g.quadraticCurveTo(616, 1006, 606, 1020); g.quadraticCurveTo(626, 1022, 642, 1010); g.fill();
  g.beginPath(); g.moveTo(642, 1004); g.quadraticCurveTo(668, 1006, 678, 1020); g.quadraticCurveTo(658, 1022, 642, 1010); g.fill();
  g.fillStyle = '#c2453f';
  g.beginPath(); g.ellipse(642, 986, 15, 19, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = AK.ink; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#e8a090';
  g.beginPath(); g.ellipse(642, 990, 5, 11, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = AK.green;
  g.beginPath(); g.moveTo(634, 970); g.lineTo(642, 958); g.lineTo(650, 970); g.closePath(); g.fill();
  // las particiones
  g.strokeStyle = AK.ink;
  g.lineWidth = 2.5;
  g.beginPath();
  g.moveTo(XM, Y0); g.lineTo(XM, 940); g.moveTo(X0, YM); g.lineTo(X1, YM);
  g.moveTo(X0 + cw, Y0); g.lineTo(X0 + cw, 1040); g.moveTo(XM + cw, Y0); g.lineTo(XM + cw, 1040);
  g.moveTo(X0, Y0 + chh); g.lineTo(XM, Y0 + chh); g.moveTo(XM, YM + 110); g.lineTo(X1, YM + 110);
  g.stroke();
  g.restore();
  g.lineWidth = 5; g.strokeStyle = AK.ink; g.stroke(sh);
  g.lineWidth = 2; g.strokeStyle = 'rgba(230,190,90,0.7)';
  g.save(); g.translate(642, 798); g.scale(0.985, 0.988); g.translate(-642, -798); g.stroke(sh); g.restore();
}
function castle1945(g, x, y, w, h) {
  g.fillStyle = AK.red;
  g.fillRect(x, y, w, h);
  const s = Math.min(w / 60, 110 / 72) * 0.82, ox = x + w / 2 - 30 * s, oy = y + Math.min(h, 110) / 2 - 36 * s;
  g.save();
  g.translate(ox, oy);
  g.scale(s, s);
  const c = new Path2D();
  c.rect(6, 34, 48, 36);
  c.rect(20, 10, 20, 26);
  c.rect(6, 20, 12, 16); c.rect(42, 20, 12, 16);
  for (const [mx, my, n, ww] of [[20, 4, 3, 20], [6, 14, 2, 12], [42, 14, 2, 12], [6, 28, 4, 48]]) {
    const step = ww / (n * 2 - 1);
    for (let k = 0; k < n; k++) c.rect(mx + k * 2 * step, my, step, 6.2);
  }
  g.fillStyle = AK.gold; g.fill(c);
  g.lineWidth = 1.4; g.strokeStyle = AK.ink; g.stroke(c);
  g.fillStyle = AK.blue;
  g.beginPath(); g.moveTo(25, 70); g.lineTo(25, 58); g.arc(30, 58, 5, Math.PI, 0); g.lineTo(35, 70); g.closePath(); g.fill();
  for (const [wx, wy] of [[10, 25], [46, 25], [28, 18]]) g.fillRect(wx, wy, 4, 6);
  g.strokeStyle = 'rgba(30,16,8,0.55)'; g.lineWidth = 0.8;
  for (const yy of [44, 52, 60]) { g.beginPath(); g.moveTo(7, yy); g.lineTo(53, yy); g.stroke(); }
  g.restore();
}
function lion1945(g, x, y, w, h) {
  g.fillStyle = AK.white;
  g.fillRect(x, y, w, h);
  const s = Math.min(w / 70, 110 / 90) * 0.84, ox = x + w / 2 - 36 * s, oy = y + Math.min(h, 110) / 2 - 46 * s;
  g.save();
  g.translate(ox, oy);
  g.scale(s, s);
  const L = P2('M22 9 C30 7 37 10 39 17 L46 22 L41 25 L48 30 L42 33 L49 38 C54 44 58 50 59 58 C62 50 66 38 64 27 C62 20 66 14 71 16 C68 21 69 26 71 31 C73 42 69 55 62 63 C66 71 64 78 70 85 L64 88 L60 84 L55 88 C56 80 54 74 50 70 C46 72 42 74 40 78 C36 82 31 85 27 90 L22 86 C26 82 30 76 34 68 C36 60 34 52 30 46 L22 52 L15 58 L13 53 L20 47 L26 41 L18 36 L9 34 L8 28 L14 30 L22 31 L23 27 C19 28 15 26 13 22 L18 20 L11 16 C13 12 17 9 22 9 Z');
  g.fillStyle = AK.lion; g.fill(L);
  g.lineWidth = 1.4; g.strokeStyle = AK.ink; g.stroke(L);
  g.fillStyle = AK.gold; // la corona
  g.beginPath(); g.moveTo(19, 9); g.lineTo(19, 2); g.lineTo(23, 6); g.lineTo(27, 0); g.lineTo(31, 6); g.lineTo(35, 2); g.lineTo(35, 9); g.closePath(); g.fill();
  g.lineWidth = 1; g.stroke();
  g.restore();
}
function aragon1945(g, x, y, w, h) {
  const n = 9, sw = w / n;
  for (let i = 0; i < n; i++) { g.fillStyle = i % 2 ? AK.red : AK.gold; g.fillRect(x + i * sw, y, sw + 0.6, h); }
}
function navarra1945(g, x, y, w, h) {
  g.fillStyle = AK.red;
  g.fillRect(x, y, w, h);
  const hh = Math.min(h, 220), m = 8, x0 = x + m, x1 = x + w - m, y0 = y + m, y1 = y + hh - m, cx = x + w / 2, cy = y + hh / 2;
  const chain = new Path2D();
  chain.rect(x0, y0, x1 - x0, y1 - y0);
  chain.moveTo(cx, y0); chain.lineTo(cx, y1); chain.moveTo(x0, cy); chain.lineTo(x1, cy);
  chain.moveTo(x0, y0); chain.lineTo(x1, y1); chain.moveTo(x1, y0); chain.lineTo(x0, y1);
  g.lineWidth = 7; g.strokeStyle = AK.goldDark; g.stroke(chain);
  g.lineWidth = 4.5; g.strokeStyle = AK.gold; g.stroke(chain);
  g.setLineDash([3, 5]);
  g.lineWidth = 1.6; g.strokeStyle = AK.goldDark; g.stroke(chain);
  g.setLineDash([]);
  g.fillStyle = AK.green;
  g.beginPath(); g.arc(cx, cy, 7, 0, Math.PI * 2); g.fill();
  g.lineWidth = 2; g.strokeStyle = AK.gold; g.stroke();
}
function talon1945(g) {
  const f = P2('M478 852 C462 856 452 870 454 888 C444 900 440 922 450 940 C456 958 468 970 484 972 L500 960 C504 946 508 932 520 926 L512 902 C504 888 494 868 478 852 Z');
  g.fillStyle = AK.red; g.fill(f);
  g.lineWidth = 2.5; g.strokeStyle = AK.ink; g.stroke(f);
  g.strokeStyle = 'rgba(80,10,12,0.8)'; g.lineWidth = 2;
  for (const yy of [884, 904, 924, 944]) { g.beginPath(); g.moveTo(456, yy); g.quadraticCurveTo(472, yy + 6, 490, yy); g.stroke(); }
  g.fillStyle = AK.gold;
  for (const [cx, cy, a] of [[452, 860, -0.6], [474, 978, 2.2], [524, 930, 0.9]]) {
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.beginPath(); g.moveTo(-6, 6); g.quadraticCurveTo(0, -16, 14, -14); g.quadraticCurveTo(4, -8, 4, 8); g.closePath(); g.fill();
    g.lineWidth = 1.5; g.strokeStyle = AK.goldDark; g.stroke();
    g.restore();
  }
}
function yoke1945(g) {
  g.save();
  g.translate(402, 1068);
  g.rotate(0.77);
  // el yugo: la viga con las puntas vueltas hacia arriba y las dos gamellas (los arcos del cuello)
  const y = P2('M-150 -40 Q-156 -18 -136 -14 L-100 -22 Q0 -32 100 -22 L136 -14 Q156 -18 150 -40 Q168 -8 142 16 L94 16 A33 19 0 0 0 28 16 L-28 16 A33 19 0 0 0 -94 16 L-142 16 Q-168 -8 -150 -40 Z');
  g.fillStyle = AK.red; g.fill(y);
  g.lineWidth = 3.5; g.strokeStyle = AK.redDark; g.stroke(y);
  g.strokeStyle = 'rgba(240,120,100,0.7)'; g.lineWidth = 4;
  g.beginPath(); g.moveTo(-126, -16); g.quadraticCurveTo(0, -25, 126, -16); g.stroke();
  g.strokeStyle = AK.redDark; g.lineWidth = 2;
  for (const xx of [-61, 61]) { g.beginPath(); g.ellipse(xx, 16, 26, 12, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); }
  g.restore();
  // la cuerda que lo ata, en lazadas
  g.lineWidth = 2.6; g.strokeStyle = AK.redDark;
  g.beginPath(); g.moveTo(352, 1040); g.bezierCurveTo(300, 1090, 344, 1150, 382, 1112); g.bezierCurveTo(420, 1070, 470, 1000, 500, 1036); g.bezierCurveTo(522, 1066, 486, 1112, 446, 1094); g.stroke();
}
function arrows1945(g) {
  const tie = [898, 1102];
  const A = [[[905, 1228], [902, 972]], [[866, 1218], [936, 976]], [[833, 1196], [968, 992]], [[806, 1166], [996, 1026]], [[793, 1132], [1012, 1068]]];
  for (const [[tx, ty], [hx, hy]] of A) {
    const dx = hx - tx, dy = hy - ty, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
    g.lineWidth = 9; g.strokeStyle = AK.redDark;
    g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx - ux * 18, hy - uy * 18); g.stroke();
    g.lineWidth = 6; g.strokeStyle = AK.red;
    g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx - ux * 18, hy - uy * 18); g.stroke();
    g.fillStyle = AK.red; // la punta
    g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx - ux * 34 + nx * 13, hy - uy * 34 + ny * 13); g.lineTo(hx - ux * 26, hy - uy * 26); g.lineTo(hx - ux * 34 - nx * 13, hy - uy * 34 - ny * 13); g.closePath(); g.fill();
    g.lineWidth = 1.5; g.strokeStyle = AK.redDark; g.stroke();
    for (const sd of [-1, 1]) { // las plumas
      g.beginPath();
      g.moveTo(tx + ux * 2, ty + uy * 2);
      g.lineTo(tx - ux * 6 + nx * sd * 12, ty - uy * 6 + ny * sd * 12);
      g.lineTo(tx + ux * 22 + nx * sd * 12, ty + uy * 22 + ny * sd * 12);
      g.lineTo(tx + ux * 34, ty + uy * 34);
      g.closePath(); g.fill();
      g.lineWidth = 2.2; g.strokeStyle = '#5a090d'; g.stroke();
    }
  }
  // el lazo que las ata
  g.lineWidth = 3.5; g.strokeStyle = AK.redDark;
  g.beginPath(); g.ellipse(tie[0] + 60, tie[1] - 10, 66, 42, -0.3, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.ellipse(tie[0] - 50, tie[1] - 4, 44, 26, 0.4, 0.3, Math.PI * 1.8); g.stroke();
  g.fillStyle = AK.red;
  g.beginPath(); g.arc(tie[0], tie[1], 7, 0, Math.PI * 2); g.fill();
}
// columna de Hércules sobre las ondas, con su corona (imperial a la diestra, real a la siniestra)
// y la cinta con PLVS / VLTRA
function pillar1945(g, cx, side, word) {
  // las ondas
  g.fillStyle = AK.white;
  g.fillRect(cx - 84, 958, 168, 56);
  g.fillStyle = AK.blue;
  for (let i = 0; i < 3; i++) {
    const y0 = 962 + i * 17;
    g.beginPath();
    for (let k = 0; k <= 34; k++) g.lineTo(cx - 84 + k * (168 / 34), y0 + 3.5 * Math.sin((k / 34) * Math.PI * 6));
    for (let k = 34; k >= 0; k--) g.lineTo(cx - 84 + k * (168 / 34), y0 + 9 + 3.5 * Math.sin((k / 34) * Math.PI * 6));
    g.closePath(); g.fill();
  }
  const shade = g.createLinearGradient(cx - 30, 0, cx + 30, 0);
  shade.addColorStop(0, '#cfc9bc'); shade.addColorStop(0.35, '#faf7ef'); shade.addColorStop(0.7, '#e3ded2'); shade.addColorStop(1, '#a29b8e');
  g.fillStyle = shade;
  g.strokeStyle = AK.greyDark;
  g.lineWidth = 2.5;
  for (const [x0, y0, w, h] of [[cx - 46, 937, 92, 20], [cx - 38, 921, 76, 16], [cx - 29, 566, 58, 356], [cx - 38, 548, 76, 18], [cx - 46, 536, 92, 13]]) {
    g.fillRect(x0, y0, w, h); g.strokeRect(x0, y0, w, h);
  }
  // la corona
  const gold = g.createLinearGradient(0, 440, 0, 536);
  gold.addColorStop(0, AK.goldLight); gold.addColorStop(1, AK.goldDark);
  g.fillStyle = gold;
  g.fillRect(cx - 46, 514, 92, 22);
  g.strokeStyle = AK.goldDark; g.lineWidth = 2.5; g.strokeRect(cx - 46, 514, 92, 22);
  if (side < 0) { // imperial: bonete rojo, diademas y el orbe con la cruz
    g.fillStyle = AK.red;
    g.beginPath(); g.moveTo(cx - 36, 515); g.bezierCurveTo(cx - 38, 478, cx - 20, 466, cx, 466); g.bezierCurveTo(cx + 20, 466, cx + 38, 478, cx + 36, 515); g.closePath(); g.fill();
    g.lineWidth = 7; g.strokeStyle = gold;
    g.beginPath(); g.moveTo(cx - 44, 516); g.quadraticCurveTo(cx - 40, 470, cx, 462); g.quadraticCurveTo(cx + 40, 470, cx + 44, 516); g.stroke();
    g.beginPath(); g.moveTo(cx, 516); g.lineTo(cx, 462); g.stroke();
    g.fillStyle = gold;
    g.beginPath(); g.arc(cx, 454, 9, 0, Math.PI * 2); g.fill();
    g.fillRect(cx - 2.5, 432, 5, 16); g.fillRect(cx - 8, 437, 16, 5);
  } else { // real: florones
    g.fillStyle = gold;
    for (const k of [-38, -19, 0, 19, 38]) {
      g.beginPath(); g.moveTo(cx + k - 7, 515); g.quadraticCurveTo(cx + k - 9, 500, cx + k, 494); g.quadraticCurveTo(cx + k + 9, 500, cx + k + 7, 515); g.closePath(); g.fill();
      g.strokeStyle = AK.goldDark; g.lineWidth = 1.5; g.stroke();
    }
  }
  g.fillStyle = AK.green;
  g.beginPath(); g.arc(cx, 525, 5, 0, Math.PI * 2); g.fill();
  // la cinta: los cabos de atrás, más oscuros, y el tramo de delante con la palabra
  g.fillStyle = AK.redDark;
  g.beginPath(); g.moveTo(cx - side * 26, 612); g.bezierCurveTo(cx - side * 64, 604, cx - side * 78, 626, cx - side * 74, 650); g.lineTo(cx - side * 72, 690); g.bezierCurveTo(cx - side * 60, 680, cx - side * 44, 676, cx - side * 26, 680); g.closePath(); g.fill();
  g.fillStyle = AK.red;
  g.beginPath(); g.moveTo(cx + side * 48, 792); g.bezierCurveTo(cx + side * 82, 798, cx + side * 84, 834, cx + side * 72, 872); g.lineTo(cx + side * 30, 880); g.bezierCurveTo(cx + side * 40, 852, cx + side * 38, 822, cx + side * 20, 806); g.closePath(); g.fill();
  g.strokeStyle = AK.redDark; g.lineWidth = 2.5; g.stroke();
  const A = [cx + side * 50, 668], B = [cx - side * 52, 792];
  const ang = Math.atan2(B[1] - A[1], B[0] - A[0]), hw = 22, nx = -Math.sin(ang) * hw, ny = Math.cos(ang) * hw;
  g.beginPath(); g.moveTo(A[0] + nx, A[1] + ny); g.lineTo(B[0] + nx, B[1] + ny); g.lineTo(B[0] - nx, B[1] - ny); g.lineTo(A[0] - nx, A[1] - ny); g.closePath();
  g.fillStyle = AK.red; g.fill();
  g.strokeStyle = AK.redDark; g.lineWidth = 2.5; g.stroke();
  g.save();
  g.translate((A[0] + B[0]) / 2, (A[1] + B[1]) / 2);
  g.rotate(side < 0 ? ang : ang - Math.PI);
  g.fillStyle = AK.ink;
  g.font = `bold 34px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(word, 0, 2);
  g.restore();
}

// ---------------------------------------------------------------------------
// Medidas y rincones de dorso (uv) de los papeles sueltos
// ---------------------------------------------------------------------------
const spec = (d) => ({ size: d.size, px: d.px, back: uvOf(d.back, d.px[0], d.px[1]) });
export const PAPER = {
  bill: spec(BILL), padron: spec(PADRON), baptism: spec(BAPTISM), permit: spec(PERMIT), typed: spec(TYPED), note: spec(NOTE),
};
