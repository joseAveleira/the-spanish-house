// =============================================================================
// fx/particles.js — partículas de The Spanish House (three r186 · WebXR · Quest 3)
// -----------------------------------------------------------------------------
// Pools fijos (ninguna reserva de memoria por frame) y una llamada de dibujo
// por tipo; cada tipo se oculta solo mientras no tiene nada vivo. Todo va en
// coordenadas de mundo: cuelga ps.group de la escena o de un grupo sin
// transformar, y ANTES de renderer.compileAsync (así sus shaders se precompilan
// y la primera explosión no da tirón).
//
//   const ps = new ParticleSystem({ glowTexture: tex.glow });
//   dynRoot.add(ps.group);
//   ps.setSupports([{ x0, x1, z0, z1, y }]);            // tableros (el suelo y=0 va siempre)
//   ps.setBounds([{ ...L.ZAGUAN, y1: L.H_HALL }, { ...L.CORR, y1: L.H_HALL }, { ...L.BED, y1: L.H_BED }]);
//   // cada frame:
//   ps.setLights([lights.bulb, lights.candle, lights.lamp, playerLight]);
//   ps.setViewHeight(viewH);
//   ps.update(dt);
//
// API (ParticleSystem)
//   constructor({ glowTexture=null, maxDust=500, maxSparks=160, maxShards=48, maxFlakes=60 })
//   group               THREE.Group con todo (una llamada de dibujo por tipo).
//   setSupports(boxes)  [{x0,x1,z0,z1,y}] superficies horizontales donde se posan
//                       cristales, desconchones y chispas. El suelo y=0 siempre.
//   setBounds(boxes)    (opcional) [{x0,x1,z0,z1,y1?}] interior de las estancias.
//                       Cajas que se tocan forman un espacio continuo; lo que sale
//                       de todas rebota en las paredes y el techo (y1).
//   setLights(list)     hasta 4 luces { position (mundo), color, intensity (cd,
//                       como PointLight.intensity) } o PointLights tal cual (se usa
//                       su posición de mundo; visible=false cuenta como apagada).
//                       Iluminan polvo, desconchones y humo con caída 1/(d²+1/30),
//                       la misma de Dust (fx.js). Puede llamarse cada frame.
//   setViewHeight(px)   alto del viewport por ojo (≈1700 en XR), como Dust.uViewH.
//   dustFall({ position, radius=0.18, count=70, duration=2.5 })
//                       polvo fino que se suelta del techo durante `duration` s (casi
//                       todo al principio); cae a ~0,12 m/s con deriva browniana.
//                       Solo se ve donde le da la luz.
//   plasterFlakes({ position, count=6, onLand })
//                       desconchones de cal que caen aleteando y dando vueltas
//                       (~0,6 m/s) y se quedan en el suelo/tableros. onLand(pos).
//   sparks({ position, count=40, speed=2.5 })
//                       chispas incandescentes (estelas aditivas): gravedad, rozamiento,
//                       rebotan en el suelo y se enfrían.
//   glassShards({ position, count=24, speed=1.6, onLand })
//                       esquirlas de cristal (InstancedMesh) que rebotan, giran, patinan
//                       y se QUEDAN planas como escombro (al llenarse el pool se
//                       reciclan las más antiguas). onLand(pos, speed) solo en el primer
//                       impacto de cada esquirla con speed > 1,2 m/s (máx. 3 por frame).
//   flash({ position, color=0xffffff, size=1.2, duration=0.18 })
//                       destello aditivo (Sprites con glowTexture). Mientras dura,
//                       ps.flashLevel (0-1) y ps.flashPosition sirven para subir una luz.
//   smoke({ position, count=12, ember=true })
//                       hilo de humo gris de una mecha recién apagada: cinta que sube,
//                       se riza y se deshace. count ≈ cantidad (12 → 1,8 s de emisión).
//                       ember: brasa naranja en la mecha que se apaga.
//   bulbBurst({ position, onLand, color=0xfff1dc })
//                       receta: destello + chispas + cristales + hilillo de humo.
//   update(dt)          avanza la simulación (dt se limita a 0,05 s).
//   clear()             lo borra todo (también los escombros).   dispose()
//   stats()             recuento de partículas vivas (para depurar).
//   wind                Vector3 (m/s): corriente que arrastra polvo, desconchones y humo.
//   dustGain            brillo del polvo (0.008 por defecto).
//   ambient             Color: luz mínima de desconchones y humo.
// Los callbacks reciben un Vector3 reutilizado: cópialo si lo guardas.
// =============================================================================
import * as THREE from 'three';

// ----------------------------------------------------------------- constantes
const G = 9.8; // gravedad (m/s²)
const SOFT = 1 / 30; // núcleo suave de la caída de luz: 1/(d²+1/30) = 30/(1+30d²), como Dust
const MAX_DT = 0.05; // tope de paso (tirones)
const LAND_SPEED = 1.2; // m/s mínimos para avisar del primer impacto de un cristal
const LAND_CALLS = 3; // avisos de impacto máximos por frame
const SHARD_DOME = 0.07; // abombado de la esquirla (fracción de su tamaño)
const FLAKE_DOME = 0.04; // ligera curvatura del desconchón
const WISPS = 3; // hilos de humo simultáneos
const WISP_PTS = 48; // puntos por hilo
const WISP_RATE = 22; // puntos emitidos por segundo (WISP_PTS/WISP_RATE > WISP_LIFE)
const WISP_LIFE = 2.1; // vida de cada punto de humo (s)
const FLY = 1, SLIDE = 2, REST = 3; // estados de esquirlas y desconchones

const noop = () => {};
// Azar propio (xorshift32, estado en un Uint32Array): Math.random reserva
// memoria al rellenar su caché y aquí se llama miles de veces por frame.
const _rs = new Uint32Array([(Math.random() * 0xffffffff) >>> 0 || 0x9e3779b9]);
function rand01() {
  let x = _rs[0];
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  _rs[0] = x;
  return (x >>> 0) / 4294967296;
}
const rnd = (a, b) => a + rand01() * (b - a);
const noise = () => (rand01() - 0.5) * 3.464; // ruido uniforme de varianza 1
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// temporales compartidos (nada de `new` en los bucles)
const _hit = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _m = new THREE.Matrix4(), _c = new THREE.Color();

// cuaternión aleatorio uniforme (Shoemake) escrito en q[o..o+3]
function randomQuat(q, o) {
  const u1 = rand01(), u2 = rand01() * 6.2832, u3 = rand01() * 6.2832;
  const a = Math.sqrt(1 - u1), b = Math.sqrt(u1);
  q[o] = a * Math.sin(u2); q[o + 1] = a * Math.cos(u2); q[o + 2] = b * Math.sin(u3); q[o + 3] = b * Math.cos(u3);
}

// vector de módulo `len` en dirección aleatoria, escrito en v[j..j+2]
function randomDir(v, j, len) {
  const u = rand01() * 2 - 1, f = rand01() * 6.2832, r = Math.sqrt(1 - u * u) * len;
  v[j] = r * Math.cos(f); v[j + 1] = u * len; v[j + 2] = r * Math.sin(f);
}

// Las funciones de los bucles calientes trabajan sobre arrays y solo reciben
// arrays, índices y valores ya empaquetados (dt): un double recién calculado
// que se pasa a una función no inlinada genera basura en V8.

// integra la velocidad angular (mundo) w[i] sobre el cuaternión q[i]: q = dq·q
function spin(q, w, i, dt) {
  const j = i * 3, o = i * 4, wx = w[j], wy = w[j + 1], wz = w[j + 2];
  const ww = Math.sqrt(wx * wx + wy * wy + wz * wz);
  if (ww < 1e-4) return;
  const h = ww * dt * 0.5, s = Math.sin(h) / ww;
  const ax = wx * s, ay = wy * s, az = wz * s, aw = Math.cos(h);
  const bx = q[o], by = q[o + 1], bz = q[o + 2], bw = q[o + 3];
  const x = ax * bw + aw * bx + ay * bz - az * by;
  const y = ay * bw + aw * by + az * bx - ax * bz;
  const z = az * bw + aw * bz + ax * by - ay * bx;
  const r = aw * bw - ax * bx - ay * by - az * bz;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + r * r);
  q[o] = x * l; q[o + 1] = y * l; q[o + 2] = z * l; q[o + 3] = r * l;
}

