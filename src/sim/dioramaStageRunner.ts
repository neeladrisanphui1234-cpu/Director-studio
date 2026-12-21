import * as THREE from 'three';
import {
  type AABBCollider,
  type Vec3,
  sampleGroundHeight,
} from './dioramaCollisionAndPhysics';
import {
  type BreakableDebrisRig,
  type BulletPuffRig,
  DEFAULT_LINGERING_SMOKE_SEC,
  IMPACT_HIT_STOP_SEC,
  type ImpactSurfaceKind,
  type LingeringImpactFxRig,
  type SurfaceCraterDecal,
  createBreakableStructure,
  createGroundCrater,
  createLingeringImpactFx,
  createSurfaceHitPuff,
  evalImpactFeedback,
  getSoftSmokeSpriteTexture,
  resolveSurfaceForTerrain,
  updateBreakableStructure,
  updateLingeringImpactFx,
  updateSurfaceHitPuff,
} from './dioramaDestructionAndFX';
import {
  type BlastBloomRig,
  createBlastBloomRig,
  updateBlastBloomRig,
} from './dioramaBlastBloom';
import {
  type AudioTelemetryEnvelope,
  type TrackedAudioSource,
  buildAudioTelemetryEnvelope,
} from './dioramaAudioTelemetry';
import {
  type FramedShot,
  type ObstacleBounds,
  computeDualSubjectShot,
  computeMajorHitZoomOutShot,
  ensureDualSubjectPortraitFraming,
} from './dioramaCameraDirector';
import { evalMajorHitImpactWarp } from './dioramaPhysicsSim';
import { evalTransportExitSpawn } from './dioramaBlackSilSoldiers';
import {
  type AiBattleSimOutput,
  type CampaignUnitState,
  type CommanderDoctrine,
  type TacticalObjectiveNode,
  runAiCommanderBattle,
} from './dioramaAiCommanderSim';
import {
  type StageSpec,
  buildStageColliders,
} from './dioramaStageSpec';
import {
  clampToGroundY,
  resolveSolidCollisionIter,
  stepSweptProjectile,
} from './dioramaPhysicsHardening';
import {
  createBarrelFxRig,
  evalFiringCycle,
  makeCelToonMaterial,
} from './dioramaMotionRig';
import {
  type DirectionalBreachRig,
  createDirectionalBreachRig,
  getWorldWeaponAnchor,
} from './dioramaWeaponHardpoints';

/**
 * Compute & Iron — Unified Deterministic StageRunner (Director v43)
 *
 * Single pure-TypeScript orchestration layer wiring together:
 *  - Stage colliders (`dioramaStageSpec` + `dioramaCollisionAndPhysics`)
 *  - Destructible structures + ground crater decals (`dioramaDestructionAndFX`)
 *  - Blast bloom rig (`dioramaBlastBloom`)
 *  - Dual-subject 9:16 camera director (`dioramaCameraDirector`)
 *  - Camera-distance audio telemetry JSON envelope (`dioramaAudioTelemetry`)
 *  - Deterministic AI-vs-AI commander simulation (`dioramaAiCommanderSim`)
 *
 * Zero React coupling, zero Math.random(), clean dispose().
 */

export interface StageRunnerImpactEvent {
  id: string;
  impactSec: number;
  pos: Vec3;
  surface: ImpactSurfaceKind;
  craterRadius: number;
  destructibleIndex?: number;
  /** Optional swept ballistic launch origin (exact weapon hardpoint world-space pos) */
  launchOrigin?: Vec3;
  /** Optional live shooter root — samples exact `'muzzle_anchor'` world position & direction */
  shooterRoot?: THREE.Object3D;
  shooterCatalogId?: string;
  launchTubeIndex?: number;
  /** Optional projectile speed (m/s) enforcing causal flightTime = distance / projectileSpeed */
  projectileSpeed?: number;
  /** Optional rear exhaust backblast plume anchor behind SAM/TEL canister tubes */
  backblastOrigin?: Vec3;
  /** Optional elevated launch arc boost (SAM/TEL upward launch from rear tubes) */
  launchUpwardArc?: boolean;
  /** Launch timestamp in seconds (defaults to impactSec - flightDur) */
  launchSec?: number;
}

export interface StageTransportDrop {
  id: string;
  object: THREE.Object3D;
  dropSec: number;
  landSec: number;
  getCarrierPos: (timeSec: number) => Vec3;
  landingPos: Vec3;
}

