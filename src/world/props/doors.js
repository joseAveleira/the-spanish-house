// Puertas y ventanas: manivela de latón, hoja de cuarterones, tapajuntas, portón de la calle
// y la ventana con sus contraventanas.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeometry, mesh } from '../geometry.js';
import { V3, _ni } from './common.js';
import { bathRose } from './bathknob.js';

// ---------------------------------------------------------------------------
// Puertas
// ---------------------------------------------------------------------------
// Manivela de puerta de los 60: placa de latón de 4,2 × 17 cm con canto biselado, roseta,
// palanca curvada que acaba en bola aplastada y bocallave negra. Origen: centro de la placa
// sobre la cara de la hoja; sale hacia +Z y la palanca apunta a -X (hacia las bisagras).
let _handleGeo = null;

function mirrorZ(geo) { // copia en espejo (z → -z) con el orden de los triángulos corregido
  const m = geo.clone();
  m.scale(1, 1, -1);
  const p = m.attributes.position, n = m.attributes.normal, u = m.attributes.uv;
  for (let i = 0; i < p.count; i += 3) for (const a of [p, n, u]) {
    if (!a) continue;
    for (let k = 0; k < a.itemSize; k++) { const t = a.array[(i + 1) * a.itemSize + k]; a.array[(i + 1) * a.itemSize + k] = a.array[(i + 2) * a.itemSize + k]; a.array[(i + 2) * a.itemSize + k] = t; }
  }
  return m;
}

function doorHandleGeometry() {
  if (_handleGeo) return _handleGeo;
  const W = 0.042, H = 0.17, r = 0.009, plate = new THREE.Shape();
  plate.moveTo(-W / 2 + r, -H / 2); plate.lineTo(W / 2 - r, -H / 2); plate.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + r);
  plate.lineTo(W / 2, H / 2 - r); plate.quadraticCurveTo(W / 2, H / 2, W / 2 - r, H / 2); plate.lineTo(-W / 2 + r, H / 2);
  plate.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - r); plate.lineTo(-W / 2, -H / 2 + r); plate.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + r, -H / 2);
  const pg = new THREE.ExtrudeGeometry(plate, { depth: 0.0022, bevelEnabled: true, bevelThickness: 0.0009, bevelSize: 0.0012, bevelSegments: 1, curveSegments: 4 });
  pg.translate(0, 0, 0.0009); // la trasera, sobre la madera
  const rose = new THREE.CylinderGeometry(0.0085, 0.0105, 0.008, 12);
  rose.rotateX(Math.PI / 2);
  rose.translate(0, 0.04, 0.008);
  const lever = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V3(0, 0.04, 0.008), V3(0, 0.04, 0.026), V3(-0.012, 0.0402, 0.036), V3(-0.05, 0.041, 0.04), V3(-0.088, 0.0398, 0.04), V3(-0.104, 0.038, 0.037)]), 18, 0.0056, 6);
  const knob = new THREE.SphereGeometry(0.0068, 8, 6);
  knob.scale(1.15, 0.9, 0.85);
  knob.translate(-0.106, 0.0378, 0.0368);
  const brass = mergeGeometries([pg, rose, lever, knob].map(_ni)); // (cada pieza trae sus normales suaves)
  const kh = new THREE.Shape(); // bocallave
  kh.absarc(0, -0.045, 0.0042, -1.2, Math.PI + 1.2, false);
  kh.lineTo(-0.0028, -0.0585); kh.lineTo(0.0028, -0.0585);
  const hole = _ni(new THREE.ShapeGeometry(kh, 10));
  hole.translate(0, 0, 0.0047);
  _handleGeo = { brass, hole, brassBack: mirrorZ(brass), holeBack: mirrorZ(hole) };
  return _handleGeo;
}

