// Cordón de la bombilla: se coge la perilla y se tira hacia abajo.
import { G } from '../grips.js';
import { Interactable, clamp, drivePos } from './base.js';

// Cordón de la luz: se agarra la perilla y se tira hacia abajo.
export class PullCord extends Interactable {
  constructor({ id, cord, knob, length, maxPull = 0.09, onPull, label = 'tirar del cordón' }) {
    // la perilla (de 0 a 3,2 cm bajo el final del cordón), entre el pulgar y el índice
    super({ id, label, radius: 0.09, handle: knob, gripNode: knob, grips: G.pinch([0, -0.016, 0], [0.023, 0.032, 0.023]) });
    this.cord = cord;
    this.knob = knob;
    this.length = length;
    this.maxPull = maxPull;
    this.onPull = onPull;
    this.pull = 0;
    this.vel = 0;
    this.triggered = false;
    this.anim = -1;
    this.sway = 0;
    this.swayVel = 0;
  }

  onGrab(h) {
    this.grabY = drivePos(h).y + this.pull;
    this.triggered = false;
    h.haptic(0.15, 15);
  }

  onHold(h) {
    this.pull = clamp(this.grabY - drivePos(h).y, 0, this.maxPull);
    if (!this.triggered && this.pull > this.maxPull * 0.65) {
      this.triggered = true;
      h.haptic(0.7, 70);
      this.onPull?.(this);
    }
  }

  onRelease() {
    this.vel = 0;
    this.swayVel += 0.6;
  }

  onUse() {
    if (this.anim < 0) { this.anim = 0; this.triggered = false; }
  }

  kick(strength = 1) {
    this.swayVel += strength * 2.5;
  }

  update(dt, t) {
    if (this.anim >= 0) {
      this.anim += dt;
      const u = this.anim / 0.45;
      this.pull = this.maxPull * Math.sin(Math.min(1, u) * Math.PI);
      if (!this.triggered && u > 0.5) { this.triggered = true; this.onPull?.(this); }
      if (u >= 1) { this.anim = -1; this.pull = 0; this.swayVel += 0.5; }
    } else if (!this.held) {
      this.vel += (-140 * this.pull - 16 * this.vel) * dt;
      this.pull = Math.max(0, this.pull + this.vel * dt);
    }
    // pequeño balanceo de péndulo
    this.swayVel += (-9 * this.sway - 0.8 * this.swayVel) * dt;
    this.sway += this.swayVel * dt;
    this.cord.parent.rotation.z = this.sway * 0.12 + Math.sin(t * 0.9) * 0.008;
    this.cord.parent.rotation.x = this.sway * 0.05;
    const L = this.length + this.pull;
    this.cord.scale.y = L;
    this.knob.position.y = -L;
  }
}
