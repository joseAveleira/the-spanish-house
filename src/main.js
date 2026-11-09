// The Spanish House — demo de terror atmosférico en WebXR (Meta Quest 3) con three.js
// (la noche de Ánimas de 1974 en una casa de pueblo española)
// Aquí solo se crean los sistemas y se reparte el tiempo de cada fotograma.
import * as THREE from 'three';
import { CFG } from './config.js';
import { TUNING } from './tuning.js';
import { bus } from './core/bus.js';
import { buildHouse } from './world/house.js';
import { placeReveals } from './world/reveals-data.js';
import { Player } from './systems/player.js';
import { AudioEngine } from './systems/audio.js';
import { installSfx } from './audio/sfx.js';
import { Director } from './systems/director.js';
import { Zones } from './systems/zones.js';
import { Ambience } from './systems/ambience.js';
import { Hud } from './systems/hud.js';
import { Hurt } from './systems/hurt.js';
import { InteractionSystem } from './interaction/interaction.js';
import { ParticleSystem } from './fx/particles.js';
import { Reveals } from './fx/reveal.js';
import { applyLook } from './fx/look.js';
import * as L from './world/layout.js';

const $ = (id) => document.getElementById(id);
const overlay = $('overlay'), statusEl = $('status'), bar = $('bar'), btnVR = $('btn-vr'), btnPC = $('btn-pc'), note = $('xr-note'), hint = $('hint'), crosshair = $('crosshair');

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, TUNING.render.pixelRatioMax));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
applyLook(renderer, CFG.look ?? TUNING.render.look, {
  ...TUNING.render.mate,
  ...(CFG.lookSat != null && { saturation: CFG.lookSat }),
  ...(CFG.lookGain != null && { gain: CFG.lookGain }),
});
renderer.toneMappingExposure = CFG.exposure ?? TUNING.render.exposure;
renderer.shadowMap.enabled = CFG.shadows;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.xr.enabled = true;
renderer.xr.setReferenceSpaceType('local-floor');
renderer.xr.setFoveation(1);
if (CFG.quality === 'low') renderer.xr.setFramebufferScaleFactor(0.8);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x050404, TUNING.render.fog);
const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.03, 60);

const audio = new AudioEngine(camera);
let house, player, director, zones, hud, hurt, interaction, fx, reveals, ambience;
let playing = false;
let sfxReady = false;

const progress = (f, msg) => {
  bar.style.width = `${Math.round(f * 100)}%`;
  if (msg) statusEl.textContent = msg;
};

init();

