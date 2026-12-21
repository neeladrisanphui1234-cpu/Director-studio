import * as THREE from 'three';
import {
  CATALOG_ASSETS,
  type CatalogAssetHandle,
  createCatalogAsset,
} from './dioramaCatalogAll';
import {
  type TerrainHeightKind,
  sampleGroundHeight,
} from './dioramaCollisionAndPhysics';
import {
  applyUniversalFlagDecals,
  updateFlagDecals,
} from './dioramaFlagDecals';
import { makeCelToonMaterial } from './dioramaMotionRig';
import {
  createProceduralGroundTexture,
  groundTextureKindForTerrain,
  resolveLightingMood as resolveLockedLightingMood,
} from './dioramaLightingPresets';
import {
  type ExplodedViewHandle,
  applyExplodedView,
  disposeExplodedView,
  prepareExplodedView,
} from './explodedView';
import {
  resolveSandboxSpacing,
  type SandboxPlacementItem,
} from './dioramaBattleSandbox';
import {
  DEFAULT_LINGERING_SMOKE_SEC,
  IMPACT_HIT_STOP_SEC,
  getSoftSmokeSpriteTexture,
} from './dioramaDestructionAndFX';
import type { Faction } from './types';

// ============================================================================
// SceneScriptV2 Schema (3–12 JSON scenes stitched into one 9:16 timeline)
// ============================================================================

export type SceneScriptVec3 = [number, number, number];
export type SceneScriptTeam = 'blue' | 'red' | 'neutral' | 'prop';
export type SceneScriptEventType =
  | 'fire'
  | 'launch'
  | 'hit'
  | 'explode'
  | 'light_sweep'
  | 'flyby'
  | 'explode_view'
  | 'sfx';
export type SceneScriptCameraMode =
  | 'low_angle'
  | 'chase'
  | 'flyby'
  | 'topdown'
  | 'orbit';
export type SceneScriptCaptionPos = 'top' | 'center' | 'bottom';

export interface SceneScriptEntity {
  id: string;
  assetId: string;
  team: SceneScriptTeam;
  pos: SceneScriptVec3;
  yaw?: number;
  scale?: number;
  moveTo?: SceneScriptVec3;
}

export interface SceneScriptEvent {
  t: number;
  type: SceneScriptEventType;
  from?: string | SceneScriptVec3;
  to?: string | SceneScriptVec3;
  target?: string | SceneScriptVec3;
  weapon?: string;
  color?: string;
  sfx?: string;
  duration?: number;
  amount?: number;
  spread?: number;
  highlightPartName?: string;
  dimOpacity?: number;
}

export interface SceneScriptCameraCut {
  tStart: number;
  tEnd: number;
  mode: SceneScriptCameraMode;
  target: string | SceneScriptVec3;
  fov: number;
}

export interface SceneBlock {
  id: string;
  durationSec: number;
  terrain: string;
  lighting: string;
  entities: SceneScriptEntity[];
  events: SceneScriptEvent[];
  cameras: SceneScriptCameraCut[];
  voText?: string;
  captionPos?: SceneScriptCaptionPos;
}

export interface SceneScriptFlags {
  blue?: string;
  red?: string;
  [teamOrId: string]: string | undefined;
}

export interface SceneScriptV2 {
  title: string;
  aspectRatio: '9:16';
  flags: SceneScriptFlags;
  scenes: SceneBlock[];
}

export const SCENE_SCRIPT_MIN_SCENES = 3;
export const SCENE_SCRIPT_MAX_SCENES = 12;
export const SCENE_SCRIPT_MAX_SCENE_SEC = 60;

// ============================================================================
// Pure Timeline & Deterministic f(t) Evaluation Types
// ============================================================================

export interface CompiledProjectileArc {
  id: string;
  sceneIdx: number;
  launchT: number;
  impactT: number;
  weapon: string;
  isMissile: boolean;
  arcHeight: number;
  colorHex: number;
  fromRef: string | SceneScriptVec3;
  toRef: string | SceneScriptVec3;
  matchedImpact: boolean;
}

export interface CompiledSceneBlock extends SceneBlock {
  sceneIdx: number;
  startSec: number;
  endSec: number;
  resolvedTerrain: TerrainHeightKind;
  projectiles: CompiledProjectileArc[];
  impacts: Array<{
    id: string;
    t: number;
    type: 'hit' | 'explode';
    posRef: string | SceneScriptVec3;
    colorHex: number;
    radius: number;
  }>;
  lightSweeps: Array<{
    id: string;
    t: number;
    duration: number;
    targetRef: string | SceneScriptVec3;
    colorHex: number;
  }>;
  flybys: Array<{
    id: string;
    t: number;
    duration: number;
    fromRef: string | SceneScriptVec3;
    toRef: string | SceneScriptVec3;
  }>;
  explodeViews: Array<{
    id: string;
    t: number;
    duration: number;
    targetId: string;
    amount: number;
    spread?: number;
    highlightPartName?: string;
    dimOpacity?: number;
  }>;
}

export interface SceneScriptTimeline {
  script: SceneScriptV2;
  scenes: CompiledSceneBlock[];
  totalDurationSec: number;
}

export interface EvaluatedEntityState {
  id: string;
  assetId: string;
  team: SceneScriptTeam;
  pos: SceneScriptVec3;
  yaw: number;
  scale: number;
  recoil: number;
  hitFlash: number;
}

export interface EvaluatedProjectileState {
  id: string;
  pos: SceneScriptVec3;
  dir: SceneScriptVec3;
  isMissile: boolean;
  colorHex: number;
  progress: number;
  smokeTrail: Array<{ pos: SceneScriptVec3; radius: number; alpha: number }>;
}

export interface EvaluatedExplosionState {
  id: string;
  pos: SceneScriptVec3;
  age: number;
  duration: number;
  radius: number;
  colorHex: number;
  flashAlpha: number;
  ringScale: number;
  smokePuffs: Array<{ pos: SceneScriptVec3; radius: number; alpha: number }>;
}

export interface EvaluatedLightSweepState {
  active: boolean;
  pos: SceneScriptVec3;
  target: SceneScriptVec3;
  colorHex: number;
  intensity: number;
}

export interface EvaluatedCameraState {
  mode: SceneScriptCameraMode;
  pos: SceneScriptVec3;
  target: SceneScriptVec3;
  fov: number;
  tStart: number;
  tEnd: number;
}

export interface SceneScriptFrameState {
  globalT: number;
  sceneIdx: number;
  sceneId: string;
  localT: number;
  sceneDurationSec: number;
  terrain: TerrainHeightKind;
  lighting: string;
  voText?: string;
  captionPos: SceneScriptCaptionPos;
  entities: EvaluatedEntityState[];
  projectiles: EvaluatedProjectileState[];
  explosions: EvaluatedExplosionState[];
  lightSweep: EvaluatedLightSweepState;
  camera: EvaluatedCameraState;
  activeSfx: string[];
  flashAlpha: number;
  camShake: number;
}

// ============================================================================
// Lighting & Terrain Presets
// ============================================================================

interface LightingMood {
  id: 'daylight_desert' | 'golden_dusk' | 'night_tracer';
  bgHex: number;
  skyTopHex: number;
  skyMidHex: number;
  skyHorizonHex: number;
  fogHex: number;
  fogDensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  sunHex: number;
  sunIntensity: number;
  sunPos: SceneScriptVec3;
  rimHex: number;
  rimIntensity: number;
  groundHex: number;
}

