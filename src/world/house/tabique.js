// Un hueco tapiado con ladrillo: el de la alcoba (en la pared sur del despacho) y el ventanuco de la
// alcoba que daba a la calle. Ladrillos de rasilla puestos de canto, «a panderete», con sus juntas.
// La puerta de la alcoba la igualaron con yeso y la pintaron con la pared (wallT: el yeso, enrasado con
// ella; wall: el muro del que se copia la pintura, el mismo rodillo y el mismo zócalo, sin costura). Se
// nota poco: el parche, de yeso más nuevo, abomba un pelo y tiene otro tono, con el reborde donde
// acababa el tapajuntas de la puerta que hubo; grietas finas que siguen las juntas del ladrillo, la
// humedad que sube por él, el hollín de las velas de la abuela, su cruz de cal a brochazos y un detente
// de fieltro clavado con una punta. El ventanuco no lleva yeso: entre sus juntas se cuela la luna.
//   crack(n)   se agrieta: polvo, yeso que salta, grietas nuevas (siguen las juntas)
//   burst(o)   revienta un trozo: los ladrillos salen despedidos (hacia el cuarto o hacia fuera)
//   widen()    lo que quedaba se viene abajo
//   reset()    otra vez entero (la noche se repite)
// Todo en el espacio del hueco: X a lo ancho, Y hacia arriba desde la base, el cuarto hacia -Z.
// Los ladrillos son una sola malla instanciada (una llamada de dibujo), los que caen también; sus
// juntas, otra (cada junta se va con su ladrillo: por el boquete se ve la alcoba).
import * as THREE from 'three';
import { withOverlay } from '../materials.js';
import { K, V as rgb, SERIF, makeCanvas, canvasTexture } from '../textures/common.js';
import { mulberry32, valueNoise2D, fbm } from '../../lib/noise.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3();
const BW = 0.24, BH = 0.115, BT = 0.042, J = 0.01; // ladrillo (largo, alto de canto, grueso) y junta
// El yeso enrasado (wallT): su grueso sobre el ladrillo, lo que se separa de la pared (que no se pelee
// con ella), lo que abomba el parche, el tapajuntas que hubo (lo tapa el parche) y lo que la piel pasa
// del hueco (hasta ahí, la pintura de la pared tal cual). Px por metro de la pintura y de su máscara.
const PL = 0.012, LIFT = 0.0015, BULGE = 0.0032, ARCH = 0.07, MARGIN = 0.1, PX = 450, PXM = 225;
const DET = { x: 0.11, y: 1.22 }; // la punta del detente (en el hueco)

// base: punto (mundo) en el centro de la base del hueco, en medio del grueso del muro; yaw: giro
// para que -Z local mire al cuarto; floorY: el suelo, en coordenadas del hueco; wallT: grueso del muro
// (el yeso y el ladrillo, pegados a la cara del cuarto); wall: nombre de la pared (en root) que se copia
export function buildTabique(H, { root, base, yaw = 0, width, height, plaster = true, moon = false, floorY = 0, outside = Infinity, seed = 23, wallT = 0, wall = null }) {
  const { audio, fxRef, markShadowsNear } = H;
  const w = width, h = height, x0 = -w / 2, x1 = w / 2;
  const group = new THREE.Group();
  group.name = 'tabique';
  group.userData.dynamic = true;
  group.position.copy(base);
  group.rotation.y = yaw;
  root.add(group);
  const flush = plaster && wallT > 0;
  const zRoom = flush ? -wallT / 2 : -BT / 2 - 0.008; // la cara del yeso (sin abombar)
  const zB = flush ? zRoom + PL + BT / 2 : 0; // el centro del ladrillo
  const zSurf = flush ? zRoom - LIFT - BULGE : zRoom; // la cara que se ve
  const toWorld = (p) => group.localToWorld(p.clone());
  const FACE_W = toWorld(V(0, h / 2, zSurf)); // (no se mueve: la cara, calculada una vez)

  // ---------------------------------------------------------------- los ladrillos
  const cells = [];
  const rows = Math.ceil(h / (BH + J));
  for (let r = 0; r < rows; r++) {
    const y = Math.min(r * (BH + J) + BH / 2, h - BH / 2);
    const off = (r % 2) * (BW + J) / 2; // a matajunta
    for (let x = x0 - off; x < x1; x += BW + J) {
      const a = Math.max(x0, x), b = Math.min(x1, x + BW);
      if (b - a < 0.03) continue;
      cells.push({ x: (a + b) / 2, y, w: b - a, r });
    }
  }
  const brickMat = new THREE.MeshStandardMaterial({ name: 'brick', color: 0xffffff, map: brickTexture(), roughness: 0.92 });
  const bricks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, BH, BT), brickMat, cells.length);
  bricks.castShadow = true;
  bricks.receiveShadow = true;
  bricks.frustumCulled = false;
  const col = new THREE.Color();
  cells.forEach((c, i) => {
    c.home = V(c.x, c.y, zB + (Math.random() - 0.5) * 0.004);
    c.homeRot = new THREE.Euler((Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.02, (Math.random() - 0.5) * 0.015);
    c.scale = V(c.w, 1, 1);
    col.setHSL(0.035 + Math.random() * 0.025, 0.42 + Math.random() * 0.16, (0.26 + Math.random() * 0.09) * (flush ? 0.86 : 1)); // (bajo el yeso, más apagado)
    bricks.setColorAt(i, col);
  });
  bricks.instanceColor.needsUpdate = true;
  group.add(bricks);
  // detrás: la luz de la luna que se cuela por las juntas (ventanuco) o el mortero de cada junta (una
  // placa por ladrillo, un pelo hundida; se va con él)
  let back;
  if (moon) {
    back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ name: 'moonGap', color: 0x000000, emissive: 0x5d78c8, emissiveIntensity: 0.9, roughness: 1 }));
    back.position.set(0, h / 2, zB + BT / 2 - 0.004);
    back.rotation.y = Math.PI;
  } else {
    const g = new THREE.PlaneGeometry(1, 1);
    g.rotateY(Math.PI); // (mira al cuarto)
    // (y, con el yeso enrasado, tres más: las mochetas y el dintel del hueco que hubo, de mortero viejo,
    // que solo se ven por el boquete; las del muro son yeso limpio y por ahí se verían blancas)
    back = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ name: 'mortar', color: 0x8d8170, roughness: 1, side: THREE.DoubleSide }), cells.length + (flush ? 3 : 0));
    back.name = 'juntas';
    back.frustumCulled = false;
    back.receiveShadow = true;
    if (flush) {
      const n = cells.length, Yax = V(0, 1, 0), Xax = V(1, 0, 0), sc = V();
      back.setMatrixAt(n, _m.compose(_p.set(x1 - 0.0008, h / 2, 0), _q.setFromAxisAngle(Yax, Math.PI / 2), sc.set(wallT, h, 1)));
      back.setMatrixAt(n + 1, _m.compose(_p.set(x0 + 0.0008, h / 2, 0), _q.setFromAxisAngle(Yax, -Math.PI / 2), sc.set(wallT, h, 1)));
      back.setMatrixAt(n + 2, _m.compose(_p.set(0, h - 0.0008, 0), _q.setFromAxisAngle(Xax, -Math.PI / 2), sc.set(w, wallT, 1)));
    }
  }
  group.add(back);
  const zJ = zB - BT / 2 + 0.004;
  const joint = (i, on) => { const c = cells[i]; back.setMatrixAt(i, _m.makeScale(on ? c.w + J : 0, on ? BH + J : 0, 1).setPosition(c.x, c.y, zJ)); };
  function place(i) {
    const c = cells[i];
    _q.setFromEuler(c.rot);
    _m.compose(c.pos, _q, c.state === 'gone' ? _p.set(0, 0, 0) : c.scale);
    bricks.setMatrixAt(i, _m);
  }
  function rebuild() {
    cells.forEach((c, i) => { c.pos = c.home.clone(); c.rot = c.homeRot.clone(); c.state = 'wall'; c.vel = null; place(i); if (back.isInstancedMesh) joint(i, true); });
    bricks.instanceMatrix.needsUpdate = true;
    if (back.isInstancedMesh) back.instanceMatrix.needsUpdate = true;
  }
  rebuild();

  // ---------------------------------------------------------------- el yeso y el detente
  const skin = plaster ? plasterFace({ root, toWorld, wall: flush ? wall : null, flush, w, h, x0, x1, zRoom, cells, rows, seed }) : null;
  if (skin) group.add(skin.mesh);
  const det = plaster ? detente(H.R, {
    x: Math.min(DET.x, x1 - 0.05), y: Math.min(DET.y, h - 0.1), z: zSurf, floorY,
    onLand: (p) => audio?.sfx?.plasterTick?.(toWorld(p), { gain: 0.12 }),
  }) : null;
  if (det) group.add(det.group);

  const loose = [];
  let crackLevel = 0;

  function crack(lvl = crackLevel + 1) {
    crackLevel = Math.max(crackLevel, lvl);
    const spots = skin ? skin.crackTo(crackLevel) : [];
    det?.shake(lvl);
    // el polvo y el yeso que cae, donde salta (o, si nada nuevo, por cualquier sitio)
    const fx = fxRef?.fx;
    for (let k = 0; k < 2 + lvl; k++) {
      const s = spots[k];
      const p = toWorld(s ? V(s[0], s[1], zSurf - 0.01) : V(x0 + 0.08 + Math.random() * (w - 0.16), 0.15 + Math.random() * (h - 0.3), zSurf - 0.01));
      fx?.dustFall?.({ position: p, radius: 0.08, count: 22, duration: 2 });
      fx?.plasterFlakes?.({ position: p, count: 2 });
    }
    const at = toWorld(V(0, h / 2, zSurf));
    audio?.samples?.play('brick_crack', at, { gain: 0.5 + 0.2 * lvl, ref: 0.8, cat: 'scare' }) || audio?.sfx?.plasterTick?.(at, { gain: 0.5 });
  }

  // revienta lo que cae dentro de (cx ± halfW, hasta top): dir = hacia dónde salen (en el hueco)
  function burst({ cx = 0, halfW = 0.3, top = 0.72, bottom = -1, dir = V(0, 0, -1), speed = 2.2, sound = true } = {}) {
    const gone = [];
    cells.forEach((c, i) => {
      if (c.state !== 'wall') return;
      if (Math.abs(c.x - cx) > halfW + c.w * 0.3 || c.y > top || c.y < bottom) return;
      c.state = 'loose';
      c.vel = dir.clone().multiplyScalar(speed * (0.6 + Math.random() * 0.7)).add(V((Math.random() - 0.5) * 1.4, 0.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.4));
      c.spin = V((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14);
      loose.push(i);
      gone.push(i);
      if (back.isInstancedMesh) joint(i, false);
    });
    if (gone.length && back.isInstancedMesh) back.instanceMatrix.needsUpdate = true;
    skin?.hole(gone);
    if (det && top > det.y - 0.1 && Math.abs(det.x - cx) < halfW + 0.12) det.drop();
    const fx = fxRef?.fx;
    const at = toWorld(V(cx, Math.max(0.1, (top + Math.max(0, bottom)) / 2), zSurf - 0.05));
    fx?.dustFall?.({ position: at, radius: 0.35, count: 90, duration: 4 });
    fx?.plasterFlakes?.({ position: at.clone().setY(at.y + 0.2), count: 10 });
    if (sound) audio?.samples?.play('brick_fall', at, { gain: 1, ref: 0.9, cat: 'scare' }) || audio?.thud?.(at, 0.8);
    markShadowsNear?.(at, 3);
    return gone.length;
  }

  function widen(o = {}) { return burst({ halfW: w, top: h * 0.8, speed: 0.9, ...o }); }

  function reset() {
    loose.length = 0;
    crackLevel = 0;
    rebuild();
    skin?.redraw();
    det?.reset();
  }

  // los que caen: gravedad, rebotes en el suelo y quietos sobre una cara; los que salen a la calle
  // (z > outside) desaparecen
  function update(dt) {
    det?.update(dt);
    if (!loose.length) return;
    let moving = 0;
    for (const i of loose) {
      const c = cells[i];
      if (c.state !== 'loose') continue;
      c.vel.y -= 9.8 * dt;
      c.pos.addScaledVector(c.vel, dt);
      c.rot.x += c.spin.x * dt; c.rot.y += c.spin.y * dt; c.rot.z += c.spin.z * dt;
      if (c.pos.z > outside) { c.state = 'gone'; place(i); continue; }
      if (c.pos.y < floorY + BT / 2) {
        c.pos.y = floorY + BT / 2;
        if (Math.abs(c.vel.y) > 0.8) {
          c.vel.y *= -0.28; c.vel.x *= 0.6; c.vel.z *= 0.6; c.spin.multiplyScalar(0.5);
          if (Math.random() < 0.35) audio?.thud?.(toWorld(c.pos), 0.12);
        } else {
          c.vel.set(0, 0, 0); c.spin.set(0, 0, 0);
          c.rot.set(Math.PI / 2 * Math.round(c.rot.x / (Math.PI / 2)), c.rot.y, Math.PI / 2 * Math.round(c.rot.z / (Math.PI / 2))); // tumbado
          c.state = 'rest';
        }
      }
      // no vuelven a meterse en el muro
      const dz = c.pos.z - zB;
      if (c.state === 'loose' && Math.abs(dz) < BT && Math.abs(c.pos.x) < w / 2 && c.pos.y < h && c.vel.z * Math.sign(dz || -1) < 0) c.vel.z = -c.vel.z * 0.3;
      place(i);
      if (c.state === 'loose') moving++;
    }
    bricks.instanceMatrix.needsUpdate = true;
    if (!moving) { loose.length = 0; markShadowsNear?.(toWorld(V(0, h / 2, 0)), 3); }
  }

  return {
    group, crack, burst, widen, reset, update, toWorld,
    back, // lo de detrás (el mortero de las juntas o la luz de luna)
    get crackLevel() { return crackLevel; },
    face: (out = V()) => out.copy(FACE_W),
    mouth: toWorld(V(0, 0, 0)), // la boca, en la base (en medio del muro)
    inward: V(0, 0, -1).applyAxisAngle(V(0, 1, 0), yaw), // hacia el cuarto (mundo)
    width: w, height: h,
  };
}

