// Taller de arañas: pared de yeso y esquina del techo a la luz de la vela del jugador,
// dos patilargas paseando por la pared, otra en su telaraña de la esquina y una
// «amenaza» (otra llama) que se mueve con el teclado o desde la consola.
// Abrir con el servidor de desarrollo: /tools/spiderlab/   (?q=low para la calidad baja)
//   consola: lab.setThreat(x, y, z) · lab.advance(s) · lab.view('close') · lab.render()
//            lab.sheet({ view, n, dt }) · lab.cmd(i, 'walk' | 'probe' | 'whirl' | 'rest', ...)
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Spiders, SPIDER } from '../../src/entities/spiders.js';

const params = new URLSearchParams(location.search);
const W = +(params.get('w') || 1280), H = +(params.get('h') || 800);
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.FogExp2(0x050404, 0.085); // como en la casa
// ~60° en horizontal sobre 1280 px: unos 21 px por grado, parecido a las Quest 3
const camera = new THREE.PerspectiveCamera(40, W / H, 0.004, 30);
scene.add(camera);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = false;

// --- habitación: pared del fondo (z = 0), pared izquierda (x = -0.9), techo (y = 2.3)
const manager = new THREE.LoadingManager();
const loaded = new Promise((res) => { manager.onLoad = res; manager.onError = res; });
const tl = new THREE.TextureLoader(manager);
function plaster(w, h, tile = 2) {
  const load = (f, srgb) => {
    const t = tl.load(`/assets/textures/painted_plaster_wall/${f}.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(w / tile, h / tile);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const m = new THREE.MeshStandardMaterial({
    map: load('diff', true), normalMap: load('nor'), roughnessMap: load('arm'), roughness: 1,
    color: new THREE.Color().setRGB(1.38, 1.52, 1.6), // el encalado del dormitorio
  });
  m.normalScale.set(1.6, 1.6);
  return m;
}
const room = [];
function plane(w, h, pos, rot) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), plaster(w, h));
  m.position.fromArray(pos);
  m.rotation.fromArray(rot);
  scene.add(m);
  room.push(m);
}
plane(2.4, 2.3, [0.3, 1.15, 0], [0, 0, 0]);
plane(1.8, 2.3, [-0.9, 1.15, 0.9], [0, Math.PI / 2, 0]);
plane(2.4, 1.8, [0.3, 2.3, 0.9], [Math.PI / 2, 0, 0]);

// --- luz: la vela del jugador (como TUNING.light.playerCandle) en la mano izquierda,
// algo por debajo de los ojos, y un relleno muy tenue
const candle = new THREE.PointLight(0xffa04a, 1.35, 6, 1.6);
candle.position.set(-0.14, -0.12, 0.08); // un poco por detrás de los ojos: la luz llega del lado del jugador
camera.add(candle);
const hemi = new THREE.HemisphereLight(0x1d2639, 0x0c0907, 0.1);
scene.add(hemi);

// --- amenaza: otra llama con su luz (y su radio de reacción, con G)
const threat = { on: false, pos: new THREE.Vector3(0.5, 1.2, 0.5), r: 0.15 };
const flame = new THREE.Group();
const flameCore = new THREE.Mesh(new THREE.SphereGeometry(0.003, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.75, 0.35), toneMapped: false, fog: false }));
flameCore.scale.set(1, 2.2, 1);
const flameLight = new THREE.PointLight(0xffa04a, 0.12, 3, 1.6);
const radius = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: 0xff7050, wireframe: true, transparent: true, opacity: 0.12, depthWrite: false }));
radius.visible = false;
flame.add(flameCore, flameLight, radius);
flame.visible = false;
scene.add(flame);

// --- arañas
const SPOTS = [
  { id: 'lab-pared', mode: 'surface', origin: [0.1, 1.45, 0], normal: [0, 0, 1], u: [1, 0, 0], w: 0.6, h: 0.45, count: 2 },
  { id: 'lab-esquina', mode: 'web', corner: [-0.9, 2.3, 0], dirs: [[1, 0, 0], [0, -1, 0], [0, 0, 1]], size: 0.25, count: 1 },
];
let simTime = 0;
const events = [];
const spiders = new Spiders({
  parent: scene, spots: SPOTS, quality: params.get('q') === 'low' ? 'low' : 'high',
  getThreats: () => (threat.on ? [threat] : []),
  onEvent: (type, sp) => events.push(`${simTime.toFixed(2)}s ${type} #${spiders.spiders.indexOf(sp)}`),
});

// --- vistas: la cámara mira a una araña desde el lado de la habitación
function focus(i, dist, az = 0.5, el = 0.3, fov = 40, upN = false) {
  const sp = spiders.spiders[i], f = sp.frame, c = sp.P.clone();
  const dir = f.n.clone().multiplyScalar(Math.cos(el) * Math.cos(az)).addScaledVector(f.u, Math.cos(el) * Math.sin(az)).addScaledVector(f.v, Math.sin(el)).normalize();
  camera.position.copy(c).addScaledVector(dir, dist);
  camera.up.set(0, 1, 0);
  if (Math.abs(dir.y) > 0.97) camera.up.copy(f.u);
  if (upN) camera.up.copy(f.n); // de perfil: la superficie abajo y el dorso arriba
  camera.fov = fov;
  camera.updateProjectionMatrix();
  camera.lookAt(c);
  controls.target.copy(c);
}
const VIEWS = {
  close: () => focus(0, 0.18, 0.45, 0.25), // como la vería el jugador acercándose
  mid: () => focus(0, 0.6, 0.35, 0.15),
  web: () => focus(2, 0.3, 0.55, 0.5),
  macro: () => focus(0, 0.085, 0.6, 0.55, 30),
  side: () => focus(0, 0.12, Math.PI / 2 - 0.03, 0.12, 30, true), // de perfil, rasante a la pared
  webside: () => focus(2, 0.22, 1.45, 0.05, 30),
  body: () => focus(0, 0.05, 0.35, 0.7, 14), // anatomía del cuerpo de cerca
  webclose: () => focus(2, 0.2, 0.5, 0.55),
  over: () => { camera.position.set(0.45, 1.55, 1.35); camera.fov = 40; camera.updateProjectionMatrix(); controls.target.set(-0.15, 1.75, 0); camera.lookAt(controls.target); },
};

// --- simulación
const STEP = 1 / 72;
function advance(seconds) {
  const n = Math.max(1, Math.round(seconds / STEP));
  for (let i = 0; i < n; i++) { spiders.update(STEP, simTime); simTime += STEP; }
}
function render(type = 'image/png') {
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL(type, 0.92);
}
// Secuencia de fotogramas en una hoja (recorte central 1:1 de cada fotograma)
function sheet({ view = 'close', n = 6, dt = 0.12, cols = 3, crop = 0.5, follow = false } = {}) {
  const tw = Math.round(W * crop), th = Math.round(H * crop), rows = Math.ceil(n / cols);
  const c = document.createElement('canvas');
  c.width = tw * cols;
  c.height = th * rows;
  const g = c.getContext('2d');
  if (view) VIEWS[view]();
  for (let k = 0; k < n; k++) {
    if (k) advance(dt);
    if (follow && view) VIEWS[view]();
    renderer.render(scene, camera);
    const x = (k % cols) * tw, y = Math.floor(k / cols) * th;
    g.drawImage(renderer.domElement, (W - tw) / 2, (H - th) / 2, tw, th, x, y, tw, th);
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.font = '13px system-ui';
    g.fillText(`+${(k * dt).toFixed(2)} s · ${spiders.spiders.map((s) => s.state).join(' ')}`, x + 6, y + 16);
  }
  return c.toDataURL('image/jpeg', 0.9);
}

function setThreat(x, y, z, r) {
  if (x == null) { threat.on = false; flame.visible = false; return; }
  threat.pos.set(x, y, z);
  if (r) threat.r = r;
  threat.on = true;
  flame.visible = true;
  flame.position.copy(threat.pos);
  radius.scale.setScalar(threat.r);
}

// --- teclado
const keys = new Set();
let paused = false, looping = true;
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') paused = !paused;
  if (e.code === 'KeyT') setThreat(threat.on ? null : threat.pos.x, threat.pos.y, threat.pos.z);
  if (e.code === 'KeyG') radius.visible = !radius.visible;
  const v = { Digit1: 'close', Digit2: 'mid', Digit3: 'web', Digit4: 'macro', Digit5: 'over' }[e.code];
  if (v) VIEWS[v]();
});
addEventListener('keyup', (e) => keys.delete(e.code));
function moveThreat(dt) {
  const s = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 0.4 : 0.1) * dt;
  const d = [['KeyD', 0, 1], ['KeyA', 0, -1], ['KeyW', 1, 1], ['KeyS', 1, -1], ['KeyE', 2, 1], ['KeyQ', 2, -1]];
  let moved = false;
  for (const [k, axis, sign] of d) if (keys.has(k)) { threat.pos.setComponent(axis, threat.pos.getComponent(axis) + sign * s); moved = true; }
  if (moved) { if (!threat.on) setThreat(threat.pos.x, threat.pos.y, threat.pos.z); flame.position.copy(threat.pos); }
}

