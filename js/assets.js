// Sketchfab GLB Asset Loader with auto-normalization and graceful procedural fallback
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map();

export const SKETCHFAB_MANIFEST = {
  kunti: {
    url: './assets/models/kuntilanak.glb',
    targetHeight: 2.35,
    rotY: 0,
    credit: 'Ghost Woman in White Dress (Mint.gg, CC0 1.0)',
    source: 'https://mint.gg/free-3d-models/ghost-woman-in-white-dress',
  },
  pocong: {
    url: './assets/models/pocong.glb',
    targetHeight: 2.0,
    rotY: 0,
    credit: 'Wrapped Mummy Figure (Mint.gg, CC0 1.0)',
    source: 'https://mint.gg/free-3d-models/wrapped-mummy-figure',
  },
  genderuwo: {
    url: './assets/models/genderuwo.glb',
    targetHeight: 3.1,
    rotY: 0,
    credit: 'Bigfoot Sasquatch Creature (Mint.gg, CC0 1.0)',
    source: 'https://mint.gg/free-3d-models/bigfoot-sasquatch-creature',
  },
  house: {
    url: './assets/models/house.glb',
    targetHeight: 5.2,
    rotY: 0,
    credit: 'Malay Kampung House (Mint.gg, CC0 1.0)',
    source: 'https://mint.gg/free-3d-models/malay-kampung-house',
  },
  mosque: {
    url: './assets/models/mosque.glb',
    targetHeight: 11.5,
    rotY: 0,
    credit: 'Masjid Nabawi Green Dome (Mint.gg, CC0 1.0)',
    source: 'https://mint.gg/free-3d-models/masjid-nabawi-green-dome',
  },
  motor: {
    url: './assets/models/motor.glb',
    targetHeight: 1.35,
    rotY: 0,
    credit: 'Black Moped (Mint.gg, CC0 1.0)',
    source: 'https://mint.gg/free-3d-models/black-moped',
  },
  player: {
    url: './assets/models/player.glb',
    targetHeight: 1.85,
    rotY: Math.PI,
    credit: 'Player Character (optional GLB)',
    source: '',
  },
};

export const loadedAssets = new Set();

async function fetchGLTF(url) {
  if (cache.has(url)) return cache.get(url);
  try {
    const res = await fetch(url, { method: 'HEAD' });
    if (!res.ok) {
      cache.set(url, null);
      return null;
    }
  } catch {
    cache.set(url, null);
    return null;
  }

  return new Promise((resolve) => {
    loader.load(
      url,
      (gltf) => {
        cache.set(url, gltf);
        resolve(gltf);
      },
      undefined,
      () => {
        cache.set(url, null);
        resolve(null);
      }
    );
  });
}

function normalizeModel(root, targetHeight, rotY = 0) {
  root.rotation.y = rotY;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  if (size.y > 0.001) {
    const s = targetHeight / size.y;
    root.scale.setScalar(s);
    root.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(root);
    const c2 = new THREE.Vector3();
    box2.getCenter(c2);
    root.position.set(-c2.x, -box2.min.y, -c2.z);
  }
  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = false;
      obj.receiveShadow = true;
      if (obj.material && obj.material.side !== THREE.DoubleSide) {
        obj.material.side = THREE.DoubleSide;
      }
    }
  });
  return root;
}

export async function preloadSketchfabAssets(onlyKeys = null) {
  const keys = Array.isArray(onlyKeys) && onlyKeys.length
    ? onlyKeys.filter((k) => SKETCHFAB_MANIFEST[k])
    : Object.keys(SKETCHFAB_MANIFEST);
  const entries = [];
  for (const key of keys) {
    const def = SKETCHFAB_MANIFEST[key];
    const gltf = await fetchGLTF(def.url);
    if (gltf) loadedAssets.add(key);
    entries.push([key, !!gltf]);
  }
  return Object.fromEntries(entries);
}

export function instantiateAsset(key, targetHeightOverride = null) {
  const def = SKETCHFAB_MANIFEST[key];
  if (!def) return null;
  const gltf = cache.get(def.url);
  if (!gltf || !gltf.scene) return null;
  const holder = new THREE.Group();
  const cloned = gltf.scene.clone(true);
  normalizeModel(cloned, targetHeightOverride || def.targetHeight, def.rotY || 0);
  holder.add(cloned);
  return holder;
}
