// La escopeta del abuelo: paralela de perrillos (de martillos), del calibre 12, hecha en Eibar en
// los años 30: cañones pavonados de 70 cm con su banda, báscula gris de cementado con un grabado
// gastado, dos perrillos, dos gatillos, guardamanos corto y culata inglesa de nogal muy sobada.
// Y los cartuchos de papel rojo con culote de latón (de la marca RÍO, como los de la canana).
//
// Origen: en la garganta de la culata, donde la coge la mano (justo detrás del guardamonte).
// Los cañones van hacia -Z; arriba, +Y. Los cañones cuelgan de 'barrels' (bisagra en hinge):
// se abren girando en -X (la boca baja y las recámaras suben: así se cargan). Abierta se ven las
// bocas de las recámaras (negras por dentro, con su canto de acero claro); cerrada, las tapan los
// hombros de la báscula.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from '../geometry.js';
import { V3, _ni } from './common.js';

export const GUN = {
  muzzleZ: -0.83, // boca de los cañones
  breechZ: -0.125, // recámaras
  boreY: 0.046, // altura del eje de los cañones
  boreX: 0.0118, // media separación entre cañones
  hinge: V3(0, 0.021, -0.17), // el pasador de la bisagra
  chamber: { r: 0.0104 }, // la boca de la recámara (el cartucho entra justo)
  shell: { len: 0.068, r: 0.0103, rim: 0.0118, head: 0.012 },
};

// Tubo hecho a base de secciones (superelipses) a lo largo de Z: [z, yCentro, semiancho, semialto, n]
function loft(stations, seg = 14) {
  const pos = [], idx = [], uv = [];
  const dir = Math.sign(stations[stations.length - 1][0] - stations[0][0]) || 1; // (las caras, hacia fuera)
  stations.forEach(([z, yc, hw, hh, n = 2.6], i) => {
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const ex = 2 / n;
      pos.push(Math.sign(c) * Math.pow(Math.abs(c), ex) * hw, yc + Math.sign(s) * Math.pow(Math.abs(s), ex) * hh, z);
      uv.push(k / seg, i / (stations.length - 1));
    }
    if (i > 0) {
      const b = (i - 1) * seg, t = i * seg;
      for (let k = 0; k < seg; k++) {
        const k2 = (k + 1) % seg;
        if (dir < 0) idx.push(b + k, t + k, b + k2, b + k2, t + k, t + k2);
        else idx.push(b + k, b + k2, t + k, b + k2, t + k2, t + k);
      }
    }
  });
  // tapas
  const cap = (i, flip) => {
    const [z, yc] = stations[i], c = pos.length / 3;
    pos.push(0, yc, z);
    uv.push(0.5, i ? 1 : 0);
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg);
      if (flip) idx.push(c, b, a); else idx.push(c, a, b);
    }
  };
  cap(0, dir > 0);
  cap(stations.length - 1, dir < 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function tube(r0, r1, z0, z1, x, y, seg = 16) {
  const g = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg, 1, false);
  g.rotateX(-Math.PI / 2); // eje a lo largo de Z (r0 en z0)
  g.translate(x, y, (z0 + z1) / 2);
  return g;
}

