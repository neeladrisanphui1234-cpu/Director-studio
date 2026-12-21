import * as THREE from 'three';
import {
  CATALOG_ASSETS,
  type CatalogAssetHandle,
  createCatalogAsset,
} from './dioramaCatalogAll';
import {
  type AirAssetResult,
  createCargoPlane,
  createFighterJet,
  createHelicopter,
  disposeAirAssetGroup,
  updateAirAssetAnimation,
} from './dioramaAirAssets';
import { applyProceduralCamoToObject } from './dioramaCamoTextures';
import {
  type LingeringImpactFxRig,
  createLingeringImpactFx,
  getSoftSmokeSpriteTexture,
  updateLingeringImpactFx,
} from './dioramaDestructionAndFX';
import { applyUniversalFlagDecals, updateFlagDecals } from './dioramaFlagDecals';
import {
  type LightingMoodId,
  createProceduralGroundTexture,
  groundTextureKindForTerrain,
  resolveLightingMood,
} from './dioramaLightingPresets';
import { makeCelToonMaterial } from './dioramaMotionRig';
import { ensureMuzzleAnchor, getWorldWeaponAnchor } from './dioramaWeaponHardpoints';
import {
  type GradientSkyDomeHandle,
  HERO_GLB_REGISTRY,
  applyCelInkTreatment,
  disposeGlbGroup,
  finalizeActorScaleAndBounds,
  hideEmbeddedFlashChildren,
  loadHeroGlb,
  resolveGlbYawOffsetRad,
  resolveHeroGlbEntry,
  resolveRealWorldSizeSpec,
} from './glbHeroLoader';
import {
  type ExplodedViewHandle,
  applyExplodedView,
  disposeExplodedView,
  prepareExplodedView,
} from './explodedView';
import {
  type AutoRigMap,
  bindAutoRig,
  hasAnyAutoRigParts,
} from './autoRig';
import {
  type CompiledTacTimeline,
  type EvaluatedTacFrame,
  TAC_GLOBAL_WIND_XZ,
  TAC_MUZZLE_FLASH_WINDOW_SEC,
  type TacSpawnDef,
  type TacTeam,
  computeBlastImpulse,
  evalAirCrashAtDt,
  evaluateTacAtTime,
  isAirborneAssetName,
  isPortaPottyAssetName,
  sampleGroundHeight,
} from './tacDslCompiler';

// ============================================================================
// Command Console 3D Runner (zero dioramaAiCommanderSim dependency)
// ============================================================================

export interface TacLightingRefs {
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  rim: THREE.DirectionalLight;
  skyDome: GradientSkyDomeHandle;
  ground: THREE.Mesh;
}

interface WreckMatSwap {
  mesh: THREE.Mesh;
  orig: THREE.Material | THREE.Material[];
  wreck: THREE.Material | THREE.Material[];
}

interface DetachablePartRef {
  obj: THREE.Object3D;
  origVisible: boolean;
  kind: 'wing' | 'tail';
}

interface TacUnitVisual {
  spawn: TacSpawnDef;
  root: THREE.Group;
  fallbackGroup: THREE.Group;
  ring: THREE.Mesh;
  showRingBase: boolean;
  glbGroup: THREE.Group | null;
  embeddedFlashNodes: THREE.Object3D[];
  afterburnerNodes: THREE.Object3D[];
  landingGearNodes: THREE.Object3D[];
  detachableParts: DetachablePartRef[];
  detachableRodNodes: THREE.Object3D[];
  explodedHandle: ExplodedViewHandle | null;
  wreckSwaps: WreckMatSwap[];
  wreckClonedMats: THREE.Material[];
  wreckApplied: boolean;
  xraySwaps: Array<{ mesh: THREE.Mesh; orig: THREE.Material | THREE.Material[] }>;
  xrayApplied: boolean;
  updateVisual: (t: number) => void;
  setWreckTint: (enabled: boolean) => void;
  setXrayMode: (enabled: boolean, xrayMat: THREE.Material) => void;
  disposeVisual: () => void;
}

export interface TacConsoleRunnerHandle {
  group: THREE.Group;
  timeline: CompiledTacTimeline;
  applyAt: (
    t: number,
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    lighting: TacLightingRefs,
  ) => EvaluatedTacFrame;
  dispose: () => void;
}

function resolveCatalogAlias(assetName: string): string | null {
  const exact = CATALOG_ASSETS.find((a) => a.id === assetName);
  if (exact) return exact.id;

  const clean = assetName.replace(/\.glb$/i, '').trim().toLowerCase();
  const byRaw = CATALOG_ASSETS.find((a) => a.rawKind.toLowerCase() === clean);
  if (byRaw) return byRaw.id;

  const findByRaw = (raw: string): string | null =>
    CATALOG_ASSETS.find((a) => a.rawKind === raw)?.id ?? null;

  if (clean.includes('s400') || clean === 'sam' || clean === 'tel') {
    return 'v48:s400_erector_tel';
  }
  if (clean.includes('sherman') || clean === 'tank' || clean.includes('abrams') || clean.includes('t72') || clean.includes('t90')) {
    return 'v44:ww2_sherman_silhouette';
  }
  if (clean.includes('flak') || clean.includes('howitzer') || clean.includes('artillery')) {
    return 'v44:ww2_flak_88_emplacement';
  }
  if (
    clean.includes('trooper') ||
    clean.includes('rifleman') ||
    clean.includes('soldier') ||
    clean.includes('infantry') ||
    clean.includes('terrorist') ||
    clean.includes('counter_terrorist') ||
    clean.includes('insurgent') ||
    clean.includes('opfor') ||
    clean.includes('swat') ||
    clean.includes('marine') ||
    clean.includes('guerilla') ||
    clean === 'ct'
  ) {
    return 'inf:rifleman';
  }
  if (clean.includes('pantsir') || clean.includes('ifv') || clean.includes('apc') || clean.includes('halftrack')) {
    return 'v48:pantsir_spaag_truck';
  }
  if (clean.includes('radar')) {
    return 'v48:patriot_radar';
  }
  if (clean.includes('bunker') || clean.includes('casemate')) {
    return 'v44:ww2_regelbau_612_casemate';
  }
  if (clean.includes('biplane')) {
    return 'v44:ww1_biplane_sopwith';
  }
  if (clean.includes('submarine') || clean.includes('typhoon') || clean.includes('ohio') || clean === 'sub') {
    return findByRaw('sub_sail_periscope_prop');
  }
  if (clean.includes('rhib') || clean.includes('patrol_boat') || clean.includes('gunboat') || clean === 'boat') {
    return findByRaw('rigid_inflatable_rhib');
  }
  if (clean.includes('frigate') || clean.includes('destroyer') || clean.includes('corvette') || clean.includes('cruiser') || clean.includes('gorshkov') || clean.includes('ship') || clean.includes('vessel')) {
    return findByRaw('subsea_cable_ship') ?? findByRaw('harbor_tug_silhouette');
  }
  return null;
}

function estimateAssetTargetSize(assetName: string): number {
  const reg = HERO_GLB_REGISTRY[assetName] ?? HERO_GLB_REGISTRY[assetName.replace(/\.glb$/i, '')];
  if (reg) return reg.targetSize;
  const a = assetName.toLowerCase();
  if (a.includes('frigate') || a.includes('destroyer') || a.includes('ship') || a.includes('submarine')) return 8.2;
  if (a.includes('s400') || a.includes('tel') || a.includes('gunship') || a.includes('ac130')) return 4.8;
  if (a.includes('f16') || a.includes('fighter') || a.includes('jet')) return 5.2;
  if (a.includes('tank') || a.includes('sherman') || a.includes('flak')) return 3.4;
  if (a.includes('trooper') || a.includes('soldier')) return 1.75;
  return 3.2;
}

/** Single forward-axis normalizer so every GLB & procedural fallback mesh faces +X local space. */
export function resolveForwardOffsetRad(assetName: string, isGlb: boolean): number {
  if (isGlb) {
    const reg = resolveHeroGlbEntry(assetName);
    if (reg) return resolveGlbYawOffsetRad(reg.url, reg.yawOffsetRad);
    return resolveGlbYawOffsetRad(assetName);
  }
  return 0;
}

interface UnifiedUnitModelResolution {
  glbPrimaryUrl: string;
  glbFallbackUrl: string | null;
  glbDirectUrl: string;
  catalogAliasId: string | null;
  targetSize: number;
  glbForwardOffsetRad: number;
  glbFallbackOffsetRad: number;
  fallbackForwardOffsetRad: number;
}

/**
 * Unified asset resolver across ALL terrains (ocean, runway_tarmac, desert_dunes,
 * snow_ridges, muddy_plains, orbital_earth): resolves every public GLB and every
 * procedural catalog asset through one path with zero terrain blocking.
 */
function resolveUnitModelAsset(assetName: string, team?: TacTeam): UnifiedUnitModelResolution {
  const clean = assetName.replace(/\.glb$/i, '').trim();
  const reg = resolveHeroGlbEntry(assetName, team);
  const glbPrimaryUrl = reg?.url ?? `/models/${clean}.glb`;
  const glbFallbackUrl = reg?.fallbackUrl ?? null;
  const targetSize = reg?.targetSize ?? estimateAssetTargetSize(clean);

  return {
    glbPrimaryUrl,
    glbFallbackUrl,
    glbDirectUrl: `/models/${clean}.glb`,
    catalogAliasId: resolveCatalogAlias(assetName),
    targetSize,
    glbForwardOffsetRad: resolveGlbYawOffsetRad(glbPrimaryUrl, reg?.yawOffsetRad),
    glbFallbackOffsetRad: glbFallbackUrl ? resolveGlbYawOffsetRad(glbFallbackUrl) : 0,
    fallbackForwardOffsetRad: resolveForwardOffsetRad(assetName, false),
  };
}

function createScatterPropFallback(asset: string, seedText: string): THREE.Group | null {
  const a = asset.toLowerCase();
  const isTree = /(tree|pine|forest|palm|oak|wood|shrub|bush)/.test(a);
  const isRock = /(rock|boulder|stone|crag)/.test(a);
  if (!isTree && !isRock) return null;

  let h = 0;
  for (let i = 0; i < seedText.length; i++) h = (h * 31 + seedText.charCodeAt(i)) | 0;
  const sc = 0.8 + ((Math.abs(h) % 45) / 100);

  const g = new THREE.Group();
  g.name = `scatter_${a}`;
  if (isRock) {
    const geo = new THREE.DodecahedronGeometry(0.85 * sc, 0);
    const mat = makeCelToonMaterial(0x7c7062);
    const m = new THREE.Mesh(geo, mat);
    m.scale.set(1.2, 0.68, 0.95);
    m.position.y = 0.34 * sc;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    applyCelInkTreatment(g, 32);
    return g;
  }

  // Stylized multi-tier low-poly pine / tree fallback
  const trunkGeo = new THREE.CylinderGeometry(0.16 * sc, 0.24 * sc, 1.5 * sc, 7);
  const trunkMat = makeCelToonMaterial(0x5c4028);
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = 0.75 * sc;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  g.add(trunk);

  const foliageMat = makeCelToonMaterial(/palm/.test(a) ? 0x4d7c3f : 0x3b6240);
  const tier1 = new THREE.Mesh(new THREE.ConeGeometry(1.18 * sc, 2.1 * sc, 7), foliageMat);
  tier1.position.y = 2.05 * sc;
  tier1.castShadow = true;
  tier1.receiveShadow = true;
  g.add(tier1);

  const tier2 = new THREE.Mesh(new THREE.ConeGeometry(0.88 * sc, 1.7 * sc, 7), foliageMat);
  tier2.position.y = 3.15 * sc;
  tier2.castShadow = true;
  tier2.receiveShadow = true;
  g.add(tier2);

  applyCelInkTreatment(g, 32);
  normalizeGroundAndEdges(g, false);
  return g;
}

function collectDetachableParts(root: THREE.Object3D): DetachablePartRef[] {
  const out: DetachablePartRef[] = [];
  const wingRe = /(wing|aileron|flap|pylon)/i;
  const tailRe = /(tail|stabilizer|elevator|rudder|vertical_fin|v_fin)/i;
  root.traverse((node) => {
    if (node === root || node.userData?.excludeFromBounds || node.userData?.isCelInkEdge) return;
    const nm = (node.name || '').trim();
    if (!nm) return;
    if (wingRe.test(nm)) {
      out.push({ obj: node, origVisible: node.visible, kind: 'wing' });
    } else if (tailRe.test(nm)) {
      out.push({ obj: node, origVisible: node.visible, kind: 'tail' });
    }
  });
  return out;
}

function collectDetachableRodNodes(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (node === root || node.userData?.excludeFromBounds || node.userData?.isCelInkEdge) return;
    if (node.userData?.isDetachableRod === true || /kinetic_rod_payload/i.test(node.name || '')) {
      out.push(node);
    }
  });
  return out;
}

const AFTERBURNER_NODE_RE = /(afterburner|exhaust_?plume|burner_?cone)/i;
const F16_WHEEL_NODE_RE = /^Wheel[012](_|$)/i;
const BRIGHT_MAT_ASSET_RE =
  /(hardened_aircraft_shelter|concrete_t_wall|watchtower_steel|satcom_radome_cluster|ww1_biplane_sopwith)/i;

function collectAfterburnerNodes(
  root: THREE.Object3D,
  extra?: THREE.Object3D[],
): THREE.Object3D[] {
  const seen = new Set<THREE.Object3D>();
  const out: THREE.Object3D[] = [];
  if (extra) {
    for (const node of extra) {
      if (!seen.has(node)) {
        seen.add(node);
        out.push(node);
      }
    }
  }
  root.traverse((node) => {
    if (node === root || node.userData?.isCelInkEdge) return;
    if (AFTERBURNER_NODE_RE.test(node.name || '') && !seen.has(node)) {
      seen.add(node);
      out.push(node);
    }
  });
  return out;
}

function collectLandingGearNodes(root: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  root.traverse((node) => {
    if (node === root || node.userData?.isCelInkEdge) return;
    if (F16_WHEEL_NODE_RE.test((node.name || '').trim())) {
      out.push(node);
    }
  });
  return out;
}

function brightenFlatAssetMaterials(
  root: THREE.Object3D,
  assetKey: string,
  ownedMats: THREE.Material[],
): void {
  if (!BRIGHT_MAT_ASSET_RE.test(assetKey)) return;
  const isSteelAsset = /watchtower_steel/i.test(assetKey);
  const upgraded = new Map<THREE.Material, THREE.Material>();

  const liftColor = (c: THREE.Color) => {
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    if (lum < 0.28) {
      const targetLum = 0.34;
      const boost = lum < 0.04 ? 0 : Math.min(2.6, targetLum / lum);
      if (boost > 1) {
        c.multiplyScalar(boost);
      } else {
        c.setRGB(0.32, 0.36, 0.41);
      }
      c.r = Math.min(1, c.r);
      c.g = Math.min(1, c.g);
      c.b = Math.min(1, c.b);
    }
  };

  const convertMat = (src: THREE.Material): THREE.Material => {
    const cached = upgraded.get(src);
    if (cached) return cached;

    if (src instanceof THREE.MeshToonMaterial) {
      const stdColor = src.color.clone();
      liftColor(stdColor);
      // Avoid double-darkening when camo/concrete texture multiplies base color
      if (src.map) {
        stdColor.r = Math.max(stdColor.r, 0.85);
        stdColor.g = Math.max(stdColor.g, 0.85);
        stdColor.b = Math.max(stdColor.b, 0.88);
      }
      const std = new THREE.MeshStandardMaterial({
        color: stdColor,
        map: src.map,
        transparent: src.transparent,
        opacity: src.opacity,
        side: src.side,
        polygonOffset: src.polygonOffset,
        polygonOffsetFactor: src.polygonOffsetFactor,
        polygonOffsetUnits: src.polygonOffsetUnits,
        roughness: isSteelAsset ? 0.58 : 0.72,
        metalness: isSteelAsset ? 0.24 : 0.08,
      });
      if (src.emissive && src.emissiveIntensity > 0) {
        std.emissive.copy(src.emissive);
        std.emissiveIntensity = src.emissiveIntensity;
      }
      upgraded.set(src, std);
      ownedMats.push(std);
      return std;
    }

    if (src instanceof THREE.MeshStandardMaterial || src instanceof THREE.MeshLambertMaterial) {
      const clone = src.clone();
      liftColor(clone.color);
      if (clone.map) {
        clone.color.r = Math.max(clone.color.r, 0.82);
        clone.color.g = Math.max(clone.color.g, 0.82);
        clone.color.b = Math.max(clone.color.b, 0.85);
      }
      if (clone instanceof THREE.MeshStandardMaterial) {
        clone.roughness = isSteelAsset ? Math.min(clone.roughness, 0.62) : Math.min(clone.roughness, 0.78);
        clone.metalness = isSteelAsset ? Math.max(clone.metalness, 0.22) : Math.min(clone.metalness, 0.14);
      }
      upgraded.set(src, clone);
      ownedMats.push(clone);
      return clone;
    }

    return src;
  };

  root.traverse((node) => {
    const m = node as THREE.Mesh;
    if (!m.isMesh || !m.material || m.userData?.isCelInkEdge || m.userData?.excludeFromBounds) {
      return;
    }
    m.material = Array.isArray(m.material)
      ? m.material.map(convertMat)
      : convertMat(m.material);
  });
}

/** Normalize fallback meshes so X/Z are centered and bottom sits flush at y = 0 (unless airborne). */
function normalizeGroundAndEdges(obj: THREE.Object3D, isAirborne: boolean): void {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  obj.position.x -= center.x;
  obj.position.z -= center.z;
  if (!isAirborne) {
    obj.position.y -= box.min.y;
  }
  obj.traverse((node) => {
    const m = node as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
  });
}

