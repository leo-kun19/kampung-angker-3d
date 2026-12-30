// Kampung Angker 3D — Main Game Engine & Loop
import * as THREE from 'three';
import {
  HALF_WORLD, ROAD_CENTERS, ROAD_WIDTH, MOSQUE, CEMETERY, JIMAT_DEFS,
  PLAYER_CFG, MOTOR_CFG, GHOST_CFG, TASBIH_CFG, GRAPHICS_PRESETS,
  detectIsTouch, loadSettings, saveSettings, loadBestTime, saveBestTime, formatTime,
} from './config.js?v=20261230-8';
import { SpatialCollision } from './collision.js';
import { createTextures } from './textures.js';
import { AudioManager } from './audio.js?v=20261230-8';
import { createGhostMesh, createMotorMesh, createJimatMesh } from './entities.js';
import { buildWorld } from './world.js?v=20261230-5';
import { preloadSketchfabAssets, instantiateAsset } from './assets.js';
import { autoRigGhost, updateGhostRig } from './autorig.js?v=20261230-6';
import { MultiplayerClient, ROLES } from './multiplayer.js';
import { validateRecitation, pickRecitationChallenge, pickContinuationChallenge } from './quran.js?v=20261230-8';

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const canvas = $('game-canvas');
const hud = $('hud');
const titleOv = $('title-overlay');
const pauseOv = $('pause-overlay');
const endOv = $('end-overlay');
const errOv = $('error-overlay');
const vignette = $('vignette');
const damageFlash = $('damage-flash');
const jumpscareLayer = $('jumpscare-layer');
const crosshair = $('crosshair');
const toastEl = $('toast');
const promptPill = $('prompt-pill');
const safeBadge = $('safe-badge');
const compassTrack = $('compass-track');
const objectiveLine = $('objective-line');
const minimapCanvas = $('minimap');
const mmCtx = minimapCanvas.getContext('2d');

const isTouch = detectIsTouch();
if (isTouch) document.body.classList.add('is-touch');

const settings = loadSettings();
const audio = new AudioManager(settings);
const col = new SpatialCollision(16);

// ---------- Three.js Setup ----------
let renderer, scene, camera, flashlight, flashTarget, hemiLight, moonLight;
let scareRig, scareLight;
const scareClones = new Map();
const BASE_FOV = 68;
let tex, worldData;
try {
  const preset = GRAPHICS_PRESETS[settings.quality] || GRAPHICS_PRESETS.medium;
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: preset.antialias,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dpr));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = preset.shadows;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06090f);
  scene.fog = new THREE.FogExp2(0x06090f, preset.fogDensity);

  camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.12, 165);
  camera.rotation.order = 'YXZ';
  scene.add(camera);

  // Camera-space 3D jumpscare rig (DreadOut/Outlast style close-up lunge)
  scareRig = new THREE.Group();
  scareRig.visible = false;
  scareLight = new THREE.PointLight(0xff4238, 0, 5.2, 1.5);
  scareLight.position.set(0.18, 0.25, -0.35);
  scareRig.add(scareLight);
  camera.add(scareRig);

  // Subtle moonlight + ambient fill so silhouettes read cleanly
  hemiLight = new THREE.HemisphereLight(0x52658a, 0x161c14, 0.72);
  scene.add(hemiLight);

  moonLight = new THREE.DirectionalLight(0x8ea4cf, 0.42);
  moonLight.position.set(-40, 65, -55);
  scene.add(moonLight);

  // Single shadow-casting flashlight / motor headlight SpotLight
  flashlight = new THREE.SpotLight(0xfff1cc, 42, PLAYER_CFG.flashRange + 6, 0.48, 0.55, 1.35);
  flashlight.castShadow = preset.shadows;
  flashlight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
  flashlight.shadow.camera.near = 0.5;
  flashlight.shadow.camera.far = PLAYER_CFG.flashRange + 8;
  flashTarget = new THREE.Object3D();
  scene.add(flashlight, flashTarget);
  flashlight.target = flashTarget;

  tex = createTextures();
  worldData = buildWorld(scene, tex, col);
} catch (err) {
  errOv.classList.remove('hidden');
  $('error-text').textContent = `WebGL gagal diinisialisasi: ${err?.message || err}`;
  throw err;
}

// ---------- Entities ----------
const motorMesh = createMotorMesh(tex.glow);
scene.add(motorMesh);

const jimatItems = JIMAT_DEFS.map((def) => {
  const mesh = createJimatMesh(def, tex.glow);
  mesh.position.set(def.x, 0, def.z);
  scene.add(mesh);
  return { ...def, mesh, got: false };
});

const ghosts = [];
const GHOST_SPAWN_TYPES = [
  'pocong', 'pocong', 'pocong', 'pocong', 'pocong',
  'kunti', 'kunti', 'kunti', 'kunti',
  'genderuwo', 'genderuwo', 'genderuwo',
];
let glbAssetsReady = false;

// Pick a free-roam destination anywhere on the map (roads preferred so ghosts
// visibly glide along village streets), never inside the Mosque safe zone.
function pickFreeRoamTarget(g) {
  const limit = HALF_WORLD - 10;
  let bestX = g.x;
  let bestZ = g.z;
  let found = false;
  for (let t = 0; t < 40; t++) {
    let x;
    let z;
    if (Math.random() < 0.45) {
      const rc = ROAD_CENTERS[(Math.random() * ROAD_CENTERS.length) | 0];
      const jitter = Math.random() * 4 - 2;
      if (Math.random() < 0.5) {
        x = (Math.random() * 2 - 1) * limit;
        z = rc + jitter;
      } else {
        x = rc + jitter;
        z = (Math.random() * 2 - 1) * limit;
      }
    } else {
      x = (Math.random() * 2 - 1) * limit;
      z = (Math.random() * 2 - 1) * limit;
    }
    x = Math.max(-limit, Math.min(limit, x));
    z = Math.max(-limit, Math.min(limit, z));
    if (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) <= MOSQUE.safeRadius + 10) continue;
    if (col.isBlocked(x, z, 0.9)) continue;
    const d = Math.hypot(x - g.x, z - g.z);
    if (d < 26) continue;
    bestX = x;
    bestZ = z;
    found = true;
    if (d <= 115 || t >= 25) break;
  }
  if (!found) {
    // Fallback: nudge outward from the Mosque courtyard direction.
    bestX = Math.max(-limit, Math.min(limit, g.x + (g.x >= 0 ? 34 : -34)));
    bestZ = Math.max(-limit, Math.min(limit, g.z + (g.z >= 0 ? 26 : -26)));
  }
  g.targetX = bestX;
  g.targetZ = bestZ;
  g.roamTimer = 10 + Math.random() * 14;
  g.stuckTimer = 0;
  g.stuckCheckAccum = 0;
}

// Swap every ghost's procedural body for its rigged Mint.gg GLB (keeps bind matrix valid).
function upgradeGhostsWithGlb() {
  for (const g of ghosts) {
    const targetH = g.type === 'genderuwo' ? 3.25 : g.type === 'kunti' ? 2.35 : 2.15;
    const glbMesh = instantiateAsset(g.type, targetH);
    if (!glbMesh) continue;
    g.mesh.clear();
    g.mesh.add(glbMesh);
    g.mesh.updateMatrixWorld(true);
    g.rig = autoRigGhost(glbMesh, g.type);
  }
}

function buildGhosts() {
  ghosts.forEach((g) => scene.remove(g.mesh));
  ghosts.length = 0;

  GHOST_SPAWN_TYPES.forEach((type, i) => {
    const mesh = createGhostMesh(type, tex.glow);
    let x = 0;
    let z = 0;
    if (i === 0) {
      // Single cemetery guardian; the rest roams the whole village.
      x = CEMETERY.x;
      z = CEMETERY.z + 8;
    } else {
      let tries = 0;
      do {
        x = (Math.random() * 2 - 1) * (HALF_WORLD - 14);
        z = (Math.random() * 2 - 1) * (HALF_WORLD - 14);
        tries++;
      } while (
        tries < 80 &&
        (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) < 40 || col.isBlocked(x, z, 1.0))
      );
    }
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    const ghost = {
      type,
      cfg: GHOST_CFG[type],
      mesh,
      x,
      z,
      homeX: x,
      homeZ: z,
      yaw: Math.random() * Math.PI * 2,
      state: 'ROAM', // ROAM | INVESTIGATE | CHASE | RETREAT | COOLDOWN | BANISHED
      stateTimer: 0,
      targetX: x,
      targetZ: z,
      phase: Math.random() * 10,
      cd: 0,
      soundCd: 4 + Math.random() * 8,
      roamTimer: 0,
      stuckTimer: 0,
      stuckCheckAccum: 0,
      lastX: x,
      lastZ: z,
      banishTimer: 0,
    };
    ghosts.push(ghost);
    pickFreeRoamTarget(ghost);
  });
  if (glbAssetsReady) upgradeGhostsWithGlb();
}

// ---------- Game State ----------
const state = {
  mode: 'title', // title | playing | paused | reciting | won | lost
  openedPauseFromTitle: false,
  elapsed: 0,
  toastTimer: 0,
  shake: 0,
  damageFlash: 0,
  scareTimer: 0,
  scareDuration: 0.56,
  scareType: 'kunti',
  scareFromHit: false,
  fovPunch: 0,
  rollPunch: 0,
  stepAccum: 0,
  flickerPhase: 0,
  jumpscares: 0,
  player: {
    x: MOSQUE.courtyardX,
    z: MOSQUE.courtyardZ + 6,
    yaw: Math.PI, // facing south toward village
    pitch: -0.02,
    hp: 100,
    stamina: 100,
    battery: 100,
    lightOn: true,
    onMotor: false,
    got: 0,
    inSafe: true,
  },
  motor: {
    x: -28,
    z: -36,
    yaw: 0, // facing +Z
    speed: 0,
    wheelAngle: 0,
  },
  banished: 0,
  tasbih: {
    cooldown: 0,
    shieldTimer: 0,
    waveTimer: 0,
    waveOriginX: 0,
    waveOriginZ: 0,
    activeMode: 'type', // 'voice' | 'type' | 'chain'
    challenge: null,
    chainChallenge: null,
    lastVerseId: null,
    reciteTimer: 0,
    listening: false,
    pendingClose: null,
  },
};

// Reusable vectors
const tmpFwd = new THREE.Vector3();
const tmpRight = new THREE.Vector3();
const tmpUp = new THREE.Vector3(0, 1, 0);
const tmpPos = new THREE.Vector3();
const tmpVec = new THREE.Vector3();

// ---------- Input ----------
const keys = new Set();
let isDragging = false;
let lastPointerX = 0;
let lastPointerY = 0;
let joyX = 0;
let joyY = 0;
let joyActiveId = null;
let lookActiveId = null;
let lookLastX = 0;
let lookLastY = 0;
let touchSprint = false;
let pointerLockSkipUntil = 0;

function requestPointerLockSafe() {
  if (isTouch || !canvas || !canvas.requestPointerLock) return;
  if (document.pointerLockElement === canvas) return;
  try {
    const res = canvas.requestPointerLock();
    if (res && typeof res.catch === 'function') res.catch(() => {});
  } catch { /* drag fallback works */ }
}

