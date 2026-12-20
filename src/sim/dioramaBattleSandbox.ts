import * as THREE from 'three';
import type { TerrainHeightKind, Vec3 } from './dioramaCollisionAndPhysics';
import { sampleGroundHeight } from './dioramaCollisionAndPhysics';
import type { DioramaStyleLayerId } from './dioramaEraPacks';
import type {
  CampaignUnitState,
  CommanderDoctrine,
  TacticalObjectiveNode,
} from './dioramaAiCommanderSim';
import type {
  CameraCutMode,
  StageCameraCut,
  StagePropPlacement,
  StageSpec,
  StageUnitPlacement,
} from './dioramaStageSpec';
import type {
  StageRunnerHandle,
  StageRunnerImpactEvent,
} from './dioramaStageRunner';
import { resolveSurfaceForTerrain } from './dioramaDestructionAndFX';
import {
  type FramedShot,
  type ObstacleBounds,
  computeDualSubjectShot,
  computeMajorHitZoomOutShot,
  enforceCameraClearance,
  ensureDualSubjectPortraitFraming,
} from './dioramaCameraDirector';
import { evalMajorHitImpactWarp } from './dioramaPhysicsSim';
import { CATALOG_ASSETS } from './dioramaCatalogAll';
import {
  resolveCombatClass,
  resolveWeaponHardpoints,
} from './dioramaWeaponHardpoints';

/**
 * Compute & Iron — Battle Sandbox & Multi-Shot Camera Cut Director
 *
 * Pure deterministic f(t) layer bridging `StageLabPanel.tsx` with:
 *  - `dioramaStageSpec.ts` (StageSpec JSON contract + colliders)
 *  - `dioramaStageRunner.ts` (swept tracers, blast bloom, craters, destructibles, telemetry)
 *  - `dioramaAiCommanderSim.ts` (doctrine-driven AI orders)
 *  - `dioramaCameraDirector.ts` (dual-subject framing)
 *  - `dioramaPhysicsHardening.ts` (ground clamping, solid depenetration, swept projectiles)
 */

export type SandboxItemTeam = 'blue' | 'red' | 'prop';

export type CameraShotPreset =
  | 'auto'
  | 'wide'
  | 'low_hero'
  | 'chase'
  | 'impact'
  | 'overhead'
  | 'free';

export interface SandboxPlacementItem {
  id: string;
  catalogId: string;
  team: SandboxItemTeam;
  x: number;
  z: number;
  yawRad?: number;
}

export interface SandboxConfig {
  id: string;
  title: string;
  terrain: TerrainHeightKind;
  styleLayer: DioramaStyleLayerId;
  blueDoctrine: CommanderDoctrine;
  redDoctrine: CommanderDoctrine;
  blueCountry?: string;
  redCountry?: string;
  durationSec: number;
  seed: number;
  items: SandboxPlacementItem[];
}

export interface CameraShotBeat {
  id: 'wide' | 'low_hero' | 'chase' | 'impact' | 'aftermath';
  label: string;
  startSec: number;
  endSec: number;
  mode: CameraCutMode;
  fov: number;
}

export interface SandboxCameraFrame {
  shot: FramedShot;
  shotId: CameraShotBeat['id'] | 'overhead' | 'free';
  shotLabel: string;
  hitStopActive: boolean;
  flashAlpha: number;
  simTimeSec: number;
}

export const TERRAIN_OPTIONS: ReadonlyArray<{ id: TerrainHeightKind; label: string }> = [
  { id: 'runway_tarmac', label: 'Tarmac Base' },
  { id: 'muddy_plains', label: 'Muddy Plains' },
  { id: 'desert_dunes', label: 'Desert Dunes' },
  { id: 'snow_ridges', label: 'Snow Ridges' },
  { id: 'ocean', label: 'Coastal Sea' },
  { id: 'orbital_earth', label: 'Orbital Deck' },
];

export const DOCTRINE_OPTIONS: ReadonlyArray<{ id: CommanderDoctrine; label: string }> = [
  { id: 'blitz_aggressive', label: 'Blitz Aggressive' },
  { id: 'attrition_artillery', label: 'Attrition Artillery' },
];

export const CAMERA_PRESET_OPTIONS: ReadonlyArray<{ id: CameraShotPreset; label: string }> = [
  { id: 'auto', label: 'Auto Cuts' },
  { id: 'wide', label: 'Wide' },
  { id: 'low_hero', label: 'Low Hero' },
  { id: 'chase', label: 'Chase' },
  { id: 'impact', label: 'Impact' },
  { id: 'overhead', label: 'Overhead' },
  { id: 'free', label: 'Free Orbit' },
];

