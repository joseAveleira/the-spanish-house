// Planta de la casa (metros). Y es la altura; el jugador empieza en el zaguán
// mirando hacia -Z, por el pasillo.
//
//              z=-10  ┌─cortina─┐  (cocina a oscuras detrás)
//                     │         │ puerta B (luz detrás)
//            puerta C │         │
//                     │ pasillo ├───────────────┐
//              ánimas │         │   dormitorio   │ (camas contra x=5)
//                     │         ╡ puerta abierta │
//            puerta A │         │                │
//              z=-2.2 ┌┘         └┐───ventana──────┘ z=-2.5
//                     │  zaguán   │
//              z=0    └──portón───┘

export const H_HALL = 2.7;
export const H_BED = 2.8;
export const WALL_T = 0.15;
export const EXT_T = 0.45;

export const ZAGUAN = { x0: -1.0, x1: 1.0, z0: -2.2, z1: 0 };
export const CORR = { x0: -0.6, x1: 0.6, z0: -10, z1: -2.2 };
export const BED = { x0: 0.75, x1: 5.0, z0: -7.5, z1: -2.5 };

export const BED_DOOR = { z0: -5.45, z1: -4.55, h: 2.1 };
export const END_DOOR = { x0: -0.45, x1: 0.45, h: 2.05 };
export const FRONT_DOOR = { x0: -0.55, x1: 0.55, h: 2.2 };
export const WINDOW = { x0: 3.25, x1: 4.15, y0: 0.95, y1: 2.15 };

// Puertas del pasillo (centro z, ancho, alto). La A da al baño y se abre; C y B, cerradas.
export const DOOR_A = { z: -3.4, w: 0.82, h: 2.05, side: 'west' };
// Baño (detrás de la puerta A): azulejos, lavabo con el ratón y el retrete de cisterna alta
export const BATH = { x0: -2.35, x1: -0.75, z0: -4.45, z1: -2.35 };
export const H_BATH = 2.6;
export const DOOR_C = { z: -8.2, w: 0.82, h: 2.05, side: 'west' };
export const DOOR_B = { z: -8.6, w: 0.82, h: 2.05, side: 'east' };
// Despacho del abuelo (tras la puerta C) y, al sur, pegada al baño, la alcoba tapiada: su hueco
// (ALCOVE_DOOR, en la pared sur del despacho) es un tabique de ladrillo
export const STUDY = { x0: -4.0, x1: -0.75, z0: -9.85, z1: -6.2 };
export const H_STUDY = 2.75;
export const ALCOVE = { x0: -4.0, x1: -1.6, z0: -6.05, z1: -4.6 };
export const H_ALCOVE = 2.45;
export const ALCOVE_DOOR = { x: -2.7, w: 0.76, h: 1.9 };
// el ventanuco de la alcoba que daba a la calle (muro exterior oeste, de 45 cm), también tapiado
export const ALCOVE_WINDOW = { z: -5.3, w: 0.52, y0: 0.78, y1: 1.44 };

// Camas (centro z) y mesilla entre ambas
export const BED1_Z = -5.78;
export const BED2_Z = -4.22;
export const NIGHTSTAND = { x: 4.74, z: -5.0 };

export const SPAWN = { x: 0, z: -0.55, yaw: 0 };

// Zonas transitables para el centro de la cabeza (ya descontado el radio).
export const WALKABLE = [
  { x0: -0.8, x1: 0.8, z0: -2.0, z1: -0.2 }, // zaguán
  { x0: -0.4, x1: 0.4, z0: -9.62, z1: -1.9 }, // pasillo (se para ante la cortina)
  { x0: 0.3, x1: 1.05, z0: -5.27, z1: -4.73 }, // hueco de la puerta del dormitorio
  { x0: 0.95, x1: 4.8, z0: -7.3, z1: -2.7 }, // dormitorio
  { x0: -1.05, x1: -0.3, z0: -3.62, z1: -3.18 }, // hueco de la puerta del baño
  { x0: -2.15, x1: -0.95, z0: -4.25, z1: -2.55 }, // baño
  // (closed: no se pisan hasta que se abren: openArea; el hueco de la C se vuelve a cerrar si la
  // puerta queda cerrada con llave: closeArea)
  { x0: -1.05, x1: -0.3, z0: DOOR_C.z - 0.22, z1: DOOR_C.z + 0.22, area: 'studyDoor', closed: true }, // hueco de la puerta C
  { x0: STUDY.x0 + 0.2, x1: STUDY.x1 - 0.2, z0: STUDY.z0 + 0.2, z1: STUDY.z1 - 0.2, area: 'study', closed: true }, // despacho
  { x0: ALCOVE_DOOR.x - 0.16, x1: ALCOVE_DOOR.x + 0.16, z0: STUDY.z1 - 0.3, z1: ALCOVE.z0 + 0.3, area: 'alcove', closed: true }, // el boquete del tabique
  { x0: ALCOVE.x0 + 0.2, x1: ALCOVE.x1 - 0.2, z0: ALCOVE.z0 + 0.2, z1: ALCOVE.z1 - 0.2, area: 'alcove', closed: true }, // alcoba
];