function syncViewportSize(force = false) {
  if (!renderer || !camera) return;
  if (!force && isTouch && state.mode === 'reciting') return;
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function resetKeys() {
  keys.clear();
  isDragging = false;
  joyX = 0;
  joyY = 0;
  joyActiveId = null;
  lookActiveId = null;
  touchSprint = false;
  $('joy-thumb').style.transform = 'translate(0,0)';
  $('t-sprint').classList.remove('active');
}

function showToast(text, danger = false, dur = 3.2) {
  toastEl.textContent = text;
  toastEl.classList.toggle('danger', danger);
  toastEl.classList.add('show');
  state.toastTimer = dur;
}

function updateJimatChips() {
  const el = $('jimat-list');
  el.innerHTML = jimatItems
    .map((j) => `<span class="j-chip ${j.got ? 'got' : ''}">${j.name}</span>`)
    .join('');
}

function getScareClone(ghostType) {
  if (scareClones.has(ghostType)) return scareClones.get(ghostType);
  const srcGhost = ghosts.find((g) => g.type === ghostType) || ghosts[0];
  if (!srcGhost || !srcGhost.mesh || !scareRig) return null;
  // Prefer a fresh static GLB instance so SkinnedMesh skeleton cloning never breaks on Safari
  const targetH = ghostType === 'genderuwo' ? 2.8 : ghostType === 'kunti' ? 2.05 : 1.9;
  const freshGlb = instantiateAsset(ghostType, targetH);
  const clone = freshGlb || srcGhost.mesh.clone(true);
  clone.position.set(0, 0, 0);
  clone.rotation.set(0, 0, 0);
  clone.scale.set(1, 1, 1);
  scareClones.set(ghostType, clone);
  scareRig.add(clone);
  return clone;
}

function hideJumpscare() {
  jumpscareLayer.classList.remove('active');
  if (scareRig) scareRig.visible = false;
  if (scareLight) scareLight.intensity = 0;
  for (const m of scareClones.values()) m.visible = false;
}

function triggerJumpscare(ghostType = 'kunti', isLethal = false) {
  const dur = settings.reduceScare ? (isLethal ? 0.38 : 0.26) : (isLethal ? 0.82 : 0.56);
  state.scareType = ghostType;
  state.scareDuration = dur;
  state.scareTimer = dur;
  state.damageFlash = isLethal ? 1.0 : 0.88;
  state.shake = Math.max(state.shake, settings.reduceScare ? 0.4 : (isLethal ? 1.15 : 0.92));
  state.fovPunch = settings.reduceScare ? 6 : (isLethal ? 17 : 13);
  state.rollPunch = (Math.random() < 0.5 ? -1 : 1) * (settings.reduceScare ? 0.04 : 0.14);

  jumpscareLayer.classList.toggle('reduce-scare', Boolean(settings.reduceScare));
  // Restart CSS animations cleanly on rapid hits
  jumpscareLayer.classList.remove('active');
  void jumpscareLayer.offsetWidth;
  jumpscareLayer.classList.add('active');

  if (scareRig) {
    for (const m of scareClones.values()) m.visible = false;
    const mesh = getScareClone(ghostType);
    if (mesh) {
      mesh.visible = true;
      scareRig.visible = true;
    }
  }
  audio.playScream(settings.reduceScare, ghostType);
}

function updateJumpscareRig(dt) {
  if (state.scareTimer > 0) {
    state.scareTimer = Math.max(0, state.scareTimer - dt);
    const p = 1 - state.scareTimer / Math.max(0.001, state.scareDuration);
    const mesh = scareClones.get(state.scareType);
    if (mesh && scareRig.visible) {
      const easeOut = 1 - Math.pow(1 - Math.min(1, p * 2.4), 3);
      const startZ = settings.reduceScare ? -2.2 : -1.85;
      const endZ = settings.reduceScare ? -1.35 : -0.82;
      const jitter = settings.reduceScare ? 0.012 : 0.045 * (1 - p * 0.45);
      const yBase = state.scareType === 'genderuwo' ? -2.18 : state.scareType === 'kunti' ? -1.56 : -1.52;
      mesh.position.set(
        (Math.random() - 0.5) * jitter * 1.8,
        yBase + (Math.random() - 0.5) * jitter,
        startZ + (endZ - startZ) * easeOut + (Math.random() - 0.5) * jitter * 0.9
      );
      mesh.rotation.set(
        (Math.random() - 0.5) * jitter * 2.2,
        (Math.random() - 0.5) * jitter * 3.0,
        (Math.random() - 0.5) * (settings.reduceScare ? 0.03 : 0.14)
      );
      // Strobe harsh close-up light onto the real 3D ghost face
      if (settings.reduceScare) {
        scareLight.color.setHex(0xd8b8b8);
        scareLight.intensity = 10 * (1 - p * 0.5);
      } else {
        const strobe = Math.sin(p * Math.PI * 16) > -0.15 ? 1 : 0.35;
        scareLight.color.setHex(Math.sin(p * Math.PI * 12) > 0.35 ? 0xffe4dc : 0xff2b22);
        scareLight.intensity = (24 + 14 * strobe) * (1 - p * 0.35);
      }
    }
    if (state.scareTimer <= 0) hideJumpscare();
  }

  // Smooth FOV punch + camera roll recovery
  if (Math.abs(state.fovPunch) > 0.05) {
    state.fovPunch *= Math.exp(-dt * 9.5);
    camera.fov = BASE_FOV + state.fovPunch;
    camera.updateProjectionMatrix();
  } else if (camera.fov !== BASE_FOV) {
    state.fovPunch = 0;
    camera.fov = BASE_FOV;
    camera.updateProjectionMatrix();
  }

  if (Math.abs(state.rollPunch) > 0.001) {
    state.rollPunch *= Math.exp(-dt * 10.5);
  } else {
    state.rollPunch = 0;
  }
}

function resetGame() {
  resetKeys();
  state.elapsed = 0;
  state.shake = 0;
  state.damageFlash = 0;
  state.scareTimer = 0;
  state.fovPunch = 0;
  state.rollPunch = 0;
  state.scareFromHit = false;
  hideJumpscare();
  state.jumpscares = 0;
  state.banished = 0;
  state.tasbih.cooldown = 0;
  state.tasbih.shieldTimer = 0;
  state.tasbih.waveTimer = 0;
  if (typeof closeTasbihModal === 'function') closeTasbihModal(false);
  if (tasbihWaveRing) tasbihWaveRing.visible = false;
  if (tasbihWaveDome) tasbihWaveDome.visible = false;
  if (tasbihLight) tasbihLight.intensity = 0;
  state.player.x = MOSQUE.courtyardX;
  state.player.z = MOSQUE.courtyardZ + 7;
  state.player.yaw = Math.PI;
  state.player.pitch = -0.02;
  state.player.hp = 100;
  state.player.stamina = 100;
  state.player.battery = 100;
  state.player.lightOn = true;
  state.player.onMotor = false;
  state.player.got = 0;
  state.player.inSafe = true;

  state.motor.x = -28;
  state.motor.z = -36;
  state.motor.yaw = 0;
  state.motor.speed = 0;
  motorMesh.position.set(state.motor.x, 0, state.motor.z);
  motorMesh.rotation.y = state.motor.yaw;

  jimatItems.forEach((j) => {
    j.got = false;
    j.mesh.visible = true;
  });
  buildGhosts();
  updateJimatChips();
  jumpscareLayer.classList.remove('active');
  damageFlash.style.opacity = '0';
  updateHUD(true);
}

// ---------- 3D Tasbih (Senjata) + Gelombang Cahaya ----------
let tasbihRig = null;
let tasbihBeadMat = null;
let tasbihGoldMat = null;
let tasbihWaveRing = null;
let tasbihWaveDome = null;
let tasbihLight = null;

function buildTasbihAssets() {
  if (tasbihRig || !camera || !scene) return;

  tasbihBeadMat = new THREE.MeshStandardMaterial({
    color: 0x2f7d5a,
    emissive: 0x1f9d6b,
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.15,
  });
  tasbihGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xfbbf24,
    emissiveIntensity: 0.7,
    roughness: 0.25,
    metalness: 0.85,
  });

  tasbihRig = new THREE.Group();
  tasbihRig.position.set(0.26, -0.23, -0.52);
  tasbihRig.rotation.set(-0.35, -0.5, 0.2);

  const beadGeo = new THREE.SphereGeometry(0.015, 8, 6);
  const imamGeo = new THREE.SphereGeometry(0.021, 10, 8);

  const cordRing = new THREE.Mesh(new THREE.TorusGeometry(0.10, 0.004, 6, 24), tasbihGoldMat);
  cordRing.scale.set(0.85, 1.2, 1);
  tasbihRig.add(cordRing);

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const bead = new THREE.Mesh(beadGeo, tasbihBeadMat);
    bead.position.set(Math.cos(a) * 0.085, Math.sin(a) * 0.12, 0);
    tasbihRig.add(bead);
  }

  const imam = new THREE.Mesh(imamGeo, tasbihGoldMat);
  imam.position.set(0, -0.14, 0);
  tasbihRig.add(imam);

  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.001, 0.08, 5), tasbihGoldMat);
  tassel.position.set(0, -0.205, 0);
  tasbihRig.add(tassel);

  tasbihRig.visible = false;
  camera.add(tasbihRig);

  tasbihWaveRing = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.08, 8, 36),
    new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  tasbihWaveRing.rotation.x = Math.PI / 2;
  tasbihWaveRing.visible = false;
  scene.add(tasbihWaveRing);

  tasbihWaveDome = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  tasbihWaveDome.visible = false;
  scene.add(tasbihWaveDome);

  tasbihLight = new THREE.PointLight(0xffd778, 0, 36);
  scene.add(tasbihLight);
}

function triggerTasbihWave(x, z) {
  buildTasbihAssets();
  state.tasbih.waveTimer = 0.85;
  state.tasbih.waveOriginX = x;
  state.tasbih.waveOriginZ = z;
  if (tasbihWaveRing) {
    tasbihWaveRing.position.set(x, 1.0, z);
    tasbihWaveRing.scale.setScalar(1);
    tasbihWaveRing.material.opacity = 0.85;
    tasbihWaveRing.visible = true;
  }
  if (tasbihWaveDome) {
    tasbihWaveDome.position.set(x, 1.0, z);
    tasbihWaveDome.scale.setScalar(2.2);
    tasbihWaveDome.material.opacity = 0.14;
    tasbihWaveDome.visible = true;
  }
  if (tasbihLight) {
    tasbihLight.position.set(x, 1.6, z);
    tasbihLight.intensity = 12;
  }
}

function updateTasbihVisuals(dt) {
  buildTasbihAssets();
  const t = state.tasbih;

  if (state.mode === 'playing') {
    t.cooldown = Math.max(0, t.cooldown - dt);
    t.shieldTimer = Math.max(0, t.shieldTimer - dt);
  }

  if (tasbihRig) {
    const showRig = state.mode === 'playing' || state.mode === 'reciting';
    tasbihRig.visible = showRig;
    if (showRig) {
      const now = performance.now() * 0.001;
      tasbihRig.position.y = -0.23 + Math.sin(now * 1.7) * 0.006;
      tasbihRig.rotation.z = 0.2 + Math.sin(now * 1.1) * 0.035;
      let glow = 0.55;
      if (t.shieldTimer > 0) glow = 0.85 + Math.sin(now * 9) * 0.35;
      else if (t.cooldown > 0) glow = 0.18;
      if (tasbihBeadMat) {
        tasbihBeadMat.emissiveIntensity = glow;
        tasbihBeadMat.emissive.setHex(t.shieldTimer > 0 ? 0x34d399 : 0x1f9d6b);
      }
      if (tasbihGoldMat) tasbihGoldMat.emissiveIntensity = t.shieldTimer > 0 ? 1.1 : glow * 0.85;
    }
  }

  if (t.waveTimer > 0) {
    t.waveTimer = Math.max(0, t.waveTimer - dt);
    const k = 1 - t.waveTimer / 0.85;
    const sc = 1 + (TASBIH_CFG.range - 1) * k;
    if (tasbihWaveRing) {
      tasbihWaveRing.scale.setScalar(sc);
      tasbihWaveRing.material.opacity = Math.max(0, 0.85 * (1 - k));
      tasbihWaveRing.visible = t.waveTimer > 0;
    }
    if (tasbihWaveDome) {
      tasbihWaveDome.scale.setScalar(2.2 + (TASBIH_CFG.range * 0.85 - 2.2) * k);
      tasbihWaveDome.material.opacity = Math.max(0, 0.14 * (1 - k));
      tasbihWaveDome.visible = t.waveTimer > 0;
    }
    if (tasbihLight) tasbihLight.intensity = Math.max(0, 12 * (1 - k));
    if (t.waveTimer <= 0) {
      if (tasbihWaveRing) tasbihWaveRing.visible = false;
      if (tasbihWaveDome) tasbihWaveDome.visible = false;
      if (tasbihLight) tasbihLight.intensity = 0;
    }
  }
}

// ---------- Senjata Tasbih: Modal Tilawah Surah ----------
let tasbihRecog = null;

// quran.js verses carry surah/ayat but no display label — derive a stable ref label.
function tasbihRef(v) {
  if (!v) return '';
  if (v.ref) return v.ref;
  v.ref = `${v.surah} ${v.ayat}`;
  return v.ref;
}

