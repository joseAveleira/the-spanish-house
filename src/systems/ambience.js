// Ambiente: sonidos sueltos y sutiles en distintas zonas de la casa (nunca en bucle).
// Cada poco (TUNING.sound.ambientEvery) suena uno de estos, lejos de ti o en otra
// habitación, y cada uno tiene su propia espera larga para no repetirse:
//   goteo del grifo del baño · el autillo fuera · un perro lejos en el pueblo ·
//   correteo dentro de una pared · una viga que cruje en otra habitación ·
//   una puerta que cede arriba · la contraventana que da un golpecito
// Usa grabaciones reales si las hay (samples.js) y, si no, sonidos sintetizados.
import * as THREE from 'three';
import { TUNING } from '../tuning.js';
import * as L from '../world/layout.js';
import { mulberry32 } from '../lib/noise.js';

const rand = (a, b) => a + Math.random() * (b - a);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// sintetizados de respaldo (se generan la primera vez)
function synth(ctx) {
  const sr = ctx.sampleRate, r = mulberry32(911);
  const mk = (sec, fn) => {
    const b = ctx.createBuffer(1, Math.floor(sr * sec), sr), d = b.getChannelData(0);
    fn(d);
    let p = 0;
    for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i]));
    if (p > 0) for (let i = 0; i < d.length; i++) d[i] /= p;
    return b;
  };
  return {
    // gota: "plic" que sube de tono y un rebote pequeño
    drip: [0, 1, 2].map(() => mk(0.25, (d) => {
      const f0 = 900 + r() * 500;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        d[i] = Math.sin(2 * Math.PI * (f0 + 2600 * Math.min(1, t / 0.012)) * t) * Math.exp(-t / 0.035) + (i < 20 ? (r() * 2 - 1) * 0.3 : 0);
        if (t > 0.08) d[i] += 0.25 * Math.sin(2 * Math.PI * (f0 * 1.7) * t) * Math.exp(-(t - 0.08) / 0.02);
      }
    })),
    // autillo: un silbido suave "tiu" de ~0,2 s
    owl: mk(0.4, (d) => {
      let ph = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, env = t < 0.03 ? t / 0.03 : Math.exp(-(t - 0.03) / 0.09);
        ph += (2 * Math.PI * (1180 - 60 * t + 8 * Math.sin(t * 40))) / sr;
        d[i] = (Math.sin(ph) + 0.08 * Math.sin(2 * ph)) * env;
      }
    }),
    // correteo de patitas dentro de la pared
    scurry: mk(0.7, (d) => {
      let t = 0.01;
      while (t < 0.6) {
        const s = Math.floor(t * sr), a = 0.4 + r() * 0.6;
        for (let i = 0; i < 40 && s + i < d.length; i++) d[s + i] += (r() * 2 - 1) * a * (1 - i / 40);
        t += 0.018 + r() * 0.03;
      }
    }),
  };
}

export class Ambience {
  constructor({ audio, house, player }) {
    this.a = audio;
    this.h = house;
    this.p = player;
    this.t = 0;
    this.next = rand(14, 26);
    this.cool = {};
    this.B = null;
    const outside = [V(6.5, 3.2, -4.5), V(-4.5, 3.5, -6), V(0.4, 3, 9), V(5, 4, 2.5), V(-3, 3.5, -13)];
    const far = [V(40, 6, 25), V(-35, 5, -30), V(30, 5, -45), V(-25, 6, 35)];
    const bath = () => this.h.soundSpots.bathSink;
    this.events = [
      { id: 'drip', w: 3, every: 55, where: () => bath()?.clone().add(V(0, 0.08, 0)), play: (p) => this.one('drip', p, 3, 'drip') },
      { id: 'owl', w: 2.2, every: 140, where: () => outside[Math.floor(Math.random() * outside.length)], play: (p) => this.owl(p) },
      { id: 'dog', w: 1.2, every: 220, where: () => far[Math.floor(Math.random() * far.length)], play: (p) => this.a.samples?.play('dog_far', p, { gain: 0.8, ref: 30, roll: 1, cat: 'ambient' }) },
      { id: 'scurry', w: 1.8, every: 120, where: () => this.wallPoint(), play: (p) => this.one('scurry', p, 0.35, 'scurry') },
      { id: 'beam', w: 3, every: 45, where: () => this.otherRoomPoint(), play: (p) => this.a.creak?.(p, rand(0.25, 0.45)) },
      { id: 'doorUp', w: 1, every: 260, where: () => V(rand(-0.5, 3), 3.4, rand(-8, -2)), play: (p) => this.a.doorCreak?.(p, 0.35) },
      { id: 'shutter', w: 0.8, every: 200, where: () => V(3.7, 1.5, L.BED.z1 + 0.25), play: (p) => (this.a.samples?.play('shutter', p, { gain: 0.6, cat: 'ambient' }) || this.a.thud?.(p, 0.12)) },
    ];
  }

