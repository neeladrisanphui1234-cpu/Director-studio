import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeCelToonMaterial } from './dioramaMotionRig';

// ============================================================================
// Typed Hero GLB Registry (drop CC BY 4.0 Sketchfab .glb files in public/models/)
// ============================================================================

export interface HeroGlbEntry {
  url: string;
  targetSize: number;
  yawOffsetRad?: number;
}

export const HERO_GLB_REGISTRY: Record<string, HeroGlbEntry> = {
  s400_tel: { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: 0 },
  'v48:s400_erector_tel': { url: '/models/s400_tel.glb', targetSize: 4.8, yawOffsetRad: 0 },

  sherman_tank: { url: '/models/sherman_tank.glb', targetSize: 3.4, yawOffsetRad: 0 },
  'v41:ww2_sherman_tank': { url: '/models/sherman_tank.glb', targetSize: 3.4, yawOffsetRad: 0 },
  'v44:ww2_sherman_silhouette': { url: '/models/sherman_tank.glb', targetSize: 3.4, yawOffsetRad: 0 },

  ac130u_gunship: { url: '/models/ac130u_gunship.glb', targetSize: 6.8, yawOffsetRad: 0 },

  trooper: { url: '/models/trooper.glb', targetSize: 1.75, yawOffsetRad: 0 },
  'inf:rifleman': { url: '/models/trooper.glb', targetSize: 1.75, yawOffsetRad: 0 },
  'inf:squad_silhouette_rifle': { url: '/models/trooper.glb', targetSize: 1.75, yawOffsetRad: 0 },

  flak_88: { url: '/models/flak_88.glb', targetSize: 3.2, yawOffsetRad: 0 },
  'v44:ww2_flak_88_emplacement': { url: '/models/flak_88.glb', targetSize: 3.2, yawOffsetRad: 0 },

  fighter_jet: { url: '/models/fighter_jet.glb', targetSize: 5.2, yawOffsetRad: 0 },
  f16: { url: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: 0 },
  f16_lowpoly: { url: '/models/f16_lowpoly.glb', targetSize: 5.2, yawOffsetRad: 0 },
  t90_tank: { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: 0 },
  t90: { url: '/models/t90_tank.glb', targetSize: 3.5, yawOffsetRad: 0 },
  fpv_drone: { url: '/models/fpv_drone.glb', targetSize: 1.4, yawOffsetRad: 0 },
  frigate_gorshkov: { url: '/models/frigate_gorshkov.glb', targetSize: 8.5, yawOffsetRad: 0 },
  submarine_typhoon: { url: '/models/submarine_typhoon.glb', targetSize: 9.0, yawOffsetRad: 0 },
  submarine_ohio: { url: '/models/submarine_ohio.glb', targetSize: 8.8, yawOffsetRad: 0 },
  soldier_squad: { url: '/models/soldier_squad.glb', targetSize: 2.2, yawOffsetRad: 0 },
  'v41:ww2_prop_fighter': { url: '/models/fighter_jet.glb', targetSize: 4.8, yawOffsetRad: 0 },
};

export function resolveHeroGlbEntry(catalogId: string): HeroGlbEntry | null {
  if (HERO_GLB_REGISTRY[catalogId]) return HERO_GLB_REGISTRY[catalogId];
  const shortKey = catalogId.includes(':') ? catalogId.split(':').slice(1).join(':') : catalogId;
  if (HERO_GLB_REGISTRY[shortKey]) return HERO_GLB_REGISTRY[shortKey];
  return null;
}

// ============================================================================
// Prototype Caches (zero repeat fetches, silent 404/SPA fallback handling)
// ============================================================================

const glbLoader = new GLTFLoader();
const prototypeCache = new Map<string, THREE.Group>();
const inflightCache = new Map<string, Promise<THREE.Group | null>>();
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

/**
 * Center X/Z at 0, snap bottom flush to y = 0, uniformly scale to targetSize,
 * and wrap in a normalized pivot group.
 */
