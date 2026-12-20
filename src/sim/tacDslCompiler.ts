import {
  type TerrainHeightKind,
  type Vec3,
  sampleGroundHeight,
} from './dioramaCollisionAndPhysics';
export { sampleGroundHeight };
import {
  type LightingMoodId,
  normalizeLightingMoodId,
} from './dioramaLightingPresets';
import { evalImpactFeedback } from './dioramaDestructionAndFX';
import { resolveWeaponHardpoints } from './dioramaWeaponHardpoints';

// ============================================================================
// TAC-DSL Schema & Types (Pure Deterministic f(t), zero Math.random())
// ============================================================================

export type TacMood = LightingMoodId;
export type TacTerrain = TerrainHeightKind;
export type TacTeam = 'blue' | 'red' | 'prop';

export type TacOrderKind =
  | 'HOLD'
  | 'MOVE'
  | 'FLY_TO'
  | 'AIM'
  | 'TURN'
  | 'FIRE'
  | 'EVADE'
  | 'HIT'
  | 'EXPLODE'
  | 'FLARES'
  | 'SEARCHLIGHTS'
  | 'GUN_FLASH';

export type TacCameraPreset =
  | 'WIDE_LOW'
  | 'OVER_SHOULDER'
  | 'MUZZLE_CU'
  | 'CHASE'
  | 'IMPACT_SHAKE'
  | 'FLYBY'
  | 'TOPDOWN'
  | 'FLIR';

export interface TacDiagnostic {
  line: number;
  severity: 'error' | 'warning';
  message: string;
  raw: string;
}

export interface TacSpawnDef {
  id: string;
  asset: string;
  pos: Vec3;
  team: TacTeam;
  yawRad: number;
  maxHp: number;
  radius: number;
  line: number;
}

export interface TacOrder {
  id: string;
  seq: number;
  line: number;
  t: number;
  actorId: string;
  kind: TacOrderKind;
  targetPos?: Vec3;
  targetId?: string;
  turnYawRad?: number;
  fx?: string;
  scale?: number;
  speed?: number;
  damage?: number;
  weapon?: string;
  gun?: string;
  muzzleOffset?: Vec3;
  muzzleSlot?: string;
  rollRad?: number;
  recoil?: number;
  dur?: number;
}

export interface TacCameraCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  preset: TacCameraPreset;
  primaryId?: string;
  secondaryId?: string;
  fov: number;
  gun?: string;
}

export interface TacOverlayCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  kind: 'RADAR' | 'LENS_SMEAR';
  title: string;
  blips: string[];
  dur: number;
}

export interface TacCalloutCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  text: string;
  unitId: string;
  dur: number;
}

export interface TacLockCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  targetId: string;
  dur: number;
}

export type TacWeaponKind = 'apfsds' | 's24' | 'sam' | 'shell' | 'geyser';

export interface TacDerivedImpact {
  id: string;
  fireOrderId: string;
  attackerId: string;
  targetId: string;
  tFire: number;
  tImpact: number;
  distance: number;
  speed: number;
  damage: number;
  weapon: string;
  weaponKind: TacWeaponKind;
  coldLaunch: boolean;
  gun?: string;
  launchPos: Vec3;
  impactPos: Vec3;
  arcHeight: number;
  recoil: number;
}

export interface TacDamageEvent {
  id: string;
  t: number;
  actorId: string;
  attackerId?: string;
  damage: number;
  kind: 'impact' | 'hit' | 'explode';
  pos: Vec3;
  hitDir: Vec3;
  scale: number;
  durationSec: number;
  fx?: string;
}

export interface TacUnitDestructionMeta {
  destroyedAt: number;
  destroyPos: Vec3;
  destroyYawRad: number;
  destroyRollRad: number;
  isAirCrash: boolean;
  driftVx: number;
  driftVz: number;
  crashGroundAt: number | null;
  crashGroundPos: Vec3 | null;
}

export interface CompiledTacTimeline {
  sceneId: string;
  durationSec: number;
  mood: TacMood;
  terrain: TacTerrain;
  spawns: TacSpawnDef[];
  spawnMap: Record<string, TacSpawnDef>;
  orders: TacOrder[];
  cameras: TacCameraCue[];
  overlays: TacOverlayCue[];
  callouts: TacCalloutCue[];
  locks: TacLockCue[];
  derivedImpacts: TacDerivedImpact[];
  damageEvents: TacDamageEvent[];
  unitDestructions: Record<string, TacUnitDestructionMeta>;
  errors: TacDiagnostic[];
  warnings: TacDiagnostic[];
}

export interface EvaluatedTacUnit {
  id: string;
  asset: string;
  team: TacTeam;
  pos: Vec3;
  yawRad: number;
  pitchRad: number;
  rollRad: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  damaged: boolean;
  deadAtSec: number | null;
  destroyedAt: number | null;
  destroyPos: Vec3 | null;
  lastHitAt: number | null;
  lastHitDir: Vec3 | null;
  wingBroken: boolean;
  brokenPart: 'wing' | 'tail' | null;
  brokenAt: number | null;
  brokenPos: Vec3 | null;
  brokenDir: Vec3 | null;
  isBoat: boolean;
  listRollRad: number;
  sinkOffset: number;
  isAirCrash: boolean;
  crashGrounded: boolean;
  crashGroundAt: number | null;
  crashGroundPos: Vec3 | null;
  crashVx: number;
  crashVz: number;
  crashDt: number;
  recoilPulse: number;
  hitFlash: number;
  evading: boolean;
  evadeFx?: string;
  activeOrder: TacOrderKind;
}

export interface EvaluatedTacProjectile {
  id: string;
  attackerId: string;
  targetId: string;
  weapon: string;
  weaponKind: TacWeaponKind;
  coldLaunch: boolean;
  launchPhase: 'cold' | 'boost' | 'cruise';
  boosterLit: boolean;
  fireAge: number;
  team: TacTeam;
  pos: Vec3;
  vel: Vec3;
  dir: Vec3;
  progress: number;
  tFire: number;
  tImpact: number;
  launchPos: Vec3;
  impactPos: Vec3;
}

export interface EvaluatedTacDebris {
  id: string;
  unitId: string;
  part: 'wing' | 'tail';
  pos: Vec3;
  rot: Vec3;
  age: number;
  grounded: boolean;
}

export interface EvaluatedTacMuzzleShockRing {
  id: string;
  attackerId: string;
  pos: Vec3;
  dir: Vec3;
  age: number;
  durationSec: number;
  scale: number;
}

export interface EvaluatedTacLockOn {
  id: string;
  targetId: string;
  worldPos: Vec3;
  age: number;
  dur: number;
  opacity: number;
}

export interface EvaluatedTacExplosion {
  id: string;
  actorId: string;
  pos: Vec3;
  age: number;
  durationSec: number;
  scale: number;
  kind: 'impact' | 'hit' | 'explode';
  team: TacTeam;
  fx?: string;
}

export const TAC_MUZZLE_FLASH_WINDOW_SEC = 0.16;

export interface EvaluatedTacMuzzleFlash {
  id: string;
  attackerId: string;
  pos: Vec3;
  dir: Vec3;
  age: number;
  scale: number;
  pulseScale: number;
  opacity: number;
  visible: boolean;
  team: TacTeam;
  gunCaliber?: string;
}

export interface EvaluatedTacFlareBurst {
  id: string;
  actorId: string;
  pos: Vec3;
  age: number;
  fx: string;
}

export interface EvaluatedTacFlareRibbon {
  id: string;
  actorId: string;
  pos: Vec3;
  yawRad: number;
  rollRad: number;
  age: number;
  durationSec: number;
}

export interface EvaluatedTacSearchlight {
  id: string;
  actorId: string;
  targetPos: Vec3;
  age: number;
  durationSec: number;
}

export interface EvaluatedTacSplash {
  id: string;
  actorId: string;
  pos: Vec3;
  age: number;
  durationSec: number;
  scale: number;
}

export const TAC_MAJOR_SHOCKWAVE_DUR_SEC = 0.45;
export const TAC_MAJOR_HITSTOP_SEC = 0.06;
export const TAC_CONTRAIL_FADE_SEC = 0.9;

export interface EvaluatedTacShockwave {
  id: string;
  actorId: string;
  pos: Vec3;
  age: number;
  durationSec: number;
  scale: number;
}

export interface EvaluatedTacDustPuff {
  id: string;
  pos: Vec3;
  age: number;
  size: number;
  opacity: number;
  colorHex: number;
}

export interface EvaluatedTacContrailPoint {
  pos: Vec3;
  age: number;
  opacity: number;
}

export interface EvaluatedTacContrail {
  id: string;
  unitId: string;
  side: 'left' | 'right';
  points: EvaluatedTacContrailPoint[];
}

export interface EvaluatedTacScorch {
  id: string;
  pos: Vec3;
  scale: number;
  age: number;
}

export interface EvaluatedTacRadar {
  id: string;
  title: string;
  blips: string[];
  age: number;
  dur: number;
  sweepAngleRad: number;
  opacity: number;
}

export interface EvaluatedTacLensSmear {
  id: string;
  age: number;
  dur: number;
  opacity: number;
  dripProgress: number;
}

export interface EvaluatedTacCallout {
  id: string;
  text: string;
  unitId: string;
  worldPos: Vec3;
  age: number;
  dur: number;
  opacity: number;
}

export interface EvaluatedTacCamera {
  preset: TacCameraPreset;
  pos: Vec3;
  target: Vec3;
  fov: number;
  targetLabel: string;
  shake: Vec3;
  flashAlpha: number;
  hitstopActive: boolean;
  gun?: string;
}

export interface EvaluatedTacFrame {
  t: number;
  sceneId: string;
  durationSec: number;
  mood: TacMood;
  terrain: TacTerrain;
  units: Record<string, EvaluatedTacUnit>;
  unitList: EvaluatedTacUnit[];
  projectiles: EvaluatedTacProjectile[];
  debrisPieces: EvaluatedTacDebris[];
  muzzleShockRings: EvaluatedTacMuzzleShockRing[];
  explosions: EvaluatedTacExplosion[];
  shockwaves: EvaluatedTacShockwave[];
  scorchMarks: EvaluatedTacScorch[];
  dustPuffs: EvaluatedTacDustPuff[];
  contrails: EvaluatedTacContrail[];
  muzzleFlashes: EvaluatedTacMuzzleFlash[];
  flareBursts: EvaluatedTacFlareBurst[];
  flareRibbons: EvaluatedTacFlareRibbon[];
  searchlights: EvaluatedTacSearchlight[];
  splashes: EvaluatedTacSplash[];
  activeRadar: EvaluatedTacRadar | null;
  activeLensSmear: EvaluatedTacLensSmear | null;
  activeCallouts: EvaluatedTacCallout[];
  activeLocks: EvaluatedTacLockOn[];
  camera: EvaluatedTacCamera;
}

// ============================================================================
// 6 One-Tap Deterministic Hero Presets (Default: "S-400 Intercept")
// ============================================================================

export interface TacHeroPreset {
  id: string;
  label: string;
  script: string;
}

export const TAC_HERO_PRESETS: ReadonlyArray<TacHeroPreset> = [
  {
    id: 'ridge_duel',
    label: 'Ridge Duel',
    script: `# Ridge Duel — T-90 vs Sherman across desert dunes
SCENE ridge_duel | DURATION 12 | MOOD golden_dusk | TERRAIN desert_dunes

SPAWN T1 | t90_tank | -7.5,0,0 | blue | E
SPAWN T2 | sherman_tank | 7.5,0,0 | red | W

@0.0 CAM WIDE_LOW | T1->T2 | fov=46
@0.6 T1 MOVE -5.2,0,0.4 | speed=3.2
@1.4 CAM MUZZLE_CU | T1->T2 | fov=34
@1.6 T1 AIM T2
@2.0 T1 FIRE T2 | speed=26 | damage=45 | weapon=apfsds | recoil=0.38
@2.15 CAM CHASE | T1->T2 | fov=54
@2.42 CAM IMPACT_SHAKE | T1->T2 | fov=38
@3.8 T2 AIM T1
@4.2 T2 FIRE T1 | speed=24 | damage=35 | weapon=shell | recoil=0.34
@4.35 CAM OVER_SHOULDER | T2->T1 | fov=44
@4.65 CAM IMPACT_SHAKE | T2->T1 | fov=38
@5.8 CAM MUZZLE_CU | T1->T2 | fov=33
@6.45 T1 FIRE T2 | speed=28 | damage=110 | weapon=apfsds | recoil=0.44
@6.72 CAM IMPACT_SHAKE | T1->T2 | fov=36
@8.8 CAM TOPDOWN | T1->T2 | fov=42
`,
  },
  {
    id: 's400_intercept',
    label: 'S-400 Intercept',
    script: `# S-400 Intercept — Night SAM engagement with flare evade & kill
SCENE s400_intercept | DURATION 12 | MOOD night_tracer | TERRAIN desert_dunes

SPAWN S1 | s400_tel | -6.5,0,1.2 | blue | E
SPAWN J1 | f16 | 11,5.5,-2.5 | red | W

@0.0 CAM WIDE_LOW | S1->J1 | fov=46
@0.6 J1 FLY_TO -9,5.5,-1.5 | speed=2.6 | roll=-18deg
@1.8 CAM OVER_SHOULDER | S1->J1 | fov=46
@2.1 S1 AIM J1
@2.5 S1 FIRE J1 | speed=22 | damage=25 | weapon=sam | recoil=0.4
@2.65 CAM CHASE | S1->J1 | fov=54
@3.0 CAM FLYBY | J1 | fov=46
@3.2 J1 EVADE flare | roll=38deg
@4.7 CAM OVER_SHOULDER | S1->J1 | fov=44
@5.3 S1 AIM J1
@6.03 S1 FIRE J1 | speed=24 | damage=100 | weapon=sam | recoil=0.45
@6.12 CAM IMPACT_SHAKE | S1->J1 | fov=38
@8.8 CAM TOPDOWN | S1->J1 | fov=44
`,
  },
  {
    id: 'f16_strike',
    label: 'F-16 Strike',
    script: `# F-16 Strike — Daylight low pass knocking out two red T-90s
SCENE f16_strike | DURATION 11 | MOOD daylight_desert | TERRAIN desert_dunes

SPAWN J1 | f16 | -12,5.0,-1.8 | blue | E
SPAWN T1 | t90_tank | -4,0,0 | red | W
SPAWN T2 | t90_tank | 4,0,1.8 | red | W

@0.0 CAM WIDE_LOW | J1->T2 | fov=48
@0.2 J1 FLY_TO 11,4.6,2.2 | speed=3.4 | roll=-16deg
@1.2 CAM FLYBY | J1 | fov=46
@2.2 J1 FIRE T1 | speed=24 | damage=120 | weapon=missile
@2.35 CAM CHASE | J1->T1 | fov=54
@2.52 CAM IMPACT_SHAKE | J1->T1 | fov=38
@4.5 CAM OVER_SHOULDER | J1->T2 | fov=46
@5.2 J1 FIRE T2 | speed=24 | damage=120 | weapon=missile
@5.35 CAM CHASE | J1->T2 | fov=54
@5.55 CAM IMPACT_SHAKE | J1->T2 | fov=38
@7.9 CAM TOPDOWN | T1->T2 | fov=42
`,
  },
  {
    id: 'breakthrough',
    label: 'Breakthrough',
    script: `# Breakthrough — Night muddy plains armor push vs T3
SCENE breakthrough | DURATION 13 | MOOD night_tracer | TERRAIN muddy_plains

SPAWN T1 | t90_tank | -8.5,0,-1.8 | blue | E
SPAWN T2 | sherman_tank | -8.5,0,2.2 | blue | E
SPAWN T3 | t90_tank | 7.8,0,0.2 | red | W

@0.0 CAM WIDE_LOW | T1->T3 | fov=46
@0.5 T1 MOVE -4.2,0,-1.2 | speed=3.0
@0.5 T2 MOVE -4.6,0,1.6 | speed=2.8
@1.6 CAM MUZZLE_CU | T1->T3 | fov=34
@2.2 T1 AIM T3
@2.6 T1 FIRE T3 | speed=26 | damage=55 | weapon=apfsds | recoil=0.38
@2.85 CAM IMPACT_SHAKE | T1->T3 | fov=38
@4.4 T3 AIM T2
@4.8 T3 FIRE T2 | speed=24 | damage=35 | weapon=shell | recoil=0.34
@5.05 CAM OVER_SHOULDER | T2->T3 | fov=44
@6.6 CAM MUZZLE_CU | T2->T3 | fov=33
@7.2 T2 FIRE T3 | speed=26 | damage=110 | weapon=apfsds | recoil=0.42
@7.45 CAM IMPACT_SHAKE | T2->T3 | fov=36
@9.6 CAM TOPDOWN | T1->T3 | fov=42
`,
  },
  {
    id: 'runway_scramble',
    label: 'Runway Scramble',
    script: `# Runway Scramble — Golden dusk CAP + S-400 vs incoming red F-16
SCENE runway_scramble | DURATION 12 | MOOD golden_dusk | TERRAIN runway_tarmac

SPAWN S1 | s400_tel | -7.5,0,-1.8 | blue | E
SPAWN J1 | f16 | -9.5,3.2,2.6 | blue | E
SPAWN J2 | f16 | 11.5,5.2,-1.2 | red | W

@0.0 CAM WIDE_LOW | S1->J2 | fov=46
@0.4 J1 FLY_TO 2.5,4.8,1.8 | speed=2.8 | roll=14deg
@0.4 J2 FLY_TO -3.0,4.8,-0.8 | speed=2.5 | roll=-16deg
@1.8 CAM FLYBY | J1 | fov=46
@2.9 S1 AIM J2
@3.3 S1 FIRE J2 | speed=22 | damage=35 | weapon=sam | recoil=0.4
@3.5 CAM CHASE | S1->J2 | fov=54
@3.75 J2 EVADE flare | roll=36deg
@5.1 CAM OVER_SHOULDER | J1->J2 | fov=44
@5.7 J1 FIRE J2 | speed=26 | damage=100 | weapon=missile
@5.9 CAM IMPACT_SHAKE | J1->J2 | fov=38
@8.6 CAM TOPDOWN | S1->J2 | fov=44
`,
  },
  {
    id: 'snow_ambush',
    label: 'Snow Ambush',
    script: `# Snow Ambush — T-90 & S-400 crossfire kill-box on snow ridges
SCENE snow_ambush | DURATION 12 | MOOD daylight_desert | TERRAIN snow_ridges

SPAWN T1 | t90_tank | -7.2,0,1.6 | blue | E
SPAWN S1 | s400_tel | -9.2,0,-2.8 | blue | E
SPAWN T2 | sherman_tank | 8.2,0,-0.6 | red | W

@0.0 CAM WIDE_LOW | T1->T2 | fov=46
@0.5 T2 MOVE 1.8,0,-0.2 | speed=2.2
@1.8 CAM OVER_SHOULDER | T1->T2 | fov=44
@2.5 T1 AIM T2
@3.0 T1 FIRE T2 | speed=26 | damage=55 | weapon=apfsds | recoil=0.38
@3.2 CAM IMPACT_SHAKE | T1->T2 | fov=38
@4.8 S1 AIM T2
@5.3 CAM MUZZLE_CU | S1->T2 | fov=34
@5.7 S1 FIRE T2 | speed=22 | damage=100 | weapon=sam | recoil=0.44
@5.95 CAM CHASE | S1->T2 | fov=54
@6.18 CAM IMPACT_SHAKE | S1->T2 | fov=36
@8.8 CAM TOPDOWN | S1->T2 | fov=42
`,
  },
];

