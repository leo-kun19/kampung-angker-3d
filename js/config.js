// Core constants & persisted settings for Kampung Angker 3D

export const WORLD_SIZE = 240; // -120..120 world units (meters-like)
export const HALF_WORLD = WORLD_SIZE / 2;
export const ROAD_WIDTH = 9;
export const ROAD_CENTERS = [-84, -28, 28, 84];

export const MOSQUE = {
  x: -56,
  z: -56,
  w: 18,
  d: 16,
  safeRadius: 21,
  courtyardX: -56,
  courtyardZ: -44,
};

export const CEMETERY = {
  x: 56,
  z: 56,
  w: 42,
  d: 42,
};

export const JIMAT_DEFS = [
  { id: 'keris', name: 'Keris', x: 56, z: 56, color: 0xf7c95c, zone: 'Pemakaman Tua' },
  { id: 'kemenyan', name: 'Kemenyan', x: 96, z: -84, color: 0xffa852, zone: 'Ujung Timur' },
  { id: 'bunga', name: 'Bunga 7 Rupa', x: -84, z: 96, color: 0xff7db4, zone: 'Kebun Selatan' },
  { id: 'tasbih', name: 'Tasbih', x: 96, z: 96, color: 0x69e3a8, zone: 'Sudut Tenggara' },
  { id: 'akik', name: 'Batu Akik', x: -10, z: -12, color: 0x6cc9ff, zone: 'Gang Tengah' },
];

export const PLAYER_CFG = {
  eyeHeight: 1.72,
  motorEyeHeight: 1.55,
  radius: 0.65,
  walkSpeed: 6.4,
  sprintSpeed: 10.6,
  staminaDrain: 24,
  staminaRegen: 15,
  batteryDrain: 2.35, // % per sec when light is on
  batteryRegen: 1.15, // % per sec when light is off
  flashRange: 30,
  flashCosAngle: Math.cos(0.42),
};

export const MOTOR_CFG = {
  radius: 1.05,
  maxSpeed: 19.5,
  maxReverse: -6.5,
  accel: 16.5,
  brake: 22.0,
  turnRate: 2.15,
  offroadMul: 0.72,
  mountDist: 4.5,
};

export const GHOST_SPEED_MUL = 1.35;

export const GHOST_CFG = {
  pocong: {
    label: 'POCONG',
    speed: 5.4 * GHOST_SPEED_MUL,
    chaseSpeed: 6.7 * GHOST_SPEED_MUL,
    senseRange: 24,
    damage: 16,
    cooldown: 2.2,
    height: 2.2,
  },
  kunti: {
    label: 'KUNTILANAK',
    speed: 5.8 * GHOST_SPEED_MUL,
    chaseSpeed: 7.4 * GHOST_SPEED_MUL,
    senseRange: 34,
    damage: 22,
    cooldown: 2.0,
    height: 2.35,
  },
  genderuwo: {
    label: 'GENDERUWO',
    speed: 3.6 * GHOST_SPEED_MUL,
    chaseSpeed: 4.7 * GHOST_SPEED_MUL,
    senseRange: 28,
    damage: 32,
    cooldown: 2.6,
    height: 3.25,
  },
};

export const TASBIH_CFG = {
  range: 28,           // meters: ghosts inside this radius are banished immediately
  fallbackRange: 36,   // meters: if none in range, banish nearest ghost within this radius
  retreatRange: 48,    // meters: ghosts further out are driven into retreat
  banishDuration: 40,  // seconds before a banished ghost respawns far away
  shieldDuration: 15,  // seconds of sacred aura shield if cast when no ghost is nearby
  cooldown: 5,         // seconds cooldown after successful cast
  failCooldown: 3,     // seconds penalty cooldown after wrong recitation
  reciteTimeLimit: 20, // seconds allowed to recite/complete Surah in modal
  healOnSuccess: 12,   // HP restored on successful recitation
};

export const GRAPHICS_PRESETS = {
  low: { dpr: 1.0, shadows: false, shadowSize: 512, antialias: false, fogDensity: 0.032 },
  medium: { dpr: 1.35, shadows: true, shadowSize: 512, antialias: true, fogDensity: 0.028 },
  high: { dpr: 1.75, shadows: true, shadowSize: 1024, antialias: true, fogDensity: 0.025 },
};

const SETTINGS_KEY = 'kampung_angker_3d_settings_v1';
const BEST_KEY = 'kampung_angker_3d_best_sec_v1';

export function detectIsTouch() {
  return (
    window.matchMedia('(pointer: coarse)').matches ||
    window.matchMedia('(any-pointer: coarse)').matches ||
    'ontouchstart' in window ||
    (navigator.maxTouchPoints || 0) > 0
  );
}

export function loadSettings() {
  const isTouch = detectIsTouch();
  const defaults = {
    quality: isTouch ? 'low' : 'medium',
    sensitivity: 1.0,
    masterVol: 0.75,
    ambientVol: 0.55,
    sfxVol: 0.85,
    reduceScare: false,
    muted: false,
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // ignore quota errors
  }
}

export function loadBestTime() {
  try {
    const v = Number(localStorage.getItem(BEST_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

export function saveBestTime(sec) {
  const prev = loadBestTime();
  if (prev === null || sec < prev) {
    try {
      localStorage.setItem(BEST_KEY, String(Math.floor(sec)));
    } catch {
      // ignore
    }
    return true;
  }
  return false;
}

export function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
