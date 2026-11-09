// Mecedora: se coge el respaldo y se empuja.
import * as THREE from 'three';
import { Interactable, clamp, drivePos, smoothVel } from './base.js';

const _v = new THREE.Vector3();

// Mecedora: se agarra el respaldo y se empuja.
export class RockerPush extends Interactable {
  constructor({ id, handle, state, forward, label = 'mecer la silla', grips = null }) {
    super({ id, label, radius: 0.16, handle, grips, gripNode: handle.parent });
    this.state = state;
    this.forward = forward.clone().normalize();
  }

  onGrab(h) {
    this.grab = drivePos(h).clone();
    this.a0 = this.state.rockAngle;
    h.haptic(0.2, 20);
  }

  onHold(h, dt) {
    const d = _v.subVectors(drivePos(h), this.grab).dot(this.forward);
    const prev = this.state.rockAngle;
    this.state.rockAngle = clamp(this.a0 + d * 1.4, -0.28, 0.28);
    this.state.rockVel = smoothVel(this.state.rockVel, this.state.rockAngle - prev, dt);
  }

  onUse() {
    this.state.rockVel += 0.55;
  }
}