function resolveLightingMood(lighting: string): LightingMood {
  const locked = resolveLockedLightingMood(lighting);
  return {
    id: locked.id,
    bgHex: locked.skyHorizonHex,
    skyTopHex: locked.skyTopHex,
    skyMidHex: locked.skyMidHex,
    skyHorizonHex: locked.skyHorizonHex,
    fogHex: locked.fogHex,
    fogDensity: locked.fogDensity,
    hemiSkyHex: locked.hemiSkyHex,
    hemiGroundHex: locked.hemiGroundHex,
    hemiIntensity: Math.max(1.1, locked.hemiIntensity),
    sunHex: locked.keyHex,
    sunIntensity: locked.keyIntensity,
    sunPos: [locked.keyPos[0], locked.keyPos[1], locked.keyPos[2]],
    rimHex: locked.rimHex,
    rimIntensity: Math.max(0.9, locked.rimIntensity),
    groundHex: locked.groundTintHex,
  };
}

export function normalizeScriptTerrain(raw: string): TerrainHeightKind {
  const k = raw.trim().toLowerCase();
  if (k.includes('ocean') || k.includes('sea') || k.includes('naval') || k.includes('strait')) return 'ocean';
  if (k.includes('desert') || k.includes('dune') || k.includes('sand') || k.includes('arid')) return 'desert_dunes';
  if (k.includes('snow') || k.includes('arctic') || k.includes('ice') || k.includes('ridge')) return 'snow_ridges';
  if (k.includes('runway') || k.includes('tarmac') || k.includes('urban') || k.includes('city') || k.includes('airbase')) {
    return 'runway_tarmac';
  }
  if (k.includes('orbit') || k.includes('space')) return 'orbital_earth';
  return 'muddy_plains';
}

function terrainGroundColor(terrain: TerrainHeightKind, mood: LightingMood): number {
  const isNight = mood.id === 'night_tracer';
  switch (terrain) {
    case 'ocean':
      return isNight ? 0x123244 : 0x1e5c78;
    case 'desert_dunes':
      return isNight ? 0x62533e : 0xb89668;
    case 'snow_ridges':
      return isNight ? 0x5c6e7f : 0xc4d0d9;
    case 'runway_tarmac':
      return isNight ? 0x2a313b : 0x454d58;
    case 'orbital_earth':
      return 0x122645;
    case 'muddy_plains':
    default:
      return isNight ? 0x3b352e : 0x625543;
  }
}

// ============================================================================
// Pure Deterministic Math Helpers (zero Math.random())
// ============================================================================

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep01(t: number): number {
  const u = clamp(t, 0, 1);
  return u * u * (3 - 2 * u);
}

function seededUnit(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h % 9973);
}

function parseColorHex(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return Number.parseInt(clean, 16);
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return Number.parseInt(
      clean
        .split('')
        .map((c) => c + c)
        .join(''),
      16,
    );
  }
  return fallback;
}

function isVec3(v: unknown): v is SceneScriptVec3 {
  return (
    Array.isArray(v) &&
    v.length >= 3 &&
    typeof v[0] === 'number' &&
    Number.isFinite(v[0]) &&
    typeof v[1] === 'number' &&
    Number.isFinite(v[1]) &&
    typeof v[2] === 'number' &&
    Number.isFinite(v[2])
  );
}

function toVec3(raw: unknown, fallback: SceneScriptVec3 = [0, 0, 0]): SceneScriptVec3 {
  if (isVec3(raw)) return [raw[0], raw[1], raw[2]];
  return [...fallback] as SceneScriptVec3;
}

// ============================================================================
// Validation & Parser (`parseSceneScriptV2`)
// ============================================================================

export interface ParseSceneScriptResult {
  script: SceneScriptV2 | null;
  timeline: SceneScriptTimeline | null;
  warnings: string[];
  error: string | null;
}

const VALID_EVENT_TYPES = new Set<SceneScriptEventType>([
  'fire',
  'launch',
  'hit',
  'explode',
  'light_sweep',
  'flyby',
  'explode_view',
  'sfx',
]);
const VALID_CAMERA_MODES = new Set<SceneScriptCameraMode>([
  'low_angle',
  'chase',
  'flyby',
  'topdown',
  'orbit',
]);
const VALID_TEAMS = new Set<SceneScriptTeam>(['blue', 'red', 'neutral', 'prop']);
const CATALOG_ID_SET = new Set<string>(CATALOG_ASSETS.map((a) => a.id));

function resolveCatalogIdOrFallback(rawId: string, warnings: string[]): string {
  const trimmed = rawId.trim();
  if (CATALOG_ID_SET.has(trimmed)) return trimmed;
  const low = trimmed.toLowerCase();
  const fuzzy = CATALOG_ASSETS.find(
    (a) =>
      a.id.toLowerCase() === low ||
      a.id.toLowerCase().endsWith(`:${low}`) ||
      a.id.toLowerCase().includes(low),
  );
  if (fuzzy) {
    warnings.push(`Mapped asset "${rawId}" -> "${fuzzy.id}"`);
    return fuzzy.id;
  }
  const fallback = CATALOG_ASSETS[0]?.id ?? 'v41:ww2_sherman_tank';
  warnings.push(`Unknown asset "${rawId}", using fallback "${fallback}"`);
  return fallback;
}

