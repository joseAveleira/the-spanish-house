// Piezas de devoción: crucifijo, rosario, Virgen bajo fanal, repisa de la lamparilla de
// ánimas (con su puntilla) y pila de agua bendita.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { boxGeometry, lathe, tube, mesh } from '../geometry.js';
import { makeCanvas, canvasTexture } from '../textures.js';
import { glassMat } from '../decor.js';
import { mulberry32 } from '../../lib/noise.js';
import { V3, _ni } from './common.js';

// ---------------------------------------------------------------------------
// Crucifijo sobre terciopelo con marco dorado (cara hacia +Z)
// ---------------------------------------------------------------------------
export function crucifix(R, corpus = null) {
  const g = new THREE.Group();
  const velvet = new THREE.MeshStandardMaterial({ name: 'velvet', map: R.tex.velvet, roughness: 1 });
  g.add(mesh(new THREE.BoxGeometry(0.42, 0.62, 0.02), velvet, 0, 0, 0.01));
  const t = 0.03;
  const fr = R.simple.gold;
  g.add(mesh(new THREE.BoxGeometry(0.42 + 2 * t, t, 0.035), fr, 0, 0.31 + t / 2, 0.0175));
  g.add(mesh(new THREE.BoxGeometry(0.42 + 2 * t, t, 0.035), fr, 0, -0.31 - t / 2, 0.0175));
  g.add(mesh(new THREE.BoxGeometry(t, 0.62, 0.035), fr, -0.21 - t / 2, 0, 0.0175));
  g.add(mesh(new THREE.BoxGeometry(t, 0.62, 0.035), fr, 0.21 + t / 2, 0, 0.0175));
  const wood = R.mats.crossWood;
  g.add(mesh(boxGeometry(0.036, 0.5, 0.022, { swap: true }), wood, 0, -0.02, 0.031));
  g.add(mesh(boxGeometry(0.3, 0.036, 0.022), wood, 0, 0.11, 0.031));
  for (const [x, y] of [[0, 0.235], [0, -0.275], [-0.155, 0.11], [0.155, 0.11]]) {
    g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.024), wood, x, y, 0.031, { rz: Math.PI / 4, s: 0.6 }));
  }
  const inri = new THREE.MeshStandardMaterial({ name: 'inri', map: R.tex.inri, roughness: 0.8 });
  g.add(mesh(new THREE.BoxGeometry(0.07, 0.026, 0.004), inri, 0, 0.205, 0.044));
  if (corpus) {
    corpus.position.set(0, 0.11, 0.042);
    g.add(corpus);
    return g;
  }
  // Cristo (procedural)
  const s = R.simple.silver;
  const b = new THREE.Group();
  b.position.set(0, 0.07, 0.05);
  b.add(mesh(new THREE.SphereGeometry(0.0145, 16, 12), s, 0.007, 0.036, 0.006));
  b.add(mesh(new THREE.TorusGeometry(0.015, 0.0028, 6, 16), R.simple.darkWood, 0.007, 0.042, 0.006, { rx: Math.PI / 2 - 0.3 }));
  b.add(mesh(new THREE.CapsuleGeometry(0.016, 0.05, 4, 10), s, 0, -0.012, 0, { sv: [1, 1, 0.75] }));
  b.add(mesh(new THREE.CylinderGeometry(0.02, 0.017, 0.032, 10), s, 0, -0.056, 0, { sv: [1, 1, 0.75] }));
  b.add(mesh(new THREE.CapsuleGeometry(0.0085, 0.1, 4, 8), s, -0.004, -0.122, 0, { rz: 0.04 }));
  b.add(mesh(new THREE.CapsuleGeometry(0.0085, 0.1, 4, 8), s, 0.006, -0.122, 0.004, { rz: -0.06 }));
  b.add(mesh(new THREE.CapsuleGeometry(0.0065, 0.11, 4, 8), s, -0.066, 0.034, -0.004, { rz: Math.PI / 2 - 0.28 }));
  b.add(mesh(new THREE.CapsuleGeometry(0.0065, 0.11, 4, 8), s, 0.066, 0.034, -0.004, { rz: -Math.PI / 2 + 0.28 }));
  g.add(b);
  return g;
}

// ---------------------------------------------------------------------------
// Rosario colgando (InstancedMesh: una sola llamada de dibujo)
// ---------------------------------------------------------------------------
export function rosary(R) {
  const pts = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    pts.push(V3(Math.sin(a) * 0.04 * (1 - 0.3 * Math.cos(a)), -0.1 + Math.cos(a) * 0.1, Math.sin(a * 2) * 0.006));
  }
  const loop = new THREE.CatmullRomCurve3(pts, true);
  const N = 54, tail = 6;
  const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0045, 8, 6), R.mats.beads, N + tail);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const p = loop.getPointAt(i / N);
    const big = i % 11 === 0 ? 1.45 : 1;
    m4.compose(p, new THREE.Quaternion(), new THREE.Vector3(big, big, big));
    beads.setMatrixAt(i, m4);
  }
  for (let i = 0; i < tail; i++) {
    m4.compose(V3(0, -0.205 - i * 0.012, 0), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
    beads.setMatrixAt(N + i, m4);
  }
  beads.castShadow = true;
  const g = new THREE.Group();
  g.add(beads);
  g.add(mesh(new THREE.BoxGeometry(0.006, 0.045, 0.003), R.simple.silver, 0, -0.3, 0));
  g.add(mesh(new THREE.BoxGeometry(0.028, 0.006, 0.003), R.simple.silver, 0, -0.29, 0));
  return g;
}

