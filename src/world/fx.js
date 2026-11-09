// Efectos baratos pensados para VR: llamas por shader, halos, polvo que solo
// brilla dentro de la luz y haz de luna falso-volumétrico.
import * as THREE from 'three';
import { noise1D } from '../lib/noise.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const FLAME_VS = /* glsl */ `
varying vec2 vUv;
uniform float uTime;
uniform float uSeed;
uniform float uGust;
void main() {
  vUv = uv;
  vec3 p = position;
  float h = uv.y;
  p.x += (sin(uTime * 8.0 + uSeed) * 0.22 + sin(uTime * 17.0 + uSeed * 3.0) * 0.12 + uGust * 0.9) * h * h * position.y;
  p.y *= 1.0 + 0.09 * sin(uTime * 11.0 + uSeed * 2.0) - uGust * 0.35;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const FLAME_FS = /* glsl */ `
varying vec2 vUv;
uniform float uIntensity;
void main() {
  float y = vUv.y;
  float w = 0.5 * pow(clamp(y * 1.4, 0.0, 1.0), 0.45) * pow(clamp(1.0 - y, 0.0, 1.0), 0.75) * 1.35;
  float d = abs(vUv.x - 0.5) / max(w, 1e-3);
  float a = smoothstep(1.0, 0.55, d) * smoothstep(0.0, 0.06, y);
  vec3 core = vec3(1.0, 0.93, 0.78);
  vec3 edge = vec3(1.0, 0.42, 0.07);
  vec3 base = vec3(0.16, 0.2, 0.85);
  vec3 col = mix(edge, core, smoothstep(0.85, 0.15, d) * smoothstep(0.08, 0.42, y));
  col = mix(base, col, smoothstep(0.02, 0.2, y));
  gl_FragColor = vec4(col * a * uIntensity, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let glowTex = null;
export function setGlowTexture(t) { glowTex = t; }

export class Flame {
  constructor({ height = 0.032, width = 0.013, glowSize = 0.24, glowColor = 0xffa060, glowOpacity = 0.55, seed = 1, intensity = 2.4 } = {}) {
    this.group = new THREE.Group();
    this.group.userData.dynamic = true;
    const geo = new THREE.PlaneGeometry(width, height, 1, 6);
    geo.translate(0, height / 2, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSeed: { value: seed }, uGust: { value: 0 }, uIntensity: { value: intensity } },
      vertexShader: FLAME_VS,
      fragmentShader: FLAME_FS,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const crossed = mergeGeometries([geo, geo.clone().rotateY(Math.PI / 2)], false);
    const fm = new THREE.Mesh(crossed, this.mat);
    fm.renderOrder = 10;
    fm.frustumCulled = false;
    this.group.add(fm);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: glowColor, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: glowOpacity,
    }));
    this.glow.scale.setScalar(glowSize);
    this.glow.position.y = height * 0.4;
    this.glow.renderOrder = 9;
    this.group.add(this.glow);
    this.baseGlow = glowOpacity;
    this.baseIntensity = intensity;
    this.gust = 0;
  }

  update(t, flicker = 1) {
    const u = this.mat.uniforms;
    u.uTime.value = t;
    u.uGust.value = this.gust;
    u.uIntensity.value = this.baseIntensity * (0.75 + 0.3 * flicker);
    this.glow.material.opacity = this.baseGlow * flicker;
  }

  set visible(v) { this.group.visible = v; }
  get visible() { return this.group.visible; }
}

// Parpadeo orgánico: varias capas de ruido. Devuelve ~[0.6, 1.1]
export function makeFlicker(seed, { speed = 9, depth = 0.3, slow = 0.6 } = {}) {
  const n1 = noise1D(seed), n2 = noise1D(seed + 1), n3 = noise1D(seed + 2);
  return (t, gust = 0) => {
    const f = 1 - depth * 0.5 + depth * (0.55 * n1(t * speed) + 0.3 * n2(t * speed * 2.3) + 0.15 * n3(t * slow));
    return Math.max(0.05, f - gust * 0.6 * n2(t * 23));
  };
}

// ---------------------------------------------------------------------------
// Polvo en suspensión: solo se ve donde le da la luz (haz de luna y llamas)
// ---------------------------------------------------------------------------
const DUST_VS = /* glsl */ `
attribute float aSeed;
uniform float uTime;
uniform float uSize;
uniform float uViewH;
uniform vec3 uMoonPos;
uniform vec3 uMoonDir;
uniform float uMoonCos;
uniform vec3 uMoonCol;
uniform vec3 uLPos[4];
uniform vec3 uLCol[4];
varying vec3 vCol;
void main() {
  vec3 p = position;
  float s = aSeed * 6.2831;
  p += vec3(
    sin(uTime * 0.11 + s * 3.1) * 0.12 + sin(uTime * 0.031 + s) * 0.25,
    sin(uTime * 0.07 + s * 2.3) * 0.09,
    cos(uTime * 0.09 + s * 1.7) * 0.12 + cos(uTime * 0.027 + s * 2.0) * 0.2);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vec3 toP = normalize(wp.xyz - uMoonPos);
  float beam = smoothstep(uMoonCos, uMoonCos + 0.012, dot(toP, uMoonDir));
  vec3 col = uMoonCol * beam;
  for (int i = 0; i < 4; i++) {
    vec3 d = wp.xyz - uLPos[i];
    col += uLCol[i] / (1.0 + 30.0 * dot(d, d));
  }
  vCol = col;
  vec4 mv = viewMatrix * wp;
  gl_PointSize = max(1.0, uSize * projectionMatrix[1][1] * uViewH * 0.5 / max(0.05, -mv.z));
  gl_Position = projectionMatrix * mv;
}`;

const DUST_FS = /* glsl */ `
varying vec3 vCol;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.0, length(c));
  gl_FragColor = vec4(vCol * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Dust {
  constructor(boxes) {
    const pos = [], seeds = [];
    for (const b of boxes) {
      for (let i = 0; i < b.n; i++) {
        pos.push(b.x0 + Math.random() * (b.x1 - b.x0), b.y0 + Math.random() * (b.y1 - b.y0), b.z0 + Math.random() * (b.z1 - b.z0));
        seeds.push(Math.random());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seeds, 1));
    this.uniforms = {
      uTime: { value: 0 },
      uSize: { value: 0.0032 },
      uViewH: { value: 1000 },
      uMoonPos: { value: new THREE.Vector3() },
      uMoonDir: { value: new THREE.Vector3(0, -1, 0) },
      uMoonCos: { value: 0.98 },
      uMoonCol: { value: new THREE.Color(0, 0, 0) },
      uLPos: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },
      uLCol: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
    };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: DUST_VS, fragmentShader: DUST_FS,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
    this.points.userData.dynamic = true;
  }
}