function createPortaPottyHero(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'hero_porta_potty';

  const bluePlastic = makeCelToonMaterial(0x1e6bd6);
  const darkTrim = makeCelToonMaterial(0x123e82);
  const doorBlue = makeCelToonMaterial(0x1a5fc2);
  const roofWhite = new THREE.MeshStandardMaterial({
    color: 0xf4f7fb,
    roughness: 0.38,
    metalness: 0.04,
    transparent: true,
    opacity: 0.88,
  });
  const blackPlastic = makeCelToonMaterial(0x181b20);
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.9,
    roughness: 0.18,
  });
  const latchGreen = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const latchRed = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const baseSkidMat = makeCelToonMaterial(0x272a30);

  // Heavy black base pallet/skids
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.11, 1.26), baseSkidMat);
  base.position.y = 0.055;
  group.add(base);

  // Tall rectangular blue cabin (approx 1.2w x 2.3h x 1.2d)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.08, 1.2), bluePlastic);
  cabin.position.y = 1.15;
  group.add(cabin);

  // Subtle molded horizontal structural ribs on sides & back
  for (const ry of [0.55, 1.15, 1.72]) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.06, 1.25), darkTrim);
    rib.position.y = ry;
    group.add(rib);
  }
  // Corner vertical bumper pillars
  for (const sx of [-0.58, 0.58]) {
    for (const sz of [-0.58, 0.58]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.1, 0.1), darkTrim);
      col.position.set(sx, 1.15, sz);
      group.add(col);
    }
  }

  // Slightly domed translucent white roof
  const roofRim = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.09, 1.28), roofWhite);
  roofRim.position.y = 2.21;
  group.add(roofRim);
  const roofDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.86, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.42),
    roofWhite,
  );
  roofDome.scale.set(0.88, 0.34, 0.88);
  roofDome.position.y = 2.12;
  group.add(roofDome);

  // Recessed front door (+X face) with frame, chrome handle, and occupancy latch
  const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.88, 0.84), darkTrim);
  doorFrame.position.set(0.59, 1.07, 0);
  group.add(doorFrame);
  const doorPanel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.76, 0.72), doorBlue);
  doorPanel.position.set(0.605, 1.07, 0);
  group.add(doorPanel);

  // Chrome vertical handle
  const handleBar = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.22, 0.045), chromeMat);
  handleBar.position.set(0.655, 1.06, 0.26);
  group.add(handleBar);

  // Occupancy latch (occupied red indicator dot + small housing)
  const latchPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.11, 0.16), blackPlastic);
  latchPlate.position.set(0.64, 1.22, 0.24);
  group.add(latchPlate);
  const occDotR = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.06), latchRed);
  occDotR.position.set(0.645, 1.22, 0.27);
  const occDotG = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.055, 0.06), latchGreen);
  occDotG.position.set(0.645, 1.22, 0.21);
  group.add(occDotR, occDotG);

  // Side louver vents (both -Z and +Z walls near top)
  for (const sz of [-0.615, 0.615]) {
    const ventFrame = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.28, 0.03), blackPlastic);
    ventFrame.position.set(0, 1.9, sz);
    group.add(ventFrame);
    for (let s = 0; s < 4; s++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.028, 0.045), darkTrim);
      slat.position.set(0, 1.81 + s * 0.06, sz * 1.006);
      group.add(slat);
    }
  }

  // Rooftop black vent pipe rising cleanly from back corner
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.62, 10), blackPlastic);
  pipe.position.set(-0.36, 2.52, -0.34);
  group.add(pipe);
  const pipeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.04, 10), blackPlastic);
  pipeCap.position.set(-0.36, 2.84, -0.34);
  group.add(pipeCap);

  // Roof muzzle_anchor pointing straight upward (+Y) — NO gun barrel!
  const anchor = new THREE.Object3D();
  anchor.name = 'muzzle_anchor';
  anchor.position.set(0, 2.38, 0);
  anchor.rotation.x = -Math.PI / 2;
  group.add(anchor);

  applyCelInkTreatment(group, 28);
  normalizeGroundAndEdges(group, false);
  return group;
}

function createStyledBoxFallback(asset: string, team: TacTeam): THREE.Group {
  const group = new THREE.Group();
  group.name = `styled_box_${asset}`;
  const hullColor =
    team === 'blue' ? 0x3b82f6 : team === 'red' ? 0xef4444 : 0x94a3b8;
  const accentColor =
    team === 'blue' ? 0x93c5fd : team === 'red' ? 0xfca5a5 : 0xfbbf24;

  const bodyGeo = new THREE.BoxGeometry(2.4, 1.1, 1.5);
  const body = new THREE.Mesh(bodyGeo, makeCelToonMaterial(hullColor));
  body.position.y = 0.55;
  group.add(body);

  const turretGeo = new THREE.BoxGeometry(1.15, 0.52, 0.98);
  const turret = new THREE.Mesh(turretGeo, makeCelToonMaterial(accentColor));
  turret.position.set(0.1, 1.32, 0);
  group.add(turret);

  const barrelGeo = new THREE.CylinderGeometry(0.08, 0.1, 1.45, 8);
  barrelGeo.rotateZ(-Math.PI / 2);
  const barrel = new THREE.Mesh(barrelGeo, makeCelToonMaterial(0x334155));
  barrel.name = 'main_barrel';
  barrel.position.set(1.2, 1.32, 0);
  group.add(barrel);

  applyCelInkTreatment(group, 28);
  ensureMuzzleAnchor(group, asset);
  return group;
}

function createTacUnitVisual(
  spawn: TacSpawnDef,
  isDisposed: () => boolean,
): TacUnitVisual {
  const root = new THREE.Group();
  root.name = `tac_unit_${spawn.id}`;

  const clean = spawn.asset.replace(/\.glb$/i, '').trim().toLowerCase();
  const isJet =
    clean.includes('f16') ||
    clean.includes('f-16') ||
    clean.includes('f22') ||
    clean.includes('f35') ||
    clean.includes('su27') ||
    clean.includes('mig') ||
    clean.includes('fighter_jet') ||
    clean.includes('parked_jet') ||
    clean === 'jet';
  const isCargo = clean.includes('ac130') || clean.includes('c130') || clean.includes('cargo_plane');
  const isHeli = clean.includes('heli') || clean.includes('chopper') || clean.includes('apache');

  let fallbackGroup: THREE.Group;
  let updateVisual: (t: number) => void = () => {};
  let disposeFallback: () => void = () => {};
  let catalogHandle: CatalogAssetHandle | null = null;
  let airResult: AirAssetResult | null = null;
  const upgradedMats: THREE.Material[] = [];

  const teamFlagColor = spawn.team === 'red' ? '#ef4444' : '#38bdf8';
  const teamCamo = spawn.team === 'red' ? 'desert_tan' : 'naval_slate';

  const resolvedModel = resolveUnitModelAsset(spawn.asset, spawn.team);

  const isPortaPotty = isPortaPottyAssetName(spawn.asset);

  if (isPortaPotty) {
    fallbackGroup = createPortaPottyHero();
    disposeFallback = () => {
      disposeGlbGroup(fallbackGroup);
    };
  } else if (isJet) {
    airResult = createFighterJet(teamCamo, teamFlagColor);
    fallbackGroup = airResult.group;
    normalizeGroundAndEdges(fallbackGroup, true);
    ensureMuzzleAnchor(fallbackGroup, spawn.asset);
    updateVisual = (t: number) => {
      if (airResult) updateAirAssetAnimation(airResult, t);
    };
    disposeFallback = () => {
      if (airResult) disposeAirAssetGroup(airResult.group);
    };
  } else if (isCargo) {
    airResult = createCargoPlane(teamCamo, teamFlagColor);
    fallbackGroup = airResult.group;
    normalizeGroundAndEdges(fallbackGroup, true);
    ensureMuzzleAnchor(fallbackGroup, spawn.asset);
    updateVisual = (t: number) => {
      if (airResult) updateAirAssetAnimation(airResult, t);
    };
    disposeFallback = () => {
      if (airResult) disposeAirAssetGroup(airResult.group);
    };
  } else if (isHeli) {
    airResult = createHelicopter(teamCamo, teamFlagColor);
    fallbackGroup = airResult.group;
    normalizeGroundAndEdges(fallbackGroup, spawn.pos.y > 0.25);
    ensureMuzzleAnchor(fallbackGroup, spawn.asset);
    updateVisual = (t: number) => {
      if (airResult) updateAirAssetAnimation(airResult, t);
    };
    disposeFallback = () => {
      if (airResult) disposeAirAssetGroup(airResult.group);
    };
  } else {
    const aliasId = resolvedModel.catalogAliasId;
    if (aliasId) {
      catalogHandle = createCatalogAsset(aliasId);
      fallbackGroup = catalogHandle.group;
      catalogHandle.update(0);
      applyProceduralCamoToObject({
        group: fallbackGroup,
        presetId: spawn.team === 'red' ? 'desert_tan' : 'olive_drab',
        catalogId: catalogHandle.id,
        category: catalogHandle.category,
      });
      brightenFlatAssetMaterials(fallbackGroup, `${catalogHandle.id} ${spawn.asset}`, upgradedMats);
      if (spawn.team !== 'prop') {
        applyUniversalFlagDecals({
          group: fallbackGroup,
          catalogId: catalogHandle.id,
          domain: catalogHandle.category,
          countryKey: spawn.team === 'red' ? 'RU' : 'US',
          side: spawn.team === 'red' ? 'red' : 'blue',
        });
      }
      normalizeGroundAndEdges(fallbackGroup, spawn.pos.y > 0.25);
      ensureMuzzleAnchor(fallbackGroup, catalogHandle.id);
      updateVisual = (t: number) => {
        catalogHandle?.update(t);
        updateFlagDecals(fallbackGroup, t);
      };
      disposeFallback = () => {
        catalogHandle?.dispose();
      };
    } else {
      const propFallback = createScatterPropFallback(spawn.asset, spawn.id);
      fallbackGroup = propFallback ?? createStyledBoxFallback(spawn.asset, spawn.team);
      disposeFallback = () => {
        disposeGlbGroup(fallbackGroup);
      };
    }
  }

  if (resolvedModel.fallbackForwardOffsetRad !== 0) {
    fallbackGroup.rotation.y += resolvedModel.fallbackForwardOffsetRad;
  }
  // Universal post-spawn scale lock gate (1 Three.js unit = 1 real meter)
  const procFin = finalizeActorScaleAndBounds(fallbackGroup, spawn.asset, undefined, {
    alignMinYToZero: true,
    centerXZ: true,
  });
  console.log(
    `[FINAL_SCALE] ${spawn.id} (procedural) -> W:${procFin.widthM.toFixed(2)}m H:${procFin.heightM.toFixed(2)}m L:${procFin.lengthM.toFixed(2)}m`,
  );
  root.add(fallbackGroup);

  const ringColor =
    spawn.team === 'blue' ? 0x38bdf8 : spawn.team === 'red' ? 0xef4444 : 0xf59e0b;
  const ringGeo = new THREE.RingGeometry(1.15, 1.38, 28);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: ringColor,
    transparent: true,
    opacity: spawn.team === 'prop' ? 0 : 0.58,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const showRingBase = spawn.team !== 'prop' && !isJet && !isCargo;
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.visible = showRingBase;
  ring.userData.excludeFromBounds = true;

  const buildWreckMatClone = (
    src: THREE.Material,
    cache: Map<THREE.Material, THREE.Material>,
    owned: THREE.Material[],
  ): THREE.Material => {
    const existing = cache.get(src);
    if (existing) return existing;
    const cloned = src.clone();
    const mAny = cloned as {
      color?: THREE.Color;
      emissive?: THREE.Color;
      emissiveIntensity?: number;
      roughness?: number;
      metalness?: number;
      opacity?: number;
    };
    if (mAny.color) {
      mAny.color.multiplyScalar(0.24);
      mAny.color.offsetHSL(0, -0.45, -0.02);
      mAny.color.r = Math.max(0.07, mAny.color.r);
      mAny.color.g = Math.max(0.07, mAny.color.g);
      mAny.color.b = Math.max(0.08, mAny.color.b);
    }
    if (mAny.emissive) {
      mAny.emissive.setHex(0x1f0a03);
      if (typeof mAny.emissiveIntensity === 'number') mAny.emissiveIntensity = 0.45;
    }
    if (typeof mAny.roughness === 'number') mAny.roughness = 0.96;
    if (typeof mAny.metalness === 'number') mAny.metalness = 0.1;
    cache.set(src, cloned);
    owned.push(cloned);
    return cloned;
  };

  const collectWreckSwaps = (
    target: THREE.Object3D,
    swaps: WreckMatSwap[],
    owned: THREE.Material[],
  ) => {
    const cache = new Map<THREE.Material, THREE.Material>();
    target.traverse((node) => {
      const m = node as THREE.Mesh;
      if (!m.isMesh || !m.material || m.userData?.excludeFromBounds) return;
      const orig = m.material;
      const wreck = Array.isArray(orig)
        ? orig.map((mat) => buildWreckMatClone(mat, cache, owned))
        : buildWreckMatClone(orig, cache, owned);
      swaps.push({ mesh: m, orig, wreck });
    });
  };

  const embeddedFlashNodes = hideEmbeddedFlashChildren(fallbackGroup);
  const afterburnerNodes = collectAfterburnerNodes(fallbackGroup, airResult?.exhaustNodes);
  const landingGearNodes = collectLandingGearNodes(fallbackGroup);
  const detachableParts = collectDetachableParts(fallbackGroup);
  const detachableRodNodes = collectDetachableRodNodes(fallbackGroup);
  bindAutoRig(fallbackGroup);

  const visual: TacUnitVisual = {
    spawn,
    root,
    fallbackGroup,
    ring,
    showRingBase,
    glbGroup: null,
    embeddedFlashNodes,
    afterburnerNodes,
    landingGearNodes,
    detachableParts,
    detachableRodNodes,
    explodedHandle: null,
    wreckSwaps: [],
    wreckClonedMats: [],
    wreckApplied: false,
    xraySwaps: [],
    xrayApplied: false,
    updateVisual,
    setWreckTint: (enabled: boolean) => {
      if (enabled && visual.wreckSwaps.length === 0) {
        collectWreckSwaps(visual.fallbackGroup, visual.wreckSwaps, visual.wreckClonedMats);
        if (visual.glbGroup) {
          collectWreckSwaps(visual.glbGroup, visual.wreckSwaps, visual.wreckClonedMats);
        }
      }
      if (visual.wreckApplied === enabled) return;
      visual.wreckApplied = enabled;
      if (visual.xrayApplied) return;
      for (let i = 0; i < visual.wreckSwaps.length; i++) {
        const sw = visual.wreckSwaps[i];
        sw.mesh.material = enabled ? sw.wreck : sw.orig;
      }
    },
    setXrayMode: (enabled: boolean, xrayMat: THREE.Material) => {
      if (visual.xrayApplied === enabled) return;
      if (enabled) {
        visual.xraySwaps = [];
        const collect = (obj: THREE.Object3D) => {
          obj.traverse((node) => {
            const m = node as THREE.Mesh;
            if (!m.isMesh || !m.material || m.userData?.excludeFromBounds || m.userData?.isCelInkEdge) return;
            visual.xraySwaps.push({ mesh: m, orig: m.material });
            m.material = xrayMat;
          });
        };
        collect(visual.fallbackGroup);
        if (visual.glbGroup) collect(visual.glbGroup);
        visual.xrayApplied = true;
      } else {
        for (let i = 0; i < visual.xraySwaps.length; i++) {
          const sw = visual.xraySwaps[i];
          sw.mesh.material = sw.orig;
        }
        visual.xraySwaps = [];
        visual.xrayApplied = false;
        if (visual.wreckApplied) {
          for (let i = 0; i < visual.wreckSwaps.length; i++) {
            const sw = visual.wreckSwaps[i];
            sw.mesh.material = sw.wreck;
          }
        }
      }
    },
    disposeVisual: () => {
      if (visual.xrayApplied) {
        for (let i = 0; i < visual.xraySwaps.length; i++) {
          visual.xraySwaps[i].mesh.material = visual.xraySwaps[i].orig;
        }
        visual.xraySwaps = [];
        visual.xrayApplied = false;
      }
      for (let i = 0; i < visual.wreckSwaps.length; i++) {
        visual.wreckSwaps[i].mesh.material = visual.wreckSwaps[i].orig;
      }
      for (let i = 0; i < visual.wreckClonedMats.length; i++) {
        visual.wreckClonedMats[i].dispose();
      }
      visual.wreckSwaps = [];
      visual.wreckClonedMats = [];
      for (let i = 0; i < upgradedMats.length; i++) {
        upgradedMats[i].dispose();
      }
      upgradedMats.length = 0;
      if (visual.explodedHandle) {
        disposeExplodedView(visual.explodedHandle);
        visual.explodedHandle = null;
      }
      disposeFallback();
      if (visual.glbGroup) {
        disposeGlbGroup(visual.glbGroup);
        visual.glbGroup = null;
      }
      ringGeo.dispose();
      ringMat.dispose();
    },
  };

  // Unified GLB-first load across every terrain: falls back cleanly with debug log on 404/HTML
  const tryLoad = async () => {
    let glbGroup = await loadHeroGlb(
      resolvedModel.glbPrimaryUrl,
      resolvedModel.targetSize,
      resolvedModel.glbForwardOffsetRad,
      spawn.asset,
    );
    if (
      !glbGroup &&
      resolvedModel.glbFallbackUrl &&
      resolvedModel.glbFallbackUrl !== resolvedModel.glbPrimaryUrl
    ) {
      glbGroup = await loadHeroGlb(
        resolvedModel.glbFallbackUrl,
        resolvedModel.targetSize,
        resolvedModel.glbFallbackOffsetRad,
        spawn.asset,
      );
    }
    if (
      !glbGroup &&
      resolvedModel.glbDirectUrl !== resolvedModel.glbPrimaryUrl &&
      resolvedModel.glbDirectUrl !== resolvedModel.glbFallbackUrl
    ) {
      glbGroup = await loadHeroGlb(
        resolvedModel.glbDirectUrl,
        resolvedModel.targetSize,
        resolveGlbYawOffsetRad(resolvedModel.glbDirectUrl),
        spawn.asset,
      );
    }
    if (!glbGroup || isDisposed()) {
      if (glbGroup) disposeGlbGroup(glbGroup);
      return;
    }
    if (visual.explodedHandle) {
      disposeExplodedView(visual.explodedHandle);
      visual.explodedHandle = null;
    }
    fallbackGroup.visible = false;
    glbGroup.userData.isHeroGlb = true;
    brightenFlatAssetMaterials(glbGroup, spawn.asset, upgradedMats);
    const glbFlashes = hideEmbeddedFlashChildren(glbGroup);
    if (glbFlashes.length > 0) {
      visual.embeddedFlashNodes.push(...glbFlashes);
    }
    const glbBurners = collectAfterburnerNodes(glbGroup);
    if (glbBurners.length > 0) {
      visual.afterburnerNodes.push(...glbBurners);
    }
    const glbGear = collectLandingGearNodes(glbGroup);
    if (glbGear.length > 0) {
      visual.landingGearNodes.push(...glbGear);
    }
    const glbParts = collectDetachableParts(glbGroup);
    if (glbParts.length > 0) {
      visual.detachableParts.push(...glbParts);
    }
    const glbRods = collectDetachableRodNodes(glbGroup);
    if (glbRods.length > 0) {
      visual.detachableRodNodes.push(...glbRods);
    }
    ensureMuzzleAnchor(glbGroup, spawn.asset);
    if (!glbGroup.userData.autoRig) {
      bindAutoRig(glbGroup);
    }
    const glbFin = finalizeActorScaleAndBounds(glbGroup, spawn.asset, undefined, {
      alignMinYToZero: true,
      centerXZ: true,
    });
    console.log(
      `[FINAL_SCALE] ${spawn.id} (glb) -> W:${glbFin.widthM.toFixed(2)}m H:${glbFin.heightM.toFixed(2)}m L:${glbFin.lengthM.toFixed(2)}m`,
    );
    root.add(glbGroup);
    visual.glbGroup = glbGroup;
    if (visual.wreckSwaps.length > 0 || visual.wreckApplied) {
      collectWreckSwaps(glbGroup, visual.wreckSwaps, visual.wreckClonedMats);
      if (visual.wreckApplied) {
        for (let i = 0; i < visual.wreckSwaps.length; i++) {
          const sw = visual.wreckSwaps[i];
          sw.mesh.material = sw.wreck;
        }
      }
    }
  };
  void tryLoad();

  return visual;
}

