// El zaguán: reloj de pie parado a la hora de la muerte, banco, perchero que de lejos parece un
// hombre, jarrón con ramas secas, las dos bombillas colgadas (con su cordón) y la instalación
// eléctrica vista.
import * as L from '../layout.js';
import * as P from '../props.js';
import { findByName } from '../models.js';
import { HangingBulb } from '../../entities/bulb.js';

export function buildZaguan(H) {
  const { R, models, extra, put, block, blockObj, support, addI, staticRoot, dynRoot, audio, bus } = H;
  // Zaguán: reloj de pie parado a la hora de la muerte, banco, perchero, jarrón
  const clock = put(models.vintage_grandfather_clock_01.clone(), L.ZAGUAN.x0 + 0.195, 0, -1.2, Math.PI / 2);
  const hHand = findByName(clock, /HourHand/), mHand = findByName(clock, /MinuteHand/);
  if (hHand) hHand.rotation.z = -((3 + 17 / 60) / 12) * Math.PI * 2;
  if (mHand) mHand.rotation.z = -(17 / 60) * Math.PI * 2;
  blockObj(clock, 0.02);
  // Perchero de pie con abrigo, sombrero, bufanda y botas (tools/blender/coat): de lejos y
  // con poca luz parece un hombre quieto junto a la pared. Mira en diagonal hacia el
  // pasillo, que es desde donde se le ve al volver; el banco se corre hacia el portón.
  const coatFig = extra.coat_figure;
  const bench = put(models.painted_wooden_bench.clone(), L.ZAGUAN.x1 - 0.255, 0, coatFig ? -0.6 : -1.0, -Math.PI / 2);
  blockObj(bench, 0.02);
  support(bench, 0.46);
  if (coatFig) {
    put(coatFig, L.ZAGUAN.x1 - 0.27, 0, -1.47, -Math.PI * 0.72);
    block(L.ZAGUAN.x1 - 0.5, -1.72, L.ZAGUAN.x1, -1.22, 1.8); // poste, abrigo y botas
  } else put(P.coatRack(R), L.ZAGUAN.x1, 0, -1.05, -Math.PI / 2);
  const vase = put(models.antique_ceramic_vase_01.clone(), 0.78, 0, -1.95, 0.4);
  put(P.driedBranches(R), 0.78, 0, -1.95);
  blockObj(vase, 0);

  // Bombillas: la del zaguán vive (con parpadeos), la del pasillo está fundida
  const bulbArgs = { models, R, audio, bus, staticParent: staticRoot, dynParent: dynRoot, ceilingY: L.H_HALL };
  const bulbZ = new HangingBulb({ ...bulbArgs, id: 'zaguan', x: 0, z: -1.15, initial: 'on', autoBursts: true, seed: 1 });
  const bulbC = new HangingBulb({ ...bulbArgs, id: 'corridor', x: 0, z: -6.8, initial: 'dead', seed: 2 });
  const bulbs = [bulbZ, bulbC];
  for (const b of bulbs) addI(b.cord);
  // instalación vista: cordón trenzado sobre aisladores de carrete clavados en techo y pared
  const HH0 = L.H_HALL, cy = L.H_HALL - 0.009;
  staticRoot.add(P.wiring(R, [[0.02, cy, -1.15], [0.5, cy, -1.12], [0.93, cy, -1.1], [0.975, HH0 - 0.03, -1.09], [0.985, 2.4, -0.93], [0.985, 1.494, -0.42]],
    [{ axis: 'y', at: HH0, dir: -1 }, { axis: 'x', at: L.ZAGUAN.x1, dir: -1 }]));
  put(P.lightSwitch(R), L.ZAGUAN.x1 - 0.001, 1.46, -0.42, -Math.PI / 2);
  staticRoot.add(P.wiring(R, [[-0.585, cy, -2.0], [-0.585, cy, -4.5], [-0.585, cy, -6.62], [-0.57, cy, -6.74], [-0.5, cy, -6.79], [-0.3, cy, -6.8], [-0.02, cy, -6.8]],
    [{ axis: 'y', at: HH0, dir: -1 }]));

  return { bulbZ, bulbC, bulbs };
}
