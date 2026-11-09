// Sonidos del baño, sintetizados (Web Audio), con el mismo estilo que sfx.js:
// uñas del ratón sobre la porcelana, roces y golpecitos al resbalar, chillidos, el
// mordisco y la llave inglesa (contra el ratón, la porcelana o el suelo); y la cisterna alta
// que se rellena sola y da un golpe de ariete (la llamada de la llave: bathroom.js).
//
//   installBathSfx(audio) -> audio.bath
//   bath.occl = { gain, lowpass }   lo pone el baño cada fotograma (puerta cerrada = sordo)
//   bath.scrape(pos, intensity 0..1, dur s)   uña que raspa (dur ≈ lo que dura el roce)
//   bath.tick(pos, i)  bath.slide(pos, i, dur)  bath.thump(pos, i)  bath.squeak(pos, i)
//   bath.bite(pos)  bath.wrenchHit(pos, i)  bath.wrenchPorcelain(pos, i)  bath.wrenchFloor(pos, i)
//   bath.wallScratch(pos)   arañazos dentro de la pared (cuando ya se ha escondido)
// La cisterna (when: s desde ahora; devuelven { what, cut?, dur? } o null sin audio):
//   bath.prepareCall()   hace ya sus sonidos, a trozos (sin parar ningún fotograma); bath.callInfo: lo que costaron (ms)
//   bath.refill(pos, i, when)      la boya baja y entra el agua: siseo y borboteo que se corta en seco (cut s)
//   bath.pipeKnock(pos, i, when)   el golpe de ariete: la tubería y la cisterna de hierro, con sus rebotes
//   bath.chainJingle(pos, i, when, long)   la cadena de tirar   ·   bath.handleTap(pos, i)  su tirador en el azulejo
//   bath.wrenchChatter(pos, i, { when, on: 'wood' | 'porcelain' })   la llave que tiembla y repiquetea (dur s)
//   bath.bowlDrip(pos, i, when)    una gota en el agua de la taza (con la tapa bajada: sorda)
import { mulberry32 } from '../lib/noise.js';

const TAU = Math.PI * 2;

function biquad(d, sr, type, f, q = 0.707) {
  const w = (TAU * Math.min(f, sr * 0.45)) / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b1 = 1 - cw; b0 = b2 = b1 / 2; } else if (type === 'hp') { b1 = -(1 + cw); b0 = b2 = (1 + cw) / 2; } else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = (-2 * cw) / a0, a2 = (1 - al) / a0;
  b0 /= a0; b1 /= a0; b2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) { const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; }
  return d;
}
// seno amortiguado sumado desde t0
function mode(d, sr, t0, f, amp, tau) {
  if (f >= sr * 0.48) return;
  const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 6 * sr)), w = (TAU * f) / sr, k = Math.exp(-1 / (tau * sr));
  const c = 2 * k * Math.cos(w), k2 = k * k;
  let a = amp * Math.sin(w), b = amp * k * Math.sin(2 * w);
  for (let i = 0; i < n; i++) { d[s + i] += a; const nx = c * b - k2 * a; a = b; b = nx; }
}
// resonador sobre una excitación (filtro de 2 polos), suma a 'out'
function ring(x, out, sr, f, tau, g) {
  if (f >= sr * 0.48) return;
  const k = Math.exp(-1 / (tau * sr)), c = 2 * k * Math.cos((TAU * f) / sr), k2 = k * k;
  let y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = x[i] + c * y1 - k2 * y2; y2 = y1; y1 = y; out[i] += y * g * (1 - k); }
}
function norm(d) {
  let p = 0;
  for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
  if (p > 0) for (let i = 0; i < d.length; i++) d[i] /= p;
  const f = Math.min(d.length, 64);
  for (let i = 0; i < f; i++) d[d.length - 1 - i] *= i / f;
  return d;
}

// buffer mono normalizado: mk(segundos, (datos, sr) => ...) (a sr Hz: por omisión, la del contexto)
const maker = (ctx, sr = ctx.sampleRate) => (sec, fn) => {
  const b = ctx.createBuffer(1, Math.max(1, Math.floor(sr * sec)), sr);
  fn(b.getChannelData(0), sr);
  norm(b.getChannelData(0));
  return b;
};

