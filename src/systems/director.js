// "Director" de la atmósfera: la historia de las bombillas, lo que pasa cuando
// no miras (muñeca, mecedora, la figura de la cocina) y cómo reaccionan las
// puertas cerradas cuando las pruebas. Los sonidos de "zona" están en zones.js.
import * as THREE from 'three';
import { CFG } from '../config.js';
import { TUNING } from '../tuning.js';
import * as L from '../world/layout.js';

const rand = (a, b) => a + Math.random() * (b - a);

export class Director {
  constructor({ house, player, audio, bus }) {
    this.h = house;
    this.p = player;
    this.a = audio;
    this.bus = bus;
    this.T = 0;
    this.timers = [];
    this.next = {
      door: rand(35, 55), gong: rand(150, 220), figure: rand(90, 150), shutter: rand(12, 25),
      knock: Infinity, bulbDie: rand(...TUNING.bulbs.zaguanDiesAfter),
    };
    this.doll = { unseen: 0, cool: 6 };
    this.rock = { unseen: 0, cool: 20, n: 0 };
    this.knocksLeft = TUNING.events.knocksMax;
    this.photo = { seen: 0, unseen: 0, done: false };
    this.knocked = false;
    this.wasInBedroom = false;
    this.bedroomAt = Infinity;
    this.fig = { state: 'idle', seen: 0, shown: 0 };
    this.doorAnim = null;
    this.bulbPhase = 'alive';
    this.tried = {};
    this.tmp = new THREE.Vector3();
    house.listeners.rockCreak.push((amp) => audio.creak(house.soundSpots.rocker, Math.min(0.7, 0.2 + amp * 2)));

    // historia de las bombillas
    bus.on('bulb:died', ({ id }) => this.bulbGone(id));
    bus.on('bulb:explode', ({ id }) => {
      this.bulbGone(id);
      // tras el estallido, algo se mueve arriba
      this.after(4.5, () => this.a.sfx?.heavyThud?.(new THREE.Vector3(0.3, 3.4, this.p.head.z - 1.5)));
    });
    bus.on('door:locked', ({ id }) => this.doorTried(id));
  }

  after(sec, fn) {
    this.timers.push({ at: this.T + sec, fn });
  }

  bulbGone(id) {
    if (id === 'zaguan' && (this.bulbPhase === 'alive' || this.bulbPhase === 'dying')) {
      this.bulbPhase = 'corridor-wait';
      this.after(1.5, () => this.a.stopBigClock?.(this.h.soundSpots.clock)); // y el reloj de pie se para
      this.after(TUNING.events.runUpstairsAfterBulb, () => this.runUpstairs()); // a oscuras, alguien corre arriba
      this.after(rand(...TUNING.bulbs.corridorRevivesAfter), () => {
        if (this.h.bulbs.corridor.state === 'dead') {
          this.h.bulbs.corridor.revive();
          this.bulbPhase = 'corridor';
        } else this.bulbPhase = 'done';
      });
    } else if (id === 'corridor' && this.bulbPhase !== 'done') {
      this.bulbPhase = 'done';
      this.after(3, () => this.a.bells?.(3)); // toque de difuntos
      this.after(TUNING.bulbs.nightCandleOutAfter, () => this.nightCandleOut());
    }
  }

  // la vela de la mesilla se apaga sola (suena un soplido: house.setNightCandle)...
  // y poco después se para el despertador
  nightCandleOut() {
    const f = this.h.flameSources?.find((s) => s.id === 'nightstand');
    if (!f || f.isLit()) this.h.setNightCandle?.(false); // (si ya la apagó otro, el reloj se para igual)
    this.after(2.2, () => this.a.stopTicking?.(this.h.soundSpots.alarm));
  }

  // alguien cruza corriendo el piso de arriba, por encima de ti
  runUpstairs() {
    const h = this.p.head, x = THREE.MathUtils.clamp(h.x, L.CORR.x0, L.BED.x1 - 0.5);
    const pts = [new THREE.Vector3(x - 0.5, 3.35, h.z + 3.2), new THREE.Vector3(x + 0.1, 3.35, h.z), new THREE.Vector3(x + 0.6, 3.35, h.z - 3.8)];
    this.a.sfx?.upstairsSteps?.(pts, { interval: 0.3, stride: 0.85, gain: 1.3, lowpass: 650 });
  }

