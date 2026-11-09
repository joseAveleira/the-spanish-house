// Puertas: las del pasillo (A, la del baño, se abre; B y C, cerradas con llave; la C tiene el
// pomo que le falta a la del baño), la del
// dormitorio, el portón atrancado y la ventana con su contraventana.
import * as THREE from 'three';
import * as L from '../layout.js';
import * as P from '../props.js';
import { backlitGlassMaterial } from '../fx.js';
import { mergeByMaterial } from '../geometry.js';
import { HingeDoor } from '../../interaction/kinds.js';
import { GRIPS, leverGrips } from '../grips-data.js';

const _tmp = new THREE.Vector3();

export function buildDoors(H) {
  const { R, put, addI, dynRoot, staticRoot, audio, bus, markShadowsNear, lights, shadowDirty } = H;
  const { mats, tex } = R;
  // Puertas del pasillo, cerradas con llave (A, C al oeste; B al este, con luz detrás)
  const doorBGlass = backlitGlassMaterial();
  const lockedDoor = (id, d, lit, hardware = 'lever') => {
    const west = d.side === 'west';
    const x = west ? L.CORR.x0 : L.CORR.x1;
    const ry = west ? Math.PI / 2 : -Math.PI / 2;
    const hingeZ = west ? d.z + d.w / 2 : d.z - d.w / 2;
    put(P.doorCasing(R, { w: d.w, h: d.h }), x, 0, hingeZ, ry);
    const leaf = P.doorLeaf(R, { w: d.w, h: d.h, glass: lit ? doorBGlass : mats.doorGlass, hardware });
    put(leaf.group, x + (west ? 0.022 : -0.022), 0, hingeZ, ry);
    if (lit) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(d.w - 0.06, 0.012), doorBGlass);
      strip.position.set(x - 0.003, 0.006, d.z);
      strip.rotation.y = ry;
      dynRoot.add(strip);
      const spill = new THREE.Mesh(new THREE.PlaneGeometry(d.w * 0.9, 0.22), new THREE.MeshBasicMaterial({
        map: tex.glow, color: 0x8a4a20, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      spill.rotation.x = -Math.PI / 2;
      spill.rotation.z = Math.PI / 2;
      spill.position.set(x - 0.08, 0.004, d.z);
      dynRoot.add(spill);
      doorBGlass.userData.spill = spill;
    }
    // bisagra ficticia (no se mueve: está cerrada con llave)
    const pivot = new THREE.Object3D();
    pivot.position.set(x, 0, hingeZ);
    pivot.rotation.y = ry;
    dynRoot.add(pivot);
    const handle = new THREE.Object3D();
    handle.position.set(d.w - 0.1, 1.02, 0);
    pivot.add(handle);
    const door = addI(new HingeDoor({ id, pivot, handle, min: ry, max: ry, locked: true, audio, label: 'probar la puerta', grips: leaf.levers.length ? leverGrips(leaf.levers, 0.022) : [] })); // la hoja va 2,2 cm por delante de la bisagra
    door.onLocked = () => bus?.emit('door:locked', { id, position: door.getHandle(new THREE.Vector3()) });
    // con pomo (la C): dónde está su agujero en el mundo; el pomo lo pone el puzle (bathdoor.js)
    if (leaf.knob) {
      leaf.group.updateWorldMatrix(true, false);
      door.knob = { local: leaf.knob, mouth: leaf.knob.mouth.clone().applyMatrix4(leaf.group.matrixWorld), normal: leaf.knob.normal.clone().transformDirection(leaf.group.matrixWorld) };
    }
    return door;
  };
  // Puerta C: la del despacho del abuelo, al fondo del pasillo. Cerrada con llave (y la bocallave,
  // bajo el pomo); cuando se abre (house/study.js), gira hacia dentro del despacho como la A
  function studyDoor() {
    const d = L.DOOR_C, x = L.CORR.x0, hingeZ = d.z + d.w / 2;
    put(P.doorCasing(R, { w: d.w, h: d.h }), x, 0, hingeZ, Math.PI / 2);
    // (el marco de dentro lo pone el despacho, con sus lotes: se ve con la C cerrada y tú dentro)
    const leaf = P.doorLeaf(R, { w: d.w - 0.04, h: d.h - 0.03, glass: mats.doorGlass, hardware: 'knob', keyhole: true });
    leaf.group.userData.dynamic = true;
    for (const p of leaf.panes) p.userData.dynamic = true;
    mergeByMaterial(leaf.group);
    put(leaf.group, x - 0.035, 0, hingeZ - 0.02, Math.PI / 2, dynRoot);
    const handle = new THREE.Object3D();
    handle.position.set(d.w - 0.12, 1.0, 0);
    const edge = new THREE.Object3D();
    edge.position.set(d.w - 0.04, 1.0, 0);
    leaf.group.add(handle, edge);
    const door = addI(new HingeDoor({
      id: 'door-C', pivot: leaf.group, handle, edge, min: Math.PI / 2, max: Math.PI / 2 + THREE.MathUtils.degToRad(100),
      locked: true, audio, label: 'probar la puerta', damping: 2.2, grips: [],
      onMove: () => markShadowsNear(handle.getWorldPosition(_tmp), 3),
    }));
    door.onLocked = () => bus?.emit('door:locked', { id: 'door-C', position: door.getHandle(new THREE.Vector3()) });
    // el agujero del pomo y la bocallave, en el mundo (con la puerta cerrada) y en la hoja
    leaf.group.updateWorldMatrix(true, false);
    const M = leaf.group.matrixWorld;
    door.knob = { local: leaf.knob, mouth: leaf.knob.mouth.clone().applyMatrix4(M), normal: leaf.knob.normal.clone().transformDirection(M) };
    door.keyhole = leaf.keyhole; // { mouth, normal, inner } en coordenadas de la hoja
    door.leaf = leaf;
    return door;
  }

  // Puerta A: la del baño. Cerrada al empezar; se abre hacia dentro del baño
  const dA = L.DOOR_A, hingeZA = dA.z + dA.w / 2;
  put(P.doorCasing(R, { w: dA.w, h: dA.h }), L.CORR.x0, 0, hingeZA, Math.PI / 2);
  put(P.doorCasing(R, { w: dA.w, h: dA.h, depth: 0.022 }), L.BATH.x1, 0, dA.z - dA.w / 2, -Math.PI / 2);
  // (sin pomo: lleva el herraje de baño y sus cristales van aparte, porque revientan: bathdoor.js)
  const daLeaf = P.doorLeaf(R, { w: dA.w - 0.04, h: dA.h - 0.03, glass: mats.doorGlass, hardware: 'bath' });
  daLeaf.group.userData.dynamic = true;
  for (const p of daLeaf.panes) p.userData.dynamic = true;
  mergeByMaterial(daLeaf.group);
  put(daLeaf.group, L.CORR.x0 - 0.035, 0, hingeZA - 0.02, Math.PI / 2, dynRoot);
  const daHandle = new THREE.Object3D();
  daHandle.position.set(dA.w - 0.12, 1.0, 0);
  const daEdge = new THREE.Object3D();
  daEdge.position.set(dA.w - 0.04, 1.0, 0);
  daLeaf.group.add(daHandle, daEdge);
  const doorA = addI(new HingeDoor({
    id: 'door-A', pivot: daLeaf.group, handle: daHandle, edge: daEdge,
    min: Math.PI / 2, max: Math.PI / 2 + THREE.MathUtils.degToRad(103), audio, label: 'abrir la puerta', pushable: true, damping: 1.5, // bisagras flojas: sigue sola un poco
    grips: leverGrips(daLeaf.levers),
    onMove: () => markShadowsNear(daHandle.getWorldPosition(_tmp), 3),
  }));
  const doorC = studyDoor(); // con un pomo de loza igual al que le falta a la del baño
  const doorB = lockedDoor('door-B', L.DOOR_B, true);

  // Puerta del dormitorio: abierta hacia dentro, se puede cerrar
  put(P.doorCasing(R, { w: 0.9, h: 2.1, depth: 0.022 }), L.CORR.x1, 0, L.BED_DOOR.z0, -Math.PI / 2);
  put(P.doorCasing(R, { w: 0.9, h: 2.1, depth: 0.022 }), L.BED.x0, 0, L.BED_DOOR.z1, Math.PI / 2);
  const bdLeaf = P.doorLeaf(R, { w: 0.86, h: 2.07, glass: mats.doorGlass });
  bdLeaf.group.userData.dynamic = true;
  mergeByMaterial(bdLeaf.group);
  put(bdLeaf.group, 0.735, 0, -4.57, Math.PI / 2 - THREE.MathUtils.degToRad(112), dynRoot);
  const bdHandle = new THREE.Object3D();
  bdHandle.position.set(0.78, 1.0, 0);
  const bdEdge = new THREE.Object3D();
  bdEdge.position.set(0.86, 1.0, 0);
  bdLeaf.group.add(bdHandle, bdEdge);
  const bedDoor = addI(new HingeDoor({
    id: 'door-bedroom', pivot: bdLeaf.group, handle: bdHandle, edge: bdEdge,
    min: Math.PI / 2 - THREE.MathUtils.degToRad(118), max: Math.PI / 2, audio, label: 'mover la puerta', pushable: true, grips: leverGrips(bdLeaf.levers),
    onMove: () => markShadowsNear(bdHandle.getWorldPosition(_tmp), 3),
  }));

  // Portón (atrancado)
  put(P.frontDoor(R), 0, 0, 0.4, Math.PI);
  {
    const pivot = new THREE.Object3D();
    dynRoot.add(pivot);
    const handle = new THREE.Object3D();
    handle.position.set(-0.36, 1.0, 0.3);
    pivot.add(handle);
    const front = addI(new HingeDoor({ id: 'door-front', pivot, handle, min: 0, max: 0, locked: true, audio, label: 'abrir el portón', grips: GRIPS.frontDoor }));
    front.onLocked = () => bus?.emit('door:locked', { id: 'door-front', position: handle.getWorldPosition(new THREE.Vector3()) });
  }

  // Ventana y contraventana móvil
  const win = P.windowAssembly(R, { ...L.WINDOW, zi: L.BED.z1, zo: L.BED.z1 + L.EXT_T });
  staticRoot.add(win.group);
  dynRoot.attach(win.rightPivot);
  const shLeaf = win.rightPivot.children[0].children[0];
  mergeByMaterial(shLeaf);
  const shH = L.WINDOW.y1 - L.WINDOW.y0, shW = (L.WINDOW.x1 - L.WINDOW.x0) / 2;
  const shHandle = new THREE.Object3D();
  shHandle.position.set(shW - 0.05, shH * 0.5, 0.04);
  const shEdge = new THREE.Object3D();
  shEdge.position.set(shW, shH * 0.5, 0);
  shLeaf.add(shHandle, shEdge);
  const shadowAt = { a: 0 }; // ángulo de la contraventana en la última sombra de la luna
  const shutter = addI(new HingeDoor({
    id: 'shutter', pivot: win.rightPivot, handle: shHandle, edge: shEdge, min: -1.55, max: 0, audio, damping: 4, grips: GRIPS.shutter(shW, shH), gripNode: shLeaf,
    pushable: true, leafAngle: Math.PI, pushY: [0, shH], // la hoja sale hacia -X de su bisagra
    // la sombra de la luna se rehace solo si se ha movido algo que se note (el viento la mece
    // milésimas en cada fotograma: rehacerla siempre costaba un mapa de sombras cada dos)
    label: 'mover la contraventana', onMove: (d) => {
      if (!lights.moon?.castShadow || Math.abs(d.pivot.rotation.y - shadowAt.a) < 0.004) return;
      shadowAt.a = d.pivot.rotation.y;
      shadowDirty.add(lights.moon);
    },
  }));

  return { doorA, doorB, doorC, bedDoor, shutter, doorBGlass, daLeaf };
}
