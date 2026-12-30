// Procedural Auto-Rigging for static Mint.gg GLB ghost meshes
// Converts a single static Mesh into a GPU-skinned THREE.SkinnedMesh with weighted bones
import * as THREE from 'three';

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1e-6));
  return t * t * (3 - 2 * t);
}

function normalizeWeights(w) {
  // Keep top 4 weights for WebGL skinIndex/skinWeight (vec4)
  const pairs = [];
  for (let i = 0; i < w.length; i++) {
    if (w[i] > 0.0001) pairs.push([i, w[i]]);
  }
  if (pairs.length === 0) return [[0, 1], [0, 0], [0, 0], [0, 0]];
  pairs.sort((a, b) => b[1] - a[1]);
  const top = pairs.slice(0, 4);
  const sum = top.reduce((acc, p) => acc + p[1], 0) || 1;
  while (top.length < 4) top.push([0, 0]);
  return top.map(([idx, val]) => [idx, val / sum]);
}

function buildSkeleton(type, box) {
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const minY = box.min.y;
  const h = Math.max(0.01, size.y);
  const halfW = Math.max(0.01, size.x * 0.5);
  const bones = {};

  if (type === 'genderuwo') {
    // 7-bone humanoid rig: hips(0), torso(1), head(2), legL(3), legR(4), armL(5), armR(6)
    const hips = new THREE.Bone();
    hips.position.set(center.x, minY + h * 0.44, center.z);

    const torso = new THREE.Bone();
    torso.position.set(0, h * 0.24, 0);
    hips.add(torso);

    const head = new THREE.Bone();
    head.position.set(0, h * 0.16, 0);
    torso.add(head);

    const legL = new THREE.Bone();
    legL.position.set(-halfW * 0.30, -h * 0.02, 0);
    hips.add(legL);

    const legR = new THREE.Bone();
    legR.position.set(halfW * 0.30, -h * 0.02, 0);
    hips.add(legR);

    const armL = new THREE.Bone();
    armL.position.set(-halfW * 0.58, h * 0.08, 0);
    torso.add(armL);

    const armR = new THREE.Bone();
    armR.position.set(halfW * 0.58, h * 0.08, 0);
    torso.add(armR);

    bones.list = [hips, torso, head, legL, legR, armL, armR];
    bones.map = { hips, torso, head, legL, legR, armL, armR };
  } else if (type === 'kunti') {
    // 4-bone spectral gown rig: hips(0), skirt(1), torso(2), head(3)
    const hips = new THREE.Bone();
    hips.position.set(center.x, minY + h * 0.46, center.z);

    const skirt = new THREE.Bone();
    skirt.position.set(0, -h * 0.12, 0);
    hips.add(skirt);

    const torso = new THREE.Bone();
    torso.position.set(0, h * 0.22, 0);
    hips.add(torso);

    const head = new THREE.Bone();
    head.position.set(0, h * 0.16, 0);
    torso.add(head);

    bones.list = [hips, skirt, torso, head];
    bones.map = { hips, skirt, torso, head };
  } else {
    // Pocong 3-bone wrapped rig: hips(0), upper(1), head(2)
    const hips = new THREE.Bone();
    hips.position.set(center.x, minY + h * 0.36, center.z);

    const upper = new THREE.Bone();
    upper.position.set(0, h * 0.28, 0);
    hips.add(upper);

    const head = new THREE.Bone();
    head.position.set(0, h * 0.20, 0);
    upper.add(head);

    bones.list = [hips, upper, head];
    bones.map = { hips, upper, head };
  }

  bones.baseRot = new Map();
  bones.list.forEach((b) => bones.baseRot.set(b, b.rotation.clone()));
  bones.basePos = new Map();
  bones.list.forEach((b) => bones.basePos.set(b, b.position.clone()));

  return { bones, box, size, center };
}