// matriz de instancia i = T(pos) · R(q) · S(scl), escrita directamente
function writeMatrix(mesh, pos, q, scl, i) {
  const te = mesh.instanceMatrix.array, m = i * 16, j = i * 3, o = i * 4;
  const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3];
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const sx = scl[j], sy = scl[j + 1], sz = scl[j + 2];
  te[m] = (1 - (yy + zz)) * sx; te[m + 1] = (xy + wz) * sx; te[m + 2] = (xz - wy) * sx; te[m + 3] = 0;
  te[m + 4] = (xy - wz) * sy; te[m + 5] = (1 - (xx + zz)) * sy; te[m + 6] = (yz + wx) * sy; te[m + 7] = 0;
  te[m + 8] = (xz + wy) * sz; te[m + 9] = (yz - wx) * sz; te[m + 10] = (1 - (xx + yy)) * sz; te[m + 11] = 0;
  te[m + 12] = pos[j]; te[m + 13] = pos[j + 1]; te[m + 14] = pos[j + 2]; te[m + 15] = 1;
}

// acerca q[i] a t[i] (nlerp exponencial, ~14/s); devuelve 1 si ya casi coinciden (<0,02 rad)
function turnToward(q, t, i, dt) {
  const o = i * 4, k = 1 - Math.exp(-14 * dt);
  let d = q[o] * t[o] + q[o + 1] * t[o + 1] + q[o + 2] * t[o + 2] + q[o + 3] * t[o + 3];
  const sg = d < 0 ? -1 : 1;
  let x = q[o] + (sg * t[o] - q[o]) * k, y = q[o + 1] + (sg * t[o + 1] - q[o + 1]) * k;
  let z = q[o + 2] + (sg * t[o + 2] - q[o + 2]) * k, w = q[o + 3] + (sg * t[o + 3] - q[o + 3]) * k;
  const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
  x *= l; y *= l; z *= l; w *= l;
  q[o] = x; q[o + 1] = y; q[o + 2] = z; q[o + 3] = w;
  d = x * t[o] + y * t[o + 1] + z * t[o + 2] + w * t[o + 3];
  return d > 0.99995 || d < -0.99995 ? 1 : 0;
}

// ajustes comunes de los objetos de partículas
function prep(o, name, order) {
  o.name = name;
  o.frustumCulled = false;
  o.renderOrder = order;
  o.visible = false;
  o.raycast = noop; // no se pueden señalar ni bloquean rayos
  o.userData.dynamic = true;
  return o;
}

// ------------------------------------------------------------------ GLSL común
const LIGHTS_GLSL = /* glsl */ `
uniform vec3 uLPos[4];
uniform vec3 uLCol[4];
// luz que llega a p desde las 4 luces (caída 1/(d²+1/30), como Dust)
vec3 lightsAt(vec3 p) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 d = uLPos[i] - p;
    c += uLCol[i] / (dot(d, d) + ${SOFT.toFixed(5)});
  }
  return c;
}
// lo mismo para una lámina fina, difusa por las dos caras
vec3 lightsSheet(vec3 p, vec3 n) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 d = uLPos[i] - p;
    float r2 = dot(d, d);
    float ndl = abs(dot(n, d)) * inversesqrt(r2 + 1e-6);
    c += uLCol[i] * ((0.25 + 0.75 * ndl) / (r2 + ${SOFT.toFixed(5)}));
  }
  return c;
}`;

// niebla de la escena por vértice (su color es casi negro: basta con atenuar)
const FOG_GLSL = /* glsl */ `
#ifdef USE_FOG
uniform float fogDensity;
uniform float fogNear;
uniform float fogFar;
#endif
float fogKeep(float z) {
#if defined(USE_FOG) && defined(FOG_EXP2)
  return exp(-fogDensity * fogDensity * z * z);
#elif defined(USE_FOG)
  return 1.0 - smoothstep(fogNear, fogFar, z);
#else
  return 1.0;
#endif
}`;

const PX_GLSL = /* glsl */ `
uniform float uViewH;
// píxeles por metro a la profundidad z con la proyección de este ojo
float pxPerM(float z) { return uViewH * 0.5 * projectionMatrix[1][1] / max(z, 0.05); }`;

const OUT_GLSL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`;

function fxMaterial(uniforms, vertexShader, fragmentShader, opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...uniforms },
    vertexShader,
    fragmentShader,
    fog: true,
    transparent: true,
    depthWrite: false,
    ...opts,
  });
}

// Halo de repuesto si no llega glowTexture: degradado radial (1-r)³
function makeGlow() {
  const S = 64, d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = ((x + 0.5) / S) * 2 - 1, dy = ((y + 0.5) / S) * 2 - 1;
      const a = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
      const i = (y * S + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.round(255 * a * a * a);
    }
  }
  const t = new THREE.DataTexture(d, S, S);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- superficies
// Suelo (y=0), tableros donde se posan las cosas y, si se dan, estancias
// (cajas) cuyas paredes y techo contienen las partículas.
class Surfaces {
  constructor() {
    this.ns = 0;
    this.sb = new Float64Array(0); // x0,x1,z0,z1 de cada apoyo
    this.sy = new Float64Array(0); // altura de cada apoyo
    this.rooms = [];
    this.top = 0.05; // por encima de esta altura no hay nada contra lo que caer
  }

  setSupports(list) {
    const s = list || [];
    this.ns = s.length;
    this.sb = new Float64Array(s.length * 4);
    this.sy = new Float64Array(s.length);
    let top = 0;
    for (let k = 0; k < s.length; k++) {
      const b = s[k], o = k * 4;
      this.sb[o] = Math.min(b.x0, b.x1); this.sb[o + 1] = Math.max(b.x0, b.x1);
      this.sb[o + 2] = Math.min(b.z0, b.z1); this.sb[o + 3] = Math.max(b.z0, b.z1);
      this.sy[k] = b.y;
      top = Math.max(top, b.y);
    }
    this.top = top + 0.05;
  }

  setRooms(list) {
    this.rooms = (list || []).map((b) => ({
      x0: Math.min(b.x0, b.x1), x1: Math.max(b.x0, b.x1), z0: Math.min(b.z0, b.z1), z1: Math.max(b.z0, b.z1),
      y1: b.y1 ?? Infinity,
    }));
  }

  // Índice del apoyo más alto bajo la partícula j (arrays p, v de paso 3) que no
  // quede por encima de donde estaba antes de este paso (y - vy·dt), o -1 si es el
  // suelo; la altura se lee de sy[k]. Devuelve un entero a propósito: un double
  // devuelto por una función no inlinada se empaqueta (basura por frame).
  support(p, v, j, dt) {
    const x = p[j], z = p[j + 2], yTop = p[j + 1] - v[j + 1] * dt;
    let best = -1, g = 0;
    const sb = this.sb, sy = this.sy;
    for (let k = 0; k < this.ns; k++) {
      const y = sy[k], o = k * 4;
      if (y > g && y <= yTop + 1e-3 && x >= sb[o] && x <= sb[o + 1] && z >= sb[o + 2] && z <= sb[o + 3]) {
        g = y;
        best = k;
      }
    }
    return best;
  }

  room(x, z) {
    const r = this.rooms;
    for (let k = 0; k < r.length; k++) {
      const b = r[k];
      if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return k;
    }
    return -1;
  }

  // Mantiene la partícula j (arrays p, v de paso 3) dentro de su estancia r: si
  // pasa a otra caja contigua cambia de estancia; si sale de todas rebota contra
  // las paredes de la suya (restitución e, margen m). Devuelve la estancia.
  confine(r, p, v, j, e, m) {
    if (r < 0) return r;
    let b = this.rooms[r];
    const x = p[j], z = p[j + 2];
    if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) {
      const r2 = this.room(x, z);
      if (r2 >= 0) {
        r = r2;
        b = this.rooms[r2];
      } else {
        if (x < b.x0) { p[j] = b.x0 + m; if (v[j] < 0) v[j] *= -e; }
        else if (x > b.x1) { p[j] = b.x1 - m; if (v[j] > 0) v[j] *= -e; }
        if (z < b.z0) { p[j + 2] = b.z0 + m; if (v[j + 2] < 0) v[j + 2] *= -e; }
        else if (z > b.z1) { p[j + 2] = b.z1 - m; if (v[j + 2] > 0) v[j + 2] *= -e; }
      }
    }
    if (p[j + 1] > b.y1 - m) { p[j + 1] = b.y1 - m; if (v[j + 1] > 0) v[j + 1] *= -e; }
    return r;
  }
}

// --------------------------------------------------------------- pool compacto
// Estructura de arrays con borrado por intercambio: los vivos ocupan [0, n).
class Pool {
  constructor(max, layout) {
    this.max = max;
    this.n = 0;
    this.fields = [];
    for (const key in layout) {
      const [Type, stride] = layout[key];
      const arr = new Type(max * stride);
      this[key] = arr;
      this.fields.push(arr, stride);
    }
  }

  alloc() { return this.n < this.max ? this.n++ : -1; }

  // quita i copiando encima el último (el orden da igual en aditivo)
  remove(i) {
    const last = --this.n;
    if (i === last) return;
    const f = this.fields;
    for (let k = 0; k < f.length; k += 2) {
      const a = f[k], s = f[k + 1];
      for (let c = 0; c < s; c++) a[i * s + c] = a[last * s + c];
    }
  }
}

// =============================================================================
// Polvo fino del techo: puntos aditivos teñidos por las luces (a oscuras no se
// ve). Un 20 % son velos grandes y tenues que dan cuerpo a la nube.
// =============================================================================
const DUST_VS = /* glsl */ `
attribute vec2 aData;   // tamaño (m), alfa
uniform float uGain;
varying vec3 vCol;
${LIGHTS_GLSL}
${FOG_GLSL}
${PX_GLSL}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vec4 mvPosition = viewMatrix * wp;
  float z = -mvPosition.z;
  float px = aData.x * pxPerM(z);
  float a = aData.y * min(1.0, px * px * 0.444);   // bajo 1,5 px se conserva la energía
  vCol = lightsAt(wp.xyz) * (uGain * a * fogKeep(z));
  gl_PointSize = max(px, 1.5);
  gl_Position = aData.y > 0.0 ? projectionMatrix * mvPosition : vec4(0.0, 0.0, 2.0, 1.0);
}`;

const DUST_FS = /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float f = max(0.0, 1.0 - 4.0 * dot(c, c));
  gl_FragColor = vec4(vCol * (f * f), 1.0);
  ${OUT_GLSL}
}`;

