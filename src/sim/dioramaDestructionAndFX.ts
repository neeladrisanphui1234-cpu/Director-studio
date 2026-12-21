/**
 * dioramaDestructionAndFX.ts
 * Breakable solid structures + shared cinematic soft-billboard VFX:
 * - Structures split into deterministic bouncing rubble chunks (zero Math.random())
 * - Soft radial-gradient CanvasTexture billboard sprites (zero hard rock-blob smoke)
 * - Reusable lingering impact fireball + expanding ground shockwave ring + rising dark smoke column (3-5s fade)
 * - Exact 0.08s hit-stop + deterministic decaying camera shake helper
 * - Artillery/bombs leave persistent ground craters (polygonOffset, zero z-fighting)
 */

import * as THREE from 'three';
import { makeCelToonMaterial } from './dioramaMotionRig';
import {
  type TerrainHeightKind,
  type Vec3,
  detHash01,
  evalBounceBallistic,
} from './dioramaCollisionAndPhysics';

export type ImpactSurfaceKind = 'sand' | 'dirt' | 'snow' | 'concrete' | 'metal' | 'water';
export type SoftSpriteTexKind = 'smoke' | 'dark_smoke' | 'fireball';

/** Standard tactile impact freeze duration (0.08s) on missile/shell strikes. */
export const IMPACT_HIT_STOP_SEC = 0.08;

/** Default lingering smoke column fade duration (4.2s, inside 3-5s target range). */
export const DEFAULT_LINGERING_SMOKE_SEC = 4.2;

/** Map every diorama terrain kind strictly to its matching physical impact surface FX. */
export function resolveSurfaceForTerrain(terrain: TerrainHeightKind): ImpactSurfaceKind {
  switch (terrain) {
    case 'desert_dunes':
    case 'beach_coast':
      return 'sand';
    case 'muddy_plains':
      return 'dirt';
    case 'snow_ridges':
      return 'snow';
    case 'ocean':
      return 'water';
    case 'runway_tarmac':
    case 'orbital_earth':
      return 'concrete';
  }
}

// ============================================================================
// Shared Cached Soft Radial-Gradient Billboard Textures (SSR/Node-safe)
// ============================================================================

const softSpriteTexCache = new Map<SoftSpriteTexKind, THREE.CanvasTexture>();

/**
 * Generates and caches a soft radial-gradient CanvasTexture for billboard smoke/fireball sprites.
 * Zero Math.random() — uses deterministic multi-lobe soft puffs with feathered zero-alpha edges.
 * Returns null gracefully outside a DOM environment (Node/SSR tests).
 */