function banishGhost(g) {
  if (!g || g.state === 'BANISHED') return;
  g.state = 'BANISHED';
  g.banishTimer = TASBIH_CFG.banishDuration;
  g.mesh.visible = false;
  g.cd = 2.0;
  state.banished += 1;
}

function tasbihSetFeedback(text, kind) {
  const el = $('tasbih-feedback');
  if (!el) return;
  el.textContent = text || '';
  el.classList.remove('ok', 'err');
  el.classList.toggle('hidden', !text);
  if (kind) el.classList.add(kind);
}

function openTasbihModal() {
  if (state.mode !== 'playing') return;
  const t = state.tasbih;
  if (t.cooldown > 0) {
    audio.playClick();
    showToast(`Tasbih sedang mengisi energi (${Math.ceil(t.cooldown)}d).`, false, 2.0);
    return;
  }
  if (t.pendingClose) {
    clearTimeout(t.pendingClose);
    t.pendingClose = null;
  }

  state.mode = 'reciting';
  resetKeys();
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  audio.playTasbihBead();
  audio.silenceDynamic();

  t.reciteTimer = TASBIH_CFG.reciteTimeLimit;
  t.challenge = pickRecitationChallenge(t.lastVerseId);
  t.chainChallenge = pickContinuationChallenge(t.lastVerseId);
  tasbihRef(t.challenge);
  if (t.chainChallenge) {
    tasbihRef(t.chainChallenge.promptVerse);
    tasbihRef(t.chainChallenge.correctVerse);
    (t.chainChallenge.choices || []).forEach(tasbihRef);
  }
  t.lastVerseId = t.challenge.id;

  tasbihSetFeedback('', null);
  $('tasbih-transcript').textContent = '';
  $('tasbih-input').value = '';
  $('tasbih-mic-status').textContent = isTouch ? 'Tekan tombol mikrofon lalu ucapkan ayat.' : 'Tekan tombol mikrofon lalu ucapkan ayat.';

  setTasbihMode(t.activeMode || 'type');
  $('tasbih-overlay').classList.remove('hidden');
  const bar = $('tasbih-timer-bar');
  if (bar) {
    bar.style.width = '100%';
    bar.classList.remove('low');
  }
}

function setTasbihMode(mode) {
  const t = state.tasbih;
  t.activeMode = mode;
  if (t.listening) stopTasbihMic();

  const tabs = $('tasbih-tabs');
  if (tabs) {
    tabs.querySelectorAll('[data-mode]').forEach((btn) => {
      const on = btn.dataset.mode === mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  ['voice', 'type', 'chain'].forEach((m) => {
    const panel = $(`tasbih-panel-${m}`);
    if (panel) panel.classList.toggle('hidden', m !== mode);
  });

  const feedback = $('tasbih-feedback');
  if (feedback && !t.pendingClose && state.mode === 'reciting') tasbihSetFeedback('', null);

  if (mode === 'chain') {
    const cc = t.chainChallenge;
    if (!cc) return;
    $('tasbih-ref').textContent = `${cc.promptVerse.ref} — Pilih Ayat Selanjutnya`;
    $('tasbih-arabic').textContent = cc.promptVerse.arabic;
    $('tasbih-chain-latin').textContent = cc.promptVerse.latin;
    const wrap = $('tasbih-choices');
    wrap.innerHTML = '';
    for (const choice of cc.choices || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tasbih-choice';
      const ar = document.createElement('span');
      ar.className = 'choice-arabic';
      ar.dir = 'rtl';
      ar.textContent = choice.arabic;
      const lat = document.createElement('span');
      lat.className = 'choice-latin';
      lat.textContent = `${choice.ref} — ${choice.latin}`;
      btn.appendChild(ar);
      btn.appendChild(lat);
      btn.addEventListener('click', () => handleTasbihChoice(choice, btn));
      wrap.appendChild(btn);
    }
    return;
  }

  const ch = t.challenge;
  if (!ch) return;
  $('tasbih-ref').textContent = ch.ref;
  $('tasbih-arabic').textContent = ch.arabic;

  if (mode === 'type') {
    if (!isTouch) {
      setTimeout(() => {
        const inp = $('tasbih-input');
        if (inp && state.mode === 'reciting') inp.focus();
      }, 40);
    }
  } else if (mode === 'voice') {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const micBtn = $('btn-tasbih-mic');
    const status = $('tasbih-mic-status');
    if (!SR) {
      if (status) {
        status.textContent = 'Browser ini tidak mendukung Web Speech API. Gunakan tab Ketik Bacaan atau Sambung Ayat.';
      }
      if (micBtn) micBtn.disabled = true;
    } else if (micBtn) {
      micBtn.disabled = false;
      if (status) status.textContent = 'Tekan tombol mikrofon lalu ucapkan ayat.';
    }
  }
}

function closeTasbihModal(resumePlaying = true) {
  const t = state.tasbih;
  if (t.pendingClose) {
    clearTimeout(t.pendingClose);
    t.pendingClose = null;
  }
  stopTasbihMic();
  const inp = $('tasbih-input');
  if (inp) inp.blur();
  const ov = $('tasbih-overlay');
  const active = document.activeElement;
  if (active && typeof active.blur === 'function' && (!ov || ov.contains(active) || active === inp)) {
    active.blur();
  }
  if (ov) ov.classList.add('hidden');
  resetKeys();
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  if (resumePlaying && state.mode === 'reciting') {
    state.mode = 'playing';
    if (!Number.isFinite(state.player.yaw)) state.player.yaw = Math.PI;
    if (!Number.isFinite(state.player.pitch)) state.player.pitch = -0.02;
    if (camera) camera.rotation.order = 'YXZ';
    syncViewportSize(true);
    setTimeout(() => {
      if (state.mode !== 'reciting') {
        window.scrollTo(0, 0);
        syncViewportSize(true);
      }
    }, 140);
    setTimeout(() => {
      if (state.mode !== 'reciting') {
        window.scrollTo(0, 0);
        syncViewportSize(true);
      }
    }, 380);
    requestPointerLockSafe();
  }
}

function submitTasbihType() {
  const t = state.tasbih;
  if (state.mode !== 'reciting' || t.pendingClose) return;
  const inp = $('tasbih-input');
  const res = validateRecitation(inp ? inp.value : '', t.challenge);
  if (res && res.ok) {
    triggerTasbihSuccess(t.challenge.ref);
  } else {
    triggerTasbihFail((res && res.reason) || 'Bacaan belum sesuai ayat.');
  }
}

function handleTasbihChoice(choice, btn) {
  const t = state.tasbih;
  if (state.mode !== 'reciting' || t.pendingClose) return;
  const wrap = $('tasbih-choices');
  if (wrap) wrap.querySelectorAll('.tasbih-choice').forEach((b) => { b.disabled = true; });
  if (!t.chainChallenge) return;
  if (choice.id === t.chainChallenge.correctVerse.id) {
    if (btn) btn.classList.add('correct');
    triggerTasbihSuccess(choice.ref || t.chainChallenge.correctVerse.ref);
  } else {
    if (btn) btn.classList.add('wrong');
    triggerTasbihFail('Ayat sambungan salah! Bacaan harus benar untuk menyalakan Tasbih.');
  }
}

function startTasbihMic() {
  const t = state.tasbih;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR || state.mode !== 'reciting' || t.pendingClose) return;
  if (t.listening) return;

  try {
    const rec = new SR();
    rec.lang = 'ar-SA';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 3;
    tasbihRecog = rec;

    rec.onstart = () => {
      t.listening = true;
      const btn = $('btn-tasbih-mic');
      if (btn) btn.classList.add('listening');
      const status = $('tasbih-mic-status');
      if (status) status.textContent = 'Mendengarkan... ucapkan ayat dengan jelas.';
    };

    rec.onresult = (ev) => {
      const result = ev.results[ev.results.length - 1];
      if (!result) return;
      const alts = [];
      for (let i = 0; i < result.length; i++) {
        if (result[i] && result[i].transcript) alts.push(result[i].transcript);
      }
      const transcriptEl = $('tasbih-transcript');
      if (transcriptEl) transcriptEl.textContent = alts[0] || '';
      if (!result.isFinal) return;

      const ch = state.tasbih.challenge;
      for (const alt of alts) {
        const res = validateRecitation(alt, ch);
        if (res && res.ok) {
          stopTasbihMic();
          triggerTasbihSuccess(ch.ref);
          return;
        }
      }
      stopTasbihMic();
      tasbihSetFeedback('Bacaan belum sesuai ayat. Coba ucapkan lagi atau pakai tab Ketik/Sambung Ayat.', 'err');
    };

    rec.onerror = () => {
      t.listening = false;
      tasbihRecog = null;
      const btn = $('btn-tasbih-mic');
      if (btn) btn.classList.remove('listening');
      const status = $('tasbih-mic-status');
      if (status) status.textContent = 'Mikrofon tidak dapat digunakan. Coba lagi atau pakai Ketik Bacaan.';
    };

    rec.onend = () => {
      t.listening = false;
      tasbihRecog = null;
      const btn = $('btn-tasbih-mic');
      if (btn) btn.classList.remove('listening');
      if (state.mode === 'reciting' && !state.tasbih.pendingClose) {
        const status = $('tasbih-mic-status');
        if (status) status.textContent = 'Tekan tombol mikrofon lalu ucapkan ayat.';
      }
    };

    rec.start();
    t.listening = true;
    const btn = $('btn-tasbih-mic');
    if (btn) btn.classList.add('listening');
  } catch (err) {
    t.listening = false;
    tasbihRecog = null;
  }
}

function stopTasbihMic() {
  const t = state.tasbih;
  t.listening = false;
  const btn = $('btn-tasbih-mic');
  if (btn) btn.classList.remove('listening');
  if (tasbihRecog) {
    try { tasbihRecog.stop(); } catch (err) { /* ignore */ }
    tasbihRecog = null;
  }
}

function triggerTasbihSuccess(refLabel) {
  const t = state.tasbih;
  const inp = $('tasbih-input');
  if (inp && document.activeElement === inp) inp.blur();
  stopTasbihMic();
  audio.playTasbihSuccess();

  const fb = $('tasbih-feedback');
  if (fb) {
    fb.classList.remove('hidden', 'err');
    fb.classList.add('ok');
    fb.textContent = `✓ Bacaan benar (${refLabel})! Cahaya Tasbih menyala!`;
  }

  const p = state.player;
  t.cooldown = TASBIH_CFG.cooldown;
  p.hp = Math.min(100, p.hp + TASBIH_CFG.healOnSuccess);
  triggerTasbihWave(p.x, p.z);

  let banishedNow = 0;
  for (const g of ghosts) {
    if (g.state === 'BANISHED') continue;
    if (Math.hypot(g.x - p.x, g.z - p.z) <= TASBIH_CFG.range) {
      banishGhost(g);
      banishedNow++;
    }
  }

  if (banishedNow === 0) {
    let best = null;
    let bestD = TASBIH_CFG.fallbackRange;
    for (const g of ghosts) {
      if (g.state === 'BANISHED') continue;
      const d = Math.hypot(g.x - p.x, g.z - p.z);
      if (d <= bestD) {
        best = g;
        bestD = d;
      }
    }
    if (best) {
      banishGhost(best);
      banishedNow++;
    }
  }

  for (const g of ghosts) {
    if (g.state === 'BANISHED') continue;
    if (Math.hypot(g.x - p.x, g.z - p.z) <= TASBIH_CFG.retreatRange) {
      g.state = 'RETREAT';
      g.stateTimer = 5.5;
    }
  }

  if (banishedNow > 0) {
    showToast(`📿 Cahaya Tasbih mengusir ${banishedNow} hantu! (+${TASBIH_CFG.healOnSuccess} Nyawa)`, false, 3.0);
  } else {
    t.shieldTimer = TASBIH_CFG.shieldDuration;
    showToast(`📿 Bacaan benar! Perisai Tasbih aktif ${TASBIH_CFG.shieldDuration}d — mengusir hantu berikutnya!`, false, 3.0);
  }

  t.pendingClose = setTimeout(() => {
    t.pendingClose = null;
    closeTasbihModal(true);
  }, 450);
}

function triggerTasbihFail(reason) {
  const t = state.tasbih;
  const inp = $('tasbih-input');
  if (inp && document.activeElement === inp) inp.blur();
  stopTasbihMic();
  audio.playTasbihFail();

  const fb = $('tasbih-feedback');
  if (fb) {
    fb.classList.remove('hidden', 'ok');
    fb.classList.add('err');
    fb.textContent = `✕ ${reason}`;
  }

  t.cooldown = TASBIH_CFG.failCooldown;
  showToast(`Bacaan salah! Tasbih gagal menyala (${TASBIH_CFG.failCooldown}d cooldown).`, true, 2.6);

  t.pendingClose = setTimeout(() => {
    t.pendingClose = null;
    closeTasbihModal(true);
  }, 850);
}

buildTasbihAssets();

function applyGraphicsSettings() {
  const preset = GRAPHICS_PRESETS[settings.quality] || GRAPHICS_PRESETS.medium;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dpr));
  renderer.shadowMap.enabled = preset.shadows;
  flashlight.castShadow = preset.shadows;
  if (flashlight.shadow.mapSize.x !== preset.shadowSize) {
    flashlight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
    if (flashlight.shadow.map) {
      flashlight.shadow.map.dispose();
      flashlight.shadow.map = null;
    }
  }
  scene.fog.density = preset.fogDensity;
  renderer.setSize(window.innerWidth, window.innerHeight);
}

