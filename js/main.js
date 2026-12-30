// Kampung Angker 3D — Main Game Engine & Loop
import * as THREE from 'three';
import {
  HALF_WORLD, ROAD_CENTERS, ROAD_WIDTH, MOSQUE, CEMETERY, JIMAT_DEFS,
  PLAYER_CFG, MOTOR_CFG, GHOST_CFG, GRAPHICS_PRESETS,
  detectIsTouch, loadSettings, saveSettings, loadBestTime, saveBestTime, formatTime,
} from './config.js?v=20261230-7';
import { SpatialCollision } from './collision.js';
import { createTextures } from './textures.js';
import { AudioManager } from './audio.js?v=20261230-3';
import { createGhostMesh, createMotorMesh, createJimatMesh } from './entities.js';
import { buildWorld } from './world.js?v=20261230-5';
import { preloadSketchfabAssets, instantiateAsset } from './assets.js';
import { autoRigGhost, updateGhostRig } from './autorig.js?v=20261230-6';
import { MultiplayerClient, ROLES } from './multiplayer.js';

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
function buildGhosts() {
  ghosts.forEach((g) => scene.remove(g.mesh));
  ghosts.length = 0;

  GHOST_SPAWN_TYPES.forEach((type, i) => {
    const mesh = createGhostMesh(type, tex.glow);
    let x = 0;
    let z = 0;
    if (i < 3) {
      // Cemetery guardians
      x = CEMETERY.x + (i - 1) * 10;
      z = CEMETERY.z + (i % 2 === 0 ? 8 : -8);
    } else {
      let tries = 0;
      do {
        x = (Math.random() - 0.5) * (HALF_WORLD * 1.75);
        z = (Math.random() - 0.5) * (HALF_WORLD * 1.75);
        tries++;
      } while (
        tries < 60 &&
        (Math.hypot(x - MOSQUE.x, z - MOSQUE.z) < 42 || col.isBlocked(x, z, 1.0))
      );
    }
    mesh.position.set(x, 0, z);
    scene.add(mesh);
    ghosts.push({
      type,
      cfg: GHOST_CFG[type],
      mesh,
      x,
      z,
      homeX: x,
      homeZ: z,
      yaw: Math.random() * Math.PI * 2,
      state: 'PATROL', // PATROL | INVESTIGATE | CHASE | RETREAT | COOLDOWN
      stateTimer: 0,
      targetX: x,
      targetZ: z,
      phase: Math.random() * 10,
      cd: 0,
      soundCd: 4 + Math.random() * 8,
    });
  });
}

// ---------- Game State ----------
const state = {
  mode: 'title', // title | playing | paused | won | lost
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

function resetKeys() {
  keys.clear();
  isDragging = false;
  joyX = 0;
  joyY = 0;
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

function syncSettingsUI() {
  $('opt-quality').value = settings.quality;
  $('opt-sens').value = String(settings.sensitivity);
  $('opt-master').value = String(settings.masterVol);
  $('opt-ambient').value = String(settings.ambientVol);
  $('opt-sfx').value = String(settings.sfxVol);
  $('opt-reduce-scare').checked = !!settings.reduceScare;
  $('btn-mute').textContent = settings.muted ? '🔇' : '🔊';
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
  if (!isTouch && canvas.requestPointerLock) {
    try { canvas.requestPointerLock(); } catch { /* drag fallback works */ }
  }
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
    if (!isTouch && canvas.requestPointerLock) {
      try { canvas.requestPointerLock(); } catch { /* ignore */ }
    }
  }
}

function finishGame(won) {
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
window.addEventListener('resize', () => {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

window.addEventListener('blur', resetKeys);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state.mode === 'playing') {
    togglePause(false);
  }
});

window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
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
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

// Pointer Lock + Drag-to-look fallback
canvas.addEventListener('mousedown', (e) => {
  if (state.mode !== 'playing' || isTouch) return;
  audio.resume();
  if (document.pointerLockElement === canvas) {
    if (e.button === 0) toggleLight();
  } else {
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
    dx = e.movementX;
    dy = e.movementY;
  } else if (isDragging) {
    dx = e.clientX - lastPointerX;
    dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
  } else {
    return;
  }
  state.player.yaw -= dx * sens;
  state.player.pitch = Math.max(-1.05, Math.min(1.05, state.player.pitch - dy * sens));
});

// Touch Controls
const joyZone = $('joy-zone');
const joyThumb = $('joy-thumb');
joyZone.addEventListener('touchstart', (e) => {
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
  const t = e.changedTouches[0];
  lookActiveId = t.identifier;
  lookLastX = t.clientX;
  lookLastY = t.clientY;
}, { passive: true });
lookZone.addEventListener('touchmove', (e) => {
  if (state.mode !== 'playing') return;
  for (const t of e.changedTouches) {
    if (t.identifier === lookActiveId) {
      const dx = t.clientX - lookLastX;
      const dy = t.clientY - lookLastY;
      lookLastX = t.clientX;
      lookLastY = t.clientY;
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
});
$('opt-master').addEventListener('input', (e) => {
  settings.masterVol = Number(e.target.value);
  saveSettings(settings);
  audio.applySettings(settings);
});
$('opt-ambient').addEventListener('input', (e) => {
  settings.ambientVol = Number(e.target.value);
  saveSettings(settings);
  audio.applySettings(settings);
});
$('opt-sfx').addEventListener('input', (e) => {
  settings.sfxVol = Number(e.target.value);
  saveSettings(settings);
  audio.applySettings(settings);
});
$('opt-reduce-scare').addEventListener('change', (e) => {
  settings.reduceScare = e.target.checked;
  saveSettings(settings);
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
    g.phase += dt;
    g.cd = Math.max(0, g.cd - dt);
    g.soundCd -= dt;

    const dx = p.x - g.x;
    const dz = p.z - g.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    if (dist < nearest) nearest = dist;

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

    // 5-state AI transitions
    if (g.state === 'COOLDOWN') {
      g.stateTimer -= dt;
      if (g.stateTimer <= 0) g.state = 'PATROL';
    } else if (lit && g.type !== 'genderuwo') {
      g.state = 'RETREAT';
      g.stateTimer = 1.6;
    } else if (g.state === 'RETREAT') {
      g.stateTimer -= dt;
      if (g.stateTimer <= 0) g.state = 'PATROL';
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
        g.state = 'PATROL';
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
    } else if (g.state === 'PATROL') {
      const tx = g.targetX - g.x;
      const tz = g.targetZ - g.z;
      const td = Math.hypot(tx, tz);
      if (td < 2.2) {
        g.targetX = g.homeX + (Math.random() - 0.5) * 32;
        g.targetZ = g.homeZ + (Math.random() - 0.5) * 32;
      } else {
        moveX = tx / td;
        moveZ = tz / td;
      }
      spd = g.cfg.speed * 0.6;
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
  cull: { ..._cullStats },
  ghosts: ghosts.map((g) => ({
    type: g.type,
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
    for (const g of ghosts) {
      const targetH = g.type === 'genderuwo' ? 2.8 : g.type === 'kunti' ? 2.05 : 1.9;
      const glbMesh = instantiateAsset(g.type, targetH);
      if (glbMesh) {
        g.mesh.clear();
        g.mesh.add(glbMesh);
        g.mesh.updateMatrixWorld(true);
        const rig = autoRigGhost(glbMesh, g.type);
        g.rig = rig;
      }
    }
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