function buffers(ctx) {
  const sr = ctx.sampleRate, mk = maker(ctx);
  const r = mulberry32(4401);
  const B = {};
  // uña sobre esmalte: saltitos (stick-slip) a 250-800 Hz que excitan la porcelana
  // (resonancias agudas y secas) + siseo fino; cada variante con su duración y brillo
  B.scrape = [0.07, 0.1, 0.14, 0.18, 0.24, 0.3, 0.36, 0.12].map((dur, v) => mk(dur + 0.04, (d) => {
    const x = new Float32Array(d.length), bright = (v % 3) / 2;
    let t = 0.002;
    while (t < dur) {
      const u = t / dur, env = Math.pow(Math.sin(Math.PI * u), 0.6) * (0.55 + 0.45 * r());
      const s = Math.floor(t * sr);
      for (let i = 0; i < 6 && s + i < x.length; i++) x[s + i] += (r() * 2 - 1) * env * (1 - i / 6);
      t += 1 / (250 + 450 * bright + 260 * r() + 200 * Math.sin(u * 9 + v));
    }
    for (const [f, tau, g] of [[2650, 0.006, 0.9], [3900, 0.005, 1], [5300, 0.004, 0.8], [7100, 0.003, 0.6], [9400, 0.002, 0.35]]) ring(x, d, sr, f * (0.94 + r() * 0.12), tau, g);
    const hiss = new Float32Array(d.length);
    for (let i = 0; i < d.length; i++) { const u = i / sr / dur; hiss[i] = (r() * 2 - 1) * (u < 1 ? Math.sin(Math.PI * u) : 0) * 0.25; }
    biquad(hiss, sr, 'hp', 3500);
    for (let i = 0; i < d.length; i++) d[i] += x[i] * 0.35 + hiss[i];
    biquad(d, sr, 'hp', 900);
  }));
  // toquecito de uña al apoyar la pata
  B.tick = [0, 1, 2].map(() => mk(0.05, (d) => {
    for (let i = 0; i < 40; i++) d[i] += (r() * 2 - 1) * (1 - i / 40);
    for (const [f, a, tau] of [[4200, 0.6, 0.004], [6100, 0.4, 0.003], [2900, 0.3, 0.006]]) mode(d, sr, 0.001, f * (0.9 + r() * 0.2), a, tau);
    biquad(d, sr, 'hp', 1500);
  }));
  // el cuerpo resbalando por la porcelana: roce de pelo y un chirrido de piel húmeda
  B.slide = [0.25, 0.35, 0.45, 0.6].map((dur) => mk(dur + 0.05, (d) => {
    const f0 = 1700 + r() * 600;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr, u = t / dur, env = u < 1 ? Math.sin(Math.PI * Math.min(1, u * 1.4)) * (1 - u * 0.6) : 0;
      d[i] = (r() * 2 - 1) * env * 0.6 + Math.sin(TAU * (f0 - 500 * u) * t) * env * 0.08 * (0.5 + 0.5 * Math.sin(t * 60));
    }
    biquad(d, sr, 'bp', 1800, 0.6);
  }));
  // golpecito al caer al fondo: cuerpo blando + "toc" de la porcelana
  B.thump = [0, 1, 2].map(() => mk(0.25, (d) => {
    mode(d, sr, 0.002, 210 + r() * 60, 0.8, 0.025);
    mode(d, sr, 0.002, 340 + r() * 60, 0.5, 0.02);
    mode(d, sr, 0.002, 1150 + r() * 200, 0.25, 0.05);
    mode(d, sr, 0.002, 1900 + r() * 300, 0.15, 0.04);
    for (let i = 0; i < 200; i++) d[i] += (r() * 2 - 1) * 0.3 * (1 - i / 200);
  }));
  // chillidos: 1-4 pitidos con modulación rápida (3-8 kHz)
  B.squeak = [0, 1, 2, 3, 4, 5].map((v) => mk(0.45, (d) => {
    const n = 1 + (v % 4);
    let t0 = 0.005;
    for (let k = 0; k < n; k++) {
      const dur = 0.03 + r() * 0.06, f0 = 3800 + r() * 3200, sweep = (r() - 0.3) * 1800;
      const s = Math.floor(t0 * sr), m = Math.floor(dur * sr);
      let ph = 0;
      for (let i = 0; i < m && s + i < d.length; i++) {
        const u = i / m, f = f0 + sweep * u + 300 * Math.sin(u * 40);
        ph += (TAU * f) / sr;
        const env = Math.sin(Math.PI * u) ** 0.5;
        d[s + i] += (Math.sin(ph) + 0.3 * Math.sin(2 * ph)) * env;
      }
      t0 += dur + 0.02 + r() * 0.05;
    }
  }));
  // mordisco: chasquido de dientes y un golpe sordo
  B.bite = mk(0.2, (d) => {
    for (let i = 0; i < 30; i++) d[i] += (r() * 2 - 1) * (1 - i / 30);
    mode(d, sr, 0.001, 4300, 0.5, 0.004);
    mode(d, sr, 0.001, 300, 0.7, 0.02);
    mode(d, sr, 0.001, 620, 0.4, 0.015);
  });
  // llave inglesa contra el ratón: golpe blando y la llave que vibra un poco
  B.wrenchHit = mk(0.6, (d) => {
    mode(d, sr, 0.001, 150, 1, 0.03);
    mode(d, sr, 0.001, 240, 0.8, 0.025);
    const nz = new Float32Array(d.length);
    for (let i = 0; i < 2400 && i < d.length; i++) nz[i] = (r() * 2 - 1) * (1 - i / 2400);
    biquad(nz, sr, 'bp', 1500, 0.8);
    for (let i = 0; i < d.length; i++) d[i] += nz[i] * 0.6;
    for (const [f, a, tau] of [[1150, 0.12, 0.25], [2730, 0.08, 0.18], [4200, 0.05, 0.12]]) mode(d, sr, 0.002, f, a, tau);
  });
  // llave contra la porcelana: tintineo de loza y metal
  B.wrenchPorcelain = mk(0.9, (d) => {
    for (let i = 0; i < 60; i++) d[i] += (r() * 2 - 1) * (1 - i / 60);
    for (const [f, a, tau] of [[2210, 0.7, 0.35], [3480, 0.5, 0.28], [5120, 0.35, 0.2], [930, 0.3, 0.12], [2440, 0.3, 0.3], [6800, 0.15, 0.1]]) mode(d, sr, 0.001, f, a, tau);
  });
  // llave contra las baldosas
  B.wrenchFloor = mk(0.8, (d) => {
    for (let i = 0; i < 90; i++) d[i] += (r() * 2 - 1) * (1 - i / 90);
    for (const [f, a, tau] of [[310, 0.6, 0.03], [870, 0.5, 0.15], [1530, 0.45, 0.22], [2440, 0.35, 0.25], [3900, 0.2, 0.15]]) mode(d, sr, 0.001, f, a, tau);
  });
  return B;
}

