// Puerta, contraventana o puerta de armario con bisagra vertical (también cerradas con llave).
import * as THREE from 'three';
import { Interactable, clamp, wrap, drivePos, smoothVel } from './base.js';

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

// Puerta (o contraventana) con bisagra vertical. rotation.y del pivote = ángulo.
export class HingeDoor extends Interactable {
  constructor({ id, pivot, handle, edge, min, max, locked = false, audio, label, onMove, damping = 2.5, pushable = false, grips = null, gripNode = null, leafAngle = 0, pushY = null }) {
    super({ id, label: label || (locked ? 'probar la puerta' : 'mover la puerta'), radius: 0.11, handle, grips, gripNode: gripNode || pivot });
    this.pivot = pivot;
    this.edge = edge || handle;
    // empujable con la mano libre (VR): quien la use pone getPushers() → [{ pos, r, haptic }]
    this.pushable = pushable && !locked;
    this.getPushers = null;
    this.pushSides = new Map(); // de qué lado de la hoja estaba cada mano
    this.leafLen = Math.max(0.3, Math.abs(this.edge.position.x));
    // hacia dónde sale la hoja desde la bisagra, en el plano del pivote: 0 = +X local, π = -X
    // (la contraventana y la puerta derecha del armario se abren al revés)
    this.leafAngle = leafAngle;
    this.pushY = pushY; // [abajo, arriba] de la hoja respecto a la bisagra (por defecto, una puerta)
    this.min = min;
    this.max = max;
    this.locked = locked;
    this.audio = audio;
    this.onMove = onMove;
    this.damping = damping;
    this.angle = pivot.rotation.y;
    this.vel = 0;
    this.target = null;
    this.jiggle = 0;
    this.creakCool = 0;
    this.sway = 0; // balanceo externo (viento), lo pone quien lo use
    this.losSlack = 0.22; // el pomo está dentro del grosor del muro
  }

  handAngle(h) {
    const parent = this.pivot.parent;
    _v.copy(drivePos(h));
    parent.worldToLocal(_v);
    _v.sub(this.pivot.position);
    return Math.atan2(-_v.z, _v.x);
  }

  onGrab(h) {
    if (this.locked) {
      this.jiggle = 0.35;
      this.audio?.sfx?.doorHandleRattle?.(this.getHandle(_w));
      h.haptic(0.5, 120);
      this.onLocked?.(this);
      return;
    }
    this.phi0 = this.handAngle(h);
    this.angle0 = this.angle;
    this.target = null;
    h.haptic(0.2, 20);
  }

  onHold(h, dt) {
    if (this.locked) {
      if (Math.random() < dt * 6) { this.jiggle = 0.25; h.haptic(0.3, 40); }
      return;
    }
    const prev = this.angle;
    this.angle = clamp(this.angle0 + wrap(this.handAngle(h) - this.phi0), this.min, this.max);
    this.vel = smoothVel(this.vel, this.angle - prev, dt);
    this.creakFx();
  }

  onRelease() {
    this.vel = clamp(this.vel, -3, 3);
  }

  onUse() {
    if (this.locked) {
      this.jiggle = 0.35;
      this.audio?.sfx?.doorHandleRattle?.(this.getHandle(_w));
      this.onLocked?.(this);
      return;
    }
    const mid = (this.min + this.max) / 2;
    this.target = this.angle > mid ? this.min : this.max;
  }

  creakFx() {
    if (Math.abs(this.vel) > 0.6 && this.creakCool <= 0) {
      this.audio?.doorCreak?.(this.getHandle(_w), 0.18 + Math.min(0.3, Math.abs(this.vel) * 0.08));
      this.creakCool = 1.6;
    }
  }

