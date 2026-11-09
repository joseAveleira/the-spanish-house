// Zonas y secuencias: sucesos atmosféricos que dependen de dónde está el jugador,
// de hacia dónde mira o de eventos del bus (en lugar de sustos aleatorios en bucle).
// Cada secuencia es una función async cuyas esperas avanzan solo con update().
//
// Conexión (main.js):
//   import { Zones } from './systems/zones.js';
//   import { bus } from './core/bus.js';
//   const zones = new Zones({ audio, fx, bus, house, player });
//   // en loop(), solo mientras se juega: si no se llama, nada avanza (pausa segura)
//   if (playing && !CFG.noEvents) zones.update(dt, t);
//   // nueva partida: zones.reset() · desmontar: zones.dispose()
//   // consola: zones.debug = true · zones.trigger('cough-kitchen') · zones.status()
//
// Secuencia: { id, once, cooldown, chance, ambient, on, when(ctx, s), run: async (ctx, api) }
//   once      una sola vez por partida     cooldown  s, [min, max] o fn(); cuenta desde el final
//   chance    probabilidad (o fn(s)) al cumplirse when()      ambient  no cuenta en `busy`
//   on        evento(s) del bus: when() solo se evalúa cuando llega uno (s.event = datos)
// s (estado para when): t, dt, head, player, zone, room, space, busy, event, seq.runs,
//   in(z), entered(z), left(z), timeIn(z), dist(p) en planta, looking(p, grados),
//   hold(clave, cond) -> segundos seguidos cumpliendo cond (ponlo antes de && / ||)
// api (para run): t, state, event, wait(s), waitTill(t), waitUntil(pred, max), waitFor(promesa|{done}, max),
//   gazeWatch(getPoint, { angle, hold, timeout, filter }), spawn(fn), onAbort(fn), emit(),
//   busy(), rand, randInt, pick, chance. Las esperas resuelven true/false; si la secuencia
//   se aborta (reset/stop) rechazan con ABORTED (si usas try/catch en run, relánzalo).
//   Con promesas de otros sistemas usa api.waitFor(): así tampoco avanzan en pausa.
import { Vector3 } from 'three';
import * as L from '../world/layout.js';
import { bus as defaultBus } from '../core/bus.js';

const V = (x, y, z) => new Vector3(x, y, z);
const DEG = Math.PI / 180;
const MAX_DT = 0.1; // un tirón largo no adelanta las secuencias de golpe
const EPS = 1e-4; // tolerancia del reloj (sumas de dt en coma flotante)

// ================================================================== ajustes
const CEIL_HALL = L.H_HALL - 0.02; // justo bajo el techo del zaguán y el pasillo
const CEIL_BED = L.H_BED - 0.02; // bajo la tablazón del dormitorio
const BEAMS = { z0: -7.2, step: 0.62, n: 8 }; // vigas del dormitorio (a lo largo de X)

export const TUNING = {
  gaze: { decay: 3 }, // al apartar la vista, la mirada acumulada baja 3 veces más rápido
  // polvo y desconchones que caen del techo cuando miras hacia el ruido
  dust: { radius: 0.35, count: 140, duration: 2.6, flakes: 6, ticks: 4, creak: 0.45 },
  // 1 · pasos pesados arriba, del zaguán al fondo del pasillo (~7 s). Filtro a 650 Hz:
  //     con menos, los altavoces de las Quest (sin graves) casi no los dan
  stepsUp: {
    triggerZ: -3.6, from: V(0, 3.3, -0.8), to: V(0, 3.3, -9.2), count: 13, sway: 0.09,
    interval: 0.55, gain: 1.0, lowpass: 650, stride: 0.7, angle: 25, hold: 0.5, maxReactions: 2, gap: 1.8,
  },
  // 2 · silla arrastrada sobre el dormitorio y dos pasos lentos
  chairUp: {
    delay: [2, 4], pos: V(3.0, 3.4, -6.0), drag: 1.9, stepsAfter: 0.9, interval: 1.3,
    steps: [V(3.3, 3.4, -5.7), V(3.65, 3.4, -5.35)], gain: 0.7, angle: 25, hold: 0.5, tail: 3,
  },
  // 3 · rezo susurrado tras la puerta C si te quedas ante el cuadro de las ánimas
  murmur: {
    paint: V(-0.45, 1.6, -5.6), radius: 1.3, dwell: 4, door: V(-0.95, 1.3, -8.2),
    duration: 10, grace: 1.5, stopRadius: 1.6, thudAfter: 1,
  },
  // 4 · tos ahogada tras la cortina de la cocina (la primera vez seguro; luego, a veces)
  cough: { pos: V(0.2, 1.5, -11.2), gustAfter: 0.35, gust: 0.6, cooldown: 360, repeatChance: 0.3 },
  // 5 · al fundirse la bombilla del zaguán, alguien prueba el picaporte del portón
  rattle: {
    bulb: 'zaguan', handle: V(0.36, 0.95, 0.32), first: 2, again: 3.5,
    slamAfter: 10, slam: V(2.0, 3.5, -1.0),
  },
  // 6 · crujidos sueltos cerca del jugador, dentro de su zona (nunca encima)
  creaks: { every: [80, 160], dist: [2.5, 5], gain: [0.15, 0.35] }, // sueltos, raros y algo lejos: que no suene a bucle
};

