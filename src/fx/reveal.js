// Marcas que solo revela la vela del jugador: manos de niño de hollín, una mano
// adulta arrastrada pared abajo, letras arañadas con la uña, huellas descalzas de
// ceniza y palotes. Son calcomanías transparentes, iluminadas solo por la vela del
// jugador, que aparecen cuando la llama se acerca y queda delante de la superficie.
// Con otra luz, o con la vela apagada, no se ven.
//
// USO
//   import { Reveals } from './fx/reveal.js';
//   const reveals = new Reveals({ light: player.light }); // light opcional (color, intensidad, caída)
//   scene.add(reveals.group);                            // en la escena: coordenadas de mundo
//   const h = reveals.add({
//     kind: 'writing',            // 'handprints' | 'hand-drag' | 'writing' | 'footprints' | 'tally'
//     text: 'NO APAGUÉIS LA VELA',// writing: texto (tildes, Ñ, ¡¿; '\n' fuerza línea) · tally: nº de rayas
//     width: 1.1, height: 0.35,   // rectángulo de la marca (m)
//     position,                   // Vector3: centro, sobre la superficie
//     normal,                     // Vector3: hacia dónde mira la superficie
//     rotation: 0,                // giro (rad, antihorario visto de frente) sobre la normal
//     seed: 1,                    // variación reproducible
//     strength: 1,                // 0 = oculta, 1 = normal, >1 más marcada (animable con h.strength)
//     innerR, outerR,             // radios de revelado (m): pared 0.55/1.25 · suelo 0.95/1.75
//     count,                      // handprints: nº de manos · tally: nº de rayas (opcional)
//     onReveal: (h) => {},        // una sola vez, la primera vez que h.reveal >= 0.5
//   });
//   reveals.update(candleWorldPos, candleLevel, dt); // cada frame. candleLevel 0..1 (0 = apagada);
//                                                    // se suaviza dentro; dt opcional (s)
//   h.reveal (0..1, cuánto se ve ahora) · h.seen · h.mesh · h.strength
//   reveals.remove(h) · reveals.dispose()
//
// Orientación: en paredes el "arriba" de la marca es +Y del mundo; en suelos es -Z
// (girable con rotation). Las huellas de pies caminan hacia ese "arriba".
import * as THREE from 'three';
import { mulberry32, valueNoise2D } from '../lib/noise.js';

