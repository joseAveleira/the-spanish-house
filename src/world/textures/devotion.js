// Papeles y devociones: manto y halo de la Virgen, INRI, recordatorio, calendario, placa del
// Sagrado Corazón, el cuadro de las Ánimas (de repuesto) y la caja de cerillas.
import { mulberry32 } from '../../lib/noise.js';
import { EN } from '../../i18n.js';
import { SERIF, makeCanvas, canvasTexture, noiseCanvas, blobPath, drawCrack, agePaper } from './common.js';

export function mantleTexture() {
  const c = makeCanvas(256, 512), x = c.getContext('2d');
  x.fillStyle = '#1c2a57';
  x.fillRect(0, 0, 256, 512);
  x.globalCompositeOperation = 'multiply';
  x.drawImage(noiseCanvas(64, 128, { sx: 4, sy: 8, seed: 111, lo: 0.7, hi: 1 }), 0, 0, 256, 512);
  x.globalCompositeOperation = 'source-over';
  x.fillStyle = '#c9a24a';
  x.fillRect(0, 470, 256, 22);
  x.fillStyle = '#e6cf8a';
  for (let i = 0; i < 256; i += 16) {
    x.beginPath(); x.arc(i + 8, 481, 4, 0, Math.PI * 2); x.fill();
  }
  const rnd = mulberry32(112);
  for (let i = 0; i < 40; i++) {
    const px = rnd() * 256, py = 40 + rnd() * 400;
    x.save();
    x.translate(px, py);
    x.fillStyle = '#d8b863';
    for (let k = 0; k < 5; k++) {
      x.rotate((Math.PI * 2) / 5);
      x.fillRect(-1, 0, 2, 6);
    }
    x.restore();
  }
  return canvasTexture(c);
}

export function haloTexture() {
  const S = 256, c = makeCanvas(S, S), x = c.getContext('2d');
  x.translate(S / 2, S / 2);
  for (let i = 0; i < 36; i++) {
    x.rotate((Math.PI * 2) / 36);
    x.fillStyle = i % 2 ? '#e2c46c' : '#b8913c';
    x.beginPath();
    x.moveTo(-3, 30);
    x.lineTo(0, i % 2 ? 122 : 100);
    x.lineTo(3, 30);
    x.fill();
  }
  x.fillStyle = '#d9b860';
  x.beginPath(); x.arc(0, 0, 34, 0, Math.PI * 2); x.fill();
  return canvasTexture(c);
}