// ladrillo: barro cocido con motas y bordes más oscuros (el color lo pone cada instancia)
let _brickTex = null;
function brickTexture() {
  if (_brickTex) return _brickTex;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#d8c0b0';
  x.fillRect(0, 0, 128, 64);
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) {
    const v = 150 + rnd() * 90;
    x.fillStyle = `rgba(${v},${v * 0.82},${v * 0.7},${0.25 + rnd() * 0.4})`;
    x.fillRect(rnd() * 128, rnd() * 64, 1 + rnd() * 3, 1 + rnd() * 2);
  }
  const g = x.createLinearGradient(0, 0, 0, 64);
  g.addColorStop(0, 'rgba(60,30,20,0.35)'); g.addColorStop(0.15, 'rgba(0,0,0,0)'); g.addColorStop(0.85, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(60,30,20,0.35)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 64);
  _brickTex = new THREE.CanvasTexture(c);
  _brickTex.colorSpace = THREE.SRGBColorSpace;
  return _brickTex;
}

// ------------------------------------------------------------------------------------------------
// El yeso de la cara del cuarto: una piel (rejilla fina solo en el reborde del parche, que abomba) con
// la pintura de la pared copiada (su misma textura multiplicadora, sus mismas UV: sin costura) y, dentro
// del parche, lo suyo. La máscara (alphaMap, uv1) quita el yeso donde salta (se ve el ladrillo de
// detrás) o revienta.
//   crackTo(n) dibuja las grietas hasta el nivel n (devuelve dónde saltó algo)
//   hole(i[])  el boquete de esos ladrillos, con el yeso roto alrededor
//   redraw()   otra vez como al principio
function plasterFace({ root, toWorld, wall, flush, w, h, x0, x1, zRoom, cells, rows, seed }) {
  const m = flush ? MARGIN : 0, arch = flush ? ARCH : 0;
  const xL = x0 - m, xR = x1 + m, yTop = h + m; // la piel
  const xr = x1 + arch, yr = h + arch; // el reborde del parche
  const W = Math.round((xR - xL) * PX), Hh = Math.round(yTop * PX);
  const sx = W / (xR - xL), sy = Hh / yTop;
  const U = (x) => (xR - x) * sx, Y = (y) => (yTop - y) * sy; // (la izquierda, vista desde el cuarto, es +X)
  const Wm = Math.round((xR - xL) * PXM), Hm = Math.round(yTop * PXM);
  const mx = Wm / (xR - xL), my = Hm / yTop;
  const Um = (x) => (xR - x) * mx, Ym = (y) => (yTop - y) * my;
  const yW0 = toWorld(V(0, 0, 0)).y;

  // ---- la pared: su pintura y cómo se reparte por ella
  const wm = wall ? root.getObjectByName(wall) : null;
  const wc = wm?.material?.userData?.overlay?.image;
  const map = wc?.getContext && wm.geometry?.attributes?.uvOverlay ? wallMapping(wm) : null;
  if (wall && !map) console.warn('[tabique] no encuentro la pintura de la pared', wall);
  const srcCv = makeCanvas(W, Hh), sc = srcCv.getContext('2d', { willReadFrequently: true });
  let halo = null;
  const HC = [179 / 255, 171 / 255, 163 / 255]; // (el color de esa sombra en walls.js: V(0.7, 0.67, 0.64))
  if (map) {
    const sl = map.s(toWorld(V(xR, 0, 0))), sr = map.s(toWorld(V(xL, 0, 0)));
    const kx = wc.width / map.L, ky = wc.height / map.H;
    sc.save();
    if (sl > sr) { sc.translate(W, 0); sc.scale(-1, 1); }
    sc.drawImage(wc, Math.min(sl, sr) * kx, (map.H - (yW0 + yTop - map.y0)) * ky, Math.abs(sr - sl) * kx, yTop * ky, 0, 0, W, Hh);
    sc.restore();
    // la sombra que la pared pinta alrededor de sus huecos (textures/walls.js): dentro del parche ya no
    // hay hueco y se quita casi toda (fuera queda: el cerco de mugre de la puerta que hubo)
    const b = Math.round(0.05 * kx) / kx;
    const hc = makeCanvas(W, Hh), hx = hc.getContext('2d', { willReadFrequently: true });
    hx.filter = `blur(${(b * sx).toFixed(2)}px)`;
    hx.strokeStyle = '#fff';
    hx.lineWidth = 0.05 * sx;
    hx.strokeRect(U(x1 + 0.07), Y(h + 0.07), (w + 0.14) * sx, (h + 0.07) * sy);
    const d = hx.getImageData(0, 0, W, Hh).data;
    halo = new Uint8Array(W * Hh);
    for (let i = 0; i < halo.length; i++) halo[i] = d[i * 4 + 3];
  } else { // (sin pared: una pintura lisa, el ocre y su zócalo)
    sc.fillStyle = K(0.66, 0.58, 0.44);
    sc.fillRect(0, 0, W, Hh);
    sc.fillStyle = K(0.3, 0.15, 0.11);
    sc.fillRect(0, Y(1.12), W, Hh);
  }
  const SRC = sc.getImageData(0, 0, W, Hh).data;
  srcCv.width = 0; // (ya está en SRC)

  // ---- lienzos: color, brillo (alfa = multiplicador de rugosidad, como las paredes), la mezcla y la máscara
  const colCv = makeCanvas(W, Hh), cc = colCv.getContext('2d');
  const glsCv = makeCanvas(W, Hh), gc = glsCv.getContext('2d');
  const ovlCv = makeCanvas(W, Hh), oc = ovlCv.getContext('2d');
  const mskCv = makeCanvas(Wm, Hm), mc = mskCv.getContext('2d');
  const ovlTex = canvasTexture(ovlCv);
  const mskTex = canvasTexture(mskCv, { srgb: false, aniso: 4 });
  mskTex.channel = 1; // (uv1: la misma rejilla que la pintura)
  const clipPatch = (ctx) => { ctx.beginPath(); ctx.rect(U(xr + 0.004), Y(yr + 0.004), (2 * xr + 0.008) * sx, Hh); ctx.clip(); };

  // ---- las juntas del ladrillo: por ellas van, más o menos, las grietas del yeso (escalonadas)
  const bedY = (r) => (r + 1) * (BH + J) - J / 2; // el tendel sobre la hilada r
  const rowAt = (y) => Math.max(0, Math.min(rows - 2, Math.round((y + J / 2) / (BH + J)) - 1));
  const heads = []; // las llagas de cada hilada
  for (let r = 0; r < rows; r++) heads.push(cells.filter((c) => c.r === r).sort((a, b) => a.x - b.x).slice(0, -1).map((c) => c.x + c.w / 2 + J / 2));
  // desde el tendel r, en x: dx (±1) a lo ancho, dy (±1) arriba o abajo, n peldaños (a veces salta una
  // llaga o corta el ladrillo en vez de ir por la junta)
  function stair(rnd, r, x, dx, dy, n) {
    const pts = [[x, bedY(r) + (rnd() - 0.5) * 0.006]];
    for (let k = 0; k < n; k++) {
      const rr = dy > 0 ? r + 1 : r; // la hilada que cruza
      if (rr < 0 || rr >= rows - 1) break;
      const hs = heads[rr].filter((hx) => (hx - x) * dx > 0.012).sort((a, b) => (a - b) * dx);
      const xj = (hs.length && rnd() > 0.33 ? hs[Math.min(hs.length - 1, rnd() < 0.2 ? 1 : 0)] : x + dx * (0.03 + rnd() * 0.07)) + (rnd() - 0.5) * 0.01;
      if (xj < x0 + 0.012 || xj > x1 - 0.012) break;
      const yn = dy > 0 ? bedY(r + 1) : r > 0 ? bedY(r - 1) : 0;
      pts.push([xj, bedY(r) + (rnd() - 0.5) * 0.006], [xj + (rnd() - 0.5) * 0.012, yn + (rnd() - 0.5) * 0.006]);
      x = xj;
      r += dy > 0 ? 1 : -1;
      if (r < 0) break;
    }
    return pts;
  }

  // ---- el guion de las grietas y lo que salta, nivel a nivel (siempre el mismo: la noche se repite)
  const plan = (() => {
    const rnd = mulberry32(seed * 101 + 7);
    const P = { cracks: [[], [], [], []], chips: [[], [], [], []] };
    const add = (lv, pts, wd, a, wander = 1.1, ends = false) => { if (pts.length > 1) P.cracks[lv].push({ pts, w: wd, a, wander, ends }); return pts; };
    // a trozos, con huecos (la junta del relleno con el muro, el reborde del parche)
    const dashes = (lv, a, b, n, wd, al, wander = 1.3) => {
      for (let i = 0, t = rnd() * 0.12; i < n && t < 0.95; i++) {
        const t1 = Math.min(1, t + 0.5 / n + rnd() * (0.7 / n));
        add(lv, [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]], wd, al, wander, true);
        t = t1 + 0.04 + rnd() * (0.35 / n);
      }
    };
    const end = (pts) => pts[pts.length - 1];
    const chipAt = (lv, x, y, r) => P.chips[lv].push(blobPts(rnd, x, y, r * (0.8 + rnd() * 0.5), r * (0.6 + rnd() * 0.4), 0.38, 18));
    // la pintura salta a escamas a lo largo de las grietas (asoma el yeso blanco: lo que se ve de lejos)
    P.flakes = [[], [], [], []];
    const flakesOn = (lv, pts, n) => {
      for (let i = 0; i < n; i++) {
        const k = Math.floor(rnd() * (pts.length - 1)), t = rnd(), [ax, ay] = pts[k], [bx, by] = pts[k + 1], r = 0.005 + rnd() * rnd() * 0.016;
        P.flakes[lv].push(blobPts(rnd, ax + (bx - ax) * t + (rnd() - 0.5) * 0.01, ay + (by - ay) * t + (rnd() - 0.5) * 0.01, r * (0.9 + rnd() * 0.5), r * (0.5 + rnd() * 0.4), 0.45, 14));
      }
    };
    // 0: pelos, apenas. Desde las esquinas de arriba del hueco, por las juntas; la junta del relleno con
    // el muro, el dintel y el reborde del parche, a trozos
    add(0, stair(rnd, rowAt(h - 0.08), x1 - 0.02, -1, -1, 3), 0.85, 0.24, 0.9);
    add(0, stair(rnd, rowAt(h - 0.11), x0 + 0.03, 1, -1, 2), 0.8, 0.2, 0.9);
    add(0, stair(rnd, rowAt(1.02), -0.19, -1, 1, 2), 0.7, 0.16, 0.9);
    dashes(0, [x1, h - 0.02], [x1, h - 0.56], 3, 0.8, 0.2);
    dashes(0, [x0, h - 0.18], [x0, h - 0.62], 2, 0.7, 0.16);
    dashes(0, [0.25, h], [-0.09, h], 2, 0.8, 0.18);
    if (arch) {
      dashes(0, [xr, yr - 0.02], [xr, yr - 0.72], 3, 0.7, 0.16, 1.5);
      dashes(0, [xr - 0.08, yr], [0.02, yr], 2, 0.7, 0.14, 1.5);
      dashes(0, [-xr, yr - 0.05], [-xr, yr - 0.36], 1, 0.7, 0.13, 1.5);
    }
    // 1: las uñas por detrás, abajo en medio: tres grietas que suben (asoman sobre el reclinatorio)
    const r1 = rowAt(0.47), c1 = 0.04;
    const a1 = add(1, stair(rnd, r1, c1, -1, 1, 5), 1.7, 0.85, 1.25);
    const b1 = add(1, stair(rnd, r1, c1, 1, 1, 4), 1.6, 0.85, 1.25);
    add(1, [[c1 - 0.16, bedY(r1) + 0.003], [c1 + 0.2, bedY(r1) - 0.002]], 1.4, 0.75, 1.3, true);
    // 2: siguen subiendo, otras desde el suelo; la junta de la izquierda se abre; salta a trocitos
    const a2 = add(2, stair(rnd, rowAt(end(a1)[1]), end(a1)[0], -1, 1, 4), 2.2, 0.9, 1.3);
    const b2 = add(2, stair(rnd, rowAt(end(b1)[1]), end(b1)[0], 1, 1, 3), 2, 0.9, 1.3);
    add(2, stair(rnd, 0, -0.13, -1, 1, 5), 2, 0.85, 1.3);
    add(2, stair(rnd, 0, 0.19, 1, 1, 4), 1.9, 0.85, 1.3);
    dashes(2, [x1, h - 0.3], [x1, 0.8], 3, 1.5, 0.6, 1.5);
    for (const c of P.cracks[2]) flakesOn(2, c.pts, c.ends ? 0 : 2);
    flakesOn(2, a1, 2);
    chipAt(2, end(a1)[0], end(a1)[1], 0.022);
    chipAt(2, end(b1)[0], end(b1)[1] - 0.02, 0.018);
    chipAt(2, c1 + 0.08, 0.6, 0.028);
    chipAt(2, end(a2)[0] + 0.01, end(a2)[1] - 0.03, 0.02);
    // 3: la red entera, hasta la cruz; las juntas con el muro y el dintel, abiertas; desconchones grandes
    for (const [x, dx, n] of [[c1 + 0.02, -1, 8], [c1, 1, 8], [-0.1, 1, 6], [0.15, -1, 7]]) add(3, stair(rnd, rowAt(0.62 + rnd() * 0.1), x, dx, 1, n), 2.6, 0.92, 1.35);
    add(3, stair(rnd, rowAt(end(b2)[1]), end(b2)[0], -1, 1, 4), 2.4, 0.9, 1.35);
    dashes(3, [x0, h - 0.04], [x0, 0.4], 4, 1.8, 0.7, 1.5);
    dashes(3, [x1, h], [x0 + 0.03, h], 3, 1.8, 0.7, 1.5);
    if (arch) dashes(3, [xr, yr], [xr, 1.0], 3, 1.4, 0.5, 1.6);
    for (const c of P.cracks[3]) flakesOn(3, c.pts, c.ends ? 1 : 2);
    chipAt(3, -0.14, 1.28, 0.022);
    chipAt(3, 0.27, 0.98, 0.03);
    chipAt(3, 0.01, 0.2, 0.09);
    chipAt(3, -0.17, 0.34, 0.06);
    chipAt(3, 0.2, 0.3, 0.055);
    chipAt(3, -0.08, 1.02, 0.03);
    chipAt(3, 0.17, 1.18, 0.026);
    chipAt(3, -0.22, 0.86, 0.035);
    chipAt(3, 0.05, 1.42, 0.024);
    // y, de siempre, un desconchón junto al suelo (la humedad lo soltó): asoma el ladrillo
    P.spall0 = blobPts(rnd, 0.23, 0.065, 0.034, 0.024, 0.45, 18);
    return P;
  })();

  // ---- pinceles
  // una grieta: sigue su guía (las juntas, con las esquinas comidas) temblando (paseo con inercia) y
  // cambiando de grueso (ends: adelgaza por los dos cabos); las gordas, con su sombra y alguna rama
  function drawCrack(c, rnd, depth = 0) {
    let G = c.px ? c.pts : c.pts.map(([x, y]) => [U(x), Y(y)]);
    if (G.length > 2) G = chaikin(G, 0.2);
    const P = [];
    let ox = 0, oy = 0, vx = 0, vy = 0;
    for (let k = 0; k < G.length - 1; k++) {
      const [ax, ay] = G[k], [bx, by] = G[k + 1];
      const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 3));
      for (let s = k ? 1 : 0; s <= n; s++) {
        vx = vx * 0.6 + (rnd() - 0.5) * c.wander;
        vy = vy * 0.6 + (rnd() - 0.5) * c.wander;
        ox = ox * 0.9 + vx;
        oy = oy * 0.9 + vy;
        P.push([ax + (bx - ax) * (s / n) + ox + (rnd() - 0.5) * 0.5, ay + (by - ay) * (s / n) + oy + (rnd() - 0.5) * 0.5]);
      }
    }
    if (P.length < 2) return;
    const N = P.length - 1, Wd = [];
    let q = 0.5;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      q = q * 0.85 + rnd() * 0.15;
      const taper = c.ends ? Math.pow(Math.sin(Math.PI * t), 0.6) : 1 - 0.7 * Math.pow(t, 1.4);
      Wd.push(Math.max(0.3, c.w * taper * (0.55 + 0.9 * q)));
    }
    cc.save();
    clipPatch(cc);
    cc.globalCompositeOperation = 'multiply';
    if (c.w > 1.3) {
      cc.filter = 'blur(1.6px)';
      cc.fillStyle = `rgba(120,98,80,${(0.3 * c.a).toFixed(3)})`;
      cc.fill(ribbon(P, Wd.map((v) => v * 2.8)));
      cc.filter = 'none';
    }
    cc.fillStyle = `rgba(46,32,24,${c.a.toFixed(3)})`;
    cc.fill(ribbon(P, Wd));
    if (c.w >= 1.8) { // (el canto roto de la pintura, a un lado, coge luz)
      cc.globalCompositeOperation = 'source-over';
      cc.fillStyle = K(1.08, 1.05, 0.98, 0.35 * c.a);
      cc.fill(ribbon(offsetPts(P, Wd, 0.7), Wd.map((v) => Math.max(0.5, v * 0.45))));
    }
    cc.restore();
    if (depth === 0 && c.w >= 1.4) { // ramitas
      for (let i = 8 + Math.floor(rnd() * 16); i < N - 6; i += 16 + Math.floor(rnd() * 30)) {
        const [px, py] = P[i], [qx, qy] = P[i + 2];
        const a = Math.atan2(qy - py, qx - px) + (rnd() < 0.5 ? -1 : 1) * (0.5 + rnd() * 0.8), len = (5 + rnd() * 16) * c.w * 0.6;
        drawCrack({ px: true, pts: [[px, py], [px + Math.cos(a) * len, py + Math.sin(a) * len]], w: c.w * 0.45, a: c.a * 0.85, wander: c.wander * 0.6 }, rnd, 1);
      }
    }
  }
  // un contorno (en metros del hueco) en un lienzo, crecido d metros hacia fuera desde su centro
  const pathOf = (b, F, G, d = 0) => {
    const p = new Path2D();
    b.pts.forEach(([x, y], i) => {
      const ux = x - b.x, uy = y - b.y, l = Math.hypot(ux, uy) || 1, k = 1 + d / l;
      const X = F(b.x + ux * k), Yy = G(b.y + uy * k);
      if (i) p.lineTo(X, Yy); else p.moveTo(X, Yy);
    });
    p.closePath();
    return p;
  };
  // lo que salta: el canto del yeso roto (claro, con la raya oscura del borde de la pintura) en la pintura
  function rim(b) {
    cc.save();
    cc.globalCompositeOperation = 'source-over';
    cc.filter = 'blur(4px)'; // (el polvo de yeso, alrededor)
    cc.fillStyle = K(1.1, 1.08, 1.0, 0.16);
    cc.fill(pathOf(b, U, Y, 0.02));
    cc.filter = 'blur(0.5px)';
    cc.fillStyle = K(1.06, 1.03, 0.95, 0.9);
    cc.fill(pathOf(b, U, Y, 0.0045));
    cc.strokeStyle = 'rgba(64,46,34,0.5)';
    cc.lineWidth = 1.1;
    cc.stroke(pathOf(b, U, Y, 0.0058));
    cc.restore();
    gc.fillStyle = '#fff';
    gc.fill(pathOf(b, U, Y, 0.007)); // (yeso roto: mate)
  }
  // la pintura que salta a escamas: asoma el yeso blanco, con el canto oscuro de la pintura
  function flake(b) {
    const p = pathOf(b, U, Y);
    cc.save();
    cc.globalCompositeOperation = 'source-over';
    cc.fillStyle = K(1.0, 0.97, 0.9, 0.92);
    cc.fill(p);
    cc.strokeStyle = 'rgba(70,52,40,0.45)';
    cc.lineWidth = 1;
    cc.stroke(p);
    cc.restore();
    gc.fillStyle = '#fff';
    gc.fill(p);
  }
  const cut = (b) => { mc.fillStyle = '#000'; mc.fill(pathOf(b, Um, Ym)); };

  // la cruz de cal de la abuela: a brochazos finos y no del todo rectos, dos manos, algún goterón; la
  // cal agarra mal en la pintura, se ha lavado a manchas y salta a escamas
  function limeCross(rnd) {
    const L = makeCanvas(W, Hh), x = L.getContext('2d');
    const lime = (a) => `rgba(236,236,224,${Math.max(0, Math.min(1, a)).toFixed(3)})`;
    const bw = 0.02 * sx; // la brocha
    const cxm = -0.012, top = 1.82, bot = 1.32, arm = 1.595, half = 0.145;
    const lean = (rnd() - 0.5) * 0.014;
    for (let coat = 0; coat < 2; coat++) {
      const o = coat ? 0.003 + rnd() * 0.002 : 0, load = coat ? 0.42 : 0.78;
      brush(x, rnd, [U(cxm + lean + o), Y(top + 0.004)], [U(cxm - lean - o + 0.003), Y(bot)], bw, load, lime, (rnd() - 0.5) * 4);
      brush(x, rnd, [U(cxm + half + 0.004), Y(arm + 0.004 - o)], [U(cxm - half), Y(arm - 0.007 + o)], bw * 0.95, load, lime, 1.5 + rnd() * 2);
    }
    for (const [u, v, l] of [[cxm + 0.06 + rnd() * 0.05, arm - 0.011, 0.05], [cxm - 0.09 - rnd() * 0.03, arm - 0.011, 0.018], [cxm - lean + 0.004, bot + 0.003, 0.014]]) {
      drip(x, rnd, U(u), Y(v), (l * (0.6 + rnd() * 0.6)) * sy, 1 + rnd() * 0.9, lime(0.4 + rnd() * 0.25));
    }
    // los años: se lava a manchas y salta a escamas
    x.globalCompositeOperation = 'destination-out';
    x.globalAlpha = 0.55;
    x.drawImage(noiseAlpha(48, 96, seed + 31, 7, 14), U(cxm + half + 0.03), Y(top + 0.03), (2 * half + 0.06) * sx, (top - bot + 0.07) * sy);
    x.globalAlpha = 1;
    for (let i = 0; i < 46; i++) {
      const vert = rnd() < 0.6;
      const u = vert ? cxm + (rnd() - 0.5) * 0.03 : cxm - half + rnd() * 2 * half, v = vert ? bot + rnd() * (top - bot) : arm + (rnd() - 0.5) * 0.03;
      x.fillStyle = `rgba(0,0,0,${(0.6 + rnd() * 0.4).toFixed(2)})`;
      x.beginPath();
      const r = (0.6 + rnd() * rnd() * 4.5) * (sx / 450);
      for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, rr = r * (0.6 + rnd() * 0.7); x.lineTo(U(u) + Math.cos(a) * rr, Y(v) + Math.sin(a) * rr * 0.8); }
      x.fill();
    }
    return L;
  }

  // el hollín: años de velas y de la mariposa al pie del tabique (columnas que suben y se abren, más
  // fuertes abajo) y, sobre el reclinatorio, la pared ahumada donde rezaba
  const SOOT = [[-0.02, 0.05, 1.45, 1.15], [-0.3, 0.04, 1.0, 0.6], [-0.21, 0.03, 0.8, 0.4], [0.23, 0.05, 1.1, 0.65], [0.33, 0.03, 0.8, 0.35]];
  function soot(rnd) {
    cc.save();
    clipPatch(cc);
    cc.globalCompositeOperation = 'multiply';
    cc.filter = `blur(${Math.round(0.05 * sx)}px)`;
    cc.fillStyle = 'rgba(205,198,192,0.65)';
    cc.beginPath(); cc.ellipse(U(-0.01), Y(1.14), 0.27 * sx, 0.4 * sy, 0, 0, Math.PI * 2); cc.fill();
    cc.filter = `blur(${Math.round(0.018 * sx)}px)`;
    for (const [x, y0, len, k] of SOOT) {
      let drift = 0;
      for (let i = 0; i < 11; i++) {
        const t = i / 10, cy = y0 + 0.1 + t * len;
        drift += (rnd() - 0.5) * 0.006;
        const v = 1 - k * 0.26 * (1 - 0.35 * t);
        cc.fillStyle = `rgba(${Math.round(252 * v)},${Math.round(247 * v)},${Math.round(243 * v)},0.6)`;
        cc.beginPath();
        cc.ellipse(U(x + drift), Y(cy), (0.012 + 0.055 * Math.pow(t, 0.75)) * sx, (0.035 + 0.045 * t) * sy, 0, 0, Math.PI * 2);
        cc.fill();
      }
    }
    // la mariposa ahúma más: una lengua estrecha justo encima
    cc.filter = `blur(${Math.round(0.007 * sx)}px)`;
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      cc.fillStyle = `rgba(150,140,132,${(0.28 * (1 - 0.8 * t)).toFixed(3)})`;
      cc.beginPath();
      cc.ellipse(U(-0.02 + (rnd() - 0.5) * 0.006), Y(0.15 + t * 0.36), (0.007 + 0.012 * t) * sx, 0.045 * sy, 0, 0, Math.PI * 2);
      cc.fill();
    }
    cc.restore();
  }

  // ---- como al principio
  let drawn = 0;
  function paintBase() {
    const rnd = mulberry32(seed * 9973 + 1);
    // la pared tal cual; dentro del parche, casi sin la sombra del hueco y con su tono (el yeso nuevo
    // chupa la pintura distinto: un pelo más clara, fría y apagada) y un brillo algo más satinado; el
    // paso, suave (el reborde ya lo marca el relieve)
    const img = cc.createImageData(W, Hh), gim = gc.createImageData(W, Hh), D = img.data, G = gim.data;
    for (let j = 0; j < Hh; j++) {
      const y = yTop - (j + 0.5) / sy;
      for (let i = 0; i < W; i++) {
        const x = xR - (i + 0.5) / sx, o = (j * W + i) * 4;
        const k = flush ? THREE.MathUtils.smoothstep(Math.min(xr - Math.abs(x), yr - y), -0.006, 0.022) : 1;
        let r = SRC[o], g = SRC[o + 1], b = SRC[o + 2];
        if (k > 0) {
          if (halo) { const a = (halo[j * W + i] / 255) * k * 0.6; r /= 1 - a * (1 - HC[0]); g /= 1 - a * (1 - HC[1]); b /= 1 - a * (1 - HC[2]); }
          const l = 0.3 * r + 0.59 * g + 0.11 * b, t = 0.05 * k;
          r = (r + (l - r) * t) * (1 + 0.02 * k);
          g = (g + (l - g) * t) * (1 + 0.02 * k);
          b = (b + (l - b) * t) * (1 + 0.035 * k);
        }
        D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 255;
        G[o] = G[o + 1] = G[o + 2] = 255; G[o + 3] = SRC[o + 3] * (1 - 0.07 * k);
      }
    }
    cc.putImageData(img, 0, 0);
    gc.putImageData(gim, 0, 0);
    // el rodillo agarró menos en el yeso nuevo (su dibujo, algo más apagado) y se ven las pasadas de la llana
    oc.save();
    oc.globalCompositeOperation = 'copy';
    oc.filter = `blur(${Math.round(0.009 * sx)}px)`;
    oc.drawImage(colCv, 0, 0);
    oc.restore();
    cc.save();
    clipPatch(cc);
    cc.globalAlpha = 0.2;
    cc.drawImage(ovlCv, 0, 0);
    cc.globalAlpha = 1;
    cc.filter = 'blur(5px)';
    for (let i = 0; i < 14; i++) {
      const dark = rnd() < 0.5, r = (0.15 + rnd() * 0.3) * sx, a0 = rnd() * Math.PI * 2;
      cc.globalCompositeOperation = dark ? 'multiply' : 'screen';
      cc.strokeStyle = dark ? 'rgba(210,206,200,0.05)' : 'rgba(255,255,255,0.03)';
      cc.lineWidth = (0.03 + rnd() * 0.05) * sx;
      cc.beginPath();
      cc.arc(U(x0 + rnd() * w), Y(0.1 + rnd() * (h - 0.1)), r, a0, a0 + 0.6 + rnd() * 0.9);
      cc.stroke();
    }
    cc.restore();
    // la humedad que sube por el ladrillo (más que por el muro: el yeso nuevo la chupa), con su salitre
    cc.save();
    clipPatch(cc);
    const damp = [
      tideDamp(cc, rnd, U(x1 + 0.025), U(x0 - 0.025), Hh, 0.5 * sy, rgb(0.85, 0.79, 0.67), rgb(0.6, 0.52, 0.4, 0.85)),
      tideDamp(cc, rnd, U(x1 + 0.02), U(0.02), Hh, 0.76 * sy, rgb(0.9, 0.85, 0.75), rgb(0.64, 0.56, 0.44, 0.7)),
    ];
    for (const d of damp) salts(cc, rnd, d.line, sx);
    cc.restore();
    gc.save();
    gc.fillStyle = 'rgba(255,255,255,0.6)';
    for (const d of damp) gc.fill(d.area); // (la humedad, mate)
    gc.restore();
    soot(rnd);
    for (const c of plan.cracks[0]) drawCrack(c, rnd);
    // donde cuelga el detente: más limpio debajo y con su cerco de mugre de tantos años; debajo, el sobado
    // de los dedos de la abuela al tocarlo
    const dx = U(DET.x), dy = Y(DET.y - 0.037);
    cc.save();
    cc.globalCompositeOperation = 'screen';
    cc.filter = 'blur(2px)';
    cc.fillStyle = 'rgba(255,255,255,0.05)';
    cc.beginPath(); cc.ellipse(dx, dy, 0.031 * sx, 0.04 * sy, -0.07, 0, Math.PI * 2); cc.fill();
    cc.globalCompositeOperation = 'multiply';
    cc.strokeStyle = 'rgba(150,134,118,0.4)';
    cc.lineWidth = 3;
    cc.beginPath(); cc.ellipse(dx + 0.5, dy + 1.5, 0.033 * sx, 0.042 * sy, -0.07, 0, Math.PI * 2); cc.stroke();
    cc.filter = 'blur(6px)';
    cc.fillStyle = 'rgba(206,196,186,0.55)';
    cc.beginPath(); cc.ellipse(U(DET.x - 0.01), Y(DET.y - 0.1), 0.032 * sx, 0.024 * sy, 0.2, 0, Math.PI * 2); cc.fill();
    cc.restore();
    gc.save();
    gc.globalCompositeOperation = 'destination-out';
    gc.filter = 'blur(6px)';
    gc.fillStyle = 'rgba(0,0,0,0.14)';
    gc.beginPath(); gc.ellipse(U(DET.x - 0.01), Y(DET.y - 0.1), 0.032 * sx, 0.024 * sy, 0.2, 0, Math.PI * 2); gc.fill();
    gc.restore();
    // la cruz
    const lime = limeCross(rnd);
    cc.save();
    cc.globalAlpha = 0.74;
    cc.drawImage(lime, 0, 0);
    cc.restore();
    gc.drawImage(lime, 0, 0); // (la cal, mate)
    lime.width = 0;
    rim(plan.spall0);
    drawn = 0;
    // la máscara: todo yeso menos el desconchón de abajo
    mc.globalCompositeOperation = 'source-over';
    mc.fillStyle = '#fff';
    mc.fillRect(0, 0, Wm, Hm);
    cut(plan.spall0);
    mskTex.needsUpdate = true;
    compose();
  }
  function compose() {
    oc.save();
    oc.globalCompositeOperation = 'copy';
    oc.drawImage(colCv, 0, 0);
    oc.globalCompositeOperation = 'destination-in';
    oc.drawImage(glsCv, 0, 0);
    oc.restore();
    ovlTex.needsUpdate = true;
  }

  function crackTo(n) {
    const spots = [];
    while (drawn < Math.min(3, n)) {
      drawn++;
      const rnd = mulberry32(seed * 31 + drawn);
      for (const c of plan.cracks[drawn]) { drawCrack(c, rnd); spots.push(c.pts[c.pts.length >> 1]); }
      for (const b of plan.flakes[drawn]) flake(b);
      for (const b of plan.chips[drawn]) { rim(b); cut(b); spots.unshift([b.x, b.y]); }
    }
    if (spots.length) { compose(); mskTex.needsUpdate = true; }
    return spots;
  }

  function hole(idx) {
    if (!idx.length) return;
    const rnd = mulberry32(seed * 57 + idx.length * 13);
    // cada ladrillo que se va se lleva su junta y el yeso de encima, y el yeso se rompe alrededor a
    // trozos (asoman los ladrillos de al lado)
    const pieces = idx.map((i) => { const c = cells[i]; return blobPts(rnd, c.x + (rnd() - 0.5) * 0.03, c.y + (rnd() - 0.5) * 0.02, c.w / 2 + 0.02 + rnd() * 0.05, BH / 2 + 0.018 + rnd() * 0.04, 0.3, 22); });
    for (const b of pieces) rim(b);
    for (const b of pieces) cut(b);
    mc.fillStyle = '#000';
    for (const i of idx) { const c = cells[i]; mc.fillRect(Um(c.x + c.w / 2 + J / 2), Ym(c.y + BH / 2 + J / 2), (c.w + J) * mx, (BH + J) * my); }
    compose();
    mskTex.needsUpdate = true;
  }

  // ---- la piel y su material (el de la pared, con esta pintura y la máscara)
  const sOf = map ? (x, y) => map.s(toWorld(V(x, y, 0))) : (x) => xR - x;
  let mat;
  if (map) {
    const s0 = wm.material;
    const b = new THREE.MeshStandardMaterial({ map: s0.map, normalMap: s0.normalMap, roughnessMap: s0.roughnessMap, color: s0.color.clone(), roughness: s0.roughness, metalness: s0.metalness });
    b.normalScale.copy(s0.normalScale);
    b.userData.ovl = { ...(s0.userData.ovl || {}) };
    mat = withOverlay(b, ovlTex, 'tabiqueYeso');
  } else mat = new THREE.MeshStandardMaterial({ name: 'tabiqueYeso', map: ovlTex, roughness: 0.95 });
  mat.alphaMap = mskTex;
  mat.alphaTest = 0.5;
  const mesh = new THREE.Mesh(skinGeometry({ xL, xR, yTop, xr, yr, zRoom, flush, sOf, yW0, seed }), mat);
  mesh.name = 'tabiqueYeso';
  mesh.receiveShadow = true;
  paintBase();
  return { mesh, crackTo, hole, redraw: paintBase };
}

