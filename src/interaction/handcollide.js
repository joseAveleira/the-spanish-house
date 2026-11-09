// Choques de las manos con la casa: paredes, suelo, techo, dinteles y muebles.
// La mano virtual se queda en la superficie aunque la real siga de largo, y la
// persigue a pasitos de 2 cm para no atravesar nunca un tabique (miden 15 cm).
//   - hueco libre: rectángulos de layout.OPEN_SPACE, cada uno con su techo (h)
//   - muebles: la planta de cada uno (colliders.blockers) con la altura de su
//     superficie (supports): la mano se apoya en la cama o en la mesilla
//   - puertas que se mueven: colliders.dynamic (solo si la mano no sujeta nada); las
//     empujables (pushable) no: la mano las aparta (HingeDoor.push)
import * as THREE from 'three';
import * as L from '../world/layout.js';

const STEP = 0.02; // m por pasito
const MAX_STEPS = 60;
const _d = new THREE.Vector3(), _c = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
const _sc = new THREE.Vector3(), _sp = new THREE.Vector3();
const clampMid = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : v < lo ? lo : v > hi ? hi : v);

// Muebles para las manos: planta del mueble, altura de su superficie si la tiene
// (los que tienen hueco, como el lavabo, van aparte: colliders.special)
// (un bloqueo con handBoxes usa esas cajas para las manos en vez de la suya: un mueble abierto por
// dentro, como el armario con la puerta de arriba abierta; noHand: las manos lo ignoran)
function furnitureBoxes(house) {
  const sup = house.supports || [];
  const out = [];
  for (const b of house.colliders.blockers) {
    if (b.noHand) continue;
    if (b.handBoxes) { for (const h of b.handBoxes) out.push({ x0: h.x0, x1: h.x1, z0: h.z0, z1: h.z1, y1: h.y1 }); continue; }
    const top0 = b.y1 ?? 1.2;
    let top = -1;
    for (const s of sup) {
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      if (cx > b.x0 - 0.03 && cx < b.x1 + 0.03 && cz > b.z0 - 0.03 && cz < b.z1 + 0.03 && s.y <= top0 + 0.05) top = Math.max(top, s.y);
    }
    out.push({ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y1: top > 0 ? top : top0 });
  }
  return out;
}

export class HandCollider {
  constructor(house) {
    this.house = house;
    this.rooms = L.OPEN_SPACE;
    this.boxes = furnitureBoxes(house);
  }

  // los muebles cambiaron (algo volcó, se quitó o se abrió): rehacer las cajas de las manos
  refresh() { this.boxes = furnitureBoxes(this.house); }

  // Empuje mínimo para dejar la esfera (c, r) dentro del hueco libre → out
  wallPush(c, r, out) {
    let best = Infinity;
    out.set(0, 0, 0);
    for (const R of this.rooms) {
      if (R.closed) continue; // puerta cerrada: su hueco no existe
      const x = clampMid(c.x, R.x0 + r, R.x1 - r), z = clampMid(c.z, R.z0 + r, R.z1 - r);
      const y = clampMid(c.y, r, (R.h ?? L.H_HALL) - r);
      const d = (x - c.x) ** 2 + (y - c.y) ** 2 + (z - c.z) ** 2;
      if (d < best) {
        best = d;
        out.set(x - c.x, y - c.y, z - c.z);
        if (d === 0) break;
      }
    }
    return out;
  }

  // Saca la esfera de las cajas de los muebles (por la cara más cercana) → suma a out
  boxPush(c, r, out, list, top = null, kind = 'wood') {
    for (const b of list) {
      if (b.pushable) continue;
      const y1 = top ?? b.y1 ?? 1.2;
      const x = c.x + out.x, y = c.y + out.y, z = c.z + out.z;
      if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r || y >= y1 + r) continue;
      const px0 = x - (b.x0 - r), px1 = b.x1 + r - x, pz0 = z - (b.z0 - r), pz1 = b.z1 + r - z, py = y1 + r - y;
      const m = Math.min(px0, px1, pz0, pz1, py);
      this.hitKind = kind;
      if (m === py) out.y += py;
      else if (m === px0) out.x -= px0;
      else if (m === px1) out.x += px1;
      else if (m === pz0) out.z -= pz0;
      else out.z += pz1;
    }
    return out;
  }

  // Empuje total para una esfera (paredes y, si toca, muebles y puertas)
  push(c, r, furniture, out) {
    this.wallPush(c, r, out);
    if (out.lengthSq() > 1e-10) this.hitKind = 'wall';
    if (furniture) {
      this.boxPush(c, r, out, this.boxes);
      this.boxPush(c, r, out, this.house.colliders.dynamic, 2.2);
      const sp = this.house.colliders.special;
      if (sp) for (const f of sp) { _sc.copy(c).add(out); const d = f(_sc, r, _sp); if (d.lengthSq() > 1e-10) this.hitKind = 'porcelain'; out.add(d); }
    }
    return out;
  }

  // Lleva la esfera principal desde `from` (donde quedó el fotograma anterior) hacia
  // `to` (la mano real) sin atravesar nada; luego las esferas extra pegadas a la mano
  // (yemas, palmatoria: { off, r }) la empujan también. Devuelve la posición en out.
  solve(from, to, r, extra, furniture, out) {
    this.hitKind = null; // qué tocó (pared, madera, loza): para el sonido y la vibración
    _d.subVectors(to, from);
    const n = Math.min(MAX_STEPS, Math.max(1, Math.ceil(_d.length() / STEP)));
    _c.copy(from);
    _d.divideScalar(n);
    for (let i = 0; i < n; i++) {
      _c.add(_d);
      _c.add(this.push(_c, r, furniture, _a));
    }
    for (let it = 0; it < 2; it++) {
      for (const s of extra) {
        if (!s.on) continue;
        _b.copy(_c).add(s.off);
        _c.add(this.push(_b, s.r, furniture, _a));
      }
      _c.add(this.push(_c, r, furniture, _a));
    }
    return out.copy(_c);
  }
}