// Bocallave de hierro para una llave antigua de paletón: escudo ovalado de 3,4 × 6,4 cm, con el
// ojo redondo arriba y la ranura abajo. Origen: el centro del ojo, sobre la cara de la hoja (+Z)
let _escGeo = null;
function escutcheonGeometry() {
  if (_escGeo) return _escGeo;
  const plate = new THREE.Shape();
  plate.absellipse(0, -0.012, 0.017, 0.032, 0, Math.PI * 2, false, 0);
  const pg = new THREE.ExtrudeGeometry(plate, { depth: 0.0016, bevelEnabled: true, bevelThickness: 0.0007, bevelSize: 0.001, bevelSegments: 1, curveSegments: 16 });
  pg.translate(0, 0, 0.0007);
  const kh = new THREE.Shape(); // el ojo (r 4,6 mm) y la ranura del paletón (14 mm)
  kh.absarc(0, 0, 0.0046, -1.15, Math.PI + 1.15, false);
  kh.lineTo(-0.0024, -0.0185); kh.lineTo(0.0024, -0.0185);
  const hole = _ni(new THREE.ShapeGeometry(kh, 12));
  hole.translate(0, 0, 0.0032);
  const iron = _ni(pg);
  _escGeo = { iron, hole, ironBack: mirrorZ(iron), holeBack: mirrorZ(hole) };
  return _escGeo;
}

// Hoja de cuarterones: dos cristales martelé arriba, dos plafones abajo.
// Origen en la bisagra (abajo); la hoja se extiende hacia +X; cara frontal +Z.
// hardware: 'lever' (manivela de latón), 'bath' (rosetas de pomo con la condena del baño) o
// 'knob' (rosetas de pomo sencillas); con pomo, el pomo va aparte y devuelve dónde va (knob).
// keyhole (con 'knob'): bocallave de hierro bajo el pomo, a los dos lados (devuelve keyhole)
export function doorLeaf(R, { w = 0.82, h = 2.05, glass, hardware = 'lever', keyhole = false }) {
  const g = new THREE.Group();
  const wood = R.mats.doorWood;
  const t = 0.04, st = 0.1;
  g.add(mesh(boxGeometry(st, h, t, { swap: true }), wood, st / 2, h / 2, 0));
  g.add(mesh(boxGeometry(st, h, t, { swap: true }), wood, w - st / 2, h / 2, 0));
  for (const [y, hh] of [[0.11, 0.22], [0.95, 0.16], [h - 0.065, 0.13], [1.55, 0.06]]) g.add(mesh(boxGeometry(w - 2 * st, hh, t), wood, w / 2, y, 0));
  g.add(mesh(boxGeometry(0.06, 0.89, t), wood, w / 2, 1.475, 0));
  g.add(mesh(boxGeometry(0.05, 0.65, t), wood, w / 2, 0.545, 0));
  // plafones inferiores (rehundidos)
  const pw = (w - 2 * st - 0.05) / 2;
  for (const s of [-1, 1]) g.add(mesh(boxGeometry(pw, 0.65, t * 0.45), wood, w / 2 + s * (pw / 2 + 0.025), 0.545, 0));
  // cristales
  const gw = (w - 2 * st - 0.06) / 2;
  const panes = [], paneRects = [];
  for (const [y0, y1] of [[1.03, 1.52], [1.58, h - 0.13]]) {
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(gw, y1 - y0), glass);
      p.position.set(w / 2 + s * (gw / 2 + 0.03), (y0 + y1) / 2, 0.004);
      g.add(p);
      const back = p.clone();
      back.rotation.y = Math.PI;
      back.position.z = -0.004;
      g.add(back);
      panes.push(p, back);
      paneRects.push({ x: p.position.x, y: p.position.y, w: gw, h: y1 - y0 });
    }
  }
  if (hardware === 'bath' || hardware === 'knob') {
    // pomo: roseta con el agujero del cuadradillo a cada lado; la del baño, con la mirilla de la
    // condena por fuera y la palomilla por dentro (los trozos van sueltos en la hoja para que se
    // fundan por material)
    const plain = hardware === 'knob';
    const out = bathRose(R, { plain }), inn = bathRose(R, { inside: true, plain });
    out.group.position.set(w - 0.07, 1.0, t / 2);
    inn.group.position.set(w - 0.07, 1.0, -t / 2);
    inn.group.rotation.y = Math.PI;
    for (const r of [out, inn]) {
      g.add(r.group);
      g.updateMatrixWorld(true);
      for (const c of [...r.group.children]) g.attach(c);
      g.remove(r.group);
    }
    // dónde entra el cuadradillo (cara de la roseta de fuera) y hacia dónde mira (+Z)
    const knob = { mouth: V3(w - 0.07, 1.0, t / 2 + 0.0065), normal: V3(0, 0, 1), inner: V3(w - 0.07, 1.0, -t / 2 - 0.0065), indicator: out.indicator };
    let kh = null;
    if (keyhole) {
      const e = escutcheonGeometry(), ky = 0.875;
      for (const s of [1, -1]) {
        g.add(mesh(s > 0 ? e.iron : e.ironBack, R.simple.iron || R.simple.wick, w - 0.07, ky, s * (t / 2), { cast: false }));
        g.add(mesh(s > 0 ? e.hole : e.holeBack, R.simple.wick, w - 0.07, ky, s * (t / 2), { cast: false }));
      }
      // la boca del ojo, por fuera (+Z, el pasillo) y por dentro; la llave entra a lo largo de -Z
      kh = { mouth: V3(w - 0.07, ky, t / 2 + 0.0032), normal: V3(0, 0, 1), inner: V3(w - 0.07, ky, -t / 2 - 0.0032) };
    }
    return { group: g, panes, paneRects, levers: [], knob, keyhole: kh };
  }
  // manivela de latón sobre placa larga con bocallave, a los dos lados (la de atrás, en espejo)
  const hw = doorHandleGeometry();
  for (const s of [1, -1]) {
    g.add(mesh(s > 0 ? hw.brass : hw.brassBack, R.simple.brass, w - 0.065, 1.0, s * (t / 2), { cast: false }));
    g.add(mesh(s > 0 ? hw.hole : hw.holeBack, R.simple.wick, w - 0.065, 1.0, s * (t / 2), { cast: false }));
  }
  // por dónde se coge cada manivela (el tramo recto de la palanca, en coordenadas de la
  // hoja): las manos la rodean (interaction/grips.js)
  const levers = [1, -1].map((s) => ({ a: V3(w - 0.08, 1.0402, s * 0.0575), b: V3(w - 0.166, 1.0385, s * 0.058), r: 0.0066 }));
  return { group: g, panes, paneRects, levers };
}