async function init() {
  try {
    house = await buildHouse({ renderer, scene, bus, audio, onProgress: progress });
    fx = new ParticleSystem({ glowTexture: house.R.tex.glow, maxShards: 120 });
    scene.add(fx.group);
    fx.setSupports(house.supports);
    fx.setBounds([
      { ...L.ZAGUAN, y1: L.H_HALL }, { ...L.CORR, y1: L.H_HALL }, { ...L.BED, y1: L.H_BED },
      { x0: L.CORR.x1 - 0.01, x1: L.BED.x0 + 0.01, z0: L.BED_DOOR.z0, z1: L.BED_DOOR.z1, y1: L.BED_DOOR.h },
      { ...L.STUDY, y1: L.H_STUDY }, { ...L.ALCOVE, y1: L.H_ALCOVE },
      { x0: L.STUDY.x1 - 0.01, x1: L.CORR.x0 + 0.01, z0: L.DOOR_C.z - L.DOOR_C.w / 2, z1: L.DOOR_C.z + L.DOOR_C.w / 2, y1: L.DOOR_C.h },
      { x0: L.ALCOVE_DOOR.x - L.ALCOVE_DOOR.w / 2, x1: L.ALCOVE_DOOR.x + L.ALCOVE_DOOR.w / 2, z0: L.STUDY.z1 - 0.01, z1: L.ALCOVE.z0 + 0.01, y1: L.ALCOVE_DOOR.h },
    ]);
    house.setFx(fx);

    player = new Player({ renderer, scene, camera, house, audio, bus, R: house.R });
    player.fx = fx;
    interaction = new InteractionSystem({ renderer, camera, player, bus, glowTexture: house.R.tex.glow, onHint: showHint });
    scene.add(interaction.root);
    for (const it of house.interactables) interaction.add(it);
    player.interaction = interaction;
    interaction.candleHint = () => player.hc.hint; // brillo en la vela apagada que tu llama puede encender
    house.bath?.connect({ interaction, player }); // el ratón del baño muerde estas manos
    house.puzzles.bathDoor.connect({ interaction, player });
    house.puzzles.bathGirl.connect({ interaction, player });
    house.puzzles.rosary.connect({ interaction, player });
    house.puzzles.letter.connect({ interaction, player });
    if (house.spiders) { house.spiders.getThreats = spiderThreats(player, interaction); house.spiders.focus = player.head; }
    // puertas, armario, contraventana: se empujan con la mano (también las que aún no se dejan, como
    // la del baño antes del susto: push() mira pushable en cada momento)
    for (const it of interaction.items) if ('pushable' in it) it.getPushers = () => interaction.pushers();

    reveals = new Reveals({ light: player.light });
    scene.add(reveals.group);
    placeReveals(reveals);

    director = new Director({ house, player, audio, bus });
    zones = new Zones({ audio, fx, bus, house, player });
    ambience = new Ambience({ audio, house, player }); // sonidos sueltos en distintas zonas
    hud = new Hud({ scene, camera, player });
    hurt = new Hurt({ camera, renderer, audio, interaction }); // mordiscos y sustos, en el cuerpo de la protagonista
    bus.on('mouse:bite', () => hurt.hit({ strength: TUNING.hurt.mouse }));
    bus.on('doll:bite', ({ strength }) => hurt.hit({ strength: strength ?? 1 }));
    bus.on('bathdoor:burst', () => hurt.startle({ strength: 1, delay: 0.12 }));
    // el tercer acto (la Virgen, el armario, la muñeca en el pasillo, el despacho)
    for (const k of ['virgin', 'wardrobe', 'stalker', 'study', 'underbed']) house.puzzles[k]?.connect({ interaction, player, hurt, camera, fx });
    wireMessages();

    progress(0.97, 'Preparando los shaders…');
    // manos de VR: se cargan ya y se compila su shader con el resto (evita un tirón)
    const handsWarm = await interaction.warmup().catch((e) => { console.warn('manos', e); return null; });
    if (handsWarm) camera.add(handsWarm);
    house.prewarm?.(true); // (el despacho, la alcoba, la niña, el brazo del armario: también)
    await renderer.compileAsync(scene, camera, scene);
    house.prewarm?.(false);
    if (handsWarm) camera.remove(handsWarm);
    progress(1, 'La casa está lista.');
    btnPC.disabled = false;
    btnPC.onclick = () => startPC(false);
    btnVR.onclick = enterVR;
    checkXR();
    renderer.setAnimationLoop(loop);
    window.__animas = { THREE, TUNING, scene, camera, renderer, house, player, director, zones, ambience, audio, hud, hurt, interaction, fx, reveals, bus, ready: true, startPC, startAudio };
    if (CFG.autostart === 'pc') startPC(true);
  } catch (e) {
    console.error(e);
    statusEl.textContent = 'Error al cargar: ' + (e && e.message ? e.message : e);
  }
}

async function startAudio() {
  await audio.start();
  if (!sfxReady) {
    installSfx(audio);
    sfxReady = true;
  }
}

// mensajes cortos para orientar al jugador (una vez cada uno)
function wireMessages() {
  const once = new Set();
  const say = (key, vr, pc, sec = 5) => {
    if (once.has(key)) return;
    once.add(key);
    hud.toast(renderer.xr.isPresenting ? vr : pc, sec);
  };
  bus.on('candle:out', ({ who, reason }) => {
    if (who !== 'player' || reason === 'player') return; // solo cuando se apaga TU vela sin querer
    // el aviso de por qué se apagó (una vez cada uno; solo pasa en VR) y, si no, el general
    const vr = renderer.xr.isPresenting;
    const why = vr && { swing: ['candle-swing', 'Si la mueves tan deprisa, la llama se apaga'], tilt: ['candle-tilt', 'Volcada, la vela se apaga'] }[reason];
    if (why && !once.has(why[0])) { say(why[0], `${why[1]}. Mete la mecha en otra llama un momento para encenderla`, ''); return; }
    say('candle-out', 'Tu vela se apagó: mete la mecha en otra llama un momento, o usa las cerillas', 'Tu vela se apagó: acércate a otra llama y pulsa F');
  });
  bus.on('candle:need-flame', () => say('need-flame', '', 'Necesitas una llama cerca (o las cerillas) para encender la vela', 4));
  // la puerta del baño: lo único que se dice (lo demás, sonidos y detalles)
  bus.on('bathdoor:hole', () => say('bath-hole', 'Tiene un agujero… le falta el pomo.', 'Tiene un agujero… le falta el pomo.', 4));
  bus.on('bathdoor:slow', () => say('bath-slow', 'Despacio…', '', 2.5));
  bus.on('interact:grab', ({ id }) => {
    if (id === 'matchbox') say('matchbox', 'Con la vela apagada, acerca las cerillas a la mecha', 'Con la vela apagada, pulsa F para encenderla con las cerillas');
  });
  bus.on('study:chained', () => say('gun-chained', 'Está encadenada con un candado.', 'Está encadenada con un candado.', 4));
  bus.on('shotgun:empty', () => say('gun-empty', 'Está vacía… le faltan los cartuchos.', 'Está vacía… le faltan los cartuchos.', 4));
  bus.on('canana:taken', () => say('canana', 'La canana del abuelo, colgada de la palmatoria: lleva dos cartuchos.', 'La canana del abuelo, colgada de la palmatoria: lleva dos cartuchos.', 5));
  bus.on('mouse:bite', () => say('mouse-bite', '¡Te ha mordido! Sacude la mano para quitártelo', '¡Te ha mordido! Pulsa Q varias veces para sacudirlo', 4));
}