const ICON_VOL_ON = '<svg class="ui-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
const ICON_VOL_OFF = '<svg class="ui-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';

function syncSettingsReadouts() {
  const vs = $('val-sens');
  const vm = $('val-master');
  const va = $('val-ambient');
  const vx = $('val-sfx');
  if (vs) vs.textContent = `${Number(settings.sensitivity).toFixed(1)}x`;
  if (vm) vm.textContent = `${Math.round(settings.masterVol * 100)}%`;
  if (va) va.textContent = `${Math.round(settings.ambientVol * 100)}%`;
  if (vx) vx.textContent = `${Math.round(settings.sfxVol * 100)}%`;
}

function syncSettingsUI() {
  $('opt-quality').value = settings.quality;
  $('opt-sens').value = String(settings.sensitivity);
  $('opt-master').value = String(settings.masterVol);
  $('opt-ambient').value = String(settings.ambientVol);
  $('opt-sfx').value = String(settings.sfxVol);
  $('opt-reduce-scare').checked = !!settings.reduceScare;
  syncSettingsReadouts();
  const muteBtn = $('btn-mute');
  if (muteBtn) {
    const isMuted = !!settings.muted;
    muteBtn.classList.toggle('is-muted', isMuted);
    muteBtn.innerHTML = isMuted ? ICON_VOL_OFF : ICON_VOL_ON;
    muteBtn.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    muteBtn.title = isMuted ? 'Nyalakan Audio (M)' : 'Bisukan Audio (M)';
  }
  const best = loadBestTime();
  $('best-time-title').textContent = best !== null ? `Rekor Waktu Terbaik: ${formatTime(best)}` : '';
}

function startGame() {
  audio.init();
  audio.playClick();
  resetGame();
  state.mode = 'playing';
  titleOv.classList.add('hidden');
  pauseOv.classList.add('hidden');
  endOv.classList.add('hidden');
  hud.classList.remove('hidden');
  crosshair.classList.toggle('hidden', isTouch);
  showToast('Cari 5 jimat! Motor ada di jalan timur masjid (tekan E).', false, 4.2);
  requestPointerLockSafe();
}

function togglePause(fromTitle = false) {
  if (fromTitle) {
    state.openedPauseFromTitle = true;
    titleOv.classList.add('hidden');
    pauseOv.classList.remove('hidden');
    $('btn-restart-pause').classList.add('hidden');
    return;
  }
  if (state.mode === 'playing') {
    state.mode = 'paused';
    state.openedPauseFromTitle = false;
    resetKeys();
    audio.silenceDynamic();
    if (document.pointerLockElement === canvas) {
      document.exitPointerLock();
    }
    pauseOv.classList.remove('hidden');
    $('btn-restart-pause').classList.remove('hidden');
  } else if (state.mode === 'paused' || state.openedPauseFromTitle) {
    pauseOv.classList.add('hidden');
    if (state.openedPauseFromTitle) {
      state.openedPauseFromTitle = false;
      titleOv.classList.remove('hidden');
      return;
    }
    state.mode = 'playing';
    audio.resume();
    requestPointerLockSafe();
  }
}

function finishGame(won) {
  closeTasbihModal(false);
  state.mode = won ? 'won' : 'lost';
  resetKeys();
  audio.silenceDynamic();
  if (document.pointerLockElement === canvas) {
    document.exitPointerLock();
  }
  hud.classList.add('hidden');
  crosshair.classList.add('hidden');
  endOv.classList.remove('hidden');

  if (won) {
    hideJumpscare();
    audio.playWin();
    const isBest = saveBestTime(state.elapsed);
    $('end-eyebrow').textContent = isBest ? 'REKOR BARU!' : 'SELAMAT';
    $('end-title').textContent = 'KAMPUNG TENANG';
    $('end-desc').textContent = 'Kelima jimat pusaka telah kembali ke Masjid. Malam Jumat Kliwon pun berlalu.';
  } else {
    if (!state.scareFromHit) {
      triggerJumpscare(state.scareType || 'kunti', true);
    }
    state.scareFromHit = false;
    $('end-eyebrow').textContent = 'TERTANGKAP';
    $('end-title').textContent = 'GAME OVER';
    $('end-desc').textContent = 'Penunggu kampung berhasil menangkapmu sebelum semua jimat kembali ke Masjid.';
  }

  const best = loadBestTime();
  $('end-stats').innerHTML = `
    <div class="end-stat">WAKTU<b>${formatTime(state.elapsed)}</b></div>
    <div class="end-stat">JIMAT<b>${state.player.got}/5</b></div>
    <div class="end-stat">HANTU DIUSIR<b>${state.banished}</b></div>
    <div class="end-stat">JUMP-SCARE<b>${state.jumpscares}x</b></div>
    <div class="end-stat">TERBAIK<b>${best !== null ? formatTime(best) : '--:--'}</b></div>
  `;
  syncSettingsUI();
}

function toggleLight() {
  if (state.mode !== 'playing') return;
  if (state.player.battery <= 1 && !state.player.lightOn) {
    showToast('Baterai senter habis! Matikan sebentar untuk mengisi.', true, 2.2);
    return;
  }
  state.player.lightOn = !state.player.lightOn;
  audio.playClick();
}

function toggleMotor() {
  if (state.mode !== 'playing') return;
  const p = state.player;
  const m = state.motor;
  if (p.onMotor) {
    p.onMotor = false;
    m.speed = 0;
    const safe = col.findSafeSpot(m.x, m.z, 2.2, PLAYER_CFG.radius);
    p.x = safe.x;
    p.z = safe.z;
    showToast('Turun dari motor.', false, 1.8);
  } else if (Math.hypot(p.x - m.x, p.z - m.z) < MOTOR_CFG.mountDist) {
    p.onMotor = true;
    p.yaw = m.yaw;
    audio.playClick();
    showToast('Naik motor! W/S gas-rem, A/D belok, R unstuck.', false, 2.8);
  }
}

function unstuckMotor() {
  if (state.mode !== 'playing') return;
  const pt = col.nearestRoadPoint(state.motor.x, state.motor.z);
  state.motor.x = pt.x;
  state.motor.z = pt.z;
  state.motor.speed = 0;
  if (state.player.onMotor) {
    state.player.x = pt.x;
    state.player.z = pt.z;
  }
  showToast('Motor dipindahkan ke jalan terdekat.', false, 2.0);
}

// ---------- Events ----------
window.addEventListener('resize', () => syncViewportSize(false));
window.addEventListener('orientationchange', () => setTimeout(() => syncViewportSize(true), 150));
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    if (state.mode !== 'reciting') {
      window.scrollTo(0, 0);
      syncViewportSize(true);
    }
  });
}

document.addEventListener('pointerlockchange', () => {
  isDragging = false;
  if (document.pointerLockElement === canvas) {
    pointerLockSkipUntil = performance.now() + 90;
  }
});

window.addEventListener('blur', resetKeys);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'playing') {
    togglePause(false);
  }
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (state.mode === 'reciting') {
    if (k === 'escape') {
      e.preventDefault();
      closeTasbihModal(true);
    }
    return;
  }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  keys.add(k);

  if (k === 'escape' || k === 'p') {
    if (state.mode === 'playing' || state.mode === 'paused' || state.openedPauseFromTitle) {
      togglePause(false);
    }
    return;
  }
  if (k === 'm') {
    settings.muted = !settings.muted;
    saveSettings(settings);
    audio.applySettings(settings);
    syncSettingsUI();
    return;
  }
  if (state.mode !== 'playing') return;
  if (k === 'f') toggleLight();
  else if (k === 'e') toggleMotor();
  else if (k === 'r') unstuckMotor();
  else if (k === 'q') openTasbihModal();
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

// Pointer Lock + Drag-to-look fallback
canvas.addEventListener('contextmenu', (e) => {
  if (state.mode === 'playing' || state.mode === 'reciting') e.preventDefault();
});

canvas.addEventListener('mousedown', (e) => {
  if (state.mode !== 'playing' || isTouch) return;
  if (e.button === 2) {
    e.preventDefault();
    openTasbihModal();
    return;
  }
  audio.resume();
  if (document.pointerLockElement === canvas) {
    if (e.button === 0) toggleLight();
  } else {
    if (e.button === 0) requestPointerLockSafe();
    isDragging = true;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  }
});

window.addEventListener('mouseup', () => { isDragging = false; });

window.addEventListener('mousemove', (e) => {
  if (state.mode !== 'playing' || isTouch) return;
  const sens = 0.0022 * settings.sensitivity;
  let dx = 0;
  let dy = 0;
  if (document.pointerLockElement === canvas) {
    if (performance.now() < pointerLockSkipUntil && (Math.abs(e.movementX || 0) > 120 || Math.abs(e.movementY || 0) > 120)) return;
    dx = Number(e.movementX) || 0;
    dy = Number(e.movementY) || 0;
  } else if (isDragging) {
    dx = Number(e.clientX - lastPointerX) || 0;
    dy = Number(e.clientY - lastPointerY) || 0;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  } else {
    return;
  }
  dx = Math.max(-140, Math.min(140, dx));
  dy = Math.max(-140, Math.min(140, dy));
  if (!Number.isFinite(state.player.yaw)) state.player.yaw = Math.PI;
  if (!Number.isFinite(state.player.pitch)) state.player.pitch = -0.02;
  state.player.yaw -= dx * sens;
  state.player.pitch = Math.max(-1.05, Math.min(1.05, state.player.pitch - dy * sens));
});

// Touch Controls
const joyZone = $('joy-zone');
const joyThumb = $('joy-thumb');
joyZone.addEventListener('touchstart', (e) => {
  if (state.mode !== 'playing') return;
  const t = e.changedTouches[0];
  joyActiveId = t.identifier;
  updateJoy(t);
}, { passive: true });
joyZone.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyActiveId) updateJoy(t);
  }
}, { passive: true });
const endJoy = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyActiveId) {
      joyActiveId = null;
      joyX = 0;
      joyY = 0;
      joyThumb.style.transform = 'translate(0,0)';
    }
  }
};
joyZone.addEventListener('touchend', endJoy);
joyZone.addEventListener('touchcancel', endJoy);

function updateJoy(t) {
  const rect = $('joy-base').getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.42;
  const dx = t.clientX - cx;
  const dy = t.clientY - cy;
  const dist = Math.hypot(dx, dy);
  const clamped = Math.min(dist, maxR);
  const ang = Math.atan2(dy, dx);
  const tx = Math.cos(ang) * clamped;
  const ty = Math.sin(ang) * clamped;
  joyThumb.style.transform = `translate(${tx}px, ${ty}px)`;
  joyX = tx / maxR;
  joyY = ty / maxR;
}