let _geo = null;
function gunGeometry() {
  if (_geo) return _geo;
  const G = GUN, mz = G.muzzleZ, bz = G.breechZ, by = G.boreY, bx = G.boreX;
  // --- cañones (en el marco de la bisagra: se restan al final)
  const steel = [];
  for (const s of [-1, 1]) steel.push(tube(0.0122, 0.0108, bz, mz, s * bx, by, 18));
  // los tetones de debajo (el gancho que abraza el pasador): cerrada quedan dentro de la báscula
  const lump = new THREE.BoxGeometry(0.014, 0.015, 0.04);
  lump.translate(0, 0.028, -0.152);
  steel.push(lump);
  // banda superior y costilla inferior
  const rib = new THREE.BoxGeometry(0.009, 0.004, Math.abs(mz - bz) - 0.01);
  rib.translate(0, by + 0.0105, (mz + bz) / 2 - 0.005);
  steel.push(rib);
  const low = new THREE.BoxGeometry(0.008, 0.006, Math.abs(mz - bz) - 0.2);
  low.translate(0, by - 0.012, (mz + bz) / 2 + 0.08);
  steel.push(low);
  // las bocas, por dentro negras
  const bores = [];
  for (const s of [-1, 1]) {
    const d = new THREE.CircleGeometry(0.0091, 16);
    d.rotateY(Math.PI);
    d.translate(s * bx, by, mz - 0.0005);
    bores.push(d);
  }
  // las bocas de las recámaras (cerrada, contra la báscula; abierta, mirando atrás y arriba): negras
  // por dentro, con su canto de acero en blanco, sin pavonar. Vacías, dos agujeros negros
  const CH = G.chamber, rims = [];
  for (const s of [-1, 1]) {
    const d = new THREE.CircleGeometry(CH.r, 18);
    d.translate(s * bx, by, bz + 0.0003);
    bores.push(d);
    const r = new THREE.RingGeometry(CH.r, 0.0122, 24);
    r.translate(s * bx, by, bz + 0.0003 + (s > 0 ? 0.0001 : 0)); // (los dos cantos se pisan un pelo en medio)
    rims.push(r);
  }
  // guardamanos de nogal bajo los cañones
  const fore = loft([[bz - 0.05, by - 0.022, 0.016, 0.009], [bz - 0.1, by - 0.025, 0.0175, 0.011], [bz - 0.26, by - 0.024, 0.0165, 0.01], [bz - 0.29, by - 0.02, 0.012, 0.006]], 12);
  // --- báscula y perrillos (fijos)
  const action = [];
  const body = loft([[-0.175, 0.026, 0.021, 0.017, 3.2], [-0.13, 0.027, 0.0215, 0.02, 3.2], [-0.07, 0.03, 0.0205, 0.022, 3], [-0.035, 0.032, 0.017, 0.02, 2.6], [-0.015, 0.03, 0.014, 0.017, 2.4]], 16);
  action.push(body);
  // los hombros tras las recámaras (con los culotes de los cartuchos, que asoman 2 mm, justo delante)
  for (const s of [-1, 1]) action.push(tube(0.0085, 0.0124, bz + 0.03, bz + 0.0022, s * bx, by, 16));
  for (const s of [-1, 1]) {
    // el perrillo: una lengüeta curva que sube detrás de la recámara
    const curve = new THREE.CatmullRomCurve3([V3(s * 0.012, 0.043, -0.055), V3(s * 0.014, 0.06, -0.06), V3(s * 0.016, 0.074, -0.052), V3(s * 0.017, 0.08, -0.04)]);
    action.push(new THREE.TubeGeometry(curve, 8, 0.0032, 6));
    const pin = new THREE.CylinderGeometry(0.004, 0.004, 0.006, 10);
    pin.rotateZ(Math.PI / 2);
    pin.translate(s * 0.0185, 0.04, -0.06);
    action.push(pin);
  }
  // guardamonte y gatillos
  const guard = new THREE.TorusGeometry(0.024, 0.0022, 6, 18, Math.PI * 1.15);
  guard.rotateY(Math.PI / 2);
  guard.rotateX(Math.PI * 0.95);
  guard.translate(0, 0.012, -0.05);
  action.push(guard);
  for (const [z, a] of [[-0.062, 0.2], [-0.044, 0.35]]) {
    const t = new THREE.BoxGeometry(0.004, 0.022, 0.005);
    t.translate(0, -0.006, 0);
    t.rotateX(a);
    t.translate(0, 0.014, z);
    action.push(t);
  }
  // --- culata inglesa (recta) de nogal: de la garganta a la cantonera
  const stock = loft([
    [-0.02, 0.028, 0.013, 0.016, 2.4], [0.01, 0.024, 0.0135, 0.017, 2.3], [0.05, 0.014, 0.0155, 0.024, 2.3],
    [0.12, -0.004, 0.019, 0.038, 2.5], [0.2, -0.018, 0.0205, 0.049, 2.6], [0.28, -0.028, 0.021, 0.057, 2.7], [0.345, -0.034, 0.0205, 0.061, 2.9],
  ], 16);
  const butt = new THREE.BoxGeometry(0.04, 0.124, 0.008);
  butt.translate(0, -0.034, 0.349);
  // anillas del portafusil
  const swivels = [];
  for (const [y, z] of [[by - 0.016, -0.6], [-0.08, 0.24]]) {
    const r = new THREE.TorusGeometry(0.008, 0.0013, 5, 12);
    r.rotateY(Math.PI / 2);
    r.translate(0, y - 0.008, z);
    swivels.push(r);
  }
  _geo = {
    steel: mergeGeometries(steel.map(_ni)), bores: mergeGeometries(bores.map(_ni)), rims: mergeGeometries(rims.map(_ni)), fore: _ni(fore),
    action: mergeGeometries(action.map(_ni)), stock: _ni(stock), butt: _ni(butt), swivels: mergeGeometries(swivels.map(_ni)),
  };
  return _geo;
}

