// Deterministic Indonesian Kampung 3D World Builder
// Uses InstancedMesh for trees/graves/streetlamps to keep draw calls low
import * as THREE from 'three';
import {
  WORLD_SIZE, HALF_WORLD, ROAD_WIDTH, ROAD_CENTERS,
  MOSQUE, CEMETERY, JIMAT_DEFS,
} from './config.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildWorld(scene, tex, col) {
  const rnd = mulberry32(20261230);
  const group = new THREE.Group();
  const housesData = [];
  const gravesData = [];
  const treesData = [];
  const cullTargets = [];

  // 1. Ground plane
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(WORLD_SIZE + 40, WORLD_SIZE + 40),
    new THREE.MeshStandardMaterial({ map: tex.grass, roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 2. Moon + dim starry sky dome
  const moonPos = new THREE.Vector3(-70, 95, -95);
  const moon = new THREE.Mesh(
    new THREE.SphereGeometry(7, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xe6e8d2, fog: false })
  );
  moon.position.copy(moonPos);
  group.add(moon);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex.glow,
    color: 0xaab8d8,
    transparent: true,
    opacity: 0.35,
    fog: false,
    depthWrite: false,
  }));
  moonGlow.position.copy(moonPos);
  moonGlow.scale.set(36, 36, 1);
  group.add(moonGlow);

  // 3. Asphalt road grid + dashed center lines
  const roadMat = new THREE.MeshStandardMaterial({ map: tex.asphalt, roughness: 0.92 });
  ROAD_CENTERS.forEach((rc) => {
    const rX = new THREE.Mesh(new THREE.PlaneGeometry(WORLD_SIZE, ROAD_WIDTH), roadMat);
    rX.rotation.x = -Math.PI / 2;
    rX.position.set(0, 0.03, rc);
    rX.receiveShadow = true;
    group.add(rX);

    const rZ = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, WORLD_SIZE), roadMat);
    rZ.rotation.x = -Math.PI / 2;
    rZ.position.set(rc, 0.035, 0);
    rZ.receiveShadow = true;
    group.add(rZ);
  });

  // Perimeter low bamboo/brick boundary fence visual
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x262018, roughness: 1 });
  const borderN = new THREE.Mesh(new THREE.BoxGeometry(WORLD_SIZE, 2.6, 1.2), wallMat);
  borderN.position.set(0, 1.3, -HALF_WORLD + 0.6);
  const borderS = borderN.clone();
  borderS.position.z = HALF_WORLD - 0.6;
  const borderW = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.6, WORLD_SIZE), wallMat);
  borderW.position.set(-HALF_WORLD + 0.6, 1.3, 0);
  const borderE = borderW.clone();
  borderE.position.x = HALF_WORLD - 0.6;
  group.add(borderN, borderS, borderW, borderE);

  // 4. Mosque (Safe Zone landmark: green dome, minaret, warm glowing courtyard)
  const mosGroup = new THREE.Group();
  const mosFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(MOSQUE.w + 14, MOSQUE.d + 16),
    new THREE.MeshStandardMaterial({ map: tex.mosqueTile, roughness: 0.7 })
  );
  mosFloor.rotation.x = -Math.PI / 2;
  mosFloor.position.set(MOSQUE.x, 0.05, MOSQUE.z + 3);
  mosFloor.receiveShadow = true;
  mosGroup.add(mosFloor);

  const mosWallMat = new THREE.MeshStandardMaterial({
    color: 0xe6e4d8,
    roughness: 0.85,
    emissive: 0x1a3022,
    emissiveIntensity: 0.25,
  });
  const mosBody = new THREE.Mesh(new THREE.BoxGeometry(MOSQUE.w, 6.2, MOSQUE.d), mosWallMat);
  mosBody.position.set(MOSQUE.x, 3.1, MOSQUE.z);
  mosBody.castShadow = true;
  mosBody.receiveShadow = true;
  mosGroup.add(mosBody);

  // Green dome (kubah)
  const domeMat = new THREE.MeshStandardMaterial({
    color: 0x1d7042,
    roughness: 0.45,
    metalness: 0.25,
    emissive: 0x0c361e,
    emissiveIntensity: 0.45,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(5.6, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), domeMat);
  dome.position.set(MOSQUE.x, 6.0, MOSQUE.z);
  mosGroup.add(dome);

  // Minaret (menara masjid)
  const minaret = new THREE.Mesh(new THREE.BoxGeometry(2.6, 18, 2.6), mosWallMat);
  minaret.position.set(MOSQUE.x + MOSQUE.w / 2 - 1.2, 9, MOSQUE.z - MOSQUE.d / 2 + 1.2);
  mosGroup.add(minaret);
  const miniDome = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), domeMat);
  miniDome.position.set(minaret.position.x, 18.0, minaret.position.z);
  mosGroup.add(miniDome);

  // Warm lit windows + green safe beacon
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffd782 });
  [-5, 0, 5].forEach((ox) => {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.6), winMat);
    w.position.set(MOSQUE.x + ox, 2.8, MOSQUE.z + MOSQUE.d / 2 + 0.08);
    mosGroup.add(w);
  });

  const mosBeacon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex.glow,
    color: 0x4ef29c,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  }));
  mosBeacon.position.set(minaret.position.x, 20.6, minaret.position.z);
  mosBeacon.scale.set(14, 14, 1);
  mosGroup.add(mosBeacon);

  // Safe zone single gentle green PointLight
  const mosLight = new THREE.PointLight(0x88ffbb, 1.4, 34, 1.6);
  mosLight.position.set(MOSQUE.x, 6.2, MOSQUE.z + MOSQUE.d / 2 + 4);
  mosGroup.add(mosLight);

  group.add(mosGroup);
  cullTargets.push({
    obj: mosGroup,
    sphere: new THREE.Sphere(
      new THREE.Vector3(MOSQUE.x, 7, MOSQUE.z),
      Math.hypot(MOSQUE.w, MOSQUE.d) * 0.72 + 12
    ),
    kind: 'mosque',
  });
  col.addAABB(MOSQUE.x, MOSQUE.z, MOSQUE.w + 0.6, MOSQUE.d + 0.6, 'mosque');

  // 5. Cemetery (Pemakaman Tua)
  const cemFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(CEMETERY.w, CEMETERY.d),
    new THREE.MeshStandardMaterial({ map: tex.dirt, roughness: 1 })
  );
  cemFloor.rotation.x = -Math.PI / 2;
  cemFloor.position.set(CEMETERY.x, 0.04, CEMETERY.z);
  cemFloor.receiveShadow = true;
  group.add(cemFloor);

  // Instanced tombstones (nisan)
  const graveGeo = new THREE.BoxGeometry(0.45, 1.05, 0.2);
  const graveMat = new THREE.MeshStandardMaterial({ color: 0x8f8c82, roughness: 0.95 });
  const moundGeo = new THREE.BoxGeometry(0.95, 0.22, 1.85);
  const moundMat = new THREE.MeshStandardMaterial({ color: 0x2f251c, roughness: 1 });
  const dummy = new THREE.Object3D();

  for (let gx = -15; gx <= 15; gx += 6) {
    for (let gz = -15; gz <= 15; gz += 6) {
      if (Math.abs(gx) < 4 && Math.abs(gz) < 4) continue; // keep center jimat clear
      const x = CEMETERY.x + gx + (rnd() - 0.5) * 1.1;
      const z = CEMETERY.z + gz + (rnd() - 0.5) * 1.1;
      gravesData.push({ x, z, rot: (rnd() - 0.5) * 0.22, tilt: (rnd() - 0.5) * 0.16 });
    }
  }
  const graveInst = new THREE.InstancedMesh(graveGeo, graveMat, gravesData.length);
  const moundInst = new THREE.InstancedMesh(moundGeo, moundMat, gravesData.length);
  gravesData.forEach((gv, i) => {
    dummy.position.set(gv.x, 0.52, gv.z - 0.72);
    dummy.rotation.set(gv.tilt, gv.rot, gv.tilt * 0.5);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    graveInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(gv.x, 0.1, gv.z);
    dummy.rotation.set(0, gv.rot, 0);
    dummy.updateMatrix();
    moundInst.setMatrixAt(i, dummy.matrix);
  });
  graveInst.instanceMatrix.needsUpdate = true;
  moundInst.instanceMatrix.needsUpdate = true;
  group.add(graveInst, moundInst);

  // 6. Helper clearance check for houses/trees
  const isNearLandmark = (x, z, pad = 6) => {
    if (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) < MOSQUE.safeRadius + pad) return true;
    if (
      x > CEMETERY.x - CEMETERY.w / 2 - pad &&
      x < CEMETERY.x + CEMETERY.w / 2 + pad &&
      z > CEMETERY.z - CEMETERY.d / 2 - pad &&
      z < CEMETERY.z + CEMETERY.d / 2 + pad
    ) return true;
    for (const j of JIMAT_DEFS) {
      if (Math.hypot(x - j.x, z - j.z) < 9 + pad * 0.4) return true;
    }
    return false;
  };

  // 7. Kampung Houses (rumah bilik/plester + genteng limas + some warm lit windows)
  const wallMats = [
    new THREE.MeshStandardMaterial({ map: tex.plaster, roughness: 0.92 }),
    new THREE.MeshStandardMaterial({ map: tex.bamboo, roughness: 0.95 }),
  ];
  const roofMat = new THREE.MeshStandardMaterial({ map: tex.roof, roughness: 0.88 });
  const litWinMat = new THREE.MeshBasicMaterial({ color: 0xffc66e });
  const darkWinMat = new THREE.MeshBasicMaterial({ color: 0x0d1118 });

  for (let i = 0; i < 64; i++) {
    const w = 7 + rnd() * 6.5;
    const d = 6 + rnd() * 5.5;
    const h = 3.8 + rnd() * 1.4;
    const x = -HALF_WORLD + 14 + rnd() * (WORLD_SIZE - 28);
    const z = -HALF_WORLD + 14 + rnd() * (WORLD_SIZE - 28);

    // Keep roads clear
    if (ROAD_CENTERS.some((rc) => Math.abs(x - rc) < ROAD_WIDTH / 2 + w / 2 + 2.5 || Math.abs(z - rc) < ROAD_WIDTH / 2 + d / 2 + 2.5)) {
      continue;
    }
    if (isNearLandmark(x, z, 5)) continue;
    if (housesData.some((o) => Math.abs(x - o.x) < (w + o.w) / 2 + 3.5 && Math.abs(z - o.z) < (d + o.d) / 2 + 3.5)) {
      continue;
    }

    const houseGroup = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[i % 2]);
    body.position.set(x, h / 2, z);
    body.receiveShadow = true;
    houseGroup.add(body);

    // Pyramid / hipped clay tile roof
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(Math.hypot(w, d) * 0.56, 2.7 + rnd() * 0.8, 4),
      roofMat
    );
    roof.rotation.y = Math.PI / 4;
    roof.position.set(x, h + 1.35, z);
    houseGroup.add(roof);

    // Front window (lit randomly, no PointLight cost)
    const isLit = rnd() < 0.28;
    const win = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.15), isLit ? litWinMat : darkWinMat);
    win.position.set(x, h * 0.52, z + d / 2 + 0.06);
    houseGroup.add(win);

    if (isLit) {
      const wg = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex.glow,
        color: 0xffb85c,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }));
      wg.position.set(x, h * 0.52, z + d / 2 + 0.3);
      wg.scale.set(4.5, 4.5, 1);
      houseGroup.add(wg);
    }

    group.add(houseGroup);
    cullTargets.push({
      obj: houseGroup,
      sphere: new THREE.Sphere(
        new THREE.Vector3(x, h * 0.65, z),
        Math.hypot(w, d, h) * 0.62 + 3.2
      ),
      kind: 'house',
    });

    housesData.push({ x, z, w, d });
    col.addAABB(x, z, w + 0.2, d + 0.2, 'house');
  }

  // 8. Instanced Streetlamps along road intersections
  const poleCoords = [];
  ROAD_CENTERS.forEach((rx) => {
    ROAD_CENTERS.forEach((rz) => {
      poleCoords.push([rx + ROAD_WIDTH / 2 + 1.1, rz + ROAD_WIDTH / 2 + 1.1]);
    });
  });
  const poleInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.11, 0.14, 5.2, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.7, metalness: 0.5 }),
    poleCoords.length
  );
  poleCoords.forEach(([px, pz], i) => {
    dummy.position.set(px, 2.6, pz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    const bulb = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex.glow,
      color: 0xffd27a,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }));
    bulb.position.set(px, 5.25, pz);
    bulb.scale.set(5.5, 5.5, 1);
    group.add(bulb);
  });
  poleInst.instanceMatrix.needsUpdate = true;
  group.add(poleInst);

  // 9. Instanced Kampung Trees (trunk + foliage canopy)
  for (let i = 0; i < 185; i++) {
    const x = -HALF_WORLD + 8 + rnd() * (WORLD_SIZE - 16);
    const z = -HALF_WORLD + 8 + rnd() * (WORLD_SIZE - 16);
    if (col.isOnRoad(x, z, 2.2)) continue;
    if (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) < MOSQUE.safeRadius - 2) continue;
    if (JIMAT_DEFS.some((j) => Math.hypot(x - j.x, z - j.z) < 6.5)) continue;
    if (housesData.some((h) => Math.abs(x - h.x) < h.w / 2 + 2.2 && Math.abs(z - h.z) < h.d / 2 + 2.2)) continue;
    const sc = 0.75 + rnd() * 0.7;
    treesData.push({ x, z, sc });
    col.addCircle(x, z, 0.55 * sc, 'tree');
  }

  const trunkInst = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.24, 0.36, 4.6, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 }),
    treesData.length
  );
  const crownInst = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(2.35, 0),
    new THREE.MeshStandardMaterial({ color: 0x172b19, roughness: 0.96 }),
    treesData.length
  );
  treesData.forEach((tr, i) => {
    dummy.position.set(tr.x, 2.3 * tr.sc, tr.z);
    dummy.rotation.set(0, i * 0.7, 0);
    dummy.scale.set(tr.sc, tr.sc, tr.sc);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(tr.x, 5.2 * tr.sc, tr.z);
    dummy.rotation.set(i * 0.3, i * 1.1, 0);
    dummy.scale.set(tr.sc * 1.05, tr.sc * 0.85, tr.sc * 1.05);
    dummy.updateMatrix();
    crownInst.setMatrixAt(i, dummy.matrix);
  });
  trunkInst.instanceMatrix.needsUpdate = true;
  crownInst.instanceMatrix.needsUpdate = true;
  group.add(trunkInst, crownInst);

  scene.add(group);
  return { group, housesData, gravesData, treesData, cullTargets };
}
