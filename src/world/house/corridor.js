// Fondo del pasillo y techos: la cortina de canutillos, la cocina a oscuras con su figura, las
// telarañas de las esquinas y las arañas patilargas.
import * as THREE from 'three';
import * as L from '../layout.js';
import * as T from '../textures.js';
import * as P from '../props.js';
import { CFG } from '../../config.js';
import { Spiders } from '../../entities/spiders.js';

export function buildCorridor(H) {
  const { R, dynRoot, bus } = H;
  // Cortina de canutillos y la cocina a oscuras
  const curtain = P.stripCurtain(R, { x0: L.END_DOOR.x0, x1: L.END_DOOR.x1, top: L.END_DOOR.h - 0.02, z: L.CORR.z0 - 0.02 });
  dynRoot.add(curtain.group);
  bus?.on('curtain:gust', ({ strength = 0.5 } = {}) => curtain.kick(strength));
  const figure = P.figure();
  figure.position.set(0.15, 0, -11.35);
  dynRoot.add(figure);
  const kwin = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.8), new THREE.MeshBasicMaterial({ map: T.kitchenWindowTexture(), color: 0xa8b8e8 }));
  kwin.position.set(0.15, 1.45, -12.59);
  dynRoot.add(kwin);

  // Telarañas en las esquinas del techo y junto a las vigas
  // entre la viga maestra y la primera vigueta del dormitorio solo quedan 7 cm: las
  // telarañas de ese muro van en el siguiente entrevigado, contra la vigueta (architecture.js)
  const HH = L.H_HALL, HB = L.H_BED, BEAM_Z = -2.925;
  dynRoot.add(P.cobwebs(R, [
    { corner: [L.ZAGUAN.x0, L.ZAGUAN.z1], dir: [1, -1], y: HH },
    { corner: [L.ZAGUAN.x1, L.ZAGUAN.z1], dir: [-1, -1], y: HH, h: 0.4, inset: 0.2 },
    { corner: [L.ZAGUAN.x0, L.ZAGUAN.z0], dir: [1, 1], y: HH },
    { corner: [L.CORR.x0, L.CORR.z0], dir: [1, 1], y: HH, h: 0.42, inset: 0.22 },
    { corner: [L.CORR.x1, L.CORR.z0], dir: [-1, 1], y: HH },
    { corner: [L.BED.x0, L.BED.z0], dir: [1, 1], y: HB, h: 0.45, inset: 0.24 },
    { corner: [L.BED.x1, L.BED.z0], dir: [-1, 1], y: HB },
    { corner: [L.BED.x1, BEAM_Z], dir: [-1, -1], y: HB, h: 0.38, inset: 0.2 },
    { corner: [L.BED.x0, BEAM_Z], dir: [1, -1], y: HB },
    { corner: [L.BED.x1, -6.57], dir: [-1, 0.6], y: HB - 0.15, h: 0.22, inset: 0.12 },
    { corner: [L.BED.x0, -3.47], dir: [1, -0.6], y: HB - 0.15, h: 0.22, inset: 0.12 },
  ]));

  // Arañas patilargas a tamaño real (entities/spiders.js): por la pared junto a las velas
  // de la cómoda, junto al cuadro de las ánimas y su lamparilla, por el techo del pasillo
  // y colgadas en su maraña en algunos rincones. Huyen de la llama, las manos y la cara
  // (main.js les da getThreats). Los orígenes van justo sobre la superficie.
  const SE = 0.001;
  const spiders = new Spiders({
    parent: dynRoot,
    quality: CFG.quality,
    spots: [
      { id: 'commode-wall', mode: 'surface', origin: [1.17, 1.3, L.BED.z1 - SE], normal: [0, 0, -1], u: [1, 0, 0], w: 0.4, h: 0.56, count: 2 },
      { id: 'animas-wall', mode: 'surface', origin: [L.CORR.x0 + SE, 1.32, -6.3], normal: [1, 0, 0], u: [0, 0, 1], w: 0.36, h: 0.6, count: 1 },
      { id: 'corr-ceiling', mode: 'surface', origin: [-0.2, HH - SE, -5.0], normal: [0, -1, 0], u: [0, 0, 1], w: 0.6, h: 0.4, count: 1 },
      { id: 'bed-corner', mode: 'web', corner: [L.BED.x0, HB, BEAM_Z], dirs: [[1, 0, 0], [0, 0, -1], [0, -1, 0]], size: 0.22, count: 2 }, // pared, vigueta y techo
      { id: 'zaguan-corner', mode: 'web', corner: [L.ZAGUAN.x1, HH, L.ZAGUAN.z0], dirs: [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], size: 0.22, count: 1 },
      { id: 'bath-corner', mode: 'web', corner: [L.BATH.x0, L.H_BATH, L.BATH.z0], dirs: [[1, 0, 0], [0, 0, 1], [0, -1, 0]], size: 0.24, count: 1 },
    ],
  });

  return { curtain, figure, spiders };
}