// ---------------------------------------------------------------- la cisterna (la llamada de la llave)
// ruido que se apaga (exp) desde t0, filtrado ('lp' | 'hp' | 'bp' a f), sumado a d
function hit(d, sr, t0, amp, tau, r, type = null, f = 0, q = 0.707) {
  const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 6 * sr));
  if (n <= 0) return;
  const x = new Float32Array(n), k = Math.exp(-1 / (tau * sr));
  for (let i = 0, e = amp; i < n; i++, e *= k) x[i] = (r() * 2 - 1) * e;
  if (type) biquad(x, sr, type, f, q);
  for (let i = 0; i < n; i++) d[s + i] += x[i];
}
// burbuja: seno que se apaga y sube de tono al acercarse a la superficie
function bubble(d, sr, t0, f0, amp, tau, rise) {
  const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 4.5 * sr)), k = Math.exp(-1 / (tau * sr));
  const dw = (TAU * f0 * rise) / (tau * 5 * sr * sr); // (el tono sube en línea recta)
  let ph = 0, w = (TAU * f0) / sr, e = amp;
  for (let i = 0; i < n; i++, e *= k) {
    ph += w;
    w += dw;
    d[s + i] += Math.sin(ph) * e * (i < 24 ? i / 24 : 1);
  }
}
// un eslabón contra otro (o contra el hierro de la cisterna)
function link(d, sr, t, a, r) {
  hit(d, sr, t, 0.25 * a, 0.0004, r, 'hp', 2000);
  mode(d, sr, t, 2600 + r() * 2600, a, 0.003 + r() * 0.004);
  mode(d, sr, t, 5600 + r() * 2800, 0.5 * a, 0.0025 + r() * 0.002);
  if (r() < 0.3) mode(d, sr, t, 1100 + r() * 700, 0.4 * a, 0.012);
}