// ---------------------------------------------------------------------------
// Virgen de vestir bajo fanal, como en las cómodas de las abuelas (unos 35 cm con la peana; ella,
// 22 con la ráfaga de plata, public/assets/blender/virgin.glb): peana torneada de nogal barnizado
// con filete dorado y la ranura donde asienta la campana; dentro, terciopelo granate con un tapete
// de ganchillo, flores de tela y de cera alrededor (quietas: ella gira entre ellas, house/virgin.js)
// y la campana de cristal soplado, con polvo arriba y huellas abajo. Origen: centro de la peana
// sobre el mármol. userData.fig = lo que gira (la figura en su peanita); userData.glass = la campana.
// ---------------------------------------------------------------------------
const FANAL = { floor: 0.0452, peanaH: 0.012, glassR: 0.1043, wallTop: 0.27, glassTop: 0.356 };

export function virginDome(R, figure = null) {
  const g = new THREE.Group();
  g.add(fanalBase(R));
  // la figura (lo que gira), de pie en su peanita dorada
  const fig = new THREE.Group();
  fig.position.y = FANAL.floor;
  fig.userData.dynamic = true; // (se da la vuelta: house/virgin.js)
  g.userData.fig = fig;
  const ph = FANAL.peanaH;
  fig.add(mesh(lathe([[0, 0], [0.0688, 0], [0.0694, 0.0016], [0.0672, 0.0034], [0.0664, 0.0052], [0.0682, 0.0068], [0.0688, 0.0084], [0.0672, 0.0102], [0.0652, 0.0112], [0.0648, ph], [0, ph]], 40), R.simple.gold));
  if (figure) {
    figure.position.y = ph;
    fig.add(figure);
  } else { // (sin el modelo de Blender: una sencilla, de bulto)
    const v = new THREE.Group();
    v.position.y = ph;
    v.scale.setScalar(0.93);
    v.add(mesh(lathe([[0.0, 0.0], [0.066, 0.0], [0.062, 0.03], [0.046, 0.1], [0.03, 0.17], [0.02, 0.2], [0.012, 0.215], [0.0, 0.22]], 40), R.mats.mantle));
    v.add(mesh(new THREE.SphereGeometry(0.0135, 16, 12), R.mats.dollSkin, 0, 0.2, 0.012));
    v.add(mesh(new THREE.CylinderGeometry(0.012, 0.01, 0.014, 12, 1, true), R.simple.silver, 0, 0.22, 0.008));
    v.add(mesh(new THREE.PlaneGeometry(0.1, 0.1), R.mats.halo, 0, 0.205, -0.004, { cast: false }));
    fig.add(v);
  }
  g.add(fig);
  g.add(fanalFlowers(R));
  // la campana de cristal
  const dome = new THREE.Group();
  dome.userData.dynamic = true; // transparente: fuera del lote
  const glass = new THREE.Mesh(fanalGlassGeometry(), fanalGlassMat(R));
  glass.name = 'fanalGlass';
  glass.renderOrder = 2;
  glass.castShadow = glass.receiveShadow = false;
  dome.add(glass);
  g.add(dome);
  g.userData.glass = dome;
  return g;
}

// Peana torneada: plinto, bocel, escocia, junquillo y cuarto bocel hasta la tabla de arriba, con la
// ranura de la campana; maciza (la llave y la nota de la abuela, debajo, no se ven hasta el golpe).
// Dentro, el suelo de terciopelo granate y un tapete de ganchillo.
function fanalBase(R) {
  const g = new THREE.Group();
  const P = [];
  const arc = (cx, cy, rx, ry, a0, a1, n) => { for (let i = 0; i <= n; i++) { const a = a0 + ((a1 - a0) * i) / n; P.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]); } };
  const edge = () => P.push(P[P.length - 1].slice()); // arista viva (punto doble: normales sin suavizar)
  P.push([0, 0], [0.124, 0]); edge();
  P.push([0.126, 0.0018], [0.126, 0.0058]); edge();
  arc(0.1192, 0.0133, 0.0062, 0.0065, -Math.PI / 2, Math.PI / 2, 5); edge(); // bocel
  P.push([0.1155, 0.0205]); edge(); // filete
  arc(0.1155, 0.0292, 0.0042, 0.007, -Math.PI / 2, -1.5 * Math.PI, 5); edge(); // escocia
  P.push([0.1168, 0.0367], [0.1173, 0.0377], [0.1168, 0.0387]); edge(); // junquillo (con su filete dorado)
  arc(0.1102, 0.0392, 0.004, 0.0058, 0, Math.PI / 2, 4); edge(); // cuarto bocel
  P.push([0.1068, 0.045], [0.1068, 0.0425], [0.1016, 0.0425], [0.1016, 0.045], [0.1008, 0.045]); // la ranura (bajo el labio de la campana)
  const geo = lathe(P, 40);
  // UV en metros: tres vetas alrededor (casan en la junta) y a lo largo del perfil, a la misma escala
  const uv = geo.attributes.uv, np = P.length, len = [0];
  for (let j = 1; j < np; j++) len.push(len[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
  const per = (2 * Math.PI * 0.118) / 3;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 3, len[i % np] / per);
  const wood = R.mats.fanalWood || (R.mats.fanalWood = R.lib.standard('wood_table_worn', { tile: 1, color: 0x3a2417, roughness: 0.5, name: 'fanalWood' }));
  g.add(mesh(geo, wood));
  g.add(mesh(new THREE.TorusGeometry(0.1173, 0.0011, 4, 48), R.simple.gold, 0, 0.0377, 0, { rx: Math.PI / 2, cast: false }));
  const velvet = R.mats.fanalVelvet || (R.mats.fanalVelvet = new THREE.MeshStandardMaterial({ name: 'fanalVelvet', map: R.tex.velvet, color: 0x8a7272, roughness: 1 }));
  g.add(mesh(new THREE.CircleGeometry(0.1017, 40), velvet, 0, FANAL.floor, 0, { rx: -Math.PI / 2, cast: false }));
  if (R.mats.doily) g.add(mesh(new THREE.RingGeometry(0.0005, 0.0985, 48, 2), R.mats.doily, 0, FANAL.floor + 0.0004, 0, { rx: -Math.PI / 2, cast: false }));
  return g;
}