export function parseSceneScriptV2(rawInput: string | unknown): ParseSceneScriptResult {
  const warnings: string[] = [];
  let data: unknown = rawInput;

  if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      return { script: null, timeline: null, warnings, error: 'Paste a SceneScriptV2 JSON object.' };
    }
    try {
      data = JSON.parse(trimmed);
    } catch (err) {
      return {
        script: null,
        timeline: null,
        warnings,
        error: `Invalid JSON: ${err instanceof Error ? err.message : 'parse error'}`,
      };
    }
  }

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { script: null, timeline: null, warnings, error: 'Root must be a JSON object.' };
  }

  const obj = data as Record<string, unknown>;
  if (!Array.isArray(obj.scenes)) {
    return {
      script: null,
      timeline: null,
      warnings,
      error: 'Missing "scenes" array (expected 3 to 12 SceneBlock items).',
    };
  }

  if (obj.scenes.length < SCENE_SCRIPT_MIN_SCENES || obj.scenes.length > SCENE_SCRIPT_MAX_SCENES) {
    return {
      script: null,
      timeline: null,
      warnings,
      error: `SceneScriptV2 requires ${SCENE_SCRIPT_MIN_SCENES}–${SCENE_SCRIPT_MAX_SCENES} scenes (got ${obj.scenes.length}).`,
    };
  }

  const rawFlags = (obj.flags && typeof obj.flags === 'object' ? obj.flags : {}) as Record<string, unknown>;
  const flags: SceneScriptFlags = {};
  for (const [k, v] of Object.entries(rawFlags)) {
    if (typeof v === 'string' && v.trim()) flags[k] = v.trim();
  }
  if (!flags.blue) flags.blue = 'IN';
  if (!flags.red) flags.red = 'RU';

  const scenes: SceneBlock[] = [];
  for (let si = 0; si < obj.scenes.length; si++) {
    const rawScene = obj.scenes[si];
    if (!rawScene || typeof rawScene !== 'object') {
      return { script: null, timeline: null, warnings, error: `Scene #${si + 1} must be an object.` };
    }
    const s = rawScene as Record<string, unknown>;
    const id = typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `scene_${si + 1}`;
    const durationSec = clamp(
      typeof s.durationSec === 'number' && Number.isFinite(s.durationSec) ? s.durationSec : 5,
      0.5,
      SCENE_SCRIPT_MAX_SCENE_SEC,
    );
    const terrain = typeof s.terrain === 'string' && s.terrain.trim() ? s.terrain.trim() : 'muddy_plains';
    const lighting = typeof s.lighting === 'string' && s.lighting.trim() ? s.lighting.trim() : 'dusk';

    const rawEntities = Array.isArray(s.entities) ? s.entities : [];
    const entities: SceneScriptEntity[] = rawEntities.map((re, ei) => {
      const e = (re && typeof re === 'object' ? re : {}) as Record<string, unknown>;
      const rawTeam = typeof e.team === 'string' ? e.team.toLowerCase() : 'neutral';
      const team: SceneScriptTeam = VALID_TEAMS.has(rawTeam as SceneScriptTeam)
        ? (rawTeam as SceneScriptTeam)
        : 'neutral';
      return {
        id: typeof e.id === 'string' && e.id.trim() ? e.id.trim() : `${id}_ent_${ei + 1}`,
        assetId: resolveCatalogIdOrFallback(
          typeof e.assetId === 'string' ? e.assetId : 'v41:ww2_sherman_tank',
          warnings,
        ),
        team,
        pos: toVec3(e.pos, [ei * 3 - 3, 0, 0]),
        ...(typeof e.yaw === 'number' && Number.isFinite(e.yaw) ? { yaw: e.yaw } : {}),
        ...(typeof e.scale === 'number' && Number.isFinite(e.scale) && e.scale > 0
          ? { scale: e.scale }
          : {}),
        ...(isVec3(e.moveTo) ? { moveTo: [e.moveTo[0], e.moveTo[1], e.moveTo[2]] } : {}),
      };
    });

    const rawEvents = Array.isArray(s.events) ? s.events : [];
    const events: SceneScriptEvent[] = [];
    for (const rev of rawEvents) {
      if (!rev || typeof rev !== 'object') continue;
      const ev = rev as Record<string, unknown>;
      const evType = typeof ev.type === 'string' ? ev.type.toLowerCase() : '';
      if (!VALID_EVENT_TYPES.has(evType as SceneScriptEventType)) continue;
      const tVal = typeof ev.t === 'number' && Number.isFinite(ev.t) ? clamp(ev.t, 0, durationSec) : 0;
      const refFrom = isVec3(ev.from)
        ? ([ev.from[0], ev.from[1], ev.from[2]] as SceneScriptVec3)
        : typeof ev.from === 'string' && ev.from.trim()
          ? ev.from.trim()
          : undefined;
      const refTo = isVec3(ev.to)
        ? ([ev.to[0], ev.to[1], ev.to[2]] as SceneScriptVec3)
        : typeof ev.to === 'string' && ev.to.trim()
          ? ev.to.trim()
          : undefined;
      const refTarget = isVec3(ev.target)
        ? ([ev.target[0], ev.target[1], ev.target[2]] as SceneScriptVec3)
        : typeof ev.target === 'string' && ev.target.trim()
          ? ev.target.trim()
          : undefined;
      events.push({
        t: tVal,
        type: evType as SceneScriptEventType,
        ...(refFrom !== undefined ? { from: refFrom } : {}),
        ...(refTo !== undefined ? { to: refTo } : {}),
        ...(refTarget !== undefined ? { target: refTarget } : {}),
        ...(typeof ev.weapon === 'string' ? { weapon: ev.weapon } : {}),
        ...(typeof ev.color === 'string' ? { color: ev.color } : {}),
        ...(typeof ev.sfx === 'string' ? { sfx: ev.sfx } : {}),
        ...(typeof ev.duration === 'number' && Number.isFinite(ev.duration) && ev.duration > 0
          ? { duration: ev.duration }
          : {}),
        ...(typeof ev.amount === 'number' && Number.isFinite(ev.amount)
          ? { amount: clamp(ev.amount, 0, 1) }
          : {}),
        ...(typeof ev.spread === 'number' && Number.isFinite(ev.spread) && ev.spread > 0
          ? { spread: ev.spread }
          : {}),
        ...(typeof ev.highlightPartName === 'string' && ev.highlightPartName.trim()
          ? { highlightPartName: ev.highlightPartName.trim() }
          : {}),
        ...(typeof ev.dimOpacity === 'number' && Number.isFinite(ev.dimOpacity)
          ? { dimOpacity: clamp(ev.dimOpacity, 0.05, 1) }
          : {}),
      });
    }
    events.sort((a, b) => a.t - b.t);

    const rawCams = Array.isArray(s.cameras) ? s.cameras : [];
    const cameras: SceneScriptCameraCut[] = rawCams
      .map((rc) => {
        if (!rc || typeof rc !== 'object') return null;
        const c = rc as Record<string, unknown>;
        const modeRaw = typeof c.mode === 'string' ? c.mode.toLowerCase() : 'low_angle';
        const mode: SceneScriptCameraMode = VALID_CAMERA_MODES.has(modeRaw as SceneScriptCameraMode)
          ? (modeRaw as SceneScriptCameraMode)
          : 'low_angle';
        const tStart = clamp(typeof c.tStart === 'number' ? c.tStart : 0, 0, durationSec);
        const tEnd = clamp(typeof c.tEnd === 'number' ? c.tEnd : durationSec, tStart + 0.05, durationSec);
        const target = isVec3(c.target)
          ? ([c.target[0], c.target[1], c.target[2]] as SceneScriptVec3)
          : typeof c.target === 'string' && c.target.trim()
            ? c.target.trim()
            : entities[0]?.id ?? [0, 1, 0];
        const fov = clamp(typeof c.fov === 'number' && Number.isFinite(c.fov) ? c.fov : 42, 18, 85);
        return { tStart, tEnd, mode, target, fov };
      })
      .filter((c): c is SceneScriptCameraCut => c !== null)
      .sort((a, b) => a.tStart - b.tStart);

    if (cameras.length === 0) {
      cameras.push({
        tStart: 0,
        tEnd: durationSec,
        mode: 'low_angle',
        target: entities[0]?.id ?? [0, 1, 0],
        fov: 44,
      });
    }

    const captionPos: SceneScriptCaptionPos =
      s.captionPos === 'top' || s.captionPos === 'center' || s.captionPos === 'bottom'
        ? s.captionPos
        : 'bottom';

    scenes.push({
      id,
      durationSec,
      terrain,
      lighting,
      entities,
      events,
      cameras,
      ...(typeof s.voText === 'string' ? { voText: s.voText } : {}),
      captionPos,
    });
  }

  const script: SceneScriptV2 = {
    title: typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : 'Untitled SceneScript',
    aspectRatio: '9:16',
    flags,
    scenes,
  };

  return {
    script,
    timeline: buildSceneScriptTimeline(script),
    warnings,
    error: null,
  };
}

// ============================================================================
// Timeline Compiler (pairs fire/launch -> matching hit/explode events)
// ============================================================================

function sameTargetRef(
  a: string | SceneScriptVec3 | undefined,
  b: string | SceneScriptVec3 | undefined,
): boolean {
  if (!a || !b) return false;
  if (typeof a === 'string' && typeof b === 'string') return a === b;
  if (Array.isArray(a) && Array.isArray(b)) {
    return (
      Math.abs(a[0] - b[0]) < 0.2 &&
      Math.abs(a[1] - b[1]) < 0.2 &&
      Math.abs(a[2] - b[2]) < 0.2
    );
  }
  return false;
}

