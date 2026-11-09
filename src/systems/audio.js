// Audio (Web Audio): grabaciones reales si están (assets/sounds, ver samples.js) y, si
// no, sonidos sintetizados. Sonido posicional HRTF a través del AudioListener de three.
//
// Mezcla: cada fuente pasa por su "entorno", recalculado mientras suena según dónde
// estés tú: lejos = más reverberación de la casa; en otra habitación, tras una puerta
// cerrada o en el piso de arriba = sordo y más bajo. Así los sucesos suenan en la casa
// y no "en las orejas". El volumen de cada tipo de sonido está en TUNING.sound.mix.
import * as THREE from 'three';
import { mulberry32 } from '../lib/noise.js';
import { TUNING } from '../tuning.js';
import { lineOfSight } from '../world/layout.js';
import { SampleBank } from '../audio/samples.js';

const _src = new THREE.Vector3();

export class AudioEngine {
  constructor(camera) {
    this.listener = new THREE.AudioListener();
    camera.add(this.listener);
    this.ctx = this.listener.context;
    this.started = false;
    this.lastSec = -1;
    this.rnd = mulberry32(1974);
    this.lp = new THREE.Vector3(0, 1.6, -0.5); // posición del oyente (mundo)
    this.live = new Set(); // fuentes sonando (su entorno se actualiza)
    this.curCat = null; // tipo de sonido en curso (lo pone sfx.js)
    this.envT = 0;
    this._e = {};
  }

  mixOf(cat) {
    const M = TUNING.sound.mix;
    return M[cat] ?? M.default ?? 1;
  }

  // Entorno de una fuente: distancia, ¿hay pared/puerta/techo de por medio?
  env(x, y, z, out = this._e) {
    const S = TUNING.sound.space, L = this.lp;
    const d = Math.hypot(x - L.x, y - L.y, z - L.z);
    const above = y > 2.75 || y < -0.1;
    const blocked = above || !lineOfSight(L, _src.set(x, y, z), 0.05);
    out.gain = blocked ? S.occludedGain : 1;
    out.lowpass = blocked ? Math.max(450, S.occludedLowpass - d * 45) : Math.max(4500, 19000 - d * 1300);
    out.wet = Math.min(S.wetMax, S.wetBase + d * S.wetPerM + (blocked ? S.wetOccluded : 0));
    out.dry = 1 - out.wet * 0.6;
    return out;
  }

  applyEnv(s, now) {
    const p = s.p, e = this.env(p.positionX.value, p.positionY.value, p.positionZ.value);
    const t = this.ctx.currentTime, k = s.occ; // k: cuánto le afectan paredes y puertas
    const lp = 19000 + (e.lowpass - 19000) * k, g = 1 + (e.gain - 1) * k;
    if (now) {
      s.f.frequency.value = lp;
      s.dg.gain.value = s.mix * g * e.dry;
      s.wg.gain.value = s.mix * g * e.wet;
    } else {
      s.f.frequency.setTargetAtTime(lp, t, 0.08);
      s.dg.gain.setTargetAtTime(s.mix * g * e.dry, t, 0.08);
      s.wg.gain.setTargetAtTime(s.mix * g * e.wet, t, 0.08);
    }
  }

  async start() {
    try { if (this.ctx.state !== 'running') await this.ctx.resume(); } catch (e) { console.warn(e); }
    if (this.started) return;
    this.started = true;
    this.sr = this.ctx.sampleRate;
    this.setupBus();
    this.makeBuffers();
    this.startAmbience();
    this.samples = new SampleBank(this);
    this.samples.load(); // en segundo plano; mientras tanto, lo sintetizado
  }

  setupBus() {
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.setValueAtTime(0, c.currentTime);
    this.master.gain.linearRampToValueAtTime(0.9, c.currentTime + 3);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    // oídos: tras un disparo en un cuarto cerrado todo se oye sordo un rato (deafen)
    this.ears = c.createBiquadFilter();
    this.ears.type = 'lowpass';
    this.ears.frequency.value = 20000;
    this.ears.Q.value = 0.5;
    this.master.connect(this.ears).connect(comp).connect(this.listener.getInput());
    this.comp = comp;
    this.dry = c.createGain();
    this.dry.connect(this.master);
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.houseImpulse();
    this.revSend = c.createGain();
    this.revSend.gain.value = TUNING.sound.space.reverb;
    this.revSend.connect(this.reverb).connect(this.master);
  }