const lookZone = $('touch-look-zone');
lookZone.addEventListener('touchstart', (e) => {
  if (state.mode !== 'playing') return;
  const t = e.changedTouches[0];
  lookActiveId = t.identifier;
  lookLastX = t.clientX;
  lookLastY = t.clientY;
}, { passive: true });
lookZone.addEventListener('touchmove', (e) => {
  if (state.mode !== 'playing') return;
  for (const t of e.changedTouches) {
    if (t.identifier === lookActiveId) {
      const rawDx = t.clientX - lookLastX;
      const rawDy = t.clientY - lookLastY;
      const dx = Number.isFinite(rawDx) ? Math.max(-120, Math.min(120, rawDx)) : 0;
      const dy = Number.isFinite(rawDy) ? Math.max(-120, Math.min(120, rawDy)) : 0;
      lookLastX = t.clientX;
      lookLastY = t.clientY;
      if (!Number.isFinite(state.player.yaw)) state.player.yaw = Math.PI;
      if (!Number.isFinite(state.player.pitch)) state.player.pitch = -0.02;
      const sens = 0.0052 * settings.sensitivity;
      state.player.yaw -= dx * sens;
      state.player.pitch = Math.max(-0.9, Math.min(0.9, state.player.pitch - dy * sens));
    }
  }
}, { passive: true });
const endLook = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === lookActiveId) lookActiveId = null;
  }
};
lookZone.addEventListener('touchend', endLook);
lookZone.addEventListener('touchcancel', endLook);

$('t-light').addEventListener('click', toggleLight);
$('t-motor').addEventListener('click', toggleMotor);
$('t-unstuck').addEventListener('click', unstuckMotor);
const endSprint = () => {
  touchSprint = false;
  $('t-sprint').classList.remove('active');
};
$('t-sprint').addEventListener('touchstart', (e) => {
  e.preventDefault();
  audio.resume();
  touchSprint = true;
  $('t-sprint').classList.add('active');
}, { passive: false });
$('t-sprint').addEventListener('touchend', endSprint);
$('t-sprint').addEventListener('touchcancel', endSprint);
$('touch-controls').addEventListener('contextmenu', (e) => e.preventDefault());
window.addEventListener('touchend', () => audio.resume(), { passive: true, once: true });
window.addEventListener('pointerdown', () => audio.resume(), { passive: true, once: true });

// UI Buttons
$('btn-start').addEventListener('click', startGame);
$('btn-replay').addEventListener('click', startGame);
$('btn-title-settings').addEventListener('click', () => togglePause(true));
$('btn-pause').addEventListener('click', () => togglePause(false));
$('btn-resume').addEventListener('click', () => togglePause(false));
$('btn-restart-pause').addEventListener('click', startGame);
$('btn-mute').addEventListener('click', () => {
  settings.muted = !settings.muted;
  saveSettings(settings);
  audio.applySettings(settings);
  syncSettingsUI();
});

$('opt-quality').addEventListener('change', (e) => {
  settings.quality = e.target.value;
  saveSettings(settings);
  applyGraphicsSettings();
});
$('opt-sens').addEventListener('input', (e) => {
  settings.sensitivity = Number(e.target.value);
  saveSettings(settings);
  syncSettingsReadouts();
});
$('opt-master').addEventListener('input', (e) => {
  settings.masterVol = Number(e.target.value);
  saveSettings(settings);
  audio.applySettings(settings);
  syncSettingsReadouts();
});
$('opt-ambient').addEventListener('input', (e) => {
  settings.ambientVol = Number(e.target.value);
  saveSettings(settings);
  audio.applySettings(settings);
  syncSettingsReadouts();
});
$('opt-sfx').addEventListener('input', (e) => {
  settings.sfxVol = Number(e.target.value);
  saveSettings(settings);
  audio.applySettings(settings);
  syncSettingsReadouts();
});
$('opt-reduce-scare').addEventListener('change', (e) => {
  settings.reduceScare = e.target.checked;
  saveSettings(settings);
});

// Tasbih weapon UI bindings
$('t-tasbih').addEventListener('click', openTasbihModal);
$('tasbih-pill').addEventListener('click', openTasbihModal);
$('btn-tasbih-cancel').addEventListener('click', () => closeTasbihModal(true));
$('btn-tasbih-submit').addEventListener('click', submitTasbihType);
$('tasbih-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    submitTasbihType();
  }
});
$('btn-tasbih-mic').addEventListener('click', () => {
  if (state.tasbih.listening) stopTasbihMic();
  else startTasbihMic();
});
$('tasbih-tabs').querySelectorAll('button[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => setTasbihMode(btn.dataset.mode));
});

// ---------- Update ----------
function updatePlayerAndMotor(dt) {
  const p = state.player;
  const m = state.motor;

  let moveF = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0);
  let moveR = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
  if (Math.abs(joyY) > 0.12) moveF = -joyY;
  if (Math.abs(joyX) > 0.12) moveR = joyX;

  if (p.onMotor) {
    const onRoad = col.isOnRoad(m.x, m.z, 1.0);
    const maxSpd = MOTOR_CFG.maxSpeed * (onRoad ? 1 : MOTOR_CFG.offroadMul);
    if (moveF > 0.1) m.speed = Math.min(maxSpd, m.speed + MOTOR_CFG.accel * moveF * dt);
    else if (moveF < -0.1) m.speed = Math.max(MOTOR_CFG.maxReverse, m.speed + MOTOR_CFG.brake * moveF * dt);
    else {
      // Gentle friction
      const drag = 7.5 * dt;
      if (Math.abs(m.speed) <= drag) m.speed = 0;
      else m.speed -= Math.sign(m.speed) * drag;
    }

    if (Math.abs(m.speed) > 0.25) {
      const steerDir = m.speed >= 0 ? -1 : 1;
      const dYaw = moveR * steerDir * MOTOR_CFG.turnRate * Math.min(1, Math.abs(m.speed) / 6) * dt;
      m.yaw += dYaw;
      p.yaw += dYaw;
    }

    const prevX = m.x;
    const prevZ = m.z;
    m.x += Math.sin(m.yaw) * m.speed * dt;
    m.z += Math.cos(m.yaw) * m.speed * dt;
    const hit = col.resolve(m, MOTOR_CFG.radius);
    if (hit && Math.abs(m.speed) > 5.5) {
      state.shake = Math.min(0.45, state.shake + 0.18);
      audio.playCrash();
      m.speed *= -0.25;
      if (Math.abs(m.speed) < 2) { m.x = prevX; m.z = prevZ; }
    }
    m.wheelAngle += m.speed * dt * 2.2;
    motorMesh.userData.wFront.rotation.x = m.wheelAngle;
    motorMesh.userData.wBack.rotation.x = m.wheelAngle;
    motorMesh.position.set(m.x, 0, m.z);
    motorMesh.rotation.y = m.yaw;

    p.x = m.x;
    p.z = m.z;
    p.stamina = Math.min(100, p.stamina + PLAYER_CFG.staminaRegen * dt);
  } else {
    const wantSprint = (keys.has('shift') || touchSprint) && (Math.abs(moveF) > 0.1 || Math.abs(moveR) > 0.1);
    const sprinting = wantSprint && p.stamina > 2;
    const speed = sprinting ? PLAYER_CFG.sprintSpeed : PLAYER_CFG.walkSpeed;

    if (sprinting) p.stamina = Math.max(0, p.stamina - PLAYER_CFG.staminaDrain * dt);
    else p.stamina = Math.min(100, p.stamina + PLAYER_CFG.staminaRegen * dt);

    // Camera-relative horizontal movement
    tmpFwd.set(-Math.sin(p.yaw), 0, -Math.cos(p.yaw));
    tmpRight.set(Math.cos(p.yaw), 0, -Math.sin(p.yaw));
    tmpVec.set(0, 0, 0).addScaledVector(tmpFwd, moveF).addScaledVector(tmpRight, moveR);
    if (tmpVec.lengthSq() > 1) tmpVec.normalize();

    p.x += tmpVec.x * speed * dt;
    p.z += tmpVec.z * speed * dt;
    col.resolve(p, PLAYER_CFG.radius);

    const moved = tmpVec.length() * speed * dt;
    if (moved > 0.01) {
      state.stepAccum += moved;
      const stepDist = sprinting ? 2.8 : 2.15;
      if (state.stepAccum >= stepDist) {
        state.stepAccum = 0;
        audio.playFootstep(sprinting);
      }
    }
  }

  // Safe zone check
  const distMosque = Math.hypot(p.x - MOSQUE.x, p.z - MOSQUE.z);
  p.inSafe = distMosque < MOSQUE.safeRadius;
  if (p.inSafe && p.hp < 100) {
    p.hp = Math.min(100, p.hp + 5 * dt);
  }

  // Battery & flashlight drain
  if (p.lightOn && !p.onMotor) {
    p.battery = Math.max(0, p.battery - PLAYER_CFG.batteryDrain * dt);
    if (p.battery <= 0) {
      p.lightOn = false;
      audio.playClick();
      showToast('Baterai senter habis!', true, 2.2);
    }
  } else {
    p.battery = Math.min(100, p.battery + PLAYER_CFG.batteryRegen * dt);
  }

  // Camera position & gentle head-bob / shake
  const bobY = !p.onMotor && (Math.abs(moveF) > 0.1 || Math.abs(moveR) > 0.1)
    ? Math.sin(state.elapsed * (keys.has('shift') ? 13 : 8.5)) * 0.055
    : 0;
  const sx = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 0.4 : 0;
  const sy = state.shake > 0 ? (Math.random() - 0.5) * state.shake * 0.4 : 0;
  state.shake = Math.max(0, state.shake - dt * 1.4);

  const eyeY = p.onMotor ? PLAYER_CFG.motorEyeHeight : PLAYER_CFG.eyeHeight;
  camera.position.set(p.x + sx, eyeY + bobY + sy, p.z);
  camera.rotation.y = p.yaw;
  camera.rotation.x = p.pitch;
  camera.rotation.z = state.rollPunch;

  // Flashlight follows camera (or motor headlight)
  camera.getWorldDirection(tmpFwd);
  flashlight.position.copy(camera.position).addScaledVector(tmpFwd, 0.25);
  flashlight.position.y -= 0.12;
  flashTarget.position.copy(camera.position).addScaledVector(tmpFwd, 12);

  state.flickerPhase += dt * 24;
  let flashInt = 0;
  if (p.onMotor) {
    flashInt = 52;
  } else if (p.lightOn) {
    const lowFlicker = p.battery < 25 ? (Math.sin(state.flickerPhase) * Math.sin(state.flickerPhase * 0.37) > 0.25 ? 0.35 : 1) : 1;
    flashInt = 44 * lowFlicker;
  }
  flashlight.intensity = flashInt;

  // Update spatial audio listener
  audio.updateListener(camera.position, tmpFwd, tmpUp);

  // Jimat collection
  for (let idx = 0; idx < jimatItems.length; idx++) {
    const j = jimatItems[idx];
    if (j.got) continue;
    j.mesh.userData.core.rotation.y += dt * 1.8;
    j.mesh.userData.core.position.y = 1.28 + Math.sin(state.elapsed * 2.6 + j.x) * 0.14;
    if (Math.hypot(p.x - j.x, p.z - j.z) < (p.onMotor ? 3.2 : 2.35)) {
      j.got = true;
      j.mesh.visible = false;
      p.got += 1;
      audio.playPickup();
      updateJimatChips();
      if (mp.connected) mp.sendJimatPickup(idx);
      if (p.got >= jimatItems.length) {
        showToast('SEMUA 5 JIMAT TERKUMPUL! Segera kembali ke MASJID!', false, 4.8);
      } else {
        showToast(`Dapat ${j.name}! (${p.got}/5)`, false, 3.0);
      }
    }
  }

  // Win check
  if (p.got >= jimatItems.length && p.inSafe) {
    finishGame(true);
  }
}