// Marco (tapajuntas) alrededor de un hueco, sobre la cara de la pared (+Z local): moldura
// de verdad (canto redondo hacia el hueco, junquillo, cara en pendiente y canto exterior
// redondeado) con ingletes a 45° en las esquinas de arriba. La cara interior es recta hasta
// casi todo el grueso: ahí encaja la hoja de las puertas falsas (B y C).
function casingShape(b, D) {
  const o = Math.max(0.004, D - 0.018); // alto del canto exterior
  const pts = [[0, 0], [0, D - 0.004], [0.0004, D - 0.0022], [0.0012, D - 0.001], [0.0024, D - 0.0002], [0.004, D],
    [0.0155, D], [0.0172, D - 0.0004], [0.0186, D - 0.0016], [0.0194, D - 0.0032], [0.0212, D - 0.0036], [0.026, D - 0.0038],
    [b - 0.016, D - 0.0074], [b - 0.009, D - 0.0086], [b - 0.0045, D - 0.0104], [b - 0.0015, D - 0.0128], [b, o + 0.002], [b, 0]];
  return new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
}

export function doorCasing(R, { w = 0.82, h = 2.05, b = 0.075, depth = 0.052 }) {
  const g = new THREE.Group();
  const shape = casingShape(b, depth);
  // pieza: el perfil (u hacia fuera del hueco, v desde la pared) se extruye lo que mide
  // y luego se coloca con place(u, v, alFinal); la veta va a lo largo (UV intercambiadas).
  // La pata derecha sale en espejo: hay que darle la vuelta a sus triángulos (flip)
  const piece = (len, place, flip = false) => {
    const geo = new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false, steps: 1, curveSegments: 1 });
    const p = geo.attributes.position, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, ...place(p.getX(i), p.getY(i), p.getZ(i) > len / 2));
      uv.setXY(i, uv.getY(i), uv.getX(i));
    }
    if (flip) for (let i = 0; i < p.count; i += 3) for (const a of [p, uv]) {
      const s = a.itemSize, A = a.array;
      for (let k = 0; k < s; k++) { const t = A[(i + 1) * s + k]; A[(i + 1) * s + k] = A[(i + 2) * s + k]; A[(i + 2) * s + k] = t; }
    }
    return toCreasedNormals(geo, 0.7);
  };
  const legL = h + b, topL = w + 2 * b;
  g.add(mesh(piece(legL, (u, v, end) => [-u, end ? h + u : 0, v]), R.mats.doorWood));
  g.add(mesh(piece(legL, (u, v, end) => [w + u, end ? h + u : 0, v], true), R.mats.doorWood));
  g.add(mesh(piece(topL, (u, v, end) => [end ? w + u : -u, h + u, v]), R.mats.doorWood));
  return g;
}

