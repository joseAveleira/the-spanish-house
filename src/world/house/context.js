// Herramientas compartidas para montar la casa: colocar piezas, bloquear el paso, superficies
// donde se posan las cosas, objetos que se cogen, sombras que hay que rehacer… Cada parte de
// la casa (doors.js, bedroom.js…) las recibe en H.
import * as THREE from 'three';
import * as L from '../layout.js';
import { Grabbable } from '../../interaction/kinds.js';

export function makeContext({ staticRoot, dynRoot, audio }) {
  // ------------------------------------------------- colisiones y superficies
  const blockers = [];
  const block = (x0, z0, x1, z1, y1 = 1.2) => blockers.push({ x0: Math.min(x0, x1), x1: Math.max(x0, x1), z0: Math.min(z0, z1), z1: Math.max(z0, z1), y1 });
  const boxOf = (o) => { o.updateWorldMatrix(true, true); return new THREE.Box3().setFromObject(o); };
  const blockObj = (o, shrink = 0) => {
    const b = boxOf(o);
    block(b.min.x + shrink, b.min.z + shrink, b.max.x - shrink, b.max.z - shrink, b.max.y);
    return b;
  };
  // superficies donde se posan los objetos que sueltas (el suelo es y=0)
  const supports = [];
  const support = (o, top, pad = 0) => {
    const b = boxOf(o);
    supports.push({ x0: b.min.x - pad, x1: b.max.x + pad, z0: b.min.z - pad, z1: b.max.z + pad, y: top ?? b.max.y });
  };
  const supportAt = (x, z, maxY = Infinity) => {
    let y = 0;
    for (const s of supports) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1 && s.y <= maxY && s.y > y) y = s.y;
    return y;
  };
  // el despacho, el hueco de la C y la alcoba (con el boquete del tabique) cuentan solo cuando se
  // pueden pisar (o, el hueco, mientras la puerta está abierta): nada se cuela antes por la pared
  const studyArea = L.WALKABLE.find((r) => r.area === 'study');
  const doorCGap = L.OPEN_SPACE.find((r) => r.door === 'study');
  const alcoveArea = L.WALKABLE.find((r) => r.area === 'alcove');
  const AD = L.ALCOVE_DOOR;
  const rooms = [L.ZAGUAN, L.CORR, L.BED, { x0: 0.55, x1: 0.8, z0: L.BED_DOOR.z0, z1: L.BED_DOOR.z1 }, L.BATH,
    { x0: L.BATH.x1 - 0.05, x1: L.CORR.x0 + 0.05, z0: L.DOOR_A.z - 0.38, z1: L.DOOR_A.z + 0.38 },
    { ...L.STUDY, open: () => studyArea && !studyArea.closed },
    { x0: L.STUDY.x1 - 0.05, x1: L.CORR.x0 + 0.05, z0: L.DOOR_C.z - 0.38, z1: L.DOOR_C.z + 0.38, open: () => doorCGap && !doorCGap.closed },
    { ...L.ALCOVE, open: () => alcoveArea && !alcoveArea.closed },
    { x0: AD.x - AD.w / 2, x1: AD.x + AD.w / 2, z0: L.STUDY.z1 - 0.05, z1: L.ALCOVE.z0 + 0.05, open: () => alcoveArea && !alcoveArea.closed }];
  // ¿dentro de alguna habitación que cuenta ahora (a m de las paredes)?
  const inRooms = (p, m = 0.04) => {
    for (const r of rooms) if ((!r.open || r.open()) && p.x >= r.x0 + m && p.x <= r.x1 - m && p.z >= r.z0 + m && p.z <= r.z1 - m) return true;
    return false;
  };
  // lo deja dentro (m: a qué distancia de las paredes; las esquinas de lo que cae piden menos)
  const clampInside = (p, m = 0.04) => {
    if (inRooms(p, m)) return p;
    let bx = p.x, bz = p.z, bd = Infinity;
    for (const r of rooms) {
      if (r.open && !r.open()) continue;
      const x = THREE.MathUtils.clamp(p.x, r.x0 + m + 0.01, r.x1 - m - 0.01), z = THREE.MathUtils.clamp(p.z, r.z0 + m + 0.01, r.z1 - m - 0.01);
      const d = (x - p.x) ** 2 + (z - p.z) ** 2;
      if (d < bd) { bd = d; bx = x; bz = z; }
    }
    p.x = bx;
    p.z = bz;
    return p;
  };
  const put = (o, x, y, z, ry = 0, parent = staticRoot) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    parent.add(o);
    o.updateWorldMatrix(true, true);
    return o;
  };

  const interactables = [];
  const addI = (it) => { interactables.push(it); return it; };
  const fxRef = { fx: null };
  const lights = {};
  const shadowDirty = new Set();
  const markShadowsNear = (pos, r = 4) => { for (const l of shadowLights) if (l.castShadow && l.position.distanceTo(pos) < r + 3) shadowDirty.add(l); };
  const shadowLights = [];
  const _tmp = new THREE.Vector3();
  const grabbableBase = { home: dynRoot, world: { supportAt, clampInside }, audio };
  // lo que comparte todo lo que cae (kinds/grabbable.js): las habitaciones, los muebles para las
  // manos (si aún no hay sistema de interacción, de los bloqueos y las superficies, como en
  // handcollide.js) y las sombras que hay que rehacer al devolver una cosa clave a su sitio
  const furnitureBoxes = () => blockers.filter((b) => !b.noHand).flatMap((b) => {
    if (b.handBoxes) return b.handBoxes;
    let top = -1;
    for (const s of supports) {
      const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
      if (cx > b.x0 - 0.03 && cx < b.x1 + 0.03 && cz > b.z0 - 0.03 && cz < b.z1 + 0.03 && s.y <= (b.y1 ?? 1.2) + 0.05) top = Math.max(top, s.y);
    }
    return [{ x0: b.x0, x1: b.x1, z0: b.z0, z1: b.z1, y1: top > 0 ? top : b.y1 ?? 1.2 }];
  });
  Grabbable.env = { inRooms, boxes: furnitureBoxes, markShadowsNear: (p, r) => markShadowsNear(p, r) };
  // al coger algo deja de proyectar sombra (las sombras son estáticas) y la recupera al posarse
  const grabCbs = (obj) => ({
    onGrab: () => obj.traverse((o) => { if (o.isMesh) { o.userData.cs = o.userData.cs ?? o.castShadow; o.castShadow = false; } }),
    onDrop: () => { obj.traverse((o) => { if (o.isMesh && o.userData.cs !== undefined) o.castShadow = o.userData.cs; }); markShadowsNear(obj.getWorldPosition(_tmp)); },
  });
  const grabbable = (id, object, opts = {}) => addI(new Grabbable({ id, object, ...grabbableBase, ...grabCbs(object), ...opts }));

  const anchorWorld = (a) => { a.updateWorldMatrix(true, false); return new THREE.Vector3().setFromMatrixPosition(a.matrixWorld); };

  return {
    blockers, block, boxOf, blockObj, supports, support, supportAt, clampInside, put,
    interactables, addI, fxRef, lights, shadowDirty, markShadowsNear, shadowLights,
    grabbableBase, grabCbs, grabbable, anchorWorld,
  };
}
