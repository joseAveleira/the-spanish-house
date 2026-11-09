// La niña de la comunión pegada al cristal martelé de la puerta del baño (el golpe del primer
// puzle, world/house/bathdoor.js) y lo que deja: las grietas y el vaho de su aliento.
//
// Va pintada sobre los dos cristales de abajo (una malla y un draw call; nada mientras no se ve):
// la foto de verdad del retrato del dormitorio, recortada contra su fondo negro, y unas manos con
// guantes blancos pintadas aquí. Lo que toca el vidrio (la cara aplastada, las yemas, la base de
// las palmas) se ve casi nítido; lo que queda unos centímetros detrás (el velo, la corona, el
// pelo, las mangas) llega roto por los hoyuelos del martelé y borroso. La alumbra tu vela a través
// del cristal (cae con la distancia punto a punto) y sus brillos en el vidrio quedan por encima.
//
//   const ghost = createGlassGhost({ leaf, paneRects, image, hammered, normalScale, seed })
//   ghost.flash({ duration })   se estampa contra el vidrio, se queda un instante y se va
//   ghost.crack()               el cristal se raja (las grietas brillan con la vela)
//   ghost.clear()               todo fuera (cuando el cristal revienta)
//   ghost.update(dt, light, light2)  cada fotograma; light = la vela de la mano, light2 = otra luz
//                               que alumbre la puerta (la bombilla); PointLight o null
//   ghost.visible · ghost.textures (para subirlas al cargar) · ghost.dispose()
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures/common.js';
import { hammeredGlassNormal } from '../world/textures/misc.js';
import { mulberry32 } from '../lib/noise.js';

