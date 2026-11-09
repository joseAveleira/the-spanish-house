// Estampas, fotos y papeles de época (imágenes reales de dominio público o CC BY / BY-SA,
// ver public/assets/images/credits.json y el README). Todo es opcional: si una imagen
// no carga, simplemente no se cuelga.
// Cada cuadro: moldura barrida, paspartú con bisel, papel mate algo ondulado y un cristal
// que solo suma brillos (la vela se refleja y se mueve con la cabeza). Cuelgan de un clavo.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import * as L from './layout.js';
import { mesh, StaticBatcher } from './geometry.js';
import { mulberry32, valueNoise2D, fbm } from '../lib/noise.js';

// Lo que cuelga de las paredes. pos = centro del marco EN el plano de la pared; ry orienta el
// frente (+z) hacia la habitación; h = alto exterior; lean = cuánto se separa arriba (rad);
// tide = cerco de agua desde abajo; soot = hollín arriba; aspect si la imagen no es 3:4.
export const WALL_PRINTS = [
  // el Ángel de la Guarda sobre la cama de la muñeca
  { file: 'angel_guarda', kind: 'print', h: 0.4, pos: [L.BED.x1, 1.64, L.BED1_Z], ry: -Math.PI / 2, frame: 'black', tilt: 0.025, lean: 0.045 },
  // la Virgen del Carmen, junto a la ventana: algo de humedad
  { file: 'virgen_del_carmen', kind: 'print', h: 0.44, pos: [2.75, 1.62, L.BED.z1], ry: Math.PI, frame: 'gilt', tilt: -0.015, lean: 0.04, tide: 0.12 },
  // la boda de los abuelos, encima de la silla del mantón
  { file: 'portrait_boda', kind: 'photo', h: 0.36, pos: [L.BED.x0, 1.6, -6.2], ry: Math.PI / 2, frame: 'black', mat: 0.05, tilt: 0.03, lean: 0.035 },
  // el Corazón de María, en el recodo del zaguán (la bombilla lo ahúma)
  { file: 'corazon_maria', kind: 'print', h: 0.36, pos: [-0.8, 1.64, L.ZAGUAN.z0], ry: 0, frame: 'gilt', tilt: -0.02, lean: 0.05, soot: 0.6 },
];

// Retratos y cuadros que monta house/pictures.js (w×h = tamaño del modelo de Poly Haven ya colgado)
export const WALL_FRAMES = [
  { id: 'comunion', pos: [3.88, 1.66, L.BED.z0], ry: 0, w: 0.385, h: 0.502, oval: true },
  { id: 'abuela', pos: [L.CORR.x1, 1.64, -3.0], ry: -Math.PI / 2, w: 0.385, h: 0.502, oval: true },
  { id: 'abuelo', pos: [L.CORR.x1, 1.66, -3.8], ry: -Math.PI / 2, w: 0.385, h: 0.502, oval: true },
  { id: 'animas', pos: [L.CORR.x0, 1.68, -5.6], ry: Math.PI / 2, w: 0.603, h: 0.464 },
  { id: 'sagrado', pos: [L.CORR.x1, 1.62, -7.2], ry: -Math.PI / 2, w: 0.464, h: 0.603 },
];

// Papel que forra el fondo de los cajones (debajo de lo que haya dentro)
export const DRAWER_PAPERS = {
  'drawer-nightstand': { file: 'periodico_1926', kind: 'paper' },
  'drawer-commode-door01': { file: 'pliego_animas', kind: 'paper' },
};

export const DECOR_IMAGES = [...new Set([...WALL_PRINTS, ...Object.values(DRAWER_PAPERS)].map((d) => d.file))];

// Perfiles en mm: [d, z, k] desde el canto de fuera (d = hacia dentro, z = altura sobre la
// pared; k = 1 arista que se roza, -1 fondo con mugre). Terminan en la vista, a 10 mm.
const mm = (pts) => pts.map(([d, z, k = 0]) => [d / 1000, z / 1000, k]);
const PROF = {
  // pino ebonizado: canto redondo, media caña y escalón para el filete dorado
  black: mm([[0, 0], [0, 13], [1, 16.5], [3, 19, 1], [6, 20.5, 1], [10, 20.5], [13, 19], [16, 16.5, -1], [19, 15, -1], [22, 15.5], [23.5, 15.8], [24, 13]]),
  fillet: mm([[23, 16.5], [24.3, 18, 1], [25.6, 18, 1], [26.6, 16], [27, 10]]),
  // dorada de escayola: junquillo, toro, escocia y contrafilete
  gilt: mm([[0, 0], [0, 11], [0.8, 14], [2.2, 16, 1], [3.5, 15.4, -1], [5, 17.5], [8, 21, 1], [12, 22.5, 1], [16, 21.5], [19, 19], [21, 16, -1], [22.5, 15, -1], [24, 16], [25.2, 17.4, 1], [26.4, 16.4], [27.2, 14], [28, 10]]),
};
const BAND = { black: 0.027, gilt: 0.028 }; // ancho de moldura hasta la vista