export function getSoftSmokeSpriteTexture(
  kind: SoftSpriteTexKind = 'smoke',
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const cached = softSpriteTexCache.get(kind);
  if (cached) return cached;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  if (kind === 'fireball') {
    const coreGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.5);
    coreGrad.addColorStop(0.0, 'rgba(255, 252, 232, 1.0)');
    coreGrad.addColorStop(0.18, 'rgba(255, 214, 102, 0.96)');
    coreGrad.addColorStop(0.42, 'rgba(255, 118, 28, 0.72)');
    coreGrad.addColorStop(0.7, 'rgba(164, 42, 14, 0.28)');
    coreGrad.addColorStop(1.0, 'rgba(24, 12, 8, 0.0)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(0, 0, size, size);

    // Deterministic hot billowing lobes
    for (let i = 0; i < 6; i++) {
      const ang = detHash01(40 + i * 7.1) * Math.PI * 2;
      const dist = (0.08 + detHash01(50 + i * 3.7) * 0.14) * size;
      const rad = (0.2 + detHash01(60 + i * 5.3) * 0.12) * size;
      const lx = cx + Math.cos(ang) * dist;
      const ly = cy + Math.sin(ang) * dist;
      const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, rad);
      lg.addColorStop(0.0, 'rgba(255, 186, 78, 0.42)');
      lg.addColorStop(0.55, 'rgba(235, 92, 24, 0.18)');
      lg.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    const isDark = kind === 'dark_smoke';
    const baseR = isDark ? 46 : 242;
    const baseG = isDark ? 48 : 244;
    const baseB = isDark ? 54 : 248;
    const midR = isDark ? 28 : 210;
    const midG = isDark ? 30 : 216;
    const midB = isDark ? 36 : 224;

    const baseGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.48);
    baseGrad.addColorStop(0.0, `rgba(${baseR}, ${baseG}, ${baseB}, ${isDark ? 0.92 : 0.85})`);
    baseGrad.addColorStop(0.36, `rgba(${midR}, ${midG}, ${midB}, ${isDark ? 0.68 : 0.52})`);
    baseGrad.addColorStop(0.7, `rgba(${midR}, ${midG}, ${midB}, ${isDark ? 0.24 : 0.18})`);
    baseGrad.addColorStop(1.0, `rgba(${midR}, ${midG}, ${midB}, 0.0)`);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, size, size);

    // Deterministic overlapping soft puffs so billboards look organic and volumetric
    for (let i = 0; i < 8; i++) {
      const h1 = detHash01((isDark ? 190 : 90) + i * 6.3);
      const h2 = detHash01((isDark ? 290 : 140) + i * 4.7);
      const h3 = detHash01((isDark ? 390 : 210) + i * 9.1);
      const ang = h1 * Math.PI * 2;
      const dist = (0.06 + h2 * 0.17) * size;
      const rad = (0.18 + h3 * 0.14) * size;
      const lx = cx + Math.cos(ang) * dist;
      const ly = cy + Math.sin(ang) * dist;
      const lg = ctx.createRadialGradient(lx, ly, 2, lx, ly, rad);
      lg.addColorStop(0.0, `rgba(${baseR}, ${baseG}, ${baseB}, ${isDark ? 0.45 : 0.36})`);
      lg.addColorStop(0.55, `rgba(${midR}, ${midG}, ${midB}, ${isDark ? 0.22 : 0.16})`);
      lg.addColorStop(1.0, `rgba(${midR}, ${midG}, ${midB}, 0.0)`);
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.arc(lx, ly, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData.sharedCachedTexture = true;
  tex.needsUpdate = true;
  softSpriteTexCache.set(kind, tex);
  return tex;
}

/**
 * Deterministic impact hit-stop (default 0.08s) + decaying camera micro-shake + flash envelope.
 */
export function evalImpactFeedback(
  localT: number,
  impactSec: number,
  hitStopSec = IMPACT_HIT_STOP_SEC,
  shakeDurSec = 0.42,
  shakeAmp = 0.4,
): {
  simTimeSec: number;
  hitStopActive: boolean;
  shake: Vec3;
  flashAlpha: number;
} {
  const dt = localT - impactSec;
  if (dt < 0) {
    return {
      simTimeSec: localT,
      hitStopActive: false,
      shake: { x: 0, y: 0, z: 0 },
      flashAlpha: 0,
    };
  }

  const clampedHold = Math.max(0, Math.min(0.25, hitStopSec));
  const hitStopActive = dt <= clampedHold;
  const simTimeSec = hitStopActive ? impactSec : localT - clampedHold;

  let sx = 0;
  let sy = 0;
  let sz = 0;
  if (dt <= shakeDurSec && shakeDurSec > 0.001) {
    const env = Math.pow(1 - dt / shakeDurSec, 1.8) * shakeAmp;
    sx = Math.sin(dt * 86) * env;
    sy = Math.cos(dt * 74) * env * 0.7;
    sz = Math.sin(dt * 63 + 1.1) * env * 0.55;
  }

  const flashAlpha = dt <= 0.18 ? Math.pow(1 - dt / 0.18, 2.0) * 0.55 : 0;
  return {
    simTimeSec,
    hitStopActive,
    shake: { x: sx, y: sy, z: sz },
    flashAlpha,
  };
}

// ============================================================================
// Breakable Structures & Persistent Ground Craters
// ============================================================================

export interface BreakableDebrisRig {
  group: THREE.Group;
  intactMesh: THREE.Object3D;
  chunks: THREE.Mesh[];
  chunkParams: Array<{ origin: Vec3; vel: Vec3; rotVel: Vec3 }>;
  breakCenter: Vec3;
  dispose: () => void;
}

/**
 * Wrap any solid mesh/structure so it stays intact before `breakSec`,
 * then shatters cleanly into bouncing cel-ink rubble chunks at `breakSec`.
 */
export function createBreakableStructure(params: {
  intact: THREE.Object3D;
  size: Vec3;
  colorHex: number;
  inkHex?: number;
  chunkCount?: number;
  seed?: number;
}): BreakableDebrisRig {
  const { intact, size, colorHex } = params;
  const inkHex = params.inkHex ?? 0x0b1117;
  const chunkCount = params.chunkCount ?? 12;
  const seed = params.seed ?? 42;

  const group = new THREE.Group();
  group.add(intact);

  const chunks: THREE.Mesh[] = [];
  const chunkParams: Array<{ origin: Vec3; vel: Vec3; rotVel: Vec3 }> = [];
  const disposables: Array<{ dispose: () => void }> = [];

  for (let i = 0; i < chunkCount; i++) {
    const h1 = detHash01(seed + i * 3.7);
    const h2 = detHash01(seed + i * 7.1);
    const h3 = detHash01(seed + i * 11.3);
    const w = 0.28 + h1 * Math.min(0.85, size.x * 0.35);
    const h = 0.22 + h2 * Math.min(0.75, size.y * 0.35);
    const d = 0.28 + h3 * Math.min(0.85, size.z * 0.35);
    const geo = new THREE.BoxGeometry(w, h, d);
    const mat = makeCelToonMaterial(i % 3 === 0 ? 0x2a2f36 : colorHex);
    const mesh = new THREE.Mesh(geo, mat);
    const edgeGeo = new THREE.EdgesGeometry(geo, 22);
    const edgeMat = new THREE.LineBasicMaterial({ color: inkHex });
    mesh.add(new THREE.LineSegments(edgeGeo, edgeMat));
    mesh.visible = false;
    group.add(mesh);
    chunks.push(mesh);
    disposables.push(geo, mat, edgeGeo, edgeMat);

    const ang = h1 * Math.PI * 2;
    const spd = 4.2 + h2 * 7.6;
    chunkParams.push({
      origin: {
        x: (h1 - 0.5) * size.x * 0.75,
        y: Math.max(0.25, h2 * size.y * 0.8),
        z: (h3 - 0.5) * size.z * 0.75,
      },
      vel: {
        x: Math.cos(ang) * spd,
        y: 3.8 + h3 * 6.8,
        z: Math.sin(ang) * spd,
      },
      rotVel: {
        x: (h1 - 0.5) * 9.0,
        y: (h2 - 0.5) * 9.0,
        z: (h3 - 0.5) * 9.0,
      },
    });
  }

  return {
    group,
    intactMesh: intact,
    chunks,
    chunkParams,
    breakCenter: { x: 0, y: size.y * 0.5, z: 0 },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Update intact/broken state deterministically at `localT`. */
export function updateBreakableStructure(
  rig: BreakableDebrisRig,
  localT: number,
  breakSec: number,
): void {
  const broken = localT >= breakSec;
  rig.intactMesh.visible = !broken;
  const dt = localT - breakSec;

  for (let i = 0; i < rig.chunks.length; i++) {
    const ch = rig.chunks[i];
    if (!broken) {
      ch.visible = false;
      continue;
    }
    ch.visible = true;
    const cp = rig.chunkParams[i];
    const state = evalBounceBallistic({
      origin: cp.origin,
      velocity: cp.vel,
      dt,
      gravity: 16.5,
      floorY: 0.14,
      restitution: 0.3,
      friction: 0.56,
    });
    ch.position.set(state.pos.x, state.pos.y, state.pos.z);
    const spinDecay = state.settled ? 0 : Math.exp(-1.1 * dt);
    ch.rotation.set(
      cp.rotVel.x * dt * spinDecay,
      cp.rotVel.y * dt * spinDecay,
      cp.rotVel.z * dt * spinDecay,
    );
  }
}

export interface SurfaceCraterDecal {
  group: THREE.Group;
  dispose: () => void;
}

/** Persistent artillery/bomb ground crater decal (sand/snow/dirt/concrete/water) with polygonOffset. */
export function createGroundCrater(
  surface: ImpactSurfaceKind,
  radius = 1.65,
  inkHex = 0x0b1117,
): SurfaceCraterDecal {
  const group = new THREE.Group();
  const rimColor =
    surface === 'snow'
      ? 0xcfdbe6
      : surface === 'sand'
        ? 0xa3875c
        : surface === 'water'
          ? 0xdff6ff
          : 0x3b3630;
  const pitColor =
    surface === 'concrete'
      ? 0x1c2026
      : surface === 'water'
        ? 0x0c4a6e
        : 0x141210;

  const pitGeo = new THREE.CircleGeometry(radius * 0.72, 18);
  pitGeo.rotateX(-Math.PI / 2);
  const pitMat = new THREE.MeshBasicMaterial({
    color: pitColor,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const pit = new THREE.Mesh(pitGeo, pitMat);
  pit.position.y = 0.02;
  group.add(pit);

  const rimGeo = new THREE.RingGeometry(radius * 0.68, radius * 1.12, 18);
  rimGeo.rotateX(-Math.PI / 2);
  const rimMat = new THREE.MeshBasicMaterial({
    color: rimColor,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  rim.position.y = 0.03;
  group.add(rim);

  const lineGeo = new THREE.EdgesGeometry(rimGeo, 15);
  const lineMat = new THREE.LineBasicMaterial({ color: inkHex });
  rim.add(new THREE.LineSegments(lineGeo, lineMat));

  return {
    group,
    dispose: () => {
      pitGeo.dispose();
      pitMat.dispose();
      rimGeo.dispose();
      rimMat.dispose();
      lineGeo.dispose();
      lineMat.dispose();
    },
  };
}

// ============================================================================
// Soft Billboard Surface Hit Puff Rig (replaces hard dodecahedron rock blobs)
// ============================================================================

export interface BulletPuffParticleMeta {
  dir: Vec3;
  gravity: number;
  baseScale: number;
  growScale: number;
  isSpark: boolean;
  isClod: boolean;
  isSprite: boolean;
  driftUp: number;
}

export interface BulletPuffRig {
  surface: ImpactSurfaceKind;
  group: THREE.Group;
  puffs: Array<THREE.Mesh | THREE.Sprite>;
  dirs: Vec3[];
  meta: BulletPuffParticleMeta[];
  dispose: () => void;
}

/**
 * Deterministic terrain-matched bullet/shell surface impact burst:
 * Soft radial-gradient billboard sprites for smoke/dust/sand/snow/water plumes,
 * paired with crisp directional sparks (concrete/metal) and mud clods (dirt).
 */
export function createSurfaceHitPuff(
  surface: ImpactSurfaceKind,
  seed = 7,
  count = 10,
): BulletPuffRig {
  const group = new THREE.Group();
  group.userData.excludeFromBounds = true;

  const primaryColor =
    surface === 'snow'
      ? 0xf0f7fc
      : surface === 'sand'
        ? 0xdcc090
        : surface === 'metal'
          ? 0xffd166
          : surface === 'water'
            ? 0xbae6fd
            : surface === 'concrete'
              ? 0xa2a9b2
              : 0x6b5642;

  const secondaryColor =
    surface === 'concrete'
      ? 0xffbe55
      : surface === 'dirt'
        ? 0x3b2c1e
        : surface === 'water'
          ? 0xf0f9ff
          : surface === 'sand'
            ? 0xb5915b
            : surface === 'snow'
              ? 0xc8dff0
              : 0xff7b29;

  const smokeTex = getSoftSmokeSpriteTexture('smoke');
  const sparkGeo = new THREE.BoxGeometry(0.07, 0.07, 0.24);
  const clodGeo = new THREE.BoxGeometry(0.14, 0.12, 0.14);
  const sparkMat = new THREE.MeshBasicMaterial({
    color: secondaryColor,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const clodMat = new THREE.MeshBasicMaterial({
    color: secondaryColor,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });

  const disposables: Array<{ dispose: () => void }> = [sparkGeo, clodGeo, sparkMat, clodMat];
  const puffs: Array<THREE.Mesh | THREE.Sprite> = [];
  const dirs: Vec3[] = [];
  const meta: BulletPuffParticleMeta[] = [];

  for (let i = 0; i < count; i++) {
    const h1 = detHash01(seed + i * 4.3);
    const h2 = detHash01(seed + i * 8.9);
    const h3 = detHash01(seed + i * 2.1);
    const a = h1 * Math.PI * 2;
    const isSecondary = i >= Math.floor(count * 0.55);
    const isSpark = isSecondary && (surface === 'concrete' || surface === 'metal');
    const isClod = isSecondary && surface === 'dirt';

    const sp = isSpark
      ? 3.8 + h2 * 4.8
      : surface === 'sand' || surface === 'water'
        ? 0.95 + h2 * 1.9
        : 1.2 + h2 * 2.2;
    const up =
      surface === 'sand'
        ? 3.8 + h3 * 3.1
        : surface === 'water'
          ? 4.4 + h3 * 3.6
          : surface === 'snow'
            ? 2.8 + h3 * 2.4
            : isSpark
              ? 2.8 + h3 * 3.9
              : isClod
                ? 3.4 + h3 * 3.0
                : 2.0 + h3 * 2.2;

    const dir: Vec3 = { x: Math.cos(a) * sp, y: up, z: Math.sin(a) * sp };
    dirs.push(dir);

    if (isSpark || isClod) {
      const m = new THREE.Mesh(isSpark ? sparkGeo : clodGeo, isSpark ? sparkMat : clodMat);
      m.visible = false;
      m.userData.excludeFromBounds = true;
      group.add(m);
      puffs.push(m);
      meta.push({
        dir,
        gravity: isSpark ? 8.5 : 13.5,
        baseScale: isSpark ? 0.95 : 0.85,
        growScale: isSpark ? 0.15 : 0.3,
        isSpark,
        isClod,
        isSprite: false,
        driftUp: 0,
      });
    } else {
      const sMat = new THREE.SpriteMaterial({
        map: smokeTex ?? undefined,
        color: isSecondary ? secondaryColor : primaryColor,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      });
      disposables.push(sMat);
      const spObj = new THREE.Sprite(sMat);
      spObj.visible = false;
      spObj.userData.excludeFromBounds = true;
      group.add(spObj);
      puffs.push(spObj);
      meta.push({
        dir,
        gravity: surface === 'water' ? 8.8 : surface === 'snow' ? 2.4 : 3.2,
        baseScale: 0.65 + h2 * 0.4,
        growScale: surface === 'sand' ? 2.8 : surface === 'water' ? 2.4 : 2.35,
        isSpark: false,
        isClod: false,
        isSprite: true,
        driftUp: 0.95 + h3 * 1.15,
      });
    }
  }

  return {
    surface,
    group,
    puffs,
    dirs,
    meta,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export function updateSurfaceHitPuff(
  rig: BulletPuffRig,
  localT: number,
  hitSec: number,
  durSec = 1.65,
): void {
  const dt = localT - hitSec;
  if (dt < 0 || dt > durSec) {
    rig.group.visible = false;
    return;
  }
  rig.group.visible = true;
  const u = dt / durSec;
  const fade = Math.max(0, 1 - Math.pow(u, 1.35));

  for (let i = 0; i < rig.puffs.length; i++) {
    const p = rig.puffs[i];
    const m = rig.meta[i];
    const d = m ? m.dir : rig.dirs[i];
    const grav = m ? m.gravity : 3.6;
    const py = m?.isSprite
      ? Math.max(0.18, d.y * Math.min(dt, 0.55) * 0.55 + m.driftUp * dt)
      : Math.max(0.05, d.y * dt - 0.5 * grav * dt * dt);
    p.visible = true;
    p.position.set(d.x * Math.pow(dt, m?.isSprite ? 0.72 : 1.0), py, d.z * Math.pow(dt, m?.isSprite ? 0.72 : 1.0));
    if (m?.isSpark) {
      const vy = d.y - grav * dt;
      p.rotation.set(Math.atan2(vy, Math.hypot(d.x, d.z)), Math.atan2(d.x, d.z), 0);
      p.scale.setScalar(m.baseScale * fade);
      (p.material as THREE.MeshBasicMaterial).opacity = fade;
    } else if (m?.isClod) {
      p.rotation.set(dt * 8.5 + i, dt * 6.2, dt * 4.4);
      p.scale.setScalar(m.baseScale + u * m.growScale);
      (p.material as THREE.MeshBasicMaterial).opacity = fade * 0.92;
    } else {
      const sz = (m?.baseScale ?? 0.7) + Math.pow(u, 0.65) * (m?.growScale ?? 2.3);
      p.scale.set(sz, sz, 1);
      const enter = dt < 0.08 ? dt / 0.08 : 1;
      (p.material as THREE.SpriteMaterial).opacity = enter * fade * 0.78;
    }
  }
}

// ============================================================================
// Reusable Lingering Impact FX Rig (Fireball + Shockwave Ring + Rising Dark Smoke Column)
// ============================================================================

export interface LingeringImpactSmokeMeta {
  delaySec: number;
  offsetX: number;
  offsetZ: number;
  driftX: number;
  driftZ: number;
  riseSpeed: number;
  startScale: number;
  endScale: number;
  maxOpacity: number;
}

export interface LingeringImpactFxRig {
  group: THREE.Group;
  fireball: THREE.Sprite;
  fireballCore: THREE.Sprite;
  shockRing: THREE.Mesh;
  smokeSprites: THREE.Sprite[];
  smokeMeta: LingeringImpactSmokeMeta[];
  flashLight: THREE.PointLight;
  baseScale: number;
  durationSec: number;
  dispose: () => void;
}

/**
 * Reusable lingering impact explosion rig:
 * - Soft radial-gradient fireball + incandescent inner core (~1.4s smooth burn)
 * - Expanding ground shockwave ring (polygonOffset, zero z-fighting)
 * - Rising dark smoke column of soft billboard sprites fading smoothly over 3-5s (default 4.2s)
 * - Dynamic PointLight illuminating nearby armor/ground during detonation
 */
export function createLingeringImpactFx(options?: {
  scale?: number;
  seed?: number;
  durationSec?: number;
  smokeCount?: number;
  tintHex?: number;
}): LingeringImpactFxRig {
  const baseScale = options?.scale ?? 1.0;
  const seed = options?.seed ?? 31;
  const durationSec = Math.max(3.5, Math.min(6.0, options?.durationSec ?? DEFAULT_LINGERING_SMOKE_SEC));
  const smokeCount = options?.smokeCount ?? 14;
  const tintHex = options?.tintHex ?? 0xff8a24;

  const group = new THREE.Group();
  group.name = 'lingering_impact_fx';
  group.userData.excludeFromBounds = true;
  group.visible = false;

  const disposables: Array<{ dispose: () => void }> = [];
  const fireTex = getSoftSmokeSpriteTexture('fireball');
  const darkTex = getSoftSmokeSpriteTexture('dark_smoke');

  // 1. Denser billowing fireball billboard
  const fbMat = new THREE.SpriteMaterial({
    map: fireTex ?? undefined,
    color: tintHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireball = new THREE.Sprite(fbMat);
  fireball.position.y = 0.95 * baseScale;
  fireball.userData.excludeFromBounds = true;
  group.add(fireball);
  disposables.push(fbMat);

  // 2. Instant 2-frame white flash / incandescent core sprite
  const coreMat = new THREE.SpriteMaterial({
    map: fireTex ?? undefined,
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const fireballCore = new THREE.Sprite(coreMat);
  fireballCore.position.y = 0.82 * baseScale;
  fireballCore.userData.excludeFromBounds = true;
  group.add(fireballCore);
  disposables.push(coreMat);

  // 3. Crisp expanding ground shockwave ring
  const ringGeo = new THREE.RingGeometry(0.86, 1.0, 48);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xfef3c7,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -3,
  });
  const shockRing = new THREE.Mesh(ringGeo, ringMat);
  shockRing.position.y = 0.1;
  shockRing.userData.excludeFromBounds = true;
  group.add(shockRing);
  disposables.push(ringGeo, ringMat);

  // 4. Taller rising dark billowing smoke plume (layered soot core + lighter outer drift)
  const smokeSprites: THREE.Sprite[] = [];
  const smokeMeta: LingeringImpactSmokeMeta[] = [];
  for (let i = 0; i < smokeCount; i++) {
    const h1 = detHash01(seed + i * 5.7);
    const h2 = detHash01(seed + i * 11.3);
    const h3 = detHash01(seed + i * 3.1);
    const ang = h1 * Math.PI * 2;
    const isOuter = i % 3 === 2;
    const mat = new THREE.SpriteMaterial({
      map: darkTex ?? undefined,
      color: isOuter ? 0x525864 : i % 3 === 0 ? 0x16181d : 0x262a31,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    disposables.push(mat);
    const spr = new THREE.Sprite(mat);
    spr.visible = false;
    spr.userData.excludeFromBounds = true;
    group.add(spr);
    smokeSprites.push(spr);
    smokeMeta.push({
      delaySec: i * 0.11,
      offsetX: Math.cos(ang) * (0.2 + h2 * 0.85) * baseScale,
      offsetZ: Math.sin(ang) * (0.2 + h2 * 0.85) * baseScale,
      driftX: (h2 - 0.5) * 1.45 * baseScale,
      driftZ: (h3 - 0.5) * 1.45 * baseScale,
      riseSpeed: (2.35 + h3 * 2.15) * baseScale,
      startScale: (1.55 + h2 * 0.8) * baseScale,
      endScale: (5.6 + h3 * 2.8) * baseScale,
      maxOpacity: isOuter ? 0.44 + h1 * 0.16 : 0.72 + h1 * 0.2,
    });
  }

  // 5. Stronger dynamic blast point light
  const flashLight = new THREE.PointLight(0xffcb80, 0, 38 * baseScale, 1.4);
  flashLight.position.y = 1.9 * baseScale;
  group.add(flashLight);

  return {
    group,
    fireball,
    fireballCore,
    shockRing,
    smokeSprites,
    smokeMeta,
    flashLight,
    baseScale,
    durationSec,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/** Deterministic f(t) updater for LingeringImpactFxRig — never vanishes after 1 frame. */
export function updateLingeringImpactFx(
  rig: LingeringImpactFxRig,
  localT: number,
  impactSec: number,
): void {
  const dt = localT - impactSec;
  if (dt < 0 || dt > rig.durationSec) {
    rig.group.visible = false;
    rig.flashLight.intensity = 0;
    return;
  }
  rig.group.visible = true;

  // Denser expanding fireball burns vividly and cools over ~1.75s
  const fbDur = 1.75;
  if (dt <= fbDur) {
    const fu = dt / fbDur;
    const enter = dt < 0.04 ? dt / 0.04 : 1;
    const fade = enter * Math.pow(1 - fu, 1.2);
    const sz = rig.baseScale * (3.2 + Math.pow(fu, 0.42) * 6.4);
    rig.fireball.visible = true;
    rig.fireball.position.y = rig.baseScale * (0.85 + fu * 2.8);
    rig.fireball.scale.set(sz, sz, 1);
    (rig.fireball.material as THREE.SpriteMaterial).opacity = Math.min(1, fade * 0.98);
  } else {
    rig.fireball.visible = false;
  }

  // Instant 2-frame white flash (<= ~0.05s) cooling into incandescent core (~0.55s)
  const coreDur = 0.55;
  if (dt <= coreDur) {
    const isWhiteFlash = dt <= 0.055;
    const cu = dt / coreDur;
    const cSz = isWhiteFlash
      ? rig.baseScale * (5.2 + dt * 45)
      : rig.baseScale * (2.6 + Math.pow(cu, 0.4) * 3.8);
    rig.fireballCore.visible = true;
    rig.fireballCore.position.y = rig.baseScale * (0.82 + cu * 0.9);
    rig.fireballCore.scale.set(cSz, cSz, 1);
    const cMat = rig.fireballCore.material as THREE.SpriteMaterial;
    cMat.color.setHex(isWhiteFlash ? 0xffffff : 0xffe49e);
    cMat.opacity = isWhiteFlash ? 1.0 : Math.pow(1 - cu, 1.7) * 0.96;
  } else {
    rig.fireballCore.visible = false;
  }

  // Crisp expanding ground shockwave ring (~0.75s, up to 9.5m)
  const ringDur = 0.75;
  if (dt <= ringDur) {
    const ru = dt / ringDur;
    const ease = 1 - Math.pow(1 - ru, 3.0);
    rig.shockRing.visible = true;
    const r = Math.min(9.5, rig.baseScale * (0.7 + ease * 7.8));
    rig.shockRing.scale.setScalar(r);
    (rig.shockRing.material as THREE.MeshBasicMaterial).opacity = Math.pow(1 - ru, 1.45) * 0.78;
  } else {
    rig.shockRing.visible = false;
  }

  // Dynamic illumination spike (hard white pop on touchdown)
  rig.flashLight.intensity =
    (dt <= 0.06 ? 40 : 24) * rig.baseScale * Math.exp(-3.1 * dt);

  // Rising dark smoke column (3-5s smooth fade)
  for (let i = 0; i < rig.smokeSprites.length; i++) {
    const spr = rig.smokeSprites[i];
    const m = rig.smokeMeta[i];
    const sdt = dt - m.delaySec;
    const life = Math.max(1.2, rig.durationSec - m.delaySec);
    if (sdt < 0 || sdt > life) {
      spr.visible = false;
      continue;
    }
    const su = sdt / life;
    const enter = sdt < 0.28 ? sdt / 0.28 : 1;
    const fade = enter * Math.max(0, 1 - Math.pow(su, 1.25));
    const sz = m.startScale + Math.pow(su, 0.7) * (m.endScale - m.startScale);
    spr.visible = true;
    spr.position.set(
      m.offsetX + m.driftX * su,
      0.55 * rig.baseScale + sdt * m.riseSpeed,
      m.offsetZ + m.driftZ * su,
    );
    spr.scale.set(sz, sz, 1);
    (spr.material as THREE.SpriteMaterial).opacity = fade * m.maxOpacity;
  }
}