// esquinas comidas: cada tramo se recorta por sus dos cabos (r de su largo)
function chaikin(G, r = 0.2) {
  const out = [G[0]];
  for (let i = 0; i < G.length - 1; i++) {
    const [ax, ay] = G[i], [bx, by] = G[i + 1];
    out.push([ax + (bx - ax) * r, ay + (by - ay) * r], [ax + (bx - ax) * (1 - r), ay + (by - ay) * (1 - r)]);
  }
  out.push(G[G.length - 1]);
  return out;
}

// una cinta de ancho variable a lo largo de unos puntos (px): la grieta, rellena de una vez
function ribbon(P, Wd) {
  const N = P.length - 1, Lf = [], Rt = [];
  for (let i = 0; i <= N; i++) {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1, hw = Wd[i] / 2;
    dx /= l; dy /= l;
    Lf.push([P[i][0] - dy * hw, P[i][1] + dx * hw]);
    Rt.push([P[i][0] + dy * hw, P[i][1] - dx * hw]);
  }
  const p = new Path2D();
  Lf.forEach(([x, y], i) => { if (i) p.lineTo(x, y); else p.moveTo(x, y); });
  for (let i = N; i >= 0; i--) p.lineTo(Rt[i][0], Rt[i][1]);
  p.closePath();
  return p;
}

