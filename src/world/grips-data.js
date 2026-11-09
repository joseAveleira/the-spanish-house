// Por dónde se coge cada cosa de la casa en VR: formas de interaction/grips.js en las
// coordenadas locales de cada objeto (o de su nodo), medidas sobre los modelos. Con ellas la
// mano se coloca en el asa, la manilla o la cintura de la muñeca y cierra los dedos justo
// hasta tocar. Para retocar una: mover sus puntos aquí (las medidas, en metros).
import { G } from '../interaction/grips.js';

const V = (v, dz = 0) => [v.x, v.y, v.z + dz];

// manivelas de una hoja de puerta (props.doorLeaf → levers); dz: si la hoja está desplazada
// respecto a la bisagra que gira (puertas falsas B y C)
export const leverGrips = (levers, dz = 0) => levers.map((l) => G.bar(V(l.a, dz), V(l.b, dz), l.r));

export const GRIPS = {
  // ---------------------------------------------------------------- dormitorio
  // muñeca sentada (modelo de Blender): por la cintura, por la cabeza o por una pierna
  doll: [
    G.lathe([0, 0.06, -0.006], 'y', [[0, 0.06], [0.016, 0.047], [0.06, 0.044], [0.075, 0.056], [0.1, 0.062]], { margin: 0.045 }),
    G.ball([-0.008, 0.25, -0.011], 0.052),
    G.bar([-0.028, 0.032, 0.06], [-0.028, 0.022, 0.175], 0.016),
    G.bar([0.032, 0.032, 0.06], [0.032, 0.022, 0.175], 0.016),
  ],
  dollFallback: [G.cyl('auto', 'y', 0.045, 0.08)],
  // rosario colgado: por arriba, por la ristra o por la cruz
  rosary: [
    G.pinch([0, -0.004, 0], [0.01, 0.01, 0.01]),
    G.pinch([0, -0.15, 0], [0.006, 0.24, 0.006]),
    G.pinch([0, -0.3, 0], [0.028, 0.045, 0.006]),
  ],
  matchbox: [G.pinch('auto', [0.055, 0.016, 0.037])],
  // despertador: el cuerpo redondo (de canto) o el asa de arriba
  alarm: [
    G.cyl([0, 0.068, 0.009], 'z', 0.062, 0.06),
    G.bar([-0.018, 0.163, 0.0065], [0.018, 0.163, 0.0065], 0.006),
  ],
  // gafas: por una patilla o por el puente
  spectacles: [
    G.pinch([0.075, 0.012, -0.09], [0.008, 0.008, 0.07]),
    G.pinch([-0.075, 0.012, -0.09], [0.008, 0.008, 0.07]),
    G.pinch([0, 0.006, -0.004], [0.018, 0.012, 0.008]),
  ],
  photo: [G.pinch('auto', [0.09, 0.0015, 0.12], { edge: true })], // por el canto
  card: [G.pinch('auto', [0.09, 0.135, 0.002], { edge: true })],
  // quinqué: por el cuello entre el pie y el depósito (los dedos se apoyan en lo que ensancha)
  oilLamp: [G.lathe([0, 0.085, 0], 'y', [[0, 0.072], [0.01, 0.044], [0.015, 0.033], [0.02, 0.0265], [0.03, 0.0228], [0.065, 0.0225], [0.075, 0.03], [0.085, 0.0445], [0.09, 0.0576], [0.105, 0.072]], { margin: 0.045 })],
  // jarra: por el asa (o abrazando la panza)
  jug: [
    G.bar([-0.1435, 0.075, 0], [-0.1435, 0.13, 0], 0.0095),
    G.cyl([0, 0.1, 0], 'y', 0.083, 0.13),
  ],
  chamberPot: [G.bar([0.145, 0.045, 0], [0.145, 0.095, 0], 0.008)],
  // mecedora: el canto de arriba del respaldo (coordenadas del pivote)
  rocker: [G.bar([-0.17, 0.08, -0.155], [0.17, 0.08, -0.155], 0.019)],
  // cajones: perillas (coordenadas del cajón, que en la cómoda está a escala 0,8)
  drawerNightstand: [G.pinch([0, 0.002, 0.04], [0.046, 0.046, 0.022])],
  drawerCommodeTop: [G.pinch([0.3147, 0, -0.015], [0.037, 0.037, 0.031]), G.pinch([-0.3147, 0, -0.015], [0.037, 0.037, 0.031])],
  drawerCommode: [G.pinch([0.2566, 0, -0.005], [0.037, 0.037, 0.012]), G.pinch([-0.2566, 0, -0.005], [0.037, 0.037, 0.012])],
  // portón (en el mundo: su bisagra está en el origen): la llave en la cerradura y la tranca
  frontDoor: [
    G.pinch([-0.36, 0.94, 0.275], [0.06, 0.06, 0.014]),
    G.bar([-0.5, 1.3, 0.275], [0.5, 1.3, 0.275], 0.038),
  ],
  // contraventana: el canto libre de la hoja (coordenadas de la hoja)
  shutter: (leafW, leafH) => [G.bar([leafW - 0.012, leafH * 0.3, 0], [leafW - 0.012, leafH * 0.7, 0], 0.016)],
  // puertas del armario: el canto libre (coordenadas de la puerta; side: hacia dónde abre)
  wardrobeDoor: (freeX, side, zc) => [G.bar([freeX + side * 0.028, -0.16, zc], [freeX + side * 0.028, 0.16, zc], 0.018)],

  // ---------------------------------------------------------------- puerta del baño
  // el pomo de loza (coordenadas del pomo: base del cuello en el origen, hacia fuera +Z)
  bathKnob: [G.ball([0, 0, 0.031], 0.025)],
  // la puerta sin pomo: los dedos van a la roseta (y por dentro, a la palomilla); con el pomo
  // puesto, al pomo por fuera y a la punta del cuadradillo por dentro (coordenadas de la hoja)
  bathDoorNoKnob: (k) => [
    G.pinch([k.mouth.x, k.mouth.y, k.mouth.z - 0.003], [0.056, 0.056, 0.012]),
    G.pinch([k.inner.x, k.inner.y, k.inner.z + 0.003], [0.056, 0.056, 0.012]),
  ],
  bathDoorKnob: (k) => [
    G.ball([k.mouth.x, k.mouth.y, k.mouth.z + 0.031], 0.025),
    G.pinch([k.inner.x, k.inner.y, k.inner.z - 0.016], [0.012, 0.012, 0.03]),
  ],
  // la puerta C sin su pomo: la roseta (coordenadas de su bisagra: la hoja va dz por delante)
  knobDoorNoKnob: (k, dz = 0) => [G.pinch([k.mouth.x, k.mouth.y, k.mouth.z - 0.003 + dz], [0.056, 0.056, 0.012])],
  // la llave de la C, por la anilla (props/key.js: eje +Z de la punta a la anilla)
  oldKey: [G.pinch([0, 0, 0.088], [0.0065, 0.034, 0.036])],
  // la escopeta: por la garganta de la culata (y, para descolgarla, por el guardamanos)
  shotgun: [G.bar([0, 0.026, -0.02], [0, 0.018, 0.06], 0.017), G.bar([0, 0.03, -0.3], [0, 0.03, -0.42], 0.016)],
  // el barrote de la alcoba: a lo largo
  ironBar: [G.bar([0, 0, -0.25], [0, 0, 0.12], 0.0095)],

  // ---------------------------------------------------------------- baño
  aftershave: [G.box([0, 0.06, 0], [0.072, 0.11, 0.034], 'y')],
  shavingBrush: [G.cyl([0, 0.035, 0], 'y', 0.014, 0.06)],
  shavingStick: [G.cyl('auto', 'y', 0.016, 0.07)],
  razor: [G.bar([0.022, 0.006, 0], [0.096, 0.006, 0], 0.0065)],
  bladeBox: [G.pinch('auto', [0.055, 0.011, 0.03])],
  wrench: [G.bar([0, 0, -0.085], [0, 0, 0.045], 0.011)],
  glass: [G.lathe([0, 0, 0], 'y', [[0.004, 0.0265], [0.09, 0.031]], { margin: 0.03 })],
  soap: [G.pinch([0, 0.009, 0], [0.068, 0.018, 0.044])],
  comb: [G.pinch([0, 0.0013, 0], [0.13, 0.0026, 0.017], { edge: true })],
};
