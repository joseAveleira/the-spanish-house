// Taller de la niña del cristal (fx/glassghost.js): la hoja de la puerta del baño con su pomo
// puesto, a oscuras, con tu vela al lado (la mano izquierda) y la cámara donde estaría tu cabeza
// girando el pomo. Abrir con el servidor de desarrollo: /tools/ghostlab/
//   consola: lab.flash(s) · lab.crack() · lab.clear() · lab.at(t, { crack, duration }) (congela el
//            susto a t s) · lab.view('eye' | 'close' | 'side' | 'far') · lab.light(x, y, z) · lab.render()
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { doorLeaf } from '../../src/world/props/doors.js';
import { bathKnob } from '../../src/world/props/bathknob.js';
import { hammeredGlassNormal } from '../../src/world/textures/misc.js';
import { createGlassGhost } from '../../src/fx/glassghost.js';

const params = new URLSearchParams(location.search);
const W = +(params.get('w') || 1280), H = +(params.get('h') || 800);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x050404, 0.085); // como en la casa
const camera = new THREE.PerspectiveCamera(70, W / H, 0.02, 30);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;

// materiales sencillos (en la casa son los de verdad)
const std = (o) => new THREE.MeshStandardMaterial(o);
const R = {
  mats: { doorWood: std({ color: 0x4a301c, roughness: 0.62 }) },
  simple: {
    brass: std({ color: 0xb08a3e, metalness: 0.85, roughness: 0.38 }), porcelain: std({ color: 0xe8e2d4, roughness: 0.2 }),
    iron: std({ color: 0x2a2724, metalness: 0.6, roughness: 0.6 }), void: new THREE.MeshBasicMaterial({ color: 0x050403 }), wick: std({ color: 0x111111 }),
  },
};
const glassMat = std({ name: 'doorGlass', color: 0x15171a, roughness: 0.3, normalMap: hammeredGlassNormal(), normalScale: new THREE.Vector2(0.65, 0.65) });

// la pared del pasillo con su hueco, y la hoja (frente hacia +Z, hacia la cámara)
const wall = new THREE.Shape([new THREE.Vector2(-1.2, 0), new THREE.Vector2(2.0, 0), new THREE.Vector2(2.0, 2.7), new THREE.Vector2(-1.2, 2.7)]);
wall.holes.push(new THREE.Path([new THREE.Vector2(-0.02, 0), new THREE.Vector2(-0.02, 2.04), new THREE.Vector2(0.8, 2.04), new THREE.Vector2(0.8, 0)]));
const wallMesh = new THREE.Mesh(new THREE.ShapeGeometry(wall), std({ color: 0x8c8274, roughness: 0.95 }));
wallMesh.position.z = -0.025;
scene.add(wallMesh);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 3), std({ color: 0x3a3029, roughness: 0.8 }));
floor.rotation.x = -Math.PI / 2;
floor.position.set(0.4, 0, 1.0);
scene.add(floor);
const leaf = doorLeaf(R, { w: 0.78, h: 2.02, glass: glassMat, hardware: 'bath' });
scene.add(leaf.group);
const knob = bathKnob(R);
knob.position.copy(leaf.knob.mouth).addScaledVector(leaf.knob.normal, 0.002);
leaf.group.add(knob);

// tu vela, en la mano izquierda (la derecha está en el pomo)
const candle = new THREE.PointLight(0xffa04a, 1.35, 6, 1.6);
const flame = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffb060, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
flame.scale.set(0.012, 0.03, 1);
candle.add(flame);
scene.add(candle);
scene.add(new THREE.HemisphereLight(0x1d2639, 0x0c0907, 0.25));

const img = new Image();
img.src = '/assets/images/portrait_comunion.jpg';
await img.decode().catch(() => null);
const ghost = createGlassGhost({ leaf: leaf.group, paneRects: leaf.paneRects, image: img.complete && img.naturalWidth ? img : null, hammered: glassMat.normalMap });

const VIEWS = {
  eye: { pos: [0.66, 1.52, 0.52], at: [0.55, 1.16, 0], light: [0.36, 1.02, 0.3] }, // girando el pomo
  close: { pos: [0.57, 1.3, 0.3], at: [0.54, 1.22, 0], light: [0.36, 1.05, 0.22] },
  side: { pos: [1.05, 1.45, 0.42], at: [0.5, 1.22, 0], light: [0.42, 1.0, 0.3] },
  far: { pos: [0.75, 1.6, 1.3], at: [0.45, 1.2, 0], light: [0.45, 1.1, 0.95] },
};
const lab = {
  ready: false, paused: false, ghost,
  view(name) {
    const v = VIEWS[name] || VIEWS.eye;
    camera.position.fromArray(v.pos);
    controls.target.fromArray(v.at);
    controls.update();
    candle.position.fromArray(v.light);
    lab.render();
  },
  light(x, y, z) { candle.position.set(x, y, z); lab.render(); },
  flash(d = 0.3) { lab.paused = false; ghost.flash({ duration: d }); ghost.crack(); },
  crack() { ghost.crack(); },
  clear() { ghost.clear(); lab.render(); },
  // el susto congelado a t s (crack: con las grietas)
  at(t, { crack = true, duration = 0.3 } = {}) {
    lab.paused = true;
    ghost.clear();
    if (t >= 0) {
      ghost.flash({ duration });
      if (crack) ghost.crack();
      ghost.update(t, candle);
    }
    lab.render();
  },
  render() { leaf.group.updateMatrixWorld(true); renderer.render(scene, camera); },
};
window.lab = lab;
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'f') lab.flash();
  else if (k === 'c') lab.crack();
  else if (k === 'x') lab.clear();
  else if ('1234'.includes(k)) lab.view(['eye', 'close', 'side', 'far'][+k - 1]);
});
lab.view('eye');
let last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (lab.paused) return;
  ghost.update(dt, candle);
  flame.material.opacity = 0.75 + 0.2 * Math.sin(now * 0.02) * Math.sin(now * 0.0071);
  lab.render();
});
lab.ready = true;