  doorTried(id) {
    const n = (this.tried[id] = (this.tried[id] || 0) + 1);
    const S = this.h.state, spots = this.h.soundSpots;
    if (id === 'door-C') {
      if (n === 1) this.after(1.6, () => this.a.knocks(spots.doorC, 3)); // te responden desde dentro
      else if (n === 2) this.after(1.2, () => this.a.sfx?.murmur?.(spots.doorC, { duration: 3.5, gain: 0.3 }));
    } else if (id === 'door-B') {
      if (n === 1) {
        // la luz de detrás se apaga... y vuelve más tarde
        this.after(0.5, () => { S.doorBLightTarget = 0; this.a.creak(spots.doorB, 0.35); });
        this.after(28, () => { S.doorBLightTarget = 1; });
      }
    } else if (id === 'door-A') {
      if (n === 1) this.after(1.4, () => this.a.sfx?.chairDrag?.(new THREE.Vector3(L.CORR.x0 - 1.0, 0.4, L.DOOR_A.z), { duration: 1.4, muffled: false, gain: 0.45 }));
    } else if (id === 'door-front') {
      if (n === 1) this.after(3, () => this.a.knocks(new THREE.Vector3(0, 1.3, 0.9), 2)); // llaman desde fuera
    }
  }

  inCorridor() { const h = this.p.head; return Math.abs(h.x) < 0.62 && h.z < L.CORR.z1 && h.z > L.CORR.z0; }
  inBedroom() { return this.p.head.x > L.BED.x0 - 0.1; }

  update(dt) {
    if (CFG.noEvents) return;
    // en mitad de un susto de los puzles (house.state.quiet, s): la casa contiene el aliento. Su
    // reloj se para (lo pendiente, como la historia de las bombillas, espera) y no empieza nada
    if (this.h.state.quiet > 0) { this.holdBreath(dt); return; }
    this.T += dt;
    const T = this.T;
    const h = this.h, p = this.p, a = this.a, S = h.state, spots = h.soundSpots;

    for (let i = this.timers.length - 1; i >= 0; i--) {
      if (T >= this.timers[i].at) { const fn = this.timers[i].fn; this.timers.splice(i, 1); fn(); }
    }

    // luz tras la puerta B (se apaga cuando la pruebas)
    const tgt = S.doorBLightTarget ?? 1;
    S.doorBLight += (tgt - S.doorBLight) * Math.min(1, dt * 6);

    // 1) la bombilla del zaguán agoniza y muere
    if (this.inBedroom() && this.bedroomAt === Infinity) this.bedroomAt = T;
    if (this.bulbPhase === 'alive') {
      const dueByTime = T > this.next.bulbDie;
      const dueByVisit = T > this.bedroomAt + TUNING.bulbs.zaguanDiesAfterBedroom && !this.inBedroom();
      if (dueByTime || dueByVisit) {
        const b = h.bulbs.zaguan;
        if (b.state === 'on') { b.die(); this.bulbPhase = 'dying'; } else this.bulbGone('zaguan');
      }
    }

    // 2) la muñeca gira la cabeza hacia ti cuando no la miras (si está sentada: tumbada, no)
    const dollPos = spots.doll, dollItem = h.puzzles?.rosary?.dollItem;
    this.doll.cool -= dt;
    this.doll.unseen = p.sees(dollPos, 0.3) ? 0 : this.doll.unseen + dt;
    if (this.doll.unseen > 2.5 && this.doll.cool <= 0 && p.distTo(dollPos) < 8 && (!dollItem || (dollItem.pose === 'sit' && !dollItem.frozen && !dollItem.held))) {
      const local = h.refs.doll.group.worldToLocal(this.tmp.copy(p.head));
      const yaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -1.4, 1.4);
      if (Math.abs(yaw - S.dollYaw) > 0.25) S.dollYaw = yaw;
      this.doll.cool = TUNING.events.dollEvery;
    }

    // 3) la mecedora empieza a mecerse sola
    const rockPos = spots.rocker;
    this.rock.cool -= dt;
    this.rock.unseen = p.sees(rockPos, 0.3) ? 0 : this.rock.unseen + dt;
    const nearBedroom = this.inBedroom() || (p.head.x > 0.1 && Math.abs(p.head.z - (L.BED_DOOR.z0 + L.BED_DOOR.z1) / 2) < 1.2);
    if (nearBedroom && this.rock.unseen > 3 && this.rock.cool <= 0 && this.rock.n < TUNING.events.rockMax && Math.abs(S.rockAngle) < 0.01) {
      S.rockVel += rand(0.32, 0.48) * (Math.random() < 0.5 ? -1 : 1);
      this.rock.cool = rand(...TUNING.events.rockEvery);
      this.rock.n++;
    }