export function buildSceneScriptTimeline(script: SceneScriptV2): SceneScriptTimeline {
  const compiled: CompiledSceneBlock[] = [];
  let cursor = 0;

  for (let si = 0; si < script.scenes.length; si++) {
    const s = script.scenes[si];
    const startSec = cursor;
    const endSec = cursor + s.durationSec;
    cursor = endSec;
    const resolvedTerrain = normalizeScriptTerrain(s.terrain);

    const impacts: CompiledSceneBlock['impacts'] = [];
    const lightSweeps: CompiledSceneBlock['lightSweeps'] = [];
    const flybys: CompiledSceneBlock['flybys'] = [];
    const explodeViews: CompiledSceneBlock['explodeViews'] = [];

    for (let ei = 0; ei < s.events.length; ei++) {
      const ev = s.events[ei];
      if (ev.type === 'hit' || ev.type === 'explode') {
        impacts.push({
          id: `${s.id}_imp_${ei}`,
          t: ev.t,
          type: ev.type,
          posRef: ev.target ?? ev.to ?? [0, 0.8, 0],
          colorHex: parseColorHex(ev.color, ev.type === 'explode' ? 0xff7a1a : 0xffd166),
          radius: ev.type === 'explode' ? 2.6 : 1.15,
        });
      } else if (ev.type === 'light_sweep') {
        lightSweeps.push({
          id: `${s.id}_sw_${ei}`,
          t: ev.t,
          duration: 1.6,
          targetRef: ev.target ?? ev.to ?? s.entities[0]?.id ?? [0, 1, 0],
          colorHex: parseColorHex(ev.color, 0xfff0b8),
        });
      } else if (ev.type === 'flyby') {
        flybys.push({
          id: `${s.id}_fly_${ei}`,
          t: ev.t,
          duration: 1.5,
          fromRef: ev.from ?? [-14, 5.5, -3],
          toRef: ev.to ?? [14, 4.5, 2],
        });
      } else if (ev.type === 'explode_view') {
        const targetId =
          typeof ev.target === 'string'
            ? ev.target
            : s.entities[0]?.id ?? '';
        if (targetId) {
          explodeViews.push({
            id: `${s.id}_expv_${ei}`,
            t: ev.t,
            duration: ev.duration ?? 1.8,
            targetId,
            amount: ev.amount ?? 1.0,
            ...(ev.spread !== undefined ? { spread: ev.spread } : {}),
            ...(ev.highlightPartName !== undefined ? { highlightPartName: ev.highlightPartName } : {}),
            ...(ev.dimOpacity !== undefined ? { dimOpacity: ev.dimOpacity } : {}),
          });
        }
      }
    }

    const usedImpacts = new Set<string>();
    const projectiles: CompiledProjectileArc[] = [];

    for (let ei = 0; ei < s.events.length; ei++) {
      const ev = s.events[ei];
      if (ev.type !== 'fire' && ev.type !== 'launch') continue;
      const toRef = ev.to ?? ev.target ?? [0, 0.9, 0];
      const fromRef = ev.from ?? s.entities[0]?.id ?? [-6, 1.4, 0];
      const isMissile =
        ev.type === 'launch' ||
        /missile|rocket|sam|rpg|atgm|artillery|mortar/i.test(ev.weapon ?? '');

      // Match strictly to the earliest unused hit/explode after launch targeting the same ref,
      // otherwise earliest unused future hit/explode within 6s.
      let match = impacts.find(
        (imp) => !usedImpacts.has(imp.id) && imp.t > ev.t + 0.05 && sameTargetRef(imp.posRef, toRef),
      );
      if (!match) {
        match = impacts.find(
          (imp) => !usedImpacts.has(imp.id) && imp.t > ev.t + 0.05 && imp.t - ev.t <= 6.0,
        );
      }
      if (match) usedImpacts.add(match.id);

      const impactT = match ? match.t : Math.min(s.durationSec, ev.t + (isMissile ? 1.35 : 0.45));
      projectiles.push({
        id: `${s.id}_proj_${ei}`,
        sceneIdx: si,
        launchT: ev.t,
        impactT: Math.max(ev.t + 0.12, impactT),
        weapon: ev.weapon ?? (isMissile ? 'missile' : 'shell'),
        isMissile,
        arcHeight: isMissile ? 3.8 : 0.65,
        colorHex: parseColorHex(ev.color, isMissile ? 0xff9a3d : 0xffe066),
        fromRef,
        toRef: match ? match.posRef : toRef,
        matchedImpact: Boolean(match),
      });
    }

    // Separate ground/naval entities via resolveSandboxSpacing() so trucks never clip hero vehicles
    const groundedEnts = s.entities.filter((e) => e.pos[1] <= 1.5);
    let spacedEntities = s.entities;
    if (groundedEnts.length >= 2) {
      const inputs: SandboxPlacementItem[] = groundedEnts.map((e) => ({
        id: e.id,
        catalogId: e.assetId,
        team: e.team === 'red' ? 'red' : e.team === 'prop' ? 'prop' : 'blue',
        x: e.pos[0],
        z: e.pos[2],
        yawRad: e.yaw ?? 0,
      }));
      const spaced = resolveSandboxSpacing(inputs);
      const spacedById = new Map(spaced.map((it) => [it.id, it]));
      spacedEntities = s.entities.map((e) => {
        const sp = spacedById.get(e.id);
        if (!sp) return e;
        const dx = sp.x - e.pos[0];
        const dz = sp.z - e.pos[2];
        if (Math.abs(dx) < 1e-4 && Math.abs(dz) < 1e-4) return e;
        return {
          ...e,
          pos: [sp.x, e.pos[1], sp.z] as SceneScriptVec3,
          moveTo: e.moveTo
            ? ([e.moveTo[0] + dx, e.moveTo[1], e.moveTo[2] + dz] as SceneScriptVec3)
            : undefined,
        };
      });
    }

    compiled.push({
      ...s,
      entities: spacedEntities,
      sceneIdx: si,
      startSec,
      endSec,
      resolvedTerrain,
      projectiles,
      impacts,
      lightSweeps,
      flybys,
      explodeViews,
    });
  }

  return {
    script,
    scenes: compiled,
    totalDurationSec: Math.max(0.5, cursor),
  };
}

// ============================================================================
// Pure f(t) Frame Evaluator (headless-safe, zero Three.js allocations)
// ============================================================================

function evalEntityPos(ent: SceneScriptEntity, localT: number, durationSec: number): SceneScriptVec3 {
  if (!ent.moveTo) return [ent.pos[0], ent.pos[1], ent.pos[2]];
  const u = smoothstep01(localT / Math.max(0.001, durationSec));
  return [
    ent.pos[0] + (ent.moveTo[0] - ent.pos[0]) * u,
    ent.pos[1] + (ent.moveTo[1] - ent.pos[1]) * u,
    ent.pos[2] + (ent.moveTo[2] - ent.pos[2]) * u,
  ];
}

function evalEntityYaw(ent: SceneScriptEntity): number {
  if (typeof ent.yaw === 'number') return ent.yaw;
  if (ent.moveTo) {
    const dx = ent.moveTo[0] - ent.pos[0];
    const dz = ent.moveTo[2] - ent.pos[2];
    if (dx * dx + dz * dz > 1e-4) return Math.atan2(-dz, dx);
  }
  return ent.team === 'red' ? Math.PI : 0;
}

function resolveRefAt(
  ref: string | SceneScriptVec3,
  entityMap: Map<string, SceneScriptVec3>,
  yLift = 0,
): SceneScriptVec3 {
  if (typeof ref === 'string') {
    const found = entityMap.get(ref);
    if (found) return [found[0], found[1] + yLift, found[2]];
    return [0, yLift, 0];
  }
  return [ref[0], ref[1], ref[2]];
}

