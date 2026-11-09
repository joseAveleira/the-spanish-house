// La alcoba de Amparo, por dentro: lo que hacía para entretenerse, a su altura (tenía siete años).
//   · bajo el ventanuco, a carbón, su plan: ella (trenzas con lazos, vestido de florecitas) le pega
//     al ventanuco tapiado con una barra, los ladrillos saltan; fuera, la luna con su cara, estrellas
//     y un pajarito que se escapa; a su lado, su muñeca. Debajo, «CON EL YERRO SALGO» (con su falta,
//     la N y la S al revés). Es lo que tienes que hacer tú con el barrote.
//   · en la pared del fondo: los palotes de los días; su madre (moño, falda de lunares) de la mano de
//     ella (con su velo, su corona y su cirio de comunión), «MAMA» y corazones; el abuelo con la
//     escopeta, tachado a rayones; una casita con su sol con cara, un pájaro y su jardín; una niña
//     saltando a la comba; y su nombre, «AMPARO», con la R al revés y un corazón.
//   · en el suelo, delante, su rayuela, pintada con un canto de cal (del 1 al 8 y el CIELO, el 3 y el
//     7 al revés) y medio borrada por sus pies descalzos: en el 7, su tejo (un trozo de teja); junto
//     al 1, el canto de cal.
//   · en el rincón, su muñeca de trapo (hecha con un retal blanco); junto a la pared, unas tabas.
// Trazos de niña: aprieta y afloja (más negro y más gordo donde apretó), tiemblan, se pasan en las
// esquinas, a ratos el carbón salta; letras de distinto tamaño que se le van hacia arriba.
// Todo va en el grupo de la alcoba (se ve cuando cae el tabique). Lo opaco se funde con sus lotes.
import * as THREE from 'three';
import * as L from '../layout.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildAmparoRoom(H, { alcove }) {
  const AL = L.ALCOVE, AW = L.ALCOVE_WINDOW;
  let seed = 1952;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // ------------------------------------------------------------------ los dibujos (carbón y cal)
  const decal = (canvas, w, h, pos, ry, floor = false) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = floor ? 8 : 4;
    const g = new THREE.PlaneGeometry(w, h);
    if (floor) g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
      name: floor ? 'amparoChalk' : 'amparoCharcoal', map: t, transparent: true, depthWrite: false, roughness: 1, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    m.position.copy(pos);
    m.rotation.y = ry;
    m.receiveShadow = true;
    m.renderOrder = 2;
    m.name = floor ? 'amparo-rayuela' : 'amparo-drawing';
    alcove.add(m);
    return m;
  };

  // bajo el ventanuco (pared oeste, mirando a +X): 1 × 0,5 m, del suelo a 0,72
  decal(windowPlan(rnd), 1.0, 0.5, V(AL.x0 + 0.003, 0.46, AW.z), Math.PI / 2);
  // la pared del fondo (sur, mirando a -Z): 2,2 × 1,1 m, a su altura
  decal(backWall(rnd), 2.2, 1.1, V((AL.x0 + AL.x1) / 2 - 0.05, 0.7, AL.z1 - 0.003), Math.PI);
  // la rayuela, en el suelo delante de la pared del fondo (0,9 × 1,8 m): el 1 junto a la muñeca, el
  // CIELO hacia el ventanuco. Fuera del paso de la puerta al ventanuco y de las tabas (y de lo que ella
  // ocupa a rastras, salvo los pies el primer instante, tras el tabique)
  const PX = 1024 / 1.8, XC = AL.x1 - 0.96, ZC = AL.z1 - 0.42;
  const hop = hopscotch(rnd, PX);
  decal(hop.canvas, 0.9, 1.8, V(XC, 0.0015, ZC), Math.PI / 2, true);
  const onFloor = ([px, py], y = 0) => V(XC - (0.9 - py / PX), y, ZC - (px / PX - 0.45)); // (px del lienzo → suelo)

  // ------------------------------------------------------------------ su muñeca de trapo
  const doll = ragDoll(rnd);
  doll.position.set(AL.x1 - 0.13, 0, AL.z1 - 0.13); // sentada en el rincón, la espalda contra las dos paredes
  doll.rotation.y = -Math.PI * 0.74; // (mirando al cuarto y a su rayuela)
  alcove.add(doll);

  // ------------------------------------------------------------------ las tabas
  const tabas = new THREE.Group();
  tabas.name = 'tabas';
  const bone = new THREE.MeshStandardMaterial({ name: 'taba', color: 0xd7c9a6, roughness: 0.62 });
  for (let i = 0; i < 4; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
      const n = 1 + 0.18 * Math.sin(x * 5 + i) * Math.cos(z * 4 - i) - (Math.abs(y) > 0.6 ? 0.15 : 0);
      p.setXYZ(k, x * n, y * n, z * n);
    }
    g.computeVertexNormals();
    g.scale(0.017, 0.0105, 0.013); // (una taba de cordero: unos 3 cm)
    const m = new THREE.Mesh(g, bone);
    m.position.set((rnd() - 0.5) * 0.16, 0.0095, (rnd() - 0.5) * 0.12);
    m.rotation.set((rnd() - 0.5) * 0.4, rnd() * 6.28, i === 0 ? Math.PI / 2 : (rnd() - 0.5) * 0.4);
    if (i === 0) m.position.y = 0.016; // (una, de pie: «carne»)
    m.receiveShadow = true;
    tabas.add(m);
  }
  tabas.position.set(AL.x0 + 0.42, 0, AW.z + 0.42);
  alcove.add(tabas);

  // ------------------------------------------------------------------ el tejo y el canto de cal
  // el tejo: un trozo de teja, algo curvo (lomo arriba), caído en el 7. No se coge ni da sombra
  const tile = new THREE.MeshStandardMaterial({ name: 'tejo', color: 0x6f4433, roughness: 0.95 });
  tile.userData.noShadow = true; // (su lote, sin sombra)
  const tejo = shard(rnd, tile);
  tejo.position.copy(onFloor(hop.tejo, 0.0012));
  tejo.rotation.y = rnd() * 6.28;
  alcove.add(tejo);
  // el canto de cal con que la pintó (gastado de un lado), junto al 1: del color de las tabas, va en su lote
  const lg = new THREE.IcosahedronGeometry(1, 0);
  const lp = lg.attributes.position;
  for (let k = 0; k < lp.count; k++) { const x = lp.getX(k), y = lp.getY(k), z = lp.getZ(k), n = 1 + 0.16 * Math.sin(x * 6 + z * 3) * Math.cos(y * 5); lp.setXYZ(k, Math.min(x * n, 0.55), y * n, z * n); }
  lg.computeVertexNormals();
  lg.scale(0.02, 0.012, 0.015);
  const lump = new THREE.Mesh(lg, bone);
  lump.position.copy(onFloor(hop.lump, 0.011));
  lump.rotation.set(0.12, rnd() * 6.28, 0.08);
  lump.receiveShadow = true;
  lump.name = 'canto-cal';
  alcove.add(lump);
  return { doll, tabas, tejo };
}

