// Pelaje por capas ("shells"): copias de una malla con huesos desplazadas unos
// milímetros a lo largo de la normal; cada capa solo deja ver las hebras (un ruido por
// téxel) que llegan a su altura, y la máscara (R = largo, G = densidad) decide dónde
// hay pelo. Sin transparencia ordenada ni sombras: barato en Quest.
import * as THREE from 'three';
import { makeCanvas, canvasTexture } from '../world/textures.js';
import { mulberry32 } from '../lib/noise.js';

let strandTex = null;
function strandTexture() {
  if (strandTex) return strandTex;
  const S = 256, c = makeCanvas(S, S), x = c.getContext('2d'), img = x.createImageData(S, S), r = mulberry32(7);
  for (let i = 0; i < S * S; i++) {
    const v = Math.pow(r(), 1.4) * 255; // muchas hebras cortas, pocas largas
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
    img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  strandTex = canvasTexture(c, { srgb: false, repeat: [1, 1], aniso: 1 });
  return strandTex;
}

// mesh: SkinnedMesh con mapa de color. mask: textura RGBA en sus mismas UV.
export function addFurShells(mesh, { count = 5, length = 0.0025, mask, scale = 7, darken = 0.5 } = {}) {
  if (!mesh?.isSkinnedMesh || !mesh.material?.map || count <= 0) return [];
  const shells = [];
  for (let i = 1; i <= count; i++) {
    const h = i / count;
    const m = mesh.material.clone();
    m.name = `${mesh.material.name || 'fur'}-shell${i}`;
    m.transparent = false;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uShellOff = { value: length * h };
      sh.uniforms.uShellH = { value: h };
      sh.uniforms.uStrand = { value: strandTexture() };
      sh.uniforms.uFurMask = { value: mask || null };
      sh.uniforms.uStrandScale = { value: scale };
      sh.uniforms.uDarken = { value: darken };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uShellOff;')
        .replace('#include <skinning_vertex>', '#include <skinning_vertex>\n\ttransformed += normalize( objectNormal ) * uShellOff;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uShellH;\nuniform float uStrandScale;\nuniform float uDarken;\nuniform sampler2D uStrand;\nuniform sampler2D uFurMask;')
        .replace('#include <map_fragment>', `#include <map_fragment>
\tvec4 furM = texture2D( uFurMask, vMapUv );
\tfloat strand = texture2D( uStrand, vMapUv * uStrandScale ).r;
\tif ( uShellH > furM.r || strand < uShellH * 0.85 + ( 1.0 - furM.g ) * 0.45 ) discard;
\tdiffuseColor.rgb *= mix( uDarken, 1.0, uShellH );`);
    };
    m.customProgramCacheKey = () => 'fur-shell-v1';
    const s = new THREE.SkinnedMesh(mesh.geometry, m);
    s.name = `${mesh.name}-fur${i}`;
    s.bindMode = mesh.bindMode;
    s.bind(mesh.skeleton, mesh.bindMatrix);
    s.position.copy(mesh.position);
    s.quaternion.copy(mesh.quaternion);
    s.scale.copy(mesh.scale);
    s.frustumCulled = false;
    s.castShadow = false;
    s.receiveShadow = false;
    mesh.parent.add(s);
    shells.push(s);
  }
  return shells;
}
