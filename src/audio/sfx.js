// Efectos de sonido sintetizados (Web Audio) para los sucesos de la casa.
// Los buffers (~24 s de muestras; los sordos o lejanos a 22 kHz) se generan
// UNA vez, repartidos en tareas cortas tras instalar para no congelar ningún
// frame; si algo se pide antes, ese grupo se genera en el acto. Cada llamada
// solo crea unos pocos nodos. Mismo estilo que systems/audio.js: modos
// amortiguados, ruido filtrado y trenes de impulsos (stick-slip), sin ficheros.
//
// Uso:  await audio.start();  installSfx(audio);  ->  audio.sfx.cough(pos)
//   installSfx(audio, { sync: true }) lo genera todo de golpe (herramientas, tests).
//
// pos = THREE.Vector3 en metros (o null = sin posición). Además de lo indicado,
// todas aceptan { gain, when } ('when' = segundos desde ahora, para encadenar
// con precisión de muestra). Sin motor arrancado no hacen nada; las de un
// disparo devuelven el AudioBufferSourceNode (o null).
//
//   upstairsSteps(points, { interval=0.72, gain=0.8, stride=0.62, lowpass=380, onStep })
//       -> { getPosition(out), stop(), done: Promise, duration, steps }
//       Pisadas pesadas y sordas en el piso de arriba: una cada 'stride' m a lo
//       largo de la polilínea, con UN panner que se desplaza. onStep(i, pos) opcional.
//   chairDrag(pos, { duration=1.6, muffled=true, gain=0.7 })  silla arrastrada a tirones
//   heavyThud(pos, { muffled=true, gain=0.9 })   algo pesado que cae arriba
//   doorSlamFar(pos, { gain=0.8 })               portazo lejano con traqueteo
//   cough(pos, { gain=0.5, lowpass=2800 })       tos seca de anciana (2 golpes)
//   murmur(pos, { duration=10, gain=0.35 }) -> { stop(), done }
//       rosario susurrado; duration=Infinity = hasta stop()
//   doorHandleRattle(pos, { gain=0.7 })          picaporte de una puerta cerrada
//   latchClick(pos)                              pestillo
//   chainClick(pos, { gap=0.2, part='both'|'down'|'up' })  interruptor de cadena
//   drawerFriction(pos, { gain=0.6 }) -> { setSpeed(v m/s), stop() }
//   drawerThump(pos, { gain=0.8 })               tope del cajón
//   bulbSurge(pos)  bulbPop(pos)  bulbDie(pos)   sobretensión / estallido / se funde
//   glassShatter(pos)  glassTinkle(pos, intensity 0..1)
//   fizz(pos)  flameWhoosh(pos)  plasterTick(pos)  dustSift(pos)  clockStopTick(pos)
//   doorBlow(pos, { crack=true })  golpe brutal contra una puerta con cristales, desde el otro lado
//                     (a un palmo); crack:false = los cristales tiemblan pero no se rajan
//   glassCrack(pos)   el cristal que se raja     glassBurst(pos)  cristales de puerta que revientan
//   rushBy(points, { duration=0.75, gain=0.9, ref=0.8, roll=1.3 })  algo que pasa rozando: un soplo de
//                     aire que crece, te pasa por la oreja y se va, a lo largo de la polilínea
//   heartbeat({ beats=7, bpm0=132, bpm1=84, gain=0.55, when=0 })  el corazón en la garganta (sin
//                     posición: dentro de la cabeza), cada vez más despacio y más flojo
//   info = { seconds, samples, ms, done }        coste de la generación
//
// Bombilla que revienta (ej.):
//   s.chainClick(p, { part: 'down' }); s.bulbSurge(p, { when: 0.05 });
//   s.bulbPop(p, { when: 0.41 }); s.glassShatter(p, { when: 0.415 }); s.fizz(p, { when: 0.44 });
//
// Ojo: los altavoces de las Quest apenas dan graves (<150 Hz); por eso los
// golpes llevan su cuerpo en 120-350 Hz y el subgrave es solo un extra.
import { Vector3 } from 'three';
import { mulberry32 } from '../lib/noise.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// ---------------------------------------------------------------------------
// DSP fuera de línea (sobre Float32Array)
// ---------------------------------------------------------------------------

// Biquad estático (RBJ) en el sitio: 'lp' | 'hp' | 'bp' (pico a 0 dB)
function biquad(d, sr, type, f, q = 0.707) {
  const w = (TAU * Math.min(f, sr * 0.45)) / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lp') { b1 = 1 - cw; b0 = b2 = b1 / 2; }
  else if (type === 'hp') { b1 = -(1 + cw); b0 = b2 = (1 + cw) / 2; }
  else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = (-2 * cw) / a0, a2 = (1 - al) / a0;
  b0 /= a0; b1 /= a0; b2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < d.length; i++) {
    const x = d[i], y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y;
  }
  return d;
}

// Seno amortiguado sumado desde t0. glide: tono inicial más alto que cae (golpes)
function mode(d, sr, t0, f, amp, tau, glide = 0, gTau = 0.02) {
  if (f * (1 + glide) >= sr * 0.48) return; // por encima de Nyquist solo daría aliasing
  const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 6 * sr));
  const w = (TAU * f) / sr, k = Math.exp(-1 / (tau * sr));
  if (!glide) { // oscilador recursivo: nada de trigonometría por muestra
    const c = 2 * k * Math.cos(w), k2 = k * k;
    let a = amp * Math.sin(w), b = amp * k * Math.sin(2 * w);
    for (let i = 0; i < n; i++) { d[s + i] += a; const nx = c * b - k2 * a; a = b; b = nx; }
    return;
  }
  const kg = Math.exp(-1 / (gTau * sr));
  let ph = 0, e = amp, g = glide;
  for (let i = 0; i < n; i++) { ph += w * (1 + g); g *= kg; d[s + i] += e * Math.sin(ph); e *= k; }
}

// Ráfaga de ruido con caída exponencial (contactos, chasquidos)
function burst(d, sr, t0, amp, tau, r) {
  const s = Math.floor(t0 * sr), n = Math.min(d.length - s, Math.ceil(tau * 6 * sr)), k = Math.exp(-1 / (tau * sr));
  let e = amp;
  for (let i = 0; i < n; i++) { d[s + i] += e * (r() * 2 - 1); e *= k; }
}

// Resonador excitado por impulsos: cada impulso da un seno amortiguado de amplitud ~g
function ring(x, out, sr, f, tau, g) {
  const w = (TAU * f) / sr, rr = Math.exp(-1 / (tau * sr)), c1 = 2 * rr * Math.cos(w), c2 = -rr * rr, s = Math.sin(w) * g;
  let y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const y = s * x[i] + c1 * y1 + c2 * y2; y2 = y1; y1 = y; out[i] += y; }
}

// Tren de impulsos irregular (stick-slip): rate(u) Hz y amp(u), u = 0..1 del tramo
function pulses(x, sr, t0, dur, rate, amp, r, jitter = 0.3) {
  for (let t = 0; t < dur;) {
    const u = t / dur, i = Math.floor((t0 + t) * sr);
    if (i >= x.length) break;
    x[i] += amp(u) * (0.55 + 0.45 * r());
    t += (1 + (r() - 0.5) * jitter) / Math.max(4, rate(u));
  }
}

// Crujido de madera sumado desde t0 (como creakBuffer del motor, pero aditivo)
function creak(d, sr, t0, dur, f0, f1, modes, r, amp) {
  const kLen = Math.floor(sr * 0.03), k = new Float32Array(kLen);
  for (const [f, a, dec] of modes) mode(k, sr, 0, f, a, dec);
  for (let t = 0; t < dur - 0.02;) {
    const u = t / dur, s = Math.floor((t0 + t) * sr);
    const a = amp * Math.pow(Math.sin(Math.PI * u), 0.6) * (0.5 + 0.5 * r());
    for (let i = 0; i < kLen && s + i < d.length; i++) d[s + i] += k[i] * a;
    t += 1 / Math.max(20, f0 + (f1 - f0) * u + (r() - 0.5) * 20);
  }
}

// Click metálico: chasquido + parciales inarmónicos [f, g, tau]
function metal(d, sr, t0, a, parts, r) {
  burst(d, sr, t0, 0.5 * a, 0.0005, r);
  for (const [f, g, tau] of parts) mode(d, sr, t0, f * (0.98 + r() * 0.04), g * a * (0.7 + 0.3 * r()), tau * (0.7 + 0.6 * r()));
}

function noise(len, r) {
  const x = new Float32Array(len);
  for (let i = 0; i < len; i++) x[i] = r() * 2 - 1;
  return x;
}

// Suma b en a (desde el índice 'at') con ganancia g
function mix(a, b, g = 1, at = 0) {
  for (let i = 0; i < b.length && at + i < a.length; i++) a[at + i] += b[i] * g;
}