export interface StageRunnerConfig {
  spec: StageSpec;
  alphaDoctrine?: CommanderDoctrine;
  betaDoctrine?: CommanderDoctrine;
  units?: readonly CampaignUnitState[];
  objectives?: readonly TacticalObjectiveNode[];
  impacts?: readonly StageRunnerImpactEvent[];
  transportDrops?: readonly StageTransportDrop[];
  trackedAudioSources?: TrackedAudioSource[];
  aspect?: number;
  fovDeg?: number;
  monumentalLowAngle?: boolean;
  obstacles?: readonly ObstacleBounds[];
}

export interface StageRunnerFrameOutput {
  localT: number;
  simTimeSec: number;
  camera: FramedShot;
  activeCraterCount: number;
  hitStopActive: boolean;
  flashAlpha: number;
}

export interface StageRunnerHandle {
  group: THREE.Group;
  colliders: AABBCollider[];
  battle: AiBattleSimOutput;
  registerDestructible: (params: {
    intact: THREE.Object3D;
    size: Vec3;
    colorHex: number;
    impactSec: number;
    seed?: number;
  }) => number;
  registerDirectionalBreach: (params: {
    center: Vec3;
    size: Vec3;
    incomingWorldDir: Vec3;
    colorHex: number;
    impactSec: number;
    seed?: number;
  }) => number;
  setObstacles: (obstacles: readonly ObstacleBounds[]) => void;
  resolveUnitCollision: (pos: Vec3, radius: number) => Vec3;
  snapUnitToGround: (pos: Vec3, sinkOffset?: number) => Vec3;
  step: (localT: number) => StageRunnerFrameOutput;
  exportAudioTelemetry: (sampleRateHz?: number) => AudioTelemetryEnvelope;
  dispose: () => void;
}

interface ManagedDestructible {
  rig: BreakableDebrisRig;
  impactSec: number;
}

interface ManagedCrater {
  decal: SurfaceCraterDecal;
  impactSec: number;
}

