// La niña de la comunión de pie en un rincón, a parpadeos (el epílogo del primer puzle:
// world/house/bathgirl.js).
//
// Es la foto de verdad del retrato del dormitorio, recortada contra su fondo negro: el vestido y
// el velo blancos, la cara pálida, los ojos y el pelo oscuros, y se desvanece por debajo de las
// rodillas (no se le ven los pies). Va en una lámina abombada (pecho y cara un poco hacia ti, para
// que en las gafas no parezca un cartel) que siempre te mira. Brilla con luz propia, fría; quien
// la use pone además una luz puntual en g.lightAt() para que alumbre lo de alrededor.
//
//   const g = createCornerGhost({ image, x, z, eyeHeight })
//   g.flash(level, { double, seed })   cómo se ve en este instante (0 = nada); en cada destello
//                                       nuevo, seed cambia el grano y el sitio exacto (unos cm)
//   g.update(dt, viewer)                cada fotograma: la mira hacia ti (viewer = tu cabeza)
//   g.lightAt(out)                      dónde poner su luz: delante de su pecho, hacia ti
//   g.chest(out) · g.mouth(out)         para mirar si la ves y de dónde sale su voz
//   g.group (al mundo) · g.textures (para subirlas al cargar) · g.dispose()
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures/common.js';
import { mulberry32 } from '../lib/noise.js';

// La foto (768 × 1024): los ojos a 63 px, que en una niña de unos 8 años son 5,5 cm
const PHOTO = { w: 768, h: 1024, eyes: [373.5, 203], mpp: 0.055 / 63 };
// el contorno de la niña con su velo (px de la foto): fuera, solo fondo negro, rayas y polvo
const EDGE_L = [[40, 300], [150, 232], [300, 165], [500, 118], [750, 100], [1024, 92]];
const EDGE_R = [[40, 470], [150, 522], [300, 585], [500, 642], [750, 690], [1024, 728]];
const HEAD = { x: 377, y: 222, rx: 100, ry: 128 }; // la cabeza (el pelo, más presente)
const FADE = [760, 990]; // px: por debajo de las rodillas se desvanece

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const edgeAt = (E, y) => {
  if (y <= E[0][0]) return E[0][1];
  for (let i = 1; i < E.length; i++) if (y <= E[i][0]) { const u = (y - E[i - 1][0]) / (E[i][0] - E[i - 1][0]); return E[i - 1][1] + (E[i][1] - E[i - 1][1]) * u; }
  return E[E.length - 1][1];
};

