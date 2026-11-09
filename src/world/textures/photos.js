// Fotos y estampas: retratos sepia, la foto suelta, fotos reales envejecidas, el óleo con su
// craquelado, láminas giradas, el calendario con su estampa y las estampas de época.
import { mulberry32, valueNoise2D, fbm } from '../../lib/noise.js';
import { SERIF, makeCanvas, canvasTexture, V, noiseCanvas, drawCrack, risingDamp, agePaper, drawCover } from './common.js';
import { calendarTexture } from './devotion.js';

// ---------------------------------------------------------------------------
// Retratos sepia (para el marco ovalado de Poly Haven; flipY=false como glTF).
// La foto ocupa x ∈ [147, 877] de un lienzo de 1024×1024.
// ---------------------------------------------------------------------------
export function portraitTexture(kind = 'abuela', seed = 1) {
  const S = 1024, c = makeCanvas(S, S), x = c.getContext('2d');
  const rnd = mulberry32(seed);
  const cx = 512;
  // fondo de estudio
  const bg = x.createRadialGradient(cx, 380, 60, cx, 520, 640);
  if (kind === 'comunion') {
    bg.addColorStop(0, '#8a7a62'); bg.addColorStop(1, '#241c14');
  } else {
    bg.addColorStop(0, '#b9a582'); bg.addColorStop(1, '#3a2e22');
  }
  x.fillStyle = bg;
  x.fillRect(0, 0, S, S);

  const skin = '#c7a988', skinD = '#8f7354', dark = '#1f1914';
  const face = (fx, fy, rx, ry, opts = {}) => {
    const g = x.createRadialGradient(fx - rx * 0.15, fy - ry * 0.1, rx * 0.2, fx, fy, rx * 1.15);
    g.addColorStop(0, opts.light || '#d6bb98');
    g.addColorStop(0.7, skin);
    g.addColorStop(1, skinD);
    x.fillStyle = g;
    x.beginPath(); x.ellipse(fx, fy, rx, ry, 0, 0, Math.PI * 2); x.fill();
    // cuencas de los ojos
    for (const s of [-1, 1]) {
      const ex = fx + s * rx * 0.38, ey = fy - ry * 0.08;
      const eg = x.createRadialGradient(ex, ey, 2, ex, ey, rx * 0.34);
      eg.addColorStop(0, 'rgba(60,45,32,0.75)');
      eg.addColorStop(1, 'rgba(60,45,32,0)');
      x.fillStyle = eg;
      x.beginPath(); x.ellipse(ex, ey, rx * 0.34, ry * 0.2, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = 'rgba(225,212,190,0.75)';
      x.beginPath(); x.ellipse(ex, ey, rx * 0.15, ry * 0.045, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#120d0a';
      x.beginPath(); x.arc(ex + s * 1, ey, rx * 0.075, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(30,22,16,0.8)';
      x.lineWidth = opts.brow || 5;
      x.beginPath(); x.ellipse(ex, ey - ry * 0.13, rx * 0.2, ry * 0.05, 0, Math.PI * 1.1, Math.PI * 1.9); x.stroke();
    }
    // nariz y boca
    x.strokeStyle = 'rgba(70,52,38,0.55)';
    x.lineWidth = 4;
    x.beginPath(); x.moveTo(fx + rx * 0.06, fy - ry * 0.02); x.quadraticCurveTo(fx + rx * 0.14, fy + ry * 0.22, fx + rx * 0.02, fy + ry * 0.26); x.stroke();
    x.fillStyle = 'rgba(50,36,26,0.6)';
    x.beginPath(); x.ellipse(fx - rx * 0.08, fy + ry * 0.27, rx * 0.04, ry * 0.02, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(fx + rx * 0.1, fy + ry * 0.27, rx * 0.04, ry * 0.02, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(55,35,28,0.85)';
    x.lineWidth = 5;
    x.beginPath(); x.moveTo(fx - rx * 0.24, fy + ry * 0.47); x.quadraticCurveTo(fx, fy + ry * (opts.smile ? 0.5 : 0.43), fx + rx * 0.24, fy + ry * 0.48); x.stroke();
    if (opts.old) {
      x.strokeStyle = 'rgba(70,50,36,0.4)';
      x.lineWidth = 3;
      for (const s of [-1, 1]) {
        x.beginPath(); x.moveTo(fx + s * rx * 0.22, fy + ry * 0.18); x.quadraticCurveTo(fx + s * rx * 0.36, fy + ry * 0.4, fx + s * rx * 0.28, fy + ry * 0.58); x.stroke();
        x.beginPath(); x.moveTo(fx + s * rx * 0.55, fy - ry * 0.1); x.lineTo(fx + s * rx * 0.68, fy - ry * 0.14); x.stroke();
      }
    }
  };

  if (kind === 'abuela') {
    x.fillStyle = dark;
    x.beginPath();
    x.moveTo(250, 1024); x.quadraticCurveTo(268, 760, 380, 715); x.lineTo(644, 715); x.quadraticCurveTo(756, 760, 774, 1024); x.fill();
    x.fillStyle = '#b39674';
    x.fillRect(470, 640, 84, 90);
    // pañuelo negro de luto
    x.fillStyle = '#16120f';
    x.beginPath(); x.ellipse(cx, 455, 160, 205, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(430, 640); x.lineTo(512, 720); x.lineTo(594, 640); x.fill();
    face(cx, 470, 104, 138, { old: true, brow: 4 });
    x.fillStyle = '#7d7468';
    x.beginPath(); x.ellipse(cx, 352, 98, 34, 0, Math.PI, 0); x.fill();
  } else if (kind === 'abuelo') {
    x.fillStyle = '#26201a';
    x.beginPath(); x.moveTo(230, 1024); x.quadraticCurveTo(250, 760, 370, 715); x.lineTo(654, 715); x.quadraticCurveTo(774, 760, 794, 1024); x.fill();
    x.fillStyle = '#d8cdb8';
    x.beginPath(); x.moveTo(440, 700); x.lineTo(512, 830); x.lineTo(584, 700); x.fill();
    x.strokeStyle = '#3d342a';
    x.lineWidth = 6;
    x.beginPath(); x.moveTo(400, 720); x.lineTo(500, 900); x.moveTo(624, 720); x.lineTo(524, 900); x.stroke();
    x.fillStyle = '#b39674';
    x.fillRect(466, 620, 92, 95);
    for (const s of [-1, 1]) {
      x.fillStyle = '#ab8e6c';
      x.beginPath(); x.ellipse(cx + s * 112, 485, 20, 34, 0, 0, Math.PI * 2); x.fill();
    }
    face(cx, 480, 110, 142, { old: true, brow: 7 });
    // bigote
    x.fillStyle = '#2b241d';
    x.beginPath(); x.ellipse(cx - 32, 548, 38, 13, 0.18, 0, Math.PI * 2); x.ellipse(cx + 32, 548, 38, 13, -0.18, 0, Math.PI * 2); x.fill();
    // boina
    x.fillStyle = '#17130f';
    x.beginPath(); x.ellipse(cx + 10, 355, 150, 52, -0.08, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(cx, 378, 116, 30, 0, 0, Math.PI); x.fill();
    x.fillRect(cx + 4, 296, 8, 14);
  } else {
    // niña de primera comunión
    x.fillStyle = '#d9d0c0';
    x.beginPath(); x.moveTo(240, 1024); x.quadraticCurveTo(270, 760, 390, 705); x.lineTo(634, 705); x.quadraticCurveTo(754, 760, 784, 1024); x.fill();
    // velo
    const vg = x.createLinearGradient(0, 300, 0, 900);
    vg.addColorStop(0, 'rgba(235,228,214,0.95)');
    vg.addColorStop(1, 'rgba(235,228,214,0.35)');
    x.fillStyle = vg;
    x.beginPath(); x.moveTo(cx, 300); x.bezierCurveTo(330, 320, 300, 700, 280, 900); x.lineTo(744, 900); x.bezierCurveTo(724, 700, 694, 320, cx, 300); x.fill();
    x.fillStyle = '#c4a98a';
    x.fillRect(478, 620, 68, 80);
    x.fillStyle = '#2a211a';
    x.beginPath(); x.ellipse(cx, 450, 112, 128, 0, Math.PI, 0); x.fill();
    face(cx, 480, 92, 116, { light: '#e2c9a8', brow: 4 });
    // corona de flores
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * (1.05 + (i / 10) * 0.9);
      x.fillStyle = '#efe8da';
      x.beginPath(); x.arc(cx + Math.cos(a) * 100, 452 + Math.sin(a) * 112, 12, 0, Math.PI * 2); x.fill();
    }
    // manos juntas rezando con rosario
    x.fillStyle = '#c9ad8c';
    x.beginPath(); x.ellipse(cx, 880, 46, 70, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(80,60,44,0.6)';
    x.lineWidth = 3;
    x.beginPath(); x.moveTo(cx, 815); x.lineTo(cx, 945); x.stroke();
    x.fillStyle = '#3a2c20';
    for (let i = 0; i < 14; i++) { x.beginPath(); x.arc(cx - 40 + i * 2, 900 + i * 8, 4, 0, Math.PI * 2); x.fill(); }
  }

  // acabado fotográfico antiguo
  const tmp = makeCanvas(S, S), t = tmp.getContext('2d');
  t.filter = 'blur(3px)';
  t.drawImage(c, 0, 0);
  x.clearRect(0, 0, S, S);
  x.drawImage(tmp, 0, 0);
  x.globalCompositeOperation = 'color';
  x.fillStyle = '#8a6a44';
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'screen';
  x.fillStyle = 'rgba(70,52,30,0.25)';
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'multiply';
  const vg2 = x.createRadialGradient(cx, 500, 200, cx, 512, 560);
  vg2.addColorStop(0, 'rgba(255,255,255,1)');
  vg2.addColorStop(1, 'rgba(80,60,40,1)');
  x.fillStyle = vg2;
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'overlay';
  x.globalAlpha = 0.35;
  x.drawImage(noiseCanvas(256, 256, { sx: 128, sy: 128, octaves: 1, seed: seed + 5, lo: 0.3, hi: 0.7 }), 0, 0, S, S);
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 30; i++) {
    x.fillStyle = `rgba(140,95,50,${0.2 + rnd() * 0.35})`;
    x.beginPath(); x.arc(147 + rnd() * 730, rnd() * S, 2 + rnd() * 7, 0, Math.PI * 2); x.fill();
  }
  x.globalCompositeOperation = 'source-over';
  x.strokeStyle = 'rgba(235,225,205,0.35)';
  x.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const sx0 = 147 + rnd() * 730, sy0 = rnd() * S;
    x.beginPath(); x.moveTo(sx0, sy0); x.lineTo(sx0 + (rnd() - 0.5) * 200, sy0 + rnd() * 300); x.stroke();
  }
  return canvasTexture(c, { flipY: false });
}

// Foto suelta con borde blanco, a partir del lienzo de un retrato ovalado
// Foto suelta: la cara en la mitad izquierda del lienzo y el dorso en la derecha
export function loosePhotoTexture(portraitTex, seed = 7) {
  const src = portraitTex.image;
  const W = 384, H = 512, c = makeCanvas(2 * W, H), x = c.getContext('2d');
  x.fillStyle = '#e9e0cb';
  x.fillRect(0, 0, W, H);
  x.drawImage(src, 147, 40, 730, 944, 22, 22, W - 44, H - 70);
  x.fillStyle = '#5a4630';
  x.font = `italic 16px ${SERIF}`;
  x.textAlign = 'center';
  x.fillText('Valdeperal, mayo de 1952', W / 2, H - 20);
  agePaper(x, W, H, seed, 2.5);
  // dorso: cartulina, sello del estudio, lápiz y restos del álbum
  x.save();
  x.translate(W, 0);
  x.fillStyle = '#ddd3bb';
  x.fillRect(0, 0, W, H);
  x.save();
  x.translate(W / 2, H * 0.66);
  x.rotate(-0.1);
  x.strokeStyle = x.fillStyle = 'rgba(88,58,118,0.5)';
  x.lineWidth = 3;
  x.beginPath(); x.ellipse(0, 0, 118, 60, 0, 0, Math.PI * 2); x.stroke();
  x.textAlign = 'center';
  x.font = `bold 21px ${SERIF}`; x.fillText('FOTOGRAFÍA', 0, -12);
  x.font = `bold 25px ${SERIF}`; x.fillText('MODERNA', 0, 16);
  x.font = `15px ${SERIF}`; x.fillText('LEÓN', 0, 38);
  x.restore();
  x.fillStyle = 'rgba(72,66,60,0.7)';
  x.font = `italic 24px ${SERIF}`;
  x.textAlign = 'left';
  x.fillText('1.ª Comunión', 46, 96);
  x.fillText('mayo de 1952', 70, 128);
  for (const cx of [34, W - 34]) { // cola y papel negro arrancado del álbum
    x.fillStyle = 'rgba(122,86,40,0.45)'; x.fillRect(cx - 28, 14, 56, 40);
    x.fillStyle = 'rgba(24,21,19,0.85)'; x.fillRect(cx - 20, 20, 34, 16);
  }
  agePaper(x, W, H, seed + 1, 2);
  x.restore();
  const t = canvasTexture(c);
  return t;
}

// envejecido fotográfico común (sepia, viñeta, grano, manchas, arañazos)
function agePhoto(x, S, seed, cx = 512, cy = 512, rad = 560, region = [147, 0, 730, 1024]) {
  const rnd = mulberry32(seed);
  x.globalCompositeOperation = 'color'; // sepia menos naranja: la vela y el ACES ya calientan
  x.globalAlpha = 0.82;
  x.fillStyle = '#7e6a54';
  x.fillRect(0, 0, S, S);
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'lighten'; // plata desvaída: el negro ya no es negro
  x.fillStyle = 'rgb(40,32,25)';
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'darken'; // ni el blanco es blanco
  x.fillStyle = 'rgb(226,210,180)';
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'multiply';
  const vg = x.createRadialGradient(cx, cy, rad * 0.36, cx, cy, rad);
  vg.addColorStop(0, 'rgba(255,255,255,1)');
  vg.addColorStop(1, 'rgba(80,60,40,1)');
  x.fillStyle = vg;
  x.fillRect(0, 0, S, S);
  x.globalCompositeOperation = 'overlay';
  x.globalAlpha = 0.3;
  x.drawImage(noiseCanvas(256, 256, { sx: 128, sy: 128, octaves: 1, seed: seed + 5, lo: 0.3, hi: 0.7 }), 0, 0, S, S);
  x.globalAlpha = 1;
  x.globalCompositeOperation = 'multiply';
  const [rx, ry, rw, rh] = region;
  for (let i = 0; i < 26; i++) {
    x.fillStyle = `rgba(140,95,50,${0.2 + rnd() * 0.35})`;
    x.beginPath(); x.arc(rx + rnd() * rw, ry + rnd() * rh, 2 + rnd() * 7, 0, Math.PI * 2); x.fill();
  }
  x.globalCompositeOperation = 'source-over';
  x.strokeStyle = 'rgba(235,225,205,0.3)';
  x.lineWidth = 1.5;
  for (let i = 0; i < 5; i++) {
    const sx0 = rx + rnd() * rw, sy0 = ry + rnd() * rh;
    x.beginPath(); x.moveTo(sx0, sy0); x.lineTo(sx0 + (rnd() - 0.5) * 200, sy0 + rnd() * 300); x.stroke();
  }
}

// retrato real → marco ovalado (contenido en x ∈ [147, 877] de 1024²)
export function photoPortraitTexture(img, seed = 1) {
  const S = 1024, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#3a2e22';
  x.fillRect(0, 0, S, S);
  x.filter = 'blur(0.6px) contrast(1.05)';
  drawCover(x, img, 147, 0, 730, 1024, 0.38);
  x.filter = 'none';
  agePhoto(x, S, seed);
  return canvasTexture(c, { flipY: false });
}

// cuadro real de ánimas → lienzo del marco dorado (región x 33..992, y 128..840)
// grime: mugre de las grietas del craquelado (lienzo del mismo tamaño que el mapa de normales)
export function paintingTexture(img, seed = 161, grime = null) {
  const S = 1024, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#2a1f17';
  x.fillRect(0, 0, S, S);
  const W = 959, H = 712, p = makeCanvas(W, H), g = p.getContext('2d');
  drawCover(g, img, 0, 0, W, H, 0.5);
  const rnd = mulberry32(seed);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(170,135,80,0.55)';
  g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 640);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(1, 'rgba(60,40,25,1)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  if (!grime) {
    g.strokeStyle = 'rgba(30,20,12,0.45)';
    for (let i = 0; i < 70; i++) drawCrack(g, rnd, rnd() * W, rnd() * H, rnd() * Math.PI * 2, 40 + rnd() * 120, 0.8, 1);
  }
  g.globalCompositeOperation = 'source-over';
  x.drawImage(p, 33, 128, W, H);
  if (grime) x.drawImage(grime, 0, 0, S, S); // mugre en las grietas, alineada con el mapa de normales
  return canvasTexture(c, { flipY: false });
}

// Craquelado de óleo viejo: red de grietas finas (celdas de Worley deformadas) que solo se
// abre a parches, como en un lienzo de verdad. height = grietas apenas hundidas, para un mapa de
// normales muy suave; grime = la mugre metida en ellas (lo que de verdad se ve).
// La deformación y los parches se calculan en una rejilla gruesa e interpolada (carga rápida).
export function craquelure(S = 1024, seed = 5, cell = 12) {
  const rnd = mulberry32(seed), wob = valueNoise2D(seed + 1);
  const G = Math.ceil(S / cell), P = new Float32Array(G * G * 2);
  for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) {
    P[(j * G + i) * 2] = (i + 0.15 + 0.7 * rnd()) * cell;
    P[(j * G + i) * 2 + 1] = (j + 0.15 + 0.7 * rnd()) * cell;
  }
  const k = S / 512, GS = 16, gn = Math.ceil(S / GS) + 2; // rejilla gruesa cada 16 px
  const WX = new Float32Array(gn * gn), WY = new Float32Array(gn * gn), PM = new Float32Array(gn * gn);
  for (let j = 0; j < gn; j++) for (let i = 0; i < gn; i++) {
    const x = i * GS, y = j * GS, o = j * gn + i;
    WX[o] = (fbm(wob, x / (48 * k), y / (48 * k), 2) - 0.5) * cell;
    WY[o] = (fbm(wob, x / (48 * k) + 7.3, y / (48 * k) + 3.1, 2) - 0.5) * cell;
    PM[o] = Math.max(0, Math.min(1, (fbm(wob, x / (170 * k) + 11, y / (170 * k), 3) - 0.42) / 0.24)); // dónde se abre
  }
  const bil = (A, x, y) => {
    const fx = x / GS, fy = y / GS, i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * gn + i;
    return A[o] + (A[o + 1] - A[o]) * u + (A[o + gn] - A[o]) * v + (A[o] - A[o + 1] - A[o + gn] + A[o + gn + 1]) * u * v;
  };
  const hc = makeCanvas(S, S), gc = makeCanvas(S, S);
  const hd = hc.getContext('2d').createImageData(S, S), gd = gc.getContext('2d').createImageData(S, S);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const wx = x + bil(WX, x, y), wy = y + bil(WY, x, y), patch = bil(PM, x, y);
      const ci = Math.floor(wx / cell), cj = Math.floor(wy / cell);
      let f1 = 1e9, f2 = 1e9;
      for (let b = cj - 1; b <= cj + 1; b++) {
        for (let a = ci - 1; a <= ci + 1; a++) {
          const ia = ((a % G) + G) % G, jb = ((b % G) + G) % G, o = (jb * G + ia) * 2;
          const dx = P[o] + (a - ia) * cell - wx, dy = P[o + 1] + (b - jb) * cell - wy, d2 = dx * dx + dy * dy;
          if (d2 < f1) { f2 = f1; f1 = d2; } else if (d2 < f2) f2 = d2;
        }
      }
      const crack = Math.max(0, 1 - (Math.sqrt(f2) - Math.sqrt(f1)) / 0.75); // 1 en la grieta, finísima
      const i = (y * S + x) * 4, hv = 255 * (1 - 0.45 * crack * (0.3 + 0.7 * patch));
      hd.data[i] = hd.data[i + 1] = hd.data[i + 2] = hv; hd.data[i + 3] = 255;
      gd.data[i] = 22; gd.data[i + 1] = 15; gd.data[i + 2] = 9; gd.data[i + 3] = 60 * crack * (0.15 + 0.85 * patch);
    }
  }
  hc.getContext('2d').putImageData(hd, 0, 0);
  gc.getContext('2d').putImageData(gd, 0, 0);
  return { height: hc, grime: gc };
}

// lámina vertical en el marco dorado girado 90°: se pinta rotada en la región del lienzo
export function rotatedPrintTexture(img, seed = 171) {
  const S = 1024, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#2a1f17';
  x.fillRect(0, 0, S, S);
  const W = 712, H = 959, p = makeCanvas(W, H), g = p.getContext('2d');
  g.filter = 'saturate(0.62) contrast(0.88) brightness(0.97)';
  drawCover(g, img, 0, 0, W, H, 0.45);
  g.filter = 'none';
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(222,198,150,0.42)';
  g.fillRect(0, 0, W, H);
  agePrint(g, W, H, mulberry32(seed), { soot: 0.55, tide: 0.07 });
  g.globalCompositeOperation = 'source-over';
  x.save();
  x.translate(992, 128);
  x.rotate(Math.PI / 2);
  x.drawImage(p, 0, 0, W, H);
  x.restore();
  return canvasTexture(c, { flipY: false });
}

// imagen real para la estampa del calendario
export function calendarWithPicture(img) {
  const t = calendarTexture();
  const c = t.image, x = c.getContext('2d');
  x.save();
  x.filter = 'saturate(0.55) sepia(0.25) contrast(0.95)';
  drawCover(x, img, 40, 40, c.width - 80, 260, 0.5);
  x.restore();
  x.strokeStyle = '#3a3a3a';
  x.lineWidth = 2;
  x.strokeRect(40, 40, c.width - 80, 260);
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = 'rgb(232,218,186)';
  x.fillRect(40, 40, c.width - 80, 260);
  x.globalCompositeOperation = 'source-over';
  t.needsUpdate = true;
  return t;
}

// Imagen real envejecida a su proporción original (para marcos sencillos y cajones).
//  kind 'print' → cromo/estampa religiosa (amarillea y se aclara)
//  kind 'photo' → foto de estudio en sepia con viñeta
//  kind 'paper' → periódico o pliego viejo (amarillo, dobleces, manchas)
// Envejece una estampa o foto ya pintada (W×H): tintas apagadas (negros levantados, blancos de
// papel viejo), borde tostado (ácido del cartón y polvo que entra por el marco), hollín arriba,
// cerco de agua abajo, foxing en corros, fibra del papel y cagadas de mosca.
function agePrint(x, W, H, rnd, { lift = [44, 34, 24], cap = [226, 210, 176], tide = 0, soot = 0.35, fox = 1, k = W / 512 } = {}) {
  x.globalCompositeOperation = 'lighten';
  x.fillStyle = `rgb(${lift})`;
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'darken';
  x.fillStyle = `rgb(${cap})`;
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'multiply';
  const e = Math.min(W, H) * 0.07;
  for (const [a, b, c, d, rx, ry, rw, rh] of [[0, 0, e, 0, 0, 0, e, H], [W, 0, W - e, 0, W - e, 0, e, H], [0, 0, 0, e, 0, 0, W, e], [0, H, 0, H - 1.5 * e, 0, H - 1.5 * e, W, 1.5 * e]]) {
    const g = x.createLinearGradient(a, b, c, d);
    g.addColorStop(0, 'rgb(158,124,80)');
    g.addColorStop(0.3, 'rgb(214,192,152)');
    g.addColorStop(1, 'rgb(255,255,255)');
    x.fillStyle = g;
    x.fillRect(rx, ry, rw, rh);
  }
  if (soot > 0) {
    const g = x.createLinearGradient(0, 0, 0, H * 0.45);
    g.addColorStop(0, `rgba(118,98,76,${soot})`);
    g.addColorStop(1, 'rgba(118,98,76,0)');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H * 0.45);
  }
  if (tide > 0) risingDamp(x, rnd, -W * 0.15 + rnd() * W * 0.2, W * (0.75 + rnd() * 0.4), H, H * tide, V(0.92, 0.86, 0.74), V(0.6, 0.48, 0.32, 0.8));
  for (let n = 0; n < 3 + 3 * fox; n++) {
    const cx = rnd() * W, cy = rnd() * H, sp = (12 + rnd() * 40) * k;
    for (let i = 0; i < 5 + rnd() * 10; i++) {
      const px = cx + (rnd() - 0.5) * 2 * sp, py = cy + (rnd() - 0.5) * 2 * sp, r = (0.8 + rnd() * rnd() * 4.5) * k * 2.2;
      const g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(120,70,30,${0.45 + rnd() * 0.35})`);
      g.addColorStop(0.4, 'rgba(168,118,64,0.3)');
      g.addColorStop(1, 'rgba(205,165,105,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, 2 * r, 2 * r);
    }
  }
  x.fillStyle = x.createPattern(noiseCanvas(128, 128, { sx: 32, sy: 32, octaves: 2, seed: 1 + Math.floor(rnd() * 999), lo: 0.92, hi: 1, period: 32 }), 'repeat');
  x.fillRect(0, 0, W, H);
  x.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 45 * fox; i++) {
    x.fillStyle = `rgba(38,26,16,${0.5 + rnd() * 0.4})`;
    x.beginPath(); x.arc(rnd() * W, rnd() * rnd() * H, (0.45 + rnd() * 0.8) * k, 0, Math.PI * 2); x.fill();
  }
}

export function agedImageTexture(img, { kind = 'print', seed = 1, max = 512, tide = 0, soot = 0.35 } = {}) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const W = Math.max(32, Math.round(img.width * k)), H = Math.max(32, Math.round(img.height * k));
  const c = makeCanvas(W, H), x = c.getContext('2d');
  const rnd = mulberry32(seed);
  x.filter = kind === 'photo' ? 'grayscale(1) contrast(1.02) blur(0.4px)' : kind === 'paper' ? 'grayscale(0.6) contrast(0.9)' : 'saturate(0.62) contrast(0.88) brightness(0.97)';
  x.drawImage(img, 0, 0, W, H);
  x.filter = 'none';
  x.globalCompositeOperation = 'multiply';
  if (kind === 'paper') { // periódico o pliego viejo (como antes)
    x.fillStyle = 'rgba(228,205,150,0.75)';
    x.fillRect(0, 0, W, H);
    const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) * 0.56);
    v.addColorStop(0, 'rgba(255,255,255,1)');
    v.addColorStop(1, 'rgba(150,115,70,1)');
    x.fillStyle = v;
    x.fillRect(0, 0, W, H);
    for (let i = 0; i < 40; i++) {
      x.fillStyle = `rgba(140,95,50,${0.12 + rnd() * 0.3})`;
      x.beginPath(); x.arc(rnd() * W, rnd() * H, (1 + rnd() * 4) * (W / 512), 0, Math.PI * 2); x.fill();
    }
    x.fillStyle = 'rgba(120,95,60,0.35)';
    x.fillRect(W / 2 - 1, 0, 2, H);
    x.fillRect(0, H * 0.5 - 1, W, 2);
    const cx = W * (0.25 + rnd() * 0.5), cy = H * (0.3 + rnd() * 0.4), rr = W * (0.12 + rnd() * 0.08);
    x.strokeStyle = 'rgba(130,95,55,0.35)';
    x.lineWidth = 3;
    x.beginPath(); x.ellipse(cx, cy, rr, rr * 0.85, rnd(), 0, Math.PI * 2); x.stroke();
    x.globalCompositeOperation = 'screen';
    x.fillStyle = 'rgba(50,40,28,0.1)';
    x.fillRect(0, 0, W, H);
  } else {
    const photo = kind === 'photo';
    if (photo) { // virado a sepia sin pasarse de naranja (la vela ya calienta)
      x.globalCompositeOperation = 'color';
      x.globalAlpha = 0.8;
      x.fillStyle = '#806a50';
      x.fillRect(0, 0, W, H);
      x.globalAlpha = 1;
      x.globalCompositeOperation = 'multiply';
    }
    x.fillStyle = photo ? 'rgba(232,214,182,0.45)' : 'rgba(222,198,150,0.42)'; // barniz y papel amarillentos
    x.fillRect(0, 0, W, H);
    if (photo) { // viñeta suave de estudio
      const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.56);
      v.addColorStop(0, 'rgba(255,255,255,1)');
      v.addColorStop(1, 'rgba(130,104,74,1)');
      x.fillStyle = v;
      x.fillRect(0, 0, W, H);
    }
    agePrint(x, W, H, rnd, { tide, soot: photo ? 0.12 : soot, lift: photo ? [34, 28, 22] : [44, 34, 24], fox: photo ? 0.6 : 1 });
  }
  x.globalCompositeOperation = 'source-over';
  const t = canvasTexture(c, { aniso: 4 });
  t.userData = { aspect: W / H };
  return t;
}
