/**
 * dioramaCamoTextures.ts
 * Seeded procedural military camo, mechanical micro-detail, concrete structure,
 * and tinted cel-ink viewport glass CanvasTextures (256x256, repeat-wrapped, cached).
 *
 * - Zero external PNG downloads, zero heavy PBR/RTX shaders (60fps mobile safe).
 * - Pure deterministic f(seed) generation (zero Math.random()).
 * - Cached in module-level Maps so each 256x256 texture is created ONCE per preset
 *   and cleanly disposed only via `disposeCamoTextureCache()` on full shutdown.
 * - Uses crisp SRGBColorSpace + NearestFilter / RepeatWrapping so ink patterns stay punchy.
 */

import * as THREE from 'three';

export type CamoPresetId =
  | 'olive_drab'
  | 'desert_tan'
  | 'snow_arctic'
  | 'urban_grey'
  | 'naval_slate'
  | 'night_stealth';

export interface CamoPresetMeta {
  id: CamoPresetId;
  label: string;
  base: string;
  mid: string;
  dark: string;
  accentEdge: string;
  grime: string;
  chip: string;
  seed: number;
  pattern: 'blotch' | 'splinter' | 'shatter' | 'digital' | 'naval' | 'hex_splinter';
}

export const CAMO_PRESET_ORDER: readonly CamoPresetId[] = [
  'olive_drab',
  'desert_tan',
  'snow_arctic',
  'urban_grey',
  'naval_slate',
  'night_stealth',
] as const;

export const CAMO_PRESETS: Record<CamoPresetId, CamoPresetMeta> = {
  olive_drab: {
    id: 'olive_drab',
    label: 'Olive Drab (NATO)',
    base: '#4e583b',
    mid: '#353b29',
    dark: '#24211c',
    accentEdge: '#7a785c',
    grime: 'rgba(34, 28, 19, 0.34)',
    chip: 'rgba(138, 140, 128, 0.38)',
    seed: 101,
    pattern: 'blotch',
  },
  desert_tan: {
    id: 'desert_tan',
    label: 'Desert Tan (Arid)',
    base: '#a98f65',
    mid: '#846d49',
    dark: '#5f5038',
    accentEdge: '#d6c198',
    grime: 'rgba(196, 170, 124, 0.32)',
    chip: 'rgba(222, 206, 172, 0.42)',
    seed: 202,
    pattern: 'splinter',
  },
  snow_arctic: {
    id: 'snow_arctic',
    label: 'Snow Arctic (Winter)',
    base: '#cfd9e0',
    mid: '#9eb0bc',
    dark: '#5e7280',
    accentEdge: '#8b9eab',
    grime: 'rgba(72, 86, 98, 0.24)',
    chip: 'rgba(240, 246, 250, 0.5)',
    seed: 303,
    pattern: 'shatter',
  },
  urban_grey: {
    id: 'urban_grey',
    label: 'Urban Grey (Digital)',
    base: '#5d666e',
    mid: '#3f474f',
    dark: '#272d33',
    accentEdge: '#838d96',
    grime: 'rgba(20, 22, 26, 0.34)',
    chip: 'rgba(164, 174, 182, 0.36)',
    seed: 404,
    pattern: 'digital',
  },
  naval_slate: {
    id: 'naval_slate',
    label: 'Naval Slate (Warship)',
    base: '#4d5c69',
    mid: '#3b4752',
    dark: '#61717f',
    accentEdge: '#7d8e9d',
    grime: 'rgba(92, 54, 34, 0.28)',
    chip: 'rgba(182, 198, 212, 0.32)',
    seed: 505,
    pattern: 'naval',
  },
  night_stealth: {
    id: 'night_stealth',
    label: 'Night Stealth (Tactical)',
    base: '#232b34',
    mid: '#181f27',
    dark: '#313c47',
    accentEdge: '#4f5d6b',
    grime: 'rgba(11, 17, 23, 0.42)',
    chip: 'rgba(112, 128, 144, 0.3)',
    seed: 606,
    pattern: 'hex_splinter',
  },
};

const INK_HEX = '#0b1117';
const TEX_SIZE = 256;