// R = luminancia premultiplicada, G = alfa, B = halo (el brillo de alrededor, borroso)
function girlTexture(image) {
  const W = PHOTO.w, H = PHOTO.h;
  const out = makeCanvas(W, H), oc = out.getContext('2d');
  const img = oc.createImageData(W, H), O = img.data;
  let src = null;
  if (image) {
    const c = makeCanvas(W, H), x = c.getContext('2d');
    x.drawImage(image, 0, 0, W, H);
    src = x.getImageData(0, 0, W, H).data;
  }
  const pm = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const xl = edgeAt(EDGE_L, y), xr = edgeAt(EDGE_R, y);
    const top = smooth(28, 70, y), bottom = 1 - smooth(FADE[0], FADE[1], y);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let lum;
      if (src) lum = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
      else { // sin la foto: una silueta blanca con velo (no debería pasar)
        const dx = (x - 384) / 190, dy = (y - 560) / 470, hx = (x - HEAD.x) / 62, hy = (y - HEAD.y) / 80;
        lum = Math.max(dx * dx + dy * dy < 1 ? 0.85 : 0, hx * hx + hy * hy < 1 ? 0.6 : 0);
      }
      const inside = smooth(xl - 6, xl + 26, x) * (1 - smooth(xr - 26, xr + 6, x)) * top * bottom;
      let a = smooth(0.045, 0.4, lum);
      const hx = (x - HEAD.x) / HEAD.rx, hy = (y - HEAD.y) / HEAD.ry, head = 1 - smooth(0.7, 1, Math.sqrt(hx * hx + hy * hy));
      a = Math.max(a, 0.72 * head) * inside; // el pelo oscuro, que no sea un hueco
      pm[i] = lum * a;
      O[i * 4] = Math.round(Math.min(1, lum * a) * 255);
      O[i * 4 + 1] = Math.round(a * 255);
      O[i * 4 + 3] = 255;
    }
  }
  // halo: lo que brilla, muy borroso (una rejilla de 8 px, tres pasadas de caja, y de vuelta)
  const S = 8, gw = W / S, gh = H / S, g = new Float32Array(gw * gh), tmp = new Float32Array(gw * gh);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[((y / S) | 0) * gw + ((x / S) | 0)] += pm[y * W + x] / (S * S);
  const R = 3;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0, n = 0; for (let k = -R; k <= R; k++) { const xx = x + k; if (xx >= 0 && xx < gw) { s += g[y * gw + xx]; n++; } } tmp[y * gw + x] = s / n; }
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { let s = 0, n = 0; for (let k = -R; k <= R; k++) { const yy = y + k; if (yy >= 0 && yy < gh) { s += tmp[yy * gw + x]; n++; } } g[y * gw + x] = s / n; }
  }
  for (let y = 0; y < H; y++) {
    const fy = Math.min(gh - 1.001, Math.max(0, y / S - 0.5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(gw - 1.001, Math.max(0, x / S - 0.5)), x0 = fx | 0, tx = fx - x0;
      const a = g[y0 * gw + x0] * (1 - tx) + g[y0 * gw + x0 + 1] * tx, b = g[(y0 + 1) * gw + x0] * (1 - tx) + g[(y0 + 1) * gw + x0 + 1] * tx;
      O[(y * W + x) * 4 + 2] = Math.round(Math.min(1, (a * (1 - ty) + b * ty) * 1.6) * 255);
    }
  }
  oc.putImageData(img, 0, 0);
  return canvasTexture(out, { srgb: false, aniso: 4 });
}