    // 4) una sombra pasa tras el cristal de la puerta B
    if (!this.doorAnim && T > this.next.door && p.distTo(spots.doorB) < 6.5 && S.doorBLight > 0.5) {
      const dir = Math.random() < 0.5 ? 1 : -1;
      this.doorAnim = { t: 0, dur: rand(3, 4.2), from: L.DOOR_B.z - 0.75 * dir, to: L.DOOR_B.z + 0.75 * dir };
      a.steps(spots.doorB, 5, 0.66, 0.32);
      this.next.door = T + rand(...TUNING.events.doorShadowEvery);
    }
    this.stepDoorShadow(dt);

    // 5) golpes en la puerta C al volver del dormitorio
    if (this.inBedroom()) this.wasInBedroom = true;
    if (this.wasInBedroom && !this.knocked && this.inCorridor()) {
      a.knocks(spots.doorC, 3);
      this.knocked = true;
      this.next.knock = T + rand(...TUNING.events.knocksEvery);
    }
    if (T > this.next.knock && this.inCorridor()) {
      if (this.knocksLeft > 0 && Math.random() < 0.5) { a.knocks(spots.doorC, 2); this.knocksLeft--; }
      this.next.knock = this.knocksLeft > 0 ? T + rand(...TUNING.events.knocksEvery) : Infinity;
    }

    // 6) el reloj, ya parado, da una campanada (una sola vez)
    if (T > this.next.gong && p.head.x < 0.65 && !a.clockOn) {
      a.gong(spots.clock);
      this.next.gong = Infinity;
    }

    // 7) la contraventana golpea con las ráfagas
    if (S.gust > 0.85 && T > this.next.shutter && Math.abs(h.refs.shutter.angle) > 0.3) {
      a.doorCreak(spots.window, 0.22);
      if (Math.random() < 0.5) a.thud(spots.window, 0.25);
      this.next.shutter = T + rand(...TUNING.events.shutterEvery);
    }

    // 8) alguien en la cocina, a contraluz del ventanuco (muy de vez en cuando)
    const kitchen = spots.kitchen;
    const f = this.fig;
    if (f.state === 'idle' && T > this.next.figure && this.inCorridor() && p.head.z > -7.6 && !p.sees(kitchen, 0.2) && p.distTo(kitchen) > 4) {
      f.state = 'shown';
      f.shown = T;
      f.seen = 0;
      S.figureVisible = true;
    } else if (f.state === 'shown') {
      if (p.sees(kitchen, 0.8)) f.seen += dt;
      if (p.distTo(kitchen) < 3.4) {
        h.bulbs.list.forEach((b) => b.burst(0.8));
        this.hideFigure(T, true);
      } else if (f.seen > 1.4 && !p.sees(kitchen, 0.5)) this.hideFigure(T, true);
      else if (T - f.shown > 40 && !p.sees(kitchen, 0.3)) this.hideFigure(T, false);
    }

    // la primera vez que entras al dormitorio, la vela tiembla
    if (this.inBedroom() && !this.enteredOnce) {
      this.enteredOnce = true;
      S.extraGust = 1.6;
    }

    // 9) la foto de la comunión ya no es la misma: cambia una vez, cuando la has mirado
    //    de cerca y luego le das la espalda (ya sin la bombilla del zaguán)
    const ph = this.photo, pc = spots.portraitComunion;
    if (pc && !ph.done) {
      const looking = p.sees(pc, 0.9) && p.distTo(pc) < 3.5;
      if (looking) ph.seen += dt;
      ph.unseen = p.sees(pc, 0.2) ? 0 : ph.unseen + dt; // fuera de la vista de verdad (también en VR)
      if (this.bulbPhase !== 'alive' && ph.seen > 1.2 && ph.unseen > 4 && this.inBedroom() && h.swapPortrait?.('comunion')) {
        ph.done = true;
        this.after(0.6, () => a.creak(pc, 0.16)); // el marco cruje al recolocarse
      }
    }
  }

  // la sombra que pasa tras el cristal de la puerta B
  stepDoorShadow(dt) {
    const d = this.doorAnim;
    if (!d) return;
    d.t += dt;
    const u = d.t / d.dur;
    this.h.state.doorBShadow = u < 1 ? THREE.MathUtils.lerp(d.from, d.to, u) : null;
    if (u >= 1) this.doorAnim = null;
  }

  // durante el silencio de un susto: lo que ya estaba pasando termina (la sombra de la puerta B
  // acaba su paseo; la figura de la cocina, que nadie mira ahora, se va)
  holdBreath(dt) {
    this.stepDoorShadow(dt);
    if (this.fig.state === 'shown') this.hideFigure(this.T, false);
  }

  hideFigure(T, seen) {
    this.h.state.figureVisible = false;
    this.fig.state = seen ? 'done' : 'idle';
    this.next.figure = T + rand(70, 140);
  }
}
