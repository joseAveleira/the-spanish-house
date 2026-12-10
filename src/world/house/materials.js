// Texturas pintadas y materiales propios de la casa (los de las piezas: props.js; los PBR de
// Poly Haven: materials.js). Devuelve R = { lib, simple, tex, mats }, lo que reciben todas
// las piezas.
import * as THREE from 'three';
import * as T from '../textures.js';
import { setGlowTexture } from '../fx.js';
import { t as tr } from '../../i18n.js';

export async function houseMaterials({ lib, simple, onProgress, tick }) {
  // ------------------------------------------------------------------ texturas
  onProgress(0.03, tr('Encalando paredes…', 'Whitewashing the walls…'));
  await tick();
  const tex = {
    velvet: T.velvetTexture(), inri: T.inriTexture(), crochet: T.crochetTextures(), ticking: T.tickingTexture(),
    blanket: T.blanketTexture(), rush: T.rushTextures(), doily: T.doilyTextures(), plaid: T.plaidTexture(),
    rug: T.ragRugTexture(), dots: T.dotsTexture(), dollFace: T.dollFaceTexture(), mantle: T.mantleTexture(),
    halo: T.haloTexture(), card: T.memorialCardTexture(), calendar: T.calendarTexture(), plaque: T.plaqueTexture(),
    animas: T.animasTexture(), sky: T.nightSkyTexture(), beads: T.beadStripTexture(), glow: T.glowTexture(),
    hammered: T.hammeredGlassNormal(), spiral: T.spiralTexture(), linen: T.linenTexture(), towel: T.linenTexture('#8a2a2a'),
    matchbox: T.matchboxTexture(),
  };
  await tick();
  tex.portraits = {
    abuela: T.portraitTexture('abuela', 3),
    abuelo: T.portraitTexture('abuelo', 5),
    comunion: T.portraitTexture('comunion', 9),
  };
  tex.loosePhoto = T.loosePhotoTexture(tex.portraits.comunion, 17);
  setGlowTexture(tex.glow);
  for (const t of [tex.crochet.map, tex.crochet.normalMap]) t.repeat.set(1 / 0.3, 1 / 0.3);
  tex.ticking.repeat.set(4, 1);
  const tickRoll = tex.ticking.clone();
  tickRoll.repeat.set(6, 3);
  tex.linen.repeat.set(6, 2);
  onProgress(0.12, tr('Haciendo las camas…', 'Making the beds…'));
  await tick();

  const linenN = lib.pbr('rough_linen', 0.25).normalMap;
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const mats = {
    crossWood: lib.standard('wood_table_worn', { tile: 0.5, color: 0x4a3020, roughness: 0.75, name: 'crossWood' }),
    beads: std({ name: 'beads', color: 0x1e120b, roughness: 0.35 }),
    ticking: std({ name: 'ticking', map: tex.ticking, roughness: 0.95 }),
    tickingRoll: std({ name: 'tickingRoll', map: tickRoll, roughness: 0.95, normalMap: linenN }),
    spiral: std({ name: 'spiral', map: tex.spiral, roughness: 0.95 }),
    blanket: std({ name: 'blanket', map: tex.blanket, roughness: 1, normalMap: linenN }),
    crochet: std({ name: 'crochet', map: tex.crochet.map, normalMap: tex.crochet.normalMap, roughness: 0.95 }),
    sheet: std({ name: 'sheet', map: tex.linen, normalMap: linenN, roughness: 0.9 }),
    dress: std({ name: 'dress', map: tex.dots, roughness: 0.7 }),
    dollSkin: std({ name: 'dollSkin', color: 0xefd0bb, roughness: 0.35 }),
    dollFace: std({ name: 'dollFace', map: tex.dollFace, roughness: 0.35 }),
    flower: std({ name: 'flower', color: 0xb5121b, roughness: 0.8 }),
    mantle: std({ name: 'mantle', map: tex.mantle, roughness: 0.6 }),
    halo: std({ name: 'halo', map: tex.halo, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.7, roughness: 0.35, color: 0xd8b860 }),
    glass: std({ name: 'domeGlass', color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.12, depthWrite: false }),
    towel: std({ name: 'towel', map: tex.towel, normalMap: linenN, roughness: 0.95, side: THREE.DoubleSide }),
    chairWood: lib.standard('wood_table_worn', { tile: 0.8, color: 0x3a2c22, roughness: 0.8, name: 'chairWood' }),
    rush: std({ name: 'rush', map: tex.rush.map, normalMap: tex.rush.normalMap, roughness: 1 }),
    trunkWood: lib.standard('wood_shutter', { tile: 1.0, color: 0x8a6a50, name: 'trunkWood' }),
    redGlass: new THREE.MeshBasicMaterial({ name: 'redGlass', color: 0x8a120a, transparent: true, opacity: 0.72, depthWrite: false }), // sin luz: brilla por dentro (la roja de al lado la quemaba a rosa)
    doorWood: lib.standard('wood_table_worn', { tile: 1.0, color: 0x6e5240, name: 'doorWood' }),
    frontWood: lib.standard('wood_shutter', { tile: 1.4, color: 0x7a5a42, name: 'frontWood' }),
    windowWood: lib.standard('wood_table_worn', { tile: 0.8, color: 0x56604c, name: 'windowWood' }),
    shutterWood: lib.standard('wood_shutter', { tile: 1.2, color: 0x907058, name: 'shutterWood' }),
    windowGlass: std({ name: 'windowGlass', color: 0x2a3a50, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false }),
    sky: new THREE.MeshBasicMaterial({ name: 'sky', map: tex.sky, fog: false, color: 0x9aaad0 }),
    beads2: std({ name: 'beads2', map: tex.beads, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.45 }),
    wool: std({ name: 'wool', color: 0x151312, roughness: 1, normalMap: linenN }),
    beret: std({ name: 'beret', color: 0x0f1117, roughness: 1 }),
    cable: std({ name: 'cable', color: 0x2a1e16, roughness: 0.9 }),
    cord: std({ name: 'cord', color: 0x7a6a56, roughness: 1 }),
    calendar: std({ name: 'calendar', map: tex.calendar, roughness: 0.9, side: THREE.DoubleSide }),
    card: std({ name: 'card', map: tex.card, roughness: 0.85 }), // dos caras (props.memorialCard)
    mourning: std({ name: 'mourning', color: 0x0b0a0a, roughness: 0.92, side: THREE.DoubleSide, normalMap: linenN }),
    plaid: std({ name: 'plaid', map: tex.plaid, roughness: 1 }),
    // la jarapa: trama con su normal (tesela alineada con las pasadas), flecos con recorte alfa y sin
    // sombra propia (va pegada al suelo); debajo, su sombra de contacto
    rug: Object.assign(std({ name: 'rug', map: tex.rug.map, normalMap: tex.rug.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.96, alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, envMapIntensity: 0.8 }), { userData: { noShadow: true } }),
    rugShadow: new THREE.MeshBasicMaterial({ name: 'rugShadow', map: tex.rug.shadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    doily: std({ name: 'doily', map: tex.doily.map, normalMap: tex.doily.normalMap, normalScale: new THREE.Vector2(1.3, 1.3), alphaTest: 0.5, alphaToCoverage: true, roughness: 0.92, side: THREE.DoubleSide }),
    doilyShadow: new THREE.MeshBasicMaterial({ name: 'doilyShadow', map: tex.doily.shadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }),
    branch: std({ name: 'branch', color: 0x6a5238, roughness: 1 }),
    plaque: std({ name: 'plaque', map: tex.plaque, roughness: 0.3, metalness: 0.1 }),
    doorGlass: std({ name: 'doorGlass', color: 0x15171a, roughness: 0.3, normalMap: tex.hammered, normalScale: new THREE.Vector2(0.65, 0.65) }), // menos destellos (en VR parpadean)
    matchLabel: std({ name: 'matchLabel', map: tex.matchbox, roughness: 0.8 }),
    matchSide: std({ name: 'matchSide', color: 0x5a3a2a, roughness: 1 }),
    photo: std({ name: 'loosePhoto', map: tex.loosePhoto, roughness: 0.55 }),
    cobweb: std({ name: 'cobweb', map: T.cobwebTexture(5), color: 0xd6cec2, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, roughness: 1 }),
  };
  return { lib, simple, tex, mats };
}