class DustFx {
  constructor(max, U) {
    const F = Float32Array;
    this.p = new Pool(max, {
      pos: [F, 3], dat: [F, 2], vel: [F, 3], age: [F, 1], life: [F, 1], vt: [F, 1], a0: [F, 1], room: [Int8Array, 1],
    });
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.p.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aDat = new THREE.BufferAttribute(this.p.dat, 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos);
    g.setAttribute('aData', this.aDat);
    g.setDrawRange(0, 0);
    this.uGain = { value: 0.008 };
    const mat = fxMaterial({ uLPos: U.uLPos, uLCol: U.uLCol, uViewH: U.uViewH, uGain: this.uGain }, DUST_VS, DUST_FS, {
      blending: THREE.AdditiveBlending,
    });
    this.mesh = prep(new THREE.Points(g, mat), 'fxDust', 8);
    this.mesh.matrixAutoUpdate = false;
  }

  spawn(c, radius, count, duration, env) {
    const P = this.p;
    let made = 0;
    for (let k = 0; k < count; k++) {
      const i = P.alloc();
      if (i < 0) break;
      const j = i * 3, a = rand01() * 6.2832, r = radius * Math.sqrt(rand01());
      const ca = Math.cos(a), sa = Math.sin(a);
      P.pos[j] = c.x + ca * r; P.pos[j + 1] = c.y - rnd(0.004, 0.03); P.pos[j + 2] = c.z + sa * r;
      const haze = rand01() < 0.2;
      P.dat[i * 2] = haze ? rnd(0.02, 0.05) : rnd(0.0012, 0.0035);
      P.dat[i * 2 + 1] = 0;
      P.a0[i] = haze ? rnd(0.04, 0.09) : rnd(0.5, 1);
      P.vt[i] = haze ? rnd(0.04, 0.08) : rnd(0.07, 0.19); // media ≈ 0,12 m/s
      P.age[i] = -Math.max(0, duration) * Math.pow(rand01(), 2.2); // salida escalonada, casi todo al principio
      P.life[i] = rnd(3.5, 6.5);
      const out = rnd(0, 0.07); // soplo inicial hacia abajo y algo hacia fuera
      P.vel[j] = ca * out; P.vel[j + 1] = -rnd(0.03, 0.4); P.vel[j + 2] = sa * out;
      P.room[i] = env.room(P.pos[j], P.pos[j + 2]);
      made++;
    }
    return made;
  }

  update(dt, t, env, wind) {
    const P = this.p;
    if (P.n === 0) { this.mesh.visible = false; return; }
    const { pos, vel, dat, age, life, vt, a0, room } = P;
    const k = Math.min(1, 1.4 * dt), sq = Math.sqrt(dt);
    // corriente lenta común: el velo se mece entero
    const ax = wind.x + 0.012 * Math.sin(t * 0.37), az = wind.z + 0.01 * Math.sin(t * 0.29 + 1.7);
    for (let i = 0; i < P.n;) {
      const ag = age[i] + dt;
      if (ag >= life[i]) { P.remove(i); continue; }
      age[i] = ag;
      if (ag < 0) { dat[i * 2 + 1] = 0; i++; continue; } // aún pegado al techo
      const j = i * 3;
      // Ornstein-Uhlenbeck: tiende a la caída terminal + aire, con ruido browniano
      vel[j] += (ax - vel[j]) * k + noise() * 0.05 * sq;
      vel[j + 1] += (wind.y - vt[i] - vel[j + 1]) * k + noise() * 0.025 * sq;
      vel[j + 2] += (az - vel[j + 2]) * k + noise() * 0.05 * sq;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      if (pos[j + 1] < env.top) {
        const ks = env.support(pos, vel, j, dt);
        const gy = (ks < 0 ? 0 : env.sy[ks]) + 0.002;
        if (pos[j + 1] < gy) { // se posa y se apaga enseguida
          pos[j + 1] = gy;
          vel[j] = vel[j + 1] = vel[j + 2] = 0;
          if (life[i] > ag + 0.6) life[i] = ag + 0.6;
        }
      }
      room[i] = env.confine(room[i], pos, vel, j, 0, 0.004);
      dat[i * 2 + 1] = a0[i] * Math.min(1, ag * 2.5) * Math.min(1, (life[i] - ag) * 0.66);
      i++;
    }
    this.mesh.geometry.setDrawRange(0, P.n);
    this.aPos.needsUpdate = true;
    this.aDat.needsUpdate = true;
    this.mesh.visible = P.n > 0;
  }
}

// =============================================================================
// Chispas: estelas aditivas orientadas a la velocidad (desenfoque de
// movimiento) con color de incandescencia que se enfría; rebotan en el suelo y
// se quedan un instante brillando. Una brasa quieta usa el mismo pool.
// =============================================================================
const SPARK_VS = /* glsl */ `
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec3 iData;   // ancho (m), calor (0-1), estela (s)
varying vec3 vCol;
varying vec3 vUv;       // x: través (-1..1), y: a lo largo (0 cabeza, 1 cola), z: fracción del remate
${FOG_GLSL}
${PX_GLSL}
// incandescencia: rojo oscuro -> naranja -> blanco amarillento; el brillo sube muy deprisa
vec3 glowOf(float h) {
  vec3 c = mix(vec3(0.5, 0.05, 0.01), vec3(1.0, 0.36, 0.05), clamp(h * 2.0, 0.0, 1.0));
  c = mix(c, vec3(1.0, 0.86, 0.62), clamp(h * 2.0 - 1.0, 0.0, 1.0));
  return c * (0.3 + 7.0 * h * h * h) * smoothstep(0.0, 0.08, h);
}
void main() {
  vec3 head = (modelViewMatrix * vec4(iPos, 1.0)).xyz;
  vec3 vd = normalize(head);
  vec3 axis = mat3(modelViewMatrix) * iVel * iData.z;   // de la cola a la cabeza
  vec3 ap = axis - vd * dot(axis, vd);                   // estela vista en el plano de imagen
  float len = length(ap);
  vec3 up = abs(vd.y) < 0.99 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 dir = len > 1e-6 ? ap / len : normalize(up - vd * dot(up, vd));
  vec3 side = normalize(cross(dir, vd));
  float z = max(0.05, -head.z);
  float w = max(iData.x, 1.4 / pxPerM(z));               // nunca más fina de ~1,4 px
  float hw = 0.5 * w;
  vec3 p = mix(head + dir * hw, head - axis - dir * hw, position.y) + side * (position.x * hw);
  vUv = vec3(position.x, position.y, hw / (len + w));
  vCol = glowOf(iData.y) * (iData.x / w) * fogKeep(z);  // si se ensancha, más tenue
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`;