// Moldura barrida alrededor de un rectángulo w×h centrado; ingletes a 45° solos.
// UV: u = metros a lo largo, v = 0..1 por el perfil.
export function mouldingGeometry(w, h, profile, { crease = 0.75 } = {}) {
  const n = profile.length, arc = [0], segN = [];
  for (let i = 1; i < n; i++) {
    const td = profile[i][0] - profile[i - 1][0], tz = profile[i][1] - profile[i - 1][1], l = Math.hypot(td, tz) || 1e-6;
    arc.push(arc[i - 1] + l);
    segN.push([-tz / l, td / l]); // normal del tramo: (hacia dentro, hacia arriba)
  }
  const nAt = (i, s) => { // suaviza con el tramo vecino salvo en aristas vivas
    const a = segN[s], b = segN[s === i ? i - 1 : i];
    if (!b || a[0] * b[0] + a[1] * b[1] < crease) return a;
    const l = Math.hypot(a[0] + b[0], a[1] + b[1]);
    return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
  };
  const sides = [ // esquina de salida, dirección a lo largo, hacia dentro, largo
    [[-w / 2, -h / 2], [1, 0], [0, 1], w], [[w / 2, -h / 2], [0, 1], [-1, 0], h],
    [[w / 2, h / 2], [-1, 0], [0, -1], w], [[-w / 2, h / 2], [0, -1], [1, 0], h],
  ];
  const pos = [], nor = [], uv = [], idx = [];
  let u0 = 0;
  for (const [c, t, inw, len] of sides) {
    for (let s = 0; s < n - 1; s++) {
      const base = pos.length / 3;
      for (const i of [s, s + 1]) {
        const [d, z] = profile[i], [nd, nz] = nAt(i, s);
        for (const a of [d, len - d]) { // los dos extremos del lado, metidos d (inglete)
          pos.push(c[0] + t[0] * a + inw[0] * d, c[1] + t[1] * a + inw[1] * d, z);
          nor.push(inw[0] * nd, inw[1] * nd, nz);
          uv.push(u0 + a, arc[i] / arc[n - 1]);
        }
      }
      idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
    }
    u0 += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

// Textura de moldura (u a lo largo, se repite cada 0,5 m; v por el perfil). Dorado: pan de oro
// rozado en las aristas (asoma el bol rojo o el yeso), mugre en los fondos. Negro: laca gastada.
function mouldingTextures(profile, gilt, seed) {
  const W = 512, H = 64, rnd = mulberry32(seed), nz = valueNoise2D(seed + 1, 32);
  const cc = T.makeCanvas(W, H), oc = T.makeCanvas(W, H), c = cc.getContext('2d'), o = oc.getContext('2d');
  c.fillStyle = gilt ? '#a48548' : '#18120d';
  c.fillRect(0, 0, W, H);
  o.fillStyle = gilt ? 'rgb(255,92,230)' : 'rgb(255,84,0)'; // G = rugosidad, B = metal
  o.fillRect(0, 0, W, H);
  for (let i = 0; i < 120; i++) { // vetas, rayas y roces a lo largo
    c.fillStyle = gilt ? `rgba(70,48,20,${0.06 + rnd() * 0.12})` : `rgba(84,58,38,${0.05 + rnd() * 0.1})`;
    c.fillRect(rnd() * W, rnd() * H, 10 + rnd() * 70, 0.5 + rnd());
  }
  const n = profile.length, arc = [0];
  for (let i = 1; i < n; i++) arc.push(arc[i - 1] + Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]));
  // los roces y la mugre se pintan en capas aparte y se desenfocan de una vez: blandos, no rayas
  const wcc = T.makeCanvas(W, H), woc = T.makeCanvas(W, H), cw = wcc.getContext('2d'), ow = woc.getContext('2d');
  profile.forEach(([, , k], i) => {
    if (!k) return;
    const y = (1 - arc[i] / arc[n - 1]) * H; // flipY: v = 1 es la fila de arriba
    for (let x = 0; x < W; x++) {
      // dos ruidos: dónde se roza y cuánto se adelgaza el roce a lo largo (periodo 32 → sin costura)
      const t = fbm(nz, x / 16, i * 3.7, 3) * (0.82 + 0.36 * fbm(nz, x / 6, i * 3.7 + 5, 2));
      if (k > 0 && t > 0.55) { // rozado a parches: asoma el bol rojo y, donde más, el yeso
        const a = Math.min(1, (t - 0.55) / 0.2) ** 2;
        cw.fillStyle = gilt ? (t > 0.8 ? `rgba(196,182,150,${0.5 * a})` : `rgba(115,53,31,${0.7 * a})`) : `rgba(59,41,27,${0.6 * a})`;
        cw.fillRect(x, y - 2.5, 1, 5);
        ow.fillStyle = `rgba(255,170,0,${a})`;
        ow.fillRect(x, y - 2.5, 1, 5);
      } else if (k < 0) {
        cw.fillStyle = `rgba(30,22,12,${0.3 + 0.5 * t})`;
        cw.fillRect(x, y - 2, 1, 4);
        ow.fillStyle = `rgba(255,220,${gilt ? 60 : 0},${0.4 + 0.5 * t})`;
        ow.fillRect(x, y - 2, 1, 4);
      }
    }
  });
  c.filter = o.filter = 'blur(1.2px)';
  c.drawImage(wcc, 0, 0);
  o.drawImage(woc, 0, 0);
  c.filter = o.filter = 'none';
  const map = T.canvasTexture(cc, { repeat: [2, 1], aniso: 4 }), orm = T.canvasTexture(oc, { srgb: false, repeat: [2, 1], aniso: 4 });
  map.wrapT = orm.wrapT = THREE.ClampToEdgeWrapping;
  return { map, orm };
}

