import {
  type TerrainHeightKind,
  type Vec3,
  sampleGroundHeight,
  sampleGroundNormal,
} from './dioramaCollisionAndPhysics';
export { sampleGroundHeight, sampleGroundNormal };
import {
  type LightingMoodId,
  normalizeLightingMoodId,
} from './dioramaLightingPresets';
import { evalImpactFeedback } from './dioramaDestructionAndFX';
import { resolveWeaponHardpoints } from './dioramaWeaponHardpoints';
import { type VoxMapSpec, buildDefaultVoxMapSpec } from './voxMaps';
export { buildDefaultVoxMapSpec, type VoxMapSpec };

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
  | 'GUN_FLASH'
  | 'DROP_IN'
  | 'ASSEMBLE'
  | 'EXPLODE_VIEW';

export type TacCameraPreset =
  | 'WIDE_LOW'
  | 'OVER_SHOULDER'
  | 'MUZZLE_CU'
  | 'CHASE'
  | 'IMPACT_SHAKE'
  | 'FLYBY'
  | 'TOPDOWN'
  | 'FLIR'
  | 'ORBIT_360'
  | 'MISSILE_CAM'
  | 'MAP_ZOOM';

export type TacFilterMode = 'NVG' | 'FLIR_WHITE' | 'FLIR_BLACK' | 'BODYCAM' | 'NONE';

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
  spawnAt?: number;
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
  height?: number;
  spread?: number;
  reloadSec?: number;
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
  speed?: number;
  height?: number;
}

export interface TacFilterCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  mode: TacFilterMode;
  dur?: number;
}

export interface TacXrayCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  actorId: string;
  dur: number;
  slow: number;
}

export interface TacHudStatCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  label: string;
  clear: boolean;
  value: number;
  prefix: string;
  suffix: string;
  tickDur: number;
}

export interface TacOverlayCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  kind: 'RADAR' | 'LENS_SMEAR' | 'VOX_MAP';
  title: string;
  blips: string[];
  dur: number;
  voxMapSpec?: VoxMapSpec;
}

export type TacCalloutSize = 'sm' | 'md' | 'lg';

export interface TacCalloutCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  text: string;
  unitId: string;
  dur: number;
  size?: TacCalloutSize;
}

export interface TacLockCue {
  id: string;
  seq: number;
  line: number;
  t: number;
  targetId: string;
  dur: number;
}

export type TacWeaponKind = 'apfsds' | 's24' | 'sam' | 'shell' | 'geyser' | 'kinetic_rod';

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
  isBallisticDrop?: boolean;
  launchVelXZ?: { x: number; z: number };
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
  filters: TacFilterCue[];
  xrays: TacXrayCue[];
  hudStats: TacHudStatCue[];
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
  speed: number;
  visible: boolean;
  explodedAmount: number;
  explodedSpread?: number;
  aimYawDeltaRad: number;
  dropTouchdownAge: number | null;
  moveLeanPitch: number;
  moveLeanRoll: number;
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

export const TAC_ARENA_HALF_M = 400;
export const TAC_SKY_CEILING_M = 150;
export const TAC_GRAVITY_MS2 = 9.81;
/** Consistent global wind drift vector (m/s) applied to smoke, embers, dust, and airborne debris. */
export const TAC_GLOBAL_WIND_XZ: { readonly x: number; readonly z: number } = { x: 1.35, z: 0.55 };

/**
 * Deterministic fixed-substep ballistic integrator with gravity (9.81 m/s²),
 * quadratic aerodynamic drag (-k * |v_rel| * v_rel), and gentle global wind drift.
 */
export function integrateQuadraticDrag(
  pos0: Vec3,
  vel0: Vec3,
  ageSec: number,
  kDrag: number,
  gravity = TAC_GRAVITY_MS2,
  windXZ: { readonly x: number; readonly z: number } = TAC_GLOBAL_WIND_XZ,
): { pos: Vec3; vel: Vec3 } {
  let x = pos0.x;
  let y = pos0.y;
  let z = pos0.z;
  let vx = vel0.x;
  let vy = vel0.y;
  let vz = vel0.z;
  if (ageSec <= 0 || !Number.isFinite(ageSec)) {
    return { pos: { x, y, z }, vel: { x: vx, y: vy, z: vz } };
  }
  const fixedDt = 0.04;
  let rem = Math.min(ageSec, 20);
  while (rem > 1e-6) {
    const dt = rem > fixedDt ? fixedDt : rem;
    const rvx = vx - windXZ.x;
    const rvy = vy;
    const rvz = vz - windXZ.z;
    const speedRel = Math.hypot(rvx, rvy, rvz);
    const dragFactor = kDrag * speedRel;
    const ax = -dragFactor * rvx;
    const ay = -gravity - dragFactor * rvy;
    const az = -dragFactor * rvz;
    vx += ax * dt;
    vy += ay * dt;
    vz += az * dt;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    rem -= dt;
  }
  return { pos: { x, y, z }, vel: { x: vx, y: vy, z: vz } };
}

/** Shared falling wreck trajectory helper (quadratic air drag + gravity + global wind). */
export function evalAirCrashAtDt(
  destroyPos: Vec3,
  driftVx: number,
  driftVz: number,
  dtRaw: number,
): Vec3 {
  return integrateQuadraticDrag(
    destroyPos,
    { x: driftVx, y: 0, z: driftVz },
    dtRaw,
    0.022,
    TAC_GRAVITY_MS2,
    TAC_GLOBAL_WIND_XZ,
  ).pos;
}

/**
 * Radial explosion falloff push (`1 / d²` clamped) evaluated deterministically for any point.
 */
export function computeBlastImpulse(
  pos: Vec3,
  t: number,
  sources: ReadonlyArray<{ pos: Vec3; age: number; scale?: number; durationSec?: number }>,
  strength = 42,
  maxMag = 16,
): Vec3 {
  let ox = 0;
  let oy = 0;
  let oz = 0;
  for (let i = 0; i < sources.length; i++) {
    const s = sources[i];
    const maxAge = s.durationSec ?? 3.5;
    if (s.age < 0 || s.age > maxAge) continue;
    const dx = pos.x - s.pos.x;
    const dy = pos.y - s.pos.y;
    const dz = pos.z - s.pos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 1e-3 || dist > 65) continue;
    const dClamped = Math.max(2.0, dist);
    const falloff = Math.min(maxMag, (strength * (s.scale ?? 1)) / (dClamped * dClamped));
    const fade = Math.max(0, 1 - s.age / maxAge);
    const amp = falloff * fade * fade;
    ox += (dx / dist) * amp;
    oy += Math.max(0, dy / dist) * amp * 0.35;
    oz += (dz / dist) * amp;
  }
  return { x: ox, y: oy, z: oz };
}