// ==================================================================== zonas
// Rectángulos en planta. room: habitación (s.zone); space: lo que se ve desde dentro.
export const ZONES = {
  zaguan: { ...L.ZAGUAN, room: true, space: 'hall', ceil: CEIL_HALL },
  corridor: { ...L.CORR, room: true, space: 'hall', ceil: CEIL_HALL },
  bedroom: { ...L.BED, room: true, space: 'bed', ceil: CEIL_BED },
  doorway: { x0: L.CORR.x1, x1: L.BED.x0, z0: L.BED_DOOR.z0, z1: L.BED_DOOR.z1 }, // hueco del dormitorio
  curtain: { x0: L.CORR.x0, x1: L.CORR.x1, z0: L.CORR.z0, z1: -8.9 }, // fondo, ante la cortina
};

const ROOMS = Object.values(ZONES).filter((r) => r.room);
const inRect = (r, x, z) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

// Habitación (rectángulo de ZONES) que contiene (x, z), o null
export function roomAt(x, z) {
  for (let i = 0; i < ROOMS.length; i++) if (inRect(ROOMS[i], x, z)) return ROOMS[i];
  return null;
}

// Punto justo bajo el techo sobre (x, z); en el dormitorio, entre dos vigas
export function ceilingPoint(x, z, out = new Vector3()) {
  const r = roomAt(x, z);
  if (r && r.space === 'bed') {
    const k = Math.min(BEAMS.n - 2, Math.max(0, Math.round((z - BEAMS.z0) / BEAMS.step - 0.5)));
    return out.set(x, r.ceil, BEAMS.z0 + (k + 0.5) * BEAMS.step);
  }
  return out.set(x, r ? r.ceil : CEIL_HALL, z);
}

// ¿Mira el jugador hacia el punto (cono de maxAngleDeg grados)? Sin reservar memoria.
export function isLookingAt(player, point, maxAngleDeg = 25) {
  return lookCos(player, point) >= Math.cos(maxAngleDeg * DEG);
}

function lookCos(player, p) {
  const h = player?.head, v = player?.viewDir;
  if (!h || !v || !p) return -2;
  const dx = p.x - h.x, dy = p.y - h.y, dz = p.z - h.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz) * (Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) || 1);
  return d < 1e-6 ? 1 : (dx * v.x + dy * v.y + dz * v.z) / d;
}

// ================================================================= utilidades
const noop = () => {};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const chance = (p) => Math.random() < p;
const cooldownOf = (c) => (typeof c === 'function' ? +c() || 0 : Array.isArray(c) ? rand(c[0], c[1]) : +c || 0);
const soft = (p) => { p.catch(noop); return p; }; // evita avisos de promesas rechazadas sin await

const warned = new Set();
function warnOnce(key, err) {
  if (warned.has(key)) return;
  warned.add(key);
  if (err === undefined) console.warn(`[zones] ${key}`);
  else console.warn(`[zones] ${key}`, err);
}

