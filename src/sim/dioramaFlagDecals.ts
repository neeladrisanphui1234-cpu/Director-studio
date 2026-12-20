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

/** Paint a crisp rectangular country/faction flag onto a CanvasTexture. */
export function createFlagTexture(
  theme: FactionTheme,
  side: Faction = 'blue',
  width = 160,
  height = 104,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  drawStaticFlagRect(ctx, theme, 0, 0, width, height, side);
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
): THREE.MeshBasicMaterial {
  const params: THREE.MeshBasicMaterialParameters = {
    color: tex ? 0xffffff : fallbackHex,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  };
  if (tex) params.map = tex;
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
  const poleGeo = new THREE.CylinderGeometry(0.03, 0.04, height, 6);
  const poleMat = new THREE.MeshBasicMaterial({ color: 0x94a3b8 });
  const pole = new THREE.Mesh(poleGeo, poleMat);
  pole.position.set(x, y0 + height * 0.5, z);
  parent.add(pole);

  const capGeo = new THREE.SphereGeometry(0.055, 6, 5);
  const capMat = new THREE.MeshBasicMaterial({ color: accentHex });
  const cap = new THREE.Mesh(capGeo, capMat);
  cap.position.set(x, y0 + height + 0.03, z);
  parent.add(cap);

  disposables.push(poleGeo, poleMat, capGeo, capMat);
}