export const DEFAULT_TAC_PRESET_ID = 's400_intercept';

export const STARTER_TAC_SCRIPT =
  TAC_HERO_PRESETS.find((p) => p.id === DEFAULT_TAC_PRESET_ID)?.script ??
  TAC_HERO_PRESETS[0].script;

// ============================================================================
// Parsing Helpers
// ============================================================================

const VALID_TERRAINS: ReadonlySet<TacTerrain> = new Set([
  'ocean',
  'desert_dunes',
  'snow_ridges',
  'runway_tarmac',
  'muddy_plains',
  'orbital_earth',
]);

const VALID_CAM_PRESETS: ReadonlySet<TacCameraPreset> = new Set([
  'WIDE_LOW',
  'OVER_SHOULDER',
  'MUZZLE_CU',
  'CHASE',
  'IMPACT_SHAKE',
  'FLYBY',
  'TOPDOWN',
  'FLIR',
]);

function stripInlineComment(line: string): string {
  // Strip # comment either at start or after whitespace
  return line.replace(/(?:^|\s)#.*$/, '').trim();
}

function parseVec3Token(token: string): Vec3 | null {
  const clean = token.replace(/[()[\]]/g, '').trim();
  const parts = clean.split(',').map((p) => p.trim());
  if (parts.length !== 3) return null;
  const x = Number(parts[0]);
  const y = Number(parts[1]);
  const z = Number(parts[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return { x, y, z };
}

function parseDirectionToken(token: string): number | null {
  const norm = token.trim().toUpperCase();
  if (!norm) return null;
  switch (norm) {
    case 'E':
      return 0;
    case 'NE':
      return Math.PI * 0.25;
    case 'N':
      return Math.PI * 0.5;
    case 'NW':
      return Math.PI * 0.75;
    case 'W':
      return Math.PI;
    case 'SW':
      return -Math.PI * 0.75;
    case 'S':
      return -Math.PI * 0.5;
    case 'SE':
      return -Math.PI * 0.25;
    default: {
      const stripped = norm.endsWith('DEG') ? norm.slice(0, -3).trim() : norm;
      const deg = Number(stripped);
      if (!Number.isFinite(deg)) return null;
      return (deg * Math.PI) / 180;
    }
  }
}

function parseRollToken(token: string): number | null {
  const raw = token.trim().toLowerCase();
  if (!raw) return null;
  if (raw.endsWith('rad')) {
    const v = Number(raw.slice(0, -3));
    return Number.isFinite(v) ? v : null;
  }
  if (raw.endsWith('deg')) {
    const v = Number(raw.slice(0, -3));
    return Number.isFinite(v) ? (v * Math.PI) / 180 : null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return null;
  // Values > 2.5 in magnitude are clearly degrees; small floats <= 2.5 work directly in radians
  return Math.abs(num) > 2.5 ? (num * Math.PI) / 180 : num;
}

function parseTerrainToken(token: string): TacTerrain | null {
  const norm = token.trim().toLowerCase().replace(/[\s-]+/g, '_') as TacTerrain;
  if (VALID_TERRAINS.has(norm)) return norm;
  if (norm.includes('desert') || norm.includes('dune') || norm.includes('sand')) return 'desert_dunes';
  if (norm.includes('snow') || norm.includes('arctic')) return 'snow_ridges';
  if (norm.includes('tarmac') || norm.includes('runway')) return 'runway_tarmac';
  if (norm.includes('mud') || norm.includes('plain')) return 'muddy_plains';
  if (norm.includes('ocean') || norm.includes('sea')) return 'ocean';
  if (norm.includes('orbit') || norm.includes('space')) return 'orbital_earth';
  return null;
}

function parseTimestampToken(token: string): number | null {
  const body = token.startsWith('@') ? token.slice(1) : token;
  const clean = body.endsWith('s') || body.endsWith('S') ? body.slice(0, -1) : body;
  const t = Number(clean);
  if (!Number.isFinite(t) || t < 0) return null;
  return t;
}

function wrapAngleRad(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngleRad(a: number, b: number, u: number): number {
  return wrapAngleRad(a + wrapAngleRad(b - a) * u);
}

function smooth01(u: number): number {
  const c = Math.max(0, Math.min(1, u));
  return c * c * (3 - 2 * c);
}

export function isAirborneAssetName(asset: string): boolean {
  const a = asset.toLowerCase();
  return (
    a.includes('f16') ||
    a.includes('f-16') ||
    a.includes('f22') ||
    a.includes('f35') ||
    a.includes('su27') ||
    a.includes('mig') ||
    a.includes('fighter') ||
    a.includes('jet') ||
    a.includes('gunship') ||
    a.includes('ac130') ||
    a.includes('c130') ||
    a.includes('cargo_plane') ||
    a.includes('biplane') ||
    a.includes('chopper') ||
    a.includes('heli') ||
    a.includes('dropship') ||
    a.includes('uav') ||
    a.includes('drone')
  );
}

export function isBoatAssetName(asset: string): boolean {
  const a = asset.toLowerCase();
  return (
    a.includes('frigate') ||
    a.includes('destroyer') ||
    a.includes('corvette') ||
    a.includes('carrier') ||
    a.includes('cruiser') ||
    a.includes('battleship') ||
    a.includes('patrol_boat') ||
    a.includes('gunboat') ||
    a.includes('submarine') ||
    a.includes('gorshkov') ||
    a.includes('arleigh') ||
    a.includes('typhoon') ||
    a.includes('ohio') ||
    a.includes('ship') ||
    a.includes('vessel') ||
    a.includes('boat')
  );
}

export function isPortaPottyAssetName(asset: string): boolean {
  const a = asset.toLowerCase();
  return (
    a.includes('porta_potty') ||
    a.includes('portapotty') ||
    a.includes('porta-potty') ||
    a.includes('toilet') ||
    a.includes('latrine') ||
    a.includes('outhouse')
  );
}

export function classifyTacWeaponKind(weapon: string, attackerAsset: string): TacWeaponKind {
  const w = weapon.toLowerCase();
  if (
    isPortaPottyAssetName(attackerAsset) ||
    w.includes('geyser') ||
    w.includes('sludge') ||
    w.includes('sewage') ||
    w.includes('waste') ||
    w.includes('poo') ||
    w.includes('blue_water') ||
    w.includes('liquid')
  ) {
    return 'geyser';
  }
  if (
    w.includes('s24') ||
    w.includes('s-24') ||
    w.includes('rocket') ||
    w.includes('hydra') ||
    w.includes('unguided')
  ) {
    return 's24';
  }
  if (
    w.includes('sam') ||
    w.includes('s400') ||
    w.includes('s-400') ||
    w.includes('patriot') ||
    w.includes('missile') ||
    w.includes('aam') ||
    w.includes('aim')
  ) {
    return 'sam';
  }
  if (w.includes('apfsds') || w.includes('sabot') || w.includes('dart') || w === 'ap') {
    return 'apfsds';
  }
  const att = attackerAsset.toLowerCase();
  if ((att.includes('s400') || att.includes('patriot')) && !w.includes('shell') && !w.includes('mg')) {
    return 'sam';
  }
  return 'shell';
}

function isColdLaunchWeapon(weapon: string, attackerAsset: string, kind: TacWeaponKind): boolean {
  if (kind !== 'sam') return false;
  const w = weapon.toLowerCase();
  const att = attackerAsset.toLowerCase();
  if (isAirborneAssetName(att)) return false;
  return (
    w.includes('sam') ||
    w.includes('s400') ||
    w.includes('s-400') ||
    w.includes('patriot') ||
    att.includes('s400') ||
    att.includes('patriot') ||
    att.includes('tel')
  );
}

function normalizeVec3(v: Vec3, fallback: Vec3 = { x: 1, y: 0, z: 0 }): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-4) return fallback;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function defaultAssetMaxHp(asset: string, team: TacTeam): number {
  if (team === 'prop') return 120;
  const a = asset.toLowerCase();
  if (a.includes('tank') || a.includes('sherman') || a.includes('abrams') || a.includes('t72') || a.includes('t90')) {
    return 110;
  }
  if (a.includes('s400') || a.includes('patriot') || a.includes('tel')) return 100;
  if (isAirborneAssetName(a)) return 85;
  if (a.includes('trooper') || a.includes('rifleman') || a.includes('infantry')) return 40;
  return 100;
}

function defaultAssetRadius(asset: string): number {
  const a = asset.toLowerCase();
  if (a.includes('s400') || a.includes('tel') || a.includes('gunship') || a.includes('ac130')) return 2.2;
  if (a.includes('tank') || a.includes('sherman') || a.includes('abrams') || a.includes('t72') || a.includes('t90')) return 1.8;
  if (isAirborneAssetName(a)) return 1.9;
  if (a.includes('trooper') || a.includes('rifleman') || a.includes('infantry')) return 0.7;
  return 1.5;
}

function resolveDefaultMuzzleLocal(asset: string): Vec3 {
  const a = asset.toLowerCase();
  if (isPortaPottyAssetName(a)) {
    return { x: 0, y: 2.38, z: 0 };
  }
  if (isAirborneAssetName(a)) {
    return { x: 0.42, y: -0.35, z: 1.05 };
  }
  if (a.includes('s400') || a.includes('sam') || a.includes('patriot') || a.includes('tel')) {
    return { x: -0.65, y: 4.55, z: 0 };
  }
  if (a.includes('flak') || a.includes('howitzer') || a.includes('artillery')) {
    return { x: 2.35, y: 1.55, z: 0 };
  }
  if (a.includes('tank') || a.includes('sherman') || a.includes('abrams') || a.includes('t72') || a.includes('t90')) {
    return { x: 2.86, y: 1.56, z: 0 };
  }
  if (a.includes('trooper') || a.includes('rifle') || a.includes('soldier')) {
    return { x: 0.82, y: 1.05, z: 0 };
  }
  const spec = resolveWeaponHardpoints(asset);
  return { ...spec.muzzleLocal };
}

function defaultWeaponSpeed(weapon: string | undefined, attackerAsset: string): number {
  if (isPortaPottyAssetName(attackerAsset)) return 14;
  const w = (weapon ?? '').toLowerCase();
  if (w.includes('geyser') || w.includes('sludge') || w.includes('sewage') || w.includes('liquid')) return 14;
  if (w.includes('sam') || w.includes('missile') || w.includes('atgm') || w.includes('rocket')) return 22;
  if (w.includes('apfsds') || w.includes('sabot')) return 28;
  if (w.includes('shell') || w.includes('cannon') || w.includes('howitzer')) return 24;
  if (w.includes('mg') || w.includes('tracer') || w.includes('rifle') || w.includes('autocannon')) return 44;
  const a = attackerAsset.toLowerCase();
  if (a.includes('s400') || a.includes('sam') || isAirborneAssetName(a)) return 22;
  return 26;
}

function defaultWeaponDamage(weapon: string | undefined, attackerAsset: string): number {
  if (isPortaPottyAssetName(attackerAsset)) return 30;
  const w = (weapon ?? '').toLowerCase();
  if (w.includes('sam') || w.includes('atgm')) return 95;
  if (w.includes('missile') || w.includes('bomb')) return 70;
  if (w.includes('apfsds') || w.includes('shell') || w.includes('cannon')) return 55;
  if (w.includes('mg') || w.includes('tracer') || w.includes('rifle')) return 18;
  if (attackerAsset.toLowerCase().includes('s400')) return 95;
  return 50;
}

function computeWeaponArcHeight(weapon: string | undefined, attackerAsset: string, dist: number): number {
  const w = (weapon ?? '').toLowerCase();
  const a = attackerAsset.toLowerCase();
  if (isPortaPottyAssetName(a) || w.includes('geyser') || w.includes('sludge') || w.includes('sewage')) {
    return Math.min(7.5, 4.2 + dist * 0.22);
  }
  if (w.includes('sam') || a.includes('s400')) {
    return Math.min(3.8, 1.4 + dist * 0.14);
  }
  if (w.includes('missile') || w.includes('howitzer') || w.includes('mortar')) {
    return Math.min(2.6, 0.7 + dist * 0.1);
  }
  if (w.includes('bomb')) return 0.9;
  return Math.min(0.45, dist * 0.025);
}

function resolveLeftGunMountLocal(caliber?: string): Vec3 {
  const c = (caliber ?? '').replace(/mm$/i, '').trim();
  if (c === '25') return { x: 0.9, y: -0.42, z: -1.15 };
  if (c === '40') return { x: 0.1, y: -0.45, z: -1.25 };
  if (c === '105') return { x: -0.75, y: -0.48, z: -1.32 };
  return { x: 0.25, y: -0.44, z: -1.2 };
}

function normalizeGunCaliber(raw?: string): string | undefined {
  if (!raw) return undefined;
  const clean = raw.trim().toUpperCase();
  if (clean.includes('105')) return '105MM';
  if (clean.includes('40')) return '40MM';
  if (clean.includes('25')) return '25MM';
  return clean;
}

function parseKeyValTokens(
  segments: string[],
  line: number,
  raw: string,
  warnings: TacDiagnostic[],
): {
  speed?: number;
  damage?: number;
  weapon?: string;
  gun?: string;
  muzzleOffset?: Vec3;
  muzzleSlot?: string;
  rollRad?: number;
  recoil?: number;
  fov?: number;
  title?: string;
  blips?: string[];
  unit?: string;
  dur?: number;
} {
  const out: {
    speed?: number;
    damage?: number;
    weapon?: string;
    gun?: string;
    muzzleOffset?: Vec3;
    muzzleSlot?: string;
    rollRad?: number;
    recoil?: number;
    fov?: number;
    title?: string;
    blips?: string[];
    unit?: string;
    dur?: number;
  } = {};

  for (const seg of segments) {
    const trimmed = seg.trim();
    if (!trimmed) continue;
    // Preserve values containing spaces for title= / blips=
    const leadEq = trimmed.match(/^([a-zA-Z_]+)=(.+)$/);
    if (leadEq && (leadEq[1].toLowerCase() === 'title' || leadEq[1].toLowerCase() === 'blips')) {
      const k = leadEq[1].toLowerCase();
      const v = leadEq[2].trim();
      if (k === 'title') out.title = v;
      else out.blips = v.split(',').map((b) => b.trim()).filter(Boolean);
      continue;
    }

    const subTokens = trimmed.split(/\s+/).filter(Boolean);
    for (const tok of subTokens) {
      const eqIdx = tok.indexOf('=');
      if (eqIdx <= 0) {
        warnings.push({
          line,
          severity: 'warning',
          message: `Unrecognized option "${tok}" (expected key=value)`,
          raw,
        });
        continue;
      }
      const key = tok.slice(0, eqIdx).trim().toLowerCase();
      const val = tok.slice(eqIdx + 1).trim();
      if (!val) continue;

      if (key === 'speed') {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) out.speed = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid speed="${val}"`, raw });
      } else if (key === 'damage') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.damage = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid damage="${val}"`, raw });
      } else if (key === 'weapon') {
        out.weapon = val;
      } else if (key === 'gun') {
        out.gun = val;
      } else if (key === 'muzzle') {
        const vec = parseVec3Token(val);
        if (vec) out.muzzleOffset = vec;
        else out.muzzleSlot = val;
      } else if (key === 'roll') {
        const r = parseRollToken(val);
        if (r !== null) out.rollRad = r;
        else warnings.push({ line, severity: 'warning', message: `Invalid roll="${val}"`, raw });
      } else if (key === 'recoil') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.recoil = Math.min(2.5, n);
        else warnings.push({ line, severity: 'warning', message: `Invalid recoil="${val}"`, raw });
      } else if (key === 'fov') {
        const n = Number(val);
        if (Number.isFinite(n)) out.fov = Math.max(20, Math.min(80, n));
        else warnings.push({ line, severity: 'warning', message: `Invalid fov="${val}"`, raw });
      } else if (key === 'title') {
        out.title = val;
      } else if (key === 'blips') {
        out.blips = val.split(',').map((b) => b.trim()).filter(Boolean);
      } else if (key === 'unit') {
        out.unit = val;
      } else if (key === 'dur') {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) out.dur = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid dur="${val}"`, raw });
      } else {
        warnings.push({ line, severity: 'warning', message: `Unknown key "${key}"`, raw });
      }
    }
  }
  return out;
}

// ============================================================================
// Kinematics & Evaluation Helpers
// ============================================================================

interface PosSegment {
  tStart: number;
  tEnd: number;
  from: Vec3;
  to: Vec3;
  yawFacingMove: number;
  airborne: boolean;
  rollHint?: number;
}

function sampleUnitPositionFromSegments(
  spawn: TacSpawnDef,
  segments: PosSegment[],
  evadeIntervals: Array<{ tStart: number; fx: string }>,
  terrain: TacTerrain,
  t: number,
): Vec3 {
  let x = spawn.pos.x;
  let y = spawn.pos.y;
  let z = spawn.pos.z;
  let airborne = isAirborneAssetName(spawn.asset) || spawn.pos.y > 0.25;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (t < seg.tStart) break;
    airborne = seg.airborne;
    if (t >= seg.tEnd) {
      x = seg.to.x;
      y = seg.to.y;
      z = seg.to.z;
    } else {
      const span = Math.max(1e-4, seg.tEnd - seg.tStart);
      const u = smooth01((t - seg.tStart) / span);
      x = seg.from.x + (seg.to.x - seg.from.x) * u;
      y = seg.from.y + (seg.to.y - seg.from.y) * u;
      z = seg.from.z + (seg.to.z - seg.from.z) * u;
      break;
    }
  }

  // Deterministic subtle evasive jink during active EVADE order
  for (let i = 0; i < evadeIntervals.length; i++) {
    const ev = evadeIntervals[i];
    const dt = t - ev.tStart;
    if (dt >= 0 && dt <= 1.0) {
      const env = Math.sin((dt / 1.0) * Math.PI);
      z += env * (airborne ? 0.9 : 0.35);
      if (airborne) y += env * 0.55;
    }
  }

  const gY = sampleGroundHeight(terrain, x, z);
  if (!airborne && y <= 0.15) {
    y = gY;
  } else {
    y = Math.max(gY + (airborne ? 0.6 : 0), y);
  }
  return { x, y, z };
}

function defaultCamFov(preset: TacCameraPreset): number {
  switch (preset) {
    case 'WIDE_LOW':
      return 46;
    case 'OVER_SHOULDER':
      return 44;
    case 'MUZZLE_CU':
      return 34;
    case 'CHASE':
      return 54;
    case 'IMPACT_SHAKE':
      return 38;
    case 'FLYBY':
      return 48;
    case 'TOPDOWN':
      return 42;
    case 'FLIR':
      return 30;
  }
}

// ============================================================================
// Main Compiler: compileTacDsl(source)
// ============================================================================

export function compileTacDsl(source: string): CompiledTacTimeline {
  const errors: TacDiagnostic[] = [];
  const warnings: TacDiagnostic[] = [];

  let sceneId = 'untitled_op';
  let durationSec = 12;
  let mood: TacMood = 'daylight_desert';
  let terrain: TacTerrain = 'desert_dunes';
  let seenScene = false;

  const spawns: TacSpawnDef[] = [];
  const spawnMap: Record<string, TacSpawnDef> = {};
  const orders: TacOrder[] = [];
  const cameras: TacCameraCue[] = [];
  const overlays: TacOverlayCue[] = [];
  const callouts: TacCalloutCue[] = [];
  const locks: TacLockCue[] = [];

  const lines = source.split(/\r?\n/);
  let seqCounter = 0;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const clean = stripInlineComment(raw);
    if (!clean) continue;

    const parts = clean.split('|').map((s) => s.trim());
    const head = parts[0];
    if (!head) continue;

    // 1) SCENE declaration
    if (/^SCENE\b/i.test(head)) {
      if (seenScene) {
        warnings.push({ line: lineNo, severity: 'warning', message: 'Duplicate SCENE header overrides previous values', raw });
      }
      seenScene = true;
      const headTokens = head.split(/\s+/);
      sceneId = headTokens[1] || 'tac_scene';
      for (let p = 1; p < parts.length; p++) {
        const seg = parts[p];
        if (!seg) continue;
        const toks = seg.split(/\s+/);
        const key = (toks[0] ?? '').toUpperCase();
        const val = toks.slice(1).join(' ').trim();
        if (key === 'DURATION') {
          const d = Number(val);
          if (!Number.isFinite(d) || d <= 0) {
            errors.push({ line: lineNo, severity: 'error', message: `Invalid DURATION "${val}"`, raw });
          } else {
            durationSec = Math.max(1, d);
          }
        } else if (key === 'MOOD') {
          const m = normalizeLightingMoodId(val);
          if (!m) {
            warnings.push({
              line: lineNo,
              severity: 'warning',
              message: `Unknown MOOD "${val}", falling back to daylight_desert`,
              raw,
            });
          } else {
            mood = m;
          }
        } else if (key === 'TERRAIN') {
          const tParsed = parseTerrainToken(val);
          if (!tParsed) {
            warnings.push({
              line: lineNo,
              severity: 'warning',
              message: `Unknown TERRAIN "${val}", falling back to desert_dunes`,
              raw,
            });
          } else {
            terrain = tParsed;
          }
        } else {
          warnings.push({ line: lineNo, severity: 'warning', message: `Unknown SCENE option "${seg}"`, raw });
        }
      }
      continue;
    }

    // 2) SPAWN declaration: SPAWN <id> | <asset> | <x,y,z> | <blue|red|prop> | <N|S|E|W|deg>
    if (/^SPAWN\b/i.test(head)) {
      const headTokens = head.split(/\s+/);
      const id = headTokens[1]?.trim();
      if (!id) {
        errors.push({ line: lineNo, severity: 'error', message: 'SPAWN missing unit id', raw });
        continue;
      }
      const asset = parts[1]?.trim();
      if (!asset) {
        errors.push({ line: lineNo, severity: 'error', message: `SPAWN "${id}" missing asset name`, raw });
        continue;
      }
      const posTok = parts[2]?.trim() ?? '';
      const pos = parseVec3Token(posTok);
      if (!pos) {
        errors.push({
          line: lineNo,
          severity: 'error',
          message: `SPAWN "${id}" invalid position "${posTok}" (expected x,y,z)`,
          raw,
        });
        continue;
      }
      const teamRaw = (parts[3] ?? 'blue').trim().toLowerCase();
      let team: TacTeam = 'blue';
      if (teamRaw === 'blue' || teamRaw === 'red' || teamRaw === 'prop') {
        team = teamRaw;
      } else {
        warnings.push({
          line: lineNo,
          severity: 'warning',
          message: `SPAWN "${id}" unknown team "${parts[3]}", defaulting to blue`,
          raw,
        });
      }
      const dirTok = parts[4]?.trim() || (team === 'red' ? 'W' : 'E');
      const yawRad = parseDirectionToken(dirTok);
      if (yawRad === null) {
        errors.push({
          line: lineNo,
          severity: 'error',
          message: `SPAWN "${id}" invalid facing "${dirTok}" (expected N|S|E|W|deg)`,
          raw,
        });
        continue;
      }

      if (spawnMap[id]) {
        warnings.push({ line: lineNo, severity: 'warning', message: `Duplicate SPAWN id "${id}" overwrites previous`, raw });
      }
      const def: TacSpawnDef = {
        id,
        asset,
        pos,
        team,
        yawRad,
        maxHp: defaultAssetMaxHp(asset, team),
        radius: defaultAssetRadius(asset),
        line: lineNo,
      };
      const existingIdx = spawns.findIndex((s) => s.id === id);
      if (existingIdx >= 0) spawns[existingIdx] = def;
      else spawns.push(def);
      spawnMap[id] = def;
      continue;
    }

    // 3) Timestamped command or camera cue: @<t> ...
    if (head.startsWith('@')) {
      const headTokens = head.split(/\s+/).filter(Boolean);
      const tVal = parseTimestampToken(headTokens[0]);
      if (tVal === null) {
        errors.push({ line: lineNo, severity: 'error', message: `Invalid timestamp "${headTokens[0]}"`, raw });
        continue;
      }
      if (tVal > durationSec) {
        warnings.push({
          line: lineNo,
          severity: 'warning',
          message: `Timestamp @${tVal}s exceeds SCENE DURATION ${durationSec}s`,
          raw,
        });
      }

      const actorOrCam = headTokens[1]?.trim();
      if (!actorOrCam) {
        errors.push({ line: lineNo, severity: 'error', message: 'Missing actor or CAM after timestamp', raw });
        continue;
      }

      // 3a) @<t> CAM <PRESET> | <targetId or A->B> | gun=25|40|105 | fov=<deg>
      if (actorOrCam.toUpperCase() === 'CAM') {
        const presetRaw = (headTokens[2] ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
        if (!VALID_CAM_PRESETS.has(presetRaw as TacCameraPreset)) {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: `Unknown CAM preset "${headTokens[2] ?? ''}" (expected WIDE_LOW|OVER_SHOULDER|MUZZLE_CU|CHASE|IMPACT_SHAKE|FLYBY|TOPDOWN|FLIR)`,
            raw,
          });
          continue;
        }
        const preset = presetRaw as TacCameraPreset;
        let primaryId: string | undefined;
        let secondaryId: string | undefined;
        const optSegs: string[] = [];

        for (let p = 1; p < parts.length; p++) {
          const seg = parts[p];
          if (!seg) continue;
          if (seg.includes('=')) {
            optSegs.push(seg);
          } else if (!primaryId) {
            const arrowIdx = seg.indexOf('->');
            if (arrowIdx >= 0) {
              primaryId = seg.slice(0, arrowIdx).trim() || undefined;
              secondaryId = seg.slice(arrowIdx + 2).trim() || undefined;
            } else {
              primaryId = seg.trim();
            }
          } else {
            optSegs.push(seg);
          }
        }

        const opts = parseKeyValTokens(optSegs, lineNo, raw, warnings);
        cameras.push({
          id: `cam_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          preset,
          primaryId,
          secondaryId,
          fov: opts.fov ?? defaultCamFov(preset),
          gun: normalizeGunCaliber(opts.gun),
        });
        continue;
      }

      // 3a-ii) @<t> OVERLAY RADAR | ... OR @<t> OVERLAY LENS_SMEAR | dur=<sec>
      if (actorOrCam.toUpperCase() === 'OVERLAY') {
        const ovKind = (headTokens[2] ?? '').trim().toUpperCase();
        if (ovKind !== 'RADAR' && ovKind !== 'LENS_SMEAR') {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: `Unknown OVERLAY kind "${headTokens[2] ?? ''}" (expected RADAR|LENS_SMEAR)`,
            raw,
          });
          continue;
        }
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        overlays.push({
          id: `ov_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          kind: ovKind,
          title: opts.title ?? (ovKind === 'RADAR' ? 'GMTI RADAR' : 'LENS SMEAR'),
          blips: opts.blips ?? [],
          dur: opts.dur ?? (ovKind === 'RADAR' ? 4.5 : 3.4),
        });
        continue;
      }

      // 3a-ii-b) Shorthand @<t> LENS_SMEAR | dur=<sec>
      if (actorOrCam.toUpperCase() === 'LENS_SMEAR') {
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        overlays.push({
          id: `ov_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          kind: 'LENS_SMEAR',
          title: 'LENS SMEAR',
          blips: [],
          dur: opts.dur ?? 3.4,
        });
        continue;
      }

      // 3a-iii) @<t> CALLOUT <text> | unit=<id> | dur=<sec>
      if (actorOrCam.toUpperCase() === 'CALLOUT') {
        const text = headTokens.slice(2).join(' ').trim();
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        if (!text) {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: 'CALLOUT missing label text',
            raw,
          });
          continue;
        }
        const unitId = opts.unit ?? '';
        if (!unitId) {
          warnings.push({
            line: lineNo,
            severity: 'warning',
            message: 'CALLOUT missing unit=<id>',
            raw,
          });
        } else if (!spawnMap[unitId]) {
          warnings.push({
            line: lineNo,
            severity: 'warning',
            message: `CALLOUT unit "${unitId}" is not spawned`,
            raw,
          });
        }
        callouts.push({
          id: `call_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          text: text.toUpperCase(),
          unitId,
          dur: opts.dur ?? 3.0,
        });
        continue;
      }

      // 3a-iv) @<t> LOCK <targetId> | dur=<sec> (strictly opt-in; off by default)
      if (actorOrCam.toUpperCase() === 'LOCK') {
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        const targetId = (headTokens[2] ?? opts.unit ?? '').trim();
        if (!targetId) {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: 'LOCK missing target unit id',
            raw,
          });
          continue;
        }
        if (!spawnMap[targetId]) {
          warnings.push({
            line: lineNo,
            severity: 'warning',
            message: `LOCK target "${targetId}" is not spawned`,
            raw,
          });
        }
        locks.push({
          id: `lock_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          targetId,
          dur: opts.dur ?? 2.0,
        });
        continue;
      }

      // 3b) @<t> <actor> <COMMAND> [arg] | opts...
      const actorId = actorOrCam;
      const cmdRaw = (headTokens[2] ?? '').trim().toUpperCase();
      const cmdArg = headTokens.slice(3).join(' ').trim();

      if (!spawnMap[actorId]) {
        errors.push({
          line: lineNo,
          severity: 'error',
          message: `Unknown actor "${actorId}" (must be declared with SPAWN first)`,
          raw,
        });
        continue;
      }

      const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
      const baseOrder: TacOrder = {
        id: `ord_${seqCounter}`,
        seq: seqCounter++,
        line: lineNo,
        t: tVal,
        actorId,
        kind: 'HOLD',
        speed: opts.speed,
        damage: opts.damage,
        weapon: opts.weapon,
        gun: opts.gun,
        muzzleOffset: opts.muzzleOffset,
        muzzleSlot: opts.muzzleSlot,
        rollRad: opts.rollRad,
        recoil: opts.recoil,
        dur: opts.dur,
      };

      switch (cmdRaw) {
        case 'HOLD':
          baseOrder.kind = 'HOLD';
          orders.push(baseOrder);
          break;
        case 'MOVE':
        case 'FLY_TO': {
          const dest = parseVec3Token(cmdArg);
          if (!dest) {
            errors.push({
              line: lineNo,
              severity: 'error',
              message: `${cmdRaw} requires <x,y,z> target, got "${cmdArg}"`,
              raw,
            });
            break;
          }
          baseOrder.kind = cmdRaw;
          baseOrder.targetPos = dest;
          orders.push(baseOrder);
          break;
        }
        case 'AIM': {
          if (!cmdArg) {
            errors.push({ line: lineNo, severity: 'error', message: 'AIM missing <targetId>', raw });
            break;
          }
          if (!spawnMap[cmdArg]) {
            warnings.push({ line: lineNo, severity: 'warning', message: `AIM target "${cmdArg}" is not spawned`, raw });
          }
          baseOrder.kind = 'AIM';
          baseOrder.targetId = cmdArg;
          orders.push(baseOrder);
          break;
        }
        case 'TURN': {
          const dirYaw = parseDirectionToken(cmdArg);
          if (dirYaw === null) {
            errors.push({
              line: lineNo,
              severity: 'error',
              message: `TURN invalid direction "${cmdArg}" (expected N|S|E|W|deg)`,
              raw,
            });
            break;
          }
          baseOrder.kind = 'TURN';
          baseOrder.turnYawRad = dirYaw;
          orders.push(baseOrder);
          break;
        }
        case 'FIRE': {
          if (!cmdArg) {
            errors.push({ line: lineNo, severity: 'error', message: 'FIRE missing <targetId>', raw });
            break;
          }
          if (!spawnMap[cmdArg]) {
            errors.push({
              line: lineNo,
              severity: 'error',
              message: `FIRE target "${cmdArg}" does not exist`,
              raw,
            });
            break;
          }
          baseOrder.kind = 'FIRE';
          baseOrder.targetId = cmdArg;
          orders.push(baseOrder);
          break;
        }
        case 'EVADE': {
          baseOrder.kind = 'EVADE';
          baseOrder.fx = cmdArg || 'flare';
          orders.push(baseOrder);
          break;
        }
        case 'HIT': {
          baseOrder.kind = 'HIT';
          baseOrder.fx = cmdArg || 'shell';
          orders.push(baseOrder);
          break;
        }
        case 'EXPLODE': {
          const sc = cmdArg ? Number(cmdArg) : 1.0;
          if (!Number.isFinite(sc) || sc <= 0) {
            warnings.push({ line: lineNo, severity: 'warning', message: `Invalid EXPLODE scale "${cmdArg}", using 1.0`, raw });
          }
          baseOrder.kind = 'EXPLODE';
          baseOrder.scale = Number.isFinite(sc) && sc > 0 ? sc : 1.0;
          orders.push(baseOrder);
          break;
        }
        case 'FLARES': {
          baseOrder.kind = 'FLARES';
          baseOrder.fx = 'FLARES';
          orders.push(baseOrder);
          break;
        }
        case 'SEARCHLIGHTS': {
          baseOrder.kind = 'SEARCHLIGHTS';
          baseOrder.fx = 'SEARCHLIGHTS';
          orders.push(baseOrder);
          break;
        }
        case 'GUN_FLASH': {
          baseOrder.kind = 'GUN_FLASH';
          baseOrder.gun = normalizeGunCaliber(opts.gun ?? (cmdArg || '25'));
          orders.push(baseOrder);
          break;
        }
        default:
          errors.push({
            line: lineNo,
            severity: 'error',
            message: `Unknown command "${cmdRaw}" for actor "${actorId}"`,
            raw,
          });
      }
      continue;
    }

    errors.push({
      line: lineNo,
      severity: 'error',
      message: `Unrecognized directive "${head}" (expected SCENE, SPAWN, or @<t>)`,
      raw,
    });
  }

  // Sort orders, camera cues, overlays, callouts, and locks deterministically
  orders.sort((a, b) => a.t - b.t || a.seq - b.seq);
  cameras.sort((a, b) => a.t - b.t || a.seq - b.seq);
  overlays.sort((a, b) => a.t - b.t || a.seq - b.seq);
  callouts.sort((a, b) => a.t - b.t || a.seq - b.seq);
  locks.sort((a, b) => a.t - b.t || a.seq - b.seq);

  // Validate camera actor references cleanly after all SPAWNs parsed
  for (const cam of cameras) {
    if (cam.primaryId && !spawnMap[cam.primaryId]) {
      warnings.push({
        line: cam.line,
        severity: 'warning',
        message: `CAM target "${cam.primaryId}" is not spawned`,
        raw: `@${cam.t} CAM ${cam.preset} | ${cam.primaryId}`,
      });
    }
    if (cam.secondaryId && !spawnMap[cam.secondaryId]) {
      warnings.push({
        line: cam.line,
        severity: 'warning',
        message: `CAM secondary target "${cam.secondaryId}" is not spawned`,
        raw: `@${cam.t} CAM ${cam.preset} | ${cam.primaryId}->${cam.secondaryId}`,
      });
    }
  }

  // Synthesize default establishing camera if none provided
  if (cameras.length === 0) {
    const firstBlue = spawns.find((s) => s.team === 'blue') ?? spawns[0];
    const firstRed = spawns.find((s) => s.team === 'red');
    cameras.push({
      id: 'cam_default',
      seq: 0,
      line: 0,
      t: 0,
      preset: 'WIDE_LOW',
      primaryId: firstBlue?.id,
      secondaryId: firstRed?.id,
      fov: 46,
    });
  }

  // Build per-unit motion segments so exact positions & derived impacts are precomputed
  const posSegmentsByUnit = new Map<string, PosSegment[]>();
  const evadeByUnit = new Map<string, Array<{ tStart: number; fx: string }>>();
  for (const sp of spawns) {
    posSegmentsByUnit.set(sp.id, []);
    evadeByUnit.set(sp.id, []);
  }

  for (const ord of orders) {
    if (ord.kind === 'EVADE') {
      evadeByUnit.get(ord.actorId)?.push({ tStart: ord.t, fx: ord.fx ?? 'flare' });
    }
    if (ord.kind === 'MOVE' || ord.kind === 'FLY_TO') {
      const sp = spawnMap[ord.actorId];
      const segs = posSegmentsByUnit.get(ord.actorId)!;
      const evs = evadeByUnit.get(ord.actorId)!;
      // Truncate any overlapping earlier move segment cleanly at ord.t
      const curPos = sampleUnitPositionFromSegments(sp, segs, evs, terrain, ord.t);
      const prev = segs[segs.length - 1];
      if (prev && prev.tEnd > ord.t) {
        prev.tEnd = ord.t;
        prev.to = { ...curPos };
      }
      const dest = ord.targetPos!;
      const dx = dest.x - curPos.x;
      const dy = dest.y - curPos.y;
      const dz = dest.z - curPos.z;
      const dist = Math.hypot(dx, dy, dz);
      const spd = ord.speed ?? (ord.kind === 'FLY_TO' ? 11 : 4.5);
      const moveDur = Math.max(0.05, dist / Math.max(0.1, spd));
      const yawFacingMove = Math.hypot(dx, dz) > 0.05 ? Math.atan2(-dz, dx) : sp.yawRad;
      const airborne = ord.kind === 'FLY_TO' || isAirborneAssetName(sp.asset) || dest.y > 0.25 || curPos.y > 0.25;
      segs.push({
        tStart: ord.t,
        tEnd: ord.t + moveDur,
        from: curPos,
        to: dest,
        yawFacingMove,
        airborne,
        rollHint: ord.rollRad,
      });
    } else if (ord.kind === 'HOLD' || ord.kind === 'EXPLODE') {
      const sp = spawnMap[ord.actorId];
      const segs = posSegmentsByUnit.get(ord.actorId)!;
      const evs = evadeByUnit.get(ord.actorId)!;
      const prev = segs[segs.length - 1];
      if (prev && prev.tEnd > ord.t) {
        prev.to = sampleUnitPositionFromSegments(sp, segs, evs, terrain, ord.t);
        prev.tEnd = ord.t;
      }
    }
  }

  const getPosAt = (unitId: string, t: number): Vec3 => {
    const sp = spawnMap[unitId];
    if (!sp) return { x: 0, y: 0, z: 0 };
    return sampleUnitPositionFromSegments(
      sp,
      posSegmentsByUnit.get(unitId) ?? [],
      evadeByUnit.get(unitId) ?? [],
      terrain,
      t,
    );
  };

  // Compute exact yaw at tFire and derived impacts: tImpact = tFire + distance / speed
  const derivedImpacts: TacDerivedImpact[] = [];
  const damageEvents: TacDamageEvent[] = [];

  for (const ord of orders) {
    if (ord.kind === 'FIRE' && ord.targetId && spawnMap[ord.targetId]) {
      const att = spawnMap[ord.actorId];
      const tgt = spawnMap[ord.targetId];
      const tFire = ord.t;
      const attPos = getPosAt(att.id, tFire);

      // Attacker rotates toward target when firing
      const tgtPosInit = getPosAt(tgt.id, tFire);
      const dxInit = tgtPosInit.x - attPos.x;
      const dzInit = tgtPosInit.z - attPos.z;
      const fireYaw =
        Math.hypot(dxInit, dzInit) > 0.05 ? Math.atan2(-dzInit, dxInit) : att.yawRad;

      const gunCaliber = normalizeGunCaliber(ord.gun ?? (ord.weapon && /(25|40|105)/.test(ord.weapon) ? ord.weapon : undefined));
      const muzzleLocal =
        ord.muzzleOffset ??
        (gunCaliber && isAirborneAssetName(att.asset)
          ? resolveLeftGunMountLocal(gunCaliber)
          : resolveDefaultMuzzleLocal(att.asset));
      const cosY = Math.cos(fireYaw);
      const sinY = Math.sin(fireYaw);
      const launchPos: Vec3 = {
        x: attPos.x + muzzleLocal.x * cosY + muzzleLocal.z * sinY,
        y: attPos.y + muzzleLocal.y,
        z: attPos.z - muzzleLocal.x * sinY + muzzleLocal.z * cosY,
      };

      const speed = ord.speed ?? defaultWeaponSpeed(ord.weapon, att.asset);
      const damage = ord.damage ?? defaultWeaponDamage(ord.weapon, att.asset);
      const weapon = ord.weapon ?? (att.asset.toLowerCase().includes('s400') ? 'sam' : 'shell');
      const recoil = ord.recoil ?? (weapon === 'mg' || weapon === 'tracer' ? 0.12 : 0.35);

      const aimHeight = isAirborneAssetName(tgt.asset) ? 0 : 0.85;
      // 3-pass intercept convergence so moving targets are struck smoothly and tImpact = tFire + distance / speed holds identically
      let tEst = tFire;
      let impactPos: Vec3 = { x: tgtPosInit.x, y: tgtPosInit.y + aimHeight, z: tgtPosInit.z };
      let distance = Math.hypot(
        impactPos.x - launchPos.x,
        impactPos.y - launchPos.y,
        impactPos.z - launchPos.z,
      );
      for (let k = 0; k < 3; k++) {
        tEst = tFire + distance / Math.max(0.1, speed);
        const p = getPosAt(tgt.id, tEst);
        impactPos = { x: p.x, y: p.y + aimHeight, z: p.z };
        distance = Math.hypot(
          impactPos.x - launchPos.x,
          impactPos.y - launchPos.y,
          impactPos.z - launchPos.z,
        );
      }

      const tImpact = tFire + distance / Math.max(0.1, speed);
      const arcHeight = computeWeaponArcHeight(weapon, att.asset, distance);

      const weaponKind = classifyTacWeaponKind(weapon, att.asset);
      const coldLaunch = isColdLaunchWeapon(weapon, att.asset, weaponKind);
      const hitDir = normalizeVec3({
        x: impactPos.x - launchPos.x,
        y: impactPos.y - launchPos.y,
        z: impactPos.z - launchPos.z,
      });

      const derived: TacDerivedImpact = {
        id: `imp_${derivedImpacts.length + 1}`,
        fireOrderId: ord.id,
        attackerId: att.id,
        targetId: tgt.id,
        tFire,
        tImpact,
        distance,
        speed,
        damage,
        weapon,
        weaponKind,
        coldLaunch,
        gun: gunCaliber,
        launchPos,
        impactPos,
        arcHeight,
        recoil,
      };
      derivedImpacts.push(derived);

      damageEvents.push({
        id: `dmg_${derived.id}`,
        t: tImpact,
        actorId: tgt.id,
        attackerId: att.id,
        damage,
        kind: 'impact',
        pos: impactPos,
        hitDir,
        scale: damage >= 80 ? 1.35 : 0.95,
        durationSec: 4.2,
      });
    } else if (ord.kind === 'HIT') {
      const targetPos = getPosAt(ord.actorId, ord.t);
      const dmg = ord.damage ?? 25;
      const sp = spawnMap[ord.actorId];
      const fallbackDir = sp
        ? { x: -Math.cos(sp.yawRad), y: 0.15, z: Math.sin(sp.yawRad) }
        : { x: 1, y: 0, z: 0 };
      damageEvents.push({
        id: `dmg_${ord.id}`,
        t: ord.t,
        actorId: ord.actorId,
        damage: dmg,
        kind: 'hit',
        pos: { x: targetPos.x, y: targetPos.y + 0.8, z: targetPos.z },
        hitDir: normalizeVec3(fallbackDir),
        scale: dmg >= 60 ? 1.15 : 0.75,
        durationSec: 3.4,
        fx: ord.fx,
      });
    } else if (ord.kind === 'EXPLODE') {
      const targetPos = getPosAt(ord.actorId, ord.t);
      const sc = ord.scale ?? 1.0;
      const sp = spawnMap[ord.actorId];
      const fallbackDir = sp
        ? { x: Math.sin(sp.yawRad), y: 0.25, z: Math.cos(sp.yawRad) }
        : { x: 0, y: 1, z: 0 };
      damageEvents.push({
        id: `dmg_${ord.id}`,
        t: ord.t,
        actorId: ord.actorId,
        damage: ord.damage ?? spawnMap[ord.actorId].maxHp,
        kind: 'explode',
        pos: { x: targetPos.x, y: targetPos.y + 0.6, z: targetPos.z },
        hitDir: normalizeVec3(fallbackDir),
        scale: sc,
        durationSec: 4.6,
      });
    }
  }

  damageEvents.sort((a, b) => a.t - b.t);

  // Precompute deterministic destruction metadata & secondary ground crash impacts for airborne kills
  const unitDestructions: Record<string, TacUnitDestructionMeta> = {};
  const secondaryCrashEvents: TacDamageEvent[] = [];

  for (const sp of spawns) {
    let hp = sp.maxHp;
    let destroyedAt: number | null = null;
    for (const ev of damageEvents) {
      if (ev.actorId !== sp.id) continue;
      hp = Math.max(0, hp - ev.damage);
      if (destroyedAt === null && (hp <= 0 || ev.kind === 'explode')) {
        destroyedAt = ev.t;
        break;
      }
    }
    if (destroyedAt === null) continue;

    const destroyPos = getPosAt(sp.id, destroyedAt);
    const uOrders = orders.filter((o) => o.actorId === sp.id && o.t <= destroyedAt!);
    let destroyYawRad = sp.yawRad;
    let destroyRollRad = 0;
    let aimTargetId: string | undefined;

    const spAirborne = isAirborneAssetName(sp.asset);
    for (const ord of uOrders) {
      const dt = destroyedAt - ord.t;
      if (ord.kind === 'HOLD') {
        aimTargetId = undefined;
        destroyRollRad *= Math.max(0, 1 - dt / 0.3);
      } else if (ord.kind === 'TURN' && ord.turnYawRad !== undefined) {
        aimTargetId = undefined;
        destroyYawRad = lerpAngleRad(destroyYawRad, ord.turnYawRad, smooth01(dt / 0.35));
      } else if (ord.kind === 'MOVE' || ord.kind === 'FLY_TO') {
        aimTargetId = undefined;
        const fromP = getPosAt(sp.id, ord.t);
        const dest = ord.targetPos!;
        const dx = dest.x - fromP.x;
        const dz = dest.z - fromP.z;
        const moveDist = Math.hypot(dx, dest.y - fromP.y, dz);
        const spd = ord.speed ?? (ord.kind === 'FLY_TO' ? 11 : 4.5);
        const moveDur = Math.max(0.05, moveDist / Math.max(0.1, spd));
        if (Math.hypot(dx, dz) > 0.05) {
          destroyYawRad = Math.atan2(-dz, dx);
        }
        if (ord.kind === 'FLY_TO') {
          const flightU = Math.min(1, dt / moveDur);
          destroyRollRad = (ord.rollRad ?? -0.42) * Math.sin(flightU * Math.PI);
        }
      } else if (ord.kind === 'AIM' && ord.targetId) {
        if (!spAirborne) aimTargetId = ord.targetId;
      } else if (ord.kind === 'FIRE' && ord.targetId) {
        if (!spAirborne) aimTargetId = ord.targetId;
      } else if (ord.kind === 'EVADE' && dt <= 1.0) {
        const bank = ord.rollRad ?? 0.65;
        destroyRollRad = bank * Math.sin((dt / 1.0) * Math.PI * 2);
      }
    }

    if (!spAirborne && aimTargetId && spawnMap[aimTargetId]) {
      const tgtPos = getPosAt(aimTargetId, destroyedAt);
      const dx = tgtPos.x - destroyPos.x;
      const dz = tgtPos.z - destroyPos.z;
      if (Math.hypot(dx, dz) > 0.05) {
        destroyYawRad = Math.atan2(-dz, dx);
      }
    }

    const isAirCrash = destroyPos.y > 0.8;
    let driftVx = 0;
    let driftVz = 0;
    let crashGroundAt: number | null = null;
    let crashGroundPos: Vec3 | null = null;

    if (isAirCrash) {
      const driftSpeed = 3.2;
      driftVx = Math.cos(destroyYawRad) * driftSpeed;
      driftVz = -Math.sin(destroyYawRad) * driftSpeed;

      // Exact deterministic ballistic ground-intercept via bisection:
      // y(dt) = destroyPos.y - 0.5 * 9.8 * dt * dt <= sampleGroundHeight(terrain, x(dt), z(dt))
      const evalClearance = (dt: number): number => {
        const cx = destroyPos.x + driftVx * dt;
        const cz = destroyPos.z + driftVz * dt;
        const cy = destroyPos.y - 0.5 * 9.8 * dt * dt;
        return cy - sampleGroundHeight(terrain, cx, cz);
      };

      if (evalClearance(0) <= 0) {
        const gY = sampleGroundHeight(terrain, destroyPos.x, destroyPos.z);
        crashGroundAt = destroyedAt;
        crashGroundPos = { x: destroyPos.x, y: gY, z: destroyPos.z };
      } else {
        let lo = 0;
        let hi = Math.sqrt((2 * Math.max(1, destroyPos.y + 8)) / 9.8);
        while (evalClearance(hi) > 0 && hi < 20) hi *= 1.35;
        for (let iter = 0; iter < 28; iter++) {
          const mid = 0.5 * (lo + hi);
          if (evalClearance(mid) > 0) lo = mid;
          else hi = mid;
        }
        const dtImpact = hi;
        const gx = destroyPos.x + driftVx * dtImpact;
        const gz = destroyPos.z + driftVz * dtImpact;
        const gy = sampleGroundHeight(terrain, gx, gz);
        crashGroundAt = destroyedAt + dtImpact;
        crashGroundPos = { x: gx, y: gy, z: gz };
      }

      secondaryCrashEvents.push({
        id: `dmg_crash_${sp.id}`,
        t: crashGroundAt,
        actorId: sp.id,
        damage: 0,
        kind: 'explode',
        pos: { x: crashGroundPos.x, y: crashGroundPos.y + 0.35, z: crashGroundPos.z },
        hitDir: { x: 0, y: 1, z: 0 },
        scale: 1.55,
        durationSec: 4.8,
        fx: 'CRASH_IMPACT',
      });
    }

    unitDestructions[sp.id] = {
      destroyedAt,
      destroyPos,
      destroyYawRad,
      destroyRollRad,
      isAirCrash,
      driftVx,
      driftVz,
      crashGroundAt,
      crashGroundPos,
    };
  }

  if (secondaryCrashEvents.length > 0) {
    damageEvents.push(...secondaryCrashEvents);
    damageEvents.sort((a, b) => a.t - b.t);
  }

  return {
    sceneId,
    durationSec,
    mood,
    terrain,
    spawns,
    spawnMap,
    orders,
    cameras,
    overlays,
    callouts,
    locks,
    derivedImpacts,
    damageEvents,
    unitDestructions,
    errors,
    warnings,
  };
}

