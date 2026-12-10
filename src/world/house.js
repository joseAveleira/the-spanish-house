// Monta la casa: arquitectura, atrezo, modelos, luces, efectos y objetos interactivos.
// Cada zona se monta en su módulo de world/house/ (doors, bedroom, pictures, zaguan,
// corridor, bathroom, lighting, candles) con las herramientas de context.js; aquí se reparten
// los pasos, se anima lo que se mueve (update) y se devuelve una API pequeña (ver el return)
// que usan el jugador, el director, las zonas, el audio y el sistema de interacción.
import * as THREE from 'three';
import * as L from './layout.js';
import { TUNING } from '../tuning.js';
import { t as tr } from '../i18n.js';
import { createMaterialLibrary, simpleMaterials } from './materials.js';
import * as T from './textures.js';
import { buildArchitecture } from './architecture.js';
import { loadModels, loadOptionalModels, loadImage } from './models.js';
import { makeFlicker } from './fx.js';
import { StaticBatcher } from './geometry.js';
import { DECOR_IMAGES, glassMat, batchGlass, candleOnPictures } from './decor.js';
import { houseMaterials } from './house/materials.js';
import { makeContext } from './house/context.js';
import { buildDoors } from './house/doors.js';
import { buildBedroom } from './house/bedroom.js';
import { buildPictures } from './house/pictures.js';
import { buildZaguan } from './house/zaguan.js';
import { buildCorridor } from './house/corridor.js';
import { buildBathroom } from './house/bathroom.js';
import { buildBathDoor } from './house/bathdoor.js';
import { buildBathGirl } from './house/bathgirl.js';
import { buildRosary } from './house/rosary.js';
import { buildLetter } from './house/letter.js';
import { buildVirgin } from './house/virgin.js';
import { buildWardrobe } from './house/wardrobe.js';
import { buildUnderbed } from './house/underbed.js';
import { buildStalker } from './house/stalker.js';
import { buildStudy } from './house/study.js';
import { loadStudyFonts } from './house/studypapers.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadLetterFonts, letterTexture, envelopeTexture } from './textures/letter.js';
import { buildLighting } from './house/lighting.js';
import { makeFlameSources } from './house/candles.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export async function buildHouse({ renderer, scene, bus, audio, onProgress = () => {} }) {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, loaded, total) => onProgress(0.25 + (loaded / Math.max(1, total)) * 0.6);
  const lib = createMaterialLibrary(renderer, manager);
  const simple = simpleMaterials();

  const world = new THREE.Group();
  world.name = 'world';
  scene.add(world);
  const staticRoot = new THREE.Group();
  staticRoot.name = 'static';
  const dynRoot = new THREE.Group();
  dynRoot.name = 'dynamic';
  world.add(staticRoot, dynRoot);

  // Los modelos empiezan a descargarse ya, mientras pintamos texturas
  const modelsP = loadModels(manager, lib.aniso);
  // piezas hechas en Blender y fotos reales de época (opcionales)
  const extraP = loadOptionalModels(manager, lib.aniso);
  // el brazo del armario (con sus animaciones; opcional: si no está, uno hecho a mano)
  const gltfLoader = new GLTFLoader(manager);
  const optGLB = (url) => gltfLoader.loadAsync(url).catch(() => null);
  const optJSON = (url) => fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const armP = Promise.all([optGLB('assets/blender/crawler_arm.glb'), optJSON('assets/blender/crawler.meta.json')]);
  const IMG = ['portrait_abuela', 'portrait_abuelo', 'portrait_comunion', 'portrait_comunion_alt', 'animas', 'sagrado_corazon', 'calendar_picture', ...DECOR_IMAGES];
  const imagesP = Promise.all(IMG.map((n) => loadImage(`assets/images/${n}.jpg`))).then((a) => Object.fromEntries(IMG.map((n, i) => [n, a[i]])));


  // ------------------------------------------------------------- texturas y materiales
  const R = await houseMaterials({ lib, simple, onProgress, tick });
  const { tex, mats } = R;

  // --------------------------------------------------------------- arquitectura
  onProgress(0.16, tr('Levantando muros…', 'Raising the walls…'));
  await tick();
  const arch = buildArchitecture({ lib, simple });
  staticRoot.add(arch.group);
  await tick();

  // herramientas compartidas (colocar, bloquear, superficies, objetos que se cogen, sombras)
  const C = makeContext({ staticRoot, dynRoot, audio });
  const { blockers, supports, supportAt, clampInside, put, interactables, addI, fxRef, lights, shadowDirty, markShadowsNear, shadowLights, grabbableBase, grabCbs } = C;
  // estado vivo de la casa (viento, mecedora, muñeca…): lo tocan el director, las zonas y el audio
  const state = {
    gust: 0, extraGust: 0, rockAngle: 0, rockVel: 0, doorBShadow: null, doorBLight: 1,
    dollYaw: 0, figureVisible: false, playerLight: null, bulbLevel: 1,
    quiet: 0, // s en que la casa contiene el aliento (en mitad de un susto de los puzles: nada al azar)
  };
  const H = { ...C, R, renderer, scene, world, staticRoot, dynRoot, manager, audio, bus, state };

  // ------------------------------------------------------------------ puertas
  const { doorA, doorB, doorC, bedDoor, shutter, doorBGlass, daLeaf } = buildDoors(H);

  // ------------------------------------------------------- modelos, piezas y fotos
  const models = await modelsP;
  await lib.ready();
  const extra = await extraP;
  const imgs = await imagesP;
  for (const [k, file] of [['abuela', 'portrait_abuela'], ['abuelo', 'portrait_abuelo'], ['comunion', 'portrait_comunion']]) {
    if (imgs[file]) tex.portraits[k] = T.photoPortraitTexture(imgs[file], 3 + k.length);
  }
  if (imgs.portrait_comunion) { tex.loosePhoto = T.loosePhotoTexture(tex.portraits.comunion, 17); mats.photo.map = tex.loosePhoto; }
  const craq = T.craquelure(1024, 5, 12); // craquelado del óleo de las ánimas: grietas finas a parches, islas de ~7 mm
  if (imgs.animas) tex.animas = T.paintingTexture(imgs.animas, 161, craq.grime);
  if (imgs.calendar_picture) mats.calendar.map = T.calendarWithPicture(imgs.calendar_picture);
  const usedExtra = Object.keys(extra).filter((k) => extra[k]);
  if (usedExtra.length) console.info('[casa] piezas de Blender:', usedExtra.join(', '));
  onProgress(0.86, tr('Colgando los retratos…', 'Hanging the portraits…'));
  await tick();
  Object.assign(H, { models, extra, imgs, craq });

  // ------------------------------------------------------------------ estancias
  const { bedX, doll, dollItem, rosaryItem, matchItem, photoItem, candleFlame, alarm, tickAlarm, wardrobeDoors, cTop, commodeCandles, mirror, rockPivot, rockTo, virgin, wardrobe, wardrobeBox } = buildBedroom(H);
  const { portraitMats, pictureShadows, lampFlameFx } = buildPictures(H);
  const { bulbZ, bulbC, bulbs } = buildZaguan(H);
  const { curtain, figure, spiders } = buildCorridor(H);

  // ------------------------------------------------------------- baño (puerta A)
  const bath = await buildBathroom({ manager, staticRoot, dynRoot, put, addI, blockers, supports, audio, bus, door: doorA, grabbableBase, grabCbs });
  // primer puzle: le falta el pomo
  const bathDoor = buildBathDoor(H, { doorA, daLeaf, doorC, bath });
  // y su epílogo: tras el portazo, la niña en el rincón del baño (a parpadeos, riéndose)
  const bathGirl = buildBathGirl(H, { doorA, bath });
  // y luego, la carta del médico que alguien echa por debajo del portón (cuenta la historia y cómo
  // coger el rosario); sus texturas se pintan con su máquina de escribir, ya cargada
  const letterFonts = await loadLetterFonts();
  const tLetter = performance.now();
  const letterTex = { sheet: letterTexture(letterFonts), envelope: envelopeTexture(letterFonts) };
  console.info('[casa] la carta, pintada en', Math.round(performance.now() - tLetter), 'ms');
  for (const t of Object.values(letterTex)) renderer?.initTexture?.(t); // ya en la GPU: nada que subir cuando aparezca
  const letter = buildLetter(H, { tex: letterTex });
  // el despacho del abuelo tras la puerta C (y la alcoba tapiada): oculto hasta que se abre

  // ------------------------------------------------------------- fusionar lotes
  onProgress(0.92, tr('Encendiendo la vela…', 'Lighting the candle…'));
  await tick();
  batchGlass(staticRoot, glassMat(R)); // todos los cristales de los cuadros: una llamada
  const batcher = new StaticBatcher();
  batcher.addTree(staticRoot);
  const batches = batcher.build(staticRoot);

  // ------------------------------------------------------------------- luces
  const { broker, shaft, dust } = buildLighting(H, { renderer, scene, world, bulbZ, candleFlame, lampFlameFx, cTop });

  // ---------------------------------------- llamas que encienden (o enciende) tu vela
  const { flameSources, roomFlames, night, setNightCandle } = makeFlameSources(H, { candleFlame, lampFlameFx, commodeCandles });
  // segundo puzle: el rosario de la abuela y su muñeca (y las velas del cuarto que se encienden solas)
  const rosary = buildRosary(H, { doll, dollItem, rosaryItem, roomFlames });
  // tercer puzle: la Virgen castigada (y la llave de la C), el armario (la canana y la mano del
  // agujero) y la muñeca que te sigue por el pasillo
  const virginAct = buildVirgin(H, { virgin, cTop, rosaryItem, commodeCandles, doorC });
  const [armGltf, crawlerMeta] = await armP;
  const wardrobeAct = buildWardrobe(H, { wardrobe, wardrobeBox, wardrobeDoors, armGltf, armMeta: crawlerMeta });
  const underbed = buildUnderbed(H, { bedX, dollItem, rosaryItem });
  const stalker = buildStalker(H, { rosary, virgin: virginAct, doorC, flameSources });
  // el despacho del abuelo tras la puerta C, la alcoba tapiada y el final (oculto hasta que se abre)
  await loadStudyFonts(); // (la letra a mano de sus papeles)
  const crawlerGltf = await optGLB('assets/blender/crawler.glb');
  const study = buildStudy(H, { arch, doorC, wardrobe: wardrobeAct, crawlerGltf, crawlerMeta, flameSources });
  virginAct.addNote(study.papers?.rosarioNoteTexture); // (la nota de la abuela, con la llave bajo la Virgen)

  // --------------------------------------------------------------- actualización
  const fl = {
    candle: makeFlicker(21, { speed: 9, depth: 0.32 }),
    lamp: makeFlicker(31, { speed: 7, depth: 0.4 }),
    commode: makeFlicker(51, { speed: 9, depth: 0.3 }),
  };
  const tmp = new THREE.Vector3();
  let lastRockSign = 0;
  const listeners = { rockCreak: [] };
  const dynamicBlockers = [];
  let shadowFrame = 0;

  const soundSpots = {
    alarm: new THREE.Vector3(),
    clock: V(L.ZAGUAN.x0 + 0.2, 1.7, -1.2),
    bulb: bulbZ.position.clone(),
    window: V(3.7, 1.5, L.BED.z1 + 0.1),
    doorB: V(L.CORR.x1 + 0.3, 1.0, L.DOOR_B.z),
    doorC: V(L.CORR.x0 - 0.1, 1.3, L.DOOR_C.z),
    rocker: V(2.78, 0.4, -3.09),
    kitchen: V(0.2, 1.2, -11.4),
    doll: new THREE.Vector3(),
    bed: V(bedX, 0.6, L.BED1_Z),
    ceilingBed: V(2.9, 2.75, -5.0),
    ceilingHall: V(0, 2.7, -6.0),
    front: V(-0.3, 1.0, 0.3),
    portraitComunion: V(3.88, 1.62, L.BED.z0 + 0.03),
    bathSink: bath.soundSpot,
  };

  function update(dt, t, ctx = {}) {
    // viento (lo usan audio y llamas)
    state.extraGust *= Math.exp(-dt * 0.7);
    const g = Math.max(0, Math.sin(t * 0.23) * Math.sin(t * 0.071 + 1.3) - 0.35) * 1.6 + state.extraGust;
    state.gust = g;

    // bombillas y su luz compartida
    for (const b of bulbs) b.update(dt, t);
    state.bulbLevel = broker.update(bulbs);

    // velas
    const cf = fl.candle(t, g * 0.6);
    lights.candle.intensity = night.lit ? TUNING.light.nightCandle * cf : 0;
    candleFlame.gust = g * 0.5 * Math.sin(t * 3.1);
    candleFlame.update(t, cf);
    const lf = fl.lamp(t);
    lights.lamp.intensity = TUNING.light.lamp * lf;
    lampFlameFx.update(t, lf);
    mats.redGlass.color.setRGB(0.18 + 0.1 * lf, 0.005 + 0.003 * lf, 0.003); // la llama dentro del vaso
    // (c.duck: segundos que le quedan a una llama de la cómoda encogida por un susto; virgin.js)
    let nLit = 0, duck = 0;
    for (const c of commodeCandles) { if (c.duck > 0) c.duck = Math.max(0, c.duck - dt); if (c.lit) { nLit++; duck = Math.max(duck, Math.min(1, (c.duck || 0) / 0.25)); } }
    const kf = fl.commode(t, g * 0.4);
    lights.commode.intensity = TUNING.light.commodeCandles * (nLit / 2) * kf * (1 - 0.55 * duck);
    for (const c of commodeCandles) if (c.lit) { const dk = Math.min(1, (c.duck || 0) / 0.25); c.flame.gust = g * 0.4 * Math.sin(t * 2.7) + 0.6 * dk; c.flame.update(t, kf * (1 - 0.6 * dk)); }

    // cortina, contraventana con el viento, mecedora
    curtain.update(dt, t, ctx.pushers || []);
    shutter.sway = shutter.held ? 0 : g * 0.05 * Math.sin(t * 1.7) + 0.01 * Math.sin(t * 0.5);
    const open = THREE.MathUtils.clamp(-shutter.pivot.rotation.y / 1.1, 0, 1);
    shaft.material.uniforms.uIntensity.value = 0.14 * open;
    state.rockVel += (-9.5 * state.rockAngle - 0.35 * state.rockVel) * dt;
    state.rockAngle += state.rockVel * dt;
    rockTo(state.rockAngle); // (rueda sobre los patines)
    const sgn = Math.sign(state.rockVel);
    if (sgn !== lastRockSign && Math.abs(state.rockAngle) > 0.03) listeners.rockCreak.forEach((f) => f(Math.abs(state.rockAngle)));
    lastRockSign = sgn;
    if (Math.abs(state.rockAngle) > 0.004 && lights.moon.castShadow) shadowDirty.add(lights.moon);

    // muñeca y puerta B
    doll.head.rotation.y = (doll.headBaseY || 0) + state.dollYaw;
    doll.head.getWorldPosition(soundSpots.doll);
    doorBGlass.uniforms.uTime.value = t;
    doorBGlass.uniforms.uShadow.value = state.doorBShadow ?? -100;
    doorBGlass.uniforms.uLevel.value = 0.1 * state.doorBLight;
    if (doorBGlass.userData.spill) doorBGlass.userData.spill.material.opacity = 0.55 * state.doorBLight;

    // despertador (se puede coger: el tic-tac va con él)
    tickAlarm(t);
    alarm.getWorldPosition(soundSpots.alarm).y += 0.08;

    // polvo iluminado
    dust.uniforms.uTime.value = t;
    dust.uniforms.uMoonCol.value.setRGB(0.55, 0.62, 1.0).multiplyScalar(0.55 * open);
    const lp = dust.uniforms.uLPos.value, lc = dust.uniforms.uLCol.value;
    lp[0].copy(lights.bulb.position); lc[0].setRGB(1, 0.7, 0.4).multiplyScalar(0.25 * Math.min(1.5, state.bulbLevel));
    lp[1].copy(lights.candle.position); lc[1].setRGB(1, 0.6, 0.3).multiplyScalar(night.lit ? 0.3 * cf : 0);
    lp[2].copy(lights.lamp.position); lc[2].setRGB(1, 0.2, 0.1).multiplyScalar(0.15 * lf);
    if (state.playerLight && state.playerLight.intensity > 0) {
      state.playerLight.getWorldPosition(tmp);
      lp[3].copy(tmp);
      lc[3].setRGB(1, 0.62, 0.3).multiplyScalar(0.35);
    } else lc[3].setRGB(0, 0, 0);
    // la vela de la mano en los cuadros (llama reflejada en los cristales y sus sombras) y en el
    // cristal martelé de la puerta B
    const pk = state.playerLight ? Math.min(1.3, state.playerLight.intensity / TUNING.light.playerCandle) : 0;
    if (pk > 0) { state.playerLight.getWorldPosition(tmp); tmp.y -= 0.012; } // la luz va 2 cm sobre el pabilo
    candleOnPictures(R, pictureShadows, tmp, pk);
    doorBGlass.uniforms.uCandle.value.copy(tmp);
    doorBGlass.uniforms.uCandleK.value = pk;
    if (ctx.viewH) dust.uniforms.uViewH.value = ctx.viewH;
    figure.visible = state.figureVisible;

    // baño: el ratón, la puerta que amortigua el sonido
    bath.update(dt, t);
    bathDoor.update(dt, t, ctx.playing !== false); // (en pausa, el puzle no avanza)
    bathGirl.update(dt, t, ctx.playing !== false);
    rosary.update(dt, t, ctx.playing !== false);
    letter.update(dt, t, ctx.playing !== false);
    virginAct.update(dt, t, ctx.playing !== false);
    wardrobeAct.update(dt, t, ctx.playing !== false);
    underbed.update(dt, t, ctx.playing !== false);
    stalker.update(dt, t, ctx.playing !== false);
    study.update(dt, t, ctx.playing !== false);
    spiders.update(dt);

    // colisiones dinámicas (puertas)
    dynamicBlockers.length = 0;
    bedDoor.getBlockers(dynamicBlockers);
    doorA.getBlockers(dynamicBlockers);
    doorC.getBlockers(dynamicBlockers);
    for (const d of wardrobeDoors) if (Math.abs(d.angle) > 0.25) d.getBlockers(dynamicBlockers);
    shutter.getBlockers(dynamicBlockers);

    // sombras estáticas: se rehacen solo si algo se movió (como mucho 1 de cada 2 frames)
    shadowFrame++;
    if (shadowDirty.size && shadowFrame % 2 === 0) {
      for (const l of shadowDirty) l.shadow.needsUpdate = true;
      shadowDirty.clear();
    }
  }

  return {
    world, staticRoot, dynRoot, batches, lights, state, soundSpots, floorType: (x) => (x > L.BED.x0 - 0.05 ? 'wood' : 'tile'),
    listeners, R, spawn: L.SPAWN, bulbs: { zaguan: bulbZ, corridor: bulbC, list: bulbs }, interactables, flameSources,
    supports, supportAt, clampInside, bath, spiders,
    colliders: { walkable: L.WALKABLE, blockers, dynamic: dynamicBlockers, special: bath.special },
    refs: { doll, rockPivot, figure, curtain, shutter, doorBGlass, dust, shaft, mirror, bedDoor, doorA, doorB, doorC, matchItem, photoItem, alarm, commodeCandles },
    puzzles: { bathDoor, bathGirl, rosary, letter, virgin: virginAct, wardrobe: wardrobeAct, stalker, study, underbed },
    update,
    setFx(fx) { for (const b of bulbs) b.fx = fx; fxRef.fx = fx; bathDoor.setFx(fx); },
    setNightCandle,
    // la foto de la comunión cambia por otra (la misma niña, otra pose) — susto de director.js
    swapPortrait(kind) {
      const img = kind === 'comunion' ? imgs.portrait_comunion_alt : null;
      if (!img || !portraitMats[kind]) return false;
      portraitMats[kind].map = T.photoPortraitTexture(img, 23);
      return true;
    },
    markShadowsNear,
    // lo del tercer acto que empieza oculto, visible un momento para compilar sus shaders al cargar
    prewarm(on) { study.prewarm(on); wardrobeAct.prewarm(on); underbed.prewarm?.(on); },
    markShadowsDirty() { for (const l of shadowLights) shadowDirty.add(l); },
  };
}