  // Empujones: la mano que llega a la hoja la aparta (la hoja va siempre por delante de
  // la mano, a medio grosor + radio de la mano) y, al soltar, sigue con la inercia
  push(dt) {
    const list = this.pushable && this.getPushers?.();
    if (!list || !list.length) { this.pushSides.clear(); return false; }
    const parent = this.pivot.parent, a0 = this.angle, off = this.leafAngle;
    // alto que barre la hoja (respecto a la bisagra): la contraventana no llega al suelo
    const y0 = this.pushY?.[0] ?? 0.05, y1 = this.pushY?.[1] ?? 2.05;
    let moved = false;
    for (const p of list) {
      _v.copy(p.pos);
      parent.worldToLocal(_v);
      _v.sub(this.pivot.position);
      const s = Math.hypot(_v.x, _v.z);
      if (s < 0.1 || s > this.leafLen + 0.03 || _v.y < y0 || _v.y > y1) { this.pushSides.delete(p); continue; }
      const leaf = this.angle + off; // dirección de la hoja
      const phi = leaf + wrap(Math.atan2(-_v.z, _v.x) - leaf);
      const m = (0.022 + p.r) / s; // medio grosor de la hoja + la mano, en radianes a esa distancia
      const side = this.pushSides.get(p) || 0;
      let hit = false;
      if (side < 0 && phi > leaf - m && this.angle < this.max) { this.angle = Math.min(this.max, phi + m - off); hit = true; }
      else if (side > 0 && phi < leaf + m && this.angle > this.min) { this.angle = Math.max(this.min, phi - m - off); hit = true; }
      if (hit) {
        if (!p.touching) p.haptic?.(0.18, 18);
        moved = true;
      }
      p.touching = hit;
      // el lado solo se apunta con la mano despegada de la hoja (si llega ya metida, no empuja)
      const now = this.angle + off;
      if (Math.abs(phi - now) > m * 1.05) this.pushSides.set(p, phi < now ? -1 : 1);
    }
    if (moved) {
      this.vel = clamp(smoothVel(this.vel, this.angle - a0, dt), -3, 3); // suavizada: no depende de un fotograma suelto
      this.target = null;
      this.creakFx();
    }
    return moved;
  }

  update(dt) {
    this.creakCool -= dt;
    if (!this.held && !this.locked && this.push(dt)) {
      // la mueve la mano: ni inercia ni rebote este fotograma
    } else if (!this.held) {
      if (this.target !== null) {
        const d = this.target - this.angle;
        this.vel = clamp(d * 4, -1.6, 1.6);
        if (Math.abs(d) < 0.01) { this.angle = this.target; this.target = null; this.vel = 0; }
        this.creakFx();
      } else {
        this.vel *= Math.exp(-this.damping * dt);
      }
      const next = this.angle + this.vel * dt;
      if (next < this.min || next > this.max) {
        if (Math.abs(this.vel) > 0.5) this.audio?.thud?.(this.getHandle(_w), Math.min(0.5, Math.abs(this.vel) * 0.15));
        this.vel = -this.vel * 0.15;
      }
      this.angle = clamp(next, this.min, this.max);
    }
    let a = clamp(this.angle + this.sway, this.min, this.max);
    if (this.jiggle > 0) {
      this.jiggle -= dt;
      a += Math.sin(this.jiggle * 90) * 0.012 * (this.jiggle / 0.35);
    }
    if (this.pivot.rotation.y !== a) {
      this.pivot.rotation.y = a;
      this.onMove?.(this);
    }
  }

  // cuadraditos de colisión a lo largo de la hoja (plano XZ, mundo)
  getBlockers(out) {
    this.pivot.updateWorldMatrix(true, true);
    const a = _v.setFromMatrixPosition(this.pivot.matrixWorld);
    const b = this.edge.getWorldPosition(_w);
    for (const t of [0.2, 0.5, 0.8]) {
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
      out.push({ x0: x - 0.07, x1: x + 0.07, z0: z - 0.07, z1: z + 0.07, y1: 2.2, pushable: this.pushable }); // pushable: las manos no chocan, la empujan
    }
  }
}