// Llama obj[name](...args) si existe (sin romper nada si falla); si no, usa el respaldo
function call(obj, name, args, fallback) {
  const fn = obj?.[name];
  if (typeof fn === 'function') {
    try { return fn.apply(obj, args) ?? null; } catch (e) { warnOnce(name, e); return null; }
  }
  if (!fallback) return null;
  try { return fallback() ?? null; } catch (e) { warnOnce(`${name} (respaldo)`, e); return null; }
}
const callSfx = (ctx, name, args, fallback) => call(ctx.audio?.sfx, name, args, fallback);
const callFx = (ctx, name, opts) => call(ctx.fx, name, [opts]);
// sonidos que ya tenía AudioEngine (antes de start() no tienen búferes)
const callAudio = (ctx, name, args) => (ctx.audio && ctx.audio.started !== false ? call(ctx.audio, name, args) : null);

// Promesa o { done: promesa | booleano } -> función "¿ya terminó?" (null si no se sabe)
function doneProbe(x) {
  if (!x || (typeof x !== 'object' && typeof x !== 'function')) return null;
  const d = typeof x.then === 'function' ? x : x.done;
  if (d && typeof d.then === 'function') {
    let settled = false;
    d.then(() => { settled = true; }, () => { settled = true; });
    return () => settled;
  }
  if (typeof d === 'boolean') return () => x.done === true;
  return null;
}

// Punto fijo o función getPoint(out) -> punto (false/null = no hay punto este frame)
function resolvePoint(src, out) {
  if (typeof src !== 'function') return src && typeof src.x === 'number' ? src : null;
  const r = src(out);
  if (r === false || r === null) return null;
  return r && typeof r.x === 'number' ? r : out;
}

// Pisadas en línea recta alternando pie izquierdo y derecho
function stepLine(a, b, n, sway) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz) || 1;
  const px = -dz / len, pz = dx / len;
  const pts = [];
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) : 0, side = i % 2 ? sway : -sway;
    pts.push(V(a.x + dx * u + px * side, a.y + (b.y - a.y) * u, a.z + dz * u + pz * side));
  }
  return pts;
}

// Punto para un crujido a [minD, maxD] m de la cabeza dentro de la zona: techo y,
// en el dormitorio, también la tarima. Nunca en la posición del jugador.
function creakPoint(head, rect, minD, maxD, out) {
  const m = 0.15;
  const x0 = rect.x0 + m, x1 = rect.x1 - m, z0 = rect.z0 + m, z1 = rect.z1 - m;
  const ceil = (rect.ceil ?? CEIL_HALL) - 0.04;
  const woodFloor = rect.space === 'bed';
  for (let k = 0; k < 24; k++) {
    const x = rand(x0, x1), z = rand(z0, z1);
    const y = woodFloor && Math.random() < 0.4 ? 0.03 : ceil;
    const dx = x - head.x, dy = y - head.y, dz = z - head.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= minD && d <= maxD) return out.set(x, y, z);
  }
  // respaldo: la esquina del techo más alejada
  return out.set(head.x - x0 > x1 - head.x ? x0 : x1, ceil, head.z - z0 > z1 - head.z ? z0 : z1);
}

// Polvo, desconchones (con su tic al caer) y crujido bajo el techo sobre `at`
function ceilingDust(ctx, at) {
  const D = TUNING.dust;
  const p = ceilingPoint(at.x, at.z);
  callFx(ctx, 'dustFall', { position: p.clone(), radius: D.radius, count: D.count, duration: D.duration });
  let ticks = 0;
  callFx(ctx, 'plasterFlakes', {
    position: p.clone(),
    count: D.flakes,
    onLand: (q) => {
      if (ticks++ >= D.ticks) return;
      callSfx(ctx, 'plasterTick', [q && typeof q.x === 'number' ? V(q.x, q.y, q.z) : V(p.x, 0.02, p.z)]);
    },
  });
  callSfx(ctx, 'dustSift', [p.clone()]);
  callAudio(ctx, 'creak', [p.clone(), D.creak]);
  return p;
}