function updateGhosts(dt) {
  const p = state.player;
  const lightActive = (p.lightOn && p.battery > 0) || p.onMotor;
  camera.getWorldDirection(tmpFwd);
  let nearest = 999;

  for (const g of ghosts) {
    // Banished ghosts are inert, invisible, and respawn far away when the timer expires.
    if (g.state === 'BANISHED') {
      g.banishTimer -= dt;
      g.mesh.visible = false;
      if (g.banishTimer <= 0) {
        let x = g.x;
        let z = g.z;
        for (let t = 0; t < 60; t++) {
          x = (Math.random() * 2 - 1) * (HALF_WORLD - 14);
          z = (Math.random() * 2 - 1) * (HALF_WORLD - 14);
          if (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) < MOSQUE.safeRadius + 10) continue;
          if (col.isBlocked(x, z, 1.0)) continue;
          if (Math.hypot(x - p.x, z - p.z) > 65) break;
        }
        g.x = x;
        g.z = z;
        g.lastX = x;
        g.lastZ = z;
        g.state = 'ROAM';
        g.cd = 2.0;
        pickFreeRoamTarget(g);
      }
      continue;
    }

    g.phase += dt;
    g.cd = Math.max(0, g.cd - dt);
    g.soundCd -= dt;

    const dx = p.x - g.x;
    const dz = p.z - g.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    if (dist < nearest) nearest = dist;

    // Sacred Shield: the next ghost to come close is banished automatically.
    if (state.tasbih.shieldTimer > 0 && !p.inSafe && dist < 14) {
      state.tasbih.shieldTimer = 0;
      banishGhost(g);
      triggerTasbihWave(p.x, p.z);
      audio.playTasbihSuccess();
      showToast(`📿 Perisai Tasbih menyala! ${g.cfg.label} terusir!`, false, 3.0);
      continue;
    }

    // Spatial sound cues
    if (g.soundCd <= 0 && dist < 52) {
      if (g.type === 'kunti') audio.playKuntiLaugh(g.x, 2.0, g.z);
      else if (g.type === 'genderuwo') audio.playGenderuwoGrowl(g.x, 2.2, g.z);
      g.soundCd = 7 + Math.random() * 11;
    }

    // Check if inside flashlight cone
    let lit = false;
    if (lightActive && dist < PLAYER_CFG.flashRange) {
      tmpPos.set(g.x - p.x, 0, g.z - p.z).normalize();
      tmpVec.set(tmpFwd.x, 0, tmpFwd.z).normalize();
      if (tmpPos.dot(tmpVec) > PLAYER_CFG.flashCosAngle) {
        lit = true;
      }
    }

    // 6-state AI transitions
    if (g.state === 'COOLDOWN') {
      g.stateTimer -= dt;
      if (g.stateTimer <= 0) {
        g.state = 'ROAM';
        pickFreeRoamTarget(g);
      }
    } else if (lit && g.type !== 'genderuwo') {
      g.state = 'RETREAT';
      g.stateTimer = 1.6;
    } else if (g.state === 'RETREAT') {
      g.stateTimer -= dt;
      if (g.stateTimer <= 0) {
        g.state = 'ROAM';
        pickFreeRoamTarget(g);
      }
    } else if (p.inSafe && dist < MOSQUE.safeRadius + 6) {
      g.state = 'RETREAT';
      g.stateTimer = 1.2;
    } else if (dist < g.cfg.senseRange && !p.inSafe) {
      g.state = 'CHASE';
    } else if (g.state === 'CHASE' && dist > g.cfg.senseRange * 1.45) {
      g.state = 'INVESTIGATE';
      g.targetX = p.x;
      g.targetZ = p.z;
      g.stateTimer = 4.0;
    } else if (g.state === 'INVESTIGATE') {
      g.stateTimer -= dt;
      if (g.stateTimer <= 0 || Math.hypot(g.targetX - g.x, g.targetZ - g.z) < 2) {
        g.state = 'ROAM';
        pickFreeRoamTarget(g);
      }
    }

    // Steering movement
    let moveX = 0;
    let moveZ = 0;
    let spd = g.cfg.speed;

    if (g.state === 'CHASE') {
      moveX = dx / dist;
      moveZ = dz / dist;
      spd = g.cfg.chaseSpeed * (lit && g.type === 'genderuwo' ? 0.52 : 1);
    } else if (g.state === 'RETREAT') {
      moveX = -dx / dist;
      moveZ = -dz / dist;
      spd = g.cfg.speed * 1.4;
    } else if (g.state === 'INVESTIGATE') {
      const tx = g.targetX - g.x;
      const tz = g.targetZ - g.z;
      const td = Math.hypot(tx, tz) || 0.001;
      moveX = tx / td;
      moveZ = tz / td;
      spd = g.cfg.speed * 0.9;
    } else if (g.state === 'ROAM') {
      g.roamTimer -= dt;
      g.stuckCheckAccum = (g.stuckCheckAccum || 0) + dt;
      if (g.stuckCheckAccum >= 1.0) {
        if (Math.hypot(g.x - g.lastX, g.z - g.lastZ) < 0.45) pickFreeRoamTarget(g);
        g.lastX = g.x;
        g.lastZ = g.z;
        g.stuckCheckAccum = 0;
      }
      const tx = g.targetX - g.x;
      const tz = g.targetZ - g.z;
      const td = Math.hypot(tx, tz) || 0.001;
      if (td < 3.2 || g.roamTimer <= 0) {
        pickFreeRoamTarget(g);
      } else {
        moveX = tx / td;
        moveZ = tz / td;
      }
      spd = g.cfg.speed * 0.78;
    }

    if (moveX !== 0 || moveZ !== 0) {
      const totalDist = spd * dt;
      const steps = Math.max(1, Math.min(32, Math.ceil(totalDist / 2.0)));
      const stepDist = totalDist / steps;
      const bound = HALF_WORLD - 2;
      for (let s = 0; s < steps; s++) {
        g.x += moveX * stepDist;
        g.z += moveZ * stepDist;
        if (g.x < -bound) g.x = -bound;
        else if (g.x > bound) g.x = bound;
        if (g.z < -bound) g.z = -bound;
        else if (g.z > bound) g.z = bound;
        col.resolve(g, 0.72);
      }
      g.yaw = Math.atan2(moveX, moveZ);
    }

    // Keep ghosts outside Mosque safe zone
    const dM = Math.hypot(g.x - MOSQUE.x, g.z - MOSQUE.z);
    if (dM < MOSQUE.safeRadius + 0.5) {
      const ang = Math.atan2(g.z - MOSQUE.z, g.x - MOSQUE.x);
      g.x = MOSQUE.x + Math.cos(ang) * (MOSQUE.safeRadius + 1.5);
      g.z = MOSQUE.z + Math.sin(ang) * (MOSQUE.safeRadius + 1.5);
    }

    // Procedural locomotion animation (GLB Mint.gg meshes have 0 embedded bones/animations)
    const isMoving = moveX !== 0 || moveZ !== 0;
    const isChasing = g.state === 'CHASE';
    const speedRatio = isMoving ? Math.min(2.0, Math.max(0.65, spd / Math.max(0.5, g.cfg.speed))) : 0.35;
    g.phase += dt * (speedRatio - 1) * 1.15;

    let y = 0;
    let pitch = 0;
    let roll = 0;
    let yawTwist = 0;
    let sx = 1;
    let sy = 1;

    if (g.type === 'pocong') {
      // Rhythmic hop cycle with anticipation crouch & squash-and-stretch on landing
      const hopRate = isMoving ? (isChasing ? 5.6 : 4.2) : 2.1;
      const cycle = Math.sin(g.phase * hopRate);
      const air = Math.max(0, cycle);
      const jump = Math.pow(air, 0.72);
      y = jump * (isChasing ? 0.92 : 0.68);
      if (isMoving) {
        pitch = 0.08 + jump * (isChasing ? 0.20 : 0.12) - (1 - jump) * 0.06;
        roll = Math.sin(g.phase * hopRate * 0.5) * 0.09;
      } else {
        pitch = Math.sin(g.phase * 1.8) * 0.04;
      }
      // Squash right at ground contact, stretch mid-air
      sy = air > 0.05 ? 1 + jump * 0.13 : 0.87 + (cycle + 1) * 0.05;
      sx = 1 / Math.sqrt(sy);
    } else if (g.type === 'kunti') {
      // Eerie gliding float with forward spectral lunge lean & drifting sway
      const glide = Math.sin(g.phase * (isChasing ? 3.4 : 2.3));
      const sway = Math.sin(g.phase * (isChasing ? 2.6 : 1.7));
      y = (isChasing ? 0.42 : 0.30) + glide * 0.26;
      pitch = isMoving ? (isChasing ? 0.24 : 0.11) + glide * 0.06 : Math.sin(g.phase * 1.5) * 0.03;
      roll = sway * (isChasing ? 0.14 : 0.08);
      yawTwist = sway * 0.07;
      sy = 1 + Math.sin(g.phase * 2.9) * 0.04;
      sx = 1 - Math.sin(g.phase * 2.9) * 0.025;
    } else {
      // Genderuwo — heavy two-step lumbering stomp with shoulder roll & thud squash
      const stepRate = isMoving ? (isChasing ? 4.4 : 3.2) : 1.6;
      const step = Math.sin(g.phase * stepRate);
      const stomp = Math.abs(step);
      y = isMoving ? stomp * (isChasing ? 0.24 : 0.16) : Math.sin(g.phase * 1.6) * 0.04;
      pitch = isMoving ? (isChasing ? 0.18 : 0.09) + stomp * 0.05 : 0.03;
      roll = step * (isChasing ? 0.13 : 0.085);
      yawTwist = step * (isChasing ? 0.10 : 0.06);
      sy = isMoving ? 0.94 + stomp * 0.09 : 1 + Math.sin(g.phase * 1.8) * 0.025;
      sx = 1 / Math.sqrt(sy);
    }

    g.mesh.position.set(g.x, y, g.z);
    g.mesh.rotation.set(pitch, g.yaw + yawTwist, roll);
    g.mesh.scale.set(sx, sy, sx);

    // Skeletal bone animation (skipped when ghost is outside camera View Frustum)
    if (g.rig && g.mesh.visible) {
      updateGhostRig(g.rig, g.phase, isMoving, isChasing);
    }

    // Hit player
    if (dist < (p.onMotor ? 2.1 : 1.55) && g.cd <= 0 && !p.inSafe) {
      g.cd = g.cfg.cooldown;
      g.state = 'COOLDOWN';
      g.stateTimer = 2.0;
      const dmg = p.onMotor ? Math.round(g.cfg.damage * 0.65) : g.cfg.damage;
      p.hp = Math.max(0, p.hp - dmg);
      state.jumpscares += 1;
      state.scareFromHit = true;
      triggerJumpscare(g.type, p.hp <= 0);
      showToast(`${g.cfg.label} menyerang! (-${dmg} Nyawa)`, true, 2.2);
      if (p.hp <= 0) {
        finishGame(false);
        return;
      }
    }
  }

  // Tension vignette & audio
  const threat = Math.max(0, Math.min(1, (26 - nearest) / 22));
  const lowHp = Math.max(0, (40 - p.hp) / 40) * 0.55;
  vignette.style.background = `radial-gradient(circle at 50% 50%, transparent ${46 - threat * 14}%, rgba(${Math.round(threat * 95 + lowHp * 120)}, 0, 0, ${0.65 + threat * 0.28}) 100%)`;

  audio.updateTension(nearest, state.mode === 'playing', Math.abs(state.motor.speed), p.onMotor);
}

// ---------- HUD / Compass / Minimap ----------
function updateCompass() {
  const p = state.player;
  const yawDeg = ((-p.yaw * 180) / Math.PI) % 360;
  const marks = [
    { label: 'U', deg: 0, cls: 'cmp-cardinal' },
    { label: 'T', deg: 90, cls: 'cmp-cardinal' },
    { label: 'S', deg: 180, cls: 'cmp-cardinal' },
    { label: 'B', deg: 270, cls: 'cmp-cardinal' },
  ];
  const addTarget = (tx, tz, label, cls) => {
    const a = (Math.atan2(tx - p.x, -(tz - p.z)) * 180) / Math.PI;
    marks.push({ label, deg: a, cls });
  };
  addTarget(MOSQUE.x, MOSQUE.z, '☪', 'cmp-mosque');
  jimatItems.forEach((j) => {
    if (!j.got) addTarget(j.x, j.z, '✦', 'cmp-jimat');
  });

  let html = '';
  for (const mk of marks) {
    let diff = ((mk.deg - yawDeg + 540) % 360) - 180;
    if (Math.abs(diff) > 95) continue;
    const pct = 50 + (diff / 95) * 48;
    html += `<span class="cmp-mark ${mk.cls}" style="left:${pct.toFixed(1)}%">${mk.label}</span>`;
  }
  compassTrack.innerHTML = html;
}

