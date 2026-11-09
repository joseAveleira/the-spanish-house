// Base de todo lo que se usa con las manos (o con E en pantalla): por dónde se coge
// (grips.js), dónde brilla, cuánto alcanza la mano y el ciclo de agarre.
import * as THREE from 'three';
import { TUNING } from '../../tuning.js';
import { planGrip, worldPrim, primDistance, primGlow, cloneGrip } from '../grips.js';

const _v = new THREE.Vector3();

export const clamp = THREE.MathUtils.clamp;
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const drivePos = (h) => h.drive || h.position; // la mano real (sin los choques)
// Velocidad suavizada a partir del cambio de este fotograma: un fotograma que llega casi
// pegado al anterior (pasa en las gafas) no la dispara
export const smoothVel = (prev, delta, dt, k = 14) => prev + (delta / Math.max(dt, 1 / 90) - prev) * Math.min(1, dt * k);

export class Interactable {
  constructor({ id, label = 'usar', radius = TUNING.interaction.grabRadius, handle = null, desktopRange, grips = null, gripNode = null } = {}) {
    this.id = id;
    this.label = label;
    this.radius = radius;
    this.handle = handle;
    this.enabled = true;
    this.held = null;
    this.desktopRange = desktopRange ?? TUNING.interaction.desktopRange;
    this.losSlack = 0.08; // la línea de visión se comprueba hasta esto antes del asa (m)
    this.grips = grips ? (Array.isArray(grips) ? grips : [grips]).map(cloneGrip) : null;
    this.gripNode = gripNode;
    this.attachMode = 'hand';
  }

  getHandle(out) {
    this.handle.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.handle.matrixWorld);
  }

  nodeFor(spec) { return spec.node || this.gripNode || this.handle?.parent || this.handle; }

  // Cambia por dónde se coge (p. ej. una puerta a la que le ponen el pomo)
  setGrips(grips) {
    this.grips = grips ? (Array.isArray(grips) ? grips : [grips]).map(cloneGrip) : null;
    this._wg = null;
  }

  // Las formas de agarre pasadas al mundo, una vez por fotograma (Interactable.frame lo
  // avanza el sistema de interacción)
  worldGrips() {
    if (this._wf !== Interactable.frame || !this._wg) {
      this._wf = Interactable.frame;
      const W = this._wg || (this._wg = this.grips.map(() => ({})));
      for (let i = 0; i < this.grips.length; i++) worldPrim(this.grips[i], this.nodeFor(this.grips[i]), W[i]);
    }
    return this._wg;
  }

  // La forma de agarre más cercana a un punto del mundo → { spec, prim, d }
  nearestGrip(p, out = {}) {
    out.spec = out.prim = null;
    out.d = Infinity;
    if (!this.grips) return out;
    const W = this.worldGrips();
    for (let i = 0; i < W.length; i++) {
      const d = primDistance(W[i], p);
      if (d < out.d) { out.d = d; out.spec = this.grips[i]; out.prim = W[i]; }
    }
    return out;
  }

  // Distancia de la mano a lo que se coge: a la superficie del agarre, si lo tiene
  reach(p) {
    if (this.grips) return this.nearestGrip(p, this._ng || (this._ng = {})).d;
    return this.getHandle(_v).distanceTo(p) - this.radius * 0.5;
  }

  // Dónde brilla al acercar la mano: en la superficie, por donde se va a coger
  glowPoint(p, out) {
    if (this.grips) {
      const g = this.nearestGrip(p, this._ng || (this._ng = {}));
      return primGlow(g.spec, g.prim, out, p);
    }
    return this.getHandle(out);
  }

  // Cómo coge esto la mano (grips.js), o null si no tiene forma de agarre
  planGrip(hand) {
    if (!this.grips || !hand.rig) return null;
    const g = this.nearestGrip(hand.position, this._ng || (this._ng = {}));
    return planGrip(g.spec, this.nodeFor(g.spec), hand, this.attachMode);
  }

  onGrab() {}
  onHold() {}
  onRelease() {}
  onUse() {}
  update() {}
}
Interactable.frame = 0;