/** Two instant one-click starter battles with clean tactical zones & open center firing lane. */
export const STARTER_BATTLES: readonly SandboxConfig[] = [
  {
    id: 'tank_vs_bunker',
    title: 'Tank Column vs Bunker Line',
    terrain: 'muddy_plains',
    styleLayer: 'ww2_newsreel_olive',
    blueDoctrine: 'blitz_aggressive',
    redDoctrine: 'attrition_artillery',
    durationSec: 7.0,
    seed: 1944,
    items: [
      { id: 'blue_sherman_1', catalogId: 'v44:ww2_sherman_silhouette', team: 'blue', x: -7.5, z: 0.0, yawRad: 0 },
      { id: 'blue_halftrack_1', catalogId: 'v44:ww2_halftrack_scout', team: 'blue', x: -10.5, z: 5.2, yawRad: 0 },
      { id: 'blue_arv_1', catalogId: 'v48:armored_recovery_vehicle', team: 'blue', x: -10.5, z: -5.2, yawRad: 0 },
      { id: 'red_flak_1', catalogId: 'v44:ww2_flak_88_emplacement', team: 'red', x: 8.8, z: -4.2, yawRad: Math.PI },
      { id: 'red_tobruk_1', catalogId: 'v44:ww2_tobruk_mg_pit', team: 'red', x: 8.8, z: 4.2, yawRad: Math.PI },
      { id: 'prop_casemate', catalogId: 'v44:ww2_regelbau_612_casemate', team: 'prop', x: 0.0, z: 0.0, yawRad: Math.PI },
      { id: 'prop_teeth_1', catalogId: 'v44:ww2_dragons_teeth_row', team: 'prop', x: -0.4, z: -4.4, yawRad: Math.PI / 2 },
      { id: 'prop_hedgehog_1', catalogId: 'v43:anti_tank_hedgehog', team: 'prop', x: 0.4, z: 4.4, yawRad: 0.25 },
      { id: 'prop_crater_1', catalogId: 'v47:mud_crater_berm', team: 'prop', x: -1.0, z: 7.6, yawRad: 0 },
    ],
  },
  {
    id: 'ai_datacenter_raid',
    title: 'AI Data-Center Chokepoint Raid',
    terrain: 'runway_tarmac',
    styleLayer: 'ai_swarm_amber',
    blueDoctrine: 'blitz_aggressive',
    redDoctrine: 'attrition_artillery',
    durationSec: 7.0,
    seed: 2029,
    items: [
      { id: 'blue_tel_1', catalogId: 'v48:s400_erector_tel', team: 'blue', x: -9.5, z: 0.0, yawRad: 0 },
      { id: 'blue_walker_1', catalogId: 'v45:heavy_biped_walker', team: 'blue', x: -7.2, z: 5.0, yawRad: 0 },
      { id: 'blue_ugv_1', catalogId: 'v45:ugv_swarm_carrier', team: 'blue', x: -7.2, z: -5.0, yawRad: 0 },
      { id: 'red_pantsir_1', catalogId: 'v48:pantsir_spaag_truck', team: 'red', x: 9.0, z: 4.2, yawRad: Math.PI },
      { id: 'red_laser_1', catalogId: 'v45:laser_ciws_dome', team: 'red', x: 9.0, z: -4.2, yawRad: Math.PI },
      { id: 'prop_hvdc', catalogId: 'v52:hvdc_converter_hall', team: 'prop', x: 0.4, z: -5.2, yawRad: Math.PI },
      { id: 'prop_chiller', catalogId: 'v52:liquid_cooling_chiller_bank', team: 'prop', x: 0.8, z: 5.0, yawRad: 0 },
      { id: 'prop_megapack', catalogId: 'v52:battery_megapack_array', team: 'prop', x: -0.6, z: 8.6, yawRad: 0 },
      { id: 'prop_gate', catalogId: 'v52:perimeter_blast_wall_gate', team: 'prop', x: 0.0, z: 0.0, yawRad: Math.PI / 2 },
    ],
  },
];

/** Deterministic hash in [0, 1) — zero Math.random(). */
function detSeed01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/** Measure horizontal XZ bounding radius `r` for any spawned unit/obstacle using THREE.Box3. */
export function computeHorizontalBoxRadius(
  obj: THREE.Object3D,
  minRadius = 0.75,
): number {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const tmp = new THREE.Box3();
  obj.traverse((child) => {
    if (child.userData?.excludeFromBounds) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    tmp.setFromObject(mesh);
    if (!tmp.isEmpty()) box.union(tmp);
  });
  if (box.isEmpty()) return minRadius;
  const size = box.getSize(new THREE.Vector3());
  return Math.max(minRadius, 0.5 * Math.hypot(size.x, size.z));
}

export interface RelaxableBody {
  id: string;
  team: SandboxItemTeam;
  x: number;
  z: number;
  radius: number;
}

/**
 * Deterministic 6-pass Box3 overlap relaxation with strict tactical zone lanes:
 *  - Blue Attacker: `x <= -6.0`
 *  - Center Obstacle Line (`prop`): `x` kept in `[-1.2, +1.2]`
 *  - Red Defender: `x >= +6.0`
 * Overlap push thresholds:
 *  - Vehicles/units: center distance >= `(rA + rB) * 1.45`
 *  - Obstacles (prop-prop): center distance >= `(rA + rB) * 1.25`
 * Pure `f(seed)` tie-breaking — zero `Math.random()`.
 */
export function relaxSandboxPositions(
  bodies: readonly RelaxableBody[],
  seed = 42,
  passes = 6,
): Array<{ id: string; x: number; z: number; radius: number }> {
  const out = bodies.map((b) => {
    let x = b.x;
    if (b.team === 'blue') x = Math.min(-6.0, x);
    else if (b.team === 'red') x = Math.max(6.0, x);
    else x = Math.max(-1.2, Math.min(1.2, x));
    return { ...b, x, z: b.z };
  });

  const clampZone = (item: RelaxableBody) => {
    if (item.team === 'blue') {
      item.x = Math.min(-6.0, Math.max(-22.0, item.x));
    } else if (item.team === 'red') {
      item.x = Math.max(6.0, Math.min(22.0, item.x));
    } else {
      item.x = Math.max(-1.2, Math.min(1.2, item.x));
    }
    item.z = Math.max(-16.0, Math.min(16.0, item.z));
  };

  for (let pass = 0; pass < passes; pass++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const bothProps = a.team === 'prop' && b.team === 'prop';
        const factor = bothProps ? 1.25 : 1.45;
        const minDist = (a.radius + b.radius) * factor;

        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let dist = Math.hypot(dx, dz);

        if (dist < 1e-4) {
          const ang = detSeed01(seed + i * 17.3 + j * 31.7 + pass * 5.1) * Math.PI * 2;
          dx = Math.cos(ang);
          dz = Math.sin(ang);
          dist = 1.0;
        }

        if (dist < minDist) {
          const overlap = minDist - dist;
          const nx = dx / dist;
          const nz = dz / dist;

          // Push primarily along Z for same-zone pairs so tactical X lanes stay super clean
          const sameZone = a.team === b.team;
          if (sameZone && Math.abs(nz) < 0.35) {
            const sign = nz >= 0 ? 1 : -1;
            const zPush = overlap * 0.55;
            a.z -= sign * zPush;
            b.z += sign * zPush;
            a.x -= nx * overlap * 0.25;
            b.x += nx * overlap * 0.25;
          } else {
            a.x -= nx * overlap * 0.52;
            a.z -= nz * overlap * 0.52;
            b.x += nx * overlap * 0.52;
            b.z += nz * overlap * 0.52;
          }

          clampZone(a);
          clampZone(b);
        }
      }
    }
  }

  return out.map((b) => ({
    id: b.id,
    x: Number(b.x.toFixed(2)),
    z: Number(b.z.toFixed(2)),
    radius: Number(b.radius.toFixed(2)),
  }));
}

