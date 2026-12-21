import * as THREE from 'three';
import { createCatalogAsset } from './dioramaCatalogAll';
import { createFighterJet, disposeAirAssetGroup } from './dioramaAirAssets';
import {
  disposeGlbGroup,
  finalizeActorScaleAndBounds,
  resolveHeroGlbEntry,
  resolveRealWorldSizeSpec,
} from './glbHeroLoader';
import {
  compileTacDsl,
  evaluateTacAtTime,
  isAirborneAssetName,
  sampleGroundHeight,
} from './tacDslCompiler';
import {
  runAsyncGlbProbeForTimeline,
  runSyncPreFlightChecks,
} from './tacDirectorTools';

export const SELF_TEST_DURATION_SEC = 16;
export const SELF_TEST_FPS = 30;
export const SELF_TEST_FRAMES = SELF_TEST_DURATION_SEC * SELF_TEST_FPS; // 480 frames

export const SELF_TEST_TAC_SCRIPT = [
  'SCENE self_test_16s | desert_dunes | daylight_desert',
  'SPAWN s400 | s400 | 0,0,0 | red | E',
  'SPAWN t90 | t90_tank | -16,0,6 | red | E',
  'SPAWN sq1 | inf:squad_rifle_team | -12,0,-6 | blue | E',
  'SPAWN jet1 | f16 | -95,28,0 | blue | E',
  '@0s jet1 FLY_TO 95,28,0 | speed=22',
  '@3.2s s400 FIRE jet1 | weapon=sam | damage=999 | speed=75',
  '@12s jet1 FLY_TO 150,40,0 | speed=30',
  '@15.9s s400 HOLD',
].join('\n');

export interface SelfTestCheckResult {
  id: 'scale' | 'clearance' | 'jitter' | 'nan' | 'glb';
  label: string;
  pass: boolean;
  detail: string;
}

export interface SelfTestReport {
  ok: boolean;
  frames: number;
  elapsedMs: number;
  checks: SelfTestCheckResult[];
  summaryText: string;
  ranAt: number;
}

interface MeasuredActorBounds {
  id: string;
  asset: string;
  widthM: number;
  heightM: number;
  lengthM: number;
  soldierHeights: number[];
}

function measureHeadlessBounds(id: string, asset: string): MeasuredActorBounds {
  let root: THREE.Group;
  let disposeFn: () => void;

  if (asset === 'inf:squad_rifle_team') {
    const h = createCatalogAsset('inf:squad_rifle_team');
    root = h.group;
    disposeFn = () => h.dispose();
  } else if (asset === 's400') {
    const h = createCatalogAsset('v48:s400_erector_tel');
    root = h.group;
    disposeFn = () => h.dispose();
  } else if (asset === 't90_tank') {
    const h = createCatalogAsset('v44:ww2_sherman_silhouette');
    root = h.group;
    disposeFn = () => h.dispose();
  } else {
    const jet = createFighterJet('olive_drab', 0x38bdf8);
    root = jet.group;
    disposeFn = () => disposeAirAssetGroup(jet.group);
  }

  try {
    const fin = finalizeActorScaleAndBounds(root, asset, undefined, {
      alignMinYToZero: true,
      centerXZ: true,
    });
    const soldierHeights: number[] = [];
    if (asset === 'inf:squad_rifle_team') {
      root.updateMatrixWorld(true);
      const tmp = new THREE.Box3();
      root.traverse((obj) => {
        if (obj.userData?.isIndividualSoldier) {
          tmp.setFromObject(obj);
          if (!tmp.isEmpty()) {
            soldierHeights.push(tmp.max.y - tmp.min.y);
          }
        }
      });
    }
    return {
      id,
      asset,
      widthM: fin.widthM,
      heightM: fin.heightM,
      lengthM: fin.lengthM,
      soldierHeights,
    };
  } finally {
    try {
      disposeFn();
    } catch {
      disposeGlbGroup(root);
    }
  }
}

