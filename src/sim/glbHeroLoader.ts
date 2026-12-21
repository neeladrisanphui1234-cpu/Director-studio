import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { makeCelToonMaterial } from './dioramaMotionRig';
import { bindAutoRig, logAutoRigOnce, type AutoRigMap } from './autoRig';

// ============================================================================
// Typed Hero GLB Registry (drop CC BY 4.0 Sketchfab .glb files in public/models/)
// ============================================================================

export type GlbAssetCategory = 'infantry' | 'aircraft' | 'vehicle' | 'building' | 'default';

export const INFANTRY_TARGET_HEIGHT = 1.8;

const INFANTRY_NAME_RE =
  /(inf:|squad|rifle|soldier|trooper|rifleman|infantry|terrorist|counter_terrorist|(^|[_:/-])ct($|[_:/-])|swat|marine|guerilla|opfor|insurgent|silhouette_rifle)/i;

const AIRCRAFT_NAME_RE =
  /(aircraft|jet|f16|f-16|ac130|gunship|plane|fighter|biplane|bomber|heli|helicopter|chopper|rotorcraft|drone|uav|quad)/i;

const VEHICLE_NAME_RE =
  /(vehicle|tank|mbt|t90|t-90|sherman|sam|s400|s-400|tel|truck|ifv|apc|humvee|artillery|howitzer|flak|mortar|car|jeep)/i;

const BUILDING_NAME_RE =
  /(building|shelter|hangar|tower|bunker|casemate|radome|wall|city|gate|compound|depot)/i;

const EXACT_CATEGORIES: ReadonlySet<string> = new Set([
  'infantry',
  'aircraft',
  'vehicle',
  'building',
  'default',
]);

export function inferGlbCategory(nameOrUrl: string): GlbAssetCategory {
  const s = (nameOrUrl || '').trim();
  if (!s) return 'default';
  const lc = s.toLowerCase();
  if (EXACT_CATEGORIES.has(lc)) return lc as GlbAssetCategory;
  if (INFANTRY_NAME_RE.test(s)) return 'infantry';
  if (AIRCRAFT_NAME_RE.test(s)) return 'aircraft';
  if (VEHICLE_NAME_RE.test(s)) return 'vehicle';
  if (BUILDING_NAME_RE.test(s)) return 'building';
  return 'default';
}

export type SizeMeasureAxis = 'height' | 'length';

export interface RealWorldSizeSpec {
  sizeM: number;
  axis: SizeMeasureAxis;
}

export interface RealWorldSizeEntry extends RealWorldSizeSpec {
  match: readonly string[];
}

/**
 * Explicit real-world dimensions table (1 Three.js unit = 1 real meter).
 * Matched case-insensitively by asset ID / filename substring BEFORE category defaults.
 */
export const REAL_WORLD_SIZE_M: readonly RealWorldSizeEntry[] = [
  {
    match: ['counter_terrorist', 'terrorist', 'inf:', 'squad', 'rifleman', 'rifle', 'infantry', 'soldier', 'trooper'],
    sizeM: 1.8,
    axis: 'height',
  },
  { match: ['bradley', 'bmp', 'ifv', 'apc'], sizeM: 6.5, axis: 'length' },
  { match: ['s400', 's-400'], sizeM: 13.5, axis: 'length' },
  { match: ['patriot', 'himars'], sizeM: 10.5, axis: 'length' },
  { match: ['ciws', 'phalanx'], sizeM: 4.7, axis: 'height' },
  { match: ['command_van', 'radar', 'soc'], sizeM: 8.0, axis: 'length' },
  { match: ['watchtower'], sizeM: 10.0, axis: 'height' },
  { match: ['shelter', 'hangar'], sizeM: 18.0, axis: 'length' },
  { match: ['ac130', 'c130'], sizeM: 29.8, axis: 'length' },
  { match: ['su27', 'su-27', 'su35', 'mig29'], sizeM: 21.9, axis: 'length' },
  { match: ['f22', 'f35'], sizeM: 18.9, axis: 'length' },
  { match: ['f16', 'f-16'], sizeM: 15.0, axis: 'length' },
  { match: ['biplane', 'sopwith'], sizeM: 6.0, axis: 'length' },
  { match: ['t90', 't-90', 'abrams', 'leopard', 'tank'], sizeM: 9.5, axis: 'length' },
];

const SHORT_BOUNDARY_TOKENS = new Set(['soc', 'bmp', 'ifv', 'apc', 'f16', 'f22', 'f35', 't90']);