const SPARK_FS = /* glsl */ `
varying vec3 vCol;
varying vec3 vUv;
void main() {
  float across = 1.0 - vUv.x * vUv.x;
  float along = smoothstep(0.0, vUv.z, vUv.y) * (1.0 - smoothstep(1.0 - vUv.z, 1.0, vUv.y));
  gl_FragColor = vec4(vCol * (across * across * along * (1.0 - 0.55 * vUv.y)), 1.0);
  ${OUT_GLSL}
}`;

class SparkFx {
  constructor(max, U) {
    const F = Float32Array;
    this.p = new Pool(max, {
      pos: [F, 3], vel: [F, 3], dat: [F, 3], age: [F, 1], life: [F, 1], h0: [F, 1], grav: [F, 1], drag: [F, 1],
      rest: [Uint8Array, 1], room: [Int8Array, 1],
    });
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    g.setIndex([0, 2, 1, 2, 3, 1]);
    this.attrs = [];
    for (const [name, arr] of [['iPos', this.p.pos], ['iVel', this.p.vel], ['iData', this.p.dat]]) {
      const a = new THREE.InstancedBufferAttribute(arr, 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
      this.attrs.push(a);
    }
    g.instanceCount = 0;
    const mat = fxMaterial({ uViewH: U.uViewH }, SPARK_VS, SPARK_FS, {
      blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    this.mesh = prep(new THREE.Mesh(g, mat), 'fxSparks', 11);
    this.mesh.matrixAutoUpdate = false;
  }

  spawn(c, count, speed, env) {
    const P = this.p;
    let made = 0;
    for (let k = 0; k < count; k++) {
      const i = P.alloc();
      if (i < 0) break;
      const j = i * 3;
      // dirección uniforme en la esfera, algo sesgada hacia abajo
      const u = rand01() * 2 - 1, f = rand01() * 6.2832, r = Math.sqrt(1 - u * u);
      const dx = r * Math.cos(f), dy = u * 0.85 - 0.3, dz = r * Math.sin(f);
      const inv = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const off = rnd(0.005, 0.025) * inv, s = speed * (0.3 + 0.95 * Math.pow(rand01(), 0.6)) * inv;
      P.pos[j] = c.x + dx * off; P.pos[j + 1] = c.y + dy * off; P.pos[j + 2] = c.z + dz * off;
      P.vel[j] = dx * s; P.vel[j + 1] = dy * s; P.vel[j + 2] = dz * s;
      P.dat[j] = rnd(0.0008, 0.002); P.dat[j + 1] = 1; P.dat[j + 2] = 0.026;
      P.age[i] = 0;
      P.life[i] = rand01() < 0.15 ? rnd(0.9, 1.5) : rnd(0.25, 0.8);
      P.h0[i] = rnd(0.7, 1);
      P.grav[i] = 1;
      P.drag[i] = rnd(0.8, 1.6);
      P.rest[i] = 0;
      P.room[i] = env.room(P.pos[j], P.pos[j + 2]);
      made++;
    }
    return made;
  }

  // brasa quieta (mecha, filamento) que se va apagando
  ember(c, life = 1.6, heat = 0.75) {
    const P = this.p, i = P.alloc();
    if (i < 0) return;
    const j = i * 3;
    P.pos[j] = c.x; P.pos[j + 1] = c.y; P.pos[j + 2] = c.z;
    P.vel[j] = P.vel[j + 1] = P.vel[j + 2] = 0;
    P.dat[j] = 0.0028; P.dat[j + 1] = heat; P.dat[j + 2] = 0;
    P.age[i] = 0; P.life[i] = life; P.h0[i] = heat;
    P.grav[i] = 0; P.drag[i] = 0; P.rest[i] = 1; P.room[i] = -1;
  }

  update(dt, env) {
    const P = this.p;
    if (P.n === 0) { this.mesh.visible = false; return; }
    const { pos, vel, dat, age, life, h0, grav, drag, rest, room } = P;
    for (let i = 0; i < P.n;) {
      const ag = age[i] + dt, t = ag / life[i];
      if (t >= 1) { P.remove(i); continue; }
      age[i] = ag;
      const j = i * 3;
      if (rest[i] === 0) {
        vel[j + 1] -= G * grav[i] * dt;
        const sp = Math.sqrt(vel[j] * vel[j] + vel[j + 1] * vel[j + 1] + vel[j + 2] * vel[j + 2]);
        const f = 1 / (1 + (drag[i] + 0.35 * sp) * dt); // rozamiento lineal + cuadrático
        vel[j] *= f; vel[j + 1] *= f; vel[j + 2] *= f;
        pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
        if (pos[j + 1] < env.top) {
          const ks = env.support(pos, vel, j, dt);
          const gy = (ks < 0 ? 0 : env.sy[ks]) + 0.001;
          if (pos[j + 1] < gy) {
            pos[j + 1] = gy;
            if (vel[j + 1] < -0.5) { // rebote seco; el contacto la enfría
              vel[j + 1] *= -0.3; vel[j] *= 0.5; vel[j + 2] *= 0.5; h0[i] *= 0.85;
            } else { vel[j + 1] = 0; rest[i] = 1; }
          }
        }
        room[i] = env.confine(room[i], pos, vel, j, 0.35, 0.002);
      } else if (grav[i] > 0) { // en el suelo: patina y se para
        const f = Math.exp(-7 * dt);
        vel[j] *= f; vel[j + 2] *= f; vel[j + 1] = 0;
        pos[j] += vel[j] * dt; pos[j + 2] += vel[j + 2] * dt;
        room[i] = env.confine(room[i], pos, vel, j, 0.2, 0.002);
      }
      dat[j + 1] = h0[i] * Math.pow(1 - t, 1.4) * (0.92 + 0.08 * Math.sin(ag * 47 + i));
      i++;
    }
    this.mesh.geometry.instanceCount = P.n;
    for (let k = 0; k < 3; k++) this.attrs[k].needsUpdate = true;
    this.mesh.visible = P.n > 0;
  }
}

// =============================================================================
// Esquirlas de cristal: InstancedMesh con material estándar casi transparente
// cuyos reflejos NO se atenúan con la opacidad (alfa premultiplicado a mano),
// así destellan como vidrio. Rebotan, giran, patinan y se quedan planas.
// =============================================================================
function shardGeometry() {
  // triángulo irregular algo abombado (vidrio curvo de bombilla); plano XY, cúpula hacia +Z
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([
    0.02, 0, SHARD_DOME, 0, 0.62, 0, -0.52, -0.3, 0, 0.56, -0.33, 0,
  ], 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 1]);
  g.computeVertexNormals();
  return g;
}

function glassMaterial() {
  const m = new THREE.MeshStandardMaterial({
    name: 'fxGlass', color: 0xdfe9e4, roughness: 0.04, metalness: 0, envMapIntensity: 2.0,
    transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  // el cuerpo se transparenta, el reflejo no
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      'gl_FragColor = vec4( totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance, diffuseColor.a );',
    );
  };
  return m;
}

class ShardFx {
  constructor(max) {
    this.max = max;
    this.used = 0; // ranuras en uso (crece hasta max y se recicla en anillo)
    this.next = 0;
    const F = Float32Array;
    this.pos = new F(max * 3); this.vel = new F(max * 3); this.w = new F(max * 3); this.scl = new F(max * 3);
    this.q = new F(max * 4); this.tq = new F(max * 4);
    this.kq = new F(max); // rozamiento cuadrático (g / vt²)
    this.ry = new F(max); // altura de reposo sobre la superficie
    this.st = new Uint8Array(max); this.hit = new Uint8Array(max); this.room = new Int8Array(max);
    this.cb = new Array(max).fill(null);
    this.mesh = prep(new THREE.InstancedMesh(shardGeometry(), glassMaterial(), max), 'fxShards', 5);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.count = 0;
    this.mesh.matrixAutoUpdate = false;
  }

  reset() {
    this.used = this.next = 0;
    this.st.fill(0);
    this.cb.fill(null);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  // o = { dir, bias, spanU, spanV }: hacia dónde salen más (dir, 0..1) y de qué superficie
  // (rectángulo de semiejes spanU, spanV alrededor de c: un cristal entero)
  spawn(c, count, speed, onLand, env, o = null) {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (i + 1) % this.max;
      if (this.used < this.max) this.used++;
      const j = i * 3;
      // sale de la superficie de la ampolla (r≈3 cm) en dirección radial
      randomDir(this.vel, j, 1);
      let dx = this.vel[j], dy = this.vel[j + 1], dz = this.vel[j + 2];
      if (o?.dir) {
        const b = (o.bias ?? 0.6) * 2.2;
        dx += o.dir.x * b; dy += o.dir.y * b; dz += o.dir.z * b;
        const l = Math.hypot(dx, dy, dz) || 1;
        dx /= l; dy /= l; dz /= l;
      }
      const off = rnd(0.012, 0.03), v = speed * rnd(0.35, 1.05);
      let cx = c.x, cy = c.y, cz = c.z;
      if (o?.spanU) {
        const a = rnd(-1, 1), bb = rnd(-1, 1), U = o.spanU, V = o.spanV;
        cx += U.x * a + V.x * bb; cy += U.y * a + V.y * bb; cz += U.z * a + V.z * bb;
      }
      this.pos[j] = cx + dx * off; this.pos[j + 1] = cy + dy * off; this.pos[j + 2] = cz + dz * off;
      this.vel[j] = dx * v; this.vel[j + 1] = dy * v - rnd(0, 0.3); this.vel[j + 2] = dz * v;
      randomQuat(this.q, i * 4);
      randomDir(this.w, j, rnd(8, 35));
      // muchas pequeñas y pocas grandes (4 mm - 2,2 cm)
      const sz = 0.004 + 0.018 * Math.pow(rand01(), 2.4);
      this.scl[j] = sz * rnd(0.7, 1.35); this.scl[j + 1] = sz * rnd(0.55, 1.15); this.scl[j + 2] = sz;
      const vt = rnd(3.4, 5.2); // velocidad terminal de una lámina de vidrio fino
      this.kq[i] = G / (vt * vt);
      this.st[i] = FLY;
      this.hit[i] = 0;
      this.cb[i] = onLand || null;
      this.room[i] = env.room(this.pos[j], this.pos[j + 2]);
      writeMatrix(this.mesh, this.pos, this.q, this.scl, i);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
  }

  // orientación final: plana (cara cóncava arriba o abajo) con leve inclinación
  flatTarget(i) {
    const o = i * 4, q = this.q, t = this.tq;
    const x = q[o], y = q[o + 1], z = q[o + 2], w = q[o + 3];
    // normal actual (eje +Z local) y lado hacia el que queda
    const nx = 2 * (x * z + w * y), ny = 2 * (y * z - w * x), nz = 1 - 2 * (x * x + y * y);
    const s = ny >= 0 ? 1 : -1;
    // giro mínimo n -> (0,s,0): (n × u, 1 + n·u) normalizado
    let rx = -nz * s, rz = nx * s, rw = 1 + ny * s;
    const rl = 1 / Math.sqrt(rx * rx + rz * rz + rw * rw);
    rx *= rl; rz *= rl; rw *= rl;
    // leve inclinación aleatoria (apoyada en su curvatura) sobre un eje horizontal
    const a = rand01() * 6.2832, h = rnd(0, 0.035), sh = Math.sin(h);
    const dx = Math.cos(a) * sh, dz = Math.sin(a) * sh, dw = Math.cos(h);
    // c = d·r (ambos sin componente y)
    const cx = dw * rx + dx * rw, cy = dz * rx - dx * rz, cz = dw * rz + dz * rw, cw = dw * rw - dx * rx - dz * rz;
    // objetivo = c·q
    t[o] = cx * w + cw * x + cy * z - cz * y;
    t[o + 1] = cy * w + cw * y + cz * x - cx * z;
    t[o + 2] = cz * w + cw * z + cx * y - cy * x;
    t[o + 3] = cw * w - cx * x - cy * y - cz * z;
    // cúpula arriba: apoya el borde; cúpula abajo: apoya la cúpula
    this.ry[i] = 0.0005 + (s > 0 ? 0 : SHARD_DOME * this.scl[i * 3 + 2]);
  }

  update(dt, env) {
    if (this.used === 0) return;
    const p = this.pos, v = this.vel, w = this.w;
    let moved = false, calls = 0;
    for (let i = 0; i < this.used; i++) {
      const st = this.st[i];
      if (st !== FLY && st !== SLIDE) continue;
      moved = true;
      const j = i * 3, sz = this.scl[j + 2];
      let landed = null, landSpeed = 0;
      if (st === FLY) {
        v[j + 1] -= G * dt;
        const sp = Math.sqrt(v[j] * v[j] + v[j + 1] * v[j + 1] + v[j + 2] * v[j + 2]);
        const f = 1 / (1 + this.kq[i] * sp * dt);
        v[j] *= f; v[j + 1] *= f; v[j + 2] *= f;
        p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
        spin(this.q, w, i, dt);
        const damp = 1 - 0.4 * dt;
        w[j] *= damp; w[j + 1] *= damp; w[j + 2] *= damp;
        if (p[j + 1] < env.top + sz) {
          const ks = env.support(p, v, j, dt);
          const gy = ks < 0 ? 0 : env.sy[ks];
          if (p[j + 1] < gy + sz * 0.3) {
            p[j + 1] = gy + sz * 0.3;
            if (!this.hit[i]) { // primer impacto: aviso (para el tintineo)
              this.hit[i] = 1;
              if (this.cb[i] && sp > LAND_SPEED && calls < LAND_CALLS) {
                calls++;
                landed = this.cb[i];
                landSpeed = sp;
                _hit.set(p[j], gy, p[j + 2]);
              }
            }
            v[j + 1] *= -rnd(0.15, 0.4);
            v[j] *= 0.6; v[j + 2] *= 0.6;
            const kick = Math.min(25, sp * 6); // el golpe cambia el giro
            w[j] = w[j] * 0.4 + noise() * kick; w[j + 1] = w[j + 1] * 0.4 + noise() * kick; w[j + 2] = w[j + 2] * 0.4 + noise() * kick;
            if (v[j + 1] < 0.3) { v[j + 1] = 0; this.st[i] = SLIDE; this.flatTarget(i); }
          }
        }
        this.room[i] = env.confine(this.room[i], p, v, j, 0.35, 0.006);
      } else { // patina con rozamiento hasta pararse, aplanándose
        const hv = Math.sqrt(v[j] * v[j] + v[j + 2] * v[j + 2]), dec = 3.4 * dt;
        const f = hv > dec ? (hv - dec) / hv : 0;
        v[j] *= f; v[j + 1] = 0; v[j + 2] *= f;
        p[j] += v[j] * dt; p[j + 2] += v[j + 2] * dt;
        const ks = env.support(p, v, j, dt);
        const yr = (ks < 0 ? 0 : env.sy[ks]) + this.ry[i];
        if (p[j + 1] - yr > 0.01 + sz * 0.3) {
          this.st[i] = FLY; // se ha caído por el borde de un tablero
        } else {
          p[j + 1] += (yr - p[j + 1]) * (1 - Math.exp(-14 * dt));
          if (turnToward(this.q, this.tq, i, dt) === 1 && f === 0) { // quieta y plana: escombro
            const o = i * 4, q = this.q, tq = this.tq;
            q[o] = tq[o]; q[o + 1] = tq[o + 1]; q[o + 2] = tq[o + 2]; q[o + 3] = tq[o + 3];
            p[j + 1] = yr;
            this.st[i] = REST;
          }
        }
        this.room[i] = env.confine(this.room[i], p, v, j, 0.2, 0.006);
      }
      writeMatrix(this.mesh, p, this.q, this.scl, i);
      if (landed) landed(_hit, landSpeed);
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// =============================================================================
// Desconchones de cal: láminas que caen aleteando como hojas, dando vueltas, y
// se quedan en el suelo o en los tableros. Cara encalada y reverso de yeso.
// =============================================================================
function flakeGeometry() {
  const pos = [0, 0, FLAKE_DOME];
  const ang = [0.1, 1.35, 2.55, 3.7, 5.0], rad = [0.55, 0.42, 0.6, 0.47, 0.52];
  for (let k = 0; k < 5; k++) pos.push(Math.cos(ang[k]) * rad[k], Math.sin(ang[k]) * rad[k], 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5, 0, 5, 1]);
  g.computeVertexNormals();
  return g;
}

const FLAKE_VS = /* glsl */ `
uniform vec3 uAmbient;
varying vec3 vIrr;
varying vec3 vTint;
${LIGHTS_GLSL}
${FOG_GLSL}
void main() {
  mat4 m = modelMatrix;
#ifdef USE_INSTANCING
  m = m * instanceMatrix;
#endif
  vec4 wp = m * vec4(position, 1.0);
  vec3 n = normalize(mat3(m) * normal);
  vec4 mvPosition = viewMatrix * wp;
  vIrr = (uAmbient + lightsSheet(wp.xyz, n)) * (0.3183 * fogKeep(-mvPosition.z));   // difusa: albedo/pi
#ifdef USE_INSTANCING_COLOR
  vTint = instanceColor;
#else
  vTint = vec3(1.0);
#endif
  gl_Position = projectionMatrix * mvPosition;
}`;

const FLAKE_FS = /* glsl */ `
uniform vec3 uFront;   // cal
uniform vec3 uBack;    // yeso del reverso
varying vec3 vIrr;
varying vec3 vTint;
void main() {
  gl_FragColor = vec4(vIrr * vTint * (gl_FrontFacing ? uFront : uBack), 1.0);
  ${OUT_GLSL}
}`;

class FlakeFx {
  constructor(max, U) {
    this.max = max;
    this.used = 0;
    this.next = 0;
    const F = Float32Array;
    this.pos = new F(max * 3); this.vel = new F(max * 3); this.w = new F(max * 3); this.scl = new F(max * 3);
    this.q = new F(max * 4);
    this.age = new F(max); this.vt = new F(max); this.amp = new F(max); this.frq = new F(max);
    this.ph = new F(max); this.dir = new F(max);
    this.st = new Uint8Array(max); this.room = new Int8Array(max);
    this.cb = new Array(max).fill(null);
    const mat = fxMaterial({
      uLPos: U.uLPos, uLCol: U.uLCol, uAmbient: U.uAmbient,
      uFront: { value: new THREE.Color(0.72, 0.71, 0.66) },
      uBack: { value: new THREE.Color(0.46, 0.41, 0.34) },
    }, FLAKE_VS, FLAKE_FS, { transparent: false, depthWrite: true, side: THREE.DoubleSide });
    this.mesh = prep(new THREE.InstancedMesh(flakeGeometry(), mat, max), 'fxFlakes', 0);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, _c.setRGB(1, 1, 1)); // crea instanceColor ya: el shader no cambia de variante
    this.mesh.count = 0;
    this.mesh.matrixAutoUpdate = false;
  }

  reset() {
    this.used = this.next = 0;
    this.st.fill(0);
    this.cb.fill(null);
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  spawn(c, count, onLand, env) {
    for (let k = 0; k < count; k++) {
      const i = this.next;
      this.next = (i + 1) % this.max;
      if (this.used < this.max) this.used++;
      const j = i * 3, a = rand01() * 6.2832, r = 0.07 * Math.sqrt(rand01());
      this.pos[j] = c.x + Math.cos(a) * r; this.pos[j + 1] = c.y - 0.006; this.pos[j + 2] = c.z + Math.sin(a) * r;
      this.vel[j] = 0; this.vel[j + 1] = -rnd(0.05, 0.3); this.vel[j + 2] = 0;
      randomQuat(this.q, i * 4);
      randomDir(this.w, j, rnd(2, 8));
      const sz = rnd(0.006, 0.02);
      this.scl[j] = sz * rnd(0.7, 1.3); this.scl[j + 1] = sz * rnd(0.6, 1.1); this.scl[j + 2] = sz;
      this.age[i] = k === 0 ? 0 : -rnd(0, 0.6); // se sueltan escalonados
      this.vt[i] = rnd(0.45, 0.8);
      this.amp[i] = rnd(0.08, 0.3);
      this.frq[i] = rnd(9, 22);
      this.ph[i] = rnd(0, 6.2832);
      this.dir[i] = rnd(0, 6.2832);
      this.st[i] = FLY;
      this.cb[i] = onLand || null;
      this.room[i] = env.room(this.pos[j], this.pos[j + 2]);
      const b = rnd(0.85, 1.05);
      this.mesh.setColorAt(i, _c.setRGB(b, b * rnd(0.97, 1), b * rnd(0.93, 1)));
      if (this.age[i] < 0) this.mesh.setMatrixAt(i, _m.makeScale(0, 0, 0)); // oculto hasta soltarse
      else writeMatrix(this.mesh, this.pos, this.q, this.scl, i);
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.count = this.used;
    this.mesh.visible = this.used > 0;
  }

  update(dt, env, wind) {
    if (this.used === 0) return;
    const p = this.pos, v = this.vel;
    const k = Math.min(1, 5 * dt), sq = Math.sqrt(dt);
    let moved = false;
    for (let i = 0; i < this.used; i++) {
      if (this.st[i] !== FLY) continue;
      const ag = (this.age[i] += dt);
      if (ag < 0) continue;
      moved = true;
      const j = i * 3;
      // aleteo de hoja: vaivén lateral; cae más deprisa cuando va de canto
      const ph = (this.ph[i] += this.frq[i] * dt);
      const d = (this.dir[i] += 0.4 * dt);
      const fl = this.amp[i] * Math.sin(ph);
      const ty = wind.y - this.vt[i] * (0.7 + 0.6 * Math.abs(Math.cos(ph)));
      v[j] += (wind.x + fl * Math.cos(d) - v[j]) * k + noise() * 0.03 * sq;
      v[j + 1] += (ty - v[j + 1]) * k;
      v[j + 2] += (wind.z + fl * Math.sin(d) - v[j + 2]) * k + noise() * 0.03 * sq;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      spin(this.q, this.w, i, dt);
      let landed = null;
      if (p[j + 1] < env.top) {
        const ks = env.support(p, v, j, dt);
        if (p[j + 1] < (ks < 0 ? 0 : env.sy[ks]) + 0.002) {
          this.land(i, ks, env);
          landed = this.cb[i];
        }
      }
      this.room[i] = env.confine(this.room[i], p, v, j, 0, 0.006);
      writeMatrix(this.mesh, p, this.q, this.scl, i);
      if (landed) landed(_hit);
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }

  // se posa plano (casi siempre con la cal arriba) sobre el apoyo ks (-1 = suelo)
  land(i, ks, env) {
    const j = i * 3, p = this.pos, v = this.vel, gy = ks < 0 ? 0 : env.sy[ks];
    const up = rand01() < 0.6;
    _e.set((up ? -1 : 1) * Math.PI * 0.5 + noise() * 0.03, rand01() * 6.2832, noise() * 0.03, 'YXZ');
    _q.setFromEuler(_e).toArray(this.q, i * 4);
    p[j + 1] = gy + 0.0005 + (up ? 0 : FLAKE_DOME * this.scl[j + 2]);
    v[j] = v[j + 1] = v[j + 2] = 0;
    this.st[i] = REST;
    _hit.set(p[j], gy, p[j + 2]);
  }
}

// =============================================================================
// Humo de mecha: cinta que une los puntos emitidos, orientada a cada ojo.
// Laminar junto a la mecha; luego se riza, se ensancha y se deshace en jirones.
// =============================================================================
const SMOKE_VS = /* glsl */ `
attribute vec3 aTan;
attribute vec2 aW;      // semiancho (m), alfa
attribute float aSide;  // -1 | 1
uniform vec3 uAmbient;
uniform vec3 uTint;
uniform float uScatter;
varying vec3 vCol;
varying float vA;
varying float vS;
${LIGHTS_GLSL}
${FOG_GLSL}
${PX_GLSL}
void main() {
  vec3 wp = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 sd = cross(normalize(mat3(modelMatrix) * aTan), cameraPosition - wp);
  float sl = length(sd);
  sd = sl > 1e-6 ? sd / sl : vec3(1.0, 0.0, 0.0);
  float z = max(0.05, -(viewMatrix * vec4(wp, 1.0)).z);
  float w = max(aW.x, 0.75 / pxPerM(z));   // al menos ~1,5 px de ancho
  vA = aW.y * aW.x / w;                     // si es más fino que eso, más tenue
  vCol = uTint * (uAmbient + lightsAt(wp) * uScatter) * fogKeep(z);
  vS = aSide;
  gl_Position = projectionMatrix * (viewMatrix * vec4(wp + sd * (aSide * w), 1.0));
}`;

const SMOKE_FS = /* glsl */ `
varying vec3 vCol;
varying float vA;
varying float vS;
void main() {
  gl_FragColor = vec4(vCol, vA * (1.0 - vS * vS));
  ${OUT_GLSL}
}`;

class SmokeFx {
  constructor(U) {
    const W = WISPS, N = WISP_PTS, V = W * N * 2;
    this.pts = new Float32Array(W * N * 3); // puntos de cada hilo (0 = el más nuevo)
    this.age = new Float32Array(W * N);
    this.str = new Float32Array(W * N); // fuerza de la mecha al emitirlo
    this.n = new Int32Array(W);
    this.emit = new Float32Array(W);
    this.dur = new Float32Array(W);
    this.acc = new Float32Array(W);
    this.seed = new Float32Array(W);
    this.org = new Float32Array(W * 3);
    this.room = new Int8Array(W);
    this.on = new Uint8Array(W);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aTan = new THREE.BufferAttribute(new Float32Array(V * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aW = new THREE.BufferAttribute(new Float32Array(V * 2), 2).setUsage(THREE.DynamicDrawUsage);
    for (let k = 1; k < V * 3; k += 3) this.aTan.array[k] = 1; // tangente válida por defecto
    const side = new Float32Array(V);
    for (let k = 0; k < V; k++) side[k] = k & 1 ? 1 : -1;
    g.setAttribute('position', this.aPos);
    g.setAttribute('aTan', this.aTan);
    g.setAttribute('aW', this.aW);
    g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
    const idx = [];
    for (let w = 0; w < W; w++) {
      for (let k = 0; k < N - 1; k++) {
        const a = (w * N + k) * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    g.setIndex(idx);
    const mat = fxMaterial({
      uLPos: U.uLPos, uLCol: U.uLCol, uViewH: U.uViewH, uAmbient: U.uAmbient,
      uTint: { value: new THREE.Color(0.74, 0.74, 0.77) },
      uScatter: { value: 0.08 }, // ≈ 1/4π: dispersión isótropa
    }, SMOKE_VS, SMOKE_FS, { side: THREE.DoubleSide });
    this.mesh = prep(new THREE.Mesh(g, mat), 'fxSmoke', 7);
    this.mesh.matrixAutoUpdate = false;
  }

  reset() {
    this.on.fill(0);
    this.n.fill(0);
    this.emit.fill(0);
    this.aW.array.fill(0);
    this.aW.needsUpdate = true;
    this.mesh.visible = false;
  }

  spawn(c, count, env) {
    let w = -1;
    for (let k = 0; k < WISPS && w < 0; k++) if (!this.on[k]) w = k;
    if (w < 0) { // todos ocupados: se reutiliza el que menos le queda
      w = 0;
      for (let k = 1; k < WISPS; k++) if (this.emit[k] < this.emit[w]) w = k;
    }
    this.on[w] = 1;
    this.n[w] = 0;
    this.dur[w] = this.emit[w] = Math.max(0.2, count * 0.15);
    this.acc[w] = 1; // primer punto ya
    this.seed[w] = rnd(0, 100);
    this.org[w * 3] = c.x; this.org[w * 3 + 1] = c.y; this.org[w * 3 + 2] = c.z;
    this.room[w] = env.room(c.x, c.z);
  }

  update(dt, t, env, wind) {
    const N = WISP_PTS, P = this.pts, A = this.age, S = this.str;
    let any = false, dirty = false;
    for (let w = 0; w < WISPS; w++) {
      if (!this.on[w]) continue;
      dirty = true;
      const b = w * N, ox = this.org[w * 3], oy = this.org[w * 3 + 1], oz = this.org[w * 3 + 2];
      // emisión: puntos nuevos en la mecha, cada vez más flojos
      if (this.emit[w] > 0) {
        this.emit[w] -= dt;
        this.acc[w] += dt * WISP_RATE;
        const strength = Math.pow(Math.max(0, this.emit[w]) / this.dur[w], 0.6);
        while (this.acc[w] >= 1) {
          this.acc[w] -= 1;
          const cnt = Math.min(this.n[w] + 1, N);
          for (let k = cnt - 1; k > 0; k--) {
            const d = (b + k) * 3;
            P[d] = P[d - 3]; P[d + 1] = P[d - 2]; P[d + 2] = P[d - 1];
            A[b + k] = A[b + k - 1];
            S[b + k] = S[b + k - 1];
          }
          this.n[w] = cnt;
          P[b * 3] = ox; P[b * 3 + 1] = oy; P[b * 3 + 2] = oz;
          A[b] = this.acc[w] / WISP_RATE;
          S[b] = strength;
        }
      }
      // advección: flotación que se agota y rizos que crecen con la altura
      const sd = this.seed[w];
      const y1 = this.room[w] >= 0 ? env.rooms[this.room[w]].y1 - 0.01 : Infinity;
      let alive = 0;
      for (let k = 0; k < this.n[w]; k++) {
        const id = b + k, j = id * 3;
        const ag = (A[id] += dt);
        if (ag >= WISP_LIFE) break; // los siguientes son aún más viejos
        alive = k + 1;
        const h = P[j + 1] - oy;
        const amp = 0.085 * smooth(0.08, 0.9, ag);
        P[j] += (wind.x + amp * (Math.sin(t * 1.9 + h * 13 + sd) + 0.6 * Math.sin(t * 3.3 - h * 21 + sd * 2.1))) * dt;
        P[j + 1] = Math.min(y1, P[j + 1] + (wind.y + 0.05 + 0.26 * Math.exp(-ag * 1.1)) * dt);
        P[j + 2] += (wind.z + amp * (Math.cos(t * 1.5 + h * 11 + sd * 1.7) + 0.6 * Math.sin(t * 2.7 + h * 19 + sd * 0.6))) * dt;
      }
      this.n[w] = alive;
      if (this.emit[w] > 0 && alive > 0) { P[b * 3] = ox; P[b * 3 + 1] = oy; P[b * 3 + 2] = oz; } // cabeza en la mecha
      if (alive === 0 && this.emit[w] <= 0) {
        this.on[w] = 0;
        this.aW.array.fill(0, b * 4, (b + N) * 4);
        continue;
      }
      any = true;
      this.write(w, t);
    }
    if (dirty) {
      this.aPos.needsUpdate = true;
      this.aTan.needsUpdate = true;
      this.aW.needsUpdate = true;
    }
    this.mesh.visible = any;
  }

  // vuelca el hilo w en los atributos (dos vértices por punto)
  write(w, t) {
    const N = WISP_PTS, b = w * N, n = this.n[w], P = this.pts, A = this.age, S = this.str;
    const pa = this.aPos.array, ta = this.aTan.array, wa = this.aW.array, sd = this.seed[w];
    const lastAlive = b + Math.max(0, n - 1);
    for (let k = 0; k < N; k++) {
      const id = b + k;
      const src = (k < n ? id : lastAlive) * 3; // los muertos se pliegan sobre el último vivo
      let tx = 0, ty = 1, tz = 0, hw = 0, a = 0;
      if (k < n) {
        const i0 = (k > 0 ? id - 1 : id) * 3, i1 = (k < n - 1 ? id + 1 : id) * 3;
        tx = P[i0] - P[i1]; ty = P[i0 + 1] - P[i1 + 1]; tz = P[i0 + 2] - P[i1 + 2];
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz);
        if (tl > 1e-6) { tx /= tl; ty /= tl; tz /= tl; } else { tx = 0; ty = 1; tz = 0; }
        const ag = A[id];
        hw = 0.0012 + 0.02 * Math.pow(ag, 1.25); // se abre al subir
        a = 0.55 * S[id] * Math.min(1, 0.3 + ag * 30) * Math.pow(1 - ag / WISP_LIFE, 1.2) * (0.25 + 0.75 * Math.exp(-ag * 2.2));
        a *= 1 - smooth(0.25, 1.1, ag) * (0.45 - 0.45 * Math.sin(k * 1.3 + t * 2.3 + sd)); // jirones
      }
      for (let s = 0; s < 2; s++) {
        const v = id * 2 + s, o3 = v * 3, o2 = v * 2;
        pa[o3] = P[src]; pa[o3 + 1] = P[src + 1]; pa[o3 + 2] = P[src + 2];
        ta[o3] = tx; ta[o3 + 1] = ty; ta[o3 + 2] = tz;
        wa[o2] = hw; wa[o2 + 1] = a;
      }
    }
  }
}

// =============================================================================
// Destellos: halo grande + núcleo blanco (Sprites aditivos con glowTexture).
// =============================================================================
class FlashFx {
  constructor(tex, n = 2) {
    this.items = [];
    this.sprites = [];
    this.level = 0;
    this.position = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const it = { t: 0, dur: 1, size: 1, on: false, color: new THREE.Color(), halo: null, core: null };
      for (const key of ['halo', 'core']) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: tex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
        }));
        prep(s, 'fxFlash', key === 'core' ? 13 : 12);
        it[key] = s;
        this.sprites.push(s);
      }
      this.items.push(it);
    }
  }

  reset() {
    for (let k = 0; k < this.items.length; k++) {
      const it = this.items[k];
      it.on = false;
      it.halo.visible = it.core.visible = false;
    }
    this.level = 0;
  }

  spawn(p, color, size, dur) {
    let it = null;
    for (let k = 0; k < this.items.length && !it; k++) if (!this.items[k].on) it = this.items[k];
    if (!it) { // todos ocupados: el más avanzado
      it = this.items[0];
      for (let k = 1; k < this.items.length; k++) {
        const x = this.items[k];
        if (x.t / x.dur > it.t / it.dur) it = x;
      }
    }
    it.on = true;
    it.t = 0;
    it.dur = Math.max(0.03, dur);
    it.size = size;
    it.color.set(color);
    it.halo.position.copy(p);
    it.core.position.copy(p);
    it.halo.visible = it.core.visible = true;
    this.apply(it, 0);
  }

  // subida casi instantánea y caída exponencial; el halo se abre un poco
  apply(it, k) {
    const e = Math.min(1, 0.2 + it.t / 0.012) * Math.exp(-4 * k) * (1 - k);
    it.halo.scale.setScalar(it.size * (0.75 + 0.35 * k));
    it.halo.material.color.copy(it.color).multiplyScalar(1.4 * e);
    it.core.scale.setScalar(it.size * 0.3 * (1 + 0.4 * k));
    it.core.material.color.copy(it.color).multiplyScalar(5 * e);
    return e;
  }

  update(dt) {
    let lv = 0;
    for (let i = 0; i < this.items.length; i++) {
      const it = this.items[i];
      if (!it.on) continue;
      it.t += dt;
      const k = it.t / it.dur;
      if (k >= 1) { it.on = false; it.halo.visible = it.core.visible = false; continue; }
      const e = this.apply(it, k);
      if (e > lv) { lv = e; this.position.copy(it.core.position); }
    }
    this.level = lv;
  }
}

// =============================================================================
// Sistema completo
// =============================================================================
export class ParticleSystem {
  constructor({ glowTexture = null, maxDust = 500, maxSparks = 160, maxShards = 48, maxFlakes = 60 } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'particles';
    this.group.userData.dynamic = true;
    this.wind = new THREE.Vector3();
    this.flashLevel = 0;
    this.flashPosition = new THREE.Vector3();
    this.time = 0;
    this.env = new Surfaces();
    // uniforms compartidos por todos los materiales
    this.uniforms = {
      uLPos: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
      uLCol: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
      uViewH: { value: 1000 },
      uAmbient: { value: new THREE.Color(0.02, 0.022, 0.03) },
    };
    this.ambient = this.uniforms.uAmbient.value;
    this._glowOwned = glowTexture ? null : makeGlow();
    this._dust = new DustFx(maxDust, this.uniforms);
    this._sparks = new SparkFx(maxSparks, this.uniforms);
    this._shards = new ShardFx(maxShards);
    this._flakes = new FlakeFx(maxFlakes, this.uniforms);
    this._smoke = new SmokeFx(this.uniforms);
    this._flash = new FlashFx(glowTexture || this._glowOwned);
    this.group.add(this._flakes.mesh, this._shards.mesh, this._smoke.mesh, this._dust.mesh, this._sparks.mesh, ...this._flash.sprites);
  }

  get dustGain() { return this._dust.uGain.value; }
  set dustGain(v) { this._dust.uGain.value = v; }

  setSupports(boxes) { this.env.setSupports(boxes); }
  setBounds(boxes) { this.env.setRooms(boxes); }
  setViewHeight(px) { if (px > 0) this.uniforms.uViewH.value = px; }

  setLights(list) {
    const P = this.uniforms.uLPos.value, C = this.uniforms.uLCol.value;
    const n = list ? Math.min(4, list.length) : 0;
    for (let i = 0; i < 4; i++) {
      const l = i < n ? list[i] : null;
      if (!l || !l.position) { C[i].setRGB(0, 0, 0); continue; }
      if (l.isObject3D) l.getWorldPosition(P[i]);
      else P[i].copy(l.position);
      const k = l.visible === false ? 0 : (l.intensity ?? 1);
      if (l.color && l.color.isColor) C[i].copy(l.color);
      else C[i].set(l.color ?? 0xffffff);
      C[i].multiplyScalar(k);
    }
  }

  dustFall({ position, radius = 0.18, count = 70, duration = 2.5 } = {}) {
    return position ? this._dust.spawn(position, radius, count, duration, this.env) : 0;
  }

  plasterFlakes({ position, count = 6, onLand = null } = {}) {
    if (position) this._flakes.spawn(position, Math.min(count, this._flakes.max), onLand, this.env);
  }

  sparks({ position, count = 40, speed = 2.5 } = {}) {
    return position ? this._sparks.spawn(position, count, speed, this.env) : 0;
  }

  // dir/bias: hacia dónde salen más; spanU/spanV: de un cristal entero (semiejes)
  glassShards({ position, count = 24, speed = 1.6, onLand = null, dir = null, bias = 0.6, spanU = null, spanV = null } = {}) {
    if (position) this._shards.spawn(position, Math.min(count, this._shards.max), speed, onLand, this.env, dir || spanU ? { dir, bias, spanU, spanV } : null);
  }

  flash({ position, color = 0xffffff, size = 1.2, duration = 0.18 } = {}) {
    if (position) this._flash.spawn(position, color, size, duration);
  }

  smoke({ position, count = 12, ember = true } = {}) {
    if (!position) return;
    this._smoke.spawn(position, count, this.env);
    if (ember) this._sparks.ember(position, 0.5 + count * 0.09);
  }

  // bombilla que revienta: destello, chispas del filamento, cristales y un hilillo de humo
  bulbBurst({ position, onLand = null, color = 0xfff1dc } = {}) {
    if (!position) return;
    this.flash({ position, color, size: 1.3, duration: 0.2 });
    this.sparks({ position, count: 44, speed: 2.8 });
    this.glassShards({ position, count: 26, speed: 1.7, onLand });
    this.smoke({ position, count: 4 });
  }

  update(dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, MAX_DT);
    const t = (this.time += dt);
    this._dust.update(dt, t, this.env, this.wind);
    this._sparks.update(dt, this.env);
    this._shards.update(dt, this.env);
    this._flakes.update(dt, this.env, this.wind);
    this._smoke.update(dt, t, this.env, this.wind);
    this._flash.update(dt);
    this.flashLevel = this._flash.level;
    if (this.flashLevel > 0) this.flashPosition.copy(this._flash.position);
  }

  clear() {
    this._dust.p.n = 0;
    this._dust.mesh.visible = false;
    this._sparks.p.n = 0;
    this._sparks.mesh.visible = false;
    this._shards.reset();
    this._flakes.reset();
    this._smoke.reset();
    this._flash.reset();
    this.flashLevel = 0;
  }

  // recuento para depurar
  stats() {
    return {
      dust: this._dust.p.n, sparks: this._sparks.p.n, shards: this._shards.used, flakes: this._flakes.used,
      smoke: this._smoke.on.reduce((a, b) => a + b, 0), flash: this.flashLevel,
    };
  }

  dispose() {
    for (const o of [this._dust.mesh, this._sparks.mesh, this._shards.mesh, this._flakes.mesh, this._smoke.mesh, ...this._flash.sprites]) {
      if (!o.isSprite) o.geometry.dispose();
      o.material.dispose();
      if (o.dispose) o.dispose();
    }
    if (this._glowOwned) this._glowOwned.dispose();
    this.group.removeFromParent();
  }
}