// Bucle sin costura: funde la cola (lo que pasa de 'len') sobre el principio
function loopify(x, len) {
  const F = x.length - len;
  for (let i = 0; i < F; i++) { const a = i / F; x[i] = x[i] * Math.sqrt(a) + x[len + i] * Math.sqrt(1 - a); }
  return x.subarray(0, len);
}

// Reverberación Schroeder mínima para hornear sonidos lejanos
function reverb(d, sr, rt60, amt) {
  const len = d.length, wet = new Float32Array(len);
  for (const dl of [0.0297, 0.0371, 0.0411, 0.0437]) {
    const n = Math.floor(dl * sr), buf = new Float32Array(n), g = Math.pow(10, (-3 * dl) / rt60);
    let lp = 0;
    for (let i = 0, j = 0; i < len; i++) {
      const y = buf[j];
      lp = y * 0.55 + lp * 0.45; // los agudos se apagan antes
      buf[j] = d[i] + lp * g;
      wet[i] += y;
      if (++j === n) j = 0;
    }
  }
  for (const dl of [0.005, 0.0017]) {
    const n = Math.floor(dl * sr), buf = new Float32Array(n);
    for (let i = 0, j = 0; i < len; i++) {
      const bo = buf[j], v = wet[i] + 0.7 * bo;
      wet[i] = bo - 0.7 * v;
      buf[j] = v;
      if (++j === n) j = 0;
    }
  }
  for (let i = 0; i < len; i++) d[i] += wet[i] * amt * 0.3;
}

// ---------------------------------------------------------------------------
// Voz (susurro y tos): ruido + pulsos glotales -> 3 formantes móviles + fricativa
// seg = { d: dur, n: ruido, v: voz, F: [f1,f2,f3], fa: fricativa, fc: su centro,
//         b: [amp, fc] explosión al final del tramo, s: suavizado de amplitud (s) }
// ---------------------------------------------------------------------------

// Coeficientes de un paso banda (pico 0 dB) en co[o..o+2]: b0, a1, a2 (b2 = -b0)
function bpCo(co, o, f, bw, sr) {
  f = Math.max(60, Math.min(sr * 0.45, f));
  const w = (TAU * f) / sr, al = (Math.sin(w) * bw) / (2 * f), a0 = 1 + al;
  co[o] = al / a0; co[o + 1] = (-2 * Math.cos(w)) / a0; co[o + 2] = (1 - al) / a0;
}

function vox(d, sr, r, segs, o = {}) {
  const { f0 = [180, 160], jit = 0.02, shim = 0.2, bw = [170, 210, 320], fg = [1, 0.7, 0.4], vg = 3 } = o;
  const len = d.length, kq = 1 - Math.exp(-1 / (0.005 * sr));
  const kF = 1 - Math.exp(-16 / (0.018 * sr)), kC = 1 - Math.exp(-16 / (0.005 * sr)); // por bloque de 16
  const inc0 = f0[0] / sr, dInc = (f0[1] - f0[0]) / sr / len, co = new Float64Array(12), bursts = [];
  let F = (segs.find((s) => s.F) || { F: [500, 1500, 2500] }).F, fcT = 4000;
  let an = 0, av = 0, af = 0, f1 = F[0], f2 = F[1], f3 = F[2], fc = fcT, ph = 0, per = 1, gl = 0;
  let x1 = 0, x2 = 0, z1 = 0, z2 = 0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, e1 = 0, e2 = 0; // estados de los filtros
  let i = 0;
  for (const s of [...segs, { d: Infinity }]) {
    const end = Math.min(len, i + Math.floor(s.d * sr));
    if (s.F) F = s.F;
    if (s.fc) fcT = s.fc;
    const nT = s.n || 0, vT = s.v || 0, faT = s.fa || 0, as = 1 - Math.exp(-1 / ((s.s || 0.01) * sr)), [F1, F2, F3] = F;
    for (; i < end; i++) {
      an += (nT - an) * as; av += (vT - av) * as; af += (faT - af) * kq;
      if ((i & 15) === 0) { // formantes: se mueven despacio, basta con actualizarlos cada 16 muestras
        f1 += (F1 - f1) * kF; f2 += (F2 - f2) * kF; f3 += (F3 - f3) * kF; fc += (fcT - fc) * kC;
        bpCo(co, 0, f1, bw[0], sr); bpCo(co, 3, f2, bw[1], sr); bpCo(co, 6, f3, bw[2], sr); bpCo(co, 9, fc, fc * 0.5, sr);
      }
      // pulso glotal con jitter y shimmer (voz vieja)
      ph += inc0 + dInc * i;
      let p = 0;
      if (ph >= per) { ph -= per; per = 1 + (r() - 0.5) * 2 * jit; p = 1 - shim * r(); }
      gl = gl * 0.8 + p;
      const w = r() * 2 - 1, x = w * an + gl * av * vg, xf = w * af; // vocal y fricativa casi nunca coinciden: mismo ruido
      const y1 = co[0] * (x - x2) - co[1] * a1 - co[2] * a2;
      const y2 = co[3] * (x - x2) - co[4] * b1 - co[5] * b2;
      const y3 = co[6] * (x - x2) - co[7] * c1 - co[8] * c2;
      const y4 = co[9] * (xf - z2) - co[10] * e1 - co[11] * e2;
      x2 = x1; x1 = x; z2 = z1; z1 = xf;
      a2 = a1; a1 = y1; b2 = b1; b1 = y2; c2 = c1; c1 = y3; e2 = e1; e1 = y4;
      d[i] += y1 * fg[0] + y2 * fg[1] + y3 * fg[2] + y4;
    }
    if (s.b) bursts.push([i, s.b[0], s.b[1]]);
  }
  for (const [at, a, f] of bursts) { // explosiones de las oclusivas (t, k, p)
    const b = new Float32Array(Math.floor(0.03 * sr));
    burst(b, sr, 0, 1, 0.005, r);
    mix(d, biquad(b, sr, 'bp', f, 1.1), a * 0.6, at);
  }
}

// Fonemas del susurro (formantes de mujer mayor, F1 algo subido por el susurro)
const VOW = { a: [880, 1450, 2750], e: [560, 1950, 2750], i: [400, 2350, 3050], o: [620, 1080, 2650], u: [440, 920, 2550] };
const CONS = {
  s: { d: 0.075, n: 0.06, fa: 0.42, fc: 4900 },
  z: { d: 0.07, n: 0.06, fa: 0.25, fc: 3800 }, // la c/z castellana
  t: { d: 0.045, n: 0, b: [0.55, 4200] },
  k: { d: 0.05, n: 0, b: [0.5, 2000] },
  p: { d: 0.05, n: 0, b: [0.35, 1100] },
  d: { d: 0.035, n: 0.22, F: [380, 1700, 2650] },
  b: { d: 0.035, n: 0.2, F: [380, 900, 2400] },
  g: { d: 0.035, n: 0.2, F: [380, 1350, 2400] },
  m: { d: 0.05, n: 0.1, F: [300, 1000, 2300] },
  n: { d: 0.045, n: 0.1, F: [300, 1500, 2500] },
  ñ: { d: 0.06, n: 0.12, F: [300, 2000, 2700] },
  l: { d: 0.045, n: 0.28, F: [420, 1350, 2700] },
  r: { d: 0.025, n: 0.06, F: [450, 1500, 2600] },
  y: { d: 0.055, n: 0.26, F: [350, 2250, 2950] },
};

// Texto -> tramos. Mayúscula = vocal tónica, ',' = pausa, '|' = inspiración
function phrase(text, r, voice) {
  const segs = [];
  for (const ch of text) {
    const lo = ch.toLowerCase();
    if (VOW[lo]) {
      const st = ch !== lo;
      segs.push({ d: (st ? 0.17 : 0.105) * (0.88 + r() * 0.24), n: st ? 1 : 0.75, v: voice * (st ? 1 : 0.3), F: VOW[lo].map((f) => f * (0.96 + r() * 0.08)), s: 0.012 });
    } else if (CONS[lo]) segs.push({ ...CONS[lo], d: CONS[lo].d * (0.85 + r() * 0.3) });
    else if (ch === ',') segs.push({ d: 0.13, n: 0, s: 0.03 });
    else if (ch === '|') segs.push({ d: 0.17, n: 0.14, F: [1150, 1950, 2900], s: 0.08 }, { d: 0.15, n: 0.05, F: [950, 1750, 2800], s: 0.06 }, { d: 0.08, n: 0, s: 0.04 });
  }
  for (let i = segs.length - 1; i >= 0; i--) if (segs[i].v !== undefined) { segs[i].d *= 1.4; break; } // final de frase alargado
  return segs;
}

// ---------------------------------------------------------------------------
// Generadores (mk, R = frecuencia del contexto, H = 22 kHz). Cada uno con su
// semilla: retocar uno no cambia los demás.
// ---------------------------------------------------------------------------