// Pasos en el piso de arriba con audio.sfx.upstairsSteps (un punto por pisada) o, si
// falta, con audio.steps() movido por el reloj de zonas. Devuelve
// { getPosition(out), stop(), done } en ambos casos.
function upstairsSteps(ctx, api, points, opts) {
  const t0 = api.t, n = points.length, iv = opts.interval;
  const path = (out) => {
    if (n < 2) return out.copy(points[0]);
    const u = clamp((api.t - t0) / iv, 0, n - 1), i = Math.min(n - 2, Math.floor(u));
    return out.lerpVectors(points[i], points[i + 1], u - i);
  };
  const real = callSfx(ctx, 'upstairsSteps', [points, opts]);
  if (real) {
    const own = typeof real.getPosition === 'function';
    return {
      getPosition: own ? (out) => real.getPosition(out) ?? out : path,
      stop: () => call(real, 'stop', []),
      get done() { return real.done; },
    };
  }
  let stopped = false;
  const done = api.spawn(async () => {
    for (let i = 0; i < n && !stopped; i++) {
      callAudio(ctx, 'steps', [points[i].clone(), 1, 0, opts.gain]);
      if (i < n - 1) await api.waitTill(t0 + (i + 1) * iv); // ritmo sin deriva
    }
  });
  return { getPosition: path, stop: () => { stopped = true; }, done };
}

const sameSpaceAs = (api) => (p) => {
  const r = roomAt(p.x, p.z);
  return r !== null && r.space === api.state.space;
};

// ============================================================ secuencias
export const SEQUENCES = [
  {
    // 1 · al adentrarse en el pasillo, alguien camina pesadamente por el piso de arriba
    id: 'steps-upstairs-corridor',
    once: true,
    when: (ctx, s) => s.in('corridor') && s.head.z < TUNING.stepsUp.triggerZ && !s.busy,
    run: async (ctx, api) => {
      const T = TUNING.stepsUp;
      const steps = upstairsSteps(ctx, api, stepLine(T.from, T.to, T.count, T.sway), { interval: T.interval, gain: T.gain, lowpass: T.lowpass, stride: T.stride });
      api.onAbort(steps.stop);
      const end = api.t + (T.count - 1) * T.interval + 0.4;
      const getPos = (out) => steps.getPosition(out);
      const filter = sameSpaceAs(api); // solo si el techo de esos pasos está a la vista
      const at = new Vector3();
      for (let n = 0; n < T.maxReactions && api.t < end; n++) {
        const seen = await api.gazeWatch(getPos, { angle: T.angle, hold: T.hold, timeout: end - api.t, filter });
        if (!seen) break;
        ceilingDust(ctx, steps.getPosition(at));
        await api.wait(T.gap);
      }
      await api.waitFor(steps, Math.max(0, end - api.t) + 2);
    },
  },
  {
    // 2 · primera vez en el dormitorio: arrastran una silla arriba y dan dos pasos
    id: 'chair-upstairs-bedroom',
    once: true,
    when: (ctx, s) => s.in('bedroom') && !s.busy,
    run: async (ctx, api) => {
      const C = TUNING.chairUp;
      await api.wait(api.rand(C.delay[0], C.delay[1]));
      const chair = C.pos.clone();
      callSfx(ctx, 'chairDrag', [chair.clone(), { duration: C.drag, muffled: true }],
        () => callAudio(ctx, 'creak', [chair.clone(), 0.6]));
      let steps = null;
      const target = (out) => (steps ? steps.getPosition(out) : out.copy(chair));
      const total = C.drag + C.stepsAfter + C.interval * (C.steps.length - 1) + C.tail;
      const watch = api.spawn(async () => {
        const seen = await api.gazeWatch(target, { angle: C.angle, hold: C.hold, timeout: total, filter: sameSpaceAs(api) });
        if (seen) ceilingDust(ctx, target(new Vector3()));
      });
      await api.wait(C.drag + C.stepsAfter);
      steps = upstairsSteps(ctx, api, C.steps.map((p) => p.clone()), { interval: C.interval, gain: C.gain });
      api.onAbort(steps.stop);
      await watch;
    },
  },
  {
    // 3 · quedarse ante el cuadro de las ánimas: rezan tras la puerta C; si te acercas, silencio y golpe
    id: 'murmur-door-c',
    once: true,
    when: (ctx, s) => s.hold('cuadro', s.dist(TUNING.murmur.paint) < TUNING.murmur.radius) >= TUNING.murmur.dwell && !s.busy,
    run: async (ctx, api) => {
      const M = TUNING.murmur;
      const door = M.door.clone();
      const voice = callSfx(ctx, 'murmur', [door.clone(), { duration: M.duration }]);
      api.onAbort(() => call(voice, 'stop', []));
      await api.wait(M.grace);
      const near = await api.waitUntil(() => api.state.dist(door) < M.stopRadius, M.duration - M.grace);
      if (!near) return;
      call(voice, 'stop', []); // se corta en seco
      await api.wait(M.thudAfter);
      callSfx(ctx, 'heavyThud', [door.clone()], () => callAudio(ctx, 'thud', [door.clone(), 0.9]));
    },
  },
  {
    // 4 · al llegar ante la cortina: tos ahogada en la cocina y la cortina se mueve
    id: 'cough-kitchen',
    cooldown: () => TUNING.cough.cooldown,
    chance: (s) => (s.seq.runs === 0 ? 1 : TUNING.cough.repeatChance),
    when: (ctx, s) => s.entered('curtain'),
    run: async (ctx, api) => {
      const K = TUNING.cough;
      callSfx(ctx, 'cough', [K.pos.clone(), { muffled: true }]);
      await api.wait(K.gustAfter);
      api.emit('curtain:gust', { strength: K.gust });
    },
  },
  {
    // 5 · se funde la bombilla del zaguán: prueban el picaporte del portón y luego un portazo arriba
    id: 'front-door-rattle',
    once: true,
    on: 'bulb:died',
    when: (ctx, s) => s.event?.id === TUNING.rattle.bulb,
    run: async (ctx, api) => {
      const R = TUNING.rattle;
      const rattle = () => callSfx(ctx, 'doorHandleRattle', [R.handle.clone()],
        () => callAudio(ctx, 'thud', [R.handle.clone(), 0.3]));
      await api.wait(R.first);
      rattle();
      await api.wait(R.again);
      rattle();
      await api.wait(R.slamAfter);
      callSfx(ctx, 'doorSlamFar', [R.slam.clone()], () => callAudio(ctx, 'thud', [R.slam.clone(), 0.6]));
    },
  },
  {
    // 6 · la casa cruje cerca de ti cada 15-30 s (se calla si hay otra secuencia en marcha)
    id: 'ambient-creaks',
    ambient: true,
    run: async (ctx, api) => {
      const A = TUNING.creaks;
      await api.wait(api.rand(A.every[0], A.every[1]));
      const s = api.state;
      if (api.busy() || !s.head || !s.room) return;
      const p = creakPoint(s.head, s.room, A.dist[0], A.dist[1], new Vector3());
      callAudio(ctx, 'creak', [p, api.rand(A.gain[0], A.gain[1])]);
    },
  },
];