// Portón de la calle con tranca, cerradura, llave y placa del Sagrado Corazón.
// Cara interior hacia +Z local; ancho centrado en x=0.
export function frontDoor(R) {
  const g = new THREE.Group();
  const W = 1.1, H = 2.2, T = 0.07;
  g.add(mesh(boxGeometry(W, H, T, { swap: false }), R.mats.frontWood, 0, H / 2, 0));
  const batten = R.mats.frontWood;
  for (const y of [0.25, 1.1, 1.95]) g.add(mesh(boxGeometry(W - 0.06, 0.12, 0.03), batten, 0, y, T / 2 + 0.015));
  const brace = mesh(boxGeometry(1.16, 0.1, 0.028), batten, 0, 0.675, T / 2 + 0.014, { rz: 0.68 });
  g.add(brace);
  const brace2 = mesh(boxGeometry(1.16, 0.1, 0.028), batten, 0, 1.525, T / 2 + 0.014, { rz: -0.68 });
  g.add(brace2);
  // clavos de forja
  const studs = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.009, 0.011, 0.012, 8), R.simple.iron, 36);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0));
  let k = 0;
  for (const y of [0.25, 1.1, 1.95]) for (let i = 0; i < 12; i++) m4.compose(V3(-0.5 + i * 0.09, y, T / 2 + 0.034), q, V3(1, 1, 1)), studs.setMatrixAt(k++, m4);
  g.add(studs);
  // cerradura y llave
  const iron = R.simple.iron;
  g.add(mesh(new THREE.BoxGeometry(0.2, 0.14, 0.035), iron, 0.36, 1.02, T / 2 + 0.05));
  g.add(mesh(new THREE.TorusGeometry(0.026, 0.006, 6, 16), iron, 0.36, 0.94, T / 2 + 0.09));
  g.add(mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 6), iron, 0.36, 0.995, T / 2 + 0.09));
  // tranca de madera en sus abrazaderas
  g.add(mesh(boxGeometry(1.26, 0.085, 0.065), R.mats.trunkWood, 0, 1.3, T / 2 + 0.09));
  for (const x of [-0.42, 0.42]) {
    g.add(mesh(new THREE.BoxGeometry(0.04, 0.13, 0.11), iron, x, 1.3, T / 2 + 0.08));
  }
  // placa esmaltada
  const plaque = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), R.mats.plaque);
  plaque.scale.set(0.15, 0.2, 1);
  plaque.position.set(0, 1.62, T / 2 + 0.004);
  plaque.castShadow = false;
  g.add(plaque);
  // pila de agua bendita junto a la puerta (en la pared, la coloca la casa)
  return g;
}

