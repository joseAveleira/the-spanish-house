import * as THREE from 'three';
import { CFG } from '../config.js';
import { OVL_GAIN, plasterWaveNormal, plasterGrainNormal } from './textures.js';

// Biblioteca de materiales PBR (texturas CC0 de Poly Haven en public/assets/textures).
// Las UV de la arquitectura van en metros; `tile` = metros que ocupa una repetición.
export function createMaterialLibrary(renderer, manager) {
  const loader = new THREE.TextureLoader(manager);
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const bases = new Map();
  const sets = new Map();
  const pending = [];

  function load(url) {
    let done;
    pending.push(new Promise((r) => { done = r; }));
    return loader.load(url, () => done(), undefined, () => { console.warn('No se pudo cargar', url); done(); });
  }

  function baseSet(slug) {
    if (bases.has(slug)) return bases.get(slug);
    const p = `assets/textures/${slug}/`;
    const set = {
      map: load(p + 'diff.jpg'),
      normalMap: load(p + 'nor.jpg'),
      arm: load(p + 'arm.jpg'),
    };
    set.map.colorSpace = THREE.SRGBColorSpace;
    for (const t of Object.values(set)) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
    }
    bases.set(slug, set);
    return set;
  }

  // Copias que comparten imagen (una sola subida a GPU) con su propia escala.
  function pbr(slug, tile = 1) {
    const key = `${slug}@${tile}`;
    if (sets.has(key)) return sets.get(key);
    const b = baseSet(slug);
    const s = {};
    for (const [k, t] of Object.entries(b)) {
      const c = t.clone();
      c.repeat.set(1 / tile, 1 / tile);
      s[k] = c;
    }
    sets.set(key, s);
    return s;
  }

  function standard(slug, o = {}) {
    const { tile = 1, color = 0xffffff, roughness = 1, metalness = 0, normalScale = 1, noMap = false, name } = o;
    const t = pbr(slug, tile);
    const m = new THREE.MeshStandardMaterial({
      map: noMap ? null : t.map,
      normalMap: t.normalMap,
      roughnessMap: t.arm,
      roughness,
      metalness,
      color,
    });
    m.normalScale.set(normalScale, normalScale);
    m.name = name || slug;
    return m;
  }

  return { pbr, standard, aniso, ready: () => Promise.all(pending) };
}

// Ondulación del enlucido: una textura pequeña compartida. La tesela no es múltiplo
// de las PBR (1,6-2,2 m) para que no se vea el patrón.
const WAVE_TILE = 2.3; // metros por repetición
const WAVE_SLOPE = 0.1; // pendiente con waves = 1: ~2° lo normal, ~6° en los picos
let waveTex = null;
// Grano fino de la cal (de cerca): tesela de 25 cm, se desvanece entre 0,6 y 2,2 m
const GRAIN_TILE = 0.25;
let grainTex = null;

// normal_fragment_maps con el relieve atenuado bajo pintura satinada y la ondulación
const NORMAL_MAPS = THREE.ShaderChunk.normal_fragment_maps.replace(
  'mapN.xy *= normalScale;',
  `mapN.xy *= normalScale * mix( uPaintRelief, 1.0, smoothstep( 0.5, 1.0, ovlTex.a ) );
	#ifdef OVL_WAVES
		mapN.xy += ( texture2D( uWave, vNormalMapUv * uWaveScale ).xy * 2.0 - 1.0 ) * uWaveAmt;
	#endif
	#ifdef OVL_DETAIL
		mapN.xy += ( texture2D( uGrain, vNormalMapUv * uGrainScale ).xy * 2.0 - 1.0 ) * uGrainAmt * ( 1.0 - smoothstep( 0.6, 2.2, length( vViewPosition ) ) );
	#endif`,
);
if (!NORMAL_MAPS.includes('uPaintRelief')) console.warn('withOverlay: three cambió normal_fragment_maps (sin relieve extra)');

