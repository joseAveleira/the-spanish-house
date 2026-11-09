// Modelos CC0 de Poly Haven (public/assets/models). Se cargan una vez y se
// clonan (las copias comparten geometría y materiales).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const MODEL_LIST = [
  'old_bed_frame', 'painted_wooden_nightstand', 'GothicCommode_01', 'GothicCabinet_01', 'Rockingchair_01',
  'vintage_grandfather_clock_01', 'alarm_clock_01', 'hanging_picture_frame_03', 'fancy_picture_frame_01',
  'ornate_mirror_01', 'jug_01', 'pull_chain_light_socket', 'lightbulb_01', 'painted_wooden_bench',
  'antique_ceramic_vase_01', 'vintage_suitcase', 'spinning_wheel_01', 'round_spectacles', 'vintage_oil_lamp',
];

const glassMat = () => new THREE.MeshStandardMaterial({
  name: 'glassLite', color: 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false,
});

export async function loadModels(manager, aniso) {
  const loader = new GLTFLoader(manager);
  const out = {};
  await Promise.all(MODEL_LIST.map(async (slug) => {
    const gltf = await loader.loadAsync(`assets/models/${slug}/${slug}_1k.gltf`);
    const root = gltf.scene;
    root.name = slug;
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const fix = (m) => {
        for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) if (m[k]) m[k].anisotropy = aniso;
        // transmisión/clearcoat obligan a renders extra: se sustituyen por cristal simple
        if ((m.isMeshPhysicalMaterial && (m.transmission > 0 || m.clearcoat > 0)) || /glass/i.test(m.name)) {
          const g = glassMat();
          g.name = m.name;
          o.castShadow = false;
          return g;
        }
        if (m.transparent) o.castShadow = false;
        return m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
    });
    out[slug] = root;
  }));
  return out;
}

export function findByName(root, re) {
  let found = null;
  root.traverse((o) => { if (!found && re.test(o.name)) found = o; });
  return found;
}

export function findMaterialMesh(root, re) {
  const res = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m, i) => { if (re.test(m.name)) res.push({ mesh: o, index: Array.isArray(o.material) ? i : -1, material: m }); });
  });
  return res;
}

// Sustituye un material (por nombre) solo en esta copia del modelo
export function replaceMaterial(root, re, make) {
  for (const { mesh, index, material } of findMaterialMesh(root, re)) {
    const nm = make(material);
    if (index >= 0) {
      const arr = mesh.material.slice();
      arr[index] = nm;
      mesh.material = arr;
    } else mesh.material = nm;
  }
}

// ¿Hacia dónde está el cabecero? (la parte más alta del armazón)
export function headboardSign(root) {
  let sum = 0, n = 0;
  root.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 7) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      if (v.y > 1.0) { sum += v.z; n++; }
    }
  });
  return n ? Math.sign(sum / n) : 1;
}

// Altura del somier: lo más alto de los largueros en la zona central
export function bedSupportHeight(root) {
  let maxY = 0;
  root.updateWorldMatrix(true, true);
  const v = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 3) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      if (Math.abs(v.z) < 0.6 && v.y < 0.8) maxY = Math.max(maxY, v.y);
    }
  });
  return maxY;
}

// Modelos hechos con Blender (tools/blender → public/assets/blender). Son opcionales:
// si alguno falta o falla, se devuelve null y la casa usa la versión procedural.
export const BLENDER_LIST = ['doll', 'virgin', 'corpus', 'bedspread', 'mirror_cloth', 'towel', 'shawl', 'coat_figure', 'trophies', 'underbed_head', 'typewriter'];

export async function loadOptionalModels(manager, aniso, list = BLENDER_LIST) {
  const loader = new GLTFLoader(manager);
  const out = {};
  await Promise.all(list.map(async (name) => {
    try {
      const gltf = await loader.loadAsync(`assets/blender/${name}.glb`);
      const root = gltf.scene;
      root.name = name;
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        const fix = (mat) => {
          for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) if (mat[k]) mat[k].anisotropy = aniso;
          if (mat.alphaTest > 0) mat.alphaToCoverage = true; // flecos y encajes sin dientes de sierra (MSAA)
          if (mat.isMeshPhysicalMaterial) {
            const s = new THREE.MeshStandardMaterial();
            THREE.MeshStandardMaterial.prototype.copy.call(s, mat);
            s.name = mat.name;
            return s;
          }
          return mat;
        };
        o.material = Array.isArray(o.material) ? o.material.map(fix) : fix(o.material);
      });
      out[name] = root;
    } catch (e) {
      out[name] = null;
    }
  }));
  return out;
}

export const loadImage = (url) => new Promise((res) => {
  const im = new Image();
  im.onload = () => res(im.naturalWidth > 0 ? im : null);
  im.onerror = () => res(null);
  im.src = url;
});