function showHint(text) {
  hint.textContent = text;
}

async function checkXR() {
  if (!('xr' in navigator)) {
    note.textContent = window.isSecureContext
      ? 'Este navegador no tiene WebXR. Ábrelo en el navegador de las Quest.'
      : 'WebXR necesita https (o localhost). Usa la dirección https que muestra la consola.';
    return;
  }
  try {
    const ok = await navigator.xr.isSessionSupported('immersive-vr');
    btnVR.disabled = !ok;
    if (!ok) note.textContent = 'No se detecta un visor VR. En el PC puedes jugar en pantalla.';
  } catch (e) {
    note.textContent = 'WebXR no disponible: ' + e.message;
  }
}

async function enterVR() {
  await startAudio();
  try {
    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'layers'],
    });
    session.addEventListener('end', onSessionEnd);
    await renderer.xr.setSession(session);
    overlay.classList.add('hidden');
    hint.textContent = '';
    crosshair.style.display = 'none';
    player.enterVR();
    house.markShadowsDirty();
    hud.start(true);
    playing = true;
  } catch (e) {
    console.error(e);
    note.textContent = 'No se pudo entrar en VR: ' + e.message;
  }
}

function onSessionEnd() {
  playing = false;
  player.exitVR();
  overlay.classList.remove('hidden');
}

function startPC(auto) {
  if (!auto) startAudio();
  overlay.classList.add('hidden');
  hud.start(false);
  playing = true;
  if (!auto) {
    renderer.domElement.requestPointerLock?.();
  } else {
    hud.intro = 0;
  }
}

renderer.domElement.addEventListener('click', () => {
  if (playing && !renderer.xr.isPresenting && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement;
  crosshair.style.display = locked ? 'block' : 'none';
  if (!locked && playing && !renderer.xr.isPresenting && CFG.autostart !== 'pc') {
    playing = false;
    overlay.classList.remove('hidden');
    statusEl.textContent = 'En pausa.';
  }
});

addEventListener('resize', () => {
  if (renderer.xr.isPresenting) return;
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

const timer = new THREE.Timer();
let elapsed = 0, frames = 0, fpsT = 0, fps = 0;
let fxLights = null;

// Lo que espanta a las arañas: la llama de tu vela (más que la vela apagada), tus
// manos y tu cara si te acercas mucho. Sin crear objetos en cada fotograma.
function spiderThreats(player, interaction) {
  const flame = { pos: player.wick, r: 0.2 }, face = { pos: player.head, r: 0.11 };
  const pool = [], out = [];
  return () => {
    out.length = 0;
    flame.r = player.candleOn ? 0.22 : 0.12;
    out.push(flame, face);
    const hands = interaction.handTargets();
    for (let i = 0; i < hands.length; i++) {
      const h = hands[i];
      if (!h.visible || !h.pos) continue;
      const o = (pool[i] ||= { pos: null, r: 0.14 });
      o.pos = h.pos;
      out.push(o);
    }
    return out;
  };
}

function loop() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.05);
  elapsed += dt;
  const t = CFG.time ?? elapsed;
  const vr = renderer.xr.isPresenting;
  const viewH = vr ? 1700 : renderer.domElement.height;

  player.update(dt, t, playing);
  interaction.update(dt, t, playing);
  player.lateUpdate(dt, t, playing); // la vela va colgada de la mano: después de moverla
  house.update(dt, t, { pushers: player.pushers(), viewH, playing });

  // partículas iluminadas por las luces que haya en cada momento
  if (!fxLights) fxLights = [house.lights.bulb, house.lights.candle, house.lights.commode, player.light];
  fx.setLights(fxLights);
  fx.setViewHeight(viewH);
  fx.update(dt);
  reveals.update(player.wick, player.candleOn ? Math.min(1, player.light.intensity / TUNING.light.playerCandle) : 0, dt);

  if (playing) {
    director.update(dt, t);
    if (!CFG.noEvents && !(house.state.quiet > 0)) { zones.update(dt, t); ambience.update(dt); } // (en mitad de un susto, nada más)
  }
  audio.update(dt, t, house, player);
  hud.update(dt, fps);
  hurt.update(dt);
  renderer.render(scene, camera);
  frames++;
  fpsT += dt;
  if (fpsT >= 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
}