// ================================================================== sistema
const K_WAIT = 0, K_UNTIL = 1, K_GAZE = 2;

class SequenceAbort extends Error {
  constructor() { super('secuencia abortada'); this.name = 'SequenceAbort'; }
}
export const ABORTED = new SequenceAbort();

export class Zones {
  constructor(ctx = {}, sequences = SEQUENCES, zones = ZONES) {
    this.ctx = ctx;
    this.bus = ctx.bus || defaultBus;
    this.debug = false;
    this.time = 0; // reloj propio: solo avanza con update()
    this.gen = 0; // sube en cada reset (descarta finales de runs viejos)
    this.waiters = [];
    this.timers = Object.create(null); // hold() usado fuera de when()
    this.offs = [];
    this.zoneList = [];
    this.zoneIdx = Object.create(null);
    for (const name of Object.keys(zones)) {
      this.zoneIdx[name] = this.zoneList.length;
      this.zoneList.push({ name, rect: zones[name], inside: false, entered: false, left: false, since: 0, msg: { zone: name } });
    }
    this.seqs = [];
    this.byId = Object.create(null);
    for (const def of sequences) this.add(def);
    this.state = this.makeState();
  }

  // Añade una secuencia (también en caliente)
  add(def) {
    if (!def || typeof def.run !== 'function') { warnOnce(`secuencia sin run(): ${def?.id}`); return null; }
    let id = def.id || `seq-${this.seqs.length}`;
    if (this.byId[id]) { warnOnce(`id repetido: ${id}`); id = `${id}-${this.seqs.length}`; }
    const on = def.on ? (Array.isArray(def.on) ? def.on : [def.on]) : null;
    const rt = {
      def, id, on, once: !!def.once, ambient: !!def.ambient, cooldown: def.cooldown ?? 0, chance: def.chance ?? 1,
      running: null, done: false, broken: false, runs: 0, lastEnd: -Infinity, readyAt: 0,
      event: undefined, timers: Object.create(null), msg: { id },
    };
    this.seqs.push(rt);
    this.byId[id] = rt;
    if (on) {
      for (const name of on) {
        const off = this.bus?.on?.(name, (p) => { if (!rt.done) rt.event = p === undefined ? true : p; });
        if (typeof off === 'function') this.offs.push(off);
      }
    }
    return rt;
  }

