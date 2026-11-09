// Rodapiés de toda la casa. El baño no lleva: el azulejo baja hasta el suelo.
// · Zaguán y pasillo: piezas de barro cocido de 33 cm con canto romo, recibidas con
//   mortero; el almagre del zócalo monta sobre el canto y deja algún goterón.
// · Dormitorio: listón de pino moldurado (gola y bocel), barnizado en nogal y gastado.
// Cada tramo es el perfil barrido a lo largo de la pared; rincones y esquinas, a inglete.
// UV en metros: u a lo largo de la pared, v por el perfil desenrollado (de abajo hacia la
// pared). uvOverlay.x lleva una oclusión por vértice (rincones y junto a los marcos).
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from './textures.js';
import { mulberry32, valueNoise2D, fbm } from '../lib/noise.js';
import * as L from './layout.js';

// ------------------------------------------------------------------ perfiles
// Puntos (d = vuelo desde la pared, y = altura) de abajo-delante a arriba-pared, con su
// normal (nd, ny). Dos puntos seguidos en el mismo sitio = arista viva.
function arc(cx, cy, r, a0, a1, n, concave = false) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a), s = Math.sin(a);
    out.push({ d: cx + r * c, y: cy + r * s, nd: concave ? -c : c, ny: concave ? -s : s });
  }
  return out;
}
function profile(pts) {
  let v = 0;
  pts.forEach((p, i) => { if (i) v += Math.hypot(p.d - pts[i - 1].d, p.y - pts[i - 1].y); p.v = v; });
  return { pts, arc: v };
}
// barro: 8,5 cm de alto, 1,4 cm de grueso y canto romo de 6 mm
const CLAY = profile([
  { d: 0.014, y: 0, nd: 1, ny: 0 },
  ...arc(0.008, 0.079, 0.006, 0, Math.PI / 2, 4),
  { d: 0, y: 0.085, nd: 0, ny: 1 },
]);
// pino: 10 cm y 1,8 cm de grueso; arriba una gola (media caña, arista viva abajo) y un bocel
const WOOD = profile([
  { d: 0.018, y: 0, nd: 1, ny: 0 },
  { d: 0.018, y: 0.076, nd: 1, ny: 0 },
  ...arc(0.018, 0.084, 0.008, -Math.PI / 2, -Math.PI, 4, true),
  ...arc(0.003, 0.093, 0.007, 0, Math.PI / 2, 4),
  { d: 0, y: 0.1, nd: 0, ny: 1 },
]);

// ------------------------------------------------------------------ barrido
// Oclusión de cada remate: [valor en la punta, alcance en m] (como el ao de wallOverlay)
const AO_END = { in: [0.32, 0.3], cut: [0.72, 0.12], out: [1, 0], end: [1, 0] };
const aoAt = (x, [k, len]) => (len ? k + (1 - k) * Math.pow(Math.min(1, Math.max(0, x) / len), 1.5) : 1);
const same = (p, q) => Math.hypot(p.d - q.d, p.y - q.y) < 1e-6;

// Un tramo recto sobre la pared A→B (mismo convenio que wallGeometry: la normal mira a la
// estancia), de s0 a s1. Remates a0/a1: 'in' rincón (inglete), 'out' esquina saliente
// (inglete), 'cut' corte que se mete 2 mm en un tapajuntas, 'end' corte visto (con tapa).
function sweep(P, { A, B, s0, s1, a0 = 'in', a1 = 'in' }, u0) {
  const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const tx = (B[0] - A[0]) / len, tz = (B[1] - A[1]) / len, nx = -tz, nz = tx;
  const e0 = AO_END[a0], e1 = AO_END[a1];
  const ao = (s) => aoAt(s - s0, e0) * aoAt(s1 - s, e1);
  // dónde acaba cada punto del perfil en una punta (sg = +1 al principio, -1 al final)
  const tip = (type, s, d, sg) => s + sg * (type === 'in' ? d : type === 'out' ? -d : type === 'cut' ? -0.002 : 0);
  // anillos intermedios para que la oclusión se difumine
  const mid = [];
  for (const f of [0.2, 0.5, 1]) mid.push(s0 + f * e0[1], s1 - f * e1[1]);
  const S = [s0, ...[...new Set(mid.filter((s) => s > s0 + 0.01 && s < s1 - 0.01).map((s) => +s.toFixed(4)))].sort((a, b) => a - b), s1];
  const pos = [], nor = [], uv = [], ov = [], idx = [];
  const vert = (s, p, n, u, v, o) => {
    pos.push(A[0] + tx * s + nx * p.d, p.y, A[1] + tz * s + nz * p.d);
    nor.push(n[0], n[1], n[2]);
    uv.push(u, v);
    ov.push(o, 0);
  };
  const np = P.pts.length, last = S.length - 1;
  S.forEach((s, k) => {
    for (const p of P.pts) {
      const sv = k === 0 ? tip(a0, s0, p.d, 1) : k === last ? tip(a1, s1, p.d, -1) : s;
      vert(sv, p, [nx * p.nd, p.ny, nz * p.nd], sv + u0, p.v, ao(s));
    }
  });
  for (let k = 0; k < last; k++) {
    for (let i = 0; i < np - 1; i++) {
      if (same(P.pts[i], P.pts[i + 1])) continue; // arista viva: entre los dos no hay cara
      const a = k * np + i, b = a + np;
      idx.push(a, b, b + 1, a, b + 1, a + 1);
    }
  }
  // tapa de un corte visto: el perfil cerrado contra la pared y el suelo
  const cap = (s, sg) => {
    const poly = [{ d: 0, y: 0 }, ...P.pts.filter((p, i) => !i || !same(p, P.pts[i - 1]))];
    const base = pos.length / 3;
    for (const p of poly) vert(s, p, [-tx * sg, 0, -tz * sg], s + u0 + p.d, p.y, ao(s));
    const v2 = poly.map((p) => new THREE.Vector2(p.d, p.y));
    for (const [i, j, l] of THREE.ShapeUtils.triangulateShape(v2, [])) {
      const area = (v2[j].x - v2[i].x) * (v2[l].y - v2[i].y) - (v2[l].x - v2[i].x) * (v2[j].y - v2[i].y);
      // en el plano (d, y) el giro antihorario mira hacia -t: tapa inicial
      if (area > 0 === sg > 0) idx.push(base + i, base + j, base + l);
      else idx.push(base + i, base + l, base + j);
    }
  };
  // también en los cortes contra un tapajuntas: el del dormitorio es fino y el rodapié asoma
  if (a0 === 'end' || a0 === 'cut') cap(tip(a0, s0, 0, 1), 1);
  if (a1 === 'end' || a1 === 'cut') cap(tip(a1, s1, 0, -1), -1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uvOverlay', new THREE.Float32BufferAttribute(ov, 2));
  g.setIndex(idx);
  return g;
}

// uvOverlay.x oscurece el difuso (rincones, marcos). Todo lo del lote lleva el atributo.
function vertexAO(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvOverlay;\nvarying float vSkAO;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvSkAO = uvOverlay.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSkAO;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n\tdiffuseColor.rgb *= vSkAO;');
  };
  m.customProgramCacheKey = () => 'skirt-ao-v1';
  return m;
}