export function createStageRunner(config: StageRunnerConfig): StageRunnerHandle {
  const { spec } = config;
  const durationSec = Math.max(1, spec.durationSec);
  const group = new THREE.Group();
  const safeName = spec.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  group.name = `stage_runner_${safeName || 'scene'}`;

  const colliders = buildStageColliders(spec.props);

  // Run deterministic AI-vs-AI battle simulation upfront with explicit standoff & colliders
  const battle = runAiCommanderBattle({
    seed: spec.seed,
    durationSec,
    alphaDoctrine: config.alphaDoctrine ?? 'blitz_aggressive',
    betaDoctrine: config.betaDoctrine ?? 'attrition_artillery',
    units: config.units ?? [],
    objectives: config.objectives ?? [],
    colliders,
    terrain: spec.terrain,
  });
  let obstacleBounds: ObstacleBounds[] = [...(config.obstacles ?? [])];

  // Shared blast bloom rig driven by the earliest scheduled impact (clamped to terrain)
  const impacts = [...(config.impacts ?? [])].sort((a, b) => a.impactSec - b.impactSec);
  const primaryImpact = impacts[0];
  const primaryGroundPos = primaryImpact
    ? clampToGroundY(primaryImpact.pos, spec.terrain, 0)
    : { x: 0, y: 0, z: 0 };

  const blastBloom: BlastBloomRig = createBlastBloomRig({
    scale: 1.0,
    seed: spec.seed,
  });
  if (primaryImpact) {
    blastBloom.group.position.set(primaryGroundPos.x, primaryGroundPos.y, primaryGroundPos.z);
  }
  group.add(blastBloom.group);

  // Pre-build deterministic craters + terrain-matched soft billboard puffs + lingering impact FX (3-5s fade)
  const defaultSurface = resolveSurfaceForTerrain(spec.terrain);
  const craters: Array<ManagedCrater & { puff: BulletPuffRig; lingeringFx: LingeringImpactFxRig }> = impacts.map((imp, idx) => {
    const surface = imp.surface ?? defaultSurface;
    const gPos = clampToGroundY(imp.pos, spec.terrain, 0.02);
    const decal = createGroundCrater(surface, imp.craterRadius);
    decal.group.position.set(gPos.x, gPos.y, gPos.z);
    decal.group.visible = false;
    group.add(decal.group);

    const puff = createSurfaceHitPuff(surface, spec.seed + idx * 19, 10);
    puff.group.position.set(gPos.x, gPos.y, gPos.z);
    puff.group.visible = false;
    group.add(puff.group);

    const lingeringFx = createLingeringImpactFx({
      scale: Math.max(0.85, Math.min(1.6, imp.craterRadius * 0.65)),
      seed: spec.seed + idx * 37,
      durationSec: DEFAULT_LINGERING_SMOKE_SEC,
    });
    lingeringFx.group.position.set(gPos.x, gPos.y, gPos.z);
    group.add(lingeringFx.group);

    return { decal, puff, lingeringFx, impactSec: imp.impactSec };
  });

  const transportDrops = config.transportDrops ?? [];

  // Optional swept ballistic projectile/tracer stopping cleanly on collider hit (zero tunneling)
  interface SweptTracer {
    launchSec: number;
    endSec: number;
    samples: Vec3[];
    meshGroup: THREE.Group;
    launchFxAnchor: THREE.Object3D;
    launchFx: ReturnType<typeof createBarrelFxRig>;
    smokeTrail: THREE.Sprite[];
    smokeMats: THREE.SpriteMaterial[];
  }

  let tracer: SweptTracer | null = null;
  let resolvedLaunchOrigin: Vec3 | undefined = primaryImpact?.launchOrigin;
  let resolvedLaunchDir: Vec3 | undefined;
  let resolvedBackblastOrigin: Vec3 | undefined = primaryImpact?.backblastOrigin;
  if (primaryImpact?.shooterRoot) {
    const anchor = getWorldWeaponAnchor(
      primaryImpact.shooterRoot,
      primaryImpact.shooterCatalogId ?? '',
      primaryImpact.launchTubeIndex !== undefined ? 'tube' : 'muzzle',
      primaryImpact.launchTubeIndex ?? 0,
    );
    resolvedLaunchOrigin = anchor.pos;
    resolvedLaunchDir = anchor.dir;
    if (!resolvedBackblastOrigin && primaryImpact.launchUpwardArc) {
      resolvedBackblastOrigin = getWorldWeaponAnchor(
        primaryImpact.shooterRoot,
        primaryImpact.shooterCatalogId ?? '',
        'backblast',
        primaryImpact.launchTubeIndex ?? 0,
      ).pos;
    }
  }

  let causalPrimaryImpactSec = primaryImpact?.impactSec ?? 0;
  let causalPrimaryPos: Vec3 = primaryImpact ? { ...primaryImpact.pos } : { x: 0, y: 0, z: 0 };

  if (primaryImpact && resolvedLaunchOrigin) {
    const origin = resolvedLaunchOrigin;
    const target = primaryImpact.pos;
    const dist3D = Math.hypot(target.x - origin.x, target.y - origin.y, target.z - origin.z);
    const speedFlightDur =
      primaryImpact.projectileSpeed && primaryImpact.projectileSpeed > 0
        ? Math.max(0.08, dist3D / primaryImpact.projectileSpeed)
        : null;
    const launchSec =
      primaryImpact.launchSec ??
      Math.max(0, primaryImpact.impactSec - (speedFlightDur ?? 0.65));
    const flightDur =
      speedFlightDur ?? Math.max(0.18, primaryImpact.impactSec - launchSec);
    const gravity = primaryImpact.launchUpwardArc ? 11.8 : 4.2;
    const fixedDt = 1 / 60;
    const steps = Math.max(12, Math.ceil(flightDur / fixedDt));

    // Exact initial velocity to arc smoothly from muzzle_anchor to target in flightDur
    const vx = (target.x - origin.x) / flightDur;
    const vy = (target.y - origin.y + 0.5 * gravity * flightDur * flightDur) / flightDur;
    const vz = (target.z - origin.z) / flightDur;

    const samples: Vec3[] = [{ x: origin.x, y: origin.y, z: origin.z }];
    let curPos: Vec3 = { x: origin.x, y: origin.y, z: origin.z };
    let curVy = vy;
    let endSec = launchSec + flightDur;

    for (let i = 1; i <= steps; i++) {
      const stepRes = stepSweptProjectile({
        prevPos: curPos,
        velocity: { x: vx, y: curVy, z: vz },
        dt: fixedDt,
        gravity,
        colliders,
        terrain: spec.terrain,
      });
      curPos = stepRes.nextPos;
      curVy -= gravity * fixedDt;
      samples.push({ x: curPos.x, y: curPos.y, z: curPos.z });
      if (stepRes.hit.hit) {
        endSec = launchSec + i * fixedDt;
        // Snap blast anchor cleanly to exact swept impact point
        causalPrimaryPos = { x: curPos.x, y: Math.max(sampleGroundHeight(spec.terrain, curPos.x, curPos.z), curPos.y), z: curPos.z };
        blastBloom.group.position.set(causalPrimaryPos.x, causalPrimaryPos.y, causalPrimaryPos.z);
        break;
      }
    }
    causalPrimaryImpactSec = endSec;
    if (craters[0]) {
      const gHit = clampToGroundY(causalPrimaryPos, spec.terrain, 0.02);
      craters[0].impactSec = causalPrimaryImpactSec;
      craters[0].decal.group.position.set(gHit.x, gHit.y, gHit.z);
      craters[0].puff.group.position.set(gHit.x, gHit.y, gHit.z);
      craters[0].lingeringFx.group.position.set(gHit.x, gHit.y, gHit.z);
    }

    // Build cel-ink missile/tracer body + glowing exhaust core
    const meshGroup = new THREE.Group();
    meshGroup.name = 'swept_projectile_tracer';
    meshGroup.userData.excludeFromBounds = true;
    meshGroup.visible = false;

    const bodyGeo = new THREE.CylinderGeometry(0.06, 0.085, 0.92, 8);
    bodyGeo.rotateZ(-Math.PI / 2);
    const bodyMat = makeCelToonMaterial(0xe2e8f0);
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo, 24), new THREE.LineBasicMaterial({ color: 0x0b1117 })));
    meshGroup.add(bodyMesh);

    const tipGeo = new THREE.ConeGeometry(0.065, 0.24, 8);
    tipGeo.rotateZ(-Math.PI / 2);
    const tipMesh = new THREE.Mesh(tipGeo, new THREE.MeshBasicMaterial({ color: 0xff6b35 }));
    tipMesh.position.set(0.56, 0, 0);
    meshGroup.add(tipMesh);

    const tailGeo = new THREE.ConeGeometry(0.095, 1.35, 6);
    tailGeo.rotateZ(Math.PI / 2);
    const tailMesh = new THREE.Mesh(
      tailGeo,
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    tailMesh.position.set(-1.12, 0, 0);
    meshGroup.add(tailMesh);
    group.add(meshGroup);

    // Soft radial-gradient billboard smoke trail sprites along the swept path
    const trailTex = getSoftSmokeSpriteTexture('smoke');
    const smokeTrail: THREE.Sprite[] = [];
    const smokeMats: THREE.SpriteMaterial[] = [];
    for (let i = 0; i < 10; i++) {
      const sMat = new THREE.SpriteMaterial({
        map: trailTex ?? undefined,
        color: 0xdce6f0,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      });
      const puff = new THREE.Sprite(sMat);
      puff.userData.excludeFromBounds = true;
      puff.visible = false;
      group.add(puff);
      smokeTrail.push(puff);
      smokeMats.push(sMat);
    }

    // Muzzle flash rig at exact muzzle_anchor origin oriented along barrel dir / initial velocity
    const launchFxAnchor = new THREE.Object3D();
    launchFxAnchor.position.set(origin.x, origin.y, origin.z);
    const dir = resolvedLaunchDir
      ? new THREE.Vector3(resolvedLaunchDir.x, resolvedLaunchDir.y, resolvedLaunchDir.z).normalize()
      : new THREE.Vector3(vx, vy, vz).normalize();
    launchFxAnchor.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    group.add(launchFxAnchor);
    const launchFx = createBarrelFxRig(launchFxAnchor, 1.15, 0xffb347);

    tracer = {
      launchSec,
      endSec,
      samples,
      meshGroup,
      launchFxAnchor,
      launchFx,
      smokeTrail,
      smokeMats,
    };
  }

  // Optional rear exhaust backblast plume behind raised SAM/TEL launch tubes (soft billboards)
  let backblastGroup: THREE.Group | null = null;
  let backblastPuffs: THREE.Sprite[] = [];
  if (resolvedBackblastOrigin) {
    const bb = resolvedBackblastOrigin;
    const origin = resolvedLaunchOrigin ?? bb;
    const outDir = new THREE.Vector3(bb.x - origin.x, bb.y - origin.y, bb.z - origin.z).normalize();
    if (outDir.lengthSq() < 0.01) outDir.set(-1, -0.3, 0).normalize();
    backblastGroup = new THREE.Group();
    backblastGroup.name = 'sam_backblast_plume';
    backblastGroup.userData.excludeFromBounds = true;
    backblastGroup.position.set(bb.x, Math.max(0.15, bb.y), bb.z);
    const fireTex = getSoftSmokeSpriteTexture('fireball');
    const smokeTex = getSoftSmokeSpriteTexture('smoke');
    backblastPuffs = [];
    for (let i = 0; i < 8; i++) {
      const pMat = new THREE.SpriteMaterial({
        map: (i < 3 ? fireTex : smokeTex) ?? undefined,
        color: i < 3 ? 0xffb347 : 0xcbd5e1,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const p = new THREE.Sprite(pMat);
      p.userData.dir = outDir.clone();
      backblastGroup.add(p);
      backblastPuffs.push(p);
    }
    backblastGroup.visible = false;
    group.add(backblastGroup);
  }

  const destructibles: ManagedDestructible[] = [];
  const breaches: Array<{ rig: DirectionalBreachRig; update: (t: number, imp: number) => void; impactSec: number }> = [];

  function registerDestructible(params: {
    intact: THREE.Object3D;
    size: Vec3;
    colorHex: number;
    impactSec: number;
    seed?: number;
  }): number {
    const rig = createBreakableStructure({
      intact: params.intact,
      size: params.size,
      colorHex: params.colorHex,
      seed: params.seed ?? spec.seed + destructibles.length * 17,
    });
    group.add(rig.group);
    destructibles.push({ rig, impactSec: params.impactSec });
    return destructibles.length - 1;
  }

  function registerDirectionalBreach(params: {
    center: Vec3;
    size: Vec3;
    incomingWorldDir: Vec3;
    colorHex: number;
    impactSec: number;
    seed?: number;
  }): number {
    const b = createDirectionalBreachRig({
      center: params.center,
      size: params.size,
      incomingWorldDir: params.incomingWorldDir,
      colorHex: params.colorHex,
      seed: params.seed ?? spec.seed + breaches.length * 29,
    });
    group.add(b.rig.group);
    breaches.push({ rig: b.rig, update: b.update, impactSec: params.impactSec });
    return breaches.length - 1;
  }

  function setObstacles(obstacles: readonly ObstacleBounds[]): void {
    obstacleBounds = [...obstacles];
  }

  function resolveUnitCollision(pos: Vec3, radius: number): Vec3 {
    const clamped = clampToGroundY(pos, spec.terrain, 0);
    return resolveSolidCollisionIter(clamped, radius, colliders, 4);
  }

  function snapUnitToGround(pos: Vec3, sinkOffset = 0): Vec3 {
    return clampToGroundY(pos, spec.terrain, sinkOffset);
  }

  function sampleTracerPosAt(timeSec: number): Vec3 | null {
    if (!tracer || tracer.samples.length < 2) return null;
    const span = Math.max(0.05, tracer.endSec - tracer.launchSec);
    const u = Math.max(0, Math.min(1, (timeSec - tracer.launchSec) / span));
    const idxF = u * (tracer.samples.length - 1);
    const i0 = Math.min(tracer.samples.length - 2, Math.floor(idxF));
    const frac = idxF - i0;
    const p0 = tracer.samples[i0];
    const p1 = tracer.samples[i0 + 1];
    return {
      x: p0.x + (p1.x - p0.x) * frac,
      y: p0.y + (p1.y - p0.y) * frac,
      z: p0.z + (p1.z - p0.z) * frac,
    };
  }

  function clampCamHeight(pos: Vec3): Vec3 {
    const minY = sampleGroundHeight(spec.terrain, pos.x, pos.z) + 1.2;
    return { x: pos.x, y: Math.max(minY, pos.y), z: pos.z };
  }

  function computeRawCameraAt(tIn: number): FramedShot {
    const t = Math.max(0, Math.min(durationSec, tIn));

    if (primaryImpact && tracer && resolvedLaunchOrigin) {
      const impactT = causalPrimaryImpactSec;
      // 1) Impact: snap to tight target shot (FOV 36) 0.15s BEFORE arrival, shake + hold 1.2s
      if (t >= impactT - 0.15 && t <= impactT + 1.2) {
        const blastRadius = Math.max(2.6, primaryImpact.craterRadius * 1.25);
        const sideSign = causalPrimaryPos.x >= resolvedLaunchOrigin.x ? -1 : 1;
        const rawShot = computeMajorHitZoomOutShot({
          impactCenter: { x: causalPrimaryPos.x, y: causalPrimaryPos.y + 0.7, z: causalPrimaryPos.z },
          boundingRadius: blastRadius,
          t,
          impactSec: impactT,
          azimuthRad: sideSign > 0 ? 0.55 : -0.55,
          elevationRad: 0.34,
          fovDeg: 36,
          shakeAmp: t >= impactT ? 0.44 : 0,
          obstacles: obstacleBounds,
          minGroundY: 1.2,
        });
        return {
          ...rawShot,
          pos: clampCamHeight(rawShot.pos),
          fov: 36,
        };
      }

      // 2) Fire -> flight: brief over-the-shoulder / chase tracking projectile.pos (FOV 52-58)
      if (t >= tracer.launchSec && t < impactT - 0.15) {
        const munitionPos = sampleTracerPosAt(t) ?? resolvedLaunchOrigin;
        const aheadPos = sampleTracerPosAt(Math.min(impactT, t + 0.08)) ?? causalPrimaryPos;
        const dx = aheadPos.x - munitionPos.x;
        const dz = aheadPos.z - munitionPos.z;
        const lenXZ = Math.max(0.1, Math.hypot(dx, dz));
        const fx = dx / lenXZ;
        const fz = dz / lenXZ;
        const chasePos = clampCamHeight({
          x: munitionPos.x - fx * 4.2 + fz * 2.1,
          y: munitionPos.y + 1.6,
          z: munitionPos.z - fz * 4.2 - fx * 2.1,
        });
        return {
          pos: chasePos,
          target: {
            x: munitionPos.x + fx * 1.8,
            y: Math.max(sampleGroundHeight(spec.terrain, munitionPos.x, munitionPos.z) + 0.45, munitionPos.y),
            z: munitionPos.z + fz * 1.8,
          },
          fov: 55,
        };
      }

      // 3) Pre-fire: low 3/4 shot showing shooter barrel pointing toward target
      if (t < tracer.launchSec) {
        const dx = causalPrimaryPos.x - resolvedLaunchOrigin.x;
        const dz = causalPrimaryPos.z - resolvedLaunchOrigin.z;
        const len = Math.max(0.1, Math.hypot(dx, dz));
        const fx = dx / len;
        const fz = dz / len;
        const u = Math.max(0, Math.min(1, t / Math.max(0.1, tracer.launchSec)));
        const camPos = clampCamHeight({
          x: resolvedLaunchOrigin.x - fx * (5.2 - u * 0.8) - fz * 3.8,
          y: resolvedLaunchOrigin.y + (config.monumentalLowAngle ? 0.55 : 1.05),
          z: resolvedLaunchOrigin.z - fz * (5.2 - u * 0.8) + fx * 3.8,
        });
        return {
          pos: camPos,
          target: {
            x: resolvedLaunchOrigin.x + fx * 2.8,
            y: resolvedLaunchOrigin.y * 0.72 + causalPrimaryPos.y * 0.28,
            z: resolvedLaunchOrigin.z + fz * 2.8,
          },
          fov: 42,
        };
      }
    }

    if (primaryImpact && t >= causalPrimaryImpactSec - 0.15 && t <= causalPrimaryImpactSec + 1.2) {
      const blastRadius = Math.max(2.8, primaryImpact.craterRadius * 1.45);
      const raw = computeMajorHitZoomOutShot({
        impactCenter: causalPrimaryPos,
        boundingRadius: blastRadius,
        t,
        impactSec: causalPrimaryImpactSec,
        fovDeg: 36,
        shakeAmp: t >= causalPrimaryImpactSec ? 0.44 : 0,
        obstacles: obstacleBounds,
        minGroundY: 1.2,
      });
      return { ...raw, pos: clampCamHeight(raw.pos), fov: 36 };
    }

    // Dual-subject 9:16 portrait guard for post-impact aftermath / establishing shots
    if (
      primaryImpact &&
      tracer &&
      resolvedLaunchOrigin &&
      t >= tracer.launchSec &&
      t < causalPrimaryImpactSec
    ) {
      const munitionPos = sampleTracerPosAt(t) ?? resolvedLaunchOrigin;
      const framed = ensureDualSubjectPortraitFraming({
        attacker: resolvedLaunchOrigin,
        munition: munitionPos,
        target: causalPrimaryPos,
        aspect: config.aspect ?? 9 / 16,
        fovDeg: 54,
        obstacles: obstacleBounds,
        minGroundY: 1.2,
        clearanceFactor: 1.45,
      });
      return { ...framed, pos: clampCamHeight(framed.pos) };
    }

    const subjects: Vec3[] = [];
    if (primaryImpact) {
      subjects.push(causalPrimaryPos);
    }
    for (const u of spec.units.slice(0, 2)) {
      subjects.push({ x: u.pos.x, y: u.pos.y, z: u.pos.z });
    }
    if (subjects.length === 0) {
      subjects.push({ x: 0, y: 0, z: 0 });
    }
    const base = computeDualSubjectShot({
      subjects,
      aspect: config.aspect ?? 9 / 16,
      fovDeg: config.fovDeg ?? 42,
      azimuthRad: 0.35 + Math.sin(t * 0.28) * 0.14,
      monumentalLowAngle: config.monumentalLowAngle ?? false,
      obstacles: obstacleBounds,
      minGroundY: 1.2,
      clearanceFactor: 1.45,
    });
    return { ...base, pos: clampCamHeight(base.pos) };
  }

  function computeCameraAt(localT: number): FramedShot {
    const t = Math.max(0, Math.min(durationSec, localT));
    const cur = computeRawCameraAt(t);
    // Deterministic causal lookAt smoothing (keeps cuts crisp across phase boundaries)
    const impactCut = primaryImpact ? causalPrimaryImpactSec - 0.15 : -99;
    const launchCut = tracer ? tracer.launchSec : -99;
    const nearCut = Math.abs(t - impactCut) < 0.08 || Math.abs(t - launchCut) < 0.08;
    if (nearCut) return cur;
    const p1 = computeRawCameraAt(Math.max(0, t - 0.06)).target;
    const p2 = computeRawCameraAt(Math.max(0, t - 0.12)).target;
    return {
      ...cur,
      target: {
        x: cur.target.x * 0.56 + p1.x * 0.28 + p2.x * 0.16,
        y: cur.target.y * 0.56 + p1.y * 0.28 + p2.y * 0.16,
        z: cur.target.z * 0.56 + p1.z * 0.28 + p2.z * 0.16,
      },
    };
  }

  function step(localT: number): StageRunnerFrameOutput {
    const rawT = Math.max(0, localT);
    const fb = primaryImpact
      ? evalImpactFeedback(rawT, causalPrimaryImpactSec, IMPACT_HIT_STOP_SEC, 0.44, 0.42)
      : {
          simTimeSec: rawT,
          hitStopActive: false,
          shake: { x: 0, y: 0, z: 0 },
          flashAlpha: 0,
        };
    const warp = primaryImpact
      ? evalMajorHitImpactWarp(rawT, causalPrimaryImpactSec, IMPACT_HIT_STOP_SEC, 0.22, 0.42)
      : {
          effectiveTime: rawT,
          hitStopActive: false,
          zoomOutActive: false,
          dtSinceImpact: -1,
          shake: { x: 0, y: 0, z: 0, active: false },
          flashAlpha: 0,
        };
    const t = fb.simTimeSec;

    // Update swept ballistic tracer + muzzle flash + trail puffs
    if (tracer) {
      const span = Math.max(0.05, tracer.endSec - tracer.launchSec);
      const u = (t - tracer.launchSec) / span;
      const inFlight = u >= 0 && u <= 1;
      tracer.meshGroup.visible = inFlight;

      if (t >= tracer.launchSec && t <= tracer.launchSec + 0.9) {
        tracer.launchFx.update(evalFiringCycle(t - tracer.launchSec, 4.0, 0, 0.02, 0.24));
      } else {
        tracer.launchFx.update({
          fireActive: false,
          cycleU: 1,
          fireU: 0,
          recoilOffset: 0,
          muzzleScale: 0,
          smokeScale: 0,
          smokeAlpha: 0,
        });
      }

      if (inFlight && tracer.samples.length >= 2) {
        const idxF = u * (tracer.samples.length - 1);
        const i0 = Math.min(tracer.samples.length - 2, Math.floor(idxF));
        const frac = idxF - i0;
        const p0 = tracer.samples[i0];
        const p1 = tracer.samples[i0 + 1];
        const px = p0.x + (p1.x - p0.x) * frac;
        const py = p0.y + (p1.y - p0.y) * frac;
        const pz = p0.z + (p1.z - p0.z) * frac;
        tracer.meshGroup.position.set(px, py, pz);
        const tangent = new THREE.Vector3(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z).normalize();
        tracer.meshGroup.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), tangent);
      }

      // Soft radial-gradient billboard trail puffs expand, drift upward, and fade smoothly over 2.6s after impact
      const trailFadeDur = 2.6;
      const trailActive = u >= 0 && t <= tracer.endSec + trailFadeDur;
      const postDt = Math.max(0, t - tracer.endSec);
      const postFade = Math.max(0, 1 - postDt / trailFadeDur);
      for (let i = 0; i < tracer.smokeTrail.length; i++) {
        const puff = tracer.smokeTrail[i];
        const sMat = tracer.smokeMats[i];
        const pu = Math.min(u, 1) - (i + 1) * 0.085;
        if (!trailActive || pu < 0) {
          puff.visible = false;
          continue;
        }
        const si = Math.min(tracer.samples.length - 1, Math.floor(pu * (tracer.samples.length - 1)));
        const sp = tracer.samples[si];
        const sz = 0.72 + i * 0.26 + postDt * 0.95;
        puff.visible = true;
        puff.position.set(sp.x, sp.y + i * 0.09 + postDt * 0.55, sp.z);
        puff.scale.set(sz, sz, 1);
        sMat.opacity = Math.max(0, 0.58 * postFade * (1 - i * 0.06));
      }
    }

    if (primaryImpact) {
      updateBlastBloomRig(blastBloom, t, causalPrimaryImpactSec, 2.2);
    }

    let activeCraterCount = 0;
    for (const c of craters) {
      const visible = t >= c.impactSec;
      c.decal.group.visible = visible;
      if (visible) activeCraterCount++;
      updateSurfaceHitPuff(c.puff, t, c.impactSec, 1.85);
      updateLingeringImpactFx(c.lingeringFx, t, c.impactSec);
    }

    // Physical transport-exit infantry deployments (never teleport in)
    for (let i = 0; i < transportDrops.length; i++) {
      const drop = transportDrops[i];
      const groundedLanding = clampToGroundY(drop.landingPos, spec.terrain, 0);
      const exitState = evalTransportExitSpawn({
        t,
        dropSec: drop.dropSec,
        landSec: drop.landSec,
        getCarrierPos: drop.getCarrierPos,
        landingPos: groundedLanding,
      });
      drop.object.visible = exitState.visible;
      drop.object.position.set(exitState.pos.x, exitState.pos.y, exitState.pos.z);
    }

    // Animate rear SAM/TEL exhaust backblast plume on launch (expands, drifts upward, fades smoothly)
    if (backblastGroup && tracer) {
      const bbDt = t - tracer.launchSec;
      const bbDur = 2.4;
      const bbActive = bbDt >= 0 && bbDt < bbDur;
      backblastGroup.visible = bbActive;
      if (bbActive) {
        const u = bbDt / bbDur;
        for (let i = 0; i < backblastPuffs.length; i++) {
          const p = backblastPuffs[i];
          const dir = p.userData.dir as THREE.Vector3;
          const dist = (0.4 + i * 0.48) * (0.4 + Math.pow(u, 0.65) * 1.55);
          const sz = 1.15 + Math.pow(u, 0.6) * 2.6 + i * 0.22;
          p.position.set(
            dir.x * dist,
            Math.max(0.15 - backblastGroup.position.y, dir.y * dist + u * 1.65 + i * 0.14),
            dir.z * dist + Math.sin(i * 2.1) * 0.25 * u,
          );
          p.scale.set(sz, sz, 1);
          const isFire = i < 3;
          const fade = isFire ? Math.max(0, 1 - u * 2.6) : Math.max(0, 1 - Math.pow(u, 1.25));
          (p.material as THREE.SpriteMaterial).opacity = fade * (isFire ? 0.9 : 0.65);
        }
      }
    }

    for (const d of destructibles) {
      updateBreakableStructure(d.rig, t, d.impactSec);
    }

    for (const b of breaches) {
      b.update(t, b.impactSec);
    }

    const camShot = computeCameraAt(rawT);
    const minGroundY = sampleGroundHeight(spec.terrain, camShot.pos.x, camShot.pos.z) + 1.2;
    const camOut: FramedShot =
      Math.abs(fb.shake.x) + Math.abs(fb.shake.y) + Math.abs(fb.shake.z) > 1e-4
        ? {
            ...camShot,
            pos: {
              x: camShot.pos.x + fb.shake.x,
              y: Math.max(minGroundY, camShot.pos.y + fb.shake.y),
              z: camShot.pos.z + fb.shake.z,
            },
          }
        : {
            ...camShot,
            pos: { ...camShot.pos, y: Math.max(minGroundY, camShot.pos.y) },
          };

    return {
      localT: rawT,
      simTimeSec: t,
      camera: camOut,
      activeCraterCount,
      hitStopActive: fb.hitStopActive || warp.hitStopActive,
      flashAlpha: Math.max(fb.flashAlpha, warp.flashAlpha),
    };
  }

  function exportAudioTelemetry(sampleRateHz = 10): AudioTelemetryEnvelope {
    const sources: TrackedAudioSource[] = config.trackedAudioSources ?? impacts.map((imp) => ({
      id: imp.id,
      kind: 'impact' as const,
      eventTimeSec: imp.impactSec,
      getPos: () => imp.pos,
    }));

    return buildAudioTelemetryEnvelope({
      durationSec,
      sampleRateHz,
      getCameraPos: (timeSec) => computeCameraAt(timeSec).pos,
      sources,
    });
  }

  function dispose(): void {
    for (const c of craters) {
      c.decal.dispose();
      c.puff.dispose();
      c.lingeringFx.dispose();
    }
    for (const b of breaches) {
      b.rig.dispose();
    }
    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    group.traverse((obj) => {
      const anyObj = obj as { geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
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

  return {
    group,
    colliders,
    battle,
    registerDestructible,
    registerDirectionalBreach,
    setObstacles,
    resolveUnitCollision,
    snapUnitToGround,
    step,
    exportAudioTelemetry,
    dispose,
  };
}