  makeState() {
    const z = this;
    const zone = (name) => z.zoneList[z.zoneIdx[name]];
    const s = {
      t: 0, dt: 0, clock: 0, head: null, player: null,
      zone: null, prevZone: null, room: null, space: null, zoneSince: 0, zoneTime: 0,
      busy: 0, event: undefined, seq: null,
      in: (name) => zone(name)?.inside === true,
      entered: (name) => zone(name)?.entered === true,
      left: (name) => zone(name)?.left === true,
      timeIn: (name) => { const r = zone(name); return r && r.inside ? z.time - r.since : 0; },
      dist: (p) => {
        const h = s.head;
        if (!h || !p) return Infinity;
        const dx = p.x - h.x, dz = p.z - h.z;
        return Math.sqrt(dx * dx + dz * dz);
      },
      looking: (p, deg = 25) => isLookingAt(s.player, p, deg),
      hold: (key, cond) => {
        const tm = s.seq ? s.seq.timers : z.timers;
        return (tm[key] = cond ? (tm[key] || 0) + s.dt : 0);
      },
    };
    return s;
  }

  update(dt, t) {
    dt = dt > 0 ? Math.min(dt, MAX_DT) : 0;
    this.time += dt;
    const s = this.state;
    s.t = this.time;
    s.dt = dt;
    s.clock = t ?? this.time;
    this.trackZones();
    if (this.waiters.length) this.tickWaiters(dt);
    this.evalTriggers();
  }

  // ---- zonas: dentro/entra/sale y eventos zone:enter / zone:leave
  trackZones() {
    const s = this.state, player = this.ctx.player || null, h = player?.head || null;
    s.player = player;
    s.head = h;
    const list = this.zoneList;
    let room = null;
    for (let i = 0; i < list.length; i++) {
      const z = list[i];
      const inside = h !== null && inRect(z.rect, h.x, h.z);
      z.entered = inside && !z.inside;
      z.left = !inside && z.inside;
      z.inside = inside;
      if (z.entered) z.since = this.time;
      if (inside && room === null && z.rect.room) room = z;
    }
    // en el hueco de una puerta se conserva la última habitación
    if (room !== null && room.name !== s.zone) {
      s.prevZone = s.zone;
      s.zone = room.name;
      s.room = room.rect;
      s.space = room.rect.space ?? null;
      s.zoneSince = this.time;
    }
    s.zoneTime = this.time - s.zoneSince;
    for (let i = 0; i < list.length; i++) {
      const z = list[i];
      if (z.entered) this.emit('zone:enter', z.msg);
      else if (z.left) this.emit('zone:leave', z.msg);
    }
  }