function frameMat(R, style) {
  const key = 'mould_' + style;
  if (!R.mats[key]) {
    const gilt = style === 'gilt';
    const t = mouldingTextures(PROF[style], gilt, gilt ? 61 : 67);
    R.mats[key] = new THREE.MeshStandardMaterial({
      name: key, map: t.map, roughnessMap: t.orm, metalnessMap: t.orm, roughness: 1, metalness: gilt ? 0.85 : 1,
    });
  }
  return R.mats[key];
}

// Cristal viejo: rugosidad (G) con pasadas de trapo, huellas junto a las esquinas de abajo y
// polvo fino por los bordes; mapa de polvo casi negro que solo se ve si la vela lo ilumina.
// G alto = cristal sucio: brillo más ancho y la llama reflejada más apagada.
function glassTextures(seed = 7) {
  const S = 256, rnd = mulberry32(seed);
  const rc = T.makeCanvas(S, S), r = rc.getContext('2d'), dc = T.makeCanvas(S, S), d = dc.getContext('2d');
  r.fillStyle = 'rgb(0,110,0)'; // limpio
  r.fillRect(0, 0, S, S);
  d.fillStyle = '#000';
  d.fillRect(0, 0, S, S);
  r.lineCap = 'round';
  for (let i = 0; i < 24; i++) { // pasadas de trapo en arco
    const a0 = rnd() * 6.28;
    r.strokeStyle = `rgba(0,${140 + rnd() * 50},0,${0.1 + rnd() * 0.15})`;
    r.lineWidth = 6 + rnd() * 18;
    r.beginPath(); r.arc(rnd() * S, rnd() * S, 40 + rnd() * 120, a0, a0 + 0.6 + rnd() * 1.6); r.stroke();
  }
  for (let i = 0; i < 8; i++) { // huellas de enderezarlo (en el canvas, abajo = y grande)
    const x = rnd() < 0.5 ? 12 + rnd() * 40 : S - 12 - rnd() * 40, y = S - 14 - rnd() * 70, a = rnd() * 3;
    r.strokeStyle = 'rgba(0,200,0,0.18)';
    r.lineWidth = 1.1;
    for (let k = 1; k < 8; k++) { r.beginPath(); r.ellipse(x, y, k * 1.5, k * 2, a, 0, 6.28); r.stroke(); }
  }
  const band = (ctx, rgb, a, w, side) => {
    const g = side === 'b' ? ctx.createLinearGradient(0, S, 0, S - w) : side === 't' ? ctx.createLinearGradient(0, 0, 0, w)
      : side === 'l' ? ctx.createLinearGradient(0, 0, w, 0) : ctx.createLinearGradient(S, 0, S - w, 0);
    g.addColorStop(0, `rgba(${rgb},${a})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  };
  for (const [s, w] of [['b', 14], ['t', 6], ['l', 6], ['r', 6]]) { // polvo que entra por el marco
    band(r, '0,200,0', 0.45, w, s);
    band(d, '48,44,38', 0.35, w, s);
  }
  for (let i = 0; i < 12; i++) { // motas
    const x = rnd() * S, y = rnd() * S, rr = 0.6 + rnd() * 1.3;
    d.fillStyle = `rgba(150,140,124,${0.06 + rnd() * 0.08})`;
    d.beginPath(); d.arc(x, y, rr, 0, 6.28); d.fill();
    r.fillStyle = 'rgba(0,170,0,0.5)';
    r.beginPath(); r.arc(x, y, rr + 0.6, 0, 6.28); r.fill();
  }
  return { rough: T.canvasTexture(rc, { srgb: false, aniso: 4 }), dust: T.canvasTexture(dc, { aniso: 4 }) };
}

// Cristal de todos los cuadros: negro + aditivo = solo suma reflejos (y polvo iluminado).
// El brillo de la luz puntual queda ancho y tenue (velo de cristal sucio); encima, la imagen de
// la llama de la vela de la mano reflejada como en un espejo: pequeña, nítida y a la profundidad
// justa en cada ojo (se calcula con el rayo reflejado; uFlame la pone la casa cada fotograma).
export function glassMat(R) {
  if (!R.mats.printGlass) {
    const t = glassTextures();
    const m = new THREE.MeshStandardMaterial({
      name: 'printGlass', color: 0xffffff, map: t.dust, roughnessMap: t.rough, roughness: 1, metalness: 0, // limpio ≈ 0,43
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    m.userData.noShadow = true;
    const flame = { uFlame: { value: new THREE.Vector3(0, -100, 0) }, uFlameCol: { value: new THREE.Color(0, 0, 0) } };
    m.userData.flame = flame;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, flame);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGW;\nvarying vec3 vGN;')
        .replace('#include <project_vertex>', `#include <project_vertex>
	vGW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
	vGN = normalize( mat3( modelMatrix ) * objectNormal );`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uFlame, uFlameCol;\nvarying vec3 vGW;\nvarying vec3 vGN;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	material.specularColor *= 0.3; // el brillo ancho, solo un velo (la llama va aparte, nítida)
	material.specularColorBlended *= 0.3;
	material.specularF90 *= 0.3;`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>
	{ // la llama reflejada
		vec3 N = normalize( vGN ), I = normalize( vGW - cameraPosition );
		if ( dot( I, N ) > 0.0 ) N = -N;
		vec3 Rf = reflect( I, N ), toF = uFlame - vGW;
		float tF = dot( toF, Rf );
		vec3 off = toF - Rf * tF; // separación entre la llama y el rayo reflejado
		// forma de llama: gota redonda abajo y en punta arriba; núcleo blanco y halo naranja
		float hF = -off.y; // > 0: el rayo pasa por la parte de arriba de la llama
		float wF = length( off.xz ) / max( 0.25, 1.0 - max( hF, 0.0 ) * 45.0 );
		float dF = length( vec2( wF, hF * ( hF > 0.0 ? 0.45 : 1.0 ) ) );
		float fres = min( 0.25, 0.04 + 0.96 * pow( 1.0 - saturate( dot( -I, N ) ), 5.0 ) );
		float clean = 1.0 - smoothstep( 0.45, 0.8, texelRoughness.g );
		float core = 1.0 - smoothstep( 0.001, 0.0042, dF ), halo = 1.0 - smoothstep( 0.0025, 0.011, dF );
		gl_FragColor.rgb += uFlameCol * fres * ( core + 0.05 * halo ) * ( 0.35 + 0.65 * clean ) * step( 0.0, tF );
	}`);
    };
    m.customProgramCacheKey = () => 'printGlass-v2';
    R.mats.printGlass = m;
  }
  return R.mats.printGlass;
}

// Papel abolsado por la humedad (bordes sujetos por el marco): la vela roza las ondas
function cockledPlane(w, h, amp, seed) {
  const g = new THREE.PlaneGeometry(w, h, 8, 10), p = g.attributes.position, rnd = mulberry32(seed);
  const ph = rnd() * 6, f1 = 9 + rnd() * 5, f2 = 7 + rnd() * 5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / w, y = p.getY(i) / h;
    const hold = Math.min(1, (0.5 - Math.abs(x)) * 8) * Math.min(1, (0.5 - Math.abs(y)) * 8);
    p.setZ(i, amp * hold * (0.6 * Math.sin(x * f1 + ph) * Math.cos(y * f2) + 0.4 * Math.sin((x + y) * 13 + ph * 2)));
  }
  g.computeVertexNormals();
  return g;
}

// Paspartú: cartón con la ventana cortada a bisel (asoma el alma blanca)
function passeGeometry(w, h, ow, oh, t = 0.0016) {
  const V2 = (x, y) => new THREE.Vector2(x, y);
  const sh = new THREE.Shape([V2(-w / 2, -h / 2), V2(w / 2, -h / 2), V2(w / 2, h / 2), V2(-w / 2, h / 2)]);
  const hw = ow / 2 + t, hh = oh / 2 + t;
  sh.holes.push(new THREE.Path([V2(-hw, -hh), V2(-hw, hh), V2(hw, hh), V2(hw, -hh)]));
  const top = new THREE.ShapeGeometry(sh), p = top.attributes.position, uv = top.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) / w + 0.5) * 0.94, (p.getY(i) / h + 0.5) * 0.94);
  top.translate(0, 0, t);
  const bevel = mouldingGeometry(ow + 2 * t, oh + 2 * t, [[0, t], [t, 0]]), bu = bevel.attributes.uv;
  for (let i = 0; i < bu.count; i++) bu.setXY(i, 0.985, 0.985); // el alma blanca (esquina de la textura)
  return mergeGeometries([top, bevel]);
}

function passeMat(R) {
  if (!R.mats.passe2) {
    const S = 256, c = T.makeCanvas(S, S), x = c.getContext('2d'), rnd = mulberry32(83);
    x.fillStyle = '#b6a382'; // crema amarillenta (el de antes, casi blanco, deslumbraba)
    x.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      const px = rnd() * S, py = rnd() * S, r = 10 + rnd() * 40, g = x.createRadialGradient(px, py, 0, px, py, r);
      g.addColorStop(0, `rgba(140,108,60,${0.06 + rnd() * 0.08})`);
      g.addColorStop(1, 'rgba(140,108,60,0)');
      x.fillStyle = g;
      x.fillRect(px - r, py - r, 2 * r, 2 * r);
    }
    for (let i = 0; i < 70; i++) { // foxing
      x.fillStyle = `rgba(120,76,38,${0.2 + rnd() * 0.4})`;
      x.beginPath(); x.arc(rnd() * S, rnd() * S, 0.5 + rnd() * rnd() * 2.5, 0, Math.PI * 2); x.fill();
    }
    x.fillStyle = '#e2d9c6'; // alma blanca del cartón (u, v ≈ 0,985)
    x.fillRect(S * 0.96, 0, S * 0.04, S * 0.04);
    R.mats.passe2 = new THREE.MeshStandardMaterial({ name: 'passePartout', map: T.canvasTexture(c, { aniso: 4 }), roughness: 0.95 });
  }
  return R.mats.passe2;
}

// Cuelga `body` (centro del marco en su origen, trasera en z = 0, frente a +z) de un clavo con
// un cordón a dos hembrillas: arriba se separa de la pared (lean) y, torcido (tilt), gira en el
// clavo. Devuelve un grupo con origen en el centro del marco, en la pared.
const HUNG = []; // lo colgado (para sus sombras con la vela de la mano)
export function hangFromNail(R, body, { w, h, lean = 0.05, tilt = 0, nailUp = 0.09, eyeDown = 0.22, eyeX = w / 2 - 0.022, oval = false, depth = 0.022 } = {}) {
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const root = new THREE.Group(), nailP = new THREE.Group(), leanP = new THREE.Group();
  nailP.position.y = h / 2 + nailUp;
  nailP.rotation.z = tilt;
  leanP.position.y = -(nailUp + h); // canto de abajo, apoyado en la pared
  leanP.rotation.x = lean;
  body.position.set(0, h / 2, 0.001);
  root.add(nailP);
  nailP.add(leanP);
  leanP.add(body);
  root.updateMatrixWorld(true);
  const nail = V3(0, 0.0015, 0.008); // el cordón apoya en la caña
  for (const s of [-1, 1]) {
    const eye = nailP.worldToLocal(body.localToWorld(V3(s * eyeX, h / 2 - h * eyeDown, 0.003)));
    const dv = nail.clone().sub(eye), len = dv.length();
    // mismo material que las ramas secas del zaguán: ya está en un lote, no añade llamadas
    const cord = mesh(new THREE.CylinderGeometry(0.0013, 0.0013, len, 5, 1, true), R.mats.branch);
    cord.position.copy(eye).addScaledVector(dv, 0.5);
    cord.quaternion.setFromUnitVectors(V3(0, 1, 0), dv.normalize());
    nailP.add(cord);
  }
  nailP.add(mesh(new THREE.CylinderGeometry(0.0034, 0.0034, 0.0018, 8), R.simple.iron, 0, 0, 0.0125, { rx: Math.PI / 2 }));
  nailP.add(mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 0.012, 5, 1, true), R.simple.iron, 0, 0, 0.006, { rx: Math.PI / 2 }));
  root.userData.size = [w, h];
  // separación media del canto que hace sombra: lo que se separa por arriba y medio grueso
  HUNG.push({ root, w, h, oval, gap: 0.001 + Math.sin(lean) * h * 0.5 + depth * 0.5 });
  return root;
}

// Sombras de los cuadros con la vela de la mano. La vela no proyecta sombras de verdad (en las
// Quest sería carísimo), así que detrás de cada cuadro hay, sobre la pared, una mancha suave
// que se aparta de la llama y crece al acercarla, como su sombra. Una sola llamada de dibujo.
export function frameShadows() {
  if (!HUNG.length) return null;
  // atlas: rectángulo suave a la izquierda, óvalo a la derecha (en rojo = cuánto tapa)
  const c = T.makeCanvas(256, 128), x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, 256, 128);
  x.filter = 'blur(4px)';
  x.fillStyle = '#fff';
  x.fillRect(20, 20, 88, 88);
  x.beginPath();
  x.ellipse(192, 64, 44, 44, 0, 0, Math.PI * 2);
  x.fill();
  const K = 128 / 88; // el cuadro ocupa 88 px de cada mitad
  const mat = new THREE.MeshBasicMaterial({
    name: 'frameShadow', map: T.canvasTexture(c, { srgb: false, aniso: 1 }),
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
  });
  mat.onBeforeCompile = (sh) => { // instanceColor: r = opacidad, g = 1 óvalo / 0 rectángulo
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <map_fragment>', `vec2 auv = vec2( vMapUv.x * 0.5 + 0.5 * step( 0.5, vColor.g ), vMapUv.y );
	diffuseColor = vec4( 0.0, 0.0, 0.0, texture2D( map, auv ).r * vColor.r );`)
      .replace('#include <color_fragment>', '');
  };
  mat.customProgramCacheKey = () => 'frameShadow-v1';
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, HUNG.length);
  im.name = 'frameShadows';
  im.frustumCulled = false;
  im.castShadow = im.receiveShadow = false;
  im.renderOrder = 1;
  im.userData.dynamic = true;
  const m4 = new THREE.Matrix4(), lp = new THREE.Vector3(), col = new THREE.Color();
  HUNG.forEach((f, i) => { im.setMatrixAt(i, m4.makeScale(0, 0, 0)); im.setColorAt(i, col.setRGB(0, f.oval ? 1 : 0, 0)); });
  // light: posición de la llama en el mundo; k: 0 apagada … 1 encendida (con su parpadeo)
  const update = (light, k) => {
    for (let i = 0; i < HUNG.length; i++) {
      const f = HUNG[i];
      if (!f.mw) { f.root.updateWorldMatrix(true, false); f.mw = f.root.matrixWorld.clone(); f.inv = f.mw.clone().invert(); }
      lp.copy(light).applyMatrix4(f.inv); // la llama vista desde el cuadro (z: fuera de la pared)
      const d = f.gap, lz = lp.z, dist = lp.length();
      let op = 0, s = 1, ox = 0, oy = 0;
      if (k > 0 && lz > d + 0.03) {
        op = 0.6 * k * Math.min(1, lz / dist) * Math.min(1, (0.7 / dist) ** 2);
        s = lz / (lz - d);
        ox = (-lp.x * d) / (lz - d);
        oy = (-lp.y * d) / (lz - d);
      }
      m4.makeScale(f.w * s * K, f.h * s * K, 1).setPosition(ox, oy, 0.0008).premultiply(f.mw);
      im.setMatrixAt(i, m4);
      im.setColorAt(i, col.setRGB(op, f.oval ? 1 : 0, 0));
    }
    im.instanceMatrix.needsUpdate = true;
    im.instanceColor.needsUpdate = true;
  };
  return { mesh: im, update };
}

// La vela de la mano en los cuadros: su llama reflejada en los cristales y las sombras
export function candleOnPictures(R, shadows, flamePos, k) {
  const fl = R.mats.printGlass?.userData.flame;
  if (fl) {
    fl.uFlame.value.copy(flamePos);
    // una llama reflejada brilla decenas de veces más que el papel que alumbra: el núcleo, blanco
    fl.uFlameCol.value.setRGB(1, 0.62, 0.28).multiplyScalar(300 * k);
  }
  shadows?.update(flamePos, k);
}

// Estampa o foto enmarcada. Origen: centro del marco en la pared.
export function framedPicture(R, tex, { h = 0.4, frame = 'black', mat = 0, tilt = 0, lean = 0.06, seed = 1 } = {}) {
  const style = frame === 'gilt' ? 'gilt' : 'black', b = BAND[style];
  const aspect = tex.userData?.aspect || 0.75;
  const ih = h - 2 * b - 2 * mat, iw = ih * aspect; // lo que se ve de la imagen
  const w = iw + 2 * b + 2 * mat;
  const ow = w - 2 * b, oh = h - 2 * b, lap = 0.004; // vista del marco y lo que se mete bajo el labio
  const zG = 0.0092; // cristal, justo bajo el labio (que baja hasta 10 mm)
  const body = new THREE.Group();
  body.add(mesh(mouldingGeometry(w, h, PROF[style]), frameMat(R, style)));
  if (style === 'black') body.add(mesh(mouldingGeometry(w, h, PROF.fillet), R.simple.gold)); // filete dorado
  let zP = zG - 0.0028, amp = 0.0015, pw = ow + 2 * lap, ph = oh + 2 * lap;
  if (mat > 0) {
    body.add(mesh(passeGeometry(pw, ph, iw, ih), passeMat(R), 0, 0, zG - 0.0028));
    zP = zG - 0.0034; amp = 0.0003; pw = iw + 0.008; ph = ih + 0.008; // la foto, detrás de la ventana
  }
  const pm = new THREE.MeshStandardMaterial({ name: 'print', map: tex, roughness: 0.9 }); // papel mate: el brillo es del cristal
  pm.userData.noShadow = true;
  body.add(mesh(cockledPlane(pw, ph, amp, seed), pm, 0, 0, zP));
  const gg = new THREE.PlaneGeometry(ow + 2 * lap, oh + 2 * lap), guv = gg.attributes.uv;
  if (seed % 2) for (let i = 0; i < guv.count; i++) guv.setX(i, 1 - guv.getX(i)); // otras huellas
  body.add(mesh(gg, glassMat(R), 0, 0, zG));
  return hangFromNail(R, body, { w, h, lean, tilt });
}

// Cuelga las estampas y fotos. put(obj, x, y, z, ry) es el de house/context.js.
export function hangPrints(R, imgs, put) {
  let n = 0;
  WALL_PRINTS.forEach((d, i) => {
    const img = imgs[d.file];
    if (!img) return;
    const tex = T.agedImageTexture(img, { kind: d.kind, seed: 300 + i * 17, max: 512, tide: d.tide || 0, soot: d.soot ?? 0.35 });
    put(framedPicture(R, tex, { ...d, seed: 300 + i }), d.pos[0], d.pos[1], d.pos[2], d.ry);
    n++;
  });
  return n;
}

// Sombras de contacto para wallOverlay: lo que cuelga sobre el muro A→B ([x, z]),
// en coordenadas de la pared (s desde A, y desde y0).
export function hangsOn(A, B, y0 = 0) {
  const dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
  const prints = WALL_PRINTS.map((d) => {
    const b = BAND[d.frame] || BAND.black, m = d.mat || 0;
    return { pos: d.pos, w: (d.h - 2 * b - 2 * m) * (d.aspect || 0.75) + 2 * b + 2 * m, h: d.h };
  });
  const out = [];
  for (const f of [...WALL_FRAMES, ...prints]) {
    const px = f.pos[0] - A[0], pz = f.pos[2] - A[1];
    const s = px * ux + pz * uz, d = -px * uz + pz * ux; // a lo largo / hacia dentro del cuarto
    if (d > -0.01 && d < 0.03 && s > 0 && s < len) out.push({ s, y: f.pos[1] - y0, w: f.w, h: f.h, oval: f.oval });
  }
  return out;
}

// El cristal abombado de los retratos: sus UV (un trozo del atlas) pasan a 0..1
export function prepOvalGlass(model) {
  model.traverse((o) => {
    if (!o.isMesh || !/glass/i.test(o.material.name) || o.geometry.userData.uv01) return;
    const uv = o.geometry.attributes.uv;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < uv.count; i++) { u0 = Math.min(u0, uv.getX(i)); u1 = Math.max(u1, uv.getX(i)); v0 = Math.min(v0, uv.getY(i)); v1 = Math.max(v1, uv.getY(i)); }
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - u0) / (u1 - u0), 1 - (uv.getY(i) - v0) / (v1 - v0)); // glTF: v hacia abajo
    o.geometry.userData.uv01 = true;
  });
}

// Todos los cristales en una sola malla (el StaticBatcher deja fuera las transparentes).
// renderOrder alto: se suman al final, sobre lo ya pintado.
export function batchGlass(root, mat) {
  const b = new StaticBatcher(), list = [];
  root.traverse((o) => { if (o.isMesh && o.material === mat) list.push(o); });
  for (const o of list) { b.add(o); o.parent.remove(o); }
  for (const m of b.build(root)) { m.renderOrder = 2; m.receiveShadow = false; m.name = 'batch:glass'; }
}

// Altura (local al cajón) de su fondo interior: rayo hacia abajo desde arriba del centro
export function drawerFloorY(node, box) {
  node.updateWorldMatrix(true, true);
  const meshes = [];
  node.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const top = node.localToWorld(new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y + 0.01, (box.min.z + box.max.z) / 2));
  const hit = new THREE.Raycaster(top, new THREE.Vector3(0, -1, 0), 0, 2).intersectObjects(meshes, false)[0];
  const y = hit ? node.worldToLocal(hit.point.clone()).y : NaN;
  // si el rayo choca con una tapa (cajón macizo) o no choca, nos quedamos con el fondo de la caja
  return Number.isFinite(y) && y < box.min.y + 0.5 * (box.max.y - box.min.y) ? y : null;
}

// Forra el fondo de un cajón. node = nodo del cajón (se mueve con él); box = su caja local.
export function linePaper(node, box, img, { kind = 'paper', seed = 1, scale = 1, floorY = null } = {}) {
  if (!img) return null;
  const tex = T.agedImageTexture(img, { kind, seed, max: 512 });
  const sx = (box.max.x - box.min.x) * 0.8, sz = (box.max.z - box.min.z) * 0.72;
  // cabe en el fondo sin deformar la imagen (recortada por la propia caja)
  const aspect = tex.userData.aspect;
  let pw = sx, ph = sx / aspect;
  if (ph > sz) { ph = sz; pw = sz * aspect; }
  const geo = new THREE.PlaneGeometry(pw, ph, 6, 6);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 40 + p.getY(i) * 23) * 0.0008); // papel arrugado
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ name: 'drawerPaper', map: tex, roughness: 0.92, side: THREE.DoubleSide }));
  m.rotation.set(-Math.PI / 2, 0, 0.04);
  m.scale.setScalar(scale);
  const k = 1 / Math.max(0.01, node.getWorldScale(new THREE.Vector3()).y); // 1 mm "de mundo" en unidades del cajón
  m.position.set((box.min.x + box.max.x) / 2, (floorY ?? box.min.y + 0.01) + 0.0015 * k, (box.min.z + box.max.z) / 2);
  m.receiveShadow = true;
  node.add(m);
  return m;
}