function computeSkinAttributes(geo, type, box) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const minY = box.min.y;
  const h = Math.max(0.001, box.max.y - box.min.y);
  const cx = (box.min.x + box.max.x) * 0.5;
  const halfW = Math.max(0.001, (box.max.x - box.min.x) * 0.5);

  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const ny = clamp01((y - minY) / h);
    const nx = (x - cx) / halfW; // -1..+1
    let w;

    if (type === 'genderuwo') {
      // hips(0), torso(1), head(2), legL(3), legR(4), armL(5), armR(6)
      const isLower = 1 - smoothstep(0.38, 0.54, ny);
      const isMid = smoothstep(0.38, 0.54, ny) * (1 - smoothstep(0.75, 0.86, ny));
      const isHead = smoothstep(0.75, 0.86, ny);
      const isLeft = 1 - smoothstep(-0.08, 0.08, nx);
      const isRight = smoothstep(-0.08, 0.08, nx);
      const armMask = smoothstep(0.36, 0.58, Math.abs(nx)) * smoothstep(0.34, 0.48, ny) * (1 - smoothstep(0.74, 0.84, ny));

      const wLegL = isLower * isLeft;
      const wLegR = isLower * isRight;
      const wArmL = armMask * isLeft * 0.95;
      const wArmR = armMask * isRight * 0.95;
      const wTorso = Math.max(0.05, isMid * (1 - armMask * 0.88));
      const wHead = isHead;
      const wHips = Math.max(0.02, (1 - Math.abs(ny - 0.45) * 4.5) * 0.4);

      w = [wHips, wTorso, wHead, wLegL, wLegR, wArmL, wArmR];
    } else if (type === 'kunti') {
      // hips(0), skirt(1), torso(2), head(3)
      const wSkirt = 1 - smoothstep(0.30, 0.52, ny);
      const wTorso = smoothstep(0.42, 0.62, ny) * (1 - smoothstep(0.74, 0.86, ny));
      const wHead = smoothstep(0.74, 0.86, ny);
      const wHips = Math.max(0.05, 1 - wSkirt - wTorso - wHead);
      w = [wHips, wSkirt, wTorso, wHead];
    } else {
      // pocong: hips(0), upper(1), head(2)
      const wHips = 1 - smoothstep(0.34, 0.56, ny);
      const wUpper = smoothstep(0.32, 0.52, ny) * (1 - smoothstep(0.72, 0.86, ny));
      const wHead = smoothstep(0.72, 0.86, ny);
      w = [wHips, wUpper, wHead];
    }

    const top4 = normalizeWeights(w);
    const base = i * 4;
    for (let j = 0; j < 4; j++) {
      skinIndices[base + j] = top4[j][0];
      skinWeights[base + j] = top4[j][1];
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

export function autoRigGhost(root, ghostType) {
  let targetMesh = null;
  root.traverse((obj) => {
    if (!targetMesh && obj.isMesh && obj.geometry && obj.geometry.attributes.position) {
      targetMesh = obj;
    }
  });
  if (!targetMesh || targetMesh.isSkinnedMesh) return null;

  const geo = targetMesh.geometry.clone();
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  if (!box) return null;

  computeSkinAttributes(geo, ghostType, box);
  const { bones } = buildSkeleton(ghostType, box);

  const skinned = new THREE.SkinnedMesh(geo, targetMesh.material);
  skinned.name = `${ghostType}-skinned`;
  skinned.position.copy(targetMesh.position);
  skinned.rotation.copy(targetMesh.rotation);
  skinned.scale.copy(targetMesh.scale);
  skinned.castShadow = false;
  skinned.receiveShadow = true;
  // js/main.js performs sphere frustum culling on the parent ghost group
  skinned.frustumCulled = false;

  const parent = targetMesh.parent;
  if (parent) {
    parent.remove(targetMesh);
    parent.add(skinned);
  }

  // Add root bone under skinned mesh, update world matrices so bindMatrix & boneInverses are exact!
  skinned.add(bones.list[0]);
  root.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones.list);
  skinned.bind(skeleton);

  // Generous bounding sphere for raycasting/helpers
  geo.computeBoundingSphere();
  if (geo.boundingSphere) {
    skinned.boundingSphere = geo.boundingSphere.clone();
    skinned.boundingSphere.radius *= 1.4;
  }

  const rig = {
    type: ghostType,
    bones: bones.map,
    boneCount: bones.list.length,
    skinnedMesh: skinned,
    skeleton,
  };
  root.userData.rig = rig;
  return rig;
}

export function updateGhostRig(rig, phase, isMoving, isChasing) {
  if (!rig || !rig.bones) return;
  const b = rig.bones;
  const amp = isMoving ? (isChasing ? 1.0 : 0.72) : 0.18;

  if (rig.type === 'genderuwo') {
    const stride = phase * (isChasing ? 4.4 : 3.2);
    const s = Math.sin(stride);
    const c = Math.cos(stride);
    // Opposite legs swing forward/back
    b.legL.rotation.x = s * 0.48 * amp;
    b.legR.rotation.x = -s * 0.48 * amp;
    // Arms counter-swing
    b.armL.rotation.x = -s * 0.56 * amp;
    b.armR.rotation.x = s * 0.56 * amp;
    b.armL.rotation.z = -0.10 - Math.abs(c) * 0.08 * amp;
    b.armR.rotation.z = 0.10 + Math.abs(c) * 0.08 * amp;
    // Torso twist + forward lunge
    b.torso.rotation.y = -s * 0.18 * amp;
    b.torso.rotation.x = (isChasing ? 0.16 : 0.07) + Math.abs(s) * 0.06 * amp;
    b.head.rotation.y = s * 0.14 * amp;
    b.head.rotation.x = -0.06 + Math.sin(stride * 2) * 0.04 * amp;
  } else if (rig.type === 'kunti') {
    const flow = phase * (isChasing ? 3.4 : 2.3);
    const s = Math.sin(flow);
    // Lower white gown trails/ripples backward when gliding
    b.skirt.rotation.x = (isChasing ? -0.34 : -0.18) + s * 0.14 * amp;
    b.skirt.rotation.z = Math.sin(flow * 0.8) * 0.16 * amp;
    // Torso glides forward with eerie drift
    b.torso.rotation.x = isChasing ? 0.18 : 0.08;
    b.torso.rotation.z = Math.cos(flow * 0.7) * 0.10 * amp;
    // Head eerie tilt
    b.head.rotation.z = Math.sin(flow * 0.9) * 0.22;
    b.head.rotation.x = -0.08 + s * 0.06;
  } else {
    // Pocong: subtle waist/neck hinge bend during each hop
    const hop = phase * (isChasing ? 5.6 : 4.2);
    const s = Math.sin(hop);
    b.upper.rotation.x = (isMoving ? 0.10 : 0.02) + s * 0.16 * amp;
    b.upper.rotation.z = Math.sin(hop * 0.5) * 0.09 * amp;
    b.head.rotation.x = -s * 0.18 * amp;
    b.head.rotation.z = -Math.sin(hop * 0.5) * 0.08 * amp;
  }
}
