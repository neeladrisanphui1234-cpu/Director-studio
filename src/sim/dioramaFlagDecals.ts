import * as THREE from 'three';
import { drawStaticFlagRect } from './factionFlags';
import {
  DEFAULT_FACTION_THEMES,
  getFlagDescriptorForTheme,
  resolveFactionTheme,
} from './factionThemes';
import type { Faction, FactionTheme } from './types';

/**
 * Compute & Iron — Universal Country Flag / Roundel / Livery Decal System
 *
 * Pure f(t) deterministic Canvas2D decal generator reusing `src/sim/factionFlags.ts`
 * and `src/sim/factionThemes.ts`. Zero Math.random(), polygonOffset: true on every
 * surface decal (zero z-fighting), clean dispose(), and live country swapping.
 */

export type FlagDecalDomain =
  | 'air'
  | 'sea'
  | 'ground'
  | 'infantry'
  | 'ai_grid'
  | 'space'
  | 'interiors_hq'
  | 'obstacles_props';

export interface CountryFlagOption {
  key: string;
  label: string;
}

export const COUNTRY_FLAG_OPTIONS: readonly CountryFlagOption[] = [
  { key: 'IN', label: 'India' },
  { key: 'US', label: 'USA' },
  { key: 'RU', label: 'Russia' },
  { key: 'CN', label: 'China' },
  { key: 'UA', label: 'Ukraine' },
  { key: 'TW', label: 'Taiwan' },
  { key: 'PK', label: 'Pakistan' },
  { key: 'JP', label: 'Japan' },
  { key: 'KR', label: 'South Korea' },
  { key: 'GB', label: 'United Kingdom' },
  { key: 'FR', label: 'France' },
  { key: 'DE', label: 'Germany' },
  { key: 'IL', label: 'Israel' },
  { key: 'TR', label: 'Turkey' },
  { key: 'IR', label: 'Iran' },
  { key: 'NATO', label: 'NATO' },
  { key: 'CYAN', label: 'Coalition Cyan' },
  { key: 'CRIMSON', label: 'Red Force Crimson' },
] as const;

export interface ResolvedFactionColors {
  theme: FactionTheme;
  primaryHex: number;
  secondaryHex: number;
  highlightHex: number;
  uniformHex: number;
  gearHex: number;
}

function hexStrToNum(hex: string, fallback: number): number {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = Number.parseInt(full, 16);
  return Number.isNaN(n) ? fallback : n;
}

export function resolveCountryTheme(
  countryKey: string | undefined,
  side: Faction = 'blue',
): FactionTheme {
  if (countryKey) {
    const found = resolveFactionTheme(countryKey);
    if (found) return found;
  }
  return side === 'red' ? DEFAULT_FACTION_THEMES.red : DEFAULT_FACTION_THEMES.blue;
}

export function resolveFlagColorsHex(
  countryKey: string | undefined,
  side: Faction = 'blue',
): ResolvedFactionColors {
  const theme = resolveCountryTheme(countryKey, side);
  const desc = getFlagDescriptorForTheme(theme);
  const primaryHex = hexStrToNum(theme.primary, side === 'red' ? 0xdc2626 : 0x06b6d4);
  const secondaryHex = hexStrToNum(desc?.colors[1] ?? theme.shadow, 0xe2e8f0);
  const highlightHex = hexStrToNum(theme.highlight, 0xfbbf24);
  const uniformHex = hexStrToNum(theme.armor, 0x334155);
  const gearHex = hexStrToNum(theme.armorShadow, 0x1e293b);
  return {
    theme,
    primaryHex,
    secondaryHex,
    highlightHex,
    uniformHex,
    gearHex,
  };
}

/** Deterministic pseudo-noise helper in [0, 1) — zero Math.random(). */
function detNoise01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Deterministic battle-worn weathering pass for active combat unit flags/roundels:
 *  - Darkens & desaturates colors (~13% grittier)
 *  - Adds subtle scuff/grime streaks & edge wear alpha
 *  - Cuts a tiny frayed notch on the trailing fly edge (flags only)
 */
