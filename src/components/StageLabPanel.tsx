import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  CATALOG_ASSETS,
  CATALOG_CATEGORY_LABELS,
  CATALOG_CATEGORY_ORDER,
  CATALOG_ERA_LABELS,
  CATALOG_ERA_ORDER,
  type CatalogAssetHandle,
  type CatalogCategory,
  type CatalogEra,
  createCatalogAsset,
} from '../sim/dioramaCatalogAll';
import {
  DIORAMA_STYLE_LAYERS,
  type DioramaStyleLayerId,
} from '../sim/dioramaEraPacks';
import {
  type StageRunnerHandle,
  type StageTransportDrop,
  createStageRunner,
} from '../sim/dioramaStageRunner';
import {
  type BakedBattleSim,
  CAMERA_PRESET_OPTIONS,
  type CameraShotPreset,
  DOCTRINE_OPTIONS,
  STARTER_BATTLES,
  type SandboxConfig,
  type SandboxItemTeam,
  type SandboxPlacementItem,
  type SimBattlePhase,
  type SimSpawnOverride,
  TERRAIN_OPTIONS,
  bakeBattleSimTimeline,
  buildSandboxManifestJson,
  buildStageExportJson,
  cloneSandboxConfig,
  compileSandboxPlan,
  computeHorizontalBoxRadius,
  evaluateDirectorCamera,
  getCatalogLabel,
  parseStageScriptToSandbox,
  relaxSandboxPositions,
  sampleBakedBattleSim,
} from '../sim/dioramaBattleSandbox';
import { sampleGroundHeight } from '../sim/dioramaCollisionAndPhysics';
import { recordDeterministicClip } from '../capture/ClipRecorder';
import type { ScenarioId } from '../sim/types';
import {
  CAMO_PRESETS,
  CAMO_PRESET_ORDER,
  type CamoPresetId,
  applyProceduralCamoToObject,
} from '../sim/dioramaCamoTextures';
import type { TerrainHeightKind } from '../sim/dioramaCollisionAndPhysics';
import {
  type CampaignUnitState,
  type CommanderDoctrine,
  getStandoffProfile,
} from '../sim/dioramaAiCommanderSim';
import { collectObstacleBounds } from '../sim/dioramaCameraDirector';
import {
  type UnitDestructionRig,
  createUnitDestructionRig,
  getWorldWeaponAnchor,
  measureLocalMuzzle,
  resolveCombatClass,
  updateUnitDestructionRig,
} from '../sim/dioramaWeaponHardpoints';
import {
  COUNTRY_FLAG_OPTIONS,
  applyUniversalFlagDecals,
  updateFlagDecals,
} from '../sim/dioramaFlagDecals';
import {
  EXAMPLE_SCENE_SCRIPT_V2,
  type SceneScriptCaptionPos,
  type SceneScriptRunnerHandle,
  type SceneScriptTimeline,
  createSceneScriptRunner,
  parseSceneScriptV2,
} from '../sim/sceneScriptRunner';
import {
  type GradientSkyDomeHandle,
  createGradientSkyDome,
  disposeGlbGroup,
  loadHeroGlbFromFile,
} from '../sim/glbHeroLoader';
import {
  type ExplodedViewHandle,
  applyExplodedView,
  disposeExplodedView,
  prepareExplodedView,
} from '../sim/explodedView';
import {
  LIGHTING_MOOD_LIST,
  LIGHTING_MOOD_PRESETS,
  type LightingMoodId,
  configureShadowKeyLight,
  createProceduralGroundTexture,
  defaultMoodForTerrain,
  groundTextureKindForTerrain,
} from '../sim/dioramaLightingPresets';
import {
  type CompiledTacTimeline,
  DEFAULT_TAC_PRESET_ID,
  type EvaluatedTacFrame,
  STARTER_TAC_SCRIPT,
  TAC_HERO_PRESETS,
  buildTacSfxCuesJson,
  compileTacDsl,
} from '../sim/tacDslCompiler';
import {
  type TacConsoleRunnerHandle,
  createTacConsoleRunner,
} from '../sim/tacConsoleRunner';
import {
  EMPTY_TAC_OVERLAY,
  type ProjectedTacCallout,
  type ProjectedTacLockOn,
  TacCutsceneOverlay,
  type TacOverlaySnapshot,
  drawTacOverlaysToCanvas,
} from './TacCutsceneOverlay';

const _tacProjVec = new THREE.Vector3();

function projectTacOverlaySnapshot(
  frame: EvaluatedTacFrame,
  camera: THREE.PerspectiveCamera,
): { snapshot: TacOverlaySnapshot; sig: string } {
  const isFlir = frame.camera.preset === 'FLIR';
  const flirGun = frame.camera.gun ?? '105MM';
  const radar = frame.activeRadar;
  const lensSmear = frame.activeLensSmear;
  const callouts: ProjectedTacCallout[] = [];
  const locks: ProjectedTacLockOn[] = [];

  for (let i = 0; i < frame.activeCallouts.length; i++) {
    const co = frame.activeCallouts[i];
    _tacProjVec.set(co.worldPos.x, co.worldPos.y, co.worldPos.z).project(camera);
    if (_tacProjVec.z > 1) continue;
    const rawX = (_tacProjVec.x * 0.5 + 0.5) * 100;
    const rawY = (-_tacProjVec.y * 0.5 + 0.5) * 100;
    const offsetX = rawX > 52 ? rawX - 28 : rawX + 3;
    const xPct = Math.max(6, Math.min(56, offsetX));
    const yPct = Math.max(12, Math.min(74, rawY - 4));
    callouts.push({
      id: co.id,
      text: co.text,
      xPct,
      yPct,
      opacity: co.opacity,
    });
  }

  for (let i = 0; i < frame.activeLocks.length; i++) {
    const lk = frame.activeLocks[i];
    _tacProjVec.set(lk.worldPos.x, lk.worldPos.y, lk.worldPos.z).project(camera);
    if (_tacProjVec.z > 1) continue;
    const rawX = (_tacProjVec.x * 0.5 + 0.5) * 100;
    const rawY = (-_tacProjVec.y * 0.5 + 0.5) * 100;
    const xPct = Math.max(10, Math.min(90, rawX));
    const yPct = Math.max(12, Math.min(82, rawY));
    locks.push({
      id: lk.id,
      targetId: lk.targetId,
      xPct,
      yPct,
      opacity: lk.opacity,
    });
  }

  const radarSig = radar
    ? `${radar.id}:${Math.round(radar.sweepAngleRad * 20)}:${Math.round(radar.opacity * 20)}`
    : '';
  const smearSig = lensSmear
    ? `${lensSmear.id}:${Math.round(lensSmear.dripProgress * 24)}:${Math.round(lensSmear.opacity * 20)}`
    : '';
  const coSig = callouts
    .map((c) => `${c.id}:${Math.round(c.xPct)}:${Math.round(c.yPct)}:${Math.round(c.opacity * 20)}`)
    .join('|');
  const lkSig = locks
    .map((l) => `${l.id}:${Math.round(l.xPct)}:${Math.round(l.yPct)}:${Math.round(l.opacity * 20)}`)
    .join('|');
  const sig = `${isFlir ? 1 : 0}|${flirGun}|${radarSig}|${smearSig}|${coSig}|${lkSig}`;

  return {
    snapshot: { isFlir, flirGun, radar, lensSmear, callouts, locks },
    sig,
  };
}

function combatClassToCampaignKind(catalogId: string): CampaignUnitState['kind'] {
  const cls = resolveCombatClass(catalogId);
  switch (cls) {
    case 'sam_tel':
      return 'sam';
    case 'artillery':
      return 'artillery';
    case 'tank':
      return 'tank';
    case 'ifv':
      return 'ifv';
    case 'aircraft':
      return 'fighter_jet';
    case 'infantry':
      return 'infantry_squad';
    default:
      return 'ifv';
  }
}

const STYLE_IDS: readonly DioramaStyleLayerId[] = [
  'modern_tactical',
  'blood_dragon_neon',
  'ww1_sepia_mud',
  'ww2_newsreel_olive',
  'scifi_orbital_cyan',
  'ai_swarm_amber',
];

const DEMO_DURATION_SEC = 6.0;
const GRID_XS = [-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10] as const;
const GRID_ZS = [-6, -3, 0, 3, 6] as const;

type LabMode = 'command' | 'inspector' | 'sandbox' | 'script';

interface SandboxUnitActor {
  item: SandboxPlacementItem;
  handle: CatalogAssetHandle;
  ring: THREE.Mesh;
  baseX: number;
  baseZ: number;
  baseYaw: number;
  isDestructibleProp: boolean;
}

