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

/** Two instant one-click starter battles using polished catalog assets. */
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
      { id: 'blue_sherman_1', catalogId: 'v44:ww2_sherman_silhouette', team: 'blue', x: -8.6, z: 0.0, yawRad: 0 },
      { id: 'blue_halftrack_1', catalogId: 'v44:ww2_halftrack_scout', team: 'blue', x: -10.8, z: 4.4, yawRad: 0 },
      { id: 'blue_arv_1', catalogId: 'v48:armored_recovery_vehicle', team: 'blue', x: -10.4, z: -4.4, yawRad: 0 },
      { id: 'red_flak_1', catalogId: 'v44:ww2_flak_88_emplacement', team: 'red', x: 9.2, z: -3.8, yawRad: Math.PI },
      { id: 'red_tobruk_1', catalogId: 'v44:ww2_tobruk_mg_pit', team: 'red', x: 8.8, z: 3.8, yawRad: Math.PI },
      { id: 'prop_casemate', catalogId: 'v44:ww2_regelbau_612_casemate', team: 'prop', x: 5.4, z: 0.0, yawRad: Math.PI },
      { id: 'prop_teeth_1', catalogId: 'v44:ww2_dragons_teeth_row', team: 'prop', x: 0.4, z: -4.4, yawRad: Math.PI / 2 },
      { id: 'prop_hedgehog_1', catalogId: 'v43:anti_tank_hedgehog', team: 'prop', x: 0.4, z: 4.4, yawRad: 0.25 },
      { id: 'prop_crater_1', catalogId: 'v47:mud_crater_berm', team: 'prop', x: -3.4, z: -4.2, yawRad: 0 },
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
      { id: 'blue_tel_1', catalogId: 'v48:s400_erector_tel', team: 'blue', x: -8.2, z: -0.4, yawRad: 0 },
      { id: 'blue_walker_1', catalogId: 'v45:heavy_biped_walker', team: 'blue', x: -6.2, z: 3.0, yawRad: 0 },
      { id: 'blue_ugv_1', catalogId: 'v45:ugv_swarm_carrier', team: 'blue', x: -6.4, z: -3.4, yawRad: 0 },
      { id: 'red_pantsir_1', catalogId: 'v48:pantsir_spaag_truck', team: 'red', x: 7.6, z: 2.6, yawRad: Math.PI },
      { id: 'red_laser_1', catalogId: 'v45:laser_ciws_dome', team: 'red', x: 7.4, z: -2.6, yawRad: Math.PI },
      { id: 'prop_hvdc', catalogId: 'v52:hvdc_converter_hall', team: 'prop', x: 4.0, z: 0.0, yawRad: Math.PI },
      { id: 'prop_chiller', catalogId: 'v52:liquid_cooling_chiller_bank', team: 'prop', x: 4.8, z: -4.2, yawRad: 0 },
      { id: 'prop_megapack', catalogId: 'v52:battery_megapack_array', team: 'prop', x: 1.4, z: 3.8, yawRad: 0 },
      { id: 'prop_gate', catalogId: 'v52:perimeter_blast_wall_gate', team: 'prop', x: 0.2, z: 0.0, yawRad: Math.PI / 2 },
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
  const d = Math.max(4, Math.min(60, durationSec));
  if (d >= 6.0) {
    return { launchSec: 3.4, impactSec: 4.8, hitStopSec: SIM_HIT_STOP_SEC };
  }
  const scale = d / 6.0;
  return {
    launchSec: Number((3.4 * scale).toFixed(2)),
    impactSec: Number((4.8 * scale).toFixed(2)),
    hitStopSec: SIM_HIT_STOP_SEC,
  };
}