export function shotgun(R) {
  const M = R.mats;
  const blued = M.gunSteel || (M.gunSteel = new THREE.MeshStandardMaterial({ name: 'gunSteel', color: 0x17181b, roughness: 0.38, metalness: 0.85 }));
  const caseH = M.gunAction || (M.gunAction = new THREE.MeshStandardMaterial({ name: 'gunAction', color: 0x77746e, roughness: 0.34, metalness: 0.9 }));
  const walnut = M.walnut || (M.walnut = new THREE.MeshStandardMaterial({ name: 'walnut', color: 0x4b2a17, roughness: 0.42, metalness: 0 }));
  const horn = M.buttHorn || (M.buttHorn = new THREE.MeshStandardMaterial({ name: 'buttHorn', color: 0x0e0b09, roughness: 0.5 }));
  // por dentro de los cañones, negro sin luz (R.simple.void: la escopeta no hace sombra, y la vela no
  // debe alumbrar un agujero); el canto de las recámaras, acero en blanco pulido (no pavonado)
  const bore = R.simple.void || R.simple.wick;
  const bright = M.gunBreech || (M.gunBreech = new THREE.MeshStandardMaterial({ name: 'gunBreech', color: 0xc4beb2, roughness: 0.3, metalness: 0.95 }));
  const g = new THREE.Group();
  g.name = 'shotgun';
  const geo = gunGeometry();
  const barrels = new THREE.Group(); // gira en la bisagra para abrirla
  barrels.position.copy(GUN.hinge);
  g.add(barrels);
  const off = GUN.hinge.clone().negate();
  for (const [gg, m] of [[geo.steel, blued], [geo.bores, bore], [geo.rims, bright], [geo.fore, walnut]]) {
    const x = mesh(gg, m, off.x, off.y, off.z);
    barrels.add(x);
  }
  g.add(mesh(geo.action, caseH, 0, 0, 0));
  g.add(mesh(geo.stock, walnut, 0, 0, 0));
  g.add(mesh(geo.butt, horn, 0, 0, 0));
  g.add(mesh(geo.swivels, blued, 0, 0, 0));
  // los dos cartuchos en las recámaras (se ven con la escopeta abierta)
  const shells = [];
  for (const s of [-1, 1]) {
    const c = cartridge(R);
    c.rotation.x = -Math.PI / 2; // de pie → a lo largo de -Z (el culote atrás)
    c.position.set(s * GUN.boreX + off.x, GUN.boreY + off.y, GUN.breechZ + off.z + 0.002);
    c.userData.seat = c.position.z; // (al cargarla entra deslizando desde atrás hasta aquí)
    c.visible = false;
    barrels.add(c);
    shells.push(c);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return { group: g, barrels, shells, muzzle: V3(0, GUN.boreY, GUN.muzzleZ) };
}

// Cartucho del 12 de papel rojo con culote de latón (de pie: el culote abajo, en y = 0)
let _shellGeo = null;
export function cartridge(R) {
  const S = GUN.shell;
  if (!_shellGeo) {
    const hull = new THREE.CylinderGeometry(S.r, S.r, S.len - S.head, 16);
    hull.translate(0, S.head + (S.len - S.head) / 2, 0);
    const crimp = new THREE.CylinderGeometry(S.r * 0.55, S.r, 0.004, 16);
    crimp.translate(0, S.len + 0.002, 0);
    const head = new THREE.CylinderGeometry(S.r + 0.0003, S.r + 0.0003, S.head, 16);
    head.translate(0, S.head / 2 + 0.0012, 0);
    const rim = new THREE.CylinderGeometry(S.rim, S.rim, 0.0012, 18);
    rim.translate(0, 0.0006, 0);
    _shellGeo = { paper: mergeGeometries([hull, crimp].map(_ni)), brass: mergeGeometries([head, rim].map(_ni)) };
  }
  const paper = R.mats.shellPaper || (R.mats.shellPaper = new THREE.MeshStandardMaterial({ name: 'shellPaper', color: 0x8a1712, roughness: 0.72 }));
  const g = new THREE.Group();
  g.name = 'cartridge';
  g.add(mesh(_shellGeo.paper, paper, 0, 0, 0));
  g.add(mesh(_shellGeo.brass, R.simple.brass, 0, 0, 0));
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}
