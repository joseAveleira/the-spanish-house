// Arañas patilargas a tamaño real (anatomía de Pholcus phalangioides, pero negras).
//
// Lo que las hace creíbles es la anatomía y el movimiento, no el detalle: cuerpo de
// 7-9 mm (cefalotórax redondo y plano, abdomen largo y cilíndrico), patas de hasta
// 5 cm finísimas con las rodillas muy por encima del cuerpo, paso lento a 4+4 con IK
// sobre la superficie, tanteo con las patas delanteras, largas pausas, huida rápida
// ante la llama o la mano y, colgadas en su telaraña, el temblor giratorio
// («whirling») que las convierte en un borrón.
//
//   const spiders = new Spiders({ parent, spots, getThreats, quality });
//   spiders.update(dt, t); // cada fotograma
//   spiders.focus = cabeza;  // opcional: solo se mueven las que tienes cerca (focusRadius)
//   spiders.dispose();
//
// spots (coordenadas del mundo, metros):
//   { id, mode: 'surface', origin, normal, u, w, h, count }
//       parche rectangular en pared o techo: normal hacia la habitación, eje u en el
//       plano, v = normal × u; w a lo largo de u y h a lo largo de v
//   { id, mode: 'web', corner, dirs: [d1, d2, d3], size, count }
//       maraña en una esquina: las tres aristas que salen de la esquina hacia dentro
// getThreats() → [{ pos: Vector3, r }]: llama, manos... (reaccionan a menos de r)
// onEvent(tipo, araña), opcional: 'freeze' | 'flee' | 'whirl' (para sonidos)
//
// Todas las arañas y telarañas se dibujan en 4 llamadas: tramos de pata
// (InstancedMesh; el tubo se adelgaza y se anilla en el shader), cuerpos
// (InstancedMesh; el abdomen se articula en el shader), hilos (LineSegments con
// poca opacidad, iluminados por las luces de la escena: a oscuras no se ven) y motas
// de polvo. Las semillas salen del id de cada sitio: al recargar quedan igual.
// spiders.spiders[i] expone .state y .P (posición) por si hacen falta sonidos o pistas;
// spiders.stats() da triángulos y llamadas. tools/spiderlab/ las enseña de cerca.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../lib/noise.js';
import { makeCanvas, canvasTexture } from '../world/textures.js';

const MM = 0.001, DEG = Math.PI / 180, TAU = Math.PI * 2;

export const SPIDER = {
  // anatomía (mm, hembra adulta; cada araña sale entre size[0] y size[1] veces esto)
  legLen: [48, 35, 25, 32], // patas I-IV: envergadura en reposo de 6-7 cm
  seg: [0.28, 0.03, 0.28, 0.34, 0.07], // fémur, patela, tibia, metatarso, tarso (coxa y trocánter, bajo el cuerpo)
  legR: [[0.39, 0.35], [0.4, 0.38], [0.35, 0.31], [0.3, 0.26], [0.25, 0.12]], // radio dibujado de cada tramo (más gruesas que las reales: si no, ocupan menos de un píxel y se ven claras)
  size: [0.92, 1.08], // cuerpo de 7-8,2 mm, pata I de 44-52 mm
  bodyLift: 3.2, // mm del centro del cefalotórax a la superficie: cuelga muy bajo
  hang: 10, // en la telaraña: mm que cuelga el cuerpo bajo los hilos que agarra
  // paso
  walkSpeed: [0.01, 0.025], // m/s
  fleeSpeed: [0.08, 0.12],
  turnRate: 0.9, // rad/s andando
  stepWalk: 0.011, // m que se desvía un pie (pata I) de su sitio antes de dar el paso
  stepFlee: 0.026, // zancadas más largas al huir
  swingWalk: 0.38, // s que pasa un pie en el aire (pata I; las cortas, menos)
  swingFlee: 0.12,
  margin: 0.035, // m entre el cuerpo y el borde del parche
  // conducta
  rest: [5, 24], // s quieta entre paseos
  twitch: 0.1, // tics por segundo en reposo (una pata o un leve balanceo)
  freeze: [0.25, 0.9], // s helada antes de salir corriendo
  whirl: [1, 3], // s girando en la telaraña
  whirlHz: [5, 8],
  whirlAmp: [0.005, 0.008], // m de radio del giro
};