function sampleArcPoint(
  from: SceneScriptVec3,
  to: SceneScriptVec3,
  arcHeight: number,
  u: number,
): SceneScriptVec3 {
  const c = clamp(u, 0, 1);
  return [
    from[0] + (to[0] - from[0]) * c,
    from[1] + (to[1] - from[1]) * c + 4 * arcHeight * c * (1 - c),
    from[2] + (to[2] - from[2]) * c,
  ];
}

export function evaluateSceneScriptFrame(
  timeline: SceneScriptTimeline,
  rawGlobalT: number,
): SceneScriptFrameState {
  const globalT = clamp(rawGlobalT, 0, timeline.totalDurationSec);
  let active = timeline.scenes[timeline.scenes.length - 1];
  for (const s of timeline.scenes) {
    if (globalT < s.endSec) {
      active = s;
      break;
    }
  }
  const localT = clamp(globalT - active.startSec, 0, active.durationSec);

  // 1) Entities
  const entityMap = new Map<string, SceneScriptVec3>();
  const entities: EvaluatedEntityState[] = active.entities.map((ent) => {
    const rawPos = evalEntityPos(ent, localT, active.durationSec);
    const groundY = sampleGroundHeight(active.resolvedTerrain, rawPos[0], rawPos[2]);
    const finalPos: SceneScriptVec3 = [rawPos[0], Math.max(groundY, rawPos[1] + groundY), rawPos[2]];
    entityMap.set(ent.id, finalPos);

    let recoil = 0;
    for (const p of active.projectiles) {
      if (typeof p.fromRef === 'string' && p.fromRef === ent.id) {
        const age = localT - p.launchT;
        if (age >= 0 && age < 0.28) recoil = Math.max(recoil, 1 - age / 0.28);
      }
    }
    let hitFlash = 0;
    for (const imp of active.impacts) {
      if (typeof imp.posRef === 'string' && imp.posRef === ent.id) {
        const age = localT - imp.t;
        if (age >= 0 && age < 0.35) hitFlash = Math.max(hitFlash, 1 - age / 0.35);
      }
    }

    return {
      id: ent.id,
      assetId: ent.assetId,
      team: ent.team,
      pos: finalPos,
      yaw: evalEntityYaw(ent),
      scale: ent.scale ?? 1,
      recoil,
      hitFlash,
    };
  });

  // 2) Projectiles with billowing smoke trail
  const projectiles: EvaluatedProjectileState[] = [];
  for (const p of active.projectiles) {
    if (localT < p.launchT || localT > p.impactT) continue;
    const dur = Math.max(0.12, p.impactT - p.launchT);
    const u = clamp((localT - p.launchT) / dur, 0, 1);
    const from = resolveRefAt(p.fromRef, entityMap, p.isMissile ? 1.55 : 1.15);
    const to = resolveRefAt(p.toRef, entityMap, 0.85);
    const pos = sampleArcPoint(from, to, p.arcHeight, u);
    const nextPos = sampleArcPoint(from, to, p.arcHeight, Math.min(1, u + 0.03));
    const dx = nextPos[0] - pos[0];
    const dy = nextPos[1] - pos[1];
    const dz = nextPos[2] - pos[2];
    const len = Math.max(1e-4, Math.hypot(dx, dy, dz));
    const dir: SceneScriptVec3 = [dx / len, dy / len, dz / len];

    const trailCount = p.isMissile ? 10 : 4;
    const smokeTrail: EvaluatedProjectileState['smokeTrail'] = [];
    for (let i = 1; i <= trailCount; i++) {
      const tu = u - i * (p.isMissile ? 0.055 : 0.04);
      if (tu < 0) continue;
      const tp = sampleArcPoint(from, to, p.arcHeight, tu);
      const jitter = (seededUnit(hashString(p.id) + i * 17) - 0.5) * 0.18;
      smokeTrail.push({
        pos: [tp[0] + jitter, tp[1] + i * (p.isMissile ? 0.07 : 0.015), tp[2] - jitter],
        radius: (p.isMissile ? 0.18 : 0.08) + i * (p.isMissile ? 0.065 : 0.015),
        alpha: Math.max(0, (1 - i / (trailCount + 1)) * (p.isMissile ? 0.72 : 0.42)),
      });
    }

    projectiles.push({
      id: p.id,
      pos,
      dir,
      isMissile: p.isMissile,
      colorHex: p.colorHex,
      progress: u,
      smokeTrail,
    });
  }

  // 3) Explosions & Hits (3-5s lingering smoke column + fireball + shockwave + 0.08s hit-stop + camera shake)
  let flashAlpha = 0;
  let camShake = 0;
  const explosions: EvaluatedExplosionState[] = [];
  for (const imp of active.impacts) {
    const age = localT - imp.t;
    const duration = imp.type === 'explode' ? DEFAULT_LINGERING_SMOKE_SEC : 2.2;
    if (age < 0 || age > duration) continue;
    const effAge = age <= IMPACT_HIT_STOP_SEC ? 0 : age - IMPACT_HIT_STOP_SEC;
    const pos = resolveRefAt(imp.posRef, entityMap, 0.7);
    const localFlash = age < 0.2 ? (1 - age / 0.2) * (imp.type === 'explode' ? 0.52 : 0.24) : 0;
    flashAlpha = Math.max(flashAlpha, localFlash);
    if (age < 0.45) {
      camShake = Math.max(camShake, Math.pow(1 - age / 0.45, 1.5) * (imp.type === 'explode' ? 0.42 : 0.18));
    }

    const puffCount = imp.type === 'explode' ? 9 : 4;
    const baseSeed = hashString(imp.id);
    const smokePuffs: EvaluatedExplosionState['smokePuffs'] = [];
    for (let i = 0; i < puffCount; i++) {
      const delay = i * 0.1;
      const sdt = Math.max(0, effAge - delay);
      const life = Math.max(0.8, duration - delay);
      const su = Math.min(1, sdt / life);
      const ang = seededUnit(baseSeed + i * 13) * Math.PI * 2;
      const spread = (0.28 + seededUnit(baseSeed + i * 29) * 0.85) * (0.35 + su * 1.15);
      const enter = sdt < 0.18 ? sdt / 0.18 : 1;
      smokePuffs.push({
        pos: [
          pos[0] + Math.cos(ang) * spread,
          pos[1] + 0.35 + sdt * (1.35 + seededUnit(baseSeed + i * 7) * 1.05),
          pos[2] + Math.sin(ang) * spread,
        ],
        radius: (0.75 + seededUnit(baseSeed + i * 41) * 0.55) * (0.85 + Math.pow(su, 0.7) * 1.65),
        alpha: effAge >= delay ? enter * Math.max(0, (1 - Math.pow(su, 1.25)) * 0.78) : 0,
      });
    }

    explosions.push({
      id: imp.id,
      pos,
      age: effAge,
      duration,
      radius: imp.radius,
      colorHex: imp.colorHex,
      flashAlpha: localFlash,
      ringScale: 0.45 + Math.pow(Math.min(1, effAge / 1.15), 0.6) * (imp.type === 'explode' ? 7.6 : 3.2),
      smokePuffs,
    });
  }

  // 4) Dynamic Light Sweep
  let lightSweep: EvaluatedLightSweepState = {
    active: false,
    pos: [0, 8, 0],
    target: [0, 0, 0],
    colorHex: 0xfff0b8,
    intensity: 0,
  };
  for (const sw of active.lightSweeps) {
    const age = localT - sw.t;
    if (age < 0 || age > sw.duration) continue;
    const u = age / sw.duration;
    const tgt = resolveRefAt(sw.targetRef, entityMap, 1.0);
    const sweepX = tgt[0] + (u - 0.5) * 18;
    const envelope = Math.sin(u * Math.PI);
    lightSweep = {
      active: true,
      pos: [sweepX, tgt[1] + 7.5, tgt[2] + 5.5],
      target: tgt,
      colorHex: sw.colorHex,
      intensity: 4.5 + envelope * 11.0,
    };
  }

  // 5) Flyby whoosh shake
  for (const fb of active.flybys) {
    const age = localT - fb.t;
    if (age >= 0 && age <= fb.duration) {
      const env = Math.sin((age / fb.duration) * Math.PI);
      camShake = Math.max(camShake, env * 0.16);
    }
  }

  // 6) Exact Camera Cut (obeys tStart/tEnd and exact requested fov, zero soft drift)
  let cut = active.cameras[0];
  for (const c of active.cameras) {
    if (localT >= c.tStart && localT <= c.tEnd) {
      cut = c;
      break;
    }
    if (localT > c.tEnd) cut = c;
  }
  const cutDur = Math.max(0.05, cut.tEnd - cut.tStart);
  const cu = clamp((localT - cut.tStart) / cutDur, 0, 1);
  const camTarget = resolveRefAt(cut.target, entityMap, 1.0);
  let camPos: SceneScriptVec3;

  switch (cut.mode) {
    case 'low_angle': {
      camPos = [
        camTarget[0] - 6.8 + cu * 1.4,
        Math.max(0.95, camTarget[1] + 0.55),
        camTarget[2] + 5.8 - cu * 1.2,
      ];
      break;
    }
    case 'chase': {
      camPos = [
        camTarget[0] - 8.2,
        camTarget[1] + 2.6,
        camTarget[2] + 3.4 - cu * 1.8,
      ];
      break;
    }
    case 'flyby': {
      camPos = [
        camTarget[0] - 11 + cu * 22,
        camTarget[1] + 3.8 - Math.sin(cu * Math.PI) * 1.1,
        camTarget[2] + 6.4,
      ];
      break;
    }
    case 'topdown': {
      camPos = [
        camTarget[0] + cu * 0.8,
        camTarget[1] + 18.5,
        camTarget[2] + 2.4,
      ];
      break;
    }
    case 'orbit':
    default: {
      const ang = -0.65 + cu * Math.PI * 0.95;
      const r = 10.5;
      camPos = [
        camTarget[0] + Math.cos(ang) * r,
        camTarget[1] + 4.4,
        camTarget[2] + Math.sin(ang) * r,
      ];
      break;
    }
  }

  // Deterministic micro-shake on impact/flyby
  if (camShake > 0.001) {
    camPos = [
      camPos[0] + Math.sin(localT * 57) * camShake,
      camPos[1] + Math.cos(localT * 49) * camShake * 0.6,
      camPos[2] + Math.sin(localT * 63) * camShake * 0.5,
    ];
  }

  // Active SFX cues within 0.25s window
  const activeSfx: string[] = [];
  for (const ev of active.events) {
    if (ev.type === 'sfx' && ev.sfx && localT >= ev.t && localT < ev.t + 0.35) {
      activeSfx.push(ev.sfx);
    }
  }

  return {
    globalT,
    sceneIdx: active.sceneIdx,
    sceneId: active.id,
    localT,
    sceneDurationSec: active.durationSec,
    terrain: active.resolvedTerrain,
    lighting: active.lighting,
    voText: active.voText,
    captionPos: active.captionPos ?? 'bottom',
    entities,
    projectiles,
    explosions,
    lightSweep,
    camera: {
      mode: cut.mode,
      pos: camPos,
      target: camTarget,
      fov: cut.fov,
      tStart: cut.tStart,
      tEnd: cut.tEnd,
    },
    activeSfx,
    flashAlpha,
    camShake,
  };
}