// Pisadas a través del techo: talón + punta; cuerpo en 120-340 Hz, a veces cruje
function genSteps(mk, R, H) {
  const r = mulberry32(501);
  return [0, 1, 2, 3].map((v) => mk(0.44, H, (d, sr) => {
    const w = 0.85 + r() * 0.3;
    const hit = (t0, a, up) => {
      mode(d, sr, t0, 46 * up, 0.35 * a, 0.1); // viga (solo con auriculares)
      mode(d, sr, t0, 74 * up, 0.55 * a, 0.06, 0.6, 0.02); // golpe con caída de tono
      mode(d, sr, t0, (128 + r() * 12) * up, 0.7 * a, 0.045); // tablas: lo que sí dan los altavoces
      mode(d, sr, t0, (180 + r() * 20) * up, 0.8 * a, 0.04);
      mode(d, sr, t0, (250 + r() * 25) * up, 0.6 * a, 0.03);
      mode(d, sr, t0, (335 + r() * 40) * up, 0.4 * a, 0.022);
      burst(d, sr, t0, 0.3 * a, 0.006, r);
    };
    hit(0.004, w, 1); // talón
    hit(0.07 + r() * 0.045, w * (0.32 + r() * 0.16), 1.1); // punta
    if (v % 2) creak(d, sr, 0.12 + r() * 0.06, 0.17 + r() * 0.1, 50, 100, [[290 + r() * 80, 1, 0.009], [540 + r() * 120, 0.5, 0.006]], r, 0.16);
    biquad(d, sr, 'lp', 1000);
  }));
}

// Patas de silla: vibración stick-slip (15-40 Hz) de dos patas + gruñido tonal que barre + roce
function genChair(mk, R, H) {
  const r = mulberry32(502);
  return [0.7, 1.3].map((dur, v) => mk(dur + 0.1, H, (d, sr, len) => {
    const vel = (u) => (u >= 1 ? 0 : Math.pow(Math.sin(Math.PI * u), 0.6) * (0.85 + 0.15 * Math.sin(u * 23 + v * 2)));
    const x = new Float32Array(len);
    for (const k of [1, 1.12 + r() * 0.08]) pulses(x, sr, 0.02, dur, (u) => (15 + 25 * vel(u)) * k, (u) => vel(u) / k, r, 0.35);
    const h0 = 0.2 + r() * 0.1, h1 = 0.75 + r() * 0.1; // la pata "canta" a ratos: 120 -> 250 Hz -> 120
    pulses(x, sr, h0 * dur, (h1 - h0) * dur, (u) => 120 + 130 * Math.sin(Math.PI * u), (u) => 0.5 * Math.sin(Math.PI * u), r, 0.03);
    for (const [f, tau, g] of [[175, 0.016, 1], [300, 0.013, 0.8], [510, 0.01, 0.6], [840, 0.007, 0.45], [1400, 0.005, 0.3], [2300, 0.0035, 0.18]]) ring(x, d, sr, f * (0.92 + r() * 0.16), tau, g);
    const nz = noise(len, r); // roce: ruido que sigue a la propia vibración
    let env = 0, vb = 0;
    for (let i = 0; i < len; i++) {
      if ((i & 63) === 0) vb = 0.12 * vel(i / sr / dur);
      env = Math.max(Math.abs(x[i]), env * 0.995);
      nz[i] *= vb + env * 0.9;
    }
    mix(d, biquad(nz, sr, 'bp', 1600, 0.6), 0.6);
    biquad(d, sr, 'hp', 60);
  }));
}

// Golpe pesado arriba: impacto, rebote, asentamiento, cosas que tiemblan y queja de la viga
function genThud(mk, R, H) {
  const r = mulberry32(503);
  return mk(1.1, H, (d, sr) => {
    const hit = (t0, a) => {
      for (const [f, g, tau, gl] of [[40, 0.45, 0.16, 0], [58, 0.5, 0.13, 0.45], [90, 0.55, 0.1, 0.2], [135, 0.75, 0.075, 0], [178, 0.75, 0.06, 0], [240, 0.65, 0.045, 0], [330, 0.5, 0.032, 0], [600, 0.25, 0.018, 0], [1150, 0.12, 0.01, 0]])
        mode(d, sr, t0, f * (0.95 + r() * 0.1), g * a, tau, gl, 0.025);
      burst(d, sr, t0, 0.5 * a, 0.005, r);
    };
    hit(0.01, 1);
    hit(0.13 + r() * 0.04, 0.3); // rebote
    hit(0.3 + r() * 0.05, 0.1); // se asienta
    for (let i = 0; i < 7; i++) { const t = 0.03 + r() * 0.38; mode(d, sr, t, 700 + r() * 1600, 0.06 * (1 - t), 0.01); }
    creak(d, sr, 0.48, 0.42, 38, 75, [[250, 1, 0.011], [460, 0.5, 0.007]], r, 0.09);
  });
}

// Portazo lejano: hoja, pestillo, traqueteo; filtrado y con reverberación horneada
function genSlam(mk, R, H) {
  const r = mulberry32(504);
  return mk(1.5, H, (d, sr) => {
    const t0 = 0.02;
    burst(d, sr, t0, 0.7, 0.004, r);
    for (const [f, g, tau, gl] of [[80, 0.6, 0.12, 0.15], [128, 0.75, 0.1, 0.15], [190, 0.8, 0.08, 0], [265, 0.7, 0.06, 0], [370, 0.55, 0.045, 0], [560, 0.4, 0.032, 0], [940, 0.22, 0.02, 0]]) mode(d, sr, t0, f * (0.95 + r() * 0.1), g, tau, gl, 0.02);
    for (const [f, g] of [[1850, 0.22], [3050, 0.15], [4500, 0.08]]) mode(d, sr, t0 + 0.007, f, g, 0.025); // pestillo
    let t = t0 + 0.05;
    for (let i = 0; i < 9; i++) { // marco y cristales
      const a = 0.2 * Math.exp(-i * 0.33);
      mode(d, sr, t, 230 + r() * 70, a, 0.03);
      mode(d, sr, t, 1500 + r() * 1000, a * 0.45, 0.012);
      t += 0.032 + r() * 0.03;
    }
    biquad(d, sr, 'lp', 1400, 0.6); biquad(d, sr, 'lp', 1800, 0.6); // lejos y tras paredes
    reverb(d, sr, 1.3, 0.8);
  });
}

// Tos seca: cierre, explosión glótica áspera, "hhh" con formantes; 2 golpes (+ "hm")
function genCough(mk, H, v) {
  const r = mulberry32(510 + v);
  const k = 0.75 + r() * 0.15;
  const segs = [
    { d: 0.035, n: 0, s: 0.004 },
    { d: 0.06, n: 1, v: 1.2, F: [700, 1200, 2550], s: 0.0015, on: 1 },
    { d: 0.12, n: 0.55, v: 0.45, F: [580, 1300, 2600], s: 0.025 },
    { d: 0.12, n: 0.14, v: 0.05, F: [500, 1400, 2650], s: 0.045 },
    { d: 0.09 + r() * 0.04, n: 0, s: 0.02 },
    { d: 0.055, n: k, v: 1.0, F: [650, 1450 + v * 250, 2550], s: 0.0015, on: k },
    { d: 0.11, n: 0.45 * k, v: 0.35, F: [540, 1550, 2650], s: 0.025 },
    { d: 0.1, n: 0.09, v: 0, F: [480, 1650, 2750], s: 0.045 },
  ];
  if (v) segs.push({ d: 0.08, n: 0, s: 0.02 }, { d: 0.13, n: 0.04, v: 0.4, F: [300, 1100, 2300], s: 0.02 }); // "hm" final
  segs.push({ d: 0.06, n: 0, s: 0.03 });
  return mk(segs.reduce((a, s) => a + s.d, 0), H, (d, sr) => {
    vox(d, sr, r, segs, { f0: [150, 112], jit: 0.09, shim: 0.6, bw: [220, 280, 400], fg: [1, 0.65, 0.35] });
    let t = 0;
    for (const s of segs) { // chasquido glótico + golpe de pecho en cada arranque
      if (s.on) { burst(d, sr, t, 0.5 * s.on, 0.0015, r); mode(d, sr, t, 118, 0.35 * s.on, 0.03); mode(d, sr, t, 236, 0.18 * s.on, 0.02); }
      t += s.d;
    }
    biquad(d, sr, 'hp', 90);
  });
}

// Rosario susurrado: frases del avemaría, cada una con su inspiración
const PRAYER = ['|diOs te sAlbe marIa, yEna Eres de grAzia,', '|el señOr es kontIgo, bendIta tU Eres,'];
function genPhrase(mk, H, k) {
  const r = mulberry32(520 + k);
  const segs = phrase(PRAYER[k], r, 0.25);
  return mk(segs.reduce((a, s) => a + s.d, 0) + 0.06, H, (d, sr, len) => {
    vox(d, sr, r, segs, { f0: [192, 168], jit: 0.025, shim: 0.3, bw: [190, 230, 330], fg: [1, 0.75, 0.45] });
    for (let i = 0; i < len; i++) d[i] *= 1 - (0.3 * i) / len; // declinación de frase
    biquad(d, sr, 'hp', 140);
    biquad(d, sr, 'lp', 7000);
  });
}