function matchesRealWorldToken(textLc: string, token: string): boolean {
  if (SHORT_BOUNDARY_TOKENS.has(token)) {
    const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Require non-alphanumeric boundaries so e.g. "soc" matches "soc_radar" but not "socket"
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`).test(textLc);
  }
  return textLc.includes(token);
}

const SIZE_CALIBRATION_STORAGE_KEY = 'tac_studio_asset_size_calibration_v1';

export interface AssetSizeCalibration extends RealWorldSizeSpec {
  updatedAt: number;
}

export function normalizeCalibrationKey(idOrFilename: string): string {
  const raw = (idOrFilename || '').trim();
  if (!raw) return '';
  const stripped = raw.replace(/^imported:/i, '').trim();
  const base = stripped.split(/[/\\]/).pop() ?? stripped;
  return base.replace(/\.glb$/i, '').trim().toLowerCase();
}

function readCalibrationMap(): Record<string, AssetSizeCalibration> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(SIZE_CALIBRATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, AssetSizeCalibration>;
  } catch {
    return {};
  }
}

function writeCalibrationMap(map: Record<string, AssetSizeCalibration>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(SIZE_CALIBRATION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy failures gracefully
  }
}

export function getAssetSizeCalibration(idOrFilename: string): AssetSizeCalibration | null {
  const key = normalizeCalibrationKey(idOrFilename);
  if (!key) return null;
  const map = readCalibrationMap();
  const entry = map[key];
  if (
    entry &&
    typeof entry.sizeM === 'number' &&
    Number.isFinite(entry.sizeM) &&
    entry.sizeM > 0 &&
    (entry.axis === 'height' || entry.axis === 'length')
  ) {
    return entry;
  }
  return null;
}

export function setAssetSizeCalibration(idOrFilename: string, spec: RealWorldSizeSpec): void {
  const key = normalizeCalibrationKey(idOrFilename);
  if (!key || !Number.isFinite(spec.sizeM) || spec.sizeM <= 0) return;
  const map = readCalibrationMap();
  map[key] = {
    sizeM: spec.sizeM,
    axis: spec.axis === 'height' ? 'height' : 'length',
    updatedAt: Date.now(),
  };
  writeCalibrationMap(map);
}

export function clearAssetSizeCalibration(idOrFilename: string): void {
  const key = normalizeCalibrationKey(idOrFilename);
  if (!key) return;
  const map = readCalibrationMap();
  if (key in map) {
    delete map[key];
    writeCalibrationMap(map);
  }
}

export interface ResolvedSizeSpec extends RealWorldSizeSpec {
  source: 'calibration' | 'table' | 'category';
  useMaxDim?: boolean;
}

const MANIFEST_STORAGE_KEY_FOR_SCALE = 'director_studio_models_manifest_v1';

function readManifestSizeOverride(idOrFilename: string): AssetSizeCalibration | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  const key = normalizeCalibrationKey(idOrFilename);
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(MANIFEST_STORAGE_KEY_FOR_SCALE);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      models?: Record<string, { targetMeters?: number; axis?: SizeMeasureAxis; updatedAt?: number }>;
    };
    const entry = parsed?.models?.[key];
    if (
      entry &&
      typeof entry.targetMeters === 'number' &&
      Number.isFinite(entry.targetMeters) &&
      entry.targetMeters > 0 &&
      (entry.axis === 'height' || entry.axis === 'length')
    ) {
      return {
        sizeM: entry.targetMeters,
        axis: entry.axis,
        updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
      };
    }
  } catch {
    // Ignore storage parse failures
  }
  return null;
}

export function resolveRealWorldSizeSpec(
  idOrFilename?: string,
  category?: GlbAssetCategory | string,
): ResolvedSizeSpec {
  // 1) Persistent user localStorage / models_manifest.json calibration override
  if (idOrFilename) {
    const cal = getAssetSizeCalibration(idOrFilename);
    const man = readManifestSizeOverride(idOrFilename);
    if (cal && man) {
      const winner = man.updatedAt > cal.updatedAt ? man : cal;
      return { sizeM: winner.sizeM, axis: winner.axis, source: 'calibration' };
    }
    if (cal) {
      return { sizeM: cal.sizeM, axis: cal.axis, source: 'calibration' };
    }
    if (man) {
      return { sizeM: man.sizeM, axis: man.axis, source: 'calibration' };
    }
  }

  // 2) Explicit REAL_WORLD_SIZE_M table matched case-insensitively by id / filename substring
  const textLc = (idOrFilename || '').toLowerCase();
  if (textLc) {
    for (let i = 0; i < REAL_WORLD_SIZE_M.length; i++) {
      const entry = REAL_WORLD_SIZE_M[i];
      for (let j = 0; j < entry.match.length; j++) {
        if (matchesRealWorldToken(textLc, entry.match[j])) {
          return { sizeM: entry.sizeM, axis: entry.axis, source: 'table' };
        }
      }
    }
  }

  // 3) Category fallback defaults
  const cat: GlbAssetCategory = inferGlbCategory(category || idOrFilename || 'default');
  if (cat === 'infantry') return { sizeM: 1.8, axis: 'height', source: 'category' };
  if (cat === 'aircraft') return { sizeM: 14, axis: 'length', source: 'category' };
  if (cat === 'vehicle') return { sizeM: 6, axis: 'length', source: 'category' };
  if (cat === 'building') return { sizeM: 8, axis: 'height', source: 'category' };
  return { sizeM: 5, axis: 'length', source: 'category', useMaxDim: true };
}

export function measureObjectBoundsM(obj: THREE.Object3D): {
  heightM: number;
  lengthM: number;
  widthM: number;
  minY: number;
} {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) {
    return { heightM: 0, lengthM: 0, widthM: 0, minY: 0 };
  }
  const size = box.getSize(new THREE.Vector3());
  return {
    heightM: size.y,
    lengthM: Math.max(size.x, size.z),
    widthM: Math.min(size.x, size.z),
    minY: box.min.y,
  };
}

export interface FinalizeActorBoundsOptions {
  overrideSpec?: RealWorldSizeSpec;
  /** Align bottom (`box.min.y`) strictly to `y = 0` inside local wrapper (default true). */
  alignMinYToZero?: boolean;
  /** Center horizontal bounds (`x = 0`, `z = 0`) inside local wrapper (default true). */
  centerXZ?: boolean;
}

export interface FinalizeActorBoundsResult {
  scaleFactor: number;
  heightM: number;
  lengthM: number;
  widthM: number;
  minY: number;
  spec: ResolvedSizeSpec;
  innerGroup: THREE.Group;
}

function getOrCreateInnerScaleGroup(group: THREE.Group): THREE.Group {
  const existingGlb = group.getObjectByName('glb_norm_scale_group');
  if (existingGlb && existingGlb instanceof THREE.Group && existingGlb.parent === group) {
    return existingGlb;
  }
  const existingInner = group.getObjectByName('__rw_scale_inner');
  if (existingInner && existingInner instanceof THREE.Group && existingInner.parent === group) {
    return existingInner;
  }
  const inner = new THREE.Group();
  inner.name = '__rw_scale_inner';
  const toMove = group.children.filter((c) => !c.userData?.excludeFromBounds);
  for (let i = 0; i < toMove.length; i++) {
    inner.add(toMove[i]);
  }
  group.add(inner);
  return inner;
}

function computeModelBox3(root: THREE.Object3D, targetBox: THREE.Box3): THREE.Box3 {
  targetBox.makeEmpty();
  root.updateMatrixWorld(true);
  const childBox = new THREE.Box3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    if (mesh.userData?.excludeFromBounds || mesh.userData?.isCelInkEdge) return;
    let cur: THREE.Object3D | null = mesh;
    while (cur && cur !== root) {
      if (cur.userData?.excludeFromBounds) return;
      cur = cur.parent;
    }
    mesh.geometry.computeBoundingBox();
    if (!mesh.geometry.boundingBox) return;
    childBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
    targetBox.union(childBox);
  });
  return targetBox;
}

/**
 * Universal single post-spawn gate for EVERY asset (procedural, GLB, Asset Inspector,
 * mobile upload, and tacConsoleRunner SPAWN).
 *
 * - Keeps outer `group.scale` strictly at `(1, 1, 1)` (never fights animation/position parent).
 * - Resolves real-world target meters in strict priority:
 *   1) user `localStorage` / `models_manifest.json` override
 *   2) exact or substring match in `REAL_WORLD_SIZE_M` (1 unit = 1 meter)
 *   3) safe category fallback
 * - Uniformly scales the inner model wrapper ONCE, re-measures `Box3`, centers X/Z = 0,
 *   aligns `min.y = 0`, and tags `userData.scaleLocked = true` + `userData.worldBoxSize`.
 */
export function finalizeActorScaleAndBounds(
  group: THREE.Group,
  assetId: string,
  category?: GlbAssetCategory | string,
  options?: FinalizeActorBoundsOptions,
): FinalizeActorBoundsResult {
  const cat: GlbAssetCategory = inferGlbCategory(category || assetId || 'default');
  const spec: ResolvedSizeSpec = options?.overrideSpec
    ? {
        sizeM: options.overrideSpec.sizeM,
        axis: options.overrideSpec.axis,
        source: 'calibration',
      }
    : resolveRealWorldSizeSpec(assetId, cat);

  // Save outer animation/position transform so measurement & centering stay purely local
  const savedPos = group.position.clone();
  const savedQuat = group.quaternion.clone();
  const savedParent = group.parent;

  group.position.set(0, 0, 0);
  group.quaternion.identity();
  group.scale.set(1, 1, 1);

  const inner = getOrCreateInnerScaleGroup(group);
  inner.scale.set(1, 1, 1);
  inner.position.set(0, 0, 0);
  inner.rotation.set(0, 0, 0);
  if (savedParent) savedParent.updateMatrixWorld(true);
  else group.updateMatrixWorld(true);

  // For multi-soldier squads matching infantry tokens (inf:, squad, rifle, soldier, trooper),
  // scale EACH individual soldier to target height (1.8m) instead of scaling the whole squad box.
  const isInfantrySquadCheck =
    spec.axis === 'height' &&
    (cat === 'infantry' || INFANTRY_NAME_RE.test(assetId || ''));
  let individualSoldiers: THREE.Object3D[] = [];
  if (isInfantrySquadCheck) {
    inner.traverse((obj) => {
      if (obj !== inner && obj.userData?.isIndividualSoldier) {
        individualSoldiers.push(obj);
      }
    });
    if (individualSoldiers.length === 0 && /squad/i.test(assetId || '')) {
      const candidateRoot =
        inner.children.length === 1 && inner.children[0] instanceof THREE.Group
          ? inner.children[0]
          : inner;
      const groupKids = candidateRoot.children.filter((c) => {
        if (!(c instanceof THREE.Group)) return false;
        let hasMesh = false;
        c.traverse((m) => {
          if ((m as THREE.Mesh).isMesh) hasMesh = true;
        });
        return hasMesh;
      });
      if (groupKids.length >= 2) {
        individualSoldiers = groupKids;
      }
    }
  }

  let scaleFactor = 1;
  if (individualSoldiers.length >= 2) {
    let totalScale = 0;
    let counted = 0;
    const invParentMat = savedParent
      ? new THREE.Matrix4().copy(savedParent.matrixWorld).invert()
      : null;
    for (let i = 0; i < individualSoldiers.length; i++) {
      const sObj = individualSoldiers[i];
      sObj.scale.set(1, 1, 1);
      if (savedParent) savedParent.updateMatrixWorld(true);
      else group.updateMatrixWorld(true);
      const sRaw = computeModelBox3(sObj, new THREE.Box3());
      if (invParentMat && !sRaw.isEmpty()) sRaw.applyMatrix4(invParentMat);
      const sH = sRaw.isEmpty() ? 0 : sRaw.max.y - sRaw.min.y;
      const sf = sH > 1e-4 ? spec.sizeM / sH : 1;
      const safeSf = Number.isFinite(sf) && sf > 0 ? sf : 1;
      sObj.scale.setScalar(safeSf);
      totalScale += safeSf;
      counted++;
      if (savedParent) savedParent.updateMatrixWorld(true);
      else group.updateMatrixWorld(true);
      const sScaled = computeModelBox3(sObj, new THREE.Box3());
      if (invParentMat && !sScaled.isEmpty()) sScaled.applyMatrix4(invParentMat);
      if (!sScaled.isEmpty() && options?.alignMinYToZero !== false) {
        sObj.position.y -= sScaled.min.y;
      }
    }
    scaleFactor = counted > 0 ? totalScale / counted : 1;
    inner.scale.set(1, 1, 1);
    if (savedParent) savedParent.updateMatrixWorld(true);
    else group.updateMatrixWorld(true);
  } else {
    const rawBox = computeModelBox3(inner, new THREE.Box3());
    // Convert box from world space to parent-free local space when attached
    if (savedParent && !rawBox.isEmpty()) {
      const invParent = new THREE.Matrix4().copy(savedParent.matrixWorld).invert();
      rawBox.applyMatrix4(invParent);
    }
    const rawSize = rawBox.isEmpty()
      ? new THREE.Vector3(0, 0, 0)
      : rawBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z);

    if (maxDim > 0 && Number.isFinite(maxDim)) {
      const horizMax = Math.max(rawSize.x, rawSize.z);
      if (spec.axis === 'height') {
        scaleFactor = rawSize.y > 1e-4 ? spec.sizeM / rawSize.y : 1;
      } else if (spec.useMaxDim) {
        scaleFactor = spec.sizeM / maxDim;
      } else {
        scaleFactor = horizMax > 1e-4 ? spec.sizeM / horizMax : 1;
      }
    }
    if (!Number.isFinite(scaleFactor) || scaleFactor <= 0) {
      scaleFactor = 1;
    }

    inner.scale.setScalar(scaleFactor);
    if (savedParent) savedParent.updateMatrixWorld(true);
    else group.updateMatrixWorld(true);
  }

  const scaledBox = computeModelBox3(inner, new THREE.Box3());
  if (savedParent && !scaledBox.isEmpty()) {
    const invParent = new THREE.Matrix4().copy(savedParent.matrixWorld).invert();
    scaledBox.applyMatrix4(invParent);
  }
  if (!scaledBox.isEmpty()) {
    const center = scaledBox.getCenter(new THREE.Vector3());
    if (options?.centerXZ !== false) {
      inner.position.x -= center.x;
      inner.position.z -= center.z;
    }
    if (options?.alignMinYToZero !== false) {
      inner.position.y -= scaledBox.min.y;
    }
  }

  if (savedParent) savedParent.updateMatrixWorld(true);
  else group.updateMatrixWorld(true);

  const finalBox = computeModelBox3(inner, new THREE.Box3());
  if (savedParent && !finalBox.isEmpty()) {
    const invParent = new THREE.Matrix4().copy(savedParent.matrixWorld).invert();
    finalBox.applyMatrix4(invParent);
  }
  const finalSize = finalBox.isEmpty()
    ? new THREE.Vector3(0, 0, 0)
    : finalBox.getSize(new THREE.Vector3());
  const heightM = finalSize.y;
  const lengthM = Math.max(finalSize.x, finalSize.z);
  const widthM = Math.min(finalSize.x, finalSize.z);
  const minY = finalBox.isEmpty() ? 0 : finalBox.min.y;

  // Restore outer transform strictly with scale = (1, 1, 1)
  group.position.copy(savedPos);
  group.quaternion.copy(savedQuat);
  group.scale.set(1, 1, 1);
  if (savedParent) savedParent.updateMatrixWorld(true);
  else group.updateMatrixWorld(true);

  group.userData.scaleLocked = true;
  group.userData.worldBoxSize = {
    x: finalSize.x,
    y: finalSize.y,
    z: finalSize.z,
    widthM,
    heightM,
    lengthM,
  };
  group.userData.boundsM = { heightM, lengthM, widthM, minY };
  group.userData.sizeSpec = { sizeM: spec.sizeM, axis: spec.axis };
  group.userData.sizeSource = spec.source;
  group.userData.normScale = scaleFactor;

  return {
    scaleFactor,
    heightM,
    lengthM,
    widthM,
    minY,
    spec,
    innerGroup: inner,
  };
}

/**
 * Legacy-compatible wrapper delegating strictly to `finalizeActorScaleAndBounds`.
 */
export function applyRealWorldScaleToObject(
  obj: THREE.Object3D,
  idOrFilename: string,
  category?: GlbAssetCategory | string,
  options?: {
    overrideSpec?: RealWorldSizeSpec;
    skipCenterXZ?: boolean;
    preserveY?: boolean;
  },
): {
  scaleFactor: number;
  heightM: number;
  lengthM: number;
  spec: ResolvedSizeSpec;
} {
  if (obj instanceof THREE.Group) {
    const res = finalizeActorScaleAndBounds(obj, idOrFilename, category, {
      overrideSpec: options?.overrideSpec,
      centerXZ: !options?.skipCenterXZ,
      alignMinYToZero: !options?.preserveY,
    });
    return {
      scaleFactor: res.scaleFactor,
      heightM: res.heightM,
      lengthM: res.lengthM,
      spec: res.spec,
    };
  }
  const tempWrap = new THREE.Group();
  const parent = obj.parent;
  tempWrap.add(obj);
  const res = finalizeActorScaleAndBounds(tempWrap, idOrFilename, category, {
    overrideSpec: options?.overrideSpec,
    centerXZ: !options?.skipCenterXZ,
    alignMinYToZero: !options?.preserveY,
  });
  if (parent) parent.add(obj);
  return {
    scaleFactor: res.scaleFactor,
    heightM: res.heightM,
    lengthM: res.lengthM,
    spec: res.spec,
  };
}

export function isInfantryAssetName(nameOrUrl: string): boolean {
  return INFANTRY_NAME_RE.test(nameOrUrl || '');
}

export interface HeroGlbEntry {
  url: string;
  targetSize: number;
  yawOffsetRad?: number;
  /** Optional secondary GLB URL to try if primary is absent before procedural fallback. */
  fallbackUrl?: string;
}

/**
 * Single centralized per-asset yaw offset map aligning raw GLB nose/front to engine forward (+X).
 * Engine convention (tacDslCompiler.ts): E = 0 (+X), N = +PI/2 (-Z), W = PI (-X), S = -PI/2 (+Z).
 * Right-handed Y-up rotation around Y:
 *   raw +Z -> +X :  +Math.PI / 2
 *   raw -Z -> +X :  -Math.PI / 2
 *   raw -X -> +X :   Math.PI
 *   raw +X -> +X :   0
 * Add future GLBs here in one line to normalize orientation globally across every script/terrain.
 */
export const GLB_YAW_OFFSET_RAD: Record<string, number> = {
  '/models/f16_lowpoly.glb': Math.PI / 2, // cockpit/nose/Wheel0 at +Z, afterburner at -Z
  '/models/t90_tank.glb': Math.PI / 2, // main gun at +Z, Track R at -X, Track L at +X
  '/models/sherman_tank.glb': Math.PI / 2, // standard Z-forward tank
  '/models/s400_tel.glb': Math.PI, // Roue_Droite at -Z, Roue_Gauche at +Z -> raw -X
  '/models/ac130u_gunship.glb': Math.PI / 2, // tail fin at -Z, wingspan along X, nose at +Z
  '/models/frigate_gorshkov.glb': Math.PI / 2, // narrow pointed bow at +Z, flat stern at -Z
  '/models/submarine_typhoon.glb': Math.PI / 2, // rear fin Cube_1 at -Z, bow at +Z
  '/models/submarine_ohio.glb': -Math.PI / 2, // sail near -Z, stern fins at +Z
  '/models/fpv_drone.glb': 0, // elongated along +X
  '/models/fighter_jet.glb': Math.PI / 2, // standard Z-forward fighter
  '/models/flak_88.glb': Math.PI / 2, // standard Z-forward gun
  '/models/soldier_squad.glb': Math.PI / 2, // standard Z-forward infantry
  '/models/counter_strike_source_counter_terrorist.glb': Math.PI / 2,
  '/models/css_terrorist.glb': Math.PI / 2,
};

const YAW_CALIBRATION_STORAGE_KEY = 'tac_studio_asset_yaw_calibration_v1';

interface StoredYawEntry {
  yawOffsetRad: number;
  updatedAt: number;
}

function readYawCalibrationMap(): Record<string, StoredYawEntry> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(YAW_CALIBRATION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, StoredYawEntry>;
  } catch {
    return {};
  }
}

function writeYawCalibrationMap(map: Record<string, StoredYawEntry>): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(YAW_CALIBRATION_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

export function getRuntimeYawOffset(urlOrAsset: string): number | null {
  const key = normalizeCalibrationKey(urlOrAsset);
  if (!key) return null;
  const map = readYawCalibrationMap();
  const entry = map[key];
  if (entry && typeof entry.yawOffsetRad === 'number' && Number.isFinite(entry.yawOffsetRad)) {
    return entry.yawOffsetRad;
  }
  return null;
}

export function setRuntimeYawOffset(urlOrAsset: string, yawOffsetRad: number): void {
  const key = normalizeCalibrationKey(urlOrAsset);
  if (!key || !Number.isFinite(yawOffsetRad)) return;
  // Normalize into [-PI, PI] cleanly while keeping exact right-angle increments
  let norm = yawOffsetRad % (Math.PI * 2);
  if (norm < 0) norm += Math.PI * 2;
  const map = readYawCalibrationMap();
  map[key] = { yawOffsetRad: norm, updatedAt: Date.now() };
  writeYawCalibrationMap(map);
}

export function clearRuntimeYawOffset(urlOrAsset: string): void {
  const key = normalizeCalibrationKey(urlOrAsset);
  if (!key) return;
  const map = readYawCalibrationMap();
  if (key in map) {
    delete map[key];
    writeYawCalibrationMap(map);
  }
}

export function resolveGlbYawOffsetRad(urlOrAsset: string, explicitOffset?: number): number {
  if (explicitOffset !== undefined) return explicitOffset;
  const runtimeYaw = getRuntimeYawOffset(urlOrAsset);
  if (runtimeYaw !== null) return runtimeYaw;
  if (urlOrAsset in GLB_YAW_OFFSET_RAD) return GLB_YAW_OFFSET_RAD[urlOrAsset];
  const base = urlOrAsset.split('/').pop() ?? urlOrAsset;
  const clean = base.replace(/\.glb$/i, '').trim();
  const byFile = `/models/${clean}.glb`;
  if (byFile in GLB_YAW_OFFSET_RAD) return GLB_YAW_OFFSET_RAD[byFile];
  return 0;
}

let manifestLoadPromise: Promise<number> | null = null;

/**
 * Silently fetch `/models/models_manifest.json` (ignoring 404/SPA HTML fallback) and
 * hydrate verified yaw/size calibrations across devices.
 */
export function loadModelsManifestFromServer(
  manifestUrl = '/models/models_manifest.json',
): Promise<number> {
  if (typeof window === 'undefined') return Promise.resolve(0);
  if (manifestLoadPromise) return manifestLoadPromise;
  manifestLoadPromise = (async () => {
    try {
      const res = await fetch(manifestUrl, { cache: 'no-cache' });
      if (!res.ok) return 0;
      const contentType = res.headers.get('content-type') ?? '';
      if (contentType.includes('text/html')) return 0;
      const json = (await res.json()) as {
        models?: Record<
          string,
          {
            yawOffset?: number;
            targetMeters?: number;
            axis?: SizeMeasureAxis;
            category?: GlbAssetCategory;
            updatedAt?: number;
          }
        >;
      };
      const models = json?.models;
      if (!models || typeof models !== 'object') return 0;
      const yawMap = readYawCalibrationMap();
      const sizeMap = readCalibrationMap();
      let applied = 0;
      for (const [rawKey, entry] of Object.entries(models)) {
        const key = normalizeCalibrationKey(rawKey);
        if (!key || !entry || typeof entry !== 'object') continue;
        const remoteTs = typeof entry.updatedAt === 'number' ? entry.updatedAt : 0;
        if (typeof entry.yawOffset === 'number' && Number.isFinite(entry.yawOffset)) {
          const localYaw = yawMap[key];
          if (!localYaw || remoteTs > (localYaw.updatedAt ?? 0)) {
            let norm = entry.yawOffset % (Math.PI * 2);
            if (norm < 0) norm += Math.PI * 2;
            yawMap[key] = { yawOffsetRad: norm, updatedAt: remoteTs || Date.now() };
            applied++;
          }
        }
        if (
          typeof entry.targetMeters === 'number' &&
          Number.isFinite(entry.targetMeters) &&
          entry.targetMeters > 0
        ) {
          const localSize = sizeMap[key];
          if (!localSize || remoteTs > (localSize.updatedAt ?? 0)) {
            sizeMap[key] = {
              sizeM: entry.targetMeters,
              axis: entry.axis === 'height' ? 'height' : 'length',
              updatedAt: remoteTs || Date.now(),
            };
          }
        }
      }
      if (applied > 0) writeYawCalibrationMap(yawMap);
      writeCalibrationMap(sizeMap);
      return applied;
    } catch {
      return 0;
    }
  })();
  return manifestLoadPromise;
}

export const HERO_GLB_REGISTRY: Record<string, HeroGlbEntry> = {
  s400: { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/s400_tel.glb'] },
  s400_tel: { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/s400_tel.glb'] },
  sam: { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/s400_tel.glb'] },
  tel: { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/s400_tel.glb'] },
  'v48:s400_erector_tel': { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/s400_tel.glb'] },

  tank: { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/t90_tank.glb'] },
  mbt: { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/t90_tank.glb'] },
  t90_tank: { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/t90_tank.glb'] },
  t90: { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/t90_tank.glb'] },
  't-90': { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/t90_tank.glb'] },
  sherman_tank: { url: '/models/sherman_tank.glb', targetSize: 3.4, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/sherman_tank.glb'] },
  'v41:ww2_sherman_tank': { url: '/models/sherman_tank.glb', targetSize: 3.4, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/sherman_tank.glb'] },
  'v44:ww2_sherman_silhouette': { url: '/models/sherman_tank.glb', targetSize: 3.4, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/sherman_tank.glb'] },

  ac130: { url: '/models/ac130u_gunship.glb', targetSize: 6.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/ac130u_gunship.glb'] },
  ac130u: { url: '/models/ac130u_gunship.glb', targetSize: 6.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/ac130u_gunship.glb'] },
  ac130u_gunship: { url: '/models/ac130u_gunship.glb', targetSize: 6.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/ac130u_gunship.glb'] },
  gunship: { url: '/models/ac130u_gunship.glb', targetSize: 6.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/ac130u_gunship.glb'] },

  trooper: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  'inf:rifleman': { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  'inf:squad_silhouette_rifle': { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  rifleman: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  soldier: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  infantry: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  counter_terrorist: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  counter_strike_source_counter_terrorist: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  ct: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  swat: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  marine: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  blue_soldier: { url: '/models/counter_strike_source_counter_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/counter_strike_source_counter_terrorist.glb'] },
  terrorist: { url: '/models/css_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/css_terrorist.glb'] },
  css_terrorist: { url: '/models/css_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/css_terrorist.glb'] },
  insurgent: { url: '/models/css_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/css_terrorist.glb'] },
  opfor: { url: '/models/css_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/css_terrorist.glb'] },
  red_soldier: { url: '/models/css_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/css_terrorist.glb'] },
  guerilla: { url: '/models/css_terrorist.glb', targetSize: INFANTRY_TARGET_HEIGHT, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/css_terrorist.glb'] },

  flak_88: { url: '/models/flak_88.glb', targetSize: 3.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/flak_88.glb'] },
  'v44:ww2_flak_88_emplacement': { url: '/models/flak_88.glb', targetSize: 3.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/flak_88.glb'] },

  fighter_jet: { url: '/models/fighter_jet.glb', fallbackUrl: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/fighter_jet.glb'] },
  jet: { url: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/f16_lowpoly.glb'] },
  f16: { url: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/f16_lowpoly.glb'] },
  'f-16': { url: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/f16_lowpoly.glb'] },
  f16_lowpoly: { url: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/f16_lowpoly.glb'] },
  fighter_jet_pack: { url: '/models/fighter_jet_pack.glb', targetSize: 6.5, yawOffsetRad: 0 },
  strike_fighters_tanks_pack: { url: '/models/strike_fighters_tanks_pack.glb', targetSize: 6.5, yawOffsetRad: 0 },

  drone: { url: '/models/fpv_drone.glb', targetSize: 1.4, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/fpv_drone.glb'] },
  fpv_drone: { url: '/models/fpv_drone.glb', targetSize: 1.4, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/fpv_drone.glb'] },
  frigate: { url: '/models/frigate_gorshkov.glb', targetSize: 8.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/frigate_gorshkov.glb'] },
  frigate_gorshkov: { url: '/models/frigate_gorshkov.glb', targetSize: 8.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/frigate_gorshkov.glb'] },
  gorshkov: { url: '/models/frigate_gorshkov.glb', targetSize: 8.5, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/frigate_gorshkov.glb'] },
  submarine: { url: '/models/submarine_typhoon.glb', targetSize: 9.0, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/submarine_typhoon.glb'] },
  sub: { url: '/models/submarine_typhoon.glb', targetSize: 9.0, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/submarine_typhoon.glb'] },
  submarine_typhoon: { url: '/models/submarine_typhoon.glb', targetSize: 9.0, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/submarine_typhoon.glb'] },
  typhoon: { url: '/models/submarine_typhoon.glb', targetSize: 9.0, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/submarine_typhoon.glb'] },
  submarine_ohio: { url: '/models/submarine_ohio.glb', targetSize: 8.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/submarine_ohio.glb'] },
  ohio: { url: '/models/submarine_ohio.glb', targetSize: 8.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/submarine_ohio.glb'] },

  rock: { url: '/models/rocks_stylized_pack.glb', targetSize: 2.2, yawOffsetRad: 0 },
  rocks: { url: '/models/rocks_stylized_pack.glb', targetSize: 2.2, yawOffsetRad: 0 },
  boulder: { url: '/models/rocks_stylized_pack.glb', targetSize: 2.2, yawOffsetRad: 0 },
  rocks_stylized_pack: { url: '/models/rocks_stylized_pack.glb', targetSize: 2.4, yawOffsetRad: 0 },
  city_buildings_lowpoly: { url: '/models/city_buildings_lowpoly.glb', targetSize: 12.0, yawOffsetRad: 0 },
  city_buildings: { url: '/models/city_buildings_lowpoly.glb', targetSize: 12.0, yawOffsetRad: 0 },
  simple_bullets: { url: '/models/simple_bullets.glb', targetSize: 1.0, yawOffsetRad: 0 },

  soldier_squad: { url: '/models/soldier_squad.glb', targetSize: 2.2, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/soldier_squad.glb'] },
  'v41:ww2_prop_fighter': { url: '/models/fighter_jet.glb', fallbackUrl: '/models/f16_lowpoly.glb', targetSize: 4.8, yawOffsetRad: GLB_YAW_OFFSET_RAD['/models/fighter_jet.glb'] },
};

export function resolveHeroGlbEntry(
  catalogId: string,
  team?: 'blue' | 'red' | 'prop',
): HeroGlbEntry | null {
  const clean = catalogId.replace(/\.glb$/i, '').trim();
  const lc = clean.toLowerCase();

  // Route generic infantry cleanly to team-matched CS:S soldier GLBs
  if (
    team === 'red' &&
    (lc === 'trooper' ||
      lc === 'inf:rifleman' ||
      lc === 'rifleman' ||
      lc === 'soldier' ||
      lc === 'infantry' ||
      lc.includes('terrorist') ||
      lc.includes('insurgent') ||
      lc.includes('opfor'))
  ) {
    return HERO_GLB_REGISTRY.css_terrorist;
  }
  if (
    lc === 'trooper' ||
    lc === 'inf:rifleman' ||
    lc === 'rifleman' ||
    lc === 'soldier' ||
    lc === 'infantry' ||
    lc.includes('counter_terrorist') ||
    lc === 'ct' ||
    lc.includes('swat')
  ) {
    return HERO_GLB_REGISTRY.counter_strike_source_counter_terrorist;
  }

  if (HERO_GLB_REGISTRY[catalogId]) return HERO_GLB_REGISTRY[catalogId];
  if (HERO_GLB_REGISTRY[clean]) return HERO_GLB_REGISTRY[clean];
  if (HERO_GLB_REGISTRY[lc]) return HERO_GLB_REGISTRY[lc];
  const shortKey = catalogId.includes(':') ? catalogId.split(':').slice(1).join(':') : catalogId;
  if (HERO_GLB_REGISTRY[shortKey]) return HERO_GLB_REGISTRY[shortKey];
  if (HERO_GLB_REGISTRY[shortKey.toLowerCase()]) return HERO_GLB_REGISTRY[shortKey.toLowerCase()];
  return null;
}

// ============================================================================
// Prototype Caches (zero repeat fetches, silent 404/SPA fallback handling)
// ============================================================================

const runtimeGlbBlobUrls = new Map<string, string>();

/**
 * Register a user-uploaded .glb ArrayBuffer/File immediately into the in-memory unified
 * asset resolver so it is callable in TAC-DSL (`SPAWN X | <name> | ...`) right away.
 */
export function registerRuntimeGlb(
  fileName: string,
  bytes: ArrayBuffer,
  explicitTargetSize?: number,
): { key: string; url: string } {
  const cleanName = (fileName.split(/[/\\]/).pop() ?? 'custom_model.glb')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_');
  const key = cleanName.replace(/\.glb$/i, '').toLowerCase();
  const virtualUrl = `/models/${cleanName.toLowerCase().endsWith('.glb') ? cleanName : `${cleanName}.glb`}`;

  const existingBlob = runtimeGlbBlobUrls.get(virtualUrl);
  if (existingBlob && typeof URL !== 'undefined') {
    URL.revokeObjectURL(existingBlob);
  }
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'model/gltf-binary' }));
  runtimeGlbBlobUrls.set(virtualUrl, blobUrl);
  missingUrls.delete(virtualUrl);
  prototypeCache.delete(virtualUrl);

  const isInfantry = isInfantryAssetName(cleanName);
  const targetSize = explicitTargetSize ?? (isInfantry ? INFANTRY_TARGET_HEIGHT : 3.6);
  const entry: HeroGlbEntry = {
    url: virtualUrl,
    targetSize,
    yawOffsetRad: resolveGlbYawOffsetRad(virtualUrl),
  };
  HERO_GLB_REGISTRY[key] = entry;
  HERO_GLB_REGISTRY[cleanName] = entry;
  HERO_GLB_REGISTRY[cleanName.replace(/\.glb$/i, '')] = entry;
  return { key, url: virtualUrl };
}

export function listRuntimeGlbKeys(): string[] {
  return Array.from(runtimeGlbBlobUrls.keys()).map(
    (u) => (u.split('/').pop() ?? u).replace(/\.glb$/i, ''),
  );
}

export function isRuntimeGlbUrl(url: string): boolean {
  return runtimeGlbBlobUrls.has(url);
}

export function isGlbUrlMarkedMissing(url: string): boolean {
  if (!url) return false;
  if (prototypeCache.has(url) || runtimeGlbBlobUrls.has(url)) {
    missingUrls.delete(url);
    return false;
  }
  return missingUrls.has(url);
}

export function isGlbUrlLoaded(url: string): boolean {
  if (!url) return false;
  return prototypeCache.has(url) || runtimeGlbBlobUrls.has(url);
}

export function resolveGlbFetchUrl(url: string): string {
  return runtimeGlbBlobUrls.get(url) ?? url;
}

export async function checkGlbUrlAvailable(url: string): Promise<boolean> {
  if (!url) return false;
  const fetchUrl = resolveGlbFetchUrl(url);
  if (isGlbUrlLoaded(url) || isGlbUrlLoaded(fetchUrl)) {
    missingUrls.delete(url);
    return true;
  }
  if (inflightCache.has(url)) {
    const loaded = await inflightCache.get(url);
    return Boolean(loaded);
  }
  if (typeof fetch === 'undefined') return true;
  try {
    const head = await fetch(fetchUrl, { method: 'HEAD' });
    if (hasRealGlbResponse(head)) {
      missingUrls.delete(url);
      return true;
    }
  } catch {
    // Some static servers/proxies reject HEAD; fall through to Range GET probe
  }
  try {
    const get = await fetch(fetchUrl, {
      method: 'GET',
      headers: { Range: 'bytes=0-31' },
    });
    if (hasRealGlbResponse(get)) {
      missingUrls.delete(url);
      return true;
    }
  } catch {
    // Fall through cleanly
  }
  return false;
}

interface GlbPrototypeEntry {
  scene: THREE.Object3D;
  animations: THREE.AnimationClip[];
  category: GlbAssetCategory;
  rawSize: THREE.Vector3;
}

const glbLoader = new GLTFLoader();
const prototypeCache = new Map<string, GlbPrototypeEntry>();
const inflightCache = new Map<string, Promise<GlbPrototypeEntry | null>>();
const missingUrls = new Set<string>();
const sharedOutlineMat = new THREE.LineBasicMaterial({
  color: 0x0b1117,
  transparent: true,
  opacity: 0.72,
});

function hasRealGlbResponse(res: Response): boolean {
  if (!res.ok) return false;
  const ct = (res.headers.get('content-type') ?? '').toLowerCase();
  // Vite SPA dev/preview returns index.html (200 OK) for missing files under /models/
  if (ct.includes('text/html')) return false;
  return true;
}

/**
 * Apply crisp cel-ink visual treatment to every mesh inside a loaded GLB while
 * preserving original PBR albedo/camo textures (`map`) and enabling shadows.
 */
export function applyCelInkTreatment(root: THREE.Object3D, edgeThresholdDeg = 28): void {
  const meshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (m.isMesh && m.geometry) meshes.push(m);
  });

  for (const mesh of meshes) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (srcMat && 'color' in srcMat) {
      const std = srcMat as THREE.MeshStandardMaterial;
      const baseColor = std.color ? std.color.clone() : new THREE.Color(0xcbd5e1);
      // Lift very dark PBR hulls slightly so silhouettes never crush to pure black
      const hsl = { h: 0, s: 0, l: 0 };
      baseColor.getHSL(hsl);
      if (hsl.l < 0.14 && !std.map) {
        baseColor.setHSL(hsl.h, hsl.s, 0.22);
      }

      const toonMat = makeCelToonMaterial(baseColor, {
        map: std.map ?? null,
        emissive: std.emissive ? std.emissive.clone() : undefined,
        emissiveIntensity: std.emissive ? Math.min(0.6, std.emissiveIntensity ?? 0) : 0,
        transparent: Boolean(std.transparent),
        opacity: std.opacity ?? 1,
        side: std.side ?? THREE.FrontSide,
        depthWrite: std.depthWrite ?? true,
      });
      if (std.alphaTest && std.alphaTest > 0) {
        toonMat.alphaTest = std.alphaTest;
      }
      mesh.material = toonMat;
    }

    // Add crisp cel-ink EdgesGeometry linework (avoid duplicate outlines on clones)
    if (!mesh.userData.__celInkOutlined) {
      const edgeGeo = new THREE.EdgesGeometry(mesh.geometry, edgeThresholdDeg);
      const edges = new THREE.LineSegments(edgeGeo, sharedOutlineMat);
      edges.userData.isCelInkEdge = true;
      edges.userData.excludeFromBounds = true;
      mesh.add(edges);
      mesh.userData.__celInkOutlined = true;
    }
  }
}

const EMBEDDED_FLASH_NAME_RE =
  /(barrel_fx_rig|muzzle_?flash|blast_?cone|tracer_?glow|gun_?flash|flash_?cone|flame)/i;

/**
 * Find and hide any embedded muzzle flash, blast cone, tracer glow, or flame child meshes
 * so they never remain baked/glued onto hull or barrel skins outside strict firing windows.
 */
export function hideEmbeddedFlashChildren(root: THREE.Object3D): THREE.Object3D[] {
  const hidden: THREE.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.name === 'muzzle_anchor') return;
    if (EMBEDDED_FLASH_NAME_RE.test(obj.name || '') || obj.userData?.isEmbeddedFlash) {
      obj.visible = false;
      obj.userData.isEmbeddedFlash = true;
      hidden.push(obj);
    }
  });
  return hidden;
}

export interface NormalizeGlbOptions {
  /** Human-readable model name/url used for REAL_WORLD_SIZE_M, [NORM], and [autoRig] logs. */
  name?: string;
  /** Per-asset yaw correction applied to inner scene to align front with +X. */
  yawOffsetRad?: number;
  /** Whether to apply cel-ink toon + edge outline treatment (default true). */
  applyCelInk?: boolean;
  /** Pre-measured raw Box3 size (used when normalizing a pre-processed prototype clone). */
  rawSizeOverride?: THREE.Vector3;
  /** Explicit real-world size override (bypasses lookup table/category defaults). */
  overrideSpec?: RealWorldSizeSpec;
}

export type GlbIdleFn = (
  t: number,
  dt?: number,
  opts?: { skipRotors?: boolean },
) => void;

const loggedNormNames = new Set<string>();

function shortNormLabel(name?: string): string {
  if (!name) return 'glb_model';
  const base = name.split(/[/\\]/).pop() ?? name;
  return base.replace(/\.glb$/i, '').trim() || 'glb_model';
}

function logNormOnce(
  name: string | undefined,
  rawSize: THREE.Vector3,
  scaleFactor: number,
  spec: ResolvedSizeSpec,
): void {
  const label = shortNormLabel(name);
  if (loggedNormNames.has(label)) return;
  loggedNormNames.add(label);
  const rx = rawSize.x.toFixed(2);
  const ry = rawSize.y.toFixed(2);
  const rz = rawSize.z.toFixed(2);
  console.log(
    `[NORM] ${label} raw=(${rx},${ry},${rz}) -> scale=${scaleFactor.toFixed(4)} (${spec.axis}=${spec.sizeM}m via ${spec.source})`,
  );
}

/**
 * Shared normalization pipeline for ALL GLB imports (`loadHeroGlb`, `Asset Inspector`,
 * and mobile `Import .glb`):
 * - Resolves target real-world meters via `localStorage` calibration -> `REAL_WORLD_SIZE_M`
 *   case-insensitive substring table -> category defaults (1 Three.js unit = 1 real meter).
 * - Resets scale to (1, 1, 1) and calls `updateMatrixWorld(true)` before measuring Box3.
 * - Wraps in a clean parent THREE.Group (`scale = 1`, `pos = 0`) holding an inner
 *   `scaleGroup` centered on X/Z = 0 and grounded flush at `box.min.y === 0`.
 * - Plays embedded idle/default AnimationClip via THREE.AnimationMixer when present,
 *   or attaches gentle procedural idle life (`wrapper.userData.idle`).
 */
export function normalizeImportedGlb(
  gltf: { scene: THREE.Object3D; animations?: THREE.AnimationClip[] },
  category?: GlbAssetCategory | string,
  options?: NormalizeGlbOptions,
): THREE.Group {
  const cat: GlbAssetCategory = inferGlbCategory(
    category || options?.name || 'default',
  );
  const inner = gltf.scene;
  const yawOffsetRad = options?.yawOffsetRad ?? 0;

  // Measure raw bounds before yaw/scale for accurate [NORM] diagnostics
  inner.scale.set(1, 1, 1);
  inner.updateMatrixWorld(true);
  const preBox = new THREE.Box3().setFromObject(inner);
  const rawSize = options?.rawSizeOverride
    ? options.rawSizeOverride.clone()
    : preBox.isEmpty()
      ? new THREE.Vector3(0, 0, 0)
      : preBox.getSize(new THREE.Vector3());

  const baseInnerYaw = inner.rotation.y;
  let currentYawOffsetRad = yawOffsetRad;
  if (yawOffsetRad !== 0) {
    inner.rotation.y = baseInnerYaw + yawOffsetRad;
  }
  inner.updateMatrixWorld(true);

  // Clean outer wrapper keeps identity transform so callers can safely set position/rotation
  const wrapper = new THREE.Group();
  wrapper.name = 'glb_unit_wrapper';

  const scaleGroup = new THREE.Group();
  scaleGroup.name = 'glb_norm_scale_group';
  scaleGroup.add(inner);
  wrapper.add(scaleGroup);

  const basePos = new THREE.Vector3();
  const baseRot = new THREE.Euler();
  let baseScale = 1;
  let baseMinYLocal = 0;

  const applyScaleAndGround = (overrideSpec?: RealWorldSizeSpec) => {
    const fin = finalizeActorScaleAndBounds(wrapper, options?.name || cat, cat, {
      overrideSpec,
      alignMinYToZero: true,
      centerXZ: true,
    });
    baseMinYLocal = fin.scaleFactor > 0 ? scaleGroup.position.y / fin.scaleFactor : 0;
    basePos.copy(scaleGroup.position);
    baseRot.copy(scaleGroup.rotation);
    baseScale = scaleGroup.scale.x;
    return {
      scaleFactor: fin.scaleFactor,
      spec: fin.spec,
      boundsM: {
        heightM: fin.heightM,
        lengthM: fin.lengthM,
        widthM: fin.widthM,
        minY: fin.minY,
      },
    };
  };

  const initial = applyScaleAndGround(options?.overrideSpec);
  logNormOnce(options?.name, rawSize, initial.scaleFactor, initial.spec);

  hideEmbeddedFlashChildren(wrapper);
  if (options?.applyCelInk !== false) {
    applyCelInkTreatment(wrapper, 28);
  }
  wrapper.updateMatrixWorld(true);

  const rig: AutoRigMap = bindAutoRig(wrapper);
  if (options?.name) logAutoRigOnce(options.name, rig);

  const clips = gltf.animations ?? [];
  wrapper.userData.category = cat;
  wrapper.userData.normName = options?.name ?? '';
  wrapper.userData.rawSize = { x: rawSize.x, y: rawSize.y, z: rawSize.z };
  wrapper.userData.autoRig = rig;
  wrapper.userData.clipCount = clips.length;
  wrapper.userData.yawOffsetRad = currentYawOffsetRad;
  wrapper.userData.recalibrate = (spec?: RealWorldSizeSpec) => applyScaleAndGround(spec);
  wrapper.userData.setYawOffset = (nextYawRad: number, specOverride?: RealWorldSizeSpec) => {
    currentYawOffsetRad = nextYawRad;
    inner.rotation.y = baseInnerYaw + nextYawRad;
    inner.updateMatrixWorld(true);
    wrapper.userData.yawOffsetRad = nextYawRad;
    return applyScaleAndGround(
      specOverride ?? (wrapper.userData.sizeSpec as RealWorldSizeSpec | undefined),
    );
  };

  if (clips.length > 0) {
    const clip =
      clips.find((c) => /idle|stand|breath|default/i.test(c.name)) ?? clips[0];
    const mixer = new THREE.AnimationMixer(inner);
    const action = mixer.clipAction(clip);
    action.play();
    const clipDur = Math.max(0.01, clip.duration || 1);
    wrapper.userData.mixer = mixer;
    wrapper.userData.activeClipName = clip.name;
    wrapper.userData.activeClipDuration = clipDur;
    const idleFn: GlbIdleFn = (t: number, dt?: number) => {
      if (dt !== undefined && dt >= 0) {
        mixer.update(dt);
      } else {
        mixer.setTime(((t % clipDur) + clipDur) % clipDur);
      }
    };
    wrapper.userData.idle = idleFn;
  } else {
    const idleFn: GlbIdleFn = (t: number, _dt?: number, opts?: { skipRotors?: boolean }) => {
      if (cat === 'infantry') {
        const breath = Math.sin(t * 2.2) * 0.018;
        const sway = Math.sin(t * 1.4) * 0.016;
        scaleGroup.scale.set(
          baseScale * (1 - breath * 0.25),
          baseScale * (1 + breath),
          baseScale * (1 - breath * 0.25),
        );
        // Keep feet planted strictly flush on y = 0 while chest rises on inhale
        scaleGroup.position.y = baseMinYLocal * scaleGroup.scale.y;
        scaleGroup.rotation.z = baseRot.z + sway;
        scaleGroup.rotation.x = baseRot.x + Math.cos(t * 1.1) * 0.01;
      } else if (cat === 'vehicle') {
        // Subtle diesel/turbine engine hum & suspension micro-bob
        scaleGroup.position.y = basePos.y + Math.sin(t * 18.0) * 0.012;
        scaleGroup.rotation.z = baseRot.z + Math.sin(t * 11.0) * 0.003;
      } else if (cat === 'aircraft') {
        // Slight airframe hover/airflow drift + rotor spin when rotor sub-meshes exist
        scaleGroup.position.y = basePos.y + Math.sin(t * 1.6) * 0.09;
        scaleGroup.rotation.x = baseRot.x + Math.sin(t * 0.9) * 0.022;
        scaleGroup.rotation.z = baseRot.z + Math.cos(t * 1.1) * 0.028;
        if (!opts?.skipRotors && rig.rotors.length > 0) {
          for (let r = 0; r < rig.rotors.length; r++) {
            const ref = rig.rotors[r];
            const spinRate = ref.axisHint === 'y' ? 18 : 28;
            ref.node.rotation[ref.axisHint] = ref.origRot[ref.axisHint] + t * spinRate;
          }
        }
      } else if (!opts?.skipRotors && rig.rotors.length > 0) {
        for (let r = 0; r < rig.rotors.length; r++) {
          const ref = rig.rotors[r];
          const spinRate = ref.axisHint === 'y' ? 14 : 22;
          ref.node.rotation[ref.axisHint] = ref.origRot[ref.axisHint] + t * spinRate;
        }
      }
    };
    wrapper.userData.idle = idleFn;
  }

  return wrapper;
}

const loggedFallbackUrls = new Set<string>();

function logGlbFallbackOnce(url: string, reason: string): void {
  if (loggedFallbackUrls.has(url)) return;
  loggedFallbackUrls.add(url);
  console.debug(`[assetResolver] ${url} (${reason}) — using procedural fallback`);
}

function instantiatePrototype(
  proto: GlbPrototypeEntry,
  url: string,
  yawOffsetRad: number,
  sizeKey?: string,
): THREE.Group {
  const clonedScene =
    proto.animations.length > 0
      ? SkeletonUtils.clone(proto.scene)
      : proto.scene.clone(true);
  const effectiveName = sizeKey && sizeKey.trim().length > 0 ? sizeKey : url;
  const effectiveCat = inferGlbCategory(effectiveName) !== 'default'
    ? inferGlbCategory(effectiveName)
    : proto.category;
  return normalizeImportedGlb(
    { scene: clonedScene, animations: proto.animations },
    effectiveCat,
    {
      name: effectiveName,
      yawOffsetRad,
      applyCelInk: false, // prototype already has cel-ink treatment & edges
      rawSizeOverride: proto.rawSize,
    },
  );
}

/**
 * Load a `.glb` hero model, cache its raw cel-ink prototype + animations, and return
 * a fresh normalized clone routed through `normalizeImportedGlb` facing +X.
 * Returns `null` cleanly (with one deduplicated debug fallback log) on 404 or SPA HTML fallback.
 */
export async function loadHeroGlb(
  url: string,
  _targetSize?: number,
  yawOffsetRad?: number,
  sizeKey?: string,
): Promise<THREE.Group | null> {
  if (typeof window === 'undefined' || !url) return null;
  if (missingUrls.has(url)) return null;

  const resolvedYaw = resolveGlbYawOffsetRad(url, yawOffsetRad);

  const cached = prototypeCache.get(url);
  if (cached) {
    return instantiatePrototype(cached, url, resolvedYaw, sizeKey);
  }

  let pending = inflightCache.get(url);
  if (!pending) {
    pending = (async () => {
      try {
        const runtimeBlobUrl = runtimeGlbBlobUrls.get(url);
        const fetchUrl = resolveGlbFetchUrl(url);
        if (!runtimeBlobUrl) {
          const ok = await checkGlbUrlAvailable(url);
          if (!ok) {
            missingUrls.add(url);
            logGlbFallbackOnce(url, 'unavailable');
            return null;
          }
        }
        const gltf = await glbLoader.loadAsync(fetchUrl);
        gltf.scene.updateMatrixWorld(true);
        const rawBox = new THREE.Box3().setFromObject(gltf.scene);
        const rawSize = rawBox.isEmpty()
          ? new THREE.Vector3(0, 0, 0)
          : rawBox.getSize(new THREE.Vector3());

        hideEmbeddedFlashChildren(gltf.scene);
        applyCelInkTreatment(gltf.scene, 28);
        gltf.scene.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.userData.__sharedGlbProto = true;
          if (m.material) {
            const list = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of list) mat.userData.__sharedGlbProto = true;
          }
        });

        const entry: GlbPrototypeEntry = {
          scene: gltf.scene,
          animations: gltf.animations ?? [],
          category: inferGlbCategory(url),
          rawSize,
        };
        prototypeCache.set(url, entry);
        return entry;
      } catch (err) {
        missingUrls.add(url);
        logGlbFallbackOnce(url, err instanceof Error ? err.message : 'load failed');
        return null;
      } finally {
        inflightCache.delete(url);
      }
    })();
    inflightCache.set(url, pending);
  }

  const proto = await pending;
  if (!proto) return null;
  return instantiatePrototype(proto, url, resolvedYaw, sizeKey);
}

/**
 * Parse a user-picked local `.glb` File (Stage Lab "Import .glb" tester)
 * directly from disk via the shared `normalizeImportedGlb` pipeline.
 */
export async function loadHeroGlbFromFile(
  file: File,
  _targetSize?: number,
  yawOffsetRad?: number,
): Promise<THREE.Group> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const gltf = await glbLoader.loadAsync(objectUrl);
    const resolvedYaw = resolveGlbYawOffsetRad(file.name, yawOffsetRad);
    const category = inferGlbCategory(file.name);
    return normalizeImportedGlb(gltf, category, {
      name: file.name,
      yawOffsetRad: resolvedYaw,
      applyCelInk: true,
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Dispose a cloned GLB group safely without touching shared outline material or cached prototypes. */
export function disposeGlbGroup(root: THREE.Object3D): void {
  const mixer = root.userData?.mixer as THREE.AnimationMixer | undefined;
  if (mixer) {
    mixer.stopAllAction();
    const mixerRoot = mixer.getRoot();
    if (mixerRoot) mixer.uncacheRoot(mixerRoot);
    delete root.userData.mixer;
  }
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    const anyObj = obj as {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    if (anyObj.geometry && !anyObj.geometry.userData?.__sharedGlbProto) {
      geos.add(anyObj.geometry);
    }
    if (anyObj.material) {
      const list = Array.isArray(anyObj.material) ? anyObj.material : [anyObj.material];
      for (const m of list) {
        if (m !== sharedOutlineMat && !m.userData?.__sharedGlbProto) mats.add(m);
      }
    }
  });
  geos.forEach((g) => g.dispose());
  mats.forEach((m) => m.dispose());
}

/**
 * Attempt a silent asynchronous swap of a procedural asset group with its
 * matching `HERO_GLB_REGISTRY` `.glb` model if present on `/models/<name>.glb`.
 * Never logs console errors on 404; cleanly preserves procedural mesh as fallback.
 */
export function trySwapAssetWithHeroGlb(
  catalogId: string,
  targetGroup: THREE.Group,
  isDisposed: () => boolean,
): void {
  const entry = resolveHeroGlbEntry(catalogId);
  if (!entry || typeof window === 'undefined') return;

  void loadHeroGlb(entry.url, entry.targetSize, entry.yawOffsetRad ?? 0, catalogId).then((glbGroup) => {
    if (!glbGroup || isDisposed()) {
      if (glbGroup) disposeGlbGroup(glbGroup);
      return;
    }
    // Reset any procedural scale/grounding offset so real-world GLB scale never stacks
    targetGroup.scale.set(1, 1, 1);
    targetGroup.position.set(0, 0, 0);
    delete targetGroup.userData.__rwNormOffset;
    // Hide procedural children (keep any flag decals already mounted)
    for (const child of targetGroup.children) {
      if (child.name === 'universal_flag_decals' || child.userData?.isFlagDecal) continue;
      child.visible = false;
    }
    glbGroup.userData.isHeroGlb = true;
    targetGroup.add(glbGroup);
  });
}

// ============================================================================
// Reusable Gradient Sky Dome (eliminates black voids behind 3D rigs)
// ============================================================================

export interface GradientSkyDomeHandle {
  mesh: THREE.Mesh;
  updateColors: (topHex: number, midHex: number, horizonHex: number) => void;
  dispose: () => void;
}

export function createGradientSkyDome(
  topHex: number,
  midHex: number,
  horizonHex: number,
  radius = 760,
): GradientSkyDomeHandle {
  const geo = new THREE.SphereGeometry(radius, 64, 48);
  const uniforms = {
    uTop: { value: new THREE.Color(topHex) },
    uMid: { value: new THREE.Color(midHex) },
    uHorizon: { value: new THREE.Color(horizonHex) },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
    fog: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldDir;

      float hash12(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }

      void main() {
        float y = clamp(normalize(vWorldDir).y, -1.0, 1.0);
        // Continuous vertical atmospheric gradient (no polygon facet steps or hard horizon crease)
        float h = max(0.0, y);
        float tMid = pow(smoothstep(0.0, 0.55, h), 0.78);
        float tTop = pow(smoothstep(0.14, 1.0, h), 1.15);
        vec3 sky = mix(uHorizon, uMid, tMid);
        sky = mix(sky, uTop, tTop);
        // Soft atmospheric horizon glow band right around y = 0
        float band = exp(-abs(y) * 14.0);
        sky = mix(sky, uHorizon * 1.04, band * 0.35);
        // Seamless ground-bounce fade below horizon
        float below = smoothstep(0.0, -0.45, y);
        vec3 col = mix(sky, uHorizon * 0.84, below);
        // Subtle 8-bit anti-banding dither so smooth gradients show zero visible contour seams
        float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
        col = max(vec3(0.0), col + dither);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'gradient_sky_dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;

  return {
    mesh,
    updateColors: (tHex, mHex, hHex) => {
      uniforms.uTop.value.setHex(tHex);
      uniforms.uMid.value.setHex(mHex);
      uniforms.uHorizon.value.setHex(hHex);
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
    },
  };
}
