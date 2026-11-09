// La canana del abuelo: cinturón de cuero para cartuchos, enrollado sobre sí mismo, con hebilla de
// latón, la correa del hombro y sus trabillas (todas vacías menos dos, con dos cartuchos rojos).
// Origen: en el centro, sobre lo que la sostiene (y = 0); tumbada.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh } from '../geometry.js';
import { V3, _ni } from './common.js';
import { cartridge, GUN } from './shotgun.js';

// una cinta (rectángulo w × t) a lo largo de una curva en el plano XZ (tumbada)
function strap(curve, w, t, seg = 48) {
  const pos = [], idx = [], uv = [];
  const P = curve.getSpacedPoints(seg);
  for (let i = 0; i <= seg; i++) {
    const p = P[i], q = P[Math.min(seg, i + 1)], r = P[Math.max(0, i - 1)];
    const tx = q.x - r.x, tz = q.z - r.z, l = Math.hypot(tx, tz) || 1;
    const nx = -tz / l, nz = tx / l; // hacia fuera de la curva, en el suelo
    for (const [s, y] of [[-1, 0], [1, 0], [1, t], [-1, t]]) { pos.push(p.x + nx * s * w / 2, p.y + y, p.z + nz * s * w / 2); uv.push((s + 1) / 2, i / seg); }
    if (i > 0) {
      const a = (i - 1) * 4, b = i * 4;
      for (let k = 0; k < 4; k++) {
        const k2 = (k + 1) % 4;
        idx.push(a + k, a + k2, b + k, a + k2, b + k2, b + k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function canana(R) {
  const g = new THREE.Group();
  g.name = 'canana';
  const leather = R.mats.oldLeather || (R.mats.oldLeather = new THREE.MeshStandardMaterial({ name: 'oldLeather', color: 0x3d2416, roughness: 0.62, side: THREE.DoubleSide }));
  // el cinturón enrollado en espiral (dos vueltas y media, abierta)
  const spiral = new THREE.CatmullRomCurve3(Array.from({ length: 30 }, (_, i) => {
    const a = i * 0.5, r = 0.04 + i * 0.0036;
    return V3(Math.cos(a) * r, 0.0, Math.sin(a) * r * 0.82);
  }));
  const parts = [strap(spiral, 0.052, 0.006, 80)];
  // la correa del hombro, suelta, saliendo de la espiral
  const sling = new THREE.CatmullRomCurve3([V3(0.16, 0.003, -0.02), V3(0.22, 0.004, -0.05), V3(0.27, 0.003, 0.02), V3(0.3, 0.003, 0.09)]);
  parts.push(strap(sling, 0.028, 0.004, 24));
  // trabillas: tiras sobre el cinturón (en el tramo de fuera)
  const loops = [];
  const P = spiral.getSpacedPoints(60);
  for (let i = 30; i < 58; i += 2) {
    const p = P[i];
    const b = new THREE.BoxGeometry(0.014, 0.005, 0.054);
    const q = P[i + 1];
    b.rotateY(-Math.atan2(q.z - p.z, q.x - p.x));
    b.translate(p.x, 0.0075, p.z);
    loops.push(b);
  }
  g.add(mesh(mergeGeometries([...parts, ...loops].map(_ni)), leather, 0, 0, 0));
  // la hebilla
  const buckle = new THREE.TorusGeometry(0.018, 0.0028, 5, 4);
  buckle.rotateX(Math.PI / 2);
  buckle.rotateY(Math.PI / 4);
  const e = spiral.getPoint(1);
  g.add(mesh(buckle, R.simple.brass, e.x, 0.006, e.z));
  // dos cartuchos tumbados en sus trabillas (los dos últimos)
  const shells = [];
  for (const i of [42, 46]) {
    const p = P[i], q = P[i + 1];
    const c = cartridge(R);
    c.rotation.z = Math.PI / 2;
    c.rotation.y = -Math.atan2(q.z - p.z, q.x - p.x) + Math.PI / 2;
    c.position.set(p.x, GUN.shell.r + 0.006, p.z);
    g.add(c);
    shells.push(c);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return { group: g, shells };
}

// ------------------------------------------------------------------------------------------------
// La canana colgada de la palmatoria: enrollada bien prieta (cuatro vueltas, como se guarda), con la
// correa del hombro pasada por el aro de la palmatoria. En la vuelta de fuera, las trabillas (una
// tira cosida que hace un tubo para cada cartucho) y en dos de ellas los dos cartuchos rojos, a lo
// ancho, con el culote de latón hacia fuera; en la punta, la hebilla de latón.
// Origen: donde la correa se apoya en el aro (el centro del aro); el rollo cuelga debajo (-Y), de
// canto, con su eje en X (la correa baja a él por -Z y pasa por el aro a lo largo de Z). Tres mallas
// (cuero, latón y el papel de los cartuchos), sin sombra.
//   setShells(n): los cartuchos que se ven (0..2) · setDrop(m): la correa, tanto más larga (rehace
//   la malla: solo al cambiar) · center: el centro del rollo · reach: lo más bajo (desde el aro)
export function cananaHung(R) {
  const leather = R.mats.oldLeather || (R.mats.oldLeather = new THREE.MeshStandardMaterial({ name: 'oldLeather', color: 0x3d2416, roughness: 0.62, side: THREE.DoubleSide }));
  const proto = cartridge(R); // (sus geometrías y su papel rojo)
  const paperMat = proto.children[0].material, paperG = proto.children[0].geometry, brassG = proto.children[1].geometry;
  const S = GUN.shell, W = 0.052, TH = 0.0045; // la correa: ancho y grueso
  const HANG = 0.1; // del aro al centro del rollo (más lo que se alargue la correa)
  const R0 = 0.022, TURN = 0.0062, TURNS = 4, RO = R0 + TURN * TURNS + TH; // radio de dentro y de fuera
  const A0 = -Math.PI / 2, A_END = Math.PI * 2 * TURNS - Math.PI / 2; // (de abajo a abajo: la punta sale por debajo)
  const OUT = Math.PI * 2 * (TURNS - 1); // (la vuelta de fuera: OUT + ángulo)
  const rAt = (a) => R0 + (TURN * (a - A0)) / (Math.PI * 2);
  const radial = (a, out = V3()) => out.set(0, Math.sin(a), Math.cos(a)); // hacia fuera del rollo
  const tang = (a, out = V3()) => out.set(0, Math.cos(a), -Math.sin(a)); // hacia donde crece el ángulo
  const XP = V3(1, 0, 0), XN = V3(-1, 0, 0);
  const _x = V3(), _y = V3(), _z = V3();
  const keep = (g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
  // la hebilla (en ejes de la punta: x a lo largo, y hacia fuera, z a lo ancho): marco, pasador y lengüeta
  const bars = [];
  const bar = (sx, sy, sz, x, y, z) => { const b = new THREE.BoxGeometry(sx, sy, sz); b.translate(x, y, z); bars.push(_ni(b)); };
  const bw = W * 0.5 + 0.004;
  bar(0.004, 0.004, bw * 2 + 0.004, -0.017, 0, 0);
  bar(0.004, 0.004, bw * 2 + 0.004, 0.017, 0, 0);
  bar(0.038, 0.004, 0.004, 0, 0, -bw);
  bar(0.038, 0.004, 0.004, 0, 0, bw);
  bar(0.003, 0.0036, bw * 2, -0.002, 0, 0);
  bar(0.022, 0.0022, 0.0034, 0.008, 0.001, 0);
  const buckle0 = keep(mergeGeometries(bars));
  function build(drop) {
    const C = V3(0, -HANG - drop, 0); // el centro del rollo
    // triángulos sueltos, cada uno de cara hacia donde miran sus normales
    const L = { pos: [], nor: [], uv: [] };
    const tri = (a, b, c, na, nb, nc) => {
      _x.subVectors(b, a); _y.subVectors(c, a); _z.crossVectors(_x, _y);
      if (_z.dot(_x.copy(na).add(nb).add(nc)) < 0) { [b, c] = [c, b]; [nb, nc] = [nc, nb]; }
      for (const [p, n] of [[a, na], [b, nb], [c, nc]]) { L.pos.push(p.x, p.y, p.z); L.nor.push(n.x, n.y, n.z); L.uv.push(0, 0); }
    };
    const quad = (a0, a1, b0, b1, na, nb) => { tri(a0, a1, b1, na, na, nb); tri(a0, b1, b0, na, nb, nb); };
    // una cinta de cuero entre dos secciones: p el centro, n hacia fuera (el grueso), b a lo ancho
    const band = (pA, nA, pB, nB, b, w, th) => {
      const c = (p, n, sb, sn) => p.clone().addScaledVector(b, (sb * w) / 2).addScaledVector(n, sn * th);
      const a = [c(pA, nA, -1, 0), c(pA, nA, 1, 0), c(pA, nA, 1, 1), c(pA, nA, -1, 1)], d = [c(pB, nB, -1, 0), c(pB, nB, 1, 0), c(pB, nB, 1, 1), c(pB, nB, -1, 1)];
      quad(a[3], a[2], d[3], d[2], nA, nB); // fuera
      quad(a[0], a[1], d[0], d[1], nA.clone().negate(), nB.clone().negate()); // dentro
      const bn = b.clone(), bm = b.clone().negate();
      quad(a[1], a[2], d[1], d[2], bn, bn); // los cantos (los lados del rollo)
      quad(a[0], a[3], d[0], d[3], bm, bm);
    };
    // ---- el rollo: la correa en espiral, de dentro afuera
    const SEG = 36 * TURNS;
    const pA = V3(), pB = V3(), nA = V3(), nB = V3();
    for (let i = 0; i < SEG; i++) {
      const a0 = A0 + ((A_END - A0) * i) / SEG, a1 = A0 + ((A_END - A0) * (i + 1)) / SEG;
      pA.copy(C).addScaledVector(radial(a0, nA), rAt(a0));
      pB.copy(C).addScaledVector(radial(a1, nB), rAt(a1));
      band(pA, nA, pB, nB, XP, W, TH);
    }
    // la punta: sale del rollo por debajo, hacia delante y algo caída, con la hebilla
    const tEnd = tang(A_END), nEnd = radial(A_END), pEnd = C.clone().addScaledVector(nEnd, rAt(A_END));
    const tTip = tEnd.clone().addScaledVector(nEnd, 0.35).normalize(), pTip = pEnd.clone().addScaledVector(tTip, 0.04);
    const nTip = V3().crossVectors(XP, tTip).normalize(); // (hacia fuera, como en el rollo: X × t)
    band(pEnd, nEnd.clone(), pTip, nTip, XP, W, TH);
    // ---- las trabillas, en la vuelta de fuera (perfil: pie, arco por encima del cartucho, pie)
    const PITCH = 0.026, RL = S.r + 0.0013, LW = 0.026;
    const prof = [[-PITCH / 2, 0.0004]];
    for (let k = 0; k <= 8; k++) { const a = Math.PI + 0.35 - (k / 8) * (Math.PI + 0.7); prof.push([Math.cos(a) * RL, S.r + Math.sin(a) * RL]); }
    prof.push([PITCH / 2, 0.0004]);
    const loopAt = (a) => { // (a: ángulo en la vuelta de fuera)
      const n = radial(a), t = tang(a), base = C.clone().addScaledVector(n, rAt(a) + TH);
      const P = [], N = [];
      for (let k = 0; k < prof.length; k++) {
        const [x, y] = prof[k];
        P.push(base.clone().addScaledVector(t, x).addScaledVector(n, y));
        const [x0, y0] = prof[Math.max(0, k - 1)], [x1, y1] = prof[Math.min(prof.length - 1, k + 1)];
        N.push(n.clone().multiplyScalar(x1 - x0).addScaledVector(t, -(y1 - y0)).normalize());
      }
      for (let k = 0; k + 1 < prof.length; k++) {
        const a0 = P[k].clone().addScaledVector(XP, -LW / 2), a1 = P[k].clone().addScaledVector(XP, LW / 2);
        const b0 = P[k + 1].clone().addScaledVector(XP, -LW / 2), b1 = P[k + 1].clone().addScaledVector(XP, LW / 2);
        quad(a0, a1, b0, b1, N[k], N[k + 1]);
      }
      return { n, t, base };
    };
    // de arriba hacia delante (por detrás baja la correa del hombro; por debajo sale la punta); los
    // cartuchos, en las dos de arriba
    const step = PITCH / (RO + 0.002), loops = [];
    for (let k = 0; k < 5; k++) loops.push(loopAt(OUT + 1.25 - k * step));
    // ---- la correa del hombro: baja del aro (pasa sobre su barra de abajo: el aro tiene 18 mm de
    // radio y 5 de grueso) y se cose al rollo por detrás (-Z)
    const SW = 0.024, STH = 0.0035;
    const att = [OUT + Math.PI / 2 + 0.62, OUT + Math.PI / 2 + 1.02].map((a) => C.clone().addScaledVector(radial(a), rAt(a) + TH - 0.001));
    const top = [V3(0, -0.024, -0.0072), V3(0, -0.0105, 0), V3(0, -0.024, 0.0072), V3(0, -0.038, -0.006)];
    const sling = new THREE.CatmullRomCurve3([att[0], V3().lerpVectors(att[0], top[0], 0.55).setZ(-0.026), ...top, V3().lerpVectors(top[3], att[1], 0.5).setZ(-0.034), att[1]]);
    const NS = 36 + Math.round(drop * 120), sp = sling.getSpacedPoints(NS);
    for (let i = 0; i < NS; i++) {
      const t0 = sling.getTangentAt(i / NS), t1 = sling.getTangentAt((i + 1) / NS);
      band(sp[i], V3().crossVectors(XP, t0).normalize(), sp[i + 1], V3().crossVectors(XP, t1).normalize(), XP, SW, STH);
    }
    const leatherGeo = new THREE.BufferGeometry();
    leatherGeo.setAttribute('position', new THREE.Float32BufferAttribute(L.pos, 3));
    leatherGeo.setAttribute('normal', new THREE.Float32BufferAttribute(L.nor, 3));
    leatherGeo.setAttribute('uv', new THREE.Float32BufferAttribute(L.uv, 2));
    // ---- el latón: la hebilla en la punta y luego los culotes; el papel
    const tb = new THREE.Matrix4().makeBasis(tTip, nTip, V3().crossVectors(tTip, nTip)).setPosition(pEnd.clone().addScaledVector(tTip, 0.022).addScaledVector(nTip, TH + 0.0024));
    const heads = [], hulls = [];
    for (const k of [0, 1]) {
      const { n, t, base } = loops[k];
      const ax = XN.clone(); // (del culote a la punta: el culote hacia fuera, la punta hacia la palmatoria)
      const m = new THREE.Matrix4().makeBasis(t, ax, V3().crossVectors(t, ax)).setPosition(base.clone().addScaledVector(n, S.r).addScaledVector(ax, -S.len / 2));
      heads.push(keep(brassG.clone().applyMatrix4(m)));
      hulls.push(keep(paperG.clone().applyMatrix4(m)));
    }
    return { leatherGeo, brassGeo: mergeGeometries([buckle0.clone().applyMatrix4(tb), ...heads]), paperGeo: mergeGeometries(hulls), C, nHead: heads[0].attributes.position.count, nHull: hulls[0].attributes.position.count };
  }
  const g = new THREE.Group();
  g.name = 'canana-hung';
  const meshes = [[leather, 'canana-hung-leather'], [R.simple.brass, 'canana-hung-brass'], [paperMat, 'canana-hung-shells']].map(([mat, name]) => {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    m.name = name;
    m.castShadow = false;
    m.receiveShadow = true;
    g.add(m);
    return m;
  });
  const nBuckle = buckle0.attributes.position.count;
  let shells = 2, drop = -1, nHead = 0, nHull = 0;
  const api = {
    group: g, meshes, center: V3(), reach: 0,
    setShells(n) {
      const k = Math.max(0, Math.min(2, n | 0));
      if (k === shells) return;
      shells = k;
      meshes[1].geometry.setDrawRange(0, nBuckle + nHead * k);
      meshes[2].geometry.setDrawRange(0, nHull * k);
    },
    get drop() { return drop; },
    setDrop(d) {
      if (d === drop) return;
      drop = d;
      const b = build(d);
      [b.leatherGeo, b.brassGeo, b.paperGeo].forEach((geom, i) => { geom.computeBoundingSphere(); meshes[i].geometry.dispose(); meshes[i].geometry = geom; });
      nHead = b.nHead; nHull = b.nHull;
      api.center.copy(b.C);
      api.reach = -b.C.y + RO + 0.02;
      const k = shells;
      shells = -1;
      api.setShells(k);
    },
  };
  api.setDrop(0);
  return api;
}