// los puntos desplazados a un lado (izquierda del avance), d px más allá del borde de la cinta
function offsetPts(P, Wd, d) {
  const N = P.length - 1;
  return P.map(([x, y], i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(N, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1, o = Wd[i] / 2 + d;
    dx /= l; dy /= l;
    return [x - dy * o, y + dx * o];
  });
}

// humedad que sube del suelo (como risingDamp de textures/common.js, pero devuelve también la línea de
// la marea, donde aflora el salitre)
function tideDamp(ctx, rnd, xa, xb, yFloor, hTop, fill, edge) {
  const nz = valueNoise2D(Math.floor(rnd() * 1e6));
  const n = Math.max(6, Math.floor((xb - xa) / 5)), line = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    line.push([xa + (xb - xa) * t, yFloor - hTop * Math.pow(Math.sin(Math.PI * t), 0.5) * (0.55 + 0.45 * fbm(nz, t * 7, 0.3, 3))]);
  }
  const area = new Path2D();
  area.moveTo(xa, yFloor);
  for (const [x, y] of line) area.lineTo(x, y);
  area.lineTo(xb, yFloor);
  area.closePath();
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.filter = 'blur(2px)';
  ctx.fillStyle = fill;
  ctx.fill(area);
  ctx.beginPath();
  line.forEach(([x, y], i) => { if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
  ctx.strokeStyle = edge;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  return { area, line };
}

// el salitre en la línea de la marea: a rodales (unos tramos sí y otros no, poco en los cabos), una
// franja blanquecina deshilachada y algún cristalito, más por debajo de la línea que por encima
function salts(ctx, rnd, line, sx) {
  const N = line.length - 1;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.filter = 'blur(3.5px)';
  ctx.strokeStyle = K(1.12, 1.12, 1.08, 0.2);
  ctx.lineWidth = 0.012 * sx;
  for (let i = Math.round(N * 0.12); i < N * 0.88;) {
    const len = 3 + Math.floor(rnd() * 8);
    ctx.beginPath();
    for (let k = i; k <= Math.min(N, i + len); k++) { const [x, y] = line[k]; if (k === i) ctx.moveTo(x, y + 3); else ctx.lineTo(x, y + 3); }
    ctx.stroke();
    i += len + 2 + Math.floor(rnd() * 10);
  }
  ctx.filter = 'none';
  for (let i = 0; i < 170; i++) {
    const k = Math.floor(N * (0.1 + rnd() * 0.79)), t = rnd(), [ax, ay] = line[k], [bx, by] = line[k + 1];
    ctx.fillStyle = K(1.16, 1.16, 1.12, 0.08 + rnd() * 0.2);
    ctx.fillRect(ax + (bx - ax) * t, ay + (by - ay) * t + (rnd() - 0.25) * 0.02 * sx, 1 + rnd(), 1 + rnd() * 0.8);
  }
  ctx.restore();
}

// cómo reparte una pared (wallGeometry de geometry.js) su textura multiplicadora: uv = (s, y) en metros,
// uvOverlay = (s / L, (y - y0) / H); s, lo largo desde su extremo A
function wallMapping(wm) {
  wm.updateWorldMatrix(true, false);
  const g = wm.geometry, P = g.attributes.position, UV = g.attributes.uv, OV = g.attributes.uvOverlay;
  let iA = 0, iB = 0, iD = 0, iT = 0;
  for (let i = 1; i < P.count; i++) {
    if (UV.getX(i) < UV.getX(iA)) iA = i;
    if (UV.getX(i) > UV.getX(iB)) iB = i;
    if (UV.getY(i) < UV.getY(iD)) iD = i;
    if (UV.getY(i) > UV.getY(iT)) iT = i;
  }
  const pA = V().fromBufferAttribute(P, iA).applyMatrix4(wm.matrixWorld), pB = V().fromBufferAttribute(P, iB).applyMatrix4(wm.matrixWorld);
  const sA = UV.getX(iA), sB = UV.getX(iB);
  const dir = pB.clone().sub(pA).setY(0).divideScalar(sB - sA); // (unitario: s va en metros)
  const A = pA.clone().addScaledVector(dir, -sA).setY(0);
  const Hw = (UV.getY(iT) - UV.getY(iD)) / (OV.getY(iT) - OV.getY(iD));
  return { L: sB / OV.getX(iB), H: Hw, y0: UV.getY(iD) - OV.getY(iD) * Hw, s: (p) => _p.subVectors(p, A).dot(dir) };
}

// La piel del yeso: plana, salvo el reborde del parche (rejilla fina: abomba un par de milímetros, con su
// canto suave, y no igual en todo el largo). uv = las de la pared (su yeso sigue sin costura); uvOverlay
// y uv1 = la pintura y la máscara
function skinGeometry({ xL, xR, yTop, xr, yr, zRoom, flush, sOf, yW0, seed }) {
  const xs = flush ? [xL, -xr - 0.006, -xr - 0.002, -xr + 0.003, -xr + 0.008, -xr + 0.014, xr - 0.014, xr - 0.008, xr - 0.003, xr + 0.002, xr + 0.006, xR] : [xL, xR];
  const ys = flush ? [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.75, yr - 0.014, yr - 0.008, yr - 0.003, yr + 0.002, yr + 0.006, yTop] : [0, yTop];
  const nz = valueNoise2D(seed + 11);
  const pos = [], uv = [], ov = [];
  for (const y of ys) {
    for (const x of xs) {
      const s = flush ? THREE.MathUtils.smoothstep(Math.min(xr - Math.abs(x), yr - y), -0.004, 0.01) : 0;
      pos.push(x, y, zRoom - (flush ? LIFT : 0) - BULGE * (0.75 + 0.5 * nz(x * 4 + 3, y * 4)) * s);
      uv.push(sOf(x, y), yW0 + y);
      ov.push((xR - x) / (xR - xL), y / yTop);
    }
  }
  const nx = xs.length, idx = [];
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
      idx.push(a, c, b, b, c, d); // (de cara a -Z)
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uvOverlay', new THREE.Float32BufferAttribute(ov, 2));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(ov.slice(), 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// contorno irregular de algo que salta (en metros), con su centro
function blobPts(rnd, cx, cy, rx, ry, rough = 0.4, n = 20) {
  const ph = rnd() * 10, k1 = 2 + Math.floor(rnd() * 3), k2 = 5 + Math.floor(rnd() * 4), pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + rough * (0.6 * Math.sin(a * k1 + ph) + 0.4 * Math.sin(a * k2 + ph * 1.7)) + rough * 0.45 * (rnd() - 0.5);
    pts.push([cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r]);
  }
  return { x: cx, y: cy, pts };
}

// un brochazo de A a B (px), algo combado (bow, px): cerdas que se van quedando sin cal, con calvas, y
// la brocha que se cierra al levantarla; debajo, una pasada aguada
function brush(x, rnd, A, B, bw, load, color, bow = 0) {
  const dx = B[0] - A[0], dy = B[1] - A[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
  const at = (t, off) => { const b = bow * Math.sin(Math.PI * t) + off; return [A[0] + dx * t + nx * b, A[1] + dy * t + ny * b]; };
  const steps = Math.ceil(len / 3);
  x.lineCap = 'round';
  x.lineJoin = 'round';
  x.strokeStyle = color(0.18 * load);
  x.lineWidth = bw * 0.8;
  x.beginPath();
  for (let s = 0; s <= steps; s++) { const p = at(s / steps, 0); if (s) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }
  x.stroke();
  const p0 = at(0.02, 0);
  x.fillStyle = color(0.32 * load); // (donde apoya la brocha, más cargado)
  x.beginPath(); x.ellipse(p0[0], p0[1], bw * 0.55, bw * 0.42, Math.atan2(dy, dx), 0, Math.PI * 2); x.fill();
  const nb = Math.max(7, Math.round(bw * 1.2));
  x.lineCap = 'butt';
  for (let b = 0; b < nb; b++) {
    const off = (b / (nb - 1) - 0.5) * bw + (rnd() - 0.5) * 1.4;
    const a0 = load * (0.4 + rnd() * 0.6), decay = 0.4 + rnd() * 1.8, stop = 1 - rnd() * rnd() * 0.35;
    let wob = 0;
    x.lineWidth = 0.7 + rnd() * 1.4;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps;
      if (t0 > stop) break;
      wob = wob * 0.9 + (rnd() - 0.5) * 0.4;
      if (rnd() < 0.05 + 0.3 * t0 * t0) continue; // (calvas: se seca hacia el final)
      const a = a0 * Math.exp(-decay * t0);
      if (a < 0.03) continue;
      const k = 1 - 0.18 * t0, q0 = at(t0, off * k + wob), q1 = at(t1, off * k + wob);
      x.strokeStyle = color(a);
      x.beginPath(); x.moveTo(q0[0], q0[1]); x.lineTo(q1[0], q1[1]); x.stroke();
    }
  }
}

// un goterón: baja adelgazando, con su gota al final
function drip(x, rnd, px, py, len, wd, color) {
  x.strokeStyle = color;
  x.fillStyle = color;
  x.lineCap = 'round';
  let cx = px;
  const n = 5;
  for (let i = 0; i < n; i++) {
    const nx = cx + (rnd() - 0.5) * 0.8;
    x.lineWidth = Math.max(0.6, wd * (1 - (i / n) * 0.6));
    x.beginPath(); x.moveTo(cx, py + (len * i) / n); x.lineTo(nx, py + (len * (i + 1)) / n); x.stroke();
    cx = nx;
  }
  x.beginPath(); x.arc(cx, py + len, wd * 0.75, 0, Math.PI * 2); x.fill();
}

// ruido en el alfa (manchas de lavado)
function noiseAlpha(w, h, seed, fx, fy) {
  const c = makeCanvas(w, h), x = c.getContext('2d'), img = x.createImageData(w, h), nz = valueNoise2D(seed);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const v = fbm(nz, (i / w) * fx, (j / h) * fy, 3);
      img.data[(j * w + i) * 4 + 3] = Math.max(0, Math.min(255, (v - 0.42) * 4 * 255));
    }
  }
  x.putImageData(img, 0, 0);
  return c;
}