function drawMinimap() {
  const w = minimapCanvas.width;
  const r = w / 2;
  const scale = 0.65; // world units -> px radius ratio
  const p = state.player;

  mmCtx.clearRect(0, 0, w, w);
  mmCtx.save();
  mmCtx.beginPath();
  mmCtx.arc(r, r, r - 2, 0, Math.PI * 2);
  mmCtx.clip();

  mmCtx.fillStyle = '#070b10';
  mmCtx.fillRect(0, 0, w, w);

  mmCtx.translate(r, r);
  mmCtx.rotate(p.yaw);

  // Roads
  mmCtx.fillStyle = '#252b35';
  ROAD_CENTERS.forEach((rc) => {
    const lx = (rc - p.x) * scale;
    const lz = (rc - p.z) * scale;
    mmCtx.fillRect(-160, lz - 3, 320, 6);
    mmCtx.fillRect(lx - 3, -160, 6, 320);
  });

  // Houses
  mmCtx.fillStyle = '#3c362e';
  for (const h of worldData.housesData) {
    mmCtx.fillRect((h.x - h.w / 2 - p.x) * scale, (h.z - h.d / 2 - p.z) * scale, h.w * scale, h.d * scale);
  }

  // Cemetery
  mmCtx.fillStyle = 'rgba(130, 88, 60, 0.35)';
  mmCtx.fillRect(
    (CEMETERY.x - CEMETERY.w / 2 - p.x) * scale,
    (CEMETERY.z - CEMETERY.d / 2 - p.z) * scale,
    CEMETERY.w * scale,
    CEMETERY.d * scale
  );

  // Mosque safe zone
  mmCtx.fillStyle = 'rgba(56, 168, 107, 0.35)';
  mmCtx.beginPath();
  mmCtx.arc((MOSQUE.x - p.x) * scale, (MOSQUE.z - p.z) * scale, MOSQUE.safeRadius * scale, 0, Math.PI * 2);
  mmCtx.fill();

  // Jimat beacons
  for (const j of jimatItems) {
    if (j.got) continue;
    mmCtx.fillStyle = `#${j.color.toString(16).padStart(6, '0')}`;
    mmCtx.beginPath();
    mmCtx.arc((j.x - p.x) * scale, (j.z - p.z) * scale, 4, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // Motor
  mmCtx.fillStyle = '#ff6b52';
  mmCtx.fillRect((state.motor.x - p.x) * scale - 3, (state.motor.z - p.z) * scale - 3, 6, 6);

  // Nearby ghosts (radar tension)
  for (const g of ghosts) {
    if (g.state === 'BANISHED') continue;
    const d = Math.hypot(g.x - p.x, g.z - p.z);
    if (d > 58) continue;
    mmCtx.fillStyle = g.type === 'genderuwo' ? '#ff2a2a' : g.type === 'kunti' ? '#e6a8ff' : '#d8d8d8';
    mmCtx.beginPath();
    mmCtx.arc((g.x - p.x) * scale, (g.z - p.z) * scale, 2.5, 0, Math.PI * 2);
    mmCtx.fill();
  }

  // Co-op remote players (cyan dots)
  if (mp) {
    for (const rp of mp.remotePlayers.values()) {
      mmCtx.fillStyle = '#38bdf8';
      mmCtx.beginPath();
      mmCtx.arc((rp.x - p.x) * scale, (rp.z - p.z) * scale, 3.8, 0, Math.PI * 2);
      mmCtx.fill();
    }
  }

  mmCtx.restore();

  // Player arrow at center
  mmCtx.fillStyle = '#ffffff';
  mmCtx.beginPath();
  mmCtx.moveTo(r, r - 6);
  mmCtx.lineTo(r - 4.5, r + 5);
  mmCtx.lineTo(r + 4.5, r + 5);
  mmCtx.closePath();
  mmCtx.fill();
}

function updateHUD(force = false) {
  const p = state.player;
  $('hp-bar').style.width = `${p.hp}%`;
  $('hp-val').textContent = Math.round(p.hp);
  $('stam-bar').style.width = `${p.stamina}%`;
  $('stam-val').textContent = Math.round(p.stamina);
  $('bat-bar').style.width = `${p.battery}%`;
  $('bat-val').textContent = Math.round(p.battery);
  $('jimat-pill').innerHTML = `JIMAT <b>${p.got}/5</b>`;
  $('banished-pill').innerHTML = `DIUSIR <b>${state.banished}</b>`;
  const tasbihPill = $('tasbih-pill');
  const tasbihPillText = $('tasbih-pill-text') || tasbihPill;
  const tTasbih = $('t-tasbih');
  const tTasbihLabel = tTasbih.querySelector('.t-label') || tTasbih;
  if (state.tasbih.shieldTimer > 0) {
    const secs = Math.ceil(state.tasbih.shieldTimer);
    tasbihPillText.textContent = `PERISAI ${secs}d`;
    tasbihPill.classList.add('shield');
    tasbihPill.classList.remove('cooldown');
    tTasbihLabel.textContent = `${secs}d`;
    tTasbih.classList.remove('cooldown');
  } else if (state.tasbih.cooldown > 0) {
    const secs = Math.ceil(state.tasbih.cooldown);
    tasbihPillText.textContent = `COOLDOWN ${secs}d`;
    tasbihPill.classList.remove('shield');
    tasbihPill.classList.add('cooldown');
    tTasbihLabel.textContent = `${secs}d`;
    tTasbih.classList.add('cooldown');
  } else {
    tasbihPillText.textContent = isTouch ? 'TASBIH SIAP' : 'TASBIH [Q]';
    tasbihPill.classList.remove('shield', 'cooldown');
    tTasbihLabel.textContent = 'TASBIH';
    tTasbih.classList.remove('cooldown');
  }
  $('mode-pill').textContent = p.onMotor ? 'MOTOR' : 'JALAN KAKI';
  $('timer-pill').textContent = formatTime(state.elapsed);
  safeBadge.classList.toggle('hidden', !p.inSafe);

  objectiveLine.textContent = p.got >= 5
    ? 'Kembali ke MASJID (ikon hijau) sekarang!'
    : `Kumpulkan ${5 - p.got} Jimat lagi (ikon emas di kompas)`;

  const nearMotor = !p.onMotor && Math.hypot(p.x - state.motor.x, p.z - state.motor.z) < MOTOR_CFG.mountDist;
  if (nearMotor) {
    promptPill.textContent = isTouch ? 'Tap MOTOR untuk naik' : 'Tekan [E] untuk naik motor';
    promptPill.classList.remove('hidden');
  } else if (!isTouch && state.mode === 'playing' && document.pointerLockElement !== canvas && Boolean(canvas.requestPointerLock)) {
    promptPill.textContent = 'Klik layar untuk kunci kamera mouse (atau drag)';
    promptPill.classList.remove('hidden');
  } else {
    promptPill.classList.add('hidden');
  }

  $('t-motor').classList.toggle('hidden', !nearMotor && !p.onMotor);
  $('t-unstuck').classList.toggle('hidden', !p.onMotor);

  if (force || state.mode === 'playing') {
    updateCompass();
    drawMinimap();
  }
}

// ---------- Main Loop ----------
let lastTime = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

  if (state.toastTimer > 0) {
    state.toastTimer -= dt;
    if (state.toastTimer <= 0) toastEl.classList.remove('show');
  }
  if (state.damageFlash > 0) {
    state.damageFlash = Math.max(0, state.damageFlash - dt * 2.4);
    damageFlash.style.opacity = String(state.damageFlash * 0.72);
  }
  updateJumpscareRig(dt);
  updateTasbihVisuals(dt);

  if (state.mode === 'playing') {
    state.elapsed += dt;
    updatePlayerAndMotor(dt);
    if (state.mode === 'playing') {
      if (!mp || !mp.connected || mp.isHost) {
        updateGhosts(dt);
      }
      if (mp && mp.connected) {
        mp.sendLocalState({
          x: state.player.x,
          y: state.player.y,
          z: state.player.z,
          yaw: state.player.yaw,
          riding: state.player.onMotor,
          flashOn: state.player.lightOn,
          hp: state.player.hp,
        }, dt);
        if (mp.isHost) {
          worldSyncAccum += dt;
          if (worldSyncAccum >= 0.1) {
            worldSyncAccum = 0;
            mp.sendWorldSync({
              ghosts: ghosts.map((g) => ({ x: g.x, y: g.mesh.position.y, z: g.z, yaw: g.mesh.rotation.y, state: g.state })),
              motor: { x: state.motor.x, z: state.motor.z, yaw: state.motor.yaw },
            });
          }
        }
        syncRemoteAvatars();
      }
      updateHUD();
    }
  } else if (state.mode === 'reciting') {
    state.tasbih.reciteTimer -= dt;
    const ratio = Math.max(0, state.tasbih.reciteTimer / TASBIH_CFG.reciteTimeLimit);
    const bar = $('tasbih-timer-bar');
    const val = $('tasbih-timer-val');
    bar.style.width = `${ratio * 100}%`;
    bar.classList.toggle('low', state.tasbih.reciteTimer <= 5);
    val.textContent = `${Math.ceil(Math.max(0, state.tasbih.reciteTimer))}d`;
    val.classList.toggle('low', state.tasbih.reciteTimer <= 5);
    if (state.tasbih.reciteTimer <= 0 && !state.tasbih.pendingClose) {
      triggerTasbihFail('Waktu baca habis! Fokus dan baca dengan cepat.');
    }
    audio.silenceDynamic();
  } else if (state.mode === 'title') {
    // Atmospheric orbiting camera on title screen
    const a = now * 0.00014;
    camera.position.set(MOSQUE.x + Math.cos(a) * 34, 11.5, MOSQUE.z + Math.sin(a) * 34);
    camera.lookAt(MOSQUE.x, 3.8, MOSQUE.z);
    flashlight.intensity = 0;
  }

  // View Frustum Culling before rendering
  updateFrustumCulling();
  renderer.render(scene, camera);
}

// ---------- View Frustum Culling ----------
const _frustum = new THREE.Frustum();
const _projScreenMatrix = new THREE.Matrix4();
const _tmpSphere = new THREE.Sphere();
const _cullStats = {
  total: 0,
  visible: 0,
  culled: 0,
  ghostsVisible: 0,
  ghostsCulled: 0,
  riggedGhosts: 0,
};
const CULL_MAX_DIST_SQ = 128 * 128;

function updateFrustumCulling() {
  camera.updateMatrixWorld();
  _projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  _frustum.setFromProjectionMatrix(_projScreenMatrix);

  const cx = camera.position.x;
  const cz = camera.position.z;
  let total = 0;
  let visible = 0;
  let culled = 0;

  // 1. Static world groups (houses + mosque)
  const targets = worldData && worldData.cullTargets ? worldData.cullTargets : [];
  for (let i = 0; i < targets.length; i++) {
    const t = targets[i];
    const sp = t.sphere;
    const dx = sp.center.x - cx;
    const dz = sp.center.z - cz;
    const distOk = dx * dx + dz * dz <= (CULL_MAX_DIST_SQ + sp.radius * sp.radius * 4);
    const inView = distOk && _frustum.intersectsSphere(sp);
    t.obj.visible = inView;
    total++;
    if (inView) visible++;
    else culled++;
  }

  // 2. Ghosts (also skips skeletal bone update when culled)
  let gv = 0;
  let gc = 0;
  let rigged = 0;
  for (let i = 0; i < ghosts.length; i++) {
    const g = ghosts[i];
    if (g.rig) rigged++;
    if (g.state === 'BANISHED') {
      g.mesh.visible = false;
      gc++;
      culled++;
      total++;
      continue;
    }
    _tmpSphere.center.set(g.x, 1.4, g.z);
    _tmpSphere.radius = g.type === 'genderuwo' ? 3.2 : 2.6;
    const dx = g.x - cx;
    const dz = g.z - cz;
    const inView = (dx * dx + dz * dz <= CULL_MAX_DIST_SQ) && _frustum.intersectsSphere(_tmpSphere);
    g.mesh.visible = inView;
    total++;
    if (inView) { visible++; gv++; }
    else { culled++; gc++; }
  }

  // 3. Motor
  if (motorMesh && state.motor) {
    _tmpSphere.center.set(state.motor.x, 1.0, state.motor.z);
    _tmpSphere.radius = 3.2;
    const inView = _frustum.intersectsSphere(_tmpSphere);
    motorMesh.visible = inView;
    total++;
    if (inView) visible++;
    else culled++;
  }

  // 4. Jimat pickups (only if not yet collected)
  for (let i = 0; i < jimatItems.length; i++) {
    const j = jimatItems[i];
    if (j.got || !j.mesh) continue;
    _tmpSphere.center.set(j.x, 1.2, j.z);
    _tmpSphere.radius = 2.6;
    const inView = _frustum.intersectsSphere(_tmpSphere);
    j.mesh.visible = inView;
    total++;
    if (inView) visible++;
    else culled++;
  }

  _cullStats.total = total;
  _cullStats.visible = visible;
  _cullStats.culled = culled;
  _cullStats.ghostsVisible = gv;
  _cullStats.ghostsCulled = gc;
  _cullStats.riggedGhosts = rigged;
}

window.__GAME_DEBUG__ = () => ({
  mode: state.mode,
  player: {
    x: state.player.x,
    z: state.player.z,
    hp: state.player.hp,
    got: state.player.got,
    inSafe: state.player.inSafe,
    yaw: +state.player.yaw.toFixed(4),
    pitch: +state.player.pitch.toFixed(4),
  },
  camera: {
    x: +camera.position.x.toFixed(2),
    y: +camera.position.y.toFixed(2),
    z: +camera.position.z.toFixed(2),
    rx: +camera.rotation.x.toFixed(4),
    ry: +camera.rotation.y.toFixed(4),
    rz: +camera.rotation.z.toFixed(4),
    fov: camera.fov,
    aspect: +camera.aspect.toFixed(4),
  },
  pointerLocked: document.pointerLockElement === canvas,
  tasbih: {
    cooldown: state.tasbih.cooldown,
    shieldTimer: state.tasbih.shieldTimer,
    banished: state.banished,
    activeMode: state.tasbih.activeMode,
    challengeRef: state.tasbih.challenge?.ref || null,
    challengeLatin: state.tasbih.challenge?.latin || null,
    chainCorrectId: state.tasbih.chainChallenge?.correctVerse?.id || null,
  },
  cull: { ..._cullStats },
  ghosts: ghosts.map((g) => ({
    type: g.type,
    state: g.state,
    x: +g.x.toFixed(2),
    z: +g.z.toFixed(2),
    targetX: +g.targetX.toFixed(2),
    targetZ: +g.targetZ.toFixed(2),
    visible: g.mesh.visible,
    rigged: Boolean(g.rig),
    bones: g.rig ? g.rig.boneCount : 0,
  })),
});

// ---------- Co-op Multiplayer & Sketchfab GLB Assets ----------
let selectedRole = 'warga';
let worldSyncAccum = 0;
const remoteAvatars = new Map(); // peerId -> THREE.Group

function makeNameSprite(text, color = '#38bdf8') {
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(10,14,22,0.72)';
  c.beginPath();
  c.roundRect(12, 10, 232, 44, 12);
  c.fill();
  c.strokeStyle = color;
  c.lineWidth = 2.5;
  c.stroke();
  c.fillStyle = '#f8fafc';
  c.font = 'bold 26px system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text.slice(0, 14), 128, 33);
  const tex = new THREE.CanvasTexture(cv);
  const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  spr.scale.set(1.6, 0.4, 1);
  return spr;
}

function createRemoteAvatar(rp) {
  const g = new THREE.Group();
  const r = ROLES[rp.role] || ROLES.warga;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.32, 0.72, 6, 10),
    new THREE.MeshStandardMaterial({ color: r.shirt, roughness: 0.7 })
  );
  body.position.y = 0.85;
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.24, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2c39d, roughness: 0.75 })
  );
  head.position.y = 1.56;
  const accent = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.14, 0.32),
    new THREE.MeshStandardMaterial({ color: r.accent, roughness: 0.5 })
  );
  accent.position.set(0, 1.82, 0);
  const light = new THREE.SpotLight(0xfff1c9, 3.5, 16, Math.PI * 0.22, 0.5, 1.4);
  light.position.set(0.2, 1.35, -0.2);
  light.target.position.set(0, 0.9, -6);
  const tag = makeNameSprite(`${r.icon} ${rp.name || 'Teman'}`);
  tag.position.set(0, 2.25, 0);
  g.add(body, head, accent, light, light.target, tag);
  g.userData.flashLight = light;
  return g;
}