/** Deterministic multi-shot beat-synced camera cut list. */
export function buildCameraShotList(durationSec: number): CameraShotBeat[] {
  const d = Math.max(4, Math.min(60, durationSec));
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
  const durationSec = Math.max(4, Math.min(60, config.durationSec));
  const shots = buildCameraShotList(durationSec);
  const { launchSec, impactSec, hitStopSec } = getImpactTiming(durationSec);

  const spacedItems = resolveSandboxSpacing(config.items);
  const blueItems = spacedItems.filter((i) => i.team === 'blue');
  const redItems = spacedItems.filter((i) => i.team === 'red');
  const propItems = spacedItems.filter((i) => i.team === 'prop');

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

/** Deterministic f(t) time warp producing a crisp 0.08s hit-stop slow-mo (0.22x) on impact. */
export function evalHitStopSimTime(
  localT: number,
  impactSec: number,
  hitStopSec = SIM_HIT_STOP_SEC,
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

  const finalize = (pos: Vec3, target: Vec3, fov: number, shotId: SandboxCameraFrame['shotId'], shotLabel: string): SandboxCameraFrame => {
    const gMin = sampleGroundHeight(plan.spec.terrain, pos.x, pos.z) + 1.2;
    const clampedPos = { x: pos.x, y: Math.max(gMin, pos.y), z: pos.z };
    const safePos = enforceCameraClearance(clampedPos, target, obstacles, 1.2, 1.45);
    const finalY = Math.max(sampleGroundHeight(plan.spec.terrain, safePos.x, safePos.z) + 1.2, safePos.y);
    return {
      shot: {
        pos: { x: safePos.x, y: finalY, z: safePos.z },
        target,
        fov,
      },
      shotId,
      shotLabel,
      hitStopActive: warp.hitStopActive,
      flashAlpha: warp.flashAlpha,
      simTimeSec: simT,
    };
  };

  if (effectiveId === 'wide') {
    const subjects: Vec3[] =
      allSubjects && allSubjects.length >= 2
        ? [...allSubjects, heroPos, targetPos]
        : [
            { x: heroPos.x - 1.5, y: heroPos.y, z: heroPos.z - 2 },
            { x: targetPos.x + 2.0, y: targetPos.y + 1.8, z: targetPos.z + 2 },
          ];
    const base = computeDualSubjectShot({
      subjects,
      aspect,
      fovDeg: 46,
      azimuthRad: 0.42 - u * 0.22,
      elevationRad: 0.44,
      padding: 1.24,
      obstacles,
      minGroundY: 1.2,
      clearanceFactor: 1.45,
    });
    return finalize(base.pos, base.target, base.fov, 'wide', 'Wide Establishing');
  }

  if (effectiveId === 'low_hero') {
    const push = monumentalLowAngle ? 0.88 : 1.0;
    const dx = targetPos.x - heroPos.x;
    const dz = targetPos.z - heroPos.z;
    const len = Math.max(0.1, Math.hypot(dx, dz));
    const fx = dx / len;
    const fz = dz / len;
    const pos: Vec3 = {
      x: heroPos.x - fx * (6.2 - u * 1.2) * push - fz * 3.8,
      y: heroPos.y + (monumentalLowAngle ? 1.45 : 1.85) - u * 0.2,
      z: heroPos.z - fz * (6.2 - u * 1.2) * push + fx * 3.8,
    };
    const tgt: Vec3 = {
      x: heroPos.x + fx * (2.6 + u * 1.8),
      y: heroPos.y + 1.25,
      z: heroPos.z + fz * (2.6 + u * 1.8),
    };
    return finalize(pos, tgt, 39, 'low_hero', 'Low-Angle Hero Push-In');
  }

  if (effectiveId === 'chase') {
    // Snap to tight target shot 0.15s before arrival so viewer watches the shell hit
    if (localT >= plan.impactSec - 0.15 && preset === 'auto') {
      const targetObs = obstacles.find(
        (o) => Math.hypot(o.center.x - targetPos.x, o.center.z - targetPos.z) < 4.5,
      );
      const blastRadius = Math.max(2.6, (targetObs?.radius ?? 2.2) * 1.1);
      const shot = computeMajorHitZoomOutShot({
        impactCenter: { x: targetPos.x, y: targetPos.y + 0.85, z: targetPos.z },
        boundingRadius: blastRadius,
        t: localT,
        impactSec: plan.impactSec,
        azimuthRad: -0.52,
        elevationRad: monumentalLowAngle ? 0.24 : 0.34,
        fovDeg: 36,
        shakeAmp: localT >= plan.impactSec ? 0.44 : 0,
        obstacles,
        minGroundY: 1.2,
      });
      return finalize(shot.pos, shot.target, 36, 'impact', 'Tight Impact Cam');
    }
    const proj = evalProjectileArcPos(plan, simT);
    const ahead = evalProjectileArcPos(plan, Math.min(plan.impactSec, simT + 0.08));
    const dx = ahead.x - proj.x;
    const dz = ahead.z - proj.z;
    const len = Math.max(0.1, Math.hypot(dx, dz));
    const fx = dx / len;
    const fz = dz / len;
    const preferredPos: Vec3 = {
      x: proj.x - fx * 4.4 + fz * 2.4,
      y: Math.max(1.55, proj.y + 1.65),
      z: proj.z - fz * 4.4 - fx * 2.4,
    };
    const framed = ensureDualSubjectPortraitFraming({
      attacker: heroPos,
      munition: proj,
      target: targetPos,
      aspect,
      fovDeg: 55,
      margin: 0.86,
      obstacles,
      minGroundY: 1.2,
      clearanceFactor: 1.45,
      preferredPos,
    });
    return finalize(framed.pos, framed.target, 55, 'chase', 'Firing / Projectile Follow');
  }

  if (effectiveId === 'impact') {
    const targetObs = obstacles.find(
      (o) => Math.hypot(o.center.x - targetPos.x, o.center.z - targetPos.z) < 4.5,
    );
    const blastRadius = Math.max(2.8, (targetObs?.radius ?? 2.4) * 1.15);
    const shot = computeMajorHitZoomOutShot({
      impactCenter: { x: targetPos.x, y: targetPos.y + 0.9, z: targetPos.z },
      boundingRadius: blastRadius,
      t: localT,
      impactSec: plan.impactSec,
      azimuthRad: -0.52,
      elevationRad: monumentalLowAngle ? 0.24 : 0.36,
      fovDeg: 36,
      shakeAmp: localT >= plan.impactSec ? 0.44 : 0,
      obstacles,
      minGroundY: 1.2,
    });
    return finalize(shot.pos, shot.target, 36, 'impact', 'Impact Tight Hold');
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

  // Aftermath pullback rising wide over craters, smoke, and surviving forces
  const rise = Math.max(0, Math.min(1, u));
  const base = computeDualSubjectShot({
    subjects: [
      { x: heroPos.x - 1.5, y: heroPos.y, z: heroPos.z - 2.5 },
      { x: targetPos.x + 2.5, y: targetPos.y + 2.2, z: targetPos.z + 2.5 },
    ],
    aspect,
    fovDeg: 48,
    azimuthRad: 0.25 + rise * 0.42,
    elevationRad: 0.42 + rise * 0.28,
    padding: 1.28 + rise * 0.22,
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

/**
 * Deterministic 6-pass pairwise separation so sandbox vehicles, emplacements,
 * and bunkers never clip or congest into each other while preserving an open center lane.
 */
export function resolveSandboxSpacing(
  items: readonly SandboxPlacementItem[],
  minClearance = 1.85,
  passes = 8,
): SandboxPlacementItem[] {
  const out = items.map((it) => ({ ...it }));
  const radiusOf = (it: SandboxPlacementItem): number => {
    const id = it.catalogId.toLowerCase();
    if (id.includes('s400') || id.includes('erector') || id.includes('transporter') || id.includes('tel') || id.includes('himars') || id.includes('ac130')) return 3.35;
    if (id.includes('casemate') || id.includes('hall') || id.includes('hangar') || id.includes('tank_farm') || id.includes('depot')) return 3.0;
    if (id.includes('counter_battery') || id.includes('radar') || id.includes('pantsir') || id.includes('recovery') || id.includes('truck') || id.includes('tank') || id.includes('sherman') || id.includes('halftrack') || id.includes('flak') || id.includes('ifv')) return 2.75;
    if (id.includes('teeth') || id.includes('gate') || id.includes('chiller') || id.includes('megapack') || id.includes('bunker')) return 2.0;
    return 1.45;
  };
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        const minDist = radiusOf(a) + radiusOf(b) + minClearance * 0.5;
        if (dist < minDist) {
          const ang = ((i * 2.3 + j * 4.1 + p * 0.7) % (Math.PI * 2));
          const nx = dist > 0.001 ? dx / dist : Math.cos(ang);
          const nz = dist > 0.001 ? dz / dist : Math.sin(ang);
          const push = (minDist - dist) * 0.5;
          a.x = Math.max(-14.5, Math.min(14.5, a.x - nx * push));
          a.z = Math.max(-9.5, Math.min(9.5, a.z - nz * push));
          b.x = Math.max(-14.5, Math.min(14.5, b.x + nx * push));
          b.z = Math.max(-9.5, Math.min(9.5, b.z + nz * push));
        }
      }
    }
  }
  return out;
}


const SHORTHAND_PROP_MAP: Record<string, string> = {
  sandbag_wall: 'v44:ww2_tobruk_mg_pit',
  boulder: 'v47:mud_crater_berm',
  fuel_tank: 'v47:fuel_bladder_berm',
  bunker: 'v44:ww2_regelbau_612_casemate',
  building: 'v52:hvdc_converter_hall',
};

function resolveCatalogIdSafe(rawId: string): string | null {
  if (!rawId) return null;
  if (CATALOG_ASSETS.some((a) => a.id === rawId)) return rawId;
  const mapped = SHORTHAND_PROP_MAP[rawId];
  if (mapped && CATALOG_ASSETS.some((a) => a.id === mapped)) return mapped;
  const suffix = rawId.includes(':') ? rawId.split(':', 2)[1] : rawId;
  const bySuffix = CATALOG_ASSETS.find((a) => a.id.endsWith(`:${suffix}`) || a.rawKind === suffix);
  return bySuffix ? bySuffix.id : null;
}

/**
 * Universal "Paste & Run" JSON parser for Director-studio:
 * Accepts StageSpec v1.0 (`units`/`props`), SandboxConfig (`items`),
 * AND Production Manifest (`beats`) in one box.
 */
export function parseStageScriptToSandbox(rawJson: string): {
  config?: SandboxConfig;
  warnings?: string[];
  error?: string;
} {
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawJson.trim());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'JSON must be a StageSpec, SandboxConfig, or Manifest object.' };
    }
    data = parsed as Record<string, unknown>;
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid JSON syntax.' };
  }

  const warnings: string[] = [];
  const validTerrains: TerrainHeightKind[] = [
    'ocean', 'desert_dunes', 'snow_ridges', 'runway_tarmac', 'muddy_plains', 'orbital_earth',
  ];
  const validStyles: DioramaStyleLayerId[] = [
    'modern_tactical', 'blood_dragon_neon', 'ww1_sepia_mud',
    'ww2_newsreel_olive', 'scifi_orbital_cyan', 'ai_swarm_amber',
  ];

  const terrain =
    typeof data.terrain === 'string' && validTerrains.includes(data.terrain as TerrainHeightKind)
      ? (data.terrain as TerrainHeightKind)
      : 'desert_dunes';
  const styleLayer =
    typeof data.styleLayer === 'string' && validStyles.includes(data.styleLayer as DioramaStyleLayerId)
      ? (data.styleLayer as DioramaStyleLayerId)
      : 'modern_tactical';
  const durationSec =
    typeof data.durationSec === 'number' && Number.isFinite(data.durationSec)
      ? Math.max(4, Math.min(60, data.durationSec))
      : 7.0;
  const seed = typeof data.seed === 'number' && Number.isFinite(data.seed) ? data.seed : 2026;
  const title = typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Scripted Battle';
  const id = typeof data.id === 'string' && data.id.trim() ? data.id.trim() : `script_${seed}`;
  const items: SandboxPlacementItem[] = [];

  if (Array.isArray(data.items)) {
    for (const raw of data.items) {
      if (!raw || typeof raw !== 'object') continue;
      const it = raw as Record<string, unknown>;
      const cid = resolveCatalogIdSafe(String(it.catalogId ?? it.assetId ?? ''));
      if (!cid) { warnings.push(`Skipped: ${String(it.catalogId ?? it.assetId)}`); continue; }
      const team: SandboxItemTeam = it.team === 'blue' || it.team === 'red' || it.team === 'prop' ? it.team : 'blue';
      items.push({
        id: String(it.id ?? `item_${items.length + 1}`),
        catalogId: cid, team,
        x: typeof it.x === 'number' ? it.x : 0,
        z: typeof it.z === 'number' ? it.z : 0,
        yawRad: typeof it.yawRad === 'number' ? it.yawRad : 0,
      });
    }
  } else if (Array.isArray(data.units) || Array.isArray(data.props)) {
    if (Array.isArray(data.units)) {
      for (const raw of data.units) {
        if (!raw || typeof raw !== 'object') continue;
        const u = raw as Record<string, unknown>;
        const cid = resolveCatalogIdSafe(String(u.assetId ?? u.catalogId ?? ''));
        if (!cid) { warnings.push(`Skipped unit: ${String(u.assetId ?? u.catalogId)}`); continue; }
        const pos = (u.pos && typeof u.pos === 'object' ? u.pos : {}) as Record<string, unknown>;
        const team: SandboxItemTeam = u.faction === 'red' ? 'red' : 'blue';
        items.push({
          id: String(u.id ?? `unit_${items.length + 1}`),
          catalogId: cid, team,
          x: typeof pos.x === 'number' ? pos.x : team === 'blue' ? -4 : 4,
          z: typeof pos.z === 'number' ? pos.z : 0,
          yawRad: team === 'red' ? Math.PI : 0,
        });
      }
    }
    if (Array.isArray(data.props)) {
      for (const raw of data.props) {
        if (!raw || typeof raw !== 'object') continue;
        const p = raw as Record<string, unknown>;
        const cid = resolveCatalogIdSafe(String(p.assetId ?? p.catalogId ?? ''));
        if (!cid) { warnings.push(`Skipped prop: ${String(p.assetId ?? p.catalogId)}`); continue; }
        const pos = (p.pos && typeof p.pos === 'object' ? p.pos : {}) as Record<string, unknown>;
        items.push({
          id: String(p.id ?? `prop_${items.length + 1}`),
          catalogId: cid, team: 'prop',
          x: typeof pos.x === 'number' ? pos.x : 0,
          z: typeof pos.z === 'number' ? pos.z : 0,
          yawRad: typeof p.yawRad === 'number' ? p.yawRad : 0,
        });
      }
    }
  } else if (Array.isArray(data.beats) && data.beats.length > 0) {
    // Auto-convert Manifest beats into a live Sandbox skirmish using matching catalog units
    const blob = data.beats.map((b) => JSON.stringify(b)).join(' ').toUpperCase();
    if (/POTTY|AC-?130|GUNSHIP/.test(blob)) {
      items.push({ id: 'b_potty', catalogId: 'v55:blue_porta_potty', team: 'blue', x: -4, z: 0, yawRad: 0 });
      items.push({ id: 'r_ac130', catalogId: 'v55:ac130u_spooky', team: 'red', x: 4, z: 0, yawRad: Math.PI });
    } else if (/TANK|ARMOR|LONGEWALA|RIDGE/.test(blob)) {
      items.push({ id: 'b_t1', catalogId: 'v44:ww2_sherman_silhouette', team: 'blue', x: -7, z: -2, yawRad: 0 });
      items.push({ id: 'b_t2', catalogId: 'v44:ww2_halftrack_scout', team: 'blue', x: -7, z: 2, yawRad: 0 });
      items.push({ id: 'r_t1', catalogId: 'v44:ww2_sherman_silhouette', team: 'red', x: 7, z: -2, yawRad: Math.PI });
      items.push({ id: 'r_t2', catalogId: 'v48:pantsir_spaag_truck', team: 'red', x: 7, z: 2, yawRad: Math.PI });
    } else {
      items.push({ id: 'b_u1', catalogId: 'v48:s400_erector_tel', team: 'blue', x: -7, z: 0, yawRad: 0 });
      items.push({ id: 'r_u1', catalogId: 'v48:pantsir_spaag_truck', team: 'red', x: 7, z: 0, yawRad: Math.PI });
    }
    warnings.push('Auto-mapped Manifest beats to live Sandbox units.');
  }

  if (items.length === 0) {
    return { error: warnings.length ? warnings.join(' | ') : 'No valid units, props, or beats found.' };
  }

  const spacedItems = resolveSandboxSpacing(items);
  return {
    config: {
      id, title, terrain, styleLayer,
      blueDoctrine: 'blitz_aggressive',
      redDoctrine: 'attrition_artillery',
      durationSec, seed, items: spacedItems,
    },
    warnings: warnings.length ? warnings : undefined,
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

// ============================================================================
// TABS / UEBS DETERMINISTIC FIXED-TIMESTEP BATTLE SIMULATION ENGINE
// Fixed dt = 1/60s, seeded Mulberry32 PRNG, ZERO Math.random()
// Visuals strictly mirror SimEntity / SimProjectile / SimEvent state.
// ============================================================================

export const SIM_FIXED_DT = 1 / 60;
export const SIM_GRAVITY = 11.5;
export const SIM_HIT_STOP_SEC = 0.08;
export const SIM_AIM_TOLERANCE_RAD = (12 * Math.PI) / 180;

export type SimDomain = 'ground' | 'air' | 'naval' | 'static';
export type SimUnitState = 'idle' | 'moving' | 'aiming' | 'firing' | 'dead';
export type SimProjectileKind = 'shell' | 'tracer' | 'missile';
export type SimEventType = 'fire' | 'hit' | 'kill';
export type SimBattlePhase =
  | 'opening'
  | 'clash'
  | 'victory_blue'
  | 'victory_red'
  | 'stalemate';

export interface SimEntity {
  id: string;
  catalogId: string;
  team: SandboxItemTeam;
  domain: SimDomain;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  yawVel: number;
  accelRate: number;
  decelRate: number;
  turnRate: number;
  hp: number;
  maxHp: number;
  range: number;
  cooldown: number;
  fireRate: number; // shots per second
  dmg: number;
  projSpeed: number;
  cruiseAlt: number;
  radius: number;
  height: number;
  speed: number;
  projKind: SimProjectileKind;
  isAntiAir: boolean;
  muzzleOffset: Vec3;
  muzzleDirLocal: Vec3;
  targetId: string | null;
  state: SimUnitState;
  recoil: number;
  pitchRad: number;
  rollRad: number;
  bankRad: number;
  hitTiltX: number;
  hitTiltZ: number;
  deadAtSec: number | null;
  wreckTiltX: number;
  wreckTiltZ: number;
  lastShotSec: number;
  orbitSign: number;
}

export interface SimProjectile {
  id: string;
  kind: SimProjectileKind;
  team: 'blue' | 'red';
  attackerId: string;
  targetId: string | null;
  pos: Vec3;
  prevPos: Vec3;
  vel: Vec3;
  fireDir: Vec3;
  speed: number;
  dmg: number;
  age: number;
  expectedFlightSec: number;
  maxAge: number;
  turnRate: number;
  active: boolean;
}

export interface SimEvent {
  t: number;
  type: SimEventType;
  pos: Vec3;
  attackerId: string;
  targetId: string | null;
  projectileId?: string;
  projKind?: SimProjectileKind;
  damage?: number;
  blockedByCover?: boolean;
  sfx?: 'launch' | 'impact' | 'kill';
  flightSec?: number;
}

export interface BattleSimState {
  timeSec: number;
  tick: number;
  terrain: TerrainHeightKind;
  seed: number;
  rngState: number;
  blueDoctrine: CommanderDoctrine;
  redDoctrine: CommanderDoctrine;
  entities: SimEntity[];
  projectiles: SimProjectile[];
  events: SimEvent[];
  blueAlive: number;
  redAlive: number;
  blueTotal: number;
  redTotal: number;
  phase: SimBattlePhase;
  victoryAtSec: number | null;
  nextProjId: number;
}

export interface SimEntitySnapshot {
  id: string;
  catalogId: string;
  team: SandboxItemTeam;
  domain: SimDomain;
  pos: Vec3;
  yaw: number;
  hp: number;
  maxHp: number;
  state: SimUnitState;
  recoil: number;
  pitchRad: number;
  rollRad: number;
  bankRad: number;
  hitTiltX: number;
  hitTiltZ: number;
  wreckTiltX: number;
  wreckTiltZ: number;
  deadAtSec: number | null;
  targetId: string | null;
  radius: number;
}

export interface SimProjectileSnapshot {
  id: string;
  kind: SimProjectileKind;
  team: 'blue' | 'red';
  pos: Vec3;
  vel: Vec3;
}

export interface BattleSimSnapshot {
  timeSec: number;
  phase: SimBattlePhase;
  blueAlive: number;
  redAlive: number;
  blueTotal: number;
  redTotal: number;
  victoryAtSec: number | null;
  entities: SimEntitySnapshot[];
  projectiles: SimProjectileSnapshot[];
}

export interface BakedBattleSim {
  config: SandboxConfig;
  durationSec: number;
  fixedDt: number;
  sampleDt: number;
  snapshots: BattleSimSnapshot[];
  events: SimEvent[];
  finalState: BattleSimState;
}

export interface SimSpawnOverride {
  x?: number;
  z?: number;
  yawRad?: number;
  radius?: number;
  muzzleOffset?: Vec3;
  muzzleDirLocal?: Vec3;
}

export interface DirectorCameraFrame {
  shot: FramedShot;
  shotId: 'opening' | 'proj_follow' | 'hit_tight' | 'kill_cam' | 'victory' | CameraShotPreset;
  shotLabel: string;
  hitStopActive: boolean;
  flashAlpha: number;
  simTimeSec: number;
  shakeAmp: number;
  activeEvent: SimEvent | null;
}

/** Deterministic Mulberry32 PRNG step (zero Math.random()). */
function nextSeeded01(sim: BattleSimState): number {
  sim.rngState = (sim.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(sim.rngState ^ (sim.rngState >>> 15), 1 | sim.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function wrapAngleRad(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function classifySimDomain(catalogId: string, team: SandboxItemTeam): SimDomain {
  if (team === 'prop') return 'static';
  const id = catalogId.toLowerCase();
  if (
    /(jet|fighter|bomber|biplane|heli|chopper|uav|drone_fixed|dropship|ac130|spooky|aircraft|plane|awacs|osprey|vtol)/.test(
      id,
    ) &&
    !/(shelter|hangar|helipad|winch|deflector)/.test(id)
  ) {
    return 'air';
  }
  if (
    /(carrier|destroyer|frigate|cruiser|corvette|submarine|sub_|boat|patrol|tanker|barge|amphib|ship|vessel|hovercraft)/.test(
      id,
    )
  ) {
    return 'naval';
  }
  return 'ground';
}

function isAntiAirCatalogId(catalogId: string): boolean {
  return /(s400|patriot|pantsir|spaag|flak|ciws|aa_gun|sam|ad_|air_defense|shilka|tunguska|buk|tor_)/.test(
    catalogId.toLowerCase(),
  );
}

interface UnitCombatStats {
  hp: number;
  range: number;
  fireRate: number;
  dmg: number;
  projSpeed: number;
  cruiseAlt: number;
  speed: number;
  radius: number;
  height: number;
  projKind: SimProjectileKind;
  isAntiAir: boolean;
  muzzleOffset: Vec3;
}

function deriveUnitStats(
  catalogId: string,
  domain: SimDomain,
  doctrine: CommanderDoctrine,
): UnitCombatStats {
  const id = catalogId.toLowerCase();
  const isAA = isAntiAirCatalogId(catalogId);
  const docRangeBoost = doctrine === 'attrition_artillery' ? 1.16 : 0.96;
  const docSpeedBoost = doctrine === 'blitz_aggressive' ? 1.28 : 0.85;

  if (domain === 'static') {
    const isLarge = /(casemate|hall|hangar|bunker|shelter)/.test(id);
    return {
      hp: 9999,
      range: 0,
      fireRate: 0,
      dmg: 0,
      projSpeed: 0,
      cruiseAlt: 0,
      speed: 0,
      radius: isLarge ? 2.15 : 1.35,
      height: isLarge ? 2.2 : 1.25,
      projKind: 'tracer',
      isAntiAir: false,
      muzzleOffset: { x: 0, y: 0, z: 0 },
    };
  }

  if (domain === 'air') {
    const isGunship = /(ac130|spooky|bomber|dropship)/.test(id);
    return {
      hp: isGunship ? 145 : 95,
      range: (isGunship ? 22 : 19) * docRangeBoost,
      fireRate: isGunship ? 1.1 : 0.72,
      dmg: isGunship ? 24 : 28,
      projSpeed: isGunship ? 24 : 21,
      cruiseAlt: isGunship ? 5.6 : 4.8,
      speed: (isGunship ? 3.2 : 5.4) * docSpeedBoost,
      radius: isGunship ? 1.9 : 1.35,
      height: 1.4,
      projKind: isGunship ? 'tracer' : 'missile',
      isAntiAir: false,
      muzzleOffset: { x: 1.35, y: -0.25, z: 0 },
    };
  }

  if (domain === 'naval') {
    return {
      hp: 210,
      range: 22 * docRangeBoost,
      fireRate: 0.6,
      dmg: 32,
      projSpeed: 18,
      cruiseAlt: 0,
      speed: 1.6 * docSpeedBoost,
      radius: 2.6,
      height: 2.4,
      projKind: 'missile',
      isAntiAir: isAA,
      muzzleOffset: { x: 1.8, y: 1.3, z: 0 },
    };
  }

  // Ground classes
  if (/(s400|patriot|himars|mlrs|artillery|howitzer|mortar)/.test(id)) {
    return {
      hp: 95,
      range: 23 * docRangeBoost,
      fireRate: 0.45,
      dmg: 42,
      projSpeed: 17,
      cruiseAlt: 0,
      speed: 0.9 * docSpeedBoost,
      radius: 1.65,
      height: 1.85,
      projKind: /(s400|patriot)/.test(id) ? 'missile' : 'shell',
      isAntiAir: isAA,
      muzzleOffset: { x: 1.2, y: 1.65, z: 0 },
    };
  }

  if (/(pantsir|flak|ciws|spaag|aa_gun)/.test(id)) {
    const isMissileAA = /pantsir/.test(id);
    const isStaticEmpl = /(flak|ciws|tobruk|emplacement)/.test(id);
    return {
      hp: isStaticEmpl ? 105 : 110,
      range: 19 * docRangeBoost,
      fireRate: isMissileAA ? 0.68 : 1.05,
      dmg: isMissileAA ? 30 : 20,
      projSpeed: isMissileAA ? 19 : 25,
      cruiseAlt: 0,
      speed: isStaticEmpl ? 0 : 1.45 * docSpeedBoost,
      radius: 1.4,
      height: 1.6,
      projKind: isMissileAA ? 'missile' : /(flak)/.test(id) ? 'shell' : 'tracer',
      isAntiAir: true,
      muzzleOffset: { x: 1.15, y: 1.35, z: 0 },
    };
  }

  if (/(tank|sherman|abrams|t90|t72|leopard|walker|mech)/.test(id)) {
    return {
      hp: 135,
      range: 17.5 * docRangeBoost,
      fireRate: 0.56,
      dmg: 38,
      projSpeed: 18.5,
      cruiseAlt: 0,
      speed: 2.1 * docSpeedBoost,
      radius: 1.55,
      height: 1.55,
      projKind: 'shell',
      isAntiAir: false,
      muzzleOffset: { x: 1.65, y: 1.1, z: 0 },
    };
  }

  if (/(tobruk|mg_pit|emplacement)/.test(id)) {
    return {
      hp: 85,
      range: 15.5 * docRangeBoost,
      fireRate: 1.25,
      dmg: 14,
      projSpeed: 26,
      cruiseAlt: 0,
      speed: 0,
      radius: 1.2,
      height: 1.1,
      projKind: 'tracer',
      isAntiAir: false,
      muzzleOffset: { x: 0.9, y: 0.95, z: 0 },
    };
  }

  if (/(soldier|infantry|squad|rifle|rpg|sniper|trooper|officer|porta_potty)/.test(id)) {
    const isPropHumor = id.includes('porta_potty');
    return {
      hp: isPropHumor ? 60 : 58,
      range: isPropHumor ? 0 : 12.5 * docRangeBoost,
      fireRate: isPropHumor ? 0 : 1.0,
      dmg: isPropHumor ? 0 : 11,
      projSpeed: 23,
      cruiseAlt: 0,
      speed: isPropHumor ? 0 : 1.65 * docSpeedBoost,
      radius: 0.72,
      height: 1.35,
      projKind: id.includes('rpg') ? 'missile' : 'tracer',
      isAntiAir: false,
      muzzleOffset: { x: 0.65, y: 1.05, z: 0 },
    };
  }

  // Default IFV / halftrack / UGV / recovery vehicle
  return {
    hp: 105,
    range: 15.5 * docRangeBoost,
    fireRate: 0.95,
    dmg: 17,
    projSpeed: 24,
    cruiseAlt: 0,
    speed: 2.35 * docSpeedBoost,
    radius: 1.35,
    height: 1.45,
    projKind: 'tracer',
    isAntiAir: false,
    muzzleOffset: { x: 1.25, y: 1.15, z: 0 },
  };
}

function getWorldMuzzlePos(ent: SimEntity): Vec3 {
  const c = Math.cos(ent.yaw);
  const s = Math.sin(ent.yaw);
  // Apply recoil kickback & suspension pitch to local barrel muzzle offset
  const recoilShift = ent.recoil * 0.24;
  const ox = ent.muzzleOffset.x - recoilShift;
  const oy = ent.muzzleOffset.y + Math.sin(ent.pitchRad) * ox;
  const oz = ent.muzzleOffset.z;
  return {
    x: ent.pos.x + ox * c + oz * s,
    y: ent.pos.y + oy,
    z: ent.pos.z - ox * s + oz * c,
  };
}

function getWorldMuzzleDir(ent: SimEntity): Vec3 {
  const c = Math.cos(ent.yaw);
  const s = Math.sin(ent.yaw);
  const lx = ent.muzzleDirLocal.x;
  const ly = ent.muzzleDirLocal.y + Math.sin(ent.pitchRad) * lx;
  const lz = ent.muzzleDirLocal.z;
  const wx = lx * c + lz * s;
  const wz = -lx * s + lz * c;
  const len = Math.max(1e-4, Math.hypot(wx, ly, wz));
  return { x: wx / len, y: ly / len, z: wz / len };
}

function deriveHandlingRates(
  catalogId: string,
  domain: SimDomain,
): { accelRate: number; decelRate: number; turnRate: number } {
  const id = catalogId.toLowerCase();
  if (domain === 'static') return { accelRate: 0, decelRate: 0, turnRate: 0 };
  if (domain === 'air') return { accelRate: 6.5, decelRate: 5.0, turnRate: 2.1 };
  if (domain === 'naval') return { accelRate: 1.0, decelRate: 1.5, turnRate: 0.95 };
  if (/(s400|patriot|himars|mlrs|artillery|howitzer|mortar)/.test(id)) {
    return { accelRate: 1.5, decelRate: 2.4, turnRate: 1.25 };
  }
  if (/(tank|sherman|abrams|t90|t72|leopard|walker|mech)/.test(id)) {
    return { accelRate: 2.6, decelRate: 4.2, turnRate: 1.95 };
  }
  if (/(soldier|infantry|squad|rifle|rpg|sniper|trooper|officer)/.test(id)) {
    return { accelRate: 8.5, decelRate: 10.5, turnRate: 5.8 };
  }
  return { accelRate: 4.0, decelRate: 5.8, turnRate: 2.8 };
}

/** Shortest distance from point P to line segment A -> B (swept collision check). */
function distPointToSegmentSq(p: Vec3, a: Vec3, b: Vec3): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const lenSq = abx * abx + aby * aby + abz * abz;
  if (lenSq < 1e-6) {
    return (p.x - a.x) ** 2 + (p.y - a.y) ** 2 + (p.z - a.z) ** 2;
  }
  let t = ((p.x - a.x) * abx + (p.y - a.y) * aby + (p.z - a.z) * abz) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  return (p.x - cx) ** 2 + (p.y - cy) ** 2 + (p.z - cz) ** 2;
}

/** Create a fresh deterministic BattleSimState from a SandboxConfig. */
export function createBattleSimEngine(
  config: SandboxConfig,
  overrides?: Readonly<Record<string, SimSpawnOverride>>,
): BattleSimState {
  const entities: SimEntity[] = config.items.map((item, idx) => {
    const domain = classifySimDomain(item.catalogId, item.team);
    const doctrine = item.team === 'red' ? config.redDoctrine : config.blueDoctrine;
    const stats = deriveUnitStats(item.catalogId, domain, doctrine);
    const handling = deriveHandlingRates(item.catalogId, domain);
    const hardpoints = resolveWeaponHardpoints(item.catalogId);
    const ov = overrides?.[item.id];
    const x = ov?.x ?? item.x;
    const z = ov?.z ?? item.z;
    const groundY = sampleGroundHeight(config.terrain, x, z);
    const y = domain === 'air' ? Math.max(groundY + stats.cruiseAlt, stats.cruiseAlt) : groundY;
    const defaultYaw = item.team === 'red' ? Math.PI : 0;
    const yaw = ov?.yawRad ?? item.yawRad ?? defaultYaw;
    // Slight deterministic staggered initial cooldown so salvos ripple naturally instead of firing on exact same frame
    const initialCd =
      domain === 'static' || stats.fireRate <= 0
        ? 999
        : 0.35 + ((idx * 37 + config.seed) % 100) / 145;

    const rawDir = ov?.muzzleDirLocal ?? hardpoints.launchDirLocal;
    const dLen = Math.max(1e-4, Math.hypot(rawDir.x, rawDir.y, rawDir.z));
    const muzzleOffset = ov?.muzzleOffset ?? (domain === 'static' ? { x: 0, y: 0, z: 0 } : hardpoints.muzzleLocal ?? stats.muzzleOffset);

    return {
      id: item.id,
      catalogId: item.catalogId,
      team: item.team,
      domain,
      pos: { x, y, z },
      vel: { x: 0, y: 0, z: 0 },
      yaw,
      yawVel: 0,
      accelRate: handling.accelRate,
      decelRate: handling.decelRate,
      turnRate: handling.turnRate,
      hp: stats.hp,
      maxHp: stats.hp,
      range: stats.range,
      cooldown: initialCd,
      fireRate: stats.fireRate,
      dmg: stats.dmg,
      projSpeed: stats.projSpeed,
      cruiseAlt: stats.cruiseAlt,
      radius: ov?.radius ? Math.max(0.65, Math.min(3.2, ov.radius * 0.85)) : stats.radius,
      height: stats.height,
      speed: stats.speed,
      projKind: stats.projKind,
      isAntiAir: stats.isAntiAir,
      muzzleOffset: { ...muzzleOffset },
      muzzleDirLocal: { x: rawDir.x / dLen, y: rawDir.y / dLen, z: rawDir.z / dLen },
      targetId: null,
      state: 'idle',
      recoil: 0,
      pitchRad: 0,
      rollRad: 0,
      bankRad: 0,
      hitTiltX: 0,
      hitTiltZ: 0,
      deadAtSec: null,
      wreckTiltX: 0,
      wreckTiltZ: 0,
      lastShotSec: -99,
      orbitSign: idx % 2 === 0 ? 1 : -1,
    };
  });

  const blueTotal = entities.filter((e) => e.team === 'blue').length;
  const redTotal = entities.filter((e) => e.team === 'red').length;

  return {
    timeSec: 0,
    tick: 0,
    terrain: config.terrain,
    seed: config.seed,
    rngState: (Math.floor(config.seed * 7919) ^ 0x5f3759df) | 0,
    blueDoctrine: config.blueDoctrine,
    redDoctrine: config.redDoctrine,
    entities,
    projectiles: [],
    events: [],
    blueAlive: blueTotal,
    redAlive: redTotal,
    blueTotal,
    redTotal,
    phase: 'opening',
    victoryAtSec: null,
    nextProjId: 1,
  };
}

/**
 * Execute ONE deterministic fixed-timestep tick (dt = 1/60s) in exact order:
 *  a) ACQUIRE  b) STEER  c) AIM & FIRE  d) IMPACT & DAMAGE
 */
export function stepBattleSimTick(sim: BattleSimState, dt: number = SIM_FIXED_DT): void {
  sim.tick += 1;
  sim.timeSec = sim.tick * dt;
  const entities = sim.entities;
  const entityById = new Map<string, SimEntity>();
  for (let i = 0; i < entities.length; i++) {
    entityById.set(entities[i].id, entities[i]);
  }

  // ---- a) ACQUIRE ----
  for (let i = 0; i < entities.length; i++) {
    const u = entities[i];
    if (u.domain === 'static' || u.state === 'dead') {
      u.targetId = null;
      continue;
    }

    let bestAir: SimEntity | null = null;
    let bestAirDist = Infinity;
    let bestAny: SimEntity | null = null;
    let bestAnyDist = Infinity;

    for (let j = 0; j < entities.length; j++) {
      const e = entities[j];
      if (e.team === u.team || e.team === 'prop' || e.domain === 'static' || e.state === 'dead') {
        continue;
      }
      const d = Math.hypot(e.pos.x - u.pos.x, e.pos.z - u.pos.z);
      if (e.domain === 'air' && d < bestAirDist) {
        bestAirDist = d;
        bestAir = e;
      }
      if (d < bestAnyDist) {
        bestAnyDist = d;
        bestAny = e;
      }
    }

    const picked = u.isAntiAir && bestAir ? bestAir : bestAny;
    u.targetId = picked ? picked.id : null;
  }

  // ---- b) STEER (weighted accel/decel, clamped turn-rate, suspension pitch/roll) ----
  for (let i = 0; i < entities.length; i++) {
    const u = entities[i];
    u.recoil = Math.max(0, u.recoil - dt * 3.8);
    u.hitTiltX *= Math.pow(0.06, dt);
    u.hitTiltZ *= Math.pow(0.06, dt);
    if (u.domain === 'static') continue;
    if (u.state === 'dead') {
      // Gently damp velocity after kill impulse
      u.vel.x *= Math.pow(0.08, dt);
      u.vel.z *= Math.pow(0.08, dt);
      u.pos.x += u.vel.x * dt;
      u.pos.z += u.vel.z * dt;
      const gY = sampleGroundHeight(sim.terrain, u.pos.x, u.pos.z);
      if (u.domain === 'air') {
        u.vel.y -= SIM_GRAVITY * 0.75 * dt;
        u.pos.y = Math.max(gY + 0.15, u.pos.y + u.vel.y * dt);
        if (u.pos.y <= gY + 0.16) u.vel.y = 0;
      } else {
        u.pos.y = gY;
      }
      continue;
    }

    const target = u.targetId ? entityById.get(u.targetId) : undefined;
    let desireX = 0;
    let desireZ = 0;
    let desiredYaw = u.yaw;
    let isMoving = false;
    let isReversing = false;

    const prevVx = u.vel.x;
    const prevVz = u.vel.z;
    const prevYaw = u.yaw;

    if (u.domain === 'air') {
      const cx = target ? target.pos.x : 0;
      const cz = target ? target.pos.z : 0;
      const orbitR = 7.5;
      const toCx = u.pos.x - cx;
      const toCz = u.pos.z - cz;
      const currR = Math.max(0.1, Math.hypot(toCx, toCz));
      const nx = toCx / currR;
      const nz = toCz / currR;
      const tx = -nz * u.orbitSign;
      const tz = nx * u.orbitSign;
      const radialPull = Math.max(-1, Math.min(1, (currR - orbitR) * 0.35));
      desireX = (tx - nx * radialPull) * u.speed;
      desireZ = (tz - nz * radialPull) * u.speed;
      isMoving = true;

      desiredYaw = Math.atan2(-desireZ, desireX);
      const yawErr = wrapAngleRad(desiredYaw - u.yaw);
      const turn = Math.max(-u.turnRate * dt, Math.min(u.turnRate * dt, yawErr));
      u.yaw = wrapAngleRad(u.yaw + turn);
      const targetBank = Math.max(-0.42, Math.min(0.42, -yawErr * 0.75 * u.orbitSign));
      u.bankRad += (targetBank - u.bankRad) * Math.min(1, dt * 6);
      u.rollRad = u.bankRad;
    } else if (target) {
      const dx = target.pos.x - u.pos.x;
      const dz = target.pos.z - u.pos.z;
      const dist = Math.max(0.001, Math.hypot(dx, dz));
      desiredYaw = Math.atan2(-dz, dx);

      // Smoothly clamp chassis yaw toward desired heading (never snap 90 deg in 1 frame)
      const yawErr = wrapAngleRad(desiredYaw - u.yaw);
      const maxTurnStep = u.turnRate * dt;
      const turnStep = Math.max(-maxTurnStep, Math.min(maxTurnStep, yawErr));
      u.yaw = wrapAngleRad(u.yaw + turnStep);

      if (u.speed > 0) {
        const headingX = Math.cos(u.yaw);
        const headingZ = -Math.sin(u.yaw);
        const alignFactor = Math.max(0.2, Math.cos(yawErr));
        if (dist > u.range * 0.85) {
          // Drive strictly along chassis heading with weighted turn-in
          desireX = headingX * u.speed * alignFactor;
          desireZ = headingZ * u.speed * alignFactor;
          isMoving = true;
        } else if (dist < Math.max(4.5, u.radius + target.radius + 2.5)) {
          // Reverse along chassis heading to maintain standoff
          desireX = -headingX * u.speed * 0.45 * alignFactor;
          desireZ = -headingZ * u.speed * 0.45 * alignFactor;
          isMoving = true;
          isReversing = true;
        }
      }
    }

    // Smooth separation force from all other entities + solid props
    let sepX = 0;
    let sepZ = 0;
    for (let j = 0; j < entities.length; j++) {
      if (i === j) continue;
      const other = entities[j];
      if (u.domain === 'air' && other.domain !== 'air') continue;
      if (u.domain !== 'air' && other.domain === 'air') continue;
      const dx = u.pos.x - other.pos.x;
      const dz = u.pos.z - other.pos.z;
      const dist = Math.hypot(dx, dz);
      const minSep = u.radius + other.radius + (other.domain === 'static' ? 0.65 : 0.9);
      if (dist < minSep) {
        const safeDist = Math.max(0.05, dist);
        const strength = ((minSep - safeDist) / minSep) * (other.domain === 'static' ? 7.5 : 4.2);
        sepX += (dx / safeDist) * strength;
        sepZ += (dz / safeDist) * strength;
      }
    }

    // Weighted acceleration vs braking/deceleration integration
    const goalVx = desireX + sepX;
    const goalVz = desireZ + sepZ;
    const dvx = goalVx - u.vel.x;
    const dvz = goalVz - u.vel.z;
    const dvLen = Math.hypot(dvx, dvz);
    const goalSpeed = Math.hypot(goalVx, goalVz);
    const curSpeed = Math.hypot(prevVx, prevVz);
    const rate = goalSpeed < curSpeed - 0.05 || !isMoving ? u.decelRate : u.accelRate;
    const maxDeltaV = Math.max(0.05, rate) * dt;
    if (dvLen > maxDeltaV) {
      const k = maxDeltaV / dvLen;
      u.vel.x += dvx * k;
      u.vel.z += dvz * k;
    } else {
      u.vel.x = goalVx;
      u.vel.z = goalVz;
    }

    // Suspension pitch from longitudinal accel/brake + firing recoil kick, and roll on turns
    if (u.domain !== 'air') {
      const hX = Math.cos(u.yaw);
      const hZ = -Math.sin(u.yaw);
      const prevFwd = prevVx * hX + prevVz * hZ;
      const curFwd = u.vel.x * hX + u.vel.z * hZ;
      const longAccel = (curFwd - prevFwd) / Math.max(1e-4, dt);
      u.yawVel = wrapAngleRad(u.yaw - prevYaw) / Math.max(1e-4, dt);

      const suspFactor = u.domain === 'naval' ? 0.55 : 1.0;
      const targetPitch =
        Math.max(-0.085, Math.min(0.085, longAccel * 0.014 * (isReversing ? 0.6 : 1.0) * suspFactor)) +
        u.recoil * 0.075 * suspFactor;
      const targetRoll = Math.max(
        -0.09,
        Math.min(0.09, -u.yawVel * Math.min(1, curSpeed / 2.2) * 0.042 * suspFactor),
      );
      const damp = Math.min(1, dt * 8.5);
      u.pitchRad += (targetPitch - u.pitchRad) * damp;
      u.rollRad += (targetRoll - u.rollRad) * damp;
      u.bankRad = u.rollRad;
    }

    u.pos.x = Math.max(-20, Math.min(20, u.pos.x + u.vel.x * dt));
    u.pos.z = Math.max(-14, Math.min(14, u.pos.z + u.vel.z * dt));

    const groundY = sampleGroundHeight(sim.terrain, u.pos.x, u.pos.z);
    if (u.domain === 'air') {
      const bob = Math.sin(sim.timeSec * 1.4 + i) * 0.28;
      u.pos.y = Math.max(groundY + Math.max(1.5, u.cruiseAlt * 0.7), u.cruiseAlt + bob);
    } else {
      u.pos.y = groundY;
    }

    // Hard radius push-out against static props so ground units never clip inside bunkers
    if (u.domain !== 'air') {
      for (let j = 0; j < entities.length; j++) {
        const p = entities[j];
        if (p.domain !== 'static') continue;
        const dx = u.pos.x - p.pos.x;
        const dz = u.pos.z - p.pos.z;
        const dist = Math.hypot(dx, dz);
        const minR = u.radius + p.radius + 0.2;
        if (dist < minR) {
          const safeD = Math.max(0.05, dist);
          u.pos.x = p.pos.x + (dx / safeD) * minR;
          u.pos.z = p.pos.z + (dz / safeD) * minR;
        }
      }
      u.pos.y = sampleGroundHeight(sim.terrain, u.pos.x, u.pos.z);
    }

    u.state = target ? (isMoving ? 'moving' : 'aiming') : 'idle';
  }

  // ---- c) AIM & FIRE (strict causal fire(t0) from muzzle_anchor + flightTime = dist3D / projSpeed) ----
  for (let i = 0; i < entities.length; i++) {
    const u = entities[i];
    if (u.domain === 'static' || u.state === 'dead' || u.fireRate <= 0) continue;
    u.cooldown = Math.max(0, u.cooldown - dt);

    const target = u.targetId ? entityById.get(u.targetId) : undefined;
    if (!target || target.state === 'dead') continue;

    const dx = target.pos.x - u.pos.x;
    const dz = target.pos.z - u.pos.z;
    const distXZ = Math.hypot(dx, dz);
    if (distXZ > u.range) continue;

    const desiredYaw = Math.atan2(-dz, dx);
    const yawDiff = wrapAngleRad(desiredYaw - u.yaw);
    const aimTolerance = u.domain === 'air' ? 1.05 : SIM_AIM_TOLERANCE_RAD;
    const aimed = Math.abs(yawDiff) <= aimTolerance;

    if (aimed && u.cooldown <= 0 && u.team !== 'prop') {
      u.cooldown = 1 / u.fireRate;
      u.state = 'firing';
      u.lastShotSec = sim.timeSec;
      u.recoil = 1.0;

      const muzzle = getWorldMuzzlePos(u);
      const muzzleDir = getWorldMuzzleDir(u);
      const tgtCenter: Vec3 = {
        x: target.pos.x,
        y: target.pos.y + Math.max(0.55, target.height * 0.55),
        z: target.pos.z,
      };
      const dist3D = Math.hypot(
        tgtCenter.x - muzzle.x,
        tgtCenter.y - muzzle.y,
        tgtCenter.z - muzzle.z,
      );
      const flightT = Math.max(0.06, dist3D / Math.max(1, u.projSpeed));
      // Slight deterministic spread via seeded RNG
      const spread = (nextSeeded01(sim) - 0.5) * 0.28;
      const spreadZ = (nextSeeded01(sim) - 0.5) * 0.28;

      const vx = (tgtCenter.x + spread - muzzle.x) / flightT;
      const vz = (tgtCenter.z + spreadZ - muzzle.z) / flightT;
      let vy = (tgtCenter.y - muzzle.y) / flightT;
      if (u.projKind === 'shell') {
        vy += 0.5 * SIM_GRAVITY * flightT;
      } else if (u.projKind === 'missile') {
        vy = Math.max(vy, Math.max(muzzleDir.y * u.projSpeed * 0.45, u.isAntiAir ? 6.0 : 3.0));
      }

      const projId = `p_${sim.nextProjId++}`;
      sim.projectiles.push({
        id: projId,
        kind: u.projKind,
        team: u.team,
        attackerId: u.id,
        targetId: target.id,
        pos: { ...muzzle },
        prevPos: { ...muzzle },
        vel: { x: vx, y: vy, z: vz },
        fireDir: { ...muzzleDir },
        speed: u.projSpeed,
        dmg: u.dmg,
        age: 0,
        expectedFlightSec: flightT,
        maxAge: Math.max(flightT + 1.25, u.projKind === 'missile' ? 4.5 : 3.2),
        turnRate: u.projKind === 'missile' ? 5.2 : 0,
        active: true,
      });

      // Physical recoil impulse on attacker chassis & suspension at t0
      if (u.domain !== 'air') {
        u.pitchRad = Math.min(0.11, u.pitchRad + (u.projKind === 'shell' ? 0.08 : 0.035));
        if (u.speed > 0) {
          const kick = u.projKind === 'shell' ? 0.65 : u.projKind === 'missile' ? 0.22 : 0.14;
          u.vel.x -= Math.cos(u.yaw) * kick;
          u.vel.z += Math.sin(u.yaw) * kick;
        }
      }

      sim.events.push({
        t: Number(sim.timeSec.toFixed(4)),
        type: 'fire',
        pos: { ...muzzle },
        attackerId: u.id,
        targetId: target.id,
        projectileId: projId,
        projKind: u.projKind,
        sfx: 'launch',
        flightSec: Number(flightT.toFixed(4)),
      });
    }
  }

  // ---- d) IMPACT & DAMAGE (causal arrival ONLY when swept segment hits or t0 + flightTime reached) ----
  for (let pIdx = 0; pIdx < sim.projectiles.length; pIdx++) {
    const p = sim.projectiles[pIdx];
    if (!p.active) continue;

    p.prevPos.x = p.pos.x;
    p.prevPos.y = p.pos.y;
    p.prevPos.z = p.pos.z;
    p.age += dt;

    if (p.kind === 'shell') {
      p.vel.y -= SIM_GRAVITY * dt;
    } else if (p.kind === 'missile' && p.targetId) {
      const tgt = entityById.get(p.targetId);
      if (tgt && tgt.state !== 'dead') {
        const tx = tgt.pos.x - p.pos.x;
        const ty = tgt.pos.y + tgt.height * 0.55 - p.pos.y;
        const tz = tgt.pos.z - p.pos.z;
        const tLen = Math.max(0.001, Math.hypot(tx, ty, tz));
        const dVx = (tx / tLen) * p.speed;
        const dVy = (ty / tLen) * p.speed;
        const dVz = (tz / tLen) * p.speed;
        const steer = Math.min(1, p.turnRate * dt);
        p.vel.x += (dVx - p.vel.x) * steer;
        p.vel.y += (dVy - p.vel.y) * steer;
        p.vel.z += (dVz - p.vel.z) * steer;
        const vLen = Math.max(0.001, Math.hypot(p.vel.x, p.vel.y, p.vel.z));
        p.vel.x = (p.vel.x / vLen) * p.speed;
        p.vel.y = (p.vel.y / vLen) * p.speed;
        p.vel.z = (p.vel.z / vLen) * p.speed;
      }
    }

    p.pos.x += p.vel.x * dt;
    p.pos.y += p.vel.y * dt;
    p.pos.z += p.vel.z * dt;

    let hitEntity: SimEntity | null = null;
    let blockedByCover = false;

    for (let i = 0; i < entities.length; i++) {
      const e = entities[i];
      if (e.state === 'dead') continue;
      if (e.team === p.team) continue;

      if (e.domain === 'static') {
        if (p.kind === 'tracer' && p.pos.y <= e.pos.y + e.height) {
          const hitPos: Vec3 = { x: e.pos.x, y: e.pos.y + e.height * 0.5, z: e.pos.z };
          if (distPointToSegmentSq(hitPos, p.prevPos, p.pos) <= (e.radius * 0.72) ** 2) {
            hitEntity = e;
            blockedByCover = true;
            break;
          }
        }
        continue;
      }

      const center: Vec3 = { x: e.pos.x, y: e.pos.y + e.height * 0.55, z: e.pos.z };
      const hitR = e.radius + (p.kind === 'missile' ? 0.65 : p.kind === 'shell' ? 0.55 : 0.38);
      if (distPointToSegmentSq(center, p.prevPos, p.pos) <= hitR * hitR) {
        hitEntity = e;
        break;
      }
    }

    const groundY = sampleGroundHeight(sim.terrain, p.pos.x, p.pos.z);
    const hitGround = p.pos.y <= groundY + 0.04;
    const arrivedByFlightTime = p.age >= p.expectedFlightSec;

    if (!hitEntity && arrivedByFlightTime && p.targetId) {
      const tgt = entityById.get(p.targetId);
      if (tgt && tgt.state !== 'dead' && tgt.team !== p.team && tgt.domain !== 'static') {
        const d = Math.hypot(
          tgt.pos.x - p.pos.x,
          tgt.pos.y + tgt.height * 0.55 - p.pos.y,
          tgt.pos.z - p.pos.z,
        );
        if (d <= tgt.radius + 1.45) {
          hitEntity = tgt;
          p.pos.x = tgt.pos.x;
          p.pos.y = tgt.pos.y + tgt.height * 0.55;
          p.pos.z = tgt.pos.z;
        }
      }
    }

    if (hitEntity) {
      p.active = false;
      if (blockedByCover) {
        sim.events.push({
          t: Number(sim.timeSec.toFixed(4)),
          type: 'hit',
          pos: { ...p.pos },
          attackerId: p.attackerId,
          targetId: hitEntity.id,
          projectileId: p.id,
          projKind: p.kind,
          damage: 0,
          blockedByCover: true,
          sfx: 'impact',
        });
      } else {
        hitEntity.hp = Math.max(0, hitEntity.hp - p.dmg);
        const vLen = Math.max(0.001, Math.hypot(p.vel.x, p.vel.z));
        const dirX = p.vel.x / vLen;
        const dirZ = p.vel.z / vLen;
        if (hitEntity.domain !== 'air' && hitEntity.speed > 0) {
          hitEntity.vel.x += dirX * (p.kind === 'tracer' ? 0.8 : 2.1);
          hitEntity.vel.z += dirZ * (p.kind === 'tracer' ? 0.8 : 2.1);
        }
        // Visceral non-lethal hit tilt impulse along incoming direction
        const tiltAmt = p.kind === 'tracer' ? 0.045 : 0.14;
        hitEntity.hitTiltX += dirZ * tiltAmt;
        hitEntity.hitTiltZ -= dirX * tiltAmt;

        const isKill = hitEntity.hp <= 0;
        sim.events.push({
          t: Number(sim.timeSec.toFixed(4)),
          type: 'hit',
          pos: { ...p.pos },
          attackerId: p.attackerId,
          targetId: hitEntity.id,
          projectileId: p.id,
          projKind: p.kind,
          damage: p.dmg,
          sfx: isKill ? 'kill' : 'impact',
        });

        if (isKill) {
          hitEntity.state = 'dead';
          hitEntity.deadAtSec = sim.timeSec;
          hitEntity.targetId = null;
          hitEntity.wreckTiltX = (nextSeeded01(sim) - 0.5) * 0.42;
          hitEntity.wreckTiltZ = (nextSeeded01(sim) > 0.5 ? 1 : -1) * (0.18 + nextSeeded01(sim) * 0.2);
          sim.events.push({
            t: Number(sim.timeSec.toFixed(4)),
            type: 'kill',
            pos: { ...hitEntity.pos },
            attackerId: p.attackerId,
            targetId: hitEntity.id,
            projectileId: p.id,
            projKind: p.kind,
            sfx: 'kill',
          });
        }
      }
    } else if (hitGround || arrivedByFlightTime || p.age >= p.maxAge) {
      p.active = false;
      sim.events.push({
        t: Number(sim.timeSec.toFixed(4)),
        type: 'hit',
        pos: hitGround ? { x: p.pos.x, y: groundY, z: p.pos.z } : { ...p.pos },
        attackerId: p.attackerId,
        targetId: null,
        projectileId: p.id,
        projKind: p.kind,
        damage: 0,
        sfx: 'impact',
      });
    }
  }

  // Prune inactive projectiles
  if (sim.projectiles.length > 0) {
    sim.projectiles = sim.projectiles.filter((p) => p.active);
  }

  // Update alive counts & battle phase
  let blueAlive = 0;
  let redAlive = 0;
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i];
    if (e.state === 'dead') continue;
    if (e.team === 'blue') blueAlive++;
    else if (e.team === 'red') redAlive++;
  }
  sim.blueAlive = blueAlive;
  sim.redAlive = redAlive;

  if (sim.blueTotal > 0 && sim.redTotal > 0 && (blueAlive === 0 || redAlive === 0)) {
    if (sim.victoryAtSec === null) sim.victoryAtSec = sim.timeSec;
    sim.phase = blueAlive > 0 ? 'victory_blue' : redAlive > 0 ? 'victory_red' : 'stalemate';
  } else if (sim.timeSec < 2.0) {
    sim.phase = 'opening';
  } else {
    sim.phase = 'clash';
  }
}

function captureSimSnapshot(sim: BattleSimState): BattleSimSnapshot {
  return {
    timeSec: sim.timeSec,
    phase: sim.phase,
    blueAlive: sim.blueAlive,
    redAlive: sim.redAlive,
    blueTotal: sim.blueTotal,
    redTotal: sim.redTotal,
    victoryAtSec: sim.victoryAtSec,
    entities: sim.entities.map((e) => ({
      id: e.id,
      catalogId: e.catalogId,
      team: e.team,
      domain: e.domain,
      pos: { x: e.pos.x, y: e.pos.y, z: e.pos.z },
      yaw: e.yaw,
      hp: e.hp,
      maxHp: e.maxHp,
      state: e.state,
      recoil: e.recoil,
      pitchRad: e.pitchRad,
      rollRad: e.rollRad,
      bankRad: e.bankRad,
      hitTiltX: e.hitTiltX,
      hitTiltZ: e.hitTiltZ,
      wreckTiltX: e.wreckTiltX,
      wreckTiltZ: e.wreckTiltZ,
      deadAtSec: e.deadAtSec,
      targetId: e.targetId,
      radius: e.radius,
    })),
    projectiles: sim.projectiles.map((p) => ({
      id: p.id,
      kind: p.kind,
      team: p.team,
      pos: { x: p.pos.x, y: p.pos.y, z: p.pos.z },
      vel: { x: p.vel.x, y: p.vel.y, z: p.vel.z },
    })),
  };
}

/**
 * Bake the full deterministic fixed-timestep (1/60s) battle timeline so scrubbing,
 * looping, and 9:16 MP4 export read exact identical simulation state.
 */
export function bakeBattleSimTimeline(
  config: SandboxConfig,
  overrides?: Readonly<Record<string, SimSpawnOverride>>,
  sampleEveryTicks = 2,
): BakedBattleSim {
  const durationSec = Math.max(4, Math.min(60, config.durationSec));
  const sim = createBattleSimEngine(config, overrides);
  const totalTicks = Math.max(1, Math.round(durationSec / SIM_FIXED_DT));
  const snapshots: BattleSimSnapshot[] = [captureSimSnapshot(sim)];

  for (let t = 1; t <= totalTicks; t++) {
    stepBattleSimTick(sim, SIM_FIXED_DT);
    if (t % sampleEveryTicks === 0 || t === totalTicks) {
      snapshots.push(captureSimSnapshot(sim));
    }
  }

  return {
    config,
    durationSec,
    fixedDt: SIM_FIXED_DT,
    sampleDt: SIM_FIXED_DT * sampleEveryTicks,
    snapshots,
    events: sim.events,
    finalState: sim,
  };
}

/** Sample the closest deterministic simulation snapshot at arbitrary time `t`. */
export function sampleBakedBattleSim(baked: BakedBattleSim, localT: number): BattleSimSnapshot {
  const clamped = Math.max(0, Math.min(baked.durationSec, localT));
  const idx = Math.round(clamped / baked.sampleDt);
  return baked.snapshots[Math.max(0, Math.min(baked.snapshots.length - 1, idx))];
}

/**
 * Causal Event-Driven Director Camera:
 *  - Pre-fire: low 3/4 shot showing shooter barrel pointing toward target.
 *  - Fire -> flight: over-the-shoulder / chase tracking `projectile.pos` (FOV 52-58).
 *  - Impact: snap to tight target shot (FOV 34-40) 0.15s BEFORE arrival so the viewer watches
 *    the shell hit, then shake + hold 1.2s on smoke/wreck (with 0.08s hit-stop at arrival).
 *  - Always clamps camera height >= groundY + 1.2 and applies deterministic smooth lookAt.
 */
export function evaluateDirectorCamera(params: {
  baked: BakedBattleSim;
  preset: CameraShotPreset;
  localT: number;
  aspect: number;
  monumentalLowAngle: boolean;
  obstacles?: readonly ObstacleBounds[];
}): DirectorCameraFrame {
  const { baked, preset, localT, aspect, monumentalLowAngle, obstacles = [] } = params;
  const terrain = baked.config.terrain;

  // Detect recent OR imminent (within 0.15s) impactful hit/kill event
  let activeHitEvent: SimEvent | null = null;
  let activeKillEvent: SimEvent | null = null;
  let activeFireEvent: SimEvent | null = null;
  let upcomingImpactEvent: SimEvent | null = null;

  for (let i = 0; i < baked.events.length; i++) {
    const ev = baked.events[i];
    if (ev.t > localT && ev.t <= localT + 0.15) {
      if ((ev.type === 'kill' || (ev.type === 'hit' && !ev.blockedByCover)) && !upcomingImpactEvent) {
        upcomingImpactEvent = ev;
      }
      continue;
    }
    if (ev.t > localT) break;
    const age = localT - ev.t;
    if (ev.type === 'kill' && age <= 1.2) activeKillEvent = ev;
    if (ev.type === 'hit' && !ev.blockedByCover && age <= 1.2) activeHitEvent = ev;
    if (
      ev.type === 'fire' &&
      (ev.projKind === 'missile' || ev.projKind === 'shell') &&
      age <= (ev.flightSec ?? 1.2)
    ) {
      activeFireEvent = ev;
    }
  }

  const pastImpactEv = activeKillEvent ?? activeHitEvent;
  const impactEv = pastImpactEv ?? upcomingImpactEvent;
  const impactAge = pastImpactEv ? localT - pastImpactEv.t : -1;
  const hitStopActive = Boolean(pastImpactEv && impactAge >= 0 && impactAge <= SIM_HIT_STOP_SEC);
  const flashAlpha =
    pastImpactEv && impactAge >= 0 && impactAge <= 0.22
      ? Math.max(0, (1 - impactAge / 0.22) * (pastImpactEv.type === 'kill' ? 0.42 : 0.22))
      : 0;
  const shakeAmp =
    pastImpactEv && impactAge >= 0 && impactAge <= 0.34
      ? (1 - impactAge / 0.34) * (pastImpactEv.type === 'kill' ? 0.45 : 0.24)
      : 0;

  const applyShake = (p: Vec3): Vec3 => {
    if (shakeAmp <= 0.002) return p;
    return {
      x: p.x + Math.sin(localT * 67.3) * shakeAmp,
      y: p.y + Math.cos(localT * 83.1) * shakeAmp * 0.75,
      z: p.z + Math.sin(localT * 53.7) * shakeAmp * 0.8,
    };
  };

  const clampGround = (p: Vec3): Vec3 => {
    const minY = sampleGroundHeight(terrain, p.x, p.z) + 1.2;
    return { x: p.x, y: Math.max(minY, p.y), z: p.z };
  };

  const computeRawAt = (tSample: number): {
    pos: Vec3;
    target: Vec3;
    fov: number;
    shotId: DirectorCameraFrame['shotId'];
    shotLabel: string;
    ev: SimEvent | null;
    snapTimeSec: number;
  } => {
    const snap = sampleBakedBattleSim(baked, tSample);

    if (preset === 'free') {
      return {
        pos: { x: 0, y: 8, z: 16 },
        target: { x: 0, y: 1.2, z: 0 },
        fov: 44,
        shotId: 'free',
        shotLabel: 'Free Orbit',
        ev: impactEv ?? activeFireEvent,
        snapTimeSec: snap.timeSec,
      };
    }

    const livingCombat = snap.entities.filter((e) => e.domain !== 'static' && e.state !== 'dead');
    const subjectPool = livingCombat.length > 0 ? livingCombat : snap.entities.filter((e) => e.domain !== 'static');
    const subjectPts: Vec3[] =
      subjectPool.length > 0
        ? subjectPool.map((e) => ({ x: e.pos.x, y: e.pos.y + 0.9, z: e.pos.z }))
        : [
            { x: -7, y: 1, z: 0 },
            { x: 7, y: 1, z: 0 },
          ];

    if (preset === 'wide' || preset === 'overhead') {
      const base = computeDualSubjectShot({
        subjects: subjectPts,
        aspect,
        fovDeg: preset === 'overhead' ? 42 : 46,
        azimuthRad: preset === 'overhead' ? 0.08 : 0.28,
        elevationRad: preset === 'overhead' ? 1.08 : 0.36,
        padding: preset === 'overhead' ? 1.38 : 1.24,
        obstacles,
        minGroundY: 1.2,
        clearanceFactor: 1.45,
      });
      return {
        pos: base.pos,
        target: base.target,
        fov: base.fov,
        shotId: preset,
        shotLabel: preset === 'overhead' ? 'Overhead Tactical' : 'Wide Establishing',
        ev: impactEv,
        snapTimeSec: snap.timeSec,
      };
    }

    if (preset === 'low_hero') {
      const hero = livingCombat.find((e) => e.team === 'blue') ?? subjectPool[0];
      const hx = hero?.pos.x ?? -6;
      const hy = hero?.pos.y ?? 0;
      const hz = hero?.pos.z ?? 0;
      const yaw = hero?.yaw ?? 0;
      const fx = Math.cos(yaw);
      const fz = -Math.sin(yaw);
      return {
        pos: { x: hx - fx * 4.8 - fz * 3.6, y: hy + (monumentalLowAngle ? 1.45 : 1.8), z: hz - fz * 4.8 + fx * 3.6 },
        target: { x: hx + fx * 2.6, y: hy + 1.2, z: hz + fz * 2.6 },
        fov: monumentalLowAngle ? 36 : 40,
        shotId: 'low_hero',
        shotLabel: 'Low-Angle Hero',
        ev: impactEv,
        snapTimeSec: snap.timeSec,
      };
    }

    if (preset === 'chase' && snap.projectiles.length > 0) {
      const proj = snap.projectiles[0];
      const vLen = Math.max(0.1, Math.hypot(proj.vel.x, proj.vel.y, proj.vel.z));
      const dx = proj.vel.x / vLen;
      const dz = proj.vel.z / vLen;
      return {
        pos: { x: proj.pos.x - dx * 4.5 + dz * 2.2, y: proj.pos.y + 1.4, z: proj.pos.z - dz * 4.5 - dx * 2.2 },
        target: { x: proj.pos.x + dx * 2.0, y: proj.pos.y, z: proj.pos.z + dz * 2.0 },
        fov: 56,
        shotId: 'chase',
        shotLabel: 'Projectile Chase',
        ev: activeFireEvent,
        snapTimeSec: snap.timeSec,
      };
    }

    if (preset === 'impact' && impactEv) {
      return {
        pos: { x: impactEv.pos.x - 4.2, y: impactEv.pos.y + 2.1, z: impactEv.pos.z + 4.6 },
        target: { x: impactEv.pos.x, y: impactEv.pos.y + 0.7, z: impactEv.pos.z },
        fov: 36,
        shotId: 'impact',
        shotLabel: 'Tight Impact Cam',
        ev: impactEv,
        snapTimeSec: snap.timeSec,
      };
    }

    // ---- AUTO CAUSAL CAMERA DIRECTOR ----
    // 1) Impact (snaps 0.15s BEFORE arrival, shakes + holds 1.2s on smoke/wreck)
    if (impactEv) {
      const isKill = impactEv.type === 'kill';
      const sideSign = impactEv.pos.x >= 0 ? -1 : 1;
      return {
        pos: {
          x: impactEv.pos.x + sideSign * 4.6,
          y: impactEv.pos.y + (monumentalLowAngle ? 1.45 : 1.95),
          z: impactEv.pos.z + 4.4,
        },
        target: { x: impactEv.pos.x, y: impactEv.pos.y + 0.75, z: impactEv.pos.z },
        fov: isKill ? 34 : 38,
        shotId: isKill ? 'kill_cam' : 'hit_tight',
        shotLabel: upcomingImpactEvent && !pastImpactEv ? 'Incoming Shell Lock' : isKill ? 'Kill Cam Hold' : 'Impact Tight Cam',
        ev: impactEv,
        snapTimeSec: snap.timeSec,
      };
    }

    // 2) Fire -> flight: brief over-the-shoulder / chase tracking projectile.pos (FOV 52-58)
    if (activeFireEvent && snap.projectiles.length > 0) {
      const proj =
        snap.projectiles.find((p) => p.id === activeFireEvent?.projectileId) ??
        snap.projectiles.find((p) => p.kind === 'missile' || p.kind === 'shell') ??
        snap.projectiles[0];
      const vLen = Math.max(0.1, Math.hypot(proj.vel.x, proj.vel.y, proj.vel.z));
      const dx = proj.vel.x / vLen;
      const dz = proj.vel.z / vLen;
      const flybyFov = proj.kind === 'missile' ? 58 : 54;
      return {
        pos: {
          x: proj.pos.x - dx * 4.2 + dz * 2.4,
          y: proj.pos.y + 1.55,
          z: proj.pos.z - dz * 4.2 - dx * 2.4,
        },
        target: {
          x: proj.pos.x + dx * 2.2,
          y: Math.max(sampleGroundHeight(terrain, proj.pos.x, proj.pos.z) + 0.4, proj.pos.y),
          z: proj.pos.z + dz * 2.2,
        },
        fov: flybyFov,
        shotId: 'proj_follow',
        shotLabel: proj.kind === 'missile' ? 'Missile Chase' : 'Shell Chase',
        ev: activeFireEvent,
        snapTimeSec: snap.timeSec,
      };
    }

    // 3) Victory pullback over surviving winner + smoking wrecks (after 1.2s impact hold)
    if (snap.phase === 'victory_blue' || snap.phase === 'victory_red' || snap.phase === 'stalemate') {
      const winners = subjectPool.map((e) => ({ x: e.pos.x, y: e.pos.y + 1.0, z: e.pos.z }));
      const wrecks = snap.entities
        .filter((e) => e.state === 'dead')
        .map((e) => ({ x: e.pos.x, y: e.pos.y + 0.8, z: e.pos.z }));
      const pullT = snap.victoryAtSec !== null ? Math.min(1, (tSample - snap.victoryAtSec) * 0.65) : 0.5;
      const base = computeDualSubjectShot({
        subjects: [...winners, ...wrecks].slice(0, 12),
        aspect,
        fovDeg: 46 + pullT * 4,
        azimuthRad: 0.34 + pullT * 0.28,
        elevationRad: 0.42 + pullT * 0.22,
        padding: 1.38 + pullT * 0.14,
        obstacles,
        minGroundY: 1.2,
        clearanceFactor: 1.45,
      });
      return {
        pos: base.pos,
        target: base.target,
        fov: base.fov,
        shotId: 'victory',
        shotLabel: 'Victory Pullback',
        ev: impactEv,
        snapTimeSec: snap.timeSec,
      };
    }

    // 4) Pre-fire: low 3/4 shot showing shooter barrel pointing toward target
    const firstFire = baked.events.find(
      (e) => e.type === 'fire' && (e.projKind === 'missile' || e.projKind === 'shell'),
    );
    const shooter =
      (firstFire ? livingCombat.find((e) => e.id === firstFire.attackerId) : undefined) ??
      livingCombat.find((e) => e.team === 'blue') ??
      subjectPool[0];
    if (shooter && (!firstFire || tSample < firstFire.t)) {
      const tgt = shooter.targetId ? snap.entities.find((e) => e.id === shooter.targetId) : undefined;
      const dx = (tgt ? tgt.pos.x - shooter.pos.x : Math.cos(shooter.yaw));
      const dz = (tgt ? tgt.pos.z - shooter.pos.z : -Math.sin(shooter.yaw));
      const dLen = Math.max(0.1, Math.hypot(dx, dz));
      const fx = dx / dLen;
      const fz = dz / dLen;
      return {
        pos: {
          x: shooter.pos.x - fx * 4.8 - fz * 3.8,
          y: shooter.pos.y + (monumentalLowAngle ? 1.45 : 1.95),
          z: shooter.pos.z - fz * 4.8 + fx * 3.8,
        },
        target: {
          x: shooter.pos.x + fx * 3.2,
          y: shooter.pos.y + 1.15,
          z: shooter.pos.z + fz * 3.2,
        },
        fov: 42,
        shotId: 'opening',
        shotLabel: 'Pre-Fire 3/4 Barrel',
        ev: firstFire ?? null,
        snapTimeSec: snap.timeSec,
      };
    }

    // 5) Active clash framing covering living combatants cleanly
    const clashShot = computeDualSubjectShot({
      subjects: subjectPts,
      aspect,
      fovDeg: 44,
      azimuthRad: 0.2 + Math.sin(tSample * 0.28) * 0.16,
      elevationRad: 0.34,
      padding: 1.26,
      obstacles,
      minGroundY: 1.2,
      clearanceFactor: 1.45,
    });
    return {
      pos: clashShot.pos,
      target: clashShot.target,
      fov: clashShot.fov,
      shotId: 'opening',
      shotLabel: 'Combat Framing',
      ev: null,
      snapTimeSec: snap.timeSec,
    };
  };

  const cur = computeRawAt(localT);
  // Deterministic smoothed lookAt (avoid smearing across hard cut to impact/chase)
  const nearImpactSnap = Boolean(
    (upcomingImpactEvent && !pastImpactEv && upcomingImpactEvent.t - localT > 0.11) ||
      (activeFireEvent && localT - activeFireEvent.t < 0.08),
  );
  let target = cur.target;
  if (!nearImpactSnap && preset !== 'free') {
    const p1 = computeRawAt(Math.max(0, localT - 0.06)).target;
    const p2 = computeRawAt(Math.max(0, localT - 0.12)).target;
    target = {
      x: cur.target.x * 0.56 + p1.x * 0.28 + p2.x * 0.16,
      y: cur.target.y * 0.56 + p1.y * 0.28 + p2.y * 0.16,
      z: cur.target.z * 0.56 + p1.z * 0.28 + p2.z * 0.16,
    };
  }

  const shaken = applyShake(clampGround(cur.pos));
  const cleared =
    preset === 'free'
      ? shaken
      : enforceCameraClearance(clampGround(shaken), target, obstacles, 1.2, 1.45);
  const finalPos = clampGround(cleared);

  return {
    shot: { pos: finalPos, target, fov: cur.fov },
    shotId: cur.shotId,
    shotLabel: cur.shotLabel,
    hitStopActive,
    flashAlpha,
    simTimeSec: cur.snapTimeSec,
    shakeAmp,
    activeEvent: cur.ev,
  };
}