// Hueco libre entre paredes (habitaciones y sus uniones), con su techo o dintel (h).
// Sirve para que la vela y las manos no atraviesen paredes y para no "ver" objetos de
// otra habitación a través del tabique.
export const OPEN_SPACE = [
  { ...ZAGUAN, h: H_HALL }, { ...CORR, h: H_HALL }, { ...BED, h: H_BED },
  { x0: CORR.x0, x1: CORR.x1, z0: CORR.z1 - 0.15, z1: CORR.z1 + 0.15, h: H_HALL }, // zaguán ↔ pasillo
  { x0: CORR.x1 - 0.15, x1: BED.x0 + 0.15, z0: BED_DOOR.z0, z1: BED_DOOR.z1, h: BED_DOOR.h }, // puerta del dormitorio
  { x0: FRONT_DOOR.x0, x1: FRONT_DOOR.x1, z0: ZAGUAN.z1 - 0.15, z1: ZAGUAN.z1 + 0.38, h: FRONT_DOOR.h }, // hueco del portón (muro grueso)
  { ...BATH, h: H_BATH },
  // puerta del baño: con la puerta cerrada este hueco no cuenta (setDoorOpen)
  { x0: BATH.x1 - 0.15, x1: CORR.x0 + 0.15, z0: DOOR_A.z - DOOR_A.w / 2, z1: DOOR_A.z + DOOR_A.w / 2, h: DOOR_A.h, door: 'bath', closed: true },
  // despacho (tras la puerta C) y su puerta; la alcoba tapiada y el boquete del tabique, cuando lo hay
  { ...STUDY, h: H_STUDY },
  { x0: STUDY.x1 - 0.15, x1: CORR.x0 + 0.15, z0: DOOR_C.z - DOOR_C.w / 2, z1: DOOR_C.z + DOOR_C.w / 2, h: DOOR_C.h, door: 'study', closed: true },
  { ...ALCOVE, h: H_ALCOVE, door: 'alcove', closed: true },
  { x0: ALCOVE_DOOR.x - ALCOVE_DOOR.w / 2, x1: ALCOVE_DOOR.x + ALCOVE_DOOR.w / 2, z0: STUDY.z1 - 0.15, z1: ALCOVE.z0 + 0.15, h: ALCOVE_DOOR.h, door: 'alcove', closed: true },
];
export function setDoorOpen(name, open) {
  for (const r of OPEN_SPACE) if (r.door === name) r.closed = !open;
}
// una zona que ya se puede pisar (la puerta C abierta, el tabique roto)
export function openArea(name) {
  for (const r of WALKABLE) if (r.area === name) r.closed = false;
}
// y una que deja de pisarse (el hueco de la C, con la puerta cerrada con llave)
export function closeArea(name) {
  for (const r of WALKABLE) if (r.area === name) r.closed = true;
}
// m > 0 exige estar m metros dentro; m < 0 tolera asomar |m| metros a la pared
export const inOpenSpace = (x, z, m = 0) => {
  for (let i = 0; i < OPEN_SPACE.length; i++) {
    const r = OPEN_SPACE[i];
    if (r.closed) continue;
    if (x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m) return true;
  }
  return false;
};
// ¿Hay línea de visión en planta entre a y b? (muestras cada 4 cm; para antes del final
// porque tiradores y cordones pueden estar pegados a la pared)
export function lineOfSight(a, b, endSlack = 0.08) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
  const n = Math.ceil(len / 0.04), tEnd = Math.max(0, 1 - endSlack / Math.max(len, 1e-6));
  for (let i = 1; i <= n; i++) {
    const t = (i / n) * tEnd;
    if (!inOpenSpace(a.x + dx * t, a.z + dz * t, -0.03)) return false;
  }
  return true;
}