export function cloneSandboxConfig(cfg: SandboxConfig): SandboxConfig {
  return {
    ...cfg,
    items: cfg.items.map((it) => ({ ...it })),
  };
}

export function getImpactTiming(durationSec: number): {
  launchSec: number;
  impactSec: number;
  hitStopSec: number;
} {
  const d = Math.max(4, Math.min(12, durationSec));
  if (d >= 6.0) {
    return { launchSec: 3.4, impactSec: 4.8, hitStopSec: 0.14 };
  }
  const scale = d / 6.0;
  return {
    launchSec: Number((3.4 * scale).toFixed(2)),
    impactSec: Number((4.8 * scale).toFixed(2)),
    hitStopSec: 0.14,
  };
}

/** Deterministic multi-shot beat-synced camera cut list. */
export function buildCameraShotList(durationSec: number): CameraShotBeat[] {
  const d = Math.max(4, Math.min(12, durationSec));
  if (d >= 6.0) {
    return [
      { id: 'wide', label: 'Wide Establishing', startSec: 0.0, endSec: 1.8, mode: 'overview_zoom', fov: 46 },
      { id: 'low_hero', label: 'Low-Angle Hero Push-In', startSec: 1.8, endSec: 3.4, mode: 'ground_third_person', fov: 38 },
      { id: 'chase', label: 'Firing / Projectile Follow', startSec: 3.4, endSec: 4.8, mode: 'missile_follow', fov: 40 },
      { id: 'impact', label: 'Impact Hit-Stop + Shake', startSec: 4.8, endSec: 6.0, mode: 'chase', fov: 35 },
      { id: 'aftermath', label: 'Aftermath Pullback', startSec: 6.0, endSec: d, mode: 'overview_zoom', fov: 48 },
    ];
  }
  const s = d / 6.0;
  return [
    { id: 'wide', label: 'Wide Establishing', startSec: 0.0, endSec: Number((1.8 * s).toFixed(2)), mode: 'overview_zoom', fov: 46 },
    { id: 'low_hero', label: 'Low-Angle Hero Push-In', startSec: Number((1.8 * s).toFixed(2)), endSec: Number((3.4 * s).toFixed(2)), mode: 'ground_third_person', fov: 38 },
    { id: 'chase', label: 'Firing / Projectile Follow', startSec: Number((3.4 * s).toFixed(2)), endSec: Number((4.8 * s).toFixed(2)), mode: 'missile_follow', fov: 40 },
    { id: 'impact', label: 'Impact Hit-Stop + Shake', startSec: Number((4.8 * s).toFixed(2)), endSec: d, mode: 'chase', fov: 35 },
  ];
}

// Terrain-to-impact-surface mapping delegated to `resolveSurfaceForTerrain` in dioramaDestructionAndFX.ts

function propAssetKind(catalogId: string): StagePropPlacement['assetId'] {
  if (catalogId.includes('boulder') || catalogId.includes('mesa') || catalogId.includes('cliff')) return 'boulder';
  if (catalogId.includes('sandbag') || catalogId.includes('hedgehog') || catalogId.includes('teeth') || catalogId.includes('wire') || catalogId.includes('barrier')) {
    return 'sandbag_wall';
  }
  if (catalogId.includes('fuel') || catalogId.includes('tanker') || catalogId.includes('lng')) return 'fuel_tank';
  if (catalogId.includes('hall') || catalogId.includes('hangar') || catalogId.includes('warehouse') || catalogId.includes('apartment')) {
    return 'building';
  }
  return 'bunker';
}

function inferRole(catalogId: string): StageUnitPlacement['role'] {
  if (catalogId.includes('biplane') || catalogId.includes('fighter') || catalogId.includes('dropship') || catalogId.includes('uav')) return 'air';
  if (catalogId.includes('s400') || catalogId.includes('patriot') || catalogId.includes('pantsir') || catalogId.includes('flak') || catalogId.includes('ciws') || catalogId.includes('aa_gun')) {
    return 'sam';
  }
  if (catalogId.includes('drone') || catalogId.includes('ugv')) return 'drone';
  if (catalogId.includes('tank') || catalogId.includes('walker') || catalogId.includes('halftrack') || catalogId.includes('recovery')) return 'armor';
  return 'assault';
}

function inferCampaignKind(role: StageUnitPlacement['role']): CampaignUnitState['kind'] {
  switch (role) {
    case 'air': return 'fighter_jet';
    case 'sam': return 'sam';
    case 'drone': return 'drone_swarm';
    case 'armor': return 'tank';
    default: return 'ifv';
  }
}

export interface CompiledSandboxPlan {
  spec: StageSpec;
  shots: CameraShotBeat[];
  campaignUnits: CampaignUnitState[];
  objectives: TacticalObjectiveNode[];
  impacts: StageRunnerImpactEvent[];
  primaryAttacker: SandboxPlacementItem | null;
  primaryTarget: SandboxPlacementItem | null;
  destructibleProp: SandboxPlacementItem | null;
  launchSec: number;
  impactSec: number;
  hitStopSec: number;
}