export function createTacConsoleRunner(timeline: CompiledTacTimeline): TacConsoleRunnerHandle {
  const group = new THREE.Group();
  group.name = 'tac_console_root';

  let disposed = false;
  const disposables: Array<{ dispose: () => void }> = [];

  const unitVisuals = new Map<string, TacUnitVisual>();
  for (const sp of timeline.spawns) {
    const vis = createTacUnitVisual(sp, () => disposed);
    group.add(vis.root);
    group.add(vis.ring);
    unitVisuals.set(sp.id, vis);
  }

  // Real 3D Munition Pools (APFSDS/shell, S-24 finned rocket, cold-launch S-400/SAM missile)
  const smokeTex = getSoftSmokeSpriteTexture('smoke');
  const fireTex = getSoftSmokeSpriteTexture('fireball');
  const darkTex = getSoftSmokeSpriteTexture('dark_smoke');

  // Shared munition geometries oriented along +X nose forward
  const apfsdsBodyGeo = new THREE.CylinderGeometry(0.065, 0.085, 0.92, 8);
  apfsdsBodyGeo.rotateZ(-Math.PI / 2);
  const apfsdsTipGeo = new THREE.ConeGeometry(0.085, 0.42, 8);
  apfsdsTipGeo.rotateZ(-Math.PI / 2);
  const apfsdsTracerGeo = new THREE.ConeGeometry(0.075, 1.45, 6);
  apfsdsTracerGeo.rotateZ(Math.PI / 2);

  const rocketBodyGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.25, 8);
  rocketBodyGeo.rotateZ(-Math.PI / 2);
  const rocketNoseGeo = new THREE.ConeGeometry(0.11, 0.36, 8);
  rocketNoseGeo.rotateZ(-Math.PI / 2);
  const rocketFinGeo = new THREE.BoxGeometry(0.32, 0.42, 0.03);
  const exhaustConeGeo = new THREE.ConeGeometry(0.15, 0.95, 8);
  exhaustConeGeo.rotateZ(Math.PI / 2);

  const samBodyGeo = new THREE.CylinderGeometry(0.125, 0.13, 2.05, 10);
  samBodyGeo.rotateZ(-Math.PI / 2);
  const samNoseGeo = new THREE.ConeGeometry(0.125, 0.52, 10);
  samNoseGeo.rotateZ(-Math.PI / 2);
  const samFinGeo = new THREE.BoxGeometry(0.45, 0.62, 0.035);
  const samFlameGeo = new THREE.ConeGeometry(0.22, 1.65, 8);
  samFlameGeo.rotateZ(Math.PI / 2);

  // Orbital tungsten kinetic rod oriented along +X nose forward
  // Crisp tapered tungsten shaft + needle nose + plasma reentry plume + supersonic vapor cone
  const rodBodyGeo = new THREE.CylinderGeometry(0.11, 0.24, 4.6, 12);
  rodBodyGeo.rotateZ(-Math.PI / 2);
  const rodNoseGeo = new THREE.ConeGeometry(0.13, 0.95, 12);
  rodNoseGeo.rotateZ(-Math.PI / 2);
  const rodFinGeo = new THREE.BoxGeometry(0.75, 0.85, 0.055);
  const rodPlasmaGeo = new THREE.ConeGeometry(0.55, 5.2, 14, 1, true);
  rodPlasmaGeo.rotateZ(Math.PI / 2);
  const rodVaporConeGeo = new THREE.ConeGeometry(1.18, 2.6, 20, 1, true);
  rodVaporConeGeo.rotateZ(Math.PI / 2);

  disposables.push(
    apfsdsBodyGeo,
    apfsdsTipGeo,
    apfsdsTracerGeo,
    rocketBodyGeo,
    rocketNoseGeo,
    rocketFinGeo,
    exhaustConeGeo,
    samBodyGeo,
    samNoseGeo,
    samFinGeo,
    samFlameGeo,
    rodBodyGeo,
    rodNoseGeo,
    rodFinGeo,
    rodPlasmaGeo,
    rodVaporConeGeo,
  );

  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.25 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4a34a, metalness: 0.72, roughness: 0.32 });
  const rocketOliveMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.5, roughness: 0.42 });
  const samWhiteMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.28, roughness: 0.35 });
  const samBandMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.4, roughness: 0.4 });
  const tungstenMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.9,
    roughness: 0.22,
    emissive: 0xff9a2e,
    emissiveIntensity: 0.65,
  });
  const xrayWireMat = new THREE.MeshBasicMaterial({
    color: 0x0e7490,
    wireframe: true,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  disposables.push(
    steelMat,
    brassMat,
    rocketOliveMat,
    samWhiteMat,
    samBandMat,
    tungstenMat,
    xrayWireMat,
  );

  interface ProjVisualSlot {
    root: THREE.Group;
    shellGroup: THREE.Group;
    rocketGroup: THREE.Group;
    samGroup: THREE.Group;
    rodGroup: THREE.Group;
    rodPlasma: THREE.Mesh;
    rodVaporCone: THREE.Mesh;
    samFlame: THREE.Mesh;
    rocketFlame: THREE.Mesh;
    tracer: THREE.Mesh;
    tracerGlow: THREE.Mesh;
  }

  const tracerHaloGeo = new THREE.CylinderGeometry(0.11, 0.22, 2.4, 8);
  tracerHaloGeo.rotateZ(Math.PI / 2);
  disposables.push(tracerHaloGeo);

  const projPool: ProjVisualSlot[] = [];
  const TRAIL_SAMPLES_PER_PROJ = 6;
  const trailPool: THREE.Sprite[] = [];

  for (let i = 0; i < 24; i++) {
    const root = new THREE.Group();
    root.visible = false;
    root.userData.excludeFromBounds = true;

    // 1) APFSDS / Tank shell / CIWS & rifle tracer assembly
    const shellGroup = new THREE.Group();
    const sBody = new THREE.Mesh(apfsdsBodyGeo, steelMat);
    const sTip = new THREE.Mesh(apfsdsTipGeo, brassMat);
    sTip.position.x = 0.66;
    const tracerMat = new THREE.MeshBasicMaterial({
      color: 0xffe49e,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const tracerGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff8c2a,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(tracerMat, tracerGlowMat);
    const tracer = new THREE.Mesh(apfsdsTracerGeo, tracerMat);
    tracer.position.x = -1.1;
    const tracerGlow = new THREE.Mesh(tracerHaloGeo, tracerGlowMat);
    tracerGlow.position.x = -1.25;
    shellGroup.add(sBody, sTip, tracer, tracerGlow);

    // 2) S-24 finned cylindrical rocket + orange exhaust cone
    const rocketGroup = new THREE.Group();
    const rBody = new THREE.Mesh(rocketBodyGeo, rocketOliveMat);
    const rNose = new THREE.Mesh(rocketNoseGeo, steelMat);
    rNose.position.x = 0.8;
    const rFinV = new THREE.Mesh(rocketFinGeo, brassMat);
    rFinV.position.x = -0.48;
    const rFinH = new THREE.Mesh(rocketFinGeo, brassMat);
    rFinH.position.x = -0.48;
    rFinH.rotation.x = Math.PI / 2;
    const rFlameMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1c,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(rFlameMat);
    const rocketFlame = new THREE.Mesh(exhaustConeGeo, rFlameMat);
    rocketFlame.position.x = -1.06;
    rocketGroup.add(rBody, rNose, rFinV, rFinH, rocketFlame);

    // 3) S-400 / SAM finned white-grey missile + cold-launch booster flame
    const samGroup = new THREE.Group();
    const mBody = new THREE.Mesh(samBodyGeo, samWhiteMat);
    const mNose = new THREE.Mesh(samNoseGeo, samBandMat);
    mNose.position.x = 1.28;
    const mFinV = new THREE.Mesh(samFinGeo, samBandMat);
    mFinV.position.x = -0.78;
    const mFinH = new THREE.Mesh(samFinGeo, samBandMat);
    mFinH.position.x = -0.78;
    mFinH.rotation.x = Math.PI / 2;
    const mFlameMat = new THREE.MeshBasicMaterial({
      color: 0xffb347,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(mFlameMat);
    const samFlame = new THREE.Mesh(samFlameGeo, mFlameMat);
    samFlame.position.x = -1.82;
    samFlame.visible = false;
    samGroup.add(mBody, mNose, mFinV, mFinH, samFlame);

    // 4) Detachable orbital tungsten kinetic rod + orange-white plasma reentry trail + vapor cone
    const rodGroup = new THREE.Group();
    const rdBody = new THREE.Mesh(rodBodyGeo, tungstenMat);
    const rdNose = new THREE.Mesh(rodNoseGeo, tungstenMat);
    rdNose.position.x = 2.75;
    const rdFinV = new THREE.Mesh(rodFinGeo, steelMat);
    rdFinV.position.x = -1.78;
    const rdFinH = new THREE.Mesh(rodFinGeo, steelMat);
    rdFinH.position.x = -1.78;
    rdFinH.rotation.x = Math.PI / 2;
    const rdPlasmaMat = new THREE.MeshBasicMaterial({
      color: 0xffa838,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rdCoreMat = new THREE.MeshBasicMaterial({
      color: 0xfff7dc,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rdVaporMat = new THREE.MeshBasicMaterial({
      color: 0xf1f5f9,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(rdPlasmaMat, rdCoreMat, rdVaporMat);
    const rodPlasma = new THREE.Mesh(rodPlasmaGeo, rdPlasmaMat);
    rodPlasma.position.x = -1.35;
    const rodCore = new THREE.Mesh(rodPlasmaGeo, rdCoreMat);
    rodCore.scale.set(0.72, 0.56, 0.56);
    rodCore.position.x = -0.7;
    const rodVaporCone = new THREE.Mesh(rodVaporConeGeo, rdVaporMat);
    rodVaporCone.position.x = 0.55;
    rodGroup.add(rdBody, rdNose, rdFinV, rdFinH, rodPlasma, rodCore, rodVaporCone);

    root.add(shellGroup, rocketGroup, samGroup, rodGroup);
    group.add(root);
    projPool.push({
      root,
      shellGroup,
      rocketGroup,
      samGroup,
      rodGroup,
      rodPlasma,
      rodVaporCone,
      samFlame,
      rocketFlame,
      tracer,
      tracerGlow,
    });

    for (let j = 0; j < TRAIL_SAMPLES_PER_PROJ; j++) {
      const sMat = new THREE.SpriteMaterial({
        map: smokeTex ?? undefined,
        color: 0xf1f5f9,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      disposables.push(sMat);
      const spr = new THREE.Sprite(sMat);
      spr.visible = false;
      spr.userData.excludeFromBounds = true;
      group.add(spr);
      trailPool.push(spr);
    }
  }

  // Brief muzzle shock ring pool for APFSDS / tank shells (0..0.18s)
  const muzzleShockGeo = new THREE.TorusGeometry(0.55, 0.06, 8, 24);
  muzzleShockGeo.rotateY(Math.PI / 2); // ring plane perpendicular to +X barrel dir
  disposables.push(muzzleShockGeo);
  const muzzleShockPool: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const msMat = new THREE.MeshBasicMaterial({
      color: 0xf8fafc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(msMat);
    const m = new THREE.Mesh(muzzleShockGeo, msMat);
    m.visible = false;
    m.userData.excludeFromBounds = true;
    group.add(m);
    muzzleShockPool.push(m);
  }

  // Detachable wing/tail tumbling 3D debris pool
  const debrisWingGeo = new THREE.BoxGeometry(1.15, 0.09, 1.95);
  const debrisTailGeo = new THREE.BoxGeometry(0.95, 1.05, 0.12);
  const debrisWingMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78, metalness: 0.25 });
  disposables.push(debrisWingGeo, debrisTailGeo, debrisWingMat);
  const wingDebrisPool: Array<{ wing: THREE.Mesh; tail: THREE.Mesh }> = [];
  for (let i = 0; i < 8; i++) {
    const wing = new THREE.Mesh(debrisWingGeo, debrisWingMat);
    const tail = new THREE.Mesh(debrisTailGeo, debrisWingMat);
    wing.visible = false;
    tail.visible = false;
    wing.castShadow = true;
    tail.castShadow = true;
    wing.userData.excludeFromBounds = true;
    tail.userData.excludeFromBounds = true;
    group.add(wing, tail);
    wingDebrisPool.push({ wing, tail });
  }

  // Tumbling detached armor/metal debris chunks ejected on EXPLODE / CRASH_IMPACT
  const debrisChunkGeo = new THREE.DodecahedronGeometry(0.32, 0);
  const debrisChunkMat = new THREE.MeshStandardMaterial({
    color: 0x3b4048,
    emissive: 0xff6b1a,
    emissiveIntensity: 0.48,
    roughness: 0.65,
    metalness: 0.52,
  });
  disposables.push(debrisChunkGeo, debrisChunkMat);
  const debrisChunkPool: THREE.Mesh[] = [];
  for (let i = 0; i < 48; i++) {
    const chunk = new THREE.Mesh(debrisChunkGeo, debrisChunkMat);
    chunk.visible = false;
    chunk.castShadow = true;
    chunk.receiveShadow = true;
    chunk.userData.excludeFromBounds = true;
    group.add(chunk);
    debrisChunkPool.push(chunk);
  }

  // Hull damage smoke + sparks sprite pools (active when hp < 60 or wingBroken)
  const dmgSmokePool: THREE.Sprite[] = [];
  const dmgSparkPool: THREE.Sprite[] = [];
  for (let i = 0; i < 40; i++) {
    const dsMat = new THREE.SpriteMaterial({
      map: darkTex ?? undefined,
      color: 0x2b2f36,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const dkMat = new THREE.SpriteMaterial({
      map: fireTex ?? undefined,
      color: i % 2 === 0 ? 0xff9a3c : 0xffe066,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(dsMat, dkMat);
    const ds = new THREE.Sprite(dsMat);
    const dk = new THREE.Sprite(dkMat);
    ds.visible = false;
    dk.visible = false;
    ds.userData.excludeFromBounds = true;
    dk.userData.excludeFromBounds = true;
    group.add(ds, dk);
    dmgSmokePool.push(ds);
    dmgSparkPool.push(dk);
  }

  // Water spray sprite pool for hit / sinking boats
  const boatSprayPool: THREE.Sprite[] = [];
  for (let i = 0; i < 24; i++) {
    const bsMat = new THREE.SpriteMaterial({
      map: smokeTex ?? undefined,
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(bsMat);
    const bs = new THREE.Sprite(bsMat);
    bs.visible = false;
    bs.userData.excludeFromBounds = true;
    group.add(bs);
    boatSprayPool.push(bs);
  }

  // Muzzle flash sprite pool
  const muzzlePool: THREE.Sprite[] = [];
  for (let i = 0; i < 16; i++) {
    const mMat = new THREE.SpriteMaterial({
      map: fireTex ?? undefined,
      color: 0xffe484,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(mMat);
    const spr = new THREE.Sprite(mMat);
    spr.visible = false;
    spr.userData.excludeFromBounds = true;
    group.add(spr);
    muzzlePool.push(spr);
  }

  // Evade flare pool
  const flarePool: THREE.Sprite[] = [];
  for (let i = 0; i < 24; i++) {
    const fMat = new THREE.SpriteMaterial({
      map: fireTex ?? undefined,
      color: 0xfff5cc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(fMat);
    const spr = new THREE.Sprite(fMat);
    spr.visible = false;
    spr.userData.excludeFromBounds = true;
    group.add(spr);
    flarePool.push(spr);
  }

  // Layered volumetric-feeling wreck smoke column pool (dark soot core + lighter outer drift)
  const wreckSmokePool: THREE.Sprite[] = [];
  for (let i = 0; i < 96; i++) {
    const isOuter = i % 2 === 1;
    const wMat = new THREE.SpriteMaterial({
      map: isOuter ? (smokeTex ?? darkTex ?? undefined) : (darkTex ?? undefined),
      color: isOuter ? 0x626a75 : 0x1a1d22,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(wMat);
    const spr = new THREE.Sprite(wMat);
    spr.visible = false;
    spr.userData.excludeFromBounds = true;
    group.add(spr);
    wreckSmokePool.push(spr);
  }

  // Falling aircraft continuous dark smoke + ember trail pools (pure deterministic f(t))
  const CRASH_TRAIL_SAMPLES = 16;
  const MAX_CRASH_TRAILS = 4;
  const crashSmokePool: THREE.Sprite[] = [];
  const crashEmberPool: THREE.Sprite[] = [];
  for (let i = 0; i < CRASH_TRAIL_SAMPLES * MAX_CRASH_TRAILS; i++) {
    const sMat = new THREE.SpriteMaterial({
      map: darkTex ?? undefined,
      color: 0x22262e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const eMat = new THREE.SpriteMaterial({
      map: fireTex ?? undefined,
      color: i % 2 === 0 ? 0xff7a18 : 0xfacc15,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(sMat, eMat);
    const sSpr = new THREE.Sprite(sMat);
    const eSpr = new THREE.Sprite(eMat);
    sSpr.visible = false;
    eSpr.visible = false;
    sSpr.userData.excludeFromBounds = true;
    eSpr.userData.excludeFromBounds = true;
    group.add(sSpr, eSpr);
    crashSmokePool.push(sSpr);
    crashEmberPool.push(eSpr);
  }

  // Reusable secondary solid-collision impact flashes + spark bursts (for crashing aircraft / debris hitting units)
  const MAX_COLLISION_BURSTS = 6;
  const SPARKS_PER_COLLISION_BURST = 8;
  const collisionFlashPool: THREE.Sprite[] = [];
  const collisionSparkPool: THREE.Sprite[] = [];
  for (let i = 0; i < MAX_COLLISION_BURSTS; i++) {
    const fMat = new THREE.SpriteMaterial({
      map: fireTex ?? undefined,
      color: i % 2 === 0 ? 0xffedd5 : 0xff7a18,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(fMat);
    const fSpr = new THREE.Sprite(fMat);
    fSpr.visible = false;
    fSpr.userData.excludeFromBounds = true;
    group.add(fSpr);
    collisionFlashPool.push(fSpr);
    for (let s = 0; s < SPARKS_PER_COLLISION_BURST; s++) {
      const kMat = new THREE.SpriteMaterial({
        map: fireTex ?? undefined,
        color: s % 2 === 0 ? 0xfef08a : 0xf97316,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      disposables.push(kMat);
      const kSpr = new THREE.Sprite(kMat);
      kSpr.visible = false;
      kSpr.userData.excludeFromBounds = true;
      group.add(kSpr);
      collisionSparkPool.push(kSpr);
    }
  }
  const tmpChildBox = new THREE.Box3();
  const tmpDebBox = new THREE.Box3();
  const tmpUnitBoxes = new Map<string, THREE.Box3>();
  const computeSolidWorldBox = (rootObj: THREE.Object3D, out: THREE.Box3): THREE.Box3 => {
    out.makeEmpty();
    rootObj.updateMatrixWorld(true);
    rootObj.traverse((node) => {
      const mesh = node as THREE.Mesh;
      if (!mesh.isMesh || !mesh.geometry) return;
      if (mesh.userData?.excludeFromBounds || mesh.userData?.isCelInkEdge) return;
      let cur: THREE.Object3D | null = mesh;
      while (cur && cur !== rootObj) {
        if (cur.userData?.excludeFromBounds) return;
        cur = cur.parent;
      }
      mesh.geometry.computeBoundingBox();
      if (!mesh.geometry.boundingBox) return;
      tmpChildBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
      out.union(tmpChildBox);
    });
    return out;
  };

  // Per-unit 4-corner terrain suspension damped spring state for ground vehicles
  interface SuspensionSpringState {
    y: number;
    vy: number;
    pitch: number;
    vp: number;
    roll: number;
    vr: number;
    lastT: number;
  }
  const suspensionStates = new Map<string, SuspensionSpringState>();
  const isGroundVehicleAsset = (asset: string): boolean => {
    const a = (asset || '').toLowerCase();
    if (isAirborneAssetName(asset)) return false;
    return /(tank|t90|t-90|abrams|leopard|sherman|bradley|bmp|ifv|apc|truck|humvee|s400|s-400|patriot|himars|tel|radar|command_van|pantsir|halftrack|car|jeep)/.test(a);
  };

  // One-shot settled state for crashed aircraft so gravity/FLY_TO/Box3 push-out never jitter
  interface WreckSettleState {
    wreckState: 'falling' | 'settled';
    x: number;
    y: number;
    z: number;
    yawRad: number;
    pitchRad: number;
    rollRad: number;
    velocity: { x: number; y: number; z: number };
    settledAtT: number;
    destroyedAt: number;
    impactBurstX: number;
    impactBurstY: number;
    impactBurstZ: number;
  }
  const wreckStates = new Map<string, WreckSettleState>();

  // Pre-instantiated lingering impact FX rigs mapped 1:1 to non-SPLASH timeline.damageEvents
  const impactRigs = new Map<string, { rig: LingeringImpactFxRig; t: number }>();
  for (let i = 0; i < timeline.damageEvents.length; i++) {
    const ev = timeline.damageEvents[i];
    if (ev.fx?.toUpperCase() === 'SPLASH') continue;
    const rig = createLingeringImpactFx({
      scale: ev.scale,
      seed: 101 + i * 17,
      durationSec: ev.durationSec,
      smokeCount: 9,
    });
    rig.group.position.set(ev.pos.x, ev.pos.y, ev.pos.z);
    group.add(rig.group);
    impactRigs.set(ev.id, { rig, t: ev.t });
  }

  // Reusable directional GUN_FLASH burst cones (left-side 25mm/40mm/105mm mounts synced to tFire)
  const gunFlashGeo = new THREE.ConeGeometry(0.32, 2.2, 8);
  gunFlashGeo.translate(0, 1.1, 0);
  gunFlashGeo.rotateZ(-Math.PI / 2); // cone tip points +X
  disposables.push(gunFlashGeo);
  const gunFlashPool: THREE.Mesh[] = [];
  for (let i = 0; i < 16; i++) {
    const gMat = new THREE.MeshBasicMaterial({
      color: 0xfff5cc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(gMat);
    const cone = new THREE.Mesh(gunFlashGeo, gMat);
    cone.visible = false;
    cone.userData.excludeFromBounds = true;
    group.add(cone);
    gunFlashPool.push(cone);
  }

  // Reusable FLARES symmetric curving white ribbon arcs (4 left/right pairs = 8 arcs per burst)
  const flareRibbonGeo = new THREE.CylinderGeometry(0.035, 0.085, 0.48, 6);
  flareRibbonGeo.rotateX(Math.PI / 2);
  disposables.push(flareRibbonGeo);
  const flareRibbonHeadGeo = new THREE.SphereGeometry(0.14, 8, 6);
  disposables.push(flareRibbonHeadGeo);
  const RIBBON_SEGMENTS = 10;
  const RIBBON_ARCS = 8;
  const ribbonPool: Array<{ segs: THREE.Mesh[]; head: THREE.Mesh }> = [];
  for (let a = 0; a < RIBBON_ARCS * 2; a++) {
    const segs: THREE.Mesh[] = [];
    for (let s = 0; s < RIBBON_SEGMENTS; s++) {
      const rMat = new THREE.MeshBasicMaterial({
        color: s < 3 ? 0xffffff : 0xe2ecff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      disposables.push(rMat);
      const m = new THREE.Mesh(flareRibbonGeo, rMat);
      m.visible = false;
      m.userData.excludeFromBounds = true;
      group.add(m);
      segs.push(m);
    }
    const hMat = new THREE.MeshBasicMaterial({
      color: 0xfff8dc,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(hMat);
    const head = new THREE.Mesh(flareRibbonHeadGeo, hMat);
    head.visible = false;
    head.userData.excludeFromBounds = true;
    group.add(head);
    ribbonPool.push({ segs, head });
  }

  // Soft additive feathered gradient texture for searchlight cones (never blows out the screen)
  let beamTex: THREE.CanvasTexture | null = null;
  if (typeof document !== 'undefined') {
    const bc = document.createElement('canvas');
    bc.width = 64;
    bc.height = 128;
    const bCtx = bc.getContext('2d');
    if (bCtx) {
      // Top (v=1, ground apex) brighter soft core fading smoothly toward bottom (v=0, wide sky end)
      const grad = bCtx.createLinearGradient(0, 0, 0, 128);
      grad.addColorStop(0.0, 'rgba(220, 238, 255, 0.92)');
      grad.addColorStop(0.28, 'rgba(200, 226, 255, 0.45)');
      grad.addColorStop(0.7, 'rgba(180, 214, 255, 0.14)');
      grad.addColorStop(1.0, 'rgba(170, 205, 255, 0.0)');
      bCtx.fillStyle = grad;
      bCtx.fillRect(0, 0, 64, 128);
      beamTex = new THREE.CanvasTexture(bc);
      beamTex.needsUpdate = true;
      disposables.push(beamTex);
    }
  }

  // Reusable SEARCHLIGHTS soft additive feathered gradient cone beams (max opacity 0.18)
  const beamGeo = new THREE.ConeGeometry(1.55, 1, 16, 1, true);
  beamGeo.translate(0, -0.5, 0); // apex at origin (0,0,0), widens toward -Y
  disposables.push(beamGeo);
  const SEARCHLIGHT_COUNT = 3;
  const searchlightOffsets: ReadonlyArray<readonly [number, number]> = [
    [-7.5, -5.5],
    [6.8, -6.5],
    [-1.2, 8.2],
  ];
  const searchlightPool: THREE.Mesh[] = [];
  for (let i = 0; i < SEARCHLIGHT_COUNT * 2; i++) {
    const bMat = new THREE.MeshBasicMaterial({
      map: beamTex ?? undefined,
      color: 0xdbeeff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(bMat);
    const beam = new THREE.Mesh(beamGeo, bMat);
    beam.visible = false;
    beam.userData.excludeFromBounds = true;
    group.add(beam);
    searchlightPool.push(beam);
  }

  // Reusable brown (#5c3818) + blue (#0088ff) pressurized liquid geyser stream pool for porta_potty shots
  const geyserDropGeo = new THREE.SphereGeometry(0.24, 7, 6);
  const geyserBrownMat = new THREE.MeshStandardMaterial({ color: 0x5c3818, roughness: 0.35, metalness: 0.08 });
  const geyserBlueMat = new THREE.MeshStandardMaterial({ color: 0x0088ff, roughness: 0.25, metalness: 0.1 });
  disposables.push(geyserDropGeo, geyserBrownMat, geyserBlueMat);
  const GEYSER_DROPS_PER_SHOT = 26;
  const geyserPool: THREE.Mesh[] = [];
  for (let i = 0; i < GEYSER_DROPS_PER_SHOT * 2; i++) {
    const mat = i % 2 === 0 ? geyserBrownMat : geyserBlueMat;
    const drop = new THREE.Mesh(geyserDropGeo, mat);
    drop.visible = false;
    drop.userData.excludeFromBounds = true;
    group.add(drop);
    geyserPool.push(drop);
  }

  // Subtle deterministic night_tracer starfield hemisphere
  const starCount = 320;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const h1 = ((Math.sin(i * 12.9898 + 1.3) * 43758.5453) % 1 + 1) % 1;
    const h2 = ((Math.sin(i * 78.233 + 4.7) * 43758.5453) % 1 + 1) % 1;
    const h3 = ((Math.sin(i * 39.425 + 9.1) * 43758.5453) % 1 + 1) % 1;
    const theta = h1 * Math.PI * 2;
    const phi = 0.16 + h2 * 1.18; // keep above horizon
    const rad = 132 + h3 * 16;
    starPositions[i * 3] = Math.cos(theta) * Math.cos(phi) * rad;
    starPositions[i * 3 + 1] = Math.sin(phi) * rad;
    starPositions[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * rad;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    color: 0xdbeafe,
    size: 0.72,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    fog: false,
  });
  const starField = new THREE.Points(starGeo, starMat);
  starField.visible = false;
  starField.userData.excludeFromBounds = true;
  group.add(starField);
  disposables.push(starGeo, starMat);

  // Split ocean / beach shoreline mesh for multi-biome `beach_coast` terrain
  let beachCoastMesh: THREE.Mesh | null = null;
  if (timeline.terrain === 'beach_coast' && typeof document !== 'undefined') {
    const bc = document.createElement('canvas');
    bc.width = 1024;
    bc.height = 128;
    const bctx = bc.getContext('2d');
    if (bctx) {
      // Plane spans x in [-130, 130]; shoreline sits around x = -2 .. +2
      const grad = bctx.createLinearGradient(0, 0, bc.width, 0);
      const uAt = (worldX: number) => Math.max(0, Math.min(1, (worldX + 130) / 260));
      grad.addColorStop(0.0, '#0f3d56');
      grad.addColorStop(uAt(-8), '#164e63');
      grad.addColorStop(uAt(-2.6), '#1d6c7d');
      grad.addColorStop(uAt(-0.8), '#d9f2f7'); // subtle surf foam band
      grad.addColorStop(uAt(0.4), '#8f724f'); // wet dark sand
      grad.addColorStop(uAt(3.2), '#c6a575'); // dry dune sand
      grad.addColorStop(1.0, '#bfa06e');
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, bc.width, bc.height);

      // Gentle deterministic wave ripple stripes on the ocean side (x < -1)
      bctx.fillStyle = 'rgba(220, 244, 252, 0.14)';
      for (let i = 0; i < 28; i++) {
        const wx = (i / 28) * uAt(-2.2) * bc.width;
        bctx.fillRect(wx, 0, 2.2, bc.height);
      }
      const coastTex = new THREE.CanvasTexture(bc);
      coastTex.colorSpace = THREE.SRGBColorSpace;
      coastTex.needsUpdate = true;
      const coastGeo = new THREE.PlaneGeometry(260, 260);
      coastGeo.rotateX(-Math.PI / 2);
      const coastMat = new THREE.MeshStandardMaterial({
        map: coastTex,
        roughness: 0.78,
        metalness: 0.06,
      });
      beachCoastMesh = new THREE.Mesh(coastGeo, coastMat);
      beachCoastMesh.position.y = 0.03;
      beachCoastMesh.receiveShadow = true;
      beachCoastMesh.userData.excludeFromBounds = true;
      group.add(beachCoastMesh);
      disposables.push(coastTex, coastGeo, coastMat);
    }
  }

  // Conditional ground transition disc for `orbital_earth` when camera frames a ground unit
  let orbitalGroundDisc: THREE.Mesh | null = null;
  let orbitalGroundMat: THREE.MeshStandardMaterial | null = null;
  if (timeline.terrain === 'orbital_earth') {
    const discGeo = new THREE.CircleGeometry(72, 48);
    discGeo.rotateX(-Math.PI / 2);
    orbitalGroundMat = new THREE.MeshStandardMaterial({
      color: 0x3f4756,
      roughness: 0.92,
      metalness: 0.05,
      transparent: true,
      opacity: 0,
    });
    orbitalGroundDisc = new THREE.Mesh(discGeo, orbitalGroundMat);
    orbitalGroundDisc.position.y = -0.02;
    orbitalGroundDisc.receiveShadow = true;
    orbitalGroundDisc.visible = false;
    orbitalGroundDisc.userData.excludeFromBounds = true;
    group.add(orbitalGroundDisc);
    disposables.push(discGeo, orbitalGroundMat);
  }

  // Scatter rocks & Jersey barriers only on appropriate terrains (skip ocean, runway_tarmac, orbital_earth)
  const allowRocks =
    timeline.terrain === 'desert_dunes' ||
    timeline.terrain === 'muddy_plains' ||
    timeline.terrain === 'snow_ridges' ||
    timeline.terrain === 'beach_coast';
  const allowBarriers =
    timeline.terrain === 'desert_dunes' || timeline.terrain === 'muddy_plains';

  if (allowRocks || allowBarriers) {
    const rockGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const barrierGeo = new THREE.BoxGeometry(2.1, 0.85, 0.55);
    const rockMat = makeCelToonMaterial(
      timeline.terrain === 'snow_ridges' ? 0x94a3b8 : 0x7e6d5a,
    );
    const barrierMat = makeCelToonMaterial(0x8a9199);
    disposables.push(rockGeo, barrierGeo, rockMat, barrierMat);
    const propAnchors: ReadonlyArray<readonly [number, number, boolean, number]> = [
      [-14.5, -9.2, false, 1.25],
      [13.8, -10.4, false, 1.5],
      [-16.2, 7.6, true, 1.0],
      [15.6, 8.8, false, 1.15],
      [-8.4, -14.8, true, 0.95],
      [6.2, -16.2, false, 1.7],
      [-21.5, -2.5, false, 2.0],
      [22.4, 1.4, false, 1.85],
      [-4.8, 15.5, false, 1.3],
      [9.4, 14.2, true, 1.05],
      [-18.8, -15.5, false, 1.9],
      [19.2, -14.6, false, 1.65],
      [-12.6, 17.4, false, 1.45],
      [2.2, 19.6, false, 1.55],
    ];
    for (let i = 0; i < propAnchors.length; i++) {
      const [px, pz, isBarrier, sc] = propAnchors[i];
      if (isBarrier && !allowBarriers) continue;
      if (!isBarrier && !allowRocks) continue;
      if (timeline.terrain === 'beach_coast' && px <= 2.5) continue;
      // Skip any prop accidentally overlapping a spawned unit
      const tooClose = timeline.spawns.some((sp) => Math.hypot(sp.pos.x - px, sp.pos.z - pz) < 4.0);
      if (tooClose) continue;
      const gY = sampleGroundHeight(timeline.terrain, px, pz);
      const prop = new THREE.Mesh(isBarrier ? barrierGeo : rockGeo, isBarrier ? barrierMat : rockMat);
      prop.castShadow = true;
      prop.receiveShadow = true;
      prop.userData.excludeFromBounds = true;
      if (isBarrier) {
        prop.scale.set(sc, sc * 0.95, sc);
        prop.position.set(px, gY + 0.4 * sc, pz);
        prop.rotation.y = i * 0.95;
      } else {
        prop.scale.set(sc * 1.15, sc * 0.62, sc * 0.95);
        prop.position.set(px, gY + 0.25 * sc, pz);
        prop.rotation.set(i * 0.21, i * 1.37, i * 0.14);
      }
      group.add(prop);
    }
  }

  // Reusable SPLASH vertical water plumes + expanding surface ring
  const splashCoreGeo = new THREE.CylinderGeometry(0.18, 0.92, 4.4, 10, 1, true);
  splashCoreGeo.translate(0, 2.2, 0);
  disposables.push(splashCoreGeo);
  const splashSprayGeo = new THREE.ConeGeometry(0.75, 3.1, 8, 1, true);
  splashSprayGeo.translate(0, 1.55, 0);
  disposables.push(splashSprayGeo);
  const splashRingGeo = new THREE.RingGeometry(0.65, 1.15, 24);
  splashRingGeo.rotateX(-Math.PI / 2);
  disposables.push(splashRingGeo);
  const splashPool: Array<{
    core: THREE.Mesh;
    leftSpray: THREE.Mesh;
    rightSpray: THREE.Mesh;
    ring: THREE.Mesh;
  }> = [];
  for (let i = 0; i < 8; i++) {
    const cMat = new THREE.MeshBasicMaterial({
      color: 0xf8fbff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const sMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const rMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposables.push(cMat, sMat, rMat);
    const core = new THREE.Mesh(splashCoreGeo, cMat);
    const leftSpray = new THREE.Mesh(splashSprayGeo, sMat);
    const rightSpray = new THREE.Mesh(splashSprayGeo, sMat);
    const ring = new THREE.Mesh(splashRingGeo, rMat);
    leftSpray.rotation.z = 0.28;
    rightSpray.rotation.z = -0.28;
    core.visible = false;
    leftSpray.visible = false;
    rightSpray.visible = false;
    ring.visible = false;
    core.userData.excludeFromBounds = true;
    leftSpray.userData.excludeFromBounds = true;
    rightSpray.userData.excludeFromBounds = true;
    ring.userData.excludeFromBounds = true;
    group.add(core, leftSpray, rightSpray, ring);
    splashPool.push({ core, leftSpray, rightSpray, ring });
  }

  // 1) Crisp expanding ground shockwave ring + bright instant flash core
  const shockTorusGeo = new THREE.TorusGeometry(1.0, 0.042, 8, 48);
  shockTorusGeo.rotateX(Math.PI / 2);
  disposables.push(shockTorusGeo);
  const shockwavePool: THREE.Mesh[] = [];
  const shockCorePool: THREE.Sprite[] = [];
  for (let i = 0; i < 8; i++) {
    const swMat = new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coreMat = new THREE.SpriteMaterial({
      map: fireTex ?? darkTex ?? undefined,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(swMat, coreMat);
    const ring = new THREE.Mesh(shockTorusGeo, swMat);
    const core = new THREE.Sprite(coreMat);
    ring.visible = false;
    core.visible = false;
    ring.userData.excludeFromBounds = true;
    core.userData.excludeFromBounds = true;
    group.add(ring, core);
    shockwavePool.push(ring);
    shockCorePool.push(core);
  }

  // 2) Motion dust puffs behind moving ground units (terrain-matched tint)
  const dustPool: THREE.Sprite[] = [];
  for (let i = 0; i < 64; i++) {
    const dMat = new THREE.SpriteMaterial({
      map: smokeTex ?? undefined,
      color: 0xd2b48c,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(dMat);
    const spr = new THREE.Sprite(dMat);
    spr.visible = false;
    spr.userData.excludeFromBounds = true;
    group.add(spr);
    dustPool.push(spr);
  }

  // 2b) Crisp high-altitude jet contrail ribbons
  const contrailGeo = new THREE.CylinderGeometry(0.055, 0.095, 1, 8);
  contrailGeo.rotateX(Math.PI / 2);
  disposables.push(contrailGeo);
  const contrailPool: THREE.Mesh[] = [];
  for (let i = 0; i < 96; i++) {
    const ctMat = new THREE.MeshBasicMaterial({
      color: 0xf4f9ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    disposables.push(ctMat);
    const seg = new THREE.Mesh(contrailGeo, ctMat);
    seg.visible = false;
    seg.userData.excludeFromBounds = true;
    group.add(seg);
    contrailPool.push(seg);
  }

  // 3) Persistent dark scorch crater decals on terrain after impacts / crashes
  const scorchCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;
  let scorchTex: THREE.CanvasTexture | null = null;
  if (scorchCanvas) {
    scorchCanvas.width = 128;
    scorchCanvas.height = 128;
    const sCtx = scorchCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0.0, 'rgba(8, 6, 5, 0.96)');
      grad.addColorStop(0.26, 'rgba(18, 15, 13, 0.88)');
      grad.addColorStop(0.46, 'rgba(68, 56, 44, 0.54)');
      grad.addColorStop(0.68, 'rgba(34, 29, 24, 0.36)');
      grad.addColorStop(1.0, 'rgba(34, 29, 24, 0.0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 128, 128);
      scorchTex = new THREE.CanvasTexture(scorchCanvas);
      scorchTex.needsUpdate = true;
      disposables.push(scorchTex);
    }
  }
  const scorchGeo = new THREE.PlaneGeometry(4.8, 4.8);
  scorchGeo.rotateX(-Math.PI / 2);
  disposables.push(scorchGeo);
  const scorchPool: THREE.Mesh[] = [];
  for (let i = 0; i < 36; i++) {
    const scMat = new THREE.MeshBasicMaterial({
      map: scorchTex ?? undefined,
      color: scorchTex ? 0xffffff : 0x161412,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    disposables.push(scMat);
    const decal = new THREE.Mesh(scorchGeo, scMat);
    decal.visible = false;
    decal.userData.excludeFromBounds = true;
    group.add(decal);
    scorchPool.push(decal);
  }

  const upX = new THREE.Vector3(1, 0, 0);
  const upY = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  let lastMood: LightingMoodId | null = null;
  let lastTerrain: string | null = null;
  let lastFlir: boolean | null = null;
  let baseHemiIntensity = 1.2;
  let baseSunIntensity = 2.0;
  let lastXrayGlow = false;

  const dimHex = (hex: number, factor: number): number => {
    const r = Math.min(255, Math.round(((hex >> 16) & 255) * factor));
    const g = Math.min(255, Math.round(((hex >> 8) & 255) * factor));
    const b = Math.min(255, Math.round((hex & 255) * factor));
    return (r << 16) | (g << 8) | b;
  };

  const applyAt = (
    t: number,
    camera: THREE.PerspectiveCamera,
    scene: THREE.Scene,
    lighting: TacLightingRefs,
  ): EvaluatedTacFrame => {
    const frame = evaluateTacAtTime(timeline, t, camera.aspect || 9 / 16);

    // 1) Mood lighting + seamless horizon fog + sky dome + procedural terrain ground
    const mood = resolveLightingMood(frame.mood);
    const isFlir =
      frame.camera.preset === 'FLIR' ||
      frame.activeFilter?.mode === 'FLIR_WHITE' ||
      frame.activeFilter?.mode === 'FLIR_BLACK';
    const isDayFlir =
      isFlir && (frame.mood === 'daylight_desert' || frame.mood === 'golden_dusk');
    const skyScale = isDayFlir ? (frame.mood === 'daylight_desert' ? 0.56 : 0.64) : 1;
    const horizonHex = isDayFlir ? dimHex(mood.skyHorizonHex, skyScale) : mood.skyHorizonHex;

    if (lastMood !== frame.mood || lastTerrain !== frame.terrain || lastFlir !== isFlir) {
      scene.background = new THREE.Color(horizonHex);
      lighting.skyDome.updateColors(
        isDayFlir ? dimHex(mood.skyTopHex, skyScale) : mood.skyTopHex,
        isDayFlir ? dimHex(mood.skyMidHex, skyScale) : mood.skyMidHex,
        horizonHex,
      );
      lighting.hemi.color.setHex(mood.hemiSkyHex);
      lighting.hemi.groundColor.setHex(mood.hemiGroundHex);
      baseHemiIntensity = isDayFlir
        ? frame.mood === 'daylight_desert'
          ? 0.85
          : 0.9
        : Math.max(1.1, mood.hemiIntensity);
      lighting.sun.color.setHex(mood.keyHex);
      baseSunIntensity = isDayFlir
        ? frame.mood === 'daylight_desert'
          ? 1.15
          : 1.25
        : mood.keyIntensity;
      lighting.sun.position.set(mood.keyPos[0], mood.keyPos[1], mood.keyPos[2]);
      lighting.rim.color.setHex(mood.rimHex);
      lighting.rim.intensity = Math.max(0.9, mood.rimIntensity);
      lighting.rim.position.set(mood.rimPos[0], mood.rimPos[1], mood.rimPos[2]);

      const gMat = lighting.ground.material as THREE.MeshStandardMaterial;
      const texKind = groundTextureKindForTerrain(frame.terrain);
      gMat.map = createProceduralGroundTexture(texKind, 14);
      gMat.color.setHex(
        frame.terrain === 'ocean'
          ? (frame.mood === 'night_tracer' ? 0x1e3f63 : 0x164e63)
          : frame.terrain === 'snow_ridges'
            ? (frame.mood === 'night_tracer' ? 0x8eaad1 : 0xdbeafe)
            : texKind === 'desert'
              ? (frame.mood === 'night_tracer' ? 0x6f685f : 0xc6a575)
              : texKind === 'mud'
                ? (frame.mood === 'night_tracer' ? 0x4f515e : 0x6a5c49)
                : texKind === 'tarmac'
                  ? (frame.mood === 'night_tracer' ? 0x3f4c63 : 0x4d5561)
                  : mood.groundTintHex,
      );
      gMat.needsUpdate = true;

      lastMood = frame.mood;
      lastTerrain = frame.terrain;
      lastFlir = isFlir;
    }

    // Subtle ambient dimming + bright orange-red projectile glow during XRAY
    const xrayOn = Boolean(frame.activeXray);
    lighting.hemi.intensity = baseHemiIntensity * (xrayOn ? 0.42 : 1);
    lighting.sun.intensity = baseSunIntensity * (xrayOn ? 0.55 : 1);
    if (lastXrayGlow !== xrayOn) {
      const projMats = [steelMat, brassMat, rocketOliveMat, samWhiteMat, samBandMat];
      for (const pm of projMats) {
        pm.emissive.setHex(xrayOn ? 0xff3b10 : 0x000000);
        pm.emissiveIntensity = xrayOn ? 1.65 : 0;
      }
      tungstenMat.emissive.setHex(xrayOn ? 0xff3b10 : 0xff9a2e);
      tungstenMat.emissiveIntensity = xrayOn ? 2.1 : 0.65;
      lastXrayGlow = xrayOn;
    }

    const camDistToTarget = Math.hypot(
      frame.camera.pos.x - frame.camera.target.x,
      frame.camera.pos.y - frame.camera.target.y,
      frame.camera.pos.z - frame.camera.target.z,
    );

    // Tightly fit 2048x2048 directional shadow frustum around active camera target so units stay grounded
    if (lighting.sun.castShadow) {
      const shExtent = Math.max(18, Math.min(72, camDistToTarget * 1.15 + 14));
      const keyDir = mood.keyPos;
      lighting.sun.position.set(
        frame.camera.target.x + keyDir[0] * 1.5,
        frame.camera.target.y + Math.max(22, keyDir[1] * 1.5),
        frame.camera.target.z + keyDir[2] * 1.5,
      );
      if (lighting.sun.target.parent !== scene) {
        scene.add(lighting.sun.target);
      }
      lighting.sun.target.position.set(
        frame.camera.target.x,
        frame.camera.target.y,
        frame.camera.target.z,
      );
      lighting.sun.target.updateMatrixWorld();
      const sCam = lighting.sun.shadow.camera;
      sCam.left = -shExtent;
      sCam.right = shExtent;
      sCam.top = shExtent;
      sCam.bottom = -shExtent;
      sCam.near = 2;
      sCam.far = 180;
      sCam.updateProjectionMatrix();
    }

    // Keep linear fog scaled cleanly across the expanded ±400m arena so jets & SAM duels read clearly
    const fogNear = Math.max(85, camDistToTarget * 1.45);
    const fogFar = Math.max(460, camDistToTarget + 320);
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.color.setHex(horizonHex);
      scene.fog.near = fogNear;
      scene.fog.far = fogFar;
    } else {
      scene.fog = new THREE.Fog(horizonHex, fogNear, fogFar);
    }

    // Keep orbital_earth ground hidden in high orbit, smoothly fading in a local ground disc when framing ground units
    if (frame.terrain === 'orbital_earth') {
      const framingGround = frame.camera.target.y <= 1.5 || frame.unitList.some(
        (u) => u.visible && u.pos.y <= 1.2 && frame.camera.targetLabel.includes(u.id),
      );
      lighting.ground.visible = false;
      if (orbitalGroundDisc && orbitalGroundMat) {
        const blend = framingGround
          ? Math.max(0.15, Math.min(1, 1 - Math.max(0, frame.camera.target.y - 0.5) / 4.5))
          : 0;
        orbitalGroundDisc.visible = blend > 0.01;
        orbitalGroundMat.opacity = blend * 0.94;
        orbitalGroundDisc.position.set(frame.camera.target.x, -0.02, frame.camera.target.z);
      }
    } else {
      lighting.ground.visible = true;
    }

    // Track orbital satellites whose detachable kinetic rod has already been released at time t
    const firedKineticRodAttackers = new Set<string>();
    for (let i = 0; i < timeline.derivedImpacts.length; i++) {
      const imp = timeline.derivedImpacts[i];
      if (imp.weaponKind === 'kinetic_rod' && frame.t >= imp.tFire) {
        firedKineticRodAttackers.add(imp.attackerId);
      }
    }

    // 2) Drive all units strictly from evaluateTacAtTime(timeline, t)
    let wreckSmokeIdx = 0;
    let crashSmokeIdx = 0;
    let crashEmberIdx = 0;
    let dmgSmokeIdx = 0;
    let dmgSparkIdx = 0;
    let boatSprayIdx = 0;

    for (let i = 0; i < frame.unitList.length; i++) {
      const u = frame.unitList[i];
      const vis = unitVisuals.get(u.id);
      if (!vis) continue;

      vis.root.visible = u.visible;
      vis.ring.visible = u.visible && vis.showRingBase;
      if (!u.visible) continue;

      if (u.alive) {
        vis.updateVisual(frame.t);
      }

      // Apply deterministic ASSEMBLE / EXPLODE_VIEW via explodedView.ts helper
      if (u.explodedAmount > 0.001) {
        const activeObj = vis.glbGroup ?? vis.fallbackGroup;
        if (!vis.explodedHandle || vis.explodedHandle.root !== activeObj) {
          if (vis.explodedHandle) disposeExplodedView(vis.explodedHandle);
          vis.explodedHandle = prepareExplodedView(activeObj);
        }
        applyExplodedView(vis.explodedHandle, u.explodedAmount, { spread: u.explodedSpread });
      } else if (vis.explodedHandle && vis.explodedHandle.lastAmount > 0.001) {
        applyExplodedView(vis.explodedHandle, 0, { spread: u.explodedSpread });
      }

      // Hide afterburner cones/plumes on grounded, stationary, parked, or destroyed aircraft
      if (vis.afterburnerNodes.length > 0) {
        const unitGroundY = sampleGroundHeight(frame.terrain, u.pos.x, u.pos.z);
        const isParked =
          u.asset.toLowerCase().includes('parked') || u.id.toLowerCase().includes('parked');
        const showAfterburner =
          u.alive &&
          !u.crashGrounded &&
          u.pos.y > 0.5 &&
          u.pos.y - unitGroundY > 0.5 &&
          u.speed > 0.05 &&
          !isParked;
        for (let b = 0; b < vis.afterburnerNodes.length; b++) {
          vis.afterburnerNodes[b].visible = showAfterburner;
        }
      }

      // Retract f16_lowpoly.glb landing gear wheels whenever airborne (y > 2)
      if (vis.landingGearNodes.length > 0) {
        const showGear = u.pos.y <= 2;
        for (let g = 0; g < vis.landingGearNodes.length; g++) {
          vis.landingGearNodes[g].visible = showGear;
        }
      }

      // Unconditionally keep embedded flash/blast/flame child meshes hidden in Command Console
      for (let f = 0; f < vis.embeddedFlashNodes.length; f++) {
        vis.embeddedFlashNodes[f].visible = false;
      }

      // Toggle detachable wing/tail sub-meshes deterministically (fully reversible on scrub-back)
      if (vis.detachableParts.length > 0) {
        let hidOne = false;
        for (let p = 0; p < vis.detachableParts.length; p++) {
          const dp = vis.detachableParts[p];
          if (u.wingBroken && u.brokenPart === dp.kind && !hidOne) {
            dp.obj.visible = false;
            hidOne = true;
          } else {
            dp.obj.visible = dp.origVisible;
          }
        }
      }

      // Hide detachable orbital kinetic rod once fired (fully reversible on scrub-back)
      if (vis.detachableRodNodes.length > 0) {
        const showRod = !firedKineticRodAttackers.has(u.id);
        for (let r = 0; r < vis.detachableRodNodes.length; r++) {
          vis.detachableRodNodes[r].visible = showRod;
        }
      }

      // Reversible darkened/charred wreckage tint once crashed or destroyed on ground
      vis.setWreckTint(u.crashGrounded);

      // Reversible XRAY dark-cyan wireframe shell on the active target actor
      const isXrayTarget = Boolean(frame.activeXray && frame.activeXray.actorId === u.id);
      vis.setXrayMode(isXrayTarget, xrayWireMat);

      // Reset scale each frame so squash-and-stretch is 100% reversible when scrubbing
      vis.root.scale.set(1, 1, 1);

      const activeRig = (vis.glbGroup ?? vis.fallbackGroup).userData.autoRig as
        | AutoRigMap
        | undefined;
      const hasRigParts = hasAnyAutoRigParts(activeRig);
      const unitGroundYForRig = sampleGroundHeight(frame.terrain, u.pos.x, u.pos.z);
      const isGroundUnit = !u.isBoat && u.pos.y - unitGroundYForRig <= 0.65 && !u.isAirCrash;

      let leanPitch = 0;
      let leanRoll = 0;
      let bobY = 0;

      if (activeRig && hasRigParts) {
        // Rotors: continuous deterministic spin when active or airborne
        const rotorActive =
          u.alive &&
          !u.crashGrounded &&
          (u.pos.y - unitGroundYForRig > 0.5 || u.speed > 0.1 || u.isAirCrash);
        for (let r = 0; r < activeRig.rotors.length; r++) {
          const ref = activeRig.rotors[r];
          ref.node.rotation.copy(ref.origRot);
          if (rotorActive) {
            const spinRate = ref.axisHint === 'y' ? 18 : 28;
            ref.node.rotation[ref.axisHint] = ref.origRot[ref.axisHint] + frame.t * spinRate;
          }
        }

        // Wheels: spin proportionally to ground velocity
        const wheelSpinAngle =
          u.alive && !u.crashGrounded && u.pos.y - unitGroundYForRig <= 0.65 && u.speed > 0.1
            ? frame.t * u.speed * 1.6
            : 0;
        for (let w = 0; w < activeRig.wheels.length; w++) {
          const ref = activeRig.wheels[w];
          ref.node.rotation.copy(ref.origRot);
          if (wheelSpinAngle !== 0) {
            ref.node.rotation.z = ref.origRot.z - wheelSpinAngle;
          }
        }

        // Landing gear: retract/hide whenever airborne (y > 2)
        const showAutoGear = u.pos.y <= 2;
        for (let g = 0; g < activeRig.gear.length; g++) {
          const ref = activeRig.gear[g];
          ref.node.visible = showAutoGear ? ref.origVisible : false;
        }

        // Turrets: smoothly yaw toward active AIM / FIRE target
        for (let tu = 0; tu < activeRig.turrets.length; tu++) {
          const ref = activeRig.turrets[tu];
          ref.node.rotation.y = ref.origRot.y + (u.alive ? u.aimYawDeltaRad : 0);
        }

        // Barrels: crisp backward kick + damped spring return on FIRE
        if (u.explodedAmount <= 0.001) {
          const barrelKick = u.alive ? u.recoilPulse * 0.28 : 0;
          for (let br = 0; br < activeRig.barrels.length; br++) {
            const ref = activeRig.barrels[br];
            ref.node.position.x = ref.origPos.x - barrelKick;
          }
        }
      } else {
        // Whole-body fallback for fused 1-mesh assets (outer scale stays strictly locked at 1,1,1)
        if (u.alive && !u.crashGrounded && u.speed > 0.1) {
          leanPitch = u.moveLeanPitch;
          leanRoll = u.moveLeanRoll;
          if (isGroundUnit) {
            bobY = Math.abs(Math.sin(frame.t * 9.5 + i * 0.7)) * 0.04;
          }
        }
      }

      // Deterministic embedded AnimationClip playback or gentle procedural idle life for GLB units
      if (vis.glbGroup && u.alive && !u.crashGrounded) {
        const glbUd = vis.glbGroup.userData as {
          mixer?: THREE.AnimationMixer;
          activeClipDuration?: number;
          category?: string;
          idle?: (t: number, dt?: number, opts?: { skipRotors?: boolean }) => void;
        };
        if (glbUd.mixer) {
          const clipDur = Math.max(0.01, glbUd.activeClipDuration ?? 1);
          glbUd.mixer.setTime(((frame.t % clipDur) + clipDur) % clipDur);
        } else if (glbUd.idle) {
          const isParkedAircraft =
            glbUd.category === 'aircraft' &&
            u.pos.y - unitGroundYForRig <= 0.5 &&
            u.speed <= 0.05;
          if (!isParkedAircraft) {
            glbUd.idle(frame.t, undefined, {
              skipRotors: Boolean(activeRig && activeRig.rotors.length > 0),
            });
          }
        }
      }

      const recoilBack = u.alive ? u.recoilPulse * 0.65 : 0;
      const recoilPitchKick = u.alive
        ? u.recoilPulse * (isGroundUnit ? 0.14 : 0.045)
        : 0;
      const rx = -Math.cos(u.yawRad) * recoilBack;
      const rz = Math.sin(u.yawRad) * recoilBack;
      const brokenRollTilt =
        u.wingBroken && u.alive && vis.detachableParts.length === 0
          ? (u.team === 'red' ? 0.24 : -0.24)
          : 0;

      // 4-corner terrain suspension damped spring for moving ground vehicles (tanks, trucks, IFVs, S-400)
      let suspY = u.pos.y + bobY;
      let suspPitch = u.pitchRad + leanPitch + recoilPitchKick;
      let suspRoll = u.rollRad + brokenRollTilt + leanRoll;
      if (isGroundUnit && isGroundVehicleAsset(u.asset) && u.alive && !u.isAirCrash) {
        const wbs = (vis.glbGroup ?? vis.fallbackGroup).userData?.worldBoxSize as
          | { widthM?: number; lengthM?: number }
          | undefined;
        const halfL = Math.max(1.2, (wbs?.lengthM ?? 6.5) * 0.36);
        const halfW = Math.max(0.85, (wbs?.widthM ?? 3.2) * 0.36);
        const fwdX = Math.cos(u.yawRad);
        const fwdZ = -Math.sin(u.yawRad);
        const rgtX = Math.sin(u.yawRad);
        const rgtZ = Math.cos(u.yawRad);
        const hFL = sampleGroundHeight(frame.terrain, u.pos.x + fwdX * halfL - rgtX * halfW, u.pos.z + fwdZ * halfL - rgtZ * halfW);
        const hFR = sampleGroundHeight(frame.terrain, u.pos.x + fwdX * halfL + rgtX * halfW, u.pos.z + fwdZ * halfL + rgtZ * halfW);
        const hBL = sampleGroundHeight(frame.terrain, u.pos.x - fwdX * halfL - rgtX * halfW, u.pos.z - fwdZ * halfL - rgtZ * halfW);
        const hBR = sampleGroundHeight(frame.terrain, u.pos.x - fwdX * halfL + rgtX * halfW, u.pos.z - fwdZ * halfL + rgtZ * halfW);
        const targetY = (hFL + hFR + hBL + hBR) * 0.25 + bobY;
        const rawSlopePitch = Math.atan2((hFL + hFR) * 0.5 - (hBL + hBR) * 0.5, halfL * 2);
        const rawSlopeRoll = Math.atan2((hFL + hBL) * 0.5 - (hFR + hBR) * 0.5, halfW * 2);
        const targetPitch = Math.max(-0.42, Math.min(0.42, rawSlopePitch)) + leanPitch + recoilPitchKick;
        const targetRoll = Math.max(-0.42, Math.min(0.42, rawSlopeRoll)) + brokenRollTilt + leanRoll;

        let st = suspensionStates.get(u.id);
        if (!st || frame.t < st.lastT || frame.t - st.lastT > 0.25) {
          st = { y: targetY, vy: 0, pitch: targetPitch, vp: 0, roll: targetRoll, vr: 0, lastT: frame.t };
          suspensionStates.set(u.id, st);
        } else {
          const dt = Math.min(0.05, Math.max(0.001, frame.t - st.lastT));
          const kPos = 72;
          const cPos = 13.5;
          const kAng = 64;
          const cAng = 11.8;
          st.vy += (kPos * (targetY - st.y) - cPos * st.vy) * dt;
          st.y += st.vy * dt;
          st.vp += (kAng * (targetPitch - st.pitch) - cAng * st.vp) * dt;
          st.pitch += st.vp * dt;
          st.vr += (kAng * (targetRoll - st.roll) - cAng * st.vr) * dt;
          st.roll += st.vr * dt;
          st.lastT = frame.t;
        }
        suspY = st.y;
        suspPitch = st.pitch;
        suspRoll = st.roll;
      }

      const existingWreck = wreckStates.get(u.id);
      if (existingWreck) {
        if (
          u.alive ||
          u.destroyedAt === null ||
          frame.t < u.destroyedAt ||
          frame.t < existingWreck.settledAtT - 1e-4
        ) {
          wreckStates.delete(u.id);
        }
      }
      const lockedWreck = wreckStates.get(u.id);
      if (lockedWreck && lockedWreck.wreckState === 'settled') {
        // Locked permanently at settled resting spot — zero gravity or Box3 push-out jitter
        vis.root.position.set(lockedWreck.x, lockedWreck.y, lockedWreck.z);
        vis.root.rotation.order = 'YZX';
        vis.root.rotation.y = lockedWreck.yawRad;
        vis.root.rotation.z = lockedWreck.pitchRad;
        vis.root.rotation.x = lockedWreck.rollRad;
      } else {
        vis.root.position.set(u.pos.x + rx, suspY, u.pos.z + rz);
        // YZX applies local fuselage roll (X) first, then nose-down pitch (Z), then heading yaw (Y)
        vis.root.rotation.order = 'YZX';
        vis.root.rotation.y = u.yawRad;
        vis.root.rotation.z = suspPitch;
        vis.root.rotation.x = suspRoll;
      }
      if (u.team !== 'prop' && vis.ring.visible) {
        vis.ring.position.set(u.pos.x, u.pos.y + 0.03, u.pos.z);
        (vis.ring.material as THREE.MeshBasicMaterial).opacity = u.alive ? 0.56 : 0;
      }

      // Hull damage smoke + sparks when hp < 60 or wingBroken
      if (u.damaged && (!u.isAirCrash || !u.crashGrounded) && !(lockedWreck && lockedWreck.wreckState === 'settled')) {
        const sparkCount = u.wingBroken ? 4 : 2;
        for (let k = 0; k < 4; k++) {
          const sSpr = dmgSmokePool[dmgSmokeIdx++];
          if (!sSpr) break;
          const cyc = (frame.t * 1.1 + k * 0.25 + i * 0.13) % 1;
          const sz = (u.wingBroken ? 0.85 : 0.6) + cyc * 1.85;
          const backX = -Math.cos(u.yawRad);
          const backZ = Math.sin(u.yawRad);
          const px = u.pos.x + backX * (0.4 + cyc * (u.wingBroken ? 3.2 : 1.1)) + TAC_GLOBAL_WIND_XZ.x * cyc * 0.85;
          const py = u.pos.y + 0.55 + cyc * 1.9;
          const pz = u.pos.z + backZ * (0.4 + cyc * (u.wingBroken ? 3.2 : 1.1)) + TAC_GLOBAL_WIND_XZ.z * cyc * 0.85;
          const blastPush = frame.shockwaves.length > 0
            ? computeBlastImpulse({ x: px, y: py, z: pz }, frame.t, frame.shockwaves, 28, 6.5)
            : { x: 0, y: 0, z: 0 };
          sSpr.visible = true;
          sSpr.position.set(px + blastPush.x * cyc, py + blastPush.y * cyc, pz + blastPush.z * cyc);
          sSpr.scale.set(sz, sz, 1);
          (sSpr.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - cyc) * 0.62);
        }
        for (let k = 0; k < sparkCount; k++) {
          const kSpr = dmgSparkPool[dmgSparkIdx++];
          if (!kSpr) break;
          const flick = Math.sin(frame.t * 28 + k * 3.1 + i);
          if (flick > -0.25) {
            kSpr.visible = true;
            kSpr.position.set(
              u.pos.x + Math.sin(frame.t * 14 + k * 2.2) * 0.65,
              u.pos.y + 0.6 + ((frame.t * 3.2 + k * 0.37) % 1) * 0.85,
              u.pos.z + Math.cos(frame.t * 12 + k * 1.9) * 0.65,
            );
            const sz = 0.45 + Math.abs(flick) * 0.4;
            kSpr.scale.set(sz, sz, 1);
            (kSpr.material as THREE.SpriteMaterial).opacity = 0.72 + Math.abs(flick) * 0.25;
          } else {
            kSpr.visible = false;
          }
        }
      }

      // Boat water spray around hit / listing / sinking hulls
      if (u.isBoat && (u.damaged || !u.alive)) {
        for (let k = 0; k < 4; k++) {
          const bSpr = boatSprayPool[boatSprayIdx++];
          if (!bSpr) break;
          const cyc = (frame.t * 0.9 + k * 0.25 + i * 0.17) % 1;
          const ang = k * (Math.PI * 0.5) + frame.t * 0.4;
          bSpr.visible = true;
          bSpr.position.set(
            u.pos.x + Math.cos(ang) * (1.2 + cyc * 2.1),
            Math.max(0.08, u.pos.y + u.sinkOffset + 0.15 + Math.sin(cyc * Math.PI) * 1.1),
            u.pos.z + Math.sin(ang) * (1.2 + cyc * 2.1),
          );
          const sz = 0.9 + cyc * 1.6;
          bSpr.scale.set(sz, sz, 1);
          (bSpr.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - cyc) * 0.65);
        }
      }

      // Continuous dark smoke + ember trail along the exact ballistic path of falling aircraft
      if (u.isAirCrash && u.destroyedAt !== null && u.destroyPos !== null) {
        const groundFade =
          u.crashGrounded && u.crashGroundAt !== null
            ? Math.max(0, 1 - (frame.t - u.crashGroundAt) / 2.2)
            : 1;
        if (groundFade > 0.01 && u.crashDt > 0.01) {
          const trailSpan = Math.min(u.crashDt, 1.35);
          for (let k = 0; k < CRASH_TRAIL_SAMPLES; k++) {
            const frac = k / Math.max(1, CRASH_TRAIL_SAMPLES - 1);
            const dtS = Math.max(0, u.crashDt - frac * trailSpan);
            const trailPt = evalAirCrashAtDt(u.destroyPos, u.crashVx, u.crashVz, dtS);
            const windAge = frac * trailSpan;
            const sx = trailPt.x + TAC_GLOBAL_WIND_XZ.x * windAge * 0.8;
            const sy = Math.max(0.15, trailPt.y);
            const sz = trailPt.z + TAC_GLOBAL_WIND_XZ.z * windAge * 0.8;
            const driftLift = frac * (0.45 + (u.crashGrounded ? 0.9 : 0.25));
            const wobX = Math.sin(k * 2.3 + frame.t * 2.4 + i) * 0.16 * frac;
            const wobZ = Math.cos(k * 1.9 + frame.t * 2.1 + i) * 0.16 * frac;
            const cPush = frame.shockwaves.length > 0
              ? computeBlastImpulse({ x: sx, y: sy + driftLift, z: sz }, frame.t, frame.shockwaves, 32, 7.5)
              : { x: 0, y: 0, z: 0 };

            const sSpr = crashSmokePool[crashSmokeIdx++];
            if (sSpr) {
              const sSize = 0.95 + frac * 2.15;
              sSpr.visible = true;
              sSpr.position.set(sx + wobX + cPush.x * frac, sy + driftLift + cPush.y * frac, sz + wobZ + cPush.z * frac);
              sSpr.scale.set(sSize, sSize, 1);
              (sSpr.material as THREE.SpriteMaterial).opacity =
                Math.max(0, (1 - frac * 0.72) * 0.72 * groundFade);
            }

            const eSpr = crashEmberPool[crashEmberIdx++];
            if (eSpr) {
              const flick = 0.65 + 0.35 * Math.sin(frame.t * 24 + k * 2.7 + i);
              const eAlpha = (u.crashGrounded ? groundFade * 0.45 : 1) * (1 - frac * 0.82) * flick;
              if (eAlpha > 0.04) {
                const eSize = (0.72 - frac * 0.32) * (0.85 + 0.3 * flick);
                eSpr.visible = true;
                eSpr.position.set(
                  sx - wobX * 0.5 + cPush.x * frac * 0.85,
                  sy + driftLift * 0.35 + cPush.y * frac * 0.5,
                  sz - wobZ * 0.5 + cPush.z * frac * 0.85,
                );
                eSpr.scale.set(eSize, eSize, 1);
                (eSpr.material as THREE.SpriteMaterial).opacity = Math.min(0.95, eAlpha * 0.9);
              } else {
                eSpr.visible = false;
              }
            }
          }
        }
      }

      // Volumetric-feeling layered billowing smoke (dark soot core + larger lighter outer drift)
      const wsSmoke = wreckStates.get(u.id);
      const isSettledWreck = Boolean(wsSmoke && wsSmoke.wreckState === 'settled');
      if (!u.alive && u.deadAtSec !== null && (!u.isAirCrash || u.crashGrounded || isSettledWreck)) {
        const smokeStart = isSettledWreck && wsSmoke
          ? wsSmoke.settledAtT
          : u.isAirCrash && u.crashGroundAt !== null
            ? u.crashGroundAt
            : u.deadAtSec;
        const anchor = isSettledWreck && wsSmoke
          ? { x: wsSmoke.x, y: wsSmoke.y, z: wsSmoke.z }
          : u.isAirCrash && u.crashGroundPos !== null
            ? u.crashGroundPos
            : u.pos;
        const deadAge = Math.max(0, frame.t - smokeStart);
        for (let p = 0; p < 6; p++) {
          const coreSpr = wreckSmokePool[wreckSmokeIdx++];
          const outerSpr = wreckSmokePool[wreckSmokeIdx++];
          if (!coreSpr || !outerSpr) break;
          const cyc = (deadAge * 0.48 + p / 6) % 1;
          const py = anchor.y + 0.5 + cyc * 6.8;
          const driftX = cyc * TAC_GLOBAL_WIND_XZ.x * 1.65;
          const driftZ = cyc * TAC_GLOBAL_WIND_XZ.z * 1.65;
          const swayX = Math.sin(cyc * 5.2 + i * 1.3 + p) * (0.24 + cyc * 0.85);
          const swayZ = Math.cos(cyc * 4.1 + p * 1.1) * (0.22 + cyc * 0.65);
          const wPush = frame.shockwaves.length > 0
            ? computeBlastImpulse({ x: anchor.x + driftX, y: py, z: anchor.z + driftZ }, frame.t, frame.shockwaves, 36, 8.5)
            : { x: 0, y: 0, z: 0 };

          // Tight dark inner soot core
          const coreSz = 1.05 + cyc * 2.55;
          coreSpr.visible = true;
          coreSpr.position.set(
            anchor.x + swayX + driftX * 0.55 + wPush.x * cyc * 0.6,
            py + wPush.y * cyc * 0.4,
            anchor.z + swayZ + driftZ * 0.55 + wPush.z * cyc * 0.6,
          );
          coreSpr.scale.set(coreSz, coreSz, 1);
          const cMat = coreSpr.material as THREE.SpriteMaterial;
          cMat.color.setHex(cyc < 0.2 ? 0x2a1f18 : 0x181b20);
          cMat.opacity = Math.max(0, Math.sin(cyc * Math.PI) * 0.76);

          // Larger lighter billowing outer drift envelope
          const outerSz = 1.75 + cyc * 4.45;
          outerSpr.visible = true;
          outerSpr.position.set(
            anchor.x + swayX * 1.35 + driftX + wPush.x * cyc,
            py + 0.45 + cyc * 0.9 + wPush.y * cyc * 0.6,
            anchor.z + swayZ * 1.2 + driftZ + wPush.z * cyc,
          );
          outerSpr.scale.set(outerSz, outerSz, 1);
          const oMat = outerSpr.material as THREE.SpriteMaterial;
          oMat.color.setHex(cyc < 0.28 ? 0x706256 : 0x67707c);
          oMat.opacity = Math.max(0, Math.sin(cyc * Math.PI) * 0.4);
        }
      }
    }
    for (let i = wreckSmokeIdx; i < wreckSmokePool.length; i++) wreckSmokePool[i].visible = false;
    for (let i = crashSmokeIdx; i < crashSmokePool.length; i++) crashSmokePool[i].visible = false;
    for (let i = crashEmberIdx; i < crashEmberPool.length; i++) crashEmberPool[i].visible = false;
    for (let i = dmgSmokeIdx; i < dmgSmokePool.length; i++) dmgSmokePool[i].visible = false;
    for (let i = dmgSparkIdx; i < dmgSparkPool.length; i++) dmgSparkPool[i].visible = false;
    for (let i = boatSprayIdx; i < boatSprayPool.length; i++) boatSprayPool[i].visible = false;

    // 2b) Tumbling wing/tail debris + detached explosion/crash debris chunks
    let wingSlotIdx = 0;
    let chunkSlotIdx = 0;
    for (let i = 0; i < frame.debrisPieces.length; i++) {
      const deb = frame.debrisPieces[i];
      if (deb.part === 'chunk') {
        const chunkMesh = debrisChunkPool[chunkSlotIdx++];
        if (!chunkMesh) continue;
        const sc = deb.scale ?? 1;
        chunkMesh.visible = true;
        chunkMesh.position.set(deb.pos.x, deb.pos.y, deb.pos.z);
        chunkMesh.rotation.set(deb.rot.x, deb.rot.y, deb.rot.z);
        chunkMesh.scale.set(sc * 1.15, sc * 0.72, sc * 0.9);
      } else {
        const slot = wingDebrisPool[wingSlotIdx++];
        if (!slot) continue;
        const mesh = deb.part === 'wing' ? slot.wing : slot.tail;
        const other = deb.part === 'wing' ? slot.tail : slot.wing;
        other.visible = false;
        mesh.visible = true;
        mesh.position.set(deb.pos.x, deb.pos.y, deb.pos.z);
        mesh.rotation.set(deb.rot.x, deb.rot.y, deb.rot.z);
      }
    }
    for (let i = wingSlotIdx; i < wingDebrisPool.length; i++) {
      wingDebrisPool[i].wing.visible = false;
      wingDebrisPool[i].tail.visible = false;
    }
    for (let i = chunkSlotIdx; i < debrisChunkPool.length; i++) {
      debrisChunkPool[i].visible = false;
    }

    // 2c) Universal per-frame solid Box3 collision (includes raised S-400 tubes, turrets, masts)
    const groundedObstacles: Array<{ id: string; box: THREE.Box3 }> = [];
    for (let i = 0; i < timeline.spawns.length; i++) {
      const sp = timeline.spawns[i];
      const u = frame.units[sp.id];
      const vis = unitVisuals.get(sp.id);
      if (!u || !vis || !u.visible || !vis.root.visible) continue;
      let uBox = tmpUnitBoxes.get(sp.id);
      if (!uBox) {
        uBox = new THREE.Box3();
        tmpUnitBoxes.set(sp.id, uBox);
      }
      computeSolidWorldBox(vis.glbGroup ?? vis.fallbackGroup, uBox);
      const uGroundY = sampleGroundHeight(frame.terrain, u.pos.x, u.pos.z);
      if (!isAirborneAssetName(sp.asset) && !u.isAirCrash && !uBox.isEmpty() && uBox.min.y <= uGroundY + 2.5) {
        groundedObstacles.push({ id: sp.id, box: uBox });
      }
    }

    let colBurstIdx = 0;
    const emitCollisionBurst = (cx: number, cy: number, cz: number, intensity = 1.0) => {
      if (colBurstIdx >= MAX_COLLISION_BURSTS) return;
      const bIdx = colBurstIdx++;
      const fSpr = collisionFlashPool[bIdx];
      const pulse = 0.72 + 0.28 * Math.sin(frame.t * 34 + bIdx * 1.7);
      const fSize = (2.6 + pulse * 1.4) * intensity;
      fSpr.visible = true;
      fSpr.position.set(cx, cy, cz);
      fSpr.scale.set(fSize, fSize, 1);
      (fSpr.material as THREE.SpriteMaterial).opacity = Math.min(0.95, 0.78 * pulse);

      for (let s = 0; s < SPARKS_PER_COLLISION_BURST; s++) {
        const kSpr = collisionSparkPool[bIdx * SPARKS_PER_COLLISION_BURST + s];
        const ang = (s / SPARKS_PER_COLLISION_BURST) * Math.PI * 2 + frame.t * 3.1;
        const cyc = (frame.t * 2.6 + s * 0.13 + bIdx * 0.2) % 1;
        const dist = (0.5 + cyc * 2.8) * intensity;
        const sy = Math.max(0.15, cy + Math.sin(cyc * Math.PI) * 1.6 * intensity);
        kSpr.visible = true;
        kSpr.position.set(cx + Math.cos(ang) * dist, sy, cz + Math.sin(ang) * dist);
        const kSz = (0.68 - cyc * 0.34) * intensity;
        kSpr.scale.set(kSz, kSz, 1);
        (kSpr.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - cyc) * 0.92);
      }
    };

    const resolveDeflectXZ = (moverBox: THREE.Box3, obsBox: THREE.Box3, pad: number): { dx: number; dz: number; hitX: number; hitY: number; hitZ: number } => {
      const mCtrX = (moverBox.min.x + moverBox.max.x) * 0.5;
      const mCtrZ = (moverBox.min.z + moverBox.max.z) * 0.5;
      const pushLeft = moverBox.max.x - obsBox.min.x + pad;
      const pushRight = obsBox.max.x - moverBox.min.x + pad;
      const pushBack = moverBox.max.z - obsBox.min.z + pad;
      const pushFront = obsBox.max.z - moverBox.min.z + pad;
      const minPush = Math.min(pushLeft, pushRight, pushBack, pushFront);
      let dx = 0;
      let dz = 0;
      if (minPush === pushLeft) dx = -pushLeft;
      else if (minPush === pushRight) dx = pushRight;
      else if (minPush === pushBack) dz = -pushBack;
      else dz = pushFront;
      const hitX = Math.max(obsBox.min.x, Math.min(obsBox.max.x, mCtrX));
      const hitZ = Math.max(obsBox.min.z, Math.min(obsBox.max.z, mCtrZ));
      const hitY = Math.max(obsBox.min.y + 0.35, Math.min(obsBox.max.y, (moverBox.min.y + moverBox.max.y) * 0.5));
      return { dx, dz, hitX, hitY, hitZ };
    };

    if (timeline.spawns.length > 0) {
      // Flying or crashing aircraft vs grounded vehicles/structures (including raised S-400 tubes)
      for (let i = 0; i < timeline.spawns.length; i++) {
        const sp = timeline.spawns[i];
        const u = frame.units[sp.id];
        const vis = unitVisuals.get(sp.id);
        if (!u || !vis || !u.visible || !vis.root.visible) continue;
        if (!isAirborneAssetName(sp.asset) && !u.isAirCrash) continue;

        const existingWs = wreckStates.get(sp.id);
        if (existingWs && existingWs.wreckState === 'settled') {
          // Already settled once — keep resting spot fixed and only fade brief impact flash
          vis.root.position.set(existingWs.x, existingWs.y, existingWs.z);
          const settleAge = frame.t - existingWs.settledAtT;
          if (settleAge >= 0 && settleAge <= 0.65) {
            const fade = Math.max(0.15, 1 - settleAge / 0.65);
            emitCollisionBurst(
              existingWs.impactBurstX,
              existingWs.impactBurstY,
              existingWs.impactBurstZ,
              0.95 * fade,
            );
          }
          continue;
        }

        const pBox = tmpUnitBoxes.get(sp.id);
        if (!pBox || pBox.isEmpty()) continue;

        if (u.alive && !u.isAirCrash) {
          for (let oi = 0; oi < groundedObstacles.length; oi++) {
            const obs = groundedObstacles[oi];
            if (obs.id === sp.id) continue;
            if (!pBox.intersectsBox(obs.box)) continue;
            // Alive & flying: push smoothly upward over boxB.max.y + 1.5m so it clears tubes cleanly
            const safeMinY = obs.box.max.y + 1.5;
            const lift = Math.max(0, safeMinY - pBox.min.y);
            if (lift > 0.01) {
              vis.root.position.y += lift;
            } else {
              const def = resolveDeflectXZ(pBox, obs.box, 0.75);
              vis.root.position.x += def.dx * 0.5;
              vis.root.position.z += def.dz * 0.5;
            }
            computeSolidWorldBox(vis.glbGroup ?? vis.fallbackGroup, pBox);
          }
          continue;
        }

        // Destroyed / crashing aircraft: detect FIRST ground touch (y <= groundY) OR FIRST Box3 impact,
        // resolve separation ONCE outside every grounded unit (wreckRadius + unitRadius + 1.5m),
        // snap y to ground (0 on flat terrain), zero velocity, and lock wreckState = 'settled'.
        const gYNow = sampleGroundHeight(frame.terrain, vis.root.position.x, vis.root.position.z);
        const hitGroundFirst = u.crashGrounded || vis.root.position.y <= gYNow + 0.05;
        let firstHitObs: { id: string; box: THREE.Box3 } | null = null;
        for (let oi = 0; oi < groundedObstacles.length; oi++) {
          const obs = groundedObstacles[oi];
          if (obs.id === sp.id) continue;
          if (pBox.intersectsBox(obs.box)) {
            firstHitObs = obs;
            break;
          }
        }

        if (hitGroundFirst || firstHitObs) {
          const wSizeX = pBox.max.x - pBox.min.x;
          const wSizeZ = pBox.max.z - pBox.min.z;
          const wreckRadius = Math.max(2.4, Math.hypot(wSizeX, wSizeZ) * 0.45);
          let rx = vis.root.position.x;
          let rz = vis.root.position.z;
          let burstX = rx;
          let burstY = Math.max(0.4, vis.root.position.y);
          let burstZ = rz;

          if (firstHitObs) {
            const def0 = resolveDeflectXZ(pBox, firstHitObs.box, 1.5);
            burstX = def0.hitX;
            burstY = def0.hitY;
            burstZ = def0.hitZ;
          }

          for (let pass = 0; pass < 6; pass++) {
            let moved = false;
            for (let oi = 0; oi < groundedObstacles.length; oi++) {
              const obs = groundedObstacles[oi];
              if (obs.id === sp.id) continue;
              const oCtrX = (obs.box.min.x + obs.box.max.x) * 0.5;
              const oCtrZ = (obs.box.min.z + obs.box.max.z) * 0.5;
              const oSizeX = obs.box.max.x - obs.box.min.x;
              const oSizeZ = obs.box.max.z - obs.box.min.z;
              const unitRadius = Math.max(1.8, Math.hypot(oSizeX, oSizeZ) * 0.45);
              const minClear = wreckRadius + unitRadius + 1.5;
              const dx = rx - oCtrX;
              const dz = rz - oCtrZ;
              const dist = Math.hypot(dx, dz);
              if (dist < minClear) {
                const nx = dist > 1e-3 ? dx / dist : Math.cos(u.yawRad + Math.PI * 0.5);
                const nz = dist > 1e-3 ? dz / dist : -Math.sin(u.yawRad + Math.PI * 0.5);
                const push = minClear - dist + 0.1;
                rx += nx * push;
                rz += nz * push;
                moved = true;
              }
            }
            if (!moved) break;
          }

          const settledY = sampleGroundHeight(frame.terrain, rx, rz);
          const settledPitch = -0.22;
          const settledRoll = sp.team === 'red' ? 0.34 : -0.32;
          const settledYaw = u.yawRad;

          wreckStates.set(sp.id, {
            wreckState: 'settled',
            x: rx,
            y: settledY,
            z: rz,
            yawRad: settledYaw,
            pitchRad: settledPitch,
            rollRad: settledRoll,
            velocity: { x: 0, y: 0, z: 0 },
            settledAtT: frame.t,
            destroyedAt: u.destroyedAt ?? frame.t,
            impactBurstX: burstX,
            impactBurstY: burstY,
            impactBurstZ: burstZ,
          });

          vis.root.position.set(rx, settledY, rz);
          vis.root.rotation.order = 'YZX';
          vis.root.rotation.y = settledYaw;
          vis.root.rotation.z = settledPitch;
          vis.root.rotation.x = settledRoll;
          computeSolidWorldBox(vis.glbGroup ?? vis.fallbackGroup, pBox);
          emitCollisionBurst(burstX, burstY, burstZ, 1.15);
        }
      }

      // Detached wing/tail & explosion debris chunks vs grounded vehicles/structures
      for (let i = 0; i < debrisChunkPool.length; i++) {
        const mesh = debrisChunkPool[i];
        if (!mesh.visible) continue;
        tmpDebBox.setFromObject(mesh);
        for (let oi = 0; oi < groundedObstacles.length; oi++) {
          const obs = groundedObstacles[oi];
          if (!tmpDebBox.intersectsBox(obs.box)) continue;
          const def = resolveDeflectXZ(tmpDebBox, obs.box, 0.25);
          mesh.position.x += def.dx;
          mesh.position.z += def.dz;
          emitCollisionBurst(def.hitX, def.hitY, def.hitZ, 0.52);
          break;
        }
      }
      for (let i = 0; i < wingDebrisPool.length; i++) {
        const slot = wingDebrisPool[i];
        const parts = [slot.wing, slot.tail];
        for (let pi = 0; pi < parts.length; pi++) {
          const mesh = parts[pi];
          if (!mesh.visible) continue;
          tmpDebBox.setFromObject(mesh);
          for (let oi = 0; oi < groundedObstacles.length; oi++) {
            const obs = groundedObstacles[oi];
            if (!tmpDebBox.intersectsBox(obs.box)) continue;
            const def = resolveDeflectXZ(tmpDebBox, obs.box, 0.3);
            mesh.position.x += def.dx;
            mesh.position.z += def.dz;
            emitCollisionBurst(def.hitX, def.hitY, def.hitZ, 0.72);
            break;
          }
        }
      }
    }

    for (let i = colBurstIdx; i < MAX_COLLISION_BURSTS; i++) {
      collisionFlashPool[i].visible = false;
      for (let s = 0; s < SPARKS_PER_COLLISION_BURST; s++) {
        collisionSparkPool[i * SPARKS_PER_COLLISION_BURST + s].visible = false;
      }
    }

    // 3) Real 3D munitions (APFSDS/shell, S-24 rocket, cold-launch S-400/SAM missile) + smoke ribbons
    // 3) Real 3D munitions (APFSDS/shell, S-24 rocket, cold-launch SAM, porta_potty brown+blue geyser)
    let trailIdx = 0;
    let geyserIdx = 0;
    for (let i = 0; i < projPool.length; i++) {
      const slot = projPool[i];
      const p = frame.projectiles[i];
      if (!p) {
        slot.root.visible = false;
        continue;
      }

      if (p.weaponKind === 'geyser') {
        // Hide all metal munition bodies; render pressurized brown (#5c3818) + blue (#0088ff) liquid stream!
        slot.root.visible = false;
        const p0 = p.launchPos;
        const p1 = p.impactPos;
        const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y, p1.z - p0.z);
        const arcH = Math.min(7.5, 4.2 + dist * 0.22);
        for (let k = 0; k < GEYSER_DROPS_PER_SHOT; k++) {
          const drop = geyserPool[geyserIdx++];
          if (!drop) break;
          const backFrac = k / (GEYSER_DROPS_PER_SHOT - 1);
          const u = Math.max(0, Math.min(1, p.progress - backFrac * 0.58));
          if (u <= 0.005) {
            drop.visible = false;
            continue;
          }
          const wobX = Math.sin(k * 2.7 + frame.t * 14) * (0.12 + u * 0.45);
          const wobZ = Math.cos(k * 3.1 + frame.t * 13) * (0.12 + u * 0.45);
          const gx = p0.x + (p1.x - p0.x) * u + wobX;
          const gy = p0.y + (p1.y - p0.y) * u + arcH * 4 * u * (1 - u) + Math.sin(k * 1.9 + frame.t * 11) * 0.16;
          const gz = p0.z + (p1.z - p0.z) * u + wobZ;
          const sz = (0.75 + Math.sin(k * 1.7) * 0.32 + u * 0.95) * (1 - backFrac * 0.25);
          drop.visible = true;
          drop.position.set(gx, gy, gz);
          drop.scale.set(sz, sz * (1.25 + (k % 3) * 0.25), sz);
        }
        continue;
      }

      slot.root.visible = true;
      slot.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      dirVec.set(p.dir.x, p.dir.y, p.dir.z);
      if (dirVec.lengthSq() > 1e-4) {
        dirVec.normalize();
        slot.root.quaternion.setFromUnitVectors(upX, dirVec);
      }

      const isSam = p.weaponKind === 'sam';
      const isRocket = p.weaponKind === 's24';
      const isRod = p.weaponKind === 'kinetic_rod';
      slot.samGroup.visible = isSam;
      slot.rocketGroup.visible = isRocket;
      slot.rodGroup.visible = isRod;
      slot.shellGroup.visible = !isSam && !isRocket && !isRod;

      if (isRod) {
        const pulse = 0.9 + 0.28 * Math.abs(Math.sin(frame.t * 42 + i));
        slot.rodPlasma.scale.set(pulse * 1.28, 0.96 + pulse * 0.22, 0.96 + pulse * 0.22);
        slot.rodVaporCone.scale.set(0.95 + pulse * 0.14, 1.0 + pulse * 0.18, 1.0 + pulse * 0.18);
        (slot.rodVaporCone.material as THREE.MeshBasicMaterial).opacity = 0.36 + 0.14 * pulse;
        for (let k = 1; k <= TRAIL_SAMPLES_PER_PROJ; k++) {
          const spr = trailPool[trailIdx++];
          if (!spr) break;
          spr.visible = true;
          spr.position.set(
            p.pos.x - p.dir.x * (k * 1.05),
            p.pos.y - p.dir.y * (k * 1.05),
            p.pos.z - p.dir.z * (k * 1.05),
          );
          const sz = 0.95 + k * 0.42;
          spr.scale.set(sz, sz, 1);
          const tMat = spr.material as THREE.SpriteMaterial;
          tMat.color.setHex(k <= 2 ? 0xffe8a3 : 0xff8a24);
          tMat.opacity = Math.max(0, 0.88 - k * 0.11);
        }
      } else if (isSam) {
        slot.samFlame.visible = p.boosterLit;
        if (p.boosterLit) {
          const flick = 0.85 + 0.3 * Math.abs(Math.sin(frame.t * 42 + i));
          slot.samFlame.scale.set(flick * 1.15, 0.95, 0.95);
        }
        // Curling white smoke ribbon (light puff during cold launch, dense ribbon once booster lights)
        const count = p.boosterLit ? TRAIL_SAMPLES_PER_PROJ : 2;
        for (let k = 1; k <= count; k++) {
          const spr = trailPool[trailIdx++];
          if (!spr) break;
          const curl = p.boosterLit ? Math.sin(k * 1.3 + frame.t * 9) * 0.14 : 0;
          spr.visible = true;
          spr.position.set(
            p.pos.x - p.dir.x * (k * 0.62) + curl,
            p.pos.y - p.dir.y * (k * 0.62) - curl * 0.5,
            p.pos.z - p.dir.z * (k * 0.62) - curl,
          );
          const sz = (p.boosterLit ? 0.58 : 0.42) + k * 0.28;
          spr.scale.set(sz, sz, 1);
          (spr.material as THREE.SpriteMaterial).opacity = Math.max(
            0,
            (p.boosterLit ? 0.72 : 0.4) - k * 0.095,
          );
        }
      } else if (isRocket) {
        const flick = 0.8 + 0.35 * Math.abs(Math.sin(frame.t * 38 + i));
        slot.rocketFlame.scale.set(flick, 0.9, 0.9);
        for (let k = 1; k <= TRAIL_SAMPLES_PER_PROJ; k++) {
          const spr = trailPool[trailIdx++];
          if (!spr) break;
          spr.visible = true;
          spr.position.set(
            p.pos.x - p.dir.x * (k * 0.52),
            p.pos.y - p.dir.y * (k * 0.52),
            p.pos.z - p.dir.z * (k * 0.52),
          );
          const sz = 0.5 + k * 0.25;
          spr.scale.set(sz, sz, 1);
          (spr.material as THREE.SpriteMaterial).opacity = Math.max(0, 0.68 - k * 0.1);
        }
      } else {
        // APFSDS / shell / denser glowing tracers on CIWS, MG, and rifles
        const wLc = (p.weapon ?? '').toLowerCase();
        const aLc = (p.attackerId ?? '').toLowerCase();
        const isDenseTracer =
          wLc.includes('tracer') ||
          wLc.includes('mg') ||
          wLc.includes('ciws') ||
          wLc.includes('rifle') ||
          aLc.includes('ciws');
        slot.shellGroup.scale.setScalar(
          isDenseTracer ? 1.18 : p.weaponKind === 'apfsds' ? 1.08 : 1.18,
        );
        slot.tracer.scale.set(
          isDenseTracer ? 2.55 : p.weaponKind === 'apfsds' ? 1.35 : 0.95,
          isDenseTracer ? 1.45 : 1.08,
          isDenseTracer ? 1.45 : 1.08,
        );
        slot.tracerGlow.scale.set(
          isDenseTracer ? 2.4 : 1.15,
          isDenseTracer ? 1.55 : 0.9,
          isDenseTracer ? 1.55 : 0.9,
        );
        const coreCol = isDenseTracer ? (p.team === 'red' ? 0xffa65c : 0xfff3b0) : 0xffd27d;
        const glowCol = isDenseTracer ? (p.team === 'red' ? 0xff4518 : 0xff9b24) : 0xff8c2a;
        (slot.tracer.material as THREE.MeshBasicMaterial).color.setHex(coreCol);
        const gMat = slot.tracerGlow.material as THREE.MeshBasicMaterial;
        gMat.color.setHex(glowCol);
        gMat.opacity = isDenseTracer ? 0.62 : 0.3;
      }
    }
    for (let i = trailIdx; i < trailPool.length; i++) {
      trailPool[i].visible = false;
    }
    for (let i = geyserIdx; i < geyserPool.length; i++) {
      geyserPool[i].visible = false;
    }

    // 3b) Brief expanding muzzle shock rings for APFSDS / tank shells (0..0.18s)
    for (let i = 0; i < muzzleShockPool.length; i++) {
      const m = muzzleShockPool[i];
      const sr = frame.muzzleShockRings[i];
      if (!sr) {
        m.visible = false;
        continue;
      }
      const u = Math.max(0, Math.min(1, sr.age / Math.max(0.01, sr.durationSec)));
      const sc = (0.35 + u * 2.15) * sr.scale;
      m.visible = true;
      m.position.set(
        sr.pos.x + sr.dir.x * (0.2 + u * 1.15),
        sr.pos.y + sr.dir.y * (0.2 + u * 1.15),
        sr.pos.z + sr.dir.z * (0.2 + u * 1.15),
      );
      dirVec.set(sr.dir.x, sr.dir.y, sr.dir.z);
      if (dirVec.lengthSq() > 1e-4) {
        dirVec.normalize();
        m.quaternion.setFromUnitVectors(upX, dirVec);
      }
      m.scale.set(1, sc, sc);
      (m.material as THREE.MeshBasicMaterial).opacity = Math.max(0, (1 - u) * 0.78);
    }

    // 4) Muzzle flashes + directional GUN_FLASH bursts strictly during 0 <= (t - tFire) <= 0.16s
    for (let i = 0; i < muzzlePool.length; i++) {
      const spr = muzzlePool[i];
      const cone = gunFlashPool[i];
      const mf = frame.muzzleFlashes[i];
      const inWindow =
        Boolean(mf) &&
        mf.visible &&
        mf.age >= 0 &&
        mf.age <= TAC_MUZZLE_FLASH_WINDOW_SEC;
      if (!inWindow || !mf) {
        spr.visible = false;
        (spr.material as THREE.SpriteMaterial).opacity = 0;
        if (cone) {
          cone.visible = false;
          (cone.material as THREE.MeshBasicMaterial).opacity = 0;
        }
        continue;
      }

      const k = Math.max(0, Math.min(1, mf.pulseScale));
      if (k <= 0.001) {
        spr.visible = false;
        (spr.material as THREE.SpriteMaterial).opacity = 0;
        if (cone) {
          cone.visible = false;
          (cone.material as THREE.MeshBasicMaterial).opacity = 0;
        }
        continue;
      }

      // Spawn regular weapon flashes at the live barrel-tip muzzle_anchor pointing forward along barrel axis
      let fxX = mf.pos.x;
      let fxY = mf.pos.y;
      let fxZ = mf.pos.z;
      let dX = mf.dir.x;
      let dY = mf.dir.y;
      let dZ = mf.dir.z;

      if (!mf.gunCaliber) {
        const attackerVis = unitVisuals.get(mf.attackerId);
        if (attackerVis) {
          attackerVis.root.updateMatrixWorld(true);
          const activeModel = attackerVis.glbGroup ?? attackerVis.fallbackGroup;
          const anchor = getWorldWeaponAnchor(activeModel, attackerVis.spawn.asset, 'muzzle');
          fxX = anchor.pos.x;
          fxY = anchor.pos.y;
          fxZ = anchor.pos.z;
          dX = anchor.dir.x;
          dY = anchor.dir.y;
          dZ = anchor.dir.z;
        }
      }

      spr.visible = true;
      spr.position.set(fxX, fxY, fxZ);
      const sz = 2.2 * mf.scale * k;
      spr.scale.set(sz, sz, 1);
      (spr.material as THREE.SpriteMaterial).opacity = Math.max(0, mf.opacity * 0.92);

      if (cone) {
        cone.visible = true;
        cone.position.set(fxX, fxY, fxZ);
        dirVec.set(dX, dY, dZ);
        if (dirVec.lengthSq() > 1e-4) {
          dirVec.normalize();
          cone.quaternion.setFromUnitVectors(upX, dirVec);
        }
        const cScale = Math.max(0.001, mf.scale * k);
        cone.scale.set(cScale, cScale * 0.65, cScale * 0.65);
        (cone.material as THREE.MeshBasicMaterial).opacity = Math.max(0, mf.opacity * 0.9);
      }
    }

    // 5) EVADE flare bursts
    let flareIdx = 0;
    for (let b = 0; b < frame.flareBursts.length; b++) {
      const fb = frame.flareBursts[b];
      const u = fb.age / 1.25;
      for (let k = 0; k < 4; k++) {
        const spr = flarePool[flareIdx++];
        if (!spr) break;
        const side = k % 2 === 0 ? 1 : -1;
        const spread = k * 0.45 + fb.age * 2.8;
        spr.visible = true;
        spr.position.set(
          fb.pos.x - fb.age * 1.4,
          fb.pos.y - fb.age * fb.age * 1.8 - k * 0.22,
          fb.pos.z + side * spread * 0.6,
        );
        const sz = (1.1 - u * 0.45) * 1.4;
        spr.scale.set(sz, sz, 1);
        (spr.material as THREE.SpriteMaterial).opacity = Math.max(0, (1 - u) * 0.95);
      }
    }
    for (let i = flareIdx; i < flarePool.length; i++) {
      flarePool[i].visible = false;
    }

    // 5b) FLARES symmetric curving white ribbon arcs launched outward behind aircraft
    let ribIdx = 0;
    for (let r = 0; r < frame.flareRibbons.length; r++) {
      const fr = frame.flareRibbons[r];
      const cosY = Math.cos(fr.yawRad);
      const sinY = Math.sin(fr.yawRad);
      const backX = -cosY;
      const backZ = sinY;
      const rightX = sinY;
      const rightZ = cosY;

      for (let pair = 0; pair < 4; pair++) {
        const delay = pair * 0.14;
        const localAge = fr.age - delay;
        for (const side of [-1, 1] as const) {
          const arc = ribbonPool[ribIdx++];
          if (!arc) break;
          if (localAge <= 0 || localAge >= fr.durationSec) {
            arc.head.visible = false;
            for (let s = 0; s < arc.segs.length; s++) arc.segs[s].visible = false;
            continue;
          }
          const alphaEnv = Math.max(0, 1 - localAge / fr.durationSec);
          const lateralBoost = 2.6 + pair * 0.55;
          const tailSpan = Math.min(localAge, 1.35);

          for (let s = 0; s < arc.segs.length; s++) {
            const frac = s / Math.max(1, arc.segs.length - 1);
            const ptAge = Math.max(0, localAge - frac * tailSpan);
            const ptAgeNext = Math.max(0, localAge - Math.min(1, frac + 0.12) * tailSpan);

            const px =
              fr.pos.x +
              backX * (1.1 + ptAge * 2.1) +
              rightX * side * (0.45 + Math.pow(ptAge, 0.85) * lateralBoost);
            const py = fr.pos.y - 0.15 - ptAge * ptAge * 1.45 + Math.sin(ptAge * 2.1) * 0.28;
            const pz =
              fr.pos.z +
              backZ * (1.1 + ptAge * 2.1) +
              rightZ * side * (0.45 + Math.pow(ptAge, 0.85) * lateralBoost);

            const nx =
              fr.pos.x +
              backX * (1.1 + ptAgeNext * 2.1) +
              rightX * side * (0.45 + Math.pow(ptAgeNext, 0.85) * lateralBoost);
            const ny = fr.pos.y - 0.15 - ptAgeNext * ptAgeNext * 1.45 + Math.sin(ptAgeNext * 2.1) * 0.28;
            const nz =
              fr.pos.z +
              backZ * (1.1 + ptAgeNext * 2.1) +
              rightZ * side * (0.45 + Math.pow(ptAgeNext, 0.85) * lateralBoost);

            const mesh = arc.segs[s];
            mesh.visible = true;
            mesh.position.set(px, py, pz);
            mesh.lookAt(nx, ny, nz);
            const segScale = Math.max(0.35, 1.0 - frac * 0.6);
            mesh.scale.set(segScale, segScale, Math.max(0.4, Math.hypot(nx - px, ny - py, nz - pz) * 2.2));
            (mesh.material as THREE.MeshBasicMaterial).opacity = alphaEnv * (1 - frac * 0.78) * 0.92;

            if (s === 0) {
              arc.head.visible = true;
              arc.head.position.set(px, py, pz);
              const hs = 1.15 * (0.55 + alphaEnv * 0.75);
              arc.head.scale.setScalar(hs);
              (arc.head.material as THREE.MeshBasicMaterial).opacity = alphaEnv * 0.98;
            }
          }
        }
      }
    }
    for (let i = ribIdx; i < ribbonPool.length; i++) {
      ribbonPool[i].head.visible = false;
      for (let s = 0; s < ribbonPool[i].segs.length; s++) ribbonPool[i].segs[s].visible = false;
    }

    // Toggle subtle starfield strictly in night_tracer mood
    starField.visible = frame.mood === 'night_tracer';
    if (starField.visible) {
      starMat.opacity = 0.7 + 0.1 * Math.sin(frame.t * 1.8);
    }

    // 5c) SEARCHLIGHTS soft additive feathered gradient cone beams (max opacity 0.18)
    let slIdx = 0;
    for (let s = 0; s < frame.searchlights.length; s++) {
      const sl = frame.searchlights[s];
      const u = sl.age / Math.max(0.1, sl.durationSec);
      const env = Math.min(1, sl.age / 0.25) * Math.min(1, (sl.durationSec - sl.age) / 0.45);
      for (let k = 0; k < SEARCHLIGHT_COUNT; k++) {
        const beam = searchlightPool[slIdx++];
        if (!beam) break;
        const [ox, oz] = searchlightOffsets[k];
        const anchorX = sl.targetPos.x * 0.35 + ox;
        const anchorZ = sl.targetPos.z * 0.35 + oz;
        const sweepFactor = Math.max(0, 1 - u * 1.45);
        const targetX = sl.targetPos.x + Math.sin(sl.age * 2.8 + k * 2.1) * 3.8 * sweepFactor;
        const targetY = sl.targetPos.y + Math.cos(sl.age * 2.2 + k * 1.7) * 1.6 * sweepFactor;
        const targetZ = sl.targetPos.z + Math.cos(sl.age * 2.4 + k * 1.4) * 3.2 * sweepFactor;

        tmpA.set(anchorX, 0.05, anchorZ);
        tmpB.set(targetX, targetY, targetZ);
        tmpC.subVectors(tmpA, tmpB);
        const beamLen = Math.max(1.5, tmpC.length());
        beam.visible = true;
        beam.position.copy(tmpA);
        tmpC.normalize();
        beam.quaternion.setFromUnitVectors(upY, tmpC);
        beam.scale.set(0.55 + beamLen * 0.045, beamLen * 1.15, 0.55 + beamLen * 0.045);
        (beam.material as THREE.MeshBasicMaterial).opacity = Math.min(
          0.18,
          Math.max(0, env * (0.13 + 0.04 * Math.sin(sl.age * 5.2 + k))),
        );
      }
    }
    for (let i = slIdx; i < searchlightPool.length; i++) {
      searchlightPool[i].visible = false;
    }

    // 5d) SPLASH vertical white water plumes + expanding surface ring
    for (let i = 0; i < splashPool.length; i++) {
      const sp = splashPool[i];
      const ev = frame.splashes[i];
      if (!ev) {
        sp.core.visible = false;
        sp.leftSpray.visible = false;
        sp.rightSpray.visible = false;
        sp.ring.visible = false;
        continue;
      }
      const u = Math.max(0, Math.min(1, ev.age / ev.durationSec));
      const heightEnv = Math.sin(Math.min(1, u * 1.65) * Math.PI);
      const fadeEnv = Math.max(0, 1 - u);
      const hScale = Math.max(0.25, heightEnv * ev.scale * 1.5);
      const wScale = (0.65 + u * 0.95) * ev.scale;

      sp.core.visible = true;
      sp.core.position.set(ev.pos.x, 0.02, ev.pos.z);
      sp.core.scale.set(wScale, hScale, wScale);
      (sp.core.material as THREE.MeshBasicMaterial).opacity = fadeEnv * 0.85;

      sp.leftSpray.visible = true;
      sp.leftSpray.position.set(ev.pos.x - 0.35 * ev.scale, 0.02, ev.pos.z);
      sp.leftSpray.scale.set(wScale * 0.85, hScale * 0.8, wScale * 0.85);
      sp.rightSpray.visible = true;
      sp.rightSpray.position.set(ev.pos.x + 0.35 * ev.scale, 0.02, ev.pos.z);
      sp.rightSpray.scale.set(wScale * 0.85, hScale * 0.78, wScale * 0.85);
      (sp.leftSpray.material as THREE.MeshBasicMaterial).opacity = fadeEnv * 0.68;

      sp.ring.visible = true;
      sp.ring.position.set(ev.pos.x, 0.05, ev.pos.z);
      const rScale = (0.8 + u * 4.4) * ev.scale;
      sp.ring.scale.set(rScale, rScale, 1);
      (sp.ring.material as THREE.MeshBasicMaterial).opacity = fadeEnv * 0.82;
    }

    // 5e) Crisp expanding ground shockwave ring + instant 2-frame white flash core
    for (let i = 0; i < shockwavePool.length; i++) {
      const ring = shockwavePool[i];
      const core = shockCorePool[i];
      const sw = frame.shockwaves[i];
      if (!sw) {
        ring.visible = false;
        if (core) core.visible = false;
        continue;
      }
      const u = Math.max(0, Math.min(1, sw.age / Math.max(0.01, sw.durationSec)));
      const easeOut = 1 - Math.pow(1 - u, 3);
      const radius = Math.min(9.5, (0.75 + easeOut * 7.8) * sw.scale);
      ring.visible = true;
      ring.position.set(sw.pos.x, sw.pos.y + 0.09, sw.pos.z);
      ring.scale.set(radius, 0.85, radius);
      (ring.material as THREE.MeshBasicMaterial).opacity = Math.max(0, Math.pow(1 - u, 1.35) * 0.78);

      if (core) {
        core.visible = true;
        const isFlash = sw.age <= 0.055;
        const cSz = (isFlash ? 4.8 : 1.9 + easeOut * 3.2) * sw.scale;
        core.position.set(sw.pos.x, sw.pos.y + 0.65 + easeOut * 1.1, sw.pos.z);
        core.scale.set(cSz, cSz, 1);
        const cMat = core.material as THREE.SpriteMaterial;
        cMat.color.setHex(isFlash ? 0xffffff : 0xffaa44);
        cMat.opacity = isFlash ? 1.0 : Math.max(0, Math.pow(1 - u, 1.55) * 0.88);
      }
    }

    // 5f) Persistent dark scorch craters left on terrain for rest of timeline
    for (let i = 0; i < scorchPool.length; i++) {
      const decal = scorchPool[i];
      const sc = frame.scorchMarks[i];
      if (!sc) {
        decal.visible = false;
        continue;
      }
      decal.visible = true;
      decal.position.set(sc.pos.x, sc.pos.y + 0.045, sc.pos.z);
      decal.scale.set(sc.scale, 1, sc.scale);
      (decal.material as THREE.MeshBasicMaterial).opacity = 0.88;
    }

    // 5g) Terrain-matched motion dust puffs behind moving ground units
    for (let i = 0; i < dustPool.length; i++) {
      const spr = dustPool[i];
      const dp = frame.dustPuffs[i];
      if (!dp) {
        spr.visible = false;
        continue;
      }
      const dAge = 1 - Math.min(1, dp.opacity);
      const wx = TAC_GLOBAL_WIND_XZ.x * dAge * 0.9;
      const wz = TAC_GLOBAL_WIND_XZ.z * dAge * 0.9;
      const dPush = frame.shockwaves.length > 0
        ? computeBlastImpulse(dp.pos, frame.t, frame.shockwaves, 32, 7.0)
        : { x: 0, y: 0, z: 0 };
      spr.visible = true;
      spr.position.set(dp.pos.x + wx + dPush.x * 0.55, dp.pos.y + dPush.y * 0.35, dp.pos.z + wz + dPush.z * 0.55);
      spr.scale.set(dp.size, dp.size, 1);
      const dMat = spr.material as THREE.SpriteMaterial;
      dMat.color.setHex(dp.colorHex);
      dMat.opacity = dp.opacity;
    }

    // 5h) Faint thin wingtip contrail ribbons fading over 0.9s
    let ctIdx = 0;
    for (let c = 0; c < frame.contrails.length; c++) {
      const pts = frame.contrails[c].points;
      for (let k = 0; k < pts.length - 1; k++) {
        const seg = contrailPool[ctIdx++];
        if (!seg) break;
        const p0 = pts[k];
        const p1 = pts[k + 1];
        const segLen = Math.hypot(p1.pos.x - p0.pos.x, p1.pos.y - p0.pos.y, p1.pos.z - p0.pos.z);
        if (segLen < 0.02 || p0.opacity <= 0.01) {
          seg.visible = false;
          continue;
        }
        seg.visible = true;
        seg.position.set(
          (p0.pos.x + p1.pos.x) * 0.5,
          (p0.pos.y + p1.pos.y) * 0.5,
          (p0.pos.z + p1.pos.z) * 0.5,
        );
        seg.lookAt(p1.pos.x, p1.pos.y, p1.pos.z);
        const w = 0.92 + (1 - p0.opacity) * 1.45;
        seg.scale.set(w, w, segLen * 1.08);
        (seg.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p0.opacity * 0.68);
      }
    }
    for (let i = ctIdx; i < contrailPool.length; i++) {
      contrailPool[i].visible = false;
    }

    // 6) Lingering impact fireball + shockwave + rising smoke columns
    for (const { rig, t: evT } of impactRigs.values()) {
      updateLingeringImpactFx(rig, frame.t, evT);
    }

    // 7) Drive Camera strictly from evaluated camera preset & keep skyDome centered on camera
    camera.fov = frame.camera.fov;
    camera.updateProjectionMatrix();
    camera.position.set(frame.camera.pos.x, frame.camera.pos.y, frame.camera.pos.z);
    camera.lookAt(frame.camera.target.x, frame.camera.target.y, frame.camera.target.z);
    lighting.skyDome.mesh.position.copy(camera.position);

    return frame;
  };

  const dispose = () => {
    disposed = true;
    for (const vis of unitVisuals.values()) {
      vis.disposeVisual();
    }
    unitVisuals.clear();
    for (const { rig } of impactRigs.values()) {
      rig.dispose();
    }
    impactRigs.clear();
    for (const d of disposables) {
      d.dispose();
    }
  };

  return { group, timeline, applyAt, dispose };
}
