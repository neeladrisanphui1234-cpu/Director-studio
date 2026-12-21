import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  type GlbAssetCategory,
  type GradientSkyDomeHandle,
  type RealWorldSizeSpec,
  type SizeMeasureAxis,
  applyRealWorldScaleToObject,
  clearAssetSizeCalibration,
  createGradientSkyDome,
  disposeGlbGroup,
  finalizeActorScaleAndBounds,
  inferGlbCategory,
  loadHeroGlbFromFile,
  loadModelsManifestFromServer,
  measureObjectBoundsM,
  registerRuntimeGlb,
  resolveRealWorldSizeSpec,
  setAssetSizeCalibration,
  setRuntimeYawOffset,
} from '../sim/glbHeroLoader';
import type { AutoRigMap } from '../sim/autoRig';
import {
  type GithubSyncConfig,
  type GlbManifestEntry,
  MAX_GLB_UPLOAD_BYTES,
  listGlbsFromIndexedDb,
  loadGithubSyncConfig,
  sanitizeGlbFilename,
  saveGithubSyncConfig,
  saveGlbToIndexedDb,
  uploadGlbBatchToGithub,
  upsertLocalModelsManifestEntry,
} from '../sim/glbUploadStore';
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
  TAC_PLAYBOOK_TEMPLATES,
  buildTacSfxCuesJson,
  compileTacDsl,
} from '../sim/tacDslCompiler';
import {
  AUTO_DIRECTOR_HEROES,
  AUTO_DIRECTOR_TERRAINS,
  AUTO_DIRECTOR_THREATS,
  type AutoDirectorDuration,
  type SavedTacScript,
  clearGlbProbeCache,
  createSavedScript,
  downloadTacAudioCuesBundle,
  duplicateSavedScript,
  generateAutoDirectorScript,
  loadSavedTacScripts,
  persistSavedTacScripts,
  runAsyncGlbProbeForTimeline,
  runSyncPreFlightChecks,
} from '../sim/tacDirectorTools';
import {
  type TacConsoleRunnerHandle,
  createTacConsoleRunner,
} from '../sim/tacConsoleRunner';
import {
  type SelfTestReport,
  runHeadlessSelfTest,
} from '../sim/tacSelfTest';
import {
  EMPTY_TAC_OVERLAY,
  type ProjectedTacCallout,
  type ProjectedTacLockOn,
  type ProjectedTacMapMarker,
  TacCutsceneOverlay,
  type TacOverlaySnapshot,
  drawTacOverlaysToCanvas,
  getFilterCssForMode,
  getFlirFilterForMood,
} from './TacCutsceneOverlay';
import { BaseLayoutTab } from './BaseLayoutTab';

const _tacProjVec = new THREE.Vector3();

function projectTacOverlaySnapshot(
  frame: EvaluatedTacFrame,
  camera: THREE.PerspectiveCamera,
): { snapshot: TacOverlaySnapshot; sig: string } {
  const isFlir = frame.camera.preset === 'FLIR';
  const flirGun = frame.camera.gun ?? '105MM';
  const filterMode = frame.activeFilter?.mode ?? null;
  const filterCss = filterMode
    ? getFilterCssForMode(filterMode, frame.mood)
    : isFlir
      ? getFlirFilterForMood(frame.mood)
      : '';
  const flirFilter = filterCss;
  const hudAlt = Math.max(0, frame.camera.pos.y);
  const hudRng = Math.hypot(
    frame.camera.pos.x - frame.camera.target.x,
    frame.camera.pos.y - frame.camera.target.y,
    frame.camera.pos.z - frame.camera.target.z,
  );
  const isMapZoom = frame.camera.preset === 'MAP_ZOOM';
  const mapMarkers: ProjectedTacMapMarker[] = [];
  if (isMapZoom) {
    const pulse = (frame.t * 1.4) % 1;
    for (let i = 0; i < frame.unitList.length; i++) {
      const u = frame.unitList[i];
      if (!u.visible || !u.alive) continue;
      _tacProjVec.set(u.pos.x, u.pos.y, u.pos.z).project(camera);
      if (_tacProjVec.z > 1) continue;
      const xPct = (_tacProjVec.x * 0.5 + 0.5) * 100;
      const yPct = (-_tacProjVec.y * 0.5 + 0.5) * 100;
      if (xPct < -5 || xPct > 105 || yPct < -5 || yPct > 105) continue;
      mapMarkers.push({
        id: u.id,
        team: u.team,
        xPct: Math.max(4, Math.min(96, xPct)),
        yPct: Math.max(6, Math.min(94, yPct)),
        pulse,
      });
    }
  }
  const xrayActive = Boolean(frame.activeXray);
  const radar = frame.activeRadar;
  const lensSmear = frame.activeLensSmear;
  const voxMap = frame.activeVoxMap;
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
      size: co.size ?? 'md',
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
  const voxMapSig = voxMap
    ? `${voxMap.id}:${Math.round(voxMap.age * 15)}:${Math.round(voxMap.opacity * 20)}`
    : '';
  const coSig = callouts
    .map((c) => `${c.id}:${c.size ?? 'md'}:${Math.round(c.xPct)}:${Math.round(c.yPct)}:${Math.round(c.opacity * 20)}`)
    .join('|');
  const lkSig = locks
    .map((l) => `${l.id}:${Math.round(l.xPct)}:${Math.round(l.yPct)}:${Math.round(l.opacity * 20)}`)
    .join('|');
  const mkSig = mapMarkers
    .map((m) => `${m.id}:${Math.round(m.xPct)}:${Math.round(m.yPct)}:${Math.round(m.pulse * 12)}`)
    .join('|');
  const hudStat = frame.activeHudStat;
  const hsSig = hudStat
    ? `${hudStat.id}:${Math.round(hudStat.displayValue)}`
    : '';
  const sig = `${isFlir ? 1 : 0}|${flirGun}|${filterMode ?? ''}|${filterCss}|${Math.round(hudAlt)}|${Math.round(hudRng)}|${isMapZoom ? 1 : 0}|${xrayActive ? 1 : 0}|${hsSig}|${radarSig}|${smearSig}|${voxMapSig}|${coSig}|${lkSig}|${mkSig}`;

  return {
    snapshot: {
      isFlir,
      flirGun,
      flirFilter,
      filterMode,
      filterCss,
      hudAlt,
      hudRng,
      isMapZoom,
      mapMarkers,
      xrayActive,
      hudStat,
      radar,
      lensSmear,
      voxMap,
      callouts,
      locks,
    },
    sig,
  };
}

function frameInspectorCamera(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  obj: THREE.Object3D,
  elevRad: number,
): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const sphere = new THREE.Sphere();
  box.getBoundingSphere(sphere);
  const radius = Math.max(0.4, sphere.radius);
  camera.fov = 42;
  camera.updateProjectionMatrix();
  // Frame normalized bounding sphere cleanly at radius * 2.8
  const dist = Math.max(1.2, radius * 2.8);
  camera.position.set(
    sphere.center.x + Math.cos(0.65) * dist,
    sphere.center.y + Math.sin(elevRad) * dist,
    sphere.center.z + Math.sin(0.65) * dist,
  );
  controls.target.copy(sphere.center);
  controls.update();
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