function disposeThreeObj(root: THREE.Object3D): void {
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

/**
 * Stage Lab Panel — strictly 1 active WebGL canvas at a time with clean disposal:
 *  - Mode 1: Asset Inspector (225 modular assets, 6 skins, Era + Domain filters, Blast Demo)
 *  - Mode 2: Battle Sandbox + Multi-Shot Cinematic Camera Cut Director + Stage JSON export
 */
export interface StageLabExportPayload {
  sandbox: SandboxConfig;
  manifestJson: string;
  stageSpecJson: string;
  title: string;
  durationSec: number;
}

export const StageLabPanel: React.FC<{
  onClose?: () => void;
  safeZoneVisible?: boolean;
  onSendToExport?: (payload: StageLabExportPayload) => void;
  onAdvancedChange?: (open: boolean) => void;
}> = ({ onClose, safeZoneVisible: externalSafeZone, onSendToExport, onAdvancedChange }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const showSafeZone = Boolean(externalSafeZone);

  const [mode, setMode] = useState<LabMode>('command');
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [activeTacPresetId, setActiveTacPresetId] = useState<string | null>(DEFAULT_TAC_PRESET_ID);
  const [tacText, setTacText] = useState<string>(STARTER_TAC_SCRIPT);
  const [compiledTac, setCompiledTac] = useState<CompiledTacTimeline>(() =>
    compileTacDsl(STARTER_TAC_SCRIPT),
  );
  const [tacOverlay, setTacOverlay] = useState<TacOverlaySnapshot>(EMPTY_TAC_OVERLAY);
  const [sfxCopyStatus, setSfxCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [mobileScriptOpen, setMobileScriptOpen] = useState(false);
  const [era, setEra] = useState<'all' | CatalogEra>('all');
  const [category, setCategory] = useState<'all' | CatalogCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(CATALOG_ASSETS[0]?.id ?? '');
  const [styleId, setStyleId] = useState<DioramaStyleLayerId>('modern_tactical');
  const [camoPreset, setCamoPreset] = useState<CamoPresetId>('olive_drab');
  const [blueCountry, setBlueCountry] = useState<string>('IN');
  const [redCountry, setRedCountry] = useState<string>('RU');
  const [monumentalAngle, setMonumentalAngle] = useState<boolean>(false);
  const [isEligible, setIsEligible] = useState<boolean>(false);

  const [blastDemo, setBlastDemo] = useState<boolean>(false);
  const [playing, setPlaying] = useState<boolean>(true);
  const [scrubSec, setScrubSec] = useState<number>(0);

  useEffect(() => {
    onAdvancedChange?.(advancedOpen);
  }, [advancedOpen, onAdvancedChange]);

  // Battle Sandbox state (seeded with starter battle #1 immediately ready)
  const [sandbox, setSandbox] = useState<SandboxConfig>(() =>
    cloneSandboxConfig(STARTER_BATTLES[0]),
  );
  const [placeTeam, setPlaceTeam] = useState<SandboxItemTeam>('blue');
  const [placeX, setPlaceX] = useState<number>(-5);
  const [placeZ, setPlaceZ] = useState<number>(0);
  const [cameraPreset, setCameraPreset] = useState<CameraShotPreset>('auto');
  const [activeShotLabel, setActiveShotLabel] = useState<string>('Establishing Low-Wide');
  const [hitStopUi, setHitStopUi] = useState<boolean>(false);
  const [flashAlphaUi, setFlashAlphaUi] = useState<number>(0);
  const [hudStats, setHudStats] = useState<{
    blueAlive: number;
    blueTotal: number;
    redAlive: number;
    redTotal: number;
    phase: SimBattlePhase;
  }>({ blueAlive: 0, blueTotal: 0, redAlive: 0, redTotal: 0, phase: 'opening' });
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [battleOutcome, setBattleOutcome] = useState<string>('');
  const [showBuilder, setShowBuilder] = useState<boolean>(true);
  const [pasteOpen, setPasteOpen] = useState<boolean>(false);
  const [pasteText, setPasteText] = useState<string>('');
  const [pasteFeedback, setPasteFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [lastPastedManifest, setLastPastedManifest] = useState<string | null>(null);
  const [exportState, setExportState] = useState<{
    active: boolean;
    pct: number;
    status: string;
  }>({ active: false, pct: 0, status: '' });
  const [scriptOpen, setScriptOpen] = useState<boolean>(false);
  const [scriptText, setScriptText] = useState<string>(() =>
    JSON.stringify(EXAMPLE_SCENE_SCRIPT_V2, null, 2),
  );
  const [scriptTimeline, setScriptTimeline] = useState<SceneScriptTimeline | null>(null);
  const [scriptFeedback, setScriptFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);
  const [scriptHud, setScriptHud] = useState<{
    sceneIdx: number;
    sceneId: string;
    totalScenes: number;
    camMode: string;
    fov: number;
    voText: string;
    captionPos: SceneScriptCaptionPos;
    flashAlpha: number;
  }>({
    sceneIdx: 0,
    sceneId: '',
    totalScenes: 0,
    camMode: 'low_angle',
    fov: 42,
    voText: '',
    captionPos: 'bottom',
    flashAlpha: 0,
  });
  const [importedGlbName, setImportedGlbName] = useState<string | null>(null);
  const [importedGlbError, setImportedGlbError] = useState<string | null>(null);
  const [explodeAmt, setExplodeAmt] = useState<number>(0);
  const [lightingMood, setLightingMood] = useState<LightingMoodId>('daylight_desert');
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const importedGlbGroupRef = useRef<THREE.Group | null>(null);
  const explodedHandleRef = useRef<ExplodedViewHandle | null>(null);
  const exportCancelRef = useRef<(() => void) | null>(null);
  const stepSandboxAtRef = useRef<
    | ((
        localT: number,
        aspectOverride?: number,
      ) => {
        shotLabel: string;
        hitStopActive: boolean;
        flashAlpha: number;
        camX: number;
        camY: number;
        zoom: number;
        blueAlive: number;
        blueTotal: number;
        redAlive: number;
        redTotal: number;
        phase: SimBattlePhase;
        projectiles: number;
        explosions: number;
        hasRecentHit: boolean;
      })
    | null
  >(null);
  const nextUidRef = useRef<number>(1);

  const eraCounts = useMemo(() => {
    const counts: Record<'all' | CatalogEra, number> = {
      all: CATALOG_ASSETS.length,
      modern: 0,
      ww1: 0,
      ww2: 0,
      scifi: 0,
    };
    for (const a of CATALOG_ASSETS) counts[a.era]++;
    return counts;
  }, []);

  const eraPool = useMemo(() => {
    if (era === 'all') return CATALOG_ASSETS;
    return CATALOG_ASSETS.filter((a) => a.era === era);
  }, [era]);

  const categoryCounts = useMemo(() => {
    const counts: Record<CatalogCategory, number> = {
      ground: 0,
      infantry: 0,
      air: 0,
      sea: 0,
      space: 0,
      interiors_hq: 0,
      ai_grid: 0,
      obstacles_props: 0,
    };
    for (const a of eraPool) counts[a.category]++;
    return counts;
  }, [eraPool]);

  const filteredAssets = useMemo(() => {
    if (category === 'all') return eraPool;
    return eraPool.filter((a) => a.category === category);
  }, [eraPool, category]);

  useEffect(() => {
    if (!filteredAssets.some((a) => a.id === selectedId) && filteredAssets.length > 0) {
      setSelectedId(filteredAssets[0].id);
    }
  }, [filteredAssets, selectedId]);

  const activeIndex = Math.max(
    0,
    filteredAssets.findIndex((a) => a.id === selectedId),
  );

  const stepAsset = (delta: number) => {
    if (filteredAssets.length === 0) return;
    const nextIdx = (activeIndex + delta + filteredAssets.length) % filteredAssets.length;
    setSelectedId(filteredAssets[nextIdx].id);
  };

  const sandboxPlan = useMemo(() => compileSandboxPlan(sandbox), [sandbox]);
  const activeStyleId: DioramaStyleLayerId =
    mode === 'sandbox' ? sandbox.styleLayer : styleId;
  const activeDuration =
    mode === 'command'
      ? compiledTac.durationSec
      : mode === 'script' && scriptTimeline
        ? scriptTimeline.totalDurationSec
        : mode === 'sandbox'
          ? sandboxPlan.spec.durationSec
          : DEMO_DURATION_SEC;

  // Refs synced cleanly for the single rAF loop (zero WebGL teardown on slider/toggle)
  const stateRef = useRef({
    mode,
    playing,
    blastDemo,
    scrubSec,
    monumentalAngle,
    cameraPreset,
    durationSec: activeDuration,
    sandboxPlan,
  });
  stateRef.current = {
    mode,
    playing,
    blastDemo,
    scrubSec,
    monumentalAngle,
    cameraPreset,
    durationSec: activeDuration,
    sandboxPlan,
  };

  const localTRef = useRef<number>(0);
  const lastTacOverlaySigRef = useRef<string>('');
  const syncTacOverlayRef = useRef<(frame: EvaluatedTacFrame, cam: THREE.PerspectiveCamera) => void>(
    () => {},
  );
  syncTacOverlayRef.current = (frame, cam) => {
    const { snapshot, sig } = projectTacOverlaySnapshot(frame, cam);
    if (sig !== lastTacOverlaySigRef.current) {
      lastTacOverlaySigRef.current = sig;
      setTacOverlay(snapshot);
    }
  };

  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    hemi: THREE.HemisphereLight;
    sun: THREE.DirectionalLight;
    fill: THREE.DirectionalLight;
    rim: THREE.DirectionalLight;
    skyDome: GradientSkyDomeHandle;
    ground: THREE.Mesh;
    grid: THREE.GridHelper;
    activeAsset: CatalogAssetHandle | null;
    runner: StageRunnerHandle | null;
    scriptRunner: SceneScriptRunnerHandle | null;
    tacRunner: TacConsoleRunnerHandle | null;
    demoExtras: THREE.Group | null;
    demoHandles: CatalogAssetHandle[];
    sandboxRoot: THREE.Group | null;
    sandboxActors: SandboxUnitActor[];
    bakedSim: BakedBattleSim | null;
    projPool: THREE.Mesh[];
    fxPool: {
      muzzles: THREE.Mesh[];
      blasts: THREE.Mesh[];
      rings: THREE.Mesh[];
      craters: THREE.Mesh[];
      smokes: THREE.Mesh[];
    } | null;
    destructionRigs: Array<{ rig: UnitDestructionRig; hitSec: number }>;
  } | null>(null);

  const disposeActiveSceneObjects = (cur: NonNullable<typeof sceneRef.current>) => {
    if (explodedHandleRef.current) {
      disposeExplodedView(explodedHandleRef.current);
      explodedHandleRef.current = null;
    }
    if (cur.activeAsset) {
      cur.scene.remove(cur.activeAsset.group);
      cur.activeAsset.dispose();
      cur.activeAsset = null;
    }
    if (cur.runner) {
      cur.scene.remove(cur.runner.group);
      cur.runner.dispose();
      cur.runner = null;
    }
    if (cur.scriptRunner) {
      cur.scene.remove(cur.scriptRunner.group);
      cur.scriptRunner.dispose();
      cur.scriptRunner = null;
    }
    if (cur.tacRunner) {
      cur.scene.remove(cur.tacRunner.group);
      cur.tacRunner.dispose();
      cur.tacRunner = null;
    }
    cur.ground.visible = true;
    cur.grid.visible = true;
    if (cur.demoExtras) {
      cur.scene.remove(cur.demoExtras);
      cur.demoHandles.forEach((h) => h.dispose());
      cur.demoHandles = [];
      cur.demoExtras = null;
    }
    if (cur.sandboxRoot) {
      cur.scene.remove(cur.sandboxRoot);
      cur.destructionRigs.forEach((d) => d.rig.dispose());
      cur.destructionRigs = [];
      cur.sandboxActors.forEach((a) => {
        a.handle.dispose();
        disposeThreeObj(a.ring);
      });
      cur.sandboxActors = [];
      cur.projPool = [];
      cur.fxPool = null;
      cur.bakedSim = null;
      disposeThreeObj(cur.sandboxRoot);
      cur.sandboxRoot = null;
    }
  };

  // One-time Three.js WebGL setup (strictly 1 canvas)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 480);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const initMood = LIGHTING_MOOD_PRESETS.daylight_desert;
    scene.background = new THREE.Color(initMood.skyHorizonHex);
    scene.fog = new THREE.FogExp2(initMood.fogHex, initMood.fogDensity);

    const skyDome = createGradientSkyDome(
      initMood.skyTopHex,
      initMood.skyMidHex,
      initMood.skyHorizonHex,
      190,
    );
    scene.add(skyDome.mesh);

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 480),
      0.1,
      320,
    );
    camera.position.set(6, 4.2, 7.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 1.0, 0);
    controls.update();

    // Locked 3-mood rig: lifted hemisphere (>= 1.1), shadow-casting key, fill bounce, cool rear rim (>= 0.9)
    const hemi = new THREE.HemisphereLight(
      initMood.hemiSkyHex,
      initMood.hemiGroundHex,
      initMood.hemiIntensity,
    );
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(initMood.keyHex, initMood.keyIntensity);
    sun.position.set(initMood.keyPos[0], initMood.keyPos[1], initMood.keyPos[2]);
    configureShadowKeyLight(sun, 32, 1024);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xa3c9e8, 0.55);
    fill.position.set(-10, 6, 9);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(initMood.rimHex, initMood.rimIntensity);
    rim.position.set(initMood.rimPos[0], initMood.rimPos[1], initMood.rimPos[2]);
    scene.add(rim);

    const groundGeo = new THREE.PlaneGeometry(340, 340);
    const groundMat = new THREE.MeshStandardMaterial({
      color: initMood.groundTintHex,
      map: createProceduralGroundTexture('desert', 14),
      roughness: 0.92,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(36, 36, 0x3b4858, 0x1f2733);
    grid.position.y = 0.005;
    scene.add(grid);

    sceneRef.current = {
      renderer,
      scene,
      camera,
      controls,
      hemi,
      sun,
      fill,
      rim,
      skyDome,
      ground,
      grid,
      activeAsset: null,
      runner: null,
      scriptRunner: null,
      tacRunner: null,
      demoExtras: null,
      demoHandles: [],
      sandboxRoot: null,
      sandboxActors: [],
      bakedSim: null,
      projPool: [],
      fxPool: null,
      destructionRigs: [],
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 360;
      const h = Math.max(1, container.clientHeight || 640);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      const cur = sceneRef.current;
      if (cur && stateRef.current.mode === 'command' && cur.tacRunner && !stateRef.current.playing) {
        const tf = cur.tacRunner.applyAt(localTRef.current, cur.camera, cur.scene, {
          hemi: cur.hemi,
          sun: cur.sun,
          rim: cur.rim,
          skyDome: cur.skyDome,
          ground: cur.ground,
        });
        syncTacOverlayRef.current(tf, cur.camera);
        cur.renderer.render(cur.scene, cur.camera);
      }
    };
    window.addEventListener('resize', onResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => onResize()) : null;
    resizeObserver?.observe(container);
    onResize();

    let rafId = 0;
    let lastMs = performance.now();
    let uiThrottle = 0;
    let lastShotName = '';
    let lastHitStop = false;
    let lastFlash = 0;

    const stepSandboxFrame = (localT: number, aspectOverride?: number) => {
      const cur = sceneRef.current;
      const st = stateRef.current;
      const baked = cur?.bakedSim;
      if (!cur || !baked) {
        return {
          shotLabel: 'Establishing Low-Wide',
          hitStopActive: false,
          flashAlpha: 0,
          camX: 0,
          camY: 0,
          zoom: 1,
          blueAlive: 0,
          blueTotal: 0,
          redAlive: 0,
          redTotal: 0,
          phase: 'opening' as SimBattlePhase,
          projectiles: 0,
          explosions: 0,
          hasRecentHit: false,
        };
      }

      const snap = sampleBakedBattleSim(baked, localT);
      const actorById = new Map<string, SandboxUnitActor>();
      for (let i = 0; i < cur.sandboxActors.length; i++) {
        actorById.set(cur.sandboxActors[i].item.id, cur.sandboxActors[i]);
      }

      // 1) STRICT MIRROR: Three.js meshes ONLY copy SimEntity state (pos/yaw/bank/recoil/wreck tilt)
      let smokeIdx = 0;
      const smokePool = cur.fxPool?.smokes ?? [];
      for (let i = 0; i < snap.entities.length; i++) {
        const ent = snap.entities[i];
        const actor = actorById.get(ent.id);
        if (!actor) continue;
        const grp = actor.handle.group;

        if (ent.state !== 'dead') {
          actor.handle.update(snap.timeSec);
          updateFlagDecals(grp, snap.timeSec);
        }

        const recoilBack = ent.domain === 'static' || ent.state === 'dead' ? 0 : ent.recoil * 0.28;
        const rx = -Math.cos(ent.yaw) * recoilBack;
        const rz = Math.sin(ent.yaw) * recoilBack;
        grp.position.set(ent.pos.x + rx, ent.pos.y, ent.pos.z + rz);
        grp.rotation.order = 'YXZ';
        grp.rotation.y = ent.yaw;
        grp.rotation.z =
          ent.state === 'dead'
            ? ent.wreckTiltZ
            : ent.pitchRad + ent.hitTiltZ;
        grp.rotation.x =
          ent.state === 'dead'
            ? ent.wreckTiltX
            : ent.rollRad + ent.hitTiltX;

        if (ent.team !== 'prop') {
          actor.ring.visible = ent.state !== 'dead';
          const gY = sampleGroundHeight(baked.config.terrain, ent.pos.x, ent.pos.z);
          actor.ring.position.set(ent.pos.x, gY + 0.025, ent.pos.z);
        } else {
          actor.ring.visible = false;
        }

        // Rising smoke column tethered strictly to dead wrecks
        if (ent.state === 'dead' && ent.deadAtSec !== null) {
          const deadAge = Math.max(0, localT - ent.deadAtSec);
          for (let p = 0; p < 3; p++) {
            const puff = smokePool[smokeIdx++];
            if (!puff) break;
            const cycle = (deadAge * 0.72 + p * 0.33) % 1;
            const py = ent.pos.y + 0.6 + cycle * 4.4;
            const px = ent.pos.x + Math.sin(cycle * 5.2 + i + p) * (0.25 + cycle * 0.65);
            const pz = ent.pos.z + Math.cos(cycle * 4.1 + i) * (0.18 + cycle * 0.45);
            const sc = 0.55 + cycle * 1.35;
            puff.visible = true;
            puff.position.set(px, py, pz);
            puff.scale.setScalar(sc);
            (puff.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - cycle) * 0.62);
          }
        }
      }
      for (let i = smokeIdx; i < smokePool.length; i++) {
        smokePool[i].visible = false;
      }

      // 2) STRICT MIRROR: Real active SimProjectile meshes oriented along vel
      const upVec = new THREE.Vector3(1, 0, 0);
      const dirVec = new THREE.Vector3();
      for (let i = 0; i < cur.projPool.length; i++) {
        const mesh = cur.projPool[i];
        const proj = snap.projectiles[i];
        if (!proj) {
          mesh.visible = false;
          continue;
        }
        mesh.visible = true;
        mesh.position.set(proj.pos.x, proj.pos.y, proj.pos.z);
        dirVec.set(proj.vel.x, proj.vel.y, proj.vel.z);
        if (dirVec.lengthSq() > 1e-4) {
          dirVec.normalize();
          mesh.quaternion.setFromUnitVectors(upVec, dirVec);
        }
        if (proj.kind === 'missile') {
          mesh.scale.set(1.55, 0.55, 0.55);
          (mesh.material as THREE.MeshBasicMaterial).color.setHex(
            proj.team === 'blue' ? 0x38bdf8 : 0xf97316,
          );
        } else if (proj.kind === 'shell') {
          mesh.scale.set(0.95, 0.42, 0.42);
          (mesh.material as THREE.MeshBasicMaterial).color.setHex(0xfde047);
        } else {
          mesh.scale.set(1.85, 0.16, 0.16);
          (mesh.material as THREE.MeshBasicMaterial).color.setHex(
            proj.team === 'blue' ? 0x7dd3fc : 0xfb7185,
          );
        }
      }

      // 3) EVENT-DRIVEN FX strictly from emitted SimEvent[] log (muzzle, blast, shockwave, craters)
      let muzzleIdx = 0;
      let blastIdx = 0;
      let ringIdx = 0;
      let craterIdx = 0;
      let recentExplosions = 0;
      const fx = cur.fxPool;
      if (fx) {
        for (let i = 0; i < baked.events.length; i++) {
          const ev = baked.events[i];
          if (ev.t > localT) break;
          const age = localT - ev.t;

          if (ev.type === 'fire' && age <= 0.18 && muzzleIdx < fx.muzzles.length) {
            const m = fx.muzzles[muzzleIdx++];
            const u = age / 0.18;
            m.visible = true;
            m.position.set(ev.pos.x, ev.pos.y, ev.pos.z);
            m.scale.setScalar((ev.projKind === 'tracer' ? 0.42 : 0.78) * (1 - u * 0.55));
            (m.material as THREE.MeshBasicMaterial).opacity = (1 - u) * 0.92;
          } else if (ev.type === 'hit' || ev.type === 'kill') {
            const maxAge = ev.type === 'kill' ? 0.85 : 0.5;
            if (age <= maxAge && blastIdx < fx.blasts.length) {
              recentExplosions++;
              const u = age / maxAge;
              const b = fx.blasts[blastIdx++];
              b.visible = true;
              b.position.set(ev.pos.x, ev.pos.y + 0.15, ev.pos.z);
              const baseR = ev.type === 'kill' ? 1.85 : ev.blockedByCover ? 0.42 : 0.95;
              b.scale.setScalar(baseR * (0.45 + u * 1.15));
              (b.material as THREE.MeshBasicMaterial).color.setHex(
                u < 0.3 ? 0xfef08a : ev.type === 'kill' ? 0xf97316 : 0xfb923c,
              );
              (b.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.9);

              if (!ev.blockedByCover && ringIdx < fx.rings.length) {
                const r = fx.rings[ringIdx++];
                const gY = sampleGroundHeight(baked.config.terrain, ev.pos.x, ev.pos.z);
                r.visible = true;
                r.position.set(ev.pos.x, gY + 0.04, ev.pos.z);
                r.scale.setScalar((ev.type === 'kill' ? 2.8 : 1.5) * (0.25 + u * 1.25));
                (r.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.78);
              }
            }
            if (!ev.blockedByCover && ev.projKind !== 'tracer' && craterIdx < fx.craters.length) {
              const c = fx.craters[craterIdx++];
              const gY = sampleGroundHeight(baked.config.terrain, ev.pos.x, ev.pos.z);
              c.visible = true;
              c.position.set(ev.pos.x, gY + 0.02, ev.pos.z);
              c.scale.setScalar(ev.type === 'kill' ? 1.35 : 0.8);
            }
          }
        }
        for (let i = muzzleIdx; i < fx.muzzles.length; i++) fx.muzzles[i].visible = false;
        for (let i = blastIdx; i < fx.blasts.length; i++) fx.blasts[i].visible = false;
        for (let i = ringIdx; i < fx.rings.length; i++) fx.rings[i].visible = false;
        for (let i = craterIdx; i < fx.craters.length; i++) fx.craters[i].visible = false;
      }

      // 4) Event-Driven Director Camera (Unreal / TABS style)
      const aspect = aspectOverride ?? (cur.camera.aspect || 16 / 9);
      const obstacles = collectObstacleBounds(
        cur.sandboxActors.filter((a) => a.handle.group.visible).map((a) => a.handle.group),
      );
      const finalCam = evaluateDirectorCamera({
        baked,
        preset: st.cameraPreset,
        localT,
        aspect,
        monumentalLowAngle: st.monumentalAngle,
        obstacles,
      });

      if (aspectOverride !== undefined || st.cameraPreset !== 'free') {
        cur.controls.enabled = false;
        cur.camera.aspect = aspect;
        cur.camera.position.set(finalCam.shot.pos.x, finalCam.shot.pos.y, finalCam.shot.pos.z);
        cur.camera.fov = finalCam.shot.fov;
        cur.camera.updateProjectionMatrix();
        cur.camera.lookAt(finalCam.shot.target.x, finalCam.shot.target.y, finalCam.shot.target.z);
        cur.controls.target.set(finalCam.shot.target.x, finalCam.shot.target.y, finalCam.shot.target.z);
      } else {
        cur.controls.enabled = true;
        cur.controls.update();
      }

      if (aspectOverride !== undefined) {
        cur.renderer.render(cur.scene, cur.camera);
      }

      return {
        shotLabel: finalCam.shotLabel,
        hitStopActive: finalCam.hitStopActive,
        flashAlpha: finalCam.flashAlpha,
        camX: finalCam.shot.pos.x,
        camY: finalCam.shot.pos.y,
        zoom: 44 / Math.max(20, finalCam.shot.fov),
        blueAlive: snap.blueAlive,
        blueTotal: snap.blueTotal,
        redAlive: snap.redAlive,
        redTotal: snap.redTotal,
        phase: snap.phase,
        projectiles: snap.projectiles.length,
        explosions: recentExplosions,
        hasRecentHit: Boolean(finalCam.activeEvent && finalCam.activeEvent.type !== 'fire'),
      };
    };
    stepSandboxAtRef.current = stepSandboxFrame;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0, (nowMs - lastMs) / 1000));
      lastMs = nowMs;

      if (exportCancelRef.current) return;

      const cur = sceneRef.current;
      if (!cur) return;
      const st = stateRef.current;

      if (st.playing) {
        localTRef.current = (localTRef.current + dt) % st.durationSec;
      } else {
        localTRef.current = Math.max(0, Math.min(st.durationSec, st.scrubSec));
      }
      const localT = localTRef.current;

      if (st.mode === 'command' && cur.tacRunner) {
        cur.controls.enabled = false;
        const tf = cur.tacRunner.applyAt(localT, cur.camera, cur.scene, {
          hemi: cur.hemi,
          sun: cur.sun,
          rim: cur.rim,
          skyDome: cur.skyDome,
          ground: cur.ground,
        });
        syncTacOverlayRef.current(tf, cur.camera);
        if (st.playing) {
          uiThrottle += dt;
          if (uiThrottle > 0.05) {
            uiThrottle = 0;
            setScrubSec(localT);
          }
        }
      } else if (st.mode === 'script' && cur.scriptRunner) {
        cur.controls.enabled = false;
        const sf = cur.scriptRunner.applyAt(localT, cur.camera, cur.scene, {
          hemi: cur.hemi,
          sun: cur.sun,
          rim: cur.rim,
          skyDome: cur.skyDome,
        });
        uiThrottle += dt;
        if (st.playing && uiThrottle > 0.065) {
          uiThrottle = 0;
          setScrubSec(localT);
          setScriptHud({
            sceneIdx: sf.sceneIdx,
            sceneId: sf.sceneId,
            totalScenes: cur.scriptRunner.timeline.scenes.length,
            camMode: sf.camera.mode,
            fov: sf.camera.fov,
            voText: sf.voText ?? '',
            captionPos: sf.captionPos,
            flashAlpha: sf.flashAlpha,
          });
        } else if (!st.playing) {
          setScriptHud((prev) =>
            prev.sceneIdx === sf.sceneIdx &&
            prev.camMode === sf.camera.mode &&
            prev.fov === sf.camera.fov &&
            Math.abs(prev.flashAlpha - sf.flashAlpha) < 0.02
              ? prev
              : {
                  sceneIdx: sf.sceneIdx,
                  sceneId: sf.sceneId,
                  totalScenes: cur.scriptRunner!.timeline.scenes.length,
                  camMode: sf.camera.mode,
                  fov: sf.camera.fov,
                  voText: sf.voText ?? '',
                  captionPos: sf.captionPos,
                  flashAlpha: sf.flashAlpha,
                },
          );
        }
      } else if (st.mode === 'sandbox' && cur.bakedSim) {
        const finalCam = stepSandboxFrame(localT);

        // Throttled UI state sync (~15Hz) so React stays silky fast
        uiThrottle += dt;
        if (
          st.playing &&
          (uiThrottle > 0.065 ||
            finalCam.shotLabel !== lastShotName ||
            finalCam.hitStopActive !== lastHitStop)
        ) {
          uiThrottle = 0;
          lastShotName = finalCam.shotLabel;
          lastHitStop = finalCam.hitStopActive;
          lastFlash = finalCam.flashAlpha;
          setScrubSec(localT);
          setActiveShotLabel(finalCam.shotLabel);
          setHitStopUi(finalCam.hitStopActive);
          setFlashAlphaUi(finalCam.flashAlpha);
          setHudStats({
            blueAlive: finalCam.blueAlive,
            blueTotal: finalCam.blueTotal,
            redAlive: finalCam.redAlive,
            redTotal: finalCam.redTotal,
            phase: finalCam.phase,
          });
        } else if (
          !st.playing &&
          (finalCam.shotLabel !== lastShotName ||
            finalCam.hitStopActive !== lastHitStop ||
            Math.abs(finalCam.flashAlpha - lastFlash) > 0.01)
        ) {
          lastShotName = finalCam.shotLabel;
          lastHitStop = finalCam.hitStopActive;
          lastFlash = finalCam.flashAlpha;
          setActiveShotLabel(finalCam.shotLabel);
          setHitStopUi(finalCam.hitStopActive);
          setFlashAlphaUi(finalCam.flashAlpha);
          setHudStats({
            blueAlive: finalCam.blueAlive,
            blueTotal: finalCam.blueTotal,
            redAlive: finalCam.redAlive,
            redTotal: finalCam.redTotal,
            phase: finalCam.phase,
          });
        }
      } else {
        cur.controls.enabled = true;
        if (cur.activeAsset) {
          cur.activeAsset.update(localT);
          updateFlagDecals(cur.activeAsset.group, localT);
        }
        for (let i = 0; i < cur.demoHandles.length; i++) {
          cur.demoHandles[i].update(localT);
          updateFlagDecals(cur.demoHandles[i].group, localT);
        }
        if (cur.runner) cur.runner.step(localT);
        if (st.playing && st.blastDemo) {
          uiThrottle += dt;
          if (uiThrottle > 0.065) {
            uiThrottle = 0;
            setScrubSec(localT);
          }
        }
        cur.controls.update();
      }

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      exportCancelRef.current?.();
      exportCancelRef.current = null;
      stepSandboxAtRef.current = null;
      resizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      const cur = sceneRef.current;
      if (cur) disposeActiveSceneObjects(cur);
      controls.dispose();
      skyDome.dispose();
      groundGeo.dispose();
      groundMat.dispose();
      renderer.dispose();
      sceneRef.current = null;
    };
  }, []);

  // Apply locked lighting mood + gradient sky dome + horizon-matched fog + procedural ground texture live
  useEffect(() => {
    if (mode === 'command') return;
    const cur = sceneRef.current;
    if (!cur) return;
    const mood = LIGHTING_MOOD_PRESETS[lightingMood];
    const layer = DIORAMA_STYLE_LAYERS[activeStyleId];
    cur.scene.background = new THREE.Color(mood.skyHorizonHex);
    cur.scene.fog = new THREE.FogExp2(mood.skyHorizonHex, mood.fogDensity);
    cur.skyDome.updateColors(mood.skyTopHex, mood.skyMidHex, mood.skyHorizonHex);
    cur.hemi.color.setHex(mood.hemiSkyHex);
    cur.hemi.groundColor.setHex(mood.hemiGroundHex);
    cur.hemi.intensity = Math.max(1.1, mood.hemiIntensity);
    cur.sun.color.setHex(mood.keyHex);
    cur.sun.intensity = mood.keyIntensity;
    cur.sun.position.set(mood.keyPos[0], mood.keyPos[1], mood.keyPos[2]);
    cur.rim.color.setHex(mood.rimHex);
    cur.rim.intensity = Math.max(0.9, mood.rimIntensity);
    cur.rim.position.set(mood.rimPos[0], mood.rimPos[1], mood.rimPos[2]);

    const gMat = cur.ground.material as THREE.MeshStandardMaterial;
    const texKind =
      mode === 'sandbox'
        ? groundTextureKindForTerrain(sandbox.terrain)
        : groundTextureKindForTerrain(activeStyleId.includes('desert') ? 'desert' : activeStyleId.includes('mud') ? 'mud' : 'tarmac');
    gMat.map = createProceduralGroundTexture(texKind, 14);
    gMat.color.setHex(
      texKind === 'desert'
        ? (lightingMood === 'night_tracer' ? 0x6b5a42 : 0xc6a575)
        : texKind === 'mud'
          ? (lightingMood === 'night_tracer' ? 0x433b33 : 0x6a5c49)
          : texKind === 'tarmac'
            ? (lightingMood === 'night_tracer' ? 0x313945 : 0x4d5561)
            : layer.groundTintHex,
    );
    gMat.needsUpdate = true;
  }, [lightingMood, activeStyleId, mode, sandbox.terrain]);

  // Swap single Inspector asset, Blast Demo, OR Battle Sandbox scene cleanly on the 1 canvas
  useEffect(() => {
    const cur = sceneRef.current;
    if (!cur) return;

    disposeActiveSceneObjects(cur);
    setFlashAlphaUi(0);
    setHitStopUi(false);

    if (mode === 'command') {
      localTRef.current = 0;
      setScrubSec(0);
      cur.ground.visible = true;
      cur.grid.visible = false;
      const runner = createTacConsoleRunner(compiledTac);
      cur.scene.add(runner.group);
      cur.tacRunner = runner;
      const firstTac = runner.applyAt(0, cur.camera, cur.scene, {
        hemi: cur.hemi,
        sun: cur.sun,
        rim: cur.rim,
        skyDome: cur.skyDome,
        ground: cur.ground,
      });
      lastTacOverlaySigRef.current = '';
      syncTacOverlayRef.current(firstTac, cur.camera);
      cur.renderer.render(cur.scene, cur.camera);
      return;
    }

    lastTacOverlaySigRef.current = '';
    setTacOverlay(EMPTY_TAC_OVERLAY);

    if (mode === 'script' && scriptTimeline) {
      localTRef.current = 0;
      setScrubSec(0);
      cur.ground.visible = false;
      cur.grid.visible = false;
      const runner = createSceneScriptRunner(scriptTimeline);
      cur.scene.add(runner.group);
      cur.scriptRunner = runner;
      const firstFrame = runner.applyAt(0, cur.camera, cur.scene, {
        hemi: cur.hemi,
        sun: cur.sun,
        rim: cur.rim,
        skyDome: cur.skyDome,
      });
      setScriptHud({
        sceneIdx: firstFrame.sceneIdx,
        sceneId: firstFrame.sceneId,
        totalScenes: scriptTimeline.scenes.length,
        camMode: firstFrame.camera.mode,
        fov: firstFrame.camera.fov,
        voText: firstFrame.voText ?? '',
        captionPos: firstFrame.captionPos,
        flashAlpha: firstFrame.flashAlpha,
      });
      cur.renderer.render(cur.scene, cur.camera);
      return;
    }

    if (mode === 'sandbox') {
      const plan = sandboxPlan;
      localTRef.current = 0;
      setScrubSec(0);

      const root = new THREE.Group();
      root.name = 'battle_sandbox_root';
      const actors: SandboxUnitActor[] = [];
      const destructionRigs: Array<{ rig: UnitDestructionRig; hitSec: number }> = [];

      // Instantiate actors first so we can measure REAL Box3 radii, apply camo, and sample hardpoints
      const rawRadii: Array<{ id: string; team: SandboxItemTeam; x: number; z: number; radius: number }> = [];
      for (const item of sandbox.items) {
        const handle = createCatalogAsset(item.catalogId);
        const kind = combatClassToCampaignKind(item.catalogId);
        const profile = getStandoffProfile(kind);
        const baseY = profile.cruiseAltitude > 0 ? profile.cruiseAltitude : 0;
        handle.group.position.set(item.x, baseY, item.z);
        handle.group.rotation.y = item.yawRad ?? (item.team === 'red' ? Math.PI : 0);
        handle.update(0);
        applyProceduralCamoToObject({
          group: handle.group,
          presetId: camoPreset,
          catalogId: handle.id,
          category: handle.category,
        });
        applyUniversalFlagDecals({
          group: handle.group,
          catalogId: handle.id,
          domain: handle.category,
          countryKey: item.team === 'red' ? redCountry : blueCountry,
          side: item.team === 'red' ? 'red' : 'blue',
        });

        const hRadius = computeHorizontalBoxRadius(handle.group, 0.75);
        rawRadii.push({ id: item.id, team: item.team, x: item.x, z: item.z, radius: hRadius });

        const ringColor =
          item.team === 'blue' ? 0x38bdf8 : item.team === 'red' ? 0xef4444 : 0xf59e0b;
        const ringGeo = new THREE.RingGeometry(1.18, 1.44, 24);
        ringGeo.rotateX(-Math.PI / 2);
        const ringMat = new THREE.MeshBasicMaterial({
          color: ringColor,
          transparent: true,
          opacity: item.team === 'prop' ? 0.0 : 0.65,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.position.set(item.x, 0.025, item.z);
        ring.visible = item.team !== 'prop';
        ring.userData.excludeFromBounds = true;

        const isDestructibleProp = plan.destructibleProp?.id === item.id;
        root.add(handle.group, ring);
        actors.push({
          item,
          handle,
          ring,
          baseX: item.x,
          baseZ: item.z,
          baseYaw: item.yawRad ?? (item.team === 'red' ? Math.PI : 0),
          isDestructibleProp,
        });
      }

      // Deterministic 6-pass Box3 overlap relaxation into clear tactical lanes
      // (Blue x <= -6, Center obstacles x in [-1.2, +1.2], Red x >= +6)
      const relaxed = relaxSandboxPositions(rawRadii, sandbox.seed, 6);
      // Build deterministic fixed-timestep (1/60s) battle timeline from relaxed real positions/radii
      const overrides: Record<string, SimSpawnOverride> = {};
      for (const rel of relaxed) {
        const actor = actors.find((a) => a.item.id === rel.id);
        if (!actor) continue;
        actor.baseX = rel.x;
        actor.baseZ = rel.z;
        actor.handle.group.position.x = rel.x;
        actor.handle.group.position.z = rel.z;
        actor.ring.position.x = rel.x;
        actor.ring.position.z = rel.z;
        const measured =
          actor.item.team !== 'prop'
            ? measureLocalMuzzle(actor.handle.group, actor.item.catalogId)
            : null;
        overrides[rel.id] = {
          x: rel.x,
          z: rel.z,
          radius: rel.radius,
          muzzleOffset: measured?.offset,
          muzzleDirLocal: measured?.dir,
        };
      }

      const bakedSim = bakeBattleSimTimeline(sandbox, overrides, 2);

      // Pooled Three.js projectile & event-driven FX meshes (strictly read from SimProjectile / SimEvent)
      const projGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
      const projPool: THREE.Mesh[] = [];
      for (let i = 0; i < 40; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
        const m = new THREE.Mesh(projGeo, mat);
        m.visible = false;
        m.userData.excludeFromBounds = true;
        root.add(m);
        projPool.push(m);
      }

      const puffGeo = new THREE.IcosahedronGeometry(0.55, 0);
      const ringGeoFx = new THREE.RingGeometry(0.55, 0.85, 18);
      ringGeoFx.rotateX(-Math.PI / 2);
      const craterGeo = new THREE.CircleGeometry(0.95, 14);
      craterGeo.rotateX(-Math.PI / 2);

      const muzzles: THREE.Mesh[] = [];
      for (let i = 0; i < 20; i++) {
        const m = new THREE.Mesh(
          puffGeo,
          new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.9 }),
        );
        m.visible = false;
        m.userData.excludeFromBounds = true;
        root.add(m);
        muzzles.push(m);
      }

      const blasts: THREE.Mesh[] = [];
      for (let i = 0; i < 24; i++) {
        const m = new THREE.Mesh(
          puffGeo,
          new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.9 }),
        );
        m.visible = false;
        m.userData.excludeFromBounds = true;
        root.add(m);
        blasts.push(m);
      }

      const rings: THREE.Mesh[] = [];
      for (let i = 0; i < 24; i++) {
        const m = new THREE.Mesh(
          ringGeoFx,
          new THREE.MeshBasicMaterial({
            color: 0xfdba74,
            transparent: true,
            opacity: 0.78,
            side: THREE.DoubleSide,
            polygonOffset: true,
            polygonOffsetFactor: -3,
            polygonOffsetUnits: -3,
          }),
        );
        m.visible = false;
        m.userData.excludeFromBounds = true;
        root.add(m);
        rings.push(m);
      }

      const craters: THREE.Mesh[] = [];
      for (let i = 0; i < 24; i++) {
        const m = new THREE.Mesh(
          craterGeo,
          new THREE.MeshBasicMaterial({
            color: 0x161412,
            transparent: true,
            opacity: 0.72,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          }),
        );
        m.visible = false;
        m.userData.excludeFromBounds = true;
        root.add(m);
        craters.push(m);
      }

      const smokes: THREE.Mesh[] = [];
      for (let i = 0; i < 36; i++) {
        const m = new THREE.Mesh(
          puffGeo,
          new THREE.MeshBasicMaterial({ color: 0x1e2228, transparent: true, opacity: 0.55 }),
        );
        m.visible = false;
        m.userData.excludeFromBounds = true;
        root.add(m);
        smokes.push(m);
      }

      cur.scene.add(root);
      cur.sandboxRoot = root;
      cur.sandboxActors = actors;
      cur.destructionRigs = destructionRigs;
      cur.bakedSim = bakedSim;
      cur.projPool = projPool;
      cur.fxPool = { muzzles, blasts, rings, craters, smokes };

      const fin = bakedSim.finalState;
      setHudStats({
        blueAlive: fin.blueTotal,
        blueTotal: fin.blueTotal,
        redAlive: fin.redTotal,
        redTotal: fin.redTotal,
        phase: 'opening',
      });
      setBattleOutcome(
        `${fin.phase.replace(/_/g, ' ').toUpperCase()} (${fin.blueAlive}B vs ${fin.redAlive}R · ${bakedSim.events.length} events)`,
      );
      stepSandboxAtRef.current?.(0);
      return;
    }

    // Inspector mode: Blast Demo
    if (blastDemo) {
      const hasHandle = createCatalogAsset('v50:hardened_aircraft_shelter');
      hasHandle.group.position.set(0, 0, -2.5);
      applyProceduralCamoToObject({
        group: hasHandle.group,
        presetId: camoPreset,
        catalogId: hasHandle.id,
        category: hasHandle.category,
      });
      applyUniversalFlagDecals({
        group: hasHandle.group,
        catalogId: hasHandle.id,
        domain: hasHandle.category,
        countryKey: redCountry,
        side: 'red',
      });
      const telHandle = createCatalogAsset('v48:s400_erector_tel');
      telHandle.group.position.set(-3.6, 0, 1.5);
      telHandle.update(0);
      applyProceduralCamoToObject({
        group: telHandle.group,
        presetId: camoPreset,
        catalogId: telHandle.id,
        category: telHandle.category,
      });
      applyUniversalFlagDecals({
        group: telHandle.group,
        catalogId: telHandle.id,
        domain: telHandle.category,
        countryKey: blueCountry,
        side: 'blue',
      });
      const extras = new THREE.Group();
      extras.add(hasHandle.group, telHandle.group);
      cur.scene.add(extras);
      cur.demoExtras = extras;
      cur.demoHandles = [hasHandle, telHandle];

      const telTube = getWorldWeaponAnchor(telHandle.group, 'v48:s400_erector_tel', 'tube', 0);
      const telBackblast = getWorldWeaponAnchor(telHandle.group, 'v48:s400_erector_tel', 'backblast', 0);

      const runner = createStageRunner({
        spec: {
          version: '1.0',
          title: 'Stage Lab Blast Demo',
          durationSec: DEMO_DURATION_SEC,
          seed: 42,
          terrain: 'runway_tarmac',
          styleLayer: styleId,
          props: [
            { id: 'wall_target', assetId: 'bunker', pos: { x: 2.2, y: 0, z: 0 }, size: { x: 1.6, y: 2.1, z: 2.4 }, solid: true },
          ],
          units: [
            { id: 'tel_alpha', faction: 'blue', role: 'sam', assetId: 's400_erector_tel', pos: { x: -3.6, y: 0, z: 1.5 }, hp: 100, speed: 4, range: 12, dps: 25 },
          ],
          cameraCuts: [],
        },
        impacts: [
          {
            id: 'demo_hit_1',
            launchOrigin: telTube.pos,
            backblastOrigin: telBackblast.pos,
            launchUpwardArc: true,
            launchSec: 1.35,
            impactSec: 2.0,
            pos: { x: 2.2, y: 0.9, z: 0 },
            surface: 'concrete',
            craterRadius: 1.65,
          },
        ],
        monumentalLowAngle: monumentalAngle,
      });

      runner.registerDirectionalBreach({
        center: { x: 2.2, y: 0, z: 0 },
        size: { x: 1.6, y: 2.1, z: 2.4 },
        incomingWorldDir: { x: 1, y: 0, z: 0 },
        colorHex: 0x7a8590,
        impactSec: 2.0,
        seed: 42,
      });

      cur.scene.add(runner.group);
      cur.runner = runner;
      cur.camera.position.set(7.5, 4.4, 9.2);
      cur.controls.target.set(0.5, 1.0, 0);
      cur.controls.update();
      return;
    }

    // Inspector mode: single active asset
    // Inspector mode: imported local .glb override OR single catalog asset
    if (importedGlbName && importedGlbGroupRef.current) {
      const glbGroup = importedGlbGroupRef.current;
      glbGroup.position.set(0, 0, 0);
      cur.scene.add(glbGroup);
      cur.activeAsset = {
        id: `imported:${importedGlbName}`,
        category: 'ground',
        era: 'modern',
        group: glbGroup,
        monumentalEligible: false,
        update: () => {},
        dispose: () => {
          // Keep importedGlbGroupRef alive until user clears or imports a new file
        },
      };
      setIsEligible(false);
      const box = new THREE.Box3().setFromObject(glbGroup);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(0.8, size.length() * 0.5);
      const dist = Math.max(4.5, radius * 2.45);
      const elev = monumentalAngle ? 0.24 : 0.42;
      cur.camera.fov = 42;
      cur.camera.updateProjectionMatrix();
      cur.camera.position.set(
        center.x + Math.cos(0.65) * dist,
        center.y + Math.sin(elev) * dist,
        center.z + Math.sin(0.65) * dist,
      );
      cur.controls.target.copy(center);
      cur.controls.update();
      const exGlb = prepareExplodedView(glbGroup);
      explodedHandleRef.current = exGlb;
      if (explodeAmt > 0) applyExplodedView(exGlb, explodeAmt);
      return;
    }

    if (!selectedId) return;
    const handle = createCatalogAsset(selectedId);
    handle.group.position.set(0, 0, 0);
    handle.update(0);
    applyProceduralCamoToObject({
      group: handle.group,
      presetId: camoPreset,
      catalogId: handle.id,
      category: handle.category,
    });
    applyUniversalFlagDecals({
      group: handle.group,
      catalogId: handle.id,
      domain: handle.category,
      countryKey: blueCountry,
      side: 'blue',
    });
    cur.scene.add(handle.group);
    cur.activeAsset = handle;
    setIsEligible(handle.monumentalEligible);

    const box = new THREE.Box3().setFromObject(handle.group);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(0.8, size.length() * 0.5);
    const dist = Math.max(4.5, radius * 2.45);
    const useLow = monumentalAngle || handle.monumentalEligible;
    const elev = useLow ? 0.24 : 0.52;
    cur.camera.fov = 42;
    cur.camera.updateProjectionMatrix();
    cur.camera.position.set(
      center.x + Math.cos(0.65) * dist,
      center.y + Math.sin(elev) * dist,
      center.z + Math.sin(0.65) * dist,
    );
    cur.controls.target.copy(center);
    cur.controls.update();
    const exHandle = prepareExplodedView(handle.group);
    explodedHandleRef.current = exHandle;
    if (explodeAmt > 0) applyExplodedView(exHandle, explodeAmt);
  }, [mode, selectedId, blastDemo, monumentalAngle, styleId, camoPreset, blueCountry, redCountry, sandbox, sandboxPlan, scriptTimeline, compiledTac, importedGlbName]);

  // Live Explode 0-100% cutaway slider (zero scene teardown)
  useEffect(() => {
    const eh = explodedHandleRef.current;
    if (!eh || mode !== 'inspector') return;
    applyExplodedView(eh, explodeAmt);
  }, [explodeAmt, mode]);

  const handleImportGlbFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportedGlbError(null);
    try {
      const loaded = await loadHeroGlbFromFile(file, 3.6, 0);
      if (importedGlbGroupRef.current) {
        importedGlbGroupRef.current.parent?.remove(importedGlbGroupRef.current);
        disposeGlbGroup(importedGlbGroupRef.current);
      }
      importedGlbGroupRef.current = loaded;
      setBlastDemo(false);
      setMode('inspector');
      setImportedGlbName(file.name);
    } catch (err) {
      setImportedGlbError(err instanceof Error ? err.message : 'Failed to parse .glb');
    }
  };

  const handleClearImportedGlb = () => {
    if (importedGlbGroupRef.current) {
      importedGlbGroupRef.current.parent?.remove(importedGlbGroupRef.current);
      disposeGlbGroup(importedGlbGroupRef.current);
      importedGlbGroupRef.current = null;
    }
    setImportedGlbName(null);
    setImportedGlbError(null);
  };

  // Sandbox placement helpers
  const placeAssetAt = (x: number, z: number) => {
    if (!selectedId) return;
    const uid = `item_${nextUidRef.current++}`;
    setSandbox((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          id: uid,
          catalogId: selectedId,
          team: placeTeam,
          x,
          z,
          yawRad: placeTeam === 'red' ? Math.PI : 0,
        },
      ],
    }));
  };

  const removeSandboxItem = (id: string) => {
    setSandbox((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
    }));
  };

  const loadStarter = (idx: number) => {
    setSandbox(cloneSandboxConfig(STARTER_BATTLES[idx]));
    setCameraPreset('auto');
    localTRef.current = 0;
    setScrubSec(0);
    setPlaying(true);
  };

  const handleCopyStageJson = async () => {
    try {
      const json = buildStageExportJson(sandbox, sandboxPlan, sceneRef.current?.runner ?? null);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        const ta = document.createElement('textarea');
        ta.value = json;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopyStatus('copied');
      window.setTimeout(() => setCopyStatus('idle'), 2200);
    } catch {
      setCopyStatus('error');
      window.setTimeout(() => setCopyStatus('idle'), 2500);
    }
  };

  const handleCompileAndRunTac = () => {
    const res = compileTacDsl(tacText);
    setCompiledTac(res);
    setMode('command');
    localTRef.current = 0;
    setScrubSec(0);
    setPlaying(true);
  };

  const handleLoadTacPreset = (presetId: string) => {
    const preset = TAC_HERO_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setActiveTacPresetId(preset.id);
    setTacText(preset.script);
    const res = compileTacDsl(preset.script);
    setCompiledTac(res);
    setMode('command');
    localTRef.current = 0;
    setScrubSec(0);
    setPlaying(true);
  };

  const handleDirectExportMp4 = async () => {
    const cur = sceneRef.current;
    if (!cur || exportState.active) return;

    const isCommandMode = mode === 'command' && Boolean(cur.tacRunner && compiledTac);
    const isScriptMode = mode === 'script' && Boolean(cur.scriptRunner && scriptTimeline);
    const stepFn = stepSandboxAtRef.current;
    if (!isCommandMode && !isScriptMode && (!stepFn || !cur.bakedSim)) return;

    const prevPlaying = playing;
    const prevPixelRatio = cur.renderer.getPixelRatio();
    const prevAspect = cur.camera.aspect;
    const sizeVec = new THREE.Vector2();
    cur.renderer.getSize(sizeVec);
    const prevW = Math.max(2, Math.round(sizeVec.x));
    const prevH = Math.max(2, Math.round(sizeVec.y));

    const exportW = 720;
    const exportH = 1280;
    const fps = 30;
    const totalFrames = Math.max(1, Math.round(activeDuration * fps));
    const activeTerrain = isCommandMode ? compiledTac.terrain : sandbox.terrain;
    const scenarioId: ScenarioId =
      activeTerrain === 'ocean'
        ? 'hormuz'
        : activeTerrain === 'snow_ridges'
          ? 'antarctica'
          : activeTerrain === 'runway_tarmac'
            ? 'city_skyline'
            : 'ladakh';
    const exportTitle = isCommandMode
      ? compiledTac.sceneId
      : isScriptMode
        ? scriptTimeline!.script.title
        : sandbox.title;

    setPlaying(false);
    setExportState({ active: true, pct: 0, status: 'Preparing 9:16 MP4...' });

    try {
      cur.renderer.setPixelRatio(1);
      cur.renderer.setSize(exportW, exportH, false);
      cur.camera.aspect = exportW / exportH;
      cur.camera.updateProjectionMatrix();
      let recT = 0;

      // Composite 2D canvas bakes WebGL + FLIR filter + RADAR + CALLOUT + LOCK + LENS_SMEAR into MP4
      let recordCanvas: HTMLCanvasElement = cur.renderer.domElement;
      let compCtx: CanvasRenderingContext2D | null = null;
      if (isCommandMode) {
        const compCanvas = document.createElement('canvas');
        compCanvas.width = exportW;
        compCanvas.height = exportH;
        compCtx = compCanvas.getContext('2d');
        if (compCtx) recordCanvas = compCanvas;
      }

      const { promise, cancel } = recordDeterministicClip({
        canvas: recordCanvas,
        scenarioId,
        scenarioName: exportTitle,
        cameraMode: 'PAN_CLASH',
        autoCaptured: false,
        fps,
        totalFrames,
        stepAndRenderFrame: (fixedDt) => {
          if (isCommandMode && cur.tacRunner) {
            const f = cur.tacRunner.applyAt(recT, cur.camera, cur.scene, {
              hemi: cur.hemi,
              sun: cur.sun,
              rim: cur.rim,
              skyDome: cur.skyDome,
              ground: cur.ground,
            });
            cur.renderer.render(cur.scene, cur.camera);
            if (compCtx) {
              const { snapshot } = projectTacOverlaySnapshot(f, cur.camera);
              compCtx.save();
              compCtx.clearRect(0, 0, exportW, exportH);
              compCtx.filter = snapshot.isFlir
                ? 'grayscale(1) contrast(1.48) brightness(1.06)'
                : 'none';
              compCtx.drawImage(cur.renderer.domElement, 0, 0, exportW, exportH);
              compCtx.filter = 'none';
              compCtx.restore();
              drawTacOverlaysToCanvas(compCtx, exportW, exportH, snapshot);
            }
            recT += fixedDt;
            return {
              camX: Number(f.camera.pos.x.toFixed(2)),
              camY: Number(f.camera.pos.y.toFixed(2)),
              zoom: Number((44 / Math.max(18, f.camera.fov)).toFixed(2)),
              blueAlive: f.unitList.filter((u) => u.team === 'blue' && u.alive).length,
              redAlive: f.unitList.filter((u) => u.team === 'red' && u.alive).length,
              projectiles: f.projectiles.length,
              explosions: f.explosions.length,
              sequencePhase: f.explosions.length > 0 ? 'ACT4_OBLITERATION' : 'ACT3_REENTRY',
              heroCutscene: 'IDLE',
              sfxCues: f.explosions.length > 0 ? ['explosion'] : undefined,
            };
          }
          if (isScriptMode && cur.scriptRunner) {
            const sf = cur.scriptRunner.applyAt(recT, cur.camera, cur.scene, {
              hemi: cur.hemi,
              sun: cur.sun,
              rim: cur.rim,
              skyDome: cur.skyDome,
            });
            cur.renderer.render(cur.scene, cur.camera);
            recT += fixedDt;
            return {
              camX: Number(sf.camera.pos[0].toFixed(2)),
              camY: Number(sf.camera.pos[1].toFixed(2)),
              zoom: Number((44 / Math.max(18, sf.camera.fov)).toFixed(2)),
              blueAlive: sf.entities.filter((e) => e.team === 'blue').length,
              redAlive: sf.entities.filter((e) => e.team === 'red').length,
              projectiles: sf.projectiles.length,
              explosions: sf.explosions.length,
              sequencePhase: sf.explosions.length > 0 ? 'ACT4_OBLITERATION' : 'ACT3_REENTRY',
              heroCutscene: 'IDLE',
              sfxCues: sf.explosions.length > 0 ? ['explosion'] : undefined,
            };
          }
          const snap = stepFn!(recT, exportW / exportH);
          recT += fixedDt;
          return {
            camX: Number(snap.camX.toFixed(2)),
            camY: Number(snap.camY.toFixed(2)),
            zoom: Number(snap.zoom.toFixed(2)),
            blueAlive: snap.blueAlive,
            redAlive: snap.redAlive,
            projectiles: snap.projectiles,
            explosions: snap.explosions,
            sequencePhase: snap.phase === 'opening' ? 'ACT3_REENTRY' : 'ACT4_OBLITERATION',
            heroCutscene: 'IDLE',
            sfxCues: snap.hasRecentHit ? ['explosion'] : undefined,
          };
        },
        onProgress: (progress, frameIdx, frames) => {
          setExportState({
            active: true,
            pct: Math.round(progress * 100),
            status: `Encoding ${frameIdx + 1}/${frames}`,
          });
        },
      });
      exportCancelRef.current = cancel;

      const clip = await promise;
      const slug = (exportTitle || 'scene_script')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      const a = document.createElement('a');
      a.href = clip.url;
      a.download = `${slug || 'sandbox_battle'}_9x16.${clip.extension}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      setExportState({
        active: false,
        pct: 100,
        status: `Saved .${clip.extension.toUpperCase()} (${(clip.sizeBytes / 1024 / 1024).toFixed(1)} MB)`,
      });
      window.setTimeout(() => {
        setExportState((s) => (s.active ? s : { active: false, pct: 0, status: '' }));
      }, 4500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setExportState({
        active: false,
        pct: 0,
        status: msg === 'Recording cancelled' ? 'Export cancelled' : msg,
      });
    } finally {
      exportCancelRef.current = null;
      cur.renderer.setPixelRatio(prevPixelRatio);
      cur.renderer.setSize(prevW, prevH, false);
      cur.camera.aspect = prevAspect;
      cur.camera.updateProjectionMatrix();
      if (isCommandMode && cur.tacRunner) {
        cur.tacRunner.applyAt(localTRef.current, cur.camera, cur.scene, {
          hemi: cur.hemi,
          sun: cur.sun,
          rim: cur.rim,
          skyDome: cur.skyDome,
          ground: cur.ground,
        });
      } else if (isScriptMode && cur.scriptRunner) {
        cur.scriptRunner.applyAt(localTRef.current, cur.camera, cur.scene, {
          hemi: cur.hemi,
          sun: cur.sun,
          rim: cur.rim,
          skyDome: cur.skyDome,
        });
      } else if (stepFn) {
        stepFn(localTRef.current);
      }
      cur.renderer.render(cur.scene, cur.camera);
      setPlaying(prevPlaying);
    }
  };

  const beatColors: Record<string, string> = {
    wide: 'bg-sky-500/40',
    low_hero: 'bg-cyan-400/50',
    chase: 'bg-amber-400/55',
    impact: 'bg-orange-500/65',
    aftermath: 'bg-indigo-400/45',
  };

  return (
    <div
      className={`flex flex-col w-full h-full bg-[#0b1117] text-slate-100 select-none ${
        mode === 'command' ? 'overflow-y-auto lg:overflow-hidden' : 'overflow-hidden'
      }`}
    >
      {/* Legacy Top Bar (hidden behind Advanced toggle by default) */}
      {advancedOpen && (
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-slate-800 bg-slate-950/90">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded border border-slate-700 overflow-hidden text-xs font-semibold">
            <button
              type="button"
              onClick={() => {
                setBlastDemo(false);
                setMode('command');
                setPlaying(true);
              }}
              className={`px-2.5 py-1 transition ${
                mode === 'command'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Command Console
            </button>
            <button
              type="button"
              onClick={() => setMode('inspector')}
              className={`px-2.5 py-1 transition ${
                mode === 'inspector'
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Asset Inspector
            </button>
            <button
              type="button"
              onClick={() => {
                setBlastDemo(false);
                setMode('sandbox');
                setPlaying(true);
              }}
              className={`px-2.5 py-1 transition ${
                mode === 'sandbox'
                  ? 'bg-amber-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Battle Sandbox
            </button>
          </div>
          <span className="text-[11px] font-semibold tracking-wider uppercase text-cyan-400 hidden sm:inline">
            {CATALOG_ASSETS.length} Assets
          </span>
          {mode === 'inspector' && isEligible && !blastDemo && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40">
              Monumental Eligible
            </span>
          )}
          {mode === 'sandbox' && battleOutcome && (
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-200 border border-slate-700 hidden md:inline">
              {battleOutcome}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {mode === 'sandbox' ? (
            <>
              {STARTER_BATTLES.map((battle, idx) => {
                const isActive = sandbox.id === battle.id;
                return (
                  <button
                    key={battle.id}
                    type="button"
                    onClick={() => {
                      setLastPastedManifest(null);
                      loadStarter(idx);
                    }}
                    className={`text-[11px] font-medium px-2 py-1 rounded border transition ${
                      isActive
                        ? idx % 2 === 0
                          ? 'bg-emerald-600/30 text-emerald-200 border-emerald-500/60'
                          : 'bg-amber-600/30 text-amber-200 border-amber-500/60'
                        : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {battle.title}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setPasteOpen((v) => !v);
                  setScriptOpen(false);
                  setPasteFeedback(null);
                }}
                className={`text-[11px] font-semibold px-2 py-1 rounded border transition ${
                  pasteOpen
                    ? 'bg-violet-600 text-white border-violet-400'
                    : 'bg-slate-800 text-violet-200 border-violet-500/40 hover:bg-slate-700'
                }`}
              >
                Paste &amp; Run JSON
              </button>
              <button
                type="button"
                onClick={() => {
                  setScriptOpen((v) => !v);
                  setPasteOpen(false);
                  setScriptFeedback(null);
                }}
                className={`text-[11px] font-semibold px-2 py-1 rounded border transition ${
                  scriptOpen
                    ? 'bg-fuchsia-600 text-white border-fuchsia-400'
                    : 'bg-slate-800 text-fuchsia-200 border-fuchsia-500/40 hover:bg-slate-700'
                }`}
              >
                Paste SceneScript (3-12 scenes)
              </button>
              <button
                type="button"
                onClick={() => setShowBuilder((v) => !v)}
                className="text-[11px] px-2 py-1 rounded bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200"
              >
                {showBuilder ? 'Hide Builder' : 'Edit Units'}
              </button>
              <button
                type="button"
                onClick={handleCopyStageJson}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded border transition ${
                  copyStatus === 'copied'
                    ? 'bg-emerald-600 text-white border-emerald-400'
                    : copyStatus === 'error'
                      ? 'bg-red-700 text-white border-red-400'
                      : 'bg-cyan-700 text-white border-cyan-500 hover:bg-cyan-600'
                }`}
              >
                {copyStatus === 'copied'
                  ? '✓ Copied JSON'
                  : copyStatus === 'error'
                    ? 'Copy Failed'
                    : 'Copy Stage JSON'}
              </button>
              <button
                type="button"
                onClick={exportState.active ? () => exportCancelRef.current?.() : handleDirectExportMp4}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded border transition ${
                  exportState.active
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                }`}
              >
                {exportState.active
                  ? `Cancel (${exportState.pct}%)`
                  : 'Export 9:16 MP4'}
              </button>
              {exportState.status && (
                <span className="text-[10px] font-mono text-emerald-300">
                  {exportState.status}
                </span>
              )}
              {onSendToExport && (
                <button
                  type="button"
                  onClick={() => {
                    const stageSpecJson = buildStageExportJson(
                      sandbox,
                      sandboxPlan,
                      sceneRef.current?.runner ?? null,
                    );
                    const manifestJson =
                      lastPastedManifest ?? buildSandboxManifestJson(sandbox, sandboxPlan);
                    onSendToExport({
                      sandbox,
                      manifestJson,
                      stageSpecJson,
                      title: sandbox.title,
                      durationSec: sandbox.durationSec,
                    });
                  }}
                  className="text-[11px] font-semibold px-2.5 py-1 rounded border bg-slate-800 hover:bg-slate-700 text-emerald-200 border-emerald-500/40 transition"
                >
                  VO/Captions Studio
                </button>
              )}
            </>
          ) : mode === 'script' ? (
            <>
              <button
                type="button"
                onClick={() => setScriptOpen((v) => !v)}
                className={`text-[11px] font-semibold px-2 py-1 rounded border transition ${
                  scriptOpen
                    ? 'bg-fuchsia-600 text-white border-fuchsia-400'
                    : 'bg-slate-800 text-fuchsia-200 border-fuchsia-500/40 hover:bg-slate-700'
                }`}
              >
                Paste SceneScript (3-12 scenes)
              </button>
              <button
                type="button"
                onClick={exportState.active ? () => exportCancelRef.current?.() : handleDirectExportMp4}
                className={`text-[11px] font-semibold px-2.5 py-1 rounded border transition ${
                  exportState.active
                    ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                }`}
              >
                {exportState.active
                  ? `Cancel (${exportState.pct}%)`
                  : 'Export 9:16 MP4'}
              </button>
              {exportState.status && (
                <span className="text-[10px] font-mono text-emerald-300">
                  {exportState.status}
                </span>
              )}
              <button
                type="button"
                onClick={() => setMode('sandbox')}
                className="text-[11px] px-2 py-1 rounded bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200"
              >
                Back to Sandbox
              </button>
            </>
          ) : mode === 'inspector' ? (
            <button
              type="button"
              onClick={() => setBlastDemo((v) => !v)}
              className={`text-xs font-semibold px-2.5 py-1 rounded border transition ${
                blastDemo
                  ? 'bg-orange-600 text-white border-orange-400'
                  : 'bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {blastDemo ? '■ Exit Blast Demo' : '▶ Test Blast Demo'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setAdvancedOpen(false);
              setMode('command');
            }}
            className="text-xs px-2.5 py-1 rounded bg-slate-800 border border-cyan-500/50 text-cyan-200 hover:bg-slate-700 font-semibold"
          >
            Hide Advanced
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="text-xs px-2 py-1 rounded bg-slate-800 border border-slate-700 hover:bg-slate-700"
            >
              Close
            </button>
          )}
        </div>
      </div>
      )}

      {/* Universal Paste & Run JSON Drawer (StageSpec v1.0 / SandboxConfig / Manifest beats) */}
      {advancedOpen && mode === 'sandbox' && pasteOpen && (
        <div className="flex flex-col gap-2 px-3 py-2 border-b border-violet-500/30 bg-slate-950/95 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-violet-200">
              Universal JSON Input — StageSpec v1.0 (units/props), SandboxConfig (items), or Manifest (beats)
            </span>
            <button
              type="button"
              onClick={() => setPasteOpen(false)}
              className="text-[11px] text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={5}
            placeholder='Paste JSON here ({ "version": "1.0", "units": [...] }, { "items": [...] }, or { "beats": [...] })'
            className="w-full rounded border border-slate-700 bg-black/70 p-2 font-mono text-[11px] text-slate-100 outline-none focus:border-violet-400"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = parseStageScriptToSandbox(pasteText);
                  if (!res.config) {
                    setPasteFeedback({ kind: 'err', msg: res.error ?? 'Invalid script JSON.' });
                    return;
                  }
                  setSandbox(res.config);
                  setStyleId(res.config.styleLayer);
                  try {
                    const rawObj = JSON.parse(pasteText.trim()) as { beats?: unknown };
                    setLastPastedManifest(Array.isArray(rawObj?.beats) ? pasteText.trim() : null);
                  } catch {
                    setLastPastedManifest(null);
                  }
                  localTRef.current = 0;
                  setScrubSec(0);
                  setPlaying(true);
                  setPasteFeedback({
                    kind: 'ok',
                    msg:
                      res.warnings?.join(' | ') ||
                      `Loaded "${res.config.title}" (${res.config.items.length} items).`,
                  });
                }}
                className="px-3 py-1 rounded bg-violet-600 hover:bg-violet-500 text-white font-semibold"
              >
                Paste &amp; Run
              </button>
              {onSendToExport && (
                <button
                  type="button"
                  onClick={() => {
                    const res = parseStageScriptToSandbox(pasteText);
                    if (!res.config) {
                      setPasteFeedback({ kind: 'err', msg: res.error ?? 'Invalid script JSON.' });
                      return;
                    }
                    const compiled = compileSandboxPlan(res.config);
                    let manifestJson = buildSandboxManifestJson(res.config, compiled);
                    try {
                      const rawObj = JSON.parse(pasteText.trim()) as { beats?: unknown };
                      if (Array.isArray(rawObj?.beats)) {
                        manifestJson = pasteText.trim();
                      }
                    } catch {
                      // fallback to compiled manifest
                    }
                    onSendToExport({
                      sandbox: res.config,
                      manifestJson,
                      stageSpecJson: buildStageExportJson(res.config, compiled, null),
                      title: res.config.title,
                      durationSec: res.config.durationSec,
                    });
                  }}
                  className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                >
                  Parse &amp; Open Studio
                </button>
              )}
            </div>
            {pasteFeedback && (
              <span
                className={`text-[11px] font-medium ${
                  pasteFeedback.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {pasteFeedback.msg}
              </span>
            )}
          </div>
        </div>
      )}

      {/* SceneScriptV2 Sequencer Drawer (3–12 JSON scenes stitched on 1 canvas) */}
      {advancedOpen && (mode === 'sandbox' || mode === 'script') && scriptOpen && (
        <div className="flex flex-col gap-2 px-3 py-2 border-b border-fuchsia-500/35 bg-slate-950/95 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-fuchsia-200">
              Paste SceneScript (3-12 scenes) — SceneScriptV2 JSON Sequencer
            </span>
            <button
              type="button"
              onClick={() => setScriptOpen(false)}
              className="text-[11px] text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <textarea
            value={scriptText}
            onChange={(e) => setScriptText(e.target.value)}
            rows={6}
            placeholder='{ "title": "...", "aspectRatio": "9:16", "flags": { "blue": "IN", "red": "RU" }, "scenes": [ ... ] }'
            className="w-full rounded border border-slate-700 bg-black/75 p-2 font-mono text-[11px] text-slate-100 outline-none focus:border-fuchsia-400"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = parseSceneScriptV2(scriptText);
                  if (!res.timeline || !res.script) {
                    setScriptFeedback({ kind: 'err', msg: res.error ?? 'Invalid SceneScriptV2.' });
                    return;
                  }
                  setScriptTimeline(res.timeline);
                  setMode('script');
                  localTRef.current = 0;
                  setScrubSec(0);
                  setPlaying(true);
                  setScriptFeedback({
                    kind: 'ok',
                    msg:
                      res.warnings.length > 0
                        ? `Loaded "${res.script.title}" (${res.script.scenes.length} scenes, ${res.timeline.totalDurationSec.toFixed(1)}s) · ${res.warnings[0]}`
                        : `Loaded "${res.script.title}" (${res.script.scenes.length} scenes, ${res.timeline.totalDurationSec.toFixed(1)}s).`,
                  });
                }}
                className="px-3 py-1 rounded bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-semibold"
              >
                Run SceneScript
              </button>
              <button
                type="button"
                onClick={() => {
                  const json = JSON.stringify(EXAMPLE_SCENE_SCRIPT_V2, null, 2);
                  setScriptText(json);
                  const res = parseSceneScriptV2(json);
                  if (res.timeline) {
                    setScriptTimeline(res.timeline);
                    setMode('script');
                    localTRef.current = 0;
                    setScrubSec(0);
                    setPlaying(true);
                    setScriptFeedback({
                      kind: 'ok',
                      msg: `Loaded 4-scene demo (${res.timeline.totalDurationSec.toFixed(1)}s).`,
                    });
                  }
                }}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-medium"
              >
                Load 4-Scene Demo
              </button>
            </div>
            {scriptFeedback && (
              <span
                className={`text-[11px] font-medium ${
                  scriptFeedback.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                }`}
              >
                {scriptFeedback.msg}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Era Filter Bar (shared across Inspector & Sandbox asset picker) */}
      {advancedOpen && (mode === 'inspector' || mode === 'sandbox') && (mode === 'sandbox' ? showBuilder : !blastDemo) && (
        <div className="flex flex-wrap items-center gap-1 px-3 py-1.5 border-b border-slate-800 bg-slate-950/75 text-xs">
          <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">
            Era
          </span>
          {(['all', ...CATALOG_ERA_ORDER] as const).map((eraKey) => {
            const active = era === eraKey;
            const label = eraKey === 'all' ? 'All' : CATALOG_ERA_LABELS[eraKey];
            return (
              <button
                key={eraKey}
                type="button"
                onClick={() => setEra(eraKey)}
                className={`px-2.5 py-0.5 rounded border text-xs font-medium transition ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-slate-100'
                }`}
              >
                {label} <span className="opacity-65">{eraCounts[eraKey]}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Inspector Controls Strip */}
      {advancedOpen && mode === 'inspector' && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-slate-800 bg-slate-900/80 text-xs">
          <select
            value={styleId}
            onChange={(e) => setStyleId(e.target.value as DioramaStyleLayerId)}
            className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
            title="Style Layer / Skin"
          >
            {STYLE_IDS.map((id) => (
              <option key={id} value={id}>
                Skin: {DIORAMA_STYLE_LAYERS[id].label}
              </option>
            ))}
          </select>

          <select
            value={camoPreset}
            onChange={(e) => setCamoPreset(e.target.value as CamoPresetId)}
            className="bg-slate-950 border border-emerald-700/70 rounded px-2 py-1 text-emerald-200"
            title="Procedural Camo & Micro-Detail Texture"
          >
            {CAMO_PRESET_ORDER.map((id) => (
              <option key={id} value={id}>
                Camo: {CAMO_PRESETS[id].label}
              </option>
            ))}
          </select>

          <select
            value={blueCountry}
            onChange={(e) => setBlueCountry(e.target.value)}
            className="bg-slate-950 border border-sky-700/70 rounded px-2 py-1 text-sky-200"
            title="Country / Flag Livery"
          >
            {COUNTRY_FLAG_OPTIONS.map((c) => (
              <option key={c.key} value={c.key}>
                Flag: {c.label}
              </option>
            ))}
          </select>

          {!blastDemo && (
            <>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'all' | CatalogCategory)}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
              >
                <option value="all">All Domains ({eraPool.length})</option>
                {CATALOG_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATALOG_CATEGORY_LABELS[cat]} ({categoryCounts[cat]})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => stepAsset(-1)}
                className="px-2 py-1 rounded bg-slate-800 border border-slate-700 hover:bg-slate-700"
              >
                ‹ Prev
              </button>

              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100 max-w-[220px]"
              >
                {filteredAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => stepAsset(1)}
                className="px-2 py-1 rounded bg-slate-800 border border-slate-700 hover:bg-slate-700"
              >
                Next ›
              </button>

              <span className="text-slate-400">
                {activeIndex + 1} / {filteredAssets.length}
              </span>
            </>
          )}

          <input
            ref={glbInputRef}
            type="file"
            accept=".glb,.gltf"
            onChange={handleImportGlbFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 border border-emerald-400/70 text-white font-semibold"
            title="Preview any local Sketchfab CC BY .glb model with cel-ink shading"
          >
            Import .glb
          </button>
          {importedGlbName && (
            <button
              type="button"
              onClick={handleClearImportedGlb}
              className="px-2 py-1 rounded bg-slate-800 border border-emerald-500/40 text-emerald-200 hover:bg-slate-700"
              title="Clear imported .glb and return to catalog"
            >
              {importedGlbName} ×
            </button>
          )}
          {importedGlbError && (
            <span className="text-[11px] text-rose-300">{importedGlbError}</span>
          )}

          <label className="flex items-center gap-1.5 text-amber-200" title="Explode parts outward (0-100%)">
            <span>Explode</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(explodeAmt * 100)}
              onChange={(e) => setExplodeAmt(Number(e.target.value) / 100)}
              className="w-20 accent-amber-400"
            />
            <span className="font-mono w-8">{Math.round(explodeAmt * 100)}%</span>
          </label>

          <label className="flex items-center gap-1 ml-auto text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={monumentalAngle}
              onChange={(e) => setMonumentalAngle(e.target.checked)}
            />
            Low-Angle Tilt
          </label>
        </div>
      )}

      {/* Battle Sandbox Compact Builder Panel */}
      {advancedOpen && mode === 'sandbox' && showBuilder && (
        <div className="flex flex-col gap-2 px-3 py-2 border-b border-slate-800 bg-slate-900/90 text-xs">
          {/* Row 1: Terrain, Skin, Doctrines, Duration */}
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sandbox.terrain}
              onChange={(e) => {
                const nextTerrain = e.target.value as TerrainHeightKind;
                setSandbox((p) => ({ ...p, terrain: nextTerrain }));
                setLightingMood(defaultMoodForTerrain(nextTerrain));
              }}
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
              title="Terrain"
            >
              {TERRAIN_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  Terrain: {t.label}
                </option>
              ))}
            </select>

            <select
              value={lightingMood}
              onChange={(e) => setLightingMood(e.target.value as LightingMoodId)}
              className="bg-slate-950 border border-violet-700/70 rounded px-2 py-1 text-violet-200"
              title="Lighting Mood Preset"
            >
              {LIGHTING_MOOD_LIST.map((m) => (
                <option key={m.id} value={m.id}>
                  Mood: {m.label}
                </option>
              ))}
            </select>

            <select
              value={sandbox.styleLayer}
              onChange={(e) =>
                setSandbox((p) => ({ ...p, styleLayer: e.target.value as DioramaStyleLayerId }))
              }
              className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
              title="Style Layer / Skin"
            >
              {STYLE_IDS.map((id) => (
                <option key={id} value={id}>
                  Skin: {DIORAMA_STYLE_LAYERS[id].label}
                </option>
              ))}
            </select>

            <select
              value={camoPreset}
              onChange={(e) => setCamoPreset(e.target.value as CamoPresetId)}
              className="bg-slate-950 border border-emerald-700/70 rounded px-2 py-1 text-emerald-200"
              title="Procedural Camo & Micro-Detail Texture"
            >
              {CAMO_PRESET_ORDER.map((id) => (
                <option key={id} value={id}>
                  Camo: {CAMO_PRESETS[id].label}
                </option>
              ))}
            </select>

            <select
              value={sandbox.blueDoctrine}
              onChange={(e) =>
                setSandbox((p) => ({ ...p, blueDoctrine: e.target.value as CommanderDoctrine }))
              }
              className="bg-slate-950 border border-sky-700/70 rounded px-2 py-1 text-sky-200"
              title="Blue Doctrine"
            >
              {DOCTRINE_OPTIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  Blue: {d.label}
                </option>
              ))}
            </select>

            <select
              value={sandbox.redDoctrine}
              onChange={(e) =>
                setSandbox((p) => ({ ...p, redDoctrine: e.target.value as CommanderDoctrine }))
              }
              className="bg-slate-950 border border-red-700/70 rounded px-2 py-1 text-red-200"
              title="Red Doctrine"
            >
              {DOCTRINE_OPTIONS.map((d) => (
                <option key={d.id} value={d.id}>
                  Red: {d.label}
                </option>
              ))}
            </select>

            <select
              value={blueCountry}
              onChange={(e) => {
                const v = e.target.value;
                setBlueCountry(v);
                setSandbox((p) => ({ ...p, blueCountry: v }));
              }}
              className="bg-slate-950 border border-sky-700/70 rounded px-2 py-1 text-sky-200"
              title="Blue Country / Flag"
            >
              {COUNTRY_FLAG_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  Blue Flag: {c.label}
                </option>
              ))}
            </select>

            <select
              value={redCountry}
              onChange={(e) => {
                const v = e.target.value;
                setRedCountry(v);
                setSandbox((p) => ({ ...p, redCountry: v }));
              }}
              className="bg-slate-950 border border-red-700/70 rounded px-2 py-1 text-red-200"
              title="Red Country / Flag"
            >
              {COUNTRY_FLAG_OPTIONS.map((c) => (
                <option key={c.key} value={c.key}>
                  Red Flag: {c.label}
                </option>
              ))}
            </select>

            <label className="flex items-center gap-1.5 text-slate-300">
              <span>Dur</span>
              <input
                type="range"
                min={4}
                max={60}
                step={0.5}
                value={sandbox.durationSec}
                onChange={(e) =>
                  setSandbox((p) => ({ ...p, durationSec: parseFloat(e.target.value) }))
                }
                className="w-20 accent-amber-400"
              />
              <span className="font-mono w-8">{sandbox.durationSec.toFixed(1)}s</span>
            </label>

            <label className="flex items-center gap-1 ml-auto text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={monumentalAngle}
                onChange={(e) => setMonumentalAngle(e.target.checked)}
              />
              Low-Angle
            </label>

            <button
              type="button"
              onClick={() => setSandbox((p) => ({ ...p, items: [] }))}
              className="px-2 py-1 rounded bg-slate-800 border border-slate-700 hover:bg-red-900/60 hover:border-red-500/60 text-slate-200"
            >
              Clear
            </button>
          </div>

          {/* Row 2: Asset Placement Controls + Clickable (X, Z) Tactical Grid */}
          <div className="flex flex-wrap items-start gap-3">
            <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[260px]">
              <div className="inline-flex rounded border border-slate-700 overflow-hidden">
                {(
                  [
                    ['blue', 'Blue Unit', 'bg-sky-600'],
                    ['red', 'Red Unit', 'bg-red-600'],
                    ['prop', 'Obstacle', 'bg-amber-600'],
                  ] as const
                ).map(([t, label, activeBg]) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setPlaceTeam(t)}
                    className={`px-2 py-1 text-[11px] font-medium ${
                      placeTeam === t ? `${activeBg} text-white` : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'all' | CatalogCategory)}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
              >
                <option value="all">All Domains ({eraPool.length})</option>
                {CATALOG_CATEGORY_ORDER.map((cat) => (
                  <option key={cat} value={cat}>
                    {CATALOG_CATEGORY_LABELS[cat]} ({categoryCounts[cat]})
                  </option>
                ))}
              </select>

              <select
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100 max-w-[200px]"
              >
                {filteredAssets.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.label}
                  </option>
                ))}
              </select>

              <div className="flex items-center gap-1.5 text-[11px] text-slate-300">
                <span>X:{placeX.toFixed(1)}</span>
                <input
                  type="range"
                  min={-10}
                  max={10}
                  step={0.5}
                  value={placeX}
                  onChange={(e) => setPlaceX(parseFloat(e.target.value))}
                  className="w-16 accent-cyan-400"
                />
                <span>Z:{placeZ.toFixed(1)}</span>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={0.5}
                  value={placeZ}
                  onChange={(e) => setPlaceZ(parseFloat(e.target.value))}
                  className="w-16 accent-cyan-400"
                />
                <button
                  type="button"
                  onClick={() => placeAssetAt(placeX, placeZ)}
                  className="px-2 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
                >
                  + Place
                </button>
              </div>

              {/* Placed item chips (click × to remove) */}
              <div className="flex flex-wrap gap-1 w-full max-h-[46px] overflow-y-auto pt-0.5">
                {sandbox.items.length === 0 && (
                  <span className="text-[11px] text-slate-500">
                    Click any grid slot or &ldquo;+ Place&rdquo; to deploy units &amp; obstacles.
                  </span>
                )}
                {sandbox.items.map((it) => (
                  <span
                    key={it.id}
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] border ${
                      it.team === 'blue'
                        ? 'bg-sky-950/70 border-sky-600/60 text-sky-200'
                        : it.team === 'red'
                          ? 'bg-red-950/70 border-red-600/60 text-red-200'
                          : 'bg-amber-950/70 border-amber-600/60 text-amber-200'
                    }`}
                  >
                    {getCatalogLabel(it.catalogId)} ({it.x},{it.z})
                    <button
                      type="button"
                      onClick={() => removeSandboxItem(it.id)}
                      className="opacity-75 hover:opacity-100 font-bold ml-0.5"
                      title="Remove"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Mini Clickable (X, Z) Placement Grid */}
            <div className="flex flex-col gap-0.5 shrink-0">
              <div className="text-[9px] uppercase tracking-wider text-slate-500">
                Click Grid to Place ({placeTeam})
              </div>
              <div className="grid grid-cols-9 gap-0.5 p-1 rounded bg-slate-950 border border-slate-800">
                {GRID_ZS.map((gz) =>
                  GRID_XS.map((gx) => {
                    const occupant = sandbox.items.find(
                      (it) => Math.abs(it.x - gx) <= 1.25 && Math.abs(it.z - gz) <= 1.45,
                    );
                    const cellColor = occupant
                      ? occupant.team === 'blue'
                        ? 'bg-sky-500 border-sky-300'
                        : occupant.team === 'red'
                          ? 'bg-red-500 border-red-300'
                          : 'bg-amber-500 border-amber-300'
                      : 'bg-slate-800/70 border-slate-700/60 hover:bg-slate-700';
                    return (
                      <button
                        key={`${gx}_${gz}`}
                        type="button"
                        onClick={() => {
                          setPlaceX(gx);
                          setPlaceZ(gz);
                          placeAssetAt(gx, gz);
                        }}
                        title={`Place at X=${gx}, Z=${gz}`}
                        className={`w-4 h-3.5 rounded-[2px] border transition ${cellColor}`}
                      />
                    );
                  }),
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Stage: 9:16 3D Viewport (60% desktop / 62vh mobile) + Command Console Side Panel (40% desktop) */}
      <div
        className={
          mode === 'command'
            ? 'grid grid-cols-1 lg:grid-cols-[3fr_2fr] lg:flex-1 lg:min-h-0 lg:overflow-hidden'
            : 'flex flex-1 min-h-0 flex-col overflow-hidden'
        }
      >
        {/* Viewport Column */}
        <div
          className={`flex flex-col min-w-0 bg-[#060d14] ${
            mode === 'command'
              ? 'lg:h-full lg:min-h-0 overflow-hidden'
              : 'flex-1 min-h-0 overflow-hidden'
          }`}
        >
          <div
            className={`relative w-full overflow-hidden flex items-center justify-center ${
              mode === 'command'
                ? 'min-h-[480px] h-[62vh] shrink-0 lg:min-h-0 lg:h-[78vh] lg:flex-1 p-2 lg:p-3'
                : 'flex-1 min-h-[260px]'
            }`}
          >
            <div
              className={
                mode === 'command'
                  ? 'relative h-full lg:h-[78vh] max-h-full max-w-full aspect-[9/16] overflow-hidden rounded border border-slate-700/80 bg-black'
                  : 'relative w-full h-full overflow-hidden'
              }
            >
              <div
                ref={mountRef}
                className="w-full h-full"
                style={
                  mode === 'command' && tacOverlay.isFlir
                    ? { filter: 'grayscale(1) contrast(1.48) brightness(1.06)' }
                    : undefined
                }
              />
              {mode === 'command' && <TacCutsceneOverlay snapshot={tacOverlay} />}
            </div>

            {/* Legacy Sandbox HUD (only in Advanced / Sandbox mode) */}
            {advancedOpen && mode === 'sandbox' && (
              <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-sky-500/60 text-[10px] font-bold font-mono text-sky-300">
                  BLUE {hudStats.blueAlive}/{hudStats.blueTotal}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[10px] font-bold text-slate-400">
                  VS
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-rose-500/60 text-[10px] font-bold font-mono text-rose-300">
                  RED {hudStats.redAlive}/{hudStats.redTotal}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-amber-500/50 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  {hudStats.phase.replace(/_/g, ' ')}
                </span>
                <span className="px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-500/50 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                  CAM · {activeShotLabel}
                </span>
                {hitStopUi && (
                  <span className="px-2 py-0.5 rounded bg-orange-600/90 border border-amber-300 text-[10px] font-bold uppercase tracking-wider text-white">
                    HIT-STOP
                  </span>
                )}
              </div>
            )}

            {/* Legacy SceneScriptV2 Live HUD + Caption Overlay (only in Advanced / Script mode) */}
            {advancedOpen && mode === 'script' && scriptTimeline && (
              <>
                <div className="pointer-events-none absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-fuchsia-950/90 border border-fuchsia-400/60 text-[10px] font-bold font-mono text-fuchsia-200">
                    SCENE {scriptHud.sceneIdx + 1}/{scriptHud.totalScenes || scriptTimeline.scenes.length}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700 text-[10px] font-mono text-slate-200">
                    {scriptHud.sceneId}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-950/85 border border-cyan-500/50 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                    {scriptHud.camMode} · FOV {Math.round(scriptHud.fov)}
                  </span>
                </div>
                {scriptHud.voText && (
                  <div
                    className={`pointer-events-none absolute inset-x-4 flex justify-center ${
                      scriptHud.captionPos === 'top'
                        ? 'top-12'
                        : scriptHud.captionPos === 'center'
                          ? 'top-1/2 -translate-y-1/2'
                          : 'bottom-6'
                    }`}
                  >
                    <span className="max-w-md rounded bg-black/75 border border-white/15 px-3 py-1 text-center text-xs font-semibold text-white">
                      {scriptHud.voText}
                    </span>
                  </div>
                )}
                {scriptHud.flashAlpha > 0.01 && (
                  <div
                    className="pointer-events-none absolute inset-0 bg-amber-100"
                    style={{ opacity: Math.min(0.6, scriptHud.flashAlpha) }}
                  />
                )}
              </>
            )}

            {/* Deterministic Impact Flash Overlay (Sandbox) */}
            {advancedOpen && mode === 'sandbox' && flashAlphaUi > 0.01 && (
              <div
                className="pointer-events-none absolute inset-0 bg-amber-100"
                style={{ opacity: Math.min(0.6, flashAlphaUi) }}
              />
            )}

            {/* YouTube Shorts Safe Zone Overlay (only in Advanced mode) */}
            {advancedOpen && showSafeZone && (
              <div className="pointer-events-none absolute inset-0 z-20">
                <div className="absolute inset-x-0 top-0 h-[10%] border-b border-dashed border-rose-400/75 bg-rose-500/10 flex items-end justify-center pb-0.5">
                  <span className="font-mono text-[9px] font-semibold text-rose-300/90">
                    YT TOP HUD (10%)
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-[22%] border-t border-dashed border-rose-400/75 bg-rose-500/10 flex items-start justify-center pt-1">
                  <span className="font-mono text-[9px] font-semibold text-rose-300/90">
                    YT CAPTIONS &amp; TITLE (22%)
                  </span>
                </div>
                <div className="absolute top-[10%] right-0 bottom-[22%] w-[14%] border-l border-dashed border-rose-400/75 bg-rose-500/10 flex items-center justify-center">
                  <span className="-rotate-90 font-mono text-[9px] font-semibold whitespace-nowrap text-rose-300/90">
                    LIKE / SHARE (14%)
                  </span>
                </div>
                <div className="absolute top-[10%] right-[14%] bottom-[22%] left-0 border border-dashed border-cyan-300/55">
                  <span className="absolute bottom-1 left-1.5 font-mono text-[9px] text-cyan-200/80">
                    CLEAR ACTION ZONE
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Command Console Timeline Bar (Play/Pause + 0..durationSec scrubber, NO 12s cap) */}
          {mode === 'command' && (
            <div className="flex items-center gap-3 px-3 py-2 border-t border-slate-800 bg-slate-950 text-xs shrink-0">
              <button
                type="button"
                onClick={() => setPlaying((p) => !p)}
                className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold shrink-0"
              >
                {playing ? 'Pause' : 'Play'}
              </button>
              <input
                type="range"
                min={0}
                max={compiledTac.durationSec}
                step={0.05}
                value={Math.min(compiledTac.durationSec, scrubSec)}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  setPlaying(false);
                  localTRef.current = val;
                  setScrubSec(val);
                }}
                aria-label="Command Console timeline scrubber"
                className="flex-1 accent-cyan-400 cursor-pointer"
              />
              <span className="w-24 text-right font-mono text-slate-300 tabular-nums shrink-0">
                {scrubSec.toFixed(1)}s / {compiledTac.durationSec.toFixed(1)}s
              </span>
            </div>
          )}

          {/* Legacy Bottom Camera Cut Director + Timeline (Sandbox / SceneScript / Blast Demo) */}
          {advancedOpen && (mode === 'sandbox' || mode === 'script' || blastDemo) && (
            <div className="flex flex-col gap-1.5 px-3 py-2 border-t border-slate-800 bg-slate-950 text-xs">
              {mode === 'sandbox' && (
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-1">
                    Shot
                  </span>
                  {CAMERA_PRESET_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCameraPreset(opt.id)}
                      className={`px-2 py-0.5 rounded border text-[11px] font-medium transition ${
                        cameraPreset === opt.id
                          ? 'bg-amber-500/25 text-amber-200 border-amber-400/70'
                          : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPlaying((p) => !p)}
                  className="px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white font-semibold"
                >
                  {playing ? 'Pause' : 'Play'}
                </button>

                <div className="relative flex-1 flex items-center">
                  {mode === 'sandbox' && (
                    <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-2.5 rounded overflow-hidden flex opacity-80">
                      {sandboxPlan.shots.map((s) => {
                        const widthPct =
                          ((s.endSec - s.startSec) / Math.max(0.1, activeDuration)) * 100;
                        return (
                          <div
                            key={s.id}
                            title={`${s.label} (${s.startSec}s–${s.endSec}s)`}
                            style={{ width: `${widthPct}%` }}
                            className={`h-full border-r border-slate-950/80 ${beatColors[s.id] ?? 'bg-slate-700'}`}
                          />
                        );
                      })}
                    </div>
                  )}
                  {mode === 'script' && scriptTimeline && (
                    <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 h-2.5 rounded overflow-hidden flex opacity-85">
                      {scriptTimeline.scenes.map((s, idx) => {
                        const widthPct =
                          (s.durationSec / Math.max(0.1, activeDuration)) * 100;
                        const palette = [
                          'bg-fuchsia-500/55',
                          'bg-cyan-500/55',
                          'bg-amber-500/55',
                          'bg-emerald-500/55',
                        ];
                        return (
                          <div
                            key={s.id}
                            title={`${s.id} (${s.startSec.toFixed(1)}s–${s.endSec.toFixed(1)}s)`}
                            style={{ width: `${widthPct}%` }}
                            className={`h-full border-r border-slate-950/80 ${palette[idx % palette.length]}`}
                          />
                        );
                      })}
                    </div>
                  )}
                  <input
                    type="range"
                    min={0}
                    max={activeDuration}
                    step={0.05}
                    value={Math.min(activeDuration, scrubSec)}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setPlaying(false);
                      localTRef.current = val;
                      setScrubSec(val);
                    }}
                    className="relative z-10 w-full accent-cyan-400 bg-transparent"
                  />
                </div>

                <span className="w-20 text-right font-mono text-slate-300">
                  {scrubSec.toFixed(1)}s / {activeDuration.toFixed(1)}s
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Minimal Command Console Side Panel (40% desktop, scrollable below on mobile) */}
        {mode === 'command' && (
          <div className="flex flex-col gap-2.5 w-full lg:h-full lg:min-h-0 border-t lg:border-t-0 lg:border-l border-slate-800 bg-slate-950/95 p-3 lg:overflow-y-auto">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <span className="text-xs font-semibold tracking-wide text-slate-200">
                Command Console
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileScriptOpen((v) => !v)}
                  className="lg:hidden px-2.5 py-1 rounded text-xs font-semibold border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                >
                  {mobileScriptOpen ? 'Hide Script' : 'Edit Script'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const json = buildTacSfxCuesJson(compiledTac);
                    const done = (ok: boolean) => {
                      setSfxCopyStatus(ok ? 'copied' : 'error');
                      window.setTimeout(() => setSfxCopyStatus('idle'), 1800);
                    };
                    if (navigator.clipboard?.writeText) {
                      navigator.clipboard.writeText(json).then(
                        () => done(true),
                        () => {
                          try {
                            const ta = document.createElement('textarea');
                            ta.value = json;
                            ta.style.position = 'fixed';
                            ta.style.opacity = '0';
                            document.body.appendChild(ta);
                            ta.select();
                            const ok = document.execCommand('copy');
                            document.body.removeChild(ta);
                            done(ok);
                          } catch {
                            done(false);
                          }
                        },
                      );
                    } else {
                      try {
                        const ta = document.createElement('textarea');
                        ta.value = json;
                        ta.style.position = 'fixed';
                        ta.style.opacity = '0';
                        document.body.appendChild(ta);
                        ta.select();
                        const ok = document.execCommand('copy');
                        document.body.removeChild(ta);
                        done(ok);
                      } catch {
                        done(false);
                      }
                    }
                  }}
                  title="Copy timestamped SFX cues JSON (fire, impact, explode, crash)"
                  className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                    sfxCopyStatus === 'copied'
                      ? 'bg-emerald-700/80 text-emerald-100 border-emerald-400'
                      : sfxCopyStatus === 'error'
                        ? 'bg-rose-900/80 text-rose-100 border-rose-500'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {sfxCopyStatus === 'copied'
                    ? 'Copied!'
                    : sfxCopyStatus === 'error'
                      ? 'Copy Failed'
                      : 'Copy SFX Cues'}
                </button>
                <button
                  type="button"
                  onClick={exportState.active ? () => exportCancelRef.current?.() : handleDirectExportMp4}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border transition ${
                    exportState.active
                      ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                  }`}
                >
                  {exportState.active ? `Cancel (${exportState.pct}%)` : 'Export MP4'}
                </button>
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border transition ${
                    advancedOpen
                      ? 'bg-cyan-700 text-white border-cyan-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  Advanced
                </button>
              </div>
            </div>

            {exportState.status && (
              <div className="text-[11px] font-mono text-emerald-300 shrink-0">
                {exportState.status}
              </div>
            )}

            {/* 6 One-Tap Hero Preset Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-1.5 shrink-0">
              {TAC_HERO_PRESETS.map((preset) => {
                const isActive = activeTacPresetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleLoadTacPreset(preset.id)}
                    className={`px-2 py-1.5 rounded text-[11px] font-semibold border transition text-center truncate ${
                      isActive
                        ? 'bg-cyan-600/30 text-cyan-100 border-cyan-400/80'
                        : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <textarea
              value={tacText}
              onChange={(e) => {
                setTacText(e.target.value);
                setActiveTacPresetId(null);
              }}
              rows={13}
              spellCheck={false}
              aria-label="TAC-DSL Command Script"
              className={`${
                mobileScriptOpen ? 'block' : 'hidden lg:block'
              } w-full lg:flex-1 min-h-[200px] max-h-[42vh] lg:max-h-none overflow-y-auto rounded border border-slate-700 bg-black/80 p-2.5 font-mono text-[11px] leading-relaxed text-slate-100 outline-none focus:border-cyan-400 resize-y`}
            />

            <button
              type="button"
              onClick={handleCompileAndRunTac}
              className="w-full py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold transition shrink-0"
            >
              Compile &amp; Run
            </button>

            {(compiledTac.errors.length > 0 || compiledTac.warnings.length > 0) && (
              <div className="flex flex-col gap-1 max-h-28 overflow-y-auto rounded border border-slate-800 bg-black/60 p-2 text-[11px] font-mono">
                {compiledTac.errors.map((err, idx) => (
                  <div key={`err_${idx}`} className="text-rose-300">
                    ERR L{err.line}: {err.message}
                  </div>
                ))}
                {compiledTac.warnings.map((warn, idx) => (
                  <div key={`warn_${idx}`} className="text-amber-300">
                    WARN L{warn.line}: {warn.message}
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-col gap-1 rounded border border-slate-800 bg-black/50 p-2 text-[11px] font-mono">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">
                Derived Impacts ({compiledTac.derivedImpacts.length})
              </div>
              {compiledTac.derivedImpacts.length === 0 ? (
                <div className="text-slate-500">No FIRE orders in script.</div>
              ) : (
                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                  {compiledTac.derivedImpacts.map((imp) => (
                    <button
                      key={imp.id}
                      type="button"
                      onClick={() => {
                        setPlaying(false);
                        localTRef.current = imp.tFire;
                        setScrubSec(imp.tFire);
                      }}
                      className="flex items-center justify-between gap-2 text-left rounded px-1.5 py-0.5 hover:bg-slate-800/80 text-slate-200"
                    >
                      <span className="text-cyan-300 font-semibold">
                        {imp.attackerId} -&gt; {imp.targetId}
                      </span>
                      <span className="text-amber-200 tabular-nums">
                        {imp.tFire.toFixed(2)}s -&gt; {imp.tImpact.toFixed(2)}s
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {imp.distance.toFixed(1)}m
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default StageLabPanel;