// ---------------------------------------------------------------------------------------------
// Trazos de niña (carbón en la cal; cal en la madera): cada trazo se remuestrea y tiembla; donde
// aprieta, más negro y más gordo; el canto seco del carbón al lado; a ratos salta (hueco). Al final,
// el grano: la pared es áspera y no agarra en todas partes. dust: el polvo de alrededor (la cal)
function charcoal(x, rnd, { ink = [26, 21, 18], dust = 0 } = {}) {
  const col = (a) => `rgba(${ink[0]},${ink[1]},${ink[2]},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  // el camino, cada 3 px: un temblor lento y un pulso (y si se pasa de largo, más largo o más corto)
  const trace = (pts, wob, over) => {
    const Q = pts.map(([px, py]) => [px, py]);
    if (over && Q.length > 1) {
      for (const [i, j] of [[0, 1], [Q.length - 1, Q.length - 2]]) {
        const dx = Q[i][0] - Q[j][0], dy = Q[i][1] - Q[j][1], d = Math.hypot(dx, dy) || 1, e = over * (rnd() * 1.5 - 0.4);
        Q[i] = [Q[i][0] + (dx / d) * e, Q[i][1] + (dy / d) * e];
      }
    }
    const k1 = 1 / (14 + rnd() * 30), k2 = 1 / (4 + rnd() * 4), p1 = rnd() * 6.3, p2 = rnd() * 6.3;
    const off = (s) => wob * (0.75 * Math.sin(s * k1 + p1) + 0.25 * Math.sin(s * k2 + p2));
    const out = [];
    let s = 0, nx = 0, ny = 0;
    for (let i = 0; i < Q.length - 1; i++) {
      const [x0, y0] = Q[i], [x1, y1] = Q[i + 1], len = Math.hypot(x1 - x0, y1 - y0);
      if (len < 0.01) continue;
      nx = (y0 - y1) / len; ny = (x1 - x0) / len;
      const m = Math.max(1, Math.ceil(len / 3));
      for (let k = 0; k < m; k++) { const t = k / m, o = off(s + len * t); out.push([x0 + (x1 - x0) * t + nx * o, y0 + (y1 - y0) * t + ny * o, s + len * t]); }
      s += len;
    }
    const [xl, yl] = Q[Q.length - 1], o = off(s);
    out.push([xl + nx * o, yl + ny * o, s]);
    return out;
  };
  const run = (P, i0, i1, w, a, dx = 0, dy = 0) => {
    if (i1 <= i0) return;
    x.beginPath();
    x.lineWidth = Math.max(0.6, w);
    x.strokeStyle = col(a);
    x.moveTo(P[i0][0] + dx, P[i0][1] + dy);
    for (let i = i0 + 1; i <= i1; i++) x.lineTo(P[i][0] + dx, P[i][1] + dy);
    x.stroke();
  };
  // un trazo. o: wob (temblor, px), over (se pasa en los extremos, px), press (cuánto aprieta y afloja),
  // skip (huecos por cada 100 px), re (repasos, casi encima)
  const line = (pts, w = 5, a = 0.85, o = {}) => {
    const P = trace(pts, o.wob ?? 0.5 + w * 0.2, o.over ?? 0);
    const n = P.length;
    if (n < 2) return;
    const f1 = 1 / (30 + rnd() * 60), f2 = 1 / (10 + rnd() * 14), q1 = rnd() * 6.3, q2 = rnd() * 6.3, pv = o.press ?? 0.5;
    const pr = (i) => { const s = P[i][2]; return 0.5 + pv * (0.7 * Math.sin(s * f1 + q1) + 0.3 * Math.sin(s * f2 + q2)) + (s < 9 ? 0.35 * (1 - s / 9) : 0); };
    if (dust) run(P, 0, n - 1, w * 2.4, a * dust);
    run(P, 0, n - 1, w * 0.8, a * 0.62);
    for (const [th, ww, aa] of [[0.4, 0.96, 0.4], [0.75, 1.16, 0.42]]) {
      let i0 = -1;
      for (let i = 0; i <= n; i++) {
        const on = i < n && pr(i) > th;
        if (on && i0 < 0) i0 = i;
        else if (!on && i0 >= 0) { run(P, i0, i - 1, w * ww, a * aa); i0 = -1; }
      }
    }
    run(P, 0, n - 1, w * 0.3, a * 0.3, (rnd() - 0.5) * w * 0.6, (rnd() - 0.5) * w * 0.6);
    const sk = ((o.skip ?? 1) * 3) / 100;
    if (sk > 0 && n > 8) {
      x.globalCompositeOperation = 'destination-out';
      for (let i = 3; i < n - 4; i++) if (rnd() < sk) { const k = 1 + Math.floor(rnd() * 3); run(P, i, Math.min(n - 3, i + k), w * 1.3, 0.4 + rnd() * 0.5); i += k + 4; }
      x.globalCompositeOperation = 'source-over';
    }
    for (let r = 0; r < (o.re ?? 0); r++) line(pts.map(([px, py]) => [px + (rnd() - 0.5) * w * 1.1, py + (rnd() - 0.5) * w * 1.1]), w * 0.8, a * 0.75, { ...o, re: 0 });
  };
  const arcPts = (cx, cy, rx, ry, a0, a1) => {
    const n = Math.max(4, Math.ceil((Math.abs(a1 - a0) * Math.max(rx, ry)) / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(t) * rx, cy + Math.sin(t) * ry]); }
    return pts;
  };
  // un redondel: no cierra justo (se pasa un poco, algo en espiral) y no es redondo del todo
  const ellipse = (cx, cy, rx, ry, w, a, o = {}) => {
    const a0 = o.from ?? rnd() * 6.3, sweep = o.sweep ?? Math.PI * 2 * (1.03 + rnd() * 0.1), sp = (rnd() - 0.5) * 0.12, e = (rnd() - 0.5) * 0.12, ph = rnd() * 6.3;
    const n = Math.max(8, Math.ceil((sweep * Math.max(rx, ry)) / 4)), pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n, t = a0 + sweep * u, k = 1 + sp * u + e * Math.sin(2 * t + ph); pts.push([cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]); }
    line(pts, w, a, { wob: 0.3 + w * 0.1, ...o });
  };
  // un polígono a palotes: cada lado de un tirón, que en las esquinas se pasa o se queda corto
  const poly = (pts, w, a, o = {}) => {
    const Q = o.close ? [...pts, pts[0]] : pts;
    for (let i = 0; i < Q.length - 1; i++) line([Q[i], Q[i + 1]], w * (0.9 + rnd() * 0.2), a, { over: w * 1.4, ...o });
  };
  const dot = (cx, cy, r, a = 0.85) => {
    x.beginPath();
    x.fillStyle = col(a);
    x.ellipse(cx, cy, r * (0.85 + rnd() * 0.3), r * (0.85 + rnd() * 0.3), rnd() * 3, 0, Math.PI * 2);
    x.fill();
  };
  const smudge = (cx, cy, r, a = 0.08) => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, col(a)); g.addColorStop(1, col(0));
    x.fillStyle = g;
    x.fillRect(cx - r, cy - r, r * 2, r * 2);
  };
  // una mancha alargada (o, con erase, lo que se lleva)
  const blob = (cx, cy, rx, ry, rot, a, erase = false) => {
    x.save();
    if (erase) x.globalCompositeOperation = 'destination-out';
    x.translate(cx, cy); x.rotate(rot); x.scale(1, ry / rx);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, col(a)); g.addColorStop(1, col(0));
    x.fillStyle = g;
    x.fillRect(-rx, -rx, rx * 2, rx * 2);
    x.restore();
  };
  // un dedo que arrastra el carbón (o la cal)
  const smear = (sx, sy, ang, len, wid, a) => { for (let i = 0; i < 7; i++) { const t = i / 6; blob(sx + Math.cos(ang) * len * t, sy + Math.sin(ang) * len * t, wid * (1 - t * 0.3), wid * 0.5, ang, a * (1 - t * 0.75)); } };
  const heart = (hx, hy, s, w, a, o = {}) => {
    const lop = 1 + (rnd() - 0.5) * 0.3, pts = [];
    for (let i = 0; i <= 44; i++) {
      const t = (i / 44) * Math.PI * 2 * 1.04, X = 16 * Math.sin(t) ** 3, Y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
      pts.push([hx + (X * s * (X < 0 ? lop : 1)) / 32, hy + (Y * s) / 32]);
    }
    line(pts, w, a, { wob: 0.4 + w * 0.1, ...o });
  };
  // la estrella de un trazo (torcida)
  const star = (sx, sy, r, w, a) => {
    const a0 = -Math.PI / 2 + (rnd() - 0.5) * 0.4, pts = [];
    for (let i = 0; i <= 5; i++) { const t = a0 + i * ((4 * Math.PI) / 5), rr = r * (0.82 + rnd() * 0.36); pts.push([sx + Math.cos(t) * rr, sy + Math.sin(t) * rr]); }
    line(pts, w, a, { over: r * 0.18, skip: 0.3 });
  };
  const bow = (bx, by, br, w, a) => {
    poly([[bx, by], [bx - br, by - br * 0.62], [bx - br * 0.92, by + br * 0.55]], w, a, { close: true, over: w, skip: 0 });
    poly([[bx, by], [bx + br, by - br * 0.55], [bx + br * 0.95, by + br * 0.62]], w, a, { close: true, over: w, skip: 0 });
    dot(bx, by, br * 0.24, a);
  };
  // la flor de lazadas, de un trazo alrededor del botón, con su tallo y sus hojas
  const flower = (fx, fy, r, groundY, w, a) => {
    const n = 5 + Math.floor(rnd() * 2), a0 = rnd() * 6.3, pts = [];
    for (let i = 0; i <= n; i++) {
      const t = a0 + (i / n) * Math.PI * 2;
      for (const [da, rr] of [[-0.5, 0.3], [-0.42, 0.85], [-0.12, 1.08], [0.18, 1.0], [0.42, 0.62], [0.5, 0.3]]) pts.push([fx + Math.cos(t + da) * r * rr, fy + Math.sin(t + da) * r * rr]);
    }
    line(pts, w, a, { wob: 0.4, skip: 0.3 });
    ellipse(fx, fy, r * 0.26, r * 0.26, w, a, { skip: 0 });
    const mx = fx + (rnd() - 0.5) * r * 0.6;
    line([[fx, fy + r * 0.32], [mx, (fy + groundY) / 2], [fx + (rnd() - 0.5) * r * 0.4, groundY]], w, a);
    for (const sd of [-1, 1]) {
      const ly = fy + (groundY - fy) * (0.5 + rnd() * 0.2), lx = mx + (fx - mx) * 0.3;
      line([[lx, ly], [lx + sd * r * 0.5, ly - r * 0.42], [lx + sd * r * 1.0, ly - r * 0.55], [lx + sd * r * 0.62, ly - r * 0.06], [lx, ly]], w * 0.8, a, { skip: 0 });
    }
  };
  // un pie descalzo de niña, en el polvo (el talón abajo; izquierdo: el dedo gordo a la derecha)
  const SOLE = [[0.12, -0.36], [0.19, -0.26], [0.18, -0.14], [0.08, -0.02], [0.03, 0.1], [0.08, 0.22], [0.1, 0.33], [0.04, 0.43], [-0.06, 0.44], [-0.12, 0.36], [-0.13, 0.22], [-0.14, 0.05], [-0.15, -0.12], [-0.14, -0.26], [-0.06, -0.36], [0.04, -0.38]];
  const TOES = [[0.12, -0.47, 0.058], [0.02, -0.48, 0.044], [-0.05, -0.46, 0.038], [-0.1, -0.42, 0.033], [-0.145, -0.37, 0.028]];
  const foot = (fx, fy, len, rot, a) => {
    x.save();
    x.translate(fx, fy); x.rotate(rot); x.scale(len, len);
    for (const [k, aa] of [[1.12, 0.35], [1, 0.65]]) { // (un borde flojo y la huella)
      x.fillStyle = col(a * aa);
      x.beginPath();
      const n = SOLE.length, m = (i) => [(SOLE[i % n][0] + SOLE[(i + 1) % n][0]) * 0.5 * k, (SOLE[i % n][1] + SOLE[(i + 1) % n][1]) * 0.5 * k];
      x.moveTo(...m(0));
      for (let i = 1; i <= n; i++) x.quadraticCurveTo(SOLE[i % n][0] * k, SOLE[i % n][1] * k, ...m(i));
      x.fill();
      for (const [u, v, r] of TOES) { x.beginPath(); x.ellipse(u * k, v - (k - 1) * 0.3, r * k, r * 1.15 * k, 0, 0, Math.PI * 2); x.fill(); }
    }
    x.restore();
  };
  // el grano: un patrón de motas que se lleva parte de lo pintado (px, py: tamaño de la mota; soft: con
  // los bordes suaves, que de cerca no salgan rayitas cuadradas)
  const grain = (amt = 0.22, px = 1, py = px, soft = false) => {
    const N = 128, id = new ImageData(N, N);
    for (let i = 0; i < N * N; i++) { const r = rnd(); id.data[i * 4 + 3] = r < amt ? 110 + rnd() * 145 : r < amt * 2.2 ? 35 : 0; }
    const t = document.createElement('canvas');
    t.width = t.height = N;
    t.getContext('2d').putImageData(id, 0, 0);
    let g = t;
    if (px > 1 || py > 1) {
      g = document.createElement('canvas');
      g.width = N * px; g.height = N * py;
      const gx = g.getContext('2d');
      gx.imageSmoothingEnabled = soft;
      gx.drawImage(t, 0, 0, N * px, N * py);
    }
    x.globalCompositeOperation = 'destination-out';
    x.fillStyle = x.createPattern(g, 'repeat');
    x.fillRect(0, 0, x.canvas.width, x.canvas.height);
    x.globalCompositeOperation = 'source-over';
  };
  return { line, ellipse, poly, dot, smudge, blob, smear, heart, star, bow, flower, foot, grain, arcPts, col };
}

// letras de palotes, temblonas (en una caja de 1 de alto; y hacia abajo), y los números de la rayuela
const CAPS = {
  A: [[[0, 1], [0.32, 0], [0.64, 1]], [[0.14, 0.6], [0.5, 0.6]]],
  C: [[[0.62, 0.12], [0.42, 0], [0.16, 0.08], [0.02, 0.5], [0.16, 0.92], [0.42, 1], [0.64, 0.88]]],
  E: [[[0.58, 0], [0, 0], [0, 1], [0.6, 1]], [[0, 0.5], [0.44, 0.5]]],
  G: [[[0.64, 0.12], [0.42, 0], [0.16, 0.08], [0.02, 0.5], [0.16, 0.92], [0.42, 1], [0.66, 0.86], [0.66, 0.56], [0.4, 0.56]]],
  I: [[[0.12, 0], [0.12, 1]]],
  L: [[[0, 0], [0, 1], [0.55, 1]]],
  M: [[[0, 1], [0.05, 0], [0.38, 0.62], [0.72, 0], [0.78, 1]]],
  N: [[[0, 1], [0, 0], [0.62, 1], [0.62, 0]]],
  O: 'O',
  P: [[[0, 1], [0, 0], [0.42, 0.02], [0.56, 0.16], [0.5, 0.38], [0, 0.46]]],
  R: [[[0, 1], [0, 0], [0.42, 0.02], [0.56, 0.16], [0.5, 0.38], [0, 0.46]], [[0.14, 0.46], [0.6, 1]]],
  S: [[[0.6, 0.1], [0.38, 0], [0.1, 0.06], [0.06, 0.3], [0.32, 0.5], [0.56, 0.66], [0.58, 0.9], [0.32, 1], [0.04, 0.9]]],
  Y: [[[0, 0], [0.34, 0.5], [0.68, 0]], [[0.34, 0.5], [0.34, 1]]],
  U: [[[0, 0], [0, 0.78], [0.14, 1], [0.44, 1], [0.6, 0.78], [0.6, 0]]],
  1: [[[0.04, 0.32], [0.36, 0], [0.34, 1]]],
  2: [[[0.04, 0.22], [0.2, 0.03], [0.44, 0], [0.6, 0.16], [0.54, 0.42], [0.04, 1], [0.66, 0.97]]],
  3: [[[0.06, 0.1], [0.32, 0], [0.56, 0.1], [0.56, 0.3], [0.28, 0.46], [0.58, 0.6], [0.6, 0.86], [0.34, 1], [0.04, 0.9]]],
  4: [[[0.4, 0], [0.04, 0.64], [0.66, 0.64]], [[0.46, 0.3], [0.48, 1]]],
  5: [[[0.6, 0.02], [0.14, 0.02], [0.1, 0.44], [0.34, 0.38], [0.58, 0.54], [0.6, 0.84], [0.36, 1], [0.04, 0.9]]],
  6: [[[0.54, 0.04], [0.28, 0.12], [0.08, 0.5], [0.12, 0.86], [0.34, 1], [0.58, 0.86], [0.56, 0.62], [0.32, 0.52], [0.1, 0.66]]],
  7: [[[0.02, 0.06], [0.64, 0.02], [0.24, 1]]],
  8: '8',
};
const WID = { A: 0.68, C: 0.66, E: 0.62, G: 0.7, I: 0.26, L: 0.58, M: 0.8, N: 0.66, O: 0.74, P: 0.6, R: 0.64, S: 0.62, Y: 0.7, U: 0.64, 1: 0.42, 2: 0.68, 3: 0.64, 4: 0.68, 5: 0.64, 6: 0.64, 7: 0.66, 8: 0.6 };

// escribe como ella: cada letra de su tamaño, torcida, y la línea que se le va hacia arriba (rise, por
// letra); las de mirror, al revés. (x0, y0): el principio de la base
function write(c, rnd, text, x0, y0, size, { mirror = '', w = 7, a = 0.85, rise = 0.05, re = 0 } = {}) {
  let x = x0, k = 0;
  for (const ch of text) {
    if (ch === ' ') { x += size * (0.55 + rnd() * 0.3); k++; continue; }
    const s = size * (0.78 + rnd() * 0.44), W0 = WID[ch] ?? 0.6, wid = W0 * s;
    const by = y0 - rise * size * k + (rnd() - 0.5) * size * 0.14, rot = (rnd() - 0.5) * 0.26, flip = mirror.includes(ch);
    const tr = ([u, v]) => {
      const uu = (flip ? W0 - u : u) * s - wid / 2, vv = v * s - s;
      return [x + wid / 2 + uu * Math.cos(rot) - vv * Math.sin(rot), by + uu * Math.sin(rot) + vv * Math.cos(rot)];
    };
    const def = CAPS[ch], ww = w * (0.85 + rnd() * 0.3), o = { over: s * 0.05, re: rnd() < re ? 1 : 0 };
    if (def === 'O') c.ellipse(x + wid / 2, by - s / 2, wid / 2, s / 2, ww, a, o);
    else if (def === '8') { c.ellipse(x + wid / 2, by - s * 0.74, wid * 0.34, s * 0.25, ww, a, o); c.ellipse(x + wid / 2 + s * 0.02, by - s * 0.26, wid * 0.48, s * 0.27, ww, a, o); } // (dos bolas)
    else if (def) for (const poly of def) c.line(poly.map(tr), ww, a, o);
    x += wid + size * (0.06 + rnd() * 0.2);
    k++;
  }
  return x;
}

// una niña como las dibuja una niña de siete años: cabeza grande y redonda con pestañas, mofletes y
// risa; vestido de triángulo (lunares, florecitas o puntilla); manos de cinco dedos; zapatitos.
// (cx, cy: el centro de la cabeza; s: de la coronilla a los pies). o.hair: trenzas | lazo | moño |
// velo; o.arms: dónde van las manos; o.fists: puño (true), nada ('none') o cinco dedos (false)
function kid(c, rnd, cx, cy, s, o = {}) {
  const r = s * (o.head ?? 0.13), w = o.w ?? 5, a = o.a ?? 0.85;
  c.ellipse(cx, cy, r, r * 1.05, w, a, { skip: 0.4 });
  for (const sx of [-1, 1]) {
    const ex = cx + sx * r * 0.36, ey = cy - r * 0.08;
    c.dot(ex, ey, Math.max(1.5, r * 0.1), a);
    for (let k = 0; k < 3; k++) { const t = -Math.PI / 2 + sx * ((k - 1) * 0.55 + 0.3); c.line([[ex + Math.cos(t) * r * 0.13, ey + Math.sin(t) * r * 0.13], [ex + Math.cos(t) * r * 0.3, ey + Math.sin(t) * r * 0.3]], w * 0.42, a * 0.85, { wob: 0.15, skip: 0 }); }
    c.ellipse(cx + sx * r * 0.62, cy + r * 0.32, r * 0.15, r * 0.12, w * 0.4, a * 0.6, { skip: 0 });
    c.smudge(cx + sx * r * 0.62, cy + r * 0.32, r * 0.22, 0.12);
  }
  c.line(c.arcPts(cx, cy + r * 0.12, r * 0.42, r * 0.42, 0.45, Math.PI - 0.45), w * 0.65, a, { skip: 0 });
  // el pelo
  const hair = o.hair || 'trenzas', lw = w * 0.6;
  if (hair === 'trenzas' || hair === 'lazo') for (let i = 0; i < 5; i++) { const t = -2.55 + i * 0.4; c.line([[cx + Math.cos(t) * r * 1.02, cy + Math.sin(t) * r * 1.02], [cx + Math.cos(t) * r * 0.6, cy - r * 0.46]], lw, a * 0.9, { skip: 0 }); }
  if (hair === 'trenzas') {
    for (const sx of [-1, 1]) { // una ristra de lazadas por cada lado, y su lazo al final
      let bx = cx + sx * r * 0.95, by = cy + r * 0.12;
      for (let k = 0; k < 4; k++) { const nx = bx + sx * r * 0.14, ny = by + r * 0.36; c.ellipse((bx + nx) / 2, (by + ny) / 2, r * 0.17, r * 0.22, lw, a, { skip: 0 }); bx = nx; by = ny; }
      c.bow(bx + sx * r * 0.04, by + r * 0.12, r * 0.34, lw, a);
    }
  } else if (hair === 'lazo') { // media melena y un lazo grande
    for (const sx of [-1, 1]) c.line([[cx + sx * r * 0.82, cy - r * 0.68], [cx + sx * r * 1.25, cy + r * 0.2], [cx + sx * r * 1.12, cy + r * 0.92]], w * 0.8, a);
    c.bow(cx + r * 0.55, cy - r * 1.02, r * 0.5, lw, a);
  } else if (hair === 'moño') {
    c.line(c.arcPts(cx, cy - r * 0.04, r * 1.12, r * 1.12, Math.PI * 1.04, Math.PI * 1.96), w * 0.8, a);
    c.ellipse(cx + r * 0.1, cy - r * 1.34, r * 0.42, r * 0.32, w * 0.9, a, { skip: 0 });
    for (let i = 0; i < 3; i++) c.line([[cx - r * 0.18 + i * r * 0.18, cy - r * 1.56], [cx - r * 0.08 + i * r * 0.18, cy - r * 1.12]], w * 0.45, a * 0.7, { skip: 0 });
  } else if (hair === 'velo') { // la corona de azahar (redondelitos) y el velo, hasta media pierna
    for (let i = 0; i < 6; i++) { const t = -2.6 + i * 0.4; c.ellipse(cx + Math.cos(t) * r * 1.08, cy + Math.sin(t) * r * 1.08, r * 0.17, r * 0.17, lw, a, { skip: 0 }); }
    const vb = cy - r + s * 0.66;
    for (const sx of [-1, 1]) c.line([[cx + sx * r * 1.05, cy - r * 0.7], [cx + sx * r * 1.55, cy + r * 0.9], [cx + sx * s * 0.3, vb]], w * 0.6, a * 0.5, { skip: 2 });
    const z = [];
    for (let i = 0; i <= 10; i++) z.push([cx - s * 0.3 + (i / 10) * s * 0.6, vb + (i % 2 ? 5 : 0)]);
    c.line(z, w * 0.5, a * 0.45, { skip: 2 });
  }
  // el vestido
  const neck = cy + r * 1.03, hem = cy - r + s * (o.long ? 0.86 : 0.66), hw = s * (o.hw ?? (o.long ? 0.24 : 0.21));
  const tri = [[cx + (rnd() - 0.5) * 3, neck], [cx - hw, hem + (rnd() - 0.5) * 6], [cx + hw, hem + (rnd() - 0.5) * 6]];
  c.poly(tri, w * 1.05, a, { close: true, over: w * 2, re: o.re ? 1 : 0 });
  const G = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3];
  const inside = () => { let u = rnd(), v = rnd(); if (u + v > 1) { u = 1 - u; v = 1 - v; } const px = tri[0][0] + (tri[1][0] - tri[0][0]) * u + (tri[2][0] - tri[0][0]) * v, py = tri[0][1] + (tri[1][1] - tri[0][1]) * u + (tri[2][1] - tri[0][1]) * v; return [G[0] + (px - G[0]) * 0.72, Math.max(neck + s * 0.1, G[1] + (py - G[1]) * 0.72)]; };
  if (o.dress === 'lunares') for (let i = 0; i < 10; i++) { const [px, py] = inside(); c.dot(px, py, w * 0.55, a); }
  else if (o.dress === 'flores') for (let i = 0; i < 5; i++) { const [px, py] = inside(), fr = s * 0.022; c.dot(px, py, fr * 0.5, a); for (let k = 0; k < 5; k++) { const t = (k / 5) * 6.28 + i; c.dot(px + Math.cos(t) * fr, py + Math.sin(t) * fr, fr * 0.42, a * 0.9); } }
  else if (o.dress === 'puntilla') { // la puntilla del bajo, a ondas, y el fajín con su lazo
    const n = Math.max(4, Math.round((hw * 2) / (s * 0.07))), st = (hw * 2) / n, z = [];
    for (let i = 0; i < n; i++) z.push(...c.arcPts(cx - hw + st * (i + 0.5), hem, st / 2, st * 0.45, Math.PI, 0));
    c.line(z, w * 0.55, a * 0.85, { skip: 0.5 });
    const wy = neck + s * 0.14, wx = hw * ((wy - neck) / (hem - neck));
    c.line([[cx - wx, wy], [cx + wx, wy + 2]], w * 0.6, a * 0.8);
    c.bow(cx + 1, wy + 1, s * 0.035, w * 0.45, a * 0.85);
  }
  // los brazos, y las manos: de cinco dedos, o el puño
  const shy = neck + s * 0.07, hands = o.arms || [[cx - s * 0.3, shy + s * 0.14], [cx + s * 0.3, shy + s * 0.14]];
  hands.forEach(([hx, hy], i) => {
    const sh = [cx + (i ? 1 : -1) * s * 0.045, shy];
    c.line([sh, [hx, hy]], w, a);
    const f = o.fists?.[i];
    if (f === 'none') return;
    if (f) { c.ellipse(hx, hy, s * 0.026, s * 0.026, w * 0.7, a, { skip: 0 }); return; }
    const th = Math.atan2(hy - sh[1], hx - sh[0]);
    for (let k = 0; k < 5; k++) { const t = th + (k - 2) * 0.44; c.line([[hx, hy], [hx + Math.cos(t) * s * 0.045, hy + Math.sin(t) * s * 0.045]], w * 0.55, a, { wob: 0.2, skip: 0 }); }
  });
  // las piernas y los zapatitos (para fuera)
  const ft = cy - r + s - (o.jump ? s * 0.06 : 0);
  for (const sx of [-1, 1]) {
    const lx = cx + sx * s * 0.065;
    c.line([[lx, hem - 2], [lx + sx * s * 0.01, ft]], w, a);
    c.line([[lx + sx * s * 0.004, ft], [lx + sx * s * 0.055, ft + 1]], w * 1.8, a, { skip: 0 });
  }
}

// su muñeca de trapo, como la dibuja ella: ojos de botón, boca cosida, rizos de lana, el saco con un
// remiendo (dx, dy: la cabeza; s: de alto)
function dollPic(c, rnd, dx, dy, s) {
  const r = s * 0.17, w = 3.5, a = 0.85;
  c.ellipse(dx, dy, r, r * 1.05, w, a, { skip: 0 });
  for (const sx of [-1, 1]) { c.ellipse(dx + sx * r * 0.4, dy - r * 0.08, r * 0.16, r * 0.16, w * 0.6, a, { skip: 0 }); c.dot(dx + sx * r * 0.4, dy - r * 0.08, r * 0.06, a); }
  c.line([[dx - r * 0.4, dy + r * 0.42], [dx + r * 0.4, dy + r * 0.38]], w * 0.6, a, { skip: 0 });
  for (let i = 0; i < 4; i++) { const px = dx - r * 0.3 + i * r * 0.2; c.line([[px, dy + r * 0.28], [px + 1, dy + r * 0.52]], w * 0.4, a, { skip: 0 }); }
  const curls = [];
  for (let i = 0; i <= 70; i++) { const t = i / 70, ang = Math.PI * (1.05 + 0.9 * t), lp = t * Math.PI * 2 * 7; curls.push([dx + Math.cos(ang) * r * 1.12 + Math.cos(lp) * r * 0.17, dy + Math.sin(ang) * r * 1.12 + Math.sin(lp) * r * 0.17]); }
  c.line(curls, w * 0.6, a, { skip: 0.3 });
  const neck = dy + r * 1.05, hem = dy + s * 0.56, hw = s * 0.2;
  c.poly([[dx, neck], [dx - hw, hem], [dx + hw, hem]], w, a, { close: true, over: 4 });
  c.line([[dx - 6, hem - 24], [dx + 6, hem - 12]], 2.5, 0.8, { skip: 0 });
  c.line([[dx + 6, hem - 24], [dx - 6, hem - 12]], 2.5, 0.8, { skip: 0 });
  for (const sx of [-1, 1]) {
    c.line([[dx + sx * hw * 0.3, neck + s * 0.1], [dx + sx * s * 0.3, neck + s * (sx < 0 ? 0.2 : 0.02)]], w, a);
    c.dot(dx + sx * s * 0.3, neck + s * (sx < 0 ? 0.2 : 0.02), w * 0.9, a);
    c.line([[dx + sx * s * 0.07, hem], [dx + sx * s * 0.08, hem + s * 0.2]], w, a);
  }
}

// bajo el ventanuco: el plan (1024 × 512: 1 × 0,5 m)
function windowPlan(rnd) {
  const W = 1024, Hh = 512, cv = document.createElement('canvas');
  cv.width = W; cv.height = Hh;
  const x = cv.getContext('2d');
  const c = charcoal(x, rnd);
  // el ventanuco tapiado: el marco repasado y los ladrillos a hiladas
  const wx = 560, wy = 40, ww = 250, wh = 230;
  c.poly([[wx, wy], [wx + ww, wy + 3], [wx + ww - 2, wy + wh], [wx + 3, wy + wh - 2]], 7, 0.85, { close: true, over: 10, re: 1 });
  for (let r = 1; r < 6; r++) c.line([[wx + 2, wy + (r * wh) / 6 + (rnd() - 0.5) * 6], [wx + ww - 2, wy + (r * wh) / 6 + (rnd() - 0.5) * 6]], 4, 0.72, { over: 6, wob: 2 });
  for (let r = 0; r < 6; r++) for (let k = 1; k < 4; k++) { const bx = wx + ((k - (r % 2) * 0.5) * ww) / 3.5 + (rnd() - 0.5) * 8; if (bx > wx + 10 && bx < wx + ww - 10) c.line([[bx, wy + (r * wh) / 6 + 2], [bx + (rnd() - 0.5) * 6, wy + ((r + 1) * wh) / 6 - 2]], 4, 0.7, { over: 3 }); }
  // los ladrillos que saltan, dando vueltas, y las rayas del golpe
  for (let i = 0; i < 6; i++) {
    const bx = wx + ww + 40 + rnd() * 95, by = wy + 95 + rnd() * 140, an = rnd() * 1.4 - 0.7, bw = 36, bh = 17;
    const p = [[-bw / 2, -bh / 2], [bw / 2, -bh / 2], [bw / 2, bh / 2], [-bw / 2, bh / 2]].map(([u, v]) => [bx + u * Math.cos(an) - v * Math.sin(an), by + u * Math.sin(an) + v * Math.cos(an)]);
    c.poly(p, 4, 0.78, { close: true, over: 4 });
    c.line([[bx - 30, by + 6], [bx - 46, by + 10]], 2.5, 0.5, { skip: 0 });
  }
  for (let i = 0; i < 5; i++) c.line([[wx - 18, wy + 58 + i * 28], [wx - 55 - i * 5, wy + 46 + i * 33]], 3.5, 0.6, { over: 4 });
  // fuera: la luna con su cara (ojo con pestañas y risa), estrellas y un pajarito que se escapa
  const mx = 962, my = 74, mr = 38;
  c.line(c.arcPts(mx, my, mr, mr, 0.95, Math.PI * 2 - 0.95), 5.5, 0.85, { over: 3 });
  c.line(c.arcPts(mx + mr * 0.42, my - 2, mr * 0.8, mr * 0.84, 1.42, Math.PI * 2 - 1.42), 4.5, 0.8);
  c.dot(mx - mr * 0.62, my - mr * 0.2, 3.5, 0.9);
  for (let k = 0; k < 3; k++) c.line([[mx - mr * 0.66 + k * 4, my - mr * 0.32], [mx - mr * 0.72 + k * 6, my - mr * 0.48]], 2, 0.8, { skip: 0 });
  c.line(c.arcPts(mx - mr * 0.6, my + mr * 0.12, mr * 0.18, mr * 0.16, 0.3, Math.PI - 0.5), 3, 0.8, { skip: 0 });
  c.star(866, 34, 15, 3.5, 0.82);
  c.star(1000, 150, 13, 3, 0.8);
  c.star(998, 252, 11, 3, 0.78);
  const wing = (bx, by, bs) => c.line([...c.arcPts(bx - bs / 2, by, bs / 2, bs * 0.5, Math.PI, Math.PI * 1.85), ...c.arcPts(bx + bs / 2, by, bs / 2, bs * 0.5, Math.PI * 1.15, Math.PI * 2)], 3.2, 0.82, { skip: 0 });
  wing(880, 104, 22);
  wing(912, 132, 14);
  // ella, con sus trenzas y sus lazos, con la barra contra el ventanuco (las dos manos en la barra)
  const gx = 335, gy = 98, s = 220, b0 = [gx + s * 0.1, gy + s * 0.4], b1 = [wx + 12, wy + 78];
  const onBar = (t) => [b0[0] + (b1[0] - b0[0]) * t, b0[1] + (b1[1] - b0[1]) * t];
  kid(c, rnd, gx, gy, s, { hair: 'trenzas', dress: 'flores', arms: [onBar(0.1), onBar(0.26)], fists: [true, true] });
  c.line([b0, b1], 11, 0.9, { press: 0.3, re: 1 }); // la barra
  // a su lado, su muñeca (con un corazón)
  dollPic(c, rnd, 192, 206, 100);
  c.heart(150, 150, 22, 3, 0.8);
  // y debajo, con sus letras: «CON EL YERRO» / «SALGO» (la N y la S al revés)
  write(c, rnd, 'CON EL YERRO', 48, 394, 66, { mirror: 'N', w: 7.5, rise: 0.035 });
  write(c, rnd, 'SALGO', 432, 494, 80, { mirror: 'S', w: 8.5, rise: 0.05, re: 0.4 });
  c.smudge(500, 300, 220, 0.045);
  c.smear(452, 470, 0.25, 70, 22, 0.1); // (el dedo, por encima de la S)
  c.smear(640, 300, 1.35, 50, 18, 0.07);
  c.grain(0.15, 2);
  return cv;
}

// la pared del fondo (1024 × 512: 2,2 × 1,1 m): palotes, su madre y ella, el abuelo tachado, la casita
// con su sol y su jardín, la niña de la comba, su nombre
function backWall(rnd) {
  const W = 1024, Hh = 512, cv = document.createElement('canvas');
  cv.width = W; cv.height = Hh;
  const x = cv.getContext('2d');
  const c = charcoal(x, rnd);
  // los palotes de los días (de cinco en cinco), arriba a la izquierda: cada vez más torcidos y más flojos
  for (let row = 0; row < 7; row++) {
    for (let gi = 0; gi < 6; gi++) {
      if (row === 6 && gi > 2) break;
      const gx0 = 24 + gi * 44 + (rnd() - 0.5) * 8 + row * 1.5, gy0 = 24 + row * 38 + (rnd() - 0.5) * 5 + gi * 0.8, tilt = row * 0.7 + (rnd() - 0.5) * 2;
      const aa = 0.84 - row * 0.045, ww = 2.9 - row * 0.12;
      for (let k = 0; k < 4; k++) c.line([[gx0 + k * 7 + (rnd() - 0.5) * 2, gy0 + (rnd() - 0.5) * 3], [gx0 + k * 7 + tilt + (rnd() - 0.5) * 2, gy0 + 24 + rnd() * 5]], ww, aa, { wob: 0.5 + row * 0.15, skip: 0.5 });
      c.line([[gx0 - 5, gy0 + 21], [gx0 + 29 + rnd() * 6, gy0 + 3]], ww, aa, { over: 4, skip: 0.5 });
    }
  }
  c.smear(30, 210, 1.45, 60, 14, 0.08);
  // su madre (moño, falda larga de lunares) de la mano de ella (velo, corona, puntilla y su cirio)
  const mx = 432, my = 120, ms = 285, join = [mx + ms * 0.26, my + ms * 0.6];
  kid(c, rnd, mx, my, ms, { head: 0.1, hair: 'moño', long: true, dress: 'lunares', hw: 0.2, arms: [[mx - ms * 0.25, my + ms * 0.5], join], fists: [false, true], re: true });
  const end = write(c, rnd, 'MAMA', mx - 66, my - 64, 40, { w: 5, rise: 0.07 });
  c.heart(end + 22, my - 92, 30, 4, 0.85, { re: 1 });
  const kx = 566, ky = 236, ks = 160, hand = [kx + ks * 0.3, ky + ks * 0.3];
  kid(c, rnd, kx, ky, ks, { hair: 'velo', long: true, dress: 'puntilla', arms: [join, hand], fists: ['none', false] });
  const cx0 = hand[0] + 2;
  c.poly([[cx0 - 5, hand[1] + 30], [cx0 - 6, hand[1] - 46], [cx0 + 5, hand[1] - 46], [cx0 + 6, hand[1] + 30]], 3.5, 0.85, { close: true, over: 3 }); // el cirio
  c.bow(cx0, hand[1] - 18, 9, 2.5, 0.85); // (con su lazo)
  c.line([[cx0, hand[1] - 50], [cx0 - 5, hand[1] - 60], [cx0, hand[1] - 72], [cx0 + 5, hand[1] - 60], [cx0, hand[1] - 50]], 3, 0.85, { skip: 0 }); // la llama
  for (let i = 0; i < 5; i++) { const t = -Math.PI / 2 + (i - 2) * 0.55; c.line([[cx0 + Math.cos(t) * 16, hand[1] - 61 + Math.sin(t) * 16], [cx0 + Math.cos(t) * 25, hand[1] - 61 + Math.sin(t) * 25]], 2.2, 0.7, { skip: 0 }); }
  c.heart(505, 186, 26, 3.5, 0.85, { re: 1 });
  c.star(612, 50, 15, 3, 0.8);
  c.star(655, 20, 9, 2.5, 0.75);
  // el abuelo: alto, con sombrero y la escopeta... tachado a rayones, con rabia
  const ax = 742, ay = 80, as = 330, ar = as * 0.08;
  c.ellipse(ax, ay, ar, ar * 1.1, 4.5, 0.85);
  c.line([[ax - ar * 1.9, ay - ar * 0.72], [ax + ar * 1.9, ay - ar * 0.8]], 5, 0.85, { over: 8 }); // el ala del sombrero
  c.line([[ax - ar * 0.9, ay - ar * 0.72], [ax - ar * 0.8, ay - ar * 1.7], [ax + ar * 0.8, ay - ar * 1.66], [ax + ar * 0.9, ay - ar * 0.8]], 4.5, 0.85);
  c.line([[ax, ay + ar * 1.1], [ax + 2, ay + as * 0.62]], 5, 0.85);
  c.line([[ax + 2, ay + as * 0.62], [ax - as * 0.1, ay + as * 0.98]], 5, 0.85, { over: 6 });
  c.line([[ax + 2, ay + as * 0.62], [ax + as * 0.11, ay + as * 0.98]], 5, 0.85, { over: 6 });
  c.line([[ax, ay + as * 0.25], [ax + as * 0.22, ay + as * 0.36]], 5, 0.85);
  c.line([[ax, ay + as * 0.25], [ax - as * 0.18, ay + as * 0.4]], 5, 0.85);
  c.line([[ax + as * 0.06, ay + as * 0.42], [ax + as * 0.36, ay + as * 0.14]], 7, 0.9, { press: 0.3 }); // la escopeta
  for (let pass = 0; pass < 2; pass++) { // el garabato, de arriba abajo, apretando
    const pts = [];
    let side = pass;
    for (let yy = ay - 34 + pass * 7; yy < ay + as * (0.92 + pass * 0.05); yy += 10 + rnd() * 10) { pts.push([side ? ax + 82 + rnd() * 26 : ax - 78 - rnd() * 22, yy]); side = 1 - side; }
    c.line(pts, 5.5, 0.85, { press: 0.65, wob: 2.5, skip: 0.3 });
  }
  for (let i = 0; i < 4; i++) c.line([[ax - 90 + rnd() * 40, ay - 36 + rnd() * 90], [ax + 96 - rnd() * 40, ay + as * (0.45 + rnd() * 0.5)]], 6.5, 0.9, { press: 0.8, over: 14 }); // y tachones
  c.line([[ax - 34, ay - 30], [ax + 30, ay + 34]], 8, 0.95, { press: 0.9 }); // (la cara, la que más)
  c.line([[ax + 32, ay - 32], [ax - 30, ay + 32]], 8, 0.95, { press: 0.9 });
  c.smear(ax - 40, ay + 170, 0.35, 90, 26, 0.1);
  // la casita, con su chimenea y su humo, la puerta con su pomo y la ventana con su cruz
  const hx = 915, hy = 150, hw = 56, hh = 88;
  c.poly([[hx - hw, hy + 2], [hx + hw, hy], [hx + hw + 2, hy + hh], [hx - hw + 2, hy + hh + 3]], 5, 0.85, { close: true, over: 9 });
  c.poly([[hx - hw - 15, hy + 6], [hx - 2, hy - 64], [hx + hw + 13, hy + 3]], 5, 0.85, { over: 8 });
  c.poly([[hx + 24, hy - 40], [hx + 25, hy - 66], [hx + 41, hy - 65], [hx + 41, hy - 26]], 4, 0.8, { over: 4 });
  const smoke = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40, an = t * Math.PI * 4.5; smoke.push([hx + 33 - t * 16 + Math.cos(an) * (3 + t * 6), hy - 72 - t * 42 + Math.sin(an) * (3 + t * 5)]); }
  c.line(smoke, 2.6, 0.6, { press: 0.6, skip: 0.5 });
  c.poly([[hx - 20, hy + hh], [hx - 19, hy + 44], [hx + 10, hy + 43], [hx + 11, hy + hh]], 4, 0.8, { over: 4 });
  c.dot(hx + 4, hy + 68, 2.6, 0.85);
  c.poly([[hx + 22, hy + 20], [hx + 46, hy + 19], [hx + 47, hy + 43], [hx + 22, hy + 44]], 3.5, 0.8, { close: true, over: 4 });
  c.line([[hx + 34, hy + 19], [hx + 35, hy + 44]], 3, 0.75, { skip: 0 });
  c.line([[hx + 22, hy + 31], [hx + 47, hy + 32]], 3, 0.75, { skip: 0 });
  c.line([[hx - 80, hy + hh + 6], [hx + hw + 30, hy + hh + 2]], 3.5, 0.7, { wob: 2 }); // el suelo
  // el pajarito en el tejado
  const bx = hx - 36, by = hy - 34, bs = 9;
  c.ellipse(bx, by, bs, bs * 0.7, 2.8, 0.85, { skip: 0 });
  c.ellipse(bx + bs * 0.8, by - bs * 0.65, bs * 0.45, bs * 0.45, 2.6, 0.85, { skip: 0 });
  c.line([[bx + bs * 1.2, by - bs * 0.8], [bx + bs * 1.75, by - bs * 0.6], [bx + bs * 1.2, by - bs * 0.45]], 2.4, 0.85, { skip: 0 });
  c.dot(bx + bs * 0.9, by - bs * 0.72, 1.4, 0.9);
  c.line([[bx - bs * 0.85, by - bs * 0.1], [bx - bs * 1.6, by - bs * 0.55]], 2.4, 0.85, { skip: 0 });
  for (const sx of [-1, 1]) c.line([[bx + sx * bs * 0.25, by + bs * 0.6], [bx + sx * bs * 0.3, by + bs * 1.2]], 2.2, 0.85, { skip: 0 });
  // el sol, con su cara
  const sx0 = 985, sy0 = 52, sr = 21;
  c.ellipse(sx0, sy0, sr, sr, 4, 0.85, { skip: 0 });
  c.dot(sx0 - 7, sy0 - 5, 2.4, 0.9); c.dot(sx0 + 7, sy0 - 6, 2.4, 0.9);
  c.line(c.arcPts(sx0, sy0 + 1, 10, 9, 0.4, Math.PI - 0.4), 3, 0.85, { skip: 0 });
  for (let i = 0; i < 11; i++) { const t = (i / 11) * Math.PI * 2 + (rnd() - 0.5) * 0.25, r0 = sr + 6, r1 = sr + 12 + rnd() * 13; c.line([[sx0 + Math.cos(t) * r0, sy0 + Math.sin(t) * r0], [sx0 + Math.cos(t) * r1, sy0 + Math.sin(t) * r1]], 3, 0.75, { skip: 0 }); }
  // su jardín: flores de lazadas, debajo
  const gy = 404;
  c.line([[848, gy + 2], [1012, gy - 3]], 3.2, 0.7, { wob: 2 });
  for (let i = 0; i < 14; i++) { const gx = 856 + i * 11.5 + (rnd() - 0.5) * 4; c.line([[gx, gy], [gx + 3, gy - 9 - rnd() * 5]], 2, 0.6, { skip: 0 }); }
  c.flower(872, 342, 19, gy, 3.2, 0.85);
  c.flower(930, 326, 23, gy, 3.4, 0.85);
  c.flower(990, 350, 17, gy, 3, 0.85);
  // la niña de la comba, abajo a la izquierda
  const jx = 152, jy = 352, js = 130;
  const jl = [jx - js * 0.33, jy + js * 0.2], jr = [jx + js * 0.33, jy + js * 0.2];
  kid(c, rnd, jx, jy, js, { hair: 'lazo', dress: 'flores', arms: [jl, jr], jump: true, w: 4 });
  c.line(c.arcPts(jx, jy + js * 0.2, js * 0.33, js * 0.62, Math.PI + 0.02, Math.PI * 2 - 0.02), 3, 0.8, { press: 0.4 }); // la comba
  for (const sd of [-1, 1]) c.line(c.arcPts(jx, jy + js * 0.2, js * 0.42, js * 0.7, Math.PI * (sd < 0 ? 1.12 : 1.72), Math.PI * (sd < 0 ? 1.28 : 1.88)), 2, 0.5, { skip: 0 });
  const fy = jy - js * 0.13 + js;
  c.line([[jx - 85, fy + 14], [jx + 90, fy + 12]], 3, 0.7, { wob: 2 });
  for (const sd of [-1, 1]) c.line([[jx + sd * 12, fy + 4], [jx + sd * 20, fy + 9]], 2, 0.6, { skip: 0 });
  c.heart(258, 330, 22, 3, 0.8);
  c.flower(42, 446, 14, fy + 14, 2.6, 0.8);
  // su nombre, grande, abajo (la R al revés), y un corazón
  const ne = write(c, rnd, 'AMPARO', 292, 494, 62, { mirror: 'R', w: 7.5, rise: 0.045, re: 0.35 });
  c.heart(ne + 34, 452, 34, 5, 0.85, { re: 1 });
  c.smudge(200, 150, 160, 0.05);
  c.smudge(720, 260, 200, 0.04);
  c.smear(330, 500, -0.12, 120, 18, 0.07);
  c.grain(0.15, 1);
  return cv;
}

// En el suelo, su rayuela (512 × 1024: 0,9 × 1,8 m, el CIELO arriba), pintada con un canto de cal sobre
// la madera y medio borrada por sus pies descalzos. Devuelve el lienzo, dónde quedó el tejo (en el 7)
// y dónde dejó la cal (junto al 1), en px del lienzo
function hopscotch(rnd, PX) {
  const W = 512, Hh = 1024, cv = document.createElement('canvas');
  cv.width = W; cv.height = Hh;
  const x = cv.getContext('2d');
  const c = charcoal(x, rnd, { ink: [238, 234, 222], dust: 0.08 });
  const S = 0.24 * PX, lw = 0.02 * PX;
  // las filas, desde abajo: 1, 2, 3, 4|5, 6, 7|8; cada una de su alto, y se le van torciendo
  const rows = [];
  let y = Hh - 0.06 * PX, cx = W / 2, tilt = 0;
  for (const nn of [['1'], ['2'], ['3'], ['4', '5'], ['6'], ['7', '8']]) {
    const h = S * (0.9 + rnd() * 0.18), half = S * (nn.length === 2 ? 1 : 0.5) * (0.94 + rnd() * 0.12);
    cx += (rnd() - 0.5) * 10;
    tilt += (rnd() - 0.5) * 0.04;
    rows.push({ nn, y0: y, y1: y - h, cx, half, lean: tilt * h, mid: (rnd() - 0.5) * 14 });
    y -= h;
  }
  const ink = (pts, ww = lw) => c.line(pts, ww * (0.75 + rnd() * 0.5), 0.74, { over: lw * 1.8, skip: 2.6, wob: 3.5, press: 0.7 });
  for (const R of rows) { // cada casilla, sus cuatro rayas (las de en medio, dos veces: una por casilla)
    const P = (sd, top) => [R.cx + sd * R.half + (top ? R.lean : 0) + (rnd() - 0.5) * 5, top ? R.y1 : R.y0];
    const bl = P(-1, 0), br = P(1, 0), tl = P(-1, 1), tr = P(1, 1);
    ink([bl, br]); ink([bl, tl]); ink([br, tr]); ink([tl, tr]);
    if (R.nn.length === 2) ink([[R.cx + R.mid, R.y0], [R.cx + R.mid + R.lean, R.y1]]);
  }
  // el CIELO: el medio redondel de arriba, torcido, y su nombre dentro
  const T = rows[rows.length - 1], ccx = T.cx + T.lean, rx = T.half * (0.96 + rnd() * 0.1), ry = T.half * (0.86 + rnd() * 0.2);
  c.line(c.arcPts(ccx, T.y1, rx, ry, Math.PI + 0.03, Math.PI * 2 - 0.03), lw, 0.74, { over: lw * 1.5, skip: 2.4, wob: 3, press: 0.7 });
  write(c, rnd, 'CIELO', ccx - 0.105 * PX, T.y1 - ry * 0.26, 0.056 * PX, { w: lw * 0.5, a: 0.8, rise: 0.05 });
  // los números (el 3 y el 7, al revés), de distinto tamaño
  for (const R of rows) R.nn.forEach((n, i) => {
    const sz = 0.1 * PX * (0.85 + rnd() * 0.3), ox = R.nn.length === 2 ? (i ? 1 : -1) * R.half * 0.5 : 0;
    const px = R.cx + ox + R.lean * 0.5 + (rnd() - 0.5) * 12, py = (R.y0 + R.y1) / 2 + sz * 0.42 + (rnd() - 0.5) * 10;
    write(c, rnd, n, px - (WID[n] ?? 0.6) * sz * 0.5, py, sz, { mirror: '37', w: lw * 0.62, a: 0.8, rise: 0 });
  });
  // lo que borraron sus pies: donde pisaba en cada casilla, y trozos de raya arrastrados
  for (const R of rows) R.nn.forEach((n, i) => {
    const ox = R.nn.length === 2 ? (i ? 1 : -1) * R.half * 0.5 : 0;
    const bx = R.cx + ox + (rnd() - 0.5) * 24, by = R.y0 - (R.y0 - R.y1) * (0.22 + rnd() * 0.22);
    c.blob(bx, by, 0.075 * PX, 0.045 * PX, Math.PI / 2 + (rnd() - 0.5) * 0.6, 0.4 + rnd() * 0.25, true);
    c.blob(bx + (rnd() - 0.5) * 20, by - 0.03 * PX, 0.08 * PX, 0.05 * PX, Math.PI / 2 + (rnd() - 0.5) * 0.8, 0.05, false); // (y el polvo que arrastró)
  });
  for (let i = 0; i < 14; i++) {
    const R = rows[Math.floor(rnd() * rows.length)], sd = rnd() < 0.5 ? -1 : 1, py = R.y0 - (R.y0 - R.y1) * rnd();
    const px = R.cx + sd * R.half + (R.lean * (R.y0 - py)) / (R.y0 - R.y1);
    c.blob(px, py, 0.05 * PX, 0.022 * PX, -Math.PI / 2 + (rnd() - 0.5) * 0.8, 0.5 + rnd() * 0.35, true);
    c.smear(px, py, -Math.PI / 2 + (rnd() - 0.5) * 0.7, 0.07 * PX, 0.022 * PX, 0.07);
  }
  // un pie descalzo, en el polvo de cal (en el 6, a la pata coja), y medio otro en el 2
  const R6 = rows[4], R2 = rows[1];
  c.foot(R6.cx + R6.lean * 0.5 + 0.07 * PX, (R6.y0 + R6.y1) / 2 + 12, 0.155 * PX, 0.1 + (rnd() - 0.5) * 0.2, 0.4); // (al lado del número)
  c.foot(R2.cx - 0.07 * PX, (R2.y0 + R2.y1) / 2 + 8, 0.15 * PX, -0.15, 0.2);
  // el tejo, en el 7 (abajo, hacia el 6), y el canto de cal junto al 1, con su polvo
  const R7 = rows[5], R1 = rows[0];
  const tejo = [R7.cx - R7.half * 0.42 + R7.lean * 0.3, R7.y0 - (R7.y0 - R7.y1) * 0.24];
  const lump = [R1.cx + R1.half + 0.09 * PX, R1.y0 - 0.07 * PX];
  c.blob(lump[0], lump[1], 0.05 * PX, 0.035 * PX, rnd() * 3, 0.16);
  c.grain(0.3, 2, 7, true); // (la cal no entra en la veta: rayado a lo largo de las tablas)
  return { canvas: cv, tejo, lump };
}

// el tejo: un trozo de teja (barro cocido), con el lomo arriba, apoyado en sus cantos (unos 5 cm)
function shard(rnd, mat) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 7; i++) {
    const t = (i / 7) * Math.PI * 2 + (rnd() - 0.5) * 0.5, r = 0.015 + rnd() * 0.014, px = Math.cos(t) * r * 1.25, py = Math.sin(t) * r;
    if (i) sh.lineTo(px, py); else sh.moveTo(px, py);
  }
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.008, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) p.setY(k, p.getY(k) + Math.max(0, 0.0032 - p.getX(k) ** 2 / 0.2));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.name = 'tejo';
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

// La muñeca de trapo: un saco de retal blanco con cabeza de lienzo, pelo de lana y ojos de botón,
// sentada con las piernas por delante y la cabeza caída a un lado (unos 22 cm)
function ragDoll(rnd) {
  const g = new THREE.Group();
  g.name = 'muneca-trapo';
  const linen = new THREE.MeshStandardMaterial({ name: 'ragLinen', color: 0xb3a68d, roughness: 1 });
  const dress = new THREE.MeshStandardMaterial({ name: 'ragDress', color: 0xcfc8b8, roughness: 0.96 });
  const yarn = new THREE.MeshStandardMaterial({ name: 'ragYarn', color: 0x2b1e15, roughness: 1 });
  const btn = new THREE.MeshStandardMaterial({ name: 'ragButton', color: 0x0e0c0b, roughness: 0.35 });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.receiveShadow = true; g.add(m); return m; };
  // el vestido: un saco
  const prof = [[0.0, 0.0], [0.05, 0.0], [0.055, 0.02], [0.045, 0.07], [0.03, 0.11], [0.022, 0.125], [0.0, 0.13]].map(([r, y]) => new THREE.Vector2(r, y));
  const body = add(new THREE.LatheGeometry(prof, 10), dress, 0, 0.012, 0.02, -0.2, 0, 0);
  // la cabeza, de lienzo, caída a un lado
  const head = new THREE.Group();
  head.position.set(0.005, 0.158, 0.0);
  head.rotation.set(-0.15, 0.2, 0.42);
  g.add(head);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), linen);
  hm.scale.set(1, 1.08, 0.92);
  head.add(hm);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 6, 5), btn); e.position.set(sx * 0.013, 0.006, 0.031); head.add(e); }
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.0018, 0.002), yarn);
  mouth.position.set(0.002, -0.014, 0.033);
  mouth.rotation.z = 0.15;
  head.add(mouth);
  for (let i = 0; i < 9; i++) { // el pelo de lana, en mechones
    const a = -1.2 + (i / 8) * 2.4;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0028, 0.07 + rnd() * 0.02, 5), yarn);
    s.position.set(Math.sin(a) * 0.03, 0.0, -Math.cos(a) * 0.012 - 0.012);
    s.rotation.set(0.25, 0, Math.sin(a) * 0.35);
    head.add(s);
  }
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.037, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.45), yarn);
  top.position.y = 0.004;
  head.add(top);
  // los brazos, caídos; las piernas, por delante
  for (const sx of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.011, 0.06, 3, 6), linen, sx * 0.04, 0.085, 0.03, 0.5, 0, sx * 0.5);
    add(new THREE.CapsuleGeometry(0.013, 0.075, 3, 6), linen, sx * 0.022, 0.018, 0.075, Math.PI / 2 - 0.1, 0, sx * 0.08);
  }
  void body;
  return g;
}
