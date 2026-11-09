// Lo que cuelga de las paredes: retratos ovalados (cristal de verdad, papel mate), estampas y
// fotos de época, el óleo de las Ánimas con su craquelado, el Sagrado Corazón, las sombras
// de los cuadros con tu vela y la repisa de la lamparilla de ánimas.
import * as THREE from 'three';
import * as L from '../layout.js';
import * as T from '../textures.js';
import * as P from '../props.js';
import { Flame } from '../fx.js';
import { mesh } from '../geometry.js';
import { replaceMaterial } from '../models.js';
import { WALL_FRAMES, hangPrints, hangFromNail, glassMat, prepOvalGlass, frameShadows } from '../decor.js';

export function buildPictures(H) {
  const { R, models, imgs, craq, put, dynRoot, anchorWorld } = H;
  const { tex } = R;
  // Retratos ovalados: el marco de Poly Haven ya trae su cristal abombado; ahora es cristal de
  // verdad (solo suma el brillo de la vela) y el retrato, papel mate. Cuelgan de un clavo.
  // (el marco mira hacia +z en su modelo: ry orienta el frente hacia la estancia)
  const F = Object.fromEntries(WALL_FRAMES.map((f) => [f.id, f]));
  const hangOnWall = (body, f, o) => put(hangFromNail(R, body, { w: f.w, h: f.h, oval: !!f.oval, ...o }), f.pos[0], f.pos[1], f.pos[2], f.ry);
  const noMaps = (n) => { n.normalMap = null; n.roughnessMap = null; n.metalnessMap = null; return n; }; // los mapas eran de otra obra
  prepOvalGlass(models.hanging_picture_frame_03);
  const portraitMats = {};
  const portrait = (kind, lean, tilt = 0) => {
    const f = models.hanging_picture_frame_03.clone();
    replaceMaterial(f, /artwork/i, (m) => { const n = noMaps(m.clone()); n.map = tex.portraits[kind]; n.roughness = 0.88; portraitMats[kind] = n; return n; });
    replaceMaterial(f, /glass/i, () => glassMat(R));
    return hangOnWall(f, F[kind], { lean, tilt, nailUp: 0.07, eyeDown: 0.2, eyeX: 0.1 });
  };
  portrait('comunion', 0.025);
  portrait('abuela', 0.02, -0.012);
  portrait('abuelo', 0.022, 0.01);
  hangPrints(R, imgs, put); // estampas y fotos de época (decor.js)

  // Cuadro de las Ánimas (óleo, sin cristal): barniz viejo con craquelado
  const animas = models.fancy_picture_frame_01.clone();
  replaceMaterial(animas, /canvas/i, (m) => {
    const n = noMaps(m.clone());
    n.map = tex.animas;
    // el relieve, a media resolución (lo que se ve de las grietas es la mugre, en el color)
    const hc = T.makeCanvas(512, 512);
    hc.getContext('2d').drawImage(craq.height, 0, 0, 512, 512);
    n.normalMap = T.canvasTexture(T.normalFromHeight(hc, 1.0), { srgb: false, flipY: false, aniso: 4 });
    n.normalScale = new THREE.Vector2(0.1, -0.1); // flipY=false (como glTF): la v va hacia abajo
    n.roughness = 0.5; // barniz viejo: la vela y la lamparilla brillan en él, sin destellos
    return n;
  });
  hangOnWall(animas, F.animas, { lean: 0.025, nailUp: 0.08 });
  if (imgs.sagrado_corazon) { // lámina de papel bajo cristal, en el marco dorado girado en vertical
    const sc = models.fancy_picture_frame_01.clone();
    const scTex = T.rotatedPrintTexture(imgs.sagrado_corazon);
    replaceMaterial(sc, /canvas/i, (m) => { const n = noMaps(m.clone()); n.map = scTex; n.roughness = 0.9; return n; });
    sc.add(mesh(new THREE.PlaneGeometry(0.539, 0.4), glassMat(R), -0.0004, -0.001, 0.009, { cast: false })); // lienzo a 6,6 mm
    sc.rotation.z = Math.PI / 2;
    const body = new THREE.Group();
    body.add(sc);
    hangOnWall(body, F.sagrado, { lean: 0.03 });
  }
  // sombras de los cuadros con la vela de la mano (decor.js): se mueven con la llama
  const pictureShadows = frameShadows();
  if (pictureShadows) dynRoot.add(pictureShadows.mesh);
  const shelf = P.lamparillaShelf(R);
  put(shelf.group, L.CORR.x0, 1.13, -5.6, Math.PI / 2);
  const lampFlameFx = new Flame({ seed: 7, height: 0.022, width: 0.01, glowSize: 0.2, glowColor: 0xff4020, glowOpacity: 0.6, intensity: 2.0 });
  lampFlameFx.group.position.copy(anchorWorld(shelf.anchor));
  dynRoot.add(lampFlameFx.group);

  return { portraitMats, pictureShadows, lampFlameFx };
}