// El lienzo cubre los dos cristales de abajo (metros en la hoja: origen en la bisagra, abajo;
// +X hacia el pestillo, +Y arriba; se ve desde +Z, el pasillo)
const W = 512, H = 432;
const X0 = 0.08, X1 = 0.7, PPM = W / (X1 - X0), Y0 = 1.02, Y1 = Y0 + H / PPM;
const cx = (x) => (x - X0) * PPM, cy = (y) => (Y1 - y) * PPM;
// La foto (768 × 1024): los ojos a 63 px, que en una niña de unos 8 años son 5,5 cm
const PHOTO = { w: 768, h: 1024, eyes: [373.5, 203], eyeL: [342, 203], eyeR: [405, 203], nose: [372, 242], mouth: [377, 272], mpp: 0.055 / 63 };
const K = PHOTO.mpp * PPM; // px de la foto → px del lienzo
const EYES = [0.545, 1.235]; // dónde quedan sus ojos en la hoja: en el cristal del lado del pestillo
const p2c = (px, py) => [cx(EYES[0]) + (px - PHOTO.eyes[0]) * K, cy(EYES[1]) + (py - PHOTO.eyes[1]) * K];
// las manos enguantadas contra el vidrio: x, y (m en la hoja), giro (rad, en el lienzo) y lado
// (1 = su mano derecha, que se ve a la izquierda, con el pulgar hacia la cara)
const HANDS = [[0.284, 1.282, -0.3, 1], [0.632, 1.392, 0.22, -1]];
const HAND_CM = (PPM / 100) * 0.9; // px por cm de mano (manos de niña)
const T_IN = 0.035, T_OUT = 0.075; // s: se estampa · se despega
const BREATH = 3; // s que tarda en irse el vaho

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// ------------------------------------------------------------------ las manos
// Mano con guante blanco, la palma contra el cristal (unidades: cm; pulgar hacia +x, dedos
// hacia -y). Al apretar una mano contra un vidrio tocan la base de la palma, las almohadillas
// bajo los dedos, la del pulgar y las yemas; el hueco de la palma, no (como una huella)
const FINGERS = [ // base (cm), giro (rad, 0 = hacia arriba), largo, ancho: meñique → índice, y el pulgar
  [-2.45, -3.0, -0.2, 4.4, 1.3], [-0.85, -3.4, -0.07, 5.5, 1.42], [0.8, -3.5, 0.04, 6.0, 1.46], [2.35, -3.1, 0.17, 5.3, 1.42], [2.95, 0.7, 0.98, 4.5, 1.7],
];
const tipOf = (f, k = 1) => [f[0] + Math.sin(f[2]) * f[3] * k, f[1] - Math.cos(f[2]) * f[3] * k];
function palmPath(c) {
  c.beginPath();
  c.moveTo(-2.5, 3.9);
  c.bezierCurveTo(-3.2, 3.1, -3.4, 1.8, -3.3, 0.6);
  c.lineTo(-3.25, -2.4);
  c.quadraticCurveTo(-3.1, -3.25, -2.4, -3.35);
  c.bezierCurveTo(-1.2, -3.75, 1.1, -3.85, 2.5, -3.3);
  c.quadraticCurveTo(3.15, -2.9, 3.15, -1.8);
  c.bezierCurveTo(3.3, -0.6, 3.75, 0.6, 3.5, 1.6);
  c.bezierCurveTo(3.2, 2.7, 2.8, 3.3, 2.4, 3.95);
  c.closePath();
}
function handShape(c) { // palma y dedos, de una pieza (con el relleno y el trazo puestos)
  palmPath(c);
  c.fill();
  c.lineCap = 'round';
  for (const f of FINGERS) {
    const [tx, ty] = tipOf(f);
    c.lineWidth = f[4];
    c.beginPath();
    c.moveTo(f[0], f[1] + 0.4);
    c.lineTo(tx, ty);
    c.stroke();
  }
}
const blob = (c, x, y, rx, ry, rot, color) => { // mancha blanda (degradado radial estirado)
  c.save();
  c.translate(x, y);
  c.rotate(rot);
  c.scale(rx, ry);
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, color);
  g.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  c.fillStyle = g;
  c.fillRect(-1, -1, 2, 2);
  c.restore();
};
// las zonas que aprietan: base de la palma, almohadillas, pulgar y yemas
function pads(c, color, k = 1) {
  blob(c, 0.1, 2.3, 2.5 * k, 1.35 * k, 0, color);
  for (const f of FINGERS.slice(0, 4)) blob(c, f[0], f[1] + 0.5, 1.0 * k, 0.75 * k, 0, color);
  blob(c, 2.55, 1.0, 1.05 * k, 1.7 * k, 0.5, color);
  for (const f of FINGERS) { const [x, y] = tipOf(f, 0.84); blob(c, x, y, f[4] * 0.5 * k, f[4] * 0.75 * k, f[2], color); }
}
function drawHand(c, [x, y, ang, side], mode) {
  c.save();
  c.translate(cx(x), cy(y));
  c.rotate(ang);
  c.scale(side * HAND_CM, HAND_CM);
  if (mode === 'touch') {
    c.fillStyle = 'rgba(255,255,255,0.12)'; // el puño, detrás
    c.fillRect(-2.55, 3.3, 5.0, 2.9);
    c.fillStyle = c.strokeStyle = '#7d7d7d';
    handShape(c);
    c.globalCompositeOperation = 'source-atop';
    blob(c, 0, -0.5, 2.0, 1.9, 0, 'rgba(0,0,0,0.55)'); // el hueco de la palma no toca
    pads(c, 'rgba(255,255,255,1)');
    c.restore();
    return;
  }
  // puño del guante con su puntilla
  c.fillStyle = '#bdb9b2';
  c.fillRect(-2.55, 3.3, 5.0, 2.9);
  c.fillStyle = '#d6d2cb';
  c.beginPath();
  for (let i = 0; i <= 8; i++) c.arc(-2.55 + (i * 5.0) / 8, 6.2, 0.33, 0, Math.PI);
  c.fill();
  c.fillStyle = c.strokeStyle = '#c4c0b9';
  handShape(c);
  c.globalCompositeOperation = 'source-atop';
  blob(c, 0, -0.5, 2.2, 2.0, 0, 'rgba(20,18,16,0.22)'); // el hueco, en sombra
  pads(c, 'rgba(255,255,255,0.55)'); // lo aplastado, más claro
  c.strokeStyle = 'rgba(40,38,35,0.28)'; // cantos
  c.lineWidth = 0.55;
  palmPath(c);
  c.stroke();
  c.lineWidth = 0.12; // pliegues de la tela en los nudillos y entre los dedos
  c.strokeStyle = 'rgba(50,48,44,0.35)';
  for (const f of FINGERS.slice(0, 4)) {
    for (const k of [0.38, 0.66]) {
      const [mx, my] = tipOf(f, k), px = Math.cos(f[2]) * f[4] * 0.38, py = Math.sin(f[2]) * f[4] * 0.38;
      c.beginPath();
      c.moveTo(mx - px, my - py);
      c.lineTo(mx + px, my + py);
      c.stroke();
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = FINGERS[i], b = FINGERS[i + 1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, ma = (a[2] + b[2]) / 2;
    c.beginPath();
    c.moveTo(mx, my + 0.3);
    c.lineTo(mx + Math.sin(ma) * 1.5, my - Math.cos(ma) * 1.5);
    c.stroke();
  }
  c.restore();
}

// las mangas del vestido, detrás de las manos (no tocan el cristal: llegan borrosas)
function drawSleeves(c) {
  c.strokeStyle = '#b9b5ae';
  c.lineCap = 'round';
  for (const [x, y, ang, side] of HANDS) {
    c.save();
    c.translate(cx(x), cy(y));
    c.rotate(ang);
    c.scale(side * HAND_CM, HAND_CM);
    c.lineWidth = 6.6;
    c.beginPath();
    c.moveTo(0, 6.5);
    c.quadraticCurveTo(-1.5, 14, -6, 24);
    c.stroke();
    c.restore();
  }
}

// sin la foto: una cara pálida y sin rasgos, el pelo y un velo (para no quedarse sin susto)
function fallbackFace(c) {
  const [ex, ey] = p2c(...PHOTO.eyes);
  c.fillStyle = '#8a8a8a';
  c.beginPath();
  c.ellipse(ex, ey - 30, 120, 150, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#b8b8b8';
  c.beginPath();
  c.ellipse(ex, ey + 22, 44, 58, 0, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#111';
  for (const dx of [-23, 23]) { c.beginPath(); c.ellipse(ex + dx, ey, 9, 7, 0, 0, Math.PI * 2); c.fill(); }
}

// La niña: R = blanco·alfa (premultiplicado: así se emborrona bien al bajar de mip), G = alfa,
// B = cuánto toca el vidrio
function ghostTexture(image, seed) {
  const rnd = mulberry32(seed);
  const photo = makeCanvas(W, H), pc = photo.getContext('2d');
  pc.fillStyle = '#000';
  pc.fillRect(0, 0, W, H);
  if (image) { const [ox, oy] = p2c(0, 0); pc.drawImage(image, ox, oy, PHOTO.w * K, PHOTO.h * K); } else fallbackFace(pc);
  const sleeves = makeCanvas(W, H), hands = makeCanvas(W, H), touch = makeCanvas(W, H);
  drawSleeves(sleeves.getContext('2d'));
  for (const h of HANDS) { drawHand(hands.getContext('2d'), h, 'lum'); drawHand(touch.getContext('2d'), h, 'touch'); }
  const data = (cv) => cv.getContext('2d').getImageData(0, 0, W, H).data;
  const P = data(photo), S = data(sleeves), Hd = data(hands), Td = data(touch);
  const out = makeCanvas(W, H), oc = out.getContext('2d'), img = oc.createImageData(W, H), O = img.data;
  // la cara contra el vidrio (alrededor de la nariz) y las cuencas de los ojos, que no tocan
  const [fx, fy] = p2c(PHOTO.nose[0], PHOTO.nose[1] + 4), frx = 50 * K, fry = 66 * K;
  const [lx, ly] = p2c(...PHOTO.eyeL), [rx, ry] = p2c(...PHOTO.eyeR), er = 15 * K;
  for (let y = 0, i = 0; y < H; y++) {
    for (let x = 0; x < W; x++, i += 4) {
      const lum = P[i] / 255, rf = Math.hypot((x - fx) / frx, (y - fy) / fry);
      // recortada contra el fondo negro: la cara, entera; el tul del velo, a medias; el pelo y
      // las cuencas (oscuros), casi nada
      const face = 1 - smooth(0.85, 1.2, rf);
      let a = face * smooth(0.05, 0.28, lum) + (1 - face) * smooth(0.12, 0.6, lum);
      let c = (1 - smooth(0.66, 1.0, rf)) * a;
      c *= 0.25 + 0.75 * smooth(0.55, 1.3, Math.min(Math.hypot(x - lx, y - ly), Math.hypot(x - rx, y - ry)) / er);
      let pm = Math.min(1, lum + 0.09 * c) * a; // la piel aplastada palidece
      const sa = S[i + 3] / 255; // mangas
      pm = (S[i] / 255) * sa + pm * (1 - sa); a = sa + a * (1 - sa); c *= 1 - sa;
      const ha = Hd[i + 3] / 255; // manos (con el grano de la tela)
      if (ha > 0) {
        pm = (Hd[i] / 255) * (0.95 + 0.1 * rnd()) * ha + pm * (1 - ha); a = ha + a * (1 - ha);
        c = (Td[i] / 255) * (Td[i + 3] / 255) * ha + c * (1 - ha);
      }
      O[i] = Math.min(255, pm * 255); O[i + 1] = a * 255; O[i + 2] = c * 255; O[i + 3] = 255;
    }
  }
  oc.putImageData(img, 0, 0);
  return canvasTexture(out, { srgb: false, aniso: 4 });
}

// ------------------------------------------------------------------ las grietas y el vaho
// R: la raja, G: sus brillos (desde donde golpeó la base de cada palma; cada cristal por su
// cuenta: no pasan por la madera), B: el vaho del aliento junto a la boca
function crackTexture(rects, seed) {
  const rnd = mulberry32(seed);
  const cv = makeCanvas(W, H), c = cv.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, W, H);
  c.globalCompositeOperation = 'lighter';
  c.lineCap = 'round';
  c.lineJoin = 'round';
  const line = (pts, w, red, glint) => {
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]);
    c.lineWidth = w;
    c.strokeStyle = `rgb(${red},0,0)`;
    c.stroke();
    c.lineWidth = Math.max(0.6, w * 0.6);
    c.strokeStyle = 'rgb(0,255,0)';
    for (let i = 1; i < pts.length; i++) { // brillos: tramos sueltos de la raja
      if (rnd() > glint) continue;
      c.beginPath();
      c.moveTo(pts[i - 1][0], pts[i - 1][1]);
      c.lineTo(pts[i][0], pts[i][1]);
      c.stroke();
    }
  };
  const star = (ox, oy, rays, reach, rect) => {
    c.save();
    c.beginPath();
    c.rect(rect.x0, rect.y0, rect.x1 - rect.x0, rect.y1 - rect.y0);
    c.clip();
    const all = [];
    for (let r = 0; r < rays; r++) {
      let a = (r / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.6, x = ox, y = oy;
      const long = rnd() < 0.3, len = reach * (long ? 2.6 + rnd() : 0.3 + 0.7 * Math.pow(rnd(), 1.5)), drift = (rnd() - 0.5) * 0.08, pts = [[x, y]];
      for (let d = 0; d < len;) {
        const st = 3.5 + rnd() * 8;
        a += (rnd() - 0.5) * 0.3 + drift;
        x += Math.cos(a) * st; y += Math.sin(a) * st; d += st;
        pts.push([x, y]);
      }
      all.push(pts);
      line(pts, long ? 1.1 : 0.95, 120, 0.35);
    }
    for (const R of [8, 18, 31]) { // la telaraña: trozos de anillo entre rayo y rayo
      for (let r = 0; r < all.length; r++) {
        if (rnd() < 0.45) continue;
        const A = all[r], B = all[(r + 1) % all.length], j = Math.round(R / 7.5);
        if (A.length <= j || B.length <= j) continue;
        const pa = A[j], pb = B[j];
        if (Math.hypot(pa[0] - pb[0], pa[1] - pb[1]) > R * 1.4) continue;
        line([pa, [(pa[0] + pb[0]) / 2 + (rnd() - 0.5) * 3, (pa[1] + pb[1]) / 2 + (rnd() - 0.5) * 3], pb], 0.8, 90, 0.25);
      }
    }
    for (let i = 0; i < 10; i++) { // donde pegó: el vidrio molido
      const a = rnd() * Math.PI * 2, r0 = rnd() * 2.5, r1 = r0 + 1.5 + rnd() * 4;
      line([[ox + Math.cos(a) * r0, oy + Math.sin(a) * r0], [ox + Math.cos(a + 0.35) * r1, oy + Math.sin(a + 0.35) * r1]], 0.9, 150, 0.7);
    }
    c.restore();
  };
  const paneOf = (x) => rects.find((r) => x >= r.x0 && x <= r.x1) || rects[0];
  for (const [i, h] of HANDS.entries()) {
    const px = cx(h[0]) - Math.sin(h[2]) * 2 * HAND_CM, py = cy(h[1]) + 2.2 * HAND_CM; // bajo la base de la palma
    star(px, py, i === 1 ? 12 : 9, i === 1 ? 62 : 46, paneOf(px));
  }
  const [mx, my] = p2c(PHOTO.mouth[0], PHOTO.mouth[1] + 8); // el vaho, junto a la boca
  for (let i = 0; i < 16; i++) { // una nube irregular de unos 10 cm, tenue
    const bx = mx + (rnd() - 0.5) * 42, by = my + (rnd() - 0.5) * 22, br = 14 + rnd() * 18;
    const g = c.createRadialGradient(bx, by, 0, bx, by, br);
    g.addColorStop(0, `rgba(0,0,${16 + Math.floor(rnd() * 24)},1)`);
    g.addColorStop(1, 'rgba(0,0,0,1)');
    c.fillStyle = g;
    c.fillRect(bx - br, by - br, br * 2, br * 2);
  }
  return canvasTexture(cv, { srgb: false, aniso: 4 });
}

// ------------------------------------------------------------------ el material
const VERT = /* glsl */ `
  attribute vec2 huv;
  varying vec2 vUv; varying vec2 vHuv; varying vec3 vW;
  void main() {
    vUv = uv; vHuv = huv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = /* glsl */ `
  uniform sampler2D tGhost; uniform sampler2D tCrack; uniform sampler2D tHammer;
  uniform float uVis; uniform float uContact; uniform float uScale; uniform float uCrack; uniform float uBreath; uniform float uNormal;
  uniform vec2 uCenter;
  uniform vec3 uLpos; uniform vec3 uLcol; uniform float uLdecay; uniform float uLrange; uniform vec3 uFloor;
  uniform vec3 uL2pos; uniform vec3 uL2col; uniform float uL2decay; uniform float uL2range;
  uniform vec3 uNw; uniform vec3 uTx; uniform vec3 uTy;
  varying vec2 vUv; varying vec2 vHuv; varying vec3 vW;
  // cuánto llega de una luz puntual (como las de three: cae con la distancia y se corta en su alcance)
  float falloff(vec3 L, float decay, float range) {
    float d = max(0.12, length(L)), f = 1.0 / pow(d, decay);
    if (range > 0.0) { float q = clamp(1.0 - pow(d / range, 4.0), 0.0, 1.0); f *= q * q; }
    return f;
  }
  void main() {
    vec2 nr = texture2D(tHammer, vHuv).xy * 2.0 - 1.0, n = nr * uNormal;
    // tu vela: cae con la distancia punto a punto; lo que pasa el vidrio a la ida y a la vuelta
    vec3 L = uLpos - vW, L2 = uL2pos - vW;
    vec3 Ld = normalize(L), L2d = normalize(L2);
    float f = falloff(L, uLdecay, uLrange), f2 = falloff(L2, uL2decay, uL2range);
    vec3 lit = (uLcol * f * max(0.3, dot(Ld, uNw)) + uL2col * f2 * max(0.3, dot(L2d, uNw))) * 0.175;
    vec3 light = uFloor + lit;
    // los hoyuelos del vidrio, de cara a la vela y a ti: sus brillos van por encima de ella
    vec3 N = normalize(uNw + (uTx * nr.x + uTy * nr.y) * 0.9), V = normalize(cameraPosition - vW);
    float nh = max(dot(N, normalize(Ld + V)), 0.0);
    vec3 col = vec3(0.0);
    float a = 0.0;
    if (uVis > 0.001) {
      // poco desvío y nitidez en lo que toca; mucho y borroso en lo de detrás
      vec2 uv = uCenter + (vUv - uCenter) / uScale;
      vec4 s = texture2D(tGhost, uv + n * 0.0025);
      vec4 b = texture2D(tGhost, uv + n * 0.016, 3.1);
      float c = s.b * uContact;
      float al = mix(b.g * 0.7, s.g * 0.97, c);
      float pm = mix(b.r * 0.44, s.r * 0.97, c); // lo de detrás llega más apagado
      float lum = pm / max(al, 0.002);
      a = al * uVis;
      col = pow(vec3(lum), vec3(2.2)) * light * a + uLcol * f * pow(nh, 140.0) * 0.032 * a;
    }
    if (uCrack > 0.001) {
      vec4 k = texture2D(tCrack, vUv);
      float glint = 0.3 + 2.6 * pow(nh, 10.0);
      col += lit * (k.g * 1.5 * glint + k.r * 0.22) * uCrack + light * k.b * 0.6 * uBreath;
      a = clamp(a + k.b * 0.28 * uBreath + k.r * 0.1 * uCrack, 0.0, 1.0);
    }
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createGlassGhost({ leaf, paneRects, image = null, hammered = null, normalScale = 0.65, seed = 1 }) {
  // los cristales de abajo (en la hoja) y en el lienzo
  const panes = paneRects.filter((r) => r.y + r.h / 2 < 1.56);
  const Z = 0.0047; // un pelo por delante del vidrio (que está a 4 mm)
  const pos = [], uv = [], huv = [], idx = [];
  for (const r of panes) {
    const x0 = r.x - r.w / 2, x1 = r.x + r.w / 2, y0 = r.y - r.h / 2, y1 = r.y + r.h / 2, b = pos.length / 3;
    for (const [x, y, hu, hv] of [[x0, y0, 0, 0], [x1, y0, 1, 0], [x1, y1, 1, 1], [x0, y1, 0, 1]]) {
      pos.push(x, y, Z);
      uv.push((x - X0) / (X1 - X0), (y - Y0) / (Y1 - Y0));
      huv.push(hu * 3, hv * 3); // como el cristal: el martelé se repite 3 × 3 en cada hueco
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('huv', new THREE.Float32BufferAttribute(huv, 2));
  geo.setIndex(idx);
  const rects = panes.map((r) => ({ x0: cx(r.x - r.w / 2), x1: cx(r.x + r.w / 2), y0: cy(r.y + r.h / 2), y1: cy(r.y - r.h / 2) }));
  const ownHammer = !hammered;
  const tHammer = hammered || hammeredGlassNormal();
  const tGhost = ghostTexture(image, 11 + seed), tCrack = crackTexture(rects, 97 + seed);
  const [fcx, fcy] = p2c(...PHOTO.nose);
  const mat = new THREE.ShaderMaterial({
    name: 'glassGhost',
    uniforms: {
      tGhost: { value: tGhost }, tCrack: { value: tCrack }, tHammer: { value: tHammer },
      uVis: { value: 0 }, uContact: { value: 1 }, uScale: { value: 1 }, uCrack: { value: 0 }, uBreath: { value: 0 }, uNormal: { value: normalScale },
      uCenter: { value: new THREE.Vector2(fcx / W, 1 - fcy / H) },
      uLpos: { value: new THREE.Vector3(0, -50, 0) }, uLcol: { value: new THREE.Vector3() }, uLdecay: { value: 2 }, uLrange: { value: 0 },
      uL2pos: { value: new THREE.Vector3(0, -50, 0) }, uL2col: { value: new THREE.Vector3() }, uL2decay: { value: 2 }, uL2range: { value: 0 },
      uFloor: { value: new THREE.Vector3(0.018, 0.019, 0.026) }, // un fondo frío: así nunca desaparece del todo
      uNw: { value: new THREE.Vector3(0, 0, 1) }, uTx: { value: new THREE.Vector3(1, 0, 0) }, uTy: { value: new THREE.Vector3(0, 1, 0) },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, premultipliedAlpha: true,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'glassGhost';
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.userData.dynamic = true;
  mesh.renderOrder = 3;
  mesh.visible = false; // (su shader se compila al cargar con el resto, aunque esté oculta; las texturas se suben con initTexture)
  leaf.add(mesh);

  const st = { t: -1, dur: 0.3, cracked: false, breath: 0 };
  const U = mat.uniforms, tint = new THREE.Color();

  // una luz puntual en su hueco de uniforms (la vela: 'uL'; la otra: 'uL2'); un poco más pálida
  function setLight(k, L) {
    if (!L || !(L.intensity > 0)) { U[k + 'col'].value.set(0, 0, 0); return; }
    L.getWorldPosition(U[k + 'pos'].value);
    tint.copy(L.color);
    const g = (tint.r + tint.g + tint.b) / 3;
    tint.lerp({ r: g, g, b: g }, 0.3);
    U[k + 'col'].value.set(tint.r, tint.g, tint.b).multiplyScalar(L.intensity);
    U[k + 'decay'].value = L.decay || 2;
    U[k + 'range'].value = L.distance || 0;
  }
  // las luces y hacia dónde mira la hoja (para la luz y los brillos del vidrio)
  function light(L, L2) {
    leaf.updateWorldMatrix(true, false);
    const e = leaf.matrixWorld.elements;
    U.uTx.value.set(e[0], e[1], e[2]).normalize();
    U.uTy.value.set(e[4], e[5], e[6]).normalize();
    U.uNw.value.set(e[8], e[9], e[10]).normalize();
    setLight('uL', L);
    setLight('uL2', L2);
  }

  return {
    mesh,
    textures: [tGhost, tCrack],
    flash({ duration = 0.3 } = {}) { st.t = 0; st.dur = Math.max(T_IN + T_OUT + 0.02, duration); st.breath = 0; },
    crack() { st.cracked = true; },
    clear() { st.t = -1; st.cracked = false; st.breath = 0; mesh.visible = false; },
    get visible() { return st.t >= 0 || st.cracked || st.breath > 0.01; },
    update(dt, L, L2 = null) {
      let vis = 0, contact = 1, scale = 1;
      if (st.t >= 0) {
        st.t += dt;
        const t = st.t, D = st.dur;
        if (t < T_IN) { const u = t / T_IN; vis = 1; scale = 0.93 + 0.11 * u; contact = 0.2 + 0.8 * u; } // se estampa
        else if (t < D - T_OUT) { vis = 1; scale = 1.04 - 0.04 * smooth(0, 0.12, t - T_IN); } // aplastada contra el vidrio
        else if (t < D) { const u = (t - (D - T_OUT)) / T_OUT; vis = 1 - u; contact = 1 - 0.8 * u; scale = 1 - 0.05 * u; } // se despega
        else { st.t = -1; st.breath = 1; } // se ha ido: queda el vaho
      } else if (st.breath > 0) st.breath = Math.max(0, st.breath - dt / BREATH);
      const on = vis > 0 || st.cracked || st.breath > 0.01;
      mesh.visible = on;
      if (!on) return;
      U.uVis.value = vis;
      U.uContact.value = contact;
      U.uScale.value = scale;
      U.uCrack.value = st.cracked ? 1 : 0;
      U.uBreath.value = st.breath;
      light(L, L2);
    },
    dispose() {
      leaf.remove(mesh);
      geo.dispose();
      mat.dispose();
      tGhost.dispose();
      tCrack.dispose();
      if (ownHammer) tHammer.dispose();
    },
  };
}
