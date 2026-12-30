// Procedural 3D entities: Pocong, Kuntilanak, Genderuwo, Motor, and 5 Jimat
import * as THREE from 'three';

export function createGhostMesh(type, glowTex) {
  const g = new THREE.Group();

  if (type === 'pocong') {
    const shroudMat = new THREE.MeshStandardMaterial({
      color: 0xe2ddd2,
      roughness: 0.95,
      emissive: 0x1a1814,
      emissiveIntensity: 0.25,
    });
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x8f887b, roughness: 1 });
    const darkMat = new THREE.MeshBasicMaterial({ color: 0x050505 });

    // Wrapped body
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.0, 6, 12), shroudMat);
    body.position.y = 0.88;
    g.add(body);

    // Head + top knot (ikatan pocong)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), shroudMat);
    head.position.y = 1.66;
    g.add(head);

    const knot = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 7), shroudMat);
    knot.position.y = 1.98;
    knot.rotation.z = 0.12;
    g.add(knot);

    // Ties (tali kafan)
    [0.32, 0.92, 1.44, 1.84].forEach((y) => {
      const tie = new THREE.Mesh(new THREE.TorusGeometry(y > 1.4 ? 0.18 : 0.33, 0.03, 5, 12), bandMat);
      tie.rotation.x = Math.PI / 2;
      tie.position.y = y;
      g.add(tie);
    });

    // Dark face & hollow eyes facing +Z
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.18, 10), new THREE.MeshBasicMaterial({ color: 0x2b2622 }));
    face.position.set(0, 1.66, 0.22);
    g.add(face);
    [-0.07, 0.07].forEach((ox) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), darkMat);
      eye.position.set(ox, 1.69, 0.24);
      g.add(eye);
    });
  } else if (type === 'kunti') {
    const dressMat = new THREE.MeshStandardMaterial({
      color: 0xeaeef2,
      roughness: 0.9,
      transparent: true,
      opacity: 0.88,
      emissive: 0x1d2530,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x09090b, roughness: 0.95 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });

    const gown = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.9, 12, 1, true), dressMat);
    gown.position.y = 1.05;
    g.add(gown);

    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.65, 8), dressMat);
    torso.position.y = 1.55;
    g.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), new THREE.MeshStandardMaterial({ color: 0xd8d5d0, roughness: 0.9 }));
    head.position.y = 2.02;
    g.add(head);

    // Long dark hair curtain
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 10, 0, Math.PI * 2, 0, Math.PI * 0.65), hairMat);
    hairTop.position.set(0, 2.05, -0.02);
    g.add(hairTop);
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.95, 0.16), hairMat);
    hairBack.position.set(0, 1.62, -0.17);
    g.add(hairBack);

    // Glowing red eyes
    [-0.075, 0.075].forEach((ox) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 6), eyeMat);
      eye.position.set(ox, 2.03, 0.19);
      g.add(eye);
    });

    // Subtle spectral aura
    const aura = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex,
      color: 0xaaccff,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }));
    aura.position.y = 1.5;
    aura.scale.set(2.4, 3.0, 1);
    g.add(aura);
  } else {
    // Genderuwo — towering dark hairy silhouette with glowing red eyes
    const furMat = new THREE.MeshStandardMaterial({
      color: 0x1b120e,
      roughness: 1,
      emissive: 0x120604,
      emissiveIntensity: 0.25,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3b18 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.65, 0.72), furMat);
    body.position.y = 1.75;
    g.add(body);

    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), furMat);
    shoulders.scale.set(1.3, 0.72, 0.9);
    shoulders.position.y = 2.45;
    g.add(shoulders);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), furMat);
    head.position.set(0, 2.88, 0.12);
    g.add(head);

    // Thick arms
    [-0.78, 0.78].forEach((ox) => {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 1.15, 5, 8), furMat);
      arm.position.set(ox, 1.75, 0.14);
      arm.rotation.x = -0.22;
      g.add(arm);
    });

    // Legs
    [-0.32, 0.32].forEach((ox) => {
      const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.65, 5, 8), furMat);
      leg.position.set(ox, 0.55, 0);
      g.add(leg);
    });

    // Red eyes
    [-0.14, 0.14].forEach((ox) => {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), eyeMat);
      eye.position.set(ox, 2.92, 0.46);
      g.add(eye);
      const eg = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xff2200,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }));
      eg.position.set(ox, 2.92, 0.52);
      eg.scale.set(0.42, 0.42, 1);
      g.add(eg);
    });
  }

  return g;
}