// ============================================================================
// Pure Deterministic Evaluator: evaluateTacAtTime(timeline, t)
// ============================================================================

export function evaluateTacAtTime(
  timeline: CompiledTacTimeline,
  rawT: number,
  aspect: number = 9 / 16,
): EvaluatedTacFrame {
  const t = Math.max(0, Math.min(timeline.durationSec, Number.isFinite(rawT) ? rawT : 0));

  // Pre-build per-unit kinematics segments cleanly
  const segsByUnit = new Map<string, PosSegment[]>();
  const evadesByUnit = new Map<string, Array<{ tStart: number; fx: string }>>();
  const ordersByUnit = new Map<string, TacOrder[]>();

  for (const sp of timeline.spawns) {
    segsByUnit.set(sp.id, []);
    evadesByUnit.set(sp.id, []);
    ordersByUnit.set(sp.id, []);
  }

  for (const ord of timeline.orders) {
    ordersByUnit.get(ord.actorId)?.push(ord);
    if (ord.kind === 'EVADE') {
      evadesByUnit.get(ord.actorId)?.push({ tStart: ord.t, fx: ord.fx ?? 'flare' });
    }
    if (ord.kind === 'MOVE' || ord.kind === 'FLY_TO') {
      const sp = timeline.spawnMap[ord.actorId];
      const segs = segsByUnit.get(ord.actorId)!;
      const evs = evadesByUnit.get(ord.actorId)!;
      const curPos = sampleUnitPositionFromSegments(sp, segs, evs, timeline.terrain, ord.t);
      const prev = segs[segs.length - 1];
      if (prev && prev.tEnd > ord.t) {
        prev.tEnd = ord.t;
        prev.to = { ...curPos };
      }
      const dest = ord.targetPos!;
      const dx = dest.x - curPos.x;
      const dy = dest.y - curPos.y;
      const dz = dest.z - curPos.z;
      const dist = Math.hypot(dx, dy, dz);
      const spd = ord.speed ?? (ord.kind === 'FLY_TO' ? 11 : 4.5);
      const moveDur = Math.max(0.05, dist / Math.max(0.1, spd));
      const yawFacingMove = Math.hypot(dx, dz) > 0.05 ? Math.atan2(-dz, dx) : sp.yawRad;
      const airborne = ord.kind === 'FLY_TO' || isAirborneAssetName(sp.asset) || dest.y > 0.25 || curPos.y > 0.25;
      segs.push({
        tStart: ord.t,
        tEnd: ord.t + moveDur,
        from: curPos,
        to: dest,
        yawFacingMove,
        airborne,
        rollHint: ord.rollRad,
      });
    } else if (ord.kind === 'HOLD' || ord.kind === 'EXPLODE') {
      const sp = timeline.spawnMap[ord.actorId];
      const segs = segsByUnit.get(ord.actorId)!;
      const evs = evadesByUnit.get(ord.actorId)!;
      const prev = segs[segs.length - 1];
      if (prev && prev.tEnd > ord.t) {
        prev.to = sampleUnitPositionFromSegments(sp, segs, evs, timeline.terrain, ord.t);
        prev.tEnd = ord.t;
      }
    }
  }

  const posCache = new Map<string, Vec3>();
  const getPos = (id: string, evalT: number): Vec3 => {
    if (evalT === t && posCache.has(id)) return posCache.get(id)!;
    const sp = timeline.spawnMap[id];
    if (!sp) return { x: 0, y: 0, z: 0 };
    const p = sampleUnitPositionFromSegments(
      sp,
      segsByUnit.get(id) ?? [],
      evadesByUnit.get(id) ?? [],
      timeline.terrain,
      evalT,
    );
    if (evalT === t) posCache.set(id, p);
    return p;
  };

  const units: Record<string, EvaluatedTacUnit> = {};
  const unitList: EvaluatedTacUnit[] = [];

  const debrisPieces: EvaluatedTacDebris[] = [];

  for (let unitIdx = 0; unitIdx < timeline.spawns.length; unitIdx++) {
    const sp = timeline.spawns[unitIdx];
    const pos = getPos(sp.id, t);
    const uOrders = ordersByUnit.get(sp.id) ?? [];
    const spAirborne = isAirborneAssetName(sp.asset);
    const spBoat = isBoatAssetName(sp.asset);

    // Resolve yaw & roll purely up to time t
    let yawRad = sp.yawRad;
    let rollRad = 0;
    let pitchRad = 0;
    let activeOrder: TacOrderKind = 'HOLD';
    let evading = false;
    let evadeFx: string | undefined;
    let aimTargetId: string | undefined;

    for (let i = 0; i < uOrders.length; i++) {
      const ord = uOrders[i];
      if (ord.t > t) break;
      const dt = t - ord.t;
      activeOrder = ord.kind;

      if (ord.kind === 'HOLD') {
        aimTargetId = undefined;
        rollRad = rollRad * Math.max(0, 1 - dt / 0.3);
      } else if (ord.kind === 'TURN' && ord.turnYawRad !== undefined) {
        aimTargetId = undefined;
        yawRad = lerpAngleRad(yawRad, ord.turnYawRad, smooth01(dt / 0.35));
      } else if (ord.kind === 'MOVE' || ord.kind === 'FLY_TO') {
        aimTargetId = undefined;
        const fromP = getPos(sp.id, ord.t);
        const dest = ord.targetPos!;
        const dx = dest.x - fromP.x;
        const dz = dest.z - fromP.z;
        const moveDist = Math.hypot(dx, dest.y - fromP.y, dz);
        const spd = ord.speed ?? (ord.kind === 'FLY_TO' ? 11 : 4.5);
        const moveDur = Math.max(0.05, moveDist / Math.max(0.1, spd));
        if (Math.hypot(dx, dz) > 0.05) {
          // Strict forward orientation from velocity/order vector (never rotate backwards)
          yawRad = Math.atan2(-dz, dx);
        }
        if (ord.kind === 'FLY_TO') {
          const flightU = Math.min(1, dt / moveDur);
          const bankEnv = Math.sin(flightU * Math.PI);
          rollRad = (ord.rollRad ?? -0.42) * bankEnv;
          pitchRad = -((dest.y - fromP.y) / Math.max(2, moveDist)) * 0.45 * bankEnv;
        } else {
          // Subtle suspension nose-lift on ground acceleration / brake
          if (dt < 0.25) pitchRad = -0.03 * (1 - dt / 0.25);
          else if (dt > moveDur - 0.25 && dt <= moveDur) pitchRad = 0.035 * Math.sin(((dt - (moveDur - 0.25)) / 0.25) * Math.PI);
        }
      } else if (ord.kind === 'AIM' && ord.targetId) {
        if (!spAirborne) aimTargetId = ord.targetId;
      } else if (ord.kind === 'FIRE' && ord.targetId) {
        if (!spAirborne) aimTargetId = ord.targetId;
        if (ord.rollRad !== undefined && dt <= 0.6) {
          rollRad = ord.rollRad * Math.sin((dt / 0.6) * Math.PI);
        }
      } else if (ord.kind === 'EVADE') {
        if (dt <= 1.0) {
          evading = true;
          evadeFx = ord.fx ?? 'flare';
          const u = dt / 1.0;
          const bank = ord.rollRad ?? 0.65;
          rollRad = bank * Math.sin(u * Math.PI * 2);
        }
      }
    }

    // For airborne units, lock yaw strictly to live velocity vector (dx, dz) so jets never fly backward
    if (spAirborne && t > 0.01) {
      const vDt = 0.04;
      const pNext = getPos(sp.id, Math.min(timeline.durationSec, t + vDt));
      const pPrev = getPos(sp.id, Math.max(0, t - vDt));
      const vx = pNext.x - pPrev.x;
      const vz = pNext.z - pPrev.z;
      if (Math.hypot(vx, vz) > 0.02) {
        yawRad = Math.atan2(-vz, vx);
      }
    }

    // Ground/naval units smoothly point toward AIM/FIRE targets (airborne jets keep flight heading)
    if (!spAirborne && aimTargetId && timeline.spawnMap[aimTargetId]) {
      const aimOrder = [...uOrders]
        .reverse()
        .find((o) => o.t <= t && (o.kind === 'AIM' || o.kind === 'FIRE') && o.targetId === aimTargetId);
      const tgtPos = getPos(aimTargetId, t);
      const dx = tgtPos.x - pos.x;
      const dz = tgtPos.z - pos.z;
      if (Math.hypot(dx, dz) > 0.05) {
        const targetYaw = Math.atan2(-dz, dx);
        const aimDt = aimOrder ? t - aimOrder.t : 1;
        yawRad = lerpAngleRad(yawRad, targetYaw, aimOrder?.kind === 'FIRE' ? 1 : smooth01(aimDt / 0.3));
      }
    }

    // Recoil pulse from FIRE orders
    let recoilPulse = 0;
    for (const imp of timeline.derivedImpacts) {
      if (imp.attackerId !== sp.id) continue;
      const dt = t - imp.tFire;
      if (dt >= 0 && dt <= 0.45) {
        const pulse = imp.recoil * Math.pow(1 - dt / 0.45, 2.0);
        if (pulse > recoilPulse) recoilPulse = pulse;
      }
    }

    // HP, alive, destroyedAt, lastHitAt, lastHitDir, broken wing/tail, hitFlash
    let hp = sp.maxHp;
    let alive = true;
    let deadAtSec: number | null = null;
    let hitFlash = 0;
    let lastHitAt: number | null = null;
    let lastHitDir: Vec3 | null = null;
    let lastHitDamage = 0;
    let wingBroken = false;
    let brokenPart: 'wing' | 'tail' | null = null;
    let brokenAt: number | null = null;
    let brokenPos: Vec3 | null = null;
    let brokenDir: Vec3 | null = null;

    for (const ev of timeline.damageEvents) {
      if (ev.actorId !== sp.id || ev.t > t) continue;
      const isSecondaryCrash = ev.fx === 'CRASH_IMPACT';
      if (!isSecondaryCrash) {
        lastHitAt = ev.t;
        lastHitDir = ev.hitDir;
        lastHitDamage = ev.damage;
      }
      hp = Math.max(0, hp - ev.damage);
      if (alive && (hp <= 0 || ev.kind === 'explode')) {
        alive = false;
        deadAtSec = ev.t;
      }
      if (
        spAirborne &&
        !isSecondaryCrash &&
        !wingBroken &&
        (ev.damage >= 45 || hp <= 0 || ev.kind === 'explode')
      ) {
        wingBroken = true;
        brokenPart = unitIdx % 2 === 0 ? 'wing' : 'tail';
        brokenAt = ev.t;
        brokenPos = { ...ev.pos };
        brokenDir = { ...ev.hitDir };
      }
      const dtHit = t - ev.t;
      if (dtHit >= 0 && dtHit <= 0.4) {
        hitFlash = Math.max(hitFlash, 1 - dtHit / 0.4);
      }
    }

    const dMeta = timeline.unitDestructions[sp.id];
    const isDestroyedNow = !alive && dMeta !== undefined && t >= dMeta.destroyedAt;
    const destroyedAt = isDestroyedNow ? dMeta.destroyedAt : null;
    const destroyPos = isDestroyedNow ? dMeta.destroyPos : null;
    let isAirCrash = false;
    let crashGrounded = false;
    let crashGroundAt: number | null = null;
    let crashGroundPos: Vec3 | null = null;
    let crashVx = 0;
    let crashVz = 0;
    let crashDt = 0;
    let finalPos: Vec3 = { ...pos };
    let listRollRad = 0;
    let sinkOffset = 0;

    // Emit tumbling spinning wing/tail debris piece whenever an aircraft takes a heavy hit or kill
    if (wingBroken && brokenAt !== null && brokenPos !== null && brokenDir !== null && brokenPart !== null) {
      const dtB = Math.max(0, t - brokenAt);
      const ejectSide = sp.team === 'red' ? 1 : -1;
      const rightX = Math.sin(yawRad);
      const rightZ = Math.cos(yawRad);
      const exVx = brokenDir.x * 2.8 + rightX * ejectSide * 3.4;
      const exVz = brokenDir.z * 2.8 + rightZ * ejectSide * 3.4;
      const exVy = 2.6;
      const dx = brokenPos.x + exVx * dtB;
      const dz = brokenPos.z + exVz * dtB;
      const gY = sampleGroundHeight(timeline.terrain, dx, dz);
      const rawY = brokenPos.y + exVy * dtB - 0.5 * 9.8 * dtB * dtB;
      const grounded = rawY <= gY + 0.14;
      debrisPieces.push({
        id: `debris_${sp.id}_${brokenPart}`,
        unitId: sp.id,
        part: brokenPart,
        pos: { x: dx, y: grounded ? gY + 0.14 : rawY, z: dz },
        rot: grounded
          ? { x: 0.22, y: dtB > 0 ? Math.atan2(-exVz, exVx) : 0, z: 0.35 }
          : { x: dtB * 5.2, y: dtB * 3.8, z: dtB * 6.4 },
        age: dtB,
        grounded,
      });
    }

    if (isDestroyedNow && dMeta.isAirCrash && dMeta.crashGroundAt !== null && dMeta.crashGroundPos !== null) {
      isAirCrash = true;
      crashGroundAt = dMeta.crashGroundAt;
      crashGroundPos = dMeta.crashGroundPos;
      crashVx = dMeta.driftVx;
      crashVz = dMeta.driftVz;
      const dtRaw = Math.max(0, t - dMeta.destroyedAt);
      const dtMax = Math.max(0, dMeta.crashGroundAt - dMeta.destroyedAt);
      if (t < dMeta.crashGroundAt - 1e-6) {
        // Ballistic crash curve with forward drift, nose-down pitch, and rolling spin
        crashDt = dtRaw;
        const cx = dMeta.destroyPos.x + crashVx * dtRaw;
        const cz = dMeta.destroyPos.z + crashVz * dtRaw;
        const groundY = sampleGroundHeight(timeline.terrain, cx, cz);
        const cy = Math.max(groundY, dMeta.destroyPos.y - 0.5 * 9.8 * dtRaw * dtRaw);
        finalPos = { x: cx, y: cy, z: cz };
        yawRad = dMeta.destroyYawRad;
        pitchRad = -Math.min(1.1, dtRaw * 1.4);
        rollRad = dMeta.destroyRollRad + dtRaw * 4.2;
        if (cy <= groundY + 1e-4) {
          crashGrounded = true;
          finalPos.y = groundY;
        }
      } else {
        // Clamped permanently to ground as darkened wreckage
        crashGrounded = true;
        crashDt = dtMax;
        finalPos = {
          x: dMeta.crashGroundPos.x,
          y: sampleGroundHeight(timeline.terrain, dMeta.crashGroundPos.x, dMeta.crashGroundPos.z),
          z: dMeta.crashGroundPos.z,
        };
        yawRad = dMeta.destroyYawRad;
        pitchRad = -0.22;
        rollRad = sp.team === 'red' ? 0.34 : -0.32;
      }
    } else if (spBoat) {
      // Boats/ships list sideways when hit and progressively sink when destroyed
      const dmgFrac = Math.max(0, 1 - hp / Math.max(1, sp.maxHp));
      const side = sp.team === 'red' ? 1 : -1;
      listRollRad = side * dmgFrac * 0.28;
      if (lastHitAt !== null) {
        const dtHit = t - lastHitAt;
        if (dtHit >= 0 && dtHit <= 0.9) {
          const u = dtHit / 0.9;
          listRollRad += side * Math.sin(u * Math.PI * 2.5) * (1 - u) * 0.14;
        }
      }
      if (!alive && deadAtSec !== null) {
        const dtDead = Math.max(0, t - deadAtSec);
        sinkOffset = Math.min(2.8, dtDead * 0.55);
        listRollRad += side * Math.min(0.45, dtDead * 0.18);
        pitchRad = -Math.min(0.22, dtDead * 0.08);
        finalPos.y -= sinkOffset;
      }
      rollRad += listRollRad;
    } else if (!alive) {
      // Permanent deterministic wreck tilt + residual knockback for ground units
      rollRad = sp.team === 'red' ? 0.16 : -0.14;
      pitchRad = -0.09;
      if (lastHitDir && lastHitAt !== null) {
        const dtHit = Math.max(0, t - lastHitAt);
        const slide = 0.55 * Math.min(1, dtHit / 0.35);
        finalPos.x += lastHitDir.x * slide;
        finalPos.z += lastHitDir.z * slide;
        finalPos.y = sampleGroundHeight(timeline.terrain, finalPos.x, finalPos.z);
      }
    } else if (lastHitAt !== null && lastHitDir !== null) {
      const dtHit = t - lastHitAt;
      if (dtHit >= 0 && dtHit <= 0.6) {
        const u = dtHit / 0.6;
        const decay = (1 - u) * (1 - u);
        const strength = Math.min(1.5, Math.max(0.45, lastHitDamage / 45));
        if (spAirborne) {
          // Lateral jolt sideways along lastHitDir for heavy airborne hits
          const jolt = Math.sin(u * Math.PI) * (1 - u * 0.5) * 0.72 * strength;
          finalPos.x += lastHitDir.x * jolt;
          finalPos.z += lastHitDir.z * jolt;
          rollRad += Math.sin(u * Math.PI * 2) * (1 - u) * 0.42 * strength;
        } else {
          // Sharp ground vehicle knockback slide + chassis pitch rock + turret jolt decaying over 0.6s
          const slide = Math.sin(Math.min(1, u * 1.4) * Math.PI * 0.5) * decay * 0.7 * strength;
          finalPos.x += lastHitDir.x * slide;
          finalPos.z += lastHitDir.z * slide;
          finalPos.y = sampleGroundHeight(timeline.terrain, finalPos.x, finalPos.z);
          pitchRad += Math.sin(u * Math.PI * 3) * (1 - u) * 0.14 * strength;
          rollRad += Math.sin(u * Math.PI * 2.5) * (1 - u) * 0.12 * strength;
        }
      }
    }

    const damaged = (hp > 0 && hp < 60) || wingBroken || (!alive && spBoat);

    const evalUnit: EvaluatedTacUnit = {
      id: sp.id,
      asset: sp.asset,
      team: sp.team,
      pos: finalPos,
      yawRad,
      pitchRad,
      rollRad,
      hp,
      maxHp: sp.maxHp,
      alive,
      damaged,
      deadAtSec: destroyedAt ?? deadAtSec,
      destroyedAt,
      destroyPos,
      lastHitAt,
      lastHitDir,
      wingBroken,
      brokenPart,
      brokenAt,
      brokenPos,
      brokenDir,
      isBoat: spBoat,
      listRollRad,
      sinkOffset,
      isAirCrash,
      crashGrounded,
      crashGroundAt,
      crashGroundPos,
      crashVx,
      crashVz,
      crashDt,
      recoilPulse,
      hitFlash,
      evading,
      evadeFx,
      activeOrder,
    };
    units[sp.id] = evalUnit;
    unitList.push(evalUnit);
  }

  // Active projectiles cleanly derived from tFire -> tImpact = tFire + distance / speed
  const projectiles: EvaluatedTacProjectile[] = [];
  const muzzleFlashes: EvaluatedTacMuzzleFlash[] = [];
  const muzzleShockRings: EvaluatedTacMuzzleShockRing[] = [];

  for (const imp of timeline.derivedImpacts) {
    const att = units[imp.attackerId];
    const team: TacTeam = att?.team ?? 'blue';

    const fireAge = t - imp.tFire;
    if (fireAge >= 0 && fireAge <= TAC_MUZZLE_FLASH_WINDOW_SEC) {
      const u = Math.max(0, Math.min(1, fireAge / TAC_MUZZLE_FLASH_WINDOW_SEC));
      const pulse = Math.max(0, 1 - u);
      const dirVec = normalizeVec3({
        x: imp.impactPos.x - imp.launchPos.x,
        y: imp.impactPos.y - imp.launchPos.y,
        z: imp.impactPos.z - imp.launchPos.z,
      });
      muzzleFlashes.push({
        id: `muz_${imp.id}`,
        attackerId: imp.attackerId,
        pos: imp.launchPos,
        dir: dirVec,
        age: fireAge,
        scale:
          imp.gun === '105MM'
            ? 1.4
            : imp.gun === '40MM'
              ? 1.05
              : imp.gun === '25MM'
                ? 0.72
                : imp.weapon === 'mg' || imp.weapon === 'tracer'
                  ? 0.55
                  : 0.95,
        pulseScale: pulse,
        opacity: pulse,
        visible: pulse > 0,
        team,
        gunCaliber: imp.gun,
      });
    }

    // Brief tank barrel muzzle shock ring for apfsds / shell (0..0.18s)
    if (
      (imp.weaponKind === 'apfsds' || imp.weaponKind === 'shell') &&
      fireAge >= 0 &&
      fireAge <= 0.18
    ) {
      const dirVec = normalizeVec3({
        x: imp.impactPos.x - imp.launchPos.x,
        y: imp.impactPos.y - imp.launchPos.y,
        z: imp.impactPos.z - imp.launchPos.z,
      });
      muzzleShockRings.push({
        id: `msr_${imp.id}`,
        attackerId: imp.attackerId,
        pos: imp.launchPos,
        dir: dirVec,
        age: fireAge,
        durationSec: 0.18,
        scale: imp.weaponKind === 'apfsds' ? 1.15 : 0.95,
      });
    }

    if (t >= imp.tFire && t <= imp.tImpact) {
      const flightDur = Math.max(1e-4, imp.tImpact - imp.tFire);
      const u = Math.max(0, Math.min(1, fireAge / flightDur));
      const p0 = imp.launchPos;
      const p1 = imp.impactPos;

      let pos: Vec3;
      let vx = 0;
      let vy = 0;
      let vz = 0;
      let launchPhase: 'cold' | 'boost' | 'cruise' = 'cruise';
      let boosterLit = imp.weaponKind === 's24' || imp.weaponKind === 'sam';

      if (imp.coldLaunch) {
        const coldDur = Math.min(0.35, flightDur * 0.42);
        const popHeight = 3.2;
        const apex: Vec3 = { x: p0.x, y: p0.y + popHeight, z: p0.z };
        if (fireAge <= coldDur) {
          // Cold-launch vertical pop before booster ignition
          launchPhase = 'cold';
          boosterLit = false;
          const pu = Math.max(0, Math.min(1, fireAge / Math.max(1e-4, coldDur)));
          const rise = 1 - (1 - pu) * (1 - pu);
          const tip = pu > 0.65 ? smooth01((pu - 0.65) / 0.35) * 0.25 : 0;
          pos = {
            x: p0.x + (p1.x - p0.x) * tip * 0.08,
            y: p0.y + popHeight * rise,
            z: p0.z + (p1.z - p0.z) * tip * 0.08,
          };
          vx = (p1.x - p0.x) * tip * 0.5;
          vy = Math.max(1.2, (popHeight * 2 * (1 - pu)) / Math.max(0.05, coldDur));
          vz = (p1.z - p0.z) * tip * 0.5;
        } else {
          // Pitch over & ignite booster curving smoothly to target
          const bu = Math.max(0, Math.min(1, (fireAge - coldDur) / Math.max(1e-4, flightDur - coldDur)));
          launchPhase = bu < 0.45 ? 'boost' : 'cruise';
          boosterLit = true;
          const c1: Vec3 = {
            x: apex.x + (p1.x - apex.x) * 0.28,
            y: apex.y + Math.max(1.8, (p1.y - apex.y) * 0.65),
            z: apex.z + (p1.z - apex.z) * 0.28,
          };
          const omt = 1 - bu;
          pos = {
            x: omt * omt * apex.x + 2 * omt * bu * c1.x + bu * bu * p1.x,
            y: omt * omt * apex.y + 2 * omt * bu * c1.y + bu * bu * p1.y,
            z: omt * omt * apex.z + 2 * omt * bu * c1.z + bu * bu * p1.z,
          };
          const boostDur = Math.max(1e-4, flightDur - coldDur);
          vx = (2 * omt * (c1.x - apex.x) + 2 * bu * (p1.x - c1.x)) / boostDur;
          vy = (2 * omt * (c1.y - apex.y) + 2 * bu * (p1.y - c1.y)) / boostDur;
          vz = (2 * omt * (c1.z - apex.z) + 2 * bu * (p1.z - c1.z)) / boostDur;
        }
      } else {
        const arc = imp.arcHeight * 4 * u * (1 - u);
        pos = {
          x: p0.x + (p1.x - p0.x) * u,
          y: p0.y + (p1.y - p0.y) * u + arc,
          z: p0.z + (p1.z - p0.z) * u,
        };
        const dArcDt = (imp.arcHeight * 4 * (1 - 2 * u)) / flightDur;
        vx = (p1.x - p0.x) / flightDur;
        vy = (p1.y - p0.y) / flightDur + dArcDt;
        vz = (p1.z - p0.z) / flightDur;
        if (boosterLit && u < 0.35) launchPhase = 'boost';
      }

      const vLen = Math.max(1e-4, Math.hypot(vx, vy, vz));
      projectiles.push({
        id: imp.id,
        attackerId: imp.attackerId,
        targetId: imp.targetId,
        weapon: imp.weapon,
        weaponKind: imp.weaponKind,
        coldLaunch: imp.coldLaunch,
        launchPhase,
        boosterLit,
        fireAge,
        team,
        pos,
        vel: { x: vx, y: vy, z: vz },
        dir: { x: vx / vLen, y: vy / vLen, z: vz / vLen },
        progress: u,
        tFire: imp.tFire,
        tImpact: imp.tImpact,
        launchPos: imp.launchPos,
        impactPos: imp.impactPos,
      });
    }
  }

  // Active explosions (lingering 3-5s fade)
  const explosions: EvaluatedTacExplosion[] = [];
  for (const ev of timeline.damageEvents) {
    const age = t - ev.t;
    if (age >= 0 && age <= ev.durationSec) {
      const sp = timeline.spawnMap[ev.actorId];
      explosions.push({
        id: ev.id,
        actorId: ev.actorId,
        pos: ev.pos,
        age,
        durationSec: ev.durationSec,
        scale: ev.scale,
        kind: ev.kind,
        team: sp?.team ?? 'red',
        fx: ev.fx,
      });
    }
  }

  // Active flare bursts during EVADE
  const flareBursts: EvaluatedTacFlareBurst[] = [];
  const flareRibbons: EvaluatedTacFlareRibbon[] = [];
  const searchlights: EvaluatedTacSearchlight[] = [];
  for (const ord of timeline.orders) {
    if (ord.kind === 'EVADE') {
      const age = t - ord.t;
      if (age >= 0 && age <= 1.25) {
        const u = units[ord.actorId];
        if (u) {
          flareBursts.push({
            id: `flare_${ord.id}`,
            actorId: ord.actorId,
            pos: { ...u.pos },
            age,
            fx: ord.fx ?? 'flare',
          });
        }
      }
    } else if (ord.kind === 'FLARES') {
      const dur = ord.dur ?? 2.6;
      const age = t - ord.t;
      if (age >= 0 && age <= dur) {
        const u = units[ord.actorId];
        if (u) {
          flareRibbons.push({
            id: `fr_${ord.id}`,
            actorId: ord.actorId,
            pos: { ...u.pos },
            yawRad: u.yawRad,
            rollRad: u.rollRad,
            age,
            durationSec: dur,
          });
        }
      }
    } else if (ord.kind === 'SEARCHLIGHTS') {
      const dur = ord.dur ?? 4.5;
      const age = t - ord.t;
      if (age >= 0 && age <= dur) {
        const u = units[ord.actorId];
        if (u) {
          searchlights.push({
            id: `sl_${ord.id}`,
            actorId: ord.actorId,
            targetPos: { ...u.pos },
            age,
            durationSec: dur,
          });
        }
      }
    } else if (ord.kind === 'GUN_FLASH') {
      const age = t - ord.t;
      if (age >= 0 && age <= TAC_MUZZLE_FLASH_WINDOW_SEC) {
        const u = Math.max(0, Math.min(1, age / TAC_MUZZLE_FLASH_WINDOW_SEC));
        const pulse = Math.max(0, 1 - u);
        const unit = units[ord.actorId];
        if (unit) {
          const cal = normalizeGunCaliber(ord.gun) ?? '25MM';
          const localMount = resolveLeftGunMountLocal(cal);
          const cosY = Math.cos(unit.yawRad);
          const sinY = Math.sin(unit.yawRad);
          const posWorld: Vec3 = {
            x: unit.pos.x + localMount.x * cosY + localMount.z * sinY,
            y: unit.pos.y + localMount.y,
            z: unit.pos.z - localMount.x * sinY + localMount.z * cosY,
          };
          const dirWorld: Vec3 = {
            x: -sinY * 0.9,
            y: -0.43,
            z: -cosY * 0.9,
          };
          const len = Math.max(1e-4, Math.hypot(dirWorld.x, dirWorld.y, dirWorld.z));
          muzzleFlashes.push({
            id: `gf_${ord.id}`,
            attackerId: ord.actorId,
            pos: posWorld,
            dir: { x: dirWorld.x / len, y: dirWorld.y / len, z: dirWorld.z / len },
            age,
            scale: cal === '105MM' ? 1.4 : cal === '40MM' ? 1.05 : 0.72,
            pulseScale: pulse,
            opacity: pulse,
            visible: pulse > 0,
            team: unit.team,
            gunCaliber: cal,
          });
        }
      }
    }
  }

  // Active SPLASH water plumes from HIT SPLASH events
  const splashes: EvaluatedTacSplash[] = [];
  for (const ev of timeline.damageEvents) {
    if (ev.fx?.toUpperCase() !== 'SPLASH') continue;
    const dur = 2.4;
    const age = t - ev.t;
    if (age >= 0 && age <= dur) {
      splashes.push({
        id: `sp_${ev.id}`,
        actorId: ev.actorId,
        pos: { x: ev.pos.x, y: 0, z: ev.pos.z },
        age,
        durationSec: dur,
        scale: Math.max(0.85, ev.scale),
      });
    }
  }

  // 1) Major impact ground shockwave rings (damage >= 60 or EXPLODE) fading over 0.45s
  const shockwaves: EvaluatedTacShockwave[] = [];
  for (const ev of timeline.damageEvents) {
    if (ev.fx?.toUpperCase() === 'SPLASH') continue;
    const isMajor = ev.damage >= 60 || ev.kind === 'explode' || ev.fx === 'CRASH_IMPACT';
    if (!isMajor) continue;
    const age = t - ev.t;
    if (age >= 0 && age <= TAC_MAJOR_SHOCKWAVE_DUR_SEC) {
      const gY = sampleGroundHeight(timeline.terrain, ev.pos.x, ev.pos.z);
      shockwaves.push({
        id: `sw_${ev.id}`,
        actorId: ev.actorId,
        pos: { x: ev.pos.x, y: gY, z: ev.pos.z },
        age,
        durationSec: TAC_MAJOR_SHOCKWAVE_DUR_SEC,
        scale: Math.max(0.9, ev.scale),
      });
    }
  }

  // 3) Persistent scorch craters left on terrain for the rest of the timeline after ground impacts / crashes
  const scorchMarks: EvaluatedTacScorch[] = [];
  for (const ev of timeline.damageEvents) {
    if (ev.fx?.toUpperCase() === 'SPLASH') continue;
    if (t < ev.t) continue;
    const gY = sampleGroundHeight(timeline.terrain, ev.pos.x, ev.pos.z);
    const isGroundHit = ev.fx === 'CRASH_IMPACT' || ev.pos.y <= gY + 2.4;
    if (!isGroundHit) continue;
    scorchMarks.push({
      id: `sc_${ev.id}`,
      pos: { x: ev.pos.x, y: gY, z: ev.pos.z },
      scale: ev.fx === 'CRASH_IMPACT' ? 1.75 : Math.max(0.85, ev.scale * 1.15),
      age: t - ev.t,
    });
  }

  // 2) Motion dust behind moving ground units (terrain-matched color) & faint wingtip contrails behind flying jets
  const dustColorHex =
    timeline.terrain === 'desert_dunes'
      ? 0xd2b48c
      : timeline.terrain === 'snow_ridges'
        ? 0xf1f5f9
        : timeline.terrain === 'muddy_plains'
          ? 0x7c5c3e
          : timeline.terrain === 'runway_tarmac'
            ? 0x94a3b8
            : 0xb8a388;

  const dustPuffs: EvaluatedTacDustPuff[] = [];
  const contrails: EvaluatedTacContrail[] = [];

  for (const sp of timeline.spawns) {
    const u = units[sp.id];
    if (!u || !u.alive) continue;
    const dMeta = timeline.unitDestructions[sp.id];
    if (dMeta && t >= dMeta.destroyedAt) continue;

    const airborne = isAirborneAssetName(sp.asset) || u.pos.y > 1.2;
    const probeDt = 0.05;
    const tPrev = Math.max(0, t - probeDt);
    const pNow = getPos(sp.id, t);
    const pPrev = getPos(sp.id, tPrev);
    const effDt = Math.max(1e-4, t - tPrev);
    const instSpeed =
      t > 0.01
        ? airborne
          ? Math.hypot(pNow.x - pPrev.x, pNow.y - pPrev.y, pNow.z - pPrev.z) / effDt
          : Math.hypot(pNow.x - pPrev.x, pNow.z - pPrev.z) / effDt
        : 0;

    if (!airborne && instSpeed > 0.15) {
      const DUST_COUNT = 6;
      for (let k = 0; k < DUST_COUNT; k++) {
        const age = k * 0.15;
        const tS = t - age;
        if (tS < 0.02) continue;
        const pA = getPos(sp.id, tS);
        const pB = getPos(sp.id, Math.max(0, tS - probeDt));
        const dH = Math.hypot(pA.x - pB.x, pA.z - pB.z);
        if (dH / probeDt <= 0.15) continue;
        const moveYaw = Math.atan2(-(pA.z - pB.z), pA.x - pB.x);
        const cosY = Math.cos(moveYaw);
        const sinY = Math.sin(moveYaw);
        const side = k % 2 === 0 ? 1 : -1;
        const gY = sampleGroundHeight(timeline.terrain, pA.x, pA.z);
        const frac = k / (DUST_COUNT - 1);
        dustPuffs.push({
          id: `dust_${sp.id}_${k}`,
          pos: {
            x: pA.x - cosY * (1.55 + frac * 0.75) + sinY * side * 0.92,
            y: gY + 0.35 + frac * 0.95,
            z: pA.z + sinY * (1.55 + frac * 0.75) + cosY * side * 0.92,
          },
          age,
          size: 0.72 + frac * 1.45,
          opacity: Math.max(0, (1 - frac * 0.82) * 0.42),
          colorHex: dustColorHex,
        });
      }
    } else if (airborne && instSpeed > 0.2 && !sp.asset.toLowerCase().includes('heli')) {
      const SAMPLES = 10;
      const wingHalf = sp.asset.toLowerCase().includes('ac130') || sp.asset.toLowerCase().includes('c130') ? 3.2 : 1.95;
      const leftPts: EvaluatedTacContrailPoint[] = [];
      const rightPts: EvaluatedTacContrailPoint[] = [];
      for (let k = 0; k < SAMPLES; k++) {
        const frac = k / (SAMPLES - 1);
        const age = frac * TAC_CONTRAIL_FADE_SEC;
        const tS = Math.max(0, t - age);
        const pA = getPos(sp.id, tS);
        const pB = getPos(sp.id, Math.max(0, tS - 0.05));
        const dx = pA.x - pB.x;
        const dz = pA.z - pB.z;
        const yawS = Math.hypot(dx, dz) > 0.002 ? Math.atan2(-dz, dx) : u.yawRad;
        const rightX = Math.sin(yawS);
        const rightZ = Math.cos(yawS);
        const backX = -Math.cos(yawS);
        const backZ = Math.sin(yawS);
        const rollLift = Math.sin(u.rollRad) * wingHalf * (1 - frac * 0.6) * 0.45;
        const opacity = Math.max(0, 1 - frac);
        leftPts.push({
          pos: {
            x: pA.x + backX * 0.9 - rightX * wingHalf,
            y: pA.y - 0.06 - rollLift,
            z: pA.z + backZ * 0.9 - rightZ * wingHalf,
          },
          age,
          opacity,
        });
        rightPts.push({
          pos: {
            x: pA.x + backX * 0.9 + rightX * wingHalf,
            y: pA.y - 0.06 + rollLift,
            z: pA.z + backZ * 0.9 + rightZ * wingHalf,
          },
          age,
          opacity,
        });
      }
      if (leftPts.length >= 2) {
        contrails.push({ id: `ct_${sp.id}_L`, unitId: sp.id, side: 'left', points: leftPts });
        contrails.push({ id: `ct_${sp.id}_R`, unitId: sp.id, side: 'right', points: rightPts });
      }
    }
  }

  // Active GMTI Radar 2D sweep overlay + wet brown/blue LENS_SMEAR effect
  let activeRadar: EvaluatedTacRadar | null = null;
  let activeLensSmear: EvaluatedTacLensSmear | null = null;
  for (const ov of timeline.overlays) {
    const age = t - ov.t;
    if (age >= 0 && age <= ov.dur) {
      if (ov.kind === 'RADAR') {
        const fadeIn = Math.min(1, age / 0.25);
        const fadeOut = Math.min(1, (ov.dur - age) / 0.3);
        activeRadar = {
          id: ov.id,
          title: ov.title,
          blips: ov.blips,
          age,
          dur: ov.dur,
          sweepAngleRad: age * 2.4,
          opacity: Math.max(0, Math.min(fadeIn, fadeOut)),
        };
      } else if (ov.kind === 'LENS_SMEAR') {
        const fadeIn = Math.min(1, age / 0.08);
        const fadeOut = Math.min(1, (ov.dur - age) / 0.65);
        activeLensSmear = {
          id: ov.id,
          age,
          dur: ov.dur,
          opacity: Math.max(0, Math.min(fadeIn, fadeOut)),
          dripProgress: Math.max(0, Math.min(1, age / Math.max(0.4, ov.dur))),
        };
      }
    }
  }
  // Auto-trigger LENS_SMEAR deterministically when a porta_potty geyser hits its airborne target
  if (!activeLensSmear) {
    for (const imp of timeline.derivedImpacts) {
      if (imp.weaponKind !== 'geyser') continue;
      const smearDur = 3.4;
      const age = t - imp.tImpact;
      if (age >= 0 && age <= smearDur) {
        const fadeIn = Math.min(1, age / 0.08);
        const fadeOut = Math.min(1, (smearDur - age) / 0.65);
        activeLensSmear = {
          id: `smear_${imp.id}`,
          age,
          dur: smearDur,
          opacity: Math.max(0, Math.min(fadeIn, fadeOut)),
          dripProgress: Math.max(0, Math.min(1, age / smearDur)),
        };
        break;
      }
    }
  }

  // Active Amber-Bar Callout Pills
  const activeCallouts: EvaluatedTacCallout[] = [];
  for (const co of timeline.callouts) {
    const age = t - co.t;
    if (age >= 0 && age <= co.dur) {
      const u = units[co.unitId];
      if (u) {
        const fadeIn = Math.min(1, age / 0.2);
        const fadeOut = Math.min(1, (co.dur - age) / 0.25);
        activeCallouts.push({
          id: co.id,
          text: co.text,
          unitId: co.unitId,
          worldPos: { x: u.pos.x, y: u.pos.y + (u.pos.y > 1.8 ? 0.9 : 1.75), z: u.pos.z },
          age,
          dur: co.dur,
          opacity: Math.max(0, Math.min(fadeIn, fadeOut)),
        });
      }
    }
  }

  // Active opt-in timed LOCK reticles (strictly empty unless scripted via @t LOCK <targetId> | dur=<sec>)
  const activeLocks: EvaluatedTacLockOn[] = [];
  for (const lk of timeline.locks) {
    const age = t - lk.t;
    if (age >= 0 && age <= lk.dur) {
      const u = units[lk.targetId];
      if (u) {
        const fadeIn = Math.min(1, age / 0.14);
        const fadeOut = Math.min(1, (lk.dur - age) / 0.2);
        activeLocks.push({
          id: lk.id,
          targetId: lk.targetId,
          worldPos: { x: u.pos.x, y: u.pos.y + (u.pos.y > 1.8 ? 0.15 : 0.95), z: u.pos.z },
          age,
          dur: lk.dur,
          opacity: Math.max(0, Math.min(fadeIn, fadeOut)),
        });
      }
    }
  }

  // Active camera cue at timestamp t
  let activeCam = timeline.cameras[0];
  for (let i = 0; i < timeline.cameras.length; i++) {
    if (timeline.cameras[i].t <= t) activeCam = timeline.cameras[i];
    else break;
  }

  const uA =
    (activeCam.primaryId ? units[activeCam.primaryId] : undefined) ??
    unitList.find((u) => u.team === 'blue') ??
    unitList[0];
  const uB =
    (activeCam.secondaryId ? units[activeCam.secondaryId] : undefined) ??
    unitList.find((u) => u.id !== uA?.id && u.team === 'red') ??
    undefined;

  const posA: Vec3 = uA ? uA.pos : { x: -4, y: 0, z: 0 };
  const yawA = uA ? uA.yawRad : 0;
  const posB: Vec3 = uB
    ? uB.pos
    : {
        x: posA.x + Math.cos(yawA) * 10,
        y: posA.y,
        z: posA.z - Math.sin(yawA) * 10,
      };

  const unitFocus = (u: EvaluatedTacUnit | undefined, fallback: Vec3): Vec3 => {
    const p = u ? u.pos : fallback;
    return { x: p.x, y: p.y + (p.y > 1.8 ? 0.35 : 1.05), z: p.z };
  };

  const fA = unitFocus(uA, posA);
  const fB = unitFocus(uB, posB);

  const dxAB = fB.x - fA.x;
  const dyAB = fB.y - fA.y;
  const dzAB = fB.z - fA.z;
  const distAB = Math.max(2.5, Math.hypot(dxAB, dyAB, dzAB));
  const dirAB: Vec3 = { x: dxAB / distAB, y: dyAB / distAB, z: dzAB / distAB };
  // Horizontal right vector relative to dirAB (dirAB x UP)
  const hLen = Math.max(1e-4, Math.hypot(dirAB.x, dirAB.z));
  const dirABHoriz: Vec3 = { x: dirAB.x / hLen, y: 0, z: dirAB.z / hLen };
  const rightAB: Vec3 = { x: -dirAB.z / hLen, y: 0, z: dirAB.x / hLen };
  const fwdA: Vec3 = { x: Math.cos(yawA), y: 0, z: -Math.sin(yawA) };
  const rightA: Vec3 = { x: Math.sin(yawA), y: 0, z: Math.cos(yawA) };

  const safeAspect = Math.max(0.3, Math.min(2.5, aspect || 9 / 16));
  const vFovRad = (Math.max(15, Math.min(90, activeCam.fov)) * Math.PI) / 180;
  const tanHalfV = Math.max(0.1, Math.tan(vFovRad * 0.5));
  const tanHalfH = Math.max(0.08, tanHalfV * safeAspect);

  const tSinceCut = Math.max(0, t - activeCam.t);

  // Check nearest impact / major impact (damage >= 60 or EXPLODE) / CRASH_IMPACT <= 0.45-0.65s old
  let latestImpSec = -999;
  let latestMajorSec = -999;
  let latestCrashSec = -999;
  for (const ev of timeline.damageEvents) {
    if (ev.t <= t) {
      if (ev.t > latestImpSec) latestImpSec = ev.t;
      if (
        ev.fx?.toUpperCase() !== 'SPLASH' &&
        (ev.damage >= 60 || ev.kind === 'explode' || ev.fx === 'CRASH_IMPACT') &&
        ev.t > latestMajorSec
      ) {
        latestMajorSec = ev.t;
      }
      if (ev.fx === 'CRASH_IMPACT' && ev.t > latestCrashSec) latestCrashSec = ev.t;
    }
  }
  const hasRecentCrash = latestCrashSec > -100 && t - latestCrashSec <= 0.65;
  const hasRecentMajor = latestMajorSec > -100 && t - latestMajorSec <= TAC_MAJOR_SHOCKWAVE_DUR_SEC;
  const hitstopActive = latestMajorSec > -100 && t - latestMajorSec >= 0 && t - latestMajorSec <= TAC_MAJOR_HITSTOP_SEC;
  const majorAge = hasRecentMajor ? Math.max(0, t - latestMajorSec) : TAC_MAJOR_SHOCKWAVE_DUR_SEC;
  const majorPulse = hasRecentMajor ? Math.pow(1 - majorAge / TAC_MAJOR_SHOCKWAVE_DUR_SEC, 2) : 0;

  const impFb = evalImpactFeedback(
    t,
    hasRecentCrash
      ? latestCrashSec
      : hasRecentMajor
        ? latestMajorSec
        : latestImpSec > -100 && t - latestImpSec <= 0.65
          ? latestImpSec
          : activeCam.preset === 'IMPACT_SHAKE'
            ? activeCam.t
            : -999,
    TAC_MAJOR_HITSTOP_SEC,
    hasRecentCrash ? 0.58 : TAC_MAJOR_SHOCKWAVE_DUR_SEC,
    hasRecentCrash ? 0.46 : hasRecentMajor ? 0.34 : activeCam.preset === 'IMPACT_SHAKE' ? 0.36 : 0.24,
  );

  let camPos: Vec3;
  let camTarget: Vec3;

  switch (activeCam.preset) {
    case 'WIDE_LOW': {
      // Strictly center lookAt on live midpoint of A->B (or target A)
      const mid: Vec3 = uB
        ? { x: (fA.x + fB.x) * 0.5, y: (fA.y + fB.y) * 0.5, z: (fA.z + fB.z) * 0.5 }
        : fA;

      const drift = Math.sin(tSinceCut * 0.35) * 0.05;
      const baseX = dirABHoriz.x * 0.48 + rightAB.x * 0.877;
      const baseZ = dirABHoriz.z * 0.48 + rightAB.z * 0.877;
      const cosD = Math.cos(drift);
      const sinD = Math.sin(drift);
      const camDirX = baseX * cosD - baseZ * sinD;
      const camDirZ = baseX * sinD + baseZ * cosD;
      const camDirLen = Math.max(1e-4, Math.hypot(camDirX, camDirZ));
      const cDirX = camDirX / camDirLen;
      const cDirZ = camDirZ / camDirLen;
      const cRightX = cDirZ;
      const cRightZ = -cDirX;

      let maxLat = Math.max(
        Math.abs((fA.x - mid.x) * cRightX + (fA.z - mid.z) * cRightZ),
        Math.abs((fB.x - mid.x) * cRightX + (fB.z - mid.z) * cRightZ),
      );
      let maxVert = Math.max(Math.abs(fA.y - mid.y), Math.abs(fB.y - mid.y));
      let perspDist = 0;
      for (const u of unitList) {
        const fu = unitFocus(u, u.pos);
        const lat = Math.abs((fu.x - mid.x) * cRightX + (fu.z - mid.z) * cRightZ);
        const depthTowardCam = (fu.x - mid.x) * cDirX + (fu.z - mid.z) * cDirZ;
        if (lat > maxLat) maxLat = lat;
        const vert = Math.abs(fu.y - mid.y);
        if (vert > maxVert) maxVert = vert;
        const reqD = depthTowardCam + (lat + 1.8) / (0.8 * tanHalfH);
        if (reqD > perspDist) perspDist = reqD;
      }

      const pairSpan = Math.max(uB ? distAB : 8.0, maxLat * 2 + 2.2);
      const distForHeight = Math.max(10.0, (pairSpan * 0.42) / tanHalfV, (maxVert * 1.45) / tanHalfV);
      const distForWidth = (pairSpan * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth, perspDist);

      camPos = {
        x: mid.x + cDirX * dist,
        y: mid.y + Math.min(9.5, Math.max(2.6, dist * 0.14)),
        z: mid.z + cDirZ * dist,
      };
      camTarget = mid;
      break;
    }
    case 'OVER_SHOULDER': {
      // lookAt strictly derived from live midpoint of A->B (or target A)
      const mid: Vec3 = uB
        ? { x: (fA.x + fB.x) * 0.5, y: (fA.y + fB.y) * 0.5, z: (fA.z + fB.z) * 0.5 }
        : fA;
      const vertSpan = Math.abs(fB.y - fA.y) + 2.8;
      const shoulderSide = 2.1;
      // Lateral width of A & B when viewed from behind A slightly offset right
      const pairSpan = Math.max(5.5, shoulderSide * 2.2, distAB * 0.45);
      const distForHeight = Math.max(8.0, (vertSpan * 0.72) / tanHalfV);
      const distForWidth = (pairSpan * 0.65) / tanHalfH;
      const distBehindA = Math.max(distForHeight, distForWidth);

      camPos = {
        x: fA.x - dirABHoriz.x * distBehindA + rightAB.x * shoulderSide,
        y: Math.max(fA.y + 2.35, mid.y + 1.15),
        z: fA.z - dirABHoriz.z * distBehindA + rightAB.z * shoulderSide,
      };
      camTarget = mid;
      break;
    }
    case 'MUZZLE_CU': {
      // Tight portrait close-up centered on live unit A
      const span = 3.6;
      const distForHeight = Math.max(4.5, (span * 0.5) / tanHalfV);
      const distForWidth = (span * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth);
      const sideX = fwdA.x * 0.5 + rightA.x * 0.866;
      const sideZ = fwdA.z * 0.5 + rightA.z * 0.866;
      camPos = {
        x: fA.x + sideX * dist,
        y: fA.y + 0.95,
        z: fA.z + sideZ * dist,
      };
      camTarget = fA;
      break;
    }
    case 'CHASE': {
      const activeProj =
        projectiles.find(
          (p) =>
            (!activeCam.primaryId || p.attackerId === activeCam.primaryId) &&
            (!activeCam.secondaryId || p.targetId === activeCam.secondaryId),
        ) ?? projectiles[0];

      if (activeProj) {
        const pd = activeProj.dir;
        const projSpan = 3.0;
        const distForHeight = Math.max(4.8, (projSpan * 0.5) / tanHalfV);
        const distForWidth = (projSpan * 0.65) / tanHalfH;
        const dist = Math.max(distForHeight, distForWidth);
        const tgtFocus = uB ? fB : activeProj.impactPos;
        camPos = {
          x: activeProj.pos.x - pd.x * dist + rightAB.x * Math.min(1.4, dist * 0.14),
          y: activeProj.pos.y + 1.45,
          z: activeProj.pos.z - pd.z * dist + rightAB.z * Math.min(1.4, dist * 0.14),
        };
        camTarget = {
          x: activeProj.pos.x * 0.72 + tgtFocus.x * 0.28,
          y: activeProj.pos.y * 0.72 + tgtFocus.y * 0.28,
          z: activeProj.pos.z * 0.72 + tgtFocus.z * 0.28,
        };
      } else {
        const span = 4.4;
        const distForHeight = Math.max(6.5, (span * 0.5) / tanHalfV);
        const distForWidth = (span * 0.65) / tanHalfH;
        const dist = Math.max(distForHeight, distForWidth);
        camPos = {
          x: fA.x - fwdA.x * dist + rightA.x * Math.min(1.8, dist * 0.14),
          y: fA.y + 1.85,
          z: fA.z - fwdA.z * dist + rightA.z * Math.min(1.8, dist * 0.14),
        };
        camTarget = fA;
      }
      break;
    }
    case 'IMPACT_SHAKE': {
      const focus = uB ? fB : fA;
      const span = 5.0;
      const distForHeight = Math.max(6.0, (span * 0.5) / tanHalfV);
      const distForWidth = (span * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth);
      const offX = -dirABHoriz.x * 0.68 + rightAB.x * 0.73;
      const offZ = -dirABHoriz.z * 0.68 + rightAB.z * 0.73;
      camPos = {
        x: focus.x + offX * dist + impFb.shake.x,
        y: focus.y + 2.1 + impFb.shake.y,
        z: focus.z + offZ * dist + impFb.shake.z,
      };
      camTarget = {
        x: focus.x + impFb.shake.x * 0.35,
        y: focus.y + impFb.shake.y * 0.35,
        z: focus.z + impFb.shake.z * 0.35,
      };
      break;
    }
    case 'FLYBY': {
      const span = 5.6;
      const distForHeight = Math.max(6.5, (span * 0.5) / tanHalfV);
      const distForWidth = (span * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth);
      const sweep = -3.8 + Math.min(4.0, tSinceCut) * 1.9;
      camPos = {
        x: fA.x + rightA.x * dist + fwdA.x * sweep,
        y: fA.y + 1.55,
        z: fA.z + rightA.z * dist + fwdA.z * sweep,
      };
      camTarget = fA;
      break;
    }
    case 'TOPDOWN': {
      const mid: Vec3 = uB
        ? { x: (fA.x + fB.x) * 0.5, y: (fA.y + fB.y) * 0.5, z: (fA.z + fB.z) * 0.5 }
        : fA;
      const pairSpan = Math.max(uB ? distAB : 6.0, 6.0);
      const distForHeight = Math.max(14.0, (pairSpan * 0.55) / tanHalfV);
      const distForWidth = (pairSpan * 0.65) / tanHalfH;
      const alt = Math.max(distForHeight, distForWidth);
      camPos = { x: mid.x, y: alt, z: mid.z + Math.max(2.6, alt * 0.14) };
      camTarget = mid;
      break;
    }
    case 'FLIR': {
      // Elevated EO-IR targeting-pod orbit locked onto live target (or midpoint of A->B)
      const mid: Vec3 = uB
        ? { x: (fA.x + fB.x) * 0.5, y: (fA.y + fB.y) * 0.5, z: (fA.z + fB.z) * 0.5 }
        : fA;
      const pairSpan = Math.max(uB ? distAB : 6.2, 6.2);
      const distForHeight = Math.max(12.0, (pairSpan * 0.52) / tanHalfV);
      const distForWidth = (pairSpan * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth);
      const orbitAng = 0.55 + tSinceCut * 0.22;
      camPos = {
        x: mid.x + Math.cos(orbitAng) * dist * 0.72,
        y: mid.y + Math.max(9.5, dist * 0.68),
        z: mid.z + Math.sin(orbitAng) * dist * 0.72,
      };
      camTarget = mid;
      break;
    }
  }

  // Apply 0.06s hitstop + 0.45s decaying punch-in/shake pulse on major impacts & secondary ground crashes
  if (hasRecentMajor || hasRecentCrash) {
    const toTgtX = camTarget.x - camPos.x;
    const toTgtY = camTarget.y - camPos.y;
    const toTgtZ = camTarget.z - camPos.z;
    const toLen = Math.max(1e-4, Math.hypot(toTgtX, toTgtY, toTgtZ));
    const punchDist = majorPulse * Math.min(1.6, toLen * 0.075);
    camPos = {
      x: camPos.x + (toTgtX / toLen) * punchDist + (activeCam.preset !== 'IMPACT_SHAKE' ? impFb.shake.x : 0),
      y: camPos.y + (toTgtY / toLen) * punchDist + (activeCam.preset !== 'IMPACT_SHAKE' ? impFb.shake.y : 0),
      z: camPos.z + (toTgtZ / toLen) * punchDist + (activeCam.preset !== 'IMPACT_SHAKE' ? impFb.shake.z : 0),
    };
    if (activeCam.preset !== 'IMPACT_SHAKE') {
      camTarget = {
        x: camTarget.x + impFb.shake.x * 0.35,
        y: camTarget.y + impFb.shake.y * 0.35,
        z: camTarget.z + impFb.shake.z * 0.35,
      };
    }
  }

  // Always keep camera >= groundY + 1.8 so dunes never clip the lens
  const camGround = sampleGroundHeight(timeline.terrain, camPos.x, camPos.z);
  camPos.y = Math.max(camGround + 1.8, camPos.y);

  const targetLabel = activeCam.secondaryId
    ? `${activeCam.primaryId}->${activeCam.secondaryId}`
    : activeCam.primaryId ?? (uA?.id ?? 'SCENE');

  const punchFov = Math.max(18, activeCam.fov - majorPulse * 2.2);

  return {
    t,
    sceneId: timeline.sceneId,
    durationSec: timeline.durationSec,
    mood: timeline.mood,
    terrain: timeline.terrain,
    units,
    unitList,
    projectiles,
    debrisPieces,
    muzzleShockRings,
    explosions,
    shockwaves,
    scorchMarks,
    dustPuffs,
    contrails,
    muzzleFlashes,
    flareBursts,
    flareRibbons,
    searchlights,
    splashes,
    activeRadar,
    activeLensSmear,
    activeCallouts,
    activeLocks,
    camera: {
      preset: activeCam.preset,
      pos: camPos,
      target: camTarget,
      fov: punchFov,
      targetLabel,
      shake: impFb.shake,
      flashAlpha: activeCam.preset === 'IMPACT_SHAKE' || hasRecentCrash || hasRecentMajor ? impFb.flashAlpha : 0,
      hitstopActive,
      gun: activeCam.gun,
    },
  };
}