// Añade a un material estándar una textura multiplicadora con su propio juego de UV
// (atributo `uvOverlay`): manchas, pintura, suciedad... únicas por pared.
// El ALFA del overlay multiplica la rugosidad (1 = como el material): cera, esmalte...
// Opciones (por defecto, material.userData.ovl):
//   roughness   base del material (el alfa la baja)
//   cavity      cuánto oscurece el AO del ARM (juntas, poros); aoMean mantiene el brillo medio
//   waves       ondulación del enlucido (0 = nada)
//   detail      grano fino de cerca (0 = nada)
//   paintRelief relieve que queda bajo pintura satinada
//   envSpec     reflejo del mapa de entorno (envMapIntensity no vale con scene.environment)
export function withOverlay(material, overlayTex, name, opts = {}) {
  const m = material.clone();
  m.name = name || material.name + '+ovl';
  m.userData.overlay = overlayTex;
  const o = { cavity: 0.5, aoMean: 0.96, waves: 0, detail: 0, paintRelief: 1, envSpec: 1, ...material.userData.ovl, ...opts };
  if (o.roughness != null) m.roughness = o.roughness;
  const waves = CFG.quality !== 'low' && o.waves > 0 && !!m.normalMap;
  if (waves) {
    waveTex ||= plasterWaveNormal();
    m.defines = { ...m.defines, OVL_WAVES: '' }; // conserva STANDARD
  }
  const detail = CFG.quality !== 'low' && o.detail > 0 && !!m.normalMap;
  if (detail) {
    grainTex ||= plasterGrainNormal();
    m.defines = { ...m.defines, OVL_DETAIL: '' };
  }
  const tile = m.normalMap ? 1 / m.normalMap.repeat.x : 1;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      uOverlay: { value: overlayTex },
      uOverlayGain: { value: OVL_GAIN },
      uCavity: { value: o.cavity },
      uCavNorm: { value: 1 / (1 - (1 - o.aoMean) * o.cavity) },
      uPaintRelief: { value: o.paintRelief },
      uEnvSpec: { value: o.envSpec },
      uWave: { value: waveTex },
      uWaveScale: { value: tile / WAVE_TILE },
      uWaveAmt: { value: o.waves * WAVE_SLOPE },
      uGrain: { value: grainTex },
      uGrainScale: { value: tile / GRAIN_TILE },
      uGrainAmt: { value: o.detail },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uvOverlay;\nvarying vec2 vUvOverlay;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n\tvUvOverlay = uvOverlay;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uOverlay;
uniform float uOverlayGain, uCavity, uCavNorm, uPaintRelief, uEnvSpec;
varying vec2 vUvOverlay;
#ifdef OVL_WAVES
uniform sampler2D uWave;
uniform float uWaveScale, uWaveAmt;
#endif
#ifdef OVL_DETAIL
uniform sampler2D uGrain;
uniform float uGrainScale, uGrainAmt;
#endif`)
      .replace('#include <map_fragment>', `#include <map_fragment>
	vec4 ovlTex = texture2D( uOverlay, vUvOverlay );
	vec3 ovlMul = ovlTex.rgb * uOverlayGain;
	diffuseColor.rgb *= ovlMul;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	roughnessFactor *= ovlTex.a; // cera, esmalte o roces pintados en el alfa
	float ovlCav = 1.0;
	#ifdef USE_ROUGHNESSMAP
		ovlCav = mix( 1.0, texelRoughness.r, uCavity ); // juntas y poros: canal R del ARM (ya leído)
		diffuseColor.rgb *= ovlCav * uCavNorm;
	#endif`)
      .replace('#include <normal_fragment_maps>', `${NORMAL_MAPS}
	{ // antidestellos en VR: si la normal cambia mucho entre píxeles, brillo más ancho
		vec3 nDx = dFdx( normal ), nDy = dFdy( normal );
		float k2 = min( 0.5 * ( dot( nDx, nDx ) + dot( nDy, nDy ) ), 0.18 );
		float a2 = pow2( pow2( min( roughnessFactor, 1.0 ) ) );
		roughnessFactor = sqrt( sqrt( saturate( a2 + k2 ) ) );
	}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	{ // oclusión especular: rincones, bajo muebles y juntas no brillan
		float occ = smoothstep( 0.02, 0.3, max( ovlMul.r, max( ovlMul.g, ovlMul.b ) ) ) * ovlCav;
		material.specularColor *= occ;
		material.specularColorBlended *= occ;
		material.specularF90 *= occ;
	}`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
	#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
		radiance *= uEnvSpec; // el entorno se capturó en el dormitorio: que no moje los suelos
	#endif`);
  };
  m.customProgramCacheKey = () => 'overlay-v2' + (waves ? 'w' : '') + (detail ? 'd' : '');
  return m;
}

// Materiales sencillos de uso común
export function simpleMaterials() {
  return {
    iron: new THREE.MeshStandardMaterial({ name: 'iron', color: 0x1d1b19, roughness: 0.55, metalness: 0.85 }),
    rustyIron: new THREE.MeshStandardMaterial({ name: 'rustyIron', color: 0x2a221c, roughness: 0.75, metalness: 0.6 }),
    brass: new THREE.MeshStandardMaterial({ name: 'brass', color: 0x9c7a3c, roughness: 0.38, metalness: 0.95 }),
    gold: new THREE.MeshStandardMaterial({ name: 'gold', color: 0xb08d3c, roughness: 0.42, metalness: 0.9 }),
    silver: new THREE.MeshStandardMaterial({ name: 'silver', color: 0xb9b2a4, roughness: 0.45, metalness: 0.9 }),
    enamelWhite: new THREE.MeshStandardMaterial({ name: 'enamelWhite', color: 0xcfcac0, roughness: 0.25 }),
    enamelBlue: new THREE.MeshStandardMaterial({ name: 'enamelBlue', color: 0x1b2f5c, roughness: 0.25 }),
    wax: new THREE.MeshStandardMaterial({ name: 'wax', color: 0xefe4cc, roughness: 0.55, emissive: 0xc8742a, emissiveIntensity: 0.32 }),
    wick: new THREE.MeshStandardMaterial({ name: 'wick', color: 0x0d0a08, roughness: 1 }),
    blackCloth: new THREE.MeshStandardMaterial({ name: 'blackCloth', color: 0x0e0d0d, roughness: 0.92 }),
    porcelain: new THREE.MeshStandardMaterial({ name: 'porcelain', color: 0xe8e2d4, roughness: 0.3 }),
    darkWood: new THREE.MeshStandardMaterial({ name: 'darkWood', color: 0x2a1a10, roughness: 0.55 }),
    hair: new THREE.MeshStandardMaterial({ name: 'hair', color: 0x140e0b, roughness: 0.5 }),
    rope: new THREE.MeshStandardMaterial({ name: 'rope', color: 0x8a7350, roughness: 1 }),
    zinc: new THREE.MeshStandardMaterial({ name: 'zinc', color: 0x8f918c, roughness: 0.55, metalness: 0.8 }),
    void: new THREE.MeshBasicMaterial({ name: 'void', color: 0x000000 }),
  };
}