// La campana: pared casi recta (algo cónica, de soplado), hombro redondo y cúpula rebajada; abajo,
// el labio más grueso metido en la ranura. v: 0 en el pie, 1 en lo alto (para el polvo y las huellas)
function fanalGlassGeometry() {
  const { glassR: r0, wallTop: y0, glassTop } = FANAL;
  const P = [[0.1061, 0.0426], [0.1064, 0.0442], [0.1051, 0.0456], [r0, 0.052]];
  for (let y = 0.09; y <= y0 + 1e-6; y += 0.045) P.push([r0 - (y - 0.052) * 0.004, y]);
  const r1 = P[P.length - 1][0], h = glassTop - y0;
  for (let i = 1; i <= 10; i++) { const a = (i / 10) * (Math.PI / 2); P.push([r1 * Math.cos(a), y0 + h * Math.sin(a)]); }
  P[P.length - 1][0] = 0;
  const geo = lathe(P, 44);
  const uv = geo.attributes.uv, np = P.length, len = [0];
  for (let j = 1; j < np; j++) len.push(len[j - 1] + Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]));
  for (let i = 0; i < uv.count; i++) uv.setY(i, len[i % np] / len[np - 1]);
  return geo;
}

// Cristal del fanal: como el de los cuadros (negro y aditivo: solo suma reflejos, el polvo que
// alumbra la vela y la llama reflejada, con los mismos uniformes que mueve la casa), pero limpio
// (brillos finos de cristal soplado) y con el canto: a ras, el cristal refleja el cuarto alumbrado
// por tu vela y se le ve la silueta.
let _fanalTex = null;
function fanalGlassMat(R) {
  if (R.mats.fanalGlass) return R.mats.fanalGlass;
  const t = _fanalTex || (_fanalTex = fanalGlassTextures());
  const flame = glassMat(R).userData.flame; // (candleOnPictures los pone cada fotograma)
  const m = new THREE.MeshStandardMaterial({
    name: 'fanalGlass', color: 0xffffff, map: t.dust, roughnessMap: t.rough, roughness: 1, metalness: 0,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  m.userData.noShadow = true;
  m.userData.rim = { value: 0.00002 }; // cuánto se ve el canto con la vela cerca
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uFlame = flame.uFlame;
    sh.uniforms.uFlameCol = flame.uFlameCol;
    sh.uniforms.uRim = m.userData.rim;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;\nvarying vec3 vGN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
	vGW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
	vGN = normalize( mat3( modelMatrix ) * objectNormal );`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uFlame, uFlameCol;\nuniform float uRim;\nvarying vec3 vGW;\nvarying vec3 vGN;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
	{
		vec3 N = normalize( vGN ), I = normalize( vGW - cameraPosition );
		if ( dot( I, N ) > 0.0 ) N = -N;
		float cosV = saturate( dot( -I, N ) );
		// la llama reflejada (convexo: pequeña y estirada a lo largo de la pared)
		vec3 Rf = reflect( I, N ), toF = uFlame - vGW;
		float tF = dot( toF, Rf );
		vec3 off = toF - Rf * tF;
		float hF = -off.y;
		float wF = length( off.xz ) / max( 0.25, 1.0 - max( hF, 0.0 ) * 45.0 );
		float dF = length( vec2( wF, hF * ( hF > 0.0 ? 0.45 : 1.0 ) ) );
		float fres = min( 0.3, 0.04 + 0.96 * pow( 1.0 - cosV, 5.0 ) );
		float clean = 1.0 - smoothstep( 0.45, 0.8, texelRoughness.g );
		float core = 1.0 - smoothstep( 0.001, 0.0042, dF ), halo = 1.0 - smoothstep( 0.0025, 0.011, dF );
		gl_FragColor.rgb += uFlameCol * fres * ( core + 0.05 * halo ) * ( 0.35 + 0.65 * clean ) * step( 0.0, tF );
		// el canto: a ras, refleja el cuarto que alumbra la vela (más cuanto más cerca está)
		float rim = pow( 1.0 - cosV, 3.0 );
		gl_FragColor.rgb += uFlameCol * rim * uRim / ( 0.04 + dot( toF, toF ) );
	}`);
  };
  m.customProgramCacheKey = () => 'fanalGlass-v1';
  R.mats.fanalGlass = m;
  return m;
}