// (cada grupo: una lista de recetas, una por variante; se hacen de una en una, a 24 kHz, que lo agudo
// no pasa de 9 kHz, y el siseo a 16: cuestan la mitad o menos)
const CALL_SR = { default: 24000, refill: 16000 };
const CALL = {
  // golpe de ariete: la boya cierra de golpe y el agua frena contra el tubo de hierro: golpe sordo con
  // cuerpo (150-360 Hz: la cisterna llena), el tubo que vibra poco (lleno de agua: parciales de barra
  // 1 · 2,76 · 5,4 · 8,9, cortos) y 2-3 rebotes cada vez más flojos; la tapa de hierro de la cisterna
  // tintinea un poco
  hammer: [3, 3, 4].map((n) => (mk, r) => mk(1.1, (d, sr) => {
    const f1 = 450 + r() * 140, s = 0.9 + r() * 0.2;
    let t = 0.004, a = 1;
    for (let k = 0; k < n; k++) {
      hit(d, sr, t, 0.9 * a, 0.0045, r, 'lp', 700);
      hit(d, sr, t, 0.2 * a, 0.0012, r, 'bp', 2200, 1.1);
      mode(d, sr, t, 148 * s, 0.85 * a, 0.075);
      mode(d, sr, t, 228 * s, 0.7 * a, 0.06);
      mode(d, sr, t, 352 * s, 0.45 * a, 0.085);
      for (const [m, g, tau] of [[1, 0.3, 0.16], [2.756, 0.17, 0.1], [5.404, 0.08, 0.06], [8.933, 0.04, 0.035]]) mode(d, sr, t + 0.0004, f1 * m, g * a, tau);
      if (k === 0) {
        for (let j = 0; j < 4; j++) {
          const tt = t + 0.018 + j * (0.022 + r() * 0.02);
          hit(d, sr, tt, 0.05 * (1 - j / 4), 0.0006, r, 'hp', 1500);
          mode(d, sr, tt, 1800 + r() * 1700, 0.05 * (1 - j / 4), 0.007);
        }
      }
      t += 0.068 + r() * 0.05;
      a *= 0.42 + r() * 0.16;
    }
  })),
  // la cisterna que se rellena sola: la llave de la boya se abre con un «chac» y el agua entra
  // siseando y borboteando en la caja de hierro; se corta en seco (b.cut s: ahí va el golpe) y
  // quedan unas burbujas
  refill: [1.45, 1.85].map((cut) => (mk, r) => {
    const b = mk(cut + 0.45, (d, sr) => {
      const n = d.length, hiss = new Float32Array(n), rush = new Float32Array(n);
      let am = 0.5, amT = 0.5;
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        if (i % 512 === 0) amT = r();
        am += (amT - am) * 0.003; // (el remolino: el chorro no suena igual todo el rato)
        const env = Math.min(1, t / 0.14) * (0.85 + 0.15 * Math.sin(t * 5.3)) * Math.max(0, Math.min(1, (cut - t) / 0.006));
        hiss[i] = (r() * 2 - 1) * env * (0.7 + 0.6 * am);
        rush[i] = (r() * 2 - 1) * env * (0.5 + am);
      }
      biquad(hiss, sr, 'bp', 3300, 0.7);
      biquad(hiss, sr, 'hp', 1400);
      biquad(rush, sr, 'bp', 650, 0.9);
      for (let i = 0; i < n; i++) d[i] += hiss[i] * 0.55 + rush[i] * 0.5;
      // burbujas: muchas pequeñas, algún «glup» grande y unas pocas que quedan tras el corte
      for (let t = 0.05; t < cut + 0.35; t += 0.012 + r() * 0.045) {
        const after = t > cut ? Math.max(0, 1 - (t - cut) / 0.35) : 1, big = r() < 0.12;
        const f0 = big ? 170 + r() * 160 : 420 * Math.pow(3.2, r());
        bubble(d, sr, t, f0, (big ? 0.5 : 0.12 + r() * 0.18) * after * Math.min(1, t / 0.15), big ? 0.03 + r() * 0.02 : 0.006 + r() * 0.014, 0.8 + r() * 1.2);
      }
      // la llave de la boya que se abre: «chac» de latón dentro de la caja
      hit(d, sr, 0.005, 0.35, 0.0008, r, 'hp', 900);
      mode(d, sr, 0.005, 640 + r() * 80, 0.25, 0.02);
      mode(d, sr, 0.005, 1520 + r() * 200, 0.18, 0.012);
      // el hueco de la caja de hierro (0,42 x 0,2 x 0,2 m) resuena
      const x = d.slice();
      ring(x, d, sr, 408, 0.035, 2.2);
      ring(x, d, sr, 857, 0.025, 1.6);
      ring(x, d, sr, 1030, 0.02, 1.2);
    });
    b.cut = cut;
    return b;
  }),
  // la cadena de tirar: eslabones finos que tintinean entre sí y contra la cisterna (corta, larga)
  chain: [[0.3, 10], [0.65, 18]].map(([dur, n]) => (mk, r) => mk(dur + 0.08, (d, sr) => {
    for (let i = 0; i < n; i++) { const u = Math.pow(r(), 1.5); link(d, sr, 0.003 + u * dur, (0.35 + 0.65 * r()) * Math.pow(1 - u, 0.7), r); }
  })),
  // el tirador de madera de la cadena contra el azulejo: «toc» seco y el vidriado que suena un poco
  tap: [0, 1, 2].map(() => (mk, r) => mk(0.16, (d, sr) => {
    hit(d, sr, 0.001, 0.5, 0.0006, r, 'hp', 1200);
    mode(d, sr, 0.001, 1150 + r() * 350, 0.7, 0.011);
    mode(d, sr, 0.001, 2600 + r() * 700, 0.35, 0.007);
    mode(d, sr, 0.001, 380 + r() * 80, 0.3, 0.012);
    mode(d, sr, 0.001, 3900 + r() * 600, 0.22, 0.018);
    mode(d, sr, 0.001, 6100 + r() * 900, 0.1, 0.01);
  })),
  // la llave inglesa que tiembla sobre la tapa de madera: dos golpes (el tirón) y un repiqueteo que se
  // calma; en cada toque, la tapa hueca (180-1300 Hz) y algo del acero de la llave (b.dur s)
  chatter: [0, 1, 2].map(() => (mk, r) => {
    const sw = 0.97 + r() * 0.06, n = 9 + Math.floor(r() * 7);
    let last = 0;
    const b = mk(0.85, (d, sr) => {
      let t = 0.002;
      for (let k = 0; k < n; k++) {
        const u = k / (n - 1), a = (k < 2 ? 1 - 0.25 * k : 0.75 * Math.pow(1 - u, 1.3) * (0.55 + 0.45 * r())) + 0.04;
        hit(d, sr, t, 0.45 * a, 0.0005, r, 'hp', 700);
        mode(d, sr, t, 175 + r() * 45, 0.5 * a, 0.02);
        mode(d, sr, t, 370 + r() * 60, 0.42 * a, 0.015);
        mode(d, sr, t, 700 + r() * 140, 0.3 * a, 0.01);
        mode(d, sr, t, 1250 + r() * 250, 0.16 * a, 0.007);
        mode(d, sr, t, 1150 * sw, 0.11 * a, 0.05);
        mode(d, sr, t, 2730 * sw, 0.09 * a, 0.035);
        mode(d, sr, t, 4200 * sw, 0.05 * a, 0.022);
        last = t;
        t += k === 0 ? 0.06 + r() * 0.03 : 0.018 + r() * 0.026 + u * 0.03;
      }
    });
    b.dur = last + 0.03;
    return b;
  }),
  // una gota en el agua de la taza (de respaldo, si no hay grabación)
  plip: [0, 1].map(() => (mk, r) => mk(0.2, (d, sr) => {
    hit(d, sr, 0.001, 0.15, 0.001, r, 'hp', 2000);
    bubble(d, sr, 0.002, 900 + r() * 300, 0.8, 0.018, 1.6);
  })),
};

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const near = (list, dur) => { let best = list[0]; for (const b of list) if (Math.abs(b.duration - dur) < Math.abs(best.duration - dur)) best = b; return best; };