// ============================================================================
// One-Click SFX Cue Export (timestamped JSON from derivedImpacts + destroyedAt)
// ============================================================================

export interface TacSfxCue {
  t: number;
  type: 'fire' | 'impact' | 'explode' | 'crash';
  actorId: string;
  targetId?: string;
  weapon?: string;
  damage?: number;
  pos: Vec3;
}

export function buildTacSfxCuesJson(timeline: CompiledTacTimeline): string {
  const cues: TacSfxCue[] = [];
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const roundVec = (v: Vec3): Vec3 => ({ x: round2(v.x), y: round2(v.y), z: round2(v.z) });

  for (const imp of timeline.derivedImpacts) {
    cues.push({
      t: round2(imp.tFire),
      type: 'fire',
      actorId: imp.attackerId,
      targetId: imp.targetId,
      weapon: imp.weapon,
      damage: imp.damage,
      pos: roundVec(imp.launchPos),
    });
    cues.push({
      t: round2(imp.tImpact),
      type: 'impact',
      actorId: imp.targetId,
      targetId: imp.attackerId,
      weapon: imp.weapon,
      damage: imp.damage,
      pos: roundVec(imp.impactPos),
    });
  }

  for (const [unitId, meta] of Object.entries(timeline.unitDestructions)) {
    cues.push({
      t: round2(meta.destroyedAt),
      type: 'explode',
      actorId: unitId,
      pos: roundVec(meta.destroyPos),
    });
    if (meta.isAirCrash && meta.crashGroundAt !== null && meta.crashGroundPos !== null) {
      cues.push({
        t: round2(meta.crashGroundAt),
        type: 'crash',
        actorId: unitId,
        pos: roundVec(meta.crashGroundPos),
      });
    }
  }

  cues.sort((a, b) => a.t - b.t || a.type.localeCompare(b.type));

  return JSON.stringify(
    {
      sceneId: timeline.sceneId,
      durationSec: timeline.durationSec,
      cueCount: cues.length,
      cues,
    },
    null,
    2,
  );
}