// Picaporte de puerta cerrada: ráfagas de "clac-clac" del pestillo + la hoja contra el marco
function genRattle(mk, R) {
  const r = mulberry32(530);
  const bolt = [[2350, 0.8, 0.012], [3900, 0.55, 0.008], [5650, 0.35, 0.006], [1180, 0.3, 0.02]];
  const back = [[2700, 0.7, 0.008], [4400, 0.5, 0.006], [1450, 0.3, 0.012]];
  return [[[0, 0.34], [0.5, 0.3], [0.9, 0.12]], [[0, 0.24], [0.36, 0.18]]].map((bursts) => {
    const [b0, bl] = bursts[bursts.length - 1];
    return mk(b0 + bl + 0.12, R, (d, sr) => {
      for (const [s0, sl] of bursts) {
        for (let t = s0 + 0.01; t < s0 + sl; t += 0.055 + r() * 0.05) {
          const a = 0.45 + 0.55 * r();
          metal(d, sr, t, a, bolt, r);
          metal(d, sr, t + 0.012 + r() * 0.014, a * (0.3 + 0.3 * r()), back, r); // rebota al otro lado del cerradero
          if (r() < 0.55) { mode(d, sr, t, 145 + r() * 40, 0.45 * a, 0.035); mode(d, sr, t, 255 + r() * 50, 0.25 * a, 0.022); }
        }
      }
    });
  });
}

// Pestillo: roce al deslizar, chasquido, golpecito en el marco y rebote
function genLatch(mk, R) {
  const r = mulberry32(540);
  return mk(0.14, R, (d, sr) => {
    const s = biquad(noise(Math.floor(0.018 * sr), r), sr, 'bp', 4200, 0.9);
    for (let i = 0; i < s.length; i++) s[i] *= Math.sin((Math.PI * i) / s.length) * 0.3;
    mix(d, s, 1, Math.floor(0.002 * sr));
    metal(d, sr, 0.022, 1, [[2650, 0.8, 0.01], [4300, 0.5, 0.007], [6100, 0.3, 0.005]], r);
    mode(d, sr, 0.022, 215, 0.35, 0.018);
    metal(d, sr, 0.034, 0.3, [[3100, 0.6, 0.006], [5200, 0.4, 0.004]], r);
  });
}

// Interruptor de cadena: "clac" al bajar (doble, del mecanismo) y al subir, con las cuentas
function genChain(mk, R) {
  const r = mulberry32(550);
  const down = mk(0.09, R, (d, sr) => {
    metal(d, sr, 0.002, 1, [[2900, 0.8, 0.006], [4500, 0.55, 0.0045], [6600, 0.3, 0.003], [1500, 0.25, 0.008]], r);
    metal(d, sr, 0.009, 0.55, [[3300, 0.6, 0.005], [5300, 0.4, 0.0035]], r);
  });
  const up = mk(0.2, R, (d, sr) => {
    metal(d, sr, 0.002, 0.6, [[2600, 0.7, 0.005], [4100, 0.5, 0.004]], r);
    for (let i = 0; i < 8; i++) { // cuentas de la cadena
      const t = 0.012 + Math.pow(r(), 1.5) * 0.12;
      mode(d, sr, t, 5200 + r() * 3500, 0.12 * (1 - t * 5), 0.0025);
      burst(d, sr, t, 0.05, 0.0003, r);
    }
  });
  return { down, up };
}

// Cajón: textura de roce en bucle (micro-tirones + caja hueca) y golpe de tope
function genDrawer(mk, R, H) {
  const r = mulberry32(560);
  const loop = mk(1.0, H, (d, sr, len) => {
    const N = len + Math.floor(0.15 * sr), x = new Float32Array(N), y = new Float32Array(N);
    pulses(x, sr, 0, N / sr, (u) => 48 + 20 * Math.sin(u * 13), () => 0.15 + 1.2 * Math.pow(r(), 2), r, 0.8);
    for (const [f, tau, g] of [[185, 0.02, 1], [320, 0.016, 0.8], [545, 0.011, 0.55], [930, 0.007, 0.4], [1600, 0.0045, 0.25]]) ring(x, y, sr, f, tau, g);
    const nz = noise(N, r);
    let env = 0;
    for (let i = 0; i < N; i++) { env = Math.max(x[i], env * 0.996); nz[i] *= 0.2 + env; }
    mix(y, biquad(nz, sr, 'bp', 1150, 0.7), 0.8);
    biquad(y, sr, 'hp', 90);
    d.set(loopify(y, len));
  }, true);
  const thump = mk(0.4, H, (d, sr) => {
    burst(d, sr, 0.004, 0.6, 0.003, r);
    for (const [f, g, tau] of [[165, 1, 0.045], [272, 0.8, 0.035], [430, 0.55, 0.024], [720, 0.35, 0.015], [1180, 0.2, 0.01]]) mode(d, sr, 0.004, f * (0.95 + r() * 0.1), g, tau);
    for (let i = 0; i < 5; i++) metal(d, sr, 0.015 + r() * 0.13, 0.12 + r() * 0.1, [[2400 + r() * 2000, 0.6, 0.006], [900 + r() * 500, 0.4, 0.01]], r); // lo que hay dentro
  });
  return { loop, thump };
}

// Sobretensión: zumbido de red cada vez más saturado (áspero) + silbido inestable que sube
function genSurge(mk, R) {
  const r = mulberry32(571);
  return mk(0.4, R, (d, sr, len) => {
    const T = 0.36, NH = 8, cs = new Float64Array(NH), sn = new Float64Array(NH), rc = new Float64Array(NH), rs = new Float64Array(NH);
    for (let h = 2; h < NH; h++) { const p = r() * TAU, w = (TAU * 50 * h) / sr; cs[h] = Math.cos(p); sn[h] = Math.sin(p); rc[h] = Math.cos(w); rs[h] = Math.sin(w); }
    const kw = Math.pow(4, 1 / (T * sr)); // el silbido sube x4 (1.7 -> 6.8 kHz) en T
    let wf = 1700, wp = 0, fm = 0, fmT = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, u = Math.min(1, t / T), e = u * u;
      if ((i & 255) === 0) fmT = (r() - 0.5) * 0.04;
      let hum = 0; // armónicos de 50 Hz con fasores que giran (sin trigonometría por muestra)
      for (let h = 2; h < NH; h++) { const c = cs[h] * rc[h] - sn[h] * rs[h]; sn[h] = sn[h] * rc[h] + cs[h] * rs[h]; cs[h] = c; hum += sn[h] / h; }
      const z = hum * (1 + 7 * e); // la saturación crea los armónicos agudos
      fm += (fmT - fm) * 0.003;
      if (t < T) wf *= kw;
      wp += (TAU * wf * (1 + fm)) / sr;
      const cut = t > T ? Math.max(0, 1 - (t - T) / 0.006) : 1;
      let v = (z / (1 + Math.abs(z))) * (0.3 + 0.7 * e) * 0.6 + Math.sin(wp) * 0.2 * e * e * (0.75 + 0.25 * Math.sin(TAU * 100 * t));
      if (r() < 0.0004 + 0.004 * e) v += (r() * 2 - 1) * 0.8 * e; // chispazos
      d[i] = v * cut;
    }
  });
}

// Bombilla: estallido y fundido silencioso
function genBulb(mk, R) {
  const r = mulberry32(570);
  const pop = mk(0.45, R, (d, sr) => {
    burst(d, sr, 0, 1, 0.002, r); // chasquido seco
    mode(d, sr, 0, 1650, 0.55, 0.008); // el vidrio
    mode(d, sr, 0, 880, 0.75, 0.014, 0.3, 0.008); // "pop" del bulbo
    mode(d, sr, 0, 112, 0.5, 0.03, 0.6, 0.012); // implosión
    mode(d, sr, 0, 64, 0.3, 0.045);
    const tl = noise(Math.floor(0.25 * sr), r); // gas y vidrio
    for (let i = 0; i < tl.length; i++) tl[i] *= Math.exp(-i / (0.05 * sr));
    mix(d, biquad(tl, sr, 'hp', 1800), 0.35, Math.floor(0.002 * sr));
  });
  const die = mk(0.3, R, (d, sr) => {
    mode(d, sr, 0.002, 3900, 0.5, 0.009); mode(d, sr, 0.002, 6300, 0.3, 0.006); // "tin" del filamento
    burst(d, sr, 0.002, 0.3, 0.0008, r);
    for (let i = 0; i < 14; i++) burst(d, sr, 0.004 + Math.pow(r(), 2) * 0.09, 0.25 * r(), 0.0004, r);
    mode(d, sr, 0.002, 100, 0.12, 0.05);
  });
  return { pop, die };
}