export function compileSandboxPlan(config: SandboxConfig): CompiledSandboxPlan {
  const durationSec = Math.max(4, Math.min(12, config.durationSec));
  const shots = buildCameraShotList(durationSec);
  const { launchSec, impactSec, hitStopSec } = getImpactTiming(durationSec);

  const blueItems = config.items.filter((i) => i.team === 'blue');
  const redItems = config.items.filter((i) => i.team === 'red');
  const propItems = config.items.filter((i) => i.team === 'prop');

  const primaryAttacker = blueItems[0] ?? null;
  const destructibleProp = propItems[0] ?? null;
  const primaryTarget = destructibleProp ?? redItems[0] ?? null;

  const props: StagePropPlacement[] = propItems.map((p, idx) => {
    const isBunkerTarget = idx === 0;
    const y = sampleGroundHeight(config.terrain, p.x, p.z);
    return {
      id: p.id,
      assetId: propAssetKind(p.catalogId),
      pos: { x: p.x, y, z: p.z },
      yawRad: p.yawRad ?? 0,
      scale: 1,
      solid: true,
      size: isBunkerTarget ? { x: 2.3, y: 2.2, z: 2.4 } : { x: 1.8, y: 1.5, z: 1.8 },
    };
  });

  const unitItems = [...blueItems, ...redItems];
  const units: StageUnitPlacement[] = unitItems.map((u) => {
    const role = inferRole(u.catalogId);
    const y = sampleGroundHeight(config.terrain, u.x, u.z);
    return {
      id: u.id,
      faction: u.team === 'blue' ? 'blue' : 'red',
      role,
      assetId: u.catalogId,
      pos: { x: u.x, y, z: u.z },
      hp: role === 'armor' ? 140 : 95,
      speed: role === 'sam' ? 0.8 : role === 'armor' ? 2.4 : 2.0,
      range: role === 'sam' ? 18 : 14,
      dps: role === 'armor' ? 32 : 22,
    };
  });

  const cameraCuts: StageCameraCut[] = shots.map((s) => ({
    startSec: s.startSec,
    endSec: s.endSec,
    mode: s.mode,
    focusId: s.id === 'low_hero' ? primaryAttacker?.id : primaryTarget?.id,
    fov: s.fov,
  }));

  const spec: StageSpec = {
    version: '1.0',
    title: config.title,
    durationSec,
    seed: config.seed,
    terrain: config.terrain,
    styleLayer: config.styleLayer,
    props,
    units,
    cameraCuts,
  };

  const campaignUnits: CampaignUnitState[] = units.map((u) => ({
    id: u.id,
    side: u.faction === 'blue' ? 'alpha' : 'beta',
    kind: inferCampaignKind(u.role),
    pos: { ...u.pos },
    hp: u.hp,
    maxHp: u.hp,
    ammo: 8,
    fuel: 100,
    morale: 92,
    suppressed: false,
  }));

  const objectives: TacticalObjectiveNode[] = [
    {
      id: 'obj_chokepoint',
      label: primaryTarget ? 'Primary Target' : 'Center Chokepoint',
      pos: primaryTarget ? { x: primaryTarget.x, y: 0, z: primaryTarget.z } : { x: 0, y: 0, z: 0 },
      owner: 'beta',
      supplyValue: 4,
    },
  ];

  const primaryClass = primaryAttacker ? resolveCombatClass(primaryAttacker.catalogId) : 'tank';
  const primaryHardpoints = primaryAttacker ? resolveWeaponHardpoints(primaryAttacker.catalogId) : null;
  const isSamTel = primaryClass === 'sam_tel';

  const impactPos: Vec3 = primaryTarget
    ? { x: primaryTarget.x, y: sampleGroundHeight(config.terrain, primaryTarget.x, primaryTarget.z) + 0.9, z: primaryTarget.z }
    : { x: 2.5, y: 0.9, z: 0 };

  const originPos: Vec3 = primaryAttacker
    ? {
        x: primaryAttacker.x + (primaryHardpoints?.muzzleLocal.x ?? 1.8),
        y: sampleGroundHeight(config.terrain, primaryAttacker.x, primaryAttacker.z) + (primaryHardpoints?.muzzleLocal.y ?? 1.65),
        z: primaryAttacker.z + (primaryHardpoints?.muzzleLocal.z ?? 0),
      }
    : { x: -7.0, y: 1.75, z: 0 };

  const backblastPos: Vec3 | undefined =
    primaryAttacker && isSamTel
      ? {
          x: primaryAttacker.x + (primaryHardpoints?.backblastLocals[0]?.x ?? -2.15),
          y: sampleGroundHeight(config.terrain, primaryAttacker.x, primaryAttacker.z) + (primaryHardpoints?.backblastLocals[0]?.y ?? 0.95),
          z: primaryAttacker.z + (primaryHardpoints?.backblastLocals[0]?.z ?? 0),
        }
      : undefined;

  const impacts: StageRunnerImpactEvent[] = [
    {
      id: 'sandbox_primary_strike',
      launchOrigin: originPos,
      backblastOrigin: backblastPos,
      launchUpwardArc: isSamTel,
      launchSec,
      impactSec,
      pos: impactPos,
      surface: resolveSurfaceForTerrain(config.terrain),
      craterRadius: 2.2,
    },
  ];

  return {
    spec,
    shots,
    campaignUnits,
    objectives,
    impacts,
    primaryAttacker,
    primaryTarget,
    destructibleProp,
    launchSec,
    impactSec,
    hitStopSec,
  };
}

/** Deterministic f(t) time warp producing a crisp 0.14s hit-stop slow-mo (0.22x) on impact. */
export function evalHitStopSimTime(
  localT: number,
  impactSec: number,
  hitStopSec = 0.14,
): { simTimeSec: number; hitStopActive: boolean; flashAlpha: number } {
  const warp = evalMajorHitImpactWarp(localT, impactSec, hitStopSec, 0.22, 0.44);
  return {
    simTimeSec: warp.effectiveTime,
    hitStopActive: warp.hitStopActive,
    flashAlpha: warp.flashAlpha,
  };
}

/**
 * Evaluate the ballistic tracer arc position purely by f(t) so the
 * `Firing / Projectile Follow` camera cut tracks the shell/missile crisply.
 */