function syncRemoteAvatars() {
  // Remove disconnected players
  for (const [id, mesh] of remoteAvatars) {
    if (!mp.remotePlayers.has(id)) {
      scene.remove(mesh);
      remoteAvatars.delete(id);
    }
  }
  // Update or spawn active remote players
  for (const [id, rp] of mp.remotePlayers) {
    let av = remoteAvatars.get(id);
    if (!av) {
      av = createRemoteAvatar(rp);
      remoteAvatars.set(id, av);
      scene.add(av);
    }
    av.position.set(rp.x || 0, 0, rp.z || 0);
    av.rotation.y = rp.yaw || 0;
    if (av.userData.flashLight) {
      av.userData.flashLight.visible = rp.flashOn !== false;
    }
  }
}

function updateMpUI(info) {
  const st = $('mp-status');
  const pill = $('mp-pill');
  const pingBtn = $('btn-ping');
  const inviteBtn = $('btn-copy-invite');
  if (info?.connected && info?.code) {
    if (st) st.textContent = `${info.isHost ? 'Host' : 'Tamu'} • Room ${info.code} • ${info.players} pemain online`;
    if (pill) {
      pill.textContent = `ROOM ${info.code} • ${info.players}p`;
      pill.classList.remove('hidden');
    }
    if (pingBtn) pingBtn.classList.remove('hidden');
    if (inviteBtn) inviteBtn.classList.remove('hidden');
  } else {
    if (st) st.textContent = 'Mode: Solo (offline-ready)';
    if (pill) pill.classList.add('hidden');
    if (pingBtn) pingBtn.classList.add('hidden');
    if (inviteBtn) inviteBtn.classList.add('hidden');
  }
}

const mp = new MultiplayerClient({
  onStatus: updateMpUI,
  onToast: (msg) => showToast(msg, false, 3.2),
  onPlayerLeave: (id, name) => {
    const av = remoteAvatars.get(id);
    if (av) { scene.remove(av); remoteAvatars.delete(id); }
    showToast(`${name || 'Pemain'} keluar dari room.`, false, 2.5);
    updateMpUI({ connected: mp.connected, isHost: mp.isHost, code: mp.roomCode, players: mp.getPlayerCount() });
  },
  onJimatPickup: (idx, byName) => {
    const j = jimatItems[idx];
    if (!j || j.got) return;
    j.got = true;
    j.mesh.visible = false;
    state.player.got += 1;
    audio.playPickup();
    updateJimatChips();
    showToast(`${byName || 'Teman'} menemukan ${j.name}! (${state.player.got}/5)`, false, 3.5);
  },
  onWorldSync: (msg) => {
    if (Array.isArray(msg.ghosts)) {
      for (let i = 0; i < Math.min(msg.ghosts.length, ghosts.length); i++) {
        const s = msg.ghosts[i];
        const g = ghosts[i];
        g.x = s.x;
        g.z = s.z;
        g.state = s.state || g.state;
        g.mesh.position.set(g.x, s.y ?? 0, g.z);
        g.mesh.rotation.y = s.yaw ?? g.mesh.rotation.y;
      }
    }
    if (msg.motor && !state.player.onMotor) {
      state.motor.x = msg.motor.x;
      state.motor.z = msg.motor.z;
      state.motor.yaw = msg.motor.yaw;
      motorMesh.position.set(msg.motor.x, 0, msg.motor.z);
      motorMesh.rotation.y = msg.motor.yaw;
    }
  },
});

function getPlayerProfile() {
  const nameInput = $('player-name');
  const cleanName = (nameInput?.value || 'Warga').trim().slice(0, 14) || 'Warga';
  return { name: cleanName, role: selectedRole };
}

function getInviteUrl() {
  if (!mp.roomCode) return '';
  const u = new URL(window.location.href);
  u.searchParams.set('room', mp.roomCode);
  return u.toString();
}

// Role picker buttons
document.querySelectorAll('#role-picker .role-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#role-picker .role-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedRole = btn.dataset.role || 'warga';
    mp.role = selectedRole;
  });
});

$('player-name')?.addEventListener('input', () => {
  mp.playerName = getPlayerProfile().name;
});

$('btn-host')?.addEventListener('click', async () => {
  const prof = getPlayerProfile();
  const st = $('mp-status');
  if (st) st.textContent = 'Membuat room P2P…';
  try {
    const res = await mp.host(prof.name, prof.role);
    const inp = $('room-code-input');
    if (inp) inp.value = res.code;
    try { await navigator.clipboard.writeText(getInviteUrl()); } catch (_) {}
    showToast(`Room ${res.code} aktif! Link invite disalin.`, false, 4.0);
  } catch (err) {
    if (st) st.textContent = `Gagal buat room: ${err.message}`;
  }
});

$('btn-join')?.addEventListener('click', async () => {
  const code = ($('room-code-input')?.value || '').trim().toUpperCase();
  if (!code) {
    showToast('Masukkan kode room dulu.', false, 2.5);
    return;
  }
  const prof = getPlayerProfile();
  const st = $('mp-status');
  if (st) st.textContent = `Menghubungkan ke room ${code}…`;
  try {
    await mp.join(code, prof.name, prof.role);
    showToast(`Terhubung ke Room ${code}!`, false, 3.0);
  } catch (err) {
    if (st) st.textContent = `Gagal gabung: ${err.message}`;
  }
});

$('btn-copy-invite')?.addEventListener('click', async () => {
  const url = getInviteUrl();
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    showToast(`Link invite disalin: ?room=${mp.roomCode}`, false, 3.0);
  } catch (_) {
    showToast(`Kode room: ${mp.roomCode}`, false, 3.5);
  }
});

$('btn-ping')?.addEventListener('click', () => {
  if (!mp.connected) return;
  mp.sendPing('Kumpul di dekatku!');
  showToast('📣 Ping dikirim ke teman!', false, 2.0);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyG' && state.mode === 'playing' && mp.connected) {
    mp.sendPing('Awas hantu di sini!');
    showToast('📣 Ping dikirim ke teman!', false, 2.0);
  }
});

// Pre-fill room code from ?room=XXXX invite link
const urlRoom = new URLSearchParams(window.location.search).get('room');
if (urlRoom) {
  const inp = $('room-code-input');
  if (inp) inp.value = urlRoom.toUpperCase();
  const st = $('mp-status');
  if (st) st.textContent = `Kode undangan: ${urlRoom.toUpperCase()} — klik GABUNG`;
}

// Preload active CC0 Mint.gg GLB models from ./assets/models/ (skip unused house/mosque to save ~6 MB on mobile)
const ACTIVE_GLB_KEYS = ['kunti', 'pocong', 'genderuwo', 'motor'];
const assetBadge = $('asset-badge');
preloadSketchfabAssets(ACTIVE_GLB_KEYS).then((res) => {
  const loadedKeys = Object.entries(res || {}).filter(([, ok]) => ok).map(([k]) => k);
  const count = loadedKeys.length;
  if (count > 0) {
    if (assetBadge) assetBadge.textContent = `Model 3D GLB aktif: ${count} (Mint.gg CC0)`;
    glbAssetsReady = true;
    upgradeGhostsWithGlb();
    const riggedCount = ghosts.filter((g) => Boolean(g.rig)).length;
    if (assetBadge) {
      assetBadge.textContent = riggedCount > 0
        ? `GLB aktif: ${count} · Auto-rig ${riggedCount} hantu · Frustum Cull ON`
        : `Model 3D GLB aktif: ${count} (Mint.gg CC0)`;
    }
    // Clear cached procedural scare clones so jumpscare uses the real Mint.gg GLB models
    for (const m of scareClones.values()) scareRig.remove(m);
    scareClones.clear();
    const motorGlb = instantiateAsset('motor', 1.35);
    if (motorGlb && motorMesh) {
      // Keep headlight cone/glow if present; replace body meshes with GLB
      const keepLights = motorMesh.children.filter((c) => c.isLight || c.isSpotLight || c.isPointLight);
      motorMesh.clear();
      motorMesh.add(motorGlb);
      for (const l of keepLights) motorMesh.add(l);
    }
  } else {
    if (assetBadge) assetBadge.textContent = '3D Prosedural + siap GLB';
  }
}).catch(() => {
  if (assetBadge) assetBadge.textContent = '3D Prosedural aktif';
});

// Boot
syncSettingsUI();
resetGame();
requestAnimationFrame(loop);
