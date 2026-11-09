// Cajón: se desliza sobre un eje local de su padre (lo mueve la mano de verdad).
import * as THREE from 'three';
import { G } from '../grips.js';
import { Interactable, clamp, drivePos, smoothVel } from './base.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _m3 = new THREE.Matrix3();

// Cajón: se desliza sobre un eje local de su padre.
export class Drawer extends Interactable {
  constructor({ id, node, axis = new THREE.Vector3(0, 0, 1), max = 0.2, audio, label = 'abrir el cajón', onChange, grips = null }) {
    const handle = new THREE.Object3D();
    super({ id, label, radius: 0.1, handle, gripNode: node, grips });
    this.node = node;
    this.axis = axis.clone().normalize();
    this.max = max;
    this.audio = audio;
    this.onChange = onChange;
    this.base = node.position.clone();
    this.open = 0;
    this.vel = 0;
    this.target = null;
    this.hitEnd = false;
    // asa: centro del frente del cajón (según su caja local)
    const box = new THREE.Box3();
    node.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
    const c = box.getCenter(new THREE.Vector3());
    handle.position.set(c.x, c.y, box.max.z + 0.015);
    node.add(handle);
    // tirador: barrita horizontal delante del frente (si no traen otra forma)
    if (!this.grips) this.grips = [G.bar([c.x - 0.04, c.y, box.max.z + 0.012], [c.x + 0.04, c.y, box.max.z + 0.012], 0.008)];
    node.updateWorldMatrix(true, false);
    _m3.setFromMatrix4(node.parent.matrixWorld);
    this.unit = _v.copy(this.axis).applyMatrix3(_m3).length() || 1; // metros por unidad local
  }

  axisWorld(out) {
    _m3.setFromMatrix4(this.node.parent.matrixWorld);
    return out.copy(this.axis).applyMatrix3(_m3).normalize();
  }

  onGrab(h) {
    this.grab = drivePos(h).clone();
    this.open0 = this.open;
    this.target = null;
    this.fr = this.audio?.sfx?.drawerFriction?.(this.getHandle(_w));
    h.haptic(0.2, 20);
  }

  onHold(h, dt) {
    const d = _v.subVectors(drivePos(h), this.grab).dot(this.axisWorld(_w));
    const prev = this.open;
    this.open = clamp(this.open0 + d, 0, this.max);
    this.vel = smoothVel(this.vel, this.open - prev, dt);
    this.fr?.setSpeed(Math.abs(this.vel));
    this.limitFx(h);
  }

  onRelease() {
    this.fr?.stop();
    this.fr = null;
    this.vel = clamp(this.vel, -0.8, 0.8);
  }

  onUse() {
    this.target = this.open > this.max * 0.5 ? 0 : this.max;
  }

  limitFx(h) {
    const atEnd = this.open <= 0.0005 || this.open >= this.max - 0.0005;
    if (atEnd && !this.hitEnd && Math.abs(this.vel) > 0.05) {
      this.audio?.sfx?.drawerThump?.(this.getHandle(_w));
      h?.haptic(0.4, 30);
    }
    this.hitEnd = atEnd;
  }

  update(dt) {
    if (!this.held) {
      if (this.target !== null) {
        const d = this.target - this.open;
        this.vel = clamp(d * 9, -0.6, 0.6);
        if (Math.abs(d) < 0.002) { this.open = this.target; this.target = null; this.vel = 0; this.audio?.sfx?.drawerThump?.(this.getHandle(_w)); }
      } else {
        this.vel *= Math.exp(-7 * dt);
      }
      const prev = this.open;
      this.open = clamp(this.open + this.vel * dt, 0, this.max);
      if (this.target === null && (this.open === 0 || this.open === this.max) && Math.abs(this.vel) > 0.08) {
        this.audio?.sfx?.drawerThump?.(this.getHandle(_w));
        this.vel = 0;
      }
      if (this.target !== null && Math.abs(this.open - prev) > 1e-5 && !this.slideSnd) {
        this.slideSnd = true;
        this.audio?.sfx?.drawerFriction && (this.tmpFr = this.audio.sfx.drawerFriction(this.getHandle(_w)));
        this.tmpFr?.setSpeed(0.25);
      }
      if (this.target === null && this.slideSnd) { this.slideSnd = false; this.tmpFr?.stop(); this.tmpFr = null; }
    }
    this.node.position.copy(this.base).addScaledVector(this.axis, this.open / this.unit);
    const isOpen = this.open > this.max * 0.3;
    if (isOpen !== this.wasOpen) { this.wasOpen = isOpen; this.onChange?.(isOpen, this); }
  }
}