// ------------------------------------------------------------------------------------------------
// El detente de la abuela: un óvalo de fieltro con el Sagrado Corazón bordado y su letrero, clavado con
// una punta (cuelga algo torcido y, abajo, se separa un pelo de la pared). Con los golpes se mece; con las
// últimas grietas (o si se viene abajo el tabique), se cae al suelo.
function detente(R, { x, y, z, floorY = 0, onLand }) {
  const DW = 0.068, DH = 0.084, TOP = 0.0052; // (la punta, en el ribete: a 5 mm del borde de arriba)
  const geo = new THREE.PlaneGeometry(DW, DH, 3, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const down = (DH / 2 - p.getY(i)) / DH, side = p.getX(i) / (DW / 2);
    p.setZ(i, 0.0005 + 0.0034 * Math.pow(down, 1.6) + 0.0012 * side * side * down);
  }
  geo.rotateY(Math.PI); // (de cara al cuarto; lo de abajo se separa hacia él)
  geo.translate(0, -(DH / 2 - TOP), 0); // (la punta, en el origen)
  geo.computeVertexNormals();
  const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'detente', map: detenteTexture(), alphaTest: 0.5, roughness: 0.93, side: THREE.DoubleSide }));
  const iron = R?.simple?.rustyIron || new THREE.MeshStandardMaterial({ name: 'rustyIron', color: 0x2a221c, roughness: 0.75, metalness: 0.6 });
  const nail = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0035, 0.0018, 10), iron);
  nail.rotation.x = Math.PI / 2;
  nail.position.z = -0.0012;
  const g = new THREE.Group();
  g.name = 'detente';
  g.add(cloth, nail);
  for (const o of [cloth, nail]) { o.castShadow = false; o.receiveShadow = true; }
  const REST = -0.07, home = V(x, y, z - 0.0004);
  const st = { mode: 'pinned', a: REST, v: 0, t: 0, from: V(), to: V(), spin: 0 };
  function reset() { st.mode = 'pinned'; st.a = REST; st.v = 0; g.position.copy(home); g.rotation.set(0, 0, REST); }
  reset();
  return {
    group: g, x, y, reset,
    shake(n) { if (st.mode === 'pinned') st.v += (Math.random() < 0.5 ? -1 : 1) * (1.4 + 1.2 * n); if (n >= 3) this.drop(); },
    drop() {
      if (st.mode !== 'pinned') return;
      st.mode = 'fall';
      st.t = 0;
      st.from.copy(g.position);
      st.to.set(x + (Math.random() - 0.5) * 0.05, floorY + 0.0012, z - 0.03 - Math.random() * 0.03);
      st.spin = (Math.random() - 0.5) * 1.2;
    },
    update(dt) {
      if (st.mode === 'pinned') {
        if (Math.abs(st.v) < 1e-4 && Math.abs(st.a - REST) < 1e-4) return;
        st.v += (-45 * (st.a - REST) - 3.5 * st.v) * dt;
        st.a += st.v * dt;
        g.rotation.z = st.a;
      } else if (st.mode === 'fall') {
        // cae despacio (es trapo), revoloteando, y queda tumbado boca arriba
        st.t += dt;
        const k = Math.min(1, st.t / 0.62), e = k * k;
        g.position.set(st.from.x + (st.to.x - st.from.x) * k + Math.sin(st.t * 11) * 0.01 * (1 - k), st.from.y + (st.to.y - st.from.y) * e, st.from.z + (st.to.z - st.from.z) * Math.sqrt(k));
        g.rotation.set((Math.PI / 2) * THREE.MathUtils.smoothstep(k, 0.05, 1) + Math.sin(st.t * 15) * 0.35 * (1 - k), 0, st.a + st.spin * k + Math.sin(st.t * 9) * 0.3 * (1 - k));
        if (k >= 1) { st.mode = 'rest'; g.rotation.set(Math.PI / 2, 0, st.a + st.spin); onLand?.(g.position); }
      }
    },
  };
}