function normalizeGlbModel(
  rawScene: THREE.Object3D,
  targetSize: number,
  yawOffsetRad = 0,
): THREE.Group {
  const wrapper = new THREE.Group();
  wrapper.name = 'glb_hero_wrapper';

  const inner = rawScene.clone(true);
  inner.rotation.y += yawOffsetRad;
  inner.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(inner);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const scaleFactor = targetSize / maxDim;
    inner.scale.multiplyScalar(scaleFactor);
    inner.updateMatrixWorld(true);

    const scaledBox = new THREE.Box3().setFromObject(inner);
    const center = scaledBox.getCenter(new THREE.Vector3());
    inner.position.x -= center.x;
    inner.position.z -= center.z;
    inner.position.y -= scaledBox.min.y;
  }

  wrapper.add(inner);
  hideEmbeddedFlashChildren(wrapper);
  applyCelInkTreatment(wrapper, 28);
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function cloneNormalizedPrototype(proto: THREE.Group, targetSize: number, yawOffsetRad = 0): THREE.Group {
  const clone = proto.clone(true);
  if (yawOffsetRad !== 0) {
    clone.rotation.y += yawOffsetRad;
  }
  const box = new THREE.Box3().setFromObject(clone);
  if (!box.isEmpty()) {
    const size = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 1e-4);
    const scaleFactor = targetSize / maxDim;
    if (Math.abs(scaleFactor - 1) > 0.01) {
      clone.scale.multiplyScalar(scaleFactor);
      clone.updateMatrixWorld(true);
      const b2 = new THREE.Box3().setFromObject(clone);
      clone.position.y -= b2.min.y;
    }
  }
  hideEmbeddedFlashChildren(clone);
  return clone;
}

/**
 * Load a `.glb` hero model, cache its normalized cel-ink prototype, and return
 * a fresh centered/flush-grounded clone. Returns `null` silently on 404 or SPA HTML fallback.
 */
export async function loadHeroGlb(
  url: string,
  targetSize: number,
  yawOffsetRad = 0,
): Promise<THREE.Group | null> {
  if (typeof window === 'undefined' || !url) return null;
  if (missingUrls.has(url)) return null;

  const cached = prototypeCache.get(url);
  if (cached) {
    return cloneNormalizedPrototype(cached, targetSize, yawOffsetRad);
  }

  let pending = inflightCache.get(url);
  if (!pending) {
    pending = (async () => {
      try {
        const probe = await fetch(url, { method: 'HEAD' });
        if (!hasRealGlbResponse(probe)) {
          missingUrls.add(url);
          return null;
        }
      const gltf = await glbLoader.loadAsync(url);
        const normalized = normalizeGlbModel(gltf.scene, 1.0, 0);
        normalized.traverse((obj) => {
          const m = obj as THREE.Mesh;
          if (m.geometry) m.geometry.userData.__sharedGlbProto = true;
          if (m.material) {
            const list = Array.isArray(m.material) ? m.material : [m.material];
            for (const mat of list) mat.userData.__sharedGlbProto = true;
          }
        });
        prototypeCache.set(url, normalized);
        return normalized;
      } catch {
        missingUrls.add(url);
        return null;
      } finally {
        inflightCache.delete(url);
      }
    })();
    inflightCache.set(url, pending);
  }

  const proto = await pending;
  if (!proto) return null;
  return cloneNormalizedPrototype(proto, targetSize, yawOffsetRad);
}

/**
 * Parse a user-picked local `.glb` File (Stage Lab "Import .glb" tester)
 * directly from disk with cel-ink treatment, auto-centering, and y = 0 grounding.
 */
export async function loadHeroGlbFromFile(
  file: File,
  targetSize = 3.2,
  yawOffsetRad = 0,
): Promise<THREE.Group> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const gltf = await glbLoader.loadAsync(objectUrl);
    return normalizeGlbModel(gltf.scene, targetSize, yawOffsetRad);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/** Dispose a cloned GLB group safely without touching shared outline material or cached prototypes. */
export function disposeGlbGroup(root: THREE.Object3D): void {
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

  void loadHeroGlb(entry.url, entry.targetSize, entry.yawOffsetRad ?? 0).then((glbGroup) => {
    if (!glbGroup || isDisposed()) {
      if (glbGroup) disposeGlbGroup(glbGroup);
      return;
    }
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
  radius = 145,
): GradientSkyDomeHandle {
  const geo = new THREE.SphereGeometry(radius, 28, 18);
  const uniforms = {
    uTop: { value: new THREE.Color(topHex) },
    uMid: { value: new THREE.Color(midHex) },
    uHorizon: { value: new THREE.Color(horizonHex) },
  };
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y * 0.5 + 0.5, 0.0, 1.0);
        float t = smoothstep(0.55, 0.94, h);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.50, 0.72, h));
        col = mix(col, uTop, t);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'gradient_sky_dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;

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