// ------------------------------------------------------------------ texturas
const CLAY_STRIP = 4, CLAY_PIECE = CLAY_STRIP / 12; // tira de 4 m: 12 piezas de 33 cm
const WOOD_STRIP = 2.4; // un listón entero, con su empalme
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const RF = { willReadFrequently: true }; // lienzos en CPU: se leen y escriben píxel a píxel
const rgb = (r, g, b, a = 1) => `rgba(${Math.round(r)},${Math.round(g)},${Math.round(b)},${a})`;
const gray = (k) => rgb(k, k, k);

// Contorno irregular (desconchón, gota, salpicadura) en px
function blob(rnd, x, y, rx, ry, rough = 0.35, n = 14) {
  const p = new Path2D();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, r = 1 + rough * (rnd() - 0.5) * 2;
    if (i) p.lineTo(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r);
    else p.moveTo(x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r);
  }
  p.closePath();
  return p;
}
// Goterón que baja desde (x, y0): w y len en px
function dripPath(x, y0, w, len) {
  const p = new Path2D();
  p.moveTo(x - w, y0 - 1);
  p.lineTo(x + w, y0 - 1);
  p.quadraticCurveTo(x + w * 0.55, y0 + len * 0.6, x + w * 0.4, y0 + len);
  p.lineTo(x - w * 0.4, y0 + len);
  p.quadraticCurveTo(x - w * 0.55, y0 + len * 0.6, x - w, y0 - 1);
  p.moveTo(x + w * 0.85, y0 + len);
  p.ellipse(x, y0 + len, w * 0.85, w * 1.6, 0, 0, Math.PI * 2);
  return p;
}
// Borde de pintura dado a pulso: casi recto, con temblor fino, alguna lengua y calvas
// donde la brocha no llegó. Devuelve [x, y] cada 2 px (y = 0: sin pintura).
function cutInEdge(W, seed, yBase, jitter, tongue, bare) {
  const n1 = valueNoise2D(seed, 64), n2 = valueNoise2D(seed + 1, 128), n3 = valueNoise2D(seed + 2, 16);
  const edge = [];
  for (let x = 0; x <= W; x += 2) {
    const u = x / W;
    const j = (fbm(n2, u * 128, 0.5, 2) - 0.5) * 2 * jitter; // temblor (~1 cm)
    const t = Math.max(0, fbm(n1, u * 64, 1.5, 2) - 0.6) / 0.4; // lenguas (~6 cm), pocas
    const k = clamp01((fbm(n3, u * 16, 2.5, 2) - bare) / 0.07); // calvas largas (~25 cm)
    edge.push([x, Math.max(0, (yBase + j + t * tongue) * k)]);
  }
  return edge;
}
// Velo de fregona: marea irregular que a ratos ni se ve
function mopTide(c, W, Hp, kv, seed, lo, hi, film, line) {
  const nz = valueNoise2D(seed, 64), na = valueNoise2D(seed + 1, 16), tide = [];
  for (let x = 0; x <= W; x += 4) tide.push([x, Hp - (lo + (hi - lo) * fbm(nz, (x * 64) / W, 0.5, 3)) * kv]);
  const fill = new Path2D();
  fill.moveTo(0, Hp);
  for (const [x, y] of tide) fill.lineTo(x, y);
  fill.lineTo(W, Hp);
  fill.closePath();
  c.fillStyle = film;
  c.fill(fill);
  c.strokeStyle = line;
  c.lineWidth = 1;
  for (let i = 1; i < tide.length; i++) {
    c.globalAlpha = clamp01((fbm(na, (tide[i][0] * 16) / W, 0.5, 2) - 0.35) * 3);
    c.beginPath();
    c.moveTo(...tide[i - 1]);
    c.lineTo(...tide[i]);
    c.stroke();
  }
  c.globalAlpha = 1;
}
// Contorno de la pintura: de la fila 0 (contra la pared) hasta el borde
function edgeFill(edge, W) {
  const p = new Path2D();
  p.moveTo(0, 0);
  for (const [x, y] of edge) p.lineTo(x, y);
  p.lineTo(W, 0);
  p.closePath();
  return p;
}
// Solo la línea del borde (sin las calvas)
function edgeLine(edge) {
  const p = new Path2D();
  let on = false;
  for (const [x, y] of edge) {
    if (y <= 0) { on = false; continue; }
    if (on) p.lineTo(x, y); else p.moveTo(x, y);
    on = true;
  }
  return p;
}
// Ruido lento evaluado en una rejilla gruesa (cada sx, sy px) y leído con interpolación
// bilineal: el mismo aspecto con una fracción del coste (fn recibe x, y en px)
function grid(fn, W, H, sx, sy) {
  const nx = Math.ceil(W / sx) + 1, ny = Math.ceil(H / sy) + 1, g = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[j * nx + i] = fn(i * sx, j * sy);
  return (x, y) => {
    const fx = x / sx, fy = y / sy, i = Math.min(nx - 2, fx | 0), j = Math.min(ny - 2, fy | 0), u = fx - i, v = fy - j;
    const a = g[j * nx + i], b = g[j * nx + i + 1], c = g[(j + 1) * nx + i], d = g[(j + 1) * nx + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
// Relieve → normal (repite en u, recorta en v)
function heightToNormal(src, strength) {
  const w = src.width, h = src.height, k = strength / 255;
  const s = src.getContext('2d', RF).getImageData(0, 0, w, h).data;
  const out = makeCanvas(w, h), octx = out.getContext('2d', RF), img = octx.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - 1) * w, dn = Math.min(h - 1, y + 1) * w, row = y * w;
    for (let x = 0; x < w; x++) {
      const xl = x ? x - 1 : w - 1, xr = x < w - 1 ? x + 1 : 0;
      const dx = (s[(row + xr) * 4] - s[(row + xl) * 4]) * k, dy = (s[(dn + x) * 4] - s[(up + x) * 4]) * k;
      const l = 127.5 / Math.sqrt(dx * dx + dy * dy + 1), i = (row + x) * 4;
      d[i] = 127.5 - dx * l;
      d[i + 1] = 127.5 + dy * l;
      d[i + 2] = 127.5 + l;
      d[i + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return out;
}
// Polvo hacia arriba y rendija oscura contra la pared (filas 0..rows)
function dustAndCrevice(ctx, W, rows, amount, seed, col = [150, 139, 122]) {
  const im = ctx.getImageData(0, 0, W, rows), d = im.data;
  const nz = valueNoise2D(seed, 128);
  for (let y = 0; y < rows; y++) {
    const base = amount(y);
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (base > 0) {
        const a = base * clamp01((fbm(nz, (x * 128) / W, y / 3, 2) - 0.3) * 3); // a manchas: se barre a ratos
        d[i] += (col[0] - d[i]) * a;
        d[i + 1] += (col[1] - d[i + 1]) * a;
        d[i + 2] += (col[2] - d[i + 2]) * a;
      }
      if (y < 2) { const k = y < 1 ? 0.32 : 0.62; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    }
  }
  ctx.putImageData(im, 0, 0);
}

// Barro cocido: color + normal. Tira de 4 m (2048 px) por el perfil desenrollado (128 px).
function clayTextures(seed = 33) {
  const W = 2048, Hp = 128, P = CLAY;
  const pxU = W / CLAY_STRIP, ku = pxU / 1000, kv = Hp / (P.arc * 1000); // px por mm
  const X = (u) => u * pxU, Y = (v) => Hp * (1 - v / P.arc);
  const yRound = Y(P.pts[1].v), yTop = Y(P.pts[5].v); // empieza el canto romo / la cara de arriba
  const col = makeCanvas(W, Hp), hgt = makeCanvas(W, Hp);
  const c = col.getContext('2d', RF), h = hgt.getContext('2d', RF);
  const rnd = mulberry32(seed);

  // llagas de mortero (hundidas) y 12 piezas, cada una con su tono de horno
  c.fillStyle = rgb(74, 66, 56);
  c.fillRect(0, 0, W, Hp);
  h.fillStyle = gray(40);
  h.fillRect(0, 0, W, Hp);
  const gaps = Array.from({ length: 12 }, () => (3.5 + rnd() * 2.5) * ku); // 3,5-6 mm
  for (let k = 0; k < 12; k++) {
    const xa = X(k * CLAY_PIECE) + gaps[k] / 2, xb = X((k + 1) * CLAY_PIECE) - gaps[(k + 1) % 12] / 2;
    const v = 0.85 + rnd() * 0.27, warm = (rnd() - 0.5) * 0.2;
    c.fillStyle = rgb(118 * v * (1 + warm), 68 * v * (1 + warm * 0.4), 42 * v * (1 - warm * 0.5));
    c.fillRect(xa, 0, xb - xa, Hp);
    if (rnd() < 0.45) { // fogonazo del horno: un extremo más tostado
      const left = rnd() < 0.5, xe = left ? xa : xb, xm = left ? xa + (xb - xa) * 0.6 : xb - (xb - xa) * 0.6;
      const g = c.createLinearGradient(xe, 0, xm, 0);
      g.addColorStop(0, rgb(50, 25, 15, 0.32));
      g.addColorStop(1, rgb(50, 25, 15, 0));
      c.fillStyle = g;
      c.fillRect(xa, 0, xb - xa, Hp);
    }
    // cada pieza asienta a su manera (alguna ceja en la junta) y tiene los cantos matados
    h.fillStyle = gray(160 + (rnd() - 0.5) * 26);
    h.fillRect(xa, 0, xb - xa, Hp);
    h.fillStyle = gray(132);
    h.fillRect(xa, 0, 1, Hp);
    h.fillRect(xb - 1, 0, 1, Hp);
  }

  // barro: manchas grandes y blandas, granito y poro (color y relieve en una pasada)
  {
    const n1 = valueNoise2D(seed + 1, 32), n2 = valueNoise2D(seed + 2, 64), prnd = mulberry32(seed + 3);
    const mot = grid((x, y) => fbm(n1, (x * 32) / W, y / 40, 3), W, Hp, 4, 4); // manchas de ~12 cm
    const ci = c.getImageData(0, 0, W, Hp), hi = h.getImageData(0, 0, W, Hp);
    const cd = ci.data, hd = hi.data;
    for (let y = 0; y < Hp; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const m = mot(x, y);
        const f = n2((x * 832) / W, y / 6.5); // granito de ~5 mm
        const r = prnd();
        const k = (0.74 + 0.46 * m) * (0.9 + 0.16 * f) * (0.95 + 0.1 * r);
        cd[i] *= k;
        cd[i + 1] *= k * (0.99 + 0.02 * m);
        cd[i + 2] *= k;
        const hv = hd[i] + (m - 0.5) * 30 + (f - 0.5) * 34 + (r - 0.5) * 16;
        hd[i] = hd[i + 1] = hd[i + 2] = hv;
      }
    }
    c.putImageData(ci, 0, 0);
    h.putImageData(hi, 0, 0);
  }

  // coqueras: poros del barro mal amasado
  for (let j = 0; j < 260; j++) {
    const r = 0.5 + rnd() * rnd() * 1.4, x = 4 + rnd() * (W - 8), y = rnd() * Hp;
    const p = new Path2D();
    p.ellipse(x, y, r * ku + 0.3, r * kv, 0, 0, Math.PI * 2);
    c.fillStyle = rgb(42, 24, 15, 0.5);
    c.fill(p);
    h.fillStyle = gray(105);
    h.fill(p);
  }
  // desconchones en el canto romo y en las esquinas de las piezas: asoma barro más vivo
  for (let k = 0; k < 12; k++) {
    const x0 = X(k * CLAY_PIECE), x1 = X((k + 1) * CLAY_PIECE);
    for (let j = Math.floor(rnd() * 3.3); j > 0; j--) {
      const atJoint = rnd() < 0.4;
      const x = atJoint ? (rnd() < 0.5 ? x0 + 3 + rnd() * 4 : x1 - 3 - rnd() * 4) : x0 + 12 + rnd() * (x1 - x0 - 24);
      const y = yTop + rnd() * (yRound - yTop + 9);
      const p = blob(rnd, x, y, (2 + rnd() * rnd() * 12) * ku, (1.5 + rnd() * 3.5) * kv, 0.4);
      c.save(); c.translate(0.5, 1.2); c.fillStyle = rgb(34, 19, 12, 0.6); c.fill(p); c.restore();
      c.fillStyle = rgb(142 + rnd() * 14, 84 + rnd() * 8, 52);
      c.fill(p);
      h.fillStyle = gray(92);
      h.fill(p);
    }
  }

  // salitre: velo blanquecino que sube del suelo en alguna pieza (la casa es húmeda)
  for (let j = 0; j < 3; j++) {
    const k = Math.floor(rnd() * 12), x0 = X(k * CLAY_PIECE) + 4, x1 = X((k + 1) * CLAY_PIECE) - 4;
    c.save();
    c.filter = 'blur(2.5px)';
    c.beginPath();
    c.moveTo(x0, Hp);
    for (let x = x0; x <= x1; x += 6) c.lineTo(x, Hp - (8 + rnd() * 14 + 16 * Math.sin(((x - x0) / (x1 - x0)) * Math.PI)) * kv);
    c.lineTo(x1, Hp);
    c.closePath();
    c.fillStyle = rgb(198, 188, 170, 0.26);
    c.fill();
    c.restore();
    for (let i = 0; i < 50; i++) {
      c.fillStyle = rgb(224, 216, 200, 0.3 + rnd() * 0.35);
      c.fillRect(x0 + rnd() * (x1 - x0), Hp - rnd() * rnd() * 30 * kv, 1, 1);
    }
  }

  // fregona: velo sucio con su marea, y mugre en la junta con el suelo
  mopTide(c, W, Hp, kv, seed + 5, 14, 26, rgb(128, 112, 96, 0.1), rgb(48, 34, 24, 0.3));
  c.globalCompositeOperation = 'multiply';
  {
    const g = c.createLinearGradient(0, Hp, 0, Hp - 12 * kv);
    g.addColorStop(0, rgb(100, 88, 80));
    g.addColorStop(1, rgb(255, 255, 255));
    c.fillStyle = g;
    c.fillRect(0, Hp - 12 * kv, W, 12 * kv);
  }
  c.globalCompositeOperation = 'source-over';

  // almagre del zócalo montado sobre el canto: borde irregular, con calvas y lenguas
  const edge = cutInEdge(W, seed + 7, yTop + 0.5 * (yRound - yTop), 1.6, 10, 0.4);
  {
    const paint = edgeFill(edge, W);
    c.fillStyle = rgb(116, 49, 35);
    c.fill(paint);
    c.save();
    c.clip(paint);
    for (let i = 0; i < 500; i++) { // brochazos de la cal con almagre
      const v = 0.86 + rnd() * 0.26, x = rnd() * W, y = rnd() * (yRound + 9);
      c.strokeStyle = rgb(116 * v, 49 * v, 35 * v, 0.12 + rnd() * 0.2);
      c.lineWidth = 0.6 + rnd() * 1.6;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + (8 + rnd() * 60) * ku, y + (rnd() - 0.5) * 2);
      c.stroke();
    }
    c.restore();
    c.strokeStyle = rgb(86, 33, 23, 0.5);
    c.lineWidth = 1;
    c.stroke(edgeLine(edge));
    h.globalCompositeOperation = 'lighter';
    h.fillStyle = gray(12);
    h.fill(paint);
    h.strokeStyle = gray(14);
    h.lineWidth = 1;
    h.stroke(edgeLine(edge));
    // goterones donde la brocha cargada llegó al canto
    for (let j = 0; j < 18; j++) {
      const x = 16 + rnd() * (W - 32), e = edge[Math.round(x / 2)][1];
      if (e < yRound - 2) continue;
      const p = dripPath(x, e, (0.8 + rnd() * 1.2) * ku * 1.6, (4 + rnd() * rnd() * 26) * kv);
      c.fillStyle = rgb(104, 42, 30, 0.92);
      c.fill(p);
      h.fillStyle = gray(16);
      h.fill(p);
    }
    h.globalCompositeOperation = 'source-over';
    // salpicaduras de almagre en la cara
    for (let j = 0; j < 30; j++) {
      const r = 0.5 + rnd() * 1.1;
      c.fillStyle = rgb(110, 45, 32, 0.6 + rnd() * 0.35);
      c.beginPath();
      c.ellipse(8 + rnd() * (W - 16), yRound + rnd() * (Hp - yRound) * 0.7, r * ku + 0.35, r * kv, 0, 0, Math.PI * 2);
      c.fill();
    }
  }

  // gotas de cal de encalar la parte alta: caen sobre el canto y la cara
  h.globalCompositeOperation = 'lighter';
  for (let j = 0; j < 36; j++) {
    const x = 10 + rnd() * (W - 20), y = rnd() < 0.55 ? rnd() * yRound : yRound + rnd() * rnd() * (Hp - yRound);
    const r = 0.7 + rnd() * rnd() * 2.6; // mm
    const p = blob(rnd, x, y, r * ku + 0.3, r * kv, 0.3, 9);
    c.fillStyle = rgb(226, 220, 204, 0.75 + rnd() * 0.25);
    c.fill(p);
    h.fillStyle = gray(9);
    h.fill(p);
    if (r > 1.9) {
      for (let s = 0; s < 5; s++) {
        c.beginPath();
        c.ellipse(x + (rnd() - 0.5) * 14 * ku, y + (rnd() - 0.5) * 14 * kv, 0.4 * ku + 0.3, 0.45 * kv, 0, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  h.globalCompositeOperation = 'source-over';

  // polvo en la cara de arriba (más junto a la pared) y la rendija contra el muro
  dustAndCrevice(c, W, Math.ceil(yRound) + 1, (y) => (y < yTop ? 0.3 - 0.1 * (y / yTop) : 0.18 * clamp01(1 - (y - yTop) / (yRound - yTop))), seed + 9);

  const rep = [1 / CLAY_STRIP, 1 / P.arc];
  const map = canvasTexture(col, { repeat: rep });
  const normalMap = canvasTexture(heightToNormal(hgt, 3.2), { srgb: false, repeat: rep });
  for (const t of [map, normalMap]) t.wrapT = THREE.ClampToEdgeWrapping;
  return { map, normalMap };
}

// Pino barnizado en nogal: solo color (relieve y brillo los pone el juego wood_table_worn).
function woodTexture(seed = 61) {
  const W = 1024, Hp = 128, P = WOOD;
  const pxU = W / WOOD_STRIP, ku = pxU / 1000, kv = Hp / (P.arc * 1000);
  const Y = (v) => Hp * (1 - v / P.arc);
  const yArris = Y(P.pts[1].v), yCove = Y(P.pts[6].v), yBead = Y(P.pts[7].v), yTop = Y(P.pts[11].v);
  const col = makeCanvas(W, Hp), c = col.getContext('2d', RF);
  const rnd = mulberry32(seed);

  // veta: anillos de 3-5,5 mm que ondulan despacio (perfil coseno: sin dientes de sierra),
  // fibras largas, aguas del tinte y poro
  {
    const img = c.createImageData(W, Hp), d = img.data, prnd = mulberry32(seed + 1);
    const nW = valueNoise2D(seed + 2, 16), nS = valueNoise2D(seed + 3, 8), nM = valueNoise2D(seed + 4, 64), nF = valueNoise2D(seed + 5, 8);
    const warp = grid((x, y) => 8 * fbm(nW, (x * 16) / W, y / 45, 3), W, Hp, 4, 4);
    const sp = grid((x, y) => (3 + 2.6 * fbm(nS, (x * 8) / W, y / 60, 2)) * kv, W, Hp, 8, 8);
    const fig = grid((x, y) => 0.84 + 0.28 * fbm(nM, (x * 64) / W, y / 14, 2), W, Hp, 4, 4);
    const fib = grid((x, y) => 0.92 + 0.16 * fbm(nF, (x * 8) / W, y * 0.7, 2), W, Hp, 8, 1);
    const early = [86, 56, 33], late = [50, 30, 18];
    for (let y = 0; y < Hp; y++) {
      for (let x = 0; x < W; x++) {
        const g = (y + warp(x, y)) / sp(x, y);
        const lw = Math.pow(0.5 + 0.5 * Math.cos(2 * Math.PI * g), 2);
        const k = fig(x, y) * fib(x, y) * (0.97 + 0.06 * prnd());
        const i = (y * W + x) * 4;
        d[i] = (early[0] + (late[0] - early[0]) * lw) * k;
        d[i + 1] = (early[1] + (late[1] - early[1]) * lw) * k;
        d[i + 2] = (early[2] + (late[2] - early[2]) * lw) * k;
        d[i + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  }
  // un nudo en la cara
  {
    const kx = W * (0.3 + rnd() * 0.4), ky = yArris + 18 + rnd() * (Hp - yArris - 40);
    for (let r = 1.6; r > 0.3; r -= 0.25) {
      c.strokeStyle = rgb(34, 19, 10, 0.3);
      c.lineWidth = 0.9;
      c.beginPath();
      c.ellipse(kx, ky, 7 * r * ku + 0.5, 5 * r * kv, 0, 0, Math.PI * 2);
      c.stroke();
    }
    c.fillStyle = rgb(30, 17, 9, 0.85);
    c.beginPath();
    c.ellipse(kx, ky, 3 * ku + 0.5, 2.4 * kv, 0, 0, Math.PI * 2);
    c.fill();
  }
  // empalme de dos listones (en la costura de la tira) y testas algo más oscuras
  c.fillStyle = rgb(14, 9, 6, 0.9);
  c.fillRect(0, 0, 1, Hp);
  c.fillStyle = rgb(14, 9, 6, 0.35);
  c.fillRect(1, 0, 2, Hp);
  c.fillRect(W - 2, 0, 2, Hp);
  // puntas de clavar el listón (cada ~60 cm), con su cerco de óxido
  for (let n = 0; n < 4; n++) {
    const x = (0.3 + n * 0.6) * pxU + (rnd() - 0.5) * 8, y = Y(0.045) + (rnd() - 0.5) * 4;
    c.fillStyle = rgb(112, 62, 30, 0.25);
    c.beginPath(); c.ellipse(x, y, 2.6 * ku + 0.4, 2.6 * kv, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = rgb(24, 19, 16, 0.95);
    c.beginPath(); c.ellipse(x, y, 1 * ku + 0.3, 1 * kv, 0, 0, Math.PI * 2); c.fill();
  }
  // abajo: barniz comido por la fregona y la escoba, con su marea, y mugre contra el suelo
  {
    mopTide(c, W, Hp, kv, seed + 6, 12, 22, rgb(112, 98, 84, 0.16), rgb(30, 22, 16, 0.3));
    c.globalCompositeOperation = 'multiply';
    const g = c.createLinearGradient(0, Hp, 0, Hp - 6 * kv);
    g.addColorStop(0, rgb(92, 82, 74));
    g.addColorStop(1, rgb(255, 255, 255));
    c.fillStyle = g;
    c.fillRect(0, Hp - 6 * kv, W, 6 * kv);
    c.globalCompositeOperation = 'source-over';
  }
  // barniz gastado: en la parte más saliente del bocel y en la arista de la cara
  {
    const rows = Math.ceil(yArris) + 3, im = c.getImageData(0, 0, W, rows), d = im.data;
    const nz = valueNoise2D(seed + 8, 64), yc = yBead - 0.3 * (yBead - yTop), hw = 0.45 * (yBead - yTop);
    for (let y = 0; y < rows; y++) {
      const base = Math.max(clamp01(1 - Math.abs(y - yc) / hw) * 0.55, clamp01(1 - Math.abs(y - yArris) / 1.8) * 0.3);
      if (base <= 0) continue;
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, a = base * clamp01((fbm(nz, (x * 64) / W, y / 6, 3) - 0.42) * 3);
        d[i] += (134 - d[i]) * a;
        d[i + 1] += (98 - d[i + 1]) * a;
        d[i + 2] += (64 - d[i + 2]) * a;
      }
    }
    c.putImageData(im, 0, 0);
  }
  // roces negros de zapatos y patas de silla, arañazos claros y golpes (se dibuja en mm)
  const mmSpace = (x, y, fn) => { c.save(); c.translate(x, y); c.scale(ku, kv); fn(); c.restore(); };
  c.lineCap = 'round';
  for (let j = 0; j < 16; j++) {
    const x = 12 + rnd() * (W - 70), y = yArris + 6 + rnd() * (Hp - yArris - 18), len = 12 + rnd() * 70, a = (rnd() - 0.5) * 0.25;
    mmSpace(x, y, () => {
      c.strokeStyle = rgb(14, 11, 9, 0.28 + rnd() * 0.35);
      c.lineWidth = 0.6 + rnd() * 1.6;
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(len * 0.5 * Math.cos(a), len * 0.5 * Math.sin(a) + (rnd() - 0.5) * 3, len * Math.cos(a), len * Math.sin(a));
      c.stroke();
    });
  }
  for (let j = 0; j < 8; j++) {
    const x = 12 + rnd() * (W - 40), y = yTop + rnd() * (Hp - yTop - 20), len = 8 + rnd() * 30, a = (rnd() - 0.5) * 0.6;
    mmSpace(x, y, () => {
      c.strokeStyle = rgb(150, 112, 76, 0.4);
      c.lineWidth = 0.4;
      c.beginPath(); c.moveTo(0, 0); c.lineTo(len * Math.cos(a), len * Math.sin(a)); c.stroke();
    });
  }
  for (let j = 0; j < 9; j++) {
    const x = 10 + rnd() * (W - 20), y = rnd() < 0.5 ? yTop + rnd() * (yArris - yTop) : yArris + rnd() * 30 * kv;
    c.fillStyle = rgb(22, 14, 9, 0.55);
    c.beginPath();
    c.ellipse(x, y, (1 + rnd() * 2) * ku + 0.3, (0.8 + rnd() * 1.4) * kv, 0, 0, Math.PI * 2);
    c.fill();
  }
  // pintura verdosa del zócalo de la pared montada sobre el bocel, con goterones,
  // y motas claras de pintar la parte alta
  {
    const edge = cutInEdge(W, seed + 10, yTop + 0.35 * (yBead - yTop), 1.2, 9, 0.46);
    const paint = edgeFill(edge, W);
    c.fillStyle = rgb(102, 114, 100);
    c.fill(paint);
    c.save();
    c.clip(paint);
    for (let i = 0; i < 260; i++) {
      const v = 0.88 + rnd() * 0.22, x = rnd() * W, y = rnd() * (yCove + 3);
      c.strokeStyle = rgb(98 * v, 110 * v, 98 * v, 0.15 + rnd() * 0.2);
      c.lineWidth = 0.6 + rnd() * 1.2;
      c.beginPath(); c.moveTo(x, y); c.lineTo(x + (8 + rnd() * 50) * ku, y + (rnd() - 0.5) * 2); c.stroke();
    }
    c.restore();
    c.strokeStyle = rgb(62, 72, 64, 0.5);
    c.lineWidth = 1;
    c.stroke(edgeLine(edge));
    for (let j = 0; j < 9; j++) {
      const x = 16 + rnd() * (W - 32), e = edge[Math.round(x / 2)][1];
      if (e < yBead - 2) continue;
      c.fillStyle = rgb(92, 104, 92, 0.92);
      c.fill(dripPath(x, e, (0.8 + rnd()) * ku * 1.6, (5 + rnd() * rnd() * 30) * kv));
    }
    for (let j = 0; j < 12; j++) {
      const r = 0.5 + rnd() * 1.2;
      c.fillStyle = rgb(150, 164, 148, 0.7 + rnd() * 0.3);
      c.beginPath();
      c.ellipse(10 + rnd() * (W - 20), rnd() * Hp * 0.7, r * ku + 0.3, r * kv, 0, 0, Math.PI * 2);
      c.fill();
    }
  }
  // polvo encima del bocel y en el fondo de la gola (una repisa diminuta)
  dustAndCrevice(c, W, Math.ceil(yArris) + 1, (y) => Math.max(
    y < yTop + 5 ? 0.12 + 0.24 * (1 - y / (yTop + 5)) : 0,
    clamp01(1 - Math.abs(y - (yArris - 3)) / 4) * 0.32,
  ), seed + 12);

  const t = canvasTexture(col, { repeat: [1 / WOOD_STRIP, 1 / P.arc] });
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ------------------------------------------------------------------ montaje
export function buildSkirting({ lib }) {
  const group = new THREE.Group();
  group.name = 'skirting';

  const clayT = clayTextures();
  const clayMat = new THREE.MeshStandardMaterial({ name: 'skirtClay', map: clayT.map, normalMap: clayT.normalMap, roughness: 0.84 });
  // veta y brillo del barniz con el juego que ya usan puertas y sillas (misma imagen en GPU)
  const wp = lib.pbr('wood_table_worn', 0.9);
  const woodMat = new THREE.MeshStandardMaterial({ name: 'skirtWood', map: woodTexture(), normalMap: wp.normalMap, roughnessMap: wp.arm, roughness: 0.8 });
  woodMat.normalScale.set(0.7, 0.7);
  for (const m of [clayMat, woodMat]) {
    m.userData.noShadow = true; // tan pegado a la pared, su sombra solo daría acné
    vertexAO(m);
  }

  const Z = L.ZAGUAN, C = L.CORR, Bd = L.BED, F = L.FRONT_DOOR, E = L.END_DOOR;
  const CAS = 0.075; // ancho del tapajuntas (props.doorCasing)
  const span = (z0, z1) => [z0 - CAS, z1 + CAS];
  const half = (d) => span(d.z - d.w / 2, d.z + d.w / 2);
  const dA = half(L.DOOR_A), dB = half(L.DOOR_B), dC = half(L.DOOR_C), dBed = span(L.BED_DOOR.z0, L.BED_DOOR.z1);
  const leaf = 0.4 - 0.035; // cara de dentro del portón (frontDoor en z = 0,4, 7 cm de grueso)
  const sW = (z) => C.z1 - z, sE = (z) => z - C.z0, sBW = (z) => Bd.z1 - z;

  const clay = [
    // zaguán: junto al portón la pieza dobla la esquina y entra en la mocheta hasta la hoja
    { A: [Z.x1, Z.z1], B: [Z.x0, Z.z1], s0: 0, s1: Z.x1 - F.x1, a1: 'out' },
    { A: [F.x1, Z.z1], B: [F.x1, Z.z1 + L.EXT_T], s0: 0, s1: leaf - Z.z1, a0: 'out', a1: 'cut' },
    { A: [F.x0, Z.z1 + L.EXT_T], B: [F.x0, Z.z1], s0: Z.z1 + L.EXT_T - leaf, s1: L.EXT_T, a0: 'cut', a1: 'out' },
    { A: [Z.x1, Z.z1], B: [Z.x0, Z.z1], s0: Z.x1 - F.x0, s1: Z.x1 - Z.x0, a0: 'out' },
    { A: [Z.x0, Z.z1], B: [Z.x0, Z.z0], s0: 0, s1: Z.z1 - Z.z0 },
    { A: [Z.x1, Z.z0], B: [Z.x1, Z.z1], s0: 0, s1: Z.z1 - Z.z0 },
    { A: [Z.x0, Z.z0], B: [C.x0, Z.z0], s0: 0, s1: C.x0 - Z.x0, a1: 'out' },
    { A: [C.x1, Z.z0], B: [Z.x1, Z.z0], s0: 0, s1: Z.x1 - C.x1, a0: 'out' },
    // pasillo: se corta en los tapajuntas de las puertas A, C, B y la del dormitorio
    { A: [C.x0, C.z1], B: [C.x0, C.z0], s0: 0, s1: sW(dA[1]), a0: 'out', a1: 'cut' },
    { A: [C.x0, C.z1], B: [C.x0, C.z0], s0: sW(dA[0]), s1: sW(dC[1]), a0: 'cut', a1: 'cut' },
    { A: [C.x0, C.z1], B: [C.x0, C.z0], s0: sW(dC[0]), s1: C.z1 - C.z0, a0: 'cut' },
    { A: [C.x1, C.z0], B: [C.x1, C.z1], s0: 0, s1: sE(dB[0]), a1: 'cut' },
    { A: [C.x1, C.z0], B: [C.x1, C.z1], s0: sE(dB[1]), s1: sE(dBed[0]), a0: 'cut', a1: 'cut' },
    { A: [C.x1, C.z0], B: [C.x1, C.z1], s0: sE(dBed[1]), s1: C.z1 - C.z0, a0: 'cut', a1: 'out' },
    // fondo, a los lados de la cortina: corte visto (los canutillos rozarían una vuelta)
    { A: [C.x0, C.z0], B: [C.x1, C.z0], s0: 0, s1: E.x0 - C.x0, a1: 'end' },
    { A: [C.x0, C.z0], B: [C.x1, C.z0], s0: E.x1 - C.x0, s1: C.x1 - C.x0, a0: 'end' },
  ];
  const wood = [
    { A: [Bd.x0, Bd.z1], B: [Bd.x0, Bd.z0], s0: 0, s1: sBW(dBed[1]), a1: 'cut' },
    { A: [Bd.x0, Bd.z1], B: [Bd.x0, Bd.z0], s0: sBW(dBed[0]), s1: Bd.z1 - Bd.z0, a0: 'cut' },
    { A: [Bd.x0, Bd.z0], B: [Bd.x1, Bd.z0], s0: 0, s1: Bd.x1 - Bd.x0 },
    { A: [Bd.x1, Bd.z0], B: [Bd.x1, Bd.z1], s0: 0, s1: Bd.z1 - Bd.z0 },
    { A: [Bd.x1, Bd.z1], B: [Bd.x0, Bd.z1], s0: 0, s1: Bd.x1 - Bd.x0 },
  ];

  const rnd = mulberry32(1974);
  const add = (P, mat, list, name, piece) => list.forEach((r, i) => {
    // el barro empieza con pieza entera en la punta; el pino, por cualquier sitio del listón
    const u0 = piece ? piece * Math.floor(rnd() * 12) - r.s0 : rnd() * 10;
    const m = new THREE.Mesh(sweep(P, r, u0), mat);
    m.name = name + i;
    m.receiveShadow = true;
    group.add(m);
  });
  add(CLAY, clayMat, clay, 'skirt-clay-', CLAY_PIECE);
  add(WOOD, woodMat, wood, 'skirt-wood-', 0);
  return group;
}