  // ---- esperas de las secuencias (tiempo, condición, mirada)
  tickWaiters(dt) {
    const ws = this.waiters, now = this.time, player = this.ctx.player;
    const decay = TUNING.gaze.decay;
    for (let i = 0; i < ws.length;) {
      const w = ws[i];
      let res = 0; // 0 sigue · 1 true · 2 false
      try {
        const late = now >= w.until - EPS;
        if (w.kind === K_WAIT) res = late ? 1 : 0;
        else if (w.kind === K_UNTIL) res = w.pred() ? 1 : late ? 2 : 0;
        else {
          const p = resolvePoint(w.src, w.out);
          const ok = p !== null && lookCos(player, p) >= w.cos && (w.pred === null || w.pred(p));
          w.acc = ok ? w.acc + dt : Math.max(0, w.acc - dt * decay);
          res = w.acc >= w.hold ? 1 : late ? 2 : 0;
        }
      } catch (e) {
        ws[i] = ws[ws.length - 1];
        ws.pop();
        warnOnce(`espera en ${w.run.rt.id}`, e);
        w.reject(e);
        continue;
      }
      if (res === 0) { i++; continue; }
      ws[i] = ws[ws.length - 1];
      ws.pop();
      w.resolve(res === 1);
    }
  }

  addWaiter(run, kind, secs, pred = null, src = null, cos = 1, hold = 0) {
    if (run.aborted || run.finished) return soft(Promise.reject(ABORTED));
    let w;
    const p = new Promise((resolve, reject) => {
      w = {
        run, kind, until: this.time + (secs > 0 ? secs : 0), pred: typeof pred === 'function' ? pred : null,
        src, out: kind === K_GAZE ? new Vector3() : null, cos, hold, acc: 0, resolve, reject,
      };
    });
    this.waiters.push(w);
    return soft(p);
  }

  // ---- disparo de secuencias
  evalTriggers() {
    const s = this.state, list = this.seqs;
    for (let i = 0; i < list.length; i++) {
      const rt = list[i];
      const ev = rt.event;
      rt.event = undefined; // los eventos no se acumulan
      if (rt.broken || rt.done || rt.running !== null || this.time < rt.readyAt) continue;
      if (rt.on !== null && ev === undefined) continue;
      s.seq = rt;
      s.event = ev;
      let go = false;
      try {
        const when = rt.def.when;
        go = !when || !!when(this.ctx, s);
        if (go) {
          const c = typeof rt.chance === 'function' ? rt.chance(s) : rt.chance;
          go = c >= 1 || Math.random() < c;
        }
      } catch (e) {
        rt.broken = true;
        warnOnce(`when() de ${rt.id}`, e);
        go = false;
      }
      if (go) this.start(rt, ev);
    }
    s.seq = null;
    s.event = undefined;
  }

  start(rt, ev) {
    const run = { rt, gen: this.gen, event: ev, aborted: false, finished: false, aborts: [] };
    rt.running = run;
    rt.runs++;
    for (const k in rt.timers) rt.timers[k] = 0;
    if (!rt.ambient) this.state.busy++;
    if (this.debug) console.info(`[zones] ▶ ${rt.id}`);
    this.emit('sequence:start', rt.msg);
    let p;
    try { p = Promise.resolve(rt.def.run(this.ctx, makeApi(this, run))); } catch (e) { p = Promise.reject(e); }
    p.then(() => this.finish(run, null), (e) => this.finish(run, e));
    return run;
  }

  finish(run, err) {
    if (run.finished) return;
    run.finished = true;
    if (err && err !== ABORTED) {
      warnOnce(`run() de ${run.rt.id}`, err);
      this.runAborts(run);
    }
    this.dropWaiters(run); // corta subtareas (spawn) que sigan esperando
    if (run.gen !== this.gen) return; // run de antes de un reset
    const rt = run.rt;
    if (rt.running === run) {
      rt.running = null;
      if (!rt.ambient) this.state.busy = Math.max(0, this.state.busy - 1);
    }
    rt.lastEnd = this.time;
    rt.readyAt = this.time + cooldownOf(rt.cooldown);
    if (rt.once) rt.done = true;
    if (this.debug) console.info(`[zones] ■ ${rt.id}${run.aborted ? ' (abortada)' : ''}`);
    this.emit('sequence:end', rt.msg);
  }

  abortRun(run) {
    if (run.finished || run.aborted) return;
    run.aborted = true;
    this.runAborts(run);
    this.dropWaiters(run);
  }

