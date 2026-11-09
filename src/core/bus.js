// Bus de eventos mínimo para desacoplar sistemas:
//   bus.on('bulb:explode', ({ id, position }) => ...)
//   bus.emit('bulb:explode', { id: 'zaguan', position })
// Nombres usados (convención "sujeto:verbo"):
//   bulb:flicker | bulb:died | bulb:revived | bulb:surge | bulb:explode   { id, position }
//   candle:out | candle:lit                                               { who: 'player'|'nightstand'|'commode', reason, position }
//   interact:grab | interact:release                                      { id, hand }
//   door:open | door:close | door:locked | drawer:open | drawer:close     { id, position }
//   zone:enter | zone:leave                                               { zone }
//   curtain:gust                                                          { strength }
export class Bus {
  constructor() {
    this.map = new Map();
  }

  on(name, fn) {
    if (!this.map.has(name)) this.map.set(name, new Set());
    this.map.get(name).add(fn);
    return () => this.off(name, fn);
  }

  once(name, fn) {
    const off = this.on(name, (p) => { off(); fn(p); });
    return off;
  }

  off(name, fn) {
    this.map.get(name)?.delete(fn);
  }

  emit(name, payload) {
    const set = this.map.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (e) { console.error(`[bus] ${name}`, e); }
    }
  }
}

export const bus = new Bus();