// La lámina: origen en el suelo bajo sus ojos; abombada hacia +Z (hacia ti) en el cuerpo y la cara
function girlGeometry(eyeHeight) {
  const m = PHOTO.mpp, Wm = PHOTO.w * m, Hm = PHOTO.h * m;
  const geo = new THREE.PlaneGeometry(Wm, Hm, 18, 24);
  const x0 = (PHOTO.w / 2 - PHOTO.eyes[0]) * m, y0 = eyeHeight + PHOTO.eyes[1] * m - Hm / 2;
  geo.translate(x0, y0, 0);
  const p = geo.attributes.position, faceY = eyeHeight - 0.035;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const body = Math.pow(Math.cos(Math.min(1, Math.abs(x) / 0.24) * Math.PI / 2), 0.8) * smooth(eyeHeight + 0.16, eyeHeight + 0.02, y);
    const face = Math.exp(-((x * x) / (0.065 * 0.065) + ((y - faceY) ** 2) / (0.085 * 0.085)));
    p.setZ(i, 0.07 * body + 0.035 * face);
  }
  geo.computeVertexNormals();
  return geo;
}

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform sampler2D tGirl;
  uniform float uLevel; uniform float uGain; uniform float uTime; uniform float uSeed; uniform float uDouble; uniform float uGlow;
  uniform vec3 uTint; uniform vec2 uDoubleOff;
  varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed * 17.13) * 43758.5453); }
  void main() {
    vec4 s = texture2D(tGirl, vUv);
    vec4 sb = texture2D(tGirl, vUv, 2.5); // la misma, borrosa: los bordes se deshacen en luz
    float a = s.g, pm = s.r;
    if (uDouble > 0.001) { // en algún destello se ve doble, como una foto movida
      vec4 d = texture2D(tGirl, vUv + uDoubleOff);
      pm += d.r * uDouble * (1.0 - a);
      a += d.g * uDouble * (1.0 - a);
    }
    float lum = pm / max(a, 0.003);
    // grano de película y una ondulación lenta que sube: luz que no es de este mundo
    float g = hash(floor(vUv * vec2(260.0, 350.0)) + floor(uTime * 24.0));
    float band = 0.97 + 0.03 * sin(vUv.y * 45.0 - uTime * 7.0);
    float k = band * (0.94 + 0.12 * g);
    // un poco transparente (se adivina el azulejo) y con el borde blando: donde manda la borrosa
    // (el borde), su color
    float As = a * 0.88, Ab = sb.g * 0.5, A = max(As, Ab);
    float lumB = sb.r / max(sb.g, 0.003);
    vec3 col = uTint * pow(mix(lumB, lum, As / max(A, 0.001)), 1.15) * uGain * k;
    A *= uLevel;
    gl_FragColor = vec4(col * A + uTint * s.b * uGlow * uLevel, A);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export function createCornerGhost({ image = null, x = 0, z = 0, eyeHeight = 1.12 } = {}) {
  const tGirl = girlTexture(image);
  const geo = girlGeometry(eyeHeight);
  const mat = new THREE.ShaderMaterial({
    name: 'cornerGhost',
    uniforms: {
      tGirl: { value: tGirl }, uLevel: { value: 0 }, uGain: { value: 0.34 }, uTime: { value: 0 }, uSeed: { value: 0 },
      uDouble: { value: 0 }, uDoubleOff: { value: new THREE.Vector2() }, uGlow: { value: 0.16 },
      uTint: { value: new THREE.Color(0xdfe8ff) },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'cornerGhost';
  mesh.castShadow = mesh.receiveShadow = false;
  mesh.frustumCulled = false; // (la lámina se mueve y se gira: que nunca la descarte de más)
  mesh.renderOrder = 4;
  const group = new THREE.Group();
  group.name = 'cornerGhostGroup';
  group.add(mesh);
  group.position.set(x, 0, z);
  group.visible = false; // (su shader se compila al cargar con el resto aunque esté oculta)
  group.userData.dynamic = true;

  const st = { level: 0, seed: 0, jit: new THREE.Vector2(), time: 0 };
  const LIGHT_AHEAD = 0.32, LIGHT_Y = eyeHeight - 0.3; // su luz: m delante de su pecho, y a qué altura
  const U = mat.uniforms, home = new THREE.Vector3(x, 0, z), _d = new THREE.Vector3();
  let rnd = mulberry32(5);

  return {
    group, mesh, textures: [tGirl],
    get level() { return st.level; },
    flash(level, { double = 0, seed = null } = {}) {
      if (seed !== null && seed !== st.seed) { // un destello nuevo: otro grano y un pelo movida
        st.seed = seed;
        rnd = mulberry32(1000 + seed);
        st.jit.set((rnd() - 0.5) * 0.03, (rnd() - 0.5) * 0.016);
        U.uSeed.value = seed;
        U.uDoubleOff.value.set((rnd() < 0.5 ? -1 : 1) * (0.012 + rnd() * 0.012), (rnd() - 0.5) * 0.008);
      }
      st.level = Math.max(0, level);
      U.uLevel.value = st.level;
      U.uDouble.value = double;
    },
    update(dt, viewer) {
      st.time += dt;
      const on = st.level > 0.002;
      group.visible = on;
      if (!on) return;
      U.uTime.value = st.time;
      group.position.set(home.x + st.jit.x, st.jit.y, home.z);
      if (viewer) { // siempre de cara a ti (solo gira alrededor de la vertical)
        _d.subVectors(viewer, group.position);
        group.rotation.y = Math.atan2(_d.x, _d.z);
      }
    },
    // delante de su pecho, del lado de quien mira (el rincón de detrás queda alumbrado sin quemarse)
    lightAt(out) { return out.set(home.x + Math.sin(group.rotation.y) * LIGHT_AHEAD, LIGHT_Y, home.z + Math.cos(group.rotation.y) * LIGHT_AHEAD); },
    // dónde queda su pecho y su cabeza (para mirar si la ves y de dónde sale la risa)
    chest(out) { return out.set(home.x, eyeHeight - 0.22, home.z); },
    mouth(out) { return out.set(home.x, eyeHeight - 0.07, home.z); },
    dispose() {
      group.removeFromParent();
      geo.dispose();
      mat.dispose();
      tGirl.dispose();
    },
  };
}