// Rugosidad (G) y polvo del cristal del fanal (repetibles alrededor; en el lienzo, arriba = lo alto
// de la cúpula): limpio con pasadas de trapo; polvo asentado en la cúpula; huellas a los lados,
// abajo, donde se coge para levantarla; motas sueltas.
function fanalGlassTextures(seed = 23) {
  const S = 256, rnd = mulberry32(seed);
  const rc = makeCanvas(S, S), r = rc.getContext('2d'), dc = makeCanvas(S, S), d = dc.getContext('2d');
  r.fillStyle = 'rgb(0,24,0)'; // limpio (rugosidad ≈ 0,09: brillos finos)
  r.fillRect(0, 0, S, S);
  d.fillStyle = '#000';
  d.fillRect(0, 0, S, S);
  const wrap = (fn) => { for (const o of [-S, 0, S]) fn(o); };
  r.lineCap = 'round';
  for (let i = 0; i < 18; i++) { // pasadas de trapo
    const x = rnd() * S, y = S * (0.25 + rnd() * 0.7), rr = 30 + rnd() * 90, a0 = rnd() * 6.28, w = 5 + rnd() * 14, al = 0.08 + rnd() * 0.12;
    const gG = 90 + rnd() * 60, a1 = a0 + 0.5 + rnd() * 1.2;
    wrap((o) => { r.strokeStyle = `rgba(0,${gG},0,${al})`; r.lineWidth = w; r.beginPath(); r.arc(x + o, y, rr, a0, a1); r.stroke(); });
  }
  const top = (ctx, rgb, a, h) => { const gr = ctx.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = gr; ctx.fillRect(0, 0, S, h); };
  top(r, '0,170,0', 0.9, S * 0.24); // polvo en la cúpula
  top(d, '62,57,50', 0.6, S * 0.2);
  const foot = (ctx, rgb, a, h) => { const gr = ctx.createLinearGradient(0, S, 0, S - h); gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`); ctx.fillStyle = gr; ctx.fillRect(0, S - h, S, h); };
  foot(r, '0,140,0', 0.5, 12); // y en el pie
  foot(d, '52,48,42', 0.4, 10);
  for (const u of [0.25, 0.75]) for (let k = 0; k < 4; k++) { // huellas de levantarla
    const x = u * S + (rnd() - 0.5) * 34, y = S * (0.7 + rnd() * 0.2), a = rnd() * 3;
    r.strokeStyle = 'rgba(0,190,0,0.2)';
    d.strokeStyle = 'rgba(120,110,96,0.06)';
    r.lineWidth = d.lineWidth = 1.1;
    for (let q = 1; q < 7; q++) for (const ctx of [r, d]) { ctx.beginPath(); ctx.ellipse(x, y, q * 1.3, q * 1.8, a, 0, 6.28); ctx.stroke(); }
  }
  for (let i = 0; i < 26; i++) { // motas
    const x = rnd() * S, y = rnd() * S, rr = 0.6 + rnd() * 1.2;
    d.fillStyle = `rgba(150,140,124,${0.08 + rnd() * 0.1})`;
    d.beginPath(); d.arc(x, y, rr, 0, 6.28); d.fill();
    r.fillStyle = 'rgba(0,170,0,0.5)';
    r.beginPath(); r.arc(x, y, rr + 0.6, 0, 6.28); r.fill();
  }
  return { rough: canvasTexture(rc, { srgb: false, aniso: 4, repeat: [1, 1] }), dust: canvasTexture(dc, { aniso: 4, repeat: [1, 1] }) };
}

// Las flores del fanal: rosas de tela (rosa pálido, marfil y granate viejo) y ramitos de azahar de
// cera con capullos, entre hojas de tela; abajo en corro por fuera de lo que barre la figura al
// girar (y por dentro del cristal), y dos varas que suben por los lados. Una malla, una llamada.
function fanalFlowers(R) {
  const pos = [], col = [], idx = [];
  const rnd = mulberry32(1952);
  const C = new THREE.Color(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), v = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), S1 = new THREE.Vector3(1, 1, 1);
  const lin = (hex, k = 1) => { C.set(hex).multiplyScalar(k); return [C.r, C.g, C.b]; };
  // una tira de nu × nv celdas: fn(s, t) -> [x, y, z] (locales), transformada por m
  function patch(nu, nv, fn, rgb, m) {
    const b = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      v.set(...fn(i / nu, j / nv)).applyMatrix4(m);
      pos.push(v.x, v.y, v.z);
      col.push(rgb[0], rgb[1], rgb[2]);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = b + j * (nu + 1) + i; idx.push(a, a + 1, a + nu + 2, a, a + nu + 2, a + nu + 1); }
  }
  // pétalo a lo largo de +Y, ancho en X, ahuecado (los bordes hacia -Z: hacia el centro de la flor)
  const petal = (L, W, cup, curl) => (s, t) => {
    const w = W * Math.pow(Math.sin(Math.PI * (0.12 + 0.88 * t)), 0.7) * (t > 0.85 ? 1 - (t - 0.85) * 2.2 : 1), u = 2 * s - 1;
    return [u * w * 0.5, L * t, -cup * u * u * w * 0.5 - curl * t * t * L];
  };
  const rot = (m, ry, r0, rx) => M2.copy(m).multiply(new THREE.Matrix4().makeRotationY(ry)).multiply(new THREE.Matrix4().makeTranslation(0, 0, r0)).multiply(new THREE.Matrix4().makeRotationX(rx));
  // marco de una flor: en p, con su eje inclinado tilt hacia fuera (dirección ang) y girada spin
  const frame = (p, ang, tilt, spin) => {
    const ax = new THREE.Vector3(Math.sin(ang) * Math.sin(tilt), Math.cos(tilt), -Math.cos(ang) * Math.sin(tilt));
    Q.setFromUnitVectors(UP, ax).multiply(new THREE.Quaternion().setFromAxisAngle(UP, spin));
    return new THREE.Matrix4().compose(p, Q, S1);
  };
  const ROSES = { pink: [0xc79a94, 0xa36a64], ivory: [0xe0d3b8, 0xc4ad86], red: [0x8e3a38, 0x642424] };
  function rose(m, r, kind) {
    const [outer, inner] = ROSES[kind], k = 0.92 + rnd() * 0.12;
    for (let i = 0; i < 3; i++) patch(2, 2, petal(r * 0.5, r * 0.95, 0.9, 0), lin(inner, k * 0.9), rot(m, (i * 2 * Math.PI) / 3, r * 0.06, 0.12));
    for (let i = 0; i < 5; i++) patch(2, 2, petal(r * 0.78, r * 0.8, 0.55, 0), lin(inner, k), rot(m, (i * 2 * Math.PI) / 5 + 0.3, r * 0.14, 0.62));
    for (let i = 0; i < 5; i++) patch(2, 3, petal(r * 0.95, r * 0.9, 0.35, 0.18), lin(outer, k), rot(m, (i * 2 * Math.PI) / 5 + 0.93, r * 0.2, 1.2));
    for (let i = 0; i < 5; i++) patch(1, 1, petal(r * 0.5, r * 0.28, 0, 0.1), lin(0x56603e, k), rot(m, (i * 2 * Math.PI) / 5, r * 0.1, 1.75)); // sépalos
  }
  function blossom(m, r) { // azahar de cera: cinco pétalos casi planos y el centro amarillento
    for (let i = 0; i < 5; i++) patch(1, 1, petal(r, r * 0.75, 0.25, 0.12), lin(0xebe2cf), rot(m, (i * 2 * Math.PI) / 5, r * 0.12, 1.25));
    for (let i = 0; i < 3; i++) patch(1, 1, petal(r * 0.42, r * 0.34, 0, 0), lin(0xd2bd78), rot(m, (i * 2 * Math.PI) / 3, 0, 0.35));
  }
  function bud(m, r) { for (let i = 0; i < 3; i++) patch(1, 2, petal(r, r * 1.05, 0.9, -0.05), lin(0xe2d8c0), rot(m, (i * 2 * Math.PI) / 3, r * 0.05, 0.1)); }
  function leaf(m, L, W, tone) { // hoja de tela con su nervio (doblez en V) que se arquea
    patch(2, 3, (s, t) => { const u = 2 * s - 1, w = W * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t)), 0.8) * 0.5; return [u * w, L * t, Math.abs(u) * w * 0.45 - 0.35 * t * t * L]; }, lin(tone ? 0x6f7a52 : 0x5a6943, 0.9 + rnd() * 0.15), m);
  }
  function stem(a, b, rad) { // tallo de alambre forrado de papel: prisma de 4 caras
    const d = new THREE.Vector3().subVectors(b, a), L = d.length();
    Q.setFromUnitVectors(UP, d.normalize());
    const m = new THREE.Matrix4().compose(a, Q, S1);
    patch(4, 1, (s, t) => [Math.cos(s * 2 * Math.PI) * rad, t * L, Math.sin(s * 2 * Math.PI) * rad], lin(0x556043), m);
  }
  const fl = FANAL.floor, at = (ang, r, y) => new THREE.Vector3(Math.sin(ang) * r, fl + y, -Math.cos(ang) * r); // ang: 0 = hacia el cuarto
  const D = Math.PI / 180;
  // marco de una hoja: crece hacia dir, con la cara mirando a face (ortogonalizado)
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
  const leafAt = (p, dir, face) => {
    Y.copy(dir).normalize();
    Z.copy(face).addScaledVector(Y, -face.dot(Y)).normalize();
    X.crossVectors(Y, Z);
    return new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(p);
  };
  const radial = (a) => new THREE.Vector3(Math.sin(a), 0, -Math.cos(a)), tangent = (a) => new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
  // hojas tumbadas alrededor de cada flor de abajo, a lo largo del corro (sin tocar el cristal)
  const leavesAround = (ang, r, n) => {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1, a2 = ang + side * (0.05 + rnd() * 0.06);
      const dir = tangent(a2).multiplyScalar(side).addScaledVector(radial(a2), 0.1 + rnd() * 0.25).add(new THREE.Vector3(0, 0.2 + rnd() * 0.25, 0));
      leaf(leafAt(at(a2, r - 0.003 + (rnd() - 0.5) * 0.004, 0.004), dir, UP), 0.015 + rnd() * 0.004, 0.0078, i % 3 === 0);
    }
  };
  // un ramito de azahar: flores abiertas y capullos apiñados alrededor de p
  const azahar = (p, ang, n, spread) => {
    for (let i = 0; i < n; i++) {
      const q = p.clone().add(new THREE.Vector3((rnd() - 0.5) * spread, (rnd() - 0.3) * spread * 0.8, (rnd() - 0.5) * spread));
      (i < n - 2 ? blossom : bud)(frame(q, ang + (rnd() - 0.5) * 0.8, 0.3 + rnd() * 0.8, rnd() * 6), i < n - 2 ? 0.0041 + rnd() * 0.0006 : 0.003);
    }
  };
  for (const s of [-1, 1]) {
    const ROW = [ // el corro de rosas, cada una en su tallo: [ángulo, alto, rosa, tamaño]
      [30, 0.024, 'pink', 0.0118], [60, 0.033, 'ivory', 0.0112], [94, 0.022, 'red', 0.0106],
      [128, 0.03, s > 0 ? 'ivory' : 'pink', 0.011], [160, 0.02, s > 0 ? 'pink' : 'red', 0.0104],
    ];
    for (const [a, y, kind, size] of ROW) {
      const ang = s * a * D, c = at(ang, 0.087, y);
      leavesAround(ang, 0.087, 3);
      stem(at(ang, 0.089, 0.002), c.clone().addScaledVector(UP, -size * 0.3), 0.0008);
      rose(frame(c, ang, 0.6 + rnd() * 0.25, rnd() * 6), size, kind);
    }
    for (const a of [13, 45, 77, 111, 144]) { // ramitos de azahar entre las rosas (los de delante, más bajos)
      const ang = s * a * D;
      azahar(at(ang, 0.088, a < 20 ? 0.009 : 0.016), ang, a < 20 ? 6 : 8, 0.014);
      leavesAround(ang, 0.088, 2);
    }
    // las varas de los lados, que suben hasta media altura: azahar en lo alto y sus hojas
    const ang = s * 74 * D, b0 = at(ang, 0.09, 0.004), b1 = at(ang, 0.08, 0.088);
    stem(b0, b1, 0.0008);
    for (let k = 1; k <= 4; k++) { // hojas a un lado y a otro de la vara, hacia arriba y hacia ti
      const p = new THREE.Vector3().lerpVectors(b0, b1, k / 5), side = k % 2 ? 1 : -1;
      const dir = tangent(ang).multiplyScalar(side).add(new THREE.Vector3(0, 1.1, 0)).addScaledVector(radial(ang), 0.2);
      leaf(leafAt(p, dir, radial(ang)), 0.016, 0.0072, k % 2 === 0);
    }
    azahar(b1, ang, 10, 0.016);
    azahar(new THREE.Vector3().lerpVectors(b0, b1, 0.55), ang, 4, 0.01);
  }
  stem(at(Math.PI, 0.089, 0.002), at(Math.PI, 0.087, 0.022), 0.0008);
  rose(frame(at(Math.PI, 0.087, 0.025), Math.PI, 0.6, 1), 0.0108, 'ivory'); // atrás, contra la pared
  leavesAround(Math.PI, 0.087, 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mat = R.mats.fanalFlowers || (R.mats.fanalFlowers = new THREE.MeshStandardMaterial({ name: 'fanalFlowers', vertexColors: true, roughness: 0.82, side: THREE.DoubleSide }));
  const m = new THREE.Mesh(geo, mat);
  m.name = 'fanalFlowers';
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

// Repisa con la lamparilla de ánimas: tabla de pino oscuro con canto de media caña sobre
// dos ménsulas recortadas, una puntilla de ganchillo colgando por delante y el vaso rojo
// con agua, un dedo de aceite y la mariposa (corcho, chapa y mecha) flotando.
// Origen en la pared (+Z hacia fuera); la cara de arriba en y = 0.0125, como antes.
let _laceTex = null;

export function lamparillaShelf(R) {
  const g = new THREE.Group();
  const wood = R.mats.crossWood;
  const L = 0.3, D = 0.15, top = 0.0125, th = 0.022, rr = th / 2;
  // tabla: perfil en (z, y) extruido a lo largo de X; canto delantero de media caña
  const prof = new THREE.Shape();
  prof.moveTo(0, top - th);
  prof.lineTo(D - rr, top - th);
  prof.absarc(D - rr, top - rr, rr, -Math.PI / 2, Math.PI / 2, false);
  prof.lineTo(0, top);
  prof.lineTo(0, top - th);
  const board = new THREE.ExtrudeGeometry(prof, { depth: L, bevelEnabled: false, curveSegments: 8 });
  board.rotateY(-Math.PI / 2);
  board.translate(L / 2, 0, 0);
  const uvB = board.attributes.uv;
  for (let i = 0; i < uvB.count; i++) uvB.setXY(i, uvB.getY(i), uvB.getX(i)); // veta a lo largo
  g.add(mesh(board, wood, 0, 0, 0));
  // ménsulas: tabla de 18 mm recortada en voluta
  const br = new THREE.Shape();
  br.moveTo(0, 0); br.lineTo(0.105, 0);
  br.bezierCurveTo(0.105, -0.022, 0.07, -0.02, 0.06, -0.04);
  br.bezierCurveTo(0.05, -0.06, 0.03, -0.055, 0.025, -0.075);
  br.quadraticCurveTo(0.02, -0.095, 0, -0.1);
  br.lineTo(0, 0);
  for (const x of [-0.1, 0.1]) {
    const bg = new THREE.ExtrudeGeometry(br, { depth: 0.018, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1, curveSegments: 8 });
    bg.rotateY(-Math.PI / 2);
    bg.translate(x + 0.009, top - th, 0);
    g.add(mesh(bg, wood, 0, 0, 0));
  }
  // puntilla de ganchillo: tapete encima que dobla por la media caña y cuelga por delante
  const lace = R.mats.lace || (R.mats.lace = new THREE.MeshStandardMaterial({ name: 'lace', map: _laceTex ||= laceTexture(), alphaTest: 0.5, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.95 }));
  const lp = [], z0 = 0.044, zc = D - rr, lr = rr + 0.0008, hang = 0.034;
  lp.push([z0, top + 0.0008, 1], [zc, top + 0.0008, 0.52]);
  for (let i = 1; i <= 6; i++) { const a = Math.PI / 2 - (i / 6) * (Math.PI / 2); lp.push([zc + Math.cos(a) * lr, top - rr + Math.sin(a) * lr, 0.52 - (i / 6) * 0.18]); }
  lp.push([zc + lr + 0.001, top - rr - hang, 0]);
  const lw = 0.27, lpos = [], luv = [], lidx = [];
  lp.forEach(([z, y, v], i) => {
    lpos.push(-lw / 2, y, z, lw / 2, y, z);
    luv.push(0, v, 1, v);
    if (i) lidx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i - 1, 2 * i + 1, 2 * i);
  });
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lpos, 3));
  lg.setAttribute('uv', new THREE.Float32BufferAttribute(luv, 2));
  lg.setIndex(lidx);
  lg.computeVertexNormals();
  g.add(mesh(lg, lace, 0, 0, 0, { cast: false }));
  // vaso rojo (sin luz propia: brilla por dentro) con el agua, el aceite y la mariposa
  const cup = lathe([[0, 0], [0.026, 0], [0.032, 0.03], [0.034, 0.07], [0.031, 0.072], [0.028, 0.035], [0.022, 0.006], [0, 0.006]], 24);
  const glass = new THREE.Mesh(cup, R.mats.redGlass);
  glass.position.set(0, top, 0.075);
  glass.userData.dynamic = true;
  glass.renderOrder = 2;
  g.add(glass);
  const water = lathe([[0, 0.006], [0.0216, 0.006], [0.0276, 0.035], [0.0283, 0.042], [0, 0.042]], 20);
  const oil = lathe([[0, 0.042], [0.0283, 0.042], [0.0291, 0.052], [0, 0.052]], 20);
  const wGeo = _ni(water), nW = wGeo.attributes.position.count;
  const liquid = new THREE.Mesh(mergeGeometries([wGeo, _ni(oil)]), R.mats.lampOil || (R.mats.lampOil = new THREE.MeshBasicMaterial({ name: 'lampOil', vertexColors: true })));
  const colA = new Float32Array(liquid.geometry.attributes.position.count * 3);
  for (let i = 0; i < colA.length / 3; i++) { const o = i < nW; colA.set(o ? [0.05, 0.004, 0.003] : [0.42, 0.16, 0.02], i * 3); } // agua oscura, aceite dorado
  liquid.geometry.setAttribute('color', new THREE.BufferAttribute(colA, 3));
  liquid.position.set(0, top, 0.075);
  liquid.userData.dynamic = true; // con color por vértice: fuera del lote
  g.add(liquid);
  const fy = top + 0.052;
  g.add(mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.003, 12), R.mats.cord, 0, fy + 0.0005, 0.075, { cast: false })); // corcho
  for (const ry of [0.3, 0.3 + Math.PI / 2]) g.add(mesh(new THREE.BoxGeometry(0.024, 0.0006, 0.0035), R.simple.zinc, 0, fy + 0.0022, 0.075, { ry, cast: false })); // chapa en cruz
  g.add(mesh(new THREE.CylinderGeometry(0.0011, 0.0013, 0.0045, 6), R.simple.wick, 0, fy + 0.004, 0.075, { cast: false })); // mecha
  const anchor = new THREE.Object3D();
  anchor.position.set(0, top + 0.055, 0.075);
  g.add(anchor);
  return { group: g, anchor };
}

// Puntilla de ganchillo de algodón crudo (RGBA): arriba, malla de cadenetas para el tapete;
// abajo, el borde con ondas y piquitos que cuelga
function laceTexture() {
  const W = 512, H = 256, c = makeCanvas(W, H), x = c.getContext('2d'), rnd = mulberry32(83);
  x.strokeStyle = '#ddd0b0'; x.fillStyle = '#ddd0b0'; x.lineCap = 'round';
  // malla (y 0-127): red de cadenetas en rombos con un nudo en cada cruce
  x.lineWidth = 4.4; // hilo de algodón gordo (más fino parecía una red de pescar)
  for (let r = 0; r < 8; r++) for (let k = -1; k < 23; k++) {
    const nx = k * 24 + (r % 2) * 12, ny = 2 + r * 16;
    for (const sx of [-12, 12]) { x.beginPath(); x.moveTo(nx, ny); x.quadraticCurveTo(nx + sx * 0.5, ny + 9, nx + sx, ny + 16); x.stroke(); }
    x.beginPath(); x.arc(nx, ny, 3.6, 0, Math.PI * 2); x.fill();
  }
  // banda de puntos altos (y 128-170)
  x.fillRect(0, 125, W, 8);
  for (let k = 0; k < W; k += 9) x.fillRect(k, 133, 6, 34);
  x.fillRect(0, 165, W, 7);
  // ondas con piquitos (y 171-256)
  for (let k = 0; k < W; k += 64) {
    x.lineWidth = 4;
    x.beginPath(); x.arc(k + 32, 171, 28, 0, Math.PI); x.stroke();
    x.lineWidth = 3;
    x.beginPath(); x.arc(k + 32, 171, 18, 0.1, Math.PI - 0.1); x.stroke();
    for (const a of [0.35, 0.95, 1.57, 2.19, 2.8]) { x.beginPath(); x.arc(k + 32 + Math.cos(a) * 33, 171 + Math.sin(a) * 33, 4.5, 0, Math.PI * 2); x.fill(); }
  }
  // polvo y hollín de la llama: más sucia por arriba
  x.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 120; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? '120,100,70' : '70,55,40'},${0.1 + rnd() * 0.2})`; x.beginPath(); x.arc(rnd() * W, rnd() * H, 4 + rnd() * 14, 0, Math.PI * 2); x.fill(); }
  x.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Pila de agua bendita de loza (benditera): placa con arco de medio punto, filete dorado
// gastado y la Virgen en calcomanía (una estampa real bajo el vidriado; si no carga, pintada
// a mano); concha abajo para el agua, y detrás, el ramito de olivo del Domingo de Ramos.
// Cara hacia +Z, origen en la pared a la altura de la concha.
let _fontTex = null;

function holyFontTexture(img = null) {
  const W = 128, H = 208, c = makeCanvas(W * 2, H * 2), x = c.getContext('2d'), rnd = mulberry32(97);
  x.scale(2, 2); // se dibuja en 128×208 y se guarda al doble (la estampa necesita detalle)
  x.fillStyle = '#ece6d6'; x.fillRect(0, 0, W, H);
  const arch = (k) => { x.beginPath(); x.moveTo(k, H - k); x.lineTo(k, W / 2); x.arc(W / 2, W / 2, W / 2 - k, Math.PI, 0); x.lineTo(W - k, H - k); x.closePath(); };
  x.lineWidth = 3; x.strokeStyle = '#b08a3c'; arch(7); x.stroke(); // filete dorado
  x.lineWidth = 1; arch(12); x.stroke();
  if (img) {
    // calcomanía: la estampa recortada en el arco, desvaída y amarilleada por el vidriado
    const k = 15, yB = 150, bw = W - 2 * k, bh = yB - k;
    const win = () => { x.beginPath(); x.moveTo(k, yB); x.lineTo(k, W / 2); x.arc(W / 2, W / 2, W / 2 - k, Math.PI, 0); x.lineTo(W - k, yB); x.closePath(); };
    x.save();
    win();
    x.clip();
    const ir = img.width / img.height, r = bw / bh;
    let sw, sh, sx, sy;
    if (ir > r) { sh = img.height; sw = sh * r; sx = (img.width - sw) / 2; sy = 0; }
    else { sw = img.width; sh = sw / r; sx = 0; sy = Math.max(0, Math.min(img.height - sh, img.height * 0.4 - sh / 2)); }
    x.filter = 'saturate(0.72) contrast(0.9)';
    x.drawImage(img, sx, sy, sw, sh, k, k, bw, bh);
    x.filter = 'none';
    x.globalCompositeOperation = 'multiply';
    x.fillStyle = 'rgba(236,222,190,0.5)';
    x.fillRect(0, 0, W, H);
    x.globalCompositeOperation = 'source-over';
    x.restore();
    x.lineWidth = 0.8; x.strokeStyle = 'rgba(138,106,48,0.9)'; win(); x.stroke();
  } else {
    // la Virgen: aureola, manto azul, toca blanca, cara, manos juntas y túnica (pintura de loza)
    x.fillStyle = '#c9a64e'; x.beginPath(); x.arc(64, 62, 21, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2f4f8f'; x.beginPath(); x.moveTo(64, 50); x.quadraticCurveTo(36, 70, 38, 150); x.lineTo(90, 150); x.quadraticCurveTo(92, 70, 64, 50); x.fill();
    x.fillStyle = '#f1ece0'; x.beginPath(); x.ellipse(64, 70, 12, 15, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#e2bfa0'; x.beginPath(); x.ellipse(64, 70, 8, 10, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(64, 104, 5, 9, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#8c2a2a'; x.fillRect(58, 112, 12, 34);
  }
  for (const [px, col] of [[34, '#b23a3a'], [94, '#b23a3a'], [64, '#d07a8a']]) { // rosas
    x.fillStyle = '#4f6b3a'; x.beginPath(); x.ellipse(px - 7, 170, 7, 3, -0.5, 0, Math.PI * 2); x.fill();
    x.fillStyle = col; x.beginPath(); x.arc(px, 166, 6, 0, Math.PI * 2); x.fill();
  }
  x.fillStyle = '#7a5a2a'; x.font = 'italic 700 12px Georgia, serif'; x.textAlign = 'center'; x.fillText('AVE MARIA', 64, 192);
  // dorado y pintura gastados, cuarteado fino y mugre hacia los bordes
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(236,230,214,${0.4 + rnd() * 0.5})`; x.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 3, 1 + rnd() * 2); }
  x.strokeStyle = 'rgba(110,90,60,0.25)'; x.lineWidth = 0.6;
  for (let i = 0; i < 40; i++) { let px = rnd() * W, py = rnd() * H; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (rnd() - 0.5) * 18; py += (rnd() - 0.5) * 18; x.lineTo(px, py); } x.stroke(); }
  const gr = x.createRadialGradient(W / 2, H / 2, W * 0.3, W / 2, H / 2, H * 0.62);
  gr.addColorStop(0, 'rgba(90,70,45,0)'); gr.addColorStop(1, 'rgba(90,70,45,0.45)');
  x.fillStyle = gr; x.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function holyWaterFont(R, img = null) {
  const g = new THREE.Group();
  const PW = 0.074, PH = 0.12, rA = PW / 2, y0 = -0.012; // placa: de y0 a y0 + PH
  const sh = new THREE.Shape();
  sh.moveTo(-rA, y0); sh.lineTo(rA, y0); sh.lineTo(rA, y0 + PH - rA);
  sh.absarc(0, y0 + PH - rA, rA, 0, Math.PI, false);
  sh.lineTo(-rA, y0);
  const plate = new THREE.ExtrudeGeometry(sh, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 16 });
  plate.translate(0, 0, 0.002);
  const pu = plate.attributes.uv, pp = plate.attributes.position;
  for (let i = 0; i < pu.count; i++) pu.setXY(i, (pp.getX(i) + rA) / PW, (pp.getY(i) - y0) / PH); // proyección de frente
  const mat = R.mats.holyFont || (R.mats.holyFont = new THREE.MeshStandardMaterial({ name: 'holyFont', map: _fontTex ||= holyFontTexture(img), roughness: 0.32 }));
  g.add(mesh(plate, mat, 0, 0, 0));
  // concha: media taza torneada con el borde ondulado
  const cup = new THREE.LatheGeometry([[0, 0], [0.012, 0.002], [0.023, 0.009], [0.03, 0.019], [0.033, 0.027], [0.0335, 0.03], [0.03, 0.03], [0.027, 0.023], [0.02, 0.013], [0.01, 0.0075], [0, 0.007]].map(([r, y]) => new THREE.Vector2(r, y)), 20, -Math.PI / 2, Math.PI);
  const cp = cup.attributes.position;
  for (let i = 0; i < cp.count; i++) {
    const x = cp.getX(i), z = cp.getZ(i), y = cp.getY(i), k = 1 + 0.07 * Math.abs(Math.sin(Math.atan2(x, z) * 3)) * Math.min(1, y / 0.025);
    cp.setXYZ(i, x * k, y, z * k * 0.85);
  }
  cup.computeVertexNormals();
  g.add(mesh(cup, R.simple.porcelain, 0, y0 - 0.018, 0.008));
  // ramito de olivo seco metido detrás de la placa
  const pts = [[0.012, y0 + 0.02, 0.003], [0.0, y0 + 0.09, 0.004], [-0.04, y0 + 0.17, 0.009], [-0.075, y0 + 0.22, 0.016]];
  g.add(mesh(tube(pts, 0.0018, 16, 5), R.mats.branch, 0, 0, 0, { cast: false }));
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0); leafShape.quadraticCurveTo(0.009, 0.02, 0, 0.046); leafShape.quadraticCurveTo(-0.009, 0.02, 0, 0);
  const leafGeo = new THREE.ShapeGeometry(leafShape, 3);
  const curve = new THREE.CatmullRomCurve3(pts.slice(1).map((p) => V3(...p)));
  const leaves = [], rnd = mulberry32(5);
  for (let i = 0; i < 16; i++) {
    const p = curve.getPointAt(0.06 + (i / 15) * 0.94), side = i % 2 ? 1 : -1;
    const l = leafGeo.clone();
    l.scale(0.8 + rnd() * 0.35, 0.8 + rnd() * 0.3, 1);
    l.rotateZ(side * (0.6 + rnd() * 0.5) + 0.55);
    l.rotateY((rnd() - 0.5) * 0.5);
    l.translate(p.x, p.y, p.z + 0.002 + rnd() * 0.006);
    leaves.push(l);
  }
  // hoja de olivo: verde gris por el haz, plateada por el envés; algo de luz la traspasa (a contraluz no queda negra)
  const olive = R.mats.olive || (R.mats.olive = new THREE.MeshStandardMaterial({ name: 'olive', color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide, emissive: 0x121410 }));
  olive.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
	diffuseColor.rgb *= gl_FrontFacing ? vec3( 0.36, 0.39, 0.28 ) : vec3( 0.62, 0.63, 0.53 );`);
  };
  olive.customProgramCacheKey = () => 'olive-v1';
  g.add(mesh(mergeGeometries(leaves), olive, 0, 0, 0, { cast: false }));
  return g;
}
