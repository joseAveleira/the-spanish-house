// Grabaciones reales (Freesound, CC0/CC-BY: ver public/assets/sounds/CREDITS.md).
// public/assets/sounds/manifest.json = [{ id, kind, file, start, end, gain, slices }].
// Se decodifican en segundo plano al arrancar el audio y, si hay alguna de un tipo,
// sustituye al sonido sintetizado (que queda de respaldo).
//
//   bank.play(kind, pos, { gain, rate, when, lowpass, ref, roll, cat, id })  -> fuente o null
//       (id: una grabación concreta de ese tipo, en vez de una al azar)
//   bank.list(kind)  ·  bank.slices(kind) (tics sueltos cortados de una grabación)
import { TUNING } from '../tuning.js';

// tipos que se tocan de uno en uno: de una grabación con varios, uno al azar
const SINGLE = new Set(['mouse_squeak', 'cough', 'claw_scratch', 'metal_ceramic', 'handle_rattle', 'thud', 'shutter', 'drip', 'step_street', 'crawl_drag', 'bone_crack', 'nails_brick']);
const RATE = { cough_3: 0.85 }; // tos joven: más lenta suena más vieja

// Pico de nivel (dB) en ventanas de ~46 ms, que es lo que el oído nota de un golpe o un
// crujido (una muestra de cada dos: basta y no pesa al cargar)
function peakDb(buf, s = 0, d = buf.duration) {
  const sr = buf.sampleRate, n = buf.numberOfChannels;
  const i0 = Math.max(0, Math.floor(s * sr)), i1 = Math.min(buf.length, Math.ceil((s + d) * sr));
  const W = Math.max(16, Math.min(i1 - i0, Math.round(sr * 0.046)));
  const chs = [];
  for (let c = 0; c < n; c++) chs.push(buf.getChannelData(c));
  let best = 0;
  for (let i = i0; i + W <= i1; i += W) {
    let e = 0;
    for (let c = 0; c < n; c++) { const x = chs[c]; for (let k = i; k < i + W; k += 2) e += x[k] * x[k]; }
    if (e > best) best = e;
  }
  return 10 * Math.log10((2 * best) / (W * n) + 1e-12);
}

export class SampleBank {
  constructor(engine, base = 'assets/sounds/') {
    this.e = engine;
    this.base = base;
    this.byKind = {};
    this.last = {};
    this.loaded = false;
  }

  async load() {
    let list = [];
    try {
      const r = await fetch(this.base + 'manifest.json');
      if (!r.ok) return;
      list = await r.json();
    } catch (e) { return; }
    for (const m of list) if (m && m.kind && m.file) (this.byKind[m.kind] ||= []).push({ ...m, buffer: null });
    // de uno en uno, cediendo el hilo entre medias (no congela ningún fotograma)
    for (const arr of Object.values(this.byKind)) {
      for (const m of arr) {
        await this.decode(m);
        await new Promise((res) => setTimeout(res, 0));
      }
    }
    this.normalize();
    this.loaded = true;
  }

  // Dentro de un tipo, cada grabación (o cada trozo, en los que se tocan de uno en uno)
  // se iguala al nivel mediano del tipo: la mezcla media no cambia (sampleTrim sigue
  // valiendo) y ya no hay una tos que apenas se oye y otra que da un susto
  normalize() {
    const db = (g) => 20 * Math.log10(Math.max(1e-6, g ?? 1));
    for (const [kind, arr] of Object.entries(this.byKind)) {
      const units = [];
      for (const m of arr) {
        if (!m.buffer) continue;
        if (SINGLE.has(kind) && m.sliceBufs?.length) m.sliceLvl = m.sliceBufs.map((b) => { const v = peakDb(b) + db(m.gain); units.push(v); return v; });
        m.lvl = peakDb(m.buffer, m.s, m.d) + db(m.gain);
        if (!(SINGLE.has(kind) && m.sliceBufs?.length)) units.push(m.lvl);
      }
      if (units.length < 2) continue;
      const sorted = units.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1];
      const k = (v) => Math.pow(10, Math.max(-12, Math.min(12, med - v)) / 20); // ±12 dB como mucho
      for (const m of arr) {
        if (m.lvl != null) m.norm = k(m.lvl);
        if (m.sliceLvl) m.sliceNorm = m.sliceLvl.map(k);
      }
    }
  }

  async decode(m) {
    if (m.buffer || m.failed) return;
    try {
      const r = await fetch(this.base + m.file);
      const buf = await this.e.ctx.decodeAudioData(await r.arrayBuffer());
      const dur = buf.duration;
      m.s = Math.min(Math.max(0, m.start ?? 0), Math.max(0, dur - 0.02));
      m.d = Math.max(0.02, Math.min(m.end ?? dur, dur) - m.s);
      if (Array.isArray(m.slices) && m.slices.length) m.sliceBufs = m.slices.map(([a, b]) => this.cut(buf, a, b)).filter(Boolean);
      m.buffer = buf;
    } catch (e) {
      m.failed = true;
    }
  }

  // copia un trozo [a, b] s con fundidos mínimos (para tics sueltos)
  cut(buf, a, b) {
    const sr = buf.sampleRate, i0 = Math.max(0, Math.floor(a * sr)), i1 = Math.min(buf.length, Math.floor(b * sr));
    if (i1 - i0 < 32) return null;
    const out = this.e.ctx.createBuffer(buf.numberOfChannels, i1 - i0, sr), f = Math.min(64, (i1 - i0) >> 3);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const src = buf.getChannelData(ch), dst = out.getChannelData(ch);
      for (let i = 0; i < dst.length; i++) dst[i] = src[i0 + i];
      for (let i = 0; i < f; i++) { dst[i] *= i / f; dst[dst.length - 1 - i] *= i / f; }
    }
    return out;
  }

  list(kind) { return (this.byKind[kind] || []).filter((m) => m.buffer); }
  has(kind) { return this.list(kind).length > 0; }

  // al azar, sin repetir la última de ese tipo
  pick(kind) {
    const L = this.list(kind);
    if (!L.length) return null;
    let i = Math.floor(Math.random() * L.length);
    if (L.length > 1 && L[i].id === this.last[kind]) i = (i + 1) % L.length;
    this.last[kind] = L[i].id;
    return L[i];
  }

  play(kind, pos, { gain = 1, rate = 1, when = 0, lowpass = 0, ref = 1, roll = 1.2, cat, id = null } = {}) {
    if (!this.e.started) return null;
    const m = id ? this.list(kind).find((x) => x.id === id) : this.pick(kind);
    if (!m) return null;
    const trim = TUNING.sound.sampleTrim?.[kind] ?? 1;
    const o = {
      gain: gain * (m.gain ?? 1) * trim, rate: rate * (RATE[m.id] ?? 1) * (0.96 + Math.random() * 0.08), when, lowpass, highpass: m.hp || 0, ref, roll, cat, fade: 0.005,
    };
    if (SINGLE.has(kind) && m.sliceBufs?.length) { // un suceso suelto de la grabación
      const i = Math.floor(Math.random() * m.sliceBufs.length);
      return this.e.play(m.sliceBufs[i], pos, { ...o, gain: o.gain * (m.sliceNorm?.[i] ?? 1) });
    }
    return this.e.play(m.buffer, pos, { ...o, gain: o.gain * (m.norm ?? 1), offset: m.s, duration: m.d });
  }

  slices(kind) {
    const m = this.list(kind).find((x) => x.sliceBufs?.length);
    return m ? m.sliceBufs : null;
  }
}
