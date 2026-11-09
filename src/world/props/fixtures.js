// Cortina de canutillos e instalación eléctrica vista (cordón trenzado, interruptor, florón).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lathe, mesh } from '../geometry.js';
import { makeCanvas, normalFromHeight } from '../textures.js';
import { mulberry32 } from '../../lib/noise.js';
import { V3 } from './common.js';

// ---------------------------------------------------------------------------
// Cortina de canutillos (InstancedMesh animada)
// ---------------------------------------------------------------------------
export function stripCurtain(R, { x0, x1, top, z }) {
  // tiras de canutillos cada ~3 cm, en cruz (no desaparecen de canto) y con la textura
  // repetida cada 12 cm: canutos de 1,4 cm y cuentas de 4 mm (antes, barras de 9 cm)
  const n = 28;
  const len = top - 0.02;
  const strand = new THREE.PlaneGeometry(0.011, len, 1, 8); // en tramos: cada tira se comba un poco
  const uv = strand.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * (len / 0.12));
  const geo = mergeGeometries([strand, strand.clone().rotateY(Math.PI / 2)]);
  geo.translate(0, -len / 2, 0);
  // cada tira empieza su ristra en otro punto (si no, las cuentas del mismo color se alinean en
  // filas de una tira a otra) y tiene su propia comba
  const aOff = new Float32Array(n), aBow = new Float32Array(n);
  geo.setAttribute('aOff', new THREE.InstancedBufferAttribute(aOff, 1));
  geo.setAttribute('aBow', new THREE.InstancedBufferAttribute(aBow, 1));
  const beads = R.mats.beads2;
  beads.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aOff;\nattribute float aBow;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvMapUv.y += aOff;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n\ttransformed.x += aBow * sin( 3.14159 * clamp( -position.y / ${len.toFixed(4)}, 0.0, 1.0 ) );`);
  };
  beads.customProgramCacheKey = () => 'beads-v2';
  const mesh2 = new THREE.InstancedMesh(geo, beads, n);
  mesh2.castShadow = false;
  const strips = [], tint = new THREE.Color(), rnd = mulberry32(77);
  for (let i = 0; i < n; i++) {
    strips.push({ x: x0 + 0.02 + ((x1 - x0 - 0.04) * i) / (n - 1) + (rnd() - 0.5) * 0.024, ax: 0, az: 0, vx: 0, vz: 0, ph: Math.random() * 10, sy: 0.92 + rnd() * 0.08 });
    mesh2.setColorAt(i, tint.setHSL(0.08, 0.15, 0.82 + rnd() * 0.18)); // unas tiras más sucias o descoloridas que otras
    aOff[i] = rnd();
    aBow[i] = (rnd() - 0.5) * 0.03;
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = V3(1, 1, 1), p = V3(0, 0, 0);
  const update = (dt, t, pushers = []) => {
    for (const s of strips) {
      // corriente de aire suave + empuje del jugador
      let fx = Math.sin(t * 0.7 + s.ph) * 0.02 + Math.sin(t * 1.9 + s.ph * 2) * 0.01;
      let fz = Math.sin(t * 0.5 + s.ph * 1.3) * 0.03;
      for (const pp of pushers) {
        const dx = s.x - pp.x, dz = z - pp.z, dy = pp.y;
        const d = Math.hypot(dx, dz);
        if (d < 0.35 && dy > 0.2 && dy < top) {
          const f = (0.35 - d) * 6;
          fz += Math.sign(dz || -1) * f;
          fx += Math.sign(dx) * f * 0.4;
        }
      }
      s.vx += (fx - s.ax * 4) * dt * 6;
      s.vz += (fz - s.az * 4) * dt * 6;
      s.vx *= 0.96;
      s.vz *= 0.96;
      s.ax = Math.max(-0.6, Math.min(0.6, s.ax + s.vx * dt));
      s.az = Math.max(-0.8, Math.min(0.8, s.az + s.vz * dt));
    }
    strips.forEach((s, i) => {
      e.set(s.az, 0, -s.ax);
      q.setFromEuler(e);
      p.set(s.x, top, z);
      m4.compose(p, q, sc.set(1, s.sy, 1));
      mesh2.setMatrixAt(i, m4);
    });
    mesh2.instanceMatrix.needsUpdate = true;
  };
  update(0.016, 0);
  // corriente de aire: empuja las tiras al azar
  const kick = (strength = 0.5) => {
    for (const s of strips) { s.vz += (Math.random() * 0.6 + 0.4) * strength * 2.2; s.vx += (Math.random() - 0.5) * strength; }
  };
  const g = new THREE.Group();
  g.add(mesh2);
  g.add(mesh(new THREE.CylinderGeometry(0.008, 0.008, x1 - x0 + 0.06, 8), R.simple.iron, (x0 + x1) / 2, top + 0.005, z, { rz: Math.PI / 2 }));
  g.userData.dynamic = true;
  return { group: g, update, kick };
}

// ---------------------------------------------------------------------------
// Instalación eléctrica vista: cable trenzado sobre aisladores, interruptor
// ---------------------------------------------------------------------------
// Instalación vista: cordón trenzado (surcos en hélice cada 14 mm, mapa de normales) sobre
// aisladores de porcelana en carrete clavados en el techo o la pared, con el cable por la
// cintura. mounts: planos donde se clavan [{ axis: 'y'|'x'|'z', at, dir: ±1 hacia el cuarto }];
// cada aislador va al plano más cercano.
let _twistMat = null;

function twistCableMaterial() {
  const W = 64, H = 32, c = makeCanvas(W, H), x = c.getContext('2d'), img = x.createImageData(W, H);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const h = Math.pow(Math.sin(Math.PI * (((u / W) * 2 + v / H) % 1)), 0.6); // dos hilos por paso
    const i = (v * W + u) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * h);
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const nor = new THREE.CanvasTexture(normalFromHeight(c, 3));
  nor.wrapS = nor.wrapT = THREE.RepeatWrapping;
  nor.repeat.set(1 / 0.014, 1);
  return new THREE.MeshStandardMaterial({ name: 'twistCable', color: 0x2e2118, roughness: 0.85, normalMap: nor });
}

export function wiring(R, pts, mounts = []) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => V3(...p)));
  const len = curve.getLength();
  const cable = new THREE.TubeGeometry(curve, Math.max(16, pts.length * 12), 0.0035, 6, false);
  const uv = cable.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * len); // a lo largo, en metros
  g.add(mesh(cable, _twistMat ||= twistCableMaterial(), 0, 0, 0, { cast: false }));
  const n = Math.floor(len / 0.32);
  const spool = lathe([[0, 0], [0.0105, 0], [0.011, 0.002], [0.0075, 0.0055], [0.0068, 0.011], [0.0095, 0.0155], [0.0098, 0.019], [0.006, 0.0205], [0, 0.021]], 10);
  const ins = new THREE.InstancedMesh(spool, R.simple.porcelain, n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V3(1, 1, 1), base = V3(), dir = V3(), up = V3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const p = curve.getPointAt((i + 0.5) / n);
    let best = null;
    for (const m of mounts) { const d = Math.abs(p[m.axis] - m.at); if (!best || d < best.d) best = { ...m, d }; }
    base.copy(p);
    dir.set(0, -1, 0);
    if (best) { base[best.axis] = best.at; dir.set(0, 0, 0); dir[best.axis] = best.dir; }
    const k = best ? THREE.MathUtils.clamp(best.d / 0.0085, 0.8, 2.6) : 1; // la cintura (8,5 mm) a la altura del cable
    ins.setMatrixAt(i, m4.compose(base, q.setFromUnitVectors(up, dir), sc.set(1, k, 1)));
  }
  g.add(ins);
  return g;
}

// Interruptor de superficie de los 60: base de porcelana, tapa abombada de baquelita,
// palanquita y dos tornillos. Cara hacia +Z.
export function lightSwitch(R) {
  const g = new THREE.Group();
  const base = lathe([[0, 0], [0.031, 0], [0.032, 0.004], [0.03, 0.011], [0.026, 0.0135], [0, 0.0135]], 24);
  base.rotateX(Math.PI / 2);
  g.add(mesh(base, R.simple.porcelain, 0, 0, 0));
  // la misma baquelita que el portalámparas (entities/bulb.js), la cree quien la cree antes
  const bake = R.mats.bakelite || (R.mats.bakelite = new THREE.MeshStandardMaterial({ name: 'bakelite', color: 0x1c130e, roughness: 0.42 }));
  const cap = lathe([[0, 0.0135], [0.0225, 0.0135], [0.0228, 0.019], [0.02, 0.025], [0.012, 0.0285], [0, 0.029]], 24);
  cap.rotateX(Math.PI / 2);
  g.add(mesh(cap, bake, 0, 0, 0));
  g.add(mesh(new THREE.CapsuleGeometry(0.0027, 0.012, 4, 8), bake, 0, 0.004, 0.034, { rx: Math.PI / 2 - 0.5 }));
  for (const x of [-0.0265, 0.0265]) g.add(mesh(new THREE.CylinderGeometry(0.0026, 0.0026, 0.0014, 10), R.simple.iron, x, 0, 0.0122, { rx: Math.PI / 2, cast: false }));
  return g;
}

export function ceilingRose(R) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.025, 20), R.simple.porcelain, 0, -0.0125, 0));
  return g;
}