// ============================================================================
// Three.js Runtime Runner (1 shared WebGL canvas, clean dispose on scene switch)
// ============================================================================

const MAX_SCRIPT_PROJS = 12;
const MAX_SCRIPT_TRAIL_PUFFS = 64;
const MAX_SCRIPT_BLASTS = 10;
const MAX_SCRIPT_SMOKE = 48;

export interface SceneScriptRunnerHandle {
  readonly timeline: SceneScriptTimeline;
  readonly group: THREE.Group;
  applyAt: (
    globalT: number,
    camera: THREE.PerspectiveCamera,
    scene?: THREE.Scene,
    lights?: {
      hemi?: THREE.HemisphereLight;
      sun?: THREE.DirectionalLight;
      rim?: THREE.DirectionalLight;
      skyDome?: { updateColors(topHex: number, midHex: number, horizonHex: number): void };
    },
  ) => SceneScriptFrameState;
  dispose: () => void;
}

function disposeObjResources(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const anyObj = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry) geos.add(anyObj.geometry);
    if (anyObj.material) {
      if (Array.isArray(anyObj.material)) {
        for (const m of anyObj.material) mats.add(m);
      } else {
        mats.add(anyObj.material);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

export function createSceneScriptRunner(
  scriptOrTimeline: SceneScriptV2 | SceneScriptTimeline,
): SceneScriptRunnerHandle {
  const timeline =
    'scenes' in scriptOrTimeline && 'totalDurationSec' in scriptOrTimeline
      ? (scriptOrTimeline as SceneScriptTimeline)
      : buildSceneScriptTimeline(scriptOrTimeline as SceneScriptV2);

  const root = new THREE.Group();
  root.name = 'scene_script_v2_root';

  const sceneContent = new THREE.Group();
  root.add(sceneContent);

  // Terrain slab rebuilt per scene (with crisp cel-ink feel)
  const terrainGeo = new THREE.PlaneGeometry(72, 72, 18, 18);
  terrainGeo.rotateX(-Math.PI / 2);
  const terrainMat = makeCelToonMaterial(0x5a6058);
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  root.add(terrainMesh);

  // Dynamic light_sweep moving PointLight
  const sweepLight = new THREE.PointLight(0xfff0b8, 0, 32, 1.4);
  sweepLight.visible = false;
  root.add(sweepLight);

  // Pooled projectiles, billowing trail puffs, explosions, shockwave rings, blast smoke
  const projGeo = new THREE.ConeGeometry(0.14, 0.72, 8);
  projGeo.rotateX(Math.PI / 2);
  const projPool: THREE.Mesh[] = [];
  for (let i = 0; i < MAX_SCRIPT_PROJS; i++) {
    const m = new THREE.Mesh(projGeo, new THREE.MeshBasicMaterial({ color: 0xff9a3d }));
    m.visible = false;
    root.add(m);
    projPool.push(m);
  }

  const smokeTex = getSoftSmokeSpriteTexture('smoke');
  const darkSmokeTex = getSoftSmokeSpriteTexture('dark_smoke');
  const fireTex = getSoftSmokeSpriteTexture('fireball');

  const trailPool: THREE.Sprite[] = [];
  for (let i = 0; i < MAX_SCRIPT_TRAIL_PUFFS; i++) {
    const m = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: smokeTex ?? undefined,
        color: 0xdce6f0,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );
    m.visible = false;
    root.add(m);
    trailPool.push(m);
  }

  const ringGeo = new THREE.RingGeometry(0.68, 1.0, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const blastPool: THREE.Sprite[] = [];
  const ringPool: THREE.Mesh[] = [];
  for (let i = 0; i < MAX_SCRIPT_BLASTS; i++) {
    const b = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: fireTex ?? undefined,
        color: 0xff8b24,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    b.visible = false;
    root.add(b);
    blastPool.push(b);

    const r = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef3c7,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
      }),
    );
    r.visible = false;
    root.add(r);
    ringPool.push(r);
  }

  const smokePool: THREE.Sprite[] = [];
  for (let i = 0; i < MAX_SCRIPT_SMOKE; i++) {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: darkSmokeTex ?? undefined,
        color: i % 3 === 0 ? 0x262930 : 0x3b3f47,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    s.visible = false;
    root.add(s);
    smokePool.push(s);
  }

  let mountedSceneIdx = -1;
  let mountedEntities = new Map<string, CatalogAssetHandle>();
  let mountedExplodeHandles = new Map<string, ExplodedViewHandle>();
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const fwdVec = new THREE.Vector3(0, 0, 1);

  const clearMountedScene = () => {
    mountedExplodeHandles.forEach((eh) => disposeExplodedView(eh));
    mountedExplodeHandles.clear();
    mountedEntities.forEach((h) => {
      sceneContent.remove(h.group);
      h.dispose();
    });
    mountedEntities.clear();
  };

  const mountScene = (sceneIdx: number) => {
    if (mountedSceneIdx === sceneIdx) return;
    clearMountedScene();
    mountedSceneIdx = sceneIdx;

    const block = timeline.scenes[sceneIdx];
    const mood = resolveLightingMood(block.lighting);
    terrainMat.color.setHex(terrainGroundColor(block.resolvedTerrain, mood));
    const texKind = groundTextureKindForTerrain(block.resolvedTerrain);
    terrainMat.map = createProceduralGroundTexture(texKind, 12);
    terrainMat.needsUpdate = true;

    // Displace terrain vertices deterministically to match sampleGroundHeight()
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < posAttr.count; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      posAttr.setY(i, sampleGroundHeight(block.resolvedTerrain, x, z));
    }
    posAttr.needsUpdate = true;
    terrainGeo.computeVertexNormals();

    for (const ent of block.entities) {
      const handle = createCatalogAsset(ent.assetId, ent.scale ?? 1);
      const flagKey =
        timeline.script.flags[ent.id] ??
        (ent.team === 'red' ? timeline.script.flags.red : timeline.script.flags.blue);
      const side: Faction = ent.team === 'red' ? 'red' : 'blue';
      if (ent.team !== 'prop') {
        applyUniversalFlagDecals({
          group: handle.group,
          catalogId: handle.id,
          domain: handle.category,
          countryKey: flagKey,
          side,
        });
      }
      handle.group.userData.scriptEntityId = ent.id;
      sceneContent.add(handle.group);
      mountedEntities.set(ent.id, handle);
    }
  };

  const applyAt: SceneScriptRunnerHandle['applyAt'] = (globalT, camera, scene, lights) => {
    const frame = evaluateSceneScriptFrame(timeline, globalT);
    mountScene(frame.sceneIdx);

    // Apply scene mood lighting deterministically
    const mood = resolveLightingMood(frame.lighting);
    if (scene) {
      if (scene.background instanceof THREE.Color) scene.background.setHex(mood.bgHex);
      else scene.background = new THREE.Color(mood.bgHex);
      if (scene.fog instanceof THREE.FogExp2) {
        scene.fog.color.setHex(mood.fogHex);
        scene.fog.density = mood.fogDensity;
      }
    }
    if (lights?.hemi) {
      lights.hemi.color.setHex(mood.hemiSkyHex);
      lights.hemi.groundColor.setHex(mood.hemiGroundHex);
      lights.hemi.intensity = mood.hemiIntensity;
    }
    if (lights?.sun) {
      lights.sun.color.setHex(mood.sunHex);
      lights.sun.intensity = mood.sunIntensity + (frame.flashAlpha > 0.05 ? frame.flashAlpha * 3.0 : 0);
      lights.sun.position.set(mood.sunPos[0], mood.sunPos[1], mood.sunPos[2]);
    }
    if (lights?.rim) {
      lights.rim.color.setHex(mood.rimHex);
      lights.rim.intensity = mood.rimIntensity;
    }
    if (lights?.skyDome) {
      lights.skyDome.updateColors(mood.skyTopHex, mood.skyMidHex, mood.skyHorizonHex);
    }

    // Update entities
    for (const ent of frame.entities) {
      const h = mountedEntities.get(ent.id);
      if (!h) continue;
      const recoilOffset = ent.recoil * 0.22;
      h.group.position.set(
        ent.pos[0] - Math.cos(ent.yaw) * recoilOffset,
        ent.pos[1],
        ent.pos[2] + Math.sin(ent.yaw) * recoilOffset,
      );
      h.group.rotation.set(0, ent.yaw, 0);
      h.update(frame.localT);
      updateFlagDecals(h.group, frame.localT);
    }

    // Apply optional explode_view events deterministically
    const activeSceneBlock = timeline.scenes[frame.sceneIdx];
    for (const ev of activeSceneBlock.explodeViews) {
      const h = mountedEntities.get(ev.targetId);
      if (!h) continue;
      let eh = mountedExplodeHandles.get(ev.targetId);
      if (!eh) {
        eh = prepareExplodedView(h.group);
        mountedExplodeHandles.set(ev.targetId, eh);
      }
      const progress =
        frame.localT < ev.t
          ? 0
          : smoothstep01((frame.localT - ev.t) / Math.max(0.1, ev.duration));
      applyExplodedView(eh, progress * ev.amount, {
        spread: ev.spread,
        highlightPartName: ev.highlightPartName,
        dimOpacity: ev.dimOpacity,
      });
    }

    // Update light_sweep PointLight
    if (frame.lightSweep.active) {
      sweepLight.visible = true;
      sweepLight.color.setHex(frame.lightSweep.colorHex);
      sweepLight.intensity = frame.lightSweep.intensity;
      sweepLight.position.set(
        frame.lightSweep.pos[0],
        frame.lightSweep.pos[1],
        frame.lightSweep.pos[2],
      );
    } else {
      sweepLight.visible = false;
      sweepLight.intensity = 0;
    }

    // Update pooled projectiles & billowing smoke trails
    for (const m of projPool) m.visible = false;
    for (const m of trailPool) m.visible = false;
    let trailIdx = 0;
    for (let i = 0; i < frame.projectiles.length && i < projPool.length; i++) {
      const p = frame.projectiles[i];
      const mesh = projPool[i];
      mesh.visible = true;
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      dirVec.set(p.dir[0], p.dir[1], p.dir[2]).normalize();
      quat.setFromUnitVectors(fwdVec, dirVec);
      mesh.quaternion.copy(quat);
      const s = p.isMissile ? 1.55 : 0.85;
      mesh.scale.set(s, s, s * 1.4);
      (mesh.material as THREE.MeshBasicMaterial).color.setHex(p.colorHex);

      for (const puff of p.smokeTrail) {
        if (trailIdx >= trailPool.length) break;
        const pm = trailPool[trailIdx++];
        const sz = puff.radius * 2.8;
        pm.visible = true;
        pm.position.set(puff.pos[0], puff.pos[1], puff.pos[2]);
        pm.scale.set(sz, sz, 1);
        (pm.material as THREE.SpriteMaterial).opacity = puff.alpha;
      }
    }

    // Update pooled lingering explosions, shockwave rings, rising dark smoke columns
    for (const m of blastPool) m.visible = false;
    for (const m of ringPool) m.visible = false;
    for (const m of smokePool) m.visible = false;
    let smokeIdx = 0;
    for (let i = 0; i < frame.explosions.length && i < blastPool.length; i++) {
      const ex = frame.explosions[i];
      const bm = blastPool[i];
      const rm = ringPool[i];
      const blastDur = Math.max(0.95, Math.min(1.5, ex.duration * 0.36));
      const blastEnv = Math.max(0, 1 - ex.age / blastDur);
      if (blastEnv > 0.02) {
        const sz = ex.radius * (1.8 + (1 - blastEnv) * 2.4);
        bm.visible = true;
        bm.position.set(ex.pos[0], ex.pos[1] + (1 - blastEnv) * 0.9, ex.pos[2]);
        bm.scale.set(sz, sz, 1);
        const bmat = bm.material as THREE.SpriteMaterial;
        bmat.color.setHex(ex.age < 0.14 ? 0xfff8dc : ex.colorHex);
        bmat.opacity = Math.pow(blastEnv, 1.35) * 0.95;
      }

      const ringDur = Math.min(1.2, ex.duration * 0.45);
      const ringEnv = Math.max(0, 1 - ex.age / Math.max(0.65, ringDur));
      if (ringEnv > 0.02) {
        rm.visible = true;
        rm.position.set(ex.pos[0], Math.max(0.08, ex.pos[1] - 0.55), ex.pos[2]);
        rm.scale.setScalar(ex.ringScale);
        (rm.material as THREE.MeshBasicMaterial).opacity = ringEnv * 0.82;
      }

      for (const puff of ex.smokePuffs) {
        if (smokeIdx >= smokePool.length || puff.alpha <= 0.01) continue;
        const sm = smokePool[smokeIdx++];
        const sz = puff.radius * 2.8;
        sm.visible = true;
        sm.position.set(puff.pos[0], puff.pos[1], puff.pos[2]);
        sm.scale.set(sz, sz, 1);
        (sm.material as THREE.SpriteMaterial).opacity = puff.alpha;
      }
    }

    // Apply exact camera cut (zero damping / zero drift)
    camera.up.copy(upVec);
    camera.position.set(frame.camera.pos[0], frame.camera.pos[1], frame.camera.pos[2]);
    camera.fov = frame.camera.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(frame.camera.target[0], frame.camera.target[1], frame.camera.target[2]);

    return frame;
  };

  const dispose = () => {
    clearMountedScene();
    disposeObjResources(root);
  };

  return { timeline, group: root, applyAt, dispose };
}