export function evalProjectileArcPos(
  plan: CompiledSandboxPlan,
  simTimeSec: number,
): Vec3 {
  const imp = plan.impacts[0];
  const origin = imp?.launchOrigin ?? { x: -7, y: 1.75, z: 0 };
  const target = imp?.pos ?? { x: 3.5, y: 0.9, z: 0 };
  const span = Math.max(0.2, plan.impactSec - plan.launchSec);
  const u = Math.max(0, Math.min(1, (simTimeSec - plan.launchSec) / span));
  const gravity = imp?.launchUpwardArc ? 11.8 : 4.2;
  const vx = (target.x - origin.x) / span;
  const vy = (target.y - origin.y + 0.5 * gravity * span * span) / span;
  const vz = (target.z - origin.z) / span;
  const elapsed = u * span;
  return {
    x: origin.x + vx * elapsed,
    y: origin.y + vy * elapsed - 0.5 * gravity * elapsed * elapsed,
    z: origin.z + vz * elapsed,
  };
}

/**
 * Compute deterministic multi-shot cinematic camera framing for the active beat
 * or user-selected manual shot override, enforcing real Box3 obstacle clearance
 * (`boundingRadius * 1.45` and `y >= 0.65`) on every non-free shot.
 */
export function evaluateSandboxCamera(params: {
  plan: CompiledSandboxPlan;
  preset: CameraShotPreset;
  localT: number;
  aspect: number;
  heroPos: Vec3;
  targetPos: Vec3;
  monumentalLowAngle: boolean;
  obstacles?: readonly ObstacleBounds[];
  allSubjects?: readonly Vec3[];
}): SandboxCameraFrame {
  const { plan, preset, localT, aspect, heroPos, targetPos, monumentalLowAngle, obstacles = [], allSubjects } = params;
  const warp = evalHitStopSimTime(localT, plan.impactSec, plan.hitStopSec);
  const simT = warp.simTimeSec;

  const activeBeat =
    plan.shots.find((s) => localT >= s.startSec && localT < s.endSec) ??
    plan.shots[plan.shots.length - 1];

  const effectiveId: SandboxCameraFrame['shotId'] =
    preset === 'auto' ? activeBeat.id : preset;

  const beatSpan = Math.max(0.25, activeBeat.endSec - activeBeat.startSec);
  const u = Math.max(0, Math.min(1, (localT - activeBeat.startSec) / beatSpan));

  if (effectiveId === 'free') {
    return {
      shot: { pos: { x: 0, y: 8, z: 16 }, target: { x: 0, y: 1.2, z: 0 }, fov: 44 },
      shotId: 'free',
      shotLabel: 'Free Orbit',
      hitStopActive: warp.hitStopActive,
      flashAlpha: warp.flashAlpha,
      simTimeSec: simT,
    };
  }

  const finalize = (pos: Vec3, target: Vec3, fov: number, shotId: SandboxCameraFrame['shotId'], shotLabel: string): SandboxCameraFrame => ({
    shot: {
      pos: enforceCameraClearance(pos, target, obstacles, 0.65, 1.45),
      target,
      fov,
    },
    shotId,
    shotLabel,
    hitStopActive: warp.hitStopActive,
    flashAlpha: warp.flashAlpha,
    simTimeSec: simT,
  });

  if (effectiveId === 'wide') {
    const subjects: Vec3[] =
      allSubjects && allSubjects.length >= 2
        ? [
            ...allSubjects,
            heroPos,
            targetPos,
          ]
        : [
            { x: heroPos.x - 2.5, y: heroPos.y, z: heroPos.z - 2.5 },
            { x: targetPos.x + 2.5, y: targetPos.y + 1.8, z: targetPos.z + 2.5 },
          ];
    const base = computeDualSubjectShot({
      subjects,
      aspect,
      fovDeg: 46,
      azimuthRad: 0.24 - u * 0.14,
      elevationRad: 0.46,
      padding: 1.42,
      obstacles,
      minGroundY: 0.65,
      clearanceFactor: 1.45,
    });
    return finalize(base.pos, base.target, base.fov, 'wide', 'Wide Establishing');
  }

  if (effectiveId === 'low_hero') {
    const push = monumentalLowAngle ? 0.85 : 1.0;
    const pos: Vec3 = {
      x: heroPos.x - (6.4 - u * 1.4) * push,
      y: Math.max(0.95, heroPos.y + (monumentalLowAngle ? 1.25 : 1.85) - u * 0.25),
      z: heroPos.z + (4.9 - u * 0.8),
    };
    const tgt: Vec3 = {
      x: heroPos.x + 2.4 + u * 2.0,
      y: heroPos.y + 1.25,
      z: heroPos.z * 0.65,
    };
    return finalize(pos, tgt, 38, 'low_hero', 'Low-Angle Hero Push-In');
  }

  if (effectiveId === 'chase') {
    const proj = evalProjectileArcPos(plan, simT);
    const preferredPos: Vec3 = {
      x: proj.x - 4.4,
      y: Math.max(1.55, proj.y + 1.65),
      z: proj.z + 4.9,
    };
    const framed = ensureDualSubjectPortraitFraming({
      attacker: heroPos,
      munition: proj,
      target: targetPos,
      aspect,
      fovDeg: 40,
      margin: 0.86,
      obstacles,
      minGroundY: 0.65,
      clearanceFactor: 1.45,
      preferredPos,
    });
    return {
      shot: framed,
      shotId: 'chase',
      shotLabel: 'Firing / Projectile Follow',
      hitStopActive: warp.hitStopActive,
      flashAlpha: warp.flashAlpha,
      simTimeSec: simT,
    };
  }

  if (effectiveId === 'impact') {
    // Major-hit snap zoom-out cut pulling cleanly outside boundingRadius * 3.0
    const targetObs = obstacles.find(
      (o) => Math.hypot(o.center.x - targetPos.x, o.center.z - targetPos.z) < 4.5,
    );
    const blastRadius = Math.max(3.2, (targetObs?.radius ?? 2.4) * 1.15);
    const shot = computeMajorHitZoomOutShot({
      impactCenter: { x: targetPos.x, y: targetPos.y + 0.9, z: targetPos.z },
      boundingRadius: blastRadius,
      t: localT,
      impactSec: plan.impactSec,
      azimuthRad: -0.52,
      elevationRad: monumentalLowAngle ? 0.24 : 0.36,
      fovDeg: 44,
      shakeAmp: 0.48,
      obstacles,
      minGroundY: 0.65,
    });
    return {
      shot,
      shotId: 'impact',
      shotLabel: 'Impact Slow-Mo Zoom-Out',
      hitStopActive: warp.hitStopActive,
      flashAlpha: warp.flashAlpha,
      simTimeSec: simT,
    };
  }

  if (effectiveId === 'overhead') {
    return finalize(
      { x: 0, y: 21.5, z: 3.6 },
      { x: 0, y: 0.4, z: 0 },
      48,
      'overhead',
      'Overhead Tactical',
    );
  }

  // Aftermath pullback rising wide over craters, smoke, and full expanded force footprint
  const rise = Math.max(0, Math.min(1, u));
  const aftSubjects: Vec3[] =
    allSubjects && allSubjects.length >= 2
      ? [...allSubjects, heroPos, targetPos]
      : [
          { x: heroPos.x - 2.5, y: heroPos.y, z: heroPos.z - 3 },
          { x: targetPos.x + 2.5, y: targetPos.y + 2.2, z: targetPos.z + 3 },
        ];
  const base = computeDualSubjectShot({
    subjects: aftSubjects,
    aspect,
    fovDeg: 48,
    azimuthRad: 0.22 + rise * 0.36,
    elevationRad: 0.44 + rise * 0.24,
    padding: 1.44 + rise * 0.2,
    obstacles,
    minGroundY: 0.65,
    clearanceFactor: 1.45,
  });
  return finalize(base.pos, base.target, base.fov, 'aftermath', 'Aftermath Pullback');
}