export function inriTexture() {
  const c = makeCanvas(128, 48), x = c.getContext('2d');
  x.fillStyle = '#d8c79c';
  x.fillRect(0, 0, 128, 48);
  x.fillStyle = '#3a2a18';
  x.font = `bold 30px ${SERIF}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText('INRI', 64, 26);
  return canvasTexture(c);
}

export function memorialCardTexture() {
  const W = 512, H = 768, c = makeCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#f1ead8';
  x.fillRect(0, 0, W, H);
  x.strokeStyle = '#111';
  x.lineWidth = 16;
  x.strokeRect(18, 18, W - 36, H - 36);
  x.lineWidth = 2;
  x.strokeRect(38, 38, W - 76, H - 76);
  x.fillStyle = '#111';
  x.fillRect(W / 2 - 4, 70, 8, 64);
  x.fillRect(W / 2 - 24, 88, 48, 8);
  x.textAlign = 'center';
  const lines = EN ? [
    ['italic 24px', 'Pray to God in charity', 190],
    ['italic 24px', 'for the soul of', 222],
    ['bold 30px', 'MRS ROSARIO ALONSO PRIETO', 285],
    ['22px', 'who died in Valdeperal', 345],
    ['22px', 'on 2 November 1974,', 378],
    ['22px', 'aged 62,', 411],
    ['22px', 'having received', 444],
    ['22px', 'the Holy Sacraments.', 477],
    ['bold 34px', 'R. I. P.', 548],
    ['italic 19px', 'Her daughter, granddaughter and family', 620],
    ['italic 19px', 'ask for a prayer for her soul.', 648],
  ] : [
    ['italic 24px', 'Rogad a Dios en caridad', 190],
    ['italic 24px', 'por el alma de', 222],
    ['bold 30px', 'D.ª ROSARIO ALONSO PRIETO', 285],
    ['22px', 'que falleció en Valdeperal', 345],
    ['22px', 'el día 2 de noviembre de 1974,', 378],
    ['22px', 'a los 62 años de edad,', 411],
    ['22px', 'habiendo recibido los', 444],
    ['22px', 'Santos Sacramentos.', 477],
    ['bold 34px', 'D. E. P.', 548],
    ['italic 19px', 'Su hija, nieta y demás familia', 620],
    ['italic 19px', 'ruegan una oración por su alma.', 648],
  ];
  for (const [f, t, y] of lines) {
    x.font = `${f} ${SERIF}`;
    x.fillText(t, W / 2, y);
  }
  agePaper(x, W, H, 131, 0.3, 0.3); // impreso para este entierro: casi nuevo
  return canvasTexture(c, { aniso: 16 });
}

export function calendarTexture() {
  const W = 512, H = 820, c = makeCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#efe6cf';
  x.fillRect(0, 0, W, H);
  // restos de hojas arrancadas
  x.fillStyle = '#e4d9bd';
  const rnd = mulberry32(141);
  x.beginPath();
  x.moveTo(0, 0);
  for (let i = 0; i <= 32; i++) x.lineTo((i / 32) * W, 14 + rnd() * 10);
  x.lineTo(W, 0);
  x.fill();
  // estampa: paisaje con iglesia y espadaña
  const sky = x.createLinearGradient(0, 40, 0, 300);
  sky.addColorStop(0, '#7f97a8');
  sky.addColorStop(1, '#d9c7a0');
  x.fillStyle = sky;
  x.fillRect(40, 40, W - 80, 260);
  x.fillStyle = '#7d8a5a';
  x.beginPath(); x.moveTo(40, 230); x.quadraticCurveTo(200, 180, 472, 220); x.lineTo(472, 300); x.lineTo(40, 300); x.fill();
  x.fillStyle = '#b89a6a';
  x.fillRect(220, 160, 110, 80);
  x.fillStyle = '#c7ab7a';
  x.fillRect(300, 110, 34, 130);
  x.beginPath(); x.moveTo(296, 112); x.lineTo(317, 92); x.lineTo(338, 112); x.fill();
  x.fillStyle = '#3a3028';
  x.beginPath(); x.arc(317, 128, 7, Math.PI, 0); x.fillRect(310, 128, 14, 10); x.fill();
  x.fillStyle = '#5a4a3a';
  x.fillRect(315, 82, 4, 12);
  x.fillRect(311, 86, 12, 3);
  x.strokeStyle = '#3a3a3a';
  x.lineWidth = 2;
  x.strokeRect(40, 40, W - 80, 260);
  x.fillStyle = '#2b2118';
  x.textAlign = 'center';
  x.font = `bold 30px ${SERIF}`;
  x.fillText('ULTRAMARINOS «LA CONCEPCIÓN»', W / 2, 345, W - 70); // maxWidth: no se sale del papel
  x.font = `italic 19px ${SERIF}`;
  x.fillText('Coloniales · Vinos · Piensos · Teléfono 12', W / 2, 372, W - 80);
  x.font = `bold 20px ${SERIF}`;
  x.fillText('VALDEPERAL', W / 2, 398);
  x.fillStyle = '#7a1c14';
  x.font = `bold 46px ${SERIF}`;
  x.fillText('NOVIEMBRE', W / 2, 462);
  x.font = `bold 26px ${SERIF}`;
  x.fillText('1974', W / 2, 494);
  const days = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  const gx = 56, gw = (W - 112) / 7, gy = 530, gh = 46;
  x.font = `bold 20px ${SERIF}`;
  days.forEach((d, i) => { x.fillStyle = i === 6 ? '#8a1a12' : '#2b2118'; x.fillText(d, gx + gw * i + gw / 2, gy); });
  x.font = `24px ${SERIF}`;
  let col = 4, row = 0; // 1 de noviembre de 1974 fue viernes
  for (let d = 1; d <= 30; d++) {
    const cx = gx + gw * col + gw / 2, cy = gy + 36 + row * gh;
    x.fillStyle = col === 6 || d === 1 ? '#8a1a12' : '#2b2118';
    x.fillText(String(d), cx, cy);
    if (d === 2) {
      x.strokeStyle = 'rgba(190,30,25,0.9)';
      x.lineWidth = 3;
      x.beginPath();
      x.ellipse(cx + 1, cy - 8, 22, 18, -0.2, 0.3, Math.PI * 2.2);
      x.stroke();
    }
    col++;
    if (col > 6) { col = 0; row++; }
  }
  agePaper(x, W, H, 142, 2);
  return canvasTexture(c, { aniso: 16 });
}

export function plaqueTexture() {
  const W = 256, H = 340, c = makeCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#1d3566';
  x.beginPath(); x.ellipse(W / 2, H / 2, W / 2 - 2, H / 2 - 2, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#f1efe6';
  x.beginPath(); x.ellipse(W / 2, H / 2, W / 2 - 16, H / 2 - 16, 0, 0, Math.PI * 2); x.fill();
  const cx = W / 2, cy = 140;
  x.strokeStyle = '#d4b04c';
  x.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    x.beginPath(); x.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40); x.lineTo(cx + Math.cos(a) * 62, cy + Math.sin(a) * 62); x.stroke();
  }
  heartPath(x, cx, cy + 6, 34);
  x.fillStyle = '#b3141c';
  x.fill();
  x.strokeStyle = '#2f3a1e';
  x.lineWidth = 4;
  x.beginPath(); x.ellipse(cx, cy + 4, 28, 10, 0, 0, Math.PI * 2); x.stroke();
  x.fillStyle = '#e8902a';
  x.beginPath(); x.moveTo(cx - 10, cy - 18); x.quadraticCurveTo(cx, cy - 46, cx + 10, cy - 18); x.fill();
  x.fillStyle = '#5a3a1a';
  x.fillRect(cx - 2, cy - 58, 4, 22);
  x.fillRect(cx - 8, cy - 52, 16, 4);
  x.fillStyle = '#1d3566';
  x.textAlign = 'center';
  x.font = `bold 19px ${SERIF}`;
  x.fillText('SAGRADO', cx, 228);
  x.fillText('CORAZÓN DE JESÚS', cx, 250);
  x.font = `italic bold 18px ${SERIF}`;
  x.fillText('en vos confío', cx, 278);
  const rnd = mulberry32(151);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * Math.PI * 2;
    x.save();
    x.translate(W / 2 + Math.cos(a) * (W / 2 - 14), H / 2 + Math.sin(a) * (H / 2 - 14));
    blobPath(x, rnd, 0, 0, 3 + rnd() * 6, 2 + rnd() * 4, 0.5, 10);
    x.fillStyle = '#2a1e16';
    x.fill();
    x.restore();
  }
  return canvasTexture(c);
}

function heartPath(x, cx, cy, s) {
  x.beginPath();
  x.moveTo(cx, cy + s * 0.9);
  x.bezierCurveTo(cx - s * 1.3, cy + s * 0.1, cx - s * 0.9, cy - s * 0.9, cx, cy - s * 0.35);
  x.bezierCurveTo(cx + s * 0.9, cy - s * 0.9, cx + s * 1.3, cy + s * 0.1, cx, cy + s * 0.9);
  x.closePath();
}

// ---------------------------------------------------------------------------
// Cuadro de las Ánimas del Purgatorio (lienzo del marco dorado de Poly Haven).
// Región del lienzo en la textura: x ∈ [33, 992], y ∈ [128, 840].
// ---------------------------------------------------------------------------
export function animasTexture() {
  const S = 1024, c = makeCanvas(S, S), x = c.getContext('2d');
  x.fillStyle = '#2a1f17';
  x.fillRect(0, 0, S, S);
  const W = 959, H = 712, p = makeCanvas(W, H), g = p.getContext('2d');
  const rnd = mulberry32(161);
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2c2118');
  bg.addColorStop(0.5, '#3b2316');
  bg.addColorStop(1, '#6a2410');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // gloria
  const gl = g.createRadialGradient(480, 150, 10, 480, 160, 330);
  gl.addColorStop(0, 'rgba(250,215,140,0.95)');
  gl.addColorStop(0.45, 'rgba(200,150,80,0.45)');
  gl.addColorStop(1, 'rgba(120,80,40,0)');
  g.fillStyle = gl;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(245,205,120,0.35)';
  g.lineWidth = 2;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    g.beginPath(); g.moveTo(480 + Math.cos(a) * 70, 150 + Math.sin(a) * 70); g.lineTo(480 + Math.cos(a) * 260, 150 + Math.sin(a) * 200); g.stroke();
  }
  // nubes
  for (let i = 0; i < 26; i++) {
    const cx = 120 + rnd() * 720, cy = 230 + rnd() * 80;
    const r = 30 + rnd() * 50;
    const cg = g.createRadialGradient(cx, cy, 2, cx, cy, r);
    cg.addColorStop(0, 'rgba(210,180,130,0.55)');
    cg.addColorStop(1, 'rgba(160,120,80,0)');
    g.fillStyle = cg;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  // Virgen del Carmen
  g.strokeStyle = '#e4c062'; g.lineWidth = 4;
  g.beginPath(); g.arc(480, 108, 34, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#d8ccb0';
  g.beginPath(); g.moveTo(480, 128); g.lineTo(395, 310); g.quadraticCurveTo(480, 325, 565, 310); g.closePath(); g.fill();
  g.fillStyle = '#5a3b22';
  g.beginPath(); g.moveTo(480, 138); g.lineTo(445, 305); g.lineTo(515, 305); g.closePath(); g.fill();
  g.fillStyle = '#e2c29a';
  g.beginPath(); g.ellipse(480, 110, 17, 21, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d4af4c';
  g.fillRect(468, 84, 24, 8);
  g.fillStyle = '#e8cfa8';
  g.beginPath(); g.ellipse(512, 185, 13, 16, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#4a2e1a'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(445, 190); g.lineTo(430, 250); g.stroke();
  g.fillStyle = '#4a2e1a';
  g.fillRect(422, 250, 16, 20);
  // ángeles
  for (const ax of [235, 725]) {
    const s = ax < 480 ? 1 : -1;
    g.fillStyle = 'rgba(232,215,185,0.9)';
    g.beginPath(); g.ellipse(ax - s * 40, 300, 46, 18, s * 0.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ddc6a3';
    g.beginPath(); g.ellipse(ax, 320, 26, 48, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(ax, 262, 15, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ddc6a3'; g.lineWidth = 9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(ax, 330); g.lineTo(ax + s * 70, 420); g.stroke();
  }
  // llamas, capa trasera
  const flames = (count, color, hMin, hMax, blur) => {
    g.save();
    g.filter = `blur(${blur}px)`;
    g.fillStyle = color;
    for (let i = 0; i < count; i++) {
      const fx = rnd() * W, hgt = hMin + rnd() * (hMax - hMin), w = 30 + rnd() * 50;
      g.beginPath();
      g.moveTo(fx - w, H);
      g.quadraticCurveTo(fx - w * 0.3, H - hgt * 0.5, fx + (rnd() - 0.5) * 30, H - hgt);
      g.quadraticCurveTo(fx + w * 0.4, H - hgt * 0.45, fx + w, H);
      g.fill();
    }
    g.restore();
  };
  flames(40, '#7a1608', 120, 250, 3);
  flames(40, '#b8380f', 90, 200, 2);
  // almas
  const souls = [
    [110, 170, 'crown'], [225, 150, 'hair'], [345, 185, 'none'], [470, 160, 'mitre'],
    [590, 190, 'hair'], [705, 155, 'tonsure'], [830, 175, 'none'],
  ];
  for (const [sx0, hgt, attr] of souls) {
    const by = H - 40, ty = by - hgt;
    const sk = g.createLinearGradient(0, ty, 0, by);
    sk.addColorStop(0, '#dcb28a');
    sk.addColorStop(1, '#c0602a');
    g.fillStyle = sk;
    g.beginPath(); g.ellipse(sx0, by - hgt * 0.32, 34, hgt * 0.4, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(sx0, ty + 22, 21, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#d4a07a'; g.lineWidth = 10; g.lineCap = 'round';
    g.beginPath(); g.moveTo(sx0 - 26, by - hgt * 0.55); g.lineTo(sx0 - 44, ty - 30 - rnd() * 20); g.stroke();
    g.beginPath(); g.moveTo(sx0 + 26, by - hgt * 0.55); g.lineTo(sx0 + 40, ty - 26 - rnd() * 20); g.stroke();
    g.fillStyle = '#1a0f08';
    g.beginPath(); g.arc(sx0 - 7, ty + 20, 3.2, 0, Math.PI * 2); g.arc(sx0 + 7, ty + 20, 3.2, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(sx0, ty + 32, 4, 5, 0, 0, Math.PI * 2); g.fill();
    if (attr === 'crown') { g.fillStyle = '#d8b042'; g.fillRect(sx0 - 18, ty - 4, 36, 10); for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(sx0 - 18 + k * 12, ty - 4); g.lineTo(sx0 - 12 + k * 12, ty - 16); g.lineTo(sx0 - 6 + k * 12, ty - 4); g.fill(); } }
    if (attr === 'mitre') { g.fillStyle = '#e8e0cc'; g.beginPath(); g.moveTo(sx0 - 18, ty + 4); g.lineTo(sx0, ty - 34); g.lineTo(sx0 + 18, ty + 4); g.fill(); }
    if (attr === 'hair') { g.fillStyle = '#3a2412'; g.beginPath(); g.ellipse(sx0, ty + 26, 26, 34, 0, Math.PI * 1.05, Math.PI * 1.95); g.fill(); g.fillRect(sx0 - 26, ty + 22, 8, 50); g.fillRect(sx0 + 18, ty + 22, 8, 50); }
    if (attr === 'tonsure') { g.fillStyle = '#3a2a1a'; g.beginPath(); g.arc(sx0, ty + 18, 22, Math.PI * 1.1, Math.PI * 1.9); g.lineWidth = 6; g.strokeStyle = '#3a2a1a'; g.stroke(); }
  }
  flames(55, '#e0761c', 50, 120, 1.5);
  flames(30, '#f2b23e', 25, 70, 1);
  // cartela
  g.fillStyle = 'rgba(30,18,10,0.85)';
  g.beginPath(); g.ellipse(480, H - 30, 300, 24, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#d9b860';
  g.font = `bold 26px ${SERIF}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('ÁNIMAS BENDITAS DEL PURGATORIO', 480, H - 29);
  // barniz amarillento, viñeta y craquelado
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = 'rgba(160,120,70,0.8)';
  g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 640);
  v.addColorStop(0, 'rgba(255,255,255,1)');
  v.addColorStop(1, 'rgba(60,40,25,1)');
  g.fillStyle = v;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(30,20,12,0.5)';
  for (let i = 0; i < 70; i++) drawCrack(g, rnd, rnd() * W, rnd() * H, rnd() * Math.PI * 2, 40 + rnd() * 120, 0.8, 1);
  g.globalCompositeOperation = 'source-over';
  x.drawImage(p, 33, 128, W, H);
  return canvasTexture(c, { flipY: false });
}

// Etiqueta de caja de cerillas (marca inventada)
export function matchboxTexture() {
  const W = 256, H = 160, c = makeCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#c8a64a';
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#7a1c14';
  x.fillRect(8, 8, W - 16, H - 16);
  x.fillStyle = '#e8d9a8';
  x.fillRect(16, 16, W - 32, H - 32);
  x.fillStyle = '#1d2a4a';
  x.beginPath(); x.ellipse(W / 2, 64, 30, 22, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#e8d9a8';
  x.beginPath(); x.ellipse(W / 2 + 6, 58, 12, 8, 0.4, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#7a1c14';
  x.textAlign = 'center';
  x.font = `bold 26px ${SERIF}`;
  x.fillText('EL CISNE', W / 2, 118);
  x.font = `14px ${SERIF}`;
  x.fillText('CERILLAS DE SEGURIDAD', W / 2, 138);
  agePaper(x, W, H, 201, 1);
  return canvasTexture(c);
}