const info = document.getElementById('info'), help = info.textContent;
let infoT = 0;
const timer = new THREE.Timer();
function loop(ts) {
  timer.update(ts);
  const dt = Math.min(timer.getDelta(), 0.05);
  if (!paused) {
    moveThreat(dt);
    spiders.update(dt, simTime);
    simTime += dt;
  }
  controls.update();
  renderer.render(scene, camera);
  if ((infoT += dt) > 0.25) {
    infoT = 0;
    info.textContent = `${help}\n${spiders.spiders.map((s, i) => `#${i} ${s.state}`).join(' · ')}${paused ? ' · PAUSA' : ''}\n${events.slice(-4).join('\n')}`;
  }
}

window.lab = {
  spiders, SPIDER, scene, camera, renderer, threat, events, VIEWS,
  get time() { return simTime; },
  // pausa el bucle en tiempo real (para manejarlo desde fuera con advance/render)
  pause(p = true) {
    paused = p;
    looping = !p;
    renderer.setAnimationLoop(looping ? loop : null);
  },
  advance, render, sheet, setThreat, focus,
  candle(on = true) { candle.visible = on; }, // sin vela: solo el relleno tenue de la casa
  view(name) { VIEWS[name](); },
  // órdenes directas a una araña: 'walk'/'probe' hacia un punto a `a` m por delante y
  // `b` m a su izquierda (el tanteo, siempre hacia delante), 'whirl', 'rest' (a = s)
  cmd(i, what, a = 0.06, b = 0) {
    const sp = spiders.spiders[i];
    if (what === 'walk' || what === 'probe') {
      const f = sp.frame, c = Math.cos(sp.head), s = Math.sin(sp.head);
      sp.tx = THREE.MathUtils.clamp(sp.x + c * a - s * b, f.x0, f.x1);
      sp.ty = THREE.MathUtils.clamp(sp.y + s * a + c * b, f.y0, f.y1);
      sp.vWalk = 0.02;
      if (what === 'probe') sp.startProbe(); else sp.startWalk(0.02);
    } else if (what === 'whirl') sp.startWhirl();
    else if (what === 'rest') sp.rest(a);
  },
  // Comprobación numérica del paso durante `seconds` (con paseo, huida y temblor
  // forzados): deslizamiento de pies apoyados, pies que la IK no alcanza y la
  // articulación más baja respecto a la superficie (mm)
  check(seconds = 8) {
    const S = spiders.spiders, prev = S.map((sp) => sp.legs.map((l) => l.foot.clone()));
    const out = { slideMM: 0, reachGapMM: 0, minJointMM: Infinity, footBelowMM: 0, steps: 0, states: new Set() };
    window.lab.cmd(0, 'walk', 0.1, 0.03);
    const p = S[1].P;
    setThreat(p.x + 0.03, p.y + 0.02, p.z + 0.05);
    if (S[2]) S[2].startWhirl();
    for (let k = 0, n = Math.round(seconds / STEP); k < n; k++) {
      const was = S.map((sp) => sp.legs.map((l) => l.air || !!l.keys));
      spiders.update(STEP, simTime);
      simTime += STEP;
      if (k === Math.round(n / 2)) setThreat(null);
      S.forEach((sp, i) => {
        out.states.add(sp.state);
        const f = sp.frame;
        sp.legs.forEach((l, j) => {
          const planted = !was[i][j] && !l.air && !l.keys;
          if (planted) out.slideMM = Math.max(out.slideMM, l.foot.distanceTo(prev[i][j]) * 1000);
          if (was[i][j] && !l.air && !l.keys) out.steps++;
          prev[i][j].copy(l.foot);
          if (sp.web) return; // en la telaraña no hay superficie: los pies van a los hilos
          const gap = l.j[5].distanceTo(l.foot) * 1000;
          if (gap > out.reachGapMM) {
            out.reachGapMM = gap;
            out.worstGap = `#${i} pata ${j} ${sp.state} t=${simTime.toFixed(2)} aire=${l.air} s=${(l.t / l.sw).toFixed(2)} v=${(sp.speed * 100).toFixed(1)}cm/s giro=${sp.turn.toFixed(2)} correa=${(sp.leash || 0).toFixed(2)}`;
          }
          for (let q = 1; q < 5; q++) out.minJointMM = Math.min(out.minJointMM, l.j[q].clone().sub(f.O).dot(f.n) * 1000);
          out.footBelowMM = Math.min(out.footBelowMM, l.j[5].clone().sub(f.O).dot(f.n) * 1000);
        });
      });
    }
    out.states = [...out.states];
    for (const k of ['slideMM', 'reachGapMM', 'minJointMM', 'footBelowMM']) out[k] = +out[k].toFixed(3);
    return out;
  },
  // geometría de las patas de una araña (mm): altura sobre su plano de cadera, rodilla
  // y tobillo, alcance horizontal y longitud real de cada tramo dibujado
  legInfo(i) {
    const sp = spiders.spiders[i], f = sp.frame, h = (v) => +((v.clone().sub(f.O).dot(f.n)) * 1000).toFixed(1);
    return sp.legs.map((l) => ({
      leg: `${l.s > 0 ? 'A' : 'B'}${'I II III IV'.split(' ')[l.i]}`,
      hip: h(l.j[0]), knee: h(l.j[2]), ankle: h(l.j[4]), foot: h(l.j[5]),
      reach: +(l.j[5].clone().sub(l.j[0]).projectOnPlane(f.n).length() * 1000).toFixed(1),
      segs: [0, 1, 2, 3, 4].map((k) => +(l.j[k].distanceTo(l.j[k + 1]) * 1000).toFixed(2)),
    }));
  },
  state: () => spiders.spiders.map((s) => ({ state: s.state, x: +s.x.toFixed(4), y: +s.y.toFixed(4), head: +s.head.toFixed(3), P: s.P.toArray().map((v) => +v.toFixed(4)) })),
  // llamadas y triángulos de un fotograma con solo las arañas y telarañas
  stats() {
    VIEWS.over();
    const hide = [...room, flame], vis = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    renderer.render(scene, camera);
    const r = renderer.info.render;
    const out = { ...spiders.stats(), frame: { calls: r.calls, triangles: r.triangles, lines: r.lines } };
    hide.forEach((o, i) => { o.visible = vis[i]; });
    return out;
  },
};

VIEWS.close();
loaded.then(() => {
  renderer.setAnimationLoop(loop);
  window.lab.ready = true;
});