export function installBathSfx(engine) {
  if (engine.bath) return engine.bath;
  let B = null;
  const ok = () => { if (!engine.started) return false; if (!B) B = buffers(engine.ctx); return true; };
  const occl = { gain: 1, lowpass: 0 };
  const play = (buf, pos, gain, { rate = 1, lowpass = 0, ref = 0.45, roll = 1.35, when = 0, cat = 'mouse' } = {}) => {
    const lp = occl.lowpass ? (lowpass ? Math.min(lowpass, occl.lowpass) : occl.lowpass) : lowpass;
    return engine.play(buf, pos, { gain: gain * occl.gain, rate, lowpass: lp, ref, roll, when, cat });
  };
  // grabación real (samples.js), con el mismo efecto de puerta
  const real = (kind, pos, gain, { ref = 0.45, roll = 1.35, cat = 'mouse', when = 0, lowpass = 0, rate = 1 } = {}) => {
    const lp = occl.lowpass ? (lowpass ? Math.min(lowpass, occl.lowpass) : occl.lowpass) : lowpass;
    return engine.samples?.play(kind, pos, { gain: gain * occl.gain, lowpass: lp, ref, roll, cat, when, rate });
  };
  // los de la cisterna: aparte, y solo cuando hacen falta (prepareCall los hace a trozos)
  let C = null, cJob = false;
  const cr = mulberry32(4421);
  const callInfo = { ms: 0, max: 0, each: [] }; // (lo que ha costado hacerlos, ms: en total, el más caro y cada uno)
  const makeCall = (k, i) => {
    C ||= {};
    const L = (C[k] ||= []);
    if (L[i]) return;
    const t0 = performance.now();
    L[i] = CALL[k][i](maker(engine.ctx, CALL_SR[k] ?? CALL_SR.default), cr);
    const ms = performance.now() - t0;
    callInfo.ms = +(callInfo.ms + ms).toFixed(1);
    callInfo.max = Math.max(callInfo.max, +ms.toFixed(1));
    callInfo.each.push(`${k}${i}:${ms.toFixed(1)}`);
  };
  const call = () => { if (!engine.started) return null; for (const k in CALL) for (let i = 0; i < CALL[k].length; i++) makeCall(k, i); return C; };
  // de uno en uno, en los ratos libres entre fotograma y fotograma (o, si no los hay, al poco)
  const idle = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 0));
  const prepareCall = () => {
    if (!engine.started || cJob) return;
    const todo = [];
    for (const k in CALL) for (let i = 0; i < CALL[k].length; i++) if (!C?.[k]?.[i]) todo.push([k, i]);
    if (!todo.length) return;
    cJob = true;
    const step = () => { if (todo.length) { makeCall(...todo.shift()); idle(step); } else cJob = false; };
    idle(step);
  };
  const bath = {
    occl,
    // las uñas: el sintetizado está hecho a medida para la porcelana; a veces, uno grabado
    scrape: (pos, i = 0.5, dur = 0.15) => ok() && ((Math.random() < 0.35 && real('claw_scratch', pos, 0.12 + 0.25 * i)) || play(near(B.scrape, dur), pos, 0.16 + 0.36 * i, { rate: 0.9 + Math.random() * 0.25 })),
    tick: (pos, i = 0.5) => ok() && play(pick(B.tick), pos, 0.1 + 0.2 * i, { rate: 0.85 + Math.random() * 0.3 }),
    slide: (pos, i = 0.5, dur = 0.4) => ok() && play(near(B.slide, dur), pos, 0.15 + 0.35 * i, { rate: 0.9 + Math.random() * 0.2 }),
    thump: (pos, i = 0.5) => ok() && play(pick(B.thump), pos, 0.2 + 0.5 * i, { rate: 0.9 + Math.random() * 0.2 }),
    squeak: (pos, i = 0.5) => ok() && (real('mouse_squeak', pos, 0.15 + 0.45 * i, { ref: 0.6 }) || play(pick(B.squeak), pos, 0.12 + 0.4 * i, { rate: 0.9 + Math.random() * 0.25, ref: 0.6 })),
    bite: (pos) => { if (!ok()) return; play(B.bite, pos, 0.7, { ref: 0.5 }); real('mouse_squeak', pos, 0.7, { ref: 0.6 }) || play(pick(B.squeak), pos, 0.6, { rate: 1.1, ref: 0.6 }); },
    wrenchHit: (pos, i = 1) => ok() && play(B.wrenchHit, pos, 0.4 + 0.5 * Math.min(1, i), { rate: 0.95 + Math.random() * 0.1, ref: 0.8, cat: 'wrench' }),
    wrenchPorcelain: (pos, i = 1) => ok() && (real('metal_ceramic', pos, 0.25 + 0.6 * Math.min(1, i), { ref: 0.9, cat: 'wrench' }) || play(B.wrenchPorcelain, pos, 0.2 + 0.6 * Math.min(1, i), { rate: 0.95 + Math.random() * 0.1, ref: 0.9, cat: 'wrench' })),
    wrenchFloor: (pos, i = 1) => ok() && (real('wrench_tile', pos, 0.3 + 0.6 * Math.min(1, i), { ref: 1, cat: 'wrench' }) || play(B.wrenchFloor, pos, 0.3 + 0.6 * Math.min(1, i), { rate: 0.9 + Math.random() * 0.15, ref: 1, cat: 'wrench' })),
    wallScratch: (pos) => { if (!ok()) return; for (let k = 0; k < 4; k++) play(pick(B.scrape), pos, 0.35, { lowpass: 900, when: k * (0.15 + Math.random() * 0.2) }); },
    // ---- la cisterna y la llave (bathroom.js: la llamada de la llave)
    prepareCall, callInfo,
    refill(pos, i = 1, when = 0) {
      if (!call()) return null;
      const b = pick(C.refill), rate = 0.97 + Math.random() * 0.06;
      play(b, pos, 0.05 * i, { rate, ref: 0.9, roll: 1.1, when, cat: 'wrench' });
      return { what: 'synth:refill', cut: b.cut / rate }; // (el corte, en s de verdad: a su velocidad)
    },
    pipeKnock(pos, i = 1, when = 0) {
      if (!call()) return null;
      play(pick(C.hammer), pos, 0.1 * i, { rate: 0.94 + Math.random() * 0.1, ref: 1.2, roll: 1, when, cat: 'wrench' });
      return { what: 'synth:pipeKnock' };
    },
    chainJingle(pos, i = 1, when = 0, long = false) {
      if (!call()) return null;
      play(C.chain[long ? 1 : 0], pos, 0.22 * i, { rate: 0.93 + Math.random() * 0.14, ref: 0.5, roll: 1.3, when, cat: 'wrench' });
      return { what: 'synth:chain' };
    },
    handleTap(pos, i = 1, when = 0) {
      if (!call()) return null;
      play(pick(C.tap), pos, 0.05 + 0.15 * Math.min(1, i), { rate: 0.94 + Math.random() * 0.12, ref: 0.5, roll: 1.3, when, cat: 'wrench' });
      return { what: 'synth:handleTap' };
    },
    // en la tapa (madera) o en el lavabo (loza: tintineo grabado si lo hay)
    wrenchChatter(pos, i = 1, { when = 0, on = 'wood' } = {}) {
      if (!call()) return null;
      if (on === 'porcelain') {
        let n = 0;
        for (let k = 0; k < 3; k++) if (real('metal_ceramic', pos, (0.32 - 0.08 * k) * i, { ref: 0.7, cat: 'wrench', when: when + k * (0.05 + Math.random() * 0.07), rate: 0.95 + Math.random() * 0.15 })) n++;
        if (n) return { what: 'sample:metal_ceramic', dur: 0.3 };
        if (!ok()) return null;
        play(B.wrenchPorcelain, pos, 0.3 * i, { rate: 1.05, ref: 0.7, when, cat: 'wrench' });
        return { what: 'synth:wrenchPorcelain', dur: 0.3 };
      }
      const b = pick(C.chatter);
      play(b, pos, 0.22 * i, { rate: 0.96 + Math.random() * 0.08, ref: 0.7, roll: 1.2, when, cat: 'wrench' });
      return { what: 'synth:chatter', dur: b.dur };
    },
    bowlDrip(pos, i = 1, when = 0) {
      if (!call()) return null;
      if (real('drip', pos, 0.8 * i, { ref: 0.5, roll: 1.3, cat: 'wrench', when, lowpass: 2400 })) return { what: 'sample:drip' };
      play(pick(C.plip), pos, 0.3 * i, { rate: 0.9 + Math.random() * 0.2, ref: 0.5, roll: 1.3, when, lowpass: 2400, cat: 'wrench' });
      return { what: 'synth:plip' };
    },
  };
  engine.bath = bath;
  return bath;
}
