import * as THREE from 'three';
import type { ActionCameraMode, RegisteredTerrainId } from './dioramaRegistry';
import type { WorldAtmospherePreset } from './dioramaWorldAssets';

/**
 * Locked 3-mood lighting architecture for Director-studio 3D scenes:
 * - daylight_desert: bright sunlit desert haze
 * - golden_dusk: warm amber low-angle sunset with cool blue rim
 * - night_tracer: moonlit tactical night with high-contrast cool rim
 *
 * Every preset guarantees:
 * - Gradient sky dome (skyTopHex -> skyMidHex -> skyHorizonHex + horizonGlowHex)
 * - HemisphereLight intensity >= 1.1
 * - Strong directional key light with shadows
 * - Cool rear rim light intensity >= 0.9
 * - Distance Fog matching the exact horizon color (fogHex === skyHorizonHex)
 */
export type LightingMoodId = 'daylight_desert' | 'golden_dusk' | 'night_tracer';

export type ProceduralGroundKind = 'desert' | 'mud' | 'tarmac' | 'neutral';

export interface LightingMoodPreset extends WorldAtmospherePreset {
  id: LightingMoodId;
  label: string;
  swatchHex: string;
  hemiIntensity: number;
  rimHex: number;
  rimIntensity: number;
  keyPos: readonly [number, number, number];
  rimPos: readonly [number, number, number];
  groundTintHex: number;
  exposure: number;
}

export const LIGHTING_MOOD_ORDER: ReadonlyArray<LightingMoodId> = [
  'daylight_desert',
  'golden_dusk',
  'night_tracer',
];

export const LIGHTING_MOOD_PRESETS: Record<LightingMoodId, LightingMoodPreset> = {
  daylight_desert: {
    id: 'daylight_desert',
    label: 'Daylight Desert',
    swatchHex: '#d9c2a0',
    skyTopHex: 0x2a669a,
    skyMidHex: 0x76acd6,
    skyHorizonHex: 0xdcc4a2,
    horizonGlowHex: 0xfbe5ba,
    fogHex: 0xdcc4a2,
    fogDensity: 0.011,
    hemiSkyHex: 0xe6f2ff,
    hemiGroundHex: 0x8a6d4b,
    hemiIntensity: 1.3,
    keyHex: 0xfff2d8,
    keyIntensity: 2.35,
    keyPos: [18, 28, 16],
    rimHex: 0x9cd4ff,
    rimIntensity: 1.05,
    rimPos: [-16, 11, -22],
    groundTintHex: 0xb99d73,
    exposure: 1.02,
  },
  golden_dusk: {
    id: 'golden_dusk',
    label: 'Golden Dusk',
    swatchHex: '#d48555',
    skyTopHex: 0x1a2648,
    skyMidHex: 0x6c4868,
    skyHorizonHex: 0xd88754,
    horizonGlowHex: 0xffc67d,
    fogHex: 0xd88754,
    fogDensity: 0.0124,
    hemiSkyHex: 0xffd2a8,
    hemiGroundHex: 0x4b3542,
    hemiIntensity: 1.26,
    keyHex: 0xffcb84,
    keyIntensity: 2.25,
    keyPos: [-20, 13, 18],
    rimHex: 0x84c4ff,
    rimIntensity: 1.35,
    rimPos: [18, 12, -24],
    groundTintHex: 0x8e725b,
    exposure: 1.06,
  },
  night_tracer: {
    id: 'night_tracer',
    label: 'Night Tracer',
    swatchHex: '#132245',
    skyTopHex: 0x0b1428,
    skyMidHex: 0x132245,
    skyHorizonHex: 0x1d315c,
    horizonGlowHex: 0x3f6aa8,
    fogHex: 0x1d315c,
    fogDensity: 0.0126,
    hemiSkyHex: 0x96c4f8,
    hemiGroundHex: 0x263a5a,
    hemiIntensity: 1.38,
    keyHex: 0xd8ebff,
    keyIntensity: 2.15,
    keyPos: [-16, 24, 18],
    rimHex: 0x7de0ff,
    rimIntensity: 1.75,
    rimPos: [16, 12, -26],
    groundTintHex: 0x455870,
    exposure: 1.12,
  },
};

export const LIGHTING_MOOD_LIST: ReadonlyArray<LightingMoodPreset> = LIGHTING_MOOD_ORDER.map(
  (id) => LIGHTING_MOOD_PRESETS[id],
);

export function isLightingMoodId(value?: string | null): value is LightingMoodId {
  if (!value) return false;
  return Object.prototype.hasOwnProperty.call(LIGHTING_MOOD_PRESETS, value);
}

/**
 * Maps canonical IDs and legacy mood names cleanly onto the 3 locked presets.
 */