// ---------------------------------------------------------------------------
// Ventana: cristalera exterior + contraventanas interiores (una entreabierta)
// ---------------------------------------------------------------------------
export function windowAssembly(R, { x0, x1, y0, y1, zi, zo }) {
  const g = new THREE.Group();
  const wood = R.mats.windowWood;
  const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const zg = zo - 0.08;
  // marco y cristales
  const fr = 0.05;
  g.add(mesh(boxGeometry(w, fr, 0.06), wood, cx, y0 + fr / 2, zg));
  g.add(mesh(boxGeometry(w, fr, 0.06), wood, cx, y1 - fr / 2, zg));
  g.add(mesh(boxGeometry(fr, h, 0.06, { swap: true }), wood, x0 + fr / 2, cy, zg));
  g.add(mesh(boxGeometry(fr, h, 0.06, { swap: true }), wood, x1 - fr / 2, cy, zg));
  g.add(mesh(boxGeometry(0.04, h, 0.05, { swap: true }), wood, cx, cy, zg));
  for (const s of [-1, 1]) {
    const lx = cx + s * w / 4;
    for (let i = 1; i < 3; i++) g.add(mesh(boxGeometry(w / 2 - 0.06, 0.022, 0.03), wood, lx, y0 + (h * i) / 3, zg));
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), R.mats.windowGlass);
  glass.position.set(cx, cy, zg - 0.005);
  glass.rotation.y = Math.PI;
  glass.userData.dynamic = true;
  glass.renderOrder = 1;
  g.add(glass);
  // fondo nocturno (fuera)
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 3), R.mats.sky);
  sky.position.set(cx + 0.3, cy + 0.4, zo + 1.4);
  sky.rotation.y = Math.PI;
  sky.userData.dynamic = true;
  sky.castShadow = false;
  g.add(sky);
  // contraventanas: tablas con rendijas
  const leafW = w / 2, zs = zi + 0.025;
  const makeLeaf = () => {
    const leaf = new THREE.Group();
    const nb = 4, gap = 0.006, bw = (leafW - gap * (nb - 1)) / nb;
    for (let i = 0; i < nb; i++) leaf.add(mesh(boxGeometry(bw, h - 0.01, 0.025, { swap: true }), R.mats.shutterWood, bw / 2 + i * (bw + gap), h / 2, 0));
    for (const y of [0.18, h - 0.18]) leaf.add(mesh(boxGeometry(leafW - 0.04, 0.09, 0.022), R.mats.shutterWood, leafW / 2, y, 0.022));
    leaf.add(mesh(boxGeometry(0.06, h * 0.75, 0.02), R.mats.shutterWood, leafW / 2, h / 2, 0.022, { rz: 0.5 }));
    for (const y of [0.16, h - 0.16]) leaf.add(mesh(new THREE.BoxGeometry(0.14, 0.02, 0.006), R.simple.iron, 0.07, y, 0.035));
    return leaf;
  };
  // hoja izquierda cerrada (bisagra en x0), mirando al cuarto (-Z)
  const left = makeLeaf();
  left.position.set(x0, y0, zs);
  left.rotation.y = Math.PI;
  left.position.x = x0 + leafW;
  g.add(left);
  // hoja derecha entreabierta (bisagra en x1)
  const rightPivot = new THREE.Group();
  rightPivot.position.set(x1, y0, zs);
  rightPivot.userData.dynamic = true;
  const right = makeLeaf();
  const holder = new THREE.Group();
  holder.add(right);
  holder.rotation.y = Math.PI;
  rightPivot.add(holder);
  rightPivot.userData.baseAngle = -1.3;
  rightPivot.rotation.y = rightPivot.userData.baseAngle;
  g.add(rightPivot);
  return { group: g, rightPivot };
}