// Por pata (I-IV): ángulo de la cadera alrededor del cefalotórax y del pie en reposo
// (grados desde delante), alcance horizontal del pie en reposo (fracción de la
// longitud; en la telaraña, más estiradas) y altura del paso (mm)
const LEGS = [
  { hip: 38, yaw: 30, reach: 0.72, web: 0.82, lift: 7 },
  { hip: 68, yaw: 70, reach: 0.7, web: 0.8, lift: 5.5 },
  { hip: 104, yaw: 114, reach: 0.65, web: 0.77, lift: 4 },
  { hip: 138, yaw: 152, reach: 0.7, web: 0.8, lift: 5 },
];
// Ángulos fijos (grados): fémur-patela, tibia-metatarso (la pata hace un arco) y
// entrada del tarso en la superficie
const BEND = { patella: 30, meta: 10, tarsus: 22 };
const SEGS = 46; // tramos por araña: 8 patas × 5 + 2 pedipalpos × 2 + 2 quelíceros
const MAX_WEBS = 8;
// Negras con un fondo pardo (a la luz de la vela se adivina el marrón y el anillado de
// las rodillas); la seda sigue clara
const COL = {
  femur: 0x1f1a17, patella: 0x100d0b, tibia: 0x1d1815, meta: 0x1b1714, tarsus: 0x221d19,
  palp: 0x1f1a17, chel: 0x120e0c, knee: 0x050404, ring: 0x2e2824, silk: 0xdcd7cd,
};

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const range = (rnd, [a, b]) => a + (b - a) * rnd();
const V3 = (a) => new THREE.Vector3().fromArray(a);
function hashSeed(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Geometría y materiales

// Tramo de pata: tubo unitario abierto (radio 1, de y = 0 a 1); el shader le da el
// grosor de cada tramo (aSeg.xy) y lo anilla (rodilla oscura, anillo claro)
function segmentGeometry(sides) {
  const pos = [], nor = [], idx = [];
  for (let r = 0; r < 2; r++) {
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * TAU, c = Math.cos(a), s = Math.sin(a);
      pos.push(c, r, s);
      nor.push(c, 0, s);
    }
  }
  for (let j = 0; j < sides; j++) {
    const a = j, b = (j + 1) % sides;
    idx.push(a, sides + a, sides + b, a, sides + b, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// Luz envolvente: un poco, para que patas y abdomen no se queden recortados en negro
// puro por el lado de sombra (son finos y peludos)
function wrapLight(sh, w) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment
    .replace('vec3 irradiance = dotNL * directLight.color;', `vec3 irradiance = saturate( ( dot( geometryNormal, directLight.direction ) + ${w.toFixed(2)} ) / ${(1 + w).toFixed(2)} ) * directLight.color;`));
}
// Menos brillo especular que el plástico por defecto (el vello lo apaga): sin esto,
// junto a la vela cada pata lleva una raya clara encima y se ve blanquecina
function dullSpecular(sh, k) {
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	material.specularColor *= ${k.toFixed(2)};
	material.specularColorBlended *= ${k.toFixed(2)};
	material.specularF90 *= ${k.toFixed(2)};`);
}

function legMaterial() {
  // a dos caras: los tubos son abiertos y, si no, por el hueco de cada rodilla asoma la pared
  const m = new THREE.MeshStandardMaterial({ name: 'spiderLeg', color: 0xffffff, roughness: 0.68, metalness: 0, envMapIntensity: 0.2, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    wrapLight(sh, 0.15);
    dullSpecular(sh, 0.3);
    sh.uniforms.uKnee = { value: new THREE.Color(COL.knee) };
    sh.uniforms.uRing = { value: new THREE.Color(COL.ring) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSeg;\nvarying vec3 vSeg;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed.xz *= mix( aSeg.x, aSeg.y, position.y );\n\tvSeg = vec3( position.y, aSeg.zw );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uKnee;\nuniform vec3 uRing;\nvarying vec3 vSeg;')
      .replace('#include <color_fragment>', `#include <color_fragment>
	{
		// vSeg: x = posición a lo largo del tramo, y = oscuro al principio, z = anillo claro + punta oscura
		float dk = vSeg.y > 0.0 ? 1.0 - smoothstep( 0.0, vSeg.y, vSeg.x ) : 0.0;
		dk = max( dk, vSeg.z * smoothstep( 0.93, 0.985, vSeg.x ) );
		float ring = vSeg.z * smoothstep( 0.8, 0.84, vSeg.x ) * ( 1.0 - smoothstep( 0.88, 0.92, vSeg.x ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, uKnee, dk * 0.8 );
		diffuseColor.rgb = mix( diffuseColor.rgb, uRing, ring * 0.55 );
	}`);
  };
  m.customProgramCacheKey = () => 'spiderLeg-v3';
  return m;
}

// Cuerpo: cefalotórax (cúpula baja y redonda) + esternón + abdomen cilíndrico. El
// abdomen (aPart = 1) gira alrededor del pedicelo según aAbd = (cabeceo, guiñada).
const PED = [0, 0.05, -0.92]; // mm
function deform(g, sx, sy, sz) {
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) * sx, p.getY(i) * sy, p.getZ(i) * sz);
    const nx = n.getX(i) / sx, ny = n.getY(i) / sy, nz = n.getZ(i) / sz, l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(i, nx / l, ny / l, nz / l);
  }
}
function planarUV(g, tile, R = 1.2) { // vista desde arriba, delante (+z) hacia arriba de la textura
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (tile + (p.getX(i) / R + 1) / 2) / 3, (p.getZ(i) / R + 1) / 2);
}
function withPart(g, v) {
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(v), 1));
  return g;
}
// Sólido de revolución (eje Y) sin triángulos degenerados en los polos. prof: [[r, y], ...]
// con y creciente (r = 0 en un polo); uv: u alrededor, v a lo largo del perfil
function lathe(prof, seg, phi0 = 0) {
  const pos = [], nor = [], uv = [], idx = [], n = prof.length;
  for (let i = 0; i < n; i++) {
    const [r, y] = prof[i], [r0, y0] = prof[Math.max(0, i - 1)], [r1, y1] = prof[Math.min(n - 1, i + 1)];
    let nr = y1 - y0, ny = r0 - r1; // perpendicular a la tangente del perfil, hacia fuera
    const l = Math.hypot(nr, ny) || 1;
    nr /= l; ny /= l;
    if (r === 0) { nr = 0; ny = i === 0 ? -1 : 1; }
    for (let j = 0; j <= seg; j++) {
      const a = phi0 + (j / seg) * TAU, s = Math.sin(a), c = Math.cos(a);
      pos.push(r * s, y, r * c);
      nor.push(nr * s, ny, nr * c);
      uv.push(j / seg, i / (n - 1));
    }
  }
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j, b = a + 1, c = a + seg + 1, d = c + 1;
      if (prof[i][0] > 0) idx.push(a, b, d);
      if (prof[i + 1][0] > 0) idx.push(a, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
function bodyGeometry() {
  // cefalotórax: cúpula baja y casi circular (2 mm), esternón algo abombado debajo
  const top = lathe([[1, 0], [0.9, 0.2], [0.55, 0.4], [0, 0.48]], 10);
  deform(top, 1.02, 1, 1);
  planarUV(top, 0);
  const bot = lathe([[0, -0.28], [0.94, 0]], 10);
  deform(bot, 1, 1, 0.92);
  planarUV(bot, 1);
  // abdomen: 5,6 × 1,8 mm, con la costura por debajo (phi0 = π)
  const abd = lathe([[0, 0], [0.6, 0.4], [0.9, 1.5], [0.88, 3.7], [0.52, 5.15], [0, 5.6]], 8, Math.PI);
  abd.rotateX(-Math.PI / 2); // el eje, hacia atrás (-Z)
  deform(abd, 0.93, 1.04, 1);
  abd.translate(PED[0], PED[1] + 0.12, PED[2]);
  const uv = abd.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (2 + uv.getX(i)) / 3);
  const g = mergeGeometries([withPart(top, 0), withPart(bot, 0), withPart(abd, 1)]);
  g.scale(MM, MM, MM);
  return g;
}

function bodyMaterial(map) {
  const m = new THREE.MeshStandardMaterial({ name: 'spiderBody', map, roughness: 0.55, metalness: 0, envMapIntensity: 0.2 });
  const ped = PED.map((x) => (x * MM).toFixed(6)).join(', ');
  m.onBeforeCompile = (sh) => {
    wrapLight(sh, 0.12);
    dullSpecular(sh, 0.6);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aPart;\nattribute vec2 aAbd;\nconst vec3 PEDICEL = vec3( ${ped} );`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
	float abCp = cos( aAbd.x ), abSp = sin( aAbd.x ), abCy = cos( aAbd.y ), abSy = sin( aAbd.y );
	mat3 abdR = mat3( abCy, 0.0, - abSy, 0.0, 1.0, 0.0, abSy, 0.0, abCy ) * mat3( 1.0, 0.0, 0.0, 0.0, abCp, abSp, 0.0, - abSp, abCp );
	if ( aPart > 0.5 ) objectNormal = abdR * objectNormal;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tif ( aPart > 0.5 ) transformed = abdR * ( transformed - PEDICEL ) + PEDICEL;');
  };
  m.customProgramCacheKey = () => 'spiderBody-v3';
  return m;
}

// Textura del cuerpo (3 cuadros): cefalotórax desde arriba, esternón y abdomen
// desenrollado (u alrededor con el dorso en el centro, v de delante a la punta)
function spiderAtlas() {
  const S = 128, c = makeCanvas(S * 3, S), g = c.getContext('2d'), rnd = mulberry32(911);
  const blot = (x, y, rx, ry, rgb, a, rot = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    g.scale(rx, ry);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, `rgba(${rgb},${a})`);
    gr.addColorStop(0.55, `rgba(${rgb},${a * 0.75})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 1, 0, TAU);
    g.fill();
    g.restore();
  };
  const dot = (x, y, r, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
  const speckle = (x0, w, n, col, r0, r1) => { for (let i = 0; i < n; i++) dot(x0 + rnd() * w, rnd() * S, r0 + rnd() * (r1 - r0), col); };
  // 0 · cefalotórax: pardo negruzco, mancha central y surcos más negros, ojos negros
  // brillantes delante (un punto de luz fijo, pequeño, para que se lean como ojos)
  g.fillStyle = '#211b17';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(12,10,8,0.55)';
  g.lineWidth = 6;
  g.beginPath(); g.arc(64, 64, 50, 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(10,8,7,0.35)';
  g.lineWidth = 1.5;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.3;
    g.beginPath(); g.moveTo(64 + Math.cos(a) * 14, 66 + Math.sin(a) * 14); g.lineTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.stroke();
  }
  blot(64, 68, 22, 27, '14,11,9', 0.9);
  blot(64, 68, 13, 17, '6,5,4', 0.9);
  blot(64, 46, 10, 16, '14,11,9', 0.7);
  g.strokeStyle = 'rgba(5,4,3,0.6)';
  g.lineWidth = 2;
  g.beginPath(); g.moveTo(64, 30); g.lineTo(64, 86); g.stroke();
  blot(64, 20, 16, 9, '8,6,5', 0.7);
  for (const s of [1, -1]) {
    for (const [x, y] of [[13, 17], [9, 15], [8, 20]]) { dot(64 - s * x, y, 2.5, '#020202'); dot(64 - s * x - 0.7, y - 0.8, 0.7, 'rgba(150,140,130,0.55)'); }
    dot(64 - s * 3, 24, 1.5, '#020202');
  }
  speckle(0, S, 60, 'rgba(95,82,68,0.12)', 0.5, 1.2);
  // 1 · esternón: algo más pardo, con el centro más negro
  g.fillStyle = '#1f1915';
  g.fillRect(S, 0, S, S);
  blot(S + 64, 64, 34, 38, '10,8,6', 0.5);
  speckle(S, S, 30, 'rgba(90,78,62,0.1)', 0.5, 1.2);
  // 2 · abdomen: negro parduzco, algo más claro por los lados y el vientre, manchas
  // dorsales más negras y un vello fino que solo se nota de cerca con la vela
  const x0 = 2 * S, gr = g.createLinearGradient(x0, 0, x0 + S, 0);
  [[0, '#241e1a'], [0.3, '#191512'], [0.5, '#120f0d'], [0.7, '#191512'], [1, '#241e1a']].forEach(([o, cc]) => gr.addColorStop(o, cc));
  g.fillStyle = gr;
  g.fillRect(x0, 0, S, S);
  const cx = x0 + 64;
  blot(cx, 100, 5, 20, '6,5,4', 0.6);
  blot(cx, 40, 4, 24, '6,5,4', 0.45);
  [[102, 9, 6, 7, 0.55], [82, 10, 7, 8, 0.6], [61, 10, 7, 9, 0.6], [43, 8, 6, 8, 0.52], [26, 6, 5, 6, 0.45]].forEach(([y, dx, rx, ry, a]) => {
    for (const s of [1, -1]) blot(cx + s * (dx + rnd() * 2), y + (rnd() - 0.5) * 4, rx, ry, '5,4,3', a, s * 0.3);
  });
  speckle(x0, S, 90, 'rgba(110,98,84,0.12)', 0.4, 1);
  speckle(x0, S, 40, 'rgba(4,3,3,0.3)', 0.5, 1.1);
  g.strokeStyle = 'rgba(70,60,50,0.3)';
  g.lineWidth = 4;
  for (const x of [x0 + 1, x0 + S - 1]) { g.beginPath(); g.moveTo(x, S); g.lineTo(x, 30); g.stroke(); }
  return canvasTexture(c, { aniso: 4 });
}

// Hilos: sin normales; se iluminan con la distancia a las luces puntuales, focos y
// relleno de la escena (la seda dispersa la luz hacia todos lados) y se mezclan con
// poca opacidad: a oscuras no se ven, a la luz de la vela aparecen. El temblor
// (whirling) los sacude cerca de la araña.
const SHAKE_GLSL = `
attribute float aFlex;
attribute float aWeb;
uniform vec4 uShake[ ${MAX_WEBS} ];
uniform float uPhase[ ${MAX_WEBS} ];
vec3 webShake( vec3 p, float flex, float web ) {
	int w = int( web + 0.5 );
	vec4 s = uShake[ w ];
	if ( s.w <= 0.0 ) return p;
	float ph = uPhase[ w ] + dot( p, vec3( 91.0, 57.0, 73.0 ) );
	return p + flex * s.w * exp( - distance( p, s.xyz ) * 14.0 ) * vec3( sin( ph ), 0.6 * sin( 1.3 * ph + 1.0 ), sin( 0.8 * ph + 2.0 ) );
}`;
function addShake(p, flex, web) { // lo mismo en la CPU (para los pies agarrados a los hilos)
  if (!(web.amp > 0)) return p;
  const ph = web.ph + p.x * 91 + p.y * 57 + p.z * 73;
  const k = flex * web.amp * Math.exp(-p.distanceTo(web.center) * 14);
  return p.set(p.x + k * Math.sin(ph), p.y + k * 0.6 * Math.sin(1.3 * ph + 1), p.z + k * Math.sin(0.8 * ph + 2));
}

function webMaterial() {
  return new THREE.ShaderMaterial({
    name: 'webSilk',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.lights, THREE.UniformsLib.fog, {
      uColor: { value: new THREE.Color(COL.silk) },
      uOpacity: { value: 0.24 },
      uGain: { value: 1.3 }, // la seda devuelve algo más de luz que el yeso
      uShake: { value: Array.from({ length: MAX_WEBS }, () => new THREE.Vector4()) },
      uPhase: { value: new Array(MAX_WEBS).fill(0) },
    }]),
    vertexShader: `${SHAKE_GLSL}
attribute float aBright;
varying vec3 vView;
varying float vBright;
#include <common>
#include <fog_pars_vertex>
void main() {
	vec3 p = webShake( position, aFlex, aWeb );
	vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
	vView = mvPosition.xyz;
	vBright = aBright;
	gl_Position = projectionMatrix * mvPosition;
	#include <fog_vertex>
}`,
    fragmentShader: `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uGain;
varying vec3 vView;
varying float vBright;
#include <common>
#include <lights_pars_begin>
#include <fog_pars_fragment>
void main() {
	vec3 irr = ambientLightColor;
	#if NUM_HEMI_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_HEMI_LIGHTS; i ++ ) {
		irr += 0.5 * ( hemisphereLights[ i ].skyColor + hemisphereLights[ i ].groundColor );
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_POINT_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_POINT_LIGHTS; i ++ ) {
		irr += pointLights[ i ].color * getDistanceAttenuation( length( pointLights[ i ].position - vView ), pointLights[ i ].distance, pointLights[ i ].decay );
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_SPOT_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_SPOT_LIGHTS; i ++ ) {
		vec3 lv = spotLights[ i ].position - vView;
		float sa = getSpotAttenuation( spotLights[ i ].coneCos, spotLights[ i ].penumbraCos, dot( normalize( lv ), spotLights[ i ].direction ) );
		irr += spotLights[ i ].color * sa * getDistanceAttenuation( length( lv ), spotLights[ i ].distance, spotLights[ i ].decay );
	}
	#pragma unroll_loop_end
	#endif
	#if NUM_DIR_LIGHTS > 0
	#pragma unroll_loop_start
	for ( int i = 0; i < NUM_DIR_LIGHTS; i ++ ) {
		irr += directionalLights[ i ].color;
	}
	#pragma unroll_loop_end
	#endif
	gl_FragColor = vec4( uColor * irr * ( RECIPROCAL_PI * uGain ), uOpacity * vBright );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
}`,
    lights: true,
    fog: true,
    transparent: true,
    depthWrite: false,
  });
}

function dustMaterial(U) {
  const m = new THREE.MeshStandardMaterial({ name: 'webDust', vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.25 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShake = U.uShake;
    sh.uniforms.uPhase = U.uPhase;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${SHAKE_GLSL}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed = webShake( transformed, aFlex, aWeb );');
  };
  m.customProgramCacheKey = () => 'webDust-v1';
  return m;
}

// ---------------------------------------------------------------------------
// IK de una pata en el plano que contiene la cadera, el pie y la normal n de la
// superficie: el tarso entra con un ángulo fijo; fémur+patela y tibia+metatarso se
// resuelven como dos huesos con la rodilla hacia el lado dorsal (lejos de la
// superficie), así que ningún tramo la atraviesa. Rellena leg.j[0..5] (cadera, fin
// del fémur, rodilla, fin de la tibia, tobillo, pie) y leg.side (eje lateral).
const _d = new THREE.Vector3();
function at2(o, hip, out, n, x, y) { return o.copy(hip).addScaledVector(out, x).addScaledVector(n, y); }
function solveLeg(leg, hip, foot, n, fallback) {
  const L = leg.L, j = leg.j, out = leg.out;
  _d.subVectors(foot, hip);
  const h = _d.dot(n);
  out.copy(_d).addScaledVector(n, -h);
  let d = out.length();
  if (d > 1e-7) out.divideScalar(d);
  else { out.copy(fallback).addScaledVector(n, -fallback.dot(n)).normalize(); d = 0; }
  const ax = d - L[4] * leg.cosT, ay = h + L[4] * leg.sinT; // tobillo
  const c = Math.hypot(ax, ay), Lu = leg.Lu, Ll = leg.Ll;
  const cc = clamp(c, Math.abs(Lu - Ll) * 1.001 + 1e-7, (Lu + Ll) * 0.999);
  const k = c > 1e-9 ? cc / c : 0;
  const tx = c > 1e-9 ? ax * k : cc, ty = ay * k;
  const au = Math.atan2(ty, tx) + Math.acos(clamp((Lu * Lu + cc * cc - Ll * Ll) / (2 * Lu * cc), -1, 1));
  const kx = Lu * Math.cos(au), ky = Lu * Math.sin(au);
  const af = au + leg.epsU, at = Math.atan2(ty - ky, tx - kx) + leg.epsL;
  j[0].copy(hip);
  at2(j[1], hip, out, n, L[0] * Math.cos(af), L[0] * Math.sin(af));
  at2(j[2], hip, out, n, kx, ky);
  at2(j[3], hip, out, n, kx + L[2] * Math.cos(at), ky + L[2] * Math.sin(at));
  at2(j[4], hip, out, n, tx, ty);
  if (k === 1) j[5].copy(foot);
  else at2(j[5], hip, out, n, tx + L[4] * leg.cosT, ty - L[4] * leg.sinT);
  leg.side.crossVectors(out, n);
}

// Matriz de un tramo (de a a b, alargado e0/e1 por los extremos para tapar la junta):
// X = eje lateral, Y = el tramo, Z = X × Y; el radio lo pone el shader
function writeSeg(A, i, a, b, side, e0, e1) {
  let nx = b.x - a.x, ny = b.y - a.y, nz = b.z - a.z;
  const L = Math.hypot(nx, ny, nz) || 1e-9;
  nx /= L; ny /= L; nz /= L;
  const L2 = L + e0 + e1;
  let sx = side.x, sy = side.y, sz = side.z;
  const dd = sx * nx + sy * ny + sz * nz;
  sx -= dd * nx; sy -= dd * ny; sz -= dd * nz;
  let sl = Math.hypot(sx, sy, sz);
  if (sl < 1e-6) {
    if (Math.abs(nx) < 0.9) { sx = 0; sy = nz; sz = -ny; } else { sx = -nz; sy = 0; sz = nx; }
    sl = Math.hypot(sx, sy, sz);
  }
  sx /= sl; sy /= sl; sz /= sl;
  const o = i * 16;
  A[o] = sx; A[o + 1] = sy; A[o + 2] = sz; A[o + 3] = 0;
  A[o + 4] = nx * L2; A[o + 5] = ny * L2; A[o + 6] = nz * L2; A[o + 7] = 0;
  A[o + 8] = sy * nz - sz * ny; A[o + 9] = sz * nx - sx * nz; A[o + 10] = sx * ny - sy * nx; A[o + 11] = 0;
  A[o + 12] = a.x - nx * e0; A[o + 13] = a.y - ny * e0; A[o + 14] = a.z - nz * e0; A[o + 15] = 1;
}

// ---------------------------------------------------------------------------
// Plano donde vive una araña: origen, normal (lado dorsal), ejes u y v, y límites
// del cuerpo en coordenadas (x, y) del plano
class Frame {
  constructor(O, n, u, v, x0, x1, y0, y1) { Object.assign(this, { O, n, u, v, x0, x1, y0, y1 }); }
  point(x, y, out) { return out.copy(this.O).addScaledVector(this.u, x).addScaledVector(this.v, y); }
}

const _t = new THREE.Vector3(), _hip = new THREE.Vector3(), _f = new THREE.Vector3(), _fb = new THREE.Vector3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Vector3();
const _m4 = new THREE.Matrix4(), _qt = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();

class Spider {
  constructor(sys, spot, frame, rnd, mates) {
    this.sys = sys;
    this.spot = spot;
    this.frame = frame;
    this.rnd = rnd;
    this.mates = mates;
    this.web = spot.mode === 'web';
    this.webData = null;
    this.sf = range(rnd, SPIDER.size);
    this.lift = (this.web ? SPIDER.hang : SPIDER.bodyLift) * this.sf * MM;
    this.legs = [];
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) this.legs.push(this.makeLeg(s, i));
    this.groups = [[0, 2, 5, 7], [1, 3, 4, 6]].map((g) => g.map((i) => this.legs[i])); // 4 + 4 alternos
    this.x = 0; this.y = 0; this.head = rnd() * TAU;
    this.speed = 0; this.turn = 0; this.goSpeed = 0; this.goTurn = 0;
    this.tx = 0; this.ty = 0; this.vWalk = 0.015; this.vFlee = 0.1;
    this.state = 'rest'; this.timer = 1 + rnd() * 9; this.cool = 0;
    this.lastGroup = 0; this.still = 1;
    this.bob = 0; this.shX = 0; this.shZ = 0;
    this.rockT = 9; this.rockA = 0; this.rockDir = 0;
    this.w = null; // temblor en curso
    this.abdBase = 0.03 + (rnd() - 0.5) * 0.08;
    this.abdPitch = this.abdBase; this.abdYaw = 0;
    this.palpA = 0; this.palpPh = rnd() * 10;
    this.th = { d: 0, r: 0, px: 0, py: 0 };
    this.P = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.m = new THREE.Matrix4();
    this.X = new THREE.Vector3(); this.Y = new THREE.Vector3(); this.Z = new THREE.Vector3();
  }

  makeLeg(s, i) {
    const C = LEGS[i], r = this.rnd, k = this.sf * MM;
    const len = SPIDER.legLen[i] * (0.96 + 0.08 * r()) * k;
    const L = SPIDER.seg.map((f) => f * len);
    const ph = BEND.patella * DEG, gm = BEND.meta * DEG, bt = (BEND.tarsus + (r() - 0.5) * 8) * DEG;
    const hipA = C.hip * DEG, yaw = (C.yaw + (r() - 0.5) * (this.web ? 18 : 10)) * DEG;
    const reach = (this.web ? C.web : C.reach) * (0.95 + 0.1 * r()) * len;
    const hip = new THREE.Vector3(s * 0.7 * Math.sin(hipA), -0.22, 0.7 * Math.cos(hipA)).multiplyScalar(MM); // bajo el borde del cefalotórax (unidades del cuerpo)
    const dx = s * Math.sin(yaw), dz = Math.cos(yaw);
    const rel = len / (SPIDER.legLen[0] * k);
    const thick = (0.82 + 0.18 * rel) * k;
    const R = SPIDER.legR.map(([a, b]) => [a * thick, b * thick]);
    return {
      s, i, len, L, R,
      Lu: Math.sqrt(L[0] * L[0] + L[1] * L[1] + 2 * L[0] * L[1] * Math.cos(ph)),
      Ll: Math.sqrt(L[2] * L[2] + L[3] * L[3] + 2 * L[2] * L[3] * Math.cos(gm)),
      epsU: Math.atan2(L[1] * Math.sin(ph), L[0] + L[1] * Math.cos(ph)),
      epsL: Math.atan2(L[3] * Math.sin(gm), L[2] + L[3] * Math.cos(gm)),
      cosT: Math.cos(bt), sinT: Math.sin(bt),
      hip, dx, dz,
      hx: hip.x * this.sf + dx * reach, hz: hip.z * this.sf + dz * reach, // pie en reposo (m, ejes del cuerpo)
      thr: SPIDER.stepWalk * rel,
      dur: SPIDER.swingWalk * (0.7 + 0.3 * rel),
      lift: C.lift * k,
      ext: [[0, 0.3], [0.9, 0.9], [0.25, 0.2], [0.15, 0.15], [0.1, 0]].map(([a, b], j) => [a * R[j][0], b * R[j][0]]),
      foot: new THREE.Vector3(), target: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(),
      air: false, t: 0, sw: 1, h: 0, track: false, keys: null,
      j: [0, 1, 2, 3, 4, 5].map(() => new THREE.Vector3()), side: new THREE.Vector3(), out: new THREE.Vector3(),
    };
  }

  // grosores y colores fijos de sus tramos
  initInstances(si, aSeg, mesh, col) {
    const r = this.rnd, tint = 0.9 + 0.14 * r(), warm = (r() - 0.5) * 0.06, k = this.sf * MM;
    let o = si * SEGS;
    const put = (r0, r1, dark0, ring, hex) => {
      aSeg[o * 4] = r0; aSeg[o * 4 + 1] = r1; aSeg[o * 4 + 2] = dark0; aSeg[o * 4 + 3] = ring;
      col.set(hex).multiplyScalar(tint);
      col.r *= 1 + warm; col.b *= 1 - warm;
      mesh.setColorAt(o++, col);
    };
    for (const leg of this.legs) {
      const R = leg.R;
      put(R[0][0], R[0][1], 0, 1, COL.femur);
      put(R[1][0], R[1][1], 0, 0, COL.patella);
      put(R[2][0], R[2][1], 0.09, 0.85, COL.tibia);
      put(R[3][0], R[3][1], 0.03, 0.2, COL.meta);
      put(R[4][0], R[4][1], 0, 0, COL.tarsus);
    }
    for (let s = 0; s < 2; s++) { put(0.12 * k, 0.11 * k, 0, 0, COL.palp); put(0.11 * k, 0.085 * k, 0, 0, COL.palp); }
    for (let s = 0; s < 2; s++) put(0.16 * k, 0.1 * k, 0, 0, COL.chel);
    return tint;
  }

  // pie en reposo de una pata para el cuerpo en (px, py) mirando a h
  homeTarget(leg, px, py, h, out) {
    const c = Math.cos(h), s = Math.sin(h);
    return this.frame.point(px - s * leg.hx + c * leg.hz, py + c * leg.hx + s * leg.hz, out);
  }

  place() {
    for (const leg of this.legs) {
      this.homeTarget(leg, this.x, this.y, this.head, leg.foot);
      leg.target.copy(leg.foot);
      leg.air = false;
      leg.keys = null;
    }
    this.pose(0);
  }

  emit(type) { this.sys.onEvent?.(type, this); }

  update(dt, threats) {
    let th = null;
    for (const t of threats) {
      const d = t.pos.distanceTo(this.P);
      if (d < t.r && (!th || d < th.d)) {
        th = this.th;
        th.d = d; th.r = t.r;
        _t.subVectors(t.pos, this.frame.O);
        th.px = _t.dot(this.frame.u); th.py = _t.dot(this.frame.v);
      }
    }
    this.think(dt, th);
    this.move(dt);
    this.gait(dt);
    this.pose(dt);
  }

  // ------------------------------------------------------------- conducta
  think(dt, th) {
    const r = this.rnd;
    this.timer -= dt;
    this.cool -= dt;
    const alarmed = this.state === 'freeze' || this.state === 'flee' || this.state === 'whirl';
    if (th && this.cool <= 0 && !alarmed) {
      if (this.web) this.startWhirl();
      else this.startFreeze(th);
    }
    switch (this.state) {
      case 'rest':
        this.goSpeed = 0; this.goTurn = 0;
        if (this.timer <= 0) this.next();
        else if (r() < dt * SPIDER.twitch) this.twitch();
        break;
      case 'probe':
        this.goSpeed = 0; this.goTurn = 0;
        if (!this.legs.some((l) => l.keys)) this.startWalk(this.vWalk);
        break;
      case 'walk': {
        const d = this.steer(this.vWalk, SPIDER.turnRate, 0.8);
        if (d < 0.004 || this.timer <= 0 || this.blocked()) this.rest();
        break;
      }
      case 'freeze':
        this.goSpeed = 0; this.goTurn = 0;
        if (this.timer <= 0) {
          if (th) this.startFlee(th);
          else { this.rest(); this.cool = 1; }
        }
        break;
      case 'flee': {
        const d = this.steer(this.vFlee, 4.5, 0.4);
        if (d < 0.006 || this.timer <= 0) { this.rest(range(r, [8, 20])); this.cool = 1.5; }
        break;
      }
      case 'whirl':
        if (!this.w) { this.rest(range(r, [4, 10])); this.cool = range(r, [1.5, 3.5]); }
        break;
    }
  }

  next() {
    const r = this.rnd;
    if (this.web) { // apenas se recoloca en su maraña
      if (r() < 0.3) { this.pickTarget(0.012); this.startWalk(range(r, [0.004, 0.008])); } else this.rest();
      return;
    }
    if (r() < 0.8) {
      this.pickTarget(0.12);
      const da = Math.abs(wrap(Math.atan2(this.ty - this.y, this.tx - this.x) - this.head));
      this.vWalk = range(r, SPIDER.walkSpeed);
      if (da < 1 && r() < 0.65) this.startProbe(); else this.startWalk(this.vWalk);
    } else this.rest(range(r, [2, 6]));
  }

  rest(t = range(this.rnd, SPIDER.rest)) { this.state = 'rest'; this.timer = t; }
  startWalk(v) { this.state = 'walk'; this.vWalk = v; this.timer = 15; }

  pickTarget(maxD) {
    const f = this.frame, r = this.rnd;
    let bx = this.x, by = this.y, best = -1;
    for (let k = 0; k < 14; k++) {
      const x = lerp(f.x0, f.x1, r()), y = lerp(f.y0, f.y1, r()), d = Math.hypot(x - this.x, y - this.y);
      if (d > maxD || d < maxD * 0.25) continue;
      let clear = 1;
      for (const o of this.mates) if (o !== this) clear = Math.min(clear, Math.hypot(x - o.x, y - o.y), Math.hypot(x - o.tx, y - o.ty));
      if (clear > best) { best = clear; bx = x; by = y; }
    }
    this.tx = bx; this.ty = by;
  }

  blocked() { // otra araña del mismo sitio justo delante
    const c = Math.cos(this.head), s = Math.sin(this.head);
    for (const o of this.mates) {
      if (o === this) continue;
      const ox = o.x - this.x, oy = o.y - this.y;
      if (ox * ox + oy * oy < 0.0025 && ox * c + oy * s > 0) return true;
    }
    return false;
  }

  steer(speed, turnRate, minAlign) {
    const dx = this.tx - this.x, dy = this.ty - this.y, dist = Math.hypot(dx, dy);
    if (dist < 0.003) { this.goSpeed = 0; this.goTurn = 0; return dist; }
    const da = wrap(Math.atan2(dy, dx) - this.head), al = Math.cos(da);
    this.goTurn = clamp(da * 3, -turnRate, turnRate);
    this.goSpeed = al > minAlign ? speed * al * clamp(dist / 0.012 + 0.25, 0, 1) : 0;
    return dist;
  }

  // Tanteo: una o las dos patas I se adelantan hacia donde va a ir y tocan la
  // superficie un par de veces antes de echar a andar
  startProbe() {
    this.state = 'probe';
    const f = this.frame, n = f.n, r = this.rnd, sf = this.sf;
    f.point(this.tx, this.ty, _a).sub(f.point(this.x, this.y, _b));
    if (_a.lengthSq() < 1e-8) _a.copy(f.u);
    const dir = _a.normalize().clone(), lat = new THREE.Vector3().crossVectors(n, dir);
    const both = r() < 0.35, front = [this.legs[0], this.legs[4]];
    let delay = 0;
    for (const leg of both ? front : [front[r() < 0.5 ? 0 : 1]]) {
      if (leg.air || leg.keys) continue;
      const list = [];
      if (delay) list.push({ p: leg.foot.clone(), dur: delay, arc: 0 });
      const taps = 1 + Math.floor(r() * 3);
      for (let k = 0; k < taps; k++) {
        const p = this.fitReach(leg, leg.target.clone().addScaledVector(dir, (0.006 + 0.01 * r()) * sf).addScaledVector(lat, (r() - 0.5) * 0.008 * sf));
        if (this.web) this.snap(p);
        list.push({ p: p.clone().addScaledVector(n, (0.003 + 0.002 * r()) * sf), dur: k ? 0.16 + 0.12 * r() : 0.32, arc: k ? 0.0015 * sf : leg.lift * 0.8 });
        list.push({ p, dur: 0.07 + 0.03 * r(), arc: 0 }); // toque
        list.push({ p: p.clone(), dur: 0.05 + 0.08 * r(), arc: 0 }); // apoyada un instante
      }
      leg.from.copy(leg.foot);
      leg.keys = { list, i: 0, t: 0 };
      delay += 0.25 + 0.35 * r();
    }
  }

  // Tic en reposo: una pata se levanta y se recoloca un poco, o el cuerpo se mece
  twitch() {
    const r = this.rnd, f = this.frame;
    if (r() < 0.6) {
      const leg = this.legs[Math.floor(r() * 8)];
      if (leg.air || leg.keys) return;
      const d = 0.2 * leg.thr;
      _a.copy(leg.foot).addScaledVector(f.u, (r() - 0.5) * 2 * d).addScaledVector(f.v, (r() - 0.5) * 2 * d);
      this.startSwing(leg, _a, 0.18 + 0.15 * r(), (0.0015 + 0.002 * r()) * this.sf, 0, false);
    } else {
      this.rockT = 0;
      this.rockA = (0.0004 + 0.0006 * r()) * this.sf;
      this.rockDir = r() * TAU;
    }
  }

  // Un susto corta el tanteo: la pata baja ya a la superficie
  landAll() {
    for (const leg of this.legs) {
      if (!leg.keys) continue;
      leg.keys = null;
      _a.copy(leg.foot);
      _t.subVectors(_a, this.frame.O);
      _a.addScaledVector(this.frame.n, -_t.dot(this.frame.n));
      this.startSwing(leg, _a, 0.08, 0.0005, 0, false);
    }
  }

  startFreeze(th) {
    this.landAll();
    this.state = 'freeze';
    this.timer = th.d < 0.5 * th.r ? 0.08 + 0.15 * this.rnd() : range(this.rnd, SPIDER.freeze);
    this.emit('freeze');
  }

  // Huye hacia la otra punta del parche (lejos de la amenaza)
  startFlee(th) {
    const f = this.frame;
    let bx = this.x, by = this.y, best = -1;
    for (const fx of [0, 0.5, 1]) {
      for (const fy of [0, 0.5, 1]) {
        const x = lerp(f.x0, f.x1, fx), y = lerp(f.y0, f.y1, fy), d = Math.hypot(x - th.px, y - th.py) + this.rnd() * 0.02;
        if (d > best) { best = d; bx = x; by = y; }
      }
    }
    if (Math.hypot(bx - this.x, by - this.y) < 0.04) { this.rest(range(this.rnd, [3, 8])); this.cool = 2; return; } // ya está en la otra punta: helada
    this.tx = bx; this.ty = by;
    this.vFlee = range(this.rnd, SPIDER.fleeSpeed);
    this.state = 'flee';
    this.timer = 6;
    this.emit('flee');
  }

  // Temblor giratorio en la telaraña: el cuerpo traza círculos rápidos con los pies agarrados
  startWhirl() {
    this.landAll();
    const r = this.rnd;
    this.state = 'whirl';
    this.w = { t: 0, dur: range(r, SPIDER.whirl), hz: range(r, SPIDER.whirlHz), amp: range(r, SPIDER.whirlAmp) * this.sf, ph: 0, rot: r() * TAU };
    this.emit('whirl');
  }

  // ------------------------------------------------------------- movimiento
  move(dt) {
    const flee = this.state === 'flee', f = this.frame;
    // el cuerpo no puede dejar atrás a las patas: frena si alguna va casi estirada
    const leash = clamp((0.95 - (this.leash || 0)) / 0.12, 0.1, 1);
    this.speed += (this.goSpeed * leash - this.speed) * damp(flee ? 14 : this.goSpeed > this.speed ? 3 : 5, dt);
    this.turn += (this.goTurn * leash - this.turn) * damp(flee ? 18 : 6, dt);
    this.head += this.turn * dt;
    this.x += Math.cos(this.head) * this.speed * dt;
    this.y += Math.sin(this.head) * this.speed * dt;
    if (this.x < f.x0 || this.x > f.x1 || this.y < f.y0 || this.y > f.y1) {
      this.x = clamp(this.x, f.x0, f.x1);
      this.y = clamp(this.y, f.y0, f.y1);
    }
  }

  // Paso 4+4: cada pie se queda clavado donde pisó; cuando el grupo al que le toca se
  // ha desviado bastante de su sitio (adelantado según la velocidad), levanta esos
  // cuatro pies, los lleva en arco y los vuelve a plantar. Parada, recoloca los que
  // quedaron lejos.
  gait(dt) {
    const flee = this.state === 'flee';
    const moving = this.speed > 0.0012 || Math.abs(this.turn) > 0.04;
    this.still = moving ? 0 : this.still + dt;
    const k = flee ? SPIDER.stepFlee / SPIDER.stepWalk : 1;
    const lr = Math.abs(this.turn) > 0.04 ? Math.min(0.45, 0.15 / Math.abs(this.turn)) : 0; // giro previsto: ±0,15 rad como mucho
    const c = Math.cos(this.head), s = Math.sin(this.head), ph = this.head + this.turn * lr;
    let busy = false;
    this.leash = 0;
    for (const leg of this.legs) {
      // cada pie cae adelantado media zancada suya: así su recorrido queda centrado en su sitio
      const lead = this.speed > 0.0012 ? Math.min(0.45 * this.speed, 0.5 * leg.thr * k) : 0;
      this.fitReach(leg, this.homeTarget(leg, this.x + c * lead, this.y + s * lead, ph, leg.target));
      if (leg.air) this.swingLeg(leg, dt);
      else if (leg.keys) this.tapLeg(leg, dt);
      else {
        const rr = this.reach(leg);
        this.leash = Math.max(this.leash, rr);
        if (!this.w && rr > 0.94) { // seguridad: el pie se queda fuera de alcance, paso ya
          this.startSwing(leg, leg.target, flee ? SPIDER.swingFlee : leg.dur * 0.7, leg.lift * 0.7, 0, !this.web);
        }
      }
      if (leg.air || leg.keys) busy = true;
    }
    if (busy || this.w || this.state === 'freeze') return;
    const thr = moving ? k : this.still > 0.3 ? 0.28 : Infinity;
    if (thr === Infinity) return;
    const g0 = 1 - this.lastGroup;
    let g = -1;
    if (this.groupErr(g0) > thr) g = g0;
    else if (this.groupErr(this.lastGroup) > thr * 1.5) g = this.lastGroup;
    if (g < 0) return;
    this.lastGroup = g;
    const min = moving ? 0.15 : 0.2;
    for (const leg of this.groups[g]) {
      if (leg.foot.distanceTo(leg.target) / leg.thr < min) continue;
      const dur = flee ? SPIDER.swingFlee : moving ? leg.dur : leg.dur * 0.8;
      const lift = leg.lift * (flee ? 0.65 : moving ? 1 : 0.55);
      this.startSwing(leg, leg.target, dur, lift, (flee ? 0.02 : 0.06) * this.rnd(), !this.web);
    }
  }

  // Acerca (o aleja) un objetivo de pie a lo largo de la pata para que quede a su
  // alcance cómodo desde la cadera actual
  fitReach(leg, p) {
    _hip.copy(leg.hip).applyMatrix4(this.m);
    const n = this.frame.n;
    _t.subVectors(p, _hip);
    const h = _t.dot(n);
    _t.addScaledVector(n, -h);
    const d = _t.length(), ex = leg.L[4] * leg.cosT, ay = h + leg.L[4] * leg.sinT;
    if (d < 1e-6) return p;
    const cMax = 0.9 * (leg.Lu + leg.Ll), cMin = 1.25 * Math.abs(leg.Lu - leg.Ll), c = Math.hypot(d - ex, ay);
    let d2 = d;
    if (c > cMax) d2 = ex + Math.sqrt(Math.max(0, cMax * cMax - ay * ay));
    else if (c < cMin) d2 = ex + Math.sqrt(Math.max(0, cMin * cMin - ay * ay));
    if (d2 !== d) p.addScaledVector(_t, d2 / d - 1);
    return p;
  }

  // Lo estirada que va una pata apoyada: distancia cadera-tobillo / alcance máximo
  // (1 si el tobillo se le echa encima del cuerpo)
  reach(leg) {
    _hip.copy(leg.hip).applyMatrix4(this.m);
    _t.subVectors(leg.foot, _hip);
    const n = this.frame.n, h = _t.dot(n), d = Math.sqrt(Math.max(0, _t.lengthSq() - h * h));
    const c = Math.hypot(d - leg.L[4] * leg.cosT, h + leg.L[4] * leg.sinT);
    return c < 1.2 * Math.abs(leg.Lu - leg.Ll) ? 1 : c / (leg.Lu + leg.Ll);
  }

  groupErr(g) {
    let e = 0;
    for (const leg of this.groups[g]) e = Math.max(e, leg.foot.distanceTo(leg.target) / leg.thr);
    return e;
  }

  startSwing(leg, to, dur, lift, delay, track) {
    leg.from.copy(leg.foot);
    leg.to.copy(to);
    if (this.web) this.snap(leg.to);
    leg.t = -delay; leg.sw = dur; leg.h = lift; leg.track = track; leg.air = true;
  }

  swingLeg(leg, dt) {
    leg.t += dt;
    if (leg.t < 0) return;
    if (leg.track) leg.to.copy(leg.target); // va corrigiendo hacia donde caerá
    const s = Math.min(1, leg.t / leg.sw);
    leg.foot.lerpVectors(leg.from, leg.to, smooth(s)).addScaledVector(this.frame.n, leg.h * Math.sin(Math.PI * s));
    if (s >= 1) { leg.foot.copy(leg.to); leg.air = false; }
  }

  tapLeg(leg, dt) {
    const K = leg.keys;
    K.t += dt;
    while (K.i < K.list.length && K.t >= K.list[K.i].dur) {
      K.t -= K.list[K.i].dur;
      leg.from.copy(K.list[K.i].p);
      K.i++;
    }
    if (K.i >= K.list.length) { leg.foot.copy(leg.from); leg.keys = null; return; }
    const key = K.list[K.i], s = K.t / key.dur;
    leg.foot.lerpVectors(leg.from, key.p, smooth(s)).addScaledVector(this.frame.n, key.arc * Math.sin(Math.PI * s));
  }

  // pie de la telaraña: al hilo más cercano (si hay uno a mano)
  snap(p) {
    const W = this.webData;
    if (!W) return p;
    const n = this.frame.n, O = this.frame.O;
    let bd = 0.012 * this.sf, found = false;
    for (const [a, b] of W.snap) {
      _b.subVectors(b, a);
      const t = clamp(_t.subVectors(p, a).dot(_b) / _b.lengthSq(), 0, 1);
      _q.copy(a).addScaledVector(_b, t);
      const d = _q.distanceTo(p);
      if (d < bd && Math.abs(_t.subVectors(_q, O).dot(n)) < 0.02) { bd = d; _c.copy(_q); found = true; }
    }
    if (found) p.copy(_c);
    return p;
  }

  // ------------------------------------------------------------- postura del cuerpo
  pose(dt) {
    const f = this.frame, n = f.n, flee = this.state === 'flee', sf = this.sf;
    // cabeceo al levantar patas y desplazamiento hacia los pies apoyados
    let air = 0, ax = 0, ay = 0, px = 0, py = 0, np = 0;
    for (const leg of this.legs) {
      if (leg.air && leg.track && leg.t > 0) air += Math.sin(Math.PI * Math.min(1, leg.t / leg.sw));
      _t.subVectors(leg.foot, f.O);
      const lx = _t.dot(f.u), ly = _t.dot(f.v);
      ax += lx; ay += ly;
      if (!leg.air && !leg.keys) { px += lx; py += ly; np++; }
    }
    this.bob += ((-air / 4) * (flee ? 0.6 : 0.3) * MM * sf - this.bob) * damp(18, dt);
    const c = Math.cos(this.head), s = Math.sin(this.head);
    const dX = np ? px / np - ax / 8 : 0, dY = np ? py / np - ay / 8 : 0, lim = 0.8 * MM * sf;
    this.shX += (clamp(0.25 * (-s * dX + c * dY), -lim, lim) - this.shX) * damp(6, dt);
    this.shZ += (clamp(0.25 * (c * dX + s * dY), -lim, lim) - this.shZ) * damp(6, dt);
    // balanceo de un tic
    this.rockT += dt;
    const rk = this.rockA * Math.exp(-this.rockT * 3.5) * Math.sin(this.rockT * TAU * 3.2);
    // temblor
    let wx = 0, wy = 0, wz = 0, wyaw = 0, wAbdP = 0, wAbdY = 0, env = 0;
    const W = this.w;
    if (W) {
      W.t += dt;
      W.ph += TAU * W.hz * dt;
      env = smooth(clamp(W.t / 0.12, 0, 1)) * (1 - smooth(clamp((W.t - W.dur + 0.35) / 0.35, 0, 1)));
      const A = W.amp * env, rot = W.rot + W.t * 1.7; // elipse que va girando despacio
      const ex = A * Math.cos(W.ph), ez = 0.75 * A * Math.sin(W.ph);
      wx = ex * Math.cos(rot) - ez * Math.sin(rot);
      wz = ex * Math.sin(rot) + ez * Math.cos(rot);
      wy = 0.22 * A * Math.sin(2 * W.ph + 1);
      wyaw = 0.1 * env * Math.sin(W.ph + 0.6);
      wAbdY = 0.22 * env * Math.sin(W.ph - 1.3);
      wAbdP = 0.1 * env * Math.cos(W.ph - 1.3);
      if (W.t >= W.dur) this.w = null;
    }
    // ejes: Y = normal (dorso), Z = delante, X = Y × Z
    const hd = this.head + wyaw;
    this.Z.copy(f.u).multiplyScalar(Math.cos(hd)).addScaledVector(f.v, Math.sin(hd));
    this.Y.copy(n);
    this.X.crossVectors(this.Y, this.Z);
    f.point(this.x, this.y, this.P)
      .addScaledVector(n, this.lift + this.bob + wy)
      .addScaledVector(this.X, this.shX + wx + rk * Math.cos(this.rockDir))
      .addScaledVector(this.Z, this.shZ + wz + rk * Math.sin(this.rockDir));
    const roll = clamp((-this.shX / (MM * sf)) * 0.03, -0.05, 0.05);
    _m4.makeBasis(this.X, this.Y, this.Z);
    this.q.setFromRotationMatrix(_m4).multiply(_qt.setFromEuler(_e.set(0, 0, roll)));
    this.m.compose(this.P, this.q, _s.setScalar(sf));
    // abdomen: cuelga un poco con la gravedad, se queda atrás al girar, latiguea al temblar
    const pitchT = this.abdBase - 0.1 * n.y + wAbdP, yawT = -this.turn * 0.18 + wAbdY;
    this.abdPitch += (pitchT - this.abdPitch) * damp(W ? 30 : 5, dt);
    this.abdYaw += (yawT - this.abdYaw) * damp(W ? 30 : 4, dt);
    // pedipalpos: palpan al tantear y andar
    const active = this.state === 'walk' || this.state === 'probe';
    this.palpA += ((active ? 1 : 0) - this.palpA) * damp(4, dt);
    // la telaraña tiembla con ella
    if (W && this.webData && 0.35 * W.amp * env > this.webData.amp) {
      this.webData.amp = 0.35 * W.amp * env;
      this.webData.center.copy(this.P);
      this.webData.ph = W.ph;
    }
  }

  // ------------------------------------------------------------- instancias
  write(si, LA, BA, AA) {
    this.m.toArray(BA, si * 16);
    AA[si * 2] = this.abdPitch;
    AA[si * 2 + 1] = this.abdYaw;
    const n = this.frame.n, web = this.webData && this.webData.amp > 0 ? this.webData : null;
    let o = si * SEGS;
    for (const leg of this.legs) {
      _hip.copy(leg.hip).applyMatrix4(this.m);
      _f.copy(leg.foot);
      if (web) addShake(_f, 0.85, web);
      _fb.copy(this.X).multiplyScalar(leg.dx).addScaledVector(this.Z, leg.dz);
      solveLeg(leg, _hip, _f, n, _fb);
      for (let j = 0; j < 5; j++) writeSeg(LA, o++, leg.j[j], leg.j[j + 1], leg.side, leg.ext[j][0], leg.ext[j][1]);
    }
    const t = this.sys.time;
    for (const s of [1, -1]) { // pedipalpos
      const w = this.palpA * Math.sin(t * (s > 0 ? 6.3 : 5.1) + this.palpPh);
      _a.set(s * 0.3, -0.18, 0.78).multiplyScalar(MM).applyMatrix4(this.m);
      _b.set(s * 0.5, -0.42 + w * 0.06, 1.2).multiplyScalar(MM).applyMatrix4(this.m);
      _c.set(s * 0.42, -0.86 + w * 0.14, 1.5 + w * 0.1).multiplyScalar(MM).applyMatrix4(this.m);
      writeSeg(LA, o++, _a, _b, this.X, 0, 0);
      writeSeg(LA, o++, _b, _c, this.X, 0.04 * MM * this.sf, 0);
    }
    for (const s of [1, -1]) { // quelíceros
      _a.set(s * 0.16, -0.08, 0.9).multiplyScalar(MM).applyMatrix4(this.m);
      _b.set(s * 0.13, -0.52, 1.04).multiplyScalar(MM).applyMatrix4(this.m);
      writeSeg(LA, o++, _a, _b, this.X, 0, 0);
    }
  }
}

// ---------------------------------------------------------------------------
// Telarañas: maraña 3D rala en una esquina, anclada a las tres caras (paredes y
// techo), con hilos que pasan justo por los pies de sus arañas, una sábana floja a
// su altura, nudos en el aire, hilos sueltos colgando y polvo pegado.

function webLayout(spot) {
  const C = V3(spot.corner), D = spot.dirs.map((d) => V3(d).normalize()), S = spot.size ?? 0.25;
  let yTop = -Infinity, yBot = Infinity;
  for (let m = 0; m < 8; m++) {
    _t.copy(C);
    for (let i = 0; i < 3; i++) if (m & (1 << i)) _t.addScaledVector(D[i], S);
    yTop = Math.max(yTop, _t.y);
    yBot = Math.min(yBot, _t.y);
  }
  const ord = [0, 1, 2].sort((i, j) => Math.abs(D[i].y) - Math.abs(D[j].y));
  return { C, D, S, hangY: yTop - 0.3 * (yTop - yBot), h1: ord[0], h2: ord[1], vert: ord[2] };
}

// punto a la altura de colgar, a (a1, a2) de la esquina por las dos aristas horizontales
function hangPoint(L, a1, a2) {
  const p = L.C.clone().addScaledVector(L.D[L.h1], a1).addScaledVector(L.D[L.h2], a2);
  const dv = L.D[L.vert].y;
  return p.addScaledVector(L.D[L.vert], Math.abs(dv) > 0.2 ? Math.max(0, (L.hangY - p.y) / dv) : 0.3 * L.S);
}

function weaveWeb(L, feet, rnd, hi) {
  const { C, D, S } = L;
  const Mi = new THREE.Matrix3().set(D[0].x, D[1].x, D[2].x, D[0].y, D[1].y, D[2].y, D[0].z, D[1].z, D[2].z).invert();
  const W = (q) => C.clone().addScaledVector(D[0], q[0]).addScaledVector(D[1], q[1]).addScaledVector(D[2], q[2]);
  const Q = (p) => { const t = p.clone().sub(C).applyMatrix3(Mi); return [t.x, t.y, t.z]; };
  const ok = (q) => q[0] > -1e-4 && q[1] > -1e-4 && q[2] > -1e-4 && q[0] + q[1] + q[2] < 2.4 * S;
  const anchor = (k, lo = 0.03, top = 1.1) => {
    const q = [0, 0, 0];
    for (let i = 0; i < 3; i++) if (i !== k) q[i] = S * (lo + (top - lo) * Math.pow(rnd(), 1.35));
    return q;
  };
  const lines = [];
  const add = (a, b, fa = 0, fb = 0, br = 0.45 + 0.55 * rnd(), sag = true) => lines.push({ a, b, fa, fb, br, sag });
  // puntos: anclajes en las tres caras (más cerca de la esquina) y nudos en el aire;
  // la mitad de los nudos, a la altura de las arañas y cerca de ellas
  const pts = [];
  for (let i = 0; i < (hi ? 30 : 16); i++) pts.push({ p: W(anchor(i % 3, 0.02, 1)), fl: 0 });
  const nA = pts.length, hangs = feet.length ? [] : null;
  for (let i = 0; i < feet.length; i += 8) hangs.push(feet.slice(i, i + 8).reduce((m, f) => m.add(f), new THREE.Vector3()).divideScalar(Math.min(8, feet.length - i)));
  for (let tries = 0, made = 0; made < (hi ? 26 : 14) && tries < 600; tries++) {
    let q;
    if (hangs && made % 2) {
      const h = hangs[made % hangs.length], a = rnd() * TAU, d = 0.02 + 0.06 * rnd();
      q = Q(h.clone().add(new THREE.Vector3(Math.cos(a) * d, (rnd() - 0.3) * 0.035, Math.sin(a) * d)));
    } else q = [0, 1, 2].map(() => S * (0.04 + 0.9 * Math.pow(rnd(), 1.6)));
    if (!ok(q) || q[0] + q[1] + q[2] > 1.5 * S || Math.min(...q) < 0.01 * S) continue;
    pts.push({ p: W(q), fl: 0.6 });
    made++;
  }
  const linked = new Set();
  const link = (i, j, br) => {
    const key = i < j ? `${i}:${j}` : `${j}:${i}`;
    if (i === j || linked.has(key)) return false;
    linked.add(key);
    add(pts[i].p, pts[j].p, pts[i].fl, pts[j].fl, br, !(pts[i].foot || pts[j].foot));
    return true;
  };
  const nearest = (p, skip, maxD, test) => {
    const out = [];
    pts.forEach((o, j) => { if (j !== skip) { const d = o.p.distanceTo(p); if (d < maxD && (!test || test(o, d))) out.push([d, j]); } });
    return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  };
  // maraña: cada nudo, a dos o tres de sus vecinos más cercanos (hilos cortos)
  for (let i = nA; i < pts.length; i++) {
    const want = 2 + (rnd() < 0.5 ? 1 : 0);
    let got = 0;
    for (const j of nearest(pts[i].p, i, 0.6 * S)) if (got < want && rnd() < 0.8 && link(i, j)) got++;
  }
  // cada pie agarra un hilo que pasa por él: a un punto cercano y a otro del lado contrario
  for (const f of feet) {
    const fi = pts.push({ p: f.clone(), fl: 0.85, foot: true }) - 1;
    const near = nearest(f, fi, 0.5 * S, (o) => !o.foot);
    if (!near.length) continue;
    const a = near[Math.floor(rnd() * Math.min(2, near.length))];
    link(fi, a, 0.85);
    const da = _t.subVectors(pts[a].p, f).normalize().clone();
    const b = near.find((j) => j !== a && _t.subVectors(pts[j].p, f).normalize().dot(da) < -0.3);
    if (b !== undefined) link(fi, b, 0.85);
  }
  // unos pocos vientos largos de cara a cara
  for (let i = 0; i < (hi ? 7 : 4); i++) {
    const ka = Math.floor(rnd() * 3), kb = (ka + 1 + Math.floor(rnd() * 2)) % 3;
    add(W(anchor(ka, 0.05, 0.9)), W(anchor(kb, 0.05, 0.9)), 0, 0, 0.35 + 0.4 * rnd());
  }
  const snap = lines.map((l) => [l.a, l.b]); // los pies se posan en cualquier hilo cercano
  // hilos sueltos que cuelgan
  const ends = [];
  for (let i = 0; i < (hi ? 6 : 3); i++) {
    const st = lines[Math.floor(rnd() * lines.length)];
    if (!st) break;
    const p0 = st.a.clone().lerp(st.b, 0.15 + 0.7 * rnd()), len = 0.01 + 0.04 * rnd();
    let prev = p0, fp = 0.5;
    for (let j = 1; j <= 3; j++) {
      const p = p0.clone().add(new THREE.Vector3((rnd() - 0.5) * 0.004 * j, (-len * j) / 3, (rnd() - 0.5) * 0.004 * j));
      if (!ok(Q(p))) break;
      add(prev, p, fp, 0.5 + j / 6, 0.6 + 0.3 * rnd(), false);
      prev = p;
      fp = 0.5 + j / 6;
    }
    if (prev !== p0) ends.push(prev);
  }

  // tramos para LineSegments (subdivididos para que puedan vibrar)
  const pos = [], flex = [], bright = [], nSub = hi ? 3 : 2;
  const P = new THREE.Vector3();
  for (const st of lines) {
    const len = st.a.distanceTo(st.b), ns = len < 0.03 ? 1 : nSub;
    const sag = st.sag && rnd() < 0.35 ? 0.012 * len * rnd() : 0; // hilos viejos algo vencidos
    let x0 = st.a.x, y0 = st.a.y, z0 = st.a.z, f0 = st.fa;
    for (let k = 1; k <= ns; k++) {
      const t = k / ns;
      P.lerpVectors(st.a, st.b, t);
      if (k < ns) P.y -= sag * Math.sin(Math.PI * t);
      const fl = Math.min(1, Math.max(lerp(st.fa, st.fb, t), k < ns ? Math.sin(Math.PI * t) : 0));
      pos.push(x0, y0, z0, P.x, P.y, P.z);
      flex.push(f0, fl);
      bright.push(st.br, st.br);
      x0 = P.x; y0 = P.y; z0 = P.z; f0 = fl;
    }
  }

  // polvo: motitas en los hilos, pelusa en las puntas sueltas y, a veces, una presa vieja
  const dpos = [], dcol = [], dflex = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const tri = (p, size, fl, rgb) => {
    e1.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    e2.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(e1).normalize();
    const a0 = rnd() * TAU;
    for (let k = 0; k < 3; k++) {
      const a = a0 + (k * TAU) / 3 + (rnd() - 0.5) * 0.8, rr = size * (0.6 + 0.6 * rnd());
      dpos.push(p.x + (e1.x * Math.cos(a) + e2.x * Math.sin(a)) * rr, p.y + (e1.y * Math.cos(a) + e2.y * Math.sin(a)) * rr, p.z + (e1.z * Math.cos(a) + e2.z * Math.sin(a)) * rr);
      dcol.push(...rgb);
      dflex.push(fl);
    }
  };
  for (let i = 0; i < (hi ? 22 : 10) && lines.length; i++) {
    const st = lines[Math.floor(rnd() * lines.length)], t = 0.1 + 0.8 * rnd(), g = 0.75 + 0.4 * rnd();
    tri(P.lerpVectors(st.a, st.b, t).clone(), 0.00025 + 0.0007 * rnd(), Math.max(lerp(st.fa, st.fb, t), Math.sin(Math.PI * t)), [0.5 * g, 0.47 * g, 0.42 * g]);
  }
  for (const p of ends) for (let k = 0; k < 3; k++) tri(p, 0.0006 + 0.001 * rnd(), 1, [0.66, 0.64, 0.6]); // pelusa
  const knots = pts.filter((o) => o.fl === 0.6);
  if (knots.length && rnd() < 0.6) {
    const p = knots[Math.floor(rnd() * knots.length)].p;
    for (let k = 0; k < 5; k++) tri(p.clone().add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.0016)), 0.0012 + 0.0008 * rnd(), 0.6, [0.17, 0.14, 0.11]);
  }
  return { pos, flex, bright, dpos, dcol, dflex, snap, amp: 0, ph: 0, center: new THREE.Vector3(), index: 0, layout: L };
}

// ---------------------------------------------------------------------------
const _inv = new THREE.Matrix4();

export class Spiders {
  constructor({ parent, spots = [], getThreats = null, quality = 'high', onEvent = null } = {}) {
    this.getThreats = getThreats;
    this.onEvent = onEvent;
    this.hi = quality !== 'low';
    this.time = 0;
    this.spiders = [];
    this.webs = [];
    this._th = [];
    this._thPool = [];
    this.group = new THREE.Group();
    this.group.name = 'spiders';
    for (const spot of spots) {
      const rnd = mulberry32(hashSeed(String(spot.id ?? `spot${this.spiders.length}`)));
      if (spot.mode === 'web') this.addWeb(spot, rnd);
      else this.addPatch(spot, rnd);
    }
    this.build();
    parent?.add(this.group);
    this.update(0);
  }

  addPatch(spot, rnd) {
    const O = V3(spot.origin), n = V3(spot.normal).normalize(), u = V3(spot.u ?? [1, 0, 0]);
    u.addScaledVector(n, -u.dot(n)).normalize();
    const v = new THREE.Vector3().crossVectors(n, u);
    const hw = Math.max(0, (spot.w ?? 0.4) / 2 - SPIDER.margin), hh = Math.max(0, (spot.h ?? 0.4) / 2 - SPIDER.margin);
    const frame = new Frame(O, n, u, v, -hw, hw, -hh, hh), mates = [];
    for (let i = 0; i < (spot.count ?? 1); i++) {
      const sp = new Spider(this, spot, frame, mulberry32((rnd() * 4294967296) >>> 0), mates);
      let best = -1;
      for (let k = 0; k < 24; k++) { // sitio libre en el parche
        const x = lerp(-hw, hw, sp.rnd()), y = lerp(-hh, hh, sp.rnd());
        let clear = 1;
        for (const o of mates) clear = Math.min(clear, Math.hypot(x - o.x, y - o.y));
        if (clear > best) { best = clear; sp.x = x; sp.y = y; }
      }
      sp.tx = sp.x; sp.ty = sp.y;
      sp.place();
      mates.push(sp);
      this.spiders.push(sp);
    }
  }

  addWeb(spot, rnd) {
    if (this.webs.length >= MAX_WEBS) { console.warn('Spiders: demasiadas telarañas'); return; }
    const L = webLayout(spot), mates = [];
    const n = new THREE.Vector3(0, -1, 0); // cuelgan boca arriba: el dorso mira al suelo
    const u = L.D[L.h1].clone().setY(0);
    if (u.lengthSq() < 1e-6) u.set(1, 0, 0);
    u.normalize();
    const v = new THREE.Vector3().crossVectors(n, u);
    for (let i = 0; i < (spot.count ?? 1); i++) {
      const a1 = L.S * (0.4 + (i % 2) * 0.28 + 0.06 * (rnd() - 0.5)), a2 = L.S * (0.42 + (i >> 1) * 0.26 - (i % 2) * 0.12 + 0.06 * (rnd() - 0.5));
      const frame = new Frame(hangPoint(L, a1, a2), n, u, v, -0.012, 0.012, -0.012, 0.012);
      const sp = new Spider(this, spot, frame, mulberry32((rnd() * 4294967296) >>> 0), mates);
      sp.place();
      mates.push(sp);
      this.spiders.push(sp);
    }
    const web = weaveWeb(L, mates.flatMap((sp) => sp.legs.map((l) => l.foot)), rnd, this.hi);
    web.index = this.webs.length;
    for (const sp of mates) sp.webData = web;
    this.webs.push(web);
  }

  build() {
    const N = this.spiders.length;
    if (N) {
      const segGeo = segmentGeometry(this.hi ? 5 : 4);
      const aSeg = new Float32Array(N * SEGS * 4);
      segGeo.setAttribute('aSeg', new THREE.InstancedBufferAttribute(aSeg, 4));
      this.legMesh = new THREE.InstancedMesh(segGeo, legMaterial(), N * SEGS);
      this.legMesh.name = 'spiderLegs';
      const bodyGeo = bodyGeometry();
      this.abd = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
      this.abd.setUsage(THREE.DynamicDrawUsage);
      bodyGeo.setAttribute('aAbd', this.abd);
      this.tex = spiderAtlas();
      this.bodyMesh = new THREE.InstancedMesh(bodyGeo, bodyMaterial(this.tex), N);
      this.bodyMesh.name = 'spiderBodies';
      const col = new THREE.Color();
      this.spiders.forEach((sp, i) => {
        const tint = sp.initInstances(i, aSeg, this.legMesh, col);
        this.bodyMesh.setColorAt(i, col.setRGB(tint, tint, tint * 0.97));
      });
      for (const m of [this.legMesh, this.bodyMesh]) {
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.frustumCulled = false;
        m.castShadow = m.receiveShadow = false;
        this.group.add(m);
      }
    }
    if (this.webs.length) {
      const P = [], F = [], B = [], I = [], dP = [], dC = [], dF = [], dI = [];
      for (const w of this.webs) {
        for (let i = 0; i < w.pos.length; i++) P.push(w.pos[i]);
        for (let i = 0; i < w.flex.length; i++) { F.push(w.flex[i]); B.push(w.bright[i]); I.push(w.index); }
        for (let i = 0; i < w.dpos.length; i++) { dP.push(w.dpos[i]); dC.push(w.dcol[i]); }
        for (let i = 0; i < w.dflex.length; i++) { dF.push(w.dflex[i]); dI.push(w.index); }
        w.pos = w.flex = w.bright = w.dpos = w.dcol = w.dflex = null;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('aFlex', new THREE.Float32BufferAttribute(F, 1));
      g.setAttribute('aBright', new THREE.Float32BufferAttribute(B, 1));
      g.setAttribute('aWeb', new THREE.Float32BufferAttribute(I, 1));
      this.webMat = webMaterial();
      this.lines = new THREE.LineSegments(g, this.webMat);
      this.lines.name = 'spiderWebs';
      this.lines.frustumCulled = false;
      this.lines.renderOrder = 2;
      this.group.add(this.lines);
      if (dP.length) {
        const dg = new THREE.BufferGeometry();
        dg.setAttribute('position', new THREE.Float32BufferAttribute(dP, 3));
        dg.setAttribute('color', new THREE.Float32BufferAttribute(dC, 3));
        dg.setAttribute('aFlex', new THREE.Float32BufferAttribute(dF, 1));
        dg.setAttribute('aWeb', new THREE.Float32BufferAttribute(dI, 1));
        dg.computeVertexNormals();
        this.dust = new THREE.Mesh(dg, dustMaterial(this.webMat.uniforms));
        this.dust.name = 'webDust';
        this.dust.frustumCulled = false;
        this.dust.castShadow = this.dust.receiveShadow = false;
        this.group.add(this.dust);
      }
    }
  }

  readThreats() {
    const out = this._th;
    out.length = 0;
    const list = this.getThreats ? this.getThreats() : null;
    if (!list || !list.length) return out;
    this.group.updateWorldMatrix(true, false);
    _inv.copy(this.group.matrixWorld).invert();
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t || !t.pos) continue;
      const o = (this._thPool[i] ||= { pos: new THREE.Vector3(), r: 0 });
      o.pos.copy(t.pos).applyMatrix4(_inv);
      o.r = t.r ?? 0.15;
      out.push(o);
    }
    return out;
  }

  // focus (opcional, Vector3 en coordenadas del grupo): solo se mueven las arañas a
  // menos de focusRadius; las demás se quedan quietas donde estaban (no se ven)
  near(sp) {
    const F = this.focus, R = this.focusRadius ?? 4.5;
    return !F || sp.P.distanceToSquared(F) < R * R;
  }

  update(dt = 0) {
    dt = clamp(dt || 0, 0, 0.05);
    this.time += dt;
    const th = this.readThreats();
    for (const w of this.webs) w.amp = 0;
    for (const sp of this.spiders) if (this.near(sp)) sp.update(dt, th);
    if (this.legMesh) {
      const LA = this.legMesh.instanceMatrix.array, BA = this.bodyMesh.instanceMatrix.array, AA = this.abd.array;
      this.spiders.forEach((sp, i) => { if (this.near(sp)) sp.write(i, LA, BA, AA); });
      this.legMesh.instanceMatrix.needsUpdate = true;
      this.bodyMesh.instanceMatrix.needsUpdate = true;
      this.abd.needsUpdate = true;
    }
    if (this.webMat) {
      const U = this.webMat.uniforms;
      for (const w of this.webs) {
        U.uShake.value[w.index].set(w.center.x, w.center.y, w.center.z, w.amp);
        U.uPhase.value[w.index] = w.ph;
      }
    }
  }

  // triángulos y llamadas de dibujo (para el informe y el taller)
  stats() {
    const tri = (m) => (m ? (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 : 0);
    return {
      spiders: this.spiders.length,
      webs: this.webs.length,
      trianglesPerSpider: tri(this.legMesh) * SEGS + tri(this.bodyMesh),
      webSegments: this.lines ? this.lines.geometry.attributes.position.count / 2 : 0,
      dustTriangles: tri(this.dust),
      drawCalls: [this.legMesh, this.bodyMesh, this.lines, this.dust].filter(Boolean).length,
    };
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of [this.legMesh, this.bodyMesh, this.lines, this.dust]) {
      if (!m) continue;
      m.geometry.dispose();
      m.material.dispose();
      m.dispose?.();
    }
    this.tex?.dispose();
    this.spiders.length = 0;
    this.webs.length = 0;
  }
}