/** Build the exact StageSpec JSON + camera cut list + audio telemetry payload for ProductionTab. */
export function buildStageExportJson(
  config: SandboxConfig,
  plan: CompiledSandboxPlan,
  runner: StageRunnerHandle | null,
): string {
  const audioTelemetry = runner ? runner.exportAudioTelemetry(10) : null;
  const payload = {
    stageSpec: plan.spec,
    cameraShotList: plan.shots,
    doctrines: {
      blue: config.blueDoctrine,
      red: config.redDoctrine,
    },
    battleSummary: runner
      ? {
          winner: runner.battle.winner,
          alphaAlive: runner.battle.alphaAlive,
          betaAlive: runner.battle.betaAlive,
          orderCount: runner.battle.orders.length,
        }
      : null,
    audioTelemetry,
  };
  return JSON.stringify(payload, null, 2);
}

/** Quick helper to resolve display label for a catalog asset ID. */
export function getCatalogLabel(catalogId: string): string {
  return CATALOG_ASSETS.find((a) => a.id === catalogId)?.label ?? catalogId;
}

const VALID_TERRAINS = new Set<TerrainHeightKind>([
  'runway_tarmac',
  'muddy_plains',
  'desert_dunes',
  'snow_ridges',
  'ocean',
  'orbital_earth',
]);

const VALID_STYLES = new Set<DioramaStyleLayerId>([
  'modern_tactical',
  'blood_dragon_neon',
  'ww1_sepia_mud',
  'ww2_newsreel_olive',
  'scifi_orbital_cyan',
  'ai_swarm_amber',
]);

function normalizeTerrain(raw: unknown): TerrainHeightKind {
  const s = String(raw ?? '').trim().toLowerCase() as TerrainHeightKind;
  if (VALID_TERRAINS.has(s)) return s;
  if (s.includes('ocean') || s.includes('sea') || s.includes('strait')) return 'ocean';
  if (s.includes('desert') || s.includes('dune') || s.includes('sand')) return 'desert_dunes';
  if (s.includes('snow') || s.includes('arctic') || s.includes('ice')) return 'snow_ridges';
  if (s.includes('orbit') || s.includes('space')) return 'orbital_earth';
  if (s.includes('mud') || s.includes('plain') || s.includes('trench')) return 'muddy_plains';
  return 'runway_tarmac';
}

function normalizeStyleLayer(raw: unknown): DioramaStyleLayerId {
  const s = String(raw ?? '').trim().toLowerCase() as DioramaStyleLayerId;
  if (VALID_STYLES.has(s)) return s;
  if (s.includes('ww1')) return 'ww1_sepia_mud';
  if (s.includes('ww2')) return 'ww2_newsreel_olive';
  if (s.includes('scifi') || s.includes('orbital')) return 'scifi_orbital_cyan';
  if (s.includes('ai') || s.includes('swarm') || s.includes('amber')) return 'ai_swarm_amber';
  if (s.includes('neon') || s.includes('cyber')) return 'blood_dragon_neon';
  return 'modern_tactical';
}

function normalizeDoctrine(raw: unknown, fallback: CommanderDoctrine): CommanderDoctrine {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'blitz_aggressive' || s.includes('blitz') || s.includes('aggress')) {
    return 'blitz_aggressive';
  }
  if (s === 'attrition_artillery' || s.includes('attrit') || s.includes('artill')) {
    return 'attrition_artillery';
  }
  return fallback;
}

function mapBeatPresetToFallbackCatalog(presetRaw: string): string {
  const p = presetRaw.toUpperCase();
  if (p.includes('NAVAL') || p.includes('SUB') || p.includes('CIWS') || p.includes('FLEET')) {
    return 'v49:destroyer_arleigh_profile';
  }
  if (p.includes('AIR') || p.includes('DOGFIGHT') || p.includes('BOMBER') || p.includes('JET')) {
    return 'v43:f35_stealth_fighter';
  }
  if (p.includes('ORBIT') || p.includes('ASAT')) {
    return 'v45:orbital_kinetic_rod_sat';
  }
  if (p.includes('HELI')) {
    return 'v43:attack_heli_gunship';
  }
  if (p.includes('TEL') || p.includes('MISSILE') || p.includes('SAM')) {
    return 'v48:s400_erector_tel';
  }
  if (p.includes('DRONE') || p.includes('FPV')) {
    return 'v45:ugv_swarm_carrier';
  }
  return 'v44:ww2_sherman_silhouette';
}