  runAborts(run) {
    const list = run.aborts;
    run.aborts = [];
    for (let i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) { warnOnce(`onAbort de ${run.rt.id}`, e); }
    }
  }

  dropWaiters(run) {
    const ws = this.waiters;
    for (let i = ws.length - 1; i >= 0; i--) {
      const w = ws[i];
      if (w.run !== run) continue;
      ws[i] = ws[ws.length - 1];
      ws.pop();
      w.reject(ABORTED);
    }
  }

  emit(name, payload) {
    try { this.bus?.emit?.(name, payload); } catch (e) { warnOnce(`emit ${name}`, e); }
  }

  // ---- control
  // Fuerza una secuencia ya (depuración): ignora when, cooldown, once y chance
  trigger(id, event) {
    const rt = this.byId[id];
    if (!rt || rt.running) return false;
    this.start(rt, event);
    return true;
  }

  // Aborta una secuencia en marcha (cuenta como terminada: aplica cooldown/once)
  stop(id) {
    const rt = this.byId[id];
    if (!rt || !rt.running) return false;
    this.abortRun(rt.running);
    return true;
  }

  isRunning(id) { return !!this.byId[id]?.running; }

  status() {
    return this.seqs.map((rt) => ({
      id: rt.id, running: !!rt.running, done: rt.done, runs: rt.runs, broken: rt.broken,
      readyIn: Math.max(0, +(rt.readyAt - this.time).toFixed(1)),
    }));
  }

  // Nueva partida: aborta lo que suene y lo deja todo como al principio
  reset() {
    this.gen++;
    for (const rt of this.seqs) {
      if (rt.running) this.abortRun(rt.running);
      rt.running = null;
      rt.done = rt.broken = false;
      rt.runs = 0;
      rt.lastEnd = -Infinity;
      rt.readyAt = 0;
      rt.event = undefined;
      for (const k in rt.timers) rt.timers[k] = 0;
    }
    for (const w of this.waiters.splice(0)) w.reject(ABORTED);
    for (const k in this.timers) this.timers[k] = 0;
    for (const z of this.zoneList) { z.inside = z.entered = z.left = false; z.since = 0; }
    this.time = 0;
    Object.assign(this.state, {
      t: 0, dt: 0, zone: null, prevZone: null, room: null, space: null,
      zoneSince: 0, zoneTime: 0, busy: 0, event: undefined, seq: null,
    });
  }

  dispose() {
    this.reset();
    for (const off of this.offs) off();
    this.offs.length = 0;
  }
}

// API que recibe cada run(); funciones sueltas (se pueden desestructurar, salvo api.t)
function makeApi(z, run) {
  const api = {
    get t() { return z.time; },
    get aborted() { return run.aborted; },
    state: z.state,
    ctx: z.ctx,
    event: run.event,
    wait: (secs) => z.addWaiter(run, K_WAIT, secs),
    waitTill: (time) => z.addWaiter(run, K_WAIT, time - z.time), // instante absoluto: sin deriva
    waitUntil: (pred, timeout = Infinity) => (typeof pred === 'function'
      ? z.addWaiter(run, K_UNTIL, timeout, pred)
      : soft(z.addWaiter(run, K_WAIT, 0).then(() => false))),
    waitFor: (x, timeout = Infinity) => {
      const probe = doneProbe(x);
      if (probe) return z.addWaiter(run, K_UNTIL, timeout, probe);
      return soft(z.addWaiter(run, K_WAIT, Number.isFinite(timeout) ? timeout : 0).then(() => false));
    },
    gazeWatch: (getPoint, o = {}) => z.addWaiter(run, K_GAZE, o.timeout ?? Infinity, o.filter,
      getPoint, Math.cos(clamp(o.angle ?? 25, 0.5, 179) * DEG), o.hold ?? 0.5),
    spawn: (fn) => {
      let p;
      try { p = Promise.resolve(fn(api)); } catch (e) { p = Promise.reject(e); }
      return p.then(noop, (e) => { if (e !== ABORTED) warnOnce(`spawn en ${run.rt.id}`, e); });
    },
    onAbort: (fn) => { if (typeof fn === 'function') run.aborts.push(fn); },
    emit: (name, payload) => z.emit(name, payload),
    busy: () => z.state.busy > (run.rt.ambient ? 0 : 1), // ¿hay otra secuencia grande sonando?
    rand, randInt, pick, chance,
  };
  return api;
}
