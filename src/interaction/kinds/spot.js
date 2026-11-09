// Punto de acción sin objeto (p. ej. encender una vela con E en pantalla).
import * as THREE from 'three';
import { Interactable } from './base.js';

// Punto de acción sin objeto (p. ej. "encender la vela" en una llama, modo pantalla)
export class ActionSpot extends Interactable {
  constructor({ id, position, label, radius = 0.12, action, desktopOnly = true, range = 1.3 }) {
    const h = new THREE.Object3D();
    h.position.copy(position);
    super({ id, label, radius, handle: h, desktopRange: range });
    this.pos = position;
    this.action = action;
    this.desktopOnly = desktopOnly;
  }

  getHandle(out) {
    return out.copy(this.pos);
  }

  onUse() {
    this.action?.(this);
  }
}