  // grabación si la hay; si no, el sintetizado
  one(kind, pos, gain, synthKey) {
    if (this.a.samples?.play(kind, pos, { gain: gain * 1.3, cat: 'ambient' })) return true;
    if (!this.B) this.B = synth(this.a.ctx);
    const b = this.B[synthKey];
    const buf = Array.isArray(b) ? b[Math.floor(Math.random() * b.length)] : b;
    this.a.play(buf, pos, { gain, rate: rand(0.92, 1.08), ref: 1, cat: 'ambient' });
    return true;
  }

  owl(pos) {
    if (this.a.samples?.play('owl', pos, { gain: 0.9, ref: 6, roll: 1, cat: 'ambient' })) return;
    if (!this.B) this.B = synth(this.a.ctx);
    // el autillo repite su nota cada ~2,5 s, unas pocas veces
    const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) this.a.play(this.B.owl, pos, { gain: 0.2, when: i * rand(2.2, 2.8), ref: 6, roll: 1, cat: 'ambient' });
  }

  // un punto en otra habitación (o al menos a 3 m), a la altura del techo o del suelo
  otherRoomPoint() {
    const head = this.p.head, rooms = [L.ZAGUAN, L.CORR, L.BED, L.BATH];
    for (let k = 0; k < 12; k++) {
      const R = rooms[Math.floor(Math.random() * rooms.length)];
      const x = rand(R.x0 + 0.2, R.x1 - 0.2), z = rand(R.z0 + 0.2, R.z1 - 0.2);
      const y = Math.random() < 0.6 ? (R === L.BED ? L.H_BED : L.H_HALL) - 0.05 : 0.05;
      const d = Math.hypot(x - head.x, z - head.z);
      const here = head.x > R.x0 && head.x < R.x1 && head.z > R.z0 && head.z < R.z1;
      if (d > 3 && (!here || d > 4)) return V(x, y, z);
    }
    return null;
  }

  // dentro de un tabique cercano (pero no pegado a ti)
  wallPoint() {
    const head = this.p.head;
    const walls = [
      [L.CORR.x0 - 0.07, null, L.CORR.z0 + 1, L.CORR.z1 - 0.5], [L.CORR.x1 + 0.07, null, L.CORR.z0 + 1, L.CORR.z1 - 0.5],
      [null, L.BED.z0 - 0.1, L.BED.x0 + 0.5, L.BED.x1 - 0.5], [null, L.BATH.z0 - 0.07, L.BATH.x0 + 0.3, L.BATH.x1 - 0.3],
    ];
    for (let k = 0; k < 10; k++) {
      const w = walls[Math.floor(Math.random() * walls.length)];
      const s = rand(w[2], w[3]), y = Math.random() < 0.5 ? 0.15 : rand(1.8, 2.5);
      const p = w[0] !== null ? V(w[0], y, s) : V(s, y, w[1]);
      const d = p.distanceTo(head);
      if (d > 2 && d < 7) return p;
    }
    return null;
  }

  update(dt) {
    if (!this.a.started) return;
    this.t += dt;
    if (this.t < this.next) return;
    const [a, b] = TUNING.sound.ambientEvery;
    this.next = this.t + rand(a, b);
    const ok = this.events.filter((e) => (this.cool[e.id] ?? 0) <= this.t);
    let sum = 0;
    for (const e of ok) sum += e.w;
    let r = Math.random() * sum;
    for (const e of ok) {
      r -= e.w;
      if (r > 0) continue;
      const pos = e.where();
      if (pos) {
        e.play(pos);
        this.cool[e.id] = this.t + e.every * rand(0.8, 1.4);
      }
      break;
    }
  }
}