/** Deterministic small tactical hull number derived from catalogId. */
function hullCodeFromId(catalogId: string, side: Faction): string {
  let sum = side === 'blue' ? 11 : 47;
  for (let i = 0; i < catalogId.length; i++) {
    sum = (sum + catalogId.charCodeAt(i) * (i + 3)) % 90;
  }
  return String(10 + sum);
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
 * Attach universal polygonOffset Canvas2D country flags, roundels, tail flashes,
 * hull numbers, fluttering ensigns, and base flagpoles directly onto ANY asset.
 * Calling again cleanly disposes the previous decal bundle before mounting the new one.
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

  // Live uniform palette swap on infantry rigs
  if (domain === 'infantry') {
    applySoldierPaletteTint(group, countryKey, side);
  }

  const decalGroup = new THREE.Group();
  decalGroup.name = 'universal_flag_decals';
  decalGroup.userData.excludeFromBounds = true;

  const disposables: Array<{ dispose: () => void }> = [];
  const flutters: FlutterCloth[] = [];

  const flagTex = createFlagTexture(theme, side, 160, 104);
  const flagMat = makeDecalMat(flagTex, primaryHex, true);
  if (flagTex) disposables.push(flagTex);
  disposables.push(flagMat);

  const isAircraft =
    domain === 'air' &&
    !catalogId.includes('tower') &&
    !catalogId.includes('helipad') &&
    !catalogId.includes('shelter') &&
    !catalogId.includes('deflector') &&
    !catalogId.includes('winch');

  if (isAircraft) {
    // Tail-fin flag flash (both port/starboard faces) + wing roundels
    const roundelTex = createRoundelTexture(theme, side, 128);
    const roundelMat = makeDecalMat(roundelTex, primaryHex, true);
    if (roundelTex) disposables.push(roundelTex);
    disposables.push(roundelMat);

    const fw = Math.max(0.32, Math.min(0.85, size.x * 0.14));
    const fh = fw * 0.62;
    const finGeo = new THREE.PlaneGeometry(fw, fh);
    disposables.push(finGeo);
    const finX = box.min.x + size.x * 0.18;
    const finY = box.max.y - fh * 0.72;
    for (const zSide of [-1, 1]) {
      const m = new THREE.Mesh(finGeo, flagMat);
      m.position.set(finX, finY, center.z + zSide * Math.max(0.14, size.z * 0.06));
      m.rotation.y = zSide > 0 ? 0 : Math.PI;
      decalGroup.add(m);
    }

    const rSize = Math.max(0.34, Math.min(0.95, size.z * 0.14));
    const wingGeo = new THREE.PlaneGeometry(rSize, rSize);
    disposables.push(wingGeo);
    const wingX = center.x + size.x * 0.04;
    const wingY = center.y + Math.max(0.08, size.y * 0.12);
    for (const zSide of [-1, 1]) {
      const m = new THREE.Mesh(wingGeo, roundelMat);
      m.position.set(wingX, wingY, center.z + zSide * size.z * 0.34);
      m.rotation.x = -Math.PI / 2;
      decalGroup.add(m);
    }
  } else if (domain === 'sea') {
    // Stern mast ensign flag with f(t) sinusoidal flutter wave + hull pennant badge
    const poleH = Math.max(1.2, Math.min(3.2, size.y * 0.65));
    const fw = Math.max(0.75, Math.min(1.65, size.x * 0.18));
    const fh = fw * 0.62;
    const sternX = box.min.x + size.x * 0.16;
    const baseY = Math.max(box.min.y + size.y * 0.48, 0.5);
    makePoleMesh(decalGroup, sternX, baseY, center.z, poleH, highlightHex, disposables);
    buildFlutteringFlag(
      decalGroup,
      { x: sternX, y: baseY + poleH - fh * 0.55, z: center.z },
      fw,
      fh,
      flagMat,
      disposables,
      flutters,
      0.4,
    );

    const pennantGeo = new THREE.PlaneGeometry(fw * 0.65, fh * 0.55);
    disposables.push(pennantGeo);
    const hullZ = Math.max(0.28, size.z * 0.51);
    for (const zSide of [-1, 1]) {
      const badge = new THREE.Mesh(pennantGeo, flagMat);
      badge.position.set(center.x + size.x * 0.16, Math.max(0.45, box.min.y + size.y * 0.28), center.z + zSide * hullZ);
      badge.rotation.y = zSide > 0 ? 0 : Math.PI;
      decalGroup.add(badge);
    }
  } else if (domain === 'infantry') {
    // Shoulder-patch flag stripe on both sides (compact, flush, zero face clutter)
    const pw = 0.22;
    const ph = 0.13;
    const patchGeo = new THREE.PlaneGeometry(pw, ph);
    disposables.push(patchGeo);
    const patchY = Math.max(0.95, box.min.y + size.y * 0.68);
    const patchZ = Math.max(0.25, Math.min(0.4, size.z * 0.34));
    for (const zSide of [-1, 1]) {
      const patch = new THREE.Mesh(patchGeo, flagMat);
      patch.position.set(center.x, patchY, center.z + zSide * patchZ);
      patch.rotation.y = zSide > 0 ? 0 : Math.PI;
      decalGroup.add(patch);
    }
  } else if (domain === 'ground') {
    // Side-skirt / turret flag badge + hull tactical number stencil + antenna mini-flag
    const code = params.hullNumber ?? hullCodeFromId(catalogId, side);
    const numTex = createHullNumberTexture(code, theme);
    const numMat = makeDecalMat(numTex, primaryHex, true);
    if (numTex) disposables.push(numTex);
    disposables.push(numMat);

    const bw = Math.max(0.42, Math.min(0.9, size.x * 0.18));
    const bh = bw * 0.62;
    const badgeGeo = new THREE.PlaneGeometry(bw, bh);
    const numGeo = new THREE.PlaneGeometry(bw * 0.85, bh * 0.68);
    disposables.push(badgeGeo, numGeo);

    const sideZ = Math.max(0.55, size.z * 0.51);
    const badgeY = Math.max(0.55, box.min.y + size.y * 0.42);
    for (const zSide of [-1, 1]) {
      const badge = new THREE.Mesh(badgeGeo, flagMat);
      badge.position.set(center.x - size.x * 0.12, badgeY, center.z + zSide * sideZ);
      badge.rotation.y = zSide > 0 ? 0 : Math.PI;
      decalGroup.add(badge);

      const num = new THREE.Mesh(numGeo, numMat);
      num.position.set(center.x + size.x * 0.18, badgeY, center.z + zSide * sideZ);
      num.rotation.y = zSide > 0 ? 0 : Math.PI;
      decalGroup.add(num);
    }

    // Small rear whip-antenna fluttering pennant
    const antX = box.min.x + size.x * 0.24;
    const antY = Math.max(0.9, box.min.y + size.y * 0.68);
    makePoleMesh(decalGroup, antX, antY, center.z - size.z * 0.24, 0.95, highlightHex, disposables);
    buildFlutteringFlag(
      decalGroup,
      { x: antX, y: antY + 0.72, z: center.z - size.z * 0.24 },
      0.56,
      0.35,
      flagMat,
      disposables,
      flutters,
      1.2,
    );
  } else {
    // AI Data-Centers, Bases, Bunkers, Interiors, Space, Airbase structures & Props:
    // Base flagpole with fluttering national flag + accent stripe panel
    const poleX = box.min.x + size.x * 0.16;
    const poleZ = box.max.z - Math.min(0.45, size.z * 0.16);
    const poleH = Math.max(1.8, Math.min(3.8, size.y * 0.95 + 0.8));
    const fw = Math.max(0.85, Math.min(1.5, size.x * 0.24));
    const fh = fw * 0.62;
    makePoleMesh(decalGroup, poleX, Math.max(0, box.min.y), poleZ, poleH, highlightHex, disposables);
    buildFlutteringFlag(
      decalGroup,
      { x: poleX, y: Math.max(0, box.min.y) + poleH - fh * 0.52, z: poleZ },
      fw,
      fh,
      flagMat,
      disposables,
      flutters,
      0.0,
    );

    const stripeGeo = new THREE.BoxGeometry(Math.max(0.8, size.x * 0.6), 0.1, 0.08);
    const stripeMat = makeDecalMat(null, primaryHex, false);
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.set(center.x, Math.max(0.45, box.min.y + size.y * 0.35), box.max.z + 0.04);
    decalGroup.add(stripe);
    disposables.push(stripeGeo, stripeMat);
  }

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