const camoTexCache = new Map<CamoPresetId, THREE.CanvasTexture>();
let concreteTexCache: THREE.CanvasTexture | null = null;
let viewportGlassTexCache: THREE.CanvasTexture | null = null;

/** Deterministic pseudo-random helper in [0, 1) — zero Math.random(). */
function detRand01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function configureTexture(tex: THREE.CanvasTexture, repeat = true): THREE.CanvasTexture {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  // Crisp NearestFilter/LinearFilter pairing keeps ink lines & camo blocks razor sharp
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/** Paint tileable wrapped polygons by drawing shifted copies across 3x3 periodic offsets. */
function drawWrappedPath(
  ctx: CanvasRenderingContext2D,
  drawFn: (ox: number, oy: number) => void,
): void {
  for (let gx = -1; gx <= 1; gx++) {
    for (let gy = -1; gy <= 1; gy++) {
      drawFn(gx * TEX_SIZE, gy * TEX_SIZE);
    }
  }
}

/**
 * Draw crisp mechanical micro-detail directly onto any camo canvas:
 *  - Armor panel seams + tiny dark corner rivet dots
 *  - Exhaust / vent louver slats
 *  - Access hatch outlines
 *  - Lower-hull grime/mud gradient & chipped-paint edge scuffs
 */
function paintMechanicalMicroDetail(
  ctx: CanvasRenderingContext2D,
  meta: CamoPresetMeta,
): void {
  const S = TEX_SIZE;
  const seed = meta.seed + 77;

  // 1) Armor panel seams (clean 2x2 grid + subtle offset plate)
  ctx.save();
  ctx.strokeStyle = INK_HEX;
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 128);
  ctx.lineTo(S, 128);
  ctx.moveTo(128, 0);
  ctx.lineTo(128, S);
  ctx.stroke();

  // Subtle light bevel edge beside seams
  ctx.strokeStyle = meta.accentEdge;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 130);
  ctx.lineTo(S, 130);
  ctx.moveTo(130, 0);
  ctx.lineTo(130, S);
  ctx.stroke();

  // 2) Tiny dark corner rivet dots around armor plates
  ctx.fillStyle = INK_HEX;
  ctx.globalAlpha = 0.72;
  const rivetPositions: Array<[number, number]> = [
    [10, 10], [118, 10], [10, 118], [118, 118],
    [138, 10], [246, 10], [138, 118], [246, 118],
    [10, 138], [118, 138], [10, 246], [118, 246],
    [138, 138], [246, 138], [138, 246], [246, 246],
    [64, 10], [192, 10], [64, 138], [192, 138],
  ];
  for (const [rx, ry] of rivetPositions) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2.0, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3) Access hatch outline (upper-left quadrant)
  ctx.strokeStyle = INK_HEX;
  ctx.globalAlpha = 0.58;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(24, 24, 58, 42);
  ctx.beginPath();
  ctx.moveTo(28, 32);
  ctx.lineTo(42, 32);
  ctx.stroke();
  // tiny hinge ticks
  ctx.fillRect(22, 34, 4, 5);
  ctx.fillRect(22, 54, 4, 5);

  // 4) Exhaust / vent louver slats (upper-right quadrant)
  ctx.fillStyle = INK_HEX;
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(156, 26 + i * 8, 56, 3.2);
  }
  ctx.strokeStyle = meta.accentEdge;
  ctx.globalAlpha = 0.25;
  ctx.lineWidth = 1;
  ctx.strokeRect(153, 22, 62, 52);

  // 5) Lower-hull grime/mud gradient (or vertical salt/rust streaks on naval)
  ctx.globalAlpha = 1;
  const grimeGrad = ctx.createLinearGradient(0, 175, 0, S);
  grimeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  grimeGrad.addColorStop(1, meta.grime);
  ctx.fillStyle = grimeGrad;
  ctx.fillRect(0, 175, S, S - 175);

  if (meta.pattern === 'naval') {
    // Subtle vertical salt/rust streaks dripping from upper deck seam
    for (let i = 0; i < 12; i++) {
      const sx = 12 + detRand01(seed + i * 5.3) * (S - 24);
      const sh = 26 + detRand01(seed + i * 9.7) * 90;
      ctx.fillStyle = i % 3 === 0 ? 'rgba(130, 74, 44, 0.24)' : 'rgba(210, 222, 232, 0.14)';
      ctx.fillRect(sx, 0, 2 + detRand01(seed + i * 2.1) * 2.5, sh);
    }
  } else if (meta.id === 'olive_drab' || meta.id === 'desert_tan') {
    // Dust/sand streaks along lower hull
    for (let i = 0; i < 10; i++) {
      const sx = detRand01(seed + i * 4.1) * S;
      const sy = 198 + detRand01(seed + i * 6.3) * 52;
      ctx.fillStyle = meta.id === 'desert_tan' ? 'rgba(220, 198, 152, 0.26)' : 'rgba(122, 108, 78, 0.26)';
      ctx.fillRect(sx, sy, 18 + detRand01(seed + i * 8.2) * 28, 2.5);
    }
  } else if (meta.id === 'urban_grey') {
    // Crisp urban soot flecks
    ctx.fillStyle = 'rgba(16, 18, 22, 0.34)';
    for (let i = 0; i < 36; i++) {
      const fx = detRand01(seed + i * 3.7) * S;
      const fy = detRand01(seed + i * 7.1) * S;
      ctx.fillRect(fx, fy, 2.2, 2.2);
    }
  }

  // 6) Tiny chipped-paint edge scuffs along panel seams
  ctx.fillStyle = meta.chip;
  for (let i = 0; i < 18; i++) {
    const onH = i % 2 === 0;
    const cx = onH ? detRand01(seed + i * 11.1) * S : 128 + (detRand01(seed + i * 2.7) - 0.5) * 6;
    const cy = onH ? 128 + (detRand01(seed + i * 4.9) - 0.5) * 6 : detRand01(seed + i * 13.3) * S;
    ctx.fillRect(cx, cy, 4 + detRand01(seed + i * 5.9) * 5, 1.8);
  }
  ctx.restore();
}