export function createMotorMesh(glowTex) {
  const m = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x9c1e1e, roughness: 0.4, metalness: 0.45 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.85 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.25, metalness: 0.85 });

  // Wheels
  const wheelGeo = new THREE.TorusGeometry(0.32, 0.1, 8, 16);
  const wFront = new THREE.Mesh(wheelGeo, darkMat);
  wFront.rotation.y = Math.PI / 2;
  wFront.position.set(0, 0.42, 0.88);
  const wBack = new THREE.Mesh(wheelGeo, darkMat);
  wBack.rotation.y = Math.PI / 2;
  wBack.position.set(0, 0.42, -0.78);
  m.add(wFront, wBack);

  // Chassis
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 1.48), bodyMat);
  frame.position.set(0, 0.74, 0.04);
  m.add(frame);

  // Seat (jok)
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.92), darkMat);
  seat.position.set(0, 0.98, -0.22);
  m.add(seat);

  // Steering stem & handlebar
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.85, 8), chromeMat);
  fork.position.set(0, 0.92, 0.72);
  fork.rotation.x = -0.25;
  m.add(fork);

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.78, 8), chromeMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.28, 0.62);
  m.add(bar);

  // Headlight
  const hl = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfff2c2 })
  );
  hl.position.set(0, 1.18, 0.82);
  m.add(hl);

  const hlGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffdf99,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
  }));
  hlGlow.position.set(0, 1.18, 0.9);
  hlGlow.scale.set(1.2, 1.2, 1);
  m.add(hlGlow);

  // Tail light
  const tl = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.09, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xff2b2b })
  );
  tl.position.set(0, 0.86, -0.78);
  m.add(tl);

  m.userData = { wFront, wBack, hlGlow };
  return m;
}

export function createJimatMesh(def, glowTex) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: def.color,
    emissive: def.color,
    emissiveIntensity: 0.95,
    roughness: 0.25,
    metalness: 0.6,
  });

  // Pedestal (batu altar kecil)
  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.48, 0.62, 8),
    new THREE.MeshStandardMaterial({ color: 0x3a3733, roughness: 0.95 })
  );
  ped.position.y = 0.31;
  g.add(ped);

  // Floating artifact holder
  const core = new THREE.Group();
  core.position.y = 1.28;

  if (def.id === 'keris') {
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.95, 4), mat);
    blade.rotation.z = 0.22;
    const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.1), mat);
    hilt.position.y = -0.35;
    core.add(blade, hilt);
  } else if (def.id === 'tasbih') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.055, 8, 18), mat);
    core.add(ring);
  } else if (def.id === 'bunga') {
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(new THREE.SphereGeometry(0.14, 7, 7), mat);
      const a = (i / 6) * Math.PI * 2;
      p.position.set(Math.cos(a) * 0.22, 0, Math.sin(a) * 0.22);
      core.add(p);
    }
    core.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.14), new THREE.MeshBasicMaterial({ color: 0xffffff })));
  } else {
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), mat);
    core.add(gem);
  }

  g.add(core);

  // Glow beacon sprite
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: def.color,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  }));
  halo.position.y = 1.28;
  halo.scale.set(2.4, 2.4, 1);
  g.add(halo);

  // Vertical faint light beam so players can spot it through fog
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.35, 16, 8, 1, true),
    new THREE.MeshBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  beam.position.y = 8.4;
  g.add(beam);

  g.userData = { core, halo, beam };
  return g;
}