export interface EvaluatedTacDebris {
  id: string;
  unitId: string;
  part: 'wing' | 'tail' | 'chunk';
  pos: Vec3;
  rot: Vec3;
  age: number;
  grounded: boolean;
  scale?: number;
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
export const TAC_MAJOR_HITSTOP_SEC = 0.067; // 2 frames at 30fps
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

export interface EvaluatedTacVoxMap {
  id: string;
  spec: VoxMapSpec;
  age: number;
  dur: number;
  opacity: number;
}

export interface EvaluatedTacFilter {
  id: string;
  mode: Exclude<TacFilterMode, 'NONE'>;
  age: number;
  dur: number | null;
}

export interface EvaluatedTacXray {
  id: string;
  actorId: string;
  age: number;
  dur: number;
  slow: number;
}

export interface EvaluatedTacHudStat {
  id: string;
  label: string;
  fromValue: number;
  toValue: number;
  displayValue: number;
  prefix: string;
  suffix: string;
  progress: number;
}

export interface EvaluatedTacCallout {
  id: string;
  text: string;
  unitId: string;
  worldPos: Vec3;
  age: number;
  dur: number;
  opacity: number;
  size: TacCalloutSize;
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
  activeVoxMap: EvaluatedTacVoxMap | null;
  activeFilter: EvaluatedTacFilter | null;
  activeXray: EvaluatedTacXray | null;
  activeHudStat: EvaluatedTacHudStat | null;
  timeScale: number;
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

export const TAC_PLAYBOOK_TEMPLATES: ReadonlyArray<TacHeroPreset> = [
  {
    id: 'sky_slam_26s',
    label: 'Sky-Slam 26s',
    script: `SCENE sky_slam_26s | DURATION 26 | MOOD golden_dusk | TERRAIN desert_dunes

SPAWN SAT | orbital_kinetic_rod_sat | 0,26,0 | blue | E
SPAWN T1 | t90_tank | 6,0,0 | red | W
SPAWN S1 | s400_tel | -10,0,2.5 | blue | E | at=4.0
SPAWN J1 | f16 | -16,9,-4 | blue | E | at=8.0

@0.0 CAM ORBIT_360 | SAT | fov=44 | speed=24
@1.2 CALLOUT ORBITAL LOCK | unit=SAT | dur=2.6 | size=md
@2.2 LOCK T1 | dur=2.8
@4.0 S1 DROP_IN | height=38 | dur=0.6
@4.4 CAM WIDE_LOW | S1->T1 | fov=46
@5.0 CALLOUT AIR DEFENSE ONLINE | unit=S1 | dur=2.4 | size=md
@7.2 FILTER FLIR_WHITE | dur=3.5
@8.0 J1 FLY_TO 10,8,2 | speed=10
@8.4 CAM CHASE | J1->T1 | fov=52
@10.8 FILTER NONE
@11.4 SAT FIRE T1 | weapon=kinetic_rod | speed=16 | damage=120
@11.6 CAM MISSILE_CAM | SAT | fov=50
@12.5 XRAY T1 | dur=0.9 | slow=0.25
@14.2 CAM IMPACT_SHAKE | SAT->T1 | fov=38
@16.0 CALLOUT KINETIC IMPACT | unit=T1 | dur=2.8 | size=lg
@18.5 CAM MAP_ZOOM | T1 | height=140
@21.5 OVERLAY VOX_MAP | origin=SAT | dest=T1 | title=ORBITAL DROP | dur=4.0
`,
  },
  {
    id: 'calm_base_builder_50s',
    label: 'Calm Base-Builder 50s',
    script: `SCENE calm_base_builder_50s | DURATION 50 | MOOD daylight_desert | TERRAIN runway_tarmac

SPAWN HAS1 | hardened_aircraft_shelter | -6,0,-4 | blue | E
SPAWN TWR | watchtower_steel | 8,0,-6 | blue | W | at=5.0
SPAWN RAD | satcom_radome_cluster | -9,0,6 | blue | E | at=12.0
SPAWN T1 | t90_tank | -12,0,0 | blue | E | at=19.0
SPAWN S1 | s400_tel | 9,0,5 | blue | W | at=26.0
SPAWN J1 | f16 | -24,6.5,0 | blue | E | at=34.0
SPAWN TGT | sherman_tank | 16,0,-1 | red | W | at=36.0

@0.0 CAM ORBIT_360 | HAS1 | fov=44 | speed=16
@2.0 CALLOUT SECTOR ALPHA | unit=HAS1 | dur=3.5 | size=md
@5.0 TWR DROP_IN | height=32 | dur=0.6
@6.5 CALLOUT OVERWATCH TOWER | unit=TWR | dur=3.2 | size=md
@10.0 CAM WIDE_LOW | HAS1->TWR | fov=46
@12.0 RAD DROP_IN | height=28 | dur=0.6
@14.0 CALLOUT SATCOM UPLINK | unit=RAD | dur=3.4 | size=md
@18.0 CAM TOPDOWN | HAS1->RAD | fov=44
@19.0 T1 DROP_IN | height=30 | dur=0.6
@21.0 T1 MOVE -2,0,0.8 | speed=2.8
@26.0 S1 DROP_IN | height=36 | dur=0.6
@27.5 CAM OVER_SHOULDER | S1->HAS1 | fov=42
@29.0 CALLOUT PERIMETER ARMED | unit=S1 | dur=3.0 | size=md
@33.0 FILTER NVG | dur=4.5
@34.0 J1 FLY_TO 14,5.5,2 | speed=9
@36.0 LOCK TGT | dur=2.6
@37.6 FILTER NONE
@38.2 S1 FIRE TGT | weapon=sam | speed=14 | damage=110
@38.4 CAM MISSILE_CAM | S1 | fov=50
@39.4 XRAY TGT | dur=0.8 | slow=0.25
@41.5 CAM IMPACT_SHAKE | S1->TGT | fov=38
@43.0 OVERLAY VOX_MAP | origin=HAS1 | dest=TGT | title=BASE DEFENSE | dur=5.5
@44.0 CAM MAP_ZOOM | HAS1 | height=160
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
  'beach_coast',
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
  'ORBIT_360',
  'MISSILE_CAM',
  'MAP_ZOOM',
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
  if (
    norm.includes('beach') ||
    norm.includes('coast') ||
    (norm.includes('ocean') && norm.includes('desert')) ||
    (norm.includes('sea') && norm.includes('sand'))
  ) {
    return 'beach_coast';
  }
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

export type TacReloadWeaponClass = 'rifle' | 'ciws' | 'tank_cannon' | 'artillery' | 'sam';

export const TAC_WEAPON_RELOAD_COOLDOWN_SEC: Readonly<Record<TacReloadWeaponClass, number>> = {
  rifle: 0.12,
  ciws: 0.05,
  tank_cannon: 4.0,
  artillery: 5.0,
  sam: 3.0,
};

export function classifyReloadWeaponClass(
  weapon: string | undefined,
  attackerAsset: string,
): TacReloadWeaponClass | null {
  const w = (weapon ?? '').toLowerCase();
  const a = (attackerAsset ?? '').toLowerCase();
  if (w.includes('ciws') || w.includes('phalanx') || w.includes('vulcan') || w.includes('gatling') || a.includes('ciws') || a.includes('phalanx')) {
    return 'ciws';
  }
  if (w.includes('rifle') || w.includes('mg') || w.includes('tracer') || a.includes('soldier') || a.includes('rifleman') || a.includes('infantry') || a.includes('terrorist') || a.includes('counter_terrorist')) {
    return 'rifle';
  }
  if (w.includes('artillery') || w.includes('howitzer') || w.includes('mortar') || a.includes('artillery') || a.includes('howitzer') || a.includes('mortar') || a.includes('flak')) {
    return 'artillery';
  }
  if (w.includes('sam') || a.includes('s400') || a.includes('s-400') || a.includes('patriot') || a.includes('himars')) {
    return 'sam';
  }
  if (w.includes('apfsds') || w.includes('tank') || w.includes('120mm') || w.includes('125mm') || a.includes('t90') || a.includes('t-90') || a.includes('abrams') || a.includes('leopard') || a.includes('sherman') || a.includes('tank')) {
    return 'tank_cannon';
  }
  return null;
}

export function isAirDroppedBombWeapon(weapon: string | undefined, attackerAsset: string): boolean {
  if (!isAirborneAssetName(attackerAsset)) return false;
  const w = (weapon ?? '').toLowerCase();
  return (
    w.includes('bomb') ||
    w.includes('mk82') ||
    w.includes('gbu') ||
    w.includes('jdam') ||
    w.includes('ordnance') ||
    w.includes('cluster')
  );
}

export function classifyTacWeaponKind(weapon: string, attackerAsset: string): TacWeaponKind {
  const w = weapon.toLowerCase();
  const a = attackerAsset.toLowerCase();
  if (
    a.includes('orbital_kinetic_rod_sat') ||
    a.includes('kinetic_rod') ||
    w.includes('kinetic_rod') ||
    w.includes('orbital_rod') ||
    w === 'rod'
  ) {
    return 'kinetic_rod';
  }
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
  if (a.includes('orbital_kinetic_rod') || w.includes('rod') || w.includes('kinetic')) {
    return 0;
  }
  if (w.includes('howitzer') || w.includes('mortar') || w.includes('artillery')) {
    return Math.min(28, 2.2 + dist * 0.16);
  }
  if (w.includes('sam') || a.includes('s400')) {
    return Math.min(22, 2.4 + dist * 0.14);
  }
  if (w.includes('missile') || w.includes('rocket')) {
    return Math.min(14, 1.4 + dist * 0.09);
  }
  if (w.includes('bomb')) return Math.min(18, 2.5 + dist * 0.08);
  return Math.min(6.5, 0.45 + dist * 0.045);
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
  reloadSec?: number;
  fov?: number;
  title?: string;
  blips?: string[];
  unit?: string;
  dur?: number;
  size?: TacCalloutSize;
  height?: number;
  at?: number;
  count?: number;
  area?: number;
  avoid?: number;
  spread?: number;
  seed?: number;
  center?: Vec3;
  team?: TacTeam;
  origin?: string;
  dest?: string;
  slow?: number;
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
    size?: TacCalloutSize;
    height?: number;
    at?: number;
    count?: number;
    area?: number;
    avoid?: number;
    spread?: number;
    seed?: number;
    center?: Vec3;
    team?: TacTeam;
    origin?: string;
    dest?: string;
    slow?: number;
    reloadSec?: number;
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
      } else if (key === 'reload' || key === 'cooldown') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.reloadSec = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid ${key}="${val}"`, raw });
      } else if (key === 'size') {
        const sv = val.toLowerCase();
        if (sv === 'sm' || sv === 'md' || sv === 'lg') out.size = sv;
        else warnings.push({ line, severity: 'warning', message: `Invalid size="${val}" (use sm|md|lg)`, raw });
      } else if (key === 'height') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.height = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid height="${val}"`, raw });
      } else if (key === 'at') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.at = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid at="${val}"`, raw });
      } else if (key === 'count') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 1) out.count = Math.min(120, Math.round(n));
        else warnings.push({ line, severity: 'warning', message: `Invalid count="${val}"`, raw });
      } else if (key === 'area') {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) out.area = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid area="${val}"`, raw });
      } else if (key === 'avoid') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.avoid = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid avoid="${val}"`, raw });
      } else if (key === 'spread') {
        const n = Number(val);
        if (Number.isFinite(n) && n >= 0) out.spread = n;
        else warnings.push({ line, severity: 'warning', message: `Invalid spread="${val}"`, raw });
      } else if (key === 'seed') {
        const n = Number(val);
        if (Number.isFinite(n)) out.seed = Math.round(n);
        else warnings.push({ line, severity: 'warning', message: `Invalid seed="${val}"`, raw });
      } else if (key === 'center') {
        const vec = parseVec3Token(val);
        if (vec) out.center = vec;
        else warnings.push({ line, severity: 'warning', message: `Invalid center="${val}"`, raw });
      } else if (key === 'team') {
        const tv = val.toLowerCase();
        if (tv === 'blue' || tv === 'red' || tv === 'prop') out.team = tv;
        else warnings.push({ line, severity: 'warning', message: `Invalid team="${val}"`, raw });
      } else if (key === 'origin' || key === 'from') {
        out.origin = val;
      } else if (key === 'dest' || key === 'to') {
        out.dest = val;
      } else if (key === 'slow') {
        const n = Number(val);
        if (Number.isFinite(n) && n > 0) out.slow = Math.max(0.05, Math.min(2, n));
        else warnings.push({ line, severity: 'warning', message: `Invalid slow="${val}"`, raw });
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

interface DropInInterval {
  tStart: number;
  dur: number;
  height: number;
  landX: number;
  landZ: number;
}

function seededUnitRand(seed: number): () => number {
  let s = (seed | 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleUnitPositionFromSegments(
  spawn: TacSpawnDef,
  segments: PosSegment[],
  evadeIntervals: Array<{ tStart: number; fx: string }>,
  terrain: TacTerrain,
  t: number,
  dropIntervals: DropInInterval[] = [],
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

  // Gravity-curved DROP_IN slam landing strictly flush on terrain ground
  for (let i = 0; i < dropIntervals.length; i++) {
    const d = dropIntervals[i];
    const landY = sampleGroundHeight(terrain, d.landX, d.landZ);
    if (t < d.tStart) {
      x = d.landX;
      z = d.landZ;
      y = landY + d.height;
      airborne = true;
      break;
    } else if (t < d.tStart + d.dur) {
      const u = Math.max(0, Math.min(1, (t - d.tStart) / Math.max(0.05, d.dur)));
      x = d.landX;
      z = d.landZ;
      y = landY + d.height * (1 - u * u);
      airborne = true;
      break;
    } else {
      x = d.landX;
      z = d.landZ;
      y = landY;
      airborne = false;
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
    case 'ORBIT_360':
      return 44;
    case 'MISSILE_CAM':
      return 52;
    case 'MAP_ZOOM':
      return 40;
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
  const filters: TacFilterCue[] = [];
  const xrays: TacXrayCue[] = [];
  const hudStats: TacHudStatCue[] = [];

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
      const rawDirTok = parts[4]?.trim() ?? '';
      const dirIsOpt = rawDirTok.includes('=');
      const dirTok = (!dirIsOpt && rawDirTok) ? rawDirTok : (team === 'red' ? 'W' : 'E');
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
      const spawnOptSegs = parts.slice(dirIsOpt ? 4 : 5).filter(Boolean);
      const spawnOpts = spawnOptSegs.length > 0
        ? parseKeyValTokens(spawnOptSegs, lineNo, raw, warnings)
        : {};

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
        spawnAt: spawnOpts.at,
      };
      const existingIdx = spawns.findIndex((s) => s.id === id);
      if (existingIdx >= 0) spawns[existingIdx] = def;
      else spawns.push(def);
      spawnMap[id] = def;
      continue;
    }

    // 2b) SCATTER / FOREST helper: SCATTER <asset> | count=<n> | area=<radius> | avoid=<radius>
    if (/^(SCATTER|FOREST)\b/i.test(head)) {
      const headTokens = head.split(/\s+/).filter(Boolean);
      const isForest = headTokens[0].toUpperCase() === 'FOREST';
      const asset = headTokens.slice(1).join(' ').trim() || (isForest ? 'dead_tree_ww1' : 'rocks_stylized_pack');
      const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
      const count = opts.count ?? (isForest ? 20 : 16);
      const area = Math.max(4, opts.area ?? 28);
      const avoid = Math.min(area - 1, Math.max(0, opts.avoid ?? 7));
      const center = opts.center ?? { x: 0, y: 0, z: 0 };
      const team: TacTeam = opts.team ?? 'prop';
      const rng = seededUnitRand((opts.seed ?? 0) + lineNo * 997 + count * 31);

      let placed = 0;
      const maxAttempts = count * 14;
      const existingNonProps = spawns.filter((s) => s.team !== 'prop');
      const minClear = Math.max(2.6, Math.min(avoid * 0.55, 5.0));

      for (let a = 0; a < maxAttempts && placed < count; a++) {
        const ang = rng() * Math.PI * 2;
        const uR = Math.sqrt(rng());
        const r = avoid + uR * (area - avoid);
        const px = center.x + Math.cos(ang) * r;
        const pz = center.z + Math.sin(ang) * r;

        const hitsUnit = existingNonProps.some(
          (s) => Math.hypot(s.pos.x - px, s.pos.z - pz) < Math.max(avoid, minClear),
        );
        if (hitsUnit) continue;

        const hitsOther = spawns.some(
          (s) => s.team === 'prop' && Math.hypot(s.pos.x - px, s.pos.z - pz) < 2.1,
        );
        if (hitsOther) continue;

        const sid = `${isForest ? 'for' : 'scat'}_${lineNo}_${placed}`;
        const py = sampleGroundHeight(terrain, px, pz);
        const def: TacSpawnDef = {
          id: sid,
          asset,
          pos: { x: px, y: py, z: pz },
          team,
          yawRad: rng() * Math.PI * 2,
          maxHp: defaultAssetMaxHp(asset, team),
          radius: defaultAssetRadius(asset),
          line: lineNo,
          spawnAt: opts.at,
        };
        spawns.push(def);
        spawnMap[sid] = def;
        placed++;
      }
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
            message: `Unknown CAM preset "${headTokens[2] ?? ''}" (expected WIDE_LOW|OVER_SHOULDER|MUZZLE_CU|CHASE|IMPACT_SHAKE|FLYBY|TOPDOWN|FLIR|ORBIT_360|MISSILE_CAM|MAP_ZOOM)`,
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
          speed: opts.speed,
          height: opts.height,
        });
        continue;
      }

      // 3a-ii) @<t> OVERLAY RADAR | ... OR LENS_SMEAR OR VOX_MAP
      if (actorOrCam.toUpperCase() === 'OVERLAY') {
        const ovKind = (headTokens[2] ?? '').trim().toUpperCase();
        if (ovKind !== 'RADAR' && ovKind !== 'LENS_SMEAR' && ovKind !== 'VOX_MAP') {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: `Unknown OVERLAY kind "${headTokens[2] ?? ''}" (expected RADAR|LENS_SMEAR|VOX_MAP)`,
            raw,
          });
          continue;
        }
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        if (ovKind === 'VOX_MAP') {
          const baseSpec = buildDefaultVoxMapSpec(opts.origin ?? 'India', opts.dest ?? 'Pakistan');
          if (opts.title) baseSpec.title = opts.title;
          overlays.push({
            id: `ov_${seqCounter}`,
            seq: seqCounter++,
            line: lineNo,
            t: tVal,
            kind: 'VOX_MAP',
            title: opts.title ?? baseSpec.title ?? 'STRATEGIC MAP',
            blips: [],
            dur: opts.dur ?? 5.0,
            voxMapSpec: baseSpec,
          });
        } else {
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
        }
        continue;
      }

      // 3a-ii-b) Shorthand @<t> LENS_SMEAR | dur=<sec> or @<t> VOX_MAP | origin=... | dest=...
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
      if (actorOrCam.toUpperCase() === 'VOX_MAP') {
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        const baseSpec = buildDefaultVoxMapSpec(opts.origin ?? 'India', opts.dest ?? 'Pakistan');
        if (opts.title) baseSpec.title = opts.title;
        overlays.push({
          id: `ov_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          kind: 'VOX_MAP',
          title: opts.title ?? baseSpec.title ?? 'STRATEGIC MAP',
          blips: [],
          dur: opts.dur ?? 5.0,
          voxMapSpec: baseSpec,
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
          size: opts.size ?? 'md',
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

      // 3a-v) @<t> FILTER <NVG|FLIR_WHITE|FLIR_BLACK|BODYCAM|NONE> | dur=<sec>
      if (actorOrCam.toUpperCase() === 'FILTER') {
        const modeRaw = (headTokens[2] ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
        if (
          modeRaw !== 'NVG' &&
          modeRaw !== 'FLIR_WHITE' &&
          modeRaw !== 'FLIR_BLACK' &&
          modeRaw !== 'BODYCAM' &&
          modeRaw !== 'NONE'
        ) {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: `Unknown FILTER mode "${headTokens[2] ?? ''}" (expected NVG|FLIR_WHITE|FLIR_BLACK|BODYCAM|NONE)`,
            raw,
          });
          continue;
        }
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        filters.push({
          id: `flt_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          mode: modeRaw as TacFilterMode,
          dur: opts.dur,
        });
        continue;
      }

      // 3a-v-b) @<t> HUD_STAT <label> | value=<num> | prefix=$ | suffix=M (or clear)
      if (actorOrCam.toUpperCase() === 'HUD_STAT') {
        const label = headTokens.slice(2).join(' ').trim();
        const isClear =
          !label ||
          label.toUpperCase() === 'CLEAR' ||
          label.toUpperCase() === 'NONE';
        let value = 0;
        let prefix = '';
        let suffix = '';
        let tickDur = 0.85;
        for (const seg of parts.slice(1)) {
          const eq = seg.indexOf('=');
          if (eq === -1) continue;
          const k = seg.slice(0, eq).trim().toLowerCase();
          const v = seg.slice(eq + 1).trim();
          if (k === 'value' || k === 'val') {
            const parsed = Number(v);
            if (Number.isFinite(parsed)) value = parsed;
          } else if (k === 'prefix') {
            prefix = v;
          } else if (k === 'suffix') {
            suffix = v;
          } else if (k === 'tick' || k === 'dur') {
            const parsed = Number(v);
            if (Number.isFinite(parsed) && parsed > 0) tickDur = parsed;
          }
        }
        hudStats.push({
          id: `hstat_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          label: isClear ? '' : label,
          clear: isClear,
          value,
          prefix,
          suffix,
          tickDur,
        });
        continue;
      }

      // 3a-vi) @<t> XRAY <actorId> | dur=<sec> | slow=<scale>
      if (actorOrCam.toUpperCase() === 'XRAY') {
        const opts = parseKeyValTokens(parts.slice(1).filter(Boolean), lineNo, raw, warnings);
        const actorId = (headTokens[2] ?? opts.unit ?? '').trim();
        if (!actorId) {
          errors.push({
            line: lineNo,
            severity: 'error',
            message: 'XRAY missing actor id',
            raw,
          });
          continue;
        }
        if (!spawnMap[actorId]) {
          warnings.push({
            line: lineNo,
            severity: 'warning',
            message: `XRAY target "${actorId}" is not spawned`,
            raw,
          });
        }
        xrays.push({
          id: `xray_${seqCounter}`,
          seq: seqCounter++,
          line: lineNo,
          t: tVal,
          actorId,
          dur: opts.dur ?? 0.8,
          slow: opts.slow ?? 0.25,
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
        height: opts.height,
        spread: opts.spread,
        reloadSec: opts.reloadSec,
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
        case 'DROP_IN': {
          baseOrder.kind = 'DROP_IN';
          baseOrder.height = opts.height ?? 45;
          baseOrder.dur = opts.dur ?? 0.6;
          orders.push(baseOrder);
          break;
        }
        case 'ASSEMBLE': {
          baseOrder.kind = 'ASSEMBLE';
          baseOrder.dur = opts.dur ?? 1.2;
          baseOrder.spread = opts.spread;
          orders.push(baseOrder);
          break;
        }
        case 'EXPLODE_VIEW': {
          baseOrder.kind = 'EXPLODE_VIEW';
          baseOrder.dur = opts.dur ?? 1.2;
          baseOrder.spread = opts.spread;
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
  const dropByUnit = new Map<string, DropInInterval[]>();
  for (const sp of spawns) {
    posSegmentsByUnit.set(sp.id, []);
    evadeByUnit.set(sp.id, []);
    dropByUnit.set(sp.id, []);
  }

  for (const ord of orders) {
    if (ord.kind === 'EVADE') {
      evadeByUnit.get(ord.actorId)?.push({ tStart: ord.t, fx: ord.fx ?? 'flare' });
    }
    if (ord.kind === 'DROP_IN') {
      const sp = spawnMap[ord.actorId];
      const segs = posSegmentsByUnit.get(ord.actorId)!;
      const evs = evadeByUnit.get(ord.actorId)!;
      const drops = dropByUnit.get(ord.actorId)!;
      const curPos = sampleUnitPositionFromSegments(sp, segs, evs, terrain, ord.t, drops);
      drops.push({
        tStart: ord.t,
        dur: Math.max(0.05, ord.dur ?? 0.6),
        height: Math.max(0, ord.height ?? 45),
        landX: curPos.x,
        landZ: curPos.z,
      });
    } else if (ord.kind === 'MOVE' || ord.kind === 'FLY_TO') {
      const sp = spawnMap[ord.actorId];
      const segs = posSegmentsByUnit.get(ord.actorId)!;
      const evs = evadeByUnit.get(ord.actorId)!;
      const drops = dropByUnit.get(ord.actorId)!;
      // Truncate any overlapping earlier move segment cleanly at ord.t
      const curPos = sampleUnitPositionFromSegments(sp, segs, evs, terrain, ord.t, drops);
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
      const drops = dropByUnit.get(ord.actorId)!;
      const prev = segs[segs.length - 1];
      if (prev && prev.tEnd > ord.t) {
        prev.to = sampleUnitPositionFromSegments(sp, segs, evs, terrain, ord.t, drops);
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
      dropByUnit.get(unitId) ?? [],
    );
  };

  // Compute exact yaw at tFire and derived impacts: tImpact = tFire + distance / speed
  const derivedImpacts: TacDerivedImpact[] = [];
  const damageEvents: TacDamageEvent[] = [];

  // Track realistic reload cooldowns per attacker (can be explicitly overridden with reload=<sec>)
  const lastFireByActor = new Map<string, number>();

  for (const ord of orders) {
    if (ord.kind === 'FIRE' && ord.targetId && spawnMap[ord.targetId]) {
      const att = spawnMap[ord.actorId];
      const tgt = spawnMap[ord.targetId];
      const weapon = ord.weapon ?? (att.asset.toLowerCase().includes('s400') ? 'sam' : 'shell');
      const weaponKind = classifyTacWeaponKind(weapon, att.asset);
      const reloadClass = classifyReloadWeaponClass(weapon, att.asset);
      const cooldownSec =
        ord.reloadSec !== undefined
          ? Math.max(0, ord.reloadSec)
          : reloadClass
            ? TAC_WEAPON_RELOAD_COOLDOWN_SEC[reloadClass]
            : 0;
      const prevFire = lastFireByActor.get(att.id);
      let tFire = ord.t;
      if (prevFire !== undefined && cooldownSec > 0 && tFire < prevFire + cooldownSec - 1e-4) {
        const clampedT = prevFire + cooldownSec;
        warnings.push({
          line: ord.line,
          severity: 'warning',
          message: `${att.id} ${reloadClass} reload cooldown (${cooldownSec.toFixed(2)}s): shifted FIRE from ${tFire.toFixed(2)}s to ${clampedT.toFixed(2)}s (add reload=0 to override).`,
          raw: `FIRE ${tgt.id}`,
        });
        tFire = clampedT;
      }
      lastFireByActor.set(att.id, tFire);

      const attPos = getPosAt(att.id, tFire);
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

      // Guarantee orbital_kinetic_rod_sat ALWAYS drops from high orbital altitude (y >= 120m)
      const isOrbitalRod =
        weaponKind === 'kinetic_rod' ||
        att.asset.toLowerCase().includes('orbital_kinetic_rod');
      if (isOrbitalRod && launchPos.y < 120) {
        launchPos.y = 120;
      }

      const isBombDrop = isAirDroppedBombWeapon(weapon, att.asset);
      let launchVelXZ: { x: number; z: number } | undefined;
      if (isBombDrop) {
        const dtV = 0.05;
        const pPrev = getPosAt(att.id, Math.max(0, tFire - dtV));
        const pNext = getPosAt(att.id, Math.min(durationSec, tFire + dtV));
        const span = Math.max(1e-3, Math.min(durationSec, tFire + dtV) - Math.max(0, tFire - dtV));
        let avx = (pNext.x - pPrev.x) / span;
        let avz = (pNext.z - pPrev.z) / span;
        const hSpd = Math.hypot(avx, avz);
        if (hSpd < 1.5) {
          // Ensure aircraft bomb releases carry realistic forward inertia instead of dropping straight down
          const fwdSpd = 12;
          avx = Math.cos(fireYaw) * fwdSpd;
          avz = -Math.sin(fireYaw) * fwdSpd;
        }
        launchVelXZ = { x: avx, z: avz };
      }

      const speed = ord.speed ?? defaultWeaponSpeed(ord.weapon, att.asset);
      const damage = ord.damage ?? defaultWeaponDamage(ord.weapon, att.asset);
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
        tEst = isBombDrop && ord.speed === undefined
          ? tFire + Math.sqrt((2 * Math.max(1.5, launchPos.y - impactPos.y)) / TAC_GRAVITY_MS2)
          : tFire + distance / Math.max(0.1, speed);
        const p = getPosAt(tgt.id, tEst);
        impactPos = { x: p.x, y: p.y + aimHeight, z: p.z };
        distance = Math.hypot(
          impactPos.x - launchPos.x,
          impactPos.y - launchPos.y,
          impactPos.z - launchPos.z,
        );
      }

      const tImpact = isBombDrop && ord.speed === undefined
        ? tFire + Math.sqrt((2 * Math.max(1.5, launchPos.y - impactPos.y)) / TAC_GRAVITY_MS2)
        : tFire + distance / Math.max(0.1, speed);
      const arcHeight = computeWeaponArcHeight(weapon, att.asset, distance);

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
        ...(isBombDrop ? { isBallisticDrop: true, launchVelXZ } : {}),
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

      // Deterministic ballistic ground-intercept with quadratic air drag + gravity (9.81 m/s²) + wind drift
      const solveGroundImpact = (vx: number, vz: number): { dt: number; gx: number; gy: number; gz: number } => {
        const g0 = sampleGroundHeight(terrain, destroyPos.x, destroyPos.z);
        if (destroyPos.y <= g0) {
          return { dt: 0, gx: destroyPos.x, gy: g0, gz: destroyPos.z };
        }
        const stepDt = 0.04;
        const kDrag = 0.022;
        let cx = destroyPos.x;
        let cy = destroyPos.y;
        let cz = destroyPos.z;
        let cvx = vx;
        let cvy = 0;
        let cvz = vz;
        let prevT = 0;
        let prevX = cx;
        let prevZ = cz;
        let prevClear = cy - g0;
        let tSim = 0;
        while (tSim < 20) {
          const rvx = cvx - TAC_GLOBAL_WIND_XZ.x;
          const rvy = cvy;
          const rvz = cvz - TAC_GLOBAL_WIND_XZ.z;
          const spd = Math.hypot(rvx, rvy, rvz);
          const drag = kDrag * spd;
          cvx += -drag * rvx * stepDt;
          cvy += (-TAC_GRAVITY_MS2 - drag * rvy) * stepDt;
          cvz += -drag * rvz * stepDt;
          cx += cvx * stepDt;
          cy += cvy * stepDt;
          cz += cvz * stepDt;
          tSim += stepDt;
          const gH = sampleGroundHeight(terrain, cx, cz);
          const clear = cy - gH;
          if (clear <= 0) {
            const denom = Math.max(1e-5, prevClear - clear);
            const frac = Math.max(0, Math.min(1, prevClear / denom));
            const hitT = prevT + frac * stepDt;
            const gx = prevX + (cx - prevX) * frac;
            const gz = prevZ + (cz - prevZ) * frac;
            const gy = sampleGroundHeight(terrain, gx, gz);
            return { dt: hitT, gx, gy, gz };
          }
          prevT = tSim;
          prevX = cx;
          prevZ = cz;
          prevClear = clear;
        }
        const gy = sampleGroundHeight(terrain, cx, cz);
        return { dt: tSim, gx: cx, gy, gz: cz };
      };

      let solved = solveGroundImpact(driftVx, driftVz);

      // Keep falling wreck cleanly outside every grounded unit's bounding radius + 1.5m clearance
      const wreckRadius = Math.max(2.4, sp.radius || 2.4);
      const groundObstacles: Array<{ x: number; z: number; minClear: number }> = [];
      for (const other of spawns) {
        if (other.id === sp.id) continue;
        if (isAirborneAssetName(other.asset)) continue;
        const oPos = getPosAt(other.id, solved.dt > 0 ? destroyedAt + solved.dt : destroyedAt);
        const oGroundY = sampleGroundHeight(terrain, oPos.x, oPos.z);
        if (oPos.y - oGroundY > 2.2) continue;
        const unitRadius = Math.max(1.8, other.radius || 1.8);
        groundObstacles.push({
          x: oPos.x,
          z: oPos.z,
          minClear: wreckRadius + unitRadius + 1.5,
        });
      }

      if (groundObstacles.length > 0 && solved.dt > 0.05) {
        for (let pass = 0; pass < 6; pass++) {
          let targetX = solved.gx;
          let targetZ = solved.gz;
          let deflected = false;

          for (const obs of groundObstacles) {
            // Check both landing footprint and low-altitude approach (last 45% of dive)
            for (const frac of [0.55, 0.78, 1.0]) {
              const sPos = evalAirCrashAtDt(destroyPos, driftVx, driftVz, solved.dt * frac);
              const sx = sPos.x;
              const sz = sPos.z;
              const dx = sx - obs.x;
              const dz = sz - obs.z;
              const dist = Math.hypot(dx, dz);
              if (dist < obs.minClear) {
                let nx = dx;
                let nz = dz;
                if (dist < 1e-3) {
                  // Dead-center collision: deflect perpendicular to incoming dive vector
                  nx = -driftVz;
                  nz = driftVx;
                  const nl = Math.hypot(nx, nz);
                  if (nl > 1e-3) {
                    nx /= nl;
                    nz /= nl;
                  } else {
                    nx = 1;
                    nz = 0;
                  }
                } else {
                  nx /= dist;
                  nz /= dist;
                }
                const push = obs.minClear + 0.35 - dist;
                targetX += nx * push;
                targetZ += nz * push;
                deflected = true;
                break;
              }
            }
          }

          if (!deflected) break;
          driftVx = (targetX - destroyPos.x) / Math.max(0.2, solved.dt);
          driftVz = (targetZ - destroyPos.z) / Math.max(0.2, solved.dt);
          solved = solveGroundImpact(driftVx, driftVz);
        }
      }

      crashGroundAt = destroyedAt + solved.dt;
      crashGroundPos = { x: solved.gx, y: solved.gy, z: solved.gz };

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

  filters.sort((a, b) => a.t - b.t || a.seq - b.seq);
  xrays.sort((a, b) => a.t - b.t || a.seq - b.seq);
  hudStats.sort((a, b) => a.t - b.t || a.seq - b.seq);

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
    filters,
    xrays,
    hudStats,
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
  const scriptT = Math.max(0, Math.min(timeline.durationSec, Number.isFinite(rawT) ? rawT : 0));

  // Pure deterministic piecewise-linear time warp for XRAY slow-motion windows
  let simT = scriptT;
  let timeScale = 1;
  let activeXray: EvaluatedTacXray | null = null;
  if (timeline.xrays && timeline.xrays.length > 0) {
    let cursor = 0;
    let accumSim = 0;
    for (let i = 0; i < timeline.xrays.length; i++) {
      const xr = timeline.xrays[i];
      const wStart = Math.max(cursor, xr.t);
      const wEnd = xr.t + xr.dur;
      if (wEnd <= cursor) continue;
      if (scriptT <= wStart) {
        accumSim += scriptT - cursor;
        cursor = scriptT;
        break;
      }
      accumSim += wStart - cursor;
      cursor = wStart;
      if (scriptT <= wEnd) {
        const dtIn = scriptT - wStart;
        accumSim += dtIn * xr.slow;
        cursor = scriptT;
        timeScale = xr.slow;
        activeXray = {
          id: xr.id,
          actorId: xr.actorId,
          age: scriptT - xr.t,
          dur: xr.dur,
          slow: xr.slow,
        };
        break;
      }
      accumSim += (wEnd - wStart) * xr.slow;
      cursor = wEnd;
    }
    if (cursor < scriptT) {
      accumSim += scriptT - cursor;
    }
    simT = Math.max(0, Math.min(timeline.durationSec, accumSim));
  }

  // Evaluate kinematic simulation at simT; keep cameras/filters/overlays anchored to scriptT
  const t = simT;

  // Pre-build per-unit kinematics segments cleanly
  const segsByUnit = new Map<string, PosSegment[]>();
  const evadesByUnit = new Map<string, Array<{ tStart: number; fx: string }>>();
  const dropsByUnit = new Map<string, DropInInterval[]>();
  const ordersByUnit = new Map<string, TacOrder[]>();

  for (const sp of timeline.spawns) {
    segsByUnit.set(sp.id, []);
    evadesByUnit.set(sp.id, []);
    dropsByUnit.set(sp.id, []);
    ordersByUnit.set(sp.id, []);
  }

  for (const ord of timeline.orders) {
    ordersByUnit.get(ord.actorId)?.push(ord);
    if (ord.kind === 'EVADE') {
      evadesByUnit.get(ord.actorId)?.push({ tStart: ord.t, fx: ord.fx ?? 'flare' });
    }
    if (ord.kind === 'DROP_IN') {
      const sp = timeline.spawnMap[ord.actorId];
      const segs = segsByUnit.get(ord.actorId)!;
      const evs = evadesByUnit.get(ord.actorId)!;
      const drops = dropsByUnit.get(ord.actorId)!;
      const curPos = sampleUnitPositionFromSegments(sp, segs, evs, timeline.terrain, ord.t, drops);
      drops.push({
        tStart: ord.t,
        dur: Math.max(0.05, ord.dur ?? 0.6),
        height: Math.max(0, ord.height ?? 45),
        landX: curPos.x,
        landZ: curPos.z,
      });
    } else if (ord.kind === 'MOVE' || ord.kind === 'FLY_TO') {
      const sp = timeline.spawnMap[ord.actorId];
      const dMetaOrd = timeline.unitDestructions[ord.actorId];
      const cancelAtDestroy =
        Boolean(dMetaOrd) && (ord.kind === 'FLY_TO' || isAirborneAssetName(sp.asset));
      if (cancelAtDestroy && ord.t >= dMetaOrd.destroyedAt) {
        // Aircraft destroyed: cancel any queued FLY_TO / MOVE target immediately
        continue;
      }
      const segs = segsByUnit.get(ord.actorId)!;
      const evs = evadesByUnit.get(ord.actorId)!;
      const drops = dropsByUnit.get(ord.actorId)!;
      const curPos = sampleUnitPositionFromSegments(sp, segs, evs, timeline.terrain, ord.t, drops);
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
      const segEnd = ord.t + moveDur;
      if (cancelAtDestroy && segEnd > dMetaOrd.destroyedAt) {
        const clampedSeg: PosSegment = {
          tStart: ord.t,
          tEnd: segEnd,
          from: curPos,
          to: dest,
          yawFacingMove,
          airborne,
          rollHint: ord.rollRad,
        };
        segs.push(clampedSeg);
        const stopPos = sampleUnitPositionFromSegments(sp, segs, evs, timeline.terrain, dMetaOrd.destroyedAt, drops);
        clampedSeg.tEnd = dMetaOrd.destroyedAt;
        clampedSeg.to = stopPos;
      } else {
        segs.push({
          tStart: ord.t,
          tEnd: segEnd,
          from: curPos,
          to: dest,
          yawFacingMove,
          airborne,
          rollHint: ord.rollRad,
        });
      }
    } else if (ord.kind === 'HOLD' || ord.kind === 'EXPLODE') {
      const sp = timeline.spawnMap[ord.actorId];
      const segs = segsByUnit.get(ord.actorId)!;
      const evs = evadesByUnit.get(ord.actorId)!;
      const drops = dropsByUnit.get(ord.actorId)!;
      const prev = segs[segs.length - 1];
      if (prev && prev.tEnd > ord.t) {
        prev.to = sampleUnitPositionFromSegments(sp, segs, evs, timeline.terrain, ord.t, drops);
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
      dropsByUnit.get(id) ?? [],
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

    const dMetaYaw = timeline.unitDestructions[sp.id];
    for (let i = 0; i < uOrders.length; i++) {
      const ord = uOrders[i];
      if (ord.t > t) break;
      if (spAirborne && dMetaYaw && ord.t >= dMetaYaw.destroyedAt) {
        activeOrder = 'HOLD';
        break;
      }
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
    let aimYawDeltaRad = 0;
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
        aimYawDeltaRad = wrapAngleRad(targetYaw - yawRad) * smooth01(aimDt / 0.25);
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
      const steppedB = integrateQuadraticDrag(
        brokenPos,
        { x: exVx, y: exVy, z: exVz },
        dtB,
        0.045,
        TAC_GRAVITY_MS2,
        TAC_GLOBAL_WIND_XZ,
      );
      const dx = steppedB.pos.x;
      const dz = steppedB.pos.z;
      const gY = sampleGroundHeight(timeline.terrain, dx, dz);
      const rawY = steppedB.pos.y;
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
        // Ballistic crash curve with quadratic drag, wind drift, nose-down pitch, and rolling spin
        crashDt = dtRaw;
        const cPos = evalAirCrashAtDt(dMeta.destroyPos, crashVx, crashVz, dtRaw);
        const groundY = sampleGroundHeight(timeline.terrain, cPos.x, cPos.z);
        const cy = Math.max(groundY, cPos.y);
        finalPos = { x: cPos.x, y: cy, z: cPos.z };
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

    // Continuous rolling-terrain grounding & gentle surface-normal pitch/roll alignment
    const unitDropListCheck = dropsByUnit.get(sp.id) ?? [];
    const inActiveDrop = unitDropListCheck.some((d) => t >= d.tStart && t < d.tStart + d.dur);
    if (
      !spAirborne &&
      !spBoat &&
      !isAirCrash &&
      !inActiveDrop &&
      (timeline.terrain === 'desert_dunes' ||
        timeline.terrain === 'snow_ridges' ||
        timeline.terrain === 'muddy_plains' ||
        timeline.terrain === 'beach_coast')
    ) {
      finalPos.y = sampleGroundHeight(timeline.terrain, finalPos.x, finalPos.z);
      const nrm = sampleGroundNormal(timeline.terrain, finalPos.x, finalPos.z);
      const fwdX = Math.cos(yawRad);
      const fwdZ = -Math.sin(yawRad);
      const rightX = Math.sin(yawRad);
      const rightZ = Math.cos(yawRad);
      const slopePitch = -(nrm.x * fwdX + nrm.z * fwdZ);
      const slopeRoll = nrm.x * rightX + nrm.z * rightZ;
      pitchRad += Math.max(-0.28, Math.min(0.28, slopePitch));
      rollRad += Math.max(-0.28, Math.min(0.28, slopeRoll));
    }

    const damaged = (hp > 0 && hp < 60) || wingBroken || (!alive && spBoat);

    let unitSpeed = 0;
    if (alive && !crashGrounded) {
      const sDt = 0.05;
      const t0 = t >= sDt ? t - sDt : t;
      const t1 = t >= sDt ? t : Math.min(timeline.durationSec, t + sDt);
      const spanDt = t1 - t0;
      if (spanDt > 1e-4) {
        const p0 = getPos(sp.id, t0);
        const p1 = getPos(sp.id, t1);
        unitSpeed = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z) / spanDt;
      }

      // Automatic aircraft turn-bank coupling: bank wings into turns proportional to turnRate * speed
      if (spAirborne && !isAirCrash && unitSpeed > 1.5) {
        const bDt = 0.08;
        const tb0 = Math.max(0, t - bDt);
        const tbMid = Math.max(tb0 + 0.02, Math.min(timeline.durationSec - 0.02, t));
        const tb1 = Math.min(timeline.durationSec, t + bDt);
        const pa = getPos(sp.id, tb0);
        const pb = getPos(sp.id, tbMid);
        const pc = getPos(sp.id, tb1);
        const vax = pb.x - pa.x;
        const vaz = pb.z - pa.z;
        const vbx = pc.x - pb.x;
        const vbz = pc.z - pb.z;
        if (Math.hypot(vax, vaz) > 0.08 && Math.hypot(vbx, vbz) > 0.08 && tb1 - tb0 > 0.04) {
          const yawA = Math.atan2(-vaz, vax);
          const yawB = Math.atan2(-vbz, vbx);
          const turnRate = wrapAngleRad(yawB - yawA) / ((tb1 - tb0) * 0.5);
          const autoBank = Math.max(-0.78, Math.min(0.78, -turnRate * unitSpeed * 0.042));
          rollRad += autoBank;
        }
      }
    }

    const visible = sp.spawnAt === undefined || t >= sp.spawnAt - 1e-6;
    let explodedAmount = 0;
    let explodedSpread: number | undefined;
    let hadExplodeOrder = false;
    for (let i = 0; i < uOrders.length; i++) {
      const ord = uOrders[i];
      if (ord.kind !== 'EXPLODE_VIEW' && ord.kind !== 'ASSEMBLE') continue;
      if (ord.spread !== undefined) explodedSpread = ord.spread;
      const dur = Math.max(0.05, ord.dur ?? 1.2);
      if (ord.kind === 'EXPLODE_VIEW') {
        hadExplodeOrder = true;
        if (t >= ord.t) {
          const u = smooth01((t - ord.t) / dur);
          explodedAmount = explodedAmount + (1 - explodedAmount) * u;
        }
      } else {
        // ASSEMBLE with no preceding EXPLODE_VIEW acts as a clean 1 -> 0 build reveal
        if (!hadExplodeOrder && t < ord.t) {
          explodedAmount = 1;
        } else if (t >= ord.t) {
          const u = smooth01((t - ord.t) / dur);
          const startAmt = hadExplodeOrder ? explodedAmount : 1;
          explodedAmount = startAmt * (1 - u);
        }
      }
    }

    let dropTouchdownAge: number | null = null;
    const unitDropList = dropsByUnit.get(sp.id);
    if (unitDropList && unitDropList.length > 0) {
      for (let di = 0; di < unitDropList.length; di++) {
        const tLand = unitDropList[di].tStart + unitDropList[di].dur;
        const age = t - tLand;
        if (age >= 0 && age <= 0.26) {
          if (dropTouchdownAge === null || age < dropTouchdownAge) {
            dropTouchdownAge = age;
          }
        }
      }
    }

    // Clamp non-orbital units inside expanded ±400m ground / ±150m sky ceiling bounds
    if (timeline.terrain !== 'orbital_earth') {
      finalPos = {
        x: Math.max(-TAC_ARENA_HALF_M, Math.min(TAC_ARENA_HALF_M, finalPos.x)),
        y: Math.min(TAC_SKY_CEILING_M, finalPos.y),
        z: Math.max(-TAC_ARENA_HALF_M, Math.min(TAC_ARENA_HALF_M, finalPos.z)),
      };
    }

    let moveLeanPitch = 0;
    let moveLeanRoll = 0;
    if (alive && !crashGrounded) {
      const aDt = 0.08;
      const tPrev = Math.max(0, t - aDt);
      const tNext = Math.min(timeline.durationSec, t + aDt);
      const dt1 = t - tPrev;
      const dt2 = tNext - t;
      if (dt1 > 1e-4 && dt2 > 1e-4) {
        const pPrev = getPos(sp.id, tPrev);
        const pCurr = getPos(sp.id, t);
        const pNext = getPos(sp.id, tNext);
        const vx1 = (pCurr.x - pPrev.x) / dt1;
        const vz1 = (pCurr.z - pPrev.z) / dt1;
        const vx2 = (pNext.x - pCurr.x) / dt2;
        const vz2 = (pNext.z - pCurr.z) / dt2;
        const span = 0.5 * (dt1 + dt2);
        const ax = (vx2 - vx1) / span;
        const az = (vz2 - vz1) / span;
        if (unitSpeed > 0.04 || Math.hypot(ax, az) > 0.35) {
          const fwdX = Math.cos(yawRad);
          const fwdZ = -Math.sin(yawRad);
          const rightX = Math.sin(yawRad);
          const rightZ = Math.cos(yawRad);
          const aFwd = ax * fwdX + az * fwdZ;
          const aLat = ax * rightX + az * rightZ;
          const maxPitch = spAirborne ? 0.14 : 0.12;
          const maxRoll = spAirborne ? 0.28 : 0.14;
          // Squat nose up on hard acceleration, dive nose down on braking; roll outward on high-speed turns
          moveLeanPitch = Math.max(-maxPitch, Math.min(maxPitch, aFwd * (spAirborne ? 0.01 : 0.018)));
          moveLeanRoll = Math.max(-maxRoll, Math.min(maxRoll, -aLat * (spAirborne ? 0.018 : 0.02)));
        }
      }
    }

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
      activeOrder: isAirCrash || !alive ? 'HOLD' : activeOrder,
      speed: unitSpeed,
      visible,
      explodedAmount: Math.max(0, Math.min(1, explodedAmount)),
      explodedSpread,
      aimYawDeltaRad,
      dropTouchdownAge,
      moveLeanPitch,
      moveLeanRoll,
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
      } else if (imp.isBallisticDrop && imp.launchVelXZ) {
        // Real forward-velocity bomb drop under 9.81 m/s² gravity, smoothly guided to target at u=1
        const bx = p0.x + imp.launchVelXZ.x * fireAge;
        const bz = p0.z + imp.launchVelXZ.z * fireAge;
        const endFreeX = p0.x + imp.launchVelXZ.x * flightDur;
        const endFreeZ = p0.z + imp.launchVelXZ.z * flightDur;
        const blendXZ = u * u;
        const px = bx + (p1.x - endFreeX) * blendXZ;
        const pz = bz + (p1.z - endFreeZ) * blendXZ;

        const gDrop = 0.5 * TAC_GRAVITY_MS2 * fireAge * fireAge;
        const endDrop = 0.5 * TAC_GRAVITY_MS2 * flightDur * flightDur;
        const freeY = p0.y - gDrop;
        const endFreeY = p0.y - endDrop;
        const py = freeY + (p1.y - endFreeY) * u;

        pos = { x: px, y: py, z: pz };
        vx = imp.launchVelXZ.x + (2 * u * (p1.x - endFreeX)) / flightDur;
        vy = -TAC_GRAVITY_MS2 * fireAge + (p1.y - endFreeY) / flightDur;
        vz = imp.launchVelXZ.z + (2 * u * (p1.z - endFreeZ)) / flightDur;
      } else {
        // Subtle aerodynamic drag shaping for shells & terminal-velocity acceleration for kinetic rods
        // while keeping launchPos (u=0) and impactPos (u=1) strictly exact.
        const isShellArc = imp.weaponKind === 'shell' || imp.weaponKind === 'apfsds';
        const isRodDrop = imp.weaponKind === 'kinetic_rod';
        const uEff = isRodDrop ? Math.pow(u, 1.18) : u;
        const duDt = isRodDrop
          ? (1.18 * Math.pow(Math.max(1e-3, u), 0.18)) / flightDur
          : 1 / flightDur;
        const dragSkew = isShellArc ? 0.85 + 0.3 * uEff : 1;
        const arc = imp.arcHeight * 4 * uEff * (1 - uEff) * dragSkew;
        pos = {
          x: p0.x + (p1.x - p0.x) * uEff,
          y: p0.y + (p1.y - p0.y) * uEff + arc,
          z: p0.z + (p1.z - p0.z) * uEff,
        };
        const dArcDu =
          imp.arcHeight *
          4 *
          ((1 - 2 * uEff) * dragSkew + (isShellArc ? 0.3 * uEff * (1 - uEff) : 0));
        vx = (p1.x - p0.x) * duDt;
        vy = (p1.y - p0.y) * duDt + dArcDu * duDt;
        vz = (p1.z - p0.z) * duDt;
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

  // 1) Radial ground shockwave rings on IMPACT, EXPLODE, and CRASH_IMPACT fading over 0.45s
  const shockwaves: EvaluatedTacShockwave[] = [];
  for (const ev of timeline.damageEvents) {
    if (ev.fx?.toUpperCase() === 'SPLASH') continue;
    const isShock =
      ev.kind === 'impact' ||
      ev.kind === 'explode' ||
      ev.damage >= 60 ||
      ev.fx === 'CRASH_IMPACT';
    if (!isShock) continue;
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
    const isGroundHit = ev.fx === 'CRASH_IMPACT' || ev.pos.y <= gY + 2.6;
    if (!isGroundHit) continue;
    scorchMarks.push({
      id: `sc_${ev.id}`,
      pos: { x: ev.pos.x, y: gY, z: ev.pos.z },
      scale: ev.fx === 'CRASH_IMPACT' ? 2.15 : Math.max(1.0, ev.scale * 1.35),
      age: t - ev.t,
    });
  }

  // 3b) Deterministic tumbling detached debris chunks ejected on EXPLODE / CRASH_IMPACT
  const hashStr = (s: string): number => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };
  for (const ev of timeline.damageEvents) {
    if (ev.fx?.toUpperCase() === 'SPLASH') continue;
    const isHeavy = ev.kind === 'explode' || ev.fx === 'EXPLODE' || ev.fx === 'CRASH_IMPACT' || ev.damage >= 60;
    if (!isHeavy) continue;
    const age = t - ev.t;
    if (age < 0 || age > 9.0) continue;
    const baseSeed = hashStr(ev.id);
    const chunkCount = 6;
    const g = TAC_GRAVITY_MS2;
    const startY = Math.max(ev.pos.y, sampleGroundHeight(timeline.terrain, ev.pos.x, ev.pos.z) + 0.4);
    for (let c = 0; c < chunkCount; c++) {
      const s1 = ((Math.imul(baseSeed ^ (c * 2654435761), 1597334677) >>> 0) % 1000) / 1000;
      const s2 = ((Math.imul(baseSeed ^ ((c + 11) * 2246822519), 3266489917) >>> 0) % 1000) / 1000;
      const s3 = ((Math.imul(baseSeed ^ ((c + 29) * 3266489917), 668265263) >>> 0) % 1000) / 1000;
      const angle = (c / chunkCount) * Math.PI * 2 + (s1 - 0.5) * 0.7;
      const speedH = 3.6 + s2 * 8.4;
      const vx0 = Math.cos(angle) * speedH;
      const vz0 = Math.sin(angle) * speedH;
      const vy0 = 5.4 + s3 * 7.6;
      const kChunkDrag = 0.055 + s1 * 0.035;

      // Integrate quadratic air drag + gravity (9.81 m/s²) + gentle wind drift
      const dragRes = integrateQuadraticDrag(
        { x: ev.pos.x, y: startY, z: ev.pos.z },
        { x: vx0, y: vy0, z: vz0 },
        age,
        kChunkDrag,
        g,
        TAC_GLOBAL_WIND_XZ,
      );
      let px = dragRes.pos.x;
      let pz = dragRes.pos.z;
      let py = dragRes.pos.y;
      const groundY = sampleGroundHeight(timeline.terrain, px, pz);
      let grounded = false;
      let rotScale = age;

      if (py <= groundY + 0.16 && age > 0.1) {
        // Approximate bounce with air-damped energy loss
        const impactRes = integrateQuadraticDrag(
          { x: ev.pos.x, y: startY, z: ev.pos.z },
          { x: vx0, y: vy0, z: vz0 },
          Math.max(0.08, age - 0.04),
          kChunkDrag,
          g,
          TAC_GLOBAL_WIND_XZ,
        );
        const vImpact = Math.max(0, -impactRes.vel.y) * 0.34;
        if (vImpact > 0.9 && age < 3.6) {
          py = groundY + 0.16 + Math.min(1.1, vImpact * 0.08);
          rotScale = age * 0.55;
        } else {
          py = groundY + 0.16;
          grounded = true;
          rotScale = Math.min(age, 1.8);
        }
      }

      // Secondary radial blast falloff push (1 / d² clamped) from any other nearby explosion
      const otherBlasts: Array<{ pos: Vec3; age: number; scale?: number; durationSec?: number }> = [];
      for (let bi = 0; bi < timeline.damageEvents.length; bi++) {
        const bEv = timeline.damageEvents[bi];
        if (bEv.id === ev.id || bEv.fx?.toUpperCase() === 'SPLASH') continue;
        const bAge = t - bEv.t;
        if (bAge < 0 || bAge > 3.2) continue;
        const bHeavy = bEv.kind === 'explode' || bEv.fx === 'EXPLODE' || bEv.fx === 'CRASH_IMPACT' || bEv.damage >= 50;
        if (!bHeavy) continue;
        otherBlasts.push({ pos: bEv.pos, age: bAge, scale: bEv.scale, durationSec: 3.2 });
      }
      if (otherBlasts.length > 0) {
        const push = computeBlastImpulse({ x: px, y: py, z: pz }, t, otherBlasts, 36, 9.5);
        px += push.x * 0.42;
        py = Math.max(groundY + 0.16, py + push.y * 0.32);
        pz += push.z * 0.42;
      }

      debrisPieces.push({
        id: `chunk_${ev.id}_${c}`,
        unitId: ev.actorId,
        part: 'chunk',
        pos: { x: px, y: Math.max(groundY + 0.14, py), z: pz },
        rot: {
          x: s1 * 6 + rotScale * (4.2 + s2 * 5.5),
          y: s2 * 6 + rotScale * (3.1 + s3 * 4.2),
          z: s3 * 6 + rotScale * (5.0 + s1 * 4.8),
        },
        age,
        grounded,
        scale: 0.65 + s3 * 1.15,
      });
    }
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
    if (!u || !u.alive || !u.visible) continue;
    const dMeta = timeline.unitDestructions[sp.id];
    if (dMeta && t >= dMeta.destroyedAt) continue;

    // Emit radial terrain-matched dust burst on DROP_IN touchdown
    const unitDrops = dropsByUnit.get(sp.id) ?? [];
    for (let dIdx = 0; dIdx < unitDrops.length; dIdx++) {
      const dr = unitDrops[dIdx];
      const tLand = dr.tStart + dr.dur;
      const landAge = t - tLand;
      if (landAge >= 0 && landAge <= 0.85) {
        const gY = sampleGroundHeight(timeline.terrain, dr.landX, dr.landZ);
        const frac = landAge / 0.85;
        const ringCount = 10;
        for (let k = 0; k < ringCount; k++) {
          const ang = (k / ringCount) * Math.PI * 2 + dIdx * 0.4;
          const dist = 0.8 + frac * 5.2;
          dustPuffs.push({
            id: `dropdust_${sp.id}_${dIdx}_${k}`,
            pos: {
              x: dr.landX + Math.cos(ang) * dist,
              y: gY + 0.35 + frac * 1.4,
              z: dr.landZ + Math.sin(ang) * dist,
            },
            age: landAge,
            size: 1.0 + frac * 1.9,
            opacity: Math.max(0, (1 - frac) * 0.58),
            colorHex: dustColorHex,
          });
        }
        shockwaves.push({
          id: `dropsw_${sp.id}_${dIdx}`,
          actorId: sp.id,
          pos: { x: dr.landX, y: gY + 0.08, z: dr.landZ },
          age: landAge,
          durationSec: 0.48,
          scale: 1.25,
        });
      }
    }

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

  // Active cinematic FILTER cue (holds until dur elapses or next FILTER overrides; NONE clears)
  let activeFilter: EvaluatedTacFilter | null = null;
  if (timeline.filters && timeline.filters.length > 0) {
    let matched: TacFilterCue | null = null;
    for (let i = 0; i < timeline.filters.length; i++) {
      const flt = timeline.filters[i];
      if (flt.t > scriptT) break;
      if (flt.dur === undefined || scriptT <= flt.t + flt.dur) {
        matched = flt;
      }
    }
    if (matched && matched.mode !== 'NONE') {
      activeFilter = {
        id: matched.id,
        mode: matched.mode,
        age: Math.max(0, scriptT - matched.t),
        dur: matched.dur ?? null,
      };
    }
  }

  // Active HUD_STAT live counter (smoothly ticks from previous value to target value on each update)
  let activeHudStat: EvaluatedTacHudStat | null = null;
  if (timeline.hudStats && timeline.hudStats.length > 0) {
    let prevValue = 0;
    let activeCue: TacHudStatCue | null = null;
    for (let i = 0; i < timeline.hudStats.length; i++) {
      const hs = timeline.hudStats[i];
      if (hs.t > scriptT) break;
      if (hs.clear) {
        activeCue = null;
        prevValue = 0;
      } else {
        if (activeCue) prevValue = activeCue.value;
        activeCue = hs;
      }
    }
    if (activeCue) {
      const age = Math.max(0, scriptT - activeCue.t);
      const u = Math.min(1, age / Math.max(0.12, activeCue.tickDur));
      const easeOut = 1 - Math.pow(1 - u, 3);
      const displayValue = prevValue + (activeCue.value - prevValue) * easeOut;
      activeHudStat = {
        id: activeCue.id,
        label: activeCue.label,
        fromValue: prevValue,
        toValue: activeCue.value,
        displayValue,
        prefix: activeCue.prefix,
        suffix: activeCue.suffix,
        progress: u,
      };
    }
  }

  // Active GMTI Radar 2D sweep overlay + wet brown/blue LENS_SMEAR + optional VOX_MAP
  let activeRadar: EvaluatedTacRadar | null = null;
  let activeLensSmear: EvaluatedTacLensSmear | null = null;
  let activeVoxMap: EvaluatedTacVoxMap | null = null;
  for (const ov of timeline.overlays) {
    const age = scriptT - ov.t;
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
      } else if (ov.kind === 'VOX_MAP' && ov.voxMapSpec) {
        const fadeIn = Math.min(1, age / 0.35);
        const fadeOut = Math.min(1, (ov.dur - age) / 0.35);
        activeVoxMap = {
          id: ov.id,
          spec: ov.voxMapSpec,
          age,
          dur: ov.dur,
          opacity: Math.max(0, Math.min(fadeIn, fadeOut)),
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
          size: co.size ?? 'md',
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

  // Active camera cue at timestamp scriptT (never delayed by XRAY slow-mo warps)
  let activeCam = timeline.cameras[0];
  for (let i = 0; i < timeline.cameras.length; i++) {
    if (timeline.cameras[i].t <= scriptT) activeCam = timeline.cameras[i];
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
        (ev.kind === 'impact' || ev.kind === 'explode' || ev.damage >= 60 || ev.fx === 'CRASH_IMPACT') &&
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

  let latestDropSec = -999;
  for (const sp of timeline.spawns) {
    const u = units[sp.id];
    if (!u || !u.visible) continue;
    const unitDrops = dropsByUnit.get(sp.id) ?? [];
    for (let i = 0; i < unitDrops.length; i++) {
      const tLand = unitDrops[i].tStart + unitDrops[i].dur;
      if (t >= tLand && tLand > latestDropSec) latestDropSec = tLand;
    }
  }
  const hasRecentDrop = latestDropSec > -100 && t - latestDropSec <= 0.42;

  const impFb = evalImpactFeedback(
    t,
    hasRecentCrash
      ? latestCrashSec
      : hasRecentMajor
        ? latestMajorSec
        : hasRecentDrop
          ? latestDropSec
          : latestImpSec > -100 && t - latestImpSec <= 0.65
            ? latestImpSec
            : activeCam.preset === 'IMPACT_SHAKE'
              ? activeCam.t
              : -999,
    TAC_MAJOR_HITSTOP_SEC,
    hasRecentCrash ? 0.58 : hasRecentDrop ? 0.42 : TAC_MAJOR_SHOCKWAVE_DUR_SEC,
    hasRecentCrash
      ? 0.46
      : hasRecentMajor
        ? 0.34
        : hasRecentDrop
          ? 0.28
          : activeCam.preset === 'IMPACT_SHAKE'
            ? 0.36
            : 0.24,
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
      // Strictly lock to the exact missile fired by primaryId when specified (never hijack another launcher's missile)
      const matchingProjs = activeCam.primaryId
        ? projectiles.filter(
            (p) =>
              p.attackerId === activeCam.primaryId &&
              (!activeCam.secondaryId || p.targetId === activeCam.secondaryId),
          )
        : projectiles;
      const activeProj =
        matchingProjs.length > 0
          ? matchingProjs.reduce((best, cur) => (cur.tFire >= best.tFire ? cur : best), matchingProjs[0])
          : undefined;

      if (activeProj) {
        const pd = activeProj.dir;
        const projSpan = 3.0;
        const distForHeight = Math.max(5.5, (projSpan * 0.5) / tanHalfV);
        const distForWidth = (projSpan * 0.65) / tanHalfH;
        const dist = Math.max(distForHeight, distForWidth);
        const tgtFocus = uB ? fB : activeProj.impactPos;
        camPos = {
          x: activeProj.pos.x - pd.x * dist + rightAB.x * Math.min(1.8, dist * 0.16),
          y: Math.max(activeProj.pos.y + 2.8, 4.2),
          z: activeProj.pos.z - pd.z * dist + rightAB.z * Math.min(1.8, dist * 0.16),
        };
        camTarget = {
          x: activeProj.pos.x * 0.72 + tgtFocus.x * 0.28,
          y: activeProj.pos.y * 0.72 + tgtFocus.y * 0.28,
          z: activeProj.pos.z * 0.72 + tgtFocus.z * 0.28,
        };
      } else {
        const span = 5.2;
        const distForHeight = Math.max(8.5, (span * 0.5) / tanHalfV);
        const distForWidth = (span * 0.65) / tanHalfH;
        const dist = Math.max(distForHeight, distForWidth);
        camPos = {
          x: fA.x - fwdA.x * dist + rightA.x * Math.min(2.4, dist * 0.18),
          y: Math.max(fA.y + 3.4, 4.6),
          z: fA.z - fwdA.z * dist + rightA.z * Math.min(2.4, dist * 0.18),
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
      const span = 6.2;
      const distForHeight = Math.max(9.0, (span * 0.5) / tanHalfV);
      const distForWidth = (span * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth);
      const sweep = -3.8 + Math.min(4.0, tSinceCut) * 1.9;
      camPos = {
        x: fA.x + rightA.x * dist + fwdA.x * sweep,
        y: Math.max(fA.y + 3.2, 4.8),
        z: fA.z + rightA.z * dist + fwdA.z * sweep,
      };
      camTarget = fA;
      break;
    }
    case 'TOPDOWN': {
      const hasExplicitSecondary = Boolean(activeCam.secondaryId && units[activeCam.secondaryId]);
      if (hasExplicitSecondary && uB) {
        const mid: Vec3 = {
          x: (fA.x + fB.x) * 0.5,
          y: (fA.y + fB.y) * 0.5,
          z: (fA.z + fB.z) * 0.5,
        };
        const pairSpan = Math.max(distAB, 6.0);
        const distForHeight = Math.max(14.0, (pairSpan * 0.55) / tanHalfV);
        const distForWidth = (pairSpan * 0.65) / tanHalfH;
        const alt = Math.max(distForHeight, distForWidth);
        camPos = { x: mid.x, y: alt, z: mid.z + Math.max(2.6, alt * 0.14) };
        camTarget = mid;
      } else {
        // Single-unit TOPDOWN: frame ONLY uA and nearby friendly base units, never distant off-map enemies
        const clusterRadius = uA && uA.team === 'prop' ? 12.0 : 14.0;
        const cluster: Vec3[] = [fA];
        if (uA) {
          for (const u of unitList) {
            if (u.id === uA.id) continue;
            if (u.team !== uA.team) continue;
            const dH = Math.hypot(u.pos.x - uA.pos.x, u.pos.z - uA.pos.z);
            if (dH <= clusterRadius) {
              cluster.push(unitFocus(u, u.pos));
            }
          }
        }
        let sumX = 0;
        let sumY = 0;
        let sumZ = 0;
        for (const p of cluster) {
          sumX += p.x;
          sumY += p.y;
          sumZ += p.z;
        }
        const mid: Vec3 = {
          x: sumX / cluster.length,
          y: sumY / cluster.length,
          z: sumZ / cluster.length,
        };
        let maxR = 3.0;
        for (const p of cluster) {
          const r = Math.hypot(p.x - mid.x, p.z - mid.z);
          if (r > maxR) maxR = r;
        }
        const pairSpan = Math.max(6.0, maxR * 2 + 2.4);
        const distForHeight = Math.max(14.0, (pairSpan * 0.55) / tanHalfV);
        const distForWidth = (pairSpan * 0.65) / tanHalfH;
        const alt = Math.max(distForHeight, distForWidth);
        camPos = { x: mid.x, y: alt, z: mid.z + Math.max(2.6, alt * 0.14) };
        camTarget = mid;
      }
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
    case 'ORBIT_360': {
      // Pure world-space 360 orbit around stationary primaryId (never inherits unit yaw)
      const span = 6.2;
      const distForHeight = Math.max(9.0, (span * 0.52) / tanHalfV);
      const distForWidth = (span * 0.65) / tanHalfH;
      const dist = Math.max(distForHeight, distForWidth);
      const degPerSec = activeCam.speed ?? 36;
      const orbitAng = ((scriptT - activeCam.t) * degPerSec * Math.PI) / 180;
      camPos = {
        x: fA.x + Math.sin(orbitAng) * dist,
        y: fA.y + Math.max(2.8, dist * 0.28),
        z: fA.z + Math.cos(orbitAng) * dist,
      };
      camTarget = fA;
      break;
    }
    case 'MISSILE_CAM': {
      // Attach tight behind the active projectile fired by primaryId, holding 0.25s flash+shake on impact
      const launcherId = activeCam.primaryId;
      const activeProj =
        projectiles.find((p) => !launcherId || p.attackerId === launcherId) ?? projectiles[0];
      if (activeProj) {
        const pd = activeProj.dir;
        camPos = {
          x: activeProj.pos.x - pd.x * 2.8,
          y: activeProj.pos.y - pd.y * 2.8 + 0.72,
          z: activeProj.pos.z - pd.z * 2.8,
        };
        camTarget = {
          x: activeProj.pos.x + pd.x * 8.5,
          y: activeProj.pos.y + pd.y * 8.5,
          z: activeProj.pos.z + pd.z * 8.5,
        };
      } else {
        let heldImp: TacDerivedImpact | null = null;
        for (let i = timeline.derivedImpacts.length - 1; i >= 0; i--) {
          const imp = timeline.derivedImpacts[i];
          if (launcherId && imp.attackerId !== launcherId) continue;
          const post = t - imp.tImpact;
          if (post >= 0 && post <= 0.25) {
            heldImp = imp;
            break;
          }
        }
        if (heldImp) {
          const dx = heldImp.impactPos.x - heldImp.launchPos.x;
          const dy = heldImp.impactPos.y - heldImp.launchPos.y;
          const dz = heldImp.impactPos.z - heldImp.launchPos.z;
          const dLen = Math.max(1e-4, Math.hypot(dx, dy, dz));
          const ux = dx / dLen;
          const uy = dy / dLen;
          const uz = dz / dLen;
          const post = t - heldImp.tImpact;
          const jAmp = Math.max(0, 1 - post / 0.25) * 0.42;
          camPos = {
            x: heldImp.impactPos.x - ux * 4.2 + Math.sin(scriptT * 53) * jAmp,
            y: heldImp.impactPos.y - uy * 4.2 + 1.85 + Math.cos(scriptT * 47) * jAmp,
            z: heldImp.impactPos.z - uz * 4.2 + Math.sin(scriptT * 41) * jAmp,
          };
          camTarget = heldImp.impactPos;
        } else {
          // Fallback before launch: tight shoulder view behind launcher toward target
          const dir = uB ? dirABHoriz : fwdA;
          camPos = {
            x: fA.x - dir.x * 4.8,
            y: fA.y + 1.85,
            z: fA.z - dir.z * 4.8,
          };
          camTarget = {
            x: fA.x + dir.x * 10,
            y: fA.y + 0.5,
            z: fA.z + dir.z * 10,
          };
        }
      }
      break;
    }
    case 'MAP_ZOOM': {
      // Smoothly pull camera vertically up to flat top-down tactical map view
      const targetHeight = Math.max(30, activeCam.height ?? 160);
      const startHeight = Math.max(18, targetHeight * 0.26);
      const zoomU = Math.max(0, Math.min(1, (scriptT - activeCam.t) / 1.25));
      const easeU = 1 - Math.pow(1 - zoomU, 3);
      const alt = startHeight + (targetHeight - startHeight) * easeU;
      camPos = { x: fA.x, y: fA.y + alt, z: fA.z + Math.max(0.05, alt * 0.012) };
      camTarget = { x: fA.x, y: fA.y, z: fA.z };
      break;
    }
  }

  // Lightweight deterministic handheld jitter while BODYCAM filter is active
  if (activeFilter?.mode === 'BODYCAM') {
    const jx = Math.sin(scriptT * 11.7) * 0.08 + Math.sin(scriptT * 23.3) * 0.035;
    const jy = Math.cos(scriptT * 13.1) * 0.09 + Math.sin(scriptT * 19.7) * 0.03;
    const jz = Math.sin(scriptT * 9.3) * 0.06;
    camPos = { x: camPos.x + jx, y: camPos.y + jy, z: camPos.z + jz };
    camTarget = { x: camTarget.x + jx * 0.45, y: camTarget.y + jy * 0.45, z: camTarget.z + jz * 0.45 };
  }

  // Apply 0.06s hitstop + 0.45s decaying punch-in/shake pulse on major impacts, crashes & DROP_IN slams
  if (hasRecentMajor || hasRecentCrash || hasRecentDrop) {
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

  // Keep CHASE and FLYBY cameras safely outside unit, fence, pole, and watchtower bounding radii
  if (activeCam.preset === 'CHASE' || activeCam.preset === 'FLYBY') {
    for (const u of unitList) {
      const idOrAsset = `${u.asset} ${u.id}`.toLowerCase();
      let boundR = 3.6;
      let boundH = 3.2;
      if (/(tower|mast|floodlight|crane|antenna|pole|light)/.test(idOrAsset)) {
        boundR = 4.6;
        boundH = 8.5;
      } else if (/(shelter|hangar|building|radome|casemate|bunker|has)/.test(idOrAsset)) {
        boundR = 5.4;
        boundH = 6.2;
      } else if (/(fence|wall|barrier|gate|container|hesco|sandbag)/.test(idOrAsset)) {
        boundR = 4.2;
        boundH = 4.2;
      }
      const dx = camPos.x - u.pos.x;
      const dz = camPos.z - u.pos.z;
      const distH = Math.hypot(dx, dz);
      const minR = boundR + 1.0;
      const topY = u.pos.y + boundH + 1.2;
      if (distH < minR && camPos.y < topY) {
        if (distH > 1e-3) {
          camPos.x = u.pos.x + (dx / distH) * minR;
          camPos.z = u.pos.z + (dz / distH) * minR;
        } else {
          camPos.x = u.pos.x + minR;
        }
        camPos.y = Math.max(camPos.y, Math.min(topY, u.pos.y + Math.max(4.4, boundH * 0.75)));
      }
    }
  }

  // Always keep camera >= groundY + 1.8 so dunes never clip the lens
  const camGround = sampleGroundHeight(timeline.terrain, camPos.x, camPos.z);
  camPos.y = Math.max(camGround + 1.8, camPos.y);

  const targetLabel = activeCam.secondaryId
    ? `${activeCam.primaryId}->${activeCam.secondaryId}`
    : activeCam.primaryId ?? (uA?.id ?? 'SCENE');

  const punchFov = Math.max(18, activeCam.fov - majorPulse * 2.2);

  const missileImpactHold =
    activeCam.preset === 'MISSILE_CAM' &&
    timeline.derivedImpacts.some(
      (imp) =>
        (!activeCam.primaryId || imp.attackerId === activeCam.primaryId) &&
        t >= imp.tImpact &&
        t <= imp.tImpact + 0.25,
    );
  const missileFlash = missileImpactHold
    ? (() => {
        const hit = timeline.derivedImpacts.find(
          (imp) =>
            (!activeCam.primaryId || imp.attackerId === activeCam.primaryId) &&
            t >= imp.tImpact &&
            t <= imp.tImpact + 0.25,
        )!;
        return Math.max(0, 0.58 * (1 - (t - hit.tImpact) / 0.25));
      })()
    : 0;

  return {
    t: scriptT,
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
    activeVoxMap,
    activeFilter,
    activeXray,
    activeHudStat,
    timeScale,
    activeCallouts,
    activeLocks,
    camera: {
      preset: activeCam.preset,
      pos: camPos,
      target: camTarget,
      fov: punchFov,
      targetLabel,
      shake: impFb.shake,
      flashAlpha:
        activeCam.preset === 'IMPACT_SHAKE' || hasRecentCrash || hasRecentMajor || missileImpactHold
          ? Math.max(impFb.flashAlpha, missileFlash)
          : 0,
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
  type:
    | 'drop_in'
    | 'callout'
    | 'lock'
    | 'fire'
    | 'impact'
    | 'explode'
    | 'crash'
    | 'filter'
    | 'xray';
  actorId: string;
  targetId?: string;
  weapon?: string;
  damage?: number;
  dur?: number;
  text?: string;
  mode?: string;
  slow?: number;
  pos: Vec3;
}

export function buildTacSfxCuesJson(timeline: CompiledTacTimeline): string {
  const cues: TacSfxCue[] = [];
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const roundVec = (v: Vec3): Vec3 => ({ x: round2(v.x), y: round2(v.y), z: round2(v.z) });
  const unitPosAt = (id: string | undefined): Vec3 => {
    if (!id) return { x: 0, y: 0, z: 0 };
    const sp = timeline.spawnMap[id];
    if (!sp) return { x: 0, y: 0, z: 0 };
    return roundVec({
      x: sp.pos.x,
      y: sp.pos.y + sampleGroundHeight(timeline.terrain, sp.pos.x, sp.pos.z),
      z: sp.pos.z,
    });
  };

  for (const ord of timeline.orders) {
    if (ord.kind === 'DROP_IN') {
      cues.push({
        t: round2(ord.t),
        type: 'drop_in',
        actorId: ord.actorId,
        dur: ord.dur ?? 0.6,
        pos: unitPosAt(ord.actorId),
      });
    }
  }

  for (const co of timeline.callouts) {
    cues.push({
      t: round2(co.t),
      type: 'callout',
      actorId: co.unitId,
      text: co.text,
      dur: round2(co.dur),
      pos: unitPosAt(co.unitId),
    });
  }

  for (const lk of timeline.locks) {
    cues.push({
      t: round2(lk.t),
      type: 'lock',
      actorId: lk.targetId,
      targetId: lk.targetId,
      dur: round2(lk.dur),
      pos: unitPosAt(lk.targetId),
    });
  }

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

  for (const flt of timeline.filters) {
    cues.push({
      t: round2(flt.t),
      type: 'filter',
      actorId: 'CAMERA',
      mode: flt.mode,
      dur: flt.dur !== undefined ? round2(flt.dur) : undefined,
      pos: { x: 0, y: 0, z: 0 },
    });
  }

  for (const xr of timeline.xrays) {
    cues.push({
      t: round2(xr.t),
      type: 'xray',
      actorId: xr.actorId,
      dur: round2(xr.dur),
      slow: xr.slow,
      pos: unitPosAt(xr.actorId),
    });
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