/** Generate & cache a 256x256 seeded procedural camo + micro-detail CanvasTexture. */
export function getCamoTexture(presetId: CamoPresetId): THREE.CanvasTexture | null {
  const cached = camoTexCache.get(presetId);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const meta = CAMO_PRESETS[presetId];
  const canvas = document.createElement('canvas');
  canvas.width = TEX_SIZE;
  canvas.height = TEX_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const S = TEX_SIZE;
  ctx.fillStyle = meta.base;
  ctx.fillRect(0, 0, S, S);

  if (meta.pattern === 'blotch') {
    // 3-tone NATO woodland organic blotches
    for (let i = 0; i < 16; i++) {
      const x = detRand01(meta.seed + i * 3.1) * S;
      const y = detRand01(meta.seed + i * 5.7) * S;
      const rx = 20 + detRand01(meta.seed + i * 7.3) * 32;
      const ry = 14 + detRand01(meta.seed + i * 9.1) * 24;
      const rot = detRand01(meta.seed + i * 11.3) * Math.PI;
      ctx.fillStyle = i % 3 === 0 ? meta.dark : meta.mid;
      drawWrappedPath(ctx, (ox, oy) => {
        ctx.beginPath();
        ctx.ellipse(x + ox, y + oy, rx, ry, rot, 0, Math.PI * 2);
        ctx.fill();
      });
    }
  } else if (meta.pattern === 'splinter' || meta.pattern === 'shatter') {
    // Crisp angular arid splinter / winter shatter shards
    const count = meta.pattern === 'shatter' ? 18 : 14;
    for (let i = 0; i < count; i++) {
      const cx = detRand01(meta.seed + i * 4.7) * S;
      const cy = detRand01(meta.seed + i * 8.3) * S;
      const sz = 22 + detRand01(meta.seed + i * 2.9) * 38;
      const a0 = detRand01(meta.seed + i * 6.1) * Math.PI * 2;
      const pts: Array<[number, number]> = [
        [Math.cos(a0) * sz, Math.sin(a0) * sz * 0.72],
        [Math.cos(a0 + 2.1) * sz * 0.85, Math.sin(a0 + 2.1) * sz * 0.9],
        [Math.cos(a0 + 3.6) * sz * 0.65, Math.sin(a0 + 3.6) * sz * 0.55],
        [Math.cos(a0 + 4.9) * sz * 0.95, Math.sin(a0 + 4.9) * sz * 0.78],
      ];
      ctx.fillStyle = i % 2 === 0 ? meta.mid : meta.dark;
      drawWrappedPath(ctx, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(cx + ox + pts[0][0], cy + oy + pts[0][1]);
        for (let k = 1; k < pts.length; k++) {
          ctx.lineTo(cx + ox + pts[k][0], cy + oy + pts[k][1]);
        }
        ctx.closePath();
        ctx.fill();
      });
    }
  } else if (meta.pattern === 'digital') {
    // Crisp 16px stepped angular digital/splinter urban camo
    const cell = 16;
    const cols = S / cell;
    for (let gy = 0; gy < cols; gy++) {
      for (let gx = 0; gx < cols; gx++) {
        const n = detRand01(meta.seed + gx * 13.1 + gy * 29.7);
        const cluster = detRand01(meta.seed + Math.floor(gx / 2) * 7.3 + Math.floor(gy / 2) * 19.1);
        const v = n * 0.45 + cluster * 0.55;
        if (v > 0.64) ctx.fillStyle = meta.dark;
        else if (v > 0.36) ctx.fillStyle = meta.mid;
        else continue;
        ctx.fillRect(gx * cell, gy * cell, cell, cell);
      }
    }
  } else if (meta.pattern === 'naval') {
    // Weathered warship broad horizontal bands & haze blocks
    ctx.fillStyle = meta.mid;
    ctx.fillRect(0, 148, S, 108);
    ctx.fillStyle = meta.dark;
    for (let i = 0; i < 8; i++) {
      const bx = detRand01(meta.seed + i * 5.9) * S;
      const bw = 42 + detRand01(meta.seed + i * 3.7) * 58;
      const by = detRand01(meta.seed + i * 9.3) * 140;
      const bh = 28 + detRand01(meta.seed + i * 11.7) * 44;
      drawWrappedPath(ctx, (ox, oy) => {
        ctx.fillRect(bx + ox, by + oy, bw, bh);
      });
    }
  } else {
    // night_stealth: crisp dark tactical hex/splinter plates
    const r = 24;
    const dx = r * 1.5;
    const dy = r * Math.sqrt(3);
    for (let row = -1; row < 10; row++) {
      for (let col = -1; col < 10; col++) {
        const cx = col * dx;
        const cy = row * dy + (col % 2 === 0 ? 0 : dy * 0.5);
        const n = detRand01(meta.seed + col * 17.3 + row * 31.1);
        ctx.fillStyle = n > 0.65 ? meta.dark : n < 0.32 ? meta.mid : meta.base;
        ctx.beginPath();
        for (let k = 0; k < 6; k++) {
          const ang = (Math.PI / 3) * k;
          const px = cx + Math.cos(ang) * r;
          const py = cy + Math.sin(ang) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = meta.accentEdge;
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  paintMechanicalMicroDetail(ctx, meta);
  const tex = configureTexture(new THREE.CanvasTexture(canvas), true);
  camoTexCache.set(presetId, tex);
  return tex;
}

/**
 * Cached 256x256 poured-concrete detail texture for Bunkers, Radar Plinths, HQ & Walls:
 * horizontal formwork lines, aggregate speckle, vertical rain/soot stains, corner wear.
 */
export function createConcreteDetailTexture(): THREE.CanvasTexture | null {
  if (concreteTexCache) return concreteTexCache;
  if (typeof document === 'undefined') return null;

  const S = TEX_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#8b9196';
  ctx.fillRect(0, 0, S, S);

  // Subtle aggregate speckle
  for (let i = 0; i < 420; i++) {
    const x = detRand01(701 + i * 3.1) * S;
    const y = detRand01(701 + i * 7.9) * S;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(42, 48, 54, 0.22)' : 'rgba(220, 224, 228, 0.18)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Horizontal poured-concrete formwork lines + tie-rod holes
  for (let y = 32; y < S; y += 32) {
    ctx.strokeStyle = 'rgba(28, 34, 40, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(218, 224, 228, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, y + 1.8);
    ctx.lineTo(S, y + 1.8);
    ctx.stroke();

    ctx.fillStyle = 'rgba(18, 22, 26, 0.55)';
    for (let x = 24; x < S; x += 64) {
      ctx.beginPath();
      ctx.arc(x, y - 16, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Vertical dark rain/soot stains under roof overhang (top edge)
  for (let i = 0; i < 16; i++) {
    const sx = 6 + detRand01(811 + i * 11.3) * (S - 12);
    const sh = 38 + detRand01(811 + i * 17.7) * 118;
    const g = ctx.createLinearGradient(sx, 0, sx, sh);
    g.addColorStop(0, 'rgba(20, 24, 28, 0.46)');
    g.addColorStop(1, 'rgba(20, 24, 28, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, 4 + detRand01(811 + i * 4.9) * 8, sh);
  }

  // Hairline corner/edge wear + base grime band
  const baseGrad = ctx.createLinearGradient(0, S - 46, 0, S);
  baseGrad.addColorStop(0, 'rgba(0,0,0,0)');
  baseGrad.addColorStop(1, 'rgba(30, 32, 28, 0.42)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, S - 46, S, 46);

  ctx.strokeStyle = INK_HEX;
  ctx.globalAlpha = 0.52;
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, S - 2, S - 2);

  concreteTexCache = configureTexture(new THREE.CanvasTexture(canvas), true);
  return concreteTexCache;
}

/**
 * Cached 128x128 crisp tinted viewport/window/optic glass texture:
 * deep navy-slate `#13222e` + crisp angled cel reflection slash + bolted outer `#0b1117` frame.
 */
export function createViewportGlassTexture(): THREE.CanvasTexture | null {
  if (viewportGlassTexCache) return viewportGlassTexCache;
  if (typeof document === 'undefined') return null;

  const S = 128;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Deep navy-slate tinted glass base
  ctx.fillStyle = '#13222e';
  ctx.fillRect(0, 0, S, S);

  // Crisp upper gradient band
  const g = ctx.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, 'rgba(56, 108, 138, 0.34)');
  g.addColorStop(0.55, 'rgba(19, 34, 46, 0)');
  g.addColorStop(1, 'rgba(6, 12, 18, 0.55)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);

  // Crisp angled cel reflection slashes (read instantly even in wide 9:16 shots)
  ctx.fillStyle = 'rgba(186, 230, 253, 0.52)';
  ctx.beginPath();
  ctx.moveTo(22, S - 16);
  ctx.lineTo(54, 16);
  ctx.lineTo(68, 16);
  ctx.lineTo(36, S - 16);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(224, 242, 254, 0.32)';
  ctx.beginPath();
  ctx.moveTo(76, S - 16);
  ctx.lineTo(96, 16);
  ctx.lineTo(102, 16);
  ctx.lineTo(82, S - 16);
  ctx.closePath();
  ctx.fill();

  // Bolted outer cel-ink frame
  ctx.strokeStyle = INK_HEX;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, S - 10, S - 10);

  ctx.fillStyle = '#64748b';
  const bolts: Array<[number, number]> = [
    [10, 10], [S - 10, 10], [10, S - 10], [S - 10, S - 10],
    [S * 0.5, 10], [S * 0.5, S - 10],
  ];
  for (const [bx, by] of bolts) {
    ctx.beginPath();
    ctx.arc(bx, by, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  viewportGlassTexCache = configureTexture(new THREE.CanvasTexture(canvas), false);
  return viewportGlassTexCache;
}

const CONCRETE_ASSET_RE =
  /bunker|casemate|hq|command|radar|dome|shelter|tower|pillbox|blockhouse|converter_hall|datacenter|data_center|hangar|dragons_teeth|wall|gate|barrier|jersey|bollard|plinth|pier|dock|substation|chiller/;

const VIEWPORT_NAME_RE =
  /glass|window|viewport|canopy|visor|windshield|slit|optic|cockpit|porthole|periscope_lens/;

/** Pick the best matching default camo preset for a given asset/terrain/style context. */
export function resolveDefaultCamoForStyle(styleId: string): CamoPresetId {
  switch (styleId) {
    case 'ww1_sepia_mud':
    case 'ww2_newsreel_olive':
      return 'olive_drab';
    case 'blood_dragon_neon':
    case 'ai_swarm_amber':
      return 'night_stealth';
    case 'scifi_orbital_cyan':
      return 'urban_grey';
    default:
      return 'olive_drab';
  }
}

/**
 * Apply cached procedural camo + mechanical micro-detail, concrete formwork detail,
 * and crisp tinted glass viewports onto a spawned 3D asset's existing cel-ink materials.
 * Safe to call repeatedly — cached CanvasTextures are never disposed by per-asset teardown.
 */
export function applyProceduralCamoToObject(params: {
  group: THREE.Group;
  presetId: CamoPresetId;
  catalogId: string;
  category?: string;
}): void {
  const { group, presetId, catalogId, category } = params;
  const idLower = catalogId.toLowerCase();
  const isConcreteAsset = CONCRETE_ASSET_RE.test(idLower) || category === 'interiors_hq';
  const effectivePreset: CamoPresetId =
    category === 'sea' && presetId === 'olive_drab' ? 'naval_slate' : presetId;

  const camoTex = getCamoTexture(effectivePreset);
  const concreteTex = createConcreteDetailTexture();
  const glassTex = createViewportGlassTexture();

  const isExcludedFromCamo = (node: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = node;
    while (cur) {
      if (
        cur.userData?.excludeFromBounds ||
        cur.userData?.isFlagDecal ||
        cur.name === 'universal_flag_decals'
      ) {
        return true;
      }
      cur = cur.parent;
    }
    return false;
  };

  group.traverse((obj) => {
    if (isExcludedFromCamo(obj)) return;
    if (obj.userData?.soldierPart) return; // keep soldier uniform live country palette intact

    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mat = mesh.material as THREE.MeshToonMaterial | THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    if (!('color' in mat) || !('map' in mat)) return;
    if (mat.alphaTest > 0 || mat.transparent) return;
    // Skip glowing emissive beacons, muzzle flashes & flames
    if ('emissive' in mat && mat.emissive && mat.emissive.getHex() !== 0x000000) {
      const eHsl = { h: 0, s: 0, l: 0 };
      mat.emissive.getHSL(eHsl);
      if (eHsl.l > 0.25) return;
    }

    const nameHint = `${mesh.name} ${mesh.parent?.name ?? ''}`.toLowerCase();
    const c = mat.color;
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

    // 1) Windows / viewports / optics / bunker firing slits -> crisp tinted glass + cel slash
    const looksLikeGlass =
      VIEWPORT_NAME_RE.test(nameHint) ||
      (c.b > 0.35 && c.b > c.r * 1.45 && c.g > 0.22 && lum < 0.58);
    if (looksLikeGlass && glassTex) {
      mat.map = glassTex;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
      return;
    }

    // Preserve pure dark ink / rubber tires / gun metal shadows
    if (lum < 0.1) return;

    // 2) Bunkers / radar plinths / HQ / concrete walls -> poured-concrete detail texture
    if (isConcreteAsset && concreteTex) {
      mat.map = concreteTex;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
      return;
    }

    // 3) Active military hardware -> cached 256x256 procedural camo + mechanical micro-detail
    if (category === 'infantry' || category === 'obstacles_props') return;
    if (camoTex) {
      mat.map = camoTex;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    }
  });
}

/** Dispose all cached procedural textures (call ONLY on full app/engine shutdown). */
export function disposeCamoTextureCache(): void {
  camoTexCache.forEach((tex) => tex.dispose());
  camoTexCache.clear();
  if (concreteTexCache) {
    concreteTexCache.dispose();
    concreteTexCache = null;
  }
  if (viewportGlassTexCache) {
    viewportGlassTexCache.dispose();
    viewportGlassTexCache = null;
  }
}