type LabMode = 'command' | 'layout' | 'inspector' | 'sandbox' | 'script';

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
  const [localSafeZone, setLocalSafeZone] = useState<boolean>(Boolean(externalSafeZone));
  useEffect(() => {
    if (externalSafeZone !== undefined) setLocalSafeZone(Boolean(externalSafeZone));
  }, [externalSafeZone]);
  const showSafeZone = localSafeZone;

  const [mode, setMode] = useState<LabMode>('command');
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [activeTacPresetId, setActiveTacPresetId] = useState<string | null>(DEFAULT_TAC_PRESET_ID);
  const [tacText, setTacText] = useState<string>(STARTER_TAC_SCRIPT);
  const [compiledTac, setCompiledTac] = useState<CompiledTacTimeline>(() =>
    compileTacDsl(STARTER_TAC_SCRIPT),
  );
  const [tacOverlay, setTacOverlay] = useState<TacOverlaySnapshot>(EMPTY_TAC_OVERLAY);
  const [sfxCopyStatus, setSfxCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
  const [cueBundleStatus, setCueBundleStatus] = useState<string>('');
  const [mobileScriptOpen, setMobileScriptOpen] = useState(false);

  // 1) Saved Scripts library (localStorage)
  const [savedScripts, setSavedScripts] = useState<SavedTacScript[]>(() =>
    loadSavedTacScripts(),
  );
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [scriptNameDraft, setScriptNameDraft] = useState<string>('');
  const [renamingSaved, setRenamingSaved] = useState<boolean>(false);
  const [savedOpen, setSavedOpen] = useState<boolean>(false);

  // 2) Shot List Auto-Director
  const [autoDirOpen, setAutoDirOpen] = useState<boolean>(false);
  const [autoHeroId, setAutoHeroId] = useState<string>(AUTO_DIRECTOR_HEROES[0].id);
  const [autoThreatId, setAutoThreatId] = useState<string>(AUTO_DIRECTOR_THREATS[0].id);
  const [autoTerrain, setAutoTerrain] = useState<(typeof AUTO_DIRECTOR_TERRAINS)[number]['id']>('desert_dunes');
  const [autoDuration, setAutoDuration] = useState<AutoDirectorDuration>(38);

  // 3) Pre-Flight Check state (with live async GLB probe)
  const [preFlightOpen, setPreFlightOpen] = useState<boolean>(false);
  const [glbProbeTick, setGlbProbeTick] = useState<number>(0);
  const [glbStatuses, setGlbStatuses] = useState<
    Map<string, 'ok' | 'fallback' | 'missing' | 'procedural'>
  >(() => new Map());
  const [glbProbing, setGlbProbing] = useState<boolean>(false);

  // 4) 1-tap Headless 16s Self-Test state
  const [selfTestRunning, setSelfTestRunning] = useState<boolean>(false);
  const [selfTestReport, setSelfTestReport] = useState<SelfTestReport | null>(null);
  const [selfTestOpen, setSelfTestOpen] = useState<boolean>(false);
  const [selfTestCopied, setSelfTestCopied] = useState<boolean>(false);

  const copySelfTestSummary = useCallback(async (text: string) => {
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined') {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setSelfTestCopied(true);
      window.setTimeout(() => setSelfTestCopied(false), 2400);
    }
  }, []);

  const handleRunSelfTest = useCallback(async () => {
    if (selfTestRunning) return;
    setSelfTestRunning(true);
    setSelfTestCopied(false);
    try {
      const report = await runHeadlessSelfTest();
      setSelfTestReport(report);
      setSelfTestOpen(true);
      void copySelfTestSummary(report.summaryText);
    } finally {
      setSelfTestRunning(false);
    }
  }, [copySelfTestSummary, selfTestRunning]);

  useEffect(() => {
    persistSavedTacScripts(savedScripts);
  }, [savedScripts]);

  useEffect(() => {
    let cancelled = false;
    setGlbProbing(true);
    runAsyncGlbProbeForTimeline(compiledTac).then((map) => {
      if (cancelled) return;
      setGlbStatuses(map);
      setGlbProbing(false);
    });
    return () => {
      cancelled = true;
    };
  }, [compiledTac, glbProbeTick]);

  const preFlightReport = useMemo(
    () => runSyncPreFlightChecks(compiledTac, glbStatuses),
    [compiledTac, glbStatuses],
  );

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
  const [exportQuality, setExportQuality] = useState<'720p30' | '1080p60'>('1080p60');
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
  const [glbQueue, setGlbQueue] = useState<
    Array<{
      id: string;
      originalName: string;
      fileName: string;
      sizeBytes: number;
      bytes: ArrayBuffer;
      category: GlbAssetCategory;
      heightM: number;
      lengthM: number;
      widthM: number;
      targetSize: string;
      axis: SizeMeasureAxis;
      yawOffsetRad: number;
      autoRigParts: string[];
      clipCount: number;
      uploadState: 'ready' | 'uploading' | 'synced' | 'error';
      uploadError?: string;
    }>
  >([]);
  const [inspectorBoundsM, setInspectorBoundsM] = useState<{
    heightM: number;
    lengthM: number;
    widthM: number;
  }>({ heightM: 0, lengthM: 0, widthM: 0 });
  const [calTargetInput, setCalTargetInput] = useState<string>('');
  const [calAxis, setCalAxis] = useState<SizeMeasureAxis>('length');
  const [calSource, setCalSource] = useState<'calibration' | 'table' | 'category'>('category');
  const [githubCfg, setGithubCfg] = useState<GithubSyncConfig>(() => loadGithubSyncConfig());
  const [githubPanelOpen, setGithubPanelOpen] = useState<boolean>(false);
  const [githubStatus, setGithubStatus] = useState<{
    kind: 'idle' | 'busy' | 'ok' | 'err';
    text: string;
  }>({ kind: 'idle', text: '' });
  const [explodeAmt, setExplodeAmt] = useState<number>(0);
  const [lightingMood, setLightingMood] = useState<LightingMoodId>('daylight_desert');
  const glbInputRef = useRef<HTMLInputElement | null>(null);
  const glbGroupMapRef = useRef<Map<string, THREE.Group>>(new Map());
  const inspectorFrontArrowRef = useRef<THREE.Group | null>(null);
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
    if (inspectorFrontArrowRef.current) {
      cur.scene.remove(inspectorFrontArrowRef.current);
      inspectorFrontArrowRef.current.traverse((obj) => {
        const mesh = obj as { geometry?: THREE.BufferGeometry; material?: THREE.Material | THREE.Material[] };
        mesh.geometry?.dispose?.();
        if (mesh.material) {
          const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of list) {
            const sprMat = mat as THREE.SpriteMaterial;
            if (sprMat.map) sprMat.map.dispose();
            mat.dispose();
          }
        }
      });
      inspectorFrontArrowRef.current = null;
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
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = LIGHTING_MOOD_PRESETS.daylight_desert.exposure;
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
      760,
    );
    scene.add(skyDome.mesh);

    const camera = new THREE.PerspectiveCamera(
      42,
      (container.clientWidth || 640) / Math.max(1, container.clientHeight || 480),
      0.1,
      1400,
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
    configureShadowKeyLight(sun, 32, 2048);
    scene.add(sun);
    scene.add(sun.target);
    const fill = new THREE.DirectionalLight(0xa3c9e8, 0.55);
    fill.position.set(-10, 6, 9);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(initMood.rimHex, initMood.rimIntensity);
    rim.position.set(initMood.rimPos[0], initMood.rimPos[1], initMood.rimPos[2]);
    scene.add(rim);

    // Doubled ±400m arena ground (800m × 800m) for jets and long-range SAM duels
    const groundGeo = new THREE.PlaneGeometry(800, 800);
    const groundMat = new THREE.MeshStandardMaterial({
      color: initMood.groundTintHex,
      map: createProceduralGroundTexture('desert', 20),
      roughness: 0.92,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(80, 40, 0x3b4858, 0x1f2733);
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
        if (st.mode === 'command') {
          const nextT = localTRef.current + dt;
          if (nextT >= st.durationSec) {
            localTRef.current = st.durationSec;
            setScrubSec(st.durationSec);
            setPlaying(false);
          } else {
            localTRef.current = nextT;
          }
        } else {
          localTRef.current = (localTRef.current + dt) % st.durationSec;
        }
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
        cur.renderer.toneMappingExposure = LIGHTING_MOOD_PRESETS[tf.mood].exposure;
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
          const assetUd = cur.activeAsset.group.userData as {
            mixer?: THREE.AnimationMixer;
            idle?: (t: number, dt?: number) => void;
          };
          if (assetUd.mixer) {
            assetUd.mixer.update(dt);
          } else if (assetUd.idle) {
            assetUd.idle(localT, dt);
          }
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
    cur.renderer.toneMappingExposure = mood.exposure;
    cur.scene.background = new THREE.Color(mood.skyHorizonHex);
    // Disable fog completely inside Asset Inspector; soften density for expanded ±400m arena elsewhere
    cur.scene.fog =
      mode === 'inspector'
        ? null
        : new THREE.FogExp2(mood.skyHorizonHex, mood.fogDensity * 0.5);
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

  // Hydrate models_manifest.json calibrations + previously uploaded local .glb files from IndexedDB
  useEffect(() => {
    let active = true;
    void loadModelsManifestFromServer();
    void listGlbsFromIndexedDb()
      .then((records) => {
        if (!active) return;
        for (const rec of records) {
          registerRuntimeGlb(rec.fileName, rec.bytes);
        }
      })
      .catch(() => {
        // IndexedDB may be unavailable in restricted frames
      });
    return () => {
      active = false;
    };
  }, []);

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

    // Inspector mode: disable fog completely so models never wash out
    cur.scene.fog = null;

    // Helper: create a crisp floor FRONT (+X) orientation arrow inside Asset Inspector
    const mountInspectorFrontArrow = (targetLenM: number) => {
      const grp = new THREE.Group();
      grp.name = 'inspector_front_arrow';
      const arrowLen = Math.max(2.6, Math.min(18, targetLenM * 0.72 + 1.2));
      const arrow = new THREE.ArrowHelper(
        new THREE.Vector3(1, 0, 0),
        new THREE.Vector3(0, 0.06, 0),
        arrowLen,
        0x10b981,
        Math.min(1.4, arrowLen * 0.24),
        Math.min(0.85, arrowLen * 0.14),
      );
      grp.add(arrow);

      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 64;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
        ctx.fillRect(4, 8, 248, 48);
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 4;
        ctx.strokeRect(4, 8, 248, 48);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('FRONT (+X)', 128, 33);
      }
      const tex = new THREE.CanvasTexture(canvas);
      const sprMat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const label = new THREE.Sprite(sprMat);
      label.position.set(arrowLen + 1.15, 0.35, 0);
      label.scale.set(Math.max(1.8, arrowLen * 0.36), Math.max(0.45, arrowLen * 0.09), 1);
      label.renderOrder = 10;
      grp.add(label);

      cur.scene.add(grp);
      inspectorFrontArrowRef.current = grp;
    };

    // Inspector mode: imported local .glb override OR single catalog asset
    const activeQueuedGroup = importedGlbName ? glbGroupMapRef.current.get(importedGlbName) : null;
    if (importedGlbName && activeQueuedGroup) {
      const glbGroup = activeQueuedGroup;
      glbGroup.position.set(0, 0, 0);
      const glbRecal = glbGroup.userData?.recalibrate as
        | ((spec?: RealWorldSizeSpec) => void)
        | undefined;
      if (glbRecal) glbRecal();
      cur.scene.add(glbGroup);
      cur.activeAsset = {
        id: `imported:${importedGlbName}`,
        category: 'ground',
        era: 'modern',
        group: glbGroup,
        monumentalEligible: false,
        update: () => {},
        dispose: () => {
          // Keep queued group cached until explicitly removed from queue
        },
      };
      setIsEligible(false);
      const glbBounds = measureObjectBoundsM(glbGroup);
      const glbSpec = resolveRealWorldSizeSpec(importedGlbName);
      setInspectorBoundsM({
        heightM: glbBounds.heightM,
        lengthM: glbBounds.lengthM,
        widthM: glbBounds.widthM,
      });
      setCalAxis(glbSpec.axis);
      setCalTargetInput(glbSpec.sizeM.toFixed(1).replace(/\.0$/, ''));
      setCalSource(glbSpec.source);
      mountInspectorFrontArrow(glbBounds.lengthM);
      frameInspectorCamera(cur.camera, cur.controls, glbGroup, monumentalAngle ? 0.24 : 0.42);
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
    const procSpec = resolveRealWorldSizeSpec(handle.id, handle.category);
    finalizeActorScaleAndBounds(handle.group, handle.id, handle.category, {
      alignMinYToZero: true,
      centerXZ: true,
    });
    cur.scene.add(handle.group);
    cur.activeAsset = handle;
    setIsEligible(handle.monumentalEligible);

    const procBounds = measureObjectBoundsM(handle.group);
    setInspectorBoundsM({
      heightM: procBounds.heightM,
      lengthM: procBounds.lengthM,
      widthM: procBounds.widthM,
    });
    setCalAxis(procSpec.axis);
    setCalTargetInput(procSpec.sizeM.toFixed(1).replace(/\.0$/, ''));
    setCalSource(procSpec.source);

    const useLow = monumentalAngle || handle.monumentalEligible;
    frameInspectorCamera(cur.camera, cur.controls, handle.group, useLow ? 0.24 : 0.46);
    const exHandle = prepareExplodedView(handle.group);
    explodedHandleRef.current = exHandle;
    if (explodeAmt > 0) applyExplodedView(exHandle, explodeAmt);
  }, [mode, selectedId, blastDemo, monumentalAngle, styleId, camoPreset, blueCountry, redCountry, sandbox, sandboxPlan, scriptTimeline, compiledTac, importedGlbName]);

  const applyInspectorCalibration = (nextSizeStr: string, nextAxis: SizeMeasureAxis) => {
    setCalTargetInput(nextSizeStr);
    setCalAxis(nextAxis);
    const parsed = parseFloat(nextSizeStr);
    if (!Number.isFinite(parsed) || parsed < 0.1 || parsed > 500) return;

    const cur = sceneRef.current;
    const activeKey = importedGlbName || selectedId;
    if (!activeKey || !cur?.activeAsset) return;

    const spec: RealWorldSizeSpec = { sizeM: parsed, axis: nextAxis };
    setAssetSizeCalibration(activeKey, spec);

    const obj = cur.activeAsset.group;
    const recal = obj.userData?.recalibrate as
      | ((s?: RealWorldSizeSpec) => void)
      | undefined;
    if (recal) {
      recal(spec);
    } else {
      finalizeActorScaleAndBounds(obj, activeKey, cur.activeAsset.category, {
        overrideSpec: spec,
        alignMinYToZero: true,
        centerXZ: true,
      });
    }

    const updatedBounds = measureObjectBoundsM(obj);
    setInspectorBoundsM({
      heightM: updatedBounds.heightM,
      lengthM: updatedBounds.lengthM,
      widthM: updatedBounds.widthM,
    });
    setCalSource('calibration');
    if (importedGlbName) {
      const yawNow = typeof obj.userData?.yawOffsetRad === 'number' ? obj.userData.yawOffsetRad : 0;
      const catNow = (obj.userData?.category as GlbAssetCategory | undefined) ?? inferGlbCategory(importedGlbName);
      upsertLocalModelsManifestEntry(importedGlbName, {
        fileName: importedGlbName,
        yawOffset: yawNow,
        targetMeters: parsed,
        axis: nextAxis,
        category: catNow,
        updatedAt: Date.now(),
      });
      setGlbQueue((prev) =>
        prev.map((q) =>
          q.fileName === importedGlbName
            ? {
                ...q,
                heightM: updatedBounds.heightM,
                lengthM: updatedBounds.lengthM,
                widthM: updatedBounds.widthM,
                targetSize: nextSizeStr,
                axis: nextAxis,
              }
            : q,
        ),
      );
    }
    const useLow = monumentalAngle || cur.activeAsset.monumentalEligible;
    frameInspectorCamera(cur.camera, cur.controls, obj, useLow ? 0.24 : 0.46);
  };

  const handleResetInspectorCalibration = () => {
    const cur = sceneRef.current;
    const activeKey = importedGlbName || selectedId;
    if (!activeKey || !cur?.activeAsset) return;

    clearAssetSizeCalibration(activeKey);
    const obj = cur.activeAsset.group;
    const defaultSpec = resolveRealWorldSizeSpec(activeKey, cur.activeAsset.category);
    const recal = obj.userData?.recalibrate as
      | ((s?: RealWorldSizeSpec) => void)
      | undefined;
    if (recal) {
      recal();
    } else {
      finalizeActorScaleAndBounds(obj, activeKey, cur.activeAsset.category, {
        alignMinYToZero: true,
        centerXZ: true,
      });
    }

    const updatedBounds = measureObjectBoundsM(obj);
    setInspectorBoundsM({
      heightM: updatedBounds.heightM,
      lengthM: updatedBounds.lengthM,
      widthM: updatedBounds.widthM,
    });
    const nextStr = defaultSpec.sizeM.toFixed(1).replace(/\.0$/, '');
    setCalAxis(defaultSpec.axis);
    setCalTargetInput(nextStr);
    setCalSource(defaultSpec.source);
    if (importedGlbName) {
      setGlbQueue((prev) =>
        prev.map((q) =>
          q.fileName === importedGlbName
            ? {
                ...q,
                heightM: updatedBounds.heightM,
                lengthM: updatedBounds.lengthM,
                widthM: updatedBounds.widthM,
                targetSize: nextStr,
                axis: defaultSpec.axis,
              }
            : q,
        ),
      );
    }
    const useLow = monumentalAngle || cur.activeAsset.monumentalEligible;
    frameInspectorCamera(cur.camera, cur.controls, obj, useLow ? 0.24 : 0.46);
  };

  // Live Explode 0-100% cutaway slider (zero scene teardown)
  useEffect(() => {
    const eh = explodedHandleRef.current;
    if (!eh || mode !== 'inspector') return;
    applyExplodedView(eh, explodeAmt);
  }, [explodeAmt, mode]);

  const updateGithubCfg = (patch: Partial<GithubSyncConfig>) => {
    setGithubCfg((prev) => {
      const next = { ...prev, ...patch };
      saveGithubSyncConfig(next);
      return next;
    });
  };

  const summarizeAutoRigParts = (rig: AutoRigMap | undefined): string[] => {
    if (!rig) return [];
    const out: string[] = [];
    if (rig.turrets?.length) out.push(`turret(${rig.turrets.length})`);
    if (rig.barrels?.length) out.push(`barrel(${rig.barrels.length})`);
    if (rig.rotors?.length) out.push(`rotor(${rig.rotors.length})`);
    if (rig.wheels?.length) out.push(`wheel(${rig.wheels.length})`);
    if (rig.gear?.length) out.push(`gear(${rig.gear.length})`);
    if (rig.hatches?.length) out.push(`hatch(${rig.hatches.length})`);
    return out;
  };

  const handleImportGlbFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    setImportedGlbError(null);
    setGithubStatus({ kind: 'idle', text: '' });

    const added: typeof glbQueue = [];
    const errors: string[] = [];

    for (const file of files) {
      const safeName = sanitizeGlbFilename(file.name);
      try {
        const bytes = await file.arrayBuffer();
        const renamedFile = new File([bytes], safeName, { type: file.type || 'model/gltf-binary' });
        const loaded = await loadHeroGlbFromFile(renamedFile);
        const cat = (loaded.userData?.category as GlbAssetCategory | undefined) ?? inferGlbCategory(safeName);
        finalizeActorScaleAndBounds(loaded, safeName, cat, {
          alignMinYToZero: true,
          centerXZ: true,
        });

        const prevGroup = glbGroupMapRef.current.get(safeName);
        if (prevGroup) {
          prevGroup.parent?.remove(prevGroup);
          disposeGlbGroup(prevGroup);
        }
        glbGroupMapRef.current.set(safeName, loaded);
        registerRuntimeGlb(safeName, bytes);
        void saveGlbToIndexedDb(safeName, bytes).catch(() => {});

        const bounds = measureObjectBoundsM(loaded);
        const spec = resolveRealWorldSizeSpec(safeName);
        const rig = loaded.userData?.autoRig as AutoRigMap | undefined;
        const clipCount = typeof loaded.userData?.clipCount === 'number' ? loaded.userData.clipCount : 0;
        const yawOffsetRad = typeof loaded.userData?.yawOffsetRad === 'number' ? loaded.userData.yawOffsetRad : 0;

        upsertLocalModelsManifestEntry(safeName, {
          fileName: safeName,
          yawOffset: yawOffsetRad,
          targetMeters: spec.sizeM,
          axis: spec.axis,
          category: cat,
          updatedAt: Date.now(),
        });

        added.push({
          id: safeName,
          originalName: file.name,
          fileName: safeName,
          sizeBytes: bytes.byteLength,
          bytes,
          category: cat,
          heightM: bounds.heightM,
          lengthM: bounds.lengthM,
          widthM: bounds.widthM,
          targetSize: spec.sizeM.toFixed(1).replace(/\.0$/, ''),
          axis: spec.axis,
          yawOffsetRad,
          autoRigParts: summarizeAutoRigParts(rig),
          clipCount,
          uploadState: 'ready',
        });
      } catch (err) {
        errors.push(`${safeName}: ${err instanceof Error ? err.message : 'failed to parse'}`);
      }
    }

    if (added.length > 0) {
      setGlbQueue((prev) => {
        const next = prev.filter((item) => !added.some((a) => a.fileName === item.fileName));
        return [...next, ...added];
      });
      const oversize = added.filter((a) => a.sizeBytes > MAX_GLB_UPLOAD_BYTES);
      if (oversize.length > 0) {
        setGithubStatus({
          kind: 'err',
          text: `${added.length} loaded. ${oversize.length} over 20 MB limit (blocked from GitHub upload).`,
        });
      } else {
        setGithubStatus({
          kind: 'ok',
          text: `${added.length} model${added.length === 1 ? '' : 's'} normalized & saved locally.`,
        });
      }
      setBlastDemo(false);
      setMode('inspector');
      setImportedGlbName(added[added.length - 1].fileName);
    }
    if (errors.length > 0) {
      setImportedGlbError(errors.join(' | '));
    }
  };

  const handleQueueCardCalibration = (
    fileName: string,
    nextSizeStr: string,
    nextAxis: SizeMeasureAxis,
  ) => {
    const parsed = parseFloat(nextSizeStr);
    const valid = Number.isFinite(parsed) && parsed >= 0.1 && parsed <= 500;
    const grp = glbGroupMapRef.current.get(fileName);

    let hM = 0;
    let lM = 0;
    let wM = 0;
    let hasBounds = false;
    if (valid && grp) {
      const spec: RealWorldSizeSpec = { sizeM: parsed, axis: nextAxis };
      setAssetSizeCalibration(fileName, spec);
      const recal = grp.userData?.recalibrate as ((s?: RealWorldSizeSpec) => void) | undefined;
      if (recal) recal(spec);
      const b = measureObjectBoundsM(grp);
      hM = b.heightM;
      lM = b.lengthM;
      wM = b.widthM;
      hasBounds = true;
      const yawNow = typeof grp.userData?.yawOffsetRad === 'number' ? grp.userData.yawOffsetRad : 0;
      const catNow = (grp.userData?.category as GlbAssetCategory | undefined) ?? inferGlbCategory(fileName);
      upsertLocalModelsManifestEntry(fileName, {
        fileName,
        yawOffset: yawNow,
        targetMeters: parsed,
        axis: nextAxis,
        category: catNow,
        updatedAt: Date.now(),
      });
      if (importedGlbName === fileName) {
        setInspectorBoundsM({ heightM: hM, lengthM: lM, widthM: wM });
        setCalTargetInput(nextSizeStr);
        setCalAxis(nextAxis);
        setCalSource('calibration');
        const cur = sceneRef.current;
        if (cur) frameInspectorCamera(cur.camera, cur.controls, grp, monumentalAngle ? 0.24 : 0.42);
      }
    }

    setGlbQueue((prev) =>
      prev.map((q) =>
        q.fileName === fileName
          ? {
              ...q,
              targetSize: nextSizeStr,
              axis: nextAxis,
              ...(hasBounds ? { heightM: hM, lengthM: lM, widthM: wM } : {}),
            }
          : q,
      ),
    );
  };

  const handleQueueCardRotate = (fileName: string, deltaRad: number) => {
    const grp = glbGroupMapRef.current.get(fileName);
    if (!grp) return;
    const prevYaw = typeof grp.userData?.yawOffsetRad === 'number' ? grp.userData.yawOffsetRad : 0;
    let nextYaw = (prevYaw + deltaRad) % (Math.PI * 2);
    if (nextYaw < 0) nextYaw += Math.PI * 2;
    // Snap near right angles cleanly
    nextYaw = Math.round(nextYaw / (Math.PI / 2)) * (Math.PI / 2);
    if (nextYaw >= Math.PI * 2 - 1e-4) nextYaw = 0;

    setRuntimeYawOffset(fileName, nextYaw);
    const setYawFn = grp.userData?.setYawOffset as ((rad: number) => void) | undefined;
    if (setYawFn) setYawFn(nextYaw);
    const b = measureObjectBoundsM(grp);
    const spec = resolveRealWorldSizeSpec(fileName);
    const cat = (grp.userData?.category as GlbAssetCategory | undefined) ?? inferGlbCategory(fileName);

    upsertLocalModelsManifestEntry(fileName, {
      fileName,
      yawOffset: nextYaw,
      targetMeters: spec.sizeM,
      axis: spec.axis,
      category: cat,
      updatedAt: Date.now(),
    });

    if (importedGlbName === fileName) {
      setInspectorBoundsM({ heightM: b.heightM, lengthM: b.lengthM, widthM: b.widthM });
      const cur = sceneRef.current;
      if (cur) frameInspectorCamera(cur.camera, cur.controls, grp, monumentalAngle ? 0.24 : 0.42);
    }

    setGlbQueue((prev) =>
      prev.map((q) =>
        q.fileName === fileName
          ? { ...q, yawOffsetRad: nextYaw, heightM: b.heightM, lengthM: b.lengthM, widthM: b.widthM }
          : q,
      ),
    );
  };

  const handleRemoveQueuedGlb = (fileName: string) => {
    const grp = glbGroupMapRef.current.get(fileName);
    if (grp) {
      grp.parent?.remove(grp);
      disposeGlbGroup(grp);
      glbGroupMapRef.current.delete(fileName);
    }
    setGlbQueue((prev) => {
      const next = prev.filter((q) => q.fileName !== fileName);
      if (importedGlbName === fileName) {
        setImportedGlbName(next.length > 0 ? next[0].fileName : null);
      }
      return next;
    });
  };

  const handleUploadGlbToGithub = async () => {
    const eligible = glbQueue.filter((q) => q.sizeBytes <= MAX_GLB_UPLOAD_BYTES);
    if (eligible.length === 0) {
      setGithubStatus({ kind: 'err', text: 'No models under 20 MB ready to upload.' });
      return;
    }
    setGithubStatus({ kind: 'busy', text: `Syncing 0/${eligible.length} to GitHub…` });
    const items = eligible.map((q) => {
      const parsedSize = parseFloat(q.targetSize);
      const manifestEntry: GlbManifestEntry = {
        fileName: q.fileName,
        yawOffset: q.yawOffsetRad,
        targetMeters: Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : q.lengthM || 5,
        axis: q.axis,
        category: q.category,
        updatedAt: Date.now(),
      };
      upsertLocalModelsManifestEntry(q.fileName, manifestEntry);
      return { fileName: q.fileName, bytes: q.bytes, manifestEntry };
    });

    const res = await uploadGlbBatchToGithub({
      config: githubCfg,
      items,
      onProgress: (idx, total, fileName) => {
        setGithubStatus({ kind: 'busy', text: `Syncing ${idx}/${total}: ${fileName}…` });
        setGlbQueue((prev) =>
          prev.map((q) => (q.fileName === fileName ? { ...q, uploadState: 'uploading', uploadError: undefined } : q)),
        );
      },
    });

    const uploadedSet = new Set(res.uploaded);
    const failMap = new Map(res.failed.map((f) => [f.fileName, f.error]));
    setGlbQueue((prev) =>
      prev.map((q) =>
        uploadedSet.has(q.fileName)
          ? { ...q, uploadState: 'synced', uploadError: undefined }
          : failMap.has(q.fileName)
            ? { ...q, uploadState: 'error', uploadError: failMap.get(q.fileName) }
            : q,
      ),
    );
    setGithubStatus({ kind: res.ok ? 'ok' : 'err', text: res.message });
  };

  const handleClearImportedGlb = () => {
    for (const grp of glbGroupMapRef.current.values()) {
      grp.parent?.remove(grp);
      disposeGlbGroup(grp);
    }
    glbGroupMapRef.current.clear();
    setGlbQueue([]);
    setImportedGlbName(null);
    setImportedGlbError(null);
    setGithubStatus({ kind: 'idle', text: '' });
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
    const preset =
      TAC_HERO_PRESETS.find((p) => p.id === presetId) ??
      TAC_PLAYBOOK_TEMPLATES.find((p) => p.id === presetId);
    if (!preset) return;
    setActiveTacPresetId(preset.id);
    setActiveSavedId(null);
    setTacText(preset.script);
    const res = compileTacDsl(preset.script);
    setCompiledTac(res);
    setMode('command');
    localTRef.current = 0;
    setScrubSec(0);
    setPlaying(true);
  };

  const handleLoadSavedScript = (id: string) => {
    const entry = savedScripts.find((s) => s.id === id);
    if (!entry) return;
    setActiveSavedId(entry.id);
    setActiveTacPresetId(null);
    setScriptNameDraft(entry.name);
    setRenamingSaved(false);
    setTacText(entry.script);
    const res = compileTacDsl(entry.script);
    setCompiledTac(res);
    setMode('command');
    localTRef.current = 0;
    setScrubSec(0);
    setPlaying(true);
  };

  const handleSaveCurrentScript = (asNew: boolean) => {
    if (!asNew && activeSavedId) {
      setSavedScripts((prev) =>
        prev
          .map((s) =>
            s.id === activeSavedId ? { ...s, script: tacText, updatedAt: Date.now() } : s,
          )
          .sort((a, b) => b.updatedAt - a.updatedAt),
      );
      setCueBundleStatus('Saved');
      window.setTimeout(() => setCueBundleStatus(''), 1600);
      return;
    }
    const defaultLabel =
      scriptNameDraft.trim() ||
      compiledTac.sceneId.replace(/_/g, ' ').trim() ||
      `Reel ${savedScripts.length + 1}`;
    const created = createSavedScript(defaultLabel, tacText);
    setSavedScripts((prev) => [created, ...prev]);
    setActiveSavedId(created.id);
    setActiveTacPresetId(null);
    setScriptNameDraft(created.name);
    setRenamingSaved(false);
    setCueBundleStatus('Saved new script');
    window.setTimeout(() => setCueBundleStatus(''), 1600);
  };

  const handleRenameSavedScript = () => {
    if (!activeSavedId) return;
    const clean = scriptNameDraft.trim();
    if (!clean) return;
    setSavedScripts((prev) =>
      prev.map((s) =>
        s.id === activeSavedId ? { ...s, name: clean, updatedAt: Date.now() } : s,
      ),
    );
    setRenamingSaved(false);
  };

  const handleDuplicateSavedScript = () => {
    const base = savedScripts.find((s) => s.id === activeSavedId);
    const dup = base
      ? duplicateSavedScript({ ...base, script: tacText })
      : createSavedScript(`${compiledTac.sceneId || 'Reel'} (Copy)`, tacText);
    setSavedScripts((prev) => [dup, ...prev]);
    setActiveSavedId(dup.id);
    setScriptNameDraft(dup.name);
    setRenamingSaved(false);
  };

  const handleDeleteSavedScript = () => {
    if (!activeSavedId) return;
    setSavedScripts((prev) => prev.filter((s) => s.id !== activeSavedId));
    setActiveSavedId(null);
    setScriptNameDraft('');
    setRenamingSaved(false);
  };

  const handleGenerateAutoDirector = () => {
    const { name, script } = generateAutoDirectorScript({
      heroId: autoHeroId,
      threatId: autoThreatId,
      terrain: autoTerrain,
      durationSec: autoDuration,
    });
    setActiveTacPresetId(null);
    setActiveSavedId(null);
    setScriptNameDraft(name);
    setTacText(script);
    const res = compileTacDsl(script);
    setCompiledTac(res);
    setMode('command');
    localTRef.current = 0;
    setScrubSec(0);
    setPlaying(true);
    setAutoDirOpen(false);
    setCueBundleStatus(`Generated ${name}`);
    window.setTimeout(() => setCueBundleStatus(''), 2200);
  };

  const handleExportAudioCues = () => {
    const out = downloadTacAudioCuesBundle(compiledTac);
    const note = out.usedFallbackBeats
      ? `Downloaded cues.json + ${out.srtCount}-beat .srt starter`
      : `Downloaded cues.json + ${out.srtCount} CALLOUT .srt captions`;
    setCueBundleStatus(note);
    window.setTimeout(() => setCueBundleStatus(''), 2800);
  };

  const handleApplyDaylightFix = () => {
    const patched = tacText.replace(/MOOD\s+daylight_desert\b/i, 'MOOD golden_dusk');
    if (patched === tacText) return;
    setTacText(patched);
    const res = compileTacDsl(patched);
    setCompiledTac(res);
    setCueBundleStatus('Switched mood to golden_dusk');
    window.setTimeout(() => setCueBundleStatus(''), 2000);
  };

  const handleSaveThumbnailPng = () => {
    const cur = sceneRef.current;
    if (!cur || !cur.tacRunner || exportState.active) return;

    const prevPixelRatio = cur.renderer.getPixelRatio();
    const prevAspect = cur.camera.aspect;
    const sizeVec = new THREE.Vector2();
    cur.renderer.getSize(sizeVec);
    const prevW = Math.max(2, Math.round(sizeVec.x));
    const prevH = Math.max(2, Math.round(sizeVec.y));
    const targetW = 1080;
    const targetH = 1920;
    const snapT = localTRef.current;

    try {
      cur.renderer.setPixelRatio(1);
      cur.renderer.setSize(targetW, targetH, false);
      cur.camera.aspect = targetW / targetH;
      cur.camera.updateProjectionMatrix();

      const f = cur.tacRunner.applyAt(snapT, cur.camera, cur.scene, {
        hemi: cur.hemi,
        sun: cur.sun,
        rim: cur.rim,
        skyDome: cur.skyDome,
        ground: cur.ground,
      });
      cur.renderer.toneMappingExposure = LIGHTING_MOOD_PRESETS[f.mood].exposure;
      cur.renderer.render(cur.scene, cur.camera);

      const compCanvas = document.createElement('canvas');
      compCanvas.width = targetW;
      compCanvas.height = targetH;
      const compCtx = compCanvas.getContext('2d');
      if (compCtx) {
        const { snapshot } = projectTacOverlaySnapshot(f, cur.camera);
        compCtx.save();
        compCtx.clearRect(0, 0, targetW, targetH);
        compCtx.filter =
          snapshot.filterCss ||
          (snapshot.isFlir
            ? snapshot.flirFilter || 'grayscale(1) contrast(1.16) brightness(0.76)'
            : 'none');
        compCtx.drawImage(cur.renderer.domElement, 0, 0, targetW, targetH);
        compCtx.filter = 'none';
        compCtx.restore();
        drawTacOverlaysToCanvas(compCtx, targetW, targetH, snapshot);
      }

      const dataUrl = compCanvas.toDataURL('image/png');
      const slug = (compiledTac.sceneId || 'tac_scene')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${slug || 'tac_scene'}_frame_${snapT.toFixed(1)}s_1080x1920.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      setCueBundleStatus(`Saved 1080×1920 PNG (${snapT.toFixed(1)}s)`);
      window.setTimeout(() => setCueBundleStatus(''), 2400);
    } finally {
      cur.renderer.setPixelRatio(prevPixelRatio);
      cur.renderer.setSize(prevW, prevH, false);
      cur.camera.aspect = prevAspect;
      cur.camera.updateProjectionMatrix();
      const restored = cur.tacRunner.applyAt(snapT, cur.camera, cur.scene, {
        hemi: cur.hemi,
        sun: cur.sun,
        rim: cur.rim,
        skyDome: cur.skyDome,
        ground: cur.ground,
      });
      cur.renderer.toneMappingExposure = LIGHTING_MOOD_PRESETS[restored.mood].exposure;
      cur.renderer.render(cur.scene, cur.camera);
    }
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

    const isMaster = exportQuality === '1080p60';
    const exportW = isMaster ? 1080 : 720;
    const exportH = isMaster ? 1920 : 1280;
    const fps = isMaster ? 60 : 30;
    const targetBitrate = isMaster ? 16_000_000 : 8_000_000;
    const totalFrames = Math.max(1, Math.round(activeDuration * fps));
    let encoderWarning: string | null = null;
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
    setExportState({
      active: true,
      pct: 0,
      status: `Preparing ${exportW}x${exportH} @ ${fps}fps...`,
    });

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
        videoBitsPerSecond: targetBitrate,
        totalFrames,
        onWarning: (w) => {
          encoderWarning = w;
        },
        stepAndRenderFrame: (fixedDt) => {
          if (isCommandMode && cur.tacRunner) {
            const f = cur.tacRunner.applyAt(recT, cur.camera, cur.scene, {
              hemi: cur.hemi,
              sun: cur.sun,
              rim: cur.rim,
              skyDome: cur.skyDome,
              ground: cur.ground,
            });
            cur.renderer.toneMappingExposure = LIGHTING_MOOD_PRESETS[f.mood].exposure;
            cur.renderer.render(cur.scene, cur.camera);
            if (compCtx) {
              const { snapshot } = projectTacOverlaySnapshot(f, cur.camera);
              compCtx.save();
              compCtx.clearRect(0, 0, exportW, exportH);
              compCtx.filter = snapshot.filterCss || (snapshot.isFlir
                ? (snapshot.flirFilter || 'grayscale(1) contrast(1.16) brightness(0.76)')
                : 'none');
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

      // Auto-download full JSON cue sheet alongside MP4 in Command Console
      if (isCommandMode) {
        const cueJson = buildTacSfxCuesJson(compiledTac);
        const cueBlob = new Blob([cueJson], { type: 'application/json' });
        const cueUrl = URL.createObjectURL(cueBlob);
        const ca = document.createElement('a');
        ca.href = cueUrl;
        ca.download = `${slug || 'tac_scene'}_cues.json`;
        document.body.appendChild(ca);
        ca.click();
        document.body.removeChild(ca);
        window.setTimeout(() => URL.revokeObjectURL(cueUrl), 3000);
      }

      setExportState({
        active: false,
        pct: 100,
        status: `Saved ${exportW}x${exportH}@${fps} .${clip.extension.toUpperCase()} (${(clip.sizeBytes / 1024 / 1024).toFixed(1)} MB)${encoderWarning ? ` — ${encoderWarning}` : ''}`,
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
              onClick={() => setMode('layout')}
              className={`px-2.5 py-1 transition ${
                mode === 'layout'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Layout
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
              <select
                value={exportQuality}
                onChange={(e) => setExportQuality(e.target.value as '720p30' | '1080p60')}
                disabled={exportState.active}
                title="Export resolution and frame rate"
                className="text-[11px] bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-200 disabled:opacity-50"
              >
                <option value="1080p60">1080p60 (Master)</option>
                <option value="720p30">720p30 (Fast)</option>
              </select>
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
              <select
                value={exportQuality}
                onChange={(e) => setExportQuality(e.target.value as '720p30' | '1080p60')}
                disabled={exportState.active}
                title="Export resolution and frame rate"
                className="text-[11px] bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-200 disabled:opacity-50"
              >
                <option value="1080p60">1080p60 (Master)</option>
                <option value="720p30">720p30 (Fast)</option>
              </select>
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
            multiple
            onChange={handleImportGlbFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => glbInputRef.current?.click()}
            className="px-2.5 py-1 rounded bg-emerald-700 hover:bg-emerald-600 border border-emerald-400/70 text-white font-semibold"
            title="Select one or more .glb models (auto-sanitized to snake_case)"
          >
            Import .glb
          </button>
          {glbQueue.length > 0 && (
            <button
              type="button"
              onClick={handleClearImportedGlb}
              className="px-2 py-1 rounded bg-slate-800 border border-emerald-500/40 text-emerald-200 hover:bg-slate-700"
              title="Clear all queued .glb models and return to catalog"
            >
              Clear Queue ({glbQueue.length}) ×
            </button>
          )}
          <button
            type="button"
            onClick={() => setGithubPanelOpen((v) => !v)}
            className={`px-2 py-1 rounded border text-[11px] font-medium ${
              githubPanelOpen
                ? 'bg-sky-900/70 border-sky-400/70 text-sky-100'
                : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
            }`}
            title="Configure GitHub Sync for auto-committing uploaded .glb models + models_manifest.json"
          >
            GitHub Sync {githubPanelOpen ? '▾' : '▸'}
          </button>
          {glbQueue.length > 0 && githubCfg.pat.trim().length > 0 && (
            <button
              type="button"
              disabled={githubStatus.kind === 'busy'}
              onClick={() => void handleUploadGlbToGithub()}
              className="px-2.5 py-1 rounded bg-sky-700 hover:bg-sky-600 disabled:opacity-60 border border-sky-400/70 text-white font-semibold"
              title="Upload all valid GLBs (<=20 MB) and commit updated models_manifest.json"
            >
              {githubStatus.kind === 'busy'
                ? 'Syncing…'
                : `Sync All to GitHub (${glbQueue.filter((q) => q.sizeBytes <= MAX_GLB_UPLOAD_BYTES).length})`}
            </button>
          )}
          {importedGlbError && (
            <span className="text-[11px] text-rose-300">{importedGlbError}</span>
          )}
          {githubStatus.text && (
            <span
              className={`text-[11px] ${
                githubStatus.kind === 'err'
                  ? 'text-rose-300'
                  : githubStatus.kind === 'ok'
                    ? 'text-emerald-300'
                    : 'text-sky-200'
              }`}
            >
              {githubStatus.text}
            </span>
          )}

          {!blastDemo && (
            <div
              className="flex flex-wrap items-center gap-1.5 px-2 py-0.5 rounded bg-slate-950/90 border border-slate-700/80 text-[11px]"
              title="Real-world size readout & persistent calibration (1 Three.js unit = 1 meter)"
            >
              <span className="font-mono text-emerald-300 whitespace-nowrap">
                H:{inspectorBoundsM.heightM.toFixed(1)}m | L:{inspectorBoundsM.lengthM.toFixed(1)}m | W:{inspectorBoundsM.widthM.toFixed(1)}m
              </span>
              <span className="text-slate-600">|</span>
              <label className="flex items-center gap-1 text-slate-300 whitespace-nowrap">
                <span>Target Size (m)</span>
                <input
                  type="number"
                  min={0.1}
                  max={500}
                  step={0.1}
                  value={calTargetInput}
                  onChange={(e) => applyInspectorCalibration(e.target.value, calAxis)}
                  className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 font-mono text-slate-100"
                />
              </label>
              <select
                value={calAxis}
                onChange={(e) =>
                  applyInspectorCalibration(calTargetInput, e.target.value as SizeMeasureAxis)
                }
                className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-slate-200"
                title="Calibration axis"
              >
                <option value="height">Height</option>
                <option value="length">Length</option>
              </select>
              {calSource === 'calibration' && (
                <button
                  type="button"
                  onClick={handleResetInspectorCalibration}
                  className="px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300"
                  title="Reset custom size calibration back to default"
                >
                  ↺
                </button>
              )}
            </div>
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

          {githubPanelOpen && (
            <div className="w-full mt-1.5 pt-2 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
              <label className="flex flex-col gap-0.5 text-slate-400">
                <span>Repository (owner/repo)</span>
                <input
                  type="text"
                  value={githubCfg.repo}
                  onChange={(e) => updateGithubCfg({ repo: e.target.value })}
                  placeholder="owner/repo"
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-slate-400">
                <span>Branch</span>
                <input
                  type="text"
                  value={githubCfg.branch}
                  onChange={(e) => updateGithubCfg({ branch: e.target.value })}
                  placeholder="ai-studio"
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-slate-400">
                <span>Models Folder</span>
                <input
                  type="text"
                  value={githubCfg.folder}
                  onChange={(e) => updateGithubCfg({ folder: e.target.value })}
                  placeholder="public/models"
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-0.5 text-slate-400">
                <span>GitHub Token (local only)</span>
                <input
                  type="password"
                  autoComplete="off"
                  value={githubCfg.pat}
                  onChange={(e) => updateGithubCfg({ pat: e.target.value })}
                  placeholder="github_pat_..."
                  className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
            </div>
          )}

          {/* Batch GLB Upload Readiness Cards */}
          {glbQueue.length > 0 && (
            <div className="w-full mt-1.5 pt-2 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {glbQueue.map((item) => {
                const mb = item.sizeBytes / (1024 * 1024);
                const sizeTone =
                  item.sizeBytes > MAX_GLB_UPLOAD_BYTES
                    ? 'bg-rose-950/80 border-rose-500/60 text-rose-200'
                    : mb >= 10
                      ? 'bg-amber-950/80 border-amber-500/60 text-amber-200'
                      : 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200';
                const isActive = importedGlbName === item.fileName;
                const yawDeg = Math.round((item.yawOffsetRad * 180) / Math.PI) % 360;
                return (
                  <div
                    key={item.id}
                    className={`rounded border p-2 flex flex-col gap-1.5 text-[11px] transition-colors ${
                      isActive
                        ? 'bg-slate-950 border-emerald-400/80'
                        : 'bg-slate-950/60 border-slate-700/80'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBlastDemo(false);
                          setMode('inspector');
                          setImportedGlbName(item.fileName);
                        }}
                        className="font-mono font-semibold text-left truncate text-slate-100 hover:text-emerald-300"
                        title={`Preview ${item.fileName} (from ${item.originalName})`}
                      >
                        {item.fileName}
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <span className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${sizeTone}`}>
                          {mb.toFixed(1)} MB{item.sizeBytes > MAX_GLB_UPLOAD_BYTES ? ' ✕' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveQueuedGlb(item.fileName)}
                          className="px-1 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300"
                          title="Remove from queue"
                        >
                          ×
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      <span className="font-mono text-emerald-300">
                        H:{item.heightM.toFixed(1)} | L:{item.lengthM.toFixed(1)} | W:{item.widthM.toFixed(1)}m
                      </span>
                      <span className="text-slate-400">
                        {item.clipCount} clip{item.clipCount === 1 ? '' : 's'} • {item.category}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <label className="flex items-center gap-1 text-slate-300">
                        <span className="text-[10px] text-slate-400">Target</span>
                        <input
                          type="number"
                          min={0.1}
                          max={500}
                          step={0.1}
                          value={item.targetSize}
                          onChange={(e) => handleQueueCardCalibration(item.fileName, e.target.value, item.axis)}
                          className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 font-mono text-[10px] text-slate-100"
                        />
                      </label>
                      <select
                        value={item.axis}
                        onChange={(e) =>
                          handleQueueCardCalibration(
                            item.fileName,
                            item.targetSize,
                            e.target.value as SizeMeasureAxis,
                          )
                        }
                        className="bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-[10px] text-slate-200"
                      >
                        <option value="length">L</option>
                        <option value="height">H</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleQueueCardRotate(item.fileName, Math.PI / 2)}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] text-sky-200"
                        title="Rotate model 90° clockwise to match FRONT (+X) floor arrow"
                      >
                        Rotate 90°
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQueueCardRotate(item.fileName, Math.PI)}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[10px] text-sky-200"
                        title="Flip model 180° to match FRONT (+X) floor arrow"
                      >
                        Flip 180°
                      </button>
                      <span className="font-mono text-[10px] text-slate-400 ml-auto">{yawDeg}°</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      <span className="text-slate-400 truncate">
                        Rig: {item.autoRigParts.length > 0 ? item.autoRigParts.join(', ') : 'none'}
                      </span>
                      {item.uploadState === 'synced' && (
                        <span className="text-emerald-400 font-semibold">Synced</span>
                      )}
                      {item.uploadState === 'uploading' && (
                        <span className="text-sky-300">Uploading…</span>
                      )}
                      {item.uploadState === 'error' && (
                        <span className="text-rose-300 truncate" title={item.uploadError}>
                          Failed
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
        {mode === 'layout' && (
          <BaseLayoutTab
            scriptText={tacText}
            onApplyScript={(nextScript) => {
              setTacText(nextScript);
              setActiveTacPresetId(null);
              const res = compileTacDsl(nextScript);
              setCompiledTac(res);
              setMode('command');
              localTRef.current = 0;
              setScrubSec(0);
              setPlaying(true);
              setCueBundleStatus('Applied Base Layout to script');
              window.setTimeout(() => setCueBundleStatus(''), 2400);
            }}
          />
        )}

        {/* Viewport Column (kept mounted when Layout tab is active so WebGL never reloads) */}
        <div
          className={`${mode === 'layout' ? 'hidden' : 'flex'} flex-col min-w-0 bg-[#060d14] ${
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
                  mode === 'command' && (tacOverlay.filterCss || tacOverlay.isFlir)
                    ? { filter: tacOverlay.filterCss || tacOverlay.flirFilter || 'grayscale(1) contrast(1.16) brightness(0.76)' }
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

            {/* Faint Non-Exported YouTube Shorts Safe Zone Overlay (MarginV=315 ~ 24.6% bottom + 14% right rail) */}
            {showSafeZone && (
              <div className="pointer-events-none absolute inset-0 z-20">
                <div className="absolute inset-x-0 top-0 h-[10%] border-b border-dashed border-rose-400/70 bg-rose-500/10 flex items-end justify-center pb-0.5">
                  <span className="font-mono text-[9px] font-semibold text-rose-200/85">
                    YT TOP HUD (10%)
                  </span>
                </div>
                <div className="absolute inset-x-0 bottom-0 h-[24.6%] border-t border-dashed border-rose-400/75 bg-rose-500/10 flex items-start justify-center pt-1">
                  <span className="font-mono text-[9px] font-semibold text-rose-200/90">
                    YT CAPTIONS SAFE ZONE (MarginV=315)
                  </span>
                </div>
                <div className="absolute top-[10%] right-0 bottom-[24.6%] w-[14%] border-l border-dashed border-rose-400/70 bg-rose-500/10 flex items-center justify-center">
                  <span className="-rotate-90 font-mono text-[9px] font-semibold whitespace-nowrap text-rose-200/85">
                    ICON RAIL (14%)
                  </span>
                </div>
                <div className="absolute top-[10%] right-[14%] bottom-[24.6%] left-0 border border-dashed border-cyan-300/50">
                  <span className="absolute bottom-1 left-1.5 font-mono text-[9px] text-cyan-200/80">
                    CLEAR ACTION ZONE
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Command Console Timeline Bar (Play/Pause + 0..durationSec scrubber, NO 12s cap) */}
          {mode === 'command' && (
            <div className="flex flex-wrap items-center gap-2 sm:gap-3 px-3 py-2 border-t border-slate-800 bg-slate-950 text-xs shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPlaying((p) => {
                    if (!p && localTRef.current >= compiledTac.durationSec - 0.01) {
                      localTRef.current = 0;
                      setScrubSec(0);
                    }
                    return !p;
                  });
                }}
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
                className="flex-1 min-w-[120px] accent-cyan-400 cursor-pointer"
              />
              <span className="text-right font-mono text-slate-300 tabular-nums whitespace-nowrap shrink-0">
                {`${String(Math.floor(scrubSec / 60)).padStart(2, '0')}:${(scrubSec % 60).toFixed(1).padStart(4, '0')} / ${String(Math.floor(compiledTac.durationSec / 60)).padStart(2, '0')}:${(compiledTac.durationSec % 60).toFixed(1).padStart(4, '0')}`}
              </span>
              <button
                type="button"
                onClick={handleSaveThumbnailPng}
                disabled={exportState.active}
                title="Download exact paused frame as a crisp 1080×1920 PNG cover thumbnail"
                className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                Save Frame
              </button>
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
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={TAC_PLAYBOOK_TEMPLATES.some((p) => p.id === activeTacPresetId) ? activeTacPresetId ?? '' : ''}
                  onChange={(e) => {
                    if (e.target.value) handleLoadTacPreset(e.target.value);
                  }}
                  aria-label="Playbook Templates"
                  className="px-2 py-1 rounded text-[11px] font-semibold border border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                >
                  <option value="">Templates…</option>
                  {TAC_PLAYBOOK_TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setLocalSafeZone((v) => !v)}
                  className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                    showSafeZone
                      ? 'bg-rose-900/70 text-rose-100 border-rose-400/80'
                      : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                  }`}
                  title="Toggle non-exported YouTube Shorts safe-zone guide overlay"
                >
                  Safe Zone
                </button>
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
                  onClick={handleExportAudioCues}
                  title="Download standalone .json SFX cues + .srt caption starter from CALLOUT timestamps"
                  className="px-2 py-1 rounded text-[11px] font-semibold border border-cyan-500/70 bg-cyan-950/70 text-cyan-100 hover:bg-cyan-900/80 transition"
                >
                  Audio Cues (.json/.srt)
                </button>
                <select
                  value={exportQuality}
                  onChange={(e) => setExportQuality(e.target.value as '720p30' | '1080p60')}
                  disabled={exportState.active}
                  title="Export resolution and frame rate"
                  className="text-[11px] bg-slate-950 border border-slate-700 rounded px-1.5 py-1 text-slate-200 disabled:opacity-50"
                >
                  <option value="1080p60">1080p60 (Master)</option>
                  <option value="720p30">720p30 (Fast)</option>
                </select>
                <button
                  type="button"
                  onClick={exportState.active ? () => exportCancelRef.current?.() : handleDirectExportMp4}
                  className={`px-2.5 py-1 rounded text-xs font-semibold border transition ${
                    exportState.active
                      ? 'bg-amber-600 hover:bg-amber-500 text-white border-amber-400'
                      : preFlightReport.errorCount > 0
                        ? 'bg-amber-700 hover:bg-amber-600 text-white border-amber-400'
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

            {(exportState.status || cueBundleStatus) && (
              <div className="text-[11px] font-mono text-emerald-300 shrink-0">
                {exportState.status || cueBundleStatus}
              </div>
            )}

            {/* Quick Mobile Reel Workflow Bar: Saved Scripts + Auto-Director + Pre-Flight */}
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setSavedOpen((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                  savedOpen
                    ? 'bg-indigo-700/80 text-white border-indigo-400'
                    : 'bg-slate-900 text-slate-200 border-slate-700 hover:bg-slate-800'
                }`}
              >
                Saved Scripts ({savedScripts.length})
              </button>
              <button
                type="button"
                onClick={() => setAutoDirOpen((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                  autoDirOpen
                    ? 'bg-amber-600/80 text-white border-amber-300'
                    : 'bg-slate-900 text-amber-200 border-amber-500/50 hover:bg-slate-800'
                }`}
              >
                Auto-Director
              </button>
              <button
                type="button"
                onClick={() => setPreFlightOpen((v) => !v)}
                className={`px-2 py-1 rounded text-[11px] font-semibold border transition flex items-center gap-1.5 ${
                  preFlightReport.errorCount > 0
                    ? 'bg-rose-950/80 text-rose-200 border-rose-500/80'
                    : preFlightReport.warnCount > 0
                      ? 'bg-amber-950/80 text-amber-200 border-amber-500/70'
                      : 'bg-emerald-950/70 text-emerald-200 border-emerald-500/60'
                }`}
              >
                <span>Pre-Flight</span>
                <span className="font-mono text-[10px]">
                  {glbProbing
                    ? 'checking…'
                    : preFlightReport.errorCount > 0
                      ? `${preFlightReport.errorCount} err${preFlightReport.warnCount > 0 ? ` · ${preFlightReport.warnCount} warn` : ''}`
                      : preFlightReport.warnCount > 0
                        ? `${preFlightReport.warnCount} warn`
                        : 'Ready'}
                </span>
              </button>
              <button
                type="button"
                disabled={selfTestRunning}
                onClick={() => void handleRunSelfTest()}
                title="Run headless 16s smoke self-test (480 frames @ 30fps) and copy PASS/FAIL summary"
                className={`px-2 py-1 rounded text-[11px] font-semibold border transition flex items-center gap-1.5 disabled:opacity-60 ${
                  selfTestReport
                    ? selfTestReport.ok
                      ? 'bg-emerald-950/80 text-emerald-200 border-emerald-500/70 hover:bg-emerald-900/70'
                      : 'bg-rose-950/85 text-rose-200 border-rose-500/80 hover:bg-rose-900/70'
                    : 'bg-slate-900 text-cyan-200 border-cyan-500/60 hover:bg-slate-800'
                }`}
              >
                <span>{selfTestRunning ? 'Testing…' : 'Self-Test'}</span>
                {selfTestReport && !selfTestRunning && (
                  <span className="font-mono text-[10px]">
                    {selfTestCopied ? 'Copied' : selfTestReport.ok ? 'PASS' : 'FAIL'}
                  </span>
                )}
              </button>
            </div>

            {/* 1) Saved Scripts Drawer (localStorage) */}
            {savedOpen && (
              <div className="flex flex-col gap-1.5 rounded border border-indigo-500/40 bg-slate-900/90 p-2 text-[11px] shrink-0">
                <div className="flex items-center gap-1.5">
                  <select
                    value={activeSavedId ?? ''}
                    onChange={(e) => {
                      if (e.target.value) handleLoadSavedScript(e.target.value);
                    }}
                    aria-label="Load saved script"
                    className="flex-1 min-w-0 px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-200"
                  >
                    <option value="">
                      {savedScripts.length === 0 ? 'No saved scripts yet' : 'Select saved script…'}
                    </option>
                    {savedScripts.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleSaveCurrentScript(false)}
                    className="px-2 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shrink-0"
                  >
                    {activeSavedId ? 'Update' : 'Save'}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="text"
                    value={scriptNameDraft}
                    onChange={(e) => setScriptNameDraft(e.target.value)}
                    placeholder={activeSavedId ? 'Rename active script…' : 'New script name…'}
                    aria-label="Script name"
                    className="flex-1 min-w-[120px] px-2 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 outline-none focus:border-indigo-400"
                  />
                  <button
                    type="button"
                    onClick={() => handleSaveCurrentScript(true)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-100 font-semibold"
                  >
                    Save New
                  </button>
                  {activeSavedId && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (renamingSaved) {
                            handleRenameSavedScript();
                          } else {
                            const cur = savedScripts.find((s) => s.id === activeSavedId);
                            setScriptNameDraft(cur?.name ?? '');
                            setRenamingSaved(true);
                          }
                        }}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-cyan-200 font-semibold"
                      >
                        {renamingSaved ? 'Apply Name' : 'Rename'}
                      </button>
                      <button
                        type="button"
                        onClick={handleDuplicateSavedScript}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold"
                      >
                        Duplicate
                      </button>
                      <button
                        type="button"
                        onClick={handleDeleteSavedScript}
                        className="px-2 py-1 rounded bg-rose-950/80 hover:bg-rose-900 border border-rose-700 text-rose-200 font-semibold"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* 2) Shot List Auto-Director Drawer */}
            {autoDirOpen && (
              <div className="flex flex-col gap-2 rounded border border-amber-500/40 bg-slate-900/90 p-2 text-[11px] shrink-0">
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex flex-col gap-0.5 text-slate-400">
                    <span>Hero</span>
                    <select
                      value={autoHeroId}
                      onChange={(e) => setAutoHeroId(e.target.value)}
                      className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    >
                      {AUTO_DIRECTOR_HEROES.map((h) => (
                        <option key={h.id} value={h.id}>
                          {h.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5 text-slate-400">
                    <span>Threat</span>
                    <select
                      value={autoThreatId}
                      onChange={(e) => setAutoThreatId(e.target.value)}
                      className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    >
                      {AUTO_DIRECTOR_THREATS.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="flex flex-col gap-0.5 text-slate-400">
                    <span>Terrain</span>
                    <select
                      value={autoTerrain}
                      onChange={(e) =>
                        setAutoTerrain(e.target.value as (typeof AUTO_DIRECTOR_TERRAINS)[number]['id'])
                      }
                      className="px-1.5 py-1 rounded bg-slate-950 border border-slate-700 text-slate-100"
                    >
                      {AUTO_DIRECTOR_TERRAINS.map((tr) => (
                        <option key={tr.id} value={tr.id}>
                          {tr.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex flex-col gap-0.5 text-slate-400">
                    <span>Duration</span>
                    <div className="grid grid-cols-3 gap-1">
                      {([26, 38, 50] as const).map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setAutoDuration(d)}
                          className={`py-1 rounded border font-mono font-semibold ${
                            autoDuration === d
                              ? 'bg-amber-600/80 text-white border-amber-300'
                              : 'bg-slate-950 text-slate-300 border-slate-700 hover:bg-slate-800'
                          }`}
                        >
                          {d}s
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAutoDirector}
                  className="w-full py-1.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold transition"
                >
                  Generate {autoDuration}s Shot List &amp; Run
                </button>
              </div>
            )}

            {/* 3) Pre-Flight Check Panel */}
            {preFlightOpen && (
              <div className="flex flex-col gap-1.5 rounded border border-slate-700 bg-black/70 p-2 text-[11px] font-mono shrink-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] uppercase tracking-wider text-slate-300">
                    Pre-Flight Check · {preFlightReport.checkedGlbs} GLB{preFlightReport.checkedGlbs === 1 ? '' : 's'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {preFlightReport.issues.some((i) => i.category === 'flir') && (
                      <button
                        type="button"
                        onClick={handleApplyDaylightFix}
                        className="px-1.5 py-0.5 rounded bg-amber-700/80 hover:bg-amber-600 text-white text-[10px]"
                      >
                        Fix MOOD → dusk
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        clearGlbProbeCache();
                        setGlbProbeTick((n) => n + 1);
                      }}
                      className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px]"
                    >
                      Re-check
                    </button>
                  </div>
                </div>
                {preFlightReport.issues.length === 0 ? (
                  <div className="text-emerald-300">
                    All checks passed: in-bounds, no overlapping FLY_TO, GLBs verified, FLIR exposure clean.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                    {preFlightReport.issues.map((issue) => (
                      <button
                        key={issue.id}
                        type="button"
                        onClick={() => {
                          if (issue.t !== undefined) {
                            setPlaying(false);
                            localTRef.current = issue.t;
                            setScrubSec(issue.t);
                          }
                        }}
                        className={`text-left px-1.5 py-1 rounded border transition ${
                          issue.severity === 'error'
                            ? 'bg-rose-950/60 border-rose-700/60 text-rose-200 hover:bg-rose-900/60'
                            : 'bg-amber-950/50 border-amber-700/50 text-amber-200 hover:bg-amber-900/50'
                        }`}
                      >
                        <span className="font-bold uppercase mr-1.5">
                          [{issue.category}]
                        </span>
                        <span>{issue.message}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 4) Compact Headless 16s Self-Test Summary Card */}
            {selfTestOpen && selfTestReport && (
              <div
                className={`flex flex-col gap-1.5 rounded border p-2 text-[11px] font-mono shrink-0 ${
                  selfTestReport.ok
                    ? 'border-emerald-500/60 bg-emerald-950/35'
                    : 'border-rose-500/70 bg-rose-950/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      selfTestReport.ok ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    Self-Test {selfTestReport.ok ? 'PASS' : 'FAIL'} · {selfTestReport.frames}f · {selfTestReport.elapsedMs}ms
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void copySelfTestSummary(selfTestReport.summaryText)}
                      className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 text-[10px]"
                    >
                      {selfTestCopied ? 'Copied!' : 'Copy'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelfTestOpen(false)}
                      className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[10px]"
                      title="Hide Self-Test card"
                    >
                      ×
                    </button>
                  </div>
                </div>
                <div className="flex flex-col gap-0.5">
                  {selfTestReport.checks.map((chk) => (
                    <div
                      key={chk.id}
                      className={`flex items-start gap-1.5 text-[10px] leading-snug ${
                        chk.pass ? 'text-emerald-200' : 'text-rose-200'
                      }`}
                    >
                      <span className="font-bold shrink-0">{chk.pass ? 'PASS' : 'FAIL'}</span>
                      <span className="text-slate-300 shrink-0">{chk.label}:</span>
                      <span className="break-words">{chk.detail}</span>
                    </div>
                  ))}
                </div>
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