const WALL_R = [0.55, 1.25]; // radios de revelado por defecto en paredes
const FLOOR_R = [0.95, 1.75]; // en suelos (la vela va a ~1.1-1.3 m del suelo)
const LIFT = 0.0025; // separación de la superficie (m)
const MAX_TEX = 1024;
const PX_PER_M = 1000; // densidad máxima de las marcas de un solo lienzo

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, v) => {
  const t = clamp((v - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------------------
// Shader: alfa = textura * fuerza * nivel de vela * cercanía de la llama.
// El color se ilumina solo con la vela (misma fórmula física que three.js),
// así que nunca brilla por sí mismo.
// ---------------------------------------------------------------------------
const VS = /* glsl */ `
attribute float aFade;
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
varying float vFade;
#ifdef USE_RELIEF
varying vec3 vT;
varying vec3 vB;
#endif
void main() {
  vUv = uv;
  vFade = aFade;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  mat3 m = mat3(modelMatrix);
  vN = normalize(m * normal);
  #ifdef USE_RELIEF
  vT = normalize(m * vec3(1.0, 0.0, 0.0));
  vB = normalize(m * vec3(0.0, 1.0, 0.0));
  #endif
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FS = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uCandle;
uniform vec3 uLightCol;
uniform vec3 uAmbient;
uniform vec2 uFall;
uniform vec2 uRadii;
uniform float uLevel;
uniform float uStrength;
#ifdef USE_RELIEF
uniform sampler2D uNormalMap;
uniform float uRelief;
varying vec3 vT;
varying vec3 vB;
#endif
varying vec2 vUv;
varying vec3 vWorld;
varying vec3 vN;
varying float vFade;
void main() {
  vec3 toL = uCandle - vWorld;
  float d = length(toL);
  vec3 L = toL / max(d, 1e-4);
  vec3 N = normalize(vN);
  // solo con la llama cerca y delante de la superficie
  float reveal = (1.0 - smoothstep(uRadii.x, uRadii.y, d)) * smoothstep(-0.02, 0.25, dot(N, L));
  reveal *= uLevel * uStrength * vFade;
  if (reveal < 0.004) discard;
  vec4 tex = texture2D(uMap, vUv);
  // lo denso aparece antes; lo tenue pide acercar la llama
  float r = min(reveal, 1.0);
  float a = clamp(tex.a * pow(r, mix(2.2, 0.75, tex.a)) * max(reveal, 1.0), 0.0, 1.0);
  if (a < 0.003) discard;
  #ifdef USE_RELIEF
  vec3 tn = texture2D(uNormalMap, vUv).xyz * 2.0 - 1.0;
  tn.xy *= uRelief;
  N = normalize(normalize(vT) * tn.x + normalize(vB) * tn.y + N * tn.z);
  #endif
  float ndl = max(dot(N, L), 0.0);
  float att = 1.0 / max(pow(d, uFall.x), 0.01);
  if (uFall.y > 0.0) {
    float k = clamp(1.0 - pow(d / uFall.y, 4.0), 0.0, 1.0);
    att *= k * k;
  }
  vec3 col = tex.rgb * (uLightCol * (att * ndl * 0.31830989) + uAmbient);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------------------
// Ruido y utilidades de píxel
// ---------------------------------------------------------------------------
const TILE = 256;
const noiseTiles = new Map();

// fbm periódico 256x256 normalizado a [0,1] (una red distinta por octava)
function noiseTile(seed, freq = 8, octaves = 4) {
  const key = `${seed}:${freq}:${octaves}`;
  let t = noiseTiles.get(key);
  if (t) return t;
  const fns = [];
  for (let k = 0; k < octaves; k++) fns.push(valueNoise2D(seed + k * 101, Math.min(256, freq << k)));
  t = new Float32Array(TILE * TILE);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      let s = 0, amp = 0.5, norm = 0;
      for (let k = 0; k < octaves; k++) {
        const f = (freq << k) / TILE;
        s += amp * fns[k](x * f, y * f);
        norm += amp;
        amp *= 0.5;
      }
      const v = s / norm;
      t[y * TILE + x] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const k = 1 / Math.max(1e-6, hi - lo);
  for (let i = 0; i < t.length; i++) t[i] = (t[i] - lo) * k;
  noiseTiles.set(key, t);
  return t;
}

// muestreo bilineal periódico
function nAt(t, x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const x0 = xi & 255, y0 = yi & 255, x1 = (x0 + 1) & 255, y1 = (y0 + 1) & 255;
  const a = t[y0 * TILE + x0], b = t[y0 * TILE + x1], c = t[y1 * TILE + x0], d = t[y1 * TILE + x1];
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

// ruido blanco por píxel (grano)
function hash2(x, y, s) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function boxBlur(src, w, h, r = 1) {
  if (r <= 0) return src;
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += src[row + clamp(x + k, 0, w - 1)];
      tmp[row + x] = s * inv;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[clamp(y + k, 0, h - 1) * w + x];
      out[y * w + x] = s * inv;
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Máscaras: lienzo opaco donde R, G y B son tres máscaras independientes
// (composición 'lighten' = máximo por canal, sin "cuentas" en los solapes).
// Al hornear se convierten en color + alfa sin pérdidas por premultiplicado.
// ---------------------------------------------------------------------------
function newCanvas(w, h) {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

function maskCtx(w, h) {
  const x = newCanvas(w, h).getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#000';
  x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = 'lighten';
  x.lineCap = 'round';
  x.lineJoin = 'round';
  return x;
}

function readMask(x) {
  const { width: w, height: h } = x.canvas;
  const d = x.getImageData(0, 0, w, h).data;
  const n = w * h;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    R[i] = d[j] / 255;
    G[i] = d[j + 1] / 255;
    B[i] = d[j + 2] / 255;
  }
  return { w, h, R, G, B };
}

const c255 = (v) => Math.round(clamp(v, 0, 1) * 255);
const RED = (v) => `rgb(${c255(v)},0,0)`;
const GREEN = (v) => `rgb(0,${c255(v)},0)`;
const BLUE = (v) => `rgb(0,0,${c255(v)})`;
const CHAN = [RED, GREEN, BLUE];

// contorno blando e irregular (curva suave entre puntos medios)
function blob(rnd, cx, cy, rx, ry, rot = 0, rough = 0.25, n = 16) {
  const p = new Path2D();
  const ph = rnd() * 6.283;
  const k1 = 2 + Math.floor(rnd() * 3), k2 = 5 + Math.floor(rnd() * 4);
  const cr = Math.cos(rot), sr = Math.sin(rot);
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832;
    const r = 1 + rough * (0.55 * Math.sin(a * k1 + ph) + 0.3 * Math.sin(a * k2 + ph * 1.7) + 0.3 * (rnd() - 0.5));
    const ex = Math.cos(a) * rx * r, ey = Math.sin(a) * ry * r;
    pts.push([cx + ex * cr - ey * sr, cy + ex * sr + ey * cr]);
  }
  for (let i = 0; i <= n; i++) {
    const a = pts[i % n], b = pts[(i + 1) % n];
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (i === 0) p.moveTo(mx, my);
    else p.quadraticCurveTo(a[0], a[1], mx, my);
  }
  p.closePath();
  return p;
}

// almohadilla: capas irregulares cada vez más densas hacia el centro
function pad(x, rnd, cx, cy, rx, ry, rot, val, chan = 0, layers = 4, rough = 0.26) {
  const col = CHAN[chan];
  for (let k = 0; k < layers; k++) {
    const s = 1 - (k / layers) * 0.6;
    x.fillStyle = col(val * (0.42 + (0.58 * (k + 1)) / layers));
    x.fill(blob(rnd, cx + (rnd() - 0.5) * rx * 0.18, cy + (rnd() - 0.5) * ry * 0.18, rx * s, ry * s, rot, rough));
  }
}

function strokePts(x, pts) {
  x.beginPath();
  x.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]);
  x.stroke();
}

// Marco local (y hacia arriba, unidad = largo de la mano o del pie) -> píxeles.
// mirror = -1 refleja en X (mano izquierda). (ox, oy) local cae en (cx, cy).
function frame(cx, cy, s, ang, mirror = 1, ox = 0, oy = 0) {
  const c = Math.cos(ang), sn = Math.sin(ang);
  return {
    s,
    p(lx, ly) {
      const vx = mirror * (lx - ox), vy = ly - oy;
      return [cx + (vx * c - vy * sn) * s, cy - (vx * sn + vy * c) * s];
    },
    r(rotLocal) {
      return -(mirror * rotLocal + ang);
    },
  };
}

// ---------------------------------------------------------------------------
// Horneado de máscaras a texturas
// ---------------------------------------------------------------------------
function dataTex(data, w, h, srgb) {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

// Normal map desde alturas (lienzo con y hacia abajo -> textura con v hacia arriba)
function normalTex(H, w, h, strength) {
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1) * w, yp = Math.min(h - 1, y + 1) * w, row = y * w;
    const oy = (h - 1 - y) * w;
    for (let x = 0; x < w; x++) {
      const xm = Math.max(0, x - 1), xp = Math.min(w - 1, x + 1);
      const dx = (H[row + xp] - H[row + xm]) * strength;
      const dy = (H[yp + x] - H[ym + x]) * strength;
      const il = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const o = (oy + x) * 4;
      out[o] = Math.round((-dx * il * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((dy * il * 0.5 + 0.5) * 255);
      out[o + 2] = Math.round((il * 0.5 + 0.5) * 255);
      out[o + 3] = 255;
    }
  }
  return dataTex(out, w, h, false);
}

// Hollín: R = densidad, G = huecos (pliegues, hueco de la palma).
function bakeSoot(mask, { seed = 1, blur = 1, striate = false } = {}) {
  const { w, h, R, G } = mask;
  const Rb = boxBlur(R, w, h, blur);
  const Gb = boxBlur(G, w, h, 1);
  const T = noiseTile(seed + 3, 8, 4);
  const T2 = striate ? noiseTile(seed + 17, 16, 3) : null;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const oy = (h - 1 - y) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = (oy + x) * 4;
      let d = Rb[i] * (1 - 0.9 * Gb[i]);
      if (d < 0.004) {
        out[o] = 16; out[o + 1] = 12; out[o + 2] = 10; out[o + 3] = 0;
        continue;
      }
      d *= (0.62 + 0.45 * nAt(T, x * 0.8, y * 0.8)) * (0.62 + 0.55 * nAt(T, x * 3.1 + 77, y * 3.1 + 31)); // moteado
      if (T2) d *= 0.45 + 0.85 * nAt(T2, x * 2.2, y * 0.07); // estrías del arrastre
      d *= 0.78 + 0.44 * hash2(x, y, seed); // grano
      const k = smooth(0.1, 0.8, d);
      out[o] = lerp(68, 15, k);
      out[o + 1] = lerp(53, 12, k);
      out[o + 2] = lerp(42, 10, k);
      out[o + 3] = clamp((d - 0.05) * 1.3, 0, 0.96) * 255;
    }
  }
  return { map: dataTex(new Uint8Array(out.buffer), w, h, true) };
}

// Ceniza/polvo: R = densidad. Granulado, más claro que el suelo.
function bakeDust(mask, seed = 1) {
  const { w, h, R } = mask;
  const Rb = boxBlur(R, w, h, 1);
  const T = noiseTile(seed + 11, 16, 3);
  const Tc = noiseTile(seed + 13, 64, 2); // grumos de 3-4 px
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const oy = (h - 1 - y) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = (oy + x) * 4;
      const g = hash2(x, y, seed);
      const k = 0.3 + 0.7 * g;
      out[o] = lerp(122, 214, k);
      out[o + 1] = lerp(117, 207, k);
      out[o + 2] = lerp(108, 194, k);
      const d = Rb[i] * (0.5 + 0.7 * nAt(T, x, y)) * (0.45 + 0.9 * nAt(Tc, x, y));
      out[o + 3] = d < 0.01 ? 0 : smooth(0.06, 0.6, d) * (0.45 + 0.55 * g) * 0.92 * 255;
    }
  }
  return { map: dataTex(new Uint8Array(out.buffer), w, h, true) };
}

// Arañazos: R = surco (yeso claro), G = borde sucio, B = desconchón de pintura.
function bakeScratch(mask, seed, pxm) {
  const { w, h, R, G, B } = mask;
  const Gb = boxBlur(G, w, h, 1);
  const T = noiseTile(seed + 5, 8, 4);
  const n = w * h;
  const out = new Uint8ClampedArray(n * 4);
  const hgt = new Float32Array(n);
  for (let y = 0; y < h; y++) {
    const oy = (h - 1 - y) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, o = (oy + x) * 4;
      const core = R[i], halo = Gb[i], chip = B[i];
      const m = nAt(T, x * 0.7, y * 0.7);
      const gr = hash2(x, y, seed);
      // mugre del borde -> pintura vieja levantada -> yeso recién arañado
      let r = 54 + 18 * m, g = 44 + 14 * m, b = 36 + 10 * m;
      const cv = chip * (0.85 + 0.15 * gr);
      r = lerp(r, 172 + 14 * m, cv);
      g = lerp(g, 160 + 12 * m, cv);
      b = lerp(b, 140 + 10 * m, cv);
      const kv = core * (0.88 + 0.12 * gr);
      const br = 0.9 + 0.12 * m;
      r = lerp(r, 238 * br, kv);
      g = lerp(g, 232 * br, kv);
      b = lerp(b, 218 * br, kv);
      out[o] = r;
      out[o + 1] = g;
      out[o + 2] = b;
      out[o + 3] = clamp(Math.max(core * 0.95, chip * 0.78, halo * 0.55), 0, 1) * 255;
      hgt[i] = 0.5 + 0.12 * halo - 0.5 * core - 0.14 * chip;
    }
  }
  return {
    map: dataTex(new Uint8Array(out.buffer), w, h, true),
    normalMap: normalTex(boxBlur(hgt, w, h, 1), w, h, clamp((2.6 * pxm) / 900, 1.4, 3.6)),
  };
}

// ---------------------------------------------------------------------------
// Manos (hollín). Coordenadas: muñeca en (0,0), dedos hacia +y, largo = 1.
// Mano derecha vista de frente: el pulgar queda a la izquierda (-x).
// ---------------------------------------------------------------------------
const HAND = {
  child: {
    pads: [
      // x, y, rx, ry, giro, valor
      [-0.1, 0.17, 0.125, 0.16, 0.35, 0.95], // tenar
      [0.12, 0.2, 0.1, 0.17, -0.12, 0.85], // hipotenar
      [-0.125, 0.47, 0.085, 0.062, 0.2, 0.9], // almohadillas bajo los dedos
      [0.0, 0.49, 0.085, 0.062, 0.0, 0.85],
      [0.125, 0.455, 0.08, 0.058, -0.25, 0.85],
    ],
    hollow: [0.02, 0.32, 0.095, 0.1],
    lines: [
      [[-0.21, 0.43], [-0.12, 0.33], [-0.06, 0.2], [-0.03, 0.06]], // vida
      [[-0.21, 0.42], [-0.05, 0.37], [0.16, 0.31]], // cabeza
      [[0.22, 0.43], [0.08, 0.45], [-0.08, 0.5]], // corazón
    ],
    // base x, base y, largo, ancho, ángulo (grados, + hacia el meñique)
    fingers: [[-0.155, 0.545, 0.37, 0.1, -9], [-0.05, 0.565, 0.42, 0.105, -2], [0.06, 0.55, 0.38, 0.1, 6], [0.16, 0.5, 0.3, 0.092, 15]],
    thumb: [-0.17, 0.2, 0.3, 0.115, -44],
    center: [-0.085, 0.49],
  },
  adult: {
    pads: [
      [-0.1, 0.16, 0.12, 0.15, 0.35, 0.95],
      [0.115, 0.19, 0.095, 0.16, -0.12, 0.85],
      [-0.12, 0.44, 0.078, 0.056, 0.2, 0.9],
      [0.0, 0.46, 0.078, 0.056, 0.0, 0.85],
      [0.118, 0.43, 0.074, 0.052, -0.25, 0.85],
    ],
    hollow: [0.02, 0.3, 0.09, 0.095],
    lines: [
      [[-0.2, 0.4], [-0.11, 0.31], [-0.06, 0.18], [-0.03, 0.05]],
      [[-0.2, 0.39], [-0.04, 0.34], [0.15, 0.29]],
      [[0.21, 0.4], [0.07, 0.42], [-0.08, 0.47]],
    ],
    fingers: [[-0.15, 0.515, 0.42, 0.083, -7], [-0.048, 0.53, 0.465, 0.088, -1], [0.055, 0.52, 0.43, 0.084, 5], [0.15, 0.475, 0.34, 0.077, 13]],
    thumb: [-0.165, 0.19, 0.36, 0.1, -46],
    center: [-0.08, 0.5],
  },
};

function fingerTip(H, i, F, sp = 1) {
  const [bx, by, len, , ang] = H.fingers[i];
  const phi = (ang * sp * Math.PI) / 180;
  return F.p(bx + Math.sin(phi) * len * 0.86, by + Math.cos(phi) * len * 0.86);
}

function drawHand(x, rnd, F, H, o = {}) {
  const v = o.density ?? 1, sp = o.spread ?? 1, s = F.s;
  const P = (lx, ly, rx, ry, rot, val, chan = 0, layers = 4, rough = 0.2) => {
    const [px, py] = F.p(lx, ly);
    pad(x, rnd, px, py, rx * s, ry * s, F.r(rot), val, chan, layers, rough);
  };
  // pliegue: línea fina, temblona y a trozos (canal G = hueco sin hollín)
  const crease = (pts, wid, val) => {
    const Q = resample(pts.map(([a, b]) => F.p(a, b)), Math.max(1, s * 0.02));
    x.strokeStyle = GREEN(val);
    for (let i = 0; i < Q.length - 1;) {
      const n = 2 + Math.floor(rnd() * 6);
      const seg = Q.slice(i, Math.min(Q.length, i + n + 1)).map(([a, b]) => [a + (rnd() - 0.5) * s * 0.006, b + (rnd() - 0.5) * s * 0.006]);
      x.lineWidth = wid * s * (0.6 + 0.6 * rnd());
      if (seg.length > 1 && rnd() > 0.18) strokePts(x, seg);
      i += n;
    }
  };
  if (!o.fingersOnly) {
    // silueta de la palma (media carga) + almohadillas (carga fuerte)
    if (o.upper) P(0, 0.43, 0.22, 0.13, 0, 0.5 * v, 0, 4, 0.16);
    else {
      P(0, 0.3, 0.215, 0.265, 0, 0.55 * v * (0.85 + 0.25 * rnd()), 0, 4, 0.14);
      P(0.01, 0.05, 0.13, 0.055, 0, 0.28 * v, 0, 3, 0.35); // muñeca, apenas
    }
    for (const [lx, ly, rx, ry, rot, val] of H.pads) {
      if (o.upper && ly < 0.3) continue;
      P(lx, ly, rx, ry, rot, val * v * (0.8 + 0.3 * rnd()));
    }
    if (!o.noGaps) {
      const [hx, hy, hrx, hry] = H.hollow;
      P(hx, hy, hrx, hry * 1.2, 0.5, 0.32 + 0.2 * rnd(), 1, 3, 0.45); // hueco de la palma
      for (const l of H.lines) crease(l, 0.009 + 0.004 * rnd(), 0.4 + 0.25 * rnd());
    }
  }
  const digit = ([bx, by, len, wid, ang], thumb) => {
    const phi = (ang * sp * Math.PI) / 180, dx = Math.sin(phi), dy = Math.cos(phi);
    const at = (t) => [bx + dx * t * len, by + dy * t * len];
    const seg = (t, ry, rxk, val) => {
      const [cx, cy] = at(t);
      P(cx, cy, wid * 0.5 * rxk, ry * len, -phi, val * v * (0.82 + 0.28 * rnd()), 0, 3, 0.12);
    };
    if (o.fingersOnly) { seg(0.82, 0.2, 0.95, 0.95); return; }
    seg(0.5, 0.52, 1.0, 0.6); // el dedo entero, continuo
    if (thumb) { seg(0.38, 0.22, 1.0, 0.7); seg(0.8, 0.22, 0.96, 0.95); }
    else { seg(0.22, 0.2, 1.0, 0.68); seg(0.57, 0.14, 0.95, 0.75); seg(0.84, 0.17, 0.93, 0.95); }
    if (o.noGaps) return;
    for (const tj of thumb ? [0.6] : [0.02, 0.43, 0.71]) {
      const c = at(tj + (rnd() - 0.5) * 0.03);
      const hw = wid * (0.3 + 0.12 * rnd()), off = (rnd() - 0.5) * wid * 0.2;
      const perp = (p, k) => [p[0] + dy * k, p[1] - dx * k];
      crease([perp(c, off - hw), perp([c[0] + dx * 0.012, c[1] + dy * 0.012], off), perp(c, off + hw)], 0.01 + 0.004 * rnd(), 0.5 + 0.25 * rnd());
    }
  };
  for (const f of H.fingers) digit(f, false);
  digit(H.thumb, true);
  // motas de hollín alrededor de las yemas y del borde de la palma
  if (!o.noGaps) {
    const ns = 14 + Math.floor(rnd() * 18);
    for (let i = 0; i < ns; i++) {
      let lx, ly;
      const a = rnd() * 6.283;
      if (rnd() < 0.6) {
        const [bx, by, len, wid, ang] = H.fingers[Math.floor(rnd() * 4)];
        const phi = (ang * sp * Math.PI) / 180, t = 0.75 + rnd() * 0.4, r = wid * (0.55 + 0.6 * rnd());
        lx = bx + Math.sin(phi) * t * len + Math.cos(a) * r;
        ly = by + Math.cos(phi) * t * len + Math.sin(a) * r;
      } else {
        lx = Math.cos(a) * 0.24 * (1 + 0.15 * rnd());
        ly = 0.3 + Math.sin(a) * 0.29 * (1 + 0.1 * rnd());
      }
      const [px, py] = F.p(lx, ly);
      x.fillStyle = RED((0.3 + 0.5 * rnd()) * v);
      x.beginPath();
      x.arc(px, py, s * (0.003 + 0.007 * rnd()), 0, 6.283);
      x.fill();
    }
  }
}

// Atlas de 8 manitas (4x2 casillas de 256 px)
function handAtlas() {
  const S = 256, cols = 4, rows = 2;
  const x = maskCtx(S * cols, S * rows);
  const rnd = mulberry32(9127);
  const H = HAND.child;
  const variants = [
    { side: 1 }, // derecha entera
    { side: -1, density: 0.9 }, // izquierda
    { side: 1, upper: true, density: 0.85 }, // solo la parte alta
    { side: -1, slide: true }, // resbalada hacia abajo
    { side: 1, density: 0.6 }, // vieja, tenue
    { side: -1, fingersOnly: true }, // solo las yemas
    { side: 1, double: true }, // apoyada dos veces
    { side: -1, spread: 1.5, density: 1.05 }, // dedos abiertos, mucho hollín
  ];
  const tiles = variants.map((o, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const fill = o.slide ? 0.66 : 0.8; // fracción de la casilla que ocupa el largo de la mano
    const L = S * fill;
    const cx = col * S + S / 2, cy = row * S + S * (o.slide ? 0.4 : 0.5);
    const at = (dx, dy, ang = 0) => frame(cx + dx, cy + dy, L, ang, o.side, H.center[0], H.center[1]);
    if (o.slide) for (let k = 4; k >= 1; k--) drawHand(x, rnd, at(0, k * L * 0.065), H, { ...o, noGaps: true, density: 0.55 * (1 - k / 5) });
    if (o.double) drawHand(x, rnd, at(L * 0.05, -L * 0.035, 0.07), H, { noGaps: true, density: 0.55 });
    drawHand(x, rnd, at(0, 0), H, o);
    const e = 0.5 / (S * cols); // medio texel hacia dentro
    return { u0: col / cols + e, u1: (col + 1) / cols - e, v0: 1 - (row + 1) / rows + e, v1: 1 - row / rows - e, fill, aspect: 1, side: o.side };
  });
  return { ...bakeSoot(readMask(x), { seed: 31 }), tiles };
}

function layoutHands(rnd, W, H, tiles, count) {
  const n = count ?? clamp(Math.round(3 + W * H * 6), 4, 9);
  const out = [];
  let tries = 0, last = -1;
  const place = (x, y, side, tile, flip) => {
    const len = 0.105 + rnd() * 0.03; // largo de una mano de niño (m)
    const q = len / tile.fill;
    const rot = -side * (0.08 + rnd() * 0.3) + (rnd() - 0.5) * 0.3; // se abren hacia fuera
    out.push({ x, y, w: q, h: q, rot, u0: tile.u0, v0: tile.v0, u1: tile.u1, v1: tile.v1, flipU: flip, fade: 0.6 + 0.4 * rnd() });
  };
  const free = (x, y) => out.every((p) => Math.hypot(p.x - x, p.y - y) > 0.075);
  while (out.length < n && tries++ < 600) {
    let ti = Math.floor(rnd() * tiles.length);
    if (ti === last) ti = (ti + 1) % tiles.length;
    const tile = tiles[ti];
    const q = 0.12 / tile.fill;
    const mx = Math.max(0, W / 2 - q * 0.42), my = Math.max(0, H / 2 - q * 0.45);
    const x = (rnd() * 2 - 1) * mx, y = (rnd() * 2 - 1) * my;
    if (!free(x, y)) continue;
    last = ti;
    const flip = rnd() < 0.3; // espejo: la otra mano
    const side = tile.side * (flip ? -1 : 1);
    place(x, y, side, tile, flip);
    // a veces las dos manos juntas, a la misma altura
    if (out.length < n && rnd() < 0.3) {
      const px = x - side * (0.085 + rnd() * 0.03), py = clamp(y + (rnd() - 0.5) * 0.03, -my, my);
      const pt = tiles[Math.floor(rnd() * tiles.length)];
      if (Math.abs(px) <= mx && free(px, py)) place(px, py, -side, pt, pt.side !== -side);
    }
  }
  return out;
}

// Mano adulta arrastrada pared abajo: huella arriba y regueros de los dedos
function streak(x, rnd, sx, sy, len, wid, towardX, o = {}) {
  if (len < 4) return;
  const n = Math.max(4, Math.round(len / 3));
  const conv = (towardX - sx) * (o.conv ?? 0.15 + 0.25 * rnd()); // los dedos se cierran al bajar
  const ph = rnd() * 40, gph = rnd() * 40, wob = wid * 0.22;
  const val = o.val ?? 0.95, taper = o.taper ?? 0.55;
  let px = sx, py = sy;
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const e = t * t * (3 - 2 * t);
    const nx = sx + conv * e + Math.sin(t * 7 + ph) * wob * t + Math.sin(t * 23 + ph * 2) * wob * 0.25;
    const ny = sy + len * t;
    // carga fuerte al principio, se agota, saltos donde la mano se levanta
    const gap = smooth(0.12, 0.42, 0.5 + 0.5 * Math.sin(t * 9 + gph) * Math.sin(t * 4.3 + gph * 0.7));
    const v = val * (t < 0.12 ? 1 : 1 - 0.72 * ((t - 0.12) / 0.88)) * (0.4 + 0.6 * gap) * (1 - smooth(0.9, 1, t) * 0.6);
    const ww = wid * (1 - taper * smooth(0.55, 1, t)) * (0.88 + 0.24 * rnd());
    // centro algo más limpio, bordes cargados: el hollín se acumula al barrer
    x.lineWidth = ww;
    x.strokeStyle = RED(v * 0.72);
    x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
    x.lineWidth = Math.max(0.8, ww * 0.18);
    x.strokeStyle = RED(v);
    for (const sgn of [-1, 1]) {
      const off = sgn * ww * 0.4;
      x.beginPath(); x.moveTo(px + off, py); x.lineTo(nx + off, ny); x.stroke();
    }
    px = nx;
    py = ny;
  }
}

function dragTexture(Wm, Hm, seed) {
  const pxm = Math.min(MAX_TEX / Math.max(Wm, Hm), PX_PER_M);
  const w = Math.max(32, Math.round(Wm * pxm)), h = Math.max(32, Math.round(Hm * pxm));
  const x = maskCtx(w, h);
  const rnd = mulberry32(seed * 104729 + 7);
  const H = HAND.adult;
  const hands = Wm > 0.55 ? 2 : 1;
  let side = rnd() < 0.5 ? 1 : -1;
  for (let k = 0; k < hands; k++, side = -side) {
    const L = Math.min((0.18 + 0.02 * rnd()) * pxm, w * (hands === 1 ? 0.7 : 0.4), h * 0.4);
    const cx = w * (hands === 1 ? 0.5 : k ? 0.7 : 0.3) + (rnd() - 0.5) * w * 0.06;
    const top = h * 0.03 + k * h * 0.1;
    const sp = 0.8 + rnd() * 0.3;
    const F = frame(cx, top + L * 0.5, L, (rnd() - 0.5) * 0.3 - side * 0.08, side, H.center[0], H.center[1]);
    drawHand(x, rnd, F, H, { density: 1, spread: sp, noGaps: true }); // emborronada: sin pliegues
    const [wx, wy] = F.p(0, 0.04);
    const longest = Math.floor(rnd() * 4); // un dedo llega casi abajo
    for (let i = 0; i < 4; i++) {
      // cada dedo sigue bajando en su columna: el reguero asoma bajo la palma
      const sx = lerp(wx, fingerTip(H, i, F, sp)[0], 0.85);
      const sy = wy - L * (0.1 + 0.06 * rnd());
      const k = i === longest ? 0.8 + 0.15 * rnd() : 0.3 + 0.45 * rnd();
      streak(x, rnd, sx, sy, (h * 0.97 - sy) * k, H.fingers[i][3] * L * 1.15, wx);
    }
    // talón de la mano: regueros anchos, cortos y flojos
    for (const [lx, ly] of [[-0.1, 0.12], [0.12, 0.15]]) {
      const [px, py] = F.p(lx, ly);
      streak(x, rnd, px, py, (h * 0.97 - py) * (0.15 + 0.2 * rnd()), 0.13 * L, wx, { val: 0.5, taper: 0.4, conv: 0.05 });
    }
  }
  return bakeSoot(readMask(x), { seed, striate: true });
}

// ---------------------------------------------------------------------------
// Pies descalzos (ceniza). Pie izquierdo: talón en y=0, dedos hacia +y,
// el dedo gordo hacia +x. El derecho es el mismo reflejado.
// ---------------------------------------------------------------------------
// x, y, rx, ry, giro
const TOES = [[0.105, 0.9, 0.062, 0.075, -0.1], [0.015, 0.895, 0.036, 0.045, 0], [-0.05, 0.865, 0.033, 0.04, 0.1], [-0.105, 0.825, 0.03, 0.036, 0.2], [-0.15, 0.77, 0.028, 0.032, 0.3]];
// borde exterior del puente (y, x, rx): estrecho en medio
const BAND = [[0.24, -0.06, 0.085], [0.31, -0.085, 0.06], [0.38, -0.105, 0.05], [0.45, -0.115, 0.05], [0.52, -0.115, 0.058], [0.58, -0.105, 0.07]];
// almohadillas del metatarso, en arco (más alto bajo el dedo gordo)
const BALL = [[-0.13, 0.635, 0.06, 0.06], [-0.06, 0.66, 0.07, 0.068], [0.02, 0.68, 0.075, 0.07], [0.1, 0.69, 0.08, 0.075]];

function drawFoot(x, rnd, F, o = {}) {
  const v = o.density ?? 1, hv = (o.heel ?? 1) * v, fv = (o.fore ?? 1) * v, bw = o.band ?? 1;
  const P = (lx, ly, rx, ry, rot, val, rough = 0.28) => {
    const [px, py] = F.p(lx, ly);
    pad(x, rnd, px, py, rx * F.s, ry * F.s, F.r(rot), val, 0, 4, rough);
  };
  P(0, 0.14, 0.12, 0.135, 0.05, 0.95 * hv, 0.22); // talón
  for (const [by, bx, brx] of BAND) P(bx + (bw - 1) * 0.03, by, brx * bw, 0.06, 0, 0.6 * (hv + fv) * 0.5 * (0.85 + 0.25 * rnd()), 0.2);
  for (const [bx, by, rx, ry] of BALL) P(bx, by, rx, ry, 0.12, fv * (0.82 + 0.18 * rnd()), 0.24);
  TOES.forEach(([tx, ty, rx, ry, rot], i) => {
    if (i > 2 && rnd() < 0.25) return; // los dedos pequeños a veces no marcan
    P(tx, ty, rx, ry, rot, fv * (0.95 - i * 0.06) * (0.8 + 0.3 * rnd()), 0.3);
  });
  if (o.push) {
    // al despegar, los dedos arrastran ceniza hacia delante
    for (const [tx, ty, rx] of TOES) {
      x.strokeStyle = RED(0.38 * fv);
      x.lineWidth = rx * F.s * 1.3;
      strokePts(x, [F.p(tx, ty), F.p(tx + (rnd() - 0.5) * 0.02, ty + 0.04 + 0.03 * rnd())]);
    }
  }
  // granos sueltos alrededor
  for (let i = 0; i < 26; i++) {
    const [px, py] = F.p((rnd() - 0.5) * 0.42, rnd() * 1.0);
    x.fillStyle = RED((0.25 + 0.5 * rnd()) * v);
    x.beginPath();
    x.arc(px, py, F.s * (0.003 + 0.005 * rnd()), 0, 6.283);
    x.fill();
  }
}

function footAtlas() {
  const TW = 160, TH = 320;
  const variants = [{}, { band: 1.6, density: 0.9 }, { fore: 0.55, density: 0.9 }, { heel: 0.4, push: true }];
  const x = maskCtx(TW * variants.length, TH);
  const rnd = mulberry32(4271);
  const fill = 0.86;
  const tiles = variants.map((o, i) => {
    drawFoot(x, rnd, frame(i * TW + TW / 2, TH / 2, TH * fill, 0, 1, 0, 0.5), o);
    const e = 0.5 / (TW * variants.length);
    return { u0: i / variants.length + e, u1: (i + 1) / variants.length - e, v0: 0, v1: 1, fill, aspect: TW / TH };
  });
  return { ...bakeDust(readMask(x), 29), tiles };
}

function layoutFeet(rnd, W, H, tiles) {
  const foot = 0.235 + (rnd() - 0.5) * 0.012; // pie de mujer mayor
  const qh = foot / tiles[0].fill, qw = qh * tiles[0].aspect;
  const n = clamp(Math.round((H - foot) / 0.36) + 2, 6, 8);
  const step = Math.max(0.15, (H - foot) / (n - 2));
  const half = Math.max(0, W / 2 - qw * 0.5);
  const bend = (rnd() - 0.5) * Math.min(0.12, half); // el rastro se curva un poco
  let left = rnd() < 0.5;
  const out = [];
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const t = i / (n - 1);
    // el último pie queda junto al anterior: alguien se quedó ahí de pie
    const y = -H / 2 + foot / 2 + (last ? i - 1 : i) * step + (last ? 0.015 : (rnd() - 0.5) * 0.025);
    const lat = (left ? -1 : 1) * (last ? 0.095 : 0.07 + 0.025 * rnd());
    const x = clamp(lat + bend * Math.sin(t * Math.PI), -half, half);
    const toe = (left ? 1 : -1) * (last ? 0.05 : 0.09 + 0.06 * rnd()); // punta hacia fuera
    const tile = tiles[last ? 0 : Math.floor(rnd() * tiles.length)];
    const fade = clamp(1 - 0.55 * Math.min(t, (n - 2) / (n - 1)) + (rnd() - 0.5) * 0.15, 0.3, 1);
    out.push({ x, y, w: qw, h: qh, rot: toe + (rnd() - 0.5) * 0.05, u0: tile.u0, v0: tile.v0, u1: tile.u1, v1: tile.v1, flipU: !left, fade });
    left = !left;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Letras arañadas: glifos de trazo (alto de mayúscula = 1, y hacia arriba).
// Las esquinas se rayan como trazos separados, igual que con una uña.
// ---------------------------------------------------------------------------
const arc = (cx, cy, rx, ry, a0, a1, n = 6) => {
  const o = [];
  for (let i = 0; i <= n; i++) {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    o.push(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry);
  }
  return o;
};

const QMARK = [[0.02, 0.78, 0.1, 0.94, 0.27, 1, 0.43, 0.94, 0.48, 0.77, 0.38, 0.6, 0.25, 0.5, 0.25, 0.28], [0.24, 0.02, 0.27, 0.05]];
const GDEF = {
  ' ': [0.42],
  A: [0.7, [0, 0, 0.35, 1, 0.7, 0], [0.15, 0.36, 0.56, 0.38]],
  B: [0.58, [0, 0, 0, 1], [0, 1, 0.34, 1, 0.5, 0.92, 0.53, 0.77, 0.46, 0.6, 0.3, 0.54, 0, 0.54], [0.3, 0.54, 0.5, 0.46, 0.58, 0.28, 0.53, 0.1, 0.36, 0, 0, 0]],
  C: [0.62, arc(0.36, 0.5, 0.34, 0.5, 42, 318, 7)],
  D: [0.62, [0, 0, 0, 1], [0, 1, 0.28, 0.99, 0.5, 0.86, 0.61, 0.52, 0.52, 0.16, 0.3, 0.01, 0, 0]],
  E: [0.54, [0.54, 1, 0, 1, 0, 0, 0.55, 0], [0, 0.52, 0.42, 0.52]],
  F: [0.52, [0.52, 1, 0, 1, 0, 0], [0, 0.52, 0.4, 0.52]],
  G: [0.66, arc(0.36, 0.5, 0.34, 0.5, 48, 330, 7), [0.66, 0.08, 0.66, 0.46, 0.4, 0.46]],
  H: [0.62, [0, 0, 0, 1], [0.62, 0, 0.62, 1], [0, 0.52, 0.62, 0.52]],
  I: [0.1, [0.05, 0, 0.05, 1]],
  J: [0.46, [0.46, 1, 0.46, 0.26, 0.4, 0.07, 0.24, 0, 0.08, 0.05, 0, 0.22]],
  K: [0.58, [0, 0, 0, 1], [0.56, 1, 0, 0.4], [0.17, 0.56, 0.6, 0]],
  L: [0.5, [0, 1, 0, 0, 0.5, 0]],
  M: [0.8, [0, 0, 0, 1, 0.4, 0.32, 0.8, 1, 0.8, 0]],
  N: [0.64, [0, 0, 0, 1, 0.64, 0, 0.64, 1]],
  O: [0.74, arc(0.37, 0.5, 0.37, 0.5, 95, 455, 9)],
  P: [0.55, [0, 0, 0, 1], [0, 1, 0.35, 1, 0.51, 0.92, 0.55, 0.76, 0.49, 0.6, 0.33, 0.5, 0, 0.5]],
  Q: [0.76, arc(0.37, 0.5, 0.37, 0.5, 95, 455, 9), [0.42, 0.24, 0.8, -0.06]],
  R: [0.58, [0, 0, 0, 1], [0, 1, 0.35, 1, 0.51, 0.92, 0.55, 0.76, 0.49, 0.6, 0.33, 0.51, 0, 0.51], [0.28, 0.51, 0.58, 0]],
  S: [0.56, [0.54, 0.86, 0.42, 0.98, 0.22, 1, 0.06, 0.92, 0.02, 0.75, 0.12, 0.6, 0.42, 0.46, 0.55, 0.3, 0.54, 0.12, 0.4, 0.01, 0.18, 0, 0, 0.12]],
  T: [0.62, [0, 1, 0.62, 1], [0.31, 1, 0.31, 0]],
  U: [0.62, [0, 1, 0, 0.3, 0.07, 0.08, 0.31, 0, 0.55, 0.08, 0.62, 0.3, 0.62, 1]],
  V: [0.66, [0, 1, 0.33, 0, 0.66, 1]],
  W: [0.94, [0, 1, 0.22, 0, 0.47, 0.72, 0.72, 0, 0.94, 1]],
  X: [0.62, [0, 1, 0.62, 0], [0.62, 1, 0, 0]],
  Y: [0.62, [0, 1, 0.31, 0.5], [0.62, 1, 0.31, 0.5, 0.31, 0]],
  Z: [0.58, [0, 1, 0.58, 1, 0, 0, 0.58, 0]],
  0: [0.54, arc(0.27, 0.5, 0.27, 0.5, 95, 455, 9)],
  1: [0.36, [0.04, 0.78, 0.26, 1, 0.26, 0]],
  2: [0.54, [0.02, 0.78, 0.12, 0.95, 0.3, 1, 0.47, 0.93, 0.53, 0.75, 0.44, 0.55, 0, 0, 0.55, 0]],
  3: [0.54, [0.03, 0.9, 0.2, 1, 0.42, 0.97, 0.51, 0.81, 0.44, 0.63, 0.22, 0.55], [0.22, 0.55, 0.46, 0.48, 0.55, 0.28, 0.48, 0.08, 0.27, 0, 0.02, 0.08]],
  4: [0.6, [0.44, 0, 0.44, 1, 0, 0.3, 0.6, 0.3]],
  5: [0.55, [0.52, 1, 0.08, 1, 0.04, 0.56], [0.04, 0.56, 0.28, 0.62, 0.48, 0.53, 0.55, 0.3, 0.48, 0.08, 0.26, 0, 0.02, 0.1]],
  6: [0.55, [0.5, 0.95, 0.3, 1, 0.12, 0.88, 0.02, 0.55, 0.04, 0.2, 0.18, 0.02, 0.36, 0, 0.52, 0.12, 0.55, 0.32, 0.44, 0.5, 0.24, 0.52, 0.04, 0.38]],
  7: [0.55, [0, 1, 0.55, 1, 0.18, 0], [0.12, 0.5, 0.42, 0.5]],
  8: [0.55, [0.28, 0.55, 0.08, 0.65, 0.06, 0.85, 0.18, 0.98, 0.38, 0.98, 0.5, 0.85, 0.48, 0.65, 0.28, 0.55, 0.06, 0.42, 0.02, 0.18, 0.16, 0.02, 0.4, 0.02, 0.54, 0.18, 0.5, 0.42, 0.28, 0.55]],
  9: [0.55, [0.52, 0.62, 0.32, 0.48, 0.12, 0.52, 0.02, 0.72, 0.08, 0.92, 0.26, 1, 0.44, 0.96, 0.54, 0.75, 0.52, 0.35, 0.4, 0.08, 0.22, 0, 0.06, 0.06]],
  '.': [0.12, [0.04, 0.0, 0.07, 0.04]],
  ',': [0.12, [0.07, 0.05, 0.03, -0.12]],
  ':': [0.12, [0.05, 0.62, 0.07, 0.66], [0.05, 0.08, 0.07, 0.12]],
  ';': [0.12, [0.05, 0.62, 0.07, 0.66], [0.07, 0.08, 0.03, -0.1]],
  '-': [0.4, [0.04, 0.45, 0.36, 0.47]],
  "'": [0.12, [0.06, 1, 0.05, 0.78]],
  '"': [0.22, [0.05, 1, 0.04, 0.78], [0.17, 1, 0.16, 0.78]],
  '!': [0.12, [0.06, 1, 0.06, 0.3], [0.05, 0.02, 0.07, 0.05]],
  '¡': [0.12, [0.06, 0.66, 0.06, -0.08], [0.05, 0.92, 0.07, 0.96]],
  '?': [0.5, ...QMARK],
  '¿': [0.5, ...QMARK.map((s) => s.map((v, i) => (i % 2 ? 0.9 - v : 0.5 - v)))],
};
const ACUTE = (gw) => [gw / 2 - 0.05, 1.13, gw / 2 + 0.11, 1.31];
const withMarks = (k, ...marks) => [GDEF[k][0], ...GDEF[k].slice(1), ...marks];
Object.assign(GDEF, {
  Á: withMarks('A', ACUTE(0.7)),
  É: withMarks('E', ACUTE(0.54)),
  Í: [0.2, [0.08, 0, 0.08, 1], [0.05, 1.13, 0.19, 1.31]],
  Ó: withMarks('O', ACUTE(0.74)),
  Ú: withMarks('U', ACUTE(0.62)),
  Ü: withMarks('U', [0.17, 1.15, 0.18, 1.21], [0.44, 1.15, 0.45, 1.21]),
  Ñ: withMarks('N', [0.1, 1.15, 0.19, 1.23, 0.3, 1.2, 0.41, 1.15, 0.52, 1.23]),
});
const GLYPHS = {};
for (const k of Object.keys(GDEF)) GLYPHS[k] = { w: GDEF[k][0], s: GDEF[k].slice(1) };

function glyph(c) {
  return GLYPHS[c] || GLYPHS[c.normalize('NFD')[0]] || GLYPHS[' '];
}

const GAP = 0.2, SPACE = 0.42, LINE = 1.6; // en "em" (alto de mayúscula)

function measure(word) {
  let s = 0;
  [...word].forEach((c, i) => { s += glyph(c).w + (i ? GAP : 0); });
  return s;
}

// reparte palabras en n líneas minimizando la más larga
function splitLines(words, n) {
  const m = words.length, ww = words.map(measure);
  const span = (i, j) => { let s = 0; for (let k = i; k < j; k++) s += ww[k] + (k > i ? SPACE : 0); return s; };
  const best = [...Array(n + 1)].map(() => new Array(m + 1).fill(Infinity));
  const cut = [...Array(n + 1)].map(() => new Array(m + 1).fill(0));
  best[0][0] = 0;
  for (let k = 1; k <= n; k++) {
    for (let j = 1; j <= m; j++) {
      for (let i = k - 1; i < j; i++) {
        const v = Math.max(best[k - 1][i], span(i, j));
        if (v < best[k][j]) { best[k][j] = v; cut[k][j] = i; }
      }
    }
  }
  const lines = [];
  let j = m;
  for (let k = n; k >= 1; k--) { const i = cut[k][j]; lines.unshift(words.slice(i, j)); j = i; }
  return lines;
}

function layoutText(text, W, H) {
  const src = String(text).toLocaleUpperCase('es-ES');
  const manual = src.split('\n').map((s) => s.trim()).filter(Boolean);
  const cands = [];
  if (manual.length > 1) cands.push(manual.map((l) => l.split(/\s+/)));
  else {
    const words = src.split(/\s+/).filter(Boolean);
    for (let n = 1; n <= Math.min(4, words.length); n++) cands.push(splitLines(words, n));
  }
  let best = null;
  for (const lines of cands) {
    const widths = lines.map((ws) => ws.reduce((s, wd, i) => s + measure(wd) + (i ? SPACE : 0), 0));
    const n = lines.length;
    const em = Math.min((W * 0.84) / Math.max(...widths), (H * 0.8) / ((n - 1) * LINE + 1.35));
    if (!best || em > best.em) best = { em, lines, widths };
  }
  return best;
}

function glyphStrokes(g, x0, base, J, rnd, jit) {
  const cx = x0 + g.w * J.sx * 0.5, cy = base - J.sy * 0.5;
  const c = Math.cos(J.rot), s = Math.sin(J.rot);
  return g.s.map((st) => {
    const pts = [];
    for (let i = 0; i < st.length; i += 2) {
      const gx = st[i], gy = st[i + 1];
      const px = x0 + (gx + J.shear * gy) * J.sx + (rnd() - 0.5) * jit;
      const py = base - gy * J.sy + (rnd() - 0.5) * jit;
      const dx = px - cx, dy = py - cy;
      pts.push([cx + dx * c - dy * s, cy + dx * s + dy * c]);
    }
    return pts;
  });
}

function splitCorners(pts, maxTurn = 1.22) {
  const out = [];
  let cur = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    cur.push(pts[i]);
    if (i < pts.length - 1) {
      const a = Math.atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0]);
      const b = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]);
      let d = Math.abs(b - a);
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > maxTurn) { out.push(cur); cur = [pts[i]]; }
    }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

function resample(pts, step) {
  const out = [[pts[0][0], pts[0][1]]];
  let need = step;
  for (let i = 1; i < pts.length; i++) {
    let ax = pts[i - 1][0], ay = pts[i - 1][1];
    const bx = pts[i][0], by = pts[i][1];
    let L = Math.hypot(bx - ax, by - ay);
    while (L >= need) {
      const t = need / L;
      ax += (bx - ax) * t;
      ay += (by - ay) * t;
      out.push([ax, ay]);
      L -= need;
      need = step;
    }
    need -= L;
  }
  const last = pts[pts.length - 1], q = out[out.length - 1];
  if (Math.hypot(last[0] - q[0], last[1] - q[1]) > step * 0.3) out.push([last[0], last[1]]);
  return out;
}

function normalsOf(P) {
  return P.map((_, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
    return [-ty / l, tx / l];
  });
}

// la uña se pasa (e > 0) o se queda corta (e < 0) en cada extremo
function extendEnds(P, e0, e1, step) {
  let Q = P;
  if (e0 < 0) Q = Q.slice(Math.min(Q.length - 2, Math.round(-e0 / step)));
  if (e1 < 0) Q = Q.slice(0, Math.max(2, Q.length - Math.round(-e1 / step)));
  const ext = (a, b, e) => {
    const dx = a[0] - b[0], dy = a[1] - b[1], l = Math.hypot(dx, dy) || 1, o = [];
    for (let s = step; s <= e; s += step) o.push([a[0] + (dx / l) * s, a[1] + (dy / l) * s]);
    return o;
  };
  if (e0 > 0 && Q.length > 1) Q = ext(Q[0], Q[1], e0).reverse().concat(Q);
  if (e1 > 0 && Q.length > 1) Q = Q.concat(ext(Q[Q.length - 1], Q[Q.length - 2], e1));
  return Q;
}

// Un arañazo: varias pasadas de uña, surco claro de ancho irregular, borde
// sucio, desconchones y el golpe inicial donde entra la uña.
function scratch(x, rnd, pts, o) {
  const w = o.w, em = o.em || 60, step = Math.max(1, w * 0.6);
  let P = resample(pts, step);
  if (P.length < 2) return;
  P = extendEnds(P, (rnd() - 0.35) * w * 3, (rnd() - 0.3) * w * 4, step);
  if (P.length < 2) return;
  let N = normalsOf(P);
  // temblor de la mano: desplazamiento perpendicular suave
  const ph = rnd() * 50, amp = em * 0.01, fr = 1 / (em * 0.18);
  P = P.map(([px, py], i) => {
    const t = i * step;
    const off = amp * (0.65 * Math.sin(t * fr + ph) + 0.35 * Math.sin(t * fr * 2.9 + ph * 1.7)) + (rnd() - 0.5) * 0.3;
    return [px + N[i][0] * off, py + N[i][1] * off];
  });
  N = normalsOf(P);
  const n = P.length;
  for (let p = 0; p < o.passes; p++) {
    const off = p ? (rnd() - 0.5) * w * 1.2 : 0;
    const i0 = p ? Math.floor(rnd() * n * 0.3) : 0;
    const i1 = p ? n - Math.floor(rnd() * n * 0.3) : n;
    if (i1 - i0 < 2) continue;
    const Q = [];
    for (let i = i0; i < i1; i++) Q.push([P[i][0] + N[i][0] * off, P[i][1] + N[i][1] * off]);
    // borde oscuro: suciedad y sombra del surco
    x.strokeStyle = GREEN(0.55 * o.depth + 0.1);
    x.lineWidth = w * (1.8 + rnd() * 0.6);
    strokePts(x, Q);
    // surco claro con anchura irregular (tramos cortos)
    const seg = 5;
    for (let i = 0; i < Q.length - 1; i += seg - 1) {
      const t = (i0 + i) / n;
      const taper = Math.min(1, t * 6 + 0.55) * Math.min(1, (1 - t) * 3.5 + 0.35);
      x.lineWidth = Math.max(0.6, w * (0.6 + 0.55 * rnd()) * taper * (p ? 0.8 : 1));
      x.strokeStyle = RED(o.depth * (0.75 + 0.25 * rnd()) * (p ? 0.85 : 1));
      strokePts(x, Q.slice(i, Math.min(Q.length, i + seg)));
    }
  }
  // desconchones de pintura a lo largo del trazo
  const chips = o.chips ?? 0.035;
  for (let i = 0; i < n; i++) {
    if (rnd() > (i < 3 ? 0.25 : chips)) continue;
    const side = rnd() < 0.5 ? -1 : 1, d = w * (0.3 + 0.7 * rnd());
    x.fillStyle = BLUE(0.75 + 0.25 * rnd());
    x.fill(blob(rnd, P[i][0] + N[i][0] * d * side, P[i][1] + N[i][1] * d * side, w * (0.5 + 0.9 * rnd()), w * (0.35 + 0.6 * rnd()), Math.atan2(N[i][0], -N[i][1]), 0.5, 7));
  }
  // la uña entra: golpe más hondo al principio
  x.fillStyle = RED(o.depth);
  x.beginPath();
  x.arc(P[0][0], P[0][1], w * 0.62, 0, Math.PI * 2);
  x.fill();
}

// arañazos sueltos (la uña que resbala), en puntos fuera de las letras
function strays(x, rnd, anchors, n, w, em) {
  for (let i = 0; i < n && anchors.length; i++) {
    const [sx, sy, dir] = anchors.splice(Math.floor(rnd() * anchors.length), 1)[0];
    const a = dir + (rnd() < 0.5 ? -1 : 1) * (0.6 + 0.5 * rnd()); // hacia fuera y empinado: nunca parece un guion
    const len = em * (0.2 + 0.35 * rnd());
    scratch(x, rnd, [[sx, sy], [sx + Math.cos(a) * len, sy + Math.sin(a) * len]], { w: w * 0.8, em, depth: 0.45 + 0.25 * rnd(), passes: 1 });
  }
}

function writingTexture(text, Wm, Hm, seed) {
  const pxm = Math.min(MAX_TEX / Math.max(Wm, Hm), PX_PER_M);
  const w = Math.max(32, Math.round(Wm * pxm)), h = Math.max(32, Math.round(Hm * pxm));
  const x = maskCtx(w, h);
  const rnd = mulberry32(seed * 7919 + 101);
  const lay = layoutText(text, w, h);
  const wCore = clamp(0.0028 * pxm, 1.5, 3.6); // una uña: ~2.8 mm
  if (lay) {
    const { em, lines, widths } = lay;
    const nl = lines.length;
    const block = (nl - 1) * LINE * em + 1.3 * em; // de las tildes de arriba a la base de abajo
    const base0 = (h - block) / 2 + 1.3 * em;
    const total = lines.reduce((s, ws) => s + ws.join('').length, 0);
    let idx = 0;
    lines.forEach((words, li) => {
      const x0 = (w - widths[li] * em) / 2 + (rnd() - 0.5) * em * 0.4;
      const mid = x0 + (widths[li] * em) / 2;
      const slope = (rnd() - 0.5) * 0.045; // renglón torcido, girando sobre su centro
      const bl = base0 + li * LINE * em;
      let cx = x0;
      words.forEach((word, wi) => {
        if (wi) cx += SPACE * em * (0.8 + 0.4 * rnd());
        [...word].forEach((c, ci) => {
          const g = glyph(c);
          if (ci) cx += GAP * em * (0.7 + 0.6 * rnd());
          const prog = idx++ / Math.max(1, total - 1);
          const wild = 1 + 0.9 * prog; // al final, más nervioso
          const sc = em * (0.93 + 0.14 * rnd()) * (1 + 0.05 * prog);
          const J = { sx: sc * (0.9 + 0.2 * rnd()), sy: sc, shear: 0.05 + (rnd() - 0.5) * 0.14 * wild, rot: (rnd() - 0.5) * 0.1 * wild };
          const b = bl + (cx + g.w * J.sx * 0.5 - mid) * slope + (rnd() - 0.5) * 0.07 * em * wild;
          for (const st of glyphStrokes(g, cx, b, J, rnd, em * 0.035 * wild)) {
            for (const part of splitCorners(st)) {
              const passes = 1 + (rnd() < 0.65 ? 1 : 0) + (rnd() < 0.2 ? 1 : 0);
              scratch(x, rnd, part, { w: wCore * (0.85 + 0.3 * rnd()), em, depth: 0.82 + 0.18 * rnd(), passes });
            }
          }
          cx += g.w * J.sx;
        });
      });
    });
  }
  return bakeScratch(readMask(x), seed, pxm);
}

// Palotes de 4 + 1 tachando, de los más viejos (gastados) a los más nuevos
function tallyTexture(count, Wm, Hm, seed) {
  const pxm = Math.min(MAX_TEX / Math.max(Wm, Hm), PX_PER_M);
  const w = Math.max(32, Math.round(Wm * pxm)), h = Math.max(32, Math.round(Hm * pxm));
  const x = maskCtx(w, h);
  const rnd = mulberry32(seed * 6151 + 17);
  const wCore = clamp(0.0028 * pxm, 1.5, 3.6);
  const groups = Math.ceil(count / 5);
  let best = null;
  for (let r = 1; r <= 8; r++) {
    const c = Math.ceil(groups / r);
    const mh = Math.min((h * 0.86) / (r * 1.4 - 0.4), (w * 0.88) / (c * 1.15 - 0.3));
    if (!best || mh > best.mh) best = { r, c, mh };
  }
  const mh = Math.min(best.mh, 0.13 * pxm); // rayas de 13 cm como mucho
  const gw = mh * 0.62, pitch = mh * 1.15, rowH = mh * 1.4;
  const bw = best.c * pitch - (pitch - gw), bh = best.r * rowH - (rowH - mh);
  const ox = (w - bw) / 2, oy = (h - bh) / 2;
  for (let gi = 0; gi < groups; gi++) {
    const row = Math.floor(gi / best.c), col = gi % best.c;
    const gx = ox + col * pitch + (rnd() - 0.5) * mh * 0.12;
    const gy = oy + row * rowH + (rnd() - 0.5) * mh * 0.1;
    const inG = Math.min(5, count - gi * 5);
    const depth = 0.6 + 0.4 * (gi / Math.max(1, groups - 1));
    const lean = (rnd() - 0.5) * 0.12;
    for (let j = 0; j < Math.min(4, inG); j++) {
      const xx = gx + (j * gw) / 3 + (rnd() - 0.5) * mh * 0.05;
      const top = gy + (rnd() - 0.5) * mh * 0.1, bot = gy + mh * (0.92 + rnd() * 0.12);
      scratch(x, rnd, [[xx + lean * mh, top], [xx + (rnd() - 0.5) * mh * 0.04, (top + bot) / 2], [xx - lean * mh * 0.6, bot]], { w: wCore, em: mh, depth, passes: 1 + (rnd() < 0.5 ? 1 : 0) });
    }
    if (inG === 5) {
      const a = [gx - mh * 0.12, gy + mh * (0.78 + rnd() * 0.1)], b = [gx + gw + mh * 0.12, gy + mh * (0.15 + rnd() * 0.1)];
      scratch(x, rnd, [a, b], { w: wCore * 1.05, em: mh, depth, passes: 2 });
    }
  }
  strays(x, rnd, [[ox - mh * 0.35, oy + mh * 0.3, Math.PI], [ox + bw + mh * 0.3, oy + bh * 0.6, 0], [ox + bw * 0.5, oy + bh + mh * 0.25, Math.PI / 2]], rnd() < 0.4 ? 0 : 1, wCore, mh);
  return bakeScratch(readMask(x), seed, pxm);
}

// ---------------------------------------------------------------------------
// Geometría: quads en el plano XY local (normal +Z), uno o muchos por marca
// ---------------------------------------------------------------------------
function quadsGeometry(quads) {
  const n = quads.length;
  const pos = new Float32Array(n * 12), nor = new Float32Array(n * 12), uv = new Float32Array(n * 8), fade = new Float32Array(n * 4);
  const idx = [];
  quads.forEach((q, i) => {
    const c = Math.cos(q.rot || 0), s = Math.sin(q.rot || 0);
    const hw = q.w / 2, hh = q.h / 2;
    const uvs = q.flipU
      ? [[q.u1, q.v0], [q.u0, q.v0], [q.u0, q.v1], [q.u1, q.v1]]
      : [[q.u0, q.v0], [q.u1, q.v0], [q.u1, q.v1], [q.u0, q.v1]];
    [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].forEach(([x, y], k) => {
      const j = i * 4 + k;
      pos[j * 3] = q.x + x * c - y * s;
      pos[j * 3 + 1] = q.y + x * s + y * c;
      nor[j * 3 + 2] = 1;
      uv[j * 2] = uvs[k][0];
      uv[j * 2 + 1] = uvs[k][1];
      fade[j] = q.fade ?? 1;
    });
    const b = i * 4;
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aFade', new THREE.BufferAttribute(fade, 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const fullQuad = (w, h) => ({ x: 0, y: 0, w, h, rot: 0, u0: 0, v0: 0, u1: 1, v1: 1, fade: 1 });

function cached(cache, key, make) {
  let v = cache.get(key);
  if (!v) { v = make(); cache.set(key, v); }
  return v;
}

// Cada tipo devuelve { geometry, map, normalMap? }
const BUILDERS = {
  handprints(o, cache) {
    const atlas = cached(cache, 'hands', handAtlas);
    const quads = layoutHands(mulberry32(o.seed * 7349 + 3), o.width, o.height, atlas.tiles, o.count);
    return { geometry: quadsGeometry(quads), map: atlas.map };
  },
  footprints(o, cache) {
    const atlas = cached(cache, 'feet', footAtlas);
    const quads = layoutFeet(mulberry32(o.seed * 4421 + 9), o.width, o.height, atlas.tiles);
    return { geometry: quadsGeometry(quads), map: atlas.map };
  },
  'hand-drag'(o, cache) {
    const t = cached(cache, `drag:${o.width}:${o.height}:${o.seed}`, () => dragTexture(o.width, o.height, o.seed));
    return { geometry: quadsGeometry([fullQuad(o.width, o.height)]), map: t.map };
  },
  writing(o, cache) {
    const text = (o.text != null && String(o.text).trim()) || 'NO APAGUÉIS LA VELA';
    const t = cached(cache, `write:${text}:${o.width}:${o.height}:${o.seed}`, () => writingTexture(text, o.width, o.height, o.seed));
    return { geometry: quadsGeometry([fullQuad(o.width, o.height)]), map: t.map, normalMap: t.normalMap };
  },
  tally(o, cache) {
    const count = clamp(Math.round(o.count ?? (parseInt(o.text, 10) || 23 + (o.seed * 7) % 15)), 1, 200);
    const t = cached(cache, `tally:${count}:${o.width}:${o.height}:${o.seed}`, () => tallyTexture(count, o.width, o.height, o.seed));
    return { geometry: quadsGeometry([fullQuad(o.width, o.height)]), map: t.map, normalMap: t.normalMap };
  },
};

export const REVEAL_KINDS = Object.keys(BUILDERS);

// ---------------------------------------------------------------------------
// Sistema
// ---------------------------------------------------------------------------
export class Reveals {
  constructor({ light = null, color = 0xffa04a, intensity = 1.1, decay = 2, distance = 5.5, ambient = 0.02 } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'reveals';
    this.group.userData.dynamic = true; // fuera del lote estático
    this.light = light;
    this.baseColor = new THREE.Color(color);
    this.baseIntensity = intensity;
    this.level = 0; // nivel de vela suavizado
    this.items = [];
    this._cache = new Map();
    this._t = 0;
    this._p = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._inv = new THREE.Matrix4();
    // uniformes compartidos por todas las marcas (un solo update)
    this.uniforms = {
      uCandle: { value: new THREE.Vector3(0, -100, 0) },
      uLightCol: { value: new THREE.Color(0, 0, 0) },
      uAmbient: { value: new THREE.Color(ambient, ambient * 0.96, ambient * 1.04) },
      uFall: { value: new THREE.Vector2(decay, distance) },
      uLevel: { value: 0 },
    };
  }

  setLight(light) {
    this.light = light;
  }

  add({ kind, text, width = 0.6, height = 0.6, position, normal, rotation = 0, seed = 1, strength = 1, innerR, outerR, count, onReveal = null } = {}) {
    const build = BUILDERS[kind];
    if (!build) throw new Error(`Reveals: tipo desconocido "${kind}" (${REVEAL_KINDS.join(', ')})`);
    const n = (normal ? normal.clone() : new THREE.Vector3(0, 0, 1)).normalize();
    const floor = Math.abs(n.y) > 0.7;
    const [r0, r1] = floor ? FLOOR_R : WALL_R;
    const inner = innerR ?? r0, outer = Math.max(outerR ?? r1, inner + 0.05);
    const { geometry, map, normalMap } = build({ text, width, height, seed: Math.max(1, Math.round(seed)), count }, this._cache);

    const u = this.uniforms;
    const uniforms = {
      uMap: { value: map },
      uCandle: u.uCandle,
      uLightCol: u.uLightCol,
      uAmbient: u.uAmbient,
      uFall: u.uFall,
      uLevel: u.uLevel,
      uStrength: { value: Math.max(0, strength) },
      uRadii: { value: new THREE.Vector2(inner, outer) },
    };
    const defines = {};
    if (normalMap) {
      uniforms.uNormalMap = { value: normalMap };
      uniforms.uRelief = { value: 1 };
      defines.USE_RELIEF = '';
    }
    const material = new THREE.ShaderMaterial({
      name: `reveal-${kind}`,
      uniforms,
      defines,
      vertexShader: VS,
      fragmentShader: FS,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });

    // base del plano: derecha, arriba, normal (arriba = +Y en paredes, -Z en suelos)
    const up0 = floor ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const right = new THREE.Vector3().crossVectors(up0, n).normalize();
    const up = new THREE.Vector3().crossVectors(n, right);
    if (rotation) {
      const c = Math.cos(rotation), s = Math.sin(rotation);
      const r2 = right.clone().multiplyScalar(c).addScaledVector(up, s);
      up.multiplyScalar(c).addScaledVector(right, -s);
      right.copy(r2);
    }
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `reveal:${kind}`;
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, n));
    mesh.position.copy(position || new THREE.Vector3()).addScaledVector(n, LIFT);
    mesh.renderOrder = 1; // tras lo opaco, antes que polvo, haces y llamas
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.userData.dynamic = true;
    this.group.add(mesh);

    const h = {
      kind,
      mesh,
      reveal: 0,
      seen: false,
      onReveal,
      get strength() { return uniforms.uStrength.value; },
      set strength(v) { uniforms.uStrength.value = Math.max(0, v); },
      _c: mesh.position.clone(),
      _r: right.clone(),
      _u: up.clone(),
      _n: n,
      _hw: width / 2,
      _hh: height / 2,
      _in: inner,
      _out: outer,
    };
    this.items.push(h);
    return h;
  }

  update(candleWorldPos, candleLevel = 1, dt) {
    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
    if (dt == null) dt = this._t ? Math.min(0.1, now - this._t) : 1 / 72;
    this._t = now;
    const target = candleWorldPos ? clamp(candleLevel || 0, 0, 1) : 0;
    // aparece algo más rápido de lo que se va
    this.level += (target - this.level) * (1 - Math.exp(-(target > this.level ? 6 : 2.5) * dt));
    if (target === 0 && this.level < 0.002) this.level = 0;
    const u = this.uniforms;
    u.uLevel.value = this.level;
    if (candleWorldPos) u.uCandle.value.copy(candleWorldPos);
    const L = this.light;
    if (L) {
      u.uLightCol.value.copy(L.color).multiplyScalar(L.intensity);
      u.uFall.value.set(L.decay ?? 2, L.distance ?? 0);
    } else {
      u.uLightCol.value.copy(this.baseColor).multiplyScalar(this.baseIntensity * this.level);
    }
    if (this.level <= 0 || !candleWorldPos) {
      for (const h of this.items) { h.mesh.visible = false; h.reveal = 0; }
      return;
    }
    // vela en el espacio del grupo
    this.group.updateWorldMatrix(true, false);
    const p = this._p.copy(candleWorldPos).applyMatrix4(this._inv.copy(this.group.matrixWorld).invert());
    for (const h of this.items) {
      // distancia al punto más cercano del rectángulo
      const v = this._v.subVectors(p, h._c);
      const lx = v.dot(h._r), ly = v.dot(h._u), lz = v.dot(h._n);
      const dx = lx - clamp(lx, -h._hw, h._hw), dy = ly - clamp(ly, -h._hh, h._hh);
      const d = Math.sqrt(dx * dx + dy * dy + lz * lz);
      const s = h.strength;
      const near = (1 - smooth(h._in, h._out, d)) * this.level * s;
      const face = lz > 0 ? smooth(-0.02, 0.25, lz / Math.max(d, 1e-4)) : 0;
      h.reveal = clamp(near * face, 0, 1);
      h.mesh.visible = near > 0.003 && lz > -0.01;
      if (!h.seen && h.reveal >= 0.5) {
        h.seen = true;
        if (h.onReveal) h.onReveal(h);
      }
    }
  }

  remove(h) {
    const i = this.items.indexOf(h);
    if (i < 0) return;
    this.items.splice(i, 1);
    this.group.remove(h.mesh);
    h.mesh.geometry.dispose();
    h.mesh.material.dispose();
  }

  dispose() {
    for (const h of [...this.items]) this.remove(h);
    for (const t of this._cache.values()) {
      t.map?.dispose();
      t.normalMap?.dispose();
    }
    this._cache.clear();
  }
}