export function normalizeLightingMoodId(value?: string | null): LightingMoodId | undefined {
  if (!value) return undefined;
  const norm = value.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (isLightingMoodId(norm)) return norm;
  if (
    norm === 'day' ||
    norm === 'daylight' ||
    norm === 'noon' ||
    norm === 'clear' ||
    norm === 'desert' ||
    norm === 'desert_dust' ||
    norm === 'arctic_blue' ||
    norm.includes('desert') ||
    norm.includes('day')
  ) {
    return 'daylight_desert';
  }
  if (
    norm === 'dawn' ||
    norm === 'dawn_strike' ||
    norm === 'dusk' ||
    norm === 'sunset' ||
    norm === 'sunrise' ||
    norm === 'golden' ||
    norm === 'inferno_amber' ||
    norm === 'amber' ||
    norm === 'ember' ||
    norm.includes('dusk') ||
    norm.includes('dawn') ||
    norm.includes('gold') ||
    norm.includes('amber') ||
    norm.includes('sunset')
  ) {
    return 'golden_dusk';
  }
  if (
    norm === 'night' ||
    norm === 'midnight' ||
    norm === 'midnight_port' ||
    norm === 'storm' ||
    norm === 'storm_front' ||
    norm === 'dark' ||
    norm === 'orbital_void' ||
    norm === 'tracer' ||
    norm.includes('night') ||
    norm.includes('midnight') ||
    norm.includes('storm') ||
    norm.includes('dark') ||
    norm.includes('orbit')
  ) {
    return 'night_tracer';
  }
  return undefined;
}

export function resolveLightingMood(
  moodId: string | undefined,
  fallbackAtm?: WorldAtmospherePreset,
): LightingMoodPreset {
  const norm = normalizeLightingMoodId(moodId);
  if (norm) return LIGHTING_MOOD_PRESETS[norm];

  // Infer closest locked preset from fallback atmosphere brightness when moodId is absent
  if (fallbackAtm) {
    const r = (fallbackAtm.skyHorizonHex >> 16) & 0xff;
    const g = (fallbackAtm.skyHorizonHex >> 8) & 0xff;
    const b = fallbackAtm.skyHorizonHex & 0xff;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luma < 92) return LIGHTING_MOOD_PRESETS.night_tracer;
    if (r - b > 42 && luma < 185) return LIGHTING_MOOD_PRESETS.golden_dusk;
    return LIGHTING_MOOD_PRESETS.daylight_desert;
  }

  return LIGHTING_MOOD_PRESETS.daylight_desert;
}

export function defaultMoodForTerrain(terrain: RegisteredTerrainId): LightingMoodId {
  switch (terrain) {
    case 'desert_dunes':
    case 'snow_ridges':
      return 'daylight_desert';
    case 'runway_tarmac':
    case 'muddy_plains':
      return 'golden_dusk';
    case 'ocean':
    case 'orbital_earth':
    default:
      return 'night_tracer';
  }
}

export function configureShadowKeyLight(
  key: THREE.DirectionalLight,
  extent = 32,
  mapSize = 2048,
): void {
  key.castShadow = true;
  key.shadow.mapSize.set(mapSize, mapSize);
  key.shadow.camera.left = -extent;
  key.shadow.camera.right = extent;
  key.shadow.camera.top = extent;
  key.shadow.camera.bottom = -extent;
  key.shadow.camera.near = 2;
  key.shadow.camera.far = 180;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.035;
  key.shadow.camera.updateProjectionMatrix();
}

// ============================================================================
// Deterministic Procedural Ground Textures (zero Math.random())
// ============================================================================