function applyBattleWornPass(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cutTrailingEdge: boolean,
  seed: number,
): void {
  // 1) Desaturate & darken ~12-15% using a muted dust/soot wash
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(28, 30, 26, 0.24)';
  ctx.fillRect(0, 0, width, height);

  // Subtle gritty diagonal scuff streaks (deterministic)
  for (let i = 0; i < 6; i++) {
    const x0 = detNoise01(seed + i * 3.1) * width;
    const y0 = detNoise01(seed + i * 7.4) * height;
    const len = 14 + detNoise01(seed + i * 11.7) * 34;
    const ang = -0.35 + detNoise01(seed + i * 5.3) * 0.7;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(18, 16, 12, 0.16)' : 'rgba(196, 184, 158, 0.12)';
    ctx.lineWidth = 1.4 + detNoise01(seed + i * 2.9) * 2.0;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Slight soot vignette on lower/fly edges
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.7, 'rgba(20,18,14,0.08)');
  grad.addColorStop(1, 'rgba(12,10,8,0.22)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 2) Subtle frayed trailing-edge notch & micro tear alpha cutouts
  if (cutTrailingEdge) {
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    // Small triangular frayed notch on fly edge (x = width)
    const notchY = height * (0.28 + detNoise01(seed + 19.3) * 0.42);
    const notchDepth = width * (0.055 + detNoise01(seed + 23.7) * 0.045);
    const notchHalfH = height * (0.08 + detNoise01(seed + 29.1) * 0.05);
    ctx.beginPath();
    ctx.moveTo(width + 2, notchY - notchHalfH);
    ctx.lineTo(width - notchDepth, notchY);
    ctx.lineTo(width + 2, notchY + notchHalfH);
    ctx.closePath();
    ctx.fill();

    // Two tiny edge nibbles along trailing edge
    const nibbleY = height * (0.12 + detNoise01(seed + 37.9) * 0.14);
    ctx.beginPath();
    ctx.moveTo(width + 1, nibbleY - height * 0.035);
    ctx.lineTo(width - width * 0.038, nibbleY);
    ctx.lineTo(width + 1, nibbleY + height * 0.03);
    ctx.closePath();
    ctx.fill();

    const nibbleY2 = height * (0.76 + detNoise01(seed + 41.2) * 0.14);
    ctx.beginPath();
    ctx.moveTo(width + 1, nibbleY2 - height * 0.03);
    ctx.lineTo(width - width * 0.044, nibbleY2);
    ctx.lineTo(width + 1, nibbleY2 + height * 0.035);
    ctx.closePath();
    ctx.fill();

    // Tiny scuff alpha pinhole near outer edge
    const px = width * (0.76 + detNoise01(seed + 53.1) * 0.14);
    const py = height * (0.25 + detNoise01(seed + 59.4) * 0.5);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.2, height * 0.018), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export type FlagWhitelistClass =
  | 'none'
  | 'unit_vehicle'
  | 'unit_air'
  | 'unit_sea'
  | 'infantry'
  | 'structure_hq';

const STATIC_OBSTACLE_RE =
  /sandbag|hedgehog|dragon|teeth|barricade|barrier|crate|ammo_box|pallet|crater|berm|wire|concertina|barbed|rubble|debris|boulder|rock|cliff|mesa|tree|bush|hedge|stump|fence|pillar|utility_pole|lamp|sign|buoy|mine|oil_drum|drum|barrel|pipe|cable|chiller|cooling|megapack|battery|generator|container|jersey|bollard|tire|dune|drift|trench|foxhole|roadblock|wreck|culvert|dock|pier|blast_wall|gate/;

const STATIONED_STRUCTURE_RE =
  /bunker|casemate|hq|command|radar|dome|shelter|tower|pillbox|blockhouse|converter_hall|datacenter|data_center|hangar|silo|helipad|deflector|winch|tobruk|emplacement|flak|substation|reactor/;

const AIR_VEHICLE_RE =
  /jet|fighter|bomber|biplane|heli|chopper|uav|drone_fixed|dropship|aircraft|plane|awacs|tanker_air|vtols?|osprey/;

/**
 * Strict flag & emblem whitelist:
 *  - Static obstacles -> 'none' (ZERO flags, ZERO poles, ZERO health bars)
 *  - Active military hardware -> ONE subtle identifier ('unit_vehicle' / 'unit_air' / 'unit_sea')
 *  - Stationed defensive structures -> 'structure_hq' (ONE small flat painted wall/roof emblem)
 *  - Humanoid silhouettes -> 'infantry' (tiny shoulder patch emblem only)
 */
export function classifyFlagWhitelist(
  catalogId: string,
  domain: FlagDecalDomain,
): FlagWhitelistClass {
  const id = catalogId.toLowerCase();

  if (domain === 'infantry') return 'infantry';

  // Explicit static obstacles ALWAYS return 'none' first (even if inside ai_grid or obstacles_props)
  if (STATIC_OBSTACLE_RE.test(id)) {
    // Allow fortified defensive emplacements / bunkers / halls even when named with "wall"/"gate" only if explicitly HQ/bunker
    if (!/bunker|casemate|hq|command|radar|dome|shelter|pillbox|blockhouse|converter_hall|datacenter/.test(id)) {
      return 'none';
    }
  }

  // Stationed defensive structures / HQ / radar domes
  if (
    domain === 'interiors_hq' ||
    domain === 'ai_grid' ||
    STATIONED_STRUCTURE_RE.test(id)
  ) {
    // Keep mobile SAM/TEL trucks or walkers as active units, not buildings
    if (/(tel|truck|vehicle|walker|carrier|ugv|halftrack|tank|ifv|spaag|pantsir|himars|s400|patriot)/.test(id) && !/emplacement|flak|tobruk|dome|radar_dish/.test(id)) {
      return 'unit_vehicle';
    }
    return 'structure_hq';
  }

  if (domain === 'obstacles_props') {
    return 'none';
  }

  if (domain === 'air') {
    return AIR_VEHICLE_RE.test(id) || !STATIONED_STRUCTURE_RE.test(id)
      ? 'unit_air'
      : 'structure_hq';
  }

  if (domain === 'sea') {
    return 'unit_sea';
  }

  if (domain === 'space') {
    return /station|satellite|core|relay|array/.test(id) ? 'structure_hq' : 'unit_air';
  }

  return 'unit_vehicle';
}

/** Paint a rectangular country/faction flag onto a CanvasTexture (clean or battle-worn). */
export function createFlagTexture(
  theme: FactionTheme,
  side: Faction = 'blue',
  width = 160,
  height = 104,
  opts?: { battleWorn?: boolean; seed?: number },
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawStaticFlagRect(ctx, theme, 0, 0, width, height, side);
  if (opts?.battleWorn) {
    applyBattleWornPass(ctx, width, height, true, opts.seed ?? 17);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Paint a concentric military aircraft wing roundel derived from the live country flag colors. */
export function createRoundelTexture(
  theme: FactionTheme,
  side: Faction = 'blue',
  size = 128,
  opts?: { battleWorn?: boolean; seed?: number },
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const desc = getFlagDescriptorForTheme(theme);
  const outer = desc?.colors[0] ?? theme.primary;
  const mid = desc?.colors[1] ?? '#f8fafc';
  const core = desc?.colors[2] ?? desc?.emblemColor ?? theme.highlight;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const rOuter = size * 0.44;

  // Explicitly clear canvas so roundel corners stay 100% transparent (never black square pads)
  ctx.clearRect(0, 0, size, size);

  // Cel-ink outline ring
  ctx.fillStyle = '#0b1117';
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter + size * 0.04, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = mid;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter * 0.68, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter * 0.36, 0, Math.PI * 2);
  ctx.fill();

  // Subtle side chevron mark for non-country generic themes
  if (!desc && side === 'blue') {
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, rOuter * 0.52, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (opts?.battleWorn) {
    applyBattleWornPass(ctx, size, size, false, opts.seed ?? 31);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Paint a bold stenciled hull tactical number plate (e.g., "04", "17", "42"). */
export function createHullNumberTexture(
  code: string,
  theme: FactionTheme,
  width = 128,
  height = 64,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = 'rgba(11,17,23,0.72)';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = theme.primary;
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, width - 6, height - 6);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 38px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(code.slice(0, 4).toUpperCase(), width * 0.5, height * 0.53);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = true;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

interface FlutterCloth {
  geo: THREE.PlaneGeometry;
  baseZ: Float32Array;
  width: number;
  amp: number;
  speed: number;
  phase: number;
}

interface FlagDecalBundle {
  group: THREE.Group;
  flutters: FlutterCloth[];
  dispose: () => void;
}

function makeDecalMat(
  tex: THREE.CanvasTexture | null,
  fallbackHex: number,
  doubleSide = false,
  alphaCutout = false,
): THREE.MeshBasicMaterial {
  const params: THREE.MeshBasicMaterialParameters = {
    color: tex ? 0xffffff : fallbackHex,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  };
  if (tex) params.map = tex;
  if (alphaCutout && tex) {
    params.transparent = true;
    params.alphaTest = 0.25;
    params.depthWrite = false;
  }
  return new THREE.MeshBasicMaterial(params);
}

function buildFlutteringFlag(
  parent: THREE.Group,
  pos: { x: number; y: number; z: number },
  flagW: number,
  flagH: number,
  mat: THREE.MeshBasicMaterial,
  disposables: Array<{ dispose: () => void }>,
  flutters: FlutterCloth[],
  phase = 0,
): THREE.Mesh {
  const segX = 8;
  const geo = new THREE.PlaneGeometry(flagW, flagH, segX, 2);
  // Shift so hoist edge sits cleanly at x = 0 on the mast/pole
  geo.translate(flagW * 0.5, 0, 0);
  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const baseZ = new Float32Array(posAttr.count);
  for (let i = 0; i < posAttr.count; i++) {
    baseZ[i] = posAttr.getZ(i);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(pos.x, pos.y, pos.z);
  parent.add(mesh);
  disposables.push(geo);
  flutters.push({
    geo,
    baseZ,
    width: flagW,
    amp: flagH * 0.14,
    speed: 5.2,
    phase,
  });
  return mesh;
}

function makePoleMesh(
  parent: THREE.Group,
  x: number,
  y0: number,
  z: number,
  height: number,
  accentHex: number,
  disposables: Array<{ dispose: () => void }>,
): void {
  const poleGeo = new THREE.CylinderGeometry(0.024, 0.032, height, 6);
  const poleMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(x, y0 + height * 0.5, z);
  parent.add(pole);

  const capGeo = new THREE.SphereGeometry(0.042, 6, 5);
  const capMat = new THREE.MeshBasicMaterial({ color: accentHex });
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.set(x, y0 + height + 0.025, z);
  parent.add(cap);

  disposables.push(poleGeo, poleMat, capGeo, capMat);
}

/** Deterministic seed from catalogId so frayed notches vary cleanly across unit types without Math.random(). */
function seedFromId(catalogId: string, side: Faction): number {
  let sum = side === 'blue' ? 11 : 47;
  for (let i = 0; i < catalogId.length; i++) {
    sum = (sum + catalogId.charCodeAt(i) * (i + 3)) % 997;
  }
  return sum;
}

/** Clear any previously attached universal flag decal bundle cleanly. */
export function removeUniversalFlagDecals(group: THREE.Group): void {
  const prev = group.userData.flagDecalBundle as FlagDecalBundle | undefined;
  if (prev) {
    prev.dispose();
    group.remove(prev.group);
    delete group.userData.flagDecalBundle;
  }
}

/**
 * Re-tint infantry uniform / gear / faction band meshes tagged with `userData.soldierPart`
 * so switching countries flips both flags AND soldier uniform palettes live.
 */
export function applySoldierPaletteTint(
  group: THREE.Group,
  countryKey: string | undefined,
  side: Faction = 'blue',
): void {
  const colors = resolveFlagColorsHex(countryKey, side);
  group.traverse((obj) => {
    const role = obj.userData?.soldierPart as 'uniform' | 'gear' | 'accent' | 'band' | undefined;
    if (!role) return;
    const mesh = obj as THREE.Mesh;
    const mat = mesh.material as THREE.MeshToonMaterial | THREE.MeshBasicMaterial | undefined;
    if (!mat || !('color' in mat)) return;
    if (role === 'uniform') mat.color.setHex(colors.uniformHex);
    else if (role === 'gear') mat.color.setHex(colors.gearHex);
    else if (role === 'accent' || role === 'band') mat.color.setHex(colors.primaryHex);
  });
}

/**
 * Attach STRICTLY whitelisted, battle-worn polygonOffset faction identifiers:
 *  - Static obstacles: ZERO flags, ZERO poles, ZERO stripes, ZERO health bars
 *  - Active vehicles/trucks/IFVs/artillery: ONE subtle battle-worn flank decal (NO hovering pole!)
 *  - Active aircraft/jets: ONE battle-worn wing roundel (NO duplicate tail flags!)
 *  - Active ships: ONE battle-worn stern ensign (NO duplicate hull pennants!)
 *  - Infantry: ONE tiny battle-worn shoulder patch (NO pole!)
 *  - Stationed defensive structures (bunker, HQ, radar dome): ONE small clean painted emblem on wall/roof (NO mast!)
 */
export function applyUniversalFlagDecals(params: {
  group: THREE.Group;
  catalogId: string;
  domain: FlagDecalDomain;
  countryKey?: string;
  side?: Faction;
  hullNumber?: string;
}): void {
  const { group, catalogId, domain, countryKey } = params;
  const side: Faction = params.side ?? 'blue';
  removeUniversalFlagDecals(group);

  const kind = classifyFlagWhitelist(catalogId, domain);

  // Live uniform palette swap on infantry rigs
  if (kind === 'infantry') {
    applySoldierPaletteTint(group, countryKey, side);
    // Skip floating center flag / oversized patch on multi-soldier squad groups
    const idLower = catalogId.toLowerCase();
    const childGroupCount = group.children.filter((c) => c.type === 'Group').length;
    if (
      idLower.includes('squad') ||
      idLower.includes('team') ||
      idLower.includes('platoon') ||
      idLower.includes('fireteam') ||
      childGroupCount >= 2
    ) {
      return;
    }
  }

  // Strict whitelist: static obstacles get ZERO flags, ZERO poles, ZERO emblems
  if (kind === 'none') {
    return;
  }

  // Compute clean model bounding box (excluding existing FX / decal helpers)
  group.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const temp = new THREE.Box3();
  group.traverse((child) => {
    if (child.userData?.excludeFromBounds) return;
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    temp.setFromObject(mesh);
    if (!temp.isEmpty()) box.union(temp);
  });

  if (box.isEmpty()) {
    box.set(new THREE.Vector3(-1, 0, -1), new THREE.Vector3(1, 2, 1));
  }

  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const colors = resolveFlagColorsHex(countryKey, side);
  const { theme, primaryHex, highlightHex } = colors;
  const idSeed = seedFromId(catalogId, side);

  const decalGroup = new THREE.Group();
  decalGroup.name = 'universal_flag_decals';
  decalGroup.userData.excludeFromBounds = true;

  const disposables: Array<{ dispose: () => void }> = [];
  const flutters: FlutterCloth[] = [];

  if (kind === 'unit_air') {
    // ONE crisp battle-worn wing roundel with transparent corners (zero black square pad, zero tail-flag clutter)
    const roundelTex = createRoundelTexture(theme, side, 128, { battleWorn: true, seed: idSeed });
    const roundelMat = makeDecalMat(roundelTex, primaryHex, true, true);
    if (roundelTex) disposables.push(roundelTex);
    disposables.push(roundelMat);

    const rSize = Math.max(0.32, Math.min(0.68, size.z * 0.13));
    const wingGeo = new THREE.PlaneGeometry(rSize, rSize);
    disposables.push(wingGeo);
    const wingX = center.x + size.x * 0.04;
    const wingY = box.max.y - Math.max(0.02, size.y * 0.18);
    // Single battle-worn wing roundel positioned slightly above wing skin with polygonOffset + depthWrite:false
    const m = new THREE.Mesh(wingGeo, roundelMat);
    m.position.set(wingX, Math.max(center.y + 0.08, wingY), center.z + Math.max(0.42, size.z * 0.28));
    m.rotation.x = -Math.PI / 2;
    m.userData.excludeFromBounds = true;
    m.userData.isFlagDecal = true;
    decalGroup.add(m);
  } else if (kind === 'unit_sea') {
    // ONE battle-worn stern ensign flag (no duplicate hull pennant badges)
    const flagTex = createFlagTexture(theme, side, 160, 104, { battleWorn: true, seed: idSeed });
    const flagMat = makeDecalMat(flagTex, primaryHex, true, true);
    if (flagTex) disposables.push(flagTex);
    disposables.push(flagMat);

    const poleH = Math.max(0.95, Math.min(2.2, size.y * 0.5));
    const fw = Math.max(0.62, Math.min(1.25, size.x * 0.15));
    const fh = fw * 0.62;
    const sternX = box.min.x + size.x * 0.16;
    const baseY = Math.max(box.min.y + size.y * 0.48, 0.45);
    makePoleMesh(decalGroup, sternX, baseY, center.z, poleH, highlightHex, disposables);
    const flagMesh = buildFlutteringFlag(
      decalGroup,
      { x: sternX, y: baseY + poleH - fh * 0.55, z: center.z },
      fw,
      fh,
      flagMat,
      disposables,
      flutters,
      0.4,
    );
    flagMesh.userData.excludeFromBounds = true;
    flagMesh.userData.isFlagDecal = true;
  } else if (kind === 'infantry') {
    // ONE tiny battle-worn shoulder patch emblem on viewer-facing arm (zero pole above head)
    const flagTex = createFlagTexture(theme, side, 96, 62, { battleWorn: true, seed: idSeed });
    const flagMat = makeDecalMat(flagTex, primaryHex, false, true);
    if (flagTex) disposables.push(flagTex);
    disposables.push(flagMat);

    const pw = 0.14;
    const ph = 0.09;
    const patchGeo = new THREE.PlaneGeometry(pw, ph);
    disposables.push(patchGeo);
    const patchY = Math.max(0.92, box.min.y + size.y * 0.68);
    const patchZ = Math.max(0.22, Math.min(0.36, size.z * 0.32));
    const patch = new THREE.Mesh(patchGeo, flagMat);
    patch.position.set(center.x, patchY, center.z + patchZ);
    patch.rotation.y = 0;
    patch.userData.excludeFromBounds = true;
    patch.userData.isFlagDecal = true;
    decalGroup.add(patch);
  } else if (kind === 'unit_vehicle') {
    // STRICTLY 1 battle-worn torn flag decal max per active military unit (FrontSide so text/flags never mirror)
    const flagTex = createFlagTexture(theme, side, 160, 104, { battleWorn: true, seed: idSeed });
    const flagMat = makeDecalMat(flagTex, primaryHex, false, true);
    if (flagTex) disposables.push(flagTex);
    disposables.push(flagMat);

    const bw = Math.max(0.36, Math.min(0.68, size.x * 0.15));
    const bh = bw * 0.62;
    const badgeGeo = new THREE.PlaneGeometry(bw, bh);
    disposables.push(badgeGeo);

    const sideZ = Math.max(0.52, size.z * 0.52);
    const badgeY = Math.max(0.54, Math.min(1.35, box.min.y + Math.min(size.y, 2.4) * 0.44));
    const badge = new THREE.Mesh(badgeGeo, flagMat);
    badge.position.set(center.x, badgeY, center.z + sideZ);
    badge.rotation.y = 0;
    badge.userData.excludeFromBounds = true;
    badge.userData.isFlagDecal = true;
    decalGroup.add(badge);
  } else {
    // 'structure_hq': ONE small clean crisp painted emblem flat on the front wall,
    // strictly capped below any tall thin antenna masts!
    const cleanEmblemTex = createFlagTexture(theme, side, 160, 104, { battleWorn: false, seed: idSeed });
    const emblemMat = makeDecalMat(cleanEmblemTex, primaryHex, false, false);
    if (cleanEmblemTex) disposables.push(cleanEmblemTex);
    disposables.push(emblemMat);

    const ew = Math.max(0.45, Math.min(0.92, Math.min(size.x, size.z) * 0.32));
    const eh = ew * 0.62;
    const emblemGeo = new THREE.PlaneGeometry(ew, eh);
    disposables.push(emblemGeo);

    const cappedBodyH = Math.min(size.y, 2.8);
    const wallZ = Math.max(0.45, size.z * 0.515);
    const wallY = Math.max(0.58, Math.min(1.68, box.min.y + cappedBodyH * 0.44));
    const frontEmblem = new THREE.Mesh(emblemGeo, emblemMat);
    frontEmblem.position.set(center.x, wallY, center.z + wallZ);
    frontEmblem.userData.excludeFromBounds = true;
    frontEmblem.userData.isFlagDecal = true;
    decalGroup.add(frontEmblem);
  }

  decalGroup.traverse((child) => {
    child.userData.excludeFromBounds = true;
    child.userData.isFlagDecal = true;
  });

  group.add(decalGroup);
  const bundle: FlagDecalBundle = {
    group: decalGroup,
    flutters,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
  group.userData.flagDecalBundle = bundle;
}

/** Pure f(t) sinusoidal wave update for all fluttering cloth flags/ensigns/pennants. */
export function updateFlagDecals(group: THREE.Group, t: number): void {
  const bundle = group.userData.flagDecalBundle as FlagDecalBundle | undefined;
  if (!bundle) return;
  for (let i = 0; i < bundle.flutters.length; i++) {
    const f = bundle.flutters[i];
    const attr = f.geo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < attr.count; v++) {
      const lx = attr.getX(v);
      const u = Math.max(0, Math.min(1, lx / Math.max(0.01, f.width)));
      const wave = Math.sin(u * 6.2 - t * f.speed + f.phase) * f.amp * (0.18 + u * 0.92);
      attr.setZ(v, f.baseZ[v] + wave);
    }
    attr.needsUpdate = true;
  }
}