// Cristal: rotura (crujido + muchos tintineos agudos) y esquirlas sueltas con rebote
function genGlass(mk, R) {
  const r = mulberry32(580);
  const ping = (d, sr, t, f, a, tau) => {
    burst(d, sr, t, a * 0.35, 0.0004, r);
    mode(d, sr, t, f, a, tau);
    if (r() < 0.65) mode(d, sr, t, f * (1.45 + r() * 1.2), a * 0.5, tau * 0.6);
  };
  const shatter = mk(0.95, R, (d, sr) => {
    const c = noise(Math.floor(0.2 * sr), r);
    for (let i = 0; i < c.length; i++) c[i] *= Math.exp(-i / (0.045 * sr)) * (r() < 0.25 ? 1.6 : 0.4);
    mix(d, biquad(c, sr, 'hp', 2000), 0.8);
    for (let k = 0; k < 90; k++) {
      const t = 0.001 + Math.pow(r(), 1.7) * 0.6; // más densos al principio
      ping(d, sr, t, 2500 + Math.pow(r(), 0.85) * 6500, (0.25 + 0.75 * r()) * (1 - (0.55 * t) / 0.6), 0.006 + r() * 0.03);
    }
  });
  const tinkle = [0, 1, 2, 3].map(() => mk(0.17, R, (d, sr) => {
    const f = 3200 + r() * 4800;
    ping(d, sr, 0.002, f, 1, 0.014 + r() * 0.02);
    ping(d, sr, 0.035 + r() * 0.055, f * (1 + (r() - 0.5) * 0.04), 0.3 + r() * 0.2, 0.01); // rebote
  }));
  return { shatter, tinkle };
}

// Chispas: arco que zumba a 100 Hz ("zzz") a trompicones + chasquidos sueltos
function genFizz(mk, R) {
  const r = mulberry32(590);
  return mk(0.55, R, (d, sr, len) => {
    const arc = biquad(noise(len, r), sr, 'bp', 3200, 0.6), step = Math.floor(sr * 0.018);
    let gate = 1, gl = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, e = Math.exp(-t / 0.17) * Math.min(1, t / 0.004);
      if (i % step === 0) gate = r() < 0.72 ? 0.3 + r() * 0.7 : 0.03;
      gl += (gate - gl) * 0.02;
      const s = Math.sin(TAU * 50 * t), m = s * s * s * s * s * s; // pulsos de red a 100 Hz
      let v = arc[i] * (0.15 + 0.85 * m) * 0.8;
      if (r() < 0.004 * e) v += (r() * 2 - 1) * (0.6 + 2 * r() * r());
      d[i] = v * e * gl;
    }
    for (let k = 0; k < 14; k++) { const t = Math.pow(r(), 1.6) * 0.4; mode(d, sr, t, 2500 + r() * 3000, 0.4 * r() * Math.exp(-t / 0.2), 0.0015); }
  });
}

// "Fump" de una mecha que prende: ruido con filtro que se abre y se cierra
function genWhoosh(mk, R, H) {
  const r = mulberry32(600);
  return mk(0.65, H, (d, sr, len) => {
    let lp = 0, bp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const fc = 160 + 520 * Math.exp(-Math.pow((t - 0.09) / 0.07, 2)) + 140 * Math.exp(-t / 0.3);
      const f = 2 * Math.sin((Math.PI * fc) / sr);
      lp += f * bp;
      bp += f * (r() * 2 - 1 - lp - 0.9 * bp);
      d[i] = (bp * 0.8 + lp * 0.5) * (1 - Math.exp(-t / 0.025)) * Math.exp(-t / 0.17);
    }
    mode(d, sr, 0.01, 68, 0.25, 0.07); // golpe de aire grave
    for (let i = 0; i < 6; i++) burst(d, sr, 0.08 + r() * 0.4, 0.05 + r() * 0.08, 0.0006, r); // la mecha chisporrotea
  });
}

// Escamas de yeso: tic seco y diminuto con microrrebote
function genPlaster(mk, R) {
  const r = mulberry32(610);
  return [0, 1, 2].map(() => mk(0.05, R, (d, sr) => {
    burst(d, sr, 0.001, 1, 0.0012 + r() * 0.001, r);
    mode(d, sr, 0.001, 2300 + r() * 2600, 0.45, 0.0035);
    mode(d, sr, 0.001, 950 + r() * 600, 0.25, 0.005);
    burst(d, sr, 0.012 + r() * 0.012, 0.25, 0.0008, r);
    biquad(d, sr, 'hp', 700);
  }));
}

// Polvo que cae: granos finísimos a rachas
function genDust(mk, R, H) {
  const r = mulberry32(620);
  return mk(1.3, H, (d, sr, len) => {
    let fl = 0.5;
    for (let i = 0; i < len; i++) {
      const t = i / sr, env = Math.min(1, t / 0.25) * Math.exp(-Math.max(0, t - 0.35) / 0.38);
      if ((i & 255) === 0) fl = 0.55 + 0.45 * r();
      let v = (r() * 2 - 1) * 0.02;
      if (r() < 0.035 * env * fl) v += (r() * 2 - 1) * (0.3 + r());
      d[i] = v * env;
    }
    biquad(d, sr, 'hp', 2200);
    biquad(d, sr, 'lp', 7500);
  });
}

// Último tic del despertador: tic sordo, rebote del áncora, un intento fallido y el volante que se para
function genClockStop(mk, R) {
  const r = mulberry32(630);
  return mk(0.5, R, (d, sr) => {
    const tick = (t0, a, k) => {
      burst(d, sr, t0, 0.55 * a, 0.0009, r);
      for (const [f, g, tau] of [[3150, 1, 0.0038], [5200, 0.6, 0.0025], [7600, 0.3, 0.0017]]) mode(d, sr, t0, f * k, g * a, tau);
    };
    tick(0.004, 1, 0.97);
    tick(0.019, 0.32, 1.01);
    tick(0.2 + r() * 0.05, 0.16, 0.93);
    mode(d, sr, 0.004, 1870, 0.05, 0.13); mode(d, sr, 0.004, 2630, 0.035, 0.09);
  });
}

// Golpe brutal contra una puerta con cristales, desde el otro lado y a un palmo: las tablas
// retumban, la hoja rebota en el tope, el marco y los vidrios traquetean y un subgrave que se
// nota en el pecho (con auriculares). Aparte, el cristal que se raja: chasquido seco y la grieta
// que corre a saltitos (a frecuencia completa: es todo agudos)
function genBlow(mk, R, H) {
  const r = mulberry32(640);
  const body = mk(1.7, H, (d, sr) => {
    const hit = (t0, a) => {
      burst(d, sr, t0, 0.9 * a, 0.006, r);
      for (const [f, g, tau, gl] of [[44, 0.9, 0.3, 0.35], [63, 0.8, 0.22, 0.25], [92, 0.85, 0.15, 0.15], [131, 0.9, 0.11, 0], [178, 0.8, 0.085, 0], [236, 0.65, 0.06, 0], [318, 0.5, 0.045, 0], [470, 0.35, 0.03, 0], [760, 0.22, 0.02, 0], [1250, 0.12, 0.012, 0]])
        mode(d, sr, t0, f * (0.95 + r() * 0.1), g * a, tau, gl, 0.03);
    };
    hit(0.004, 1);
    hit(0.075 + r() * 0.015, 0.38); // la hoja rebota contra el tope del marco
    let t = 0.1;
    for (let i = 0; i < 12; i++) { // el marco y los cristales traquetean
      const a = 0.32 * Math.exp(-i * 0.26);
      mode(d, sr, t, 210 + r() * 90, a, 0.028);
      mode(d, sr, t, 1400 + r() * 1400, a * 0.6, 0.014);
      if (r() < 0.6) mode(d, sr, t + 0.004, 2600 + r() * 2400, a * 0.35, 0.01);
      t += 0.026 + r() * 0.028;
    }
    const rum = biquad(noise(Math.floor(0.9 * sr), r), sr, 'lp', 160, 0.7); // retumbar que se apaga
    for (let i = 0; i < rum.length; i++) rum[i] *= Math.min(1, i / (0.01 * sr)) * Math.exp(-i / (0.22 * sr));
    mix(d, rum, 1.4);
    let ph = 0;
    for (let i = 0, n = Math.floor(0.7 * sr); i < n; i++) { // subgrave: de 54 a 30 Hz
      const tt = i / sr;
      ph += (TAU * (30 + 24 * Math.exp(-tt / 0.08))) / sr;
      d[i] += 0.9 * Math.sin(ph) * Math.min(1, tt / 0.003) * Math.exp(-tt / 0.28);
    }
    creak(d, sr, 0.55, 0.5, 30, 60, [[230, 1, 0.012], [420, 0.5, 0.008]], r, 0.07); // la madera se queja
  });
  const crack = mk(0.5, R, (d, sr) => {
    burst(d, sr, 0.001, 1, 0.0009, r);
    mode(d, sr, 0.001, 3100 + r() * 400, 0.5, 0.05);
    mode(d, sr, 0.001, 5300 + r() * 600, 0.3, 0.03);
    let t = 0.006;
    for (let k = 0; k < 16; k++) {
      const a = (0.25 + 0.6 * r()) * Math.exp(-k * 0.16);
      burst(d, sr, t, a, 0.0004 + r() * 0.0006, r);
      mode(d, sr, t, 2800 + r() * 5200, a * 0.45, 0.004 + r() * 0.01);
      t += 0.006 + Math.pow(r(), 2) * 0.03;
    }
    mode(d, sr, 0.004, 2370, 0.12, 0.18); // el vidrio canta un poco
    biquad(d, sr, 'hp', 900);
  });
  return { body, crack };
}