  // Reverberación de casa vieja (yeso, baldosa, techos altos): primeros rebotes y una
  // cola de ~1,5 s que se oscurece
  houseImpulse() {
    const sr = this.sr, len = Math.floor(sr * 1.6), b = this.ctx.createBuffer(2, len, sr);
    const taps = [[0.007, 0.5], [0.011, 0.42], [0.017, 0.35], [0.023, 0.3], [0.031, 0.24], [0.041, 0.2], [0.053, 0.15], [0.067, 0.11]];
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch), r = mulberry32(77 + ch);
      for (const [t, a] of taps) { const i = Math.floor((t + (r() - 0.5) * 0.004) * sr); d[i] += a * (r() < 0.5 ? -1 : 1); }
      let lp = 0;
      for (let i = Math.floor(0.02 * sr); i < len; i++) {
        const tt = i / sr, env = Math.exp(-tt / 0.22) * Math.min(1, (tt - 0.02) / 0.03);
        lp += ((r() * 2 - 1) - lp) * (0.45 * Math.exp(-tt / 0.5) + 0.04);
        d[i] += lp * env * 0.6;
      }
    }
    return b;
  }

  impulse(seconds, decay) {
    const len = Math.floor(this.sr * seconds);
    const b = this.ctx.createBuffer(2, len, this.sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < this.sr * 0.01 ? i / (this.sr * 0.01) : 1);
    }
    return b;
  }

  buf(seconds, fn) {
    const len = Math.max(1, Math.floor(this.sr * seconds));
    const b = this.ctx.createBuffer(1, len, this.sr);
    const d = b.getChannelData(0);
    fn(d, this.sr, len);
    let peak = 0;
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < len; i++) d[i] /= peak;
    return b;
  }

  // Excita resonadores (senos amortiguados) con un tren de impulsos irregular:
  // así suenan los crujidos de madera (stick-slip).
  creakBuffer(dur, f0, f1, modes, seed) {
    const r = mulberry32(seed);
    return this.buf(dur, (d, sr, len) => {
      const kLen = Math.floor(sr * 0.03);
      const kernel = new Float32Array(kLen);
      for (const [f, a, dec] of modes) for (let i = 0; i < kLen; i++) kernel[i] += a * Math.sin((2 * Math.PI * f * i) / sr) * Math.exp(-i / (sr * dec));
      let t = 0.01;
      while (t < dur - 0.03) {
        const u = t / dur;
        const rate = f0 + (f1 - f0) * (0.5 - 0.5 * Math.cos(Math.PI * u * 1.3)) + (r() - 0.5) * 25;
        const amp = Math.pow(Math.sin(Math.PI * u), 0.6) * (0.5 + 0.5 * r());
        const s = Math.floor(t * sr);
        for (let i = 0; i < kLen && s + i < len; i++) d[s + i] += kernel[i] * amp;
        t += 1 / Math.max(20, rate);
      }
    });
  }

  makeBuffers() {
    const r = this.rnd;
    const B = {};
    B.noise = this.buf(3, (d) => { for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; });
    B.brown = this.buf(4, (d) => { let l = 0; for (let i = 0; i < d.length; i++) { l = (l + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l; } });
    const click = (freqs, dur, noiseAmt) => this.buf(dur, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        let v = 0;
        for (const [f, a, k] of freqs) v += a * Math.sin(2 * Math.PI * f * t) * Math.exp(-t * k);
        v += noiseAmt * (Math.random() * 2 - 1) * Math.exp(-t * 900);
        d[i] = v;
      }
    });
    B.tick = click([[3150, 1, 260], [5200, 0.6, 400], [7600, 0.3, 600]], 0.05, 0.7);
    B.tock = click([[2050, 1, 220], [3300, 0.6, 330], [900, 0.25, 120]], 0.06, 0.5);
    // despertador de cuerda: tic-tac metálico y seco; las campanas de arriba vibran un poco
    B.alarmTic = click([[3400, 1, 250], [5600, 0.6, 400], [8200, 0.35, 650], [2150, 0.14, 28], [2900, 0.1, 40], [900, 0.16, 120]], 0.12, 0.6);
    B.alarmTac = click([[3050, 1, 240], [5100, 0.55, 380], [7500, 0.3, 600], [2150, 0.12, 28], [2900, 0.08, 40], [820, 0.2, 110]], 0.12, 0.5);
    // reloj de pie: el áncora da un "toc" de madera que resuena en la caja
    B.clockTick = click([[2200, 0.8, 180], [3600, 0.4, 260], [1250, 0.5, 70], [420, 0.6, 25], [260, 0.45, 18]], 0.35, 0.4);
    B.clockTock = click([[1900, 0.8, 170], [3100, 0.4, 250], [1100, 0.5, 65], [380, 0.65, 22], [235, 0.5, 16]], 0.35, 0.35);
    // soplido: "pff" de los labios, aire que silba un poco y la llama que aletea al morir
    B.breath = this.buf(0.75, (d, sr) => {
      let lp = 0, hp = 0, prev = 0;
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        const env = (t < 0.025 ? t / 0.025 : 1) * (t < 0.12 ? 1 : Math.exp(-(t - 0.12) / 0.17));
        const n = Math.random() * 2 - 1;
        lp += (n - lp) * 0.35; // ~2.6 kHz
        hp = lp - prev * 0.985; // quita lo grave
        prev = lp;
        const flutter = t > 0.12 && t < 0.4 ? 1 + 0.35 * Math.sin(2 * Math.PI * 24 * t) : 1;
        const puff = Math.sin(2 * Math.PI * 160 * t) * Math.exp(-t / 0.025) * 0.45;
        d[k] = hp * env * flutter * 0.9 + puff;
      }
    });
    B.creaks = [0, 1, 2, 3].map((i) => this.creakBuffer(0.6 + r() * 0.9, 50 + r() * 50, 120 + r() * 120, [[420 + r() * 200, 1, 0.006], [910 + r() * 300, 0.6, 0.004], [1750 + r() * 400, 0.3, 0.003]], 100 + i));
    B.doorCreak = this.creakBuffer(1.6, 140, 330, [[650, 1, 0.006], [1300, 0.7, 0.005], [2400, 0.35, 0.003]], 777);
    B.stepWood = [0, 1, 2, 3].map((i) => this.buf(0.32, (d, sr) => {
      const f = 75 + r() * 30;
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        d[k] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 28) * 0.9 + (Math.random() * 2 - 1) * Math.exp(-t * 160) * 0.35;
      }
      if (i % 2 === 0) {
        const c = this.creakBuffer(0.25, 60, 110, [[480, 1, 0.005], [1000, 0.5, 0.004]], 300 + i).getChannelData(0);
        const o = Math.floor(0.05 * sr);
        for (let k = 0; k < c.length && o + k < d.length; k++) d[o + k] += c[k] * 0.35;
      }
    }));
    B.stepTile = [0, 1, 2].map(() => this.buf(0.2, (d, sr) => {
      const f = 110 + r() * 40;
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        d[k] = Math.sin(2 * Math.PI * f * t) * Math.exp(-t * 45) * 0.7 + (Math.random() * 2 - 1) * Math.exp(-t * 260) * 0.6;
      }
    }));
    B.knock = this.buf(0.35, (d, sr) => {
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        d[k] = Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 32) + 0.6 * Math.sin(2 * Math.PI * 330 * t) * Math.exp(-t * 45) + (Math.random() * 2 - 1) * Math.exp(-t * 350) * 0.8;
      }
    });
    const bell = (f0, dur, partials) => this.buf(dur, (d, sr) => {
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        let v = 0;
        for (const [ratio, a, decay] of partials) v += a * Math.sin(2 * Math.PI * f0 * ratio * t + ratio) * Math.exp(-t / decay);
        v += (Math.random() * 2 - 1) * Math.exp(-t * 80) * 0.2;
        d[k] = v * Math.min(1, t * 400);
      }
    });
    B.bell = bell(196, 7, [[0.5, 0.9, 3.5], [1, 0.8, 2.6], [1.19, 0.55, 2.0], [1.5, 0.35, 1.6], [2, 0.45, 1.3], [2.52, 0.2, 0.9], [3.0, 0.15, 0.7], [4.1, 0.08, 0.5]]);
    B.gong = bell(98, 8, [[0.5, 1, 4.5], [1, 0.9, 3.2], [1.2, 0.5, 2.4], [1.5, 0.35, 2], [2, 0.4, 1.5], [2.66, 0.2, 1.0], [3.3, 0.12, 0.8]]);
    B.blow = this.buf(0.45, (d, sr) => {
      let l = 0;
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        l = l * 0.85 + (Math.random() * 2 - 1) * 0.15;
        d[k] = l * Math.sin(Math.PI * Math.min(1, t / 0.45)) * (1 - t / 0.45);
      }
    });
    B.match = this.buf(0.7, (d, sr) => {
      for (let k = 0; k < d.length; k++) {
        const t = k / sr;
        const crackle = Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2 : 0;
        d[k] = ((Math.random() * 2 - 1) * Math.exp(-t * 9) * 0.6 + crackle * Math.exp(-t * 4)) * Math.min(1, t * 200);
      }
    });
    B.thud = this.buf(0.5, (d, sr) => {
      for (let k = 0; k < d.length; k++) { const t = k / sr; d[k] = Math.sin(2 * Math.PI * (55 - t * 30) * t) * Math.exp(-t * 9) + (Math.random() * 2 - 1) * Math.exp(-t * 120) * 0.3; }
    });
    this.B = B;
  }

  // Fuente posicional: panner HRTF → filtro de entorno → seco / reverberación. Devuelve
  // el PannerNode (se puede mover con positionX/Y/Z); al desconectarlo se limpia todo.
  panner(pos, { ref = 1, roll = 1.2, max = 60, cat = this.curCat } = {}) {
    const c = this.ctx, p = c.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = ref;
    p.rolloffFactor = roll;
    p.maxDistance = max;
    p.positionX.value = pos.x;
    p.positionY.value = pos.y;
    p.positionZ.value = pos.z;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 0.5;
    const dg = c.createGain(), wg = c.createGain();
    p.connect(f);
    f.connect(dg).connect(this.dry);
    f.connect(wg).connect(this.revSend);
    const s = { p, f, dg, wg, mix: this.mixOf(cat), occ: TUNING.sound.occlusion[cat] ?? 1 };
    this.applyEnv(s, true);
    this.live.add(s);
    const disc = p.disconnect.bind(p);
    p.disconnect = (...a) => { disc(...a); f.disconnect(); dg.disconnect(); wg.disconnect(); this.live.delete(s); };
    return p;
  }

  play(buffer, pos, { gain = 1, rate = 1, ref = 1, roll = 1.2, when = 0, lowpass = 0, highpass = 0, wet = 1, cat = this.curCat, offset = 0, duration, fade = 0 } = {}) {
    if (!this.started) return null;
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = c.createGain();
    // sin posición (tu propia voz, el corazón), la mezcla del tipo va aquí; con posición, en el panner
    if (!pos) gain *= this.mixOf(cat);
    g.gain.value = gain;
    let node = src;
    for (const [type, f0] of [['lowpass', lowpass], ['highpass', highpass]]) {
      if (!f0) continue;
      const f = c.createBiquadFilter();
      f.type = type;
      f.frequency.value = f0;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    if (fade > 0) { // fundidos mínimos en los cortes (sin chasquidos)
      const t0 = c.currentTime + when, len = (duration ?? buffer.duration - offset) / rate;
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(gain, t0 + fade);
      g.gain.setValueAtTime(gain, Math.max(t0 + fade, t0 + len - fade * 2));
      g.gain.linearRampToValueAtTime(0, t0 + len);
    }
    let pan = null;
    if (pos) {
      pan = this.panner(pos, { ref, roll, cat });
      g.connect(pan);
    } else {
      g.connect(this.dry);
      if (wet) g.connect(this.revSend);
    }
    if (duration !== undefined) src.start(c.currentTime + when, offset, duration);
    else src.start(c.currentTime + when, offset);
    src.onended = () => { g.disconnect(); if (pan) pan.disconnect(); };
    return src;
  }

  loop(buffer, dest, { gain = 1, rate = 1 } = {}) {
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = rate;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(g).connect(dest);
    src.start();
    return { src, g };
  }

  // Sin sonidos de fondo en bucle: la casa está en silencio. El viento llega en
  // ráfagas sueltas, lejanas, desde fuera (ver windGust), y el resto son sucesos.
  startAmbience() {
    this.buzzPan = null;
    this.ticking = true; // despertador del dormitorio
    this.clockOn = true; // reloj de pie del zaguán
    this.clocks = { alarm: { next: 0, n: 0, pan: null }, big: { next: 0, n: 0, pan: null } };
    this.prevGust = 0;
    this.gustCool = 0;
  }

  // Tic-tac programado con el reloj del audio (sin deriva): siempre un poco por delante
  scheduleClock(c, pos, now, period, bufA, bufB, gain, ref, roll) {
    if (!c.pan) c.pan = this.panner(pos, { ref, roll, cat: 'clock' });
    if (c.next < now) c.next = now + 0.05; // tras una pausa, sin ráfaga de tics atrasados
    while (c.next < now + 0.2) {
      const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), a = (c.n++ & 1) === 0;
      s.buffer = a ? bufA : bufB;
      s.playbackRate.value = 0.99 + Math.random() * 0.02;
      g.gain.value = gain * (a ? 1 : 0.85) * (0.95 + Math.random() * 0.1);
      s.connect(g).connect(c.pan);
      s.start(c.next);
      s.onended = () => g.disconnect();
      c.next += period;
    }
  }

  // Una ráfaga de viento fuera de la casa (no es un bucle: suena y se va)
  windGust(strength = 1) {
    if (!this.started) return;
    const c = this.ctx, now = c.currentTime;
    const dur = 3.5 + Math.random() * 3;
    const spots = [
      new THREE.Vector3(3.7, 1.8, -0.9), // fuera de la ventana del dormitorio
      new THREE.Vector3(0.2, 1.6, 1.4), // calle, tras el portón
      new THREE.Vector3(0.2, 1.6, -13.4), // patio, tras la cocina
    ];
    const pos = spots[Math.floor(Math.random() * spots.length)];
    if (this.samples?.play('wind_gust', pos, { gain: 0.5 + 0.4 * Math.min(1, strength), ref: 2.5, roll: 1, cat: 'wind' })) return;
    const src = c.createBufferSource();
    src.buffer = this.B.noise;
    src.loop = true;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = 4 + Math.random() * 3;
    const f0 = 260 + Math.random() * 120, f1 = f0 + 300 + 450 * strength;
    bp.frequency.setValueAtTime(f0, now);
    bp.frequency.linearRampToValueAtTime(f1, now + dur * 0.4);
    bp.frequency.linearRampToValueAtTime(f0 * 0.9, now + dur);
    const g = c.createGain();
    const peak = 0.035 + 0.05 * Math.min(1, strength); // lejana, fuera de la casa
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * 0.35);
    g.gain.linearRampToValueAtTime(peak * 0.55, now + dur * 0.6);
    g.gain.linearRampToValueAtTime(0, now + dur);
    const pan = this.panner(pos, { ref: 2.5, roll: 1, cat: 'wind' });
    src.connect(bp).connect(g).connect(pan);
    src.start(now, Math.random() * 2);
    src.stop(now + dur + 0.1);
    src.onended = () => { g.disconnect(); pan.disconnect(); };
    // si la ráfaga es fuerte, silba un poco por la cerradura del portón
    if (strength > 0.8) {
      const s2 = c.createBufferSource();
      s2.buffer = this.B.noise;
      s2.loop = true;
      const kb = c.createBiquadFilter();
      kb.type = 'bandpass';
      kb.Q.value = 14;
      kb.frequency.setValueAtTime(1300, now);
      kb.frequency.linearRampToValueAtTime(1800, now + dur * 0.5);
      const kg = c.createGain();
      kg.gain.setValueAtTime(0, now);
      kg.gain.linearRampToValueAtTime(0.03, now + dur * 0.45);
      kg.gain.linearRampToValueAtTime(0, now + dur);
      const kp = this.panner(new THREE.Vector3(-0.36, 0.95, 0.32), { ref: 0.3, roll: 1.6, cat: 'wind' });
      s2.connect(kb).connect(kg).connect(kp);
      s2.start(now, Math.random() * 2);
      s2.stop(now + dur + 0.1);
      s2.onended = () => { kg.disconnect(); kp.disconnect(); };
    }
  }

  // el despertador deja de sonar (un último tic irregular y silencio)
  stopTicking(pos) {
    if (!this.ticking) return;
    this.ticking = false;
    this.sfx?.clockStopTick?.(pos);
  }

  // el reloj de pie se para: un último "toc" flojo y el péndulo que se detiene
  stopBigClock(pos) {
    if (!this.clockOn) return;
    this.clockOn = false;
    if (!this.started) return;
    this.play(this.B.clockTock, pos, { gain: TUNING.sound.clockGain * 0.5, rate: 0.93, ref: 1, roll: 1.1, when: 0.9, cat: 'clock' });
    this.play(this.B.thud, pos, { gain: 0.08, rate: 1.8, ref: 1, when: 1.5, lowpass: 900, cat: 'clock' });
  }

  // soplido (tu vela, o la de la mesilla cuando "alguien" la apaga)
  // Un estampido en un cuarto cerrado: lo demás se oye sordo y lejano y vuelve poco a poco, y
  // queda un pitido agudo en los oídos que se apaga despacio (no pasa por el filtro: está dentro)
  deafen({ depth = 1, seconds = 5, ring = 0.05 } = {}) {
    if (!this.started) return;
    const c = this.ctx, t = c.currentTime, f = this.ears.frequency;
    const d = 0.1; // (el estampido pasa entero; una décima después se cierran los oídos)
    f.cancelScheduledValues(t);
    f.setValueAtTime(20000, t);
    f.setTargetAtTime(Math.max(380, 2600 - 2200 * depth), t + d, 0.03);
    f.setTargetAtTime(20000, t + d + seconds * 0.25, seconds * 0.3);
    const m = this.master.gain;
    m.cancelScheduledValues(t);
    m.setValueAtTime(m.value, t);
    m.setValueAtTime(m.value, t + d);
    m.linearRampToValueAtTime(0.9 * (1 - 0.45 * depth), t + d + 0.03);
    m.setTargetAtTime(0.9, t + d + seconds * 0.2, seconds * 0.25);
    if (ring <= 0) return;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(ring * depth, t + 0.12);
    g.gain.setTargetAtTime(0, t + 0.6, seconds * 0.32);
    g.connect(this.comp);
    for (const [hz, k] of [[3950, 1], [4010, 0.6], [7900, 0.12]]) { // dos tonos muy juntos: late
      const o = c.createOscillator(), og = c.createGain();
      o.frequency.value = hz * (0.98 + this.rnd() * 0.04);
      og.gain.value = k;
      o.connect(og).connect(g);
      o.start(t);
      o.stop(t + seconds * 2.2);
    }
  }

  blowOut(pos, gain = TUNING.sound.blowGain, cat = 'player') {
    if (!this.started) return;
    if (this.samples?.play('blow', pos, { gain: gain * 1.4, cat, ref: 0.5, roll: 1.3 })) return;
    this.play(this.B.breath, pos, { gain, rate: 0.94 + Math.random() * 0.12, ref: 0.5, roll: 1.3, cat });
  }

  // Zumbido de 50 Hz de la bombilla que esté encendida (la red española es de 50 Hz)
  setBuzz(pos, level, flicker = 0, surge = false) {
    if (!this.started) return;
    const c = this.ctx, now = c.currentTime;
    if (!this.buzzPan) {
      this.buzzPan = this.panner(pos || new THREE.Vector3(0, 2.2, -1.2), { ref: 0.5, roll: 1.4, cat: 'bulb' });
      this.buzzOsc = c.createOscillator();
      this.buzzOsc.type = 'sawtooth';
      this.buzzOsc.frequency.value = 50;
      this.buzzBP = c.createBiquadFilter();
      this.buzzBP.type = 'bandpass';
      this.buzzBP.frequency.value = 200;
      this.buzzBP.Q.value = 1.2;
      this.buzzGain = c.createGain();
      this.buzzGain.gain.value = 0;
      this.buzzOsc.connect(this.buzzBP).connect(this.buzzGain).connect(this.buzzPan);
      this.buzzOsc.start();
      this.buzzAt = null;
    }
    if (pos && (!this.buzzAt || this.buzzAt.distanceToSquared(pos) > 0.01)) {
      this.buzzAt = (this.buzzAt || new THREE.Vector3()).copy(pos);
      this.buzzPan.positionX.setValueAtTime(pos.x, now);
      this.buzzPan.positionY.setValueAtTime(pos.y, now);
      this.buzzPan.positionZ.setValueAtTime(pos.z, now);
    }
    const g = level > 0.05 ? 0.012 + flicker * 0.04 + (surge ? 0.12 * Math.min(1, level / 6) : 0) : 0;
    this.buzzGain.gain.setTargetAtTime(g, now, 0.02);
    this.buzzBP.frequency.setTargetAtTime(surge ? 200 + level * 120 : 200, now, 0.05);
  }

  update(dt, t, house, player) {
    if (!this.started) return;
    const c = this.ctx;
    const now = c.currentTime;
    // dónde estás y el entorno de lo que suena (cada 0,15 s)
    this.listener.getWorldPosition(this.lp);
    this.envT -= dt;
    if (this.envT <= 0) {
      this.envT = 0.15;
      for (const s of this.live) this.applyEnv(s, false);
    }
    // ráfaga suelta cuando sube el viento (coincide con el temblor de las velas)
    const g = house.state.gust;
    this.gustCool -= dt;
    if (g > 0.55 && this.prevGust <= 0.55 && this.gustCool <= 0 && !(house?.state?.quiet > 0)) { // (en mitad de un susto, no)
      this.windGust(Math.min(1.3, g));
      const [a, b] = TUNING.events.gustEvery;
      this.gustCool = a + Math.random() * (b - a); // raras: el silencio pesa más
    }
    this.prevGust = g;

    // relojes (se paran en momentos de la historia: director.js)
    const S = TUNING.sound, spots = house.soundSpots;
    const al = this.samples?.slices('alarm_tick'), cl = this.samples?.slices('clock_tick'); // tics grabados, si los hay
    if (this.ticking && spots.alarm) this.scheduleClock(this.clocks.alarm, spots.alarm, now, 1 / S.alarmRate, al?.[0] || this.B.alarmTic, al?.[1] || al?.[0] || this.B.alarmTac, S.alarmGain, 0.5, 1.3);
    if (this.clockOn && spots.clock) this.scheduleClock(this.clocks.big, spots.clock, now, 1, cl?.[0] || this.B.clockTick, cl?.[1] || cl?.[0] || this.B.clockTock, S.clockGain, 1, 1.1);
  }

  // ---- efectos que piden otros sistemas ----
  footstep(type, head) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    const B = this.B, S = TUNING.sound;
    const list = type === 'wood' ? B.stepWood : B.stepTile;
    const b = list[Math.floor(Math.random() * list.length)];
    const pos = new THREE.Vector3(head.x, 0.05, head.z);
    const gain = (type === 'wood' ? S.footstepWood : S.footstepTile) * (0.85 + Math.random() * 0.3);
    if (this.samples?.play(type === 'wood' ? 'step_wood' : 'step_tile', pos, { gain: gain * 1.6, ref: 1.2, lowpass: S.footstepLowpass, cat: 'player' })) return;
    this.play(b, pos, { gain, rate: 0.9 + Math.random() * 0.2, ref: 1.2, lowpass: S.footstepLowpass, cat: 'player' });
  }

  creak(pos, gain = 0.5) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    const b = this.B.creaks[Math.floor(Math.random() * this.B.creaks.length)];
    if (this.samples?.play('creak', pos, { gain: gain * 1.5, ref: 1.5, cat: 'creak' })) return;
    this.play(b, pos, { gain, rate: 0.75 + Math.random() * 0.5, ref: 1.5, cat: 'creak' });
  }

  knocks(pos, n = 3) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    if (this.samples?.play('knock', pos, { gain: 1.2, ref: 1.5, cat: 'knock' })) return;
    for (let i = 0; i < n; i++) this.play(this.B.knock, pos, { gain: 0.9, rate: 0.95 + Math.random() * 0.1, when: i * 0.48 + Math.random() * 0.05, ref: 1.5, cat: 'knock' });
  }

  bells(n = 3) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    // toque de difuntos: lento, lejano, por la ventana
    const pos = new THREE.Vector3(30, 18, 45);
    if (this.samples?.play('bells', pos, { gain: 1.2, ref: 40, roll: 1, lowpass: 2500, cat: 'bells' })) return;
    for (let i = 0; i < n; i++) this.play(this.B.bell, pos, { gain: 0.9, when: i * 5.2, ref: 40, roll: 1, lowpass: 1800, cat: 'bells' });
  }

  gong(pos) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    if (this.samples?.play('clock_chime', pos, { gain: 1.1, ref: 2.5, cat: 'clock' })) return;
    this.play(this.B.gong, pos, { gain: 0.9, ref: 2.5, lowpass: 2500, cat: 'clock' });
  }

  candle(on, head) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    if (on) {
      const mp = head ? new THREE.Vector3(head.x, head.y - 0.3, head.z) : null;
      if (!this.samples?.play('match', mp, { gain: 0.6, ref: 0.6, cat: 'player' })) this.play(this.B.match, mp, { gain: 0.35, ref: 0.6, cat: 'player' });
    }
    else this.blowOut(head ? new THREE.Vector3(head.x, head.y - 0.1, head.z) : null); // la soplas tú
  }

  doorCreak(pos, gain = 0.4) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    if (this.samples?.play('door_creak', pos, { gain: gain * 1.5, ref: 1.2, cat: 'door' })) return;
    this.play(this.B.doorCreak, pos, { gain, rate: 0.85 + Math.random() * 0.3, ref: 1.2, cat: 'door' });
  }

  // la mano que golpea algo: nudillos en madera, golpe sordo en el yeso, tintineo en la loza
  tap(pos, speed = 1, kind = 'wall') {
    if (!this.started) return;
    const g = Math.min(1, speed / 1.6), p = pos.clone();
    if (kind === 'wood') this.play(this.B.knock, p, { gain: 0.12 + 0.45 * g, rate: 0.92 + Math.random() * 0.18, ref: 0.6, cat: 'player' });
    else if (kind === 'porcelain') this.sfx?.latchClick?.(p, { gain: 0.15 + 0.35 * g });
    else this.play(this.B.thud, p, { gain: 0.06 + 0.25 * g, rate: 1.7 + Math.random() * 0.4, ref: 0.6, lowpass: 1500, cat: 'player' });
  }

  thud(pos, gain = 0.6) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    if (this.samples?.play('thud', pos, { gain: gain * 1.4, ref: 2, cat: 'thud' })) return;
    this.play(this.B.thud, pos, { gain, ref: 2, cat: 'thud' });
  }

  steps(pos, n = 4, interval = 0.62, gain = 0.4) {
    if (!this.started) return; // antes de arrancar el audio no hay buffers
    for (let i = 0; i < n; i++) {
      const b = this.B.stepWood[i % this.B.stepWood.length];
      if (this.samples?.play('step_wood', pos, { gain: gain * 1.5, when: i * interval, ref: 1.2, lowpass: 900, cat: 'steps' })) continue;
      this.play(b, pos, { gain, when: i * interval, rate: 0.8 + Math.random() * 0.1, ref: 1.2, lowpass: 900, cat: 'steps' });
    }
  }
}
