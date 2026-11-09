// Lo demás: cara de la muñeca (repuesto), cielo nocturno, halo de luz, cristal martelé,
// ventana de la cocina y telarañas.
import { mulberry32 } from '../../lib/noise.js';
import { makeCanvas, canvasTexture, drawCrack, normalFromHeight } from './common.js';

// Cara de muñeca (mapa equirectangular: la cara mira a +Z, u = 0.25).
export function dollFaceTexture() {
  const W = 512, H = 256, c = makeCanvas(W, H), x = c.getContext('2d');
  x.fillStyle = '#f0d2bd';
  x.fillRect(0, 0, W, H);
  const cx = 128, cy = 132;
  const blush = (bx) => {
    const g = x.createRadialGradient(bx, cy + 18, 2, bx, cy + 18, 22);
    g.addColorStop(0, 'rgba(225,110,110,0.55)');
    g.addColorStop(1, 'rgba(225,110,110,0)');
    x.fillStyle = g;
    x.fillRect(bx - 24, cy - 6, 48, 48);
  };
  blush(cx - 34);
  blush(cx + 34);
  for (const s of [-1, 1]) {
    const ex = cx + s * 22, ey = cy - 4;
    x.fillStyle = '#fbf6ee';
    x.beginPath(); x.ellipse(ex, ey, 11, 8, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#1d2a3a';
    x.beginPath(); x.arc(ex + s * 0.5, ey + 0.5, 6.5, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#000';
    x.beginPath(); x.arc(ex + s * 0.5, ey + 0.5, 3, 0, Math.PI * 2); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.9)';
    x.beginPath(); x.arc(ex - 2, ey - 2.5, 1.6, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#1a1210';
    x.lineWidth = 2;
    x.beginPath(); x.ellipse(ex, ey, 11.5, 8.5, 0, Math.PI * 1.05, Math.PI * 1.95); x.stroke();
    for (let k = 0; k < 5; k++) {
      const a = Math.PI * (1.1 + k * 0.2);
      x.beginPath();
      x.moveTo(ex + Math.cos(a) * 11, ey + Math.sin(a) * 8);
      x.lineTo(ex + Math.cos(a) * 15, ey + Math.sin(a) * 12.5);
      x.stroke();
    }
    x.lineWidth = 1.6;
    x.beginPath(); x.arc(ex, ey - 6, 13, Math.PI * 1.2, Math.PI * 1.8); x.stroke();
  }
  x.fillStyle = '#b3202a';
  x.beginPath();
  x.moveTo(cx - 8, cy + 26);
  x.quadraticCurveTo(cx - 4, cy + 22, cx, cy + 25);
  x.quadraticCurveTo(cx + 4, cy + 22, cx + 8, cy + 26);
  x.quadraticCurveTo(cx, cy + 32, cx - 8, cy + 26);
  x.fill();
  x.fillStyle = 'rgba(150,90,80,0.45)';
  x.beginPath(); x.ellipse(cx, cy + 12, 2.5, 1.6, 0, 0, Math.PI * 2); x.fill();
  // grieta en la porcelana
  x.strokeStyle = 'rgba(60,40,35,0.7)';
  x.lineWidth = 1;
  drawCrack(x, mulberry32(7), cx + 30, cy - 40, Math.PI * 0.55, 60, 1);
  return canvasTexture(c);
}

// ---------------------------------------------------------------------------
// Cielo nocturno con espadaña, nido de cigüeña y cipreses (tras la ventana).
// ---------------------------------------------------------------------------
export function nightSkyTexture() {
  const W = 1024, H = 512, c = makeCanvas(W, H), x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#03050c');
  sky.addColorStop(0.65, '#121a30');
  sky.addColorStop(1, '#1b2440');
  x.fillStyle = sky;
  x.fillRect(0, 0, W, H);
  const rnd = mulberry32(171);
  for (let i = 0; i < 260; i++) {
    x.fillStyle = `rgba(220,230,255,${0.2 + rnd() * 0.6})`;
    const r = rnd() < 0.95 ? 0.8 : 1.6;
    x.beginPath(); x.arc(rnd() * W, rnd() * H * 0.7, r, 0, Math.PI * 2); x.fill();
  }
  const mg = x.createRadialGradient(770, 120, 10, 770, 120, 220);
  mg.addColorStop(0, 'rgba(210,222,255,0.9)');
  mg.addColorStop(0.15, 'rgba(150,170,220,0.35)');
  mg.addColorStop(1, 'rgba(60,80,140,0)');
  x.fillStyle = mg;
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#e8eeff';
  x.beginPath(); x.arc(770, 120, 22, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#010204';
  // lomas
  x.beginPath(); x.moveTo(0, 380);
  for (let i = 0; i <= 20; i++) x.lineTo((i / 20) * W, 370 + Math.sin(i * 0.9) * 12 + rnd() * 6);
  x.lineTo(W, H); x.lineTo(0, H); x.fill();
  // tejados
  let px = 0;
  while (px < W) {
    const w = 60 + rnd() * 90, h = 30 + rnd() * 40;
    x.beginPath(); x.moveTo(px, 420); x.lineTo(px, 420 - h); x.lineTo(px + w / 2, 420 - h - 18); x.lineTo(px + w, 420 - h); x.lineTo(px + w, 420); x.fill();
    if (rnd() < 0.4) x.fillRect(px + w * 0.7, 420 - h - 30, 9, 26);
    px += w - 4;
  }
  x.fillRect(0, 410, W, H - 410);
  // espadaña con dos campanas y nido de cigüeña
  x.fillRect(380, 210, 90, 210);
  x.beginPath(); x.moveTo(372, 212); x.lineTo(425, 165); x.lineTo(478, 212); x.fill();
  x.fillRect(422, 132, 6, 36);
  x.fillRect(412, 142, 26, 5);
  x.beginPath(); x.ellipse(425, 160, 26, 10, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#16203a';
  for (const bx of [398, 435]) {
    x.beginPath(); x.moveTo(bx, 290); x.lineTo(bx, 250); x.arc(bx + 9, 250, 9, Math.PI, 0); x.lineTo(bx + 18, 290); x.fill();
  }
  x.fillStyle = '#010204';
  for (const bx of [398, 435]) { x.beginPath(); x.arc(bx + 9, 268, 7, Math.PI, 0); x.lineTo(bx + 17, 280); x.lineTo(bx + 1, 280); x.fill(); }
  // cipreses del cementerio
  for (const cx of [610, 640, 668]) {
    const h = 110 + rnd() * 40;
    x.beginPath(); x.moveTo(cx, 410 - h); x.quadraticCurveTo(cx + 16, 410 - h * 0.4, cx + 8, 410); x.lineTo(cx - 8, 410); x.quadraticCurveTo(cx - 16, 410 - h * 0.4, cx, 410 - h); x.fill();
  }
  x.fillRect(560, 380, 160, 30);
  return canvasTexture(c);
}

export function glowTexture() {
  const S = 128, c = makeCanvas(S, S), x = c.getContext('2d');
  const g = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.45)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, S, S);
  return canvasTexture(c);
}

// Cristal martelé (normal map de golpecitos) para las puertas.
export function hammeredGlassNormal() {
  const S = 256, h = makeCanvas(S, S), x = h.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, S, S);
  const rnd = mulberry32(181);
  for (let i = 0; i < 220; i++) {
    const cx = rnd() * S, cy = rnd() * S, r = 6 + rnd() * 10;
    // repetido por los bordes con su propio degradado: sin costuras al repetirse (se veían con la vela cerca)
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
      g.addColorStop(0, 'rgba(255,255,255,0.6)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.fillRect(cx - r + ox, cy - r + oy, r * 2, r * 2);
    }
  }
  return canvasTexture(normalFromHeight(h, 4), { srgb: false, repeat: [3, 3] });
}

// Ventanuco de la cocina con reja, a la luz de la luna
export function kitchenWindowTexture() {
  const W = 128, H = 160, c = makeCanvas(W, H), x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2a3a66');
  g.addColorStop(1, '#0c1226');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  x.fillStyle = '#020204';
  x.fillRect(0, 0, W, 8); x.fillRect(0, H - 8, W, 8); x.fillRect(0, 0, 8, H); x.fillRect(W - 8, 0, 8, H);
  x.fillRect(W / 2 - 3, 0, 6, H);
  x.fillRect(0, H / 2 - 3, W, 6);
  for (let i = 1; i < 5; i++) x.fillRect((W / 5) * i - 2, 0, 4, H);
  return canvasTexture(c);
}

// Telaraña colgada en una esquina: el centro arriba, hilos que caen y cuelgan
export function cobwebTexture(seed = 1) {
  const S = 512, c = makeCanvas(S, S), x = c.getContext('2d');
  const rnd = mulberry32(seed);
  const hub = [S / 2 + (rnd() - 0.5) * 40, 70 + rnd() * 40];
  const spokes = [];
  const n = 9 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = Math.PI * (0.02 + 0.96 * (i / (n - 1))) + (rnd() - 0.5) * 0.15;
    const len = 180 + rnd() * 240;
    spokes.push([Math.cos(a), Math.sin(a), len]);
  }
  x.lineCap = 'round';
  // radios
  x.strokeStyle = 'rgba(240,236,228,0.9)';
  x.lineWidth = 2.8;
  for (const [dx, dy, len] of spokes) {
    x.beginPath(); x.moveTo(hub[0], hub[1]); x.lineTo(hub[0] + dx * len, hub[1] + dy * len); x.stroke();
  }
  // espiral (tramos caídos entre radios)
  for (let r = 18; r < 420; r += 14 + rnd() * 10) {
    x.strokeStyle = `rgba(236,230,220,${0.5 + rnd() * 0.35})`;
    x.lineWidth = 2 + rnd() * 1.2;
    x.beginPath();
    for (let i = 0; i < spokes.length - 1; i++) {
      const [ax, ay, la] = spokes[i], [bx, by, lb] = spokes[i + 1];
      if (r > la || r > lb || rnd() < 0.08) continue;
      const p0 = [hub[0] + ax * r, hub[1] + ay * r], p1 = [hub[0] + bx * r, hub[1] + by * r];
      const sag = 6 + r * 0.04;
      x.moveTo(p0[0], p0[1]);
      x.quadraticCurveTo((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2 + sag, p1[0], p1[1]);
    }
    x.stroke();
  }
  // hilos rotos colgando y polvo pegado
  for (let i = 0; i < 6; i++) {
    const [dx, dy, len] = spokes[Math.floor(rnd() * spokes.length)];
    const r = len * (0.4 + rnd() * 0.5);
    const sx0 = hub[0] + dx * r, sy0 = hub[1] + dy * r;
    x.strokeStyle = 'rgba(230,222,210,0.65)';
    x.lineWidth = 2;
    x.beginPath(); x.moveTo(sx0, sy0); x.quadraticCurveTo(sx0 + (rnd() - 0.5) * 20, sy0 + 40, sx0 + (rnd() - 0.5) * 30, sy0 + 60 + rnd() * 80); x.stroke();
  }
  x.fillStyle = 'rgba(200,190,175,0.6)';
  for (let i = 0; i < 70; i++) { x.beginPath(); x.arc(rnd() * S, rnd() * S * 0.8, rnd() * 1.4, 0, Math.PI * 2); x.fill(); }
  const t = canvasTexture(c);
  return t;
}