// ============================================================================
// Starter Example (4-scene SceneScriptV2 ready to paste & run)
// ============================================================================

export const EXAMPLE_SCENE_SCRIPT_V2: SceneScriptV2 = {
  title: 'Border Strike — 4-Scene Demo',
  aspectRatio: '9:16',
  flags: { blue: 'IN', red: 'RU' },
  scenes: [
    {
      id: 'scene_1_radar_alert',
      durationSec: 4.5,
      terrain: 'desert_dunes',
      lighting: 'night',
      entities: [
        { id: 'radar_1', assetId: 'v48:counter_battery_radar', team: 'blue', pos: [-4.4, 0, 0.8], yaw: 0.4 },
        { id: 'sam_1', assetId: 'v48:s400_erector_tel', team: 'blue', pos: [3.8, 0, -1.2], yaw: -0.3 },
      ],
      events: [
        { t: 0.6, type: 'light_sweep', target: 'radar_1', color: '#7dd3fc' },
        { t: 2.2, type: 'sfx', sfx: 'radar_lock' },
      ],
      cameras: [
        { tStart: 0, tEnd: 2.2, mode: 'low_angle', target: 'radar_1', fov: 44 },
        { tStart: 2.2, tEnd: 4.5, mode: 'orbit', target: 'sam_1', fov: 40 },
      ],
      voText: 'Radar locks an incoming threat.',
      captionPos: 'bottom',
    },
    {
      id: 'scene_2_armor_push',
      durationSec: 5.5,
      terrain: 'muddy_plains',
      lighting: 'dusk',
      entities: [
        { id: 'tank_a', assetId: 'v41:ww2_sherman_tank', team: 'blue', pos: [-7, 0, 0.5], moveTo: [-2.5, 0, 0.5] },
        { id: 'tank_b', assetId: 'v41:ww2_sherman_tank', team: 'red', pos: [6.5, 0, -0.5], moveTo: [3.5, 0, -0.5] },
      ],
      events: [
        { t: 1.8, type: 'fire', from: 'tank_a', to: 'tank_b', weapon: 'shell', color: '#fde047' },
        { t: 2.35, type: 'hit', target: 'tank_b', color: '#fb923c' },
        { t: 3.4, type: 'fire', from: 'tank_b', to: 'tank_a', weapon: 'shell', color: '#fb923c' },
        { t: 3.95, type: 'hit', target: 'tank_a', color: '#fde047' },
      ],
      cameras: [
        { tStart: 0, tEnd: 2.8, mode: 'chase', target: 'tank_a', fov: 42 },
        { tStart: 2.8, tEnd: 5.5, mode: 'low_angle', target: 'tank_b', fov: 38 },
      ],
      voText: 'Armor trades direct fire across the ridge.',
      captionPos: 'bottom',
    },
    {
      id: 'scene_3_missile_launch',
      durationSec: 5.0,
      terrain: 'desert_dunes',
      lighting: 'dawn',
      entities: [
        { id: 'tel_1', assetId: 'v48:s400_erector_tel', team: 'blue', pos: [-6, 0, 0] },
        { id: 'fuel_1', assetId: 'v50:aviation_fuel_tank_farm', team: 'red', pos: [7, 0, 0] },
      ],
      events: [
        { t: 1.0, type: 'launch', from: 'tel_1', to: 'fuel_1', weapon: 'missile', color: '#ff8a2b' },
        { t: 2.9, type: 'explode', target: 'fuel_1', color: '#ff5f1f' },
        { t: 3.0, type: 'light_sweep', target: 'fuel_1', color: '#ffb36b' },
      ],
      cameras: [
        { tStart: 0, tEnd: 2.6, mode: 'flyby', target: 'tel_1', fov: 44 },
        { tStart: 2.6, tEnd: 5.0, mode: 'topdown', target: 'fuel_1', fov: 48 },
      ],
      voText: 'Salvo strikes the depot.',
      captionPos: 'bottom',
    },
    {
      id: 'scene_4_flyby_outro',
      durationSec: 4.5,
      terrain: 'runway_tarmac',
      lighting: 'day',
      entities: [
        { id: 'jet_1', assetId: 'v41:ww2_prop_fighter', team: 'blue', pos: [-11, 4.2, -1], moveTo: [11, 4.2, 1] },
        { id: 'squad_1', assetId: 'inf:squad_rifle_team', team: 'blue', pos: [-1.5, 0, 2.2], moveTo: [1.2, 0, 2.2] },
      ],
      events: [
        { t: 0.8, type: 'flyby', from: [-12, 4.2, -1], to: [12, 4.2, 1] },
        { t: 1.2, type: 'light_sweep', target: 'squad_1', color: '#ffffff' },
      ],
      cameras: [
        { tStart: 0, tEnd: 2.4, mode: 'low_angle', target: 'squad_1', fov: 42 },
        { tStart: 2.4, tEnd: 4.5, mode: 'orbit', target: 'squad_1', fov: 46 },
      ],
      voText: 'Airspace secured.',
      captionPos: 'bottom',
    },
  ],
};
