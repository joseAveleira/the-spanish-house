// Taller de manos: enseña las manos del juego sobre el mando real (Touch Plus) desde
// cuatro puntos de vista para ajustar POSES y GRIP_FIT de src/interaction/handmodel.js.
// Abrir con el servidor de desarrollo: /tools/handlab/   (consola: lab.set(...), lab.render())
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HandRig, loadHandTemplate, handMaterial, hangFromFinger, POSES, GRIP_FIT } from '../../src/interaction/handmodel.js';
import { palmatoria } from '../../src/world/props.js';

const W = 1600, H = 900;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.setScissorTest(true);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x5d6268);
scene.add(new THREE.HemisphereLight(0xdfe6ee, 0x3a3430, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(0.6, 2.4, 0.9);
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffe2c0, 0.8);
fill.position.set(-1, 0.8, -1.2);
scene.add(fill);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ color: 0x45484c }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// grips en postura natural: rayo del mando horizontal hacia delante (matrices de IWER, Touch Plus)
const GRIP_OFFSET = {
  left: [0.9925461411476135, 1.07e-8, -0.12186933308839798, 0, 0.08617459982633591, 0.70710688829422, 0.7018360495567322, 0,
    0.08617466688156128, -0.7071067094802856, 0.7018362283706665, 0, -0.003979803062975407, -0.015857873484492302, 0.04964187368750572, 1],
  right: [0.9925461411476135, -2.6e-8, 0.12186934053897858, 0, -0.0861746147274971, 0.7071067690849304, 0.7018360495567322, 0,
    -0.08617465943098068, -0.7071067094802856, 0.701836109161377, 0, 0.003979838453233242, -0.015857869759202003, 0.04964182525873184, 1],
};
const hands = {};
const loader = new GLTFLoader();
const ctlMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b0, roughness: 0.5, transparent: true, opacity: 0.45, depthWrite: false });
const R = { simple: {
  enamelWhite: new THREE.MeshStandardMaterial({ color: 0xece8de, roughness: 0.35 }),
  enamelBlue: new THREE.MeshStandardMaterial({ color: 0x1d3c78, roughness: 0.35 }),
  wax: new THREE.MeshStandardMaterial({ color: 0xf1e6cc, roughness: 0.7 }),
  wick: new THREE.MeshStandardMaterial({ color: 0x222222 }),
} };
const pal = palmatoria(R);
scene.add(pal.group);
const style = new URLSearchParams(location.search).get('manos') || 'piel';
const material = handMaterial(style);

async function setup() {
  for (const side of ['left', 'right']) {
    const s = side === 'left' ? -1 : 1;
    const ray = new THREE.Group();
    ray.position.set(0.13 * s, 1.22, -0.34);
    ray.rotation.set(0, -0.12 * s, 0, 'YXZ');
    scene.add(ray);
    const grip = new THREE.Group();
    grip.matrixAutoUpdate = false;
    grip.matrix.fromArray(GRIP_OFFSET[side]);
    ray.add(grip);
    const ctl = (await loader.loadAsync(`./touchplus_${side}.glb`)).scene;
    ctl.traverse((o) => { if (o.isMesh) o.material = ctlMat; });
    grip.add(ctl);
    const axes = new THREE.AxesHelper(0.05);
    grip.add(axes);
    const rig = new HandRig(await loadHandTemplate(side, '/assets/hands/'), side, material);
    grip.add(rig.root);
    hands[side] = { ray, grip, ctl, axes, rig, state: {} };
  }
  const geo = hands.right.rig.mesh.geometry;
  geo.computeBoundingBox();
  const uv = geo.attributes.uv, mn = [1e9, 1e9], mx = [-1e9, -1e9];
  for (let i = 0; i < uv.count; i++) { mn[0] = Math.min(mn[0], uv.getX(i)); mn[1] = Math.min(mn[1], uv.getY(i)); mx[0] = Math.max(mx[0], uv.getX(i)); mx[1] = Math.max(mx[1], uv.getY(i)); }
  console.log('uv range', mn, mx);
}

const cams = [
  { name: 'vista del jugador', pos: [0, 1.6, 0.06], at: [0, 1.2, -0.33] },
  { name: 'izquierda desde fuera', pos: [-0.62, 1.32, -0.26], at: [-0.13, 1.2, -0.33] },
  { name: 'derecha desde fuera', pos: [0.62, 1.32, -0.26], at: [0.13, 1.2, -0.33] },
  { name: 'de frente', pos: [0, 1.36, -0.95], at: [0, 1.2, -0.33] },
].map((c) => {
  const cam = new THREE.PerspectiveCamera(c.name === 'vista del jugador' ? 55 : 32, W / H, 0.01, 10);
  cam.position.fromArray(c.pos);
  cam.lookAt(new THREE.Vector3().fromArray(c.at));
  return { ...c, cam };
});