let _detTex = null;
function detenteTexture() {
  if (_detTex) return _detTex;
  const W = 256, H = 320, c = makeCanvas(W, H), x = c.getContext('2d');
  const rnd = mulberry32(1974);
  const cx = W / 2, cy = H / 2, rx = W / 2 - 4, ry = H / 2 - 4;
  // el contorno, picado (tijera de picos) y algo deshilachado
  const edge = new Path2D();
  const N = 110;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2, k = (i % 2 ? 0.972 : 1) - rnd() * 0.012;
    const px = cx + Math.cos(a) * rx * k, py = cy + Math.sin(a) * ry * k;
    if (i) edge.lineTo(px, py); else edge.moveTo(px, py);
  }
  edge.closePath();
  x.save();
  x.clip(edge);
  // fieltro crudo, con su pelusa
  x.fillStyle = '#ddcfae';
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const dark = rnd() < 0.5, px = rnd() * W, py = rnd() * H, a = rnd() * Math.PI, l = 2 + rnd() * 5;
    x.strokeStyle = dark ? `rgba(120,98,66,${(0.05 + rnd() * 0.07).toFixed(3)})` : `rgba(255,250,236,${(0.05 + rnd() * 0.08).toFixed(3)})`;
    x.lineWidth = 0.6 + rnd() * 0.7;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  // el ribete rojo, a punto de cadeneta
  x.strokeStyle = '#8e1c16';
  x.lineWidth = 9;
  x.beginPath(); x.ellipse(cx, cy, rx - 15, ry - 15, 0, 0, Math.PI * 2); x.stroke();
  x.strokeStyle = 'rgba(58,8,6,0.55)';
  x.lineWidth = 1;
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2, b = a + (Math.PI * 2) / 128;
    x.beginPath();
    x.moveTo(cx + Math.cos(a) * (rx - 19), cy + Math.sin(a) * (ry - 19));
    x.lineTo(cx + Math.cos(b) * (rx - 15), cy + Math.sin(b) * (ry - 15));
    x.lineTo(cx + Math.cos(a) * (rx - 11), cy + Math.sin(a) * (ry - 11));
    x.stroke();
  }
  // el letrero
  x.fillStyle = '#7d1611';
  arcText(x, '¡DETENTE!', cx, cy, rx - 42, ry - 42, -Math.PI / 2, true, `bold 25px ${SERIF}`);
  arcText(x, 'EL CORAZÓN DE JESÚS ESTÁ CONMIGO', cx, cy, rx - 32, ry - 32, Math.PI / 2, false, `bold 13px ${SERIF}`);
  // el Sagrado Corazón: rayos, llamas y la cruz, la corona de espinas, la llaga
  const hx = cx, hy = cy + 16, s = 50;
  x.strokeStyle = 'rgba(176,132,52,0.85)';
  x.lineWidth = 1.4;
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2, r0 = s * 0.95, r1 = s * (1.32 + (i % 2) * 0.12);
    x.beginPath(); x.moveTo(hx + Math.cos(a) * r0, hy - 4 + Math.sin(a) * r0 * 0.95); x.lineTo(hx + Math.cos(a) * r1, hy - 4 + Math.sin(a) * r1 * 0.95); x.stroke();
  }
  const top = hy - s * 0.3;
  for (const [ox, hgt, wd, colr] of [[-10, 26, 9, '#d8772a'], [10, 24, 9, '#d8772a'], [0, 36, 11, '#e08a2e'], [0, 24, 6, '#f1c95a']]) {
    x.fillStyle = colr;
    x.beginPath();
    x.moveTo(hx + ox - wd, top + 4);
    x.quadraticCurveTo(hx + ox - wd * 0.9, top - hgt * 0.55, hx + ox + wd * 0.15, top - hgt);
    x.quadraticCurveTo(hx + ox + wd * 0.35, top - hgt * 0.45, hx + ox + wd, top + 4);
    x.closePath();
    x.fill();
  }
  x.strokeStyle = '#5a3d17';
  x.lineWidth = 3.2;
  x.beginPath(); x.moveTo(hx, top - 46); x.lineTo(hx, top - 18); x.moveTo(hx - 8, top - 38); x.lineTo(hx + 8, top - 38); x.stroke();
  const heart = new Path2D();
  heart.moveTo(hx, hy + s * 0.66);
  heart.bezierCurveTo(hx - s * 1.0, hy + s * 0.05, hx - s * 0.66, hy - s * 0.66, hx, hy - s * 0.3);
  heart.bezierCurveTo(hx + s * 0.66, hy - s * 0.66, hx + s * 1.0, hy + s * 0.05, hx, hy + s * 0.66);
  heart.closePath();
  const hg = x.createRadialGradient(hx - s * 0.3, hy - s * 0.25, 4, hx, hy, s * 0.95);
  hg.addColorStop(0, '#c8352a'); hg.addColorStop(0.55, '#a11f17'); hg.addColorStop(1, '#5f0e0a');
  x.fillStyle = hg;
  x.fill(heart);
  x.strokeStyle = '#4a0a07';
  x.lineWidth = 2;
  x.stroke(heart);
  x.lineCap = 'round';
  for (let k = 0; k < 3; k++) { // la corona de espinas: una rama trenzada
    x.strokeStyle = k === 1 ? '#6d6534' : '#3d3a1f';
    x.lineWidth = k === 1 ? 2 : 2.6;
    x.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2, ex = hx + Math.cos(a) * s * 0.74, ey = hy - s * 0.02 + Math.sin(a) * s * 0.17 + Math.sin(a * 9 + k * 2.1) * 1.6;
      if (i) x.lineTo(ex, ey); else x.moveTo(ex, ey);
    }
    x.stroke();
  }
  x.strokeStyle = '#2f2c18';
  x.lineWidth = 1.2;
  for (let i = 0; i < 18; i++) {
    const a = rnd() * Math.PI * 2, ex = hx + Math.cos(a) * s * 0.74, ey = hy - s * 0.02 + Math.sin(a) * s * 0.17, d = rnd() * Math.PI * 2;
    x.beginPath(); x.moveTo(ex, ey); x.lineTo(ex + Math.cos(d) * 5, ey + Math.sin(d) * 5); x.stroke();
  }
  x.strokeStyle = '#3a0705';
  x.lineWidth = 2.4;
  x.beginPath(); x.moveTo(hx - s * 0.32, hy + s * 0.2); x.quadraticCurveTo(hx - s * 0.18, hy + s * 0.14, hx - s * 0.06, hy + s * 0.22); x.stroke();
  x.fillStyle = '#6a0c08';
  for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(hx - s * 0.2 + i * 5, hy + s * 0.33 + i * 6, 1.8, 2.8, 0, 0, Math.PI * 2); x.fill(); }
  // los años: desvaído, mugre en el borde y abajo (donde lo tocaban), el óxido de la punta
  x.globalCompositeOperation = 'multiply';
  x.fillStyle = 'rgba(232,224,208,1)';
  x.fillRect(0, 0, W, H);
  const eg = x.createRadialGradient(cx, cy - 12, Math.min(rx, ry) * 0.55, cx, cy, ry * 1.05);
  eg.addColorStop(0, 'rgba(255,255,255,1)'); eg.addColorStop(1, 'rgba(170,144,104,1)');
  x.fillStyle = eg;
  x.fillRect(0, 0, W, H);
  x.filter = 'blur(10px)';
  x.fillStyle = 'rgba(160,136,108,0.75)';
  x.beginPath(); x.ellipse(cx + 14, H - 48, 56, 34, 0.3, 0, Math.PI * 2); x.fill();
  for (let i = 0; i < 12; i++) {
    x.fillStyle = `rgba(150,120,80,${(0.1 + rnd() * 0.2).toFixed(2)})`;
    x.beginPath(); x.arc(rnd() * W, rnd() * H, 3 + rnd() * 12, 0, Math.PI * 2); x.fill();
  }
  x.filter = 'blur(3px)';
  x.fillStyle = 'rgba(132,70,30,0.7)';
  x.beginPath(); x.ellipse(cx + 1, 24, 9, 12, 0, 0, Math.PI * 2); x.fill();
  x.filter = 'none';
  x.globalCompositeOperation = 'source-over';
  x.fillStyle = 'rgba(40,24,14,0.8)'; // el agujero de la punta
  x.beginPath(); x.arc(cx, 20, 2.5, 0, Math.PI * 2); x.fill();
  x.restore();
  _detTex = canvasTexture(c, { aniso: 4 });
  return _detTex;
}

// letras a lo largo de una elipse: arriba, de pie hacia fuera; abajo, leyéndose de izquierda a derecha
function arcText(x, text, cx, cy, rx, ry, at, top, font) {
  x.save();
  x.font = font;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const chars = [...text], ws = chars.map((ch) => x.measureText(ch).width * 1.08);
  const speed = (a) => Math.hypot(rx * Math.sin(a), ry * Math.cos(a)); // (lo que avanza por radián)
  const total = ws.reduce((s, v) => s + v, 0);
  const dir = top ? 1 : -1;
  let a = at - dir * (total / speed(at)) / 2;
  chars.forEach((ch, i) => {
    const am = a + (dir * ws[i]) / speed(a) / 2;
    const px = cx + Math.cos(am) * rx, py = cy + Math.sin(am) * ry;
    const rot = top ? Math.atan2(ry * Math.cos(am), -rx * Math.sin(am)) : Math.atan2(-ry * Math.cos(am), rx * Math.sin(am));
    x.save();
    x.translate(px, py);
    x.rotate(rot);
    x.fillText(ch, 0, 0);
    x.restore();
    a += (dir * ws[i]) / speed(a);
  });
  x.restore();
}