// Los cristales de una puerta que revientan de golpe: el estallido, la lluvia de trozos y su
// tintineo (mucho más grande que el vaso de glassShatter)
function genBurst(mk, R) {
  const r = mulberry32(650);
  return mk(1.4, R, (d, sr) => {
    const c = noise(Math.floor(0.35 * sr), r);
    for (let i = 0; i < c.length; i++) c[i] *= Math.exp(-i / (0.07 * sr)) * (r() < 0.3 ? 1.5 : 0.45);
    mix(d, biquad(c, sr, 'hp', 1200), 0.9);
    mode(d, sr, 0.002, 140, 0.35, 0.05); // la hoja que se lleva el vidrio
    for (let k = 0; k < 160; k++) {
      const t = 0.002 + Math.pow(r(), 1.5) * 1.1, f = 1800 + Math.pow(r(), 0.8) * 7000;
      const a = (0.2 + 0.8 * r()) * (1 - (0.6 * t) / 1.1);
      burst(d, sr, t, a * 0.3, 0.0004, r);
      mode(d, sr, t, f, a, 0.005 + r() * 0.035);
      if (r() < 0.5) mode(d, sr, t, f * (1.4 + r()), a * 0.4, 0.004 + r() * 0.015);
    }
  });
}

// Algo que pasa rozando: un soplo de aire que crece, te pasa por la oreja (más agudo justo
// entonces) y se aleja; con un retumbar grave de aire al pasar (rushBy lo mueve en el espacio)
function genRush(mk, R) {
  const r = mulberry32(660);
  return mk(1.2, R, (d, sr, len) => {
    const lo = biquad(noise(len, r), sr, 'bp', 420, 0.8), mid = biquad(noise(len, r), sr, 'bp', 1000, 0.9), hi = biquad(noise(len, r), sr, 'bp', 2300, 1.1);
    const rum = biquad(biquad(noise(len, r), sr, 'lp', 140, 0.7), sr, 'lp', 140, 0.7);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = u < 0.42 ? Math.pow(u / 0.42, 2.2) : Math.exp(-(u - 0.42) / 0.16); // crece, pasa, se va
      const pass = Math.exp(-Math.pow((u - 0.42) / 0.09, 2)); // al pasar: más aire agudo
      d[i] = env * (lo[i] * (1 - 0.5 * pass) + mid[i] * 0.8 + hi[i] * 0.9 * pass) + rum[i] * 3 * Math.exp(-Math.pow((u - 0.45) / 0.14, 2));
    }
  });
}

// Un latido (lub-dub) blando: el grave de verdad casi no sale por los altavoces de las Quest, así
// que lleva cuerpo en 120-250 Hz
function genHeart(mk, R, H) {
  const r = mulberry32(670);
  return mk(0.62, H, (d, sr) => {
    const thump = (t0, a, f) => {
      mode(d, sr, t0, f, a, 0.055, 0.25, 0.015);
      mode(d, sr, t0, f * 2.1, a * 0.45, 0.03);
      mode(d, sr, t0, f * 3.4, a * 0.18, 0.02);
      burst(d, sr, t0, a * 0.08, 0.004, r);
    };
    thump(0.005, 1, 60);
    thump(0.175, 0.72, 50);
    biquad(d, sr, 'lp', 600);
  });
}

// Grupos en orden de relleno (lo pequeño y lo que antes suele pedirse, primero)
const GEN = {
  chain: genChain, latch: genLatch, plaster: genPlaster, clockStop: genClockStop, bulb: genBulb, surge: genSurge,
  glass: genGlass, fizz: genFizz, whoosh: genWhoosh, dust: genDust, steps: genSteps, thud: genThud,
  chair: genChair, slam: genSlam, rattle: genRattle, drawer: genDrawer, blow: genBlow, burst: genBurst,
  rush: genRush, heart: genHeart,
  cough0: (mk, R, H) => genCough(mk, H, 0), cough1: (mk, R, H) => genCough(mk, H, 1),
  murmur0: (mk, R, H) => genPhrase(mk, H, 0), murmur1: (mk, R, H) => genPhrase(mk, H, 1),
};

// Fábrica de buffers mono: rellena, normaliza a pico 1 y suaviza el final (salvo bucles)
function maker(ctx, info) {
  return (sec, rate, fn, loop = false) => {
    const len = Math.max(1, Math.floor(rate * sec));
    const b = ctx.createBuffer(1, len, rate), d = b.getChannelData(0);
    fn(d, rate, len);
    let peak = 0;
    for (let i = 0; i < len; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
    if (peak > 0 && Number.isFinite(peak)) { const k = 1 / peak; for (let i = 0; i < len; i++) d[i] *= k; } else d.fill(0);
    if (!loop) { const f = Math.min(len, Math.floor(rate * 0.004)); for (let i = 0; i < f; i++) d[len - 1 - i] *= i / f; }
    info.seconds += sec;
    info.samples += len;
    return b;
  };
}

// Reparte puntos cada 'stride' m a lo largo de la polilínea (incluye los extremos)
function resample(pts, stride) {
  if (pts.length < 2) return pts.map((p) => ({ x: p.x, y: p.y, z: p.z }));
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y, pts[i].z - pts[i - 1].z));
  const L = acc[acc.length - 1], n = Math.max(2, Math.round(L / Math.max(0.2, stride)) + 1), out = [];
  for (let k = 0, j = 0; k < n; k++) {
    const s = (k / (n - 1)) * L;
    while (j < pts.length - 2 && acc[j + 1] < s) j++;
    const f = acc[j + 1] > acc[j] ? (s - acc[j]) / (acc[j + 1] - acc[j]) : 0, a = pts[j], b = pts[j + 1];
    out.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f });
  }
  return out;
}

