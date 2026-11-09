// Utilidades compartidas por las piezas.
import * as THREE from 'three';

export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export const _ni = (g) => { const o = g.index ? g.toNonIndexed() : g; o.clearGroups(); return o; };