// ---------------------------------------------------------------------------
// Haz de luz volumétrico falso: prisma desde el hueco de la ventana hasta el
// suelo, con transparencia que se desvanece con la distancia y en los bordes.
// ---------------------------------------------------------------------------
const SHAFT_VS = /* glsl */ `
attribute float aT;
varying float vT;
varying vec3 vN;
varying vec3 vV;
void main() {
  vT = aT;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;
const SHAFT_FS = /* glsl */ `
uniform vec3 uColor;
uniform float uIntensity;
varying float vT;
varying vec3 vN;
varying vec3 vV;
void main() {
  float f = abs(dot(vN, vV));
  float a = pow(f, 1.6) * pow(1.0 - vT, 1.3) * smoothstep(0.0, 0.08, vT) * smoothstep(1.0, 0.8, vT) * uIntensity;
  gl_FragColor = vec4(uColor * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function shaftPrism(lightPos, gapCorners, floorY = 0.02, { color = 0x7f96ff, intensity = 0.08 } = {}) {
  const top = gapCorners.map((c) => c.clone());
  const bottom = top.map((c) => {
    const t = (lightPos.y - floorY) / (lightPos.y - c.y);
    return new THREE.Vector3().copy(lightPos).lerp(c, t);
  });
  const pos = [], ts = [], nor = [], idx = [];
  const n = top.length;
  for (let i = 0; i < n; i++) {
    const a = top[i], b = top[(i + 1) % n], c = bottom[(i + 1) % n], d = bottom[i];
    const e1 = new THREE.Vector3().subVectors(b, a), e2 = new THREE.Vector3().subVectors(d, a);
    const nn = new THREE.Vector3().crossVectors(e1, e2).normalize();
    const base = pos.length / 3;
    for (const [p, t] of [[a, 0], [b, 0], [c, 1], [d, 1]]) {
      pos.push(p.x, p.y, p.z);
      ts.push(t);
      nor.push(nn.x, nn.y, nn.z);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aT', new THREE.Float32BufferAttribute(ts, 1));
  g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity } },
    vertexShader: SHAFT_VS, fragmentShader: SHAFT_FS,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(g, mat);
  m.renderOrder = 7;
  m.frustumCulled = false;
  m.userData.dynamic = true;
  return m;
}

// Cristal esmerilado retroiluminado (puerta B) con sombra que pasa.
export function backlitGlassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uShadow: { value: -100 }, uLevel: { value: 0.1 }, uFeet: { value: 0 }, uCandle: { value: new THREE.Vector3(0, -100, 0) }, uCandleK: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      uniform float uTime; uniform float uShadow; uniform float uLevel; uniform float uFeet;
      uniform vec3 uCandle; uniform float uCandleK;
      vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
      void main() {
        float g = uLevel * (0.85 + 0.15 * sin(uTime * 1.3) * sin(uTime * 0.37));
        // cristal martelé: hoyuelos de ~8 mm (en metros del mundo: iguales en todos los cristales)
        // que hacen de lente con la luz de detrás; entre uno y otro, el aro del martillazo
        vec2 q = vec2(vW.z, vW.y) / 0.008, ip = floor(q), fp = fract(q);
        float f1 = 8.0, f2 = 8.0; vec2 cn = vec2(0.0);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 o = vec2(float(i), float(j)), c = o + 0.15 + 0.7 * hash2(ip + o) - fp;
          float dd = dot(c, c);
          if (dd < f1) { f2 = f1; f1 = dd; cn = c; } else if (dd < f2) f2 = dd;
        }
        float lens = 1.0 - smoothstep(0.0, 0.5, sqrt(f1)), seam = 1.0 - smoothstep(0.0, 0.08, sqrt(f2) - sqrt(f1));
        g *= 0.8 + 0.3 * lens - 0.3 * seam;
        // destellos de la vela de la mano en los hoyuelos (la hoja mira a -X)
        vec3 np = normalize(vec3(cn * 0.5, 1.0)); // hoyuelo cóncavo: la normal mira a su centro
        vec3 N = normalize(vec3(-np.z, np.y, np.x));
        vec3 L = uCandle - vW, V = normalize(cameraPosition - vW);
        float spec = pow(max(dot(N, normalize(normalize(L) + V)), 0.0), 300.0) / max(dot(L, L), 0.02);
        float d = abs(vW.z - uShadow);
        float sil = mix(smoothstep(0.3, 0.1, d), smoothstep(0.07, 0.02, abs(d - 0.09)), uFeet);
        g *= 1.0 - 0.92 * sil;
        gl_FragColor = vec4(vec3(1.0, 0.52, 0.2) * g + vec3(1.0, 0.62, 0.3) * spec * 0.03 * uCandleK, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