const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _n = new THREE.Vector3();
function update() {
  for (const side of ['left', 'right']) {
    const h = hands[side];
    if (!h) continue;
    h.rig.compose(h.state);
    h.rig.params.set(h.rig.target);
    h.rig.apply();
  }
  scene.updateMatrixWorld(true);
  const L = hands.left;
  pal.group.visible = !!L?.state.candle;
  if (L?.state.candle) {
    L.rig.fingerFrame('index', _p, _d, _n);
    hangFromFinger(pal.group, pal.loop, _p, _d, _n);
  }
}

function render() {
  update();
  const hw = W / 2, hh = H / 2;
  cams.forEach((c, i) => {
    const x = (i % 2) * hw, y = (1 - Math.floor(i / 2)) * hh;
    c.cam.aspect = hw / hh;
    c.cam.updateProjectionMatrix();
    renderer.setViewport(x, y, hw, hh);
    renderer.setScissor(x, y, hw, hh);
    renderer.render(scene, c.cam);
  });
  return renderer.domElement.toDataURL('image/png');
}

// Detalle de una mano: cuatro cámaras en los ejes de su grip (dorso, palma, pulgar, brazo)
const detailCam = new THREE.PerspectiveCamera(30, (W / 2) / (H / 2), 0.01, 5);
const DETAIL = [
  { dir: [1, 0, 0], up: [0, 0, -1] }, { dir: [-1, 0, 0], up: [0, 0, -1] },
  { dir: [0, 0, -1], up: [0, -1, 0] }, { dir: [0, 1, 0.35], up: [0, 0, -1] },
];
function renderDetail(side, dist = 0.42) {
  update();
  pal.group.visible = side === 'left' && pal.group.visible;
  const g = hands[side].grip, hw = W / 2, hh = H / 2, m = side === 'left' ? -1 : 1;
  const o = new THREE.Vector3().setFromMatrixPosition(g.matrixWorld);
  DETAIL.forEach((d, i) => {
    const x = (i % 2) * hw, y = (1 - Math.floor(i / 2)) * hh;
    const dir = new THREE.Vector3(d.dir[0] * m, d.dir[1], d.dir[2]).normalize().transformDirection(g.matrixWorld);
    detailCam.position.copy(o).addScaledVector(dir, dist);
    detailCam.up.set(d.up[0], d.up[1], d.up[2]).transformDirection(g.matrixWorld);
    detailCam.lookAt(o);
    renderer.setViewport(x, y, hw, hh);
    renderer.setScissor(x, y, hw, hh);
    renderer.render(scene, detailCam);
  });
  return renderer.domElement.toDataURL('image/png');
}

// Perfil del mando en su espacio grip: por rodajas a lo largo de Z, centro y anchura
function ctlProfile(side, step = 0.01) {
  const h = hands[side];
  h.grip.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(h.grip.matrixWorld).invert(), v = new THREE.Vector3(), pts = [];
  h.ctl.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld), pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pts.push(v.fromBufferAttribute(pos, i).applyMatrix4(m).clone());
  });
  const box = new THREE.Box3().setFromPoints(pts), rows = [];
  for (let z = Math.floor(box.min.z / step) * step; z < box.max.z; z += step) {
    const s = pts.filter((p) => p.z >= z && p.z < z + step);
    if (!s.length) continue;
    const b = new THREE.Box3().setFromPoints(s), c = b.getCenter(new THREE.Vector3()), sz = b.getSize(new THREE.Vector3());
    rows.push(`z ${(z * 100).toFixed(0).padStart(4)}cm  centro x ${(c.x * 100).toFixed(1)} y ${(c.y * 100).toFixed(1)}  ancho x ${(sz.x * 100).toFixed(1)} y ${(sz.y * 100).toFixed(1)}`);
  }
  return { min: box.min.toArray().map((x) => +(x * 100).toFixed(1)), max: box.max.toArray().map((x) => +(x * 100).toFixed(1)), rows };
}

window.lab = {
  POSES, GRIP_FIT, hands, pal, renderDetail, ctlProfile,
  set(side, state) { hands[side].state = state; },
  show({ controller = true, opacity = 0.45, axes = true } = {}) {
    for (const h of Object.values(hands)) { h.ctl.visible = controller; h.axes.visible = axes; }
    ctlMat.opacity = opacity;
  },
  refit() { for (const h of Object.values(hands)) h.rig.fit(); },
  render,
};
setup().then(() => { render(); window.lab.ready = true; });