const stubWalk = (p) => ({ getPosition: (o = new Vector3()) => (p ? o.set(p.x, p.y, p.z) : o), stop() {}, done: Promise.resolve(), duration: 0, steps: 0 });

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------
export function installSfx(engine, { sync = false } = {}) {
  if (engine.sfx) return engine.sfx;
  const info = { seconds: 0, samples: 0, ms: 0, done: false };
  const B = {}, keys = Object.keys(GEN);
  let mk = null, kicked = false;
  // genera un grupo una sola vez (en el acto si aún no lo hizo el relleno de fondo)
  const need = (k) => {
    if (!B[k]) {
      const t0 = performance.now();
      mk = mk || maker(engine.ctx, info);
      B[k] = GEN[k](mk, engine.sr, Math.min(22050, engine.sr));
      info.ms += performance.now() - t0;
      info.done = keys.every((g) => B[g]);
    }
    return B[k];
  };
  const prefill = () => { const k = keys.find((g) => !B[g]); if (k) { need(k); setTimeout(prefill, 0); } };
  const ready = () => {
    if (!engine.started || !engine.sr) return false;
    if (!kicked) { kicked = true; if (sync) keys.forEach(need); else setTimeout(prefill, 0); }
    return true;
  };
  ready();

  const play = (buf, pos, o) => engine.play(buf, pos || null, o);
  // destino propio: panner (o directo a los buses si no hay posición)
  const dest = (pos, ref, roll) => {
    if (pos) return engine.panner(pos, { ref, roll });
    const g = engine.ctx.createGain();
    g.connect(engine.dry);
    g.connect(engine.revSend);
    return g;
  };
  // fuente -> ganancia -> destino, programada en 'at' (tiempo absoluto del contexto)
  const voice = (buf, to, at, rate, gain, offset = 0, dur) => {
    const c = engine.ctx, s = c.createBufferSource(), g = c.createGain();
    s.buffer = buf;
    s.playbackRate.value = rate;
    g.gain.value = gain;
    s.connect(g).connect(to);
    if (dur !== undefined) s.start(at, offset, dur); else s.start(at, offset);
    s.addEventListener('ended', () => g.disconnect());
    return s;
  };

  function upstairsSteps(points, { interval = 0.72, gain = 0.8, stride = 0.62, lowpass = 380, ref = 2, roll = 1, when = 0, onStep = null } = {}) {
    const path = resample((points || []).filter(Boolean), stride);
    if (!ready() || !path.length) return stubWalk(path[0]);
    const steps = need('steps'), creaks = engine.B && engine.B.creaks;
    const c = engine.ctx, n = path.length, times = new Float64Array(n), P = new Float32Array(n * 3);
    let t = c.currentTime + 0.05 + when;
    for (let i = 0; i < n; i++) { times[i] = t; t += interval * rnd(0.92, 1.08) * (i === n - 2 ? 1.3 : 1); } // se para antes de la última
    for (let i = 0; i < n; i++) { // pie izquierdo / derecho
      const a = path[Math.max(0, i - 1)], b = path[Math.min(n - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, side = (i % 2 ? 1 : -1) * 0.07;
      P[i * 3] = path[i].x - (dz / l) * side; P[i * 3 + 1] = path[i].y; P[i * 3 + 2] = path[i].z + (dx / l) * side;
    }
    const pan = engine.panner(path[0], { ref, roll });
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = lowpass;
    lp.Q.value = 0.8;
    const g = c.createGain();
    g.gain.value = gain;
    lp.connect(g).connect(pan);
    const axes = [pan.positionX, pan.positionY, pan.positionZ], srcs = [];
    let lastSrc = null, lastEnd = 0;
    const add = (s, end) => { srcs.push(s); if (end > lastEnd) { lastEnd = end; lastSrc = s; } };
    const realSteps = engine.samples?.list('step_wood') || []; // pisadas grabadas, si las hay
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) if (i) axes[k].linearRampToValueAtTime(P[i * 3 + k], times[i]); else axes[k].setValueAtTime(P[k], times[0]);
      const rate = rnd(0.86, 1.04), accent = rnd(0.7, 1) * (Math.random() < 0.12 ? 1.3 : 1);
      if (realSteps.length) {
        const m = pick(realSteps);
        add(voice(m.buffer, lp, times[i], rate * 0.85, accent * (m.gain ?? 1) * 1.4, m.s, m.d), times[i] + m.d / (rate * 0.85));
      } else {
        const b = pick(steps);
        add(voice(b, lp, times[i], rate, accent), times[i] + b.duration / rate);
      }
      if (creaks && Math.random() < 0.22) { // la tarima se queja
        const cb = pick(creaks), at = times[i] + rnd(0.05, 0.15), cr = rnd(0.6, 0.85);
        add(voice(cb, lp, at, cr, 0.22), at + cb.duration / cr);
      }
    }
    let finished = false, stopT = Infinity, resolve;
    const done = new Promise((res) => (resolve = res));
    const timers = [];
    const finish = () => {
      if (finished) return;
      finished = true;
      timers.forEach(clearTimeout);
      lp.disconnect(); g.disconnect(); pan.disconnect();
      resolve();
    };
    lastSrc.addEventListener('ended', finish);
    if (onStep) for (let i = 0; i < n; i++) timers.push(setTimeout(() => onStep(i, new Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])), Math.max(0, (times[i] - c.currentTime) * 1000)));
    return {
      steps: n,
      duration: lastEnd - c.currentTime,
      done,
      getPosition(out = new Vector3()) {
        const tt = Math.min(c.currentTime, stopT);
        let i = 0;
        while (i < n - 1 && times[i + 1] <= tt) i++;
        const j = Math.min(n - 1, i + 1), f = j > i && tt > times[i] ? (tt - times[i]) / (times[j] - times[i]) : 0;
        return out.set(P[i * 3] + (P[j * 3] - P[i * 3]) * f, P[i * 3 + 1] + (P[j * 3 + 1] - P[i * 3 + 1]) * f, P[i * 3 + 2] + (P[j * 3 + 2] - P[i * 3 + 2]) * f);
      },
      stop() {
        if (finished || stopT !== Infinity) return;
        const now = c.currentTime;
        stopT = now;
        timers.forEach(clearTimeout);
        g.gain.setTargetAtTime(0, now, 0.04);
        for (const s of srcs) try { s.stop(now + 0.15); } catch (e) { /* ya parada */ }
        setTimeout(finish, 400);
      },
    };
  }

  function chairDrag(pos, { duration = 1.6, muffled = true, gain = 0.7, when = 0 } = {}) {
    if (!ready()) return null;
    const S = need('chair');
    let t = when, left = Math.max(0.3, duration), first = null, prev = null;
    while (left > 0.25) { // trazos enteros (a tirones) hasta cubrir la duración, sin repetir seguidos
      const fit = S.filter((s) => s.duration <= left * 1.1);
      let b = fit.length ? fit[fit.length - 1] : S[0];
      if (b === prev && fit.length > 1) b = fit[fit.length - 2];
      const rate = rnd(0.9, 1.1), d = b.duration / rate;
      const s = play(b, pos, { gain: gain * rnd(0.8, 1) * (muffled ? 1.3 : 1), rate, when: t, lowpass: muffled ? 520 : 0, ref: muffled ? 2 : 1.2, roll: muffled ? 1 : 1.3 });
      first = first || s;
      prev = b;
      t += d + rnd(0.12, 0.4);
      left -= d + 0.25;
    }
    return first;
  }

  function murmur(pos, { duration = 10, gain = 0.35, ref = 0.6, roll = 1.3, when = 0 } = {}) {
    if (!ready()) return { stop() {}, done: Promise.resolve() };
    const M = [need('murmur0'), need('murmur1')], c = engine.ctx, out = dest(pos, ref, roll), g = c.createGain();
    g.connect(out);
    const t0 = c.currentTime + when, tEnd = t0 + Math.max(1, duration);
    g.gain.setValueAtTime(0, c.currentTime);
    g.gain.setTargetAtTime(gain, t0, 0.25);
    if (Number.isFinite(tEnd)) g.gain.setTargetAtTime(0, tEnd - 0.8, 0.18);
    const srcs = new Set();
    let tNext = t0 + rnd(0, 0.3), k = Math.floor(Math.random() * 2), n = 0, timer = 0, alive = true, resolve;
    const done = new Promise((res) => (resolve = res));
    const end = (tau) => {
      if (!alive) return;
      alive = false;
      clearTimeout(timer);
      const now = c.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setTargetAtTime(0, now, tau);
      for (const s of srcs) try { s.stop(now + tau * 5); } catch (e) { /* ya parada */ }
      setTimeout(() => { g.disconnect(); out.disconnect(); resolve(); }, tau * 5000 + 100);
    };
    const pump = () => { // programa frases con 1.5 s de antelación (sirve para duración infinita)
      if (!alive) return;
      const now = c.currentTime;
      if (now >= tEnd) return end(0.05);
      while (tNext < now + 1.5 && (tNext < tEnd - 1 || n === 0)) { // al menos una frase, aunque se corte
        n++;
        const b = M[k++ % M.length], rate = rnd(0.95, 1.05);
        const s = voice(b, g, tNext, rate, rnd(0.75, 1));
        srcs.add(s);
        s.addEventListener('ended', () => srcs.delete(s));
        tNext += b.duration / rate + rnd(0.2, 0.8);
      }
      timer = setTimeout(pump, 400);
    };
    pump();
    return { stop: () => end(0.12), done };
  }

  // un soplo que recorre la polilínea en 'duration' s (el panner se mueve con el reloj del audio)
  function rushBy(points, { duration = 0.75, gain = 0.9, ref = 0.8, roll = 1.3, when = 0 } = {}) {
    if (!ready() || !points?.length) return null;
    const c = engine.ctx, b = need('rush'), out = engine.panner(points[0], { ref, roll });
    const acc = [0];
    for (let i = 1; i < points.length; i++) acc.push(acc[i - 1] + points[i].distanceTo(points[i - 1]));
    const L = acc[acc.length - 1] || 1, t0 = c.currentTime + when;
    for (const [k, axis] of [['x', out.positionX], ['y', out.positionY], ['z', out.positionZ]]) {
      axis.setValueAtTime(points[0][k], t0);
      for (let i = 1; i < points.length; i++) axis.linearRampToValueAtTime(points[i][k], t0 + (acc[i] / L) * duration);
    }
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = b;
    // el momento del pase (al 42 % del sonido) cae cuando el panner llega al punto de en medio
    const tBy = points.length > 2 ? (acc[1] / L) * duration : duration * 0.5;
    src.playbackRate.value = Math.min(1.5, Math.max(0.6, (b.duration * 0.42) / Math.max(0.05, tBy)));
    g.gain.value = gain;
    src.connect(g).connect(out);
    src.start(t0);
    src.onended = () => { g.disconnect(); out.disconnect(); };
    return src;
  }

  // el corazón: latidos sin posición ni reverberación, que van frenando y apagándose
  function heartbeat({ beats = 7, bpm0 = 132, bpm1 = 84, gain = 0.55, when = 0 } = {}) {
    if (!ready()) return null;
    const b = need('heart');
    let t = when, first = null;
    for (let i = 0; i < beats; i++) {
      const u = beats > 1 ? i / (beats - 1) : 0;
      const s = play(b, null, { gain: gain * (1 - 0.6 * u), rate: rnd(0.97, 1.03), when: t, wet: 0 });
      first = first || s;
      t += 60 / (bpm0 + (bpm1 - bpm0) * u);
    }
    return first;
  }

  function drawerFriction(pos, { gain = 0.6, ref = 0.6, roll = 1.4 } = {}) {
    if (!ready()) return { setSpeed() {}, stop() {} };
    const c = engine.ctx, out = dest(pos, ref, roll);
    const src = c.createBufferSource();
    src.buffer = need('drawer').loop;
    src.loop = true;
    src.playbackRate.value = 0.75;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 800;
    lp.Q.value = 0.5;
    const g = c.createGain();
    g.gain.value = 0;
    src.connect(lp).connect(g).connect(out);
    src.start(c.currentTime, Math.random() * src.buffer.duration);
    let alive = true, last = -1;
    return {
      setSpeed(v) { // v en m/s; ~0.45 m/s es un tirón rápido
        if (!alive) return;
        const s = clamp01(Math.abs(v) / 0.45);
        if (Math.abs(s - last) < 0.015) return; // no llenar la línea de tiempo con eventos iguales
        last = s;
        const now = c.currentTime, still = s < 0.03;
        g.gain.setTargetAtTime(still ? 0 : gain * Math.pow(s, 0.6), now, still ? 0.025 : 0.045);
        src.playbackRate.setTargetAtTime(0.72 + 0.6 * s, now, 0.06);
        lp.frequency.setTargetAtTime(650 + 3800 * s * s, now, 0.06);
      },
      stop() {
        if (!alive) return;
        alive = false;
        const now = c.currentTime;
        g.gain.setTargetAtTime(0, now, 0.03);
        src.addEventListener('ended', () => { lp.disconnect(); g.disconnect(); out.disconnect(); });
        src.stop(now + 0.2);
      },
    };
  }

  const sfx = {
    info,
    ready,
    upstairsSteps,
    chairDrag,
    murmur,
    drawerFriction,
    rushBy,
    heartbeat,
    heavyThud: (pos, { muffled = true, gain = 0.9, when = 0 } = {}) => (ready() ? play(need('thud'), pos, { gain: gain * rnd(0.85, 1), rate: rnd(0.88, 1.06), ref: muffled ? 2.2 : 1.5, roll: 1, lowpass: muffled ? 420 : 0, when }) : null),
    doorSlamFar: (pos, { gain = 0.8, when = 0 } = {}) => (ready() ? play(need('slam'), pos, { gain: gain * rnd(0.85, 1), rate: rnd(0.92, 1.06), ref: 4, roll: 1, when }) : null),
    cough: (pos, { gain = 0.5, lowpass = 2800, when = 0 } = {}) => (ready() ? play(need(Math.random() < 0.5 ? 'cough0' : 'cough1'), pos, { gain: gain * rnd(0.85, 1), rate: rnd(0.94, 1.05), ref: 1, roll: 1.2, lowpass, when }) : null),
    doorHandleRattle: (pos, { gain = 0.7, when = 0 } = {}) => (ready() ? play(pick(need('rattle')), pos, { gain: gain * rnd(0.85, 1), rate: rnd(0.95, 1.05), ref: 0.8, roll: 1.3, when }) : null),
    latchClick: (pos, { gain = 0.6, when = 0 } = {}) => (ready() ? play(need('latch'), pos, { gain: gain * rnd(0.85, 1), rate: rnd(0.95, 1.08), ref: 0.5, roll: 1.4, when }) : null),
    chainClick(pos, { gain = 0.6, gap = 0.2, part = 'both', when = 0 } = {}) {
      if (!ready()) return null;
      const C = need('chain'), o = { gain: gain * rnd(0.85, 1), rate: rnd(0.95, 1.06), ref: 0.4, roll: 1.4, when };
      const down = part !== 'up' ? play(C.down, pos, o) : null;
      const up = part !== 'down' ? play(C.up, pos, { ...o, gain: o.gain * 0.8, when: when + (part === 'up' ? 0 : gap) }) : null;
      return down || up;
    },
    drawerThump: (pos, { gain = 0.8, when = 0 } = {}) => (ready() ? play(need('drawer').thump, pos, { gain: gain * rnd(0.85, 1), rate: rnd(0.92, 1.08), ref: 0.7, roll: 1.3, when }) : null),
    bulbSurge: (pos, { gain = 0.6, when = 0 } = {}) => (ready() ? play(need('surge'), pos, { gain, ref: 0.8, roll: 1.3, when }) : null),
    bulbPop: (pos, { gain = 1, when = 0 } = {}) => (ready() ? play(need('bulb').pop, pos, { gain, rate: rnd(0.95, 1.05), ref: 1.5, roll: 1.1, when }) : null),
    bulbDie: (pos, { gain = 0.4, when = 0 } = {}) => (ready() ? play(need('bulb').die, pos, { gain, rate: rnd(0.92, 1.08), ref: 0.6, roll: 1.3, when }) : null),
    glassShatter: (pos, { gain = 0.85, when = 0 } = {}) => (ready() ? play(need('glass').shatter, pos, { gain, rate: rnd(0.92, 1.1), ref: 1.2, roll: 1.2, when }) : null),
    glassTinkle: (pos, intensity = 0.5, { when = 0 } = {}) => (ready() ? play(pick(need('glass').tinkle), pos, { gain: 0.08 + 0.45 * clamp01(intensity), rate: rnd(0.85, 1.2), ref: 0.4, roll: 1.4, when }) : null),
    fizz: (pos, { gain = 0.45, when = 0 } = {}) => (ready() ? play(need('fizz'), pos, { gain, rate: rnd(0.9, 1.1), ref: 0.7, roll: 1.3, when }) : null),
    flameWhoosh: (pos, { gain = 0.5, when = 0 } = {}) => (ready() ? play(need('whoosh'), pos, { gain, rate: rnd(0.9, 1.1), ref: 0.6, roll: 1.4, when }) : null),
    plasterTick: (pos, { gain = 0.25, when = 0 } = {}) => (ready() ? play(pick(need('plaster')), pos, { gain: gain * rnd(0.5, 1), rate: rnd(0.85, 1.2), ref: 0.4, roll: 1.5, when }) : null),
    dustSift: (pos, { gain = 0.12, when = 0 } = {}) => (ready() ? play(need('dust'), pos, { gain, rate: rnd(0.85, 1.1), ref: 0.5, roll: 1.4, when }) : null),
    clockStopTick: (pos, { gain = 0.35, when = 0 } = {}) => (ready() ? play(need('clockStop'), pos, { gain, ref: 0.35, roll: 1.4, when }) : null),
    doorBlow(pos, { gain = 1, when = 0, crack = true } = {}) {
      if (!ready()) return null;
      const b = need('blow');
      if (crack) play(b.crack, pos, { gain: gain * 0.6, rate: rnd(0.96, 1.04), ref: 0.5, roll: 1.2, when: when + 0.006 });
      return play(b.body, pos, { gain, rate: rnd(0.97, 1.03), ref: 1.2, roll: 1, when });
    },
    glassCrack: (pos, { gain = 0.6, when = 0 } = {}) => (ready() ? play(need('blow').crack, pos, { gain, rate: rnd(0.94, 1.06), ref: 0.5, roll: 1.3, when }) : null),
    glassBurst: (pos, { gain = 0.9, when = 0 } = {}) => (ready() ? play(need('burst'), pos, { gain, rate: rnd(0.95, 1.05), ref: 1.2, roll: 1.1, when }) : null),
  };
  Object.defineProperty(sfx, 'buffers', { get: () => B }); // para depurar / reutilizar

  // Tipo de cada efecto para la mezcla (TUNING.sound.mix) y, si hay grabación real de
  // ese tipo (samples.js), se usa en su lugar: [tipo de muestra, ganancia]
  const CAT = {
    upstairsSteps: 'steps', chairDrag: 'chair', murmur: 'murmur', drawerFriction: 'door', heavyThud: 'thud', doorSlamFar: 'slam',
    cough: 'voice', doorHandleRattle: 'rattle', latchClick: 'door', chainClick: 'door', drawerThump: 'door', bulbSurge: 'bulb',
    bulbPop: 'bulb', bulbDie: 'bulb', glassShatter: 'glass', glassTinkle: 'glass', fizz: 'bulb', flameWhoosh: 'player',
    plasterTick: 'ambient', dustSift: 'ambient', clockStopTick: 'clock', doorBlow: 'scare', glassCrack: 'scare', glassBurst: 'scare',
    rushBy: 'wind', heartbeat: 'hurt',
  };
  const REAL = {
    chairDrag: ['chair_drag', 1.1], heavyThud: ['thud', 1.2], doorSlamFar: ['door_slam', 1], cough: ['cough', 1.1],
    doorHandleRattle: ['handle_rattle', 1.2], bulbPop: ['bulb_pop', 1], glassShatter: ['glass_small', 1], flameWhoosh: ['flame', 0.9],
  };
  for (const [name, cat] of Object.entries(CAT)) {
    const f = sfx[name];
    if (typeof f !== 'function') continue;
    sfx[name] = function (...args) {
      const prev = engine.curCat;
      engine.curCat = cat;
      try {
        const r = REAL[name], o = args[1] && typeof args[1] === 'object' ? args[1] : {};
        if (r && args[0]) {
          const s = engine.samples?.play(r[0], args[0], { gain: r[1], when: o.when || 0, ref: 1.2, cat });
          if (s) return s;
        }
        return f.apply(this, args);
      } finally {
        engine.curCat = prev;
      }
    };
  }
  engine.sfx = sfx;
  return sfx;
}
