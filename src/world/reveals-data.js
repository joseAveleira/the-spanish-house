// Marcas que solo se ven al acercar tu vela (dónde y qué). Fácil de retocar.
import * as THREE from 'three';
import * as L from './layout.js';
import { t as tr } from '../i18n.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const REVEALS = [
  // manitas de niño tiznadas junto a la puerta C (pasillo, pared oeste)
  { kind: 'handprints', width: 0.6, height: 0.75, position: V(L.CORR.x0 + 0.003, 0.95, -7.45), normal: V(1, 0, 0), seed: 3 },
  // una mano adulta que resbala hacia abajo cerca de la puerta B
  { kind: 'hand-drag', width: 0.35, height: 0.9, position: V(L.CORR.x1 - 0.003, 0.95, -7.8), normal: V(-1, 0, 0), seed: 5 },
  // escrito arañado encima de la cama del colchón enrollado
  { kind: 'writing', text: tr('NO APAGUÉIS LA VELA', 'KEEP THE CANDLE LIT'), width: 0.95, height: 0.24, position: V(L.BED.x1 - 0.003, 1.38, L.BED2_Z), normal: V(-1, 0, 0), seed: 7 },
  // y encima de la otra, junto al rosario y la muñeca: cómo hay que dejarla (rosary.js)
  { kind: 'writing', text: tr('QUE NO TE VEA', 'SHE MUST NOT SEE YOU'), width: 0.64, height: 0.18, position: V(L.BED.x1 - 0.003, 1.32, L.BED1_Z + 0.36), normal: V(-1, 0, 0), seed: 17 },
  // detrás de la puerta del dormitorio
  { kind: 'writing', text: tr('ELLA SIGUE AQUÍ', 'SHE IS STILL HERE'), width: 0.7, height: 0.2, position: V(L.BED.x0 + 0.003, 1.45, -3.85), normal: V(1, 0, 0), seed: 9 },
  // rayas contando días, junto al retrato de la comunión
  { kind: 'tally', width: 0.32, height: 0.22, position: V(3.35, 1.05, L.BED.z0 + 0.003), normal: V(0, 0, 1), seed: 11 },
  // huellas de pies descalzos en el polvo del zaguán, hacia el pasillo
  { kind: 'footprints', width: 0.5, height: 1.7, position: V(0.08, 0.002, -1.25), normal: V(0, 1, 0), rotation: 0, seed: 13 },
];

export function placeReveals(reveals) {
  for (const r of REVEALS) reveals.add(r);
}