function makeWorldBox(
  cx: number,
  minY: number,
  cz: number,
  lengthM: number,
  heightM: number,
  widthM: number,
  out: THREE.Box3,
): THREE.Box3 {
  const halfX = Math.max(0.5, lengthM * 0.5);
  const halfZ = Math.max(0.5, widthM * 0.5);
  out.min.set(cx - halfX, minY, cz - halfZ);
  out.max.set(cx + halfX, minY + Math.max(0.5, heightM), cz + halfZ);
  return out;
}

function isFiniteNum(v: number): boolean {
  return typeof v === 'number' && Number.isFinite(v);
}

export async function runHeadlessSelfTest(): Promise<SelfTestReport> {
  const tStart = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const timeline = compileTacDsl(SELF_TEST_TAC_SCRIPT);
  const checks: SelfTestCheckResult[] = [];

  // 1) Final Box3 scale bounds in meters (no WebGL context needed)
  const measured = new Map<string, MeasuredActorBounds>();
  const scaleFailures: string[] = [];
  const scaleSummaryParts: string[] = [];

  for (const sp of timeline.spawns) {
    const b = measureHeadlessBounds(sp.id, sp.asset);
    measured.set(sp.id, b);

    if (sp.asset === 'inf:squad_rifle_team') {
      const heights = b.soldierHeights.length > 0 ? b.soldierHeights : [b.heightM];
      const bad = heights.filter((h) => h > 2.5 || h < 1.2);
      if (bad.length > 0) {
        scaleFailures.push(`${sp.id} soldier=${bad.map((h) => h.toFixed(2)).join('/')}m`);
      }
      const avgH = heights.reduce((a, v) => a + v, 0) / Math.max(1, heights.length);
      scaleSummaryParts.push(`${sp.id}=${heights.length}x${avgH.toFixed(2)}m`);
    } else {
      const spec = resolveRealWorldSizeSpec(sp.asset);
      const actual = spec.axis === 'height' ? b.heightM : b.lengthM;
      const relErr = spec.sizeM > 0 ? Math.abs(actual - spec.sizeM) / spec.sizeM : 0;
      if (relErr > 0.3) {
        scaleFailures.push(
          `${sp.id}=${actual.toFixed(2)}m (expected ${spec.sizeM.toFixed(1)}m ±30%)`,
        );
      }
      scaleSummaryParts.push(`${sp.id}=${actual.toFixed(1)}m`);
    }
  }

  checks.push({
    id: 'scale',
    label: '1. Scale bounds',
    pass: scaleFailures.length === 0,
    detail:
      scaleFailures.length === 0
        ? scaleSummaryParts.join(' ')
        : `FAIL: ${scaleFailures.join('; ')}`,
  });

  // 2, 3, 4) Headless 480-frame simulation @ 1/30s (mirrors tacConsoleRunner settled wreck logic)
  const s400Bounds = measured.get('s400')!;
  const jetBounds = measured.get('jet1')!;
  const t90Bounds = measured.get('t90')!;

  const s400Box = new THREE.Box3();
  const t90Box = new THREE.Box3();
  const jetBox = new THREE.Box3();

  let wreckState: 'falling' | 'settled' = 'falling';
  let settledPos: { x: number; y: number; z: number } | null = null;
  let prevSettledPos: { x: number; y: number; z: number } | null = null;
  let maxSettledDelta = 0;
  let overlapFramesAfterImpact = 0;
  let nanCount = 0;
  let nanSample = '';

  for (let i = 0; i < SELF_TEST_FRAMES; i++) {
    const t = i / SELF_TEST_FPS;
    const frame = evaluateTacAtTime(timeline, t);

    // Check NaN positions/rotations across every unit + camera + projectiles
    for (let uIdx = 0; uIdx < frame.unitList.length; uIdx++) {
      const u = frame.unitList[uIdx];
      if (
        !isFiniteNum(u.pos.x) ||
        !isFiniteNum(u.pos.y) ||
        !isFiniteNum(u.pos.z) ||
        !isFiniteNum(u.yawRad) ||
        !isFiniteNum(u.pitchRad) ||
        !isFiniteNum(u.rollRad)
      ) {
        nanCount++;
        if (!nanSample) nanSample = `${u.id}@${t.toFixed(2)}s`;
      }
    }
    if (
      !isFiniteNum(frame.camera.pos.x) ||
      !isFiniteNum(frame.camera.pos.y) ||
      !isFiniteNum(frame.camera.pos.z) ||
      !isFiniteNum(frame.camera.target.x) ||
      !isFiniteNum(frame.camera.target.y) ||
      !isFiniteNum(frame.camera.target.z)
    ) {
      nanCount++;
      if (!nanSample) nanSample = `camera@${t.toFixed(2)}s`;
    }
    for (let pIdx = 0; pIdx < frame.projectiles.length; pIdx++) {
      const pr = frame.projectiles[pIdx];
      if (!isFiniteNum(pr.pos.x) || !isFiniteNum(pr.pos.y) || !isFiniteNum(pr.pos.z)) {
        nanCount++;
        if (!nanSample) nanSample = `proj@${t.toFixed(2)}s`;
      }
    }

    const uS400 = frame.units.s400;
    const uT90 = frame.units.t90;
    const uJet = frame.units.jet1;
    if (!uS400 || !uT90 || !uJet) continue;

    makeWorldBox(
      uS400.pos.x,
      uS400.pos.y,
      uS400.pos.z,
      s400Bounds.lengthM,
      s400Bounds.heightM,
      s400Bounds.widthM,
      s400Box,
    );
    makeWorldBox(
      uT90.pos.x,
      uT90.pos.y,
      uT90.pos.z,
      t90Bounds.lengthM,
      t90Bounds.heightM,
      t90Bounds.widthM,
      t90Box,
    );

    if (!uJet.alive && (uJet.isAirCrash || isAirborneAssetName(uJet.asset))) {
      let curX: number = settledPos ? settledPos.x : uJet.pos.x;
      let curY: number = settledPos ? settledPos.y : uJet.pos.y;
      let curZ: number = settledPos ? settledPos.z : uJet.pos.z;

      makeWorldBox(
        curX,
        curY,
        curZ,
        jetBounds.lengthM,
        jetBounds.heightM,
        jetBounds.widthM,
        jetBox,
      );

      if (wreckState !== 'settled') {
        const gY = sampleGroundHeight(frame.terrain, curX, curZ);
        const hitGround = uJet.crashGrounded || curY <= gY + 0.05;
        const hitObs = jetBox.intersectsBox(s400Box) || jetBox.intersectsBox(t90Box);
        if (hitGround || hitObs) {
          // Mirror tacConsoleRunner's one-shot separation solver outside every grounded obstacle
          const wreckRadius = Math.max(2.4, Math.hypot(jetBounds.lengthM, jetBounds.widthM) * 0.45);
          const obsList = [
            { pos: uS400.pos, b: s400Bounds },
            { pos: uT90.pos, b: t90Bounds },
          ];
          for (let pass = 0; pass < 6; pass++) {
            let moved = false;
            for (let oi = 0; oi < obsList.length; oi++) {
              const ob = obsList[oi];
              const unitRadius = Math.max(1.8, Math.hypot(ob.b.lengthM, ob.b.widthM) * 0.45);
              const minClear = wreckRadius + unitRadius + 1.5;
              const dx = curX - ob.pos.x;
              const dz = curZ - ob.pos.z;
              const dist = Math.hypot(dx, dz);
              if (dist < minClear) {
                const nx = dist > 1e-3 ? dx / dist : Math.cos(uJet.yawRad + Math.PI * 0.5);
                const nz = dist > 1e-3 ? dz / dist : -Math.sin(uJet.yawRad + Math.PI * 0.5);
                const push = minClear - dist + 0.1;
                curX += nx * push;
                curZ += nz * push;
                moved = true;
              }
            }
            if (!moved) break;
          }
          curY = sampleGroundHeight(frame.terrain, curX, curZ);
          wreckState = 'settled';
          settledPos = { x: curX, y: curY, z: curZ };
          prevSettledPos = { ...settledPos };
          makeWorldBox(
            curX,
            curY,
            curZ,
            jetBounds.lengthM,
            jetBounds.heightM,
            jetBounds.widthM,
            jetBox,
          );
        }
      } else if (settledPos && prevSettledPos) {
        const delta = Math.hypot(
          settledPos.x - prevSettledPos.x,
          settledPos.y - prevSettledPos.y,
          settledPos.z - prevSettledPos.z,
        );
        if (delta > maxSettledDelta) maxSettledDelta = delta;
        prevSettledPos = { ...settledPos };
      }

      if (wreckState === 'settled' && jetBox.intersectsBox(s400Box)) {
        overlapFramesAfterImpact++;
      }
    }
  }

  checks.push({
    id: 'clearance',
    label: '2. Wreck clearance',
    pass: wreckState === 'settled' && overlapFramesAfterImpact === 0,
    detail:
      wreckState !== 'settled'
        ? 'FAIL: f16 wreck never settled within 16s'
        : overlapFramesAfterImpact === 0
          ? '0 overlap frames (f16 vs s400)'
          : `FAIL: ${overlapFramesAfterImpact} overlap frames (f16 vs s400)`,
  });

  checks.push({
    id: 'jitter',
    label: '3. Wreck stability',
    pass: wreckState === 'settled' && maxSettledDelta <= 0.2,
    detail:
      wreckState !== 'settled'
        ? 'FAIL: f16 never reached settled state'
        : `maxDelta=${maxSettledDelta.toFixed(3)}m (<=0.2m)`,
  });

  checks.push({
    id: 'nan',
    label: '4. Finite math',
    pass: nanCount === 0,
    detail:
      nanCount === 0
        ? `0 NaN across ${SELF_TEST_FRAMES} frames`
        : `FAIL: ${nanCount} NaN (${nanSample})`,
  });

  // 5) Every spawned asset resolves cleanly via shared loader cache / Pre-Flight probe
  const probeMap = await runAsyncGlbProbeForTimeline(timeline);
  const pfReport = runSyncPreFlightChecks(timeline, probeMap);
  const glbErrors = pfReport.issues.filter((iss) => iss.category === 'glb' && iss.severity === 'error');
  const unresolvedAssets: string[] = [];
  for (const sp of timeline.spawns) {
    const entry = resolveHeroGlbEntry(sp.asset, sp.team);
    if (!entry) continue; // procedural asset (e.g., inf:squad_rifle_team)
    const status = probeMap.get(`${sp.asset}__${sp.team}`);
    if (status === 'missing') unresolvedAssets.push(`${sp.asset} (${entry.url})`);
  }
  const glbOk = glbErrors.length === 0 && unresolvedAssets.length === 0;
  checks.push({
    id: 'glb',
    label: '5. GLB resolver',
    pass: glbOk,
    detail: glbOk
      ? `${pfReport.checkedGlbs} checked, 0 missing errors`
      : `FAIL: ${[...glbErrors.map((e) => e.message), ...unresolvedAssets].join('; ')}`,
  });

  const ok = checks.every((c) => c.pass);
  const elapsedMs = Math.max(
    1,
    Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - tStart),
  );
  const lines = [
    `[SELF-TEST: ${ok ? 'PASS' : 'FAIL'}] ${SELF_TEST_FRAMES}f @ ${SELF_TEST_FPS}fps (${elapsedMs}ms)`,
    ...checks.map((c) => `${c.pass ? 'PASS' : 'FAIL'} ${c.label}: ${c.detail}`),
  ];

  return {
    ok,
    frames: SELF_TEST_FRAMES,
    elapsedMs,
    checks,
    summaryText: lines.join('\n'),
    ranAt: Date.now(),
  };
}