function finiteOr(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

export type UniversalStageParseResult =
  | {
      ok: true;
      kind: 'stage_spec';
      sandbox: SandboxConfig;
      title: string;
      raw: Record<string, unknown>;
      notes: string[];
    }
  | {
      ok: true;
      kind: 'sandbox_config';
      sandbox: SandboxConfig;
      title: string;
      raw: Record<string, unknown>;
      notes: string[];
    }
  | {
      ok: true;
      kind: 'manifest';
      sandbox: SandboxConfig;
      beats: Array<Record<string, unknown>>;
      title: string;
      raw: Record<string, unknown>;
      notes: string[];
    }
  | {
      ok: false;
      error: string;
    };

/**
 * Universal "Paste & Run" JSON parser accepting:
 *  1. `StageSpec` v1.0 (`version: '1.0'` or `units`/`props`, plus wrapped `{ stageSpec: {...} }`)
 *  2. `SandboxConfig` (`items`)
 *  3. Episode Manifest (`beats`)
 * Never truncates arrays and never throws on malformed input.
 */
export function parseUniversalStageInput(rawText: string): UniversalStageParseResult {
  const clean = stripJsonCodeFences(rawText);
  if (!clean) {
    return { ok: false, error: 'Paste StageSpec v1.0, SandboxConfig, or Manifest JSON first.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(clean);
  } catch (err) {
    return {
      ok: false,
      error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Top-level JSON must be an object.' };
  }

  const root = parsed as Record<string, unknown>;
  const notes: string[] = [];

  // Unwrap `{ stageSpec: { ... } }` output produced by buildStageExportJson()
  const candidate =
    root.stageSpec && typeof root.stageSpec === 'object' && !Array.isArray(root.stageSpec)
      ? (root.stageSpec as Record<string, unknown>)
      : root;

  // Format 1: Episode Manifest (`beats`)
  if (Array.isArray(candidate.beats) && candidate.beats.length > 0) {
    const beats = candidate.beats.filter(
      (b): b is Record<string, unknown> => Boolean(b && typeof b === 'object' && !Array.isArray(b)),
    );
    if (beats.length === 0) {
      return { ok: false, error: 'Manifest "beats" array contains no valid beat objects.' };
    }
    const title = String(candidate.title ?? 'Pasted Manifest');
    const first = beats[0];
    const world =
      first.world && typeof first.world === 'object'
        ? (first.world as Record<string, unknown>)
        : {};
    const terrain = normalizeTerrain(world.terrain ?? candidate.terrain);
    const styleLayer = normalizeStyleLayer(first.styleLayer ?? candidate.styleLayer);
    const firstPreset = String(
      first.catalogAssetId ?? first.actionPreset ?? first.sceneId ?? 'GROUND_TANK_DUEL',
    );
    const totalDur = beats.reduce(
      (acc, b) => acc + Math.max(0.5, finiteOr(b.durationSec, 4)),
      0,
    );
    const synthItems: SandboxPlacementItem[] = [];
    beats.forEach((b, idx) => {
      const explicitCat = typeof b.catalogAssetId === 'string' && b.catalogAssetId.trim()
        ? b.catalogAssetId.trim()
        : mapBeatPresetToFallbackCatalog(String(b.actionPreset ?? b.sceneId ?? firstPreset));
      const rowOffset = (idx - (beats.length - 1) / 2) * 3.2;
      synthItems.push({
        id: `beat_blue_${idx + 1}`,
        catalogId: explicitCat,
        team: 'blue',
        x: -8.5 - (idx % 2) * 2.0,
        z: Math.max(-10, Math.min(10, rowOffset)),
        yawRad: 0,
      });
    });
    synthItems.push({
      id: 'manifest_red_target',
      catalogId: 'v44:ww2_flak_88_emplacement',
      team: 'red',
      x: 8.8,
      z: 0,
      yawRad: Math.PI,
    });
    notes.push(`Loaded Manifest with ${beats.length} beat(s) (${totalDur.toFixed(1)}s total).`);
    return {
      ok: true,
      kind: 'manifest',
      title,
      beats,
      raw: candidate,
      notes,
      sandbox: {
        id: `manifest_${Date.now()}`,
        title,
        terrain,
        styleLayer,
        blueDoctrine: 'blitz_aggressive',
        redDoctrine: 'attrition_artillery',
        durationSec: Math.max(4, Math.min(16, finiteOr(first.durationSec, 6))),
        seed: finiteOr(candidate.seed, 2026),
        items: synthItems,
      },
    };
  }

  // Format 2: SandboxConfig (`items`)
  if (Array.isArray(candidate.items)) {
    const items: SandboxPlacementItem[] = [];
    for (let i = 0; i < candidate.items.length; i++) {
      const rawItem = candidate.items[i] as Record<string, unknown>;
      if (!rawItem || typeof rawItem !== 'object') continue;
      const catalogId = String(rawItem.catalogId ?? rawItem.assetId ?? rawItem.kind ?? '').trim();
      if (!catalogId) continue;
      const teamRaw = String(rawItem.team ?? 'blue').toLowerCase();
      const team: SandboxItemTeam =
        teamRaw === 'red' || teamRaw === 'beta'
          ? 'red'
          : teamRaw === 'prop' || teamRaw === 'neutral'
            ? 'prop'
            : 'blue';
      items.push({
        id: String(rawItem.id ?? `item_${i + 1}`),
        catalogId,
        team,
        x: finiteOr(rawItem.x, team === 'blue' ? -8 : team === 'red' ? 8 : 0),
        z: finiteOr(rawItem.z, 0),
        yawRad: rawItem.yawRad !== undefined ? finiteOr(rawItem.yawRad, 0) : team === 'red' ? Math.PI : 0,
      });
    }
    if (items.length === 0) {
      return { ok: false, error: 'SandboxConfig "items" array has no valid placements.' };
    }
    const title = String(candidate.title ?? 'Pasted Sandbox');
    notes.push(`Loaded SandboxConfig with ${items.length} placed item(s).`);
    return {
      ok: true,
      kind: 'sandbox_config',
      title,
      raw: candidate,
      notes,
      sandbox: {
        id: String(candidate.id ?? `sandbox_${Date.now()}`),
        title,
        terrain: normalizeTerrain(candidate.terrain),
        styleLayer: normalizeStyleLayer(candidate.styleLayer),
        blueDoctrine: normalizeDoctrine(candidate.blueDoctrine, 'blitz_aggressive'),
        redDoctrine: normalizeDoctrine(candidate.redDoctrine, 'attrition_artillery'),
        blueCountry: typeof candidate.blueCountry === 'string' ? candidate.blueCountry : undefined,
        redCountry: typeof candidate.redCountry === 'string' ? candidate.redCountry : undefined,
        durationSec: Math.max(4, Math.min(20, finiteOr(candidate.durationSec, 7))),
        seed: finiteOr(candidate.seed, 1944),
        items,
      },
    };
  }

  // Format 3: StageSpec v1.0 (`version === '1.0'` OR `units` / `props`)
  if (
    candidate.version === '1.0' ||
    Array.isArray(candidate.units) ||
    Array.isArray(candidate.props)
  ) {
    const items: SandboxPlacementItem[] = [];
    const units = Array.isArray(candidate.units) ? candidate.units : [];
    const props = Array.isArray(candidate.props) ? candidate.props : [];
    const doctrines =
      root.doctrines && typeof root.doctrines === 'object'
        ? (root.doctrines as Record<string, unknown>)
        : {};

    units.forEach((rawUnit, idx) => {
      const u = rawUnit as Record<string, unknown>;
      if (!u || typeof u !== 'object') return;
      const catalogId = String(u.catalogId ?? u.assetId ?? u.id ?? '').trim();
      if (!catalogId) return;
      const teamRaw = String(u.team ?? 'alpha').toLowerCase();
      const team: SandboxItemTeam =
        teamRaw === 'beta' || teamRaw === 'red' ? 'red' : 'blue';
      const pos = Array.isArray(u.pos) ? u.pos : [u.x ?? 0, 0, u.z ?? 0];
      items.push({
        id: String(u.id ?? `unit_${idx + 1}`),
        catalogId,
        team,
        x: finiteOr(pos[0], team === 'blue' ? -8 : 8),
        z: finiteOr(pos[2], 0),
        yawRad: u.yawRad !== undefined ? finiteOr(u.yawRad, 0) : team === 'red' ? Math.PI : 0,
      });
    });

    props.forEach((rawProp, idx) => {
      const p = rawProp as Record<string, unknown>;
      if (!p || typeof p !== 'object') return;
      const catalogId = String(p.catalogId ?? p.assetId ?? p.id ?? '').trim();
      if (!catalogId) return;
      const pos = Array.isArray(p.pos) ? p.pos : [p.x ?? 0, 0, p.z ?? 0];
      items.push({
        id: String(p.id ?? `prop_${idx + 1}`),
        catalogId,
        team: 'prop',
        x: finiteOr(pos[0], 0),
        z: finiteOr(pos[2], 0),
        yawRad: p.yawRad !== undefined ? finiteOr(p.yawRad, 0) : 0,
      });
    });

    if (items.length === 0) {
      return { ok: false, error: 'StageSpec has no valid "units" or "props" entries.' };
    }
    const title = String(candidate.title ?? 'Pasted StageSpec v1.0');
    notes.push(
      `Loaded StageSpec v1.0: ${units.length} unit(s), ${props.length} prop(s).`,
    );
    return {
      ok: true,
      kind: 'stage_spec',
      title,
      raw: candidate,
      notes,
      sandbox: {
        id: `spec_${Date.now()}`,
        title,
        terrain: normalizeTerrain(candidate.terrain),
        styleLayer: normalizeStyleLayer(candidate.styleLayer),
        blueDoctrine: normalizeDoctrine(doctrines.blue ?? candidate.blueDoctrine, 'blitz_aggressive'),
        redDoctrine: normalizeDoctrine(doctrines.red ?? candidate.redDoctrine, 'attrition_artillery'),
        durationSec: Math.max(4, Math.min(20, finiteOr(candidate.durationSec, 7))),
        seed: finiteOr(candidate.seed, 1944),
        items,
      },
    };
  }

  return {
    ok: false,
    error: 'Unrecognized JSON schema. Expected StageSpec v1.0 (units/props), SandboxConfig (items), or Manifest (beats).',
  };
}

/**
 * Wrap a Battle Sandbox session into a ready-to-export 9:16 Production Manifest JSON
 * so the Render & Export MP4 pipeline renders it with VO/SFX/captions seamlessly.
 */
export function buildSandboxManifestJson(
  config: SandboxConfig,
  plan: CompiledSandboxPlan,
): string {
  const heroCatalogId =
    plan.primaryAttacker?.catalogId ??
    config.items.find((i) => i.team === 'blue')?.catalogId ??
    'v44:ww2_sherman_silhouette';
  const manifest = {
    title: config.title,
    theaterLabel: `${config.terrain.toUpperCase().replace(/_/g, ' ')} · BATTLE SANDBOX`,
    aspectRatio: '9:16',
    silent: true,
    flags: [config.blueCountry ?? 'IN', config.redCountry ?? 'RU'],
    beats: [
      {
        id: config.id,
        actionPreset: 'GROUND_TANK_DUEL',
        catalogAssetId: heroCatalogId,
        styleLayer: config.styleLayer,
        durationSec: config.durationSec,
        world: { terrain: config.terrain === 'ocean' ? 'ocean' : 'desert' },
        camera: { mode: 'low_angle', fov: 44 },
        stageRunner: {
          title: config.title,
          seed: config.seed,
          terrain: config.terrain,
          styleLayer: config.styleLayer,
          durationSec: config.durationSec,
        },
        voText: `${config.title}. ${config.blueDoctrine.replace(/_/g, ' ')} engages ${config.redDoctrine.replace(/_/g, ' ')}.`,
      },
    ],
  };
  return JSON.stringify(manifest, null, 2);
}