function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function tileableValueNoise(
  u: number,
  v: number,
  freq: number,
  seed: number,
): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % freq) + freq) % freq;
  const iy0 = ((y0 % freq) + freq) % freq;
  const ix1 = (ix0 + 1) % freq;
  const iy1 = (iy0 + 1) % freq;
  const n00 = hash2d(ix0, iy0, seed);
  const n10 = hash2d(ix1, iy0, seed);
  const n01 = hash2d(ix0, iy1, seed);
  const n11 = hash2d(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbmTileable(u: number, v: number, baseFreq: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < 4; o++) {
    sum += tileableValueNoise(u, v, freq, seed + o * 17) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.48;
  }
  return sum / norm;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

export function groundTextureKindForTerrain(terrain: string): ProceduralGroundKind {
  const k = terrain.trim().toLowerCase();
  if (k.includes('desert') || k.includes('dune') || k.includes('sand') || k.includes('arid')) {
    return 'desert';
  }
  if (k.includes('mud') || k.includes('plain') || k.includes('trench') || k.includes('field')) {
    return 'mud';
  }
  if (
    k.includes('tarmac') ||
    k.includes('runway') ||
    k.includes('asphalt') ||
    k.includes('urban') ||
    k.includes('city') ||
    k.includes('airbase')
  ) {
    return 'tarmac';
  }
  return 'neutral';
}

const groundTextureCache = new Map<string, THREE.CanvasTexture>();

/**
 * Generates a cached, seamless, deterministic procedural ground texture so
 * desert, mud, and tarmac slabs never render as flat solid-color planes.
 * Returns null gracefully when running outside a DOM environment (SSR/Node tests).
 */
export function createProceduralGroundTexture(
  kind: ProceduralGroundKind,
  repeat = 10,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const rpt = Math.max(1, Math.round(repeat * 10) / 10);
  const cacheKey = `${kind}:${rpt}`;
  const cached = groundTextureCache.get(cacheKey);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const TWO_PI = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      let r = 228;
      let g = 228;
      let b = 228;

      if (kind === 'desert') {
        // Subtle wind-swept sand ripples + fine mineral grain (kept bright so tint multiplies cleanly)
        const nBroad = fbmTileable(u, v, 4, 101);
        const ripplePhase =
          u * TWO_PI * 2 +
          v * TWO_PI * 7 +
          Math.sin(u * TWO_PI * 2 + nBroad * 2.2) * 1.1;
        const ripple = Math.sin(ripplePhase) * 0.5 + 0.5;
        const grain = hash2d(x, y, 307);
        const lum = 0.8 + (nBroad - 0.5) * 0.14 + (ripple - 0.5) * 0.11 + (grain - 0.5) * 0.09;
        r = lum * 255 * 1.03;
        g = lum * 255 * 0.99;
        b = lum * 255 * 0.91;
      } else if (kind === 'mud') {
        // Earthy damp mottling, subtle wheel-rut bands, and fine grit pebbles
        const nMottle = fbmTileable(u, v, 5, 211);
        const nDetail = fbmTileable(u, v, 12, 419);
        const rutDist = Math.min(Math.abs(u - 0.28), Math.abs(u - 0.72));
        const rut = Math.exp(-rutDist * rutDist * 190) * -0.09;
        const pebble = hash2d(x, y, 521) > 0.978 ? -0.14 : (hash2d(x, y, 617) - 0.5) * 0.08;
        const lum = 0.82 + (nMottle - 0.5) * 0.2 + (nDetail - 0.5) * 0.12 + rut + pebble;
        r = lum * 255 * 1.02;
        g = lum * 255 * 0.98;
        b = lum * 255 * 0.93;
      } else if (kind === 'tarmac') {
        // Fine asphalt aggregate noise + faint expansion seams + longitudinal scuff bands
        const nPatch = fbmTileable(u, v, 4, 709);
        const agg = hash2d(x, y, 823);
        const aggFine = hash2d(x >> 1, y >> 1, 911);
        const seamX = x % 64 === 0 || x % 64 === 1 ? -0.13 : 0;
        const seamY = y % 64 === 0 || y % 64 === 1 ? -0.1 : 0;
        const scuff =
          Math.exp(-Math.pow((u - 0.35) * 9, 2)) * -0.045 +
          Math.exp(-Math.pow((u - 0.65) * 9, 2)) * -0.045;
        const lum =
          0.84 +
          (nPatch - 0.5) * 0.11 +
          (agg - 0.5) * 0.14 +
          (aggFine - 0.5) * 0.07 +
          seamX +
          seamY +
          scuff;
        r = lum * 255 * 0.98;
        g = lum * 255 * 0.99;
        b = lum * 255 * 1.01;
      } else {
        const nBroad = fbmTileable(u, v, 5, 991);
        const grit = hash2d(x, y, 1013);
        const lum = 0.86 + (nBroad - 0.5) * 0.12 + (grit - 0.5) * 0.07;
        r = lum * 255;
        g = lum * 255;
        b = lum * 255;
      }

      data[idx] = clampByte(r);
      data[idx + 1] = clampByte(g);
      data[idx + 2] = clampByte(b);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rpt, rpt);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.sharedCachedTexture = true;
  tex.needsUpdate = true;

  groundTextureCache.set(cacheKey, tex);
  return tex;
}

export function normalizeDioramaCameraMode(
  rawMode: string | undefined,
  fallback: ActionCameraMode = 'auto',
): ActionCameraMode {
  if (!rawMode) return fallback;
  const norm = rawMode.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (norm === 'dome') return 'orbit';
  if (
    norm === 'auto' ||
    norm === 'orbit' ||
    norm === 'chase' ||
    norm === 'flyby' ||
    norm === 'topdown' ||
    norm === 'low_angle' ||
    norm === 'manual' ||
    norm === 'spline'
  ) {
    return norm;
  }
  return fallback;
}

export function clampDioramaSpeed(speed?: number): number {
  if (typeof speed !== 'number' || !Number.isFinite(speed)) return 1.0;
  return Math.max(0.5, Math.min(1.5, Number(speed.toFixed(2))));
}

export function clampDioramaDuration(durationSec?: number, fallback = 4.5): number {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec)) return fallback;
  return Math.max(2.5, Math.min(8.0, Number(durationSec.toFixed(1))));
}

export function clampDioramaFov(fov?: number, fallback = 42): number {
  if (typeof fov !== 'number' || !Number.isFinite(fov)) return fallback;
  return Math.max(28, Math.min(65, Math.round(fov)));
}
